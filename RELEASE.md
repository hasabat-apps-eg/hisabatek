# إصدار نسخة جديدة

1. غيّر `APP_VERSION` في `js/config.js` و `version` في `version.json` (وكذلك `buildDate` و `notes`).
2. ارفع: `git add -A && git commit -m "v1.1.1" && git push`.
3. (اختياري للأندرويد) ابنِ APK جديد وارفعه على Releases باسم `hisabatek.apk`، لأن الرابط في `version.json` ثابت على `releases/latest/download/hisabatek.apk`.

الـ service worker بيحدّث نفسه لما التطبيق يتفتح، والعميل بيشوف شريط «التحديث جاهز» ويضغط تحديث.
