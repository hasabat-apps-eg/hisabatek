// الأصناف: القائمة والمحرر
import { esc, money, n, num, r2, toast, sheet, confirmBox, uid } from '../util.js';
import { state, addProduct, updateProduct, deleteProduct, product, save } from '../store.js';
import { go } from '../nav.js';
import { refresh } from '../bus.js';

const UNITS = ['قطعة', 'كيلو', 'علبة', 'كرتونة', 'لتر', 'متر', 'طبق', 'كوب'];
const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '38', '40', '42', '44'];
const COLORS = ['أسود', 'أبيض', 'بيج', 'أحمر', 'أزرق', 'كحلي', 'رمادي'];

export function render(root, route) {
  if (route.name === 'product') return editor(root, route.id);
  return list(root);
}

function list(root) {
  const s = state().shop;
  const prods = [...state().products].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
  const cats = [...new Set(prods.map((p) => p.cat).filter(Boolean))];
  const low = prods.filter((p) => n(p.stock) <= n(p.lowStock));
  root.innerHTML = `
    <div class="page-head">
      <div><h1>${s.preset === 'clothes' ? 'الأصناف' : 'المنيو والأصناف'}</h1>
        <div class="sub">${prods.length} صنف · ${low.length} قرب يخلص</div></div>
      <button class="btn btn-primary btn-sm" id="add"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>جديد</button>
    </div>
    <div class="search" style="margin-bottom:12px">
      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="pq" placeholder="ابحث في الأصناف" autocomplete="off">
    </div>
    <div id="plist"></div>
  `;
  const draw = (q = '') => {
    const qq = q.trim().toLowerCase();
    const items = prods.filter((p) => !qq || (p.name || '').toLowerCase().includes(qq) || (p.barcode || '').includes(qq) || (p.cat || '').toLowerCase().includes(qq));
    root.querySelector('#plist').innerHTML = items.length ? `<div class="card list">
      ${items.map((p) => {
        const isLow = n(p.stock) <= n(p.lowStock);
        return `<div class="list-item" data-p="${p.id}">
          <div class="avatar ${isLow ? 'gold' : ''}">${esc((p.name || '?').slice(0, 1))}</div>
          <div class="grow">
            <div class="li-title">${esc(p.name)}</div>
            <div class="li-sub">${p.cat ? esc(p.cat) + ' · ' : ''}جملة ${money(p.wholesale, false)} · بيع ${money(p.price, false)}</div>
          </div>
          <div class="li-end">
            <div class="amount ${isLow ? 'neg' : ''}">${p.stock} ${esc(p.unit || '')}</div>
            <div class="small ${isLow ? 'amount neg' : 'muted'}">${isLow ? 'مخزون قليل' : 'متاح'}</div>
          </div>
        </div>`;
      }).join('')}</div>`
      : `<div class="card empty"><svg viewBox="0 0 24 24"><path d="M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2V8.2Z"/></svg>
        <div style="font-weight:600;color:var(--ink2)">${q ? 'مفيش نتائج' : 'ابدأ بإضافة أول صنف'}</div>
        <button class="btn btn-primary" style="margin-top:14px" id="add2">إضافة صنف</button></div>`;
    const a2 = root.querySelector('#add2'); if (a2) a2.onclick = () => go('/product/new');
    root.querySelectorAll('[data-p]').forEach((el) => { el.onclick = () => go('/product/' + el.dataset.p); });
  };
  draw();
  root.querySelector('#pq').oninput = (e) => draw(e.target.value);
  root.querySelector('#add').onclick = () => go('/product/new');
}

function editor(root, id) {
  const isNew = !id || id === 'new';
  const s = state().shop;
  const p = isNew ? null : product(id);
  if (!isNew && !p) { go('/products'); return; }
  const preset = s.preset;
  const cats = [...new Set(state().products.map((x) => x.cat).filter(Boolean))];
  const v = p ? { name: p.name, cat: p.cat, unit: p.unit, cost: p.cost, wholesale: p.wholesale, price: p.price, barcode: p.barcode, stock: p.stock, lowStock: p.lowStock } : { name: '', cat: '', unit: preset === 'clothes' ? 'قطعة' : 'طبق', cost: '', wholesale: '', price: '', barcode: '', stock: 0, lowStock: s.lowStock || 5 };
  let variants = p && p.variants ? p.variants.map((x) => ({ ...x })) : [];

  root.innerHTML = `
    <div class="page-head">
      <div><h1>${isNew ? 'صنف جديد' : 'تعديل صنف'}</h1><div class="sub">${preset === 'clothes' ? 'الملابس: مقاسات وألوان وباركود' : 'المطعم: سعر الطبق والتكلفة'}</div></div>
      ${isNew ? '' : '<button class="iconbtn danger" id="del" aria-label="حذف"><svg viewBox="0 0 24 24"><path d="M6 7h12M9 7V5h6v2M8 7l1 13h6l1-13"/></svg></button>'}
    </div>
    <div class="card pad">
      <div class="field"><label>اسم الصنف</label><input class="input" id="f-name" value="${esc(v.name)}" placeholder="${preset === 'clothes' ? 'مثال: تيشيرت قطن' : 'مثال: كشري وسط'}"></div>
      <div class="inline2">
        <div class="field"><label>التصنيف</label><input class="input" id="f-cat" list="cats" value="${esc(v.cat)}" placeholder="مثال: مشروبات">
          <datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div class="field"><label>الوحدة</label><select class="input" id="f-unit">${UNITS.map((u) => `<option ${v.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
      </div>
      <div class="inline2">
        <div class="field"><label>سعر الجملة</label><input class="input" id="f-wh" inputmode="decimal" value="${v.wholesale}" placeholder="0"></div>
        <div class="field"><label>سعر البيع</label><input class="input" id="f-price" inputmode="decimal" value="${v.price}" placeholder="0"></div>
      </div>
      <div class="inline2">
        <div class="field"><label>سعر التكلفة</label><input class="input" id="f-cost" inputmode="decimal" value="${v.cost}" placeholder="0">
          <div class="hint">بيتحدّث تلقائي من فواتير الشراء</div></div>
        <div class="field"><label>الباركود (اختياري)</label><input class="input" id="f-bar" value="${esc(v.barcode)}" placeholder="امسح أو اكتب"></div>
      </div>
      <div class="inline2">
        <div class="field"><label>المخزون الحالي</label><input class="input" id="f-stock" inputmode="decimal" value="${v.stock}" placeholder="0"></div>
        <div class="field"><label>تنبيه عند</label><input class="input" id="f-low" inputmode="decimal" value="${v.lowStock}" placeholder="5"></div>
      </div>
    </div>

    ${preset === 'clothes' ? `<div class="section-title"><span>المقاسات والألوان</span><span class="small muted">اختياري</span></div>
    <div class="card pad">
      <div id="vars"></div>
      <div class="row" style="gap:6px;margin-top:8px"><input class="input" id="v-new" placeholder="مثال: أحمر / L" style="min-height:42px"><button class="btn btn-soft btn-sm" id="v-add">إضافة</button></div>
      <div class="chips" style="margin-top:10px">${SIZES.map((x) => `<button class="chip" data-size="${x}">${x}</button>`).join('')}</div>
      <div class="chips">${COLORS.map((x) => `<button class="chip" data-color="${x}">${x}</button>`).join('')}</div>
    </div>` : ''}

    <button class="btn btn-primary btn-block" id="save" style="margin-top:16px">حفظ الصنف</button>
    <div style="height:20px"></div>
  `;

  const drawVars = () => {
    const box = root.querySelector('#vars');
    if (!box) return;
    box.innerHTML = variants.length ? variants.map((x, i) => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)">
      <div class="grow"><div style="font-weight:600;font-size:13.5px">${esc(x.label)}</div>
        <div class="small muted">${x.price ? money(x.price, false) : 'بسعر الصنف'}</div></div>
      <button class="iconbtn" data-vp="${i}" style="width:30px;height:30px"><svg viewBox="0 0 24 24" style="width:15px;height:15px"><path d="M4 20h4l10-10-4-4L4 16v4Z"/></svg></button>
      <button class="iconbtn danger" data-vd="${i}" style="width:30px;height:30px"><svg viewBox="0 0 24 24" style="width:15px;height:15px"><path d="M6 7h12M9 7V5h6v2M8 7l1 13h6l1-13"/></svg></button>
    </div>`).join('') : '<div class="small muted">مفيش مقاسات. ضيف زي «أحمر / L».</div>';
    box.querySelectorAll('[data-vd]').forEach((b) => b.onclick = () => { variants.splice(+b.dataset.vd, 1); drawVars(); });
    box.querySelectorAll('[data-vp]').forEach((b) => b.onclick = () => {
      const i = +b.dataset.vp;
      const val = prompt('سعر خاص للمقاس (سيب فاضي = سعر الصنف)', variants[i].price || '');
      if (val == null) return;
      variants[i].price = num(val) || 0; drawVars();
    });
  };
  if (preset === 'clothes') {
    drawVars();
    const addV = (label) => {
      if (!label) return;
      if (!variants.some((x) => x.label === label)) variants.push({ id: uid('v_'), label, price: 0 });
      drawVars();
    };
    root.querySelector('#v-add').onclick = () => { const el = root.querySelector('#v-new'); addV(el.value.trim()); el.value = ''; };
    root.querySelector('#v-new').onkeydown = (e) => { if (e.key === 'Enter') { addV(e.target.value.trim()); e.target.value = ''; } };
    root.querySelectorAll('[data-size]').forEach((b) => b.onclick = () => addV(b.dataset.size));
    root.querySelectorAll('[data-color]').forEach((b) => b.onclick = () => addV(b.dataset.color));
  }

  root.querySelector('#save').onclick = () => {
    const data = {
      name: root.querySelector('#f-name').value.trim(),
      cat: root.querySelector('#f-cat').value.trim(),
      unit: root.querySelector('#f-unit').value,
      cost: num(root.querySelector('#f-cost').value),
      wholesale: num(root.querySelector('#f-wh').value),
      price: num(root.querySelector('#f-price').value),
      barcode: root.querySelector('#f-bar').value.trim(),
      stock: num(root.querySelector('#f-stock').value),
      lowStock: num(root.querySelector('#f-low').value),
      variants,
    };
    if (!data.name) { toast('اكتب اسم الصنف', 'err'); return; }
    if (!data.price && !data.wholesale) { toast('حدّد سعر البيع أو الجملة', 'err'); return; }
    if (isNew) { addProduct(data); toast('تم إضافة الصنف', 'ok'); }
    else { updateProduct(id, data); toast('تم الحفظ', 'ok'); }
    go('/products');
  };

  const del = root.querySelector('#del');
  if (del) del.onclick = async () => {
    if (await confirmBox({ title: 'حذف الصنف؟', text: 'الأصناف المستخدمة في فواتير قديمة هتفضل ظاهرة في الفواتير.', ok: 'حذف', danger: true })) {
      deleteProduct(id); go('/products');
    }
  };
}
