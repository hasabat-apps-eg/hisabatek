// نقطة البداية: التحميل، التنقل، الهيدر، قفل الترخيص
import { $, $$, h, esc, toast, sheet } from './util.js';
import { load, state, onChange, prefs } from './store.js';
import { ensureLicense, licenseStatus, activate } from './license.js';
import { current, go } from './nav.js';
import { payBoxHTML, bindPayBox } from './paybox.js';
import { checkRevoked } from './revoke.js';
import { logError, bugReportLink } from './diag.js';
import { checkUpdate } from './update.js';
import { APP_VERSION } from './config.js';
import { L } from './labels.js';
import { hasPin, isUnlocked, verifyPin, unlock, lockNow, clearPin } from './applock.js';
import { cashierOn, applyCashierClass } from './cashier.js';
import { replaceState } from './store.js';
import { exportBackup, readBackupFile, autoBackup } from './backup.js';
import { bindRender, refresh } from './bus.js';
import * as home from './screens/home.js';
import * as sale from './screens/sale.js';
import * as products from './screens/products.js';
import * as people from './screens/people.js';
import * as more from './screens/more.js';
import * as ops from './screens/ops.js';
import * as orders from './screens/orders.js';
import * as kitchen from './screens/kitchen.js';
import * as account from './screens/account.js';
import * as menuonline from './screens/menuonline.js';
import { showGate } from './screens/account.js';
import { initCloud, markLocalChange, isSignedIn, isConfigured, syncNow, onAuth, isRecovering } from './cloud.js';
import { initLive, onArrival } from './live.js';
import { showWhatsNew, markNewSeen } from './whatsnew.js';

// شاشة اتفتحت = علامة «جديد» بتتشال (الميكانيزم في whatsnew.js)
const ROUTE_FLAGS = {
  'menu-online': 'more.menu-online',
  kitchen: 'more.kitchen',
  admin: 'admin.delete',
};

const SCREENS = {
  home, sale, products, product: products,
  people, customer: people, supplier: people,
  more, settings: more, setup: more, license: more, backup: more, install: more, close: more,
  purchases: ops, expenses: ops, invoices: ops, invoice: ops,
  orders, order: orders,
  kitchen,
  'menu-online': menuonline,
  account, admin: account,
};
const TABS = {
  home: 'home', sale: 'sale', products: 'products', product: 'products',
  people: 'people', customer: 'people', supplier: 'people',
  more: 'more', settings: 'more', purchases: 'more', expenses: 'more', invoices: 'more', license: 'more', backup: 'more', install: 'more', setup: '', orders: 'more', order: 'more', close: 'more', kitchen: 'more',
  account: 'more', admin: 'more',
};

let deferredInstall = null;

function setTrialChip() {
  const chip = $('#trial-chip');
  const txt = $('#trial-chip-text');
  const st = licenseStatus();
  if (!chip) return;
  // حساب المالك: مفيش شريط تجربة ولا عدّاد خالص — الـ CSS بيعرض الشريط بـ display:flex، فبنستخدم .hidden
  chip.classList.toggle('hidden', st.mode === 'owner');
  if (st.mode === 'owner') { chip.hidden = true; return; }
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
  if (cashierOn()) { $('#tb-sub').textContent = 'وضع الكاشير'; setTrialChip(); return; }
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
  const flag = ROUTE_FLAGS[route.name];
  if (flag) markNewSeen([flag]);
  renderHeader();
  applyCashierClass();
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

      <div class="card pad" style="text-align:right;margin-top:14px">
        <div class="li-title">بياناتك لسه على الجهاز</div>
        <div class="small muted" style="line-height:1.7;margin-top:4px">التجربة خلصت بس مفيش حاجة اتأثرت: كل الأصناف والفواتير والعملاء موجودين. تقدر تصدّر نسخة احتياطية أو تشوف فواتيرك في أي وقت من غير تنشيط.</div>
        <div class="row" style="gap:8px;margin-top:10px">
          <button class="btn btn-soft btn-sm grow" id="lk-export">تصدير نسخة احتياطية</button>
          <button class="btn btn-ghost btn-sm grow" id="lk-restore">استعادة نسخة</button>
        </div>
        <button class="btn btn-ghost btn-block btn-sm" id="lk-invoices" style="margin-top:8px">عرض فواتيري (قراءة فقط)</button>
        <input type="file" id="lk-file" accept=".json,application/json" class="hidden">
      </div>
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

      <div class="card pad" style="text-align:right;margin-top:14px">
        <div class="li-title">بياناتك لسه على الجهاز</div>
        <div class="small muted" style="line-height:1.7;margin-top:4px">التجربة خلصت بس مفيش حاجة اتأثرت: كل الأصناف والفواتير والعملاء موجودين. تقدر تصدّر نسخة احتياطية أو تشوف فواتيرك في أي وقت من غير تنشيط.</div>
        <div class="row" style="gap:8px;margin-top:10px">
          <button class="btn btn-soft btn-sm grow" id="lk-export">تصدير نسخة احتياطية</button>
          <button class="btn btn-ghost btn-sm grow" id="lk-restore">استعادة نسخة</button>
        </div>
        <button class="btn btn-ghost btn-block btn-sm" id="lk-invoices" style="margin-top:8px">عرض فواتيري (قراءة فقط)</button>
        <input type="file" id="lk-file" accept=".json,application/json" class="hidden">
      </div>
      <p class="small" style="margin-top:14px">بياناتك محفوظة على جهازك ومش هتتأثر.</p>`;

  const el = h(`<div class="lock" id="lock"><div class="lock-inner">${inner}</div></div>`);
  document.body.appendChild(el);
  document.body.classList.add('locked');
  el.querySelector('#lk-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(state().license.deviceId); toast('تم نسخ كود الجهاز', 'ok'); }
    catch { toast('كود الجهاز: ' + state().license.deviceId); }
  };
  if (kind === 'revoked') {
    bindDataEscape(el);
    el.querySelector('#lk-retry').onclick = async () => {
      const r = await checkRevoked({ force: true });
      if (!r.revoked) { revoked = false; el.remove(); document.body.classList.remove('locked'); renderHeader(); render(); toast('النسخة شغالة', 'ok'); }
      else toast('النسخة لسه ملغية', 'err');
    };
    return;
  }
  bindPayBox(el);
  bindDataEscape(el);
  el.querySelector('#lk-go').onclick = async () => {
    const res = await activate(el.querySelector('#lk-code').value);
    if (!res.ok) { toast(res.error || 'كود غير صحيح', 'err'); return; }
    toast('تم التنشيط. أهلاً بيك', 'ok');
    el.remove(); document.body.classList.remove('locked');
    renderHeader(); render();
  };
}

/* ---------------- شريط التحديث ----------------
   قاعدة أساسية: التحديث بيحصل جوه التطبيق نفسه (إعادة تحميل
   على نفس المسار). مفيش أي لينك خارجي في مسار التحديث — لا
   في الشريط ولا في الشيت — عشان الموبايل ما يطلعش بره التطبيق.
   وبياناتك كلها في localStorage (مع التغييرات اللي لسه ما اترفعتش)،
   فإعادة التحميل مش بتضيّع حاجة. */
function showBar({ id, text, action, onAction }) {
  if (document.getElementById(id)) return;
  const el = h(`<div class="updatebar" id="${id}">
    <div class="ub-txt">${text}</div>
    ${action ? `<button class="btn btn-primary btn-sm">${action}</button>` : ''}
    ${action ? '<button class="ub-x" aria-label="إغلاق">✕</button>' : ''}
  </div>`);
  document.body.appendChild(el);
  // الشريط ثابت تحت، فلازم نسيب مساحة تحته في الشاشة
  // وإلا يغطّي أزرار آخر الصفحة (زي «مسح كل البيانات») ويبلع الضغطات
  document.body.classList.add('has-bar');
  const drop = () => { el.remove(); if (!document.querySelector('.updatebar')) document.body.classList.remove('has-bar'); };
  const b = el.querySelector('.btn');
  if (b) b.onclick = () => { onAction(); };
  const x = el.querySelector('.ub-x');
  if (x) x.onclick = () => drop();
}

const UPD_KEY = 'hisabatek.upd.v1';
let updating = false;

function updSeen() { try { return JSON.parse(sessionStorage.getItem(UPD_KEY) || '{}') || {}; } catch (e) { return {}; } }
function updMark(v) { try { sessionStorage.setItem(UPD_KEY, JSON.stringify(v)); } catch (e) {} }

// نرفّع أي تغييرات لسه ما وصلتش للسيرفر قبل إعادة التحميل (ولو النت مقطوع بنكمل عادي)
async function flushBeforeUpdate() {
  try {
    if (!isConfigured() || !isSignedIn()) return;
    await Promise.race([syncNow({ quiet: true }), new Promise((r) => setTimeout(r, 2500))]);
  } catch (e) { /* التغييرات محفوظة على الجهاز وهتترفع بعد التحديث */ }
}

// إعادة تحميل على نفس المسار بس — من غير أي URL خارجي
export async function applyUpdate(text) {
  if (updating) return;
  updating = true;
  const message = text || 'بيتم تحديث التطبيق… بياناتك وحسابك وكل اللي سجلته في أمان';
  const existingBar = document.getElementById('bar-update');
  if (existingBar) {
    const label = existingBar.querySelector('.ub-txt');
    if (label) label.textContent = message;
    existingBar.querySelectorAll('button').forEach((button) => button.remove());
  } else {
    showBar({ id: 'bar-update', text: message });
  }
  await flushBeforeUpdate();
  setTimeout(() => { location.reload(); }, 600);
}

// لو فيه شيت مفتوح (يعني المستخدم في نص شغل) بنستنه، وبنسيبه هو يضغط
function autoUpdate(text) {
  const busy = document.body.classList.contains('locked') || document.querySelector('.sheet.on');
  if (busy) {
    showBar({ id: 'bar-update', text: 'في تحديث جديد — بياناتك وحسابك وكل اللي سجلته في أمان. اضغط «تحديث» لما تخلص اللي في إيدك.', action: 'تحديث', onAction: () => applyUpdate() });
    return;
  }
  applyUpdate(text);
}

function wireUpdates() {
  checkUpdate().then((u) => {
    if (!u) return;
    const seen = updSeen();
    const again = seen.version === u.version;
    showBar({
      id: 'bar-update',
      text: `في تحديث جديد (${esc(u.version)}) — بياناتك وحسابك وكل اللي سجلته في أمان، والتطبيق هيتحدّث لوحده.`,
      action: 'تحديث',
      onAction: () => applyUpdate(),
    });
    if (again) {
      // لسه شايف نسخة أقدم بعد محاولة تحديث (مثلاً الكاش اتخزن وقت النشر):
      // نمسح كاش الملفات الثابتة ونعيد التحميل مرة واحدة. البيانات نفسها
      // في localStorage، فمفيش أي حاجة بتتأثر.
      if (!seen.hard) {
        updMark({ version: u.version, hard: true });
        setTimeout(async () => {
          try { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } catch (e) {}
          applyUpdate('بنكمّل التحديث… بياناتك وحسابك وكل اللي سجلته في أمان');
        }, 900);
      }
      return;                    // مفيش لوب: مرة واحدة بس في الجلسة
    }
    updMark({ version: u.version });
    // نطلب من الـ service worker يجيب النسخة الجديدة، وبعدها نعيد التحميل مرة واحدة
    if (navigator.serviceWorker) {
      navigator.serviceWorker.getRegistration().then((r) => { if (r) r.update().catch(() => {}); }).catch(() => {});
    }
    setTimeout(() => { if (!updating) autoUpdate('بيتم تحديث التطبيق… بياناتك وحسابك في أمان'); }, 1800);
  });
}

/* ---------------- مخارج البيانات وقت القفل ---------------- */
function bindDataEscape(el) {
  const exp = el.querySelector('#lk-export');
  const res = el.querySelector('#lk-restore');
  const inv = el.querySelector('#lk-invoices');
  const file = el.querySelector('#lk-file');
  if (exp) exp.onclick = async () => {
    const r = await exportBackup(true);
    toast(r.shared ? 'تم مشاركة النسخة' : 'تم تصدير النسخة', 'ok');
  };
  if (res) res.onclick = () => file.click();
  if (file) file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    const r = await readBackupFile(f);
    if (!r.ok) { toast(r.error, 'err'); return; }
    replaceState(r.data);
    toast('تم استرجاع النسخة', 'ok');
    maybeLock(); renderHeader(); render();
  };
  if (inv) inv.onclick = () => showReadonlyInvoices();
}

function showReadonlyInvoices() {
  const sales = [...state().sales].sort((a, b) => new Date(b.at) - new Date(a.at));
  const total = sales.reduce((t, s) => t + Number(s.total || 0), 0);
  const el = h(`<div class="lock" id="ro-invoices" style="z-index:80;background:var(--paper)">
    <div style="max-width:560px;margin:0 auto">
      <div class="page-head"><div><h1>فواتيري</h1><div class="sub">${sales.length} فاتورة · إجمالي ${total.toFixed(2)} ج.م · قراءة فقط</div></div></div>
      ${sales.length ? `<div class="card list">${sales.slice(0, 300).map((s) => `<div class="list-item">
        <div class="avatar gray">#${s.no}</div>
        <div class="grow"><div class="li-title">${esc(s.customerName || (s.method === 'credit' ? 'عميل آجل' : 'عميل نقدي'))}</div>
          <div class="li-sub">${new Date(s.at).toLocaleDateString('ar-EG')} · ${s.items ? s.items.length : 0} صنف</div></div>
        <div class="li-end"><div class="amount">${Number(s.total || 0).toFixed(2)}</div></div>
      </div>`).join('')}</div>` : '<div class="card empty">مفيش فواتير</div>'}
      <button class="btn btn-primary btn-block" id="ro-close" style="margin:16px 0">رجوع</button>
    </div>
  </div>`);
  document.body.appendChild(el);
  el.querySelector('#ro-close').onclick = () => el.remove();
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

/* ---------------- قفل التطبيق ---------------- */
let hiddenAt = 0;

function showAppLock(onDone) {
  if (document.getElementById('applock')) return;
  const el = h(`<div class="lock" id="applock">
    <div class="lock-inner">
      <img class="lock-mark" src="icons/icon-192.png" alt="" width="74" height="74">
      <h2>حساباتك مقفول</h2>
      <p>اكتب كلمة السر اللي حطتها للمحل.</p>
      <div class="field" style="text-align:right;margin-top:14px">
        <input class="input" id="al-pin" type="password" inputmode="numeric" autocomplete="off" placeholder="كلمة السر" style="text-align:center;letter-spacing:3px;font-weight:700">
      </div>
      <button class="btn btn-primary btn-block" id="al-go">دخول</button>
      <div class="small muted" id="al-err" style="margin-top:10px"></div>
      <button class="btn btn-ghost btn-block btn-sm" id="al-forgot" style="margin-top:14px">نسيت كلمة السر؟</button>
    </div>
  </div>`);
  document.body.appendChild(el);
  document.body.classList.add('locked');
  const inp = el.querySelector('#al-pin');
  const err = el.querySelector('#al-err');
  let tries = 0, blockedUntil = 0;
  const submit = async () => {
    if (Date.now() < blockedUntil) { err.textContent = 'استنى شوية وحاول تاني'; return; }
    if (await verifyPin(inp.value)) {
      unlock();
      el.remove(); document.body.classList.remove('locked');
      if (onDone) onDone();
      return;
    }
    tries++;
    inp.value = '';
    err.textContent = 'كلمة السر غلط';
    if (tries >= 5) { blockedUntil = Date.now() + 30000; tries = 0; err.textContent = 'محاولات كتير. استنى ٣٠ ثانية'; }
  };
  el.querySelector('#al-go').onclick = submit;
  inp.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  el.querySelector('#al-forgot').onclick = () => forgotSheet(el, onDone);
  setTimeout(() => inp.focus(), 150);
}

function forgotSheet(lockEl, onDone) {
  const sh = sheet({
    title: 'نسيت كلمة السر',
    body: `<p class="small" style="line-height:1.8">كلمة السر متخزنة مشفّرة على الجهاز، فمفيش طريقة نعرضها. الحل: استعادة آخر نسخة احتياطية من ملف — الاستعادة بتشيل القفل وترجّع بياناتك.</p>
      <p class="small muted" style="line-height:1.8;margin-top:8px">مفيش نسخة احتياطية؟ كلّم خدمة العملاء وهنساعدك.</p>
      <input type="file" id="al-file" accept=".json,application/json" class="hidden">`,
    foot: `<div class="stack"><button class="btn btn-primary btn-block" id="al-pick">استعادة نسخة احتياطية</button><button class="btn btn-ghost btn-block" data-x>إلغاء</button></div>`,
    onMount(el, close) {
      el.querySelector('[data-x]').onclick = close;
      const f = el.querySelector('#al-file');
      el.querySelector('#al-pick').onclick = () => f.click();
      f.onchange = () => {
        const file = f.files[0]; if (!file) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const obj = JSON.parse(rd.result);
            const data = obj && obj.data ? obj.data : obj;
            if (!data || !Array.isArray(data.products)) throw new Error('bad file');
            replaceState(data);
            clearPin();
            close();
            if (lockEl) lockEl.remove();
            document.body.classList.remove('locked');
            unlock();
            toast('تم استرجاع النسخة وفتح التطبيق', 'ok');
            if (onDone) onDone(); else location.reload();
          } catch (e) { toast('الملف مش نسخة احتياطية صحيحة', 'err'); }
        };
        rd.readAsText(file);
      };
    },
  });
  return sh;
}

/* ---------------- إقلاع ---------------- */
function boot() {
  load();
  initLive();
  ensureLicense();
  // الحساب والمزامنة: بيبدأ قبل أي حاجة، وبوابته بتقف قبل التطبيق لو مش داخل
  initCloud();
  onChange(markLocalChange);
  const b = $('#boot'); if (b) b.remove();
  // فاتح من لينك «نسيت كلمة السر»؟ نعرض شاشة كلمة سر جديدة الأول
  if (isConfigured() && isRecovering()) {
    account.showRecovery(() => startApp());
    return;
  }
  // لو إعدادات Firebase فاضية (نسخة قديمة أو نشر ناقص) التطبيق بيكمل عادي من غير بوابة
  if (!isSignedIn() && isConfigured()) {
    showGate(() => startApp());
    return;
  }
  startApp();
  // الجلسة انتهت بعد ما التطبيق فتح (توكن قديم مثلًا): نرجّعه لشاشة الدخول
  // بدل ما يفضل شغال من غير حساب ومن غير ما يعرف
  onAuth((s) => {
    if (s || !isConfigured()) return;
    if (document.getElementById('authgate') || document.getElementById('recovery')) return;
    showGate(() => startApp());
  });
}

/* ---------------- إعادة الرسم بعد المزامنة ----------------
   لما توصل بيانات من جهاز تاني، الشاشة المفتوحة لازم تتحدّث —
   بس من غير ما نمسح اللي المستخدم بيكتبه ولا نرجّعه لأول الصفحة. */
let pendingRepaint = false;

function busyTyping() {
  const ae = document.activeElement;
  const isField = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  if (isField(ae)) return true;
  // أي خانة في الشاشة فيها نص لسه ما اتحفظش (مش مجرد فوكس)
  const fields = document.querySelectorAll('#view input, #view textarea');
  for (const el of fields) {
    const t = (el.type || '').toLowerCase();
    if (t === 'checkbox' || t === 'radio' || t === 'file' || t === 'button') continue;
    if (el.value && String(el.value).length) return true;
  }
  return false;
}

export function repaintSafe() {
  if (document.getElementById('lock') || document.getElementById('applock')) { pendingRepaint = true; return; }
  if (busyTyping()) { pendingRepaint = true; return; }
  const y = window.scrollY || 0;
  pendingRepaint = false;
  render();
  requestAnimationFrame(() => { try { window.scrollTo(0, y); } catch (e) {} });
}

// لو كان فيه كتابة وقت وصول البيانات، بنعيد الرسم أول ما يسيب الخانة
document.addEventListener('focusout', () => { if (pendingRepaint) setTimeout(() => repaintSafe(), 250); });
document.addEventListener('visibilitychange', () => { if (pendingRepaint && document.visibilityState === 'visible') repaintSafe(); });

function startApp() {
  $('#app').hidden = false;
  if (hasPin() && !isUnlocked()) showAppLock();
  bindRender(repaintSafe);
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
  // طلب جديد وصل من جهاز تاني: تنبيه مرئي (الصوت في شاشة المطبخ بس، اختياري)
  onArrival((list) => {
    if (!list || !list.length) return;
    if (current().name === 'kitchen') return;   // الكارت نفسه بيبان في الشاشة
    const first = list[0];
    toast(list.length > 1 ? `${list.length} طلبات جديدة وصلت` : `طلب جديد #${first.no}`, 'ok');
  });
  wireUpdates();
  // «ما الجديد» بعد التحديث — مرة واحدة لكل نسخة
  setTimeout(() => { try { showWhatsNew(); } catch (e) { console.warn(e); } }, 1200);
  try { autoBackup(); } catch (e) { console.warn('autobak', e); }
  // إحصاء الفتح: بيتحمّل لوحده وبعد الإقلاع، ولو النت مقطوع أو الملف مش موجود مفيش أي أثر
  setTimeout(() => { import('./analytics.js').then((m) => m.trackOpen()).catch(() => {}); }, 600);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  if (hiddenAt && hasPin() && Date.now() - hiddenAt > 5 * 60000) {
    lockNow();
    if (!document.getElementById('applock')) showAppLock();
  }
  hiddenAt = 0;
});

window.addEventListener('error', (e) => logError(e.message || 'خطأ غير معروف'));
window.addEventListener('unhandledrejection', (e) => logError((e.reason && e.reason.message) || String(e.reason || 'خطأ')));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // أول تثبيت للتطبيق: مفيش إعادة تحميل. تحديث حقيقي: بنحدّث في مكانا
        // (نفس المسار) من غير أي لينك خارجي، والبيانات محفوظة على الجهاز.
        if (!hadController) return;
        autoUpdate('التحديث جاهز — بنعيد تشغيل التطبيق، بياناتك في أمان');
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
