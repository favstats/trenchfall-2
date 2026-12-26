# TRENCHFALL 2 design

**Asked for:** "make trenchfall 2, proper models and gameplay, overdrive to a maximum degree". Asked which of three
directions, the answer was all three. Everything marked *(call)* is a builder's decision, not something the user chose.

## Intent
A first-person WW1 horror shooter that looks and plays a generation ahead of the original: realistic bodies, weapons
with moving parts, a real horde, and three complete ways to play it.

- **Must:** proper models, dense scenes, weighty guns and gun sounds, plain game-language UI.
- **Must not:** boxes standing in for buildings, cylinder guns, models that swap or pop, murky unreadable darkness.
- **Leave alone:** the original game and the other arcade titles.

## Modes (one engine, one arsenal, one bestiary)
1. **HOLD THE LINE** Ten nights in one dense trench sector. Day: scavenge, dig, wire, place guns, upgrade. Night: the
   dead come over No Man's Land and up through the tunnels. Bosses on nights 5 and 10, then endless.
2. **OVER THE TOP** Five missions with objectives, checkpoints, squad and scripted moments: Night Raid, Green Fog,
   The Mine, Saint Edda, Zero Hour.
3. **THE DESCENT** Roguelite. Random bunkers, mines and crypts, weapon mods and relics, a boss, permanent unlocks.

## Approaches considered
- *WebGPU + TSL* (the older TIER2 plan): newest post effects, but every custom shader exists twice in practice and
  first-use shader stutter is hard to hide.
- *Extend the original's main.js*: fastest start, but inherits a 10k-line file and its look.
- **Chosen *(call)*: new code on WebGL2 / three 0.180.** Runs in every browser, allows the horde technique below.

## Technique
- **Horde:** animation clips are baked to a bone texture; each body type is one instanced draw. Hundreds of skinned dead.
- **Dismemberment:** each vertex knows its limb; per-body bitmask collapses severed limbs, gore caps and flying parts.
- **Ragdolls:** the bone texture has live rows that a verlet solver writes, so the instanced dead can go limp.
- **Navigation:** flow field over a cost grid, shared by all modes, updated as walls and wire change.
- **Ground:** deformable heightfield, scanned materials, persistent blood and scorch painted into a ground mask.
- **Look:** height fog with sun and flare scatter, cascaded-feel follow shadow, AO, bloom, filmic grade.

## Assets
CC0 only: Poly Haven (props, materials, skies), MakeHuman/MPFB (bodies), Quaternius UAL 1+2 (animation), plus models
built by script in Blender. Sources stay outside the repo; fetch and build scripts are in `tools/trenchfall2/`.

## Acceptance
Every mode can be started, won and lost. 60 fps on an M-series Mac with 100+ dead on screen. Reduced-motion turns off
shake, bob and flashes. Sound only after the player clicks. No console errors.
