// Flow-field navigation. One Dijkstra sweep from the targets serves every walker on the map,
// so a hundred of the dead cost the same to steer as one.
export class Nav {
  constructor(size, cell = 1) { this.cell = cell; this.n = Math.ceil(size / cell); this.half = size / 2; const N = this.n * this.n; this.cost = new Uint8Array(N).fill(1); this.dist = new Float32Array(N); this.fx = new Float32Array(N); this.fz = new Float32Array(N); this.crowd = new Uint8Array(N); this.buckets = []; }
  idx(x, z) { const i = Math.floor((x + this.half) / this.cell), j = Math.floor((z + this.half) / this.cell); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
  // 1 = open, 2..200 = slow or breakable, 255 = solid
  set(x, z, c) { const i = this.idx(x, z); if (i >= 0) this.cost[i] = c; }
  box(x, z, hx, hz, yaw, c, pad = .3, only) {
    const r = Math.hypot(hx, hz) + pad, co = Math.cos(yaw), si = Math.sin(yaw);
    for (let pz = z - r; pz <= z + r; pz += this.cell * .7) for (let px = x - r; px <= x + r; px += this.cell * .7) { const dx = px - x, dz = pz - z; if (Math.abs(dx * co - dz * si) <= hx + pad && Math.abs(dx * si + dz * co) <= hz + pad) { const i = this.idx(px, pz); if (i >= 0 && (!only || only(this.cost[i]))) this.cost[i] = c; } }
  }
  solid(x, z) { const i = this.idx(x, z); return i < 0 || this.cost[i] === 255; }
  // bucketed Dijkstra; targets = [{x,z,bias}]
  solve(targets, maxD = 400) {
    const { n, cost, dist, crowd } = this, B = this.buckets; dist.fill(1e9); for (const b of B) if (b) b.length = 0; const Q = 2;
    const push = (i, d) => { dist[i] = d; const k = Math.floor(d * Q); (B[k] ||= []).push(i); };
    for (const t of targets) { let i = this.idx(t.x, t.z); if (i >= 0 && t.bias + 0 < dist[i]) push(i, t.bias || 0); }
    const D = [1, -1, n, -n, 1 + n, 1 - n, -1 + n, -1 - n], L = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414];
    for (let k = 0; k < B.length && k < maxD * Q; k++) {
      const b = B[k]; if (!b) continue;
      for (let q = 0; q < b.length; q++) {
        const i = b[q], d = dist[i]; if (Math.floor(d * Q) !== k) continue; const x = i % n, z = (i / n) | 0; if (x < 1 || z < 1 || x > n - 2 || z > n - 2) continue;
        for (let m = 0; m < 8; m++) { const j = i + D[m], c = cost[j]; if (c === 255) continue; if (m > 3) { const s = D[m]; const ax = s === 1 + n || s === 1 - n ? 1 : -1, az = s - ax; if (cost[i + ax] === 255 || cost[i + az] === 255) continue; } const nd = d + L[m] * (c + crowd[j] * .6); if (nd < dist[j] - .01) push(j, nd); }
      }
    }
    for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) {
      const i = z * n + x; const h = dist[i]; if (h > 9e8) { this.fx[i] = this.fz[i] = 0; continue; }
      let bx = 0, bz = 0, bd = h; for (let m = 0; m < 8; m++) { const j = i + D[m]; const dj = dist[j]; if (dj < bd) { if (m > 3) { const s = D[m]; const ax = s === 1 + n || s === 1 - n ? 1 : -1, az = s - ax; if (cost[i + ax] === 255 || cost[i + az] === 255) continue; } bd = dj; const s = D[m]; bx = s === 1 || s === 1 + n || s === 1 - n ? 1 : s === -1 || s === -1 + n || s === -1 - n ? -1 : 0; bz = s === n || s === 1 + n || s === -1 + n ? 1 : s === -n || s === 1 - n || s === -1 - n ? -1 : 0; } }
      const l = Math.hypot(bx, bz) || 1; this.fx[i] = bx / l; this.fz[i] = bz / l;
    }
  }
  // smoothed direction at a point
  dir(x, z, out) {
    const gx = (x + this.half) / this.cell - .5, gz = (z + this.half) / this.cell - .5, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz; let sx = 0, sz = 0;
    for (let a = 0; a < 4; a++) { const i = ix + (a & 1), j = iz + (a >> 1); if (i < 0 || j < 0 || i >= this.n || j >= this.n) continue; const k = j * this.n + i; if (this.cost[k] === 255) continue; const w = ((a & 1) ? fx : 1 - fx) * ((a >> 1) ? fz : 1 - fz); sx += this.fx[k] * w; sz += this.fz[k] * w; }
    const l = Math.hypot(sx, sz); if (l < 1e-4) { out.x = out.z = 0; return false; } out.x = sx / l; out.z = sz / l; return true;
  }
  at(x, z) { const i = this.idx(x, z); return i < 0 ? 1e9 : this.dist[i]; }
}
