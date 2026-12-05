'use strict';
/* Safe saves for character files (Daniel 2026-12-05: "rig forge keeps deleting my fx studio changes").
   Rig Forge 3D and FX Studio 3D both write characters/<name>/<name>.fxkit.json (Rig Forge 3D also character.json).
   Each tool used to read the file ONCE when a character was opened and, on Save, write its whole in-memory copy
   back, so a Save in one tool threw away everything the other tool had saved since. Now every save:
     1. reads the file as it is on disk right now;
     2. merges: base = the copy this tool opened (or last saved), mine = this tool's copy now, theirs = the disk.
        What only one side changed is kept; when both changed the same value, this tool's value is used and the
        path is reported (merge3, key by key; lists of objects with an `id` merge item by item);
     3. copies the file on disk to characters/<name>/_backups/<file>.<date-time>.json (the last KEEP copies are
        kept; _backups/ is gitignored, never uploaded or packed);
     4. writes the merged result.
   Shared by v3/tools/rigforge3d.html and v3/tools/fxstudio3d.html (plain script: global PBSafe). */
var PBSafe = (function () {
  var KEEP = 30, DIR = '_backups';
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  /* canonical text of a value (object keys sorted) so the same data reads the same whatever its key order */
  function canon(v) {
    if (v === undefined) return 'undefined';
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (isObj(v)) return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
    return JSON.stringify(v);
  }
  function same(a, b) { return canon(a) === canon(b); }
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  /* every item an object with a unique string id: merged item by item */
  function idList(a) {
    if (!Array.isArray(a)) return false; var seen = {};
    for (var i = 0; i < a.length; i++) { var x = a[i]; if (!isObj(x) || typeof x.id !== 'string' || !x.id || seen[x.id]) return false; seen[x.id] = 1; }
    return true;
  }
  function byId(a) { var m = {}; (a || []).forEach(function (x) { m[x.id] = x; }); return m; }
  /* three-way merge; conflicts (both sides changed the same value differently) get `mine` and their path is pushed */
  function merge3(base, mine, theirs, path, conflicts) {
    path = path || ''; conflicts = conflicts || [];
    if (same(mine, base)) return clone(theirs);
    if (same(theirs, base) || same(mine, theirs)) return clone(mine);
    if (isObj(mine) && isObj(theirs)) {
      var b = isObj(base) ? base : {}, out = {}, keys = Object.keys(mine);
      Object.keys(theirs).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
      Object.keys(b).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
      keys.forEach(function (k) { var v = merge3(b[k], mine[k], theirs[k], path ? path + '.' + k : k, conflicts); if (v !== undefined) out[k] = v; });
      return out;
    }
    if (idList(mine) && idList(theirs) && (base === undefined || idList(base))) {
      var bm = byId(base), mm = byId(mine), tm = byId(theirs), out2 = [], done = {};
      var put = function (id) {
        if (done[id]) return; done[id] = 1;
        var v = merge3(bm[id], mm[id], tm[id], path + '[' + id + ']', conflicts); if (v !== undefined) out2.push(v);
      };
      mine.forEach(function (x) { put(x.id); });
      theirs.forEach(function (x) { put(x.id); });   // added by the other tool: after this tool's items
      return out2;
    }
    if (Array.isArray(mine) && Array.isArray(theirs) && Array.isArray(base) && mine.length === base.length && theirs.length === base.length &&
        mine.every(isObj) && theirs.every(isObj)) {   // same length lists of objects: item by item
      return mine.map(function (x, i) { return merge3(base[i], x, theirs[i], path + '[' + i + ']', conflicts); });
    }
    conflicts.push(path || '(whole file)');
    return clone(mine);
  }
  function stamp() {
    var d = new Date(), p = function (n, w) { return String(n).padStart(w || 2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + p(d.getMilliseconds(), 3);
  }
  async function readText(dir, name) {
    try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch (e) { return null; }
  }
  /* a file's bytes before it is overwritten (Rig Forge 3D's .glb) -> _backups; quiet on failure (the save goes on) */
  async function backupFile(dir, name) {
    try { var f = await (await dir.getFileHandle(name)).getFile(); await backup(dir, name, await f.arrayBuffer()); return true; }
    catch (e) { if (e && e.name !== 'NotFoundError') console.warn('PBSafe: backup of ' + name + ' failed', e); return false; }
  }
  async function writeText(dir, name, text) {
    var h = await dir.getFileHandle(name, {create: true}), w = await h.createWritable(); await w.write(text); await w.close();
  }
  /* copy `data` (the file as it was on disk: text or bytes) into dir/_backups/<stem>.<date-time>.<ext>, keep the
     newest KEEP copies of that file */
  async function backup(dir, name, data) {
    var bd = await dir.getDirectoryHandle(DIR, {create: true}), m = name.match(/^(.*?)(\.[A-Za-z0-9]+)?$/), stem = m[1], ext = m[2] || '';
    await writeText(bd, stem + '.' + stamp() + ext, data);
    var mine = [], tail = new RegExp('^\\d{8}-\\d{6}-\\d{3}' + ext.replace('.', '\\.') + '$');
    for await (var e of bd.values()) if (e.kind === 'file' && e.name.indexOf(stem + '.') === 0 && tail.test(e.name.slice(stem.length + 1))) mine.push(e.name);
    mine.sort();
    for (var i = 0; i < mine.length - KEEP; i++) { try { await bd.removeEntry(mine[i]); } catch (err) { /* in use: next save */ } }
  }
  /* The save itself. dir = the folder handle, name = file name, base = what this tool opened (or last saved),
     mine = what it holds now. Returns {merged (write this into the tool), theirs (the disk's version), outside (true = the
     disk had changes from somewhere else, now merged in), conflicts [paths], backedUp}. A file that will not parse is backed up and
     replaced by mine (nothing to merge). */
  async function saveJson(dir, name, base, mine) {
    var disk = await readText(dir, name), theirs, outside = false, conflicts = [], merged = mine;
    if (disk != null) { try { theirs = JSON.parse(disk); } catch (e) { theirs = undefined; } }
    if (theirs !== undefined && base !== undefined && !same(theirs, base)) {
      outside = true; merged = merge3(base, mine, theirs, '', conflicts);
    }
    var text = JSON.stringify(merged, null, 1) + '\n', backedUp = false;
    if (disk != null && disk !== text) { try { await backup(dir, name, disk); backedUp = true; } catch (e) { console.warn('PBSafe: backup failed', e); } }
    await writeText(dir, name, text);
    return {merged: merged, theirs: theirs, outside: outside, conflicts: conflicts, backedUp: backedUp};
  }
  /* a short status line for a save result */
  function note(r, file) {
    if (!r.outside) return '';
    return ' Merged with changes saved to ' + file + ' from another tool since it was opened' +
      (r.conflicts.length ? ' (' + r.conflicts.length + ' value' + (r.conflicts.length > 1 ? 's' : '') + ' changed in both: this save\'s kept, e.g. ' + r.conflicts.slice(0, 3).join(', ') + '; the other version is in _backups)' : ', nothing lost') + '.';
  }
  return {merge3: merge3, same: same, clone: clone, canon: canon, saveJson: saveJson, backup: backup, backupFile: backupFile, note: note, KEEP: KEEP, DIR: DIR};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PBSafe;
