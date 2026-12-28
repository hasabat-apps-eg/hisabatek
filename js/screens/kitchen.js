/* ══════════════════════════════════════════════════════════════
   طلبات المطبخ — شاشة جهاز بيتساب مفتوح في المطبخ
   • الطلبات بتوصل لوحدها من المزامنة اللي شغالة (من غير تحديث)
   • صوت قصير + شارة «جديد» لما يوصل طلب (الصوت اختياري بضغطة)
   • كل طلب بيتطبع على إيصال ٨٠ مم بضغطة واحدة
   • «تم» بيشيل الطلب من الطابور وحالته بتتزامن مع باقي الأجهزة
   ══════════════════════════════════════════════════════════════ */
import { esc, toast, fmtTime, fmtDate } from '../util.js';
import { state, kitchenQueue, kitchenDoneList, setKitchenState } from '../store.js';
import { current } from '../nav.js';
import { printKitchenTicket } from '../print.js';
import { isFresh, soundOn, setSound, onArrival, freshCount } from '../live.js';
import { getStatus, isConfigured, isSignedIn } from '../cloud.js';
import { L } from '../labels.js';

let view = 'queue';     // queue | done
let tick = null;
let wakeLock = null;

function mins(iso) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(d) || d <= 0) return 'دلوقتي';
  if (d === 1) return 'من دقيقة';
  if (d === 2) return 'من دقيقتين';
  if (d < 60) return `من ${d} دقيقة`;
  const h = Math.floor(d / 60);
  return h === 1 ? 'من ساعة' : `من ${h} ساعة`;
}

function whoChips(s) {
  const out = [];
  if (s.otype === 'delivery') out.push('<span class="kds-chip dlv">دليفري</span>');
  else if (s.otype === 'takeaway') out.push('<span class="kds-chip dlv">تيك أوي</span>');
  else out.push('<span class="kds-chip dine">صالة</span>');
  if (s.src === 'online') out.push('<span class="kds-chip onl">أونلاين</span>');
  if (s.table) out.push(`<span class="kds-chip tab">طاولة ${esc(s.table)}</span>`);
  const name = s.otype === 'delivery' ? (s.dName || s.customerName) : s.customerName;
  if (name) out.push(`<span class="kds-chip cust">${esc(name)}</span>`);
  if (s.empName) out.push(`<span class="kds-chip emp">${esc(s.empName)}</span>`);
  return out.join('');
}

function syncLine() {
  if (!isConfigured()) return 'المزامنة مش متظبطة على الجهاز ده';
  if (!isSignedIn()) return 'مش داخل بحساب — الطلبات مش هتوصل من جهاز تاني';
  const st = getStatus();
  if (st.mode === 'offline') return 'الجهاز أوفلاين — أول ما النت يرجع الطلبات هتوصل';
  if (st.mode === 'error') return 'آخر مزامنة فشلت — بتحاول تاني لوحدها';
  if (st.mode === 'ok' && st.at) return 'بيتحدّث لوحده · آخر مزامنة ' + fmtTime(new Date(st.at).toISOString());
  return 'بيتحدّث لوحده';
}

function card(s, done) {
  const fresh = isFresh(s.id);
  const items = (s.items || []).map((it) => `<li>
      <span class="kds-q">${Number(it.qty)}×</span>
      <span class="kds-n">${esc(it.name)}${it.varLabel ? ' <span class="kds-var">— ' + esc(it.varLabel) + '</span>' : ''}</span>
    </li>`).join('');
  return `<div class="kds-card${fresh ? ' kds-fresh' : ''}${done ? ' kds-done' : ''}" data-s="${s.id}">
    <div class="kds-top">
      <div class="kds-no"><span dir="ltr">#${esc(s.no)}</span></div>
      <div class="kds-when"><b>${fmtTime(s.at)}</b><span>${done ? 'خلص' : mins(s.at)}</span></div>
    </div>
    <div class="kds-meta">${whoChips(s)}${fresh && !done ? '<span class="kds-chip new">جديد</span>' : ''}</div>
    <ul class="kds-items">${items || '<li class="kds-n">مفيش أصناف</li>'}</ul>
    ${s.note ? `<div class="kds-note"><b>ملاحظة:</b> ${esc(s.note)}</div>` : ''}
    <div class="kds-actions">
      <button class="btn btn-ghost kds-print" data-print="${s.id}">
        <svg viewBox="0 0 24 24"><path d="M7 9V4h10v5"/><path d="M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><path d="M7 14h10v7H7v-7Z"/></svg>
        طبع
      </button>
      ${done
        ? `<button class="btn btn-soft grow" data-undo="${s.id}">رجّعه للطابور</button>`
        : `<button class="btn btn-primary grow" data-done="${s.id}">
            <svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>
            تم
          </button>`}
    </div>
  </div>`;
}

export function render(root) {
  const q = kitchenQueue();
  const doneList = kitchenDoneList();
  const freshN = freshCount();
  const sound = soundOn();
  const rows = view === 'done' ? doneList : q;

  root.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(L().kitchenTitle)}</h1>
        <div class="sub">${q.length} طلب في الانتظار${freshN ? ' · ' + freshN + ' جديد' : ''}</div></div>
      <button class="btn ${sound ? 'btn-soft' : 'btn-ghost'} btn-sm" id="kds-sound">
        <svg viewBox="0 0 24 24">${sound
          ? '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a9 9 0 0 1 0 12"/>'
          : '<path d="M11 5 6.5 9H3v6h3.5L11 19V5Z"/><path d="M16 9.5l4 5M20 9.5l-4 5"/>'}</svg>
        ${sound ? 'الصوت شغال' : 'تشغيل الصوت'}
      </button>
    </div>

    <div class="kds-status">${esc(syncLine())}</div>

    <div class="seg" id="kds-view" style="margin-bottom:12px">
      <button data-v="queue" class="${view === 'queue' ? 'on' : ''}">في الانتظار (${q.length})</button>
      <button data-v="done" class="${view === 'done' ? 'on' : ''}">خلصوا (${doneList.length})</button>
    </div>

    ${rows.length
      ? `<div class="kds-list">${rows.map((s) => card(s, view === 'done')).join('')}</div>`
      : `<div class="card empty">
          <svg viewBox="0 0 24 24"><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z"/></svg>
          <div style="font-weight:600;color:var(--ink2)">${view === 'done' ? 'مفيش طلبات خلصت النهاردة' : 'مفيش طلبات في الانتظار'}</div>
          <div class="small muted" style="margin-top:6px">${view === 'done' ? '' : 'أي طلب يتعمل على جهاز الكاشير أو من الأونلاين هيظهر هنا لوحده.'}</div>
        </div>`}
    <div class="kds-hint">${sound ? '' : 'اضغط «تشغيل الصوت» مرة واحدة عشان تسمع نغمة لما يوصل طلب جديد — المتصفح بيمنع الصوت قبل أول لمسة.'}</div>
    <div style="height:18px"></div>
  `;

  root.querySelectorAll('#kds-view button').forEach((b) => { b.onclick = () => { view = b.dataset.v; render(root); }; });
  root.querySelector('#kds-sound').onclick = () => {
    const on = setSound(!sound);
    toast(on ? 'الصوت شغال — هتسمع نغمة مع كل طلب' : 'الصوت اتقفل', on ? 'ok' : '');
    render(root);
  };
  root.querySelectorAll('[data-print]').forEach((b) => {
    b.onclick = () => {
      const s = state().sales.find((x) => x.id === b.dataset.print);
      if (s) printKitchenTicket(s);
    };
  });
  root.querySelectorAll('[data-done]').forEach((b) => {
    b.onclick = () => {
      const s = state().sales.find((x) => x.id === b.dataset.done);
      setKitchenState(b.dataset.done, 'done');
      toast(s ? `#${s.no} اتعمل` : 'تم', 'ok');
    };
  });
  root.querySelectorAll('[data-undo]').forEach((b) => {
    b.onclick = () => {
      const s = state().sales.find((x) => x.id === b.dataset.undo);
      setKitchenState(b.dataset.undo, '');
      toast(s ? `#${s.no} رجع للطابور` : 'رجع للطابور', 'ok');
    };
  });

  keepAwake();
  startTick();
}

/* ---------------- الشاشة تسيبها مفتوحة ---------------- */
function startTick() {
  clearInterval(tick);
  tick = setInterval(() => {
    if (current().name !== 'kitchen') { clearInterval(tick); tick = null; return; }
    if (document.visibilityState !== 'visible') return;
    const root = document.getElementById('view');
    if (root) render(root);
  }, 30000);
}

// منع الشاشة إنها تنام والجهاز في المطبخ (لو المتصفح بيدعمها)
async function keepAwake() {
  if (!('wakeLock' in navigator) || wakeLock) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
  catch (e) { wakeLock = null; }
}
