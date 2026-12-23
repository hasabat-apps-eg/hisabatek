// التوجيه
export function go(path) {
  if (location.hash === '#' + path) { window.dispatchEvent(new HashChangeEvent('hashchange')); return; }
  location.hash = '#' + path;
}
export function back() { history.back(); }
export function current() {
  const h = location.hash.replace(/^#/, '') || '/home';
  const [path, q] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || 'home', id: parts[1] || '', query: new URLSearchParams(q || '') };
}
