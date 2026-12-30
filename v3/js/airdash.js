'use strict';
/* Air + dash attacks (Daniel 2026-11-29). Actions named after their key's slot are picked by the game automatically:
     attack_air_<slot>       while airborne (f.z > 8, as hold.js's _air)
     attack_dash_<slot>      during a Space dash (a snap started outside an action; the AI's own dashes count too) or
                             DASH_GRACE_MS after it ends. Pressing the key mid-dash cuts the dash into the attack.
     attack_air_dash_<slot>  both at once; falls back to attack_air_dash, then the air ones, then the dash ones
   slot = normal (J, a chain of its own: attack_air_normal, attack_air_normal_2 ...), special (K), special_2 (L),
   ultimate (I). The mode alone (attack_air / attack_dash / attack_air_dash) = any key in that state.
   Names / order: COND3D.varInfo / varOrder (js/conds3d.js); clips fall back the same way, then to the plain key's clip.
   No variant for the state = the plain action, exactly as before. An air variant HANGS the fighter: no gravity while
   it plays (gravity.js groundAltitude -> airHang), then it falls as usual.
   Air attacks are INDEPENDENT attacks (Daniel 2026-11-29, air + air_dash only; dash attacks unchanged):
   - no built-in lunge toward the target (realkits.js); only their own FX Studio 3D movement (move3d) moves them
   - their own Conditions: the AI starts one on its own while airborne (realkits.js trigger, combat.js vTrigOk);
     one with Conditions is left out of the AI's chain / its plain triggers' swap (your keys still play it)
   - their own cooldown (cooldown_ms, 0 = none), not the key's: f.trig['x:'+name].cdUntil, shared by trigger + key.
     A cooling air attack is skipped for the next variant of the state, never for the plain ground action.
   Dash variants keep the old rules (key's cooldown, plain action's conditions, lunge). */
const DASH_GRACE_MS=150;
const VAR_SLOT={heavy:'heavy',proj:'projectile',normal:'normal',special:'special',special2:'special_2',ult:'ultimate'};   // kit slot -> name slot
function vDash(f){return !!(f.snap&&f.snap.dash)||tick-(f.dashEnd==null?-1e9:f.dashEnd)<=ms2t(DASH_GRACE_MS);}
function vMode(f){const a=f.z>8,d=vDash(f);return a&&d?'air_dash':a?'air':d?'dash':'';}
const vAir=d=>!!(d&&d.vmode&&d.vmode!=='dash');   // an independent air attack (attack_air_* / attack_air_dash_*)
const vSt=(f,d)=>f.trig['x:'+d.n2d]||(f.trig['x:'+d.n2d]={});
function vCooling(f,d){return vAir(d)&&tick<(vSt(f,d).cdUntil||0);}
// an air attack just started (key or trigger): its own cooldown runs from now
function vStartCd(f,d){if(!vAir(d))return;const st=vSt(f,d);st.last=tick;st.fired=tick;st.cdUntil=tick+ms2t(d.mcd||0);}
// combat.js realTriggers: an air attack's own trigger only fires in its state (airborne; air_dash also dashing)
function vTrigOk(f,d){if(!vAir(d))return true;const m=vMode(f);return m===d.vmode||(d.vmode==='air'&&m==='air_dash');}
/* The variant kit slot s (normal / special / special2 / ult) plays now: {def, mode, i (chain index, normals)}, or
   {cool: true} (every air attack for the state is cooling: the key waits, no ground action), or null (plain action).
   ai = the AI's own pick (chain / plain trigger swap): air attacks with their own Conditions are left to their trigger. */
function vPick(f,s,ai){const V=f.k.vars;if(!V)return null;const m=vMode(f);if(!m)return null;let cool=false;
  const ok=d=>{if(!formAllows(f,d)||(ai&&d.vtrig))return false;if(vCooling(f,d)){cool=true;return false;}return true;};
  for(const [mm,sl] of COND3D.varOrder(m,VAR_SLOT[s])){const g=V[mm];if(!g)continue;
    if(sl==='normal'||sl==='heavy'){const L=g[sl]||[],n=L.length;if(!n)continue;const vi=f.vni||(f.vni={}),vk=mm+(sl==='heavy'?'h':'');
      // the chain resets 900 ms after the last air hit ENDED (not started: long air hits ran past it and always restarted at 1)
      const live=f.act&&f.act.kind==='normal'&&f.act.def.vmode===mm,last=Math.max(f.lastNormal,f.vEnd==null?-1e9:f.vEnd);
      let i=(!live&&tick-last>ms2t(900))||f.vchain!==mm?0:(vi[vk]||0);
      for(let t=0;t<n;t++,i++)if(ok(L[i%n]))return {def:L[i%n],mode:mm,i:i%n};}
    else{const d=g[sl||'any'];if(d&&ok(d))return {def:d,mode:mm,i:0};}}
  return cool?{cool:true}:null;}
// a normal-chain variant is played: the chain moves on (its own counter per mode)
function vUse(f,vp){if(!vp||!vp.def)return;vStartCd(f,vp.def);const g=f.k.vars[vp.mode],hv=(g.heavy||[]).includes(vp.def);if(!hv&&!g.normal.includes(vp.def))return;
  (f.vni||(f.vni={}))[vp.mode+(hv?'h':'')]=vp.i+1;f.vchain=vp.mode;f.lastNormal=tick;}
// may this pick cut the running dash (snap)? Only a real dash (not blinking out) with a variant to play
function vCut(f,vp){return !!(vp&&vp.def&&f.snap&&f.snap.dash&&!f.snap.blink&&f.gone<=0);}
function vCutDash(f){if(f.snap){f.dashEnd=tick;f.snap=null;}}
// gravity.js: an air variant holds the fighter where it is while it plays
function airHang(f){const a=f.act;
  // the air heavy hold: hangs while it charges, then dives
  if(a&&a.hold&&a.def.dive&&f.z>0&&f.stun<=0){if(a.freeze||a.t*TICK<a.def.dur*.35){f.vz=0;return true;}f.vz=Math.min(f.vz,-3000);return false;}
  if(!a||!a.def.vmode||a.def.vmode==='dash'||f.stun>0||f.z<=0)return false;f.vz=0;return true;}
