// Password-locked copy of the book for people who only have the link.
// The password becomes a key (PBKDF2); each list is stored encrypted (AES-GCM), so what a visitor can fetch is unreadable without it.
const Lock = (() => {
  const ITER = 600000;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const usable = () => !!globalThis.crypto?.subtle;

  // Three groups of four, without letters and digits that look alike.
  function makePassword() {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    let s = '';
    while (s.length < 12) for (const x of random(24)) if (x < 248 && s.length < 12) s += abc[x % 31];
    return s.replace(/(.{4})(?=.)/g, '$1-');
  }
  const newSalt = () => b64(random(16));
  const newKey = () => b64(random(32));
  async function keyFrom(password, salt, iter = ITER) {
    const base = await crypto.subtle.importKey('raw', enc.encode(password.trim().normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: iter }, base, 256)));
  }
  const load = key => crypto.subtle.importKey('raw', unb64(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  // name ties a sealed text to its place, so one list cannot be passed off as another
  async function seal(key, name, text) {
    const iv = random(12);
    const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, await load(key), enc.encode(text));
    return { iv: b64(iv), d: b64(new Uint8Array(d)) };
  }
  async function open(key, name, box) {
    try { return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv), additionalData: enc.encode(name) }, await load(key), unb64(box.d))); }
    catch { return null; }
  }
  return { ITER, usable, makePassword, newSalt, newKey, keyFrom, seal, open };
})();
if (typeof module !== 'undefined') module.exports = { Lock };
