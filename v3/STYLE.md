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

### ZZZ · Ye Shunguang · in-game string + special, FX in sync (Daniel 2026-12-02)

Source: Daniel's own screen recording (13.3 s, 30 fps): the basic string twice (0-3.0 s, 3.6-6.7 s) against a
training dummy, a calm walk-in (6.8-9.0 s), then her specials (9.0-13.3 s). Daniel: "look at how beautiful the fx
synchronises with her fluid animations". Measured with per-frame motion + screen brightness (flash peaks).

**One hit, frame by frame (string hit at 1.80-2.57 s):**

| Time | Body | FX |
|---|---|---|
| 1.80-1.93 s | spinning wind-up in the air | petals / shards + red sparks swirl round the body (the anticipation has its own FX, riding the body) |
| 1.97 s | blade comes through | the slash streak appears ONE frame before the peak |
| 2.00 s | contact | one full-screen bloom flash frame (brightness peak) |
| 2.03-2.07 s | (frozen) | near-identical frames = 1-2 frame hit-stop right after the flash |
| 2.03-2.20 s | body drops through the cut | the diagonal slash line STAYS, fading, ~0.25 s after the blade has moved on; a ground crack under it |
| 2.20 s | lands, sword planted | an orange shock ring at the exact landing frame |
| 2.23-2.57 s | holds beside the sword | dust / shock ring expands, a magic circle forms on the ground, a vertical light pillar rises at the plant |

**The special (10.40-11.37 s):** quiet coil (body low, hair / cloth swirling, FX almost dark) -> a 2-frame HELD
cross-glint at the blade (anime sword glint) -> the glint opens into a gold ring at her feet -> a huge star flare
(the clip's brightest frame) -> ~0.5 s of hundreds of radial blade-light streaks flying past a close over-the-shoulder
camera while she sweeps -> a white crescent trails the final sweep. Then a near-empty calm beat (12.0-12.2 s) before
the finale: an orange charge ball -> a big explosion with light beams raining down.

Lessons (FX <-> animation sync):

1. **FX are keyed to the body's beats, not a timer:** anticipation = small FX riding the body; the cut appears 1
   frame before contact; the flash sits ON the contact frame; the ground ring sits ON the landing frame; the pillar
   ON the sword plant.
2. **Layers hand over, never cut:** each FX starts while the previous one is fading (slash line fades as the ring
   blooms, the ring as the circle / pillar grows). Small motif particles (petals, sparks) linger as glue across the
   gap to the next hit.
3. **The cut outlives the blade:** the slash path stays ~0.2-0.5 s, exaggerated far past the body (screen-long
   streaks), so the eye reads the shape of the swing after it is gone.
4. **Contrast in time:** dark / quiet anticipation -> 1-2 frame held glint -> a single bloom frame -> 1-2 frame
   hit-stop -> big burst -> slow fade. Big moments are preceded by calm beats (the walk-in, the 0.2 s empty beat
   before the finale): that is the "takes its time with intention" pacing.
5. **One identity in every FX:** her colours (red / pink + white-hot core, gold for specials) and her motif (petals /
   shards) appear in every effect, so all FX read as hers.
6. **Camera joins the big moments:** specials move the camera in close behind her, with speed streaks flying past it.

### ZZZ · Ye Shunguang · special attack (model viewer clip, pending)

Daniel: "look at the pacing and flow. It's not rushed, it takes its time with intention, not simply for the sake of
it." The clip did not arrive (both uploads were the basic attack); analyse it when re-sent.

### ZZZ · Velina (look only, 2026-12-01)

skowt.cc/a/8EZz4lf4D, studied from stills (the 3D viewer needs a GPU). Tall elegant silhouette (1.74 m); a tight
palette (deep navy + white + silver-lilac, small gold accents) = one strong theme colour + white, like the 2D
roster's single colour; flowing hair, ribbons and a split jagged skirt for secondary motion; one signature prop (a
large folding fan); clean cel shading with soft bands, glossy only where it matters.

### ZZZ · Ellen (named earlier, 2026-11-22)

skowt.cc/a/C7sbRpSCm. Move set and rig notes are in HANDOFF.md "Reference for rigs and animation".

### ZZZ · four basic strings / an ultimate, model viewer clips (Daniel 2026-12-05, Blademaster review)

Sources: skowt.cc model viewer recordings (30 fps, footage NOT in the repo): Sunbringer (long blade / glaive, basic
string, 11.0 s), Manato (greatsword, basic string, 10.4 s), Lindverne (two-hand polearm, basic string, 8.8 s), Severian
(long sword, ultimate, 10.5 s). Daniel: "attack strings that I think look amazing". Measured with a character-following
crop (contact sheets at 10 fps) and per-frame motion (% of pixels changing).

| Reference | What happens | Measured |
|---|---|---|
| Sunbringer | lunge thrust -> 1 s moving hold -> jump with the blade straight up, aerial spin, thrust in the air -> lands on one knee -> low lunge -> tumble -> twirls the weapon -> plants it upright for the ending | strikes 0.1-0.2 s; 4 height changes in one string; ~2 s planted ending |
| Manato | greatsword on the shoulders, knee up -> spin into a wide crouch -> low sweep -> overhead -> deep lunge -> **inverted flip** with the sword -> coat-flaring spin -> **high kick** -> big sweep -> rests the sword on the shoulder | motion 5-14 % every frame until the rest: he never stops |
| Lindverne | pirouette with hair swinging -> lunge -> plants the weapon and **vaults over it** -> long reach lunges -> weapon spun round the waist -> knee slide -> drags it behind for the ending | weapon twirls as the links between hits |
| Severian (ultimate) | slow deliberate draw with coat / hair streaming (1.9 s) -> a flurry of lunges with the hips almost on the floor, body nearly horizontal -> a coiled crouch (the calm) -> one rising slash -> blade lowered, held | anticipation is a long MOVING hold; the strikes are near-horizontal |

Lessons (added to the chain lessons above):

1. **Full extension on every strike:** foot, hips, back, arm and blade on one line; the hips drop far (Severian ~half
   standing height). Upright, square stock poses read as "mocap", not anime.
2. **Something always moves:** dead time is cut; a hold drifts (cloth, hair, weight shift), the weapon keeps turning.
3. **Weapon twirls are the transitions:** the blade is spun in the hand between hits instead of returning to guard.
4. **Mix in the unexpected:** a kick, an inverted flip, a vault over the planted weapon: one per string.
5. **The ending is a pose with a prop:** weapon planted upright / rested on the shoulder / dragged behind, held 1-2 s.
6. **Snap, then linger:** ~0.1 s into the hit, the follow-through (and the slash trail) hangs on.

Applied to the Blademaster string v2 (HANDOFF "Blademaster"). Not copied: their weapons, outfits, characters, poses
frame for frame.
