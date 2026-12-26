# Creature moves: hurt / death / dead / attack for the Wild world creatures

Daniel 2026-12-26: every creature gets "being hit - flinching back, dying - falling to the ground, dead - laying on the ground (this can be
ragdolled), basic attack - simple hitting animation". This folder makes those clips from key poses on each model's own skeleton and writes them into
`v3/assets/creatures/<id>.glb` as hurt / death / dead / attack (in `specs.js` they are called hit / die / dead / attack). Where a model's own
clip reads well in the game it is kept (`OWN_*` in `make.sh`, picked in review round 6); dead is always made = the last frame of the death used.

- `specs.js`: one entry per creature (`SPECS[id]`): the bones by role and the four clips, from body-type makers `biped`, `quad`
  (four legs, neck, tail, trunk, ears), `bug` (many legs, abdomen, jaws), the snake and the slime. Poses are degrees in the model's frame
  `[pitch (+ lean forward / swing a hanging limb back), yaw, roll]`, root `t` / `r` / `pivot` / `size`, eases per key, `lag` per bone.
  A clip can also be one of the model's own clips (`src`, `trim`, `blend` in/out from idle).
- `engine.js`: bakes a clip at 30 fps: key interpolation + lag, foot IK (`plant`), the ground (`touch` = lowest point on the floor every frame,
  `lift` = never under it, `free` = flying), `digOut` (pulls parts out of the floor), `settle` (the ragdoll-style rest at the end of `die`:
  torso to the ground, `loose` / `floppy` bones swung down by gravity with per-bone caps, nothing through the floor; `settleDur` = a fast drop).
- `view.js`: contact sheets (side / front / top). `gen.html` + `gen_run.js`: bake one creature (`node gen_run.js elk hit,die sheet`).
- `make.sh [ids]`: bakes all (4 at a time) into `work/glb/` via `inject.mjs` (gltf-transform; `clips.mjs` lists a file's clips). Copy the results to `v3/assets/creatures/`.
- `verify.html` + `verify_run.js`: sheets + metrics of the baked files (ground error, seams to idle in degrees, dead vs die end) into `work/review<ROUND>/`.

Setup: `python3 -m http.server 8123` in the repo root, node with `playwright`, `npm i @gltf-transform/core @gltf-transform/extensions
@gltf-transform/functions` in this folder. Source = the creature files in `v3/assets/creatures` (clips are replaced by name, so a re-run is safe;
the skeletons' clips are KayKit's own, CC0).
