// المزيد: الإعدادات، الترخيص، النسخ الاحتياطي، التهيئة
import { esc, money, n, num, toast, sheet, confirmBox, copyText, download, fmtDate, fmtTime, r2, daysBetween } from '../util.js';
import { state, save, replaceState, freshState, prefs, setPref, cashInHand, receivables, payables, addEmployee, updateEmployee, dayClosePreview, saveDayClose } from '../store.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';
import { licenseStatus, activate, prettyCode, TRIAL_DAYS, ensureLicense } from '../license.js';
import { isStandalone, installApp, applyUpdate } from '../app.js';
import { payBoxHTML, bindPayBox } from '../paybox.js';
import { contactHTML } from '../contact.js';
import { diagRows, bugReportLink, platform } from '../diag.js';
import { APP_VERSION } from '../config.js';
import { checkUpdate } from '../update.js';
import { showWhatsNew, newBadge, isNew, markNewSeen, POINTER_FLAG } from '../whatsnew.js';
import { L, LABELS } from '../labels.js';
import { hasPin, setPin, clearPin, pinSetAt } from '../applock.js';
import { cashierOn, hasCashierCode, setCashierCode, verifyCashierCode, turnOffCashier, turnOnCashier, applyCashierClass } from '../cashier.js';
import { exportBackup, readBackupFile, autoList, restoreAuto, autoBackup } from '../backup.js';
import { getSession, isAdmin, isConfigured, wipeAccount } from '../cloud.js';
import { syncText } from './account.js';

export function render(root, route) {
  if (route.name === 'settings') return settings(root);
  if (route.name === 'license') return license(root);
  if (route.name === 'backup') return backup(root);
  if (route.name === 'setup') return setup(root);
  if (route.name === 'install') return installScreen(root);
  if (route.name === 'close') return dayClose(root);
  return hub(root);
}

const I = {
  inv: '<path d="M6 3h9l4 4v14H6V3Z"/><path d="M9 9h6M9 13h6M9 17h4"/>',
  cart: '<path d="M6 6h15l-1.8 8.5a2 2 0 0 1-2 1.6H9.2a2 2 0 0 1-2-1.6L5.2 4H3"/>',
  up: '<path d="M12 3v18M7 8l5-5 5 5"/>',
  fire: '<path d="M12 3c3.2 3.6 5.2 6.2 5.2 9.2A5.2 5.2 0 0 1 12 17.4a5.2 5.2 0 0 1-5.2-5.2C6.8 9.2 8.8 6.6 12 3Z"/><path d="M12 20.5v.5"/>',
  user: '<circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c0-3.4 3-5.6 7.5-5.6s7.5 2.2 7.5 5.6"/>',
  truck: '<path d="M3 7h11v9H3V7Z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l1.7-1.3-1.9-3.3-2 .8a7.7 7.7 0 0 0-2.6-1.5L14.3 3H9.7l-.3 2.2a7.7 7.7 0 0 0-2.6 1.5l-2-.8-1.9 3.3 1.7 1.3a7.6 7.6 0 0 0 0 3l-1.7 1.3 1.9 3.3 2-.8a7.7 7.7 0 0 0 2.6 1.5l.3 2.2h4.6l.3-2.2a7.7 7.7 0 0 0 2.6-1.5l2 .8 1.9-3.3-1.7-1.3Z"/>',
  cloud: '<path d="M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 17.5 18H7Z"/><path d="M12 12v5M9.5 14.5 12 12l2.5 2.5"/>',
  key: '<circle cx="8" cy="12" r="3.5"/><path d="M11.5 12H21M18 12v3M15 12v2.5"/>',
  down: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  shop: '<path d="M4 9h16v11H4V9Z"/><path d="M4 9l2-5h12l2 5"/><path d="M9 20v-6h6v6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.5"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/>',
};

function row(icon, title, sub, action, attr = '', flag = '') {
  const fresh = !!(flag && isNew(flag));
  const point = fresh && flag === POINTER_FLAG;
  return `<div class="list-item${fresh ? ' is-new' : ''}" ${attr}>
    <div class="avatar gray" style="background:var(--paper2)"><svg viewBox="0 0 24 24" style="width:19px;height:19px">${icon}</svg></div>
    <div class="grow"><div class="li-title">${title}${fresh ? newBadge(flag) : ''}</div>${sub ? `<div class="li-sub">${sub}</div>` : ''}</div>
    <div class="li-end muted">${point ? '<span class="new-arrow" aria-hidden="true">←</span>' : '›'}</div>
  </div>`;
}

function hub(root) {
  const s = state().shop;
  const st = licenseStatus();
  const ses = getSession();
  const lic = st.mode === 'owner' ? 'مفعّل — حساب المالك' : st.mode === 'active' ? (st.daysLeft > 7000 ? 'مفعّل — مدى الحياة' : `مفعّل حتى ${fmtDate(st.until)}`) : st.mode === 'trial' ? `تجربة مجانية · باقي ${st.daysLeft} يوم` : 'التجربة انتهت';
  root.innerHTML = `
    <div class="page-head"><div><h1>المزيد</h1><div class="sub">${L().business}</div></div></div>

    <div id="upd-card"></div>

    <div class="card pad row" style="gap:12px">
      <div class="avatar" style="width:48px;height:48px;border-radius:15px;background:linear-gradient(160deg,#1E4373,#0F2544);color:#fff">
        ${s.logo ? `<img src="${s.logo}" style="width:100%;height:100%;object-fit:cover;border-radius:15px">` : esc((s.name || 'ح').slice(0, 1))}
      </div>
      <div class="grow"><div class="li-title" style="font-size:16px">${esc(s.name || 'محلي')}</div>
        <div class="li-sub">${s.phone ? esc(s.phone) : 'ضيف رقم التليفون للفاتورة'}</div></div>
      <button class="btn btn-sm btn-soft" data-go="/settings">تعديل</button>
    </div>

    <div class="section-title"><span>العمليات</span></div>
    <div class="card list">
      ${row(I.inv, 'الفواتير', 'كل فواتير البيع والطباعة', '', 'data-go="/invoices"')}
      ${row(I.cart, 'المشتريات', 'شراء بضاعة وتحديث التكلفة', '', 'data-go="/purchases"')}
      ${row(I.up, 'المصاريف', 'إيجار، كهرباء، مرتبات', '', 'data-go="/expenses"')}
      ${row(I.inv, 'تقفيل اليوم', 'المتوقع في الدرج مقابل اللي عدّيته', '', 'data-go="/close"')}
      ${state().shop.preset === 'clothes' ? '' : row(I.fire, 'طلبات المطبخ', 'شاشة جهاز المطبخ — الطلبات بتيجي لوحدها وتتطبع', '', 'data-go="/kitchen"', 'more.kitchen')}
      ${state().shop.preset === 'clothes' ? '' : row(I.qr, 'المنيو الأونلاين', 'كود QR على الطاولة — الزبون يطلب من موبايله', '', 'data-go="/menu-online"', 'more.menu-online')}
      ${row(I.truck, 'الأوردرات والشحن', 'طلبات العملاء والمندوبين', '', 'data-go="/orders"')}
    </div>

    <div class="section-title"><span>الأطراف</span></div>
    <div class="card list">
      ${row(I.user, 'العملاء', 'مستحق ليّ ' + money(receivables()), '', 'data-go="/people"')}
      ${row(I.truck, 'الموردين', 'مستحق عليّ ' + money(payables()), '', 'data-go="/people"')}
    </div>

    <div class="section-title"><span>النظام</span></div>
    <div class="card list">
      ${isConfigured() ? row(I.user, 'الحساب والمزامنة', ses ? `${esc(ses.email)} · ${esc(syncText())}` : 'سجّل دخولك عشان بياناتك تتحفظ في حسابك', '', 'data-go="/account"') : ''}
      ${isAdmin() ? row(I.cloud, 'إدارة الحسابات', 'كل المشتركين وحالتهم', '', 'data-go="/admin"') : ''}
      ${row(I.gear, 'الإعدادات', 'بيانات المحل، الشعار، نوع النشاط', '', 'data-go="/settings"')}
      ${row(I.cloud, 'النسخ الاحتياطي', 'تصدير واستعادة ملف البيانات', '', 'data-go="/backup"')}
      ${row(I.key, 'الترخيص والتنشيط', lic, '', 'data-go="/license"')}
      <div class="list-item" id="install">
        <div class="avatar gray" style="background:var(--paper2)"><svg viewBox="0 0 24 24" style="width:19px;height:19px">${I.down}</svg></div>
        <div class="grow"><div class="li-title">تثبيت التطبيق على الموبايل</div>
          <div class="li-sub">${isStandalone() ? 'التطبيق متثبت بالفعل' : 'أندرويد: من قائمة المتصفح · آيفون: مشاركة ← إضافة للشاشة الرئيسية'}</div></div>
        <div class="li-end muted">›</div>
      </div>
      ${row(I.down, 'التحديثات', 'النسخة ' + APP_VERSION + ' · شوف الجديد', '', 'data-updates')}
      ${row(I.info, 'ما الجديد', 'اللي اتغيّر في النسخة ' + APP_VERSION, '', 'data-whatsnew')}
      ${row(I.info, 'بلغ عن مشكلة', 'ابعتلنا التفاصيل على واتساب', '', 'data-bug')}
      ${row(I.info, 'عن حساباتك', 'الإصدار ' + APP_VERSION + ' · يعمل بدون إنترنت', '', 'data-about')}
    </div>
    ${contactHTML({ sub: 'للدعم والاستفسار', compact: true })}
    <div style="height:20px"></div>
  `;
  root.querySelectorAll('[data-go]').forEach((el) => el.onclick = () => go(el.dataset.go));
  const upd = root.querySelector('[data-updates]'); if (upd) upd.onclick = () => updatesSheet();
  const wn = root.querySelector('[data-whatsnew]'); if (wn) wn.onclick = () => showWhatsNew(true, { clearOnClose: true });
  const card = root.querySelector('#upd-card');
  if (card) {
    // جهاز على نسخة قديمة: كارت التحديث هو اللي بيوصّله للحاجات الجديدة
    checkUpdate().then((u) => {
      if (!u || !card.isConnected) return;
      card.innerHTML = `<div class="card pad upd-card">
        <div class="row" style="gap:10px;align-items:flex-start">
          <div class="avatar gold" style="background:var(--goldsoft);color:#7A5518"><svg viewBox="0 0 24 24" style="width:19px;height:19px">${I.down}</svg></div>
          <div class="grow">
            <div class="li-title">في تحديث جديد (${esc(u.version)})</div>
            <div class="li-sub">فيه «المنيو الأونلاين» — كود QR على الطاولة والزبون يطلب من موبايله.</div>
          </div>
        </div>
        <button class="btn btn-primary btn-block" id="upd-now" style="margin-top:10px">تحديث دلوقتي</button>
      </div>`;
      const b = card.querySelector('#upd-now');
      if (b) b.onclick = () => applyUpdate('بنحدّث التطبيق لنسخة ' + u.version + '… بياناتك وحسابك في أمان');
    }).catch(() => {});
  }
  const bug = root.querySelector('[data-bug]'); if (bug) bug.onclick = () => openBug();
  root.querySelector('#install').onclick = () => go('/install');
  root.querySelector('[data-about]').onclick = () => sheet({
    title: 'عن حساباتك',
    body: `<p class="small" style="line-height:1.8">حساباتك — برنامج حسابات عربي للمطاعم ومحلات الملابس.<br>
      بياناتك بتتخزن على جهازك وبتشتغل بدون إنترنت، وبتتزامن مع حسابك.<br>
      الإصدار ${APP_VERSION}<br><br>
      <b>نصيحة:</b> اعمل نسخة احتياطية أسبوعياً من صفحة النسخ الاحتياطي، واحفظ الملف على واتساب أو جوجل درايف.</p>`,
    foot: '<button class="btn btn-ghost btn-block" data-x>تمام</button>',
    onMount(el, close) { el.querySelector('[data-x]').onclick = close; },
  });
}

function setup(root) {
  const s = state().shop;
  root.innerHTML = `
    <div style="padding:14px 2px 0">
      <div class="lock-mark" style="margin:0 0 14px">ح</div>
      <h1 style="font-size:24px;font-weight:700;letter-spacing:-.4px">أهلاً بيك في حساباتك</h1>
      <p class="muted" style="font-size:13.5px;margin-top:6px">دقيقتين ونكون جاهزين. بياناتك بتتخزن على جهازك وبتشتغل بدون إنترنت، وبتتزامن مع حسابك عشان تفتح من أكتر من جهاز.</p>
    </div>
    <div class="card pad" style="margin-top:16px">
      <div class="field"><label>اسم المحل / المطعم</label>
        <input class="input" id="su-name" placeholder="مثال: مطعم البركة" value="${esc(s.name)}" autocomplete="off"></div>
      <div class="field"><label>نوع النشاط</label>
        <div class="seg" id="su-preset">
          <button data-p="restaurant" class="${s.preset === 'clothes' ? '' : 'on'}">مطعم / كافيه</button>
          <button data-p="clothes" class="${s.preset === 'clothes' ? 'on' : ''}">محل ملابس</button>
        </div>
        <div class="hint" id="su-type-note">${L().typeNote} كل بياناتك بتفضل زي ما هي لو غيّرت النوع بعدين.</div>
      </div>
      <div class="inline2">
        <div class="field"><label>التليفون</label><input class="input" id="su-phone" inputmode="tel" value="${esc(s.phone)}" placeholder="01xxxxxxxxx"></div>
        <div class="field"><label>الرقم الضريبي</label><input class="input" id="su-tax" value="${esc(s.taxNo)}" placeholder="اختياري"></div>
      </div>
      <div class="field"><label>رصيد افتتاحي في الدرج</label>
        <input class="input" id="su-cash" inputmode="decimal" value="${s.openingCash || ''}" placeholder="0">
        <div class="hint">الكاش اللي موجود في الدرج دلوقتي، بيتحسب في النقدية.</div></div>
    </div>
    <button class="btn btn-primary btn-block" id="su-go" style="margin-top:16px">يلا نبدأ</button>
    <button class="btn btn-ghost btn-block btn-sm" id="su-install" style="margin-top:10px">ثبّت التطبيق على موبايلك</button>
    <button class="btn btn-ghost btn-block btn-sm" id="su-restore" style="margin-top:8px">عندك نسخة احتياطية؟ استعادتها</button>
    <input type="file" id="su-file" accept=".json,application/json" class="hidden">
    <div class="small muted center" style="margin-top:12px">7 أيام تجربة مجانية · من غير بطاقة</div>
  `;
  let preset = s.preset;
  root.querySelectorAll('#su-preset button').forEach((b) => b.onclick = () => {
    preset = b.dataset.p;
    root.querySelectorAll('#su-preset button').forEach((x) => x.classList.toggle('on', x === b));
    const note = root.querySelector('#su-type-note');
    if (note) note.textContent = LABELS[preset === 'clothes' ? 'clothes' : 'restaurant'].typeNote + ' كل بياناتك بتفضل زي ما هي لو غيّرت النوع بعدين.';
  });
  root.querySelector('#su-install').onclick = () => go('/install');
  const suFile = root.querySelector('#su-file');
  root.querySelector('#su-restore').onclick = () => suFile.click();
  suFile.onchange = async () => {
    const f = suFile.files[0];
    if (!f) return;
    const r = await readBackupFile(f);
    if (!r.ok) { toast(r.error, 'err'); return; }
    replaceState(r.data);
    setPref('onboarded', true);
    toast('تم استرجاع البيانات والترخيص', 'ok');
    go('/home'); refresh();
  };
  root.querySelector('#su-go').onclick = () => {
    const name = root.querySelector('#su-name').value.trim();
    if (!name) { toast('اكتب اسم المحل', 'err'); return; }
    s.name = name; s.preset = preset;
    s.phone = root.querySelector('#su-phone').value.trim();
    s.taxNo = root.querySelector('#su-tax').value.trim();
    s.openingCash = num(root.querySelector('#su-cash').value);
    save(); setPref('onboarded', true);
    go('/home'); refresh(); toast('تم التجهيز', 'ok');
  };
}

function settings(root) {
  const s = state().shop;
  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← المزيد</button><h1>الإعدادات</h1><div class="sub">بيانات المحل بتظهر على الفواتير</div></div></div>
    <div class="card pad">
      <div class="row" style="gap:12px;margin-bottom:12px">
        <div class="avatar" style="width:56px;height:56px;border-radius:16px;background:var(--brandsoft);color:var(--brandink);overflow:hidden">
          ${s.logo ? `<img src="${s.logo}" style="width:100%;height:100%;object-fit:cover">` : '<svg viewBox="0 0 24 24" style="width:24px;height:24px">' + I.shop + '</svg>'}
        </div>
        <div class="grow">
          <button class="btn btn-sm btn-soft" id="logo-btn">${s.logo ? 'تغيير الشعار' : 'رفع شعار المحل'}</button>
          ${s.logo ? '<button class="btn btn-sm btn-ghost" id="logo-del" style="margin-inline-start:6px">حذف</button>' : ''}
          <div class="hint" style="margin-top:4px">صورة مربعة أفضل حاجة</div>
        </div>
        <input type="file" id="logo-file" accept="image/*" class="hidden">
      </div>
      <div class="field"><label>اسم المحل</label><input class="input" id="st-name" value="${esc(s.name)}"></div>
      <div class="inline2">
        <div class="field"><label>التليفون</label><input class="input" id="st-phone" inputmode="tel" value="${esc(s.phone)}"></div>
        <div class="field"><label>الرقم الضريبي</label><input class="input" id="st-tax" value="${esc(s.taxNo)}"></div>
      </div>
      <div class="field"><label>العنوان</label><input class="input" id="st-addr" value="${esc(s.address)}"></div>
      <div class="field"><label>جملة الشكر في الفاتورة</label><input class="input" id="st-thanks" value="${esc(s.thanks)}"></div>
      <div class="inline2">
        <div class="field"><label>حد تنبيه المخزون</label><input class="input" id="st-low" inputmode="numeric" value="${s.lowStock}"></div>
        <div class="field"><label>رصيد افتتاحي</label><input class="input" id="st-cash" inputmode="decimal" value="${s.openingCash || 0}"></div>
      </div>
      <label class="row" style="gap:10px;padding:6px 0 12px;font-size:14px">
        <input type="checkbox" id="st-track" style="width:20px;height:20px" ${s.trackStock === false ? '' : 'checked'}>
        <span class="grow">بتتبع مخزون؟ <span class="small muted">(اقفلها لو مش بتعد الأطباق/القطع — مش هتلاقي تنبيهات مخزون)</span></span>
      </label>
      <div class="field"><label>نوع النشاط</label>
        <div class="seg" id="st-preset">
          <button data-p="restaurant" class="${s.preset === 'clothes' ? '' : 'on'}">مطعم</button>
          <button data-p="clothes" class="${s.preset === 'clothes' ? 'on' : ''}">ملابس</button>
        </div>
      </div>
    </div>
    ${(() => {
      const last = prefs().lastBackup ? new Date(prefs().lastBackup) : null;
      const days = last ? Math.floor((Date.now() - last.getTime()) / 86400000) : null;
      const late = !last || days >= 7;
      return `<button class="card pad row" id="bk-nudge" style="width:100%;text-align:right;gap:12px;border:1px solid ${late ? '#F0D3CE' : 'var(--line)'};background:${late ? 'var(--dangersoft)' : 'var(--card)'}">
        <div class="avatar" style="background:${late ? '#F7DCD8' : 'var(--oksoft)'};color:${late ? '#8A2A20' : '#15613C'}">
          <svg viewBox="0 0 24 24" style="width:20px;height:20px"><path d="M12 4v12M7 11l5 5 5-5M5 20h14"/></svg></div>
        <div class="grow"><div class="li-title">${last ? 'آخر نسخة احتياطية: ' + fmtDate(prefs().lastBackup) : 'لسه ماعملتش نسخة احتياطية'}</div>
          <div class="li-sub">${late ? 'خد نسخة النهاردة — دقيقة واحدة' : 'تمام، خليها كل أسبوع'}</div></div>
        <div class="li-end muted">›</div>
      </button>`;
    })()}

    <div class="section-title"><span>قفل التطبيق</span></div>
    <div class="card pad">
      <div class="row" style="gap:12px">
        <div class="avatar" style="background:var(--brandsoft);color:var(--brandink)"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg></div>
        <div class="grow"><div class="li-title">${hasPin() ? 'القفل مفعّل' : 'قفل بكلمة سر'}</div>
          <div class="li-sub">${hasPin() ? 'بيتطلب الكلمة عند الفتح وبعد ٥ دقايق في الخلفية' : 'حد يفتح التطبيق لازم يعرف الكلمة'}</div></div>
      </div>
      <div class="row" style="gap:8px;margin-top:12px">
        <button class="btn btn-sm ${hasPin() ? 'btn-soft' : 'btn-primary'} grow" id="lk-set">${hasPin() ? 'تغيير الكلمة' : 'تفعيل القفل'}</button>
        ${hasPin() ? '<button class="btn btn-sm btn-ghost" id="lk-off">إلغاء القفل</button>' : ''}
      </div>
      <div class="hint" style="margin-top:10px">لو نسيت الكلمة، الحل الوحيد هو استعادة نسخة احتياطية من ملف. الكلمة نفسها مش محفوظة عندنا، الهاش بس.</div>
    </div>

    <div class="section-title"><span>وضع الكاشير</span></div>
    <div class="card pad">
      <div class="row" style="gap:12px">
        <div class="avatar" style="background:var(--goldsoft);color:#7A5518"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><path d="M4 8h16l-1 12H5L4 8Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg></div>
        <div class="grow"><div class="li-title">${cashierOn() ? 'الوضع شغّال' : 'قفل شاشات المالك'}</div>
          <div class="li-sub">${cashierOn() ? 'التكلفة والأرباح مخفية، والحذف مقفول' : 'يخفي التكلفة والأرباح ويمنع حذف الفواتير'}</div></div>
      </div>
      <div class="row" style="gap:8px;margin-top:12px">
        ${cashierOn()
          ? '<button class="btn btn-sm btn-soft grow" id="cs-off">إيقاف (بكود الكاشير)</button>'
          : `<button class="btn btn-sm btn-primary grow" id="cs-on">${hasCashierCode() ? 'تشغيل' : 'تحديد كود وتشغيل'}</button>`}
        ${hasCashierCode() ? '<button class="btn btn-sm btn-ghost" id="cs-code">تغيير الكود</button>' : ''}
      </div>
      <div class="hint" style="margin-top:10px">الكود بيتطلب لإيقاف الوضع، فالكاشير ميقدرش يرجّع شاشات الأرباح. مبيأثرش على قفل التطبيق.</div>
    </div>

    <div class="section-title"><span>الموظفين</span></div>
    <div class="card pad">
      <div class="hint" style="margin-bottom:10px">اختار الموظف في شاشة البيع واسمه يطبع على الفاتورة. اختياري تماماً — محل بيشتغل لوحده مش محتاج يضيف حد.</div>
      <div id="emp-list">
        ${(state().employees || []).length ? (state().employees || []).map((e) => `<div class="list-item" data-emp="${e.id}" style="padding-inline:0">
          <div class="avatar ${e.active === 0 ? 'gray' : ''}">${esc((e.name || '?').slice(0, 1))}</div>
          <div class="grow"><div class="li-title">${esc(e.name)}</div><div class="li-sub">${e.active === 0 ? 'موقوف' : 'نشط'}</div></div>
          <button class="btn btn-sm btn-ghost" data-emp-edit="${e.id}">تعديل</button>
          <button class="btn btn-sm btn-soft" data-emp-toggle="${e.id}">${e.active === 0 ? 'تشغيل' : 'إيقاف'}</button>
        </div>`).join('') : '<div class="small muted">مفيش موظفين مضافين</div>'}
      </div>
      <button class="btn btn-soft btn-block btn-sm" id="emp-add" style="margin-top:10px">+ إضافة موظف</button>
    </div>

    <div class="section-title"><span>التحديث والتشخيص</span></div>
    <div class="card pad">
      <div class="diag">${diagRows().map(([k, v]) => `<div class="diag-row"><span>${k}</span><b dir="auto">${esc(v)}</b></div>`).join('')}</div>
      <div class="row" style="gap:8px;margin-top:12px">
        <button class="btn btn-soft btn-sm grow" id="st-whatsnew">شوف الجديد</button>
        <button class="btn btn-ghost btn-sm grow" id="st-bug">بلغ عن مشكلة</button>
      </div>
    </div>

    ${contactHTML({ sub: 'للدعم والاستفسار', compact: true })}

    <button class="btn btn-primary btn-block" id="st-save" style="margin-top:14px">حفظ الإعدادات</button>
    <button class="btn btn-danger btn-block" id="st-reset" style="margin-top:8px">مسح كل البيانات</button>
    <div style="height:20px"></div>
  `;
  let preset = s.preset;
  root.querySelectorAll('#st-preset button').forEach((b) => b.onclick = () => {
    preset = b.dataset.p;
    root.querySelectorAll('#st-preset button').forEach((x) => x.classList.toggle('on', x === b));
  });
  root.querySelector('#bk').onclick = () => go('/more');
  const file = root.querySelector('#logo-file');
  root.querySelector('#logo-btn').onclick = () => file.click();
  file.onchange = () => {
    const f = file.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 360;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        s.logo = cv.toDataURL('image/jpeg', 0.82);
        save(); settings(root); toast('تم رفع الشعار', 'ok');
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  };
  const ld = root.querySelector('#logo-del');
  if (ld) ld.onclick = () => { s.logo = ''; save(); settings(root); };
  const nudge = root.querySelector('#bk-nudge');
  if (nudge) nudge.onclick = () => go('/backup');
  const csOn = root.querySelector('#cs-on');
  if (csOn) csOn.onclick = () => cashierCodeSheet(root, 'on');
  const csOff = root.querySelector('#cs-off');
  if (csOff) csOff.onclick = () => cashierCodeSheet(root, 'off');
  const csCode = root.querySelector('#cs-code');
  if (csCode) csCode.onclick = () => cashierCodeSheet(root, 'code');
  const lkSet = root.querySelector('#lk-set');
  if (lkSet) lkSet.onclick = () => pinSheet(root);
  const lkOff = root.querySelector('#lk-off');
  if (lkOff) lkOff.onclick = async () => {
    if (!await confirmBox({ title: 'إلغاء قفل التطبيق؟', text: 'التطبيق هيتفتح من غير كلمة سر.', ok: 'إلغاء القفل', danger: true })) return;
    clearPin(); settings(root); toast('تم إلغاء القفل', 'ok');
  };
  const ea = root.querySelector('#emp-add');
  if (ea) ea.onclick = () => {
    const name = (prompt('اسم الموظف') || '').trim();
    if (!name) return;
    addEmployee({ name });
    settings(root); toast('تم إضافة الموظف', 'ok');
  };
  root.querySelectorAll('[data-emp-edit]').forEach((b) => b.onclick = () => {
    const e = state().employees.find((x) => x.id === b.dataset.empEdit);
    const name = (prompt('اسم الموظف', e ? e.name : '') || '').trim();
    if (!name) return;
    updateEmployee(b.dataset.empEdit, { name });
    settings(root);
  });
  root.querySelectorAll('[data-emp-toggle]').forEach((b) => b.onclick = () => {
    const e = state().employees.find((x) => x.id === b.dataset.empToggle);
    updateEmployee(b.dataset.empToggle, { active: e && e.active === 0 ? 1 : 0 });
    settings(root);
  });
  const wn = root.querySelector('#st-whatsnew'); if (wn) wn.onclick = () => updatesSheet();
  const bg = root.querySelector('#st-bug'); if (bg) bg.onclick = () => openBug();
  root.querySelector('#st-save').onclick = () => {
    s.name = root.querySelector('#st-name').value.trim() || s.name;
    s.phone = root.querySelector('#st-phone').value.trim();
    s.taxNo = root.querySelector('#st-tax').value.trim();
    s.address = root.querySelector('#st-addr').value.trim();
    s.thanks = root.querySelector('#st-thanks').value.trim();
    s.lowStock = num(root.querySelector('#st-low').value) || 5;
    s.openingCash = num(root.querySelector('#st-cash').value);
    s.preset = preset;
    s.trackStock = root.querySelector('#st-track').checked;
    save(); toast('تم الحفظ', 'ok'); go('/more');
  };
  root.querySelector('#st-reset').onclick = async () => {
    const signedIn = !!(isConfigured() && getSession());
    const ok = await confirmBox(signedIn
      ? { title: 'مسح كل البيانات؟', text: 'هيتم مسح الأصناف والفواتير والعملاء نهائياً من الجهاز ومن حسابك على السيرفر كمان — يعني من كل الأجهزة اللي داخلة بالحساب، ومش هترجع مع المزامنة. اعمل نسخة احتياطية الأول.', ok: 'مسح الكل', danger: true }
      : { title: 'مسح كل البيانات؟', text: 'هيتم مسح الأصناف والفواتير والعملاء نهائياً. اعمل نسخة احتياطية الأول.', ok: 'مسح الكل', danger: true });
    if (!ok) return;
    // المسح بياخد ثانية (بيتمسح من السيرفر كمان) — لازم المستخدم يشوف
    // إن العملية شغالة، وإلا يفتكر إن الزرار ما عملش حاجة ويضغط تاني
    const busy = document.createElement('div');
    busy.className = 'lock';
    busy.id = 'wipe-busy';
    busy.innerHTML = '<div class="lock-inner"><h2>بيتم مسح البيانات…</h2><p>بنمسح من الجهاز ومن حسابك على السيرفر. استنى ثانية واحدة.</p></div>';
    document.body.appendChild(busy);
    document.body.classList.add('locked');
    const clearBusy = () => { busy.remove(); document.body.classList.remove('locked'); };
    if (signedIn) {
      try { await wipeAccount(); }
      catch (e) { clearBusy(); toast(e.message || 'ما قدرتش أمسح البيانات من الحساب', 'err'); return; }
    } else {
      const fresh = freshState();
      fresh.license = state().license;
      replaceState(fresh, { untracked: true });
    }
    setPref('onboarded', false);
    clearBusy();
    go('/setup');
    toast(signedIn ? 'اتمسح من الحساب ومن الجهاز' : 'اتمسح من الجهاز', 'ok');
  };
}

function license(root) {
  const st = licenseStatus();
  const L = state().license;
  const owner = st.mode === 'owner';
  const until = st.mode === 'active' ? fmtDate(st.until) : '';
  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← المزيد</button><h1>الترخيص</h1><div class="sub">${owner ? 'حساب المالك مفعّل على طول' : 'التنشيط بيتم بكود بيتحط مرة واحدة'}</div></div></div>

    <div class="card pad" style="background:linear-gradient(150deg,#1E4373,#0F2544);color:#fff;border:0">
      <div class="small" style="opacity:.82">${owner || st.mode === 'active' ? 'النسخة مفعّلة' : st.mode === 'trial' ? 'تجربة مجانية' : 'التجربة انتهت'}</div>
      <div style="font-size:24px;font-weight:700;margin-top:2px">${owner ? 'مفعّل — حساب المالك' : st.mode === 'active' ? (st.daysLeft > 7000 ? 'مفعّل — مدى الحياة' : 'مفعّل حتى ' + until) : st.mode === 'trial' ? 'باقي ' + st.daysLeft + ' يوم' : 'محتاج تنشيط'}</div>
      <div class="small" style="opacity:.82;margin-top:4px">${owner ? 'من غير تجربة ومن غير كود تنشيط، على أي جهاز تدخل بيه' : st.mode === 'active' ? 'شكراً لثقتك' : `التجربة ${TRIAL_DAYS} أيام من أول تشغيل`}</div>
    </div>

    ${owner ? '' : `
    <div class="section-title"><span>كود الجهاز</span></div>
    <div class="card pad center">
      <div class="code" style="font-size:22px;font-weight:700;letter-spacing:3px">${esc(L.deviceId)}</div>
      <div class="small muted" style="margin-top:6px">ابعت الكود ده للمطوّر على واتساب/تيليجرام مع إيصال التحويل</div>
      <button class="btn btn-soft btn-sm" id="cp" style="margin-top:10px">نسخ كود الجهاز</button>
    </div>

    ${st.mode === 'active' ? '' : payBoxHTML()}

    <div class="section-title"><span>كود التنشيط</span></div>
    <div class="card pad">
      <div class="field" style="margin:0">
        <input class="input" id="lc" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" value="${esc(L.code || '')}" style="text-align:center;letter-spacing:1.5px;font-weight:700" autocomplete="off">
      </div>
      <button class="btn btn-primary btn-block" id="lc-go" style="margin-top:10px">تنشيط</button>
      <div class="hint" style="margin-top:8px">الكود بيشتغل على الجهاز ده بس، وبدون إنترنت.</div>
    </div>
    ${contactHTML({ sub: 'لو محتاج مساعدة في التنشيط' })}`}
    <div style="height:20px"></div>
  `;
  root.querySelector('#bk').onclick = () => go('/more');
  bindPayBox(root);
  const cp = root.querySelector('#cp');
  if (cp) cp.onclick = () => copyText(L.deviceId);
  const lcGo = root.querySelector('#lc-go');
  if (lcGo) lcGo.onclick = async () => {
    const res = await activate(root.querySelector('#lc').value);
    if (!res.ok) { toast(res.error, 'err'); return; }
    toast('تم تنشيط النسخة', 'ok'); refresh();
  };
}

function backup(root) {
  const s = state();
  const p = prefs();
  const counts = `${s.products.length} صنف · ${s.sales.length} فاتورة · ${s.customers.length} عميل`;
  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← المزيد</button><h1>النسخ الاحتياطي</h1><div class="sub">${counts}</div></div></div>
    <button class="btn btn-primary btn-block btn-lg" id="exp-now" style="margin-bottom:12px">
      <svg viewBox="0 0 24 24" style="width:19px;height:19px"><path d="M12 4v12M7 11l5 5 5-5M5 20h14"/></svg>
      نسخة احتياطية دلوقتي
    </button>
    <div class="card pad">
      <div class="row" style="gap:12px">
        <div class="avatar" style="background:var(--brandsoft);color:var(--brandink)"><svg viewBox="0 0 24 24" style="width:20px;height:20px">${I.cloud}</svg></div>
        <div class="grow"><div class="li-title">تصدير نسخة</div><div class="li-sub">ملف واحد فيه كل بياناتك</div></div>
        <button class="btn btn-sm btn-primary" id="exp">تصدير</button>
      </div>
      <div class="row" style="gap:12px;margin-top:14px;padding-top:14px;border-top:1px solid var(--line)">
        <div class="avatar" style="background:var(--goldsoft);color:#7A5518"><svg viewBox="0 0 24 24" style="width:20px;height:20px">${I.down}</svg></div>
        <div class="grow"><div class="li-title">استعادة نسخة</div><div class="li-sub">هتستبدل البيانات الحالية</div></div>
        <button class="btn btn-sm btn-ghost" id="imp">اختيار ملف</button>
      </div>
      <input type="file" id="imp-file" accept=".json,application/json" class="hidden">
      <div class="hint" style="margin-top:12px">آخر تصدير: ${p.lastBackup ? fmtDate(p.lastBackup) : 'لسه مفيش'}</div>
    </div>
    <div class="card pad" style="margin-top:12px">
      <div class="row" style="gap:10px">
        <div class="grow"><div class="li-title">نسخة تلقائية على الجهاز</div>
          <div class="li-sub">${autoList().length ? 'آخر ' + autoList().length + ' نسخ محفوظة · أحدثها ' + fmtDate(autoList()[0].at) : 'لسه مفيش'}</div></div>
        <button class="btn btn-sm btn-soft" id="autobak-now">اعمل دلوقتي</button>
      </div>
      ${autoList().length ? `<div class="stack" style="margin-top:10px">${autoList().map((a) => `<div class="row" style="gap:8px">
        <span class="grow small">${fmtDate(a.at)} · ${fmtTime(a.at)}</span>
        <button class="btn btn-sm btn-ghost" data-restore-auto="${a.at}">استعادة</button>
      </div>`).join('')}</div>` : ''}
      <div class="hint" style="margin-top:8px">التطبيق بيعمل نسخة لوحده كل يوم على الجهاز. لو غيّرت الموبايل، استعيد أحدث نسخة على الجهاز الجديد — الترخيص بيلف معاها.</div>
    </div>

    <div class="card pad" style="margin-top:12px">
      <div class="li-title" style="margin-bottom:6px">ليه النسخة مهمة؟</div>
      <p class="small muted" style="line-height:1.8">البيانات محفوظة على الموبايل نفسه. لو غيّرت الجهاز أو مسحت المتصفح، النسخة الاحتياطية هي اللي بترجّع كل حاجة. صدّر نسخة كل أسبوع وابعت الملف لنفسك على واتساب.</p>
    </div>
  `;
  root.querySelector('#bk').onclick = () => go('/more');
  const doExport = async (share) => {
    const r = await exportBackup(share);
    toast(r.shared ? 'تم مشاركة النسخة' : 'تم تصدير النسخة', 'ok');
    refresh();
  };
  root.querySelector('#exp-now').onclick = () => doExport(true);
  root.querySelector('#exp').onclick = () => doExport(false);
  const fi = root.querySelector('#imp-file');
  root.querySelector('#imp').onclick = () => fi.click();
  fi.onchange = () => {
    const f = fi.files[0]; if (!f) return;
    const rd = new FileReader();
    rd.onload = async () => {
      try {
        const obj = JSON.parse(rd.result);
        const data = obj.data || obj;
        if (!data || !data.shop) throw new Error('ملف غير صالح');
        if (!await confirmBox({ title: 'استعادة النسخة؟', text: 'هيتم استبدال كل البيانات الحالية ببيانات الملف.', ok: 'استعادة' })) return;
        const dev = state().license;
        replaceState(data);
        state().license = Object.assign({}, state().license, { deviceId: dev.deviceId, trialStart: dev.trialStart, activatedUntil: dev.activatedUntil, code: dev.code });
        save(); go('/home'); refresh(); toast('تمت الاستعادة', 'ok');
      } catch (e) { toast('الملف مش صالح', 'err'); }
    };
    rd.readAsText(f);
  };
}

function openBug() {
  const url = bugReportLink();
  if (!url) { toast('مفيش رقم خدمة عملاء متسجل', 'err'); return; }
  window.open(url, '_blank', 'noopener');
}

function updatesSheet() {
  const info = prefs().versionInfo || {};
  const notes = info.notes || 'أول إصدار من حساباتك.';
  sheet({
    title: 'شوف الجديد',
    body: `<div class="card pad" style="box-shadow:none;border:1px solid var(--line)">
        <div class="li-title">الإصدار ${esc(info.version || APP_VERSION)}</div>
        <div class="li-sub">${esc(info.buildDate || '')}</div>
        <p class="small" style="margin-top:8px;line-height:1.8">${esc(notes)}</p>
      </div>
      <div class="small muted" style="margin-top:12px;line-height:1.8">التطبيق بيحدّث نفسه أوتوماتيك لما تفتحه والنت شغال، وبياناتك وحسابك بيفضلوا زي ما هما بعد التحديث.</div>`,
    foot: `<div class="row" style="gap:8px"><button class="btn btn-soft grow" id="chk">اتأكد من التحديث</button><button class="btn btn-ghost" data-x>تمام</button></div>`,
    onMount(el, close) {
      el.querySelector('[data-x]').onclick = close;
      el.querySelector('#chk').onclick = async () => {
        const u = await checkUpdate();
        if (!u) { toast('النسخة محدّثة', 'ok'); return; }
        close();
        // التحديث جوه التطبيق نفسه: مفيش أي لينك خارجي
        applyUpdate('بنحدّث التطبيق لنسخة ' + u.version + '… بياناتك وحسابك في أمان');
      };
    },
  });
}

/* ---------------- تثبيت التطبيق: آيفون وأندرويد ---------------- */
function installScreen(root) {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const steps = (list) => list.map((t, i) => `<div class="step"><span class="step-n">${i + 1}</span><span>${t}</span></div>`).join('');
  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← المزيد</button><h1>ثبّت التطبيق على موبايلك</h1>
      <div class="sub">التطبيق بيشتغل من المتصفح، وبيتثبت زي أي تطبيق عادي</div></div></div>

    <div class="card pad" style="border:2px solid ${ios ? 'var(--brand)' : 'var(--line)'}">
      <div class="row" style="gap:10px;margin-bottom:10px">
        <span class="avatar gray" style="background:var(--paper2)"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 19.4h2"/></svg></span>
        <div class="grow"><div class="li-title">آيفون / آيباد (Safari)</div><div class="li-sub">لازم Safari مش متصفح تاني</div></div>
        ${ios ? '<span class="chip on">إنت عليه</span>' : ''}
      </div>
      ${steps([
        'افتح التطبيق في <b>Safari</b>.',
        'اضغط زر المشاركة <b>⬆︎</b> اللي تحت في الشريط.',
        'اختار <b>«إضافة إلى الشاشة الرئيسية»</b> (Add to Home Screen).',
        'اضغط <b>«إضافة»</b>، والأيقونة هتظهر مع تطبيقاتك.',
      ])}
    </div>

    <div class="card pad" style="margin-top:12px;border:2px solid ${ios ? 'var(--line)' : 'var(--brand)'}">
      <div class="row" style="gap:10px;margin-bottom:10px">
        <span class="avatar gray" style="background:var(--paper2)"><svg viewBox="0 0 24 24" style="width:20px;height:20px"><rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M10 19.4h4"/></svg></span>
        <div class="grow"><div class="li-title">أندرويد (Chrome)</div><div class="li-sub">أو أي متصفح بيشغل تطبيقات الويب</div></div>
        ${ios ? '' : '<span class="chip on">إنت عليه</span>'}
      </div>
      ${steps([
        'افتح التطبيق في <b>Chrome</b>.',
        'اضغط الثلاث نقط <b>⋮</b> فوق على اليمين.',
        'اختار <b>«تثبيت التطبيق»</b> أو <b>«إضافة إلى الشاشة الرئيسية»</b>.',
        'أو استنى شريط «ثبّت التطبيق» اللي بيظهر تحت واضغط عليه.',
      ])}
    </div>

    <button class="btn btn-primary btn-block" id="do-install" style="margin-top:14px">ثبّت دلوقتي</button>
    <div class="hint" style="margin-top:10px;text-align:center">بعد التثبيت هتلاقي أيقونة «حساباتك» مع تطبيقاتك، وبتفتح على طول من غير شريط المتصفح. بياناتك بتفضل على الجهاز زي ما هي.</div>
    <div style="height:20px"></div>
  `;
  root.querySelector('#bk').onclick = () => go('/more');
  root.querySelector('#do-install').onclick = () => {
    if (isStandalone()) { toast('التطبيق متثبت بالفعل', 'ok'); return; }
    if (!installApp()) toast(ios ? 'من زر المشاركة اختار «إضافة إلى الشاشة الرئيسية»' : 'من قائمة المتصفح اختار «تثبيت التطبيق»');
  };
}

function pinSheet(root) {
  sheet({
    title: hasPin() ? 'تغيير كلمة السر' : 'تفعيل القفل',
    body: `<div class="field"><label>كلمة السر (٤ حروف أو أرقام على الأقل)</label>
        <input class="input" id="pin1" type="password" autocomplete="off" inputmode="text"></div>
      <div class="field"><label>تأكيد الكلمة</label>
        <input class="input" id="pin2" type="password" autocomplete="off" inputmode="text"></div>
      <div class="hint">مهم: لو نسيت الكلمة مش هنقدر نرجّعها. الحل الوحيد استعادة نسخة احتياطية من ملف، فخلي عندك نسخة حديثة.</div>`,
    foot: `<button class="btn btn-primary btn-block" id="pin-save">حفظ</button>`,
    onMount(el, close) {
      el.querySelector('#pin1').focus();
      el.querySelector('#pin-save').onclick = async () => {
        const a = el.querySelector('#pin1').value.trim();
        const b = el.querySelector('#pin2').value.trim();
        if (a.length < 4) { toast('الكلمة قصيرة', 'err'); return; }
        if (a !== b) { toast('الكلمتين مش زي بعض', 'err'); return; }
        await setPin(a);
        close(); settings(root); toast('تم تفعيل القفل', 'ok');
      };
    },
  });
}

/* ---------------- تقفيل اليوم ---------------- */
function dayClose(root) {
  const p = dayClosePreview();
  const hist = [...state().dayCloses].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20);
  root.innerHTML = `
    <div class="page-head"><div><button class="small muted" id="bk">← المزيد</button><h1>تقفيل اليوم</h1>
      <div class="sub">${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div></div>

    <div class="card pad">
      <div class="totrow"><span>كاش المبيعات</span><span class="amount">${money(p.cashSales)}</span></div>
      <div class="totrow"><span>تحصيل آجل من العملاء</span><span class="amount">${money(p.creditPaid + p.collections)}</span></div>
      <div class="totrow"><span>تحصيل من المندوبين</span><span class="amount">${money(p.remit)}</span></div>
      <div class="totrow"><span>مشتريات مدفوعة</span><span class="amount">− ${money(p.purchasesPaid)}</span></div>
      <div class="totrow"><span>دفعات للموردين</span><span class="amount">− ${money(p.supplierPaid)}</span></div>
      <div class="totrow"><span>مصاريف</span><span class="amount">− ${money(p.expenses)}</span></div>
      <div class="totrow big"><span>المتوقع في الدرج</span><span class="amount">${money(p.expected)}</span></div>
      <div class="hint" style="margin-top:6px">المتوقع = كل الكاش اللي المفروض يكون في الدرج دلوقتي (فيه الرصيد الافتتاحي).</div>
    </div>

    <div class="card pad" style="margin-top:12px">
      <div class="field"><label>اللي عدّيته في الدرج</label>
        <input class="input" id="dc-counted" inputmode="decimal" placeholder="0" style="font-size:20px;font-weight:700;text-align:center"></div>
      <div class="totrow" id="dc-diff-row" style="display:none"><span>الفرق</span><span class="amount" id="dc-diff">0</span></div>
      <div class="field" style="margin-top:10px"><label>ملاحظة (اختياري)</label><input class="input" id="dc-note" placeholder="مثال: فكة ناقصة"></div>
      <button class="btn btn-primary btn-block" id="dc-save" style="margin-top:8px">حفظ التقفيل</button>
    </div>

    ${hist.length ? `<div class="section-title"><span>تقفيلات سابقة</span></div>
      <div class="card list">${hist.map((h) => `<div class="list-item">
        <div class="avatar ${h.diff === 0 ? 'gray' : (h.diff > 0 ? 'gold' : '')}">${h.diff === 0 ? '✓' : (h.diff > 0 ? '+' : '−')}</div>
        <div class="grow"><div class="li-title">${fmtDate(h.at)} · ${fmtTime(h.at)}</div>
          <div class="li-sub">متوقع ${money(h.expected, false)} · عدّيت ${money(h.counted, false)}</div></div>
        <div class="li-end"><div class="amount ${h.diff < 0 ? 'neg' : ''}">${h.diff > 0 ? '+' : ''}${money(h.diff, false)}</div></div>
      </div>`).join('')}</div>` : ''}
    <div style="height:20px"></div>
  `;
  root.querySelector('#bk').onclick = () => go('/more');
  const counted = root.querySelector('#dc-counted');
  const diffRow = root.querySelector('#dc-diff-row');
  const diffEl = root.querySelector('#dc-diff');
  counted.oninput = () => {
    const v = num(counted.value);
    if (!counted.value) { diffRow.style.display = 'none'; return; }
    const d = r2(v - p.expected);
    diffRow.style.display = '';
    diffEl.textContent = money(d);
    diffEl.style.color = d === 0 ? 'var(--ok)' : (d > 0 ? 'var(--gold)' : 'var(--danger)');
  };
  root.querySelector('#dc-save').onclick = () => {
    if (!counted.value) { toast('اكتب المبلغ اللي عدّيته', 'err'); return; }
    const rec = saveDayClose({ counted: num(counted.value), note: root.querySelector('#dc-note').value.trim() });
    toast(rec.diff === 0 ? 'الدرج مظبوط ✓' : `الفرق ${money(rec.diff)}`, rec.diff === 0 ? 'ok' : 'err');
    dayClose(root);
  };
}

function cashierCodeSheet(root, mode) {
  const titles = { on: hasCashierCode() ? 'تشغيل وضع الكاشير' : 'كود الكاشير', off: 'إيقاف وضع الكاشير', code: 'تغيير كود الكاشير' };
  const needNew = mode !== 'off';
  sheet({
    title: titles[mode],
    body: `${mode === 'off' ? '' : `<div class="field"><label>كود الكاشير (٤ أرقام أو أكتر)</label><input class="input" id="cs1" inputmode="numeric" type="password" autocomplete="off"></div>`}
      ${mode === 'on' && !hasCashierCode() ? `<div class="field"><label>تأكيد الكود</label><input class="input" id="cs2" inputmode="numeric" type="password" autocomplete="off"></div>` : ''}
      ${mode !== 'off' && hasCashierCode() ? `<div class="field"><label>الكود الحالي</label><input class="input" id="cs0" inputmode="numeric" type="password" autocomplete="off"></div>` : ''}
      ${mode === 'off' ? `<div class="field"><label>كود الكاشير</label><input class="input" id="cs1" inputmode="numeric" type="password" autocomplete="off"></div>` : ''}
      <div class="hint">الكود مش كلمة سر قوية، دوره يمنع العبث بشاشات المالك بسرعة. القفل الحقيقي هو «قفل التطبيق».</div>`,
    foot: `<button class="btn btn-primary btn-block" id="cs-save">تنفيذ</button>`,
    onMount(el, close) {
      el.querySelector('#cs-save').onclick = async () => {
        const val = (id) => { const x = el.querySelector(id); return x ? x.value.trim() : ''; };
        if (mode === 'off') {
          if (!(await verifyCashierCode(val('#cs1')))) { toast('الكود غلط', 'err'); return; }
          turnOffCashier(); applyCashierClass(); close(); settings(root); toast('اتوقف وضع الكاشير', 'ok'); return;
        }
        if (hasCashierCode() && mode !== 'on') {
          if (!(await verifyCashierCode(val('#cs0')))) { toast('الكود الحالي غلط', 'err'); return; }
        }
        const c1 = val('#cs1');
        if (mode === 'on' && !hasCashierCode()) {
          if (c1.length < 4) { toast('الكود قصير', 'err'); return; }
          if (c1 !== val('#cs2')) { toast('الكودين مش زي بعض', 'err'); return; }
          await setCashierCode(c1);
        } else if (c1) {
          if (c1.length < 4) { toast('الكود قصير', 'err'); return; }
          await setCashierCode(c1);
        }
        if (mode === 'on') turnOnCashier();
        applyCashierClass(); close(); settings(root); toast('تم', 'ok');
      };
    },
  });
}
