// الحساب: تسجيل الدخول، إنشاء حساب، حالة المزامنة، ولوحة إدارة الحسابات
import { esc, h, toast, fmtDate, fmtTime, confirmBox } from '../util.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';
import * as cloud from '../cloud.js';
import { newBadge } from '../whatsnew.js';

/* ---------------- بوابة الدخول (شاشة كاملة قبل التطبيق) ---------------- */
export function showGate(onDone) {
  if (document.getElementById('authgate')) return;
  let mode = 'in';
  const el = h(`<div class="lock" id="authgate" style="z-index:75">
    <div class="lock-inner">
      <img class="lock-mark" src="icons/icon-192.png" alt="" width="74" height="74">
      <h2>حساباتك</h2>
      <p>سجّل دخولك عشان بيانات محلك تتحفظ في حسابك وتفضل معاك لو غيّرت الموبايل.</p>

      <div class="seg" style="margin:16px 0 14px" id="au-seg">
        <button data-mode="in" class="on">دخول</button>
        <button data-mode="up">حساب جديد</button>
      </div>

      <div class="field" style="text-align:right">
        <label>الإيميل</label>
        <input class="input" id="au-email" type="email" inputmode="email" autocomplete="email" dir="ltr" placeholder="name@example.com">
      </div>
      <div class="field" style="text-align:right">
        <label>كلمة السر</label>
        <input class="input" id="au-pass" type="password" autocomplete="current-password" dir="ltr" placeholder="••••••">
        <div class="hint" id="au-hint">٦ حروف أو أرقام على الأقل</div>
      </div>

      <div class="small" id="au-err" style="color:#B3261E;min-height:18px;margin:2px 0 8px;text-align:right;line-height:1.5"></div>

      <button class="btn btn-primary btn-block" id="au-go">دخول</button>
      <button class="btn btn-ghost btn-block btn-sm" id="au-forgot" style="margin-top:10px">نسيت كلمة السر؟</button>

      <p class="small muted" style="margin-top:18px;line-height:1.85">بيانات المحل اللي على الجهاز هتتنقل لحسابك أول ما تدخل، ومش هتضيع.<br>
      بعد كده التطبيق بيفضل شغال بدون إنترنت زي الأول، وأول ما النت يرجع بيتزامن لوحده.</p>
    </div>
  </div>`);
  document.body.appendChild(el);
  document.body.classList.add('locked');

  const emailEl = el.querySelector('#au-email');
  const passEl = el.querySelector('#au-pass');
  const errEl = el.querySelector('#au-err');
  // لينك استعادة قديم/مرفوض: نقول السبب بدل ما الشاشة تبقى فاضية
  const le = cloud.takeLinkError();
  if (le) {
    errEl.textContent = le;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  const goBtn = el.querySelector('#au-go');
  const hint = el.querySelector('#au-hint');

  if (!cloud.isConfigured()) {
    errEl.textContent = 'الحسابات لسه مش متظبطة على السيرفر. كلّم خدمة العملاء.';
    goBtn.disabled = true;
  }

  el.querySelectorAll('#au-seg button').forEach((b) => {
    b.onclick = () => {
      mode = b.dataset.mode;
      el.querySelectorAll('#au-seg button').forEach((x) => x.classList.toggle('on', x === b));
      goBtn.textContent = mode === 'up' ? 'إنشاء الحساب' : 'دخول';
      hint.textContent = mode === 'up' ? '٦ حروف أو أرقام على الأقل' : '';
      hint.style.display = mode === 'up' ? '' : 'none';
      passEl.autocomplete = mode === 'up' ? 'new-password' : 'current-password';
      errEl.textContent = '';
    };
  });
  hint.style.display = 'none';

  const submit = async () => {
    const email = emailEl.value.trim();
    const pass = passEl.value;
    errEl.textContent = '';
    try { if (email) localStorage.setItem('hisabatek.lastemail.v1', email); } catch (e) {}
    if (!email) { errEl.textContent = 'اكتب الإيميل'; emailEl.focus(); return; }
    if (!pass) { errEl.textContent = 'اكتب كلمة السر'; passEl.focus(); return; }
    goBtn.disabled = true;
    const label = goBtn.textContent;
    goBtn.textContent = 'لحظة…';
    try {
      if (mode === 'up') await cloud.signUp(email, pass);
      else await cloud.signIn(email, pass);
      el.remove();
      document.body.classList.remove('locked');
      toast(mode === 'up' ? 'تم إنشاء الحساب، أهلاً بيك' : 'أهلاً بيك تاني', 'ok');
      if (onDone) onDone();
    } catch (e) {
      errEl.textContent = e.message || 'حصل خطأ — جرّب تاني';
      showErrDetail(errEl, e);
      goBtn.disabled = false;
      goBtn.textContent = label;
    }
  };
  goBtn.onclick = submit;
  passEl.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  emailEl.onkeydown = (e) => { if (e.key === 'Enter') passEl.focus(); };

  el.querySelector('#au-forgot').onclick = async () => {
    const email = emailEl.value.trim();
    if (!email) { errEl.textContent = 'اكتب إيميلك الأول عشان نبعتلك لينك التغيير'; emailEl.focus(); return; }
    errEl.textContent = '';
    try {
      await cloud.sendReset(email);
      errEl.style.color = '#0F5B4A';
      errEl.textContent = 'بعتنالك لينك على ' + email + ' — افتحه واكتب كلمة سر جديدة في التطبيق. لو مش لاقيه شوف الـ Spam.';
    } catch (e) {
      errEl.style.color = '#B3261E';
      errEl.textContent = e.message || 'مش قادر أبعت اللينك دلوقتي';
    }
  };
  setTimeout(() => emailEl.focus(), 200);
  // نفضل فاكرين آخر إيميل اتكتب، عشان مايكتبهوش كل مرة
  try {
    const last = localStorage.getItem('hisabatek.lastemail.v1');
    if (last && !emailEl.value) emailEl.value = last;
  } catch (e) {}
}

/* ---------------- كلمة سر جديدة (لينك الاستعادة من الإيميل) ---------------- */
export function showRecovery(onDone) {
  if (document.getElementById('authgate') || document.getElementById('recovery')) return;
  const s = cloud.getSession();
  const mail = (s && s.email) || '';
  const el = h(`<div class="lock" id="recovery" style="z-index:76">
    <div class="lock-inner">
      <img class="lock-mark" src="icons/icon-192.png" alt="" width="74" height="74">
      <h2>كلمة سر جديدة</h2>
      <p>اكتب كلمة السر الجديدة، وبعدها هتدخل على طول.</p>
      <div class="small muted" id="rc-mail" style="margin-top:6px;direction:ltr"></div>

      <div class="field" style="text-align:right;margin-top:16px">
        <label>كلمة السر الجديدة</label>
        <input class="input" id="rc-pass" type="password" autocomplete="new-password" dir="ltr" placeholder="••••••">
        <div class="hint">٦ حروف أو أرقام على الأقل</div>
      </div>
      <div class="field" style="text-align:right">
        <label>تأكيد كلمة السر</label>
        <input class="input" id="rc-pass2" type="password" autocomplete="new-password" dir="ltr" placeholder="••••••">
      </div>

      <div class="small" id="rc-err" style="color:#B3261E;min-height:18px;margin:2px 0 8px;text-align:right;line-height:1.5"></div>

      <button class="btn btn-primary btn-block" id="rc-go">احفظ كلمة السر وادخل</button>
      <p class="small muted" style="margin-top:16px;line-height:1.85">الكلمة دي هتشتغل على كل الأجهزة. بيانات محلك اللي على الجهاز مش هتتغير.<br>
      لو اللينك قديم وقال إنه انتهت صلاحيته، ارجع لشاشة الدخول واطلب لينك جديد من «نسيت كلمة السر؟».</p>
    </div>
  </div>`);
  document.body.appendChild(el);
  document.body.classList.add('locked');

  // الإيميل بيبان أول ما الجلسة الجاية من اللينك تجهز (مش متزامن)
  const mailEl = el.querySelector('#rc-mail');
  const fillMail = () => {
    const s2 = cloud.getSession();
    if (mailEl && s2 && s2.email) mailEl.textContent = 'الحساب: ' + s2.email;
  };
  fillMail();
  const offAuth = cloud.onAuth(() => { fillMail(); if (cloud.getSession()) offAuth(); });
  setTimeout(fillMail, 1500);

  const passEl = el.querySelector('#rc-pass');
  const pass2El = el.querySelector('#rc-pass2');
  const errEl = el.querySelector('#rc-err');
  const goBtn = el.querySelector('#rc-go');

  const submit = async () => {
    const p1 = passEl.value;
    const p2 = pass2El.value;
    errEl.textContent = '';
    if (!p1) { errEl.textContent = 'اكتب كلمة السر الجديدة'; passEl.focus(); return; }
    if (p1.length < 6) { errEl.textContent = 'كلمة السر قصيرة — ٦ حروف أو أرقام على الأقل'; passEl.focus(); return; }
    if (p1 !== p2) { errEl.textContent = 'الكلمتين مش زي بعض'; pass2El.focus(); return; }
    goBtn.disabled = true;
    goBtn.textContent = 'بيحفظ…';
    try {
      await cloud.updatePassword(p1);
      // نشيل التوكن من اللينك بعد ما خلصنا، عشان تحديث الصفحة مايعيدش الشاشة
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      el.remove();
      document.body.classList.remove('locked');
      toast('تم تغيير كلمة السر — أهلاً بيك', 'ok');
      if (onDone) onDone();
    } catch (e) {
      errEl.textContent = e.message || 'مش قادر أحفظ كلمة السر — جرّب تاني';
      showErrDetail(errEl, e);
      goBtn.disabled = false;
      goBtn.textContent = 'احفظ كلمة السر وادخل';
    }
  };
  goBtn.onclick = submit;
  pass2El.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  setTimeout(() => passEl.focus(), 200);
}

// سطر التفاصيل التقني تحت رسالة الخطأ — بيسهّل التشخيص وبيبان صغير
function showErrDetail(errEl, e) {
  const raw = e && e.detail && e.detail.raw;
  if (!raw || raw === e.message) return;
  const d = document.createElement('div');
  d.className = 'small muted';
  d.style.cssText = 'margin-top:4px;direction:ltr;text-align:left;font-size:11px;opacity:.8;word-break:break-word';
  d.textContent = 'التفاصيل: ' + raw + (e.detail.code ? ' (' + e.detail.code + ')' : '');
  errEl.appendChild(d);
}

/* ---------------- نصوص حالة المزامنة ---------------- */
export function syncText() {
  const st = cloud.getStatus();
  if (!cloud.isConfigured()) return 'الحسابات مش متظبطة';
  if (!cloud.isSignedIn()) return 'مش داخل بحساب';
  if (st.mode === 'offline') return 'بدون إنترنت — البيانات محفوظة على الجهاز';
  if (st.mode === 'syncing') return 'بيزامن دلوقتي…';
  if (st.mode === 'error') return 'آخر مزامنة فشلت' + (st.error ? ': ' + st.error : '');
  if (st.mode === 'ok' && st.at) return 'متزامن · آخر مرة ' + fmtTime(new Date(st.at).toISOString());
  return 'لسه ما اتزامنش';
}

/* ---------------- شاشة الحساب ---------------- */
export function render(root, route) {
  if (route.name === 'admin') return adminScreen(root);
  return accountScreen(root);
}

function accountScreen(root) {
  const s = cloud.getSession();
  const st = cloud.getStatus();
  if (!s) {
    root.innerHTML = `<div class="page-head"><div><h1>الحساب</h1><div class="sub">مش داخل بحساب</div></div></div>
      <div class="card pad"><button class="btn btn-primary btn-block" id="ac-in">دخول بحساب</button></div>`;
    root.querySelector('#ac-in').onclick = () => showGate(() => { refresh(); go('/home'); });
    return;
  }
  const admin = cloud.isAdmin();
  root.innerHTML = `
    <div class="page-head"><div><h1>الحساب</h1><div class="sub">بياناتك بتتحفظ في حسابك وبتزامن لوحدها</div></div></div>

    <div class="card pad" style="text-align:right">
      <div class="li-title" style="font-size:15px;word-break:break-all" dir="ltr">${esc(s.email || '')}</div>
      <div class="li-sub" style="margin-top:4px">${esc(syncText())}</div>
      <button class="btn btn-soft btn-sm btn-block" id="ac-sync" style="margin-top:12px">مزامنة الآن</button>
    </div>

    <div class="section-title"><span>الحساب</span></div>
    <div class="card list">
      <div class="list-item" id="ac-reset">
        <div class="grow"><div class="li-title">تغيير كلمة السر</div><div class="li-sub">هنبعتلك لينك على الإيميل</div></div>
        <div class="li-end muted">›</div>
      </div>
      ${admin ? `<div class="list-item" id="ac-admin">
        <div class="grow"><div class="li-title">إدارة الحسابات</div><div class="li-sub">كل المشتركين وحالتهم</div></div>
        <div class="li-end muted">›</div>
      </div>` : ''}
      <div class="list-item" id="ac-out">
        <div class="grow"><div class="li-title" style="color:#B3261E">تسجيل الخروج</div><div class="li-sub">هتتشال بيانات المحل من الجهاز (بعد ما تتزامن)</div></div>
        <div class="li-end muted">›</div>
      </div>
    </div>

    <div class="card pad" style="margin-top:12px">
      <div class="small muted" style="line-height:1.85">
        كود التنشيط والتجربة مربوطين بالجهاز ده، مش بالحساب. لو غيّرت الموبايل، بياناتك هتيجي معاك، والتنشيط هيتعمل للجهاز الجديد.
      </div>
    </div>
    <div style="height:20px"></div>`;

  root.querySelector('#ac-sync').onclick = async () => {
    const r = await cloud.syncNow();
    if (r.ok) toast('تمت المزامنة', 'ok');
    else if (r.reason === 'offline') toast('مفيش نت دلوقتي — البيانات على الجهاز', 'err');
    else toast('المزامنة ما نجحتش — جرّب تاني', 'err');
    refresh();
  };
  root.querySelector('#ac-reset').onclick = async () => {
    try {
      await cloud.sendReset(s.email);
      toast('بعتنالك لينك تغيير كلمة السر على الإيميل', 'ok');
    } catch (e) { toast(e.message || 'مش قادر أبعت اللينك', 'err'); }
  };
  const adm = root.querySelector('#ac-admin');
  if (adm) adm.onclick = () => go('/admin');
  root.querySelector('#ac-out').onclick = async () => {
    if (!confirm('تسجيل الخروج؟ بياناتك هتتشال من الجهاز (وهي محفوظة في حسابك على السيرفر).')) return;
    try {
      await cloud.signOut();
      toast('تم تسجيل الخروج', 'ok');
      showGate(() => { refresh(); go('/home'); });
    } catch (e) {
      toast(e.message || 'ما قدرتش أخرج دلوقتي', 'err');
    }
  };
}

/* ---------------- لوحة إدارة الحسابات (لصاحب التطبيق) ---------------- */
async function adminScreen(root) {
  if (!cloud.isAdmin()) { go('/account'); return; }
  root.innerHTML = `<div class="page-head"><div><h1>إدارة الحسابات</h1><div class="sub">بيتحمّل…</div></div></div>`;
  let rows = [];
  let error = '';
  try { rows = await cloud.adminList(); } catch (e) { error = e.message || 'مش قادر أجيب الحسابات'; }
  const head = `<div class="page-head"><div><h1>إدارة الحسابات</h1><div class="sub">${rows.length} حساب${error ? ' · ' + esc(error) : ''}</div></div></div>`;
  if (!rows.length) {
    root.innerHTML = head + `<div class="card empty">${error ? esc(error) : 'مفيش حسابات لسه'}</div>`;
    return;
  }
  root.innerHTML = head + `<div class="card list">${rows.map((r) => `
    <div class="list-item" style="align-items:flex-start">
      <div class="grow">
        <div class="li-title" dir="ltr" style="word-break:break-all">${esc(r.email)}</div>
        <div class="li-sub">${esc(r.shopName || 'من غير اسم محل')} · ${r.updatedAtMs ? fmtDate(new Date(r.updatedAtMs).toISOString()) : 'ما فتحش'} · ${r.blocked ? 'موقوف' : 'شغال'}</div>
      </div>
      <button class="btn btn-sm ${r.blocked ? 'btn-soft' : 'btn-ghost'}" data-block="${esc(r.uid)}" data-to="${r.blocked ? '0' : '1'}">${r.blocked ? 'تشغيل' : 'إيقاف'}</button>
      <button class="btn btn-sm btn-danger" data-del="${esc(r.uid)}" data-mail="${esc(r.email)}" style="margin-inline-start:6px">حذف${newBadge('admin.delete')}</button>
    </div>`).join('')}</div>
    <div class="small muted" style="margin:14px 4px;line-height:1.8">«إيقاف» بيمنع الحساب من الدخول للمزامنة وبياناته بتفضل زي ما هي. «حذف» بيشيل الحساب وكل بياناته نهائياً ومش بيرجع.</div>`;

  root.querySelectorAll('[data-block]').forEach((b) => {
    b.onclick = async () => {
      const uid = b.dataset.block;
      const to = b.dataset.to === '1';
      if (to && !confirm('إيقاف الحساب ده؟')) return;
      b.disabled = true;
      try { await cloud.adminSetBlocked(uid, to); toast(to ? 'تم إيقاف الحساب' : 'تم تشغيل الحساب', 'ok'); adminScreen(root); }
      catch (e) { b.disabled = false; toast(e.message || 'ما نجحش', 'err'); }
    };
  });

  root.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      const uid = b.dataset.del;
      const mail = b.dataset.mail || '';
      const ok = await confirmBox({
        title: 'حذف الحساب نهائياً؟',
        text: `هيتم حذف حساب ${mail} وكل بياناته (أصناف، فواتير، عملاء، مصاريف) نهائياً من السيرفر، ومش هيقدر يدخل تاني. مفيش رجوع بعد الحذف.`,
        ok: 'حذف نهائي',
        danger: true,
      });
      if (!ok) return;
      b.disabled = true;
      try { await cloud.adminDeleteAccount(uid); toast('اتحذف الحساب', 'ok'); adminScreen(root); }
      catch (e) { b.disabled = false; toast(e.message || 'ما نجحش', 'err'); }
    };
  });
}
