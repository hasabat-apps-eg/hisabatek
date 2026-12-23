// أدوات مساعدة عامة
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html).trim();
  return t.content.firstElementChild;
}

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function n(v) {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}
export function r2(v) { return Math.round((Number(v) || 0) * 100) / 100; }
export function money(v, cur = true) {
  const x = r2(v);
  const s = nf.format(x);
  return cur ? s + ' ج.م' : s;
}
export function money2(v, cur = true) {
  const x = r2(v);
  return (cur ? nf2.format(x) + ' ج.م' : nf2.format(x));
}
export function num(v) {
  if (typeof v === 'number') return v;
  if (v == null) return 0;
  const s = String(v).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,\s]/g, '');
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : 0;
}

export function uid(prefix = '') {
  const rnd = (globalThis.crypto && crypto.getRandomValues) ? Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => b.toString(36)).join('') : Math.random().toString(36).slice(2);
  return prefix + Date.now().toString(36) + rnd.slice(0, 6);
}

export function pad2(x) { return String(x).padStart(2, '0'); }

export function fmtDate(iso) {
  const d = new Date(iso);
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}
export function fmtTime(iso) {
  const d = new Date(iso);
  let hh = d.getHours();
  const ap = hh >= 12 ? 'م' : 'ص';
  hh = hh % 12 || 12;
  return `${hh}:${pad2(d.getMinutes())} ${ap}`;
}
export function dayKey(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function monthKey(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}
export function relDay(iso) {
  const k = dayKey(iso), t = dayKey(new Date());
  if (k === t) return 'اليوم';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (k === dayKey(y)) return 'أمس';
  return fmtDate(iso);
}
export function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
export function startOfMonth(d = new Date()) { const x = new Date(d); x.setDate(1); x.setHours(0, 0, 0, 0); return x; }
export function daysBetween(a, b) { return Math.floor((startOfDay(b) - startOfDay(a)) / 86400000); }

export function toast(msg, type = '') {
  const root = $('#toast-root');
  if (!root) return;
  const el = h(`<div class="toast ${type}">${esc(msg)}</div>`);
  root.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 260); }, 2400);
}

export function confirmBox({ title = 'تأكيد', text = '', ok = 'تأكيد', cancel = 'إلغاء', danger = false }) {
  return new Promise((resolve) => {
    const root = $('#modal-root');
    const back = h(`<div class="sheet-back on"></div>`);
    const box = h(`<div class="sheet on" style="max-width:420px;border-radius:22px;margin:auto;top:0;bottom:auto;position:fixed;inset:0;height:max-content;transform:none;max-height:fit-content">
      <div class="pad" style="padding:22px">
        <h2 style="font-size:17px;font-weight:700;margin-bottom:6px">${esc(title)}</h2>
        ${text ? `<p class="muted" style="font-size:13.5px;line-height:1.6">${esc(text)}</p>` : ''}
        <div class="row" style="margin-top:18px;gap:8px">
          <button class="btn btn-primary grow" data-ok>${esc(ok)}</button>
          <button class="btn btn-ghost grow" data-cancel>${esc(cancel)}</button>
        </div>
      </div></div>`);
    if (danger) { const b = box.querySelector('[data-ok]'); b.classList.remove('btn-primary'); b.classList.add('btn-danger'); }
    root.append(back, box);
    document.body.classList.add('locked');
    const done = (v) => { back.remove(); box.remove(); document.body.classList.remove('locked'); resolve(v); };
    box.querySelector('[data-ok]').onclick = () => done(true);
    box.querySelector('[data-cancel]').onclick = () => done(false);
    back.onclick = () => done(false);
  });
}

export function sheet({ title = '', body = '', foot = '', onMount, size = '' }) {
  const root = $('#sheet-root');
  const back = h(`<div class="sheet-back"></div>`);
  const box = h(`<div class="sheet ${size}">
    <div class="sheet-grab"></div>
    ${title ? `<div class="sheet-head"><h2>${esc(title)}</h2><button class="iconbtn" data-x aria-label="إغلاق">✕</button></div>` : ''}
    <div class="sheet-body">${body}</div>
    ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
  </div>`);
  root.append(back, box);
  document.body.classList.add('locked');
  requestAnimationFrame(() => { back.classList.add('on'); box.classList.add('on'); });
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    back.classList.remove('on'); box.classList.remove('on');
    setTimeout(() => { back.remove(); box.remove(); if (!root.children.length) document.body.classList.remove('locked'); }, 260);
  };
  back.onclick = close;
  const x = box.querySelector('[data-x]'); if (x) x.onclick = close;
  if (onMount) onMount(box, close);
  return { el: box, close };
}

export async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    toast('تم النسخ', 'ok');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('تم النسخ', 'ok'); } catch { toast('مش قادر أنسخ', 'err'); }
    ta.remove();
  }
}

export function download(filename, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
}
