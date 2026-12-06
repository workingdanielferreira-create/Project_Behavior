'use strict';
/* Phase parry for normal attacks (J) and specials (K / L) (Daniel 2026-12-06, the "Normal attacks / Specials" map on the
   parry planning board). Ultimates keep the older parry (parry.js: perfect / normal window).
   THE SIGNAL ICON above a defender's head (your fighter and the AI) shows how close the next hit is:
     phase 1, yellow: an attack / FX is settings.ppFarM (20 m) or less from you  -> a press = HOLD PARRY (keep holding)
     phase 2, red:    the hit is under settings.ppRedMs (1 s) away             -> a press = TIMED PARRY (armed until contact)
   A press with no icon = a short whiff (the parry pose and its cooldown, no protection); an ultimate coming = the old parry.
   WHAT HIT YOU decides the result:
     projectile (a shot, an orb, any FX not attached to its fighter)
       TIMED  reflect: sent back at its owner (can hurt it)                      target's stagger bar +ppTimedTgtPct (20 %)
       HOLD   deflect: hit away in a random direction                            own bar +ppHoldOwnPct (10 %) once per string
     beam (attached to its fighter, travelling)
       TIMED  deflect (ranged / no weapon) or split (a weapon holder), random    own bar +ppBeamOwnPct (10 %)
       HOLD   block: damage cut ppBlockPct (60 %), no knockback                 own bar +10 %
     ranged melee (weapon hit from settings.ppMeleeM (10 m) or further)
       TIMED  counter: attacker knocked back + staggered ppCounterStagMs (0.5 s), your parry_counter action   target +20 %
       HOLD   block                                                                                             own +10 %
     melee (closer than 10 m)
       TIMED  deflect (its attack hit away) + counter: parry_counter, attacker staggered ppMeleeStagMs          target +20 %
       HOLD   block                                                                                             own +10 %
   "Own +10 %" fills once per threat (a string of shots / one beam / one combo), not per hit.
   AI: rolls aiHoldPct when the icon turns yellow, aiTimedPct when it turns red (Settings > AI parries off = none).
   Per-kit override: kit.parry = {aiHoldPct, aiTimedPct}. parry_counter: optional action (rig_spec.json), else the next
   normal attack. */
const PP_KINDS={normal:1,special:1,special2:1};
let PP_INST=null;   // fxlive.js fxHit: the FX instance about to hit (read by combat.js damage)
const ppOn=()=>settings.ppOn!==false;
function ppS(f){return f.pp||(f.pp={phase:0,src:null,mode:null,until:0,quiet:0,rolled:0,filled:new Set(),done:new WeakMap(),beams:[],icon:null,shown:0,prev:new WeakMap()});}
function ppAi(f){const p=Object.assign({aiHoldPct:settings.aiHoldPct,aiTimedPct:settings.aiTimedPct},f.k.parry||{});return p;}
// is an ultimate coming at f? (the old parry answers it)
function ppUltNear(f){for(const a of foesOf(f.side))if(a&&a.on&&!a.ko&&a.act&&a.act.kind==='ult'&&Math.hypot(a.x-f.x,a.y-f.y)<settings.ppFarM/K*1.5)return true;
  for(const s of shots)if(s.side!==f.side&&s.akind==='ult'&&Math.hypot(s.x-f.x,s.y-f.y)<settings.ppFarM/K)return true;return false;}
// the closest threat on t: {phase, a}
function ppScan(t){const far=settings.ppFarM/K,red=settings.ppRedMs,p=ppS(t);let ph=0,src=null;
  let dtMin=1e9;const take=(dt,d,a)=>{const q=dt<red?2:d<=far?1:0;if(q)dtMin=Math.min(dtMin,dt);if(q>ph){ph=q;src=a;}};
  const tx=(t.x-W/2)*K,tz=(t.y-H/2)*K;
  for(const a of foesOf(t.side)){if(!a||a.ko||!a.on||a.gone>0||a.phantom)continue;const ult=a.act&&a.act.kind==='ult';if(ult)continue;
    const d=Math.hypot(a.x-t.x,a.y-t.y);
    if(a.act&&PP_KINDS[a.act.kind]){const n=htNext(a,t,4000);if(n)take(n.dt,n.travel?Math.min(d,n.travel*n.dt/1000):d,a);}
    for(const e of fxWorld(a)){if(!e.moving||!(e.dmg>0)||!e.H)continue;const i=e.inst,pv=p.prev.get(i);p.prev.set(i,{x:e.H.x,z:e.H.z,t:tick});
      if(e.prim==='beam'&&e.T){// a beam already across you = contact now
        const ax=e.T.x,az=e.T.z,bx=e.H.x-ax,bz=e.H.z-az,L2=bx*bx+bz*bz||1,u=clamp(((tx-ax)*bx+(tz-az)*bz)/L2,0,1);
        if(Math.hypot(ax+bx*u-tx,az+bz*u-tz)<(e.r||.3)+.5){take(0,0,a);continue;}}
      const hx=e.H.x,hz=e.H.z,dm=Math.hypot(tx-hx,tz-hz);
      if(!pv||pv.t!==tick-1)continue;   // its speed is known from the next tick
      const vx=(hx-pv.x)/DT,vz=(hz-pv.z)/DT,sp=Math.hypot(vx,vz);if(sp<.5){if(dm/K<=far)take(1e9,dm/K,a);continue;}
      const al=((tx-hx)*vx+(tz-hz)*vz)/sp;if(al<0)continue;const lat=Math.abs((tx-hx)*vz-(tz-hz)*vx)/sp;if(lat>(e.r||.3)+1.2)continue;
      take(al/sp*1000,dm/K,a);}}
  for(const s of shots){if(s.side===t.side||s.akind==='ult'||Math.abs((s.z||0)-t.z)>200)continue;const dx=t.x-s.x,dy=t.y-s.y,sp=Math.hypot(s.vx,s.vy)||1;
    const al=(dx*s.vx+dy*s.vy)/sp;if(al<0)continue;if(Math.abs(dx*s.vy-dy*s.vx)/sp>70)continue;take(al/sp*1000,al,s.owner);}
  p.dt=dtMin;return {phase:ph,a:src};}   // p.dt: ms to the nearest hit

// Per tick, every fielded fighter (fighter.js updFighter).
function ppTick(f){const p=ppS(f);
  if(!ppOn()||f.ko||!f.on||f.gone>0){p.phase=0;ppIcon(f,0);return;}
  const sc=ppScan(f);p.phase=sc.phase;if(sc.phase){p.src=sc.a;p.quiet=0;}else p.quiet++;
  if(!sc.phase&&p.quiet>ms2t(300)){p.filled.clear();p.rolled=0;}
  // the player's hold lasts while the key is held; the AI's while the threat lasts
  if(p.mode==='hold'){if(playerFig(f)?!parryHeld():p.quiet>ms2t(250))p.mode=null;}
  if(p.mode==='timed'&&(tick>p.until||p.quiet>ms2t(250)))p.mode=null;   // armed until contact (max 1.5 s)
  if(p.mode==='hold'){const st=pstate(f);st.until=Math.max(st.until,tick+1);st.grade='hold';}   // the parry pose (glbody.js)
  // AI rolls, once per threat (a roll waits out a stun while the threat is still there)
  if(!playerFig(f)&&settings.aiParry&&!(f.dummy&&f.dummy.beh==='stand')&&!dazed(f)&&f.stun<=0){const c=ppAi(f);
    if(p.phase>=1&&!(p.rolled&1)){p.rolled|=1;if(!p.mode&&Math.random()*100<c.aiHoldPct)ppArm(f,'hold');}
    if(p.phase===2&&!(p.rolled&2)){p.rolled|=2;if(p.mode!=='hold'&&Math.random()*100<c.aiTimedPct)ppArm(f,'timed');}}
  ppBeams(f,p);ppIcon(f,p.phase);}

function ppArm(f,mode){const p=ppS(f),st=pstate(f);p.mode=mode;
  if(mode==='timed'){p.until=tick+ms2t(1500);st.start=tick;st.until=tick+ms2t(260);st.grade='timed';
    const g=new THREE.Mesh(new THREE.TorusGeometry(.55,.03,6,32),add(0xff6a5a,.9));g.rotation.x=Math.PI/2;g.position.copy(VA(f.x,f.y,f.z,1));
    temp(g,.26,u=>{g.position.copy(VA(f.x,f.y,f.z,1));g.scale.setScalar(1.25-u*.35);g.material.opacity=.9*(1-u);});}
  else{st.start=tick;st.until=tick+1;st.grade='hold';}}

// Player press (input.js command 'Parry'): true = taken.
function ppPress(f){if(!f||f.ko||f.gone>0||dazed(f))return false;
  if(!ppOn())return parryPress(f);const p=ppS(f);
  if(p.mode)return false;
  if(p.phase===2){ppArm(f,'timed');stats.pParries++;return true;}
  if(p.phase===1){ppArm(f,'hold');stats.pParries++;return true;}
  if(ppUltNear(f))return parryPress(f);
  if(!parryReady(f))return false;parryOpen(f,'whiff',true);return true;}   // no icon: a short whiff

// What hit t: 'projectile' | 'beam' | 'ranged' | 'melee'.
function ppKind(a,t,isShot,inst){if(inst&&inst.fx&&inst.fx.prim==='beam')return 'beam';if(isShot)return 'projectile';
  return Math.hypot(a.x-t.x,a.y-t.y)>=settings.ppMeleeM/K?'ranged':'melee';}
function ppOwnFill(t,a,pct,key){const p=ppS(t);if(p.filled.has(key))return;p.filled.add(key);stgAdd(t,stgCfg(t).max*pct/100,a);}
function ppTgtFill(a,t,pct){enSkill(t);if(a&&a!==t)stgAdd(a,stgCfg(a).max*pct/100,t);}
function ppKill(inst){if(inst){inst.age=Math.max(inst.age||0,inst.life||0);inst.dead=true;}}
// a stand-in shot from t: a projectile FX sent back / away
function ppSpawnShot(t,ang,dmg,tgt){const sp=1500;shoot(t,Math.cos(ang)*sp,Math.sin(ang)*sp,dmg,.16);const s=shots[shots.length-1];if(!s)return;
  s.x=t.x+Math.cos(ang)*50;s.y=t.y+Math.sin(ang)*50;s.z=t.z+40;
  if(tgt){const tt=Math.max(.05,Math.hypot(tgt.x-s.x,tgt.y-s.y)/sp);s.vz=clamp((tgt.z-s.z)/tt,-2500,2500);}else s.vz=rnd(-100,400);
  fx_streak(VA(s.x,s.y,s.z,1.1),VA(s.x+Math.cos(ang)*170,s.y+Math.sin(ang)*170,s.z,1.1),0xffe7a0,.05);}
function ppSay(t,a,big,small,col){if(t.side===0||a&&a.side===0)callout(big,small,col,.5,true);}
function ppCounter(t,a,ms,push){if(!a||a===t||a.ko)return;const c=parryCfg(t);if(ms>0){stun(a,ms,'stag');a.lastWhiff=true;}a.recoil=Math.min(1.2,a.recoil+.6);
  const dx=a.x-t.x,dy=a.y-t.y,d=Math.hypot(dx,dy)||1;a.vx+=dx/d*push;a.vy+=dy/d*push;
  const st=pstate(t);st.counterOn=a;st.counterUntil=tick+ms2t(c.counterMs);t.tp.mom=1;t.gapUntil=0;
  later(60,()=>{if(!t.on||t.ko||a.ko||t.stun>0)return;const def=t.k.parryCounter;
    if(def){if(t.act)endAct(t);startAct(t,def,'normal','parry_counter');return;}
    if(t.act&&t.act.kind!=='normal')return;if(t.act)endAct(t);if(t.k.rhythm!==false&&!playerFig(t))enter(t,'punish');tryAttack(t,a,'ai');});}

/* combat.js damage() -> parry.js parryOnHit(): undefined = not this system's hit; {k, kb} = kept; null = taken outright. */
function ppHit(a,t,isShot,shot,dmg,inst){if(!ppOn()||!a||a===t)return;const p=ppS(t);
  if(ppNegated(t,inst))return null;   // a beam / slash already parried keeps missing
  const ult=shot?shot.akind==='ult':a.act&&a.act.kind==='ult';if(ult||!p.mode)return;
  const kind=ppKind(a,t,isShot,inst),mode=p.mode,c=parryCfg(t);
  director.cnt++;FXF=t;
  if(mode==='timed'){p.mode=null;if(inst)p.done.set(inst,kind==='beam'?Infinity:tick+ms2t(600));   // a beam stays off you while it lasts; a slash / blade for 0.6 s (blades that stay out can strike again)
    SND.perfect(t);stats.parries[t.side]++;if(t.side===0)stats.perfectParries++;const st=pstate(t);st.start=tick;st.until=tick+ms2t(220);
    fx_ring(t.x,t.y,0xff6a5a,3,.3,1.1);fx_ring(t.x,t.y,0xffffff,2.1,.2,1.1);fx_sparks(t.x,t.y,0xffd0a0,24,9);
    hitstopMs=Math.max(hitstopMs,90);shake=Math.max(shake,.4);camPunch=Math.max(camPunch,.05);flash(.1);
    if(kind==='projectile'){t.deflT=tick;const o=shot&&shot.owner||a;
      if(shot)parryShot(t,shot,c,'reflect');else{ppKill(inst);ppSpawnShot(t,Math.atan2(o.y-t.y,o.x-t.x),dmg,o);}
      ppTgtFill(o,t,settings.ppTimedTgtPct);ppSay(t,a,'REFLECT','Sent back','#ffc857');return null;}
    if(kind==='beam'){const split=!!t.k.melee;p.beams.push({inst,a,split,ang:rnd(0,TAU),n:0});
      ppOwnFill(t,a,settings.ppBeamOwnPct,'beam:'+tick);ppSay(t,a,split?'SPLIT':'DEFLECT',split?'Beam cut in two':'Beam turned aside','#ffc857');return null;}
    if(kind==='ranged'){ppCounter(t,a,settings.ppCounterStagMs,320);ppTgtFill(a,t,settings.ppTimedTgtPct);ppSay(t,a,'COUNTER','Knocked back','#ffc857');return null;}
    // melee: the attack is hit away, then the counter
    {const g=rnd(0,TAU);fx_streak(VA(t.x,t.y,t.z,1.1),VA(t.x+Math.cos(g)*150,t.y+Math.sin(g)*150,t.z,1.1+rnd(-.3,.5)),0xffe7a0,.05);}
    ppCounter(t,a,settings.ppMeleeStagMs,240);ppTgtFill(a,t,settings.ppTimedTgtPct);ppSay(t,a,'PARRY','Deflect + counter','#ffc857');return null;}
  // hold
  const key=(a.key||a.k.key||'a')+':'+(a.side)+':'+(a.nStarts||0);
  if(kind==='projectile'){SND.parry(t);t.deflT=tick;fx_ring(t.x,t.y,0x9fc8ff,1.8,.22,1);fx_sparks(t.x,t.y,0x9fc8ff,10,6);
    if(shot)parryShot(t,shot,c,'deflect');else{ppKill(inst);ppSpawnShot(t,rnd(0,TAU),dmg,null);}
    ppOwnFill(t,a,settings.ppHoldOwnPct,'p:'+(shot&&shot.owner?shot.owner.side:a.side));ppSay(t,a,'DEFLECT','','#9fc8ff');return null;}
  fx_ring(t.x,t.y,0x9fc8ff,1.6,.2,1);ppOwnFill(t,a,settings.ppHoldOwnPct,kind==='beam'&&inst?'b':key);
  return {k:Math.max(0,1-settings.ppBlockPct/100),kb:0};}

// fxlive.js fxHit: an effect this fighter already parried does not come back
function ppNegated(t,inst){const u=inst&&t.pp&&t.pp.done.get(inst);return !!u&&tick<=u;}

// a timed-parried beam: cut where it meets the defender, sparks fly off one way (deflect) or two (split)
function ppBeams(t,p){if(!p.beams.length)return;const tx=(t.x-W/2)*K,tz=(t.y-H/2)*K;
  for(let i=p.beams.length-1;i>=0;i--){const B=p.beams[i],inst=B.inst;
    if(!inst||inst.dead||inst.age>=inst.life||!B.a.on||B.a.ko){if(inst)inst.cap=null;p.beams.splice(i,1);continue;}
    const e=fxWorld(B.a).find(q=>q.inst===inst);if(!e||!e.T||!e.H)continue;const host=B.a.fx3&&B.a.fx3.run&&B.a.fx3.run.host;
    let px=0;try{const s=FXK.beamSegs(inst,host,1);if(s)px=Math.hypot(s.hx-s.tx,s.hy-s.ty);}catch(err){}
    const L=e.H.distanceTo(e.T);if(px>0&&L>1e-3){const k=px/L,dc=Math.hypot(tx-e.T.x,tz-e.T.z);if(dc<L)inst.cap=Math.max(1,dc*k);}
    if((B.n++)%3===0){const base=Math.atan2(e.H.z-e.T.z,e.H.x-e.T.x),c=VA(t.x,t.y,t.z,1.1);
      const out=B.split?[base+.55,base-.55]:[B.ang];for(const g of out)fx_streak(c,VA(t.x+Math.cos(g)*260,t.y+Math.sin(g)*260,t.z,1.1+rnd(-.2,.3)),B.a.k.fx,.07);
      fx_sparks(t.x,t.y,B.a.k.fx,4,7);}}}

/* ---- the signal icon: three arcs over a dot, yellow (phase 1) / red (phase 2), above the defender's head ---- */
const PP_TEX={};
function ppTex(col){if(PP_TEX[col])return PP_TEX[col];const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
  g.lineCap='round';g.strokeStyle='rgba(0,0,0,.55)';g.fillStyle='rgba(0,0,0,.55)';
  const draw=(st,lw)=>{g.strokeStyle=st;g.fillStyle=st;g.beginPath();g.arc(64,96,9,0,TAU);g.fill();
    for(let r=1;r<=3;r++){g.lineWidth=lw;g.beginPath();g.arc(64,96,r*22,-Math.PI*.78,-Math.PI*.22);g.stroke();}};
  draw('rgba(0,0,0,.6)',15);draw(col,9);
  const t=new THREE.CanvasTexture(c);PP_TEX[col]=t;return t;}
function ppIcon(f,ph){const p=ppS(f);
  if(!ph||!settings.ppIconOn){if(p.icon)p.icon.visible=false;return;}
  if(!p.icon){p.icon=new THREE.Sprite(new THREE.SpriteMaterial({map:ppTex('#ffd23f'),transparent:true,depthTest:false,depthWrite:false,sizeAttenuation:false,fog:false,toneMapped:false}));p.icon.renderOrder=999;scene.add(p.icon);}
  const I=p.icon;I.visible=true;const want=ph===2?ppTex('#ff3b30'):ppTex('#ffd23f');if(I.material.map!==want){I.material.map=want;I.material.needsUpdate=true;}
  I.position.copy(VA(f.x,f.y,f.z,2.45));const s=(ph===2?.078+.008*Math.sin(tick*.5):.075)*(settings.ppIconPct||100)/100;I.scale.set(s,s,1);   // a fixed size on screen
  I.material.opacity=p.mode?1:.9;}
function ppClear(){for(const s of sides)for(const f of s.team){const p=f.pp;if(!p)continue;if(p.icon){scene.remove(p.icon);p.icon=null;}for(const B of p.beams)if(B.inst)B.inst.cap=null;f.pp=null;}}

/* ---- held parry input (input.js / pad.js): Ctrl+Space, right mouse, pad LB ---- */
const PARRY_HELD={key:false,mouse:false,pad:false};
function parryHeld(){return PARRY_HELD.key||PARRY_HELD.mouse||PARRY_HELD.pad;}
