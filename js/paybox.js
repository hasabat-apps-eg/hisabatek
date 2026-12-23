// صندوق الدفع على شاشة التنشيط — بيقرأ الإعدادات من config.js
import { OWNER_INSTAPAY, OWNER_INSTAPAY_LINK, OWNER_CONTACT, OWNER_PRICE, OWNER_PRICE_PERIOD } from './config.js';
import { state } from './store.js';
import { toast } from './util.js';

const digits = (s) => String(s || '').replace(/[^\d]/g, '');
const esc_ = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function payBoxHTML() {
  const handle = String(OWNER_INSTAPAY || '').trim();
  const link = String(OWNER_INSTAPAY_LINK || '').trim();
  const contact = digits(OWNER_CONTACT);
  const amount = Number(OWNER_PRICE) || 0;
  const period = String(OWNER_PRICE_PERIOD || '').trim();
  const priceText = amount ? `${amount.toLocaleString('en-US')} ج.م${period ? ' / ' + period : ''}` : '';
  const hasHandle = !!handle;
  const msg = encodeURIComponent(`السلام عليكم، عايز كود تنشيط «حساباتك». كود الجهاز: ${state().license.deviceId}`);
  const wa = contact ? `https://wa.me/${contact}?text=${msg}` : '';

  return `<div class="paybox">
    <div class="paybox-head">
      <span class="paybox-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 14.5h4"/></svg></span>
      <div>
        <div class="paybox-title">للتنشيط: حوّل قيمة الاشتراك على إنستاباي</div>
        <div class="paybox-sub">${priceText ? 'قيمة الاشتراك: <b>' + esc_(priceText) + '</b>' : 'وبعدها ابعت صورة التحويل وهيوصلك كود التنشيط'}</div>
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
  const btn = root.querySelector('#pay-copy');
  if (!btn) return;
  btn.onclick = async () => {
    try { await navigator.clipboard.writeText(String(OWNER_INSTAPAY)); toast('تم نسخ عنوان إنستاباي', 'ok'); }
    catch { toast('العنوان: ' + OWNER_INSTAPAY); }
  };
}
