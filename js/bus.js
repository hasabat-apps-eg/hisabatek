// ناقل إعادة الرسم (بدون دورات استيراد)
let _render = null;
export function bindRender(fn) { _render = fn; }
export function refresh() { if (_render) _render(); }
