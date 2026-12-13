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
