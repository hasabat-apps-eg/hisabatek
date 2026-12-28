/* ══════════════════════════════════════════════════════════════
   منيو الزبون (صفحة عامة) — بتفتح من QR على الطاولة
   • مفيش تسجيل دخول ومفيش تثبيت: الصفحة بتقرا المنيو من دالة
     واحدة على السيرفر (public_menu) بالتوكن اللي في اللينك.
   • الطلب بيتبعت لدالة تانية (place_online_order) والسيرفر هو اللي
     بيحسب السعر من منيو المحل نفسه، فمفيش طريقة لتغيير سعر.
   • الصفحة خفيفة: مفيش مكتبات، والمنيو بيتخزن على الموبايل عشان
     يفتح بسرعة تاني لو النت ضعيف.
   ══════════════════════════════════════════════════════════════ */
const API = 'https://qdckpxjpfcfmneafyads.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_oy-y3u_dxKHb31uoiaescg_PHZuG6rQ';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const money = (v) => {
  const x = Math.round(num(v) * 100) / 100;
  return (Number.isInteger(x) ? x : x.toFixed(2)) + ' ج.م';
};

const token = (() => {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  return String(q.get('t') || q.get('shop') || h.get('t') || '').trim();
})();

let menu = null;        // { shop:{...}, items:[...] }
const W = { menu: 'المنيو', item: 'صنف' };   // بتتغيّر حسب نوع النشاط
function words() {
  const clothes = !!(menu && menu.shop && menu.shop.kind === 'clothes');
  return clothes ? { menu: 'الكتالوج', item: 'منتج' } : { menu: 'المنيو', item: 'صنف' };
}
let cart = {};          // pid|var -> {pid,name,price,qty,var}
let meta = { note: '', table: '', name: '', phone: '', addr: '' };
let otype = 'dine';
let sending = false;

const CACHE = 'hm.menu.' + token;
const CART = 'hm.cart.' + token;

function readJSON(k, f) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : f; } catch (e) { return f; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

async function rpc(fn, body, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms || 12000);
  try {
    const r = await fetch(API + fn, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error('http ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* ---------------- المنيو ---------------- */
function items() { return (menu && Array.isArray(menu.items)) ? menu.items : []; }
function cats() {
  const out = [];
  for (const it of items()) { const c = it.cat || ''; if (!out.includes(c)) out.push(c); }
  return out;
}

function renderMenu(errMsg) {
  const shop = (menu && menu.shop) || {};
  const w = words();
  if (shop.name) document.title = w.menu + ' — ' + shop.name;
  const hero = $('#hero');
  hero.innerHTML = `${shop.logo ? `<img src="${esc(shop.logo)}" alt="">` : `<div class="ph">${esc((shop.name || 'م').slice(0, 1))}</div>`}
    <div><h1>${esc(shop.name || 'المنيو')}</h1>
      <div class="sub">${shop.phone ? esc(shop.phone) + ' · ' : ''}اختار وابعت طلبك</div></div>`;

  if (!items().length) {
    $('#body').innerHTML = `<div class="card center" style="margin-top:14px">
      <div class="t">${esc(w.menu)} فاضي دلوقتي</div>
      <div class="s">${errMsg ? esc(errMsg) : 'المحل لسه مضيفش حاجة.'}</div>
      <button class="btn soft" style="margin-top:14px" onclick="location.reload()">جرّب تاني</button></div>`;
    return;
  }

  const groups = cats().map((c) => ({ c, list: items().filter((i) => (i.cat || '') === c) }));
  $('#body').innerHTML = `
    ${cats().length > 1 ? `<div class="cats" id="cats">${groups.map((g, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-c="${esc(g.c)}">${esc(g.c || 'منيو')}</button>`).join('')}</div>` : ''}
    <div id="list">
      ${groups.map((g) => `${g.c ? `<div class="sec">${esc(g.c)}</div>` : ''}
        <div class="card">${g.list.map((it) => rowHTML(it)).join('')}</div>`).join('')}
    </div>
    <div class="foot">الطلب بيوصل للمحل على طول · ${esc(shop.name || '')}</div>
    <div style="height:8px"></div>`;
  bindRows();
  const cs = $('#cats');
  if (cs) cs.querySelectorAll('[data-c]').forEach((b) => {
    b.onclick = () => {
      cs.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b));
      const target = [...document.querySelectorAll('#list .sec')].find((s) => s.textContent.trim() === b.dataset.c.trim());
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
}

function rowHTML(it) {
  const line = cart[keyOf(it.pid, '')];
  const hasVar = Array.isArray(it.variants) && it.variants.length > 0;
  const out = it.soldOut === true;
  return `<div class="item${out ? ' out' : ''}" data-p="${esc(it.pid)}">
    ${it.photo ? `<img class="ph" src="${esc(it.photo)}" alt="" loading="lazy">` : ''}
    <div class="info">
      <div class="nm">${esc(it.name)}</div>
      <div class="pr"><b>${money(it.price)}</b>${hasVar ? ' · ' + it.variants.length + ' حجم' : ''}${out ? ' · خلص' : ''}</div>
    </div>
    ${out ? '' : (line
      ? `<div class="step" data-step="${esc(it.pid)}"><button data-m="1">−</button><span>${line.qty}</span><button data-p="1">+</button></div>`
      : `<button class="add" data-add="${esc(it.pid)}" aria-label="أضف"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`)}
  </div>`;
}

function keyOf(pid, v) { return pid + '|' + (v || ''); }

function bindRows() {
  document.querySelectorAll('[data-add]').forEach((b) => {
    b.onclick = () => {
      const it = items().find((x) => x.pid === b.dataset.add);
      if (!it) return;
      if (Array.isArray(it.variants) && it.variants.length) return pickVariant(it);
      addLine(it.pid, it.name, it.price, '');
    };
  });
  document.querySelectorAll('[data-step]').forEach((box) => {
    const pid = box.dataset.step;
    box.querySelectorAll('button').forEach((btn) => {
      btn.onclick = () => {
        const k = Object.keys(cart).find((x) => x.split('|')[0] === pid) || keyOf(pid, '');
        if (btn.dataset.m) bump(k, -1); else bump(k, 1);
      };
    });
  });
}

function pickVariant(it) {
  const panel = $('#panel');
  panel.innerHTML = `<button class="close" data-close>✕</button><h3>${esc(it.name)}</h3>
    ${it.variants.map((v, i) => `<button class="btn ghost grow" style="width:100%;margin-bottom:8px;justify-content:space-between" data-v="${i}">
      <span>${esc(v.label || '')}</span><span style="color:var(--muted);font-weight:600">${money(num(v.price) > 0 ? v.price : it.price)}</span></button>`).join('')}`;
  openSheet();
  panel.querySelectorAll('[data-v]').forEach((b) => {
    b.onclick = () => {
      const v = it.variants[Number(b.dataset.v)];
      addLine(it.pid, it.name, num(v.price) > 0 ? v.price : it.price, v.label || '');
      closeSheet();
    };
  });
}

/* ---------------- السلة ---------------- */
function addLine(pid, name, price, v) {
  const k = keyOf(pid, v);
  if (!cart[k]) cart[k] = { pid, name, price: num(price), qty: 0, var: v || '' };
  cart[k].qty += 1;
  saveCart(); paint();
}
function bump(k, d) {
  const l = cart[k];
  if (!l) return;
  l.qty += d;
  if (l.qty <= 0) delete cart[k];
  saveCart(); paint();
}
function loadCart() {
  const c = readJSON(CART, {}) || {};
  cart = (c.lines && typeof c.lines === 'object') ? c.lines : {};
  meta = Object.assign({ note: '', table: '', name: '', phone: '', addr: '' }, c.meta || {});
}
function saveCart() { writeJSON(CART, { lines: cart, meta }); }
function lines() { return Object.values(cart); }
function total() { return lines().reduce((t, l) => t + l.price * l.qty, 0); }
function count() { return lines().reduce((t, l) => t + l.qty, 0); }

function paint() {
  const bar = $('#bar');
  if (!menu || !items().length) { bar.style.display = 'none'; return; }
  bar.style.display = '';
  $('#c-count').textContent = count();
  $('#c-total').textContent = money(total());
  $('#c-lbl').textContent = count() ? count() + ' ' + words().item + ' في السلة' : 'السلة فاضية';
  document.querySelectorAll('.item[data-p]').forEach((el) => {
    const pid = el.dataset.p;
    const it = items().find((x) => x.pid === pid);
    if (!it || it.soldOut) return;
    const line = Object.keys(cart).filter((k) => k.split('|')[0] === pid).reduce((t, k) => t + cart[k].qty, 0);
    const slot = el.querySelector('.step, .add');
    if (!slot) return;
    const want = line > 0 ? 'step' : 'add';
    const has = slot.classList.contains('step') ? 'step' : 'add';
    if (want === has) {
      if (want === 'step') { slot.querySelector('span').textContent = line; }
      return;
    }
    const holder = document.createElement('div');
    holder.innerHTML = want === 'step'
      ? `<div class="step" data-step="${esc(pid)}"><button data-m="1">−</button><span>${line}</span><button data-p="1">+</button></div>`
      : `<button class="add" data-add="${esc(pid)}" aria-label="أضف"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>`;
    slot.replaceWith(holder.firstElementChild);
    bindRows();
  });
}

/* ---------------- شيت السلة والطلب ---------------- */
function openSheet() { $('#sheet').classList.add('on'); document.body.style.overflow = 'hidden'; }
function closeSheet() { $('#sheet').classList.remove('on'); document.body.style.overflow = ''; }

function openCart() {
  if (!lines().length) return;
  otype = otype || 'dine';
  drawCart();
  openSheet();
}

function drawCart() {
  const panel = $('#panel');
  panel.innerHTML = `<button class="close" data-close>✕</button><h3>طلبك</h3>
    ${lines().map((l, i) => `<div class="line">
      <div class="g"><div class="nm">${esc(l.name)}${l.var ? ' — ' + esc(l.var) : ''}</div>
        <div class="sm">${money(l.price)} × ${l.qty}</div></div>
      <div class="step"><button data-m="${i}">−</button><span>${l.qty}</span><button data-p="${i}">+</button></div>
      <div class="amt">${money(l.price * l.qty)}</div>
    </div>`).join('')}
    <div class="fld"><label>نوع الطلب</label>
      <div class="seg" id="ot">
        <button data-o="dine" class="${otype === 'dine' ? 'on' : ''}">داخل الصالة</button>
        <button data-o="takeaway" class="${otype === 'takeaway' ? 'on' : ''}">تيك أوي</button>
        <button data-o="delivery" class="${otype === 'delivery' ? 'on' : ''}">دليفري</button>
      </div>
    </div>
    <div id="ofields"></div>
    <div class="fld"><label>ملاحظة على الطلب (اختياري)</label>
      <textarea id="note" placeholder="مثال: بدون بصل، صوص زيادة">${esc(meta.note || '')}</textarea></div>
    <div class="err" id="err"></div>
    <div style="margin-top:12px">
      <div class="tot-row"><span>الإجمالي</span><span class="amount">${money(total())}</span></div>
      <div class="tot-row big"><span>المطلوب دفعه في المحل</span><span>${money(total())}</span></div>
    </div>
    <button class="btn grow" id="send" style="width:100%;margin-top:12px">ابعت الطلب</button>
    <div class="hint">الدفع في المحل — الطلب بيتبعت للمحل على طول.</div>`;
  fields();
  panel.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeSheet);
  panel.querySelectorAll('.line .step button').forEach((btn) => {
    btn.onclick = () => {
      const i = Number(btn.dataset.m != null ? btn.dataset.m : btn.dataset.p);
      const l = lines()[i];
      if (!l) return;
      bump(keyOf(l.pid, l.var), btn.dataset.m != null ? -1 : 1);
      if (!lines().length) { closeSheet(); return; }
      drawCart();
    };
  });
  panel.querySelectorAll('#ot button').forEach((b) => {
    b.onclick = () => {
      otype = b.dataset.o;
      panel.querySelectorAll('#ot button').forEach((x) => x.classList.toggle('on', x === b));
      fields();
    };
  });
  panel.querySelector('#note').oninput = (e) => { meta.note = e.target.value; saveCart(); };
  panel.querySelector('#send').onclick = send;
}

function fields() {
  const box = $('#ofields');
  if (!box) return;
  const keep = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  const old = { t: keep('f-table'), n: keep('f-name'), p: keep('f-phone'), a: keep('f-addr') };
  if (otype === 'dine') {
    box.innerHTML = `<div class="fld"><label>رقم الطاولة</label>
      <input id="f-table" inputmode="numeric" placeholder="مثال: 4" value="${esc(old.t || meta.table || '')}"></div>
      <div class="hint">الرقم مكتوب على الطاولة اللي قدامك.</div>`;
  } else if (otype === 'takeaway') {
    box.innerHTML = `<div class="fld"><label>اسمك (اختياري)</label>
      <input id="f-name" placeholder="عشان ننده عليك" value="${esc(old.n || meta.name || '')}"></div>`;
  } else {
    box.innerHTML = `<div class="fld"><label>الاسم</label><input id="f-name" placeholder="اسم اللي هيستلم" value="${esc(old.n || meta.name || '')}"></div>
      <div class="fld"><label>التليفون</label><input id="f-phone" inputmode="tel" placeholder="01xxxxxxxxx" value="${esc(old.p || meta.phone || '')}"></div>
      <div class="fld"><label>العنوان</label><input id="f-addr" placeholder="الشارع، الدور، علامة مميزة" value="${esc(old.a || meta.addr || '')}"></div>`;
  }
  ['f-table', 'f-name', 'f-phone', 'f-addr'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.oninput = () => {
      const k = { 'f-table': 'table', 'f-name': 'name', 'f-phone': 'phone', 'f-addr': 'addr' }[id];
      meta[k] = el.value; saveCart();
    };
  });
}

function showErr(msg) {
  const e = $('#err');
  if (!e) return;
  e.textContent = msg;
  e.classList.add('on');
}

async function send() {
  if (sending) return;
  const table = (document.getElementById('f-table') || {}).value || '';
  const name = (document.getElementById('f-name') || {}).value || '';
  const phone = (document.getElementById('f-phone') || {}).value || '';
  const addr = (document.getElementById('f-addr') || {}).value || '';
  if (!lines().length) return;
  if (otype === 'dine' && !table.trim()) return showErr('اكتب رقم الطاولة الأول.');
  if (otype === 'delivery' && (!name.trim() || phone.trim().length < 6 || !addr.trim())) {
    return showErr('الدليفري محتاج الاسم والتليفون والعنوان.');
  }
  const btn = $('#send');
  sending = true;
  btn.disabled = true;
  btn.textContent = 'بينزل الطلب…';
  const payload = {
    otype,
    table: table.trim(),
    name: name.trim(),
    phone: phone.trim(),
    address: addr.trim(),
    note: (meta.note || '').trim(),
    items: lines().map((l) => ({ pid: l.pid, qty: l.qty, var: l.var || '' })),
  };
  let res = null;
  try {
    res = await rpc('place_online_order', { p_token: token, p_order: payload }, 15000);
  } catch (e) {
    sending = false; btn.disabled = false; btn.textContent = 'ابعت الطلب';
    return showErr('مفيش اتصال بالنت. جرّب تاني بعد لحظة.');
  }
  sending = false;
  btn.disabled = false;
  btn.textContent = 'ابعت الطلب';
  if (!res || res.ok !== true) {
    const map = {
      menu_off: 'المنيو مقفول دلوقتي — كلّم المحل.',
      need_table: 'اكتب رقم الطاولة.',
      need_info: 'الدليفري محتاج الاسم والتليفون والعنوان.',
      empty: 'السلة فاضية.',
      bad_item: 'صنف من اللي في السلة اتشال من المنيو. اعملك طلب جديد.',
      bad_qty: 'الكمية مش مظبوطة.',
      too_many: 'عدد الأصناف كبير — قلّله شوية.',
      rate: 'طلبات كتير من نفس الجهاز. استنى شوية وجرّب تاني.',
      busy: 'المحل زحمة دلوقتي — جرّب تاني بعد دقيقة.',
    };
    return showErr(map[(res && res.error) || ''] || 'الطلب مامشيش — جرّب تاني.');
  }
  // تم
  cart = {};
  meta = { note: '', table: '', name: '', phone: '', addr: '' };
  saveCart();
  $('#bar').style.display = 'none';
  $('#panel').innerHTML = `<button class="close" data-close>✕</button>
    <div class="center">
      <svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>
      <div class="t">وصل طلبك للمحل</div>
      <div class="s">رقم الطلب</div>
      <div class="code">#${esc(res.code || '')}</div>
      <div class="s" style="margin-top:8px">الإجمالي ${money(res.total)} — الدفع في المحل.</div>
      <button class="btn soft" style="margin-top:16px" data-close>تمام</button>
    </div>`;
  $('#panel').querySelectorAll('[data-close]').forEach((b) => b.onclick = () => { closeSheet(); location.reload(); });
  paint();
}

/* ---------------- التشغيل ---------------- */
async function boot() {
  if (!token || token.length < 12) {
    $('#body').innerHTML = `<div class="card center" style="margin-top:14px">
      <div class="t">اللينك مش كامل</div>
      <div class="s">امسح كود QR اللي على الطاولة تاني.</div></div>`;
    return;
  }
  const cached = readJSON(CACHE, null);
  if (cached && cached.menu) {
    menu = cached.menu;
    loadCart();
    renderMenu();
    paint();
  }
  try {
    const res = await rpc('public_menu', { p_token: token }, 10000);
    if (!res || res.ok !== true) {
      if (!menu) {
        $('#body').innerHTML = `<div class="card center" style="margin-top:14px">
          <div class="t">المنيو مش متاح</div>
          <div class="s">اللينك مش شغال أو المحل قفل المنيو الأونلاين.</div></div>`;
      }
      return;
    }
    menu = { shop: res.shop || {}, items: Array.isArray(res.items) ? res.items : [] };
    writeJSON(CACHE, { menu, at: Date.now() });
    loadCart();
    renderMenu();
    paint();
  } catch (e) {
    if (!menu) {
      $('#body').innerHTML = `<div class="card center" style="margin-top:14px">
        <div class="t">النت ضعيف</div>
        <div class="s">مش قادرين نجيب الصفحة دلوقتي.</div>
        <button class="btn soft" style="margin-top:14px" onclick="location.reload()">جرّب تاني</button></div>`;
    }
  }
}

$('#open-cart').onclick = openCart;
$('#to-order').onclick = openCart;
$('#sheet').querySelector('.bg').onclick = closeSheet;
boot();
