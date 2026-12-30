'use strict';
/* Hit assist (Mr D 2026-12-30: "make it much easier for me to hit the enemy", the weapon swing slash). Shared by the game
   and FX Studio 3D (section "Hit assist"). Data, characters/<name>/<name>.fxkit.json:
     hit_assist                      = the whole character's setting (missing = Normal, your fighter only)
     action_settings[a].hit_assist   = one action's own version (missing / {level: 'same'} = the character's)
   {level: off | light | normal | strong | custom, who: you | all, + the numbers below (read only when level is custom)}
     grow_m    the slash also hits this far outside where it is drawn, measured to the enemy's whole body (feet to head)
               instead of only a ball round its middle (fx3d.js Runner.swingHits)
     arc_deg   whiff rescue: an enemy inside this arc in front of the fighter, within the slash's own reach + reach_m, that the
     reach_m   blade itself missed, is hit at the moment the slash passes closest to it. Only when nothing else of the slash hit
               it, so it never adds damage to a clean hit
     step_m    the attack slides the fighter up to this far toward its target when the target is out of the blade's reach
     turn_deg  the attack turns the fighter to an enemy inside this arc in front of it
     free      off (default) = step + turn only on the enemy you are locked onto (T); on = also with no lock, on the nearest
               enemy in front within free_m (Mr D 2026-12-27: no aiming without a lock, so this one is his switch to flip)
   Defences (dodge, parry, block) still work: the assist only decides whether the slash touches. */
(function (G) {
  const NUM = {grow_m: 0.3, arc_deg: 130, reach_m: 0.45, step_m: 1.2, turn_deg: 90, free_m: 4};
  const LEVELS = {
    off: {grow_m: 0, arc_deg: 0, reach_m: 0, step_m: 0, turn_deg: 0},
    light: {grow_m: 0.15, arc_deg: 90, reach_m: 0.2, step_m: 0.6, turn_deg: 60},
    normal: {grow_m: 0.3, arc_deg: 130, reach_m: 0.45, step_m: 1.2, turn_deg: 90},
    strong: {grow_m: 0.5, arc_deg: 180, reach_m: 0.9, step_m: 2, turn_deg: 140}
  };
  const MAX = {grow_m: 5, arc_deg: 360, reach_m: 10, step_m: 10, turn_deg: 360, free_m: 30};
  // one raw block, cleaned: every number filled in from its level (custom = its own numbers)
  function cfg(s) {
    s = s && typeof s === 'object' ? s : {};
    const level = s.level === 'custom' || LEVELS[s.level] ? s.level : 'normal', c = {level, who: s.who === 'all' ? 'all' : 'you', free: !!s.free};
    for (const k in NUM) { const own = level === 'custom' || k === 'free_m', v = +s[k];
      c[k] = own ? Math.max(0, Math.min(MAX[k], s[k] != null && isFinite(v) ? v : NUM[k])) : LEVELS[level][k]; }
    c.on = level !== 'off';
    return c;
  }
  // the setting action a plays with: its own, else the character's
  function of(fxkit, a) {
    const F = fxkit || {}, as = a && F.action_settings && F.action_settings[a], own = as && as.hit_assist;
    return cfg(own && own.level && own.level !== 'same' ? own : F.hit_assist);
  }
  G.HITASSIST = {NUM, LEVELS, cfg, of};
})(typeof window !== 'undefined' ? window : globalThis);

/* ---- the game: turn and step in as the attack starts (combat.js startAct, fighter.js, fxlive.js mv3Place) ---- */
const HA_STOP_M=1.25,HA_MS=150;   // steps in to this far from the target (body centres; a slash pushed out past the blade, out_m, stops that much sooner), over this long
// f's assist for the action def, or null (off / not a hitting slash / not this fighter's)
function haOf(f,def){if(!f||!def||!def.n2d||!f.k.src)return null;const F=f.fx3?f.fx3.run.o.fx:f.k.src.fxkit,as=((F||{}).action_settings||{})[def.n2d],sw=as&&as.swing3d;
  if(!sw||!sw.on)return null;const c=HITASSIST.of(F,def.n2d);if(!c.on||!(c.who==='all'||youCtl(f)))return null;c.stop=HA_STOP_M+Math.max(0,+sw.out_m||0)*.8;return c;}
function haAng(f,t){return Math.abs(((Math.atan2(t.y-f.y,t.x-f.x)-f.face+Math.PI)%TAU+TAU)%TAU-Math.PI)*180/Math.PI;}
// who the attack turns / steps to: the one aimed at (combo.js aimOf: your lock, the AI's opponent), else with `free` the nearest in front
function haTarget(f,c){const ok=t=>t&&t.on&&!t.ko&&!t.phantom&&!(t.gone>0);const e=aimOf(f);if(e)return ok(e)?e:null;if(!c.free)return null;
  let best=null,bd=c.free_m/K;for(const t of foesOf(f.side)){if(!ok(t)||haAng(f,t)>c.turn_deg/2)continue;const d=Math.hypot(t.x-f.x,t.y-f.y,(t.z||0)-(f.z||0));if(d<bd){bd=d;best=t;}}return best;}
// before the action's movement is planned: face the target, so a free movement goes toward it
function haTurn(f,def,kind){f.haT=null;const c=kind==='react'?null:haOf(f,def);if(!c)return;const t=haTarget(f,c);if(!t)return;
  if(haAng(f,t)<=c.turn_deg/2)f.face=Math.atan2(t.y-f.y,t.x-f.x);f.haT={c,t};}
// after it is planned: how far to slide in. A movement measured from the target, homing or bounded closes the gap itself
function haStart(f,a){const q=f.haT;f.haT=null;a.ha=null;if(!q||!(q.c.step_m>0))return;const t=q.t,P=f.mv3&&f.mv3.plan;let own=0,back=0;
  if(P){if(!P.self||P.track||P.bound||P.ut3)return;const dx=t.x-f.x,dy=t.y-f.y,l=Math.hypot(dx,dy)||1,v=new THREE.Vector3(),x0=f.x*K,y0=f.y*K;
    for(let i=1;i<=16;i++){P.at(P.total*i/16,v);const m=((v.x-x0)*dx+(v.z-y0)*dy)/l;own=Math.max(own,m);back=Math.min(back,m);}
    if(back<-.3)return;}   // a slash that backs away keeps its distance
    // what its own steps already cover
  const gap=Math.hypot(t.x-f.x,t.y-f.y)*K-(t.hitR?Math.max(0,t.hitR-.45):0)-own-q.c.stop;
  if(gap>.05)a.ha={t,stop:q.c.stop,left:Math.min(q.c.step_m,gap)/K,v:Math.min(q.c.step_m,gap)/K/(HA_MS/TICK),x:0,y:0};}
// each tick of the action, before its movement (fighter.js): slide on toward where the target is now
function haStep(f,a){const s=a&&a.ha;if(!s||!(s.left>0)||a.freeze)return;const t=s.t;if(!t.on||t.ko||t.gone>0||f.stun>0){s.left=0;return;}
  const dx=t.x-f.x,dy=t.y-f.y,d=Math.hypot(dx,dy),stop=(s.stop+(t.hitR?Math.max(0,t.hitR-.45):0))/K,m=Math.min(s.v,s.left,Math.max(0,d-stop));if(!(m>0)){s.left=0;return;}
  s.left-=m;s.x+=dx/d*m;s.y+=dy/d*m;if(!f.mv3){f.x=clamp(f.x+dx/d*m,30,W-30);f.y=clamp(f.y+dy/d*m,30,H-30);}}
// a rescue that lands as the action ends (fx3d.js swingNetEnd): only when the action old played out or the next chain hit took
// over (a dodge, jump, block or stun that cut it lands nothing), and as old's own hit (its multipliers, stagger, hit stop)
function haEnd(f,old,go){const now=f.act,chained=now&&now.kind==='normal'&&old.kind==='normal';if(f.stun>0||!(chained||old.t*TICK>=(old.def.dur||0)-TICK))return;
  const landed=f.landedThisAct;f.act=old;f.landedThisAct=false;try{go();}finally{const hit=f.landedThisAct;if(f.act===old){f.act=now;f.landedThisAct=now?landed:landed||hit;}if(hit)f.lastWhiff=false;}}
