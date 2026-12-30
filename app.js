{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const remember = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('banh.' + k)); localStorage.setItem('banh.' + k, JSON.stringify(v)); } catch { return null; } };

// ---------- state ----------
const { db, downloads } = Cloud;
let ready = false;
let lists = [], orders = [], listId = remember('list'), stopOrders = null;
let learned = { types: [], alias: {} };       // cakes and spellings the user has taught the page
let picks = {};                                // unknown cake text -> chosen cake, while previewing
let joins = {};                                // preview order -> existing order it is merged into
let editing = null;
let viewer = false;                            // opened with the password, read only
let share = null;                              // config/share while the locked copy is on

const colours = new Map(BASE_CAKES);
const names = () => [...BASE_CAKES.map(c => c[0]), ...learned.types];
const catalog = () => ({ names: names(), alias: learned.alias });
const list = () => lists.find(l => l.id === listId);

// ---------- storage ----------
async function save(path, data) { await db.doc(path).set(data); queueSync(path); }
async function drop(path) { await db.doc(path).delete(); queueSync(path); }
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const strip = ({ id, ...d }) => d;
const orderPath = id => `lists/${listId}/orders/${id}`;

function gotLists(a) {
  lists = a.sort((x, y) => (y.at || 0) - (x.at || 0));
  openList(list() ? listId : lists[0]?.id || null);
  drawLists(); drawAll();
}
// Stored values are data from elsewhere: keep only the fields and kinds the page expects.
const text = x => typeof x === 'string' ? x : '';
const cleanOrder = o => ({ id: String(o.id), name: text(o.name), note: text(o.note), via: text(o.via), phone: text(o.phone), at: Number(o.at) || 0,
  items: o.items.filter(i => i && typeof i.c === 'string' && Number(i.q) > 0).map(i => ({ c: i.c, q: Math.round(Number(i.q)) })) });
function gotOrders(a) {
  orders = a.filter(o => Array.isArray(o.items)).map(cleanOrder).sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1));
  drawAll(); drawPreview();
}
function openList(id) {
  if (viewer) { listId = id; remember('list', id); return gotOrders(seen.get(id)?.orders || []); }
  if (id === listId && stopOrders) return;
  listId = id; remember('list', id);
  stopOrders?.(); stopOrders = null; orders = [];
  if (!id) return;
  stopOrders = db.collection(`lists/${id}/orders`).onSnapshot(
    s => { if (id === listId) gotOrders(s.docs.map(x => ({ id: x.id, ...x.data() }))); },
    () => toast('Mất kết nối với sổ. Mở lại trang để thử lại.'));
}

function nextDay() {
  const d = new Date(); d.setDate(d.getDate() + 1);
  return ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][d.getDay()];
}
async function makeList(title) {
  const id = newId();
  await save(`lists/${id}`, { title, at: Date.now() });
  if (!lists.some(l => l.id === id)) lists.unshift({ id, title, at: Date.now() });
  openList(id); drawLists(); drawAll();
  return id;
}

// ---------- drawing ----------
function cakeStyle(name) {
  let c = colours.get(name);
  if (!c) { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360; c = [`hsl(${h} 60% 62%)`]; colours.set(name, c); }
  const w = 100 / c.length;
  return `background:repeating-linear-gradient(#0000 0 5px,#fff8 5px 7px),linear-gradient(90deg,${c.map((x, i) => `${x} ${i * w}% ${(i + 1) * w}%`).join(',')})`;
}
function drawLists() {
  $('list').hidden = !lists.length;
  $('list').innerHTML = lists.map(l => `<option value="${esc(l.id)}"${l.id === listId ? ' selected' : ''}>${esc(l.title)}</option>`).join('');
}
function drawAll() {
  const total = orders.reduce((a, o) => a + countOf(o), 0);
  $('sum').textContent = !ready ? 'Đang mở sổ…' : `${total} bánh, ${orders.length} khách`;
  $('word').disabled = !orders.length; $('copy').hidden = !orders.length; $('find').hidden = orders.length < 2; $('s-people').hidden = !orders.length;
  $('total').innerHTML = orders.length ? `<strong>${total}</strong> bánh cho ${orders.length} khách` : '';
  $('board').innerHTML = orders.length ? tally(orders, names()).map(r => `<li><span class="n">${r.q}</span><div><b>${esc(r.name)}</b>
    <div class="cakes" aria-hidden="true">${`<i class="cake" style="${cakeStyle(r.name)}"></i>`.repeat(Math.min(r.q, 60))}</div>
    <p class="soft">${r.who.map(w => esc(w.name || 'Chưa có tên').replace(/ /g, '&nbsp;') + (w.q > 1 ? `&nbsp;(x${w.q})` : '')).join(', ')}</p></div></li>`).join('')
    : `<li class="empty" style="display:block">${ready ? 'Chưa có đơn nào. Dán tin nhắn đặt bánh vào ô vàng, số lượng từng loại sẽ hiện ở đây.' : 'Đang mở sổ…'}</li>`;
  drawPeople();
}
function drawPeople() {
  const f = plain($('find').value);
  const rows = orders.map((o, i) => [o, i]).filter(([o]) => !f || plain([o.name, o.note, o.via, o.phone, ...o.items.map(x => x.c)].join(' ')).includes(f));
  $('people').innerHTML = rows.map(([o, i]) => {
    const bad = phoneProblem(o.phone);
    const meta = [o.note, o.via, o.phone].filter(Boolean).map(esc).join(' · ');
    return `<li><span class="i">${i + 1}</span><div><b>${esc(o.name || 'Chưa có tên')}</b>
      ${meta ? `<p class="soft meta">${meta}${bad ? ` <span class="hot">(${bad})</span>` : ''}</p>` : ''}
      <p>${o.items.map(x => `${x.q}&nbsp;${esc(x.c).replace(/ /g, '&nbsp;')}`).join(', ')}</p></div>
      <button class="quiet" data-edit="${esc(o.id)}" aria-label="Sửa đơn ${esc(o.name)}">Sửa</button></li>`;
  }).join('') || (orders.length ? '<li class="empty" style="display:block">Không tìm thấy khách nào.</li>' : '');
}

const keyOf = (o, i) => i + '|' + plain(o.name) + '|' + o.phone;
const cakeFor = it => it.how === 'new' && picks[it.key] ? picks[it.key] : it.name;
let parsed = [];
function drawPreview() {
  const text = $('paste').value;
  parsed = text.trim() ? parseOrders(text, catalog()) : [];
  const good = parsed.filter(o => o.items.length);
  $('clear').hidden = !text;
  $('add').disabled = !good.length || !ready;
  const n = good.reduce((a, o) => a + o.items.reduce((s, i) => s + i.q, 0), 0);
  $('add').textContent = good.length ? `Thêm ${good.length > 1 ? good.length + ' khách, ' : ''}${n} bánh` : 'Thêm vào danh sách';
  $('preview').innerHTML = parsed.map((o, i) => {
    const meta = [o.note, o.via, o.phone].filter(Boolean).map(esc).join(' · '), bad = phoneProblem(o.phone);
    const head = `<div><b>${esc(o.name || 'Chưa có tên')}</b>${meta ? ` <span class="soft">${meta}</span>` : ''}${bad ? ` <span class="hot">Số điện thoại ${bad}</span>` : ''}</div>`;
    if (!o.items.length) return `<li>${head}<p class="soft">Chưa thấy bánh nào nên dòng này sẽ được bỏ qua.</p></li>`;
    const same = findSame(o, orders), k = keyOf(o, i);
    return `<li>${head}${o.items.map(it => {
      const note = it.how === 'near' ? `<span class="soft">đọc từ “${esc(it.raw)}”</span>` : '';
      if (it.how !== 'new') return `<div class="it"><span>${it.q} ${esc(it.name)}</span>${note}</div>`;
      return `<div><label for="p-${esc(it.key).replace(/ /g, '-')}-${i}"><span class="hot">${it.q} ${esc(it.raw)}</span> là loại nào?</label><select id="p-${esc(it.key).replace(/ /g, '-')}-${i}" data-pick="${esc(it.key)}">
        <option value="">Loại mới: ${esc(it.name)}</option>${names().map(x => `<option${picks[it.key] === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
    }).join('')}${same ? `<label class="tick"><input type="checkbox" data-join="${esc(k)}" data-id="${esc(same.id)}"${joins[k] ? ' checked' : ''}>Đã có ${esc(same.name)} ở số ${orders.indexOf(same) + 1}. Gộp vào đơn đó</label>` : ''}</li>`;
  }).join('');
}

let toastTimer;
function toast(msg, undo) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = msg; b.hidden = !undo;
  b.onclick = () => { t.hidden = true; undo(); };
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 9000 : 5000);
}
const failed = () => toast('Chưa lưu được. Kiểm tra mạng rồi thử lại.');

// ---------- learning cake names ----------
async function learn(items) {
  const next = { types: [...learned.types], alias: { ...learned.alias } };
  let changed = false;
  for (const it of items) {
    if (it.how !== 'new') continue;
    if (picks[it.key]) { next.alias[it.key] = picks[it.key]; changed = true; }
    else if (![...names(), ...next.types].includes(it.name)) { next.types.push(it.name); changed = true; }
  }
  if (changed) { await save('config/cakes', next); learned = next; }
}

// ---------- actions ----------
$('paste').addEventListener('input', () => { remember('draft', $('paste').value); drawPreview(); });
$('preview').addEventListener('change', e => {
  const { pick, join, id } = e.target.dataset;
  if (pick !== undefined) picks[pick] = e.target.value;
  if (join !== undefined) { if (e.target.checked) joins[join] = id; else delete joins[join]; }
});
$('clear').onclick = () => { $('paste').value = ''; remember('draft', ''); picks = {}; joins = {}; drawPreview(); $('paste').focus(); };

$('add').onclick = async () => {
  const good = parsed.map((o, i) => [o, keyOf(o, i)]).filter(([o]) => o.items.length);
  if (!good.length) return;
  $('add').disabled = true;
  const undo = [];
  try {
    if (!list()) await makeList(nextDay());
    const at = listId;
    await learn(good.flatMap(([o]) => o.items));
    let t = Math.max(Date.now(), ...orders.map(o => (o.at || 0) + 1));
    const changed = new Map();
    for (const [o, k] of good) {
      const items = o.items.map(i => ({ c: cakeFor(i), q: i.q }));
      const into = joins[k] && (changed.get(joins[k]) || orders.find(x => x.id === joins[k]));
      const rec = into
        ? { ...into, items: mergeItems([...into.items, ...items]), phone: into.phone || o.phone, via: into.via || o.via, note: [into.note, o.note].filter(Boolean).join(', ') }
        : { id: newId(), name: o.name, note: o.note, via: o.via, phone: o.phone, items: mergeItems(items), at: t++ };
      const path = `lists/${at}/orders/${rec.id}`;
      undo.push(into ? () => save(path, strip(into)) : () => drop(path));
      changed.set(rec.id, rec);
      await save(path, strip(rec));
    }
    $('paste').value = ''; remember('draft', ''); picks = {}; joins = {};
    toast(good.length === 1 ? `Đã thêm đơn ${good[0][0].name || 'chưa có tên'}` : `Đã thêm ${good.length} đơn`,
      async () => { try { for (const f of undo.reverse()) await f(); toast('Đã hoàn tác'); } catch { failed(); } });
  } catch { failed(); }
  drawPreview();
};

// One line per cake: "Ngàn lớp 30"
const cakeText = () => tally(orders, names()).map(x => `${x.name} ${x.q}`).join('\n');

$('list').onchange = e => { openList(e.target.value); drawAll(); };
$('find').oninput = drawPeople;
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(cakeText()); toast('Đã chép danh sách cần làm'); } catch { toast('Không chép được trên máy này. Bấm Xuất, chọn Văn bản rồi chép tay.'); }
};
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

$('people').onclick = e => {
  if (viewer) return;
  const id = e.target.dataset.edit, o = id && orders.find(x => x.id === id);
  if (!o) return;
  editing = o;
  $('e-name').value = o.name; $('e-phone').value = o.phone; $('e-via').value = o.via; $('e-note').value = o.note;
  $('e-items').value = o.items.map(i => `${i.q} ${i.c}`).join('\n'); $('e-msg').textContent = '';
  $('d-edit').showModal();
};
$('f-edit').onsubmit = async e => {
  e.preventDefault();
  const read = parseOrders('x\n' + $('e-items').value, catalog()), items = read.flatMap(o => o.items);
  if (!items.length) { $('e-msg').textContent = 'Ghi ít nhất một loại bánh, ví dụ: 2 Dừa nướng.'; return; }
  if (read.length > 1 || read[0].note) { $('e-msg').textContent = 'Có dòng thiếu số lượng. Ghi như: 1 Dừa nướng.'; return; }
  const before = editing;
  try {
    picks = {}; await learn(items);
    await save(orderPath(before.id), { ...strip(before), name: $('e-name').value.trim(), phone: phoneDigits($('e-phone').value), via: $('e-via').value, note: $('e-note').value.trim(), items: mergeItems(items.map(i => ({ c: i.name, q: i.q }))) });
    $('d-edit').close();
    const path = orderPath(before.id);
    toast('Đã lưu đơn', () => save(path, strip(before)).catch(failed));
  } catch { $('e-msg').textContent = 'Chưa lưu được. Kiểm tra mạng rồi bấm lại.'; }
};
$('e-del').onclick = async () => {
  const o = editing, path = orderPath(o.id);
  try { await drop(path); $('d-edit').close(); toast(`Đã xóa đơn ${o.name}`, () => save(path, strip(o)).catch(failed)); }
  catch { $('e-msg').textContent = 'Chưa xóa được. Kiểm tra mạng rồi bấm lại.'; }
};

function drawManage() {
  $('m-new').value = lists.some(l => l.title === nextDay()) ? '' : nextDay(); $('m-cur').hidden = !list(); $('m-name').value = list()?.title || '';
  $('m-del').textContent = 'Xóa danh sách này'; $('m-del').dataset.sure = '';
  const a = [...Object.entries(learned.alias).map(([k, v]) => [`“${k}” là ${v}`, 'a', k]), ...learned.types.map(t => [t, 't', t])];
  $('m-learn').hidden = !a.length;
  $('learned').innerHTML = a.map(([t, kind, k]) => `<li><span>${esc(t)}</span><button class="quiet" data-kind="${kind}" data-k="${esc(k)}">Bỏ</button></li>`).join('');
}
$('manage').onclick = () => { drawManage(); $('d-manage').showModal(); };
$('f-new').onsubmit = async e => { e.preventDefault(); const t = $('m-new').value.trim(); if (!t || !ready) return; try { await makeList(t); $('d-manage').close(); toast(`Đã tạo danh sách ${t}`); } catch { failed(); } };
$('f-name').onsubmit = async e => { e.preventDefault(); const t = $('m-name').value.trim(), l = list(); if (!t || !l) return; try { await save(`lists/${l.id}`, { ...strip(l), title: t }); $('d-manage').close(); toast('Đã đổi tên'); } catch { failed(); } };
$('m-del').onclick = async () => {
  const b = $('m-del'), l = list();
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = `Bấm lần nữa để xóa ${orders.length} đơn`; return; }
  const old = orders.map(o => ({ ...o }));
  try {
    for (const o of old) await drop(`lists/${l.id}/orders/${o.id}`);
    await drop(`lists/${l.id}`);
    $('d-manage').close();
    toast(`Đã xóa danh sách ${l.title}`, async () => { try { await save(`lists/${l.id}`, strip(l)); for (const o of old) await save(`lists/${l.id}/orders/${o.id}`, strip(o)); openList(l.id); drawLists(); drawAll(); } catch { failed(); } });
  } catch { failed(); }
};
$('learned').onclick = async e => {
  const { kind, k } = e.target.dataset; if (!kind) return;
  const next = { types: learned.types.filter(t => !(kind === 't' && t === k)), alias: Object.fromEntries(Object.entries(learned.alias).filter(([a, v]) => !(kind === 'a' && a === k) && !(kind === 't' && v === k))) };
  try { await save('config/cakes', next); learned = next; drawManage(); drawAll(); drawPreview(); } catch { failed(); }
};

// ---------- export: a Word file, or plain text to paste ----------
const OPTS = ['byCake', 'byCustomer', 'phone', 'notes', 'phoneCheck'];
let lib;
const loadLib = () => lib ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/docx@9.5.1/dist/index.iife.js';
  s.onload = () => ok(window.docx); s.onerror = () => { lib = null; no(new Error('lib')); };
  document.head.append(s);
});
const fileName = t => (`Tong hop banh ${t}`).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w .-]+/g, ' ').replace(/\s+/g, ' ').trim() + '.docx';
const asText = () => $('w-asText').checked;
function drawKind() {
  const t = asText();
  $('w-textbox').hidden = !t; $('w-titlebox').hidden = $('w-ticks').hidden = t;
  $('w-go').textContent = t ? 'Chép văn bản' : 'Tải file Word'; $('w-msg').textContent = '';
  if (!t) loadLib().catch(() => {});
}
$('w-asWord').onchange = $('w-asText').onchange = () => { remember('kind', asText() ? 'text' : 'word'); drawKind(); };
$('word').onclick = () => {
  $(remember('kind') === 'text' ? 'w-asText' : 'w-asWord').checked = true;
  $('w-text').value = cakeText(); $('w-text').rows = Math.min(16, $('w-text').value.split('\n').length);
  const o = { byCake: true, byCustomer: true, phone: false, notes: true, phoneCheck: true, ...remember('word') };
  OPTS.forEach(k => { $('w-' + k).checked = o[k]; });
  $('w-title').value = list()?.title || ''; $('w-msg').textContent = ''; $('w-go').disabled = false;
  drawKind(); $('d-word').showModal();
};
$('f-word').onsubmit = async e => {
  e.preventDefault();
  if (asText()) {
    try { await navigator.clipboard.writeText($('w-text').value); $('d-word').close(); toast('Đã chép văn bản'); }
    catch { $('w-text').focus(); $('w-text').select(); $('w-msg').textContent = 'Máy này không cho chép tự động. Chữ đã được chọn sẵn, bạn bấm Sao chép.'; }
    return;
  }
  const opts = Object.fromEntries(OPTS.map(k => [k, $('w-' + k).checked])), title = $('w-title').value.trim();
  remember('word', opts);
  if (!opts.byCake && !opts.byCustomer) { $('w-msg').textContent = 'Chọn ít nhất một bảng.'; return; }
  $('w-go').disabled = true; $('w-msg').textContent = 'Đang tạo file…';
  try {
    const d = await loadLib();
    const blob = await d.Packer.toBlob(buildWord(d, { title, orders, names: names(), opts }, { tally, countOf, phoneProblem }));
    await downloads.save({ filename: fileName(title), data: blob });
    $('d-word').close(); toast(`Đã xuất ${fileName(title)}`);
  } catch (err) {
    $('w-msg').textContent = err?.message === 'lib' ? 'Chưa tải được phần tạo Word. Kiểm tra mạng rồi bấm lại.'
      : 'Chưa tạo được file. Bấm lại để thử.';
  }
  $('w-go').disabled = false;
};

// ---------- locked copy: the owner's side ----------
const LINK = location.origin + location.pathname;
const boxId = id => 'l-' + id;
let line = Promise.resolve(), timers = {};
// Rewrites the locked copy of one list, only when it differs from the book.
async function pushList(id) {
  if (!share) return;
  const { key, phone } = share, at = db.doc('share/' + boxId(id));
  const l = await db.doc('lists/' + id).get(), old = await at.get();
  if (!l.exists) { if (old.exists) await at.delete(); return; }
  const rows = (await db.collection(`lists/${id}/orders`).get()).docs.map(x => cleanOrder({ items: [], ...x.data(), id: x.id }));
  rows.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const plainText = JSON.stringify({ title: text(l.data().title), at: Number(l.data().at) || 0, orders: phone ? rows : rows.map(o => ({ ...o, phone: '' })) });
  if (old.exists && await Lock.open(key, boxId(id), old.data()) === plainText) return;
  await at.set({ ...await Lock.seal(key, boxId(id), plainText), t: Date.now() });
}
function queueSync(path) {
  const [top, id] = path.split('/');
  if (top !== 'lists' || !share) return;
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => { line = line.then(() => pushList(id)).catch(() => toast('Bản cho người xem chưa cập nhật. Mở lại trang để thử lại.')); }, 900);
}

async function drawShare() {
  $('s-msg').textContent = ''; $('s-go').disabled = false;
  const on = !!share;
  let pw = '';
  if (on) { try { const s = await db.doc('owner/share').get(); pw = s.exists ? text(s.data().password) : ''; } catch { /* shown as empty */ } }
  $('s-state').textContent = on ? 'Đang bật.' : 'Đang tắt. Đã có sẵn một mật khẩu mạnh, bấm Bật để dùng.';
  $('s-pw').value = pw || Lock.makePassword();
  $('s-phone').checked = on ? !!share.phone : true;
  $('s-go').textContent = on ? 'Lưu thay đổi' : 'Bật'; $('s-off').hidden = !on; $('s-link').hidden = !on;
}
const copyText = async (t, ok, box) => { try { await navigator.clipboard.writeText(t); $('s-msg').textContent = ''; toast(ok); } catch { box?.focus(); box?.select(); $('s-msg').textContent = box ? 'Chữ đã được chọn sẵn, bạn bấm Sao chép.' : t; } };
$('share').onclick = async () => {
  if (!Lock.usable()) { toast('Trình duyệt này không hỗ trợ mã hóa. Thử trình duyệt khác.'); return; }
  await drawShare(); $('d-share').showModal();
};
$('s-new').onclick = () => { $('s-pw').value = Lock.makePassword(); };
$('s-copy').onclick = () => copyText($('s-pw').value, 'Đã chép mật khẩu', $('s-pw'));
$('s-link').onclick = () => copyText(LINK, 'Đã chép link');
$('f-share').onsubmit = async e => {
  e.preventDefault();
  const password = $('s-pw').value.trim(), phone = $('s-phone').checked;
  if (password.length < 8) { $('s-msg').textContent = 'Mật khẩu cần ít nhất 8 ký tự.'; return; }
  $('s-go').disabled = true; $('s-state').textContent = 'Đang mã hóa và lưu…';
  try {
    const salt = Lock.newSalt(), key = await Lock.keyFrom(password, salt), next = { key, salt, phone, at: Date.now() };
    await line;
    await db.doc('owner/share').set({ password });
    await db.doc('config/share').set(next); share = next;
    await db.doc('share/meta').set({ salt, iter: Lock.ITER, check: await Lock.seal(key, 'meta', 'ok') });
    for (const l of lists) await pushList(l.id);
    await drawShare(); toast('Đã bật xem bằng mật khẩu');
  } catch { $('s-state').textContent = ''; $('s-msg').textContent = 'Chưa lưu được. Kiểm tra mạng rồi bấm lại.'; }
  $('s-go').disabled = false;
};
$('s-off').onclick = async () => {
  try {
    await line; share = null;
    for (const x of (await db.collection('share').get()).docs) await db.doc('share/' + x.id).delete();
    await db.doc('config/share').delete(); await db.doc('owner/share').delete();
    $('d-share').close(); toast('Đã tắt. Mật khẩu cũ không xem được nữa.');
  } catch { $('s-msg').textContent = 'Chưa tắt hết được. Kiểm tra mạng rồi bấm lại.'; }
};

// ---------- locked copy: the visitor's side ----------
const seen = new Map();                        // list id -> opened list
let meta = null, viewKey = null, stopSeen = null;
const mode = m => { document.body.className = m; };
function gate(info, form) {
  // Nothing already opened stays on the page once it is locked again.
  seen.clear(); lists = []; orders = []; $('w-text').value = ''; drawLists(); drawAll();
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  mode('lock'); $('g-form').style.display = form ? 'grid' : 'none'; $('h-gate').textContent = form ? 'Nhập mật khẩu để xem đơn' : 'Chưa xem được sổ'; $('g-info').textContent = info;
}
async function unlock(key) {
  if (!meta || await Lock.open(key, 'meta', meta.check || {}) !== 'ok') return false;
  viewKey = key;
  stopSeen?.();
  stopSeen = db.collection('share').onSnapshot(async s => {
    const got = await Promise.all(s.docs.filter(x => x.id.startsWith('l-')).map(async x => [x.id.slice(2), await Lock.open(key, x.id, x.data())]));
    if (key !== viewKey) return;
    seen.clear();
    for (const [id, t] of got) { if (!t) continue; const d = JSON.parse(t); seen.set(id, { title: text(d.title), at: Number(d.at) || 0, orders: Array.isArray(d.orders) ? d.orders : [] }); }
    ready = true; mode('view');
    gotLists([...seen].map(([id, d]) => ({ id, title: d.title, at: d.at })));
  }, () => toast('Mất kết nối. Mở lại trang để thử lại.'));
  return true;
}
function openView() {
  viewer = true;
  if (!Lock.usable()) return gate('Trình duyệt này không mở được sổ có mật khẩu. Thử trình duyệt khác.', false);
  let first = true;
  db.doc('share/meta').onSnapshot(async s => {
    const old = meta?.salt;
    if (!s.exists) { if (s.metadata.fromCache) return; meta = null; viewKey = null; stopSeen?.(); seen.clear(); orders = []; return gate('Chủ sổ chưa bật xem bằng mật khẩu, hoặc đã tắt.', false); }
    meta = s.data();
    if (!first && old === meta.salt) return;
    first = false; viewKey = null; stopSeen?.();
    const kept = remember('view');
    if (kept && kept.salt === meta.salt && await unlock(kept.key)) return;
    gate(old ? 'Mật khẩu đã đổi. Hỏi chủ sổ mật khẩu mới.' : 'Hỏi chủ sổ nếu bạn chưa có mật khẩu.', true);
  }, e => gate(e.code === 'permission-denied' ? 'Sổ chưa có luật bảo mật. Chủ sổ dán file firestore.rules vào Firestore, thẻ Rules.' : 'Không kết nối được. Mở lại trang để thử lại.', false));
}
$('g-show').onchange = e => { $('g-pw').type = e.target.checked ? 'text' : 'password'; };
$('f-gate').onsubmit = async e => {
  e.preventDefault();
  const pw = $('g-pw').value; if (!pw.trim() || !meta) return;
  $('g-go').disabled = true; $('g-msg').textContent = 'Đang mở…';
  const salt = meta.salt, key = await Lock.keyFrom(pw, salt, Math.min(Number(meta.iter) || Lock.ITER, 5e6));
  if (await unlock(key)) { $('g-msg').textContent = ''; $('g-pw').value = ''; if ($('g-keep').checked) remember('view', { salt, key }); }
  else { $('g-msg').textContent = 'Mật khẩu không đúng.'; $('g-pw').select(); }
  $('g-go').disabled = false;
};

// ---------- start ----------
function openBook(slow) {
  remember('editor', true); mode(''); $('share').hidden = false;
  const lost = () => { clearTimeout(slow); toast('Mất kết nối với sổ. Mở lại trang để thử lại.'); };
  let checked = false;
  const checkAll = () => { if (!checked && ready && share) { checked = true; lists.forEach(l => queueSync('lists/' + l.id)); } };
  db.doc('config/cakes').onSnapshot(s => {
    const d = s.exists ? s.data() : {};
    learned = { types: Array.isArray(d.types) ? d.types.filter(t => typeof t === 'string') : [], alias: { ...(d.alias || {}) } };
    drawAll(); drawPreview();
  }, lost);
  db.doc('config/share').onSnapshot(s => { share = s.exists ? { ...s.data() } : null; checkAll(); }, lost);
  db.collection('lists').onSnapshot(s => {
    if (!s.metadata.fromCache) { clearTimeout(slow); ready = true; }
    if (s.docs.length || !s.metadata.fromCache) gotLists(s.docs.map(x => ({ id: x.id, title: text(x.data().title), at: Number(x.data().at) || 0 })));
    drawPreview(); checkAll();
  }, lost);
}

// ---------- signing in ----------
const signError = e => ({
  'auth/popup-closed-by-user': 'Bạn đã đóng cửa sổ đăng nhập.', 'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'Trình duyệt chặn cửa sổ đăng nhập. Cho phép cửa sổ bật lên rồi thử lại.',
  'auth/unauthorized-domain': `Vào Firebase, Security, Authentication, thẻ Settings, Authorized domains, thêm ${location.hostname}.`,
  'auth/operation-not-allowed': 'Vào Firebase, Security, Authentication, thẻ Sign-in method, bật Google.',
  'auth/configuration-not-found': 'Vào Firebase, Security, Authentication, thẻ Sign-in method, bật Google.',
}[e?.code] ?? `Chưa đăng nhập được (${e?.code || 'lỗi mạng'}). Nếu đang mở trong Zalo hoặc Facebook, hãy mở bằng Safari hoặc Chrome.`);
$('g-in').onclick = async () => { $('g-msg').textContent = ''; try { await Cloud.signIn(); location.reload(); } catch (e) { $('g-msg').textContent = signError(e); } };
$('g-out').onclick = $('m-out').onclick = async () => { remember('editor', false); await Cloud.signOut(); location.reload(); };

// ---------- backup file ----------
$('m-export').onclick = async () => {
  try {
    const out = { v: 1, cakes: learned, lists: [] };
    for (const l of lists) out.lists.push({ ...l, orders: (await db.collection(`lists/${l.id}/orders`).get()).docs.map(x => cleanOrder({ items: [], ...x.data(), id: x.id })) });
    await downloads.save({ filename: 'so-don-banh-sao-luu.json', data: JSON.stringify(out, null, 1) });
  } catch { $('m-msg').textContent = 'Chưa tải được. Kiểm tra mạng rồi bấm lại.'; }
};
let incoming = null;
$('m-pick').onclick = () => $('m-file').click();
$('m-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; incoming = null; $('m-import').hidden = true; $('m-msg').textContent = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text()), okId = x => /^[\w-]{1,80}$/.test(x);
    const ls = d.lists.filter(l => okId(l.id)).map(l => ({ id: l.id, title: text(l.title), at: Number(l.at) || Date.now(), orders: l.orders.filter(o => okId(o.id) && Array.isArray(o.items)).map(cleanOrder) }));
    if (!ls.length) throw 0;
    incoming = { lists: ls, types: (d.cakes?.types || []).filter(t => typeof t === 'string'), alias: d.cakes?.alias || {} };
    $('m-found').textContent = `Có ${ls.length} danh sách, ${ls.reduce((a, l) => a + l.orders.length, 0)} đơn. Đơn trùng mã sẽ được ghi đè.`;
    $('m-import').hidden = false;
  } catch { $('m-msg').textContent = 'File này không phải bản sao lưu của sổ.'; }
};
$('m-load').onclick = async () => {
  $('m-load').disabled = true;
  try {
    const next = { types: [...new Set([...learned.types, ...incoming.types])], alias: { ...incoming.alias, ...learned.alias } };
    if (incoming.types.length || Object.keys(incoming.alias).length) await save('config/cakes', next);
    for (const { orders: os, id, ...l } of incoming.lists) {
      await save(`lists/${id}`, l);
      for (let i = 0; i < os.length; i += 10) await Promise.all(os.slice(i, i + 10).map(o => save(`lists/${id}/orders/${o.id}`, strip(o))));
    }
    const n = incoming.lists.reduce((a, l) => a + l.orders.length, 0);
    openList(incoming.lists[0].id); drawLists(); $('m-import').hidden = true; $('d-manage').close(); toast(`Đã nhập ${n} đơn`);
  } catch { $('m-msg').textContent = 'Chưa nhập hết. Kiểm tra mạng rồi bấm lại.'; }
  $('m-load').disabled = false;
};

async function start() {
  $('paste').value = remember('draft') ?? '';
  drawAll(); drawPreview();
  if (!Cloud.configured) return gate('Chưa có cấu hình Firebase. Mở file config.js trên GitHub, dán khối firebaseConfig vào rồi tải lại trang.', false);
  if (remember('editor')) mode('');
  Cloud.notices.slow = () => toast('Mạng yếu. Giữ trang mở, đơn sẽ tự lưu khi có mạng.');
  Cloud.notices.lost = failed;
  const slow = setTimeout(() => { if (!ready) $('sum').textContent = $('wait').textContent = 'Chưa kết nối được, đang thử lại…'; }, 10000);
  let me;
  try { me = await Cloud.open(); }
  catch (e) { clearTimeout(slow); return gate(`Không kết nối được Firebase (${e?.code || 'lỗi mạng'}). Kiểm tra mạng và file config.js rồi tải lại trang.`, false); }
  if (me.owner) {
    $('m-email').textContent = `Đang đăng nhập: ${me.email}`;
    openBook(slow);
    Cloud.exposed().then(x => { $('warn').hidden = !x; }, () => {});
    return;
  }
  remember('editor', false);
  $('g-owner').hidden = false; $('g-in').hidden = !!me.email; $('g-out').hidden = !me.email;
  if (me.email) $('g-who').textContent = `${me.email} chưa có quyền nhập đơn. Kiểm tra email trong luật Firestore, hoặc đăng xuất.`;
  openView();
}
start();
}
