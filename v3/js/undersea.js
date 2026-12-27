'use strict';
/* Under water (Mr D 2026-12-27, The Drowned): when the CAMERA is below a water surface the picture is a sea, not a sky. The
   haze turns blue and closes in, darker the deeper you are, and the sky and clouds are gone. In lava it is a glowing murk.
   Drawing only: nothing in the world changes. draw(world, scene, cam, render) sets it, renders, and puts everything back. */
const UnderSea = (() => {
const SHALLOW = new THREE.Color(0x3aa0c4), MID = new THREE.Color(0x12557c), DEEP = new THREE.Color(0x040d1c), LAVA = new THREE.Color(0xa02c08), v = new THREE.Vector3(), u = new THREE.Vector3(), col = new THREE.Color();
/* how deep the camera is: {d (m under the surface), lava} or null when it is in the air */
function at(w, cam) { if (!w || !w.waterOn) return null; v.copy(cam.position); w.root.worldToLocal(v); const l = v.length(), h = l - w.R; if (h > (w.waters.reduce((m, b) => Math.max(m, b.full), -1e9))) return null; u.copy(v).multiplyScalar(1 / l);
  // in a tunnel the water stands on the tunnel's floor (hU of a POSITION under a roof reads that floor)
  const g = w.hU(v), b = w.waterU(u, Math.min(g, h)); return b && b.level > h + .05 ? {d: b.level - h, lava: !!b.b.lava} : null; }
let eased = 0;
function draw(w, scene, cam, render, light) { const s = at(w, cam); if (!s || !scene.fog) { eased = 0; return render(); }
  const k = light == null ? 1 : light, F = scene.fog, keep = [F.near, F.far, F.color.getHex(), scene.background, w.sky.visible, w.clouds ? w.clouds.visible : null];
  eased = eased ? eased + (s.d - eased) * .15 : s.d; const d = eased;
  if (s.lava) { col.copy(LAVA); F.near = .2; F.far = 7; } else { if (d < 12) col.copy(SHALLOW).lerp(MID, d / 12); else col.copy(MID).lerp(DEEP, Math.min(1, (d - 12) / 26)); col.multiplyScalar(.35 + .65 * k); F.near = Math.max(1.5, 9 - d * .2); F.far = Math.max(30, 74 - d * 1.05); }
  F.color.copy(col); scene.background = col; w.sky.visible = false; if (w.clouds) w.clouds.visible = false;
  try { return render(); } finally { F.near = keep[0]; F.far = keep[1]; F.color.setHex(keep[2]); scene.background = keep[3]; w.sky.visible = keep[4]; if (w.clouds) w.clouds.visible = keep[5]; } }
return {at, draw};
})();
if (typeof window !== 'undefined') window.UnderSea = UnderSea;
