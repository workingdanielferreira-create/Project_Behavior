# 3D weapon meshes (V3) — credits

Shared weapon meshes for V3 fighters (`v3/js/weapons3d.js` shape `mesh`, packed by `v3/tools/build_kits.py`).
Each `<id>.glb` is in the V3 weapon frame: origin = middle of the grip, +Y = grip -> tip, +X = edge / teeth side.

## oathkeeper.glb, oblivion.glb

This work is based on "Oathkeeper and Oblivion (Kingdom Hearts)"
(https://sketchfab.com/3d-models/oathkeeper-and-oblivion-kingdom-hearts-b29ff005b6cf46ee97ffcba5a966415d)
by PronoesPro (https://sketchfab.com/pronoespro) licensed under CC-BY-4.0
(http://creativecommons.org/licenses/by/4.0/).

Changes: split into one file per keyblade, decimated (~37k / ~14k -> ~4k triangles each), re-oriented and scaled to the
V3 weapon frame, texture reduced to 512 px JPEG (`v3/tools/blender/keyblades.py`).

## Basic weapon set (Daniel 2026-12-13): kk_*.glb, ph_*.glb

Converted by `v3/tools/weapons_import.py` (no Blender: numpy + Pillow + fast_simplification). Changes for every file:
re-oriented and scaled to the V3 weapon frame (origin = middle of the grip, +Y = grip -> tip, +X = edge / head /
barrel / shield-face side), merged into one mesh, only the base-colour texture kept (KayKit atlas 256 px PNG, Poly Haven
512 px JPEG; no normal / roughness maps). `ph_mace` was also decimated (14.8k -> 5k triangles).

Both sources are **CC0 1.0** (public domain dedication, http://creativecommons.org/publicdomain/zero/1.0/): no
attribution is required, it is given here anyway.

| File | Source model | Author | Licence |
|---|---|---|---|
| kk_sword.glb | sword_1handed | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_greatsword.glb | sword_2handed | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_axe.glb | axe_1handed | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_great_axe.glb | axe_2handed | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_dagger.glb | dagger | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_staff.glb | staff | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_wand.glb | wand | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_crossbow.glb | crossbow_1handed | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_shield.glb | shield_round | Kay Lousberg (KayKit) | CC0 1.0 |
| kk_shield_spiked.glb | shield_spikes | Kay Lousberg (KayKit) | CC0 1.0 |
| ph_katana.glb | Antique Katana 01 (https://polyhaven.com/a/antique_katana_01) | Tal Swicegood (Poly Haven) | CC0 1.0 |
| ph_mace.glb | Ornate Medieval Mace (https://polyhaven.com/a/ornate_medieval_mace) | Ulan Cabanilla (Poly Haven) | CC0 1.0 |
| ph_war_hammer.glb | Ornate War Hammer (https://polyhaven.com/a/ornate_war_hammer) | Ulan Cabanilla (model), James Ray Cock (texture) (Poly Haven) | CC0 1.0 |

- KayKit models: "KayKit - Character Pack: Adventurers 1.0" by Kay Lousberg (www.kaylousberg.com),
  https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (folder
  `addons/kaykit_character_pack_adventures/Assets/gltf`), licence file `LICENSE.txt` in that repository: CC0.
- Poly Haven models: the 1k glTF downloads; Poly Haven's licence page (https://polyhaven.com/license): every asset is CC0.

## More weapons (Daniel 2026-12-13, second round): q_*.glb, oga_double_sword.glb, oga_double_blade.glb, gen_lance.glb

Converted by `v3/tools/weapons_import.py` (OBJ / FBX read with the `bpy` package, then as above: re-oriented and scaled
to the V3 weapon frame, merged into one mesh, the flat material colours turned into a small palette texture). The
guns keep their grip in the fist with the barrel toward +X, like the pistol shape.

| File | Source model | Author | Licence |
|---|---|---|---|
| q_scythe.glb | Scythe | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_spear.glb | Spear | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_bow.glb | Bow_Wooden | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_double_hammer.glb | Hammer_Double | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_claymore.glb | Claymore | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_double_axe.glb | Axe_Double | Quaternius (LowPoly Medieval Weapons) | CC0 1.0 |
| q_sniper.glb | SniperRifle_1 | Quaternius (Low Poly Guns Pack) | CC0 1.0 |
| q_shotgun.glb | Shotgun_1 | Quaternius (Low Poly Guns Pack) | CC0 1.0 |
| q_rifle.glb | AssaultRifle_1 | Quaternius (Low Poly Guns Pack) | CC0 1.0 |
| q_smg.glb | SubmachineGun_1 | Quaternius (Low Poly Guns Pack) | CC0 1.0 |
| q_revolver.glb | Revolver_1 | Quaternius (Low Poly Guns Pack) | CC0 1.0 |
| oga_double_sword.glb | Double Sword (DoubleSword.fbx) | inog (OpenGameArt) | CC0 1.0 |
| oga_double_blade.glb | made here from Double Sword: hilt lengthened 1.8x, two copies joined hilt to hilt | inog (source model) | CC0 1.0 |
| gen_lance.glb | made here from code (`gen_lance` in the import script): no outside source | Project Behavior | (repo's own) |

- "LowPoly Medieval Weapons" by Quaternius, https://opengameart.org/content/lowpoly-medieval-weapons (download
  "Medieval Weapons Pack - Sept 2018.zip", OBJ folder), licence on the page: CC0.
- "Low Poly Guns Pack" by Quaternius, https://opengameart.org/content/low-poly-guns-pack (download
  "ultimate_gun_pack_by_quaternius.zip", OBJ folder), licence on the page: CC0.
- "Double Sword" by inog, https://opengameart.org/content/double-sword (download "doublesword.zip"), licence on the
  page: CC0 ("Credit is appreciated but not required"). The source has no materials: blade / guard / hilt colours were
  picked here.
