/* ══════════════════════════════════════════════════════════════
   «ما الجديد» — شيت صغير بعد التحديث، بكلام بسيط لصاحب المحل
   بيتعرض مرة واحدة لكل نسخة (النسخة اللي اتشافت بتتحفظ على الجهاز)
   ══════════════════════════════════════════════════════════════ */
import { esc, sheet } from './util.js';
import { prefs, setPref } from './store.js';
import { APP_VERSION } from './config.js';

export const NOTES = {
  '1.9.3': [
    'علامة «جديد» وسهم إرشادي على «المنيو الأونلاين» و«طلبات المطبخ» في «المزيد»، عشان تلاقيها من أول مرة — والعلامة بتتشال لوحدها أول ما تفتح الشاشة.',
    'الفاتورة المطبوعة وتيكيت المطبخ بقى فيهم التاريخ والوقت بشكل واضح بأرقام عربية: «التاريخ: ٢٨/١٢/٢٠٢٦ — ٦:٢٥ م».',
  ],
  '1.9.2': [
    'الفاتورة المطبوعة بقى فيها التاريخ والوقت بشكل واضح تحت اسم المحل وبجنب رقم الفاتورة: «التاريخ: ٢٨/١٢/٢٠٢٦ — ٦:٢٥ م» — بأرقام عربية زي باقي التطبيق.',
    'نفس التاريخ والوقت على تيكيت المطبخ ٨٠ مم، وعلى نسخة الفاتورة اللي بتتبعت واتساب كنص.',
  ],
  '1.9.1': [
    'علامة «جديد» بقت بتظهر على الحاجات الجديدة جوه التطبيق نفسه — على «المنيو الأونلاين» و«طلبات المطبخ» في «المزيد»، وعلى زر الحذف في شاشة الإدارة — عشان تلاقيها من غير ما تدوّر.',
    'أول مرة تفتح «المزيد» بعد التحديث هتلاقي سهم صغير على «المنيو الأونلاين». العلامة بتتشال لوحدها أول ما تفتح الشاشة، أو أول ما تقفل شيت «الجديد في النسخة».',
    'لو جهازك لسه على نسخة قديمة، «المزيد» بيوريك كارت تحديث في الأول — اضغط «تحديث» والتطبيق يحدّث نفسه من غير ما بياناتك تتأثر.',
    'المنيو الأونلاين: كود QR على الطاولة، الزبون يطلب من موبايله من غير تسجيل دخول، والطلب ينزل على الكاشير والمطبخ في ثواني.',
  ],
  '1.9.0': [
    'المنيو الأونلاين: حط كود QR على كل طاولة، والزبون يفتح منيو محلك على موبايله من غير ما ينزّل تطبيق ومن غير ما يسجل دخول، يختار الأصناف ويبعت طلبه.',
    'الطلب بينزل على طول في شاشة الفواتير (بشارة «أونلاين») وفي شاشة المطبخ، مع رقم الطاولة أو اسم العميل، وتقدر تقبله وتطبعه وتعلّمه «تم».',
    'من «المزيد ← المنيو الأونلاين»: تفتح المنيو وتقفله، تنسخ اللينك، وتحمّل كود QR صورة أو تطبعه ٤ كروت للطاولات، وتشوف معاينة اللي الزبون هيشوفه.',
    'الأسعار بتتحسب على السيرفر من منيو محلك نفسه، والزائر مالوش أي صلاحية يقرا أو يكتب أي حاجة تانية.',
  ],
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

/* ══════════════════════════════════════════════════════════════
   علامات «جديد» — ميكانيزم واحد بيتعاد استخدامه كل نسخة
   • كل نسخة ليها قائمة معرّفات (flags) للحاجات الجديدة فيها.
   • الشاشة أو الزرار بيطلب العلامة بـ newBadge(id) / isNew(id).
   • العلامة بتتشال لما الزبون يفتح الشاشة (markNewSeen) أو يقفل
     شيت «ما الجديد» (markAllNewSeen) — وبتتحفظ في نفس مكان
     حفظ «النسخة اللي اتشافت» (prefs).
   ══════════════════════════════════════════════════════════════ */
export const NEW_FLAGS = {
  '1.9.1': ['more.menu-online', 'more.kitchen', 'admin.delete'],
  '1.9.3': ['more.menu-online', 'more.kitchen', 'admin.delete'],
};

// أقرب قائمة علامات للنسخة الحالية (أو أقدم منها) — عشان النسخة الجديدة
// تورث علامات النسخة اللي قبلها لو مالهاش قائمة خاصة بيها
function flagsFor(version) {
  const cmp = (a, b) => {
    const pa = String(a).split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b).split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  };
  const keys = Object.keys(NEW_FLAGS).filter((k) => cmp(k, version) <= 0).sort(cmp);
  const key = keys[keys.length - 1];
  return key ? NEW_FLAGS[key] : [];
}

// أول مرة يفتح «المزيد» بعد التحديث: سهم إرشادي على أهم حاجة جديدة
export const POINTER_FLAG = 'more.menu-online';

function flagStore() {
  const p = prefs();
  const raw = p.newSeen;
  const cur = APP_VERSION;
  if (raw && raw.v === cur && Array.isArray(raw.ids)) return raw;
  return { v: cur, ids: [] };
}

export function activeFlags() {
  const list = flagsFor(APP_VERSION);
  const seen = new Set(flagStore().ids);
  return list.filter((f) => !seen.has(f));
}

export function isNew(id) { return activeFlags().indexOf(id) !== -1; }

// علامة صغيرة جوه أي صف أو زرار
export function newBadge(id, label) {
  return isNew(id) ? `<span class="new-badge">${esc(label || 'جديد')}</span>` : '';
}

export function markNewSeen(ids) {
  const list = [].concat(ids || []);
  if (!list.length) return;
  const st = flagStore();
  const set = new Set(st.ids);
  let changed = false;
  for (const id of list) if (!set.has(id)) { set.add(id); changed = true; }
  if (changed) setPref('newSeen', { v: APP_VERSION, ids: [...set] });
}

export function markAllNewSeen() { markNewSeen(flagsFor(APP_VERSION)); }

export function notesFor(v) { return NOTES[v] || []; }
export function seenVersion() { return prefs().whatsNewSeen || ''; }

export function showWhatsNew(force, opts) {
  const clear = !!(opts && opts.clearOnClose);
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
    onMount(el, close) {
      el.querySelector('[data-x]').onclick = () => { if (clear) markAllNewSeen(); close(); };
    },
  });
  setPref('whatsNewSeen', v);
  return sh;
}
