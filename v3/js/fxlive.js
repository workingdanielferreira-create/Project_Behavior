'use strict';
/* Live FX + 3D action movement in the fight (replaces fx2d.js, Daniel 2026-11-24 "FX Studio 3D").
   FX: each real-kit fighter runs one FX3D.Runner (fx3d.js): FX Studio's own 2D FX runtime, every effect laid on a
   card placed in 3D the way its `fx3d` block says (FX Studio 3D), anchors read from the .glb body's bones. Hits:
   every enemy the effect touches (training: every dummy), with FX Studio's damage / knockback / re-hit rules.
   Movement: an action with `action_settings[a].move3d` moves the body itself (start spot round the target, then a
   path to the end spot); root motion, lunges, drift and gravity stand aside while it runs. Solo + Battle. */
function fxRunner(f){if(f.fx3)return f.fx3;if(!f.k.fx2d||!window.FX3D||!window.FXK)return null;
  const src=f.k.src||{};const own=f.glb&&f.glb.body;
  const run=new FX3D.Runner({fx:src.fxkit||{},palette:src.palette||{},anchors3d:(own&&own.anchors3d)||null,scene,
    onHit:(e,dmg,kb,inst,dir)=>fxHit(f,e,dmg,kb,inst,dir),onPathAct:name=>pathAct(f,name),
    onHitstop:n=>{hitstopMs=Math.max(hitstopMs,n*TICK);},onShake:px=>{shake=Math.max(shake,Math.min(1.2,px*.05));}});
  const bones={};const bone=n=>{if(!f.glb)return null;if(!(n in bones))bones[n]=f.glb.model.getObjectByName(n)||null;return bones[n];};
  f.fx3={run,bone};return f.fx3;}
// A drawn path's checkpoint starts another action (drawpath.js cks[].act): next sim tick, never while down, dazed or
// already playing it; the running action is cut.
function pathAct(f,name){later(1,()=>{if(!f.on||f.ko||f.stun>0||(f.act&&f.act.def&&f.act.def.n2d===name))return;
  const k=f.k,all=[].concat(k.normals||[],Object.keys(k).map(s=>k[s]));const def=all.find(d=>d&&d.n2d===name)||(k.defOf&&k.defOf(name));if(!def)return;   // defOf = any action of the file
  if(f.act)endAct(f);startAct(f,def,'react',name);});}
// dir = fx3d.js kbDir: the effect's knockback angle (world unit vector, y up) or null; to sim axes [x, y, z up]
function fxHit(f,e,dmg,kb,inst,dir){if(!e||e.ko||!e.on)return;const fx=inst.fx||{};if(f.k.starDraw&&f.k.starDraw[fx.action])inst._starHit=bodyC(e);   // starline3d.js: the line runs through where the beam last struck
  const kd=dir?[dir.x,dir.z,dir.y]:null;
  // a transformation burst with no damage (hyperfx.js, Daniel 2026-11-26 "knockback, no damage"): a pure push
  if(!(dmg>0)&&window.HYPERFX&&HYPERFX.isTransform((fx.params||{}).style)){fxShove(f,e,kb,kd);return;}
  const w=kb>=20?'B':kb>=13?'H':kb>=7?'M':'L';const shot=fx.motion&&fx.motion.kind!=='attached'&&fx.motion.kind!=='orbit';
  const w0=fxDefendTicks(e),dodging=e.iframe>0;
  HIT_TAG=String(fx.tag||fx.prim||'fx').toLowerCase();   // condition hit_by_fx (realkits.js)
  const rep=fxRepeat(inst,e);PP_INST=inst;   // parryphase.js: beam / projectile / melee
  if(damage(f,e,dmg,w,shot,null,kb>0?kb*PX2D*.35:0,false,kd||rep?{dir:kd,rep}:true)!==false){htNote(f,inst);carryCatch(f,e,inst);return;}   // hittime.js: learn the real hit moment   // carry: a drag wave picks it up
  // Defended (dodge i-frames, a parry window, a blink): the effect keeps its hit (fx3d.js tryHit) and may land once the
  // defence is over (Daniel 2026-11-26: FX phasing through the body). The dodge shows, so it never reads as a miss.
  if(e.ko||!e.on)return;
  if(ppNegated(e,inst))return Math.min(1e6,e.pp.done.get(inst)-tick+1);   // parryphase.js: a timed-parried beam / slash stays off this target
  if(dodging&&e.gone<=0){fx_ghost(e,e.x,e.y);fx_ring(e.x,e.y,0xffffff,1.3,.16,1);}
  return Math.max(1,w0,fxDefendTicks(e));}
// A held beam / rapid re-hit (Daniel 2026-11-28, puck's beam pulsed the camera every tick): the SAME effect instance hitting
// the same target again within FX_REPEAT_MS is a repeat -> combat.js damage() keeps the damage / knockback but gives it
// only a steady rumble (no new freeze, punch-in, crash zoom, screen flash or tracking shot). First hit = full feel.
const FX_REPEAT_MS=500,fxRep=new WeakMap();
function fxRepeat(inst,e){let m=fxRep.get(inst);if(!m){m=new Map();fxRep.set(inst,m);}const last=m.get(e);m.set(e,tick);return last!==undefined&&tick-last<=ms2t(FX_REPEAT_MS);}
// How many more ticks a target's defences last: dodge i-frames, an old-style parry, the parry window (parry.js), a blink.
function fxDefendTicks(t){const pw=t.pw;return Math.max(Math.ceil(t.iframe||0),Math.ceil(t.parry||0),t.gone>0?Math.ceil(t.gone):0,pw&&pw.until>=tick?pw.until-tick+1:0);}
// Pushed away from the fighter (kb = FX Studio knockback px): no damage, no hit flash, a short stagger so it reads.
// kd = the effect's knockback angle (sim [x, y, z up]) or null = straight away from the fighter.
function fxShove(f,e,kb,kd){if(!(kb>0)||e.gone>0)return;const dx=e.x-f.x,dy=e.y-f.y,d=Math.hypot(dx,dy)||1,v=kb*PX2D*6;
  const kvx=e.vx,kvy=e.vy;if(kd){e.vx+=kd[0]*v;e.vy+=kd[1]*v;kbLift(e,kd[2]*v*KB_VK,false);}else{e.vx+=dx/d*v;e.vy+=dy/d*v;}if(!e.dummy||e.dummy.beh!=='stand')stun(e,280,'stag');
  fx_dust(e.x,e.y,4);if(typeof camKnock==='function')camKnock(e,e.vx-kvx,e.vy-kvy);}
// Sim tick (main.js / training.js), each fielded fighter: advance its FX one 16 ms tick.
function fxTick(f){const S=fxRunner(f);if(!S)return;
  if(!f.on||f.ko){S.run.reset();fxHeldBlades(f,null);return;}
  const foes=foesOf(f.side).filter(t=>t&&t.on&&!t.ko&&t.gone<=0&&!t.phantom);
  let tg=enemyOf(f);if(!tg||!foes.includes(tg))tg=foes[0]||null;if(youFree(f))tg=null;   // combo.js: no lock = no target, homing FX fly straight on
  const a=f.act&&f.act.def&&f.act.def.fx2d?f.act:null;
  S.run.tick({you:youCtl(f),endHit:(key,go)=>haEnd(f,key,go),centre:VA(f.x,f.y,f.z,.9+(f.h||0)),feet:VA(f.x,f.y,f.z,f.h||0),facing:(fc=>new THREE.Vector3(Math.cos(fc),0,Math.sin(fc)))(f.face-(f.mv3&&f.mv3.R?f.mv3.R.yaw:0)),   // a rotate step's yaw turns the FX with the body
    bone:S.bone,target:tg?{centre:VA(tg.x,tg.y,tg.z,.9+(tg.h||0))}:null,
    enemies:foes.map(t=>({centre:VA(t.x,t.y,t.z,(t.cH||.9)+(t.h||0)),r:t.hitR||.45,h:t.cH||.9,ref:t,body:t.g,ground:gH(t.x,t.y)})),   // cH / hitR: a creature's body (wildfight.js)
    action:a?{key:a,name:a.def.n2d,frames:a.def.frames,frameMs:a.def.frameMs,freeze:!!a.freeze,seek:a.seek}:null,   // freeze / seek: a held action (hold.js)
    moving:!!(f.snap||f.lean>.2),gone:f.gone>0,frame:a?Math.floor(a.t*TICK/a.def.frameMs):0,groundY:gH(f.x,f.y)});
  if(a)a.seek=undefined;
  // the planet: moving FX hit scenery, low beams / flyers dig the ground, big impacts crater (planet.js planetFx)
  S.wt=-1;   // fxWorld cache is stale now
  if(PLANET&&typeof planetFx==='function')planetFx(fxWorld(f));
  carryStep(f);
  fxHeldBlades(f,S);}
/* Carry (Daniel 2026-12-05, Blademaster's greatsword: "a crescent blade wave that drags the enemy, knocking them back as
   far as the wave goes"). Per effect `carry` = {on, max_m, front_m, drop_ms, slam_dmg}: an enemy the travelling effect
   hits is pinned just in front of its head (front_m ahead along its travel) and dragged along, stunned, kicking up
   dust; it is dropped (knocked down for drop_ms, sliding on a little) where the effect ends or after max_m of drag.
   A wall (the arena edge) or a pillar / tree / wall of the planet in the way = slammed into it: slam_dmg damage, a
   splat, the scenery hit (breakables break), and dropped there. Solo + Battle. */
const CARRY_DEF={on:true,max_m:8,front_m:.55,drop_ms:700,slam_dmg:20};
function carryCfg(c){const o={};for(const k in CARRY_DEF){const d=CARRY_DEF[k],v=c[k]===undefined?d:c[k];o[k]=typeof d==='number'?(isFinite(+v)?+v:d):v!==false;}return o;}
function carryCatch(f,e,inst){const C=inst.fx&&inst.fx.carry;if(!C||C.on===false||e.ko||!e.on||e.gone>0)return;
  if(e.carry&&e.carry.inst===inst)return;e.carry={by:f,inst,cfg:carryCfg(C),dist:0,h0:null,dir:null};
  const S=f.fx3;if(S)for(const l of S.run.lanes)if(l.player.insts.indexOf(inst)>=0)l.noAim=true;}   // its lane stops re-aiming at the (now carried) target: no feedback loop
function carryDrop(e,slam){const c=e.carry;if(!c)return;e.carry=null;if(e.ko||!e.on)return;const d=c.dir||[0,0];
  stun(e,c.cfg.drop_ms,'down');e.vx=d[0]*(slam?-120:260);e.vy=d[1]*(slam?-120:260);e.vz=Math.min(e.vz||0,-200);
  fx_dust(e.x,e.y,slam?8:5);shake=Math.max(shake,slam?.55:.3);if(typeof camKnock==='function')camKnock(e,e.vx,e.vy);}
function carryStep(f){for(const e of foesOf(f.side)){const c=e&&e.carry;if(!c||c.by!==f)continue;
    if(e.ko||!e.on||f.ko||!f.on){e.carry=null;continue;}
    const it=fxWorld(f).find(x=>x.inst===c.inst);
    if(!it||c.inst.dead||!it.H){carryDrop(e,false);continue;}
    const hx=it.H.x/K+W/2,hy=it.H.z/K+H/2;   // the effect's head, sim px
    if(c.h0){const dx=hx-c.h0[0],dy=hy-c.h0[1],m=Math.hypot(dx,dy);if(m>.5){c.dir=[dx/m,dy/m];c.dist=m;}}   // drag distance = how far the head got from where it caught
    else{c.h0=[hx,hy];const dx=e.x-f.x,dy=e.y-f.y,m=Math.hypot(dx,dy)||1;c.dir=[dx/m,dy/m];}
    const fr=c.cfg.front_m/K,nx=hx+c.dir[0]*fr,ny=hy+c.dir[1]*fr,cx=clamp(nx,30,W-30),cy=clamp(ny,30,H-30);
    e.x=cx;e.y=cy;e.vx=e.vy=0;e.z=Math.max(0,e.z*.8);e.stun=Math.max(e.stun,ms2t(140));e.stunKind='stag';if(e.act)endAct(e);
    if(tick%3===0)fx_dust(e.x,e.y,2);
    let slam=cx!==nx||cy!==ny?'WALL SPLAT':'';
    if(!slam&&PLANET&&typeof nearSolids==='function'&&world)for(const s of nearSolids()){if(e.z>s.h)continue;
      if(Math.hypot(e.x-s.x,e.y-s.y)<s.r+BODY_R){slam=s.it.group==='scenery'?'TREE SPLAT':s.it.group==='buildings'?'WALL SPLAT':'PILLAR SPLAT';
        if(s.it.breakable)try{world.hitItem(s.it,c.cfg.slam_dmg,1200,world.tangentAt(s.it.u,c.dir[0],c.dir[1]),typeof planetAt==='function'?planetAt(e.x,e.y,0):null);}catch(err){console.error('carry slam',err);}
        e.x=s.x-c.dir[0]*(s.r+BODY_R);e.y=s.y-c.dir[1]*(s.r+BODY_R);break;}}
    if(slam){if(c.cfg.slam_dmg>0)damage(f,e,c.cfg.slam_dmg,'H',false,null,0,true);hitstopMs=Math.max(hitstopMs,70);
      if(e.on&&!e.ko)callout(slam,'','#ffaa1a',.5,true);carryDrop(e,true);continue;}
    if(c.dist>=c.cfg.max_m/K)carryDrop(e,false);}}
// Live FX of fighter f in world metres (FX3D Runner.worldFx), once per tick: planet scenery hits + trigger conditions
// (realkits.js fx_near / projectile_count / hop blades / ally_threatened).
function fxWorld(f){const S=f&&f.fx3;if(!S||!f.on||f.ko)return [];if(S.wt!==tick){S.wt=tick;try{S.wl=S.run.worldFx();}catch(err){S.wl=[];}}return S.wl||[];}
// one of each blade: the 3D weapon hides while its own weapon FX is out (weapons3d.js pbwFxHeld)
function fxHeldBlades(f,S){if(f.glb&&typeof pbwFxHeld==='function')pbwFxHeld(f.glb.model,S&&f.on&&!f.ko?S.run.lanes:null,f);}
// Render frame (main.js): paint and place every fighter's live FX cards.
function fxDraw(){const H=renderer.domElement.height;
  for(const s of sides)for(const f of s.team){const S=f.fx3;if(!S)continue;
    if(!f.on||f.ko){S.run.reset();continue;}S.run.draw(cam,H,{hidden:f.gone>0});}}
function fxClear(f){if(f.fx3){f.fx3.run.clear();f.fx3=null;}f.mv3=null;}

/* ---- per-action 3D movement (move3d) ---- */
// startAct (combat.js): plan the move from where the fighter and its target stand now (metres, y up).
function mv3Start(f,def){f.mv3=null;if(def&&def.track3d&&typeof ut3Start==='function'&&ut3Start(f,def))return;   // ult3d.js: a tracked ultimate
  const M=def&&def.move3d;if(!M||!window.FX3D)return;
  // free movement (move3d.frame 'self', Daniel 2026-12-01): measured from the fighter, forward locked toward the target
  // now (no target = its facing), so it runs without a target too
  // No lock (combo.js youFree, Daniel 2026-12-27): a move measured from the target is not played (the clip plays where you
  // stand); a free movement plays from you along your facing, its strike steps (homing) become waits, no boundary / tracking
  let M2=M;const free=youFree(f);if(free&&M.frame!=='self'&&M.path!=='drawn')return;
  if(free)M2=Object.assign({},M,{bound:false,track_pct:0,steps:(Array.isArray(M.steps)?M.steps:[]).map(s=>s&&s.kind==='strike'?Object.assign({},s,{kind:'wait'}):s)});
  const self=M.frame==='self';let e=free?null:enemyOf(f);if(!e||!e.on||e.ko){if(!self&&M.path!=='drawn')return;e={x:f.x,y:f.y,z:f.z};}   // a drawn path plays without a target (it lies along your facing)
  // start_mode blade (bladehop3d.js): onto one of its own hop blades (picked by blade_pick), at the blade's real 3D spot;
  // the movement frame is the sim's (x*K, z*K, y*K) = the FX frame (renderer.js VA) + (W/2, 0, H/2) * K
  let bb=null,bl;if(M.start_mode==='blade'&&typeof hopPick==='function'){bb=hopPick(f,M.blade_pick||'newest');if(bb)bl=new THREE.Vector3(bb.feet.x+W/2*K,bb.feet.y,bb.feet.z+H/2*K);}
  const plan=FX3D.movePlan(M2,new THREE.Vector3(f.x*K,f.z*K,f.y*K),new THREE.Vector3(e.x*K,e.z*K,e.y*K),def.frames||1,def.frameMs||16,undefined,bl,f.face);
  f.mv3={plan,act:f.act,last:null,dir:plan.self&&plan.face==='forward'?plan.fwdYaw:null,bi:0};
  if(plan.blink){fx_ghost(f,f.x,f.y);mv3Place(f,plan.P0);fx_ring(f.x,f.y,f.k.fx,1.6,.2,1);if(bb)hopArrive(f,bb,bb.arriveMode);}}
function mv3Place(f,p){const ha=f.act&&f.act.ha,nx=clamp(p.x/K+(ha?ha.x:0),30,W-30),ny=clamp(p.z/K+(ha?ha.y:0),30,H-30);   // ha = hitassist.js's step in
  if(f.mv3&&f.mv3.last){const dx=nx-f.x,dy=ny-f.y;if(Math.hypot(dx,dy)>.5)f.mv3.dir=Math.atan2(dy,dx);}
  f.x=nx;f.y=ny;f.z=Math.min(p.y/K,ZMAX);f.vx=f.vy=0;f.vz=0;if(f.mv3)f.mv3.last=p;}
// Boundary (move3d.bound, Daniel 2026-12-05) and tracking (move3d.track_pct / strike steps, 2026-12-11): measured from
// where the target stands now (metres, same frame as the plan); no live target (gone / KO / free movement without one)
// = where it stood at the start
function mv3Tgt(f,m){if(!m.plan.bound&&!m.plan.track)return undefined;const e=aimOf(f);return e&&e.on&&!e.ko?new THREE.Vector3(e.x*K,e.z*K,e.y*K):undefined;}
// updFighter, each tick of the action it belongs to.
function mv3Step(f,a){const m=f.mv3;if(!m)return;if(m.act!==a){f.mv3=null;return;}mv3Rot(f,a);
  const ms=(a.mt!=null?a.mt:a.t)*TICK,bl=m.plan.blinks;if(m.plan.ut3)ut3Step(f,a,ms);   // ult3d.js: the held target, the slash burst
  if(bl&&m.bi<bl.length&&ms>=bl[m.bi]){while(m.bi<bl.length&&ms>=bl[m.bi])m.bi++;fx_ghost(f,f.x,f.y);mv3Place(f,m.plan.at(ms,new THREE.Vector3(),mv3Tgt(f,m)));fx_ring(f.x,f.y,f.k.fx,1.6,.2,1);
    if(m.plan.face==='forward')m.dir=m.plan.fwdYaw;return;}   // free movement blink step: ghost where it was, ring where it lands
  mv3Place(f,m.plan.at(ms,new THREE.Vector3(),mv3Tgt(f,m)));if(m.plan.face==='forward')m.dir=m.plan.fwdYaw;}
// rotate steps (FX Studio 3D, Daniel 2026-12-05): the body's yaw / pitch / roll at this tick (anim.js paints it, fxTick turns the FX)
function mv3Rot(f,a){const m=f.mv3;if(!m||!m.plan.rot)return;m.R=m.plan.rot((a.mt!=null?a.mt:a.t)*TICK,m.R||{});}   // a.mt: a held continuous action holds at its loop's end (hold.js)
