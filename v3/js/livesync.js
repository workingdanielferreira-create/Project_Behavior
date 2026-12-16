'use strict';
/* Live sync between the V3 studios (Daniel 2026-12-16: "pick up changes between each other when a change is saved
   from any one"). Rig Studio 3D, Character Studio 3D, Rig Forge 3D and FX Studio 3D all work on the same linked
   characters folder. Each one tells this file which files it is showing right now (paths under characters/); every
   POLL_MS (and straight away when its window gets focus, or another studio says it saved) the files' "last modified
   + size" are compared with what was seen before, and the studio's onChange(paths) runs for the ones that changed.
   The studio then reloads what changed: quietly when nothing is unsaved, merged with its own unsaved edits where it
   can (PBSafe.merge3), or after asking (PBSync.ask) when it cannot.
   - Own saves never count: a studio wraps its save in PBSync.hold() / PBSync.release(); release re-reads the stamps,
     so what it just wrote is "seen", then pings the other studios.
   - The ping (BroadcastChannel + a localStorage key) is only a shortcut; the poll alone is enough, so it also works
     where pages opened from disk cannot talk to each other (file:// on Windows).
   - A file that cannot be read (folder access not given yet) is skipped, never treated as deleted.
   Plain script: global PBSync. */
var PBSync = (function () {
  var POLL_MS = 1500, KEY = 'pbV3Saved', NAME = 'pb_v3_saves';
  var me = Math.random().toString(36).slice(2), watchers = [], holds = 0, bc = null;

  /* "lastModified:size", '-' = no such file, null = cannot tell (no access, no folder) */
  async function stampOf(dir, path) {
    if (!dir || !path) return null;
    try {
      var p = String(path).split('/').filter(Boolean), h = dir;
      for (var i = 0; i < p.length - 1; i++) h = await h.getDirectoryHandle(p[i]);
      var f = await (await h.getFileHandle(p[p.length - 1])).getFile();
      return f.lastModified + ':' + f.size;
    } catch (e) {
      return e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') ? '-' : null;
    }
  }
  function list(w) {
    var out = [];
    try { (w.opt.files() || []).forEach(function (p) { if (p && out.indexOf(p) < 0) out.push(p); }); } catch (e) {}
    return out;
  }
  /* read every stamp; the first sight of a file only records it; returns the files that changed */
  async function scan(w, dir) {
    var files = list(w), changed = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], s = await stampOf(dir, f);
      if (s === null) continue;
      if (!(f in w.seen)) { w.seen[f] = s; continue; }
      if (w.seen[f] !== s) { w.seen[f] = s; changed.push(f); }
    }
    return changed;
  }
  async function check(w, record) {
    if (w.busy || holds > 0) return;
    var dir = w.opt.dir(); if (!dir) return;
    if (w.dir !== dir) { w.dir = dir; w.seen = {}; }   // another folder: start over
    w.busy = true;
    try {
      var changed = await scan(w, dir);
      if (changed.length && !record && holds === 0) {
        try { await w.opt.onChange(changed); } catch (e) { console.error('PBSync: reloading ' + changed.join(', ') + ' failed', e); }
        await scan(w, dir);   // what the reload opened (other files now) counts as seen
      }
    } finally { w.busy = false; }
  }
  function checkAll() { watchers.forEach(function (w) { check(w, false); }); }

  /* opt: {dir: () => characters folder handle | null, files: () => [paths under characters/],
          onChange: async (changedPaths) => {...}} */
  function watch(opt) {
    var w = {opt: opt, seen: {}, dir: null, busy: false};
    watchers.push(w);
    if (watchers.length === 1) {
      setInterval(function () { if (!document.hidden) checkAll(); }, POLL_MS);
      window.addEventListener('focus', checkAll);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) checkAll(); });
      window.addEventListener('storage', function (e) { if (e.key === KEY) checkAll(); });
      try { bc = new BroadcastChannel(NAME); bc.onmessage = function (e) { if (!e.data || e.data.from !== me) checkAll(); }; } catch (e) { bc = null; }
    }
    return w;
  }
  /* around this studio's own saves */
  function hold() { holds++; }
  async function release() {
    holds = Math.max(0, holds - 1); if (holds) return;
    for (var i = 0; i < watchers.length; i++) {   // what was just written = seen (never reloaded here)
      var w = watchers[i], dir = w.opt.dir(); if (!dir || w.dir !== dir) continue;
      var files = list(w);
      for (var j = 0; j < files.length; j++) { var s = await stampOf(dir, files[j]); if (s !== null) w.seen[files[j]] = s; }   // new files too
    }
    try { if (bc) bc.postMessage({from: me, t: Date.now()}); } catch (e) {}
    try { localStorage.setItem(KEY, me + ':' + Date.now()); } catch (e) {}
  }
  /* after this studio opened something new: its files count as seen from now on */
  function seen() { watchers.forEach(function (w) { check(w, true); }); }

  /* a small bar at the top: text + buttons; resolves with the index of the button clicked (a newer ask replaces it) */
  var bar = null, barDone = null;
  function ask(text, buttons) {
    if (barDone) { barDone(-1); barDone = null; }
    if (!bar) {
      bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:99999;max-width:640px;' +
        'background:#20283f;color:#e6e9f5;border:1px solid #ffd27a;border-radius:6px;padding:9px 12px;' +
        'font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.5)';
      document.body.appendChild(bar);
    }
    bar.innerHTML = ''; bar.hidden = false;
    var t = document.createElement('div'); t.textContent = text; t.style.marginBottom = '7px'; bar.appendChild(t);
    return new Promise(function (res) {
      barDone = res;
      buttons.forEach(function (b, i) {
        var e = document.createElement('button'); e.type = 'button'; e.textContent = b; e.style.marginRight = '6px';
        e.onclick = function () { bar.hidden = true; barDone = null; res(i); };
        bar.appendChild(e);
      });
    });
  }
  function dismiss() { if (bar) bar.hidden = true; if (barDone) { barDone(-1); barDone = null; } }
  var ownName = function (p) { return String(p).split('/').pop(); };

  return {watch: watch, hold: hold, release: release, seen: seen, ask: ask, dismiss: dismiss, stampOf: stampOf, name: ownName, POLL_MS: POLL_MS};
})();
