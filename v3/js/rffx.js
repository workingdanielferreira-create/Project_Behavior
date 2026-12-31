/* Rig Forge 3D "Effects layer" (Mr D 2026-12-31): the current action's FX and weapon swing slash play on the open
   model, from the character's .fxkit.json, with the same runtime FX Studio 3D and the game use (fx3d.js Runner,
   impact3d.js). Its own layer: own three.js scene, drawn over the body with the body's depth (linear colour, as the
   game), with a transparency setting. Preview only: nothing is written to the model or the FX file.
   FX run at the game's size (body = 1.8 m, placement on top): during an FX step the placement group is scaled to game
   metres, and the FX pass is drawn by a camera mapped the same way, so both line up on screen. A virtual target stands
   in front. Bones are posed for each 16 ms tick and put back exactly as they were (unkeyed poses are safe). */
(function (G) {
  'use strict';
  const TICK = 16, KEY = 'pbRf3dFxLayer';
  function init(H) {   // H: {S, place, renderer, scene, camera, CF, gameMs, frameCount, fileName(), busy()}
    const $ = id => document.getElementById(id), S = H.S, place = H.place;
    const opt = Object.assign({on: true, t: 0, dist: 2.4, dark: true}, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })());
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opt)); } catch (e) {} };
    const fxScene = new THREE.Scene();
    fxScene.add(new THREE.HemisphereLight(0xb0c0ff, 0x201018, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(-10, 20, 10); fxScene.add(sun);
    const fxCam = new THREE.PerspectiveCamera();
    const cover = $('fxLayer'), cg = cover.getContext('2d');
    const dummy = new THREE.Group(); fxScene.add(dummy);
    let run = null, imp = null, impDone = new Set(), simK = -1, actKey = {}, F = null, act = '', sig = '', fastSig = '', sigAt = 0,
        hRoot = null, hK = 1, hasFx = false, hipRest = null, override = null, fileSig = '', lastErr = '', note = '';

    // Lock (Mr D 2026-12-31): the effect stays as made from the motion at the moment of locking (poses, chained moves,
    // length, placement, anchors), whatever is edited afterwards. Per model file + action, until unticked or reload.
    // FX file edits (FX Studio 3D) still show: they change the effect itself, not the character.
    const locks = new Map(); let lockN = 0;
    const lockKey = () => H.fileName() + '|' + S.clip;
    const lock = () => (S.root && S.clip ? locks.get(lockKey()) || null : null);
    function setLock(on) {
      if (!S.root || !S.clips[S.clip]) return;
      const base = {};   // every bone as it stood: one the clip has no track for stays put under later edits too
      if (on) S.root.traverse(o => { if (o.isBone) base[o.name] = [o.position.toArray(), o.quaternion.toArray(), o.scale.toArray()]; });
      if (on) locks.set(lockKey(), {id: ++lockN, base, clip: S.clips[S.clip].clone(), ms: H.gameMs(S.clip), frames: H.frameCount(S.clips[S.clip]),
        pos: place.position.clone(), quat: place.quaternion.clone(), scale: place.scale.clone(), anchors: JSON.parse(JSON.stringify(S.data.anchors || {}))});
      else locks.delete(lockKey());
    }
    // the locked motion's bone tracks on the open model (read directly: a mixer would skip values it thinks unchanged)
    function lockPose(L, ms) {
      if (L.root !== S.root) {
        L.root = S.root; L.tracks = [];
        L.clip.tracks.forEach(tr => {
          const p = THREE.PropertyBinding.parseTrackName(tr.name), o = THREE.PropertyBinding.findNode(S.root, p.nodeName), k = p.propertyName;
          if (o && (k === 'quaternion' || k === 'position' || k === 'scale')) L.tracks.push({o, k, f: tr.createInterpolant()});
        });
      }
      const t = Math.min(ms / Math.max(1, L.ms), 1) * L.clip.duration;
      S.root.traverse(o => { const b = o.isBone && L.base[o.name]; if (b) { o.position.fromArray(b[0]); o.quaternion.fromArray(b[1]); o.scale.fromArray(b[2]); } });
      L.tracks.forEach(x => x.o[x.k].fromArray(x.f.evaluate(t)));
    }
    // fn with the placement group as locked (or as it is), then put back
    function placed(L, fn) {
      if (!L) return fn();
      const p = place.position.clone(), q = place.quaternion.clone(), s = place.scale.clone();
      place.position.copy(L.pos); place.quaternion.copy(L.quat); place.scale.copy(L.scale); place.updateMatrixWorld(true);
      try { return fn(); } finally { place.position.copy(p); place.quaternion.copy(q); place.scale.copy(s); place.updateMatrixWorld(true); }
    }
    const snapBones = () => { const b = []; S.root.traverse(o => { b.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]); }); return b; };
    const putBones = b => { b.forEach(x => { x[0].position.copy(x[1]); x[0].quaternion.copy(x[2]); x[0].scale.copy(x[3]); }); place.updateMatrixWorld(true); };

    const say = t => { if (t !== note) { note = t; $('fxlInfo').textContent = t; } };
    const fxFile = () => (override && override.root === S.root ? override.F : H.CF.fx);
    function dispose() {
      if (run) run.clear(); run = null; if (imp) imp.dispose(); imp = null; simK = -1; impDone.clear();
      if (S.root && typeof pbwFxHeld === 'function') pbwFxHeld(S.root, null);
    }
    // the body's height at rest, as FX Studio 3D measures it (skinned meshes only, placement and weapons left out)
    function measure() {
      if (hRoot === S.root) return; hRoot = S.root;
      const p = place.position.clone(), q = place.quaternion.clone(), s = place.scale.clone();
      place.position.set(0, 0, 0); place.quaternion.identity(); place.scale.set(1, 1, 1); place.updateMatrixWorld(true);
      const box = new THREE.Box3(); (S.skinned || []).forEach(m => box.expandByObject(m));
      const h = box.isEmpty() ? 1.8 : Math.max(0.5, box.max.y - box.min.y);
      hK = h / 1.8;   // rig metres per game metre
      const hips = S.bones.Hips;
      if (hips) { const rq = hips.parent; rq.updateWorldMatrix(true, false); hipRest = rq.localToWorld(hips.userData.restP ? hips.userData.restP.clone() : hips.position.clone()); }
      else hipRest = null;
      place.position.copy(p); place.quaternion.copy(q); place.scale.copy(s); place.updateMatrixWorld(true);
    }
    // placement group in game metres while fn runs
    function inGame(fn) {
      const p = place.position.clone(), s = place.scale.clone();
      place.scale.multiplyScalar(1 / hK); place.updateMatrixWorld(true);
      try { return fn(); } finally { place.position.copy(p); place.scale.copy(s); place.updateMatrixWorld(true); }
    }
    const boneMemo = {};
    let memoRoot = null;
    const bone = n => { if (memoRoot !== S.root) { memoRoot = S.root; for (const k in boneMemo) delete boneMemo[k]; }
      if (!(n in boneMemo) || (boneMemo[n] && !boneMemo[n].parent)) boneMemo[n] = S.bones[n] || S.root.getObjectByName(n) || null; return boneMemo[n]; };

    function actionName() { const c = S.clip || '', m = c.match(/^(.*)@(\d)$/); return m ? {name: m[1], form: +m[2]} : {name: c, form: 0}; }
    function timing() {
      const L = lock(), ms = Math.max(1, L ? L.ms : H.gameMs(S.clip)), t = (F.timing || {})[act] || {};
      const frames = Math.max(1, +t.frames || (L ? L.frames : H.frameCount(S.clips[S.clip])) || 1);
      return {ms, frames, fms: ms / frames};
    }
    function build() {
      dispose(); F = null;
      const file = fxFile(); if (!file || !S.clip) return;
      const a = actionName(); act = a.name;
      F = window.FXSETS ? FXSETS.view(file, a.form) : JSON.parse(JSON.stringify(file));
      if (window.STDACTS) STDACTS.fill(F);
      if (/@M$/.test(act) && !(F.effects || []).some(e => e.action === act)) act = act.slice(0, -2);
      const pal = (H.CF.ch && H.CF.ch.palette) || {};
      const L0 = lock(), anch = L0 ? L0.anchors : S.data.anchors || {};
      run = new FX3D.Runner({fx: F, palette: pal, anchors3d: Object.keys(anch).length ? anch : null, scene: fxScene,
        onHit: () => {}, onHitstop: () => {}, onShake: () => {}});
      const n = (F.effects || []).filter(e => e.action === act && e.enabled !== false).length;
      const sw = FX3D.swingCfg(((F.action_settings || {})[act] || {}).swing3d).on, L = impList().length, held = L0 ? ' (locked)' : '';
      const parts = [];
      if (n) parts.push(n + ' effect' + (n > 1 ? 's' : ''));
      if (sw) parts.push('weapon swing slash');
      if (L) parts.push(L + ' ground impact' + (L > 1 ? 's' : ''));
      hasFx = !!parts.length;
      say(parts.length ? act + ': ' + parts.join(' + ') + held : act + ' has no effects or swing slash in the FX file.');
    }
    const impList = () => { const a = F && (F.action_settings || {})[act]; return window.Impact3D && a && Array.isArray(a.impact3d) ? a.impact3d : []; };
    function impStep(k, feet, T) {
      const ms = k * TICK;
      impList().forEach((raw, i) => {
        const e = Impact3D.entry(raw); if (!e || !e.on || impDone.has(i) || ms < e.at_ms) return; impDone.add(i);
        if (!imp) imp = new Impact3D.System(fxScene, {pal: () => ({dust: 0xb7b2c8, dark: 0x5c5870, rock: 0x6e6a80})});
        let ax = T.x - feet.x, az = T.z - feet.z; const d = Math.hypot(ax, az) || 1; ax /= d; az /= d;
        let x = feet.x, z = feet.z; if (e.at === 'target') { x = T.x; z = T.z; } else if (e.at === 'mid') { x = (x + T.x) / 2; z = (z + T.z) / 2; } else if (e.at === 'front') { x += ax * .9; z += az * .9; }
        x += ax * e.ahead_m - az * e.side_m; z += az * e.ahead_m + ax * e.side_m;
        imp.spawn(e.kind, e.set, {x, y: 0, z}, {x: ax, z: az}, {seed: 1234 + i * 7919, t0: e.at_ms / 1000,
          col: new THREE.Color(((H.CF.ch || {}).palette || {}).body || '#8aa6ff').getHex()});
      });
    }
    const _h = new THREE.Vector3();
    function tickAt(k, t) {
      const clip = S.clips[S.clip], ms = k * TICK, L = lock();
      if (L) lockPose(L, ms); else { S.action.time = Math.min(ms / t.ms, 1) * clip.duration; S.mixer.update(0); }
      place.updateMatrixWorld(true);
      // feet follow the clip's hips over the ground (the game carries the body along its root motion)
      const feet = new THREE.Vector3(0, 0, 0);
      if (S.bones.Hips && hipRest) { S.bones.Hips.getWorldPosition(_h); const yaw = place.rotation.y, s = place.scale.x,
        rx = (hipRest.x * Math.cos(yaw) + hipRest.z * Math.sin(yaw)) * s, rz = (-hipRest.x * Math.sin(yaw) + hipRest.z * Math.cos(yaw)) * s;
        feet.x = _h.x - rx; feet.z = _h.z - rz;
        const rise = S.pbBody && S.pbBody.rise;   // rise clips: the lift carries the fighter up, as in the game (retarget.js rm.y)
        if (rise && rise.indexOf(S.clip) >= 0) feet.y = Math.max(0, _h.y - hipRest.y * s); }
      const T = new THREE.Vector3(0, 0, opt.dist);
      run.tick({you: true, centre: feet.clone().setY(feet.y + 0.9), feet: feet.clone(), facing: new THREE.Vector3(0, 0, 1), bone,
        target: {centre: T.clone().setY(0.9)}, enemies: [{centre: T.clone().setY(0.9), r: 0.45, ref: 'target', body: dummy}],
        action: ms < t.ms ? {key: actKey, name: act, frames: t.frames, frameMs: t.fms} : null, moving: false, gone: false,
        frame: Math.min(t.frames - 1, Math.floor(ms / t.fms)), groundY: 0});
      dummy.position.copy(T);
      impStep(k, feet, T);
      if (typeof pbwFxHeld === 'function') pbwFxHeld(S.root, run.lanes);
    }
    // run the FX up to tick k, then leave the model exactly as it was
    function simTo(k, t) {
      if (k === simK) return;
      const bones = snapBones();
      const time = S.action.time, paused = S.action.paused;
      S.action.paused = false;
      try {
        placed(lock(), () => inGame(() => { while (simK < k) { simK++; tickAt(simK, t); } }));
      } finally {
        S.action.time = time; S.mixer.update(0); S.action.paused = paused;
        putBones(bones);
      }
    }
    const restart = () => { if (run) run.reset(); if (imp) imp.clear(); impDone.clear(); actKey = {}; simK = -1; };
    // what a change of means the effects must be built again (checked 4 times a second; clip / model at once)
    function signature(now) {
      const L = lock();   // locked: nothing about the character counts any more
      const fast = (S.root ? S.root.uuid : '') + '|' + S.clip + '|' + (L ? 'lock' + L.id : S.clips[S.clip] ? S.clips[S.clip].uuid : '') + '|' + (override && override.root === S.root ? override.n : '');
      if (fast === fastSig && now - sigAt < 250) return sig;
      fastSig = fast; sigAt = now;
      const file = fxFile(), D0 = S.data || {};
      fileSig = file ? JSON.stringify(file) : '';
      if (L) return fast + '|' + fileSig + '|' + JSON.stringify([opt.dist, H.CF.ch && H.CF.ch.palette, D0.weapons]);
      return fast + '|' + fileSig + '|' + JSON.stringify([(D0.edits || {})[S.clip], D0.attach, D0.weapons, D0.anchors, D0.placement,
        S.clip ? H.gameMs(S.clip) : 0, S.clip && S.clips[S.clip] ? H.frameCount(S.clips[S.clip]) : 0, opt.dist, H.CF.ch && H.CF.ch.palette]);
    }
    function step() {   // bring the layer up to the frame on screen
      if (!opt.on || !S.root || !S.mixer || !S.action || !S.clips[S.clip]) {
        if (run) dispose(); sig = ''; $('fxlLock').checked = !!lock(); $('fxlLock').disabled = true;
        say(!opt.on ? 'Off.' : 'Open a model to see its effects.'); return false;
      }
      $('fxlLock').checked = !!lock(); $('fxlLock').disabled = !S.clips[S.clip];
      if (H.busy()) return !!run;   // mid-drag / library preview: keep what is shown
      const now = performance.now(), s = signature(now);
      if (!fxFile()) { if (run) dispose(); sig = s; say('No FX file yet: connect the characters folder (Character panel) or load the .fxkit.json below.'); return false; }
      measure();
      if (s !== sig) { sig = s; build(); actKey = {}; }
      if (!run) return false;
      const t = timing(), clip = S.clips[S.clip];
      // the playhead's moment on the action as it is now. Locked: the same moment of the effect; an action since made
      // shorter still runs through the whole locked effect
      const L = lock(), span = Math.max(1, H.gameMs(S.clip), L ? L.ms : 0);
      const k = Math.max(0, Math.round(Math.min(1, S.action.time / Math.max(1e-6, clip.duration)) * span / TICK));
      if (k < simK) {
        if (S.playing && k * TICK < 250) { actKey = {}; simK = -1; impDone.clear(); if (imp) imp.clear(); }   // looped: flying effects finish, as in the game
        else restart();
      }
      simTo(k, t);
      return true;
    }
    function fxPass() {
      const L = lock(), o = new THREE.Vector3(0, L ? L.pos.y : place.position.y, 0), r = H.renderer;
      fxCam.fov = H.camera.fov; fxCam.aspect = H.camera.aspect; fxCam.zoom = H.camera.zoom;
      fxCam.near = H.camera.near / hK; fxCam.far = H.camera.far / hK;
      fxCam.position.copy(H.camera.position).sub(o).multiplyScalar(1 / hK).add(o);
      fxCam.quaternion.copy(H.camera.quaternion); fxCam.updateProjectionMatrix(); fxCam.updateMatrixWorld(true);
      const bones = L ? snapBones() : null;
      try { placed(L, () => inGame(() => { if (L) { lockPose(L, simK * TICK); place.updateMatrixWorld(true); } run.draw(fxCam, r.domElement.height); })); }
      finally { if (bones) putBones(bones); }
      if (imp) imp.setTime(simK * TICK / 1000);
      const enc = r.outputEncoding, auto = r.autoClear;
      r.outputEncoding = THREE.LinearEncoding; r.autoClear = false;
      try { r.render(fxScene, fxCam); } finally { r.outputEncoding = enc; r.autoClear = auto; }
    }
    // draw = the frame: the body's own render, then the layer
    function draw(renderBody) {
      let live = false;
      try { live = step(); } catch (e) { if (String(e) !== lastErr) { lastErr = String(e); console.error('effects layer', e); } say('Effects layer error: ' + e.message); dispose(); }
      const a = live ? 1 - opt.t / 100 : 0, mix = a > 0 && a < 1;
      // glows are made for the game's dark arena: on the pale stage they wash out to white
      const dark = live && opt.dark && hasFx && !!H.scene.background, bg = H.scene.background;
      $('stage').classList.toggle('fxdark', dark);
      if (dark) H.scene.background = night;
      try { frame(renderBody, a, mix); } finally { H.scene.background = bg; }
    }
    const night = new THREE.Color(0x141824);
    function frame(renderBody, a, mix) {
      renderBody();
      if (a > 0) {
        try { fxPass(); } catch (e) { if (String(e) !== lastErr) { lastErr = String(e); console.error('effects layer', e); } }
      }
      cover.style.display = mix ? '' : 'none';
      if (mix) {   // cover = body + effects at the layer's opacity, over the body alone
        const c = H.renderer.domElement;
        if (cover.width !== c.width || cover.height !== c.height) { cover.width = c.width; cover.height = c.height; }
        cg.clearRect(0, 0, cover.width, cover.height); cg.drawImage(c, 0, 0);
        cover.style.opacity = a;
        renderBody();
      }
    }
    // controls
    $('fxlLock').onchange = function () { setLock(this.checked); sig = ''; this.blur(); };
    $('fxlOn').checked = !!opt.on; $('fxlT').value = opt.t; $('fxlDist').value = opt.dist;
    const show = () => { $('fxlTOut').textContent = Math.round(opt.t) + ' %'; };
    show();
    $('fxlOn').onchange = function () { opt.on = this.checked; sig = ''; save(); };
    $('fxlDark').checked = !!opt.dark;
    $('fxlDark').onchange = function () { opt.dark = this.checked; save(); };
    $('fxlT').oninput = function () { opt.t = +this.value; show(); save(); };
    $('fxlDist').onchange = function () { opt.dist = Math.max(0.5, Math.min(30, +this.value || 2.4)); this.value = opt.dist; save(); };
    $('fxlLoad').onclick = () => $('fxlFile').click();
    let loads = 0;
    $('fxlFile').onchange = function () {
      const f = this.files[0]; this.value = ''; if (!f) return;
      if (!S.root) { say('Open a model first.'); return; }
      f.text().then(x => { const j = JSON.parse(x); if (!j || !Array.isArray(j.effects) && !j.action_settings) throw new Error('not an FX file');
        override = {root: S.root, F: j, n: ++loads}; opt.on = true; $('fxlOn').checked = true; }).catch(e => say('Could not read ' + f.name + ': ' + e.message));
    };
    return {draw, setLock, state: () => ({run, imp, simK, act, F, hK, fxScene})};
  }
  G.RFFX = {init};
})(window);
