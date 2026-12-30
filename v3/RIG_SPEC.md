# V3 rig + animation spec

The rules a 3D fighter (.glb) must follow so V3 and the Rig Forge 3D importer can use it.
The machine-readable copy is `rig_spec.json` (same content; the importer and the Blender
check script read that file). If the two ever disagree, `rig_spec.json` wins.

Decisions (Daniel, 2026-11-22):

- Skeleton: **Mixamo-compatible** bone names, so Mixamo stock moves drop straight in.
- Required beyond the body: **fingers**, a **small face set**, **weapon bones**.
- No secondary-motion chains (hair / cloth) in the standard rig for now.
- Moves: the current FX Studio actions, plus a **locomotion set** and **hit reactions**.

## 1. Units and orientation

| What | Rule |
|---|---|
| Units | 1 Blender unit = 1 m |
| Height | 1.5 to 2.0 m (default 1.7 m). The game scales the model so its standing height = 28 px (one body). |
| Facing | The character faces Blender's Front view (-Y). The glTF exporter turns that into +Z, which three.js expects. |
| Origin | Between the feet, on the ground. |
| Rest pose | T-pose or A-pose (arms 0 to 45° below horizontal). |

## 2. Skeleton

Names are Mixamo's. A `mixamorig:` / `mixamorig_` prefix is allowed; the importer strips it.

### Body (25 bones, required)

```
Hips
├─ Spine ─ Spine1 ─ Spine2
│                    ├─ Neck ─ Head ─ HeadTop_End
│                    ├─ LeftShoulder ─ LeftArm ─ LeftForeArm ─ LeftHand
│                    └─ RightShoulder ─ RightArm ─ RightForeArm ─ RightHand
├─ LeftUpLeg ─ LeftLeg ─ LeftFoot ─ LeftToeBase ─ LeftToe_End
└─ RightUpLeg ─ RightLeg ─ RightFoot ─ RightToeBase ─ RightToe_End
```

### Fingers (40 bones, required)

`{Left|Right}Hand{Thumb|Index|Middle|Ring|Pinky}{1..4}`, each chain parented to its hand.
Segment 4 is the tip end bone. Example: `RightHandIndex1 → RightHandIndex2 → RightHandIndex3 → RightHandIndex4`.

### Face (required)

Mixamo has no face rig, so these are added in Blender.

- **Bones** (children of `Head`): `Jaw`, `LeftEye`, `RightEye`.
- **Shape keys** (exported as glTF morph targets):
  - Required: `Blink_L`, `Blink_R`, `Mouth_Open`.
  - Optional: `Brow_Angry`, `Brow_Up`, `Brow_Sad`, `Mouth_Smile`, `Mouth_Grit`, `Eyes_Wide`.

### Weapons (required when the character uses a weapon, else optional)

| Bone | Parent | Where |
|---|---|---|
| `Weapon_R` | `RightHand` | grip, in the palm (main weapon) |
| `WeaponTip_R` | `Weapon_R` | weapon tip |
| `Weapon_L` | `LeftHand` | grip (second weapon) |
| `WeaponTip_L` | `Weapon_L` | second weapon's tip |

- The weapon mesh is skinned 100 % to its `Weapon_*` bone.
- To swap hands mid-move, key a Child Of constraint on the weapon bone in Blender, then bake the action.

## 3. Anchors (FX Studio / Rig Forge ids → bones)

The FX keep using today's anchor ids. The importer reads each one from a bone.
"start" = the bone's head, "end" = its tail.

| Anchor | Bone | Point |
|---|---|---|
| `root` | `Hips` | dropped to the ground |
| `hip` | `Hips` | start |
| `chest` | `Spine2` | middle |
| `neck` | `Neck` | start |
| `head` | `Head` | middle |
| `shL` / `shR` | `LeftArm` / `RightArm` | start |
| `shB` | `Spine2` | end (back of the shoulders) |
| `elL` / `elR` | `LeftForeArm` / `RightForeArm` | start |
| `haL` / `haR` | `LeftHand` / `RightHand` | start |
| `hpL` / `hpR` | `LeftUpLeg` / `RightUpLeg` | start |
| `knL` / `knR` | `LeftLeg` / `RightLeg` | start |
| `ftL` / `ftR` | `LeftFoot` / `RightFoot` | start |
| `wtip` | `WeaponTip_R` | start (no weapon: `RightHandMiddle4`) |
| `wtip2` | `WeaponTip_L` | start (no weapon: `LeftHandMiddle4`) |
| `figure` | — | the fighter's position, not a bone |
| `target` | — | the enemy, not a bone |

Some characters have extra 2D anchors (`coat_f`, `coat_b`, `xl1`..`xl6`). They have no standard
bone; the importer lets you point each one at any bone.

## 4. Animation clips

- **30 fps.** One Blender Action per clip. The clip's name is the game action name below.
- **In place.** The sim moves the fighter. The hips may bob up and down but stay over the origin
  (Mixamo: tick "In Place").
  Exception (2026-11-23): an attack / action clip may travel; V3 turns hips ground travel of >= 0.25 m into root
  motion (README "Root motion"). Locomotion, hit reactions, dodges and switches stay in place.
- **Timing in the game** comes from the character's action length (frames × frame ms), as now.
  The importer stretches each clip to fit, and you set hit / release frames there, not in Blender.
- A missing optional clip plays its **fallback** (which may fall back again).

### Core (FX Studio actions)

| Clip | Loop | Required | Fallback |
|---|---|---|---|
| `idle` | yes | yes | |
| `run` | yes | yes | |
| `attack_normal` | | yes | |
| `attack_normal_N` (N = 2..9, chain steps) | | | `attack_normal` |
| `attack_special` | | yes | |
| `attack_special_N` | | | `attack_special` |
| `attack_special_ex` (Shift + Ctrl + left click, EX: one energy bar) | | | `attack_special` (played boosted) |
| `attack_special_2_ex` (Shift+L, EX) | | | `attack_special_2` (played boosted) |
| `ultimate` | | yes | |
| `ultimate_N` | | | `ultimate` |
| `attack_hold` (left click held) | | | `attack_normal` |
| `attack_special_hold` (Ctrl + left click held) | | | `attack_special` |
| `attack_special_2_hold` (L held) | | | `attack_special_2` |
| `ultimate_hold` (wheel click held) | | | `ultimate` |
| `attack_air_normal` (left click airborne; chain `_2`, `_3` ...) | | | `attack_normal` |
| `attack_air_special` / `attack_air_special_2` / `attack_air_ultimate` (Ctrl + left click / L / wheel click airborne) | | | the plain key's clip |
| `attack_dash_normal` (left click dashing; chain `_2`, `_3` ...) | | | `attack_normal` |
| `attack_dash_special` / `attack_dash_special_2` / `attack_dash_ultimate` (Ctrl + left click / L / wheel click dashing) | | | the plain key's clip |
| `attack_air_dash` (any key, airborne + dashing) | | | `attack_normal` |
| `idle_ultimate` | yes | | `idle` |
| `defend` | | yes | |
| `defend_reflect` | | | `defend` |
| `defend_recovery` (guard break) | | | `stagger` |
| `parry` | | | `defend` |
| `parry_counter` (counter attack after a timed parry of a melee / ranged melee hit; none = the next normal attack) | | | `attack_normal` |
| `switch_in` | | | `dash` |
| `chain_attack` (team chain attack: a partner cuts in on a dazed target, then leaves) | | | `switch_in` |
| `switch_out` | | | `dodge_back` |
| `transform` (the change into Form 1, and into any form without its own) | | | `ultimate` |
| `transform_N` (N = 2..5, the change into Form N) | | | `transform` |

Hold actions (Daniel 2026-11-28): a held attack key plays its `*_hold` action (README "Hold attacks"). Each can have
versions `<hold>_<pos>`, `<hold>_<dir>` and `<hold>_<pos>_<dir>`, pos = `up` (R held) / `down` (F held) / `air`
(airborne), dir = `fwd` / `bwd` / `left` / `right` (WASD against the facing), e.g. `attack_hold_air_bwd`. A missing
clip falls back pos_dir > pos > dir > plain hold > the tap clip. Add the versions by hand (+ Action) in Rig Forge 3D.

Air / dash attacks (Daniel 2026-11-29): `attack_air_<slot>` plays instead of the key's plain action while airborne,
`attack_dash_<slot>` during a Space dash, `attack_air_dash_<slot>` when both; slot = `normal` (J, chain steps `_2`, `_3`
...) / `special` (K) / `special_2` (L) / `ultimate` (I); the mode alone (`attack_air`, `attack_dash`, `attack_air_dash`) =
any key (README "Air + dash attacks"). A missing clip falls back air_dash slot > air_dash > air slot > air > dash slot >
dash > the plain key's clip (chain step N first at each level).

### Locomotion

| Clip | Loop | Required | Fallback |
|---|---|---|---|
| `dodge` (forward / generic) | | yes | |
| `dodge_back`, `dodge_left`, `dodge_right` | | | `dodge` |
| `walk` | yes | | `run` |
| `sprint` | yes | | `run` |
| `dash` (burst forward: snap, dash-in) | | | `dodge` |
| `jump` | | | `idle` |
| `air` (airborne / flying idle) | yes | | `idle` |
| `air_move` | yes | | `air` |
| `fall` | yes | | `air` |
| `land` | | | `idle` |
| `turn` (180° on the spot) | | | none = instant turn |
| `run_back` (moving away from where it faces) | yes | | `run` |
| `run_left` / `run_right` (sideways while facing the target) | yes | | `run` |
| `run_stop` (a ground run comes to a stop, 0.25 s) | | | `idle` |
| `jump_start` (take-off + rising fast) | | | `jump` |
| `jump_air` (airborne part of a jump: apex + coming down) | yes | | `fall` |
| `jump_land` (touch-down) | | | `land` |

Directional locomotion (Daniel 2026-11-26). V3 fighters keep facing their target while they move, so the game
compares the movement direction with the facing: within 45° = forward (`run`, or `sprint` at sprint Lv2 / Lv3),
past 135° = `run_back`, else `run_left` / `run_right` (sprinting sideways or backward uses these too). A forward
snap plays `dash` when the body has its own `dash` clip (else `sprint`, as before). Fast fall keeps `fall`.
The old `jump` / `fall` / `land` clips still play through the fallbacks, so existing characters look the same until
they get the new clips.

### Flight (kit flight on only)

| Clip | Loop | Required | Fallback |
|---|---|---|---|
| `fly_forward`, `fly_back`, `fly_left`, `fly_right` | yes | | `air_move` |
| `fly_incline` (climbing) | yes | | `air_move` |
| `fly_decline` (descending) | yes | | `air_move` |

A flyer hovering still plays `air`. When it moves, the bigger of its vertical speed and its ground speed picks the
clip: incline / decline, or the ground direction (same sectors as the runs).

### Hit reactions

| Clip | Loop | Required | Fallback |
|---|---|---|---|
| `hit_light` | | yes | |
| `hit_heavy` | | | `hit_light` |
| `hit_air` | | | `hit_heavy` |
| `impact` (used by some FX Studio files) | | | `hit_light` |
| `stagger` (parried / perfect-parry) | | | `hit_heavy` |
| `knockdown` | | | `hit_heavy` |
| `getup` | | | `idle` |
| `ko` (ends on the floor, last frame held) | | yes | |

### Form clips (transformations)

A character with Transformations (FX Studio 3D, `transform3d`) can give any clip a version for one form: name it
`<clip>@<N>` (N = 1..5), e.g. `idle@1`, `run@2`, `attack_special@1`. While the fighter is in Form N the game plays
`<clip>@<N>` when it exists (checked for the picked clip, then for the clip it falls back to), else the usual clip.
Rig Forge 3D: Spec row, pick Form N to list / Create the missing `@N` clips (each starts from its base clip).

**Minimum set for a playable fighter (9 required clips):** `idle`, `run`, `attack_normal`,
`attack_special`, `ultimate`, `defend`, `dodge`, `hit_light`, `ko`. `walk` and `sprint` are
recommended next.

### Standard moves (heavy, projectile, grab, special mode)

List shared by the game and both tools: `js/stdacts.js`. A character without its own version borrows another move's timing, settings and effects.

| Clip | Plays without its own | What it is |
|---|---|---|
| `attack_heavy` | `attack_normal` | heavy chain hit 1 (X / Y button) |
| `attack_heavy_N` | `attack_heavy` | heavy chain step N = 2, 3 |
| `attack_heavy_launcher` | `attack_heavy` | heavy after 1 light hit: launches |
| `attack_heavy_sweep` | `attack_heavy` | heavy after 2 light hits: knocks down |
| `attack_heavy_finisher` | `attack_heavy` | heavy after 3+ light hits |
| `attack_heavy_hold` | `attack_heavy` | charged heavy |
| `attack_heavy_hold_air` | `attack_heavy_hold` | dive slam |
| `attack_air_heavy` | `attack_heavy` | air heavy chain (_2 = knock away) |
| `attack_dash_heavy` | `attack_heavy` | heavy out of a dash |
| `attack_projectile` | `attack_normal` | throw; built-in shot unless the action has damaging FX |
| `attack_projectile_hold` | `attack_projectile` | charged throw |
| `attack_air_projectile` | `attack_projectile` | throw in the air |
| `grab` | `attack_normal` | light + heavy together |
| `mode_on` | `transform` | special mode on |
| `mode_off` | `idle` | special mode off |
| `<clip>@M` | `<clip>` | special mode version of attack_special, attack_special_2, ultimate, attack_projectile |

## 5. Export (Blender glTF)

- File: `characters/<name>/<name>.glb`, beside `character.json` and `<name>.fxkit.json`.
- Format glb, +Y up, selected objects (armature + its meshes).
- Mesh: apply modifiers, UVs, normals.
- Skinning on (4 weights per vertex at most). Shape keys on, with "Use Sparse Accessor if better" OFF
  (`export_try_sparse_sk = False`): three.js r128, which V3 uses, fails on the empty sparse shape keys Blender writes.
- Animation on, mode **Actions**, always sample, 30 fps.
- Materials: exported, but the game swaps them for its toon / ink look and keeps the base colour texture.

### Budget (proposed, can be changed)

*These limits are my proposal for 8 fighters in a browser, not measured yet.*

| | Max |
|---|---|
| Triangles | 30,000 per fighter |
| Bones | 100 (the standard rig is about 72 with weapons) |
| Texture size | 2048 px |

## 6. Mixamo route

1. Upload the model (T-pose) to Mixamo, auto-rig it with fingers ("Standard Skeleton").
2. Download each move as FBX, "In Place" ticked, 30 fps; the first one "With Skin".
3. In Blender: import the FBX files, rename each Action to its clip name above.
4. Add `Jaw`, `LeftEye`, `RightEye`, the weapon bones and the shape keys.
5. Export the .glb as in section 5.

## 7. Rigify route

Rigify's deform bones (`DEF-spine`, `DEF-hand.L` ...) don't match these names. Either
rename / retarget them to the Mixamo names before export, or the importer gets a Rigify name
table later. Mixamo naming stays the standard.

## 8. Free CC0 route (Quaternius + Mesh2Motion, scripted)

Both libraries are CC0 (public domain, commercial use allowed, no credit required) and share one
skeleton, the UE-mannequin set (`root`, `pelvis`, `spine_01`, `upperarm_l` ...). Two scripts in
`tools/blender/` turn them into a fighter on this rig, without the Blender UI
(`pip install bpy`; Blender 5.3's module needs Python 3.13):

1. Download Quaternius **Universal Animation Library** 1 and 2, Standard (free) editions
   (quaternius.itch.io), and clone `github.com/Mesh2Motion/mesh2motion-assets`.
2. `python m2m_bake.py <mesh2motion-assets>/rigs/human m2m_keys.json`: samples Mesh2Motion's
   human clips (they animate control bones; this reads the deform bones) and resamples 24 -> 30 fps.
3. `python ual_to_spec.py UAL2_Standard.glb UAL1_Standard.glb out.glb m2m_keys.json`
   (the files from each pack's `Unreal-Godot/` folder, NOT the `_RM` root-motion ones): renames
   the bones to Mixamo names, adds `HeadTop_End`, `Jaw`, the eyes and `Weapon_R` / `WeaponTip_R`
   (blade out the thumb side of the fist) with a plain blade mesh, keeps the clips named in the
   two scripts' `CLIPS` tables and exports as in section 5.

`characters/ual_swordsman/ual_swordsman.glb` is the result (35 clips, 13.8k triangles, 71 bones,
1.83 m). Known gaps:

- **No face shape keys** (the mannequin has no face). Add them in Blender to make the body spec-complete.
- Clips end on a neutral standing pose, and the non-sword clips (run, kicks, power-up ...) don't close
  the hand round the grip. Trim / fix in Rig Forge 3D.
- The motion is realistic mocap. The anime feel (holds, snaps, smears) is added on top in Rig Forge 3D.
- Mesh2Motion's rest pose is not byte-identical to Quaternius' (worst bone end ~0.4 units apart),
  but the clips are stored as local rotations and play correctly on the Quaternius body (checked by
  eye in Rig Forge 3D).

## 9. Clips from a character's 2D moves (scripted)

`v3/tools/retarget2d.py` builds `characters/<name>/<name>.glb` from the section 8 body plus one clip per 2D action,
posed from `character.json`'s per-frame joint anchors with depth inferred from bone lengths (details in
`v3/README.md`, "Animations from the 2D moves"). Done for `puck` (13 clips, no weapon), `ronin_copy` (12 clips,
katana), `hooded_blades` (14 clips, two blades: adds `Weapon_L` / `WeaponTip_L` + a `blade_L` mesh) and `Sueko`
(10 clips, no weapon), then every other character with joint data: new_fighter, pewpew, puff, rapid, sniper, swordsman_rig, sync, thear, thear_copy, tough. `ronin` and `nobody` have no joint
data and keep the shared body. The files are clips-only (skeleton + clips + `pb_body` {body, weapons {R, L}}, no mesh,
0.2-0.5 MB each); V3 and Rig Forge 3D put them on the shared body.

## 10. Swapping the placeholder body for the final model

`ual_swordsman.glb` is a placeholder. Every character's clips are bone-named and stored with the skeleton they were
made on, and `v3/js/retarget.js` moves them onto whatever body is loaded, in V3 and in Rig Forge 3D. It carries each
bone's world rotation change from rest, lines up the new rest pose first (T-pose or A-pose), and scales the hips' move
by hip height. So a new body needs:

1. **A humanoid skeleton with RIG_SPEC (Mixamo) bone names.** Accepted as they are: Mixamo auto-rig output (the
   `mixamorig:` / `mixamorig` prefix is ignored), Quaternius / Mesh2Motion / Unreal-mannequin names (`pelvis`,
   `spine_01`, `upperarm_l` ...). Other rigs (Blender Rigify, VRoid ...): rename the deform bones to section 2's names
   in Blender before export. Fingers and toes are optional; missing bones are simply skipped.
2. **Facing +Z with +Y up** (glTF default; Mixamo and Blender glTF exports already are). Any size (V3 scales it
   to 1.8 m), any rest pose.
3. **Weapon bones for blades:** `Weapon_R` / `WeaponTip_R` (+ `Weapon_L` / `WeaponTip_L`) with meshes named `blade` /
   `blade_L` (section 3). Without them the clips still play, just with no blades. `ual_to_spec.py` shows how to add
   them by script; `retarget2d.py` adds the left pair when `Weapon_R` exists.
4. **Its own clips for what the 2D moves don't cover:** `hit_light`, `hit_heavy`, `ko`, `dodge`, air / jump ...
   (section 4 names and fallbacks). Mixamo / Quaternius packs supply these.
5. Save it as `characters/ual_swordsman/ual_swordsman.glb` (or point `BODY_GLB` in `v3/tools/build_kits.py` and
   `BODY` in `v3/tools/retarget2d.py` at the new file) and run `run_v3.bat`.

Optional, for the closest match on very different proportions: `python v3/tools/retarget2d.py --body new.glb`
re-solves every character's 2D clips directly on the new body (this overwrites Rig Forge 3D edits in the character
files).

Checked 2026-11-22: Puck's and Hooded Blades' clips on the old script-built ronin body (other bone axes, other
proportions) match the placeholder pose for pose.

## 12. Clips are stored as key poses

Every clip (character files and the shared body) holds only its key poses plus scene extras `pb_keys` (the ease
into each key, per clip or per track); V3 and Rig Forge 3D tween the frames in between (`v3/README.md`, "Clips are key
poses + tweening"). A clip without `pb_keys` (e.g. a fresh Blender / Mixamo export) still plays as it is, frame by
frame; `v3/tools/keyreduce.py` turns it into key poses.

## 11. Authored key-pose clips (anim3d)

Clips can be authored as key poses in `characters/<name>/<name>.anim3d.json` and baked by `v3/tools/anim3d.py`
(details in `v3/README.md`, "Authored key-pose clips"). They follow section 4 (names, in place, fallbacks) except the
rate: **60 fps**, so a strike can snap in one frame. Every clip, authored or not, should pass
`v3/tools/anim_audit.py` with no hard fault.

## 13. Joint placement + Rig Studio 3D (Daniel 2026-12-15)

Template `pb_humanoid_2` (`v3/js/rigfit.js` `RF_BONES`) = every bone in section 2 on every base body: trunk
(Hips, Spine, Spine1, Spine2, Neck, Head, HeadTop_End), face (Jaw, LeftEye, RightEye), clavicles, arms, 5 fingers x 4,
legs, ToeBase / Toe_End. Forearm twist bones are added at load by `rigpost.js` (`ForeArmTwist1..3`). Names stay Mixamo's,
so every clip and retarget keeps working (retarget.js carries each named bone's world rotation; extra bones follow
their parent).

Where joints go (as in Mixamo / VRM / VRChat humanoids and the reference viewers): every joint INSIDE the body, in
the middle of the limb front-to-back and side-to-side. Hips just below the navel, nearer the back than the belly;
thigh joints inside the top of each thigh at groin height (never outside the hips); knees and ankles in the middle of
the leg; neck at the base of the neck, Head at the top of the neck (chin level); clavicles beside the neck, LEVEL with
the shoulder joint (a sloped clavicle makes every clip shrug); arm joint in the shoulder ball; elbows / wrists in the
middle of the arm.

`Rig Studio 3D.bat` -> `v3/tools/rigstudio3d.html`: per anchor a Move XYZ gizmo (G: axis arrows / planes) and a
Rotate XYZ gizmo (R: rings; the joints below turn with it, its rest orientation is saved as `rot`), or free drag (F:
drag the anchor, depth centres itself in the body), Shift+click
the body to drop the picked joint in the middle there, mirror L/R, Auto place (from the body's shape), Centre all,
Test with the game's clips. Save writes `<Base>.rig.json` (`pb_rig`) beside the base's .glb: joint
positions (model space), `rot`, `face`, the jiggle physics, `template`. Its skin weighting (`weights`, `soft`, `smooth`,
`skin`, `painted`, the jiggle coverage keys) is made in Weight Studio 3D (section 17) and Rig Studio's Save copies it
from the file on disk unchanged (read again right before writing). `weights` keep (model's own; only pivots move,
inverse binds corrected) or stored weights: auto (`rfAutoWeights`: nearest bone it sits behind, one connected piece per
limb, joint fades over the bend plane, smoothing), From Lucia or painted, all in `skin{}` so a later algorithm change
or a joint move never alters them. `char3d.js c3dBaseGltf` applies it for
Character Studio 3D and the game (`build_kits.py` packs it). Deleting the file = the body exactly as modelled.

**Hands and fingers from the mesh** (Daniel 2026-12-16: "improve the rig placement, specifically for the hand and
fingers"; `rigfit.js` `rfHandFit`, `rfWristFit`, `rfOwnTip`; Rig Studio `handFill`). The skin past the wrist is welded
and every vertex gets its walking distance over the skin from the wrist (a finger is never mixed up with its neighbour
or with a thigh the hand rests on); the merge tree of that distance gives one branch per free finger (tip + web), the
centre line = the middle of each branch's rings of equal distance (bent fingers too). Fingers sculpted together (the
mannequins, Kzu's mitts) are read from the knuckle row (at the palm length of a real hand) split into four shares of
the hand's width. Knuckle (MCP) / PIP / DIP / tip and thumb CMC / MCP / IP / tip sit at the bone lengths of a real
hand fitted to the artist rigs (`RF_HAND_K`; about 0.5-1 cm from VRoid, Lucia, Freya, Superhero, YW, QueChan); every
finger joint is then kept inside the skin. Auto place = every finger from the mesh + the wrist where the arm is
narrowest (an arm it can't read, e.g. a T-pose, stays as it was); opening a body / Guess = only the finger joints the
model's own rig lacks (its own finger bones never move; a missing tip carries its own last bone on to the skin).

**Rig base: Male / Female** (Daniel 2026-12-16: "use Lucia's rig as the female option, and keep the current as the
male version"). Rig Studio's Joints section has a **Rig base** dropdown, saved as the rig file's `template`
(`rigfit.js` `RF_TEMPLATES` / `rfTpl`):
- **Male (game skeleton)** = `pb_humanoid_2` above. Every rig saved before has it (or no `template`): unchanged.
- **Female (Lucia's rig)** = `lucia_female`: the same game bones plus Lucia's own 100 bones from her DAZ Genesis 8
  Female rig (base `lucia_female`): upper-arm / forearm / thigh twist, pectorals, 10 toe bones per foot, ears, brows,
  lids, cheeks, nose, lips, teeth, tongue (`RF_LUCIA_EXTRA`, Lucia's names as the game reads them, e.g. `pectoralL`).
  Not taken: her ponytail (her hair) and the segments BETWEEN game bones (mid spine, mid neck, palm, tarsal), which
  would re-parent game bones. Bones a body lacks are placed from Lucia's layout (`RF_LUCIA_J`, `rfTplFit`: each keeps
  its spot relative to the segment it hangs from, turned / scaled onto the body's, so A-pose / T-pose bodies fit),
  shown as grey anchors in a "Female rig base bones" group (move / turn / mirror like any joint). In the game they are
  marked `rtOwn` (follow the game bone above them, `rtRole` finds it). Clips drive the game bones only, so every clip
  plays the same as on the Male base (checked: Mannequin Female, auto weights, Male vs Female = same pose).
- Weights **From Lucia** (Female only, `rfTransferWeights`; Weight Studio 3D's Make weights): Lucia's own skin weights (her body mesh only, not hair /
  clothes) copied onto the body: each point carried into her body through the joints (blended by its auto weights, so
  no seams), the 4 nearest of her points whose main bone is next to its own, smoothed along the skin, 4 strongest.
  Stored in the file like auto weights. Auto from joints / Model's own still work on Female.
- **Only what is missing is added** (Mr D 2026-12-26). `rigfit.js` `rfBaseMatch` finds the base bones a body has under
  another name by their job: the region in the name (breast, glute, ear, brow, lid, lip, cheek, nose, jaw, teeth, tongue,
  toes, eye, limb twist, finger / toe / head tips), the game bone they hang from, their side and their spot. `same` = not
  added; `maybe` (a zone rigged with fewer bones, or an unclear name) = not added until ticked in Rig Studio. Saved as
  `base_same` {base bone: own bone}: `rfApply` never adds those, hangs their children on the body's own bone, and skin
  stored on them goes to it (Weight Studio's From Lucia too). The game's own Jaw / eyes / tips follow the same rule on a
  body with no rig file yet; their spots stay in `joints` for the face rig. Added bones that were saved stay on any base
  (`rfApply` adds every base's bones that have a joint). Existing joints, turns, jiggle and weights are not touched; the
  one exception is section 16: new glute bones take the buttocks' skin at load, on bodies that had no glute bone.
- A body opens on its saved base; with no rig file, Lucia herself opens as Female (she has all its bones), every other
  body as Male. Nothing changes for a body until Female is picked and saved (Daniel chose "pick it per body").

**New bones** (Rig Studio "Add new bone", Daniel 2026-12-27). `rig.new_bones = [{name, parent, deform}]`, parents
first; rest spot in `joints[name]` (model space), rest turn in `rot[name]`. `rfApply` step 1b adds each one as a real
`THREE.Bone` under its parent (game name, a rig base bone, the model's own bone by its own name, or an earlier new
bone), named exactly `name` (the studio only takes names `rtCanon` leaves unchanged and no bone already has), with
`userData.rfNew` + `rtOwn` (clips leave it following its parent); `deform: false` = anchor (`userData.rfAnchor`: Weight
Studio does not list it for painting). `rig.skin` may name new bones. A skinned mesh tagged `userData.pb_ride = <bone>`
(Asset Studio 3D: a part on a new bone, bound in the .glb to an ancestor) is re-bound to that bone at the end of `rfApply`.

## 14. Face rig (Rig Studio 3D Face section, Daniel 2026-12-15)

What game face rigs do (research, 2026-12-15):
- Two ways to move a face: joints (bones skinned to the face) or blend shapes (shape keys). Apple ARKit tracks
  52 blend shapes (eyeBlinkLeft, jawOpen, mouthSmileLeft ..., list: Unity `ARKitBlendShapeLocation`); VRM 1.0
  presets are happy / angry / sad / relaxed / surprised, aa ih ou ee oh, blink (L / R), lookUp / Down / Left / Right.
- Roblox dynamic heads are joint based: fewer than 50 face joints, one per eye, separate eyelid joints, and one
  joint pose per FACS shape (frame 0 = neutral). Facial-rig guides add: 12-16 lip joints for full speech, upper /
  lower lids and lips moving apart, left / right apart, 4-8 weights per vertex.
- V3 choice: joints for AUTHORING (granular, placed on the face), baked into the game's existing 9 shape keys
  (`C3D_EXPR`). The game keeps its morph-target face (blinks, moods, face rules) and no bone is added.

Joints (`rigfit.js RF_FACE`, 24 + the rig's Jaw / LeftEye / RightEye): NoseTip, LipUpper, LipLower (Jaw), Chin (Jaw);
per side BrowInner / BrowMid / BrowOuter, LidUpper, LidLower, Cheek, Nostril, LipCorner, LipUpper, LipLower (Jaw).
Each pulls the skin inside its reach (ellipsoid, falloff e^-q^2, weights normalised when they sum past 1, x the
vertex's Head skin weight). Gates: lid joints only above / below the eye joint's height, lip joints and Chin only
above / below the mouth line (corners + mid lips). Jaw turns the lower face below the mouth line in front of its
pivot; its reach is (side width, mouth-line softness, front fade). Jaw children carry the jaw's turn.

File: `rig.face = {joints, reach, poses: {expression: {joint: {t, r, s}}}}` (model space metres; r = quaternion,
s = scale, both about the joint). `char3d.js c3dFaceBake` uses `rfFaceBaker` when the base's rig has a face section,
else the old landmark expressions (`c3dExprDelta`), unchanged. Face sliders move the face joints with the face.

## 15. Flesh jiggle on any joint (Rig Studio 3D, Daniel 2026-12-16)
- Rig Studio 3D, Picked joint > **Jiggle (skin / fat physics)** (key J), Amount + Stiffness + Weight + Collision + Threshold. Which skin
  the jiggle takes (Skin weight coverage, Corner only, Spread limit, Crease stop, Clean up) is set in **Weight Studio 3D**
  (Jiggle coverage section + Jiggle view; moved there 2026-12-18 so all skin weighting lives in one studio; Rig Studio
  keeps those keys as Weight Studio saved them). Saved as
  `rig.jiggle = {joint: {amt, stiff, weight, col, thr, cov_<dir>, spread, crease}}` (weight / col + thr / cov / crease only when not 0, spread only when on) in `<Base>.rig.json`. No entry = no physics (the default): nothing is added.
- Runtime `v3/js/rigfit.js` (`rfJigList`, `rfJiggleBake`, `rfJiggleScene`, `rfJiggleSetup`, `rfJiggleTick`). Per joint A a
  bone `Swing_Jiggle_<A>` is ADDED under A (the `Swing_` prefix keeps rig layers, accessory lists and bone pickers off
  it; clips never key it). Each skin point gives `amt x weight on A x fall-off` (low on the bone, full at the flesh's
  outer edge) of A's weight to it; clothes / hair take the share of the skin point under them (no poke-through). A
  point with 4 influences frees its smallest one (< 6 %) for it. Inverse bind = T(-c) x A's, so the rest shape is
  exact; the clip shape changes only by that freed weight (measured <= ~5 mm on a mannequin attack pose).
- The spring works on the offset from where A carries the flesh, damped against A's own motion: steady travel drags
  nothing, accelerations (bob, start / stop, turns, hits, Shake) wobble it; soft limit `reach = 1.5 + 5 x amt` cm.
  Stiffness = Character Studio's swing scale (k = .02 + .28 st^2, drag = .03 + .12 st per 60 Hz step).
- Motion keys (Daniel 2026-12-18, after the jiggle research: the old spring rang at ~1.5-2 Hz with a damping ratio stuck
  at ~0.15, and could only slide; missing = as before, checked bit-identical on Freya): `damp` 0..1 = damping ratio on
  its own (0 = tied to Stiffness as before; per step the speed keeps exp(-2 damp sqrt(k)), so 0.15 = the old drag;
  0.25-0.35 = one big bounce, one small, still); `k_up` / `k_side` .2..3 = stiffness x for world up-down / for front-back
  and side to side (try .6 / 1.3: real breast motion is 56 % vertical, a figure of eight); `rot` 0..1 = SWING: the
  bone turns about A's origin (the pivot: breast base, hip line) toward where the spring moved the flesh instead of
  sliding (0 = slides, 1 = swings, between = a mix), soft-limited to `lim` degrees (5..90, ~30 breasts, ~22 glutes),
  with `stretch` 0..1 squash and stretch along the pivot -> flesh line (volume kept, .75..1.33). A swinging bone has a
  rest turn F (+Y on the pivot -> flesh line) in its inverse bind, so the rest shape stays exact (0.0000 mm checked).
  `rfJigPose` turns the spring's offset into the bone's pose. Rig Studio: Damping, Up/down x, Side x, Swing, Angle
  limit, Stretch sliders; Character Studio: per character. Freya breast, 10 cm landing: saved 2.1 Hz / settles 0.8 s,
  Stiffness .55 + Damping .3 = 3.1 Hz / 0.4 s.
- `inward` 0..10 cm (Daniel 2026-12-22, "a limit to how far into itself it can move ... filled with fat, not hollow"):
  the spring's offset may reach at most this far along the body's rest down (-y) and back (-z), carried by A (soft stop
  past 60 %, `rfJigInward`); up, forward and sideways stay free; 0 = no limit (as before). Rig Studio "Inward limit".
  Lucia's breasts 2 cm (her gravity sag was 3.9 cm, the lower pole folded over the fold).
- Sag by paint colour (Daniel 2026-12-23, set in Weight Studio 3D beside the colours): `sag` 0..100 (100 = 5 cm,
  `RF_SAG_MAX_CM`, on a full-colour point), `sag_b` = 5 percentages for the 20 / 40 / 60 / 80 / 100 % weight bands
  (blended between bands; default 100 each = the hang follows the colour), `sag_mode` `always` (hangs at rest too: the
  overhang that makes a fold) / `tilt` (only the change from upright). A bone `Swing_Sag_<joint>` under the jiggle
  bone takes colour x band % of each point's jiggle share (`rfSagSplit`, one more influence: the smallest other gives
  way as in the bake), so the jiggle still moves all of it. Each frame (`rfSagStep`) world down is read in the jiggle
  bone's frame (the compass: leaning, turning, whips) and the bone follows it on the part's own spring. 0 = off.
  `sag_lift` 0..100 = the limb beside the part (same parent, nearest: a glute's thigh) swinging forward takes the hang
  away (all of it at 70 deg, then the cheek rises up to 40 % the other way; back swing eases it half as much).
  `sag_push` 0..100 = that limb swinging BACK pushes the part up and out of its way (100 = 6 cm at 45 deg, along the
  limb's backward swing + up; works with sag 0): stops the thigh's skin cutting a ledge through the cheek.
  Lucia: glutes 30 + sag_lift 100 + sag_push 100 (cheek ~1 cm over the fold standing), breasts 25; glute-to-thigh
  blend widened to 9 cm inner / 20 cm outer (the sag makes the fold line now, the weights no longer have to). Weight Studio's Live physics (P) + Shake (K) +
  Lean preview it.
- Weight shift (Daniel 2026-12-23: "upside down, their breasts follow the physics"): `grav_turn` 0..100 + `grav_lim`
  5..90 deg (default 40). The part turns like a pendulum about its base (60 % out along joint -> flesh) by the CHANGE
  of gravity's pull from standing upright (m x (down now - down upright)): upright = unchanged, upside down it swings
  over toward the collarbone, leaning forward it hangs straight out. Lying on its back it does not sink into the ribs:
  the share of down pointing into the body is turned toward the part's outer side (the spring's `weight` pull too, only
  when grav_turn is on), so it rolls off to the side. Eases on the part's own spring. Weight Studio "Weight shifts" /
  "Shift limit" beside Sag; Live physics Lean now turns her a full +-180 deg about her middle. Lucia breasts 60 / 30.
  The turn's part about the chest's own normal is cut to 25 % (`RF_GRAV_SPIN`): spinning the mound in the plane of
  the chest sheared the skin round its base and slid it as a block when she lay on her side.
  Lucia's breast weights (2026-12-23, Daniel: "distortion when the breast hangs off the side"): no pectoral share
  rises faster than 12 per metre along the skin (hard 0 -> .9 steps at the fold / cleavage tore into spikes and
  jagged edges), and it fades out where the arm / shoulder hold the skin (armpit crease). Bad triangles over 8 body
  angles 501 -> 33; standing shape kept (the fold under the breast is a little softer).
- Tear drop + hang shapes (Daniel 2026-12-23: "a breast is a sack of skin with the fat inside it moving about"; the
  fat sits in whatever part of the breast faces the ground; the skin socket stems from the top of the pec): `tear`
  0..100 (0 = off). At load `rfHangSetup` builds 7 morph targets on the body (`RF_HANG_MORPHS`, one per way down in
  the body: leaning over, lean 45, standing, upside down, on each side, on her back) by a small soft-body run on the
  breast's own skin (footprint pinned, edges / curvature / volume kept, gravity), then shaping terms; `rfHangTick`
  blends them each frame by where down points (eased on the spring; only the 4 strongest are non-zero: three.js draws
  4 with normals). The weight shift turns about the top of the footprint (`j.sock`). Per joint
  `shape: {p: {...}, s: {...}}` (Weight Studio 3D Hang shapes, Daniel chose pose views + sculpt + sliders):
  `p` = hang settings (`RF_HS_UI` keys, missing = `RF_HS` default), `s[shape][mesh] = [point, dx, dy, dz, ...]` =
  hand-sculpted bind-space moves added after the run (so a sculpt survives setting changes). Rig Studio keeps both
  keys as saved (`RF_JIG_WKEYS`).
  Each setup first takes the last hang shapes off (`rfHangUndo`; Character Studio rebuilds the body after every change
  and stacked 7 more each time, then its mesh bake crashed on morphs it never had).
- Smooth surface (Daniel 2026-12-23, "smooth out this edge at the bottom of the breast"): `surf` 0 / 1 per joint. The
  bake notes the points the joint moves (`userData.rfSurfOn`); at the END of `rfJiggleSetup` (after the bake and the
  hang shapes) `rfJigSurface` splits every triangle touching them twice (each in 4, shared edges split in every
  submesh, matched by bind-space position: no cracks), new points on the curved surface the normals describe (Phong,
  `RF_SURF_PHONG` .75, not across a real crease). New points take the mean of their edge's baked skin, attributes and
  hang shapes, so the original points move exactly as without it (checked: 0 mm) and only the outline gets round.
  Each bake / Character Studio apply takes the split off first (`rfJigSurfUndo`, `geometry.userData.rfSub`). Lucia:
  +25k points with both breasts on. Splitting BEFORE the bake / hang run was tried first: the finer mesh moved and
  shaped the breast differently (hung ~2 cm lower). Weight Studio sculpting saves original points only.
- The jiggle's reference skin is the body's own mesh, never clothing (`RF_NOT_SKIN`, Daniel 2026-12-22): Lucia's bra
  (CP_Lousia_Bar, 7.6k points) and shorts outnumber her low-res body's points on the pectorals / glutes / thighs, so
  they were taken as the skin and the body past their edges never jiggled (the sharp edge on her upper chest).
- Painted weights are used AS PAINTED (Daniel 2026-12-18, "the applied weights are completely fucked"): with
  `weights: 'painted'` the jiggle bone takes each point's painted weight on A as it is (Amount then only sets the
  reach); before, the bake took Amount x weight x a fall-off (Freya's .86 breast peak became .43, the base a quarter).
  Other weights keep Amount x the fall-off. A point already on 4 bones gives its smallest other bone to A (else to its
  biggest) to make room; before, any point whose smallest was over 6 % was SKIPPED (48 of each breast's 456 points and
  half of each glute never moved while their neighbours did). And a dedicated flesh bone (not a game skeleton limb)
  keeps its own painted skin (own weight >= .1, `RF_JIG_FLESH`) against a jiggling limb in one point one part:
  Freya's thigh had taken ~60 % of each painted glute. Freya glute L: 33 -> 90 of 121 painted points jiggle (the rest
  are under .1, the still buffer's edge); breasts 404 -> 456 of 456.
  Weight (0..1, default 0 = no gravity, as before; Daniel 2026-12-16) adds weight x 9.81 m/s^2 straight down (world) to
  the spring each step: the flesh sags about weight x g dt^2 / k at rest (~3 cm at weight 1, stiffness .5, inside the
  soft limit) and bounces when the body lands or stops.
- Collision (`col` 0..1, default 0 = off, + `thr` threshold cm 0..5, default 1; Daniel 2026-12-16): the flesh is a ball
  (radius = its share's mean distance from the centroid) that is pushed out of: the body's own capsules (spine / neck /
  head / arm / forearm / hand / thigh / shin / foot, from the bone to its tail, radius = median distance of the skin that
  mostly follows that bone, hair left out; not the joint's own bone, its parent or its children, whose bend shapes that
  skin), the weapon meshes under Weapon_R / Weapon_L (box long axis, read every 30 steps) and the other colliding jiggle
  joints. Bind-pose overlap is each collider's baseline: only sinking deeper than baseline + thr pushes. Each 60 Hz step
  after the spring: push = col x overlap along the contact normal, the speed into the contact is removed and bounced back
  by .2 + .4 x stiffness, two flesh balls share the push by mass (.25 + weight + .5 x amount; heavier gives less), then
  the offset is clamped to the reach. Rig Studio: Collision + Threshold sliders, Show colliders (Test: white = the
  flesh, cyan limbs, orange weapons, pink other flesh). Character Studio: per-character Collision / Threshold. Clothes
  need no collider (they move with the skin under them). Other fighters' bodies are not colliders.
- Skin weight coverage (`cov_up` / `cov_down` / `cov_left` / `cov_right` / `cov_front` / `cov_back`, cm -20..20, default 0 =
  the joint's own skin weights, rigs unchanged; Daniel 2026-12-16): one gauge per direction in the body's rest frame (up +y,
  left = the character's own left +x, front +z). + moves that side's edge of the jiggling skin out by that many cm, - pulls
  it in; + on one side and - on the other shifts it (`rfJigCoverage`). Region = the skin A holds over 25 % (weighted centre,
  95th-percentile reach per side); a point on a moved side reads the weight of the spot it maps back to along that axis
  (no skin there, e.g. front / back on a torso shell: its own weight inside the new edge, else 0); outward gauges add
  (max), inward ones cut (min). Two or more outward gauges also map a point back along all of them at once (Daniel
  2026-12-17: Up + Left reaches the corner between them, which neither reaches alone). Covered skin past A's own weight is taken from that point's other bones (it then follows
  A at rest-pose-identical binding), and a mesh not skinned to A (a top over the chest) gets the bone too. Weight Studio:
  six sliders + Reset in Jiggle coverage, Mirror X swaps left / right for the twin, the Jiggle view shows the covered skin. Character Studio:
  per-character override per direction.
- Spread limit (`spread` cm 0..20; missing / negative = off, as before; Daniel 2026-12-17): past each side's coverage edge
  (95th-percentile reach + that side's gauge) the jiggle weight fades to 0 over `spread` cm (smoothstep) and nothing
  reaches further; 0 = a hard cut at the edge. With it on, clothes far from the skin take no share either. Weight Studio:
  Limit spread + Spread under the gauges (the Jiggle view shows it); Character Studio: per character (-1 = off).
  Painted weights (`weights: 'painted'`, Daniel 2026-12-24): the spread limit only fades what the gauges add past the
  edge, never the joint's own painted weight (the box comes from the weight over a quarter, so lighter paint above it
  was cut and could not be painted higher). The Jiggle view reads the weights as painted, as the game does.
- Crease stop (`crease` 0..1, default 0 = off; Daniel 2026-12-17): `rfJigFolds` welds the body mesh across UV seams and
  runs Dijkstra from the joint's own skin (weight > min(.25, half its max) + .35 x crease x its max: a high crease counts only
  the part's strong weight as its own side, so its own faint weight past the fold goes too, e.g. under a breast): each vertex's sharpest INWARD bend in any direction (1/m, a
  fold / crevice / saddle) minus `RF_JIG_FOLD0` (8, so curves gentler than a 12.5 cm radius are free), an edge costs
  its length x its ends' mean: T = the least bend climbed to reach a point. Typed CSR graph + heap, cached per geometry
  and seed set (the slider only changes the fade; ~25-60 ms uncached on Lucia / Freya, was seconds per tick and froze
  Weight Studio). Bodies made of interpenetrating convex pieces (the Mannequins) have no surface creases to find. Weight fades to 0 as T
  goes 0 -> .3 / crease rad, so it fills this side of a fold and its valley but not the next part over it (also cuts
  soft weight tails, gauge reach and spread across folds; unconnected pieces get none). Weight Studio: Crease stop slider
  (the Jiggle view shows it); Character Studio: per character.
- Clean up (`floor` 0..0.9, default 0 = off; Daniel 2026-12-17): after coverage / spread / crease, weight under `floor`
  is dropped, eased over the 0.15 above it (`rfJigFloor`): the faint spill round a part goes, its own strong weight stays.
  Weight Studio slider (the Jiggle view shows it); Character Studio per character.
- Fade up (`fade_up` cm 0..10, default 0 = off; Daniel 2026-12-19 "needs some weighting fading up slightly to remove
  that sharp angle from the upper chest"; `rfJigFade`, after the still buffer): upper half of the part only (above its
  weighted centre). Still skin above its top edge (mostly upward from the nearest weighted point, which must be a real
  edge under .3, so the nipple is left alone) takes that edge's weight easing to 0 over `fade_up` cm, then that band
  (the part's soft upper edge + the new slope) gets 3 Gaussian smoothing passes, zeros included, so the top bends
  onto the chest instead of kinking. Never onto another part's skin or across the middle; the cleavage, sides and fold
  below are unchanged (checked). Weight Studio slider (the Jiggle view shows it). Freya's breasts: 5.
- Down the limb (`len` % 0..100, default 0 = off; Daniel 2026-12-24 "Lucia's whole upper leg is shaking ... it should
  only be her glutes, with a secondary shake to the upper half of the thigh, it shouldn't be shaking by her knees";
  `rfJigAlongF` / `rfJigAlong`): for a limb joint, how far down the limb its jiggling skin reaches, in % of the way from
  the joint to its longest child joint (thigh: hip -> knee). Full over the first half of that, S-curve to none at `len`.
  A joint without a child bone (a twist) measures along its parent's limb. The body's OTHER skin submeshes (Lucia's
  legs under her hips mesh, `rfJigIsSkin`) take their own weights faded the same way (not only the main mesh's share
  near their seam, which stopped the thigh dead there); on the seam a point takes its welded twin's share exactly,
  easing into its own over `RF_JIG_SEAM` (4 cm). Clothes follow the skin under them. Weight Studio slider (the Jiggle
  view shows it). Lucia: thigh twist jiggle removed (its skin is the lower thigh + knee), LeftUpLeg / RightUpLeg
  amt .3 (was .5) + `len` 50 = a secondary shake on the upper half, glutes unchanged.
- Corner only (`cov_corner` 1, default 0 = off; Daniel 2026-12-17 "stop the bleeding"): with 2+ outward gauges they
  reach ONLY together into the corner they all point into (Up 14 + Left 8 + Back 4 = the upper-outer-back flare of a
  breast), not each straight out on its own side (which spilled under / behind it). Weight Studio checkbox, Character
  Studio per character (0 / 1).
- One point, one part (Daniel 2026-12-17 "under no circumstance should a part's weighting touch one of the other
  parts"; `rfJigOwn`): before baking, every jiggling part's covered weights are worked out from the weights as they came;
  each skin point then goes to the part with the highest covered weight there (equal: more own weight) and every other
  part gets nothing there, so no point ever follows two jiggle bones. Weight Studio's Jiggle view runs the same code
  (`rfJigParts`, the bake's first step) on the weights as painted, so it shows exactly what the game bakes.
- Still buffer (Daniel 2026-12-17, the glute skin tore open on a shake; `rfJigBuffer`, `RF_JIG_BUF` 2.5 cm): after
  one-point-one-part, every part's weight eases to 0 over 2.5 cm before any skin another part owns and before the
  body's middle (a part off to one side). The border skin follows no jiggle bone, so two parts never meet and the skin
  between them only stretches gently (Freya glute R shaken 6 cm: edges stretched past 2x 22 -> 4). Applies to every
  jiggling part, coverage or not. The Jiggle view shows it.
- Limb buffer (Daniel 2026-12-19, "the side of the leg gets very jagged when the model bends over from the waist
  forward"): a jiggling LIMB (a game-skeleton bone such as LeftUpLeg, `rfJigLimb`) eases out over `RF_JIG_BUF_LIMB`
  6 cm instead. On Freya's outer hip the thigh's painted weight and the glute's faint fringe alternate point by point,
  so with 2.5 cm a thigh point at .6 sat one edge from a glute-owned point at 0 and a swinging thigh tore the side
  into a sawtooth (thigh jiggle moved 4 cm up in a forward bend: edges stretched past 1.5x 156 -> 78, weight spikes
  27 -> 3; the thigh keeps ~86 % of its jiggling weight). Flesh parts (breasts, glutes) keep 2.5 cm.
- Still seam (Daniel 2026-12-19, "split these two weight skins from each other so that they are no longer touching";
  `rfJigSplit`, between one-point-one-part and the still buffer): every mesh edge (welded seams included) whose two
  ends follow two different parts loses the weaker end (a limb's before a flesh part's), so no skin triangle ever
  holds two parts and a line of still skin always runs between them (Freya: glute / thigh shared 73 triangles a side
  on the outer hip, now 0). The cut points count as the winner's skin for the buffer, so the loser still eases out.
- Freya's crack (2026-12-19): LeftUpLeg's painted weight ran over the middle and down the right side of the crack
  (1,342 points). Now each side follows only its own thigh (x < -3 mm: LeftUpLeg -> RightUpLeg) and the middle line
  (|x| <= 3 mm) the Hips; left and right thigh weights share no triangle (Freya_Body and Freya_Under).
- Clothes over a jiggling part take the body's share AVERAGED round them (Gaussian, 1.5 cm, zeros included), not
  their one nearest body point's, which flipped from point to point along a thong strap.
- Freya's painted weights (2026-12-19): the hip / thigh / pelvis band (Hips, Spine, Spine1, Left/RightUpLeg,
  DEF-thigh*001, DEF-pelvis*, bind y .55 - 1.12) smoothed 6 passes along the mesh (single-point spikes 158 -> 0; glute
  and breast weights kept exactly, 3 influences max there so the bake always has a free slot for the jiggle bone);
  Freya_Under re-weighted from the body at its closest surface point (barycentric) and smoothed along itself (rough
  strap points in a 55 deg hip + 25 deg spine bend 174 -> 21; strap points sunk > 2 mm into the skin 103 -> 11).
- Middle line: a part whose centre is over 2 cm off the body's middle (x = 0, bind space) never GAINS weight on the
  other side of it, none within 3 mm of it, and keeps NO weight at all past it (the glute crack strip).
- Plays in Rig Studio Test (Shake = K), Character Studio 3D (Base tab > Flesh jiggle: per-character `design.jiggle =
  {joint: {swing, stiff, weight, col, thr}}`, the swing switch turns it on / off), the game (`c3dSwingSetup` / `c3dSwingTick`, with the
  hair swing, holds in hit-stop) and Rig Forge 3D (while the clip plays; paused / posing = at rest, not keyed).

- **Physical flesh** (Daniel 2026-12-23, `v3/BREAST_PHYSICS.md` section 10): `rig.jiggle.<joint>.flesh = {on: 1,
  cell, soft, skin, slack, slide, med, inf, lat, sup, damp, mass, sub}` (defaults `RF_FLESH_DEF`, ranges
  `RF_FLESH_RANGE`, labels `RF_FLESH_UI`; only values that differ from the defaults are saved). The joint's skin is
  simulated as a tetrahedral XPBD cage (soft incompressible filling, skin shell slack then tight, base sliding on the
  chest, held by side) that moves the body's own mesh through one live shape key `PB_flesh`; that joint's bone spring /
  sag / weight shift / tear drop / hang shapes are skipped (`rfFleshSplit`). Standing still it adds nothing (gravity
  compensation). Character override `design.jiggle.<joint>.flesh` works the same way (`rfFleshCfg(r, o)`).
- **Breast base set** (Daniel 2026-12-23): `rig.breast_base = {on: 1, width, height, proj, droop, spacing, lift,
  out_deg, nipple, flesh: {...}}` (`RF_BASE_DEF` / `_RANGE` / `_UI`). `rfApply` builds `PB_BreastBase_L/R` skinned
  meshes at load (`rfBaseScene`, last step) on joints `pectoralL/R` (made under Spine2 if the body has none, marked
  `rfBaseBone`), and `rfJigList` gives those joints Physical flesh. Weight Studio paints the body without it
  (`rfNoBase`).
  The set REPLACES the body's chest (Daniel 2026-12-26): own breasts taken off, skin cut out along the set's outline and
  the set's edge joined to the cut point for point, at load only (`rfBaseUndo` restores); BREAST_PHYSICS 10.6.

## 16. Glute bones (Lucia + the Female rig base, Daniel 2026-12-17)
- Daniel: "add glute bones to the Lucia model and the general female base rig too; the skin weighting applies
  automatically in the same fashion as Freya". Freya's own (Rigify) rig has `DEF-glute.L / .R` under the pelvis with
  the artist's weights (plateau ~.55 at the cheek's centre, gone by the hip's front, taken mostly from the thigh).
  Lucia's DAZ rig has none.
- Bones `gluteL` / `gluteR` (parent Hips, deform) are in the Female rig base (`RF_LUCIA_EXTRA`, rest spot in
  `RF_LUCIA_J`, placed on other bodies from the thigh: `RF_TEMPLATES.lucia_female.fit`, since her Hips -> Spine segment
  is ~0 long). Lucia's `Lucia_Female.rig.json` is now on the Female base with `gluteL` [0.09, 0.928, -0.105] /
  `gluteR` and Freya's glute jiggle (amt .49, stiff .24, weight .11, col .41, thr 2, Up +2, inward +6).
- Skin (`rfGluteCarve`, run by `rfApply` at load = game, Character Studio, Rig Forge, Rig Studio Test, Weight Studio
  3D, which shows and saves it): only while no skin follows the glute bones yet (Freya's own, or any body
  painted elsewhere, keep theirs). Weight = .55 x (1 - smoothstep(.8, 1.15, e)), e = ellipsoid distance from the glute
  JOINT (radii 9 x 12 x 8 cm, scaled by the thigh's length against Freya's), x behind the hip (plane 8.6 cm in front of
  the joint, 2 cm fade) x its own side of the middle (1 cm fade). Taken proportionally from the Hips / Spine / that
  side's UpLeg weights only (own bones count as the game bone above them; skirt / hair / cloth / breast / swing
  bones never give). Clothes over the glutes (Lucia's shorts and panties) are carved by the same formula, so they
  follow the skin. Rest pose unchanged (0.000 mm checked on Lucia); moving the glute joint in Rig Studio moves the carved skin.
- Checked against Freya (thigh-length units): weight > .05 reaches .32 below / .31 above the hip joint on Lucia
  (Freya .42 / .17), Mannequin_Female .32 / .28, VRoid_Female .35 / .21.

## 17. Painted skin weights (Weight Studio 3D, Daniel 2026-12-17)

Weight Studio 3D (`v3/tools/weightstudio3d.html`, README "Weight Studio 3D") owns ALL skin weighting of a base (Daniel
2026-12-18: "move all the skin weighting features from rig studio into weighting studio"): painting, Auto from joints
(`rfAutoWeights`, `soft` / `smooth`), From Lucia (`rfTransferWeights`), Model's own, and the jiggle coverage keys of
section 15. Rig Studio 3D no longer shows or changes weights (its Face mode's Show pull reads the saved Head weight).
`<Base>.rig.json` `weights: 'painted'` = skin weights saved by Weight Studio 3D (painted or made there). `skin{<mesh key>: {n, bones, j, w16}}`: mesh key = mesh name (or `#<index in rfMeshes>` when names
repeat), bones = canonical names (a bone's own name when two bones share one; rfApply looks it up by own name then),
j = 4 bone indices per point (Uint16), w16 = 4 weights per point (Uint16 / 65535, each point sums to 1). rfApply binds
every mesh to those bones with inverse binds from the joints, so moving joints in Rig Studio never changes saved
weights (generated ones are made again in Weight Studio after a joint move, if wanted). Rules kept by the studio: at most 4 influences, normalised, locks respected. Glute carve (section 16) only runs
while no skin follows the glute bones, so painted glutes are used as painted.

**Mannequin_Female painted end to end** (Daniel 2026-12-22: "review the female mannequin's updated rig, complete a proper
end-to-end skin weight painting"). Rig review: both index fingers had stacked joints (Left Index2 = Index3, Right Index3 =
Index4, zero-length bones); Index2 / Index3 now follow the middle finger's curl scaled onto the index (right = mirror of
left). Weights (`weights: 'painted'`, every point): each point belongs to the nearest bone it can see (bone = its joint to
the child joint; Hips spans to Spine and both thighs, Spine2 to both clavicles), stray patches merged into their
neighbours; then every border between two bones is feathered over the skin (0.5 / 0.5 on the border, smootherstep out to
a radius per joint: spine 10-12 cm, hip 12, knee 8, shoulder cap 9, clavicle 9, elbow 6.5, wrist 4, finger knuckles
~1 cm), smoothed where bones mix, at most 4 per point. On all 34 game clips (8 frames each) folded triangles went from
72,489 to about 46,000 (fewer in every body area: wrist / forearm, knee, hip, belly, chest, clavicle); rest pose moves 0.0006 mm.
Second pass (Daniel 2026-12-22, "properly skin weight paint the female mannequin", fists + under-breast crease): repainted
on his Female-base rig (template `lucia_female`, his joints / rot / face kept byte for byte; only `weights` / `skin` /
`painted` change). Same method plus: finger knuckles wider (radius 1.6 / 1.1 / 0.9 cm x 1.3, side by side fingers 1 cm,
was 1 / 0.7 / 0.6 / 0.6) so a closed fist bends round the knuckle instead of folding; a breast mask round `pectoralL/R`
(10 cm across, 9 up, 13 down, 5 back) hands the Spine / Hips share inside it to Spine1, so the whole breast and the fold
under it move as one piece with the rib cage, then smooths inside the mask so it blends into the chest. Pectoral and glute
bones get no paint (glutes carved at load as before). Folds on 7 clips x 6 frames vs his rig's old auto weights:
24,941 -> 14,107 (hand 8,508 -> 5,191, clavicle 5,072 -> 312, thigh, shin, hips, forearm, neck all down; belly 481 ->
2,307 and foot 1,064 -> 1,473 up). Rest pose moves 0.0006 mm.

### Default pieces (`pieces_off`, Daniel 2026-12-19)

`<Base>.rig.json` `pieces_off: [mesh name, ...]` = the base's own pieces (clothes, hair, shoes ...) it opens WITHOUT.
Names are three.js mesh names (each material of a multi-material mesh by its own name, as Character Studio's Parts tab
and Weight Studio's asset list show them). `rfApply` hides them (`rfPieceOff`, `userData.rfOff`), so Rig Forge 3D,
Rig Studio 3D (view + Test) and the game drop them; Character Studio 3D starts them unticked (`c3dPieceOn`: a design's
own `base_meshes[name].on` still wins); Weight Studio 3D hides them the first time it sees them. Nothing is deleted:
the .glb and its weights are untouched. Set with "Make this the body's default" in Character Studio (Parts tab) or
Weight Studio (Assets). Rig Studio / Weight Studio saves keep the key as on disk.

## 18. Faces on the real face bones (face3d.js, Daniel 2026-12-25)

- **Controls** (`F3_PAIR`, `F3_MID`): one vocabulary for every head, in eye distances (u): [out from the midline, up,
  forward]; lids = closure (0 rest, 1 shut, below 0 wider), jaw / gaze in degrees. `{L, R}` = the sides differ.
- **Rig tables** (`F3_RIGS`): which controls move which bone and how far it follows the jaw. `base` = Lucia's rig (DAZ
  Genesis 8 names, single bones), worn by every face. `rigify` = Freya's DEF- chains, only used when the fit cannot load.
- **Every other face gets Lucia's rig fitted at load** (`facefit.js` `ffFit`, called by `f3Setup(root, {id, fix})`; Daniel 2026-12-25
  "make lucia's face rig the baseline default"). `ffRead` sorts the head's pieces (skin, eye, brow, lash, mouth, hair) ->
  `ffScan` depth picture of the face -> `ffMarks` 60 landmarks (eye openings, brows, nose, mouth line, chin) -> `ffWarp` a smooth
  map from Lucia's landmarks to these. Her 69 bones go in under Head through that map; each skin point looks up how
  the same spot of her face is weighted (`ffSample`, upper and lower lip / lid apart). Lid edges are weighted by the exact
  turn each point needs to meet the other lid (`ffTurn`). Moves scale with the face (`ffSizes`: mouth width, eye width ...).
  A name the body already uses is renamed `<name>_was`. Nothing is written; the rest pose moves 0.000 mm.
- **Mouths**: open lips with an own inner mouth keep it (`ffPieces`), hung on a dark bag at the lip edge (`ffBag`) and drawn a
  little further back (`ffBehind`) so it never shows through lip or chin. Lips sewn shut are cut along the mouth line (`ffCut`)
  and get Lucia's inner mouth (`ffMouth`); the tucked-in skin is tinted as inner lip (`fit.wet`).
- **No eyes or no mouth found = no face**: `ffFit` returns null (mannequins, plain game body). A new body whose marks land wrong:
  add its corrections to `FF_MARKS` (x, y from the middle between the eyes, metres). `F.slide` = flat eyes, lids slide.
- `facebase.js` is generated from Lucia by `node v3/tools/facebase_make.js`; run it again only when her face weights, `ffMarks` or
  `ffLabels` change.
- Lids turn about the eyeball's centre (flat eyes excepted, see above). The jaw turns about a point just under its joint and slides forward
  past 5 degrees, at most 32.
- **Call order**: `f3Setup(root)` once with the bones at rest; then per frame, after the body clip, `f3Tick(player, ms)`.
  `f3Play(player, 'eyes' | 'mouth', name, {k, speed, blend, hold, off, loop, mirror, delay})`, `f3Emote(player, name)`,
  `f3Rest(F)` puts every bone back exactly.
- **Moved joints**: `rfApply` can leave a bone away from the skin it drives (Rig Studio moved its parent). It keeps the true
  bind place in `bone.userData.rfBind`, and face3d hands the move over from there. Without it faces explode.
- **Skin weights**: faces need the artist's weights on the face. Lucia's saved rig had teeth and eye bones smeared over
  lips and lids (painted / generated weights), which tears the mouth. `python v3/tools/face_weights_restore.py <Base>.glb`
  puts back the .glb's weights for the points its artist gave to face bones and leaves every other point as saved. Run it
  again if somebody re-generates Lucia's weights (`--check` only looks).
- **The repair is automatic since 2026-12-25** (`rfFaceBack` in `rigfit.js`, called by `rfApply`): every point the .glb gives
  to a face bone (more than 2 %) gets the .glb's own weights back as the rig goes on, in every studio and the game, so a
  `.rig.json` saved before that (Update V3 keeps a file changed on the PC) needs no script. All other points stay as saved
  and the file itself is not touched. A file saved by Weight Studio since carries `painted.face: 1` = its face is used
  exactly as saved, so painting a face on purpose still works.
- Lucia's upper teeth are modelled about 1 cm above the lip: they come down (`drop`) as the lips part; her lower teeth give way (`sink`) when the lower lip rises. Her fangs are four
  added canine bones, her gums / tongue are tinted by vertex colour, both only on the loaded copy.
- Checks: every preset cut into every other at five moments (22,180 cuts): no jump in place, no speed step over 4 % of a
  control's range per frame, neutral = rest, all shape keys 0. Player about 0.03 ms a frame; with Lucia's folds (below)
  about 0.75 ms (headless, no GPU).
- **Mouth and cheeks work together (Daniel's red sketches 2026-12-25)**: in the rig table one control drives several bones
  (`corner` also moves cheekUpper, cheekLower, nasolabial*, outer lips). `slant` = the pressed-down brow lays the inner lid
  at an angle. Move `lipUO` / `lipLO` along with `corner`: left behind, they make a flap at the lip corner.
- **An open mouth pulls the cheek TAUT** (`f3Taut`, table `taut`): skin curving out beside a shouting mouth looks "like a
  burst of air got shot into her mouth". The spots beside the mouth go onto the straight line nose wing -> jaw, just
  outside the lip corner, front and side view alike; the mouth's sides stay close to the teeth (.17 out with clenched teeth). Off for smiles (raised corner). Do not push cheeks outward (`bulge`) in a shout.
- **Shout mouth shape (Daniel's reference photos + sketch 2026-12-28)**: a shout opens TALL, with straight sides and a flat
  bottom, about as wide as the nose wings at the top: `corner` about 0 out (not pulled sideways), upper lip high (`lipUM` /
  `lipUI` / `lipUO` up .2) so the whole upper teeth row shows, lower lip up ~.05 and its outer points out .06 so only the tips
  of the lower teeth show along a flat edge, lips pushed forward (lower more than upper, it swings back with the jaw).
  Smiling shout: the same with the corners lifted (.28) = wider at the top. rally, shout_growl, shout_smile follow this.
- **A wide-open mouth makes the face thinner by the cheeks** (`f3Thin`, table `thin`, Daniel 2026-12-28: "its face appears
  to become rounder which is not correct. it should become thinner by the cheeks the wider the shout"): from 5 to 30 degrees
  of jaw the jaw-skin is narrowed across (`Jaw` 13 %, `belowJaw` 16 %, a scale on the bone's own X, which is the face's X:
  every base face bone turns about X only, so the children keep their place) and the jaw angle / lower cheek spots slide in
  and a little back, so the sides of the lower face run in a V from the cheekbone to the chin. Every face wearing the base rig.
  Shouts, round 3 (Daniel 2026-12-28: "it looks like a chipmunk, she looks like she has an underbite"), native Lucia only:
  the jaw slides BACK as it opens (`thin.back` [amount, from, to deg], own ramp 12..24 so talking stays put), so the
  chin sits behind the upper teeth; the cheek skin beside the mouth is handed from `Jaw` to 10 bucket bones per side
  (`f3CheekBones`, `F3_HOLLOW`, children of Jaw with Jaw's bone inverse: rest pose identical, the vertex's whole Jaw slot moves
  to `cheekHollow{L|R}{n}`) that stay nearer the skull (`thin.hollow`); and a shout-only skin slide (`f3SkinSlide`, `thin.slide`)
  draws the cheek in to the jaw angle on the LOADED copy (shader attribute `f3slide` + normal delta, uniform faded in with the
  jaw from `slide.from` deg). Saved model + weights untouched. Hoop earrings weighted to Jaw / jawClench are remapped to Head on
  the loaded copy so they stay round. Runs wherever f3Apply runs (Face Studio, game).
- **Hand-set joints** (`F3_JOINTS` / `F3_JIDX`, `f3Joint`, Daniel 2026-12-28: "add the face joints to the face studio so that I
  can make any adjustments I want"): every face bone of both rig tables (and the rigify irises) has 6 more numbers in the
  control vector: move [side, up, fwd] in u along the model's own axes and turn [x, y, z] degrees (Euler XYZ) about the joint.
  A preset's changes are `p.J = {bone: [6]}` (set by `f3SetJoints(faces3d.json joints)`), added to EVERY key by `f3Compile`, so
  they ride strength, way in / hold / way out, drift and Swap sides (`f3JMirror`: twin bone via `F3_TWIN`, side move and the
  up / forward turns flipped). In `f3Apply` they go on each spot's matrix last (after controls, `f3Taut`, `f3Thin`), turned
  about the spot's own point; the face joints below it follow (`s.jd`, `s.jpar` = the bone's parent spot, else Lucia's tree
  `F3_RIGS.base.follow`, since a fitted face hangs every bone from Head; run in `F.jorder`). Neutral presets' J is not blended:
  it is `F3_RESTJ`, added under every face in `f3Step` (the resting face). No J = bones bit-identical to before.
  Cheek bucket bones, fangs and the iris bones of the base rig are not editable (they follow their parents).
- **Folds in the light** (`f3Folds`, `F3_FOLD`): sliding skin bones does not turn the normals, so creases were
  lit as if nothing moved. The normals are worked out again from the posed skin, hollows get darker. `line` = the straight
  nose-to-jaw fold, drawn per pixel in the skin material (`f3LineHook`, on top of `c3dShadeHook`) and measured on the POSED
  face, so it stays straight whatever the skin does. Light and tint only; `f3Rest` puts it all back.
- **Eyes-only presets** (`F3_EYES`, 44): neutral, stoic, glare, fury, resolve, shocked, surprised, smile, snarl, wince, winded, sad,
  scared, suspicious, smug, tired, closed, cold, wink, dazed; from Daniel's reference sheets: bored, disinterest, weary, side_eye,
  contempt, judging, incredulous, eye_roll, hurt_shut, squeeze, hurt, soft, coy, bright, bright_side, cheeky, dreamy, longing,
  kiss_closed, grieving, tearful, seethe, glare_wide, weighing. Lids that shut must add up to 1 or more (`lidU` + `lidL`); a
  hard squeeze is made to meet on the lower lash line, where the lids fit the eyeball.
- **Iris and pupil** (`f3Irises`, controls `iris` / `pupil` = size added, 0 = own size): four added bones under the eyeball
  bones, on the loaded copy only. The white of the eye has a hole the size of the iris: its edge follows the iris bone,
  otherwise a small iris shows a ring. `gaze` = [side, up, how far each eye drifts outward] in degrees.
- **Creases round the eyes** (`F3_EYE_LINES`, `f3EyeLines`): frown, nose root, nose, two forehead lines, worry line, under the
  eye, crow's feet. Same per-pixel way as the nose-to-jaw fold; `how` = what makes each one, `mid` = it crosses the middle of
  the forehead with the same strength from both sides (without it a raised single brow cuts the line off dead).
- `droop` (rig table) = a sad brow lets the outer upper lid hang.
- **Mouth-only presets** (`F3_MOUTHS`, 50): neutral, stoic, smile_closed / _teeth / _open, growl_closed / _teeth / _fangs,
  shout_growl, shout_smile, shock_slack, surprise_drop, winded_gasp, rally, smirk, grin, laugh, frown, scared, grit, pain,
  disgust, pout, pressed, pant; from the reference sheets: bored, mouth_aside, tucked, purse, smile_faint, smile_soft, smile_dimple,
  parted, playful_open, laugh_side, kiss, snarl_talk, sneer, scowl, loathing, shout_narrow, lip_curl, appalled, moan, cry_out,
  grimace_thin, clench, sad_pout, quiver, tight_sad. No round "oh": her five lip points a side pinch into a box when pulled into a small circle.
- **Creases round the mouth** (`F3_MOUTH_LINES`): smile fold, sneer, dimple, frown line, chin. Past 20 degrees of jaw the curved
  smile fold gives way to the straight nose-to-jaw fold, also in a smiling shout.
- **Lip corners**: raise `corner` and keep `lipUO` low (about 0 or below) for a smile that ends in a point; a high `lipUO`
  makes a boxy corner or a torn-looking tip. `f3UpperLip` takes the jaw's share off Lucia's upper lip points (they hung as a
  dark flap in an open mouth; loaded copy only). `lowerTeeth` sinks at most .2 u and, as it sinks, lies flatter (23 degrees)
  and further back: her back teeth stand ~.15 u higher than the front ones and stuck up as tusks beside a small opening.
- **Small openings**: raise `lipLM` / `lipLI` to .09 or more (that hides the lower teeth) and open with the jaw instead; bring `lipLO` up
  to .1 - .17 and `lipUO` down to about 0, so only the middle opens and the corners stay sealed.
- **Emotions** (`F3_EMOTIONS`, 52): 7 for battle + the 45 faces of Daniel's four reference sheets (2026-12-25: Angry, Bored, Cute, Despise,
  Distrust, Judgemental, Pain, Playful, Romantic, Sad), ids `angry_1` .. `sad_4` = the sheet's numbers. `group` = the heading in the studio.
- `f3Share` limits what eyes and mouth push together (cheek up and forward, side of the nose). Stills drawn without the player
  have to call it too, else smiles show a cheek ridge the studio does not have.
