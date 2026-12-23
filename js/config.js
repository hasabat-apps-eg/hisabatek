/* ══════════════════════════════════════════════════════════════
   إعدادات المالك — كل حاجة بتتعدّل من هنا، من غير ما تلمس التصميم
   ══════════════════════════════════════════════════════════════ */

// عنوان إنستاباي اللي المشتري بيحوّل عليه
export const OWNER_INSTAPAY = 'esqhl201110618993@instapay';

// لينك إنستاباي المباشر (زر «افتح إنستاباي»)
export const OWNER_INSTAPAY_LINK = 'https://ipn.eg/S/esqhl201110618993/instapay/1LbKMA';

// رقم واتساب للدعم واستلام صورة التحويل (بالصيغة الدولية)
export const OWNER_CONTACT = '+201110618993';
export const OWNER_CONTACT_LABEL = 'خدمة العملاء';

// سطر السعر اللي يظهر في صندوق الدفع (سيبه فاضي لو مش عايزه)
export const OWNER_PRICE = '';

// ── التحقق الأونلاين من الترخيص (اختياري) ─────────────────────
// سيبه فاضي = التطبيق بيقرأ ملف الإلغاء الثابت license/revoked.json من نفس الموقع.
// لو حبيت تستخدم Cloudflare Worker بعدين، حط اللينك هنا وهو هيبعت {device, code} ويستقبل {revoked:true}
export const LICENSE_ENDPOINT = '';

// ملف قائمة الأكواد الملغية (ثابت، من غير ما يتبعت أي بيانات عن العميل)
export const LICENSE_LIST_URL = 'license/revoked.json';

// ── الإصدار ──────────────────────────────────────────────────
// لازم يطابق version.json في نفس الإصدار
export const APP_VERSION = '1.1.0';
export const VERSION_URL = 'version.json';
