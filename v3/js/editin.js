'use strict';
/* "Edit in" (Daniel 2026-12-16: "in each studio add an 'edit in' dropdown and list all other available studios.
   Selecting any of them will port the current work over to that studio to continue work").
   Every V3 studio puts this dropdown in its top bar. Picking a studio:
     1. unsaved changes here -> "Save and open" (the default) / "Open without saving" / "Cancel", so the other studio
        reads exactly what you see (the studios read the same characters folder; js/livesync.js keeps them in step);
     2. opens that studio in its own tab (one tab per studio: picking it again reuses that tab) on the same work, by URL:
          ?char=<fighter / character folder>  ?base=<base body .glb under characters/>  ?file=<the .glb open>
          ?action=<the action / clip being worked on>
        Each studio reads what applies to it (PBEditIn.params()) and opens that instead of its last item:
        A scene as ?file= is picked as the animation source in the Rig, Weight, Character and FX Studios (Rig Forge edits it).
          Rig Studio 3D: the base (base / file, else the character's .char3d.json base_file);
          Weight Studio 3D: the same base, its pose test on that action (clip) when the game clips have it;
          Character Studio 3D: the character's .char3d.json (else a new character on that base), the action as pose;
          Rig Forge 3D: the .glb (file, else <char>/<char>.glb, else the base), on that action;
          FX Studio 3D: the character, on that action;
          Interaction Studio 3D: a scene (characters/scenes/<Scene>.glb), else the character / base steps into the scene;
          World Studio 3D: a scene plays on the planet, where its place is picked; anything else = just the planet (every fighter's).
          Asset Review 3D: the model (file / base under characters/) is dealt first, on that action's clip when it has one.
   Plain script: global PBEditIn. Uses PBSync.ask (js/livesync.js) for its questions when loaded, else confirm(). */
var PBEditIn = (function () {
  var STUDIOS = [
    {id: 'rigstudio', name: 'Rig Studio 3D', file: 'rigstudio3d.html', note: 'joints, face rig + jiggle of a base body'},
    {id: 'weightstudio', name: 'Weight Studio 3D', file: 'weightstudio3d.html', note: 'a base body\'s skin weights + jiggle coverage'},
    {id: 'facestudio', name: 'Face Studio 3D', file: 'facestudio3d.html', note: 'facial expressions on the real face bones (any body with a face)'},
    {id: 'charstudio', name: 'Character Studio 3D', file: 'charstudio3d.html', note: 'body, face, parts, weapons, look'},
    {id: 'rigforge', name: 'Rig Forge 3D', file: 'rigforge3d.html', note: 'clips: key poses, timing, anchors'},
    {id: 'fxstudio', name: 'FX Studio 3D', file: 'fxstudio3d.html', note: 'FX, action settings, conditions'},
    {id: 'interactionstudio', name: 'Interaction Studio 3D', file: 'interactionstudio3d.html', note: 'scenes: characters meeting, colliding, reacting'},
    {id: 'worldstudio', name: 'World Studio 3D', file: 'worldstudio3d.html', note: 'the planet, environment, destructibles; where a scene stands'},
    {id: 'monsterstudio', name: 'Monster Studio 3D', file: 'monsterstudio3d.html', note: 'monsters: stats, levels, groups, where and when they live'},
    {id: 'assetstudio', name: 'Asset Studio 3D', file: 'assetstudio3d.html', note: 'cut a part out of any model, put it on another'},
    {id: 'assetreview', name: 'Asset Review 3D', file: 'assetreview3d.html', note: 'judge every model of one category, one thing at a time (look or one move)'}
  ];
  var KEYS = ['char', 'base', 'file', 'action'];
  var P = (function () { var q = new URLSearchParams(location.search), o = {}; KEYS.forEach(function (k) { o[k] = q.get(k) || ''; }); return o; })();
  /* what this page was opened on (empty strings = nothing given); take() hands a value out once */
  function params() { return P; }
  function take(k) { var v = P[k]; P[k] = ''; return v; }
  function ask(text, buttons) {
    if (typeof PBSync !== 'undefined' && PBSync.ask) return PBSync.ask(text, buttons);
    return Promise.resolve(window.confirm(text + '\n\nOK = ' + buttons[0]) ? 0 : buttons.length - 1);
  }
  function url(st, ctx) {
    var u = new URL(st.file, location.href); u.search = '';
    KEYS.forEach(function (k) { if (ctx && ctx[k]) u.searchParams.set(k, ctx[k]); });
    return u.href;
  }
  function open(st, ctx, o) {
    var w = null; try { w = window.open(url(st, ctx), 'pbv3_' + st.id); } catch (e) { w = null; }
    if (w) { try { w.focus(); } catch (e) {} if (o.status) o.status('Opened ' + st.name + (ctx && (ctx.char || ctx.base || ctx.file) ? ' on ' + (ctx.char || ctx.file || ctx.base).split('/').pop() : '') + '.'); return; }
    ask('The browser held the new tab back. Open ' + st.name + ' now?', ['Open ' + st.name, 'Cancel']).then(function (k) {   // a fresh click is allowed to open it
      if (k === 0) { var w2 = window.open(url(st, ctx), 'pbv3_' + st.id); if (!w2) location.href = url(st, ctx); } });
  }
  async function go(o, st) {
    var ctx = {}; try { ctx = o.context() || {}; } catch (e) { ctx = {}; }
    var dirty = false; try { dirty = !!(o.dirty && o.dirty()); } catch (e) {}
    if (dirty) {
      var k = await ask('Unsaved changes here. Save them first, so ' + st.name + ' opens exactly what you see?', ['Save and open', 'Open without saving', 'Cancel']);
      if (k !== 0 && k !== 1) return;
      if (k === 0) {
        var ok = false; try { ok = (await o.save()) !== false && !(o.dirty && o.dirty()); } catch (e) { ok = false; }
        if (!ok && await ask('Could not save here (see the status line). Open ' + st.name + ' anyway? It shows what is on disk.', ['Open anyway', 'Cancel']) !== 0) return;
      }
    }
    open(st, ctx, o);
  }
  /* o: {self: studio id, at: element the dropdown goes after, context: () => {char, base, file, action},
         dirty: () => bool, save: async () => false on failure, status: (text) => void} */
  function mount(o) {
    var sel = document.createElement('select');
    sel.id = 'editIn'; sel.setAttribute('aria-label', 'Edit in another studio');
    sel.title = 'Carry what you are working on over to another studio (saves first if you want): it opens in its own tab on the same character / body / action';
    sel.innerHTML = '<option value="">Edit in…</option>' + STUDIOS.filter(function (s) { return s.id !== o.self; })
      .map(function (s) { return '<option value="' + s.id + '" title="' + s.note + '">' + s.name + '</option>'; }).join('');
    sel.onchange = function () { var st = STUDIOS.find(function (s) { return s.id === sel.value; }); sel.value = ''; if (st) go(o, st); };
    if (o.at && o.at.parentNode) o.at.parentNode.insertBefore(sel, o.at.nextSibling); else document.body.appendChild(sel);
    return sel;
  }
  return {STUDIOS: STUDIOS, mount: mount, params: params, take: take, url: url};
})();
