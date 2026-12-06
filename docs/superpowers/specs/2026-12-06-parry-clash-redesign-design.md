# V3 parry + clash redesign

Date: 2026-12-06 · Requested by Daniel · Scope: V3 only (`v3/`), 2D untouched.
Status: **DRAFT, waiting for Daniel's approval.** Nothing is built yet.
Mock-ups: `v3/design/parry_mockups.html` (2D storyboards, about 3x slower than the game).

## Intent

Daniel: "clean up the clash system ... it's going to be a core part of it. Currently the parries are very unclear, I
have no idea what I need to do, when I need to do it, the visual cues are just not there, and it just doesn't look fun
to engage with." The goal is a parry / clash system that is **intuitive, responsive, engaging and visually exciting**.

## Why today's system reads badly (review, `v3/HANDOFF.md`)

1. The tell (`hittime.js htGlint`) is brightest 100-190 ms before the hit and gone AT contact, while the perfect window
   is the first 130 ms after the press. Pressing on the bright glint usually gives only a NORMAL parry.
2. Four timing presses look alike: parry (RMB / Ctrl+Space), clash (J or parry on a flash), perfect snap (Space) and
   stance counters. The clash flash is the same white cross as the hit tell.
3. Clashes are harsh. The flash comes at a random 350-800 ms, an early press loses, the AI answers in about human
   reaction time, and J is also the attack key, so mashing loses.
4. Feedback is faint: a thin torus, normal and perfect look alike, and the 420 ms cooldown can't be seen.

## Decisions (Daniel)

| # | Decision | When |
|---|---|---|
| D1 | **The response depends on the tier of the attack being parried.** `attack_normal*` -> **B** quick parry. Offensive specials -> **A** ink-world perfect. Ultimates -> a **3-band ring, earlier is better**: outer band = **C** clash, middle = **A**, last moment = **B**, before the bands = too early (the hit lands). The banding applies to ultimates only. | 2026-12-06 |
| D2 | Non-offensive specials (defend / stance / buff) do not trigger A. | 2026-12-06 |
| D3 | **Double / triple parry = 2-3 quick presses.** A heavy hit splits into 2-3 small rings close together, the beats speeding up. Each missed ring lets part of the hit through. | 2026-12-06 |
| D4 | **Clearing every beat = a guaranteed counter** (a free counter window, like A's dash-through). | 2026-12-06 |
| D5 | **Beat count = automatic, with a per-action override** in FX Studio 3D. | 2026-12-06 |
| D6 | **AI parry rates = a Settings group with one set per tier**, starting from today's values. | 2026-12-06 |
| D7 | **Two normals meeting -> B.** The random-flash melee lock goes. | 2026-12-06 |
| D8 | **Beam struggles, shot clashes and slash-FX locks fold into C.** | 2026-12-06 |
| D9 | **Build approach 1: rework the existing pieces** (not a new module, not visuals-first). | 2026-12-06 |

## Proposed (mine, needs Daniel's OK; listed again under "Questions for approval")

- **P1 One cue language:** a ring closing onto your fighter means "press parry when it touches". The ring replaces the
  `htGlint` tell and is timed from `hittime.js htNext` (the real hit moments, measured or from data).
- **P2 One key:** Parry (RMB, Ctrl+Space still works) is the only defence-timing key, clash press included. J = attack
  only. Space keeps the perfect snap (dodge), which is a different verb (moving, not parrying).
- **P3 B's posture bar = the existing stagger bar** (`stagger.js`), not a new bar.
- **P4 Mirror for the AI:** when the AI parries you, you see the same visuals in its colours.

## Design

### 1. Tiers

The tier of a hit comes from the attacker's running action, `a.act.kind`:

| Kind | Tier | Perfect parry gives |
|---|---|---|
| `normal` (incl. air / dash normals) | Normal | **B** beat |
| `special`, `special2` (+ EX) with damaging hits | Offensive special | **A** ink flash |
| `special`, `special2` with no damaging hits, or a stance / defend | Non-offensive | today's perfect parry (no A) |
| `ult` | Ultimate | band: **C**, **A** or **B** (section 3) |
| stand-in shots / FX not bound to an action | Normal | **B** beat |

"Offensive" = the action has at least one damaging moment in `htMoments` and is not a stance (`a.stance`) or a typed
defend. A **normal** parry (late in the window) stays what it is today in every tier: -60 % damage, -60 % knockback,
a small blue spark, no A / B / C.

### 2. The ring (all tiers)

- `htTick` stops drawing `htGlint` and spawns a **ring** for each moment `htNext` reports within `ringLeadMs` (new,
  default 450 ms, replacing `tellMs` 250). The ring is a camera-facing circle around your fighter's chest, in the
  attacker's colour, that shrinks to the body outline and **touches exactly at contact**.
- On the ring, a **gold band** marks the perfect zone: the last `perfectMs` (130) of the approach. Because the window
  opens on the press and is perfect for its first 130 ms, any press while the ring is inside the gold band is a
  perfect parry. Pressing on the touch is always perfect, so the cue and the rule match.
- A thinner **blue band** marks the normal zone (130-330 ms before contact).
- The parry cooldown is drawn as the ring of the Parry key in the HUD draining (`hud.js setCk` already gets `left`).
- The enemy wind-up hold (`htWindup`) keeps working; it now waits for `ringLeadMs`.
- Travelling hits (shots, flying FX) get the same ring, timed by distance and speed as today.

### 3. Ultimate bands (earlier is better)

For an ultimate's hit, the ring carries three coloured bands before contact (default widths, all settings):

| Press, ms before contact | Result |
|---|---|
| more than 450 | too early: red crack, the hit lands in full |
| 450 - 300 (outer, white) | **C** clash |
| 300 - 130 (middle, red) | **A** ink flash |
| 130 - 0 (inner, gold) | **B** quick parry |
| after contact | not parried |

Because these presses come earlier than the normal 330 ms window, an ultimate's parry press is **held** until its
contact (the window stays open and remembers the band it was pressed in). Only ultimates do this.

### 4. B · Blade Rhythm (normals, and the last band of an ultimate)

- Each perfect parry = one **beat**: a high or low contact (alternating), a "ting" that rises in pitch, a spark size
  that grows, and a small camera push-in per beat.
- Each beat adds `stagPerfectPct` (25 %) to the attacker's stagger bar (as today). Four beats = **BREAK**, which plays
  the existing `stgBreak` plus new visuals: the guard shatters, letterbox bars, and your fighter blinks behind the
  attacker for a cross cut. The cross cut is a free `attack_normal` hit started by the game, not a new action.
- The beat counter resets when your fighter takes a hit or `beatResetMs` (1500) passes with no beat.
- **Two normals meeting (D7):** no lock and no flash. Each fighter sees a ring for the other's hit. Whoever parries
  in the gold band gets a B beat and its own hit goes through. If neither parries, both hits trade as normal hits.
  AI vs AI rolls its B rates.

### 5. A · Flash parry (offensive specials, middle band of an ultimate)

On a perfect parry:
1. **Ink world, ~0.4 s at x0.1 time:** `scene.overrideMaterial` = flat black, background = paper white, a red sun disc
   behind the two fighters, a huge glint on the crossing blades, "PERFECT" callout. V3 has no post-processing, so this
   is done with an override material plus a background plane, restored afterwards.
2. **Colour floods back** with a white flash. Your fighter dashes through the attacker (a `snapTo` past it) leaving a
   lingering slash line. The attacker is staggered (`staggerMs`), its stagger bar gains `stagPerfectPct`, and the
   counter window opens (`counterMs`, `counterDmgPct`).
3. **Too early:** red crack on the ring, the hit lands. **Normal:** blue spark, -60 % damage.

### 6. C · Clash burst (outer band of an ultimate, beam struggles, slash-FX locks, shot clashes)

- **Start:** both fighters dash in, blades lock with a shockwave, and a **split-screen eye cut** shows both fighters'
  eyes ("CLASH!") for ~0.35 s (two DOM overlays with a camera close-up on each head, then back).
- **Grade ring:** a circle shrinks onto the lock point with **good / great / perfect** bands drawn on screen. You press
  Parry once and get the grade of the band you hit (missing = "miss", the lowest grade). The AI's grade is rolled
  from the C rates (section 8). **No random flash:** the circle's timing is fixed and shown.
- **Result:** higher grade wins. The winner flash-steps through for a lingering cut, the loser's live FX shatter
  (`clashKillFx`), and the loser is staggered and pushed back (today's `clashWin`). A tie = **stalemate**: both are blown
  apart over a crater (today's `clashTie` + a crater from `planet.js`).
- **Beam struggle -> C (D8):** two held beams meeting start C instead of the mash. The C winner's beam overwhelms
  (today's `clashBeamWin`). The contact ball and the beam push stay as visuals during the grade ring.
- **Slash-FX lock -> C:** as today's FX lock, but resolved with the C grade ring.
- **Shot clash -> C:** see question Q4. Proposed: only when both shots are big (`clashShotMinDmg`, default 30), else
  they burst against each other instantly as today, so a gunfight does not stop every second.
- One clash at a time and `clashCdMs` between clashes, as today.

### 7. Multi-beat parry (D3, D4, D5)

- **Count per hit:** automatic from the hit's weight (`combat.js` `wv`: L 1, M 2, H 3, B 4) -> L / M = 1 beat,
  H = 2 beats, B (blowback) = 3 beats. Override per action in FX Studio 3D: `action_settings[a].parry_beats` = 0 (auto),
  1, 2 or 3.
- **Rings:** a hit with n beats shows n rings. The last one touches at the real contact, and the earlier ones touch
  `beatGapMs` before it, gaps shrinking (default 170 then 120 ms) so the beats speed up. The parry cooldown does not
  apply between beats of one hit.
- **Scoring:** each beat is a separate press graded as in section 2. Each missed beat lets 1/n of the hit's damage and
  knockback through (applied at contact). A miss does not cancel the remaining beats.
- **All beats cleared = guaranteed counter (D4):** the attacker is staggered and the counter window opens even if the
  tier would not give one, and your fighter dashes through as in A.
- **Tiers:** a heavy normal = n B beats. A heavy offensive special = n beats, and the last perfect beat triggers A. An
  ultimate: see question Q2.

### 8. AI (D6, P4)

New Settings group **"AI parries"** (`settings.js` + `menus.js`), with per-kit overrides through `kit.parry`:

| Setting | Default | Meaning |
|---|---|---|
| `aiNormalPerfectPct` / `aiNormalNormalPct` | 5 / 8 | rolls on a normal's hit (today's values) |
| `aiSpecialPerfectPct` / `aiSpecialNormalPct` | 5 / 8 | rolls on an offensive special's hit |
| `aiUltBandPct` (C / A / B) | 2 / 3 / 5 | rolls on an ultimate's hit, per band |
| `aiBeatPct` | 70 | chance of each later beat of a multi-beat hit, once the first one was parried |
| `aiClashGrade` (good / great / perfect) | 50 / 35 / 15 | the AI's grade in a C clash |
| `aiFxPct` | 10 | shots (today's) |

The AI gets the same visuals when it parries you (A's ink world, B's beats, C's eye cut) in its own colours.

### 9. What keeps working

`stance.js` (a held stance = an open perfect window, so it gets the tier visuals), `energy.js` (`enSkill` via
`stgPerfect`), the conditions `self_parry_window` / `counter_ready` / `target_defending`, `fxlive.js fxDefendTicks`,
the glbody parry clip, results stats (parries, clashes won), Ronin / Tough's own parry and block.

## Files

| File | Change |
|---|---|
| `v3/js/parry.js` | tiers, ultimate bands (held press), beats per hit, grades, AI rates per tier |
| `v3/js/hittime.js` | the ring replaces `htGlint`; `ringLeadMs`; beat timing from `htNext` |
| `v3/js/parryfx3d.js` (new) | ring, ink world, B beats + BREAK cross cut, C eye cut + grade ring, red crack |
| `v3/js/clash3d.js` | the random-flash melee lock goes; normals meeting -> B; slash-FX / beams / big shots -> C |
| `v3/js/stagger.js` | beat counter + reset; the BREAK visuals hook |
| `v3/js/input.js` | `clashPress` takes Parry only (J out) |
| `v3/js/combat.js` | multi-beat damage split at contact (`parryOnHit` returns the share let through) |
| `v3/js/realkits.js` | `parry_beats` override; "offensive" flag per action |
| `v3/js/settings.js`, `v3/js/menus.js` | "AI parries" and "Clashes" groups; `ringLeadMs`, band widths, beat gaps; Controls screen text |
| `v3/tools/fxstudio3d.html` | "Parry beats" row per action (Auto / 1 / 2 / 3) |
| `v3/index.html`, `v3/tools/*.html` that load parry.js | script tag for `parryfx3d.js` |
| `v3/README.md`, `v3/HANDOFF.md` | docs |

## Testing

Headless (Playwright + SwiftShader, as in earlier V3 work), Hands-on with a dummy set to fight back:
- a ring appears for every hit and touches on the contact tick (logged vs `htNote`);
- presses in the gold band give perfect in every tier; normals -> B, offensive specials -> A, non-offensive -> plain;
- ultimate bands: a press in each band gives C / A / B; too early lands the hit;
- 2-beat and 3-beat hits: all cleared -> counter; one missed -> 1/n damage through;
- four B beats -> BREAK + cross cut; a hit taken resets the counter;
- two normals meeting: no lock; parry -> B;
- beam meeting / slash-FX touch / big shots -> C; grades decide the winner; tie -> stalemate;
- AI parries with the new visuals; Watch AI vs AI for 2 minutes with no errors;
- stance.js counter, energy gain on perfect, results stats still work.
Not testable here: feel on a real GPU at 60 fps and a real gamepad. Daniel checks those on Windows.

## Questions for approval

- **Q1** Approve P1-P4 (ring cue, Parry as the only timing key, stagger bar as posture, mirrored AI visuals)?
- **Q2** Ultimates with 2-3 beats: should the band (C / A / B) be decided by the first press, with later beats as B?
  Or should ultimates always be one beat?
- **Q3** Timings in real ms: ring lead 450, ultimate bands 450 / 300 / 130, beat gaps 170 / 120, ink world 0.4 s.
  Start from these?
- **Q4** Shot clashes -> C for big shots only (both >= 30 damage), else today's instant burst?
