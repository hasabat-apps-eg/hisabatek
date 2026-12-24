#!/usr/bin/env node
/**
 * حساباتك — مولّد أكواد التنشيط
 * ---------------------------------
 * يولّد كود تنشيط موقّع (HMAC-SHA256) مربوط بجهاز العميل وبصلاحية تاريخ.
 * الكود بيتحقق منه التطبيق أوفلاين، من غير أي سيرفر.
 *
 * الاستخدام:
 *   node tools/gen-activation.mjs --device ABCD-1234            # مدى الحياة
 *   node tools/gen-activation.mjs --device ABCD-1234 --expiry 2027-12-31
 *   node tools/gen-activation.mjs --verify HSB1-XXXX-... --device ABCD-1234
 *
 * السر: بياخده من --secret أو من متغير البيئة HISABATEK_SECRET،
 * وإلا بيستخدم السر الافتراضي المطابق للي في js/license.js
 */
import crypto from 'node:crypto';

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: بدون I L O U
const EPOCH_DAYS = Date.UTC(2025, 0, 1) / 86400000;
const DEFAULT_SECRET = 'hsb.v1.7Qm4xR9tK2pL8vN3wZ6yB1cD5fG0hJ';

function b32encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function normalize(s) {
  return String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

export function makeCode({ deviceId, expiry, tier = 1, secret = DEFAULT_SECRET }) {
  const devHash = crypto.createHash('sha256').update(String(deviceId).trim()).digest();
  const days = Math.round(new Date(expiry).getTime() / 86400000 - EPOCH_DAYS);
  if (days < 0 || days > 65535) throw new Error('تاريخ غير صالح');
  const payload = Buffer.from([1, devHash[0], devHash[1], devHash[2], (days >> 8) & 255, days & 255, tier & 255]);
  const mac = crypto.createHmac('sha256', secret).update(payload).digest();
  const raw = b32encode(payload) + b32encode(mac.subarray(0, 5));
  return raw.replace(/(.{4})/g, '$1-').replace(/-$/, '');
}

export function verifyCode({ code, deviceId, secret = DEFAULT_SECRET }) {
  const s = normalize(code);
  if (s.length !== 20) return { ok: false, error: 'الطول مش 20 حرف' };
  const payload = Buffer.from(b32decode(s.slice(0, 12)));
  const sig = Buffer.from(b32decode(s.slice(12, 20)));
  const devHash = crypto.createHash('sha256').update(String(deviceId).trim()).digest();
  if (payload[0] !== 1) return { ok: false, error: 'إصدار غير معروف' };
  if (payload[1] !== devHash[0] || payload[2] !== devHash[1] || payload[3] !== devHash[2]) return { ok: false, error: 'الكود مش للجهاز ده' };
  const days = (payload[4] << 8) | payload[5];
  const expiry = new Date((EPOCH_DAYS + days) * 86400000);
  const mac = crypto.createHmac('sha256', secret).update(payload.subarray(0, 7)).digest();
  if (!crypto.timingSafeEqual(mac.subarray(0, 5), sig.subarray(0, 5))) return { ok: false, error: 'توقيع غير صحيح' };
  if (expiry.getTime() < Date.now()) return { ok: false, error: 'منتهي الصلاحية', expiry };
  return { ok: true, expiry, tier: payload[6] };
}

function b32decode(str) {
  const clean = normalize(str);
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('حرف غير صالح: ' + ch);
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Uint8Array.from(out);
}

/* ---------- CLI ---------- */
const isMain = process.argv[1] && process.argv[1].endsWith('gen-activation.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const get = (k, d = null) => {
    const i = args.indexOf('--' + k);
    return i >= 0 ? args[i + 1] : d;
  };
  const has = (k) => args.includes('--' + k);
  const secret = get('secret') || process.env.HISABATEK_SECRET || DEFAULT_SECRET;
  const device = get('device');
  const tier = Number(get('tier', 1)) || 1;

  if (has('help') || has('h') || (!device && !has('verify'))) {
    console.log(`
حساباتك — مولّد أكواد التنشيط

  --device <كود الجهاز>   كود الجهاز اللي بيظهر في شاشة الترخيص (مثال: ABCD-1234)
  --days <رقم>            مدة الترخيص بالأيام (الافتراضي 36500 = مدى الحياة)
  --expiry <YYYY-MM-DD>   أو تاريخ انتهاء محدد
  --tier <رقم>            نوع الاشتراك (1 سنوي، 2 سنتين، 3 دائم) — اختياري
  --secret <نص>           سر التوقيع (أو متغير البيئة HISABATEK_SECRET)
  --verify <كود>          للتحقق من كود بدل التوليد

أمثلة:
  node tools/gen-activation.mjs --device ABCD-1234            # مدى الحياة
  node tools/gen-activation.mjs --device ABCD-1234 --expiry 2027-12-31
  node tools/gen-activation.mjs --verify HSB1-XXXX-XXXX-XXXX-XXXX-XXXX --device ABCD-1234
`);
    process.exit(0);
  }

  if (has('verify')) {
    const code = get('verify');
    try {
      const r = verifyCode({ code, deviceId: device, secret });
      if (r.ok) console.log(`✅ الكود صحيح — صالح حتى ${r.expiry.toISOString().slice(0, 10)} (نوع ${r.tier})`);
      else console.log(`❌ ${r.error}${r.expiry ? ' — ' + r.expiry.toISOString().slice(0, 10) : ''}`);
    } catch (e) { console.log('❌ ' + e.message); }
    process.exit(0);
  }

  if (!device) { console.error('لازم تحدد --device'); process.exit(1); }
  const days = Number(get('days', 36500));
  const expiry = get('expiry') ? new Date(get('expiry') + 'T23:59:59') : new Date(Date.now() + days * 86400000);
  const code = makeCode({ deviceId: device, expiry, tier, secret });
  console.log('');
  console.log('  كود التنشيط:  ' + code);
  console.log('  الجهاز:      ' + device);
  console.log('  صالح حتى:    ' + expiry.toISOString().slice(0, 10));
  console.log('');
}
