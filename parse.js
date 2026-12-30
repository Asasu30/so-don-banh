// Reads pasted order text into orders. Plain functions, no page access, so they can be tested on their own.
const BASE_CAKES = [
  ['Ngàn lớp', ['#f0b429']],
  ['Ngàn lớp mix phú sĩ', ['#f0b429', '#f6dfb8']],
  ['Phú sĩ lá dứa', ['#6fb53f']],
  ['Mix 3 vị', ['#7a4426', '#8fb03c', '#ffd75e']],
  ['Mix 3 vị dừa nướng', ['#8a5a33', '#f3e2c4', '#c98a4b']],
  ['Mix xanh hồng', ['#74bfe0', '#f28bb0']],
  ['Mix xanh tím', ['#74bfe0', '#9b7fd1']],
  ['Dừa nướng', ['#c98a4b']],
  ['Socola hạnh nhân', ['#7a4426']],
  ['Matcha hạnh nhân', ['#86a83a']],
  ['Phô mai', ['#ffd75e']],
  ['Phô mai mix matcha', ['#ffd75e', '#86a83a']],
  ['Crep sầu 5c', ['#e6cc4f']],
  ['Oreo', ['#3a3540']],
  ['Dâu', ['#ec5f86']],
];

const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

// One spelling for the many ways people type the same cake.
function norm(s) {
  let t = ' ' + plain(s) + ' ';
  const swap = [
    [/ (scl|so co la|soco la|so cola|sococla|chocolate|choco) /g, ' socola '],
    [/ (phomai|fomai|pho mat|phomat|fo mai) /g, ' pho mai '],
    [/ (macha|mat cha|matra) /g, ' matcha '],
    [/ (crepe|crepes|kep|crep) /g, ' crep '],
    [/ (\d)vi /g, ' $1 vi '],
    [/ 5 cai /g, ' 5c '],
    [/^ (cai|hop|chiec|phan|set) /, ' '],
    [/^ banh /, ' '],
  ];
  for (const [a, b] of swap) t = t.replace(a, b);
  t = t.replace(/([^\d]) vi(?= )/g, '$1');
  return t.replace(/\s+/g, ' ').trim();
}
const loose = n => n.split(' ').filter(w => w !== 'mix').sort().join(' ');

function distance(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}
const tidy = s => { const t = s.replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

// cat = {names: [all known cake names], alias: {normalised text: cake name}}
function resolveCake(raw, cat) {
  const n = norm(raw);
  if (!n) return null;
  const hit = (name, how) => ({ name, how });
  if (cat.alias[n] && cat.names.includes(cat.alias[n])) return hit(cat.alias[n], 'exact');
  const known = cat.names.map(x => [x, norm(x)]);
  let f = known.find(([, k]) => k === n);
  if (f) return hit(f[0], 'exact');
  if (/^crep\b/.test(n) && !/ mix /.test(n) && cat.names.includes('Crep sầu 5c')) return hit('Crep sầu 5c', /^crep( sau| thuong| 5c| sau 5c)?$/.test(n) ? 'exact' : 'near');
  if (/^(sau )?ngan lop( sau)?$/.test(n) && cat.names.includes('Ngàn lớp')) return hit('Ngàn lớp', 'exact');
  // There is one chocolate cake: plain "scl" means Socola hạnh nhân.
  if (distance(n, 'socola') <= 1 && cat.names.includes('Socola hạnh nhân')) return hit('Socola hạnh nhân', n === 'socola' ? 'exact' : 'near');
  const same = known.filter(([, k]) => loose(k) === loose(n));
  if (same.length === 1) return hit(same[0][0], 'exact');
  const max = n.length >= 10 ? 2 : n.length >= 6 ? 1 : 0;
  const near = known.map(([x, k]) => [x, distance(n, k)]).filter(([, d]) => d <= max).sort((a, b) => a[1] - b[1]);
  if (near.length && (near.length === 1 || near[0][1] < near[1][1])) return hit(near[0][0], 'near');
  return null;
}

const MARK = '\u0001';
const VIA = { zalo: 'zl', zl: 'zl', facebook: 'fb', fb: 'fb', tiktok: 'tiktok', 'tik tok': 'tiktok', instagram: 'ig', insta: 'ig', ig: 'ig' };
const VIA_RE = /(?<![\p{L}\d])(zalo|zl|facebook|fb|tiktok|tik tok|instagram|insta|ig)(?![\p{L}\d])/giu;
const PHONE_RE = /(?:\+84|(?<!\d)0)(?:\d{8,11}|\d{2,3}[ .\-]\d{3}[ .\-]\d{3,4})(?!\d)/g;
const NOTE_RE = /^(qua lấy|tự lấy|tới lấy|đến lấy|ship|giao|lấy|nhận|sáng|trưa|chiều|tối|mai |đã |ck|chưa|cod)/iu;
const FILLER_RE = /^(thêm|them|theme|add|đơn mới|đơn|nhé|nha|ạ|dạ|ok|order)$/iu;

const phoneDigits = s => s.replace(/[^\d+]/g, '').replace(/^\+84/, '0');
function phoneProblem(p) {
  if (!p) return '';
  const n = p.replace(/\D/g, '').length;
  return n === 10 ? '' : n > 10 ? `có ${n} số, thừa ${n - 10} số` : `có ${n} số, thiếu ${10 - n} số`;
}

const trimEnds = s => s.replace(/^[\s+,;:/.&\-–•*|]+|[\s+,;:/.&\-–•*|]+$/gu, '').replace(/\s+/g, ' ');
const properName = s => trimEnds(s.replace(/\./g, ' ')).split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

function readHead(s) {
  let via = '';
  const notes = [];
  s = s.replace(VIA_RE, m => { via = via || VIA[m.toLowerCase()]; return MARK; });
  s = s.replace(/\(([^()]*)\)?/g, (m, inner) => {
    const t = trimEnds(inner.replaceAll(MARK, ' '));
    if (t) notes.push(t);
    return inner.includes(MARK) ? MARK : ' ';
  }).replace(/[()]/g, ' ');
  const parts = s.split(MARK).map(trimEnds).filter(Boolean);
  let name = parts.shift() || '';
  const tail = name.match(/^(.+?)\s+((?:qua lấy|tự lấy|tới lấy|đến lấy|ship)(?:\s.*)?)$/iu);
  if (tail) { name = tail[1]; notes.push(tail[2]); }
  return { name, via, note: [...parts, ...notes].join(', ') };
}

// Where each "2 dừa nướng" starts in a line. "3 vị" and "5c" belong to a cake's name, not to a count.
function itemStarts(line) {
  const out = [];
  const re = /(^|[\s(+,;/&\-–•*:|])(\d{1,3})(\s*[xX×](?=\s|\p{L}))?\s*(?=\p{L}|\d\s*v)/gu;
  let m;
  while ((m = re.exec(line))) {
    const at = m.index + m[1].length, rest = line.slice(at + m[2].length);
    re.lastIndex = at + m[2].length;
    if (/^\s*(vị|vi|c|k)(?![\p{L}\d])/iu.test(rest)) continue;
    if (/^\s*cái(?![\p{L}\d])/iu.test(rest) && out.length && !/[+,;/&]\s*$/.test(line.slice(0, at))) continue;
    out.push({ at, q: +m[2], text: re.lastIndex + (m[3] ? m[3].length : 0) });
  }
  return out;
}

function parseOrders(text, cat) {
  const out = [];
  let cur = null;
  const open = () => { cur = { name: '', via: '', note: '', phone: '', items: [] }; out.push(cur); };
  const addNote = t => { if (t && !cur.note.split(', ').includes(t)) cur.note = cur.note ? cur.note + ', ' + t : t; };
  const addItem = (q, raw) => {
    raw = trimEnds(raw).replace(/\s+và$/iu, '');
    if (!raw || !q) return;
    const r = resolveCake(raw, cat);
    cur.items.push({ q, raw, key: norm(raw), name: r ? r.name : tidy(raw), how: r ? r.how : 'new' });
  };
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/[\u200b\ufeff]/g, '').replace(/[\u00a0\t]/g, ' ').trim();
    if (!line) continue;
    let numbered = false;
    const idx = line.match(/^(\d{1,3})\s*[.)]\s*(?=\S)/);
    if (idx) {
      const rest = line.slice(idx[0].length), r = resolveCake(trimEnds(rest), cat);
      if (r && r.how === 'exact') line = idx[1] + ' ' + rest;
      else { numbered = true; line = rest; }
    }
    const phones = [];
    line = line.replace(PHONE_RE, m => { const p = phoneDigits(m); if (!phones.includes(p)) phones.push(p); return MARK + ' '; });
    let starts = itemStarts(line);
    let bare = null;
    if (!starts.length && cur && !numbered && !phones.length) {
      const t = trimEnds(line), x = t.match(/^(.+?)\s*[x×:\-]?\s*(\d{1,2})$/iu);
      const a = resolveCake(t, cat), b = x && resolveCake(x[1], cat);
      if (a && a.how === 'exact') bare = [1, t];
      else if (b && b.how === 'exact') bare = [+x[2], x[1]];
    }
    if (bare) { addItem(...bare); continue; }
    const headText = starts.length ? line.slice(0, starts[0].at) : line;
    const head = FILLER_RE.test(trimEnds(headText)) ? { name: '', via: '', note: '' } : readHead(headText);
    if (cur && cur.items.length && !numbered && !starts.length && NOTE_RE.test(head.name)) {
      addNote([head.name, head.note].filter(Boolean).join(', ')); continue;
    }
    const hasHead = head.name || head.via || head.note;
    if (!cur || numbered || (hasHead && cur.items.length) || (phones.length && cur.phone && cur.items.length)) open();
    if (head.name) { if (cur.name) addNote(head.name); else cur.name = properName(head.name); }
    if (head.via && !cur.via) cur.via = head.via;
    addNote(head.note);
    if (phones.length && !cur.phone) cur.phone = phones[0];
    starts.forEach((s, i) => addItem(s.q, line.slice(s.text, i + 1 < starts.length ? starts[i + 1].at : undefined)));
  }
  // A last line with no cakes under it is a remark about the order above.
  const last = out[out.length - 1];
  if (out.length > 1 && !last.items.length && !last.phone) {
    out.pop(); cur = out[out.length - 1];
    addNote([last.name, last.note].filter(Boolean).join(', '));
  }
  return out;
}

const mergeItems = items => {
  const m = new Map();
  for (const { c, q } of items) m.set(c, (m.get(c) || 0) + q);
  return [...m].map(([c, q]) => ({ c, q }));
};
const countOf = o => o.items.reduce((a, i) => a + i.q, 0);

// ---------- the spare card ----------
// One order per list may be the spare card (spare: true). It stores its full stock; every other order remembers what it
// took from it (took: [{c, q}]). What is left = stock - everything taken, so two people adding orders at once never clash.
const amounts = items => { const m = new Map(); (items || []).forEach(({ c, q }) => m.set(c, (m.get(c) || 0) + q)); return m; };
const asItems = m => [...m].filter(([, q]) => q > 0).map(([c, q]) => ({ c, q }));
const takenBy = (orders, but) => amounts(orders.filter(o => !o.spare && o !== but).flatMap(o => o.took || []));
const spareLeft = (stock, orders) => { const t = takenBy(orders); return asItems(new Map([...amounts(stock)].map(([c, q]) => [c, q - (t.get(c) || 0)]))); };
// The stock to store so that exactly these cakes are left now.
const stockFor = (left, orders, but) => mergeItems([...left, ...asItems(takenBy(orders, but))]);
// Takes what it can from left (a Map, changed in place) and returns it.
function takeSpare(items, left) {
  const got = new Map();
  for (const [c, q] of amounts(items)) { const n = Math.min(q, left.get(c) || 0); if (n > 0) { got.set(c, n); left.set(c, left.get(c) - n); } }
  return asItems(got);
}
// After an edit: more of a cake takes more from the spare card, less gives back only what had come from it.
function retake(before, items, left) {
  const old = amounts(before.items), had = amounts(before.took), now = amounts(items), out = new Map();
  for (const [c, q] of now) {
    let t = Math.min(had.get(c) || 0, q);
    const more = q - (old.get(c) || 0);
    if (more > 0) { const n = Math.min(more, left.get(c) || 0); t += n; left.set(c, (left.get(c) || 0) - n); }
    out.set(c, t);
  }
  return asItems(out);
}

// Same phone, same name, or one name ending in the other ("Phương Thảo", "Ngô Thị Phương Thảo").
function findSame(o, orders) {
  const a = plain(o.name);
  return orders.find(x => {
    if (o.phone && x.phone === o.phone) return true;
    const b = plain(x.name);
    if (!a || !b) return false;
    return a === b || a.endsWith(' ' + b) || b.endsWith(' ' + a);
  });
}

function tally(orders, names) {
  const m = new Map(names.map(n => [n, { name: n, q: 0, who: [] }]));
  orders.forEach(o => o.items.forEach(({ c, q }) => {
    if (!m.has(c)) m.set(c, { name: c, q: 0, who: [] });
    const r = m.get(c); r.q += q; r.who.push({ name: o.name, q });
  }));
  return [...m.values()].filter(r => r.q);
}

if (typeof module !== 'undefined') module.exports = { BASE_CAKES, norm, resolveCake, parseOrders, mergeItems, countOf, findSame, tally, phoneProblem, plain, amounts, spareLeft, stockFor, takeSpare, retake };
