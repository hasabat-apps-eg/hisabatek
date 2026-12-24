// الشاشة الرئيسية
import { h, esc, money, toast } from '../util.js';
import { state, stats, salesIn, topProducts, lowStockList, cashInHand, receivables, payables, allSalesSorted, product, prefs, setPref } from '../store.js';
import { go } from '../nav.js';
import { startOfMonth, startOfDay } from '../util.js';
import { openSale } from './sale.js';
import { L } from '../labels.js';

const ic = {
  sale: '<path d="M6 6h15l-1.8 8.5a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6L5.2 4H3"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17.5" cy="20" r="1.3"/>',
  box: '<path d="M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2V8.2Z"/><path d="M4 8.2 12 12.4l8-4.2M12 12.4V20"/>',
  user: '<circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c0-3.4 3-5.6 7.5-5.6s7.5 2.2 7.5 5.6"/>',
  wallet: '<rect x="3" y="6.5" width="18" height="12" rx="3"/><path d="M3 10h18M16.5 14.5h1.5"/>',
  trend: '<path d="M4 16l5-5 3.5 3.5L20 7"/><path d="M15 7h5v5"/>',
  alert: '<path d="M12 4.5 21 19H3L12 4.5Z"/><path d="M12 10v4M12 16.6v.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  exp: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9.5 10h5"/>',
};

let period = prefs().dashPeriod || 'today';
let monthBack = Number(prefs().dashMonthBack || 0);

function periodRange() {
  if (period === 'today') return [startOfDay(), new Date()];
  const base = new Date();
  return [
    new Date(base.getFullYear(), base.getMonth() - monthBack, 1, 0, 0, 0),
    new Date(base.getFullYear(), base.getMonth() - monthBack + 1, 0, 23, 59, 59),
  ];
}
function periodLabel() {
  if (period === 'today') return new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  return periodRange()[0].toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' });
}

export function render(root) {
  const s = state().shop;
  const [pf, pt] = periodRange();
  const p = stats(pf, pt);
  const cash = cashInHand();
  const rec = receivables();
  const pay = payables();
  const top = topProducts(startOfMonth(), new Date(), 5);
  const low = s.trackStock === false ? [] : lowStockList().slice(0, 4);
  const recent = allSalesSorted().slice(0, 4);
  const maxTop = top.length ? Math.max(...top.map((x) => x.total)) : 1;
  const preset = s.preset;

  root.innerHTML = `
    <div class="profit-card">
      <div class="pc-top">
        <div class="seg seg-dark" id="per">
          <button data-p="today" class="${period === 'today' ? 'on' : ''}">اليوم</button>
          <button data-p="month" class="${period === 'month' ? 'on' : ''}">الشهر</button>
        </div>
        <div class="pc-nav">
          ${period === 'month' ? '<button data-mb="1" aria-label="الشهر السابق">‹</button>' : ''}
          <span>${periodLabel()}</span>
          ${period === 'month' ? `<button data-mb="-1" aria-label="الشهر التالي" ${monthBack === 0 ? 'disabled' : ''}>›</button>` : ''}
        </div>
      </div>
      <div class="pc-lbl profit-only">صافي الربح</div>
      <div class="pc-num profit-only">${money(p.net, false)}<small>ج.م</small></div>
      <div class="pc-lbl" style="margin-top:14px;display:none" data-cashier-only>إجمالي المبيعات</div>
      <div class="pc-rows">
        <div class="pc-row"><span>إجمالي المبيعات</span><b>${money(p.total, false)} <i>· ${p.count} فاتورة</i></b></div>
        <div class="pc-row profit-only"><span>تكلفة البضاعة المباعة</span><b>− ${money(p.cost, false)}</b></div>
        <div class="pc-row profit-only"><span>إجمالي الربح</span><b>${money(p.profit, false)}</b></div>
        <div class="pc-row profit-only"><span>المصاريف</span><b>− ${money(p.expenses, false)}</b></div>
      </div>
      ${L().hasService ? (() => {
        const rows = salesIn(pf, pt);
        const dine = rows.filter((x) => x.otype !== 'delivery').reduce((a, x) => a + Number(x.total || 0), 0);
        const del = rows.filter((x) => x.otype === 'delivery').reduce((a, x) => a + Number(x.total || 0), 0);
        return rows.length ? `<div class="pc-row" style="margin-top:8px;border-top:1px solid rgba(255,255,255,.12);padding-top:8px"><span>${L().splitLabel}</span><b>${L().dine} ${money(dine, false)} <i>·</i> ${L().delivery} ${money(del, false)}</b></div>` : '';
      })() : ''}
      <div class="pc-note">الفواتير الآجلة بتتحسب مبيعات وقت الفاتورة، والتحصيل بعد كده مش مضاف هنا. سحب صاحب المحل الشخصي مش محسوب مصروف.</div>
    </div>

    <div class="qa" style="margin-top:12px">
      <button data-a="sale"><svg viewBox="0 0 24 24">${ic.sale}</svg>بيع جديد</button>
      <button data-a="product"><svg viewBox="0 0 24 24">${ic.box}</svg>${L().newItem}</button>
      <button data-a="customer"><svg viewBox="0 0 24 24">${ic.user}</svg>عميل جديد</button>
      <button data-a="expense"><svg viewBox="0 0 24 24">${ic.exp}</svg>مصروف</button>
    </div>

    <div class="grid2" style="margin-top:12px">
      <div class="stat" data-a="people">
        <div class="s-lbl"><span class="s-ic"><svg viewBox="0 0 24 24">${ic.user}</svg></span>مستحق ليّ</div>
        <div class="s-val">${money(rec, false)}</div>
        <div class="s-sub">من العملاء (آجل)</div>
      </div>
      <div class="stat">
        <div class="s-lbl"><span class="s-ic" style="background:var(--dangersoft);color:#8A2A20"><svg viewBox="0 0 24 24">${ic.wallet}</svg></span>مستحق عليّ</div>
        <div class="s-val">${money(pay, false)}</div>
        <div class="s-sub">للموردين</div>
      </div>
    </div>

    <div class="card pad" style="margin-top:12px;display:flex;align-items:center;gap:12px">
      <div class="avatar" style="background:var(--brand);color:#fff;width:44px;height:44px;border-radius:14px">
        <svg viewBox="0 0 24 24" style="width:22px;height:22px">${ic.wallet}</svg>
      </div>
      <div class="grow">
        <div class="small muted">النقدية في الدرج</div>
        <div class="amount" style="font-size:20px">${money(cash)}</div>
      </div>
      <button class="iconbtn brand" data-a="expense" aria-label="مصروف"><svg viewBox="0 0 24 24">${ic.exp}</svg></button>
    </div>

    ${low.length ? `<div class="section-title"><span>مخزون قرب يخلص</span><a class="link" data-a="products">الكل</a></div>
      <div class="card list">
        ${low.map((p) => `<div class="list-item" data-pid="${p.id}">
          <div class="avatar gold"><svg viewBox="0 0 24 24" style="width:20px;height:20px">${ic.alert}</svg></div>
          <div class="grow"><div class="li-title">${esc(p.name)}</div><div class="li-sub">${p.cat ? esc(p.cat) + ' · ' : ''}الحد ${p.lowStock}</div></div>
          <div class="li-end"><div class="amount ${Number(p.stock) <= 0 ? 'neg' : ''}">${p.stock} ${esc(p.unit || '')}</div></div>
        </div>`).join('')}
      </div>` : ''}

    ${top.length ? `<div class="section-title"><span>الأكثر مبيعاً هذا الشهر</span></div>
      <div class="card pad">
        ${top.map((x) => `<div class="bar-row">
          <div style="width:34%;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.name)}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.max(6, (x.total / maxTop) * 100)}%"></div></div>
          <div class="amount" style="font-size:12.5px;width:64px;text-align:left">${money(x.total, false)}</div>
        </div>`).join('')}
      </div>` : ''}

    ${recent.length ? `<div class="section-title"><span>آخر الفواتير</span><a class="link" data-a="invoices">الكل</a></div>
      <div class="card list">
        ${recent.map((x) => `<div class="list-item" data-inv="${x.id}">
          <div class="avatar gray">#${x.no}</div>
          <div class="grow"><div class="li-title">${esc(x.customerName || (x.method === 'credit' ? 'عميل آجل' : 'عميل نقدي'))}</div>
            <div class="li-sub">${new Date(x.at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${x.items.length} صنف</div></div>
          <div class="li-end"><div class="amount">${money(x.total, false)}</div>
            <div class="small ${x.method === 'credit' && x.paid < x.total ? 'amount neg' : 'muted'}">${x.method === 'credit' && x.paid < x.total ? 'آجل' : (x.method === 'cod' ? 'عند الاستلام' : 'مدفوع')}</div></div>
        </div>`).join('')}
      </div>` : `<div class="card empty" style="margin-top:16px">
        <svg viewBox="0 0 24 24">${ic.sale}</svg>
        <div style="font-weight:600;color:var(--ink2)">لسه مفيش فواتير</div>
        <div class="small" style="margin-top:4px">ابدأ ببيع سريع من زرار البيع</div>
        <button class="btn btn-primary" style="margin-top:14px" data-a="sale">بيع جديد</button>
      </div>`}
  `;

  root.querySelectorAll('#per button').forEach((b) => {
    b.onclick = () => { period = b.dataset.p; setPref('dashPeriod', period); render(root); };
  });
  root.querySelectorAll('[data-mb]').forEach((b) => {
    b.onclick = () => { monthBack = Math.max(0, monthBack + Number(b.dataset.mb)); setPref('dashMonthBack', monthBack); render(root); };
  });
  root.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'sale') { go('/sale'); openSale(); }
      else if (a === 'product') go('/product/new');
      else if (a === 'customer') go('/people?new=customer');
      else if (a === 'expense') go('/expenses?new=1');
      else if (a === 'people') go('/people');
      else if (a === 'products') go('/products');
      else if (a === 'invoices') go('/invoices');
    };
  });
  root.querySelectorAll('[data-pid]').forEach((el) => { el.onclick = () => go('/product/' + el.dataset.pid); });
  root.querySelectorAll('[data-inv]').forEach((el) => { el.onclick = () => go('/invoice/' + el.dataset.inv); });
}
