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
    onHit:(e,dmg,kb,inst,dir)=>fxHit(f,e,dmg,kb,inst,dir),
    onHitstop:n=>{hitstopMs=Math.max(hitstopMs,n*TICK);},onShake:px=>{shake=Math.max(shake,Math.min(1.2,px*.05));}});
  const bones={};const bone=n=>{if(!f.glb)return null;if(!(n in bones))bones[n]=f.glb.model.getObjectByName(n)||null;return bones[n];};
  f.fx3={run,bone};return f.fx3;}
// dir = fx3d.js kbDir: the effect's knockback angle (world unit vector, y up) or null; to sim axes [x, y, z up]
function fxHit(f,e,dmg,kb,inst,dir){if(!e||e.ko||!e.on)return;const fx=inst.fx||{};const kd=dir?[dir.x,dir.z,dir.y]:null;
  // a transformation burst with no damage (hyperfx.js, Daniel 2026-11-26 "knockback, no damage"): a pure push
  if(!(dmg>0)&&window.HYPERFX&&HYPERFX.isTransform((fx.params||{}).style)){fxShove(f,e,kb,kd);return;}
  const w=kb>=20?'B':kb>=13?'H':kb>=7?'M':'L';const shot=fx.motion&&fx.motion.kind!=='attached'&&fx.motion.kind!=='orbit';
  const w0=fxDefendTicks(e),dodging=e.iframe>0;
  HIT_TAG=String(fx.tag||fx.prim||'fx').toLowerCase();   // condition hit_by_fx (realkits.js)
  const rep=fxRepeat(inst,e);
  if(damage(f,e,dmg,w,shot,null,kb>0?kb*PX2D*.35:0,false,kd||rep?{dir:kd,rep}:true)!==false){htNote(f,inst);return;}   // hittime.js: learn the real hit moment
  // Defended (dodge i-frames, a parry window, a blink): the effect keeps its hit (fx3d.js tryHit) and may land once the
  // defence is over (Daniel 2026-11-26: FX phasing through the body). The dodge shows, so it never reads as a miss.
  if(e.ko||!e.on)return;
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
  let tg=enemyOf(f);if(!tg||!foes.includes(tg))tg=foes[0]||null;
  const a=f.act&&f.act.def&&f.act.def.fx2d?f.act:null;
  S.run.tick({centre:VA(f.x,f.y,f.z,.9+(f.h||0)),feet:VA(f.x,f.y,f.z,f.h||0),facing:new THREE.Vector3(Math.cos(f.face),0,Math.sin(f.face)),
    bone:S.bone,target:tg?{centre:VA(tg.x,tg.y,tg.z,.9+(tg.h||0))}:null,
    enemies:foes.map(t=>({centre:VA(t.x,t.y,t.z,.9+(t.h||0)),r:.45,ref:t,ground:gH(t.x,t.y)})),
    action:a?{key:a,name:a.def.n2d,frames:a.def.frames,frameMs:a.def.frameMs,freeze:!!a.freeze,seek:a.seek}:null,   // freeze / seek: a held action (hold.js)
    moving:!!(f.snap||f.lean>.2),gone:f.gone>0,frame:a?Math.floor(a.t*TICK/a.def.frameMs):0,groundY:gH(f.x,f.y)});
  if(a)a.seek=undefined;
  // the planet: moving FX hit scenery, low beams / flyers dig the ground, big impacts crater (planet.js planetFx)
  S.wt=-1;   // fxWorld cache is stale now
  if(PLANET&&typeof planetFx==='function')planetFx(fxWorld(f));
  fxHeldBlades(f,S);}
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
function mv3Start(f,def){f.mv3=null;const M=def&&def.move3d;if(!M||!window.FX3D)return;
  // free movement (move3d.frame 'self', Daniel 2026-12-01): measured from the fighter, forward locked toward the target
  // now (no target = its facing), so it runs without a target too
  const self=M.frame==='self';let e=enemyOf(f);if(!e||!e.on||e.ko){if(!self)return;e={x:f.x,y:f.y,z:f.z};}
  // start_mode blade (bladehop3d.js): onto one of its own hop blades (picked by blade_pick), at the blade's real 3D spot;
  // the movement frame is the sim's (x*K, z*K, y*K) = the FX frame (renderer.js VA) + (W/2, 0, H/2) * K
  let bb=null,bl;if(M.start_mode==='blade'&&typeof hopPick==='function'){bb=hopPick(f,M.blade_pick||'newest');if(bb)bl=new THREE.Vector3(bb.feet.x+W/2*K,bb.feet.y,bb.feet.z+H/2*K);}
  const plan=FX3D.movePlan(M,new THREE.Vector3(f.x*K,f.z*K,f.y*K),new THREE.Vector3(e.x*K,e.z*K,e.y*K),def.frames||1,def.frameMs||16,undefined,bl,f.face);
  f.mv3={plan,act:f.act,last:null,dir:plan.self&&plan.face==='forward'?plan.fwdYaw:null,bi:0};
  if(plan.blink){fx_ghost(f,f.x,f.y);mv3Place(f,plan.P0);fx_ring(f.x,f.y,f.k.fx,1.6,.2,1);if(bb)hopArrive(f,bb,bb.arriveMode);}}
function mv3Place(f,p){const nx=clamp(p.x/K,30,W-30),ny=clamp(p.z/K,30,H-30);
  if(f.mv3&&f.mv3.last){const dx=nx-f.x,dy=ny-f.y;if(Math.hypot(dx,dy)>.5)f.mv3.dir=Math.atan2(dy,dx);}
  f.x=nx;f.y=ny;f.z=Math.min(p.y/K,ZMAX);f.vx=f.vy=0;f.vz=0;if(f.mv3)f.mv3.last=p;}
// updFighter, each tick of the action it belongs to.
function mv3Step(f,a){const m=f.mv3;if(!m)return;if(m.act!==a){f.mv3=null;return;}
  const ms=(a.mt!=null?a.mt:a.t)*TICK,bl=m.plan.blinks;
  if(bl&&m.bi<bl.length&&ms>=bl[m.bi]){while(m.bi<bl.length&&ms>=bl[m.bi])m.bi++;fx_ghost(f,f.x,f.y);mv3Place(f,m.plan.at(ms,new THREE.Vector3()));fx_ring(f.x,f.y,f.k.fx,1.6,.2,1);
    if(m.plan.face==='forward')m.dir=m.plan.fwdYaw;return;}   // free movement blink step: ghost where it was, ring where it lands
  mv3Place(f,m.plan.at(ms,new THREE.Vector3()));if(m.plan.face==='forward')m.dir=m.plan.fwdYaw;}   // a.mt: a held continuous action holds at its loop's end (hold.js)
