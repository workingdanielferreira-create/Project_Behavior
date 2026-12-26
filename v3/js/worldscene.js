'use strict';
/* worldscene.js: World Studio 3D's section "Scenes" (scenes of Interaction Studio 3D, characters/scenes/<Scene>.glb).
   The picked scene plays on the planet with all its characters, on the same flat ring Interaction Studio 3D shows, while
   the world is edited around it. What is edited here is WHERE it stands: click the ground, turn it, "Save place" writes
   the spot into the scene file (pb_scene.spot, nothing else in the file changes) and Interaction Studio 3D shows the
   scene there. Uses the page's own globals (S, world, scene, cam, ctl, $, esc, status). */
window.WScene = (() => {
  const W = {list: [], path: '', play: null, t: 0, run: true, spot: null, saved: 'null', pick: false, busy: 0, ring: null, el: null};
  const gd = new Uint8Array([60, 60, 60, 255, 140, 140, 140, 255, 255, 255, 255, 255]), grad = new THREE.DataTexture(gd, 3, 1, THREE.RGBAFormat); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  async function load(path) { if (S.dir) try { let h = S.dir; const p = path.split('/'); for (let i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i]); return await (await (await h.getFileHandle(p[p.length - 1])).getFile()).arrayBuffer(); } catch (e) {}
    for (const u of ['../../characters/', '../characters/']) { try { const r = await fetch(u + path); if (r.ok) return await r.arrayBuffer(); } catch (e) {} } return null; }
  pbwMeshSource = id => load('weapons3d/' + id + '.glb');
  const nice = p => p.split('/').pop().replace(/\.glb$/i, '').replace(/_/g, ' '), dirty = () => !!W.play && JSON.stringify(W.spot) !== W.saved;
  async function scan() { const L = []; try { const d = await S.dir.getDirectoryHandle('scenes'); for await (const [n, e] of d.entries()) if (e.kind === 'file' && /\.glb$/i.test(n)) L.push('scenes/' + n); } catch (e) {} W.list = L.sort(); draw();
    const f = PBEditIn.take('file'); if (/^scenes\//i.test(f)) open(f); }

  /* ---------------------------------------------------------------- the panel section (kept when the settings are redrawn) */
  const el = W.el = document.createElement('details'); el.dataset.id = 'scenes'; el.open = true;
  el.innerHTML = '<summary><span class="dot" aria-hidden="true"></span>Scenes<span class="chev" aria-hidden="true">›</span></summary><div class="sec"><p class="help">Play a scene from Interaction Studio 3D on this planet and pick where it stands.</p>' +
    '<div class="f"><div class="row"><label for="wsSel">Scene</label><select id="wsSel"></select></div></div><div id="wsOn" hidden style="display:contents">' +
    '<div class="f"><div class="row"><button type="button" id="wsPlay">Pause</button><input type="range" id="wsTime" min="0" max="1" step=".001" value="0" aria-label="Moment of the scene"><span id="wsT" style="font-family:var(--mono);font-size:12px"></span></div></div>' +
    '<div class="f"><div class="row"><button type="button" id="wsPick" aria-pressed="false" title="Then click the ground: the scene moves there">Click to place</button><button type="button" id="wsHome" title="Back to the spot where fights start">Start spot</button></div></div>' +
    '<div class="f"><div class="row"><label for="wsYawN">Turn (deg)</label></div><div class="row"><input type="range" id="wsYaw" min="-180" max="180" step="1" aria-label="Turn"><input type="number" id="wsYawN" step="1"></div></div>' +
    '<div class="f"><div class="row"><button type="button" id="wsSave">Save place</button></div><div class="help" id="wsNote"></div></div></div></div>';
  const q = id => el.querySelector('#' + id);
  function draw() { const on = !!W.play; q('wsSel').innerHTML = '<option value="">' + (W.list.length ? '(none)' : S.dir ? 'No scenes saved yet' : 'Pick the characters folder first') + '</option>' + W.list.map(p => '<option value="' + esc(p) + '">' + esc(nice(p)) + '</option>').join(''); q('wsSel').value = W.path; q('wsSel').disabled = !W.list.length;
    q('wsOn').hidden = !on; q('wsOn').style.display = on ? 'contents' : 'none'; el.querySelector('.dot').className = 'dot' + (on ? ' on' : ''); if (!on) return; const y = (W.spot || {}).yaw || 0; q('wsYaw').value = q('wsYawN').value = y; q('wsPlay').textContent = W.run ? 'Pause' : 'Play'; q('wsPick').setAttribute('aria-pressed', W.pick); q('wsSave').disabled = !dirty();
    q('wsNote').textContent = dirty() ? 'The new place is not saved yet.' : W.spot ? 'Interaction Studio 3D shows the scene on this spot too.' : 'It stands where fights start.'; if (W.spot && !S.cfg.planet.seed) q('wsNote').textContent += ' World seed is 0 (a new planet every time): set a seed so the same surroundings stay around it.'; }
  function mount() { $('side').prepend(el); draw(); }

  /* ---------------------------------------------------------------- open, place, play */
  function close() { if (!W.play) return; W.play.dispose(); W.play = null; W.path = ''; W.pick = false; if (W.ring) W.ring.visible = false; if (figs) figs.g.visible = true; world.A.set(0, 0, 0); world.Q.identity(); world._place(); }
  async function open(path) { const n = ++W.busy; if (dirty() && await PBSync.ask('The new place of ' + nice(W.path) + ' is not saved. Leave it?', ['Leave without saving', 'Stay']) !== 0) { draw(); return; }
    close(); if (!path) { draw(); setView(S.view); status('Scene closed.'); return; } status('Building ' + nice(path) + '…'); W.path = path; const buf = await load(path); if (n !== W.busy) return; if (!buf) { W.path = ''; draw(); status('Could not read characters/' + path + '.', true); return; }
    try { const P = await ScenePlay.open(buf, load, grad); if (n !== W.busy) { P.dispose(); return; } W.play = P; W.spot = P.doc.spot || null; W.saved = JSON.stringify(W.spot); W.t = 0; W.run = true; scene.add(P.root); if (!W.ring) scene.add(W.ring = ScenePlay.ring(grad)); W.ring.visible = true; placed(); look(); draw(); PBSync.seen();
      status(P.bad.length ? P.bad.join(' · ') : 'Playing ' + nice(path) + ' on the planet.', P.bad.length > 0); }
    catch (e) { console.error(e); W.path = ''; draw(); status('Could not open ' + nice(path) + ': ' + e.message, true); } }
  /* the planet turned so the scene's spot is on top, under the ring */
  function placed() { if (!W.play || !world) return; if (figs) figs.g.visible = false; ScenePlay.standAt(world, W.spot); }
  function look() { if (S.view === 'detail' || S.view === 'pov') setView('ground'); const m = new THREE.Vector3(), v = new THREE.Vector3(); W.play.cast.forEach(c => m.add(c.ch.bones.Hips.getWorldPosition(v))); m.multiplyScalar(1 / Math.max(1, W.play.cast.length)); S.spin = false; $('vSpin').setAttribute('aria-pressed', false); ctl.minDistance = 1.5; ctl.maxDistance = Infinity; ctl.target.set(m.x, .9, m.z); const a = W.play.doc.actors, y = a.length > 1 ? Math.atan2(a[1].x - a[0].x, a[1].z - a[0].z) + Math.PI / 2 : 0; cam.position.set(m.x + Math.sin(y) * 7, 2.4, m.z + Math.cos(y) * 7); ctl.update(); }
  function move(spot) { W.spot = spot; placed(); draw(); }
  function click(u) { if (!W.play || !W.pick) return false; W.pick = false; move({u: u.toArray().map(x => +x.toFixed(5)), yaw: (W.spot || {}).yaw || 0}); look(); draw(); status('Scene moved there. Save place keeps it.'); return true; }
  function frame(dt, paint) { const P = W.play; if (W.run) { W.t += dt; if (W.t > P.dur) W.t = 0; } P.show(W.t, W.run ? dt : 0); if (document.activeElement !== q('wsTime') || W.run) q('wsTime').value = W.t / P.dur; q('wsT').textContent = W.t.toFixed(2) + ' s'; P.draw(paint); }
  async function save() { if (!W.play) return true; const name = W.path.split('/').pop(); PBSync.hold(); try { const buf = await load(W.path); if (!buf) throw new Error('the scene file is gone'); const out = ScenePlay.withSpot(buf, W.spot), h = await S.dir.getDirectoryHandle('scenes'); try { await PBSafe.backupFile(h, name); } catch (e) {} const w = await (await h.getFileHandle(name)).createWritable(); await w.write(out); await w.close(); W.saved = JSON.stringify(W.spot); draw(); status('Saved the place of ' + nice(W.path) + ' in characters/' + W.path + '.'); return true; }
    catch (e) { console.error(e); status('Could not save the place: ' + e.message, true); return false; } finally { await PBSync.release(); } }
  q('wsSel').onchange = () => open(q('wsSel').value); q('wsPlay').onclick = () => { W.run = !W.run; draw(); }; q('wsTime').oninput = () => { W.run = false; W.t = +q('wsTime').value * W.play.dur; draw(); };
  q('wsPick').onclick = () => { W.pick = !W.pick; draw(); if (W.pick) status('Click the ground where the scene should stand.'); }; q('wsHome').onclick = () => { move((W.spot || {}).yaw ? {u: [0, 1, 0], yaw: W.spot.yaw} : null); look(); };
  const turn = v => { v = +v; if (v !== v) return; const u = (W.spot || {}).u || [0, 1, 0]; move(v || W.spot && (u[0] || u[2]) ? {u, yaw: v} : null); }; q('wsYaw').oninput = () => turn(q('wsYaw').value); q('wsYawN').onchange = () => turn(q('wsYawN').value); q('wsSave').onclick = save;
  /* scenes and bodies saved in another studio show up here */
  PBSync.watch({dir: () => S.dir, files: () => W.play ? [W.path].concat(Object.keys(C3D_TPL).flatMap(f => [f, f.replace(/\.glb$/i, '.rig.json')]), W.play.doc.actors.filter(a => a.src.kind === 'char').map(a => a.src.id + '/' + a.src.id + '.char3d.json')) : [],
    onChange: async ch => { ch.forEach(f => { delete C3D_TPL[f.replace(/\.rig\.json$/i, '.glb')]; }); const p = W.path, keep = dirty() ? W.spot : undefined, t = W.t, c = cam.position.clone(), g = ctl.target.clone(); W.saved = JSON.stringify(W.spot); await open(p); if (!W.play) return; if (keep !== undefined) move(keep); W.t = t; cam.position.copy(c); ctl.target.copy(g); status('Picked up ' + ch.map(PBSync.name).join(', ') + ': saved in another studio.'); }});
  const api = {W, mount, scan, open, placed, click, frame, save, dirty, on: () => !!W.play, file: () => W.path}; setTimeout(() => { mount(); if (S.dir) S.dir.queryPermission({mode: 'readwrite'}).then(p => { if (p === 'granted') scan(); }); }); return api;
})();
