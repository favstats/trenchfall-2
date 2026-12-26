import * as THREE from 'three';
import { clamp, rand, R } from '../core/util.js';

// Bodies: every soldier and zombie is one row in a bone texture. Poses are model-space rotations away from the bind
// pose, so any clip fits any body, a ragdoll can write the same row, and a severed arm is the same mesh with a mask.
export const NB = 22, SLOTS = 320;
export const B = { pelvis: 0, spine1: 1, spine2: 2, chest: 3, neck: 4, head: 5, clavL: 6, armL: 7, foreL: 8, handL: 9, clavR: 10, armR: 11, foreR: 12, handR: 13, thighL: 14, calfL: 15, footL: 16, toeL: 17, thighR: 18, calfR: 19, footR: 20, toeR: 21 };
const PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20];
const TIP = [1, 2, 3, 4, 5, -1, 7, 8, 9, -2, 11, 12, 13, -3, 15, 16, 17, -1, 19, 20, 21, -1];
const NAMES = 'pelvis spine_01 spine_02 spine_03 neck_01 head clavicle_l upperarm_l lowerarm_l hand_l clavicle_r upperarm_r lowerarm_r hand_r thigh_l calf_l foot_l ball_l thigh_r calf_r foot_r ball_r'.split(' ');
export const LIMB = { torso: 0, head: 1, armL: 2, foreL: 3, armR: 4, foreR: 5, legL: 6, calfL: 7, legR: 8, calfR: 9 };
const LIMB_OF = [0, 0, 0, 0, 0, 1, 0, 2, 3, 3, 0, 4, 5, 5, 6, 7, 7, 7, 8, 9, 9, 9];
export const LIMB_BONE = [3, 5, 7, 8, 11, 12, 14, 15, 18, 19]; const LIMB_PARENT = [0, 4, 6, 7, 10, 11, 0, 14, 0, 18];
const CHILD_LIMB = { 2: 3, 4: 5, 6: 7, 8: 9 };
export const limbMask = l => (1 << l) | (CHILD_LIMB[l] ? 1 << CHILD_LIMB[l] : 0);

export class Anims {
  constructor(buf) {
    const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))); this.dirs = h.dirs; this.clips = {};
    for (const c of h.clips) { const o = 4 + n + c.off; this.clips[c.name] = { name: c.name, F: c.frames, loop: c.loop, set: c.dirs, len: (c.loop ? c.frames : c.frames - 1) / 30, P: new Float32Array(buf, o, c.frames * 3), Q: new Int16Array(buf, o + c.frames * 12, c.frames * NB * 4) }; }
    this.crawl();
  }
  // no free crawl clip exists, so the legless get a hand-built one: prone, chest up, arms hauling in turn
  crawl() {
    const F = 40, Q = new Int16Array(F * NB * 4), P = new Float32Array(F * 3), q = new THREE.Quaternion(), e = new THREE.Euler(), a = new THREE.Quaternion(); const D = THREE.MathUtils.degToRad;
    for (let f = 0; f < F; f++) { const t = f / F * Math.PI * 2, s = Math.sin(t), c = Math.cos(t); P[f * 3] = s * .06; P[f * 3 + 1] = .17 + Math.abs(s) * .03; P[f * 3 + 2] = 0;
      const set = (b, x, y, z, base) => { q.setFromEuler(e.set(D(x), D(y), D(z), 'YXZ')); if (base) q.multiply(base); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const i = (f * NB + b) * 4; Q[i] = q.x * 32767; Q[i + 1] = q.y * 32767; Q[i + 2] = q.z * 32767; Q[i + 3] = q.w * 32767; return q.clone(); };
      set(0, 86, s * 9, 0); set(1, 80, s * 6, 0); set(2, 70, -s * 5, 0); const ch = set(3, 62, -s * 10, 0); set(4, 38, -s * 6, s * 6); set(5, 14, -s * 5, s * 9); set(6, 62, -s * 10, 0); set(10, 62, -s * 10, 0);
      const arm = (l, k) => { const sg = l ? 1 : -1, reach = k * .5 + .5; set(l ? 7 : 11, 0, sg * (-38 - reach * 38), sg * (-22 - (1 - reach) * 22)); set(l ? 8 : 12, 0, sg * (-88 + reach * 4 - (1 - reach) * 20), sg * (-24 + reach * 18)); set(l ? 9 : 13, 0, sg * -92, sg * (-6 + reach * 26)); }; arm(true, c); arm(false, -c);
      for (const [b, k] of [[14, s], [18, -s]]) { const sg = b === 14 ? 1 : -1; set(b, 84 - Math.max(0, k) * 8, sg * 6, sg * 8 + Math.max(0, k) * 14 * sg); set(b + 1, 92 + Math.max(0, k) * 14, 0, sg * 5); set(b + 2, 150, 0, 0); set(b + 3, 150, 0, 0); } }
    this.clips.Crawl_Loop = { name: 'Crawl_Loop', F, loop: true, set: 0, len: F / 30, P, Q };
  }
}

const SKIN_PARS = /* glsl */`
#define NB ${NB}
attribute vec4 iA; attribute vec4 iW1; attribute vec4 iW2; attribute float aLimb; attribute vec4 skinIndex; attribute vec4 skinWeight;
uniform highp sampler2D uBones; uniform vec3 uJ[10]; varying float vSev; varying vec3 vBind; varying vec4 vA; varying vec4 vW1; varying vec4 vW2; varying float vLimb;
const int LP[10]=int[10](${LIMB_PARENT.join(',')});
mat4 boneM(int b){ int y=int(iA.x+.5); vec4 a=texelFetch(uBones,ivec2(b*3,y),0),c=texelFetch(uBones,ivec2(b*3+1,y),0),d=texelFetch(uBones,ivec2(b*3+2,y),0); return mat4(a.x,c.x,d.x,0.,a.y,c.y,d.y,0.,a.z,c.z,d.z,0.,a.w,c.w,d.w,1.); }
mat4 bodyM(inout vec3 p){ int l=int(aLimb+.5); int m=int(iA.y+.5); vSev=0.; vBind=p; vA=iA; vW1=iW1; vW2=iW2; vLimb=aLimb; bool only=m>=1024; int keep=m-1024; bool sev=only?(((keep>>l)&1)==0):(((m>>l)&1)==1);
  if(sev){ vSev=1.; int j=l; if(only){ for(int i=1;i<10;i++) if(((keep>>i)&1)==1){ j=i; break; } p=uJ[j]; int bb=j; return boneM(${'BONE_OF_LIMB'}); }
    if((l==3||l==5||l==7||l==9)&&(((m>>(l-1))&1)==1)) j=l-1; p=uJ[j]; return boneM(LP[j]); }
  return boneM(int(skinIndex.x))*skinWeight.x+boneM(int(skinIndex.y))*skinWeight.y+boneM(int(skinIndex.z))*skinWeight.z+boneM(int(skinIndex.w))*skinWeight.w; }`.replace('BONE_OF_LIMB', `int[10](${LIMB_BONE.join(',')})[bb]`);
const FRAG_PARS = /* glsl */`varying float vSev; varying vec3 vBind; varying vec4 vA; varying vec4 vW1; varying vec4 vW2; varying float vLimb; uniform float uT; uniform float uWet;
float bh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float bn(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+vec3(1,1,1)),f.x),f.y),f.z); } float gWound; float gBurn;`;

export class Bodies {
  constructor(rn, anims) {
    this.rn = rn; this.anims = anims; this.types = {}; this.data = new Float32Array(NB * 3 * 4 * SLOTS); this.tex = new THREE.DataTexture(this.data, NB * 3, SLOTS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.Q = new Float32Array(SLOTS * NB * 4); this.J = new Float32Array(SLOTS * NB * 3); this.snap = new Float32Array(SLOTS * NB * 4); this.free = []; for (let i = SLOTS - 1; i >= 0; i--) this.free.push(i); this.live = new Set(); this.uT = { value: 0 }; this.uWet = { value: 0 }; this.frame = 0;
  }
  // gltf: LOD meshes named *_lod0.. sharing one skeleton
  addType(name, gltf, opt = {}) {
    const meshes = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); }); meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count);
    const T = { name, lods: [], J: new Float32Array(NB * 3), align: [], opt }; const sk = meshes[0].skeleton; const nm = sk.bones.map(b => b.name.toLowerCase()); const map = nm.map((n, i) => { let b = sk.bones[i]; while (b) { const k = NAMES.indexOf(b.name.toLowerCase()); if (k >= 0) return k; b = b.parent; } return 0; });
    const inv = new THREE.Matrix4(), v = new THREE.Vector3(); let mid = {}; nm.forEach((n, i) => { inv.copy(sk.boneInverses[i]).invert(); v.setFromMatrixPosition(inv); const k = NAMES.indexOf(n); if (k >= 0) v.toArray(T.J, k * 3); if (n.startsWith('middle_01')) mid[n.at(-1)] = v.clone(); });
    const J = i => new THREE.Vector3().fromArray(T.J, i * 3); T.height = T.J[5 * 3 + 1] + .2; T.hip = T.J[1];
    for (const dirs of this.anims.dirs) { const A = new Float32Array(NB * 4); for (let b = 0; b < NB; b++) { const q = new THREE.Quaternion(); const t = TIP[b]; if (b >= 6 && t !== -1) { const tip = t === -2 ? mid.l : t === -3 ? mid.r : J(t); if (tip) q.setFromUnitVectors(tip.clone().sub(J(b)).normalize(), new THREE.Vector3(...dirs[b]).normalize()); } q.toArray(A, b * 4); } T.align.push(A); }
    const uJ = { value: LIMB_BONE.map(b => J(b)) }; uJ.value[1] = J(5).lerp(J(4), .45); const src = meshes[0].material;
    for (const m of meshes.slice(0, 3)) {
      const s = m.geometry, g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index); const n = s.attributes.position.count, si = s.attributes.skinIndex, sw = s.attributes.skinWeight; const I = new Uint8Array(n * 4), WT = new Float32Array(n * 4), L = new Float32Array(n);
      for (let i = 0; i < n; i++) { const acc = {}; for (let c = 0; c < 4; c++) { const w = sw.getComponent(i, c); if (w > 0) { const k = map[si.getComponent(i, c)]; acc[k] = (acc[k] || 0) + w; } } const e = Object.entries(acc).sort((a, b) => b[1] - a[1]); let sum = 0; e.forEach(x => sum += x[1]); e.slice(0, 4).forEach(([k, w], c) => { I[i * 4 + c] = +k; WT[i * 4 + c] = w / (sum || 1); }); L[i] = LIMB_OF[e.length ? +e[0][0] : 0]; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(WT, 4)); g.setAttribute('aLimb', new THREE.BufferAttribute(L, 1)); const ia = {}; for (const k of ['iA', 'iW1', 'iW2']) { ia[k] = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4); ia[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, ia[k]); } g.instanceCount = 0;
      const mat = T.mat || (T.mat = this.material(src, uJ, opt)); const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; this.rn.scene.add(mesh); T.lods.push({ g, ia, mesh, n: 0 });
    }
    // shadows come from the lower-detail bodies: nobody can tell, and it saves a third of the frame
    T.dep = this.depthMaterial(uJ); T.sh = [1, 2].map(i => { const s = T.lods[Math.min(i, T.lods.length - 1)].g, g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'skinIndex', 'skinWeight', 'aLimb']) g.setAttribute(k, s.attributes[k]); g.setIndex(s.index); const ia = {}; for (const k of ['iA', 'iW1', 'iW2']) { ia[k] = new THREE.InstancedBufferAttribute(new Float32Array(k === 'iA' ? SLOTS * 4 : 4), 4, false, k === 'iA' ? 1 : SLOTS); g.setAttribute(k, ia[k]); } ia.iA.setUsage(THREE.DynamicDrawUsage); g.instanceCount = 0; const m = new THREE.Mesh(g, this.noDraw ||= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.frustumCulled = false; m.castShadow = true; m.customDepthMaterial = T.dep; m.onBeforeRender = () => {}; this.rn.scene.add(m); return { g, ia: { iA: ia.iA }, mesh: m, n: 0 }; });
    return this.types[name] = T;
  }
  patch(mat, uJ, frag) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uBones: { value: this.tex }, uJ, uT: this.uT, uWet: this.uWet }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_PARS)
        .replace('#include <beginnormal_vertex>', 'vec3 bp=position; mat4 bm=bodyM(bp); vec3 objectNormal=mat3(bm)*normal;').replace('#include <begin_vertex>', (frag ? '' : 'vec3 bp=position; mat4 bm=bodyM(bp);') + 'vec3 transformed=(bm*vec4(bp,1.)).xyz;');
      if (sh.vertexShader.includes('#include <skinbase_vertex>')) sh.vertexShader = sh.vertexShader.replace('#include <skinbase_vertex>', '');
      if (frag) frag(sh);
    }; mat.customProgramCacheKey = () => 'body' + (frag ? 'c' : 'd'); return mat;
  }
  depthMaterial(uJ) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); return this.patch(m, uJ); }
  material(src, uJ) {
    const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, metalness: src.metalnessMap ? 1 : 0, roughness: 1 }); for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 4;
    return this.patch(m, uJ, sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if(vSev>.97) discard; float bnv=bn(vBind*38.); diffuseColor.rgb*=.78+.44*vA.w; gWound=smoothstep(.02,.3,vSev+bnv*.12-.06)*step(.001,vSev);
          for(int i=0;i<2;i++){ vec4 w=i==0?vW1:vW2; if(w.w>0.){ float d=distance(vBind,w.xyz)+(bnv-.5)*w.w*.8; gWound=max(gWound,smoothstep(w.w,w.w*.45,d)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.006,.004),smoothstep(w.w*2.6,w.w*.7,d)*.72); } }
          vec3 meat=mix(vec3(.2,.008,.006),vec3(.42,.035,.022),bn(vBind*90.)); meat=mix(meat,vec3(.52,.42,.28),step(.7,vSev)*step(.45,bnv)*.8); diffuseColor.rgb=mix(diffuseColor.rgb,meat,gWound);
          gBurn=vA.z; if(gBurn>0.){ float k=smoothstep(1.-gBurn,1.25-gBurn,bnv*.6+.4*bn(vBind*9.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.012,.01,.009),k); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,max(gWound,uWet*.55));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(gBurn>0.){ float e=smoothstep(.62,.78,bn(vBind*16.+vec3(0.,-uT*1.4,0.)))*gBurn*(1.-gBurn)*4.; totalEmissiveRadiance+=vec3(3.2,.75,.09)*e; }');
    });
  }
  spawn(type, o = {}) {
    if (!this.free.length) return null; const T = this.types[type]; const a = new Actor(this, T, this.free.pop(), o); this.live.add(a); return a;
  }
  update(dt) {
    this.frame++; this.uT.value += dt; const cam = this.rn.cam, c = cam.position, f = cam.getWorldDirection(this._d ||= new THREE.Vector3()); for (const k in this.types) { for (const l of this.types[k].lods) l.n = 0; for (const l of this.types[k].sh) l.n = 0; }
    for (const a of this.live) {
      const dx = a.x - c.x, dz = a.z - c.z, d = Math.hypot(dx, dz); a.camD = d; const fr = (dx * f.x + dz * f.z); const vis = fr > -7 && (d < 12 || fr / d > .25 || d < 40 && fr / d > -.1); a.vis = vis;
      if (a.rag) a.rag.step(dt); else { const skip = d > 60 ? 3 : d > 32 ? 2 : 1; a.acc += dt; if ((this.frame + a.slot) % skip === 0) { a.pose(a.acc); a.acc = 0; } }
      if (!vis || a.hidden) continue; const ls = a.T.lods, i = a.fp ? 0 : Math.min(ls.length - 1, d < 8.5 ? 0 : d < 24 ? 1 : 2), L = ls[i], k = L.n++ * 4, A = L.ia.iA.array; A[k] = a.slot; A[k + 1] = a.mask; A[k + 2] = a.burn; A[k + 3] = a.tint; const w = a.wounds; L.ia.iW1.array.set(w[0], k); L.ia.iW2.array.set(w[1], k); if (d < 46) { const S = a.T.sh[d < 9 ? 0 : 1], q = S.n++ * 4; S.ia.iA.array.set([a.slot, a.mask, 0, 0], q); }
    }
    for (const k in this.types) for (const l of [...this.types[k].lods, ...this.types[k].sh]) { l.g.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) for (const q in l.ia) { l.ia[q].clearUpdateRanges(); l.ia[q].addUpdateRange(0, l.n * 4); l.ia[q].needsUpdate = true; } } this.tex.needsUpdate = true;
  }
  clear() { for (const a of [...this.live]) a.free(); }
}

const tq = new Float32Array(4); const nl = (o, oi, a, ai, b, bi, t, sa = 1, sb = 1) => { let ax = a[ai] * sa, ay = a[ai + 1] * sa, az = a[ai + 2] * sa, aw = a[ai + 3] * sa, bx = b[bi] * sb, by = b[bi + 1] * sb, bz = b[bi + 2] * sb, bw = b[bi + 3] * sb; if (ax * bx + ay * by + az * bz + aw * bw < 0) t = -t, ax = ax, bw = bw; const s = 1 - Math.abs(t); ax = ax * s + bx * t; ay = ay * s + by * t; az = az * s + bz * t; aw = aw * s + bw * t; const l = 1 / Math.sqrt(ax * ax + ay * ay + az * az + aw * aw || 1); o[oi] = ax * l; o[oi + 1] = ay * l; o[oi + 2] = az * l; o[oi + 3] = aw * l; };
const qm = (o, oi, ax, ay, az, aw, bx, by, bz, bw) => { o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz; };
const K = 1 / 32767;
export class Actor {
  constructor(sys, T, slot, o) {
    this.sys = sys; this.T = T; this.slot = slot; this.x = o.x || 0; this.y = o.y || 0; this.z = o.z || 0; this.yaw = o.yaw || 0; this.scale = o.scale || 1; this.mask = 0; this.burn = 0; this.tint = o.tint ?? rand(.2, .85); this.wounds = [[0, 0, 0, 0], [0, 0, 0, 0]]; this.wi = 0; this.t = rand(0, 9); this.rate = 1; this.blend = 1; this.bt = .2; this.clip = null; this.up = null; this.ut = 0; this.uw = 0; this.ur = 1; this.acc = 0; this.head = [0, 0]; this.fl = [0, 0, 0, 0]; this.lean = 0; this.aim = 0; this.aimW = 0; this.rag = null; this.pitch = 0; this.play(o.clip || 'Idle_Loop', 0); this.pose(0);
  }
  play(name, fade = .22, rate = 1, restart = false) { const c = this.sys.anims.clips[name]; if (!c) throw Error('no clip ' + name); this.rate = rate; if (this.clip === c && !restart) return; if (this.clip && fade > 0) { this.sys.snap.set(this.sys.Q.subarray(this.slot * NB * 4, (this.slot + 1) * NB * 4), this.slot * NB * 4); this.snapY = this.rootY; this.blend = 0; this.bt = fade; } else this.blend = 1; this.clip = c; this.t = c.loop && !restart ? rand(0, c.len) : 0; }
  upper(name, rate = 1, from = 0) { this.up = this.sys.anims.clips[name]; this.ut = from; this.ur = rate; }
  get done() { return !this.clip.loop && this.t >= this.clip.len; }
  flinch(dx, dz, k) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.fl[2] += (dx * s + dz * c) * k * 9; this.fl[3] += -(dx * c - dz * s) * k * 9; }
  wound(limbPos, r) { const w = this.wounds[this.wi++ & 1]; w[0] = limbPos[0]; w[1] = limbPos[1]; w[2] = limbPos[2]; w[3] = r; }
  pose(dt) {
    const { sys, T, slot } = this, Q = sys.Q, o = slot * NB * 4, c = this.clip; this.t += dt * this.rate; let t = this.t; if (c.loop) { t %= c.len; if (t < 0) t += c.len; } else t = clamp(t, 0, c.len); let f = t * 30, i0 = Math.floor(f), u = f - i0; i0 = Math.min(i0, c.F - 1); const i1 = c.loop ? (i0 + 1) % c.F : Math.min(i0 + 1, c.F - 1);
    for (let b = 0; b < NB; b++) nl(Q, o + b * 4, c.Q, (i0 * NB + b) * 4, c.Q, (i1 * NB + b) * 4, u, K, K); let ry = c.P[i0 * 3 + 1] * (1 - u) + c.P[i1 * 3 + 1] * u; let rx = c.P[i0 * 3], rz = this.rootZ ? c.P[i0 * 3 + 2] : 0;
    if (this.up) { this.ut += dt * this.ur; const U = this.up, tm = U.loop ? this.ut % U.len : this.ut; if (!U.loop && tm >= U.len) this.up = null; const w0 = U.loop ? 1 : Math.min(1, tm / .12, (U.len - tm) / .2); this.uw = clamp(w0, 0, 1); if (this.uw > 0) { const a = Math.min(U.F - 1, Math.floor(tm * 30)), a1 = Math.min(U.F - 1, a + 1), fu = tm * 30 - a; for (let b = 1; b < 14; b++) { nl(tq, 0, U.Q, (a * NB + b) * 4, U.Q, (a1 * NB + b) * 4, fu, K, K); nl(Q, o + b * 4, Q, o + b * 4, tq, 0, this.uw * (b === 1 ? .4 : b === 2 ? .7 : 1)); } } }
    if (T.align) { const A = T.align[c.set], AU = this.up ? T.align[this.up.set] : A; for (let b = 6; b < NB; b++) { const k = o + b * 4, S = b < 14 ? AU : A; qm(Q, k, Q[k], Q[k + 1], Q[k + 2], Q[k + 3], S[b * 4], S[b * 4 + 1], S[b * 4 + 2], S[b * 4 + 3]); } }
    if (this.blend < 1) { this.blend = Math.min(1, this.blend + dt / this.bt); const s = this.blend * this.blend * (3 - 2 * this.blend); if (s < 1) { for (let b = 0; b < NB; b++) nl(Q, o + b * 4, sys.snap, o + b * 4, Q, o + b * 4, s); if (this.snapY !== undefined) ry = this.snapY * (1 - s) + ry * s; } } this.rootY = ry;
    // additive layers: flinch spring, torso lean and aim pitch, head tracking
    const F = this.fl; if (dt > 0) { F[2] += (-130 * F[0] - 13 * F[2]) * Math.min(dt, .03); F[3] += (-130 * F[1] - 13 * F[3]) * Math.min(dt, .03); F[0] = clamp(F[0] + F[2] * Math.min(dt, .03), -.9, .9); F[1] = clamp(F[1] + F[3] * Math.min(dt, .03), -.9, .9); }
    const add = (from, to, ax, ay, az) => { const h = .5, sx = Math.sin(ax * h), cx = Math.cos(ax * h), sy = Math.sin(ay * h), cy = Math.cos(ay * h), sz = Math.sin(az * h), cz = Math.cos(az * h); const x = sx * cy * cz + cx * sy * sz, y = cx * sy * cz - sx * cy * sz, z = cx * cy * sz + sx * sy * cz, w = cx * cy * cz - sx * sy * sz; for (let b = from; b < to; b++) { const k = o + b * 4; qm(Q, k, x, y, z, w, Q[k], Q[k + 1], Q[k + 2], Q[k + 3]); } };
    const px = this.lean + F[0] + this.pitch, pz = F[1]; if (Math.abs(px) + Math.abs(pz) > .004) { add(1, 14, px * .3, 0, pz * .3); add(2, 14, px * .35, 0, pz * .35); add(3, 14, px * .35, 0, pz * .35); } if (this.head[0] || this.head[1]) { add(4, 6, this.head[0] * .4, this.head[1] * .4, 0); add(5, 6, this.head[0] * .6, this.head[1] * .6, 0); }
    this.ik?.(this); this.fk(rx * T.hip, ry * T.hip, rz * T.hip); }
  fk(rx, ry, rz) {
    const { sys, T, slot } = this, Q = sys.Q, P = sys.J, o = slot * NB * 4, p = slot * NB * 3, J = T.J, s = this.scale, cy = Math.cos(this.yaw / 2), sy = Math.sin(this.yaw / 2), D = sys.data, dO = slot * NB * 12; const cw = Math.cos(this.yaw), sw = Math.sin(this.yaw);
    for (let b = 0; b < NB; b++) {
      const k = o + b * 4, qx = Q[k], qy = Q[k + 1], qz = Q[k + 2], qw = Q[k + 3]; const x = cy * qx + sy * qz, y = cy * qy + sy * qw, z = cy * qz - sy * qx, w = cy * qw - sy * qy; const xx = x * x * 2, yy = y * y * 2, zz = z * z * 2, xy = x * y * 2, xz = x * z * 2, yz = y * z * 2, wx = w * x * 2, wy = w * y * 2, wz = w * z * 2;
      const m0 = (1 - yy - zz) * s, m1 = (xy - wz) * s, m2 = (xz + wy) * s, m4 = (xy + wz) * s, m5 = (1 - xx - zz) * s, m6 = (yz - wx) * s, m8 = (xz - wy) * s, m9 = (yz + wx) * s, m10 = (1 - xx - yy) * s; const j = b * 3, r = dO + b * 12; let X, Y, Z; const pr = PARENT[b];
      if (pr < 0) { X = this.x + (rx * cw + rz * sw) * s; Y = this.y + ry * s; Z = this.z + (-rx * sw + rz * cw) * s; } else { const h = dO + pr * 12, a = J[j], bb = J[j + 1], c = J[j + 2]; X = D[h] * a + D[h + 1] * bb + D[h + 2] * c + D[h + 3]; Y = D[h + 4] * a + D[h + 5] * bb + D[h + 6] * c + D[h + 7]; Z = D[h + 8] * a + D[h + 9] * bb + D[h + 10] * c + D[h + 11]; }
      P[p + j] = X; P[p + j + 1] = Y; P[p + j + 2] = Z; const a = J[j], bb = J[j + 1], c = J[j + 2]; D[r] = m0; D[r + 1] = m1; D[r + 2] = m2; D[r + 3] = X - (m0 * a + m1 * bb + m2 * c); D[r + 4] = m4; D[r + 5] = m5; D[r + 6] = m6; D[r + 7] = Y - (m4 * a + m5 * bb + m6 * c); D[r + 8] = m8; D[r + 9] = m9; D[r + 10] = m10; D[r + 11] = Z - (m8 * a + m9 * bb + m10 * c);
    }
  }
  joint(b, out = []) { const k = (this.slot * NB + b) * 3, P = this.sys.J; out[0] = P[k]; out[1] = P[k + 1]; out[2] = P[k + 2]; return out; }
  matrix(b, m) { const D = this.sys.data, r = (this.slot * NB + b) * 12; return m.set(D[r], D[r + 1], D[r + 2], D[r + 3], D[r + 4], D[r + 5], D[r + 6], D[r + 7], D[r + 8], D[r + 9], D[r + 10], D[r + 11], 0, 0, 0, 1); }
  toBind(b, x, y, z) { const D = this.sys.data, r = (this.slot * NB + b) * 12, s = 1 / (this.scale * this.scale); x -= D[r + 3]; y -= D[r + 7]; z -= D[r + 11]; return [(D[r] * x + D[r + 4] * y + D[r + 8] * z) * s, (D[r + 1] * x + D[r + 5] * y + D[r + 9] * z) * s, (D[r + 2] * x + D[r + 6] * y + D[r + 10] * z) * s]; }
  // ray against head sphere and limb capsules; returns {t, limb, bone} for the first thing struck
  ray(ox, oy, oz, dx, dy, dz, maxD, fat = 0) {
    const cx = this.x - ox, cz = this.z - oz, cy = this.y + this.scale - oy, tc = cx * dx + cy * dy + cz * dz, S = this.scale; if (tc < -1.6 * S || tc > maxD + 2 * S) return null; const m2 = cx * cx + cy * cy + cz * cz - tc * tc; if (m2 > 2.4 * S * S) return null;
    let best = null; const P = this.sys.J, o = this.slot * NB * 3, M = this.mask, wd = this.T.opt.wide || 1; const test = (a, b, r, limb, bone, ext = 0) => {
      if (M & (1 << limb)) return; r = (r + fat) * S; let ax = P[o + a * 3], ay = P[o + a * 3 + 1], az = P[o + a * 3 + 2], bx = P[o + b * 3], by = P[o + b * 3 + 1], bz = P[o + b * 3 + 2]; if (ext) { const ex = bx - ax, ey = by - ay, ez = bz - az, l = Math.hypot(ex, ey, ez) || 1; bx += ex / l * ext * S; by += ey / l * ext * S; bz += ez / l * ext * S; }
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = ox - ax, wy = oy - ay, wz = oz - az; const A = 1, BB = dx * ux + dy * uy + dz * uz, C = ux * ux + uy * uy + uz * uz, Dd = dx * wx + dy * wy + dz * wz, E = ux * wx + uy * wy + uz * wz, den = A * C - BB * BB; let s = den > 1e-7 ? clamp((A * E - BB * Dd) / den, 0, 1) : 0; const t = Math.max(0, BB * s - Dd); s = clamp((t * BB + E) / (C || 1), 0, 1);
      const qx = wx + dx * t - ux * s, qy = wy + dy * t - uy * s, qz = wz + dz * t - uz * s, d2 = qx * qx + qy * qy + qz * qz; if (d2 < r * r) { const tt = t - Math.sqrt(r * r - d2); if (tt < maxD && (!best || tt < best.t)) best = { t: Math.max(0, tt), limb, bone }; } };
    test(4, 5, .105, 1, 5, .13); test(0, 4, .175 * wd, 0, 3); test(0, 2, .165 * wd, 0, 0); test(7, 8, .06, 2, 7); test(8, 9, .052, 3, 8, .14); test(11, 12, .06, 4, 11); test(12, 13, .052, 5, 12, .14); test(14, 15, .09, 6, 14); test(15, 16, .068, 7, 15, .06); test(18, 19, .09, 8, 18); test(19, 20, .068, 9, 19, .06); return best;
  }
  ragdoll(vx, vy, vz, world, hit) { if (!this.rag) this.rag = new Ragdoll(this, vx, vy, vz, world, hit); return this.rag; }
  // the severed piece becomes its own actor: same mesh, everything but that limb hidden
  sever(limb, vx, vy, vz, world) {
    if (this.mask & (1 << limb)) return null; const keep = limbMask(limb) & ~this.mask; this.mask |= limbMask(limb); const p = this.sys.spawn(this.T.name, { x: this.x, y: this.y, z: this.z, yaw: this.yaw, scale: this.scale, tint: this.tint }); if (!p) return null; p.mask = 1024 + keep; p.burn = this.burn; p.wounds = this.wounds; p.rag = new Piece(p, this, limb, vx, vy, vz, world); return p; }
  free() { if (this.dead_) return; this.dead_ = true; this.sys.live.delete(this); this.sys.free.push(this.slot); }
}

// a rigid flying limb
class Piece {
  constructor(a, from, limb, vx, vy, vz, W) { this.a = a; this.W = W; this.b = LIMB_BONE[limb]; const D = a.sys.data, n = NB * 12; D.copyWithin(a.slot * n, from.slot * n, (from.slot + 1) * n); this.m = from.matrix(this.b, new THREE.Matrix4()); const j = from.joint(this.b); this.p = new THREE.Vector3(...j); this.off = new THREE.Vector3(...from.T.J.subarray(this.b * 3, this.b * 3 + 3)); this.q = new THREE.Quaternion().setFromRotationMatrix(this.m.clone().scale(new THREE.Vector3(1 / a.scale, 1 / a.scale, 1 / a.scale))); this.v = new THREE.Vector3(vx, vy, vz); this.w = new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)); this.rest = 0; this.bn = 0; this.limb = limb; this.life = 24; this.dq = new THREE.Quaternion(); this.s = new THREE.Vector3().setScalar(a.scale); this.write(); }
  write() { const m = this.m.compose(this.p, this.q, this.s), o = this.off, e = m.elements; const tx = e[12] - (e[0] * o.x + e[4] * o.y + e[8] * o.z), ty = e[13] - (e[1] * o.x + e[5] * o.y + e[9] * o.z), tz = e[14] - (e[2] * o.x + e[6] * o.y + e[10] * o.z), D = this.a.sys.data, b0 = this.a.slot * NB * 12; for (let b = 0; b < NB; b++) { const r = b0 + b * 12; D[r] = e[0]; D[r + 1] = e[4]; D[r + 2] = e[8]; D[r + 3] = tx; D[r + 4] = e[1]; D[r + 5] = e[5]; D[r + 6] = e[9]; D[r + 7] = ty; D[r + 8] = e[2]; D[r + 9] = e[6]; D[r + 10] = e[10]; D[r + 11] = tz; } this.a.x = this.p.x; this.a.y = this.p.y; this.a.z = this.p.z; }
  step(dt) { this.life -= dt; if (this.life < 0) { this.a.free(); return; } if (this.rest > .4) return; const { p, v, w } = this; v.y -= 11 * dt; p.addScaledVector(v, dt); const wl = w.length(); if (wl > .01) { this.dq.setFromAxisAngle(this._x ||= new THREE.Vector3(), 0); this._x.copy(w).multiplyScalar(1 / wl); this.dq.setFromAxisAngle(this._x, wl * dt); this.q.premultiply(this.dq); } const h = this.W.height(p.x, p.z) + .07 * this.a.scale; if (p.y < h) { p.y = h; if (this.bn++ < 4) { this.W.paint(p.x, p.z, .3, 'blood', .7); if (v.y < -2) this.W.audio?.thud(p.x, p.y, p.z, .5); } v.y *= -.28; v.x *= .55; v.z *= .55; w.multiplyScalar(.45); if (v.length() < .7) this.rest += dt + .12; } this.write(); }
}

// 16-point verlet ragdoll that writes ordinary bone rotations back into the actor's row
const PT = [B.pelvis, B.chest, B.neck, -5, B.armL, B.foreL, B.handL, B.armR, B.foreR, B.handR, B.thighL, B.calfL, B.footL, B.thighR, B.calfR, B.footR], PR = [.13, .14, .08, .1, .07, .05, .05, .07, .05, .05, .1, .07, .06, .1, .07, .06];
const LINKS = [[0, 1], [1, 2], [2, 3], [0, 2], [1, 4], [1, 7], [2, 4], [2, 7], [4, 7], [0, 4], [0, 7], [0, 10], [0, 13], [10, 13], [1, 10], [1, 13], [4, 13], [7, 10], [4, 5], [5, 6], [7, 8], [8, 9], [10, 11], [11, 12], [13, 14], [14, 15]], MINS = [[1, 3, .8], [4, 6, .35], [7, 9, .35], [10, 12, .45], [13, 15, .45], [4, 3, .7], [7, 3, .7], [11, 14, .18, 1], [5, 1, .7], [8, 1, .7], [0, 11, .7], [0, 14, .7]];
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), qy = new THREE.Quaternion(), mm = new THREE.Matrix4();
class Ragdoll {
  constructor(a, vx, vy, vz, W, hit) {
    this.a = a; this.W = W; const J = a.T.J, s = a.scale; this.p = new Float32Array(48); this.o = new Float32Array(48); const ref = new Float32Array(48), t = []; PT.forEach((b, i) => { if (b === -5) { a.joint(5, t); const n = a.joint(4); const m = a.matrix(5, mm); v1.set(J[15], J[16] + .16, J[17] + .02).applyMatrix4(m); t[0] = v1.x; t[1] = v1.y; t[2] = v1.z; ref.set([J[15], J[16] + .16, J[17] + .02], i * 3); } else { a.joint(b, t); ref.set(J.subarray(b * 3, b * 3 + 3), i * 3); } this.p.set(t, i * 3); });
    const h = 1 / 60; for (let i = 0; i < 16; i++) { const k = hit !== undefined && i === hit ? 2.2 : 1, up = this.p[i * 3 + 1] - a.y; this.o[i * 3] = this.p[i * 3] - (vx * k * (.4 + up * .5) + rand(-.4, .4)) * h; this.o[i * 3 + 1] = this.p[i * 3 + 1] - (vy * k + rand(-.2, .2)) * h; this.o[i * 3 + 2] = this.p[i * 3 + 2] - (vz * k * (.4 + up * .5) + rand(-.4, .4)) * h; }
    const L = (i, j) => Math.hypot(ref[i * 3] - ref[j * 3], ref[i * 3 + 1] - ref[j * 3 + 1], ref[i * 3 + 2] - ref[j * 3 + 2]) * s; this.len = LINKS.map(([i, j]) => L(i, j)); this.min = MINS.map(([i, j, k, abs]) => abs ? k * s : L(i, j) * k); this.t = 0; this.still = 0; this.asleep = false; this.acc = 0; this.thud = false; this.tw = rand(.4, 2.4);
  }
  push(x, y, z, r, k) { let any = false; for (let i = 0; i < 16; i++) { const dx = this.p[i * 3] - x, dy = this.p[i * 3 + 1] - y + .5, dz = this.p[i * 3 + 2] - z, d = Math.hypot(dx, dy, dz); if (d < r) { const f = (1 - d / r) * k / 60 / (d || 1); this.o[i * 3] -= dx * f; this.o[i * 3 + 1] -= dy * f; this.o[i * 3 + 2] -= dz * f; any = true; } } if (any) { this.asleep = false; this.still = 0; this.t = Math.min(this.t, 2); } }
  step(dt) {
    if (this.asleep) return; this.acc = Math.min(this.acc + dt, .05); const h = 1 / 60, { p, o, W } = this; let moved = 0; while (this.acc >= h) { this.acc -= h; this.t += h; 
      for (let i = 0; i < 48; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; const cl = v => v > .5 ? .5 : v < -.5 ? -.5 : v === v ? v : 0, vx = cl((x - o[i]) * .988), vy = cl((y - o[i + 1]) * .988), vz = cl((z - o[i + 2]) * .988); p[i] = x + vx; p[i + 1] = y + vy - 11.5 * h * h; p[i + 2] = z + vz; o[i] = x; o[i + 1] = y; o[i + 2] = z; moved = Math.max(moved, Math.abs(vx) + Math.abs(vy) + Math.abs(vz)); }
      if (this.tw > 0 && this.t > .8) { this.tw -= h; if (R.next() < .06) { const i = [6, 9, 12, 15, 3][R.next() * 5 | 0] * 3; o[i] += rand(-.03, .03); o[i + 1] -= rand(0, .03); o[i + 2] += rand(-.03, .03); } }
      for (let it = 0; it < 5; it++) {
        for (let k = 0; k < LINKS.length; k++) { const i = LINKS[k][0] * 3, j = LINKS[k][1] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.hypot(dx, dy, dz) || 1e-4, f = (d - this.len[k]) / d * .5; p[i] += dx * f; p[i + 1] += dy * f; p[i + 2] += dz * f; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f; }
        for (let k = 0; k < MINS.length; k++) { const i = MINS[k][0] * 3, j = MINS[k][1] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.hypot(dx, dy, dz) || 1e-4; if (d < this.min[k]) { const f = (d - this.min[k]) / d * .5; p[i] += dx * f; p[i + 1] += dy * f; p[i + 2] += dz * f; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f; } } 
        for (let i = 0; i < 16; i++) { const k = i * 3, g = W.height(p[k], p[k + 2], p[k + 1]) + PR[i] * this.a.scale; if (p[k + 1] < g) { const vy = p[k + 1] - o[k + 1]; if (!this.thud && vy < -.05) { this.thud = true; W.audio?.thud(p[k], p[k + 1], p[k + 2], 1); } p[k + 1] = g; o[k] += (p[k] - o[k]) * .34; o[k + 2] += (p[k + 2] - o[k + 2]) * .34; o[k + 1] = Math.max(o[k + 1], g - .002); } } }
      if (W.col) for (const i of [0, 2, 3, 5, 8, 11, 14]) { const q = { x: p[i * 3], z: p[i * 3 + 2] }; if (W.col.push(q, .09, p[i * 3 + 1] - .05, p[i * 3 + 1] + .05)) { p[i * 3] = q.x; p[i * 3 + 2] = q.z; } } }
    if (this.t > 1.2 && moved < .006) this.still += dt; if (this.still > .5 || this.t > 9) { this.asleep = true; const a = this.a; if (!a.pooled) { a.pooled = true; for (const [i, r] of [[1, .55], [3, .4], [0, .4]]) W.paint(p[i * 3], p[i * 3 + 2], r * a.scale * rand(.8, 1.3), 'blood', .85); } } this.write();
  }
  write() {
    const { a, p } = this, sys = a.sys, Q = sys.Q, o = a.slot * NB * 4, J = a.T.J; a.yaw = 0; const V = (v, i) => v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); const frame = (q, up, l, r) => { v1.copy(l).sub(r).normalize(); v3.crossVectors(v1, up).normalize(); v1.crossVectors(up, v3).normalize(); return q.setFromRotationMatrix(mm.makeBasis(v1, up, v3)); };
    const pel = V(new THREE.Vector3(), 0), ch = V(new THREE.Vector3(), 1), nk = V(new THREE.Vector3(), 2), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(); const up = v2.copy(nk).sub(pel).normalize(); frame(qa, up.clone(), V(t1, 4), V(t2, 7)); const up2 = ch.clone().sub(pel).normalize(); frame(qb, up2, V(t1, 10), V(t2, 13)); const S = (b, q) => q.toArray(Q, o + b * 4); S(0, qb); S(1, qc.copy(qb).slerp(qa, .33)); S(2, qc.copy(qb).slerp(qa, .66)); S(3, qa); 
    const bone = (b, pq, i, j, tb, ref) => { v1.set(p[j * 3] - p[i * 3], p[j * 3 + 1] - p[i * 3 + 1], p[j * 3 + 2] - p[i * 3 + 2]).normalize(); if (ref) v2.copy(ref); else v2.set(J[tb * 3] - J[b * 3], J[tb * 3 + 1] - J[b * 3 + 1], J[tb * 3 + 2] - J[b * 3 + 2]); v2.normalize().applyQuaternion(pq); const q = new THREE.Quaternion().setFromUnitVectors(v2, v1).multiply(pq); S(b, q); return q; };
    S(6, qa); S(10, qa); const nq = bone(4, qa, 2, 3, 5, t1.set(0, 1, .12)); S(5, nq); let q = bone(7, qa, 4, 5, 8); q = bone(8, q, 5, 6, 9); S(9, q); q = bone(11, qa, 7, 8, 12); q = bone(12, q, 8, 9, 13); S(13, q); q = bone(14, qb, 10, 11, 15); q = bone(15, q, 11, 12, 16); S(16, q); S(17, q); q = bone(18, qb, 13, 14, 19); q = bone(19, q, 14, 15, 20); S(20, q); S(21, q);
    a.x = pel.x; a.y = pel.y; a.z = pel.z; a.fk(0, 0, 0);
  }
}
