'use strict';
/* Impact FX in the fight (Daniel 2026-12-06): the shared runtime js/impact3d.js drawn in the game's scene.
   - World events -> the FX ticked for them in World Studio 3D "Impact FX" (WORLD_CFG.impactfx, re-read live):
     impactEvent('splat' | 'landing' | 'heavy' | 'ko' | 'fx_impact' | 'break' | 'slide', x, y (sim px), dx, dy (the hit's
     way, sim), scale). Called from fighter.js (ground splat), gravity.js (hard landing), combat.js (heavy hit, K.O.),
     planet.js (FX impacts, scenery breaks, knockback slides; planet only).
   - Per action (FX Studio 3D "Ground impact FX", action_settings[a].impact3d -> def.imp3d): imp3Start from combat.js
     startAct schedules each entry at its ms; it plays only if that action is still the one running.
   On the planet the FX sit on the flat sim plane and the vertex bend wraps them round the globe like everything else;
   ground height comes from the terrain (world.hFlat). Craters / scorch marks go to the planet's ground damage. */
let impSysG=null;
function impSys(){if(impSysG)return impSysG;if(typeof Impact3D==='undefined'||typeof scene==='undefined')return null;
  impSysG=new Impact3D.System(scene,{
    groundH:(x,z)=>PLANET&&world&&world.terrOn?world.hFlat(x,z):0,
    pal:()=>PLANET&&world?{dust:new THREE.Color(world.pal.dirt).lerp(new THREE.Color(world.pal.fog),.45).getHex(),dark:world.pal.dirt,rock:world.pal.rock[0]}:{dust:0x9a9fc4,dark:0x4a4f78,rock:0x5c6290},
    onCrater:(x,y,z,r)=>{if(PLANET&&world)world.crater(world.surfaceU(x,z),r);},
    onScorch:(x,y,z,r)=>{if(PLANET&&world)world.scorch(world.surfaceU(x,z),r);},
    onShake:k=>{shake=Math.max(shake,Math.min(1.4,k));},
    onFlash:k=>{flash(Math.min(.6,k));}});
  return impSysG;}
// the camera's spot on the flat sim plane (planet.js unbendP), so pieces that would swallow it are skipped (clear view)
function impStep(dt){if(!impSysG)return;impSysG.cam=typeof cam!=='undefined'&&cam?(PLANET&&typeof unbendP==='function'?unbendP(cam.position):cam.position):null;impSysG.camR=.6;impSysG.step(dt);}
function impClear(){if(impSysG)impSysG.clear();}
const impLast={};
function impWind(sys){const M=WORLD_CFG.impactfx;if(M)sys.setWind(M.wind_deg,M.wind_mps,M.gust_pct);}
// a world event at sim (x, y): every FX ticked for it, sized by the master Size x the event's size x scale
function impactEvent(ev,x,y,dx,dy,scale,col){const M=WORLD_CFG.impactfx;if(!M||!M.enabled)return;const L=M['ev_'+ev];if(!L||!L.length)return;
  const now=performance.now();if(impLast[ev]&&now-impLast[ev]<M.cooldown_ms)return;impLast[ev]=now;
  const sys=impSys();if(!sys)return;impWind(sys);
  const k=M.size_pct/100*(M['ev_'+ev+'_pct']||100)/100*(scale||1),d=Math.hypot(dx||0,dy||0);
  for(const kind of L)sys.spawn(kind,WORLD_CFG['ifx_'+kind],{x:(x-W/2)*K,z:(y-H/2)*K},d>1e-3?{x:dx/d,z:dy/d}:null,{scale:k,amount:M.amount_pct/100,max:M.max_live,col:col!=null?col:0xffffff});}
// FX Studio 3D per-action impacts (def.imp3d = Impact3D.actList(action_settings[a].impact3d))
function imp3Start(f,def,a){const L=def&&def.imp3d;if(!L||!f||f.phantom)return;
  for(const en of L)later(en.at_ms,()=>{if(f.act!==a||!f.on||f.ko||(en.on_hit&&!f.landedThisAct))return;const sys=impSys();if(!sys)return;
    const t=enemyOf(f);let ax=Math.cos(f.face),ay=Math.sin(f.face);
    if(t&&!t.ko){const d=Math.hypot(t.x-f.x,t.y-f.y);if(d>1){ax=(t.x-f.x)/d;ay=(t.y-f.y)/d;}}
    let x=f.x,y=f.y;if(en.at==='target'&&t){x=t.x;y=t.y;}else if(en.at==='mid'&&t){x=(f.x+t.x)/2;y=(f.y+t.y)/2;}
    else if(en.at==='front'){x=f.x+ax*44;y=f.y+ay*44;}   // half a body in front
    x+=(ax*en.ahead_m-ay*en.side_m)/K;y+=(ay*en.ahead_m+ax*en.side_m)/K;
    const M=WORLD_CFG.impactfx;impWind(sys);
    sys.spawn(en.kind,en.set,{x:(x-W/2)*K,z:(y-H/2)*K},{x:ax,z:ay},{max:M?M.max_live:24,col:f.k.fx});});}
