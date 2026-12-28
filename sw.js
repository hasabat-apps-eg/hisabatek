const V = 'hisabatek-v1.16.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './css/print.css',
  './js/app.js', './js/util.js', './js/store.js', './js/license.js', './js/print.js', './js/nav.js', './js/bus.js', './js/config.js', './js/paybox.js', './js/revoke.js', './js/contact.js', './js/diag.js', './js/update.js', './js/labels.js', './js/applock.js', './js/backup.js', './js/cashier.js', './js/analytics.js', './js/cloud.js', './js/backend-config.js', './vendor/supabase.js',
  './js/screens/home.js', './js/screens/sale.js', './js/screens/products.js',
  './js/screens/people.js', './js/screens/more.js', './js/screens/ops.js', './js/screens/invoice.js', './js/screens/orders.js', './js/screens/account.js', './js/screens/kitchen.js', './js/screens/menuonline.js', './js/live.js', './js/whatsnew.js',
  './menu.html', './js/menu-public.js', './vendor/qrcode.js',
  './fonts/alexandria-arabic.woff2', './fonts/alexandria-latin.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/favicon.svg',
  './icons/favicon-32.png', './icons/apple-touch-icon.png', './icons/logo-lockup.png'
];

self.addEventListener('install', (e) => {
  // بنجيب الملفات من الشبكة مباشرة (cache:'reload') عشان كاش المتصفح
  // ما يخدمناش نسخة قديمة وقت التثبيت
  const reqs = ASSETS.map((u) => new Request(new URL(u, self.registration.scope).href, { cache: 'reload' }));
  e.waitUntil(caches.open(V).then((c) => c.addAll(reqs)).then(() => self.skipWaiting()));
});
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // بنخزّن قشرة التطبيق بس (index.html) في مفتاح أوفلاين واحد،
    // وأي صفحة تانية بتتخزن بمفتاحها هي — عشان مفيش صفحة تبوّظ نسخة الأوفلاين
    const shell = /\/$|\/index\.html$/.test(url.pathname);
    const menuPage = /\/menu\.html$/.test(url.pathname);
    e.respondWith(fetch(req).then((r) => {
      if (shell && r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put('./index.html', cp)); }
      return r;
    }).catch(() => {
      // مفيش نت أو الصفحة مش موجودة: نرجّع قشرة التطبيق المحفوظة دايماً
      // (التطبيق كله على نفس الصفحة بـ hash) — عشان المستخدم ما يطلعش على صفحة فاضية
      if (menuPage) return caches.match(req).then((hit) => hit || caches.match('./index.html') || Response.error());
      return caches.match('./index.html').then((hit) => hit || caches.match(req) || Response.error());
    }));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req, { cache: 'reload' }).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(req, cp)); }
    return r;
  }).catch(() => hit)));
});
