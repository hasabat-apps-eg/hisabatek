// النسخ الاحتياطي: تصدير/استيراد مشترك بين شاشة النسخ وشاشة القفل
import { state, replaceState, setPref, prefs, load } from './store.js';
import { download } from './util.js';

export function backupPayload() {
  return JSON.stringify({ app: 'hisabatek', version: 1, exportedAt: new Date().toISOString(), data: state() }, null, 1);
}

export function backupName() {
  const shop = String(state().shop.name || 'hisabatek').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 30);
  return `hisabatek-${shop}-${new Date().toISOString().slice(0, 10)}.json`;
}

export async function exportBackup(share = false) {
  const data = backupPayload();
  const name = backupName();
  if (share && navigator.canShare && window.File) {
    try {
      const file = new File([data], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'نسخة احتياطية — حساباتك' });
        setPref('lastBackup', new Date().toISOString());
        return { ok: true, shared: true, name };
      }
    } catch (e) { /* رجع للتنزيل */ }
  }
  download(name, data);
  setPref('lastBackup', new Date().toISOString());
  return { ok: true, shared: false, name };
}

export function readBackupFile(file) {
  return new Promise((resolve) => {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const obj = JSON.parse(rd.result);
        const data = obj && obj.data ? obj.data : obj;
        if (!data || !Array.isArray(data.products)) throw new Error('bad');
        resolve({ ok: true, data });
      } catch (e) { resolve({ ok: false, error: 'الملف مش نسخة احتياطية صحيحة' }); }
    };
    rd.onerror = () => resolve({ ok: false, error: 'مش قادر أقرأ الملف' });
    rd.readAsText(file);
  });
}

export function lastBackupDays() {
  const t = prefs().lastBackup;
  if (!t) return null;
  return Math.floor((Date.now() - new Date(t).getTime()) / 86400000);
}

/* ---------------- نسخة تلقائية يومية على الجهاز ---------------- */
const AUTO_KEY = 'hisabatek.autobak.v1';
const AUTO_KEEP = 3;

export function autoList() {
  try {
    const raw = localStorage.getItem(AUTO_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function writeAuto(arr) {
  try { localStorage.setItem(AUTO_KEY, JSON.stringify(arr)); return true; }
  catch (e) { return false; }
}

// بتتنادى عند كل فتح للتطبيق: بتعمل نسخة لو آخر واحدة بقالها يوم أو أكتر
export function autoBackup(force = false) {
  const arr = autoList();
  const last = arr.length ? new Date(arr[0].at).getTime() : 0;
  if (!force && last && Date.now() - last < 24 * 3600 * 1000) return { ok: true, skipped: true };
  const snap = { at: new Date().toISOString(), data: state() };
  const next = [snap, ...arr].slice(0, AUTO_KEEP);
  if (writeAuto(next)) { setPref('lastAutoBackup', snap.at); return { ok: true, at: snap.at }; }
  // مساحة مش كفاية: نقلّل العدد ونحاول تاني
  for (let keep = AUTO_KEEP - 1; keep >= 1; keep--) {
    const smaller = [snap, ...arr].slice(0, keep);
    if (writeAuto(smaller)) { setPref('lastAutoBackup', snap.at); return { ok: true, at: snap.at, reduced: keep }; }
  }
  return { ok: false, error: 'المساحة على الجهاز مش كفاية للنسخة التلقائية' };
}

export function restoreAuto(at) {
  const hit = autoList().find((x) => x.at === at);
  if (!hit) return { ok: false, error: 'النسخة مش موجودة' };
  replaceState(hit.data);
  load();
  return { ok: true };
}
