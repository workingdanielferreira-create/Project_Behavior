'use strict';
/* Action camera shots (Daniel 2026-11-28: "set how the camera will behave when the action is used so that it plays out to
   the best shot of each effect"). Shared by the game (camera.js) and FX Studio 3D (its Game camera preview).

   DATA: characters/<name>/<name>.fxkit.json action_settings[action].cam3d (ACTCAM.DEFAULTS). Edited in FX Studio 3D,
   section "Camera shot". His picks: a framing preset + a few sliders (no keys); plays for your fighter only (the
   single-player camera, 2026-12-06; it used to play for the opponent too, in every camera mode); a per-shot priority against the game's own shots; extras slow-mo, shake +
   crash zoom, letterbox bars.

   POSE (ACTCAM.pose): everything is measured from the LINE fighter -> target (flat, m). The camera sits round a pivot
   (fighter / target / midpoint) at Angle (0 = on the fighter's side of the pivot, i.e. behind the fighter when it is the
   pivot; 90 = to the line's right; 180 = the far side), Distance away, Height above the pivot's feet, slid Side metres
   to its own right; it looks at a look point (fighter / target / midpoint) Look height up. Over the shot it orbits
   (deg/s), pushes in (% of the distance, negative pulls out), rises (m) and zooms to an end fov. Flip mirrors the
   angle + side (always / random each use). Lock line = the line is taken once at the start (else it follows both).

   Also here: ACTCAM.soloFrame / pitchK / SOLO = the single-player camera's framing (camera.js uses it; FX Studio 3D's
   Game camera preview runs the same code). The old modes' shots are archived (archive/camera_modes_2026-12-06). */
(function () {
const V = THREE.Vector3;
const DEFAULTS = {enabled: false, shot: 'shoulder',
  pivot: 'fighter', angle_deg: 0, dist_m: 3.6, height_m: 1.6, side_m: 1.25, look: 'mid', look_h_m: 1.0, fov: 50, dutch_deg: 0,
  orbit_dps: 0, push_pct: 0, rise_m: 0, fov_end: 0, flip: 'none', lock_line: false,
  length_ms: 0, hold_ms: 250, in_ms: 220, out_ms: 450, priority: 'normal',
  slow_pct: 100, slow_at_ms: 0, slow_ms: 400, shake: 0, shake_at_ms: 0, crash_pct: 0, crash_at_ms: 0, letterbox: false};
// framing presets: picking one fills the framing sliders (the sliders are what is stored and played)
const PRESETS = {
  shoulder: ['Over the shoulder', {pivot: 'fighter', angle_deg: 0, dist_m: 3.6, height_m: 1.6, side_m: 1.25, look: 'mid', look_h_m: 1.0, fov: 50}],
  reverse: ['Over the target\'s shoulder', {pivot: 'target', angle_deg: 180, dist_m: 3.6, height_m: 1.6, side_m: -1.25, look: 'mid', look_h_m: 1.0, fov: 50}],
  side: ['Side on', {pivot: 'mid', angle_deg: 90, dist_m: 6.5, height_m: 1.4, side_m: 0, look: 'mid', look_h_m: 1.0, fov: 50}],
  three_q: ['3/4 front of the fighter', {pivot: 'fighter', angle_deg: 140, dist_m: 3.8, height_m: 1.5, side_m: 0, look: 'fighter', look_h_m: 1.2, fov: 46}],
  face: ['Close-up, face on', {pivot: 'fighter', angle_deg: 170, dist_m: 2.2, height_m: 1.6, side_m: 0.3, look: 'fighter', look_h_m: 1.55, fov: 38}],
  low: ['Low hero angle', {pivot: 'fighter', angle_deg: 145, dist_m: 3.0, height_m: 0.35, side_m: 0, look: 'fighter', look_h_m: 1.4, fov: 60}],
  crane: ['High crane', {pivot: 'mid', angle_deg: 60, dist_m: 5.5, height_m: 7, side_m: 0, look: 'mid', look_h_m: 0.5, fov: 52}],
  top: ['Straight down', {pivot: 'mid', angle_deg: 0, dist_m: 0.6, height_m: 12, side_m: 0, look: 'mid', look_h_m: 0, fov: 50}],
  impact: ['On the target (impact)', {pivot: 'target', angle_deg: 120, dist_m: 3.6, height_m: 1.2, side_m: 0, look: 'target', look_h_m: 1.0, fov: 46}],
  tele: ['Long lens', {pivot: 'mid', angle_deg: 90, dist_m: 18, height_m: 2.2, side_m: 0, look: 'mid', look_h_m: 1.0, fov: 20}],
  wide: ['Wide', {pivot: 'mid', angle_deg: 70, dist_m: 13, height_m: 8, side_m: 0, look: 'mid', look_h_m: 0.5, fov: 54}]};
const PRIO = {low: 1, normal: 2, high: 3, always: 4};
const num = (v, d) => { const n = +v; return v !== '' && v != null && isFinite(n) ? n : d; };
// stored block -> a full config (missing = default); null when off
function cfg(c) { if (!c || !c.enabled) return null; const o = {};
  for (const k in DEFAULTS) { const d = DEFAULTS[k]; o[k] = typeof d === 'number' ? num(c[k], d) : typeof d === 'boolean' ? (k in c ? !!c[k] : d) : (c[k] != null && c[k] !== '' ? String(c[k]) : d); }
  o.fov = Math.max(5, Math.min(120, o.fov)); o.dist_m = Math.max(0, o.dist_m); o.slow_pct = Math.max(5, Math.min(100, o.slow_pct));
  if (!PRIO[o.priority]) o.priority = 'normal'; return o; }
// the editor's view of a block (every key filled, enabled kept)
function view(c) { return Object.assign({}, DEFAULTS, c || {}); }
const ease = u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const _d = new V(), _r = new V(), _o = new V();
/* F, T = fighter / target feet (flat, m); face = the fighter's facing (unit, flat) for when they stand on one spot;
   ms = time into the shot, len = shot length (ms), flip = 1 / -1, line = a locked line (unit) or null.
   out = {p, l, fov, roll} (Vector3s reused). */
function pose(c, F, T, face, ms, len, flip, line, out) {
  out.p = out.p || new V(); out.l = out.l || new V();
  if (line) _d.copy(line); else { _d.set(T.x - F.x, 0, T.z - F.z); if (_d.lengthSq() < 1e-4) _d.set(face.x, 0, face.z); if (_d.lengthSq() < 1e-6) _d.set(0, 0, -1); _d.normalize(); }
  const right = _r.set(-_d.z, 0, _d.x), u = len > 0 ? ease(Math.max(0, Math.min(1, ms / len))) : 0, fl = flip || 1;
  const at = w => w === 'target' ? T : w === 'fighter' ? F : null;
  const Pv = at(c.pivot) || new V().lerpVectors(F, T, .5), Lp = at(c.look) || new V().lerpVectors(F, T, .5);
  const a = (c.angle_deg + c.orbit_dps * ms / 1000) * Math.PI / 180 * fl;
  _o.set(-_d.x * Math.cos(a) + right.x * Math.sin(a), 0, -_d.z * Math.cos(a) + right.z * Math.sin(a));   // pivot -> camera (flat)
  const dist = Math.max(.3, c.dist_m * (1 - c.push_pct / 100 * u));
  out.p.copy(Pv).addScaledVector(_o, dist);
  out.p.x += _o.z * c.side_m * fl; out.p.z += -_o.x * c.side_m * fl;   // the camera's own right (it looks along -_o)
  out.p.y = Pv.y + c.height_m + c.rise_m * u; if (out.p.y < .35) out.p.y = .35;
  out.l.copy(Lp); out.l.y += c.look_h_m;
  out.fov = c.fov_end > 0 ? c.fov + (c.fov_end - c.fov) * u : c.fov;
  out.roll = c.dutch_deg * fl * Math.PI / 180;
  return out; }
// the line to lock at a shot's start
function lineOf(F, T, face) { const d = new V(T.x - F.x, 0, T.z - F.z); if (d.lengthSq() < 1e-4) d.set(face.x, 0, face.z); if (d.lengthSq() < 1e-6) d.set(0, 0, -1); return d.normalize(); }
// shot length (ms): the action's own length (or Length) + Hold
function lenOf(c, actMs) { return (c.length_ms > 0 ? c.length_ms : actMs) + Math.max(0, c.hold_ms); }
// one-off moments the clock crossed between ms0 (exclusive) and ms1 (inclusive): ['slow' | 'shake' | 'crash']
// (the first call of a shot passes ms0 = -1 so a moment at 0 ms fires)
function moments(c, ms0, ms1) { const o = [], hit = t => ms0 < t && t <= ms1;
  if (c.slow_pct < 100 && c.slow_ms > 0 && hit(c.slow_at_ms)) o.push('slow');
  if (c.shake > 0 && hit(c.shake_at_ms)) o.push('shake');
  if (c.crash_pct > 0 && hit(c.crash_at_ms)) o.push('crash');
  return o; }

/* ---- the single-player camera's framing (camera.js; Daniel 2026-12-06), shared so FX Studio 3D previews the same shot ----
   The old modes' shots (gameShot / cinePose / evPose) are archived in archive/camera_modes_2026-12-06/actcam_mode_shots.js.txt */
const DEG = Math.PI / 180, SOLO = {pmin: -25 * DEG, pmax: 60 * DEG, p0: 12 * DEG};   // pitch limits + rest pitch (rad, + = looking down)
// pitch -> [distance factor, extra fov] (distance + fov follow the pitch together)
function pitchK(p) { if (p < SOLO.p0) { const u = (SOLO.p0 - p) / (SOLO.p0 - SOLO.pmin); return [1 - .45 * u, 10 * u]; } const u = (p - SOLO.p0) / (SOLO.pmax - SOLO.p0); return [1 + .35 * u, 0]; }
// o = {look (Vector3, your fighter's damped focus point; leaned in place), h (heading: forward = (cos h, sin h) on scene x / z),
//   p (pitch), W (battle weight 0..1), sep (m to the opponent), foe (Vector3 at 1.1 m or null), ko ({at, u} or null),
//   floorY (your feet), set ({camDist, camBattlePct, camShoulderM, camFov})}. Returns {p, l, fov} (camera spot, look point, fov)
function soloFrame(o) { const {look, h, p, W, sep, foe, ko, set} = o, fwd = {x: Math.cos(h), z: Math.sin(h)}, right = {x: -fwd.z, z: fwd.x};
  const [dk, fovUp] = pitchK(p), base = Math.max(1.5, set.camDist) * dk;
  const dist = base * (1 + Math.max(0, +set.camBattlePct || 0) / 100 * W) + W * Math.min(sep, 25) * .18;   // W = 0 in the game since 2026-12-27 (fixed camera)
  if (foe && W > 0) { const lim = .45 * dist; let ox = foe.x - look.x, oy = (foe.y - look.y) * .6, oz = foe.z - look.z; const l = Math.hypot(ox, oy, oz), b = .3 * W;
    if (l * b > lim) { const k = lim / (l * b); ox *= k; oy *= k; oz *= k; } look.x += ox * b; look.y += oy * b; look.z += oz * b; }
  if (ko) look.lerp(ko.at, ko.u);
  const sh = Math.max(0, set.camShoulderM) * (1 - .35 * W);
  const t = new V(look.x - fwd.x * Math.cos(p) * dist + right.x * sh, look.y + Math.sin(p) * dist, look.z - fwd.z * Math.cos(p) * dist + right.z * sh);
  look.x += right.x * sh * .6; look.z += right.z * sh * .6;
  if (t.y < o.floorY + .4) t.y = o.floorY + .4;
  return {p: t, l: look, fov: Math.max(40, Math.min(100, set.camFov || 56)) + fovUp + W * 2}; }

window.ACTCAM = {DEFAULTS, PRESETS, PRIO, cfg, view, pose, lineOf, lenOf, moments, ease, SOLO, pitchK, soloFrame};
})();
