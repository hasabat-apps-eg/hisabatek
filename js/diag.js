// التشخيص: معلومات بسيطة تظهر في الإعدادات وتتبعت في بلاغ المشكلة
import { state, prefs, setPref } from './store.js';
import { APP_VERSION } from './config.js';
import { waDigits } from './contact.js';

export function platform() {
  const ua = navigator.userAgent || '';
  const app = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let os = 'متصفح';
  if (/Android/i.test(ua)) os = 'أندرويد';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'آيفون';
  else if (/Windows/i.test(ua)) os = 'ويندوز';
  else if (/Mac/i.test(ua)) os = 'ماك';
  return `${os}${app ? ' · تطبيق متثبت' : ' · متصفح'}`;
}

export function buildDate() { return prefs().buildDate || APP_VERSION_DATE; }

const APP_VERSION_DATE = '2026-12-24';

export function storageKB() {
  try { return Math.round((JSON.stringify(localStorage).length / 1024) * 10) / 10; } catch { return 0; }
}

export function lastCheckText() {
  const t = Number(prefs().revokeCheckedAt || 0);
  if (!t) return 'لسه مفيش فحص';
  const list = prefs().revokedList;
  const bad = !!(list && (list.revoked || []).length);
  return new Date(t).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + (bad ? ' · فيه أكواد ملغية' : ' · سليم');
}

export function lastError() {
  const e = prefs().lastError;
  if (!e) return null;
  return { msg: String(e.msg || '').slice(0, 300), at: e.at };
}

export function logError(msg) {
  try {
    const prev = prefs().lastError;
    if (prev && prev.msg === msg && Date.now() - new Date(prev.at).getTime() < 60000) return;
    setPref('lastError', { msg: String(msg || '').slice(0, 300), at: new Date().toISOString() });
  } catch {}
}

export function diagRows() {
  const err = lastError();
  return [
    ['النسخة', APP_VERSION],
    ['تاريخ الإصدار', buildDate()],
    ['كود الجهاز', state().license.deviceId || '—'],
    ['النظام', platform()],
    ['المساحة المستخدمة', storageKB() + ' كيلوبايت'],
    ['آخر فحص ترخيص', lastCheckText()],
    ['آخر خطأ', err ? `${err.msg} — ${new Date(err.at).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'مفيش'],
  ];
}

// بلاغ مشكلة: بيانات التشخيص بس — مفيش أي بيانات شغل (أسماء عملاء أو مبالغ)
export function bugReportLink() {
  const d = waDigits();
  if (!d) return '';
  const lines = [
    'السلام عليكم، عندي مشكلة في تطبيق حساباتك:',
    '',
    '— المشكلة: (اكتب اللي حصل هنا)',
    '',
    `النسخة: ${APP_VERSION}`,
    `تاريخ الإصدار: ${buildDate()}`,
    `كود الجهاز: ${state().license.deviceId || '—'}`,
    `النظام: ${platform()}`,
  ];
  const err = lastError();
  if (err) lines.push(`آخر خطأ: ${err.msg}`);
  return `https://wa.me/${d}?text=${encodeURIComponent(lines.join('\n'))}`;
}
