import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Anims } from '../chars/bodies.js';
import { LAYERS } from '../world/world.js';

const BASE = new URL('trenchfall2/assets/', document.baseURI).href; // page-relative, so dev and the built site agree
const TILES = ['weathered_brown_planks', 'rusty_corrugated_iron', 'poly_wool_herringbone', 'rusty_metal_02', 'rock_wall_08', 'church_bricks_03', 'concrete_wall_006', 'pine_bark', 'excavated_soil_wall', 'fine_grained_wood', 'brown_leather', 'dark_wood'];
export const CAST = ['grunt', 'rotter', 'gasser', 'officer', 'brute', 'heap', 'tommy'];
export class Assets {
  async load(onProgress, aniso = 8) {
    let done = 0, total = 0; const step = p => { total++; return p.then(v => { done++; onProgress?.(done / total); return v; }); };
    const gl = new GLTFLoader(), tl = new THREE.TextureLoader(); this.tex = {}; const glb = n => step(gl.loadAsync(BASE + n + '.glb'));
    const tiles = TILES.flatMap(t => ['diff', 'nor', 'arm'].map(k => step(tl.loadAsync(`${BASE}tex/${t}_${k}.webp`)).then(x => { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = aniso; if (k === 'diff') x.colorSpace = THREE.SRGBColorSpace; this.tex[t + '_' + k] = x; })));
    const arrays = Promise.all(['diff', 'nor', 'arm'].map(k => Promise.all(LAYERS.map(l => step(new THREE.ImageLoader().loadAsync(`${BASE}tex/${l}_${k}.webp`)))).then(im => { const S = 1024, d = new Uint8Array(S * S * 4 * im.length), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); im.forEach((i, n) => { g.drawImage(i, 0, 0, S, S); d.set(g.getImageData(0, 0, S, S).data, n * S * S * 4); }); const t = new THREE.DataArrayTexture(d, S, S, im.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (k === 'diff') t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return [k, t]; }))).then(e => this.arrays = Object.fromEntries(e));
    const anims = step(fetch(BASE + 'anims.bin').then(r => { if (!r.ok) throw Error('anims.bin ' + r.status); return r.arrayBuffer(); })).then(b => this.anims = new Anims(b));
    const kit = glb('kit').then(g => { this.kit = {}; g.scene.updateMatrixWorld(true); for (const o of g.scene.children) { const L = []; o.traverse(m => { if (m.isMesh) L.push({ geometry: m.geometry, mat: m.material.name.split('.')[0] }); }); this.kit[o.name] = L; } });
    const props = glb('props').then(g => { this.props = {}; for (const o of g.scene.children) { const L = []; o.traverse(m => { if (m.isMesh) { m.material.envMapIntensity = 1; L.push({ geometry: m.geometry, material: m.material }); } }); this.props[o.name] = L; } });
    const wp = glb('weapons').then(g => { this.wpn = g.scene; }), arms = glb('arms').then(g => { this.arms = g; }); this.cast = {}; const cast = CAST.map(n => glb(n).then(g => { this.cast[n] = g; }));
    await Promise.all([...tiles, arrays, anims, kit, props, wp, arms, ...cast]); Object.assign(this.kit, this.props); this.gunMats();
  }
  gunMats() {
    const T = this.tex, m = (c, metal, rough, t, ns = .5) => { const q = new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough, vertexColors: true }); if (t) { q.normalMap = T[t + '_nor']; q.normalScale.setScalar(ns); q.roughnessMap = T[t + '_arm']; } return q; };
    this.slot = { gunmetal: m(0x8b8f97, 1, .6, 'rusty_metal_02', .22), gunwood: m(0x8a5a38, 0, .85, 'fine_grained_wood', .5), brass: m(0xc99a4a, 1, .5, 'rusty_metal_02', .3), paint: m(0x59603f, .2, .85, 'rusty_metal_02', .6), dark: m(0x0b0c0b, 0, .35), leather: m(0x5a3a22, 0, .9, 'brown_leather', .8), steel: m(0x9a9da2, 1, .55, 'rusty_metal_02', .3) }; this.slot.gunwood.map = T.fine_grained_wood_diff; this.slot.gunwood.color.set(0x9a6240);
  }
  // {meshes, marks} for a weapon; meshes are fresh, geometry is shared
  weapon(name) { const r = this.wpn.children.find(c => c.name === name); if (!r) throw Error('no weapon ' + name); const out = { meshes: [], marks: {} }; for (const c of r.children) { const key = c.name.slice(name.length + 1); const ms = []; c.traverse(m => { if (m.isMesh) ms.push(m); }); if (!ms.length) { out.marks[key] = c.position.clone(); continue; } for (const m of ms) { const s = this.slot[m.material.name.split('.')[0]]; const q = new THREE.Mesh(m.geometry, s || m.material); q.name = key; q.position.copy(c.position); out.meshes.push(q); } } return out; }
}
