# Creature credits

Every file here was baked by `tools/creatures_bake.mjs` from the original download, so all of them are modified: parts merged into one mesh, textures packed into one small picture, some triangles removed, only the clips the game plays kept. The game also draws them with its own toon shading and outline.

| In the game | File | Original | Author | Licence |
|---|---|---|---|---|
| elk | `elk.glb` | [Elk Animated Stylized](https://sketchfab.com/3d-models/elk-animated-stylized-26e54fa5c1d74edba61f5c5a97c95798) | WildMesh 3D | CC Attribution |
| slime | `slime.glb` | [Slime](https://sketchfab.com/3d-models/slime-a126030f5c894e58834cbd72d9e38823) | Rodrigo Bento | CC Attribution |
| goblin | `goblin.glb` | [Golin Shaman](https://sketchfab.com/3d-models/golin-shaman-c5a50fb9b73d4a9bbaffb0053a797d2e) | semezdar | CC Attribution |
| wasp | `wasp.glb` | [Cartoony Wasp Animated](https://sketchfab.com/3d-models/cartoony-wasp-animated-6aed318656964f929b3cc2e06902ef33) | EchoCG | CC Attribution |
| rabbit | `rabbit.glb` | [Low-poly animated rabbit](https://sketchfab.com/3d-models/low-poly-animated-rabbit-dcf4d25f535347b1bfb859c659314bde) | Pneshik | CC Attribution |
| elephant | `elephant.glb` | [Elephant](https://sketchfab.com/3d-models/elephant-4ae161372d6a4219a87340339d1ffe03) | Rukh3D | CC Attribution |
| spider | `spider.glb` | [Hybrid_Spider_Animated](https://sketchfab.com/3d-models/hybrid-spider-animated-505b631084cf498c978f6448705adb79) | R-LAB | CC Attribution |
| smallfry | `smallfry.glb` | [Small Fry](https://sketchfab.com/3d-models/small-fry-7b61898413b14b5bad459f82eed5071a) | Ningtam Wahengbam | CC Attribution |
| demon | `demon.glb` | [Demon Ranged - Animated & Game Ready](https://sketchfab.com/3d-models/demon-ranged-animated-game-ready-ac6ac6337e9647a6beb39db837b3733d) | Tiago Barracha | CC Attribution |
| skeleton | `skeleton.glb` | [KayKit Skeleton Minion](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | Kay Lousberg | CC0 |
| skeleton_boss | `skeleton_boss.glb` | [KayKit Skeleton Warrior](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | Kay Lousberg | CC0 |
| zombie | `zombie.glb` | [Low Poly Zombie](https://sketchfab.com/3d-models/low-poly-zombie-0d60cd9d07b64d3b9b45239911e23811) | meteyektay | CC Attribution |
| troll | `troll.glb` | [Troll](https://sketchfab.com/3d-models/troll-bceb1cb47186457c8571a23e6aff1b8e) | SJunior3d | CC Attribution |
| treemonster | `treemonster.glb` | [Tree Monster](https://sketchfab.com/3d-models/tree-monster-62d04a4782664a7299ead06ddf9ff497) | xJiyu | CC Attribution |
| helldrake | `helldrake.glb` | [Hell Drake](https://sketchfab.com/3d-models/hell-drake-c8505007238d44bcb575c7763307a570) | Byuuru | CC Attribution |
| mushroom | `mushroom.glb` | [Mushroom Boss - game ready with animations](https://sketchfab.com/3d-models/mushroom-boss-game-ready-with-animations-ee611e4925e94a98baa4cfd3d89d3449) | iamjohnhult | CC Attribution |
| titanoboa | `titanoboa.glb` | [Zombie Titanoboa - Low Poly Animated Snake](https://sketchfab.com/3d-models/zombie-titanoboa-low-poly-animated-snake-c0a5b7414ee84da5951bbfe4acdbf7d6) | Mr Abraham | CC Attribution |
| blightqueen | `blightqueen.glb` | [Fireborne Blight Queen](https://sketchfab.com/3d-models/fireborne-blight-queen-0f65f0ee9ae9425bb6154c4a95a9c62a) | HighPolyDensity | CC Attribution |
| Worldwalker | `worldwalker.glb` | Built from scratch by `tools/worldwalker_bake.mjs` | this project | this project |

**Hit / die / dead / attack clips** (2026-12-26): made for this project by `tools/creature_moves` (key poses on each model's own skeleton, ragdoll-style settle) and added to the files above. The two skeletons' four clips are KayKit's own (Hit_A, Death_A, Death_A_Pose, Unarmed_Melee_Attack_Punch_A / 1H_Melee_Attack_Chop, from the same CC0 pack). Zombie and Mushroom king attack with their own `special` clip. The troll's and Rootwalker's attack is their own `special`, trimmed and blended.

CC Attribution = Creative Commons Attribution 4.0, https://creativecommons.org/licenses/by/4.0/. CC0 = https://creativecommons.org/publicdomain/zero/1.0/. The licence of each model is the one shown on its page when it was downloaded (2026-12-26).

Left out on purpose: models whose moves may come from Mixamo (Old King, Goblin Ghoul, Minotaur, Mountain Ogre, Orc Warrior).
