/* ══════════════════════════════════════════════════════════════
   «المنيو الأونلاين» — لينك المحل + كود QR على الطاولات
   • اللينك فيه توكن عشوائي خاص بالمحل (مش معرّف الحساب) وبيتخزن
     على السيرفر، فالزائر يفتح المنيو من غيره.
   • المفتاح هنا بيفتح/يقفل المنيو للزباين. لما يقفل، اللينك بيفضل
     موجود بس الزباين مش هيشوفوا حاجة.
   • الكود بيتولد على الجهاز (مفيش إنترنت مطلوب) وبيتحمّل صورة
     PNG أو يتطبع ورقة فيها ٤ كروت للطاولات.
   ══════════════════════════════════════════════════════════════ */
import { esc, toast, copyText, download, money, n } from '../util.js';
import { state } from '../store.js';
import { go } from '../nav.js';
import { isConfigured, isSignedIn, getSession, loadMenuLink, saveMenuLink, setMenuEnabled } from '../cloud.js';
import { printMenuQR } from '../print.js';
import { L } from '../labels.js';

let link = null;        // { token, enabled }
let loading = true;
let busy = false;
let err = '';

function newToken() {
  const A = 'abcdefghijkmnopqrstuvwxyz23456789';
  const b = new Uint8Array(24);
  (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
  return Array.from(b, (x) => A[x % A.length]).join('');
}

export function menuUrl(token) {
  const u = new URL('menu.html', location.href);
  u.search = '';
  u.hash = '';
  u.searchParams.set('t', token);
  return u.href;
}

function visibleItems() {
  return (state().products || []).filter((p) => p && p.active !== 0 && (p.name || '').trim());
}

function qrCanvas(text, px) {
  const c = document.createElement('canvas');
  const lib = window.qrcode;
  if (!lib) return c;
  const q = lib(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const cell = Math.max(2, Math.floor(px / (n + 8)));
  const size = (n + 8) * cell;
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#000';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) if (q.isDark(r, col)) ctx.fillRect((col + 4) * cell, (r + 4) * cell, cell, cell);
  }
  return c;
}

export function render(root) {
  paint(root);
  if (loading) load(root);
}

async function load(root) {
  loading = true;
  err = '';
  try {
    if (isConfigured() && isSignedIn()) {
      let row = await loadMenuLink();
      if (!row) {
        const token = newToken();
        await saveMenuLink(token, false);
        row = { token, enabled: false };
      }
      link = { token: row.token, enabled: row.enabled === true };
    }
  } catch (e) {
    err = e.message || 'مش قادر أجيب اللينك';
  }
  loading = false;
  paint(root);
}

function paint(root) {
  const shop = state().shop || {};
  const items = visibleItems();
  const signedIn = isConfigured() && isSignedIn();
  const url = link ? menuUrl(link.token) : '';
  const on = !!(link && link.enabled);

  root.innerHTML = `
    <div class="page-head"><div>
      <button class="small muted" id="bk">← المزيد</button>
      <h1>${esc(L().onlineMenu)}</h1>
      <div class="sub">${esc(L().onlineMenuLead)}</div>
    </div></div>

    ${!signedIn ? `<div class="card pad">
      <div class="li-title" style="margin-bottom:6px">محتاج تسجيل دخول الأول</div>
      <div class="small muted" style="line-height:1.8">المنيو الأونلاين شغال من حسابك على السيرفر، عشان كده لازم تسجل دخول بالإيميل وكلمة السر مرة واحدة على الجهاز ده.</div>
      <button class="btn btn-primary btn-block" id="go-acc" style="margin-top:12px">الحساب والمزامنة</button>
    </div>` : loading ? `<div class="card pad"><div class="small muted">لحظة…</div></div>` : `
      ${err ? `<div class="card pad" style="color:var(--danger)">${esc(err)}</div>` : ''}

      <div class="card pad">
        <div class="row" style="gap:10px;align-items:flex-start">
          <div class="grow">
            <div class="li-title">${esc(L().onlineMenu)} مفتوح للزباين</div>
            <div class="li-sub">${on ? 'أي حد عنده اللينك أو الكود يقدر يشوفه ويطلب' : 'اللينك موجود بس الصفحة مقفولة'}</div>
          </div>
          <label class="row" style="gap:8px;padding:4px">
            <input type="checkbox" id="sw" style="width:22px;height:22px" ${on ? 'checked' : ''} ${busy ? 'disabled' : ''}>
          </label>
        </div>
        <div class="hint" style="margin-top:8px">${items.length} ${esc(L().onlineItemWord)} ظاهر · بيتعرض بس ${esc(L().items)} المفعّلة، وبأسعار البيع.</div>
        ${!items.length ? `<div class="hint" style="color:var(--danger)">مفيش ${esc(L().items)} لسه — ضيفها الأول من تبويب ${esc(L().productsTab)}.</div>` : ''}
      </div>

      <div class="section-title"><span>اللينك</span></div>
      <div class="card pad">
        <div class="row" style="gap:8px">
          <input class="input grow" id="link" readonly value="${esc(url)}" dir="ltr" style="font-size:12.5px">
          <button class="btn btn-soft btn-sm" id="copy">نسخ</button>
        </div>
        <div class="row" style="gap:8px;margin-top:10px">
          <button class="btn btn-ghost btn-sm grow" id="share">إرسال على واتساب</button>
          <button class="btn btn-ghost btn-sm grow" id="open">فتح المنيو</button>
        </div>
        <div class="hint">اللينك ده خاص بمحلك، ومحدش يقدر يوصله بالكود العادي.</div>
      </div>

      <div class="section-title"><span>كود QR للطاولات</span></div>
      <div class="card pad">
        <div id="qrbox" style="display:flex;justify-content:center;padding:6px 0 10px"></div>
        <div class="row" style="gap:8px">
          <button class="btn btn-primary btn-sm grow" id="dl">تحميل الصورة</button>
          <button class="btn btn-ghost btn-sm grow" id="pr">طباعة ٤ كروت</button>
        </div>
        <div class="hint">اطبع الكود وحطه على كل طاولة. الصورة بتنزل على الموبايل في مجلد التنزيلات.</div>
      </div>

      <div class="section-title"><span>معاينة — اللي الزبون هيشوفه</span></div>
      <div class="card" style="overflow:hidden">
        <iframe id="prev" src="${esc(url)}" style="width:100%;height:560px;border:0;display:block" loading="lazy" title="معاينة المنيو"></iframe>
      </div>
      <div class="hint" style="text-align:center">${on ? 'دي المعاينة الحقيقية' : 'المعاينة هتقول «مش متاح» لحد ما تفتحه'}</div>
      <div style="height:20px"></div>
    `}`;

  const bk = root.querySelector('#bk'); if (bk) bk.onclick = () => go('/more');
  const acc = root.querySelector('#go-acc'); if (acc) acc.onclick = () => go('/account');
  const sw = root.querySelector('#sw');
  if (sw) sw.onchange = async () => {
    busy = true;
    const want = sw.checked;
    try {
      await setMenuEnabled(want);
      link.enabled = want;
      toast(want ? 'المنيو اتفتح — اللينك شغال دلوقتي' : 'المنيو اتقفل', 'ok');
    } catch (e) {
      toast(e.message || 'مش قادر أغيّر الحالة', 'err');
    }
    busy = false;
    paint(root);
  };
  const cp = root.querySelector('#copy');
  if (cp) cp.onclick = () => copyText(url);
  const sh = root.querySelector('#share');
  if (sh) sh.onclick = () => {
    const text = `منيو ${shop.name || 'المحل'}: ${url}`;
    if (navigator.share) navigator.share({ title: 'المنيو', text, url }).catch(() => {});
    else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  };
  const op = root.querySelector('#open');
  if (op) op.onclick = () => window.open(url, '_blank');

  const box = root.querySelector('#qrbox');
  if (box && link) {
    const cv = qrCanvas(url, 240);
    cv.style.width = '200px';
    cv.style.height = '200px';
    cv.style.imageRendering = 'pixelated';
    box.appendChild(cv);
  }
  const dl = root.querySelector('#dl');
  if (dl) dl.onclick = () => {
    const cv = qrCanvas(url, 720);
    cv.toBlob((b) => {
      if (b) { download(`menu-qr-${link.token.slice(0, 6)}.png`, b, 'image/png'); toast('الصورة نزلت', 'ok'); }
      else toast('مش قادر أعمل الصورة', 'err');
    }, 'image/png');
  };
  const pr = root.querySelector('#pr');
  if (pr) pr.onclick = () => {
    const cv = qrCanvas(url, 720);
    printMenuQR(shop.name || 'المنيو', url, cv.toDataURL('image/png'));
  };
}
