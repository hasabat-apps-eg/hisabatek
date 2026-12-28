/* ══════════════════════════════════════════════════════════════
   الحساب والمزامنة
   • تسجيل دخول / حساب جديد بالإيميل وكلمة السر (Supabase Auth)
   • بيانات كل مستخدم في صفوف خاصة بيه في Supabase (جداول profiles و data_chunks)
     ومحمية بقواعد Row Level Security: المستخدم بيقرأ ويكتب صفوفه بس.
   • التطبيق بيفضل شغال من localStorage زي الأول (أوفلاين بالكامل)،
     والمزامنة بتحصل في الخلفية أول ما النت يرجع.
   ملاحظة: الترخيص (كود الجهاز والتجربة والتنشيط) مش بيتزامن —
   كل جهاز ليه تجربته وكوده، عشان الحساب ما يبقاش مفتاح تنشيط مشترك.
   ══════════════════════════════════════════════════════════════ */
import { state, replaceState, load } from './store.js';
import { autoBackup } from './backup.js';
import { SUPABASE } from './backend-config.js';
import { createClient } from '../vendor/supabase.js';

const AUTH_KEY = 'hisabatek.auth.v2';
const SYNC_KEY = 'hisabatek.sync.v2';
const CHANGE_KEY = 'hisabatek.changedAt.v1';
const DIRTY_KEY = 'hisabatek.dirty.v1';

const URL_ = SUPABASE.url;
const KEY = SUPABASE.anonKey;
export const ADMIN_EMAIL = String(SUPABASE.adminEmail || '').toLowerCase();

const KINDS = ['products', 'customers', 'suppliers', 'employees', 'sales', 'purchases', 'payments', 'expenses', 'orders', 'remittances', 'dayCloses', 'refunds'];
const CHUNK = 200;      // عدد السجلات في الصف الواحد

let session = null;      // { uid, email }
let sb = null;
let status = { mode: 'idle', at: 0, error: '' };  // idle | syncing | ok | offline | error | nosetup
let internalWrite = false;
let timer = null;
let syncing = null;
let booted = false;
const authListeners = new Set();
const statusListeners = new Set();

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

function syncStore() { return readJSON(SYNC_KEY, { uid: '', lastPulledAt: 0, counts: {}, mergedUid: '' }); }
function saveSyncStore(v) { writeJSON(SYNC_KEY, v); }

export function localChangedAt() { return Number(localStorage.getItem(CHANGE_KEY) || 0); }
function isDirty() { return localStorage.getItem(DIRTY_KEY) === '1'; }
function clearDirty() { try { localStorage.removeItem(DIRTY_KEY); } catch (e) {} }

export function isConfigured() { return !!(URL_ && KEY); }
export function isSignedIn() { return !!session; }
export function getSession() { return session; }
export function isAdmin() { return !!(session && session.email && session.email.toLowerCase() === ADMIN_EMAIL && ADMIN_EMAIL); }
export function onAuth(fn) { authListeners.add(fn); return () => authListeners.delete(fn); }
function fireAuth() { authListeners.forEach((fn) => { try { fn(session); } catch (e) { console.warn(e); } }); }

/* ---------------- عميل Supabase ---------------- */
function client() {
  if (!sb) {
    sb = createClient(URL_, KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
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
  if (/row-level security|permission denied|insufficient privilege/.test(m)) return 'مفيش صلاحية للبيانات دي';
  if (/user is banned/.test(m)) return 'الحساب ده موقوف. كلّم خدمة العملاء';
  return 'حصل خطأ — جرّب تاني';
}

/* ---------------- بناء اللقطة (snapshot) ---------------- */
function buildSnapshot() {
  const s = state();
  const meta = {
    shop: s.shop || {},
    counters: s.counters || {},
    v: s.v || 1,
    createdAt: s.createdAt || new Date().toISOString(),
    counts: {},
    totals: {},
  };
  const chunks = {};
  for (const k of KINDS) {
    const arr = Array.isArray(s[k]) ? s[k] : [];
    const parts = [];
    for (let i = 0; i < arr.length; i += CHUNK) parts.push(arr.slice(i, i + CHUNK));
    chunks[k] = parts;
    meta.counts[k] = parts.length;
    meta.totals[k] = arr.length;
  }
  return { meta, chunks };
}

function isRemoteEmpty(remote) {
  if (!remote) return true;
  const meta = remote.meta || {};
  const shop = meta.shop || {};
  const hasShop = !!(shop.name || shop.phone);
  const hasRows = KINDS.some((k) => (remote.chunks[k] || []).length);
  return !hasShop && !hasRows;
}

function isLocalEmpty() {
  const s = state();
  if (!s) return true;
  if (s.shop && (s.shop.name || s.shop.phone)) return false;
  return KINDS.every((k) => !Array.isArray(s[k]) || s[k].length === 0);
}

/* ---------------- رفع البيانات ---------------- */
async function push() {
  const snap = buildSnapshot();
  const st = syncStore();
  st.counts = st.counts || {};
  const uid = session.uid;
  const now = Date.now();

  const prof = {
    id: uid,
    email: session.email || '',
    shop_name: (state().shop && state().shop.name) || '',
    meta: JSON.stringify(snap.meta),
    updated_ms: now,
    updated_at: new Date(now).toISOString(),
  };
  const { error: pe } = await client().from('profiles').upsert(prof, { onConflict: 'id' });
  if (pe) throw new Error(arabicError(pe));

  const rows = [];
  const newCounts = {};
  for (const k of KINDS) {
    const parts = snap.chunks[k];
    newCounts[k] = parts.length;
    for (let i = 0; i < parts.length; i++) {
      rows.push({ user_id: uid, kind: k, idx: i, json: JSON.stringify(parts[i]), n: parts[i].length });
    }
  }
  if (rows.length) {
    const { error } = await client().from('data_chunks').upsert(rows, { onConflict: 'user_id,kind,idx' });
    if (error) throw new Error(arabicError(error));
  }
  // صفوف زيادة من رفع قديم (البيانات قلّت)
  for (const k of KINDS) {
    const before = Number(st.counts[k] || 0);
    const after = newCounts[k];
    if (before > after) {
      const { error } = await client().from('data_chunks').delete()
        .eq('user_id', uid).eq('kind', k).gte('idx', after);
      if (error) throw new Error(arabicError(error));
    }
  }

  clearDirty();
  st.counts = newCounts;
  st.uid = uid;
  st.lastPulledAt = now;
  st.mergedUid = uid;
  saveSyncStore(st);
  return now;
}

/* ---------------- تنزيل البيانات ---------------- */
async function pull() {
  const uid = session.uid;
  const [{ data: prof, error: pe }, { data: rows, error: ce }] = await Promise.all([
    client().from('profiles').select('id,email,shop_name,blocked,updated_ms,meta').eq('id', uid).maybeSingle(),
    client().from('data_chunks').select('kind,idx,json').eq('user_id', uid),
  ]);
  if (pe) throw new Error(arabicError(pe));
  if (ce) throw new Error(arabicError(ce));
  if (!prof) return null;
  let meta = {};
  try { meta = JSON.parse(prof.meta || '{}'); } catch (e) { meta = {}; }
  meta = Object.assign({ shop: {}, counters: {}, counts: {}, totals: {}, createdAt: '' }, meta);
  const chunks = {};
  for (const k of KINDS) chunks[k] = [];
  const seen = {};
  for (const r of rows || []) {
    const k = r.kind;
    if (!chunks[k]) chunks[k] = [];
    if (seen[k] === undefined) seen[k] = 0;
    try {
      const arr = JSON.parse(r.json || '[]');
      chunks[k].push(...arr);
    } catch (e) { console.warn('chunk', e); }
  }
  return {
    meta,
    chunks,
    updatedAtMs: Number(prof.updated_ms || 0),
    email: prof.email || '',
    shopName: prof.shop_name || '',
    blocked: prof.blocked === true,
  };
}

/* ---------------- تحويل البيانات لجوه التطبيق ---------------- */
function stateFrom(remote) {
  const cur = state();
  const next = {
    v: 1,
    createdAt: remote.meta.createdAt || new Date().toISOString(),
    shop: remote.meta.shop || {},
    counters: remote.meta.counters || {},
    // الترخيص ملك الجهاز: بيتنقل زي ما هو ومش بيتزامن
    license: (cur && cur.license) || { deviceId: '', trialStart: null, activatedUntil: null, code: '' },
  };
  for (const k of KINDS) next[k] = Array.isArray(remote.chunks[k]) ? remote.chunks[k] : [];
  return next;
}

function applyRemote(remote) {
  internalWrite = true;
  try {
    autoBackup(true);           // نسخة أمان على الجهاز قبل أي استبدال
    replaceState(stateFrom(remote));
    load();
  } finally {
    internalWrite = false;
  }
  clearDirty();
  const st = syncStore();
  st.lastPulledAt = remote.updatedAtMs || Date.now();
  st.uid = session.uid;
  st.mergedUid = session.uid;
  st.counts = remote.meta.counts || {};
  saveSyncStore(st);
}

/* ---------------- دمج أول دخول ---------------- */
function stampOf(item) {
  if (!item || typeof item !== 'object') return 0;
  const t = item.updatedAt || item.at || item.createdAt || item.date || '';
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? ms : 0;
}
function mergeArrays(a, b) {
  const out = [];
  const seen = new Map();
  for (const item of a || []) {
    const key = item && item.id ? item.id : 'x' + out.length;
    seen.set(key, out.length);
    out.push(item);
  }
  for (const item of b || []) {
    const key = item && item.id ? item.id : null;
    if (key && seen.has(key)) {
      const at = seen.get(key);
      if (stampOf(item) > stampOf(out[at])) out[at] = item;
    } else {
      out.push(item);
      if (key) seen.set(key, out.length - 1);
    }
  }
  return out;
}
function mergeShop(local, remote) {
  const out = Object.assign({}, local || {});
  const r = remote || {};
  for (const key of Object.keys(r)) {
    const rv = r[key];
    const lv = out[key];
    const emptyLocal = lv === undefined || lv === '' || lv === null || (Array.isArray(lv) && !lv.length);
    if (emptyLocal && rv !== '' && rv !== null && rv !== undefined) out[key] = rv;
  }
  return out;
}
function localStateCopy() {
  const s = state();
  const copy = {
    v: 1,
    createdAt: s.createdAt || new Date().toISOString(),
    shop: s.shop,
    counters: s.counters,
    license: s.license,
  };
  for (const k of KINDS) copy[k] = s[k] || [];
  return copy;
}

/* ---------------- المزامنة ---------------- */
export async function syncNow(opts) {
  const quiet = !!(opts && opts.quiet);
  if (!isConfigured()) { setStatus('nosetup'); return { ok: false, reason: 'nosetup' }; }
  if (!session) return { ok: false, reason: 'signedout' };
  if (syncing) return syncing;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setStatus('offline');
    return { ok: false, reason: 'offline' };
  }
  if (!quiet) setStatus('syncing');
  syncing = (async () => {
    try {
      const uid = session.uid;
      const st = syncStore();
      if (st.uid !== uid) {
        st.uid = uid; st.lastPulledAt = 0; st.counts = {}; st.mergedUid = '';
        saveSyncStore(st);
      }
      const remote = await pull();
      if (remote && remote.blocked && !isAdmin()) {
        setStatus('error', 'الحساب موقوف');
        return { ok: false, reason: 'blocked' };
      }
      if (!remote || isRemoteEmpty(remote)) {
        // حساب جديد (أو الحساب لسه فاضي): بيانات الجهاز هي اللي تترفع
        await push();
        setStatus('ok');
        return { ok: true, action: 'created' };
      }
      if (isLocalEmpty()) {
        applyRemote(remote);
        setStatus('ok');
        return { ok: true, action: 'downloaded' };
      }
      const changed = localChangedAt();
      if (!st.mergedUid || st.mergedUid !== uid) {
        // أول دخول على الجهاز ده: ندمج الاتنين بدل ما نستبدل
        const local = localStateCopy();
        const next = stateFrom(remote);
        next.shop = mergeShop(local.shop, remote.meta.shop);
        const rc = remote.meta.counters || {};
        next.counters = {
          sale: Math.max(Number(local.counters.sale || 1), Number(rc.sale || 1)),
          purchase: Math.max(Number(local.counters.purchase || 1), Number(rc.purchase || 1)),
          order: Math.max(Number(local.counters.order || 1), Number(rc.order || 1)),
        };
        for (const k of KINDS) next[k] = mergeArrays(local[k], next[k]);
        internalWrite = true;
        try { autoBackup(true); replaceState(next); load(); } finally { internalWrite = false; }
        await push();
        setStatus('ok');
        return { ok: true, action: 'merged' };
      }
      if (isDirty() || changed > remote.updatedAtMs) {
        await push();
        setStatus('ok');
        return { ok: true, action: 'uploaded' };
      }
      if (remote.updatedAtMs > st.lastPulledAt) {
        applyRemote(remote);
        setStatus('ok');
        return { ok: true, action: 'downloaded' };
      }
      setStatus('ok');
      return { ok: true, action: 'none' };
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
  timer = setTimeout(() => { syncNow({ quiet: true }); }, Math.max(500, delay == null ? 2500 : delay));
}

// بيتنادى مع كل حفظ محلي
export function markLocalChange() {
  if (internalWrite) return;
  try { localStorage.setItem(CHANGE_KEY, String(Date.now())); localStorage.setItem(DIRTY_KEY, '1'); } catch (e) {}
  scheduleSync(2500);
}

/* ---------------- الدخول والخروج ---------------- */
export async function signIn(email, password) {
  const mail = String(email || '').trim();
  const pass = String(password || '');
  const { data, error } = await client().auth.signInWithPassword({ email: mail, password: pass });
  if (error) throw new Error(arabicError(error));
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
  if (error) throw new Error(arabicError(error));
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
  if (error) throw new Error(arabicError(error));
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
  internalWrite = true;
  try {
    const s = state();
    autoBackup(true);
    replaceState({
      v: 1, createdAt: new Date().toISOString(),
      shop: {}, products: [], customers: [], suppliers: [], employees: [], sales: [],
      purchases: [], payments: [], expenses: [], orders: [], remittances: [], dayCloses: [], refunds: [],
      counters: { sale: 1, purchase: 1, order: 1 },
      license: s && s.license,
    });
    load();
  } finally { internalWrite = false; }
  try { localStorage.setItem(CHANGE_KEY, '0'); } catch (e) {}
  clearDirty();
  saveSyncStore({ uid: '', lastPulledAt: 0, counts: {}, mergedUid: '' });
  return true;
}

/* ---------------- لوحة الإدارة ---------------- */
export async function adminList() {
  if (!isAdmin()) throw new Error('مش مسموح');
  const { data, error } = await client().from('profiles')
    .select('id,email,shop_name,blocked,updated_ms,meta')
    .order('updated_ms', { ascending: false })
    .limit(300);
  if (error) throw new Error(arabicError(error));
  return (data || []).map((p) => {
    let meta = {};
    try { meta = JSON.parse(p.meta || '{}'); } catch (e) {}
    const totals = meta.totals || meta.counts || {};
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
  if (error) throw new Error(arabicError(error));
  return true;
}

/* ---------------- التشغيل ---------------- */
export function initCloud() {
  if (booted) return;
  booted = true;
  session = readJSON(AUTH_KEY, null);
  if (session && session.uid) fireAuth();
  if (!isConfigured()) { setStatus('nosetup'); return; }

  client().auth.onAuthStateChange((evt, s) => {
    if (s && s.user) remember(s);
    else if (evt === 'SIGNED_OUT') remember(null);
  });
  client().auth.getSession().then(({ data }) => {
    const s = data && data.session;
    if (s && s.user) {
      if (!session || session.uid !== s.user.id) remember(s);
      scheduleSync(1500);
    } else if (session) {
      remember(null);
    }
  }).catch(() => {});

  window.addEventListener('online', () => { if (session) scheduleSync(1200); });
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session) scheduleSync(1500);
  });
  setInterval(() => {
    if (session && navigator.onLine !== false && (isDirty() || localChangedAt() > syncStore().lastPulledAt)) syncNow({ quiet: true });
  }, 120000);
  if (session) scheduleSync(2500);
}
