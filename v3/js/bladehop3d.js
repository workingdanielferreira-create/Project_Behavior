'use strict';
/* Blade hop in 3D (Daniel 2026-11-29, "implement the blade hop feature to v3d"; port of laser/bladehop.py). Solo + Battle.
   His picks: BOTH kinds of blades are hop beacons (FX Studio blade effects with Blade hop on, and 3D swarm blades with
   fx3d.eb_hop on); the chain throws REAL 3D blades (eblade3d.js HopBlade); a fighter lands at the blade's real 3D spot
   (a planted blade = on the ground beside it, one hanging in the air = mid-air at it); move3d gains a "blinks onto a hop
   blade" start (fxlive.js mv3Start, FX3D.movePlan start_mode 'blade').

   Beacons: FX3D Runner.hopBeacons (fx3d.js) = 2D blade insts in world space + swarm / thrown blades. field = planted or
   standing still and not thrown by a chain; the rest are "thrown" (launched). Picks: newest (latest launched, else the
   youngest) / behind (past the target from the fighter, nearest the target; none: nearest the target) / nearest (to the
   fighter).

   The chain (action_settings[action].hop, same keys as FX Studio's HOP_DEFAULTS): while the action plays it throws every
   field beacon (max_throws, 0 = all) one by one: pick one (field_pick), take it by source - recall (it streaks to the
   hand, then is thrown), ground (launched from where it stands), blink (the fighter blinks onto it, pulls it out and
   throws it) or mix (seeded pick per throw) - throw a 3D blade at the target, wait for blink_on (passes / stops /
   delay), blink out (gone_ms), land on land_pick (arrive: catch / stay / shatter), wait the gap (gap_start_ms easing to
   gap_end_ms) and go again. The action loops while the chain runs; once every field blade is thrown the action ends and
   `finisher` (an action name) plays. No field blade when the action starts = the action plays once, as normal.
   Units: world metres (y up, the FX frame renderer.js VA); the sim is 2D px (x, y) + height z. */
const HOP_DEF={enabled:false,source:'mix',field_pick:'nearest',max_throws:0,speed:26,damage:2,knockback:4,spread_deg:35,laser_trail:14,after:'hang',
  past_px:110,hold_ms:1500,arrive:'catch',blink_on:'passes',delay_ms:120,gone_ms:40,land_pick:'newest',gap_start_ms:380,gap_end_ms:60,finisher:''};
const HOP_ENUM={source:['mix','recall','ground','blink'],field_pick:['nearest','farthest','random'],after:['hang','plant','fly'],arrive:['catch','stay','shatter'],
  blink_on:['passes','stops','delay'],land_pick:['newest','behind','nearest']};
const HOP_WAIT_MAX=90,HOP_WINDUP_K=.25,HOP_GAP_CURVE=.6;
function hopCfg(h){const o={};h=h||{};for(const k in HOP_DEF){let v=h[k]===undefined?HOP_DEF[k]:h[k];
  if(typeof HOP_DEF[k]==='number'){v=+v;if(!isFinite(v))v=HOP_DEF[k];}else if(typeof HOP_DEF[k]==='boolean')v=!!v;else if(HOP_ENUM[k]&&HOP_ENUM[k].indexOf(v)<0)v=HOP_DEF[k];else v=String(v==null?'':v);o[k]=v;}
  return o;}
const hopTicks=ms=>Math.max(1,Math.round((+ms||0)/TICK));
const simOf=P=>({x:P.x/K+W/2,y:P.z/K+H/2,z:Math.max(0,P.y/K)});   // world feet -> sim (renderer.js VA inverse, h 0)

// this fighter's hop beacons, once per tick (hopFresh after a change)
function hopBeacons(f){const S=f&&f.fx3;if(!S||!f.on||f.ko||!S.run.hopBeacons)return [];
  if(S.bt!==tick){S.bt=tick;try{S.bl=S.run.hopBeacons();}catch(err){console.error('hop beacons',err);S.bl=[];}}return S.bl;}
function hopFresh(f){if(f&&f.fx3)f.fx3.bt=-1;}
function hopAlive(b){return b.inst?!!(window.FXK&&FXK.hopIsBeacon(b.inst)):b.obj?b.obj.isBeacon():!b.gone;}
function hopTarget(f){const S=f.fx3,c=S&&S.run.ctx;if(c&&c.target)return c.target.centre.clone();const e=enemyOf(f);return e?VA(e.x,e.y,e.z,.9+(e.h||0)):VA(f.x+Math.cos(f.face)*200,f.y+Math.sin(f.face)*200,f.z,.9);}
function hopPick(f,mode,pool){const bs=pool||hopBeacons(f);if(!bs.length)return null;
  const best=(L,fn)=>L.reduce((m,b)=>m==null||fn(b)<fn(m)?b:m,null);
  if(mode==='newest'){const fl=bs.filter(b=>b.launched);return best(fl.length?fl:bs,b=>-b.seq);}
  const me=VA(f.x,f.y,f.z,.9+(f.h||0));
  if(mode==='behind'){const T=hopTarget(f),lx=T.x-me.x,lz=T.z-me.z;const back=bs.filter(b=>(b.at.x-T.x)*lx+(b.at.z-T.z)*lz>0);return best(back.length?back:bs,b=>b.at.distanceToSquared(T));}
  return best(bs,b=>b.at.distanceToSquared(me));}
function hopCount(f,which){const bs=hopBeacons(f);return which==='any'?bs.length:which==='thrown'?bs.filter(b=>b.launched&&!b.field).length:bs.filter(b=>b.field).length;}
function hopHand(f){const S=f.fx3;if(!S)return VA(f.x,f.y,f.z,1.3);const R=S.run;return R.anchorWorld('wtip',new THREE.Vector3())||R.anchorWorld('haR',new THREE.Vector3())||VA(f.x,f.y,f.z,1.3+(f.h||0));}

/* vanish / reappear (the chain's own blink: no snap, the fighter is gone while f.hopGone) */
function hopVanish(f){if(f.hopGone)return;f.hopGone=true;fx_ghost(f,f.x,f.y);fx_ring(f.x,f.y,f.k.fx,2.4,.25,1);fx_sparks(f.x,f.y,f.k.fx,10,5);
  f.gone=Math.max(f.gone,2);f.snap=null;f.vx=f.vy=0;f.vz=0;}
function hopAppear(f,feet){const a=VA(f.x,f.y,f.z,1);
  if(feet){const s=simOf(feet);f.x=clamp(s.x,30,W-30);f.y=clamp(s.y,30,H-30);f.z=clamp(s.z,0,ZMAX);}
  f.vx=f.vy=0;f.vz=0;f.snap=null;f.gone=0;f.hopGone=false;
  const e=enemyOf(f);if(e)f.face=Math.atan2(e.y-f.y,e.x-f.x);
  fx_streak(a,VA(f.x,f.y,f.z,1),f.k.fx,.04);fx_ring(f.x,f.y,0xffffff,2.6,.25,1);fx_sparks(f.x,f.y,f.k.core,12,6);}
// its fighter landed on blade b: catch (vanishes into the hand, a glint) / stay / shatter
function hopArrive(f,b,mode){if(!b)return;mode=mode||b.arriveMode||'catch';if(mode==='stay')return;
  if(b.obj){b.obj.arrive(mode);hopFresh(f);return;}
  b.consume();b.gone=true;hopFresh(f);const S=f.fx3;
  if(mode==='shatter'&&S)S.run.addHopBlade({shards:true,P:b.at,dir:b.dir,shape:b.shape,size:b.size,rgb:b.rgb,cfg:{},seed:(tick*2654435761)>>>0});
  else fx_ring(f.x,f.y,0xffffff,1.2,.2,1+f.z*K);}

/* the chain */
function hopRand(ch,salt){let t=(ch.seed+Math.imul(salt,0x6D2B79F5))>>>0;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;}
function hopGap(cfg,k,n){const a=cfg.gap_start_ms,b=cfg.gap_end_ms,u=n<=1?0:Math.pow(Math.min(1,k/(n-1)),HOP_GAP_CURVE);return hopTicks(a+(b-a)*u);}
function hopField(f,cfg,r){const fl=hopBeacons(f).filter(b=>b.field&&hopAlive(b));if(!fl.length)return null;
  if(cfg.field_pick==='random')return fl[Math.floor(r*fl.length)%fl.length];
  const me=VA(f.x,f.y,f.z,.9),d=b=>b.at.distanceToSquared(me);return fl.reduce((m,b)=>m==null||(cfg.field_pick==='farthest'?d(b)>d(m):d(b)<d(m))?b:m,null);}
function hopThrow(f,cfg,ch,src,P,recall){const S=f.fx3;if(!S)return null;
  const b=S.run.addHopBlade({P:P.clone(),dir:src.dir,shape:src.shape,size:src.size,rgb:src.rgb,cfg,recall:!!recall,hand:()=>hopHand(f),seed:(ch.seed+7919*(ch.k+1))>>>0});
  hopFresh(f);return b;}
function hopStartThrow(f,cfg,ch){const fb=hopField(f,cfg,hopRand(ch,3*ch.k+1));if(!fb){ch.done=true;return;}
  let mode=cfg.source;if(mode==='mix')mode=['recall','ground','blink'][Math.floor(hopRand(ch,3*ch.k+2)*3)%3];
  ch.fb=fb;ch.mode=mode;ch.t=0;
  if(mode==='blink'){hopVanish(f);ch.phase='fetch';return;}
  fb.consume();fb.gone=true;ch.cur=hopThrow(f,cfg,ch,fb,fb.planted?fb.hilt:fb.at,mode==='recall');ch.phase='wait';}
function hopWaitDone(cfg,ch){const c=ch.cur;if(!c||c.used||c.endT!=null||ch.t>=HOP_WAIT_MAX)return true;if(c.phase==='recall')return false;
  if(cfg.blink_on==='stops')return c.stopped||c.planted;if(cfg.blink_on==='delay')return ch.t>=hopTicks(cfg.delay_ms);return c.passed;}
function hopLand(f,cfg,ch){const c=ch.cur&&ch.cur.isBeacon()?ch.cur:null;
  const b=cfg.land_pick==='newest'&&c?c.beacons()[0]:hopPick(f,cfg.land_pick);
  if(!b){const T=hopTarget(f),me=VA(f.x,f.y,f.z,.9),d=me.clone().sub(T).setY(0);if(d.lengthSq()<1e-6)d.set(1,0,0);d.setLength(1.2);hopAppear(f,T.clone().add(d).setY(0));return;}
  hopAppear(f,b.feet);hopArrive(f,b,c&&b.obj===c?cfg.arrive:b.arriveMode);}
/* One tick of action a's chain (fighter.js action timeline). 0 = no chain running (the action plays as normal),
   1 = running (the action loops), 2 = just finished (the runner ends the action, the finisher plays). */
function hopStep(f,a){const cfg=a.def.hopN||(a.def.hopN=hopCfg(a.def.hop));if(!f.fx3||!f.fx3.run.ctx)return 0;
  let ch=f.hopCh;
  if(!ch||ch.act!==a){let n=hopBeacons(f).filter(b=>b.field).length;if(cfg.max_throws>0)n=Math.min(n,Math.round(cfg.max_throws));
    ch=f.hopCh={act:a,n,k:0,phase:'throw',t:0,cur:null,fb:null,mode:null,gap:0,done:n<=0,seed:(Math.imul(tick,2654435761)+Math.imul(f.side+1,40503)+((Math.random()*1e9)|0))>>>0};
    if(ch.done)return 0;f.mv3=null;}   // the chain moves the body itself (no move3d path on top)
  if(ch.done)return 0;
  if(f.hopGone)f.gone=Math.max(f.gone,2);
  ch.t++;
  if(ch.phase==='pause'&&ch.t>=ch.gap){ch.phase='throw';ch.t=0;}
  if(ch.phase==='throw'){if(ch.k>=ch.n)ch.done=true;else hopStartThrow(f,cfg,ch);if(ch.done){if(f.hopGone)hopAppear(f,null);return 2;}}
  else if(ch.phase==='fetch'){   // blink source: gone, then onto the field blade
    if(ch.t>=hopTicks(cfg.gone_ms)){const fb=ch.fb;
      if(!fb||!hopAlive(fb)){hopAppear(f,null);ch.phase='throw';ch.t=0;return 1;}
      hopAppear(f,fb.feet);fb.consume();fb.gone=true;hopFresh(f);fx_ring(f.x,f.y,0xffffff,1.3,.2,1+f.z*K);
      ch.phase='windup';ch.t=0;ch.gap=Math.max(1,Math.round(hopGap(cfg,ch.k,ch.n)*HOP_WINDUP_K));}}
  else if(ch.phase==='windup'){if(ch.t>=ch.gap){ch.cur=hopThrow(f,cfg,ch,ch.fb,hopHand(f),false);ch.phase='wait';ch.t=0;}}
  else if(ch.phase==='wait'){if(hopWaitDone(cfg,ch)){hopVanish(f);ch.phase='gone';ch.t=0;}}
  else if(ch.phase==='gone'){
    if(ch.t>=hopTicks(cfg.gone_ms)){hopLand(f,cfg,ch);ch.k++;ch.cur=ch.fb=null;
      if(ch.k>=ch.n||hopCount(f,'field')===0){ch.done=true;return 2;}
      ch.gap=hopGap(cfg,ch.k,ch.n);ch.phase='pause';ch.t=0;}}
  return 1;}
// the chain's action ended: play the finisher (an action of this kit by its 2D name)
function hopFinish(f,a){const name=String((a.def.hopN||{}).finisher||'');endAct(f);if(!name||f.ko||!f.on)return;
  let def=null;for(const v of Object.values(f.k)){if(def)break;if(Array.isArray(v))def=v.find(x=>x&&typeof x==='object'&&x.n2d===name)||null;else if(v&&typeof v==='object'&&v.n2d===name)def=v;}
  if(!def&&f.k.defOf)def=f.k.defOf(name);   // an action V3 never triggers itself (switch_out ...): built from the file
  if(def)startAct(f,def,'special',name);}
// every tick (fighter.js): the chain's action was cut off / the fighter fell = bring it back if it is gone
function hopTick(f){const ch=f.hopCh;if(!ch)return;if(ch.act===f.act&&!f.ko&&f.on)return;
  if(f.hopGone)hopAppear(f,null);f.hopCh=null;}
