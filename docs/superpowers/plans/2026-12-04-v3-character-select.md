# V3 Character Select Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the V3 Teams screen with a portrait-grid character select: live 3D idle fighter, a move strip with an icon + tooltip (description / damage / cooldown or triggers) per move, fast slot filling, pad / keyboard grid navigation and saved presets.

**Architecture:** Three new plain-script modules loaded before `menus.js`: `movedesc.js` (pure: kit → move list with text), `moveicons.js` (pure: move → SVG string), `teamview.js` (own Three.js renderer for the idle preview + portrait snapshots). `menus.js` `teams()` renders the screen; a teams-only setup wires pick / drag / presets / grid navigation and re-attaches the persistent preview canvas after each `render()`.

**Tech Stack:** Vanilla JS (global scripts), Three.js (`v3/lib/three.min.js`, `GLTFLoader`), CSS; Node for pure-module tests; Playwright (Chromium, SwiftShader) for the screen.

**Spec:** `docs/superpowers/specs/2026-12-04-v3-character-select-design.md`

## Global Constraints

- V3 only: nothing under `laser/`, root Python, 2D tools. Read-only use of `KITS`, `NAMES`, `ROLES`, `PB3_KITS`.
- Team size 3 per side (`settings.teams` = `[[k,k,k],[k,k,k]]`); an empty slot is `null` and blocks Fight.
- Studio overrides: `action_settings[a].description` (string, empty = auto), `action_settings[a].icon` (glyph id, empty / `auto` = auto).
- Preview GL context exists only while the Teams screen is shown; disposed with `forceContextLoss()` on leave.
- Pixel ratio of the preview capped at 1.5.
- Layout must work at 1920x1080 and 1280x720; under 1100 px wide the 3D panel moves above the grid.

## Review Focus

1. Kits without a `.glb` body (`useGlb(k)` false) - preview shows the initials card, no exception.
2. A move with `mcd` 0 and conditions - tooltip shows "Triggers: …", never "0 s".
3. Saved settings holding a key no longer in `KITS` (character removed) - slot becomes empty, not a crash; preset load skips unknown keys the same way.
4. Re-rendering the menu (`render()` on any setting change) must not create a second WebGL context or leak the old one.
5. Pad: Enter on a card must pick (pad.js clicks focused BUTTONs) - cards are `<button>`s without `data-cyc`.

---

### Task 1: Move list + text (`v3/js/movedesc.js`)

**Files:** Create `v3/js/movedesc.js`; Test `v3/tools/test_movedesc.js` (node, loads conds3d.js + kits.gen.js + realkits glue via a tiny vm sandbox).

**Interfaces — Produces:**
- `MoveDesc.list(key) -> [{id, group, name, a2d, dmg, cdMs, trig: string|null, desc, tags: string[], iconKey, ult: bool}]` in the spec's order; groups `Combo, Specials, Ultimate, Holds, Air & dash, Defence, Forms, Tag`.
- `MoveDesc.cdText(m) -> string` ("2.5 s" | "Triggers: …" | "No cooldown").
- `MoveDesc.condText(c) -> string` from `COND3D.TYPES[c.type].l` + its first field (px fields → metres via `COND3D.PX_M`, 1 decimal; pct → "%"); `not` → "not ".

- [ ] Test: `list('tough')` contains Ultimate group with `dmg` = sum of tough effects' `battle.damage` for `action==='ultimate'`; a 0-cooldown conditioned move's `cdText` starts with "Triggers:"; a move with `action_settings[a].description` returns it verbatim; ids unique.
- [ ] Implement; run `node v3/tools/test_movedesc.js` → `ok`.
- [ ] Commit.

### Task 2: Icons (`v3/js/moveicons.js`)

**Interfaces — Produces:** `MoveIcons.GLYPHS` (id → SVG path markup, viewBox 0 0 48 48), `MoveIcons.pick(move, kitSrc) -> glyphId`, `MoveIcons.svg(glyphId, colHex, opts{ult, badge}) -> string`.
Pick: Studio `icon` → first damaging effect's `params.style` / `prim` via table → group default. Duplicate glyphs within one fighter get `badge` 2, 3 … (done in `MoveDesc.list`, stored as `badge`).

- [ ] Test in `test_movedesc.js`: every move of every built kit gets a glyph id present in `GLYPHS`; `svg()` returns a string containing `<svg`.
- [ ] Implement ~24 glyphs; commit.

### Task 3: Preview renderer (`v3/js/teamview.js`)

**Interfaces — Produces:** `TeamView.attach(hostEl)`, `TeamView.show(key)`, `TeamView.rotate(dYaw)`, `TeamView.portrait(key, cb(dataUrl|null))`, `TeamView.stop()` (dispose all).
Uses `glbBuild(k, group)` (glbody.js) and `glbClip(body,'idle')`; own `WebGLRenderer({alpha:true, antialias:true, preserveDrawingBuffer:false})`; portraits = render into a 256x320 offscreen target and `toDataURL` via the same canvas (one at a time, queued).

- [ ] Implement; verified in Task 4's browser run.

### Task 4: Teams screen (`menus.js`, `game.css`, `index.html`, `settings.js`)

- [ ] `teams()` markup per spec layout (`.sel` root: `.selslots`, `.selmid` (grid `.selgrid` of `<button class="card">`, `.selinfo`, `.selmoves`), `.selview`, top bar presets, bottom bar Back / Fight).
- [ ] Behaviour: active slot advance, click / drag / right-click enemy fill, ✕ clear, presets (save name inline, load, delete), Random / Swap / Mirror / Clear; hover / focus showcase; tooltip on hover + focus.
- [ ] Grid nav on this screen: arrows move in 2D across cards (columns from computed grid), Left edge → slots, Right edge → moves; `Delete` clears focused slot; `KeyY`-equivalent not needed (pad Y unmapped) - `[`/`]` + pad LB/RB (add to PAD_MENU: 4 → `BracketLeft`, 5 → `BracketRight`, 2 → `Delete`, 3 → `KeyY`) cycle active slot / side.
- [ ] `begin` guard: Fight disabled while a slot is `null`; `settings.js` sanitises unknown keys → null for the teams screen but `newGame()` only ever sees full teams (fill nulls from defaults before a fight starts? No: Fight is blocked; title shows "—").
- [ ] `node --check` all; Playwright script `v3/tools/test_teams_ui.js` (scratch, not committed): open Teams, mouse-pick 6, keyboard-pick, hover a move, save/load preset, Fight starts; screenshots 1920x1080 + 1280x720; console errors = 0.
- [ ] README "Screens" + HANDOFF entry; commit, push.

### Task 5: FX Studio 3D fields

- [ ] In the action panel by `#aCool`: `#aDesc` textarea (placeholder = `MoveDesc` auto text if available, else "Auto") and `#aIcon` select (Auto + glyph ids) writing `action_settings[a].description` / `.icon` with `pushUndo()` + `changed(false)`; load in the same refresh as `aCool`.
- [ ] Check `build_kits.py` copies `action_settings` whole (it does: FX_KEYS) - no change.
- [ ] `node --check` the extracted script; commit, push.
