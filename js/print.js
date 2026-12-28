// الفواتير والطباعة
import { state } from './store.js';
import { money2, fmtDate, fmtTime, pad2, esc } from './util.js';

// التاريخ والوقت على الفاتورة والتيكيت بأرقام عربية (زي باقي التطبيق):
// ٢٨/١٢/٢٠٢٦ — ٦:٢٥ م
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function arNum(v) { return String(v).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]); }
export function stampAr(iso) {
  const d = new Date(iso || Date.now());
  const date = arNum(`${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`);
  let h = d.getHours();
  const ap = h >= 12 ? 'م' : 'ص';
  h = h % 12 || 12;
  return `${date} — ${arNum(`${h}:${pad2(d.getMinutes())}`)} ${ap}`;
}

function shopHead() {
  const s = state().shop;
  return {
    name: s.name || 'متجري',
    phone: s.phone || '',
    address: s.address || '',
    taxNo: s.taxNo || '',
    logo: s.logo || '',
    thanks: s.thanks || 'شكراً لتعاملكم معنا',
  };
}

function lines(sale) {
  return sale.items.map((it, i) => {
    const name = it.varLabel ? `${it.name} — ${it.varLabel}` : it.name;
    return { i: i + 1, name, qty: Number(it.qty), price: Number(it.price), total: Number(it.qty) * Number(it.price), unit: it.unit || '' };
  });
}

export function invoiceHTML(sale, layout = 'a4') {
  const sh = shopHead();
  const rows = lines(sale);
  const cust = sale.customerName || (sale.src === 'online' ? 'طلب أونلاين' : (sale.method === 'credit' ? 'عميل آجل' : (sale.method === 'cod' ? 'عميل أوردر' : 'عميل نقدي')));
  const metaBits = [sh.phone && `ت: <span dir="ltr">${esc(sh.phone)}</span>`, esc(sh.address), sh.taxNo && `الرقم الضريبي: <span dir="ltr">${esc(sh.taxNo)}</span>`].filter(Boolean);
  const payLbl = sale.method === 'credit' ? 'آجل' : (sale.method === 'cod' ? 'دفع عند الاستلام' : 'نقدي');
  const remaining = Number(sale.total) - Number(sale.paid || 0);

  if (layout === '80' || layout === '58') {
    return `<div class="inv inv-${layout}" dir="rtl">
      <div class="head">
        ${sh.logo ? `<img class="inv-logo" src="${sh.logo}" alt="" style="max-height:38px;margin:0 auto 3px">` : ''}
        <div class="shop-name">${esc(sh.name)}</div>
        ${metaBits.length ? `<div class="shop-meta">${metaBits.join(' · ')}</div>` : ''}
        <img class="inv-lockup-80" src="icons/logo-lockup.png" alt="حساباتك">
      </div>
      <div class="meta"><span>فاتورة <span dir="ltr">#${esc(sale.no)}</span></span><span>${esc(payLbl)}${sale.table ? ' · طاولة ' + esc(sale.table) : ''}</span></div>
      <div class="when">التاريخ: ${stampAr(sale.at)}</div>
      <div class="meta"><span>${esc(cust)}</span><span>${sale.otype === 'delivery' ? 'دليفري' : (sale.otype === 'takeaway' ? 'تيك أوي' : 'صالة')}</span></div>
      ${sale.empName ? `<div class="meta"><span>الموظف: ${esc(sale.empName)}</span></div>` : ''}
      ${sale.otype === 'delivery' ? `<div class="dbox">
        <div class="dbox-t">توصيل</div>
        ${sale.dName ? `<div>${esc(sale.dName)}</div>` : ''}
        ${sale.dPhone ? `<div dir="ltr">${esc(sale.dPhone)}</div>` : ''}
        ${sale.dAddress ? `<div>${esc(sale.dAddress)}</div>` : ''}
      </div>` : ''}
      <table class="items">
        <thead><tr><th>الصنف</th><th style="width:16mm;text-align:center">كمية</th><th style="width:18mm;text-align:left">إجمالي</th></tr></thead>
        <tbody>
        ${rows.map((r) => `<tr>
          <td><div class="line-name">${esc(r.name)}</div><div class="sub" dir="ltr">${r.qty} × ${r.price.toFixed(2)}</div></td>
          <td style="text-align:center">${r.qty}</td>
          <td style="text-align:left">${r.total.toFixed(2)}</td>
        </tr>`).join('')}
        </tbody>
      </table>
      <div class="totals">
        <div class="r"><span>الإجمالي</span><span>${Number(sale.sub).toFixed(2)}</span></div>
        ${Number(sale.disc) > 0 ? `<div class="r"><span>الخصم</span><span>-${Number(sale.disc).toFixed(2)}</span></div>` : ''}
        <div class="r big"><span>الصافي</span><span>${Number(sale.total).toFixed(2)} ج.م</span></div>
        <div class="r"><span>المدفوع</span><span>${Number(sale.paid || 0).toFixed(2)}</span></div>
        ${remaining > 0.009 ? `<div class="r"><span>المتبقي</span><span>${remaining.toFixed(2)}</span></div>` : ''}
      </div>
      <div class="thanks">${esc(sh.thanks)}</div>
      <div class="foot">حساباتك · ${stampAr(sale.at)}</div>
    </div>`;
  }

  return `<div class="inv inv-a4" dir="rtl">
    <div class="head">
      <div class="brand">
        ${sh.logo ? `<img class="inv-logo" src="${sh.logo}" alt="">` : ''}
        <div>
          <div class="shop-name">${esc(sh.name)}</div>
          <div class="shop-meta">${metaBits.join('<br>')}</div>
        </div>
      </div>
      <div class="doc">
        <div class="doc-title">فاتورة بيع</div>
        <div class="doc-meta">رقم: <span dir="ltr">${esc(sale.no)}</span><br><b>التاريخ: ${stampAr(sale.at)}</b><br>الدفع: ${payLbl}</div>
        <img class="inv-lockup" src="icons/logo-lockup.png" alt="حساباتك">
      </div>
    </div>
    <div class="parties">
      <div class="box">
        <div style="font-weight:700;margin-bottom:2px">العميل</div>
        <div>${esc(cust)}</div>
        ${sale.customerPhone ? `<div class="muted2">${esc(sale.customerPhone)}</div>` : ''}
        ${sale.table ? `<div class="muted2">طاولة: ${esc(sale.table)}</div>` : ''}
        ${sale.otype === 'delivery' ? '<div class="muted2">نوع الطلب: دليفري</div>' : (sale.otype === 'dine' ? '<div class="muted2">نوع الطلب: صالة</div>' : '')}
      </div>
      ${sale.otype === 'delivery' ? `<div class="box">
        <div style="font-weight:700;margin-bottom:2px">التوصيل</div>
        <div>${esc(sale.dName || cust)}</div>
        ${sale.dPhone ? `<div class="muted2" dir="ltr">${esc(sale.dPhone)}</div>` : ''}
        ${sale.dAddress ? `<div class="muted2">${esc(sale.dAddress)}</div>` : ''}
      </div>` : ''}
      <div class="box">
        <div style="font-weight:700;margin-bottom:2px">بيانات الفاتورة</div>
        <div>عدد الأصناف: ${rows.length}</div>
        ${sale.empName ? `<div>الموظف: ${esc(sale.empName)}</div>` : ''}
        <div class="muted2">${sale.note ? esc(sale.note) : '—'}</div>
      </div>
    </div>
    <table class="items">
      <thead><tr>
        <th style="width:10mm">م</th><th>الصنف</th><th style="width:20mm">الكمية</th>
        <th style="width:28mm">السعر</th><th style="width:30mm">الإجمالي</th>
      </tr></thead>
      <tbody>
        ${rows.map((r) => `<tr>
          <td>${r.i}</td>
          <td>${esc(r.name)}</td>
          <td>${r.qty} ${esc(r.unit)}</td>
          <td>${r.price.toFixed(2)}</td>
          <td>${r.total.toFixed(2)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
    <div class="totals">
      <table>
        <tr><td>الإجمالي الفرعي</td><td style="text-align:left">${Number(sale.sub).toFixed(2)} ج.م</td></tr>
        <tr><td>الخصم</td><td style="text-align:left">${Number(sale.disc).toFixed(2)} ج.م</td></tr>
        <tr class="grand"><td>الصافي المستحق</td><td style="text-align:left">${Number(sale.total).toFixed(2)} ج.م</td></tr>
        <tr><td>المدفوع</td><td style="text-align:left">${Number(sale.paid || 0).toFixed(2)} ج.م</td></tr>
        <tr><td>المتبقي</td><td style="text-align:left">${remaining.toFixed(2)} ج.م</td></tr>
      </table>
    </div>
    <div class="thanks">${esc(sh.thanks)}</div>
    <div class="foot"><span>شكراً لثقتكم — ${esc(sh.name)}</span><span>تم بواسطة حساباتك</span></div>
  </div>`;
}

export function invoiceText(sale) {
  const sh = shopHead();
  const rows = lines(sale);
  const remaining = Number(sale.total) - Number(sale.paid || 0);
  return [
    `${sh.name}`,
    `فاتورة #${sale.no} — ${stampAr(sale.at)}`,
    sale.customerName ? `العميل: ${sale.customerName}` : '',
    ...rows.map((r) => `• ${r.name} × ${r.qty} = ${r.total.toFixed(2)}`),
    `الصافي: ${Number(sale.total).toFixed(2)} ج.م`,
    Number(sale.disc) > 0 ? `الخصم: ${Number(sale.disc).toFixed(2)}` : '',
    `المدفوع: ${Number(sale.paid || 0).toFixed(2)}` + (remaining > 0.009 ? ` — المتبقي: ${remaining.toFixed(2)}` : ''),
    sh.thanks,
  ].filter(Boolean).join('\n');
}

/* ══════════════════════════════════════════════════════════════
   تيكيت المطبخ — ٨٠ مم، من غير أسعار: رقم الطلب كبير،
   الأصناف والكميات، الملاحظة، الوقت، والطاولة أو العميل
   ══════════════════════════════════════════════════════════════ */
export function kitchenTicketHTML(sale) {
  const sh = shopHead();
  const rows = (sale.items || []).map((it) => ({
    name: it.varLabel ? `${it.name} — ${it.varLabel}` : it.name,
    qty: Number(it.qty) || 0,
  }));
  const where = sale.otype === 'delivery'
    ? 'دليفري'
    : (sale.table ? `طاولة ${sale.table}` : 'صالة');
  const who = sale.otype === 'delivery' ? (sale.dName || sale.customerName || '') : (sale.customerName || '');
  return `<div class="tkt" dir="rtl">
    <div class="tkt-shop">${esc(sh.name)}</div>
    <div class="tkt-ord">طلب <span dir="ltr">#${esc(sale.no)}</span></div>
    <div class="tkt-when">${stampAr(sale.at)}</div>
    <div class="tkt-line"><span class="tkt-where">${esc(where)}</span><span class="tkt-time">${arNum(fmtTime(sale.at))}</span></div>
    ${who ? `<div class="tkt-who">${esc(who)}</div>` : ''}
    ${sale.empName ? `<div class="tkt-who">الموظف: ${esc(sale.empName)}</div>` : ''}
    <div class="tkt-sep"></div>
    <div class="tkt-items">
      ${rows.map((r) => `<div class="tkt-item"><span class="tkt-q">${r.qty}×</span><span class="tkt-n">${esc(r.name)}</span></div>`).join('') || '<div class="tkt-item">—</div>'}
    </div>
    ${sale.note ? `<div class="tkt-sep"></div><div class="tkt-note">ملاحظة: ${esc(sale.note)}</div>` : ''}
    <div class="tkt-sep"></div>
    <div class="tkt-foot">حساباتك · ${stampAr(sale.at)}</div>
  </div>`;
}

export function printKitchenTicket(sale) {
  const root = document.getElementById('print-root');
  let st = document.getElementById('page-rule');
  if (!st) { st = document.createElement('style'); st.id = 'page-rule'; document.head.appendChild(st); }
  st.textContent = '@page{size:80mm 297mm;margin:0}';
  root.innerHTML = kitchenTicketHTML(sale);
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => { window.print(); }, 60);
  setTimeout(cleanup, 4000);
}

export function printInvoice(sale, layout = 'a4') {
  const root = document.getElementById('print-root');
  let st = document.getElementById('page-rule');
  if (!st) { st = document.createElement('style'); st.id = 'page-rule'; document.head.appendChild(st); }
  st.textContent = layout === '80'
    ? '@page{size:80mm 297mm;margin:0}'
    : layout === '58'
      ? '@page{size:58mm 297mm;margin:0}'
      : '@page{size:A4;margin:0}';
  root.innerHTML = invoiceHTML(sale, layout);
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => { window.print(); }, 60);
  setTimeout(cleanup, 4000);
}

export async function shareInvoice(sale) {
  const text = invoiceText(sale);
  if (navigator.share) {
    try { await navigator.share({ title: `فاتورة #${sale.no}`, text }); return; } catch {}
  }
  try { await navigator.clipboard.writeText(text); alert('تم نسخ الفاتورة كنص'); } catch { alert(text); }
}

export function printPackingSlip(o) {
  const sh = shopHead();
  const root = document.getElementById('print-root');
  let st = document.getElementById('page-rule');
  if (!st) { st = document.createElement('style'); st.id = 'page-rule'; document.head.appendChild(st); }
  st.textContent = '@page{size:148mm 210mm;margin:0}';
  const total = o.items.reduce((t, it) => t + Number(it.qty) * Number(it.price), 0) + Number(o.shipping || 0);
  root.innerHTML = `<div class="inv inv-slip" dir="rtl">
    <div class="slip-head">
      <div>
        <div class="slip-shop">${esc(sh.name)}</div>
        <div class="slip-meta">${sh.phone ? 'ت: <span dir="ltr">' + esc(sh.phone) + '</span>' : ''}</div>
      </div>
      <div class="slip-doc">
        <div class="slip-title">بوليصة شحن</div>
        <div class="slip-no">أوردر #${o.no}</div>
      </div>
    </div>
    <div class="slip-box">
      <div class="slip-lbl">المرسل إليه</div>
      <div class="slip-name">${esc(o.customerName || '—')}</div>
      <div class="slip-phone" dir="ltr">${esc(o.phone || '')}</div>
      <div class="slip-addr">${esc(o.address || '')}</div>
    </div>
    <table class="slip-items">
      <thead><tr><th>الصنف</th><th style="width:18mm;text-align:center">كمية</th><th style="width:24mm;text-align:left">سعر</th></tr></thead>
      <tbody>${o.items.map((it) => `<tr><td>${esc(it.name)}${it.varLabel ? ' — ' + esc(it.varLabel) : ''}</td><td style="text-align:center">${it.qty}</td><td style="text-align:left">${(Number(it.qty) * Number(it.price)).toFixed(2)}</td></tr>`).join('')}</tbody>
    </table>
    <div class="slip-totals">
      <div><span>الشحن</span><span>${Number(o.shipping || 0).toFixed(2)}</span></div>
      <div class="big"><span>الإجمالي المطلوب</span><span>${total.toFixed(2)} ج.م</span></div>
      <div><span>طريقة الدفع</span><span>${o.method === 'prepaid' ? 'مدفوع مقدماً' : 'دفع عند الاستلام'}</span></div>
    </div>
    <div class="slip-foot">
      <div>${o.courier ? 'المندوب: ' + esc(o.courier) : ''} ${o.tracking ? ' · تتبع: ' + esc(o.tracking) : ''}</div>
      <div>حساباتك · ${fmtDate(o.at)}</div>
    </div>
  </div>`;
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => { window.print(); }, 60);
  setTimeout(cleanup, 4000);
}

/* ---------------- كروت QR للمنيو الأونلاين ---------------- */
export function printMenuQR(shopName, link, dataURL) {
  const root = document.getElementById('print-root');
  let st = document.getElementById('page-rule');
  if (!st) { st = document.createElement('style'); st.id = 'page-rule'; document.head.appendChild(st); }
  st.textContent = '@page{size:A4;margin:0}';
  const card = `<div class="qr-card">
    <div class="qr-shop">${esc(shopName || 'المنيو')}</div>
    <div class="qr-line">امسح الكود · شوف المنيو · اطلب من موبايلك</div>
    <img src="${dataURL}" alt="">
    <div class="qr-link" dir="ltr">${esc(String(link || '').replace(/^https?:\/\//, ''))}</div>
  </div>`;
  root.innerHTML = `<div class="qr-sheet">${card}${card}${card}${card}</div>`;
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => { window.print(); }, 60);
  setTimeout(cleanup, 4000);
}
