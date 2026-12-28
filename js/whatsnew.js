/* ══════════════════════════════════════════════════════════════
   «ما الجديد» — شيت صغير بعد التحديث، بكلام بسيط لصاحب المحل
   بيتعرض مرة واحدة لكل نسخة (النسخة اللي اتشافت بتتحفظ على الجهاز)
   ══════════════════════════════════════════════════════════════ */
import { esc, sheet } from './util.js';
import { prefs, setPref } from './store.js';
import { APP_VERSION } from './config.js';

export const NOTES = {
  '1.8.0': [
    'طلبات المطبخ: الطلب اللي بتاخده على التابلت أو الكاشير بيظهر في المطبخ لوحده في ثواني، وفيه زرار «طبع» بيطلّع تيكيت ٨٠ مم.',
    'قايمة الفواتير على الجهاز الرئيسي بتوريك الطلبات الجديدة أول ما توصل، وعليها شارة «جديد».',
    'المزامنة بين الأجهزة اتظبطت: كل صنف وفاتورة وعميل بيتزامن لوحده، ومفيش فاتورة بتضيع لو اتباعت من جهازين.',
    'رقم الفاتورة بقى فيه كود الجهاز، فمستحيل جهازين يطلعوا نفس الرقم.',
    '«مسح كل البيانات» بيمسح من حسابك كمان، وفي زرار حذف حساب في شاشة الحسابات.',
    'حساب المالك بقى مفتوح دايمًا من غير تجربة ولا عدّاد.',
    'التحديث بقى بيتم جوه التطبيق من غير ما يفتح أي صفحة برّه، وبياناتك وحسابك بيفضلوا زي ما هما.',
  ],
};

export function notesFor(v) { return NOTES[v] || []; }
export function seenVersion() { return prefs().whatsNewSeen || ''; }

export function showWhatsNew(force) {
  const v = APP_VERSION;
  const items = notesFor(v);
  if (!items.length) return null;
  if (!force && seenVersion() === v) return null;
  const sh = sheet({
    title: 'الجديد في النسخة ' + v,
    body: `<div class="wn-list">
        ${items.map((t) => `<div class="wn-item"><span class="wn-dot"></span><span>${esc(t)}</span></div>`).join('')}
      </div>
      <div class="small muted" style="margin-top:10px;line-height:1.7">كل بياناتك وحسابك زي ما هما — التحديث مش بيمسح أي حاجة.</div>`,
    foot: '<button class="btn btn-primary btn-block" data-x>تمام</button>',
    onMount(el, close) { el.querySelector('[data-x]').onclick = close; },
  });
  setPref('whatsNewSeen', v);
  return sh;
}
