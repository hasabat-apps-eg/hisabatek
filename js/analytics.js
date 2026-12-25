// إحصاء بسيط: عدد مرات فتح التطبيق + البلد (من توقيت الجهاز).
//
// قواعد ثابتة في الملف ده:
//  • مفيش أي بيانات شخصية: مفيش كوكيز، مفيش معرّف جهاز، مفيش أسماء عملاء ولا مبالغ.
//  • مفيش أي حاجة هنا تقدر توقف التطبيق: كل الطلبات في الخلفية، وأي فشل (نت مقطوع،
//    الخدمة واقفة، متصفح قديم) بيتجاهل بصمت. لو الملف نفسه مش موجود، التطبيق بيكمل عادي.
//  • التطبيق بيشتغل أوفلاين زي ما هو. الفتحة اللي بتحصل من غير نت مش بتتعدّ.
//
// بيتفعّل ويتقفل من مكان واحد: ANALYTICS.enabled في js/config.js

import { ANALYTICS } from './config.js';

const API = 'https://abacus.jasoncameron.dev';
const TIMEOUT = 4000;        // أقصى وقت لأي طلب (مللي ثانية)
const SEEN = 'hb-counted';   // علامة إن الفتحة دي اتعدّت (بتتمسح مع الجلسة)

// توقيت الجهاز → كود الدولة. أي توقيت مش موجود هنا بيتحسب «XX» = دول تانية.
// القايمة دي ثابتة: كل بلد فيها ليه عدّاد باسم c-<الكود>، وأي بلد برّاها بيتحسب c-XX.
const TZ_TO_COUNTRY = {
  'Africa/Cairo': 'EG', 'Africa/Alexandria': 'EG',
  'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA',
  'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM', 'Asia/Amman': 'JO',
  'Africa/Khartoum': 'SD', 'Africa/Tripoli': 'LY', 'Asia/Aden': 'YE',
  'Asia/Baghdad': 'IQ', 'Asia/Gaza': 'PS', 'Asia/Hebron': 'PS',
};

function countryCode() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return TZ_TO_COUNTRY[tz] || 'XX';
  } catch (e) {
    return 'XX';
  }
}

// مفتاح اليوم بالشكل d-20261224
function dayKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return 'd-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
}

// طلب عدّ واحد. عمره ما بيرمي خطأ: أي مشكلة بترجع بهدوء.
function hit(key) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT);
    return fetch(API + '/hit/' + encodeURIComponent(ANALYTICS.namespace) + '/' + key, {
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctrl.signal,
    }).catch(() => {}).then((r) => { clearTimeout(t); return r; }, () => { clearTimeout(t); });
  } catch (e) {
    return Promise.resolve();
  }
}

function send() {
  const now = new Date();
  hit('open');                 // إجمالي مرات الفتح
  hit(dayKey(now));            // فتحات اليوم ده
  hit('c-' + countryCode());   // إجمالي الفتحات من البلد ده
}

// بتتنادى مرة واحدة بعد ما التطبيق يقلع خلاص
export function trackOpen() {
  try {
    if (!ANALYTICS || ANALYTICS.enabled !== true) return;
    if (typeof fetch !== 'function') return;
    if (!/^https?:$/.test(location.protocol)) return;                         // مفتوح من ملف محلي
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;  // تجربة على جهاز المطوّر
    if (sessionStorage.getItem(SEEN)) return;                                  // الفتحة دي اتعدّت خلاص
    sessionStorage.setItem(SEEN, '1');
  } catch (e) {
    return;
  }
  const run = () => { try { send(); } catch (e) {} };
  try {
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 5000 });
    else setTimeout(run, 1500);
  } catch (e) {
    setTimeout(run, 1500);
  }
}
