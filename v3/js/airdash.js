'use strict';
/* Air + dash attacks (Daniel 2026-11-29). Actions named after their key's slot are picked by the game automatically:
     attack_air_<slot>       while airborne (f.z > 8, as hold.js's _air)
     attack_dash_<slot>      during a Space dash (a snap started outside an action; the AI's own dashes count too) or
                             DASH_GRACE_MS after it ends. Pressing the key mid-dash cuts the dash into the attack.
     attack_air_dash_<slot>  both at once; falls back to attack_air_dash, then the air ones, then the dash ones
   slot = normal (J, a chain of its own: attack_air_normal, attack_air_normal_2 ...), special (K), special_2 (L),
   ultimate (I). The mode alone (attack_air / attack_dash / attack_air_dash) = any key in that state.
   Names / order: COND3D.varInfo / varOrder (js/conds3d.js); clips fall back the same way, then to the plain key's clip.
   No variant for the state = the plain action, exactly as before. Your keys AND the AI use them (its normal attacks,
   condition-triggered specials / ultimate). An air variant HANGS the fighter: no gravity while it plays (gravity.js
   groundAltitude -> airHang), then it falls as usual. The kit slot's cooldown is shared with the plain action. */
const DASH_GRACE_MS=150;
const VAR_SLOT={normal:'normal',special:'special',special2:'special_2',ult:'ultimate'};   // kit slot -> name slot
function vDash(f){return !!(f.snap&&f.snap.dash)||tick-(f.dashEnd==null?-1e9:f.dashEnd)<=ms2t(DASH_GRACE_MS);}
function vMode(f){const a=f.z>8,d=vDash(f);return a&&d?'air_dash':a?'air':d?'dash':'';}
// The variant kit slot s (normal / special / special2 / ult) plays now: {def, mode, i (chain index, normals)} or null.
function vPick(f,s){const V=f.k.vars;if(!V)return null;const m=vMode(f);if(!m)return null;
  for(const [mm,sl] of COND3D.varOrder(m,VAR_SLOT[s])){const g=V[mm];if(!g)continue;
    if(sl==='normal'){const L=g.normal,n=L.length;if(!n)continue;const vi=f.vni||(f.vni={});
      let i=tick-f.lastNormal>ms2t(900)||f.vchain!==mm?0:(vi[mm]||0);
      for(let t=0;t<n;t++,i++)if(formAllows(f,L[i%n]))return {def:L[i%n],mode:mm,i:i%n};}
    else{const d=g[sl||'any'];if(d&&formAllows(f,d))return {def:d,mode:mm,i:0};}}
  return null;}
// a normal-chain variant is played: the chain moves on (its own counter per mode)
function vUse(f,vp){if(!vp||!f.k.vars[vp.mode].normal.includes(vp.def))return;
  (f.vni||(f.vni={}))[vp.mode]=vp.i+1;f.vchain=vp.mode;f.lastNormal=tick;}
// may this pick cut the running dash (snap)? Only a real dash (not blinking out) with a variant to play
function vCut(f,vp){return !!(vp&&f.snap&&f.snap.dash&&!f.snap.blink&&f.gone<=0);}
function vCutDash(f){if(f.snap){f.dashEnd=tick;f.snap=null;}}
// gravity.js: an air variant holds the fighter where it is while it plays
function airHang(f){const a=f.act;if(!a||!a.def.vmode||a.def.vmode==='dash'||f.stun>0||f.z<=0)return false;f.vz=0;return true;}
