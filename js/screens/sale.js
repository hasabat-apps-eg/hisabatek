// شاشة البيع السريع
import { h, esc, money, n, r2, toast, sheet, num, confirmBox } from '../util.js';
import { state, priceFor, product, customer, addCustomer, createSale, save, customerBalance, employee, prefs, setPref } from '../store.js';
import { go } from '../nav.js';
import { printInvoice, shareInvoice } from '../print.js';
import { L } from '../labels.js';

let cart = [];
let opts = { cid: '', method: 'cash', disc: 0, paid: null, table: '', note: '', emp: '', otype: 'dine', dName: '', dPhone: '', dAddress: '' };
let filter = '';
let cat = '';

export function openSale() {
  cart = [];
  opts = { cid: '', method: 'cash', disc: 0, paid: null, table: '', note: '', emp: prefs().lastEmp || '', otype: 'dine', dName: '', dPhone: '', dAddress: '' };
  filter = ''; cat = '';
}

function activeEmps() { return (state().employees || []).filter((e) => e.active !== 0 && e.name); }

function cust() { return opts.cid ? customer(opts.cid) : null; }
function wholesale() { const c = cust(); return !!(c && c.wholesale); }

export function addToCart(p, varLabel = '') {
  const price = priceFor(p, wholesale());
  const key = p.id + '|' + varLabel;
  const line = cart.find((l) => l.key === key);
  if (line) { line.qty = r2(line.qty + 1); }
  else cart.push({ key, pid: p.id, name: p.name, unit: p.unit, qty: 1, price, cost: n(p.cost), varLabel, manual: false });
}

function totals() {
  const sub = r2(cart.reduce((t, l) => t + l.qty * l.price, 0));
  const disc = Math.min(n(opts.disc), sub);
  const total = r2(sub - disc);
  const cost = r2(cart.reduce((t, l) => t + l.qty * l.cost, 0));
  return { sub, disc, total, cost };
}

function reprice() {
  const wh = wholesale();
  for (const l of cart) {
    if (l.manual) continue;
    const p = product(l.pid);
    if (p) l.price = priceFor(p, wh);
  }
}

/* ---------------- الشاشة ---------------- */
export function render(root) {
  const s = state().shop;
  const products = state().products.filter((p) => p.active !== 0);
  const cats = [...new Set(products.map((p) => p.cat).filter(Boolean))];
  const q = filter.trim().toLowerCase();
  const shown = products.filter((p) => {
    if (cat && p.cat !== cat) return false;
    if (!q) return true;
    return (p.name || '').toLowerCase().includes(q) || (p.barcode || '') === q || (p.barcode || '').includes(q);
  });
  const t = totals();
  const wh = wholesale();

  root.innerHTML = `
    <div class="page-head">
      <div><h1>بيع سريع</h1><div class="sub">${wh ? 'أسعار الجملة مفعّلة للعميل ' + esc(cust().name) : 'اضغط على الصنف لإضافته للسلة'}</div></div>
    </div>

    <button class="custbar" id="pick-cust">
      <span class="avatar ${cust() ? 'gold' : 'gray'}" style="width:34px;height:34px;font-size:13px">${cust() ? esc((cust().name || '?').slice(0, 1)) : '<svg viewBox="0 0 24 24" style="width:18px;height:18px"><circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c0-3.4 3-5.6 7.5-5.6s7.5 2.2 7.5 5.6"/></svg>'}</span>
      <span class="grow" style="text-align:right;min-width:0">
        <span class="cb-l1">${cust() ? esc(cust().name) : 'عميل نقدي'}</span>
        <span class="cb-l2">${cust() ? (cust().wholesale ? 'جملة · ' : '') + (cust().phone ? esc(cust().phone) : 'بدون رقم') : 'اضغط لاختيار عميل'}</span>
      </span>
      <span class="muted small">تغيير ›</span>
    </button>

    ${s.preset === 'restaurant' ? `<div class="seg" id="otype" style="margin-bottom:10px">
      <button data-o="dine" class="${opts.otype !== 'delivery' ? 'on' : ''}">صالة</button>
      <button data-o="delivery" class="${opts.otype === 'delivery' ? 'on' : ''}">دليفري</button>
    </div>` : ''}

    ${s.preset === 'restaurant' && opts.otype === 'delivery' ? `<div class="card pad" style="margin-bottom:10px">
      <div class="field" style="margin:0 0 8px"><label>اسم العميل للتوصيل</label><input class="input" id="d-name" value="${esc(opts.dName || (cust() ? cust().name : ''))}" placeholder="اسم اللي هيستلم"></div>
      <div class="inline2" style="margin:0">
        <div class="field" style="margin:0"><label>التليفون</label><input class="input" id="d-phone" inputmode="tel" value="${esc(opts.dPhone || (cust() ? cust().phone : ''))}" placeholder="01xxxxxxxxx"></div>
        <div class="field" style="margin:0"><label>العنوان</label><input class="input" id="d-addr" value="${esc(opts.dAddress)}" placeholder="الشارع، الدور، علامة"></div>
      </div>
    </div>` : ''}

    <div class="searchwrap">
      <div class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" placeholder="${L().searchSale}" value="${esc(filter)}" autocomplete="off" enterkeyhint="done">
        ${filter ? '<button class="clr" id="qclr">✕</button>' : ''}
      </div>
    </div>

    ${cats.length ? `<div class="chips" style="margin-bottom:10px">
      <button class="chip ${cat === '' ? 'on' : ''}" data-cat="">الكل</button>
      ${cats.map((c) => `<button class="chip ${cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
    </div>` : ''}

    ${shown.length ? `<div class="prod-grid">
      ${shown.map((p) => {
        const pr = priceFor(p, wh);
        const low = n(p.stock) <= n(p.lowStock);
        return `<button class="prod" data-p="${p.id}">
          <span class="p-add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span>
          <div class="p-name">${esc(p.name)}</div>
          <div class="p-foot"><span class="p-price">${money(pr, false)}</span>
            ${state().shop.trackStock === false ? '' : `<span class="p-stock ${low ? 'low' : ''}">${p.stock} ${esc(p.unit || '')}</span>`}</div>
        </button>`;
      }).join('')}
    </div>` : `<div class="card empty">
      <svg viewBox="0 0 24 24"><path d="M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2V8.2Z"/></svg>
      <div style="font-weight:600;color:var(--ink2)">${q ? 'مفيش نتائج للبحث' : 'ضيف أصناف الأول'}</div>
      <button class="btn btn-primary" style="margin-top:14px" data-new="${q ? 'product' : 'product'}">${L().addItem}</button>
    </div>`}

    ${cart.length ? `<div class="cartbar"><div class="cartbar-inner">
      <div class="cb-count">${cart.length}</div>
      <div class="cb-mid"><div class="cb-total">${money(t.total)}</div><div class="cb-lbl">${cart.reduce((x, l) => x + l.qty, 0)} قطعة في السلة</div></div>
      <button class="cb-go" id="open-cart">السلة <svg viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M15 6l-6 6 6 6"/></svg></button>
    </div></div>` : ''}
  `;

  const qEl = root.querySelector('#q');
  qEl.oninput = () => {
    filter = qEl.value;
    const pos = qEl.selectionStart;
    render(root);
    const nq = root.querySelector('#q'); nq.focus(); nq.setSelectionRange(pos, pos);
  };
  qEl.onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    const val = qEl.value.trim().toLowerCase();
    const exact = products.find((p) => (p.barcode || '').toLowerCase() === val) || (shown.length === 1 ? shown[0] : null);
    if (exact) { addToCart(exact); filter = ''; render(root); toast(exact.name + ' اتضاف', 'ok'); }
  };
  const clr = root.querySelector('#qclr');
  if (clr) clr.onclick = () => { filter = ''; render(root); };
  root.querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { cat = b.dataset.cat; render(root); }; });
  root.querySelectorAll('[data-p]').forEach((b) => {
    b.onclick = () => {
      const p = product(b.dataset.p);
      if (!p) return;
      if (p.variants && p.variants.length) { pickVariant(p, root); return; }
      addToCart(p); render(root);
    };
  });
  const nb = root.querySelector('[data-new]'); if (nb) nb.onclick = () => go('/product/new');
  const oc = root.querySelector('#open-cart'); if (oc) oc.onclick = () => openCart(root);
  root.querySelector('#pick-cust').onclick = () => pickCustomer(root);
  root.querySelectorAll('#otype button').forEach((b) => {
    b.onclick = () => { opts.otype = b.dataset.o; render(root); };
  });
  const dn = root.querySelector('#d-name');
  if (dn) {
    dn.oninput = () => { opts.dName = dn.value; };
    root.querySelector('#d-phone').oninput = (e) => { opts.dPhone = e.target.value; };
    root.querySelector('#d-addr').oninput = (e) => { opts.dAddress = e.target.value; };
  }
}

function pickVariant(p, root) {
  const sh = sheet({
    title: p.name,
    body: `<div class="stack">${p.variants.map((v, i) => `<button class="btn btn-ghost btn-block" data-v="${i}" style="justify-content:space-between">
      <span>${esc(v.label)}</span><span class="muted small">${money(v.price ? v.price : priceFor(p, wholesale()), false)}</span></button>`).join('')}</div>`,
    onMount(el, close) {
      el.querySelectorAll('[data-v]').forEach((b) => {
        b.onclick = () => {
          const v = p.variants[Number(b.dataset.v)];
          addToCart(p, v.label);
          if (v.price) cart[cart.length - 1].price = n(v.price);
          close(); render(root);
        };
      });
    },
  });
  return sh;
}

/* ---------------- اختيار العميل ---------------- */
function recentCustomers(limit = 5) {
  const seen = [];
  for (const sale of [...state().sales].sort((a, b) => new Date(b.at) - new Date(a.at))) {
    if (sale.cid && !seen.includes(sale.cid)) seen.push(sale.cid);
    if (seen.length >= limit) break;
  }
  return seen.map((id) => state().customers.find((c) => c.id === id)).filter(Boolean);
}

function pickCustomer(root) {
  const all = state().customers;
  const recents = recentCustomers(5);
  const rowHTML = (c) => `<div class="list-item" data-c="${c.id}">
      <div class="avatar ${c.wholesale ? 'gold' : ''}">${esc((c.name || '?').slice(0, 1))}</div>
      <div class="grow"><div class="li-title">${esc(c.name)}</div><div class="li-sub">${c.wholesale ? 'جملة · ' : ''}${c.phone ? esc(c.phone) : 'بدون رقم'}</div></div>
      <div class="li-end"><div class="amount ${customerBalance(c.id) > 0 ? 'neg' : ''}">${money(customerBalance(c.id), false)}</div></div>
    </div>`;
  const sh = sheet({
    title: 'العميل',
    body: `<div class="search" style="margin-bottom:10px">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="cq" placeholder="اكتب اسم أو رقم تليفون" autocomplete="off">
      </div>
      <button class="btn btn-ghost btn-block" data-none style="margin-bottom:10px">عميل نقدي (بدون اسم)</button>
      <div id="clist">
        ${recents.length ? `<div class="small muted" style="margin:6px 0 4px">آخر العملاء</div>${recents.map(rowHTML).join('')}` : ''}
        <div class="small muted" style="margin:10px 0 4px">كل العملاء</div>
        ${all.length ? all.map(rowHTML).join('') : '<div class="empty small">مفيش عملاء مسجلين</div>'}
      </div>`,
    foot: `<button class="btn btn-soft btn-block" id="newc">+ عميل جديد</button>`,
    onMount(el, close) {
      const listEl = el.querySelector('#clist');
      const bind = () => {
        el.querySelectorAll('[data-c]').forEach((x) => {
          x.onclick = () => { opts.cid = x.dataset.c; reprice(); close(); render(root); toast('العميل: ' + customer(opts.cid).name); };
        });
      };
      bind();
      el.querySelector('[data-none]').onclick = () => { opts.cid = ''; reprice(); close(); render(root); };
      el.querySelector('#newc').onclick = () => { close(); quickCustomer((c) => { opts.cid = c.id; reprice(); render(root); }); };
      const q = el.querySelector('#cq');
      q.focus();
      q.oninput = () => {
        const v = q.value.trim().toLowerCase();
        const hits = v ? all.filter((c) => (c.name || '').toLowerCase().includes(v) || (c.phone || '').includes(v)) : all;
        listEl.innerHTML = hits.length
          ? (v ? '' : (recents.length ? `<div class="small muted" style="margin:6px 0 4px">آخر العملاء</div>${recents.map(rowHTML).join('')}<div class="small muted" style="margin:10px 0 4px">كل العملاء</div>` : ''))
            + hits.map(rowHTML).join('')
          : '<div class="empty small">مفيش نتائج</div>';
        bind();
      };
    },
  });
  return sh;
}

export function quickCustomer(cb) {
  const sh = sheet({
    title: 'عميل جديد',
    body: `<div class="field"><label>الاسم</label><input class="input" id="qc-name" placeholder="اسم العميل"></div>
      <div class="field"><label>التليفون</label><input class="input" id="qc-phone" inputmode="tel" placeholder="01xxxxxxxxx"></div>
      <label class="row" style="gap:8px;padding:10px 0;font-size:14px"><input type="checkbox" id="qc-wh" style="width:20px;height:20px"> عميل جملة (يتحسبله سعر الجملة)</label>`,
    foot: `<button class="btn btn-primary btn-block" id="qc-save">حفظ</button>`,
    onMount(el, close) {
      el.querySelector('#qc-name').focus();
      el.querySelector('#qc-save').onclick = () => {
        const name = el.querySelector('#qc-name').value.trim();
        if (!name) { toast('اكتب الاسم', 'err'); return; }
        const c = addCustomer({ name, phone: el.querySelector('#qc-phone').value.trim(), wholesale: el.querySelector('#qc-wh').checked });
        close(); toast('تم إضافة العميل', 'ok'); if (cb) cb(c);
      };
    },
  });
  return sh;
}

/* ---------------- السلة ---------------- */
function openCart(root) {
  const t = totals();
  const body = `
    <div id="cart-lines">${cart.map((l, i) => `<div class="cart-line">
      <div class="grow">
        <div class="li-title">${esc(l.name)}${l.varLabel ? ' <span class="muted small">— ' + esc(l.varLabel) + '</span>' : ''}</div>
        <div class="row" style="gap:6px;margin-top:4px">
          <button class="btn btn-sm btn-ghost" data-price="${i}" style="min-height:26px;padding:0 8px;font-size:11px">${money(l.price, false)}</button>
          <span class="small muted">× ${l.qty} = ${money(l.qty * l.price, false)}</span>
        </div>
      </div>
      <div class="qty">
        <button data-minus="${i}">−</button>
        <input value="${l.qty}" data-q="${i}" inputmode="decimal">
        <button data-plus="${i}">+</button>
      </div>
      <button class="iconbtn danger" data-del="${i}" style="width:32px;height:32px"><svg viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M6 7h12M9 7V5h6v2M8 7l1 13h6l1-13"/></svg></button>
    </div>`).join('')}</div>
    <div class="field" style="margin-top:14px"><label>خصم على الفاتورة (ج.م)</label>
      <input class="input" id="disc" inputmode="decimal" value="${opts.disc || ''}" placeholder="0"></div>
    <div class="totrow"><span>الإجمالي</span><span class="amount">${money(t.sub)}</span></div>
    <div class="totrow"><span>الخصم</span><span class="amount">− ${money(t.disc)}</span></div>
    <div class="totrow big"><span>الصافي</span><span class="amount">${money(t.total)}</span></div>
  `;
  const sh = sheet({
    title: 'السلة',
    body,
    foot: `<button class="btn btn-primary btn-block" id="to-checkout" ${cart.length ? '' : 'disabled'}>متابعة للدفع · ${money(t.total)}</button>`,
    onMount(el, close) {
      const rerenderCart = () => { close(); openCart(root); };
      el.querySelectorAll('[data-plus]').forEach((b) => b.onclick = () => { cart[+b.dataset.plus].qty = r2(cart[+b.dataset.plus].qty + 1); rerenderCart(); });
      el.querySelectorAll('[data-minus]').forEach((b) => b.onclick = () => {
        const i = +b.dataset.minus;
        cart[i].qty = r2(cart[i].qty - 1);
        if (cart[i].qty <= 0) cart.splice(i, 1);
        rerenderCart();
      });
      el.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { cart.splice(+b.dataset.del, 1); rerenderCart(); });
      el.querySelectorAll('[data-q]').forEach((inp) => {
        inp.onchange = () => { const i = +inp.dataset.q; const v = num(inp.value); if (v <= 0) cart.splice(i, 1); else cart[i].qty = v; rerenderCart(); };
      });
      el.querySelectorAll('[data-price]').forEach((b) => b.onclick = () => {
        const i = +b.dataset.price;
        const v = prompt('سعر الوحدة', cart[i].price);
        if (v == null) return;
        cart[i].price = num(v); cart[i].manual = true; rerenderCart();
      });
      const d = el.querySelector('#disc');
      d.onchange = () => { opts.disc = num(d.value); rerenderCart(); };
      el.querySelector('#to-checkout').onclick = () => { close(); openCheckout(root); };
    },
  });
  return sh;
}

/* ---------------- الدفع ---------------- */
function openCheckout(root) {
  const t = totals();
  const customers = state().customers;
  const preset = state().shop.preset;
  const body = `
    <div class="seg" id="meth">
      <button data-m="cash" class="${opts.method === 'cash' ? 'on' : ''}">كاش</button>
      <button data-m="credit" class="${opts.method === 'credit' ? 'on' : ''}">آجل (على الحساب)</button>
    </div>
    <div id="credit-box" style="margin-top:12px;${opts.method === 'credit' ? '' : 'display:none'}">
      <div class="field"><label>العميل</label>
        <div class="row">
          <select class="input" id="cust-sel">
            <option value="">— اختر عميل —</option>
            ${customers.map((c) => `<option value="${c.id}" ${opts.cid === c.id ? 'selected' : ''}>${esc(c.name)}${c.wholesale ? ' (جملة)' : ''}</option>`).join('')}
          </select>
          <button class="iconbtn brand" id="add-cust" aria-label="عميل جديد"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>
      </div>
      <div class="field"><label>المدفوع الآن (اختياري)</label>
        <input class="input" id="paid" inputmode="decimal" value="${opts.paid == null ? '' : opts.paid}" placeholder="0">
        <div class="hint">الباقي هيتسجل على حساب العميل كرصيد.</div>
      </div>
    </div>
    ${L().hasService ? `<div class="field"><label>رقم الطاولة (اختياري)</label><input class="input" id="table" inputmode="numeric" value="${esc(opts.table)}" placeholder="مثال: 4"></div>` : ''}
    ${activeEmps().length ? `<div class="field"><label>الموظف (اختياري)</label>
      <select class="input" id="emp-sel">
        <option value="">بدون</option>
        ${activeEmps().map((e) => `<option value="${e.id}" ${opts.emp === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
      </select></div>` : ''}
    <div class="field"><label>ملاحظة (اختياري)</label><input class="input" id="note" value="${esc(opts.note)}" placeholder=""></div>
    <div class="totrow big"><span>الإجمالي المطلوب</span><span class="amount">${money(t.total)}</span></div>
  `;
  const sh = sheet({
    title: 'الدفع',
    body,
    foot: `<div class="row" style="gap:8px">
      <button class="btn btn-primary grow" id="save">حفظ الفاتورة</button>
      <button class="btn btn-ghost" id="save-print">حفظ وطباعة</button>
    </div>`,
    onMount(el, close) {
      el.querySelectorAll('#meth button').forEach((b) => b.onclick = () => {
        opts.method = b.dataset.m;
        el.querySelectorAll('#meth button').forEach((x) => x.classList.toggle('on', x === b));
        el.querySelector('#credit-box').style.display = opts.method === 'credit' ? '' : 'none';
      });
      const sel = el.querySelector('#cust-sel');
      if (sel) sel.onchange = () => { opts.cid = sel.value; reprice(); };
      const ac = el.querySelector('#add-cust');
      if (ac) ac.onclick = () => { quickCustomer((c) => { sel.innerHTML += `<option value="${c.id}" selected>${esc(c.name)}</option>`; opts.cid = c.id; reprice(); }); };
      const empSel = el.querySelector('#emp-sel');
      if (empSel) empSel.onchange = () => { opts.emp = empSel.value; };
      const tableEl = el.querySelector('#table');
      const noteEl = el.querySelector('#note');
      const doSave = (print) => {
        if (!cart.length) { toast('السلة فاضية', 'err'); return; }
        const paidEl = el.querySelector('#paid');
        let paid = opts.method === 'cash' ? t.total : num(paidEl ? paidEl.value : 0);
        if (opts.method === 'credit' && !opts.cid) { toast('اختر العميل للفاتورة الآجلة', 'err'); return; }
        if (opts.otype === 'delivery' && !opts.dName && !(opts.cid && customer(opts.cid))) { toast('اكتب اسم عميل التوصيل', 'err'); return; }
        if (opts.method === 'credit' && paid > t.total) { toast('المدفوع أكبر من الإجمالي', 'err'); return; }
        const c = opts.cid ? customer(opts.cid) : null;
        const emp = opts.emp ? employee(opts.emp) : null;
        if (opts.emp) setPref('lastEmp', opts.emp);
        const sale = createSale({
          items: cart.map((l) => ({ pid: l.pid, name: l.name, unit: l.unit, qty: l.qty, price: l.price, cost: l.cost, varLabel: l.varLabel || '' })),
          sub: t.sub, disc: t.disc, total: t.total, costTotal: t.cost,
          paid: r2(paid), method: opts.method, cid: opts.cid || '', customerName: c ? c.name : '', customerPhone: c ? c.phone : '',
          table: tableEl ? tableEl.value.trim() : '', note: noteEl.value.trim(),
          empId: emp ? emp.id : '', empName: emp ? emp.name : '',
          otype: state().shop.preset === 'restaurant' ? opts.otype : 'dine',
          dName: opts.otype === 'delivery' ? (opts.dName || (c ? c.name : '')).trim() : '',
          dPhone: opts.otype === 'delivery' ? (opts.dPhone || (c ? c.phone : '')).trim() : '',
          dAddress: opts.otype === 'delivery' ? (opts.dAddress || '').trim() : '',
        });
        close();
        openSale();
        render(root);
        doneSheet(sale, print);
      };
      el.querySelector('#save').onclick = () => doSave(false);
      el.querySelector('#save-print').onclick = () => doSave(true);
    },
  });
  return sh;
}

function doneSheet(sale, print) {
  const rem = r2(sale.total - sale.paid);
  const saved = prefs().printLayout;
  const last = ['a4', '80', '58'].includes(saved) ? saved : '80';
  const others = ['80', 'a4', '58'].filter((l) => l !== last);
  const auto = prefs().autoPrint === true;
  const lbl = (l) => (l === '80' ? 'طباعة ٨٠ مم' : l === '58' ? 'طباعة ٥٨ مم' : 'طباعة A4');
  const sh = sheet({
    title: 'تم حفظ الفاتورة',
    body: `<div class="center" style="padding:6px 0 2px">
      <div class="avatar" style="margin:0 auto 10px;width:56px;height:56px;border-radius:18px;background:var(--oksoft);color:#15613C">
        <svg viewBox="0 0 24 24" style="width:26px;height:26px"><path d="M20 6 9 17l-5-5"/></svg></div>
      <div class="small muted">فاتورة رقم</div>
      <div style="font-size:15px;font-weight:700">#${sale.no}</div>
      <div style="font-size:26px;font-weight:800;margin-top:4px">${money(sale.total)}</div>
      <div class="small muted" style="margin-top:2px">${sale.method === 'credit' ? 'آجل' : 'كاش'}${rem > 0 ? ' · متبقي ' + money(rem) : ''}${sale.empName ? ' · ' + esc(sale.empName) : ''}</div>
    </div>
    <div class="stack" style="margin-top:16px">
      <button class="btn btn-primary btn-block btn-lg" data-pr="${last}">
        <svg viewBox="0 0 24 24" style="width:19px;height:19px"><path d="M7 9V4h10v5"/><path d="M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7v-7Z"/></svg>
        ${lbl(last)}
      </button>
      ${others.map((l) => `<button class="btn btn-ghost btn-block" data-pr="${l}">${lbl(l)}</button>`).join('')}
      <button class="btn btn-soft btn-block" data-share>مشاركة الفاتورة</button>
    </div>
    <label class="row" style="gap:8px;padding:12px 2px 0;font-size:13px;color:var(--ink2)">
      <input type="checkbox" id="auto-print" style="width:20px;height:20px" ${auto ? 'checked' : ''}> اطبع تلقائي بعد البيع
    </label>`,
    foot: `<button class="btn btn-primary btn-block" data-new>فاتورة جديدة</button>`,
    onMount(el, close) {
      el.querySelectorAll('[data-pr]').forEach((b) => b.onclick = () => {
        setPref('printLayout', b.dataset.pr);
        printInvoice(sale, b.dataset.pr);
      });
      el.querySelector('[data-share]').onclick = () => shareInvoice(sale);
      el.querySelector('#auto-print').onchange = (e) => setPref('autoPrint', !!e.target.checked);
      el.querySelector('[data-new]').onclick = () => { close(); openSale(); go('/sale'); };
    },
  });
  if (print || auto) setTimeout(() => printInvoice(sale, last), 350);
  return sh;
}
