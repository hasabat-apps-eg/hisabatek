// العملاء والموردين وكشوف الحساب
import { esc, money, n, r2, toast, sheet, confirmBox, num, fmtDate, relDay } from '../util.js';
import { state, customer, supplier, customerBalance, supplierBalance, receivables, payables, addCustomer, addSupplier, addPayment, statement, save } from '../store.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';
import { openSale } from './sale.js';

let tab = 'c';

export function render(root, route) {
  if (route.name === 'customer') return partyPage(root, 'c', route.id);
  if (route.name === 'supplier') return partyPage(root, 's', route.id);
  if (route.query.get('new')) {
    const kind = route.query.get('new') === 'supplier' ? 's' : 'c';
    setTimeout(() => newParty(kind), 60);
  }
  return list(root);
}

function list(root) {
  const cs = state().customers;
  const sups = state().suppliers;
  const rec = receivables(), pay = payables();
  const rows = tab === 'c' ? cs : sups;
  const sorted = [...rows].sort((a, b) => {
    const ba = tab === 'c' ? customerBalance(a.id) : supplierBalance(a.id);
    const bb = tab === 'c' ? customerBalance(b.id) : supplierBalance(b.id);
    return bb - ba;
  });
  root.innerHTML = `
    <div class="page-head">
      <div><h1>${tab === 'c' ? 'العملاء' : 'الموردين'}</h1><div class="sub">${tab === 'c' ? 'مستحق ليّ ' + money(rec) : 'مستحق عليّ ' + money(pay)}</div></div>
      <button class="btn btn-primary btn-sm" id="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>جديد</button>
    </div>
    <div class="seg" id="tabs" style="margin-bottom:12px">
      <button data-t="c" class="${tab === 'c' ? 'on' : ''}">العملاء (${cs.length})</button>
      <button data-t="s" class="${tab === 's' ? 'on' : ''}">الموردين (${sups.length})</button>
    </div>
    ${sorted.length ? `<div class="card list">
      ${sorted.map((p) => {
        const bal = tab === 'c' ? customerBalance(p.id) : supplierBalance(p.id);
        return `<div class="list-item" data-id="${p.id}">
          <div class="avatar ${bal > 0 ? (tab === 'c' ? '' : 'gold') : 'gray'}">${esc((p.name || '?').slice(0, 1))}</div>
          <div class="grow"><div class="li-title">${esc(p.name)}${p.wholesale ? ' <span class="chip gold" style="padding:2px 7px;font-size:10px">جملة</span>' : ''}</div>
            <div class="li-sub">${p.phone ? esc(p.phone) : 'بدون رقم'}</div></div>
          <div class="li-end"><div class="amount ${bal > 0 ? (tab === 'c' ? 'pos' : 'neg') : ''}">${money(bal, false)}</div>
            <div class="small muted">${bal > 0 ? (tab === 'c' ? 'مستحق ليّ' : 'مستحق عليّ') : bal < 0 ? 'دفعة زيادة' : 'مظبوط'}</div></div>
        </div>`;
      }).join('')}
    </div>` : `<div class="card empty"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c0-3.4 3-5.6 7.5-5.6s7.5 2.2 7.5 5.6"/></svg>
      <div style="font-weight:600;color:var(--ink2)">مفيش ${tab === 'c' ? 'عملاء' : 'موردين'} لسه</div>
      <button class="btn btn-primary" style="margin-top:14px" id="new2">إضافة ${tab === 'c' ? 'عميل' : 'مورد'}</button></div>`}
  `;
  root.querySelectorAll('#tabs button').forEach((b) => b.onclick = () => { tab = b.dataset.t; render(root, { name: 'people', query: new URLSearchParams() }); });
  root.querySelector('#new').onclick = () => newParty(tab);
  const n2 = root.querySelector('#new2'); if (n2) n2.onclick = () => newParty(tab);
  root.querySelectorAll('[data-id]').forEach((el) => el.onclick = () => go((tab === 'c' ? '/customer/' : '/supplier/') + el.dataset.id));
}

export function newParty(kind) {
  const isC = kind === 'c';
  const sh = sheet({
    title: isC ? 'عميل جديد' : 'مورد جديد',
    body: `<div class="field"><label>الاسم</label><input class="input" id="np-name" placeholder="${isC ? 'اسم العميل' : 'اسم المورد'}"></div>
      <div class="field"><label>التليفون</label><input class="input" id="np-phone" inputmode="tel" placeholder="01xxxxxxxxx"></div>
      ${isC ? '<label class="row" style="gap:8px;padding:8px 0;font-size:14px"><input type="checkbox" id="np-wh" style="width:20px;height:20px"> عميل جملة (يتحسبله سعر الجملة)</label>' : ''}
      <div class="field"><label>ملاحظة</label><input class="input" id="np-note" placeholder="اختياري"></div>`,
    foot: `<button class="btn btn-primary btn-block" id="np-save">حفظ</button>`,
    onMount(el, close) {
      el.querySelector('#np-name').focus();
      el.querySelector('#np-save').onclick = () => {
        const name = el.querySelector('#np-name').value.trim();
        if (!name) { toast('اكتب الاسم', 'err'); return; }
        const data = { name, phone: el.querySelector('#np-phone').value.trim(), note: el.querySelector('#np-note').value.trim() };
        const p = isC ? addCustomer({ ...data, wholesale: el.querySelector('#np-wh').checked }) : addSupplier(data);
        close(); toast('تم الحفظ', 'ok');
        tab = isC ? 'c' : 's';
        go((isC ? '/customer/' : '/supplier/') + p.id);
      };
    },
  });
  return sh;
}

function partyPage(root, kind, id) {
  const isC = kind === 'c';
  const p = isC ? customer(id) : supplier(id);
  if (!p) { go('/people'); return; }
  const bal = isC ? customerBalance(id) : supplierBalance(id);
  const rows = statement(kind, id).slice().reverse();
  root.innerHTML = `
    <div class="page-head">
      <div>
        <button class="small muted" id="bk" style="margin-bottom:2px">← ${isC ? 'العملاء' : 'الموردين'}</button>
        <h1>${esc(p.name)}</h1>
        <div class="sub">${p.phone ? esc(p.phone) : 'بدون رقم'}${p.wholesale ? ' · عميل جملة' : ''}</div>
      </div>
      <button class="iconbtn brand" id="edit" aria-label="تعديل"><svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16v4Z"/></svg></button>
    </div>

    <div class="card pad" style="background:linear-gradient(150deg,#1E4373,#0F2544);color:#fff;border:0">
      <div class="small" style="opacity:.8">${bal > 0 ? (isC ? 'مستحق ليّ من العميل' : 'مستحق للمورد') : bal < 0 ? 'دفعة زيادة' : 'الحساب مظبوط'}</div>
      <div class="amount" style="font-size:27px;margin-top:2px">${money(Math.abs(bal))}</div>
      <div class="row" style="gap:8px;margin-top:12px">
        <button class="btn btn-sm" id="pay" style="background:rgba(255,255,255,.16);color:#fff">تسجيل دفعة</button>
        ${isC ? '<button class="btn btn-sm" id="sell" style="background:rgba(255,255,255,.16);color:#fff">فاتورة آجل</button>' : ''}
        ${p.phone ? '<button class="btn btn-sm" id="wa" style="background:rgba(255,255,255,.16);color:#fff">واتساب</button>' : ''}
      </div>
    </div>

    <div class="section-title"><span>كشف الحساب</span><span class="small muted">${rows.length} حركة</span></div>
    ${rows.length ? `<div class="card list">
      ${rows.map((r) => `<div class="list-item" data-row="${r.type}:${r.id}">
        <div class="avatar gray" style="font-size:11px">${r.kind === 'دفعة' ? 'دفعة' : 'فاتورة'}</div>
        <div class="grow"><div class="li-title">${esc(r.kind)}${r.ref ? ' ' + esc(r.ref) : ''}</div>
          <div class="li-sub">${fmtDate(r.at)}</div></div>
        <div class="li-end"><div class="amount ${isC ? (r.debit ? '' : 'pos') : (r.credit ? '' : 'pos')}">
          ${money(isC ? (r.debit ? r.debit : -r.credit) : (r.credit ? r.credit : -r.debit), false)}</div>
          <div class="small muted">رصيد ${money(r.balance, false)}</div></div>
      </div>`).join('')}
    </div>` : '<div class="card empty small">مفيش حركات على الحساب</div>'}
    <div style="height:16px"></div>
  `;
  root.querySelector('#bk').onclick = () => { tab = isC ? 'c' : 's'; go('/people'); };
  root.querySelector('#pay').onclick = () => paymentSheet(kind, id, bal);
  const sell = root.querySelector('#sell');
  if (sell) sell.onclick = () => { openSale(); go('/sale'); };
  const wa = root.querySelector('#wa');
  if (wa) wa.onclick = () => {
    const text = `كشف حساب ${p.name}\n${rows.slice(0, 8).map((r) => `${fmtDate(r.at)} ${r.kind} ${r.ref}: ${money(isC ? (r.debit ? r.debit : -r.credit) : (r.credit ? r.credit : -r.debit), false)}`).join('\n')}\nالرصيد: ${money(Math.abs(bal))} ${bal > 0 ? (isC ? 'مستحق عليك' : 'مستحق لك') : ''}`;
    const phone = (p.phone || '').replace(/\D/g, '').replace(/^0/, '20');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  };
  root.querySelector('#edit').onclick = () => editParty(kind, p);
  root.querySelectorAll('[data-row]').forEach((el) => {
    const [type, rid] = el.dataset.row.split(':');
    el.onclick = () => { if (type === 'sale') go('/invoice/' + rid); };
  });
}

function editParty(kind, p) {
  const isC = kind === 'c';
  sheet({
    title: 'تعديل البيانات',
    body: `<div class="field"><label>الاسم</label><input class="input" id="ep-name" value="${esc(p.name)}"></div>
      <div class="field"><label>التليفون</label><input class="input" id="ep-phone" inputmode="tel" value="${esc(p.phone || '')}"></div>
      ${isC ? `<label class="row" style="gap:8px;padding:8px 0;font-size:14px"><input type="checkbox" id="ep-wh" ${p.wholesale ? 'checked' : ''} style="width:20px;height:20px"> عميل جملة</label>` : ''}`,
    foot: `<div class="row" style="gap:8px"><button class="btn btn-primary grow" id="ep-save">حفظ</button>
      <button class="btn btn-danger" id="ep-del">حذف</button></div>`,
    onMount(el, close) {
      el.querySelector('#ep-save').onclick = () => {
        p.name = el.querySelector('#ep-name').value.trim() || p.name;
        p.phone = el.querySelector('#ep-phone').value.trim();
        if (isC) p.wholesale = el.querySelector('#ep-wh').checked;
        save(); close(); refresh(); toast('تم الحفظ', 'ok');
      };
      el.querySelector('#ep-del').onclick = async () => {
        if (!await confirmBox({ title: 'حذف الحساب؟', text: 'الحركات القديمة هتفضل في السجلات.', ok: 'حذف', danger: true })) return;
        if (isC) state().customers = state().customers.filter((x) => x.id !== p.id);
        else state().suppliers = state().suppliers.filter((x) => x.id !== p.id);
        save(); close(); go('/people');
      };
    },
  });
}

function paymentSheet(kind, id, bal) {
  const isC = kind === 'c';
  sheet({
    title: isC ? 'دفعة من العميل' : 'دفعة للمورد',
    body: `<div class="field"><label>المبلغ</label><input class="input" id="pm-amt" inputmode="decimal" value="${bal > 0 ? bal : ''}" placeholder="0"></div>
      <div class="field"><label>ملاحظة</label><input class="input" id="pm-note" placeholder="مثال: دفعة نقدية"></div>
      <div class="hint">${isC ? 'الدفعة بتقلل المتبقي على العميل وتزيد النقدية.' : 'الدفعة بتقلل المتبقي للمورد وتقلل النقدية.'}</div>`,
    foot: `<button class="btn btn-primary btn-block" id="pm-save">حفظ الدفعة</button>`,
    onMount(el, close) {
      el.querySelector('#pm-amt').focus();
      el.querySelector('#pm-save').onclick = () => {
        const amt = num(el.querySelector('#pm-amt').value);
        if (amt <= 0) { toast('اكتب مبلغ صحيح', 'err'); return; }
        addPayment({ party: kind, pid: id, amount: amt, note: el.querySelector('#pm-note').value.trim() });
        close(); refresh(); toast('تم تسجيل الدفعة', 'ok');
      };
    },
  });
}
