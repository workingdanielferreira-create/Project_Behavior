'use strict';
/* Ground check (Daniel 2026-12-05: "identify when characters are literally standing on nothing vs floating").
   The game only kept a height number (f.z over the local ground); nothing looked at where the 3D FEET are. This
   measures the real thing: the lowest point of the body's feet (skinned foot / toe vertices, as drawn) against the
   real ground surface under them, and sorts every frame into one of four states:
     ground   feet on the ground (within TOL)
     air      off the ground on purpose: jump / fall / air attack / launch / flight / an FX Studio 3D movement lift
     nothing  standing on nothing: a grounded state, but the feet hang above the ground (a pose / clip / placement
              that floats, or a crater / trench dug under the fighter)
     sunk     feet below the ground surface
   Shared (plain script, global GroundCheck): Rig Forge 3D (per frame of the clip, ground = height 0 incl. the model
   placement), FX Studio 3D (per tick of the action, ground = the stage floor) and the game (js/groundsense.js,
   ground = terrain + dug holes). Needs THREE (r128 boneTransform or r151+ getVertexPosition). */
var GroundCheck = (function () {
  var TOL = 0.03,    // m: feet this close to the ground count as standing on it
      SINK = 0.05;   // m: deeper than this below the surface = sunk (toon soles / ink dip a little into the floor)
  var STATES = {
    ground: {label: 'on the ground', col: '#22c97a'},
    air: {label: 'in the air (allowed)', col: '#4aa3ff'},
    nothing: {label: 'standing on nothing', col: '#ff4d5e'},
    sunk: {label: 'sunk into the ground', col: '#ffb020'}
  };
  function boneName(n) { return String(n || '').replace(/^mixamorig\d*[:_]?/i, ''); }
  function isFoot(n) { n = boneName(n); return /^(Left|Right)(Foot|ToeBase|Toe_End|Toe)$/i.test(n) || /^(foot|ball|ball_leaf)_[lr]$/i.test(n); }
  /* body meshes only: no blades / weapons, no inverted-hull ink copies (same vertices, drawn bigger) */
  function bodyMesh(o) { return o.isSkinnedMesh && !/blade|weapon|sword|hilt/i.test(o.name || '') && !(o.material && o.material.side === 1); }
  /* sampler(model): the vertices driven mostly by a foot / toe bone (all body vertices, thinned, if none are).
     .low() -> {x, y, z} world position of the lowest one in the pose shown now (call updateMatrixWorld first). */
  function sampler(model) {
    var sets = [], any = 0;
    model.traverse(function (o) {
      if (!bodyMesh(o)) return; var g = o.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!si || !sw || !o.skeleton) return;
      var B = o.skeleton.bones, foot = B.map(function (b) { return !!b && isFoot(b.name); }), idx = [];
      for (var i = 0; i < si.count; i++) {
        var w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], j = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)], m = 0;
        for (var k = 1; k < 4; k++) if (w[k] > w[m]) m = k;
        if (w[m] > 0 && foot[j[m]]) idx.push(i);
      }
      sets.push({mesh: o, idx: idx, n: si.count}); any += idx.length;
    });
    if (!any) sets.forEach(function (s) { s.idx = []; for (var i = 0; i < s.n; i += 4) s.idx.push(i); });   // no foot bones: whole body
    sets.forEach(function (s) { if (s.idx.length > 900) { var st = Math.ceil(s.idx.length / 900); s.idx = s.idx.filter(function (x, i) { return i % st === 0; }); } });
    var v = new THREE.Vector3();
    return {
      feet: !!any, count: sets.reduce(function (a, s) { return a + s.idx.length; }, 0),
      low: function () {
        var best = {x: 0, y: Infinity, z: 0};
        sets.forEach(function (s) {
          var o = s.mesh; if (!o.visible) return;
          for (var i = 0; i < s.idx.length; i++) {
            if (o.boneTransform) o.boneTransform(s.idx[i], v); else o.getVertexPosition(s.idx[i], v);
            v.applyMatrix4(o.matrixWorld);
            if (v.y < best.y) { best.x = v.x; best.y = v.y; best.z = v.z; }
          }
        });
        return best;
      }
    };
  }
  /* gap = lowest foot point minus the ground surface under it (m, + = above); air = off the ground is allowed now */
  function classify(gap, air) {
    if (!isFinite(gap)) return 'ground';
    if (gap < -SINK) return 'sunk';
    if (gap > TOL) return air ? 'air' : 'nothing';
    return 'ground';
  }
  /* clips / actions that are airborne by nature (the tools have no sim state to ask) */
  function airName(n) {
    n = String(n || '');
    if (/^(jump_land|land)/.test(n)) return false;
    return /^(jump|fall|air|attack_air|fly_|knockdown|launch)/.test(n) || /_air(_|@|$)/.test(n);
  }
  /* per-frame states -> runs [{from, to, state, max (largest |gap| m)}] */
  function runs(list) {
    var out = [];
    list.forEach(function (s, i) {
      var r = out[out.length - 1];
      if (r && r.state === s.state && r.to === i - 1) { r.to = i; r.max = Math.max(r.max, Math.abs(s.gap)); }
      else out.push({from: i, to: i, state: s.state, max: Math.abs(s.gap)});
    });
    return out;
  }
  /* one line: what is wrong where (empty = all on the ground / allowed) */
  function report(list, unit) {
    unit = unit || 'frame';
    var bad = runs(list).filter(function (r) { return r.state === 'nothing' || r.state === 'sunk'; });
    if (!bad.length) return '';
    return bad.slice(0, 4).map(function (r) {
      return STATES[r.state].label + ' ' + unit + (r.from === r.to ? ' ' + r.from : 's ' + r.from + '–' + r.to) + ' (up to ' + Math.round(r.max * 100) + ' cm)';
    }).join(' · ') + (bad.length > 4 ? ' · +' + (bad.length - 4) + ' more' : '');
  }
  /* paint a strip: one coloured cell per frame / tick, the current one outlined */
  function paintStrip(cv, list, cur) {
    var r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.max(10, Math.round(r.width * dpr)), h = Math.max(6, Math.round(r.height * dpr));
    if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h;
    var c = cv.getContext('2d'); c.clearRect(0, 0, w, h); if (!list || !list.length) return;
    var n = list.length, cw = w / n;
    list.forEach(function (s, i) { c.fillStyle = STATES[s.state].col; c.globalAlpha = s.state === 'ground' ? .55 : 1; c.fillRect(Math.floor(i * cw), 0, Math.ceil(cw), h); });
    c.globalAlpha = 1;
    if (cur != null && cur >= 0 && cur < n) { c.strokeStyle = '#111'; c.lineWidth = Math.max(1, dpr * 1.5); c.strokeRect(cur * cw + .5, .5, Math.max(2, cw) - 1, h - 1); }
  }
  return {TOL: TOL, SINK: SINK, STATES: STATES, isFoot: isFoot, sampler: sampler, classify: classify, airName: airName, runs: runs, report: report, paintStrip: paintStrip};
})();
