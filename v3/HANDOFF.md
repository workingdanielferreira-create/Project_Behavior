# V3 handoff (2026-11-22)

Read this first in a new session to pick up the V3 (3D) work where it stopped.

## Rig Forge 3D: in-betweens drag again (2026-12-30)
Mr D: dragging in-between frames did not move them. The frame strip refused it (only key poses dragged; PR 759 kept key poses, so in-betweens are back).
Claude's calls: the dropped in-between becomes a key pose on that frame; dropped on a key pose the frames between slide over. Checked headless only.

## Hit assist for the swing slash (2026-12-30)
Mr D: "make it easier to actually hit the enemy ... add a feature to the FX Studio". README "Hit assist". Cause: the slash only hit a 0.5 m ball round the
enemy's middle, and with no lock nothing aims, so 39 % of close swings missed. Claude's calls, not his: on at Normal for every character, only for his own
fighter, step + turn only on the T lock (switch "Step + turn without lock-on" is off). Checked headless only, not on Windows.

## Sasuke base (2026-12-28)
Daniel: "unpack and add this sasuke model to the project" (Sketchfab .glb, CC BY 4.0, no skeleton). Character Studio base `dl_sasuke`, rigged by the new
`v3/tools/base_autorig.py`, README "Mr D's own downloads". Claude's calls: a base like the other downloads (not a fighter), sword stays on the back as its own
mesh, the robe does not swing. Checked headless only, not on Windows.

## Two more Naruto bases (2026-12-27)
Daniel: "unpack and implement these naruto rigs" (two Sketchfab .glb, CC BY 4.0). Character Studio bases `dl_naruto_lowpoly` (Sage mode) and `dl_naruto_part2`,
tool `v3/tools/base_download.mjs`, README "Mr D's own downloads". Claude's calls: bases like the other downloads (not fighters), the run clip and outline shells
left out, the tie re-pose. Checked headless only (rest + game clips through char3d.js), not on Windows.

## Anime filter (2026-12-27)
Round 2 (reviewer 8.0/10): body lift + rim (dark fighters show 3 tones), mountains as flat facets in their design colours (paintRegions), ground-paint strokes flattened (PB_FLAT marker in groundpaint.js). Left: back weapon still a little jagged, Wild grass slightly speckled.
Daniel picked "option 3" (three.js toon material + OutlineEffect) from 5 drafts / 3 ready-made filters. `v3/js/anime3d.js` + vendored
`v3/lib/OutlineEffect.js`, README "Anime filter". Game only (studios not yet). Checked headless only; outline cost on a real GPU not measured.

## Asset Review 3D (2026-12-27)
- Daniel: "create a fun game that takes all the assets needed to be updated or reviewed for a specific category of something associated to them quickly", while still
  "actually giving consideration to everything going in". Built: `Asset Review 3D.bat`, `tools/assetreview3d.html`, `js/assetreview.js`, `tools/review_manifest.py`
  (-> `data/review.gen.js`). README "Asset Review 3D". Verdicts `characters/review/review3d.json`, Needs work list for Claude `characters/review/review_todo.md`:
  read it when Daniel asks to fix what he marked.
- Claude's calls, not his: the 7 categories, Look + one clip per deck, "new + changed" by fingerprint per look / per clip, the look gate before a verdict, the reason
  chips, points / ranks. Checked headless only (swiftshader), not on Windows.

## The Three Worlds (2026-12-27)
The Wild, The Drowned, The Burned: hand-planned planets, the only active ones; old planets archived (kept). README "The Three Worlds". Plans in
`v3/tools/worlds/`, active / archived list + casts in the generated `v3/js/worldset.js`. Next, agreed with Mr D: creatures hunt and flee each
other, real swimming, then the stage journey and boss moves. Checked headless only: no frame rate from a real graphics card yet.

## Rig Studio "Add new bone" (2026-12-27)
- Daniel: "add a 'add new bone' which will allow for additional bones, joints anchors to be added to the character's rig". Built in Rig Studio's Joints
  section; saved as `rig.new_bones` (RIG_SPEC section 13 "New bones"), made by `rigfit.js rfApply`. Agreed with the Asset Studio thread: its bone selector
  lists them, a part on one is tagged `pb_ride`.
- Claude's calls, not his: two kinds (Bone = can be weighted, Anchor = attach point only); a new bone starts half way to the parent's next joint; L / R twin
  on by default; Remove refuses a bone Weight Studio painted skin on. Not done: renaming / re-parenting (remove + add again), clips keying them in Rig Forge.
- Checked headless only, not on Windows.

## Asset Studio 3D (2026-12-27)
- Daniel: a model-cutout tool, draw a loop on a model's surface, the part becomes a reusable asset for other models. Built: `tools/assetstudio3d.html`,
  `js/assetstudio.js`, `js/cutout3d.js`, `Asset Studio 3D.bat`; README "Asset Studio 3D".
- Claude's calls, not his: "reuse on another model" = REPLACE that model's own part (cut on the same line, seam stitched), saved as a new body in
  `characters/bases/cutout_bases/` that Character Studio lists as a base; the smaller side of a loop is the part by default; assets live in
  `characters/bases/cutouts/`. Not done: adding a part without removing anything (an extra arm / horn), texture blending across the seam.
- Checked headless only, not on Windows.

## Attacks on the mouse (Mr D 2026-12-27)

- Asked: "Change J attack to left click, K attack to Ctrl + left click, I attack to scroll wheel click." Done in `input.js` (`gamePress`, `MOUSE_SLOT`,
  `mouseAttacks`); L and the gamepad are unchanged. The codes stay `KeyJ` / `KeyK` / `KeyI` inside the game.
- Claude's calls, not his: the letter keys no longer attack (replaced, not doubled); wheel click used to be lock-on, now T only; EX special (was Shift+K) =
  Shift + Ctrl + left click; the click that captures the cursor does not attack; leaving the page with Ctrl held in a fight asks first (Ctrl+W in a normal tab).

## Fixed third-person camera, T-only targeting, no homing without a lock (2026-12-27)
- Daniel: remove auto targeting (T only), a fixed third-person camera that never lags, pulls out, goes top-down or turns by
  itself, and homing only on the T target. README "Fixed third-person camera + T-only targeting". `combo.js youFree / aimOf`
  = the one switch every aim / homing / facing path for your fighter reads; collisions still use `enemyOf`.
- Removed settings: camBattlePct, camSmoothMs, camJumpDeadM, camAuto*, camTurnDps, sightMove / sightMaxDeg / sightRaise.
  Action shots + shake default off. Camera ORIENTATION between planets is the "Smooth flight between planets" thread's
  (space3d.js sysCamPost, after camStep). Claude's calls: the lock-on heading follow kept; authored free-movement steps
  (dash / jump) still play with no lock; shake off. Checked headless only, not on Windows.

## Moss & vines painters (2026-12-27)
- Asset painter group Moss & vines: three mosses, ivy, autumn creeper, wisteria, on the ground and on rocks / trunks / walls. `js/growth3d.js`, README
  "Moss & vines painters". Checked headless only, not on Windows.

## Wild world fighting (2026-12-27)
- Mr D: "Implement the interaction between player and monsters, damage, behaviours, xp and everything associated with those". Built: `js/wildfight.js`, README "Wild world fighting".
- Claude's calls, not his: the default behaviour per rank (animals run, mobs / monsters / bosses hunt), aggro distances, 3 attackers at once, 8 s give-up, XP curve (12 kills a level) and
  +5 % HP / +4 % damage a level, no XP loss on defeat, back at the start, pounces and boss fury. All are Monster Studio settings.
- Reviewer agent scored the build (round 1 6.5, fixes for melee whiffs on creatures, ultimates, downed swap, give-up timing, then round 2). Checked headless only (swiftshader), not on Windows.
- Reviewer round 3 on main: 8/10. A fighter flying above a creature's reach (Sueko floats at 5.3 m) cannot be hit by ground creatures, and they no longer notice it there; ranged creature moves would answer that.
- Next offered: creature ranged / special moves, loot, the Worldwalker as a fight.

## Painted ground redone (2026-12-27)
- "Paths & ground" brushes no longer tile, stretch or end in a cut edge: `js/groundpaint.js` + `tools/ground_textures.py`, README "How they are drawn".
  Checked headless only (software GPU: the real frame cost on Daniel's PC is not measured).

## Ground cover switch + Water filler (2026-12-27)
- Asset painter: any brush covers gaps / bridges two points while Ground cover (G) is on; Water filler pours rising water. `js/cover3d.js`, `js/fill3d.js`, README
  "Ground cover switch and Water filler". Checked headless only. Not done: bridges do not break in a fight, craters do not drain poured water.

## World Studio camera (2026-12-26)
- New Detail view + See-through (`js/detailcam.js`), faster POV with painting. README "Detail view". Checked headless only.
- Underground (button / C): Detail + POV move through painted tunnels and region caves. Not done: painting props / paths on a painted tunnel's floor (dabs have no "inside" flag; `WorldPaint.place` and the game's solids use the surface height).

## Creature library moves (2026-12-26)
- 76 of the 105 library creatures (43 in #694, then robin, werewolf, plaguedoctor, unfallenking, iceelemental, chestmimic after rounds 6-8, spirit, butterfly, butterflyblue, wolfpup, fox, fireelemental after round 9, zorag after round 10, orca and orcwarrior after round 11-12, griffin, wrecker, seaserpent after round 13, lizardman, oldking, spinebeast after round 14, scarecrowmonster, catfishmech after round 15, hydra, elementalcrab, cragle after round 16, jellyfish (bell pulse swim, gen option `pulse`) after round 18, bat and seagull (flyer death wings counter the body roll, gen options `dieLevel` / `dieLevelEnd` / `dieFlare` / `dieTouch`) after rounds 19-21, seal (fore flippers fold in the death roll, `finMid`) and swiftdragon (flap biased down, `flapC`) after rounds 22-23, tentacle (tips over from its base and lies flat: plant options `plantFall` / `fallEarly` / `curlBase` / `curlEarly` / `midCurl` / `endCurl`) after rounds 24-28, sandworm (walk: lean, sway, stronger wave, mandibles; worm options `lean` / `bob` / `rock` / `wormA`; NOTE `walkX` bone keys are not resolved, use the file's full bone names) after rounds 29-30) (creaturelib.gen.js) now have walk / hurt / death / dead / attack (+ idle where missing), made by
  `tools/creature_moves` (lib.js, roles.js, make_lib.sh; its README) and scored 8+/10 by a reviewer agent over 5 rounds. Entries patched: clips,
  lacks, measured walk speed. The other 36 keep their original files: still under 8 (worst: blackdragon, robin, scourger at 4; mimic, odingolem,
  orcwarrior, oldking, catfishmech, spermwhale, cragle, shadowhand at 5). Common faults: props / limbs that stick up when dead, deaths that rear up
  (long serpents, dragons), walks too faint on rigs with short leg chains. Odd rigs: orcwarrior (bind pose = a lunge), wrecker (teeth node splits off),
  walkerbot (gun node floats in hurt), mimic (flat rig, idle is mid-stride), redwyvern (wing planes), nightbeast (foot IK stretches the skin, FK walk).

## Monster Studio 3D (2026-12-26)
- New studio + `js/monsters3d.js`; creatures3d.js `Pop` now spawns from slots (monster x place x hours) instead of WILD_PLANETS directly. README "Monster Studio 3D".
- Next step offered to Mr D: fighting (monsters that chase, hit, take damage and die, on the saved stats). Attack / hurt / death clips are not baked yet.

## Where V3 is now (all merged to `main`)

- **Window build** (PR #310): `v3/` is the 3D game, three.js r128 bundled. `run_v3.bat` opens it in an
  Edge / Chrome app window. It has in-game title / teams / settings / controls / pause / results screens.
  Code layout is in `v3/README.md`.
- **Parry + speed gravity** (PR #311):
  - `v3/js/parry.js`: Ctrl+Space parry, a perfect / normal window, counters, and AI rolls.
  - `v3/js/gravity.js`: speed sets the flight ceiling.
  - The earlier 2D (`laser/`) version was reverted on purpose. Keep parry / gravity in V3 only.
- **Real characters** (PR #312):
  - `v3/tools/build_kits.py` packs `characters/*` into `v3/data/kits.gen.js` (gitignored, rebuilt by
    `run_v3.bat`).
  - `v3/js/realkits.js` turns them into V3 kits.
  - `v3/js/fx2d.js` plays each fighter's FX with FX Studio's own runtime (`tools/fx/studio/*.js`,
    loaded unchanged). The FX happen in a 2D space centred on the fighter (x = camera right,
    28 px = one body), drawn on camera-facing cards in the 3D scene (behind / front of the body).
  - Daniel's direction: "no need to create a whole new engine for this placeholder; let the FX occur in
    their 2D space but respect the 3D environment".
- **Not ported yet:** unique abilities, states / transformations, blinks / travel movements, FX
  intercepts. Bodies are still toon stand-ins (`v3/js/models.js`).
- **Data quirks:**
  - `characters/ronin/character.json` has max_hp 100; `ronin_copy` is the usable one.
  - `swordsman_rig` has 100000 HP (a test dummy).

## Decisions made

- **Tooling** (researched 2026-11-22):
  - Don't rebuild Rig Forge / FX Studio from scratch.
  - 3D bodies + animation come from **Blender** (glTF / .glb export; Rigify for humanoid rigs) and/or
    **Mixamo** (auto-rig + stock moves; humanoid only).
  - Claude builds a small local **"Rig Forge 3D"** importer (three.js page). It loads a .glb, maps
    clips to game actions, picks anchor bones (hand, weapon tip, head), sets timing / scale / palette,
    and writes the `character.json` layout.
  - **FX Studio stays local** and keeps all gameplay data (damage, triggers, conditions, dodge, movement).
    3D FX styles come later, likely on **three.quarks** (three.js particle system; licence shown as MIT
    on third-party listings, not yet checked on the licence file). Effekseer is a later option for
    cinematic ultimates.
- **Cascadeur**: the free tier can't export glTF / FBX (that needs the paid Indie plan), so it's not
  the free route.

## Blender plugin

2026-11-22 cloud session: no Blender plugin tools and no attached computer. Blender is NOT installable on
Daniel's company laptop (no admin). Use the cloud `bpy` route above instead.
Daniel added a Blender plugin, but the cloud session could not see it (no connector / plugin / tools
listed). Run the next session **in the Claude desktop app on the machine where Blender and the
plugin are installed**, and check that its tools are available before starting.

## Reference for rigs and animation (design reference only)

Zenless Zone Zero showcase on skowt.cc (e.g. Ellen: https://skowt.cc/a/C7sbRpSCm).

- **Licence on the page:** "Official assets from Zenless Zone Zero. Non-commercial fan use only" and
  "© All rights reserved by miHoYo". Do not import or trace their models; study only.
- **Move set** (from the viewer):

  | Group | Moves |
  |---|---|
  | Idle | Still, Idle, Idle (AFK), Idle (city), Idle (city 2) |
  | Move | Walk, Run, Sprint, Dodge |
  | Combat | Combat run, Switch in, Basic attack, Dash attack, Counter, Assist, Chain attack, Ultimate |
  | Extras | Home screen, Showcase, Showcase 2, Signal search |

- **Rig** (Pose tab):
  - Body controls: head, neck, chest, spine, hips, shoulders, elbows, wrists, knees, ankles.
  - Separate Hands (fingers) and Face sets.
  - Hair / apron / skirt move as secondary motion.
  - Model listed as 1.62 m.
  - No bone names or counts are shown.

## Latest (2026-11-22, later)

- Puck and Ronin (ronin_copy) have 3D animations made from their 2D ones: `v3/tools/retarget2d.py` ->
  `characters/puck/puck.glb`, `characters/ronin_copy/ronin_copy.glb` (ual_swordsman body, replaces the old bpy-built
  ronin_copy body; `build_ronin3d.py` can still rebuild that). V3 now puts a kit's own .glb on it
  (`build_kits.py` packs `PB3_BODIES`, `glbody.js` picks per kit and plays an action's own clip by its 2D name).
- Daniel's choices: ual_swordsman body, ronin_copy as the Ronin source, inferred depth, wired into V3.
- Then Hooded Blades + Sueko the same way (`hooded_blades.glb`, `Sueko.glb`). Hooded Blades' far-hand blade
  (wtip2): Daniel chose to add a left blade (`Weapon_L` / `WeaponTip_L` + `blade_L` mesh, only in its own .glb).
- Then the rest: new_fighter, pewpew, puff, rapid, sniper, swordsman_rig, sync, thear, thear_copy, tough (each `characters/<name>/<name>.glb`). Not possible: `ronin`, `nobody` (no joint
  anchors). Size note: each .glb carries its own copy of the mesh + kept body clips (~2.5 MB), so
  `v3/data/body.gen.js` was ~50 MB of base64.
- Slimmed (Daniel 2026-11-22: "share one mesh and slim the files"): character .glb files are clips-only (0.2-0.5 MB,
  8 MB for all, was ~40 MB); body.gen.js ~10 MB. `v3/js/retarget.js` (V3 + Rig Forge 3D) retargets clips onto
  whatever body is loaded. Daniel: the current model is a PLACEHOLDER, and swapping in a model from Mixamo /
  Quaternius etc. must need very little adjustment -> RIG_SPEC section 10 (checklist), tested on a body with
  other bone axes. Rig Forge 3D opens clips-only files on the shared body (Pick shared body…, remembered) and saves
  clips-only.
- Not done yet: Puck's hair lines (xl1..4) and 2D stretch / smear (bone scale) have no 3D counterpart.

## Animation quality pass (2026-11-22, later)

- Audit of Hooded Blades' 2D-guessed clips (`v3/tools/anim_audit.py`, against the body's motion capture): elbows /
  knees bending backward in 74 % of frames, off their hinge 46 %, off balance 50 %, sliding feet 13 %, wrist past range
  8 %. Cause: `retarget2d.py` guesses depth per frame with no pole vectors / joint limits / continuity.
- Daniel's choices: author 3D key poses (2D only for timing / hit frames), write a project skill
  (`.claude/skills/v3-animation`), start with the attack_normal chain. Feel = ZZZ snap + KH spins; body turns freely.
- Confirmed by Daniel: Hooded Blades holds both blades in a FORWARD grip; blades swept back = winding up a horizontal
  double slash; bent knees = ready to lunge / dash, not a crouch. Ask him whenever a move's intent is unclear.
- Done: `v3/tools/anim3d.py` (solver + baker), `v3/tools/anim_audit.py`, `characters/hooded_blades/hooded_blades.anim3d.json`.
- 2026-11-25 (review of Hooded Blades): `anim_audit.py` now matches clip tracks to the shared body's bones BY NAME.
  Rig Forge 3D's re-save (upload 2026-11-24) stores the nodes in another order (45 of 75 shifted), and the old index
  match audited the wrong bones (feet "70 cm through the floor" even in idle). Correctly ordered files audit the same
  as before. Hooded Blades' `attack_normal` (hit 1) = Daniel's Rig Forge 3D version in the .glb (14 keys); Daniel
  2026-11-25 "replace the old with the new": the old authored hit-1 keys were removed from `hooded_blades.anim3d.json`
  (still in git, commit 9ad02e6) and from `pb_body.anim3d`, so `anim3d.py hooded_blades` only bakes attack_normal_2.
  Do NOT run `retarget2d.py hooded_blades`: it regenerates every clip not in the spec from the 2D frames and would
  wipe his hit 1 (true for any Rig Forge 3D edit). `anim3d.py <name> --clips <clip>` bakes only the named clips.
- 2026-11-25: Hooded Blades attack_normal_2 round 1 (draft) authored in `v3/tools/hooded/gen_hooded.py` from the 2D
  frames (Daniel "go ahead" on the reading; the old 2D-guessed clip had knees backward on 34/43 frames, arms never
  extended). Now: no hard faults, off balance 0, every step averages <= 7.5 m/s, hips <= ~6.6 m/s, 26 stored keys.
  Waiting for Daniel's review. Also fixed in anim3d.py: `full_keys` dropped each key's `bease`, so a "snap" key's
  hips always took "out" (affects library moves only if they are rebaked).
- First hit 1 was REJECTED by Daniel (hands stuck at the face, arms never extend, blades unreadable, no weight shift).
  Lesson: key poses as large stills beside the 2D frames first, shown to Daniel before animating (skill section
  "Key poses as stills FIRST"). Hit 1 rebuilt from six poses matched to 2D frames 7, 10, 11, 14, 17, 18 and retimed
  onto the 2D frame times; Daniel said "replace it with the latest version". Solver gained `reach` / `elbow` / `knee`
  controls, turn-then-lean, ground contact and stepping feet. **Next:** Daniel's verdict on the new hit 1 in game,
  then hits 2..5 the same way (stills first).

## Basic weapon set in Rig Forge 3D + FX Studio 3D (2026-12-13)

- Task: free permissively licensed models for basic weapons, in Rig Forge 3D's weapon picker with per-weapon settings,
  and each one an FX in FX Studio 3D. Daniel's pick: KayKit low-poly CC0 (10) + Poly Haven CC0 katana / mace / war hammer.
- Done: `characters/weapons3d/kk_*.glb`, `ph_*.glb` (`v3/tools/weapons_import.py`; credits table in CREDITS.md),
  weapons3d.js `PBW_MODELS` / `pbwModelCfg` + mesh settings bulk / side / tilt / tint, Rig Forge 3D grouped Model list +
  note + new sliders, fx3d `bs_shape: "mesh:<id>"` + `bs_mesh_*`, eblade3d.js CardBlade model mode + `WEAPON_PRESETS`,
  FX Studio 3D rows + preset family "Weapons (models)". README "Basic weapon set".
- Not confirmed (ask): per-model sizes (KayKit scaled to sword 0.93 m grip -> tip, greatsword 1.34, great axe 1.06 ...),
  which way the axe / hammer heads should face at roll 0, whether a spear / bow should be added (no CC0 one found in the
  two packs).
- Round 2 (same day, Daniel: "length adjusts the actual length", "variations of length", "each weapon its own
  configurations", missing weapons): + scythe, spear, lance, double-bladed sword, sniper, shotgun and more (14, Quaternius /
  OpenGameArt CC0, credits table 2), Length = stretch, Size, per-model `parts` (README "More weapons + part settings").
  OBJ / FBX read with pip `bpy` (no Blender app needed); Google Drive links of the packs are quota-blocked, the OGA
  mirrors work. Not confirmed: part ranges were read off width profiles, the double-bladed sword's colours are picked
  (source has none).

## Oathkeeper & Oblivion keyblades on Hooded Blades (2026-11-25)

- Daniel uploaded "Oathkeeper and Oblivion (Kingdom Hearts)" (Sketchfab, PronoesPro, CC-BY-4.0: credit in
  `characters/weapons3d/CREDITS.md`) and asked to put them on hooded_blades, animated in line with the oath_oblivion FX
  presets. His picks: hands as the FX (Oathkeeper right, Oblivion left); decimate (~4k tris each); the held blade
  HIDES while its FX copy is out (one of each blade); draft EVERY FX move.
- Done: `characters/weapons3d/*.glb` (`v3/tools/blender/keyblades.py`), weapons3d.js shape `mesh` + `pbwFxHeld`,
  build_kits packs them, Rig Forge 3D "Modelled" shape, FX Studio 3D reads them; README "Modelled weapons".
- Drafts (NOT baked, `approved: false`, in `v3/tools/hooded/gen_hooded.py` DRAFTS): attack_normal_3 / _4 (Pierce & Chop),
  attack_normal_5 (Satellite), attack_special (Oathkeeper charged thrust, FX Hold rides the LEFT hand), attack_special_2
  (Oblivion counter-spin), switch_in (kick > flying thrust). Each is timed to its FX beats and posed from the 2D frames;
  audit: no hard fault. Review loop `bash v3/tools/hooded/review/go.sh <clip> <tag>` (keyblades in the renders).
  Bake after his OK: `python v3/tools/hooded/gen_hooded.py --approve <clip>[,<clip>]` then
  `python v3/tools/anim3d.py hooded_blades --clips <clip>`. attack_normal (his own) and attack_normal_2 untouched.
- Not confirmed (ask): which way the keyblade teeth face (roll 0 = teeth on the weapon's edge side; `keyblades_on.py
  <roll_R> <roll_L>` turns them); the keyblades' size (grip -> tip 1.05 m Oathkeeper, ~1.15 m Oblivion).
- Arcs pass on attack_normal_3 (Daniel 2026-11-25, /motion-arcs-supervisor, "fix at the keys"): `review/arcs.js` +
  `arcs.py` sample hips / chest|hips / head|chest / hand|shoulder / keyblade tips at 60 fps (`build_preview.py --game` =
  the stored key poses tweened as V3 does) and flag kinks (> 55 deg turn or > 2.2x speed pop in one frame). Fixed at
  the keys: coil eases in AND out (it arrived at full speed and cornered into the pierce), the 2-frame "pierce held"
  hold removed (hands stalled and reversed), the patch "raise" became the chop's breakdown on the over-the-top arc
  (0.375, inout, hips carry the lunge), Oathkeeper cocked high at the pierce (overlap), default key tolerance (the
  loose one cut a straight corner into the recovery). Chest + head layers clean. Left on purpose: the chop's 4-frame
  over-the-top snap (FX lands it at 0.423), the stick on the hit, Oblivion's rip-out reversal, the anticipation
  reversal at the coil (chest wound left, whips right).
- Blocking pass on attack_normal_3 (Daniel 2026-11-26, /pose-to-pose-blocking-supervisor, "fix keys + stepped
  stills"): 8 -> 7 keys. The coil read the same as ready (now sits back on the loaded leg, low, wound left, Oblivion
  chambered); the pierce committed to one long diagonal; the chop was bunched / end-on (now folded over in a C-curve,
  Oblivion flung back as the counterweight: wide silhouette); the follow-through duplicated the chop (now the blade
  carried down past the knee, hips held back over the front foot); "recover" duplicated the final ready (dropped).
  The raise breakdown re-sat between the new keys (chest on the line, Oblivion swings OUT on its way back: no flip);
  the front foot pivots on the ball with the hips' whip (thigh twist). Audit: no hard fault, off balance only during
  the lunge step; arcs re-checked. Stills: `view.html` view `sil` (solid black side silhouette), stepped GIF = each key
  held to the next (out/attack_normal_3_blocking_*).
- **Next:** Daniel's verdict on attack_normal_3's blocking, then the other five drafts one at a time.

## Key poses + tweening (2026-11-22, later)

- Daniel: editing meant fixing every frame ("instead of baking every frame, work through key frames and let the
  tweening fill in the in-betweens"); scope = every clip of every character, 2D-drawn clips reduced to key poses,
  edited in Rig Forge 3D; and "collapse the animation panel that shows all anchors' changes, use the framing style of
  the original Rig Forge" -> filmstrip of key-pose cards, per-pivot timeline folded under "Pivot keys (advanced)".
- Done: `keyreduce.py`, `js/keytween.js`, pb_keys format, all characters + the body rebuilt, Rig Forge 3D key mode +
  filmstrip, audit tweens the same way. Characters edited locally in Rig Forge 3D (not pushed) keep their old frame-by-
  frame clips until re-saved / rebuilt (the updater never overwrites local character edits).

## Original Rig Forge features -> Rig Forge 3D (2026-11-22, Daniel picked)

Picked: Actions panel (with settable length), Tween panel (in-betweens per key pose, hold, easing, range), Mirror +
face left, Reference images, Pose + move library, Weapon editor. Not picked: IK solve + arc guides, Character tab +
PNG / package export. Part 1 done (actions, length, tween, mirror / turn / centre); part 2 done (reference images incl.
the character's own 2D drawings behind the figure); part 3 done (pose + move library, body moves as stock); part 4 done (weapon editor, built in V3 too).
Tween panel follow-up (Daniel 2026-11-22): remove tween = "Tween to the next key pose" tick box per key pose + Remove
tween / Restore (From-To) and Remove all / Restore all, like the 2D "In-between from this keyframe" toggle. Off = ease
`hold` on every pivot keyed there (still, then a cut; the game already plays hold), the pivot's own ease kept on the key
as `pe` and given back on Restore (picking an ease drops `pe`).

Move library expansion (Daniel 2026-11-22: "combat animations for swords, dual swords, katana, ethereal swords,
pistols, great swords"). Daniel picked: library pack only (no game clips replaced); katana + ethereal = look for
references and author them; add a pistol shape. Done: `ual_moves.glb` (24 Mesh2Motion moves: Sword / Dual swords /
Great sword / Pistol), Rig Forge 3D loads it, pistol shape. Authored moves (all approved 2026-11-23) (Katana: iai
draw-cut, kirioroshi, chiburi + noto, battojutsu dash slash; Ethereal: summon, command point, sweep + volley, rain of
blades) in `v3/tools/library/moves.anim3d.json`, references = iai nukitsuke / kirioroshi / chiburi / noto and anime
battojutsu; ethereal hands are fists (anim3d has no finger controls yet). Mark a clip `"approved": true` and run
`python v3/tools/move_library.py -` to add it.
Daniel 2026-11-23: approved all 4 katana moves, then all 4 ethereal moves -> in the pack (32 moves).
UAL1 upload (Daniel 2026-11-23, FBX `UAL1_Standard.fbx`): picked fight-useful clips only, grouped by type. Done:
`v3/tools/blender/fbx_moves.py` (FBX -> body, armature-space transfer; checked vs the body's own UAL1 copies of
Death01 / Hit_Chest / Roll / Walk / Sprint: worst joint gap 1.6 - 2.8 cm) + `move_library.py` (`UAL1` table,
`STOCK`, builds merge into the pack). Pack = 51 mocap moves (+27 `u1_*`: Movement, Reactions, Unarmed, Magic,
Pistol, Sword); skipped: T-pose, sitting, swim, drive, dance, fixing, pick-up, push, interact, formal walk, talking /
torch idles.
UAL2 upload (same day, `UAL2_Standard.fbx`, same picks): +25 `u2_*` (Sword 9 incl. the body's own attack / dash /
heavy combo / block as library copies, Shield 4, Unarmed 3 (hook, throw), Movement 7 (ninja jump, slide, climb),
Reactions 2 (knockback, get up)); `fbx_moves.py <fbx> <out> UAL2`. Checked vs the body's UAL2 clips: 0.9 - 2.8 cm.
Pack = 76 mocap moves. Skipped: T-pose, chest, consume, farm, fold-arms / lantern / rail / phone idles, yes / no,
tree chopping, carry walk, zombie.
Paragon upload (Daniel 2026-11-26, Google Drive zip of FBX exported from UE: `ParagonAnimationsRetargetedToManny/<Hero>Manny/<kind>/*.FBX`,
5,385 files, 32 heroes; his first zip was the whole UE project = .uasset only, unusable): Daniel chose one pack per hero
with every clip, then dropped Jog / Aim offset (idle) / Intro & menu (~1,700 clips, `paragon_library.DROP`) + a library preview to browse them; he checked the licence. Done: `blender/paragon_moves.py`
+ `paragon_library.py` -> `characters/ual_swordsman/paragon/<Hero>.glb`; Rig Forge 3D Move pack dropdown + Preview on
click (README "Hero move packs + library preview"). The zip is NOT in the repo (re-share it to rebuild).
UE pack importer (Daniel 2026-11-29: Google Drive RAR "Dual Sword Animation Pack (4.27 and 5.0 - 5.8)", 986 .uasset
+ a demo map, no FBX; "create scripted solution to convert files to correct format then import"). His picks: UModel /
UE Viewer as converter, one pack per source ("Dual_Sword"), combat clips only. Done: `v3/tools/ue_pack.py` +
`Import UE Pack.bat` (README "Unreal animation packs"), Rig Forge 3D lists `characters/ual_swordsman/packs/*.glb`.
Dual Sword import (Daniel 2026-11-29, zip of the same pack: "unpack, convert, import to the move list in Rig Forge"):
the files are UE 5.3 editor assets (ACL settings, keys in a Control Rig sequencer data model), which UModel cannot
read -> new `v3/tools/ue5_asset.py` (pure Python reader -> .psa), used by `ue_pack.py convert` automatically for UE5
packs; `content_root` fixed for a pack folder that holds Animations/ itself; Sequence2 (UE5 Manny copy) skipped as
duplicates. Result `characters/ual_swordsman/packs/Dual_Sword.glb` = 209 combat moves (Rig Forge 3D: Move pack ->
"Pack · Dual Sword"); `update_v3.py` GENERATED now includes packs/. Not yet looked at by Daniel in Rig Forge.
Katana import (Daniel 2026-12-04, Google Drive `Katana_Sword_Animation_Pack_v1.0.2.unitypackage`: "convert to be
compatible as we did with the dual sword pack"): a Unity package this time (FBX clips on the UE4 mannequin + an A-pose
model FBX, no .uasset). Same picks as Dual Sword (one pack, combat only). Done: `v3/tools/unity_pack.py` (unpack) +
`v3/tools/blender/fbx_psa.py` (bpy: FBX -> .psa, rest = the model) -> `ue_pack.build` + `Import Unity Pack.bat`
(README "Unity animation packs"). Result `characters/ual_swordsman/packs/Katana.glb` (Rig Forge 3D: "Pack · Katana").
Built here with the PyPI `bpy` wheel (Blender 5.3). Not yet looked at by Daniel in Rig Forge.
Nodachi import (Daniel 2026-12-04, Google Drive RAR "Nodachi Sword Animation Pack (5.0 - 5.6)": "just like the dual
wielding pack, convert to be compatible"): UE 5.0 editor assets (raw tracks in AnimDataModel, no sequencer model) ->
`ue5_asset.py` reads them now (`_read_raw_model`), `_locate` picks the right one of two `SK_Mannequin`. Same defaults as
Dual Sword (combat only). Result `characters/ual_swordsman/packs/Nodachi_Sword.glb` = 308 moves (Rig Forge 3D: Move
pack -> "Pack · Nodachi Sword"). Source poses twist knees / right elbow (audit flags them); not yet looked at by Daniel.
Then (2026-12-04) "add the non combat animations from both packs too": both rebuilt with `--all` -> Dual_Sword 506
moves, Nodachi_Sword 740 (Idle / Walk / Run / Jump / Turn categories added; combat moves unchanged).
Great Sword import (Daniel 2026-12-04, Google Drive zip "Great Sword Animation Pack (4.27 and 5.0 - 5.8)": "convert this pack too", then "include all non-combat animations too"): 401 of 402 clips are UE 4.27 editor assets (native RawAnimationData, no data model) -> `ue5_asset.py` `_read_ue4_raw`. Built with `--all`: `characters/ual_swordsman/packs/Great_Sword.glb` = 402 moves incl. idle / walk / run / jump / turn (Rig Forge 3D: "Pack · Great Sword"). Not yet looked at by Daniel.
Move classes (Daniel 2026-11-23): he likes the body's attack_normal / attack_normal_2 / attack_special / ultimate
(Quaternius UAL2 mocap: urgency, decisiveness, fluidity) and wants many more at that level in classes Aggressive,
Stylish, Defensive, Counter. Free capture is exhausted (UAL2 Standard's sword clips are all already used; UAL PRO is
paid) -> he picked HAND-POSED new sword moves, ~5 per class, one class at a time. Aggressive first, focus = horizontal
sweeps, backhand slashes, spinning follow-ups.
Mobile rebuild (Daniel 2026-11-23: "very mobile game; moves progress forward, never return to the start; kicks,
forward <-> reverse grip mid-attack, blade spins; some cover a lot of ground; few keys, let the tween do the rest").
His picks: rebuild the 14 hand-posed moves (mocap stays), add ROOT MOTION to V3, replace the approved ones now (they
left the pack until he approves the new stills). Done: all 14 rewritten by `v3/tools/library/gen_moves.py` (replaces
gen_aggressive.py): each travels 1.6 - 4.4 m, starts mid-stride and ends stepping on, 5-9 authored key poses
(`key_tol` [0.08, 0.22] keeps the stored keys at 14-27 with spins / twirls); kicks (et_command back kick,
ag_spin_backhand hook kick, ag_backhand_spin push kick), reverse grip + twirls (kt_iai, kt_chiburi_noto,
kt_dash_slash, ag_sweep_return, ag_backhand_spin, ag_cyclone), air keys (kt_kirioroshi, et_rain, ag_low_high_spin).
Audit: no hard fault. All 14 `approved: false`: `ual_moves.glb` = the 24 mocap moves only until he approves;
`ual_moves_drafts.glb` has all 38. anim3d.py gained per-hand `grip` ("fwd" / "rev") + `twirl` (deg) and per-clip
`key_tol`; V3 glbody.js gained root motion (README "Root motion").
Attitude pass (same day, Daniel: "they look like good-two-shoes ... they have backs and spines that bend", "hips and
shoulders rotate ... telegraphs actions", "research lines of motion", plus reference sheets of wide low stances, flying
lunges, spread arms): gen_moves.py `attitude()` + `key()` now pose every key with a line of action (C-curve on
strikes / wind-ups, contrapposto between), hunch + glaring head, hip-shoulder separation (coil / hips lead / chest
whips), shoulder girdle `clav` (new anim3d per-arm control), stances x2.6 wider with the hips auto-dropping so the
legs reach, weight onto the front foot on hits, straight sword arm + flared free hand, air keys tucked / trailing.
Rules written into the v3-animation skill ("Attitude"). Audit: no hard fault. Still waiting for his approval.
Review + physics pass (same day; Daniel: "ask yourself: what's wrong with his wrist? why does he float? have I seen
movement like that in any media?"). Measured: wrists bent 60-76 deg most of the time, feet stepping 1.5-3.4 m in
0.03-0.13 s (skating), jumps rising 2-4x higher than gravity allows for their airtime. Fixed: natural wrist
(`WRIST_OFF`), anim3d `physics` clips (body lunges instead of a one-frame snap, feet swing on their own timing with a
real lift), `physical_timing()` (stride / lunge speed limits, gravity-timed jumps, flash steps flagged), lower jumps.
Also from the review: class attitudes (`PROFILES`: Aggressive brawler / Katana low compact / Ethereal tall open),
two-hand katana grip (anim3d `L.hilt`, kirioroshi), curved / sideways travel (`PATHS`: side, arc, hook), varied
entries for the six Aggressive moves, the dash exit's fist no longer at the face. The three questions are in the
v3-animation skill ("Review questions").

## Training mode + jumps (2026-11-23)

- Daniel: "training mode: only 1 character on the field, no opponent; a training settings menu to place dummies
  anywhere" and "change flight from speed = height to R / F incline / decline; only specific characters can stay in
  flight (a future FX Studio 3D toggle); for now R = jump with a double jump, then gravity".
- His picks: per-dummy behaviour Stand / Guard / Fight back, HP refills + combo readout; placement on a top-down map;
  F = fast fall for ground fighters; the AI jumps too.
- Done: `js/training.js` (+ Training screen in `menus.js`, title button, pause items), `js/gravity.js` rewritten (jump,
  double jump, fast fall, AI jumps, flyers keep R / F flight with no speed ceiling), Settings "Speed gravity" removed,
  kit flag `flight` (fxkit `flight.enabled`, packed by `build_kits.py`, none set yet). See README "Screens" / "Jumps".
- Known limit: FX Studio FX hit only your target (the nearest dummy); shots and stand-in melee hit every dummy.

## FX Studio 3D (2026-11-24)

- Daniel: "create the FX Studio 3D: the same function the initial FX Studio played for 2D: the movement of the actions,
  the FX of the actions, the visuals, the start and spot locations".
- His picks: a new page on the same `<name>.fxkit.json` (3D settings beside the 2D data); the FX **keep their 2D anime
  feeling** ("2.5D with cell shading", no 3D FX), so FX Studio's drawings are laid on cards placed in 3D; "start and
  spot locations" = both where each FX starts / lies AND where the body starts / ends the move; FX hit **every enemy
  they touch**; first build = preview foundation + FX editor + action movement + damage + V3 playback.
- Done: `v3/js/fx3d.js` (shared runtime: lanes per action, `fx3d` lay / tilt / anchor / offset / size / ink / depth,
  3D anchors from bones, every-enemy hits through the newly exported `FXK.resolveHits`, `move3d` planner),
  `v3/js/fxlive.js` (replaces `fx2d.js` in the game + training), `v3/tools/fxstudio3d.html` + `FX Studio 3D.bat`, the
  updater lists it (3 = FX Studio 3D). README section "FX Studio 3D".
- Fix (Daniel 2026-11-24, "snaps to this stupid pose ... for the remainder of the timeline"): the preview timeline was
  the action + a fixed 700 ms tail with the body switched to `idle`. Now the timeline = the action's own length + only
  as long as its FX are still alive (`measureTail`, capped at 700 ms), and past the action's end the body HOLDS the
  clip's last pose (never idle).
- Fix (Daniel 2026-11-24, "the fx are not following the action I select" = the FX movement choice is ignored, seen on
  hooded_blades): the effects' keyframes (`keys`, e.g. blades `f8: motion.kind = travel`) overrode the panel value
  mid-action and the studio had no key view. His pick "panel wins + keyed badge": keyed rows show a ◆ badge with ×,
  and changing a keyed setting drops it from every key (`dropKeyed`), so the pick plays the whole action.
- **Next:** Daniel's verdict in the studio and the game; then likely per-effect lay presets for the most-used styles,
  keyframing the 3D placement, and the not-yet-ported parts (blinks, states, intercepts).

## Little planet + World Studio 3D (2026-11-24)

- Daniel: "make the world environment more like a little planet like we had in v1; settings for the planet and the
  environment such as destructibles, environment additions, planet size, gravity".
- His picks: a **real globe you can walk all the way round**; destructibles = pillars / boulders, ground damage,
  breakable scenery, **each individually togglable**, each with its **own regrow time** (0 = stays broken); additions =
  sky (moons, ring, stars), ground cover, atmosphere (landmarks were here too, removed 2026-12-25); gravity = jump & fall strength + launches that fly round
  the globe; look = **randomised from all toggled assets**; settings in a **separate World Studio 3D** tool; the planet
  replaces the arena with a toggle back to the flat one.
- Done: `js/world3d.js` (shared runtime + schema), `js/planet.js` (game glue), `tools/worldstudio3d.html` +
  `World Studio 3D.bat`, `build_kits.py` packs `characters/world3d.json` -> `data/world.gen.js`, updater option 4.
  README "The little planet + World Studio 3D".
- Not yet: rubble that stays (Daniel did not pick it), gravity tied to planet size (not picked). (FX hitting scenery and
  beams carving trenches: done 2026-11-25, below.)
- **Next:** Daniel's verdict in game + studio.

## FX follow the planet + deep craters (2026-11-25)

- Daniel: "make the 3D FX respect the gravity of the planet: FX that move keep their distance from the ground as they
  travel" (Puck's attack_special beam shot straight off the curve) and "add depth to the craters and let moving FX leave
  craters, like v1's world".
- Cause: the 3D cel-shaded FX shapes use their own shader (`fx3d.js TOON_VS`), which skipped the globe bend, and tubes /
  cards had one segment along their length. Fixed: the bend in `TOON_VS` + segmented tubes / cards.
- His picks: moving FX **hit & break scenery and keep going**; craters as a **cut-in bowl** (stencil hole, not a dented
  ground mesh); ground marks from **beams (trenches), low flyers (furrows) and big impacts (craters)** (not shots on
  impact); previews in **World Studio 3D only** (FX Studio 3D stays flat).
- Done: World Studio 3D section "FX and the world" (`fxworld`) + ground `crater_depth_pct` / `trench_depth_pct` /
  `lip_pct` / `debris` (`max_marks` default 90 -> 120); `world3d.js _bowl` / `_digMats` / `kick` / `_hideCover`;
  `fx3d.js Runner.worldFx`; `planet.js planetFx` / `digChain`; knockback trenches use the same chains. README "The little
  planet" (Ground damage + FX and the world).
- Checked headless (Playwright + SwiftShader): Puck's charged laser curves round the globe and digs a trench; a pillar on
  its line is chipped (30 x 60 %), Pewpew's Thunder Bullet breaks one, Hooded Blades' card blades chip one; World Studio
  test blasts leave deep craters; FX Studio 3D loads with no errors.
- **Next:** Daniel's verdict in game (beam height setting `beam_low_m` 1.6 m: a beam aimed slightly upward only digs
  until its head passes that height).

## Knockback tracking shot (2026-11-24)

- Daniel: over-the-shoulder camera follows a fighter knocked back, at its speed, after one continuous move + zoom in.
- His picks: trigger = a single hit carrying a fighter > 500 px; camera faces the way the fighter moves and never
  affects movement; ends on landing with a glide back; settings (+ a cooldown); also in Dynamic; also when YOUR fighter
  is knocked. README "Knockback tracking shot". **Next:** his verdict in game.
- Fix round (same day): Daniel saw thrown fighters "fly about halfway round the planet, then reverse" during the shot
  (the bend wrapped them past the far side). His picks: keep flying round (globe wrap), the globe follows the tracked
  fighter, anchor = short-way midpoint; dummies stay where they land; camera at a 3/4 angle; ease out just before the
  knockback ends.

## Parry stagger, sprint, 3D cel-shaded FX (2026-11-24)

- Daniel: perfect parry staggers the attacker 0.5 s; a sprint with continuous movement (no stop-start) at 3 speed levels
  (Lv1 base, Lv2 sprint, Lv3 per character toggled in FX Studio 3D); and "recreate the FX to be 3D in shape and 2D in cell
  shading, starting with laser, beam, particles, sprites, orbs, impacts".
- His picks: stagger = melee only (520 -> 500 ms); Shift hold = Lv2, double-tap + hold = Lv3; continuous at every level;
  the AI sprints when closing / chasing. FX: per-effect Render switch, 3D by default; flat bands + ink + white-hot core,
  all tunable; laser = a tapered tube stretched away opposite its motion (fast light); beams = tunable tubes; particles =
  3D chunks; impacts = 3D bursts; **hits use the 3D shape**.
- Done: `js/sprint.js` (+ fighter.js movement, input.js Shift, glbody.js sprint clip, realkits / build_kits `sprint`,
  FX Studio 3D Character rows); fx3d.js 3D shapes + 3D hits (+ `FXK.beamSegs / pulseRings / pulseShape / lifeT`
  exported from fxkit.js, no behaviour change); FX Studio 3D section "3D shape & cel look". README "3D cel-shaded FX"
  and "Movement: continuous + sprint".
- Not yet: blades, techniques (slashes, crescents), guns, kicks, defender styles as 3D shapes (still cards); the shapes
  are not lit by the scene (flat energy bands by view angle).
- **Next:** Daniel's verdict in game + studio; then the next batch of kinds as 3D shapes.

## Puck's 3D clips redone (2026-11-24/25)

- Daniel: "redo Puck's animations ... I need you to do the heavy lifting ... score it out of 10". His picks: one move at
  a time, key poses shown as GIF stills (2D frame | side | 3/4 | front) + a motion GIF, he corrects; moves travel; the
  ultimate is airborne (Big Bang Kamehameha: both arms cocked back, then a one-handed palm thrust, knee tucked); the
  shoryuken keeps its coiled crouch as a moving hold.
- Done: `v3/tools/puck/gen_puck.py` (writes `characters/puck/puck.anim3d.json`), review loop
  `v3/tools/puck/review/go.sh`, anim3d fist mode, audit skips unarmed blades. **attack_normal approved** ("good
  enough") and baked into `puck.glb`: wind-up > overhand right over the top and down > follow-through wrapped to the
  left shoulder > back into the dash (one punch). His corrections are in the puck notes and the v3-animation skill.
- **attack_special approved** ("bake it", 2026-11-25) and baked: kamehameha in place. Charge = wide low straddle, open
  hands cupped round a ball at the back hip (chest turned ~90 deg, upright); HA! = feet stay, hips drive forward,
  back leg locks out, arms locked straight and level, hands stacked vertically heel to heel, palms cupped ~27 deg round
  the beam. New: anim3d open-hand mode (`palm` / `fing` / `curl`, `PALM_WRIST`), `gen_puck.palm()` and `meet()`
  (solves a key until the wrists land on given points; `straight=` locks the arms). Gotcha he caught ("what is
  happening with his arms"): anim3d carries a control a key leaves out (e.g. `clav`) over from the key before, so a
  helper that solves a key alone must key it explicitly.
- **Overlap pass (2026-11-25), baked:** Daniel picked per-part lag in anim3d, ZZZ-snappy 1-2 frames. anim3d clip
  `overlap` (README "Overlap / follow-through") on both approved clips: before, every part started and stopped on the
  same frame; now hips > chest > arm > fist settle in turn, head loosest. "Pull body keys earlier": attack_normal's
  inner keys 25 ms early, the fist lands on the approved frames. Kamehameha "bake it" (10 -> 13 keys for the settle).
  Audit: no hard faults (a 170 deg forearm flip from the fist spring was fixed: directions spring on the sphere, Rfist
  1.75 frames). New moves get `overlap` from blocking.
- **ultimate approved** ("bake it", 2026-11-26) and baked: aerial two-handed kamehameha. Daniel's picks: jump from
  the ground; arms pulled back like a bird's wings on the backstroke only (replaced "cupped at the hip"); both palms
  flat side by side (not one-handed); thrust at 2D f10-f11 and the beam at frame 13 as drawn; ends tucked in the
  air; an anime hang at the apex. Review cameras now follow the hips' height on jumps.
- **Next, in order:** attack_normal_2 (double axe handle
  overhead), attack_normal_3 (shoryuken uppercut jump), attack_normal_4 (180 spin > backhand), attack_special_2 (hands
  pumping forward and back). Puck's other clips are still the 2D-guessed ones (the audit's hard faults are theirs).

## 3D punches, kicks and impacts (2026-11-25)

- Daniel: "recreate the FX we have into 3D versions; start with punching motion effects and impact effects".
- His picks: scope = impact punch + kicks + ground FX + serious punch; fist path = from the real 3D fist out along the aim
  to FX Studio's reach (hits stay FX Studio's line); impact = forward 3D cone (flash / focus lines face the camera);
  **energy look first** (ink / gritty parts stay cards).
- Done: `fx3d.js drawStrike / impact3d / impactFrame3d / strikeEnv / drawSerious` + `strike_*` keys, FX Studio 3D
  "Strike" rows, exports `STRIKEFX.parts`, `KICKFX.parts`, `POWERFX.sp`, `HITFX.K` (no 2D change), 3D FX fade near the
  camera. README "3D punches, kicks and impacts".
- Checked headless (Playwright + SwiftShader): every style in a test kit, then Watch battles with Puck / Puff / Sync /
  Sueko / new_fighter: punches, thrust / spinning / rising kicks and the serious punch draw in 3D, hands / feet picked
  automatically, no errors; FX Studio 3D loads.
- **Next:** Daniel's verdict in game + studio.
- Daniel then: "ignore those other variations (ink / gritty), continue creating more 3D FX"; picked all four families, in
  order: sword slashes + crescents, gunfire + ki barrage, ethereal blades, auras + power techniques.
- **Batch 2 done: sword slashes + crescents** (`fx3d.js drawBlade` + band mesh, `blade_thick_pct`, README "3D sword FX").
  Checked headless: every style from FX Studio's presets renders, a Ronin (ronin_copy) battle runs with no errors.
  **Next batch: gunfire + ki barrage.**
- 2026-11-26: Daniel asked for a "3D" category -> FX Studio 3D's preset list starts with "3D · <family>" groups (copies).
- **Batch 3 done: gunfire + ki barrage** (`fx3d.js drawGun` / `drawKi`, README "3D gunfire + ki barrage"). Checked
  headless: every gun style + ki from the presets renders; a Pewpew / Rapid / Sniper vs Sueko battle runs with no errors.
  **Next batch: ethereal blades** (Hooded Blades' blade sprites), then auras + power techniques.

## Super Saiyan transformation 3D FX (2026-11-26)

- Daniel: "create the super saiyan transformation 3d fx". His picks: FX + a lasting aura (visual, no stats); phases
  charge / scream, burst, flame aura (no hair spikes); the burst = knockback with no damage; stages 1 / 2 / 3.
- Done: hyperfx.js style `tfx_golden_ascension` + presets "Golden ascension · Stage 1/2/3" (group Transformation FX),
  fx3d.js drawHyper stands it on the live body centre (flames lean with movement, ground marks stay at the burst spot,
  its lane is kept), fxlive.js `fxShove` (damage 0 + knockback = pure push), FX Studio 3D family + PUSH readout. README
  "Transformation FX: Golden ascension".
- Checked headless (Playwright + SwiftShader, stand-in body, no bones): all three stages through charge / burst / aura,
  one push per burst (damage 0, knockback 40 / 55), the aura ends on time, no errors. Not yet seen in the real game /
  studio on a character.
- Not done: a transformation STATE (stats), the `transform` action in V3 (still skipped for real kits), golden hair.
- Round 2 (same day, Daniel: "looks like a bunch of bananas floating to his head", wants FX-specific settings to make it a
  real aura). His picks: a flame-sheath shell (shader) and a dedicated Transformation panel. Done: the cones / crown are gone,
  the aura is one noise-torn shader sheath (`fx3d.js makeAura / aura3`); 45 settings in 7 groups (`HYPERFX.UI`), every look
  choice a param; FX Studio 3D section "Transformation" + "Preview plays: the aura only". Checked headless: the sheath renders
  per stage, four setting variants change it as expected, the panel builds and writes the effect, no errors.
- Round 3 (same day): Daniel sketched flames spreading out of the aura's sides. His pick: outer licks with the shape as a
  setting. Done: panel group "Outer flames" (13 settings, README). Checked headless: default / curved / jagged / low-wide
  variants render, no errors.
- Round 4 (same day): the outer strands were NOT what he meant ("random pieces of energy flaring out"). His sketch: layers
  (his red lines = guides only, never drawn) spread from bottom to top, each with rising flames. Done: "Flame layers"
  (14 settings, on by default), outer flames off by default. Checked headless: default / 10 sharp layers / wide flare /
  stage 3 render, no errors.
- **Next:** Daniel's verdict in FX Studio 3D + game.

## Deeper 3D FX settings + trigger distance (2026-11-26)

- Daniel: "update the settings of all the current 3D FX to get deeper configurative options, the default generic one for
  all settings is just not cutting it". His picks: a panel per family + style extras; every control (on / amount, size /
  length / speed / spread, colours + glow, chaos); the cel look stays the base and parts override it; all families at once.
- Done: `fx3d.js` part engine (`pt`, `partLook`, `partPass`, `partsOf`, `extrasOf`, `xn`), every 3D drawing tagged;
  FX Studio 3D section "Parts & style extras" with Solo / Reset. "Speed" = per-part Drift out / Rise (m/s). README
  "Parts & style extras".
- Then: "add an action trigger distance setting". His picks: min + max metres; AI + auto triggers only (key presses
  ignore it). Done: `action_settings[a].trigger_dist`, README "Trigger distance".
- Checked headless: every 3D preset (all families) runs with heavy part settings, all-parts-off and solo, no errors and
  no untagged pieces; studio opens ronin_copy, edits / solos a part, sets a trigger distance (rings + readout); AI-vs-AI
  fights with an unreachable range start nothing, with 0-3 m attack as usual. Not seen yet by Daniel in the real studio.
- **Next:** Daniel's verdict.

## Key presses: no range limit (2026-11-28)

- Daniel: "while the distance for each action has been defined in the fx studio, it doesn't detect it in the actual game;
  pressing an action key while in the required range it doesn't trigger until I get right up in front of the target".
- Cause: J (forced key press) skipped the trigger distance but still hit the old reach check (1.9x reach, + height).
  His pick: "keep the range for the AI but remove the range restriction from when the user plays the characters".
- Done: `combat.js tryAttack` forced === true skips every range check; AI + parry counter ('ai') unchanged. K / L / I
  already had none. Lock-on homing (`combo.js lockHome`, menu Homing range, 0 = off) left as is.
- Checked headless: fighters 40 m apart, action range 0-3 m: AI refuses, J starts the chain, no errors.
- **Next:** Daniel's verdict in the game.

## Directional locomotion actions (2026-11-26)

- Daniel: "add new animation assign actions for each character: run backwards, left, right, stop running; jump start,
  jump air, jump land; dash; flying incline, decline, forward, backward, left, right".
- His picks: new names with the old `jump` / `fall` / `land` kept as fallbacks; spec + game + Rig Forge 3D slots (no
  placeholder clips written into character files); run_stop when a run ends standing; forward snaps play `dash`;
  directional runs while sprinting too; flight = the strongest of vertical / ground speed wins.
- Done: `run_back` / `run_left` / `run_right` / `run_stop`, `jump_start` / `jump_air` / `jump_land`, `fly_forward` /
  `fly_back` / `fly_left` / `fly_right` / `fly_incline` / `fly_decline` in RIG_SPEC + rig_spec.json, glbody.js picking,
  FX Studio 3D fallbacks, Rig Forge 3D Spec dropdown + Create. README "Directional locomotion clips".
- Checked headless: Watch battles (hooded_blades vs tough) pick run_back / left / right (falling back to run), no errors;
  with stand-in clips injected, dash / jump_start / jump_air / run_* play; a driven fighter goes run > run_stop > idle >
  jump_land. No character has these clips yet, and no kit has flight on, so the fly_* clips are untested in a fight.
- **Next:** author the clips per character (v3-animation skill), Daniel's verdict in game.

## FX hit fixes (2026-11-26)

- Daniel: "over 50% of the time fx are simply phasing through the target". Measured headless (Playwright, AI vs AI, 5
  matchups x 45 s): 19-38 % of the hit tests that touched a target were turned down by `damage()` (AI perfect-parry
  window: one 10 % roll covered 330 ms; dodge i-frames; a melee height-gap check), and the FX had already spent its hit,
  so it flew on through the body. Also: an action's FX plane stayed locked toward the target's START spot, so
  side-steps made later FX miss by 1.5-10 m; fast homing punches could skip the body between ticks.
- His picks: defences stay but a defended contact no longer wastes the FX's hit; lower AI parry chances; each new FX
  aims at where the target is now (shots already flying keep their path). README "Hit fixes".
- Result (same probe): effects that touched a target but never dealt damage 6 / 29 / 16 / 26 / 26 % -> 2 / 16 / 9 / 8 / 14 %
  (puck v hooded_blades, pewpew v sueko, ronin_copy v tough, rapid v puff, sniper v sync); what is left is real defences
  (e.g. a magnum round passing during a 220 ms dodge), now shown. Shots in shot lanes fly straight (<= 9 cm off a line).
- **Next:** Daniel's verdict in game.

## Cinematic camera + clear sight lines + forest groves (2026-11-26)

- Daniel: "fighting in very condensed areas like forests ... rework how the camera captures the battle to make it more
  cinematic, and avoid all instances of potentially blocking the view of the battle by environmental objects".
- His picks: move the camera first, then dither-fade what still blocks, plus an X-ray silhouette; a NEW "Cinematic" mode
  (C cycles to it); all four behaviours (event shots, destruction shots, composed framing, spring dolly rig); a forest
  layout in World Studio 3D (groves + clearings).
- Done: `js/cinecam.js` (sight lines in every mode + the Cinematic director / rig), camera.js hooks, `world3d.js`
  `_sightShapes` / `setFade` / `_buildGroves` / `onBreak`, `planet.js planetSight`, Settings groups "Sight lines" and
  "Cinematic camera". Forest groves are ON by default. README "Cinematic camera + clear sight lines".
- Checked headless (Playwright + SwiftShader, Watch battles on forest worlds): no errors, every shot kind and event shot
  shows up, the destruction shot cuts + slows on a forced break, foreground / blocking items dither out.
- **Next:** Daniel's verdict in game (shot lengths, cut chance, camera weight, fade amount).

## World Studio 3D auto-save + live game (2026-11-27)

- Daniel: "make world studio 3d auto save and load updates in real time with the game". His picks: the game watches the
  file (run_v3.bat gains `--allow-file-access-from-files` for the game window's own profile); a change mid-fight rebuilds
  the planet at once with the same layout seed.
- Done: studio "Auto-save & live game" tick box (0.5 s after the last edit), `js/worldlive.js` (1 s poll, applies
  WORLD_CFG / GRAV / JUMP, `planetReset(seed, ax, az)`), README "Auto-save & live game".
- Checked headless: a studio edit (groves 25, gravity 150 %) auto-saved and showed up in a running Watch fight within
  ~1 s, same seed, fight and HP unchanged, no errors. Needs Daniel to restart the game once with the updated run_v3.bat.

## Trigger conditions for every triggerable action (2026-11-27)

- Daniel: "add action conditions to each action where there is actually ways to trigger actions". His picks: make every
  condition type work in V3, a Conditions editor in FX Studio 3D, new V3-only (3D) conditions; hide the panel for actions
  V3 never triggers. (Not picked: writing starter conditions into the character files.)
- Done: `js/conds3d.js` catalogue, `realkits.js realCond` (all 42 FX Studio types + 14 in a "3D (V3 only)" group), FX Studio 3D
  Conditions panel. README "Trigger conditions".
- Checked headless (Playwright + SwiftShader, Watch fights ronin_copy v pewpew / rapid, tough v puck, sync v sniper,
  hooded_blades v sueko, puff v rapid, new_fighter v thear_copy, 65-86 s each): every type evaluated each 5 ticks with no
  errors; Ronin's bullet_deflected counters now fire, Hooded Blades' hop-blade conditions come true; studio panel hidden on
  idle / attack_normal, add / edit (m) / logic / undo work.
- Still dead in V3 (needs Daniel's call): tough's attack_special + ultimate (ally_threatened only, no team-mate on the field);
  ronin_copy's `parry` action plays its clip / FX but does not open a parry window itself; actions with no conditions
  (e.g. puff / pewpew / swordsman_rig attack_special, several defends) are still key-only until conditions are added.

## Transformations as a real action (2026-11-27)

- Daniel: "build transform as a real action". His picks: new V3-only data (not the 2D `unique_ability.dual_form`, so Puck /
  Sueko start with no forms); triggered by the transform action's conditions + a player key (G); a form changes stats,
  which actions can be used and the body's clips (`clip@N`); forms step up one at a time, one transform action per form
  (`transform_N`, falls back to `transform`); per-form "lasts ms" (0 = stays) drops back ONE form; V3's hard-coded Puck
  forms removed.
- Done: `js/forms3d.js`, realkits.js (`transform3d` -> `k.forms3d` / `k.tform1..N`, `in_forms`), combat / fighter / input /
  hud / glbody / menus hooks, FX Studio 3D Transformations panel + "Usable in" row + transform conditions, Rig Forge 3D
  Spec row "Form N" (+ `name@N` names), RIG_SPEC "Form clips", conditions own_form / target_form. README "Transformations".
- Checked headless with in-memory test forms on Puck (Watch v tough, 60 s): steps 0 -> 1 -> 2 on hp_below, stats applied,
  a 3 s form drops back one, attack_special locked to forms 1-2 never started in base; G (Hands-on) plays the 3 s
  transform then Form 1; studio panel / Usable in / transform conditions note; regression fights clean.
- **Next:** Daniel sets forms (and transform conditions) for the characters he wants; form clips (`idle@1` ...) authored
  per character.

## Super Saiyan aura: round bottom in the air + flame trail (2026-11-28)

- Daniel (sketch): off the ground the aura should close into a sphere-like bottom; moving should leave a trail, longer the
  faster, thinner the longer. His picks: thinner = BOTH a taper to a point and a long trail thinner overall; trail on any
  move (ground dashes too), round bottom only in the air.
- Done: `hyperfx.js` (`air_close` / `air_round_pct`, `sheathW`, `auraTrail`, shape `trail`, panel groups "Aura shape" +
  "Flame trail", 2D card glows) and `fx3d.js` (aura shader bowl `uClose` / `uBowl`, trail tube shader `makeTrail` /
  `trail3`, path history in the transformation's `_tv`). README "Transformation FX".
- Checked headless (Playwright + SwiftShader, stand-in body, golden ascension stage 1 aura only): ground still = unchanged
  open sheath; in the air = closed round bowl; flying up-right / ground dash / fast curve = trail along the real path;
  slow vs fast = short stub vs long thin streak; no errors. Not yet seen in the real game / studio.
- Round 2 (Daniel's marked screenshot): the straight tube out of the body's middle = wrong; the swept-back top flames
  = right, carried on as a long wavy tail. Done: `trail_from` top (default) / middle, `trail_wave_pct`,
  `trail_wave_len_pct`; narrower start (0.75 x aura width). Checked headless: fast flight + ground dash = wavy tail off
  the top flames, no errors.
- Round 3 (Daniel, two marked game screenshots): the trail could clearly be seen as a second part; "it needs to blend
  as if it's one whole, like a liquid flame". Done: the separate trail mesh is removed; the aura shells themselves stretch
  along the path (`fx3d.js` AURA_VS comet stretch, `uP[24]` / `uTrailOn` / `uTrailK` / `uTTaper` / `uThin`; `hyperfx.js
  auraTrail` now returns the path as `look.trail` for the sheath + layers). `trail_from` and `trail_opacity_pct` dropped.
  Checked headless: side / top-down / rising / ground dash = one continuous tapering flame, no seam, no errors.
- Round 4 (Daniel: "move the centre of it up a bit"): `aura_raise_pct` (default 50) raises the trail's centre line, and
  the whole sheath while off the ground (on the floor it stays on the feet). Checked headless: fast flight centred on the
  body, ground still / ground dash unchanged at the feet, no errors.
- **Next:** Daniel's verdict in game; tune defaults (trail_ms 260, taper 80, thin 100, wave 100, raise 50).

## Sky shot (2026-11-28)

- Daniel: "when a character is in the sky and there is a significant distance between the two characters, the higher one
  gets the camera over the shoulder, aimed at where the lower one is".
- His picks: Over the shoulder + Dynamic + Cinematic; trigger = height gap AND distance; above everything; entry = a
  gradual pull away turning (up to) 180 deg, ending behind the high fighter. Exit was not specified: it glides back.
- Done: `camera.js skyStep / skyPose / skyGap`, settings `sky*`, Settings group "Sky shot". README "Sky shot".
- Checked headless (Playwright + SwiftShader, thresholds lowered for the test, one fighter pinned high): Over the
  shoulder + Dynamic go in (orbit with pull-out) > hold > glide back, the camera ends behind the high fighter looking down
  at the low one, no errors. Cinematic: the AI jumped up to the pinned fighter so the gap closed (not reached in the test).
- Fix round (Daniel's Training screenshot, Puck very high: "the character ends up past the camera"): the camera sat behind
  the high fighter on the flat plane at its height, so looking steeply down lost it, and the globe bend doubled its side
  offsets at altitude. Now: on the 3D line low -> high, past the high one, computed in bent space + `skyKeep`. Checked
  headless per rendered frame (Training, heights 16 / 31 / 51 / 61 m): the high fighter stays in frame in every hold frame.
- **Next:** Daniel's verdict in game (thresholds, swing time, pull away, whether the swing should always be a full 180).

## Action camera shots (2026-11-28)

- Daniel: "add a camera setting to FX too in the FX Studio ... preview the camera angle and movement within the studio ... to
  mold how the game should maintain its specific art direction and cinematography"; then "it allows me to set how the camera
  will behave when the action is used so that it plays out to the best shot of each effect".
- His picks: preview every game camera behaviour (over the shoulder, Dynamic + Wide, Cinematic director, event shots +
  shake); a Game cam / Free toggle; per-action shot = a preset + a few sliders (no keys); plays for your fighter AND the
  opponent, in every camera mode; a per-shot priority; extras slow-mo, shake + crash zoom, letterbox.
- Done: `js/actcam.js` (data + pose; `camShot`, `cinePose` and the fighter event poses moved there unchanged so the studio
  runs the game's own code), camera.js `actCamStart` / `acamStep` / `acamFinish` / `acamSlow`, realkits `cam3d`, game
  letterbox `#lbox`, FX Studio 3D section "Camera shot" + stage Game camera / mode / Action shot / Hit feel. README "Action
  camera shots".
- Checked headless (Playwright + SwiftShader): studio opens puck, sets a shot on attack_special, plays it through all four
  modes, Take from view, no errors; a Watch fight (puck v ronin_copy, Cinematic, shots injected in memory) plays the shots
  with letterbox + slow-mo, low and high priority, no new errors. No character file has a shot yet.
- **Next:** Daniel sets shots per action in the studio and judges them in game.

## Next steps (agreed direction, not started)

1. **Done (2026-11-22):** `v3/RIG_SPEC.md` + `v3/rig_spec.json`. Mixamo-compatible skeleton,
   fingers, face set (Jaw / eyes + shape keys) and weapon bones required; no hair / cloth chains for
   now; clips = FX Studio actions + locomotion set + hit reactions, each with a fallback.
2. **Done (2026-11-22), cloud route** (Daniel can't install Blender on his company laptop):
   - Blender runs in the cloud session as the `bpy` package (`pip install bpy`, 5.3.0), no UI.
   - `v3/tools/blender/build_ronin3d.py` builds the ronin_copy test fighter by script: smooth anime-toon
     body (skin modifier), head, hair, face decals + 7 shape keys, katana; 72 bones on the spec; clips
     idle, run, attack_normal, attack_special, ultimate, hit_light, ko keyed by script (pose solver aims
     bones in armature space; weapon hand = blade direction first).
   - Output `characters/ronin_copy/ronin_copy.glb` (~0.95 MB, 15.8k triangles). `--renders DIR` writes
     Workbench pose frames (needs `libegl1` / `libgl1` from apt in the container).
   - Viewer: `v3/tools/blender/viewer_template.html` + `make_viewer.py` (embeds the .glb, three.js r128).
   - Export gotchas, both fixed in the script: sparse shape keys off (r128 can't read them) and shape key
     values reset to 0 before export (they exported at 1).
   - Open question for step 3: in r128, swapping the face (morph) meshes to MeshToonMaterial /
     MeshBasicMaterial made them disappear; the viewer keeps the loader's material for them. Cause not
     found yet.
   - Mixamo route stays open: Daniel downloads FBX in his own browser and uploads them; the cloud session
     converts them to the spec. Never take his account details.
3. **Rig Forge 3D, tool part done (2026-11-22):** `v3/tools/rigforge3d.html` + `Rig Forge 3D.bat`.
   Daniel's choices: edits = pose per keyframe + move anchors + add anchors + model placement; gizmo =
   rotation rings on every pivot (TransformControls + the reference's dark / light-blue discs, bright yellow
   view ring, white axis line while dragging) + move arrows on Hips; saved straight into the .glb
   (`pb_rig3d` scene extras: `edits` {clip: {bone: {rot: [{f, q}], pos: [{f, v}]}}} with q = local delta
   after the base rotation, `fade`, `anchors` {id: {bone, off (bone space, m), ground?, custom?}},
   `placement` {scale, height, yaw}). Baked into the clips on save, un-baked on open.
   Then (same day): skeleton tree panel + options cards. pb_rig3d version 2: anchors are
   {bone, t (0..1 along the bone), side [x,y,z], ground?, custom?} (v1 `off` still loads); `xbones`
   [{id, name, at (pivot / "a:<anchor>" / added bone end), len, rest [deg]}] exported as plain nodes with a
   rotation track in every clip; `attach` {Weapon_R: {bone, pos, quat, home}} = weapon on another bone /
   custom grip, its tracks become that grip + keys.
   Then (same day): Character dropdown above Clip, filled from a picked `characters` folder (recursive .glb
   scan, folder handle remembered in IndexedDB, one-click Reconnect), and afterimages / onion skin (0-5 KEYFRAMES
   before red / after green, wrap; keyframes only since 2026-11-28, Step slider removed; per-ghost model clone + own mixer; stencil keeps the current pose clean).
   **Next:** V3 swaps its stand-in body for the .glb (sim actions / timing drive the clips, anchors +
   placement from `pb_rig3d`).
4. **Done (2026-11-24), the 2.5D route Daniel picked instead of 3D FX styles:** FX Studio 3D (see above).

## Knockback combos + lock-on (2026-11-26)

- Daniel: hit a knocked-back fighter while it flies, for combos. His picks: auto chase as a toggle, OFF by default
  (Space catches it instead); follow-up hits REDIRECT the flight; decay + cap with a break free; everyone (you + AI,
  Battle + Training); plus a lock-on key (T / middle mouse: face + circle + camera + homing attacks); settings in the
  game's Settings screen. `v3/js/combo.js`, README "Knockback combos + lock-on". **Next:** his verdict in game
  (tune cap / decay / lift / reach).

Follow `CLAUDE.md` session rules: ask before implementing (pop-up questions); push, open the PR and
merge it.

## Air pivot: face the target in 3D while acting in the air (2026-11-28)
- Daniel's picks: in the air, an action also tilts the body up / down toward the target (on top of the existing yaw),
  full angle (no cap), eased in and eased back upright when the action ends / the fighter lands / is hit; actions whose
  FX Studio 3D movement is `face: travel` keep their travel facing.
- Done: `v3/js/anim.js` `airPivot` (called from `sync`): `f.pitch` eases (`AIR_PIVOT_EASE`) to atan2(-dz, horizontal
  distance); `f.g.rotation.order = 'YXZ'` so pitch is in the yawed frame; the group shifts so the body centre
  (`AIR_PIVOT_C` 0.9 m) stays put. Paint only (hits / reach / sim untouched). Air = `f.z > 8`; skipped for `react`
  actions, stun, KO, a phantom / KO'd target.

## Knockback angle for damaging FX (2026-11-28)
- Daniel: "add a knockback angle fx that damage objects can set so that it hits the target in the desired direction".
- His picks: the reference is a per-effect setting (attacker -> target line / attacker's facing / the effect's own
  travel); a 2nd elevation angle (launch / spike); a set angle overrides the random launch / spike; a +- spread.
- Done: `fx3d.js` `kb_dir` / `kb_angle_deg` / `kb_elev_deg` / `kb_spread_deg` + `Runner.kbDir`, `fxlive.js`,
  `combat.js kbAim` / `kbLift`, FX Studio 3D Hit rows + a preview arrow on the dummy. README "Knockback angle".
- Checked headless: damage() with set directions (90 = right, 45 up = launch, 180 = back, -90 in the air = spike),
  kbDir maths (line / facing / angle / elevation, spread within +-20), a 25 s Watch fight with every effect on travel
  30 / 40 / 15: no errors; FX Studio 3D loads. No character file has it set yet.
- **Next:** Daniel's verdict in game (vertical factor `KB_VK` 1.7, lift threshold 300 px/s).

## FX Studio 3D: move / turn the fighter (2026-11-28)
- Daniel: "in FX Studio 3D, add the function of letting me reposition and relocate the character as well".
- His picks: **preview only** (nothing saved, game unaffected); arrows + sliders: stage dropdown `Drag: fighter`
  (translate, height incl.) / `Turn: fighter` (Y rotate ring) + a "Fighter" panel (X, Z, Height, Turn, Back to the centre).
- Done: `fxstudio3d.html` `FIG` (localStorage `pbFx3dFighter`) / `figFeet` feed `plan()` (move3d start), the stand spot,
  `laneAxes`, Camera presets, trigger-distance rings + readout; Turn is added on top of the computed facing (`lastBase`).
  Dummy stays measured from the stage centre. Checked headless (puck): sliders + both gizmos move / turn it, no errors.
- **Next:** Daniel's verdict in the studio.


## Held beams no longer pulse the camera (2026-11-28)
- Daniel: puck's attack_special beam made the FX Studio 3D Game camera "rapidly zoom in and out", cutting the fighter
  out of frame. Cause: `Charged laser copy` (rehit 1 tick, knockback 500) hits every tick, and every hit was treated as
  a fresh heavy blow (shake 0.72 along the hit line = forward / back jolts, punch-in, crash zoom; in the game also a
  190 ms freeze, screen flash and a tracking-shot restart).
- His pick "first hit only": the same effect instance hitting the same target again within 500 ms is a repeat ->
  damage / knockback / target flash stay, but only a steady rumble (shake 0.05 + 0.025 x weight), small sparks.
  Game: `fxlive.js fxRepeat` -> `damage(..., {rep})` in `combat.js`; studio: `fxRepeat` + `gcHit(kb, rep)`.
  Checked headless (puck attack_special): 46 hits from one instance, first full, the other 45 rumble only.
- **Next:** Daniel's verdict in the studio and the game.

## Hold attacks (2026-11-28)
- Daniel: "implement attack_hold: occurs when the attack button is held; variance by [_bwd], [_left], [_right] etc = the
  character moves that way while holding; a recognised variant for all skills that use that".
- His picks: all four keys (J attack_hold, K attack_special_hold, L attack_special_2_hold, I ultimate_hold); the tap fires
  and the hold cuts in after a hold time (global Settings, 250 ms); suffixes _up (R) / _down (F) / _air + _fwd / _bwd /
  _left / _right, combined names pos_dir > pos > dir > plain; a per-action FX Studio 3D "Hold behaviour" once / charged
  (charge frame, max charge, damage bonus) / continuous (loop frames) / repeated; the AI only through conditions (once).
- Done: `js/hold.js`, `conds3d.js` holdInfo / holdNames / holdClips / holdCfg, realkits `k.holds`, fighter.js holdStep,
  fx3d.js lane freeze / seek, glbody.js clip fallback + time follow, fxlive.js (mt, freeze / seek), damage charge
  multiplier, Settings "Hold attacks", Controls, FX Studio 3D section "Hold behaviour", Rig Forge 3D Spec, RIG_SPEC +
  rig_spec.json. README "Hold attacks". No character has a hold action yet.
- Not specified, picked by me: continuous release = jump to the loop's end and play the rest; a charge at its max fires
  by itself.
- **Next:** Daniel makes hold actions (Rig Forge 3D + Action, FX Studio 3D) and judges them in game.

## Ethereal blades in 3D (2026-11-29)

- Daniel: "create the ethereal blades for 3d, give me 5 variations ... an energy sword of light wielded magically,
  hundreds spawned through portals and controlled magically". Five looks shown on a live concept page (Halo Lances,
  Rift Storm, Sky Gate Rain, Seraph Wings, Constellation Cage). His picks: all five; mix-and-match settings (blade,
  portal, formation, strike as separate dropdowns); new 3D choreography (not FX Studio's 2D blade motion); hits from
  the 3D blades.
- Done: `v3/js/eblade3d.js` (+ fx3d.js hooks: `fx3d.eb_*` in DEF3D, `Runner.tickSwarms`, swarm skipped by the card /
  hit / worldFx paths, `kbDir` travel), loaded by `index.html` + FX Studio 3D (and `update_v3.py`'s FX Studio 3D set);
  FX Studio 3D section "Ethereal blade swarm", presets "Ethereal blades 3D", preview tail follows the swarm. README
  "3D ethereal blades".
- Checked headless (SwiftShader) through the real fx3d.js Runner: all five presets play, portals / formation / strike /
  plant / burst draw, hits land once per blade (preset damage 12-96 a cast with rehit 6), swarms clean up; FX Studio 3D
  and the game page load with no new errors. Not checked: inside a real battle (no character uses a swarm yet).
- Picked by me (tell me if wrong): preset damage (2 a blade, 4 greatswords, 12 the cage slam) with rehit 6; the swarm
  ignores the 2D blade's own motion / anchor (it opens at the caster / target by formation).
- **Next:** Daniel's verdict in FX Studio 3D (add a preset to an action) and in game; which character gets which swarm.

## Blade hop in 3D (2026-11-29)

- Daniel: "implement the blade hop feature to v3d". His picks: both kinds of blades are hop beacons (FX Studio blade
  effects with Blade hop on + 3D swarm blades with a new "Hop beacons" switch); the chain throws real 3D blades; landing
  at the blade's real 3D spot (planted = beside it on the ground, in the air = mid-air); move3d gets a "blinks onto a hop
  blade" start.
- Done: `v3/js/bladehop3d.js` (beacons, picks, the chain, vanish / land, finisher), eblade3d.js `HopBlade` + `Swarm.beacons`
  + `eb_hop`, fx3d.js `Runner.hopBeacons` / `addHopBlade` + movePlan `start_mode: 'blade'` / `blade_pick`, fighter.js
  (action loops while the chain runs, `hopTick`), realkits.js (`def.hop`, `k.defOf`, hop conditions read the new beacons),
  fxlive.js mv3Start, index.html, FX Studio 3D section "Blade hop chain" + "Hop beacons" + the start option. README
  "Blade hop in 3D".
- Checked headless (Playwright + SwiftShader, Watch hooded_blades v tough): Sword Graveyard plants 16 hop blades, the
  attack_special_2 chain throws them as 3D blades (hits land), blinks and lands behind the target on the next blade, all
  three sources (blink / recall / ground) run, the chain ends and switch_out plays; planted swarm blades (Sky Gate Rain
  with Hop beacons on) are field blades the chain throws; a move3d blade start lands exactly on the blade; conditions
  true; FX Studio 3D loads, the new forms render; no page errors.
- Picked by me (tell me if wrong): a hit on the fighter still cuts the chain like any action (no armour added); the
  thrown blade uses the field blade's own shape / size / colour (2D blades thrown as lances); laser_trail = trail points
  as in 2D (at Hooded Blades' speed 22 / trail 30 the trail is long, ~40 m); a fighter landing mid-air falls with gravity.
- **Next:** Daniel's verdict in game (throw speed / trail length in 3D, whether the chain should have armour).

## Blade burst: hop blades scatter from an explosion (2026-11-29)

- Daniel: "add an explode setting which can trigger the accumulated blades to fly in the opposite direction from the
  explosion". His picks: a setting on the ethereal blade FX, trigger "finisher" = when a blade of that FX reaches its
  destination it explodes THERE; every own hop blade within a radius is blasted away from it; they hit enemies they
  cross, then re-plant or fade (both offered, a dropdown).
- Done: eblade3d.js `eb_burst*` keys (DEF / RANGE / ENUM), `Swarm.arrived`, HopBlade scatter phase (+ re-planted ones are
  field beacons, `vanish`), fx3d.js `Runner.hopBurst` + `burstScan` (2D blade arrival, per-cast counters via `lane.cast`),
  tickSwarms keeps blades added mid-tick (that bug dropped them), FX Studio 3D "Blade burst (finisher)". README "Blade
  hop in 3D" (Blade burst bullet).
- Checked headless (hooded_blades v tough): Sword Graveyard plants 16 swords; a Halo Lances swarm with burst "first"
  lands at the target and blasts 14-16 swords outward, they arc out and re-plant, the field refills (0 -> 11 field
  blades); the 2D path (a Grave sword with burst on, exploding as it plants) does the same; FX Studio 3D rows render on
  2D card blades too; no page errors.
- Picked by me (tell me if wrong): defaults radius 10 m, 28 m/s, 45 % upward, replant 8 s, 6 damage / 8 knockback a
  blade, shake 10; only the caster's own HOP blades scatter (swarm blades need "Hop beacons" on to count); the blast
  itself does no damage (the blades do).
- **Next:** Daniel's verdict in game; which of Hooded Blades' effects gets the burst (no character file changed).

## 3D card blades + speed slash (2026-11-29)

- Daniel: "update the blade lazer to act on a 3D plane instead of its current 2D plane. Update its fx to create blade
  slashes, whereby the speed the weapon is moving would create thicker slashing fx, it can also configure how far the
  slash fx are from the weapon". His picks: (A) the FX Studio blade sprites with a Laser trail (not the hop chain's
  thrown blades), swept ribbon, side offset + gap behind + point along the blade, min / max speed range.
- Done: eblade3d.js `CardBlade` (3D blade + slash ribbon mesh, own shader with the planet bend), fx3d.js `blade3`,
  `bs_*` keys in DEF3D / cfg3d, `Runner.blade3Step` / `blade3Orphans`, bow `inst._z3` read by `w3` / `hits3d`, hop
  beacons use `bs_shape`; FX Studio 3D section "3D blade + slash" (Laser rows hidden for these blades). README "3D card
  blades + speed slash".
- Checked headless (Playwright + SwiftShader, the real Runner with Hooded Blades' Grave sword): a Laser-trail blade is
  a 3D blade, bows ~1.2 m out of the plane and back in at the target, the hit lands, the slash grows to its length and
  runs out when it lodges; three blades at 8 / 15 / 22 px a tick render thin -> thick slashes, gap and side offset
  show; Laser trail 0 / Render card stay cards; FX Studio 3D and the game page load with no page errors.
- Picked by me (tell me if wrong): defaults bow 1.2 m, width 0.06 -> 0.9 m over 10 -> 100 m/s, 70 % up the blade,
  sheet jitter 25 deg, opacity 85 %; the 2D portal / flare extras are not drawn in 3D mode; no character file changed
  (nobody uses a Laser trail yet; Grave swords use a fixed blade angle, so their 3D blades keep that angle).
- **Next:** Daniel's verdict in FX Studio 3D / in game (turn on a Laser trail on a blade effect).

## FX Studio 3D: 3D-only collapsible preset picker + 3D blade presets (2026-11-29)

- Daniel: "is it a preset in the fx list? also, can you remove all the old fx from the selectable fx ... keep them in
  your repository as reference ... only ensure 3d fx are in there, and allow categories to be collapsable". Also:
  **never do any 2D changes for the old version again, only 3D**. His picks: a few 3D blade presets, hide part-3D
  presets too, a pop-out panel, "+ Blank…" left as is.
- Done: eblade3d.js `BLADE3_PRESETS` (Slash Throw, Blade Fan, Thunder Volley, Heavy Cleaver); fxstudio3d.html preset
  `<select>` -> `#presetBtn` + `#presetPanel` (search, `<details>` per family, open state in localStorage), fully-3D
  filter, new family "Blade throws & slashes". No 2D file touched (presets.js unchanged).
- Checked headless: 129 of 216 presets listed in 9 collapsed families, open state remembered, search filters; the four
  blade presets each fly as 3D blades with slashes, every blade hits, all clean up; no page errors.
- **Next:** Daniel's verdict in FX Studio 3D.

## Weapon swing slash (2026-11-29)

- Daniel: what he meant all along by "blade slashes": "slashing motion fx, like when a character swings their blade, a
  visual crescent ... evidencing the swinging of a weapon which games typically use to damage targets with". I had
  built thrown-blade trails instead (my misreading: I only offered him flying-blade options). That work is kept but
  renamed "trail" (FX Studio 3D section "3D blade + trail", family "Blade throws & trails", group "3D blade + trail").
- Plan he OK'd ("go"): held-weapon swing crescent, faster = thicker, distance settings, per action in FX Studio 3D,
  optional hitbox.
- Done: fx3d.js `SWING_DEFAULTS` / `swingCfg` / `weaponSeg` / `swingStep` / `swingHits` (per action `swing3d`),
  eblade3d.js `SwingStroke`, FX Studio 3D section "Weapon swing slash". README "Weapon swing slash".
- Checked headless: a scripted 1 m blade swung through an arc lays a crescent through the fast part only, hits the
  dummy once with knockback along the swing, fades out; lag + out offsets show. Real game (Watch, hooded_blades v
  tough, swing3d injected on attack_normal 1-5, both hands): crescents follow the two swords' real arcs, hits land;
  first run showed map-long streaks from blinks -> fixed (relative swing speed, stroke ends on a > 1.2 m hand jump).
  No page errors. Not changed: any character file (nobody has swing3d on yet).
- Picked by me (tell me if wrong): defaults min swing 4 m/s, width 0.12 -> 0.85 m over 6 -> 30 m/s, lasts 170 ms,
  edge at the tip, accent colour, core 30 %; hits off by default (damage 6 / knockback 6 when on).
- **Next:** Daniel turns it on per action in FX Studio 3D and judges the look in game.

## Swing slash: a colour per weapon (2026-11-29)

- Daniel: "if its set to both weapons, each slash's color can be changed independently of the other". Done: swing3d
  `color_l` (left weapon, empty = same as the right), fx3d.js `Runner.swingRgb` (colour read live per stroke), FX Studio
  3D shows "Colour (right hand)" + "Colour (left hand)" when Hand = both ("Colour" otherwise).
- Checked headless (Watch, hooded_blades v tough, both hands red / green): each sword's crescent in its own colour.

## Swing slash: re-tick (2026-11-29)

- Daniel: "update weapon swing slash damage to have a re-tick setting". His pick: time + per stroke. Done: swing3d
  `rehit_ms` (0 = off) + `rehit_stroke` (fx3d.js `swingCfg` / `swingHits`, stroke `id`, `swHit` now a Map), FX Studio
  3D Damage rows "Re-hit every (ms)" + "Each new stroke hits again". Defaults = once per run (unchanged behaviour).

## Swing slash: copies (2026-12-02)

- Daniel: "multiple of the same slash fx can be created at the same time, able to be scaled up or down on all axis and
  measurements, repositioned to play out at different set locations while still matching the original's movement".
  His picks: "Measured from" dropdown per copy (fighter / target / the original slash); scaled about the hand with size,
  x / y / z stretch, width, length and turn / tilt / roll; per copy delay, own colour + look, own hitbox + damage, and a
  "Hide the original" box.
- Done: swing3d `copies` + `hide_orig` (fx3d.js `SWING_COPY_DEFAULTS` / `swingCopyCfg` / `swingCopySample`, `swingStep` /
  `swingHits` reworked: per-hitbox hit lists), FX Studio 3D copy cards in "Weapon swing slash". README "Weapon swing slash".
- Checked: Node harness on the real runtime (offsets exact, x2 about the grip, stretch + turn, target move, 100 ms delay =
  6 ticks, hidden original draws / hits nothing, own damage 3 vs same 5, strokes pooled after); FX Studio 3D headless
  (hooded_blades attack_normal, 2 copies added through the cards: both hands draw the original + 2 copies, saves into
  swing3d.copies, no page errors). Not checked in the game on Windows yet.
- Picked by me (tell me if wrong): target copies put the fighter's body centre on the target (so a swing reaching 1 m in
  front lands 1 m past the target: use Forward -1); scale / turn axes are always the fighter's right / up / forward; a copy
  added mid-stroke joins from the next stroke; new copies start 1 m forward of the fighter.

## Rig Forge 3D: several moves (presets) on one action (2026-11-29)

- Daniel: "update rig forge timeline to allow for multiple presets to be loaded onto the same action". His picks: chain
  end to end, tweens between them so it flows, labelled blocks you can reorder / remove.
- Done (rigforge3d.html only): library buttons **+ Add after** / **+ Add mirrored after** + **Blend** frames; timeline
  row **Moves** (blocks, Earlier / Later / Remove move); `S.data.segs` saved in pb_rig3d; `segCut` / `segLayout` /
  `segBlocks` re-lay from the action's own keys (absolute values, edits inside a move kept). README "Several moves on
  one action".
- Checked headless (ronin_copy on ual_swordsman.glb): Apply + 2 adds (one mirrored) -> 3 blocks with 6 f blends, 120 f;
  Later swaps two blocks with identical poses at the same spot in each move; Remove closes the gap; Undo brings it back;
  no page errors.
- Picked by me (tell me if wrong): blend default 6 frames, seam ease Smooth, the game length grows at the action's ms a
  frame; plain Apply keeps replacing everything (one block).
- **Next:** Daniel's verdict in Rig Forge 3D.


## Air + dash attacks, fixed Space dash (2026-11-29)

- Daniel: "add new action types that should be auto recognised by the game: attack_air_[] = triggered while in the air
  (attack_air_normal, attack_air_normal_2, attack_air_special, attack_air_dash ...), attack_dash_[] = triggered during a
  dash"; then "update the spacebar movement to only be a fixed distance dash at whichever direction the player wants".
- His picks: dash = the Space snap only (not sprint); [] = the key's slot (normal J with its own chain, special K,
  special_2 L, ultimate I), air + dash together = attack_air_dash_<slot> (falls back air, then dash), `attack_air_dash`
  alone = any key; your keys + the AI automatically; air attacks HANG (no gravity while they play). Space: no WASD =
  forward (facing), distance = a game setting (default 300 px), no random blinks, flyers keep R / F vertical dashes, AI
  snaps unchanged (the juggle catch was not kept).
- Done: `js/airdash.js` (vPick / vCut / airHang), conds3d.js `varInfo` / `varOrder` / `varClips` (+ variants not
  triggerable), realkits.js `k.vars`, combat.js tryAttack / useSkill / fireTrigger, motion.js `snap.dash` / `snap.fixed` /
  `f.dashEnd`, gravity.js hang, input.js Space, Settings "Dash (Space)", Controls text, glbody.js + FX Studio 3D clip
  fallbacks, Rig Forge 3D Spec list, RIG_SPEC + rig_spec.json. README "Air + dash attacks" + "Dash (Space)".
- Picked by me (tell me if wrong): `attack_air` / `attack_dash` alone also mean "any key" (same rule as attack_air_dash);
  a dash counts for 150 ms after it ends (so a J pressed just after still plays the dash attack); the variants' own
  conditions are ignored (they ride on their key / the plain action's triggers); the key's cooldown is shared.
- Also: a melee air attack's lunge stays at the fighter's height unless the target is airborne (fighter.js), else the
  air attack plunged to a ground target in the first frames.
- Checked headless (Playwright + SwiftShader, Ronin (ronin_copy) with test variants added in memory, opponent frozen):
  ground J = attack_normal; jump + J = attack_air_normal, z held at 514 for the whole action, then falls and lands;
  Space with no WASD = a 300 px dash exactly along the facing, never a blink; Space + D = 300 px; J mid-dash =
  attack_dash_normal and the dash is cut; K right after a dash = attack_dash_special; K airborne = attack_air_special;
  Watch fight 25 s: the AI played attack_air_normal x10, attack_air_dash x3, attack_dash_normal x3; no page errors.
  Not checked: FX Studio 3D / Rig Forge 3D pages after the edits (one-line changes), a real authored variant clip.
- **Next:** Daniel makes attack_air_* / attack_dash_* actions (Rig Forge 3D Spec list + FX Studio 3D) and judges them
  and the dash distance in game. Puck has flight on: flyers hold their height anyway (no gravity to hang from).

## Rig Forge 3D actions missing in FX Studio 3D (2026-11-29)

- Daniel: "fx studio is not picking up actions created in rig forge such as transform and attack_dash".
- Cause: Rig Forge 3D's Spec > Create made the clip but wrote no fxkit `timing`; FX Studio 3D and the game
  (realkits.js) only see actions that are in `timing`.
- His picks: fix both sides; locomotion + reactions stay out of the FX list.
- Done: shared list `NON_FX` (locomotion / reactions: idle, run*, walk*, sprint, dodge*, dash, jump*, air*, fall, land,
  turn, fly_*, impact, hit_*, stagger, knockdown, getup, ko) in both tools. Rig Forge 3D Spec > Create now writes FX
  timing for every other spec action (form clips `name@N` excluded). FX Studio 3D on open adds timing (clip length, 60 fps)
  for every own-.glb clip that is an action but has none, marks it "· new" and sets Save •; the game uses it once saved.
- Checked headless (Playwright): ronin_copy's clip-only `defend` shows in the list, 4 frames, Save •, no errors.

## Uninterruptible time per action (2026-11-29)
- Ask: "give each action a setting to set a specific time in which an action cannot be interrupted by another action".
  His picks: X ms from the start; own actions only (hits still cut it); attempts are buffered and fire when free; player + AI.
- Done: FX Studio 3D Actions row "Uninterruptible (ms)" = `action_settings[a].uninterruptible_ms`; README "Uninterruptible time".
- Checked headless (Playwright): normal with a 600 ms lock, K pressed at once -> buffered (lock), special played right after.

## Air attacks as independent attacks (2026-11-30)
- Daniel: "update air attacks so that they are also independent attacks rather than homing movement actions".
  His picks: no auto lunge (play in place, hanging; only their own move3d moves them); own Conditions + own cooldown;
  air only (attack_air_* + attack_air_dash_*), dash attacks unchanged.
- Done: realkits.js (air variants: no lunge, Conditions -> trigger `x:<name>`, `vtrig`), airdash.js (`vAir`,
  `vCooling`, `vStartCd`, `vTrigOk`, `vPick(f, s, ai)` skips cooling ones / returns `{cool}` / leaves conditioned
  ones to their trigger for the AI), combat.js (trigger gate + own cooldown on K / L / I, J chain), input.js (denied
  key shake), conds3d.js `triggerable` (air variants yes, dash no), FX Studio 3D Conditions note. README updated.
- Picked by me (tell me if wrong): a cooling air attack falls through to a less specific air variant, never to the
  plain ground action (key denied / AI waits); an air attack with no Conditions still swaps in for the AI's chain /
  plain triggers as before; cooldown 0 = none.
- Checked headless (Playwright + SwiftShader, ronin_copy with test air variants in memory): air lunge null, dash lunge
  kept; Watch fight: attack_air_special fired by its own trigger only airborne (z 323 / 518), 3.6 s apart with a 3 s
  cooldown; attack_air_normal still from the chain; no page errors. Not checked: a real authored air clip, FX Studio 3D page.

## Style guide + Rig Forge 3D still-pose fix (2026-12-01)

- Rig Forge 3D (PR #446): Spec > Create / + Action failed silently on characters whose clips also key the
  `Armature` / `Mannequin` root node (hooded_blades, pewpew): the still pose now keys bones only; refused names say
  why; failures are rolled back and shown in the status line.
- Daniel: "first understand the type of style and theme I want". Confirmed: fighters become full anime characters
  (ZZZ quality, 2D colour = theme colour), hyper-action + weight, 2.5D cel look, camera = anime director, world mood
  per world. New `v3/STYLE.md` holds this + his references (Ye Shunguang basic-attack string measured: each hit ends in
  the next hit's start pose, moving holds, eases, height changes; Velina's look). Linked from CLAUDE.md and the
  v3-animation skill. Reference footage stays out of the repo (public; ZZZ is all rights reserved).
- **Next:** Daniel re-sends Ye Shunguang's special attack (pacing / intention), then his "first big implementation".

## FX Studio 3D free movement (2026-12-01)

- Daniel: "a movement setting function within FX Studio 3D to make it easier to set up movements that don't involve
  homing in on the target"; then "a flexible and dynamic movement configuration system", forward = toward the target
  locked at the start, presets as foundations: jump up; start in the sky then fall into landing; start in the sky then
  dashes (distance, count, pause between, each dash its own delay); rotation round an adjustable pivot; more.
- Done: `move3d.frame` 'self' + `steps` list (fx3d.js `selfPlan`, `STEP_DEFAULTS`; README "Free movement"), game
  (fxlive.js: runs without a target, blink steps ghost + ring, face `forward`; fighter.js / anim.js treat `forward`
  like `travel`), FX Studio 3D (Measured from, start offsets, Steps window / fit, step cards with up / down /
  duplicate / delete / on-off, 20 presets with Use / + steps, steps-vs-action-length note). Target mode unchanged.
- Checked: planner numbers in Node; Studio headless (hooded_blades attack_normal, Sky dashes preset: 2 step cards,
  body at y 5 -> 2.6 m over 40 ticks, no page errors). Not checked in the game on Windows yet.
- Note: a "landing animation" is the action's own frames: line the fall up with them (or Fit steps + To frame).

## Mountains & valleys: layered ground (2026-12-02)

- Daniel: "update the world studio 3d planet field to have different layers of the ground, with there being large
  mountains or deep valleys". His picks: **real ground** (fighters walk on it), **stepped terraces / strata** look,
  **cliffs block, slopes walk** (AI jumps up, thrown = CLIFF SPLAT), **flat start, features random elsewhere**.
- Done: World Studio 3D section "Mountains & valleys" (`terrain`, 18 settings), `world3d.js` terrain engine (`_buildTerrain`
  / `_th` / `hU` / `hFlat` / `hBase` / `steepU`, displaced + strata-coloured ground, everything stands on it), `renderer.js`
  V / VA lift by `gH`, `planet.js planetTerrain` / `terrBlock` / shot true height / FX heights / camera clearance,
  `combat.js` shot aim by true height, `anim.js` shadow, `fxlive.js` groundY. README "The little planet" (Mountains &
  valleys).
- Checked headless (Playwright + SwiftShader): game + studio load with no errors; Watch fights started at the foot of a
  22 m mountain climb it (cliff blocks + AI jumps seen), fighters always stand on the terrain; studio preview shows the
  terraced mountains and valleys. Planet rebuild ~0.4-0.6 s with terrain (was ~0.15 s).
- Not done / known: melee reach still compares heights over each fighter's own ground (fine within a layer or two);
  ground never dithers out like items (the camera rises over it instead); the AI does not path round mountains (it
  slides along cliffs and jumps up what it can reach).
- **Next:** Daniel's verdict in game + studio (sizes, layer height, how often the camera ends up overhead).


## Hands-on is the core + quick fixes (2026-12-03)

Daniel picked **Hands-on as the core game** (after a gameplay analysis: Commander / Watch stay as modes on Tab). First quick fixes:
- **Chain cancel point**: J during a chain hit starts the next one only once the hit reaches its cancel point; earlier presses
  wait (buffered). Real kits: FX Studio 3D **Chain cancel at (%)** = `action_settings[a].chain_cancel_pct` (default 60 % of the
  action's length; `realkits.js cancelPct`, `combat.js chainReady`, `input.js` J, `main.js` buffered chain). Before, real kits
  have no hit / FX timing in the sim (`hits` / `fx` empty), so the "after the last hit" check read 0 and every mashed J cut the
  attack ~20 ms in. Stand-in kits keep "just after their last hit". Note: a chain hit that lifts the body (move3d) over 8 px
  makes the next J pick the air chain (`attack_air_normal`), as airdash.js says.
- **Direction held through camera cuts** (`input.js readDir`, `dirHold`): while the same WASD keys stay down, a heading jump of
  more than 25 deg between two reads (a cut / whip) is cancelled by an offset, so you keep running the same world way; gradual
  camera swings still steer; new keys / let go = the live camera frame. Lock-on axes unchanged.
- **Parry on right mouse** (Ctrl+Space still works; the in-fight context menu is blocked). HUD key label RMB.
- **Defaults**: control level Hands-on; intent labels + the "Feel vs 2D duel" panel off. Saved settings are moved once
  (`settings.handsOnCore`: Commander -> Hands-on, both overlays off); later choices stay. FIGHT callout: "Your fighter, your moves".

## Real hit timing + tell glint (2026-12-03)

`v3/js/hittime.js` (Daniel's picks: data + measured, a glint on the attacker, 250 ms lead, perfect snap on real contact).
- **Hit moments** (ms into an action): DATA from the character's FX file (damaging effects at `start_frame` x frame ms,
  + `swing_ticks` x 16 for a technique; the weapon swing slash `swing3d` at its start frame; travelling effects = spawn +
  distance / speed), then MEASURED: `fxlive.js fxHit` -> `htNote` learns each real first contact of a body-bound effect
  (merge 80 ms, eased 35 %), saved per character in localStorage `pb3.hittime.v1`. Measured moments replace the data for
  body-bound hits; travelling ones keep data + live distance. Stand-in kits keep `def.hits`.
- `htNext(f, t, lead)` = the next hit of f's action on t within lead ms (body-bound: only while t is in reach; an action that
  moves = move3d / lunge / a dash may close up to 1400 px). `combat.js incoming(f, e, lead=150)` uses it for real kits (AI
  dodges / sidesteps / hops), the HUD Parry / Space keys light up on `htThreat` (a hit on you within the tell time).
- **Tell**: `htTick` (main.js after stepShots): a white-hot cross glint (+ the attacker's colour) on its `WeaponTip_R` (else
  `RightHand`, else body) `settings.tellMs` (250, Settings "Hit timing") before each hit that will reach your fighter; once
  per moment per action. Settings toggle `tellOn`.
- **Perfect snap** = an enemy hit that really reaches you during your Space dash's 160 ms i-frames (`f.perfectUntil`); no
  longer granted at press time. Dashing away early = a plain dodge.
- Measured in a fight vs Puck: after the first hit of each move, every glint's predicted moment matched the real hit to the
  tick. Note: many normals land 80-130 ms after they start (Puck), so the glint can only be as early as the attack's start;
  a full 250 ms warning needs enemy wind-ups (not done).

## Enemy wind-up + cancel windows (2026-12-03)

**Enemy wind-up** (`hittime.js htWindup` / `htWindStep`, Daniel's picks: hold the coil pose, AI attacks on you only):
an AI action aimed at your on-field fighter whose first body-bound hit would land sooner than `settings.tellMs` plays to
halfway to that hit, then HOLDS (`a.wu` = {at tick, left ticks}; `a.freeze` pauses the FX lane, the .glb clip (glbody.js now
also for `A.wu`) and move3d) until the glint has had the full lead, then strikes. `htNext` adds the hold still to come.
Your own attacks, AI vs AI (Watch), shots (their flight gives the lead) and hold actions are not slowed. Settings "Hit
timing" > Enemy wind-up (`windupOn`). Also: the tell now glints EVERY hit moment due within the lead (was only the nearest),
moving actions (move3d / lunge / dash) count up to 1400 px away and 3000 px height apart, and learning is per BEAT (a landed
hit less than 80 ms after the action's last one is the same beat), so a weapon swing slash's later strokes are learned too.
Measured (headless fights): vs Puck 14 / 16 hit beats glinted within 2 ticks (the 2 = first uses), every lead 240-250 ms;
vs Hooded Blades 18 / 25 within 2 ticks, 20 within 64 ms (4 first uses; its air special's timing varies by ~30-50 ms per use).

**Cancel windows** (`combat.js CANCEL_DEFAULTS` / `cancelOk` / `cancelOpenFor`, Daniel's picks: per action, safe defaults,
you and the AI): what may cut a chain hit (kind normal) short. FX Studio 3D rows "Cancel: Dash / Jump / Specials from (%)"
+ "on hit" = `action_settings[a].cancel = {dash|jump|skill: {from_pct, on_hit}}` (realkits.js `def.cancel`). A route opens
once the action has played from_pct % of its length, or at once after it landed a hit (on_hit). Defaults: dash 0 %, jump
50 %, specials + ultimate (K / L / I) 70 %, all on hit. Checks: `input.js` Space / R, `useSkill`, AI sidestep (`autoReact`,
dash route), AI jump (`aiJump`, jump route). A press before the window waits in the input buffer and fires the tick it opens
(`main.js` retries on `cancelOpenFor`), within the usual 400 ms buffer. Tested: K pressed 48 ms into a 500 ms whiff fired at
352 ms, R at 256 ms, Space at once; a landed hit at 144 ms opened K at once.

## Stagger bar, daze + finisher (2026-12-03)

`v3/js/stagger.js` (Daniel's picks: fills from hits by weight + perfect parry / snap + combo / counter bonus + specials;
break = dazed + finisher; everyone has a bar; drains after 2 s, slowly).
- Fill: each landed hit `STG_GAIN` by weight (L 5 / M 9 / H 14 / B 20 of a 100 bar), x1.5 juggle combo or parry counter
  window, x1.5 specials, x2 ultimate; blocked / normal-parried x0.5; a held beam's repeat hits x0.2 (`combat.js damage` ->
  `stgHit`). Perfect parry (parry.js, melee) / perfect snap (`perfect`) -> `stgPerfect`: 25 % of the ATTACKER's bar.
- Drain: nothing added for 2 s -> 15 % of the bar / s (`stgTick`, from `updFighter`).
- Break: dazed 3 s = a stun of kind `daze` kept standing by `stgTick` (body clip `stagger`, falls back to `hit_heavy`;
  `air` while thrown), no parrying (player or AI roll), +30 % damage taken, no combo cap (combo.js). Gold stars circle the
  head (`stgDraw`). Callout BREAK / STAGGERED. Stats + results: Breaks.
- Finisher: an ultimate started on a dazed target (`stgFinisher` from `startAct`, you or the AI): FINISHER callout, slow-mo,
  flash, the daze stretched over it (up to 2.5 s + 0.3 s), its hits x1.5 (`stgFinMul`).
- Settings group "Stagger" (`stagOn`, `stagDelayMs`, `stagDrainPct`, `stagDazeMs`, `stagTakenPct`, `stagPerfectPct`,
  `stagFinisherPct`); per character in FX Studio 3D's Character section = fxkit `stagger` {max_pct (bar size, 100 =
  normal), delay_ms, drain_pct, daze_ms} (0 = the global; `build_kits.py` packs `stagger`). HUD: a thin gold bar under
  each HP bar (white pulsing while dazed).
- Chain fix found while testing: the 60 % chain cancel could cut an attack before its strike (ronin_copy's attack_normal
  strikes at ~470 ms of 500), so mashing J never landed. `chainReady` now never opens before the action's last hit moment
  (`htMoments`, data or measured) + one tick.
- Tested (headless): mashing J on a stand dummy dazed it, the ultimate then played as a finisher (1,135 damage) with the
  daze stretched; perfect parry = +25 on the attacker's bar; a dazed hit 30 -> 39 (+30 %); a dazed fighter cannot parry;
  drain 50 -> 35 in 1 s.

## Hit sounds + gamepad (2026-12-03)

`v3/js/sfx.js` + `v3/js/pad.js` (Daniel's picks: synthesized sound, no files; hits + impacts, movement, attacks + FX (no UI
sounds); gamepad "action layout"; Master + Effects volume + on / off).
- Sound: Web Audio, every sound built from filtered noise + oscillators (`SND.*`). AudioContext starts on the first key /
  mouse / touch / pad button (`sfxInit`). Placed from the camera (`sfxOut`): quieter, low-passed and panned with distance.
  Hit-stop hits (`SND.hit(..., big)`) get the loudest layer. Voice cap `SFX.MAXV` 28. Hooks: combat.js `damage` (hit /
  block, held-beam repeats every 6th tick), old parry path, `perfect` (snap), `ko`, `shoot`; parry.js normal / perfect;
  stagger.js break / finisher; fighter.js ground / wall splat; motion.js `snapTo` (dash > 120 px / blink; AI quieter);
  gravity.js jump / landing (falls faster than 350); hittime.js tell glint; forms3d.js transform; `sfxTick` (main.js
  simTick after htTick) = strike whooshes on each hit moment (`htMoments`) + Lv3 rush. Settings "Sound": `sfxOn`,
  `sfxMaster`, `sfxVol` (squared to gain).
- Gamepad (standard mapping): buttons are sent as the matching keys (`PAD_MAP`) to the focused element, so buffer / holds /
  cancel windows / menus are the same as the keyboard. Sending them to `window` itself broke Start: the pause menu's
  window listener saw the same Escape that opened it. A jump · B dash · X J · Y K · RB L · RT I · LB parry (Ctrl+Space) · LT
  held lock-on (T on press / release) · D-pad up G, down F, left / right Q / E · View C · Start Esc. Left stick ->
  `readDir` (`padDir`; `inputMag` = push depth scales the player's drift in fighter.js; `dirHold` mask 16 + 45 deg
  sector). L3 = sprint Lv2, double-click (`SPRINT.tapMs`) Lv3, until the stick centres (`padSprintLv` in sprint.js
  `playerLv`). Right stick = orbit (`padCamApply` in camera.js `camStep` before shake; eases back after 2 s); locked on in
  Training a flick switches dummy (`padLockSwitch`). Menus: D-pad / stick arrows (repeat), A clicks the focused button,
  B / Start back. Rumble on hits you deal / take (`padRumble`). Settings "Gamepad": `padDead`, `padCamSens`,
  `padInvertY`, `padRumble`. Controls screen lists the layout.
- Tested (headless, mocked `navigator.getGamepads`): full stick moved ~2x as far as a 45 % push; L3 -> Lv2; A jumped;
  LT locked / released; right stick orbited; X attacked; Start paused, D-pad moved menu focus; rumble fired; a watched
  fight played dash / swing / hit / parry / KO / land sounds with no errors.

## Clashes + beam struggles (2026-12-03)

Battle overhaul idea #1 (of the top-10 list: 1 clashes, 2 daze -> team chain attack, 3 assists, 4 energy meter + EX + flash cancel,
5 style rank + directional moves, 6 dodge counter, 7 AI that reads you, 8 guard bar / defend types from the character data,
9 the planet as a weapon, 10 climax phase + adaptive music). Daniel's picks: all four kinds (melee, slash FX, shots, beams);
melee = timing press; beams = mash, winner overwhelms; a cooldown between clashes. `v3/js/clash3d.js`, README "Clashes + beam
struggles". Hooks: `main.js` / `training.js` (`clashTick` before the fighters, `clashPin` after them, `clashAfterFx` after the
FX), `fighter.js` (`clashHoldStep` holds the action, no hold attacks while locked), `combat.js` (`actLocked` + `damage`
blocked while locked), `input.js` (`clashPress` takes J / parry / K first), `glbody.js` (clip frozen on `A.clash`), `sfx.js`
(`SND.clash`, `SND.grind`), Settings "Clashes", Controls, results "Clashes won".
Tested (headless): watched fights 6 melee locks / 2 min (ronin_copy, hooded_blades vs tough), shooter fights 5 shot clashes;
pressing 3 ticks after the flash won (counter window on, loser staggered + stagger), pressing early lost, no press lost at the
AI's reaction (320 ms); Puck vs Puck special beams struggled (real camera), mashing J overwhelmed (+12 % max HP, launch).
**Next:** Daniel's verdict in game (frequency, flash timing, AI reaction, mash strength).

## Energy meter (2026-12-03)

Battle overhaul idea #4. Daniel's picks: earn from hits, skill moments, damage taken AND a trickle; spend on EX specials, the
ultimate (full meter REPLACES its cooldown), flash cancel and break free; EX = the character's own `attack_special_ex` /
`attack_special_2_ex`, else the special boosted; 3 bars (EX / flash / break 1 bar each, ultimate all); Shift+K / L = EX,
Shift+Space = flash cancel, or break free while stunned; the AI uses all of it. `v3/js/energy.js`, README "Energy meter".
Hooks: `combat.js` (`startAct` -> `enStart` / `enMark`, `damage` -> `enDmgMul` + `enHit`, `useSkill` / `realTriggers` /
`tryAttack` ultimate gate), `stagger.js stgPerfect` -> `enSkill`, `input.js` (Shift keys -> ExK / ExL / Flash), `pad.js` (R3
held = Shift), `hud.js` + `index.html` + `css/game.css` (meter `.enb`), `main.js` / `training.js` (`enTick`), `realkits.js`
(`k.ex`), `conds3d.js` NONTRIG, `glbody.js` fallbacks, `rig_spec.json` / RIG_SPEC.md / Rig Forge 3D spec list (the 2 EX
actions). No character has an EX action yet: every EX is the boosted special for now.
Tested (headless): I with an empty meter refused, full -> played and emptied; Shift+K with 150 -> boosted EX (x1.4, armour 2,
cooldown set, 50 left); Shift+Space cut a J at once (time-slow); Shift+Space stunned -> broke free (iframes, attacker
staggered), with no energy refused. Watched 150 s (ronin_copy vs tough): meters filled / emptied, 6 EX, 14 flash cancels, 12
break frees, 1 ultimate; tough sat on a full meter (its ultimate's conditions rarely hold). No errors.
**Next:** Daniel's verdict (gain rates, costs, how often the AI breaks free).

## Team chain attack (2026-12-04)

Battle overhaul idea #2. Daniel's picks: every break you cause opens the prompt; partners LEAVE again after their strike (your
fighter stays and finishes); the strike = the character's own new `chain_attack` action, else `switch_in`; up to 2 cut-ins
then the finisher; pick with Q / E; the finisher still needs a full meter; the AI chains too; no pick = the chain ends, the
daze runs on. `v3/js/chain3d.js`, README "Team chain attack". New optional action `chain_attack` in `rig_spec.json` /
RIG_SPEC.md / Rig Forge 3D's spec list (no character has one yet: every cut-in plays its `switch_in`, or the stand-in slash
for a character without one, e.g. thear_copy).
Tested (headless): you: break -> Q (Hooded Blades cut in, struck, left, Ronin back) -> E (Puck) -> FINISHER prompt -> I =
ultimate as a finisher, meter emptied, daze held throughout; a late E after the window = a normal tag. AI breaking you: it
picked the healthiest partner, then the other, after its reaction delay. No errors.
**Next:** Daniel's verdict in game (window length, slow-mo, cut-in placement, damage). Next ideas on the list: #3 assists,
#7 AI that reads you.

## Character select (2026-12-04)

Daniel: "the character selection is very stiff and narrow, add a better ui with user optimization at the heart of it". His
picks: portrait grid; the fighter standing on the side in its idle clip (live 3D, own renderer = approach A); every move with
a unique icon + hover tooltip (description, cooldown, damage); fewer clicks, full pad / keyboard, info at a glance, saved
presets; descriptions + icons automatic now, editable in FX Studio 3D (SVG glyphs). Spec
`docs/superpowers/specs/2026-12-04-v3-character-select-design.md`, plan `docs/superpowers/plans/2026-12-04-v3-character-select.md`,
README "Screens". Files: `js/movedesc.js`, `js/moveicons.js`, `js/teamview.js` (new), `menus.js` (teams screen), `pad.js`
(teams-only buttons + right stick), `settings.js` (`teamPresets`), `css/game.css` (`.sel*`), `tools/fxstudio3d.html`
(Description + Icon rows), `tools/test_movedesc.js`.
My calls: picking jumps to the next EMPTY slot; right-click = enemy's next slot; the showcase stays on the last fighter
hovered (going back to the active slot on leaving the grid made the moves unreachable with the mouse); idle bodies are
centred on their hips (hooded_blades' and sync's idle stand off the origin).
Tested (headless Chromium, 1920x1080 + 1280x720): 6 picks by mouse, right-click, keyboard arrows + Enter + Delete, a move
tooltip, preset save / load, Fight starts with the chosen teams and the preview's GL context is freed; FX Studio 3D Description
/ Icon write and clear the fields. No errors. Not tested on a real gamepad.
Change (Daniel 2026-12-04): the showcase (info, moves, 3D) changes ONLY on a click (card or filled slot; Enter / pad A);
hovering or moving keyboard focus over cards / slots changes nothing. Move icons still show their tooltip on hover / focus.
**Next:** Daniel's verdict in game; write descriptions / pick icons per move in FX Studio 3D where the auto text is weak
(many actions are still named "Attack Special" etc. because their FX have no damaging effect to name them).

## Steady camera (2026-12-04)

Daniel: "The cinematography of the camera is too rocky and makes it extremely difficult to keep track of your character ...
keep the player's fighter in frame and unobstructed ... without the shaky rocky fast movements". His picks: smooth & subtle
shake, keep the cuts / takeover shots but calmer, fall back to the over-the-shoulder shot when your fighter leaves the frame,
responsive follow. `js/camera.js` (steadyAxis / camDamp / keepStep / keepAim / shakeApply), `js/cinecam.js`, `js/actcam.js`
(`gameShot` optional steadied heading), `js/settings.js` (+ a one-time move of saved camera settings to the calmer values,
flag `steadyCam`), `js/menus.js` (Settings group "Steady camera"), README "Steady camera".
Causes found: shake = random position jolts every frame (up to ~1 m); the shot heading = the raw fighter -> opponent line
(spins when they circle / pass through each other); Dynamic snapped to a random angle every 2.4-4.8 s (incl. reverse / low);
Cinematic hard cut 55 % of shot changes and its look point sprang round fast; nothing checked your fighter was in frame.
Tested (headless, Watch AI vs AI, 25-30 s per run, ~16 fps SwiftShader; runs vary a lot, AI fights differ): view turn
speed 95th percentile shoulder 422 -> 150-215 deg/s, Dynamic 265 -> 160-235, Cinematic 310-540 -> 180-340; worst single
frames still reach ~650-1700 deg/s (tag-ins, deliberate cuts, tracking glide-backs); your fighter's chest inside 80 % of the
screen: shoulder 77 -> 90-95 %, Dynamic 92 -> 94-96 %, Cinematic 74-81 -> 90-96 %; training 99.7 %. Settings screen + FX
Studio 3D load with no errors. Not measured on a real GPU / at 60 fps.
**Next:** Daniel's verdict in game (smoothing, turn limit, shake, safe zone); the lock-on and pad orbit were left as they were.

## Ronin (ronin_copy): swing slashes on every normal + ice theme (2026-12-04)

- Daniel: "update ronin_copy's attack_normals and attack_air_normals with weapon swing slash fx + damage = 30 per slash.
  then add ice effects to his character's fighting theme". His picks: every stroke hits (30 each), whole action for the
  new ones, and all four ice parts (icy slash colours, frost burst on hits, his other FX recoloured, a frost trail copy).
- Done (`characters/ronin_copy/ronin_copy.fxkit.json`): `swing3d` on attack_normal, _2, _3, _4 and attack_air_normal, _2,
  _3, _4 = his attack_normal slash (right hand, min 12.5 m/s, edge 150 %, out 0.48 m, width 0.46 -> 4 m, glow, 190 ms)
  with damage 30, `rehit_stroke` on, colour #7fe0ff, inner shade 45 %, burst frost (#a8ecff); the 7 new ones run frames
  0..-1 (attack_normal keeps his 3..10 and his switched-off test copy). Each has a frost trail copy (from the slash,
  0.12 m out, 0.06 m off the plane, 0.18 m behind, width 55 %, length 145 %, 35 ms late, #e6faff, 55 %, glow, no hits).
  All 17 effects recoloured to frost gradients (white / pale ice -> ice cyan / deep ice blue; the ultimate's
  differently tinted copies keep their own light / dark split, in blues).
- New in the runtime: swing slash `burst` (README "Weapon swing slash", Burst on hit).
- Checked headless (Watch, ronin_copy v tough, 60 s): swing hits deal 30 (N1, attack_normal_4), frost bursts fire on
  landed hits, slashes draw icy, no page errors; a burst spawned on the ground and one high in the air both draw. Not
  seen in that run: the air normals (the AI did not jump-attack). Not checked on Windows.
- Picked by me (tell me if wrong): the exact ice colours, the trail copy's offsets, burst size 100 %.

## Ronin (ronin_copy): uninterruptible time on the string hits (2026-12-05)

- Daniel: uninterruptible ~0.5 s after each damaging hit, before the next attack can cut in; presses buffered (as the
  game already does); NOT on the string's last attack (attack_normal_4, attack_air_normal_4: they play out).
- Done (`action_settings[a].uninterruptible_ms` = last landed hit + 500 ms): attack_normal 612 (of 693 ms),
  attack_normal_2 1108 (of 900 = the whole action), attack_normal_3 724 (of 900), attack_air_normal 788 (of 900),
  attack_air_normal_2 900 (whole), attack_air_normal_3 724 (of 1000).
- Hit times measured headless (Hands-on so the AI stays out, each action started by hand with the dummy held 70 game px in
  front, air ones with both held 300 up; swing slash + FX hits logged at the action's own clock): landed hits at 112 /
  608 / 224 ms (ground 1-3) and 288 / 400 / 224 ms (air 1-3, latest of two runs). Later strokes of the swing slash
  (active almost to each action's end) missed a dummy standing in front, so they don't count; a target elsewhere can be
  hit later than these.

## Blademaster: katana -> nodachi -> greatsword in one string (2026-12-05, merged PR #474, Daniel approved)

- Daniel: "using the katana, nodachi and greatsword animation variations make a swift, lethal and powerful blademaster;
  ZZZ look, each attack flows into the next like one long choreography; swaps in movement and style, edgy, sharp lines".
  His picks: NEW fighter (`characters/blademaster/`), "stitch + reduce" from the imported packs, weapon swaps INSIDE one
  string (N1-2 katana, N3-4 nodachi, N5 greatsword), this round = attack_normal string, attack_special, ultimate.
- v1 (PR 474): five pack hits stitched. Daniel: "I like how the normal attack string came out", then sent four ZZZ
  references (STYLE.md "four basic strings / an ultimate") and asked for every weak point fixed, to at least 9/10.
- v2 (this): measured v1 against the references: N1-N4 all on the ground at one height, torso lean 17-32 deg mean,
  25-35 % of frames near-still (pack recover-to-guard), swaps that popped, a guard-stance ending, N2 hitting 83 ms in,
  19 hard audit faults (from the packs), not in the game. Done (`v3/tools/blademaster/gen_blademaster.py`):
  - new segments so the height changes every hit: N1 Katana Combo 02 hit 1 from the crouched iai-ready pose, N2 Katana
    Dash Air Attack (dash, dip, leaping rising cut), N3 Nodachi Combo 02 hit 2 (swap, long low sweep), N4 Nodachi Run
    Attack 01 (leaping overhead slam into a lunge with the hips 0.47 m off the floor), N5 Great Sword Combo 01 from
    1.1 s (swap, heave, leap, diving slam, planted) + Idle_to_Idle_Combat + Idle_Combat (blade swung onto the shoulder,
    moving hold);
  - seams: wind-up kept (>= 0.22 s before the next strike), follow-through kept (>= 0.22 s after the last), cross-fade
    0.14-0.26 s by the pose gap;
  - style pass: `warp` (slow frames x1.8 = dead time cut, 8 frames into a strike x1.35 = snap, 6 after x0.8 = the cut
    lingers), `accent` (chest coils 12 deg back before a strike, crunches 14 deg into it and whips 10 deg through,
    Spine1 + Spine2), `place_swaps` (swap on the fastest blade frame <= 0.3 s after the seam, one 360 deg twirl round the
    forearm through it, the direction that misses the body);
  - `clean` (physics): knees / elbows clamped to the mocap hinge range, the blade turned out of the body (smoothed, then
    per frame), feet lifted out of the floor; fixed frames kept as key poses and the tween between keys re-checked;
  - idle (Nodachi combat idle, loop closed on the best frame) + run (Nodachi in-place combat run): V3 drops the shared
    body's idle / run for a character with clips.
  - Audit: 0 hard faults in all 7 clips (v1: 19, all from the packs).
- v3 (Daniel: "do the N1 draw and the deeper lunges"):
  - N1 = Katana Combo 01 hit 1 (the real iai: coil with the blade at the hip, the draw, a deep lunge HELD at full
    reach), opened by a 0.2 s held coil (the same pose sinking 4 cm on leg IK), the draw's arc slowed x0.6 for 3 frames
    so it reads; `exaggerate` pushes shoulder / arm / chest 1.3x further from the coil pose (no visible change on this
    source: kept for other draws). Reach 1.48 m at the lunge (v2: the pack's iai flick held full reach 2-3 frames).
  - deeper lunges (`deepen`): the hips sink up to 0.22 m (never below 0.44 m) round every grounded strike AND while the
    blade is held out (reach > 1.0 m), feet planted by two-bone leg IK that keeps each knee's bend plane (a minimal
    thigh turn bent knees sideways). Hips now reach 0.44 m in N1 / N3 / N5 (v2: N1 0.58). Chest crunch 14 -> 20 deg.
  - one target line: seams are matched in the target frame (pack +Z = toward the target) and B is no longer turned to
    A's hips, so every clip faces the target (v2 re-zeroed each clip by its hips: a side-on iai coil cut sideways, and
    the target line drifted 104 deg by N4 = a ~200 deg whip into N5 in game). Boundary headings now match exactly.
  - game: `chain_cancel_pct` per normal (after the last real strike + 0.12 s, 35-80 %; finisher 85 % so the plant +
    shoulder rest play out) and the lock capped at 60 % of the action (v3's N1 was locked past its own end, so J never
    chained). Checked headless (Hands-on, J mashed, passive dummy): N1..N5 loop, katana -> nodachi -> greatsword ->
    katana swaps all fire, 0 errors. Audit: 0 hard faults.
- In the game: `v3/tools/blademaster/make_kit.py` writes `character.json` + `blademaster.fxkit.json` (timing = clip
  lengths, `swing3d` weapon swing slash per normal in the held weapon's colour: katana #29f0ff, nodachi #ff2e88,
  greatsword #ffaa1a, damage 22 / 20 / 30 / 26 / 48 per stroke, rehit per stroke, uninterruptible to 0.26-0.3 s after the
  last strike except the finisher). `build_kits.py` now packs a kit whose only damage is a swing slash. `glbody.js`
  glbSwap: `pb_body.wrest` (resting weapon) + the materialise effect (the new weapon grows out of the fist in 0.14 s,
  white-hot cooling; also when a string ends on another weapon). Checked headless (Watch, blademaster v tough x3, 36 s
  twice): no errors, swing hits deal damage, the katana -> nodachi swap fires mid attack_normal_3.
- Review: `bash v3/tools/blademaster/review/go.sh <tag>` (now with blade arc trails + the materialise).
- NOT done: ultimate (next), secondary motion (hair / coat: the placeholder body has none), no
  swap FX burst beyond the materialise. Rig Forge 3D / FX Studio 3D previews do not play the swaps (game only).
- Picked by me (tell me if wrong): every segment above, the style-pass numbers, damages, colours, nodachi 1.45 m,
  greatsword 1.35 m, key tolerance 7 / 16 cm (18-65 keys per clip).

## Impact FX (2026-12-06)

- Daniel asked for 10 configurable environmental impact FX. He picked: 1 directional dust blast, 2 ground shockwave
  ring, 3 sky eruption, 4 upheaval crater (stacked tilted slabs), 5 glowing fissure cracks, and 6-10 = different kinds of
  explosion (fireball mushroom, implosion -> detonation, shrapnel burst, chain blast line, energy dome). They live in
  "Both" studios. Dust / smoke direction modes: away from the hit, all round, fixed angle / wind. Look: anime (cel + ink).
- `v3/js/impact3d.js` = runtime + schema (adds World Studio sections `impactfx` + `ifx_<kind>`; new field type `pick`,
  merged by `world3d.js merge`). `v3/js/impactlive.js` = game hooks (`impactEvent`, `imp3Start`). FX Studio 3D section
  "Ground impact FX" = `action_settings[a].impact3d`. README "Impact FX".
- Checked headless: all 10 render (contact sheet), World Studio click-to-test, FX Studio panel + preview (ronin), a fight
  with every world event fired: no console errors.
- Picked by me (tell me if wrong): which FX each world event fires by default (splat = upheaval + eruption + shock ring,
  landing = shock ring + dust blast, heavy hit = dust blast, K.O. = fireball + upheaval, FX impact = energy dome + fissure,
  break = shrapnel + dust blast, slide = dust blast), every default number, per-action impacts ignore the world's master
  on / off (only its wind and "most at once"). Big FX near the over-the-shoulder camera can still fill the view: inked pieces that would swallow
  the camera are skipped (impactlive.js impStep sets sys.cam), but FX are not in the clear-sight-line fade.

### attack_special "Arsenal Answer" (2026-12-05, merged PR #475, Daniel: "merge and publish", "well done")
- Daniel: researched kits, picked #1 of 7 ideas: K plays the version of the WEAPON IN HAND (until it swaps back):
  katana = parry counter, "hold while K is held"; nodachi = "rising launch to knock the enemy into the air to begin air
  combos" (this round: launch + jump chase; air-combo clips later); greatsword = "horizontal sweep that launches a
  crescent blade wave that drags the enemy, knocking them back as far as the wave goes" (dropped at wave end, 8 m cap,
  slammed into walls / pillars in the way).
- Clips (gen_blademaster.py STRINGS sp_*): attack_special = Katana Block_Combat Parry_Combat_R (high guard, stance frame
  0.28 s = pb_body.stance); attack_special_counter = Katana Parry_Counter_Attack_R from 0.10 s (turn, passing cut at
  0.15 s into a low zanshin, flourish to the raised blade; 1.87 s; the flourish deals nothing); attack_special_nodachi =
  Nodachi Attack_Up_Floor_To_Air_02 to 0.72 s (rising cut at 0.35 s, pb_body.rise: the body really rises ~3 m);
  attack_special_greatsword = Great Sword Combo_Attack_04_01 (from the shoulder rest = N5's ending, 467 deg spin sweep at
  waist height at 0.2 s, long follow-through, back on the shoulder; 1.43 s). Audit: 0 hard faults.
- Kit (make_kit.py specials): attack_special by_weapon {nodachi, greatsword} + stance3d (max 1.5 s, counter within
  280 px, AI holds while an enemy is within 330 px), cooldown 2.6 s shared; counter 64 dmg (x1.5 counter window);
  launcher 34 dmg, knockback 15 at 62 deg up (target apex ~3.5 m, he meets it ~0.7 s in, ~1.2 m apart); sweep 30 dmg +
  the Drag wave effect (crescent_drag, 16 dmg, ~12 m/s, carry 8 m, slam 20).
- New runtime (README "Weapon variants, stance actions, rise clips, carry"): stance.js (new), realkits by_weapon /
  stance3d, combat.js startAct, fighter.js, parry.js (stance counter on melee AND FX parries), glbody.js rise,
  gravity.js, fxlive.js carry, fx3d.js swing kb_elev_deg / kb_angle_deg + lane.noAim, FX Studio 3D "Knocked up / turn".
- Checked headless: K in N3 = launcher, K in N5 = drag wave, else stance; stance holds while K is down, releases on
  key-up; Tough's punches into the stance are parried (0 damage) and the counter lands (96 dmg) every run; launcher
  lifts the dummy ~3.5 m and him ~3 m; the wave carries the dummy along a straight line and drops / slams it. 0 errors.
- Picked by me (tell me if wrong): every clip above, damages, 2.6 s cooldown, stance numbers, the wave look / speed,
  launch angle. Known: the stance guard is a still hold (the clip stands on one frame), the jump chase relies on J /
  the AI's jump after it (no air-combo clips yet), by_weapon / stance3d / carry have no FX Studio 3D UI yet.
- Daniel has NOT yet tuned the numbers in "Picked by me" (he merged as is): treat them as defaults, change on request.

### Blademaster: next agent, start here
- State: `main` has the normal string (N1-N5) + attack_special (3 weapon versions + counter). Clips: attack_normal ..
  _5, attack_special, attack_special_counter, attack_special_nodachi, attack_special_greatsword, idle, run.
- Next task Daniel asked for: the **ultimate**. Nothing decided yet. Ask first with pop-up questions (CLAUDE.md +
  `.claude/skills/v3-animation`): what the move is, which weapons, length, FX. Unconfirmed earlier idea: all three
  weapons, Severian pacing (slow moving draw -> flurry -> swaps -> finisher), ending on an iai sheathe (the packs have
  NO sheathe clip: hand-key it, or find one). Candidate pack moves: Katana Attack_Speed_Katana (start / loop / end),
  Nodachi Ultimate_Attack (start / loop / end) / Combo_Attack_Wave / Skill_01..06, Great Sword Tornado_Attack
  (start / loop / end) / Air_to_Floor. Pack clip names: list them from the .glb (see gen_blademaster.py Pack) or
  `characters/ual_swordsman/packs/*.glb` animations.
- Other open items Daniel may ask for: air-combo clips after the launcher (attack_air_normal string, airdash.js names);
  a moving (not frozen) stance hold; FX Studio 3D UI for by_weapon / stance3d / carry; nicer drag-wave look; the
  ultimate's FX (STYLE.md Ye Shunguang lessons: FX keyed to body beats, glint -> bloom -> hit-stop).
- How to build: add a STRINGS entry in `v3/tools/blademaster/gen_blademaster.py` (segments = pack, clip, weapon,
  t0, t1, action; one-segment strings for single moves; `stance` / `rise` markers), run it (~45 s, needs numpy;
  `--sheet DIR` for stick-figure sheets, needs matplotlib), then `python v3/tools/blademaster/make_kit.py` (add the
  action's settings there; it OVERWRITES character.json + the fxkit, so FX Studio 3D edits to blademaster are lost:
  port them into make_kit.py first), then `python v3/tools/build_kits.py` (gitignored data/*.gen.js for local tests).
- Gates: `python v3/tools/anim_audit.py characters/blademaster/blademaster.glb` (exit 0 = no hard faults);
  review GIF `bash v3/tools/blademaster/review/go.sh <tag> attack_normal_5,ultimate` (out/ gitignored); show Daniel
  key stills / the GIF with an honest /10 and the three review questions BEFORE merging; merge only on his OK.
- Headless game test recipe (Playwright, chromium args `--use-gl=swiftshader --enable-webgl --ignore-gpu-blocklist
  --allow-file-access-from-files`, open `file://.../v3/index.html`, wait for `KITS.blademaster`):
  Battle: `settings.teams=[['blademaster',x3],['tough',x3]];level='handson';begin()`; Training (passive dummy):
  `settings.training={fighter:'blademaster',dummies:[{x,y,z:0,beh:'stand',kit:'tough'}]};trainBegin()`. Log per SIM
  tick by wrapping the global `fxTick` (RAF timing in headless is not sim time); wait on `tick`, not wall time. To test a
  K mid-string: `startAct(f,f.k.normals[i],'normal','normal')`, wait, then `endAct(f);useSkill(f,'special')` in one
  evaluate (the weapon is still in hand). Training refills dummy HP: read the MIN hp. Planet scenery can slam / block.

### Ultimate: rough drafts from Daniel's storyboard (2026-12-05, NOT built, waiting for his pick)
- Daniel's draft (UNTITLED.pptx, 2 slides, ink colours: katana green, nodachi grey, greatsword blue, him red, target
  purple): the 3 swords appear as beams of light and settle at his right (katana left, greatsword middle, nodachi
  right); he reaches across his chest for the katana, steps back (right foot) into a stance with the blade up at the
  target, flashes THROUGH the target (one cut), lands past it in a held low stance, rises turning left, the katana goes
  back to light and the light reveals the nodachi as his left shoulder comes round, into a horizontal sweep. Roles:
  katana = the classic one-slash kill, nodachi = rapid slashes in quick succession, greatsword = overwhelming power.
- `v3/tools/blademaster/previz/` (out/ gitignored): `bash go.sh <version>` -> `out/<version>.gif` (q3/4 + side +
  timeline). Stitches pack clips (gen_blademaster seams + warp only, no physics / key pass) with per-segment turns
  (`yaw`), flash steps (`flash`), blinks round the target (`place`), travel fitted to the target (`reach`), lifts
  (`lift`); stand-in target, floating light swords, light swaps, rough FX. Draft only: not the shipped clip.
- Three completions drafted, same opening: A "Meteorfall" (nodachi advancing storm + flurry + rising launch,
  greatsword diving meteor slam), B "Tempest" (nodachi blink passes crossing the target at new angles, greatsword
  vortex that drags it round and hurls it out), C "Last Word" (nodachi crescent-wave barrage, greatsword launch +
  guillotine from the air, katana back for a slow sheathe: every cut opens on the click).
- Next: Daniel picks / mixes, then build it properly in gen_blademaster.py STRINGS (style + physics pass, audit).
- Daniel's pick (2026-12-05): version D "Daniel's mix" (`go.sh D_mix`): katana flash cut as drafted -> the turn becomes a
  BACKWARDS RISING slash (A's knock-up) instead of the horizontal sweep -> B's blink passes crossing the target IN THE
  AIR -> A's meteor dive cuts through it, the target is NOT dragged down -> he lands (crater + shockwave), 1 s later C's
  slash burst on the still-airborne target -> it drops; greatsword on the shoulder. Previz fix: a segment keeps its
  follow-through (>= 0.18 s after its last strike), a blink plays the previous pass to its end.
- Daniel 2026-12-05 (D, greatsword): NOT a limp fall toward the target. He rises to the top with the greatsword cocked
  back over his shoulder, hangs there ~0.5 s slightly ABOVE the target (feet about its head height, ~1.1 m beside it),
  then an explosive dive slash straight down past it (top to floor in ~0.2 s), crater on landing. Previz: segment
  option `hang` (hold one frame, the lift drifts it), a2fS -> a2fE (the falling loop dropped).
- APPROVED (Daniel 2026-12-05: "That's perfect. nicely done!"): version D (`bash v3/tools/blademaster/previz/go.sh D_mix`)
  is the Blademaster ultimate design. Next: build it for real in gen_blademaster.py STRINGS (style + physics pass,
  secondary motion in the air hold, audit 0 hard faults), then make_kit.py (ultimate settings, damage, FX: summon beams,
  light swaps, flash streaks, blink passes, the dive streak + crater, the slash burst), review GIF before merging.
- Build decisions (Daniel 2026-12-05, pop-ups): trigger only with the target within **14 m** (AI and key press);
  **invulnerable** for the whole ultimate; slashes hurt the **main target + anyone in a slash**, only the main target is
  launched / held / burst; delivered in **two steps**: (1) clip, movement, held target, damage, coloured swing slashes;
  (2) the FX (light-sword summon, light swaps, flash streaks, dive streak + crater, slash burst).

### Ultimate step 1: built (2026-12-05, PR open, waiting for Daniel's OK on the review GIF)
- Clip: `gen_blademaster.py ult_clip` = `previz.stitch("D_mix")` (the approved cut) -> accent + deepen + clean (same
  style / physics pass as the strings, no swap twirl: the weapons change through light) -> baked IN PLACE (hips ground
  path + feet altitude taken out) -> key poses (181 keys, 8.77 s; hits, swaps, blink frames kept as keys). Weapon id
  `none` = empty hand during the summon (glbody.js glbSwap). Audit: 0 hard faults (off balance / foot slide = the
  in-place air frames, information only).
- Movement + beats = `pb_body.track3d.ultimate` -> make_kit.py -> `action_settings.ultimate.track3d`, played by
  `v3/js/ult3d.js` (README "Tracked ultimate"): path off the start until the katana flash, off the target after it
  (any gap up to 14 m), blink steps, held target (pinned, stunned, lifted to 2.6 m after the knock-up, slight bob),
  beats' damage at their hit times (flash 120, knock-up 60, passes 4 x 45, dive 140; unblockable; the main target has no
  combo decay), burst 220 at dive + 1 s (target + anyone within 2.4 m, thrown down beside him). Invulnerable (damage /
  stun return early), no team chain off it. Swing slash = draw only, `swing3d.phases` per weapon colour (fx3d.js).
- Checked headless: Training 8 m / 13 m (works, target held at ~2.7 m, ~890 dealt with the usual multipliers), 15 m
  refused; Watch blademaster x3 v tough x3 (meter kept full): every ultimate plays the full 8.77 s, no errors.
- Review: `bash v3/tools/blademaster/previz/go.sh D_mix_built` = the SHIPPED clip (key poses as the game tweens them) +
  its track through the previz viewer (stand-in FX of the previz, not the game's) -> `previz/out/D_mix_built.gif`.
- Next: Daniel's OK on the GIF -> merge. Then step 2 (FX). Damage numbers are a first guess (ULT_DMG / ULT_BURST in
  gen_blademaster.py).
- Step 1 merged (PR #481, Daniel OK).

### Ultimate step 2: FX (2026-12-05, PR open, waiting for Daniel's OK)
- Daniel's picks: summon + every swap = his Kingdom Hearts keyblade light blade (video reference: palm glint -> a bar of
  light the weapon's length -> the weapon forms inside; colour "white with yellow edged tint"; NO whiteout / camera
  cut, that was the game's own camera, he only meant the light blade); burst = "slashes across the screen like fx that
  has an impact frame in at the moment it procs"; camera shots on the big beats; per beat glint -> bloom -> hit-stop.
- Built: `v3/js/ult3dfx.js` (README "Tracked ultimate" FX), data in track3d (summon / draws / flashes / dive / shots,
  gen_blademaster.py ULT_SUMMON + ult_shots); swing slash phases linger (trail_ms 380).
- Review render: in-game frames (Playwright, Training, dummy 8 m, flat arena = planet off for the render only via a
  routed data/world.gen.js) -> `previz/out/ult_step2_game.gif`. On the planet, hills can push the low summon shot up.
- Found, NOT fixed (pre-existing, every fighter): combat.js startAct line 6, `camEvent('ult',f)` sits inside a `//`
  comment, so the cinematic ultimate camera event never fires.

### Daniel's Rig Forge 3D save merged with the ultimate (2026-12-05)
- Daniel's upload f006cfb (Rig Forge 3D export of blademaster.glb) had sprint / dash / attack_dash_normal added and
  attack_special renamed attack_special_katana, but no ultimate clip / track3d. Merged: his .glb + the ultimate
  animation and pb_body track3d / swaps / hits from #482, clip renamed back to attack_special (his pick); fxkit gets
  attack_dash_normal (timing 62 frames, swing3d copied from attack_normal), character.json lists ultimate.
- The live .glb is now Daniel's Rig Forge export: re-running gen_blademaster.py would DROP his sprint / dash /
  attack_dash_normal. Merge new generator clips into the live file instead (same way), or ask him first.

## Safe saves + ground check (2026-12-05)
- Daniel: "the rig forge keeps deleting my fx studio changes" (5 hours of FX Studio 3D work lost), and "identify when
  characters are literally standing on nothing vs floating"; example: blademaster attack_normal_3 "in Rig Forge his feet
  are on the ground, in FX Studio he ends up standing in the air for no reason".
- Cause of the loss: rigforge3d.html `loadCharFiles` read `<name>.fxkit.json` once when a character opened;
  `saveCharFiles` (every .glb Save that touched length / frames / cooldown / order / names) wrote that stale copy back
  whole. FX Studio 3D did the same the other way. Fix: `v3/js/fxsafe.js` (three-way merge with the disk + `_backups/`,
  last 30; the .glb backed up too). Both tools use it. Checked headless (Playwright, real File System Access handles in
  the browser's private storage): Rig Forge save after an FX Studio save keeps the FX work + adds its own change;
  FX Studio save after a Rig Forge save keeps both, undo steps rebased, backup written.
- His picks: check both (3D feet vs the ground, and real ground under the body); backups last 30. Not answered (I used
  the safe defaults): on detection = flag only (no auto fix); allowed floating = only what the sim / data already
  call airborne (no new per-action setting).
- Ground check: `v3/js/groundcheck.js` (shared), Rig Forge 3D + FX Studio 3D Ground strip, game `v3/js/groundsense.js`
  (+ `world3d.js holeAt`, `planet.js planetHole`, Settings > Display > Ground check). README "Safe saves + ground check".
- blademaster attack_normal_3 with the uploaded files: both tools now measure the same to the cm (feet 2-5 cm up on
  frames 5-16, a small hop in the clip; everything else on the ground). Rig Forge 3D's Model placement (was
  preview-only) is now used by FX Studio 3D and the game, and FX Studio 3D's Fighter Height (preview only, remembered in
  the browser) is named in the readout: the two ways one tool showed the body grounded and the other floating.
- Checked headless: game Watch fight (both fighters on the ground; a crater under them -> standing on nothing, logged),
  placement Height 0.2 on hooded_blades -> +18.5 cm standing on nothing, Training, no page errors. Seen: ronin reads sunk
  on some frames (feet > 5 cm into the ground), not looked into.
- FX Studio 3D feet in / out of the floor (Daniel: blademaster attack_normal "feet in the ground on frame 1, pushed up,
  still in the ground at the end"; fine in Rig Forge 3D): fxstudio3d.html `stripRootMotion` flattened Hips.position
  x / z in the clip's own numbers, i.e. assumed the hips' parent is Y-up. Blademaster's skeleton root is turned -90°
  about X (Blender export: Z up), so it flattened the hips' HEIGHT and left the travel in. Now it does exactly what the
  game does (glbody.js glbPrepRM): the hips' parent axes are converted to the body's, only the ground path is taken out
  (`clip.userData.rm`), and `placeFighter` carries the body along it (= glbAnim root motion) while no move3d drives it.
  Checked: attack_normal / _2 / _3 feet now match Rig Forge 3D to the cm per frame; the body ends 1.3 / 5.4 / 1.6 m
  forward, as in the game.
- Next: Daniel's verdict; whether anything should auto-fix (e.g. snap the body down in the game, or a per-action
  "may float" setting).

## Weapon swing slash: 10 slash styles (2026-12-05)

- Daniel: "update the weapon swing slash to have unique kinds of slash effects. Find and design 10 unique sword slash
  effects, not variants of existing fx, anime action". My first 10 were elemental / themed (ink, petals, water ...):
  rejected ("those are bad ... I'm talking about motion ... look what happens when characters swing their weapons in
  Kingdom Hearts, ZZZ, Wuthering Waves ... not elements, motion fx"; elemental bursts = IMPACT FX, a different thing).
  His pick: FX Studio 3D only (no character file changed).
- Done: `v3/js/slashfx3d.js` (new; loaded by index.html + fxstudio3d.html before fx3d.js), `swing3d.style` in fx3d.js
  (`SWING_DEFAULTS.style`, validated in `swingCfg`, styled strokes drawn via `SLASHFX3D.build` into a `SlashMesh`,
  pool `swPool2`, stroke `endT`), FX Studio 3D row "Slash style". README "Weapon swing slash" -> Slash style. Styles:
  layered, strands, smear, ring, fan, angular, streak, wake, curl, stepped (band = old look, default).
- Checked headless: a scripted 200 deg / 320 deg swing rendered per style at 4 moments (contact sheet, all distinct,
  no stair-stepped edges after width smoothing); real game Watch battle (ronin_copy / blademaster, the 10 styles put on
  their swing actions in memory) 30 s, styled strokes draw on the real swings, no page errors; FX Studio 3D loads with no
  errors. Not checked: the Studio dropdown by hand (needs the characters folder), Windows / a real GPU.
- Picked by me (tell me if wrong): every style's numbers (layer lengths, strand radii, ring closes at 240 deg, streak
  1.8-5 m, 50 ms holds, 11 motion lines ...). They are code constants for now; expose any as settings if wanted.
- **Next:** Daniel picks styles per action in FX Studio 3D and judges them in game.

## Swing slash: copies with their own slash FX + thickness (2026-12-05)

- Daniel: "let copies have their own slash fx, also let slash fx have thickness too". Thickness = his pick "both": 3D
  depth AND line weight.
- Done: swing3d `depth_m` (0 = flat) + `line_pct` (100); copy `style` ('same' / any style), `depth_m` / `line_pct`
  (-1 = the original's). slashfx3d.js: `SlashMesh.begin(glow, depth, lw)`, `slab` (front + back + edge walls + caps,
  pointed ends take the neighbour's across), `B.band` (plain band through the builder when it has depth), Angular cut's
  shards are diamond strips now (so they take depth). fx3d.js draw loop picks the copy's own style / depth / weight.
  FX Studio 3D rows under Look + on each copy card. README "Weapon swing slash".
- Checked headless: band / smear / angular / curl / ring at 0 and 0.2-0.25 m from an oblique camera (solid slabs with
  walls), strands at 250 % weight; real game Watch battle with copies set to other styles + 0.3 m depth: copies draw
  their own style (e.g. curl copy beside an angular original), no page errors. Not checked on Windows.
- Picked by me: wall shading (outer 80 %, inner 55 % of the part's colour), thickness range 0-1.5 m in the slider.


## Swing slash copies: own start / end frames (2026-12-06)
- Daniel: "update the sword swing slash fx copies to have their own start-end frames". His pick: fully independent.
- Done: copy `own_frames` + `start_frame` / `end_frame` (fx3d.js `SWING_COPY_DEFAULTS`, `swingStep` rewritten: the blade
  is read while the original OR any copy is live; the original and each copy keep their own stroke per hand,
  `swS[side].cur` / `.cp[i]`; a copy on its own frames ignores the original's frames / phases / hide; the blade is read
  with the live phase's settings, else the action's). FX Studio 3D copy card: "Own frames", "From frame", "To frame".
  Off = as before (existing copies unchanged). A copy added mid-stroke now joins at once. README "Weapon swing slash".
- Checked headless (game, blademaster attack_normal with settings swapped in memory): original 0..10 + copy own 20..45 =
  original strokes from frames 5-9 only, copy strokes from 28 / 36 / 41 (after the original ended); hidden original + a
  plain copy = unchanged; copy own 0..12 = only the first two strokes. FX Studio 3D loads with no errors. Not checked:
  the copy card by hand (needs the characters folder), Windows.

## Blademaster ultimate: settings restored + slash copies (2026-12-06, PR open, waiting for Daniel's OK)
- Found: Daniel's upload b627e49 (Dec 6 00:30) saved blademaster.fxkit.json WITHOUT `action_settings.ultimate` (also
  without attack_dash_normal, and attack_special's settings now sit under attack_special_katana). Without it the game
  played the bare clip: no tracked movement, no light-sword FX, no beats / damage, no slashes. The .glb still had the
  clip, swaps and track3d (unchanged).
- Daniel: "it still needs to get the fx and weapons applied" -> his picks: restore the game settings; FX = swing slashes
  + copies; tuning like other fighters (beats unchanged: 120 + 60 + 4 x 45 + 140 + burst 220); NOT the dash attack.
- Done: `make_kit.py --only ultimate` (new: merges only that action into the LIVE fxkit / character.json, everything
  else kept) = the pre-loss block exactly + `swing3d.copies` from `ult_copies` (look only, each on its beat's own
  frames): flash = two streak after-cuts crossing on the target (roll +-40, 60 / 110 ms), knock-up = layered echo,
  air passes (frames 209-305) = angular / strands / smear cuts crossing on the held target (roll +-55 / 90, 45-130 ms),
  dive = a 160 % streak down the cut + mirrored wake lines.
- Checked headless (Training, dummy 10.3 m): the ultimate runs its full 8.77 s, every copy fires only on its beat
  frames, 0 page errors; stills `scratchpad` sheet shown to Daniel.
- Picked by me (tell me if wrong): every copy's style / offsets / delays above.
- Still open for Daniel: attack_dash_normal has no settings (his call: leave it).
- Merged (PR #495, Daniel OK). Then Daniel: "point K back to attack_special": attack_special_katana's settings copied
  onto `attack_special` (the katana entry kept as is). Checked headless: K from idle = the katana guard stance, K in N3 =
  attack_special_nodachi, K in N5 = attack_special_greatsword, no errors.
## Parry + clash redesign: DESIGN IN PROGRESS, nothing built yet (2026-12-06)

Daniel: "clean up the clash system ... it's going to be a core part of it. Currently the parries are very unclear, I
have no idea what I need to do, when I need to do it, the visual cues are just not there, and it just doesn't look fun
to engage with. Review, research and revise the current visual and mechanical parry system to be more intuitive,
responsive and engaging, visually exciting." No code changed yet; the session stopped mid-design (brainstorming).

### Review of today's system (why it reads badly)

1. **The cue points at the wrong moment.** `hittime.js htGlint` (the tell, `settings.tellMs` 250) is brightest
   ~100-190 ms before the hit and fades to nothing AT contact; parry.js's perfect window is the first 130 ms after the
   press (`PARRY_DEFAULTS.perfectMs`), so pressing on the bright glint usually gives only a NORMAL parry. Nothing marks
   the contact moment itself.
2. **Four timing presses that look alike:** parry = RMB / Ctrl+Space; clash = J or parry on a flash; perfect snap =
   Space; stance counters. The clash flash (`clash3d.js clashGlint`) is the same white cross as the hit tell.
3. **Clash timing is harsh:** the flash comes at a random 350-800 ms into the lock, an early press loses outright, the
   AI answers in 240 +- 90 ms (about human reaction time), and J is also the attack key, so habit-mashing loses.
4. **Feedback is faint:** the parry window is a thin torus at the body; a normal and a perfect parry look close; the
   420 ms cooldown is invisible.

Prior art named: Sekiro (posture bar, per-grade sound), Street Fighter III (parry = one frozen frame, then advantage),
Ghost of Tsushima (flash cue on the attacker), ZZZ (perfect dodge / assist + slow-mo payoff).

### Mock-ups

`v3/design/parry_mockups.html` (open in a browser; 2D storyboards, timing ~3x slower, NOT game footage; also published
privately to Daniel as a claude.ai artifact "Parry and clash mock-ups"). Scenes: Today (glint vs perfect-window
timeline), A Flash Parry (Perfect / Normal / Too early), B Blade Rhythm, C Clash Burst (Win / Stalemate), "My pick".
- **A · Flash Parry:** a gold ring closes onto your fighter and touches exactly at contact; press parry as it touches.
  Perfect = the world turns black ink on paper with a red sun, slow-mo (~x0.1, ~0.4 s), a huge glint on the blades,
  "PERFECT", then colour floods back with a white flash and you dash through for a counter (lingering slash line,
  attacker staggered, stagger bar gains). Normal = small blue spark, -60 % damage. Too early = red crack, full hit.
- **B · Blade Rhythm:** every hit of an enemy string has its own ring; each parry alternates high / low contact,
  "ting -> ting -> TING -> CLANG" rising in pitch / size, camera pushes in each beat, the posture bar fills; full =
  BREAK (guard shatters, letterbox), teleport behind + a cross cut finisher, enemy launched.
- **C · Clash Burst:** both dash in, blades lock with a shockwave, camera cuts to a split screen of both fighters'
  EYES ("CLASH!"), then a circle shrinks onto the lock with good / great / perfect bands drawn on screen; your grade is
  raced against the enemy's (no random flash). Win = flash-step through, lingering cut, their FX shatter. Stalemate =
  both blown apart over a crater.

### Daniel's decisions so far

- **All three, by attack tier:**
  - `attack_normal*` -> **B** quick parries (per-hit rings, rising ting, push-in, fills the bar to BREAK).
  - Offensive **specials** -> **A** ink-world perfect when parried ("if a special attack is parried against and it's an
    offensive action"; non-offensive specials such as defend / stance / buff do not trigger it).
  - **Ultimates** -> started by PARRYING an ultimate (not by two attacks meeting), with a **3-band timing ring where
    EARLIER (inside the bands) is better:** outer band = **C** clash, middle band = **A** ink flash, last moment before
    contact = **B** quick parry; before the bands = too early (hit lands). Daniel: "based on the timing of the parry, it
    will trigger either C, A or B ... earlier the better and more impactful". This earlier-is-better banding is for
    **ULTIMATES ONLY** (asked explicitly; normals always give B, offensive specials always give A).
- **NEW, still open: double / triple parry** "based on the power or knockback of an attack". My reading, NOT yet
  confirmed: a heavier hit needs 2 or 3 parry presses in quick succession (each its own small ring, beats speeding up;
  missing one lets part of the hit through). Alternatives offered: one press but a stronger parry (hold / press again
  to push back). Also asked: what a nailed double / triple should feel like vs a single. Ask Daniel first.

### Proposed, not yet confirmed by Daniel (my suggestions)

- One cue language everywhere: a ring closing onto a target = "press parry when it touches". The ring replaces the
  `htGlint` tell and is timed from `hittime.js htNext` (real hit moments).
- Parry = RMB (Ctrl+Space still works) is the ONLY defence-timing key, clash press included; J = attack only.
- B's "posture" = the existing stagger bar (`stagger.js`; a perfect parry already adds 25 % of the attacker's bar ->
  4 in a row = BREAK) rather than a new bar.
- The AI gets the same visuals when it parries you, in its colours.

### Build approaches (laid out, Daniel had not picked when the session stopped)

1. **Recommended: rework the existing pieces.** parry.js keeps the rules and gains the tiers / ring bands / grades;
   the ring replaces the tell; the C clash reuses clash3d.js's melee lock (random flash -> shrinking circle + eye cut,
   started by an ultimate parry); new `parryfx3d.js` for the visuals (ring, ink world, glints, BREAK, eye cut). Ink
   world = for ~0.4 s render the scene with `scene.overrideMaterial` = flat black on a paper background behind a red
   sun mesh, the glint over it (V3 has no post-processing / EffectComposer). Everything reading parries (stance.js,
   AI rolls, energy.js, conditions, results) keeps working.
2. One new module replacing parry + melee clash (cleaner, but rewrites what stance / energy / AI / FX Studio
   conditions depend on).
3. Visuals first on today's timing, rules after (faster to see, but teaches the old timing).

### Decided 2026-12-06 (second session) + design doc

Daniel's picks: double / triple parry = **2-3 quick presses** (one ring per beat, beats speeding up, each miss lets 1/n
through); clearing every beat = **guaranteed counter**; beat count = **auto from hit weight + a per-action override**
(FX Studio 3D); **build approach 1** (rework existing); AI parry rates = **a Settings group per tier**; two normals
meeting -> **B** (random-flash lock removed); beam struggles / shot clashes / slash-FX locks -> **fold into C**.
Design doc: `docs/superpowers/specs/2026-12-06-parry-clash-redesign-design.md` (DRAFT). It ends with 4 questions for
approval (P1-P4 proposals, beats on ultimates, real-ms timings, shots -> C only when big). **Next:** Daniel approves the
doc / answers Q1-Q4, then write the plan (`docs/superpowers/plans/`) and build.

### Next steps for the next agent (original list; 1 is done)

1. Settle double / triple parry with Daniel (pop-up questions), and get his pick of approach 1 / 2 / 3.
2. Write the design doc (`docs/superpowers/specs/2026-12-06-parry-clash-redesign-design.md`), get approval, then plan.
3. Open questions still to raise: how often the AI parries in each tier (today 5 % perfect / 8 % normal per hit);
   whether the beam struggle / shot clashes / slash-FX locks in clash3d.js stay as they are; what happens to today's
   random-flash melee lock when two normals meet (keep, or route into B); ring timing in real ms (the mock-ups are
   ~3x slower); per-kit overrides (`kit.parry`) for the new numbers; Settings groups ("AI parries", "Clashes").

## Phase parry for normals / specials (2026-12-06, third session)

Daniel laid the normal (J) / special (K / L) parry out on the planning board (whiteboard artifact "parry planning
board", map "Normal attacks (J) / Specials (K / L)") and asked for it built "so we can see how it plays and feels".
It replaces the tiers A / B / C of the design doc for normals and specials. **Ultimates are untouched**: they keep
`parry.js` (perfect / normal window); their redesign (v1-style clash, red critical circle on the attacker) is later.

- `v3/js/parryphase.js` (new). Each tick (`fighter.js` updFighter -> `ppTick`) every fielded fighter scans its foes:
  the next hit of their running normal / special (`hittime.js htNext`), their moving FX (`fxWorld`, speed from the
  last tick, beams across you = contact now) and stand-in shots. **Signal icon** above the head (you and the AI):
  yellow = an attack / FX within `ppFarM` (20 m), red = the hit under `ppRedMs` (1 s) away.
- Press (right mouse / Ctrl+Space / pad LB; the held state is `PARRY_HELD`, input.js / pad.js):
  yellow = **hold** (lasts while held), red = **timed** (armed until contact, 1.5 s max), no icon = short whiff
  (pose + cooldown), an ultimate near = the old parry.
- Results by what hit (`ppKind`: beam = FX prim beam, projectile = a shot / travelling FX, else ranged melee from
  `ppMeleeM` 10 m, else melee):

  | | TIMED | HOLD |
  |---|---|---|
  | projectile | reflect at its owner; target bar +20 % | deflect, random way; own bar +10 % once per string |
  | beam | deflect (no weapon) / split (`k.melee`), the beam is cut at you (`inst.cap`); own bar +10 % | block: damage -60 %, no knockback; own +10 % |
  | ranged melee | counter: attacker knocked back + staggered 0.5 s, `parry_counter`; target +20 % | block; own +10 % |
  | melee | deflect + counter, attacker staggered `ppMeleeStagMs` 350 ms; target +20 % | block; own +10 % |

  FX projectiles are ended and re-sent as stand-in shots (`ppSpawnShot`). A timed-parried beam stays off you while it
  lasts; a timed-parried slash for 0.6 s (`pp.done`, so blades that stay out can strike again).
- `parry_counter`: new optional action (rig_spec.json, RIG_SPEC.md, Rig Forge 3D, FX Studio 3D / glbody fallback
  `attack_normal`, realkits `k.parryCounter`). None = the next normal attack.
- AI: `aiHoldPct` 15 % when its icon turns yellow, `aiTimedPct` 8 % when red, once per threat (`kit.parry` overrides).
- Settings group **Phase parry (normals / specials)**: on / off (off = the old parry for everything), icon on / size,
  the distances / times, every bar %, block cut, both staggers, AI chances.
- Picked by me (Daniel did not set these): block cut 60 %, AI 15 % / 8 %, melee deflect stagger 350 ms, counter
  fallback = next normal attack, weapon holder = `k.melee`, own-bar fills once per threat.
- **Measured headless (real kits)**: melee normals and shots are well under 1 s from start to hit, so the icon goes
  straight to red (about 250 ms ahead in Hands-on, where the enemy wind-up holds; 10-180 ms AI vs AI). Yellow shows for
  Puck's travelling beam special (about 1.4 s ahead) and slow / stationary FX within 20 m. So against fast attacks a
  hold parry is only possible if already held from an earlier yellow. Raise / lower `ppRedMs` in Settings to try it.
- Checked headless (Playwright + SwiftShader): player timed and hold against Sueko, Hooded Blades, Puck (beam special
  forced), Thear copy; AI vs AI Puck / Pewpew / Sueko / Hooded Blades. Every result fired; no page errors.

## Swing slash: style traits (2026-12-06)

- Daniel: "update the weapon swing slash fx settings to allow me to configure the unique traits of each of them. ie.
  overshoot, let me set whether I want the overshoot fx lines to go both ways, or either way, how long the overshoot is
  etc" ("each of them" = the 11 Slash styles; overshoot = the Overshoot streak style).
- Done: every style's hard-coded numbers are now settings, `swing3d.traits[style]` (slashfx3d.js `TRAITS` / `traits` /
  `extraMs` / `WHEN` / `RELAY`, builders read `S.T`; fx3d.js `swingTraits`, life from `extraMs`, band with traits goes
  through the builder; FX Studio 3D "<Style> traits" rows under Slash style, for the original's style + any copy's own
  style). Overshoot streak: both / forward / back, length (0 = auto), back length % + delay, lines per end + fan spread +
  in / across the plane + length variety, follows the arc's curve %, shoot / hang / collapse ms, collapse toward the tip /
  back into the swing / fade, widths. README "Weapon swing slash" > Style traits lists all of them.
- Checked: Node harness on the real slashfx3d.js vs main's: all 11 styles at default draw the identical geometry (live,
  just ended, late); every trait at its min and max (and every option) builds with no error; streak both / forward / back,
  5 lines, bend, 2 s hang, 10 m length all draw as set. FX Studio 3D headless (ronin_copy attack_normal): picking
  Overshoot streak shows its rows, forward hides the back rows, 4 lines shows the fan rows, values save to
  swing3d.traits.streak and survive switching to Spin ring and back; preview plays; no page errors. Not checked in the
  game on Windows yet.
- Picked by me (tell me if wrong): copies use the original's traits for their style (no per-copy traits); the back
  streak length is a % of the forward length even when "back only"; side lines of a fan are 70 % as thick.
- **Next:** Daniel's verdict in FX Studio 3D.

## Water: lakes, sea planet, ripples / splashes with a hidden hold (2026-12-06)

- Daniel: water and pseudo water physics in World Studio 3D: entering slowly ripples outward, faster than a configurable
  speed splashes away from the entry like real water; a hidden value per valley = how full it is, every splash lowers it,
  a hit faster than it empties the valley. His picks: lakes in RANDOMLY picked valleys + a "sea planet" option (deep sea =
  only the mountains are dry), the splash rains back (no timed refill), fighters walking / thrown / falling + shots & FX
  all count, wading slows fighters.
- Done: World Studio 3D section `water` (`world3d.js` SECTIONS; README "Water" under the little planet). Runtime in
  `world3d.js` (`_planWater`, `_buildWater`, `waterU` / `waterFlat` / `basinU` / `wetU`, `ripple`, `waterHit`, `_spray`,
  `_sheet`, `_waterStep`; ring waves in `WATER_VS` / `WATER_FS`; instanced spray drops); terrain keeps each valley's blobs
  (`tValleys`) and the dry start island (`tIsl`, also works with Mountains & valleys off). Game: `planet.js`
  (`planetWater`, `waterShot`, `waterFx`, `planetWade`, `planetWaterDepth`), `fighter.js` (wading slow-down),
  `gravity.js` (water breaks falls). Studio: Test splash speed + click water, water line in the HUD, stand-ins / Ground
  view on the start island.
- Checked headless: studio (5 lakes on seed 1234 with 100 %: 400 px/s ripples, 1,800 px/s splash = 22 % thrown out,
  9,000 px/s empties it and 7 % rains back; sea at 6 m = island at 6.45 m) and the game (fighter at the bottom of a 3.5 m
  lake: wade x0.6; a 3,900 px/s throw into it = WATER BLOWN OUT, spray, 0 page errors).
- Picked by me (tell me if wrong): defaults (lakes 50 %, fill 75 %, splash 700 px/s, hold 3,500 px/s for a ~900 m³ lake,
  rain back 60 %, wade -40 % at 1.1 m), deep water is still walked on the bottom (no swimming), lava looks get orange
  "water", the 'empty' callout text, shots splash at half size.
- NOT done: swimming / floating, under-water tint for the camera, shoreline foam, water in the flat arena (planet off).

## Single-player camera (2026-12-06)

- Daniel: drop the two-player framing and make "an amazing 1 player experience". Research first:
  `v3/CAMERA_RESEARCH.md` (sources: Nesky's 50 camera mistakes, God of War, Ghost of Tsushima / Yotei, Cinemachine,
  Xbox accessibility). His picks: archive all old camera modes and run only the single-player camera; the mouse always
  turns it; the opponent's moves never take the camera; battle distance = my call -> pulled back and readable
  (Battle distance 35 % by default, a slider).
- `js/camera.js` rewritten (README "Single-player camera"): your orbit (mouse pointer lock + right stick S-curve, pitch
  curve for distance / fov, eased limits), assist after 1.2 s without camera input (exploring: behind your measured
  movement; battle: opponent kept within 30 deg, no swing when you run away; lock-on follows at once), C = behind you,
  jump dead zone 1.2 m, 2.5 m lag cap, cut on blinks / wraps, action shots for your fighter only, off-screen arrows.
- `js/cinecam.js` -> archived; its sight lines + X-ray are `js/sightlines.js` (unchanged code). Archived copies of the old
  `camera.js`, `cinecam.js`, the old settings file and the old settings-menu camera section:
  `v3/archive/camera_modes_2026-12-06/` (not loaded).
- Settings: removed `cam`, `camKeepOn`, `camSafePct`, `cine*`, `track*`, `sky*`, `lockTrack`; added `camDist`,
  `camShoulderM`, `camFov`, `camBattlePct`, `camJumpDeadM`, `camAuto`, `camAutoDelayS`, `camAutoDps`, `camOffscreen`,
  `camMoments`, `camSlowmo`, `camBars`, `mouseLook`, `mouseSens`, `mouseInvertY` (once: saved `camTurnDps` capped to 120).
- `planet.js planetAnchor`: the globe top slides from the fighters' midpoint (up to 22 m apart) onto your fighter (40 m).
- `pad.js`: right stick feeds `camStick` (no more `padCamApply` orbit offset); View = C = recenter.
- Action shots: the "keep my fighter in frame" check is now "anywhere on screen" (the old 80 % zone skipped Puck's
  authored special shot every time).
- Checked headless (Chromium, planet on): fight, mouse turn, assist, walking away in a fight, exploring with the
  opponent parked 52 m away (arrow shows), C, look up, lock-on, Training, Watch, Esc pause / resume, Puck's action shot
  for you and not for the opponent: 0 console errors. Not checked: real pointer lock (headless), the gamepad.
- FX Studio 3D's "Game camera" preview runs the single-player camera (follow-up, same day: framing moved into
  `actcam.js ACTCAM.soloFrame` / `pitchK` / `SOLO`, used by `camera.js` and the studio; the studio ports the orbit,
  battle weight, comfort-zone assist and focus damping as `gcOrbit`, with the game's Settings defaults `SOLO_SET`).
  Drag on the stage = the mouse, double-click / Behind = C; mode dropdown, Cinematic director and its crash zoom /
  ultimate hero shot removed. `gameShot` / `cinePose` / `evPose` archived (`actcam_mode_shots.js.txt`). Checked headless:
  the game camera unchanged (same test as above), the studio preview with Puck's attack_special (on, play, drag, assist
  back to the 30 deg edge, Behind, off restores the free orbit): 0 console errors. Not checked: on Windows.
- Picked by me (tell me if wrong): every number above (distance 4.8 m, shoulder 0.6 m, fov 56, pitch -25..+60 rest 12,
  battle 22 / 40 m, comfort zone 30 / 110 deg, assist delay 1.2 s, recenter 100 deg/s, battle turn 120 deg/s), the K.O.
  lean, dropping the heavy-hit crash zoom / launch / ultimate event shots.

## Ground cleaves: 5 slashing ground + environment FX (2026-12-06)

- Daniel asked for 5 unique slashing ground cleaves with ground and environment FX; picked: FX Studio 3D + World Studio
  3D, real world damage, the five concepts (Rift Cleave, Tectonic Crescent, Shatter Cross, Horizon Reap, Heaven
  Splitter), colours configurable.
- Done: `v3/js/cleave3d.js` (runtime + 5 presets), fx3d.js hooks (`cv_*` in DEF3D, `is3d`, `initInst` `_s3 = 'cleave'`,
  `tickSwarms`, skipped by draw / hits / worldFx), FX Studio 3D "Ground cleave" section + preset family, World Studio 3D
  section `cleaves` + click test, `world3d.js cleaveOp` / `cleaveHitItem` / `sliceItem` (slant cuts) / `_cleaveGlow`,
  `planet.js planetCleave` / `planetPalette`, index.html, update_v3.py. README "Ground cleaves".
- Checked headless: FX Studio 3D (Heaven Splitter on hooded_blades hits the dummy), World Studio 3D (all 5 by click, cut
  ground, Horizon Reap slant-cut 12 scenery items), the game page loads (0 console errors besides the gitignored
  kits.gen.js / body.gen.js 404s). Not checked: in a real fight on Windows, performance with several cleaves at once.
- Picked by me (tell me if wrong): every number (damages 16 / 12 / 10 / 12 / 30, lengths 12-14 m, colours, fissure depth
  140 %, glow 6 s, scenery damage 150 %, slant 28 deg, fade 40 s), slant cuts on by default, cleaves never re-hit unless
  rehit_ticks is set.
- Follow-up (same day, Daniel: "Add them to hooded_blades' moveset"; mapping picked from a pop-up): in
  `characters/hooded_blades/hooded_blades.fxkit.json` (added like FX Studio 3D's "Add from preset", `FXK.normalize`):
  Horizon Reap on attack_normal_4 (frame 11), Rift Cleave on attack_hold (held J, frame 11), Tectonic Crescent on
  attack_dash_normal (frame 12), Shatter Cross on attack_air_special (frame 0, its X slams down ~0.44 s in), Heaven
  Splitter on the ultimate at frame 63 = the clip's ground slam, after Sky Gate Rain launches (both kept). Frames = the
  weapon tips' fastest moment in each 3D clip (measured from the .glb), less each cleave's own wind-up.
- Checked headless in the game (build_kits.py, hooded_blades forced into each move): all five spawn, the four that dig
  leave marks, Horizon Reap broke scenery, the ultimate's cleave landed (21 marks, 48 damage). 0 console errors.

## Slashes carve the ground: razor gashes (2026-12-07)

- Daniel: the cleaves should look "more like how it looks in the ground when characters have slashed their sword across
  it, the sharp lines through the ground". Picked from a pop-up: when a sword slash goes through the ground it carves the
  actual slash there; razor gash + hot edge; one line per active weapon swing slash FX (original + copies); big FX toned
  down, kept as options.
- Done: `cleave3d.js Gash` (+ `CBand`, exported `CLEAVE3D.Gash`), swing3d `carve*` keys + `Runner.swingCarve*` (fx3d.js),
  FX Studio 3D rows (Weapon swing slash "Carves the ground", copy "Carves the ground", Ground cleave "Cracks look" / cut
  width / hot edge / geysers / craters), cleaves `cv_cut` gash default + new defaults, world3d.js `cleaveOp` dig kind
  `gash` (thin, deep, little lip, fewer rocks). README (swing slash + Ground cleaves).
- Checked headless: FX Studio 3D blademaster attack_normal_5 / ultimate (curved razor cuts along the swings, cooling), World
  Studio 3D all 5 cleaves (thin black cuts into the planet, Shatter Cross a star of cuts), the game (hooded_blades
  attack_normal_4 swings carve the planet before Horizon Reap; attack_hold): 0 console errors.
- Picked by me (tell me if wrong): carving ON by default for every swing slash (all characters with swing3d: ronin_copy,
  hooded_blades, blademaster), reach 0.3 m, cut half width 1.8-6.3 cm by swing speed, hot 1.2 s, stays 6 s; cleave gash
  width = 30 % of the old crack width; the line follows the slash's outer (cutting) edge projected onto the ground.


## Blademaster air string retimed (2026-12-08)
- Daniel: Rig Forge 3D "just doesn't respond and react the way I would like"; asked me to "properly correct the timings"
  of blademaster's attack_air_normal actions for "fluidity and seamlessness, natural looking". His picks: retime + join
  the ends, I set the lengths, attack_air_normal_3 accelerating and uneven.
- Measured on his Rig Forge save (dd717b8): _1 / _2 had ~0.2 s dead stalls after the strike and settled back to a
  standing guard; _3 (pack "Attack Speed Katana Air Start" x4) and _4 (Air 03 + Air 04 + Air to Floor) played 2.83x
  pack speed (blade tip ~100 m/s), _3's repeats identical, _4 had a 0.53 s dead hang; 1.2-1.3 m hand / 2-3 m tip jumps
  between clips.
- `v3/tools/blademaster/retime_air.py` (one shot; refuses once the clips are no longer their old lengths): his key
  POSES kept, key TIMES warped per clip (`WARPS`, on the 60 fps grid), the last key of _1 / _2 / _3 = the next clip's
  first pose (ease smooth), all four start with the hips on one ground spot (V3 pins a travelling clip's hips to its
  first frame, `glbPrepRM`), _1 ends there too. Lengths 1.0 / 1.0 / 1.0 / 1.765 s -> 0.75 / 0.80 / 1.467 / 1.683 s
  (fxkit `timing`, 16.667 ms frames; Rig Forge Moves blocks warped). _3 repeats 0.40 / 0.34 / 0.29 s then a micro-hold
  and the lunging last cut; _4 hang -> 0.10 s, flurry 1.5x pack speed. Joins measured 0.00 m (hands, tip, feet, head,
  hips as V3 draws them). Audit: same hard faults as before, from the pack poses (_2 backward knee, _3 blade through
  body); _1's last frame is _2's first pose (its sideways knee was already there). Backups in characters/blademaster/_backups.

## Parry rework: tap / block / ring (2026-12-11)

Daniel asked for an unbiased review of the parry loop, then approved all of it. Problems found: the yellow / red
phases collapsed (fast hits went straight to red), the "timed" parry was armed until contact (no timing), a held parry
was a near-free permanent guard, ultimates used other rules, two cues (icon + glint), the melee counter played itself,
and `parryWindow()` could not see phase parries.

Daniel's picks: **tap + hold** (Sekiro-style); bands **150 / 350 ms**, the same for ultimates, earlier = whiff with
**300 ms** recovery; **block** = "you cannot move when holding parry ... it doesn't deflect and nullify the damage like
parry does, it simply reduces the damage ... preventing you from being knocked back" (no extra bar cost); **counter =
press J in a 600 ms window**, the AI keeps its automatic counter.

Built (`parryphase.js` rewritten; parry.js, fighter.js, input.js, hittime.js, hud.js, training.js, settings.js,
menus.js; README "Parry & block"). Picked by me (Daniel did not set these): ring lead 600 ms, ring on your fighter only
(`ppRingAll` for all), AI 6 / 8 / 15 %, attacks / dash / jump denied while blocking, the glint keeps its sound, the
staggers unchanged (melee 350 ms, ranged 500 ms), the good band and block share `ppBlockPct` 60 %, one AI roll per
attack, perfect fills only `ppTimedTgtPct` (no extra `stgPerfect`).

Checked headless (Playwright + SwiftShader, real kits): perfect / good / whiff / block results and grades, J counter,
block denies J and Space, a held perfect parry turns into a block, release ends it, real `damage()` 50 -> 20 blocked
with no knockback, rooted while blocking (0 px with W held, 78 px after release); ring shows against Hooded Blades,
Puck, Pewpew (mostly blue / gold: most hits are first seen under 350 ms ahead, so white is rare); AI vs AI perfect
parries fire; no page errors.
Known: the ring (like the old glint) needs hit timing from `hittime.js`; an action with no FX hit plan and nothing
learned yet (e.g. Ronin's `x:attack_normal_basic_2`) shows no ring until its hits have landed once.

## Blademaster air attacks: homing fixed + retuned (2026-12-11)
- Daniel: "review blademaster's air attacks. I just cannot get it to look good and home onto the target properly".
- Why they missed (measured headless, Training dummy): (1) move3d measured from the target planned the whole path from
  where the target stood when the action STARTED (`movePlan` locked T): a target that moved or was knocked back was
  missed; free movement (frame self) never homes by design, so neither mode could follow a target. (2) Boundary "Only
  at start" shifted the WHOLE move by its start snap, end spot included (N4's bound_z snapped him 2 m and carried the
  slam off target). (3) N3's homing crescents (size 54 %, tilt 54 deg) were sized / tilted about their spawn point, so
  their 2D homing path was shrunk and turned: they circled 2 m round a point 5 m above the target, 0 hits. (4) N1 was
  stretched to 2 s (clip 0.75 s): the move ended at frame 6, then 1.7 s standing on the ground, so the air chain broke.
  (5) N4's swing slash read the right weapon, which never moves in that clip (the left one does): no slash, no hits.
- Engine: move3d `track_pct` (default 100; 0 = old), strike step (free movement's homing step), boundary start snap
  fades along a target move, homing FX sized / tilted about their own point (fx3d.js xform), Studio rows. README updated.
  Also affects Puck's attack_normal .. _4 (target-frame moves): they now follow the target too.
- Data (blademaster.fxkit.json, `move3d` / timing / crescent frames / impact3d only): N1 0.75 s, arc swoop onto the
  target by frame 3, stays 0.5 m up; N2 strike to 1.3 m short at body height, holds for the big cut (24-27), dashes
  past (cross-up); N3 backs off to 6 m / 2.5 m up while 4 crescents fire on the clip's swings (15 / 22 / 37 / 43 instead
  of 16 / 37 / 55 / 83, two were in the static hold); N4 strike in for the flurry (frame ~49), wait, jump 3 m, strike dive
  onto the target for the slam (frame ~107), swing hand both, shock ring + dust blast at the landing; uninterruptible
  shortened past each clip's dead hold (N1 420, N3 820, N4 1950 ms).
- Checked headless (hitstop drained each tick, else the mixer freezes in a probe): chain N1 > N2 > N3 > N4 from 5 m up at
  2.4 / 5 / 8 m: every attack lands (N1 2-3, N2 1, N3 4/4 crescents, N4 2-3 hits); target strafing 4.8 m/s: N1 ends
  0.7 m from it tracked vs 2.6 m locked. Watch fight 60 s and FX Studio 3D load: 0 page errors. Not checked: Windows,
  how it looks (no GIF made).
- Picked by me (Daniel did not set these): every number above, N1 back to 0.75 s, N2 / N4 switched to free movement with
  strike steps (his old steps replaced), N3's 9.1 m always-on boundary removed.

## Sueko's moveset + Starlines (2026-12-12)
- Daniel: build Sueko freely; only musts = he flies and fires energy beams like Puck; plus one signature mechanic that
  is fun to play and engaging to play against.
- Signature = STARLINES (README "Starlines"): his beams leave lines of light hanging where they flew; Starfall detonates
  them all; where two cross = NOVA (launch), three round a foe = CONSTELLATION (cage + stun). Counterplay is built in:
  lines are visible, priming has a 0.4 s white tell, hitting him before the snap fizzles it, dashing through a line cuts
  it, parry / block work.
- Kit (make_kit.py): J = Star Needle R / Star Needle II L (fast thin travelling bolts) / Star Comet (airborne spin + fling, thick
  bolt, draws a line); K = Star Lance (archer draw, long held beam, draws a line, CD 2.6 s); L = Starfall (snap, ignite 0.4 s, CD 3.2 s,
  AI: target within 1.4 m of a line); I = Zodiac (triangle of 3 lines dropped round the target at 0.52 s, crushed at
  1.65 s); flight on. Clips (gen_sueko.py, baked into Sueko.glb): attack_normal, _2, _3, attack_special, attack_special_2,
  ultimate, air, air_move. Old 2D-derived clips (idle, run, defend, transform, switch_*) unchanged.
- Checked headless: one line -> Starfall 34; target on a crossing -> 108 (NOVA + launch); Zodiac on a standing dummy ->
  105 (CONSTELLATION); a dash through one side -> CUT, Zodiac 0; empty Starfall up close 18; hit before the snap ->
  FIZZLE; AI watch fights 90 s vs Puck / Blademaster / Tough: 0 page errors. anim3d --check 0 hard faults on the new clips.
  Not checked: Windows, how it looks in motion in the live game (review GIFs only), FX Studio 3D editing of the new keys.
- Picked by me (Daniel did not set these): the name Starlines, every number above, the beam colours (gold / white), the
  move names, the AI conditions.
- Clips redone from the packs (Doodo 2026-12-12: "these animations won't do ... define the actions from a theoretical
  standpoint, then refer to all available animation asset packs"): the hand-posed anim3d clips were dropped (gen_sueko.py
  / Sueko.anim3d.json removed). Theory per move = `gen_sueko_packs.py` SUEKO_MOVES (+ moveset_theory.md in the thread).
  Picks: N1 / N2 Gideon Primary Attack A / B (one-hand casts, retimed 0.48 s); N3 Gideon portal blast fast (overhand hurl
  into a planted crouch -> renamed Star Javelin, a travelling bolt); K Phase Primary Attack C fast + R Ability Loop
  (levitating two-hand channel); L Phase RMB Pull (reach, clench, haul: ignite on the pull 0.42 s); I Gideon Cosmic Rift
  (reach to the sky slowed into a held call, slam at 1.78 s = ignite); air Muriel Travel Idle; air_move Muriel Travel Fwd.
  Searched: all 32 Paragon heroes, UAL move pack, Dual Sword / Katana / Nodachi / Great Sword (no casting there).
  Audit: no hard fault on the 8 clips (the hard faults left are the old 2D clips idle / run / defend / transform /
  switch_*). Starline tests re-run (line 34, nova 108, cage 105) + 90 s AI fights: 0 page errors. Not looked at by Doodo yet.
- Doodo's review (2026-12-12): N3 "more finesse and intent, not so stiff and robotic"; "why is he on the ground when he does
  his ultimate? He was supposed to be a fighter from the sky"; "all his actions are on the ground". Done: every action is
  airborne. Grounded casts get `"air"` on their segment = `gen_sueko_packs.airborne`: hips + legs from Muriel Travel Idle
  (looped), Spine re-solved so the torso keeps the cast's world facing (arms still aim). N3 = Fey Ability RMB (airborne
  spin + fling, renamed Star Comet; picked by ranking ~500 caster clips on torso turn / lean / body speed / hand speed,
  then 3D renders). Zodiac = Fey Ability R Intro (rise, arms to the sky) + Gideon Cosmic Rift's slam on the hover body
  (crush 1.73 s). Engine: fxkit `flight.hover_m` (realkits `k.hoverM`, fighter.js updAltitude) = the lowest height a
  flyer settles at; Sueko 1.6 m (90 s AI fights: median height 4-44 m, 10th percentile 2.3-3.7 m; it can still touch down
  briefly after a knockdown).

## Parry: slow-mo on attacks, J = deflect, K / L = counter (Doodo 2026-12-12)

Ask: "when [the enemy] starts [an] attack, there should be a moment of slowmotion that has a ring indication just like
how we attempted earlier. j attacks simply gets deflected, k and l attacks where damage is possible gets countered and
ultimates we can look at a bit later".

Built in `parryphase.js` (+ main.js, hud.js, settings.js, menus.js; README "Parry & block"): the earlier ring
(`ppRing`) is reused and gets a fixed contact ring under it. `ppScan` now records the nearest threat's key tier
(`ppTier` / `ppTierOf` / `ppFxTier`); `ppSlowTry` starts the slow-mo for your fighter; `ppHit` sends a perfect parry of
a J attack to `ppDeflect` (no counter). K / L and ultimates keep the Dec 11 result + J counter window.
Picked by me (Doodo did not set these): slow 30 % for 320 ms of game time with an eased end, 700 ms between slow-mos,
one per attack (each J string hit counts as its own attack if the gap allows), J deflect does not stagger the
attacker (`ppDeflectStagMs` 0, Sekiro-style), the K / L counter stays the press-J window Daniel picked on Dec 11
(not automatic), contact ring colours.
Checked headless: direct `damage()` with a perfect parry open: J melee -> DEFLECT, 0 damage, attacker not stunned, no
counter window; J shot -> deflected, now the parrier's; K melee / L ranged melee / ultimate -> PERFECT PARRY + counter
window; K shot -> sent back; the AI as defender: J deflect, K counter. Live fights (blademaster / hooded_blades / puck /
ual_swordsman / tough): slow-mo starts with the ring on J / K / L, never on ultimates; 20 s real-time fight: 0 page errors.
Not checked: Windows, how the slow-mo feels in hand.

## Character Studio 3D (2026-12-13)
- Daniel: a new sister studio to create / customise characters at a granular level from obtained 3D assets; must read
  the assets the other apps use, export a Claude-readable file, size every body part, add / remove / position parts,
  fast-change assets, auto-map parts on the rigged bases, and above all never disturb how the rig moves the model.
- Step 1 built (README "Character Studio 3D"): `v3/tools/charstudio3d.html` + shared `v3/js/char3d.js`, design file
  `.char3d.json`, Claude export `.claude.md` + `.png`. Body sliders are baked (bone lengths + skin-weighted reshape,
  re-bound), never bone scale, so retarget.js clips play unchanged. Checked headless: male / female / mannequin bases,
  presets incl. Chibi / Brawler, Ranger / Peasant outfits, katana / claymore / spear + shield, idle / run /
  attack_normal retargeted onto the reshaped body, undo / redo, randomise, Claude export: 0 page errors.
  Not checked: Windows / Edge folder saving (the File System Access path is the same as World Studio 3D's).
- Picked by me (Daniel did not set these): slider list + ranges, presets, slot list, Hide skin under clothes on by
  default, weapon bone placement on bases without one (middle of the fist, pinky -> index knuckle line).
- Daniel picked "per fighter": built the same day (README "Character Studio 3D", In the game): a fighter wears
  `characters/<folder>/<folder>.char3d.json`, packed by build_kits.py, built by glbody.js `glbC3D` with char3d.js.
  Checked headless with a test design on tough (not committed): body, outfit, colours and katana in the fight, its
  own clips retargeted. Not checked: Windows; Rig Forge 3D / FX Studio 3D previews still use the placeholder.
- Next: Daniel's picks from the quality-of-life list (face sliders, accessories on any bone, saved presets, slot
  locks for Randomise, A/B compare, shared palette, mirror a part, more CC0 packs).
- QoL 1 of 8 (Daniel: "do each of them, one at a time"): face sliders + RIG_SPEC expression shape keys + live face
  (blinks, clip mood) in the studio and the game (README "Character Studio 3D", Face). Next: 2 accessories on any bone.
- Anime templates (Daniel 2026-12-14, before QoL 2): body + proportions done; swing bones for hair / cloth done
  (README "Character Studio 3D", Swing bones; new parts in characters/bases/anime_parts/). Female anime base search
  dropped by Daniel. Anime shading done (README "Character Studio 3D", Look). QoL 2 accessories on any bone done.
  QoL 3 presets + favourites done (characters/charstudio3d/presets.json). Next: QoL 4 slot lock for Randomise.
- Daniel 2026-12-14: skip QoL 4-7. QoL 8 "as many free outfits / hair as possible" done with the CC0 Proxy wardrobe
  (199 items fitted to both UBC bodies, README "Character Studio 3D", Anime wardrobe; style steer: anime / modern, no
  medieval default look). Also seen, not added (paid, Daniel would need to buy and download them): Quaternius UBC
  Source tier (20 hairstyles) and Modular Character Outfits Fantasy Source (12 outfits / 82 parts), both CC0.
  #9 refit done (README "Character Studio 3D", Refit to the body shape): parts pushed back out to their modelled
  gap after each bake, accessories follow bone thickness / length and bust / glutes. Checked headless on heavy / slim
  bodies (Quaternius, anime and Proxy parts; 0 moves at neutral) and in the game; not on Windows.
- Daniel 2026-12-14 evening: "proceed with the next" = back to the skipped QoL items in order. QoL 4 slot locks for
  Randomise done (README "Character Studio 3D", Slot locks). QoL 5 A/B compare done. QoL 6 shared colour palette done
  (README "Character Studio 3D", Colour palette; adds part Dye, read by the game too). Next: 7 mirror a part.
- Daniel 2026-12-14 (before QoL 7): more / better female hair. Added 7 VRoid sample hairstyles (vroid_hair.py,
  README "Anime hair (VRoid)", CREDITS vroid_hair). Free anime hair with a licence we can check is rare: CC0 searches
  on Sketchfab / OpenGameArt found nothing else usable. Next idea: Daniel makes hair in VRoid Studio and the same
  script fits it.
- Daniel 2026-12-14: loaded the packs he downloaded (8 Google Drive files) with rigged_import.py: Freya hair + 3
  clothes, 105 strand hairstyles (README "Supplied packs"). Their source / licence is unknown (CREDITS supplied_parts):
  ask Daniel for sources before any release. Lucia_gta6 is deliberately left out (commercial game character).
- Daniel 2026-12-15: more base templates (README "More base templates", base_import.py): 4 VRoid, QueChan, Kzu, Freya,
  2 mannequins (the mannequins look like Evermotion Archinteriors 7 stock; Daniel chose to add them anyway). Parts are
  not fitted to these bases yet (proxy_import / vroid_hair / rigged_import target the UBC bodies only).
- Daniel 2026-12-16: original rigs (README "Original rigs"): every base keeps its own bones (`pb_bone_map`), Lucia
  (Daniel bought it) added as a base on its own rig via the new `mhx` kind, and every asset credit set to "unknown"
  (all CREDITS files; old notes in git history). Old note above about leaving Lucia out is superseded.

## World generation: assets, kits, presets, landforms, composer, regions (2026-12-13 / 14)

Read the README sections "Collected art assets", "Baked kits + planet presets", "Landforms", "Landscape composer" and
"Regions" for the full feature notes. Everything below is merged to `main`.

**Done:**
- **Free art collected** (PR #528): CC0 / MIT environment kits, FX textures and base characters. Credits are in
  `v3/assets/env/CREDITS.md`. Daniel asked for paid / licensed packs "without paying"; that was declined (no piracy,
  public repo). Only CC0 / MIT art goes in, and per `v3/STYLE.md` no models taken from other games.
  - Downloads work from `kenney.nl` (needs a browser User-Agent), `polyhaven`, `quaternius`, `opengameart` and
    `itch.io`; these are on the environment's allow list.
- **Planet kit themes** (`v3/js/envkits.js`): each planet is dressed with one kit theme (nature / village / city /
  sci-fi, plus the baked garden / jungle / dunes / metropolis).
- **Baked kits, wind sway and 8 presets** (PR #533): kits baked with `@threenative/procedural-environment` (MIT).
  `EnvKits.addWind` sways leaves and grass. `v3/js/planetpresets.js` drives the "Planet preset…" menu in World Studio 3D.
- **Landforms** (PR #534):
  - Mountain forms peaks / massif / range, with scatter / ring placement.
  - Valley forms hollows / gorges (cut through the mountains).
  - Hill forms bumps / domes.
- **Landscape composer** (PR #536, `v3/js/landscape.js`): 36 kinds of link between mountains, valleys and hills, 7
  compose styles, and scenery zones that follow the land.
- **Regions** (PR #544, `v3/js/regions.js`, new `regions` section in World Studio 3D): urban (city or village),
  rural farms, swamps, deserts and caves, each laid out as one place.
  - **Synergy:** `Regions.allow` filters the loose scenery per region and `Regions.tint` paints the ground under it.
    Regions are spaced apart and stay off mountains where possible.
  - **Terrain additions** (`world3d.js`): strip passes 2 = flatten and 3 = cave carve, run in the order `PASSES =
    [0,2,1,3]`. Smooth zones (`tSm`) remove terrace steps locally. `hNoCave(u)` gives the height with caves left out
    (the cave roof). Lakes may carry `always` / `level` / `color` / `region`.
  - **Cars:** new `v3/assets/env/vehicles.glb`, Kenney Car Kit (CC0).
  - **Presets:** new Heartland preset with all five region types. Regions are also on Neon Metropolis, Sakura
    Shrine, Desert Colossus and Frozen Peaks. `applyPlanetPreset` turns regions off unless the preset sets them.
  - **Kit loading:** the game preloads the region kits (`main.js` `envKitsFirst` with `Regions.kitsFor`). A world
    asks for missing kits itself (`EnvKits.loadKits`) and rebuilds when they arrive (`kitWait` / LISTEN).

**How it was checked (all headless, Chromium with SwiftShader):**
- World Studio 3D renders framed on each region.
- 30 seeded builds across the 5 region presets: 0 errors, 0.3 to 1.7 s per world.
- The game page loads with 0 errors.
- **Not checked:** Windows / Edge, frame rate in a real fight, fighting inside a cave (roof fade, camera), or
  driving / smashing cars in the game.

**Test scripts (in the session scratchpad, not committed; recreate them if needed):**
- Serve the repo over http and open `v3/tools/worldstudio3d.html` with Playwright.
- `selectOption('#presetSel', id)`, wait about 15 s, then read `world.regions`.
- To frame a region: set `world.Q.setFromUnitVectors(region.c, UP)`, call `world._place()`, then move `cam` / `ctl`.

**Known gaps and ideas (next steps, none started):**
1. **Swamp needs Water on.** `_planWater` returns early without water, so the basin stays dry. A swamp could force
   its own water body.
2. **Desert Colossus** (55 m planet, 3 great mountains) sometimes fits fewer than 2 deserts. Its deserts were
   shrunk to 30 m, but the seed loop was not re-run after that change.
3. **Cave mouth.** It is aimed towards the start, so with `start_in` it can face a town. Regions planned after the
   cave avoid its mouth, but the mouth itself does not pick an open side.
4. **Village roads have stall carts in place of cars** (`cars_pct` × 0.25). The village farmhouse uses
   `_kitBuild('house')` and falls back to a hand-made house when the village kit is missing.
5. **Possible next requests:** traffic that drives (cars on lane paths), rivers through the farmland, an oasis
   inside a desert, roads joining towns to farms, more cars at night with lit windows.
6. **Old request: FX Studio 3D movement that doesn't home in on the target.** It was already built 2026-12-01 (see
   "FX Studio 3D free movement" above). It is not checked in the game on Windows yet. The 2026-12-14 session wrongly
   reported it as still open.

## Rig layers after the clip (2026-12-15)

Daniel asked for research on professional rigging, then "plan it out and follow the plan". The report (Claude Doc
"Advanced rigging for V3") ranked 7 additions; all are optional layers that leave every clip as it is when off.
Built: `v3/js/rigpost.js` (README "Rig layers after the clip"): 1 inertialization, 2 feet on the ground, 3 look at
the opponent (PR #552), 4 forearm twist bones (every body, added at load, PR #553), 5 hair follows the body (VRM center) + a swing-bone
fix for multi-mesh hair (PR #554), 6 stride matching for run clips (PR #555), 7 face override rules. All 7 layers built. Still open from 5:
reading a VRM file's own spring settings in base_import.py; long hair lifting off the back (chains hang from Head).
- **Checked headless:** layers off = bone matrices identical to `main`; IK reaches every reachable target (0 mm);
  look-at within 1.2 deg; 40 s Watch fight with layers on, no errors. **Not checked on Windows / Edge.**
- Test scripts were in the session scratchpad (Playwright, `file://` works for the game page; to frame a fighter on
  the planet, place the camera with `bendP(...)` because the world bends in the vertex shader).

## Sultry catwalk walk (Doodo 2026-12-19)
- Asked: a seductive female walk cycle on the female base rig from four reference videos (ZZZ character, front / side /
  back / 3-4). He picked: library move usable on any female (not baked into one character).
- Done: `fm_catwalk` (Feminine) by `v3/tools/library/gen_walk.py`, in `ual_moves_drafts.glb` as a draft; README
  "Authored feminine walk". Scored by a reviewer agent against the reference stills (4 -> 6 -> 6.5 -> 7 -> 8 / 10 over
  passes). Open notes from the last review: arms could swing a little more forward with elbows tucked tighter, the
  shoulder counter-roll could be stronger, hands softer on the forward swing.
- Doodo's notes on it (same day, "very good, just a few tweaks"): shoulders pulled back too much, hands clipping the
  legs, leaning slightly forward, side-to-side sway too much ("only around her waist ... from her body frame"), arms
  flailing. Fixed in gen_walk.py: clavicles no longer pulled back, lean -1.7..+1.9 deg, the pelvis shifts toward the
  planted foot while the chest counter-rolls so the neck travels +-1.4 cm and the shoulder line +-4 deg (was +-13),
  hands 18.5 cm off the thigh bone, hand swing +-0.15 m, less arm overshoot. Reviewer 8.5/10.
- Round 3 ("almost perfect"): head rocked back and forth; steps read as on the toes. Fixed: heel strike at 18 deg
  toes up (`HEEL_PITCH`, ankle `HEEL_Y` keeps the heel on the floor) and the foot arrives level, not pointed
  (`PASS_PITCH` 14), rolling flat by the next key; pelvis / chest pitch wobble cut (`HIP_BOB` .4, `SPINE_BOB` .3), the
  head counters the body's nod (`HEAD_STEADY` / `HEAD_SHIFT`), head overshoot 6 %. Head pitch range 4.4 -> 0.9 deg.
  Reviewer 9/10.
- Round 4 (after approval, "fix how the arms, wrist and hands flow ... not collide and clip her hips"): measured on
  Lucia's skinned mesh (jiggle on), each hand sank into the hip ~15 frames a cycle as that hip swayed out. Now the
  elbow is tucked in (`ELBOW_OUT`) and the forearm takes the hand around the hip: more elbow bend + the hand a little
  forward / out only while that side's hip is out (`ARM_FLEX_HIP`, `ARM_FWD_HIP`, `ARM_HIP`, eased); the arms trail the
  pelvis ~2.5 frames (`SWING_LAG`), swing -0.20..+0.15 m, forearm turns with the swing (`PALM_IN`), fingers trail
  (`WRIST_LAG`) and cascade (anim3d open-hand key `cascade`, new, optional). 0 frames inside the hip, gap >= 2 cm.
  Widening at the shoulder instead read as an A-shape (reviewer 6.5). Reviewer 8/10.
- Approved by Doodo (2026-12-19, "approved"): `approved: true`, now in the main pack `ual_moves.glb` (77 moves). Not applied
  to any character's `walk` action.
- Known, not from this clip: Lucia_Female's left shoe sole stretches into a long bar in Rig Studio 3D Test on every
  walk (the game's own mocap walk too): a skinning / toe-bone issue of that body.

## Fitted wardrobe (2026-12-24)
- Doodo: clothes / hair must never destroy the mesh they go on, must fit any character, need real placement settings, and
  the old assets were to be replaced. Done: `v3/js/garment3d.js` + `v3/js/wardrobeui.js` + `characters/bases/wardrobe`
  (README "Fitted wardrobe"). Old parts are hidden behind a tick box, not deleted.
- Checked: body index / points / weights identical with clothes on and off (Lucia, VRoid); 0 triangles removed on every
  base; run and attack in studio and game.
- Fixed on the way: `rigpost.js rigTwistPrep` left a studio character's outline on the old skeleton, so dark spikes ran
  from its forearms to the ground in the game.
- Freya dressed: 42 s -> 14 s to build on the test machine (`c3dFit` is skipped while the body is as modelled).
- First review found cloth spikes at bent knees (62 cm worst stretch), hair through hats, low shirts on Mannequin Male
  (its shoulder joint sits 13 cm low: `gfCarry` now reads the flesh too), two pieces left on by fast clicks. All fixed;
  Second review: knees through long robes, a pinched jeans crotch, skin through trousers worn under a skirt.
  Robes now follow the lifted thigh; the price is more stretch at the front of a long skirt in the run (worst thread 19 to
  25 cm for a moment, seen as a taut panel, no spikes).
- Jiggle: `rfJiggleBake` once took a long robe for Lucia's thigh skin and re-shared her weights while it was worn; worn
  pieces are now never the body (`rfJigWorn`). Checked: 9 pieces x 6 bodies (Lucia and Freya with jiggle) leave the
  body's points, faces, weights and jiggle bones identical.
- Third review: skin through tall boots under a robe, a jagged light patch on trousers in idle (normals averaged over the
  fold in `gfWrite`), robe sleeves sliding out of the armhole (`gfSew`), skirts thrown up by the knee (limit in
  `gfClothStep`). Long Loose, Dungarees, Tiered Skirts and Baseball Cap dropped as too weak.
- Fourth review: knees through trousers in a sprint (skin slimmer inside fitted trousers), skirts standing out level (they
  now hang from the knee), Shift Dress and Harem Trousers dropped (they fight the fitting).
- Fifth review: bare strips at the belly / hip crease in the run seen from the front. Cause: low waistbands, short hems, and
  the band following the thigh. Fixed (`gfWaist`, hip hold, covered islands in `gfUnder`). Checked by counting: paint
  covered skin red (c3dUnder > .95 in the shader), everything else flat, count red pixels round the hips over tops x
  trousers x run frames x 3 views; only crop tops show any. Do that count after every change to the fitting.
- Sixth review: toes through shoes, socks through trousers, long hair swallowed by tops, glasses too high on anime faces. Causes: the
  "slimming" (3.5 cm) turned thin toes inside out, so it fades out above the ankle; the sock files carry a wrong layer (always
  `GF_LAYER.socks` now); hair was never pushed off the clothes; face pieces followed the skull, not the eyes. `gfOver` took hems
  of the same sheet for a second layer (torn sleeve edges): pairs within 6 rings no longer count. A heel below a tilted shoe's
  sole counts as inside the shoe. A kimono's front slit does open over the leg in a run: that is the garment, not a leak.
- Seventh review: legs thin as sticks beside the hem (the slimming under free cloth), the Kimono tearing the shoe under it (the robe's
  far side won over a shoe drawn 8 cm deeper), Tiered_Dress opening at the waist (skirt top was free cloth on other bones).
  Known, left: in one or two frames of the crouching run a short hem slips behind a sharply raised knee (Keyhole_Dress on
  vroid_female t0.6), and an extreme lounging idle folds Monk_Robe hard.
- A knee drawn up high (floating idle) came through long robes: the body's skinning laid the cloth on the knee, gravity then
  dropped it past the knee and the capsule pushed it out underneath. `gfClothStep` now lets cloth whose skinned spot is on a
  knee swing but not fall below it. (Extra collision passes and triangle collision did nothing: the cloth was already past it.)
- Every page that loads `char3d.js` must load `garment3d.js` just before it (Interaction / World Studio now do).
- Gloves / socks: fingers and toes only follow, they are never pushed off the skin.

## Interaction Studio 3D (Daniel 2026-12-24)

- Built: `v3/tools/interactionstudio3d.html` + `v3/js/interactstudio.js` + physics `v3/js/interact3d.js`; scenes saved in
  `characters/scenes/` and listed under "Scenes" in every studio. How it works: README "Interaction Studio 3D".
- Checked headless on rendered frames: punch, hook, sword blow, a sprint into two people, get-up, the same body twice,
  VRoid / UBC / YW / QueChan / Freya / Lucia bodies, save -> edit in Rig Forge 3D -> back in the scene. Not on Windows.
- Second pass: neck limit, dents saved with the scene (`js/skindent.js`), World Studio plays + places scenes
  (`js/worldscene.js`, `js/sceneplay.js`). Dents need the same skin; the game plays no scenes.
- Ideas, not built: grabs / holds (hands that attach), scenes played by the game itself.
- Anchors (2026-12-24): a joint locked to a spot, the body works around it (README). Only a quick physics run with a
  punch was done, Daniel asked to skip the testing; not checked on Windows.

## Face Studio 3D (Daniel 2026-12-25)

- Built: `v3/tools/facestudio3d.html` + `v3/js/facestudio.js` + runtime `v3/js/face3d.js` (README "Face Studio 3D", RIG_SPEC
  section 18). His picks: own studio, "heightened anime-game" strength with a slider, Lucia only first, studio first and the
  game after he approves the faces. Bones only, never shape keys.
- Lucia's saved face weights were repaired (`v3/tools/face_weights_restore.py`); her face in the game looks the same.
- A PC that kept an older `Lucia_Female.rig.json` showed the lips stuck together: `rfApply` now repairs face points on load
  (`rfFaceBack`), Weight Studio no longer smears them (RIG_SPEC section 18).
- Mouth and emotion faces approved ("looks good", 2026-12-25). Eyes-only presets reworked, 20 in all, with iris / pupil size and
  creases round the eyes: approved ("looks good", 2026-12-25). Mouth-only presets reworked, 25 in all, with creases round the
  mouth and clean lip corners.
- His four reference sheets (45 faces, 2026-12-25: "refine our current existing presets, while also adding additional presets"): every
  sheet face is a ready emotion now, from 24 new eye and 25 new mouth presets; glare, sad, tired, smug, wink, smirk, frown refined;
  cards grouped by mood. His verdict: "amazing job with these facial builds".
- **Base templates + Lucia's rig as the default of every face (2026-12-25)**: he stopped the fight hookup and asked for this instead.
  `facefit.js` fits her rig to the 10 other faces at load (RIG_SPEC section 18); Face Studio's "On" list opens any base body or
  saved character. Open leftovers: Kzu's shut eye shows a sliver from the far side; the added teeth are narrower than the
  widest smile (UBC, YW, Kzu); no fangs on own teeth. A new base body: open it, look at every mood, correct `FF_MARKS` if needed.
- Checked headless on rendered frames, not on Windows.
- Next only when he asks: the game (faces on actions, hits, KO) in place of the shape-key moods.

## Wild world: creatures (Daniel 2026-12-26)

- He picked Apex + Worldwalker from the team-mode rounds and asked to see the creatures live in the world first, **no game mechanics yet**.
- Built: title > Wild world (`js/wild.js`, `js/creaturecast.js`, `js/creatures3d.js`, `assets/creatures/`; README "Wild world").
- Claude's calls, not his: which creature lives where, planet sizes, own mode instead of the normal fight, the N / M / B / H keys.
- Checked headless on rendered frames, not on Windows; frame rate on his PC unknown.
- **Creature library (2026-12-26)**: "fill up the enemy repository with all the shortlisted creatures". 105 more creatures (`js/creaturelib.gen.js`, README "Creature library").
  Not placed on any planet: Monster Studio does that. Still out: 5 whose licence does not allow a public repo or is unclear, and 5 Quaternius packs (their download was
  over its daily limit). 9 have `held: 'moves'` until the repo is private. Which moves each one still needs = `lacks`.
- 2026-12-26 Daniel: "start working on the animations of the creatures": hurt (flinch back), death (fall to the ground), dead (lying, ragdoll ok),
  basic attack for every creature. Done for the 18 of the world (`tools/creature_moves`, README "Wild world"): own clip where it reads well, else made;
  reviewer agent scored every creature 8+/10 (contact sheets, not checked on Windows). Runtime plays them (Pop.hurt / attack / kill, up after 20-25 s),
  test keys Z / O / X; still no damage. The 105 library creatures (`lacks`) are not done. Claude's calls: which way each body falls, own vs made per clip,
  the 20-25 s get-up, the test keys.
- **His own 46 downloads (2026-12-26)**: "sort and insert to the relevant libraries". Open licences in the repo, the rest in a pack only on his PC (`v3/local`, README
  "Mr D's own downloads + the Local pack"; never commit it). Claude's calls: which creature gets which rank / themes / size, cities cut into single buildings and scaled
  down for the small planet, people and ship as scenery that stands still, the bodies' own moves left out. Fixed on the way: "Place it for me" sent sea creatures to
  Heartland, whose lakes are dry; they go to Overgrowth now. Not checked on Windows.
- Next, when he asks: the mechanics (fighting creatures, levels, teams of four, the Worldwalker as the final fight).

## Caves, tunnels and running water painters (Mr D 2026-12-26)

- Asked: a "cave" painter (holes into mountains, tunnels into the ground) and a "running water" painter (water as normal; an opening in its space lets it flow into the
  channel). Built: README "Caves, tunnels and running water" (`js/cave3d.js`, `js/flow3d.js`).
- His pick on a card: once its bank opens, running water **runs dry**. "Keeps flowing (a spring)" stays as an option on the brush.
- Claude's calls, not his: cavern and shaft brushes, crystals that light the rock, see-through roofs while painting, tunnels ending in the rock by default, craters opening a bank.
- Checked headless on rendered frames and in simulated fights, not on Windows.

## Breast base set replaces the chest (Mr D 2026-12-26)

- Asked: switched on, the set must replace the mesh that is there, not lie over it, with no visible seam. Built: `rigfit.js` `rfBaseOff` / `rfBaseCut` /
  `rfBaseScene`; how it works and what was measured: BREAST_PHYSICS 10.6.
- Claude's calls, not his: a body's own breasts are flattened first; on a narrow chest the set is made smaller so it stays off the arm and the midline.
- Checked with measurements headless (gap, shading, texture, folding in clips), not by eye on a textured body and not on Windows.
