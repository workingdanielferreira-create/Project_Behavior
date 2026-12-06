# Archived: V3 camera modes (until 2026-12-06)

Daniel 2026-12-06: archive all the camera modes and run only the single-player camera (`v3/js/camera.js`, research in
`v3/CAMERA_RESEARCH.md`). Nothing here is loaded by the game; it is kept for reference and to bring pieces back.

- `camera.js` — Over the shoulder / Dynamic / Wide modes, the steady-camera guard (keep your fighter in frame, turn
  limit, safe zone), the knockback tracking shot (+ golden-ratio framing), the sky shot, action camera shots.
- `cinecam.js` — the Cinematic director (two-shot, low hero, crane, orbit, telephoto, wide; 180-degree rule; spring
  dolly rig; composed framing; event shots on ultimate / heavy hit / launch / K.O.; destruction shots) + the sight lines
  (still live, as `v3/js/sightlines.js`).
- `settings.js.txt` — the settings file as it was (the `cam`, `camKeepOn`, `cine*`, `track*`, `sky*`, `lockTrack` keys).
- `menus_camera_section.js.txt` — the Settings screen's old camera groups.

Wiring that was removed with them: `main.js setCam` + `camMode`, C cycling the modes (`input.js`), `combo.js
lockCamMode` / `lockBlocksTrack`, `pad.js padCamApply` (right-stick orbit offset that eased back after 2 s),
`planet.js planetAnchor` following the tracking shot. `actcam_mode_shots.js.txt` = `actcam.js`'s `gameShot`,
`cinePose` and `evPose` (archived the same day, once FX Studio 3D's Game camera preview moved to the single-player camera).
