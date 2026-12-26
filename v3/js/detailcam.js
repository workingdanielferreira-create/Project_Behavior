'use strict';
/* World Studio 3D: Detail view + see-through scenery (Daniel 2026-12-26: "make it easier for me to view smaller refined
   areas, so that I can put some actual detail into my work").
   Detail view works like a map editor's camera, not like a trackball: it hangs over ONE spot of the ground (the focus)
   and up is always away from the ground there, so the horizon never rolls and the planet never spins under the work.
     left drag  = slide the ground (the grabbed spot stays under the pointer); while Paint is on left paints, so slide with
                  the middle button, or hold Space and left drag
     right drag = turn + tilt round the focus           wheel / pinch = zoom toward the pointer, .6 m .. the whole planet
     W A S D / arrows = glide (faster the farther out; Shift x3)     Q / E = turn     R / T = tilt     + / - = zoom
     F = fly to the spot under the pointer (from any view); double-click does it too in Orbit and Detail view
   Orbit view hands over to it when the wheel zooms in close. The state lives in the planet's own space (u = focus, f = the way
   up the screen along the ground), so a rebuild or a test cleave turning the planet never moves it off its spot.
   Underground (Mr D 2026-12-26: "also navigate caves and underground pathways"; button, or C): painted tunnels / caverns
   (cave3d.js) and the regions' caves. Going in through a mouth does it by itself; the button dives into the tunnel under the
   focus, or flies to the nearest one, and comes back up. Close in, the camera is IN the tunnel: it follows the floor, slides
   along the walls and never leaves through rock or roof. Zoomed out, the roof is cut away and you look in from above.
   See-through (button, on by default; Detail + POV): scenery between the camera and the work fades out (world3d.js setFade,
   the game's own sight-line fade), what stands right in front of the lens is cut by the near plane, clouds / dust / haze are
   off, and the POV walker passes through scenery. Drawing only: nothing here is saved into the world.
   Loaded after the page's own script (uses its S, cam, ctl, cvs, world, POV, status) and before assetpaint.js. */
window.DetailCam = (() => {
  const V = THREE.Vector3, G = {u: null, f: null, dist: 14, pitch: .85}, C = {u: null, f: null, dist: 14, tilt: .85, h: 0, eye: 0, arm: 14};   // G = where it is going, C = what is drawn
  const MIN = .6, LO = .06, HI = Math.PI / 2, keys = new Set(), pts = new Map(); let mode = null, grab = null, fly = 0, pinch = null, lift = 0, wheelAt = null, space = false, ptr = null;
  const on = () => S.view === 'detail', clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (r, dt) => 1 - Math.exp(-r * dt);
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, stored = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let see = stored('pbWorld3dSee') !== '0', speed = clamp(+stored('pbWorld3dCamSpeed') || 1, .25, 4);

  /* ---------------------------------------------------------------- caves */
  let under = false, lev = 0, inn = false, wasWorld = null, bare = null;   // under = the focus is on a cave's floor; lev = the height of the focus; inn = the camera is in the tunnel too (else the roof is cut away)
  // the cave at planet spot u: {floor, vault (underside of the roof), top (the ground over it), roofed, reg (a region's cave)} or null
  function caveAt(u) { if (!world) return null; const I = world.caveU ? world.caveU(u) : null; if (I) return {floor: I.floor, vault: I.vault, top: I.top, roofed: I.roofed};
    if (world.inCave) for (const g of world.regions || []) if (g.type === 'cave' && !g.down && g.lid && world.inCave(g, u)) { const floor = world.hU(u), top = world.hNoCave(u); return {floor, top, vault: top - .1, roofed: top - floor >= 4.2, reg: g}; }
    return null; }
  const wet = (u, h) => { const w = world.waterOn && world.waterU ? world.waterU(u, h) : null; return w ? Math.max(w.level, h) : h; };
  const surface = u => { const I = caveAt(u); return I && I.reg && I.roofed ? I.top : wet(u, world.hU(u)); };   // what you see from above (over a tunnel: the ground on it)
  const floorAt = u => { const I = caveAt(u); return I ? wet(u, I.floor) : null; };
  const ground = u => { if (!under) return surface(u); const f = floorAt(u); return f == null ? world.hU(u) : f; };
  // air at planet-space point p (metres from the centre)? m = kept off the rock
  function air(p, m) { const L = p.length(), u = p.clone().divideScalar(L), h = L - world.R, I = caveAt(u); if (!I) return h > world.hU(u) + m; if (!I.roofed) return h > I.floor + m; return h > I.floor + m && h < I.vault - m || h > I.top + m; }
  // how far from p along dir (planet space) the way is clear, up to L; Infinity = p itself is in rock
  function clearRun(p, dir, L, m) { if (!air(p, m)) return Infinity; const q = new V(), st = .2; let t = 0; for (; t < L; t += st) if (!air(q.copy(p).addScaledVector(dir, Math.min(L, t + st)), m)) return t; return L; }
  // the most a cave's floor may climb over one .4 m step before it counts as wall: a bit over the steepest painted ramp
  function rise() { if (world._rise != null) return world._rise; let s = .64; const P = world.cvPts || []; for (const p of P) if (p.pv >= 0 && P[p.pv]) s = Math.max(s, 1.25 * Math.abs(p.f - P[p.pv].f) / Math.max(.5, p.u.angleTo(P[p.pv].u) * world.R)); return world._rise = Math.min(1.8, s * .4); }
  // walking from u (floor h) along d: is there rock within m metres?
  function tight(u, d, h, m) { const v = u.clone().addScaledVector(d, m / world.R).normalize(), I = caveAt(v); return I ? I.floor - h > rise() + m || I.roofed && I.vault - h < 1.2 && h < I.top - 1.2 : world.hU(v) - h > rise() + m; }
  // u (on a cave's floor, height h) eased off the walls round it to m metres: the drawn rock is made of big faces, right at it you would look through
  function keepOff(u, h, m) { const a = tan(new V(.31, .52, .79), u), t = new V(), p = new V(); for (let k = 0; k < 8; k++) { p.set(0, 0, 0); let n = 0;
      for (let i = 0; i < 8; i++) { t.copy(a).applyAxisAngle(u, i * Math.PI / 4); if (tight(u, t, h, m)) { p.sub(t); n++; } }
      if (!n || p.lengthSq() < .1) return; const v = u.clone().addScaledVector(p.normalize(), .15 / world.R).normalize(), I = caveAt(v); if (!I || I.floor - h > rise()) return; u.copy(v); tan(a, u); } }
  // the height after stepping to u from height h: {h, under}, or null = rock in the way
  function stepTo(u, h, inside) { const I = caveAt(u), s = I && !I.reg ? 0 : world.hU(u);
    if (I && I.roofed && h < Math.min(I.top - 1.2, I.vault)) return inside && (I.floor - h > rise() || I.vault - I.floor < 1.3) ? null : {h: wet(u, I.floor), under: true};
    if (under) { if (I && !I.roofed) return inside && I.floor - h > rise() ? null : {h: wet(u, I.floor), under: I.top - I.floor > 1}; if (!I && Math.abs(s - h) < 1.2) return {h: wet(u, s), under: false}; return inside ? null : {h, under: true}; }   // cut-away view: free to pass over rock
    return {h: surface(u), under: false}; }
  const hasCaves = () => !!(world.cvN || (world.regions || []).some(g => g.type === 'cave' && g.lid && !g.down));
  const innMax = () => { const I = caveAt(G.u); return I && I.roofed ? clamp((I.vault - I.floor) * 1.6, 9, 20) : 9; };

  /* ---------------------------------------------------------------- picking */
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  function aim(x, y) { const r = cvs.getBoundingClientRect(); m2.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); cam.updateMatrixWorld(true); ray.setFromCamera(m2, cam); }
  // what the pointer lands on: the ground and the roofs; underground the roofs are no longer in the way
  const surfaces = all => under ? all ? [world.ground, ...(world.cvMeshes || [])] : [world.ground] : [world.ground, ...(world.cvTop ? [world.cvTop] : []), ...(world.regions || []).filter(g => g.lid && !g.down).map(g => g.lid)];
  // the ground under a screen point: {u, r} in the planet's own space (r = metres from its centre)
  function pick(x, y) { if (!world) return null; aim(x, y); world.root.updateMatrixWorld(true); const h = ray.intersectObjects(surfaces(inn), false)[0]; if (!h || inn && h.object !== world.ground) return null;   // (in a tunnel the roof is no spot to go to)
    const p = world.root.worldToLocal(h.point.clone()), r = p.length(); return {u: p.divideScalar(r), r}; }
  // the same against a plain sphere of radius r (the grabbed height): cheap, once a frame while dragging
  function sphere(x, y, r) { aim(x, y); const c = world.root.getWorldPosition(new V()), o = ray.ray.origin.clone().sub(c), d = ray.ray.direction, b = o.dot(d), q = b * b - o.lengthSq() + r * r; if (q < 0) return null;
    const t = -b - Math.sqrt(q); return t < 0 ? null : o.addScaledVector(d, t).applyQuaternion(world.root.quaternion.clone().invert()).normalize(); }

  /* ---------------------------------------------------------------- the rig */
  // far out it looks straight down (the whole globe, still under the same drag); closer in it leans to the chosen tilt
  const flat = d => { const t = clamp((d / world.R - .6) / 1.2, 0, 1); return t * t * (3 - 2 * t); };
  const spot = (u, f, h, dist, p, out) => out.copy(u).multiplyScalar(world.R + h + dist * Math.sin(p)).addScaledVector(f, -dist * Math.cos(p));
  // extra tilt so no hill stands between the camera and the focus, nor over the camera
  function clearTilt(p) { if (!world.terrOn) return p; const c = new V(), q = new V(), a = new V().copy(C.u).multiplyScalar(world.R + C.h);
    for (let t = p; t < HI; t += .07) { spot(C.u, C.f, C.h, C.dist, t, c); let ok = true;
      for (let k = 1; k <= 8 && ok; k++) { q.copy(a).lerp(c, k / 8); const L = q.length(); if (L - world.R < ground(q.divideScalar(L)) + Math.min(1.2, C.dist * (k === 8 ? .1 : .02))) ok = false; }
      if (ok) return t; } return HI; }
  // metres of free way from a along dir (planet space), stopping at the planned rock and at the drawn rock, which is coarser; Infinity = a itself is in rock
  function openWay(a, dir, d) { const run = clearRun(a, dir, d, .22); if (run === Infinity) return run; ray.set(world.root.localToWorld(a.clone()), dir.clone().applyQuaternion(world.root.quaternion)); ray.far = run + .3;
    const hit = ray.intersectObjects([world.ground, ...(world.cvMeshes || []), ...(world.regions || []).filter(g => g.lid && !g.down).map(g => g.lid)], false)[0]; ray.far = Infinity; return hit ? Math.min(run, Math.max(0, hit.distance - .3)) : run; }
  function place() { const q = world.root.quaternion, p = C.tilt, c = new V(), sn = Math.sin(p), cs = Math.cos(p), h = C.h + C.eye; world.root.updateMatrixWorld(true); let d = C.dist;
    if (inn) { const a = new V().copy(C.u).multiplyScalar(world.R + h), dir = new V().copy(C.u).multiplyScalar(sn).addScaledVector(C.f, -cs), run = openWay(a, dir, d);   // held in the tunnel: at the rock it moves up to the focus
      let t = run === Infinity ? d : run;
      t = Math.max(.35, t); C.arm = t < C.arm ? t : C.arm + (t - C.arm) * .12; d = Math.min(d, C.arm); } else C.arm = d;
    C.draw = d; spot(C.u, C.f, h, d, p, c); C.cam = c.clone(); cam.position.copy(world.root.localToWorld(c.clone()));
    const z = C.u.clone().multiplyScalar(sn).addScaledVector(C.f, -cs).applyQuaternion(q), y = C.f.clone().multiplyScalar(sn).addScaledVector(C.u, cs).applyQuaternion(q);
    cam.up.copy(y); cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
    // near plane: with See-through it cuts grass and leaves right in front of the lens, never the ground at the bottom of the picture
    const L = c.length(), above = L - world.R - ground(c.divideScalar(L)), half = Math.tan(cam.fov * Math.PI / 360);
    const near = inn ? .03 : see ? clamp(Math.min(C.dist * .3, .55 * above / (sn + half * cs)), .02, 20) : clamp(C.dist * .02, .02, .1), far = Math.max(4000, C.dist * 4);
    if (Math.abs(cam.near - near) > near * .02 || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true); }

  /* ---------------------------------------------------------------- getting in */
  // take over from any camera without a jump: the focus = the ground in the middle of the picture (off the planet: under the camera)
  function enter(to) { if (!world) return; const from = POV.fromView, r = cvs.getBoundingClientRect(), iq = world.root.quaternion.clone().invert(); mode = grab = null; keys.clear(); lift = 0; fly = 0; if (from !== 'detail') { under = inn = false; }
    world.root.updateMatrixWorld(true); const e = world.root.worldToLocal(cam.position.clone());
    if (from === 'pov' && POV.u) { G.u = POV.u.clone(); G.f = POV.f.clone(); G.dist = Math.min(G.dist, 5); G.pitch = .35; const I = caveAt(G.u); under = !!(I && I.roofed && POV.feet < Math.min(I.top - 1.2, I.vault)); lev = POV.feet; }
    else if (from !== 'detail' || !G.u) { const h = pick(r.left + r.width / 2, r.top + r.height / 2), u = h ? h.u : e.clone().normalize(), fw = cam.getWorldDirection(new V()).applyQuaternion(iq), up = new V(0, 1, 0).applyQuaternion(cam.quaternion).applyQuaternion(iq);
      G.u = u.clone(); const p = Math.asin(clamp(-fw.dot(u), -1, 1)); G.f = tan(fw.multiplyScalar(Math.cos(p)).addScaledVector(up, Math.sin(p)), u); if (!(G.f.lengthSq() > .5)) G.f = tan(Math.abs(u.x) < .9 ? new V(1, 0, 0) : new V(0, 0, 1), u);
      G.dist = Math.max(MIN, e.distanceTo(u.clone().multiplyScalar(world.R + (h ? h.r - world.R : 0)))); C.tilt = clamp(p, LO, HI); }
    C.u = G.u.clone(); C.f = G.f.clone(); C.dist = G.dist; C.h = ground(C.u); if (!under) lev = C.h; inn = under && G.dist <= innMax(); C.arm = G.dist; C.eye = inn ? .9 : 0; if (from === 'pov') C.tilt = .5;
    if (to) flyTo(to); else if (from !== 'detail' && !enter.wheel) { G.dist = Math.min(G.dist, 14); fly = 1.2; }
    enter.wheel = false; cam.fov = 50; cam.near = .1; cam.updateProjectionMatrix(); drawUnder(); place(); }
  // h = the height of the spot, when it may be a cave's floor
  function flyTo(u, d, h) { G.u = u.clone().normalize(); const I = caveAt(G.u); under = !!(h != null && I && I.roofed && h < Math.min(I.top - 1.2, I.vault)); lev = ground(G.u); G.f = tan(G.f.clone(), G.u); if (!(G.f.lengthSq() > .5)) G.f = tan(new V(.3, .5, .8), G.u); G.dist = d || Math.min(G.dist, 12); fly = 1.2; drawUnder(); }
  function go(x, y) { const h = pick(x, y); if (!h) { status('Point at the planet first, then F (or double-click) flies there.', true); return; } const hh = h.r - world.R; if (on()) flyTo(h.u, 0, hh); else { setView('detail', h.u); flyTo(h.u, 0, hh); } status('Detail view: flew to that spot.'); }

  /* ---------------------------------------------------------------- moving */
  function spin(q) { G.u.applyQuaternion(q).normalize(); tan(G.f.applyQuaternion(q), G.u); }
  const toward = (d, L) => new THREE.Quaternion().setFromAxisAngle(new V().crossVectors(G.u, d).normalize(), L / world.R);
  // the focus turned by q round the planet; with caves about, in short steps: that is how it finds its way in and out, and slides along the walls
  function turnFocus(q) { if (!hasCaves()) { spin(q); lev = surface(G.u); return; }
    const to = G.u.clone().applyQuaternion(q), n = clamp(Math.ceil(to.angleTo(G.u) * world.R / .4), 1, 150), qs = new THREE.Quaternion().slerp(q, 1 / n), u0 = new V(), f0 = new V();
    for (let i = 0; i < n; i++) { const inside = under && G.dist <= innMax(); u0.copy(G.u); f0.copy(G.f); spin(qs); const go = () => { const r = stepTo(G.u, lev, inside); return r && inside && r.under && tight(G.u, tan(G.u.clone().sub(u0), u0), r.h, .6) ? null : r; }; let r = go();
      if (!r) { const d = tan(G.u.clone().sub(u0), u0), L = G.u.angleTo(u0) * world.R; for (const a of [.45, -.45, .9, -.9, 1.3, -1.3]) { G.u.copy(u0); G.f.copy(f0); spin(toward(d.clone().applyAxisAngle(u0, a), L * Math.cos(a))); if ((r = go())) break; } }
      if (!r) { G.u.copy(u0); G.f.copy(f0); break; } lev = r.h; if (r.under !== under) { under = r.under; if (under && G.dist < 14) { G.dist = Math.min(G.dist, 6); G.pitch = Math.min(G.pitch, .5); } drawUnder(); } }
    if (under && G.dist <= innMax()) { keepOff(G.u, lev, .8); tan(G.f, G.u); lev = ground(G.u); } }
  // the way the tunnel runs at u, on the side the view already faces
  function along(u) { let b = null, bd = Infinity; const P = world.cvPts || []; for (const p of P) { const d = p.u.angleTo(u); if (p.pv >= 0 && d < bd) { bd = d; b = tan(p.u.clone().sub(P[p.pv].u), u); } }
    for (const g of world.regions || []) if (g.type === 'cave' && g.path) for (let k = 1; k < g.path.length; k++) { const d = g.path[k].angleTo(u); if (d < bd) { bd = d; b = tan(g.path[k].clone().sub(g.path[k - 1]), u); } }
    if (b && b.lengthSq() > .5 && bd * world.R < 12) G.f.copy(b.dot(G.f) < 0 ? b.negate() : b); }
  // the button / C: down into the cave under the focus (else the nearest one), or back up
  function dive() { if (!world) return; if (!on()) setView('detail'); if (under) { under = inn = false; lev = surface(G.u); G.dist = Math.max(G.dist, 12); G.pitch = Math.max(G.pitch, .7); fly = 1; drawUnder(); status('Back on the surface, over the same spot.'); return; }
    let u = null, I = caveAt(G.u); if (I && I.roofed) u = G.u.clone(); else { let bd = Infinity; const L = [...(world.cvPts || []).map(p => p.u), ...(world.regions || []).filter(g => g.type === 'cave').flatMap(g => [g.c, ...(g.path || [])])];
      for (const p of L) { const d = p.angleTo(G.u); if (d < bd && (I = caveAt(p)) && I.roofed) { bd = d; u = p.clone(); } } }
    if (!u) { status('No cave or tunnel on this planet yet: paint one with the Asset painter (Caves & tunnels).', true); return; }
    I = caveAt(u); G.pitch = .35; flyTo(u, 6, I.floor); along(G.u); drawUnder(); status('Underground: W A S D or drag to move through, wheel out = roof cut away, C = back up.'); }
  function slide(right, fwd) { const R = new V().crossVectors(G.f, G.u).normalize(), d = G.f.clone().multiplyScalar(fwd).addScaledVector(R, right), L = d.length(); if (L < 1e-9) return; d.divideScalar(L);
    turnFocus(new THREE.Quaternion().setFromAxisAngle(new V().crossVectors(G.u, d).normalize(), L / world.R)); }
  function turn(dx, dy) { G.f.applyAxisAngle(G.u, -dx); tan(G.f, G.u); G.pitch = clamp(G.pitch + dy, LO, HI); }
  // k < 1 = in. Zooming in keeps the spot under the pointer where it is; zooming out keeps the middle
  function zoom(k, x, y) { if (inn && C.arm < G.dist * .97) G.dist = k > 1 ? Math.max(G.dist, innMax() + .5) : Math.max(MIN, C.arm);   // at the ceiling: one notch out lifts you over the cut-away roof, one in works at once
    const d0 = G.dist; G.dist = clamp(d0 * k, MIN, world.R * 8); k = G.dist / d0; fly = 0; if (k >= 1 || x == null) return;
    if (!wheelAt || Math.hypot(wheelAt.x - x, wheelAt.y - y) > 3 || performance.now() - wheelAt.t > 600) wheelAt = {x, y, h: pick(x, y)}; wheelAt.t = performance.now(); const h = wheelAt.h; if (!h) return;
    if (G.u.angleTo(h.u) < 1e-6) return; const to = G.u.clone().lerp(h.u, 1 - k).normalize(); turnFocus(new THREE.Quaternion().setFromUnitVectors(G.u, to)); }
  function step(dt) { if (!world) return; if (!G.u) enter(); if (wasWorld !== world) { wasWorld = world; bare = null; if (under) { const I = caveAt(G.u); if (!I) { under = inn = false; } lev = ground(G.u); drawUnder(); } }
    if (under && G.dist <= 9 && !caveAt(G.u)) { under = inn = false; lev = surface(G.u); drawUnder(); }   // zoomed in beside a cut-away cave: that is solid ground, back on top of it
    dt = Math.min(.25, dt); const k = c => keys.has(c) ? 1 : 0, sp = speed * (k('ShiftLeft') || k('ShiftRight') ? 3 : 1);
    const fw = clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), -1, 1), sd = clamp(k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), -1, 1), tr = k('KeyE') - k('KeyQ'), ti = k('KeyR') - k('KeyT'), zm = k('Minus') + k('NumpadSubtract') - k('Equal') - k('NumpadAdd');
    if (fw || sd) { fly = 0; const v = clamp(G.dist * 1.1, 1.5, world.R * 1.5) * sp * dt / Math.hypot(fw, sd); slide(sd * v, fw * v); }
    if (tr || ti) turn(tr * 1.9 * speed * dt, ti * 1.1 * speed * dt); if (zm) zoom(Math.exp(clamp(zm, -1, 1) * 1.8 * dt));
    fly = Math.max(0, fly - dt); const e = ease(fly > 0 ? 6 : 18, dt);
    if (mode === 'slide' && grab) { C.u.copy(G.u); C.f.copy(G.f); } else { C.u.lerp(G.u, e).normalize(); tan(C.f.lerp(G.f, e), C.u); if (!(C.f.lengthSq() > .5)) C.f.copy(tan(G.f.clone(), C.u)); }
    C.dist *= Math.pow(G.dist / C.dist, e); { const f = under ? floorAt(C.u) : surface(C.u); C.h += ((f == null ? lev : f) - C.h) * ease(12, dt); }
    inn = under && G.dist <= innMax() && C.dist < innMax() * 1.5; C.eye += ((inn ? .9 : 0) - C.eye) * ease(8, dt);
    const base = G.pitch + (HI - G.pitch) * flat(C.dist), need = inn ? 0 : clearTilt(base) - base; lift += (need - lift) * ease(need > lift ? 14 : 4, dt); C.tilt += (clamp(base + lift, LO, HI) - C.tilt) * e;
    place();
    if (mode === 'slide' && grab && inn) { grab = null; gripD = Math.max(1, C.dist); }   // dragged in through a mouth: carries on by the pointer's way
    if (mode === 'slide' && grab) { const h = sphere(grab.x, grab.y, grab.r); if (h) { const a = h.angleTo(grab.u), lim = Math.max(1, C.dist * 1.5) / world.R;   // near the horizon a pixel is many metres: held to a steady pull
        if (a > 1e-7) { const q = new THREE.Quaternion().setFromUnitVectors(h, grab.u); turnFocus(a > lim ? new THREE.Quaternion().slerp(q, lim / a) : q); C.u.copy(G.u); C.f.copy(G.f); place(); if (a > lim) grab.u = sphere(grab.x, grab.y, grab.r) || grab.u; } } } }

  /* ---------------------------------------------------------------- see-through scenery */
  // does the way from c to t (planet space) go through item it? grow = metres added round it; its shapes = world3d.js _sightShapes
  const qi = new THREE.Quaternion(), A = new V(), B = new V();
  function through(it, c, t, grow) { const m = it.mesh; qi.copy(m.quaternion).invert(); const s = m.scale.x || 1; A.copy(c).sub(m.position).applyQuaternion(qi).divideScalar(s); B.copy(t).sub(m.position).applyQuaternion(qi).divideScalar(s);
    const dx = B.x - A.x, dz = B.z - A.z, dy = B.y - A.y, a = dx * dx + dz * dz; grow /= s;
    for (const h of it.sight) { const r = h.r + grow; let t0 = 0, t1 = 1; if (a < 1e-9) { if (A.x * A.x + A.z * A.z >= r * r) continue; }
      else { const b = 2 * (A.x * dx + A.z * dz), q = b * b - 4 * a * (A.x * A.x + A.z * A.z - r * r); if (q <= 0) continue; const w = Math.sqrt(q); t0 = Math.max(0, (-b - w) / (2 * a)); t1 = Math.min(1, (-b + w) / (2 * a)); if (t0 >= t1) continue; }
      if (B.x * B.x + B.z * B.z < r * r && B.y > h.y0 - grow && B.y < h.y1 + grow && !(A.x * A.x + A.z * A.z < r * r && A.y > h.y0 && A.y < h.y1)) continue;   // the target is in its (roomy) outline, the camera is not: that is what you look at
      const y0 = A.y + dy * t0, y1 = A.y + dy * t1; if (Math.max(y0, y1) < h.y0 - grow || Math.min(y0, y1) > h.y1 + grow) continue; return true; }
    return false; }
  const reach = it => { if (it._rch == null) it._rch = Math.max(.5, ...it.sight.map(h => Math.hypot(h.r, h.y1))); return it._rch; };
  const foot = it => { let r = .3; for (const c of it.cols) r = Math.max(r, c.r + (c.u === it.u ? 0 : c.u.angleTo(it.u) * world.R)); return r; };
  function fade(dt) { if (!world) return; const act = see && (on() && C.cam && C.dist < world.R || S.view === 'pov' && POV.u) && !(window.WScene && WScene.on()); let c, T = [], own = 0, near = 0;
    if (act) { c = world.root.worldToLocal(cam.position.clone());
      if (on()) { const F = C.u.clone().multiplyScalar(world.R + C.h + .2), w = C.dist * .2, R = new V().crossVectors(C.f, C.u); T = [F, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => F.clone().addScaledVector(R, x * w).addScaledVector(C.f, y * w * .8))]; own = .4; near = C.dist * .08;
        const h = window.APaint && APaint.hover && APaint.hover(); if (h) T.push(h.u.clone().multiplyScalar(world.R + ground(h.u) + .1)); }
      else { const d = cam.getWorldDirection(new V()).applyQuaternion(world.root.quaternion.clone().invert()), eye = POV.u.clone().multiplyScalar(world.R + POV.feet + 1.4); T = [POV.back > .4 ? eye : c.clone().addScaledVector(d, 2.5)]; near = .8; } }
    const cut = on() && under && !inn;
    for (const g of world.regions || []) if (g.lidU) { const t = cut ? .05 : 1, v = g._see == null ? 1 : g._see; g._see = v + (t - v) * ease(9, dt); if (g._see < .995) g.lidU.value = Math.min(g.lidU.value, g._see); }
    if (cut && !bare) { bare = []; const Z = new THREE.Matrix4().makeScale(0, 0, 0), u = new V(); for (const c of world.cover || []) { let n = 0; for (let i = 0; i < c.hid.length; i++) { const I = caveAt(u.set(c.us[i * 3], c.us[i * 3 + 1], c.us[i * 3 + 2])); if (!I || !I.roofed || I.reg) continue; if (c.hid[i]++ === 0) { c.im.setMatrixAt(i, Z); n++; } bare.push(c, i); } if (n) c.im.instanceMatrix.needsUpdate = true; } }
    else if (!cut && bare) { world._showCover(bare); bare = null; }
    const ks = world.clouds, km = world.motes; if (ks) ks.visible = !act; if (km) km.visible = !act;
    for (const it of world.items) { let k = 1;   // 1 solid .. .06 (right at the lens) / .12 faded
      if (cut && !it.dead) { if (it._cvW !== world) { it._cvW = world; const I = caveAt(it.u); it._cvR = !!(I && I.roofed && !I.reg); } if (it._cvR) k = .03; }   // what stands on a cut-away roof goes with it
      if (k === 1 && act && !it.dead && it.sight && it.mesh.parent === world.root) { const mp = it.mesh.position, rc = reach(it), D = mp.distanceTo(c);
        if (D < T[0].distanceTo(c) + rc + 2 && (rc > .05 * D || !on())) {
          if (through(it, c, c, near)) k = .06;
          // the thing the focus (or the brush) stands on is the work itself: it stays
          else for (const t of T) if (mp.distanceTo(t) > foot(it) + own + (on() ? .06 * C.dist : 0) && through(it, c, t, 0)) { k = .12; break; } } }
      if (k === 1 && it._see == null) continue; if (it.dead) { it._see = null; continue; }
      const v = it._see == null ? 1 : it._see, n = k < v ? Math.max(k, v - dt * 7) : Math.min(k, v + dt * 5); world.setFade(it, n); it._see = n >= .999 ? null : n; } }

  /* ---------------------------------------------------------------- input */
  const painting = () => !!(window.APaint && APaint.on()) && !(window.WScene && WScene.on());
  // Space held in Detail view: left drag slides even while Paint is on (assetpaint.js asks holds())
  const holds = () => on() && space;
  let gripD = 0;   // metres to the cave rock the drag took hold of: that rock keeps up with the pointer
  cvs.addEventListener('pointerdown', e => { ptr = [e.clientX, e.clientY]; if (!on() || !world) return; cvs.focus({preventScroll: true}); pts.set(e.pointerId, [e.clientX, e.clientY]); try { cvs.setPointerCapture(e.pointerId); } catch (er) {} if (e.button === 1) e.preventDefault(); fly = 0; wheelAt = null;
    if (pts.size === 2) { mode = 'pinch'; grab = null; pinch = null; return; }
    if (e.button === 2) { mode = 'turn'; return; } const h = inn ? null : pick(e.clientX, e.clientY); mode = 'slide'; gripD = 0; if (inn) { aim(e.clientX, e.clientY); const q = ray.intersectObjects(surfaces(true), false)[0]; gripD = q ? Math.min(q.distance, 18) : 6; } grab = h ? {u: h.u, r: h.r, x: e.clientX, y: e.clientY} : null; if (grab) { G.dist = C.dist; G.u.copy(C.u); G.f.copy(C.f); } });
  cvs.addEventListener('pointermove', e => { ptr = [e.clientX, e.clientY]; const p = pts.get(e.pointerId); if (!p || !on()) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (mode === 'pinch') { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; if (pinch && d) { zoom(pinch.d / d, x, y); turn((x - pinch.x) * .005, (y - pinch.y) * .005); } pinch = {d, x, y}; }
    else if (mode === 'turn') turn(dx * .006, dy * .006); else if (grab) { grab.x = e.clientX; grab.y = e.clientY; }
    else if (mode === 'slide' && (gripD || under)) { const k = Math.max(gripD, C.draw || C.dist) * 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, cvs.clientHeight); slide(-dx * k, dy * k / Math.max(.45, Math.sin(C.tilt))); } });   // in a cave walls and ceiling fill the view and can't be held like the ground: slides by the pointer's way
  const up = e => { pts.delete(e.pointerId); if (!pts.size || mode === 'pinch') { mode = null; grab = null; pinch = null; } }; cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up); cvs.addEventListener('lostpointercapture', up);
  cvs.addEventListener('pointerleave', () => { if (!pts.size) ptr = null; });
  cvs.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // no browser autoscroll on the middle button
  cvs.addEventListener('wheel', e => { if (!on() || !world) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -300, 300) * .0018), e.clientX, e.clientY); }, {passive: false});
  // Orbit view: zooming in close hands over here, at the same picture
  cvs.addEventListener('wheel', e => { if (S.view !== 'orbit' || !world || e.deltaY >= 0 || (window.WScene && WScene.on())) return; if (cam.position.distanceTo(world.root.position) - world.R > world.R * .75) return; enter.wheel = true; setView('detail'); }, {passive: true});
  cvs.addEventListener('dblclick', e => { if ((S.view === 'orbit' || on()) && !painting() && !(window.WScene && WScene.on())) go(e.clientX, e.clientY); });
  const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyT', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Space']);
  addEventListener('keydown', e => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyC' && !e.repeat && world && on()) { e.preventDefault(); dive(); return; }
    if (e.code === 'KeyC' && !e.repeat && world && S.view === 'pov' && POV.u) { e.preventDefault(); const I = caveAt(POV.u); if (!I || !I.roofed) { status('No cave under you here. Detail view: Underground flies to the nearest one.', true); return; }
      const down = POV.feet >= Math.min(I.top - 1.2, I.vault); POV.feet = down ? I.floor : surface(POV.u); POV.vz = 0; POV.air = false; status(down ? 'Down in the cave. C = back up.' : 'Back on the surface.'); return; }
    if (e.code === 'KeyF' && ptr && world && !e.repeat && !(window.WScene && WScene.on())) { e.preventDefault(); go(ptr[0], ptr[1]); return; }
    if (!on() || !KEYS.has(e.code)) return; e.preventDefault(); const a = document.activeElement; if (a && a.tagName === 'BUTTON') a.blur(); if (e.code === 'Space') space = true; else keys.add(e.code); });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') { if (space) e.preventDefault(); space = false; } }); addEventListener('blur', () => { keys.clear(); space = false; });

  /* ---------------------------------------------------------------- buttons */
  function drawSee() { $('vSee').setAttribute('aria-pressed', see); }
  $('vDetail').onclick = () => { setView('detail'); cvs.focus(); };
  function drawUnder() { $('vUnder').setAttribute('aria-pressed', under); }
  $('vUnder').onclick = () => { dive(); cvs.focus(); };
  $('vSee').onclick = () => { see = !see; store('pbWorld3dSee', see ? '1' : '0'); drawSee(); status(see ? 'See-through on: scenery in the way fades, and POV walks through it.' : 'See-through off: scenery is solid again, for the eye and for the POV walker.'); }; drawSee();
  const showSpeed = () => { $('camSpV').textContent = 'x' + speed.toFixed(2).replace(/0$/, ''); }; $('camSp').value = Math.log2(speed); showSpeed();
  $('camSp').oninput = () => { speed = Math.pow(2, +$('camSp').value); store('pbWorld3dCamSpeed', speed.toFixed(3)); showSpeed(); };
  // how see-through the painted tunnels' roofs are (null = not this view's business)
  const roof = () => on() && under ? (inn ? 1 : .05) : null;
  return {enter, step, fade, holds, roof, caveAt, rise, tight, keepOff, clearRun, openWay, dive, surfaces: () => world.cvTop && !(on() && under) ? [world.ground, world.cvTop] : [world.ground], under: () => on() && under, level: () => lev, inside: () => inn, on, state: {G, C}, see: () => see, speed: () => speed, spot: () => C.u};
})();
