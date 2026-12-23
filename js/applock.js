// قفل التطبيق بكلمة سر — الهاش بس بيتخزن، والكلمة نفسها لا
import { prefs, setPref } from './store.js';

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode.apply(null, new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const RELOCK_MS = 5 * 60 * 1000;

export function hasPin() { return !!(prefs().appLock && prefs().appLock.hash); }
export function pinSetAt() { return (prefs().appLock || {}).at || ''; }

async function derive(pin, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return b64(bits);
}

export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt);
  setPref('appLock', { hash, salt: b64(salt), at: new Date().toISOString() });
  unlock();
}

export function clearPin() {
  setPref('appLock', null);
  unlock();
}

export async function verifyPin(pin) {
  const l = prefs().appLock;
  if (!l || !l.hash) return true;
  return (await derive(pin, unb64(l.salt))) === l.hash;
}

export function unlock() { try { sessionStorage.setItem('hisab.unlocked', String(Date.now())); } catch (e) {} }
export function isUnlocked() { try { return !!sessionStorage.getItem('hisab.unlocked'); } catch (e) { return true; } }
export function lockNow() { try { sessionStorage.removeItem('hisab.unlocked'); } catch (e) {} }
export function relockAfter() { return RELOCK_MS; }
