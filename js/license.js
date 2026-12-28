// الترخيص: تجربة 7 أيام + كود تنشيط موقّع يعمل بدون إنترنت
import { state, save } from './store.js';
import { isAdmin } from './cloud.js';

// سر التوقيع — لازم يطابق SECRET في tools/gen-activation.mjs
const SECRET = 'hsb.v1.7Qm4xR9tK2pL8vN3wZ6yB1cD5fG0hJ';
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford (بدون I L O U)
const EPOCH_DAYS = Date.UTC(2025, 0, 1) / 86400000;
const TRIAL_DAYS = 7;

const enc = new TextEncoder();

function b32encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function b32decode(str) {
  const clean = String(str).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}
async function hmac(bytes) {
  const key = await crypto.subtle.importKey('raw', enc.encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
}

export function newDeviceId() {
  const rnd = crypto.getRandomValues(new Uint8Array(5));
  const s = b32encode(rnd).slice(0, 8);
  return s.slice(0, 4) + '-' + s.slice(4, 8);
}

export function ensureLicense() {
  const L = state().license;
  if (!L.deviceId) L.deviceId = newDeviceId();
  if (!L.trialStart) L.trialStart = new Date().toISOString();
  save();
  return L;
}

export function daysLeftInTrial() {
  const L = state().license;
  if (!L.trialStart) return TRIAL_DAYS;
  const start = new Date(L.trialStart);
  const end = new Date(start.getTime() + TRIAL_DAYS * 86400000);
  const ms = end - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

export function licenseStatus() {
  const L = state().license || {};
  const now = Date.now();
  // حساب المالك (adminEmail) مفعّل على طول: من غير تجربة ولا كود، على أي جهاز يسجّل عليه
  if (isAdmin()) return { mode: 'owner', daysLeft: 0, deviceId: L.deviceId };
  if (L.activatedUntil) {
    const until = new Date(L.activatedUntil).getTime();
    if (until > now) {
      return { mode: 'active', until: L.activatedUntil, daysLeft: Math.ceil((until - now) / 86400000), deviceId: L.deviceId };
    }
    return { mode: 'expired', expiredOn: L.activatedUntil, daysLeft: 0, deviceId: L.deviceId };
  }
  const left = daysLeftInTrial();
  return { mode: left > 0 ? 'trial' : 'expired', daysLeft: left, deviceId: L.deviceId };
}

export function normalizeCode(input) {
  return String(input || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

export function prettyCode(input) {
  const s = normalizeCode(input);
  return s.replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

export async function verifyCode(input) {
  const s = normalizeCode(input);
  if (s.length !== 20) return { ok: false, error: 'الكود لازم يكون 20 حرف' };
  const payload = b32decode(s.slice(0, 12));
  const sig = b32decode(s.slice(12, 20));
  if (!payload || payload.length < 7 || !sig || sig.length < 5) return { ok: false, error: 'الكود مش مقروء' };
  if (payload[0] !== 1) return { ok: false, error: 'إصدار كود غير معروف' };
  const devId = state().license.deviceId || '';
  const devHash = await sha256(enc.encode(devId));
  if (payload[1] !== devHash[0] || payload[2] !== devHash[1] || payload[3] !== devHash[2]) {
    return { ok: false, error: 'الكود ده مش للجهاز ده' };
  }
  const days = (payload[4] << 8) | payload[5];
  const expiry = new Date((EPOCH_DAYS + days) * 86400000);
  if (expiry.getTime() < Date.now()) return { ok: false, error: 'الكود منتهي الصلاحية' };
  const mac = await hmac(payload.slice(0, 7));
  let diff = 0;
  for (let i = 0; i < 5; i++) diff |= mac[i] ^ sig[i];
  if (diff !== 0) return { ok: false, error: 'الكود غير صحيح' };
  return { ok: true, until: expiry.toISOString(), tier: payload[6] };
}

export async function activate(input) {
  const res = await verifyCode(input);
  if (!res.ok) return res;
  const L = state().license;
  L.activatedUntil = res.until;
  L.code = prettyCode(input);
  save();
  return res;
}

// لأغراض الاختبار فقط: توليد كود داخل الصفحة (المولّد الحقيقي في tools/)
export async function _makeCodeForDevice(deviceId, expiryDate, tier = 1) {
  const devHash = await sha256(enc.encode(deviceId));
  const days = Math.round(new Date(expiryDate).getTime() / 86400000 - EPOCH_DAYS);
  const payload = new Uint8Array([1, devHash[0], devHash[1], devHash[2], (days >> 8) & 255, days & 255, tier]);
  const mac = await hmac(payload);
  return prettyCode(b32encode(payload) + b32encode(mac.slice(0, 5)));
}

export { TRIAL_DAYS };
