'use strict';
/* ================= the planet system (Doodo 2026-12-12) =================
   "3 separate planets, each destructible in battle; fighters fly freely between them (open world), fights range from
   hand-to-hand up to planetary scale." Settings: World Studio 3D section "Planet system" (characters/world3d.json `system`).

   HOW IT FITS ON THE ONE-PLANET GAME
   - System space (S): one fixed frame for the whole system. Planet i = centre c_i, radius R_i (planet 0 at the origin;
     the fight starts on its top, +Y). Each planet is its own World3D (world3d.js), its things stored in its own frame
     (= S axes, centred on c_i).
   - The HOME planet = the planet whose gravity YOUR fighter is in. It is the global `world` (planet.js): bent ground,
     rolling globe, terrain, water, destructibles, every kit move, exactly as the single-planet game. The sim's flat
     plane (x, y px + height z) is its chart: chart -> scene = VA + World3D.bendV (exact spherical coordinates about the
     home centre), scene -> S = undo the home planet's roll (Q) and anchor. chartToSig / sigToChart convert both ways.
   - The other planets are satellites (World3D opts.sat): not bent, placed in the scene every frame from S (they turn
     with the home planet's roll, so the sky moves as you run round), drawn by the efficiency layers (lod3d.js).
   - Gravity wells: a point belongs to the planet it is nearest to (by height over the surface), with a margin
     (well_margin_m) before another planet takes it. HANDOVER (sysHandover): every fighter is re-charted from its S position
     onto the new home planet, the old home becomes a satellite. Yours waits until you are near the new planet and the
     camera's up has eased round to it (Daniel 2026-12-27: no half-way switch point; see "the camera between planets").
   - SPACE MODE (sysStep, replaces walking / altitude / knockback slides in fighter.js updFighter): a fighter on another
     planet, higher than space_alt_m (capped under the flight ceiling: sysSpaceAlt) over its planet, or on a planet leap moves in S itself: gravity toward its planet
     (space_gravity_pct), flyers fly straight (space_speed_pct), knockback / launches become S velocity, its planet's
     ground (with terrain) stops it. The chart position is written back each tick, so camera, hits and shots still work.
     Below space_alt_m in the home well it hands back to the normal sim.
   - PLANET LEAP (V, everyone): hold, aim with the camera, let go: an arc to the planet the camera centre points at, or
     toward your T target when you aim at open space (the "Seek" travel assist; nothing locked = no leap). The AI leaps / flies to you when you are
     farther than seek_m (it comes to you: nobody is ever moved because someone else travelled).
   - SOFT EDGE: past edge_m beyond the outermost planet, outward speed is damped and a gentle pull turns you back.
   - PLANET HP: ultimates / countered K-L / slams at the ground, ground splats and K.O.s damage the planet under the
     target (sysHitDamage, sysSplat, sysKo); cracks at 66 / 33 %; 0 = SHATTER: chunks fly, everyone on it is thrown into
     space and falls to the nearest planet; it is gone for the rest of the match (last_safe keeps the last one).
   Training mode keeps the single planet. */
const SYS={on:false,pl:[],home:0,c0:new THREE.Vector3(),edgeR:0,cam:null,leapHold:0,chunks:[],ms:0,msT:0,el:null,lastEdge:0};
const SC=()=>{const c=typeof wildCfg==='function'?wildCfg(0):null;return (c||WORLD_CFG).system;};   // wild.js: the Wild world always has its three planets
const S_UP=new THREE.Vector3(0,1,0);
function sysNB(m){m.defines=Object.assign({},m.defines||{},{PB_NOBEND:''});return m;}
function sysActive(){return SYS.on&&PLANET&&!!world&&!training;}
const sysHomeP=()=>SYS.pl[SYS.home];
const sysPlayer=()=>{const a=onField()[0];return a&&a.on&&!a.phantom?a:null;};

/* ---------------- frames */
const _ysq=new THREE.Quaternion(),_ysv=new THREE.Vector3(),_ysw=new THREE.Vector3();
function sceneToSig(Sc,out){const P=sysHomeP(),w=P.w;out=(out||new THREE.Vector3()).copy(Sc);out.x-=w.A.x;out.y+=w.R;out.z-=w.A.z;
  _ysq.copy(w.Q).invert();return out.applyQuaternion(_ysq).add(P.c);}
function sigToScene(Sg,out){const P=sysHomeP(),w=P.w;out=(out||new THREE.Vector3()).copy(Sg).sub(P.c).applyQuaternion(w.Q);out.x+=w.A.x;out.y-=w.R;out.z+=w.A.z;return out;}
function chartToSig(x,y,z){return sceneToSig(World3D.bendV(VA(x,y,z,0)));}
function sigToChart(Sg){const fl=unbendP(sigToScene(Sg,new THREE.Vector3())),x=fl.x/K+W/2,y=fl.z/K+H/2;return [x,y,(fl.y-gH(x,y))/K];}
// a chart velocity (px/s) at fighter f's spot -> S (m/s), and back
function chartVelToSig(f,vx,vy,vz){const e=.02,A=chartToSig(f.x,f.y,f.z),B=chartToSig(f.x+vx*e,f.y+vy*e,f.z+vz*e);return B.sub(A).multiplyScalar(1/e);}
function sigVelToChart(P,V){const e=.02,a=sigToChart(P),b=sigToChart(_ysw.copy(P).addScaledVector(V,e));return [(b[0]-a[0])/e,(b[1]-a[1])/e,(b[2]-a[2])/e];}
// height over planet i's round surface (m) and its ground height there
const sysAlt=(Pp,i)=>Pp.distanceTo(SYS.pl[i].c)-SYS.pl[i].R;
function sysGroundH(i,dir){const w=SYS.pl[i].w;return w.terrOn?w.hU(dir):0;}
function sysWell(Pp,cur){let best=-1,ba=1e9;SYS.pl.forEach((p,i)=>{if(p.dead)return;const a=Pp.distanceTo(p.c)-p.R;if(a<ba){ba=a;best=i;}});
  if(cur!=null&&cur!==best&&SYS.pl[cur]&&!SYS.pl[cur].dead&&sysAlt(Pp,cur)-ba<SC().well_margin_m)return cur;
  return best;}
// a fighter's S position (space mode keeps its own)
function sysPos(f){return f.sx&&f.sx.space?f.sx.P.clone():chartToSig(f.x,f.y,f.z);}

/* ---------------- build / tear down (planet.js planetReset) */
function sysTeardown(){SYS.pl.forEach((p,i)=>{if(p.w!==world){p.w.dispose();}if(p.imp){scene.remove(p.imp);p.imp.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});}});
  SYS.chunks.forEach(c=>scene.remove(c.m));SYS.chunks.length=0;SYS.pl=[];SYS.on=false;SYS.home=0;sysCamCut();lodClear();lodOccluder=null;
  if(typeof sides!=='undefined')sides.forEach(s=>s.team.forEach(f=>{if(f){if(f.sx&&f.sx.prox)scene.remove(f.sx.prox);f.sx=null;}}));
  if(SYS.el)SYS.el.root.style.display='none';}
function sysBuild(){sysTeardown();const C=SC();if(!PLANET||!world||!C||!C.enabled)return;
  SYS.on=true;SYS.home=0;const R0=world.R,n=Math.round(clamp(C.planets,1,3)),el=C.elev_deg*Math.PI/180;
  SYS.pl=[{i:0,w:world,c:new THREE.Vector3(),R:R0,hp:C.planet_hp,max:C.planet_hp,dead:false,cracks:0,flash:0,imp:null,acc:0}];
  const used=[world.lookName],looks=(WORLD_CFG.planet.looks&&WORLD_CFG.planet.looks.length?WORLD_CFG.planet.looks:World3D.LOOKS);
  const S0=new THREE.Vector3(0,R0,0),az=[.55,.55+2.35];
  for(let k=1;k<n;k++){const wc=typeof wildCfg==='function'?wildCfg(k):null,CF=wc||WORLD_CFG,sd=wc&&typeof _set!=='undefined'&&_set&&_set[k]===wc&&wc.planet.seed||(world.seed+7919*k)%2147483647||k;   // a planet of the set keeps its own seed
      // the Wild world gives each planet its own settings
    // World Studio ranges: a Planet 2 / 3 radius range of its own sets its size, else Planet 1's size x the size difference
    const ownR=wc?wc.planet.radius_m:World3D.rangeOf(WORLD_CFG,k+1,'planet','radius_m',true)?World3D.rollCfg(WORLD_CFG,k+1,sd).planet.radius_m:0;
    const R=ownR>0?ownR:R0*(1+(k===1?.8:-.6)*C.size_mix_pct/100),T=R0+R+C.gap_m;
    const d=new THREE.Vector3(Math.cos(el)*Math.cos(az[k-1]),Math.sin(el),Math.cos(el)*Math.sin(az[k-1])),b=S0.dot(d);
    const D=-b+Math.sqrt(Math.max(0,b*b-S0.lengthSq()+T*T)),c=S0.clone().addScaledVector(d,D);
    const free=looks.filter(l=>!used.includes(l)),look=wc?wc.planet.looks[0]:(free.length?free:looks)[(world.seed*(k+3))%(free.length||looks.length)];used.push(look);
    // environment kit theme (envkits.js): the Planet 2 / 3 setting ('random' = one the planets before it don't use)
    const KC=CF.kits,theme=KC?KC[wc?'planet1':'planet'+(k+1)]:null,usedT=SYS.pl.map(p=>p.w.theme).filter(Boolean);
    const w=new World3D.World(scene,CF,{seed:sd,planet:k+1,sat:true,radius:R,look,theme,usedThemes:usedT,coverTris:wc?WILD.coverTris:0});
    SYS.pl.push({i:k,w,c,R,hp:C.planet_hp,max:C.planet_hp,dead:false,cracks:0,flash:0,imp:null,acc:0});}
  SYS.c0.set(0,0,0);SYS.pl.forEach(p=>SYS.c0.add(p.c));SYS.c0.multiplyScalar(1/SYS.pl.length);
  SYS.edgeR=Math.max(...SYS.pl.map(p=>p.c.distanceTo(SYS.c0)+p.R))+C.edge_m;
  // the haze and the far clip reach the other planets
  const ext=SYS.edgeR*2+200;cam.far=Math.max(cam.far,ext);cam.updateProjectionMatrix();
  if(scene.fog){scene.fog.near=Math.max(scene.fog.near,C.near_m);scene.fog.far=Math.max(scene.fog.far,ext);planetFog=[scene.fog.near,scene.fog.far];}
  SYS.pl.forEach(p=>{p.imp=sysImpostor(p);scene.add(p.imp);});
  sysLodSubjects();sysPlace();sysHud(true);}
// the horizon layer's stand-in: one low sphere in the planet's ground colour, inked
function sysImpostor(p){const pal=p.w.pal,g=new THREE.Group();
  const m=new THREE.Mesh(new THREE.IcosahedronGeometry(p.R,3),sysNB(new THREE.MeshToonMaterial({color:pal.ground[0],gradientMap:grad})));
  const ink2=new THREE.Mesh(m.geometry,sysNB(new THREE.MeshBasicMaterial({color:0x04050b,side:THREE.BackSide})));ink2.scale.setScalar(1.015);m.add(ink2);
  const cap=new THREE.Mesh(new THREE.IcosahedronGeometry(p.R*1.002,2),sysNB(new THREE.MeshToonMaterial({color:pal.deep,gradientMap:grad,transparent:true,opacity:.35})));
  g.add(m,cap);g.visible=false;g.name='pb_planet_impostor';return g;}

/* ---------------- efficiency layers: what each layer means for a planet / item / fighter (lod3d.js) */
function sysLodSubjects(){lodClear();
  SYS.pl.forEach((p,i)=>lodAdd({id:'planet'+i,kind:'planet',p,radius:p.R+2,occl:true,always:true,
    center:o=>sigToScene(p.c,o),apply:sysLodPlanet}));
  sysLodItems();
  if(typeof sides!=='undefined')sides.forEach(s=>s.team.forEach(f=>{if(f)lodAdd({id:'fighter',kind:'fighter',f,radius:1.2,occl:true,always:true,
    center:o=>o.copy(World3D.bendV(VA(f.x,f.y,f.z,.9))),apply:sysLodFighter});}));}
// the home planet's scenery: horizon culled (re-tested 1 / 6 of them per frame)
function sysLodItems(){lodClear('item');const C=SC();if(!C.cull_items)return;const w=world;
  for(const it of w.items){const h=Math.max(3,it.height||0,...(it.cols||[]).map(c=>c.h||0));
    lodAdd({id:'item',kind:'item',it,w,radius:h*.6+1,occl:true,stagger:6,center:o=>{const n=_ysv.copy(it.u).normalize();o.copy(n).multiplyScalar(w.R+(w.terrOn?w.hU(n):0)+h*.5);return o.applyQuaternion(w.Q).add(w.root.position);},apply:sysLodItem});}}
function sysLodItem(s){const it=s.it,m=it.mesh;if(s.w!==world)return;
  if(s.view==='out'||s.layer>=3){if(m.visible){m.visible=false;it._lh=1;}}
  else if(it._lh){it._lh=0;if(!it.dead)m.visible=true;}}
function sysLodPlanet(s){const p=s.p,w=p.w,home=w===world;
  if(p.dead){w.root.visible=false;p.imp.visible=false;return;}
  if(home){w.root.visible=true;p.imp.visible=false;sysPlanetParts(w,'full');return;}
  const L=s.layer,v=s.view;
  w.root.visible=v!=='out'&&L<3;p.imp.visible=v!=='out'&&L>=3;
  sysPlanetParts(w,L===0&&s.dist<SC().bubble_m?'full':L<=1?'near':'shell',p);}
/* what a planet shows: full = everything; near = scenery taller than 1.5 m on the half that faces the camera (re-tested every
   10th frame), no ground cover / clouds; shell = the ground and its buildings only */
function sysPlanetParts(w,mode,p){const facing=mode==='near';if(w._lodM===mode&&!(facing&&(LOD.frame+((p&&p.i)||0))%10===0))return;w._lodM=mode;
  let cv=null,cc=null;if(facing&&p){cc=sigToScene(p.c,new THREE.Vector3());cv=cam.position.clone().sub(cc).normalize();}
  for(const it of w.items){if(it.group==='buildings')continue;
    let show=mode==='full';if(facing)show=(it.height||2)>2.5&&_ysv.copy(it.u).normalize().applyQuaternion(w.Q).dot(cv)>-.05;
    if(!show){if(it.mesh.visible){it.mesh.visible=false;it._lf=1;}}else if(it._lf){it._lf=0;if(!it.dead&&!it._lh)it.mesh.visible=true;}}
  const all=mode==='full';(w.cover||[]).forEach(c=>{if(c.im)c.im.visible=all;});
  if(w.clouds)w.clouds.visible=all;
  w.marks.forEach(mk=>{if(mk.m)mk.m.visible=mode!=='shell';});}
// fighters: the real body near the camera and in the home well; a stand-in + marker far away, on another planet, or where
// the home planet's bend would stretch it (more than ~20 deg round the globe from the anchor)
function sysLodFighter(s){const f=s.f;if(!f.on){if(f.sx&&f.sx.prox)f.sx.prox.visible=false;return;}
  const sx=f.sx;let bend=0;if(PLANET&&world){bend=Math.hypot((f.x-W/2)*K-world.A.x,(f.y-H/2)*K-world.A.z)/world.R;}
  const you=f===sysPlayer(),foreign=!!(sx&&sx.well!==SYS.home);
  s.real=you||(s.layer<=1&&!foreign&&bend<.35);s.marker=!you&&(s.layer>=1||foreign);}

/* ---------------- placing the satellites + per frame (main.js frame, after the camera) */
function sysPlace(){if(!SYS.on)return;const w=world;
  SYS.pl.forEach(p=>{if(p.w===w){p.imp.visible=false;return;}const pos=sigToScene(p.c,new THREE.Vector3());
    p.w.root.position.copy(pos);p.w.root.quaternion.copy(w.Q);p.w.Q.copy(w.Q);p.imp.position.copy(pos);p.imp.quaternion.copy(w.Q);});
  lodOccluder={c:new THREE.Vector3(w.A.x,-w.R,w.A.z),r:w.R};}
function sysFrame(rdt){if(!SYS.on)return;if(training){sysTeardown();return;}
  const t0=performance.now();sysPlace();lodEval(cam,cam.position);
  SYS.pl.forEach(p=>{if(p.w.sky)p.w.sky.position.copy(cam.position);});   // the system's sky (the first planet's) follows the camera
  // satellites' own animations (debris, water, clouds, regrow) at their layer's rate
  SYS.pl.forEach(p=>{if(p.w===world||p.dead)return;p.acc+=rdt;const s=LOD.subs.find(q=>q.p===p);if(s&&lodDue(s)){p.w.update(p.acc,null,null);p.acc=0;}else if(!s||lodRate(s.layer,s.view)===0)p.acc=0;
    if(p.flash>0)p.flash=Math.max(0,p.flash-rdt);});
  sysFighterDraw(rdt);sysChunks(rdt);sysMarkers();sysHud(false);sysLeapAim();
  SYS.ms+=performance.now()-t0;SYS.msN=(SYS.msN||0)+1;}

/* ---------------- fighters: the stand-in body, the long-range marker, altitude stretch */
function sysProxy(f){const g=new THREE.Group(),col=f.k.col||0x8a90b0,acc=f.k.fx||0xffffff;
  const tm=c=>sysNB(new THREE.MeshToonMaterial({color:c,gradientMap:grad})),im=sysNB(new THREE.MeshBasicMaterial({color:0x04050b,side:THREE.BackSide}));
  const part=(geo,c,y,s)=>{const m=new THREE.Mesh(geo,tm(c));m.position.y=y;const k=new THREE.Mesh(geo,im);k.scale.setScalar(s||1.18);m.add(k);g.add(m);return m;};
  part(new THREE.CylinderGeometry(.26,.2,1.0,8),col,1.0);part(new THREE.SphereGeometry(.21,10,8),col,1.66);part(new THREE.CylinderGeometry(.11,.09,.7,6),col,.35,1.3);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.85,1.15,28),sysNB(new THREE.MeshBasicMaterial({color:acc,transparent:true,opacity:.9,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide})));
  ring.renderOrder=20;ring.position.y=.95;g.userData.ring=ring;g.add(ring);g.visible=false;scene.add(g);return g;}
function sysFighterDraw(rdt){const you=sysPlayer();
  for(const s of LOD.subs){if(s.kind!=='fighter')continue;const f=s.f;if(!f.on||f.phantom){if(f.sx&&f.sx.prox)f.sx.prox.visible=false;continue;}
    if(!f.sx)continue;const vis=!f.ko&&f.gone<=0&&s.view!=='out';
    // altitude stretch: the bend widens things by (R + height) / R; the body is narrowed by the same (the camera's own fighter is
    // always near the anchor, where this is exact)
    if(PLANET&&world&&f.g){const hy=Math.max(0,f.g.position.y),k=world.R/(world.R+hy);f.g.scale.set(k,1,k);}
    const real=s.real!==false;if(!real){f.g.visible=false;if(f.sh)f.sh.visible=false;if(f.aline)f.aline.visible=false;}
    if(!f.sx.prox)f.sx.prox=sysProxy(f);const g=f.sx.prox;g.visible=vis&&(!real||s.marker);
    if(!g.visible)continue;
    const P=sysPos(f),pos=sigToScene(P,new THREE.Vector3()),pl=SYS.pl[f.sx.well]||sysHomeP(),up=P.clone().sub(pl.c).normalize().applyQuaternion(world.Q);
    g.position.copy(pos);g.quaternion.setFromUnitVectors(S_UP,up);g.children.forEach(c=>{if(c!==g.userData.ring)c.visible=!real;});
    // marker ring: faces the camera, kept readable (min size on screen), flashes white on a hit
    const ring=g.userData.ring,d=pos.distanceTo(cam.position),sz=Math.max(1,d*.022);ring.visible=s.marker||!real;
    ring.scale.setScalar(sz*(f.flashT>0?1.5:1));ring.material.color.setHex(f.flashT>0?0xffffff:(f.k.fx||0xffffff));
    ring.quaternion.copy(g.quaternion).invert().multiply(cam.quaternion);}}

/* ---------------- per tick (main.js simTick, before the fighters) */
function sysState(f){if(f.sx)return f.sx;const P=chartToSig(f.x,f.y,f.z);
  f.sx={P,V:new THREE.Vector3(),well:sysWell(P,null),space:false,path:null,cx:f.x,cy:f.y,cz:f.z,grounded:true,seekAt:0,leapCd:0,prox:null};
  if(!LOD.subs.some(s=>s.f===f))lodAdd({id:'fighter',kind:'fighter',f,radius:1.2,occl:true,always:true,center:o=>o.copy(World3D.bendV(VA(f.x,f.y,f.z,.9))),apply:sysLodFighter});
  return f.sx;}
function sysTick(){if(!sysActive())return;const C=SC(),[a,b]=onField();
  for(const f of [a,b]){if(!f||!f.on||f.phantom)continue;const s=sysState(f);if(!s.space){s.P=chartToSig(f.x,f.y,f.z);}s.well=sysWell(s.P,s.well);}
  // your well = the home planet
  // (Daniel 2026-12-27) no switch point half way: the home planet changes only once you are close to the new one and the camera's
  // up has already eased round to it (sysUpStep), so the re-charting is invisible; at most one per 1.5 s
  if(a&&a.on&&!a.phantom&&a.sx&&a.sx.well>=0&&a.sx.well!==SYS.home&&(SYS.pl[SYS.home].dead||((tick>=(SYS.hoT||0)&&sysUpAligned(a,a.sx.well))||(a.sx.space&&a.sx.grounded))))sysHandover(a.sx.well);
  const SA=sysSpaceAlt();
  for(const f of [a,b]){if(!f||!f.on||f.phantom||!f.sx)continue;const s=f.sx,alt=sysAlt(s.P,s.well);
    const want=!!s.path||s.well!==SYS.home||alt>SA||(s.space&&alt>SA-5&&!s.grounded);
    if(want&&!s.space)sysEnter(f);else if(!want&&s.space&&(f!==a||sysUpAligned(a,SYS.home)))sysLeave(f);   // yours: back to walking once the camera is upright
    if(f.ko&&s.space)sysStep(f,0,0,0);}}   // a K.O.'d fighter in space still falls (updFighter skips it)
function sysEnter(f){const s=f.sx;s.space=true;s.P=chartToSig(f.x,f.y,f.z);s.V.add(chartVelToSig(f,f.vx||0,f.vy||0,f.vz||0));f.vx=f.vy=f.vz=0;
  s.cx=f.x;s.cy=f.y;s.cz=f.z;s.grounded=false;}
function sysLeave(f){const s=f.sx;s.space=false;const c=sigToChart(s.P);f.x=c[0];f.y=c[1];f.z=Math.max(0,c[2]);const v=sigVelToChart(s.P,s.V);
  f.vx=v[0];f.vy=v[1];f.vz=canFly(f)&&f.stun<=0?0:v[2];if(f.z<=.5)f.vz=0;s.V.set(0,0,0);f.tgP=null;f.lx=f.x;f.ly=f.y;f.lpos=null;}
// fighter.js updFighter: true = this fighter moved in space this tick (its walking / altitude / slide are skipped)
function sysMove(f,mx,my,drift){if(!sysActive()||!f.sx||!f.sx.space)return false;sysStep(f,mx,my,drift);return true;}
// an AI opponent far away (another planet / out in space) only travels: no attacks across the system
function sysNoAttack(f){return sysActive()&&!!f.sx&&(f.sx.well!==SYS.home||!!f.sx.path);}
function sysStep(f,mx,my,drift){const s=f.sx,C=SC(),you=sysPlayer(),mine=f===you&&level!=='watch';
  // moves made this tick by other code (blinks, move3d, ult leaps, tag-ins) are adopted; a planet leap in flight ignores
  // everything but a hit (the AI's own steps / snaps would cut it short)
  const leaping=!!(s.path&&!s.path.line),far=!mine&&s.well!==SYS.home;   // the AI on another planet moves only by sysSeek (its chart steps aim at nonsense)
  if((leaping||far)&&f.stun<=0){f.snap=null;f.x=s.cx;f.y=s.cy;f.z=s.cz;}
  if(Math.abs(f.x-s.cx)+Math.abs(f.y-s.cy)+Math.abs(f.z-s.cz)>.5){s.P=chartToSig(f.x,f.y,f.z);s.path=null;}
  // knockback / launches / spikes from the chart sim = S velocity; a hit knocks you out of a leap
  if(f.vx||f.vy||f.vz){s.V.add(chartVelToSig(f,f.vx,f.vy,f.vz));f.vx=f.vy=f.vz=0;if(f.stun>0)s.path=null;}
  // a snap (dash / dodge / blink) = a short straight dash in space
  if(f.snap){const sn=f.snap,T=chartToSig(sn.tx,sn.ty,sn.tz!=null?sn.tz:f.z),L=T.distanceTo(s.P);
    if(L>.05)s.path={line:true,A:s.P.clone(),B:T,t:0,d:Math.max(.06,L/K/Math.max(600,sn.v||2400)),pl:s.well};f.snap=null;}
  const pl=SYS.pl[s.well]||sysHomeP(),up=_ysv.copy(s.P).sub(pl.c).normalize(),dt=DT;
  if(s.path){const p=s.path;p.t=Math.min(1,p.t+dt/p.d);const u=p.line?p.t:p.t*p.t*(3-2*p.t),q=1-u;
    const prev=s.P.clone();
    if(p.line)s.P.lerpVectors(p.A,p.B,u);else{s.P.set(0,0,0).addScaledVector(p.A,q*q*q).addScaledVector(p.c1,3*q*q*u).addScaledVector(p.c2,3*q*u*u).addScaledVector(p.B,u*u*u);}
    s.V.copy(s.P).sub(prev).multiplyScalar(1/dt);
    if(p.t>=1){s.path=null;if(!p.line){s.V.set(0,0,0);sysLand(f,p.pl);}else s.V.multiplyScalar(.15);}}
  else{
    const flyer=canFly(f)&&f.stun<=0&&!f.ko,g=GRAV.gravity*K*C.space_gravity_pct/100;
    if(!flyer)s.V.addScaledVector(up,-g*dt);
    const spd=f.k.speed*K*C.space_speed_pct/100*(f.spdMul||1);
    if(f.ko||f.stun>0){}
    else if(mine){   // your input: camera-relative, R / F = up / down
      // (Daniel 2026-12-27) the keys follow the camera as you see it: WASD along its ground, R / F along its up (sysUpStep), so
      // nothing reverses when another planet's gravity takes over
      const cu=SCAM.U||up;let dir=null;if(mx||my){dir=chartVelToSig(f,mx*100,my*100,0).applyQuaternion(SCAM.Cq);dir.addScaledVector(cu,-dir.dot(cu));if(dir.lengthSq()>1e-6)dir.normalize();else dir=null;}
      if(flyer){const tv=new THREE.Vector3();if(dir)tv.addScaledVector(dir,spd);if(keys.KeyR)tv.addScaledVector(cu,spd*.8);if(keys.KeyF)tv.addScaledVector(cu,-spd*.8);
        s.V.lerp(tv,1-Math.exp(-5*dt));}
      else if(dir){if(s.grounded){const ws=f.k.speed*K*(f.spdMul||1),vn=s.V.dot(up);_ysw.copy(dir).addScaledVector(up,-dir.dot(up));if(_ysw.lengthSq()>1e-6)_ysw.normalize();s.V.addScaledVector(up,-vn).lerp(_ysw.multiplyScalar(ws),1-Math.exp(-12*dt)).addScaledVector(up,vn);}else s.V.addScaledVector(dir,7*dt);}}   // standing on a planet: walk; in the air: a little air control
    else sysSeek(f,flyer,spd);
    sysEdge(f,mine);
    s.P.addScaledVector(s.V,dt);}
  // its planet's ground (with mountains) stops it
  {const pl2=SYS.pl[s.well]||pl,n=_ysw.copy(s.P).sub(pl2.c),d=n.length();n.multiplyScalar(1/(d||1));const gr=pl2.R+sysGroundH(s.well,n);
    if(d<gr&&!(s.path&&!s.path.line)){s.P.copy(pl2.c).addScaledVector(n,gr);const vn=s.V.dot(n);if(vn<0){if(vn<-25&&f.stun>0&&s.well===SYS.home)groundSplat(f);s.V.addScaledVector(n,-vn);}
      s.V.multiplyScalar(Math.exp(-9*dt));if(!s.grounded&&s.well!==SYS.home)sysLandFx(f,s.well,Math.min(1.4,-vn/30));s.grounded=true;}
    else s.grounded=d<gr+.08;}
  const c=sigToChart(s.P);f.x=c[0];f.y=c[1];f.z=c[2];s.cx=f.x;s.cy=f.y;s.cz=f.z;}
// AI out in space / on another planet: come to the player (flyers fly, everyone else leaps from the ground)
function sysSeek(f,flyer,spd){const s=f.sx,C=SC(),you=sysPlayer();if(!you||you.ko||f.dummy)return;
  const T=sysPos(you),d=T.distanceTo(s.P);
  if(flyer){const tv=new THREE.Vector3();if(d>4){tv.copy(T).sub(s.P).normalize().multiplyScalar(Math.min(spd,d*2));}s.V.lerp(tv,1-Math.exp(-3*DT));return;}
  if(!s.grounded||d<C.seek_m*.5)return;
  if(!s.seekAt)s.seekAt=tick+ms2t(rnd(300,Math.max(300,C.seek_delay_s*1000)));
  if(tick>=s.seekAt&&tick>=s.leapCd){s.seekAt=0;sysLeap(f,sysLandingSpot(you,s.P),null);}}
// where to land near fighter t, coming from P: on t's planet, 7 m short of t (toward P)
function sysLandingSpot(t,P){const T=sysPos(t),wi=t.sx?t.sx.well:SYS.home,pl=SYS.pl[wi]||sysHomeP(),n=T.clone().sub(pl.c).normalize();
  const tan=P.clone().sub(pl.c);tan.addScaledVector(n,-tan.dot(n));if(tan.lengthSq()>1e-6)tan.normalize();
  const u=n.clone().addScaledVector(tan,7/pl.R).normalize();return {P:pl.c.clone().addScaledVector(u,pl.R+sysGroundH(wi,u)),pl:wi};}
// the soft edge of the system: past it, outward speed is damped and a gentle pull turns you back (yours only)
function sysEdge(f,mine){const s=f.sx,C=SC(),o=_ysw.copy(s.P).sub(SYS.c0),d=o.length(),over=d-SYS.edgeR;if(over<=0)return;o.multiplyScalar(1/d);
  const out=s.V.dot(o);if(out>0)s.V.addScaledVector(o,-out*(1-Math.exp(-2.5*DT)));s.V.addScaledVector(o,-Math.min(40,C.edge_pull*over/10)*DT);
  if(mine&&tick-SYS.lastEdge>ms2t(4000)){SYS.lastEdge=tick;callout('EDGE OF THE SYSTEM','Space thickens: turning you back','#9fe0ff',.6,true);}}

/* ---------------- planet leap (V; the AI too) */
// T = {P (S point on a planet), pl (planet index)}
function sysLeap(f,T,label){const s=sysState(f),C=SC();if(!T||!T.P)return false;if(!s.space)sysEnter(f);
  const A=s.P.clone(),L=A.distanceTo(T.P);if(L<3)return false;const pa=SYS.pl[s.well]||sysHomeP(),pb=SYS.pl[T.pl];
  const nA=A.clone().sub(pa.c).normalize(),nB=T.P.clone().sub(pb.c).normalize(),H=Math.min(L*.42,160);
  s.path={A,B:T.P.clone(),c1:A.clone().addScaledVector(nA,H),c2:T.P.clone().addScaledVector(nB,H*.8),t:0,d:clamp(L/Math.max(5,C.leap_speed),.6,7),pl:T.pl};
  s.leapCd=tick+ms2t(C.leap_cd_ms);s.grounded=false;if(f.act)endAct(f);f.snap=null;
  SND.jump(f,true);FXF=f;fx_ring(f.x,f.y,f.k.fx,3,.3,.2);fx_dust(f.x,f.y,8);shake=Math.max(shake,.3);
  if(label&&f===sysPlayer())callout('PLANET LEAP',label,'#9fe0ff',.5,true);return true;}
function sysLand(f,i){const s=f.sx;s.grounded=true;sysLandFx(f,i,1);}
function sysLandFx(f,i,k){if(!(k>.15))return;const p=SYS.pl[i];if(!p||p.dead)return;const n=f.sx.P.clone().sub(p.c).normalize();
  if(p.w===world){SND.land(f,k>.6);fx_dust(f.x,f.y,Math.round(4+k*6));if(k>.6){impactEvent('landing',f.x,f.y,0,0,Math.min(1.6,k));planetCrater(f.x,f.y,.8*k);}}
  else if(k>.6)p.w.crater(n,.8*k);}
// V held = aiming; let go after leap_charge_ms = leap. Aim = the camera centre's ray onto a planet, else toward the opponent.
function sysLeapPress(f){if(!sysActive()||!SC().leap){deny('KeyV');return;}if(!SYS.leapHold)SYS.leapHold=performance.now();}
function sysLeapRelease(){const t0=SYS.leapHold;SYS.leapHold=0;const f=sysPlayer();if(!t0||!f||!sysActive())return;
  const C=SC(),s=sysState(f);
  if(performance.now()-t0<C.leap_charge_ms||f.ko||f.stun>0||f.gone>0||tick<s.leapCd||(f.act&&actLocked(f))){deny('KeyV');return;}
  const aim=sysAimPlanet()||(typeof wildLeapAim==='function'?wildLeapAim():null);if(aim){sysLeap(f,aim,'To '+(aim.pl===SYS.home?'the far side':(SYS.pl[aim.pl].name?'':'the ')+sysName(aim.pl)));return;}
  // open space: toward your T target only (Daniel 2026-12-27: no auto targeting); nothing locked = no leap
  const e=typeof aimOf==='function'?aimOf(f):enemyOf(f);if(e&&e.on&&!e.ko&&!e.phantom&&!e.creature){sysLeap(f,sysLandingSpot(e,sysPos(f)),'Seeking '+e.k.name);return;}
  deny('KeyV');}
// the camera centre's ray onto a planet (S): {P, pl} or null (too close to you = null)
function sysAimPlanet(){const f=sysPlayer();if(!f)return null;const O=sceneToSig(cam.position),D=new THREE.Vector3(0,0,-1).applyQuaternion(cam.quaternion);
  _ysq.copy(world.Q).invert();D.applyQuaternion(_ysq);const me=sysPos(f);let best=null;
  SYS.pl.forEach((p,i)=>{if(p.dead)return;const oc=O.clone().sub(p.c),b=oc.dot(D),c=oc.lengthSq()-p.R*p.R,h=b*b-c;if(h<0)return;const t=-b-Math.sqrt(h);if(t<0)return;
    const P=O.clone().addScaledVector(D,t);if(P.distanceTo(me)<20)return;if(!best||t<best.t){const u=P.clone().sub(p.c).normalize();best={t,pl:i,P:p.c.clone().addScaledVector(u,p.R+sysGroundH(i,u))};}});
  return best;}
function sysName(i){const p=SYS.pl[i];return p?(p.name||p.w.lookName+' planet'):'planet';}

/* ---------------- handover: another planet's gravity takes your fighter */
function sysHandover(j,cut){const h=SYS.home,Ph=SYS.pl[h],Pj=SYS.pl[j];if(!Pj||j===h)return;const wh=Ph.w,wj=Pj.w,C=SC(),you=sysPlayer();
  const list=[];sides.forEach(sd=>sd.team.forEach(f=>{if(f&&f.on&&!f.phantom)list.push(f);}));
  const keep=list.map(f=>({f,P:sysPos(f),V:f.sx&&f.sx.space?f.sx.V.clone():chartVelToSig(f,f.vx||0,f.vy||0,f.vz||0)}));
  const youP=you?sysPos(you):null;
  if(typeof sightClear==='function')sightClear();shots.forEach(s=>scene.remove(s.m));shots.length=0;
  // the new home's roll: your "up" on it points straight up, headings kept as well as can be
  const Pp=youP||keep[0].P,nS=Pp.clone().sub(Pj.c).normalize().applyQuaternion(wh.Q),Rm=new THREE.Quaternion().setFromUnitVectors(nS,S_UP);
  const Ax=you?(you.x-W/2)*K:wh.A.x,Az=you?(you.y-H/2)*K:wh.A.z;
  SYS.hoT=tick+ms2t(1500);wh.sat=true;wj.sat=false;wj.Q.copy(Rm.multiply(wh.Q));wj.A.set(Ax,0,Az);world=wj;SYS.home=j;wj._place();if(typeof worldGravity==='function')worldGravity(j);
  planetSolids=null;planetSightC=null;scene.background=new THREE.Color(SYS.pl[0].w.pal.sky[1]);
  for(const k of keep){const f=k.f,c=sigToChart(k.P);f.x=c[0];f.y=c[1];f.z=c[2];f.lx=f.x;f.ly=f.y;f.tgP=null;f.trL=null;f.lpos=null;f.snap=null;
    const s=sysState(f);s.P.copy(k.P);s.cx=f.x;s.cy=f.y;s.cz=f.z;s.well=sysWell(k.P,s.well);
    if(s.space)s.V.copy(k.V);else{const v=sigVelToChart(k.P,k.V);f.vx=v[0];f.vy=v[1];f.vz=v[2];}
    if(typeof fxClear==='function'&&f.fx3)fxClear(f);}
  sysLodSubjects();sysPlace();
  if(typeof planetWrapped!=='undefined')planetWrapped=true;
  SCAM.reb=!cut;if(cut)sysCamCut();   // sysCamPost carries the camera over as it was (a teleport = a cut)
  if(you)callout('GRAVITY SHIFT','Now on the '+sysName(j),'#9fe0ff',.5,true);}
/* ---------------- the camera between planets (Daniel 2026-12-27) ----------------
   "Keep the camera on the third person of the character. The only shifts ... when the character gets closer to a planet, the
   camera should rotate very steadily, very gradually ... don't just do this thing where I cross a halfway line in space and all
   of a sudden the entire camera flips 180." camera.js frames your fighter as always (in the home planet's chart); sysCamPost
   then turns that finished pose about your fighter:
   - UP (SCAM.T, eased into SCAM.U): on / near a planet = straight up off it. Out in space it is HELD: nothing turns while you
     travel. Nearing a planet it turns toward that planet's up by distance: r = your height over the nearest planet / (that +
     your height over the next nearest); r >= UP_R1 = no turn yet, r <= UP_R0 = fully upright for it. It only ever closes the
     gap (flying back out keeps the turn you have), so it never swings back and forth. Eased in time on top (handover_ms =
     softness).
   - Cq (system space): the turn from the chart's up at you to U, one quaternion moved by small steps every frame (never re-made
     from scratch, so no spin when the new planet's up is opposite the old one's). Your keys in space go through it too.
   - The home planet changes only once U is upright for the new one (sysUpAligned): the camera is carried over that handover
     exactly (SCAM.reb), and once you are back out of space any turn left about the up goes into camera.js's heading (orb.h), so
     the normal camera is untouched on the ground.
   - Height stretch: the planet bend widens anything high over the ground by (R + height) / R; the camera's offset from you is
     drawn without it, so it stays the same distance from you however high you fly (any planet, system or not). */
const SCAM={U:null,T:null,ref:-1,wp:1,Cq:new THREE.Quaternion(),reb:false,lastQ:null};
const UP_R0=.16,UP_R1=.6,UP_TOL=Math.cos(1.5*Math.PI/180);
// space starts here: never above the chart's flight ceiling (ZMAX), or a flyer is stuck under it and never reaches space
function sysSpaceAlt(){return Math.min(SC().space_alt_m,ZMAX*K-6);}
function sysCamCut(){SCAM.U=null;SCAM.T=null;SCAM.ref=-1;SCAM.wp=1;SCAM.Cq.identity();SCAM.reb=false;SCAM.lastQ=null;}
function sysUpW(r){const t=clamp((UP_R1-r)/(UP_R1-UP_R0),0,1);return t*t*t*(t*(t*6-15)+10);}
// your camera is upright for planet i
function sysUpAligned(f,i){if(!SCAM.U||!SYS.pl[i])return false;const n=sysPos(f).sub(SYS.pl[i].c).normalize();return SCAM.U.dot(n)>=UP_TOL;}
// turn unit vector v toward t by ang (rad); opposite = over axis ax
const _uq=new THREE.Quaternion(),_ua=new THREE.Vector3();
function sysTurnV(v,t,ang,ax){const a=v.angleTo(t);if(ang>=a-1e-9)return v.copy(t);if(ang<=0)return v;
  _ua.crossVectors(v,t);if(_ua.lengthSq()<1e-10){_ua.copy(ax).addScaledVector(v,-ax.dot(v));if(_ua.lengthSq()<1e-10)_ua.set(1,0,0).addScaledVector(v,-v.x);}
  return v.applyQuaternion(_uq.setFromAxisAngle(_ua.normalize(),ang)).normalize();}
function sysUpStep(you,rdt,right,camUp){const s=you.sx,P=sysPos(you);
  let i=-1,a1=1e9,a2=1e9;SYS.pl.forEach((p,k)=>{if(p.dead)return;const a=Math.max(0,sysAlt(P,k));if(a<a1){a2=a1;a1=a;i=k;}else if(a<a2)a2=a;});
  if(i<0)return;
  const r=a2<1e8?a1/Math.max(1e-6,a1+a2):0,w=sysUpW(r),n=P.clone().sub(SYS.pl[i].c).normalize();
  const walk=!(s&&s.space),nh=camUp.clone();   // walking: the up camera.js frames with (the anchor's, scene +Y)
  if(!SCAM.T){SCAM.T=(walk?nh:n).clone();SCAM.U=SCAM.T.clone();SCAM.ref=walk?SYS.home:i;SCAM.wp=walk?1:w;}
  if(walk){SCAM.T.copy(nh);SCAM.ref=SYS.home;SCAM.wp=1;}   // walking / normal flight: upright on the home planet
  else{if(i!==SCAM.ref){SCAM.ref=i;SCAM.wp=w;}
    if(w>=1)SCAM.T.copy(n);
    else if(w>SCAM.wp)sysTurnV(SCAM.T,n,SCAM.T.angleTo(n)*(w-SCAM.wp)/(1-SCAM.wp),right);   // closes the gap as you near it, never reopens it
    SCAM.wp=w;}
  // eased in time: handover_ms = softness; quicker once you stand on the planet
  const C=SC(),gr=!!(s&&s.space&&s.grounded),tau=Math.max(.05,(C.handover_ms||900)/4000)*(gr?.3:1),cap=(gr?120:75)*Math.PI/180;
  const a=SCAM.U.angleTo(SCAM.T);if(a<.002||(walk&&a<.035))SCAM.U.copy(SCAM.T);else sysTurnV(SCAM.U,SCAM.T,Math.min(a*(1-Math.exp(-rdt/tau)),cap*rdt),right);}   // walking: exactly upright (only a left-over from space is eased)
// main.js frame, right after camStep: the finished third-person pose, kept the same distance from you at any height and turned
// to the eased up between planets
const _cqS=new THREE.Quaternion(),_cqI=new THREE.Quaternion(),_cv1=new THREE.Vector3(),_cv2=new THREE.Vector3();
function sysCamPost(rdt){if(!PLANET||!world)return;const you=sysPlayer();if(!you)return;
  const O=_cv1.set(world.A.x,-world.R,world.A.z),Pv=World3D.bendV(VA(you.x,you.y,you.z,1.1)),R=world.R;
  // height stretch: the tangential part of the camera's offset from you, without the bend's (R + height) / R
  const alt=Math.max(0,(you.sx&&you.sx.space?sysAlt(you.sx.P,SYS.home):you.z*K));let moved=false;
  if(alt>.5){const o=cam.position.clone().sub(Pv),up=Pv.clone().sub(O).normalize(),yC=Math.max(0,cam.position.distanceTo(O)-R),k=(R+Math.max(0,yC-alt))/(R+yC);
    if(k<.999){const d0=Pv.clone().sub(cam.position).normalize(),orad=up.clone().multiplyScalar(o.dot(up));
      cam.position.copy(Pv).add(orad).addScaledVector(o.sub(orad),k);
      cam.quaternion.premultiply(_uq.setFromUnitVectors(d0,_cv2.copy(Pv).sub(cam.position).normalize()));moved=true;}}
  if(sysActive()){const s=you.sx,iq=_cqI.copy(world.Q).invert(),raw=iq.clone().multiply(cam.quaternion);
    const right=new THREE.Vector3(1,0,0).applyQuaternion(raw),Hs=new THREE.Vector3(0,1,0).applyQuaternion(iq);   // Hs: the up camera.js framed with, in S
    sysUpStep(you,rdt,right,Hs);
    if(SCAM.reb){SCAM.reb=false;if(SCAM.lastQ)SCAM.Cq.copy(SCAM.lastQ).multiply(raw.clone().invert()).normalize();}   // the handover: carry the camera over as it was
    // follow U, at most 90 deg/s (a handover's small left-over offset is absorbed smoothly, never as a jolt)
    const E=Hs.clone().applyQuaternion(SCAM.Cq),ea=E.angleTo(SCAM.U);
    if(ea>1e-7){_uq.setFromUnitVectors(E,SCAM.U);const mx=Math.PI/2*rdt;if(ea>mx)_uq.slerp(_cqI.identity(),1-mx/ea);SCAM.Cq.premultiply(_uq).normalize();}
    iq.copy(world.Q).invert();const Ef=Hs.clone().applyQuaternion(SCAM.Cq);
    // locked on (T) while turned: camera.js aims the heading in the chart, which the turn would throw off, so the turn itself eases
    // round the up onto the target (like camera.js: none within 1.2 m, softer up to 3.7 m, at most 90 deg/s on top of camera.js's own turn); kept in Cq, so the keys follow
    const lk=typeof lockTarget==='function'?lockTarget():null;
    if(lk&&lk.on&&Math.abs(SCAM.Cq.w)<.9999999){const Tp=sysPos(lk).sub(sysPos(you)),fw=new THREE.Vector3(0,0,-1).applyQuaternion(raw).applyQuaternion(SCAM.Cq);
      Tp.addScaledVector(Ef,-Tp.dot(Ef));fw.addScaledVector(Ef,-fw.dot(Ef));const hz=Tp.length();
      if(hz>1.2&&fw.lengthSq()>1e-6){fw.normalize();Tp.normalize();const psi=Math.atan2(Ef.dot(new THREE.Vector3().crossVectors(fw,Tp)),fw.dot(Tp)),near=Math.min(1,(hz-1.2)/2.5),
        mx=90*Math.PI/180*rdt*(.25+.75*near),st=Math.max(-mx,Math.min(mx,psi*(1-Math.exp(-3*rdt))));
        if(Math.abs(st)>1e-6)SCAM.Cq.premultiply(_uq.setFromAxisAngle(Ef,st)).normalize();}}
    if(Math.abs(SCAM.Cq.w)<.9999999){const Cs=_cqS.copy(world.Q).multiply(SCAM.Cq).multiply(iq);
      cam.position.sub(Pv).applyQuaternion(Cs).add(Pv);cam.quaternion.premultiply(Cs);moved=true;
      // back out of space and upright again: the turn left about the up becomes camera.js's heading (same view next frame)
      if(!(s&&s.space)&&Ef.angleTo(Hs)<1e-3&&typeof orb!=='undefined'&&orb.h!=null){
        const t=_cv2.set(1,0,0).addScaledVector(Hs,-Hs.x);if(t.lengthSq()<1e-6)t.set(0,0,1).addScaledVector(Hs,-Hs.z);t.normalize();
        const t2=t.clone().applyQuaternion(SCAM.Cq);t2.addScaledVector(Hs,-t2.dot(Hs));
        const phi=Math.atan2(Hs.dot(new THREE.Vector3().crossVectors(t,t2)),t.dot(t2));orb.h=camAng(orb.h-phi);SCAM.Cq.identity();}}
    SCAM.lastQ=iq.clone().multiply(cam.quaternion);}
  if(moved){cam.updateMatrixWorld();if(typeof camOffscreen==='function')camOffscreen(you);}}

/* ---------------- planet HP, cracks, shattering */
const sysWellOf=f=>f&&f.sx?f.sx.well:SYS.home;
function sysAtGround(f){return f.sx&&f.sx.space?f.sx.grounded:f.z*K<3.5;}
// combat.js damage(): a landed hit at the ground passes part of its damage to the planet under the target
function sysHitDamage(a,t,dm,wv){if(!sysActive()||!a||!t)return;const C=SC(),k=a.act&&a.act.kind;
  const pct=k==='ult'?C.ult_pct:a.act&&a.act.name==='parry_counter'?C.counter_pct:wv>=3?C.slam_pct:0;if(!pct)return;
  const spike=t.vz<-1500&&t.stun>0;if(!sysAtGround(t)&&!spike)return;sysDamagePlanet(sysWellOf(t),dm*pct/100,t);}
function sysSplat(f){if(sysActive())sysDamagePlanet(sysWellOf(f),SC().splat_dmg,f);}
function sysKo(f){if(sysActive())sysDamagePlanet(sysWellOf(f),SC().ko_dmg,f);}
function sysDamagePlanet(i,amt,f){const p=SYS.pl[i],C=SC();if(!p||p.dead||!(amt>0))return;const alive=SYS.pl.filter(q=>!q.dead).length;
  p.hp-=amt;p.flash=.35;
  if(p.hp<=0){if(C.last_safe&&alive<=1){p.hp=1;return;}sysShatter(i,f);return;}
  const st=p.hp/p.max<1/3?2:p.hp/p.max<2/3?1:0;
  if(st>p.cracks){p.cracks=st;shake=Math.max(shake,.9);
    if(f){const n=sysPos(f).sub(p.c).normalize();p.w.crater(n,3+st*2);p.w.scorch(n,5+st*2.5);if(p.w===world)impactEvent('heavy',f.x,f.y,0,0,1.6,0xff7a3a);}
    callout(st>1?'PLANET BREAKING UP':'PLANET CRACKING',sysName(i)+' · '+Math.round(p.hp/p.max*100)+'%','#ff9a5a',.8,true);}}
function sysShatter(i,cause){const p=SYS.pl[i],C=SC();p.dead=true;p.hp=0;const wasHome=i===SYS.home;
  // everyone in its gravity is thrown off into space
  sides.forEach(sd=>sd.team.forEach(f=>{if(!f||!f.on||f.phantom)return;const s=sysState(f);if(!s.space)s.P=chartToSig(f.x,f.y,f.z);
    if(s.well!==i&&s.P.distanceTo(p.c)>p.R*1.6)return;if(!s.space)sysEnter(f);s.path=null;
    const n=s.P.clone().sub(p.c).normalize();s.V.addScaledVector(n,rnd(14,22)).add(new THREE.Vector3(rnd(-4,4),rnd(-4,4),rnd(-4,4)));f.stun=Math.max(f.stun,ms2t(900));f.stunKind='air';
    s.well=sysWell(s.P,null);}));
  // chunks + flash (S, drawn unbent)
  const pal=p.w.pal,cols=[pal.ground[0],pal.ground[1],pal.rock[0],pal.deep];
  for(let k=0;k<34;k++){const r=p.R*rnd(.07,.22),geo=new THREE.IcosahedronGeometry(r,0),m=new THREE.Mesh(geo,sysNB(new THREE.MeshToonMaterial({color:cols[k%4],gradientMap:grad})));
    const ink2=new THREE.Mesh(geo,sysNB(new THREE.MeshBasicMaterial({color:0x04050b,side:THREE.BackSide})));ink2.scale.setScalar(1.08);m.add(ink2);
    const n=new THREE.Vector3(rnd(-1,1),rnd(-1,1),rnd(-1,1)).normalize();scene.add(m);
    SYS.chunks.push({m,P:p.c.clone().addScaledVector(n,p.R*rnd(.2,.85)),V:n.multiplyScalar(rnd(6,30)),s:new THREE.Vector3(rnd(-2,2),rnd(-2,2),rnd(-2,2)),t:0,life:rnd(9,15)});}
  {const m=new THREE.Mesh(new THREE.SphereGeometry(p.R,24,16),sysNB(new THREE.MeshBasicMaterial({color:0xffe0b0,transparent:true,opacity:.9,depthWrite:false,blending:THREE.AdditiveBlending})));
    scene.add(m);SYS.chunks.push({m,P:p.c.clone(),V:new THREE.Vector3(),s:null,t:0,life:1.1,boom:p.R});}
  p.w.root.visible=false;p.imp.visible=false;shake=Math.max(shake,1.3);flash(.5);hitstopMs=Math.max(hitstopMs,200);
  callout('PLANET DESTROYED',sysName(i)+' is gone for this match','#ff7a5a',1.2);
  if(wasHome){const you=sysPlayer();if(you&&you.sx){const j=sysWell(you.sx.P,null);if(j>=0)sysHandover(j);}}}
function sysChunks(rdt){for(let i=SYS.chunks.length-1;i>=0;i--){const c=SYS.chunks[i];c.t+=rdt;c.P.addScaledVector(c.V,rdt);c.V.multiplyScalar(Math.exp(-.15*rdt));
    sigToScene(c.P,c.m.position);c.m.quaternion.copy(world.Q);
    if(c.boom){const u=c.t/c.life;c.m.scale.setScalar(1+u*1.4);c.m.material.opacity=.9*(1-u);}
    else{c.m.rotation.x+=c.s.x*rdt;c.m.rotation.y+=c.s.y*rdt;if(c.t>c.life-1)c.m.scale.setScalar(Math.max(.01,c.life-c.t));}
    if(c.t>=c.life){scene.remove(c.m);c.m.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose();});SYS.chunks.splice(i,1);}}}

/* ---------------- HUD: planet HP, far opponent marker + distance, leap reticle, layer readout */
function sysHud(build){if(build&&!SYS.el){const root=document.createElement('div');root.id='sysHud';
    root.style.cssText='position:fixed;top:46px;left:50%;transform:translateX(-50%);display:flex;gap:10px;pointer-events:none;z-index:3;font:600 11px/1.2 system-ui,sans-serif;color:#dfe6ff;text-shadow:0 1px 2px #000';
    const mk=document.createElement('div');mk.style.cssText='position:fixed;left:0;top:0;pointer-events:none;z-index:4;font:700 12px system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px #000;white-space:nowrap;display:none;text-align:center';
    const ret=document.createElement('div');ret.style.cssText='position:fixed;left:50%;top:50%;width:34px;height:34px;margin:-17px 0 0 -17px;border:2px solid #9fe0ff;border-radius:50%;pointer-events:none;z-index:4;display:none;box-shadow:0 0 8px #000';
    const rd=document.createElement('div');rd.style.cssText='position:fixed;left:8px;top:120px;pointer-events:none;z-index:4;font:11px/1.35 ui-monospace,monospace;color:#cfe;background:rgba(0,0,0,.45);padding:4px 6px;border-radius:4px;display:none;white-space:pre';
    document.body.append(root,mk,ret,rd);SYS.el={root,mk,ret,rd,bars:[]};}
  const E=SYS.el;if(!E)return;const on=SYS.on&&running&&!ended;E.root.style.display=on&&SYS.pl.length>1?'flex':'none';
  if(build){E.root.innerHTML='';E.bars=SYS.pl.map((p,i)=>{const d=document.createElement('div');d.style.cssText='width:92px;text-align:center';
      d.innerHTML='<div class="n"></div><div style="height:5px;background:rgba(0,0,0,.5);border-radius:3px;overflow:hidden;margin-top:2px"><b style="display:block;height:100%;width:100%;background:#'+p.w.pal.ground[1].toString(16).padStart(6,'0')+'"></b></div>';E.root.appendChild(d);return d;});}
  if(!on)return;
  SYS.pl.forEach((p,i)=>{const d=E.bars[i];if(!d)return;const n=d.querySelector('.n'),b=d.querySelector('b');const lbl=(i===SYS.home?'▼ ':'')+(p.name||p.w.lookName)+(p.dead?' ✕':'');
    if(n.textContent!==lbl)n.textContent=lbl;b.style.width=(p.dead?0:p.hp/p.max*100)+'%';d.style.opacity=p.dead?.4:1;b.style.filter=p.flash>0?'brightness(2.2)':'';});
  // layer readout
  const C=SC();E.rd.style.display=C.lod_readout&&on?'block':'none';
  if(C.lod_readout&&on&&LOD.stats&&performance.now()-(SYS.msT||0)>250){SYS.msT=performance.now();const st=LOD.stats,ms=SYS.msN?SYS.ms/SYS.msN:0;SYS.ms=0;SYS.msN=0;
    const hid=world.items.filter(it=>it._lh).length;
    E.rd.textContent='layers  bubble '+st.layer[0]+'  near '+st.layer[1]+'  far '+st.layer[2]+'  horizon '+st.layer[3]+'\nview    in '+st.view.in+'  edge '+st.view.edge+'  out '+st.view.out+'\nhome scenery culled '+hid+' / '+world.items.length+'\nsystem '+ms.toFixed(2)+' ms / frame';}}
function sysMarkers(){const E=SYS.el;if(!E)return;const C=SC(),you=sysPlayer(),e=you&&enemyOf(you);
  if(!C.markers||!you||!e||!e.on||e.ko||e.phantom||!running||ended||paused){E.mk.style.display='none';return;}
  const P=sysPos(e),d=P.distanceTo(sysPos(you));if(d<C.bubble_m*.6){E.mk.style.display='none';return;}
  const v=sigToScene(P,new THREE.Vector3());v.y+=0;const up=P.clone().sub((SYS.pl[sysWellOf(e)]||sysHomeP()).c).normalize().applyQuaternion(world.Q);v.addScaledVector(up,2.3);
  const pr=v.clone().project(cam);let x=pr.x,y=pr.y;const behind=pr.z>1;if(behind){x=-x;y=-y;}
  const off=behind||Math.abs(x)>.94||Math.abs(y)>.9;if(off){const m=Math.max(Math.abs(x)/.86,Math.abs(y)/.8,1e-6);x/=m;y/=m;}
  E.mk.style.display='block';E.mk.innerHTML=(off?'':'◆<br>')+e.k.name+' · '+Math.round(d)+' m';E.mk.style.color=cssc(e.k.fx||0xffffff);
  E.mk.style.transform='translate('+((x*.5+.5)*innerWidth)+'px,'+((-y*.5+.5)*innerHeight)+'px) translate(-50%,'+(off?'-50%':'-100%')+')';}
function sysLeapAim(){const E=SYS.el;if(!E)return;const on=!!SYS.leapHold&&running&&!paused;E.ret.style.display=on?'block':'none';if(!on)return;
  const a=sysAimPlanet(),ready=performance.now()-SYS.leapHold>=SC().leap_charge_ms;E.ret.style.borderColor=a?(ready?'#7dffb0':'#9fe0ff'):(ready?'#ffc857':'#9aa1bd');
  E.ret.style.transform='scale('+(ready?1.15:.85)+')';}
