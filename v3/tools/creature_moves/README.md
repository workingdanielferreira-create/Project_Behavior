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

## The creature library (creaturelib.gen.js, Daniel 2026-12-26: "there are more creatures added, lets get to them as well")

- `roles.js`: the bones of each library creature by role (found by name per rig, hand fixes per creature at the bottom) + its body type and options.
- `lib.js`: generic makers per body type: `biped`, `quad`, `bug` and `gen` (modes swim, fly, rigid = objects / one-bone bodies that hop, plant =
  rooted, stays in place, crawl, worm), `own` = whole-body models without a skeleton for the move. Each makes idle / walk where the entry `lacks`
  one, and hurt / death / dead / attack. Walks: foot IK (`walkQuad` / `walkBiped`, `byHip` = leg length from the hip height) or FK hip swing
  (`walkQuadFK`, for rigs whose foot IK stretches the skin, e.g. nightbeast).
- `make_lib.sh [ids]`: bakes what the entry `lacks` + always death / dead (an own death is kept, cut where it lies lowest if it stands back up;
  a made death lasts at most 2.2 s) into `work/glb/`. Copy the ones that passed review to `v3/assets/creatures/`, then patch their
  creaturelib.gen.js entries (clips, lacks, walk speed: `node ../creatures_gen.js <[] file> <sheet dir> ids...` prints the measures and writes nothing).
  NOTE: once shipped, an entry's `lacks` is empty, so a re-run must start from the creature's ORIGINAL file and entry (git history).
- `dump_run.js ids` = skeleton tree + a still of each into `work/dump` (for writing roles.js entries).
- Status 2026-12-26: 72 of 105 passed review (8+/10) and are shipped; the other 33 are still on their original files (see v3/HANDOFF.md).
- Death options added in rounds 6-8: `fallSide` (biped falls onto a flank, ragdoll blends in from `sideSettle` x dur), `hitRoot` (whole-body
  flinch for spine-less bodies), `settle` / `settleO` = {floppy:'.*'} makes every part below the torso a ragdoll part (props, wings, robes).
  Rigid hoppers measure ~0 walk speed (no feet): set their `walk` by hand (0.6), or they creep.
- `base:'skin'` (roles.js) = start from the skin's own bind pose, for a file whose node pose is a mid-move frame (orcwarrior's punch lunge).
  Swimmer options `hitPitch` / `hitBend` / `atkPitch`: bend through the body chain instead of tipping the whole body.
