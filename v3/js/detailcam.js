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
   See-through (button, on by default; Detail + POV): scenery between the camera and the work fades out (world3d.js setFade,
   the game's own sight-line fade), what stands right in front of the lens is cut by the near plane, clouds / dust / haze are
   off, and the POV walker passes through scenery. Drawing only: nothing here is saved into the world.
   Loaded after the page's own script (uses its S, cam, ctl, cvs, world, POV, status) and before assetpaint.js. */
window.DetailCam = (() => {
  const V = THREE.Vector3, G = {u: null, f: null, dist: 14, pitch: .85}, C = {u: null, f: null, dist: 14, tilt: .85, h: 0};   // G = where it is going, C = what is drawn
  const MIN = .6, LO = .06, HI = Math.PI / 2, keys = new Set(), pts = new Map(); let mode = null, grab = null, fly = 0, pinch = null, lift = 0, wheelAt = null, space = false, ptr = null;
  const on = () => S.view === 'detail', clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (r, dt) => 1 - Math.exp(-r * dt);
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, stored = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  let see = stored('pbWorld3dSee') !== '0', speed = clamp(+stored('pbWorld3dCamSpeed') || 1, .25, 4);

  /* ---------------------------------------------------------------- picking */
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  function aim(x, y) { const r = cvs.getBoundingClientRect(); m2.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); cam.updateMatrixWorld(true); ray.setFromCamera(m2, cam); }
  // the ground under a screen point: {u, r} in the planet's own space (r = metres from its centre)
  function pick(x, y) { if (!world) return null; aim(x, y); world.root.updateMatrixWorld(true); const h = ray.intersectObjects(world.cvTop ? [world.ground, world.cvTop] : [world.ground], false)[0]; if (!h) return null;
    const p = world.root.worldToLocal(h.point.clone()), r = p.length(); return {u: p.divideScalar(r), r}; }
  // the same against a plain sphere of radius r (the grabbed height): cheap, once a frame while dragging
  function sphere(x, y, r) { aim(x, y); const c = world.root.getWorldPosition(new V()), o = ray.ray.origin.clone().sub(c), d = ray.ray.direction, b = o.dot(d), q = b * b - o.lengthSq() + r * r; if (q < 0) return null;
    const t = -b - Math.sqrt(q); return t < 0 ? null : o.addScaledVector(d, t).applyQuaternion(world.root.quaternion.clone().invert()).normalize(); }

  /* ---------------------------------------------------------------- the rig */
  // far out it looks straight down (the whole globe, still under the same drag); closer in it leans to the chosen tilt
  const flat = d => { const t = clamp((d / world.R - .6) / 1.2, 0, 1); return t * t * (3 - 2 * t); };
  const spot = (u, f, h, dist, p, out) => out.copy(u).multiplyScalar(world.R + h + dist * Math.sin(p)).addScaledVector(f, -dist * Math.cos(p));
  const ground = u => { const w = world.waterOn && world.waterU ? world.waterU(u, world.hU(u)) : null; return w ? Math.max(w.level, world.hU(u)) : world.hU(u); };
  // extra tilt so no hill stands between the camera and the focus, nor over the camera
  function clearTilt(p) { if (!world.terrOn) return p; const c = new V(), q = new V(), a = new V().copy(C.u).multiplyScalar(world.R + C.h);
    for (let t = p; t < HI; t += .07) { spot(C.u, C.f, C.h, C.dist, t, c); let ok = true;
      for (let k = 1; k <= 8 && ok; k++) { q.copy(a).lerp(c, k / 8); const L = q.length(); if (L - world.R < ground(q.divideScalar(L)) + Math.min(1.2, C.dist * (k === 8 ? .1 : .02))) ok = false; }
      if (ok) return t; } return HI; }
  function place() { const q = world.root.quaternion, p = C.tilt, c = new V(), sn = Math.sin(p), cs = Math.cos(p); world.root.updateMatrixWorld(true);
    spot(C.u, C.f, C.h, C.dist, p, c); C.cam = c.clone(); cam.position.copy(world.root.localToWorld(c.clone()));
    const z = C.u.clone().multiplyScalar(sn).addScaledVector(C.f, -cs).applyQuaternion(q), y = C.f.clone().multiplyScalar(sn).addScaledVector(C.u, cs).applyQuaternion(q);
    cam.up.copy(y); cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z));
    // near plane: with See-through it cuts grass and leaves right in front of the lens, never the ground at the bottom of the picture
    const L = c.length(), above = L - world.R - ground(c.divideScalar(L)), half = Math.tan(cam.fov * Math.PI / 360);
    const near = see ? clamp(Math.min(C.dist * .3, .55 * above / (sn + half * cs)), .02, 20) : clamp(C.dist * .02, .02, .1), far = Math.max(4000, C.dist * 4);
    if (Math.abs(cam.near - near) > near * .02 || cam.far !== far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true); }

  /* ---------------------------------------------------------------- getting in */
  // take over from any camera without a jump: the focus = the ground in the middle of the picture (off the planet: under the camera)
  function enter(to) { if (!world) return; const from = POV.fromView, r = cvs.getBoundingClientRect(), iq = world.root.quaternion.clone().invert(); mode = grab = null; keys.clear(); lift = 0; fly = 0;
    world.root.updateMatrixWorld(true); const e = world.root.worldToLocal(cam.position.clone());
    if (from === 'pov' && POV.u) { G.u = POV.u.clone(); G.f = POV.f.clone(); G.dist = Math.min(G.dist, 8); }
    else if (from !== 'detail' || !G.u) { const h = pick(r.left + r.width / 2, r.top + r.height / 2), u = h ? h.u : e.clone().normalize(), fw = cam.getWorldDirection(new V()).applyQuaternion(iq), up = new V(0, 1, 0).applyQuaternion(cam.quaternion).applyQuaternion(iq);
      G.u = u.clone(); const p = Math.asin(clamp(-fw.dot(u), -1, 1)); G.f = tan(fw.multiplyScalar(Math.cos(p)).addScaledVector(up, Math.sin(p)), u); if (!(G.f.lengthSq() > .5)) G.f = tan(Math.abs(u.x) < .9 ? new V(1, 0, 0) : new V(0, 0, 1), u);
      G.dist = Math.max(MIN, e.distanceTo(u.clone().multiplyScalar(world.R + (h ? h.r - world.R : 0)))); C.tilt = clamp(p, LO, HI); }
    C.u = G.u.clone(); C.f = G.f.clone(); C.dist = G.dist; C.h = ground(C.u); if (from === 'pov') C.tilt = .5;
    if (to) flyTo(to); else if (from !== 'detail' && !enter.wheel) { G.dist = Math.min(G.dist, 14); fly = 1.2; }
    enter.wheel = false; cam.fov = 50; cam.near = .1; cam.updateProjectionMatrix(); place(); }
  function flyTo(u, d) { G.u = u.clone().normalize(); G.f = tan(G.f.clone(), G.u); if (!(G.f.lengthSq() > .5)) G.f = tan(new V(.3, .5, .8), G.u); G.dist = d || Math.min(G.dist, 12); fly = 1.2; }
  function go(x, y) { const h = pick(x, y); if (!h) { status('Point at the planet first, then F (or double-click) flies there.', true); return; } if (on()) flyTo(h.u); else setView('detail', h.u); status('Detail view: flew to that spot.'); }

  /* ---------------------------------------------------------------- moving */
  function turnFocus(q) { G.u.applyQuaternion(q).normalize(); tan(G.f.applyQuaternion(q), G.u); }
  function slide(right, fwd) { const R = new V().crossVectors(G.f, G.u).normalize(), d = G.f.clone().multiplyScalar(fwd).addScaledVector(R, right), L = d.length(); if (L < 1e-9) return; d.divideScalar(L);
    turnFocus(new THREE.Quaternion().setFromAxisAngle(new V().crossVectors(G.u, d).normalize(), L / world.R)); }
  function turn(dx, dy) { G.f.applyAxisAngle(G.u, -dx); tan(G.f, G.u); G.pitch = clamp(G.pitch + dy, LO, HI); }
  // k < 1 = in. Zooming in keeps the spot under the pointer where it is; zooming out keeps the middle
  function zoom(k, x, y) { const d0 = G.dist; G.dist = clamp(d0 * k, MIN, world.R * 8); k = G.dist / d0; fly = 0; if (k >= 1 || x == null) return;
    if (!wheelAt || Math.hypot(wheelAt.x - x, wheelAt.y - y) > 3 || performance.now() - wheelAt.t > 600) wheelAt = {x, y, h: pick(x, y)}; wheelAt.t = performance.now(); const h = wheelAt.h; if (!h) return;
    if (G.u.angleTo(h.u) < 1e-6) return; const to = G.u.clone().lerp(h.u, 1 - k).normalize(); turnFocus(new THREE.Quaternion().setFromUnitVectors(G.u, to)); }
  function step(dt) { if (!world) return; if (!G.u) enter(); dt = Math.min(.25, dt); const k = c => keys.has(c) ? 1 : 0, sp = speed * (k('ShiftLeft') || k('ShiftRight') ? 3 : 1);
    const fw = clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), -1, 1), sd = clamp(k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), -1, 1), tr = k('KeyE') - k('KeyQ'), ti = k('KeyR') - k('KeyT'), zm = k('Minus') + k('NumpadSubtract') - k('Equal') - k('NumpadAdd');
    if (fw || sd) { fly = 0; const v = clamp(G.dist * 1.1, 1.5, world.R * 1.5) * sp * dt / Math.hypot(fw, sd); slide(sd * v, fw * v); }
    if (tr || ti) turn(tr * 1.9 * speed * dt, ti * 1.1 * speed * dt); if (zm) zoom(Math.exp(clamp(zm, -1, 1) * 1.8 * dt));
    fly = Math.max(0, fly - dt); const e = ease(fly > 0 ? 6 : 18, dt);
    if (mode === 'slide' && grab) { C.u.copy(G.u); C.f.copy(G.f); } else { C.u.lerp(G.u, e).normalize(); tan(C.f.lerp(G.f, e), C.u); if (!(C.f.lengthSq() > .5)) C.f.copy(tan(G.f.clone(), C.u)); }
    C.dist *= Math.pow(G.dist / C.dist, e); C.h += (ground(C.u) - C.h) * ease(12, dt);
    const base = G.pitch + (HI - G.pitch) * flat(C.dist), need = clearTilt(base) - base; lift += (need - lift) * ease(need > lift ? 14 : 4, dt); C.tilt += (clamp(base + lift, LO, HI) - C.tilt) * e;
    place();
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
    const ks = world.clouds, km = world.motes; if (ks) ks.visible = !act; if (km) km.visible = !act;
    for (const it of world.items) { let k = 1;   // 1 solid .. .06 (right at the lens) / .12 faded
      if (act && !it.dead && it.sight && it.mesh.parent === world.root) { const mp = it.mesh.position, rc = reach(it), D = mp.distanceTo(c);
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
  cvs.addEventListener('pointerdown', e => { ptr = [e.clientX, e.clientY]; if (!on() || !world) return; cvs.focus({preventScroll: true}); pts.set(e.pointerId, [e.clientX, e.clientY]); try { cvs.setPointerCapture(e.pointerId); } catch (er) {} if (e.button === 1) e.preventDefault(); fly = 0; wheelAt = null;
    if (pts.size === 2) { mode = 'pinch'; grab = null; pinch = null; return; }
    if (e.button === 2) { mode = 'turn'; return; } const h = pick(e.clientX, e.clientY); mode = 'slide'; grab = h ? {u: h.u, r: h.r, x: e.clientX, y: e.clientY} : null; if (grab) { G.dist = C.dist; G.u.copy(C.u); G.f.copy(C.f); } });
  cvs.addEventListener('pointermove', e => { ptr = [e.clientX, e.clientY]; const p = pts.get(e.pointerId); if (!p || !on()) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (mode === 'pinch') { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; if (pinch && d) { zoom(pinch.d / d, x, y); turn((x - pinch.x) * .005, (y - pinch.y) * .005); } pinch = {d, x, y}; }
    else if (mode === 'turn') turn(dx * .006, dy * .006); else if (grab) { grab.x = e.clientX; grab.y = e.clientY; } });
  const up = e => { pts.delete(e.pointerId); if (!pts.size || mode === 'pinch') { mode = null; grab = null; pinch = null; } }; cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up); cvs.addEventListener('lostpointercapture', up);
  cvs.addEventListener('pointerleave', () => { if (!pts.size) ptr = null; });
  cvs.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });   // no browser autoscroll on the middle button
  cvs.addEventListener('wheel', e => { if (!on() || !world) return; e.preventDefault(); zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -300, 300) * .0018), e.clientX, e.clientY); }, {passive: false});
  // Orbit view: zooming in close hands over here, at the same picture
  cvs.addEventListener('wheel', e => { if (S.view !== 'orbit' || !world || e.deltaY >= 0 || (window.WScene && WScene.on())) return; if (cam.position.distanceTo(world.root.position) - world.R > world.R * .75) return; enter.wheel = true; setView('detail'); }, {passive: true});
  cvs.addEventListener('dblclick', e => { if ((S.view === 'orbit' || on()) && !painting() && !(window.WScene && WScene.on())) go(e.clientX, e.clientY); });
  const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyT', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Space']);
  addEventListener('keydown', e => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyF' && ptr && world && !e.repeat && !(window.WScene && WScene.on())) { e.preventDefault(); go(ptr[0], ptr[1]); return; }
    if (!on() || !KEYS.has(e.code)) return; e.preventDefault(); const a = document.activeElement; if (a && a.tagName === 'BUTTON') a.blur(); if (e.code === 'Space') space = true; else keys.add(e.code); });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') { if (space) e.preventDefault(); space = false; } }); addEventListener('blur', () => { keys.clear(); space = false; });

  /* ---------------------------------------------------------------- buttons */
  function drawSee() { $('vSee').setAttribute('aria-pressed', see); }
  $('vDetail').onclick = () => { setView('detail'); cvs.focus(); };
  $('vSee').onclick = () => { see = !see; store('pbWorld3dSee', see ? '1' : '0'); drawSee(); status(see ? 'See-through on: scenery in the way fades, and POV walks through it.' : 'See-through off: scenery is solid again, for the eye and for the POV walker.'); }; drawSee();
  const showSpeed = () => { $('camSpV').textContent = 'x' + speed.toFixed(2).replace(/0$/, ''); }; $('camSp').value = Math.log2(speed); showSpeed();
  $('camSp').oninput = () => { speed = Math.pow(2, +$('camSp').value); store('pbWorld3dCamSpeed', speed.toFixed(3)); showSpeed(); };
  return {enter, step, fade, holds, on, state: {G, C}, see: () => see, speed: () => speed, spot: () => C.u};
})();
