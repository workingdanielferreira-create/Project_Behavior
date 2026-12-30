'use strict';
/* Combat: actions, triggered actions, attacks, skills, hit resolve, damage + hit feel, stun, K.O., projectiles, auto reactions, tagging. */
/* ================= combat ================= */
function onField(){return [sides[0].team[sides[0].on],sides[1].team[sides[1].on]];}
function enemyOf(f){if(wild&&f.side===0&&typeof wfTarget==='function'){const t=wfTarget();if(t)return t;}return sides[1-f.side].team[sides[1-f.side].on];}   // wildfight.js: your target creature
function startAct(f,def,kind,name){def=enStart(f,wvPick(f,def),kind);   // stance.js: the version of the weapon in handif(kind==='ult')camEvent('ult',f);   // energy.js: EX swap / boost, the ultimate empties the meter
  const a={def,kind,name,t:0,hi:0,fi:0,li:0};if(def.n2d){f.lastAct2d=def.n2d;f.lastActTick=tick;}
  if(f.stateUntil>tick&&['normal','special','special2'].includes(kind)&&!youFree(f)){const e=enemyOf(f);[0,180,360].forEach(ms=>later(ms,()=>{if(f.on&&!f.ko&&!e.ko)heavenBlade(f,e);}));}f.act=a;htWindup(f,a);stgFinisher(f,a);haTurn(f,def,kind);mv3Start(f,def);actCamStart(f,def,a);imp3Start(f,def,a);haStart(f,a);f.armor=def.armor||0;f.landedThisAct=false;stats.starts[f.side]++;if(kind!=='react')f.nStarts=(f.nStarts||0)+1;metr.starts.push(tick);
  if(def.stance)stanceInit(f,a);   // stance.js: a held perfect-parry guard
  if(def.star&&typeof starStart==='function')starStart(f,def,a);   // starline3d.js: Starfall primes the lines, Zodiac
  enMark(f,a);if(f.on&&f.side===0)stats.actions++;return a;}
// uninterruptible time (FX Studio 3D action_settings[a].uninterruptible_ms, Daniel 2026-11-29): for lockMs from its start the
// action cannot be cut by the fighter's own other actions (triggers, defend, keys, holds, forms, jump, dash, chain, auto dodge);
// getting hit / K.O. still cut it. actLockLeft = ms left (0 = free)
function actLockLeft(f){const a=f&&f.act;if(!a||!a.def||!(a.def.lockMs>0))return 0;return Math.max(0,a.def.lockMs-a.t*TICK);}
function actLocked(f){return actLockLeft(f)>0||clashLocked(f);}   // clash3d.js: a clash holds both actions
// Chain cancel point (Daniel 2026-12-03, Hands-on quick fixes): a J pressed during a chain hit starts the next one only once the
// hit is past its cancel point, else it waits (buffered). Real kits: FX Studio 3D action_settings[a].chain_cancel_pct (% of the
// action's length, default 60; their hits / FX timing live in the FX runner, so the old "after the last hit" check read 0 and
// cut every attack ~20 ms in). Stand-in kits: just after their last hit, as before.
// Cancel windows (Daniel 2026-12-03): what may cut a chain hit (kind normal) short, per action (FX Studio 3D "Cancel window",
// action_settings[a].cancel = {dash|jump|skill: {from_pct, on_hit}}): a route opens once the action has played from_pct % of its
// length, or at once after it landed a hit when on_hit. skill = K / L / I (specials + ultimate). You and the AI (sidestep =
// dash, AI jump = jump). Other kinds keep their own rules (specials / ultimates are never cut; reactions can be dashed out of).
const CANCEL_DEFAULTS={dash:{from_pct:0,on_hit:true},jump:{from_pct:50,on_hit:true},skill:{from_pct:70,on_hit:true}};
function cancelCfg(def,route){const c=def&&def.cancel&&def.cancel[route];const d=CANCEL_DEFAULTS[route];
  return {from_pct:c&&isFinite(+c.from_pct)?clamp(+c.from_pct,0,100):d.from_pct,on_hit:c&&c.on_hit!=null?!!c.on_hit:d.on_hit};}
function cancelOk(f,route){const a=f&&f.act;if(!a||a.kind!=='normal')return true;const C=cancelCfg(a.def,route);
  if(C.on_hit&&f.landedThisAct)return true;return a.t*TICK>=(a.def.dur||0)*C.from_pct/100;}
// a key waiting in the buffer (main.js): its route's window just opened
const CANCEL_ROUTE={KeyZ:'skill',Space:'dash',KeyR:'jump',KeyK:'skill',KeyL:'skill',KeyI:'skill'};
function cancelOpenFor(f,code){const r=CANCEL_ROUTE[code];return !!(r&&f.act&&f.act.kind==='normal'&&!actLocked(f)&&cancelOk(f,r));}
function chainReady(f){const a=f&&f.act;if(!a)return true;const tms=a.t*TICK;
  if(a.def.fx2d){let at=a.def.dur*(a.def.cancelPct!=null?a.def.cancelPct:60)/100;
    // never before its last strike (hittime.js: data spawn / measured hit + one tick), so a mashed chain always lands (2026-12-03)
    const M=htMoments(f);if(M)for(const q of M)at=Math.max(at,Math.min(a.def.dur,q.ms+TICK));
    return tms>=at;}
  const lastHit=a.def.hits.length?a.def.hits[a.def.hits.length-1][0]:a.def.fx.length?a.def.fx[a.def.fx.length-1][0]:0;return tms>lastHit+20;}
function endAct(f){if(!f.act)return;
  {const n=f.act.def&&f.act.def.n2d;if(n){(f.endAt||(f.endAt={}))[n]=tick;const h=f.hist||(f.hist=[]);h.push(n);if(h.length>8)h.shift();}}   // conditions since_action / after_actions
  if(f.act.kind==='normal'&&f.act.def){if(f.act.def.vmode)f.vEnd=tick;else{f.nEnd=tick;f.lastLight=m2Ground(f.act);if(f.act.def.heavy)f.hvEnd=tick;}}   // airdash.js vPick / tryAttack: the chain's window runs from here   // airdash.js vPick: the air chain's window runs from here
  f.mv3=null;f.lastEnd=tick;f.lastWhiff=!f.landedThisAct&&f.act.kind!=='react';f.act=null;f.armor=0;f.justEnded=true;}
const fieldBlades=[];
function condTrue(f,e,c,trig){const d=Math.hypot(f.x-e.x,f.y-e.y);
  switch(c[0]){
  case'every_ms':return tick-(trig.last||0)>=ms2t(c[1]);
  case'hp_below':return f.hp/f.max*100<c[1]&&!f.thr[c[1]];
  case'self_act':return f.lastAct2d===c[1]&&tick-f.lastActTick<=ms2t(c[2]+(f.act?0:0))+ms2t(f.k.normals.concat([f.k.special,f.k.special2,f.k.ult]).find(x=>x&&x.n2d===c[1])?.dur||0);
  case'target_act':return !!(e.act&&e.act.kind===c[1]&&e.act.t*TICK<=c[2]);
  case'damage_taken':{const from=tick-ms2t(c[2]);return f.dmgLog.filter(x=>x[0]>from).reduce((a,x)=>a+x[1],0)>=c[1];}
  case'blade_near':return fieldBlades.some(b=>b.side===f.side&&Math.hypot(b.x-f.x,b.y-f.y)<=c[1]+60);
  case'target_beyond':return d>c[1];
  case'proj_count':return shots.filter(s=>s.side===f.side).length>=c[1];}
  return false;}
function fireTrigger(f,tr,e){const slot=tr.slot;const def=(f.modeOn&&f.k.mode&&f.k.mode[slot])||f.k[slot];if(!def)return false;
  if(slot==='x:mode_on'||slot==='x:mode_off')return f.modeOn===(slot==='x:mode_off')?m2Mode(f):false;
  if(slot.startsWith('tform'))return formStart(f,+slot.slice(5),false);   // forms3d.js
  tr.conds.forEach(c=>{if(c[0]==='hp_below'&&f.hp/f.max*100<c[1])f.thr[c[1]]=1;});
  if(slot==='defend'){if(f.act)endAct(f);f.block=ms2t(def.dur);startAct(f,def,'react','defend');return true;}
  let vp=['special','special2','ult'].includes(slot)?vPick(f,slot,true):null;if(vp&&!vp.def)vp=null;   // airdash.js: its air / dash version (air ones with own Conditions fire on their own)
  if(vp){vCutDash(f);vStartCd(f,vp.def);}startAct(f,vp?vp.def:def,slot,slot);stats.used[f.side][slot==='ult'?'ult':slot]++;if(slot==='ult'&&f.on)callout(def.name,f.k.name,cssc(f.k.fx),.9);return true;}
// An action's trigger distance (FX Studio 3D, Daniel 2026-11-26): the AI / auto triggers start it only while the target's
// body centre is between min and max metres away (3D, height included; max 0 = no limit). Key presses ignore it.
function inTrigDist(f,e,def){const t=def&&def.tdist;if(!t||!e)return true;const d=Math.hypot(f.x-e.x,f.y-e.y,(f.z||0)-(e.z||0))*K;return d>=t.min&&(!t.max||d<=t.max);}
function realTriggers(f,e){// 2D: a triggered action fires the tick its conditions hold (logic any); gate_triggered gates it by intent
  if(f.k.gate&&!allows(f))return false;
  const mine=f.side===0&&level==='commander';
  for(const tr of f.k.triggers){const st=f.trig[tr.slot]||(f.trig[tr.slot]={last:tick});
    if(tr.cd&&tick-st.fired<ms2t(tr.cd))continue;
    if(mine&&tr.slot!=='defend'&&tick-(st.fired||0)<ms2t(6000))continue; // Commander: AI only uses one you left unused for 6 s
    if(tr.slot!=='defend'&&(f.act||f.stun>0||f.snap||f.gone>0))continue;
    if(tr.slot==='defend'&&(f.block>0||f.stun>0||actLocked(f)))continue;
    // real kits: FX Studio conditions (realkits.js realCond), logic any / all; with no conditions = never on its own
    if(tr.slot.startsWith('tform')&&formReady(f)!==+tr.slot.slice(5))continue;   // forms3d.js: only the next form, once ready
    if(!vTrigOk(f,f.k[tr.slot]))continue;   // airdash.js: an air attack's own trigger only while airborne
    if(['special','special2','ult'].includes(tr.slot)){const vp=vPick(f,tr.slot,true);if(vp&&!vp.def)continue;}   // airdash.js: its air attack is cooling: no ground action in the air
    if(!formAllows(f,f.k[tr.slot]))continue;   // in_forms
    const nm=(f.k[tr.slot]&&f.k[tr.slot].n2d)||tr.slot;
    const ok=f.k.fx2d?(tr.conds.length&&(tr.logic==='all'?tr.conds.every(c=>realCond(f,e,c,st,nm)):tr.conds.some(c=>realCond(f,e,c,st,nm)))):tr.conds.some(c=>condTrue(f,e,c,st));
    if(ok){if(tr.slot==='ult'&&enOn()){if(!enUltReady(f))continue;}else if(f.k.fx2d&&f.k[tr.slot]&&f.k[tr.slot].mcd&&tick<(st.cdUntil||0))continue;   // energy.js: a full meter, not the cooldown
      if(!inTrigDist(f,e,f.k[tr.slot]))continue;st.last=tick;st.fired=tick;if(f.k.fx2d&&f.k[tr.slot])st.cdUntil=tick+ms2t(f.k[tr.slot].mcd||0);
      // hp_below fires once per crossing (unless repeat): mark the ones that hold now (laser/actions.py mark_fired)
      if(f.k.fx2d)for(const c of tr.conds)if(c.type==='hp_below'&&!c.not&&!c.repeat&&f.hp/f.max*100<=cnum(c.pct,50))f.thr[nm+':'+cnum(c.pct,50)]=1;
      if(f.k.fx2d)justUse(f,tr.conds);vStartCd(f,f.k[tr.slot]);const r=fireTrigger(f,tr,e);st.starts0=f.nStarts||0;return r;}}
  return false;}
function tryAttack(f,e,forced){
  if(f.k.real&&!forced&&realTriggers(f,e))return true;
  if(f.formChannel>=0)return false;
  const vp=vPick(f,'normal',forced!==true);   // airdash.js: airborne / dashing = attack_air_normal / attack_dash_normal ... (null = the plain chain)
  if(vp&&!vp.def)return false;   // every air attack for the state is cooling (own cooldowns): no ground chain hit in the air
  const free=!f.act&&f.stun<=0&&(!f.snap||vCut(f,vp))&&f.gone<=0;if(!free)return false;
  const d=Math.hypot(f.x-e.x,f.y-e.y);
  const bu=burst();
  // 2D: triggered actions (specials, ultimate) are not gated by intent (gate_triggered defaults off)
  // Commander: specials / ultimate are yours; the AI only uses one left ready and unused for 6 s (ultimate 8 s)
  const mine=f.side===0&&level==='commander';const aiOk=(k,ms)=>!mine||tick-f.cds[k]>ms2t(ms);
  if(!forced&&tick>=f.gapUntil&&!f.k.real){
  if((enOn()?enUltReady(f):f.cds.ult<=tick)&&aiOk('ult',8000)&&(bu||f.hp/f.max<.4)&&Math.random()<.35&&d<=Math.max(f.k.reach*2.2,240)){startAct(f,f.k.ult,'ult','ult');f.cds.ult=tick+ms2t(f.k.ult.cd);stats.used[f.side].ult++;if(f.on)callout(f.k.ult.name,f.k.name,cssc(f.k.fx),.9);return true;}
  if(f.cds.special<=tick&&aiOk('special',6000)&&Math.random()<.22&&d<=(f.k.melee?260:f.k.reach)){startAct(f,f.k.special,'special','special');f.cds.special=tick+ms2t(f.k.special.cd);stats.used[f.side].special++;return true;}
  if(f.cds.special2<=tick&&aiOk('special2',6000)&&Math.random()<.16&&d<=(f.k.melee?320:f.k.reach*1.2)){startAct(f,f.k.special2,'special2','special2');f.cds.special2=tick+ms2t(f.k.special2.cd);stats.used[f.side].special2++;return true;}
  }
  if(!forced&&(!allows(f)||tick<f.gapUntil))return false;
  if(f.k.rhythm===false&&!forced)f.gapUntil=tick+ms2t(rnd(150,450));
  const nd=vp?vp.def:f.k.normals[f.ni%f.k.normals.length];
  // range: your key press (forced true) has none (Daniel 2026-11-28: the range is for the AI only, you fire anywhere);
  // the AI (and its parry counter, forced 'ai') uses the action's own trigger distance, else the reach check
  if(forced===true){}
  else if(nd&&nd.tdist){if(!inTrigDist(f,e,nd))return false;}
  else{const cr=comboReach(e);if(d>f.k.reach*(forced?1.9:(f.k.melee?1.7:1))*cr)return false;
  if(f.k.melee&&Math.abs(f.z-e.z)>f.k.reach*(forced?1.9:1.3)*cr+60)return false;}
  if(vp){vCutDash(f);vUse(f,vp);startAct(f,vp.def,'normal','N'+(vp.i+1));stats.used[f.side].normal++;return true;}
  if(tick-Math.max(f.lastNormal,f.nEnd==null?-1e9:f.nEnd)>ms2t(900))f.ni=0;   // the ground chain resets 900 ms after the last hit ENDED (was: started; long hits like attack_normal_5 restarted at 1)
  {const L=f.k.normals.length;let g=0;while(g<L&&!formAllows(f,f.k.normals[f.ni%L])){f.ni++;g++;}if(g>=L)return false;}   // forms3d.js: chain hits not usable in this form are skipped
  const def=f.k.normals[f.ni%f.k.normals.length];f.ni++;f.lastNormal=tick;startAct(f,def,'normal','N'+f.ni);stats.used[f.side].normal++;return true;}
function useSkill(f,which){if(!f||f.ko||f.stun>0||f.gone>0)return false;
  const vp=vPick(f,which);if(vp&&!vp.def){f.vdeny=tick;return false;}   // airdash.js: every air attack for the state is cooling
  const sk=vp?vp.def:(f.modeOn&&f.k.mode&&f.k.mode[which])||f.k[which];   // airdash.js: attack_air_special / attack_dash_ultimate ... replace the plain one
  if(!sk||sk.none||!formAllows(f,sk))return false;const e=enemyOf(f);
  if(f.act&&(f.act.kind!=='normal'||actLocked(f)||!cancelOk(f,'skill')))return false;const cdk=which;
  if(sk.track3d&&!youFree(f)&&!ut3InRange(f,e,sk))return false;   // ult3d.js: a tracked ultimate needs its target within range (14 m), key press too
  if(which==='ult'&&enOn()&&!enUltReady(f))return false;   // energy.js: the ultimate needs a full meter (its cooldown is ignored)
  if(vp&&vAir(sk)){vCutDash(f);if(f.act)endAct(f);vStartCd(f,sk);startAct(f,sk,which,which);stats.used[f.side][which==='ult'?'ult':which]++;if(which==='ult')callout(sk.name,f.k.name,cssc(f.k.fx),.9);return true;}   // an air attack: its own cooldown, not the key's
  if(f.cds[cdk]>tick&&!(which==='ult'&&enOn())){return false;}
  if(vp)vCutDash(f);
  if(f.k.real){if(f.act)endAct(f);const def=sk;startAct(f,def,which,which);f.cds[cdk]=tick+ms2t(def.mcd||2500);const st=f.trig[which]||(f.trig[which]={});st.last=tick;st.fired=tick;stats.used[f.side][which]++;if(which==='ult')callout(def.name,f.k.name,cssc(f.k.fx),.9);return true;}
  if(f.act)endAct(f);const def=sk;startAct(f,def,which,which);f.cds[cdk]=tick+ms2t(def.cd);stats.used[f.side][which==='ult'?'ult':which]++;
  if(which==='ult')callout(def.name,f.k.name,cssc(f.k.fx),.9);return true;}
function hitResolve(a,t,h){ // h=[at,dmg,w,reach]
  if(t.ko||!t.on||t.gone>0)return false;
  const d=Math.hypot(a.x-t.x,a.y-t.y)-(t.hitR?t.hitR/K:0),cr=comboReach(t);if(h[3]>0&&d>h[3]*cr)return false;if(h[3]>0&&Math.abs(a.z-t.z)>h[3]*.9*cr+50)return false;if(h[3]>0&&youFree(a)){const dx=t.x-a.x,dy=t.y-a.y,dl=Math.hypot(dx,dy);if(dl>40&&(dx*Math.cos(a.face)+dy*Math.sin(a.face))/dl<-.2)return false;}   // combo.js: more reach on a juggled target
  // Most 2D attacks whiff (about 1 in 5 actions lands): a free target slips normals with a sidestep. Never when your own
  // fighter (Hands-on) attacks or is attacked: you decide your hits and your dodges (Daniel 2026-12-27, no dice roll).
  if(a.act&&a.act.kind!=='ult'&&!t.creature&&!youCtl(a)&&!youCtl(t)&&t.stun<=0&&t.parry<=0&&t.block<=0&&!(t.dummy&&t.dummy.beh!=='fight')){const nm=a.act.kind==='normal';const pLand=t.snap?0:t.act?(nm?.36:.6):(nm?.2:.45);if(Math.random()>pLand){
    const ang=Math.atan2(t.y-a.y,t.x-a.x)+(Math.random()<.5?1.6:-1.6);const sx=t.x,sy=t.y;t.x=clamp(t.x+Math.cos(ang)*34,20,W-20);t.y=clamp(t.y+Math.sin(ang)*34,20,H-20);fx_ghost(t,sx,sy);return false;}}
  return damage(a,t,h[1],h[2],false,null,h[4]);}
// fx3 = an FX Studio effect (fxlive.js fxHit): its own 3D contact already decided the hit, so the height-gap check
// (meant for the stand-in melee / shots) is skipped: an FX fired from a jump that reaches a grounded body lands.
let HIT_TAG='';   // the tag of the FX about to hit (fxlive.js fxHit), for condition hit_by_fx
// fx3 may be {dir: [x, y, z up]} = the effect's knockback angle (fx3d.js kbDir, FX Studio 3D "Knockback direction",
// Daniel 2026-11-28): the push goes that way and replaces the random launch / spike / blowback lift (weight still sets stun).
function damage(a,t,dmg,w,isShot,shot,kbpx,unblock,fx3){const htag=HIT_TAG||(isShot?'bullet':'melee');HIT_TAG='';const pinst=PP_INST;PP_INST=null;const kd=fx3&&fx3.dir||null;
  if(t.ko||!t.on||t.gone>0)return false;
  if(t.act&&t.act.def&&t.act.def.track3d)return false;   // ult3d.js: invulnerable through a tracked ultimate
  if(typeof caveBlocked==='function'&&caveBlocked(a,t))return false;   // planet.js: rock between them (a painted tunnel's roof)
  if(clashLocked(t))return false;   // clash3d.js: locked in a clash / beam struggle = untouchable until it resolves
  if(!shot&&!fx3&&Math.abs(a.z-t.z)>(isShot?520:420)&&t.stun<=0)return false; // too far above / below
  if(t.iframe>0){if(t.side===0&&t.perfectReady&&tick<=(t.perfectUntil||0)){t.perfectReady=false;perfect(t,a);}return false;}   // perfect snap: a hit that really reaches you during your dash's i-frames (Daniel 2026-12-03)
  if(t.parry>0&&!isShot&&!unblock){SND.parry(t);t.parry=0;stun(a,450,'stag');a.lastWhiff=true;fx_ring(t.x,t.y,0xffffff,2.6,.3,1.1);fx_sparks(t.x,t.y,0xffffff,24,8);hitstopMs=Math.max(hitstopMs,(70));shake=Math.max(shake,.4);director.cnt++;
    if(t.side===0||a.side===0)callout('PARRY',t.k.name+' turns it aside',cssc(t.k.fx),.6,true);stats.parries[t.side]++;return false;}
  if(t.parry>0&&isShot&&!unblock){t.parry=0;t.deflT=tick;if(shot){shot.side=t.side;shot.vx*=-1.2;shot.vy*=-1.2;shot.dmg*=1.2;}fx_ring(t.x,t.y,0xffffff,2,.25,1.1);director.cnt++;return false;}
  // Parry / deflect (parry.js): a perfect parry takes the hit, a normal one cuts damage and knockback.
  let pk=1,pkb=1;if(!unblock){const pr=parryOnHit(a,t,isShot,shot,dmg,pinst);if(!pr)return false;pk=pr.k;pkb=pr.kb;}
  let k=pk;if(t.block>0&&!unblock){k=Math.min(k,.3);fx_ring(t.x,t.y,t.k.fx,1.8,.25,1);director.cnt++;}
  const jug=comboBefore(t);   // combo.js: juggled = still stunned by an earlier hit; its old flight is dropped (redirect)
  dmg*=(a.dmgMul||1)*enDmgMul(a)*chainDmgMul(a)*(a.act&&a.act.hold&&!(shot&&shot.baked)?a.act.hold.mul:1)*m2Mul(a,t,shot)*(t.takenMul||1)*parryCounterMult(a,t)*(a.dummy?TRAIN.fightDmg:1)*(jug?comboKeep(t):1)*stgTakenMul(t)*stgFinMul(a)*(a.lvMul||1);const dm=dmg*k;t.dmgLog.push([tick,dm]);if(t.dmgLog.length>40)t.dmgLog.shift();t.hp=Math.max(0,t.hp-dm);t.hurts.push(tick);t.lastHurt=tick;if(t.hurts.length>32)t.hurts.shift();{const h=t.hitTags||(t.hitTags=[]);h.push([tick,htag]);if(h.length>8)h.shift();}t.tp.mom=Math.max(-1,t.tp.mom-.2);
  trainNoteHit(a,t,dm);a.landedThisAct=true;a.lastLanded=tick;a.tp.mom=Math.min(1,a.tp.mom+.15);
  director.hits++;director.dmg+=dm;director.taken+=dm;director.lastHitTick=tick;metr.hits.push(tick);stats.dealt[a.side]+=dm;
  const wv=Math.min(4,({L:1,M:2,H:3,B:4}[w]||1)+(!shot&&a.act&&a.act.def&&a.act.def.heavy?1:0));
  // HIT FEEL: freeze on every hit (by weight), target flashes / shakes / recoils, directional shake, camera punch, impact star, numbers
  const rep=!!(fx3&&fx3.rep);enHit(a,t,wv,dm,jug,rep);   // energy.js   // fxlive.js fxRepeat: a held beam's later hits = steady rumble only (Daniel 2026-11-28)
  FXF=t;const hsOwn=hitStopOf(a),HS=rep?0:Math.min(HS_CAP_MS,hsOwn>0?hsOwn:[0,55,95,145,190][wv]);hitstopMs=Math.max(hitstopMs,HS*(k<1?.6:1));t.flashT=.11;t.jitT=t.jit0=HS/1000+.05;t.jitA=1;if(HS>0&&!isShot){a.jitA=a.jitT>0&&a.jitA>.3?a.jitA:.3;a.jitT=a.jit0=Math.max(a.jitT||0,HS/1000);}t.recoil=Math.min(1.2,t.recoil+.22*wv);
  if(!rep||tick%6===0){if(t.block>0&&k<1)SND.block(t);else SND.hit(t,rep?1:wv,!rep);}if(!rep&&level!=='watch'&&(a.side===0||t.side===0))padRumble(wv,a.side===0);   // sfx.js / pad.js
  if(rep){fx_sparks(t.x,t.y,a.k.fx,4+wv*2,6+wv*2.5);shake=Math.max(shake,.05+.025*wv);}
  else{fx_sparks(t.x,t.y,a.k.fx,10+wv*9,6+wv*2.5);fx_sparks(t.x,t.y,0xffffff,6+wv*3,9+wv*2);fx_ring(t.x,t.y,a.k.core,1.4+wv*.9,.26,1);fx_star(t,a,wv);
  if(wv>=3&&k===1){flash(.1*wv);fx_crack(t.x,t.y,wv);}
  if(wv>=3)camEvent('heavy',t,a);   // camera.js (the single-player camera keeps its punch-in + shake for hits)
  {const ddx=t.x-a.x,ddy=t.y-a.y,l=Math.hypot(ddx,ddy)||1;shakeDir=[ddx/l,ddy/l];}shake=Math.max(shake,.16*wv+.08);camPunch=Math.max(camPunch,.035*wv);}
  dmgNum(t,Math.round(dm),a.k.fx,wv);a.vx+=Math.cos(a.face)*40;a.vy+=Math.sin(a.face)*40;
  // 2D-style trading: light hits never interrupt, medium only an idle target, heavy / blowback always (unless armoured)
  const dx=t.x-a.x,dy=t.y-a.y,dd=Math.hypot(dx,dy)||1;const kvx=t.vx,kvy=t.vy;const st0=t.stun,vz0=t.vz;
  if(k===1&&wv>t.armor&&(wv>=3||(wv===2&&!t.act))){if(t.act)endAct(t);const kb=[0,160,420,800,1600][wv];t.vx+=dx/dd*kb;t.vy+=dy/dd*kb;
    stun(t,[0,150,260,600,850][wv],wv>=3?'down':'stag');if(wv>=3&&t.z<10){fx_dust(t.x,t.y,6);impactEvent('heavy',t.x,t.y,dx,dy,wv/3,a.k.fx);}
    if(kd){}   // knockback angle: kbAim below decides up / down
    else if(wv>=3&&a.z>t.z+60&&t.z>90){t.vz=-2900;t.stunKind='air';callout('SPIKE','','#ffc857',.5,true);camEvent('launch',t);}
    else if(wv===4){t.vz=(t.z-a.z)*1.4+rnd(350,800);t.stunKind='air';t.vx*=GRAV.launchPower;t.vy*=GRAV.launchPower;}
    else if(wv===3&&(t.z<40?Math.random()<.4:Math.random()<.25)){t.vz=rnd(1250,1650);t.stunKind='air';t.stun=Math.max(t.stun,ms2t(1000));t.vx*=GRAV.launchPower;t.vy*=GRAV.launchPower;callout('LAUNCH','','#8fd3ff',.5,true);camEvent('launch',t);
      if(a.k.melee&&!(a.side===0&&level==='handson'))later(200,()=>{if(a.ko||!a.on||t.ko)return;a.snapCd=0;a.gapUntil=0;snapTo(a,t.x-Math.cos(a.face)*60,t.y-Math.sin(a.face)*60,Math.random()<a.k.blink,true,t.z+40);if(!canFly(a))a.jumpAfterSnap=true;if(a.k.rhythm!==false)enter(a,'punish');});}}
  if(kbpx&&k===1){t.vx+=dx/dd*kbpx*2.2;t.vy+=dy/dd*kbpx*2.2;}
  else{t.vx+=dx/dd*(wv>=2?220:110)*pkb;t.vy+=dy/dd*(wv>=2?220:110)*pkb;}
  if(kd)kbAim(t,kd,kvx,kvy,k===1&&wv>t.armor,wv);   // blocked / parried / armoured: turned, never lifted
  comboAfter(a,t,jug,wv,st0,vz0);
  stgHit(a,t,wv,k,rep,jug);   // stagger.js: the hit fills the target's stagger bar (a full bar = dazed)   // combo.js: re-stun / juggle lift / decay / cap on a combo hit, auto chase
  if(!rep)camKnock(t,t.vx-kvx,t.vy-kvy);   // camera.js: knockback tracking shot (view only)
  if(!t.creature||wv>=3)planetHit(t,wv,dm);   // planet.js: the impact reaches scenery / pillars round the target (a creature: heavy hits only, else a herd under one sweep raises a dust wall)
  if(typeof sysHitDamage==='function')sysHitDamage(a,t,dm,wv);   // space3d.js: ultimates / counters / slams at the ground wear the planet down
  if(!shot&&!rep&&k===1&&wv>t.armor)m2After(a,t);
  if(t.hp<=0)ko(t);return true;}
// Hit stop of a move (Daniel 2026-12-27): FX Studio 3D "Hit stop" (action_settings[a].hitstop_ms) or a stand-in kit's def.hitstop_ms;
// 0 / missing = by the hit's weight. Never longer than HS_CAP_MS, so a heavy blow cannot stall the fight.
const HS_CAP_MS=240;
function hitStopOf(a){const d=a&&a.act&&a.act.def;if(!d)return 0;if(+d.hitstop_ms>0)return +d.hitstop_ms;
  const F=a.k&&a.k.src&&a.k.src.fxkit,S=F&&F.action_settings&&d.n2d?F.action_settings[d.n2d]:null;return S&&+S.hitstop_ms>0?+S.hitstop_ms:0;}
// Knockback angle: turn the push this hit added (t.v - kv0) onto kd (sim unit [x, y, z up]); its up / down part lifts / spikes.
const KB_VK=1.7;   // vertical speed per px/s of push (a heavy hit's ~850 px/s push straight up ~ the old launch, 1250-1650)
function kbAim(t,kd,kvx,kvy,full,wv){const M=Math.hypot(t.vx-kvx,t.vy-kvy);t.vx=kvx+kd[0]*M;t.vy=kvy+kd[1]*M;
  if(full)kbLift(t,kd[2]*M*KB_VK*(kd[2]>0?GRAV.launchPower:1),wv>=3);}
// vz > 0 launches (stunned in the air), vz < 0 spikes a target that is in the air (on the ground it only holds it down).
function kbLift(t,vz,big){if(vz>300){t.vz=Math.max(t.vz,vz);t.stunKind='air';t.stun=Math.max(t.stun,ms2t(Math.min(1200,300+vz*.4)));t.stunId=(t.stunId||0)+1;t.snap=null;if(t.act)endAct(t);
    if(big){callout('LAUNCH','','#8fd3ff',.5,true);camEvent('launch',t);}}
  else if(vz<-300&&t.z>10){t.vz=Math.min(t.vz,vz);if(t.stun>0)t.stunKind='air';if(big){callout('SPIKE','','#ffc857',.5,true);camEvent('launch',t);}}}
function stun(f,ms,kind){if(f.act&&f.act.def&&f.act.def.track3d)return;   // ult3d.js: a tracked ultimate is invulnerable, never stunned out of it
  f.stun=Math.max(f.stun,ms2t(ms));f.stunKind=kind;f.stunId=(f.stunId||0)+1;f.snap=null;if(f.act)endAct(f);}
function perfect(t,a){SND.snap(t);stgPerfect(a,t);slowmo=ms2t(320);stats.perfect++;callout('PERFECT SNAP','Dodged on the frame · counter ready','#ffc857',.7);flash(.25);t.tp.mom=1;t.gapUntil=0;stun(a,300,'stag');a.lastWhiff=true;director.cnt++;}
function ko(f){f.modeOn=false;if(wild&&typeof wfKo==='function'){wfKo(f);return;}   // wildfight.js: a creature falls / your fighter is down
  if(training||wild){f.hp=0;return;}   // training.js: nobody is K.O.'d, HP refills
  f.ko=true;SND.ko(f);camEvent('ko',f);if(f.act)endAct(f);director.ko++;const s=sides[f.side];stats.kos[f.side]++;
  callout('K.O.',f.k.name,'#ff3b55',.9);impactEvent('ko',f.x,f.y,f.vx,f.vy,1,f.k.fx);fx_dome(f.x,f.y,0xffffff,5);planetCrater(f.x,f.y,2.6);planetBlast(f.x,f.y,f.z,220,80);if(typeof sysKo==='function')sysKo(f);flash(.3);shake=1;slowmo=ms2t(400);
  later(450,()=>{const alive=s.team.map((g,i)=>i).filter(i=>!s.team[i].ko);if(!alive.length){endGame(f.side===1);return;}tagIn(f.side,alive[0],'rescue');});}

function distSeg(px,py,ax,ay,bx,by){const abx=bx-ax,aby=by-ay,L=abx*abx+aby*aby;const t=L?clamp(((px-ax)*abx+(py-ay)*aby)/L,0,1):0;return Math.hypot(px-ax-abx*t,py-ay-aby*t);}
function shoot(f,vx,vy,dmg,r){SND.fire(f,f.side===0?1:.7);const m=new THREE.Mesh(new THREE.SphereGeometry(r,10,8),new THREE.MeshBasicMaterial({color:f.k.core}));const gl=new THREE.Mesh(new THREE.SphereGeometry(r*2.4,10,8),add(f.k.fx,.35));m.add(gl);
  const x=f.x+Math.cos(f.face)*40,y=f.y+Math.sin(f.face)*40;const e=aimOf(f);const tt=e?Math.max(.05,Math.hypot(e.x-x,e.y-y)/(Math.hypot(vx,vy)||1)):1;const vz=e?clamp((e.z+terrPx(e.x,e.y)-f.z-terrPx(x,y))/tt,-2500,2500):0;   // aimed by true height (mountains & valleys)
  m.position.copy(VA(x,y,f.z,1.1));scene.add(m);shots.push({m,x,y,z:f.z,vx,vy,vz,dmg,side:f.side,life:ms2t(1400),owner:f,akind:f.act?f.act.kind:null});/* akind: parryphase.js (ultimate shots keep the old parry) */}
function stepShots(){for(let i=shots.length-1;i>=0;i--){const s=shots[i];const px=s.x,py=s.y;s.x+=s.vx*DT;s.y+=s.vy*DT;s.z=clamp((s.z||0)+(s.vz||0)*DT,0,ZMAX+200);s.life--;s.m.position.copy(VA(s.x,s.y,s.z,1.1));
  let dead=s.life<=0||s.x<0||s.x>W||s.y<0||s.y>H;
  if(!dead&&planetShot(s))dead=true;   // planet.js: pillars / buildings block shots
  if(!dead)for(const t of foesOf(s.side)){   // training: every dummy
    if(t&&!t.ko&&t.on&&!t.phantom&&distSeg(t.x,t.y,px,py,s.x,s.y)<42+(t.hitR?t.hitR/K:0)&&Math.abs((s.z||0)-t.z)<90+(t.cH?t.cH/K:0)){const owner=s.owner;if(t.parry>0){damage(owner,t,s.dmg,'L',true,s);}else{damage(owner,t,s.dmg,s.dmg>50?'M':'L',true,s);if(s.redirected)s.redirected=false;else dead=true;}break;}}
  if(dead){scene.remove(s.m);shots.splice(i,1);}}}

/* ---- auto reactions (2D: rare) ---- */
function incomingShot(f,trig){for(const s of shots){if(s.side===f.side)continue;if(Math.abs((s.z||0)-f.z)>160)continue;const dx=f.x-s.x,dy=f.y-s.y,sp=Math.hypot(s.vx,s.vy)||1;const along=(dx*s.vx+dy*s.vy)/sp;if(along<0||along>(trig||300))continue;const perp=Math.abs(dx*s.vy-dy*s.vx)/sp;if(perp<60)return along/sp*1000;}return null;}
function incoming(f,e,lead){// real kits: the real hit moments of e's action (hittime.js: data + measured), within lead ms (150)
  if(e.act&&e.act.def.fx2d){if(e.act.kind==='react')return null;const n=htNext(e,f,lead||150);return n?n.dt:null;}
  if(!e.act||!e.act.def.hits)return null;const a=e.act;for(const h of a.def.hits){const dt=h[0]-a.t*TICK;if(dt>0&&dt<=150){const d=Math.hypot(f.x-e.x,f.y-e.y);if(h[3]===0||d<=h[3]+40)return dt;}}return null;}
function autoReact(f,e){const r=f.k.react;const side=r.kind==='sidestep';if(f.reactCd>tick||actLocked(f)||(f.act&&!(side&&f.act.kind==='normal'&&cancelOk(f,'dash')))||f.stun>0||f.snap||f.ko)return;let inc=r.shotsOnly?null:incoming(f,e);if(inc==null&&(side||r.kind==='dodge'))inc=incomingShot(f,r.trig);if(inc==null)return;
  if(f.side===0&&level==='handson')return;
  if(Math.random()>r.p)return;f.reactCd=tick+ms2t(r.cd||1400);
  if(side){if(f.act)endAct(f);const a=Math.atan2(f.y-e.y,f.x-e.x)+(Math.random()<.5?1.5:-1.5);const dd=r.dist||320;if(!f.k.real)f.iframe=ms2t(230);f.snapCd=0;snapTo(f,f.x+Math.cos(a)*dd,f.y+Math.sin(a)*dd,false,true,f.z+rnd(-140,140));if(f.snap)f.snap.dodge=true;fx_ring(f.x,f.y,0xffffff,2,.2,1);if(r.counter||!f.k.real)f.counterAt=tick+ms2t(140);director.cnt++;return;}
  if(r.kind==='parry'){f.parry=ms2t(300);startAct(f,{dur:300,hits:[],fx:[]},'react','parry');}
  else if(r.kind==='block'){f.block=ms2t(420);startAct(f,{dur:420,hits:[],fx:[]},'react','block');}
  else{const a=Math.atan2(f.y-e.y,f.x-e.x)+(Math.random()<.5?1.2:-1.2);f.iframe=ms2t(220);snapTo(f,f.x+Math.cos(a)*200,f.y+Math.sin(a)*200,Math.random()<f.k.blink);if(f.snap)f.snap.dodge=true;}}

/* ---- tagging ---- */
function tagIn(side,idx,kind){if(training)return;if(wild){if(side===0){sides[0].team[sides[0].on].modeOn=false;wildTag(idx);}return;}const s=sides[side];const out=s.team[s.on];const e=enemyOf(out);if(!out.ko){if(out.act)endAct(out);fx_ghost(out,out.x,out.y);out.bench=tick;}out.modeOn=false;setOn(out,false);
  s.on=idx;const f=s.team[idx];setOn(f,true);f.pose.rotation.set(0,0,0);f.stun=0;f.dazeUntil=0;f.vx=f.vy=0;f.act=null;f.snap=null;f.gone=0;
  const free=side===0&&level==='handson'&&!lockTarget();   // combo.js: your tag-in with no lock takes over where you stood (no jump onto the opponent)
  if(free){f.x=out.x;f.y=out.y;f.z=out.z;f.face=out.face;}else{const a=rnd(0,TAU);f.x=clamp(e.x+Math.cos(a)*420,60,W-60);f.y=clamp(e.y+Math.sin(a)*420,60,H-60);f.z=clamp(e.z+300,0,ZMAX);f.face=Math.atan2(e.y-f.y,e.x-f.x);}f.vz=0;
  enter(f,'engage');f.snapCd=0;const tx=e.x-Math.cos(f.face)*70,ty=e.y-Math.sin(f.face)*70;
  if(free){}else if(f.k.entrance==='axe'){f.leap=ms2t(300);f.leapFrom=[f.x,f.y];f.leapTo=[tx,ty];later(300,()=>{if(f.ko||!f.on)return;fx_dome(f.x,f.y,f.k.fx,4.5);fx_crack(f.x,f.y,4);fx_dust(f.x,f.y,14);shake=Math.max(shake,.9);flash(.25);if(!e.ko&&Math.hypot(e.x-f.x,e.y-f.y)<170)damage(f,e,f.k.entranceDmg||(kind==='rescue'?70:110),f.k.key==='sueko'?'B':'H');});}
  else snapTo(f,tx,ty,f.k.blink>.3,true,e.z);
  if(f.k.entrance==='oath')later(150,()=>{if(f.ko||!f.on)return;runFx(f,'oath',4.2);if(!e.ko&&Math.hypot(e.x-f.x,e.y-f.y)<190){damage(f,e,f.k.entranceDmg,'M');later(60,()=>damage(f,e,f.k.entranceDmg,'M'));}});
  // real kits: the character's own switch_in action (its FX play through fxlive.js)
  if(f.k.switchIn)later(60,()=>{if(f.ko||!f.on)return;startAct(f,f.k.switchIn,'special','switch_in');});
  else if(!f.k.entrance)later(140,()=>{if(f.ko||!f.on)return;fx_slash(f,4.6,f.k.fx,true);fx_ring(f.x,f.y,f.k.fx,3.5,.35);if(!e.ko&&Math.hypot(e.x-f.x,e.y-f.y)<160)damage(f,e,kind==='rescue'?60:90,'M');});
  s.tagCd=tick+ms2t(side===0?3000:7000);stats.tags[side]++;if(side===0||kind==='rescue')callout(kind==='rescue'?'RESCUE':'TAG',f.k.name+' cuts in',cssc(f.k.fx),.7,true);
  if(f.side===0)hudFor=-1;}
