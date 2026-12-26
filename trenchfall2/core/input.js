import { settings } from './settings.js';
// Keyboard + mouse state. `hit` is true for one frame only.
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.pressed = new Set(); this.dx = 0; this.dy = 0; this.wheel = 0; this.locked = false; this.enabled = false; this.onUnlock = null;
    addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; if (this.enabled && ['Space', 'Tab', 'KeyF', 'ControlLeft'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.pressed.add(e.code); this.down.add(e.code); });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('mousemove', e => { if (!this.locked) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.dx += e.movementX; this.dy += e.movementY; });
    addEventListener('mousedown', e => { if (!this.enabled) return; const c = 'Mouse' + e.button; this.pressed.add(c); this.down.add(c); });
    addEventListener('mouseup', e => this.down.delete('Mouse' + e.button));
    addEventListener('contextmenu', e => { if (this.enabled) e.preventDefault(); });
    addEventListener('wheel', e => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) { this.down.clear(); this.onUnlock?.(); } });
  }
  lock() { try { const p = this.el.requestPointerLock?.({ unadjustedMovement: true }); p?.catch?.(() => this.el.requestPointerLock()?.catch?.(() => {})); } catch { /* headless or refused */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  is(...c) { return c.some(k => this.down.has(k)); }
  hit(...c) { return c.some(k => this.pressed.has(k)); }
  look() { const s = .0021 * settings.sens; const r = [this.dx * s, this.dy * s * (settings.invertY ? -1 : 1)]; this.dx = this.dy = 0; return r; }
  end() { this.pressed.clear(); this.wheel = 0; this.dx = this.dy = 0; }
}
