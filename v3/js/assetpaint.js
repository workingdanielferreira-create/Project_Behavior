'use strict';
/* assetpaint.js: World Studio 3D's "Asset painter" (Daniel 2026-12-25), the page half of js/worldpaint.js.
   Works like Weight Studio's brush, but it paints environment assets: pick an asset (every one World Studio knows:
   land shapes, regions, every tree / rock / column / prop / building of every art theme, any kit model, ground cover,
   the eraser), switch Paint on and click / drag over the planet. Things land on the spot at once; land, regions and
   erased land are rebuilt when the stroke ends. Paint over a generated world (its seed is fixed on the first stroke, so
   the same world stays under the paint), or start from a Blank planet. Save planet keeps the whole world as
   characters/planets/<name>.planet.json and lists it under "My planets" in the Planet preset menu, so it can be picked
   for the battles (it becomes world3d.json, which the game reads).
   Mouse (Paint on): left = paint, right drag = turn the view, wheel = zoom. Keys: P = Paint on / off, [ ] = brush size,
   Ctrl+Z / Ctrl+Y = undo / redo. Uses the page's globals (S, world, scene, cam, cvs, ctl, $, esc, status, rebuild,
   buildPanel, autoOn, autoSave, asT, setView). */
window.APaint = (() => {
  const WP = WorldPaint, LS_SET = 'pbWorld3dPaintSet', LS_MINE = 'pbWorld3dPlanets';
  const A = {on: false, id: 'tree:round', q: '', set: {}, hist: [], at: 0, down: null, stroke: 0, ghosts: [], planets: [], kit: '', busy: false,
    cov: {on: false, made: 'auto', arch: 0, thick: 0}};   // the Ground cover switch (js/cover3d.js)
  try { Object.assign(A.cov, JSON.parse(localStorage.getItem('pbWorld3dCover') || '{}') || {}); } catch (e) {}
  try { A.set = JSON.parse(localStorage.getItem(LS_SET) || '{}') || {}; } catch (e) {}
  try { const a = localStorage.getItem('pbWorld3dPaintAsset'); if (a && WP.def(a)) A.id = a; } catch (e) {}
  const pn = () => +$('showPlanet').value || 1, key = () => 'p' + pn();
  const list = () => { const P = S.cfg.paint = S.cfg.paint || {}; return P[key()] = P[key()] || []; };
  const D = () => WP.def(A.id) || WP.def('tree:round');
  // the brush settings of the picked asset (remembered per asset)
  const B = () => { const d = D(), s = A.set[d.id] || {};
    return {r: s.r != null ? s.r : d.r || 4, n: s.n != null ? s.n : d.n || 1, s: s.s != null ? s.s : 100, j: s.j != null ? s.j : 20, h: s.h != null ? s.h : d.h || 0, turn: s.turn || (d.sculpt ? 'stroke' : 'random'),
      dp: s.dp != null ? s.dp : d.dp || 0, c: s.c != null ? s.c : d.ceil || 4.5, sl: s.sl != null ? s.sl : 28, len: s.len != null ? s.len : d.len || 16, end: s.end || 'closed', g: s.g || 'yes', q: s.q || 'dry',   // caves (js/cave3d.js), running water (js/flow3d.js)
      fm: s.fm || 'straight', f: s.f || 'round', p: s.p || (d.water ? 'flat' : 'soft'), w: s.w != null ? s.w : 100, po: s.po != null ? s.po : d.w0 || .25, eg: s.eg != null ? s.eg : 100, wr: s.wr != null ? s.wr : 100, ed: s.ed != null ? s.ed : 100}; };   // po: metres of water a pour lays over the brush (js/fill3d.js)
  function setB(k, v) { const d = D(), s = A.set[d.id] = A.set[d.id] || {}; s[k] = v; try { localStorage.setItem(LS_SET, JSON.stringify(A.set)); } catch (e) {} }

  /* ---------------------------------------------------------------- the panel section */
  // its own panel left of the preview (Daniel 2026-12-26: "separate to the standard menu"), tiles with a picture of each asset
  const css = document.createElement('style'); css.textContent = `
    .app.ap-open { grid-template-columns: var(--apW, 360px) minmax(0, 1fr) var(--sideW, 400px); }
    @media (max-width: 960px) { .app.ap-open { grid-template-columns: minmax(0, 1fr); } }
    #apSec { display: flex; flex-direction: column; min-height: 0; }
    #apSec .aphead { display: flex; align-items: center; gap: 8px; padding: 10px 12px 8px; border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--panel); z-index: 2; }
    #apSec .aphead h2 { font-family: var(--display); font-size: 16px; margin: 0; flex: 1; }
    #apSec .sec { padding: 10px 12px 12px; }
    #apSec .aptabs { display: flex; flex-wrap: wrap; gap: 4px; }
    #apSec .aptabs button { min-height: 24px; padding: 1px 8px; font-size: 11.5px; border-radius: 999px; }
    #apSec .aplist { max-height: 62vh; overflow: auto; border: 1px solid var(--line); border-radius: 8px; padding: 6px; background: var(--bg); }
    #apSec .aplist h4 { margin: 10px 2px 6px; font-size: 11px; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); font-weight: 600; }
    #apSec .aplist h4:first-child { margin-top: 2px; }
    #apSec .apsz { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); margin: 6px 0 2px; }
    #apSec .apsz input { flex: 1; min-width: 0; } #apSec .apsz output { width: 44px; text-align: right; font-variant-numeric: tabular-nums; }
    #apSec .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(var(--apIc, 64px) + 12px), 1fr)); gap: 6px; }
    #apSec .tile { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px 4px 6px; min-height: 0; border-radius: 8px; background: var(--panel); text-align: center; }
    #apSec .tile[aria-pressed="true"] { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent) inset; }
    #apSec .tile .pic { width: var(--apIc, 64px); height: var(--apIc, 64px); border-radius: 6px; background: radial-gradient(circle at 50% 40%, #3a4566, #1c2236); display: grid; place-items: center; overflow: hidden; }
    #apSec .tile .pic img { width: var(--apIc, 64px); height: var(--apIc, 64px); opacity: 0; transition: opacity .2s; }
    #apSec .tile .pic img.on { opacity: 1; }
    #apSec .tile .pic span { position: absolute; font-size: calc(var(--apIc, 64px) * .34); font-weight: 700; color: #6d7894; }
    #apSec .tile .pic img.on + span { display: none; }
    #apSec .tile .nm { font-size: 11px; line-height: 1.2; max-height: 2.4em; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-word; }
    #apSec .tile.wait .nm { color: var(--muted); }
    #apSec .tile.artwait .pic::after { content: ''; position: absolute; right: 4px; bottom: 4px; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--accent); border-right-color: transparent; animation: apSpin .8s linear infinite; }
    #apSec .tile.artfail .pic::after { content: '!'; position: absolute; right: 4px; bottom: 3px; font-size: 11px; font-weight: 700; color: #ff8a8a; }
    @keyframes apSpin { to { transform: rotate(360deg); } }
    #apSec .apnote { font-size: 12px; color: var(--muted); line-height: 1.4; }
    #apSec .apnote b { color: var(--fg); font-weight: 600; }
    #apSec input[type=search] { font: inherit; font-size: 13px; color: var(--fg); background: var(--bg); border: 1px solid var(--line); border-radius: 7px; padding: 6px 9px; flex: 1; min-width: 0; }
    #apSec .row.wrap { flex-wrap: wrap; }
    #apSec .apcov { border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; }
    #apSec .apcov.on { border-color: var(--accent); }
    #apOn[aria-pressed="true"], #vPaint[aria-pressed="true"], #apCov[aria-pressed="true"], #vCover[aria-pressed="true"] { background: var(--accent); color: #0b1020; border-color: var(--accent); font-weight: 600; }`;
  document.head.appendChild(css);
  const el = document.createElement('aside'); el.id = 'apSec'; el.className = 'side'; el.setAttribute('aria-label', 'Asset painter');
  el.innerHTML = '<div class="aphead"><h2>Asset painter</h2><button type="button" id="apOn" aria-pressed="false">Paint</button><button type="button" id="apClose" title="Hide the Asset painter (the Assets button over the preview brings it back)" aria-label="Hide the Asset painter">✕</button></div><div class="sec">' +
    '<p class="help">Pick an asset, switch <b>Paint</b> on and click or drag over the planet. Left = paint · right drag = turn the view · wheel = zoom · middle drag or Space + drag = slide (Detail view) · <kbd>F</kbd> go in close · <kbd>P</kbd> paint on / off · <kbd>G</kbd> Ground cover on / off · <kbd>[</kbd> <kbd>]</kbd> brush size · <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo. Works on any planet of the preview (menu over it).</p>' +
    '<div class="f"><div class="row wrap"><button type="button" id="apUndo" title="Undo the last stroke (Ctrl+Z)">Undo</button><button type="button" id="apRedo" title="Redo (Ctrl+Y)">Redo</button>' +
    '<button type="button" id="apClear" title="Take everything painted on this planet away">Clear painting</button></div></div>' +
    '<div class="f"><div class="row wrap"><button type="button" id="apBlank" title="Start from scratch: a bare planet (no generated mountains, trees, rocks, buildings, grass or regions; sky, gravity and the rules stay) to paint on">Blank planet</button>' +
    '<button type="button" id="apSave" class="primary" title="Keep this whole world (all its planets, settings and painting) as characters/planets/<name>.planet.json; it is listed under My planets in the Planet preset menu">Save planet…</button><button type="button" id="apBack" title="Bring back the world you had before you last opened a saved planet, made a blank one or put all settings back to defaults">Restore backup</button></div></div>' +
    '<div class="f apcov" id="apCovBox"><div class="row wrap"><button type="button" id="apCov" aria-pressed="false" title="Ground cover: whatever you paint is laid over holes, lakes, gorges and gaps instead of into them (G)">Ground cover</button><span class="apnote" id="apCovNote" style="flex:1"></span></div>' +
    '<div id="apCovSet" hidden><div class="row"><label for="apCm">Made of</label><select id="apCm"><option value="auto">Suits the asset</option><option value="ground">Ground</option><option value="wood">Wood</option><option value="stone">Stone</option></select></div>' +
    '<div class="row"><label for="apCa">Arch (m, 0 = straight)</label></div><div class="row"><input type="range" id="apCas" min="0" max="10" step="0.25" aria-label="Arch (m)"><input type="number" id="apCa" step="0.25"></div>' +
    '<div class="row"><label for="apCt">Thickness (m, 0 = automatic)</label></div><div class="row"><input type="range" id="apCts" min="0" max="4" step="0.1" aria-label="Thickness (m)"><input type="number" id="apCt" step="0.1"></div></div></div>' +
    '<div class="f"><div class="row"><input type="search" id="apQ" placeholder="Find an asset…" aria-label="Find an asset"></div><label class="row apsz" title="Size of the asset pictures (remembered)">Icon size <input type="range" id="apIcon" min="40" max="160" step="4" aria-label="Icon size"> <output id="apIconV"></output></label><div class="aptabs" id="apTabs" role="tablist" aria-label="Asset groups"></div><div class="aplist" id="apList" aria-label="Assets"></div></div>' +
    '<div class="f" id="apModel" hidden><div class="row"><label for="apKit">Art kit</label><select id="apKit"></select></div><div class="row"><label for="apName">Model</label><select id="apName"></select></div></div>' +
    '<div class="apnote" id="apNow"></div>' +
    '<div class="f"><div class="row"><label for="apR" id="apRl">Brush radius (m)</label></div><div class="row"><input type="range" id="apRs" min="0.5" max="80" step="0.5" aria-label="Brush radius (m)"><input type="number" id="apR" step="0.5"></div></div>' +
    '<div class="f" id="apNf"><div class="row"><label for="apN" id="apNl">Per dab</label></div><div class="row"><input type="range" id="apNs" min="1" max="40" step="1" aria-label="How many per dab"><input type="number" id="apN" step="1"></div></div>' +
    '<div class="f" id="apEgf"><div class="row"><label for="apEg">Soft edge (%)</label></div><div class="row"><input type="range" id="apEgs" min="0" max="300" step="5" aria-label="Soft edge (%)"><input type="number" id="apEg" step="5"></div></div>' +
    '<div class="f" id="apWrf"><div class="row"><label for="apWr" title="How much of the ground shows through. Past 200 a narrow path can break into patches.">Worn spots (%)</label></div><div class="row"><input type="range" id="apWrs" min="0" max="300" step="5" aria-label="Worn spots (%)"><input type="number" id="apWr" step="5"></div></div>' +
    '<div class="f" id="apEdf"><div class="row"><label for="apEd">Grass & stones along the edge (%)</label></div><div class="row"><input type="range" id="apEds" min="0" max="400" step="5" aria-label="Grass & stones along the edge (%)"><input type="number" id="apEd" step="5"></div></div>' +
    '<div class="f" id="apSf"><div class="row"><label for="apS" id="apSl">Size (%)</label></div><div class="row"><input type="range" id="apSs" min="20" max="400" step="5" aria-label="Size (%)"><input type="number" id="apS" step="5"></div></div>' +
    '<div class="f" id="apJf"><div class="row"><label for="apJ">Size spread (%)</label></div><div class="row"><input type="range" id="apJs" min="0" max="80" step="5" aria-label="Size spread (%)"><input type="number" id="apJ" step="5"></div></div>' +
    '<div class="f" id="apHf"><div class="row"><label for="apH" id="apHl">Height (m)</label></div><div class="row"><input type="range" id="apHs" min="-40" max="80" step="0.5" aria-label="Height (m)"><input type="number" id="apH" step="0.5"></div></div>' +
    '<div class="f" id="apShf"><div class="row"><label for="apSh">Brush shape</label><select id="apSh"></select></div><div class="row"><label for="apPf">Sides</label><select id="apPf"><option value="soft">Soft (rounded)</option><option value="flat">Flat (steep walls, flat floor / top)</option><option value="cone">Cone (pointed)</option></select></div></div>' +
    '<div class="f" id="apWf"><div class="row"><label for="apW">Water level (%)</label></div><div class="row"><input type="range" id="apWs" min="10" max="100" step="5" aria-label="Water level (%)"><input type="number" id="apW" step="5"></div></div>' +
    '<div class="f" id="apPof"><div class="row"><label for="apPo">Water per pour (m over the brush)</label></div><div class="row"><input type="range" id="apPos" min="0.05" max="3" step="0.05" aria-label="Water per pour (m over the brush)"><input type="number" id="apPo" step="0.05"></div></div>' +
    '<div class="f" id="apQf"><div class="row"><label for="apQs">When its bank opens</label><select id="apQs"><option value="dry">Runs dry (only this water)</option><option value="spring">Keeps flowing (a spring)</option></select></div></div>' +
    '<div class="f" id="apDpf"><div class="row"><label for="apDp">Depth under the start (m)</label></div><div class="row"><input type="range" id="apDps" min="0" max="60" step="0.5" aria-label="Depth under the start (m)"><input type="number" id="apDp" step="0.5"></div></div>' +
    '<div class="f" id="apCf"><div class="row"><label for="apC">Ceiling height (m)</label></div><div class="row"><input type="range" id="apCs" min="2.5" max="20" step="0.5" aria-label="Ceiling height (m)"><input type="number" id="apC" step="0.5"></div></div>' +
    '<div class="f" id="apSof"><div class="row"><label for="apSo">Ramp slope (deg)</label></div><div class="row"><input type="range" id="apSos" min="5" max="50" step="1" aria-label="Ramp slope (deg)"><input type="number" id="apSo" step="1"></div></div>' +
    '<div class="f" id="apLnf"><div class="row"><label for="apLn">Length of a click (m)</label></div><div class="row"><input type="range" id="apLns" min="4" max="120" step="1" aria-label="Length of a click (m)"><input type="number" id="apLn" step="1"></div></div>' +
    '<div class="f" id="apEf"><div class="row"><label for="apE">Far end</label><select id="apE"><option value="closed">Ends in the rock</option><option value="out">Comes back up to the surface</option></select></div></div>' +
    '<div class="f" id="apGf"><div class="row"><label for="apG">Crystals and rocks inside</label><select id="apG"><option value="yes">Yes</option><option value="no">No, bare rock</option></select></div></div>' +
    '<div class="f" id="apFmf"><div class="row"><label for="apFm">Run shape</label><select id="apFm"><option value="straight">Straight runs, corners where you turn</option><option value="curve">Follow the drag (curves)</option></select></div></div>' +
    '<div class="f" id="apTf"><div class="row"><label for="apT">Turn</label><select id="apT"><option value="random">Random</option><option value="stroke">Face along the drag</option></select></div></div>' +
    '<div class="apnote" id="apCount"></div></div>';
  const q = id => el.querySelector('#' + id);
  // the panel sits left of the preview, its own column (shown / hidden with the Assets button, remembered)
  let open = innerWidth > 960; try { const v = localStorage.getItem('pbWorld3dPaintOpen'); if (v != null) open = v !== '0'; } catch (e) {}
  function show(v, keep) { open = !!v; if (!keep) try { localStorage.setItem('pbWorld3dPaintOpen', open ? '1' : '0'); } catch (e) {} el.hidden = !open; document.querySelector('.app').classList.toggle('ap-open', open);
    const b = $('vAssets'); if (b) b.setAttribute('aria-pressed', open); if (open) AIcons.watch(q('apList')); }
  function mount() { if (!el.parentNode) { document.querySelector('.stage').before(el); show(open, true); } drawAll(); }
  q('apClose').onclick = () => show(false);

  A.tab = ''; try { A.tab = localStorage.getItem('pbWorld3dPaintTab') || ''; } catch (e) {}
  function drawList() { const Q = A.q.trim().toLowerCase(), cat = WP.catalog(); let h = '';
    const groups = WP.GROUPS.filter(g => cat.some(o => o.group === g && !o.hidden)); if (A.tab && !groups.includes(A.tab)) A.tab = '';
    q('apTabs').innerHTML = ['', ...groups].map(g => '<button type="button" role="tab" data-tab="' + esc(g) + '" aria-selected="' + (g === A.tab) + '" aria-pressed="' + (g === A.tab) + '">' + esc(g || 'All') + '</button>').join('');
    for (const g of groups) { if (A.tab && g !== A.tab && !Q) continue; const L = cat.filter(o => o.group === g && !o.hidden && (!Q || (o.label + ' ' + g + ' ' + (o.note || '') + ' ' + o.id).toLowerCase().includes(Q))); if (!L.length) continue;
      h += '<h4>' + esc(g) + '</h4><div class="tiles">' + L.map(o => { const wait = o.kits && !WP.kitsReady(o);
        return '<button type="button" class="tile' + (wait ? ' wait' : '') + '" data-ap="' + esc(o.id) + '" aria-pressed="' + (o.id === A.id || o.pick && /^model:/.test(A.id) && !WP.catalog().some(x => x.id === A.id)) + '"' +
          ' title="' + esc(o.label + ' · ' + (o.note || g) + (wait ? ' (its art loads when you paint it)' : '')) + '"><span class="pic" style="position:relative"><img alt="" data-icon="' + esc(o.id) + '"><span aria-hidden="true">' + esc(o.label.charAt(0)) + '</span></span><span class="nm">' + esc(o.label) + '</span></button>'; }).join('') + '</div>'; }
    q('apList').innerHTML = h || '<div class="apnote">Nothing matches.</div>'; if (open) AIcons.watch(q('apList')); }
  /* Icon size (Daniel 2026-12-26): 40..160 px, remembered in localStorage pbWorld3dPaintIcon. Pictures are drawn at 160 px. */
  const icon = v => { v = Math.max(40, Math.min(160, Math.round(+v || 64))); el.style.setProperty('--apIc', v + 'px'); q('apIcon').value = v; q('apIconV').textContent = v + ' px'; return v; };
  try { icon(localStorage.getItem('pbWorld3dPaintIcon') || 64); } catch (e) { icon(64); }
  q('apIcon').addEventListener('input', e => { const v = icon(e.target.value); try { localStorage.setItem('pbWorld3dPaintIcon', String(v)); } catch (x) {} });
  q('apTabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; A.tab = b.dataset.tab; try { localStorage.setItem('pbWorld3dPaintTab', A.tab); } catch (x) {} drawList(); q('apList').scrollTop = 0; });
  function drawBrush() { const d = D(), b = B(), kind = d.kind;
    const put = (id, v) => { q(id).value = v; q(id + 's').value = v; };
    put('apR', b.r); put('apN', b.n); put('apS', b.s); put('apJ', b.j); put('apH', b.h); put('apW', b.w); put('apDp', b.dp); put('apC', b.c); put('apSo', b.sl); put('apLn', b.len); put('apPo', b.po); put('apEg', b.eg); put('apWr', b.wr); put('apEd', b.ed); q('apE').value = b.end; q('apG').value = b.g; q('apQs').value = b.q; q('apT').value = b.turn; q('apFm').value = b.fm; q('apSh').value = b.f; q('apPf').value = b.p;
    const item = kind === 'item', cover = kind === 'cover', path = kind === 'path', fence = kind === 'fence', grow = kind === 'growth'; q('apFmf').hidden = !fence;
    q('apNf').hidden = !(item || cover || grow); q('apSf').hidden = !(item || cover || path || fence || grow); q('apJf').hidden = !(item || cover); q('apEgf').hidden = q('apWrf').hidden = q('apEdf').hidden = !path; q('apTf').hidden = !(item || d.sculpt);
    const cave = kind === 'cave', tun = cave && !d.room && !d.shaft; q('apQf').hidden = !d.run; q('apPof').hidden = kind !== 'fill'; drawCov(); q('apDpf').hidden = !cave; q('apCf').hidden = !cave || !!d.shaft; q('apSof').hidden = q('apLnf').hidden = q('apEf').hidden = !tun; q('apGf').hidden = !cave || !!d.shaft;
    q('apShf').hidden = !d.sculpt; q('apWf').hidden = !d.water; q('apSl').textContent = path ? 'Texture scale (%)' : 'Size (%)';
    q('apRl').textContent = cave && !d.room ? 'Brush radius (m) = half the width' : path ? 'Brush radius (m) = half the path width' : fence ? 'Joins other fences within (m)' : 'Brush radius (m)';
    q('apHf').hidden = !(kind === 'land' && !d.level || d.type === 'cave' || d.grow === 'vine');
    q('apHl').textContent = grow ? 'Climbs up to (m, 0 = stays low)' : d.type === 'cave' ? 'Mountain height (m)' : d.water ? 'Water depth (m)' : d.sculpt ? 'Height (+ raise) / depth (- dig) (m)' : d.h < 0 ? 'Depth (m, below 0 = down)' : 'Height (m)';
    q('apNl').textContent = grow ? 'Density (%)' : cover ? 'Pieces per dab' : 'Things per dab'; q('apNs').max = grow ? 200 : cover ? 200 : 40;
    q('apModel').hidden = !(d.pick || /^model:/.test(A.id) && !WP.catalog().some(x => x.id === A.id));
    const tip = {growth: d.grow === 'moss' ? 'Point at the ground, a rock, a trunk or a wall. Low density = patches.' : 'It grows where the brush goes. The eraser takes it off again.', fence: 'Drag = one joined run of pieces standing on the ground (each piece breaks on its own). Start or end on another fence to join it, end where you started to close it. A click = one piece.', fill: 'Hold the button or paint over it again for more water. The surface rises as you pour; the planet is rebuilt when you let go.', cave: 'The ground over it stays standing. The roofs turn see-through while this brush is on. The planet is rebuilt when the stroke ends.', land: 'Shapes the ground: the planet is rebuilt when the stroke ends.', path: 'Laid on the ground as you drag (no collisions). Loose ground (sand, gravel, leaves ...) grows together where strokes meet; bricks, slabs and planks follow a drag, and lie straight in a patch or a scribble.', region: 'One whole place per click (radius = the brush); drag to turn it' + (d.type === 'cave' ? ' (the cave mouth faces the drag)' : '') + '. Rebuilt when you let go.',
      item: 'Each thing lands where it fits (no piling on other solids).', cover: 'Small decoration, no collisions.', tool: 'Drag over what should go.'}[kind] || '';
    q('apNow').innerHTML = '<b>' + esc(d.label) + '</b> · ' + esc(d.group) + (d.note ? '<br>' + esc(d.note) : '') + '<br>' + esc(tip); syncRing(); }
  function drawCount() { const L = list(), by = {}; L.forEach(x => { const d = WP.def(x.a); const g = d ? d.group : '?'; by[g] = (by[g] || 0) + 1; });
    const parts = Object.entries(by).map(([g, n]) => esc(g) + ' ' + n);
    q('apCount').innerHTML = 'Planet ' + pn() + ': ' + (L.length ? L.length + ' dabs painted (' + parts.join(' · ') + ')' : 'nothing painted yet') + (S.cfg.planet.seed ? ' · world seed ' + S.cfg.planet.seed + ' (fixed)' : '');
    histOk(); q('apUndo').disabled = A.at <= 0; q('apRedo').disabled = A.at >= A.hist.length; }
  function drawAll() { drawList(); drawBrush(); drawCount(); drawModel(); q('apOn').setAttribute('aria-pressed', A.on); const v = $('vPaint'); if (v) v.setAttribute('aria-pressed', A.on); }
  // "Any model of any art kit": kit + model menus (the names come from the loaded kit)
  function drawModel() { if (q('apModel').hidden) return; const kits = Object.keys(EnvKits.FILES); if (!A.kit) A.kit = (/^model:([^:]+):/.exec(A.id) || [])[1] || 'vehicles';
    q('apKit').innerHTML = kits.map(k => '<option value="' + k + '"' + (k === A.kit ? ' selected' : '') + '>' + esc(k + ' (' + EnvKits.FILES[k] + ')') + '</option>').join('');
    const names = EnvKits.names ? EnvKits.names(A.kit) : [];
    if (!names.length) { q('apName').innerHTML = '<option value="">' + (EnvKits.state(A.kit) === -1 ? 'art not found' : 'loading the kit…') + '</option>'; if (EnvKits.state(A.kit) == null) EnvKits.loadKits([A.kit], () => drawModel()); return; }
    const cur = (/^model:[^:]+:(.+)$/.exec(A.id) || [])[1];
    q('apName').innerHTML = '<option value="">Pick a model…</option>' + names.map(n => '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join(''); }
  function pick(id) { A.id = id; try { localStorage.setItem('pbWorld3dPaintAsset', id); } catch (e) {} drawAll(); const d = D();
    if (d.kits && !WP.kitsReady(d) && typeof EnvKits !== 'undefined') EnvKits.loadKits(d.kits.filter(k => EnvKits.state(k) == null), () => drawList());
    if (!A.on) status('Picked ' + d.label + ': switch Paint on (P) and click / drag over the planet.'); }
  q('apList').addEventListener('click', e => { const b = e.target.closest('button[data-ap]'); if (!b) return; const d = WP.def(b.dataset.ap); if (d.pick) { A.id = 'model'; drawAll(); return; } pick(b.dataset.ap); });
  q('apQ').addEventListener('input', () => { A.q = q('apQ').value; drawList(); });
  q('apKit').onchange = () => { A.kit = q('apKit').value; drawModel(); };
  q('apName').onchange = () => { if (q('apName').value) pick('model:' + A.kit + ':' + q('apName').value); };
  q('apSh').innerHTML = World3D.SHAPES.map(n => '<option value="' + n + '">' + n.charAt(0).toUpperCase() + n.slice(1) + '</option>').join('');
  q('apSh').onchange = () => setB('f', q('apSh').value); q('apPf').onchange = () => setB('p', q('apPf').value);
  for (const [id, k] of [['apR', 'r'], ['apN', 'n'], ['apS', 's'], ['apJ', 'j'], ['apH', 'h'], ['apW', 'w'], ['apDp', 'dp'], ['apC', 'c'], ['apSo', 'sl'], ['apLn', 'len'], ['apPo', 'po'], ['apEg', 'eg'], ['apWr', 'wr'], ['apEd', 'ed']]) {
    const f = v => { v = parseFloat(v); if (!isFinite(v)) return; setB(k, v); q(id).value = v; q(id + 's').value = v; if (k === 'r') syncRing(); };
    q(id).addEventListener('input', () => f(q(id).value)); q(id + 's').addEventListener('input', () => f(q(id + 's').value)); }
  q('apT').onchange = () => setB('turn', q('apT').value); q('apFm').onchange = () => setB('fm', q('apFm').value); q('apE').onchange = () => setB('end', q('apE').value); q('apG').onchange = () => setB('g', q('apG').value); q('apQs').onchange = () => setB('q', q('apQs').value);
  /* Ground cover (Mr D 2026-12-26): a switch, not an asset. With it on, a stroke that crosses a hole, a lake, a gorge or a drop
     gets a cover from bank to bank (js/cover3d.js) and the picked asset is painted on that. Brushes that dig or pour have nothing to
     lay on top, so the switch leaves them alone. */
  const digs = (d, b) => d.kind === 'growth' || d.kind === 'tool' || d.kind === 'cave' || d.kind === 'fill' || d.lake || d.type === 'cave' || d.type === 'swamp' || d.kind === 'land' && !d.level && b.h < 0 || d.link === 'valley';
  const covers = () => A.cov.on && !digs(D(), B());
  function drawCov() { const on = A.cov.on, no = digs(D(), B()); q('apCov').setAttribute('aria-pressed', on); const v = $('vCover'); if (v) v.setAttribute('aria-pressed', on); q('apCovBox').classList.toggle('on', on); q('apCovSet').hidden = !on;
    q('apCm').value = A.cov.made; for (const [i, k] of [['apCa', 'arch'], ['apCt', 'thick']]) q(i).value = q(i + 's').value = A.cov[k];
    q('apCovNote').textContent = !on ? 'Off. On = anything you paint covers holes, lakes and gaps, or bridges two points.' : no ? D().label + (D().kind === 'growth' ? ' clings to what is there: it grows over covers you already laid.' : ' digs or fills, so there is nothing to cover. It paints as usual.') : 'On. Drag from one side to the other, or click in a gap: ' + D().label + ' goes across.'; }
  function setCov(k, v) { A.cov[k] = v; try { localStorage.setItem('pbWorld3dCover', JSON.stringify(A.cov)); } catch (e) {} drawCov(); if (k === 'on') status(v ? 'Ground cover on: what you paint is laid across holes, lakes and gaps. G = off.' : 'Ground cover off: things are painted on the ground as it is.'); }
  q('apCov').onclick = () => setCov('on', !A.cov.on); q('apCm').onchange = () => setCov('made', q('apCm').value);
  for (const [i, k] of [['apCa', 'arch'], ['apCt', 'thick']]) for (const e of [q(i), q(i + 's')]) e.addEventListener('input', () => { const v = parseFloat(e.value); if (isFinite(v)) { A.cov[k] = v; const o = e === q(i) ? q(i + 's') : q(i); o.value = v; try { localStorage.setItem('pbWorld3dCover', JSON.stringify(A.cov)); } catch (x) {} } });
  // what the cover is made of when it is left to the asset
  const madeOf = d => A.cov.made !== 'auto' ? A.cov.made : d.kind !== 'path' ? 'ground' : d.tex === 'boardwalk' || d.tex === 'woodchip' ? 'wood' : ['grass', 'sand', 'snow', 'mud', 'leaves', 'beaten', 'red_sand', 'cracked_mud', 'stony_dirt'].includes(d.tex) ? 'ground' : 'stone';
  // with a cave brush on, the roofs of the painted tunnels are see-through, so you see where they run
  setInterval(() => { if (!world || !world.cvFade) return; const dr = window.DetailCam ? DetailCam.roof() : null, see = dr != null ? dr : A.on && D().kind === 'cave' && S.view !== 'pov' ? .3 : 1; world.cvFade.value += (see - world.cvFade.value) * .35; }, 60);
  function setOn(v) { A.on = !!v; if (A.on) { S.spin = false; $('vSpin').setAttribute('aria-pressed', false); ctl.mouseButtons.RIGHT = THREE.MOUSE.ROTATE; status('Paint on: ' + D().label + ' · left = paint · right drag = turn the view' + (S.view === 'orbit' ? ' · F = go in close at the pointer' : S.view === 'detail' ? ' · middle drag or Space + drag = slide' : '') + ' · P = off.'); }
    else { ctl.mouseButtons.RIGHT = THREE.MOUSE.PAN; ring.visible = false; status('Paint off: drag turns the planet again, a click fires the picked test.'); } drawAll(); }
  q('apOn').onclick = () => setOn(!A.on);
  { const v = document.createElement('button'); v.type = 'button'; v.id = 'vPaint'; v.setAttribute('aria-pressed', 'false'); v.textContent = 'Paint';
    v.title = 'Asset painter: paint the asset picked in the Asset painter panel over the planet. P = on / off'; v.onclick = () => { setOn(!A.on); if (A.on) show(true); }; $('vDetail').before(v);
    const g = document.createElement('button'); g.type = 'button'; g.id = 'vCover'; g.textContent = 'Ground cover'; g.setAttribute('aria-pressed', A.cov.on); g.title = 'Ground cover: whatever you paint is laid across holes, lakes and gaps, or bridges two points. G = on / off'; g.onclick = () => { setCov('on', !A.cov.on); }; v.after(g);
    const a = document.createElement('button'); a.type = 'button'; a.id = 'vAssets'; a.textContent = 'Assets'; a.setAttribute('aria-pressed', 'false');
    a.title = 'Show / hide the Asset painter panel (left of the preview)'; a.onclick = () => show(!open); v.before(a); }

  /* ---------------------------------------------------------------- the brush ring */
  const ring = (() => { const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a))); }
    const g = new THREE.BufferGeometry().setFromPoints(pts), r = new THREE.Line(g, new THREE.LineBasicMaterial({color: 0xffffff, depthTest: false, transparent: true, opacity: .9}));
    const inner = new THREE.Line(g, new THREE.LineBasicMaterial({color: 0xffffff, depthTest: false, transparent: true, opacity: .35})); inner.scale.setScalar(.12); r.add(inner);
    r.renderOrder = inner.renderOrder = 40; r.visible = false; scene.add(r); return r; })();
  const KCOL = {land: 0xffc86b, region: 0x8aa6ff, item: 0x5fd39a, cover: 0xb6ff7a, tool: 0xff5f7a, path: 0xe0b070, fence: 0xff9d5c, cave: 0xc48cff, fill: 0x4db8ff, growth: 0x8fd16a};
  let hov = null, at = null;   // at = the pointer (client px)
  function syncRing() { if (!A.on || !hov) { ring.visible = false; return; } const c = world.root.position, n = hov.on ? hov.on.n : hov.p.clone().sub(c).normalize();
    ring.visible = true; ring.position.copy(hov.p).addScaledVector(n, .05); ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); ring.scale.setScalar(Math.max(.3, B().r)); ring.material.color.setHex(KCOL[D().kind] || 0xffffff); }
  const ray = new THREE.Raycaster(), m2 = new THREE.Vector2();
  function hit(e) { if (!world) return null; const r = cvs.getBoundingClientRect(); m2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(m2, cam);
    const h = ray.intersectObjects(window.DetailCam ? DetailCam.surfaces() : world.tops(), false)[0];
    if (D().kind === 'growth') { const g = Growth3D.aim(world, ray, h ? h.distance : Infinity); if (g) return {p: g.p, u: g.u, on: g}; }
    if (!h) return overSky(); world.root.updateMatrixWorld(true); return overGap({p: h.point.clone(), u: world.root.worldToLocal(h.point.clone()).normalize()}); }
  /* a Ground cover stroke stays level over a gap: seen from the side, the pointer over a hole points at its far wall, and the
     cover would bend. lid = the height of the ground it last ran over */
  function onLid() { const c = A.down && A.down.cov; if (!c || c.solid || c.play || c.lid == null) return null; const p = ray.ray.intersectSphere(new THREE.Sphere(world.root.position.clone(), world.R + c.lid), new THREE.Vector3()); return p && {p, u: world.root.worldToLocal(p.clone()).normalize()}; }
  // between two peaks there may be only sky behind the pointer: still level with the first one
  function overSky() { world.root.updateMatrixWorld(true); const q = onLid(); return q && world.hU(q.u) < A.down.cov.lid - .8 ? q : null; }
  function overGap(h) { const c = A.down && A.down.cov; if (!c || c.solid || c.play) return h; const g = h.p.distanceTo(world.root.position) - world.R; if (c.lid == null) { c.lid = g; return h; }
    if (g < c.lid - .8) { const q = onLid(); if (q && world.hU(q.u) < c.lid - .8) return q; }
    c.lid = g; return h; }

  /* ---------------------------------------------------------------- painting */
  const seed = () => (Math.random() * 2147483646 | 0) + 1, rnd = (a, b) => a + Math.random() * (b - a), f5 = u => u.toArray().map(x => +x.toFixed(5));
  // a spot d m from c along a random heading
  function near(c, d) { const t = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)); t.addScaledVector(c, -t.dot(c)); if (t.lengthSq() < 1e-8) return c.clone(); t.normalize();
    return c.clone().applyAxisAngle(new THREE.Vector3().crossVectors(c, t).normalize(), d / world.R).normalize(); }
  // the planet needs these sections on before painted land / lakes / regions can show (counts 0 = nothing generated)
  function ensure(d) { const C = S.cfg, notes = [];
    if (!C.planet.enabled) { C.planet.enabled = true; notes.push('Planet on'); }
    if ((d.kind === 'land' || d.kind === 'region' || d.kind === 'cave' || d.kind === 'fill') && !C.terrain.enabled) { Object.assign(C.terrain, {enabled: true, mountains: 0, valleys: 0, hills: 0, compose: false}); notes.push('Mountains & valleys on (none generated)'); }
    if ((d.lake || d.type === 'swamp') && !C.water.enabled) { Object.assign(C.water, {enabled: true, lake_chance: 0, sea: false}); notes.push('Water on (no generated lakes)'); }
    if (d.run && C.flow && !C.flow.enabled) { C.flow.enabled = true; notes.push('Running water on'); }
    if (notes.length && C.ranges) for (const p in C.ranges) { const R = C.ranges[p];   // ranges would generate them anyway
      if (R.terrain) ['mountains', 'valleys', 'hills', 'compose'].forEach(k => delete R.terrain[k]); if (R.water) ['lake_chance', 'sea'].forEach(k => delete R.water[k]); }
    if (!C.planet.seed) { C.planet.seed = S.seed; notes.push('world seed fixed at ' + S.seed + ' so the same world stays under the paint'); }
    if (notes.length) { buildPanel(); return notes.join(' · '); } return ''; }
  function snap() { return JSON.stringify(list()); }
  // in a painted tunnel only the cave brushes and the eraser work: things, paths and land stand on the ground over it
  function onRoof(h) { if (['cave', 'tool', 'fill'].includes(D().kind)) return false; const I = world.caveU ? world.caveU(h.u) : null; if (!I || !I.roofed || h.p.distanceTo(world.root.position) - world.R > I.top - 1) return false;
    status(D().label + ' cannot be painted inside a tunnel or under a cover yet: it would land on top. Caves & tunnels brushes and the eraser work in here.', true); return true; }
  function startStroke(h) { if (onRoof(h)) return; const d = D(); A.note = ensure(d); A.before = snap(); A.stroke = (A.stroke || 0) + 1; const k = (Date.now() % 1e6) * 10 + (A.stroke % 10);
    const s0 = A.down = {u0: h.u.clone(), last: null, k, d, b: B(), rebuild: d.kind === 'land' || d.kind === 'region' || d.kind === 'cave' || d.kind === 'fill', p: h.p, cov: covers() ? {calls: [], lid: h.p.distanceTo(world.root.position) - world.R, solid: d.kind === 'region' || !!d.link} : null, n: 0, level: d.level ? (world.terrOn ? world.hU(h.u) : 0) : null, region: null};
    s0.on = h.on; dabAt(h.u, null); }
  function moveStroke(h) { const s = A.down; if (!s || !s.last || onRoof(h)) return; s.p = h.p; const R = world.R, d = s.d, r = s.b.r; if (d.kind === 'growth') { growStroke(h); return; }
    if (d.kind === 'region') { if (s.region) { const dir = h.u.clone().sub(s.region.uv); if (dir.length() * R > 2) { s.region.y = headingOf(s.region.uv, dir, d); } } return; }
    const gap = d.kind === 'fence' ? Fence3D.GAP : d.kind === 'cave' ? Math.max(1, r * .7) : d.kind === 'fill' ? Math.max(.5, r * .5) : d.kind === 'path' ? Math.max(.4, r * .6) : d.kind === 'land' ? (d.peaks ? r * 1.2 : d.line != null || d.sculpt ? r * .5 : r) : d.kind === 'item' ? Math.max(.6, r * .8) : d.kind === 'cover' ? Math.max(.4, r * .7) : Math.max(.3, r * .4);
    let dist = s.last.angleTo(h.u) * R; if (dist < gap) return;
    while (dist >= gap) { const t = gap / dist, p = s.last.clone().lerp(h.u, t).normalize(); dabAt(p, p.clone().sub(s.last)); dist = s.last.angleTo(h.u) * R; } }
  // region / cave heading: the angle round its own frame (regions.js frameAt(c, 0)); things: a yaw for world.orient
  function headingOf(c, dir, d) { const F = Regions.frameAt(c, 0); const t = dir.clone().addScaledVector(c, -dir.dot(c)); return +Math.atan2(t.dot(F.e2), t.dot(F.e1)).toFixed(4); }
  /* moss and vines (js/growth3d.js): marks as the brush moves over the ground AND over things, so up a wall too; each keeps the
     height and the way its surface faces when it is on a thing */
  const spotOf = h => { const o = h.on || null; return o ? h.u.clone().multiplyScalar(world.R + o.l) : h.u.clone().multiplyScalar(world.R + world.surfaceTop(h.u)); };
  function growStroke(h) { const s = A.down, at = spotOf(h), gap = Math.max(.35, s.b.r * .62); if (!s.at) return; const far = s.at.distanceTo(at); if (far < gap) return;
    if (far > gap * 1.9 && !h.on && !s.on) { const n = Math.floor(far / gap), a = s.last.clone(); for (let i = 1; i < n; i++) dabAt(a.clone().lerp(h.u, i / n).normalize(), null); }   // a fast drag over the ground: no gaps
    s.on = h.on; dabAt(h.u, null); }
  let gwT = 0, gwQ = 0; function liveGrowth(k) { if (gwQ) return; const now = performance.now(), wait = Math.max(0, gwT - now); gwQ = setTimeout(() => { gwQ = 0; const t0 = performance.now(); Growth3D.build(world, list(), k); gwT = performance.now() + Math.min(900, (performance.now() - t0) * 1.5); }, wait); }
  function dabAt(u, dir) { const s = A.down, d = s.d, b = s.b, L = list(); s.last = u.clone();
    if (s.cov && !s.cov.solid && !s.cov.play) { s.cov.calls.push([u.clone(), dir ? dir.clone() : null]); ghost(u, b.r); s.n++; return; }   // Ground cover: painted when the stroke ends, once it is known what it crosses
    if (d.kind === 'fill') { pourAt(u); return; }
    if (d.kind === 'growth') { const x = {a: d.id, u: f5(u), r: b.r, s: b.s, n: b.n, z: seed(), k: s.k}; if (d.grow === 'vine') x.h = b.h; if (s.on) { x.l = s.on.l; x.y = s.on.y; x.e = s.on.e; } s.at = spotOf({u, on: s.on}); L.push(x); s.grow = Growth3D.groupOf(x); s.n++; liveGrowth(s.grow); return; }
    if (d.kind === 'tool') { const R = world.R, rad = b.r; let land = false;
      const gone = new Set(), orig = L.slice(), wa = world.waterOn ? world.waterU(u, world.hU(u)) : null, mine = wa && wa.b.fill ? wa.b.fill.dabs : null;   // poured water goes as a whole, wherever it was poured in
      for (let i = L.length - 1; i >= 0; i--) { const x = L[i]; if (x.a === 'erase') continue; const xd = WP.def(x.a); if (xd && xd.kind === 'growth') { const a = new THREE.Vector3(...x.u).normalize().angleTo(u) * R; if (a < rad + x.r * 1.4) s.grown = true; if (a + x.r * 1.3 > rad) continue; } if (!(mine && x.a === 'water:fill' && mine.has(x.z)) && new THREE.Vector3(...x.u).normalize().angleTo(u) * R > rad) continue;
        if (xd && ['land', 'region', 'cave', 'deck', 'fill'].includes(xd.kind)) land = true; if (xd && xd.kind === 'path') s.paths = true; if (xd && xd.kind === 'fence') s.fences = true; gone.add(x); L.splice(i, 1); }
      // a ridge / gorge / range / lake stroke cut in two by the eraser: the part after the cut becomes a stroke of its own
      // (else the rebuild would join the two ends again across the gap)
      if (land || s.paths || s.fences) { const st = {}; for (const x of orig) { const xd = WP.def(x.a); if (!xd || !['land', 'path', 'cave', 'deck', 'fence'].includes(xd.kind) || x.k == null) continue; const kk = x.a + '|' + x.k, t = st[kk] || (st[kk] = {cut: false, k: null});
          if (gone.has(x)) { t.cut = true; continue; } if (t.cut) { t.k = seed(); t.cut = false; } if (t.k != null) x.k = t.k; } }
      L.push({a: 'erase', u: f5(u), r: rad}); WP.erase(world, u, rad); if (land) s.rebuild = true; if (s.paths && !land) livePaths(); if (s.fences && !land) liveFences(); if (s.grown && !land) liveGrowth(); s.n++; return; }
    // fences and walls (js/fence3d.js): the dabs are the line the run follows; the first one joins onto a fence standing there
    if (d.kind === 'fence') { if (WP.kitsFailed(d)) { if (!s.failed) status('The art of ' + d.label + ' could not be loaded (missing file in v3/assets/env?): nothing painted. Run Update V3, then reload.', true); s.failed = true; return; }
      const fd = s.fnDabs = s.fnDabs || []; let p = u; if (!fd.length) { const j = Fence3D.snap(world, u, b.r, s.k); if (j) { p = j.u; s.joined = true; } }
      const x = {a: d.id, u: f5(p), s: b.s, z: fd.length ? fd[0].z : seed(), k: s.k}; if (b.fm === 'curve') x.m = 1; if (!fd.length) x.y = +rnd(0, Math.PI * 2).toFixed(3);
      L.push(x); fd.push(x); WP.erase(world, p, .8, true); if (d.kits && !WP.kitsReady(d)) { s.rebuild = true; s.waitArt = true; } else liveFences(); s.n++; return; }
    if (d.kind === 'path') { { const x = {a: d.id, u: f5(u), r: b.r, s: b.s, z: seed(), k: s.k}; if (b.eg !== 100) x.e = b.eg; if (b.wr !== 100) x.w = b.wr; if (b.ed !== 100) x.n = b.ed; L.push(x); } WP.erase(world, u, b.r + .6, true); livePaths(); s.n++; return; }
    // caves and tunnels (js/cave3d.js): each dab keeps its floor height, ramping from where the stroke starts to its depth
    if (d.kind === 'cave') { const C3 = Cave3D; if (s.floor == null) { const f0 = C3.startAt(world, u), I = world.caveU ? world.caveU(u) : null, inside = !!(I && I.top - I.floor > 1); s.floor = f0; s.target = inside && (d.room || d.shaft) ? f0 : (d.room || d.shaft ? world.hTopU(u) : f0) - b.dp; }
      if (d.room || d.shaft) s.floor = s.target; else if (dir) s.floor = C3.next(s.floor, s.target, dir.length() * world.R, b.sl);
      const x = {a: d.id, u: f5(u), r: b.r, h: +s.floor.toFixed(2), c: b.c, z: seed(), k: s.k, g: b.g === 'yes' ? 1 : 0}; L.push(x); (s.cave = s.cave || []).push(x); ghost(u, b.r); s.n++; return; }
    if (d.sculpt) { const x = {a: d.id, u: f5(u), r: b.r, h: b.h, z: seed(), k: s.k, f: b.f, p: b.p, o: 1}; if (d.water) x.w = b.w; if (d.run) { x.q = b.q; (s.run = s.run || []).push(x); }
      x.y = b.turn === 'stroke' ? (dir && dir.lengthSq() > 1e-12 ? sculptTurn(u, dir) : (s.lastTurn || 0)) : +rnd(0, Math.PI * 2).toFixed(3); s.lastTurn = x.y;
      L.push(x); ghost(u, b.r); s.n++; return; }
    if (d.kind === 'land' && d.link) { if (s.region) return; const x = {a: d.id, u: f5(u), r: b.r, h: b.h, z: seed(), k: s.k}; L.push(x); s.region = x; ghost(u, b.r); s.n++; return; }
    if (d.kind === 'land') { const x = {a: d.id, u: f5(u), r: b.r, z: seed(), k: s.k}; x.h = d.level ? +s.level.toFixed(2) : b.h; L.push(x); ghost(u, b.r); s.n++; return; }
    if (d.kind === 'region') { if (s.region) return; const x = {a: d.id, u: f5(u), r: b.r, z: seed()}; if (d.type === 'cave') x.h = b.h; Object.defineProperty(x, 'uv', {value: u.clone(), enumerable: false}); L.push(x); s.region = x; ghost(u, b.r); s.n++; return; }
    if (d.kind === 'cover' && WP.kitsFailed(d)) { if (!s.failed) status('The art of ' + d.label + ' could not be loaded: nothing painted.', true); s.failed = true; return; }
    if (d.kind === 'cover') { L.push({a: d.id, u: f5(u), r: b.r, n: Math.round(b.n), s: +(b.s * (1 + rnd(-1, 1) * b.j / 100)).toFixed(1), z: seed()}); s.cover = true; s.n++; return; }
    // things: n per dab, each where it fits inside the brush (a single click with 1 = right on the spot)
    if (WP.kitsFailed(d)) { if (!s.failed) status('The art of ' + d.label + ' could not be loaded (missing file in v3/assets/env?): nothing painted. Run Update V3, then reload.', true); s.failed = true; return; }
    const want = Math.max(1, Math.round(b.n)); let made = 0, wait = false;
    for (let t = 0; t < want * 6 && made < want; t++) { const p = want === 1 && t === 0 ? u.clone() : near(u, Math.sqrt(Math.random()) * b.r);
      let y = +rnd(0, Math.PI * 2).toFixed(3); if (b.turn === 'stroke' && dir && dir.lengthSq() > 1e-12) y = +(Regions.yawTo(p, dir, 'z')).toFixed(3);
      const x = {a: d.id, u: f5(p), s: +(b.s * (1 + rnd(-1, 1) * b.j / 100)).toFixed(1), y, z: seed()};
      if (d.kits && !WP.kitsReady(d)) { L.push(x); wait = true; made++; continue; }   // the art is still loading: kept, shown once it is in (rebuild)
      if (WP.place(world, x, true)) { L.push(x); made++; } }
    if (wait) { s.rebuild = true; s.waitArt = true; } s.n += made; }
  /* Water filler (js/fill3d.js): a pour = Water per pour over the brush's area. It goes on while the button is held; pours of
     one stroke close together are kept as one dab with the sum. The water in the preview rises as it comes in. */
  function pourAt(u) { const s = A.down, b = s.b, L = list(), v = Math.max(.01, b.po) * Math.PI * b.r * b.r, l = s.pour, R = world.R; s.n++;
    if (l && new THREE.Vector3(...l.u).angleTo(u) * R < Math.max(1.5, b.r)) l.v = +(l.v + v).toFixed(2); else { const h = s.p.distanceTo(world.root.position) - R; L.push(s.pour = {a: s.d.id, u: f5(u), h: +h.toFixed(2), v: +v.toFixed(2), r: b.r, k: s.k, z: seed()}); (s.pours = s.pours || []).push(s.pour); }
    if (!s.live) s.live = setTimeout(() => { s.live = 0; showWater(s); }, 60); }
  function showWater(s) { if (!world) return; const t0 = performance.now(); let B = []; try { B = Fill3D.refresh(world, list()); } catch (e) { console.error('PB3 water filler', e); } s.cost = performance.now() - t0;
    const w = s.pour && B.find(b => b.fill.dabs.has(s.pour.z)); status(w ? 'Water filler: ' + (w.full - w.floor).toFixed(1) + ' m deep, ' + Math.round(w.fill.area) + ' m², ' + Math.round(w.vol) + ' m³' + (w.fill.brim ? ' · full to the brim' : ' · keep pouring for more') : world.fillHeld && world.fillHeld.get(s.pour && s.pour.z) === -1 ? 'The sea and running water keep their own level.' : 'Pouring: no water stands here yet (keep pouring; flat open ground holds none).'); return w; }
  setInterval(() => { const s = A.down; if (s && s.d.kind === 'fill' && A.press && s.last && !s.live) { dabAt(s.last, null); } }, 140);
  // the paths while painting (cheap: only the path meshes are made again, at most every 60 ms)
  let lpT = 0, lpQ = false; function livePaths() { const now = performance.now(); if (now - lpT < 60) { if (!lpQ) { lpQ = true; setTimeout(() => { lpQ = false; livePaths(); }, 70); } return; } lpT = now; WP.paths(world, list(), false); }
  // the fences while painting (only the fence pieces are made again, at most every 80 ms)
  let lfT = 0, lfQ = false; function liveFences() { const now = performance.now(); if (now - lfT < 80) { if (!lfQ) { lfQ = true; setTimeout(() => { lfQ = false; liveFences(); }, 90); } return; } lfT = now; Fence3D.build(world, list(), false); }
  // the end of a fence stroke: it joins onto a fence it ends on, or closes on its own start
  function endFence(s) { const fd = s.fnDabs, R = world.R; if (!fd || fd.length < 2) return; const a = new THREE.Vector3(...fd[0].u).normalize(), z = new THREE.Vector3(...fd[fd.length - 1].u).normalize();
    let len = 0; for (let i = 1; i < fd.length; i++) len += new THREE.Vector3(...fd[i - 1].u).angleTo(new THREE.Vector3(...fd[i].u)) * R;
    if (len > s.b.r * 3 + 1 && a.angleTo(z) * R < s.b.r) { fd[fd.length - 1].u = fd[0].u.slice(); s.closed = true; return; }
    const j = Fence3D.snap(world, z, s.b.r, s.k); if (j) { fd[fd.length - 1].u = f5(j.u); s.joined = true; } }
  // a Land depth / Water dab's turn: the drag's heading in the blob's own frame (world3d.js shapedE)
  function sculptTurn(c, dir) { const a = Math.abs(c.y) < .9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), t1 = a.cross(c).normalize(), t2 = new THREE.Vector3().crossVectors(c, t1);
    const t = dir.clone().addScaledVector(c, -dir.dot(c)); return +Math.atan2(t.dot(t2), t.dot(t1)).toFixed(4); }
  function ghost(u, r) { const g = new THREE.Mesh(new THREE.RingGeometry(Math.max(.2, r * .92), Math.max(.3, r), 40), new THREE.MeshBasicMaterial({color: KCOL[D().kind], transparent: true, opacity: .45, depthTest: false, side: THREE.DoubleSide}));
    g.rotation.x = -Math.PI / 2; const h = new THREE.Group(); h.add(g); world.orient(h, u, .3, 0); world.root.add(h); h.renderOrder = 39; A.ghosts.push(h); }
  function clearGhosts() { A.ghosts.forEach(h => { if (h.parent) h.parent.remove(h); h.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); }); A.ghosts = []; }
  // the strokes that are finished off when they end: a clicked cave gets its length, a tunnel its way out, running water its level
  function finishStroke(s) { const b = s.b, d = s.d, C = s.cave;
    if (s.cov) layCover(s);
    if (s.pours) { clearTimeout(s.live); const wb = showWater(s); s.wet = wb ? ': ' + (wb.full - wb.floor).toFixed(1) + ' m deep, ' + Math.round(wb.fill.area) + ' m²' + (wb.fill.brim ? ', full to the brim' : '') : ''; const L = list(), H = world.fillHeld || new Map(), none = s.pours.filter(x => !(world.waters || []).some(w => w.fill && w.fill.dabs.has(x.z)) || !(H.get(x.z) > .01)); s.own = s.pours.some(x => H.get(x.z) === -1); none.forEach(x => L.splice(L.indexOf(x), 1)); s.dry = none.length === s.pours.length;
      s.pours.forEach(x => { const h = H.get(x.z); if (h > 0 && h < x.v * .98) x.v = Math.max(.01, +h.toFixed(2)); }); }   // what ran off is not kept: the brim is the brim
    if (C && !d.room && !d.shaft) { if (C.length === 1) { let dir = Cave3D.uphill(world, s.u0, b.r); if (!dir) { dir = s.u0.clone().applyQuaternion(world.root.quaternion).multiplyScalar(world.R).add(world.root.position).sub(cam.position).applyQuaternion(world.root.quaternion.clone().invert()); }   // level ground: away from you
        dir.addScaledVector(s.u0, -dir.dot(s.u0)); if (dir.lengthSq() > 1e-10) { const ax = new THREE.Vector3().crossVectors(s.u0, dir).normalize(), g = Math.max(1, b.r * .7); let p = s.u0.clone(); for (let t = 0; t < b.len; t += g) { const q2 = p.clone().applyAxisAngle(ax, g / world.R).normalize(); dabAt(q2, q2.clone().sub(p)); p = q2; } } }
      if (b.end === 'out') Cave3D.surfaceEnd(world, s.cave, b.sl); }
    if (s.fnDabs) endFence(s);
    if (s.run) { const L = s.run, top = Flow3D.rimLevel(world, L), dp = Math.max(.6, Math.abs(b.h)), lv = top - dp * (1 - Math.max(0, Math.min(100, b.w)) / 100) * .9; L.forEach(x => { x.l = +lv.toFixed(2); x.b = +(top - dp).toFixed(2); }); } }
  /* the end of a stroke with Ground cover on: find the gaps, lay the covers, then paint the asset as usual (it lands on them).
     Land brushes that raise the ground raise the cover itself; whole places and landforms get the gap filled in under them. */
  function layCover(s) { const d = s.d, b = s.b, L = list(), c = s.cov, calls = c.calls; c.play = true;
    if (c.solid) { if (!s.region) return; const x = Cover3D.solid(world, new THREE.Vector3(...s.region.u).normalize(), b.r); if (x) { x.z = seed(); x.k = s.k + 1; L.splice(L.indexOf(s.region), 0, x); s.rebuild = s.covered = true; } return; }
    if (!calls.length) return; const land = d.kind === 'land', up = land && !d.level, foot = d.kind === 'item' ? .6 : 0;
    if (up && (d.peaks || /mountain|massif|range|ridge/.test(d.id))) { let at = null, n = 0;   // peaks stand on solid ground: the gap is filled in under them, so they keep their own shape and rock
      for (const [u, dir] of calls) { if (at && at.angleTo(u) * world.R < b.r * .6) continue; at = u; const x = Cover3D.solid(world, u, b.r); if (x) { x.z = seed(); x.k = s.k + 1 + ++n; L.push(x); s.rebuild = s.covered = true; } }
      s.last = null; s.n = 0; for (const [u, dir] of calls) dabAt(u, dir); return; }
    const O = {arch: +A.cov.arch || 0, thick: +A.cov.thick || 0, item: d.kind === 'item', made: madeOf(d), all: up, e: up ? b.h : 0, p: d.sculpt ? b.p : 'soft'}, dk = Cover3D.plan(world, calls.map(q => q[0]), b.r + foot, O);
    if (dk.length) { L.push(...dk); s.covered = s.rebuild = true; Cave3D.plan(world, L); world._tScene(); if (land) return; }
    // the stretch the cover was carried on to the bank gets the asset too (paths and grass)
    if (dk.length && ['path', 'cover'].includes(d.kind)) { const run = (from, to) => { const m = from.angleTo(to) * world.R, n = Math.floor(m / Math.max(.4, b.r * .6)), q = []; let l = from; for (let i = 1; i <= n; i++) { const u = from.clone().lerp(to, i / n).normalize(); q.push([u, u.clone().sub(l)]); l = u; } return q; };
      const a = calls[0][0], z = calls[calls.length - 1][0]; if (O.lead) { const q = run(a, O.lead).reverse(); calls.unshift(...q.map(([u], i) => [u, (q[i + 1] ? q[i + 1][0] : a).clone().sub(u)])); } if (O.tail) calls.push(...run(z, O.tail)); }
    s.last = null; s.n = 0; for (const [u, dir] of calls) dabAt(u, dir); }
  function endStroke() { const s = A.down; A.down = null; if (!s) return; if (s.n) { A.down = s; finishStroke(s); A.down = null; } const after = snap();
    if (after === A.before) { clearGhosts(); if (s.pours) { rebuild(true); status(s.own ? 'The sea and running water keep their own level: nothing poured.' : 'No water stands here: it runs off flat open ground' + (world.fillHeld ? ', or the hole is already full to the brim' : '') + '. Pour into a hole, a valley or a tunnel.', true); return; } status(s.d.kind === 'item' ? 'No room there: every spot under the brush is taken or under water (erase, or paint somewhere open and dry).' : 'Nothing painted.', s.d.kind === 'item'); return; }
    histOk(); A.hist.length = A.at; A.hist.push({p: key(), before: A.before, after, label: s.d.label}); if (A.hist.length > 60) A.hist.shift(); A.at = A.hist.length;
    const msg = (s.d.kind === 'tool' ? 'Erased' : (s.pours ? 'Poured water' : 'Painted ' + s.d.label) + (s.n > 1 && !s.pours ? ' x' + s.n : '') + (s.wet || '')) + (s.covered ? ' over the gap' : s.cov ? ' (no gap on the way, so nothing to cover)' : '') + (A.note ? ' · ' + A.note : '');
    if (s.rebuild) { status(msg + ' · rebuilding the planet…'); setTimeout(() => { rebuild(true); clearGhosts(); status(msg + (s.waitArt ? ' (its art is loading: it shows as soon as it is in)' : '') + '.'); }, 30); }
    else { if (s.cover || s.d.kind === 'tool') WP.cover(world, list()); if (s.d.kind === 'path' || s.paths) WP.paths(world, list(), false); if (s.d.kind === 'fence' || s.fences) Fence3D.build(world, list(), true); if (s.grow || s.grown) { clearTimeout(gwQ); gwQ = 0; Growth3D.build(world, list(), s.grown ? undefined : s.grow); } status(msg + (s.closed ? ', closed on its start' : s.joined ? ', joined onto the fence there' : '') + (s.d.kind === 'fence' && world.fenceStats ? ' (' + world.fenceStats.pieces + ' fence pieces on this planet)' : '') + '.'); drawHud(); }
    saved(); drawCount(); }
  // a change to the painting: kept like any other setting (draft, auto-save to world3d.json -> the running game)
  function saved() { S.dirty = true; try { localStorage.setItem('pbWorld3dDraft', JSON.stringify(S.cfg)); } catch (e) {}
    if (autoOn() && S.dir) { clearTimeout(asT); asT = setTimeout(autoSave, 600); } }
  function restore(p, txt, label, how) { const P = S.cfg.paint = S.cfg.paint || {}; P[p] = JSON.parse(txt); if (!P[p].length) delete P[p];
    if ($('showPlanet').value !== p.slice(1)) { $('showPlanet').value = p.slice(1); buildPanel(); }
    rebuild(true); saved(); drawCount(); status(how + ': ' + label + '.'); }
  // the history belongs to one world: opening a file, a folder, a preset or a saved planet (a new S.cfg) starts it again
  function histOk() { if (A.cfgRef !== S.cfg) { A.hist = []; A.at = 0; A.cfgRef = S.cfg; } }
  function undo() { histOk(); if (A.at <= 0) return; const h = A.hist[--A.at]; restore(h.p, h.before, h.label, 'Undid'); }
  function redo() { histOk(); if (A.at >= A.hist.length) return; const h = A.hist[A.at++]; restore(h.p, h.after, h.label, 'Redid'); }
  q('apUndo').onclick = undo; q('apRedo').onclick = redo;
  q('apClear').onclick = () => { const L = list(); if (!L.length) { status('Nothing painted on Planet ' + pn() + '.'); return; } if (!confirm('Take everything painted on Planet ' + pn() + ' away (' + L.length + ' dabs)? Undo brings it back.')) return;
    histOk(); const before = snap(); A.hist.length = A.at; A.hist.push({p: key(), before, after: '[]', label: 'clear painting'}); A.at = A.hist.length; restore(key(), '[]', 'painting of Planet ' + pn(), 'Cleared'); };

  // pointer: capture phase, so a painting press never reaches the orbit controls or the click test
  const isPaint = e => A.on && world && !(window.DetailCam && DetailCam.holds()) && (e.button === 0 || e.pointerType === 'touch') && !(window.WScene && WScene.on());
  // (pressed over the sky: the stroke starts where the pointer first reaches the planet)
  cvs.addEventListener('pointerdown', e => { if (!isPaint(e)) return; e.stopImmediatePropagation(); e.preventDefault(); cvs.focus({preventScroll: true}); at = [e.clientX, e.clientY]; A.press = true; try { cvs.setPointerCapture(e.pointerId); } catch (er) {} const h = hit(e); hov = h; syncRing(); if (h) startStroke(h); }, true);
  cvs.addEventListener('pointermove', e => { at = [e.clientX, e.clientY]; if (!A.on || !world) return; const h = hit(e); hov = h; syncRing(); if (A.press) { e.stopImmediatePropagation(); if (h) { if (A.down) moveStroke(h); else startStroke(h); } } }, true);
  const up = e => { if (!A.press) return; A.press = false; e.stopImmediatePropagation(); endStroke(); };
  cvs.addEventListener('pointerup', up, true); cvs.addEventListener('pointercancel', up, true);
  cvs.addEventListener('pointerleave', () => { if (!A.down) { hov = null; at = null; syncRing(); } });
  // the camera moved under a still pointer (keys, a flight, zoom): the ring and a running stroke follow the ground there (called after each camera step)
  const camWas = new THREE.Matrix4();
  function track() { if (!A.on || !at || !world || camWas.equals(cam.matrixWorld)) return; camWas.copy(cam.matrixWorld); hov = hit({clientX: at[0], clientY: at[1]}); syncRing(); if (A.press && A.down && hov) moveStroke(hov); }
  addEventListener('keydown', e => { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { if (A.at > 0) { e.preventDefault(); undo(); } return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'y' || e.key === 'Y' || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) { if (A.at < A.hist.length) { e.preventDefault(); redo(); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP') { setOn(!A.on); e.preventDefault(); }
    else if (e.code === 'KeyG') { setCov('on', !A.cov.on); e.preventDefault(); }
    else if (A.on && (e.key === '[' || e.key === ']')) { const r = Math.max(.5, Math.min(80, +(B().r * (e.key === ']' ? 1.2 : 1 / 1.2)).toFixed(1))); setB('r', r); drawBrush(); status('Brush radius ' + r + ' m.'); e.preventDefault(); } });

  /* ---------------------------------------------------------------- Blank planet (start from scratch) */
  q('apBack').onclick = () => { let j = null; try { j = JSON.parse(localStorage.getItem('pbWorld3dBackup') || 'null'); } catch (e) {} if (!j) { status('No backup yet (one is kept each time you open a saved planet or make a blank one).'); return; }
    if (!confirm('Bring back the world you had before (it replaces this one; this one becomes the backup)?')) return;
    try { localStorage.setItem('pbWorld3dBackup', JSON.stringify(S.cfg)); } catch (e) {}
    S.cfg = World3D.merge(j); buildPanel(); rebuild(true); saved(); drawAll(); status('Backup restored.'); };
  q('apBlank').onclick = () => { if (!confirm('Start from a blank planet? Nothing generated (no mountains, valleys, trees, rocks, columns, props, buildings, grass, regions or lakes; sky, haze, gravity, water and the break rules stay as set) and everything painted on all planets is cleared. Undo does not bring the old world back; Restore backup does.')) return;
    try { localStorage.setItem('pbWorld3dBackup', JSON.stringify(S.cfg)); } catch (e) {}
    const C = S.cfg; Object.assign(C.planet, {enabled: true, seed: C.planet.seed || S.seed});
    Object.assign(C.terrain, {enabled: true, mountains: 0, valleys: 0, hills: 0, compose: false}); Object.assign(C.regions, {urban: 0, rural: 0, swamp: 0, desert: 0, caves: 0, start_in: 'none'});
    Object.assign(C.scenery, {trees: 0, forest: false, groves: 0, crystals: 0, columns: 0}); Object.assign(C.pillars, {density: 0});
    Object.assign(C.cover, {grass: 0, stones: 0, crystals: 0}); Object.assign(C.kits, {buildings: 0, props: 0}); Object.assign(C.water, {enabled: true, lake_chance: 0, sea: false});
    Object.assign(C.placement, {arena_cover: 0});
    if (C.ranges) for (const p in C.ranges) { const R = C.ranges[p]; ['terrain', 'scenery', 'pillars', 'cover', 'kits', 'regions'].forEach(s => { if (R[s]) delete R[s]; }); if (R.water) delete R.water.lake_chance; if (!Object.keys(R).length) delete C.ranges[p]; }
    C.paint = {}; A.hist = []; A.at = 0; buildPanel(); rebuild(true); saved(); drawAll(); status('Blank planet: paint it from scratch (pick an asset, Paint on). Save planet keeps it.'); };

  /* ---------------------------------------------------------------- Save planet + My planets in the Planet preset menu */
  const slug = n => String(n).trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_').slice(0, 60);
  async function scanPlanets() { const out = [];
    if (S.dir) try { const d = await S.dir.getDirectoryHandle('planets'); for await (const [n, h] of d.entries()) { if (h.kind !== 'file' || !/\.planet\.json$/i.test(n)) continue;
      try { const j = JSON.parse(await (await h.getFile()).text()); if (j && j.cfg) out.push({file: n, name: j.name || n.replace(/\.planet\.json$/i, ''), j}); } catch (e) {} } } catch (e) {}
    try { const M = JSON.parse(localStorage.getItem(LS_MINE) || '{}'); for (const n in M) if (!out.some(o => o.name === n)) out.push({file: '', name: n, j: M[n], local: true}); } catch (e) {}
    A.planets = out.sort((a, b) => a.name.localeCompare(b.name)); fillMenu(); }
  function fillMenu() { const sel = $('presetSel'); sel.querySelectorAll('optgroup[data-mine]').forEach(g => g.remove()); if (!A.planets.length) return;
    const W = typeof WORLD_SET !== 'undefined' ? WORLD_SET : null, id = p => p.file.replace(/\.planet\.json$/i, ''), kind = p => !W || !p.file ? 1 : W.planets.some(q => q.id === id(p)) ? 0 : W.archived.includes(id(p)) ? 2 : 1;   // the game's planets (js/worldset.js), yours, the archive
    ['Planets in the game now', 'My planets (Asset painter)', 'Archive (kept, not in the game)'].forEach((label, n) => { const g = document.createElement('optgroup'); g.label = label; g.dataset.mine = '1';
      A.planets.forEach((p, i) => { if (kind(p) !== n) return; const o = document.createElement('option'); o.value = 'mine:' + i; o.textContent = p.name + (p.local ? ' (this browser)' : ''); o.title = 'Saved ' + (p.j.saved || '') + (p.file ? ' · characters/planets/' + p.file : ''); g.appendChild(o); });
      if (g.children.length) n ? sel.appendChild(g) : sel.insertBefore(g, sel.children[1] || null); }); }
  const pre = $('presetSel').onchange;
  $('presetSel').onchange = function () { const v = this.value; if (!/^mine:/.test(v)) return pre.call(this); this.value = ''; const p = A.planets[+v.slice(5)]; if (!p) return;
    if (!confirm('Open your planet “' + p.name + '”? It replaces the whole world here' + (autoOn() && S.dir ? ' and in world3d.json (auto-save is on)' : '') + '. The world you have now is kept as a backup in this browser (Asset painter: Restore backup).')) return;
    try { localStorage.setItem('pbWorld3dBackup', JSON.stringify(S.cfg)); } catch (e) {}
    S.cfg = World3D.merge(p.j.cfg); A.lastName = p.name; S.dirty = true; A.hist = []; A.at = 0; buildPanel(); rebuild(true); saved(); drawAll();
    status('Opened your planet ' + p.name + (autoOn() && S.dir ? ': auto-saved as world3d.json, so the battles fight on it (a running game updates within a second).' : ': press Save to make it the battle planet (world3d.json).')); };
  q('apSave').onclick = async () => { const last = A.lastName || ''; const name = prompt('Save this world as a planet. Name:', last); if (!name || !slug(name)) return; const nm = name.trim(); A.lastName = nm;
    const cfg = World3D.merge(S.cfg); if (!cfg.planet.seed) cfg.planet.seed = S.seed;   // the same world every time it is opened
    if (!S.cfg.planet.seed) { S.cfg.planet.seed = cfg.planet.seed; buildPanel(); }
    const doc = {format: 'pb_planet', version: 1, name: nm, saved: new Date().toISOString(), cfg}, txt = JSON.stringify(doc, null, 1) + '\n', file = slug(nm) + '.planet.json';
    if (S.dir) { try { const d = await S.dir.getDirectoryHandle('planets', {create: true}); try { await d.getFileHandle(file); if (!confirm('characters/planets/' + file + ' exists. Replace it?')) return; } catch (e) {}
        const w = await (await d.getFileHandle(file, {create: true})).createWritable(); await w.write(txt); await w.close();
        status('Saved planet ' + nm + ' as characters/planets/' + file + ': pick it under My planets in the Planet preset menu to fight on it.'); }
      catch (e) { status('Could not save the planet: ' + e.message + (e.name === 'NotAllowedError' ? ' (click Reconnect)' : ''), true); return; } }
    else { try { const M = JSON.parse(localStorage.getItem(LS_MINE) || '{}'); M[nm] = doc; localStorage.setItem(LS_MINE, JSON.stringify(M)); } catch (e) { status('This browser could not keep it (' + e.message + ').', true); }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], {type: 'application/json'})); a.download = file; a.click();
      status('Saved planet ' + nm + ' in this browser (and downloaded ' + file + ': put it in characters/planets/). Pick the characters folder to keep planets beside the game.'); }
    scanPlanets(); };

  function hud() { const L = list(); if (!L.length) return ''; const st = world && world.paintStats; return 'painted: <b>' + L.length + '</b> dabs' + (st ? ' · ' + st.things + ' things standing' : '') + (A.on ? ' · <b>Paint on</b> (' + esc(D().label) + ', ' + B().r + ' m)' : '') + '<br>' + (world && world.paintCap ? '<b style="color:#ff9a7a">painted land is full on this planet (900 shapes / 1,500 ridge pieces): new land strokes no longer change the ground (erase some)</b><br>' : ''); }
  let olT = 0;   // packs come in one after another: redraw the list once they pause, not once per pack
  if (typeof EnvKits !== 'undefined') EnvKits.onLoad(() => { clearTimeout(olT); olT = setTimeout(() => { drawList(); drawModel(); }, 350); });
  // after a rebuild: the tiles ask for their pictures again (new theme / art in = new pictures, the rest from the cache)
  function refresh() { if (open && el.parentNode) { AIcons.retry(); drawList(); } }
  const api = {A, mount, track, hover: () => A.on ? hov : null, scan: scanPlanets, hud, on: () => A.on, setOn, pick, refresh};
  setTimeout(() => { mount(); scanPlanets(); });
  return api;
})();
