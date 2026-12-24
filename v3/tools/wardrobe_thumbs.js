/* Pictures for Character Studio's wardrobe panel: node v3/tools/wardrobe_thumbs.js [part] [parts]
   Serve the repo first (python3 -m http.server 8765). Needs Playwright. Writes characters/bases/wardrobe/thumbs/<slot>__<Item>.webp */
const {chromium} = require('playwright'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..'), out = path.join(root, 'characters/bases/wardrobe/thumbs');
(async () => { fs.mkdirSync(out, {recursive: true}); const part = +(process.argv[2] || 0), parts = +(process.argv[3] || 1), only = process.argv[4];
  const items = JSON.parse(fs.readFileSync(path.join(root, 'characters/bases/wardrobe/wardrobe.json'))).items.filter(i => !only || new RegExp(only).test(i.file)).filter((_, k) => k % parts === part);
  const b = await chromium.launch({args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']}), p = await b.newPage({viewport: {width: 900, height: 600}}); p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8765/v3/tools/charstudio3d.html'); await p.waitForFunction('S.ch', null, {timeout: 60000});
  items.sort((x, y) => x.body.localeCompare(y.body)); let base = '';
  for (const i of items) { const want = i.body === 'Male' ? 'mannequin_male' : 'mannequin_female'; const u = await p.evaluate(async ([i, base]) => { window.requestAnimationFrame = () => 0;
      if (base) { const d = c3dDefault(); d.base = base; d.parts = {}; d.skin_tint = '#7d86a6'; S.pose = ''; S.d = c3dMerge(d); await rebuild(); }
      const old = JSON.parse(JSON.stringify(S.d)); S.d.parts = {[i.slot]: c3dPartDef(i.file)}; await syncFiles(old); apply(); if (mixer) await setPose(''); c3dRestPose(S.ch); S.ch.root.updateMatrixWorld(true);
      const st = c3dSwingSetup(S.ch.model); for (let k = 0; k < 60; k++) c3dSwingTick(st, 1 / 60, true); S.ch.root.updateMatrixWorld(true);
      const bx = new THREE.Box3(), k = S.ch.model.matrixWorld, m = S.ch.meshes.find(x => x.kind === 'part').mesh, a = m.geometry.attributes.position, v = new THREE.Vector3(); for (let j = 0; j < a.count; j++) bx.expandByPoint(v.fromBufferAttribute(a, j).applyMatrix4(m.bindMatrix).applyMatrix4(k));
      const c = bx.getCenter(new THREE.Vector3()), s = bx.getSize(new THREE.Vector3()), head = /^(hair|head|face|beard)$/.test(i.slot), hand = i.slot === 'torso' || i.slot === 'outer';
      let r = Math.max(s.y, hand ? Math.min(s.x, s.y * 1.05) : s.x) * .56; if (head) { r = Math.max(r, .17); if (i.slot !== 'hair') c.y = Math.max(c.y, 1.62); } c.x = 0; const yaw = i.slot === 'feet' ? .8 : head ? .45 : .3;
      renderer.setPixelRatio(1); renderer.setSize(384, 384, false); cam.fov = 24; cam.aspect = 1; cam.updateProjectionMatrix(); const D = r / Math.tan(12 * Math.PI / 180); cam.position.set(c.x + Math.sin(yaw) * D, c.y + D * (i.slot === 'feet' ? .35 : .06), c.z + Math.cos(yaw) * D); cam.lookAt(c); scene.background = new THREE.Color(0x2b3557); floor.visible = grid.visible = false; $('loading').hidden = true;
      renderer.render(scene, cam); const t = document.createElement('canvas'); t.width = t.height = 192; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cvs, 0, 0, 192, 192); return [t.toDataURL('image/webp', .82), S.ch.problems.join()]; }, [i, want === base ? '' : want]); base = want;
    if (u[1]) console.log(i.file, u[1]); fs.writeFileSync(path.join(out, i.slot + '__' + path.basename(i.file, '.glb') + '.webp'), Buffer.from(u[0].split(',')[1], 'base64')); }
  await b.close(); console.log('part', part, items.length, 'pictures'); })().catch(e => { console.error(e); process.exit(1); });
