/* ══════════════════════════════════════════════════════════════
   الحساب والمزامنة
   • تسجيل دخول / حساب جديد بالإيميل وكلمة السر (Firebase Auth)
   • بيانات كل مستخدم في Firestore في مكان خاص بيه لوحده
   • التطبيق بيفضل شغال من localStorage زي الأول (أوفلاين بالكامل)،
     والمزامنة بتحصل في الخلفية أول ما النت يرجع
   ملاحظة: الترخيص (كود الجهاز والتجربة والتنشيط) مش بيتزامن —
   كل جهاز ليه تجربته وكوده، عشان الحساب ما يبقاش مفتاح تنشيط مشترك.
   ══════════════════════════════════════════════════════════════ */
import { state, replaceState, load } from './store.js';
import { autoBackup } from './backup.js';
import { FIREBASE } from './firebase-config.js';

const AUTH_KEY = 'hisabatek.auth.v1';
const SYNC_KEY = 'hisabatek.sync.v1';
const CHANGE_KEY = 'hisabatek.changedAt.v1';
const DIRTY_KEY = 'hisabatek.dirty.v1';

const API_KEY = FIREBASE.apiKey;
const PROJECT = FIREBASE.projectId;
export const ADMIN_EMAIL = String(FIREBASE.adminEmail || '').toLowerCase();

const KINDS = ['products', 'customers', 'suppliers', 'employees', 'sales', 'purchases', 'payments', 'expenses', 'orders', 'remittances', 'dayCloses', 'refunds'];
const CHUNK = 200;      // عدد السجلات في المستند الواحد (Firestore أقصى حجم للمستند 1 ميجا)
const BATCH = 350;      // أقصى عدد كتابات في الطلب الواحد

let session = null;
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

function syncStore() { return readJSON(SYNC_KEY, { uid: '', lastPulledAt: 0, hashes: {}, counts: {}, mergedUid: '' }); }
function saveSyncStore(v) { writeJSON(SYNC_KEY, v); }

export function localChangedAt() { return Number(localStorage.getItem(CHANGE_KEY) || 0); }
function isDirty() { return localStorage.getItem(DIRTY_KEY) === '1'; }
function clearDirty() { try { localStorage.removeItem(DIRTY_KEY); } catch (e) {} }

export function isConfigured() { return !!(API_KEY && PROJECT); }
export function isSignedIn() { return !!session; }
export function getSession() { return session; }
export function isAdmin() { return !!(session && session.email && session.email.toLowerCase() === ADMIN_EMAIL && ADMIN_EMAIL); }
export function onAuth(fn) { authListeners.add(fn); return () => authListeners.delete(fn); }
function fireAuth() { authListeners.forEach((fn) => { try { fn(session); } catch (e) { console.warn(e); } }); }

/* ---------------- رسائل الأخطاء بالعربي ---------------- */
function arabicError(code) {
  const map = {
    EMAIL_EXISTS: 'الإيميل ده متسجل قبل كده — جرّب تدخل بيه',
    EMAIL_NOT_FOUND: 'مفيش حساب بالإيميل ده',
    INVALID_PASSWORD: 'كلمة السر غلط',
    INVALID_LOGIN_CREDENTIALS: 'الإيميل أو كلمة السر غلط',
    INVALID_EMAIL: 'الإيميل مش مكتوب صح',
    MISSING_EMAIL: 'اكتب الإيميل',
    MISSING_PASSWORD: 'اكتب كلمة السر',
    WEAK_PASSWORD: 'كلمة السر ضعيفة — ٦ حروف أو أرقام على الأقل',
    PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'كلمة السر ضعيفة — ٦ حروف أو أرقام على الأقل',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'محاولات كتير في وقت قصير — استنى شوية وحاول تاني',
    USER_DISABLED: 'الحساب ده موقوف. كلّم خدمة العملاء',
    OPERATION_NOT_ALLOWED: 'تسجيل الدخول بالإيميل مش مفعّل في المشروع',
    TOKEN_EXPIRED: 'الجلسة انتهت — سجّل دخول تاني',
    INVALID_REFRESH_TOKEN: 'الجلسة انتهت — سجّل دخول تاني',
    INVALID_ID_TOKEN: 'الجلسة انتهت — سجّل دخول تاني',
    PERMISSION_DENIED: 'مفيش صلاحية للبيانات دي',
  };
  return map[code] || 'حصل خطأ في الاتصال — جرّب تاني';
}

async function idt(method, body) {
  if (!isConfigured()) throw new Error('الحسابات لسه مش متظبطة');
  let r;
  try {
    r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${API_KEY}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error('مفيش اتصال بالنت — جرّب تاني');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = (j && j.error && j.error.message) || 'UNKNOWN';
    const err = new Error(arabicError(code));
    err.code = code;
    throw err;
  }
  return j;
}

/* ---------------- الجلسة ---------------- */
function setSession(j) {
  session = {
    uid: j.localId || j.user_id || (session && session.uid),
    email: j.email || (session && session.email) || '',
    idToken: j.idToken || j.id_token,
    refreshToken: j.refreshToken || j.refresh_token,
    expiresAt: Date.now() + (Number(j.expiresIn || j.expires_in || 3600) - 60) * 1000,
  };
  writeJSON(AUTH_KEY, session);
  fireAuth();
  return session;
}

function clearSession() {
  session = null;
  try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
  fireAuth();
}

async function ensureToken() {
  if (!session) throw new Error('لازم تدخل الأول');
  if (session.expiresAt > Date.now() + 5000) return session.idToken;
  let r;
  try {
    r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken),
    });
  } catch (e) { throw new Error('مفيش اتصال بالنت'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const code = (j && j.error && (j.error.message || j.error.status)) || 'INVALID_REFRESH_TOKEN';
    if (/TOKEN|USER_DISABLED|INVALID_REFRESH/i.test(String(code))) { clearSession(); }
    const err = new Error(arabicError(String(code).replace('auth/', '')));
    err.code = code;
    throw err;
  }
  setSession(j);
  return session.idToken;
}

/* ---------------- Firestore عبر REST ---------------- */
const DOC_ROOT = () => `projects/${PROJECT}/databases/(default)/documents`;
const FS = () => `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const userPath = (uid) => `${DOC_ROOT()}/users/${uid}`;
const chunkPath = (uid, kind, i) => `${userPath(uid)}/chunks/${kind}_${i}`;

const sv = (s) => ({ stringValue: String(s == null ? '' : s) });
const iv = (n) => ({ integerValue: String(Math.round(Number(n) || 0)) });
const bv = (b) => ({ booleanValue: !!b });
const fv = (field) => {
  if (!field) return undefined;
  if (field.stringValue !== undefined) return field.stringValue;
  if (field.integerValue !== undefined) return Number(field.integerValue);
  if (field.doubleValue !== undefined) return Number(field.doubleValue);
  if (field.booleanValue !== undefined) return field.booleanValue;
  if (field.timestampValue !== undefined) return field.timestampValue;
  return undefined;
};

async function fsHeaders() {
  const token = await ensureToken();
  return { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token };
}

async function fsGet(path) {
  const r = await fetch(`${FS()}/${path.replace(DOC_ROOT() + '/', '')}`, { headers: await fsHeaders() });
  if (r.status === 404) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const st = (j && j.error && j.error.status) || 'ERROR';
    const err = new Error(arabicError(st));
    err.code = st;
    throw err;
  }
  return j;
}

async function fsCommit(writes) {
  if (!writes.length) return;
  for (let i = 0; i < writes.length; i += BATCH) {
    const part = writes.slice(i, i + BATCH);
    const r = await fetch(`${FS()}:commit`, { method: 'POST', headers: await fsHeaders(), body: JSON.stringify({ writes: part }) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const st = (j && j.error && j.error.status) || 'ERROR';
      const err = new Error(arabicError(st));
      err.code = st;
      throw err;
    }
  }
}

async function fsBatchGet(paths) {
  const out = {};
  for (let i = 0; i < paths.length; i += 100) {
    const part = paths.slice(i, i + 100);
    const r = await fetch(`${FS()}:batchGet`, { method: 'POST', headers: await fsHeaders(), body: JSON.stringify({ documents: part }) });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const st = (j && j.error && j.error.status) || 'ERROR';
      const err = new Error(arabicError(st));
      err.code = st;
      throw err;
    }
    const arr = await r.json();
    for (const item of arr || []) {
      if (item.found && item.found.name) out[item.found.name] = item.found;
    }
  }
  return out;
}

/* ---------------- بناء اللقطة (snapshot) ---------------- */
function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 0x01000193) >>> 0; }
  return h.toString(36) + ':' + s.length;
}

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

function isLocalEmpty() {
  const s = state();
  if (!s) return true;
  if (s.shop && (s.shop.name || s.shop.phone)) return false;
  return KINDS.every((k) => !Array.isArray(s[k]) || s[k].length === 0);
}

/* ---------------- رفع البيانات ---------------- */
async function push(create) {
  const snap = buildSnapshot();
  const st = syncStore();
  st.hashes = st.hashes || {};
  st.counts = st.counts || {};
  const writes = [];
  const now = Date.now();
  const uid = session.uid;

  const metaFields = {
    json: sv(JSON.stringify(snap.meta)),
    updatedAtMs: iv(now),
    email: sv(session.email || ''),
    shopName: sv((state().shop && state().shop.name) || ''),
  };
  const metaMask = ['json', 'updatedAtMs', 'email', 'shopName'];
  if (create) { metaFields.blocked = bv(false); metaMask.push('blocked'); }
  writes.push({
    update: { name: userPath(uid), fields: metaFields },
    updateMask: { fieldPaths: metaMask },
  });

  const newCounts = {};
  for (const k of KINDS) {
    const parts = snap.chunks[k];
    newCounts[k] = parts.length;
    for (let i = 0; i < parts.length; i++) {
      const json = JSON.stringify(parts[i]);
      const h = hashStr(json);
      const key = `${k}_${i}`;
      if (st.hashes[key] === h) continue;
      writes.push({
        update: { name: chunkPath(uid, k, i), fields: { json: sv(json), n: iv(parts[i].length) } },
        updateMask: { fieldPaths: ['json', 'n'] },
      });
      st.hashes[key] = h;
    }
    // مستندات زيادة من رفع قديم (البيانات قلّت أو اتقسمت بشكل مختلف)
    const before = Number(st.counts[k] || 0);
    for (let i = parts.length; i < before; i++) {
      writes.push({ delete: chunkPath(uid, k, i) });
      delete st.hashes[`${k}_${i}`];
    }
  }

  await fsCommit(writes);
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
  const doc = await fsGet(userPath(uid));
  if (!doc || !doc.fields || !doc.fields.json) return null;
  const meta = JSON.parse(fv(doc.fields.json) || '{}');
  const counts = meta.counts || {};
  const paths = [];
  const wanted = [];
  for (const k of KINDS) {
    const c = Number(counts[k] || 0);
    for (let i = 0; i < c; i++) { paths.push(chunkPath(uid, k, i)); wanted.push({ k, i }); }
  }
  const found = paths.length ? await fsBatchGet(paths) : {};
  const chunks = {};
  for (const k of KINDS) chunks[k] = [];
  for (let idx = 0; idx < paths.length; idx++) {
    const hit = found[paths[idx]];
    if (!hit || !hit.fields || !hit.fields.json) continue;
    try { chunks[wanted[idx].k].push(...JSON.parse(fv(hit.fields.json) || '[]')); } catch (e) { console.warn('chunk', e); }
  }
  return {
    meta,
    chunks,
    updatedAtMs: Number(fv(doc.fields.updatedAtMs) || 0),
    email: fv(doc.fields.email) || '',
    shopName: fv(doc.fields.shopName) || '',
    blocked: fv(doc.fields.blocked) === true,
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
  st.hashes = {};
  saveSyncStore(st);
}

/* ---------------- دمج أول دخول (جهاز فيه بيانات + حساب فيه بيانات) ---------------- */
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
    const rv2 = r[key];
    const lv = out[key];
    const emptyLocal = lv === undefined || lv === '' || lv === null || (Array.isArray(lv) && !lv.length);
    if (emptyLocal && rv2 !== '' && rv2 !== null && rv2 !== undefined) out[key] = rv2;
  }
  return out;
}

function mergeStates() {
  const s = state();
  const merged = {
    v: 1,
    createdAt: s.createdAt || new Date().toISOString(),
    shop: s.shop,
    counters: s.counters,
    license: s.license,
  };
  for (const k of KINDS) merged[k] = s[k] || [];
  return merged;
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
        st.uid = uid; st.lastPulledAt = 0; st.hashes = {}; st.counts = {}; st.mergedUid = '';
        saveSyncStore(st);
      }
      const remote = await pull();
      if (remote && remote.blocked && !isAdmin()) {
        setStatus('error', 'الحساب موقوف');
        return { ok: false, reason: 'blocked' };
      }
      if (!remote) {
        await push(true);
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
        const local = mergeStates();
        const next = stateFrom(remote);
        next.shop = mergeShop(local.shop, remote.meta.shop);
        next.counters = {
          sale: Math.max(Number(local.counters.sale || 1), Number(remote.meta.counters.sale || 1)),
          purchase: Math.max(Number(local.counters.purchase || 1), Number(remote.meta.counters.purchase || 1)),
          order: Math.max(Number(local.counters.order || 1), Number(remote.meta.counters.order || 1)),
        };
        for (const k of KINDS) next[k] = mergeArrays(local[k], next[k]);
        internalWrite = true;
        try { autoBackup(true); replaceState(next); load(); } finally { internalWrite = false; }
        await push(false);
        setStatus('ok');
        return { ok: true, action: 'merged' };
      }
      if (isDirty() || changed > remote.updatedAtMs) {
        await push(false);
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
  const j = await idt('signInWithPassword', { email: String(email || '').trim(), password: String(password || ''), returnSecureToken: true });
  setSession(j);
  const r = await syncNow();
  if (r.reason === 'blocked') { clearSession(); throw new Error('الحساب ده موقوف. كلّم خدمة العملاء'); }
  return session;
}

export async function signUp(email, password) {
  const j = await idt('signUp', { email: String(email || '').trim(), password: String(password || ''), returnSecureToken: true });
  setSession(j);
  await syncNow();
  return session;
}

export async function sendReset(email) {
  await idt('sendOobCode', { requestType: 'PASSWORD_RESET', email: String(email || '').trim() });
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
  clearSession();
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
  saveSyncStore({ uid: '', lastPulledAt: 0, hashes: {}, counts: {}, mergedUid: '' });
  return true;
}

/* ---------------- لوحة الإدارة ---------------- */
export async function adminList() {
  if (!isAdmin()) throw new Error('مش مسموح');
  const headers = await fsHeaders();
  const r = await fetch(`${FS()}:runQuery`, {
    method: 'POST', headers,
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'users' }],
        orderBy: [{ field: { fieldPath: 'updatedAtMs' }, direction: 'DESCENDING' }],
        limit: 300,
      },
    }),
  });
  const j = await r.json().catch(() => []);
  if (!r.ok) {
    const st = (j && j.error && j.error.status) || 'ERROR';
    const err = new Error(arabicError(st));
    err.code = st;
    throw err;
  }
  const rows = [];
  for (const item of Array.isArray(j) ? j : []) {
    if (!item.document || !item.document.fields) continue;
    const f = item.document.fields;
    let meta = {};
    try { meta = JSON.parse(fv(f.json) || '{}'); } catch (e) {}
    const totals = meta.totals || meta.counts || {};
    rows.push({
      uid: (item.document.name || '').split('/').pop(),
      email: fv(f.email) || '',
      shopName: fv(f.shopName) || '',
      updatedAtMs: Number(fv(f.updatedAtMs) || 0),
      blocked: fv(f.blocked) === true,
      products: Number(totals.products || 0),
      sales: Number(totals.sales || 0),
    });
  }
  return rows;
}

export async function adminSetBlocked(uid, blocked) {
  if (!isAdmin()) throw new Error('مش مسموح');
  await fsCommit([{
    update: { name: userPath(uid), fields: { blocked: bv(!!blocked) } },
    updateMask: { fieldPaths: ['blocked'] },
  }]);
}

/* ---------------- التشغيل ---------------- */
export function initCloud() {
  if (booted) return;
  booted = true;
  session = readJSON(AUTH_KEY, null);
  if (session && session.expiresAt) fireAuth();
  window.addEventListener('online', () => { if (session) scheduleSync(1200); });
  window.addEventListener('offline', () => setStatus('offline'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session) scheduleSync(1500);
  });
  setInterval(() => {
    if (session && navigator.onLine !== false && localChangedAt() > syncStore().lastPulledAt) syncNow({ quiet: true });
  }, 120000);
  if (session) scheduleSync(2500);
  if (!isConfigured()) setStatus('nosetup');
}
