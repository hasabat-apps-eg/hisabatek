// الشاشة الرئيسية
import { h, esc, money, toast } from '../util.js';
import { state, todayStats, monthStats, topProducts, lowStockList, cashInHand, receivables, payables, allSalesSorted, product } from '../store.js';
import { go } from '../nav.js';
import { startOfMonth } from '../util.js';
import { openSale } from './sale.js';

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

export function render(root) {
  const s = state().shop;
  const t = todayStats();
  const m = monthStats();
  const cash = cashInHand();
  const rec = receivables();
  const pay = payables();
  const top = topProducts(startOfMonth(), new Date(), 5);
  const low = lowStockList().slice(0, 4);
  const recent = allSalesSorted().slice(0, 4);
  const maxTop = top.length ? Math.max(...top.map((x) => x.total)) : 1;
  const preset = s.preset;

  root.innerHTML = `
    <div class="hero">
      <div class="h-lbl">
        <svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke-width:2"><path d="M4 16l5-5 3.5 3.5L20 7"/></svg>
        مبيعات اليوم · ${new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' })}
      </div>
      <div class="h-num">${money(t.total, false)}<small>ج.م</small></div>
      <div class="h-row">
        <div class="h-pill"><b>${t.count}</b><span>${preset === 'clothes' ? 'فاتورة' : 'فاتورة'}</span></div>
        <div class="h-pill"><b>${money(t.cash, false)}</b><span>كاش</span></div>
        <div class="h-pill"><b>${money(t.credit, false)}</b><span>آجل</span></div>
      </div>
    </div>

    <div class="qa" style="margin-top:12px">
      <button data-a="sale"><svg viewBox="0 0 24 24">${ic.sale}</svg>بيع جديد</button>
      <button data-a="product"><svg viewBox="0 0 24 24">${ic.box}</svg>${preset === 'clothes' ? 'صنف جديد' : 'طبق جديد'}</button>
      <button data-a="customer"><svg viewBox="0 0 24 24">${ic.user}</svg>عميل جديد</button>
      <button data-a="expense"><svg viewBox="0 0 24 24">${ic.exp}</svg>مصروف</button>
    </div>

    <div class="grid2" style="margin-top:12px">
      <div class="stat">
        <div class="s-lbl"><span class="s-ic"><svg viewBox="0 0 24 24">${ic.trend}</svg></span>مبيعات الشهر</div>
        <div class="s-val">${money(m.total, false)}</div>
        <div class="s-sub">${m.count} فاتورة · خصم ${money(m.discount, false)}</div>
      </div>
      <div class="stat">
        <div class="s-lbl"><span class="s-ic" style="background:var(--goldsoft);color:#7A5518"><svg viewBox="0 0 24 24">${ic.trend}</svg></span>ربح الشهر</div>
        <div class="s-val" style="color:var(--ok)">${money(m.profit, false)}</div>
        <div class="s-sub">بعد مصاريف ${money(m.expenses, false)} = ${money(m.net, false)}</div>
      </div>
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
            <div class="small ${x.method === 'credit' && x.paid < x.total ? 'amount neg' : 'muted'}">${x.method === 'credit' && x.paid < x.total ? 'آجل' : 'مدفوع'}</div></div>
        </div>`).join('')}
      </div>` : `<div class="card empty" style="margin-top:16px">
        <svg viewBox="0 0 24 24">${ic.sale}</svg>
        <div style="font-weight:600;color:var(--ink2)">لسه مفيش فواتير</div>
        <div class="small" style="margin-top:4px">ابدأ ببيع سريع من زرار البيع</div>
        <button class="btn btn-primary" style="margin-top:14px" data-a="sale">بيع جديد</button>
      </div>`}
  `;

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
