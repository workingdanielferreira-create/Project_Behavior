'use strict';
/* Hold attacks (Daniel 2026-11-28). Holding an attack key plays that key's hold action:
   left click = attack_hold, Ctrl + left click = attack_special_hold, L = attack_special_2_hold, wheel click = ultimate_hold.
   - The press still fires the tap action at once (no lag). If the key is still down after settings.holdMs, the hold
     action cuts in and replaces it (the tap's FX already out keep going).
   - Variants (js/conds3d.js holdNames): a position _up (R held) / _down (F held) / _air (airborne) and a direction
     _fwd / _bwd / _left / _right (WASD against the facing, the run clips' 45 / 135 deg sectors). Picked most specific
     first: attack_hold_air_bwd > attack_hold_air > attack_hold_bwd > attack_hold. None of them = nothing happens.
   - How it plays while the key stays down = FX Studio 3D "Hold behaviour" (action_settings[a].hold3d, COND3D.holdCfg):
     once       plays its full length once (letting go changes nothing)
     charge     plays up to the charge frame and waits there while held (up to max_charge_ms, then fires by itself);
                damage x (1 + charge_dmg_pct % x charge / max) for every hit of the action; release = finishes
     continuous loops frames loop_from..loop_to while held (FX keep playing); release = plays the rest after loop_to
     repeat     restarts each time it ends while held (the variant is picked again each time, so you can steer it)
   - Your fighter only (Commander + Hands-on). The AI plays a hold action only through its own conditions, as once.
   While held, the action time stands still (charge) or jumps back (continuous): fighter.js holdStep moves it, fx3d.js
   Runner.tick freezes / rewinds the FX lane (a.freeze / a.seek), glbody.js follows it (a.gseek), FX Studio 3D movement
   (move3d) holds at the loop's end instead of jumping back (a.mt). */
const HOLD_KEYS={KeyX:'attack_heavy',KeyZ:'attack_projectile',KeyJ:'attack',KeyK:'attack_special',KeyL:'attack_special_2',KeyI:'ultimate'};
const HOLD_TAPS={normal:1,special:1,special2:1,ult:1};   // the hold cuts into these (the tap it replaces); anything else = wait
let holdKey=null;   // the attack key held now: {code, f, t0, done}
// keydown (input.js), first press only
function holdPress(code){if(!HOLD_KEYS[code]||level==='watch')return;const f=sides[0].team[sides[0].on];holdKey=f&&!f.ko?{code,f,t0:tick,done:false}:null;}
// keyup (input.js)
function holdRelease(code){if(holdKey&&holdKey.code===code)holdKey=null;
  const f=sides[0].team[sides[0].on],a=f&&f.act;if(a&&a.hold&&a.hold.code===code)a.hold.rel=true;}
// where the fighter is / which way WASD points against its facing
function holdPos(f){return keys.KeyR?'up':keys.KeyF?'down':f.z>8?'air':'';}
function holdDir(f){const d=inputDir;if(!d)return '';const r=((Math.atan2(d[1],d[0])-f.face+Math.PI)%TAU+TAU)%TAU-Math.PI,a=Math.abs(r)*180/Math.PI;
  return a<45?'fwd':a>135?'bwd':r>0?'right':'left';}   // sim y = world +z: a positive angle from the facing = the fighter's right
function holdPick(f,base){const H=f.k.holds;if(!H)return null;
  for(const n of COND3D.holdNames(base,holdPos(f),holdDir(f)))if(H[n]&&formAllows(f,H[n]))return H[n];return null;}
function holdStart(f,def,code,n){const C=def.hold||COND3D.holdCfg(null,def.frames);const a=startAct(f,def,'hold',def.n2d);
  a.hold={code,mode:C.mode,cfg:C,rel:false,chg:0,mul:1,n:n||0,looped:false,out:false,full:false};
  f.cds['h:'+def.n2d]=tick+ms2t(def.mcd||0);return a;}
// sim tick, every fielded fighter (fighter.js): the held key reaching the hold time, a missed key-up
function holdTick(f){const H=holdKey;
  if(H&&H.f===f&&!H.done){
    if(!keys[H.code]||!f.on||f.ko)holdKey=null;
    else if(tick-H.t0>=ms2t(settings.holdMs))holdFire(f,H);}
  const a=f.act;if(a&&a.hold&&!a.hold.rel&&(f.side!==0||!keys[a.hold.code]))a.hold.rel=true;}
function holdFire(f,H){
  if(f.act&&(!HOLD_TAPS[f.act.kind]||actLocked(f)))return;   // actLocked: its uninterruptible time (combat.js)   // another action (defend, a hold already playing ...): waits while the key stays down
  if(f.act&&f.act.def.grab)return;
  if(f.stun>0||f.gone>0||(f.snap&&!f.act)||f.leap>0||f.formChannel>=0)return;   // busy; a snap that is the tap's own lunge may be cut
  H.done=true;const def=holdPick(f,HOLD_KEYS[H.code]);if(!def)return;   // no hold action for this key: the tap stands
  if((f.cds['h:'+def.n2d]||0)>tick){deny(H.code);return;}
  if(f.act)endAct(f);holdStart(f,def,H.code,0);f.buf=null;f.bufChain=false;flashKey(H.code);}
// fighter.js action timeline, instead of the plain a.t++ / end, for an action started by a held key
function holdStep(f,a){const h=a.hold,C=h.cfg,fm=a.def.frameMs||TICK,total=Math.max(1,Math.ceil(a.def.dur/TICK));a.freeze=false;
  if(h.mode==='charge'&&!h.rel&&a.t*TICK>=C.charge_frame*fm){   // waiting on the charge frame
    h.chg+=TICK;const max=C.max_charge_ms,u=max>0?Math.min(1,h.chg/max):1;h.mul=1+C.charge_dmg_pct/100*u;a.freeze=true;
    if(max>0&&h.chg>=max&&!h.full){h.full=true;h.rel=true;fx_ring(f.x,f.y,f.k.fx,1.8,.22,1);}   // full charge: fires by itself
    return;}
  a.t++;
  if(h.mode==='continuous'){const s=Math.min(total-1,Math.round(C.loop_from*fm/TICK)),e=Math.min(total,Math.max(s+1,Math.round((C.loop_to+1)*fm/TICK)));
    if(h.rel){if(!h.out){h.out=true;if(a.t<e){a.t=e;a.seek=e;a.gseek=true;}}}   // let go: out of the loop, the rest plays
    else if(a.t>=e){a.t=s;a.seek=s;a.gseek=true;h.looped=true;}
    a.mt=h.looped&&!h.out?e:a.t;}   // 3D movement holds at the loop's end
  if(a.t*TICK>=a.def.dur){
    if(h.mode==='repeat'&&!h.rel&&f.side===0&&keys[h.code]){const def=holdPick(f,HOLD_KEYS[h.code])||a.def;endAct(f);holdStart(f,def,h.code,h.n+1);}
    else endAct(f);}}
