'use strict';
/* Planet (game side of world3d.js, Daniel 2026-11-24): the little planet the fight runs on, its destructibles and the
   gravity numbers. Settings = characters/world3d.json (World Studio 3D), packed into data/world.gen.js.
   - WORLD_CFG / PLANET (core.js): with the planet on, the sim plane has no walls (W / H are huge) and the world
     bends onto the globe in the vertex shader; world3d.js rolls the planet under the fight (anchor = fight centre).
   - planetReset() builds a new world each fight (seed 0 = new look each time), planetFrame() turns the globe and
     runs its animations, planetTick() is the sim side: fighters bump / splat / smash through pillars, scenery and
     buildings, shots are blocked, knockback slides carve trenches. planetHit / planetBlast / planetCrater are called
     from combat.js, fx.js, fighter.js and gravity.js.
   - GRAV: the gravity numbers (100 % = the old constants), used on the flat arena too. */
World3D.installBend();
const GRAV=World3D.gravityOf(WORLD_CFG);
// the home planet's settings as it was built: World Studio ranges picked for that planet (world3d.js rollCfg); before a
// planet exists (or with no ranges) = WORLD_CFG itself
const WC=()=>PLANET&&world&&world.cfg||WORLD_CFG;
let world=null;
if(PLANET)arenaG.visible=false;
const BODY_R=16;   // fighter body radius on the ground (px)
const pX=x=>(x-W/2)*K, pZ=y=>(y-H/2)*K;          // sim px -> scene units
const bendP=v=>PLANET?World3D.bendV(v):v;          // a flat scene point -> where it is drawn
/* Mountains & valleys (World Studio 3D "Mountains & valleys", Daniel 2026-12-02). The sim's heights stay over the LOCAL
   ground (f.z = 0 is standing, whatever the terrain); renderer.js V / VA add the ground height when drawing. Walking from
   one spot to the next (planetTerrain) moves the height the other way: walk off a ledge = you are that high over the
   ground below and fall; a gentle slope is walked; a cliff (steeper than max_slope_deg and higher than step_up_m) blocks
   (slide along it, the AI jumps up it, a hard throw = CLIFF SPLAT). Shots keep their true height (a level shot flies out
   over a valley, a mountain side stops it). */
/* Painted tunnels (js/cave3d.js, Mr D 2026-12-26): a roofed spot has two grounds, the rock on top and the floor under it.
   f.cvU = this fighter is under the roof. Everything else asked at a spot (FX, shots, dust, the camera) belongs to the
   fight nearest to it, so it reads the ground of the nearest fighter. caveAny = somebody is in a tunnel (else no cost). */
let caveAny=false,caveL=[];
function caveUnderAt(x,y){let b=null,bd=Infinity;for(const f of caveL){const d=(f.x-x)**2+(f.y-y)**2;if(d<bd){bd=d;b=f;}}return !!(b&&b.cvU);}
// solid rock stops a fighter in a tunnel, whatever moves it (a jump, a dash, a hard throw): no head room there, or no way up
function caveWall(f,I){const P=f.tgP;if(!P||Math.hypot(f.x-P.x,f.y-P.y)>TERR_TELE)return false;
  return I&&I.roofed?I.vault-I.floor<1.7&&I.floor>P.h*K+.02:(I?I.floor:world.hFlat(pX(f.x),pZ(f.y)))>(P.h+Math.max(0,f.z))*K+1.2;}
function caveLayers(){if(!world.cvN){if(caveAny||caveL.length){caveL.forEach(f=>{f.cvU=f.cvR=false;});caveAny=false;caveL=[];}return;}
  caveL=allFighters();
  for(const f of caveL){let I=world.caveFlat(pX(f.x),pZ(f.y));
    if(f.cvU&&caveWall(f,I)){const P=f.tgP;terrBlock(f,P,f.x-P.x,f.y-P.y,1e9);I=world.caveFlat(pX(f.x),pZ(f.y));if(caveWall(f,I)){f.x=P.x;f.y=P.y;f.tgP={x:f.x,y:f.y,h:P.h};I=world.caveFlat(pX(f.x),pZ(f.y));}}
    const roof=!!(I&&I.roofed);
    if(!roof){f.cvU=false;f.cvC=null;}
    else{const P=f.tgP,far=!P||Math.hypot(f.x-P.x,f.y-P.y)>TERR_TELE;
      if(far){const e=caveL.find(o=>o.side!==f.side&&o!==f&&Math.hypot(o.x-f.x,o.y-f.y)*K<5);f.cvU=e?!!(e.cvU||!e.cvR&&e.tgP&&e.tgP.h*K<I.top-1.2):!!f.cvU;}   // a blink lands on the layer of whoever it went to
      else if(!f.cvR)f.cvU=(P.h+Math.max(0,f.z))*K<I.top-1.2;   // walked in under the roof, or onto it
      f.cvC=f.cvU?Math.max(.15,I.vault-I.floor-2.1)/K:null;}   // head room: the highest the feet get (px)
    f.cvR=roof;}
  caveAny=caveL.some(f=>f.cvU);}
// rock between two fighters: one is under a roof, the other on top of it or outside in another stretch
function caveBlocked(a,b){return !!(caveAny&&a&&b&&!!a.cvU!==!!b.cvU&&(a.cvR&&b.cvR||Math.hypot(a.x-b.x,a.y-b.y)*K>9));}
// the AI finds the way in or out: the next spot of the tunnel to walk to (sim px), or null = straight on
function caveRoute(f,e){if(!world||(f.sx&&f.sx.space))return null;
  if(world.dkN&&(f.dkW||!!f.cvU!==!!e.cvU)){const at=o=>world.surfaceU(pX(o.x),pZ(o.y)),d=Cover3D.way(world,f,at(f),!!f.cvU,at(e),!!e.cvU,tick*DT);if(d){const p=world.flatOf(d);return [p.x/K+W/2,p.z/K+H/2];}}   // one on a cover, the other under it (js/cover3d.js)
  if(!caveAny||(!f.cvU&&!e.cvU))return null;
  if(!f.cvWay||tick>=f.cvWayT){f.cvWayT=tick+ms2t(180);const at=o=>world.surfaceU(pX(o.x),pZ(o.y)),u=Cave3D.route(world,at(f),!!f.cvU,at(e),!!e.cvU);f.cvWay=[u];}
  const u=f.cvWay[0];if(!u)return null;const p=world.flatOf(u);return [p.x/K+W/2,p.z/K+H/2];}
const terrM=(x,z)=>PLANET&&world&&world.terrOn?(caveAny&&caveUnderAt(x/K+W/2,z/K+H/2)?world.hFloorFlat(x,z):world.hFlat(x,z)):0;   // scene units -> ground height (m)
const terrPx=(x,y)=>terrM(pX(x),pZ(y))/K;   // sim px -> ground height (px)
terrHook=(x,y)=>terrM(pX(x),pZ(y));
// dug depth (m) of a crater / trench at a flat scene spot (x, z) (world3d.js holeAt; groundsense.js)
const planetHole=(x,z)=>PLANET&&world?world.holeAt(x,z):0;
// the inverse: a drawn (bent) point -> the flat scene point that bends onto it (camera framing in drawn space)
function unbendP(q){const B=World3D.BEND;if(!PLANET||!(B.w>0))return q.clone();const R=B.w,cx=q.x-B.x,cy=q.y+R,cz=q.z-B.z,r=Math.hypot(cx,cy,cz)||1e-6;
  const th=Math.acos(Math.max(-1,Math.min(1,cy/r))),h=Math.hypot(cx,cz);
  return h<1e-6?new THREE.Vector3(B.x,r-R,B.z):new THREE.Vector3(B.x+cx/h*th*R,r-R,B.z+cz/h*th*R);}
function planetReset(seed,ax,az){if(!PLANET)return;if(typeof sightClear==='function')sightClear();if(typeof sysTeardown==='function')sysTeardown();if(world)world.dispose();
  {const wc=typeof wildCfg==='function'?wildCfg(0):null;world=new World3D.World(scene,wc||WORLD_CFG,Object.assign(seed?{seed}:{},wc?{coverTris:WILD.coverTris}:{}));}   /* wild.js: the Wild world's own planets */ world.setAnchor(ax||0,az||0,true);
  world.onBreak=(it,dir)=>{if(typeof camBreak==='function')camBreak(it);   // a camera hook (the destruction shot is archived: archive/camera_modes_2026-12-06)
    const a=world.flatOf(it.u);let dx=0,dy=0;if(dir){const b=world.flatOf(it.u.clone().addScaledVector(dir,.02).normalize());dx=b.x-a.x;dy=b.z-a.z;}
    impactEvent('break',a.x/K+W/2,a.z/K+H/2,dx,dy,it.kind==='pillar'?1.2:it.group==='buildings'?1.6:.8);};   // impactlive.js
  caveAny=false;caveL=[];world.underAt=u=>{if(!caveAny)return false;const p=world.flatOf(u);return caveUnderAt(p.x/K+W/2,p.z/K+H/2);};   // js/cave3d.js
  world.onHazard=planetHazard;world.onCave=planetCave;   // falling rubble, cave-ins (js/destruct3d.js)
  scene.background=new THREE.Color(world.pal.sky[1]);const fr=world.fogRange();
  scene.fog=new THREE.Fog(world.pal.fog,fr?fr[0]:1e5,fr?fr[1]:2e5);
  planetFog=[scene.fog.near,scene.fog.far];cam.far=Math.max(400,world.R*3.2+320);cam.updateProjectionMatrix();planetSolids=null;
  if(typeof sides!=='undefined')sides.forEach(sd=>sd.team.forEach(f=>{if(f){f.tgP=null;f.cvU=f.cvR=false;f.wIn=false;f.wDepth=0;}}));   // new ground: walk from here
  if(typeof worldGravity==='function')worldGravity(0);
  if(typeof sysBuild==='function')sysBuild();   // space3d.js: the planet system (the other planets, wells, planet HP)
  if(typeof wildPopulate==='function')wildPopulate();}   // wild.js: the creatures
let planetFog=null;
/* Falling rubble (js/destruct3d.js, Daniel 2026-12-25; World Studio 3D "Structures: destruction" rock_hits): a falling floor,
   a collapse or a cave-in lands on the fighters under it. push (default) = hurt + pushed clear, hurt = hurt only, trap = hurt
   + pinned trap_ms, off = harmless. A cave-in moves the fighters inside out of its mouth (trap: pinned on the mountain over
   where they were, since the tunnel is filled). */
function planetHazard(h){const S=WC().structures;if(!S||!world)return;const mode=S.rock_hits||'push';
  const p=world.flatOf(h.u),hx=p.x/K+W/2,hy=p.z/K+H/2,rPx=(h.r||2)/K,cave=h.cave;let hit=0;
  const mo=cave?world.flatOf(cave.mouth):null,cc=cave?world.flatOf(cave.c):null;
  for(const f of allFighters()){
    if(cave){if(!world.inCave||!world.inCave(cave,world.surfaceU(pX(f.x),pZ(f.y))))continue;}   // on the cave's floor, not on the rock round it
    else if(Math.hypot(f.x-hx,f.y-hy)>rPx+BODY_R)continue;
    hit++;fx_dust(f.x,f.y,8);fx_sparks(f.x,f.y,0xc8b8a0,10,6,1.5);
    let ax=f.x-hx,ay=f.y-hy;
    if(cave){const dx=mo.x-cc.x,dz=mo.z-cc.z,d=Math.hypot(dx,dz)||1;ax=dx;ay=dz;
      if(mode!=='trap'){f.x=(mo.x+dx/d*4.5)/K+W/2;f.y=(mo.z+dz/d*4.5)/K+H/2;f.z=0;f.vz=0;}f.tgP=null;}
    if(mode==='off')continue;
    f.hp=Math.max(0,f.hp-(S.rock_damage||0)*(h.k||1));
    const al=Math.hypot(ax,ay)||1;
    if(mode==='push'){f.vx=ax/al*(S.push_px_s||0);f.vy=ay/al*(S.push_px_s||0);f.stun=Math.max(f.stun,ms2t(380));}
    else if(mode==='trap'){f.vx=f.vy=0;f.stun=Math.max(f.stun,ms2t(S.trap_ms||1400));}
    else f.stun=Math.max(f.stun,ms2t(200));
    if(f.hp<=0)ko(f);}
  if(hit||cave||h.k>=1){shake=Math.max(shake,cave?1:h.k>=1?.6:.3);if(hit)hitstopMs=Math.max(hitstopMs,60);}
  if(hit&&mode!=='off'&&typeof callout==='function')callout(cave?'CAVE-IN':mode==='trap'?'BURIED':'CRUSHED','','#d8c8a8',.5,true);}
function planetCave(g,phase){if(phase==='warn'){shake=Math.max(shake,.35);if(typeof callout==='function')callout('THE CAVE IS COMING DOWN','','#d8c8a8',.45,true);}
  else{shake=Math.max(shake,1);planetSolids=null;const m=world.flatOf(g.mouth);impactEvent('break',m.x/K+W/2,m.z/K+H/2,0,0,2);
    if(typeof sides!=='undefined')sides.forEach(sd=>sd.team.forEach(f=>{if(f)f.tgP=null;}));}}
// environment kit art that finished loading after a planet was built with the hand-made shapes (theme changed live in
// World Studio 3D, or the art came in late): rebuild round the fight with the same seed (as worldlive.js does)
// Once, when all of it is in: a painted world asks for its art piece by piece, and every answer used to rebuild it (8 s each)
let kitT=0;const kitsIn=()=>{clearTimeout(kitT);if(!PLANET||!world)return;if(EnvKits.busy()||typeof WILD!=='undefined'&&WILD.loading){kitT=setTimeout(kitsIn,250);return;}
  const waiting=world.kitWait||(typeof SYS!=='undefined'&&SYS.pl&&SYS.pl.some(p=>p.w&&p.w.kitWait));
  if(waiting){if(typeof sides!=="undefined")sides.forEach(s=>s.team.forEach(f=>{if(f)f.trL=null;}));planetReset(world.seed,world.A.x,world.A.z);}};
if(typeof EnvKits!=='undefined')EnvKits.onLoad(()=>{clearTimeout(kitT);kitT=setTimeout(kitsIn,60);});
// the spot the globe keeps on top (Daniel 2026-11-24): the midpoint of the two on-field fighters measured the SHORT way
// round the planet. Single-player camera (Daniel 2026-12-06): the farther apart they are, the more it stays on YOUR
// fighter (midpoint up to 22 m apart, your fighter from 40 m), so exploring away from the fight keeps you on top.
const planetCirc=()=>2*Math.PI*world.R/K;   // once round the planet, sim px
function planetAnchor(){
  const [a,b]=onField();if(!a)return null;
  if(!b||b.phantom||b.ko||!b.on)return [a.x,a.y];
  let dx=b.x-a.x,dy=b.y-a.y;const d=Math.hypot(dx,dy),C=planetCirc();if(d>C/2){dx-=dx/d*C;dy-=dy/d*C;}
  const m=Math.hypot(dx,dy)*K,t=m<=22?.5:m>=40?0:.5*(40-m)/18;
  return [a.x+dx*t,a.y+dy*t];}
function planetFrame(rdt,idle){if(!PLANET||!world)return;
  const c=planetAnchor();if(c&&!idle)world.setAnchor(pX(c[0]),pZ(c[1]),false,rdt*(c[2]?3:1));   // tighter while tracking
  // seen from orbit (title) the haze would hide the planet: push it out there
  if(planetFog&&scene.fog){scene.fog.near=idle?Math.max(planetFog[0],world.R*3):planetFog[0];scene.fog.far=idle?Math.max(planetFog[1],world.R*6):planetFog[1];}
  if(world.cvFade){const t=caveAny&&caveArm==null?.16:1;world.cvFade.value+=(t-world.cvFade.value)*Math.min(1,rdt*5);}   // the roof over the fight turns see-through when the camera is outside
  world.update(rdt,cam.position,it=>!allFighters().some(f=>{const p=world.flatOf(it.u);return Math.hypot(pX(f.x)-p.x,pZ(f.y)-p.z)<it.cols.reduce((m,c)=>Math.max(m,c.r),1)+1.5;}));}
// grass: only what the camera sees (menu "Grass distance"); other planets and the title's orbit view show all of theirs.
// Called after the camera has moved (main.js), so a planet handover never shows a frame without grass.
function coverFrame(idle){if(!PLANET||!world)return;world.cullCover(cam,idle?0:settings.grassDistM||60);
  if(typeof SYS!=='undefined')SYS.pl.forEach(p=>{if(p.w!==world)p.w.cullCover(cam,0);});}
// title screen: the little planet seen from orbit
function planetIdleCam(){const t=performance.now()/1000*.08,R=world.R,D=R*1.25+28,A=world.A;
  cam.position.set(A.x+Math.sin(t)*D,D*.5,A.z+Math.cos(t)*D);cam.lookAt(A.x,-R*.28,A.z);}
// camera: the shot is framed on the flat plane, then bent like everything else
// Mountains & valleys (fixed third-person camera, Daniel 2026-12-27: no rising, no top-down): ground between your fighter and
// the camera pulls the camera IN along its own line, straight away; it slides back out (camBoom) once the ground is clear.
let camBoom=1;
/* In a tunnel the camera stays in it: from the fight back toward where the shot wants it, stopping before the first rock
   (floor, wall or vault). false = the look point itself is in rock (the two fighters are in different stretches): the
   normal camera then looks down through the roof, which dithers see-through. */
let caveArm=null;
function caveCam(look){const lx=look.x/K+W/2,ly=look.z/K+H/2;if(!caveUnderAt(lx,ly)){caveArm=null;return false;}
  const c=cam.position,d=new THREE.Vector3().subVectors(c,look),L=d.length();if(L<.01)return false;d.divideScalar(L);
  const clear=(x,y,z)=>{const I=world.caveFlat(x,z);if(I&&I.roofed)return y>I.floor+.3&&y<I.vault-.3;return y>(I?I.floor:world.hFlat(x,z))+.3;};
  if(!clear(look.x,look.y,look.z)){const I=world.caveFlat(look.x,look.z);if(!I||!I.roofed||I.vault-I.floor<1.6){caveArm=null;return false;}look.y=Math.max(I.floor+.8,Math.min(I.vault-.5,look.y));if(!clear(look.x,look.y,look.z)){caveArm=null;return false;}}
  let t=0;for(const st=.25;t+st<=L;t+=st)if(!clear(look.x+d.x*(t+st),look.y+d.y*(t+st),look.z+d.z*(t+st)))break;if(t+.25>L)t=L;
  if(t<1.2){caveArm=null;return false;}
  caveArm=caveArm==null||t<caveArm?t:caveArm+(t-caveArm)*.08;c.copy(look).addScaledVector(d,Math.min(t,caveArm));return true;}
function planetCam(look){
  if(caveAny&&caveCam(look)){camBoom=1;const p=bendP(cam.position),l=bendP(look);cam.position.copy(p);cam.lookAt(l);return;}
  if(world&&world.terrOn){const c=cam.position,dx=c.x-look.x,dy=c.y-look.y,dz=c.z-look.z;let u=1;
    for(let i=1;i<=20;i++){const t=i/20;if(look.y+dy*t<terrM(look.x+dx*t,look.z+dz*t)+.4){u=Math.max(.25,(i-1)/20);break;}}   // the first ground along the line from your fighter out
    const dt=typeof camBoomDt==='number'?camBoomDt:1/60;camBoom=u<camBoom?u:camBoom+(u-camBoom)*Math.min(1,dt*3);
    c.set(look.x+dx*camBoom,look.y+dy*camBoom,look.z+dz*camBoom);}
  else camBoom=1;
  const p=bendP(cam.position),l=bendP(look);cam.position.copy(p);cam.lookAt(l);}
/* Sight lines (sightlines.js, Daniel 2026-11-26): the standing items near the fight as the camera sees them, in DRAWN
   (bent) space: base B, up n, side axes e1 / e2, sight shapes (upright cylinders, item.sight, x the regrow scale).
   Cached per frame. */
let planetSightC=null;
function planetSight(maxM,fr){if(!PLANET||!world)return [];const f=fr;if(planetSightC&&planetSightC.t===f&&planetSightC.w===world)return planetSightC.l;
  const l=[],O=new THREE.Vector3(world.A.x,-world.R,world.A.z),X=new THREE.Vector3(1,0,0),Z=new THREE.Vector3(0,0,1);
  for(const it of world.items){if(it.dead||!it.mesh.visible||!it.sight)continue;const p=world.flatOf(it.u);if(p.th*world.R>(maxM||80))continue;
    const B=bendP(new THREE.Vector3(p.x,0,p.z)),n=B.clone().sub(O).normalize(),e1=new THREE.Vector3().crossVectors(n,Math.abs(n.x)<.9?X:Z).normalize(),e2=new THREE.Vector3().crossVectors(n,e1);
    l.push({it,B,n,e1,e2,s:it.mesh.scale.y||1,fx:p.x,fz:p.z});}
  planetSightC={t:f,w:world,l};return l;}
function allFighters(){const out=[];sides.forEach(s=>s.team.forEach(f=>{if(f&&f.on&&!f.ko&&!f.phantom&&!(f.sx&&f.sx.space))out.push(f);}));return out;}   // space3d.js: a fighter in space moves itself

/* ---------------- sim side */
let planetSolids=null;
// this tick's solids near the fight, in sim px: {c (collider), it (item), x, y, r (px), h (px)}
function nearSolids(){if(world.solidsDirty){world.solidsDirty=false;planetSolids=null;}   // a structure lost cells / fell (js/destruct3d.js)
  if(planetSolids&&planetSolids.t===tick)return planetSolids.l;const l=[];
  for(const c of world.solids){const it=c.item;if(it.dead||c.off)continue;const p=world.flatOf(c.u);if(p.th*world.R>140)continue;
    l.push({c,it,x:p.x/K+W/2,y:p.z/K+H/2,r:c.r/K,h:c.h/K,rf:world.cvN&&!c.un?(c._rf===undefined?(c._rf=!!(world.caveU(c.u)||{}).roofed):c._rf):false,un:!!c.un});}   // rf: it stands on the rock over a tunnel (or on a cover), un: under a cover
  planetSolids={t:tick,l};return l;}
// sim spot (px, height px) -> planet-root point (m): where a hit lands on a structure (js/destruct3d.js)
function planetAt(x,y,z){const u=world.surfaceU(pX(x),pZ(y));return u.multiplyScalar(world.R+world.hU(u)+Math.max(0,z||0)*K+1);}
function cfgOf(it){return it.group==='pillars'?WC().pillars:it.group==='scenery'?WC().scenery:it.group==='buildings'?(WC().structures||null):null;}   // buildings = structures (js/destruct3d.js)
/* Keep flying round (Daniel 2026-11-24): the sim plane is flat, the world is a globe. A point more than half way round
   from the anchor is the same globe spot as the point (once round) closer in from the other side, so it is moved there:
   a fighter thrown past the far side keeps going the same way and comes back round from behind, and the AI / distances
   use the short way. Before this the bend drew it past the far side and it looked like it reversed. */
let planetWrapped=false;   // camera.js: an on-field fighter was moved round this tick (re-frame the normal shot at once)
function planetWrap(){const C=planetCirc(),ax=world.A.x/K+W/2,ay=world.A.z/K+H/2;
  const wrap=o=>{const dx=o.x-ax,dy=o.y-ay,d=Math.hypot(dx,dy);if(d<=C/2)return null;const sx=-dx/d*C,sy=-dy/d*C;o.x+=sx;o.y+=sy;return [sx,sy];};
  const [a,b]=onField();
  sides.forEach(s=>s.team.forEach(f=>{if(!f||!f.on||f.phantom||f.mv3||f.leap>0||(f.sx&&f.sx.space))return;const m=wrap(f);if(!m)return;
    f.lx+=m[0];f.ly+=m[1];if(f.snap){f.snap.tx+=m[0];f.snap.ty+=m[1];f.snap.sx+=m[0];f.snap.sy+=m[1];}
    if(f===a||f===b)planetWrapped=true;}));
  shots.forEach(s=>wrap(s));}
const TERR_TELE=160;   // moved more than this in one tick (px) = a blink / wrap / bench: keep the height over the ground
function terrSlope(){const T=WC().terrain;return Math.tan(Math.min(89,Math.max(1,T.max_slope_deg))*Math.PI/180);}
function planetTerrain(f){const T=WC().terrain,h=terrPx(f.x,f.y),P=f.tgP;
  if(!P||f.snap||f.leap>0||f.mv3||f.ko){f.tgP={x:f.x,y:f.y,h};return;}   // scripted moves set their own height
  const dx=f.x-P.x,dy=f.y-P.y,d=Math.hypot(dx,dy),dh=h-P.h;
  if(d>TERR_TELE||Math.abs(dh)<1e-3){P.x=f.x;P.y=f.y;P.h=h;return;}
  const grounded=f.z<=.5&&f.vz<=0,steep=Math.abs(dh)>d*terrSlope(),up=(T.step_up_m||0)/K;
  if(grounded){
    if(dh<0){if(steep)f.z=-dh;}   // off a ledge: now that high over the ground below, gravity takes over
    else if(steep&&T.cliffs_block){const L=24,ux=dx/(d||1),uy=dy/(d||1),rise=Math.max(h,terrPx(f.x+ux*L,f.y+uy*L))-P.h;
      if(rise>up){terrBlock(f,P,dx,dy,rise);return;}}}
  else{const nz=f.z-dh;
    if(nz>=0)f.z=nz;
    else if(!steep||!T.cliffs_block||-nz<=up)f.z=0;   // lands on the slope / steps onto the ledge
    else{terrBlock(f,P,dx,dy,-nz);return;}}
  P.x=f.x;P.y=f.y;P.h=terrPx(f.x,f.y);}
// a cliff in the way: slide along it (or stay), push the speed off it; a hard throw splats; the AI jumps up it
function terrBlock(f,P,dx,dy,rise){const T=WC().terrain,e=6;
  let gx=terrPx(P.x+e,P.y)-terrPx(P.x-e,P.y),gy=terrPx(P.x,P.y+e)-terrPx(P.x,P.y-e);const gl=Math.hypot(gx,gy);
  if(gl<1e-6){gx=dx;gy=dy;}const gn=Math.hypot(gx,gy)||1;gx/=gn;gy/=gn;   // uphill (into the cliff)
  const m=dx*gx+dy*gy;let sx=P.x,sy=P.y;
  if(m>0){const tx=P.x+dx-gx*m,ty=P.y+dy-gy*m,th=terrPx(tx,ty),td=Math.hypot(tx-P.x,ty-P.y);   // the slide along the cliff
    if(td>.01&&(th-P.h<=Math.max((T.step_up_m||0)/K,td*terrSlope())))[sx,sy]=[tx,ty];}
  f.x=sx;f.y=sy;const into=f.vx*gx+f.vy*gy;
  if(into>0){if(f.stun>0&&into>700&&T.cliff_splat)wallSplat(f,'CLIFF SPLAT');else{f.vx-=gx*into;f.vy-=gy*into;}}
  f.tgP={x:f.x,y:f.y,h:terrPx(f.x,f.y)};if(f.z<0)f.z=0;
  // the AI hops up a ledge it can reach (not your own fighter, not while stunned)
  if(f.stun<=0&&!f.ko&&typeof playerDriven==='function'&&!playerDriven(f)&&typeof jumpPress==='function'&&tick>=(f.jumpCd||0)&&rise<=(JUMP.h1+JUMP.h2)*.9){if(jumpPress(f))f.jumpCd=tick+ms2t(450);}}
/* Water (World Studio 3D "Water", Daniel 2026-12-06; world3d.js _planWater). Lakes in some valleys / a sea. Every tick each
   fighter's feet (ground under it + f.z) are checked against the water there:
   - crossing into it = an ENTRY at its 3D speed (moving + knockback + falling; the fall speed of the tick before, as the
     landing tick has already zeroed it): slower than splash_speed ripples out from it, faster splashes away from it and
     throws water out of that lake (its hidden hold, world3d.js waterHit);
   - moving in it = a ripple wake every wake_ms (a spray every 120 ms when faster than splash_speed: that drains too);
   - wading slows walking (planetWade, fighter.js) by depth; landing in water deeper than 0.4 m is no GROUND SPLAT
     (planetWaterDepth, gravity.js).
   Shots (planetShot) and travelling FX / beam heads (planetFx) that skim or dive into it ripple / splash it the same way.
   An 'empty' result (the whole lake thrown out) gets a callout + shake. */
function waterAt(x,y){if(!PLANET||!world||!world.waterOn)return null;if(caveAny&&caveUnderAt(x,y)){world._cvMode=1;try{return world.waterFlat(pX(x),pZ(y));}finally{world._cvMode=0;}}return world.waterFlat(pX(x),pZ(y));}
// depth of water over fighter f's feet if it stood at height z (px over the ground); 0 = dry
function planetWaterDepth(f,z){const w=waterAt(f.x,f.y);return w?Math.max(0,w.level-(w.ground+Math.max(0,z==null?f.z:z)*K)):0;}
function planetWade(f){if(!f.wDepth)return 1;const Wt=WC().water;return 1-Math.min(.95,Wt.wade_slow_pct/100)*Math.min(1,f.wDepth/Math.max(.05,Wt.wade_depth_m));}
function waterResult(r,x,y){if(r!=='empty')return;shake=Math.max(shake,.6);fx_dust(x,y,6);
  if(typeof callout==='function')callout('WATER BLOWN OUT','','#9fe0ff',.5,true);}
function planetWater(){const Wt=WC().water;
  for(const f of allFighters()){const w=waterAt(f.x,f.y),dep=w?w.level-(w.ground+Math.max(0,f.z)*K):0,inW=dep>.02;f.wDepth=inW?dep:0;
    const hx=(f.mvx||0)+(f.vx||0),hy=(f.mvy||0)+(f.vy||0),hs=Math.hypot(hx,hy);
    if(inW){const dir=hs>1?world.tangentAt(w.u,hx,hy):null;
      if(!f.wIn){const fall=Math.max(0,-Math.min(f.vz||0,f.wVz||0)),s=Math.hypot(hs,fall);
        waterResult(world.waterHit(w.b,w.u,dir,s,{down:s>1?fall/s:1}),f.x,f.y);f.wT=tick;}
      else if(hs>40&&tick-(f.wT||0)>=ms2t(hs>=Wt.splash_speed?120:Wt.wake_ms)){waterResult(world.waterHit(w.b,w.u,dir,hs,{wake:true,down:0}),f.x,f.y);f.wT=tick;}}
    if(inW&&w.b.lava)lavaBurn(f);f.wIn=inW;f.wVz=f.vz;}}
// lava (Asset painter): 4 % of its health twice a second while it stands in it
function lavaBurn(f){if(f.ko||f.wDown||f.phantom||f.creature||tick<(f.lavaT||0))return;f.lavaT=tick+ms2t(500);f.hp=Math.max(0,f.hp-f.max*.04);f.lastHurt=tick;fx_sparks(f.x,f.y,0xff8a2a,12,8,1.6);shake=Math.max(shake,.12);if(f.hp<=0)ko(f);}
function waterShot(s){if(!WC().water.shots)return;const w=waterAt(s.x,s.y);if(!w){s.wIn=false;return;}
  const dep=w.level-(w.ground+(s.z||0)*K+1.1),sp=Math.hypot(s.vx||0,s.vy||0),dir=sp>1?world.tangentAt(w.u,s.vx,s.vy):null;
  if(dep>0){if(!s.wIn){waterResult(world.waterHit(w.b,w.u,dir,Math.hypot(sp,Math.max(0,-(s.vz||0))),{size:.5,down:.4}),s.x,s.y);s.wT=tick;}
    else if(tick-(s.wT||0)>=4){world.waterHit(w.b,w.u,dir,sp,{size:.4,wake:true,down:0});s.wT=tick;}s.wIn=true;}
  else{s.wIn=false;if(dep>-.45&&tick-(s.wT||0)>=5){world.ripple(w.b,w.u,.05*WC().water.ripple_size_pct/100,.8,2.6,1.4,0);s.wT=tick;}}}   // skims over it: a wake
function waterFx(e,I){if(!WC().water.shots)return;const G=e.H,w=world.waterFlat(G.x,G.z);if(!w){I._wIn=false;return;}
  const dep=w.level-(w.ground+G.y),P=I._wPrev,sp=P?Math.hypot(G.x-P.x,G.z-P.z)/DT/K:0,sz=Math.max(.4,Math.min(2.5,(e.r||.3)*2.2));
  if(dep<-.5){I._wIn=false;return;}
  const dir=P&&sp>1?world.tangentAt(w.u,G.x-P.x,G.z-P.z):null;
  if(dep>0&&!I._wIn){I._wIn=true;I._wWT=tick;waterResult(world.waterHit(w.b,w.u,dir,sp,{size:sz,down:.3}),G.x/K+W/2,G.z/K+H/2);return;}
  if(tick-(I._wWT||0)<4)return;I._wWT=tick;I._wIn=dep>0;
  if(dep>0)world.waterHit(w.b,w.u,dir,sp,{size:sz*.7,wake:true,down:0});
  else world.ripple(w.b,w.u,.06*sz*WC().water.ripple_size_pct/100,1,3,1.5,0);}   // a low skim
function planetTick(){if(!PLANET||!world)return;planetWrap();caveLayers();if(world.terrOn)for(const f of allFighters()){planetTerrain(f);if(f.cvU&&f.cvC!=null&&f.z>f.cvC){f.z=f.cvC;if(f.vz>0)f.vz=0;}}if(world.waterOn)planetWater();const L=nearSolids();
  for(const f of allFighters()){
    for(const s of L){if(f.z>s.h||(f.cvU&&s.rf)||(s.un&&f.cvR&&!f.cvU))continue;const dx=f.x-s.x,dy=f.y-s.y,d=Math.hypot(dx,dy)||.001,rr=s.r+BODY_R;if(d>=rr)continue;
      const nx=dx/d,ny=dy/d,sp=Math.hypot(f.vx,f.vy),into=-(f.vx*nx+f.vy*ny);const C=cfgOf(s.it);
      if(s.it.breakable&&C&&f.stun>0&&sp>=C.break_speed){   // smash straight through
        if(world.hitItem(s.it,0,sp,world.tangentAt(s.it.u,f.vx,f.vy),planetAt(f.x,f.y,f.z))==='break'){f.vx*=.7;f.vy*=.7;shake=Math.max(shake,.5);hitstopMs=Math.max(hitstopMs,60);fx_dust(s.x,s.y,6);director.hits++;planetSolids=null;continue;}}
      f.x=s.x+nx*rr;f.y=s.y+ny*rr;
      if(into>0){f.vx+=nx*into*1.3;f.vy+=ny*into*1.3;
        if(f.stun>0&&into>700){if(s.it.breakable)world.hitItem(s.it,into/40,0,world.tangentAt(s.it.u,-nx,-ny),planetAt(f.x,f.y,f.z));
          if(s.it.group==='scenery'||(C&&C.splat)){wallSplat(f,s.it.group==='scenery'?'TREE SPLAT':s.it.group==='buildings'?'WALL SPLAT':'PILLAR SPLAT');}}}}
    // knockback slides carve trenches: square-cut pieces laid end to end from the last spot, rounded at both ends of the
    // slide (one seamless trench; digChain, world3d.js _bowl)
    const sp=Math.hypot(f.vx,f.vy);if(f.stun>0&&f.z<12&&sp>900&&tick-(f.trenchT||0)>=5){f.trenchT=tick;let L=f.trL;
      if(!L||tick-L.t>8){const b=sp*5*DT;L={x:f.x-f.vx/sp*b,y:f.y-f.vy/sp*b,w:.45+Math.min(.5,sp/6000),ch:null};impactEvent('slide',f.x,f.y,f.vx,f.vy,Math.min(1.6,sp/2200));}   // a new slide (+ impactlive.js)
      L.ch=digChain(L.ch,pX(L.x),pZ(L.y),pX(f.x),pZ(f.y),L.w,{});f.trL={x:f.x,y:f.y,t:tick,w:L.w,ch:L.ch};}}}
// a shot this tick: true = blocked (the shot dies)
function planetShot(s){if(!PLANET||!world)return false;if(world.waterOn)waterShot(s);
  if(world.terrOn){const h=terrPx(s.x,s.y);
    if(s.tgA==null){s.tgA=s.z+h;s.tgP=[s.x,s.y,h];}
    else{s.tgA+=(s.vz||0)*DT;const P=s.tgP,d=Math.hypot(s.x-P[0],s.y-P[1]);s.z=s.tgA-h;   // keeps its true height (stepShots' floor clamp ignored)
      if(s.z*K+1.1<.15){if(WC().terrain.block_shots&&h-P[2]>d*terrSlope()*.5&&d<=TERR_TELE){   // into a mountain side / cliff
          fx_sparks(s.x,s.y,0xffc857,8,4,.4);fx_dust(s.x,s.y,2);const su=world.surfaceU(pX(s.x),pZ(s.y));world.scorch(su,.5);if(world.groundHit)world.groundHit(su,s.dmg,.5);return true;}
        s.tgA=h+(.15-1.1)/K;s.z=s.tgA-h;}   // skims a gentle slope
      P[0]=s.x;P[1]=s.y;P[2]=h;}}
  const und=caveAny&&caveUnderAt(s.x,s.y);
  for(const o of nearSolids()){if((s.z||0)>o.h||(und&&o.rf))continue;if(Math.hypot(s.x-o.x,s.y-o.y)>o.r+10)continue;const it=o.it;
    if(it.group==='pillars'&&!WC().pillars.block_shots)continue;
    const res=world.hitItem(it,s.dmg,0,world.tangentAt(it.u,s.vx,s.vy),planetAt(s.x,s.y,s.z));
    if(res==='break'){planetSolids=null;fx_dust(o.x,o.y,5);continue;}
    fx_sparks(s.x,s.y,0xffc857,8,4,(s.z||0)*K+1.1);world.scorch(world.surfaceU(pX(o.x+(s.x-o.x)*.9),pZ(o.y+(s.y-o.y)*.9)),.5);return true;}
  return false;}
// a landed hit near scenery: the impact reaches whatever stands round the target
function planetHit(t,wv,dm){if(!PLANET||!world)return;planetBlast(t.x,t.y,t.z,40+wv*28,dm*(wv>=3?1.5:1));}
// blast at sim spot: radius px, damage; z = height (px) of the blast
function planetBlast(x,y,z,rPx,dmg){if(!PLANET||!world)return 0;let n=0;
  const und=caveAny&&caveUnderAt(x,y);
  for(const o of nearSolids()){if((z||0)>o.h+40||(und&&o.rf))continue;const d=Math.hypot(x-o.x,y-o.y)-o.r;if(d>rPx)continue;
    const k=1-.5*Math.max(0,d)/rPx;if(world.hitItem(o.it,dmg*k,0,world.tangentAt(o.it.u,o.x-x,o.y-y),planetAt(x,y,z))==='break'){n++;fx_dust(o.x,o.y,4);}}
  if(world.groundHit)world.groundHit(world.surfaceU(pX(x),pZ(y)),dmg,rPx*K);   // caves (js/destruct3d.js)
  if(n){planetSolids=null;shake=Math.max(shake,.35);}return n;}
/* FX and the world (Daniel 2026-11-25; World Studio 3D section "FX and the world"). Each tick fxlive.js hands over a
   fighter's live FX (fx3d.js Runner.worldFx: head / tail in scene metres on the flat plane, radius, damage):
   - moving FX (travelling ones + beams) hit the pillars / boulders / trees / crystals they pass through, once per effect
     per item, with the world's break / chip rules, and keep going (buildings never break: a spark only);
   - a beam whose head runs low (or dives into the ground) digs a trench under it as it sweeps / travels;
   - other travelling FX skimming the ground leave a thinner, shallower furrow;
   - impact bursts (pulse) near the ground leave a crater where they burst (damage or size).
   The FX themselves are drawn bent onto the globe (fx3d.js TOON_VS + segmented cards), so they keep their height over
   the ground as they travel. */
const FX_STEP=8;   // a furrow jump longer than this (m) = a new start (teleport / new pass), not a piece
function fxSegDist(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,L=dx*dx+dy*dy,t=L>1e-9?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/L)):0;
  return [Math.hypot(ax+dx*t-px,ay+dy*t-py),t];}
function planetFx(list){if(!PLANET||!world||!list||!list.length)return;const C=WORLD_CFG.fxworld;if(!C||!C.enabled)return;
  const rel=p=>{if(!p||!world.terrOn)return p;const q=p.clone();q.y-=terrM(p.x,p.z);return q;};   // height over the ground under it
  for(const e0 of list){const I=e0.inst,e=world.terrOn?Object.assign({},e0,{H:rel(e0.H),T:rel(e0.T)}):e0;
    if(C.props&&e.moving&&e.dmg>0&&e.dmg>=C.props_min_damage)fxProps(e,I);
    if(world.waterOn&&(e.moving||e.prim==='beam'))waterFx(e,I);
    if(e.prim==='beam'){if(world.groundHit&&!I._wCv&&e.dmg>0&&e.H.y<=C.beam_low_m){I._wCv=1;world.groundHit(world.surfaceU(e.H.x,e.H.z),e.dmg,e.r||.5);}   // a low beam into a cave (once per beam)
      if(C.beam_trench&&e.dmg>=C.beam_min_damage)fxFurrow(e,I,C.beam_low_m,Math.max(.25,Math.min(2.5,e.r*1.3*C.beam_width_pct/100)),{kind:'trench',depth:1,lip:1,debris:2});}
    else if(e.prim==='pulse'){
      if(C.impacts&&!I._wCr&&e.H.y<=C.impact_low_m&&((e.dmg>0&&e.dmg>=C.impact_min_damage)||(C.impact_min_px>0&&e.rEnd>=C.impact_min_px))){I._wCr=1;
        const rr=Math.max(.6,Math.min(4.5,e.rEnd*FX3D.U*.3))*C.impact_size_pct/100,u=world.surfaceU(e.H.x,e.H.z);
        world.crater(u,rr);world.scorch(u,rr*1.25);shake=Math.max(shake,Math.min(.6,rr*.12));if(world.groundHit)world.groundHit(u,e.dmg,rr);
        impactEvent('fx_impact',e.H.x/K+W/2,e.H.z/K+H/2,0,0,Math.max(.4,Math.min(2,rr/2.4)));}}   // impactlive.js
    else if(e.moving&&C.streaks&&e.dmg>0&&e.dmg>=C.streak_min_damage)fxFurrow(e,I,C.streak_low_m,Math.max(.15,Math.min(1.2,e.r*1.2*C.streak_width_pct/100)),{kind:'streak',depth:.55,lip:.5,debris:1});
    I._wPrev=e.H.clone();}}
// scenery the effect's path crossed this tick: beam = tail -> head, else last spot -> now (sim px)
function fxProps(e,I){const A=e.T||I._wPrev||e.H,B=e.H,ax=A.x/K+W/2,ay=A.z/K+H/2,bx=B.x/K+W/2,by=B.z/K+H/2,rp=e.r/K;
  const seen=I._wHit||(I._wHit=new Set());
  for(const o of nearSolids()){if(o.it.dead||seen.has(o.it))continue;const [d,t]=fxSegDist(o.x,o.y,ax,ay,bx,by);if(d>o.r+rp)continue;
    const z=(A.y+(B.y-A.y)*t)/K;if(z-rp>o.h)continue;seen.add(o.it);
    const hx=ax+(bx-ax)*t,hy=ay+(by-ay)*t,res=world.hitItem(o.it,e.dmg,0,world.tangentAt(o.it.u,bx-ax||o.x-ax,by-ay||o.y-ay),planetAt(hx,hy,z));
    if(res==='break'){planetSolids=null;fx_dust(o.x,o.y,5);shake=Math.max(shake,.3);}
    else fx_sparks(hx,hy,0xffc857,6,4,Math.max(0,z)*K+.2);}}
// lay a trench / furrow under the effect's head while it is low: one piece from the last laid spot to here
// A beam's head can run 10+ m a tick (Puck's charged laser): the whole stretch from the last laid spot is dug, in pieces
// of at most FX_PIECE m. Pieces are square-cut and laid end to end (one seamless trench, world3d.js _bowl); the chain's
// first piece gets a rounded start cap, the newest one a rounded end cap (the old end cap is hidden as it grows on).
const FX_PIECE=4;
// lay the stretch (sx, sz) -> (ex, ez) (scene m) as pieces of a chain ch = {last (mark)} | null (= a new chain); returns ch
function digChain(ch,sx,sz,ex,ez,w,opts){const dx=ex-sx,dz=ez-sz,d=Math.hypot(dx,dz);if(d<.05)return ch;
  const n=Math.min(24,Math.ceil(d/FX_PIECE)),ux=dx/d,uz=dz/d,pl=d/n;ch=ch||{last:null,first:true};
  for(let i=0;i<n;i++){const u=world.surfaceU(sx+ux*pl*(i+.5),sz+uz*pl*(i+.5)),caps=[];if(ch.first)caps.push('start');if(i===n-1)caps.push('end');
    const mk=world.trench(u,world.tangentAt(u,dx,dz),pl,w,Object.assign({},opts,{cut:true,caps,debris:i%2?0:opts.debris}));
    if(!mk)return ch;if(ch.last&&ch.last.caps&&ch.last.caps.end)ch.last.caps.end.visible=false;ch.last=mk;ch.first=false;}
  return ch;}
function fxFurrow(e,I,low,w,opts){let G=e.H;const beam=e.prim==='beam';
  if(e.T&&e.T.y>0&&e.H.y<0)G=e.T.clone().lerp(e.H,e.T.y/(e.T.y-e.H.y));   // a beam diving into the ground: where it meets it
  if(G.y>low){I._wF=null;I._wCh=null;return;}
  let L=I._wF;
  if(!L){const S=beam&&e.T&&e.T.y<=low?e.T:G;L=I._wF={x:S.x,z:S.z};I._wCh=null;
    if(beam&&e.H.y<0)world.crater(world.surfaceU(G.x,G.z),Math.max(.6,w*1.4));}   // diving straight into the ground
  const dx=G.x-L.x,dz=G.z-L.z,d=Math.hypot(dx,dz);
  if(!beam&&d>FX_STEP){I._wF={x:G.x,z:G.z};I._wCh=null;return;}   // a jump (blink / new pass), not a furrow
  if(d<Math.max(.6,w*1.2))return;
  I._wCh=digChain(I._wCh,L.x,L.z,G.x,G.z,w,opts);
  fx_dust(G.x/K+W/2,G.z/K+H/2,beam?3:1);I._wF={x:G.x,z:G.z};}
function planetCrater(x,y,size){if(!PLANET||!world)return;world.crater(world.surfaceU(pX(x),pZ(y)),size);}
function planetScorch(x,y,size){if(!PLANET||!world)return;world.scorch(world.surfaceU(pX(x),pZ(y)),size);}
// ground cleaves (cleave3d.js, Daniel 2026-12-06): fissures / craters / cut scenery; spots are scene units (x, z). world3d.js cleaveOp
function planetCleave(op,a){if(!PLANET||!world||!world.cleaveOp)return op==='dig'?(a&&a.chain)||null:null;
  const r=world.cleaveOp(op,a);
  if(op!=='dig'&&r&&r.broke>0){planetSolids=null;const C=WORLD_CFG.cleaves||{};shake=Math.max(shake,Math.min(.8,.3+.1*r.broke)*(C.shake_pct==null?100:C.shake_pct)/100);}
  return r;}
function planetPalette(){return PLANET&&world?world.pal:null;}
