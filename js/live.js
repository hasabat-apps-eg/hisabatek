/* ══════════════════════════════════════════════════════════════
   الطلبات الجديدة اللي بتوصل من جهاز تاني
   • بنقارن الفواتير اللي على الجهاز بمجموعة «شوفتها» محفوظة،
     فأي فاتورة جديدة النهاردة بتتعلّم «جديد» وبتطلّع صوت قصير.
   • الصوت اختياري بضغطة واحدة (المتصفح بيمنع الصوت لحد ما
     المستخدم يلمس الشاشة، فبنفتحه من نفس الضغطة).
   • الفاتورة اللي بتتعمل على الجهاز نفسه ما بتطلعش صوت هنا،
     لأن اللي عملها عارفها أصلاً (بنعلّمها بمعرّف الجهاز).
   ══════════════════════════════════════════════════════════════ */
import { state, onChange, prefs, setPref, deviceCode } from './store.js';
import { dayKey } from './util.js';

const SEEN_KEY = 'hisabatek.seenorders.v1';
const MAX_SEEN = 800;

let seen = new Set();
const fresh = new Set();
const listeners = new Set();
let started = false;
let ctx = null;

function readSeen() {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const arr = raw ? JSON.parse(raw) : null;
    return new Set(Array.isArray(arr) ? arr : []);
  } catch (e) { return new Set(); }
}
function writeSeen() {
  try {
    const arr = [...seen];
    localStorage.setItem(SEEN_KEY, JSON.stringify(arr.slice(Math.max(0, arr.length - MAX_SEEN))));
  } catch (e) {}
}

export function soundOn() { return prefs().kdsSound === true; }
export function setSound(on) {
  setPref('kdsSound', !!on);
  // الضغطة نفسها هي اللي بتفتح الصوت في المتصفح
  if (on) chime();
  return soundOn();
}

function ensureAudio() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  return ctx;
}

export function audioReady() { return !!(ctx && ctx.state === 'running'); }

// صوت قصير (نغمتين) — من غير أي ملف صوتي عشان يشتغل أوفلاين
export function chime() {
  const c = ensureAudio();
  if (!c) return false;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const t0 = c.currentTime + 0.02;
  [784, 1047].forEach((hz, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = hz;
    const at = t0 + i * 0.17;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    o.connect(g);
    g.connect(c.destination);
    o.start(at);
    o.stop(at + 0.32);
  });
  return true;
}

export function isFresh(id) { return fresh.has(id); }
export function freshCount() { return fresh.size; }
export function clearFresh() { fresh.clear(); }
export function onArrival(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function madeHere(s) { return !!(s && s.dev && s.dev === deviceCode()); }

function scan() {
  const st = state();
  const sales = st && Array.isArray(st.sales) ? st.sales : [];
  const today = dayKey(new Date());
  const arrived = [];
  let touched = false;
  for (const s of sales) {
    if (!s || !s.id || seen.has(s.id)) continue;
    seen.add(s.id);
    touched = true;
    if (dayKey(s.at) === today && !madeHere(s)) arrived.push(s);
  }
  if (!touched) return;
  writeSeen();
  if (!arrived.length) return;
  for (const s of arrived) fresh.add(s.id);
  if (soundOn()) chime();
  listeners.forEach((fn) => { try { fn(arrived); } catch (e) { console.warn(e); } });
}

export function initLive() {
  if (started) return;
  started = true;
  seen = readSeen();
  const st = state();
  const sales = st && Array.isArray(st.sales) ? st.sales : [];
  // أول تشغيل: كل اللي موجود بيتعلّم «شوفته» عشان ما نزعّجش المستخدم بطلبات قديمة
  if (!seen.size) { for (const s of sales) if (s && s.id) seen.add(s.id); writeSeen(); }
  onChange(scan);
  scan();
}
