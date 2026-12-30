'use strict';
/* Heavy attacks, projectiles, grab, special mode, drop form (Mr D 2026-12-30). Data: stdacts.js (borrowed when a character
   has no version of its own). Inputs: heavy X / mouse back, projectile Z / mouse forward, mode B, drop form H, grab = light
   + heavy together (pad: pad.js).
   Heavy: its own chain (attack_heavy, _2, _3). After 1 light hit it is the launcher, after 2 the sweep, after 3+ the finisher.
   Held = charged (attack_heavy_hold); held in the air = dive slam (attack_heavy_hold_air).
   Projectile: an action with no damaging effect of its own fires the built-in shot, straight ahead unless there is a target.
   Special mode: special / special 2 / ultimate / projectile play their @M version; air versions hit 25 % harder; you take
   settings.modeTakenPct % damage while it is on. Ends on K.O. and tag. */
const M2_CHAIN_MS=450,M2_GRAB_MS=90,M2_MODE_CD=1500,M2_SHOT_DMG=45,M2_GRAB_DMG=70;
const m2Ground=a=>a&&a.kind==='normal'&&!a.def.heavy&&!a.def.proj&&!a.def.grab&&!a.def.vmode;
// false = not now (busy / nothing to play); 'wait' = queued behind the chain hit that is playing
function m2Heavy(f,e){if(actLocked(f))return false;
  const vp=vPick(f,'heavy');if(vp&&!vp.def)return false;
  if(f.stun>0||f.gone>0||(f.snap&&!vCut(f,vp)))return false;
  if(f.act&&f.act.kind!=='normal')return false;
  if(f.act&&!chainReady(f)){f.bufChain='heavy';return 'wait';}
  const lights=m2Ground(f.act)||(f.lastLight&&tick-(f.nEnd==null?-1e9:f.nEnd)<=ms2t(M2_CHAIN_MS))?f.ni:0;
  if(f.act)endAct(f);
  if(vp){vCutDash(f);vUse(f,vp);startAct(f,vp.def,'normal','H');stats.used[f.side].normal++;return true;}
  const B=f.k.branches||{},L=f.k.heavies||[];let def=lights>=3?B.finisher:lights===2?B.sweep:lights===1?B.launcher:null;
  if(def&&!formAllows(f,def))def=null;
  if(!def){const usable=L.filter(d=>formAllows(f,d));if(!usable.length)return false;
    if(tick-(f.hvEnd==null?-1e9:f.hvEnd)>ms2t(900))f.hvN=0;def=usable[(f.hvN||0)%usable.length];f.hvN=(f.hvN||0)+1;}
  f.ni=0;f.lastLight=false;startAct(f,def,'normal','H');stats.used[f.side].normal++;return true;}
function m2Projectile(f){if(f.stun>0||f.gone>0||actLocked(f))return false;
  const vp=vPick(f,'proj');if(vp&&!vp.def)return false;
  const def=vp?vp.def:(f.modeOn&&f.k.mode&&f.k.mode.proj)||f.k.proj;if(!def||!formAllows(f,def))return false;
  if((f.cds.proj||0)>tick||(f.snap&&!vCut(f,vp)))return false;
  if(f.act&&(f.act.kind!=='normal'||!cancelOk(f,'skill')))return false;if(f.act)endAct(f);
  if(vp){vCutDash(f);vUse(f,vp);}
  f.cds.proj=tick+ms2t(def.mcd||900);startAct(f,def,'normal','P');return true;}
function m2Grab(f,pair){const def=f.k.grab;if(!def||f.stun>0||f.gone>0||(f.z>8&&!canFly(f))||!formAllows(f,def))return false;
  if(f.act&&(f.act.kind!=='normal'||actLocked(f)))return false;if(f.act)endAct(f);f.snap=null;f.bufChain=false;startAct(f,def,'normal','G');return true;}
// light + heavy pressed together: the attack the first key started becomes a grab
function m2Press(f,code){const p=f.press;f.press={code,t:tick};
  if(!p||p.code===code||tick-p.t>ms2t(M2_GRAB_MS))return false;
  if(f.act&&f.act.t*TICK>M2_GRAB_MS+TICK)return false;
  if(!m2Grab(f,true))return false;f.press=null;holdKey=null;return true;}   // hold.js: neither button's hold fires after
function m2Mode(f){if(f.stun>0||f.gone>0||f.snap||(f.act&&(f.act.kind!=='normal'||actLocked(f))))return false;
  if((f.modeCd||0)>tick||!f.k.mode)return false;const def=f.modeOn?f.k.modeOffAct:f.k.modeOnAct;if(!def||!formAllows(f,def))return false;
  if(f.act)endAct(f);f.modeOn=!f.modeOn;f.modeCd=tick+ms2t(M2_MODE_CD);startAct(f,def,'mode',def.n2d);
  fx_ring(f.x,f.y,f.modeOn?f.k.fx:0x9aa1bd,2.6,.3,1);if(f.modeOn){fx_dome(f.x,f.y,f.k.fx,3);SND.transform(f);}
  if(f.on)callout(f.modeOn?'SPECIAL MODE':'MODE OFF',f.k.name,f.modeOn?cssc(f.k.fx):'#9aa1bd',.6,true);return true;}
function m2DropForm(f){if(!f.k.forms3d||!(f.form3>0)||f.stun>0||f.gone>0||f.act||f.z>8||f.tfPending)return false;formApply(f,f.form3-1,true);return true;}
// fighter.js, each tick of an action: the built-in shot / grab, the mode's aura
function m2Step(f,a){const d=a.def;if(a.freeze||a.m2||a.t*TICK<d.dur*.45)return;a.m2=true;
  if(d.shot){const mul=a.hold?a.hold.mul:1,dm=M2_SHOT_DMG*(d.power||1)*mul*(f.modeOn&&!d.modeV?1.25:1),v=1500+(mul-1)*500;
    shoot(f,Math.cos(f.face)*v,Math.sin(f.face)*v,dm,.13*Math.min(2,mul));shots[shots.length-1].baked=true;}
  if(d.grab){for(const t of foesOf(f.side)){if(!t||t.ko||!t.on||t.gone>0||t.phantom)continue;const dx=t.x-f.x,dy=t.y-f.y,l=Math.hypot(dx,dy);
      if(l>150+(t.hitR?t.hitR/K:0)||Math.abs(t.z-f.z)>90||(l>40&&(dx*Math.cos(f.face)+dy*Math.sin(f.face))/l<.2))continue;
      if(damage(f,t,M2_GRAB_DMG,'L',false,null,0,true,true)){stun(t,800,'down');callout('GRAB',f.k.name,cssc(f.k.fx),.4,true);}break;}}}
// combat.js damage(): extra damage of the move and the mode
function m2Mul(a,t,shot){let m=t.modeOn?settings.modeTakenPct/100:1;if(shot&&shot.baked)return m;const x=a.act,d=x&&x.def;if(!d)return m;
  m*=d.power||1;if(a.modeOn&&!d.modeV&&(x.kind==='special'||x.kind==='special2'||x.kind==='ult'||d.proj))m*=1.25;return m;}
// combat.js damage(), after a clean hit: what each heavy does to the target
function m2After(a,t){const h=a.act&&a.act.def&&a.act.def.hitFx;if(!h||t.hp<=0||t.creature)return;
  if(h==='launch'){kbLift(t,1500,true);}
  else if(h==='sweep'){if(t.z<40){t.vz=0;stun(t,750,'down');}}
  else{t.vx*=1.6;t.vy*=1.6;if(t.z>25&&a.z>t.z)t.vz=Math.min(t.vz,-1400);stun(t,700,t.z>25?'air':'down');}}
