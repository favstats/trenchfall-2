import { clamp, rand, R } from '../core/util.js';
import { LIMB } from '../chars/bodies.js';

// Damage model. `sever` scales limb damage, `force` drives stagger and ragdoll impulse.
export const WEAPONS = {
  pistol: { name: 'SERVICE PISTOL', slot: 1, dmg: 36, head: 2.6, mag: 8, res: Infinity, rate: .15, auto: false, spread: .009, ads: .0022, force: 2.4, sever: 1, pierce: 0, reload: 1.35, kick: [.9, 2.2, .5], rec: .013, zoom: 1.18, move: 1, desc: 'Never runs dry. Quick on the draw.', cost: 0 },
  rifle: { name: 'TRENCH RIFLE', slot: 2, dmg: 145, head: 3.2, mag: 5, res: 60, rate: .92, auto: false, spread: .013, ads: .0006, force: 7, sever: 2, pierce: 2, reload: 2.5, kick: [2.2, 4.4, .9], rec: .036, zoom: 1.5, move: .97, bolt: true, desc: 'One round, one body. Goes through two.', cost: 0 },
  shotgun: { name: 'TRENCH GUN', slot: 3, dmg: 19, head: 1.7, mag: 6, res: 48, rate: .66, auto: false, spread: .046, ads: .034, force: 1.9, sever: 2.3, pellets: 10, pierce: 0, reload: .52, kick: [2.6, 5, 1.2], rec: .042, zoom: 1.12, move: .98, pump: true, shells: true, falloff: [7, 26], desc: 'Clears a traverse. Takes limbs off up close.', cost: 220 },
  smg: { name: 'MP-18', slot: 4, dmg: 27, head: 2, mag: 32, res: 192, rate: .108, auto: true, spread: .018, ads: .0068, force: 1.5, sever: 1, pierce: 0, reload: 2.05, kick: [.62, 1.0, .5], rec: .0075, zoom: 1.2, move: 1, falloff: [16, 45], desc: 'Fast and close. Eats ammunition.', cost: 300 },
  lmg: { name: 'LEWIS GUN', slot: 5, dmg: 44, head: 2, mag: 47, res: 188, rate: .112, auto: true, spread: .025, ads: .0082, force: 2.8, sever: 1.5, pierce: 1, reload: 3.5, kick: [.85, 1.15, .7], rec: .0085, zoom: 1.2, move: .86, spin: true, desc: 'Forty-seven rounds of argument.', cost: 480 },
  flamer: { name: 'FLAMMENWERFER', slot: 6, dmg: 0, head: 1, mag: 100, res: 200, rate: .05, auto: true, spread: .05, ads: .04, force: .2, sever: 0, pierce: 9, reload: 2.8, kick: [.12, .1, .1], rec: .0006, zoom: 1.06, move: .88, flame: true, desc: 'Burns everything in a ten-metre lane. Including you.', cost: 620 },
};
export const ORDER = ['pistol', 'rifle', 'shotgun', 'smg', 'lmg', 'flamer'];
// attachments and field modifications, shared by the workbench and the roguelite
export const MODS = {
  scope: { name: 'Telescopic Sight', for: ['rifle'], desc: 'Rifle: 4x scope and +25% damage.', ap: s => { s.zoom = 3.4; s.dmg *= 1.25; s.scope = true; } },
  extmag: { name: 'Extended Magazine', desc: '+60% magazine size.', ap: s => { s.mag = Math.round(s.mag * 1.6); } },
  fast: { name: 'Quick-Release Catch', desc: 'Reloads and bolt work 35% faster.', ap: s => { s.reload *= .65; if (s.bolt || s.pump) s.rate *= .74; } },
  heavy: { name: 'Hot Loads', desc: '+30% damage, more kick.', ap: s => { s.dmg *= 1.3; s.force *= 1.25; s.rec *= 1.2; } },
  ap: { name: 'Steel-Core Rounds', desc: 'Goes through armour, helmets and two more bodies.', ap: s => { s.pierce += 2; s.ap = true; } },
  incend: { name: 'Incendiary Rounds', desc: 'One hit in three sets the target alight.', ap: s => { s.incend = (s.incend || 0) + .34; } },
  explode: { name: 'Explosive Rounds', desc: 'One hit in five detonates.', ap: s => { s.explode = (s.explode || 0) + .2; } },
  barrel: { name: 'Rifled Choke', desc: '40% tighter spread, 30% less recoil.', ap: s => { s.spread *= .6; s.ads *= .6; s.rec *= .7; } },
  dumdum: { name: 'Cut Rounds', desc: 'Limbs come off twice as easily. +15% damage.', ap: s => { s.sever *= 2; s.dmg *= 1.15; } },
  rapid: { name: 'Lightened Action', desc: 'Fires 22% faster.', ap: s => { s.rate *= .78; } },
};
export function statsOf(id, mods = []) { const s = { ...WEAPONS[id] }; s.kick = [...s.kick]; for (const m of mods) MODS[m]?.ap(s); return s; }
