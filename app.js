{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const remember = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('banh.' + k)); localStorage.setItem('banh.' + k, JSON.stringify(v)); } catch { return null; } };

// ---------- state ----------
const { db } = Book;
let ready = false;
let lists = [], orders = [], listId = remember('list'), stopOrders = null;
let learned = { types: [], alias: {} };       // cakes and spellings the user has taught the page
let picks = {};                                // unknown cake text -> chosen cake, while previewing
let joins = {};                                // preview order -> existing order it is merged into
let editing = null, spare = null;              // spare: the list's spare card, if it has one
let viewer = false;                            // opened with the password, read only

const colours = new Map(BASE_CAKES);
const names = () => [...BASE_CAKES.map(c => c[0]), ...learned.types];
const catalog = () => ({ names: names(), alias: learned.alias });
const list = () => lists.find(l => l.id === listId);

// ---------- storage ----------
const save = (path, data) => db.doc(path).set(data);
const drop = path => db.doc(path).delete();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const strip = ({ id, ...d }) => d;
// An order as it is stored.
const toDoc = ({ id, stock, ...d }) => stock ? { ...d, items: stock } : d;
const people = () => orders.filter(o => o !== spare);
const numberOf = o => o === spare ? 'Dư' : people().indexOf(o) + 1;
const orderPath = id => `lists/${listId}/orders/${id}`;

function gotLists(a) {
  lists = a.sort((x, y) => (y.at || 0) - (x.at || 0));
  openList(list() ? listId : lists[0]?.id || null);
  drawLists(); drawAll();
}
// Stored values are data from elsewhere: keep only the fields and kinds the page expects.
const text = x => typeof x === 'string' ? x : '';
const cleanItems = a => a.filter(i => i && typeof i.c === 'string' && Number(i.q) > 0).map(i => ({ c: i.c, q: Math.round(Number(i.q)) }));
const cleanOrder = o => ({ id: String(o.id), name: text(o.name), note: text(o.note), via: text(o.via), phone: text(o.phone), at: Number(o.at) || 0,
  items: cleanItems(o.items), ...(o.spare === true ? { spare: true } : Array.isArray(o.took) && o.took.length ? { took: cleanItems(o.took) } : {}) });
function gotOrders(a) {
  orders = a.filter(o => Array.isArray(o.items)).map(cleanOrder).sort((x, y) => (x.at || 0) - (y.at || 0) || (x.id < y.id ? -1 : 1));
  // The spare card shows what is left; its full stock is kept beside it for saving.
  spare = orders.find(o => o.spare) || null;
  if (spare) { spare.stock = spare.items; spare.items = spareLeft(spare.stock, orders); orders = [spare, ...orders.filter(o => o !== spare)]; }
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
  $('sum').textContent = !ready ? 'Đang mở sổ…' : `${total} bánh, ${people().length} khách`;
  $('word').disabled = !orders.length; $('copy').hidden = !orders.length; $('find').hidden = orders.length < 2; $('s-people').hidden = !orders.length;
  $('total').innerHTML = orders.length ? `<strong>${total}</strong> bánh cho ${people().length} khách${spare && countOf(spare) ? `, gồm ${countOf(spare)} bánh dư` : ''}` : '';
  $('board').innerHTML = orders.length ? tally(orders, names()).map(r => `<li><span class="n">${r.q}</span><div><b>${esc(r.name)}</b>
    <div class="cakes" aria-hidden="true">${`<i class="cake" style="${cakeStyle(r.name)}"></i>`.repeat(Math.min(r.q, 60))}</div>
    <p class="soft">${r.who.map(w => esc(w.name || 'Chưa có tên').replace(/ /g, '&nbsp;') + (w.q > 1 ? `&nbsp;(x${w.q})` : '')).join(', ')}</p></div></li>`).join('')
    : `<li class="empty" style="display:block">${ready ? 'Chưa có đơn nào. Dán tin nhắn đặt bánh vào ô vàng, số lượng từng loại sẽ hiện ở đây.' : 'Đang mở sổ…'}</li>`;
  drawPeople();
}
function drawPeople() {
  const f = plain($('find').value);
  const rows = orders.filter(o => !f || plain([o.name, o.note, o.via, o.phone, ...o.items.map(x => x.c)].join(' ')).includes(f));
  $('people').innerHTML = rows.map(o => {
    const bad = phoneProblem(o.phone);
    const meta = [o.note, o.via, o.phone].filter(Boolean).map(esc).join(' · ');
    return `<li${o === spare ? ' class="spare"' : ''}><span class="i">${numberOf(o)}</span><div><b>${esc(o.name || 'Chưa có tên')}</b>
      ${meta ? `<p class="soft meta">${meta}${bad ? ` <span class="hot">(${bad})</span>` : ''}</p>` : ''}
      <p>${o.items.map(x => `${x.q}&nbsp;${esc(x.c).replace(/ /g, '&nbsp;')}`).join(', ') || 'Đã hết bánh dư'}</p></div>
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
  const left = amounts(spare?.items);
  $('preview').innerHTML = parsed.map((o, i) => {
    const meta = [o.note, o.via, o.phone].filter(Boolean).map(esc).join(' · '), bad = phoneProblem(o.phone);
    const head = `<div><b>${esc(o.name || 'Chưa có tên')}</b>${meta ? ` <span class="soft">${meta}</span>` : ''}${bad ? ` <span class="hot">Số điện thoại ${bad}</span>` : ''}</div>`;
    if (!o.items.length) return `<li>${head}<p class="soft">Chưa thấy bánh nào nên dòng này sẽ được bỏ qua.</p></li>`;
    const same = findSame(o, orders), k = keyOf(o, i), toSpare = same && same === spare && joins[k];
    const got = toSpare ? [] : takeSpare(o.items.map(it => ({ c: cakeFor(it), q: it.q })), left);
    return `<li>${head}${o.items.map(it => {
      const note = it.how === 'near' ? `<span class="soft">đọc từ “${esc(it.raw)}”</span>` : '';
      if (it.how !== 'new') return `<div class="it"><span>${it.q} ${esc(it.name)}</span>${note}</div>`;
      return `<div><label for="p-${esc(it.key).replace(/ /g, '-')}-${i}"><span class="hot">${it.q} ${esc(it.raw)}</span> là loại nào?</label><select id="p-${esc(it.key).replace(/ /g, '-')}-${i}" data-pick="${esc(it.key)}">
        <option value="">Loại mới: ${esc(it.name)}</option>${names().map(x => `<option${picks[it.key] === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>`;
    }).join('')}${got.length ? `<p class="soft">Lấy từ thẻ dư: ${got.map(x => `${x.q} ${esc(x.c)}`).join(', ')}</p>` : ''}${same ? `<label class="tick"><input type="checkbox" id="j-${i}" data-join="${esc(k)}" data-id="${esc(same.id)}"${joins[k] ? ' checked' : ''}>Đã có ${esc(same.name)} ở ${same === spare ? 'thẻ dư' : 'số ' + numberOf(same)}. Gộp vào đơn đó</label>` : ''}</li>`;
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
  if (pick !== undefined || join !== undefined) { const id = e.target.id; drawPreview(); if (id) $(id)?.focus(); }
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
    const changed = new Map(), left = amounts(spare?.items);
    let used = 0;
    for (const [o, k] of good) {
      const items = o.items.map(i => ({ c: cakeFor(i), q: i.q }));
      const into = joins[k] && (changed.get(joins[k]) || orders.find(x => x.id === joins[k]));
      const got = into?.spare ? [] : takeSpare(items, left);
      used += countOf({ items: got });
      const took = mergeItems([...(into?.took || []), ...got]);
      const rec = into
        ? { ...into, ...(into.spare ? { stock: mergeItems([...into.stock, ...items]) } : { took }), items: mergeItems([...into.items, ...items]), phone: into.phone || o.phone, via: into.via || o.via, note: [into.note, o.note].filter(Boolean).join(', ') }
        : { id: newId(), name: o.name, note: o.note, via: o.via, phone: o.phone, items: mergeItems(items), at: t++, ...(took.length ? { took } : {}) };
      const path = `lists/${at}/orders/${rec.id}`;
      undo.push(into ? () => save(path, toDoc(into)) : () => drop(path));
      changed.set(rec.id, rec);
      await save(path, toDoc(rec));
    }
    $('paste').value = ''; remember('draft', ''); picks = {}; joins = {};
    toast((good.length === 1 ? `Đã thêm đơn ${good[0][0].name || 'chưa có tên'}` : `Đã thêm ${good.length} đơn`) + (used ? `, lấy ${used} bánh từ thẻ dư` : ''),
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
  $('e-name').value = o.name; $('e-phone').value = o.phone; $('e-via').value = o.via; $('e-note').value = o.note; $('e-spare').checked = o === spare;
  $('e-items').value = o.items.map(i => `${i.q} ${i.c}`).join('\n'); $('e-msg').textContent = '';
  $('d-edit').showModal();
};
$('f-edit').onsubmit = async e => {
  e.preventDefault();
  const read = parseOrders('x\n' + $('e-items').value, catalog()), items = read.flatMap(o => o.items);
  const nowSpare = $('e-spare').checked;
  if (!items.length && !nowSpare) { $('e-msg').textContent = 'Ghi ít nhất một loại bánh, ví dụ: 2 Dừa nướng.'; return; }
  if (read.length > 1 || read[0].note) { $('e-msg').textContent = 'Có dòng thiếu số lượng. Ghi như: 1 Dừa nướng.'; return; }
  const before = editing, was = spare, undo = [];
  try {
    picks = {}; await learn(items);
    const cakes = mergeItems(items.map(i => ({ c: i.name, q: i.q })));
    const { stock, spare: _, took, ...rest } = before;
    const next = { ...rest, name: $('e-name').value.trim(), phone: phoneDigits($('e-phone').value), via: $('e-via').value, note: $('e-note').value.trim(), items: cakes };
    if (nowSpare) {
      // The amounts typed are what should be left now.
      next.spare = true; next.stock = stockFor(cakes, orders, before);
      if (was && was !== before) { const { stock: a, spare: b, ...plainOrder } = was; undo.push([was.id, toDoc(was)]); await save(orderPath(was.id), strip(plainOrder)); }
    } else if (was !== before) {
      const t = retake(before, cakes, amounts(spare?.items));
      if (t.length) next.took = t;
    }
    undo.push([before.id, toDoc(before)]);
    await save(orderPath(before.id), toDoc(next));
    $('d-edit').close();
    const at = listId;
    toast('Đã lưu đơn', async () => { try { for (const [id, d] of undo) await save(`lists/${at}/orders/${id}`, d); } catch { failed(); } });
  } catch { $('e-msg').textContent = 'Chưa lưu được. Kiểm tra mạng rồi bấm lại.'; }
};
$('e-del').onclick = async () => {
  const o = editing, path = orderPath(o.id);
  try { await drop(path); $('d-edit').close(); toast(`Đã xóa đơn ${o.name}${o.took && spare ? `, trả ${countOf({ items: o.took })} bánh về thẻ dư` : ''}`, () => save(path, toDoc(o)).catch(failed)); }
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
    toast(`Đã xóa danh sách ${l.title}`, async () => { try { await save(`lists/${l.id}`, strip(l)); for (const o of old) await save(`lists/${l.id}/orders/${o.id}`, toDoc(o)); openList(l.id); drawLists(); drawAll(); } catch { failed(); } });
  } catch { failed(); }
};
$('learned').onclick = async e => {
  const { kind, k } = e.target.dataset; if (!kind) return;
  const next = { types: learned.types.filter(t => !(kind === 't' && t === k)), alias: Object.fromEntries(Object.entries(learned.alias).filter(([a, v]) => !(kind === 'a' && a === k) && !(kind === 't' && v === k))) };
  try { await save('config/cakes', next); learned = next; drawManage(); drawAll(); drawPreview(); } catch { failed(); }
};

// ---------- export: a Word file, or plain text to paste ----------
// A page cannot tell whether the browser really kept a file, so it hands the file over and says where to look.
const TYPES = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', json: 'application/json' };
const UA = navigator.userAgent;
const IOS = /iPhone|iPad|iPod/i.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const PHONE = IOS || /Android/i.test(UA);
const INSIDE = /Zalo|FBAN|FBAV|FB_IAB|Instagram|KAKAOTALK|NAVER|Line\/|TikTok|musical_ly|; wv\)/i.test(UA);   // opened inside another app
let outFile = null, fileUrl = '';
function offerFile(filename, data) {
  outFile = new File([data], filename, { type: TYPES[filename.split('.').pop()] || '' });
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(outFile);
  $('x-get').href = fileUrl; $('x-get').download = filename; $('x-name').textContent = filename;
  let share = false;
  try { share = PHONE && !!navigator.canShare?.({ files: [outFile] }); } catch { /* not offered */ }
  $('x-share').hidden = !share;
  $('x-where').textContent = INSIDE ? 'Trang đang mở bên trong một ứng dụng khác như Zalo hoặc Facebook, nên thường không lưu được file. Bấm dấu ⋯ ở góc màn hình, chọn mở bằng Safari hoặc Chrome, rồi xuất lại.'
    : share ? `Bấm Lưu hoặc gửi file, rồi chọn ${IOS ? 'Lưu vào Tệp' : 'nơi lưu'}, hoặc chọn Zalo để gửi luôn.${IOS ? ' Nếu bấm Tải về máy, file nằm trong ứng dụng Tệp, mục Tải về.' : ''}`
    : IOS ? 'Bấm Tải về máy. File nằm trong ứng dụng Tệp, mục Tải về.'
    : PHONE ? 'Bấm Tải về máy. File nằm trong ứng dụng Files (Tệp), mục Tải xuống.'
    : 'File đang được tải về thư mục Downloads (Tải xuống). Bấm Ctrl + J để xem các file vừa tải. Nếu không thấy, bấm Tải về máy.';
  $('d-file').showModal();
  if (!PHONE) $('x-get').click();
}
$('x-share').onclick = async () => {
  try { await navigator.share({ files: [outFile] }); $('d-file').close(); }
  catch (e) { if (e?.name !== 'AbortError') $('x-where').textContent = 'Máy này không gửi được file kiểu này. Bấm Tải về máy.'; }
};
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
    $('d-word').close(); offerFile(fileName(title), blob);
  } catch (err) {
    $('w-msg').textContent = err?.message === 'lib' ? 'Chưa tải được phần tạo Word. Kiểm tra mạng rồi bấm lại.'
      : 'Chưa tạo được file. Bấm lại để thử.';
  }
  $('w-go').disabled = false;
};

// ---------- sharing with a password (owner) ----------
const LINK = location.origin + location.pathname;
const forEdit = () => $('s-asEdit').checked;
function drawShare() {
  const e = forEdit(), v = e ? Book.edit : Book.view, on = !!v;
  $('s-about').textContent = e ? 'Người có link và mật khẩu này thêm, sửa, xóa được đơn và thấy mọi số điện thoại. Chỉ đưa cho người thật tin cậy.' : 'Người có link và mật khẩu này xem được mọi danh sách, không sửa được gì.';
  $('s-rule').textContent = `Nếu tự đặt, dùng ít nhất ${e ? 12 : 8} ký tự và đừng dùng lại mật khẩu của tài khoản khác.`;
  $('s-phonebox').hidden = e;
  $('s-msg').textContent = ''; $('s-go').disabled = false;
  $('s-state').textContent = on ? 'Đang bật.' : 'Đang tắt. Đã có sẵn một mật khẩu mạnh, bấm Bật để dùng.';
  $('s-pw').value = on ? v.password : Lock.makePassword();
  $('s-phone').checked = Book.view ? Book.view.phone : true;
  $('s-go').textContent = on ? 'Lưu thay đổi' : 'Bật'; $('s-off').hidden = !on; $('s-link').hidden = !on;
}
$('s-asView').onchange = $('s-asEdit').onchange = drawShare;
const copyText = async (t, ok, box, msg) => { try { await navigator.clipboard.writeText(t); msg.textContent = ''; toast(ok); } catch { box?.focus(); box?.select(); msg.textContent = box ? 'Chữ đã được chọn sẵn, bạn bấm Sao chép.' : t; } };
const CUT = 'Người sửa cũ không đọc được bản mới nữa. Để họ không ghi được vào kho, vào Quản lý, Đổi mã GitHub, tạo lại mã rồi dán mã mới.';
$('share').onclick = () => { drawShare(); $('d-share').showModal(); };
$('s-new').onclick = () => { $('s-pw').value = Lock.makePassword(); };
$('s-copy').onclick = () => copyText($('s-pw').value, 'Đã chép mật khẩu', $('s-pw'), $('s-msg'));
$('s-link').onclick = () => copyText(LINK, 'Đã chép link', null, $('s-msg'));
$('f-share').onsubmit = async e => {
  e.preventDefault();
  const password = $('s-pw').value.trim(), phone = $('s-phone').checked;
  const ed = forEdit(), was = ed && Book.edit, least = ed ? 12 : 8;
  if (password.length < least) { $('s-msg').textContent = `Mật khẩu cần ít nhất ${least} ký tự.`; return; }
  if (password === (ed ? Book.view : Book.edit)?.password) { $('s-msg').textContent = 'Mật khẩu xem và mật khẩu sửa phải khác nhau.'; return; }
  if (was && was.password === password) { $('d-share').close(); return; }
  $('s-go').disabled = true; $('s-state').textContent = 'Đang mã hóa và lưu…';
  try { await (ed ? Book.setEdit(password) : Book.setView({ password, phone })); drawShare(); toast(ed ? 'Đã bật mật khẩu người sửa' : 'Đã bật mật khẩu người xem'); if (was) $('s-msg').textContent = CUT; }
  catch (err) { drawShare(); $('s-msg').textContent = `${why(err)} App sẽ tự lưu lại khi được.`; }
};
$('s-off').onclick = async () => {
  const ed = forEdit();
  try { await (ed ? Book.setEdit(null) : Book.setView(null)); drawShare(); toast(ed ? 'Đã tắt mật khẩu người sửa' : 'Đã tắt mật khẩu người xem'); if (ed) $('s-msg').textContent = CUT; }
  catch (err) { $('s-msg').textContent = `${why(err)} App sẽ tự lưu lại khi được.`; }
};

// ---------- opening the book (owner) ----------
const why = e => ({
  offline: 'Không có mạng.', token: 'Mã GitHub sai hoặc đã hết hạn.', busy: 'GitHub đang giới hạn lượt truy cập, thử lại sau ít phút.',
  denied: 'Mã GitHub chưa có quyền ghi. Tạo lại mã với kho này và quyền Contents: Read and write.',
  norepo: `Không thấy kho ${Book.owner}/${Book.repo}.`, empty: 'Kho chưa có file nào.', password: 'Mật khẩu chủ sổ không đúng.',
  revoked: 'Mật khẩu người sửa đã đổi hoặc đã tắt. Hỏi chủ sổ.', full: 'Sổ đã đầy. Tải bản sao lưu rồi xóa bớt danh sách cũ.', gone: 'Không thấy file của sổ trên GitHub.',
}[e?.code] || `GitHub báo lỗi ${e?.status || ''}.`);
let token = '', step = 1, fresh = false;
function askOwner(retoken) {
  step = 1; token = ''; $('o-1').hidden = false; $('o-2').hidden = true; $('o-token').value = ''; $('o-msg').textContent = '';
  $('t-owner').textContent = retoken ? 'Đổi mã GitHub' : 'Mở sổ để nhập đơn'; $('o-go').textContent = retoken ? 'Lưu mã' : 'Tiếp tục'; $('o-go').disabled = false;
  $('o-repo').textContent = Book.repo;
  $('o-link').href = `https://github.com/settings/personal-access-tokens/new?name=So+don+banh&description=Ghi+don+vao+kho+${encodeURIComponent(Book.repo)}&expires_in=360&contents=write`;
  $('d-owner').showModal();
}
$('g-in').onclick = () => askOwner(false);
$('m-token').onclick = () => { $('d-manage').close(); askOwner(true); };
$('warn-b').onclick = () => askOwner(true);
$('o-new').onclick = () => { $('o-pw').value = Lock.makePassword(); $('o-kept').checked = false; };
$('o-copy').onclick = () => copyText($('o-pw').value, 'Đã chép mật khẩu', $('o-pw'), $('o-msg'));
$('f-owner').onsubmit = async e => {
  e.preventDefault();
  const say = t => { $('o-msg').textContent = t; };
  if (step === 2 && $('o-pw').value.trim().length < 8) return say('Mật khẩu cần ít nhất 8 ký tự.');
  if (step === 2 && fresh && !$('o-kept').checked) return say('Cất mật khẩu trước rồi đánh dấu vào ô. Quên mật khẩu này thì không ai mở lại sổ được.');
  if (step === 1 && !(token = $('o-token').value.trim())) return say('Dán mã GitHub vào ô.');
  $('o-go').disabled = true; say('Đang kiểm tra…');
  try {
    if (step === 1) {
      const { exists } = await Book.check(token);
      if (Book.hasKey() && exists) { Book.setToken(token); location.reload(); return; }
      step = 2; fresh = !exists; say('');
      $('o-1').hidden = true; $('o-2').hidden = false; $('o-make').hidden = !fresh;
      $('o-pw').type = fresh ? 'text' : 'password'; $('o-pw').value = fresh ? Lock.makePassword() : ''; $('o-kept').checked = false;
      $('t-owner').textContent = fresh ? 'Tạo mật khẩu chủ sổ' : 'Nhập mật khẩu chủ sổ';
      $('o-info').textContent = fresh ? 'Mật khẩu này mở toàn bộ sổ khi bạn dùng máy khác. Chỉ mình bạn giữ, đừng gửi cho người xem. Quên là không mở lại được.' : 'Nhập mật khẩu bạn đã cất khi tạo sổ.';
      $('o-go').textContent = fresh ? 'Tạo sổ' : 'Mở sổ';
    } else {
      await (fresh ? Book.create(token, $('o-pw').value) : Book.enter(token, $('o-pw').value));
      location.reload(); return;
    }
  } catch (err) { say(why(err)); }
  $('o-go').disabled = false;
};
$('m-out').onclick = async () => {
  const b = $('m-out');
  if (Book.dirty && !b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Còn đơn chưa lưu, vẫn đăng xuất'; return; }
  Book.leave(); remember('editor', false); location.reload();
};

// ---------- reading with the password (visitor) ----------
const seen = new Map();                        // list id -> opened list
let box = null, editBox = null, viewKey = null;
const mode = m => { document.body.className = m; };
function gate(info, form) {
  // Nothing already opened stays on the page once it is locked again.
  seen.clear(); lists = []; orders = []; $('w-text').value = ''; drawLists(); drawAll();
  document.querySelectorAll('dialog[open]').forEach(d => { if (d.id !== 'd-owner') d.close(); });
  mode('lock'); $('g-form').style.display = form ? 'grid' : 'none'; $('h-gate').textContent = form ? 'Nhập mật khẩu để mở sổ' : 'Chưa xem được sổ'; $('g-info').textContent = info;
}
async function unlock(key) {
  const d = box && await Book.openView(key, box);
  if (!d) return false;
  viewKey = key; seen.clear();
  for (const l of d.lists) seen.set(String(l.id), { title: text(l.title), at: Number(l.at) || 0, orders: Array.isArray(l.orders) ? l.orders : [] });
  ready = true; mode('view'); stamp();
  gotLists([...seen].map(([id, l]) => ({ id, title: l.title, at: l.at })));
  return true;
}
let lastLook = 0, saved = 0;
const stamp = () => { $('sync').textContent = `Bản lúc ${new Date(saved).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}`; };
async function look() {
  lastLook = Date.now();
  let file;
  try { file = await Book.fetchPublic(); }
  catch (e) { if (viewKey) $('sync').textContent = 'Chưa cập nhật được, đang hiện bản cũ'; else gate(why(e) + ' Tải lại trang để thử lại.', false); return; }
  const old = box; box = file?.view || null; editBox = file?.edit || null;
  if (!box) {
    if (!viewKey && document.body.className === 'lock' && $('g-form').style.display === 'grid' && editBox) return;
    viewKey = null; return editBox ? gate('Hỏi chủ sổ nếu bạn chưa có mật khẩu.', true) : gate('Chủ sổ chưa bật chia sẻ bằng mật khẩu, hoặc đã tắt.', false);
  }
  saved = Number(file.t) || 0; if (viewKey) stamp();
  if (old && old.d === box.d) return;
  const kept = remember('view');
  if (viewKey && old?.salt === box.salt && await unlock(viewKey)) return;
  if (kept && kept.salt === box.salt && await unlock(kept.key)) return;
  viewKey = null;
  gate(old ? 'Mật khẩu đã đổi. Hỏi chủ sổ mật khẩu mới.' : 'Hỏi chủ sổ nếu bạn chưa có mật khẩu.', true);
}
$('g-show').onchange = e => { $('g-pw').type = e.target.checked ? 'text' : 'password'; };
$('f-gate').onsubmit = async e => {
  e.preventDefault();
  const pw = $('g-pw').value; if (!pw.trim() || !(box || editBox)) return;
  $('g-go').disabled = true; $('g-msg').textContent = 'Đang mở…';
  const { salt, iter } = box || {}, key = box && await Lock.keyFrom(pw, salt, Math.min(Number(iter) || Lock.ITER, 5e6));
  if (key && await unlock(key)) { $('g-msg').textContent = ''; $('g-pw').value = ''; if ($('g-keep').checked) remember('view', { salt, key }); }
  else if (editBox && await Book.join(pw, editBox, $('g-keep').checked)) { location.reload(); return; }
  else { $('g-msg').textContent = 'Mật khẩu không đúng.'; $('g-pw').select(); }
  $('g-go').disabled = false;
};

// ---------- backup file ----------
$('m-export').onclick = async () => {
  try {
    const out = { v: 1, cakes: learned, lists: [] };
    for (const l of lists) out.lists.push({ ...l, orders: (await db.collection(`lists/${l.id}/orders`).get()).docs.map(x => cleanOrder({ items: [], ...x.data(), id: x.id })) });
    $('d-manage').close(); offerFile('so-don-banh-sao-luu.json', JSON.stringify(out, null, 1));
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


// ---------- start ----------
const SYNC = { waiting: 'Chờ lưu…', saving: 'Đang lưu…', saved: 'Đã lưu lên GitHub' };
function showStatus(s) {
  if (s === 'revoked') { Book.leave(); remember('notice', s); location.reload(); return; }
  $('sync').textContent = SYNC[s] || 'Chưa lưu lên GitHub, đơn vẫn giữ trên máy này';
  const stuck = ['token', 'denied', 'full'].includes(s);
  $('warn').style.display = stuck ? 'flex' : 'none'; $('warn').hidden = !stuck;
  if (stuck) { const ed = Book.role === 'edit'; $('warn-t').textContent = ed && s !== 'full' ? 'Mã GitHub của chủ sổ đã hết hạn. Báo chủ sổ đổi mã, đơn của bạn vẫn giữ trên máy này.' : why({ code: s }); $('warn-b').hidden = ed || s === 'full'; }
}
async function start() {
  $('paste').value = remember('draft') ?? '';
  $('warn').style.display = 'none';
  drawAll(); drawPreview();
  if (!Lock.usable() || typeof CompressionStream === 'undefined') return gate('Trình duyệt này quá cũ để mở sổ. Cập nhật hoặc dùng Chrome, Safari bản mới.', false);
  if (!Book.owner) return gate('Trang này chỉ chạy trên GitHub Pages, ở địa chỉ dạng ten.github.io/ten-kho.', false);
  if (Book.signedIn()) {
    mode('');
    Book.onStatus = showStatus;
    try { await Book.open(); }
    catch (e) {
      if (e.code === 'revoked') { Book.leave(); viewer = true; $('g-owner').hidden = false; await look(); if (document.body.className === 'lock') $('g-info').textContent = why(e); return; }
      if (e.code === 'token') { gate(why(e), false); $('g-owner').hidden = false; $('g-who').textContent = 'Tạo mã mới rồi bấm bên dưới.'; }
      else gate(why(e) + ' Tải lại trang để thử lại.', false);
      return;
    }
    ready = true; $('share').hidden = $('m-token').hidden = Book.role === 'edit';
    db.doc('config/cakes').onSnapshot(s => {
      const d = s.exists ? s.data() : {};
      learned = { types: Array.isArray(d.types) ? d.types.filter(t => typeof t === 'string') : [], alias: { ...(d.alias || {}) } };
      drawAll(); drawPreview();
    });
    db.collection('lists').onSnapshot(s => { gotLists(s.docs.map(x => ({ id: x.id, title: text(x.data().title), at: Number(x.data().at) || 0 }))); drawPreview(); });
    return;
  }
  viewer = true; $('g-owner').hidden = false;
  await look();
  if (remember('notice')) { $('g-msg').textContent = why({ code: remember('notice') }); remember('notice', null); }
  setInterval(() => { if (!document.hidden) look(); }, 180000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastLook > 60000) look(); });
}
start();
}
