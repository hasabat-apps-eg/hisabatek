// التخزين والحسابات
import { r2, n, uid, startOfDay, startOfMonth, dayKey, monthKey } from './util.js';

const KEY = 'hisabatek.data.v1';
const SETTINGS_KEY = 'hisabatek.prefs.v1';
const DEV_KEY = 'hisabatek.device.v1';
const PEND_KEY = 'hisabatek.pending.v1';
const TRACK_KEY = 'hisabatek.tracked.v1';

let S = null;
const listeners = new Set();

/* ══════════════════════════════════════════════════════════════
   مزامنة السجلات: كل صنف/فاتورة/عميل/مصروف سجل لوحده بمعرّف
   مولّد على الجهاز، وكل تعديل بياخد وقت (updatedAt) عشان الأحدث
   يكسب. الحذف بيتسجّل «شاهدة» (tombstone) عشان مايرجعش تاني.
   ══════════════════════════════════════════════════════════════ */
export const KINDS = ['products', 'customers', 'suppliers', 'employees', 'sales', 'purchases', 'payments', 'expenses', 'orders', 'remittances', 'dayCloses', 'refunds', 'kds'];

// كود الجهاز: ٣ حروف/أرقام بتتولد مرة واحدة وبتبقى بادئة أرقام الفواتير
// عشان جهازين ما يطلعوش نفس رقم الفاتورة أبداً
export function deviceCode() {
  try {
    let c = localStorage.getItem(DEV_KEY);
    if (!c || !/^[A-Z0-9]{3}$/.test(c)) {
      const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      c = '';
      for (let i = 0; i < 3; i++) c += A[Math.floor(Math.random() * A.length)];
      localStorage.setItem(DEV_KEY, c);
    }
    return c;
  } catch (e) { return 'AAA'; }
}

const rkey = (kind, id) => kind + '|' + id;
function readPending() {
  try { const raw = localStorage.getItem(PEND_KEY); const p = raw ? JSON.parse(raw) : null; return p && Array.isArray(p.puts) && Array.isArray(p.dels) ? p : { puts: [], dels: [] }; }
  catch (e) { return { puts: [], dels: [] }; }
}
function writePending(p) { try { localStorage.setItem(PEND_KEY, JSON.stringify(p)); } catch (e) {} }
function clearPending() { writePending({ puts: [], dels: [] }); }

export function pendingCount() { const p = readPending(); return p.puts.length + p.dels.length; }

// التغييرات اللي لسه ما اترفعتش للسرور
export function pendingChanges() {
  const p = readPending();
  const puts = [];
  for (const k of p.puts) {
    const i = k.indexOf('|');
    const kind = k.slice(0, i), id = k.slice(i + 1);
    const rec = (S[kind] || []).find((r) => r.id === id);
    if (rec) puts.push({ kind, id, rec });
  }
  return { puts, dels: p.dels.slice() };
}

export function markPushed(puts, dels) {
  const p = readPending();
  const done = new Set((puts || []).map((x) => rkey(x.kind, x.id)));
  const ddone = new Set((dels || []).map((x) => rkey(x.kind, x.id) + '|' + x.ms));
  p.puts = p.puts.filter((k) => !done.has(k));
  p.dels = p.dels.filter((d) => !ddone.has(rkey(d.kind, d.id) + '|' + d.ms));
  writePending(p);
}

function snapshot() {
  const m = new Map();
  for (const k of KINDS) for (const r of S[k] || []) m.set(rkey(k, r.id), JSON.stringify(r));
  return m;
}

export function freshState() {
  return {
    v: 1,
    createdAt: new Date().toISOString(),
    shop: {
      name: '', phone: '', address: '', taxNo: '', logo: '',
      preset: 'restaurant', thanks: 'شكراً لتعاملكم معنا', lowStock: 5, openingCash: 0, trackStock: true,
    },
    products: [], customers: [], suppliers: [], employees: [],
    sales: [], purchases: [], payments: [], expenses: [], orders: [], remittances: [], dayCloses: [], refunds: [], kds: [],
    counters: { sale: 1, purchase: 1, order: 1 },
    license: { deviceId: '', trialStart: null, activatedUntil: null, code: '' },
  };
}

function stampOfRec(r) {
  if (!r) return 0;
  const t = r.updatedAt || r.at || r.createdAt || r.date || '';
  const ms = typeof t === 'number' ? t : new Date(t).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

// الرصيد اللي جاي من الحركة (فواتير - مشتريات - أوردرات محجوزة)
function ledgerDelta(d) {
  const m = new Map();
  const add = (pid, q) => { if (!pid) return; m.set(pid, (m.get(pid) || 0) + q); };
  for (const s of d.sales || []) for (const it of s.items || []) add(it.pid, -n(it.qty));
  for (const b of d.purchases || []) for (const it of b.items || []) add(it.pid, n(it.qty));
  for (const o of d.orders || []) {
    if (!o || o.status === 'returned' || o.status === 'canceled' || o.saleId) continue;
    for (const it of o.items || []) add(it.pid, -n(it.qty));
  }
  return m;
}

function migrate(data) {
  const base = freshState();
  const d = Object.assign({}, base, data || {});
  d.shop = Object.assign({}, base.shop, data && data.shop);
  d.counters = Object.assign({}, base.counters, data && data.counters);
  d.license = Object.assign({}, base.license, data && data.license);
  KINDS.forEach((k) => {
    if (!Array.isArray(d[k])) d[k] = [];
  });
  // كل سجل بياخد وقت تعديل، وكل صنف بياخد رصيد افتتاحي ثابت
  // (المخزون بقى محسوب من الحركة: افتتاحي + مشتريات − بيع − محجوز)
  const need = d.products.filter((p) => p.stock0 === undefined || p.stock0 === null);
  if (need.length) {
    const delta = ledgerDelta(d);
    for (const p of need) p.stock0 = r2(n(p.stock) - (delta.get(p.id) || 0));
  }
  for (const k of KINDS) for (const r of d[k]) if (!r.updatedAt) r.updatedAt = stampOfRec(r) || Date.now();
  // حالات المطبخ بترتبط بفاتورة موجودة — أي سجل لفاتورة اتمسحت بيتشال
  const saleIds = new Set((d.sales || []).map((s) => s.id));
  d.kds = (d.kds || []).filter((k) => k && k.sid && saleIds.has(k.sid));
  d.v = 1;
  return d;
}

let track = new Map();   // آخر نسخة اترفعت/اتعرفت لكل سجل

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    console.error('تعذر الحفظ', e);
    alert('مش قادر أحفظ البيانات. مساحة التخزين على الجهاز ممكن تكون اتملت.');
    throw e;
  }
}

function notify() { listeners.forEach((fn) => { try { fn(); } catch (err) { console.warn(err); } }); }

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    S = raw ? migrate(JSON.parse(raw)) : freshState();
  } catch (e) {
    console.warn('تعذر قراءة البيانات', e);
    S = freshState();
  }
  track = snapshot();
  // أول تشغيل بعد تحديث المزامنة: كل السجلات المحلية تترفع مرة واحدة
  let first = false;
  try { first = !localStorage.getItem(TRACK_KEY); } catch (e) {}
  if (first) {
    const p = readPending();
    const set = new Set(p.puts);
    for (const k of KINDS) for (const r of S[k] || []) set.add(rkey(k, r.id));
    writePending({ puts: [...set], dels: p.dels });
    try { localStorage.setItem(TRACK_KEY, '1'); } catch (e) {}
  }
  return S;
}

export function state() { return S; }

// المخزون محسوب من الحركة مش مخزّن كرقم بيتنافس عليه الأجهزة
export function recomputeStock() {
  if (!S) return;
  const delta = ledgerDelta(S);
  for (const p of S.products || []) {
    const base = n(p.stock0);
    p.stock = r2(base + (delta.get(p.id) || 0));
  }
}

// تعديل المخزون بإيد المستخدم: بنحوّله لرصيد افتتاحي جديد
function setStock0FromTarget(p, target) {
  const delta = ledgerDelta(S).get(p.id) || 0;
  p.stock0 = r2(n(target) - delta);
  p.stock = r2(n(p.stock0) + delta);
}

function trackDiff() {
  const now = Date.now();
  const p = readPending();
  const puts = new Set(p.puts);
  const dels = p.dels.slice();
  const next = new Map();
  for (const k of KINDS) {
    for (const r of S[k] || []) {
      const kk = rkey(k, r.id);
      const prev = track.get(kk);
      let cur = JSON.stringify(r);
      if (prev !== cur) {
        r.updatedAt = now;
        cur = JSON.stringify(r);
        if (prev !== cur) puts.add(kk);
      }
      next.set(kk, cur);
    }
  }
  for (const kk of track.keys()) {
    if (next.has(kk)) continue;
    const i = kk.indexOf('|');
    dels.push({ kind: kk.slice(0, i), id: kk.slice(i + 1), ms: now });
  }
  track = next;
  writePending({ puts: [...puts], dels });
}

export function save() {
  recomputeStock();
  trackDiff();
  persist();
  notify();
  return S;
}

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function replaceState(next, opts) {
  S = migrate(next);
  if (opts && opts.untracked) { track = snapshot(); clearPending(); }
  save();
}

/* ══════════════════════════════════════════════════════════════
   دمج تغييرات جهاز تاني: الأحدث لكل سجل بيكسب، والسجلات
   المختلفة ما بتلمسش بعضها، والحذف بييجي كشاهدة.
   ══════════════════════════════════════════════════════════════ */
export function mergeRemote(rows) {
  if (!S) load();
  let changed = false;
  for (const row of rows || []) {
    const kind = row.kind;
    if (KINDS.indexOf(kind) < 0) continue;
    const arr = S[kind];
    const ms = Number(row.updated_ms || 0);
    const i = arr.findIndex((r) => r.id === row.id);
    if (row.deleted) {
      if (i >= 0 && Number(arr[i].updatedAt || 0) <= ms) { arr.splice(i, 1); changed = true; }
      continue;
    }
    let rec = null;
    try { rec = JSON.parse(row.json || '{}'); } catch (e) { rec = null; }
    if (!rec || !rec.id) continue;
    if (i >= 0) {
      const localMs = Number(arr[i].updatedAt || 0);
      const localJson = JSON.stringify(arr[i]);
      const remoteJson = JSON.stringify(rec);
      // الأحدث يكسب، ولو الاتنين في نفس المللي ثانية بنفصل بمقارنة ثابتة
      // عشان الجهازين يوصلوا لنفس النتيجة
      const remoteWins = ms > localMs || (ms === localMs && remoteJson > localJson);
      if (remoteWins) { arr[i] = rec; changed = true; }
      else if (localMs > ms || (localMs === ms && localJson > remoteJson)) {
        // نسختنا أحدث: نرفعها تاني عشان السيرفر ياخد الأحدث
        const p = readPending();
        const kk = rkey(kind, rec.id);
        if (p.puts.indexOf(kk) < 0) { p.puts.push(kk); writePending(p); }
      }
    } else {
      arr.push(rec);
      changed = true;
    }
  }
  if (changed) {
    recomputeStock();
    track = snapshot();
    persist();
    notify();
  }
  return changed;
}

// مسح محلي بعد ما الحساب يتمسح من السيرفر (أو حد مسحه من جهاز تاني)
export function applyReset() {
  const lic = S && S.license;
  const fresh = freshState();
  if (lic) fresh.license = lic;
  S = fresh;
  track = snapshot();
  clearPending();
  persist();
  notify();
  return S;
}

// بيانات المحل (اسم/عنوان/إعدادات) بتيجي من السيرفر بحالتها
// كل السجلات المحلية تترفع تاني (بعد استيراد بيانات قديمة مثلاً)
export function markAllPending() {
  const p = readPending();
  const set = new Set(p.puts);
  for (const k of KINDS) for (const r of S[k] || []) set.add(rkey(k, r.id));
  writePending({ puts: [...set], dels: p.dels });
}

export function applyRemoteShop(shop) {
  if (!shop || typeof shop !== 'object') return false;
  S.shop = Object.assign({}, S.shop, shop);
  persist();
  notify();
  return true;
}

export function prefs() {
  try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { return {}; }
}
export function setPref(k, v) {
  const p = prefs(); p[k] = v;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(p)); } catch {}
}

/* ---------------- lookups ---------------- */
export const product = (id) => S.products.find((p) => p.id === id);
export const customer = (id) => S.customers.find((c) => c.id === id);
export const supplier = (id) => S.suppliers.find((s) => s.id === id);
export const employee = (id) => S.employees.find((e) => e.id === id);

export function addEmployee(data) {
  const e = Object.assign({ id: uid('e_'), name: '', active: 1 }, data);
  S.employees.push(e); save(); return e;
}
export function updateEmployee(id, patch) {
  const e = employee(id);
  if (e) { Object.assign(e, patch); save(); }
  return e;
}

export function priceFor(p, wholesale) {
  if (!p) return 0;
  if (wholesale && n(p.wholesale) > 0) return n(p.wholesale);
  return n(p.price);
}

export function addProduct(data) {
  const p = Object.assign({
    id: uid('p_'), name: '', unit: 'قطعة', cost: 0, wholesale: 0, price: 0, barcode: '',
    cat: '', stock: 0, lowStock: n(S.shop.lowStock) || 5, variants: [], active: 1, createdAt: new Date().toISOString(),
  }, data);
  p.stock0 = n(data && data.stock != null ? data.stock : 0);
  p.stock = p.stock0;
  S.products.push(p); save(); return p;
}
export function updateProduct(id, patch) {
  const p = product(id); if (!p) return;
  const target = Object.prototype.hasOwnProperty.call(patch, 'stock') ? n(patch.stock) : null;
  const rest = Object.assign({}, patch);
  delete rest.stock;
  Object.assign(p, rest);
  if (target !== null) setStock0FromTarget(p, target);
  save(); return p;
}
export function deleteProduct(id) {
  S.products = S.products.filter((p) => p.id !== id); save();
}

export function addCustomer(data) {
  const c = Object.assign({ id: uid('c_'), name: '', phone: '', wholesale: false, note: '', createdAt: new Date().toISOString() }, data);
  S.customers.push(c); save(); return c;
}
export function addSupplier(data) {
  const c = Object.assign({ id: uid('s_'), name: '', phone: '', note: '', createdAt: new Date().toISOString() }, data);
  S.suppliers.push(c); save(); return c;
}

/* ---------------- balances ---------------- */
export function customerBalance(id) {
  let bal = 0;
  for (const s of S.sales) if (s.cid === id) bal += n(s.total) - n(s.paid);
  for (const p of S.payments) if (p.party === 'c' && p.pid === id) bal -= n(p.amount);
  return r2(bal);
}
export function supplierBalance(id) {
  let bal = 0;
  for (const p of S.purchases) if (p.sid === id) bal += n(p.total) - n(p.paid);
  for (const p of S.payments) if (p.party === 's' && p.pid === id) bal -= n(p.amount);
  return r2(bal);
}
export function receivables() {
  return r2(S.customers.reduce((t, c) => { const b = customerBalance(c.id); return b > 0 ? t + b : t; }, 0));
}
export function payables() {
  return r2(S.suppliers.reduce((t, s) => { const b = supplierBalance(s.id); return b > 0 ? t + b : t; }, 0));
}

export function cashInHand() {
  let cash = n(S.shop.openingCash);
  for (const s of S.sales) { if (s.method !== 'cod') cash += n(s.paid); }
  for (const r of S.remittances) cash += n(r.amount);
  for (const r of (S.refunds || [])) cash -= n(r.amount);
  for (const p of S.payments) if (p.party === 'c') cash += n(p.amount);
  for (const p of S.purchases) cash -= n(p.paid);
  for (const p of S.payments) if (p.party === 's') cash -= n(p.amount);
  for (const e of S.expenses) cash -= n(e.amount);
  return r2(cash);
}

/* ---------------- periods ---------------- */
export function inRange(iso, from, to) {
  const t = new Date(iso).getTime();
  return t >= from.getTime() && t <= to.getTime();
}

export function salesIn(from, to) {
  return S.sales.filter((s) => inRange(s.at, from, to));
}

export function stats(from, to) {
  const sales = salesIn(from, to);
  let total = 0, cost = 0, cash = 0, credit = 0, paidCredit = 0, disc = 0, cod = 0;
  for (const s of sales) {
    total += n(s.total); cost += n(s.costTotal); disc += n(s.disc);
    if (s.method === 'credit') { credit += n(s.total); paidCredit += n(s.paid); }
    else if (s.method === 'cod') { cod += n(s.total); }
    else cash += n(s.total);
  }
  const expenses = S.expenses.filter((e) => inRange(e.at, from, to)).reduce((t, e) => t + n(e.amount), 0);
  return {
    count: sales.length, total: r2(total), cost: r2(cost), profit: r2(total - cost), discount: r2(disc),
    cash: r2(cash), credit: r2(credit), creditPaid: r2(paidCredit), cod: r2(cod), expenses: r2(expenses),
    net: r2(total - cost - expenses),
  };
}

export function todayStats() { return stats(startOfDay(), new Date()); }
export function monthStats() { return stats(startOfMonth(), new Date()); }

export function topProducts(from, to, limit = 5) {
  const map = new Map();
  for (const s of salesIn(from, to)) {
    for (const it of s.items) {
      const cur = map.get(it.pid) || { pid: it.pid, name: it.name, qty: 0, total: 0 };
      cur.qty += n(it.qty); cur.total += n(it.qty) * n(it.price);
      if (it.name) cur.name = it.name;
      map.set(it.pid, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

export function lowStockList() {
  return S.products.filter((p) => p.active !== 0 && n(p.stock) <= n(p.lowStock) && n(p.stock) >= 0)
    .sort((a, b) => n(a.stock) - n(b.stock));
}

/* ---------------- sales ---------------- */
// رقم الفاتورة: بادئة الجهاز + عدّاد الجهاز، فمستحيل جهازين
// يطلعوا نفس الرقم لفواتير مختلفة
function takeNo(kind) {
  const c = S.counters || (S.counters = { sale: 1, purchase: 1, order: 1 });
  const k = n(c[kind]) || 1;
  c[kind] = k + 1;
  return deviceCode() + '-' + k;
}
export function nextSaleNo() { return deviceCode() + '-' + (n(S.counters.sale) || 1); }
export function nextPurchaseNo() { return deviceCode() + '-' + (n(S.counters.purchase) || 1); }
export function nextOrderNo() { return deviceCode() + '-' + (n(S.counters.order) || 1); }

/* ---------------- الأوردرات (شحن) ---------------- */
export const ORDER_STATUS = {
  new: 'جديد',
  sent: 'اتبعته للشحن',
  delivered: 'اتسلّم',
  returned: 'مرتجع',
  canceled: 'ملغي',
};

export function order(id) { return S.orders.find((o) => o.id === id); }

export function createOrder(data) {
  const no = takeNo('order');
  const o = Object.assign({
    id: uid('o_'), no, at: new Date().toISOString(), customerName: '', phone: '', address: '',
    items: [], shipping: 0, method: 'cod', courier: '', tracking: '', status: 'new', saleId: '', note: '',
  }, data);
  // الكميات بتتخصم من المخزون أول ما الأوردر يتعمل (حجز)
  for (const it of o.items) {
    const p = product(it.pid);
    if (p) p.stock = r2(n(p.stock) - n(it.qty));
  }
  S.orders.push(o);
  save();
  return o;
}

export function updateOrder(id, patch) {
  const o = order(id);
  if (o) { Object.assign(o, patch); save(); }
  return o;
}

export function restoreOrderStock(o) {
  for (const it of o.items) {
    const p = product(it.pid);
    if (p) p.stock = r2(n(p.stock) + n(it.qty));
  }
}

export function orderTotal(o) {
  return r2(o.items.reduce((t, it) => t + n(it.qty) * n(it.price), 0) + n(o.shipping));
}

// التسليم بيحوّل الأوردر لفاتورة عشان يتحسب في الداشبورد وحساب العميل
export function deliverOrder(id) {
  const o = order(id);
  if (!o || o.saleId) return o;
  const total = orderTotal(o);
  const sale = createSale({
    items: o.items.map((it) => ({ pid: it.pid, name: it.name, unit: it.unit, qty: it.qty, price: it.price, cost: it.cost, varLabel: it.varLabel || '' })),
    sub: r2(total - n(o.shipping)), disc: 0, total, costTotal: r2(o.items.reduce((t, it) => t + n(it.qty) * n(it.cost), 0)),
    paid: o.method === 'prepaid' ? total : 0,
    method: o.method === 'prepaid' ? 'cash' : 'cod',
    cid: o.cid || '', customerName: o.customerName || 'عميل أوردر', customerPhone: o.phone || '',
    note: `أوردر #${o.no}${o.courier ? ' · ' + o.courier : ''}`,
  });
  o.saleId = sale.id;
  o.status = 'delivered';
  save();
  return o;
}

export function orderStats() {
  const waiting = S.orders.filter((o) => o.status === 'new');
  const withCourier = S.orders.filter((o) => o.status === 'sent');
  const delivered = S.orders.filter((o) => o.status === 'delivered');
  const prepaid = S.orders.filter((o) => o.method === 'prepaid' && o.status !== 'canceled' && o.status !== 'returned');
  return {
    waiting: waiting.length,
    withCourier: withCourier.length,
    collected: r2(prepaid.reduce((t, o) => t + orderTotal(o), 0)),
    atCourier: r2(withCourier.filter((o) => o.method === 'cod').reduce((t, o) => t + orderTotal(o), 0)),
    remitted: r2((S.remittances || []).reduce((t, r) => t + n(r.amount), 0)),
    deliveredCount: delivered.length,
  };
}

export function createSale(sale) {
  const no = takeNo('sale');
  const s = Object.assign({ id: uid('s_'), no, at: new Date().toISOString(), method: 'cash', cid: '', paid: 0, disc: 0, note: '', table: '' }, sale);
  // معرّف الجهاز اللي عمل الفاتورة: بيمنع إن الجهاز نفسه يزعّق
  // لنفسه بنغمة «طلب جديد» لما يشوف الفاتورة اللي عملها
  if (!s.dev) s.dev = deviceCode();
  S.sales.push(s);
  // خصم المخزون
  for (const it of s.items) {
    const p = product(it.pid);
    if (p) p.stock = r2(n(p.stock) - n(it.qty));
  }
  save();
  return s;
}

/* ---------------- طلبات المنيو الأونلاين ---------------- */
// الطلب اللي جاي من QR على الطاولة بيتحوّل لفاتورة عادية بنفس معرّف
// الطلب على السيرفر، فأي جهاز يستلمه بيعمل نفس السجل بالظبط (مفيش تكرار).
export function onlineSaleId(orderId) { return 'on_' + orderId; }

export function importOnlineOrder(row) {
  if (!row || !row.id) return null;
  const id = onlineSaleId(row.id);
  if ((S.sales || []).some((s) => s.id === id)) return null;
  const items = (Array.isArray(row.items) ? row.items : []).map((it) => ({
    pid: it.pid, name: it.name || '', unit: it.unit || '', qty: n(it.qty),
    price: n(it.price), cost: n(it.cost), varLabel: it.var || '',
  })).filter((it) => it.pid && it.qty > 0);
  if (!items.length) return null;
  const total = r2(items.reduce((t, it) => t + it.qty * it.price, 0));
  const costTotal = r2(items.reduce((t, it) => t + it.qty * it.cost, 0));
  const otype = row.otype === 'delivery' ? 'delivery' : (row.otype === 'takeaway' ? 'takeaway' : 'dine');
  const s = {
    id,
    no: 'ON-' + String(row.code || row.id).slice(0, 5).toUpperCase(),
    at: row.created_at || new Date().toISOString(),
    items, sub: total, disc: 0, total, costTotal,
    paid: 0, method: 'cash', cid: '',
    customerName: row.customer_name || '', customerPhone: row.customer_phone || '',
    table: row.table_no || '', note: row.note || '',
    otype,
    dName: otype === 'delivery' ? (row.customer_name || '') : '',
    dPhone: otype === 'delivery' ? (row.customer_phone || '') : '',
    dAddress: otype === 'delivery' ? (row.customer_address || '') : '',
    src: 'online', onid: row.id, ostatus: 'new',
  };
  S.sales.push(s);
  for (const it of s.items) { const p = product(it.pid); if (p) p.stock = r2(n(p.stock) - n(it.qty)); }
  save();
  return s;
}

export function acceptOnlineSale(saleId) {
  const s = (S.sales || []).find((x) => x.id === saleId);
  if (!s) return null;
  s.ostatus = 'accepted';
  save();
  return s;
}

// طلبات الأونلاين اللي لسه مستنية قبول الكاشير (النهاردة)
export function onlinePending() {
  const today = dayKey(new Date());
  return (S.sales || [])
    .filter((s) => s && s.src === 'online' && s.ostatus === 'new' && dayKey(s.at) === today)
    .sort((a, b) => new Date(a.at) - new Date(b.at));
}

export function isOnlineSale(s) { return !!(s && s.src === 'online'); }

export function createPurchase(pur) {
  const no = takeNo('purchase');
  const p = Object.assign({ id: uid('b_'), no, at: new Date().toISOString(), sid: '', paid: 0, note: '' }, pur);
  S.purchases.push(p);
  for (const it of p.items) {
    const prod = product(it.pid);
    if (prod) {
      prod.stock = r2(n(prod.stock) + n(it.qty));
      if (n(it.cost) > 0) prod.cost = r2(n(it.cost));
    }
  }
  save();
  return p;
}

export function addPayment({ party, pid, amount, note = '', at = null }) {
  const pay = { id: uid('pay_'), party, pid, amount: r2(amount), note, at: at || new Date().toISOString() };
  S.payments.push(pay); save(); return pay;
}
export function addExpense({ cat, amount, note = '', at = null }) {
  const e = { id: uid('e_'), cat, amount: r2(amount), note, at: at || new Date().toISOString() };
  S.expenses.push(e); save(); return e;
}

export function statement(party, pid) {
  const rows = [];
  if (party === 'c') {
    for (const s of S.sales) if (s.cid === pid) {
      rows.push({ at: s.at, kind: 'فاتورة بيع', ref: '#' + s.no, debit: n(s.total), credit: n(s.paid), id: s.id, type: 'sale' });
    }
    for (const p of S.payments) if (p.party === 'c' && p.pid === pid) {
      rows.push({ at: p.at, kind: 'دفعة', ref: p.note || '', debit: 0, credit: n(p.amount), id: p.id, type: 'pay' });
    }
  } else {
    for (const p of S.purchases) if (p.sid === pid) {
      rows.push({ at: p.at, kind: 'فاتورة شراء', ref: '#' + p.no, debit: 0, credit: n(p.total) - n(p.paid), id: p.id, type: 'purchase' });
    }
    for (const p of S.payments) if (p.party === 's' && p.pid === pid) {
      rows.push({ at: p.at, kind: 'دفعة', ref: p.note || '', debit: n(p.amount), credit: 0, id: p.id, type: 'pay' });
    }
  }
  rows.sort((a, b) => new Date(a.at) - new Date(b.at));
  let bal = 0;
  for (const r of rows) {
    if (party === 'c') { bal += r.debit - r.credit; r.balance = r2(bal); }
    else { bal += r.credit - r.debit; r.balance = r2(bal); }
  }
  return rows;
}

export function salesTodayCount() { return salesIn(startOfDay(), new Date()).length; }
export function allSalesSorted() { return [...S.sales].sort((a, b) => new Date(b.at) - new Date(a.at)); }
export { dayKey, monthKey };

/* ---------------- تحصيل المندوب ---------------- */
export function courierList() {
  const set = new Set();
  for (const o of S.orders) if (o.courier) set.add(o.courier);
  return [...set];
}

// المبلغ اللي لسه مع المندوب: أوردرات COD اتسلّمت ومحصلتش
export function courierOutstanding(courier = '') {
  let due = 0;
  for (const o of S.orders) {
    if (o.method !== 'cod' || o.status !== 'delivered') continue;
    if (courier && o.courier !== courier) continue;
    if (o.remitId) continue; // اتحصّل خلاص
    due += n(o.totalAfterReturn != null ? o.totalAfterReturn : orderTotal(o));
  }
  return r2(due);
}

export function addRemittance({ courier, amount, note = '' }) {
  const due = courierOutstanding(courier);
  if (r2(amount) > due + 0.009) return null; // مش ممكن تحصّل أكتر من المستحق
  const r = { id: uid('rm_'), courier: courier || '', amount: r2(amount), at: new Date().toISOString(), note };
  S.remittances.push(r);
  // نعلّم الأوردرات اللي اتغطت بالتحصيل ده
  let left = r.amount;
  for (const o of S.orders) {
    if (left <= 0) break;
    if (o.method !== 'cod' || o.status !== 'delivered' || o.remitId) continue;
    if (courier && o.courier !== courier) continue;
    const amt = n(o.totalAfterReturn != null ? o.totalAfterReturn : orderTotal(o));
    if (amt <= left + 0.009) { o.remitId = r.id; left = r2(left - amt); }
  }
  save();
  return r;
}

export function removeRemittance(id) {
  S.remittances = S.remittances.filter((r) => r.id !== id);
  for (const o of S.orders) if (o.remitId === id) delete o.remitId;
  save();
}

/* ---------------- المرتجعات ---------------- */
// مرتجع كامل: يرجّع المخزون، يشيل الفاتورة من الحسابات، ويلغي أي مبلغ مع المندوب
export function returnOrder(id) {
  const o = order(id);
  if (!o) return null;
  if (o.saleId) {
    S.sales = S.sales.filter((x) => x.id !== o.saleId);
    o.saleId = '';
  }
  restoreOrderStock(o);
  if (o.remitId) {
    S.remittances.push({ id: uid('rm_'), courier: o.courier || '', amount: -r2(o.totalAfterReturn != null ? o.totalAfterReturn : orderTotal(o)), at: new Date().toISOString(), note: `مرتجع أوردر #${o.no}` });
  }
  o.status = 'returned';
  o.totalAfterReturn = 0;
  o.returnedAt = new Date().toISOString();
  save();
  return o;
}

// مرتجع جزئي: بترجّع كميات محددة، بتعدّل الفاتورة والمخزون بنفس النسبة
export function partialReturn(id, qtys) {
  const o = order(id);
  if (!o) return null;
  const sale = o.saleId ? S.sales.find((x) => x.id === o.saleId) : null;
  let returnedValue = 0, returnedCost = 0;
  o.items.forEach((it, i) => {
    const back = n(qtys[i]);
    if (back <= 0) return;
    const p = product(it.pid);
    if (p) p.stock = r2(n(p.stock) + back);
    const unitPrice = n(it.price), unitCost = n(it.cost);
    returnedValue += back * unitPrice;
    returnedCost += back * unitCost;
    it.qty = r2(n(it.qty) - back);
  });
  o.items = o.items.filter((it) => n(it.qty) > 0);
  if (sale) {
    if (!o.items.length) { return returnOrder(id); }
    const sub = r2(sale.sub - returnedValue);
    sale.sub = sub;
    sale.total = r2(sub + n(o.shipping) - n(sale.disc));
    sale.costTotal = r2(n(sale.costTotal) - returnedCost);
    sale.paid = sale.method === 'cod' ? 0 : sale.total;
    sale.items = o.items.map((it) => ({ pid: it.pid, name: it.name, unit: it.unit, qty: it.qty, price: it.price, cost: it.cost, varLabel: it.varLabel || '' }));
  }
  o.totalAfterReturn = r2(o.items.reduce((t, it) => t + n(it.qty) * n(it.price), 0) + n(o.shipping));
  if (!o.items.length) { o.status = 'returned'; }
  save();
  return o;
}

/* ══════════════════════════════════════════════════════════════
   المطبخ: كل فاتورة ليها سجل حالة لوحده (مش جوه الفاتورة نفسها)
   عشان تعليم «تم» من المطبخ ما يلمسش الفاتورة ولا يكتب فوق
   تعديل الكاشير. السجل بيتزامن زي أي سجل تاني.
   ══════════════════════════════════════════════════════════════ */
export function kitchenRec(sid) {
  return (S.kds || []).find((k) => k.sid === sid) || null;
}

export function kitchenState(sid) {
  const r = kitchenRec(sid);
  return r ? r.state : '';
}

// '' = رجّع الطلب للطابور، 'done' = اتعمل/اتسلّم
export function setKitchenState(sid, st) {
  if (!S.kds) S.kds = [];
  const at = new Date().toISOString();
  const rec = kitchenRec(sid);
  if (!st) {
    if (rec) { S.kds = S.kds.filter((k) => k.sid !== sid); save(); }
    return null;
  }
  if (rec) { rec.state = st; rec.at = at; }
  else S.kds.push({ id: uid('k_'), sid, state: st, at });
  save();
  return rec;
}

function kitchenDoneSet() {
  const m = new Map();
  for (const k of S.kds || []) if (k && k.state === 'done' && k.sid) m.set(k.sid, k.at || '');
  return m;
}

// طلبات النهاردة اللي لسه ما اتعملتش — الأحدث فوق
export function kitchenQueue() {
  const today = dayKey(new Date());
  const done = kitchenDoneSet();
  return S.sales
    .filter((s) => s && dayKey(s.at) === today && !done.has(s.id))
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}

// اللي اتعمل النهاردة (أو في الفترة الأخيرة) — عشان نقدر نرجّعه بالغلط
export function kitchenDoneList() {
  const done = kitchenDoneSet();
  return S.sales
    .filter((s) => s && done.has(s.id))
    .sort((a, b) => new Date(done.get(b.id) || 0) - new Date(done.get(a.id) || 0))
    .slice(0, 60);
}

/* ---------------- تقفيل اليوم ---------------- */
export function dayClosePreview() {
  const from = startOfDay(), to = new Date();
  const sales = salesIn(from, to);
  const cashSales = r2(sales.filter((s) => s.method === 'cash').reduce((t, s) => t + n(s.paid), 0));
  const creditPaid = r2(sales.filter((s) => s.method === 'credit').reduce((t, s) => t + n(s.paid), 0));
  const collections = r2(S.payments.filter((p) => p.party === 'c' && inRange(p.at, from, to)).reduce((t, p) => t + n(p.amount), 0));
  const remit = r2(S.remittances.filter((r) => inRange(r.at, from, to)).reduce((t, r) => t + n(r.amount), 0));
  const purchasesPaid = r2(S.purchases.filter((p) => inRange(p.at, from, to)).reduce((t, p) => t + n(p.paid), 0));
  const supplierPaid = r2(S.payments.filter((p) => p.party === 's' && inRange(p.at, from, to)).reduce((t, p) => t + n(p.amount), 0));
  const expenses = r2(S.expenses.filter((e) => inRange(e.at, from, to)).reduce((t, e) => t + n(e.amount), 0));
  return {
    expected: cashInHand(),
    cashSales, creditPaid, collections, remit, purchasesPaid, supplierPaid, expenses,
    invoices: sales.length,
    salesTotal: r2(sales.reduce((t, s) => t + n(s.total), 0)),
  };
}

export function saveDayClose({ counted, note = '', employee = '' }) {
  const p = dayClosePreview();
  const rec = {
    id: uid('dc_'), at: new Date().toISOString(), expected: p.expected,
    counted: r2(counted), diff: r2(n(counted) - p.expected), note, employee,
  };
  S.dayCloses.push(rec);
  save();
  return rec;
}

/* ---------------- مرتجع من فاتورة ---------------- */
export function returnFromSale(saleId, qtys, note = '') {
  const sale = S.sales.find((x) => x.id === saleId);
  if (!sale) return { ok: false, error: 'الفاتورة مش موجودة' };
  let value = 0, cost = 0, any = false;
  sale.items.forEach((it, i) => {
    const back = n(qtys[i]);
    if (back <= 0) return;
    any = true;
    const p = product(it.pid);
    if (p) p.stock = r2(n(p.stock) + back);
    value += back * n(it.price);
    cost += back * n(it.cost);
    it.qty = r2(n(it.qty) - back);
  });
  if (!any) return { ok: false, error: 'حدد كمية' };
  sale.items = sale.items.filter((it) => n(it.qty) > 0);
  const refund = r2(value);
  if (!sale.items.length) {
    S.sales = S.sales.filter((x) => x.id !== sale.id);
  } else {
    sale.sub = r2(n(sale.sub) - value);
    sale.total = r2(n(sale.total) - value);
    sale.costTotal = r2(n(sale.costTotal) - cost);
    sale.paid = Math.min(n(sale.paid), n(sale.total));
  }
  // مفيش سجل استرجاع منفصل: تخفيض المدفوع في الفاتورة هو اللي بينزّل الكاش من الدرج
  if (refund > 0 && !sale.items.length) { /* الفاتورة اتشالت بالكامل، والمدفوع خرج معاها */ }
  save();
  return { ok: true, refund, removed: !sale.items.length };
}
