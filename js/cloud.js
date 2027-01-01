/* ══════════════════════════════════════════════════════════════
   الحساب والمزامنة (نسخة السجلات)
   • تسجيل دخول / حساب جديد بالإيميل وكلمة السر (Supabase Auth)
   • كل صنف/فاتورة/عميل/مصروف/دفعة سجل لوحده في جدول records
     بمعرّف مولّد على الجهاز، فجهازين ما بيمسحوش شغل بعض.
   • مزامنة في الاتجاهين: بنرفع اللي اتغيّر على الجهاز، وبننزّل
     اللي اتغيّر على السيرفر — أول ما التطبيق يفتح، ولما يرجع
     للشاشة، وكل شوية وهو مفتوح.
   • تعارض نفس السجل: الأحدث تعديلاً بيكسب. سجلات مختلفة ما
     بتلمسش بعضها. الحذف بيتسجّل «شاهدة» عشان مايرجعش تاني.
   • التطبيق بيفضل شغال من localStorage زي الأول (أوفلاين بالكامل).
   ملاحظة: الترخيص (كود الجهاز والتجربة والتنشيط) مش بيتزامن —
   كل جهاز ليه تجربته وكوده.
   ══════════════════════════════════════════════════════════════ */
import { state, replaceState, mergeRemote, applyReset, applyRemoteShop, markAllPending, pendingChanges, markPushed, KINDS, importOnlineOrder } from './store.js';
import { autoBackup } from './backup.js';
import { logError } from './diag.js';
import { refresh } from './bus.js';
import { SUPABASE } from './backend-config.js';
import { createClient } from '../vendor/supabase.js';

const AUTH_KEY = 'hisabatek.auth.v2';
const SYNC_KEY = 'hisabatek.sync.v3';

const URL_ = SUPABASE.url;
const KEY = SUPABASE.anonKey;
export const ADMIN_EMAIL = String(SUPABASE.adminEmail || '').toLowerCase();

const PULL_OVERLAP_MS = 3000;   // تداخل بسيط في نقطة النزول (الدمج بيتعامل مع التكرار)
const POLL_MS = 6000;           // كل قد إيه بنسأل السيرفر لو فيه جديد والتطبيق مفتوح
const BATCH = 200;              // عدد الصفوف في الرفعة الواحدة

let session = null;      // { uid, email }
let sb = null;
let status = { mode: 'idle', at: 0, error: '' };  // idle | syncing | ok | offline | error | nosetup
let timer = null;
let poller = null;
let syncing = null;
let booted = false;
const authListeners = new Set();
const statusListeners = new Set();
const recoveryListeners = new Set();
let recovering = false;   // فاتح التطبيق من لينك استعادة كلمة السر
let linkError = '';       // لينك انتهت صلاحيته أو مرفوض

/* ---------------- أدوات صغيرة ---------------- */
function readJSON(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch (e) { return fallback; }
}
function writeJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { console.warn('تعذر الحفظ', e); }
}
function setStatus(mode, error) {
  status = { mode, at: Date.now(), error: error || '' };
  statusListeners.forEach((fn) => { try { fn(status); } catch (e) { console.warn(e); } });
}
export function getStatus() { return status; }
export function onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }

function syncStore() {
  const d = { uid: '', pullAt: '', resetMs: 0, shopMs: 0, shopSig: '', legacy: false, counts: {} };
  return Object.assign(d, readJSON(SYNC_KEY, {}));
}
function saveSyncStore(v) { writeJSON(SYNC_KEY, v); }

export function isConfigured() { return !!(URL_ && KEY); }
export function isSignedIn() { return !!session; }
export function getSession() { return session; }
export function isAdmin() { return !!(session && session.email && session.email.toLowerCase() === ADMIN_EMAIL && ADMIN_EMAIL); }
export function onAuth(fn) { authListeners.add(fn); return () => authListeners.delete(fn); }
function fireAuth() { authListeners.forEach((fn) => { try { fn(session); } catch (e) { console.warn(e); } }); }

export function isRecovering() { return recovering; }
export function takeLinkError() { const e = linkError; linkError = ''; return e; }
export function onRecovery(fn) { recoveryListeners.add(fn); return () => recoveryListeners.delete(fn); }
function fireRecovery() { recoveryListeners.forEach((fn) => { try { fn(); } catch (e) { console.warn(e); } }); }

function stampOfRec(r) {
  if (!r) return 0;
  const t = r.updatedAt || r.at || r.createdAt || r.date || '';
  const ms = typeof t === 'number' ? t : new Date(t).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}
function shopEmpty(sh) { return !sh || (!sh.name && !sh.phone && !sh.address && !sh.logo); }

/* ---------------- عميل Supabase ---------------- */
function client() {
  if (!sb) {
    sb = createClient(URL_, KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // لازم true: لينك «نسيت كلمة السر» بيرجع التوكن في الهاش (#access_token=…&type=recovery)
        // ولو قافلينها التطبيق بيتجاهل اللينك ويرجع لنفس شاشة الدخول
        detectSessionInUrl: true,
        storageKey: 'hisabatek.session.v1',
      },
    });
  }
  return sb;
}

function remember(s) {
  if (s && s.user) {
    session = { uid: s.user.id, email: s.user.email || '' };
    writeJSON(AUTH_KEY, session);
  } else {
    session = null;
    writeJSON(AUTH_KEY, null);
  }
  fireAuth();
  // أي دخول (حتى من بوابة الدخول من غير إعادة تحميل) بيشغّل المزامنة الدورية
  if (session && isConfigured()) startPolling();
}

/* ---------------- رسائل الأخطاء بالعربي ---------------- */
function arabicError(err) {
  const raw = String((err && (err.message || err.error_description || err.code)) || '');
  const m = raw.toLowerCase();
  if (/invalid login credentials|invalid_grant/.test(m)) return 'الإيميل أو كلمة السر غلط';
  if (/email not confirmed/.test(m)) return 'لازم تأكد الإيميل الأول — شوف بريدك';
  if (/user already registered|already been registered/.test(m)) return 'الإيميل ده متسجل قبل كده — جرّب تدخل بيه';
  if (/password should be at least|weak password|password.*too short/.test(m)) return 'كلمة السر ضعيفة — ٦ حروف أو أرقام على الأقل';
  if (/unable to validate email|invalid email|email address.*invalid/.test(m)) return 'الإيميل مش مكتوب صح';
  if (/email rate limit|over_email_send_rate_limit|too many/.test(m)) return 'محاولات كتير في وقت قصير — استنى شوية وحاول تاني';
  if (/signups? not allowed|signup is disabled/.test(m)) return 'التسجيل مقفول دلوقتي — كلّم خدمة العملاء';
  if (/failed to fetch|networkerror|load failed/.test(m)) return 'مفيش اتصال بالنت — جرّب تاني';
  if (/jwt|token.*expired|refresh.*token/.test(m)) return 'الجلسة انتهت — سجّل دخول تاني';
  if (/row-level security|permission denied|insufficient privilege|does not exist/.test(m)) return 'مفيش صلاحية للبيانات دي';
  if (/user is banned/.test(m)) return 'الحساب ده موقوف. كلّم خدمة العملاء';
  if (/cannot delete self/.test(m)) return 'مش ممكن تحذف حسابك انت من هنا';
  if (/new password should be different|should be different from the old/.test(m)) return 'كلمة السر الجديدة لازم تكون مختلفة عن القديمة';
  if (/for security purposes|only request this after/.test(m)) return 'استنى شوية قبل ما تطلب لينك جديد';
  if (/email link is invalid or has expired|otp_expired|token has expired|invalid or has expired/.test(m)) return 'اللينك ده انتهت صلاحيته — اطلب لينك جديد';
  if (/rate limit|rate_limit/.test(m)) return 'محاولات كتير في وقت قصير — استنى دقيقة وجرّب تاني';
  if (/navigator lock|lockmanager|lock.*timed out|timed out.*lock/.test(m)) return 'التطبيق كان مشغول لحظة — دوس «دخول» تاني';
  if (/invalid api key|no api key|invalid apikey|missing apikey/.test(m)) return 'إعدادات السيرفر مش مظبوطة — كلّم خدمة العملاء';
  if (/user not found|user_not_found/.test(m)) return 'الإيميل ده مش متسجل — اعمل «حساب جديد»';
  if (/session missing|auth session missing|session_not_found/.test(m)) return 'الجلسة انتهت — سجّل دخول تاني';
  if (/timed out|timeout|aborted|abort/.test(m)) return 'السيرفر خد وقت طويل — جرّب تاني';
  if (/unexpected_failure|database error|internal server error|bad gateway|service unavailable|gateway timeout|^5\d\d/.test(m)) return 'السيرفر مش رادّ دلوقتي — استنى دقيقة وجرّب تاني';
  if (/not allowed/.test(m)) return 'مش مسموح';
  return 'حصل خطأ — جرّب تاني';
}

// نفس رسالة الخطأ، ومعاها النص الأصلي عشان يبان في «التفاصيل» ويسهل التشخيص
function authError(err) {
  const e = new Error(arabicError(err));
  const raw = String((err && (err.message || err.error_description || err.code)) || '').trim();
  const code = String((err && (err.code || err.status || '')) || '').trim();
  e.detail = { raw: raw.slice(0, 300), code };
  try { logError(raw || e.message); } catch (e2) {}
  return e;
}

/* ---------------- بيانات الحساب (profiles) ---------------- */
function countsOf(s) {
  const t = {};
  for (const k of KINDS) { const arr = Array.isArray(s[k]) ? s[k] : []; t[k] = arr.length; }
  return t;
}

function profilePayload() {
  const s = state();
  return {
    id: session.uid,
    email: session.email || '',
    shop_name: (s.shop && s.shop.name) || '',
    meta: JSON.stringify({ shop: s.shop || {}, totals: countsOf(s), createdAt: s.createdAt || '' }),
    updated_ms: Date.now(),
    updated_at: new Date().toISOString(),
    shop_ms: Date.now(),
  };
}

async function fetchProfile(uid) {
  const { data, error } = await client().from('profiles')
    .select('id,email,shop_name,blocked,updated_ms,meta,reset_ms,shop_ms,server_touch')
    .eq('id', uid).maybeSingle();
  if (error) throw authError(error);
  return data || null;
}

async function pushProfile(payload) {
  const { data, error } = await client().from('profiles').upsert(payload, { onConflict: 'id' }).select('server_touch');
  if (error) throw authError(error);
  return data && data[0] ? data[0].server_touch : '';
}

/* ---------------- رفع السجلات ---------------- */
async function pushRecords(uid, puts, dels) {
  const rows = [];
  for (const p of puts || []) {
    rows.push({
      user_id: uid, kind: p.kind, id: p.id,
      json: JSON.stringify(p.rec),
      updated_ms: Number(p.rec && p.rec.updatedAt) || Date.now(),
      deleted: false, deleted_ms: 0,
    });
  }
  for (const d of dels || []) {
    rows.push({ user_id: uid, kind: d.kind, id: d.id, json: '{}', updated_ms: Number(d.ms) || Date.now(), deleted: true, deleted_ms: Number(d.ms) || Date.now() });
  }
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const { error } = await client().from('records').upsert(part, { onConflict: 'user_id,kind,id' });
    if (error) throw authError(error);
  }
  return rows.length;
}

/* ---------------- تنزيل السجلات ---------------- */
async function pullRecords(uid, st) {
  let q = client().from('records')
    .select('kind,id,json,updated_ms,deleted,deleted_ms,server_ms')
    .eq('user_id', uid)
    .order('server_ms', { ascending: true })
    .limit(600);
  if (st.pullAt) {
    const from = new Date(new Date(st.pullAt).getTime() - PULL_OVERLAP_MS).toISOString();
    q = q.gte('server_ms', from);
  }
  const { data, error } = await q;
  if (error) throw authError(error);
  return data || [];
}

/* ---------------- المنيو الأونلاين ---------------- */
// لينك المحل: توكن عشوائي بيتخزن على السيرفر، والزائر بيقرا بيه المنيو بس.
export async function loadMenuLink() {
  if (!isConfigured() || !session) return null;
  const { data, error } = await client().from('menu_links')
    .select('token,enabled').eq('user_id', session.uid).maybeSingle();
  if (error) throw authError(error);
  return data || null;
}

export async function saveMenuLink(token, enabled) {
  if (!session) throw new Error('مش داخل بحساب');
  const now = Date.now();
  const { error } = await client().from('menu_links')
    .upsert({ user_id: session.uid, token, enabled: !!enabled, updated_ms: now, created_ms: now }, { onConflict: 'user_id' });
  if (error) throw authError(error);
  return true;
}

export async function setMenuEnabled(enabled) {
  if (!session) throw new Error('مش داخل بحساب');
  const { error } = await client().from('menu_links')
    .update({ enabled: !!enabled, updated_ms: Date.now() }).eq('user_id', session.uid);
  if (error) throw authError(error);
  return true;
}

// حالة الطلب على السيرفر (اتقبل / اتلغى)
export async function markOnlineOrder(orderId, patch) {
  if (!isConfigured() || !session || !orderId) return false;
  const { error } = await client().from('online_orders').update(patch).eq('id', orderId);
  if (error) { console.warn('online update', error); return false; }
  return true;
}

// سحب طلبات المنيو الجديدة وتحويلها لفواتير على الجهاز
async function pullOnlineOrders(uid) {
  const { data, error } = await client().from('online_orders')
    .select('id,code,created_at,otype,table_no,customer_name,customer_phone,customer_address,note,items,total')
    .eq('user_id', uid).eq('status', 'new')
    .order('created_at', { ascending: true }).limit(50);
  if (error || !data || !data.length) return 0;
  const ids = [];
  let added = 0;
  for (const row of data) {
    const s = importOnlineOrder(row);
    if (s) added++;
    ids.push(row.id);
  }
  if (ids.length) {
    await client().from('online_orders').update({ status: 'imported' }).in('id', ids);
  }
  return added;
}

/* ---------------- استيراد بيانات النظام القديم (لقطة واحدة) ---------------- */
async function importLegacy(uid, st) {
  try {
    const { data, error } = await client().from('data_chunks').select('kind,json').eq('user_id', uid);
    if (!error && data && data.length) {
      const rows = [];
      for (const r of data) {
        let arr = null;
        try { arr = JSON.parse(r.json || '[]'); } catch (e) { arr = null; }
        if (!Array.isArray(arr)) continue;
        for (const rec of arr) {
          if (!rec || !rec.id) continue;
          rows.push({ kind: r.kind, id: rec.id, json: JSON.stringify(rec), updated_ms: stampOfRec(rec), deleted: false });
        }
      }
      if (rows.length) { mergeRemote(rows); markAllPending(); }
    }
  } catch (e) { console.warn('legacy', e); }
  st = syncStore(); st.legacy = true; saveSyncStore(st);
}

/* ---------------- المزامنة ---------------- */
export async function syncNow(opts) {
  const quiet = !!(opts && opts.quiet);
  if (!isConfigured()) { setStatus('nosetup'); return { ok: false, reason: 'nosetup' }; }
  if (!session) return { ok: false, reason: 'signedout' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setStatus('offline');
    return { ok: false, reason: 'offline' };
  }
  if (syncing) return syncing;
  if (!quiet) setStatus('syncing');
  syncing = (async () => {
    try {
      const uid = session.uid;
      let st = syncStore();
      if (st.uid !== uid) {
        st = { uid, pullAt: '', resetMs: 0, shopMs: 0, shopSig: '', legacy: false, counts: {} };
        saveSyncStore(st);
      }

      /* 1) الحساب: موقوف؟ حد مسح بياناته من جهاز تاني؟ */
      let prof = await fetchProfile(uid);
      if (prof && prof.blocked && !isAdmin()) {
        setStatus('error', 'الحساب موقوف');
        return { ok: false, reason: 'blocked' };
      }
      const serverReset = Number((prof && prof.reset_ms) || 0);
      if (serverReset > Number(st.resetMs || 0)) {
        applyReset();                       // الجهاز بيمسح نفسه زي الحساب
        st = syncStore();
        st.resetMs = serverReset; st.pullAt = ''; st.shopMs = 0; st.shopSig = JSON.stringify(state().shop || {});
        saveSyncStore(st);
        if (prof) prof.meta = '{}';
      }

      /* 2) بيانات النظام القديم مرة واحدة */
      if (!st.legacy) { await importLegacy(uid, st); st = syncStore(); }

      /* 3) بيانات المحل (اسم/عنوان/إعدادات) */
      let meta = {};
      try { meta = JSON.parse((prof && prof.meta) || '{}'); } catch (e) { meta = {}; }
      const rShop = meta.shop || {};
      const rShopMs = Number((prof && prof.shop_ms) || 0);
      let shopApplied = false;
      if (rShopMs > Number(st.shopMs || 0) && !shopEmpty(rShop)) {
        applyRemoteShop(rShop);
        st.shopMs = rShopMs;
        st.shopSig = JSON.stringify(state().shop || {});
        saveSyncStore(st);
        shopApplied = true;
      }

      /* 4) نزول اللي اتغيّر على السيرفر (قبل الرفع عشان الأحدث يكسب دايماً) */
      const rows = await pullRecords(uid, st);
      let merged = 0;
      if (rows.length) {
        merged = mergeRemote(rows) ? 1 : 0;
        let maxMs = 0;
        for (const r of rows) {
          const t = r.server_ms ? new Date(r.server_ms).getTime() : 0;
          if (t > maxMs) maxMs = t;
        }
        if (maxMs) { st = syncStore(); st.pullAt = new Date(maxMs).toISOString(); saveSyncStore(st); }
        // الشاشة المفتوحة تتحدّث فوراً (بإعادة رسم آمنة: من غير ما تلمس خانة بيتكتب فيها)
        try { refresh(); } catch (e) { console.warn(e); }
      }

      /* 4.5) طلبات المنيو الأونلاين الجديدة */
      let onlineAdded = 0;
      try { onlineAdded = await pullOnlineOrders(uid); } catch (e) { console.warn('online', e); }
      if (onlineAdded) { try { refresh(); } catch (e) { console.warn(e); } }

      /* 5) رفع اللي اتغيّر على الجهاز */
      const pend = pendingChanges();
      const sig = JSON.stringify(state().shop || {});
      // جهاز فاضي (لسه مسجلش الدخول) ما يمسحش اسم المحل اللي على السيرفر
      const shopEdited = !shopApplied && st.shopSig !== sig && !shopEmpty(state().shop || {});
      if (pend.puts.length || pend.dels.length || shopEdited || !prof) {
        await pushProfile(profilePayload());
        st = syncStore();
        st.shopSig = sig; st.shopMs = Date.now();
        saveSyncStore(st);
        if (pend.puts.length || pend.dels.length) {
          await pushRecords(uid, pend.puts, pend.dels);
          markPushed(pend.puts, pend.dels);
        }
      }

      setStatus('ok');
      return { ok: true, action: merged ? 'downloaded' : (pend.puts.length || pend.dels.length ? 'uploaded' : 'none') };
    } catch (e) {
      setStatus('error', e.message || 'خطأ');
      return { ok: false, reason: 'error', error: e };
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

export function scheduleSync(delay) {
  if (!session) return;
  clearTimeout(timer);
  timer = setTimeout(() => { syncNow({ quiet: true }); }, Math.max(400, delay == null ? 1200 : delay));
}

// بيتنادى مع كل حفظ محلي
export function markLocalChange() {
  try { localStorage.setItem('hisabatek.changedAt.v1', String(Date.now())); } catch (e) {}
  scheduleSync(1200);
}

/* ---------------- الدخول والخروج ---------------- */
export async function signIn(email, password) {
  const mail = String(email || '').trim();
  const pass = String(password || '');
  const { data, error } = await client().auth.signInWithPassword({ email: mail, password: pass });
  if (error) throw authError(error);
  remember(data.session || { user: data.user });
  const r = await syncNow();
  if (r.reason === 'blocked') {
    try { await client().auth.signOut(); } catch (e) {}
    remember(null);
    throw new Error('الحساب ده موقوف. كلّم خدمة العملاء');
  }
  return session;
}

export async function signUp(email, password) {
  const mail = String(email || '').trim();
  const pass = String(password || '');
  const { data, error } = await client().auth.signUp({ email: mail, password: pass });
  if (error) throw authError(error);
  if (!data.session) {
    throw new Error('الحساب اتعمل — افتح بريدك واضغط لينك التأكيد وبعدين ادخل.');
  }
  remember(data.session);
  await syncNow();
  return session;
}

export async function sendReset(email) {
  const mail = String(email || '').trim();
  const redirectTo = location.origin + location.pathname;
  const { error } = await client().auth.resetPasswordForEmail(mail, { redirectTo });
  if (error) throw authError(error);
  return true;
}

// كلمة سر جديدة من لينك الاستعادة (الجلسة اللي جاية من اللينك هي اللي بتسمح بالتغيير)
export async function updatePassword(pass) {
  const p = String(pass || '');
  if (p.length < 6) throw new Error('كلمة السر قصيرة — ٦ حروف أو أرقام على الأقل');
  let cur = null;
  try { const r = await client().auth.getSession(); cur = (r && r.data && r.data.session) || null; } catch (e) { cur = null; }
  if (!cur) throw new Error('اللينك ده انتهت صلاحيته — اطلب لينك جديد من «نسيت كلمة السر؟»');
  const { data, error } = await client().auth.updateUser({ password: p });
  if (error) throw authError(error);
  recovering = false;
  if (data && data.user) remember({ user: data.user, access_token: cur.access_token });
  return true;
}

export async function signOut() {
  // لازم نتأكد إن كل حاجة اترفعت قبل ما نفضّي الجهاز
  if (session) {
    const r = await syncNow({ quiet: true });
    if (!r.ok) {
      const err = new Error(r.reason === 'offline'
        ? 'مفيش نت دلوقتي. لازم اتصال بالنت مرة عشان نتأكد إن بياناتك اترفعت قبل الخروج.'
        : 'المزامنة ما نجحتش. جرّب «مزامنة الآن» وبعدها اخرج.');
      err.reason = r.reason;
      throw err;
    }
  }
  try { await client().auth.signOut(); } catch (e) {}
  remember(null);
  // نفضّي بيانات المحل من الجهاز (الترخيص بيفضل) عشان الحساب اللي بعده ما يشوفهاش
  autoBackup(true);
  replaceState({
    v: 1, createdAt: new Date().toISOString(),
    shop: {}, products: [], customers: [], suppliers: [], employees: [], sales: [],
    purchases: [], payments: [], expenses: [], orders: [], remittances: [], dayCloses: [], refunds: [],
    counters: { sale: 1, purchase: 1, order: 1 },
    license: state() && state().license,
  }, { untracked: true });
  saveSyncStore({ uid: '', pullAt: '', resetMs: 0, shopMs: 0, shopSig: '', legacy: false, counts: {} });
  return true;
}

/* ---------------- مسح بيانات الحساب (من السيرفر كمان) ---------------- */
export async function wipeAccount() {
  if (!isConfigured()) throw new Error('الحسابات مش متظبطة');
  if (!session) throw new Error('مش داخل بحساب');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('محتاج نت عشان البيانات تتمسح من حسابك على السيرفر كمان');
  }
  const uid = session.uid;
  const ms = Date.now();
  let e = (await client().from('records').delete().eq('user_id', uid)).error;
  if (e) throw authError(e);
  e = (await client().from('data_chunks').delete().eq('user_id', uid)).error;
  if (e) throw authError(e);
  const upd = await client().from('profiles')
    .update({ reset_ms: ms, meta: '{}', shop_name: '', updated_ms: ms, shop_ms: ms, updated_at: new Date(ms).toISOString() })
    .eq('id', uid).select('server_touch');
  if (upd.error) throw authError(upd.error);
  const touch = upd.data && upd.data[0] ? upd.data[0].server_touch : '';
  applyReset();
  saveSyncStore({
    uid,
    pullAt: touch || new Date(ms).toISOString(),
    resetMs: ms, shopMs: ms, shopSig: JSON.stringify(state().shop || {}),
    legacy: true, counts: {},
  });
  setStatus('ok');
  return true;
}

/* ---------------- لوحة الإدارة ---------------- */
export async function adminList() {
  if (!isAdmin()) throw new Error('مش مسموح');
  const { data, error } = await client().from('profiles')
    .select('id,email,shop_name,blocked,updated_ms,meta')
    .order('updated_ms', { ascending: false })
    .limit(300);
  if (error) throw authError(error);
  return (data || []).map((p) => {
    let meta = {};
    try { meta = JSON.parse(p.meta || '{}'); } catch (e) {}
    const totals = meta.totals || {};
    return {
      uid: p.id,
      email: p.email || '',
      shopName: p.shop_name || '',
      updatedAtMs: Number(p.updated_ms || 0),
      blocked: p.blocked === true,
      products: Number(totals.products || 0),
      sales: Number(totals.sales || 0),
    };
  });
}

export async function adminSetBlocked(uid, blocked) {
  if (!isAdmin()) throw new Error('مش مسموح');
  const { error } = await client().from('profiles').update({ blocked: !!blocked }).eq('id', uid);
  if (error) throw authError(error);
  return true;
}

// حذف حساب نهائي: بياناته وسجلاته وحساب الدخول نفسه
export async function adminDeleteAccount(uid) {
  if (!isAdmin()) throw new Error('مش مسموح');
  if (session && session.uid === uid) throw new Error('مش ممكن تحذف حسابك انت من هنا');
  const { error } = await client().rpc('delete_account', { target: uid });
  if (error) throw authError(error);
  return true;
}

/* ---------------- التشغيل ---------------- */
function startPolling() {
  if (poller) return;
  poller = setInterval(() => {
    if (!session) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    syncNow({ quiet: true });
  }, POLL_MS);
}

export function initCloud() {
  if (booted) return;
  booted = true;
  session = readJSON(AUTH_KEY, null);
  if (session && session.uid) fireAuth();
  // فاتح من لينك استعادة كلمة السر؟ Supabase بيرجع التوكن في الهاش
  try {
    const hash = String(location.hash || '');
    if (/[#&]type=recovery/.test(hash)) recovering = true;
    else if (/error_code=otp_expired|error=access_denied|error_code=.*expired/.test(hash)) {
      linkError = 'اللينك ده انتهت صلاحيته — اطلب لينك جديد من «نسيت كلمة السر؟»';
    }
  } catch (e) {}
  if (!isConfigured()) { setStatus('nosetup'); return; }

  client().auth.onAuthStateChange((evt, s) => {
    if (evt === 'PASSWORD_RECOVERY') { recovering = true; fireRecovery(); }
    if (s && s.user) remember(s);
    else if (evt === 'SIGNED_OUT') remember(null);
  });
  client().auth.getSession().then(({ data }) => {
    const s = data && data.session;
    if (s && s.user) {
      if (!session || session.uid !== s.user.id) remember(s);
      scheduleSync(600);
      startPolling();
    } else if (session) {
      remember(null);
    }
    if (recovering) fireRecovery();
  }).catch(() => { if (recovering) fireRecovery(); });

  window.addEventListener('online', () => { if (session) { setStatus('idle'); scheduleSync(400); } });
  window.addEventListener('offline', () => setStatus('offline'));
  // رجوع التطبيق للشاشة أو التركيز: نسحب كل جديد فوراً
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session) scheduleSync(400);
  });
  window.addEventListener('focus', () => { if (session) scheduleSync(600); });
  if (session) { scheduleSync(800); startPolling(); }
}
