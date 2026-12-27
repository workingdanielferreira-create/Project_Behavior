'use strict';
/* Stance actions + weapon variants (Daniel 2026-12-05, Blademaster's attack_special "Arsenal Answer": K plays the version
   of the weapon in his hand - katana = a parry stance + counter, nodachi = a launcher, greatsword = a drag wave).

   Weapon variants: action_settings[a].by_weapon = {weapon id: action name} on a slot action (attack_special,
   attack_special_2, ultimate). realkits.js builds them into def.wvar; startAct (combat.js) plays the variant of the
   weapon the body holds at that moment (glbody.js glbSwap G.wid: the weapon of the clip playing, so a K pressed while
   the string's greatsword is still out = the greatsword version; back on the resting weapon = the plain action).
   The slot's cooldown, conditions and key are shared.

   Stance: action_settings[a].stance3d (realkits.js stanceCfg3d) = {on, at_s, max_ms, min_ms, counter, counter_px,
   lunge_px, close_px, ai_px}. The action plays to its guard frame (at_s s into the clip; -1 = the body's pb_body.stance[clip])
   and stands there: the clip, its FX lane and its movement hold (as a hold.js charge) and the fighter's parry window
   (parry.js) is held open as PERFECT. Your fighter: while the key that started it (K / L / I) stays down, the AI:
   while an enemy is within ai_px - both at least min_ms and at most max_ms. Then the rest of the clip plays (the guard
   lowers; a short normal parry cooldown follows). A melee hit parried in the stance (parryOnHit: no damage, the attacker
   staggered, the counter window open) by an attacker within counter_px cuts the stance into the `counter` action at
   once (lunging up to lunge_px in to close_px of it; an FX hit parried this way staggers its caster as a melee parry does); a shot or
   FX from farther away is only turned by the parry and the stance holds on. */
const STANCE_KEY={special:'KeyK',special2:'KeyL',ult:'KeyI'};
const STANCE_SAFE_MS=300;   // after a stance parry the window stays perfect this long (into the counter's first frames)
// startAct (combat.js): the weapon in hand picks the variant
function wvPick(f,d){if(!d||!d.wvar||!f.glb)return d;return d.wvar[f.glb.wid||'']||d;}
// startAct: a stance action's state
function stanceInit(f,a){const S=a.def.stance;if(!S)return;let at=S.at_s;
  if(!(at>=0)){const B=f.glb&&f.glb.body;at=B&&B.stance?+B.stance[a.def.n2d]:NaN;}
  if(!(at>=0))at=a.def.dur/1000*.4;
  a.stance={cfg:S,frame:Math.max(1,Math.round(at*1000/TICK)),held:0,on:false,rel:false,
    key:typeof playerDriven==='function'&&playerDriven(f)?STANCE_KEY[a.kind]||null:null};}
function stanceFoeNear(f,px){const L=typeof foesOf==='function'?foesOf(f.side):[enemyOf(f)];
  for(const e of L)if(e&&e.on&&!e.ko&&e.gone<=0&&Math.hypot(e.x-f.x,e.y-f.y)<=px)return true;return false;}
// fighter.js action timeline: true = it handled this tick (the stance stands), false = the clip runs on as usual
function stanceStep(f,a){const s=a.stance;if(!s||s.rel)return false;
  if(a.t<s.frame){a.freeze=false;return false;}   // rising into the guard
  const S=s.cfg;
  if(!s.on){s.on=true;a.t=s.frame;parryOpen(f,'perfect',!!s.key);}   // the window ring, once
  s.held+=TICK;
  let keep=s.key?!!keys[s.key]:stanceFoeNear(f,S.ai_px);
  if(s.held<S.min_ms)keep=true;if(s.held>=S.max_ms)keep=false;
  const st=pstate(f);
  if(!keep){s.rel=true;a.freeze=false;st.until=tick;st.grade=null;st.cd=tick+ms2t(parryCfg(f).cooldownMs);return false;}
  st.until=tick+1;st.grade='perfect';st.cd=st.until;   // held open, perfect, every tick it stands
  a.freeze=true;a.gseek=true;return true;}
// parry.js parryOnHit, a perfect parry of a melee hit: in a stance -> its counter. True = the counter takes over.
function stanceParried(t,a){const A=t.act,s=A&&A.stance;if(!s||!s.on||s.rel)return false;const S=s.cfg;
  if(!S.counter||!a||a===t||a.ko||Math.hypot(a.x-t.x,a.y-t.y)>S.counter_px)return false;
  const d=t.k.defOf&&t.k.defOf(S.counter);if(!d)return false;
  s.rel=true;const pc=parryCfg(t),st=pstate(t);
  if(a.stun<=0||a.stunKind!=='stag')stun(a,pc.staggerMs,'stag');a.lastWhiff=true;st.counterOn=a;st.counterUntil=tick+ms2t(pc.counterMs);   // parried FX / shots open the attacker too
  st.until=tick+ms2t(STANCE_SAFE_MS);st.grade='perfect';   // the parried FX re-tries its hit: still turned while the counter comes out
  later(40,()=>{if(t.ko||!t.on||t.act!==A)return;endAct(t);
    const D=Object.assign({},d,{lunge:null,armor:Math.max(d.armor||0,3)});startAct(t,D,A.kind,S.counter);   // armoured: only a blowback-weight hit cuts the counter
    if(!a.ko&&a.on){a.vx=a.vy=0;const dx=a.x-t.x,dy=a.y-t.y,dd=Math.hypot(dx,dy)||1,want=Math.min(S.lunge_px,Math.max(0,dd-S.close_px));   // in to close_px of it (the cut's reach)
      if(!youFree(t)){t.face=Math.atan2(dy,dx);if(want>6){t.snapCd=0;snapTo(t,t.x+dx/dd*want,t.y+dy/dd*want,false,true,a.z);}}}   // combo.js youFree: you, not locked on = the counter plays where you stand
    if(t.side===0||a.side===0)callout('COUNTER',t.k.name+' answers','#29f0ff',.6,true);});
  return true;}
