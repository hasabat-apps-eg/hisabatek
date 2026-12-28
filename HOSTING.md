# نشر التطبيق على أي استضافة (host-agnostic)

التطبيق ملفات ثابتة بالكامل: `index.html` + `css/` + `js/` + `icons/` + `fonts/` + `manifest.webmanifest` + `sw.js` + `version.json` + `license/revoked.json` + `vendor/supabase.js` (و`supabase-schema.sql` للتوثيق بس، مش بيتنشر مع الموقع). مفيش أي كود على السيرفر، ومفيش أي مسار مطلق مرتبط بمستضيف معيّن: كل اللينكات نسبية (`./js/...`, `icons/...`, `sw.js`)، والـ manifest من غير `id` مطلق.

## اللي بيتغيّر لما ننقل الاستضافة

1. الملفات اللي تترفع: نفس المجلد اللي فيه `index.html` (كل حاجة ما عدا `node_modules/`, `test/`, `tools/`). ملف `.nojekyll` مش مهم بره GitHub Pages.
2. رابط الـ APK في `version.json`: الحقل `apkUrl` مطلق على GitHub Releases. لو الاستضافة اتغيّرت، سيب الرابط على GitHub Releases زي ما هو أو غيّره لمكان الملف الجديد. ده الحقل الوحيد اللي فيه رابط مطلق.
3. مفيش أي رابط للتطبيق نفسه جوه الكود.
4. HTTPS إجباري: الـ service worker والتثبيت على الموبايل مش بيشتغلوا غير على HTTPS (أو localhost).
5. الـ service worker بيشتغل من جذر المجلد. لو الاستضافة حطت التطبيق في مسار فرعي (مثلاً `example.com/hisabatek/`)، اللينكات النسبية هتشتغل عادي، بس لازم `index.html` يكون في جذر المسار ده.
6. ترويسات اختيارية للأداء: `Cache-Control: no-cache` لـ `sw.js` و `index.html` و `version.json`، و `max-age=31536000, immutable` لمجلدي `fonts/` و `icons/`.

## اللي مبيتغيّرش

- البيانات بتتخزن على جهاز العميل (localStorage) وبتتزامن مع حسابه في Supabase؛ لو الاستضافة اتغيّرت، غيّر Site URL و Redirect URLs في Supabase (Authentication ← URL Configuration) للدومين الجديد، عشان لينكات استعادة كلمة السر ترجع للمكان الصح.
- الترخيص والتنشيط شغالين أوفلاين (كود موقّع)، والفحص الأونلاين اختياري وبيعمل fail-open.
- فحص الإلغاء بيقرأ `license/revoked.json` نسبيًا من نفس المسار، فبيلف مع التطبيق.
