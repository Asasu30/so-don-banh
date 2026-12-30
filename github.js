// Where the book lives: one encrypted file, so.json, on the "data" branch of this site's own repository.
//   book   everything, sealed with a random book key
//   owner  the book key, sealed with the owner's password
//   edit   the book key and a GitHub token, sealed with the editors' password (null while editing by others is off)
//   view   a read-only copy, sealed with the viewers' password (null while viewing is off)
const Book = (() => {
  const API = 'https://api.github.com', BRANCH = 'data', FILE = 'so.json';
  const host = location.hostname, first = location.pathname.split('/')[1];
  const owner = host.endsWith('.github.io') ? host.slice(0, -10) : '';
  const repo = first && !first.includes('.') ? first : host;
  const at = `/repos/${owner}/${repo}`;

  // Kept on this device; in this tab only when the person chose not to be remembered.
  const box = () => { try { return sessionStorage.getItem('so.tab') ? sessionStorage : localStorage; } catch { return null; } };
  const mine = {
    get: k => { try { return JSON.parse(box().getItem('so.' + k)); } catch { return null; } },
    set: (k, v) => { try { v == null ? box().removeItem('so.' + k) : box().setItem('so.' + k, JSON.stringify(v)); } catch { /* private window */ } },
  };

  // ---------- small helpers ----------
  const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
  const through = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
  const zip = async text => toB64(await through(new TextEncoder().encode(text), new CompressionStream('gzip')));
  const unzip = async s => new TextDecoder().decode(await through(fromB64(s), new DecompressionStream('gzip')));
  const seal = async (key, name, value) => Lock.seal(key, name, await zip(JSON.stringify(value)));
  const unseal = async (key, name, sealed) => { const t = sealed && await Lock.open(key, name, sealed); return t == null ? null : JSON.parse(await unzip(t)); };
  const fail = (code, status) => Object.assign(new Error(code), { code, status });

  async function call(path, { token = mine.get('token'), ...o } = {}) {
    let r;
    try {
      r = await fetch(API + path, { cache: 'no-store', signal: AbortSignal.timeout(15000), ...o, headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...o.headers } });
    } catch { throw fail('offline'); }
    if (r.status === 401) throw fail('token', 401);
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw fail('busy', r.status);
    if (r.status === 403) throw fail('denied', 403);
    return r;
  }

  // ---------- the owner's copy, held in memory as path -> document ----------
  let docs = new Map(), base = new Map();     // base: what the file held at the last sync
  let view = null, baseView = null;           // {password, salt, key, phone} while viewing is on
  let edit = null, baseEdit = null;           // {password, salt, key, token} while others may edit
  let role = 'owner', key = null, salt = null;   // this device's own key, made from the owner's or the editors' password
  let bookKey = null, turned = false;         // turned: a new book key waits to be saved
  let sha = null, slots = {};                 // the owner and edit parts of the file as last seen
  let leaving = false;                        // the page is about to reload itself
  let dirty = false, busy = null, timer = 0, wait = 0;
  const subs = new Set();
  let status = () => {};
  const fire = () => subs.forEach(f => f());
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pack = m => [...m];

  const one = p => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => structuredClone(docs.get(p)), metadata: { fromCache: false } });
  const many = c => { const n = c.split('/').length + 1, d = [...docs.keys()].filter(k => k.startsWith(c + '/') && k.split('/').length === n).map(one); return { docs: d, empty: !d.length, metadata: { fromCache: false } }; };
  const watch = (get, next) => {
    let last;
    const f = () => { const s = get(), k = JSON.stringify(s.docs ? s.docs.map(d => [d.id, d.data()]) : [s.exists, s.data()]); if (k !== last) { last = k; next(s); } };
    subs.add(f); f();
    return () => subs.delete(f);
  };
  const db = {
    doc: p => ({
      get: async () => one(p),
      set: async v => { docs.set(p, structuredClone(v)); changed(); },
      delete: async () => { if (docs.delete(p)) changed(); },
      onSnapshot: next => watch(() => one(p), next),
    }),
    collection: c => ({ get: async () => many(c), onSnapshot: next => watch(() => many(c), next) }),
  };

  // Unsent changes also stay on this device, sealed, so closing the page loses nothing.
  let keeping = Promise.resolve();
  const keep = () => { keeping = keeping.then(async () => mine.set('pending', dirty ? { salt, ...await seal(key, 'pending', { docs: pack(docs), base: pack(base), view, baseView, edit, baseEdit, turned: turned ? bookKey : null }) } : null)).catch(() => {}); return keeping; };
  function changed() { dirty = true; status('waiting'); keep(); fire(); schedule(3000); }
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => push().catch(() => {}), ms); }

  // Three-way merge: what changed here since the last sync goes on top of what the file holds now.
  function merge(theirs, theirView, theirEdit) {
    const out = new Map(theirs);
    for (const [p, v] of docs) if (!same(v, base.get(p))) out.set(p, v);
    for (const p of base.keys()) if (!docs.has(p)) out.delete(p);
    if (same(view, baseView)) view = theirView;
    if (same(edit, baseEdit)) edit = theirEdit;
    docs = out; base = new Map(theirs); baseView = theirView; baseEdit = theirEdit;
  }
  async function read(token) {
    const r = await call(`${at}/contents/${FILE}?ref=${BRANCH}`, { token });
    if (r.status === 404) return null;
    if (!r.ok) throw fail('github', r.status);
    const j = await r.json();
    return { sha: j.sha, file: JSON.parse(new TextDecoder().decode(fromB64(j.content))) };
  }
  // What this device's key opens in a file: {k: book key, token?}. Files from before editors existed (v1) have no book key yet.
  const slot = async file => {
    if (role === 'edit') { const s = await unseal(key, 'slot-edit', file.edit); if (!s) throw fail('revoked'); return s; }
    if (file.v === 1) return { data: await unseal(key, 'owner', file.owner) };
    return unseal(key, 'slot-owner', file.owner);
  };
  async function contents(file) {
    const s = await slot(file), data = s && (s.data || await unseal(s.k, 'book', file.book));
    if (!data) throw fail('password');
    return { data, k: s.k, token: s.token };
  }
  // Takes in changes saved from another device.
  async function pull() {
    let got;
    try { got = await read(); }
    catch (e) { if (e.code !== 'token' || role !== 'edit' || !await freshToken()) throw e; got = await read(); }
    if (!got || got.sha === sha) return;
    const { data, k, token } = await contents(got.file);
    if (token && token !== mine.get('token')) mine.set('token', token);
    if (!turned) { if (k) bookKey = k; else { bookKey = Lock.newKey(); turned = true; dirty = true; } }
    merge(data.docs, data.view, data.edit || null); sha = got.sha; slots = { owner: got.file.owner, edit: got.file.edit }; fire();
  }
  // The owner replaced the GitHub token: an editor finds the new one in the public file.
  async function freshToken() {
    const file = await fetchPublic(), s = file && await slot(file);
    if (!s?.token || s.token === mine.get('token')) return false;
    mine.set('token', s.token); return true;
  }
  function forViewers() {
    const lists = many('lists').docs.map(l => ({ id: l.id, title: l.data().title, at: l.data().at, orders: many(`lists/${l.id}/orders`).docs.map(o => ({ ...o.data(), id: o.id, ...(view.phone ? {} : { phone: '' }) })) }));
    return { lists };
  }
  async function makeBranch(token) {
    let r = await call(`${at}/git/ref/heads/${BRANCH}`, { token });
    if (r.ok) return;
    const info = await (await call(at, { token })).json();
    r = await call(`${at}/git/ref/heads/${info.default_branch}`, { token });
    if (!r.ok) throw fail('empty', r.status);
    const from = (await r.json()).object.sha;
    r = await call(`${at}/git/refs`, { token, method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + BRANCH, sha: from }) });
    if (!r.ok && r.status !== 422) throw fail(r.status === 404 ? 'denied' : 'github', r.status);
  }
  async function send() {
    status('saving');
    const sentDocs = pack(docs).map(([p, v]) => [p, structuredClone(v)]), sentView = view, sentEdit = edit, k = bookKey;
    // Only the owner's device can write the two key slots; an editor's device passes them on unchanged.
    const own = role === 'owner';
    const file = { v: 2, t: Date.now(), book: await seal(k, 'book', { docs: sentDocs, view: sentView, edit: sentEdit }),
      owner: own ? { salt, iter: Lock.ITER, ...await seal(key, 'slot-owner', { k }) } : slots.owner,
      edit: !own ? slots.edit : sentEdit ? { salt: sentEdit.salt, iter: Lock.ITER, ...await seal(sentEdit.key, 'slot-edit', { k, token: sentEdit.token }) } : null,
      view: sentView ? { salt: sentView.salt, iter: Lock.ITER, ...await seal(sentView.key, 'view', forViewers()) } : null };
    const text = JSON.stringify(file);
    if (text.length > 950000) throw fail('full');
    const r = await call(`${at}/contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: 'Cập nhật sổ', branch: BRANCH, content: toB64(new TextEncoder().encode(text)), ...(sha ? { sha } : {}) }) });
    if (r.status === 409 || r.status === 422) throw fail('changed', r.status);
    if (r.status === 404) throw fail('denied', 404);
    if (!r.ok) throw fail('github', r.status);
    sha = (await r.json()).content.sha;
    base = new Map(sentDocs); baseView = sentView; baseEdit = sentEdit; slots = { owner: file.owner, edit: file.edit };
    if (k === bookKey) turned = false;
    dirty = turned || !same(pack(docs), sentDocs) || !same(view, sentView) || !same(edit, sentEdit);
    await keep();
  }
  function push() {
    if (busy) return busy;
    clearTimeout(timer);
    busy = (async () => {
      try {
        for (let i = 0; ; i++) {
          try { await send(); break; }
          catch (e) {
            if (i > 3) throw e;
            if (e.code === 'token' && role === 'edit' && await freshToken()) continue;
            if (e.code !== 'changed') throw e;
            sha = null; await pull();
          }
        }
        wait = 0; status(dirty ? 'waiting' : 'saved');
      } catch (e) {
        status(e.code || 'github');
        if (['offline', 'busy', 'github', 'changed'].includes(e.code)) { wait = Math.min((wait || 5000) * 2, 120000); schedule(wait); }
        throw e;
      } finally { busy = null; }
      if (dirty) schedule(1500);
    })();
    return busy;
  }
  async function flush() { while (busy) await busy.catch(() => {}); if (dirty) await push(); }

  // ---------- opening ----------
  // Checks a token and tells whether a book already exists.
  async function check(token) {
    const r = await call(at, { token });
    if (!r.ok) throw fail('norepo', r.status);
    return { exists: !!(await read(token)) };
  }
  async function create(token, password) {
    await makeBranch(token);
    role = 'owner'; salt = Lock.newSalt(); key = await Lock.keyFrom(password, salt); bookKey = Lock.newKey();
    docs = new Map(); base = new Map(); view = baseView = edit = baseEdit = null; sha = null;
    mine.set('token', token);
    try { await send(); } catch (e) { mine.set('token', null); throw e; }
    mine.set('key', { key, salt });
  }
  async function enter(token, password) {
    const got = await read(token); if (!got) throw fail('gone');
    role = 'owner'; key = await Lock.keyFrom(password, got.file.owner.salt, got.file.owner.iter);
    await contents(got.file);
    mine.set('token', token); mine.set('key', { key, salt: got.file.owner.salt });
  }
  // The editors' password: true when it opens the edit part of the public file.
  async function join(password, sealed, keep) {
    const k = await Lock.keyFrom(password, sealed.salt, Math.min(Number(sealed.iter) || Lock.ITER, 5e6));
    const s = await unseal(k, 'slot-edit', sealed);
    if (!s) return false;
    try { keep ? sessionStorage.removeItem('so.tab') : sessionStorage.setItem('so.tab', '1'); } catch { /* private window */ }
    mine.set('token', s.token); mine.set('key', { key: k, salt: sealed.salt, role: 'edit' });
    return true;
  }
  const signedIn = () => !!(mine.get('token') && mine.get('key'));
  async function open() {
    ({ key, salt, role = 'owner' } = mine.get('key'));
    const left = mine.get('pending'), old = left && left.salt === salt ? await unseal(key, 'pending', left) : null;
    if (old) { docs = new Map(old.docs); base = new Map(old.base); view = old.view; baseView = old.baseView; edit = old.edit || null; baseEdit = old.baseEdit || null; if (old.turned) { bookKey = old.turned; turned = true; } dirty = true; }
    try { await pull(); }
    catch (e) { if (!old || e.code === 'revoked') throw e; status(e.code); }
    // After the owner enters a new token, editors get it too.
    if (role === 'owner' && mine.get('newtoken')) { mine.set('newtoken', null); if (edit && edit.token !== mine.get('token')) { edit = { ...edit, token: mine.get('token') }; dirty = true; await keep(); } }
    if (dirty) schedule(500);
    const look = () => { if (!document.hidden && !busy) pull().catch(e => { if (e.code === 'token' || e.code === 'revoked') status(e.code); }); };
    setInterval(look, 60000); addEventListener('focus', look);
    addEventListener('online', () => { if (dirty) schedule(300); });
    addEventListener('beforeunload', e => { if (dirty && !leaving) e.preventDefault(); });
  }
  async function setView(next) {     // {password, phone} or null
    if (next) { const s = Lock.newSalt(); view = { ...next, salt: s, key: await Lock.keyFrom(next.password, s) }; } else view = null;
    dirty = true; await keep(); await flush();
  }
  // Changing or ending the editors' password also changes the book key, so a former editor cannot read later versions.
  async function setEdit(password) {
    if (password) { const s = Lock.newSalt(); edit = { password, salt: s, key: await Lock.keyFrom(password, s), token: mine.get('token') }; } else edit = null;
    bookKey = Lock.newKey(); turned = true; dirty = true; await keep(); await flush();
  }
  function leave() { leaving = true; ['token', 'key', 'pending', 'newtoken'].forEach(k => mine.set(k, null)); try { sessionStorage.removeItem('so.tab'); } catch { /* private window */ } }

  // ---------- visitors ----------
  // The API is current but allows few anonymous reads an hour; the raw copy can lag a few minutes.
  async function fetchPublic() {
    try {
      const r = await call(`${at}/contents/${FILE}?ref=${BRANCH}`, { token: '', headers: { Accept: 'application/vnd.github.raw+json' } });
      if (r.status === 404) return null;
      if (r.ok) return await r.json();
    } catch (e) { if (e.code === 'offline') throw e; }
    const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${BRANCH}/${FILE}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }).catch(() => { throw fail('offline'); });
    if (r.status === 404) return null;
    if (!r.ok) throw fail('busy', r.status);
    return r.json();
  }
  const openView = (k, sealed) => unseal(k, 'view', sealed);

  return { owner, repo, db, signedIn, check, create, enter, join, open, flush, setView, setEdit, leave, fetchPublic, openView,
    get view() { return view; }, get edit() { return edit; }, get role() { return role; }, get dirty() { return dirty; }, setToken: t => { leaving = true; mine.set('token', t); mine.set('newtoken', true); }, hasKey: () => !!mine.get('key'), set onStatus(f) { status = f; } };
})();
