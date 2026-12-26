# Trenchfall 2: how the assets are made

Sources are CC0 (Poly Haven, MakeHuman/MPFB, Quaternius, Kenney) and are not stored in the repo. Set `TF2_WORK` to a
scratch folder, fetch, then build. Run one Blender at a time: each bake uses about 6 GB.

1. `node fetch-assets.mjs $TF2_WORK/raw` and unzip `ual1`, `ual2` into `$TF2_WORK/ex/`, `mpfb.zip` into
   `$BLENDER_USER_RESOURCES/extensions/user_default/mpfb/`. `python3 -I remote_zip.py URL --get REGEX $TF2_WORK/ex/mh`
   pulls single files out of the large MakeHuman packs (skins, eyes, teeth).
2. `node export-anims.mjs $TF2_WORK` writes `anims.bin`.
3. `blender -b --python build_kit.py`, `build_props.py`, `build_weapons.py`, and
   `build_chars.py -- grunt,rotter,...` (add `--preview` for a quick render instead of a bake).
4. `node webp-glb.mjs ../../trenchfall2/assets/*.glb` shrinks the textures.

Testing: `check.sh` (syntax), `qa.mjs steps.mjs outDir` (real Chrome with the GPU, prints a stack if the page hangs),
`bot.js` (injected player that can finish every mode).
