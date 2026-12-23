// فحص الإلغاء الأونلاين — مرة كل 24 ساعة، وبيعمل fail-open دايمًا
import { state, prefs, setPref } from './store.js';
import { LICENSE_ENDPOINT, LICENSE_LIST_URL } from './config.js';

const DAY = 86400000;

const norm = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

export function isRevoked(list, L = state().license || {}) {
  if (!list) return false;
  const dev = norm(L.deviceId);
  const code = norm(L.code);
  const devs = (list.revoked || []).map(norm);
  const codes = (list.revokedCodes || []).map(norm);
  return (dev && devs.includes(dev)) || (code && codes.includes(code));
}

async function withTimeout(p, ms = 6000) {
  let t;
  const timeout = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); });
  try { return await Promise.race([p, timeout]); } finally { clearTimeout(t); }
}

async function fetchList() {
  const L = state().license || {};
  if (LICENSE_ENDPOINT) {
    const r = await withTimeout(fetch(LICENSE_ENDPOINT, {
      method: 'POST', cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ device: L.deviceId, code: L.code || '' }),
    }));
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    return j && j.revoked ? { revoked: [L.deviceId] } : { revoked: [] };
  }
  const url = new URL(LICENSE_LIST_URL, location.href);
  url.searchParams.set('t', String(Math.floor(Date.now() / 60000)));
  const r = await withTimeout(fetch(url, { cache: 'no-store' }));
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  if (!j || (!Array.isArray(j.revoked) && !Array.isArray(j.revokedCodes))) throw new Error('bad list');
  return { revoked: j.revoked || [], revokedCodes: j.revokedCodes || [] };
}

// بيرجّع {revoked:bool, checked:bool} — أي مشكلة في الشبكة = مش ملغي (fail-open)
export async function checkRevoked({ force = false } = {}) {
  const cached = prefs().revokedList;
  if (cached && isRevoked(cached)) return { revoked: true, checked: true };
  const last = Number(prefs().revokeCheckedAt || 0);
  if (!force && last && Date.now() - last < DAY) return { revoked: false, checked: false };
  try {
    const list = await fetchList();
    setPref('revokedList', list);
    setPref('revokeCheckedAt', Date.now());
    return { revoked: isRevoked(list), checked: true };
  } catch (e) {
    // فشل الشبكة أو السيرفر: التطبيق يكمل شغل عادي
    console.warn('license check skipped', e && e.message);
    return { revoked: false, checked: false, error: true };
  }
}
