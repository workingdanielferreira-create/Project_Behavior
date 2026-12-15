# Base characters + outfits (V3) — credits

Collected 2026-12-13 as starting bodies for V3 fighters (hair, outfits and toon materials go on top). Both sources
are **CC0 1.0** (public domain, http://creativecommons.org/publicdomain/zero/1.0/), by Quaternius: no attribution
is required, it is given here anyway. Licence checked on the itch.io pages ("Creative Commons Zero v1.0 Universal")
and in each pack's licence file. Only the free [Standard] downloads were taken ($0 "name your own price"); the
paid [Source] tiers were not.

| Folder | Source | Page |
|---|---|---|
| quaternius_ubc/ | Universal Base Characters [Standard]: `Superhero_Male.glb`, `Superhero_Female.glb` (body, eyes, eyebrows, default hair), hairstyles + eyebrows rigged to the `Head` bone, `skins/` = light / dark skin base colours (1024 px JPEG, swap the body material's map) | https://quaternius.itch.io/universal-base-characters (https://quaternius.com/packs/universalbasecharacters.html) |
| quaternius_outfits/ | Modular Character Outfits - Fantasy [Standard]: 4 full outfits (Male/Female Peasant, Ranger) + `parts/` (26 separate pieces: body, arms, legs, feet, hoods, pauldrons, bracers, belts, kneepads) | https://quaternius.itch.io/modular-character-outfits-fantasy (https://quaternius.com/packs/modularcharacteroutfitsfantasy.html) |

Changes: glTF -> .glb, textures resized to 1024 px, normal / roughness maps (and opaque base colours) as JPEG,
unused vertex attributes pruned. Skeletons and skin weights untouched (no quantization on skinned meshes).

**Skeleton:** these use Quaternius' Unreal-style skeleton (`root, pelvis, spine_01..03, neck_01, Head, clavicle_l,
upperarm_l, lowerarm_l, hand_l, thigh_l, calf_l, foot_l, ball_l` + fingers, 65 bones), the same as the outfits, so
an outfit is worn by binding it to the base body's bones by name. The V3 rig (`v3/RIG_SPEC.md`) uses Mixamo names
(`Hips, Spine, LeftArm ...`): to put V3 clips on these bodies, rename the bones (pelvis -> Hips, spine_01..03 ->
Spine/Spine1/Spine2, neck_01 -> Neck, clavicle_l -> LeftShoulder, upperarm_l -> LeftArm, lowerarm_l -> LeftForeArm,
hand_l -> LeftHand, thigh_l -> LeftUpLeg, calf_l -> LeftLeg, foot_l -> LeftFoot, ball_l -> LeftToeBase, same for
_r / Right) and retarget the rest pose the way `v3/tools/blender/paragon_moves.py` does for Unreal-skeleton packs.

## girush_yw/ (added 2026-12-14, anime-proportioned base)

| Folder | Source | Licence | Page |
|---|---|---|---|
| girush_yw/ | "Base Rigged Stylized Humanoid Character (YW)" (Young Warrior) by Girush: `YW_Male.glb` = slim anime-proportioned male body, head, eyes, hair, its body / face / eye textures | **CC0 1.0** (OpenGameArt licence field and the pack's readme: "released under CC0 / Public Domain") | https://opengameart.org/content/base-rigged-stylized-humanoid-character-yw |

Changes (by `v3/tools/blender/yw_import.py`, from the pack's .blend): metres, modifiers applied, materials rebuilt
from the pack's own textures, twist / helper bones merged into their parents, bones renamed to RIG_SPEC (Mixamo)
names (incl. LeftEye / RightEye, and its sword mount as Weapon_R / WeaponTip_R), the pack's 3 demo clips left out.

## anime_parts/ (added 2026-12-14, swing-bone test parts)

| File | Source | Licence |
|---|---|---|
| Hair_Ponytail.glb, Hair_TwinTails.glb | tails generated for Project Behavior by `v3/tools/blender/anime_parts.py`; the hair cap and its texture are Quaternius UBC `Hair_SimpleParted.glb` (see quaternius_ubc above) | **CC0 1.0** (own work + CC0 cap) |
| Anime_Skirt_Pleated.glb, Anime_Skirt_CoatTails.glb | generated for Project Behavior by `v3/tools/blender/anime_parts.py` (fitted to the UBC female body, skinned to `pelvis`) | **CC0 1.0** (own work) |

Built on the UBC skeleton, so every UBC base wears them. They carry no swing bones: Character Studio 3D makes those.

## proxy_parts/ (added 2026-12-14, Character Studio 3D QoL #8: more free outfits and hair)

| Files | Source | Licence |
|---|---|---|
| `proxy_parts/<slot>/Female_*.glb`, `Male_*.glb` (199 items x 2 bodies: hair, headwear, face, neck, tops / dresses, over-the-top layers, skirts, legs, hands, socks, feet) | **Proxy** by overscore_media, OpenGameArt, https://opengameart.org/content/proxy (`proxy_1.5.blend`) | **CC0 1.0** (page: "License(s): CC0") |

Changes (by `v3/tools/blender/proxy_import.py`, from the pack's .blend): each item's modifiers applied (+ one smoothing
level on light meshes), mapped from the Proxy body onto the Quaternius UBC female / male body (height slices for the
torso, head and skirts, bone segments for arms and legs), pushed out of the body, given the UBC body's skin weights
(hair / headwear / face items: Head bone), colours brought to sRGB (hair light grey so any tint works), and a
per-part skin mask (glTF extras `c3d_cover`). Left out: novelty, workwear, medical and underwear items. Every file's
glTF extras `c3d_src` names its Proxy item.

## vroid_hair/ (added 2026-12-14, anime hairstyles)

Hair only, taken from the sample avatars of the VRoid Studio alpha versions by the **VRoid Project (pixiv)**, as
collected on OpenGameArt: "VRoid Studio CC0 models", https://opengameart.org/content/vroid-studio-cc0-models
(page licence field: **CC0**; the uploader writes that these alpha samples "were explicitly released by VRoid under
CC0" and points to VRoid's own help article
https://vroid.pixiv.help/hc/en-us/articles/4402614652569-Do-VRoid-Studio-s-sample-models-come-with-conditions-of-use ,
which could not be opened from here). Each file's own VRM licence block (`extensions.VRM.meta`) was read:

| Style (file `<Female\|Male>_<Style>.glb`) | Source file | Licence in the file's VRM meta |
|---|---|---|
| Cat_Ear_Twin_Tails | HairSample_Female.vrm | `licenseName: CC0` |
| Spiky_Short | HairSample_Male.vrm | `licenseName: CC0` |
| Blunt_Bob_Hairclip | AvatarSample_D.vrm | `Other`: VRoid Hub licence URL with redistribution=allow, modification=allow, corporate + personal commercial use allowed, credit=unnecessary |
| Mushroom_Bob_Ahoge | AvatarSample_E.vrm | same VRoid Hub licence as above |
| Short_Fluffy_Horn_Clips | AvatarSample_F.vrm | same VRoid Hub licence as above |
| Long_Side_Ponytail | AvatarSample_G.vrm | same VRoid Hub licence as above |
| Long_Straight_Hime | Sendagaya Shino.vrm | same VRoid Hub licence as above |
| (scalp layer of Cat_Ear_Twin_Tails / Spiky_Short) | Base_Female.vrm | `licenseName: CC0` |

Not used: AvatarSample_D_Darkness (same hair as AvatarSample_D), Sakurada Fumiriya (its hair does not survive the fit).

Changes (by `v3/tools/blender/vroid_hair.py`, from the .vrm files): the Hair001 mesh + the HairBack scalp layer only,
turned to face +Z, fitted to each UBC head (per-axis head scale, heights by eyes / crown, each vertex keeps its
distance to the scalp), pushed out of the shoulders / back, cards turned to face out, weighted Head -> neck_01 ->
spine_03 down the hair, dark / grey strand textures made light grey (tinted in the studio), colourful clip / ribbon
textures kept.

## supplied_parts/ (added 2026-12-14, packs Daniel downloaded) - SOURCE / LICENCE UNKNOWN

**Source and licence not recorded: supplied by Daniel. Check each one before any public release.** None of the files
carried an author or licence, and none could be matched online. Daniel confirmed he wanted them loaded (2026-12-14).

| Files (`<slot>/<Female\|Male>_<Name>.glb`) | From | Notes |
|---|---|---|
| hair/Freya_Long_Layered, torso/Freya_Halter_Top, skirt/Freya_Pleated_Mini_Skirt, socks/Freya_Thigh_High_Stockings | `Freya.blend` (in `Blend.rar`), a Rigify-rigged character | no author / licence inside the file |
| hair/Strand_Hair_01 .. 105 | `nv+toufa.obj` + `.mtl` (a sheet of strand-mesh hairstyles, materials `samor_1125_*`) | no author / licence |

Changes (by `v3/tools/blender/rigged_import.py`): Freya's clothes fitted to each UBC body (proxy_import.py's map with
Freya's body as the source, pushed out, weights from the UBC skin), her hair by vroid_hair.py's head map; colour maps cut
to 1024 px (normal / roughness maps dropped), hair made light grey. Each sheet hairstyle scaled onto the UBC head by
its crown and band width, pushed out, half its triangles kept, light grey.

Not loaded: `Mannequin_female.FBX` / `Mannequin_male.FBX` (bare unrigged bodies, the studio already has rigged bases),
`Lucia_gta6.blend` + `Lucia-textures.zip` (a copy of a commercial game's character built from paid store assets: never
use), `LICENSE-three.txt` (the three.js code licence, it does not cover any of these models).

## vroid_bases/ (added 2026-12-15, anime base bodies)

Whole VRoid sample avatars as bases (bodies, faces, their own clothes and hair), from the same OpenGameArt page as
vroid_hair/ ("VRoid Studio CC0 models", https://opengameart.org/content/vroid-studio-cc0-models). Licence read from
each file's own VRM meta:

| File | Source file | Licence in the file's VRM meta |
|---|---|---|
| VRoid_Female.glb | Base_Female.vrm (+ the hair of AvatarSample_D.vrm, this base has none) | `CC0` (AvatarSample_D: VRoid Hub licence, redistribution / modification / commercial use allowed, credit unnecessary) |
| VRoid_Female_Twin_Tails.glb | HairSample_Female.vrm | `CC0` |
| VRoid_Male.glb | HairSample_Male.vrm | `CC0` |
| VRoid_Male_Fumiriya.glb | Sakurada Fumiriya.vrm | `Other`: the same VRoid Hub licence (redistribution, modification, corporate + personal commercial use allowed, credit unnecessary) |

Changes (by `v3/tools/blender/base_import.py vrm`): turned to face +Z, J_Bip bones renamed to RIG_SPEC names, spring /
adjust bones merged into the bone they hang from, no shape keys, no vertex colours, textures cut to 1024 px.

## oga_bases/ (added 2026-12-15, more base bodies)

| File | Source | Licence | Link |
|---|---|---|---|
| QueChan_Female.glb | "QueChan" by practicing01 (art by watatita micro field, commissioned by practicing01 and released by them) | **CC0 1.0** (OpenGameArt licence field) | https://opengameart.org/content/quechan |
| Kzu_Female.glb | "Female Character" by LushoGames | **CC0 1.0** (OpenGameArt licence field) | https://opengameart.org/content/female-character |

Changes (by `v3/tools/blender/base_import.py blend`): bones renamed to RIG_SPEC names (QueChan has no Spine1 / toe bones:
retarget.js works without them), IK bones kept but unused, colour maps only, cut to 1024 px.

## supplied_bases/ (added 2026-12-15) - SOURCE / LICENCE UNKNOWN

**Not cleared for release: check each before any public release.** Daniel asked for them to be loaded.

| File | From | Notes |
|---|---|---|
| Freya_Female.glb | `Freya.blend` (in `Blend.rar`, supplied by Daniel) | no author / licence inside the file. Rigify DEF bones renamed to RIG_SPEC, split / breast / face bones merged, colour maps only |
| Mannequin_Female.glb, Mannequin_Male.glb | `Mannequin_female.FBX` / `Mannequin_male.FBX` (supplied by Daniel) | the files carry the scene names `Archinteriors7_08_112 / 113`, which looks like **Evermotion Archinteriors vol. 7** (paid stock models). Daniel chose to add them anyway (2026-12-15). Unrigged originals: cut to 24k triangles, a skeleton placed from the body's cross sections, bone heat weights cleaned per limb |
