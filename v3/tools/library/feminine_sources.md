# Feminine animation sources (Daniel 2026-12-16)

Free mocap with feminine body language, turned into Rig Forge 3D move packs by `v3/tools/bvh_pack.py`
(`characters/ual_swordsman/packs/<Name>.glb`, listed as **Pack · <Name>**). They play on every base body through
retarget.js like the other packs. Licences were read on each source's own page or LICENSE file on 2026-12-16.

| Pack | Source | Licence | What is in it |
| --- | --- | --- | --- |
| `Feminine_Styles` | 100STYLE (Ian Mason et al.), https://www.ianxmason.com/100style/ | CC BY 4.0 (attribution required) | 23 styles x walk / run / walk back / run back / side step / side run / idle = 161 looping cycles |
| `Feminine_Mocap` | Cologne Motion Capture Database (TH Köln), https://mocap.web.th-koeln.de/ | CC BY 4.0 (attribution required) | every take of its 5 female performers except T-poses and moves that need stairs / a box: 51 moves |
| `Feminine_NC` (Daniel 2026-12-16: "include it") | Bandai Namco Research Motiondataset 1 + 2, https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset | CC BY-NC 4.0 (attribution, NO commercial use) | the "feminine" style of every content: 417 moves (walks, walk back / left / right, runs, dashes, turns, waves, byes, bows, guide, raise hands). Kick / punch / slash / dance exist in "normal" style only |

100STYLE styles used: FairySteps, GracefulArms, WiggleHips, Strutting, OnHeels, Tiptoe, Skip, Elated, Proud, CrossOver,
BouncyLeft, BouncyRight, ArmsBehindBack, Akimbo, TogetherStep, SwingShoulders, Neutral, Cat, Waving, OnToesCrouched,
Kick, Punch, KarateChop. Each per-style BVH is linked from the 100STYLE page (Google Drive), plus `Frame_Cuts.csv`.
`Neutral_ID.bvh` must be in the folder: its stance is taken as "upright" (`bvh_pack.neutral_spine`).

Cologne: the take list comes from the site's search (`getResults.php?actor=<name>`, actors Marian, Erxleben,
von Bingen, Supernova, Mira); save it as `takes.tsv` (file path TAB description) beside the .bvh files.
One take (Erxleben, Victim, winding run, 02.54.44 PM) is missing on the server (404).

Checked and NOT used:
- VRoid Project VRMA motions (pixiv): free and commercial use allowed with credit, but redistributing them in an
  extractable form is forbidden, and this repo is public.
- LAFAN1, ZeroEGGS, Motorica Dance, InterAct (and Daniel Holden's retargets of them): non-commercial only.
- Rokoko free packs: behind a sign-up, redistribution not stated. Mixamo: needs an Adobe login, no raw redistribution.
- CMU mocap: free to copy / modify / redistribute, but performers are not labelled, so no feminine set to pick.
- Styloo "Mari" (itch.io): CC0 but 14 stylised clips, paid download ($2).
