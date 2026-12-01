# V3 style guide: look, feel and animation references

Read this before any V3 work that changes how the game LOOKS or MOVES (animation clips, FX, bodies, camera, world).
It records Daniel's confirmed taste and what each of his references teaches, in words and measurements.

**Copyright:** this repo is public. Reference footage / images from other games (Zenless Zone Zero etc.) are
"all rights reserved": keep them OUT of the repo. Only written lessons, timings and links go here. Never import,
trace or copy another game's models, textures or characters; our fighters are Daniel's own designs.

## The target (confirmed by Daniel 2026-12-01)

- **Fighters = full anime characters** at Zenless Zone Zero quality (not mannequins, not stick figures). Each keeps
  its 2D fighter's colour as its theme colour, a readable silhouette, one signature weapon, and hair / cloth /
  ribbons with secondary motion.
- **Hyper-action:** blistering speed, teleports, flash steps, blades crossing at new angles every pass ("to the
  viewer, that looks insane"). FX = "chaotic control, like a flame": never two passes alike, uneven rhythm.
- **Weight + physics too:** ZZZ snap and weight on the hits; no floating, no skating feet, joints bend the right way
  (v3-animation skill "Review questions").
- **2.5D cel look:** 3D shapes, flat cel bands, ink outlines, white-hot energy cores.
- **Camera = anime director:** shots, slow-mo, letterbox; nothing blocks the view.
- **World mood = per world**, set in World Studio 3D (no single fixed palette / sky).
- Feel references named so far: Zenless Zone Zero (snap, weight, fluid strings), Kingdom Hearts (Oathkeeper &
  Oblivion spins and arcs), Dragon Ball (kamehameha, aura, flight), One-Punch Man (serious punch), Bleach shunpo
  (flash steps), Fate's Gate of Babylon (portal blades).

## How to add a reference

Per reference: what it is (game, character, move, link / timestamp), which part matters (timing, pose, body
mechanics, cloth / hair, FX, camera, impact), Daniel's words on what grabbed him, the measured lesson, and what NOT
to copy. Clips: extract frames (`ffmpeg`), contact sheets, per-frame motion (mean frame difference) to find strikes,
holds and eases. Bad examples (what looks floaty / stiff / cheap) are welcome too.

## References

### ZZZ · Ye Shunguang · basic attack string (Daniel 2026-12-01)

Source: skowt.cc model viewer recording (13.7 s, 30 fps, sword user). Daniel: "each attack has such fluidity and
seamlessness in its transition between attacks".

| Time | What happens | Length |
|---|---|---|
| 0.0-0.5 s | Hit 1: dip into a crouch, blade flicked up, spin, settle | 0.5 s |
| 0.5-1.37 s | Ready stance, weight on one hip, hair / skirt still swaying | 0.9 s hold |
| 1.37-2.85 s | Hit 2: low two-blade lunge, leaves the ground, inverted cartwheel (2.1-2.2 s), ENDS IN THE AIR, blade out | 1.5 s |
| 2.9-3.9 s | Holds mid-air in that pose | 1.0 s hold |
| 3.9-4.95 s | Hit 3: STARTS FROM the air pose, flips inverted, lands crouched, blades fanned, rises | 1.05 s |
| 5.0-5.85 s | Standing, blade still raised behind | 0.85 s hold |
| 5.9-6.8 s | Hit 4: stepping turning sweeps, ends blade low | 0.9 s |
| 6.8-7.55 s | Low guard | 0.75 s hold |
| 7.57-8.9 s | Hit 5 (finisher): jump, spin, head-down dive, lands and PLANTS the sword in the ground | 1.35 s |
| 9.0-10.0 s | Stands beside the planted sword | 1.0 s |
| 10.0-11.8 s | Outro: arm sweep, blades fly back to her hand, one raised, lowered to idle | 1.8 s |

Lessons (apply to every chain):

1. **Each hit ends in the next hit's start pose.** Air-ending hit -> next starts in the air; blade raised -> next
   swings from there. A chain never passes through idle / neutral; only a chain that STOPS gets a short recovery.
2. **Holds are moving holds.** Between hits the body moves ~10x less than in a strike (mean frame difference
   ~0.1-0.3 vs 1-2), but hair, skirt panels and ribbons keep drifting: secondary motion bridges the gap, nothing
   freezes.
3. **Strikes ease out, never stop dead:** build ~0.1 s, sustain ~1 s, decay ~0.3 s into the resting pose.
4. **Height changes every hit:** ground -> air -> land -> ground -> air -> planted. The string travels.
5. **The weapon has continuity:** blade angle carries across hits, extra blades fan, the finisher plants it and the
   outro recalls it.
6. **The finisher is punctuated:** plant + ~1 s of stillness + a deliberate recall = the string feels finished.

Caveat: the 0.75-1 s holds may be partly the viewer pausing between clips; in the game they are combo-input windows.
The pose continuity is the lesson, not the exact hold lengths.

### ZZZ · Ye Shunguang · special attack (pending)

Daniel: "look at the pacing and flow. It's not rushed, it takes its time with intention, not simply for the sake of
it." The clip did not arrive (both uploads were the basic attack); analyse it when re-sent.

### ZZZ · Velina (look only, 2026-12-01)

skowt.cc/a/8EZz4lf4D, studied from stills (the 3D viewer needs a GPU). Tall elegant silhouette (1.74 m); a tight
palette (deep navy + white + silver-lilac, small gold accents) = one strong theme colour + white, like the 2D
roster's single colour; flowing hair, ribbons and a split jagged skirt for secondary motion; one signature prop (a
large folding fan); clean cel shading with soft bands, glossy only where it matters.

### ZZZ · Ellen (named earlier, 2026-11-22)

skowt.cc/a/C7sbRpSCm. Move set and rig notes are in HANDOFF.md "Reference for rigs and animation".
