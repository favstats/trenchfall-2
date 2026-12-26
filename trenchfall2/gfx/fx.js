import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { FOG_GLSL, NLIGHT } from './renderer.js';
import { R, rand, clamp, lerp, TAU } from '../core/util.js';
import { settings } from '../core/settings.js';

// atlas cells
export const P = { SMOKE: 0, SMOKE2: 1, SMOKE3: 2, SMOKE4: 3, BLOOD: 4, BLOOD2: 5, DIRT: 6, DIRT2: 7, FIRE: 8, FIRE2: 9, DOT: 10, STREAK: 11, FLASH: 12, FLASH2: 13, RING: 14, MIST: 15 };
const MAXP = 3600;

function atlas() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 4; const g = c.getContext('2d'); const rnd = (a, b) => a + (b - a) * R.next();
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S + S / 2, ((i / 4) | 0) * S + S / 2); g.beginPath(); g.rect(-S / 2 + 1, -S / 2 + 1, S - 2, S - 2); g.clip(); f(); g.restore(); };
  const blob = (x, y, r, a, v = 255) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${v},${v},${v},${a})`); q.addColorStop(.5, `rgba(${v},${v},${v},${a * .45})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 4; i++) cell(i, () => { for (let k = 0; k < 120; k++) { const a = rnd(0, TAU), d = Math.sqrt(R.next()) * 62; const y = Math.sin(a) * d; blob(Math.cos(a) * d, y, rnd(18, 46), .13, Math.round(clamp(170 - y * 1.1 + rnd(-40, 40), 60, 255))); } });
  for (const i of [P.BLOOD, P.BLOOD2]) cell(i, () => { for (let k = 0; k < 46; k++) { const a = rnd(0, TAU), d = R.next() ** 1.6 * 104, r = lerp(26, 3, d / 104) * rnd(.4, 1.1); g.fillStyle = `rgba(255,255,255,${rnd(.7, 1)})`; g.beginPath(); g.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * (1 + d / 90), r * .7, a, 0, TAU); g.fill(); } });
  for (const i of [P.DIRT, P.DIRT2]) cell(i, () => { for (let k = 0; k < 70; k++) { const a = rnd(0, TAU), d = R.next() ** .8 * 100, r = rnd(2, 15) * (1 - d / 150); const v = rnd(90, 255) | 0; g.fillStyle = `rgba(${v},${v},${v},1)`; g.beginPath(); for (let q = 0; q < 6; q++) g.lineTo(Math.cos(a) * d + Math.cos(q) * r * rnd(.6, 1.2), Math.sin(a) * d + Math.sin(q) * r * rnd(.6, 1.2)); g.fill(); } });
  for (const i of [P.FIRE, P.FIRE2]) cell(i, () => { for (let k = 0; k < 60; k++) { const t = R.next(); blob(rnd(-46, 46) * (1 - t * .7), 70 - t * 150, lerp(36, 12, t) * rnd(.6, 1.2), .2, 255); } });
  cell(P.DOT, () => { blob(0, 0, 60, 1); blob(0, 0, 24, 1); });
  cell(P.STREAK, () => { const q = g.createLinearGradient(-120, 0, 120, 0); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.75, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, 120, 9, 0, 0, TAU); g.fill(); });
  for (const i of [P.FLASH, P.FLASH2]) cell(i, () => { for (let k = 0; k < 13; k++) { g.save(); g.rotate(rnd(0, TAU)); const L = rnd(45, 118), q = g.createLinearGradient(0, 0, L, 0); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -rnd(6, 15)); g.lineTo(L, 0); g.lineTo(0, rnd(6, 15)); g.fill(); g.restore(); } blob(0, 0, 62, 1); });
  cell(P.RING, () => { const q = g.createRadialGradient(0, 0, 70, 0, 0, 122); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(.7, 'rgba(255,255,255,.8)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(-128, -128, 256, 256); });
  cell(P.MIST, () => { for (let k = 0; k < 50; k++) { const a = rnd(0, TAU), d = Math.sqrt(R.next()) * 60; blob(Math.cos(a) * d, Math.sin(a) * d, rnd(14, 50), .12); } for (let k = 0; k < 40; k++) { const a = rnd(0, TAU), d = rnd(20, 108); blob(Math.cos(a) * d, Math.sin(a) * d, rnd(2, 6), .7); } });
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; return t;
}

export class FX {
  constructor(rn) {
    this.rn = rn; this.n = 0; const N = MAXP; this.p = []; for (let i = 0; i < N; i++) this.p.push({ life: 0 }); this.head = 0; this.alive = []; this.wind = { x: .7, z: .25 };
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.aP = at('iP', 4); this.aC = at('iC', 4); this.aM = at('iM', 4); this.aV = at('iV', 3); g.instanceCount = 0; this.g = g;
    const f = rn.fogU; const mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { tM: { value: atlas() }, tDepth: rn.sharedU.tDepth, uRes: rn.gradeU.uRes, uFogCol: f.uFogCol, uFogSun: f.uFogSun, uSunDir: f.uSunDir, uFogP: f.uFogP, uLP: f.uLP, uLC: f.uLC, uAmb: this.uAmb = { value: new THREE.Color(.3, .3, .3) }, uSunL: this.uSunL = { value: new THREE.Color(.3, .3, .3) }, uProj: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */`attribute vec4 iP,iC,iM; attribute vec3 iV; varying vec2 vU; varying vec4 vC; varying float vZ,vE,vSz; varying vec3 vW,vL; uniform vec4 uLP[${NLIGHT}]; uniform vec3 uLC[${NLIGHT}]; uniform vec3 uAmb,uSunL;
        void main(){ vec4 mv=viewMatrix*vec4(iP.xyz,1.); vec2 q=position.xy; vec2 o; 
          if(iM.w>0.){ vec3 vv=(viewMatrix*vec4(iV,0.)).xyz; vec3 dir=normalize(mv.xyz); vec2 d=vv.xy-mv.xy/mv.z*vv.z; float L=length(d); d=L>1e-4?d/L:vec2(1.,0.); float st=iP.w+min(L,iM.w*40.)*iM.w*.02; o=d*q.x*st+vec2(-d.y,d.x)*q.y*iP.w; } else { float c=cos(iM.x),s=sin(iM.x); o=vec2(c*q.x-s*q.y,s*q.x+c*q.y)*iP.w; }
          mv.xy+=o; vZ=-mv.z; vec2 cell=vec2(mod(iM.y,4.),3.-floor(iM.y/4.)); vU=(cell+(q*.496+.5))/4.; vC=iC; vE=iM.z; vW=(inverse(viewMatrix)*mv).xyz; vSz=iP.w; vL=uAmb+uSunL; for(int i=0;i<${NLIGHT};i++){ vec3 d=uLP[i].xyz-iP.xyz; vL+=uLC[i]*260./(1.+dot(d,d)*.35)*step(length(d),uLP[i].w*1.4); }
          gl_Position=projectionMatrix*mv; }`,
      fragmentShader: /* glsl */`varying vec2 vU; varying vec4 vC; varying float vZ,vE,vSz; varying vec3 vW,vL; uniform sampler2D tM,tDepth; uniform vec2 uRes; uniform vec2 uProj; ${FOG_GLSL}
        void main(){ float d=texture2D(tDepth,gl_FragCoord.xy/uRes).r; float sz=1e4; if(d<1.){ float nd=(d-.02)/.98*2.-1.; sz=uProj.y/(nd+uProj.x); } float soft=clamp((sz-vZ)/max(.04,vSz*.45),0.,1.); if(d<.02||soft<=0.||vZ<.06) discard;
          vec4 t=texture2D(tM,vU); float a=t.a*vC.a*soft*smoothstep(.06,.5,vZ); if(a<.003) discard; vec3 rd=normalize(vW-cameraPosition); float f=fogAmount(cameraPosition,rd,vZ); vec3 lit=vC.rgb*t.rgb*vL; lit=mix(lit,fogColor(rd),f*.85); vec3 em=vC.rgb*vE*(1.-f*.7);
          gl_FragColor=vec4(lit*a*step(vE,.001)+em*a,vE>.001?0.:a); }` });
    this.mat = mat; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; rn.fxScene.add(m); this.world = null; this.debrisInit(); this.decalInit();
  }
  add(o) { const p = this.p[this.head]; this.head = (this.head + 1) % MAXP; p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.life = p.max = o.life; p.s0 = o.s0; p.s1 = o.s1 ?? o.s0; p.r = o.r; p.g = o.g; p.b = o.b; p.a = o.a ?? 1; p.t = o.t; p.e = o.e || 0; p.rot = o.rot ?? rand(0, TAU); p.w = o.w || 0; p.drag = o.drag || 0; p.grav = o.grav || 0; p.st = o.st || 0; p.wind = o.wind || 0; p.fin = o.fin ?? .08; p.land = o.land || 0; return p; }
  update(dt) {
    const cam = this.rn.cam, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, L = this.alive; L.length = 0; const W = this.world;
    for (const p of this.p) {
      if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue; const d = Math.exp(-p.drag * dt); p.vx = p.vx * d + this.wind.x * p.wind * dt; p.vz = p.vz * d + this.wind.z * p.wind * dt; p.vy = p.vy * d - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.w * dt;
      if (p.land && W && p.vy < 0) { const h = W.height(p.x, p.z); if (p.y < h + .02) { if (p.land === 2 && settings.gore) W.paint(p.x, p.z, p.s1 * 2 + .06, 'blood', .5); p.life = 0; continue; } }
      p.dd = (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2; L.push(p);
    }
    L.sort((a, b) => b.dd - a.dd); const n = L.length, A = this.aP.array, C = this.aC.array, M = this.aM.array, V = this.aV.array;
    for (let i = 0; i < n; i++) { const p = L[i], t = 1 - p.life / p.max, k = i * 4; A[k] = p.x; A[k + 1] = p.y; A[k + 2] = p.z; A[k + 3] = lerp(p.s0, p.s1, 1 - (1 - t) * (1 - t)); C[k] = p.r; C[k + 1] = p.g; C[k + 2] = p.b; C[k + 3] = p.a * Math.min(1, t / p.fin) * (1 - t * t); M[k] = p.rot; M[k + 1] = p.t; M[k + 2] = p.e; M[k + 3] = p.st; V[i * 3] = p.vx; V[i * 3 + 1] = p.vy; V[i * 3 + 2] = p.vz; }
    this.g.instanceCount = n; for (const a of [this.aP, this.aC, this.aM, this.aV]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    const pm = cam.projectionMatrix.elements; this.mat.uniforms.uProj.value.set(-pm[10] * -1 * -1, 0); /* set below */ const a = pm[10], b = pm[14]; this.mat.uniforms.uProj.value.set(a, b); // viewZ = b/(ndc + a) for a perspective matrix
    const s = this.rn.sun, h = this.rn.hemi; this.uAmb.value.copy(h.color).multiplyScalar(h.intensity * .3 + .02); this.uSunL.value.copy(s.color).multiplyScalar(s.intensity * .16); this.debris(dt);
  }
  // ---------- solid debris: gibs, splinters, clods, casings, with bounce
  debrisInit() {
    const mk = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; this.rn.scene.add(m); return { m, list: [], n }; };
    const lump = (r, d, seed) => { const b = new THREE.IcosahedronGeometry(r, d); b.deleteAttribute('uv'); b.deleteAttribute('normal'); const g = mergeVertices(b, 1e-5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .7 + .5 * Math.abs(Math.sin(x * 40 / r * .1 + seed) * Math.cos(y * 37 / r * .1 + z * 21 / r * .1)); p.setXYZ(i, x * k * 1.35, y * k * .8, z * k); } g.computeVertexNormals(); return g; };
    this.deb = { gib: mk(lump(.075, 2, 3), new THREE.MeshStandardMaterial({ color: 0x4a0a08, roughness: .42, metalness: 0 }), 160), clod: mk(lump(.07, 1, 7), new THREE.MeshStandardMaterial({ color: 0x2e2419, roughness: 1 }), 180), wood: mk(new THREE.BoxGeometry(.03, .025, .28), new THREE.MeshStandardMaterial({ color: 0x5c452c, roughness: .9 }), 120), shell: mk(new THREE.CylinderGeometry(.0062, .0066, .046, 7), new THREE.MeshStandardMaterial({ color: 0xc79a45, roughness: .28, metalness: 1 }), 90), hull: mk(new THREE.CylinderGeometry(.0105, .0105, .06, 8), new THREE.MeshStandardMaterial({ color: 0x8e2a1e, roughness: .6 }), 30), metal: mk(new THREE.BoxGeometry(.09, .012, .06), new THREE.MeshStandardMaterial({ color: 0x4a4542, roughness: .5, metalness: .8 }), 60) }; this.dm = new THREE.Object3D();
  }
  throwDebris(kind, x, y, z, vx, vy, vz, s = 1, life = 14) { const D = this.deb[kind]; if (D.list.length >= D.n) D.list.shift(); D.list.push({ x, y, z, vx, vy, vz, s, life, rx: rand(0, 6), ry: rand(0, 6), rz: rand(0, 6), wx: rand(-14, 14), wy: rand(-14, 14), wz: rand(-14, 14), rest: false, kind, bn: 0 }); }
  debris(dt) {
    const W = this.world, o = this.dm; for (const k in this.deb) { const D = this.deb[k]; let n = 0; for (let i = D.list.length - 1; i >= 0; i--) { const p = D.list[i]; p.life -= dt; if (p.life <= 0) { D.list.splice(i, 1); continue; }
        if (!p.rest) { p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt; const h = (W ? W.height(p.x, p.z) : 0) + .02 * p.s; if (p.y < h) { p.y = h; if (k === 'gib' && W && settings.gore && p.bn < 3) W.paint(p.x, p.z, .22 * p.s, 'blood', .8); if ((k === 'shell' || k === 'hull') && !p.bn && W?.audio) W.audio.shell(p.x, p.y, p.z); p.bn++; if (Math.abs(p.vy) < 1.1 || p.bn > 4) { p.rest = true; if (k !== 'gib') { p.rx = 0; p.rz = k === 'shell' || k === 'hull' ? Math.PI / 2 : 0; } } p.vy *= -.32; p.vx *= .55; p.vz *= .55; p.wx *= .5; p.wy *= .5; p.wz *= .5; } }
        o.position.set(p.x, p.y, p.z); o.rotation.set(p.rx, p.ry, p.rz); o.scale.setScalar(p.s * Math.min(1, p.life)); o.updateMatrix(); D.m.setMatrixAt(n++, o.matrix); } D.m.count = n; D.m.instanceMatrix.needsUpdate = true; }
  }
  // ---------- wall decals
  decalInit() {
    const N = 260, g = new THREE.PlaneGeometry(1, 1); this.dc = 0; const mk = (tex, col, rough) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: tex, color: col, roughness: rough, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), N); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; this.rn.scene.add(m); return { m, i: 0, N }; };
    const paint = f => { const c = document.createElement('canvas'); c.width = c.height = 128; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    this.dec = { hole: mk(paint(g => { const q = g.createRadialGradient(64, 64, 4, 64, 64, 60); q.addColorStop(0, 'rgba(5,4,3,1)'); q.addColorStop(.2, 'rgba(12,9,7,1)'); q.addColorStop(.32, 'rgba(120,100,80,.75)'); q.addColorStop(.6, 'rgba(60,48,38,.35)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }), 0xffffff, .95), blood: mk(paint(g => { g.fillStyle = '#fff'; for (let k = 0; k < 70; k++) { const a = rand(0, TAU), d = R.next() ** 1.5 * 56, r = lerp(15, 1.5, d / 56) * rand(.4, 1); g.globalAlpha = rand(.6, 1); g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r * 1.4, r, a, 0, TAU); g.fill(); } g.globalAlpha = .8; for (let k = 0; k < 9; k++) g.fillRect(rand(30, 98), 64, rand(1, 4), rand(14, 60)); }), 0x4a0705, .22), scorch: mk(paint(g => { const q = g.createRadialGradient(64, 64, 6, 64, 64, 62); q.addColorStop(0, 'rgba(0,0,0,.95)'); q.addColorStop(.6, 'rgba(6,5,4,.55)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }), 0xffffff, 1) }; this.zv = new THREE.Vector3(0, 0, 1); this.nv = new THREE.Vector3();
  }
  decal(kind, x, y, z, nx, ny, nz, s) { if (kind === 'blood' && !settings.gore) return; const D = this.dec[kind], o = this.dm; this.nv.set(nx, ny, nz); o.position.set(x + nx * .008, y + ny * .008, z + nz * .008); o.quaternion.setFromUnitVectors(this.zv, this.nv); if (kind !== 'blood' || Math.abs(ny) > .6) o.rotateZ(rand(0, TAU)); o.scale.set(s, s, 1); o.updateMatrix(); D.m.setMatrixAt(D.i, o.matrix); D.i = (D.i + 1) % D.N; D.m.count = Math.max(D.m.count, D.i); D.m.instanceMatrix.needsUpdate = true; }
  clear() { for (const p of this.p) p.life = 0; for (const k in this.deb) this.deb[k].list.length = 0; for (const k in this.dec) { this.dec[k].m.count = 0; this.dec[k].i = 0; } }

  // ---------- recipes
  smoke(x, y, z, o = {}) { const v = o.v ?? .5; this.add({ x, y, z, vx: rand(-v, v) + (o.vx || 0), vy: (o.vy ?? .6) * rand(.7, 1.3), vz: rand(-v, v) + (o.vz || 0), life: (o.life ?? 3) * rand(.7, 1.3), s0: o.s0 ?? .3, s1: o.s1 ?? 1.8, r: o.c?.[0] ?? .5, g: o.c?.[1] ?? .48, b: o.c?.[2] ?? .45, a: o.a ?? .4, t: P.SMOKE + (R.next() * 4 | 0), w: rand(-.4, .4), drag: o.drag ?? 1, wind: o.wind ?? .6, fin: .12 }); }
  muzzle(x, y, z, dx, dy, dz, k = 1) {
    for (let i = 0; i < 2; i++) this.add({ x: x + dx * .05 * i, y: y + dy * .05 * i, z: z + dz * .05 * i, life: .05 + .02 * i, s0: .1 * k, s1: .24 * k, r: 1, g: .72, b: .36, a: 1, t: P.FLASH + i, e: 16, fin: .001 });
    for (let i = 0; i < 3; i++) this.add({ x, y, z, vx: dx * rand(6, 14), vy: dy * rand(6, 14), vz: dz * rand(6, 14), life: .06, s0: .05 * k, s1: .13 * k, r: 1, g: .6, b: .25, a: 1, t: P.FIRE, e: 10, drag: 6, fin: .001 });
    for (let i = 0; i < 3 * k; i++) this.smoke(x + dx * .1, y + dy * .1, z + dz * .1, { vx: dx * rand(1, 3.4), vy: dy * 2 + .3, vz: dz * rand(1, 3.4), v: .25, life: 1.1, s0: .05, s1: .5 * k, a: .16, drag: 3 });
    for (let i = 0; i < 4 * k; i++) this.add({ x, y, z, vx: dx * 14 + rand(-3, 3), vy: dy * 14 + rand(-3, 3), vz: dz * 14 + rand(-3, 3), life: rand(.08, .2), s0: .006, r: 1, g: .6, b: .2, t: P.STREAK, e: 12, st: 1.2, drag: 4, grav: 6, fin: .001 });
    this.rn.light(x + dx * .3, y + dy * .3, z + dz * .3, 0xffb765, 26 * k, 15, .5);
  }
  tracer(ax, ay, az, bx, by, bz, hot = 1) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz); if (l < 2) return; const s = 260; this.add({ x: ax + dx / l, y: ay + dy / l, z: az + dz / l, vx: dx / l * s, vy: dy / l * s, vz: dz / l * s, life: Math.max(.016, (l - 2) / s), s0: .011, r: 1, g: .78, b: .45, a: .9 * hot, t: P.STREAK, e: 7, st: 1.6, fin: .001 }); }
  impact(kind, x, y, z, nx, ny, nz) {
    const c = kind === 'wood' ? [.42, .32, .2] : kind === 'metal' ? [.5, .5, .5] : kind === 'stone' ? [.6, .57, .52] : [.24, .18, .12];
    for (let i = 0; i < 4; i++) this.smoke(x + nx * .05, y + ny * .05, z + nz * .05, { vx: nx * rand(.6, 2.6), vy: ny * rand(.6, 2.6) + .3, vz: nz * rand(.6, 2.6), v: .5, life: .9, s0: .05, s1: rand(.3, .6), a: .42, c, drag: 3 });
    for (let i = 0; i < 7; i++) this.add({ x, y, z, vx: nx * rand(1, 5) + rand(-1.8, 1.8), vy: ny * rand(1, 5) + rand(.4, 2.8), vz: nz * rand(1, 5) + rand(-1.8, 1.8), life: rand(.3, .8), s0: rand(.012, .035), r: c[0], g: c[1], b: c[2], t: P.DIRT + (i & 1), grav: 10, fin: .01, land: 1 });
    if (kind === 'metal') { for (let i = 0; i < 12; i++) this.add({ x, y, z, vx: nx * rand(2, 8) + rand(-4, 4), vy: ny * rand(2, 8) + rand(-1, 5), vz: nz * rand(2, 8) + rand(-4, 4), life: rand(.12, .4), s0: .007, r: 1, g: .7, b: .3, t: P.STREAK, e: 14, st: 1.2, grav: 12, fin: .001 }); this.rn.light(x + nx * .2, y + ny * .2, z + nz * .2, 0xffa040, 3, 4, .2); }
    if (kind === 'wood') for (let i = 0; i < 2; i++) this.throwDebris('wood', x, y, z, nx * 2 + rand(-1, 1), rand(1, 3), nz * 2 + rand(-1, 1), rand(.2, .5), 6);
    if (ny > .5 && kind === 'dirt') for (let i = 0; i < 3; i++) this.add({ x, y, z, vx: rand(-.4, .4), vy: rand(2.4, 5), vz: rand(-.4, .4), life: rand(.35, .7), s0: .06, s1: .24, r: c[0], g: c[1], b: c[2], a: .8, t: P.DIRT, grav: 9, fin: .01 });
  }
  blood(x, y, z, dx, dy, dz, k = 1) {
    if (!settings.gore) { this.smoke(x, y, z, { life: .5, s0: .06, s1: .4, a: .4, c: [.3, .28, .22] }); return; }
    for (let i = 0; i < 3 * k; i++) this.add({ x, y, z, vx: dx * rand(.4, 2.6) + rand(-.6, .6), vy: dy * 2 + rand(-.2, .9), vz: dz * rand(.4, 2.6) + rand(-.6, .6), life: rand(.35, .8), s0: .07, s1: rand(.3, .62), r: .3, g: .016, b: .012, a: .62, t: P.MIST, w: rand(-1, 1), drag: 2.4, grav: 1.4, fin: .03 });
    for (let i = 0; i < 9 * k; i++) this.add({ x, y, z, vx: dx * rand(1, 7) + rand(-1.7, 1.7), vy: dy * 4 + rand(0, 3.4), vz: dz * rand(1, 7) + rand(-1.7, 1.7), life: rand(.5, 1.3), s0: rand(.012, .034), r: .26, g: .008, b: .006, a: 1, t: P.BLOOD + (i & 1), st: .5, grav: 10, fin: .01, land: 2 });
  }
  gore(x, y, z, dx, dz, k = 1) { if (!settings.gore) return; this.blood(x, y, z, dx * .6, .4, dz * .6, 2.4 * k); for (let i = 0; i < 7 * k; i++) this.throwDebris('gib', x, y, z, dx * rand(1, 4) + rand(-2.4, 2.4), rand(1.5, 6), dz * rand(1, 4) + rand(-2.4, 2.4), rand(.4, 1.3)); }
  explosion(x, y, z, r = 6) {
    const k = r / 6; for (let i = 0; i < 3; i++) this.add({ x, y: y + .4, z, life: .09 + i * .03, s0: 1.2 * k, s1: 3.6 * k, r: 1, g: .75, b: .4, t: P.FLASH + (i & 1), e: 22, fin: .001 });
    for (let i = 0; i < 26; i++) { const a = rand(0, TAU), v = rand(1, 7) * k; this.add({ x, y: y + .3, z, vx: Math.cos(a) * v, vy: rand(1, 8) * k, vz: Math.sin(a) * v, life: rand(.25, .7), s0: .4 * k, s1: rand(1, 2.2) * k, r: 1, g: rand(.3, .55), b: .08, a: .9, t: P.FIRE + (i & 1), e: 7, drag: 3, w: rand(-2, 2), fin: .01 }); }
    for (let i = 0; i < 30; i++) { const a = rand(0, TAU), v = rand(1, 6) * k; this.smoke(x + Math.cos(a) * .4, y + .4, z + Math.sin(a) * .4, { vx: Math.cos(a) * v, vy: rand(1, 5.5) * k, vz: Math.sin(a) * v, v: .3, life: rand(2.6, 6), s0: .7 * k, s1: rand(2.4, 4.8) * k, a: .55, c: i % 3 ? [.16, .14, .12] : [.3, .25, .19], drag: 1.7, wind: .8 }); }
    for (let i = 0; i < 44; i++) { const a = rand(0, TAU), v = rand(1, 8) * k; this.add({ x, y: y + .2, z, vx: Math.cos(a) * v, vy: rand(5, 15) * k, vz: Math.sin(a) * v, life: rand(.8, 2), s0: rand(.05, .22), s1: rand(.2, .5), r: .13, g: .095, b: .06, t: P.DIRT + (i & 1), grav: 11, w: rand(-4, 4), fin: .01, land: 1 }); }
    for (let i = 0; i < 40; i++) this.add({ x, y: y + .3, z, vx: rand(-14, 14) * k, vy: rand(2, 16) * k, vz: rand(-14, 14) * k, life: rand(.4, 1.5), s0: .016, r: 1, g: .55, b: .16, t: P.STREAK, e: 10, st: .8, drag: 1, grav: 9, fin: .001 });
    for (let i = 0; i < 16; i++) this.throwDebris('clod', x, y + .3, z, rand(-6, 6) * k, rand(4, 11) * k, rand(-6, 6) * k, rand(.6, 2.4), 10); this.add({ x, y: y + .3, z, life: .3, s0: .6, s1: 7 * k, r: .7, g: .66, b: .6, a: .28, t: P.RING, e: .6, fin: .01 });
    this.flash = { x, y: y + 1.2, z, t: .38, m: .38, c: 0xffa04a, p: 420 * k, r: 34 * k }; (this.flashes ||= []).push(this.flash);
  }
  fire(x, y, z, r, dt) { if (R.next() < dt * 26) this.add({ x: x + rand(-r, r), y: y + .1, z: z + rand(-r, r), vx: rand(-.3, .3), vy: rand(1, 2.6), vz: rand(-.3, .3), life: rand(.35, .85), s0: rand(.2, .42), s1: .1, r: 1, g: rand(.32, .5), b: .07, a: .8, t: P.FIRE + (R.next() * 2 | 0), e: 4.5, rot: rand(-.3, .3), fin: .15, wind: .5 }); if (R.next() < dt * 6) this.smoke(x + rand(-r, r), y + 1, z + rand(-r, r), { vy: 1.8, life: 3, s0: .4, s1: 2, a: .3, c: [.08, .07, .065] }); if (R.next() < dt * 8) this.add({ x: x + rand(-r, r), y: y + .5, z: z + rand(-r, r), vx: rand(-.5, .5), vy: rand(1.5, 3.5), vz: rand(-.5, .5), life: rand(1, 2.4), s0: .011, r: 1, g: .45, b: .1, t: P.DOT, e: 9, wind: 1.5, drag: .3 }); }
  tickFlashes(dt) { if (!this.flashes) return; this.flashes = this.flashes.filter(f => { f.t -= dt; if (f.t <= 0) return false; const k = f.t / f.m; this.rn.light(f.x, f.y, f.z, f.c, f.p * k * k, f.r, .35); return true; }); }
}
