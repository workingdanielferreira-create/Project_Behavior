# V3 character select (Teams screen) redesign

Date: 2026-12-04 · Requested by Daniel · Scope: V3 only (`v3/`), 2D untouched.

## Intent

The V3 Teams screen (`v3/js/menus.js` `teams()`) is "very stiff and narrow": two columns of 3 slots and you
step each slot through the roster one by one with ◀ ▶. Daniel wants a select screen built around the player:
see every fighter at once, see what a fighter actually does before picking it, and build a team in few
inputs, mouse or pad.

## Goals (Daniel's words / picks)

1. **Portrait grid** of every fighter, with your 3 slots and the enemy's 3 beside it.
2. **Showcase the selected / hovered fighter and ALL its moves**, each move with a **unique icon**; hovering
   (or pad-focusing) an icon shows its **description, cooldown and damage**.
3. **The actual character standing on the side in its idle animation** = live 3D `.glb` body.
4. Fewer clicks; full pad / keyboard navigation; fighter info at a glance; saved team presets.
5. Move descriptions + icons: **generated automatically now, editable later** in FX Studio 3D (a Description
   box + icon picker per action). Icons = **drawn SVG glyphs** (flat, ink outlined, theme colour; 2.5D cel look).
6. 3D preview = **approach A**: its own small Three.js viewport on the screen.

## Non-goals

- No 2D work (laser/, rigforge.html, 2D start menu) - frozen.
- No change to how fights run, kits are derived, or what the AI picks. Read-only use of `KITS` / `PB3_KITS`.
- No new character art (portraits are rendered from the existing `.glb` bodies).
- Team size stays 3 per side (Lead, Tag 1, Tag 2).

## Anti-goals (would be a failure even if it works)

- A preview that breaks or slows the fight (shared renderer state, leaked GL contexts, mixers ticking in fights).
- A screen that only works with the mouse (the menus already support pad + keys; this must too).
- Tooltips that state a cooldown of "0 ms" for moves that are actually gated by conditions - misleading.
- Cramped again: the screen must use the full width at 1920x1080 and still work at 1280x720.

## Approaches (picked: A)

- **A. Own small viewport (picked).** A `<canvas>` inside the Teams screen with its own `THREE.WebGLRenderer`,
  scene, cel light rig and turntable; clones the fighter's `.glb` (`glbBodyOf` + `glbClone`) and plays `idle`
  in its own `AnimationMixer`. Isolated from the fight; one extra GL context only while the screen is open
  (disposed on leave).
- B. Stand the fighter in the real arena behind the menu - entangled with `newGame()` / camera directors; rejected.
- C. Scissored viewport of the main renderer under a DOM hole - fragile alignment on resize / fullscreen; rejected.

## Layout (1920x1080; scales with `em` / grid)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ TEAMS                                       [Preset ▾] [Save] [Random] [Swap] [Mirror]   │
├───────────────┬───────────────────────────────────────────────┬──────────────────────────┤
│ YOU           │  ┌────┐┌────┐┌────┐┌────┐┌────┐┌────┐┌────┐    │                          │
│ ▣ Lead  Puck  │  │ PK ││ HB ││ SK ││ TG ││ RC ││ PW ││ SY │    │    (live 3D fighter,     │
│ ▢ Tag1  Sueko │  └────┘└────┘└────┘└────┘└────┘└────┘└────┘    │     idle clip, slow      │
│ ▢ Tag2  —     │  ┌────┐┌────┐ ...  (portrait cards, theme      │     turntable, drag to   │
│               │  │    ││    │       colour, P1/P2 badges)      │     rotate)              │
│ ENEMY         │                                               │                          │
│ ▢ Lead  Ronin │  ── HOODED BLADES ─ Melee · 2500 HP · spd ███ │                          │
│ ▢ Tag1  Tough │  [◆][◆][◆][◆][◆] [✦][✦][☄] [⛨] [⇄]            │                          │
│ ▢ Tag2  Sync  │   normals 1-5   sp  sp2 ult  def  switch      │                          │
│               │   ┌ tooltip ───────────────────────────┐       │                          │
│               │   │ Sword Graveyard · ULTIMATE          │       │                          │
│               │   │ 16 blades rain and plant ...        │       │                          │
│               │   │ Damage 640 · Cooldown 15 s          │       │                          │
│               │   │ Triggers: HP below 50 / 30 / 10 %   │       │                          │
│               │   └────────────────────────────────────┘       │                          │
├───────────────┴───────────────────────────────────────────────┴──────────────────────────┤
│ Back                                                                        FIGHT ▶      │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```
Under ~1100 px wide the 3D panel moves above the grid and slot columns stack (single column).

## Behaviour

**Slots.** One slot is always *active* (highlighted). Clicking / confirming a grid card puts that fighter in
the active slot and advances the active slot to the next one (You Lead → Tag1 → Tag2 → Enemy Lead → ...),
so a whole match is 6 clicks from empty. Clicking a slot makes it active. A filled slot shows a small ✕
(clear) on hover. Drag a card onto a slot = put it there; drag slot to slot = swap. Right-click a card =
fill the *enemy* side's next slot (power-user shortcut). Same fighter may appear on both teams (alt colours
already exist, `altColours`). Fight is disabled while any slot is empty; empty slots on entry never happen
because settings always holds 6 valid keys, but Clear makes them possible.

**Showcase.** The showcase (move strip + 3D model) follows the *hovered / focused* card; when nothing is
hovered it shows the fighter in the active slot. Moving between cards swaps the 3D model with a quick fade.

**Move strip.** Built from the kit in this order, each only if it exists and is not `none`: normals (chain
order) → `special` → `special2` → EX specials → `ult` → hold actions → air / dash variants → `defend` →
transformations (`tforms`) → `chainAtk` / `switchIn`. Grouped with small headers (Combo, Specials,
Ultimate, Holds, Air & dash, Defence, Forms, Tag). Hover / focus = tooltip:
- **Name** (`prettyName`) + group label.
- **Description**: `action_settings[a].description` if set, else auto text (below).
- **Damage**: sum of `battle.damage` of the enabled effects whose `action` is this move (real kits; from
  `k.src.fxkit.effects`); stand-in kits: sum of `hits[i][1]`. Shown as "—" when 0.
- **Cooldown**: `mcd` (ms → "2.5 s"); when 0 and the move has conditions, show **"Triggers: …"** (readable
  condition list) instead of "0"; when 0 and no conditions: "No cooldown".
- Small tags: Armor (`armor`), Travels (leap kind), Unblockable etc. where the data says so.

**Auto description** (`v3/js/movedesc.js`, pure functions): one or two sentences from the action's data:
its main FX technique / effect kind (e.g. crescent → "Throws a crescent wave", beam → "Fires a beam"), hit
count, travel movement ("leaps in", "blinks to the target"), armor, defend type, and trigger conditions.
A table maps technique / effect type → phrase + icon glyph; unknown types fall back to the slot ("A heavy
special attack.").

**Icons** (`v3/js/moveicons.js`): ~24 inline SVG glyphs (slash, crescent, beam, orb / ki, fist, kick, slam,
blades, blink, leap, shield, reflect, nova, meteor, chain, gun, rail, barrage, star, form-up, tag-swap, hold,
air, dash). Pick order: `action_settings[a].icon` (Studio override) → technique / effect type map → slot
default. Drawn as flat fill in the fighter's `fx` colour, white core, 2 px ink outline, inside a rounded
square; ultimate gets a gold rim. Two moves that would get the same glyph get a small numeral badge so every
icon on a fighter is distinguishable.

**Portrait cards.** Each grid card shows a still of the fighter's `.glb` in its idle pose, rendered once by
the same preview renderer into a data URL and cached per key for the session (lazy: rendered on first show,
a coloured initials placeholder until then). Fighters with no `.glb` keep the coloured initials card. Card
also shows name, role line (`ROLES`), and P1 / P2 badges when picked.

**3D panel.** Own renderer sized to its panel (`ResizeObserver`), pixel ratio capped at 1.5, transparent
background over a soft radial gradient in the fighter's colour, cel-ish lighting (hemisphere + key). Model
scaled like `glbBuild` (`1.8 / body.h`), plays `idle` (fallback: first looping clip) via its own
`THREE.AnimationMixer`; slow auto-turn, mouse drag / right stick rotates. Its render loop runs only while the
Teams screen is shown; leaving the screen stops the loop, disposes clones' materials refs (not shared
geometry) and the renderer (`forceContextLoss`).

**Presets.** `settings.teamPresets = [{name, teams}]` (localStorage, via `saveSettings`). Preset dropdown
loads one; Save asks for a name (inline text field, default "Team N"); a ✕ beside each deletes. Random, Swap
(existing), Mirror (enemy = copy of yours), Clear (all six slots empty).

**Pad / keyboard.** 2D focus grid: arrows / D-pad / left stick move within the card grid (row-wise, wraps);
Left from the first column jumps to the slot list, Right from the last column to the move strip; Up/Down in
the move strip moves between groups. A / Enter = pick into the active slot; X / Delete = clear focused slot;
Y = cycle active side (You / Enemy); LB / RB = previous / next active slot; right stick = rotate model;
Start = Fight; B / Esc = back. Focused move icon shows its tooltip (no hover needed). Existing `menus.js`
nav (`data-nav`) is extended with a grid-aware mode for this screen only.

**FX Studio 3D.** In the per-action panel (next to Cooldown, `#aCool` area of `v3/tools/fxstudio3d.html`):
- "Description" textarea → `action_settings[a].description` (string; empty = auto). Shows the auto text
  as its placeholder.
- "Icon" picker (grid of the same glyphs + "Auto") → `action_settings[a].icon`.
Both reach the game through the existing kit build (`build_kits.py` copies the whole fxkit; verify the fields
pass through unchanged).

## Files

- `v3/js/menus.js` - new `teams()` markup + event handling (pick / drag / presets / grid nav); title footer unchanged.
- `v3/js/teamview.js` (new) - preview renderer, turntable, portrait snapshot cache.
- `v3/js/moveicons.js` (new) - SVG glyph set + pick logic.
- `v3/js/movedesc.js` (new) - move list builder, damage / cooldown / trigger text, auto description.
- `v3/index.html` - load the three new scripts after `glbody.js` / `realkits.js`, before `menus.js`.
- `v3/css/game.css` - new `.sel*` styles; old `.teams2/.slot` styles removed if unused (results screen still
  uses `.who` - keep that).
- `v3/settings.js` - `teamPresets` default `[]`.
- `v3/tools/fxstudio3d.html` - Description + Icon fields.
- `v3/README.md` "Screens" + `v3/HANDOFF.md` entry.

## Left to the builder

Exact glyph shapes, the technique→phrase table wording, animation timings (fades ~150 ms), colours beyond the
existing CSS variables, and how condition objects are phrased (reuse `conds3d.js` names where readable).

## Verification

`node --check` on every changed JS; a Playwright run of `v3/index.html` (no GPU: SwiftShader is fine) opening
Teams, picking 6 fighters by mouse and by keyboard, hovering a move icon, saving / loading a preset, then
Fight → match starts with the chosen teams; screenshots at 1920x1080 and 1280x720; no console errors; the GL
context count returns to 1 after leaving the screen.
