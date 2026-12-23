// سطر «خدمة العملاء» + زر واتساب — بيقرأ الإعدادات من config.js
import { OWNER_CONTACT, OWNER_CONTACT_LABEL } from './config.js';

export const waDigits = () => String(OWNER_CONTACT || '').replace(/[^\d]/g, '');

// 201110618993 → 0111 061 8993 (شكل مقروء للمصريين)
export function prettyPhone(raw = OWNER_CONTACT) {
  let d = String(raw || '').replace(/[^\d]/g, '');
  if (d.startsWith('20')) d = '0' + d.slice(2);
  if (d.length === 11) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return d;
}

export function waLink(text = 'السلام عليكم، محتاج مساعدة في تطبيق حساباتك') {
  const d = waDigits();
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : '';
}

export function contactHTML({ sub = '', compact = false } = {}) {
  if (!waDigits()) return '';
  return `<div class="contactbox${compact ? ' compact' : ''}">
    <div class="contact-row">
      <span class="paybox-ic" style="width:34px;height:34px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5Z"/></svg></span>
      <div class="grow">
        <div class="li-title">${OWNER_CONTACT_LABEL || 'خدمة العملاء'}</div>
        <div class="small muted"><span dir="ltr" class="num">${prettyPhone()}</span>${sub ? ' · ' + sub : ''}</div>
      </div>
    </div>
    <a class="btn btn-soft btn-block btn-sm" href="${waLink()}" target="_blank" rel="noopener">كلمنا على واتساب</a>
  </div>`;
}
