// نقطة البداية: التحميل، التنقل، الهيدر، قفل الترخيص
import { $, $$, h, esc, toast } from './util.js';
import { load, state, onChange, prefs } from './store.js';
import { ensureLicense, licenseStatus, activate } from './license.js';
import { current, go } from './nav.js';
import { payBoxHTML, bindPayBox } from './paybox.js';
import { checkRevoked } from './revoke.js';
import { logError, bugReportLink } from './diag.js';
import { checkUpdate } from './update.js';
import { APP_VERSION } from './config.js';
import { L } from './labels.js';
import { bindRender, refresh } from './bus.js';
import * as home from './screens/home.js';
import * as sale from './screens/sale.js';
import * as products from './screens/products.js';
import * as people from './screens/people.js';
import * as more from './screens/more.js';
import * as ops from './screens/ops.js';

const SCREENS = {
  home, sale, products, product: products,
  people, customer: people, supplier: people,
  more, settings: more, setup: more, license: more, backup: more, install: more,
  purchases: ops, expenses: ops, invoices: ops, invoice: ops,
};
const TABS = {
  home: 'home', sale: 'sale', products: 'products', product: 'products',
  people: 'people', customer: 'people', supplier: 'people',
  more: 'more', settings: 'more', purchases: 'more', expenses: 'more', invoices: 'more', license: 'more', backup: 'more', install: 'more', setup: '',
};

let deferredInstall = null;

function setTrialChip() {
  const chip = $('#trial-chip');
  const txt = $('#trial-chip-text');
  const st = licenseStatus();
  if (!chip) return;
  if (st.mode === 'active') {
    chip.hidden = false; chip.classList.remove('warn');
    txt.textContent = st.daysLeft > 30 ? 'مفعّل' : `مفعّل · ${st.daysLeft} يوم`;
    chip.querySelector('svg').innerHTML = '<path d="M20 6 9 17l-5-5"/>';
  } else if (st.mode === 'trial') {
    chip.hidden = false;
    chip.classList.toggle('warn', st.daysLeft <= 2);
    txt.textContent = `تجربة · ${st.daysLeft} يوم`;
    chip.querySelector('svg').innerHTML = '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.6V12l3 1.8"/>';
  } else {
    chip.hidden = true;
  }
  chip.onclick = () => go('/license');
}

function renderHeader() {
  const s = state().shop;
  $('#tb-name').textContent = s.name || 'حساباتك';
  const presetLbl = s.preset === 'clothes' ? 'محل ملابس' : 'مطعم';
  $('#tb-sub').textContent = s.name
    ? `${presetLbl} · ${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}`
    : 'برنامج الحسابات';
  setTrialChip();
}

function setTabLabels() {
  const el = document.querySelector('#tabbar [data-nav="products"] span');
  if (el) el.textContent = L().productsTab;
}

function setTab(name) {
  const active = TABS[name] || '';
  $$('#tabbar .tab').forEach((b) => b.classList.toggle('active', b.dataset.nav === active));
}

export function render() {
  const route = current();
  const mod = SCREENS[route.name];
  if (!mod) { go('/home'); return; }
  // نشيل الاستعلام بعد قراءته مرة واحدة (عشان إعادة الرسم متفتحش الشيت تاني)
  if (location.hash.includes('?')) {
    const clean = location.hash.split('?')[0];
    history.replaceState(null, '', location.pathname + location.search + clean);
  }
  renderHeader();
  setTabLabels();
  setTab(route.name);
  const view = $('#view');
  view.innerHTML = '';
  try {
    mod.render(view, route);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="empty">حصل خطأ في العرض<br><span class="small">${esc(e.message)}</span>
      <div style="margin-top:12px"><button class="btn btn-soft btn-sm" id="err-bug">بلغ عن مشكلة</button></div></div>`;
    const eb = view.querySelector('#err-bug');
    if (eb) eb.onclick = () => { const u = bugReportLink(); if (u) window.open(u, '_blank', 'noopener'); };
  }
  window.scrollTo(0, 0);
}

/* ---------------- قفل الترخيص ---------------- */
let revoked = false;

export function maybeLock() {
  const existing = $('#lock');
  if (revoked) { if (!existing) renderLock('revoked'); return; }
  const st = licenseStatus();
  if (st.mode !== 'expired') {
    if (existing) existing.remove();
    document.body.classList.remove('locked');
    return;
  }
  if (!existing) renderLock('expired');
}

function renderLock(kind) {
  const dev = state().license.deviceId;
  const inner = kind === 'revoked'
    ? `<img class="lock-mark" src="icons/icon-192.png" alt="" width="74" height="74">
      <h2>النسخة دي ملغية</h2>
      <p>كود التنشيط بتاع النسخة دي اتلغى. لو ده حصل بالغلط، ابعت كود الجهاز للمطوّر وهيتم رجوعه.</p>
      <div class="devbox">
        <div class="small muted">كود الجهاز</div>
        <div class="code" id="lk-dev">${esc(dev)}</div>
        <button class="btn btn-soft btn-sm" id="lk-copy" style="margin-top:8px">نسخ الكود</button>
      </div>
      <button class="btn btn-primary btn-block" id="lk-retry">إعادة المحاولة</button>
      <p class="small" style="margin-top:14px">بياناتك محفوظة على جهازك ومش هتتأثر.</p>`
    : `<img class="lock-mark" src="icons/icon-192.png" alt="" width="74" height="74">
      <h2>انتهت فترة التجربة</h2>
      <p>التجربة المجانية 7 أيام خلصت. حوّل قيمة الاشتراك على إنستاباي، وابعت صورة التحويل مع كود الجهاز، وهيوصلك كود التنشيط.</p>
      <div class="devbox">
        <div class="small muted">كود الجهاز</div>
        <div class="code" id="lk-dev">${esc(dev)}</div>
        <button class="btn btn-soft btn-sm" id="lk-copy" style="margin-top:8px">نسخ الكود</button>
      </div>
      ${payBoxHTML()}
      <div class="field" style="text-align:right;margin-top:16px">
        <label>كود التنشيط</label>
        <input class="input" id="lk-code" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" autocomplete="off" style="text-align:center;letter-spacing:1px;font-weight:700">
      </div>
      <button class="btn btn-primary btn-block" id="lk-go">تنشيط النسخة</button>
      <p class="small" style="margin-top:14px">بياناتك محفوظة على جهازك ومش هتتأثر.</p>`;

  const el = h(`<div class="lock" id="lock"><div class="lock-inner">${inner}</div></div>`);
  document.body.appendChild(el);
  document.body.classList.add('locked');
  el.querySelector('#lk-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(state().license.deviceId); toast('تم نسخ كود الجهاز', 'ok'); }
    catch { toast('كود الجهاز: ' + state().license.deviceId); }
  };
  if (kind === 'revoked') {
    el.querySelector('#lk-retry').onclick = async () => {
      const r = await checkRevoked({ force: true });
      if (!r.revoked) { revoked = false; el.remove(); document.body.classList.remove('locked'); renderHeader(); render(); toast('النسخة شغالة', 'ok'); }
      else toast('النسخة لسه ملغية', 'err');
    };
    return;
  }
  bindPayBox(el);
  el.querySelector('#lk-go').onclick = async () => {
    const res = await activate(el.querySelector('#lk-code').value);
    if (!res.ok) { toast(res.error || 'كود غير صحيح', 'err'); return; }
    toast('تم التنشيط. أهلاً بيك', 'ok');
    el.remove(); document.body.classList.remove('locked');
    renderHeader(); render();
  };
}

/* ---------------- شريط التحديث ---------------- */
function showBar({ id, text, action, onAction }) {
  if (document.getElementById(id)) return;
  const el = h(`<div class="updatebar" id="${id}">
    <div class="ub-txt">${text}</div>
    <button class="btn btn-primary btn-sm">${action}</button>
    <button class="ub-x" aria-label="إغلاق">✕</button>
  </div>`);
  document.body.appendChild(el);
  el.querySelector('.btn').onclick = () => { onAction(); };
  el.querySelector('.ub-x').onclick = () => el.remove();
}

function wireUpdates() {
  checkUpdate().then((u) => {
    if (!u) return;
    showBar({
      id: 'bar-update',
      text: `في نسخة جديدة ${esc(u.version)}`,
      action: u.apkUrl ? 'تحميل' : 'شوف الجديد',
      onAction: () => {
        if (u.apkUrl) window.open(u.apkUrl, '_blank', 'noopener');
        else { go('/more'); }
      },
    });
  });
}

/* ---------------- تثبيت التطبيق ---------------- */
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
export function installApp() {
  if (deferredInstall) {
    deferredInstall.prompt();
    deferredInstall.userChoice.then(() => { deferredInstall = null; });
    return true;
  }
  return false;
}
export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

/* ---------------- إقلاع ---------------- */
function boot() {
  load();
  ensureLicense();
  const b = $('#boot'); if (b) b.remove();
  $('#app').hidden = false;
  bindRender(render);
  renderHeader();
  window.addEventListener('hashchange', render);
  $$('#tabbar .tab').forEach((b) => { b.onclick = () => go('/' + b.dataset.nav); });
  $('#tb-settings').onclick = () => go('/settings');
  onChange(renderHeader);
  const route = current();
  if (!state().shop.name && !prefs().onboarded) go('/setup');
  else render();
  maybeLock();
  checkRevoked().then((r) => { if (r.revoked) { revoked = true; maybeLock(); } });
  wireUpdates();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

window.addEventListener('error', (e) => logError(e.message || 'خطأ غير معروف'));
window.addEventListener('unhandledrejection', (e) => logError((e.reason && e.reason.message) || String(e.reason || 'خطأ')));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) {
          showBar({ id: 'bar-reload', text: 'التحديث جاهز', action: 'تحديث', onAction: () => location.reload() });
        }
      });
      reg.update().catch(() => {});
      let last = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - last > 3600000) {
          last = Date.now();
          reg.update().catch(() => {});
        }
      });
    } catch (e) { console.warn('SW', e); }
  });
}
