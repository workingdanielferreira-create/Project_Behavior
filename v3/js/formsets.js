'use strict';
/* Per-transformation movesets (Doodo 2026-12-12): every action can look and play differently in each form
   (FX, reach, colour, movement, conditions, camera ... anything in its FX Studio 3D settings).
   Data, fxkit file: form_sets = {"1": {<action>: {settings: action_settings[a] | null, effects: [effects of a]}}, "2": ...}
   An action a form leaves alone INHERITS: Form N plays the version of the nearest form at or below N that has its own
   (Form 2 without its own = Form 1's, Form 1 without its own = the base). An override replaces the WHOLE action (its
   settings + all its effects); timing, clips and everything else in the file stay shared. `in_forms` (Usable in) is
   always the base's. Shared by the game (realkits.js: one kit per form, forms3d.js swaps it) and FX Studio 3D (the
   "Editing moveset" picker edits a form's view, folded back into the file). */
(function (G) {
  const NOT_GLOBAL = {effects: 1, action_settings: 1, form_sets: 1};
  const SHARED_AS = ['in_forms'];   // per action, always the base's
  const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
  function nForms(F) { return F && F.transform3d && Array.isArray(F.transform3d.forms) ? Math.min(5, F.transform3d.forms.length) : 0; }
  function sets(F) { return F && F.form_sets && typeof F.form_sets === 'object' ? F.form_sets : {}; }
  // the form (1..n) whose own version of action a Form n plays; 0 = the base
  function owner(F, a, n) { const S = sets(F); for (let m = Math.min(n, nForms(F)); m >= 1; m--) { const s = S[m]; if (s && s[a]) return m; } return 0; }
  function has(F) { const S = sets(F); for (const m in S) if (S[m] && Object.keys(S[m]).length) return true; return false; }
  function strip(st) { if (!st || typeof st !== 'object') return null; const o = clone(st); SHARED_AS.forEach(k => delete o[k]); return Object.keys(o).length ? o : null; }
  // action a as Form n gets it: {settings (no in_forms), effects}
  function entryOf(F, a, n) {
    const m = owner(F, a, n);
    if (m) { const e = sets(F)[m][a]; return {settings: strip(e.settings), effects: clone(e.effects || [])}; }
    return {settings: strip((F.action_settings || {})[a]), effects: clone((F.effects || []).filter(e => e.action === a))};
  }
  // the whole fxkit as Form n plays it (n = 0: a plain copy without form_sets)
  function view(F, n) {
    const V = clone(F) || {}; delete V.form_sets; if (!n) return V;
    const S = sets(F); const acts = {};
    for (let m = 1; m <= Math.min(n, nForms(F)); m++) for (const a in (S[m] || {})) acts[a] = 1;
    for (const a in acts) {
      const E = entryOf(F, a, n), keep = {}; const B = (F.action_settings || {})[a] || {};
      SHARED_AS.forEach(k => { if (B[k] !== undefined) keep[k] = clone(B[k]); });
      const st = Object.assign({}, E.settings || {}, keep);
      V.action_settings = V.action_settings || {};
      if (Object.keys(st).length) V.action_settings[a] = st; else delete V.action_settings[a];
      V.effects = (V.effects || []).filter(e => e.action !== a).concat(E.effects.map(e => Object.assign(e, {action: a})));
    }
    return V;
  }
  // drop the sets of forms that no longer exist
  function prune(F) {
    if (!F || !F.form_sets) return F; const n = nForms(F);
    for (const m in F.form_sets) if (!(+m >= 1 && +m <= n) || !F.form_sets[m] || !Object.keys(F.form_sets[m]).length) delete F.form_sets[m];
    if (!Object.keys(F.form_sets).length) delete F.form_sets; return F;
  }
  // fold an edited view V of Form n back into the file F (in place, returns F): everything but the actions -> the file;
  // per action: the same as what Form n would inherit = no override, else its own (whole) version
  function fold(F, V, n) {
    if (!n) return V;
    for (const k in V) if (!NOT_GLOBAL[k]) F[k] = clone(V[k]);
    for (const k in F) if (!NOT_GLOBAL[k] && !(k in V)) delete F[k];
    const acts = {}; (V.effects || []).forEach(e => { if (e.action) acts[e.action] = 1; }); Object.keys(V.action_settings || {}).forEach(a => { acts[a] = 1; });
    (F.effects || []).forEach(e => { if (e.action) acts[e.action] = 1; }); Object.keys(F.action_settings || {}).forEach(a => { acts[a] = 1; });
    const S = F.form_sets || (F.form_sets = {}), mine = S[n] || (S[n] = {});
    for (const a in acts) {
      // shared per action settings (Usable in) belong to the base
      const VA = (V.action_settings || {})[a];
      SHARED_AS.forEach(k => { const v = VA ? VA[k] : undefined; const A = F.action_settings || (F.action_settings = {});
        if (v === undefined) { if (A[a]) { delete A[a][k]; if (!Object.keys(A[a]).length) delete A[a]; } }
        else (A[a] || (A[a] = {}))[k] = clone(v); });
      delete mine[a];
      const inh = entryOf(F, a, n);   // what Form n gets without its own
      const own = {settings: strip(VA), effects: clone((V.effects || []).filter(e => e.action === a))};
      if (JSON.stringify(own) !== JSON.stringify(inh)) mine[a] = own;
    }
    return prune(F);
  }
  // forget Form n's own version of action a (it inherits again)
  function reset(F, a, n) { const S = sets(F); if (S[n]) delete S[n][a]; return prune(F); }
  G.FORMSETS = {nForms, owner, has, view, fold, prune, reset, entryOf};
})(typeof window !== 'undefined' ? window : globalThis);
