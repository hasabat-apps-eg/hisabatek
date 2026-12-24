// صندوق الدفع على شاشة التنشيط — بيقرأ الإعدادات من config.js
import { OWNER_INSTAPAY, OWNER_INSTAPAY_LINK, OWNER_CONTACT, OWNER_PRICE, OWNER_PRICE_PERIOD, OWNER_OFFER_START, OWNER_OFFER_END } from './config.js';
import { state } from './store.js';
import { toast } from './util.js';

const digits = (s) => String(s || '').replace(/[^\d]/g, '');
const esc_ = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OFFER_TIME_ZONE = 'Africa/Cairo';
const OFFER_PRICE = 500;

function validDateKey(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1])
    && date.getUTCMonth() === Number(match[2]) - 1
    && date.getUTCDate() === Number(match[3]);
}

function validOfferWindow() {
  return validDateKey(OWNER_OFFER_START)
    && validDateKey(OWNER_OFFER_END)
    && OWNER_OFFER_START <= OWNER_OFFER_END;
}

function cairoDateKey(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: OFFER_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function launchOfferActiveAt(date = new Date()) {
  if (!validOfferWindow()) return false;
  const today = cairoDateKey(date);
  return today >= OWNER_OFFER_START && today <= OWNER_OFFER_END;
}

function offerEndLabel() {
  const [year, month, day] = OWNER_OFFER_END.split('-').map(Number);
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'UTC', calendar: 'gregory', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function priceHTML(date = new Date()) {
  const amount = Number(OWNER_PRICE) || 0;
  const period = String(OWNER_PRICE_PERIOD || '').trim();
  const priceText = amount ? `${amount.toLocaleString('en-US')} ج.م${period ? ' / ' + period : ''}` : '';
  if (!priceText) return 'وبعدها ابعت صورة التحويل وهيوصلك كود التنشيط';
  if (!launchOfferActiveAt(date)) return 'قيمة الاشتراك: <b>' + esc_(priceText) + '</b>';

  const oldPrice = `${amount.toLocaleString('en-US')} ج.م`;
  const offerPrice = `${OFFER_PRICE.toLocaleString('en-US')} ج.م`;
  const periodMarkup = period ? `<span class="paybox-price-period" dir="rtl">/ ${esc_(period)}</span>` : '';
  return `<div class="paybox-offer-prices">
    <span>قيمة الاشتراك:</span>
    <del class="paybox-price-old" dir="ltr"><bdi dir="ltr">${esc_(oldPrice)}</bdi></del>
    <strong class="paybox-price-current" dir="ltr"><bdi dir="ltr">${esc_(offerPrice)}</bdi></strong>
    ${periodMarkup}
  </div>
  <div class="paybox-offer-label">عرض أول أسبوع</div>
  <div class="paybox-offer-last-day">آخر يوم للعرض: ${esc_(offerEndLabel())}</div>`;
}

function dateAfter(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function cairoOffsetMilliseconds(timestamp) {
  const zoneName = new Intl.DateTimeFormat('en-US', {
    timeZone: OFFER_TIME_ZONE, timeZoneName: 'longOffset',
  }).formatToParts(new Date(timestamp)).find((part) => part.type === 'timeZoneName')?.value || 'GMT';
  const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(zoneName);
  if (!match) return 0;
  const sign = match[1] === '+' ? 1 : -1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0)) * 60_000;
}

function cairoMidnightTimestamp(dateKey) {
  const utcMidnight = Date.parse(`${dateKey}T00:00:00Z`);
  let timestamp = utcMidnight;
  for (let i = 0; i < 4; i += 1) {
    const next = utcMidnight - cairoOffsetMilliseconds(timestamp);
    if (next === timestamp) return timestamp;
    timestamp = next;
  }
  return timestamp;
}

function nextOfferTransition(date = new Date()) {
  if (!validOfferWindow()) return null;
  const today = cairoDateKey(date);
  if (today < OWNER_OFFER_START) return OWNER_OFFER_START;
  if (today <= OWNER_OFFER_END) return dateAfter(OWNER_OFFER_END);
  return null;
}

function scheduleOfferRefresh(priceNode) {
  const transition = nextOfferTransition();
  if (!transition) return;
  const delay = Math.max(1, cairoMidnightTimestamp(transition) - Date.now() + 50);
  setTimeout(() => {
    if (!priceNode.isConnected) return;
    priceNode.innerHTML = priceHTML();
    scheduleOfferRefresh(priceNode);
  }, Math.min(delay, 2_147_483_647));
}

export function payBoxHTML() {
  const handle = String(OWNER_INSTAPAY || '').trim();
  const link = String(OWNER_INSTAPAY_LINK || '').trim();
  const contact = digits(OWNER_CONTACT);
  const priceMarkup = priceHTML();
  const hasHandle = !!handle;
  const msg = encodeURIComponent(`السلام عليكم، عايز كود تنشيط «حساباتك». كود الجهاز: ${state().license.deviceId}`);
  const wa = contact ? `https://wa.me/${contact}?text=${msg}` : '';

  return `<div class="paybox">
    <div class="paybox-head">
      <span class="paybox-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 14.5h4"/></svg></span>
      <div>
        <div class="paybox-title">للتنشيط: حوّل قيمة الاشتراك على إنستاباي</div>
        <div class="paybox-sub" id="paybox-price">${priceMarkup}</div>
      </div>
    </div>

    <div class="pay-line">
      <span class="pay-lbl">إنستاباي</span>
      ${hasHandle
        ? `<span class="pay-handle" dir="ltr" id="pay-handle">${esc_(handle)}</span>
           <button class="btn btn-soft btn-sm" id="pay-copy" type="button">نسخ</button>`
        : `<span class="pay-handle pay-empty">هيتحدد قريباً</span>`}
    </div>

    ${hasHandle && link ? `<a class="btn btn-gold btn-block" id="pay-open" href="${esc_(link)}" target="_blank" rel="noopener">افتح إنستاباي وحوّل</a>` : ''}

    <p class="pay-note">بعد التحويل ابعت <b>صورة التحويل</b> مع <b>كود الجهاز</b> اللي فوق${wa ? ' على واتساب' : ' للمطوّر'}، وهيوصلك كود التنشيط.</p>
    ${wa ? `<a class="btn btn-ghost btn-block btn-sm" href="${wa}" target="_blank" rel="noopener">إرسال صورة التحويل على واتساب</a>` : ''}
  </div>`;
}

export function bindPayBox(root) {
  const price = root.querySelector('#paybox-price');
  if (price) scheduleOfferRefresh(price);
  const btn = root.querySelector('#pay-copy');
  if (!btn) return;
  btn.onclick = async () => {
    try { await navigator.clipboard.writeText(String(OWNER_INSTAPAY)); toast('تم نسخ عنوان إنستاباي', 'ok'); }
    catch { toast('العنوان: ' + OWNER_INSTAPAY); }
  };
}
