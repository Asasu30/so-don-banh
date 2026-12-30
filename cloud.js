// The Firebase side of the page: who is signed in, stored data, file downloads.
const Cloud = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
  const cfg = typeof firebaseConfig === 'undefined' ? null : firebaseConfig;
  const configured = !!(cfg && cfg.apiKey && cfg.projectId);
  let auth, google, fs, store;
  const notices = { slow() {}, lost() {} };

  const one = s => ({ id: s.id, exists: s.exists(), data: () => s.data(), metadata: { fromCache: s.metadata.fromCache } });
  const many = q => ({ docs: q.docs.map(one), empty: q.empty, metadata: { fromCache: q.metadata.fromCache } });
  // Firestore answers a write only once the server has it. On a weak network, carry on and say so.
  const settle = write => {
    let done = false;
    write.then(() => { done = true; }, () => { done = true; });
    return Promise.race([write, new Promise(r => setTimeout(r, 8000))]).then(() => {
      if (!done) { notices.slow(); write.catch(notices.lost); }
    });
  };
  const live = { includeMetadataChanges: true };
  const db = {
    doc(path) {
      const ref = fs.doc(store, path);
      return {
        get: async () => one(await fs.getDoc(ref)),
        set: data => settle(fs.setDoc(ref, data)),
        delete: () => settle(fs.deleteDoc(ref)),
        onSnapshot: (next, error) => fs.onSnapshot(ref, live, s => next(one(s)), error),
      };
    },
    collection(path) {
      const ref = fs.collection(store, path);
      return {
        get: async () => many(await fs.getDocs(ref)),
        onSnapshot: (next, error) => fs.onSnapshot(ref, live, s => next(many(s)), error),
      };
    },
  };

  // Resolves {owner, email}. The Firestore rules decide who the owner is: only the owner may read config/share.
  async function open() {
    const [app, a, f] = await Promise.all(['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(x => import(SDK + x)));
    const it = app.initializeApp(cfg);
    fs = f; google = a; auth = a.getAuth(it); store = f.getFirestore(it);
    await auth.authStateReady();
    const email = auth.currentUser?.email || '';
    if (!email) return { owner: false, email };
    try { await fs.getDoc(fs.doc(store, 'config/share')); return { owner: true, email }; }
    catch (e) { if (e.code === 'permission-denied') return { owner: false, email }; throw e; }
  }
  const signIn = () => google.signInWithPopup(auth, new google.GoogleAuthProvider());
  const signOut = () => google.signOut(auth);

  // True when a stranger could read the orders, for example while Firestore is still in test mode.
  async function exposed() {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/lists?pageSize=1&key=${encodeURIComponent(cfg.apiKey)}`);
    return r.ok;
  }
  const downloads = {
    async save({ filename, data }) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([data])); a.download = filename;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };
  return { configured, open, signIn, signOut, exposed, db, downloads, notices };
})();
