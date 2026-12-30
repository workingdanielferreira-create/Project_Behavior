'use strict';
/* Parry & block (Daniel 2026-12-11; replaces the 2026-12-06 yellow / red phase parry). Every attack, ultimates included.
   TAP parry (right mouse / Ctrl+Space / pad LB) = a TIMED parry, graded by how soon after the press the hit lands:
     0 .. settings.ppPerfectMs (150)        PERFECT: what hit you decides the result (below)
     .. settings.ppGoodMs (350)              GOOD: damage cut ppBlockPct (60 %), no knockback
     nothing by then                         WHIFF: ppWhiffMs (300) recovery before the next parry; the hit lands in full
   KEEP HOLDING after the press = BLOCK (also right after a parry, so a string stays covered): you move at full speed
   (Mr D 2026-12-30) but cannot attack, dash or jump; every hit (shots too, nothing deflected) is cut ppBlockPct with no knockback. Let go to act.
   PERFECT by what hit you:
     projectile  reflected at its owner (can hurt it)                              attacker's stagger bar +ppTimedTgtPct
     beam        deflected (ranged / no weapon) or split (weapon holder), cut at you
     ranged melee (weapon hit from ppMeleeM, 10 m, or further): attacker knocked back + staggered ppCounterStagMs   +bar
     melee       its attack hit away, attacker staggered ppMeleeStagMs                                             +bar
   BY THE ATTACK'S KEY (Daniel 2026-12-12): a perfect parry of a J attack (attack_normal chain, air / dash normals) is a plain
   DEFLECT: the hit is turned aside, nothing more (a shot glances off, a beam is turned, a weapon hit is knocked away; the
   attacker keeps its string unless ppDeflectStagMs > 0; no counter window). K / L attacks (specials, where real damage is at
   stake) get the full result above + the COUNTER. Ultimates: unchanged (the full result + counter as before).
   COUNTER (melee / ranged melee): you get ppCounterWinMs (600) to press J -> parry_counter (else your next normal attack),
   with the 150 % counter damage of parry.js. The AI counters on its own.
   SLOW-MO (ppSlowOn): an enemy J / K / L attack coming at YOUR fighter slows the fight to ppSlowPct % for up to ppSlowMs
   (sim ms, eased back at the end, never past the contact) as its ring appears, once per attack, ppSlowCdMs apart.
   THE RING: one ring round the ATTACKER (Doodo 2026-12-12) closes onto it as the nearest hit comes in (ppRingLeadMs ahead) and touches at
   contact: white = early, blue = the good band, gold = the perfect band. It replaces the glint (hittime.js keeps its sound).
   AI: once per threat rolls aiPerfectPct / aiGoodPct / aiBlockPct (kit.parry overrides; while stunned recoverPct = a
   perfect parry-back). Settings > AI parries off = none. ppOn off = the old parry.js window for everything. */
let PP_INST=null;   // fxlive.js fxHit: the FX instance about to hit (read by combat.js damage)
const ppOn=()=>settings.ppOn!==false;
function ppS(f){return f.pp||(f.pp={mode:null,pressAt:0,until:0,holdOk:false,aiHold:false,blockSay:-1e9,quiet:0,dt:1e9,src:null,
  plan:null,rolledKey:null,tier:null,srcKey:null,ringT:null,counterOn:null,counterUntil:-1,done:new WeakMap(),beams:[],ring:null,prev:new WeakMap()});}
function ppAi(f){return Object.assign({aiPerfectPct:settings.aiPerfectPct,aiGoodPct:settings.aiGoodPct,aiBlockPct:settings.aiBlockPct,
  recoverPct:PARRY_DEFAULTS.recoverPct},f.k.parry||{});}
function ppBlocking(f){return !!(f&&f.pp&&f.pp.mode==='block');}
/* Upper body only while moving (glbody.js): the running action leaves him free to move at full speed. Defend actions by
   default; any other by FX Studio 3D's tick (action_settings[a].upper_body). Actions with their own movement stay whole-body. */
function upperAct(f){const a=f&&f.act,d=a&&a.def;if(!d||f.mv3||d.move3d||d.hop||d.upperBody===false||a.kind==='ult')return false;
  return d.upperBody===true||a.name==='parry'||a.name==='block'||/^defend/.test(a.name||'');}
function upperDoing(f){return f.act?upperAct(f):!!(f.parry>0||f.block>0||ppBlocking(f)||f.pw&&f.pw.until>=tick);}
// parry.js parryWindow(): 'perfect' / 'normal' (good band) while a timed parry is open, 'block' while blocking
function ppGrade(f){const p=f&&f.pp;if(!p||!p.mode)return null;if(p.mode==='block')return 'block';
  return (tick-p.pressAt)*TICK<=settings.ppPerfectMs?'perfect':'normal';}
// a hit due soon on f (HUD Parry key)
function ppSoon(f){return !!(f&&f.pp&&f.pp.dt<settings.ppRingLeadMs);}

// the nearest hit coming at t: p.dt = ms to it, p.src = its fighter
function ppScan(t){const p=ppS(t);let dtMin=1e9,src=null,tier=null,key=null;const take=(dt,a,tr,k)=>{if(dt<dtMin){dtMin=dt;src=a;tier=tr;key=k;}};
  const tx=(t.x-W/2)*K,tz=(t.y-H/2)*K;
  for(const a of foesOf(t.side)){if(!a||a.ko||!a.on||a.gone>0||a.phantom)continue;
    if(a.act&&a.act.kind!=='react'){const n=htNext(a,t,4000);if(n)take(n.dt,a,ppTierOf(a.act.kind,a.act.def&&a.act.def.n2d),ppKey(a));}
    for(const e of fxWorld(a)){if(!e.moving||!(e.dmg>0)||!e.H)continue;const i=e.inst,pv=p.prev.get(i);p.prev.set(i,{x:e.H.x,z:e.H.z,t:tick});
      if(e.prim==='beam'&&e.T){// a beam already across you = contact now
        const ax=e.T.x,az=e.T.z,bx=e.H.x-ax,bz=e.H.z-az,L2=bx*bx+bz*bz||1,u=clamp(((tx-ax)*bx+(tz-az)*bz)/L2,0,1);
        if(Math.hypot(ax+bx*u-tx,az+bz*u-tz)<(e.r||.3)+.5){take(0,a,ppFxTier(a,i),'fx:'+ppKey(a));continue;}}
      const hx=e.H.x,hz=e.H.z;
      if(!pv||pv.t!==tick-1)continue;   // its speed is known from the next tick
      const vx=(hx-pv.x)/DT,vz=(hz-pv.z)/DT,sp=Math.hypot(vx,vz);if(sp<.5)continue;
      const al=((tx-hx)*vx+(tz-hz)*vz)/sp;if(al<0)continue;const lat=Math.abs((tx-hx)*vz-(tz-hz)*vx)/sp;if(lat>(e.r||.3)+1.2)continue;
      take(al/sp*1000,a,ppFxTier(a,i),'fx:'+ppKey(a));}}
  for(const s of shots){if(s.side===t.side||Math.abs((s.z||0)-t.z)>200)continue;const dx=t.x-s.x,dy=t.y-s.y,sp=Math.hypot(s.vx,s.vy)||1;
    const al=(dx*s.vx+dy*s.vy)/sp;if(al<0)continue;if(Math.abs(dx*s.vy-dy*s.vx)/sp>70)continue;take(al/sp*1000,s.owner,s.akind?ppTierOf(s.akind)||'KL':'KL','s:'+ppKey(s.owner));}
  p.dt=dtMin;p.src=src;p.tier=tier;p.srcKey=key;return dtMin;}
const ppKey=a=>a?(a.key||a.k&&a.k.key||'a')+':'+a.side+':'+(a.nStarts||0):'';
// Which key an attack belongs to: 'J' (normals), 'KL' (specials), 'ult', or null (reactions / transforms = treated as KL).
// kind = startAct kind; name = the action's n2d name (FX Studio 3D action) when known.
function ppTierOf(kind,name){if(kind==='ult')return 'ult';if(kind==='normal')return 'J';if(kind==='special'||kind==='special2')return 'KL';
  const n=String(name||'');if(/^ultimate/.test(n))return 'ult';if(/normal/.test(n))return 'J';if(/special/.test(n))return 'KL';
  if(typeof kind==='string'&&kind.startsWith('x:'))return /normal/.test(kind)?'J':'KL';return kind?'KL':null;}
// the action an FX instance came from (its FX Studio action name) -> the slot it sits in on a's kit
function ppFxTier(a,inst){const nm=inst&&inst.fx&&inst.fx.action;if(!nm)return null;const k=a&&a.k||{};
  for(const sl of ['ult','special','special2'])if(k[sl]&&k[sl].n2d===nm)return sl==='ult'?'ult':'KL';
  if((k.normals||[]).some(d=>d&&d.n2d===nm))return 'J';return ppTierOf(null,nm);}
// the attack that hit t: the shot's / FX's own action first (the attacker may have moved on), else a's current action
function ppTier(a,shot,inst){if(shot&&shot.akind)return ppTierOf(shot.akind)||'KL';const fi=ppFxTier(a,inst);if(fi)return fi;
  const x=a&&a.act;return x?ppTierOf(x.kind,x.def&&x.def.n2d)||'KL':'KL';}

/* ---- slow-mo as an enemy attack comes at your fighter (main.js frame: ppSlowMul / ppSlowStep) ---- */
let PP_SLOW=0,PP_SLOW_LEN=1,PP_SLOW_NEXT=0,PP_SLOW_KEY=null;
function ppSlowMul(){if(PP_SLOW<=0)return 1;const s=clamp((settings.ppSlowPct||30)/100,.05,1),u=PP_SLOW/PP_SLOW_LEN;   // u: 1 -> 0 left
  return u>=.3?s:s+(1-s)*(1-u/.3);}   // the last 30 % eases back to full speed
function ppSlowStep(){if(PP_SLOW>0)PP_SLOW--;}
function ppSlowTry(f,p){if(!settings.ppSlowOn||!playerFig(f)||!p.src||!p.tier||p.tier==='ult'||p.dt>(settings.ppRingLeadMs||600))return;
  const key=p.srcKey;if(!key||key===PP_SLOW_KEY||tick<PP_SLOW_NEXT||PP_SLOW>0)return;
  PP_SLOW_KEY=key;const n=Math.max(1,Math.min(ms2t(settings.ppSlowMs||320),Math.ceil(p.dt/TICK)+1));PP_SLOW=PP_SLOW_LEN=n;
  PP_SLOW_NEXT=tick+n+ms2t(settings.ppSlowCdMs||0);}

// a timed parry starts (your press, or the AI's planned one)
function ppArm(f){const p=ppS(f),st=pstate(f);p.mode='timed';p.pressAt=tick;p.until=tick+ms2t(settings.ppGoodMs);p.holdOk=true;
  st.start=tick;st.until=p.until;st.grade='timed';st.player=playerFig(f);
  const g=new THREE.Mesh(new THREE.TorusGeometry(.55,.03,6,32),add(0xfff0b0,.9));g.rotation.x=Math.PI/2;g.position.copy(VA(f.x,f.y,f.z,1));
  temp(g,settings.ppGoodMs/1000,u=>{g.position.copy(VA(f.x,f.y,f.z,1));g.scale.setScalar(1.25-u*.35);g.material.opacity=.9*(1-u);
    g.material.color.setHex(u*settings.ppGoodMs<=settings.ppPerfectMs?0xfff0b0:0x9fc8ff);});}

// Per tick, every fielded fighter (fighter.js updFighter; training.js guard dummies).
function ppTick(f){const p=ppS(f);
  if(!ppOn()||f.ko||!f.on||f.gone>0){p.mode=null;p.plan=null;p.holdOk=p.aiHold=false;p.dt=1e9;ppRing(f);return;}
  ppScan(f);if(p.dt<1e9)p.quiet=0;else p.quiet++;
  if(!p.mode&&!dazed(f))ppSlowTry(f,p);
  if(p.quiet>ms2t(300)){p.rolledKey=null;p.plan=null;}
  const pl=playerFig(f),st=pstate(f);
  if(pl&&!parryHeld())p.holdOk=false;
  if(!pl&&p.aiHold&&p.quiet>ms2t(250))p.aiHold=false;
  if(dazed(f)){p.mode=null;p.holdOk=p.aiHold=false;p.plan=null;}
  const holding=p.holdOk&&(pl?parryHeld():p.aiHold);
  // the timed window ran out with no hit: still held = block, else a whiff and its recovery
  if(p.mode==='timed'&&tick>p.until){p.mode=null;
    if(!holding){st.grade='whiff';st.until=tick+ms2t(settings.ppWhiffMs);st.cd=st.until;}}
  if(!p.mode&&holding)p.mode='block';
  if(p.mode==='block'){if(!holding){p.mode=null;p.holdOk=p.aiHold=false;st.until=tick;st.grade=null;}else{st.until=tick+1;st.grade='block';}}
  // AI: one roll per threat, then a planned press / a block
  if(!pl&&settings.aiParry&&!(f.dummy&&f.dummy.beh==='stand')&&!dazed(f)&&p.src&&p.dt<=settings.ppRingLeadMs){const key=ppKey(p.src);
    if(key!==p.rolledKey){p.rolledKey=key;const c=ppAi(f),r=Math.random()*100;
      if(f.stun>0){if(r<c.recoverPct)p.plan={at:rnd(30,140)};}
      else if(r<c.aiPerfectPct)p.plan={at:rnd(30,140)};
      else if(r<c.aiPerfectPct+c.aiGoodPct)p.plan={at:rnd(170,330)};
      else if(r<c.aiPerfectPct+c.aiGoodPct+c.aiBlockPct&&!f.act&&parryReady(f)){p.holdOk=p.aiHold=true;p.mode='block';st.start=tick;st.until=tick+1;st.grade='block';}}}
  if(p.plan&&!p.mode&&p.dt<=p.plan.at){p.plan=null;if(parryReady(f)&&!dazed(f))ppArm(f);}
  ppBeams(f,p);ppRing(f);}

// Player press (input.js command 'Parry'): true = taken.
function ppPress(f){if(!f||f.ko||f.gone>0||dazed(f))return false;
  if(!ppOn())return parryPress(f);const p=ppS(f);
  if(p.mode==='timed'||!parryReady(f))return false;
  ppArm(f);stats.pParries++;return true;}

// J during the counter window after a perfect melee / ranged melee parry: true = the counter started
function ppCounterPress(f){const p=f&&f.pp;if(!p||!p.counterOn||tick>p.counterUntil)return false;const a=p.counterOn;p.counterOn=null;p.counterUntil=-1;
  if(a.ko||!a.on||f.stun>0||dazed(f))return false;
  p.mode=null;p.holdOk=false;const def=f.k.parryCounter;if(f.act)endAct(f);
  if(def){startAct(f,def,'normal','parry_counter');return true;}
  return !!tryAttack(f,a,true);}

// What hit t: 'projectile' | 'beam' | 'ranged' | 'melee'.
function ppKind(a,t,isShot,inst){if(inst&&inst.fx&&inst.fx.prim==='beam')return 'beam';if(isShot)return 'projectile';
  return Math.hypot(a.x-t.x,a.y-t.y)>=settings.ppMeleeM/K?'ranged':'melee';}
function ppTgtFill(a,t,pct){enSkill(t);if(a&&a!==t)stgAdd(a,stgCfg(a).max*pct/100,t);}
function ppKill(inst){if(inst){inst.age=Math.max(inst.age||0,inst.life||0);inst.dead=true;}}
// a stand-in shot from t: a projectile FX sent back
function ppSpawnShot(t,ang,dmg,tgt){const sp=1500;shoot(t,Math.cos(ang)*sp,Math.sin(ang)*sp,dmg,.16);const s=shots[shots.length-1];if(!s)return;
  s.x=t.x+Math.cos(ang)*50;s.y=t.y+Math.sin(ang)*50;s.z=t.z+40;
  if(tgt){const tt=Math.max(.05,Math.hypot(tgt.x-s.x,tgt.y-s.y)/sp);s.vz=clamp((tgt.z-s.z)/tt,-2500,2500);}else s.vz=rnd(-100,400);
  fx_streak(VA(s.x,s.y,s.z,1.1),VA(s.x+Math.cos(ang)*170,s.y+Math.sin(ang)*170,s.z,1.1),0xffe7a0,.05);}
function ppSay(t,a,big,small,col){if(t.side===0||a&&a.side===0)callout(big,small,col,.5,true);}
// a perfect parry on a (ranged) melee hit: the attacker staggered + pushed; your counter window (J), the AI's own counter
function ppCounter(t,a,ms,push){if(!a||a===t||a.ko)return;const c=parryCfg(t);if(ms>0){stun(a,ms,'stag');a.lastWhiff=true;}a.recoil=Math.min(1.2,a.recoil+.6);
  const dx=a.x-t.x,dy=a.y-t.y,d=Math.hypot(dx,dy)||1;a.vx+=dx/d*push;a.vy+=dy/d*push;
  const st=pstate(t);st.counterOn=a;st.counterUntil=tick+ms2t(Math.max(c.counterMs,settings.ppCounterWinMs));t.tp.mom=1;t.gapUntil=0;
  if(playerFig(t)){const p=ppS(t);p.counterOn=a;p.counterUntil=tick+ms2t(settings.ppCounterWinMs);return;}
  later(60,()=>{if(!t.on||t.ko||a.ko||t.stun>0)return;const def=t.k.parryCounter;
    if(def){if(t.act)endAct(t);startAct(t,def,'normal','parry_counter');return;}
    if(t.act&&t.act.kind!=='normal')return;if(t.act)endAct(t);if(t.k.rhythm!==false)enter(t,'punish');tryAttack(t,a,'ai');});}

/* combat.js damage() -> parry.js parryOnHit(): undefined = not this system's hit; {k, kb} = kept; null = taken outright. */
function ppHit(a,t,isShot,shot,dmg,inst){if(!ppOn()||!a||a===t)return;const p=ppS(t);
  if(ppNegated(t,inst))return null;   // a beam / slash already parried keeps missing
  if(!p.mode)return;
  const kind=ppKind(a,t,isShot,inst),c=parryCfg(t),cut={k:Math.max(0,1-settings.ppBlockPct/100),kb:0};
  director.cnt++;FXF=t;
  if(p.mode==='block'){fx_ring(t.x,t.y,0xb8c4d8,1.5,.18,1);fx_sparks(t.x,t.y,0xb8c4d8,6,4);
    if(tick-p.blockSay>ms2t(450)){p.blockSay=tick;SND.parry(t);ppSay(t,a,'BLOCK','','#b8c4d8');}return cut;}
  // timed: graded by the time since the press
  const el=(tick-p.pressAt)*TICK;p.mode=null;const st=pstate(t);
  if(el>settings.ppPerfectMs){SND.parry(t);fx_ring(t.x,t.y,0x9fc8ff,1.8,.22,1);fx_sparks(t.x,t.y,0x9fc8ff,10,6);
    ppSay(t,a,'PARRY','Good: damage cut','#9fc8ff');st.until=tick+ms2t(150);return cut;}
  // PERFECT
  if(inst)p.done.set(inst,kind==='beam'?Infinity:tick+ms2t(600));   // a beam stays off you while it lasts; a slash / blade for 0.6 s
  SND.perfect(t);stats.parries[t.side]++;if(t.side===0)stats.perfectParries++;st.start=tick;st.until=tick+ms2t(220);
  fx_ring(t.x,t.y,0xffc857,3.2,.3,1.1);fx_ring(t.x,t.y,0xffffff,2.2,.2,1.1);fx_sparks(t.x,t.y,0xffe7a0,26,9);
  hitstopMs=Math.max(hitstopMs,95);shake=Math.max(shake,.45);camPunch=Math.max(camPunch,.06);flash(.12);
  if(ppTier(a,shot,inst)==='J')return ppDeflect(t,a,kind,shot,inst,c,p);   // a J attack: turned aside, no counter
  if(kind==='projectile'){t.deflT=tick;const o=shot&&shot.owner||a;
    if(shot)parryShot(t,shot,c,'reflect');else{ppKill(inst);ppSpawnShot(t,Math.atan2(o.y-t.y,o.x-t.x),dmg,o);}
    ppTgtFill(o,t,settings.ppTimedTgtPct);ppSay(t,a,'PERFECT','Sent back','#ffc857');return null;}
  if(kind==='beam'){const split=!!t.k.melee;p.beams.push({inst,a,split,ang:rnd(0,TAU),n:0});
    ppTgtFill(a,t,settings.ppTimedTgtPct);ppSay(t,a,split?'SPLIT':'PERFECT',split?'Beam cut in two':'Beam turned aside','#ffc857');return null;}
  const pl=playerFig(t);
  if(kind==='ranged'){ppCounter(t,a,settings.ppCounterStagMs,320);ppTgtFill(a,t,settings.ppTimedTgtPct);
    ppSay(t,a,'PERFECT PARRY',pl?'Left click = counter':'Knocked back','#ffc857');return null;}
  // melee: the attack is hit away, then the counter
  {const g=rnd(0,TAU);fx_streak(VA(t.x,t.y,t.z,1.1),VA(t.x+Math.cos(g)*150,t.y+Math.sin(g)*150,t.z,1.1+rnd(-.3,.5)),0xffe7a0,.05);}
  ppCounter(t,a,settings.ppMeleeStagMs,240);ppTgtFill(a,t,settings.ppTimedTgtPct);
  ppSay(t,a,'PERFECT PARRY',pl?'Left click = counter':t.k.name+' counters','#ffc857');return null;}

// A perfect parry of a J (normal) attack: deflected, nothing more. The attacker's string goes on (Sekiro-style) unless
// settings.ppDeflectStagMs > 0; no counter window, no AI counter. Returns null (the hit is taken outright).
function ppDeflect(t,a,kind,shot,inst,c,p){const o=shot&&shot.owner||a;
  if(kind==='projectile'){t.deflT=tick;if(shot)parryShot(t,shot,c,'deflect');else ppKill(inst);
    ppTgtFill(o,t,settings.ppTimedTgtPct);ppSay(t,a,'DEFLECT','Glanced off','#ffe7a0');return null;}
  if(kind==='beam'){p.beams.push({inst,a,split:false,ang:rnd(0,TAU),n:0});ppTgtFill(a,t,settings.ppTimedTgtPct);ppSay(t,a,'DEFLECT','Beam turned aside','#ffe7a0');return null;}
  {const g=Math.atan2(a.y-t.y,a.x-t.x)+(Math.random()<.5?1:-1)*rnd(.6,1.3);fx_streak(VA(t.x,t.y,t.z,1.1),VA(t.x+Math.cos(g)*150,t.y+Math.sin(g)*150,t.z,1.1+rnd(-.3,.5)),0xffe7a0,.05);}
  if(a&&a!==t&&!a.ko){a.recoil=Math.min(1.2,a.recoil+.5);const dx=a.x-t.x,dy=a.y-t.y,d=Math.hypot(dx,dy)||1,push=kind==='ranged'?160:90;a.vx+=dx/d*push;a.vy+=dy/d*push;
    if(settings.ppDeflectStagMs>0){stun(a,settings.ppDeflectStagMs,'stag');a.lastWhiff=true;}}
  ppTgtFill(a,t,settings.ppTimedTgtPct);ppSay(t,a,'DEFLECT','',  '#ffe7a0');return null;}

// fxlive.js fxHit: an effect this fighter already parried does not come back
function ppNegated(t,inst){const u=inst&&t.pp&&t.pp.done.get(inst);return !!u&&tick<=u;}

// a perfect-parried beam: cut where it meets the defender, sparks fly off one way (deflect) or two (split)
function ppBeams(t,p){if(!p.beams.length)return;const tx=(t.x-W/2)*K,tz=(t.y-H/2)*K;
  for(let i=p.beams.length-1;i>=0;i--){const B=p.beams[i],inst=B.inst;
    if(!inst||inst.dead||inst.age>=inst.life||!B.a.on||B.a.ko){if(inst)inst.cap=null;p.beams.splice(i,1);continue;}
    const e=fxWorld(B.a).find(q=>q.inst===inst);if(!e||!e.T||!e.H)continue;const host=B.a.fx3&&B.a.fx3.run&&B.a.fx3.run.host;
    let px=0;try{const s=FXK.beamSegs(inst,host,1);if(s)px=Math.hypot(s.hx-s.tx,s.hy-s.ty);}catch(err){}
    const L=e.H.distanceTo(e.T);if(px>0&&L>1e-3){const k=px/L,dc=Math.hypot(tx-e.T.x,tz-e.T.z);if(dc<L)inst.cap=Math.max(1,dc*k);}
    if((B.n++)%3===0){const base=Math.atan2(e.H.z-e.T.z,e.H.x-e.T.x),c=VA(t.x,t.y,t.z,1.1);
      const out=B.split?[base+.55,base-.55]:[B.ang];for(const g of out)fx_streak(c,VA(t.x+Math.cos(g)*260,t.y+Math.sin(g)*260,t.z,1.1+rnd(-.2,.3)),B.a.k.fx,.07);
      fx_sparks(t.x,t.y,B.a.k.fx,4,7);}}}

/* ---- the ring: closes onto the defender as the nearest hit comes in, touches at contact ---- */
function ppRing(f){const p=ppS(f),L=settings.ppRingLeadMs||600;
  const o=p.src;   // the ring sits on the attacker (Doodo 2026-12-12: on the opponent, not on me)
  const show=ppOn()&&settings.ppRingOn&&(settings.ppRingAll||playerFig(f))&&!p.mode&&p.dt<L&&!f.ko&&f.on&&f.gone<=0&&!!o&&!o.ko&&o.on&&!(o.gone>0);
  if(!show){if(p.ring)p.ring.visible=false;if(p.ringT)p.ringT.visible=false;return;}
  if(!p.ringT){p.ringT=new THREE.Mesh(new THREE.TorusGeometry(.6,.02,6,48),new THREE.MeshBasicMaterial({color:0xffc857,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false}));
    p.ringT.rotation.x=Math.PI/2;p.ringT.renderOrder=997;scene.add(p.ringT);}   // the contact mark: the closing ring meets it at the hit
  {const T=p.ringT;T.visible=true;T.position.copy(VA(o.x,o.y,o.z,1));T.material.opacity=PP_SLOW>0?.75:.35;T.scale.setScalar(PP_SLOW>0?1+.05*Math.sin(tick*.9):1);
    T.material.color.setHex(p.tier==='J'?0xffe7a0:0xff9a5a);}   // J = deflect (pale gold), K / L = counter (orange)
  if(!p.ring){p.ring=new THREE.Mesh(new THREE.TorusGeometry(.6,.045,6,48),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false}));
    p.ring.rotation.x=Math.PI/2;p.ring.renderOrder=998;scene.add(p.ring);}
  const R=p.ring,u=clamp(p.dt/L,0,1);R.visible=true;R.position.copy(VA(o.x,o.y,o.z,1));R.scale.setScalar(1+u*3.5);
  R.material.color.setHex(p.dt<=settings.ppPerfectMs?0xffc857:p.dt<=settings.ppGoodMs?0x9fc8ff:0xffffff);R.material.opacity=.45+.55*(1-u);}
function ppClear(){PP_SLOW=0;PP_SLOW_NEXT=0;PP_SLOW_KEY=null;for(const s of sides)for(const f of s.team){const p=f.pp;if(!p)continue;if(p.ring){scene.remove(p.ring);p.ring=null;}if(p.ringT){scene.remove(p.ringT);p.ringT=null;}for(const B of p.beams)if(B.inst)B.inst.cap=null;f.pp=null;}}

/* ---- held parry input (input.js / pad.js): Ctrl+Space, right mouse, pad LB ---- */
const PARRY_HELD={key:false,mouse:false,pad:false};
function parryHeld(){return PARRY_HELD.key||PARRY_HELD.mouse||PARRY_HELD.pad;}
