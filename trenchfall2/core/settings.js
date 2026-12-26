const KEY = 'tf2.settings';
const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const settings = { sens: 1, fov: 78, vol: .8, music: .55, quality: 'auto', motion: !reduce, gore: true, invertY: false, difficulty: 1 };
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* private window: defaults are fine */ }
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* nothing to do */ } }
export const store = {
  get(k, d) { try { const v = localStorage.getItem('tf2.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tf2.' + k, JSON.stringify(v)); } catch { /* nothing to do */ } },
  del(k) { try { localStorage.removeItem('tf2.' + k); } catch { /* nothing to do */ } },
};
