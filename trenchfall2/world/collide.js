// 2.5D collision: oriented boxes and circles with a height span, bucketed in a hash grid.
// Everything solid in all three modes goes through here, so bullets, bodies and AI agree on what a wall is.
const CELL = 4;
export class Colliders {
  constructor() { this.map = new Map(); this.list = []; this.stamp = 0; }
  key(ix, iz) { return ix * 73856093 ^ iz * 19349663; }
  add(c) {
    c.r2 = c.hx !== undefined ? Math.hypot(c.hx, c.hz) : c.r; c.cos = Math.cos(c.yaw || 0); c.sin = Math.sin(c.yaw || 0); c.y0 ??= -50; c.y1 ??= 50; c.mark = 0; c.cells = [];
    for (let ix = Math.floor((c.x - c.r2) / CELL); ix <= Math.floor((c.x + c.r2) / CELL); ix++) for (let iz = Math.floor((c.z - c.r2) / CELL); iz <= Math.floor((c.z + c.r2) / CELL); iz++) {
      const k = this.key(ix, iz); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(c); c.cells.push(k);
    }
    this.list.push(c); return c;
  }
  remove(c) { if (!c || c.gone) return; c.gone = true; for (const k of c.cells) { const a = this.map.get(k); const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } const j = this.list.indexOf(c); if (j >= 0) this.list.splice(j, 1); }
  clear() { this.map.clear(); this.list.length = 0; }
  // push a vertical cylinder out of everything it overlaps; returns true if it touched something
  push(o, r, y0, y1, filter) {
    let hit = false; this.lastHit = null; if (!(Math.abs(o.x) < 5e3 && Math.abs(o.z) < 5e3 && r < 50)) return false; // a runaway body must never walk the whole grid
    for (let pass = 0; pass < 2; pass++) {
      const st = ++this.stamp;
      for (let ix = Math.floor((o.x - r) / CELL); ix <= Math.floor((o.x + r) / CELL); ix++) for (let iz = Math.floor((o.z - r) / CELL); iz <= Math.floor((o.z + r) / CELL); iz++) {
        const a = this.map.get(this.key(ix, iz)); if (!a) continue;
        for (const c of a) {
          if (c.mark === st || y1 < c.y0 || y0 > c.y1 || (filter && !filter(c)) || c.ghost) continue; c.mark = st;
          const dx = o.x - c.x, dz = o.z - c.z;
          if (c.hx === undefined) { const R = r + c.r, d = Math.hypot(dx, dz); if (d < R) { const s = d > 1e-5 ? (R - d) / d : 0; o.x += dx * s || R - d; o.z += dz * s; hit = true; this.lastHit = c; } continue; }
          const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos; const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
          let ex = lx - qx, ez = lz - qz; const d = Math.hypot(ex, ez);
          if (d >= r) continue;
          if (d > 1e-5) { const s = (r - d) / d; ex *= s; ez *= s; }
          else { const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz); if (px < pz) { ex = (px + r) * Math.sign(lx || 1); ez = 0; } else { ex = 0; ez = (pz + r) * Math.sign(lz || 1); } }
          o.x += ex * c.cos + ez * c.sin; o.z += -ex * c.sin + ez * c.cos; hit = true; this.lastHit = c;
        }
      }
    }
    return hit;
  }
  // nearest hit along a ray (d normalised): {t, c, nx, nz} or null
  ray(ox, oy, oz, dx, dy, dz, maxD, filter) {
    if (!(Math.abs(ox) < 5e3 && Math.abs(oz) < 5e3 && maxD < 5e3)) return null; let best = null, bt = maxD; const st = ++this.stamp;
    let ix = Math.floor(ox / CELL), iz = Math.floor(oz / CELL); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1; const tdx = Math.abs(CELL / (dx || 1e-9)), tdz = Math.abs(CELL / (dz || 1e-9));
    let tx = ((ix + (dx > 0 ? 1 : 0)) * CELL - ox) / (dx || 1e-9), tz = ((iz + (dz > 0 ? 1 : 0)) * CELL - oz) / (dz || 1e-9), t = 0;
    for (let n = 0; n < 400 && t <= bt; n++) {
      const a = this.map.get(this.key(ix, iz));
      if (a) for (const c of a) { if (c.mark === st || c.noShot || (filter && !filter(c))) continue; c.mark = st; const h = this.hit(c, ox, oy, oz, dx, dy, dz, bt); if (h) { best = h; bt = h.t; } }
      if (tx < tz) { t = tx; tx += tdx; ix += sx; } else { t = tz; tz += tdz; iz += sz; }
    }
    return best;
  }
  hit(c, ox, oy, oz, dx, dy, dz, maxT) {
    const px = ox - c.x, pz = oz - c.z; let t0 = 0, t1 = maxT, nx = 0, ny = 0, nz = 0;
    if (c.hx === undefined) {
      const A = dx * dx + dz * dz, B = px * dx + pz * dz, C = px * px + pz * pz - c.r * c.r, D = B * B - A * C; if (D < 0 || A < 1e-9) return null;
      const t = (-B - Math.sqrt(D)) / A; if (t < 0 || t > maxT) return null; const y = oy + dy * t; if (y < c.y0 || y > c.y1) return null; return { t, c, nx: (px + dx * t) / c.r, ny: 0, nz: (pz + dz * t) / c.r };
    }
    const lo = [px * c.cos - pz * c.sin, oy, px * c.sin + pz * c.cos], ld = [dx * c.cos - dz * c.sin, dy, dx * c.sin + dz * c.cos], mn = [-c.hx, c.y0, -c.hz], mx = [c.hx, c.y1, c.hz]; let ax = -1, sg = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(ld[i]) < 1e-9) { if (lo[i] < mn[i] || lo[i] > mx[i]) return null; continue; }
      let a = (mn[i] - lo[i]) / ld[i], b = (mx[i] - lo[i]) / ld[i], s = -1; if (a > b) { [a, b] = [b, a]; s = 1; } if (a > t0) { t0 = a; ax = i; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null;
    }
    if (ax < 0) return null; if (ax === 0) { nx = c.cos * sg; nz = -c.sin * sg; } else if (ax === 1) ny = sg; else { nx = c.sin * sg; nz = c.cos * sg; }
    return { t: t0, c, nx, ny, nz };
  }
}
