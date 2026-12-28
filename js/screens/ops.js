// الفواتير والمشتريات والمصاريف
import { esc, money, n, r2, num, toast, sheet, confirmBox, fmtDate, fmtTime, relDay, dayKey, startOfDay, startOfMonth } from '../util.js';
import { state, allSalesSorted, createPurchase, addExpense, supplier, supplierBalance, addSupplier, product, priceFor, save, returnFromSale, onlinePending, acceptOnlineSale } from '../store.js';
import { markOnlineOrder } from '../cloud.js';
import { L } from '../labels.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';
import { invoiceHTML, printInvoice, shareInvoice } from '../print.js';
import { isFresh, freshCount } from '../live.js';

/* ---------------- الفواتير ---------------- */
let invFilter = 'all';
let invQ = '';

export function invoices(root) {
  const all = allSalesSorted();
  const today = dayKey(new Date());
  let rows = all.filter((s) => {
    if (invFilter === 'today') return dayKey(s.at) === today;
    if (invFilter === 'month') return s.at.slice(0, 7) === today.slice(0, 7);
    return true;
  });
  if (invQ) {
    const q = invQ.toLowerCase();
    rows = rows.filter((s) => String(s.no).includes(q) || (s.customerName || '').toLowerCase().includes(q));
  }
  const sum = r2(rows.reduce((t, s) => t + n(s.total), 0));
  const pending = onlinePending();
  root.innerHTML = `
    <div class="page-head"><div><h1>الفواتير</h1><div class="sub">${rows.length} فاتورة · ${money(sum)}</div></div>
      <button class="btn btn-primary btn-sm" id="newsale"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>بيع</button></div>
    ${pending.length ? `<div class="card pad" style="margin-bottom:12px;border-color:var(--brand)">
      <div class="row" style="margin-bottom:4px"><b>${pending.length} طلب أونلاين مستني القبول</b></div>
      ${pending.map((s) => `<div class="row" style="gap:8px;padding:8px 0;border-top:1px solid var(--line)">
        <div class="grow"><div class="li-title">${esc(s.table ? 'طاولة ' + s.table : (s.dName || s.customerName || 'طلب من المنيو'))}</div>
          <div class="li-sub">#${esc(s.no)} · ${fmtTime(s.at)} · ${s.items.length} صنف · ${money(s.total, false)}</div></div>
        <button class="btn btn-sm btn-primary" data-acc="${s.id}">قبول</button>
        <button class="btn btn-sm btn-ghost" data-prn="${s.id}">طباعة</button>
      </div>`).join('')}
    </div>` : ''}
    ${freshCount() ? `<div class="kds-status" id="go-kds" style="display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--ink);cursor:pointer">
      <span><b>${freshCount()}</b> طلب جديد وصل من جهاز تاني أو من المنيو الأونلاين</span>
      <span class="chip ok">${esc(L().kitchenTitle)} ›</span>
    </div>` : ''}
    <div class="search" style="margin-bottom:10px">
      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="iq" placeholder="رقم الفاتورة أو اسم العميل" value="${esc(invQ)}">
    </div>
    <div class="seg" id="if" style="margin-bottom:12px">
      <button data-f="today" class="${invFilter === 'today' ? 'on' : ''}">اليوم</button>
      <button data-f="month" class="${invFilter === 'month' ? 'on' : ''}">الشهر</button>
      <button data-f="all" class="${invFilter === 'all' ? 'on' : ''}">الكل</button>
    </div>
    ${rows.length ? `<div class="card list">${rows.map((s) => `<div class="list-item" data-inv="${s.id}">
      <div class="avatar gray">#${s.no}</div>
      <div class="grow"><div class="li-title">${esc(s.src === 'online' ? (s.table ? 'طاولة ' + s.table : (s.dName || s.customerName || 'طلب أونلاين')) : (s.customerName || (s.method === 'credit' ? 'عميل آجل' : 'عميل نقدي')))}${isFresh(s.id) ? ' <span class="chip ok" style="font-size:10.5px;padding:3px 7px;vertical-align:middle">جديد</span>' : ''}${s.src === 'online' ? ' <span class="chip" style="font-size:10.5px;padding:3px 7px;vertical-align:middle;background:var(--brandsoft);color:var(--brandink)">أونلاين' + (s.ostatus === 'new' ? ' · جديد' : '') + '</span>' : ''}</div>
        <div class="li-sub">${relDay(s.at)} · ${fmtTime(s.at)} · ${s.items.length} صنف${s.table ? ' · طاولة ' + esc(s.table) : ''}${s.empName ? ' · ' + esc(s.empName) : ''}${s.otype === 'delivery' ? ' · دليفري' : (s.otype === 'takeaway' ? ' · تيك أوي' : (s.otype === 'dine' ? ' · صالة' : ''))}</div></div>
      <div class="li-end"><div class="amount">${money(s.total, false)}</div>
        <div class="small ${s.method === 'credit' && n(s.paid) < n(s.total) ? 'amount neg' : 'muted'}">${s.src === 'online' ? (n(s.paid) >= n(s.total) ? 'مدفوع' : 'الدفع في المحل') : (s.method === 'credit' ? (n(s.paid) < n(s.total) ? 'آجل' : 'مدفوع') : (s.method === 'cod' ? 'عند الاستلام' : 'كاش'))}</div></div>
    </div>`).join('')}</div>` : '<div class="card empty small">مفيش فواتير في الفترة دي</div>'}
  `;
  root.querySelectorAll('#if button').forEach((b) => b.onclick = () => { invFilter = b.dataset.f; invoices(root); });
  const iq = root.querySelector('#iq');
  iq.oninput = () => { invQ = iq.value; const p = iq.selectionStart; invoices(root); const el = root.querySelector('#iq'); el.focus(); el.setSelectionRange(p, p); };
  root.querySelectorAll('[data-inv]').forEach((el) => el.onclick = () => go('/invoice/' + el.dataset.inv));
  root.querySelector('#newsale').onclick = () => go('/sale');
  root.querySelectorAll('[data-acc]').forEach((b) => b.onclick = async () => {
    const s = state().sales.find((x) => x.id === b.dataset.acc);
    acceptOnlineSale(b.dataset.acc);
    if (s && s.onid) markOnlineOrder(s.onid, { status: 'accepted', sale_id: s.id });
    toast('الطلب اتقبل — نزل في الفواتير', 'ok');
    refresh(); invoices(root);
  });
  root.querySelectorAll('[data-prn]').forEach((b) => b.onclick = () => {
    const s = state().sales.find((x) => x.id === b.dataset.prn);
    if (s) printInvoice(s, '80');
  });
  const gk = root.querySelector('#go-kds');
  if (gk) gk.onclick = () => go('/kitchen');
}

/* ---------------- معاينة فاتورة ---------------- */
let layout = 'a4';

export function render(root, route) {
  if (route.name === 'invoices') return invoices(root);
  if (route.name === 'invoice') return preview(root, route.id);
  if (route.name === 'purchases') return purchases(root, route);
  if (route.name === 'expenses') return expenses(root, route);
}

function preview(root, id) {
  const s = state().sales.find((x) => x.id === id);
  if (!s) { go('/invoices'); return; }
  const rem = r2(n(s.total) - n(s.paid));
  root.innerHTML = `
    <div class="page-head">
      <div><button class="small muted" id="bk">← الفواتير</button><h1>فاتورة #${s.no}</h1>
        <div class="sub">${fmtDate(s.at)} · ${fmtTime(s.at)} · ${esc(s.customerName || (s.method === 'credit' ? 'عميل آجل' : 'عميل نقدي'))}</div></div>
      <button class="iconbtn danger danger-only" id="del" aria-label="حذف"><svg viewBox="0 0 24 24"><path d="M6 7h12M9 7V5h6v2M8 7l1 13h6l1-13"/></svg></button>
    </div>
    <div class="seg" id="lay" style="margin-bottom:12px">
      <button data-l="a4" class="${layout === 'a4' ? 'on' : ''}">A4</button>
      <button data-l="80" class="${layout === '80' ? 'on' : ''}">إيصال 80 مم</button>
      <button data-l="58" class="${layout === '58' ? 'on' : ''}">إيصال 58 مم</button>
    </div>
    <div class="preview-wrap" id="pv">${invoiceHTML(s, layout)}</div>
    <div class="card pad" style="margin-top:12px">
      <div class="totrow"><span>الصافي</span><span class="amount">${money(s.total)}</span></div>
      <div class="totrow"><span>المدفوع</span><span class="amount">${money(s.paid)}</span></div>
      ${rem > 0 ? `<div class="totrow"><span>المتبقي</span><span class="amount neg">${money(rem)}</span></div>` : ''}
    </div>
    <div class="grid2" style="margin-top:12px">
      <button class="btn btn-primary" id="pa4">طباعة A4</button>
      <button class="btn btn-ghost" id="p80">طباعة 80 مم</button>
      <button class="btn btn-ghost" id="p58">طباعة 58 مم</button>
    </div>
    <button class="btn btn-soft btn-block" id="share" style="margin-top:8px">مشاركة نص الفاتورة</button>
    <button class="btn btn-ghost btn-block" id="ret" style="margin-top:8px">مرتجع / استبدال</button>
    <div style="height:18px"></div>
  `;
  const fitPreview = () => {
    const wrap = root.querySelector('#pv');
    const inv = wrap && wrap.firstElementChild;
    if (!inv) return;
    inv.style.zoom = '1';
    const natural = inv.getBoundingClientRect().width || 1;
    const avail = wrap.clientWidth - 28;
    if (natural > avail) inv.style.zoom = String(Math.max(0.4, avail / natural));
  };
  requestAnimationFrame(fitPreview);
  window.addEventListener('resize', fitPreview, { once: true });
  root.querySelector('#bk').onclick = () => go('/invoices');
  root.querySelectorAll('#lay button').forEach((b) => b.onclick = () => { layout = b.dataset.l; preview(root, id); });
  root.querySelector('#pa4').onclick = () => printInvoice(s, 'a4');
  root.querySelector('#p80').onclick = () => printInvoice(s, '80');
  const p58 = root.querySelector('#p58'); if (p58) p58.onclick = () => printInvoice(s, '58');
  root.querySelector('#share').onclick = () => shareInvoice(s);
  const retBtn = root.querySelector('#ret');
  if (retBtn) retBtn.onclick = () => returnSheet(s, () => { refresh(); go('/invoices'); });
  root.querySelector('#del').onclick = async () => {
    if (!await confirmBox({ title: 'حذف الفاتورة؟', text: 'هيتم إرجاع الكميات للمخزون وإلغاء تأثيرها على الحسابات.', ok: 'حذف', danger: true })) return;
    for (const it of s.items) { const p = product(it.pid); if (p) p.stock = r2(n(p.stock) + n(it.qty)); }
    state().sales = state().sales.filter((x) => x.id !== s.id);
    save(); go('/invoices'); toast('تم حذف الفاتورة', 'ok');
  };
}

/* ---------------- المشتريات ---------------- */
let purItems = [];
let purSid = '';
let purPaid = '';
let purNote = '';

export function purchases(root, route) {
  const list = [...state().purchases].sort((a, b) => new Date(b.at) - new Date(a.at));
  const total = r2(list.reduce((t, p) => t + n(p.total), 0));
  root.innerHTML = `
    <div class="page-head"><div><h1>المشتريات</h1><div class="sub">${list.length} فاتورة شراء · ${money(total)}</div></div>
      <button class="btn btn-primary btn-sm" id="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>شراء</button></div>
    ${list.length ? `<div class="card list">${list.map((p) => {
      const sup = supplier(p.sid);
      const rem = r2(n(p.total) - n(p.paid));
      return `<div class="list-item" data-p="${p.id}">
        <div class="avatar gold">#${p.no}</div>
        <div class="grow"><div class="li-title">${esc(sup ? sup.name : 'مورد نقدي')}</div>
          <div class="li-sub">${relDay(p.at)} · ${p.items.length} صنف${rem > 0 ? ' · متبقي ' + money(rem, false) : ''}</div></div>
        <div class="li-end"><div class="amount">${money(p.total, false)}</div></div>
      </div>`;
    }).join('')}</div>` : `<div class="card empty"><svg viewBox="0 0 24 24"><path d="M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2V8.2Z"/></svg>
      <div style="font-weight:600;color:var(--ink2)">مفيش مشتريات مسجلة</div>
      <button class="btn btn-primary" style="margin-top:14px" id="new2">تسجيل شراء</button></div>`}
  `;
  root.querySelector('#new').onclick = () => { purItems = []; purSid = ''; purPaid = ''; purNote = ''; go('/purchases?new=1'); };
  const n2 = root.querySelector('#new2'); if (n2) n2.onclick = () => { purItems = []; go('/purchases?new=1'); };
  root.querySelectorAll('[data-p]').forEach((el) => el.onclick = () => {
    const p = state().purchases.find((x) => x.id === el.dataset.p);
    if (p) purDetail(p);
  });
  if (route && route.query && route.query.get('new')) setTimeout(() => purchaseSheet(root), 50);
}

function purDetail(p) {
  const sup = supplier(p.sid);
  sheet({
    title: 'فاتورة شراء #' + p.no,
    body: `<div class="small muted" style="margin-bottom:10px">${fmtDate(p.at)} ${fmtTime(p.at)} · ${esc(sup ? sup.name : 'مورد نقدي')}</div>
      ${p.items.map((it) => `<div class="totrow"><span>${esc(it.name)} × ${it.qty}</span><span class="amount">${money(it.qty * it.cost)}</span></div>`).join('')}
      <div class="totrow big"><span>الإجمالي</span><span class="amount">${money(p.total)}</span></div>
      <div class="totrow"><span>المدفوع</span><span class="amount">${money(p.paid)}</span></div>
      ${n(p.total) - n(p.paid) > 0 ? `<div class="totrow"><span>المتبقي</span><span class="amount neg">${money(n(p.total) - n(p.paid))}</span></div>` : ''}
      ${p.note ? `<div class="small muted" style="margin-top:8px">${esc(p.note)}</div>` : ''}`,
    foot: `<button class="btn btn-ghost btn-block" data-x>إغلاق</button>`,
    onMount(el, close) { el.querySelector('[data-x]').onclick = close; },
  });
}

function purchaseSheet(root) {
  const prods = state().products;
  const sups = state().suppliers;
  const sh = sheet({
    title: 'شراء جديد',
    body: `
      <div class="field"><label>المورد</label>
        <div class="row"><select class="input" id="ps-sup">
          <option value="">— مورد نقدي —</option>
          ${sups.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
        </select><button class="iconbtn brand" id="ps-addsup"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>
      </div>
      <div class="field"><label>أضف صنف للفاتورة</label>
        <div class="row"><select class="input" id="ps-prod"><option value="">— اختر صنف —</option>
          ${prods.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.stock})</option>`).join('')}</select></div>
        <div class="inline2" style="margin-top:8px">
          <input class="input" id="ps-qty" inputmode="decimal" placeholder="الكمية">
          <input class="input" id="ps-cost" inputmode="decimal" placeholder="سعر الشراء للوحدة">
        </div>
        <button class="btn btn-soft btn-block btn-sm" id="ps-add" style="margin-top:8px">إضافة للفاتورة</button>
      </div>
      <div id="ps-items" style="margin-bottom:10px"></div>
      <div class="inline2">
        <div class="field"><label>المدفوع للمورد</label><input class="input" id="ps-paid" inputmode="decimal" value="${purPaid}" placeholder="0"></div>
        <div class="field"><label>ملاحظة</label><input class="input" id="ps-note" value="${esc(purNote)}" placeholder=""></div>
      </div>
      <div class="totrow big"><span>إجمالي الفاتورة</span><span class="amount" id="ps-total">0</span></div>
    `,
    foot: `<button class="btn btn-primary btn-block" id="ps-save">حفظ الشراء</button>`,
    onMount(el, close) {
      const draw = () => {
        const box = el.querySelector('#ps-items');
        box.innerHTML = purItems.length ? purItems.map((it, i) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)">
          <div class="grow"><div style="font-weight:600;font-size:13px">${esc(it.name)}</div>
            <div class="small muted">${it.qty} × ${money(it.cost, false)}</div></div>
          <div class="amount" style="font-size:13px">${money(it.qty * it.cost, false)}</div>
          <button class="iconbtn danger" data-rm="${i}" style="width:28px;height:28px"><svg viewBox="0 0 24 24" style="width:14px;height:14px"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>`).join('') : '<div class="small muted">مفيش أصناف في الفاتورة</div>';
        el.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { purItems.splice(+b.dataset.rm, 1); draw(); });
        el.querySelector('#ps-total').textContent = money(purItems.reduce((t, it) => t + it.qty * it.cost, 0));
      };
      draw();
      el.querySelector('#ps-prod').onchange = (e) => {
        const p = product(e.target.value);
        if (p) el.querySelector('#ps-cost').value = p.cost || '';
      };
      el.querySelector('#ps-add').onclick = () => {
        const pid = el.querySelector('#ps-prod').value;
        const p = product(pid);
        if (!p) { toast('اختر صنف', 'err'); return; }
        const qty = num(el.querySelector('#ps-qty').value);
        const cost = num(el.querySelector('#ps-cost').value);
        if (qty <= 0) { toast('اكتب كمية', 'err'); return; }
        purItems.push({ pid, name: p.name, qty, cost });
        el.querySelector('#ps-qty').value = ''; el.querySelector('#ps-cost').value = '';
        draw();
      };
      el.querySelector('#ps-addsup').onclick = () => {
        const nm = prompt('اسم المورد');
        if (!nm) return;
        const s = addSupplier({ name: nm });
        el.querySelector('#ps-sup').innerHTML += `<option value="${s.id}" selected>${esc(s.name)}</option>`;
      };
      el.querySelector('#ps-save').onclick = () => {
        if (!purItems.length) { toast('ضيف أصناف الأول', 'err'); return; }
        const total = purItems.reduce((t, it) => t + it.qty * it.cost, 0);
        const paid = num(el.querySelector('#ps-paid').value);
        createPurchase({
          sid: el.querySelector('#ps-sup').value, items: purItems, total: r2(total), paid: r2(paid),
          note: el.querySelector('#ps-note').value.trim(),
        });
        purItems = [];
        close(); refresh(); toast('تم حفظ الشراء وتحديث المخزون', 'ok');
      };
    },
  });
  return sh;
}

/* ---------------- المصاريف ---------------- */
const EXP_CATS = ['إيجار', 'كهرباء ومياه', 'مرتبات', 'مواصلات', 'مستلزمات', 'صيانة', 'أخرى'];

export function expenses(root, route) {
  const list = [...state().expenses].sort((a, b) => new Date(b.at) - new Date(a.at));
  const today = dayKey(new Date());
  const todaySum = list.filter((e) => dayKey(e.at) === today).reduce((t, e) => t + n(e.amount), 0);
  const monthSum = list.filter((e) => e.at.slice(0, 7) === today.slice(0, 7)).reduce((t, e) => t + n(e.amount), 0);
  root.innerHTML = `
    <div class="page-head"><div><h1>المصاريف</h1><div class="sub">اليوم ${money(todaySum)} · الشهر ${money(monthSum)}</div></div>
      <button class="btn btn-primary btn-sm" id="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>مصروف</button></div>
    ${list.length ? `<div class="card list">${list.map((e) => `<div class="list-item">
      <div class="avatar gold"><svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M12 3v18M7 8l5-5 5 5"/></svg></div>
      <div class="grow"><div class="li-title">${esc(e.cat || 'مصروف')}</div><div class="li-sub">${relDay(e.at)}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
      <div class="li-end"><div class="amount neg">${money(e.amount, false)}</div></div>
    </div>`).join('')}</div>` : `<div class="card empty"><svg viewBox="0 0 24 24"><path d="M12 3v18M7 8l5-5 5 5"/></svg>
      <div style="font-weight:600;color:var(--ink2)">مفيش مصاريف مسجلة</div>
      <button class="btn btn-primary" style="margin-top:14px" id="new2">تسجيل مصروف</button></div>`}
  `;
  root.querySelector('#new').onclick = () => expenseSheet();
  const n2 = root.querySelector('#new2'); if (n2) n2.onclick = () => expenseSheet();
  if (route && route.query && route.query.get('new')) setTimeout(() => expenseSheet(), 50);
}

function expenseSheet() {
  sheet({
    title: 'مصروف جديد',
    body: `<div class="chips" id="ec">${EXP_CATS.map((c, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}</div>
      <div class="field"><label>المبلغ</label><input class="input" id="ex-amt" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label>ملاحظة</label><input class="input" id="ex-note" placeholder="مثال: فاتورة كهرباء شهر ديسمبر"></div>`,
    foot: `<button class="btn btn-primary btn-block" id="ex-save">حفظ المصروف</button>`,
    onMount(el, close) {
      let cat = EXP_CATS[0];
      el.querySelectorAll('#ec .chip').forEach((b) => b.onclick = () => { cat = b.dataset.c; el.querySelectorAll('#ec .chip').forEach((x) => x.classList.toggle('on', x === b)); });
      el.querySelector('#ex-amt').focus();
      el.querySelector('#ex-save').onclick = () => {
        const amt = num(el.querySelector('#ex-amt').value);
        if (amt <= 0) { toast('اكتب مبلغ صحيح', 'err'); return; }
        addExpense({ cat, amount: amt, note: el.querySelector('#ex-note').value.trim() });
        close(); refresh(); toast('تم تسجيل المصروف', 'ok');
      };
    },
  });
}

function returnSheet(sale, done) {
  sheet({
    title: `مرتجع من فاتورة #${sale.no}`,
    body: `<div class="small muted" style="margin-bottom:10px">حدد الكميات اللي رجعت. الكمية هترجع للمخزون، والفاتورة هتتعدّل، والفلوس هتتخصم من الدرج.</div>
      ${sale.items.map((it, i) => `<div class="row" style="gap:10px;padding:6px 0">
        <div class="grow"><div class="li-title">${esc(it.name)}</div><div class="li-sub">${it.qty} × ${money(it.price, false)}</div></div>
        <input class="input" data-rq="${i}" inputmode="decimal" placeholder="0" style="max-width:80px;text-align:center">
      </div>`).join('')}
      <div class="hint" style="margin-top:8px">للاستبدال: سجّل المرتجع هنا، وبعدها اعمل فاتورة جديدة بالصنف البديل.</div>`,
    foot: `<button class="btn btn-primary btn-block" id="ret-save">تسجيل المرتجع</button>`,
    onMount(el, close) {
      el.querySelector('#ret-save').onclick = () => {
        const qtys = [...el.querySelectorAll('[data-rq]')].map((i) => num(i.value));
        const r = returnFromSale(sale.id, qtys);
        if (!r.ok) { toast(r.error, 'err'); return; }
        close();
        toast(r.removed ? 'اتشالت الفاتورة ورجعت للمخزون' : `مرتجع ${money(r.refund)}`, 'ok');
        if (done) done();
      };
    },
  });
}
