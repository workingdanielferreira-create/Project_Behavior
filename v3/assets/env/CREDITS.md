# Environment kits (V3) — credits

Collected 2026-12-13 for V3 arenas. Every source is **CC0 1.0** (public domain dedication,
http://creativecommons.org/publicdomain/zero/1.0/): no attribution is required, it is given here anyway.
The licence was checked on each download page (and in the pack's own licence file where it has one).

Each `<kit>.glb` holds a whole pack merged into ONE scene: one top-level node per source model, named after the
source file (e.g. `CommonTree_1`, `Wall_Plaster_Door_Round`), sitting at the origin. Shared textures are stored once.
Changes for every kit: textures resized to at most 1024 px (Poly Haven 512 px), opaque PNGs turned into JPEG,
unused data pruned, duplicates merged, vertex data quantized (KHR_mesh_quantization, read natively by
`v3/lib/GLTFLoader.js`, no decoder needed). Built with glTF-Transform (`v3/tools/assets_kit.mjs`).

| File | Source pack | Author | Models | Where |
|---|---|---|---|---|
| stylized_nature.glb | Stylized Nature MegaKit [Standard] | Quaternius | 68 | https://quaternius.itch.io/stylized-nature-megakit (also https://quaternius.com/packs/stylizednaturemegakit.html, https://opengameart.org/content/stylized-nature-megakit) |
| fantasy_props.glb | Fantasy Props MegaKit [Standard] | Quaternius | 94 (4 with animations) | https://quaternius.itch.io/fantasy-props-megakit (also https://opengameart.org/content/fantasy-props-megakit) |
| medieval_village.glb | Medieval Village MegaKit [Standard] | Quaternius | 176 | https://quaternius.itch.io/medieval-village-megakit (also https://opengameart.org/content/medieval-village-megakit) |
| scifi.glb | Modular SciFi MegaKit [Standard] | Quaternius | 189 (8 animations) | https://quaternius.itch.io/modular-sci-fi-megakit (also https://opengameart.org/content/modular-sci-fi-megakit) |
| downtown_city.glb | Downtown City MegaKit [Standard] | Quaternius | 153 | https://quaternius.itch.io/downtown-city-megakit (also https://quaternius.com/packs/downtowncitymegakit.html) |
| polyhaven_rocks.glb | moon_rock_01 … 07, rock_07, rock_09, rock_face_01, rock_face_02, horse_statue_01, wooden_lantern_01 | Poly Haven artists (see each asset page, https://polyhaven.com/a/<name>) | 13 | https://polyhaven.com (1k glTF downloads), licence https://polyhaven.com/license |

Notes
- Quaternius itch.io pages are "name your own price" with a $0 minimum; only the free [Standard] downloads were
  taken (the paid [Source] tiers were not). Licence on each page: "Creative Commons Zero v1.0 Universal"; every
  pack's `License.txt`: CC0 1.0.
- `scifi.glb`: the pack's `Decal_Line_90.gltf` was skipped (its .bin is missing from the source zip).
- Poly Haven models are photo-scanned; they were picked as the low-poly ones that read well under the cel shading.

## Baked kits (baked_garden / baked_jungle / baked_dunes / baked_metropolis .glb), 2026-12-13

Generated with **@threenative/procedural-environment 0.1.26** (npm, **MIT**), script `v3/tools/assets_bake.mjs`, then
merged with `assets_kit.mjs` (1024 px max textures, quantized). The generators it vendors are MIT, Copyright (c) 2026
João Paulo Furtado: **Arbor** (trees), **forest-kit** (grass, flowers, shrubs), **Outcrop** (rocks) and **Apex City Kit**
(buildings and street furniture). The textures are the package's photo scans, all **CC0**: Poly Haven
(https://polyhaven.com, e.g. sakura_bark, palm_bark, japanese_cedar_bark, grass_medium_02, fern_02, jacaranda_tree,
island_tree_01, brick_wall_001, asphalt_02, concrete_layers_02) and ambientCG (https://ambientcg.com, LeafSet012 / 016 / 027).
Nothing was taken from the package's CC-BY parts (the Narva vehicle donors) or its remote gateway models.

| File | Pieces |
|---|---|
| baked_garden.glb | Sakura_1-3, Maple_1-2, Ginkgo_1-2, Bamboo_1-2, Sakura_Grand_4/5, Ginkgo_Grand_3, Cover_* (11 grasses / flowers x2), Shrub_azalea / hazel / blueberry |
| baked_jungle.glb | Kapok_1-2, Jacaranda_1-2, Araucaria_1-2, Coconut_1-3, Banana_1, Kapok_Grand_3/4, Baobab_Grand_1, Cover_* (8 x2), Shrub_elephantear / bromeliad / salal |
| baked_dunes.glb | Acacia_1-2, Saguaro_1-3, Joshua_1-2, FanPalm_1-2, Baobab_Grand_2, Cover_* (4 x2), Shrub_agave / creosote / thornbush / rosemary |
| baked_metropolis.glb | Tower_A-C, Office_A/B, Apartments_A/B, Store_A/B, Rowhouses_A, Warehouse_A, Garage_A, House_A, Lamp, Shelter, Hydrant, Mailbox, Dumpster, Antenna, Manhole, Barrier, Kerb, Cover_lushgrass / clover |

## vehicles.glb (Regions: cars, tractor, cones)

**Car Kit 3.1** by **Kenney** (https://kenney.nl/assets/car-kit), license **CC0 1.0** (see the kit's License.txt). The pieces are packed into one file with 512 px textures.
- **Cars:** sedan, sedan-sports, hatchback-sports, suv, suv-luxury, taxi, police, van, delivery, truck, garbage-truck, ambulance and firetruck.
- **Other pieces:** tractor, cone, cone-flat, box and debris pieces.
