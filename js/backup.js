// النسخ الاحتياطي: تصدير/استيراد مشترك بين شاشة النسخ وشاشة القفل
import { state, replaceState, setPref, prefs } from './store.js';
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
