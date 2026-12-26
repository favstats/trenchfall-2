export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const dist2 = (ax, az, bx, bz) => { const x = ax - bx, z = az - bz; return x * x + z * z; };

// Seeded generator: every world is reproducible from its seed.
export class Rng {
  constructor(seed = 1) { this.s = (seed >>> 0) || 1; }
  next() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(a) { return a[Math.floor(this.next() * a.length)]; }
  chance(p) { return this.next() < p; }
  shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  weighted(list, w = e => e.w) { let t = 0; for (const e of list) t += w(e); let r = this.next() * t; for (const e of list) { r -= w(e); if (r <= 0) return e; } return list[list.length - 1]; }
}
export const R = new Rng((Math.random() * 4e9) >>> 0);      // cosmetic randomness only
export const rand = (a, b) => R.range(a, b);
export const pick = a => R.pick(a);

export function hash2(x, z, seed = 0) { let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; }
export function noise2(x, z, seed = 0) {
  const ix = Math.floor(x), iz = Math.floor(z); let fx = x - ix, fz = z - iz; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash2(ix, iz, seed), hash2(ix + 1, iz, seed), fx), lerp(hash2(ix, iz + 1, seed), hash2(ix + 1, iz + 1, seed), fx), fz) * 2 - 1;
}
export function fbm(x, z, oct = 4, seed = 0) { let a = .5, s = 0, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, z, seed + i * 17); n += a; x *= 2.03; z *= 2.03; a *= .5; } return s / n; }

// distance from a point to a segment in the ground plane, plus how far along it
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz; const t = l ? clamp(((px - ax) * dx + (pz - az) * dz) / l, 0, 1) : 0;
  return { d: Math.hypot(px - ax - dx * t, pz - az - dz * t), t };
}

// critically tuned spring used for recoil, sway, landing and every "weighty" motion
export class Spring {
  constructor(k = 120, c = 14, x = 0) { this.k = k; this.c = c; this.x = x; this.v = 0; this.t = x; }
  kick(v) { this.v += v; }
  step(dt) { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (-this.k * (this.x - this.t) - this.c * this.v) * h; this.x += this.v * h; } return this.x; }
}
export class Emitter {
  constructor() { this.m = {}; }
  on(e, f) { (this.m[e] ||= []).push(f); return () => { this.m[e] = this.m[e].filter(g => g !== f); }; }
  emit(e, ...a) { for (const f of [...(this.m[e] || [])]) f(...a); }
  clear() { this.m = {}; }
}
