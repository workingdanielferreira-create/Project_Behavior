# Project Behavior V3 — 3D

The 3D game, built on Playtest 2 (*Behavior 3D Playtest v2*), now in its own window.
Self-contained like `v2/`: nothing outside `v3/` is touched.

## Update

`update_v3.bat` (here) or `Update V3.bat` (game folder) runs `tools/update_v3.py`: asks GitHub for the newest
commit on `main` and its file list (one API call with every file's git blob hash), compares it with the local copy
(local hashes cached by size + modified time in `.update_v3_cache.json`) and downloads ONLY the files that differ,
8 at a time from raw.githubusercontent.com pinned to the commit, each checked against its hash (Daniel 2026-12-15:
the old route pulled the whole ~400 MB repo zip every time, 10+ minutes). The full zip is only the fallback when the
file list can't be had or more than 20 downloads fail. It writes only the V3 parts that changed — `v3/` (game + Rig Forge 3D + FX Studio 3D + World Studio 3D), `Rig Forge 3D.bat`,
`FX Studio 3D.bat`, `World Studio 3D.bat`, `Update V3.bat`, `tools/fx/studio/` (FX runtime V3 uses) and `characters/`. Local edits to `characters/`
files (e.g. a .glb saved from Rig Forge 3D) are kept, using the same `.sync_state.json` record as
`update_latest.py`; a characters/ file the record never saw is copied into its folder's `_backups/` before it is
replaced (Rig Forge 3D's "Load previous versions" lists it). The 2D game files are left to `update_latest.bat`. Afterwards it asks:
1 = V3 game, 2 = Rig Forge 3D, 3 = FX Studio 3D, 4 = World Studio 3D, Enter = nothing. Installed commit: `.last_update_v3.json`.

## Run

```bat
run_v3.bat
```

Opens the game in an Edge or Chrome app window. The window has no address bar,
gets its own taskbar icon and keeps its own profile in `v3\.window-profile`.
F11 = fullscreen, Alt+F4 = quit. It works offline, because three.js r128 is
bundled in `lib/`. If neither browser is found, it opens `index.html` in the
default browser.

## Screens

Title → Fight / Training / Teams / Settings / Controls / Fullscreen. In a fight: Esc or P
pauses (Resume, Restart, Settings, Controls, Quit to title). After a fight:
Results (Rematch, Change teams, Title).

**Teams = the character select** (Daniel 2026-12-04, design `docs/superpowers/specs/2026-12-04-v3-character-select-design.md`):
your 3 slots and the enemy's 3 on the left, a portrait grid of every fighter in the middle, the selected fighter standing in
its idle clip on the right (the shown fighter changes only when you CLICK a card or a filled slot, Enter / pad A; hovering
changes nothing) (its own small WebGL renderer, `teamview.js`, freed when you leave the screen; drag / right stick
turns it). Under the grid: the fighter's description, HP / speed / reach bars and EVERY move as an icon, grouped (Combo,
Specials, Ultimate, Holds, Air & dash, Defence, Forms, Tag); hover / focus an icon = name, description, damage (sum of the
move's effects' `battle.damage`), cooldown, or "Triggers when ..." for a move gated by conditions. Picking fills the active
slot (gold / red border) and moves on to the next empty one: a full match is 6 clicks. Right-click a card = the enemy's next
slot; drag a card onto a slot, or a slot onto a slot (swap); ✕ / Delete clears a slot. Presets ▾ saves / loads / deletes named
teams (`settings.teamPresets`, max 12); Random, Swap, Mirror (enemy = yours), Clear. Fight needs all six slots; an unfinished
edit never reaches `settings.teams`. Keys: arrows move across the whole screen (nearest item that way), Enter picks, Del
clears, `[` `]` previous / next slot, Y switches side, F fights. Pad: D-pad / left stick move, A picks, X clears, Y side,
LB / RB slot, Start fights, right stick turns the model.
Move text + icons: `movedesc.js` writes each description from the move's data (FX technique, movement, blink, defend type,
hits, armour) and phrases its conditions from `conds3d.js`; `moveicons.js` = 28 SVG glyphs picked from the FX technique /
primitive / movement / group (same glyph twice on one fighter = numbered). FX Studio 3D's action panel overrides both:
**Description** (`action_settings[a].description`, empty = auto, shown greyed) and **Icon** (`action_settings[a].icon`, Auto
= picked). Test: `node v3/tools/test_movedesc.js` (needs `v3/data/kits.gen.js`, run_v3.bat builds it).

**Training** (Daniel 2026-11-23): your one fighter alone on the field with practice dummies (no opponent team).
The Training screen is a top-down map of the arena: click = drop a dummy (up to 8), drag = move it, right-click /
Delete = remove it; the panel picks your fighter and, for the selected dummy, its behaviour (**Stand** = never moves
or acts; **Guard** = blocks every hit, parries by chance; **Fight back** = its character's AI at half damage), its
character and its height (an air dummy hangs there). Saved with the settings. In training nobody is K.O.'d (HP refills
1.5 s after the last hit), a knocked-back stand / guard dummy drifts home, and the top readout shows the combo (hits
no more than 1.1 s apart), its damage, the best combo, the last hit and damage per second. Your target is the nearest
dummy; FX hit every dummy they touch (FX Studio 3D, 2026-11-24), and so do shots and the stand-in kits' melee. Pause → Training settings edits the dummies live (Back rebuilds them, your fighter keeps its state);
Restart training starts over. With no dummies your fighter only acts on your inputs and faces the way you move.

Hands-on is the core game and the default control level (Daniel 2026-12-03; Tab cycles Watch / Commander / Hands-on). **Attacks are on the mouse (Mr D 2026-12-27):** left click = normal chain, Ctrl + left click = special, wheel click = ultimate, L = special 2, Shift + Ctrl + left click / Shift+L = EX; hold the button for the hold action. The letter keys J / K / I no longer attack, and lock-on is T only. The first click after the cursor is free only captures it. In the notes below, "J", "K" and "I" name those three attack slots (their codes in `input.js` are still `KeyJ` / `KeyK` / `KeyI`, which the gamepad sends). Parry = right mouse (or Ctrl+Space). A left click during a chain hit waits for that hit's **Chain cancel at (%)** (FX Studio 3D, default 60 %). Held WASD keeps its world direction through a camera cut until you change keys.

Menus work with the mouse or the keyboard:

- Up / Down: move between items
- Left / Right: change a value
- Enter: press
- Esc: back

Settings and teams are saved between sessions.

## Code layout (`js/`, loaded in this order by `index.html`)

| File | What it holds |
|---|---|
| `world3d.js` | **the little planet** (shared with World Studio 3D): settings schema + defaults, the globe bend (vertex shader), ground, sky, atmosphere, ground cover, destructibles, debris, craters / trenches / scorch |
| `impact3d.js` | **Impact FX** (shared with World Studio 3D + FX Studio 3D): 10 anime environmental impacts (settings schema + World Studio sections, closed-form pieces, instanced cel + ink pools); see "Impact FX" |
| `core.js` | constants (arena size, tick, body size), world settings + planet flag (`WORLD_CFG`, `PLANET`, `MAPW` x `MAPH`), maths helpers |
| `settings.js` | saved settings (control level, speed, camera, quality, teams) |
| `kits.js` | stand-in kits (fallback when `data/kits.gen.js` is missing) |
| `starline3d.js` | **Starlines** (Sueko's signature): beams marked `starline3d.draw` leave lines of light in the air, Starfall (`starline3d.ignite_ms`) detonates them, crossings = NOVA, a triangle = CONSTELLATION cage, a foe dashing through a line cuts it, condition `starlines` (loaded before realkits.js) |
| `realkits.js` | real kits from `data/kits.gen.js` → V3 kits (actions, triggers, dodge, movement) |
| `renderer.js` | WebGL renderer, scene, toon / ink / additive materials, 2D→3D mapping (`V`, `VA`) |
| `arena.js` | the flat arena (planet off): floor, sky dome, floating rocks, pillars, rim, stars (`arenaG`) |
| `planet.js` | the planet in the fight: new world per fight, globe roll (anchor), collisions with pillars / scenery / buildings, shots blocked, blasts, craters, trenches, gravity numbers `GRAV` |
| `lod3d.js` | **efficiency layers** (framework): distance layers bubble / near / far / horizon, view layers in / edge / out (frustum, grown frustum, horizon test behind the home planet), size + hysteresis + stagger conditions, `lodRate` (cosmetic sim rate per layer) |
| `space3d.js` | **the planet system**: three planets (satellite World3Ds placed from system space), gravity wells + handover, space mode (fighters moving in system space), planet leap (V) + AI seek, soft edge, planet HP / cracks / shatter, far-opponent marker, planet HP bars, layer readout |
| `impactlive.js` | Impact FX in the fight: world events (splat, landing, heavy hit, K.O., FX impact, scenery break, knockback slide) + FX Studio 3D per-action ground impacts |
| `fx.js` | **FX design**: primitives (slash, ring, dome, sparks, dust, star, crack, streak, moons, blades) |
| `state.js` | world state, timers (`later`, `ms2t`) |
| `rigpost.js` | **rig layers after the clip** (Settings > Rig layers): inertialization, feet on the ground, look at the target, forearm twist bones |
| `glbody.js` | **.glb body**: parses `data/body.gen.js` once at boot, gives each fighter a skinned copy (toon + ink, kit colour), picks its clip from the fight state |
| `models.js` | **fighter rigs and models** (`buildBody`) |
| `movestyle.js` | **movement styles** (FX Studio `movement_style` phases) + intent speed table |
| `tempo.js` | fight rhythm intents (port of `laser/tempo.py`) |
| `director.js` | director heat: calm / build / burst |
| `motion.js` | drift & snap motion (+ the fixed Space dash's target, `input.js`) |
| `airdash.js` | air + dash attacks: `attack_air_*` / `attack_dash_*` / `attack_air_dash_*` replace a key's plain action while airborne / dashing |
| `sprint.js` | **continuous movement + sprint**: speed levels Lv1 / Lv2 / Lv3, Shift (hold / double-tap), AI sprint choice, eased velocity |
| `gravity.js` | jumps: R = jump / double jump, F = fast fall, gravity; flight (R / F climb / descend) only for kits that can fly |
| `combat.js` | actions, triggers, hits, damage, stun, K.O., reactions, tagging, projectiles |
| `cleave3d.js` | **Ground cleaves** (shared with FX Studio 3D + World Studio 3D, hooked in by `fx3d.js`): a sprite effect with `fx3d.cv_style` set = one 3D cleave: fissure / furrow / cross crater / pressure wave / sky blade, slabs, light geysers, debris, its own hits; cuts the planet through `planet.js planetCleave` -> `world3d.js cleaveOp` |
| `flame3d.js` | **Black flames** (`FLAME3D`, shared by the game + FX Studio 3D, hooked in by `fx3d.js`): a sprite effect with `fx3d.am_style` set = Amaterasu, folded black fire that lights on the target and burns outward (README "Black flames") |
| `eblade3d.js` | **Ethereal blade swarms** (shared with FX Studio 3D, hooked in by `fx3d.js`): a blade effect with `fx3d.eb_swarm` on = one 3D swarm: portals, hundreds of blades, formation, strike, 3D blade hits |
| `drawpath.js` | **drawn paths** (shared with FX Studio 3D; editor `pathedit.js`): an effect or the body rides a hand-drawn line with timed checkpoints |
| `fx3d.js` | **FX 3D runtime** (shared with FX Studio 3D): the basic FX kinds as 3D cel-shaded shapes, the rest as FX Studio's 2D drawings on cards placed in 3D, 3D anchors from the bones, every-enemy hits (3D shapes hit with their 3D shape), `move3d` planner |
| `fxlive.js` | real kits' FX in the fight (one `FX3D.Runner` per fighter) + per-action 3D body movement (`move3d`) |
| `bladehop3d.js` | **Blade hop**: hop blade beacons in 3D, the Blade hop chain (throws real 3D blades, blinks onto blades), move3d "blinks onto a hop blade" |
| `parry.js` | the old parry window (used when Parry & block is off, and by stance.js), shot reflect / deflect, counter damage |
| `parryphase.js` | **parry & block**: tap = timed parry (perfect / good / whiff), hold = block (walk / run, no attacks or dash), left-click counter window, the ring cue, AI rolls |
| `combo.js` | knockback combos (juggle, redirect, decay + cap, break free, auto chase) + lock-on (T) |
| `hittime.js` | **real hit timing**: when each action's hits land (FX data, then measured from real hits, kept per character), `incoming()` for real kits, the tell glint on the attacker before a hit on you (Settings "Hit timing") |
| `stagger.js` | **stagger bar**: hits / perfect parries fill it, full = dazed 3 s (+30 % damage taken, no combo cap), an ultimate on a dazed target = FINISHER; Settings "Stagger", per character in FX Studio 3D |
| `energy.js` | **energy meter** (3 bars): earned by hits, perfect parries / snaps / clash wins, damage taken and a trickle; spent on EX specials (Shift + Ctrl + left click / Shift+L), the ultimate (full meter, replaces its cooldown), flash cancel and break free (Shift+Space); you and the AI; Settings "Energy" |
| `chain3d.js` | **team chain attack**: a break you cause slows time and shows your bench partners (Q / E); the one you pick cuts in with its `chain_attack` (else `switch_in`) on the dazed target and leaves again, up to 2, then wheel click = the ultimate finisher (full meter); the AI chains too |
| `clash3d.js` | **clashes**: melee hits landing together lock (left click / parry on the flash, raced against the AI), slash FX touching lock the same way, shots meeting burst (the stronger flies on), held / travelling beams meeting head on = **beam struggle** (mash left click, the winner overwhelms); Settings "Clashes" |
| `sfx.js` | **sound**: synthesized Web Audio effects (hits, blocks, parries, breaks, KO, dashes, jumps, landings, strike whooshes, shots, transform, tell glint), quieter + duller with distance from the camera; Settings "Sound" |
| `pad.js` | **gamepad**: buttons sent as keys (A jump, B dash, X J, Y K, RB L, RT I, LB parry, LT hold lock-on, D-pad G / F / Q / E, View C, Start pause), left stick move (depth = speed, L3 sprint), right stick camera orbit, menus, rumble; Settings "Gamepad" |
| `fxlib.js` | **FX animation**: every action effect (`runFx`) |
| `fighter.js` | fighter creation, per-tick update, altitude, wall / ground splats |
| `wild.js` | Wild world mode: three planets full of creatures, no fighting yet (README "Wild world") |
| `creaturecast.js` | the creature cast (sizes, paces) + which ones live on which planet |
| `creaturelib.gen.js` | the rest of the creature library, 114 more (GENERATED by `tools/creatures_gen.js`) |
| `monsters3d.js` | your settings over the cast (rank, stats, levels, groups, places, times) = `characters/monsters3d.json`, shared with Monster Studio 3D |
| `creatures3d.js` | creatures living on the planets: herds, leaders, bosses, the Worldwalker |
| `training.js` | training mode: dummies (stand / guard / fight back), target pick, HP refill, combo readout |
| `input.js` | keyboard commands |
| `camera.js` | **the single-player camera** (Daniel 2026-12-06): your orbit (mouse + right stick), the assist (behind your movement exploring, opponent kept in view in a fight, lock-on), distance / fov by pitch, jump dead zone, punch-in + smooth shake, **action camera shots** for your fighter (plays `cam3d`), off-screen arrows. The old modes are archived in `archive/camera_modes_2026-12-06/` |
| `actcam.js` | **action camera shots** (data + pose, shared with FX Studio 3D) + the single-player camera's framing (`soloFrame`, `pitchK`, `SOLO` pitch limits), run by `camera.js` and FX Studio 3D's Game camera preview. The old modes' `gameShot` / `cinePose` / `evPose` are archived (`archive/camera_modes_2026-12-06/actcam_mode_shots.js.txt`) |
| `sightlines.js` | **clear sight lines** (move round obstacles, dither fade, X-ray), split out of the archived `cinecam.js` |
| `anim.js` | **animations**: pose, swing, lean, legs, recoil, flashes, shadows |
| `groundcheck.js` | ground check maths (feet vs the ground, 4 states), shared with Rig Forge 3D + FX Studio 3D |
| `groundsense.js` | each fighter's ground state `f.gnd` / `groundState(f)`, Settings > Ground check ring + log |
| `hud.js` | HUD, callouts, command bar, damage numbers, feel panel |
| `movedesc.js` | character select: a fighter's moves (groups, damage, cooldown / trigger text, auto description) |
| `moveicons.js` | character select: move icon glyphs (SVG) |
| `teamview.js` | character select: own small 3D preview (idle fighter, turntable) + portrait stills |
| `menus.js` | title, training (dummy map), teams (character select), settings, controls, pause, results |
| `main.js` | game loop, fight flow, boot |
| `worldlive.js` | live link to World Studio 3D: re-reads `characters/world3d.json` every second, rebuilds the planet on a change |

The files are plain scripts sharing one scope rather than ES modules, so the
game runs straight from disk (`file://`) without a local server. A file may
use anything declared in the files loaded before it. Code that runs at load
time has to respect that order; functions called later can reach anything.

## 3D bodies (spec)

In a fight every fighter wears ONE shared body mesh, `characters/ual_swordsman/ual_swordsman.glb` (RIG_SPEC section 8;
a placeholder until the final model, see RIG_SPEC section 10), tinted in its kit colour. `tools/build_kits.py` packs it
into `data/body.gen.js` (gitignored, rebuilt by `run_v3.bat`; ~10 MB with every character's clips). A kit whose folder
holds its own `<folder>.glb` (every character with joint data; only plain `ronin` and `nobody` have none) gets that
file packed too (`window.PB3_BODIES[folder]`): it holds only a skeleton + that character's clips (no mesh, 0.2-0.5 MB)
and `pb_body.weapons` {R, L}. `js/retarget.js` puts those clips on the shared body (unchanged while it is the
placeholder) and `js/glbody.js` merges them with the body's own hit / K.O. / dodge / air clips. Blades show on melee
kits only, in the hands the character's file names (`blade` right, `blade_L` left). No `body.gen.js` = stand-ins.
Clips: an action whose own clip is in the body (own bodies have one per 2D action, e.g. `attack_normal_basic`) plays it;
otherwise action -> `attack_normal(_N)` / `attack_special(_N)` /
`ultimate` / `transform` / `switch_in` / `defend`, stretched to the action's length; stun -> `hit_light` / `hit_heavy` /
`hit_air` / `knockdown`; K.O. -> `ko`; parry / block (and every parry window: Ctrl+Space, the AI's parry rolls) -> `parry` / `defend`; snap -> `dash` (the body's dodge when it has no
`dash`; neither = `sprint`), `dodge_back` going away; a DODGE snap (auto dodge / sidestep, Space) -> by its way vs the
facing `dodge` (Space + forward: `dash`) / `dodge_back` / `dodge_left` / `dodge_right`, each falling back to `dodge`; moving -> `run`, still -> `idle`, in the air -> `air_move` / `air`. Missing clips fall back as in `rig_spec.json`.

`RIG_SPEC.md` (+ `rig_spec.json`) is the rig + animation spec for 3D fighters: Mixamo bone
names, fingers, face set, weapon bones, FX anchor → bone map, clip list with fallbacks, glb export.

First 3D test fighter: `characters/ronin_copy/ronin_copy.glb`, built by `tools/blender/build_ronin3d.py`
(runs on Blender's `bpy` Python package, no Blender UI). `tools/blender/make_viewer.py` makes a
self-contained viewer page for any .glb. V3 doesn't load the .glb yet.

## Animations from the 2D moves (every character with joint data)

`python v3/tools/retarget2d.py [name ...]` (default: puck ronin_copy hooded_blades Sueko; pass any other folder) (numpy only, no Blender) turns a character's 2D animations into 3D
clips on the ual_swordsman body and writes `characters/<name>/<name>.glb`: one clip per action in its
`character.json` (same name, frame_ms timing, stored as 3-8 key poses: see "Clips are key poses + tweening"; loops for idle / run). It reads the per-frame
joint anchors (hip, chest, neck, head, shoulders, elbows, hands, hips, knees, feet, weapon tip):

- 2D x = forward, 2D up = up; the near (R) limbs are on the viewer's side.
- Depth is inferred (Daniel 2026-11-22): every bone keeps its 3D length; a 2D limb shorter than its rig length swings
  the rest into depth (upper arm / thigh outward, forearm / shin back toward the shoulder / hip line).
- Pelvis / chest turn from how far apart the 2D hip / shoulder points are; spine, neck and head follow the 2D line.
- The blade points at the 2D weapon tip; no weapon (Puck, Sueko) = blade mesh removed. A second blade in the far
  hand (Hooded Blades, `wtip2`) adds `Weapon_L` / `WeaponTip_L` (Weapon_R mirrored) + a `blade_L` mesh to that
  character's .glb, aimed at `wtip2` the same way. Hands closed, feet flat, lowest foot
  on the floor plus the 2D air gap; clips stay in place (the sim moves the fighter).
- From the body at run time: hit reactions, K.O., dodges, air / jump clips. Its other attack / locomotion clips are left
  out so the character's own clips play through the fallbacks; a character with `parry` but no `defend` gets
  `defend` = parry.

Ranged kits (pewpew, sniper ...) keep the hand aimed at their 2D gun tip; V3 hides the blade mesh on non-melee kits.
Re-run it after changing a character's 2D animation; touch up the result in Rig Forge 3D (re-running overwrites it).
The character files are clips-only (skeleton + clips, no mesh); `--body new.glb` re-solves every clip exactly on another
body (RIG_SPEC section 10). The first run also gives the shared body its left blade (`Weapon_L` / `WeaponTip_L` +
`blade_L`, hidden unless a character holds a second blade).

## Clips are key poses + tweening (Daniel 2026-11-22)

Every clip of every character (and the shared body's own clips) is stored as KEY POSES only: the channels hold
just the key times (60 fps grid) and scene extras `pb_keys` {clip: {e: [ease INTO each key]}} or, after a Rig Forge
3D save, {clip: {b: {"Bone.quaternion": [eases]}}} (each bone its own keys). The frames in between are filled in by
tweening, the same in all tools: u = ease(into-ease, position in the segment), rotations slerp, positions lerp; eases
linear / smooth / inout / in / out / snap / hold / back.

- `v3/js/keytween.js` (`ktExpandAll`): V3 fills in the frames when it loads a .glb (glbody.js, before retargeting).
- `v3/tools/keyreduce.py`: `reduce()` = fewest key poses whose tweening stays within 3 cm (blade tips 7 cm) of a
  dense clip, best ease per segment; `max_keys` caps it. `retarget2d.py` keeps 3..8 key poses per 2D-drawn clip (about
  a third of the drawn frames), `anim3d.py` keeps every authored key, `python v3/tools/keyreduce.py --body` did the
  body's mocap clips (within 3 cm).
- Rig Forge 3D edits the key poses themselves (see below); `anim_audit.py` tweens the same way when it checks.

## Authored key-pose clips (anim3d) + animation audit

The 2D-guessed clips break physics (Hooded Blades, 2026-11-22 audit: elbows / knees bending backward in 74 % of
frames, 46 % bending off their hinge, the body off balance in 50 %; the body's own motion capture: about 0 %). So
clips are now authored as key poses, one by one, and replace the 2D-guessed ones:

- `characters/<name>/<name>.anim3d.json` (format `pb_anim3d`): per clip a `length` and `keys`, each key = controls
  (hips pos / turn, spine + head turn, hand + elbow pole + blade direction per arm, ankle + knee pole + yaw / pitch
  per foot) and how the move into it eases (`snap`, `out`, `in`, `inout`, `linear`, `hold`).
- `python v3/tools/anim3d.py <name>` solves every 1/60 s on the rig: two-bone IK with poles where the elbow / knee can
  only fold about its own hinge (measured from the body's mocap) and within its range, forearm twist + wrist limits for
  the blade, an automatic elbow swivel that saves twist, clavicles that follow the arm, planted feet that never slide,
  arms in chest space (they ride with the torso), smooth curves through the keys. Baked at 60 fps (a thrust can snap in
  one frame) into `<name>.glb`; other clips in the file are kept. `--check` audits instead of writing.
  `--clips a,b` bakes / checks only those clips (use it when the file holds a clip edited in Rig Forge 3D that the
  spec still has an older version of). NOTE: a full `retarget2d.py <name>` rebuild regenerates every clip that is not
  in the spec from the 2D frames, so it wipes clips edited in Rig Forge 3D (e.g. Hooded Blades' attack_normal). The new clips are written onto the file's
  bones BY NAME (a Rig Forge 3D re-save can reorder the nodes), and `anim_audit.py` reads them by name too.
- `retarget2d.py` keeps authored clips when it rebuilds a character (`pb_body.anim3d` lists them).
- `python v3/tools/anim_audit.py <name | file.glb>`: per clip, frames with knees / elbows backward or off their hinge,
  limb / wrist past range, feet through the floor, legs crossing through, blades / hands through the body, centre of
  mass outside the feet, sliding planted feet, flips (a limb spinning > 120 deg in 1/60 s while its hand / foot stays
  put), plus "very fast" turns (info). Ranges come from the body's motion-capture clips. Exit 1 on a hard fault.
- Done: Hooded Blades `attack_normal`. The project skill `.claude/skills/v3-animation` has the workflow and what
  Daniel confirmed about each move.

## Rig layers after the clip (Daniel 2026-12-15)

`v3/js/rigpost.js`, called by `glbody.js` `glbAnim` right after the mixer, every frame, Solo + Battle (game only; Rig
Forge 3D / FX Studio 3D previews show the clips without them). They never change the skeleton, the skin, a clip or a
RIG_SPEC bone's setup: they nudge this frame's pose, and every bone they nudge is put back before the next mixer update
(`rigRestore`), so nothing builds up. **Settings > Rig layers**, each on by default; all three off = the old code path
(checked: bone matrices identical to `main` frame by frame over a scripted clip sequence).

- **Sharp move switches** (`rigInert`, `rigInertMs` 160): inertialization (Bollo, GDC 2018). A clip switch stops the
  old action and plays the new one at full weight from its first frame; the pose difference at the switch (per bone,
  rotation axis + angle and hips offset) decays to zero with a quintic that starts at the old pose's own speed (toward
  zero only, so no overshoot). Attacks / timed actions use `RIG_INERT_ACT_MS` 80 ms, state changes `rigInertMs`. K.O.
  and the first clip switch instantly, as before.
- **Feet on the ground** (`rigFeet`): grounded (`onGround`, not flying, not flipped / tilted by FX Studio 3D movement,
  not an airborne clip by `GroundCheck.airName`). Per foot: ground under it (`gH` minus craters / trenches) vs the ground
  the body stands on. A planted foot (sole within 12 cm of the floor in the clip, or sunk into it; sole = lowest of the
  Foot / ToeBase / Toe_End joints minus their bind-pose heights) lands exactly on that ground and tilts to its slope; a
  lifted foot keeps the clip's height over the ground under it. Steps capped at 0.35 m (body scale); the hips drop by the
  lower foot's step; two-bone IK per leg (knee keeps its own bend plane). Eases in / out at 8/s.
  Measured on 150 sloped spots (slope 0.15..0.8): idle sole-to-ground gap median 20.8 cm -> 0.5 cm, 90th percentile
  45 cm -> 4 cm; defend 5.8 -> 0.9 cm; attack_normal 3.2 -> 0.6 cm. Flat ground also fixes clips that sink their feet
  (Hooded Blades idle: 8 cm into the floor -> 1.5 cm).
- **Look at the opponent** (`rigLook`, `rigLookPct`): neck (40 %) + head (60 %) turn toward the opponent's Head bone
  (or 1.5 m above it), clamped 70 deg yaw / 35 deg pitch, eased (6/s), 55 % during an attack, off in K.O. / knockdown /
  getup / flips and when the target is more than 125 deg round (never wrings the neck). The head's forward comes from
  its bind pose (inverse bind matrix), never the scene's current pose.
- **Forearm twist** (`rigTwist`, 2026-12-15): `rigTwistPrep` (glbody.js `loadGlbBody` prep, once per loaded body scene,
  after every retarget) adds `LeftForeArmTwist1..3` / `RightForeArmTwist1..3`: leaf bones under ForeArm at 1/3, 2/3 and
  the wrist, bind matrix = the forearm's own bind frame moved along it, so standing still they sit exactly on ForeArm.
  Each skinned vertex's ForeArm weight is shared between its two neighbours along the forearm (piecewise linear by its
  bind position; a vertex with no free influence slot gives it all to the nearer one). Each frame `rigTwist` takes the
  hand's roll about the forearm (swing-twist of the hand's turn from its bind pose) and turns the bones 1/3, 2/3, 3/3
  of it. Not RIG_SPEC bones, never keyed, restored every frame. Off: skinned vertices identical to before (checked,
  1e-10). Wrist blend zone at a 150 deg roll: 46 % thinner without it, kept (2.96 -> 2.98 cm) with it.
- **Hair follows the body** (`rigSpringCenter` %, default 90; char3d.js `c3dSwingTick(st, dt, on, follow)`): the
  VRM spring "center" for Character Studio hair / cloth swing. Each tick the model root's move since the last tick
  (travel + turning) is applied to that share of every swing point's current and previous position, so the fighter's
  own dash / snap / turn doesn't fling the hair to its limit; body sway inside the model still swings it. 0 = world
  space as before (tools pass nothing = 0). Measured, 6 m dash in 0.25 s: mean hair / skirt tip swing 29 cm at 0,
  16 cm at 90, 9 cm at 100; a 180 deg turn in 0.1 s: 29 / 19 / 9 cm.
- **Swing bone fix** (char3d.js `c3dSwingSetup`, 2026-12-15): chain bones are now found under the chain's own first
  bone. A part with several meshes (the VRoid hair) gets one chain set per mesh with the SAME bone names; the old
  whole-model name lookup pointed every set at one mesh's bones (72 chain bones -> 45 distinct), so those were
  simulated 2-3 times a step and the other meshes' hair never moved. Studio and game.
- **Stride matching** (`rigStride`, default on; `rigStride` / `rigClipSpeed`): for a looping run / walk / sprint /
  run_back / run_left / run_right clip, the clip's own ground speed is measured once (planted foot's backward sweep,
  median over 48 samples on a scratch copy, cached in `clip.userData.rigV`) and the clip's timeScale follows the
  fighter's real ground speed / clip speed (0.6x .. 2x, eased) so the feet stop skating. A clip whose planted foot
  doesn't sweep mostly straight back (e.g. sueko's run) gets 0 = left alone. Off = timeScale 1, exactly as before.
  Measured (hooded_blades run, planted-foot slide): at 3 m/s 2.06 -> 1.07 m/s, at 10 m/s 4.94 -> 2.31 m/s.
- **Face rules** (`rigFace`, default on; char3d.js `c3dFaceRules`, `C3D_FACE_GROUPS`, `C3D_FACE_BLINK`): VRM 1.0
  expression overrides ("blend") for Character Studio faces in the game. In each group (mouth, brow) the strongest key
  stays and the others fade by 1 - its weight; the idle blink is held off by wide eyes / an angry brow; any blink
  closes wide eyes by its amount. Off (and in the studio, which passes nothing) = the keys add up as before.
  Measured over an idle > attack > ultimate > special > dodge > KO run: second mouth shape at most 0.36 -> 0.22,
  blink on top of wide eyes 0.40 -> 0.27.
- Cost: about 0.07 ms per fighter per frame (headless).

## Rig Forge 3D

**Collapsible menu (Daniel 2026-11-22).** Every section of the menu on the right folds on its title (▾); Collapse all
/ Expand all; **Hide menu** (top bar, or M) gives the 3D view the whole width. Folds and the hidden menu are remembered
(localStorage); every section starts collapsed to its header (Daniel: "collapse it to the headers").

**Camera views (Daniel 2026-12-16).** Dropdown at the top right of the 3D view: Front, Side, Back, Top, 3/4 frame the
whole body; Face, Left hand, Right hand, Chest, Legs, Feet frame that part by its bones (game names, so original-rig
bases work too), sized to the body's height. **Follow** (on) keeps the part centred while the action plays; orbit and
zoom still work. ⟲ frames the view again. Facing comes from the body's hips, turned by Model placement. View only.

**From the original Rig Forge (Daniel 2026-11-22), part 1.** **Actions** panel (replaces the Clip dropdown): every
action with its length and key count; Name + Rename; **Length (ms) + Set length** = how long the move plays in the game
(frame count untouched); **Frames + Set frames** = the action's own frame count (key poses keep their places, length
untouched; `S.data.len`, undo-able). The two are separate (Daniel 2026-11-28: no hidden internal frame count): the game
stretches the clip over its length (`glbody.js` timeScale), Play previews it at game speed. On Save, for every action
whose length / frames were set, the FX file's `timing[action]` = {frames: the action's frames, frame_ms: length /
frames}; if its old FX frame count differed, every `*_frame` / `keys[].frame` of that action's effects and its
`action_settings` (leap, time, blink, ally, move3d ...) is rescaled to the same moment (-1 kept; `rescaleFxFrames`).
`character.json` `duration_ms` = length, `frame_ms` = length / its own image count; Trigger
(`character.json`), Cooldown (FX `action_settings.cooldown_ms`); **+ Action** (0.5 s, the pose on screen as two key poses,
FX timing added), **Duplicate**, **Remove** (clip + FX timing; its FX effects stay). Needs the characters folder for
the file writes; add / rename / remove can't be undone. Key poses always fill the action like v1 (Daniel 2026-11-23):
Set length stretches them so the first sits on frame 0 and the last on the last frame, and a key-pose clip never fades
to the rest / T-pose (before the first key it holds the first, after the last it holds the last; Blend out only acts
on frame-by-frame clips). **Tween** panel per key pose: **In-betweens** = frames from this key pose to the next; a new
value makes that gap exactly that long and re-spaces the other gaps (in proportion) so the action keeps its length
(2 key poses: the one gap always fills it); **Stretch keys to fill the length** re-fits an older clip whose keys stop
early. Filmstrip **Duplicate** always works (v1): the copy goes right after the key pose, and with no free frame there the key poses are re-spaced to make room (length kept). **◀ / ▶** hop a key pose over its neighbours (re-spaced to make room at the clip ends); **Clear pose, keep frame** works down to none (1 key pose = a still pose). **Choppy steps** (0 = smooth; N = the pose jumps N+1 times on the way: anime timing), **Hold** (frames still first), Easing, **Apply to** key poses
a..b / All (copies the in-betweens too); stored per key (`st`, `h`) and in the file as `pb_keys` `s` / `h` per track (V3 keytween.js and
keyreduce.seg_u play them the same). Filmstrip: **Mirror L/R**, **Turn around** (180 deg on the hips), **Centre** (hips
over the feet spot); Shift = every key pose, one undo step.
**All frame tools (Daniel 2026-11-29)**, filmstrip row, every key pose of the open action (frame-by-frame clip: every
frame), one undo step, only the hips are keyed so the pose is unchanged; measured on the skinned body mesh in root
space: **All frame centre** = the mesh box's X / Z middle onto the stage centre (0, 0); **All frame grounded** = the
lowest mesh point onto height 0 (jumps are grounded too; in-betweens follow by tweening); **All frame forward** = the
body turns on the hips so its facing (up x (left hip - right hip)) matches the bind pose's. **Delete frame**
(Daniel 2026-12-24: any frame, any point; `deleteFrames`): the **Delete** key, the button on the filmstrip row and
**Delete range** f From..To cut frames out of the open action, whatever is on them: key pose, in-between, first, last,
on key-pose AND frame-by-frame actions (bases saved with a Rig Studio rig, e.g. Lucia, are frame by frame). Ctrl+click /
Shift+click picks (✓) = all of those, else the current frame. The frames after it move earlier, each key's hold loses
the deleted frames, chained move blocks follow, Length drops by the same ms a frame (speed kept). On a key-pose action, cutting the start /
end keys the pose shown on the new first / last frame, so the rest plays as before; a key-pose pivot that lost
every key keeps its pose (no T-pose); on a frame-by-frame action every kept frame looks exactly as before and no
keys are added: what the deleted keys did to it goes into the clip itself (`cutBase`), until that pivot's keys are cleared or replaced (`unfold`). Shortest action = 2 frames. Frame-by-frame cuts are new base clips in
`CUTS`, `S.data.map[action]` = the id in use (undo-able), baked on Save. On Save the FX file's frame numbers of that action
move earlier the same way (`meta().cuts` [{N, del}], replayed in `saveCharFiles` via `cutFxFrames`). **Clear pose, keep
frame** (Shift+Delete, picks too) and **Clear poses in range, keep frames** remove only the keys. One pivot's key: **Delete key** in the Pose keys panel. The strip shows every frame (up to 600;
thumbnails are drawn a few at a time). End markers (`…_End`, `WeaponTip_*`, finger tips `…4`) are never keyed
(`isPivot`); old ones are dropped on open (`keyClipIn`, `dropMarkerKeys`) and on Save. `setClip` makes a fresh
AnimationMixer each time: three r128's `uncacheAction` broke tracks shared with other clips, so after an edit in one
action the others showed a wrong pose.

**Part 2: reference images.** Panel "Reference images": an image per key pose (load / paste / Ctrl+V; shown from that
key pose until the next one with an image; Image → all key poses), or **Follow the character's 2D drawings**: its own
PNG frame at the same point of the move (characters folder needed), standing on the 3D floor at the 3D size (scale
from the 2D rig's leg length, ground = the idle feet) and following the camera. Behind (the 3D view turns
see-through) or in front, opacity, size, across / up-down offsets per action, **Side view** button (camera side on, like
the drawings). Kept in IndexedDB per character file, never in the .glb.

**Part 3: pose + move library.** ◆ poses (the whole pose on a frame, applied as a key pose; mirrored too) and ▶ moves
(an action's key poses with their tweens, times 0..1; applied to the current action, replacing its key poses, at this
action's length or the move's; mirrored = every key pose mirrored afterwards). Categories + search, Export / Import
(`pb_rf3d_library` JSON). **Body moves** = the shared body's own clips (hit reactions, dodges, sword attacks …) as stock
moves. Stored in IndexedDB ("lib"), shared by every character (bone names; fingers included).

**Part-template poses (Daniel 2026-11-28).** Panel "Part-template poses": a stored pose of ONE body segment, Upper
body (spine, neck, head, jaw, eyes), Lower body (hips), Arms (shoulder, upper arm, forearm), Hands (wrist), Fingers,
Legs (thigh, shin), Feet, Toes. **+ Store from this frame** keeps that segment's local bone values as shown (always the
nested set: Upper body > arms > hands > fingers, Lower body > legs > feet > toes); **Apply** puts the segment in the
stored pose and leaves the rest of the body as it is (e.g. crossed legs onto a wide stance). **Only this segment**
= leave out the segments inside it. **Side** (sided segments): store from Left / Right / Both, apply onto Left / Right
/ Both; a one-side template put on the other side is mirrored (Paste mirrored's maths). Lower body: the hips take the
template's tilt and height (root space), keep their current facing (turn about up) and floor spot, and the spine is
counter-turned so the upper body holds still. Apply goes on this frame (keyed), only the Ctrl+click picks if any, or
Shift = every key pose; a picked in-between of a key-pose clip becomes a key pose first; one undo step. Stored with the
pose library (IndexedDB "lib", `kind: "part"`, {seg, side, items {bone: {q, v?}}, hips {q, y}}), so Export / Import
carries them; not listed in the library list. Rename / Delete per template.
**Auto-apply sequence** (same panel, Daniel 2026-11-28): pick templates one by one (**+ Add selected**, any segment,
repeats allowed; ▲ ▼ reorder, Remove, Clear); each entry keeps the Side + "Only this segment" set when added. **Key
poses per template** N + **Auto-apply** = over the whole action's key poses in order, key poses 1..N get entry 1, the
next N entry 2 ..., looping back to entry 1 after the last; in-betweens keep tweening; one undo step. Kept in the
browser (localStorage `rf3d_pt_seq`, shared by every character); a deleted template's entry is dropped, a rename follows.

**Move pack (weapon combat moves, 2026-11-22).** `characters/ual_swordsman/ual_moves.glb` = the shared body's skeleton +
library moves as key poses, scene extras `pb_moves` {clip: {name, cat, src}}. Rig Forge 3D lists them under their
category (read-only, like Body moves; hover = source), read from the connected characters folder by itself (hidden from
the character dropdown) or picked once with **Load move pack…** (kept in IndexedDB). `ual_moves_drafts.glb` (the same moves + the authored ones waiting for approval) is hidden too and loaded instead when present; Update V3 always overwrites both packs (generated, never kept as local edits). Not game clips: V3 never loads the
file. Now: Sword 9, Dual swords 2, Great sword 2, Pistol 11 (Mesh2Motion CC0 mocap via `v3/tools/blender/m2m_moves.py`; plus 27 Quaternius UAL1 Standard moves `u1_*` from Daniel's FBX upload 2026-11-23 via `v3/tools/blender/fbx_moves.py` (armature-space transfer, any bone axes): Movement 10, Reactions 3, Unarmed 2, Magic 4, Pistol 6, Sword 2; plus 25 UAL2 Standard moves `u2_*` (same route, table `UAL2`): Sword 9, Shield 4, Unarmed 3, Movement 7, Reactions 2 = 76 mocap moves; `move_library.py <src.glb>` now merges into the pack instead of replacing it
+ `v3/tools/move_library.py`; checked against the body's own copy of a Mesh2Motion clip: 2.5 cm). Katana and Ethereal
swords have no free mocap: they are authored key poses (Katana 4 + Ethereal swords 4 + Aggressive 6, rebuilt as travelling moves 2026-11-23 by `library/gen_moves.py`, waiting for approval; `ual_moves_drafts.glb` has them) in `v3/tools/library/moves.anim3d.json` (anim3d.py solver;
audit clean) and join the pack only once Daniel approved their stills (`"approved": true`, then
`python v3/tools/move_library.py -`). Weapon editor shape **pistol** (weapons3d.js: len = barrel, w = slide height,
handle = grip, guard = trigger guard, curve = grip rake; barrel along the edge side, roll turns it).

**Hero move packs + library preview (Daniel 2026-11-26).** Daniel's export of Epic's Paragon animations retargeted to
UE5 Manny (FBX, ~5,400 clips over 32 heroes; licence checked by Daniel) = one pack per hero,
`characters/ual_swordsman/paragon/<Hero>.glb` (same format as `ual_moves.glb`, plus scene extras `pb_pack` {hero, set};
every clip except the `*_MSA` duplicates and the categories in `paragon_library.DROP` = Jog, Aim offset (idle), Intro &
menu (Daniel 2026-11-26); category = the export's sub folder (Attack, Ability, Sprint, Emote, Aim offset ...), or for a clip
at the top of the hero folder the first keyword in its name (`NAME_KEYS`: Jump, Knockback, Stun, Death ...; `--recat`
re-labels built packs and drops DROP clips without rebuilding the key poses)). Built by `v3/tools/blender/paragon_moves.py <hero folder> bake.glb [--check]` (bpy; Manny has another
rest (A-pose, 5 spine bones, cm) so each body bone takes the source bone's WORLD rotation after a rest alignment of its
direction (head -> mapped child); Hips follows the pelvis path scaled by hip height, so root motion is kept; `--check`
= worst bone-direction gap vs the source: 0 deg on limbs / neck, ~12 deg on the lower Spine chord (5 -> 3 spine
bones, chest exact)) then `v3/tools/paragon_library.py bake.glb <Hero>` (key poses). Rig Forge 3D: **Move pack**
dropdown in Pose + move library lists every pack found in the characters folder (Weapon moves + Paragon · <Hero>; one
loaded at a time, last pick remembered; **Rename…** beside it sets the pack's display name, kept in the browser per pack path (localStorage `rf3d_pack_names`), the .glb is never renamed so Update V3 still overwrites it cleanly, empty = default label, Daniel 2026-11-28); **Preview on click** (on by default): a click on a ▶ move plays it on the body
from its own clip, looping, without touching the action (↑ ↓ step through the list, Enter = Apply, Esc / Stop preview /
Play / a frame step / another action = back to the action). Update V3 always overwrites the hero packs (generated).

**Weapons on any body (Daniel 2026-12-29: "the base models also aren't able to have weapons added to their animations
within Rig Forge").** The Weapons panel builds on `Weapon_R` / `Weapon_L` (+ `WeaponTip_*`), which only the shared game body
had. A body without them now gets them on open (`addWeaponBones`, placed like Character Studio's `c3dWeaponBones`: middle
of the fist, weapon line out of the thumb side), and Save writes them into the base (a base with a Rig Studio rig too).
Saved, they load as plain nodes (outside every skin): Rig Forge makes them bones again, char3d.js / rigfit.js find them by name.

**A changed grip keeps the animation's weapon motion (Mr D 2026-12-30: on Sasuke a replaced animation's sword went back to
the old one).** A weapon moved in its grip (`S.data.attach`) used to be drawn flat in the grip spot, so the clip's own
weapon track was thrown away on Save + reopen, and a Body move applied to another action put the sword at another angle
than the source showed. Now every clip's weapon motion is laid onto the grip (`wMove`: value x from^-1 x grip; on open
from the file's weapon rest, on Body moves and grip changes too). The file format is unchanged.

**A move replaces a frame-by-frame action (Daniel 2026-12-29: on Sasuke a move applied over the ultimate played "while
still doing the ultimate's animations").** Bases (and every clip retargeted onto one) are frame by frame: their keys are
changes ON the old clip, so between keys and on bones the move leaves alone the old clip still moved. Fighters' clips are
key poses over a still rest pose, so it never showed there. Now **Apply** first turns such an action into a key-pose
action (still rest base, `stillOf` / `makeKeyed`; bone tracks only, the old clip's morph / Armature tracks go with it), so
it plays only the new move; **+ Add after** keeps the old clip as the first move "Original <action>" (every frame a key)
with the new one after it. One undo step brings the old clip back (`S.data.keyed`, `S.fbBase`). Saved as a key-pose
clip (`pb_keys`); on a base with a Rig Studio rig it is fitted back from every frame (eases kept).
**Key poses survive a save on a rigged base, and the key tools work on frame-by-frame actions (Mr D 2026-12-31: "why is
the tool greyed out").** Save used to fit a key-pose action back to every frame and drop its `pb_keys`, so on reopen
there were no key poses and Clear pose / In-betweens / the tween settings were off. Key-pose clips now stay key poses
through save and open (`atKeyTimes` when the rig's rest differs). Actions already saved frame by frame: the key tools
(Clear pose, Clear poses in range, In-betweens, tween steps / hold / ease, move blocks) stay on and first turn the action
into a key-pose action with every frame a key (looks the same, one undo step; `keyEveryFrame`).
Saving a base with a Rig Studio rig must undo exactly what opening it did (`S.rigSame`, Daniel 2026-12-29): opening plays
the clips as they are when both skeletons rest alike (`rtSame`), and Save must then write them back as they are. It re-aimed
them at the moved joints instead once a weapon had been moved in its grip, which tipped Sasuke's feet 4-5 degrees up per save.

**Several moves on one action (Daniel 2026-11-29).** Pose + move library: **Apply** still replaces the action with one
move; **+ Add after** / **+ Add mirrored after** chain the picked move AFTER the moves already on the action (the action
gets longer, same ms a frame in the game), with a tween of **Blend** frames (default 6, kept in the browser) between two
moves: each move's last key eases smooth into the next move's first. The timeline's **Moves** row shows one labelled
block per move (+ the ~blend between them; gold underline = the block under the playhead); click one to pick it and
jump to its start, then **◀ Earlier** / **Later ▶** / **Remove move** (one undo step each). **Drag a block's left /
right edge** (Daniel 2026-12-08) to make that move take more / fewer frames (min 2): its keys stretch with it, the
moves after it shift along, the blends keep their length and the action gets longer / shorter at the same ms a frame
(like + Add after); applied on release, one undo step. Re-laying cuts each block
from the action's OWN keys in its frame range, so pose changes made inside a move are kept (keys in a blend gap are
dropped). Keys already on an action without blocks become a first block "Existing keys". Stored in `pb_rig3d.segs`
{action: {n: frames when laid, list: [{uid, name, a, b}]}} (ranges scale when Frames changes later).

**Unreal animation packs (Daniel 2026-11-29).** `Import UE Pack.bat` (drag a pack's folder onto it) =
`v3/tools/ue_pack.py all <pack folder> [Name]`: turns a pack of Unreal `.uasset` animations into a move pack
`characters/ual_swordsman/packs/<Name>.glb` (same format as the Paragon packs; Rig Forge 3D lists it as **Pack · <Name>**).
Step 1 `convert`: UModel / UE Viewer (unzipped into `v3/tools/umodel/`, gitignored; or `--umodel`, `%UMODEL%`, PATH)
exports every AnimSequence to ActorX `.psa` (+ `.psk` meshes) in `v3/tools/umodel/_export/<Name>/` (`-game` = `--game`,
default ue4.27; the export is reused unless `--reconvert`). Step 2 `build` (numpy only, no Blender): each sequence is
retargeted onto the shared body with `paragon_moves.py`'s maths (world rotation change from rest x a rest
alignment of each bone's direction; Hips = pelvis path x hip height ratio, root motion kept), UE4 mannequin (spine_01..03)
or UE5 Manny (spine_01..05) detected, then key poses (`keyreduce.reduce`). ActorX does not record its quaternion
or axis conventions, so they are detected from the rest skeleton (straightest legs / arms / spine; frame from feet ->
head, foot -> ball, the _l side) and printed per skeleton (`ue_pack.py info <file>` for one file). Clips: combat only by
default (Daniel: attacks, executions, blocks, dodges, hit reactions; `COMBAT` / `LOCO` regexes on the folders below
`Animations/`), `--all` = every clip, `--keep REGEX`; category = the first folder (number prefix dropped), name = sub
folders + file name. `--check` = worst bone direction gap per clip. Tested on synthetic .psa files made from the body's
own clips in all four conventions (worst joint gap 0 - 2.7 cm = keyreduce's tolerance); a real UModel export not yet.
If no .psa comes out, the pack's animations most likely use Epic's mannequin skeleton, which the pack does not ship:
put the UE4 `Mannequin` folder next to the pack's own folder.
**UE5 packs (2026-11-29):** UModel reads UE4 packages only. When the pack's files are UE5 (FileVersionUE5, editor
assets), `convert` uses the built-in reader `v3/tools/ue5_asset.py` instead (no UModel needed): a UE 5.2+ editor
AnimSequence keeps its keys in an AnimationSequencerDataModel (MovieScene + FKControlRig in Direct mode), one
MovieSceneFloatChannel per bone axis = the bone's local transform (cm, FRotator roll / pitch / yaw degrees, unkeyed =
rest); bones + rest pose from the Skeleton asset the sequence names. It writes the same .psa files, so `build` is
unchanged. Reads up to UE 5.3 (FileVersionUE5 1009); newer packages and cooked packages are refused with a message.
`ue5_asset.py <file.uasset> [out.psa]` = one file. Convention detection now breaks a bend tie (a mirrored variant is
just as straight) by the body standing upright in Z. A clip already built from another `Sequence<N>/` folder is skipped
(Dual Sword: Sequence2 = the same moves on UE5 Manny; Sequence1 = UE4 mannequin, kept). Built: `packs/Dual_Sword.glb`,
209 moves (Attack 68, Dodge 50, Hit 57 incl. Block / Parry, Roll 34), worst bone direction gap 7.4 deg, audit: no
backward / sideways knee or elbow.
**UE 5.0 / 5.1 packs (2026-12-04):** before 5.2 an editor AnimSequence keeps its keys as raw tracks in an
`AnimDataModel` export (`BoneAnimationTracks`: per bone `PosKeys` Vector3f / `RotKeys` Quat4f / `ScaleKeys`, local, one
key = constant), tagged properties; `ue5_asset.py` reads those too (`_read_raw_model`). Skeleton lookup now prefers the
same-named asset whose folders match the game path (the Nodachi pack has two `SK_Mannequin`). Built:
`packs/Nodachi_Sword.glb`, 308 moves from the "Nodachi Sword Animation Pack (5.0 - 5.6)" (Attack 83, Dodge 100, Hit 57
incl. Block / Parry, Roll 68; idle / walk / run / jump / turn dropped), UE5 Manny. Limbs within 2 deg of the source; the
check's worst gap (29 deg) is the Spine segment only (Manny's 5 spine bones on the body's 3). Audit: the pack's own
stylised poses twist the knees (sideways knee flags in ~100 clips, right elbow past straight in ~20 attacks); these are in
the source keys, not added by the import.
**Every clip (Daniel 2026-12-04):** both packs rebuilt with `--all` (non-combat clips added): `Dual_Sword.glb` 506 moves
(+ Idle 22, Jump 84, Run 84, Turn 12, Walk 95), `Nodachi_Sword.glb` 740 moves (+ Idle 22, Jump 42, Run 184, Turn 12,
Walk 172). Combat moves unchanged. Dual Sword's new worst gap (18 deg, jump landings) is the neck segment only (2 source
neck bones on the body's 1); limbs 0 - 2 deg. Re-run: `ue_pack.py all <pack folder> <Name> --all`.

**UE 4.x packs (2026-12-04):** a 4.26 / 4.27 editor AnimSequence keeps its keys as UAnimSequence's native `RawAnimationData` right after the tagged properties (strip flags, int32 track count, per track PosKeys / RotKeys / ScaleKeys bulk arrays, float; track i = `AnimationTrackNames[i]`); `ue5_asset.py` reads those too (`_read_ue4_raw`, block found by its signature and must parse to the end; rate = (frames - 1) / SequenceLength), so a mixed 4.27 + 5.0 pack needs no UModel. Built: `packs/Great_Sword.glb`, ALL 402 clips of the "Great Sword Animation Pack (4.27 and 5.0 - 5.8)" (`--all`, Daniel: "include all non-combat animations too": Attack 55, Dodge 50, Hit 49, Roll 34, Idle 4, Jump 22, Run 84, Turn 12, Walk 92), UE4 mannequin, worst bone direction gap 11.7 deg (air combo 04), the rest within 7.4.

**Unity animation packs (Daniel 2026-12-04).** `Import Unity Pack.bat` (drag a `.unitypackage` onto it) =
`v3/tools/unity_pack.py all <pack.unitypackage> [Name]`: same result as the Dual Sword pack,
`characters/ual_swordsman/packs/<Name>.glb` (Rig Forge 3D: **Pack · <Name>**). A .unitypackage is a tar.gz of
`<guid>/asset` + `<guid>/pathname`; only its `.fbx` files are written out (under their Unity paths, in
`v3/tools/umodel/_export/<Name>/fbx/`, gitignored; the Unity-only .anim / .controller / .prefab are ignored). Then
`v3/tools/blender/fbx_psa.py` (Blender: the running Python if it has `bpy`, else blender.exe from `--blender`,
`%BLENDER%` or PATH) writes one ActorX .psa per combat clip (the same `keep_clip` test as build): every frame of the
armature's action at the file's rate, each bone's transform local to its parent taken from WORLD matrices (the model
FBX is Z-up, the clip FBX Y-up turned 90 deg, so armature spaces never have to agree), rest = the pack's model FBX
bind pose (first .fbx under a Model / Mesh / Character folder; the clip files' own rest is a posed frame). Blender
gives each bone the FBX node's frame, the same in every file of one rig; every file is checked (parent-local bone
offsets vs the model's, warned past 5 cm). Then `ue_pack.py build` with the quaternion convention given
(`build(conv=(False, False))`: an A-pose rest makes the straightest-limbs detection a near tie) and `pb_pack.set`
"Unity pack". `clip_parts` also drops a leading `FBX/` / `Humanoid/` / `Generic/` folder. Built:
`packs/Katana.glb` from "Katana Sword Animation Pack v1.0.2" (UE4 mannequin, 547 clips + model):
280 moves (Attack 132 incl. Execution / Parry Counter / Air, Dodge 50, Hit 64 incl. Block / Parry, Roll 34; walk /
run / jump / idle / turn / potion dropped), worst bone direction gap 7.7 deg; three bone-set variants in the pack,
all read the same way. Checked body vs source joint by joint (stick figures, roll / hit / execution / air combo).

**Move packs on other bodies (Daniel 2026-12-16: "all added animations are placing the character face down").** Pack
moves are solved on the shared body; Rig Forge 3D played them raw, so on a base on its original rig (VRoid, QueChan,
Freya ...) every pack move (Katana etc. too) laid the body flat. `stockFind` now retargets a pack move onto the open
body with retarget.js `rtClips` (world rotations; the shared body itself = unchanged), cached per body, for both
preview and Apply.

**Authored feminine walk (Doodo 2026-12-19, "use the female base rig to create this walking cycle perfectly ... all the
seductiveness ... arcs, pivots and flow").** `fm_catwalk` "Sultry catwalk walk" (category Feminine) in
`library/moves.anim3d.json`, written by `v3/tools/library/gen_walk.py` (edit there, then run it and
`python v3/tools/move_library.py -` for the main pack (approved by Doodo 2026-12-19) plus the `--drafts` pack). Studied (not traced) from
four turntable videos of a ZZZ character's walk: cycle 1.333 s (80 frames at 60 fps, measured), in place, looping, 8
key poses (contact / down / passing / up per step). Catwalk line (feet 2.2 cm across the middle), hip hike roll +-13
and yaw +-12 with the chest countering ~0.85x and trailing 3 frames, pelvis tipped 6 / back arched 18, planted knee
locked (hips height solved per key so the planted legs stay straight), heel peels after the other foot lands, shin
flicks up behind then the knee leads into a long straight reach, elbows in, hands trailing with a soft outward flare,
head level with a small tilt. New anim3d clip keys for it: `loop` (curves and overlap springs run through the seam)
and `auto_lift: false` (every ankle height keyed; the planted foot glides back like a treadmill). Draft until Doodo
approves its stills (`approved: true` puts it in `ual_moves.glb`); Rig Studio 3D Test / Rig Forge 3D -> "Weapon moves
(with drafts)" -> Feminine plays it on any body (checked on Lucia_Female, female rig base). Fixed on the way:
`move_library.py` read the pack's own node indices as the body's (the body .glb has gained nodes since), so
`move_library.py -` crashed; it maps by bone name now.

**Feminine move packs (Daniel 2026-12-16: "as many good quality feminine animations as possible").** BVH mocap ->
move pack: `v3/tools/bvh_pack.py <100style|cologne|bandai> <folder> [Name] [--check]` (numpy only), same output and
retarget as `ue_pack.py` (it reuses `ue_pack.Source` / `Target`). The BVH rest skeleton is read as is (OFFSETs, zero
rotations; a rest that is no pose, as Bandai Namco's, falls back to the first frame), lifted so the toes are on the
floor, and bones are found by STRUCTURE (hips = the joint holding both legs + the spine, chest = the first spine joint
that branches, arm = clavicle / upper / fore / hand, leg = thigh / shin / foot / toe), not by name. Each clip is turned
to face +Z and starts at the origin. 100STYLE: one looping cycle per file (`find_loop`: start / end pose + speed match,
hips turn < 25 deg, moving at least a set speed), its performer's neutral idle stance counts as upright
(`neutral_spine`, else every move hunches ~25 deg at the neck); Cologne: whole takes, calibration T-pose and the arms
coming down trimmed. Idle clips keep 1 cm key tolerance (breathing). Built: `packs/Feminine_Styles.glb` (161: 23
styles x walk / run / back / side / idle) and `packs/Feminine_Mocap.glb` (51 takes of 5 female performers: walks, runs,
jumps, crouches, waves, dances, tennis, boxing, a tantrum). Sources + licences (CC BY 4.0, attribution required):
`v3/tools/library/feminine_sources.md`. Checked on VRoid_Female, QueChan_Female and Freya_Female in three.js.
Plus `packs/Feminine_NC.glb` (417, Bandai Namco Research "feminine" style, CC BY-NC 4.0 = NO commercial use: drop
this file if the game is ever sold). Its BVH rest is no pose, so the first frame is the rest and "up" is the world
axis (that frame leans mid stride). Each file gets its own retarget plan (`Target` caches by bone names; actors differ).

**Root motion (2026-11-23).** V3 clips were all in place; travelling moves are now allowed. `glbody.js glbPrepRM`
(at load): a clip whose hips end >= 0.25 m (ground plane) from where they started, and whose name is not a sim-driven
clip (`GLB_RM_SKIP`: idle / run / ko / getup / hit_* / dodge / switch_* / jump / defend ...), has its hips' ground path
taken out of the clip (hips keep their height, so cross-fades stay put) and kept in `clip.userData.rm`; `glbAnim`
moves the fighter's sim position along it while it plays (facing = body +Z, clamped to the arena). Solo + Battle.
Today only the body's `attack_normal_4` (0.3 m) qualifies among game clips; library moves applied to an action do.
The prep (`GLB_RM_MIN`, `GLB_RM_SKIP`, `glbPrepRM`, `glbRMY`, `glbRMAt`) lives in `retarget.js`: ONE copy the game
and FX Studio 3D both use (2026-12-06). The ground plane is the body's x / z: the Hips' parent (`root`) is Z-up, so its
local z is the hip HEIGHT. FX Studio 3D used to keep its own copies: the first pinned local x / z, freezing the hip
height at frame 0 (Blademaster `attack_normal`, hooded_blades `attack_normal_2` / `_3` sank up to 0.3 m through the
floor), the next missed rise. Do not copy this code into a tool again; load `retarget.js`.

**Fists (anim3d, 2026-11-24).** Per hand `fist: true` (clip `"fists": true` = every hand): the wrist stays locked
straight (the forearm twist alone turns the fist so its thumb side points along `blade`) and the fingers close into a
punching fist (`Body.fist`). Unarmed characters (Puck) use it; `anim_audit` skips the blade checks for hands their
`pb_body.weapons` says hold nothing. Puck's clips are authored in `v3/tools/puck/gen_puck.py` and reviewed with
`v3/tools/puck/review/go.sh <clip> <tag>` (GIF stills beside the 2D frames).

**Open hands (anim3d, 2026-11-25, Puck's kamehameha).** Per hand `palm: true`: `blade` = the way the PALM faces,
`fing` = the way the fingers point (made square to it), `curl` 0 (flat) .. 1 (cupped round a ball), all tweened between
keys. The forearm twist (within `PRONATE`) does what it can and the wrist bends the rest up to `PALM_WRIST` 75 deg (a
real wrist extends ~60-70 deg: a locked-arm kamehameha cups its palms toward each other instead of facing them square);
past that the solver notes "palm off by". Finger pose `Body.palm_pose` from the grip pose's own curl axes; the palm's
facing in the hand frame (`Body.palm_frame`) = the way a curling finger moves.

**Overlap / follow-through (anim3d, 2026-11-25, Puck).** Clip `"overlap": {group: [lag_frames, overshoot_pct]}`,
groups `spine`, `head` (relative to the chest), `R` / `L` (hand or reach, elbow, clav: chest space with `arm_space`
chest), `Rfist` / `Lfist` (where the fist / blade / palm points). Each group's interpolated controls chase their keyed
path through a damped 2nd-order spring at 60 fps (`overlap_filter`: lag = 2 zeta / omega, zeta from the overshoot;
directions spring on the sphere so a fist turning over never flips): parts start after their parent, overshoot the
key and settle in turn. Hips and feet are never filtered (planted feet stay planted). Vary the values per part (fist
latest, head loosest, a free arm tighter); hands that move as one unit (kamehameha) share one value. A lagging part
lands late: pull the body keys that much earlier (Puck `OVERLAP_LEAD` 25 ms). Too much fist lag / overshoot on a
turn-over can make the forearm twist flip (audit "flip"): lower it.

**Grip and twirl (anim3d, 2026-11-23).** Per hand `grip` "fwd" / "rev" (reverse grip: blade out of the pinky side)
and `twirl` (deg, the weapon turned in the fingers about the axis across the fist). Between a forward and a reverse
key the weapon flips 180 deg in the fingers while the fist's aim turns; `twirl` 360 = one spin. `blade` is always
where the blade points. Per hand `clav` [lift, forward] (deg) = shoulder girdle shrug / drive forward / pull back on top of the automatic follow. Left hand `hilt: true` = two-hand grip (left fist on the right weapon's handle). Clip `physics: true` = the hips travel with a lunge (never a one-frame snap) and a stepping foot swings on its own timing with a real lift; key `bease` = the hips' own ease (gravity: out going up, in coming down). Per clip `key_tol` [body m, tip m] = looser key reduction (fewer stored key poses).

**Body part animation library (Mr D 2026-12-30).** Panel "Body part animation library" in Rig Forge 3D: every clearly
different MOTION of one body part (upper body, hips and legs, arms, hands, fingers, legs, feet, toes), taken from all the
clips on the shared skeleton (body moves, weapon moves, Unreal + Paragon packs, fighters; bases on their own rigs and
"additive" clips are left out), grouped into action types (swing down, punch / thrust, block, kick, walk / run ...) that are
sorted automatically from the part's own motion, with the clip name as a hint. Pick part, side and type; click = preview on
the body, **Apply** = only that part gets keys (one undo step), stretched over the whole action or at its own speed from the
frame. Left / right are mirrored, so each motion is stored once. Data: `v3/data/partanims.gen.js`, rebuilt with
`python v3/tools/part_anims.py --stats` (run it after adding move packs; merge distances and the type rules are in that file).

**Part 4: weapon editor.** Panel "Weapons": Weapon 1 (right hand) / Weapon 2 (left hand): holds a weapon or not, and
"Build it here": shape (sword, katana, dagger, greatsword, rapier, cleaver) + length, width, thickness, curve, point,
guard, handle, grip (slides along the hand's weapon line), roll; copy from the other hand; reset. `v3/js/weapons3d.js`
builds it (child of the Weapon_R / Weapon_L bone, the body's skinned blade hidden) in Rig Forge 3D and in V3
(glbody.js glbBuild). Saved as `pb_body.weapons` {R, L} (true / false or the cfg); `retarget2d.py` keeps an edited cfg
when it rebuilds. The original's weight / swing settings drove its 2D blade drag, which V3 doesn't have (not ported).

**Modelled weapons (Daniel 2026-11-25).** Shape **mesh** = a modelled weapon from `characters/weapons3d/<id>.glb`
(cfg `{shape: "mesh", mesh: id, len, grip, roll}`; len = grip -> tip in m, 0 = as modelled; the other sliders are off).
Each file is already in the weapon frame: origin = middle of the grip, +Y = to the tip, +X = edge / teeth side; it keeps
its own texture, drawn toon + ink. V3 gets them packed by `build_kits.py` (`window.PB3_WEAPONS`, in `data/body.gen.js`);
Rig Forge 3D and FX Studio 3D read them from the picked `characters` folder (`pbwMeshSource`); `weapons3d/` is not a
character (left out of the Character list and of the kits). Rig Forge 3D: Shape "Modelled" + a Model list.
First pair: **Oathkeeper & Oblivion** on hooded_blades (R = oathkeeper, L = oblivion, the FX presets' hands; set by
`v3/tools/hooded/keyblades_on.py`), from the CC-BY-4.0 Sketchfab model by PronoesPro (credit in
`characters/weapons3d/CREDITS.md`, must stay with the files), decimated to ~4k triangles each by
`v3/tools/blender/keyblades.py` (bpy). **One of each blade:** while a weapon FX of a style in `PBW_FX_HELD`
(`oath_oblivion` -> oathkeeper / oblivion) is drawn (age < life + 12 dismiss ticks; the afterglow doesn't count), the
held keyblade that IS that FX blade hides, and so does the hand the FX rides (w_follow on or Hold mode, w_hand1 / 2);
back when it's gone (`pbwFxHeld`, called by fxlive.js in the game and by FX Studio 3D).

**Basic weapon set (Daniel 2026-12-13).** 13 CC0 models in `characters/weapons3d/`: KayKit low-poly `kk_sword`,
`kk_greatsword`, `kk_axe`, `kk_great_axe`, `kk_dagger`, `kk_staff`, `kk_wand`, `kk_crossbow`, `kk_shield`,
`kk_shield_spiked` and Poly Haven `ph_katana`, `ph_mace`, `ph_war_hammer` (sources, authors and licences in
`characters/weapons3d/CREDITS.md`; rebuilt from the downloads by `v3/tools/weapons_import.py`, no Blender). Catalogue =
weapons3d.js `PBW_MODELS` (name, kind, hands, hand, its own grip / roll / side defaults, a note per weapon); a file
not in it still works under Other. Modelled weapons have their own settings besides len / grip / roll: **bulk**
(width / thickness x), **side** (m out along +X: shields off the fist), **tilt** (deg in the edge plane), **tint** +
**tint_pct** (colour laid over the texture). Rig Forge 3D: the Model list is grouped by kind with names, picking a model
starts it from ITS OWN settings (`pbwModelCfg`), the note says what its settings do, Reset = the model's settings.
**As FX (FX Studio 3D):** fx3d `bs_shape` `mesh:<id>` makes a 3D card blade (eblade3d.js CardBlade) the weapon model:
its texture in toon bands + ink, the planet bend, grip at the 2D blade's hilt, grip -> tip = the 2D blade's length
(radius x stretch); `bs_mesh_tint_pct` (toward the effect colour), `bs_mesh_spin` (turns / s end over end about its
middle, signed), `bs_mesh_roll_deg` (about its length). The 3D blade list holds every model; preset family
**Weapons (models)** = one throw per weapon (`EBLADE3D.WEAPON_PRESETS`: blades point first, axes / blunt / staves /
shields spinning). Hits stay the 2D sprite's. Hop blades (`hop`) with a mesh shape still draw the lance.

**More weapons + part settings (Daniel 2026-12-13, round 2).** 14 more in `characters/weapons3d/`: Quaternius CC0
(OpenGameArt) `q_claymore`, `q_spear`, `q_scythe`, `q_double_axe`, `q_double_hammer`, `q_bow`, `q_sniper`,
`q_shotgun`, `q_rifle`, `q_smg`, `q_revolver`; `oga_double_sword` (OpenGameArt, CC0), `oga_double_blade` (two of it
joined hilt to hilt) and `gen_lance` (built by the import script). New kinds Polearms and Guns (guns / crossbow: `ax`
`x`, the barrel out the edge side like the pistol). **Length now stretches a model** along its length axis to that
many metres (0 = as modelled; the fist stays put); **size** scales it evenly. Every model has its OWN part settings
(`PBW_MODELS[id].parts`, stored as `cfg.parts = {key: multiplier}`): e.g. sword handle / blade length, blade width /
thickness, guard size; axe haft length / thickness, head height / reach / thickness; spear shaft / head; gun stock /
body / barrel length + barrel thickness; bow grip / limb length, depth; shield diameter / height / width / thickness /
spikes. A part is a range along the axis: `len` parts stretch that stretch (everything past it moves out from the fist),
`wid` parts widen it with soft edges (`pbwPlan` / `pbwDeformGeo` deform a copy of the geometry, normals corrected).
Rig Forge 3D lists a model's part sliders under its settings and hides the built shapes' width / curve / point rows;
with a Length set, a part change keeps the stretch. FX throws (`WEAPON_PRESETS`) cover every model; guns fly barrel
first. FX blades use the model as modelled (no part settings there).

**Key poses (Daniel 2026-11-22).** A clip with `pb_keys` opens as its key poses: they become the tool's own keys on
every bone over a still rest pose, so posing a key pose IS editing the clip and the frames up to the neighbouring key
poses follow (tweening). Posing between key poses adds a key there. Timeline (the original Rig Forge's frame cards):
a **filmstrip** of key-pose cards (side-view thumbnails, number, frame, tween to the next), **+ Key pose**,
**Duplicate** (copy halfway to the next), **← Move / Move →** (Shift = 5 frames, never past a neighbour), **Delete frame** /
**Clear pose, keep frame**, **Tween to next** (every pivot's ease on that frame); a strip of every frame (gold = key
pose); a scrub bar. The per-pivot timeline is folded away under **Pivot keys (advanced)**. 60 fps. Save writes key
poses only (each bone its own key times + `pb_keys.b` eases; no `pb_rig3d.edits` for these clips): checked
2026-11-22, a saved Hooded Blades plays back identical (0.00 cm) and stays key poses.

**Move all + picked frames (Daniel 2026-11-28).** Timeline row: **Move all** (per action, kept in the browser,
localStorage `rf3d_move_all`, never in the .glb) = a pose change you make on the current frame (ring / arrow drag,
pull, Shift + hips) is added by the same amount to every key pose of that action (frame-by-frame clip: its first,
last and every keyed frame). Rotation = the same turn in the bone's own space (old x change), position = the same
offset; each frame keeps its own pose otherwise, read from before the edit. **Ctrl+click** key-pose cards or frames in
the strip to pick frames (✓): picked frames are then the ONLY ones that get the change (Move all on or off); a picked
in-between becomes a key pose first (pose unchanged). A plain click on an unpicked frame, **Clear picks** or Esc drops
the picks; picks reset when you change action. One undo step. Grip spot and anchor moves are not spread
(`spreadEdit`, called from the gizmo drag end and the pull drag end).
**X-Z move all** (same row, per action, localStorage `rf3d_move_xz`; either / or with Move all, turning one on turns
the other off): the pivot you moved (arrows) or pulled is put on the SAME world floor spot (X / Z) it has on the
edited frame, on every key pose (or only the Ctrl+click picks); each frame keeps its own height (Y). Arrow moves of
Hips / weapons set their position only; a pull is replayed on each frame with the same solver (limbs re-bend, a hips
pull keeps that frame's hands and feet planted, Shift + hips = whole body). Every target frame first holds what it
showed before the edit (in-betweens become key poses; a bone keyed for the first time is pinned there). Ring turns
are not copied (they don't move a pivot). `spreadXZ`.

**Character files are clips-only** (Daniel 2026-11-22). Opening one (no mesh inside) shows its clips on the shared
body: taken from the connected characters folder (below) when it holds it, else the first time **Pick shared body…** asks for `characters/ual_swordsman/ual_swordsman.glb` (or the final model);
Edge remembers that file (IndexedDB) for later opens. Clips go through `js/retarget.js`, so another body works too.
Saving writes back the skeleton + clips + `pb_rig3d` / `pb_body` extras only, never the body's mesh.

`Rig Forge 3D.bat` (repo root) opens `tools/rigforge3d.html` in Edge. Pick a fighter from the **Character**
dropdown (above Clip): **Characters folder…** once on the repo's `characters` folder lists every .glb in it and
its subfolders (`<name>/<name>.glb` shows as `name`, others as their path; ↻ rescans). The folder is remembered
(IndexedDB); on a new visit the browser wants one click on **Reconnect**, then the last character reopens.
Saves still write straight into the picked .glb. **Open .glb…** / drag and drop still work. Then:

- **Afterimages (onion skin)** (View panel, on by default): see-through copies of the clip's pose on its
  **keyframes** only (any pivot's key; a key on the current frame is skipped): the keyframes before (red) and
  after (green) the current frame, 0-5 each, fainter further away; **Wrap** carries them round the clip ends.
  A clip with no keys shows none. Shown while posing and playing, always behind the current pose (stencil).
  Settings live in the browser, not in the .glb.
- **Snap & freeze** (Daniel 2026-12-28, the Skeleton card of a selected pivot or FX anchor; works on it and every
  pivot below it). **Snap to ghost Before / After** puts it on the pose of the nearest keyframe before (red ghost)
  or after (green ghost) on the current frame: same world spot and turn; in an arm / leg the hand / foot lands on
  the ghost's and the limb bends to reach it. **Freeze** holds the pose of the current frame over a frame range
  (All = whole action) while the rest of the body moves, held to: **This spot** (pinned in space; arm / leg bones
  keep the hand / foot put, the limb bends), **Its parent** (keeps its bend, rides along), **Global facing**
  (points the same world way, pivot rides on its parent) or **Root** (pinned like This spot but travelling with the
  character's root: a `root` bone, else the ground point under the hips). Keys every frame of the range plus one
  just outside each end (so nothing blends past it); one Ctrl+Z undoes it.

- **Pose per keyframe.** Click a pivot dot (or pick it in the Pivot list), go to a frame and turn the X / Y / Z
  rings (red / green / blue; grey = free turn, yellow outer ring = turn about the view). The rings follow the
  mouse round the ring (the pointer is put on the ring's plane; a ring seen edge-on turns by dragging along
  it); **Shift** = 5° steps; the HUD shows the turn. A ring under the mouse wins over a nearby dot unless you
  press right on another dot. Hips also have move arrows (**Move**, `T`). Each change sets a key on that frame;
  frames in between blend, and **Blend out** sets how far a key fades before the first / after the last key
  (all the way right = the whole clip; frame-by-frame clips only, key-pose clips hold their first / last key). **Local / World** (`L`) picks the axes of the rings AND the arrows
  (anchors too): **World** = the scene's fixed X / Y / Z wheels whichever way the camera faces, **Local** = the
  selected bone's own axes as posed. The wheels are full circles (three's half circles spun to face the camera).
  `v3/lib/TransformControls.js` had the gizmo's space test inverted (it always drew Local); fixed there; the readout / HUD / status name the axes in use and say when a bone's own axes line up with
  World (then the switch looks the same).
- **Keys** (Daniel 2026-11-22). **◆ Key** (`K`) keys the selected pivot's pose as shown on this frame (also an
  untouched pivot = hold it); **Key whole pose** (`Shift+K`) keys every pivot with keys in the clip. **Delete key**
  (this pivot, the frame stays; the `Del` key cuts the whole frame), **Delete all keys here** (`Shift+Del`), **Clear pivot in clip**. **Into next key** = how the move leaves
  that key: smooth (default) / linear / ease in / ease out / hold (snaps at the next key) / overshoot (stored
  as `e` on the key). **Copy pivot** / **Copy whole pose** (`Ctrl+C`: selected pivot, or the whole pose with
  nothing selected) and **Paste** (`Ctrl+V`) / **Paste mirrored** (`Ctrl+Shift+V`, left / right swapped and
  mirrored across the body's middle using the rest-pose frames) key the pose as it looked onto the current
  frame of any clip. **Timeline = dope sheet**: an All pivots row + one row per keyed pivot (+ the selected
  one), key shape = its ease, dashes = hold, faint ends = blend out. Click a key to jump to it (selects its
  pivot), click / drag empty space to scrub. ◆◀ / ▶◆ jump between keys.
- **Drag frames to a new place (Daniel 2026-12-08)** in the key-pose film, the frame strip and the dope sheet.
  **In-betweens drag too** (strip, Mr D 2026-12-30): drag one onto a frame = its pose, as shown, becomes a key pose there;
  dropped on another key pose it slides in and the frames between move over by one (nothing is overwritten, same length).
  A key pose dragged over in-betweens only moves to that frame (between its neighbours).
  **Plain drag = reorder**: the poses swap ORDER, every key frame number stays where it is (slots = that row's key
  frames; the dragged poses go in as one block where they are dropped, pose i of the new order lands on slot i;
  ease / steps travel with the key, a hold scales with its new gap). Film: a bar marks the drop gap. Dope sheet: All
  pivots row = whole poses, a pivot row = only that pivot's keys; the drop previews live. **Alt + drag** (strip and
  dope sheet) = retime: the keys move by whole frames, spacing kept (**Alt+Shift + drag** = copy there; a key already
  on a target frame is replaced). **Several at once**: the ✓ picks (Ctrl+click / Shift+click a range, in all three
  views; dope sheet also **Ctrl + drag** on empty space to sweep-pick) — dragging a picked key carries every picked
  key of that row, the picks follow their poses. A press that moves less than 5 px is still the plain click. One
  undo step per drop.
- **Pivots on the model.** Click a pivot dot for its rings. **Press and hold, or press and drag** a pivot to pull
  the body toward the mouse (keys on that frame): hand and foot pivots bend their arm / leg with a two-bone
  solver that keeps the elbow / knee bending the way it already does; other pivots bend up their chain (neck / head down the spine). **Hips**
  moves the body through the hierarchy while both hands and both feet stay planted (arms and legs re-bend, the
  weapon stays put), like the 2D Rig Forge's pelvis drag; **Shift + drag** the hips to move everything.
  Every mouse move re-solves from the pose the drag started with, so turns never pile up. **Collarbone**
  (Daniel 2026-11-22): a hand, elbow or shoulder pull past its reach swings it only by the missing bit, never
  more than **Joint limits > Collarbone** (default 30°) off the clip's own pose on that frame (an old
  over-swung collarbone is pulled back in on the next pull); its own rings are not limited.
- **Skeleton tree.** Every bone in its hierarchy (Hips > Spine > …), with each bone's anchors (◆) and added
  bones (✚) under it. It starts collapsed and opens down to whatever you select. FX anchors are hidden on the
  model unless their card's **Show this FX anchor on the model** is ticked (or **All FX anchors** in View). Click a row (or a dot on the model) to select it; its card opens
  under the tree.
- **FX anchors** (card): **Sits on** any bone, **Along bone** 0–100 % (pivot to end), typed X / Y / Z offset
  on top, **Snap to** start / middle / end / ground. On the model: **click** an anchor for its move arrows
  (slide along X / Y / Z) and rings (swing it around its bone's pivot, keeping its distance); **press and hold
  (0.25 s) or press and drag** to move it freely with the mouse, in a plane facing the camera. **+ Anchor here** on any bone card adds
  your own. Anchor spots are per character, not per frame.
- **Added bones** (the 2D Rig Forge's added lines): **+ Bone** from a pivot, an anchor or another added bone's
  end; name, **Starts at**, length, rest angle X / Y / Z; posed per keyframe with the rings. Removing one also
  removes what hangs off it (click Remove twice).
- **Weapon attach** (Weapon_R / Weapon_L card): **Attach to** any bone; the weapon keeps its spot at rest and
  follows that bone. **Edit grip spot** makes the rings / arrows set where it sits on that bone in every clip.
- **Model placement.** Size, height and facing of the whole model.
- **Joint limits** (on by default): elbows and knees can't bend backwards. The natural fold side is read
  from the body at rest (elbows toward the front, knees toward the back) and turns with the upper arm /
  thigh. Elbow / knee bend range in degrees (default 0 = straight to 160); **Flip** per limb puts its limit
  on the other side. Applied while you pose (elbow / knee rings stop at the limit, hand / foot pulls and
  hip drags solve on the natural side, chain pulls such as a weapon pull clamp the elbow); keys already in
  the file are left as they are until edited. The readout shows the selected elbow / knee's bend (and a
  collarbone's swing). Saved in `pb_rig3d.limits` (+ `collar`, tool only).
- **Save into .glb** (Ctrl+S) writes straight back into the file you opened (Edge; other browsers download a
  copy). The keys are baked into the clips, and the key list, anchors and placement are stored in the file's
  scene extras (`pb_rig3d`), so reopening the file lets you keep editing, delete keys or undo a pivot. A keyed bone
  the clip had no track for (a model's own bones: breast, glute, hair, skirt on Freya / VRoid / original-rig bodies)
  gets a track at its rest pose first, so its keys are saved too (Daniel 2026-12-16: they were dropped). Dragging a
  model's own bone bends only its own chain (VRoid Bust2 bends Bust1), or swings the bone itself when it sits straight
  on the trunk (Freya's breast): never the spine above it. A frame-by-frame clip with sparse tracks (a key-reduced
  clip retargeted onto a base, e.g. Freya's clips from ual_swordsman) gets a sample on every frame for each keyed
  bone before baking, so keys between two samples (library moves, pose changes) show and save (Daniel 2026-12-16:
  edits snapped back after adding a feminine move).
- Undo / redo: Ctrl+Z / Ctrl+Y.

Saving re-writes the file with three.js's exporter: the body comes back as one mesh per material and the file
is bigger (about 1.5 MB for ronin_copy); Blender opens it the same (72 bones, 7 clips).

### Effects layer (Mr D 2026-12-31)
Section **Effects layer**: the current action's FX, weapon swing slash and ground impact FX play on the open model,
from the character's `<name>.fxkit.json` (read with the characters folder, or **Load FX file…**). Same runtime as
FX Studio 3D and the game (`js/rffx.js` runs `fx3d.js`), drawn as its own layer: the body still hides what passes
behind it. **Transparency** fades the whole layer (0 % = full, 100 % = gone). **Dark stage** darkens the view while
the action has effects (glows wash out on the pale stage). **Target** = how far in front aimed effects go.
**Lock effect** (per action): on = the effect stays as made from the motion at that moment, whatever you do to the
poses, chained moves, length, anchors or placement; off = it follows your edits. FX file edits still show, and changing
the weapon's shape still resizes the slash. A lock lasts until you untick it or reload the page.
Preview only: nothing is saved into the model or the FX file. Not shown: FX Studio 3D's per-action movement
(`move3d`: the body stays where the clip puts it), hit stop, camera shake and camera shots.

## Safe saves + ground check (Daniel 2026-12-05)

**Safe saves.** Rig Forge 3D and FX Studio 3D both write `characters/<name>/<name>.fxkit.json` (Rig Forge 3D also
`character.json`). Each used to read the file once, when the character was opened, and write its whole copy back on
Save, so a Rig Forge 3D save made after FX Studio 3D work threw that work away. Now every save (`js/fxsafe.js`, `PBSafe`):
- reads the file as it is on disk right now and merges three ways (what the tool opened / what it holds now / the disk):
  what only one tool changed is kept; a value both changed keeps this save's value and the status line names it;
  effects merge one by one by `id`;
- first copies the file on disk to `characters/<name>/_backups/<file>.<yyyymmdd-hhmmss-ms>.json` (Rig Forge 3D also
  the `.glb`); the newest 30 per file are kept. `_backups/` is gitignored and never uploaded (`upload_game.py`) or packed;
- FX Studio 3D brings the other tool's changes into its open copy (undo / redo steps too).
To get an older version back: copy it out of `_backups`, rename it to `<name>.fxkit.json` (or `<name>.glb`).

**Live sync between the studios** (Daniel 2026-12-16, `js/livesync.js`, `PBSync`). Rig Studio 3D, Character Studio 3D,
Rig Forge 3D and FX Studio 3D pick up each other's saves while open, no restart: every 1.5 s (and at once when the
window gets focus or another studio pings that it saved) each checks the files it is showing for a new
"last modified + size" in the linked characters folder.
- Rig Studio 3D: the body's `.glb` + `.rig.json`, the Test clip file. Reloaded keeping camera / face mode / Test;
  with unsaved joint work it asks (Reload / Keep mine).
- Character Studio 3D: every body / part read, each base's `.rig.json`, the pose-list clip files, its `.char3d.json`.
  Bodies / rigs / clips reload under the SAME design (nothing lost); the `.char3d.json` asks if unsaved.
- Rig Forge 3D: the open `.glb` (re-opened on the same clip + frame; asks if unsaved) and the character's
  `.fxkit.json` / `character.json`, merged into its unsaved changes (`PBSafe.merge3`).
- FX Studio 3D: the open `.fxkit.json` (merged into unsaved edits, undo steps too), `character.json` and `<name>.glb`
  (re-opened, unsaved FX edits laid back on top).
A studio's own saves are wrapped in `PBSync.hold()` / `release()` so they never trigger its own reload.
Rig Forge 3D applies a base's `<Base>.rig.json` when it opens it from the characters folder (`js/rigfit.js` rfApply on
a second copy, the file's clips fitted on with the game's retarget, as `char3d.js` gives the body to the game) and
reloads when Rig Studio saves it. Save into the `.glb` of a body shown with its rig (Daniel 2026-12-16, it used to be
off) writes the file's OWN body back unchanged (no rig baked in, so the game still applies the `.rig.json` once) with
the clips fitted back onto it by the same retarget; clips without edits are written exactly as the file had them. Bones
the rig ADDS (fingers, toe ends) are not in the file: on open they move as the shared body's clip of that name moves
them, with their keys on top (the keys are kept in `pb_rig3d`).

**Edit in** (Daniel 2026-12-16, `js/editin.js`, `PBEditIn`): every V3 studio (Rig Studio, Character Studio, Rig Forge,
FX Studio, World Studio 3D) has an "Edit in…" dropdown next to its title listing the other four. Picking one: unsaved
changes -> Save and open / Open without saving / Cancel; then that studio opens in its own tab on the same work by URL
(`?char=` fighter / character folder, `?base=` base body, `?file=` the open .glb, `?action=` the action / clip):
Rig Studio opens the base (or the character's `.char3d.json` base_file), Character Studio the character's
`.char3d.json` (none = a new character of that name / on that base) posed on the action, Rig Forge the .glb on that
clip, FX Studio the character on that action; World Studio (the planet) has nothing to pick, so it opens as it is and
the others opened from it open on their own last work.

**Ground check** (`js/groundcheck.js`, shared): the lowest point of the FEET (skinned foot / toe vertices as drawn)
against the ground under them. States: **on the ground** (within 3 cm, green), **in the air** on purpose (blue),
**standing on nothing** (feet up while the fighter should stand, red), **sunk** (more than 5 cm below, amber). Flags only.
- Rig Forge 3D: a Ground strip under the scrub bar (every frame of the action, model placement included; click = go
  there) + a readout for the frame shown and in the HUD. In the air is allowed for jump / fall / air / attack_air /
  fly_ / knockdown clips. **All frame grounded** is the fix.
- FX Studio 3D: the same strip per tick of the action as the preview places the body (movement, rotate steps, the
  Fighter panel). Allowed in the air: the action's movement lifts or flips it, Can fly, the clip names above. The
  readout names what it sees: the Fighter panel's Height (preview only) or Rig Forge 3D's placement Height.
- Game (`js/groundsense.js`): every other frame per .glb fighter, `f.gnd` = {state, gap m, hole m, air, clip};
  `groundState(f)`, `standingOnNothing(f)`, `groundGap(f)`; in the air is allowed when the sim says it is off the
  ground (gravity.js `onGround`) or it can fly. The ground is the terrain minus any crater / trench dug there
  (`world.holeAt`, `planetHole`): the walk height ignores holes, so a fighter over one stands on nothing. Settings >
  Display > **Ground check** (off by default): a ring under each fighter's feet in the state colour + a line from the
  feet to the ground; each new standing-on-nothing / sunk case is logged to the console (F12) and `GROUND_LOG`.
- Rig Forge 3D's **Model placement** (size / height / facing) was only shown in Rig Forge 3D. FX Studio 3D and the
  game (`glbBuild`) now place the body the same way, so a body set lower or higher there looks the same everywhere.

## Real characters

V3 plays the real characters from `characters/`. On every launch `run_v3.bat` runs
`tools/build_kits.py` with the repo's own `python.exe`, which packs each character into
`data/kits.gen.js` (generated, gitignored). A character is packed if its folder has a
`character.json`, a `*.fxkit.json` and at least one damaging effect. Whatever FX Studio /
Rig Forge last saved is what you fight with.

- **From the files:** name, palette, max HP, speed, reach, melee / ranged, the action list
  with each action's length (frames × frame ms), attack chain, cooldowns, trigger conditions
  (`realkits.js realCond`), dodge and movement style (orbit / chase).
- **The FX:** played by FX Studio's own runtime (`../tools/fx/studio/fxkit.js` and its style
  files, loaded unchanged). They keep their 2D anime look, timing, damage, knockback and re-hits, laid in the 3D
  world by `fx3d.js` (see "FX Studio 3D" below). 28 px = one 1.8 m body.
- **Not ported yet:** unique abilities, states, transformations, blinks, the 2D travel movements (FX Studio 3D's
  `move3d` replaces them in 3D) and intercepts.
- **Bodies:** the .glb test body (or the kit's own .glb), toon-shaded in the character's palette colours (see 3D bodies).

If `data/kits.gen.js` is missing, the old hand-made stand-in kits in `kits.js` are used.

Gameplay rules are Playtest 2's, plus:

- **Parry & block** (`parryphase.js`, Daniel 2026-12-11; every attack, ultimates included; Settings > Parry & block).
  - **Tap** parry (right mouse / Ctrl+Space / pad LB) = a timed parry, graded by how soon after the press the hit
    lands: within `ppPerfectMs` (150 ms) = **perfect**, within `ppGoodMs` (350 ms) = **good** (damage -`ppBlockPct`
    60 %, no knockback), nothing by then = **whiff** (`ppWhiffMs` 300 ms before the next parry; the hit lands in full).
  - **Keep holding** = **block**: you keep moving at full speed but cannot attack, dash or jump; every hit (shots too, nothing deflected) is cut
    60 % with no knockback. A parry with the button still down turns into a block, so a string stays covered.
  - Perfect by what hit you: projectile = reflected at its owner; beam = deflected (split for a weapon holder), cut at
    you; ranged melee (from `ppMeleeM` 10 m) = attacker knocked back + staggered `ppCounterStagMs`; melee = its attack hit
    away, attacker staggered `ppMeleeStagMs`. Each fills the attacker's stagger bar `ppTimedTgtPct` (20 %).
  - **Counter** (melee / ranged melee perfect): **left click** within `ppCounterWinMs` (600 ms) -> `parry_counter` (else
    the next normal attack), 150 % counter damage (parry.js). The AI counters on its own.
  - **By the attack's key** (Doodo 2026-12-12): a perfect parry of a **J** attack (attack_normal chain, air / dash
    normals) is only a **deflect**: shot glances off (`parryShot` deflect), beam turned aside, weapon hit knocked away;
    the attacker keeps its string (`ppDeflectStagMs` 0 = no stagger), no counter window, no AI counter. **K / L**
    attacks (specials) get the full result above + the counter. **Ultimates**: unchanged for now. Which key = the
    shot's `akind`, else the FX instance's action (`fx.action` matched to the kit's slots), else the attacker's action
    (`ppTier`).
  - **Slow-mo** (`ppSlowOn`): an enemy J / K / L attack coming at your fighter slows the fight to `ppSlowPct` 30 % for
    up to `ppSlowMs` 320 ms of game time (never past the contact; the last 30 % eases back) as its ring appears, once
    per attack, `ppSlowCdMs` 700 ms apart. No slow-mo for ultimates or in Watch. `main.js` frame -> `ppSlowMul` /
    `ppSlowStep`; the vignette shows. A fixed contact ring sits under the closing ring (pale gold = J, deflect;
    orange = K / L, counter), brighter during the slow-mo.
  - **Ring cue**: a ring closes onto the attacker (Doodo 2026-12-12; was your fighter) as the nearest hit comes in (`ppRingLeadMs` 600 ms ahead, from
    `hittime.js htNext`, moving FX and shots) and touches at contact: white early, blue in the good band, gold in the
    perfect band. It replaces the weapon glint (the glint's sound stays; the AI wind-up stays). `ppRingAll` = on
    everyone.
  - AI: once per threat rolls `aiPerfectPct` 6 / `aiGoodPct` 8 / `aiBlockPct` 15 % (`kit.parry` overrides; while
    stunned `recoverPct` = a perfect parry-back). Settings > AI parries off = none.
  - `parryWindow()` reports `perfect` / `normal` (good) / `block`, so the conditions `self_parry_window`,
    `target_defending` and the HUD see it. Parry & block off = the old parry.js window (perfect first 130 ms, normal to
    330 ms) for everything.
  - The perfect snap (Space) and Ronin / Tough's own parry / block / stance windows stay as they were.
- **Jumps** (Daniel 2026-11-23; replaces "speed gravity", where speed set how high a fighter could fly):
  - R = jump (about 3.4 bodies), R again in the air = double jump (about 2.7 more); then gravity brings you down.
  - F in the air = fast fall (stronger gravity, a dust ring on landing).
  - The AI jumps too: to reach a target in the air (double jump near the top), now and then to hop over an attack,
    and after a launch it chases the target up. Snaps never lift a ground fighter. Launches / spikes still throw
    fighters up, and a thrown fighter still bounces / ground-splats.
  - Only characters that can fly stay in the air: `flight: {enabled: true}` in their `*.fxkit.json` (packed by
    `build_kits.py`; the toggle will live in the future FX Studio 3D). None has it yet. Flyers: hold R / F to climb /
    descend, let go to stay at that height; the AI picks their heights freely; Space + R / F snaps straight up / down.
  - Jump clips: rising = `jump`, falling = `fall`, touch-down = `land` (body clips, fallbacks in `rig_spec.json`).

### Defend on the move (Mr D 2026-12-30)
Parry, held block and defend actions never slow a fighter. While he is moving, the hips and legs keep the run / jump /
flight clip and only the spine and everything above it play the defend clip, eased in (0.07 s) and out (0.18 s); the
chest faces as in the defend clip whatever the run's hips do. Standing still, the whole body plays it. Any other action
gets the same with **FX Studio 3D > Upper body only while moving** (`action_settings[a].upper_body`; off switches it off
for a defend). Actions with their own movement, hop chains and ultimates stay whole-body. Code: `glbUpPick` /
`glbUpApply` (`glbody.js`), `upperAct` (`parryphase.js`). Game only; the studios preview the whole-body clip.

## FX Studio 3D (Daniel 2026-11-24)

`FX Studio 3D.bat` (repo root) opens `v3/tools/fxstudio3d.html` in Edge. It does for V3 what FX Studio did for 2D:
per action, the FX (look, timing, where they start, how they lie in 3D, their movement and damage) and how the body
moves through the action. Daniel's choices: a new page that reads / writes the character's own `<name>.fxkit.json`
(the 2D data stays shared, 3D settings sit beside it); the FX keep their **2D anime look** but fit the 3D world
(2.5D: FX Studio's own drawings laid on cards placed in 3D, no new 3D FX); an effect hits **every enemy it touches**.

- **Characters folder…** once (remembered; Reconnect on a new visit): every folder with a `.fxkit.json` is listed. Base bodies
  (Daniel 2026-12-29: moves made in Rig Forge 3D on a base such as Sasuke could not be edited here) are listed too, under
  "Base bodies": the bases Rig Forge 3D lists (`bases/*_bases/*`, `bases/quaternius_ubc/Superhero_*`,
  `bases/girush_yw|downloads|local/*`), the base itself as the body with the clips Rig Forge 3D saved in it. Their FX file
  is `<Base>.fxkit.json` BESIDE the .glb (the one Rig Forge 3D reads / writes); without one it starts empty, every clip an
  action, and Save creates it. Edit in from Rig Forge 3D opens the base. The game still plays fighters only: a base's FX
  file is for the studios until a fighter is built on it.
  The fighter wears the shared body (`ual_swordsman.glb`) with its own clips (`<name>.glb`, retargeted as in V3), in
  its palette colour; a grey dummy stands as the target (distance / angle / height, or drag it).
- **Fighter** panel (preview only, never saved; remembered in the browser): X / Z / Height where the fighter stands
  when the action begins and Turn (0 = faces the target or its travel as in the game, + = to its left); or on the stage
  **Drag: fighter** (move arrows, height included) / **Turn: fighter** (a ring round the body). The action's movement
  starts from there; the dummy's distance / angle stay measured from the stage centre; Back to the centre resets.
- **Preview**: Play / scrub / ◀ ▶ frames / loop / speed; the timeline shows each effect's frames and the body
  movement; after the action it runs 0.7 s more so shots finish. Hits on the dummy flash it and show the damage.
  Stage toggles: **Planes** (an outline of the plane each live effect lies in: yellow side, green flat, blue ground,
  violet billboard), **Anchors** (the body's FX anchor points), **Path** (the body's movement), Camera presets.
- **Actions**: every action in the FX file's `timing`, its length (frames × ms) and cooldown.
- **FX of this action**: on / off, **+ Add from preset** (FX Studio's 184 presets; the **3D · ...** groups at the top (Daniel 2026-11-26) copy every preset that draws as a 3D shape, by family, "· part 3D" = some of it stays on a card), **+ Blank** (any kind),
  **Copy from** another action, Duplicate, Delete, Go to start.
- **Start spot & 3D placement** (per effect, `effects[i].fx3d`, see below), **Look & timing**, **FX movement**,
  **Damage** (incl. hit depth), **All look settings** (every `params` value, filterable) and **Effect JSON**
  (the whole effect, for anything the panels don't show).
- **Keyed settings** (Daniel 2026-11-24): an effect's keyframes (`keys`, made in the 2D FX Studio) can switch a
  setting mid-action (hooded_blades' blades: frame 8 sets Moves = travel). Such rows show a ◆ badge (`f8 → travel`) with
  × to drop the key; changing a keyed setting in a panel also drops it from every key, so the value you pick plays the
  whole action (the key's other values stay). The FX list marks keyed effects `◆n`.
- **Action movement** (per action, `action_settings[a].move3d`, see below).
- **Apply to other actions…** (Mr D 2026-12-30; `MULTI` in fxstudio3d.html): in Action movement, Weapon swing slash, Hit stop
  and Blade hop chain. Tick actions (All / Attacks / None; each shows same / on / off), then **Copy these settings** puts
  the whole panel on them, or **While I edit** makes every later change on them too: only the changed setting (steps /
  copies lists go over whole), and a ticked action whose panel is off gets the whole panel. While I edit turns off when
  another action or form is picked. **Fit frame numbers** (movement, swing) scales From / To frame to each action's
  length; ms times stay. One undo step for all of them. Studio only: the saved data is the same per-action keys.
- **Character**: **Can fly** (`flight.enabled`, gravity.js); **Sprint Lv2 (%)**, **Lv3 speed** on / off and **Lv3 speed (%)**
  (`sprint: {lv2_pct, lv3, lv3_pct}`, sprint.js; see "Movement: continuous + sprint").
- **3D shape & cel look** (per effect, the `fx3d` render / toon keys below).
- **Save** (Ctrl+S) writes the `.fxkit.json` back (Edge / Chrome; other browsers download it). Undo / Redo (Ctrl+Z /
  Ctrl+Y), Space = play, ← → = frames. `run_v3.bat` repacks the characters, so the game plays what was saved.

**How the 2D FX live in 3D (`v3/js/fx3d.js`, shared by the game and the studio).** Each action gets its own lane: an
`FXK.Player` in a 2D frame locked when the action starts (origin = body centre, 2D x = level toward the target,
2D y = down). Shots keep flying where they were fired; FX on the body follow it. Anchors (`haR`, `wtip`, `head` ...)
are read from the 3D bones (RIG_SPEC section 3 map; Rig Forge 3D's own `pb_rig3d` anchors; `bone:<Name>`), 2D-only
anchors (coat tails, extra lines) fall back to the 2D drawing's point. Each effect is painted onto its own card
(per spawn point) laid by its `fx3d` block:

| `fx3d` key | Meaning (default) |
|---|---|
| `lay` | `auto` (glow / particles / pulse / ghost → billboard, the rest → side), `side` = upright through the aim line, `flat` = level at its height, `ground` = on the floor, `billboard` = faces the camera |
| `tilt_deg` / `yaw_deg` / `pitch_deg` | roll about the aim line (90 lays a side effect level), turn about up, tip up / down (0) |
| `pivot` | turn about `spawn` (its start point) or `figure` (the body centre) |
| `anchor` | where it starts on the 3D body, overriding the effect's 2D anchor ("" = its own) |
| `offset` | [forward, up, side] metres added to where it lies ([0, 0, 0]) |
| `size_pct` | drawn size (100) |
| `ink_px` | dark cel outline round the drawing, card pixels (0 = none) |
| `depth_m` | an enemy body within this many metres of the effect's plane can be hit (0.8; billboard x2) |
| `card_fit` | card performance: `fx` = the card's canvas covers only the effect's drawings, `centre` = also the fighter's body centre (old: a shot far from the body stretched its card back to it) (`fx`) |
| `card_size` | `exact` = canvas the size needed (64 px steps, made smaller once 1.5 x too big), `pow2` = next power of two, made smaller only at 4 x (old) (`exact`) |
| `card_res_pct` | card max resolution, 100 = 3 canvas px per screen px (the old fixed cap), lower = softer up close, cheaper (10-100, 100) |

Card performance (Daniel 2026-11-29): every card is repainted and re-uploaded to the GPU each frame, so its canvas size
is the cost. new_fighter's ultimate (two homing Ethereal blades) used two 2048 x 2048 cards under the old box; with the
defaults above it is ~1 MPx per frame instead of ~9.4 (measured ~70 % less render time). FX Studio 3D: Place panel,
"Card performance" (card effects only).

**Spin & turn on its centre (Daniel 2026-12-02).** FX Studio 3D Place panel, section "Spin & turn (on its centre)", per
effect (`fx3d` keys, all off by default so old files play the same; `fx3d.js` `Runner.rotate` inside `xform`, so the card,
the 3D shapes and the hits all turn together):

| `fx3d` key | Meaning (default) |
|---|---|
| `rot_axis` | `facing` = in its own plane (saw blade), `up` = round the vertical (spinning top), `aim` = along the aim line (drill), `tumble` = a seeded tilted axis per copy (`facing`). A billboard always turns in the screen |
| `rot_centre` | `middle` = the effect's own point (two-ended effects: between the ends; follows a flying shot), `spawn` = its start point, `figure` = the body centre (`middle`) |
| `rot_off` | [fwd, up, side] metres added to the centre ([0, 0, 0]) |
| `spin_deg_s` | spin speed, deg/s (0 = none) |
| `spin_dir` | `cw` as set / `ccw` reversed / `random` per copy, seeded (`cw`) |
| `spin_jit_pct` | seeded +- speed per copy (0) |
| `spin_wobble_pct` | seeded uneven surges / stalls in the speed, two mixed waves per copy (0) |
| `spin_ramp_ms` / `spin_stop_ms` | spin up from still / slow to a stop before the end of its life (0 / 0) |
| `turn_from_deg` / `turn_to_deg` / `turn_ms` / `turn_ease` | a turn over time on top of the spin (`turn_ms` 0 = its life; ease inout / linear / in / out) |

The spin is summed tick by tick (`rotDeg`, cached on the instance, recounted when the studio rewinds). A spinning card gets
its own card per copy. Ethereal blade swarms only take the turn at their spawn.

Hits: every enemy within `depth_m` (+ its body) of the plane is tested in that plane with FX Studio's own rules
(`FXK.resolveHits`, exported for this), each enemy with its own hit count, so a slash can cut through a crowd and a
non-piercing shot stops at the first. In training every dummy can be hit.

**Knockback angle (Daniel 2026-11-28).** FX Studio 3D Hit panel, per damaging effect (`fx3d.kb_*`): **Knockback
direction** auto (default = as before: away from the attacker, heavy hits may LAUNCH / SPIKE / blowback-lift at random) /
angle from the attacker -> target line / from the attacker's facing / from the effect's own travel or swing at the hit
(FX Studio's 2D hit direction turned into its plane; falls back to the line). **Angle** (0 = along it, 90 = its right,
-90 = left, 180 = back), **Elevation** (-90..90: + launches, - spikes a target in the air; on the ground it only holds
it), **Spread** (+- deg, random per hit on both). `fx3d.js Runner.kbDir` -> `onHit(..., dir)` -> `fxlive.js fxHit` ->
`damage(..., fx3 = {dir})`: the push the hit adds keeps its strength (knockback + weight) and is turned onto the angle
(`combat.js kbAim`); the random launch / spike branches are skipped; the up / down part = push x `KB_VK` 1.7 (x launch
power when up) via `kbLift` (> 300 px/s up = stunned in the air; LAUNCH / SPIKE callout on heavy hits). Blocked /
parried / armoured hits are turned but never lifted. Transformation pushes (`fxShove`) use it too. Studio: a gold
arrow out of the dummy shows each hit's direction (~0.8 s).

**Hit fixes (Daniel 2026-11-26, "FX are simply phasing through the target").** Measured in headless AI battles: 6-29 %
of the effects that touched a target never dealt damage. Fixed in `fx3d.js` / `fxlive.js` / `combat.js`:
- **Aim:** an action's lane no longer stays locked toward where the target stood when the action began. It turns
  (`REAIM_DEG` 15 a tick at most, never flipping) so the fighter -> target line stays in its plane; body-bound effects
  follow. A **free** effect (shot, thrown blade, slam ...) moves into its own **shot lane** the tick it is free
  (`detach` / `sortShots`): the frame turned about the effect's own point so the target lies in its plane, then frozen.
  A shot flies straight at where the target was when it left, so a real side-step still dodges it. Homing shot lanes
  re-aim every tick (they home in 3D); a keyed motion switch (static -> travel blades) re-aims once.
- **Defended contacts keep the hit:** when the target is in dodge i-frames, a parry window or a blink, `damage()`
  turns the hit down and `fxHit` returns how many ticks the defence still lasts. `Runner.tryHit` then puts the
  effect's hit count, life and lodging back, and it is not tested on that enemy again until the defence is over, so
  it can still land. Particles are tested one chunk at a time for this. A dodged FX shows a ghost + ring on the dodger.
- **No height-gap check for FX:** `damage(..., fx3)` skips the stand-in melee's "too far above / below" test (the
  FX's own 3D contact decides), so an FX fired from a jump lands on a grounded body.
- **Homing effects** (motion homing, 2026-12-11): sized (`size_pct`) and tilted (`tilt_deg` / pitch / yaw) about their
  OWN point, not where they spawned. They steer in the lane's own 2D frame, so sized / tilted about the spawn point
  their whole flight path was shrunk and turned with them and they homed onto a spot beside / above the target
  (Blademaster's air crescents at 54 % / 54 deg circled 2 m round a point 5 m over the target's head and never hit).
- **Swept test:** a fast free sprite / glow / technique is also tested at points along this tick's path
  (`Runner.sweep`), so a 150-200 px a tick homing punch can't skip over a body.

**Drawn path (Mr D 2026-12-31; `js/drawpath.js` shared maths, `js/pathedit.js` the studio editor).** FX Studio 3D
section **Drawn path** (or the **Draw path** button on the stage): draw, in the 3D view, how an **effect** or **your
body** travels. Click empty space = add a point (on a plane facing you, so look from the side to set height), drag =
move it (Shift = level), hold the left button on empty space or the line's end to paint it freehand (right button turns the view while drawing; Ctrl + drag moves the end point; with no effect on the action it draws for the body), C = sharp corner, Delete = remove, Esc = stop, Ctrl + click the line = a point in the middle.
Each point follows **me**, follows **the target**, or **stays where put** (where you stood when it began).
Blue strokes are 10 ms apart (wide = fast; the game itself steps every 16 ms). **Checkpoints** (click the line): drag
along the line to retime or type the time; each section has its own pace (steady / ease in / ease out / in and out +
strength); **Then** = start another effect of this action there (it no longer plays on its own start frame) or begin
another action (game only). Saved as `effects[i].fx3d.path` / `action_settings[a].move3d.draw` with `path: 'drawn'`.
An effect on a path keeps its look, spin, size and hits; its own FX movement is replaced. Not for blade swarms, ground
cleaves or black flames. A body path only lasts as long as the action.
**Timing and replication** (same panel): **Start to end (ms)** stretches or squeezes the whole line; each point can
**snap here** (the stretch to it takes no time) and **wait (ms)**; **Wait at the end**; **Copies / every (ms)** sends more
of the effect down the same line; a checkpoint's **Then** can **renew** the effect (it starts again from that spot and
rides on) or **replicate** it (a copy stays there). Snap and wait work for the body's line too; copies, renew and
replicate are for effects.

**Action movement (`action_settings[a].move3d`, fxlive.js in the game).** `enabled`; start: `start_mode` stay / blink /
dash (`start_ms`) to a spot `start_dist_m` from the target at `start_angle_deg` (0 = the fighter's side of the target,
180 = behind it, mirrored by `side`) and `start_height_m`; then `path` none / line / leap / arc / zigzag / flank /
hit_retreat from `from_frame` to `to_frame` (-1 = the end) to the end spot (`end_dist_m`, `end_angle_deg`,
`end_height_m`), shaped by `arc_m` / `zigs`, eased by `ease`; `face` target / travel. While it runs, the clip's root
motion, the lunge, drift and gravity stand aside; afterwards a ground fighter falls back down. Solo + Battle.
**Follows the target** (`track_pct`, default 100, 2026-12-11): the spots follow the target LIVE. The plan used to aim at
where the target stood when the action started, so a target that stepped away, or was knocked back by the first hit,
was missed. Now `track_pct` % of the target's move since the start is added, blended in along the path (none at a
"where it stands" start spot, all of it at the end spot; a blink / dash start spot is the target's from the first tick;
hit & retreat goes back to where it started), so the start never jumps and the end lands on the target. 0 = the old
locked spots. Game only (the Studio dummy never moves).
Heights have no floor (Daniel 2026-11-29; Studio sliders -8..8 m, any typed value): below 0 = under the baseline.
A ground fighter left below it stays there (gravity.js `groundAltitude`) until it jumps (rises through the baseline,
lands on the ground), is hit with stun (back on the ground) or a move / snap lifts it; a flyer flies back up.

**Free movement (`move3d.frame: 'self'`, Daniel 2026-12-01: movement that doesn't home in on the target).** "Measured
from: itself" in FX Studio 3D. Every spot is an offset from the fighter along a forward locked when the action starts
(toward the target then; with no target, its facing, so it also runs without one; the target moving later changes
nothing). Start: stay / blink / dash to `self_fwd_m` / `self_side_m` / `self_up_m` (e.g. up 6 = starts in the sky). Then
`steps` run in order from `from_frame` (`fx3d.js selfPlan`): `dash` (moves by fwd / side / up, `arc_m` hop),
`jump` (rises, eases out), `fall` (drops to the ground, eases in like gravity), `strike` (2026-12-11: dashes onto the
target, stopping `fwd` m short of it along the way it comes in (- = past it), `side` aside, `up` over its feet, `arc_m`
hop, eases in; it follows the target LIVE and every step after it goes on from where it struck: the one homing step in
free movement), `orbit` (`deg` round a pivot at
self / start / target + `pivot_fwd` / `pivot_side`, rising by `up` = spiral), `blink` (vanishes, reappears at the offset;
game: ghost + ring; `ms` = hidden time), `wait`, `rotate` (Daniel 2026-12-05: turns the whole body by `yaw_deg` (Turn,
round its up axis, on top of Faces, + toward Side), `pitch_deg` (Flip, + = front flip) and `roll_deg` (Roll / cartwheel,
+ = head toward Side) about the body centre over `ms`, while moving by fwd / side / up (+ `arc_m`); the turns add up and
are held until the action ends, then the body eases back upright; `plan.rot(ms)`, painted by anim.js, the yaw also turns
the FX facing in fxlive.js; it turns the body on its OWN axis and never moves it: `rot_pivot` centre / feet (+
`rot_fwd` / `rot_side` / `rot_up`) = the body point that stays still; `alongside` = the turn runs at its Starts at time on
top of the step chain (a dash keeps going while it spins, nothing is cut); switching a step to rotate zeroes its own
offsets and ticks alongside). Per step: `ms`, `start_ms` ("Starts at", Daniel 2026-12-05: ms from the
action's start, -1 = right after the step before; earlier than the step before ends = that step is cut where it is then
and this one takes over from that spot, a step not begun yet is dropped; scaled by `steps_fit`), `delay_ms`, `repeat` (+ `alt_side` zigzag),
`ease`, `dir_from` forward / last (offsets along the way the last step went, + `turn`), `jitter_deg` / `jitter_m`
(seeded wobble per run), `enabled`. Side mirrors + sideways / + degrees. `steps_fit` squeezes the list into
from_frame .. to_frame; otherwise steps past the action's end are cut (the Studio says so). Face adds `forward` (the
locked forward). The Studio has 20 presets as foundations (Jump up, Jump up & land, Sky drop, Sky dashes, Sky dash
chain (each its own delay), Orbit, Spiral rise, Circle the target, Dash forward, Step back, Side step, Backflip,
Retreat hop, Cross-up, Rise & hover, Drop down, Dive bomb, Zigzag advance, Blink chain, Wild sky storm): "Use" replaces
the movement, "+ steps" appends their steps. Steps can be reordered, duplicated, switched off. Solo + Battle.

**Boundary (`move3d.bound`, Daniel 2026-12-05).** Under Action movement → Boundary: where the body may not be while the
action plays. `bound` on/off; overall `bound_min_m` (Closest) / `bound_max_m` (Farthest) = straight-line 3D distance
from the target's feet, 0 = no limit; per axis `bound_x` / `bound_y` / `bound_z` + `_min` / `_max` = signed ranges in
the target's frame, locked when the action starts: Z + = toward where the fighter stood (in front), - = behind the target;
X + = toward Side (mirrors with the move); Y + = above the target's feet. Any spot of the move outside them snaps to the
closest allowed spot (`FX3D.boundPlan` wraps `movePlan`, so target and free movement both obey it). Game: measured from
where the target stands each tick (`fxlive.js mv3Tgt`; no live target = where it stood at the start). Studio: from the
dummy, drawn round it with Path view on (cyan = Farthest, orange = Closest, green = axis box). Where the axis ranges and
Closest cannot both hold, the axis ranges win. **Only at start** (`bound_start`): the limits hold for the first ms only
(the start spot is snapped into them, e.g. so the fighter never starts inside the target), then the boundary is removed;
the whole move is shifted by that snap so it carries on with no jump (`FX3D.boundPlan`); measured from the target the
shift fades out along the path (2026-12-11), so the end spot still lands where it is set instead of being carried off
the target by the snap. **Boundary presets** (Preset row under the Boundary heading, `BOUND_PRESETS` in fxstudio3d.html): Melee spacing (Strike
range: Closest 0.8 / Farthest 2.5; No pass-through: Closest 0.8), Which side (Stay in front: Z 0 to 30 + Closest 0.6;
Behind only: Z -4 to -0.5), Height (Ground only: Y 0 to 0; Low hop cap: Y 0 to 1.5; Hover above: Y 2 to 6 + Farthest 6).
"Use" replaces every boundary setting; "+ add" layers it on (where both set the same limit, the stricter one is kept).
Solo + Battle.

**3D cel-shaded FX (Daniel 2026-11-24: "3D in shape, 2D in cell shading", starting with the foundational kinds).**
Per effect `fx3d.render`: `auto` (default) = a real 3D shape for the kinds below, a card for the rest; `3d`; `card` =
the 2D drawing as before. Blades and the other technique / gun / defender styles stay cards for now; punches and kicks are
3D since 2026-11-25 (below).

| Kind | 3D shape |
|---|---|
| ribbon (laser trail) | a tube along its trail, thick at the head, tapering to the tail (`laser_width_pct`) |
| sprite orb / bolt | a sphere head (a bolt stretches into a capsule along its flight) + a **laser streak**: a tapered tube stretched away opposite the way it moves, `laser_streak` ticks of its travel long (faster = longer), capped at `laser_max_m` |
| beam | a tube from the base (hand) to the head with FX Studio's base / head widths (`beam_width_pct`, `beam_wobble_pct` throb), a bulb at the head (`beam_bulb_pct`) and a flare at the base (`beam_flare_pct`) |
| particles | 3D chunks (`chunk_shape` shard / ball / cube, `chunk_size_pct`) that spin and also fly out of the plane (`chunk_spread_pct`) |
| glow (orb) | a sphere (its visible radius, pulse) |
| pulse (impact) | per ring: a see-through expanding shell (`impact_shell`, `impact_shell_pct`), a flat shock ring spreading level (`impact_ring`) and radial spikes on the first ring (`impact_spikes`, `impact_spike_pct`) |

Look (every effect, tunable in FX Studio 3D's "3D shape & cel look"): `toon_bands` flat colour bands from the edge
(`toon_shade_pct` brightness) to the full colour, a white-hot flat core where the surface faces the camera
(`toon_core_pct`, `toon_core` colour), a dark ink outline (`toon_ink_m`, an inverted hull), `toon_alpha_pct`,
`toon_sides` facets. Colours = FX Studio's colour mode / palette. Hits: a 3D shape hits with its 3D shape. The enemy's
distance off the effect's plane is folded into its 2D offset from the nearest point of the shape (exact for spheres
and tubes), so FX Studio's own rules (damage, re-hit, pierce, pulse ring sweep, per-particle hits) still decide.
`depth_m` applies to cards only. Every 3D shape fades out within ~1.8 m of the camera (`TOON_FS`), so a big ring or
flash passing the lens never blanks the screen.

**3D punches, kicks and impacts (Daniel 2026-11-25: "recreate the FX we have into 3D versions, start with punching
motion effects and impact effects").** Techniques `impact_punch`, the five kicks (`roundhouse_kick`, `thrust_kick`,
`axe_kick`, `spinning_kick`, `rising_kick`) and `serious_punch` draw as 3D cel-shaded shapes (`render` auto / 3d).
FX Studio's own timeline and random streams decide everything (`STRIKEFX.parts` / `KICKFX.parts` / `POWERFX.sp`,
exported for this with no change to 2D drawing); `fx3d.js drawStrike` builds the shapes. His picks:

- **Energy look first:** only parts set to `energy` (`fx_motion` / `fx_impact` / `fx_env`) are 3D; `ink` / `gritty`
  parts stay on the effect's card (painted with the 3D parts left out). The serious punch is 3D whole.
- **Fist path = from the 3D fist, out along the aim:** the fist / foot starts at the real 3D hand / foot and drives out
  to FX Studio's full reach along the aim, then back. `strike_limb` auto = the effect's own anchor if it is a hand / foot,
  else the hand (punch) or foot (kick) that moves furthest forward, locked when the blow lands. Hits stay FX Studio's
  own punch / kick line in the effect's plane (unchanged), so damage and reach are as in 2D.
- **Impact = a forward 3D cone:** flash, pressure spheres pushed along the blow, rays and sparks thrown in a cone round
  it (sparks fall and skid on the floor), a star of spikes, a shock ring standing across the blow + a broken one; the
  impact frame (`impact_frame` local / full: flash + focus lines) faces the camera.

| Part | 3D shape |
|---|---|
| motion (`fx_motion`) | wind-up glint + ring; smear frames = tapered tubes of the forearm / shin; air strokes = tubes spiralling round the path (`strike_spin_deg`); the fist / foot = a sphere stretched by its speed + two after-glows |
| impact (`fx_impact`) | the forward cone above |
| ground (`fx_env`) | level rings, dust spheres drifting all round, sparks off the wave's edge; axe crater = scorch disc + cracks running out all round + rock shards thrown up; spinning kick vortex = level broken rings turning round the body (on the floor with `strike_ground`) |
| serious punch | wind-up rings + motes, a round 3-layer shock cone (colour / bright / white-hot) with vapour rings, speed lines all round, the shock front ring, clouds blown out all round the line, the sky split, the fist flash + spikes |

**3D sword FX (Daniel 2026-11-25, batch 2 of "more 3D FX": sword slashes + crescents; then gunfire + ki barrage, ethereal
blades, auras + power techniques).** Every slash-family style (`SWORDFX.CUTS`: rising / horizontal / diagonal / overhead
slash, forward sweep, the combos), `straight_slash`, `crescent_wave`, the six crescent styles, `forward_thrust` and the
`arc` kind draw in 3D (`fx3d.js drawBlade`, geometry from `SWORDFX.geo`, `SLASHLINE.span/slices`, `CRESCENTFX.pts/moons`,
`FXK.arcSegs`, all exported with no 2D change). The blade is a **band**: FX Studio's crescent outline given a real
lens-section thickness (`blade_thick_pct`, 35 % of its width; each face its own vertices so it shades bright with a ridge),
its tail fading per vertex (`aA` attribute in the toon shader). Slashes: aura band, blade, white-hot edge, air lines,
the glowing path, the pressure line, the head glint, sparks thrown out of the plane with gravity, hit marks; combo_cross's
X. Straight slash the same along its line. Crescents (wave + styles): aura, blade, a deep core standing proud of both faces,
white-hot leading edge, flame tongues fanning out of the plane, afterimages, embers, launch bursts, X glints (helix /
split / scatter), end shards as spinning 3D chips; the ground drag and moonfall stand on the floor (`strike_ground`) with
the contact glow, chips and sparks thrown back, the slam's light pillar, level rings and shards. Thrust: a layered
tapered spear, speed lines all round, pressure rings, sparks, the pierced line. Arc kind: a band round its centre with a
white core. Hits stay FX Studio's own. `blade_extension` (no character uses it) stays a card.

**3D gunfire + ki barrage (Daniel 2026-11-26, batch 3).** The ten `GUNFX` styles and the ki barrage draw in 3D
(`fx3d.js drawGun` / `drawKi`, rounds from `GUNFX.geo.rounds` / `STRIKEFX.ki.shots`, so every round flies and hits where
FX Studio puts it). Tracers / pellets / slugs = tapered streaks with a hot head (slugs wrapped in rifling rings), the orb =
a sphere with ghosts and turning rings, the rocket = a steel missile with four fins, an exhaust flame and a smoke trail,
the drill = a cone with spiral grooves and a wind helix, the thunder bullet = a jagged 3D lightning trail with arcs.
Muzzles: flash, star, prongs fanned round the barrel, the shotgun's flash cone + pressure ring, the gun kata's swing.
Brass / shotgun shells tumble out sideways and bounce on the floor, smoke balls rise, the gatling's six barrels turn round
the aim, the charged blast gathers streaks from all round, the sniper's laser + a camera-facing reticle, its rail with a
true 3D double helix. Impacts: sparks in a cone, the heavy hit (3D spike star, shock rings across the line), fireballs
with billows and rings, lightning dropping from the sky with crackles, drill shards. Ki: comet shots, hand glows, flashes,
detonations, smoke piling up. Keys used: `strike_glow_pct`, `strike_ground` (+ toon_*). `void_sniper` is a weapon style
(weaponfx), not part of this batch.

**Punching FX + impact FX (Daniel 2026-11-26: "10 new punching FX and 10 impact FX", anime hyper action: speed &
distortion, debris & environment, elemental flavours).** `tools/fx/studio/hyperfx.js` (`G.HYPERFX`, technique styles,
registered into `FXK.TECH_STYLES` on load; loaded by `v3/index.html` and FX Studio 3D, not the frozen 2D studio). Each
style is one recipe (`HYPERFX.parts`): shapes in a local blow frame [forward, up, side], drawn as 3D cel shapes by
`fx3d.js drawHyper` (2D flattening in `HYPERFX.draw` for render "card"). Presets in FX Studio 3D: groups **3D · Punching
FX** / **3D · Impact FX** (and "Punching FX" / "Impact FX").

- **Punching FX** (`pfx_*`: speed-line burst, afterimage fists, vacuum cone, blazing fist, thunder knuckle, frost jab,
  void knuckle, cyclone hook, rocket jab, phantom rush): what happens round a fist WHILE a character punches, not a punch
  technique. The effect rides its anchor (default `haR`; Start at = another hand / foot) and reads that point's REAL 3D
  path every tick, so trails / afterimages / jets follow any punch clip. Forward = toward the target (else the way the fist
  moves). `swing_ticks` = ticks from the effect's start to the contact beat (set the start frame so it lands on the hit),
  `hold_ticks` = linger. Visual only by default.
- **Chidori** (`pfx_chidori`, Daniel 2026-12-29, presets "Chidori" and "Spiral lightning (0.1 wind)"; picked from GIF mocks
  in the project folder `chidori/`, mock maths `chidori_mock_render.py` `variant_g`): a white-hot core swallows the hand,
  erratic bolts crackle out of it, and when the hand moves fast (`wake_min_ms`..`wake_max_ms` m/s) it leaves a lightning
  WAKE that flows like the 0.1 wind spiral: the hand's real 3D path (`C.path`, `HYPERFX.pathTicks` = trail life) is re-run
  each frame through 3D ports of `laser/worldfx.py` `Trail` (`ChiTrail`: carry 35 %, momentum 90 %, swing 40 %) and
  `trail_ribbons` (`chiRibbons`: thins where stretched, wears and parts). The coil is OFF (strands fan apart along the flow);
  `chi_spiral` on = the 0.1 spiral itself. Along each ribbon: coarse kinks across the flow + fine jag (`chiJag`, only
  perpendicular), crossing strands, side-on forks; near an end that thins away the bolt breaks into separate pieces slid on
  along its own flow (`break_pct`, `break_slide_pct`), and after contact the breaking crawls in toward the hand as it dies.
  Contact burst = a forked bolt that breaks apart. Bolt = white core + blue sleeves, all additive (`CHIDORI_PARTS` in
  fx3d.js); the maths runs in the mock's units (`CHI_U` = 120 / 28) so it plays like the GIF. Settings panel `UI.pfx_chidori`.
  Damage (Claude's call 2026-12-31, after Mr D reported the heavy not hitting): treated as a lit hand, not a punch. It hits whatever the hand touches, once per target, from the
  start until swing + hold ticks end (before, only on the contact beat at tick `swing_ticks`, after a short dash was over).
  Sasuke's heavy also ends its curve with a `strike` step onto the target (needs lock-on, like every strike step).
- **Impact FX** (`ifx_*`: shockwave crater, spark star, distortion ripple, pierce-through blast, inferno burst, thunderclap,
  glacial shatter, void implosion, earthsplitter, sonic boom): standalone hit FX, preset anchor `target`, Motion static,
  forward = caster -> target (pierce / sonic / earthsplitter blow out the far side). Hit once in its first `swing_ticks`+1
  within `radius`, `hitstop_ticks` on a hit, `shake_px` camera kick when it bursts. Debris lands on the floor.
- Settings: `radius`, `length`, `swing_ticks`, `hold_ticks`, `density` (count x), `hitstop_ticks`, `shake_px`. Elemental
  styles keep their element colours unless Colour = palette (then tinted by the fighter's palette). Toon keys apply.

**3D ethereal blades (Daniel 2026-11-29, batch 4: "an energy sword of light, wielded magically; hundreds of them
spawned through portals and controlled magically").** Daniel chose from a five-look concept page (Halo Lances, Rift
Storm, Sky Gate Rain, Seraph Wings, Constellation Cage), took all five, as mix-and-match settings, with their own 3D
motion and 3D blade hits. `js/eblade3d.js`: an FX Studio blade effect (prim sprite, shape blade) with
`fx3d.eb_swarm` on becomes ONE swarm (the first instance per action lane; its 2D copy is neither drawn nor hit-tested).
Without the switch a blade stays the 2D card as before, so Hooded Blades is unchanged.

| Key | What |
|---|---|
| `eb_blade` | blade shape: `lance` (slim, crescent guard), `katana` (faceted crystal, curved), `great` (broad greatsword), `feather` (curved sabre), `star` (leaf blade, star guard) |
| `eb_portal` | portal look: `runes`, `rift`, `ripple`, `mandala`, `star`, `none` |
| `eb_form` | formation (also places the portals): `halo` (3 counter-turning rings behind the caster), `storm` (orbits round the caster), `canopy` (hanging under a gate over the target), `wings` (two beating wings on the caster's back), `cage` (a turning sphere round the target) |
| `eb_strike` | `volley` (straight, in formation order), `drill` (spiral in round the target, then dive), `rain` (fall onto the ground round the target), `helix` (spiralling streams), `converge` (all slam in, hold, burst out) |
| `eb_end` | after a hit: `auto` (rain plants, converge bursts, the rest break), `break`, `pierce`, `plant` |
| `eb_count`, `eb_size_pct`, `eb_reach_pct`, `eb_portal_pct` | blades (1-400), blade size, formation size, portal size |
| `eb_spawn_ms`, `eb_hold_ms`, `eb_strike_ms`, `eb_after_ms` | pour out of the portals, hold formation, launch spread, stay planted |
| `eb_chaos_pct`, `eb_spin_pct` | seeded per-blade wobble / spread / timing; formation speed |
| `eb_hue` (+ `eb_hue_spread`), `eb_invert`, `eb_threads`, `eb_streaks` | prism hues per blade; void blades (dark body, glowing rim, light ink); light threads hand -> blades while in formation; speed streaks |

Blades slide out of their portal tip-first (cut by the portal's plane), ease into formation, launch at the target as it
stands at their launch tick (a side-step dodges). Caster formations follow the caster, target ones the target. Look =
the effect's colour with the cel keys (`toon_bands`, `toon_core_pct`, `toon_shade_pct`, `toon_ink_m`,
`toon_alpha_pct`), the planet bend and the near-camera fade. Hits: only striking blades, each as a 3D segment (hilt to
tip) against every enemy body; damage / knockback = the effect's battle settings; `rehit_ticks` > 0 = the swarm lands
on one body at most that often, else every blade hits each body once; a defended contact (dodge, parry, blink) leaves
the blade going. `kb_dir` travel = the blade's own flight. Striking blades are also listed in `worldFx` (planet
scenery, conditions) as short beams. The swarm lives on its own clock (`EBLADE3D.lengthMs`): FX Studio 3D's preview
tail stretches to it. FX Studio 3D: section "Ethereal blade swarm" (on any blade effect), presets group
"Ethereal blades 3D" (the five looks; also under "3D · Ethereal blades"); these presets exist only in FX Studio 3D.

**Blade hop in 3D (Daniel 2026-11-29, "implement the blade hop feature to v3d"; port of `laser/bladehop.py`).** His picks:
both kinds of blades are hop beacons; the chain throws REAL 3D blades; a fighter lands where the blade really is (beside
a planted one, mid-air at one in the air); move3d also gets "blinks onto a hop blade". Solo + Battle, game only.

- **Beacons** (`FX3D.Runner.hopBeacons`, fx3d.js): FX Studio blade effects with Blade hop on (`params.hop`, e.g. Hooded
  Blades' Sword Graveyard swords, still drawn on cards) placed in world space from their 2D spot; 3D swarm blades with
  the new `fx3d.eb_hop` (FX Studio 3D "Hop beacons", eblade3d.js `Swarm.beacons`: planted blades = field, striking ones
  = thrown); and the chain's own thrown blades. Field = planted or standing still and not thrown by a chain. The
  conditions `hop_blades` / `hop_blade_near` count all of them (realkits.js `hopBlades`).
- **The chain** (`action_settings[a].hop`, same keys as FX Studio's Blade hop chain; `bladehop3d.js hopStep` from the
  fighter's action timeline): the action loops while it throws every field blade (max_throws) one by one - source
  recall / ground / blink / mix, field_pick - as an `EBLADE3D.HopBlade` (eblade3d.js: the blade's own shape / size /
  colour, launched at the target's centre, seeded spread about a random axis then curving back in, past_px past it:
  hang / plant (dives 70 deg into the ground) / fly; hold_ms; pierce, hits each enemy once with a 3D hilt-to-tip
  segment, kb along its flight; laser trail = laser_trail points), waits for blink_on, vanishes gone_ms, lands on
  land_pick (arrive catch / stay / shatter = shards), then the gap (gap_start_ms easing to gap_end_ms). Done -> the
  action ends and `finisher` plays (any action of the file, `k.defOf`, e.g. switch_out). No field blade when it starts
  = the action plays once as normal. Cut off (a hit, K.O.) = the fighter reappears where it is. 2D px -> m: 28 px =
  1.8 m, speed in px a tick.
- **move3d start "blinks onto a hop blade"** (`start_mode: 'blade'`, `blade_pick` newest / behind / nearest): the start
  spot is the picked blade's landing spot (it is then caught / stays / shatters by its own Blade hop arrival); none out
  = as "blinks to the start spot".
- FX Studio 3D: section **Blade hop chain** (per action), "Hop beacons" in the swarm section, the new start option.
- **Blade burst (finisher)** (Daniel 2026-11-29: "when a blade of that fx hits its destination, an explosion from that
  point knocks back all the blades away"): `fx3d.eb_burst` on any blade effect (3D swarm or 2D card) = off / first /
  every / last blade to arrive (per cast). Arrival = a swarm blade reaching its strike point `H[i]` (rain: on the ground);
  a 2D blade when it plants, lodges, hangs (hop) or passes its target with hop_after fly. At that point `Runner.hopBurst`
  (fx3d.js) sets off a blast (rings + shards, `eb_burst_shake`) and takes every OWN hop blade within `eb_burst_r_m`:
  each is blown straight out from the point as a scatter `HopBlade` (speed `eb_burst_speed`, closer = faster, seeded
  jitter, `eb_burst_lift_pct` of it upward, tumbling under gravity), hits each enemy it crosses once
  (`eb_burst_damage` / `eb_burst_kb`), then `eb_burst_after` replant (sticks in where it lands and is a FIELD hop blade
  again for `eb_burst_stay_ms`, so a chain can throw it) or fade. FX Studio 3D: "Blade burst (finisher)" rows on every
  blade effect.

**3D card blades + speed trail (Daniel 2026-11-29; first built as a "slash" by mistake, renamed trail; "update the blade laser to act on a 3D plane instead of its current 2D
plane ... blade slashes, the speed the weapon is moving creates thicker slashing fx ... configure how far the slash fx
are from the weapon").** His picks: the FX Studio blade sprites with a Laser trail (were a flat card), a swept ribbon,
all three distances (side, gap behind, point along the blade), a min / max speed range. Solo + Battle, game + FX Studio 3D.

- Which: a blade sprite (`params.shape` blade, not a 3D swarm) with `params.laser_trail` > 0, or `fx3d.render` 3d
  (`FX3D.blade3`); `render` card keeps the old card. It is no longer painted on a card: `eblade3d.js CardBlade` = a real
  3D blade (`bs_shape`, the swarm's shapes; length = the 2D blade's radius x stretch; `blade_thick_pct`; cel look +
  ink from the effect's toon settings) placed every tick by `fx3d.js Runner.blade3Step` from FX Studio's 2D tip and
  angle (`FXK.hopSpot`; lodged = its lodge angle). FX Studio's own motion / hop / plant / lodge rules still drive it.
- 3D route: `bs_bow_m` = its flight bows out of the aim plane (`inst._z3`): none where it started moving and at the
  lane's target, most halfway (sin), a seeded side and 35-100 % of it per blade; the blade tilts with the bow. A lodged
  / planted blade keeps its bow. `w3`, `hits3d` (the off-plane distance minus the bow), `worldFx` and `hopBeacons` all
  read it, so it hits, scars the ground and is landed on where it is drawn. Hits = the 3D path (`hits3d`).
- Slash ribbon (`bs_slash`): each tick it moves, a sample at `bs_along_pct` of the blade (0 hilt .. 100 tip) with its
  width from that point's speed (`bs_w_min_m` at <= `bs_spd_min` m/s .. `bs_w_max_m` at >= `bs_spd_max`, smooth), so a
  burst of speed leaves a thicker stretch; breadth square to the flight in the aim plane, turned `bs_sheet_deg` +
  seeded +- `bs_sheet_jit_deg` about it. Drawn `bs_side_m` out along the breadth, starting `bs_gap_m` of path behind the
  blade, `bs_trail` samples (0 = the Laser trail's count, else 14), tapering at both ends; flat cel bands (core
  `bs_core_pct` in Core colour / colour / edge shade), stepped fade to the tail, `bs_alpha_pct`, `bs_glow` = additive.
  Stopped = it runs out a sample a tick; the instance gone = the blade goes and the slash runs out (`blade3Orphans`).
- Not carried over from the card: the 2D portal / flash spawn and the lens flare (spawn_ms still grows the 3D blade in).
- FX Studio 3D: section **3D blade + trail** in the 3D look panel (blade effects with a Laser trail or Render 3D).
- Presets (eblade3d.js `BLADE3_PRESETS`, FX Studio 3D family **Blade throws & trails**): Slash Throw (one katana),
  Blade Fan (five lances a beat apart, big seeded bows), Thunder Volley (six fast feather sabres, glowing slashes,
  40 -> 120 m/s width range), Heavy Cleaver (slow piercing greatsword, slash from its middle, side 0.3 m, gap 0.5 m).

**Weapon swing slash (Daniel 2026-11-29: "slashing motion fx, like when a character swings their blade, a visual crescent
or motion evidencing the swinging of a weapon which games typically use to damage targets with").** Per action
`action_settings[a].swing3d` (fx3d.js `SWING_DEFAULTS` / `swingCfg` / `Runner.swingStep` / `swingHits`; drawn by
eblade3d.js `SwingStroke`), Solo + Battle, game + FX Studio 3D preview. FX Studio 3D section **Weapon swing slash**.

- **Carves the ground** (Daniel 2026-12-07: "when a character's sword slashes through the ground, it will leave the actual
  slash through the ground as a carving"): every stroke, the original and each copy (so one line per active slash), whose
  cutting edge comes within `carve_reach_m` (0.3) of the ground carves the path under it as it passes: `cleave3d.js Gash`, a
  razor-thin cut with needle-tapered ends, its edges white-hot -> the slash colour -> ember -> cold over `carve_hot_s`
  (1.2), faint scorch, a thin line of dust and sparks; it stays `carve_fade_s` (6), then fades. Width by the slash's width
  at that moment x `carve_w_pct`. `carve_world` (game): also cut into the planet for real (`planet.js planetCleave` 'dig',
  kind `gash` -> `world3d.js cleaveOp`, thin + deep; World Studio 3D section Cleaves). Copies: `carve` same / on / off.
  `fx3d.js Runner.swingCarve` / `swingCarveDig` / `swingCarveEnd`. On by default for every swing slash.

- Weapon: the HELD 3D weapon of `hand` R / L / both: the Rig Forge 3D / modelled weapon on `Weapon_<side>` (weapons3d.js
  group, its length measured once from its meshes, `userData.pbwTop`), else the body's own `Weapon_<side>` ->
  `WeaponTip_<side>` line. A weapon hidden while its FX copy is out leaves nothing.
- While the action plays frames `start_frame`..`end_frame` (-1 = to the end), every tick: the tip's speed RELATIVE to the
  body (m/s; a dash or knockback alone never counts) at or above `min_speed` lays samples (sub-steps of <= 5 deg between
  ticks, so a fast arc stays round); below it, or a blink (the hand moves > 1.2 m in a tick), or the fighter gone, the
  stroke ends. Each sample = the edge band: outer edge at `along_pct` of the blade (100 = tip) + `out_m` further out
  along it + `side_m` off the swing plane; width inward from the outer edge by the swing speed then: `w_min_m` at <=
  `spd_min` .. `w_max_m` at >= `spd_max` (smooth), so a faster swing = a thicker crescent.
- Drawn from `lag_ms` behind the blade for `trail_ms`, tapering to the tail; flat cel bands: white-hot cutting edge
  (`core_pct`), the colour (`color`, empty = the character's accent; hand both: `color` = the right weapon's, `color_l` = the left
  weapon's own, empty = same as the right, Daniel 2026-11-29), darker inner band (`shade_pct`), `alpha_pct`,
  `glow` = additive; stepped fade.
- `hits`: enemies the band sweeps through (its swept quads, the enemy body radius) take `damage` / `knockback`
  (`kb_dir` swing = along the swing, line, facing, auto), once per enemy per run of the action; a defended hit (dodge,
  parry, blink) can still land later in the swing. Through the same `onHit` as every FX (fxlive.js `fxHit`, melee).
  Re-tick (Daniel 2026-11-29): `rehit_ms` > 0 = the same enemy can be hit again once that long has passed since the
  band's last hit on it (while it keeps sweeping through it); `rehit_stroke` = each new stroke (crescent; with hand
  both, each hand's own) can hit every enemy once more. `Runner.swHit` = Map enemy -> {t last hit ms, k stroke id}.
  Both off (defaults 0 / false) = once per run, as before.
- Slash style (Daniel 2026-12-05: "unique kinds of slash effects ... not elements, motion fx", like Kingdom Hearts /
  Zenless Zone Zero / Wuthering Waves swings; impact FX are a separate thing): `swing3d.style` (v3/js/slashfx3d.js
  `G.SLASHFX3D`: `STYLES`, `NAMES`, `EXTRA` ms a style hangs on after the last sample, `SlashMesh` builder, `build`), FX
  Studio 3D row "Slash style" under Look. Same samples, colours, alpha, glow, copies and hitbox; only how the trail is
  shaped and moves changes. `band` = the plain crescent (default, unchanged). `layered` three sheets peel apart (wide
  soft under-sheet hangs longest + frays, colour band, razor core dies first) + streak sparks thrown off the edge that
  shrink to dots; `strands` 5 thin lines across the blade, each with its own lag / length (outer longest); `smear` an
  anime smear frame, needle-thin at both ends and fattest mid-arc, 4 cel bands + 2 ink speed slits; `ring` a stroke
  turning >= 240 deg closes into a full ring that spins on and flies outward (shorter ones are thrown outward from the
  pivot); `fan` the whole swept area (hilt-side to the edge) flashes as a sheet with radial streaks and a rim; `angular`
  straight sharp blade-shaped chords with gaps, re-cut every 2 frames while live; `streak` a thin arc, then needle
  streaks shoot on past the end (and a short one back past the start), hang and collapse toward their far tips;
  `wake` 11 manga motion lines at different radii / lengths that spread apart as they fade; `curl` the tail rolls into a
  tightening spiral; `stepped` redrawn as a fresh held drawing every 50 ms ("on threes") with the last one as a ghost.
  Widths are smoothed along the stroke (no stair steps). Billboard lines (sparks, streaks, motion lines) face the camera.
  Thickness + line weight (Daniel 2026-12-05 "let slash fx have thickness too", his pick: both): `depth_m` = 3D depth off
  the swing plane (0 = flat sheet; > 0 = every part is a slab: front + back faces, edge walls a cel band darker, end caps;
  `SlashMesh.slab`; the plain band then draws through the builder too, `B.band`), `line_pct` = weight of the thin parts
  (strands, motion lines, streaks, sparks, rims, ink outlines; `SlashMesh.lw`). Copies have their own slash FX
  (Daniel 2026-12-05): copy `style` ('same' = the original's, or any style), `depth_m` / `line_pct` (-1 = the original's).
  FX Studio 3D rows "Thickness (m)", "Line weight (%)"; on each copy card "Slash style", "Thickness (m)", "Line weight (%)".
- Style traits (Daniel 2026-12-06: "configure the unique traits of each of them. ie. overshoot, whether the overshoot fx
  lines go both ways or either way, how long the overshoot is etc"): `swing3d.traits = {style: {trait: value}}`, one set
  per style (switching style keeps each style's own). slashfx3d.js `TRAITS` (rows), `traits(style, raw)` (defaults +
  clamps; a missing trait = the style's designed value, so files without `traits` look exactly as before), `extraMs`
  (how long a stroke hangs on, from its timing traits; replaces the fixed `EXTRA` in fx3d.js), `WHEN` / `RELAY` (rows
  shown only when they apply). Builders read `S.T`. fx3d.js `swingCfg` keeps `traits` (`swingTraits`, only the styles
  set); phases / copies carry them (a copy drawing its own style reads the original's traits for that style); the plain
  band goes through the builder once it has traits. FX Studio 3D: "<Style> traits" rows under "Slash style" for every
  style in use (the original's + any copy's own style). Traits per style:
  band: tail taper, stepped / smooth fade, inner shade start, ink outline. layered: under-sheet length / width / opacity,
  core length, frayed tail + where it starts, tip spark chance / speed / life / length / drop. strands: count, innermost
  radius, bunching, outer / inner length, stagger, width. smear: fatness, needle ends, speed slits + width, ink outline.
  ring: closes (auto / always / never) + the turn that closes it, fly-out time, growth, open-arc throw, spin, thinning,
  arc length. fan: sheet start, flash time, sheet opacity, rim width, radial streak chance + reach. angular: shard
  length, most shards, gap, jitter, width + variety, re-cut time. **streak (overshoot)**: goes both ways / forward only /
  back only, overshoot length (0 = auto 1.2 x the arc, 1.8-5 m), back length % + delay, lines per end + fan spread + fan
  in / across the swing plane + length variety, follows the arc's curve %, shoot-out / hang / collapse times, collapses
  toward its far tip / back into the swing / fades in place, streak width, arc width. wake: line count, inner / outer
  radius, spread, drift, shortest / longest length, stagger, width. curl: turns, tightening, curl start, tail shrink,
  with / against the swing, width, trail length, fade time. stepped: hold per drawing, ghost on / opacity, width and
  position variety, ink outline.
- Anime slash styles (Mr D 2026-12-30, from four action-game recordings; `js/slashfx_anime.js`, registered through
  `SLASHFX3D.add`): `prism` (white-gold edge, teal glass, gold second crescent, shards), `azure` (blue plume with a
  gold-rimmed frond fan), `sakura` (white ice crescent, crystals, petals, crimson ribbon), `neon` (laser rails, dot sheet,
  glitch blocks, crossing beams); new designs `eclipse` (black void in a burning corona), `starfall` (linked stars that
  flare in turn), `helix` (teal + gold ribbons winding a glass cut). Traits on each: `pal` (`style` = the style's own
  colours, the default, the Colour field is not used; `mine` = tinted to it), `size_pct` (135), `glow_pct`,
  `debris_pct`, `debris_life_pct`. Flat (no `depth_m`, no ink); one mesh with premultiplied blending. Hitbox unchanged.
- **Slash FX in the effects library** (Mr D 2026-12-31): every swing slash style is also a free-standing effect, no weapon needed. FX Studio 3D → **+ Add from preset → Slash FX (sword swings)**: one per style plus Prism flurry, Sakura flurry, Eclipse wave and Neon wave. Adding one times it to the action's swing frames. Its settings are under **Slash FX (sword swing)** (style, cut direction, reach, width, arc, swing time, number of cuts, forward flight, colour and the style's traits); any effect can be switched to a slash there. Code: `v3/js/slashprop3d.js`.
  **Painted:** with a drawn path on a slash effect (Draw path), the line *is* the slash: its outer edge follows what you
  painted on the path's clock (start to end, snap, wait, copies, checkpoints); cut direction, reach, arc and forward
  flight are then not used; width, style and colour still are. "Turn the blade" rolls it round the line.
- Burst on hit (Daniel 2026-12-04, Ronin's ice theme): `burst` none / frost, `burst_color` ('' = the stroke's colour),
  `burst_size_pct`. Every hit the band LANDS (not a defended one; copies too) bursts there (fx3d.js `Runner.swingBurst` /
  `FrostBurst`, ticked in `swingStep`, ~0.75 s): a white flash, 9-14 faceted ice shards with ink backs flung along the
  swing and up (gravity, spin, seeded), a crown of ice spikes snapping out of the ground under the enemy then shattering,
  a frost ring + disc on the ground (enemy more than 2.2 m above its ground = no spikes, the ring stands round the contact
  facing the swing), drifting frost motes. Visual only. Enemies carry `ground` (fxlive.js) for the ground height. FX
  Studio 3D rows under Damage: "Burst on hit", "Burst colour", "Burst size (%)".
- Copies (Daniel 2026-12-02: "multiple of the same slash fx at the same time, scaled up or down on all axes and
  measurements, repositioned to play out at set locations while still matching the original's movement"): `swing3d.copies`
  (fx3d.js `SWING_COPY_DEFAULTS` / `swingCopyCfg` / `swingCopySample`), FX Studio 3D cards under **Copies** (on / off, up /
  down, duplicate, delete, **+ Add copy**). Each copy replays every sample of the original stroke (its own stroke + mesh),
  so it follows the same arc, speed-width and timing. `from` fighter = offset right / up / forward of the fighter (`x_m` /
  `y_m` / `z_m`, turns with it); target = the swing replayed with the fighter's body centre on the target, + the offsets;
  slash = offset out along the blade / off the swing plane / ahead along the swing. Scaled about the weapon's grip:
  `size_pct` x `sx_pct` / `sy_pct` / `sz_pct` (fighter right / up / forward; negative mirrors), `width_pct` (band width),
  `length_pct` (how long it hangs = arc length); turned about the grip by `yaw_deg` / `pitch_deg` / `roll_deg`. `delay_ms`
  = plays that long after the original. Look: `color` ('' = the original's), `alpha_pct` (-1 = the original's), `glow`
  same / on / off. `hits` same (the original's hits + damage) / own (`damage` / `knockback`) / off; each copy is its own
  hitbox (`Runner.swHit` is now hitbox -> enemy -> {t, k}, original `o`, copy i `c<i>`; the original's re-hit rules).
  `swing3d.hide_orig` = only the copies show (the hidden original neither draws nor hits). A copy added mid-stroke joins
  at once.
- Copy frames (Daniel 2026-12-06: "copies to have their own start-end frames", fully independent): copy `own_frames`
  (off = the original's frames, as before) + `start_frame` / `end_frame` (-1 = to the end). On = the copy reads the held
  blade itself on its own frames, also where the original is off (outside its frames / phases) or hidden; the blade is
  read with the live phase's settings, else the action's (speed threshold, width, reach). The original and every copy
  keep their own stroke per hand (`swS[side].cur` / `.cp[i]`). FX Studio 3D copy card: "Own frames", "From frame",
  "To frame".

**Hit assist (Mr D 2026-12-30: "make it much easier for me to hit the enemy").** `js/hitassist.js` (settings shared by the game and FX Studio 3D, section
"Hit assist") + `fx3d.js` `swingHits` / `swingNet`. `fxkit.hit_assist` = the whole character (missing = Normal), `action_settings[a].hit_assist` = one
action's own. `{level: off | light | normal | strong | custom, who: you | all, free, + numbers for custom}`:

- `grow_m`: the slash hits the enemy's whole body, feet to head, this far outside where it is drawn (off = a ball round its middle, as before).
- `arc_deg` / `reach_m`: whiff rescue. An enemy in that arc in front, within the slash's reach + `reach_m` and level with the cut, that the blade missed is
  hit when the blade has come in and passed its closest point. Wind-ups never rescue; an enemy that dashes, blinks or jumps clear is not caught.
- `step_m` / `turn_deg` (game only): the attack slides in / turns to the target. Only on your T lock unless `free` is on (his 2026-12-27 rule: no aiming
  without a lock). Skipped when the action's own movement homes in or backs away.
- Only the first hit on an enemy per run (per phase) is assisted: re-hits and copies must touch by themselves. `who: you` = your fighter in Hands-on;
  the AI gets nothing. Stage button **Hit area** draws the arc. Only the weapon swing slash is assisted, not other effects.
- Measured headless, 608 swings (Blademaster, hooded_blades, ronin_copy, Sasuke; 1-3.2 m, 0 / 25 / 50 deg off, still and strafing at 3 m/s): no lock
  61 % -> 90 %, locked 73 % -> 100 %. Off = the old damage tables exactly.

**FX Studio 3D preset picker (Daniel 2026-11-29: "remove all the old fx from the selectable fx ... only ensure 3d fx are
in there, and allow categories to be collapsable").** "+ Add from preset…" is now a pop-out panel: only presets whose
EVERY effect draws as a full 3D shape (no card, no punch / kick ink or gritty card parts; his pick: part-3D ones hidden
too) by family, each family a collapsible group (closed at first, the open ones remembered in this browser,
`fxstudio3d.presetOpen`), with a search box (opens every matching family). The 2D presets stay in
`tools/fx/studio/presets.js` untouched as reference; they are just not offered here. "+ Blank…" is unchanged.

**Transformation FX: Golden ascension (Daniel 2026-11-26, "the super saiyan transformation 3D FX").** Technique style
`tfx_golden_ascension` in `hyperfx.js` (`HYPERFX.TRANSFORM`, drawn by `fx3d.js drawHyper` as 3D cel shapes). Presets
**Golden ascension · Stage 1 / 2 / 3** in FX Studio 3D (group **Transformation FX**, also at the top as **3D · Transformation
FX**). His picks: FX + a lasting aura (visual only, no stat change); phases charge / burst / flame aura; the burst pushes
with no damage; three stages.

- **Charge / scream** (`charge`, `swing_ticks` = its length, 70 = 1.1 s): energy streaks pulled in from all round, a core
  glowing up to white, rumble rings on the floor, cracks growing from the feet, pebbles lifting, arcs (more each stage;
  stage 2 / 3 bolts ground into the floor), the camera rumbling (`shake_px`).
- **Burst** (`burst`, 30 ticks): white flash, a light pillar shooting up (`length`), a see-through dome + shock rings,
  streaks, radiating bolts (stage 2 / 3), rocks flung and dust rolling out, the camera kick. Enemies within `radius` are
  pushed away ONCE with no damage, no hit flash: `battle.damage` 0 + `knockback` (40, stage 3 55) -> `fxlive.js fxShove`
  (velocity away + a 280 ms stagger). With damage > 0 it is an ordinary hit. FX Studio 3D's dummy shows PUSH.
- **Flame aura** (`aura`, `aura_s` = seconds it stays after the burst, 20). Rebuilt 2026-11-26 (Daniel: the first one, solid
  cones, looked "like a bunch of bananas"): ONE flame sheath (`fx3d.js` `makeAura` / `aura3`, hyperfx shape `aura`) = a
  teardrop shell hugging the body, its top torn into rising flame tongues by noise moving over time (vertex shader), gaps cut
  between tongues with a crisp cel edge, colour banded deep -> main -> hot from the middle to a bright rim, see-through over
  the body, tips burning hot, an optional tighter inner hot layer, additive glow by default; + rising sparks, the air
  swirling round the feet, arcs. It stands on the fighter's LIVE body centre whatever it does next and trails behind it when
  it moves; fades out over ~0.6 s; its lane is never the one dropped when a fighter has more than 8 FX lanes; K.O. / tag-out
  clears it. No seam (noise sampled on cos / sin of the angle); follows the planet's bend like the other 3D FX.
- **Transformation panel** (FX Studio 3D, section "Transformation", shown for this style; built from `HYPERFX.UI[style]`, so
  other FX can get their own panel the same way): Phases (stage, charge on / length, burst, aura on / seconds), Aura shape
  (size, width, height, width at the feet, top closes, trails when moving, breathing), Flames (tongues round it, tongue length,
  rise speed, chaos, gaps, hard edges), Colour & glow (main / hot / deep colours, opacity, rim glow, see-through middle, cel
  bands, additive, inner layer, rising sparks), Lightning (amount, colour, thickness), Charge & burst (energy pulled in, core
  glow, push reach, pillar height / width, dome + rings, streaks, camera shake), Ground (on / off, cracks, rocks, dust,
  overall amount). All are `params` keys (`DEFAULTS.tfx_golden_ascension`; a missing key = its default). **Preview plays: the
  aura only** skips the charge and burst in the preview so the aura burns the whole action while you tune it (not saved).
- **Flame layers** (Daniel 2026-11-26 sketch, panel group "Flame layers", ON by default): `layer_count` invisible rings
  spread between `layer_from_pct` and `layer_to_pct` of the aura's height, each sitting on the sheath's outline at its
  height (`layer_spread_pct`), each a band of the same shader flame (`fx3d.js` uniform `uRing`) whose top edge is torn
  into rising spiky flames (`layer_tongues` round it, `layer_tongue_pct` length, `layer_spike_pct` 0 rounded .. 100 sharp
  spikes), flaring outward as they rise (`layer_flare_pct`, lower rings more), each layer flickering on its own clock
  (`layer_speed_pct`, `layer_chaos_pct`); `layer_height_pct` = band depth (more = layers overlap), `layer_color`,
  `layer_opacity_pct` (per layer, they add up). The ring line itself is faded out: only the flames show.
- **Outer flames** (now OFF by default: Daniel didn't want random strands; the setting stays) (Daniel 2026-11-26 sketch: flames spreading out of the aura's sides; panel group "Outer flames"):
  strands born on the sheath's side at a new random spot each cycle, shooting out sideways, curling up, burning off from
  the root (`hyperfx.js outerFlames`): a gold glow tube + a white-hot core, thin at the root, pointed at the tip, trailing
  with the lean. Settings `outer_flames`, `outer_count`, `outer_shape` curved / jagged / mixed, `outer_spread_pct`,
  `outer_length_pct`, `outer_curl_pct` (0 = straight out, 100 = flare out then sweep up, 200 = shoot up), `outer_from_pct` /
  `outer_to_pct` (heights on the aura they are born between), `outer_width_pct`, `outer_jag_pct`, `outer_speed_pct`,
  `outer_color` hot / main / deep / white, `outer_opacity_pct`.
- **Round bottom in the air** (Daniel 2026-11-28 sketch, group "Aura shape"): off the ground the sheath's bottom closes
  into a round, sphere-like bowl hanging under the feet (eased in with the height over the floor, opens again on landing;
  the flame layers / outer flames hug it, the low layers stop flaring out). `air_close`, `air_round_pct` (bowl depth).
  Shader uniforms `uClose` / `uBowl` (`fx3d.js` AURA_VS `prof`), JS twin `hyperfx.js sheathW`.
- **Flame trail** (Daniel 2026-11-28, 3 rounds; Solo + Battle, ground moves too): the aura's OWN surface stretches back
  along the path the body took into one tapering tail, like a liquid flame (round 3: "it needs to blend as if it's one
  whole"; the separate trail tube of rounds 1-2 is gone). `fx3d.js` keeps the body centre's path (one point per tick in
  `inst._tv.hist`, a teleport starts it over); `hyperfx.js auraTrail` takes the last `trail_ms` of it (so faster = longer),
  resampled to 24 even points plus a flag-like wave (`trail_wave_pct`, `trail_wave_len_pct`), and hands it as `look.trail`
  to the sheath, inner layer and every flame layer. `AURA_VS` comet stretch: each shell point facing back along the path
  is pulled down it by sT (front / sides stay, the very back = the tail tip), its width scaled by (1 - sT)^taper
  (`trail_taper_pct`) and thinned toward `thin` (a long trail is thinner: `trail_thin_pct`, `trail_width_pct`); the
  fragment shader burns the tail's end off and damps the overlap so it doesn't add up to flat white. `trail` = on / off.
- **Raise** (`aura_raise_pct`, default 50, Daniel 2026-11-28 "move the centre of it up a bit"): moves the trail's centre
  line up by pct x 8 px x size so the stretched flame is centred on the body; off the ground the sheath and its layers
  rise with it (eased in with the round bottom), on the floor the aura still stands on the feet. Negative = down.
- **Stages** (`stage`): 1 = gold flame aura; 2 = tighter, brighter, faster flicker + blue-white arcs crackling over the
  body the whole time; 3 = biggest (x1.4, taller crown, many more flames), heavy lightning, the ground breaking up and
  floating round the feet the whole time. A stage multiplies the panel's settings (size, height, flame length, speed, chaos).
- The cracks and burst debris stay where it went off (on the ground) even if the fighter moves on; they fade ~2.5 s after.
- Colour: gold by default; Colour = palette tints it with the fighter's palette.
- Put it on the action that transforms, with the action about as long as the charge + burst. Note: V3 still skips a real
  kit's `transform` action (`realkits.js SKIP_ACTIONS`, transformations not ported), so use an action the fighter plays.

**Parts & style extras (Daniel 2026-11-26: "deeper configurative options" for every 3D FX).** FX Studio 3D section
**Parts & style extras** (shown for any effect drawn as a 3D shape). Every 3D piece an effect draws belongs to a part
(`fx3d.js` tags each group with `this.pt(id)`); the panel lists the picked effect's parts (`FX3D.partsOf`), one fold each:

| Family | Parts |
|---|---|
| beam / laser trail / orb-bolt / glow / particles / impact rings | tube, bulb, flare / trail, head / head, streak / orb / chunks / shell, ring, spikes |
| punches + kicks | wind-up, air strokes, smear, after-glows, fist / foot, impact flash, pressure, halo, rays, spike star, shock rings, sparks, impact frame, ground rings, dust, ground sparks, vortex, crater, rocks |
| serious punch | wind-up, clouds, shock cone, vapour rings, speed lines, shock front, sky split, fist, fist flash |
| slashes / straight slash / crescent wave / six crescents / thrust / arc | bloom glow, aura band, blade, hot edge, dark core, air lines, path glow, pressure, glint, sparks, cross X, flame tongues, afterimages, embers, launch bursts, X glints, shards, drag streaks / contact / chips, moonfall mark / speed lines / slam / rings, charge, pierced line, hit marks (each style shows only its own) |
| guns + ki | smoke, casings, muzzle flash, prongs, muzzle cone / rings, round trail, round head, round rings, drill grooves, lightning, rocket body, exhaust, gatling barrels, heat, charge orb / streaks / rings, aim laser, reticle, rail beam, helix, impact flash, impact glow / fireball, spike star, impact rings, sparks, shards, hand glows (per gun style) |
| punching / impact / transformation FX | glows & orbs, streaks / bolts / flames, rings, debris & shards (the aura sheath keeps its own Transformation panel) |

Per part, `fx3d.parts[id]` (missing key = default, missing part = untouched, so old files play the same): **Shown**,
**Amount** (below 100 % pieces dropped, above extra copies scattered round each piece; blade bands never copy), **Size**,
**Length** (tubes / chips along themselves), **Spread** (from the FX's centre), **Drift out** / **Rise** (m/s from when the
piece first shows), **Colour** own / custom / white + mix, **Opacity**, **Glow** (past 100 % toward white), **Additive**,
**Hot core** (-1 = the cel look), **Ink** as drawn / on / off, **Chaos** (each piece wanders on its own uneven clock),
**Flicker**. The cel look section stays the base for the whole effect. Colour / glow / cel / flicker apply when a piece is
painted, position / size / length / spread / drift / chaos / copies in `Runner.partPass` after the frame. **Solo** (preview
only) shows just that part; **Reset** drops it. **Style extras** (`fx3d.extra`, `FX3D.extrasOf`): counts the drawings build
from: strokes, impact rays, star spikes, crater cracks (punch / kick); clouds, speed lines (serious punch); air lines
(slash / straight slash); flame tongues, afterimages (crescents); muzzle prongs, rocket fins, drill grooves, bolt arcs,
star spikes, rail rings, gatling barrels (guns).

**Action order (Daniel 2026-11-28).** Drag a row in the Actions list (here or in Rig Forge 3D) to move it. The order is
saved in the fxkit as `action_order` (Rig Forge 3D also keeps it in its .glb, `pb_rig3d.order`, and writes it to the fxkit
when the characters folder is connected; on open the fxkit's order wins). The game follows it (`realkits.js`): the normal
combo plays the `attack_normal*` actions in list order (else by their `_N` number), and when several triggered actions are
ready on the same tick the one higher in the list fires first. No `action_order` = the old order. Shared helper
`mergeOrder(base, sub)` in both tools: names not in the other tool's list keep their place.

**Hold attacks (Daniel 2026-11-28).** `js/hold.js`. Holding an attack key plays that key's hold action: **left click** =
`attack_hold`, **Ctrl + left click** = `attack_special_hold`, **L** = `attack_special_2_hold`, **wheel click** = `ultimate_hold` (actions in the
character's fxkit, made like any other in Rig Forge 3D: the four plain ones are in its Spec list).
- The press still fires the tap action straight away. If the key is still down after **Hold time** (game Settings,
  group "Hold attacks", `settings.holdMs`, default 250 ms) the hold action cuts in and replaces it (FX the tap already
  fired keep going). It waits while the fighter is stunned / snapping / blinking, and only cuts into a tap attack
  (normal / special / ultimate). No hold action for that key = the tap stands. Its own cooldown applies.
- Versions (`COND3D.holdNames`, js/conds3d.js): position `_up` (R held) / `_down` (F held) / `_air` (in the air) and
  direction `_fwd` / `_bwd` / `_left` / `_right` (WASD against the facing: within 45 deg forward, past 135 deg back, the
  run clips' sectors), position first, e.g. `attack_hold_air_bwd`. Picked most specific first: pos_dir > pos > dir >
  plain; `_up` / `_down` win over `_air`. Transformations' **Usable in** applies. Clips fall back the same way, then to
  the tap clip (`COND3D.holdClips`, glbody.js / FX Studio 3D).
- **Hold behaviour** (FX Studio 3D, section shown for hold actions; `action_settings[a].hold3d`, `COND3D.holdCfg`):
  - **Once**: plays its full length once.
  - **Charged**: plays up to **Charge frame** and waits there while held, up to **Max charge** ms (then fires by itself;
    0 = no limit); every hit of the action does x (1 + **Full-charge bonus** % x charge / max). Let go = it finishes.
  - **Continuous**: loops **Loop frames** (from - to) while held, its FX firing again each pass; let go = it jumps to
    the end of the loop and plays the frames after it. FX Studio 3D movement (move3d) holds at the loop's end.
  - **Repeated**: restarts each time it ends while held; the version is picked again each time (steer it with WASD).
- While waiting / looping the action's clock stands still / jumps back: the body clip follows it (glbody.js), FX
  Studio 3D's FX lane is frozen (`opts.hold`: nothing new fires, live FX carry on) or rewound (fx3d.js Runner.tick,
  `action.freeze` / `action.seek`). An FX instance whose life ends during a long charge ends (set life 0 / always on for
  a charge aura that must last).
- Who: your fighter (Commander / Hands-on). The AI starts a hold action only through its own Conditions, and plays it
  once. FX Studio 3D's preview plays it once.

**Air + dash attacks (Daniel 2026-11-29).** `js/airdash.js`, names in `COND3D.varInfo` / `varOrder` / `varClips`
(js/conds3d.js). Actions named after a key's slot are picked automatically instead of that key's plain action:
- `attack_air_<slot>` while airborne (higher than 8 px, as the hold `_air`), `attack_dash_<slot>` during a Space dash (a
  snap started outside an action, the AI's own dashes too) or up to 150 ms (`DASH_GRACE_MS`) after it, and
  `attack_air_dash_<slot>` when both hold. slot = `normal` (J; a chain of its own: `attack_air_normal`,
  `attack_air_normal_2` ..., in action_order, then by number), `special` (K), `special_2` (L), `ultimate` (I). The mode
  alone (`attack_air`, `attack_dash`, `attack_air_dash`) = any key in that state.
- Order (most specific first): air_dash slot > `attack_air_dash` > air slot > `attack_air` > dash slot > `attack_dash` >
  the plain action. Nothing for the state = the plain action, as before. Transformations' **Usable in** applies.
- An attack key pressed mid-dash cuts the dash into the dash attack at once (only when there is a variant to play).
- An air attack HANGS the fighter: no gravity while it plays (gravity.js -> `airHang`), then it falls as usual; a hit
  ends it as any action. An air attack has no lunge; its own FX Studio 3D movement (move3d) goes where it is set to.
- Who: your keys AND the AI (its normal chain, its condition-triggered specials / ultimate swap to the variant when
  airborne / dashing).
- **Air attacks are independent attacks** (Daniel 2026-11-29; `attack_air_*` and `attack_air_dash_*`, not the dash
  ones): no built-in lunge / homing toward the target (only their own FX Studio 3D Movement moves them); their own
  **Conditions** (FX Studio 3D shows the panel): the AI starts one on its own while airborne (air_dash: airborne and
  dashing), and one with Conditions is no longer swapped in for the AI's chain / plain triggers (your key still plays
  it); their own **cooldown** (`cooldown_ms`, 0 = none) instead of the key's, shared by the trigger and the key. While
  every air attack for the state is cooling, the key is denied / the AI waits: no ground action is played in the air.
- Dash attacks: their own conditions are ignored (they ride on their key / the plain action's conditions), so FX
  Studio 3D shows no Conditions panel for them. Cooldown = the key's (shared with the plain one); a melee dash
  `attack_dash_normal` lunges at the target as before.
- Clips: own, then the same fallback order, then the plain key's clip (glbody.js `glbClip`, FX Studio 3D `clipName`).
  Rig Forge 3D's Spec list has the four air + four dash ones and `attack_air_dash`; chain steps and
  `attack_air_dash_<slot>` are added by hand (+ Action).

**Dash (Space, Daniel 2026-11-29).** Space dashes exactly **Dash distance** (game Settings, group "Dash (Space)",
`settings.dashPx`, default 300 px = about 6 m) the way WASD points (camera-relative, lock-on axes when locked), or the way
the fighter faces with no direction. Always a real dash (no random blink), no skid on arrival (`snap.fixed`). Flyers
holding R / F dash straight up / down the same length (with WASD: diagonally). It no longer catches a juggled target in
front of it or lunges through / behind the target. The i-frames and the perfect snap are unchanged; the AI's own snaps /
blinks are unchanged.

**Trigger distance (Daniel 2026-11-26).** Actions panel row **Trigger distance**: on / closest / farthest (m, 0 = no
limit), saved as `action_settings[a].trigger_dist {enabled, min_m, max_m}`. The AI and FX Studio condition triggers start
the action only while the target's body centre is in that range (3D, height included; `realkits.js trigDist` ->
`def.tdist`, `combat.js inTrigDist`); for a normal attack it replaces the AI's reach check, and the AI's parry counter
respects it too. Your own key presses ignore it and have no range limit at all (Daniel 2026-11-28): J starts the
chain wherever the target is (the old 1.9x reach check is gone for keys; the AI keeps it when no trigger distance is
set). Lock-on's snap-in (Homing range) is separate; 0 turns it off. The stage shows the range as two yellow rings round the
fighter and the panel says whether the dummy is in range.

**Uninterruptible time (Daniel 2026-11-29).** Actions panel row **Uninterruptible (ms)**, saved as
`action_settings[a].uninterruptible_ms` (0 = off; longer than the action = the whole action). For that long from its
start the action can't be cut by the fighter's OWN other actions: AI / condition triggers (defend included), specials /
ultimate keys, hold actions, transforms, jump, dash, the next chain hit, lock-on snap-in, the auto dodge
(`realkits.js` -> `def.lockMs`, `combat.js actLocked` / `actLockLeft`). Getting hit / stunned / K.O. still cut it (that is
armour, separate). Player and AI alike. A key pressed meanwhile is buffered until the time is up (+400 ms) and plays then
(`input.js fail`, `main.js` retry; if the action still refuses it then, the usual 400 ms buffer). Blade hop loops restart
the clock each loop. Game only (the Studio preview plays one action).

**Trigger conditions (Daniel 2026-11-27).** Every action V3 can start on its own gets a **Conditions** panel under the
Actions panel (hidden for idle / run / attack_normal / switch_in / switch_out / transform and the RIG_SPEC locomotion,
dodge and hit-reaction clips: `COND3D.triggerable`). **Start when** any / all conditions hold, **+ Add condition…**
(grouped list, hover for help), per condition a type, **not** and ×, Remove all. Data = FX Studio's own
`action_settings[a] {logic, conditions [{type, not, ...}]}` (the file still opens in FX Studio). FX Studio's px / px-per-s
fields are edited in metres / m/s (stored as 2D px, 28 px = 1.8 m; hover a field for the stored value). No conditions =
the AI never starts the action, only your key does; a chain hit attack_normal_2+ with conditions leaves the J chain.
- Catalogue: `js/conds3d.js` (`COND3D`: types, groups, defaults, help, `triggerable`), shared by the game and the studio.
- Game: `realkits.js realCond` reads **every** type against the V3 sim (all of FX Studio's `CONDITION_TYPES` + the 3D
  group); `combat.js realTriggers` marks `hp_below` on fire (once per crossing per action unless Repeat), resets
  `attacks_made` per action (`f.nStarts`). Hooks: `f.spd` (own speed, fighter.js), `f.hitTags` (damage(), FX tag / primitive
  via `HIT_TAG` from fxlive.js, else "bullet" / "melee"), `f.deflT` (perfect / old-style shot parry), `f.hist` /
  `f.endAt` (endAct), `fxWorld(f)` (fxlive.js: each fighter's live FX in world metres, once per tick, also feeds planetFx).
- How the FX Studio types read in V3: target above / below = height gap; target facing = within 90°; fx_near / hop blades
  / ally threat = 3D distance to the FX's body (beams: their whole line); projectile_count = enemy shots + travelling
  damaging FX; **hit_by_fx / bullet_deflected hold 0.5 s and are used up by the first action they start** (the fighter is
  still reeling / parrying on the tick it happens); has_token = always true and partner_intent / partner_within /
  ally_threatened = team-mates ON THE FIELD only, so they stay false while V3 fields one fighter per side (tough's
  attack_special / ultimate are gated by ally_threatened alone); partner_hp_below / outnumbered count benched partners.
- 3D group (metres, V3 only): own / target height above ground, target rising / falling, height gap band, 3D distance
  band, own speed level (Lv2 sprint / Lv3), can fly, target knocked back (m/s), target juggled (combo hits), target behind
  me (°), target stunned (stag / down / air), locked on (your fighter's lock-on), own parry window (any / perfect /
  normal), counter window after a perfect parry, own / target form is (exactly / at least / below; 0 = base).

**Transformations (Daniel 2026-11-27).** `transform` is a real action now (`js/forms3d.js`). FX Studio 3D, panel
**Transformations**: Form 1..5 over the base, each with name, speed %, damage %, damage taken % and **Lasts** (ms, 0 =
stays), saved as `transform3d.forms` in the fxkit file (packed by `build_kits.py`). Forms step **up one at a time**:
- The change into Form N plays `transform_N` (Form 1 = `transform`; a missing `transform_N` = `transform`), its own clip
  and FX; the form takes over when that action ends (cut short too, unless K.O.'d), with a burst + callout.
- Who: the AI when that action's **Conditions** hold (only once in the form below, its cooldown applies); you with
  **G** (HUD chip "→ next form", ignores conditions, keeps the cooldown). At the top form nothing steps up.
- A form with Lasts > 0 drops back ONE form when it runs out (that lower form's timer then starts).
- In a form: `f.spdMul` / `f.dmgMul` / `f.takenMul` = its %; **Usable in** (Actions panel, `action_settings[a].in_forms`,
  0 = base) keeps an action out of the other forms (J chain hits skip, K / L / I and triggers refuse); the body plays
  `<clip>@<N>` where the character has one (`glbody.js glbFormClip`, RIG_SPEC "Form clips"; Rig Forge 3D Spec row ->
  Form N lists / creates them).
- Replaces the old hard-coded Puck forms (60 % / 30 % HP). No character file has forms yet: add them in the studio.

**Per-transformation movesets (Doodo 2026-12-12, `js/formsets.js`).** Every action can play differently in each form:
its FX (colour, reach, size, any effect setting, added / removed effects) and every Actions-panel / per-action setting
(conditions, cooldown, lunge / attack_px, movement, camera shot, impacts, label ...). FX Studio 3D, panel **Editing
moveset** (under Transformations): **Moveset of** Base / Form 1..N picks which form every action panel below edits.
- Inheritance: an action a form leaves alone plays what it inherits = the nearest form below that has its own version,
  else the base. Change anything about an action while editing a form and that WHOLE action (its settings + all its
  effects) becomes the form's own (marked ◆ in the Actions list); set it back to identical and it inherits again.
  **Reset action to inherited** throws the form's version away. Base edits still reach every form that inherits.
- Shared by every form: timing / clips (`clip@N` still picks the form's clip, also in the studio preview), the forms
  list itself, **Usable in** (`in_forms`), and all character-wide settings (edited in a form, they still go to the file).
- Data: fxkit `form_sets` = `{"<N>": {<action>: {settings: action_settings[a] without in_forms | null, effects: [...]}}}`
  (packed by `build_kits.py`). `FORMSETS.view(F, n)` = the fxkit as Form n plays it; the studio edits that view and
  `FORMSETS.fold` writes it back (undo / save always hold the whole file). Removing a form drops its set.
- Game: `realkits.js` builds one whole kit per form (`k.formKits[n]`) from `FORMSETS.view`; `forms3d.js formApply`
  swaps the fighter onto it (`formKit`, keeping its name / colours / HP, so mirror-match alt colours stay) and reloads
  its FX runner, both ways (stepping up and dropping back).

**Start at = target fix (Daniel 2026-11-26).** FX Studio 3D's "Start at" rides as `3d:<id>`; `anchor2d` checked
`figure` / `target` before stripping the prefix, so `3d:target` found no bone and fell back to the body centre. Fixed, and
an effect started on the target now also lies at the target's own side offset (`lane.tgtLat`, followed while attached)
instead of in the fighter's aim plane.

**Attached FX follow the body part (Daniel 2026-11-26).** The 2D runtime moves an attached / orbit / weapon effect
inside its lane's plane every tick, but its distance OUT of that plane (`inst._lat`) was locked where it spawned, so an
effect attached to a hand / foot / blade / bone stayed put whenever the limb moved sideways or the body turned.
`Runner.boundLat` now reads the anchor's live 3D point each tick (figure = body centre, target = the target, a 2D-only
anchor = the body's sideways move since spawn), cached per lane tick; a `pivot: figure` pivot rides the body too. Game
and FX Studio 3D share it (`fx3d.js`).

Strike keys (FX Studio 3D "3D shape & cel look", section Strike): `strike_limb` auto / haR / haL / ftR / ftL / none (FX
Studio's line only), `strike_glow_pct` (50: spheres for FX Studio's soft glows, % of the glow radius), `strike_spin_deg`
(90), `strike_ground` (true). The usual toon_* keys apply.

## Movement: continuous + sprint (Daniel 2026-11-24)

`js/sprint.js`. Fighters no longer step-and-plant (a 0.1 s step, then a 0.14 s stand): every fighter moves
continuously, its velocity eased toward the wanted one (`SPRINT.accel` / `decel`), so starts, stops and turns are smooth.
Three speed levels:

- **Lv1** = the character's base speed.
- **Lv2** = sprint, `SPRINT.lv2Pct` (185 %) of base; per character `sprint.lv2_pct`.
- **Lv3** = heightened speed beyond sprint, only for characters with FX Studio 3D's **Lv3 speed** on (`sprint.lv3`,
  `sprint.lv3_pct`, default 300 %). Afterimages + light streaks while it runs; Lv2 kicks up dust.

Player: hold **Shift** = Lv2; **double-tap and hold Shift** (second press within 280 ms) = Lv3 (Lv2 for a character
without it); let go = Lv1. The AI (enemies, your fighter while the AI drives it, Fight-back dummies) sprints when it
closes in or chases (engage / pressure / punish / feint / reset / movement styles): Lv2 when its move target is more than
380 px away, Lv3 (if it has it) past 820 px or when punishing. During an action the move speed stays Lv1 x 25 %. The body
plays its `sprint` clip at Lv2 / Lv3 (falls back to `run`). Perfect parry: a parried melee attacker is staggered
**0.5 s** (`PARRY_DEFAULTS.staggerMs` 500, Daniel 2026-11-24; shots keep their reflect / deflect).

### Directional locomotion clips (Daniel 2026-11-26)

`js/glbody.js glbPick` / `glbDir`, names + fallbacks in `RIG_SPEC.md` section 4 / `rig_spec.json`. `js/anim.js sync`
keeps a smoothed ground velocity (`f.gvx` / `f.gvy`, 2D px/s); its angle from the facing (fighters face their target
while moving) picks the run: within 45 deg `run` (`sprint` at Lv2 / Lv3), past 135 deg `run_back`, else `run_left` /
`run_right` (12 deg hysteresis at each edge). Sprinting sideways / backward uses the `run_<dir>` clip when the body has
it, else keeps `sprint`. `run_stop` plays `GLB_STOP_MS` (250 ms) when a ground run ends in a still stand (only on
bodies with that clip). Jumps: rising fast = `jump_start`, then `jump_air` (fast fall = `fall`), touch-down =
`jump_land`. A forward snap plays `dash` when the body has its own clip, else `sprint`. Flyers (kit `flight`): hover =
`air`; moving = the bigger of |vz| (over `GLB_FLY_VZ` 120 px/s) and ground speed picks `fly_incline` / `fly_decline`
or `fly_forward` / `fly_back` / `fly_left` / `fly_right`. Every new clip falls back to an old one (`run`, `idle`,
`jump`, `fall`, `land`, `air_move`), so characters without them look as before. A looping move's restart id is the clip
it really plays, so swapping between names that share a fallback doesn't restart it. Rig Forge 3D's Actions panel lists
each spec action the open character is missing (**Spec** dropdown + **Create**: a copy of the clip it falls back to, or
a still pose; no FX timing written, the game plays these at their own length); its `SPEC_ACTS` table mirrors the spec.

## The little planet + World Studio 3D (Daniel 2026-11-24)

Fights run on a little planet you can run all the way round (like v1's tiny planet, now a real globe). Settings are made in
**World Studio 3D** (`World Studio 3D.bat` -> `tools/worldstudio3d.html`) and saved to `characters/world3d.json`
(format `pb_world3d`); `run_v3.bat` (`tools/build_kits.py`) packs it into `data/world.gen.js` (`window.PB3_WORLD`,
gitignored). No file = the defaults. The studio's preview runs the game's own `js/world3d.js`, so what you see there is what
the game builds.

- **How the globe works.** The sim stays a flat plane (2D px + height), but with the planet on it has no walls
  (`W` / `H` are huge; `MAPW` x `MAPH` round the centre = the old arena, used for start spots and the training map). A vertex
  shader bend (`World3D.installBend`, patched into three.js's `project_vertex`) wraps every normal object onto a sphere about
  the **anchor** (the eased fight centre): a point d m away sits d m round the curve, heights along the local up. Fighters,
  FX, shots, dust and the camera need no changes. The planet and everything on it live in one group that is not bent
  (define `PB_NOBEND`) and **rolls** under the fight as the anchor moves, so you come back to the same rocks after a lap.
  Planet things are stored as unit vectors (`flatOf` / `surfaceU` convert to / from the sim plane).
- **Planet off** (Planet section) = the flat walled arena exactly as before (no bend, old bounds, old start spots).
- **Ranges** (Daniel 2026-12-25): every number setting of a section that shapes a planet has a **range** button. A range =
  a lowest and highest value; each world picks that setting at random in between (snapped to its step, typed numbers not
  clamped to the slider). Ranges belong to one planet of the planet system: the studio edits the planet picked over the
  preview (Planet 1 / 2 / 3); Planets 2 and 3 use Planet 1's range unless they have their own; no range = the plain value,
  so an old file looks exactly as before. Saved beside the values as `ranges: {p1: {terrain: {mountain_height_m: [10, 50]}},
  p2: ..., p3: ...}` (`world3d.js mergeRanges`). `World3D.rollCfg(cfg, planet, seed)` makes the copy a `World` builds from
  (`world.cfg`, the picks in `world.cfg.rolled`): own random numbers per (seed, planet, section, key), so the rest of the
  layout draws the same numbers as before. WHEN: from the world seed (`opts.rollSeed` overrides), so seed 0 = new picks
  every fight and a fixed seed = the same picks. Game side reads the home planet's picks through `planet.js WC()`
  (= `world.cfg`, follows a planet handover); `space3d.js` gives a satellite with its own radius range that size instead of
  Planet 1's x Size difference. Not ranged: the World seed and the whole-system rule sections (Planet system, Gravity, FX and
  the world, Cleaves, Impact FX). A preset's values lose their ranges when it is applied.
- **Sections** (each has its own on / off): Planet (radius, seed: 0 = new random world each fight, ground looks to pick
  from, patchiness, open ground at the start, globe turn speed), Gravity (gravity, jump height, jumps in a row, fast fall,
  bounce, ground splat speed, launch power, launch carry = how far throws fly round the globe, ground slide; 100 % = the old
  numbers; also used on the flat arena), Sky (stars, nebula, moons, ring chance / width), Atmosphere (haze + distance,
  clouds, cloud height / speed, dust motes), Ground cover (grass, stones, small crystals per 1,000 m², size).
  Landmarks (arch / ruined wall / giant crystal / monolith / rock spire) were removed (Daniel 2026-12-25): no section,
  no builder; an old saved `landmarks` section is dropped by `merge` on load and gone on the next save.
- **Mountains & valleys** (Daniel 2026-12-02, section `terrain`, on by default, needs the planet): real ground height built
  from stacked **layers** (terraces). `world3d.js _buildTerrain` lays blobs over the globe from the seed: `mountains` (a main
  peak + 2-3 shoulders, `mountain_height_m` x 65-125 %, `mountain_size_m`), `valleys` (a line of 2-3 sunk blobs,
  `valley_depth_m`, `valley_size_m`) and `hills` (small bumps / dips, `hill_height_m`); summed, flattened round the start
  (`flat_start_m`: the fight starts on level ground), then cut into `layer_m` bands, each a flat ledge for `cliff_pct` % of
  it and a cliff face up to the next (`_th`; 0 = smooth slopes). The ground mesh is finer (~0.8 m) and pushed out by it;
  `strata` colours each layer (deep valley floors `PAL.deep`, rocky heights, pale peaks `PAL.peak`, a light / dark band per
  layer, striped rock on cliff faces). Everything planet-fixed stands on it (`orient`, lowest ground under its footprint
  `hBase`; placement skips uneven spots `steepU`; craters / trenches follow it, debris lands on it).
  - **In the fight**: sim heights stay over the LOCAL ground (`f.z` 0 = standing). `renderer.js V / VA` add the ground
    height `gH` (planet.js `terrHook` -> `world.hFlat`), so fighters, FX anchors (`groundY` too), shots, dust, labels and
    the camera framing stand on the terrain. `planet.js planetTerrain` (each tick, before solids): a slope up to
    `max_slope_deg` is walked; stepping off a ledge leaves you that high over the ground below (you fall); a cliff higher
    than `step_up_m` blocks when `cliffs_block` (`terrBlock`: slide along it, speed into it removed, a throw > 700 px/s =
    CLIFF SPLAT if `cliff_splat`, the AI jumps up a ledge it can reach); snaps / leaps / move3d / blinks keep their own
    height. Shots keep their TRUE height (`planetShot`: level over a valley, stopped by a mountain side when
    `block_shots`); `combat.js` aims shots by true height. FX ground marks read heights over the ground under them.
  - **Camera**: `planetCam` keeps the camera above the ground and eases it up until the line to the fight clears the
    terrain between.
- **Water** (Daniel 2026-12-06, section `water`, on by default, needs the planet): lakes in randomly picked valleys
  (`lake_chance` %, from the world seed, filled `fill_pct` % up their valley) and / or a **Sea planet** (`sea`,
  `sea_level_m` over the plain ground: raise it past the hills and only the mountains stay dry; `start_island` lifts the
  start ground just above it). `world3d.js _planWater` keeps each body of water (floor / full line / area) and its HIDDEN
  `amount` (0..1); the surface sits at floor + (full - floor) x sqrt(amount). Nothing is placed under water.
  - **Ripple or splash**: anything entering water slower than `splash_speed` (px/s) only ripples out from where it is
    (ring waves in the water's vertex shader, foam on the crests); faster splashes: spray drops fly away from the entry
    point (forward along the way it moved, outward, up), two ring waves, and water leaves the lake.
  - **The hidden hold**: each lake holds `hold_px_s` x its size (`size_holds`) x `amount` (sea: `sea_hold_px_s`). A splash
    at least that fast throws ALL the water out (the whole surface sprays off, "WATER BLOWN OUT"); a slower one throws out
    amount x ((speed - splash_speed) / (hold - splash_speed))^1.5 x `splash_loss_pct` %. The hold drops with the water,
    so a drained lake empties ever more easily. Every spray drop carries its share: one landing back inside a lake's valley
    (or the sea) returns `rainback_pct` % of it, drops on dry ground are lost. No timed refill.
  - **In the fight** (`planet.js planetWater`, each tick): a fighter's feet crossing the surface is an entry at its 3D
    speed (moving + knockback + the fall speed of the tick before); moving in water ripples every `wake_ms` (a spray every
    120 ms past `splash_speed`, which drains too, at 35 %). Wading slows walking by up to `wade_slow_pct` % at
    `wade_depth_m` (`planetWade`, fighter.js); with `cushion` a thrown fighter landing in over 0.4 m of water gets no
    GROUND SPLAT (gravity.js). With `shots`, shots (`waterShot`) and travelling FX / beam heads (`waterFx`) that dive in
    splash / ripple it the same way and skimming low over it leaves a wake.
  - **World Studio 3D**: the HUD lists each lake's water left and hold; click water = drop something in at the Test splash
    speed (top right of the preview).
- **Destructibles** (each type on / off, each with its own regrow time; 0 = stays broken until the next fight):
  - *Pillars & boulders*: block bodies and shots; break on a single hit / shot / blast of at least `break_damage`, or a
    thrown fighter at least `break_speed` fast (smashes through, keeps 70 % speed); weaker hits chip `chip_pct` %; a thrown
    fighter that doesn't break it gets a PILLAR SPLAT (toggle). Boulder stacks by `multi_chance`.
  - *Ground damage*: craters (ground splats, heavy hits, hard landings, K.O.s, blasts), trenches (fast knockback slides,
    low beams / FX), scorch marks (blocked shots, blasts); fade after `fade_s` (a fading hole fills back in), at most
    `max_marks`. Craters and trenches are **real holes** (Daniel 2026-11-25): `crater_depth_pct` (% of the radius),
    `trench_depth_pct` (% of the width), `lip_pct` (raised broken rim), `debris` (rocks + dust thrown up as they are dug).
    How they are drawn (`world3d.js _bowl`): ground (renderOrder -8) -> every opening as a colourless mask writing
    stencil 1 (-7) -> the same openings again writing the FAR depth where stencil = 1 (-6) -> the bowls' insides,
    stencil = 1, normal depth test (-5), so the nearest bowl surface wins (one shared set of materials) -> the lip (0).
    Craters / knockback starts are round with a jittered rim; trench pieces are square-cut, reach `0.6 x width` past both
    ends and are laid end to end (`planet.js digChain`), with a half-round cap at the start and at the newest end (the
    old end cap is hidden as the trench grows), so a chain reads as one trench. Ground cover inside a hole is hidden
    while it lasts (`_hideCover` / `_showCover`).
  - *Breakable scenery*: trees (pine / round / dead), crystal clusters, old columns; same break rules with their own numbers;
    `solid` off = fighters pass through (they still break when hit).
    **Forest groves** (Daniel 2026-11-26, on by default): trees also grow in `groves` dense groves (`grove_radius_m`, thick in
    the middle and thinning to the edge, `grove_density` trees per 100 m², at least `grove_gap_m` apart, at most 700 grove
    trees per world), with open clearings between them; the fight starts in a clearing (`start_clear_m`). `trees` = the
    scattered ones (max 40 per 1,000 m² now). `world3d.js _buildGroves`.
  - What hits them: landed hits reach whatever stands round the target (`planetHit`), shots (`planetShot`), thrown fighters
    (`planetTick`), ground splats / K.O.s (`planetBlast`), and moving FX Studio FX (`planetFx`, below).
- **FX and the world** (Daniel 2026-11-25, section `fxworld`): FX Studio FX follow the globe. The 3D cel-shaded shapes
  (`fx3d.js` `TOON_VS`) now run the same bend as `installBend` (uniform `uBend` = `World3D.BEND`, the normal bent too),
  and tubes (`TUBE_SEGS` 28) / cards (`CARD_SEGS` 16 x 16) are split so they can curve: a beam laid level on the flat
  sim plane is drawn round the planet at the same height over the ground (hits are unchanged: the sim is still flat).
  Each tick `fxlive.js fxTick` hands `Runner.worldFx()` (head / tail in scene metres, radius, damage, kind) to
  `planet.js planetFx`:
  - `props`: moving FX (travelling ones + beams) hit the pillars / boulders / trees / crystals their path crossed this
    tick (beam = tail -> head, else last spot -> now), once per effect per item, with the normal break / chip rules
    (`props_min_damage`), and keep going; buildings only spark;
  - `beam_trench`: a beam with damage >= `beam_min_damage` whose head is below `beam_low_m` (or diving into the ground:
    the point where it meets it) digs a trench from its tail's ground spot along everything its head sweeps, width =
    `beam_width_pct` of the beam's; a beam diving straight in also craters;
  - `streaks`: other travelling FX (orbs, lasers, crescents, slashes) below `streak_low_m` with damage >=
    `streak_min_damage` leave a thinner, shallower furrow (a jump over 8 m = a new furrow);
  - `impacts`: a pulse (impact burst) below `impact_low_m` with its own damage >= `impact_min_damage`, or an end radius
    >= `impact_min_px` FX px, leaves a crater (+ scorch) where it bursts, `impact_size_pct`.
  FX Studio 3D has no planet: its preview stays flat (no bend, no marks).
- **Look**: each world picks one ticked ground look (meadow, dusk = the old V3 night, rocky moon, crystal, lava, ice,
  desert) and randomises moons, ring, nebula, tree kinds and every placement from the seed.
- **Studio**: Orbit / Ground view, Spin, New random world (preview seed), click the planet = test blast (radius 6 m, damage
  80: breaks things, crater + scorch); two 1.8 m stand-ins on the start spot, one jumping with the Gravity numbers (the
  readout gives jump height in bodies and air time). Characters folder (remembered) -> Save writes `world3d.json` there;
  without folder access Save downloads it. The current edit is also kept in the browser (draft) until saved.
- **Detail view** (Daniel 2026-12-26: "make it easier for me to view smaller refined areas"; `js/detailcam.js`, button
  first in the view bar): a map-editor camera over ONE spot of ground, up = away from the ground, so it never rolls and
  Spin is off. Left drag slides the ground (the grabbed spot stays under the pointer), wheel zooms toward the pointer
  (0.6 m .. the whole planet, where it looks straight down), right drag turns / tilts, W A S D / arrows glide (speed follows
  the zoom, Shift x3), Q / E turn, R / T tilt, + / - zoom. **F** = fly to the spot under the pointer, from any view
  (double-click too in Orbit / Detail view); wheeling in close in Orbit view hands over to it. While Paint is on, left paints: slide with the middle button
  or Space + drag. It tilts up by itself when a hill is in the way. Clicks have their own pick there (default "Click:
  nothing"), and the readout / test buttons hide so they don't cover the work.
- **Underground** (Mr D 2026-12-26, button in Detail view or **C**; `detailcam.js` caves block): painted tunnels / caverns and
  the regions' caves. Move in through a mouth and it goes under by itself; the button dives into the cave under the focus
  (else flies to the nearest) and comes back up; **C** works in POV too. Close in, the camera is in the tunnel: follows the floor, slides along the
  walls, is held off rock and roof (planned shape `clearRun` + a ray against the drawn rock). Wheel out past the ceiling =
  the roof (and what stands on a painted tunnel's roof) is cut away and you look in from above. POV starts on the cave floor you were on, slides
  along walls too, and its pulled-back camera stays inside. Caves & tunnels brushes and the Eraser work down there; things,
  paths and land would land on the ground over a painted tunnel, so painting them there is refused with a message.
- **See-through** (button in Detail + POV, on by default, remembered): scenery between the camera and the work fades to 12 %
  (`World.setFade` + `_sightShapes`, as in the fight), the near plane cuts grass / leaves at the lens, clouds, dust and haze
  are off, the POV walker passes through scenery. What the focus or the brush stands on stays solid. Off = all solid.
  Drawing only, nothing saved. **Move speed** (x0.25 .. x4, remembered) = keys in Detail view and POV.
- Orbit view's drag follows the pointer (slower the closer in), and grabbing the planet stops Spin. Click tests in Orbit / Detail
  view wait 0.5 s (Windows' double-click time) so a double-click never fires one; Ground and POV fire at once.
- **Free orbit** (Daniel 2026-12-26): the studio's own trackball `ctl` (OrbitControls removed: its up axis stopped at
  the poles). Drag turns the camera round the planet about its own axes, over the poles and under the planet with no
  stop; right drag pans (turns while the Asset painter paints); wheel / pinch zoom with no zoom-out limit (Orbit view
  only keeps you outside the planet); fog and the camera's far plane move out with the distance.
- POV zoom (Daniel 2026-12-26): wheel / pinch out pulls the camera back behind the walker's eyes along the look, no
  limit (its stand-in body shows); wheel in past the eyes narrows the lens (down to 0.05 deg).
- **POV view** (Daniel 2026-12-25, button beside Ground view): walk the planet as a fighter, eyes 1.6 m over the ground,
  following the terrain (wading in water, head above it), held back by every solid taller than a 0.45 m step (pillars,
  rocks, trees, buildings; jump onto / over them), jumping with the Gravity section's jump. Arrow keys / d-pad = walk
  8 m/s (was 4) x Move speed and turn, W / S walk, A / D side step, Shift = run 26 m/s (was 11), Space = jump, drag = look round. A gamepad (standard
  mapping) works too: d-pad, or left stick (walk + side step), right stick looks, A jumps, a trigger runs. Clicks still fire the picked test;
  Paint works in it (left paints, right drag looks). From Detail view it starts on the spot you were on.
  Studio only (`worldstudio3d.html` `POV` / `povStep`); the walker is kept in planet space, so spin / test cleaves /
  rebuilds never move it.
- **Test splash gauge = tested FX size + damage** (Daniel 2026-12-25): besides the water drop speed, the gauge scales the
  click tests, 2000 px/s = x1 (as set), linear (100 = x0.05 .. 8000 = x4, shown beside it, remembered): test blast
  radius / crater / scorch / damage, structure test hit damage, Impact FX size (they deal no damage in the studio), test
  cleave length + size + damage (cleave3d.js keeps a cleave at least 1 m long and 20 % size, so far down the gauge only its damage keeps falling). Gamepad: left stick walks + side steps, d-pad left / right turn. Studio only; nothing saved to `world3d.json`.
- **Auto-save & live game** (Daniel 2026-11-27, tick box in the studio's top bar, on by default, remembered): with the
  characters folder picked, every change is written to `world3d.json` 0.5 s after the last edit. The running game
  (`js/worldlive.js`) re-reads `characters/world3d.json` every second. `run_v3.bat` starts the game window with
  `--allow-file-access-from-files`, only for its own profile in `v3\.window-profile`, so it may read the file. On a change:
  - the settings are copied into `WORLD_CFG` and the gravity numbers into `GRAV` / `JUMP` at once;
  - the planet is rebuilt right away round the fight with the current world's seed, so the layout stays the same unless
    **World seed** changed;
  - fighters, HP and the fight carry on; craters, trenches and broken scenery start fresh; a "World updated" callout
    shows;
  - **Planet on** can't switch while running: restart the game for that.
  Without the flag (an old window) or without the file, the game keeps the settings packed at start and looks again only
  every 15 s.
- Title screen: the planet seen from orbit.

### Asset painter (Daniel 2026-12-25)
World Studio 3D **Asset painter** (its own panel left of the preview, Daniel 2026-12-26; **Assets** over the preview shows /
hides it; page `v3/js/assetpaint.js`, tile pictures `v3/js/asseticons.js`, runtime `v3/js/worldpaint.js`
shared with the game, so a painted planet is the same planet in a battle). Works like Weight Studio's brush, but paints
environment assets: pick an asset, switch **Paint** on (button over the preview, or `P`), then click / drag over the
planet. Left = paint, right drag = turn the view, wheel = zoom, `[` `]` = brush size, Ctrl+Z / Ctrl+Y = undo / redo.
Menu widths (Daniel 2026-12-26): drag the grip on the preview's left edge (Asset painter) or right edge (settings menu),
arrow keys on a focused grip = 20 px, double-click = default (360 / 400 px, 320 / 340 at 1280 px and below); 240 px minimum, the preview keeps 360 px;
remembered in localStorage `pbWorld3dWidths`. **Icon size** slider in the painter (40..160 px, `pbWorld3dPaintIcon`;
pictures are drawn at 160 px).
Tile pictures (Daniel 2026-12-26 "quite a few of them dont have icons"): every tile of the list is drawn in the
background while the page is idle, the ones on screen first; the art packs the tiles use load one after another in the
background once the painter is open (after the planet's own art). A spinning ring = its art pack is still loading;
`!` = no picture (its art pack failed to load, e.g. the Art folder isn't found). A lost graphics context starts a new
icon renderer.
Paths & ground (Daniel 2026-12-26): 25 real ground textures (Poly Haven, CC0; `v3/assets/env/ground_<k>.jpg`, 512 px,
`v3/assets/env/CREDITS.md`) laid ON the ground: gravel, tar road, sand, beaten earth, cobblestone, rocky, pavement,
grass path, brick, herringbone, yellow brick, river cobbles, mossy cobbles, stony dirt, slabs, flagstones, crazy paving,
hex paving, boardwalk, wood chips, mud, snow, leaves, cracked mud, red sand. A drag = a path as wide as the brush, a
click = a round patch; Size % = texture scale; later strokes cover earlier ones; things the generator placed there make
way (`WorldPaint.paths`, no collisions). **How they are drawn** (Daniel 2026-12-27: it must be impossible to tell it is a
painted texture) = `js/groundpaint.js` (`GroundPaint`), over pictures evened out by `tools/ground_textures.py <original
photos> <out>` (large light / dark patches removed, natural mean colour; NOT idempotent, always run it from the original
photos in git history before that date):
- One `KIND` row per ground. `loose` (gravel, sand, soil, leaves ...) lies on the PLANET, not on the stroke (so it never
  stretches or folds on a bend), as three randomly turned and shifted samples blended by a hex grid weighted by height
  (after Heitz & Neyret 2018 / Mikkelsen 2022), so no patch repeats. `rows` (brick, paving, planks) keeps its courses
  but shifts each row along its joints by its own random amount. `snap` (hex) jumps by whole pattern cells. `herring` lays every herringbone brick in the shader.
- On top: broad light / dark and dry / damp drift in world space, worn spots where the ground shows, edges that break up
  grain by grain (loose) or stone by stone with crumbs of soil (laid), never a straight cut or a see-through fade. The air
  of the look tints it a little (`toneOf`: dusk, lava, crystal).
- Real tufts of the planet's own grass and small stones stand along the edges (`edging`, instanced). Leaves get real
  fallen leaves. They wait until the brush has stopped; what the eraser takes stays gone.
- Brush sliders: Soft edge %, Worn spots %, Grass & stones along the edge % (dab keys `e` / `w` / `n`, stored only when not
  100). Old painted paths get all of it by themselves. The wood / stone tops of covers use the same material.

**Fences & walls** (Daniel 2026-12-27 "paint continuous connected fences and walls"; `js/fence3d.js`, `Fence3D`): a drag
lays ONE run (a dab every 0.5 m is the line it follows), cut into pieces that meet end to end, so there are never gaps.
Run shape: Straight runs (default: the hand's wobble taken out by Ramer-Douglas-Peucker, corners where the drag turns,
each straight filled with whole pieces stretched a little to fit) or Follow the drag. A stroke that starts or ends within
the brush radius ("Joins other fences within") of a standing fence joins its nearest post / piece (`Fence3D.snap`), one
that ends on its own start closes the loop. Every piece is sheared so its foot follows the slope (posts stay upright),
sunk on the low side, left out where its middle is under water, and is its own solid breakable thing (`kind 'prop'`,
`fence: <style>`, Scenery HP for wood / wire / hedge, Pillar HP for stone / metal, twice that for the castle wall); walls
reach into their corners. Things the generator put on the line make way. 10 hand-made styles built to each piece's exact
length (picket, post and rail, dry stone, brick garden wall, castle wall with towers, hedge, iron railing, wire,
concrete, log palisade) + 15 art-kit fences / walls (village wooden / metal / ornate fence, plaster / timber / old brick
wall, dungeon stone fence + wall, ruined wall (mixed broken panels), low ruined wall, ruins balustrade, slum tin fence +
barricade, city road barrier, sci-fi railing), stretched to fit. Size % scales the pieces. Dabs `{a: 'fence:<style>', u,
s, z, k, m: 1 = curve, y}`; `WorldPaint.build` calls `Fence3D.build` last; the page rebuilds only the fences while you
paint or erase (the eraser cuts a run in two).

**Land depth (shaped)** raises (+) / digs (-) by
exactly Height in a brush shape (round, square, hexagon, star, ring, natural) with soft / flat / cone sides; a drag is one
even trench, painting over it does not stack (world3d.js `shapedE`, painted blobs with sh >= 10). **Water (with depth)**
digs that shape Water depth deep and fills it (Water level %). Dabs painted since 2026-12-27 carry `o: 1` (one side):
older ones also shape the exact opposite side of the planet, kept because saved worlds were built on those copies.
- Assets (210 with the art kits, built from `World3D` + `EnvKits.THEMES`): Eraser; land (mountain, great mountain (massif),
  mountain range, hill, round hill, ridge, valley, gorge, flatten / plateau, sea / big lake, lake); landforms (all 36 Landscape
  composer links: twin peak, crater, mesa, mountain pass, river run, delta, amphitheatre ...; one per click, `Landscape.one`); regions (village, city, farm, swamp, desert, cave with its mountain);
  every tree species of every theme + "this planet's art" + forest grove (dense mixed trees); grand trees and rock faces; rock pillars / boulder stacks of
  every theme, loose boulders, crystals; columns; props (random per theme and every single prop / column model); every
  building type (house, tower house, city block / tower, ruin, colonnade, temple, arcade, sci-fi room, landing pad); any
  model of any art kit (menu: kit + model, e.g. cars from `vehicles`); ground cover (grass, pebbles, small crystals, and
  every grass / flower species of the baked kits). Sky, haze, clouds and gravity are planet-wide settings, not brushes.
- Tiles with a picture of each asset (`asseticons.js`, one small offscreen renderer, drawn while the page is idle, only
  for tiles on screen, cached per asset / planet theme): things = the very mesh the brush paints (`WorldPaint.mesh`),
  land + landforms = a patch of ground raised by the brush's own ops (`WorldPaint.preview`), regions = their ground and
  buildings / trees, cover = a tuft of its pieces; fixed ground colours so they read the same on every planet look.
  Group tabs (All, Land, Landforms, ...) + Find. A landform brush raises its mountain / sinks its valley too, then adds the
  feature (hill landforms are the whole group).
- Brush: radius (m), things / pieces per dab, size % + spread %, height / depth (land, cave mountain), turn (random or
  along the drag). Things land at once where they fit (no piling on other solids); land, regions and erased land rebuild
  the planet when the stroke ends. A stroke pressed over the sky starts where the pointer reaches the planet.
- Data: `world3d.json` `paint = {p1: [dab ...], p2, p3}` (per planet of the planet system, painting order; dab = `{a, u, r,
  h, s, y, z, k, n}`, see worldpaint.js). Painting never moves what the generator made: world3d.js places the
  generated things on the ground AS GENERATED (`_noPaint`: painted land / lakes / regions left out, same random numbers),
  then `WorldPaint.build` seats them on the painted ground (`reseat`: things, grass, region decor and roads follow the
  height change), clears them out of painted lakes / regions, builds the painted regions (own random numbers) and the
  painted things. Painted land + regions apply in painting order (`terrain`, world3d.js `pOrd`: a plateau over a
  mountain levels it, a mountain over a plateau stands on it), after the start clearing is flattened (painted on the
  start spot = stays); painted regions = `regions.js planAt` (drag = their heading). The eraser also hides region decor
  (wheat, reeds ...; roads / yards stay).
  The eraser stores an erase dab, so generated things / grass under it stay gone. The first stroke fixes the World seed
  (the same world stays under the paint). Art of other themes loads for what needs it (`WorldPaint.kitsFor`, the game's
  `main.js envKitsFirst`).
- **Blank planet** = start from scratch: nothing generated (no mountains, trees, rocks, buildings, grass, regions, lakes;
  sky, gravity, water and the rules stay), painting cleared. Opening a saved planet always asks first; the world you had
  is kept in this browser (**Restore backup**). Undo history starts again whenever a different world is opened.
- Planet 2 / 3 preview at the radius the battles give them (`system.size_mix_pct` / own radius range), so painting keeps
  its proportions. Art that fails to load is reported and nothing is painted with it.
- **Save planet…** writes the whole world (all planets, settings, painting, fixed seed) as
  `characters/planets/<name>.planet.json` (`pb_planet`; without the folder: this browser + a download). They are listed
  under **My planets** in the **Planet preset** menu; picking one makes it the world (auto-save writes `world3d.json`,
  the battles fight on it).

### Moss & vines painters (Mr D 2026-12-27)
Group **Moss & vines** of the Asset painter: Forest moss, Cushion moss, Star moss; Ivy, Autumn creeper, Wisteria. Runtime `js/growth3d.js`, loaded right
after `fill3d.js` (it adds its assets through `PAINT_EXTRA`); page half in `js/assetpaint.js`, tiles in `js/asseticons.js`.
- **Where**: on the ground AND on things. Point at a rock, a trunk, a wall or a roof and the brush ring lies on it. Moss on the ground also creeps up what
  stands in the brush; vines painted at the foot of something climb it as high as "Climbs up to". Density: moss under 100 = patches; vines = how thick.
- **On the coat stand real little plants** (`tufts`, up to 80,000 a patch, merged geometry): leafy fronds (forest), needle
  cushions with fruit stalks (cushion), rosettes (star). Flat tones in the game's own shade steps, an ink line on the outer
  outline only (`inkMat`), and far off (28 to 42 m) they sink into the coat. Up a trunk it climbs in uneven tongues, higher on
  one side (`climbs`). Vines keep doors free (`userData.doors`)
- **Moss = a coat, not a picture on the ground**: the triangles under the brush are copied, cut fine and lifted into swells and cushions (`coat`), so the
  outline changes too. The carpet texture never tiles: the shader cuts it into hexagons, each turned and shifted by its own dice (hex-tiling), from three
  sides, in planet space, so ground and rock share one unbroken coat; creases are dark, crowns light, the rim ends cushion by cushion.
- **Vines = plants** (`vines`): stems walk over the surface in 10 cm steps, wander, branch, climb, round edges, hang down where the surface ends, thin out to
  a shoot. Leaves are scans of real ones on folded cards. Same mark = same plant (its dice are saved as `z`).
- **In the fight**: what grows on a breakable thing is a child of its mesh, so it fades, breaks and regrows with it; a crater hides the growth over it.
- Data: `{a, u, r, s, n, h, z, k}` in `world3d.json` `paint`, plus `l` (height) and `y` / `e` (which way the surface faces) for marks on a thing.
- Limits: things only take growth on solid parts (leaf cards and glass are skipped); region roads and decor do not take it; it does not grow in water.
- Art: `tools/growth_textures.py` from CC0 scans (`assets/env/CREDITS.md`).

### Ground cover switch and Water filler (Mr D 2026-12-26)
**Ground cover** is a switch of the Asset painter, not an asset: button in the panel and over the preview, key **G**. While it is on, whatever is
painted is also laid across the gaps on its way: holes, gorges, lakes, streams, a drop of 3.5 m or more, the air between two peaks. Runtime
`js/cover3d.js`, loaded right after `cave3d.js`; page half in `js/assetpaint.js`.
- **How a stroke works**: the stroke is recorded while you drag (over a gap the pointer stays level with the last bank, also over the sky between two
  peaks) and painted when you let go. `Cover3D.plan` walks it every half metre, finds the gaps (.8 m deep or wet), lays a cover from lip to lip and then
  the asset is painted as usual on top. A click inside a hole = the narrowest crossing through that spot. An end left hanging goes on to the bank, or
  ends as a pier if there is none in reach. No gap on the way = painted exactly as without the switch.
- **Settings** (in the box under the switch, kept in the browser): Made of (automatic = boardwalk gives planks, paving gives stone, the rest the planet's
  own ground), Arch (m), Thickness (m). Wood gets posts, stone gets piers (drawing only, nothing collides with them).
- **Land brushes** that raise the ground raise the cover. Mountains, ranges and ridges, whole places and landforms (village, city, mountain links) need solid ground: the gap under
  the brush is filled in (a `land:plateau` dab). Digging brushes, caves, the Water filler and the eraser ignore the switch.
- **Data**: `{a:'deck', u, r, h, k, t, m, e?, p?}` dabs in front of the asset's own; heights are stored, so digging or filling under a cover never moves it.
- **Two grounds at one spot**, as for painted tunnels: fighters walk over AND under (`f.cvU` under, `f.cvR` over or under); the AI goes round to reach
  someone on the other level (`Cover3D.way`). Eraser: takes the cover under the brush; undo takes cover and asset together.

**Water filler** (group Land, `js/fill3d.js`): pours an AMOUNT of water. Drag, or hold the button: the longer, the higher. It runs down to the lowest spot
and rises level to the brim; what is over runs into the next hollow, two brimming hollows become one lake. Works in holes, valleys, gorges, shafts, painted
tunnels and under covers, and tops up lakes. The sea and running water keep their level; flat ground holds none (you are told). "Water per pour" = how
high one pour stands over the brush's area. The status line shows depth and area.
- Data: `{a:'water:fill', u, h, v (m³), r, k, z}`. The level is worked out each time the world is built, so digging the hole deeper lowers the water. The
  result is an ordinary lake (waves, wading, splashes that drain it). A fight's craters do not let poured water out.
- The eraser takes the poured water of the lake it touches as a whole.
- Also fixed: generated lakes never appeared since #690 (`v.fill` read an array's own method, so the level was not a number). They are back in worlds whose Lake chance is above 0.
- The painter group once called "Ground cover" (grass, pebbles, crystals) is now "Grass & small stones".
- Fixed with it: saving or reloading a painting dropped the cave ceilings, brush shapes, water level and "Runs dry" pick (`PAINT_KEYS` / `PAINT_WORDS` in `world3d.js`).

### Caves, tunnels and running water (Mr D 2026-12-26)

Asset painter brushes that dig and let water run. Runtime `js/cave3d.js` and `js/flow3d.js` (loaded right after `world3d.js`, shared by the studios
and the game); brush settings and strokes in `js/assetpaint.js`, tile pictures in `js/asseticons.js`.

**Caves & tunnels** (group after Land; the planet is rebuilt when a stroke ends; while one of these brushes is on, the roofs are see-through):

- **Cave (into a mountain)**: level with where you start. Drag into the mountain, or right through it. A click digs *Length* m straight in.
- **Tunnel (into the ground)**: ramps down (*Ramp slope*) to *Depth*, then runs on under your drag. *Far end* = ends in the rock / comes back up.
  A roof only stands with at least half a metre of rock over the ceiling, so the first part of a ramp is an open cutting.
- **Cavern**: a wide hall; over a tunnel it opens into it at the same floor. **Shaft**: a hole straight down, opens the roof of what is under it.
- *Ceiling height*, *Crystals and rocks inside*. The Eraser, Undo and Redo work on them; erasing the middle of a tunnel leaves two.
- Dabs store the floor height, so land painted over a tunnel later does not move it.

How it works: a roofed spot has two grounds. `hU` / `hFlat` = the surface (the rock over the tunnel, or the dug floor where it is open), `hFloorU` /
`hFloorFlat` = the dug floor, `hTopU` = before digging, `caveU` / `caveFlat` = the tunnel at a spot (`floor`, `vault`, `top`, `roofed`). The ground mesh is
the dug one; the roof is the ground's own faces at their old height plus a vault (`buildRoof`). In a fight `planet.js` keeps `f.cvU` (this fighter is under
the roof): floor, head room, solid rock walls (`caveWall`), the camera following inside (`caveCam`), no hits through rock (`caveBlocked`), and the AI walking round
through the mouths (`caveRoute`). A blink to an enemy still goes through rock.
Not done: painted tunnels do not take part in the *Cave collapse* of region caves.

**Running water** (Land): paints water like *Water (with depth)*. Dig its bank open (Land depth, Gorge, Valley, a cave or tunnel; in a fight a crater or trench) and the
water runs out through the gap: down a channel, over cliffs, into tunnels, filling hollows until they brim over; thin water soaks away.

- *When its bank opens*: **Runs dry** (Mr D's pick, the default: only the painted water runs out, once per world; the pool is full again when the world is built again) or
  **Keeps flowing** (a spring: a first rush, then a steady river).
- The pool gets a level floor (`b`) under a level surface (`l`), so it is a proper lake on a mountain top or cut into a slope. A channel already dug to the spot is
  recognised (`rimLevel`) and the pool runs out of it at once. Strokes that touch are one body of water. A channel's floor stays wet: it holds water like any hollow.
- Settings section **Running water**: on / off, flow speed, spring strength, soak, foam, fights can open a bank, rivers already running at the start.
- The preview's readout shows m³ a second and the area under water. A pool keeps the surface height it was painted with (`l`), so a channel dug through it is filled from it.
- It is a small shallow-water simulation (virtual pipes, 30 steps a second, cells of about 1 m, only where water is, at most 9,000 cells); it sleeps once the water is still.

## The planet system (Doodo 2026-12-12)

Three planets instead of one. Settings: World Studio 3D section **Planet system** (`system` in `characters/world3d.json`;
on by default, needs the planet on; training keeps one planet). Code: `js/space3d.js` (system) + `js/lod3d.js` (efficiency
layers).

- **System space (S)**: one fixed frame; planet i = centre `c_i`, radius `R_i` (planet 0 at the origin, the fight starts
  on its top). The others are placed so they hang `elev_deg` over the start spot's horizon, `gap_m` of open space apart,
  sized `size_mix_pct` up / down, each its own World3D (`opts.sat`: no sky of its own, never writes the bend, a different
  ground look).
- **Home planet** = the planet whose gravity your fighter is in = planet.js `world`: everything that worked on the single
  planet works on it unchanged (bend, roll, terrain, water, destructibles, every kit move). `chartToSig` / `sigToChart`
  convert the sim's chart (x, y px + height) to S and back (exact: the bend is spherical coordinates about the home centre).
  Satellites are placed every frame from S (they turn with the home planet's roll).
- **Gravity wells + handover**: a point belongs to the planet it is lowest over, `well_margin_m` before another one takes
  it, at most one handover per 1.5 s. `sysHandover`: everyone is re-charted from S onto the new home, the old home becomes a
  satellite, shots / kit FX in flight are dropped. YOUR handover waits until you are near the new planet and the camera is
  already upright for it (no half-way switch point, Daniel 2026-12-27), and the camera is carried over it exactly.
- **The camera between planets** (Daniel 2026-12-27, `sysCamPost` / `sysUpStep`, after camera.js's third-person pose): out
  in space the camera's up is held (nothing turns while you travel); nearing a planet it turns upright for that planet
  gradually by distance (r = height over the nearest planet / (that + height over the next nearest): from r 0.5 to 0.16),
  eased in time by `handover_ms` (World Studio "Camera turn softness"), never faster than 90 deg/s. It only ever closes the
  gap, so flying back out never swings it back. WASD / R / F in space follow that turned camera, so nothing reverses when
  another planet's gravity takes over. The bend's height stretch is taken off the camera's offset, so it stays the same
  distance from you however high you fly.
- **Space starts under the flight ceiling**: `space_alt_m` counts as at most 86 m (`sysSpaceAlt`); the normal flight ceiling
  is ~92 m, and a higher value left flyers pinned under it half way between planets (the back-and-forth loop).
- **Space mode** (`sysStep`, replaces walking / altitude / knockback slides in `updFighter` via `sysMove`): on another
  planet, higher than `space_alt_m`, or on a planet leap, a fighter moves in S: gravity toward its planet
  (`space_gravity_pct`), flyers fly straight (`space_speed_pct`; yours: WASD + R / F), knockback / launches become S
  velocity, its planet's ground (with terrain) stops it, dashes / snaps become short straight dashes. Its chart position is
  written back every tick (camera, hits, shots keep working). An AI fighter on another planet doesn't attack (`sysNoAttack`)
  and only travels.
- **Planet leap (V)**: hold, aim with the camera, let go after `leap_charge_ms`: an arc to the planet the camera centre
  points at, or toward your T target when you aim at open space ("Seek"; nothing locked = no leap). Cooldown `leap_cd_ms`. The AI seeks you the same
  way once it is farther than `seek_m` (after up to `seek_delay_s`); flyers fly to you. Nobody is ever moved because someone
  else travelled.
- **Soft edge**: `edge_m` past the outermost planet, outward speed is damped and `edge_pull` turns you back.
- **Planet HP** (`planet_hp`): a hit landing on a fighter at the ground passes on `ult_pct` (ultimates) / `counter_pct`
  (`parry_counter`) / `slam_pct` (heavy hits, spikes) % of its damage; ground splats `splat_dmg`, K.O.s `ko_dmg`. Cracks
  (crater + scorch + callout) at 66 / 33 %; 0 = **shatter**: chunks fly, everyone in its gravity is thrown into space and
  falls to the nearest planet, the planet is gone for the match (`last_safe` keeps the last one). HP bars top centre
  (the home planet marked).
- **Camera** (camera.js, long range = opponent 30-70 m+ away in S): stays over your shoulder (you never leave the frame),
  turns (18 deg dead zone) and tilts so the opponent is in the frame, pans to the shoulder that keeps you apart on screen,
  widens a little (big you in front + small far opponent = the distance). Far opponent marker (`markers`): a ring on the
  body + name / distance, on the screen edge when off screen.
- **Efficiency layers** (`lod3d.js`; `bubble_m` / `near_m` / `far_m`): planets: home = full (its scenery horizon culled,
  `cull_items`), satellite bubble = full, near = scenery over 1.5 m on the half facing the camera (no cover / clouds),
  far = bare shell (ground + buildings), horizon = a stand-in sphere; out of view = not drawn and its cosmetic sims frozen
  (satellites' `update` runs at `lodRate`). Fighters: real body near and in the home well, else a stand-in + marker (also
  where the bend would stretch it). The bend widens anything high up by (R + h) / R: bodies are narrowed by the same
  (`sysFighterDraw`). `lod_readout` = a readout of the layers + the system's ms per frame. Measured headless (SwiftShader,
  same camera): level view 602 -> 265 draw calls, looking up at a planet 4389 -> 2068.
- Not yet: the leap on the gamepad, kit FX / beams aimed across planets are still drawn through the home bend (they curve),
  the AI doesn't attack across planets.

## Ground cleaves (Daniel 2026-12-06)

Five slashing ground cleaves that split the ground itself, in 3D, with real world damage. Runtime `js/cleave3d.js`
(`CLEAVE3D`), shared by the game, FX Studio 3D (presets family **Ground cleaves**, section **Ground cleave**) and World
Studio 3D (click test, section **Cleaves**).

| Cleave | What it does |
|---|---|
| Rift Cleave | an overhead cut slams down in front; a glowing fissure races forward, light geysers burst out of it, slabs tilt up on both sides, a crater where it ends |
| Tectonic Crescent | a crescent fin half buried in the ground ploughs forward with a bow wave of slabs that crash down behind it; a molten furrow is left |
| Shatter Cross | an X slash on the target, then a cross-shaped crater, radial cracks, a ring of slabs and a dust ring |
| Horizon Reap | a wide horizontal sweep; its pressure wave cuts pillars, trees and crystals clean through on a slant and the tops slide off |
| Heaven Splitter | finisher: a giant blade of light drops from the sky and cleaves a canyon; shockwave, debris, embers, the clouds part |

- An effect is a cleave when `fx3d.cv_style` is not `off` (and Render is not `card`): `fx3d.js` `is3d` / `initInst` mark
  it `_s3 = 'cleave'`, `Runner.tickSwarms` spawns one `CLEAVE3D.Cleave` per effect per cast (own clock, like a blade
  swarm); the card / hit / worldFx passes skip it. Its parts hit each enemy once per part (`battle.rehit_ticks` to
  re-hit), knockback `kb_dir: travel`.
- Settings (`fx3d.cv_*`, FX Studio 3D section "Ground cleave"): style, length (m), size / speed / chaos / slabs / debris /
  glow %, delay, linger, sweep arc (Horizon Reap), aim at target / facing, colour effect / fighter / custom (+ core colour),
  rock colour from the planet / custom, cuts the world on / off + world damage %, shake.
- World side (World Studio 3D section **Cleaves**, `world3d.js cleaveOp(op, a)`): `dig` = the crack dug as one seamless
  cut-in fissure (deeper than trenches, `depth_pct`) whose floor glows in the cleave's colour and cools over `glow_s`;
  `crater`, `scorch`, `blast`, `hitline` (scenery along a line), `slice` (scenery in a sweep). Scenery it breaks is cut
  clean on a slant (`slice`, `slice_deg`: `sliceItem` keeps two copies of the item's mesh, each discarding one side of the
  cut plane in its shader; the stump with a glowing cut face stays until the item regrows, the top slides, topples and
  fades). Off = the usual shatter. Marks fade after `fade_s`. Game hook: `planet.js planetCleave` / `planetPalette`.
- FX Studio 3D has no planet: it shows the cleave and its hits only (no world damage).
- Cracks look `cv_cut` (Daniel 2026-12-07: "the sharp lines through the ground from the power they wielded with their
  sword"): `gash` (default) = every crack is a razor gash (`Gash`, the same carving as the swing slashes': near straight,
  needle ends, hot edge cooling over `cv_hot_s`, width `cv_cut_w_pct`) and is cut into the planet as a thin deep slit;
  `fissure` = the first version's wide glowing cracks. Big parts toned down by default (raise them again): slabs 30 %,
  debris 40 %, `cv_geyser_pct` 30, `cv_crater_pct` 40.
- hooded_blades carries all five: attack_normal_4 = Horizon Reap, attack_hold = Rift Cleave, attack_dash_normal =
  Tectonic Crescent, attack_air_special = Shatter Cross, ultimate = Sky Gate Rain + Heaven Splitter as the finisher.
- World Studio 3D: pick "Click: cleave · ..." and click the planet: the planet turns so that spot is on top, the spin
  stops, and the cleave runs from there away from the camera ("Again" repeats it).

## Black flames: Amaterasu (Mr D 2026-12-29)

Black fire in an origami style, as in Naruto: the caster looks at the target and the fire is simply there. It starts as a
small flame on one spot of the body, then quickly burns outward and keeps burning. Runtime `js/flame3d.js` (`FLAME3D`).
FX Studio 3D: "+ Add from preset…", family **Black flames**, section **Black flame (Amaterasu)**.

- `fx3d.am_style: amaterasu` = `_s3 'flame'` in `fx3d.js`; `Runner.tickSwarms` runs one `FLAME3D.Flame` per effect per cast
  on its own clock (it outlives the action). `view(cam)` rebuilds the triangles once per drawn frame.
- Look: every tongue is a flat hard-edged folded shard (3-5 straight bends, a crease, 4 flat tones black -> slate), all combed
  along one flow (outward + up + writhe). Shards take a new shape every 80 ms while they move every tick. The halo darkens;
  it never glows. Black fire needs something lighter behind it.
- Target = the locked enemy; with no lock-on, the one in front of the caster (40 deg either side, 30 m); nobody = a spot 4 m ahead.
  The fire follows the target's real bones (`enemies[].body`); K.O. / blink = it burns on where it was.
- Settings `am_*`: start spot, small flame first (ms), burns outward in (ms), burns for, dies in, delay, size, density, shard
  length, speed, outward pull, torn tongues, chaos, fold depth, halo, follow, three colours. Damage = the effect's own
  `battle` (every `rehit_ticks` while it burns; 0 = once).
- Caps: 2600 shards / 42000 triangles per fire.
- FX Studio 3D has a **Backdrop** choice (auto / dark / light, preview only): auto turns the stage light while the action has a black flame.

## Impact FX: anime environmental impacts (Daniel 2026-12-06)

Ten ground impacts in the 2.5D cel look (flat toon bands, ink outlines, smoke that pops away instead of fading, white-hot
cores, impact-frame flashes, speed lines), each one fully set up by its own settings. Runtime `js/impact3d.js`, shared by
the game (`js/impactlive.js`), World Studio 3D and FX Studio 3D.

| FX | What it does |
|---|---|
| Directional dust blast | cel smoke clouds rolled out along the ground in a fan (away from the hit / all round / fixed angle or wind), billowing up, grit thrown low, speed lines |
| Ground shockwave ring | light ring + dust wall racing out, 1-6 rings, pebbles hop as the front passes, can be pushed into an oval one way |
| Sky eruption | something lands straight in: a geyser of dirt and rocks shoots up into the sky, plumes at the top, rocks rain back down round it, dust skirt, crater |
| Upheaval crater | the ground pushed out: rings of rock slabs punch up, tilted outward and stacked on each other (up to 5 high), piled higher on one side, sink back after a while |
| Glowing fissure cracks | branching cracks race out, glow from inside (lava / energy / fighter colour), vent light and steam, plates lift along them |
| Explosion: fireball mushroom | white-hot flash, fire ball swells and rises, cools to smoke, stem + rolling cap, dust skirt, embers |
| Explosion: implosion -> detonation | dust, rocks and light streaks sucked into a core, a beat, then it bursts (shell, ground ring, rocks) |
| Explosion: shrapnel burst | shards fly out low and fast with smoke trails, skip / bounce along the ground, spark where they land |
| Explosion: chain blast line | explosions walk out in a line on an uneven beat, each kicking dirt and leaving a small crater |
| Explosion: energy dome | layered cel dome of light, ground ring, rim debris, sparkles, light pillar, scorch |

- **Settings** (every FX): its own numbers (reach, height, count, timing, tilt, stack height ...), Direction (away from the
  hit / all round / fixed angle or wind) + Angle (+ Spread where it fans), colours (this world's ground / dirt / ash / sand /
  snow / soot; glow colours incl. the fighter's own), and Size / Amount / Playback speed / Lasts / **Chaos** (seeded
  randomness: pieces bunch into lobes, timing goes uneven, never two alike; 0 = tidy).
- **World Studio 3D**: section **Impact FX** (on / off, Size and Amount for all, wind direction / speed / gusts, most at once,
  repeat cooldown) ticks which FX each world event fires and how big: ground splat, hard landing, heavy hit, K.O., FX
  impact on the ground, scenery break, knockback slide (the last three on the planet only). Then one section per FX
  (**Impact FX: ...**) with its settings. The view bar's **Click:** menu fires any FX where you click the planet (blown
  away from the camera; **Again** re-rolls it at the same spot); Ground view shows it up close.
- **FX Studio 3D**: section **Ground impact FX** (per action, `action_settings[a].impact3d`): add any FX, its moment (ms),
  where (the target / the fighter / in front / half way, + ahead / side metres along the line fighter -> target), only if
  the action hit (game only), and all the FX's own settings. The preview plays them on the flat floor at their moment
  (scrubbable; each loop = a new roll, **New roll** = now); the timeline stretches to show them out.
- **Game**: on the planet they sit on the flat sim plane and the globe bend wraps them round like everything else; heights
  follow the terrain; craters / scorch marks go into the planet's ground damage (on the flat arena: FX only). Shake and
  flash use the game's own. Per-action impacts play only if that action is still running at their moment.
- **How it is built**: every piece is closed form in its age (ballistic + drag + wind, up to two bounces, landings on the
  terrain worked out at spawn), so FX Studio 3D scrubs it and the game just adds time. Drawn through 12 shared
  InstancedMesh pools (smoke, fire smoke, rocks, slabs, shards, glow, cores, rings, cracks, domes), each with an ink
  shell, so a busy fight stays a handful of draw calls.

## Fixed third-person camera + T-only targeting (Daniel 2026-12-27)

"I want the camera to be permanently placed as a third person perspective of the character ... If the character jumps, the
camera needs to be fixed on the character ... remove all of those camera features where it automatically pulls away".
"If I want to target, I will click T. But if I have not wanted to auto target, do not focus me onto any target otherwise."
"If there's no target that's been selected, there is no homing attack."

- **Camera** (`js/camera.js camStep`): the look point is your fighter (1.25 m over its feet) every frame: jumps, falls, flight,
  water and tunnels included; no follow smoothing, no jump dead zone. Distance / shoulder / fov / pitch curve as before. Only
  you turn it (mouse, right stick, C = behind you); locked on (T) the heading follows the line to the target. Gone: the
  exploring / battle assist, Battle distance, the long-range framing of an opponent on another planet, the K.O. lean, the
  hit punch-in, sight lines moving the camera (they still fade / X-ray), the terrain lift. Ground or rock between your
  fighter and the camera pulls it IN along the same line (`planet.js planetCam` boom, `caveCam` in tunnels); it never rises
  or turns top-down. Action camera shots and Shake strength stay as settings, both off by default (one-time move of saved
  settings, flag `fixedCam`). FX Studio 3D's Game camera preview runs the same fixed camera.
- **Targeting** (`js/combo.js youFree / aimOf`): in Hands-on (and the Wild world) your fighter aims at nobody until you press
  T: it faces the way you move, `aimOf(you)` = null. With no lock: no lunge, no FX Studio 3D movement measured from the
  target (the clip plays where you stand), a free movement plays from you along your facing with its strike steps as
  waits and no boundary / tracking, FX get no target (homing shots fly straight on, aimed along your facing), no tracked
  ultimate, no air pivot / head look at anyone, a parry counter does not snap onto the attacker, a Q / E tag-in takes over
  where you stood, Sueko's Zodiac needs a lock. Hits still land on whoever is really in reach (stand-in hits: in front of
  you only). T in the Wild world locks the creature picked in front of you (nothing near = denied). The AI, Watch and
  Commander aim as before.
- The "Single-player camera" section below is kept as history; where it disagrees, this section wins.

## Single-player camera (Daniel 2026-12-06)

"Instead of focusing on making it a good 2 player experience, I want to focus on making it an amazing 1 player
experience." Research and sources: `v3/CAMERA_RESEARCH.md`. His picks: archive every old camera mode and run only the
single-player camera; the mouse always turns it; the opponent's moves never take the camera; battle distance left to
Claude's call from the research = **pulled back and readable**, with a slider. `js/camera.js`, Settings group "Camera".

- **Your orbit (the base, always yours):** the mouse (click the game to capture the cursor, Esc frees it and pauses) and
  the pad's right stick (S-curve: slow near the middle) turn the camera round your fighter. Pitch -25 .. +60 deg, eased
  off before the limits. **Distance**, height and fov are one curve of the pitch: look up = the camera drops and comes
  in, up to 10 deg wider; look down = it rises and backs off. Over the right shoulder (**Shoulder offset**).
  **Field of view**, **Mouse camera speed**, invert, pad **Camera speed** / invert are settings.
- **Assist** (only after **Auto camera delay** with no camera input; never fights your input; **Auto camera** off = none):
  - Exploring (no opponent within ~22 m, fully off by 40 m): the heading drifts round behind the way you really move
    (measured, so running into a wall does not swing it), at most **Recenter speed**, eased within 45 deg; running toward
    the camera never swings it. The pitch drifts back to level.
  - Battle: the camera pulls back **Battle distance** % farther (plus a little with the gap), the look point leans 30 %
    toward the opponent, and the heading keeps the opponent in a comfortable zone: within 30 deg of straight ahead it is
    left alone, 30 .. 110 deg turns just enough to bring it back to 30 deg (**Battle turn speed**, slower up close, holds
    when you stand on top of each other), further round (you are running away) it does not swing while you move (the
    off-screen arrow shows the opponent) and turns slowly once you stand still. An opponent high above / below tilts the
    pitch toward it.
  - Locked on (T / LT): the heading follows the line to the target at once; mouse left / right is ignored.
  - **C** (pad View) = the camera behind your fighter now (locked on: toward the target).
- **Jumps:** heights under **Jump dead zone** (1.2 m) do not move the camera; higher up it follows softly (0.38 s). Your
  fighter can never lag more than 2.5 m off the look point or 3 m in height. A blink, tag-in or globe wrap (more than 600
  px in a frame) re-frames at once (a cut, not a whip).
- **Moments:** action camera shots play only for **your** fighter's moves (below; **Action camera shots**, **Action shot
  slow-mo**, **Letterbox bars**), skipped if your fighter would be off the screen. Hits keep the punch-in and the smooth
  shake (**Shake strength**). A K.O. leans the look toward the fallen for 1.6 s.
- **Off-screen arrows** (on / off): every opponent out of view is a red arrow on the screen edge pointing at it, bigger
  and brighter while it attacks you.
- **Sight lines** (`js/sightlines.js`, below) still move the camera round trees / pillars, fade what still blocks and
  X-ray hidden fighters. Planet: the globe's top (`planet.js planetAnchor`) is the midpoint of the two fighters up to
  22 m apart and slides onto your fighter by 40 m, so exploring away keeps you on top.
- **Archived** (`archive/camera_modes_2026-12-06/`, not loaded): the four modes (Over the shoulder / Dynamic / Wide /
  Cinematic director), the knockback tracking shot, the sky shot, the steady-camera guard and the destruction shot. The
  sections below that describe them are kept for reference only.

## Knockback tracking shot (Daniel 2026-11-24)

> **Archived 2026-12-06** (single-player camera): no longer runs; code in `archive/camera_modes_2026-12-06/camera.js`.

Over the shoulder and Dynamic camera (`js/camera.js`, `camKnock` / `trackStep`), for either on-field fighter (the
enemy in front or your own): when ONE hit's knockback will carry the fighter at least **Starts at knockback** px
(predicted carry = the added speed / the slide friction: air `GRAV.airFric` when thrown up or airborne, else
`GRAV.groundFric`), the camera makes one continuous move (eased swoop + zoom, no cut) to just behind the fighter,
facing the way it travels, then rides rigidly with it (same speed, so it stays in frame) until it lands and stops
sliding (or **Longest track**), then glides back to the normal shot (which keeps updating underneath). View only:
the sim never reads it. Hit again while tracked = keeps riding. Settings screen group "Knockback tracking shot":
on / off, starts at knockback (px), distance behind, height above, zoom in (% narrower fov), swoop-in time,
glide-back time, longest track, **cooldown** between two shots.

Update (Daniel 2026-11-24): the camera sits **Angle** (45 deg) off straight behind the flight line, on the **Side**
setting's quarter (default Right of the flight line; Left available) (3/4 view; straight behind = the full face of a fighter thrown backwards). It starts the glide back **Ease out
early** (250 ms) before the knockback is predicted to end (`trackLeft`: fall time under stunned gravity + ground slide
down to 220 px/s), leaving from the live chase pose. While it rides, the globe keeps the tracked fighter on top.

Globe wrap (`planet.js planetWrap`): a fighter or shot more than half way round the planet from the anchor is moved once
round (same globe spot, other side), so a far throw keeps flying the same way round instead of appearing to reverse past
the far side; the anchor is the two fighters' midpoint measured the short way round. Training dummies now stay where a
knockback leaves them (they only float back to their placed height); Restart training puts them back.

Golden-ratio framing (Daniel 2026-11-24, setting **Golden-ratio framing**, on by default): while the shot rides, the camera
aims so the flying fighter sits on the top-right crossing of the golden-ratio grid (61.8 % across, 38.2 % down;
`goldenLook`, worked out in drawn space on the planet via `planet.js unbendP`). Off = centred as before. The swoop in /
glide back blend into and out of it.

## Action camera shots (Daniel 2026-11-28)

> **2026-12-06 (single-player camera):** shots play only for YOUR fighter's moves (the opponent's never take the camera),
> only lock-on outranks a `low` shot, and a shot is skipped only if your fighter would be off the screen. FX Studio 3D's
> Game camera preview runs the single-player camera underneath (same framing code, `ACTCAM.soloFrame`).

"Set how the camera will behave when the action is used so that it plays out to the best shot of each effect." Each action
can carry its own camera shot, `action_settings[a].cam3d` in `<name>.fxkit.json`, made in FX Studio 3D section
**Camera shot**. Maths in `js/actcam.js` (shared), played by `js/camera.js` (`actCamStart` from `combat.js startAct`,
`acamStep` / `acamFinish` in `camStep`, `acamSlow` in `main.js`).

- **When:** an on-field fighter starts an action with a shot (your fighter AND the opponent), in every camera mode
  (over the shoulder, Dynamic, Wide, Cinematic). It blends in over **Blend in** (0 = a cut), holds for the action's length
  (or **Length**) + **Hold after**, then glides back over **Blend out** to whatever shot is underneath. Cut short when the
  action is (hit / stun / K.O.).
- **Framing** (a preset fills the sliders, the sliders are what plays). Measured from the line fighter -> target:
  **Around** fighter / target / midpoint, **Angle** (0 = on the fighter's side of the pivot = behind the fighter when it
  is the pivot, 90 = right of the line, 180 = the far side), **Distance**, **Height** above the pivot's feet, **Side**
  (the camera's own right, the over-the-shoulder offset), **Looks at** + **Look height**, **Zoom** (fov; the game's
  normal camera is 56), **Dutch tilt**, **Flip** (never / always / random each use: mirrors angle + side), **Lock the line**
  (taken once at the start, else it follows both fighters). Presets: over the shoulder, over the target's shoulder, side
  on, 3/4 front, close-up face on, low hero, high crane, straight down, on the target (impact), long lens, wide.
- **Movement over the shot:** **Orbit** (deg/s round the pivot), **Push in** (% of the distance by the end; negative pulls
  out), **Rise** (m), **End zoom** (fov, 0 = keep). Eased over the shot.
- **Priority** against the game's own shots: low = yields to lock-on, Cinematic event shots, the knockback tracking shot,
  the sky shot and the K.O.; normal = beats lock-on + Cinematic event shots (ultimate / launch / crash / break); high =
  also beats the tracking + sky shots; always = beats everything. A new action's shot replaces the running one unless the
  running one has a higher priority.
- **Extras** (times in ms from the action's start, on the sim clock): **Slow-mo** (game speed %, for **Slow-mo for** ms of
  screen time), **Shake** (1 = a K.O.'s), **Crash zoom** (fov narrower by %, eases back), **Letterbox bars** while it plays.
- The authored spot is played as set: sight lines don't move it (what blocks still dithers out and the X-ray still shows).
- **FX Studio 3D:** stage button **Game camera** = the preview through the game's single-player camera (2026-12-06):
  behind the fighter, pulled back for the fight, the look leaning toward the dummy, the comfort-zone turn and the focus
  damping, with the game's Settings defaults (framing = `ACTCAM.soloFrame`, the same code `camera.js` runs; the orbit,
  assist and damping are ported into the studio's `gcOrbit`). **Drag** on the stage turns it like the game's mouse
  (the assist takes over again after 1.2 s); **double-click** or **Behind** = the game's C. **Action shot** (this shot
  over it, with its slow-mo slowing the playback, shake, crash zoom, letterbox) and **Hit feel** (the smooth shake +
  punch-in on hits). Off = the free orbit, back where it was, with the shot's camera drawn as a frustum. **Take from
  view** fills angle / distance / height / look height / zoom from the free view at the current frame (side 0, flip off).
  **Watch it** turns the Game camera on and plays. The timeline grows to show the hold + glide out. Not previewed (flat
  floor): the planet, lock-on, the K.O. lean, sight lines, the off-screen arrows, priority, your own changed Settings.

## Sky shot (Daniel 2026-11-28)

> **Archived 2026-12-06** (single-player camera): no longer runs; code in `archive/camera_modes_2026-12-06/camera.js`.

`js/camera.js` (`skyStep` / `skyPose`), Over the shoulder, Dynamic and Cinematic. When one on-field fighter is high in the
sky AND far from the other (height gap >= **Least height gap**, 6 m, and 3D distance >= **Least distance**, 10 m), the
camera goes over the HIGHER fighter's shoulder (**Distance behind** 4 m, **Shoulder offset** 1.3 m on the **Shoulder**
side, **Height above** its chest 1.1 m, **Zoom in** 10 %) and looks down at the lower fighter. It wins over every other
shot (knockback tracking shot, lock-on, Cinematic event / destruction shots, Dynamic cuts); those keep running underneath
so the glide back lands on them.
- In: a gradual pull away that orbits round the high fighter, from where the camera was to behind it (the short way,
  up to 180 deg), pulling out up to **Pull away** (6 m) mid-swing, over **Swing-in time** (1.4 s).
- Out: once the gap or distance stays under **Ends under** (75 %) of its start value for **... for** (350 ms), or the
  on-field pair changes, it glides back to the shot underneath over **Glide-back time** (0.7 s).
- View only: the sim never reads it. Settings screen group "Sky shot".
- Fix (Daniel 2026-11-28, "the character ends up past the camera"): the camera now sits on the 3D line from the low
  fighter through the high one, past it (the high fighter is always between the camera and the target), worked out in
  drawn (globe-bent) space (high up the bend stretched sideways offsets ~2x). `skyKeep` turns the aim toward the high
  fighter if it would sit further off centre than 75 % of the half view.

## Knockback combos + lock-on (Daniel 2026-11-26)

`js/combo.js`, Battle + Training, you and the AI. A fighter still in the stun a landed hit left is **juggled**
(`f.cmbN` = hits in the combo; reset once the stun is over). In `combat.js damage()` (`comboBefore` / `comboAfter`):
- **Redirect:** a hit on a juggled fighter drops its old flight; the new hit's push (direction + strength) replaces
  it. A light hit holds it near you, a heavy / blowback one throws it the new way (launch / spike rules unchanged).
- Every combo hit re-stuns it (light hits too); an airborne target gets an **Air juggle lift** (px/s up).
- **Decay per hit** (12 %): each hit already in the combo cuts damage and stun by that much.
- **Combo cap** (6): that hit still lands, then the target **breaks free**: invulnerable until its stun ends +
  **Break-free guard** (400 ms).
- **Extra reach** (60 %): melee hit reach (`hitResolve`) and the attack reach check (`tryAttack`) on a juggled target.
- **Auto chase** (default OFF): after a hit that knocks the target back, a melee attacker snaps (after **Chase delay**)
  to the spot in front of where it will be, then goes to punish. Off: you chase it yourself (Space is a plain
  fixed dash since 2026-11-29, no longer a catch) or with the lock-on, and the AI chases only through its usual punish snaps.

**Lock-on** (T, your fighter; not in Watch): Battle = the on-field enemy (follows tag-ins), Training =
the dummy nearest when pressed (kept as your target, `trainPickTarget` -> `lockPinTraining`) until released / gone.
While locked: WASD is relative to the line to the target (W in, S out, A / D circle it, `input.js readDir`), the
camera holds the over-the-shoulder shot on it (no Dynamic cuts / Wide; the knockback tracking shot only with
**Tracking shot while locked**), J (and K / L / I for melee kits) out of reach snaps in to it first from up to
**Homing range** px, then the key fires (buffered). A gold ring marks the target. Settings screen groups "Knockback
combos" and "Lock-on".

## Steady camera (Daniel 2026-12-04)

> **Archived 2026-12-06**: replaced by the single-player camera (your orbit can't lose your fighter); code in `archive/camera_modes_2026-12-06/camera.js`.

"The camera is too rocky and makes it extremely difficult to keep track of your character." `js/camera.js`, every camera
mode, Solo (training) + Battle; Settings group **Steady camera**:
- **Keep my fighter in frame** (`camKeepOn`, on): after every shot (Dynamic, Cinematic, knockback tracking, sky, action
  shots) the camera checks your fighter's chest + head sit inside the **Safe zone** (`camSafePct`, 80 % of the half screen).
  Out for 0.2 s -> it glides (0.7 s, smoothstep) back to the steady over-the-shoulder shot and holds it until the shot
  underneath has had your fighter framed for 0.8 s (glide back 1.2 s). A last eased aim turn keeps your fighter in the safe
  zone when even that shot cannot (high in the air over a far-below opponent). Shots known to lose your fighter are not
  started: action camera shots (checked at their start + half way), Cinematic base shots (re-picked, up to 5 tries) and
  event shots (ultimate / launch / break; the K.O. shot is exempt), and the tracking shot on the OPPONENT. When the guard
  takes over in Cinematic, the director moves on to a new shot (a glide) once.
- **Camera smoothing** (`camSmoothMs`, 160 ms): the camera spot / look point follow critically damped (no overshoot, no
  jerk when a fighter starts moving). A Dynamic cut glides ~3x slower for 1.1 s instead of snapping.
- **Turn speed limit** (`camTurnDps`, 150 deg/s): the heading of the line your fighter -> opponent (which the shots are
  built round) turns at most this fast, slower when the two are close, and holds while they stand on top of each other.
- **Shake strength** (`shakePct`, 35 %): shake is a small smooth turn of the view (sine mixes, eased in), no position jolts.
  The hit punch-in eases in too; the Cinematic crash zoom eases in.
- Calmer defaults (saved settings moved once, flag `steadyCam`): Dynamic holds a shot 4.5-8 s and picks only over the
  shoulder / side / wide (no reverse / low); Cinematic shot 3.5-7 s, cut chance 20 %, no overshoot (damping 100 %), crash
  zoom 12 %, crosses the 180-degree line on 5 % of cuts, event shots glide in, glides start soft and the look point follows
  slower, look ahead at most 1.2 m; tracking swoop-in 600 ms / glide back 750 ms; sky glide back 900 ms.

## Cinematic camera + clear sight lines (Daniel 2026-11-26)

> **2026-12-06:** the sight lines live on in `js/sightlines.js` (unchanged). The Cinematic mode below is **archived**
> (`archive/camera_modes_2026-12-06/cinecam.js`, not loaded).

`js/cinecam.js` (archived). Daniel: "fighting in very condensed areas like forests ... rework how the camera captures the battle to
make it more cinematic, and avoid all instances of potentially blocking the view of the battle by environmental objects".

**Sight lines (every camera mode, planet on; Settings group "Sight lines")**
- Sight rays go from the camera to each on-field fighter's feet / chest / head, plus two to the space between them. They
  are tested in drawn (bent) space against the standing pillars, boulders, trees, crystals, columns and buildings near the
  fight, and against the globe. Each item has upright cylinders measured from its mesh (`world3d.js _sightShapes`); a tree
  is a trunk plus its crown, so a low camera can see under the leaves. The game side is `planet.js planetSight`.
- **Move round obstacles** (`sightAdjust`, REMOVED 2026-12-27: the fixed camera never moves for obstacles; kept for history): every 0.1 s the shot's camera spot is also tried swung round the look point
  (up to **Max swing**), raised (up to **Max rise**) and pulled in toward the fighters. The clearest spot wins. Leaving
  the shot as framed costs a little, and so does changing the pick, so it doesn't flicker. The offset eases in, so the
  camera glides round trees.
- **See-through** (`sightFade`): anything that still cuts a sight ray dithers out to **See-through amount**, and so does
  anything within 3 m of the camera (foreground clutter). It comes back once clear. `world3d.js setFade` swaps the item to
  its own material copies that drop pixels in a 4x4 ordered (Bayer) pattern. This is a screen-door dither: the cel look
  stays crisp and it draws after the solid scene.
- **X-ray silhouettes** (`xrayRender`, after the frame): a fighter still hidden by something not faded, or by the planet's
  horizon, is drawn again where it is behind, as a flat silhouette (P1 cyan, P2 red, **X-ray strength**). It uses depth
  test "greater", camera layers 1 / 2 and an override material.

**Cinematic mode** (Settings "Camera" = Cinematic, or C in game; Settings group "Cinematic camera"; lock-on still takes
over with its own shot)
- **Director**: base shots are two-shot 3/4, over the shoulder (either fighter), low hero angle, high crane, slow orbit,
  long-lens telephoto (squeezes the forest together) and wide. The pick depends on distance and the fight director's phase
  (more low shots / orbits in a burst), never repeats the last shot, and each shot is held a random time between
  **Shortest shot** and **Longest shot** (x0.55 in a burst, x0.8 in build). 180-degree rule: the camera stays on one side
  of the line between the fighters and crosses only on a cut (15 % of cuts). Each shot drifts (dolly / truck). A shot
  change is a hard cut **Cut chance** of the time, otherwise a glide on the rig.
- **Event shots** (on / off): ultimate = low hero shot on the caster pushing in with a dutch tilt (1.9 s). Launch / spike =
  a crane on the thrown fighter (1.4 s, glides in). K.O. = slow low orbit on the fallen (2.6 s). Heavy hits = **Crash
  zoom** (fov punch that springs back, plus a small roll kick). Priority: K.O. > ultimate > destruction > launch. The
  knockback tracking shot also runs in this mode and glides back to the cinematic shot's fov (`camBaseFov`).
- **Destruction shots**: a tree / pillar / scenery piece at least **Least height** tall that breaks within 12 m of a
  fighter cuts to a shot of the break with that fighter in frame (**Break shot length**), plus **Break slow-mo** of the
  sim. More breaks during it stretch it a little, so a chain through a grove reads as one shot. **Break shot cooldown**
  sets the least time between two. Hook: `world3d.js breakItem -> world.onBreak -> camBreak`.
- **Spring dolly rig**: the camera spot, look point and fov ride damped springs (**Camera weight** = stiffness,
  **Overshoot damping** below 100 % = a small settle). The look point leads the fighters by **Look ahead** of their
  movement. Shots on one fighter keep up with it (stiffer springs).
- **Composed framing**: the fighters sit off centre with lead room the way they move (up to 30 % of the half frame at
  **Composed framing** 100 %, less when they are far apart), a touch above centre, plus a **Dutch tilt** on intense moments.
- View only, except the destruction shot's slow-mo (the same `slowmo` the K.O. uses).
- Not covered: the flat arena (planet off) has no sight-line handling; ground damage (crater lips) is not in the sight
  model, so low shots stay at least 0.75 m up.

## Clashes + beam struggles (Daniel 2026-12-03)

`js/clash3d.js`, Battle + Training ("fight back" dummies), you and the AI. Settings group **Clashes** (each kind its own toggle).

- **Melee lock**: two fighters' body-bound hit moments (`hittime.js htNext`) due within *Melee timing window* (110 ms) of each other, both in reach -> the blades lock: both actions hold (clock, FX lane, .glb clip, 3D movement), both bodies are pinned and untouchable (`combat.js damage` / `actLocked`), sparks grind at the contact point. A white flash comes 350-800 ms later (random). Press **J or parry** on it: your reaction races the AI's (*AI reaction* 240 +- 90 ms). Too early = you lose. Commander: your AI answers if you don't. AI vs AI: action weight (normal 1, specials 2, ultimate 3) + momentum + a roll. Winner: its action resumes and its strike lands, a parry counter window opens. Loser: its live FX are cut, staggered 700 ms, pushed back, + the perfect-parry share of its stagger bar. Too close to call = STALEMATE (both thrown back).
- **Slash FX**: two damaging non-travelling FX of the two fighters touching in 3D -> the same lock at the touching point.
- **Shots**: two damaging travelling FX (or stand-in shots) meeting: within 25 % damage both burst, else the weaker bursts and the stronger flies on.
- **Beam struggle**: two beams (held or travelling) of the two fighters meeting head on. Both fighters hold; each beam is cut at a contact point (`inst.cap`, a travelling beam stops with its tail in place). Mash **left click** (4 % per press); the AI pushes at 6 presses/s (more with HP / momentum); the beam with more damage drifts it slowly. A meter shows the contact point (your colour on the left). Reaching the other fighter = OVERWHELMED: their beam is swallowed, yours runs on into them (a travelling one flies on from the contact point) + 12 % of their max HP, a launch, stagger. Time limit 6 s (the side ahead wins).
- One clash at a time, *Time between clashes* 3.5 s (shots excepted). Results: Clashes won.
- Note: beams lie on FX cards placed by the camera / `fx3d` plane, so whether two beams meet in 3D depends on how they are laid out (Puck's special vs Puck's special met head on in a test; Puck's ultimate and Thear's sky beam point up and never struggle).

## Energy meter (Daniel 2026-12-03)

`js/energy.js`, Battle + Training, you and the AI. Each fighter has its own meter (`f.en`, 100 units = one bar, Settings
*Bars* 3), drawn under the stagger bar (segments, white when full). Settings group **Energy** (every number below).

- **Earn:** landed hits by weight (light 3 / medium 5 / heavy 8 / blowback 12, x1.5 in a juggle combo or a parry counter, a
  held beam's repeat hits x0.2), damage taken (0.6 per 1 % of max HP lost), skill moments (perfect parry, perfect snap, clash
  win: +35, through `stagger.js stgPerfect`), a trickle (1.5 / s).
- **EX special** (1 bar): **Shift + Ctrl + left click / Shift+L** (pad: hold R3 + Y / RB). Plays the character's own `attack_special_ex` /
  `attack_special_2_ex` (new optional RIG_SPEC actions, made in Rig Forge 3D / FX Studio 3D like any action; key-only, never
  auto-triggered), else the plain special **boosted**: 140 % damage, armour (medium hits do not interrupt it), a burst in its
  colour, "EX". Ignores the key's cooldown (the meter pays), then restarts it.
- **Ultimate** = a **full meter**, which it empties; its own cooldown is ignored. The AI still needs its conditions too. The wheel click
  on the HUD fills with the meter.
- **Flash cancel** (1 bar): **Shift+Space** (pad: R3 + B). Cuts your current move or dash at once (uninterruptible time too; not
  an ultimate or a transformation), 220 ms time-slow, a flash; chain straight into anything.
- **Break free** (1 bar): **Shift+Space while in hit-stun** (not while dazed). The stun ends, invulnerable 450 ms, enemies within
  320 px are pushed away and staggered.
- **AI:** EX on a special when it can keep a bar after or the target is open (50 %); flash cancels a landed normal into a punish
  when it holds two bars; breaks free from a combo of 3+ hits; ultimate when full and its conditions hold.
- Results: EX · flash cancels · break frees. Energy off = ultimates back on their cooldowns.

## Team chain attack (Daniel 2026-12-04)

`js/chain3d.js`, Battle only (not Training), you and the AI (battle overhaul idea #2).
- **Start:** every break a fighter causes (`stagger.js stgBreak` -> `chainBreak`: the enemy's stagger bar fills, it is dazed),
  if it has a standing bench partner. Time slows (the global slow-mo, x0.35) and the prompt shows the two partners as cards
  (Q / E = the tag keys, same order; pad D-pad left / right) with a timer (`chainWindowMs`, 2 s real time).
- **Cut-in:** the picked partner appears beside the target (a new angle each time, never the same side twice) and blinks in,
  then plays its **`chain_attack`** action (new optional RIG_SPEC action, group tag; Rig Forge 3D's list; fallback clip
  `switch_in`), else its `switch_in`, else the stand-in cut-in slash. Its hits deal `chainDmgPct` % (on top of the dazed
  bonus). When the action ends (or `chainStrikeMaxMs`), the partner LEAVES (back to the bench) and the fighter that broke the
  target blinks back in. Keys are ignored while your partner strikes; no tagging while any chain runs.
- **Length:** up to `chainMax` (2) cut-ins, each partner once. Then the **finisher** prompt: wheel click = the ultimate (needs a full
  energy meter as always; `stgFinisher` makes it a FINISHER on the dazed target). No full meter = the chain ends after the
  last cut-in.
- **No pick in time:** the chain ends, the daze runs on. The target's daze is held while the chain runs (it resumes with the
  time it had left at the break).
- **AI** (the enemy, and your team in Watch): picks after `chainAiReactMs` (+-), the healthiest partner first; finishes when
  its meter is full. Commander / Hands-on: you pick.
- Hooks: `stagger.js stgBreak`, `main.js` (`chainTick` after the fighters, AI tagging skipped while `CHAIN`, `clearAll` ->
  `chainClear`, results row "Chain cut-ins · finishers"), `input.js` (`chainKey` for Q / E, `chainHold`), `combat.js damage`
  (`chainDmgMul`), `realkits.js` (`k.chainAtk`), `conds3d.js` NONTRIG, `glbody.js` + FX Studio 3D fallback
  `chain_attack` -> `switch_in`, `css/game.css` `#chainbox`. Settings group "Chain attack" (`chainOn`, `chainMax`,
  `chainWindowMs`, `chainDmgPct`, `chainStrikeMaxMs`, `chainAiReactMs`); Controls screen (Q / E line).

## Weapon swaps inside a clip (Daniel 2026-12-05, Blademaster)

A character's .glb scene extras `pb_body.wset` = {id: weapons3d cfg (shape, len, w ...)} and `pb_body.swaps` =
{clip: [[t s, id], ...]}. While that clip plays, `glbody.js glbSwap` (after the mixer update) gives the right hand the
weapon of the last swap at or before the clip time; any other clip / state = `pb_body.weapons.R`. The weapon is rebuilt
(`pbwAttach`) only when the id changes. Game only (Rig Forge 3D / FX Studio 3D show `weapons.R`).

`pb_body.wrest` = the resting weapon's id (clips without a swap list hold it). A change of weapon while playing
(also back to the resting one) materialises: the new weapon grows out of the fist along its length in `GLB_SWAP_S`
(0.14 s) with a white-hot flash that cools to the blade's own glow.

Blademaster clips are stitched from the imported packs by `v3/tools/blademaster/gen_blademaster.py`: STRINGS = pack
segments per action; seams by pose + velocity match (wind-up and follow-through kept), 0.14-0.26 s cross-fade; then a
style pass (retime: dead time cut, snap into strikes, follow-through lingers; the opening iai's held coil and push;
chest coil / crunch / whip on strikes; hips sunk into every grounded strike / held lunge on leg IK; a 360 deg twirl
through every swap; one target line for the whole string) and a physics clean-up (hinges, blade out of the body, feet out of the floor); clips
split at the seams so each starts on the last one's end pose; key poses via keyreduce. LOCO adds its own idle / run.
`v3/tools/blademaster/make_kit.py` writes the game kit (swing slash per normal in the held weapon's colour).
Review: `bash v3/tools/blademaster/review/go.sh <tag> [action,action,...]` (default: the normal string).

## Weapon variants, stance actions, rise clips, carry (Daniel 2026-12-05, Blademaster's attack_special)

- **Weapon variants** (`stance.js wvPick`): `action_settings[a].by_weapon` = {weapon id: action} on a slot action
  (attack_special / attack_special_2 / ultimate). `realkits.js` builds them into `def.wvar`; `startAct` plays the
  variant of the weapon the body holds right then (`glbSwap`'s `G.wid` = the weapon of the clip playing, so K during
  the string's greatsword = the greatsword version; once back on the resting weapon = the plain action). Cooldown,
  conditions and key stay the slot's.
- **Stance actions** (`stance.js`, `action_settings[a].stance3d` = {on, at_s, max_ms, min_ms, counter, counter_px,
  lunge_px, close_px, ai_px}): the action plays to its guard frame (`at_s`; -1 = the body's `pb_body.stance[clip]`) and
  stands there (clip, FX lane and movement held like a hold.js charge) with the parry window (parry.js) held open as
  PERFECT: your fighter while the key that started it is down, the AI while an enemy is within `ai_px`; at least
  `min_ms`, at most `max_ms`; then the rest of the clip plays. A hit parried in it (melee or FX) by an attacker within
  `counter_px` staggers the attacker and cuts into the `counter` action (closes to `close_px` of it, up to `lunge_px`;
  armoured: only a blowback-weight hit cuts it); the window stays perfect `STANCE_SAFE_MS` (0.3 s) into the counter so
  the parried FX's re-tries are turned too. Farther shots are only turned.
- **Rise clips** (`glbody.js glbPrepRM` + `glbRiseStep`, called from `gravity.js groundAltitude`): a clip named in
  `pb_body.rise` has its hips' lift above the first frame taken out of the clip; while its action plays the fighter's
  real altitude `f.z` follows it (its vertical speed kept), so the body is really airborne and gravity carries the arc on
  after the action (Blademaster's nodachi launcher: launch + jump chase).
- **Swing slash knockback angle**: `swing3d.kb_elev_deg` / `kb_angle_deg` tip / turn the hit's push (FX Studio 3D
  "Knocked up" / "Knocked turn"); 60-75 = a launcher.
- **Carry** (`fxlive.js carry*`): per effect `carry` = {on, max_m, front_m, drop_ms, slam_dmg}. An enemy the travelling
  effect hits rides just in front of its head (stunned, dust), and is dropped (knocked down `drop_ms`) where the effect
  ends or after `max_m` from where it caught; the arena edge or a planet pillar / tree / wall in the way = slammed
  (`slam_dmg`, breakables hit, dropped there). The effect's lane stops re-aiming at the target once it carries
  (`lane.noAim`), so it keeps the line it was thrown on. by_weapon / stance3d / carry have no FX Studio 3D UI yet
  (edit the JSON or `make_kit.py`).

## Tracked ultimate (Daniel 2026-12-05, Blademaster's katana -> nodachi -> greatsword ultimate)
- An action whose FX Studio 3D settings carry `track3d` (`v3/js/ult3d.js`, Solo + Battle). Its clip is baked IN PLACE;
  `track3d` holds the movement and the beats (built by `v3/tools/blademaster/gen_blademaster.py ult_clip` into the .glb's
  `pb_body.track3d`, copied by `make_kit.py`): `x` / `z` / `alt` per clip frame (`fps`; metres, clip frame: +Z toward the
  target, +X the body's left, origin = his hips at the start; alt = feet above the floor), `tx` / `tz` = the target in
  that frame, `flash` [t0, t1] s, `blinks` [s], `phases` [{t0, t1, hit, weapon, damage, knockback, elev}], `hold`
  {keys [[s, m]], release}, `burst` {t, damage, radius_m}, `range_m` (14).
- Movement (fxlive.js mv3Start -> ut3Start, mv3Step): before the flash the path hangs off where he started, after it off
  the target (blended across the flash), so the flash covers any gap; forward = start -> target at the start, the clip
  carries its own turns; blinks = ghost + ring. Gravity / root motion / drift are off while it plays (f.mv3).
- Held target (`f.held`, ult3d.js ut3Held from fighter.js updFighter / training.js updDummy): from the flash it is pinned
  where it stood, stunned, no knockback; after the knock-up lifted along `hold.keys` (eases out at the top, slight bob);
  released at the burst.
- Beats: each phase's damage lands at its `hit` time on the main target + any enemy within 2 m of it (unblockable; no
  combo decay on the main target; others are thrown along / tipped up by `elev`). Direct, not through the swing slash:
  a flash step moves the hand > 1.2 m a tick, which ends a swing stroke (fx3d.js SWING_JUMP_M). Burst at `burst.t`: the
  main target + anyone within `radius_m`, a heavy hit thrown down a little away from him.
- He is invulnerable for the whole action (combat.js damage / stun return early); no team chain (chain3d.js) opens off
  it. Range: `trigger_dist` max 14 m (AI) + `ut3InRange` in useSkill (your key press too).
- Swing slash phases (fx3d.js, also FX Studio 3D's preview): `swing3d.phases` = [{start_frame, end_frame, + swing
  settings: color, color_l, damage, knockback, kb_elev_deg, w_max_m ...}]; with phases the slash is live only inside one,
  with its settings over the action's, each phase its own hitbox. Blademaster's ultimate uses them to draw (hits off).
- Weapon id `none` in `pb_body.swaps` = an empty hand (glbody.js glbSwap; the ultimate's summon).
- FX (`v3/js/ult3dfx.js`, game only, Daniel 2026-12-05 step 2), all keyed to `track3d` (gen_blademaster.py):
  `summon` [[s, weapon]] = LIGHT BLADES (his Kingdom Hearts keyblade reference: glint, a white-hot bar of light with a
  yellow-tinted edge, halo ring + wisps, the sword forms inside, glints run up it) that then float behind his right
  shoulder (UFX_SLOT: katana left, greatsword middle, nodachi right; they follow his hips, bobbing); `draws` = the weapon
  in hand returns to light, its floating copy fades, the new one forms in the fist (inside glbSwap's materialise);
  per beat a cross-glint on the blade tip ~3 ticks before the hit + a small bloom on contact (the hit-stop / flash come
  from damage()); `flashes` = light streak + after-images along each flash step; `dive` {hit, land} = a streak straight
  down, then crater + shock rings + dust + cracks on the landing frame; `burst.t` = screen slashes with an IMPACT FRAME
  (one inverted, high-contrast frame of the game canvas while black cuts strike through the target, then the cuts in the
  three weapon colours with white-hot cores fade over ~0.5 s; a 2D canvas `#ufxSlash` over the game); `shots` [[s,
  cam3d]] = camera shots on the big beats, played in turn through camera.js actCamStart (priority always). The held
  main target gets no push from the beats (no LAUNCH / SPIKE); after the burst it drops beside him (no GROUND SPLAT).

## Starlines: Sueko's signature mechanic (2026-12-12)
- Runtime `v3/js/starline3d.js` (game only), settings `<name>.fxkit.json` top-level `starlines3d` (STAR_DEF: life_ms 6500,
  max_lines 3, min_len_m 2.5, max_len_m 26, width_m 1.1, cross_m 2.0, nova_m 2.2, dmg 34, nova_dmg 40, cage_dmg 55,
  cage_stun_ms 900, empty_dmg 18, empty_m 4.5, color, cut) -> kit `k.star` (realkits.js `starCfg`).
- Drawing: an action with `action_settings[a].starline3d.draw` (kit `k.starDraw`) lays a line while its FX beam is out:
  tail fixed where the beam left the palm, aimed along the beam (or through the spot the beam last struck a foe,
  `inst._starHit` from fxlive.js fxHit, so two connecting beams cross at the target), length = the head's reach (cap
  max_len_m), committed when the beam ends (shorter than min_len_m = dropped). Oldest dies past max_lines; each lasts
  life_ms (blinks its last second). Fire from the air for slanted lines.
- Igniting: `starline3d.ignite_ms` on an action (Starfall) primes every line at the start (white, shivering, glint
  sound = the tell) and detonates them at ignite_ms: a foe touching a line (body segment within width_m) takes dmg per
  line (max 2); within nova_m of a crossing (lines within cross_m) + nova_dmg and a launch; inside the ground-plan triangle
  of 3 lines + cage_dmg and a cage_stun_ms stagger (CONSTELLATION). No lines = a small nova round him (empty_dmg within
  empty_m) that pushes rushers off. `starline3d.zodiac` {at_ms, side_m, ext_m} (ultimate) drops 3 primed lines in a
  triangle round the target (corners crossing) at at_ms. hittime.js plans ignite_ms as the hit (tell ring / AI parry).
- Counterplay: the action cut before ignite_ms (hit, stun) = FIZZLE, the lines stay unprimed; a foe in a snap / dash
  (i-frames) touching a line CUTS it (one cut side breaks the cage); parry / block work on the ignition hit.
- Condition `starlines` (conds3d.js, group 3D): count of his lines, optional near_m = the target within that of one.
- Sueko's kit is written by `v3/tools/sueko/make_kit.py` (clip lengths + release times read from
  `v3/tools/sueko/packs/report.json`). His clips come from the Paragon packs: `v3/tools/sueko/gen_sueko_packs.py`
  (`SUEKO_MOVES`: per action the theory, the hero clips stitched with Blademaster's seam search, a piecewise time warp,
  loops closed, feet kept above the floor, key-reduced; a segment marked `"air"` is put on Muriel's levitating lower
  body with the torso's world facing kept) writes them into `Sueko.glb` and lists them in `pb_body.packs`,
  which `retarget2d.py` keeps on a rebuild. Pick clips with `v3/tools/sueko/packs/peek.py out.png Hero:clip ...` (stick
  sheets); review renders `bash v3/tools/sueko/packs/review.sh <clip> <tag>` (full mesh, side / 3/4 / front).
- Sky fighters: fxkit `flight.hover_m` (m) = the lowest height a flying fighter settles at (realkits `k.hoverM`,
  fighter.js updAltitude: the wanted height never goes below it); Sueko 1.6.


## Collected art assets: environment kits, FX textures, base characters (2026-12-13)

Free, shareable (**CC0**) assets for V3 arenas, effects and fighters. The environment kits now dress the planets
(next section); the FX textures and base characters are not wired in yet. Sources, authors and licences: the `CREDITS.md` in each folder.

- **`v3/assets/env/<kit>.glb`** (46 MB): one .glb per pack, one top-level node per prop named after the source model,
  at the origin, shared textures stored once. Kits: `stylized_nature` (68: trees, rocks, flowers, paths),
  `fantasy_props` (94: banners, braziers, crates, potions, weapon stands), `medieval_village` (176: walls, roofs,
  stairs, windows), `scifi` (189: walls, platforms, columns, props, decals), `downtown_city` (153: brick buildings,
  roads, rooftops, street props), `polyhaven_rocks` (13: moon rocks, rock faces, statue, lantern). Load with
  `GLTFLoader` and take a prop with `gltf.scene.getObjectByName('<name>').clone()`. Vertex data is quantized
  (KHR_mesh_quantization, no decoder needed).
- **`v3/assets/fx/<pack>/`** (19 MB): Kenney Particle Pack + Smoke (single PNGs, mostly white = tintable), and
  OpenGameArt sets packed as **flipbooks** (grid PNG + `index.json` with frames / cols / rows / frame size): slash
  shapes, weapon-slash swings, earth impact, blue ring, plasma / electric, volumetric explosions / flames / rings /
  shockwaves, summoning circles, charge, explosion atlas.
- **`characters/bases/`** (34 MB): Quaternius Universal Base Characters (male / female bodies, hairstyles,
  eyebrows, light / dark skins) and Modular Character Outfits - Fantasy (4 outfits + 26 parts), all on one shared
  Unreal-style skeleton. To play V3 clips on them, rename the bones to the Mixamo names and retarget the rest pose
  (mapping in `characters/bases/CREDITS.md`).
- Tools: `v3/tools/itch_free.py` (downloads ONLY the free tier of a $0 "name your own price" itch.io page, refuses
  paid pages), `v3/tools/assets_kit.mjs` (merge a folder of glTF props into one kit), `v3/tools/assets_fx.py`
  (flipbooks + index).

## Baked kits + planet presets (2026-12-13)

Light, textured art that does not look low poly: real photo-scanned bark / leaf / grass textures (CC0 Poly Haven /
ambientCG) on procedural trees, flowers and city blocks, alpha-cut leaves, vertex-colour ambient occlusion, WebP
textures and quantized meshes (each kit 2.6-5.3 MB). Baked by `v3/tools/assets_bake.mjs` (@threenative/procedural-environment,
MIT) and merged by `assets_kit.mjs`; credits in `v3/assets/env/CREDITS.md`.

- **New Environment kit themes** (World Studio 3D, section "Environment kits", per planet): **Sakura garden** (sakura,
  maple, ginkgo, bamboo, giant sakura / ginkgo, 11 flowers and grasses), **Jungle** (kapok, jacaranda, araucaria, palms,
  banana, giant baobab, ferns, reeds), **Desert dunes** (acacia, saguaro, joshua tree, fan palm, agave, dry grasses),
  **Metropolis** (3 skyscrapers, offices, apartments, stores, rowhouses, warehouse, street lamps / shelters / hydrants ...).
  Same triangle budget and toon + ink look as the other kits.
- **Wind sway (%)** (kits section): grass, flowers and leaves of the kit art sway in the wind, done in the vertex shader
  (free on the CPU). 0 = still.
- **Planet preset… menu** (World Studio 3D toolbar, list in `v3/js/planetpresets.js`): 8 ready-made tiny-planet battle
  worlds - Sakura Shrine, Neon Metropolis, Jungle Archipelago, Desert Colossus, Crystal Moon (low gravity), Lava Forge,
  Frozen Peaks, Duel Garden (one small planet). A preset only changes what it lists (planet, system, kits, terrain,
  water, scenery, cover, sky, atmosphere); impact FX, cleaves and destructibles stay yours. Pick one, tweak, Save.
  To add one, copy an entry in `planetpresets.js` (keys = the section / field ids in world3d.js).

## Landforms: mountain / valley / hill forms (2026-12-13)

World Studio 3D, section "Mountains & valleys". Each form is a recipe that builds the shape out of the same terrain
pieces (round blobs, plus new ridge and carve strips along a path). The classic forms are the defaults, and they give
exactly the same worlds as before.

- **Mountain form.**
  - *Peaks (classic)*: a main peak with a few shoulders.
  - *Great mountains*: a big massif (a wide skirt, a body and a summit stacked up) with 3-5 ridges running down its sides.
    Its radius is always at least twice its height, so even a 40 m mountain has slopes you can climb terrace by terrace
    and never turns into a spike.
  - *Mountain ranges*: a chain of 4-6 peaks joined by a ridge.
- **Height spread (%)**: each mountain is this much above or below Mountain height, at random.
- **Mountain placement.**
  - *Scattered*: anywhere.
  - *Ring round the start*: an arena bowl. Ranges follow the ring, so they wall the fight in.
  - *Far side*: on the other half of the planet, rising over the horizon as a backdrop.
- **Mountains no closer than / no further than (m)**: a distance band from the start spot.
- **Valley form.** *Hollows (classic, lakes fill them)* or *Gorges*. A gorge is a deep narrow channel cut from inside a
  mountain, through the nearest other mountain and out to the plain. **Gorge exits** (1-4) sets how many ways out it
  has; each exit ramps back up to the plain. **Gorge width**: the flat floor is about 40 % of it, the rest is steep wall.
  Gorges are carved after everything else, so they cut straight through mountains. A sea fills them; lakes do not.
- **Hill form.** *Bumps & dips (classic)* or *Rounded hills*: 3 stacked layers each, so every hill is a smooth dome
  from its top to its foot. **Hill radius** sets their size; 3-8 m tall looks best.
- Big mountains and the camera: the camera's sight-line swing (`sightlines.js`) already looks past terrain in the way.
  Great mountains on the far side, or round the start with Mountains no closer than set, keep the fight itself open.
- The planet presets use these forms: Desert Colossus (great mountains with gorges), Lava Forge (a ring of ranges with
  gorges out), Frozen Peaks (great mountains), Jungle Archipelago (ranges), Sakura Shrine and Duel Garden (rounded hills).

## Landscape composer: cohesive environments (2026-12-14)

`v3/js/landscape.js` (loaded before world3d.js in the game and World Studio 3D). World Studio 3D, section "Mountains &
valleys", tick **Cohesive landscape**. It is off by default, so older worlds are unchanged.

- **Links.** After the mountains, valleys and hills are placed, each one can grow features that tie it to its
  neighbours. There are 12 links per kind, all built from the terrain's three pieces: round blobs, ridge strips and
  carve strips. Carves are applied last, so they cut through anything.
  - **Mountains:** foothills, twin peak (saddle ridge), satellite peaks, spur range, crater (volcano, crater lake),
    cleft pass, shoulder lake, moat valley, flat top (mesa), hill stairs, ridge bridge to the nearest mountain,
    horseshoe (a ridge of peaks round a sunk basin).
  - **Valleys:** mountain pass (cut through the saddle between the two nearest mountains), river run (from a mountain
    foot over the plain), fork, lake basin, hill banks, canyon rims, ring valley (round the nearest mountain),
    switchbacks, confluence (joins the nearest valley), waterfall steps into a pool, sinkhole, delta with islets.
  - **Hill groups:** cluster, rolling chain, mountain skirt, valley bank, stairway towards a mountain, amphitheatre
    (a ring of hills round a sunk floor), twin domes, flat-top hill, crater hill, islets in a pond, drumlins,
    arena rim round the start clearing.
  - Basins, craters, moats and pools join the lake list, so Water's lake chance fills them.
  - Links are sized from their mountain but capped to a share of the planet, so a great mountain stays the
    centrepiece.
- **Landscape style:** ready-made sets of links. *Balanced* (all of them), *Alpine*, *Canyonlands*, *Volcanic*,
  *Rolling country*, *Lakeland*, *Fortress arena*, or *Custom* (the three tick lists; hover a chip for what it does).
  **Linked features (%)**, **Links each** (1-3) and **Hill groups** set how much is added.
- **Scenery follows the land** (zones). The ground is read back as peak / high / mountain foot / plain / valley floor /
  shore, and placement follows it:
  - trees grow at mountain feet, in valleys and along shores, rarely on peaks;
  - rocks gather at cliff feet and on peaks;
  - crystals sit on peaks and in gorges;
  - buildings go on the plains;
  - grass covers the low ground.
  The weights are the `WANT` table in landscape.js.
- **Cost:** about double the world build time (a one-off when the world loads), nothing per frame beyond a few more
  terrain pieces.
- The planet presets now each use a style: Sakura Shrine = Lakeland, Jungle Archipelago = Rolling, Desert Colossus =
  Canyonlands, Crystal Moon and Lava Forge = Volcanic, Frozen Peaks = Alpine, Duel Garden = Fortress arena.

## Regions: towns, farms, swamps, deserts, caves (2026-12-14)

`v3/js/regions.js` (loaded before `world3d.js` in the game and World Studio 3D). Turn on with **Regions** in World Studio 3D, or pick the **Heartland** preset, which has one of each. Regions are whole places, each laid out to its own plan. The terrain planner shapes the ground under them first, then they are built after the ground.

- **Urban** (`urban`, `urban_size_m`, `urban_style` auto/city/village, `cars_pct`): the ground is levelled, then a street grid is laid.
  - **City:** asphalt with lane marks, sidewalks that break at the crossings, and a statue plaza in the middle block. Towers stand near the centre, with offices, apartments and then shops and low buildings towards the edge, every building facing its street. Lamps, hydrants, bins, shelters and street trees line the kerbs. Cars (Kenney Car Kit) park along the kerbs and a few stop in the lanes; they are solid and can be smashed. One crossing has road works with cones.
  - **Village:** dirt lanes, village-kit houses with yards, village greens and a well.
- **Rural** (`rural`, `rural_size_m`, `wheat_pct`): the ground is levelled into a patchwork of fields between dirt tracks.
  - Fields hold wheat that sways in the wind, crop rows or ploughed soil.
  - Every field has a post-and-rail fence, with a gate on the side facing the farmyard.
  - The yard holds a barn, silo, farmhouse, tractor, hay bales and crates, with hedgerow trees round the edge.
- **Swamp** (`swamp`, `swamp_size_m`): a wide basin under murky water that is always filled, dotted with islets. Trees stand in the shallows; reeds, lily pads, fallen logs and mushrooms fill it out. It needs Water turned on.
- **Desert** (`desert`, `desert_size_m`, `dune_height_m`): open sand with rows of soft dunes across the wind and no terrace steps. Cacti, joshua trees, agave, dry grass and boulders are scattered over it.
- **Caves** (`caves`, `cave_depth_m`): a tunnel cut into one of the biggest mountains (at least 8 m tall) slopes down into a cavern under it. The mountain above becomes a rock roof that dithers see-through while the fight is inside. Inside are stalagmites, stalactites and glowing crystals, with boulders flanking the mouth.

**How regions fit with everything else:**
- Each region keeps the planet's loose scenery to what suits it (`Regions.allow`): no stray rocks or trees on roads or fields, no trees in the desert, reeds rather than stones in the swamp.
- Each region paints the ground under it (`Regions.tint`): paving, packed dirt, farmland, sand, mud, dark cave rock.
- Regions are spaced apart and stay off mountains where possible. A cave keeps its mountain, and the open ground in front of its mouth, free.
- `start_in` puts the fight's start inside the first town, farm or desert.
- Art comes from the env kits. Hand-made stand-ins are used while a kit loads, and the world rebuilds once the kit arrives. The game preloads the kits that its regions need.
- Presets with regions: Heartland (all five), Neon Metropolis (city), Sakura Shrine (village plus farm), Desert Colossus (deserts plus caves) and Frozen Peaks (cave). Applying any other preset turns regions off.

## Destruction: structures and cave-ins (Daniel 2026-12-25)

`v3/js/destruct3d.js` (loaded right after `world3d.js` in the game, World Studio 3D and Interaction Studio 3D). Every
structure breaks; only landscape (mountains, the ground) stays, and even mountains cave in where they have caves.
World Studio 3D sections **Structures: destruction** and **Cave collapse**.

- **What counts as a structure:** every item of the group `buildings` (houses, city blocks, rooms, pads, barns, silos,
  farmhouses, the plaza statue, grand trees, rock faces, and every new asset). The rock boulders of deserts and cave mouths
  are breakable scenery now too.
- **Placeholders.** A building that is one solid block (not built from modules, not plant or stone) is a drafting
  placeholder: the town / metro solid blocks (used only when the city kit is missing), solid imported parts. They are
  left out of generated worlds. Tick **Placeholder buildings (drafting only)** to bring them back; they break like
  everything else. Kit builds made of modules (village houses and towers, city blocks and towers, sci-fi rooms / pads,
  ruins, colonnades) and natural pieces (grand trees, rock faces) are kept and break module by module. An item can force
  it with `placeholder: true / false` in its options.
- **How a structure breaks** (lazily set up on its first hit, so worlds build as fast as before):
  - its box is split into cells (`cell_m` wide; cells no piece reaches, like the air under a roof, are empty and don't count; one row per ~3 m floor, at most 8 x 10 x 8), each with HP from its material
    class (`it.mat`: wood 45, brick 70, stone 85, concrete 100, metal 130, glass 12, plant 40) x `strength_pct`;
  - a hit damages the cells round its hit point (the side facing the hit at body height, or the exact point a World Studio
    click gives), depth counting double so it bites into the face it lands on; a hole already there passes the hit on to
    the nearest face still standing;
  - small pieces (village wall modules, posts, roof tiles) belong to a cell and fly off themselves when it breaks; big single
    meshes (a city block, a barn) and merged structures (the asset side's `EnvKits.mergeStructure`: attribute `pbMod` + group
    `userData.pbModules`, each module in the cell its box centre falls in) are cut in the shader: a tiny alive table per structure, a jagged blocky edge with a dark band, dark
    backfaces (Frostbite 2's destruction masks). Only the hit structure's materials are cloned; their own hooks (wind, ink)
    are kept, and the camera see-through fade keeps the cut;
  - support is a flood fill from the ground row: up from a supported cell, sideways only into a cell with two supported
    neighbours (a span). Unsupported cells fall, and the rubble lands on whoever is under it;
  - below `collapse_pct` % of the cells (or `ground_pct` % of the ground floor) it comes down in stages over `collapse_s`:
    a shake with dust from the cracks, a lean of `lean_deg` toward the side that lost its support, a sink that speeds up
    under gravity behind a rising dust skirt; then a low rubble pile (`rubble_pct` % of its height) blocks like a low wall,
    can be jumped onto and blasted away;
  - collider columns shrink to the highest cell left over them, and go once their ground cell is broken, so fighters walk
    through a hole (under what still spans over it) and onto a stump;
  - a thrown fighter at least `break_speed` fast smashes through a wall and keeps 70 % speed; slower = WALL SPLAT (`splat`);
  - debris: one shared chunk and one shared puff shape per world, `debris_max` pieces at most (puffs 48).
- **Falling rock on fighters** (`rock_hits`, planet.js `planetHazard`): *Hurts and pushes clear* (default, `rock_damage`,
  `push_px_s`), *Hurts only*, *Hurts and pins* (`trap_ms`), *Harmless*. Falling floors deal half.
- **Cave-ins** (needs Regions caves): blasts, landed hits, shots into the ground, FX impacts and low beams call
  `World.groundHit`. One hit of at least `mouth_damage` within `mouth_m` of a mouth, or the wear of hits over the tunnel and
  cavern, fights inside it included (`roof_hp`; hits under `roof_min` ignored; weaker entrance hits count half) brings the cave down: `warn_s` of rumble,
  dust and stones from the roof ("THE CAVE IS COMING DOWN"), then the cave's carve strips are switched off and the ground mesh
  is re-baked round it (drawn ground, heights, collisions and the camera agree: the mountain is solid again), the roof lid
  goes, everything inside is crushed, fighters on the cave's floor are hurt and pushed out of the mouth (pinned on the mountain with
  *Hurts and pins*), breakable boulders seal the mouth (`seal`) and a roof cave-in leaves a sinkhole crater (`sinkhole`).
  World Studio 3D's HUD shows each cave's roof; click the mouth to test.
- **World Studio 3D:** with Click: test blast, clicking a structure hits it right there (damage 80) and says how many cells
  stand.
- Not yet: structures don't rebuild during a fight (a new fight builds a new world); a sealed cave can't be dug open again.

## Rig Studio 3D (Daniel 2026-12-15)

`Rig Studio 3D.bat` -> `v3/tools/rigstudio3d.html`: place a base body's skeleton joints by hand, its face rig and its
flesh jiggle physics; saves `<Base>.rig.json` beside the body's .glb, which Character Studio 3D and the game apply at load
(`v3/js/rigfit.js`, `char3d.js c3dBaseGltf`). Placement rules, the template skeleton and the file format: RIG_SPEC.md
section 13. The two mannequins ship with rigs made by Auto place + auto weights. Skin weights are not edited here
(Daniel 2026-12-18): they all live in Weight Studio 3D, and Rig Studio's Save keeps them exactly as Weight Studio saved
them (it reads the rig file again first); a Weight Studio save shows up here live without touching unsaved joint work.
Jiggle motion (Daniel 2026-12-18): beside Amount / Stiffness / Weight / Collision, **Damping** (0 = tied to Stiffness as
before), **Up/down x** and **Side x** (per-direction stiffness), **Swing** (turn about the joint instead of sliding),
**Angle limit** and **Stretch**; all off / 1 = as before (RIG_SPEC section 15).

Rig base (Joints section, Daniel 2026-12-16): **Male** = the game skeleton (every rig so far), **Female** = Lucia's
rig: the game bones plus her 100 own bones (twist, pectorals, toes, face), placed from her layout (Weight Studio 3D's
**From Lucia** copies her artist skin weights onto the body). Clips play on the game bones the
same way on both (RIG_SPEC section 13, "Rig base").
Picking another base on a body that already has a rig only adds the bones it lacks (Mr D 2026-12-26). Bones it has under
another name (Freya's `DEF-breast.L` = `pectoralL`) are left out and listed under Rig base: **Not sure** (tick to add) and
**Already on this body**. Bones already saved always stay, also when going back to Male. **Remove doubles** shows on a rig
file saved earlier with a second set of bones; it takes off the ones nothing uses.

Face (E): 24 small pink face joints on the skin (brows, lids, cheeks, nostrils, nose tip, lips, chin) plus Jaw and
the eyes. Rest = drag them onto the face (they stay just under the skin), set each one's reach (cm, the pink
ellipsoid). Pick an expression (Blink L / R, Mouth Open, Brow Angry / Up / Sad, Smile, Grit, Eyes Wide): Move,
Rotate (R) or Squash (S) a joint poses it for that expression only; Amount previews it; the mix buttons preview the
blends the game uses; Show pull (W) shows the skin a face joint pulls. "Use this face rig in the game" saves it as
`rig.face`; the game and Character Studio bake those poses into the same expression shape keys (RIG_SPEC section 14).

**Add new bone** (Daniel 2026-12-27: "add a 'add new bone' which will allow for additional bones, joints, anchors to
be added to the character's rig"). Joints section, under the joint list: pick the joint it hangs from, type a name,
choose **Bone** (skin can follow it: paint it in Weight Studio 3D, jiggle works on it) or **Anchor** (an attach point
only, never weighted: Asset Studio's bone selector, holsters, cape pins), Add new bone. It starts half way to the next
joint; move / turn / mirror it like any joint (green = new bone, orange = anchor, list group "New bones"). "+ its L / R
twin" adds the mirrored twin for a name ending in L / R. Remove bone takes it (and new bones under it) off, unless
Weight Studio has painted skin on it. Saved as `rig.new_bones` (RIG_SPEC section 13); `rfApply` makes them real bones
everywhere the rig file is read (game, Character / Weight / Asset Studio, Rig Forge). Clips leave them following their parent.

## Weight Studio 3D (Daniel 2026-12-17)

`Weight Studio 3D.bat` -> `v3/tools/weightstudio3d.html`: paint a base body's skin weights straight onto the model,
the way Maya's Paint Skin Weights / Blender's Weight Paint work (Daniel: "the skin weight painting needs its own studio,
it's too unstable in the rig studio; I want precision and direct control"). The body is read exactly as the game reads
it (`c3dParse` + `rfApply` with its `.rig.json`, glute carve included) and skinned on the CPU, so the brush hits and
measures the body as shown, posed or not (checked: same points as three.js's own skinning, 0.0001 mm).
- **Panels** (Daniel 2026-12-19): every side panel folds (click its title bar, or Enter / Space on it) and moves (drag
  the title bar up / down, the list scrolls near its edges; Alt+Up / Alt+Down on a focused bar). Collapse all / Expand
  all / Reset layout above them. Order and folded panels are remembered (localStorage `pbWeightPanels`).
- **Brushes**: Replace / Add / Subtract / Scale / Smooth (keys R A X C S), Value (slider, number, colour swatches of the
  ramp), Strength, Radius in cm (`[` `]`, Shift = strength), Falloff smooth / linear / sharp / sphere / constant. Reach
  **Along the skin** (default: walking distance over the welded mesh, never jumps a gap onto the other thigh or the next
  finger) or **Sphere** (through, optional front only). A stroke never goes past Strength however often it passes over
  a spot (Build up = it does). Ctrl+click = pick the strongest bone there, Shift+click = take its weight as Value.
- **Rules every point keeps**: weights sum to 1, at most 4 bones (the game's limit; smallest unlocked go first), the
  other unlocked bones of a point take up the rest in their own proportion; lowering a bone with nothing else there
  gives the rest to the bone it hangs from. **Lock** (L) a bone: painting and normalising never change it. Points at one
  spot (UV / material seams) are one point.
- **Mirror X** (M): the same dab on the twin bone at the mirrored spot (nearest rest point to the reflection within
  2.5 cm, like Maya's closest point: real meshes are not point-symmetric). Mirror left -> right / right -> left tools.
   Side letters with a number after them (`DEF-shinL001`) or a capital before them (`DEF-lidBL`) pair up too (2026-12-27: they
   did not, so Mirror tied Freya's right side to her left bones; `Freya_Female.rig.json` is back to the 24 Dec weights).
- **Show**: Picked bone on a ramp (Heat, Thermal, Skin tones pale -> deep, Grey), threshold lines every 0.1 (per pixel,
  the 0.5 line stronger), zero = grey; All bones (each bone its own colour, mixed by weight); Model (own textures);
  wireframe; bones (picked one yellow). HUD lists the weights under the brush.
- **Physical flesh** + **Breast base set** (Daniel 2026-12-23, `v3/BREAST_PHYSICS.md`): in Jiggle coverage, tick
  **Physical flesh** on a joint (pectorals) to simulate it as fat inside skin (11 sliders named by the anatomy: tissue
  softness, skin firmness, skin slack, slide on the chest, hold inner / fold / outer / top, damping, weight, cage cell);
  **Breast base set** (above the joint list) gives any body a pair of its own (8 shape sliders + the
  same 11): it replaces the body's own chest (a breast it has is taken off, the skin cut out) and is joined to the cut
  edge point for point, so no seam shows; off = the body as modelled. Both show in Live physics (P) with Lean / Tilt / Shake, and are saved in the rig for the game, Character
  Studio and Rig Forge. Double-click a slider = its default.
- **Hang shapes** (Daniel 2026-12-23, in Jiggle coverage when a joint's **Tear drop** is above 0): pose buttons
  (Standing, Lean 45 / 90, On her back, Right / Left side, Upside down) turn Live physics to that pose; **Sculpt** (G)
  edits the breast shape that pose shows (Move / Inflate / Deflate / Smooth, Radius, Strength, Mirror X = both
  breasts; the move is divided by how much that shape shows there); Clear this pose / Clear all sculpting; a slider per
  hang setting (double-click = default; each rebuilds the shapes, ~5 s). Saved in `rig.jiggle.<joint>.shape`
  (RIG_SPEC section 15).
- **Smooth surface** (Daniel 2026-12-23, under Tear drop): tick it on a jiggle joint and its skin gets finer triangles
  that follow its curve when the body loads (game, Character Studio, Live physics), so the outline is round instead of
  a few straight segments (Lucia's breast bottom). How the part moves is unchanged; the .glb and weights are unchanged.
  Saved as `rig.jiggle.<joint>.surf: 1` (RIG_SPEC section 15).
- **Pose test**: bend the picked bone (X / Y / Z, +-150 deg) and / or any clip (game clips, weapon moves, packs, Paragon,
  retargeted as in Rig Studio), play or scrub; painting works on the bent body and shows at once.
- **Assets** (Daniel 2026-12-18 "remove individual assets through visibility toggles"): one tick box per mesh of the
  body (clothes, hair, eyes, lashes ...; rigid parts listed too), Show all / Hide all, "only", `H` = hide the asset under
  the cursor, Shift+H = show all. A hidden asset is out of the view and the hit test; the brush, Flood, Smooth bone,
  Prune and Mirror touch only shown points (a seam point shared with a shown asset still counts). Its weights are kept
  and saved unchanged. Remembered per body (localStorage `pbWeightHide:<base>`).
- **Make weights** (moved from Rig Studio 3D, Daniel 2026-12-18): Auto from joints (`rfAutoWeights`, Softness +
  Smoothing, saved as `soft` / `smooth`), From Lucia (Female rig base, `rfTransferWeights`), Model's own weights. Made
  from the joints as saved in Rig Studio, for the shown assets, one undo step (checked: Auto = Rig Studio's old auto to
  0.000002). After moving joints in Rig Studio, make them again here if wanted.
- **Jiggle coverage** (moved from Rig Studio 3D, Daniel 2026-12-18): the jiggling joints (Rig Studio's Jiggle) as
  buttons; for the picked one the six coverage gauges + Reset, Corner only, Limit spread, Crease stop, Clean up, Fade up
  (RIG_SPEC section 15; Mirror X sets the twin, left / right swapped; undo per change). **Jiggle** view (J, or the 4th
  View button): the skin the picked bone's jiggle bone takes, computed by `rfJigParts` = the game's bake (coverage, one
  point one part, still buffer (6 cm for a jiggling limb such as the thigh, RIG_SPEC section 15); checked identical); painted weights are baked exactly as shown (Daniel 2026-12-18,
  RIG_SPEC section 15), other weights get Amount's fall-off on top; a bone that does not jiggle shows every part.
- **The face keeps its own weights** (Daniel 2026-12-25, lips bled into each other): Auto from joints, From Lucia and
  Flood smooth on a mesh / the whole body skip every point the model itself gives to a face bone (lips, lids, teeth,
  eyes ...). The brush, Smooth bone and Flood on the picked bone still change them. Older saved files get those points
  repaired as they load (RIG_SPEC section 18)
- **Tools**: Flood (picked bone's skin / mesh of the last stroke / whole body), Smooth bone x N, Prune below, Copy body
  weights onto a part (4 nearest body points), Revert to saved. Undo / redo every stroke (200).
- **Save** (Ctrl+S) re-reads `<Base>.rig.json` and changes only its skin weighting: `weights: 'painted'`, `skin{}` for
  every skinned mesh at 16 bits (`w16`, rigfit.js `rfPackSkin16` / `rfSkinData`), `painted {by, at}` (left as they were
  when only coverage changed), `soft` / `smooth`, and the jiggle joints' coverage keys. Joints / rot / face / template /
  jiggle physics stay as Rig Studio saved them; a body without a rig file gets one with its joints where the model has
  them. Saving without painting moves a posed Lucia / Freya / VRoid / Superhero by at most 0.004 mm.
- **Linked**: Edit in (every studio lists it), Character Studio Base tab button. Live sync both ways: Rig Studio /
  Character Studio / Rig Forge pick up the rig file it saves (Rig Studio keeps unsaved joint work and re-runs Test); it
  reloads when they save the body or the rig (asks if unsaved painting). Rig Studio keeps the saved skin exactly when
  joints move (bones are stored by name).

## Fitted wardrobe (Daniel 2026-12-24)

One piece of clothing on any character, and the body under it is never changed. Runtime `js/garment3d.js` (prefix `gf`,
shared by Character Studio 3D and the game), panel `js/wardrobeui.js` (prefix `wu`), pieces
`characters/bases/wardrobe/<slot>/<Item>.glb` (textured CC0 pieces from the MakeHuman community, plus gloves, socks, bands and belts
cut from its body's own surface), and the masks, hats and scarves of the older CC0 set that sit well: 130 in all, listed
with author in `wardrobe.json`, pictures `wardrobe/thumbs/`. This replaces the old way: `c3dMask` deleted the body triangles under a
part and `c3dXferMesh` moved every point on its own (holes, torn skin, boxy clothes). Both are gone.

- **How a piece is fitted.** Each piece is cut on a reference body (`wardrobe/_body/Female.glb` / `Male.glb`, the UBC
  bodies for the old parts). `gfWrap` lays that BODY onto the character (joints first, then a smooth fit to the skin; once
  per body, kept). `gfGarment` moves the piece with the skin near it, loose parts by a wider average, and takes the skin
  weights from the character's own skin, so it bends the same way. `gfPlace` adds the user's settings and pushes the piece
  out of the body and of the layers under it.
- **The body stays whole.** No triangle, point or weight changes. `gfUnder` marks skin that lies under cloth and the
  vertex shader draws it deeper (1.8 cm, up to 11 cm under a skirt or a second layer), so cloth wins where the two nearly
  touch. A layer under another layer is drawn deeper too (`gfDeeper`), and skin always deeper than the layer right over it. Skin well inside
  trousers, robes and sleeves is also drawn 1 to 3 cm slimmer (`GF_UNDER.slim`), so a sharply bent knee or elbow stays inside; all of
  this is in the shader, never in the mesh. The model's own hair / top / shoes are
  hidden while a new piece takes their place and return after (`auto_own`; tick the piece on to keep both).
- **Waist.** Pieces come from many authors, so `gfWaist` slides every trouser waistband to the natural waist (`GF_WAIST`)
  and lets a hem that stops right at it down over it (crop tops stay short). Band and hem follow the hips as one, so a
  long stride never opens a gap between them.
- **Bare legs under a skirt, dress or robe** are drawn deeper, never slimmer (`c3dX.w` below -9.5): in a stride they come out into
  view. The far side of a moving skirt is drawn behind the legs in it (`GF_UNDER.away`, by the cloth's own direction; inner walls
  are marked by `inn`), and a shoe under a long hem is only drawn a little deeper (`GF_UNDER.hem`). A dress whose skirt is a separate
  sheet (`gfWaistSeam`, e.g. Tiered_Dress) has both sides of that seam on the hips and the skirt pinned there.
- **Eyes, shoes, long hair.** Glasses and masks are set by the model's own eye meshes (`gfEyes`), so they also sit right on anime
  faces. `gfShoeRoom` measures the room inside a shoe centimetre by centimetre; foot and sock are drawn in to fit it (shader
  only, the slimming never applies to a foot). Long hair is pushed outside whatever is worn on the upper body, and in motion
  each lock stays on the side of the spine it hangs on (`C3D_SW_SIDE`). A top is first lifted softly off the trousers, then exactly
  off the skin (`gfPush` `soft`), so pockets and seams do not press through; hem bands made as separate sheets stay joined (`gfMend`).
- **Moving cloth.** Skirts, dresses, robes and loose bits are simulated on their own points (`gfCloth*`: stretch, bend,
  legs pushed out to the side of the leg the cloth lies on at rest, also when a fast knee went through (`gfCapPts` `hug`), tiers kept in order, a limit on how far a thread
  stretches: `gfTaut`). Below the crotch a skirt swings with the thighs only, never with a knee or foot. Below the knee it hangs down
  from the knee (`GF_DROP`), and a fast knee cannot throw it up. Hair keeps the swing bones. Many clothed fighters at once = fewer
  passes each (`gfPasses`).
- **Hats.** `gfHatMap` / `gfInside` draw hair in under a hat or hood; the model's own hair is moved in the shader only
  (`gfOwnHair`), its mesh stays as it is.
- **Parts tab.** Pictures by kind, search, ready outfits (`WU_SETS`), My outfits (any character). Each worn piece has a
  card: colour / Dye (a textured piece keeps its folds and pattern), **Move on the character** (handle: G move, T turn, S size, Esc
  done), **Automatic fit** (puts fit, place and size back; Movement stays), Fit (tighter / looser, space to the skin in mm, push out, smooth, layer, tuck), Position /
  turn / size (width, length, depth apart), Movement (amount, stiffness, weight, calm down, reach, wind). Settings are
  saved per part in the `.char3d.json` only when they differ from the default (`GF_DEF`, `GF_RANGE`).
- **Old wardrobe.** Hidden, not deleted: "Show the old wardrobe too". Saved characters that wear it still open, fitted
  with the new code.
- **Adding pieces.** `python3 v3/tools/wardrobe_import.py <vrm-avatar-maker folder> characters`, then
  `node v3/tools/wardrobe_thumbs.js` with the repo served on port 8765.
- Known: a model whose pieces are not named by what they are keeps them on: untick them under "This model's own pieces".

## Face Studio 3D (Daniel 2026-12-25)

`Face Studio 3D.bat` -> `v3/tools/facestudio3d.html` (page `v3/js/facestudio.js`, the faces `v3/js/face3d.js`): facial
expressions on the model's **real face bones**. No shape key and no vertex is touched (Daniel: "I do not want the model
warping approach"). The game does not play these yet (Daniel 2026-12-25: templates first, no fight hookup for now).

- **Base templates (Daniel 2026-12-25)**: the presets belong to no character. Every body with a face wears Lucia's face rig,
  fitted to its own face when it is opened (`v3/js/facefit.js`, template `v3/js/facebase.js`); its look at rest does not
  change and no file is written. **On** in the top bar picks whose face you see: any saved character, any base body, any new
  .glb in a `characters/bases/<..>bases` folder. New characters appear there once saved in Character Studio.
- **Which bodies**: Lucia herself; fitted: both UBC bodies, YW, the four VRoids, Freya, QueChan, Kzu. **No face to move**:
  the two mannequins and the plain game body (so also every fighter still on it): smooth heads.
- **Limits**: UBC, YW and Kzu are modelled with the lips sewn shut: the skin is opened along the mouth line and Lucia's teeth
  and tongue go in. Flat anime eyes (VRoid, QueChan) slide their lids and the pupil grows with the iris. Own teeth
  (VRoid, QueChan, Freya) grow no fangs.

- **Presets** (`F3_EYES` 44, `F3_MOUTHS` 50, `F3_EMOTIONS` 52 = one of each, 45 of them after Daniel's reference sheets; cards grouped by mood): eyes own brows, forehead, lids, eyeballs and
  under-eyes; mouth owns lips, jaw, cheeks, nostrils, chin, teeth and tongue, so any eyes go with any mouth. Lashes ride on the lids.
- **Wide-open mouths** (shouts, battle call, jaw drops; Daniel 2026-12-28): the wider the jaw opens, the thinner the face gets
  by the cheeks: the sides of the lower face draw in toward the chin (a V), never rounder. RIG_SPEC section 18 `f3Thin`.
  In profile the cheek stays flat (no chipmunk) and the chin swings back behind the upper teeth (no underbite).
- **Run time**: way in, hold (drift, breath, tension shake, twitches), way out. At the end: Play once / Repeat / Hold.
- **Changing faces**: a new face starts from the face shown at that moment, keeps the speed it had and brakes it over
  50 ms; the way in gets longer by itself when the two faces are far apart. Eyes and mouth change separately.
- **Settings** (both, or eyes / mouth alone): strength, speed, way in, hold, way out, swap sides; mouth delay, fang length
  (0 = the teeth as modelled) and Fangs always, where they look, blinks and glances.
- **Chain**: faces one after another with the ms between them, on the same timeline. Drag the timeline to see any moment
  (the take is replayed from its start with one fixed seed, so the same time is always the same frame).
- **Face joints (Daniel 2026-12-28)**: Edit joints (J) holds the face at its peak and shows every face joint (blue = eye
  area, orange = mouth area). Click a dot (or pick it in the list), then move it (G, arrows) or turn it (R, rings) with the
  gizmo, or type mm / degrees. The joints below it come along (turn the Jaw and the chin, lower lip and teeth follow, on
  every fitted face too). The
  change is saved in a preset (the joint's area picks eyes or mouth, Change swaps), so every emotion and saved face using
  that preset gets it, through its whole run time, scaled by Strength and flipped by Swap sides. It is laid on LAST, on top of
  the preset and the automatic shout moves (thin cheeks, taut cheek, jaw slide back). Both sides = the twin joint gets the
  mirrored change. Reset joint / Reset preset, Undo (Ctrl+Z). Saved at once in `faces3d.json` `joints`
  (`{eyes|mouth: {preset: {bone: [side, up, fwd in eye distances, turn x, y, z degrees]}}}`), so it fits every face.
  The gizmo follows what you see: with Swap sides it changes the mirrored joint, and it allows for Strength. A change on
  the **Neutral** eyes or mouth is the resting face itself: always there, under every other face. Presets nobody changed are
  exactly as before. Changes belong to the preset, so they are the same on every body.
- **Save** face / chain: `characters/faces3d.json` (`pb_faces3d`), one file for all characters. The .glb and .rig.json are never written.
- Keys: Space play / pause, arrows one frame, 1-7 emotions, B bones, J edit joints (G move, R turn, Esc no joint, Ctrl+Z undo).

How a face is made, and how to add a preset or a body: RIG_SPEC section 18.

## Interaction Studio 3D (Daniel 2026-12-24)

`Interaction Studio 3D.bat` -> `v3/tools/interactionstudio3d.html` (page code `v3/js/interactstudio.js`, physics
`v3/js/interact3d.js`, global `IX`): two or more characters in one environment, each playing its own animations on a
timeline, meeting each other through their meshes.
- **Cast**: Character Studio characters, base bodies and fighters, also the same one twice. Drag a body to move it, its
  ring to turn it. "Line up the hit" puts the other character where the picked animation's strike lands (it warns when the
  strike passes above / below that part). Environment: studio floor, or World Studio's planet with a flat ring on top.
- **Timeline**: any clip of the move library, game moves, packs, Paragon heroes, fighters or other scenes; per clip start,
  speed, repeats, ground speed (`go`, guessed for walks / runs made on the spot), direction, skip / stop. Every change
  solves the scene again from frame 0, so scrubbing always shows the same result; until that has reached the moment on
  screen the picture and the time hold still (`hold` / `keepPose`), so a change never plays the scene by itself. Impacts
  are dots on the ruler + a list.
- **Anchors** (Daniel 2026-12-24, `actor.pins`, `opt.pins` in `IX.Sim`): lock any joint to a spot in the scene ("Lock it
  here", or "Pick in the view" and click a joint). It stays there whatever hits the body and the rest works around it;
  drag the yellow marker or type the place, keep its direction or not, from when to when, any number per character. In the
  solver the locked part can only turn about its spot (`S.pv`), so the joints pull the rest along; a clip that walks away
  is held within reach (`tether`); a body held by the trunk cannot fall, one held by a limb hangs from it. No anchors =
  nothing changes.
- **Own moves**: a body whose .glb carries animations (Freya, Lucia: 36 each; found by reading the file, so a base saved
  with clips later shows up too) lists them under "Its own moves", which opens when that character is added, also for a
  Character Studio character on that base. Other characters can use them under "Base bodies".
- **Physics** (`IX.Sim`, 60 fps x 12 substeps, XPBD): what is solved is the DEVIATION from the clip, so with no contact a
  character plays its clip exactly as made. Collision shape = the skinned skin (closed fists, bent toes, weapons as
  animated). Mass per part: measured volume, pulled toward an average build because clothes and hair inflate it, or the
  weight typed. Contact stiffness and flesh depth per part x softness; muscles hold the clip and go slack where a hit
  lands, for longer the harder it was. Pushed past its feet a body steps, further it falls; it stays down or gets up.
  Checked on one hook punch: an 87 kg body is driven back 26 cm, 45 kg 40 cm, 150 kg 18 cm; balance .2 falls; softness 2
  lets the fist 13 cm in instead of 8.
- **Skin** (`IX.Dents`): live dents where another body presses in, with a raised rim and a wobble back, shared between the
  two skins by softness, never deeper than the flesh of that part allows (forearm ~2 cm, belly ~8 at softness 1). They
  are saved with the scene (`pb_dents` in the .glb, 30 fps, only the points that move, ~160 KB or less for one punch;
  `v3/js/skindent.js`, global `SkinDent`) and every studio presses them in while it draws the scene's animation
  (`SkinDent.draw`; the body's own geometry is put back after each picture, so nothing edited or saved ever holds a dent).
  They belong to the skin they were made on: another body plays the move without them, and so does a clip edited since.
  Flesh jiggle, hair and cloth run as everywhere else (`c3dSwingTick`); no rig file is read differently or written.
- **Neck**: at most .8 rad (~46 deg) past the clip against the chest (`neckStop`); the rest of a head blow turns the chest.
- **Settings per character**: weight, softness (also by part), muscle tension, balance, falls / stays up, stays down /
  gets up, cannot be moved, weapons, weapon stops / cuts through. Scene: impact strength, friction, bounce.
- **Save** writes `characters/scenes/<Scene>.glb`: a clips-only file on the game skeleton, one animation per character
  (`<Scene>__<Character>`, impacts baked in), `pb_moves` category "Scene", and `pb_scene` = the whole scene, so it opens
  here again. Other studios list these files under **Scenes**:
  - Rig Forge 3D: Character assets > Scenes opens + edits them (saving keeps `pb_moves` / `pb_scene`); also a pack in the
    move library, which is how a scene animation becomes a fighter's own action for the game. An edited animation is
    recognised here by its fingerprint (`baked[].sig`): that character then plays the edited version, moves the others,
    and is not pushed itself, until "Go back to the animations below".
  - Rig Studio / Weight Studio (test clip) and Character Studio (pose): play a scene's animation on the body open there.
  - FX Studio 3D: Actions > Scenes puts one on the open fighter as the action `scene_<Scene>__<Character>` to lay FX on.
    The clip stays in the scene file; the game does not play scenes by themselves.
  - World Studio 3D: section **Scenes** (`v3/js/worldscene.js`) plays the whole cast on the planet (`v3/js/sceneplay.js`,
    global `ScenePlay`, shared with this studio). "Click to place", Turn and "Save place" write where it stands into the
    scene (`pb_scene.spot`, nothing else in the file changes); this studio then shows it on that same spot. World seed 0
    = another planet every time, so set a seed to keep the same surroundings.
  - "Edit in" passes the scene, the selected character and its animation along.
- **What saves back into a scene**: Rig Forge 3D (the moves) and World Studio 3D (the place). Rig, Weight and Character
  Studio save the BODY (`.rig.json` / `.char3d.json`), which every open scene picks up by live sync; they only play the
  move itself. FX Studio 3D saves its effects on the fighter. After a body changed, save the scene here again to renew
  its impacts and dents.
- Not checked on Windows yet.

## Asset Studio 3D (Daniel 2026-12-27)

`Asset Studio 3D.bat` -> `v3/tools/assetstudio3d.html` (page `v3/js/assetstudio.js`, engine `v3/js/cutout3d.js`, prefix
`ct`). Daniel: "draw along a model's surface and isolate a specific part of any model and make it a reusable asset ...
the arm from a model that I think would be great on another".
- **1 · Cut a part.** Pick any model (base bodies, bodies made here, fighters). Draw loop (D): drag along the skin; the
  line follows the mesh's own edges (A* over the welded surface, 0.1 mm weld, so UV / material seams are one surface).
  Enter (or Close loop) joins it. The part is the smaller side of the loop by default; Pick part (P) toggles sides /
  pieces. Several loops = a part with several cuts (e.g. a hand between two loops). Show the rest (R) greys the remainder.
  **Eraser** (E, Daniel 2026-12-27): rub skin out of the part, straight through the rest of the model in front of it
  (only the part is hit while erasing), Shift + rub puts skin back (or adds skin past the loop,
  Show the rest on); size slider / `[` `]`, Reset. Reach walks along the skin within the radius, so a stroke never goes
  through a thin limb. The saved seam is the part's REAL edge (`ctBoundaryLoops`: edges between a part triangle and a
  left-behind one; loops under a quarter of the longest = rubbed-out holes, not seams), so an erased edge is what gets
  stitched. Ctrl+Z / Backspace undo, Esc clears. Drag off the model or Alt + drag turns the view. Save as asset -> `characters/bases/cutouts/<Name>.glb` (+ `.png` thumbnail):
  the part's meshes in rest pose, the model's whole skeleton (so it re-parses as a skinned body) and
  `scene.userData.pb_cutout` = {format `pb_cutout`, seams (loop points), bones the part uses, root bone, source, sex}.
- Models open in their Character Studio default ("Make this the body's default" = `pieces_off` in the rig file): the
  cut view and the put view both show the body as its rig file builds it (pieces off hidden, never cut or listed).
- **2 · Put it on a model.** Pick an asset and a target. The part is carried bone by bone onto the target's skeleton (each
  RIG_SPEC bone head onto head, turned onto the target bone's direction, length fitted; Size / Thickness sliders), the
  same cut is found on the target, the target's own part is REMOVED (only its triangle list changes: every vertex stays,
  so its `.rig.json`, painted weights and shape keys still fit) and the seam is stitched: the part's edge laid onto the
  target's cut edge, eased in over Seam blend (or 1.5 x the farthest a seam point moved, for bodies in other rest poses),
  weights eased into the ones the target really uses (its rig file applied, painted skin included), and a zip of triangles closes any gap. The target's cut edge points slide along the
  skin onto the smoothed seam line (a triangle never folds), so the join is a clean curve. Mirror puts a left part on the
  right side (bones by twin name). Pieces of the target the cut touches (clothes, hair) are listed with Keep ticks.
  Tint multiplies the part's colour. Test in motion plays a clip on the result built the way the game builds it.
  Save new body -> `characters/bases/cutout_bases/<Name>.glb` + a copy of the target's `.rig.json` + `<Name>.json`
  (`pb_cutout_body`: from, sex, parts with their settings). Clips of the target are kept (track names follow the bones
  back to the file's own names). Character Studio lists these bodies as bases ("<Name> (Asset Studio)", src `cutout`),
  and every studio that lists `bases/*_bases` sees them; open one here as a model to add more parts.
- **On bone** (Daniel 2026-12-27): "Its own place" = the cut + stitch above. Any other bone of the target (as its rig file
  builds it, so Rig Studio's `new_bones` are listed too) = the part rides that bone whole (weight 1), nothing is cut,
  placed with its root joint on the bone's joint, scaled like the bodies (x Size), then Offset (cm) / Turn (deg) about that
  joint (`ctOnBone`). A bone only the rig file makes: the saved file binds the part to the nearest plain-file bone above it
  and tags the mesh `userData.pb_ride`, and `rfApply` re-binds it to the new bone. The body's .json records bone / off / turn.
- **Finding the cut on the target**: each seam point is carried by the part's blended skin and, separately, by its
  strongest bone alone; each is landed on the target by nearest point and by the first skin met going out from the
  loop's middle. The loop (target edges) closest to the seam in length and place wins. Needed: a T-pose mannequin arm
  onto A-pose Lucia folds its armpit in ~10 cm under the blended skin.
- **Stitching v2** (Daniel 2026-12-27 "ripped openings"): the part is carried to the seam by a best fit of its ring
  (Horn: move + turn + size 0.6..1.6, eased out along the part over half its length), the rest of the ring's misfit is
  spread by a harmonic fill within the blend distance, and near the seam the part lies down on the tangent plane of the
  model's own cut-away skin. All distances are walked over the part's surface (Dijkstra), never through the air, so skin
  across a fold (armpit, chest) is not pulled in. Loose pieces of the part follow the nearest joined point. A seam that
  can't be placed is reported as a warning (it stays open). `recipe.seam.blend` / `.fit` give the numbers.
- **Match skin** (default on): texture (read at 256 px) x material colour in linear light, averaged at the part's seam and at
  the model's skin across it; the part's skin materials (those touching the seam, or sharing their texture) are multiplied
  by the ratio. Darker = colour factor; lighter = baked into a copy of the texture (glTF colour stays <= 1). Tint adds on
  top. Stitched parts only (not On bone). `recipe.seam.tone` = part / skin colours, shown as two swatches.
- **Trace** (Daniel 2026-12-27: it belongs where the line is drawn): in the Cut tab's Model section, works in both tabs, view
  only, never saved. Another model (default = the model the part goes onto, Put's model) drawn see-through OVER the model shown
  (Cut: the one being cut, so the loop can be drawn to fit it; Put: the one it goes onto), no depth test, never hit by the
  draw / pick / eraser rays, standing on that model's hips, Same size = scaled to its body size, See-through 0.05..0.95, Ghost colour = flat
  blue (off = its own textures). Its rig file is applied (default state). Match pose (default on, `tracePose`): each of its limbs is
  turned (parent first, joint to its one chain child; twist / helper leaf bones skipped) to point like the same limb of the
  model shown, so arms / legs overlap whatever rest pose each body was made in. Hidden in Play.
- **Blend brush** (Put tab, B, [ ] size, Ctrl+Z / Undo / Clear; Daniel 2026-12-27 "blend painter"): paint over a bad join
  (gap, loose flap, colour step). Dabs {p, r, k, shape, tone} in the model's rest space = ctGraft `o.paint`, refitted on mouse
  up, kept per model + asset, saved in the body's .json `paint`. Under paint the part (seam points held): Shape = laid onto
  the nearest model skin (kept or cut away) + smoothed 12 passes, AND its skin weights ease into the model's there (bends with
  it); Colour = per-point vertex colour easing into the model's skin colour nearest it (can darken only; Match skin lightens).
  Zip points copy the nearest part point's colour. The model's own mesh is never changed by it.
- Known limits: across very different rest poses a small flap can show at the armpit (Seam blend / Thickness reduce it);
  a part's bones the target lacks hang on the nearest bone above (a mannequin hand on a body without finger bones moves
  as one piece); no texture blending across the seam (Tint only).
- Wired: live sync (`PBSync.watch` + hold / release on saves), Edit in (`PBEditIn` id `assetstudio`), Update V3 copies the
  .bat. Checked headless (Mannequin_Female arm -> Mannequin_Male, mirrored; Lucia arm -> Mannequin_Male; Mannequin_Female
  arm -> Lucia: saved, re-parsed with its rig, 36 / 36 clips, played), not on Windows.

## Asset Review 3D (Daniel 2026-12-27)

"Since this project is becoming so big, I do still want to be actually giving consideration to everything going in. So create a fun game that takes all the
assets needed to be updated or reviewed for a specific category of something associated to them quickly."
`Asset Review 3D.bat` -> `v3/tools/assetreview3d.html` (page `v3/js/assetreview.js`, list `v3/tools/review_manifest.py` -> `v3/data/review.gen.js`, gitignored).

- **Deck** = one category x one thing to judge. Categories: Creatures (`v3/assets/creatures`, or the Rig Forge copy in `characters/monsters/` when Monster Studio
  lists it as edited), Fighter moves (`characters/<name>/*.glb`; clips-only files are worn by the test body `ual_swordsman.glb` through `retarget.js`, like Rig
  Forge; `*_drafts.glb` left out; their Look is only judged on files with a mesh), Weapons (names / kind / grip note from `weapons3d.js`), Base bodies,
  Body parts & hair, Wardrobe (shown worn on its `_body` Female / Male, camera on the piece from the front, thumbnail beside it), Environment kits (one card
  per prop = root node of the kit, id `<path>@<node name>`, the kit as its folder; its triangles, the part named in the to-do list).
  Things to judge: **Look**, or one clip by name (every creature's `death`, every fighter's `attack_normal` ...), listed with how many are still to judge.
- **What is dealt**: by default only what needs you, never judged or changed since you judged it ("new + changed"); also "still Needs work" and "everything",
  a folder filter and the round size. Changed ones come first, with your old verdict and note on the card ("You said: feet slide"), so a fix is checked against
  what you asked for.
- **Fingerprints** (`review_manifest.py`): per .glb a `look` hash (nodes, meshes, skins, materials, textures, pictures) and one hash per clip (that clip's own
  keys), sha1, 16 hex, all by CONTENT (an accessor's own bytes, never its index or a shared view), so re-baking one creature's walk brings back only its walk
  (checked by flipping one byte of alphawolf's walk). Two clips with one name: only the first is listed (three.js finds the first). Files are re-read only when size / time change (`v3/data/review_hash.cache.json`); the first run
  reads every model once (about 5-35 s for ~1 GB here).
- **Play**: Needs work (← / A; then 1-8 pick what is wrong, an optional note, Enter), Skip (↓ / S, back of the deck), Good (→ / D), Love it (↑ / W), Z undo,
  Q slow-mo, Space pause, R turntable, H the 1.8 m person, F frame, Esc decks. Drag turns, wheel zooms; the side panel lists the model's other clips to
  watch (the verdict stays on the dealt one). Creatures stand as the game stands them (`creaturecast.js` size / base / middle / yaw); the rest keep their own
  units, feet on the floor. Badges: New, Changed, "Move made by Claude" (creature `made`), missing moves (`lacks`), still pose only (`held`).
- **Considered, not rushed** (Claude's call): the verdict buttons fill while you look (one play of the move, 0.7-3.2 s, or 1.3 s of turning) and refuse
  before that ("Look before judging", on by default). Points: 10 for every verdict (so points never lean the answer), +5 for a note on Needs work, +4 for
  re-judging a change; runs are counted ("10 in a row!") but pay nothing extra; speed earns nothing. Ranks Intern -> Legend of the vault, a round summary with confetti, sounds made in
  the page (mute button).
- **Saved**: `characters/review/review3d.json` (`pb_review3d`: `verdicts` {"<path>#look" or "<path>#clip:<name>": {v good / love / work, fp, reasons,
  note, at, path, cat, asp, name, was}}, `player` xp / best / rounds), merged by newest verdict per card when another copy wrote it, and
  `characters/review/review_todo.md`: every standing Needs work, grouped, with the reasons and notes, for Claude ("Copy the to-do list" puts it on the clipboard).
  The browser keeps a copy, so verdicts made before the folder is linked are saved once it is. Live sync + Edit in like the other studios (Edit in from
  another studio with `?file=` deals that model first).
- **Open it with the .bat**: opened any other way (another studio's Edit in, a double-click on the page) the browser cannot read the models from disk, so the
  page says so in the middle instead of dealing (it tests one read at start). The first Update V3 after this tool came out could not fetch the .bat yet
  (the updater lists what it fetches and ran its old copy): a second Update V3 brings it.
- Not done: scenes (they need their cast), FX and planets (not .glb files), judging more than one thing per card.

## Character Studio 3D (Daniel 2026-12-13)

`Character Studio 3D.bat` -> `v3/tools/charstudio3d.html`: make and customise characters from the CC0 bodies, outfit
parts, hair and weapons in `characters/`. The building code is `v3/js/char3d.js` (ONE copy, so the game / Rig Forge 3D /
FX Studio 3D can wear the same characters later). Pick the characters folder once (remembered, like the other studios).

- **Files.** A character = `characters/<name>/<name>.char3d.json` (format `pb_char3d` v1: base, skin + tint, height,
  body values, hide_skin, base mesh show / tint, one part per slot {file, tint, fit, pos, rot, scale}, weapons R / L
  (weapons3d.js cfgs, the same as Rig Forge 3D), grip offsets, notes). Save backs the old copy up into `_backups/`
  (fxsafe.js). **Export for Claude** writes `<name>.claude.md` (summary, every body value in %, measurements in m,
  parts with sources + licences, weapons, rig check, the exact design JSON, rig / anchor positions JSON, and the
  character's FX Studio actions when its folder has a `<name>.fxkit.json`) + `<name>.claude.png` (front + side).
- **Assets read.** Bases: Quaternius Universal Base Characters male / female (+ light / dark skins) and the game's own
  body `ual_swordsman.glb`. Parts: every .glb in `characters/bases/` (slot from the file name, `C3D_SLOT_RULES`;
  `C3D_PART_FILES` is the list used without a folder). Outfit buttons = the pack's 4 outfits as parts. Weapons: every
  `PBW_MODELS` entry (characters/weapons3d). Clips for the preview: every `characters/<folder>/<folder>.glb` + the game
  body's own clips (keytween-expanded like the game).
- **The rig is never changed** (Daniel's top rule). Body sliders only change bone LENGTHS (a child's rest offset along
  / across its parent) and the flesh round a bone, and are BAKED: each skinned mesh is reshaped in its rest pose with
  its own skin weights (`c3dBakeMesh`: per joint bind^-1 * W'_j * S_j * W_j^-1 * bind, blended by the weights; normals
  by the inverse transpose; outfit "Size" morphs moved too), then re-bound to the new rest skeleton (fresh inverse bind
  matrices). No bone is added (except Weapon_R / Weapon_L + tips under the hands when a base has none), removed,
  renamed, turned or scaled, so the clips play through the game's own `retarget.js` (`rtClips`) exactly as on the base.
  Feet stay on the ground (the hips move by what the legs gained). Parts are bound to the base's own bones by name and
  baked with the same values, so they follow every slider. The HUD shows the rig check (RIG_SPEC body bones found,
  weapon bones, every mesh on one skeleton).
- **Sliders** (`C3D_BODY`, 1 = as modelled): build, head, neck length / thickness, torso length, chest, waist, hips,
  and per side (Link left / right, mirror buttons) shoulder width, upper arm / forearm length + thickness, hand,
  thigh / shin length + thickness, foot. Body presets (`C3D_BODY_PRESETS`). Height in m (the game still draws every
  fighter 1.8 m until the studio is wired in).
- **Anime-style bodies** (Daniel 2026-12-14: template bodies for stylised action-game characters; original, no
  ripped game models). Body sliders gained two soft-region sliders, Bust and Glutes (`how: 'R'` in `C3D_BODY`:
  no bone, shaped in the rest pose before the bone bake like the face, landmarks from `c3dBodyMarks`; worn outfit
  parts follow). Presets Anime heroine / Anime hero / Anime petite / Anime tall (long legs, small head, slim limbs,
  narrow waist). New base **Anime male (YW)** = Girush's CC0 anime-proportioned body (`characters/bases/girush_yw/`,
  made by `v3/tools/blender/yw_import.py`: helper bones merged, RIG_SPEC names, LeftEye / RightEye, Weapon_R from its
  sword mount); it wears only parts from its own folder (the Quaternius outfits are made for the UBC skeleton).
- **Swing bones: hair + cloth** (Daniel 2026-12-14, anime templates step 2; `char3d.js` "swing"). Hanging hair and
  cloth swing in the studio and the game. Chains of bones are ADDED to the skeleton after each bake (`c3dSwingBake`,
  named `Swing_<part>_<chain>_<n>`, children of the trunk bone the part follows: Head, Neck, Spine*, Hips); no RIG_SPEC
  bone is moved, renamed or re-posed, and no clip keys them, so every clip drives the body exactly as before (rest
  shape checked identical to 1e-7 m). The mesh's hanging vertices (below the hang line: half way up the head, or the
  trunk bone's pivot) are cut into 8 slices round that bone; each slice that hangs gets a chain of 3 bones through its
  middle, and those vertices mix the chain's weights in by the part's **Swing** amount (ramping in from the hang line;
  the mesh's own weights are kept in `userData.c3d.src.si / sw` and still drive the bake). Runtime (`c3dSwingSetup` /
  `c3dSwingTick`, studio frame loop + `glbody.js` `glbAnim` after the mixer; frozen in hit-stop): a verlet spring per
  bone (60 Hz steps) with gravity, kept out of capsules round the head, neck, chest, hips and legs (`c3dSwingCols`,
  from the base's own flesh; each chain's radii shrink to its rest clearance so nothing pops at rest), never more than
  75 degrees off its rest line, reset after a teleport. Settings ride on each chain's first bone (`userData.c3dSwing`),
  so the game's clone carries them. Design: part `swing` (0..1, hair and skirt default 1, others 0) + `stiff` (0..1),
  base mesh `swing` / `stiff` (meshes named hair / skirt / cape / tail default 1), `swing_on` (Parts tab "Hair and
  cloth swing", studio + game). Shake button / K = a sideways jolt to test it. Rig check + Claude export list the
  chains. New slot **Skirt / tails** and four original CC0 parts in `characters/bases/anime_parts/` (made by
  `v3/tools/blender/anime_parts.py` on the UBC skeleton): Hair_Ponytail, Hair_TwinTails (UBC SimpleParted cap +
  generated tails), Anime_Skirt_Pleated, Anime_Skirt_CoatTails. Short hair grows chains only where it hangs below the
  hang line (the caps' back edges); a part that hangs nowhere gets no bones.
- **My presets + favourites** (QoL 3, Daniel 2026-12-14): every preset row gains "+ Save … as…" and your own
  presets as ★ chips (✕ deletes): body (Body tab), face (Face tab), look (Look tab), accessory sets (Parts tab), and
  whole-character **templates** (Base tab: body, face, look, parts, accessories, weapons; applying one keeps the
  character's name). ☆ / ★ beside a worn part marks it a favourite: favourites come first in every part dropdown (★)
  and sit on a "★ Favourite parts" row that wears one in one click. Kept in `characters/charstudio3d/presets.json`
  (`pb_char3d_presets`, written when the folder is linked, read on connect) and in the browser (`pbChar3dMine`).
- **Accessories on any bone** (QoL 2, Daniel 2026-12-14; Parts tab, bottom; design `acc`, up to 16): small rigid
  pieces pinned to a bone: shapes (`C3D_ACC_SHAPES`: ball, box, ring, halo, curved horn, spike, cylinder, plate,
  pointed ear tip, wing) or any Rig Forge 3D weapon model (`w:<id>`, e.g. a katana on the back). Each is a plain mesh
  group under the bone (`c3dAccs`, rebuilt each bake from the rest pose), never skinned, so the rig and clips are
  untouched; the game's body clone carries them (weapon models are loaded before the first bake, `c3dAccLoad`).
  Offset / turn are in the CHARACTER's rest frame from the bone's joint (up is always up, whatever way the bone
  points), size, colour, bone dropdown (RIG_SPEC body bones first), ✕, Mirror copy (other side's bone, x flipped).
  Anime shading and the outline apply to them. The Claude export lists them.
- **Look: anime shading** (Daniel 2026-12-14, anime templates step 3; tab Look, key 6; design `shade`,
  `C3D_SHADE_PRESETS` Game toon / Anime soft / sharp / warm / night). `style: 'game'` = the game's 3-step toon (files
  saved before this keep it); new characters start on Anime sharp. Anime = materials only (no mesh, bone or light
  change), built on the same MeshToonMaterial (`c3dShade` from `c3dLooks`, shader edits in `c3dShadeHook`): the key
  light (first directional light) picks light / shadow through a per-character RGB ramp (`c3dRamp`: `shadow` colour,
  edge `split`, `soft`), and the whole light (key + hemisphere / ambient) is tinted by it, so shadows keep their hue;
  rim light (`rim`, `rim_col`), hard highlight band on hair (`spec`; hair-slot parts + base meshes named hair), bright
  face (`face`: head skin of the base meshes skips the shadow, per-vertex `c3dHw` attribute), outline width / colour
  (`ink_w`, `ink_col`; ink width is now a uniform). Settings ride on `material.userData.c3dShade`, so `glbBuildC3D`
  re-hooks its material copies and the game matches the studio. The Claude export has a Look section.
- **Face** (QoL 1, Daniel 2026-12-13; tab Face, key 3; `C3D_FACE`, design `face` {key: -1..1, 0 = as modelled}): 24
  sliders in 7 groups (head shape, eyes, brows, nose, mouth, jaw & chin, cheeks & ears) + face presets
  (`C3D_FACE_PRESETS`). The UBC heads have no face bones or shape keys, so the face is BAKED like the body: each slider is
  a soft region round a landmark (`c3dFaceMarks`, found on the base itself: eye + brow meshes, the face profile for nose
  tip / mouth / chin, the widest head points for the ears; unit = eye distance) that moves / scales the head's rest
  vertices (`c3dFaceField`, applied in `c3dFaceBake` before the bone bake). Every mesh skinned to Head gets the same
  field, weighted by its Head weight (skin, eyes, brows, hair, hood, beard move together; the neck seam never tears).
  No bone is added or moved. **Expressions**: every head mesh gets the 9 RIG_SPEC shape keys (`C3D_EXPR`: Blink_L / R,
  Mouth_Open, Brow_Angry / Up / Sad, Mouth_Smile / Grit, Eyes_Wide) as relative morph targets, generated at each bake
  from the edited face (`c3dExprDelta`), so they fit whatever the sliders made. Preview chips (`C3D_EXPR_LOOKS`: Blink,
  Wink, Smile, Angry, Shout, Surprised, Sad, Effort; preview only, not saved). **Live face** (`c3dFaceTick`, studio
  "Live face" + the game's `glbAnim`): blinks every 2-6 s (sometimes twice) and eases into the mood of the clip playing
  (`C3D_MOODS`: attacks angry + grit, ultimate shout, hits wince, defend grit, dodge wide-eyed, KO / knockdown eyes
  shut). Close-up button / F = camera on the face (follows the head while a clip plays). Randomise has a Face scope.
  The Claude export lists the face values and the shape keys. Mouth_Open on the UBC heads opens the lips onto the
  dark inside (no teeth / tongue in the pack).
- **Anime hair (VRoid)** (Daniel 2026-12-14: "a lot more female hairstyles, more detail, mapped better"): 7 detailed
  anime hairstyles from the VRoid Studio sample avatars (CC0 / VRoid Hub free licence, characters/bases/CREDITS.md
  vroid_hair) in `characters/bases/vroid_hair/<Female|Male>_<Style>.glb`, listed under Hair for the matching body
  (src `vroid`): Cat ear twin tails, Blunt bob hairclip, Mushroom bob ahoge, Short fluffy horn clips, Long side
  ponytail, Long straight hime, Spiky short. Made by `v3/tools/blender/vroid_hair.py` (head-to-head fit that keeps
  each strand's distance to the scalp, bangs placed by eye height, scalp layer, cards facing out, light grey strands
  so the tint gives any colour). Weights: Head over the skull, then neck_01, then spine_03 down the back, so long
  hair stays on the back when the head bows; the rig is untouched. Known limit: rigid long hair still lifts a little
  off the lower back when the chest bows far forward (the swing chains hang from the head only).
- **More base templates** (Daniel 2026-12-15: "multiple variations of base templates for both male and female, they
  don't have to be pairs; rig the models I've shared, find more"): C3D_BASES gains Anime female / twin tails / male /
  long coat (VRoid samples, characters/bases/vroid_bases), Chibi anime female (QueChan, CC0) and Street female (Kzu,
  CC0) in characters/bases/oga_bases, and from Daniel's packs Realistic female (Freya) and Mannequin female / male in
  characters/bases/supplied_bases (SOURCE / LICENCE UNKNOWN, see CREDITS.md). All made by
  `v3/tools/blender/base_import.py <vrm|rigify|blend|mesh> <source> <out.glb>`: bones renamed to the RIG_SPEC (Mixamo)
  names, every extra bone merged into the one it hangs from, the body's own rest pose kept, so retarget.js plays every
  game clip on it (checked: idle / run / attack_normal / ultimate in the studio, and each loads as a fighter in the
  game). `mesh` rigs an unrigged closed body: skeleton from the body's own cross sections (armpit, crotch, neck, arm
  and leg centre lines), Blender bone heat, then each vertex keeps only its own limb's bones (limb found by nearest
  bone, fixed by mesh connectivity) so hands resting on the thighs don't drag them. These bases wear their own hair /
  clothes; the wardrobe parts are fitted to the UBC bodies only, so they are not offered on these bases.
- **Original rigs** (Daniel 2026-12-16: "use the models' original rigs"): base_import.py now keeps EVERY bone of the
  source rig (hair, skirt, breast, face, twist, helper bones) under its own name; only the humanoid bones get the
  RIG_SPEC names, and the map {original: RIG_SPEC name} is stored in the glb's scene extras `pb_bone_map` (+ `pb_rig:
  'original'`). retarget.js `rtUseMap` applies it on load (game, Character Studio, Rig Studio, Rig Forge) and marks the
  other bones `userData.rtOwn`; clips drive the humanoid bones, own bones follow their parent as the artist built
  them (`rtParentW` composes them into the world-rotation transfer). `rtRole(bone)` = nearest humanoid ancestor, used
  wherever Character Studio reads weights by bone name (head, masks, swing columns). A vertex with more than 4
  influences folds its weakest own bones into their parents. `--template` = the old behaviour (extras merged).
  Checked: all 7 re-imported bases (4 VRoid, QueChan, Kzu, Freya) move 0.00 mm differently from the merged versions
  in idle / run / attack_normal / ultimate. New kind `mhx` (MakeHuman / DAZ-style MHX rigs, e.g. Lucia): deform bones
  only, limb bend / twist bones mapped, extra armatures (hair rig) joined under the head, active shape keys baked.
  **Realistic female (Lucia)** = `supplied_bases/Lucia_Female.glb` (175 bones: 55 humanoid incl. jaw / eyes, face
  bones, 8 ponytail bones). Editing the own bones: Rig Studio 3D lists them as "Model's own bones" (teal anchors, key
  O), moves / rotates / mirrors them, saved in `<Base>.rig.json` by their own name (rigfit.js rfApply); Character
  Studio Base tab "Rig" shows the rig and opens Rig Studio on that base (`rigstudio3d.html?base=<file>`). Rig Forge 3D
  opens such a base with the shared body's clips retargeted on it (saving asks first: it writes clips into the base).
- **Supplied packs** (Daniel 2026-12-14, the packs he downloaded; SOURCE / LICENCE UNKNOWN, see characters/bases/
  CREDITS.md supplied_parts): `characters/bases/supplied_parts/<slot>/<Female|Male>_<Name>.glb` (src `supplied`, listed
  for the matching body like the Proxy parts): Freya's long layered hair, halter top, pleated mini skirt and thigh-high
  stockings, plus 105 strand-mesh hairstyles (Strand hair 01..105) from `nv+toufa.obj`. Made by
  `v3/tools/blender/rigged_import.py <file.blend|file.obj> characters`: a rigged character's clothes go through
  proxy_import.py's body map (its own body + Rigify DEF bones as the source), its hair through vroid_hair.py's head map;
  a hair sheet .obj is cut into styles by group, each placed by its crown and band width. Weights always come from the
  UBC skin (hair: Head -> neck_01 -> spine_03), so the rig moves them exactly like every other part.
- **Anime wardrobe** (old wardrobe since 2026-12-24, see "Fitted wardrobe"; QoL 8, Daniel 2026-12-14: "as many free outfits and hair as possible", no medieval default
  look, standout anime characters, female AND male): the CC0 **Proxy** wardrobe (overscore_media, OpenGameArt; 199
  modern items) fitted to BOTH UBC bodies by `v3/tools/blender/proxy_import.py` into
  `characters/bases/proxy_parts/<slot>/<Female|Male>_<Item>.glb`: 29 hairstyles, 20 hats / hoods / headsets / cat ears,
  32 glasses / masks (kitsune, masquerade, scouter, visor ...), 9 neck pieces, 52 tops / dresses / bodysuits, 4
  over-the-top layers (blazer, cardigan, sash, shoulder wrap), 12 skirts, 10 trousers / shorts, 12 gloves / cuffs /
  bracelets, 7 socks, 12 shoes / boots / skates. The fitter maps the Proxy body onto the UBC body (torso, head and
  skirts by height slices, each slice's width / depth scaled to the UBC body's; arms and legs by bone segments, so the
  A-pose sleeves rise into the T-pose; heeled shoes from the Proxy body's High Heels pose), pushes every vertex out of
  the UBC skin (6 mm), copies the UBC body's skin weights (hair / headwear / face items ride Head; skirts ride the
  pelvis, dresses blend to it below the hips, so a raised knee doesn't tear the hem; swing bones move it) and stores
  which body vertices lie under the part (`c3d_cover`). The rig is never touched. Studio: the folder of the part names
  its slot (`c3dPartInfo`); only the copy fitted to the current body is listed and switching male <-> female swaps to
  the other copy. New slots **Face**, **Neck**, **Over the top**, **Hands**, **Socks**. **Anime looks** (Parts tab,
  `C3D_LOOKS`, 12 whole outfits: Street runner, Kitsune ronin, Idol, Agent, Shadow assassin, Cyber scout, Skater,
  Witch, Duelist, Brawler, Masquerade, Snow ops) wear on either body; the Quaternius ones are now "Fantasy outfits".
  Randomise (parts) builds from the anime wardrobe 80% of the time. Re-run: `python -I
  v3/tools/blender/proxy_import.py proxy_1.5.blend characters` (optional 3rd arg = item name regex; env `PX_BASE=1`
  also writes the mapped Proxy body as a torso part to check the map).
- **Refit to the body shape** (#9, Daniel 2026-12-14: gear, accessories and hair must follow body-shape changes
  without clipping; Parts tab "Keep clothes fitted to the body shape", design `fit_on`, default on, studio + game).
  The bake already grows / shrinks every part with its bones like the body; after it, `c3dFit` (from `c3dApply`,
  before the swing bones) pushes each part vertex back out wherever the skin came closer than it was modelled: every
  part vertex within `C3D_FIT_REACH` (8 cm) of the skin is tied (once, `U.fit`) to the unedited body vertices within
  3.5 cm (`c3dFitNear`, up to 32, grid search) with its gap to each; the skin that came closest decides the push
  (weighted 1 near .. 0 at 3.5 cm), along their averaged normal, fading out with distance. Never pulled in, never
  touches weights or bones (the rig moves the part exactly as before). "Unedited" = the mesh as the base's own rest
  skeleton wears it (`c3dNeutral`, `ch.W0`), so parts made in another bind pose sit at 0 push at slider 1. The part's
  own offsets are included (re-tied when they change). Base meshes named hair / beard / brow refit too.
  **Accessories**: their offset from the bone now grows with it (along the bone by its length, across by its
  thickness, size by its whole-limb size) and the bust / glutes sliders move what sits on them (`c3dAccs`).
- **Parts.** One per slot (hair, eyebrows, beard, headwear, face, neck, shoulders, over the top, torso, belt, skirt,
  arms, bracers, hands, legs, knee pads, socks, feet): dropdown + ◀ ▶ to flick through, colour, Fit (the part's own "Size" shape key), position / turn / size
  (moves the part on the body before the bake, so it still follows the bones). Parts made for another skeleton are not
  listed. Switching male <-> female swaps worn outfit pieces to the matching ones. Skin under clothes is
  drawn deeper, never cut ("Fitted wardrobe" above).
- **Colour palette** (QoL 6, Daniel 2026-12-14): top of the Parts tab. 4 colours per character (`palette`: main /
  second / accent / hair), 12 ready palettes (chips) and My palettes (kind `pal` in presets.json, shared by every
  character, so one palette dresses a whole team). The 4 dots beside a part / accessory / weapon colour link it (`pal`
  = the role): change the palette and everything linked follows; picking the item's own colour unlinks it. Paint all
  from palette links hair / brows / beard to Hair, torso / over the top / headwear / shoulders to Main, legs / skirt /
  arms / hands / knee pads to Second, the rest and the accessories to Accent. Randomise colours now picks one palette
  and paints from it (about 1 in 5 pieces stays as modelled), so random characters' colours go together.
  **Dye** (part tick box, set when a part is linked): the part's own colours are replaced by its colour, each piece
  keeping its lightness next to the part's biggest piece (that one shows the colour exactly, darker trims stay darker;
  `c3dLooks` / `c3dDyeRef`). Off = the old multiply (light colours barely show on dark cloth). Plain colours only: a
  textured piece still multiplies. The game reads tint + dye the same way; nothing is rebuilt and no bone moves.
- **A/B compare** (QoL 5, Daniel 2026-12-14): Pin A (P) keeps a copy of the whole character; change anything (that is
  B) and A ⇄ B (C) flips between them with the same camera, pose and clip, so only the character changes. Both stay
  editable (edits go to whichever is shown, the HUD says [A] / [B]); each flip is an undo step; Unpin A keeps what is on
  screen. Pin one saved character and open another to compare two characters. Not saved.
- **Slot locks** (QoL 4, Daniel 2026-12-14): 🔓 / 🔒 on every part slot row. Randomise (any scope) leaves a locked
  slot exactly as it was: its part, its colour, or empty (a locked empty slot stays empty). A locked hair / eyebrows /
  beard also gives the randomised brows / beard its colour. Locks are a studio setting, kept in the browser
  (`pbChar3dLocks`), not saved with the character.
- **Fast to use.** Undo / redo every change (Ctrl+Z / Ctrl+Y, 300 steps, named in the tooltip), Randomise (R; all /
  body / parts / colours), click a part on the model to jump to it, live re-bake while dragging (~10 ms for 13 meshes),
  draft kept in the browser between sessions, keys 1-7 = tabs, Space = play / pause, B = bones, F = face close-up, K / Shake = swing test, O / Outline button = show / hide the
  line art (ink shells round body, parts, weapons; view only, remembered in the browser, the game is unchanged).
- **In the game (Daniel 2026-12-13: "per fighter").** A fighter whose folder holds `<folder>.char3d.json` (save the
  studio character under the fighter's name: the name box lists the fighters, the HUD says when the name is one)
  wears it. `build_kits.py` (`write_c3d`) packs the designs + every file they name into `body.gen.js`
  (`window.PB3_C3D = {designs, files}`; designs carry `base_file` / `skin_file` so no catalogue copy is needed);
  `glbody.js` `glbC3D` builds each with `c3dBuild` at load, then retargets the fighter's own clips and the shared body's
  clips (hit reactions, dodges ...) onto it with `rtClips`, like for the placeholder. `glbBuildC3D` keeps the body's
  own materials (per-fighter copies; the kit colour does not tint it, hit flashes still light it through a shared
  emissive) and scales it by the design height / 1.8 on top of Rig Forge 3D's placement. Weapons: the design's when it
  sets a hand, else the fighter's own (Rig Forge 3D). Built bones carry RIG_SPEC names (`upperarm_l` -> `LeftArm`,
  original in `userData.srcName`), so anchors, weapons, root motion and the ground check find them. Studio and game
  use the same lights and linear colours, so the studio shows the game's look.
- **Not done yet:** Rig Forge 3D and FX Studio 3D still preview fighters on the placeholder body; a mirror match's
  enemy copy keeps the same colours (the kit's alternate colour does not tint a studio body); no Jaw / LeftEye / RightEye
  bones (the face is shape keys only). Swing chains collide by their joints only (a fast leg can still pass between two
  skirt chains), and arms are not colliders. Anime template order (Daniel 2026-12-14): body, swing bones, anime shading: all
  done. Anime shading reads only the first directional light (the game's sun); weapons keep the game toon look. QoL list being built in order (Daniel 2026-12-13): 1 face (done), 2 accessories
  on any bone (done), 3 presets + favourites (done), 4 slot lock for Randomise (done), 5 A/B compare (done), 6 shared palette (done), 7 mirror part,
  8 more CC0 outfits / hair.

## Planet themes from the environment kits (Doodo 2026-12-13)

Doodo picked **one full theme per planet**: each planet of the planet system is dressed end to end by one theme of the
`v3/assets/env` kits. World Studio 3D section **"Environment kits (art)"**: Kit art on, Planet 1 / 2 / 3 theme (Nature,
Medieval village, City, Sci-fi, Random = one the planets before it don't use), Buildings / set pieces, Building size,
Props per 1,000 m², Tint plants to the planet look, Ink outline. The amounts and break rules of the other sections
(Ground cover, Pillars, Scenery) still apply; the theme only swaps what the pieces are.

- **`v3/js/envkits.js`** (game + World Studio 3D): `THEMES` table (per theme: kits, trees by tree kind, grass, stones,
  pillars (+ stacks), columns, props, building kinds), loads a kit once (XMLHttpRequest on file://, or World Studio 3D's
  linked "Art folder…"), bakes a part's quantized geometry to float once on first use (shared by every copy), cel (toon)
  copies of the pack materials per world (plants / rocks tinted toward the look), back-face ink pushed along the normal
  (only on solid meshes up to `INK_MAX` triangles). `BUDGET` = most triangles a piece of each list may have (lighter
  pieces are preferred: a world holds hundreds of trees / props).
- **`world3d.js`**: `World._pickTheme` (opts.theme / usedThemes from space3d.js, else Planet 1), `kitsOn` only once the
  theme's art is loaded; until then the hand-made shapes are used and `kitWait` makes the host rebuild
  (`EnvKits.onLoad`: planet.js `planetReset` with the same seed, World Studio 3D `rebuild`). Kit pieces: `_kitCover`
  (instanced, same hide-in-holes bookkeeping), `_treeMesh` (kit tree, sight shapes = trunk + crown), `_kitPillar`,
  scenery `column` / new breakable kind `prop`, `_buildKitBuilds` / `_kitBuild` (group `buildings`, kind `building`,
  solid, never break): `house` / `tower_house` (Medieval Village 2 m wall modules on a W x D grid, corner posts, round-tile
  roof sized to it, door, 2nd floor / chimney), `room` (Sci-Fi 4 m cells walled round, one door), `pad` (landing pad +
  tall columns), `Building_*` (Downtown City), `grand_tree` / `rock_face` (nature). Sci-fi has no trees.
- **Breakable structures + new art (2026-12-25, Daniel: "every house / structure destructible, low resource, use assets
  sparingly")**. Every set piece is now built from modules, and each module is a node (`name`, `userData.module`,
  `userData.mat`, `userData.row` = `ground` / `floor1`.. / `course0`.. / `roof`) so the destruction system breaks it wall by
  wall:
  - **City** (`city` + `metropolis`): `city_block` (brick, 2-4 floors) / `city_tower` (glass + stone bays, 5-7 floors),
    `world3d.js _cityBuild`, assembled from the Downtown City kit's own 2 m x 3 m facade modules (shop-front ground floor
    + door, window bays that run up the whole height, corner columns, cornice, flat roof, AC units). They replace the
    whole `Building_*` meshes (18-45k triangles, one solid piece). Metropolis builds only these now (its baked solid
    towers / offices / stores are left out), and Regions city towns (`regions.js buildUrban`) use them too, sized to the
    lot (`_kitBuild(kind, s, {fit})`); the solid metro pieces stay only as a fallback when the city kit is missing.
    Facade modules have no ink copy (the corner columns + cornice carry the outline), which halves their triangles.
  - **Ruins** for the nature themes (nature, garden, jungle, dunes), `world3d.js _ruinBuild`: `ruin` (roofless hall: back
    wall, broken side walls, corner columns some fallen, arch doorway, plinth / statue, rubble) and `colonnade` (two rows
    of columns, some missing or fallen, an arch at one end, floor stones). New kit `ruins` =
    `v3/assets/env/dungeon_ruins.glb` (Quaternius LowPoly Modular Dungeon, CC0, 48 pieces, 2.4 MB; colours converted to
    sRGB, the stone ones renamed `Stone_*` so `matFor` tints them toward each planet's rock colour; walls / arches /
    floor stones have no ink copy).
  - **Temples + arcades**, `world3d.js _templeBuild`, kit `ruins2` = `v3/assets/env/modular_ruins.glb` (Quaternius
    Ultimate Modular Ruins, CC0, 38 pieces, 1.5 MB, same colour fix). Themes: nature both, garden `arcade`, jungle
    `temple`, dunes both. `temple` = roofless hall 3-4 x 2-3 bays of 2 m walls (plain / broken / holed / windowed /
    overgrown, some with a broken second course), an arch wall entrance with stairs, square corner columns (some fallen
    or replaced by a short round stump), a fox or stag statue at the back, floor tiles, rubble / pots / bushes;
    `arcade` = 3-5 arches in one style (round, round-column, gothic), some fallen to bare columns, a second run behind
    only when there are 3, floor tiles on a 2 m grid, maybe an end statue. Each piece is a module (rows `course0` /
    `course1` / `ground`, module mat stone or plant). Triangles: the frame (walls, arches, columns, stairs, statue) always
    builds; extras (upper courses, then floor, then rubble) are placed last and stop at 22k incl. ink (a 5-arch arcade
    with a stag can reach ~23k from its frame alone). No ink copy on walls / windows / arches / stairs / floors / grass /
    the stag statue.
  - **Merged draw calls**: `_kitBuild` hands every set piece to `EnvKits.mergeStructure(world, group)` (section setting
    **Merge buildings (fast)**, on): one mesh per material + one ink mesh, each vertex keeps its module index in the
    float attribute `pbMod`, `group.userData.pbModules = [{name, mat, row, box}]` (box in the group's frame). A city block
    drops from 150-500 meshes to 6-9. Merged geometries are freed with the world (`world.geos`).
  - **Material class** `EnvKits.matOf(name)`: wood / stone / brick / concrete / metal / glass / plant from the part name
    (a list entry can name it: `[part, kit, mat]`); kit props carry `out.mat`, set pieces `b.mat` -> item `it.mat`.
  - Measured (headless, triangles incl. ink): city block 13-20k, tower ~20k, ruin 15-25k, colonnade 8-16k; a city
    planet with 12 buildings draws ~270 calls in a close view.
  - Item option `placeholder`: false for merged (modular) pieces and natural ones (grand trees, rock faces); true for a
    solid man-made piece (the destruction thread leaves those out of generated worlds).
- Game boot (`main.js envKitsFirst`) loads the themes' kits before the first planet is built (capped at 20 s).
- Cost: with kit art the start planet renders ~2.5 M triangles per frame in a test (hand-made shapes ~0.7 M) but far
  fewer draw calls (~1,000 vs ~3,400). If a machine struggles, lower trees / grove density or switch Kit art off.
- World Studio 3D: "Planet 1 / 2 / 3" picker in the view bar previews each planet's theme. Opened straight from
  `World Studio 3D.bat` the browser can't read `v3/assets/env` by itself: click **Art folder…** once and pick that folder
  (remembered).


## Purposeful placement (Daniel 2026-12-25)

"Use the assets sparingly, not just spam them all over the place, but actually have a reason behind it." World Studio 3D
section **Purposeful placement** (`placement` in `characters/world3d.json`, on by default; off = the old even scatter).
Code: `v3/js/placement.js`, called from `world3d.js` (`Placement.plan` after the terrain / water / regions, `spot` from
`freeU`, `count` for how many of a kind, `coverOk` for ground cover, `finish` at the end). Every number gets a range like
the other sections.

- **Read the land**: a probe grid (~6 m apart) is read for its zone (peak, high, cliff foot, plain, valley floor, shore,
  water) only where it is tried.
- **Every piece comes from a place with a reason**: forests (shores, valley floors, mountain feet); forest-edge trees,
  shore trees, copses (small woods: what the edges and shores can't hold), a few lone trees on hills; rockfall (loose
  boulders of mixed sizes, a few stacks, fanned downhill from a cliff foot); outcrops (pillars on high ground); arena cover (2-3 uneven clusters of
  breakable cover just outside the start clearing, lanes between them); ruins (columns in a broken ring or row); crystal
  veins (gorges, valley floors, peaks); hamlets (buildings 2-4 together round a little square), yards (props round each
  building) and a few camps (props at a forest edge or shore). Places keep `site_gap_m` of open land between them, except
  pairs that belong together (a forest and its edge, a ruin at a forest edge, a camp by a shore). Places stay off the
  start clearing and the ground before a cave mouth. Pieces inside a place are spaced out (no clumps).
- **Ecotopes**: the ground look and kit theme change the mix (a rocky moon has almost no forests and more crystal veins,
  a desert keeps its trees by the water, a city planet has more hamlets).
- **Sparing**: `amount_pct` scales the per-1,000 m² numbers of pillars, trees, crystals, columns and props (forests keep
  their own density: fewer groves, still thick); a kind whose places are full stops. Grass grows in patches (thicker by
  forests, water and hamlets), stones only near rocks and cliffs, small crystals near veins. The number of buildings is
  kept: a building with no room in its hamlet starts a new one.
- **Check it**: World Studio's readout shows the open land (share of the planet more than 10 m from anything solid) and
  the places by reason; **Show placement reasons** draws a ring round each place in its reason's colour. Measured on the
  default settings: open land 23 % before, about 65 % now, with about half the solid pieces.

## The Three Worlds (Mr D 2026-12-27)
Three hand-planned planets, the only ones the game offers now: battles are fought on them and title > Wild world opens them. Older
planets are kept as baselines and listed under "Archive" in Monster Studio 3D and World Studio 3D.
- **The Wild** (the way UP, levels 1 to about 28): meadow, village, deep wood, ruins with a crypt, a mushroom cave, then the road up the horned
  mountain to the Unfallen King. **The Drowned** (the way DOWN): islands, reef, a sunken city, the trench, the throne under the sea.
  **The Burned** (the way IN): desert, canyon camp, scrap town, ashen city, the volcano, the molten core. One disaster ties them
  together: the dark crystal shards, denser toward each planet's end.
- Each is a normal saved planet (`characters/planets/The_*.planet.json`) that World Studio 3D opens and edits. Which planets are
  active, which are archived, and who lives where = `v3/js/worldset.js` (generated). Monster Studio's own changes win over that cast.
- The plans are code: `v3/tools/worlds/wild.js`, `drowned.js`, `burned.js` on the helpers of `kit.js`; `node v3/tools/worlds/build.mjs
  [planet] [--battle]` writes the planets, `casts.json` and `worldset.js` (`--battle` also makes The Wild the battle world,
  `characters/world3d.json`). **It overwrites edits made to those planet files in World Studio 3D**: save such an edit under a new name first.
- System setting `siblings` own / set: planets 2 and 3 in the sky of a battle are the ones made up around yours, or the set's.
- Life: only the planet you are at (and the one you leap at) is populated, so each may hold the full 340 creatures
  (`wildNear` in wild.js, `Pop.arrive` in creatures3d.js). A boss you beat stays beaten for its time, also after a leap.
- Lava: assets "Lava with depth" and "Lava filler". It glows, never drains and burns 4 % health twice a second.
- Creature place "On the sea floor" (`seabed`): walkers on the bottom. Swimmers keep their own depth, hunters come down to you.
- Under water the camera sees blue haze that darkens with depth (`v3/js/undersea.js`). Water setting "Sandy sea floor" (`sandy_bed`).
- Water setting "Sea fills caves" (`flood_caves`, default off): tunnels lower than the sea are full of water. Terrain setting "Pale peaks"
  (`pale_peaks`, default on): off = high ground stays green. A cave under a lake is dry for creatures too, as it already was for you.
- A boss in a cave takes the roomiest spot of its place and shrinks to that. In these worlds nothing grows past a fifth of the planet's radius
  (24 m; the mega wyvern's own settings reach hundreds of metres).
- 97 of the 132 creatures live here. The other 35 lack at least one basic move (idle, walk, hurt, death or attack) and wait for it.
- Not in yet: creatures hunting each other, real swimming (you walk on the sea floor), the stage-by-stage journey.

## Wild world: creatures in the world (Daniel 2026-12-26)

His pick from the team-mode rounds: Apex + Worldwalker together. "For now dont add any game mechanics yet, I first want to see
how the creatures play out in the world". Title screen > **Wild world**. Fighting came on 2026-12-27: section "Wild world fighting".

- **Who lives where** (`js/creaturecast.js` `WILD_PLANETS`): Heartland (r 120 m: elk, goblin shamans, slimes, wasps, rabbits; semi-boss
  Mountain troll; cave: Mushroom king), Overgrowth (r 96: elephants, hybrid spiders, small fry, wasps; Rootwalker; Titanoboa), Cinder (r 86:
  skeletons, demons, zombies; Hell drake; Blight queen). A herd = 4-8 of one kind + 1 leader (bigger, gold outline). About 180 creatures.
- **Your own worlds** (Mr D 2026-12-27): with saved planets in `characters/planets/`, title > Wild world asks which one. `wildWorld(id)` lays its settings over
  `WORLD_CFG` (`worldCfgSet`, worldlive.js), the normal battle code builds it, `wildEnd` puts the battle world back; worldlive.js waits meanwhile. No Worldwalker there
  (it flattens what stands in its way). Creatures in painted tunnels (`c.under`) walk on the tunnel floor (`_cvMode` 1), stay under the roof, and rock keeps them and
  the ones over them apart in a fight (`p.cvU`). Art that comes in late now rebuilds the planet once, when all of it is in (planet.js `kitsIn`), not once per file.
- **Behaviour** (`js/creatures3d.js`): herds wander with their leader, graze, keep apart; shy kinds run from you, bold ones turn and watch, bosses
  roar; all keep out of water, houses and steep ground. When the Worldwalker comes near, everything runs sideways off its path and
  the herd settles where it ends up; a mob cut off from its herd is put back once you are out of sight. A cave boss never leaves its cave.
  The clip plays at the real ground speed (`walk` / `run` in heights per second), so feet do not slide.
- **Worldwalker**: sleeps as a hill on Heartland, 90-125 m from the start. At 10:00 (`settings.wildWakeMin`) it gets up in 13 s and walks wandering laps for good.
  Feet are planted on the real ground (two-bone IK), each step shakes the camera by distance and flattens the trees and houses under it. Built by `tools/worldwalker_bake.mjs`.
- **Mode** (`js/wild.js`): own planets made from the planet presets (`wildCfg(i)`, read by planet.js `planetReset` and space3d.js `sysBuild`);
  `characters/world3d.json` and the normal fight are untouched. The other side is training's phantom at height 0 (a phantom that copies your height lifts flyers for ever).
  Tag swaps in place. Clock and creatures stop with the pause.
- **Keys**: N next creatures (goes through every planet), M go to the Worldwalker, B wake it now, U two hours later, H hide the panel and name tags. Hold V = planet leap as always.
- **Hurt / death / dead / attack** (Daniel 2026-12-26: "being hit - flinching back, dying - falling to the ground, dead - laying on the ground
  (this can be ragdolled), basic attack - simple hitting animation"): all 18 creatures of the world have all four. Each is the model's own clip where
  that one reads well in the game, else one made by `tools/creature_moves` (its README; the list of own clips kept = `OWN_*` in its `make.sh`): key
  poses per body type (biped / four-legged / many-legged / snake / slime) in `specs.js`, eased with per-bone lag, feet planted by IK, on the ground
  every frame, the end of a death settled ragdoll-style (torso to the ground, loose limbs swung down by gravity, nothing through the floor).
  `dead` = the last frame of its death. A reviewer agent scored every creature 8+/10 on contact sheets (6 rounds, the last one picking own vs made).
  Runtime (`creatures3d.js`): `Pop.hurt(c, to)` / `Pop.attack(c, to)` play once, it stops and turns to `to`; `Pop.kill(c)` = death then dead (a flyer
  drops to the ground first), no thinking or moving, up again after 20-25 s (`revive`); `Pop.nearest(P, u, m)`. Clip test keys on the
  nearest creature within 40 m: **Z** attack, **O** hurt, **X** die. After a `creatures_bake.mjs` rebake of these 18, run `tools/creature_moves/make.sh`.
- **Library creatures** (Daniel 2026-12-26): 76 of the 105 in `creaturelib.gen.js` have walk / hurt / death / dead / attack (+ idle where it
  lacked one; plants and objects stay in place) made by `tools/creature_moves` `make_lib.sh` (generic makers per body type in `lib.js`, bones per
  creature in `roles.js`), reviewed 8+/10. The other 36 keep their own clips for now (`lacks` still lists what is missing; HANDOFF).
- **Settings**: wake time, planet size %, herds %, Worldwalker size %.
- **Cost**: one draw + one outline per creature, outline and thinking rate drop with distance, at most 2 new bodies a frame, light ground cover only
  (`WILD.coverTris`). About 0.5 ms of script a frame headless; the frame rate on a real graphics card is not measured.
- **Creature library** (Daniel 2026-12-26: "fill up the enemy repository with all the shortlisted creatures"; 9 of Mr D's own downloads since): 132 creatures + the Worldwalker. The first 18
  are in `creaturecast.js` and live in the world; the other 114 are in `creaturelib.gen.js` and stand ready (Monster Studio 3D places them).
  Every entry has `role` (mob monster leader semiboss boss animal plant prop), `themes` (forest meadow jungle swamp desert snow cave fire ruins sea sky village tech
  night), `clips` (idle idle2 walk run attack attack2 attack3 hurt death special), `made` (a frozen pose put in as idle because it came without a usable move; the butterflies' wing beat, a shape change in the original, is rebuilt with two hinges),
  `lacks` (of idle walk attack hurt death: the to-do list for the animation work), `held: 'moves'` (its own moves may come from Mixamo, which may not be shared
  in a public repo, so the file has one pose), `still: 'walk'` (no idle: stands with its walk almost stopped), `swim`, `hover`, `tris`, `credit`.
- **Models**: `assets/creatures/*.glb`, credits in `assets/creatures/CREDITS.md` (generated). To add or change one: a line in `tools/creatures_lib.mjs`, then
  `node tools/creatures_bake.mjs <downloads folder> <out folder> [ids]` (needs `@gltf-transform/core|functions|extensions`, `meshoptimizer`, `sharp`), copy the .glb files
  to `assets/creatures/`, then `node tools/creatures_gen.js <credits.json> [picture folder]` (playwright): it measures size, lowest point, middle and foot speed, and with
  a picture folder draws every move beside an arrow for "forward". Do not edit `creaturelib.gen.js` by hand.

## Wild world fighting (Mr D 2026-12-27)

"Implement the interaction between player and monsters, damage, behaviours, xp and everything associated with those". `js/wildfight.js`, hooks in
`combat.js` / `fighter.js` / `fxlive.js` / `training.js` / `ult3d.js` / `wild.js` / `creatures3d.js`; settings in Monster Studio 3D (`monsters3d.js`).

- **Your hits**: the creatures near you (12 nearest within 45 m, plus every one fighting you) each get a body-less stand-in fighter on their spot of the sim
  plane (`world.flatOf`). `foesOf(0)` = these, `enemyOf(you)` = your target (lock-on keeps it, else the nearest in front, changed only when clearly better).
  So FX, shots, stand-in melee and tracked ultimates hit creatures through the fight's own `damage()` (hit-stop, numbers, combos, stagger). Hit size =
  the creature's body (`hitR`, `cH`). Defence: damage x 100 / (100 + defence). Knockback x "Knocked back" % / sqrt(size / 1.8); the creature slides and
  is thrown up with the stand-in (`c.hold`, `c.lift`). A hit staggers it (flinch clip) only past its **poise**; light hits on a big monster just hurt.
- **Behaviour** (per monster, "In a fight"): Attacks you on sight (inside "Comes for you at", further for a higher level than you), Fights back when hit,
  Runs away when hit, Never fights. Group mates within the world's "Group joins in within" join. Only "Attack you at once" of them come in to strike; the
  rest circle round you on uneven rings and swap in. A strike: a warning ring on the ground, its attack move, the hit lands part way through (jittered)
  if you are still in reach, in front and not above it; **Pounces** % of strikes leap in from a few metres; crits = 1.5 x and one weight heavier; big
  bodies (> 4 m) hit one weight heavier. The hit goes through `damage(stand-in, you)`: dodge, block and parry work, a parry staggers it.
  **Fury** (bosses): at 60 % and 30 % HP a roar, a ground slam round it, 30 % faster attacks after. **Give up after** s with no hit either way, too far
  from home or from you: it runs home, untouchable, and heals.
- **Beaten**: death, lies 8 s, sinks away, back after "Back after defeat" near its group, 60 m or more from you (`Pop.slay` / `Pop.back`).
- **XP and levels** (per fighter, browser localStorage `pbWildLevels`): its XP stat at its level x the level gap (+8 % a level above you, at most +50 %,
  full down to 2 below, nothing at 6 below); the fighter on the field gets it all, the bench "XP for the team on the bench" %. A level needs "Kills for a
  level" x a same-level Mob's XP. Each level: +8 % HP, +8 % damage (`lvMul`, `WF_GROW`), the same as a creature's default growth; a creature's
  defence no longer grows with its level, so a fight with a creature of your own level is as long at level 30 as at level 1 (Daniel 2026-12-27:
  "kill them after a combo or two"). **Bonus XP** (added together, world settings): first kill of each kind (+100 %, localStorage `pbWildSeen`),
  pack leader (+50 %), Secret / hidden creature (+100 %, per-monster tick, on by default for cave dwellers that are not bosses), semi-boss / boss (+100 %). Panel: level + XP bar, how many creatures fight you; tags: health bar once
  hurt or fighting, your target underlined.
- **You**: healing only once nothing fights you (5 %/s after 4 s; the bench the same rule). 0 HP = down (stunned), the next standing team-mate comes in as soon
  as it can; down ones get up at 25 % HP after 10 s of quiet. All down = DEFEATED, back at the start after 2.6 s with full HP, every creature lets go. No XP lost.
- **Settings** (Monster Studio 3D): per monster In a fight, Comes for you at, Attacks every, Staggers (poise), Pounces, Fury, plus the stats (HP, attack,
  defence, crits, knocked back, XP, growth, back after defeat). World: Monsters fight, Attack you at once (2, Daniel 2026-12-27), Give up after (8 s), Group joins in within
  (16 m), Kills for a level (12), XP for the bench (50 %). Defaults by rank (Claude's picks): animals run, mobs hunt at 10 m, monsters / leaders 16 m,
  semi-boss 22 m, boss 28 m with fury, scenery never.
- **Hit decisions** (Daniel 2026-12-27): the old 2D random sidestep (a normal lands 20-36 %) never applies when your own Hands-on fighter
  attacks or is attacked (`youCtl`, combo.js); your stick turns an attack only in its wind-up, until its first hit moment (`htLive`, hittime.js).
  Hit stop: FX Studio 3D section **Hit stop** per action (`action_settings[a].hitstop_ms`, 0 = by weight 55 / 95 / 145 / 190 ms), capped at
  240 ms (`HS_CAP_MS`); the victim shakes side to side on the ground, up and down in the air, fading over the freeze, the attacker a little (anim.js).
- Not yet: ranged / special creature moves (one attack move each), loot, the Worldwalker as a fight, creatures fighting each other.

## Mr D's own downloads + the Local pack (Mr D 2026-12-26)

46 Sketchfab files he downloaded, sorted into the libraries. The ones with an open licence are in this public repo, the rest are in a pack that only lives on his PC.

- **In the repo**: 9 creatures (last section of `tools/creatures_lib.mjs`), 9 bodies `characters/bases/downloads/*.glb` (`dl_*` in `char3d.js` `C3D_BASES`; game joint names,
  their own moves left out, `noface` = a mask, helmet or a head without separate eyes, so Face Studio lists it under "No face to move"), the weapon `dragonslayer`
  (`weapons3d.js`), 5 kits in `assets/env` (`slum_village`, `giant_trees`, `navy_ship`, `black_hole`, `townspeople`) and the painter ground `overgrown_cobble`.
  Credits: the CREDITS.md of each folder.
- **Two more Narutos (Mr D 2026-12-27, "unpack and implement these naruto rigs")**: `Naruto_LowPoly.glb` (Sage mode, low poly) and `Naruto_Part2.glb`, made by
  `node v3/tools/base_download.mjs <in.glb> <out.glb> [--map bones.json] [--drop-material Line] [--pose "Bone:x,y,z"] [--height 1.7] [--keep-moves]`
  (needs `npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions gl-matrix`): the export's wrapper nodes / cm scales baked into one
  metre, +Y-up skeleton, every vertex re-bound at its own rest spot (skin weights untouched), RIG_SPEC names + `pb_bone_map`. The low poly's black "Line"
  outline shells are dropped (the game draws its own ink) and its run clip left out. Part 2's bones were all `ID23`..`ID112`: named by hierarchy and position,
  face bones kept as own bones `Face_1..17`, headband ties `HeadBack_L1-4` / `R1-4` turned 65 degrees down (`--pose`) so they hang behind instead of sticking
  straight out as modelled.
- **Sasuke (Mr D 2026-12-28, "unpack and add this sasuke model to the project")**: `Sasuke.glb` (`dl_sasuke`), a static model with no skeleton. Made by
  `python -I v3/tools/base_autorig.py <in.glb> <out.glb>` (needs numpy + pillow): 65 RIG_SPEC bones with fingers, joints read off the mesh's cross sections, weights
  worked out per body part. Meshes: Face, Eye_R, Eye_L, Mouth, Hair (swings), Robe (robe + rope belt: lies over the thighs by its weights; swing chains let the
  trousers through), Pants, Skin, Shirt, Sword (stiff on the lower back, its own mesh so it can be hidden). The covered
  trousers and what the sleeves hide sit up to 3.5 cm further in than modelled, so they do not come through the cloth. Lucia's face rig fits (`facefit.js`); fully shut
  eyes crumple a little. Known limits: an arm swung far back meets the sword's grip, the sword goes through the floor when he lies down, small dark spots at the
  armpit or the back of a sleeve when an arm hangs or swings far back. Character Studio takes a new character's starter outfit off when a downloaded body is picked (and puts it back on a plain body).
- **Model sets**: `EnvKits.SETS` (`envkits.js`) = [kit, painter group, what it is, {piece: label}]. Every piece gets its own tile in the Asset painter
  (`worldpaint.js` catalog), at the size it was made. Groups "Vehicles & ships" and "People" are new. They are scenery: the people stand still, the ship does not sail and is stiff (its ends hang a little over a small planet). What a piece breaks like = `SET_MATS`.
  `EnvKits.CURVE` = wide flat sheets of ground (a beach, a desert floor): `build(.., {curve: R})` lays them round the planet, or their edges would hang in the air.
- **Local pack**: `v3/local/pack.js` (`const PB_LOCAL = {creatures, kits, sets, curve, bases, weapons}`) + `v3/local/creatures`, `v3/local/env`, `characters/bases/local`,
  `characters/weapons3d/local_*.glb`. The game and every studio load `pack.js` right after three.js; `creaturelib.gen.js`, `envkits.js`, `char3d.js` and `weapons3d.js`
  add what it lists. No pack = one "not found" line in the console and nothing else changes. **Never commit or upload it** (licences that do
  not allow a public repo): `.gitignore` and `upload_game.py` both leave it out, Rig Forge's copies of its creatures (`characters/monsters/<id>.glb`) included; Update V3
  brings both files and the zip holds them too. A fighter .glb built on a pack body holds that body: do not upload it either. Update V3 never deletes extra files, so
  the pack survives updates. The zip is in the project files under `new-assets/`.

**A fighter from a base body (Mr D 2026-12-30, Sasuke).** A base body only becomes a fighter with a folder in
`characters/`. `characters/Sasuke/` holds `character.json` + `Sasuke.char3d.json` (what he looks like); its
`"moves_from": "bases/downloads/Sasuke"` makes `build_kits.py` read the clips and FX live from that base's `.glb` and
`.fxkit.json`, so work saved on the base in Rig Forge 3D / FX Studio 3D reaches the game. A `.glb` / `.fxkit.json` in the
fighter's own folder would win. The grip saved in Rig Forge (`pb_rig3d.attach`) is applied by `glbGrip` (glbody.js).
`action_defaults` in `character.json` fill in conditions / cooldowns the FX file does not have yet (without conditions the
computer never uses a special).

## Monster Studio 3D (Mr D 2026-12-26)

"Edit the monsters in terms of their stats, levels, times of spawn, areas to spawn in ... as intuitive as possible, start to play it myself."
`Monster Studio 3D.bat` -> `v3/tools/monsterstudio3d.html` (page `v3/js/monsterstudio.js`, runtime `v3/js/monsters3d.js`, population `creatures3d.js` `Pop`).

- **Flow**: pick (left, with pictures, search, "Not placed yet") -> tune (right) -> Planet map (middle) -> Play. The bar under the preview always names the next
  thing to do (Place it for me / Fix it / Play). Undo / redo, auto-save, unsaved work kept in the browser.
- **File** `characters/monsters3d.json` (`pb_monsters3d`): `world`, `monsters` (only what differs from the defaults; an id that is not in `CREATURES` + `base` = a variant
  of your own) and `edited` (models with changed moves). Packed by `build_kits.py` into `data/monsters.gen.js`; the running Wild world re-reads the file every second
  and touches only the monsters that changed (`wildLive`, `Pop.reload`): size, levels, name, stats and behaviour go onto the creatures where they stand, a new group size
  re-forms the group on the same ground, a new place finds new ground. A new planet seed rebuilds the world. A file that cannot be read is only replaced by the Save button (old one kept as `monsters3d.unreadable.json`). No file = the old Wild world.
- **Never edit model facts here**: `creaturecast.js` (first 18) and `creaturelib.gen.js` (the rest) own them. Defaults come from `role`, `themes`, `size`; new entries
  show up by themselves as "Not placed yet" and only enter the world once given a place.
- **Works in the game now**: everything, the combat stats and fight behaviour too (README "Wild world fighting").
- **Places**: planet + area (plains, among trees, high ground, valleys, lake shores, water, town, farmland, swamp, desert, cave, near the start, a spot you pick) +
  groups. Region and spot areas are kept to. Swamp dwellers wade (`c.wade`: a swamp is mostly shallow water), never deeper than their belly. A planet without the area = nobody comes, and the studio says so. Hard cap `MAX_ALIVE` 340 in the world: bosses first, then a group each in turns. A place with no free ground is tried again every 8 s.
- **Time**: `world.day_min` real minutes a day, `start_hour`, dark nights (lights, haze, sky dome). Groups come in out of your sight (in a small place you stand in, they grow in a few steps away) and walk off before they go.
- **Your own worlds** (Mr D 2026-12-27: "select any of the created worlds that I've made"): the **World** menu (top left) = the Wild world or any planet saved in
  World Studio 3D (Asset painter > Save planet = `characters/planets/<name>.planet.json`, all its planets). List, map, "Place it for me", "Place all" and Play follow
  it; a place's Planet menu lists every world, so a place can be moved. A spawn carries `world: <file name>` (nothing = the Wild world). Read from the linked
  folder, else from the folder's own page (`file://`); new, changed and deleted files are picked up when the window gets focus. Same ground as the game:
  `Monsters3D.ownPlanet` mirrors `sysBuild`. "Inside a cave" also means painted caves and tunnels (`Monsters3D.tunnels`): walkers in the dry ones, swimmers in
  the flooded ones, sized to fit. Planets kept only in a browser (World Studio without a linked folder) cannot be seen: save them with the folder linked.
- **Same planets every time** (`world.seed`): the map is the game's own land (same settings `planetCfgs`, same seeds; checked equal at Planet size 100 %). Off = new land every visit; picking
  a spot switches it on.
- **Link the `characters` folder**, never the game folder or `v3`: this window's browser profile is `v3/.window-profile`, and Chrome / Edge refuse any folder that contains the running profile.
- **Place all for me** (list on "Not placed yet", follows the search): one group each where `Monsters3D.suggest` puts it (planet + area from `themes`).
- **Play** = `index.html?wild=1&see=<id>&place=<n>[&world=<file name>]` (tries that place, then the others; makes room when the world is full; `&draft=1` = unsaved settings through localStorage). The .bat opens the studio in the game's window profile with file access.
- **Moves**: "Edit moves in Rig Forge 3D" copies the model to `characters/monsters/<model>.glb` under a node `pb_monster_fit` (metres, feet on the floor, facing forward);
  `creatures3d.js` takes the node out again. FX Studio 3D cannot open creatures (no `.fxkit.json`): they attack with their attack move only.

## Anime filter (Daniel 2026-12-27)

The whole game drawn as cel-shaded anime: Daniel's pick of five options was "option 3", three.js's own toon material plus
its OutlineEffect add-on. `v3/js/anime3d.js` (`Anime.render(scene, cam)` replaces `renderer.render` in `main.js`):

- **3 tones:** every lit material is a `MeshToonMaterial` on one shared 3-texel ramp (shadow / mid / light). The game's own
  3-step ramps are switched to it; standard / phong / lambert materials get a toon twin (colour and emissive shared by reference,
  so hit flashes and tints still show). Custom ramps (moss / vines in `growth3d.js`) are left alone.
- **Light lean:** for the draw only, the sky light is x0.45 and the sun x1.4 (Wild world sets its lights every frame, so the
  lean is applied around each draw and taken off after it), so the three bands read instead of one flat tone.
- **Ink:** `v3/lib/OutlineEffect.js` (three.js r128, MIT) draws an even screen-size line round every solid mesh. Vendored with
  small edits marked "Project Behavior V3": the planet bend uniform, `PB_NOBEND`, live thickness and a per-mesh
  `userData.noInk` opt-out. No line on shader / additive / see-through / unlit FX and shells (the camera stands inside the
  atmosphere shells: their hull would black out the sky), alpha-cut leaf cards, decals, flat two-sided sheets, or the
  hand-made BackSide ink hulls.
- **Ink on characters only (Daniel 2027-01-01, lighter frames):** the outline goes on bodies and what they carry. Settings >
  Scenery outlines (off) puts it back on the scenery too. The fences and the planet ground no longer carry their own
  hand-made hulls, and both outline passes share one matrix update.
- **Anime paint:** picture and game-drawn canvas textures (128 px and up) on non-world-body toon materials are averaged small,
  blurred and stepped in brightness (hue kept), so photo ground / rock / walls read as flat paint (a canvas the game keeps
  redrawing is left alone after 3 repaints). Plain vertex-painted meshes (planet land, mountains) get `paintRegions`: their
  colours gathered into a 12-colour palette of the world's own design colours, each facet snapped to it, lone specks taking
  their neighbours' colour. Ground-paint strokes (`groundpaint.js`: snow caps, cobbles, gravel) are pulled 85 % toward their
  ground's own flat colour at the `PB_FLAT` marker in its shader. Body textures are left alone.
- **Bodies:** every skinned mesh (and what a bone carries) gets a body lift: dark paint's value raised to a readable base with
  its hue kept (so a navy suit shows all 3 tones instead of three near-blacks), plus a thin light rim on the sun side. Thin
  carried weapons get no ink (their hull was only scribble).
- Settings: Anime filter (on / off), Anime ink (outline %, 0 = none), Anime shadow (shadow tone %), Anime paint (on / off),
  Anime body lift (%), Anime rim (%).
- Related weight savers (same date): ground cover keeps every tuft in `c.im` (on a layer the camera skips) and draws a
  child mesh with only those in view, this side of the curve and within Settings > Grass distance (`World.cullCover`,
  `planet.js coverFrame`); a fence section is one mesh; other planets show full detail only within `bubble_m`; the parts of
  still scenery have `matrixAutoUpdate` off (call `updateMatrix()` if you move one).
  Off puts every material, ramp, light and texture back.
- Not yet: the V3 studios still draw without it (game only). Checked headless only (software GL), not on Windows; the frame
  cost of the outline pass (every solid mesh drawn twice) is not measured on a real GPU, and the first paint of a big planet
  mesh (`paintRegions`, up to 1M vertices) runs once inside a frame.

## Heavy attacks, projectiles, grab, special mode

Keys: X heavy (mouse back), Z projectile (mouse forward), left click + X grab, B special mode, H drop a form.
Pad: X light, Y heavy, RB projectile, hold RT = specials + mode, hold LT = EX, flash cancel, ultimate.
Code: `js/moves2.js` (game), `js/stdacts.js` (which move borrows which; used by the game, FX Studio 3D, Rig Forge 3D).
FX Studio 3D adds the missing moves when a character opens (Save keeps them), with a Damage (%) field.
Rig Forge 3D lists them greyed; a click makes the clip. Wild world test keys moved to 7 / 8 / 9, 0 (wake) and ` (panel).
