// وضع الكاشير: يخفي التكلفة والأرباح ويمنع حذف الفواتير
import { prefs, setPref } from './store.js';

const enc = new TextEncoder();
const b64 = (b) => btoa(String.fromCharCode.apply(null, new Uint8Array(b)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function hasCashierCode() { return !!(prefs().cashier && prefs().cashier.hash); }
export function cashierOn() { return !!prefs().cashierOn && hasCashierCode(); }

async function hash(code, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(code)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 60000, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}

export async function setCashierCode(code) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = await hash(code, salt);
  setPref('cashier', { hash: h, salt: b64(salt), at: new Date().toISOString() });
  setPref('cashierOn', true);
}

export async function verifyCashierCode(code) {
  const c = prefs().cashier;
  if (!c || !c.hash) return true;
  return (await hash(code, unb64(c.salt))) === c.hash;
}

export function turnOffCashier() { setPref('cashierOn', false); }
export function turnOnCashier() { setPref('cashierOn', true); }

export function applyCashierClass() {
  document.body.classList.toggle('cashier', cashierOn());
}
