import { Game } from './game.js';
import { Menu } from './ui/menu.js';
import { settings, store } from './core/settings.js';
import { Hold, buildFront } from './modes/hold.js';
import { Over, MISSIONS } from './modes/over.js';
import { Descent } from './modes/descent.js';
import { ATM } from './modes/atmos.js';
import { rand, pick, clamp } from './core/util.js';

const $ = s => document.querySelector(s);
class App {
  constructor() { this.menu = new Menu(this); this.missions = MISSIONS; this.paused = false; this.playing = false; this.modals = 0; this.last = 0; }
  async boot() {
    const load = $('#load'); try { if (!document.createElement('canvas').getContext('webgl2')) throw Error('This browser has no WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.'); this.g = new Game($('#view')); await this.g.init(k => { load.querySelector('i').style.width = k * 100 + '%'; }); } catch (e) { console.error(e); load.querySelector('p').textContent = 'Could not start: ' + e.message; return; }
    const g = this.g; g.input.onUnlock = () => { if (this.playing && !this.modals && !this.paused) this.pause(); }; addEventListener('keydown', e => { if (e.code === 'Escape') { const s = this.menu.stack.at(-1); if (s?.onEsc) { e.preventDefault(); s.onEsc(); } else if (this.playing && !this.modals && !this.paused && !g.input.locked) this.pause(); } }); g.canvas.addEventListener('click', () => { if (this.playing && !this.paused && !this.modals && !g.input.locked) g.input.lock(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing && !this.paused && !this.modals && !this.qa) this.pause(); });
    await this.backdrop(); g.rn.r.compile(g.rn.scene, g.rn.cam); load.remove(); this.menu.title(); requestAnimationFrame(t => this.loop(t)); window.TF2 = this; window.TF2.ready = true;
  }
  click() { this.g.audio.start(); this.g.audio.ui(); }
  applySettings(k) { this.g.audio.setVol(); if (k === 'quality') this.g.rn.resize(); }
  // the title screen is the real front line at dusk, with the dead walking it
  async backdrop() { const g = this.g; g.mode = null; g.clean(); buildFront(g, 7); g.rn.atmosphere(ATM.dusk); g.hud.show(false); g.rn.showVM = false; g.hideVM = true; g.player.alive = true; g.player.ghost = true; g.player.lamp = false; g.frozen = true; g.wetBase = .3; this.title = 0; g.objTargets.push({ x: 40, z: -9, y: 0, alive: true, rad: .3, hurt() {} }); for (let i = 0; i < 46; i++) g.zombies.spawn(pick(['shambler', 'shambler', 'shambler', 'jogger', 'gasser', 'officer', 'brute', 'crawler']), rand(-26, 26), rand(-46, -13), { yaw: rand(-.6, .6) + 1.5 }); g.zombies.speedMul = 1; }
  titleCam(dt) { const g = this.g, c = g.rn.cam; this.title += dt; const t = this.title * (settings.motion ? .05 : 0); c.position.set(-10 + Math.sin(t) * 2.2, g.world.height(-10, 1) + 1.55 + Math.sin(t * 1.7) * .1, 1.2); c.rotation.set(-.03 + Math.sin(t * 1.3) * .012, -.55 + Math.sin(t * .8) * .07, 0, 'YXZ'); c.fov = 52; c.updateProjectionMatrix(); c.updateMatrixWorld(); g.rn.torch.intensity = 0; for (const m of g.zombies.list) if (m.x > 32) { m.x = rand(-34, -28); m.z = rand(-46, -13); m.y = g.world.height(m.x, m.z); } }
  async start(mode, o = {}) { const g = this.g; g.audio.start(); this.menu.clear(); this.last_ = [mode, o]; g.hideVM = false; g.clean(); g.world.uWet.value = 0; if (mode === 'cont') { mode = 'hold'; o = { load: true }; } g.mode = mode === 'hold' ? new Hold(g, this) : mode === 'over' ? new Over(g, this) : new Descent(g, this); this.playing = true; this.paused = false; this.modals = 0; this.grace = performance.now() + 900; g.hud.show(true); g.input.enabled = true; g.input.lock(); await g.mode.start(o); g.hud.weapon(); g.hud.items(); g.rn.bakeEnv(); }
  pause() { this.paused = true; this.g.input.enabled = false; this.g.audio.pause(true); this.g.input.unlock(); this.menu.pause(); }
  resume() { this.paused = false; this.g.input.enabled = true; this.g.audio.pause(false); this.g.input.lock(); this.g.input.end(); }
  // run something that needs the mouse pointer; the world waits
  async modal(f) { const g = this.g; this.modals++; g.input.enabled = false; g.input.unlock(); g.input.down.clear(); try { return await f(); } finally { this.modals--; if (this.playing && !this.modals) { g.input.enabled = true; g.input.end(); g.input.lock(); } } }
  async finish(o) { const g = this.g, m = g.mode; await new Promise(r => setTimeout(r, 2600)); if (g.mode !== m) return; const again = await this.modal(() => this.menu.brief({ title: o.title, text: o.text, stats: o.stats, go: o.go || 'Try again', alt: 'Back to menu' })); if (again) (o.next || o.retry)(); else this.quit(); }
  async quit() { const g = this.g; this.playing = false; this.idle = undefined; $('#grab')?.remove(); this.paused = false; g.input.enabled = false; g.input.unlock(); g.audio.pause(false); g.audio.setIndoor(false); g.audio.rain(0); this.menu.clear(); await this.backdrop(); this.menu.title(); }
  loop(t) { requestAnimationFrame(q => this.loop(q)); const dt = Math.min(.1, (t - (this.last || t)) / 1000); this.last = t; this.step(dt); }
  step(dt) { const g = this.g; if (this.playing) { const idle = !this.paused && !this.modals && !g.input.locked && !this.qa && !(this.grace > performance.now()); if (idle !== this.idle) { this.idle = idle; let h = $('#grab'); if (!h) { h = document.createElement('div'); h.id = 'grab'; h.textContent = 'Click to play'; document.body.append(h); } h.classList.toggle('hide', !idle); } if (!this.paused && !this.modals && !idle) { g.update(dt); } } else { g.update(dt); this.titleCam(dt); } g.audio.rain?.(this.playing && g.audio.c ? g.rainK || 0 : 0); g.rn.render(dt || .001); }
}
new App().boot();
