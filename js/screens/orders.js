// الأوردرات والشحن — للشحن للعملاء (محلات الملابس وغيرها)
import { esc, money, n, r2, num, toast, sheet, confirmBox, fmtDate, fmtTime } from '../util.js';
import { state, product, order, createOrder, updateOrder, deliverOrder, restoreOrderStock, orderTotal, orderStats, ORDER_STATUS, customer } from '../store.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';
import { printPackingSlip } from '../print.js';
import { L } from '../labels.js';

const BADGE = {
  new: 'var(--brandsoft);color:var(--brandink)',
  sent: 'var(--goldsoft);color:#7A5518',
  delivered: 'var(--oksoft);color:#15613C',
  returned: 'var(--dangersoft);color:#8A2A20',
  canceled: 'var(--paper2);color:var(--muted)',
};

export function render(root, route) {
  if (route.name === 'order') return editor(root, route.id);
  return list(root);
}

function list(root) {
  const st = orderStats();
  const orders = [...state().orders].sort((a, b) => new Date(b.at) - new Date(a.at));
  root.innerHTML = `
    <div class="page-head"><div><h1>الأوردرات</h1><div class="sub">طلبات الشحن للعملاء</div></div>
      <button class="iconbtn brand" id="new-order" aria-label="أوردر جديد"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>

    <div class="grid2">
      <div class="stat"><div class="s-lbl">مستني الشحن</div><div class="s-val">${st.waiting}</div><div class="s-sub">أوردر جديد</div></div>
      <div class="stat"><div class="s-lbl">مع المندوب</div><div class="s-val">${st.withCourier}</div><div class="s-sub">اتبعته للشحن</div></div>
      <div class="stat"><div class="s-lbl">فلوس مع المندوب</div><div class="s-val">${money(st.atCourier, false)}</div><div class="s-sub">دفع عند الاستلام</div></div>
      <div class="stat"><div class="s-lbl">فلوس محصّلة</div><div class="s-val" style="color:var(--ok)">${money(st.collected, false)}</div><div class="s-sub">مدفوع مقدماً</div></div>
    </div>

    ${orders.length ? `<div class="card list" style="margin-top:12px">
      ${orders.map((o) => `<div class="list-item" data-o="${o.id}">
        <div class="avatar gray">#${o.no}</div>
        <div class="grow"><div class="li-title">${esc(o.customerName || 'بدون اسم')}</div>
          <div class="li-sub">${fmtDate(o.at)} · ${o.items.length} صنف · ${o.method === 'prepaid' ? 'مدفوع مقدماً' : 'دفع عند الاستلام'}</div></div>
        <div class="li-end"><div class="amount">${money(orderTotal(o), false)}</div>
          <div class="badge" style="background:${BADGE[o.status]}">${ORDER_STATUS[o.status]}</div></div>
      </div>`).join('')}
    </div>` : `<div class="card empty" style="margin-top:16px">
      <svg viewBox="0 0 24 24"><path d="M3 7h11v9H3V7Z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg>
      <div style="font-weight:600;color:var(--ink2)">لسه مفيش أوردرات</div>
      <div class="small" style="margin-top:4px">سجّل طلب العميل، والكمية بتتحجز من المخزون فوراً</div>
      <button class="btn btn-primary" style="margin-top:14px" id="new-order2">أوردر جديد</button>
    </div>`}
    <div style="height:20px"></div>
  `;
  const goNew = () => go('/order/new');
  root.querySelector('#new-order').onclick = goNew;
  const n2 = root.querySelector('#new-order2'); if (n2) n2.onclick = goNew;
  root.querySelectorAll('[data-o]').forEach((el) => { el.onclick = () => go('/order/' + el.dataset.o); });
}

function editor(root, id) {
  const isNew = !id || id === 'new';
  const o = isNew ? null : order(id);
  if (!isNew && !o) { go('/orders'); return; }
  const items = o ? o.items : [];
  const total = o ? orderTotal(o) : 0;
  const products = state().products.filter((p) => p.active !== 0);

  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← الأوردرات</button>
      <h1>${isNew ? 'أوردر جديد' : 'أوردر #' + o.no}</h1>
      <div class="sub">${isNew ? 'بيتخصم من المخزون أول ما تحفظ' : fmtDate(o.at) + ' · ' + fmtTime(o.at)}</div></div></div>

    ${!isNew ? `<div class="card pad" style="margin-bottom:12px">
      <div class="row"><span class="small muted">الحالة</span><span class="grow"></span>
        <span class="badge" style="background:${BADGE[o.status]}">${ORDER_STATUS[o.status]}</span></div>
      <div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">
        ${o.status === 'new' ? '<button class="btn btn-sm btn-soft" data-st="sent">اتبعت للشحن</button>' : ''}
        ${o.status !== 'delivered' && o.status !== 'canceled' && o.status !== 'returned' ? '<button class="btn btn-sm btn-primary" data-st="delivered">اتسلّم</button>' : ''}
        ${o.status !== 'returned' && o.status !== 'canceled' ? '<button class="btn btn-sm btn-ghost" data-st="returned">مرتجع</button><button class="btn btn-sm btn-danger" data-st="canceled">إلغاء</button>' : ''}
        <button class="btn btn-sm btn-ghost" data-print>بوليصة الشحن</button>
      </div>
    </div>` : ''}

    <div class="card pad">
      <div class="field"><label>اسم العميل</label><input class="input" id="o-name" value="${esc(o ? o.customerName : '')}" placeholder="اسم اللي هيستلم"></div>
      <div class="inline2">
        <div class="field"><label>التليفون</label><input class="input" id="o-phone" inputmode="tel" value="${esc(o ? o.phone : '')}" placeholder="01xxxxxxxxx"></div>
        <div class="field"><label>المندوب / شركة الشحن</label><input class="input" id="o-courier" value="${esc(o ? o.courier : '')}" placeholder="مثال: أرامكس"></div>
      </div>
      <div class="field"><label>العنوان</label><input class="input" id="o-addr" value="${esc(o ? o.address : '')}" placeholder="المحافظة، المدينة، الشارع، علامة مميزة"></div>
      <div class="inline2">
        <div class="field"><label>رقم التتبع</label><input class="input" id="o-track" value="${esc(o ? o.tracking : '')}" placeholder="اختياري"></div>
        <div class="field"><label>مصاريف الشحن</label><input class="input" id="o-ship" inputmode="decimal" value="${o ? o.shipping : ''}" placeholder="0"></div>
      </div>
      <div class="field"><label>طريقة الدفع</label>
        <div class="seg" id="o-method">
          <button data-m="cod" class="${!o || o.method === 'cod' ? 'on' : ''}">دفع عند الاستلام</button>
          <button data-m="prepaid" class="${o && o.method === 'prepaid' ? 'on' : ''}">مدفوع مقدماً</button>
        </div>
      </div>
      <div class="field"><label>ملاحظة</label><input class="input" id="o-note" value="${esc(o ? o.note : '')}" placeholder="اختياري"></div>
    </div>

    <div class="section-title"><span>الأصناف</span></div>
    <div class="card pad" id="o-items-card">
      ${items.length ? `<div id="o-items">${items.map((it, i) => `<div class="cart-line" style="padding:6px 0">
        <div class="grow"><div class="li-title">${esc(it.name)}${it.varLabel ? ' <span class="muted small">— ' + esc(it.varLabel) + '</span>' : ''}</div>
          <div class="small muted">${it.qty} × ${money(it.price, false)}</div></div>
        <div class="amount">${money(n(it.qty) * n(it.price), false)}</div>
      </div>`).join('')}</div>` : '<div class="small muted">مفيش أصناف لسه</div>'}
      <div class="row" style="gap:8px;margin-top:10px">
        <select class="input" id="o-prod"><option value="">— اختار ${L().items} —</option>
          ${products.map((p) => `<option value="${p.id}">${esc(p.name)} · ${p.stock}</option>`).join('')}
        </select>
        <input class="input" id="o-qty" inputmode="decimal" placeholder="الكمية" style="max-width:90px">
        <button class="iconbtn brand" id="o-add" aria-label="إضافة"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
    </div>

    <div class="card pad" style="margin-top:12px">
      <div class="totrow"><span>إجمالي الأصناف</span><span class="amount">${money(o ? r2(orderTotal(o) - n(o.shipping)) : 0)}</span></div>
      <div class="totrow"><span>الشحن</span><span class="amount">${money(o ? n(o.shipping) : 0)}</span></div>
      <div class="totrow big"><span>الإجمالي</span><span class="amount">${money(total)}</span></div>
    </div>

    ${isNew ? `<button class="btn btn-primary btn-block btn-lg" id="o-save" style="margin-top:14px">حفظ الأوردر</button>` : ''}
    <div style="height:20px"></div>
  `;

  root.querySelector('#bk').onclick = () => go('/orders');
  let method = o ? o.method : 'cod';
  root.querySelectorAll('#o-method button').forEach((b) => b.onclick = () => {
    method = b.dataset.m;
    root.querySelectorAll('#o-method button').forEach((x) => x.classList.toggle('on', x === b));
  });

  const addItem = () => {
    const pid = root.querySelector('#o-prod').value;
    const qty = num(root.querySelector('#o-qty').value) || 1;
    const p = product(pid);
    if (!p) { toast('اختار صنف', 'err'); return; }
    if (isNew) {
      const list = (window.__oItems || []).slice();
      list.push({ pid: p.id, name: p.name, unit: p.unit, qty, price: p.price, cost: n(p.cost) });
      window.__oItems = list;
      // نعرض الأصناف المضافة قبل الحفظ
      const box = root.querySelector('#o-items');
      const html = list.map((it) => `<div class="cart-line" style="padding:6px 0"><div class="grow"><div class="li-title">${esc(it.name)}</div><div class="small muted">${it.qty} × ${money(it.price, false)}</div></div><div class="amount">${money(n(it.qty) * n(it.price), false)}</div></div>`).join('');
      if (box) box.innerHTML = html;
      else root.querySelector('#o-items-card').insertAdjacentHTML('afterbegin', `<div id="o-items">${html}</div>`);
    } else {
      o.items.push({ pid: p.id, name: p.name, unit: p.unit, qty, price: p.price, cost: n(p.cost) });
      const prod = product(p.id); if (prod) prod.stock = r2(n(prod.stock) - qty);
      updateOrder(o.id, {});
      refresh(); editor(root, o.id);
    }
  };
  root.querySelector('#o-add').onclick = addItem;

  if (!isNew) {
    root.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => {
      const st = b.dataset.st;
      if (st === 'canceled' || st === 'returned') {
        if (!await confirmBox({ title: st === 'canceled' ? 'إلغاء الأوردر؟' : 'تسجيل مرتجع؟', text: 'الكميات هترجع للمخزون.', ok: 'تأكيد', danger: true })) return;
        restoreOrderStock(o);
        updateOrder(o.id, { status: st });
        toast('تم', 'ok'); refresh(); editor(root, o.id); return;
      }
      if (st === 'delivered') {
        deliverOrder(o.id);
        toast('اتسجلت فاتورة واتحسبت في الداشبورد', 'ok');
        refresh(); editor(root, o.id); return;
      }
      updateOrder(o.id, { status: st });
      refresh(); editor(root, o.id);
    });
    root.querySelector('[data-print]').onclick = () => printPackingSlip(o);
    const saveEdit = () => {
      updateOrder(o.id, {
        customerName: root.querySelector('#o-name').value.trim(),
        phone: root.querySelector('#o-phone').value.trim(),
        address: root.querySelector('#o-addr').value.trim(),
        courier: root.querySelector('#o-courier').value.trim(),
        tracking: root.querySelector('#o-track').value.trim(),
        shipping: num(root.querySelector('#o-ship').value),
        method, note: root.querySelector('#o-note').value.trim(),
      });
      toast('تم الحفظ', 'ok'); refresh();
    };
    ['#o-name', '#o-phone', '#o-addr', '#o-courier', '#o-track', '#o-ship', '#o-note'].forEach((sel) => {
      const el = root.querySelector(sel); if (el) el.onchange = saveEdit;
    });
  } else {
    root.querySelector('#o-save').onclick = () => {
      const items = window.__oItems || [];
      const name = root.querySelector('#o-name').value.trim();
      if (!name) { toast('اكتب اسم العميل', 'err'); return; }
      if (!items.length) { toast('ضيف صنف واحد على الأقل', 'err'); return; }
      const created = createOrder({
        customerName: name,
        phone: root.querySelector('#o-phone').value.trim(),
        address: root.querySelector('#o-addr').value.trim(),
        courier: root.querySelector('#o-courier').value.trim(),
        tracking: root.querySelector('#o-track').value.trim(),
        shipping: num(root.querySelector('#o-ship').value),
        method, note: root.querySelector('#o-note').value.trim(),
        items,
      });
      window.__oItems = null;
      toast('تم حفظ الأوردر #' + created.no, 'ok');
      refresh(); go('/order/' + created.id);
    };
  }
}
