#!/usr/bin/env node
// إلغاء كود تنشيط: node tools/revoke.mjs --device XHZQ-8A54 [--reason "استرجاع"]
// أو: node tools/revoke.mjs --code 07G3-MF84-7W0G-YRJK-N7X8
// بعدها ارفع الملف: git add license/revoked.json && git commit -m "revoke" && git push
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'license/revoked.json');
const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : ''; };

const device = (arg('device') || '').toUpperCase().trim();
const code = (arg('code') || '').toUpperCase().trim();
const reason = arg('reason') || '';
if (!device && !code) {
  console.log('الاستخدام: node tools/revoke.mjs --device XHZQ-8A54 [--reason "..."]');
  console.log('       أو: node tools/revoke.mjs --code XXXX-XXXX-XXXX-XXXX-XXXX');
  process.exit(1);
}

const db = JSON.parse(readFileSync(file, 'utf8'));
db.revoked ||= []; db.revokedCodes ||= [];
if (device && !db.revoked.includes(device)) db.revoked.push(device);
if (code && !db.revokedCodes.includes(code)) db.revokedCodes.push(code);
db.updated = new Date().toISOString().slice(0, 10);
writeFileSync(file, JSON.stringify(db, null, 2) + '\n');
console.log('تم الإلغاء:', device || code, reason ? '(' + reason + ')' : '');
console.log('الملف:', file, '— ارفعه على GitHub عشان يوصل للأجهزة.');
