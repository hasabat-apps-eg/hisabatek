// التحديثات: مقارنة النسخة المثبتة بـ version.json — وبيعمل fail-open دايمًا
import { APP_VERSION, VERSION_URL, OWNER_CONTACT } from './config.js';
import { prefs, setPref } from './store.js';

const cmp = (a, b) => {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
};

export async function fetchVersion() {
  try {
    const url = new URL(VERSION_URL, location.href);
    url.searchParams.set('t', String(Math.floor(Date.now() / 600000)));
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    if (!j || !j.version) return null;
    setPref('versionInfo', { version: j.version, buildDate: j.buildDate || '', notes: j.notes || '', apkUrl: j.apkUrl || '', at: new Date().toISOString() });
    return j;
  } catch {
    return null; // من غير نت: مفيش تحديث، والتطبيق بيكمل عادي
  }
}

export function installedVersion() { return APP_VERSION; }

export async function checkUpdate() {
  const j = await fetchVersion();
  if (!j) return null;
  if (cmp(j.version, APP_VERSION) <= 0) return null;
  return {
    version: j.version,
    buildDate: j.buildDate || '',
    notes: j.notes || '',
    apkUrl: j.apkUrl || '',
    whatsapp: OWNER_CONTACT ? `https://wa.me/${String(OWNER_CONTACT).replace(/[^\d]/g, '')}` : '',
  };
}
