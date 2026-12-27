'use strict';
/* Creatures 3D (Wild world, 2026-12-26): the creatures that live on the planets. They roam, graze, look at you, keep to their
   herd and their ground. Fighting (damage, chasing you, XP) is wildfight.js: it thinks for a creature in a fight through
   Pop.fighter, holds it still while a hit knocks it back (c.hold, c.lift = its height off the ground), and Pop.slay /
   back take a beaten one away and bring it back after its "back after defeat". Pop.hurt / attack / kill play those clips:
   a hurt or attack stops it and turns it to you, a dead one lies still (a flyer drops first); kill alone gets up after 20-25 s.
   - Everything lives in its PLANET's own frame (World3D.root: unit vector u + height hU(u)), so it works the same on the
     home planet, on the satellites and across a planet handover (space3d.js) with no re-charting.
   - WHO lives where, when, how many, how big and which level = monsters3d.js (characters/monsters3d.json, Monster Studio 3D).
     Groups come and go with the world clock (Pop.spawnTick) and re-spawn live when the studio saves (Pop.reload).
   - Models: assets/creatures/<kind>.glb (one skinned mesh, one texture, clips idle / idle2 / walk / run / special + hurt / death /
     dead / attack: the model's own where it has one, else made by tools/creature_moves; dead = death's last frame), cast in
     creaturecast.js. Toon material + ink outline like the fighters. Herd leaders are bigger, with a gold outline.
   - Herd = 4-8 of a kind + its leader. The leader picks the next spot of its territory, walks there, rests; the others
     follow in a loose, uneven bunch, each with its own delay, pace and spot, and stroll or graze while it rests.
   - Ground sense: water, steep steps, solids (trees, rocks, houses), caves and other creatures are steered round.
   - Efficiency: far creatures have no mesh drawn, think 5 times a second and skip animation; near ones animate every
     frame, the middle distance every 2nd / 4th (numbers in CREA).
   - The Worldwalker (worldwalker.glb, tools/worldwalker_bake.mjs) sleeps as a hill, wakes and walks: feet are planted on
     the planet and solved with two-bone IK, so it steps over the curve and the terrain. */
const CREA={drawM:150,bossM:300,fullM:42,midM:85,inkM:60,thinkHz:5,territoryM:42,spacingM:44,leadInk:0xffc23a};
const Creatures3D=(function(){
const V=(x,y,z)=>new THREE.Vector3(x,y,z),D2R=Math.PI/180,NB={PB_NOBEND:''};
const BASES=['assets/creatures/','v3/assets/creatures/','../assets/creatures/'];if(typeof location!=='undefined'&&/\/tools\/[^/]*$/.test(location.pathname))BASES.reverse();   // a studio page
const nb=m=>{m.defines=Object.assign({},m.defines||{},NB);return m;};
const R=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[(Math.random()*a.length)|0];

/* ---------------------------------------------------------------- models */
const LIB={};   // file -> {scene, clips, mat, leadMat} once loaded, or 'missing'
function xhr(url){return new Promise(res=>{try{const x=new XMLHttpRequest();x.open('GET',url);x.responseType='arraybuffer';
  x.onload=()=>res((x.status===0||x.status===200)&&x.response&&x.response.byteLength>20?x.response:null);x.onerror=()=>res(null);x.send();}catch(e){res(null);}});}
const PEND={};   // file -> promise while it loads
const loadOne=id=>LIB[id]?Promise.resolve(LIB[id]):PEND[id]||(PEND[id]=loadFile(id).then(v=>{delete PEND[id];return v;}));
async function loadFile(id){let buf=null;if(api.source)buf=await api.source(id+'.glb').catch(()=>null);if(!buf&&Monsters3D.edited(id))for(const b of BASES){buf=await xhr(b.replace(/(v3\/)?assets\/creatures\/$/,b[0]==='v'?'characters/monsters/':'../characters/monsters/')+id+'.glb');if(buf)break;}   // its moves were edited in Rig Forge 3D
  const own=typeof PB_LOCAL!=='undefined'&&PB_LOCAL.creatures&&PB_LOCAL.creatures[id];   // a creature of the PC-only pack: v3/local/creatures
  if(!buf)for(const b of BASES){buf=await xhr((own?b.replace('assets/','local/'):b)+id+'.glb');if(buf)break;}   // api.source = a folder picked in the studio
  if(!buf){console.warn('Creature art missing: '+id+'.glb');return LIB[id]='missing';}
  return new Promise(res=>new THREE.GLTFLoader().parse(buf,'',g=>{
    // pb_monster_fit: Monster Studio stands the model on the floor in metres for Rig Forge 3D; here its own units count
    const meshes=[];g.scene.traverse(o=>{if(o.isMesh)meshes.push(o);if(o.name==='pb_monster_fit'){o.position.set(0,0,0);o.quaternion.identity();o.scale.set(1,1,1);}});const k=CREATURES[id]||{lift:0};
    const L={scene:g.scene,clips:{},meshes:meshes.length};g.animations.forEach(c=>{L.clips[c.name]=c;});
    for(const m of meshes){const s=m.material;if(s.map){s.map.encoding=THREE.LinearEncoding;s.map.anisotropy=2;}
      const o={map:s.map||null,gradientMap:grad,skinning:true,vertexColors:!!m.geometry.attributes.color&&!s.map,side:s.side,alphaTest:s.alphaTest||0};
      m.userData.toon=nb(new THREE.MeshToonMaterial(o));if(s.map&&k.lift){m.userData.toon.emissive.setScalar(k.lift);m.userData.toon.emissiveMap=s.map;}
      m.userData.lead=m.userData.toon.clone();nb(m.userData.lead);m.userData.lead.color.setHex(0xffe9c0);
      if(m.name==='eyes'){m.userData.toon=nb(new THREE.MeshBasicMaterial({color:0xffc66a,skinning:true,fog:false}));}}
    res(LIB[id]=L);},()=>res(LIB[id]='missing')));}
const load=ids=>Promise.all([...new Set(ids)].map(loadOne));
// the ink outline: the body pushed out along its skinned normals by w (model units), drawn inside out
const INKS={};
// cut = the body's own material when it has see-through parts (fur, leaves): the outline is cut out the same way, else it shows as black patches
function ink(w,col,cut){const a=cut&&cut.map&&cut.alphaTest>0?cut:null,key=w.toPrecision(3)+'|'+col+(a?'|'+a.map.uuid+'|'+a.alphaTest:'');if(INKS[key])return INKS[key];
  const m=nb(new THREE.MeshBasicMaterial({color:col,side:THREE.BackSide,skinning:true,map:a?a.map:null,alphaTest:a?a.alphaTest:0}));m.customProgramCacheKey=()=>'pbCreatureInk'+w.toPrecision(3)+(a?'cut':'');
  if(a)m.color.setHex(0);
  m.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <skinning_vertex>',`#include <skinning_vertex>
#ifdef USE_SKINNING
  { mat4 pbS = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
    transformed += normalize( ( bindMatrixInverse * pbS * bindMatrix * vec4( normal, 0.0 ) ).xyz ) * ${w.toExponential(4)}; }
#endif`);};
  return INKS[key]=m;}
// a copy with its own skeleton (three r128 has no SkeletonUtils in the core)
function cloneModel(src){const map=new Map(),c=src.clone();(function walk(a,b){map.set(a,b);for(let i=0;i<a.children.length;i++)walk(a.children[i],b.children[i]);})(src,c);
  src.traverse(n=>{if(!n.isSkinnedMesh)return;const m=map.get(n);m.skeleton=new THREE.Skeleton(n.skeleton.bones.map(b=>map.get(b)),n.skeleton.boneInverses);m.bind(m.skeleton,n.bindMatrix);m.frustumCulled=false;m.userData=n.userData;});return c;}
function buildBody(c){const k=c.k,L=LIB[c.file];if(L==='missing'){c.nobody=true;return null;}if(!L){loadOne(c.file);return null;}
  const s=c.size/k.base,g=new THREE.Group(),inner=new THREE.Group(),m=cloneModel(L.scene);inner.add(m);g.add(inner);
  m.position.set(-k.cx,-k.y0,-k.cz);inner.scale.setScalar(s);inner.rotation.y=(k.yaw||0)*D2R;
  const list=[];m.traverse(o=>{if(o.isSkinnedMesh)list.push(o);});const inks=[];
  for(const o of list){o.material=c.crown?o.userData.lead:o.userData.toon;const w=(c.crown?.034:.02)*Math.sqrt(Math.max(1,c.size/2))/s;
    const i=new THREE.SkinnedMesh(o.geometry,ink(w,c.crown?CREA.leadInk:0x07060c,o.material));i.bind(o.skeleton,o.bindMatrix);i.frustumCulled=false;o.parent.add(i);inks.push(i);}
  const mx=new THREE.AnimationMixer(m),act={};for(const n in L.clips){act[n]=mx.clipAction(L.clips[n]);}
  c.g=g;c.mx=mx;c.act=act;c.inks=inks;c.cur=null;g.visible=false;c.P.w.root.add(g);return g;}

function freeBody(c){if(!c.g)return;c.mx.stopAllAction();c.g.parent&&c.g.parent.remove(c.g);c.g.traverse(o=>{if(o.isSkinnedMesh&&o.skeleton&&o.skeleton.boneTexture){o.skeleton.boneTexture.dispose();o.skeleton.boneTexture=undefined;}});c.g=null;}
/* ---------------------------------------------------------------- planet space */
const _m=new THREE.Matrix4(),_x=V(),_y=V(),_z=V(),_q=new THREE.Quaternion(),_t=V(),_t2=V(),_t3=V();
const tan=(u,t,out)=>{out=out||V();out.copy(t).addScaledVector(u,-t.dot(u));const l=out.length();return l>1e-9?out.multiplyScalar(1/l):out.set(0,0,0);};
// walk m metres from u along heading f (both kept unit / tangent)
function go(u,f,m,Rr){const a=m/Rr,c=Math.cos(a),s=Math.sin(a),x=u.x,y=u.y,z=u.z;u.set(x*c+f.x*s,y*c+f.y*s,z*c+f.z*s).normalize();f.set(f.x*c-x*s,f.y*c-y*s,f.z*c-z*s);f.addScaledVector(u,-f.dot(u)).normalize();}
const from=(u,f,m,Rr)=>{const a=m/Rr;return V().copy(u).multiplyScalar(Math.cos(a)).addScaledVector(f,Math.sin(a)).normalize();};
const turn=(u,f,a)=>f.applyAxisAngle(u,a);
const someTan=u=>turn(u,tan(u,Math.abs(u.y)<.9?V(0,1,0):V(1,0,0)),R(0,TAU));
const arc=(a,b,Rr)=>Math.acos(Math.max(-1,Math.min(1,a.dot(b))))*Rr;
const angleTo=(u,f,d)=>{const s=_t.crossVectors(f,d).dot(u);return Math.atan2(s,f.dot(d));};
function basis(u,f,q){_z.copy(f);_y.copy(u);_x.crossVectors(_y,_z).normalize();_m.makeBasis(_x,_y,_z);return q.setFromRotationMatrix(_m);}
// solids of a planet in a grid (cells of about 9 m)
function gridOf(P){const w=P.w;if(P.grid&&P.gridN===w.solids.length)return P.grid;const s=w.R/9,G=new Map();P.gridN=w.solids.length;P.gs=s;
  for(const c of w.solids){const x=Math.floor(c.u.x*s),y=Math.floor(c.u.y*s),z=Math.floor(c.u.z*s),k=x+','+y+','+z;let l=G.get(k);if(!l)G.set(k,l=[]);l.push(c);}return P.grid=G;}
function solidAt(P,u,r){const G=gridOf(P),s=P.gs,R0=P.w.R,X=Math.floor(u.x*s),Y=Math.floor(u.y*s),Z=Math.floor(u.z*s);
  for(let x=X-1;x<=X+1;x++)for(let y=Y-1;y<=Y+1;y++)for(let z=Z-1;z<=Z+1;z++){const l=G.get(x+','+y+','+z);if(!l)continue;
    for(const c of l){if(c.off||c.item&&c.item.dead||P.w._cvMode===1&&!c.un&&(c._rf===undefined?(c._rf=!!(P.w.caveU(c.u)||{}).roofed):c._rf))continue;   // in a tunnel: what stands on the hill over it is not in the way
     if(_t3.copy(c.u).sub(u).length()*R0<Math.min(c.r,8)+r)return c;}}return null;}
const inCaveZone=(P,u,pad)=>!!(P.w.regions&&P.w.regions.some(g=>g.type==='cave'&&Regions.inside(P.w,g,u,pad||0)));
// under the Worldwalker's body (asleep or awake); pad in m. Whoever is caught there may only walk outward
function underWalker(P,u,pad){const W=P.walker,s=W.s,d=arc(u,W.u,P.w.R);if(d>34*s+pad)return false;if(d<1)return true;const z=tan(W.u,u,V()).dot(W.f)*d;return Math.sqrt(Math.max(0,d*d-z*z))<11*s+pad&&z<32*s+pad&&z>-30*s-pad;}
// it is coming (or right here): true for whoever is close, or anywhere near the line it walks along
function walkerThreat(c){const W=c.P.walker;if(!W||c.cave)return false;if(W.state==='sleep')return underWalker(c.P,c.u,c.size);const s=W.s,d=arc(c.u,W.u,c.P.w.R);if(d<30*s)return true;if(d>62*s)return false;
  const z=tan(W.u,c.u,V()).dot(W.f)*d;return z>0&&Math.sqrt(Math.max(0,d*d-z*z))<20*s;}
// a creature in a painted tunnel (c.under, cave3d.js): the ground it walks on is the tunnel's floor, not the hill over it
const floorOf=(c,f)=>{const w=c.P.w;if(!c.under)return f();const k=w._cvMode;w._cvMode=1;try{return f();}finally{w._cvMode=k;}};
const roofed=(w,u)=>{const I=w.caveU(u);return !!(I&&I.roofed&&I.vault-I.floor>1.1);};
// can a creature stand at u? h0 = the height it comes from (null = anywhere), up = the step it can take over that stretch
const standable=(P,u,c,h0,up)=>(!c.under||roofed(P.w,u))&&floorOf(c,()=>stand0(P,u,c,h0,up));
function stand0(P,u,c,h0,up){const w=P.w;if(P.walker&&!c.cave&&underWalker(P,u,c.size)&&!(underWalker(P,c.u,c.size)&&arc(u,P.walker.u,w.R)>arc(c.u,P.walker.u,w.R)))return false;if(!c.cave&&inCaveZone(P,u,3))return false;
  if(c.cave&&arc(u,c.home,w.R)>c.roam)return false;
  if(c.keep&&!(h0!=null&&arc(u,c.home,w.R)<arc(c.u,c.home,w.R))&&arc(u,c.home,w.R)>c.keep)return false;   // its area: never out of it
  if(c.swim){if(!w.wetU(u))return false;}else if(!c.k.hover&&wetFor(w,u,c.wade)&&(h0==null||!w.wetU(c.u)))return false;const h=w.hU(u);if(h0!=null&&Math.abs(h-h0)>up)return false;
  return !solidAt(P,u,Math.min(2.5,c.size*c.k.r*.55));}
// wade: swamp dwellers stand in the swamp's shallow water (most of a swamp is water)
const swampy=(w,u)=>(w.regions||[]).some(g=>g.type==='swamp'&&Regions.inside(w,g,u,0)),wetFor=(w,u,wade)=>w.wetU(u)&&!(wade&&(wade==='sea'||swampy(w,u))),
  wadeOf=(s,cv)=>s.area==='seabed'||cv&&cv.wet?'sea':s.area==='swamp';   // 'sea' = walks on the bottom, under water
function dryFlat(P,u,r,maxRise,wade){const w=P.w,h=w.hU(u);let lo=h,hi=h;if(wetFor(w,u,wade)||inCaveZone(P,u,r+4))return false;const f=someTan(u);
  for(let i=0;i<6;i++){const q=from(u,turn(u,f,TAU/6),r,w.R);if(wetFor(w,q,wade))return false;const a=w.hU(q);lo=Math.min(lo,a);hi=Math.max(hi,a);}return hi-lo<=maxRise;}

/* ---------------------------------------------------------------- one creature */
let SEQ=0;
// kind = the monster's id (monsters3d.js), file = the model it wears
function mk(P,kind,u,o){const k=Monsters3D.kind(kind);return Object.assign({id:SEQ++,P,kind,file:Monsters3D.modelOf(kind),k,u:u.clone(),f:someTan(u),size:k.size,level:1,lead:false,crown:false,boss:!!k.boss,home:u.clone(),roam:CREA.territoryM,
  spd:0,want:0,dest:null,y:null,pitch:0,state:'rest',until:R(0,6),mood:R(.88,1.14),ph:R(0,50),side:pick([-1,1]),nextLook:R(0,.3),block:0,g:null,acc:0,seenAt:-99,delay:0,playUntil:0,hov:k.hover||0},o||{});}
// what clip, how fast: the clip follows the real ground speed, so feet stay planted
const ONCE={special:1,hurt:1,attack:1,death:1};
function animate(c,dt,t){const k=c.k,A=c.act;let n='idle',ts=c.mood;
  const v=c.spd/c.size;
  if(c.dead&&A.death){n=t<c.deadAt+A.death.getClip().duration||!A.dead?'death':'dead';ts=1;}
  else if(t<c.playUntil&&A[c.play]){n=c.play;ts=1;}
  else if(k.hover&&!A.walk){n='idle';ts=c.mood*(1+Math.min(.8,v*.2));}
  else if(v>.06){n='walk';const w=k.walk||1;if(A.run&&k.run&&v>w*1.7){n='run';ts=Math.max(.45,Math.min(2.2,v/k.run));}else ts=Math.max(.4,Math.min(2.4,v/w));}
  else if(c.idle2&&A.idle2)n='idle2';
  if(!A[n])n=A.idle?'idle':k.still||'walk';
  if(n===k.still&&v<=.06)ts=.12;   // no idle of its own: its walk, almost standing still, is the sway
  if(c.cur!==n){const a=A[n],b=A[c.cur];a.reset();a.time=ONCE[n]||n==='idle2'||n==='dead'?0:(c.ph%1)*a.getClip().duration;a.setLoop(ONCE[n]?THREE.LoopOnce:THREE.LoopRepeat);a.clampWhenFinished=true;
    a.play();if(b)a.crossFadeFrom(b,n==='dead'?.05:n==='hurt'||n==='attack'||n==='death'?.12:k.boss?.45:.25,false);c.cur=n;}
  A[n].timeScale=ts;c.mx.update(dt);}
function play(c,n,t){if(!c.act||!c.act[n])return false;c.play=n;c.playUntil=t+c.act[n].getClip().duration;if(c.cur===n)c.cur=null;return true;}   // the same one-shot again starts over

/* steering: head for c.dest at c.want m/s, round what is in the way. True = arrived / nothing to do */
const steer=(c,dt,t)=>floorOf(c,()=>steer0(c,dt,t));
function steer0(c,dt,t){const P=c.P,w=P.w,k=c.k,Rr=w.R;let v=c.want;
  if(c.dest){const d=arc(c.u,c.dest,Rr);if(d<Math.max(.5,c.size*.3)){c.dest=null;v=0;}
    else{const dir=tan(c.u,c.dest,_t2);let a=angleTo(c.u,c.f,dir);
      if(t>=c.nextLook){c.nextLook=t+R(.18,.34);const L=Math.max(1.6,c.size*k.r+c.spd*.7),h0=w.hU(c.u),up=Math.max(.9,c.size*.42)*Math.max(1,L/3);c.dodge=0;
        const ok=q=>{const f=turn(c.u,V().copy(dir),q);return standable(P,from(c.u,f,L,Rr),c,h0,up);};
        if(!ok(0)){let got=null;for(const q of [35,-35,70,-70,110,-110,150])if(ok(q*D2R*c.side)){got=q*D2R*c.side;break;}
          if(got==null){c.block++;c.dodge=0;v=0;if(c.block>3){c.dest=null;c.block=0;}c.stuck=t+.5;}else{c.dodge=got;c.block=Math.max(0,c.block-.5);if(Math.abs(got)>1.8)c.block+=1;}}
        else c.block=0;}
      a+=c.dodge||0;a=((a+Math.PI)%TAU+TAU)%TAU-Math.PI;
      const mt=k.turn*D2R*dt*(c.want>c.size*(k.walk||1)*1.6?1.5:1);turn(c.u,c.f,Math.max(-mt,Math.min(mt,a)));if(Math.abs(a)>1.1)v*=.35;if(c.stuck>t)v=0;}}
  else v=0;
  // keep off the others of the herd
  if(c.herd&&v>=0){let px=0,n=0;for(const o of c.herd.all){if(o===c)continue;const d=arc(c.u,o.u,Rr),m=(c.size*k.r+o.size*o.k.r)*.8;if(d>=m||d<1e-4)continue;
      const away=tan(c.u,o.u,_t2).multiplyScalar(-1);const s=(m-d)/m*Math.min(1.4,c.size*.8)*dt;const u2=V().copy(c.u).addScaledVector(away,s/Rr).normalize();if((c.swim?w.wetU(u2):k.hover||!wetFor(w,u2,c.wade))&&(!c.under||roofed(w,u2))){c.u.copy(u2);c.f.addScaledVector(c.u,-c.f.dot(c.u)).normalize();}n++;if(n>3)break;}}
  c.spd+=(v-c.spd)*Math.min(1,dt*(v>c.spd?2.2:4.5)/Math.max(.6,Math.sqrt(c.size)*.6));if(c.spd<.02)c.spd=v>0?.03:0;
  if(c.spd>0)go(c.u,c.f,c.spd*dt,Rr);}
const face=(c,to,dt,rate)=>{const a=angleTo(c.u,c.f,tan(c.u,to,_t2)),m=(rate||c.k.turn)*D2R*dt;if(Math.abs(a)<.06)return true;turn(c.u,c.f,Math.max(-m,Math.min(m,a)));return Math.abs(a)<.3;};
const walkV=c=>c.size*(c.k.walk||1)*c.k.pace*c.mood,runV=c=>c.k.run?c.size*c.k.run*.8*c.mood:walkV(c)*1.9;
function newDest(c,dist0,dist1,toward){const P=c.P,w=P.w;for(let i=0;i<14;i++){let f=someTan(c.u);
    // mostly on ahead, back toward home when far out: a wandering line, not a scatter
    if(toward)f=turn(c.u,tan(c.u,toward),R(-.5,.5));else if(arc(c.u,c.home,w.R)>c.roam*.8)f=turn(c.u,tan(c.u,c.home),R(-.7,.7));else if(i<8)f=turn(c.u,V().copy(c.f),R(-1.3,1.3));
    const u=from(c.u,f,R(dist0,dist1),w.R);if(standable(P,u,c,null)&&(c.cave||arc(u,c.home,w.R)<c.roam*1.25))return u;}return null;}

/* leaders, bosses: rest <-> travel, notice you */
function thinkLead(c,t,you){const P=c.P,k=c.k,dY=you&&you.P===P?arc(c.u,you.u,P.w.R):1e9;
  if(k.stay){c.dest=null;c.want=0;if(dY<(k.bold||0)&&t>c.seenAt+14){c.seenAt=t;c.state='watch';c.until=t+R(4,8);c.roar=c.boss;}else if(c.state!=='watch'||t>c.until)c.state='rest';return;}   // stands its ground
  // the Worldwalker comes: everything gets out of its way, sideways off its path, and settles where it ends up
  if(t>(c.scare||0)&&walkerThreat(c)){const W=P.walker,off=tan(c.u,W.u).multiplyScalar(-1),sd=tan(W.u,c.u).dot(V().crossVectors(W.u,W.f))>=0?1:-1,f=V().crossVectors(W.u,W.f).multiplyScalar(sd*1.6).add(off);f.addScaledVector(c.u,-f.dot(c.u)).normalize();c.scare=t+R(1.5,3);
    for(let i=0;i<10;i++){const u=from(c.u,turn(c.u,V().copy(f),R(-.25,.25)*(1+i*.4)),R(22,40),P.w.R);if(standable(P,u,c,null)){c.dest=u;break;}}
    if(c.dest){c.state='flee';c.until=t+R(5,8);c.want=Math.max(runV(c),c.size*(k.walk||1)*2.2);c.home.copy(c.dest);c.idle2=false;return;}}
  if(dY<(k.shy||0)&&t>c.seenAt+5){c.seenAt=t;c.state='flee';c.until=t+R(3.5,6);const f=tan(c.u,you.u).multiplyScalar(-1);
    for(let i=0;i<8;i++){const u=from(c.u,turn(c.u,V().copy(f),R(-.9,.9)),R(20,34),P.w.R);if(standable(P,u,c,null)){c.dest=u;break;}}c.want=runV(c);return;}
  if(dY<(k.bold||0)&&t>c.seenAt+(c.boss?22:14)){c.seenAt=t;c.state='watch';c.until=t+R(4,8);c.dest=null;c.want=0;c.roar=c.boss;return;}
  if(c.state==='flee'&&(t>c.until||!c.dest)){c.state='rest';c.until=t+R(3,7);c.dest=null;}
  else if(c.state==='watch'&&t>c.until){c.state='rest';c.until=t+R(1,3);}
  else if(c.state==='travel'&&!c.dest){c.state='rest';c.until=t+(c.boss?R(4,11):R(6,19));c.idle2=Math.random()<.6;}
  else if(c.state==='rest'&&t>c.until){const d=newDest(c,c.cave?4:c.boss?16:9,c.cave?14:c.boss?60:34);if(d){c.dest=d;c.state='travel';c.idle2=false;const hurry=!c.boss&&k.run&&Math.random()<.22;c.want=hurry?runV(c)*.85:walkV(c);if(c.herd)c.herd.hurry=hurry;}else c.until=t+2;
    if(c.boss&&Math.random()<.3)c.roar=true;}
  if(c.state==='rest'&&c.until-t>3&&Math.random()<.04)c.idle2=!c.idle2;}
// its time is over: it walks off, away from you; Pop.spawnTick takes it once you can't see it go
function leave(c,t,you){if(c.dest&&c.state==='travel')return;c.state='travel';c.idle2=false;c.want=walkV(c);c.dest=newDest(c,14,30);if(!c.dest)c.until=t+2;}
function newSlot(c){const s=c.size,n=c.herd.all.length;c.slotA=Math.PI+R(-2.1,2.1);c.slotD=(1.2+Math.random()*1.25)*s*c.k.r*2+R(.6,1.4)*Math.sqrt(n);c.slotT=0;}
function thinkMob(c,t,you){const L=c.herd.lead,P=c.P,Rr=P.w.R,dL=arc(c.u,L.u,Rr);if(c.k.stay){c.dest=null;c.want=0;c.state=L.state==='watch'?'watch':'rest';return;}
  // cut off from the herd (a lake, a ridge): once you are not there to see it, it is back with the others
  if(dL>45){c.lostT=c.lostT||t;if(t-c.lostT>12&&(!you||you.P!==P||arc(c.u,you.u,Rr)>55&&arc(L.u,you.u,Rr)>55)){const u=from(L.u,someTan(L.u),R(4,12)+c.size*c.k.r*2,Rr);if(standable(P,u,c,null)){c.u.copy(u);c.f=someTan(u);c.y=null;c.dest=null;c.spd=0;c.lostT=0;c.state='rest';c.until=t+R(1,5);}}}else c.lostT=0;
  if(L.state==='flee'){if(c.state!=='flee'){c.state='flee';c.delay=t+R(0,.7);}}else if(c.state==='flee')c.state='follow';
  const s=turn(L.u,V().copy(L.f),c.slotA),slot=from(L.u,s,c.slotD*(L.state==='flee'?1.5:1),Rr),dS=arc(c.u,slot,Rr);
  if(L.state==='travel'||L.state==='flee'){if(c.state==='rest'||c.state==='watch'){c.state='wait';c.delay=t+R(.2,2.4)*(L.state==='flee'?.3:1);}
    if(t<c.delay)return;if(c.state==='wait')c.state='follow';c.idle2=false;
    // the slot lies ahead of where the leader is going, so the bunch flows with it
    const v=Math.max(L.spd,L.want*.6);c.dest=dS>1?slot:null;c.want=dS>9?Math.max(v*1.5,runV(c)*.8):v*(dS>3?1.22:.96)*c.mood;if(dS<1.2){c.want=v;c.dest=from(slot,tan(slot,from(L.u,L.f,3,Rr)),3,Rr);}
    if(Math.random()<.02)newSlot(c);return;}
  if(L.state==='watch'&&you&&you.P===P){c.state='watch';c.dest=null;c.want=0;return;}
  if(c.state==='follow'||c.state==='wait'||c.state==='watch'){if(dS>4+c.size&&c.state!=='watch'){c.dest=slot;c.want=walkV(c)*1.15;if(c.block<2)return;}c.state='rest';c.dest=null;c.until=t+R(.5,5);c.idle2=Math.random()<.5;newSlot(c);return;}
  // at rest: a stroll now and then, never all at once
  if(!c.dest&&t>c.until){c.until=t+R(3,12);c.idle2=Math.random()<.55;if(Math.random()<.5||dL>13+c.size*2){const u=from(L.u,someTan(L.u),R(2.5,5)+c.size*c.k.r*2.4,Rr);if(standable(P,u,c,null)){c.dest=u;c.want=walkV(c)*R(.65,.95);c.idle2=false;}}}}

/* how high over the bottom a swimmer swims (m): each at its own depth, drifting up and down, never out of the water. Hunters stay
   low, where you walk, and come right down to you in a fight; harmless ones use the whole height of the water */
function swimUp(c,depth,t,dt){const top=Math.max(0,depth-c.size*.55-(c.hov||0)),own=((c.id*.618)%1)*.7+.3*(.5+.5*Math.sin(t*.11+c.ph)),up=c.fight?0:Math.min(top,own*(c.k.shy||c.herd&&c.herd.rank==='animal'?top:6));
  c.swUp=c.swUp==null?up:c.swUp+(up-c.swUp)*(1-Math.exp(-dt*(c.fight?1.6:.5)));return Math.min(top,c.swUp);}
/* place + pose one creature in its planet's frame */
const place=(c,dt,t,near)=>floorOf(c,()=>place0(c,dt,t,near));
function place0(c,dt,t,near){const w=c.P.w;if(c.under&&c.hov>c.cave.hov)c.hov=c.cave.hov;   // flyers stay under the roof
  let h=w.hU(c.u);if(c.wade===true&&w.waterU){const wl=w.waterU(c.u,h);if(wl&&wl.level-h>c.size*.4)h=wl.level-c.size*.4;}   // never deeper than its belly
  if(c.hov&&c.k.hover&&!c.swim&&!c.under&&c.herd.slot.s.area!=='seabed'){const wl=w.waterU?w.waterU(c.u,h):null;if(wl&&wl.level>h)h=wl.level;}
  if(c.swim){const wl=w.waterU?w.waterU(c.u,h):null;if(wl)h+=swimUp(c,wl.level-h,t,dt);}
  if(c.y==null)c.y=h;const k=1-Math.exp(-dt*(c.boss?5:c.k.hover?3:11));c.y+=(h-c.y)*k;
  let p=0;if(near&&!c.k.hover){const L=Math.max(.5,c.size*.45);p=Math.max(-.42,Math.min(.42,Math.atan2(w.hU(from(c.u,c.f,L,w.R))-w.hU(from(c.u,c.f,-L,w.R)),L*2)))*(c.file==='elk'||c.file==='elephant'||c.file==='rabbit'||c.file==='spider'||c.file==='helldrake'||c.file==='titanoboa'||c.file==='blightqueen'?1:.25);}
  c.pitch+=(p-c.pitch)*Math.min(1,dt*5);
  if(c.dead&&c.hov>0){c.hv=(c.hv||0)+9.8*dt;c.hov=Math.max(0,c.hov-c.hv*dt);}   // a flyer that dies drops to the ground
  const bob=(c.k.hover?c.hov+(c.dead?0:Math.sin(t*1.7+c.ph)*.22*c.size+Math.sin(t*.63+c.ph*2)*.25*c.hov*.4):0)+(c.lift||0);   // lift: thrown up by a hit (wildfight.js)
  c.g.position.copy(c.u).multiplyScalar(w.R+c.y+bob);basis(c.u,c.f,c.g.quaternion);if(Math.abs(c.pitch)>.002)c.g.quaternion.multiply(_q.setFromAxisAngle(_x.set(1,0,0),-c.pitch));}

/* ---------------------------------------------------------------- the Worldwalker */
const WALK={scale:2.2,hip:15.5,speed:5.6,period:5.6,duty:.74,lift:4.2,sink:15.5,wakeS:13};
function Walker(P,u,scale){this.P=P;this.u=u.clone();this.f=someTan(u);this.s=scale;this.state='sleep';this.t=0;this.ph=0;this.rise=0;this.v=0;this.eyes=0;this.wp=null;this.steps=[];this.head=[0,0];this.sizeM=30*scale;this.name='Worldwalker';this.boss=true;this.walker=true;this.size=26*scale;this.hg=P.w.hU(u);}
Walker.prototype={
  build(){const L=LIB.worldwalker;if(!L||L==='missing'||this.g)return;const m=cloneModel(L.scene);this.g=new THREE.Group();this.g.add(m);this.g.scale.setScalar(this.s);this.b={};
    m.traverse(o=>{if(o.isBone||/^(root|body|neck|head|jaw|tail|hip|knee|foot)/.test(o.name))this.b[o.name]=o;});const list=[];m.traverse(o=>{if(o.isSkinnedMesh)list.push(o);});
    for(const o of list){if(o.name==='eyes'){this.eyeMat=o.material=o.userData.toon.clone();nb(this.eyeMat);continue;}o.material=o.userData.toon;const i=new THREE.SkinnedMesh(o.geometry,ink(.13,0x07060c));i.bind(o.skeleton,o.bindMatrix);i.frustumCulled=false;o.parent.add(i);}
    this.bind={};for(const n in this.b)this.bind[n]=this.b[n].position.clone();
    const B=this.bind,sum=(...n)=>n.reduce((a,q)=>a.add(B[q]),V());
    this.legs=[['BL',0],['FL',.25],['BR',.5],['FR',.75]].map(([id,ph])=>{const hip=B['hip'+id].clone(),k=B['knee'+id].clone(),f=B['foot'+id].clone();
      return {id,ph,hip,k,f,l1:k.length(),l2:f.length(),rest:sum('body','hip'+id,'knee'+id,'foot'+id),plant:null,from:null,air:false};});
    this.P.w.root.add(this.g);this.pose(0);},
  // planet point -> the walker's own frame (model units)
  local(p,out){return out.copy(p).sub(this.g.position).applyQuaternion(_q.copy(this.g.quaternion).invert()).multiplyScalar(1/this.s);},
  footAt(leg,ahead){const x=leg.rest.x*this.s,z=leg.rest.z*this.s+ahead;const side=V().crossVectors(this.u,this.f);const u=V().copy(this.u).multiplyScalar(this.P.w.R).addScaledVector(side,x).addScaledVector(this.f,z).normalize();return u;},
  wake(){if(this.state!=='sleep')return false;this.state='wake';this.t=0;return true;},
  step(dt,t,you,ev){const w=this.P.w;this.t+=dt;this.clock=t;
    if(this.state==='wake'){const q=Math.min(1,this.t/WALK.wakeS),e=q<.18?q/.18*.05:.05+.95*(1-Math.pow(1-(q-.18)/.82,2.4));this.rise=e;this.eyes=Math.min(1,Math.max(0,(q-.08)*4));
      if(q>=1){this.state='walk';this.rise=1;this.v=0;this.roarT=3.2;ev('up',this);}else if(Math.random()<dt*9*(1-q))ev('crumble',this);}
    else if(this.state==='walk'){
      this.v+=(WALK.speed*this.s/WALK.scale*(1+.16*Math.sin(this.t*.23)+.1*Math.sin(this.t*.61+1.3))-this.v)*Math.min(1,dt*.35);   // never a metronome: it drags, then leans into it
      // a wandering lap round the planet: now and then it bends its way past where you are
      if(!this.wp||arc(this.u,this.wp,w.R)<w.R*.22||this.wpT<t){this.wpT=t+R(60,110);const past=you&&you.P===this.P&&Math.random()<.6&&arc(this.u,you.u,w.R)>w.R*.5;
        this.wp=past?from(you.u,someTan(you.u),R(26,48)*this.s/WALK.scale,w.R):from(this.u,turn(this.u,V().copy(this.f),R(-.7,.7)),w.R*R(1.2,2.1),w.R);}
      const a=angleTo(this.u,this.f,tan(this.u,this.wp,_t2)),mt=3.4*D2R*dt;this.yawV=(this.yawV||0)+((Math.abs(a)<.08?0:Math.sign(a)*mt)-(this.yawV||0))*Math.min(1,dt*.8);turn(this.u,this.f,this.yawV);
      go(this.u,this.f,this.v*dt,w.R);const dph=dt/WALK.period*(this.v/(WALK.speed*this.s/WALK.scale)*.6+.4);this.ph+=dph;
      if(this.g)for(const l of this.legs){const q=((this.ph+l.ph)%1+1)%1,air=q>=WALK.duty;const stride=this.v*WALK.period/Math.max(.45,this.v/(WALK.speed*this.s/WALK.scale)*.6+.4);
        if(!l.plant)l.plant=this.footAt(l,0);
        if(air&&!l.air){l.from=l.plant.clone();l.air=true;}
        if(air){l.k01=(q-WALK.duty)/(1-WALK.duty);const left=(1-q)*WALK.period/(this.v/(WALK.speed*this.s/WALK.scale)*.6+.4);l.to=this.footAt(l,this.v*left+stride*WALK.duty*.5);}
        else if(l.air){l.air=false;l.plant=l.to?l.to.clone():l.plant;l.k01=0;ev('foot',this,l.plant);}}}
    // the ground under it: the mean of its feet, eased
    let h=0;if(this.g&&this.legs[0].plant){for(const l of this.legs)h+=w.hU(l.plant);h/=4;}else h=w.hU(this.u);this.hg+=(h-this.hg)*Math.min(1,dt*.7);},
  pose(t){const g=this.g;if(!g)return;const w=this.P.w,b=this.b,B=this.bind,walk=this.state==='walk'?Math.min(1,this.v/(WALK.speed*this.s/WALK.scale)):0,ph=this.ph*TAU,e=this.rise,sl=1-e;
    g.position.copy(this.u).multiplyScalar(w.R+this.hg);basis(this.u,this.f,g.quaternion);
    const breathe=Math.sin(t*(sl>.5?.7:1.1))*(.16+.25*sl),shiver=this.state==='wake'?Math.sin(t*31)*.1*(1-e)+Math.sin(t*23)*.07:0;
    // weight: it sinks as each leg takes the load, sways to the standing side, noses along
    b.body.position.set(B.body.x-Math.sin(ph+.6)*.75*walk+shiver,B.body.y-WALK.sink*sl-1.05*e+breathe-Math.abs(Math.sin(ph*2+.4))*.42*walk,B.body.z);
    b.body.rotation.set(Math.sin(ph*2+1.1)*.018*walk+.05*sl,Math.sin(ph)*.035*walk,Math.sin(ph+.5)*.035*walk+shiver*.02);
    const lk=Math.sin(t*.23)*.28+Math.sin(t*.11+2)*.2,up=(this.roarT>0?Math.sin(Math.min(1,(3.2-this.roarT)/.7)*1.57)*Math.min(1,this.roarT/.8):0);
    b.neck.rotation.set(.16*sl-.03*e+Math.sin(ph*2+2)*.03*walk-up*.34,lk*.4*e,0);b.head.rotation.set(.2*sl+.05*Math.sin(t*.37)*e+Math.sin(ph*2+2.6)*.035*walk-up*.22,lk*.55*e,Math.sin(t*.19)*.05*e);
    b.jaw.rotation.x=.04+up*.62+Math.max(0,Math.sin(t*.31))*.05;b.tail1.rotation.set(-.05*e,Math.sin(ph+1.4)*.16*walk+Math.sin(t*.4)*.09,0);b.tail2.rotation.set(0,Math.sin(ph+.6)*.2*walk+Math.sin(t*.4-.8)*.12,0);
    if(this.eyeMat){const k=this.eyes*(.85+.15*Math.sin(t*2.3));this.eyeMat.color.setRGB(.13+.87*k,.12+.66*k,.14+.28*k);}
    g.updateMatrixWorld(true);
    for(const l of this.legs){const hp=V().copy(l.hip).applyQuaternion(b.body.quaternion).add(b.body.position),T=V();let toe=0;
      const uf=l.air&&l.to?(()=>{const q=l.k01,s=q*q*(3-2*q);return V().copy(l.from).lerp(l.to,s).normalize();})():(l.plant||this.footAt(l,0));
      this.local(_t3.copy(uf).multiplyScalar(w.R+w.hU(uf)),T);T.y+=l.rest.y-WALK.sink*sl*1.02;
      if(l.air){const q=l.k01;T.y+=Math.sin(Math.PI*Math.pow(q,.85))*WALK.lift;toe=Math.sin(q*Math.PI*2)*.38;}
      // two bones, knee forward
      const d=V().copy(T).sub(hp);let L=d.length();const mx=(l.l1+l.l2)*.997;if(L>mx){d.multiplyScalar(mx/L);L=mx;}const D=V().copy(d).normalize();
      const ca=Math.max(-1,Math.min(1,(l.l1*l.l1+L*L-l.l2*l.l2)/(2*l.l1*L))),pole=V(l.hip.x>0?.12:-.12,0,1);pole.addScaledVector(D,-pole.dot(D)).normalize();
      const kn=V().copy(D).multiplyScalar(l.l1*ca).addScaledVector(pole,l.l1*Math.sqrt(1-ca*ca));
      const q1=new THREE.Quaternion().setFromUnitVectors(V().copy(l.k).normalize(),V().copy(kn).normalize()),q2=new THREE.Quaternion().setFromUnitVectors(V().copy(l.f).normalize(),V().copy(d).sub(kn).normalize());
      b['hip'+l.id].quaternion.copy(b.body.quaternion).invert().multiply(q1);b['knee'+l.id].quaternion.copy(q1).invert().multiply(q2);
      b['foot'+l.id].quaternion.copy(q2).invert().multiply(_q.setFromAxisAngle(_x.set(1,0,0),toe));}
    },
};

/* ---------------------------------------------------------------- the whole population */
// planets: [{w (World3D), name, def (WILD_PLANETS entry)}]
/* planets: as above. o: {herds, walker (size factors), walkerOn, clock: () => seconds in this world} */
function Pop(planets,o){this.o=Object.assign({herds:1,walker:1,walkerOn:true,clock:()=>0},o||{});this.P=planets;this.list=[];this.herds=[];this.walker=null;this.t=0;this.puffs=[];this.lod={drawn:0,full:0};this.frame=0;this.onEvent=null;this.onChange=null;
  this.slots=[];this.used=planets.map(()=>[]);this.nextSpawn=0;this.short=[];
  planets.forEach((P,i)=>{P.i=i;});this.W=Monsters3D.world();this.forced=new Set();this.cap=this.o.cap||Monsters3D.MAX_ALIVE;this.plan();this.todo=[];this.on=this.o.near?this.o.near():null;this.slots.forEach(q=>{q.was=this.open(q);});this.fillAll(this.slots.filter(q=>q.was));
  planets.forEach((P,i)=>{if(P.def.walker&&this.o.walkerOn)this.placeWalker(P,this.used[i]);});}
Pop.prototype={
  // one slot per (monster, planet, place + time) of monsters3d.js; its herds come and go with the clock
  plan(only){this.P.forEach((P,i)=>Monsters3D.forPlanet(this.o.planet==null?i:this.o.planet).forEach(e=>{if(only&&!only.includes(e.id))return;this.slots.push({P,id:e.id,m:e.m,s:e.s,n:e.n,herds:[],skip:null});}));},
  // forced (the studio's Play): "first come after" is skipped, its hours still count
  /* o.near = () => planet indexes with life right now (hand-made sets, wild.js wildNear): each planet gets the full MAX_ALIVE instead
     of a third of it. The others are empty until you leap at them; then life fills in over some frames, bosses and your landing side first */
  open(q){if(this.on&&!this.on.includes(q.P.i))return false;if(this.o.openAt)return this.o.openAt(q);const now=this.o.clock();return this.forced.has(q.id)?Monsters3D.inHours(Monsters3D.hourAt(now,this.W),q.s.hours):Monsters3D.openNow(q.s,now,this.W);},
  // bosses of every planet first, then one group each in turns, so a full world is short everywhere and not on the last planet
  fillAll(L,you){const at=q=>you?you.P===q.P?you.u:V(0,-1,0):null;L.filter(q=>Monsters3D.isBoss(q.m.rank)).forEach(q=>this.fill(q,at(q)));const rest=L.filter(q=>!Monsters3D.isBoss(q.m.rank));for(let k=1;k<=Monsters3D.MAX_GROUPS*3&&rest.some(q=>q.want==null||q.herds.length<q.want&&!q.skip);k++)rest.forEach(q=>{if(!q.skip)this.fill(q,at(q),k);});},   // openAt, planet: Monster Studio's map (one planet, one hour)
  // a free, dry, flat spot of the area; you = keep out of your sight
  spot(P,r,rise,avoid,gap,q,you){const w=P.w,s=q.s,hint=Monsters3D.areaHint(w,s),N=s.area==='any'?220:900,wet=s.area==='water',far=s.area==='spot'?-99:hint?5:26,keepOff=hint?Math.min(48,hint.r*.55):48;   // a small place you stand in: they rise out of the ground a few steps away
    for(let n=0;n<N;n++){const k=n/N,u=hint?from(hint.c,someTan(hint.c),Math.sqrt(Math.random())*hint.r,w.R):V().set(R(-1,1),R(-1,1),R(-1,1)).normalize();
      if(arc(u,V(0,1,0),w.R)<far+Math.min(r,6))continue;if(you&&arc(u,you,w.R)<keepOff*(1-k*(hint?0:.6)))continue;if(avoid.some(a=>arc(a,u,w.R)<Math.min(gap,hint?hint.r*.5:1e9)*(1-k*.85)))continue;
      if(s.area!=='any'&&!Monsters3D.areaOk(w,u,s))continue;if(wet){if(solidAt(P,u,1))continue;return u;}if(!dryFlat(P,u,hint?Math.min(r,3):r*(s.area==='any'?1:1-k*.6),rise*(1+k*(s.area==='any'?1:2.5)),wadeOf(s)))continue;if(solidAt(P,u,r*.5*(s.area==='any'?1:1-k*.7)))continue;return u;}return null;},
  // bring in what is missing of a slot
  fill(q,you,upTo){const {P,m,s}=q,w=P.w,used=this.used[P.i],boss=Monsters3D.isBoss(m.rank),want=boss?s.groups:Math.max(1,Math.round(s.groups*this.o.herds));if(this.t<(q.backAt||0)){q.skip='cap';q.want=want;q.retry=q.backAt;return;}const to=Math.min(want,upTo||want);q.skip=null;q.want=want;q.retry=this.t+8;
    if(!Monsters3D.hasArea(w,s.area)){q.skip='none';return;}   // no such place on this planet
    if(s.area==='spot'&&!s.u){q.skip='nospot';return;}
    const swim=!!CREATURES[m.model].swim;if(s.area==='water'&&!swim&&!CREATURES[m.model].hover){q.skip='drown';return;}let tun=s.area==='cave'?Monsters3D.tunnels(w).filter(g=>(swim?g.wet:CREATURES[m.model].hover||!g.wet)&&(!s.near||arc(g.c,V(...s.u),w.R)<=s.r_m)):[];if(!swim&&s.area==='cave'&&!tun.length)tun=Monsters3D.tunnels(w).filter(g=>!s.near||arc(g.c,V(...s.u),w.R)<=s.r_m);   // only flooded ones: they walk on its floor
    if(swim&&s.area!=='water'&&!tun.length){q.skip='dry';return;}
    if(s.area==='cave'){const L=swim?[]:(w.regions||[]).filter(g=>g.type==='cave'&&(!s.near||arc(g.c,V(...s.u),w.R)<=s.r_m));for(let i=q.herds.length;i<to;i++){let g=L[i%L.length];
        // a painted tunnel: roomy enough for it if there is one, away from the other groups and from you
        if(tun.length&&(i>=L.length)){const fit=tun.filter(e=>e.cap>=m.size_m),top=Math.max(...tun.map(e=>e.cap)),T=fit.length&&!boss?fit:tun.filter(e=>e.cap>=(boss||!fit.length?top*.98:0));let bs=-1;for(let j=0;j<14;j++){const e=pick(T),d=Math.min(60,...used.map(a=>arc(a,e.c,w.R)),...(you?[arc(you,e.c,w.R)]:[]))+Math.random()*8;if(d>bs){bs=d;g=e;}}}
        if(!g){q.skip='none';return;}if(!this.herd(q,g.c.clone(),{cave:g}))return;}return;}
    for(let i=q.herds.length;i<to;i++){let u=null;const r=boss?m.size_m*.8:6;
      if(s.area==='any'&&!boss&&!you&&!this.herds.some(h=>h.P===P&&!h.boss)){for(let j=0;j<60&&!u;j++){const c=from(V(0,1,0),someTan(V(0,1,0)),R(24,34),w.R);if(dryFlat(P,c,5,2)&&!solidAt(P,c,2.5))u=c;}}   // one herd in sight of where you start
      if(!u)u=this.spot(P,r,boss?3:2.2,used,boss?46:CREA.spacingM,q,you);if(!u){q.skip='full';return;}if(!this.herd(q,u,{}))return;}},
  alive(P){if(!this.on)return this.list.length;let n=0;for(const c of this.list)if(c.P===P)n++;return n;},
  herd(q,u,o){const {P,m,s,id}=q,w=P.w,k=Monsters3D.kind(id),fly=k.hover,swim=!!k.swim;let n=m.herd[0]+((Math.random()*(m.herd[1]-m.herd[0]+1))|0);n=Math.min(n,this.cap-this.alive(P)-(m.leader?1:0));
    if(n<1){q.skip='cap';return false;}const total=n+(m.leader?1:0),h={P,kind:id,slot:q,name:m.name,rank:m.rank,boss:Monsters3D.isBoss(m.rank),cave:!!o.cave,all:[],hurry:false,u:u.clone()};
    const cv=o.cave,keep=cv?0:s.area==='spot'||s.near?s.r_m:Monsters3D.REGION[s.area]?((cv||(w.regions||[]).filter(g=>g.type===Monsters3D.REGION[s.area]).sort((a,b)=>arc(a.c,u,w.R)-arc(b.c,u,w.R))[0]||{}).rad||0)*1.05:0;
    const hub=s.area==='spot'||s.near&&!cv?V(...s.u):keep?(w.regions.filter(g=>g.type===Monsters3D.REGION[s.area]).sort((a,b)=>arc(a.c,u,w.R)-arc(b.c,u,w.R))[0]).c.clone():null;
    const add=(at,lead)=>{const crown=lead&&m.leader,c=mk(P,id,at,{lead,crown,role:h.boss?m.rank:crown?'leader':'mob',herd:h,swim,wade:!swim&&!fly&&wadeOf(s,cv),cave:cv||null,under:!!(cv&&cv.painted),keep});
      c.roll=[Math.random(),h.boss?1:crown?R(.95,1.08):R(.88,1.12)];this.tune(c);if(hub){c.home=hub.clone();}else if(cv)c.home=cv.c.clone();h.all.push(c);return c;};
    const L=add(u,true);h.lead=L;L.until=R(2,14);
    for(let i=1;i<total;i++){let at=null;for(let j=0;j<12&&!at;j++){const e=from(u,someTan(u),R(1.5,4)+L.size*k.r+Math.sqrt(i)*L.size*k.r*1.3,w.R);if(cv&&cv.painted?standable(P,e,L,null):(swim?w.wetU(e):fly||!wetFor(w,e,wadeOf(s,cv)))&&!solidAt(P,e,.6)&&(!cv||arc(e,cv.c,w.R)<cv.rad*.85))at=e;}add(at||u,false);}
    h.all.forEach(c=>{newSlot(c);this.list.push(c);});if(this.live)h.all.forEach(c=>{c.born=this.t;});this.herds.push(h);q.herds.push(h);this.used[P.i].push(h.u);if(this.onChange)this.onChange();return true;},
  // everything about a creature that its monster's settings decide, except where it stands. Also live, on one that is already walking
  tune(c){const {m,s}=c.herd.slot,k=Monsters3D.kind(c.kind),lo=m.level[0],size0=c.size,file0=c.file;c.k=k;c.file=Monsters3D.modelOf(c.kind);
    c.level=Math.max(1,Math.min(100,lo+Math.floor(c.roll[0]*(m.level[1]-lo+1))+s.levels_add+(c.crown?m.leader_levels:0)));c.size=Monsters3D.sizeAt(m,c.level)*c.roll[1]*(c.crown?m.leader_size_pct/100:1);
    if(c.crown&&k.lead&&LIB[k.lead]!=='missing'&&CREATURES[k.lead]){const kl=CREATURES[k.lead];c.file=k.lead;c.k=Object.assign({},k,{base:kl.base,y0:kl.y0,cx:kl.cx,cz:kl.cz,yaw:kl.yaw,walk:kl.walk,run:kl.run,r:kl.r,lift:kl.lift});}
    if(this.o.near)c.size=Math.min(c.size,c.P.w.R*.2);if(c.cave)c.size=Math.min(c.size,c.cave.cap||c.cave.rad*.42);const hpK=c.max?c.hp/c.max:1;c.max=Monsters3D.stat(m,'hp',c.level);c.hp=c.max*hpK;c.roam=c.cave?Math.max(4,c.cave.rad*.85):c.keep?Math.min(m.roam_m,c.keep):m.roam_m;
    if(c.g&&(c.size!==size0||c.file!==file0))freeBody(c);},   // a new body, on the same spot, the next time it is drawn
  drop(h){if(this.on&&h.boss&&h.all.every(c=>c.dead||c.away))h.slot.backAt=Math.max(...h.all.map(c=>c.backAt||0));   // a boss you beat stays beaten for its time, also if you leap away and return
    for(const c of h.all){freeBody(c);c.dropped=true;const i=this.list.indexOf(c);if(i>=0)this.list.splice(i,1);}for(const L of [this.herds,h.slot.herds]){const i=L.indexOf(h);if(i>=0)L.splice(i,1);}const u=this.used[h.P.i],i=u.indexOf(h.u);if(i>=0)u.splice(i,1);if(this.onChange)this.onChange();},
  // the clock: twice a second one look at who should be here. Nothing pops in or out in front of you
  spawnTick(t,you){if(this.todo.length)this.fillSome(you);if(t<this.nextSpawn)return;this.nextSpawn=t+.5;this.live=t>1;if(this.o.near)this.arrive(this.o.near(),you);
    for(const q of this.slots){const on=this.open(q);
      if(on){q.herds.forEach(h=>{h.leaving=false;});if(!q.was||(q.skip==='full'||q.skip==='cap')&&t>q.retry)this.fill(q,you&&you.P===q.P?you.u:V(0,-1,0));}   // no room? again in a few seconds
      else for(const h of q.herds.slice()){if(!h.leaving){h.leaving=true;h.lead.dest=null;h.leftAt=t;}const d=you&&you.P===h.P?Math.min(...h.all.map(c=>arc(c.u,you.u,h.P.w.R))):1e9;if(d>45||(d>22&&t-h.leftAt>50))this.drop(h);}
      q.was=on;}},
  // another planet is near: its life goes on the list, first the bosses, then what is close to where you come down
  arrive(on,you){if(on.length===this.on.length&&on.every(i=>this.on.includes(i)))return;const was=this.on;this.on=on;this.todo=this.todo.filter(e=>on.includes(e.q.P.i));
    for(const q of this.slots){const i=q.P.i;if(!on.includes(i)||was.includes(i)||!this.open(q))continue;q.was=true;q.skip=null;const boss=Monsters3D.isBoss(q.m.rank),d=q.s.u?arc(V(...q.s.u),V(0,1,0),q.P.w.R):120;
      for(let k=1;k<=(boss?1:Math.max(1,Math.round(q.s.groups*this.o.herds)));k++)this.todo.push({q,k:boss?99:k,o:boss?-1:(k-1)*1000+d});}
    this.todo.sort((a,b)=>a.o-b.o);},
  fillSome(you){const t0=performance.now();while(this.todo.length&&performance.now()-t0<4){const {q,k}=this.todo.shift();if(q.skip!=='cap'&&q.was)this.fill(q,you&&you.P===q.P?you.u:null,k);}},
  /* the studio saved. Only the monsters in only (ids) change, and they stay where they are: size, levels, name, pace and temper
     go onto the creatures that already walk here; another group size, leader or rank = a new group on the same ground; another
     place = new ground, out of your sight */
  reload(only,you){this.W=Monsters3D.world();const old=this.slots.filter(q=>only.includes(q.id)),n=this.slots.length-old.length,go=[];this.slots=this.slots.filter(q=>!only.includes(q.id));this.plan(only);
    const same=(a,b,L)=>L.every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
    for(const q of this.slots.slice(n)){q.was=this.open(q);const i=old.findIndex(o=>o.id===q.id&&o.P===q.P&&same(o.s,q.s,['area','u','r_m','near']));if(i<0){if(q.was)go.push(q);continue;}
      const o=old.splice(i,1)[0],keep=same(o.m,q.m,['model','rank','herd','leader']);
      for(const h of o.herds.slice()){if(q.herds.length>=(Monsters3D.isBoss(q.m.rank)?q.s.groups:Math.max(1,Math.round(q.s.groups*this.o.herds)))){this.drop(h);continue;}
        if(keep){h.slot=q;h.name=q.m.name;q.herds.push(h);h.all.forEach(c=>{this.tune(c);newSlot(c);});}else{const u=h.lead.u.clone(),cv=h.lead.cave;this.drop(h);this.herd(q,u,cv?{cave:cv}:{});}}
      if(q.was)go.push(q);}
    old.forEach(q=>q.herds.slice().forEach(h=>this.drop(h)));this.fillAll(go,you);if(this.onChange)this.onChange();},
  // the Worldwalker, in or out
  setWalker(on){if(on===!!this.walker)return;if(on){this.P.forEach((P,i)=>{if(P.def.walker)this.placeWalker(P,this.used[i]);});if(this.walker)this.walker.build();return;}
    const W=this.walker;if(W.g&&W.g.parent)W.g.parent.remove(W.g);W.P.walker=null;this.walker=null;},
  // Play: a monster you asked for gets in even when the world is full. The furthest-down common groups give way
  room(n,id){for(let i=this.herds.length-1;i>=0&&this.list.length+n>this.cap;i--)if(!this.herds[i].boss&&this.herds[i].kind!==id)this.drop(this.herds[i]);},
  // the sleeping hill: within sight of the start, on the flattest dry ground there
  placeWalker(P,used){const w=P.w,s=WALK.scale*this.o.walker*(w.R/120),N=V(0,1,0);let best=null,bs=1e9;
    for(let i=0;i<150;i++){const u=from(N,someTan(N),R(88,125)*w.R/120,w.R);let sc=0;const f=someTan(u);for(let j=0;j<10;j++){const q=from(u,turn(u,f,TAU/10),R(10,38)*s/2.2,w.R);sc+=Math.abs(w.hU(q)-w.hU(u))*.6+(w.wetU(q)?4:0);}
      if(w.wetU(u)||inCaveZone(P,u,30*s/2.2))sc+=60;(w.regions||[]).forEach(g=>{if(arc(u,g.c,w.R)<(g.rad||20)+34*s/2.2)sc+=40;});for(const a of used)if(arc(a,u,w.R)<40*s/2.2)sc+=40;if(sc<bs){bs=sc;best=u;}}
    const W=this.walker=new Walker(P,best,s);W.f.copy(tan(best,N));turn(best,W.f,R(.5,1.1)*pick([-1,1]));P.walker=W;
    // nothing grows through it
    for(const it of w.items){const d=arc(it.u,best,w.R);if(d<34*s&&!it.dead){const q=tan(best,it.u,_t2),z=q.dot(W.f)*d,x=Math.sqrt(Math.max(0,d*d-z*z));if(x<11*s&&z<30*s&&z>-27*s){it.dead=true;it.mesh.visible=false;it.regrowAt=0;}}}},
  build(){for(const c of this.list)if(!c.g)c.want0=true;if(this.walker)this.walker.build();
    this.shadows=this.P.map(P=>{const n=Monsters3D.MAX_ALIVE+4,g=new THREE.CircleGeometry(1,18);g.rotateX(-Math.PI/2);
      const m=new THREE.InstancedMesh(g,nb(new THREE.MeshBasicMaterial({color:0x05060c,transparent:true,opacity:.3,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),n);m.frustumCulled=false;m.count=0;m.renderOrder=-4;P.w.root.add(m);return m;});},
  /* per frame. camS = the camera in the scene, you = {P, u} the planet + spot of your fighter (or null) */
  update(dt,camS,you){dt=Math.min(.1,dt);this.t+=dt;this.frame++;const t=this.t;this.you=you;let drawn=0,full=0;this.spawnTick(t,you);
    const cams=this.P.map(P=>{const r=P.w.root;return V().copy(camS).sub(r.position).applyQuaternion(_q.copy(r.quaternion).invert());}),sh=this.P.map(()=>0);
    for(const c of this.list){if(c.fadeAt!=null&&t>=c.fadeAt+1){c.fadeAt=null;freeBody(c);c.away=true;}if(c.away){if(t>=c.backAt)this.back(c,you);if(c.away)continue;}const P=c.P,w=P.w;if(!w.root.visible){if(c.g)c.g.visible=false;c.acc+=dt;if(c.acc<1/CREA.thinkHz)continue;}
      const C=cams[P.i],cd=C.length(),d=_t.copy(c.u).multiplyScalar(w.R+(c.y||0)).distanceTo(C),max=c.boss?CREA.bossM:CREA.drawM;
      // over the horizon? the arc the camera can see + the arc a thing this tall can be seen from
      const hz=Math.acos(Math.min(1,w.R/Math.max(w.R,cd)))+Math.acos(w.R/(w.R+c.size*1.3+10)),seen=w.root.visible&&d<max&&C.angleTo(c.u)<hz;
      const every=!seen?0:d<CREA.fullM?1:d<CREA.midM?2:4;
      if(c.dead&&t>c.reviveAt)this.revive(c);
      const busy=c.dead||c.hold||(t<c.playUntil&&(c.play==='hurt'||c.play==='attack'));if(busy){c.spd=0;if(c.faceTo&&!c.dead)face(c,c.faceTo,dt,c.k.turn*2);}
      if(!seen){if(c.g)c.g.visible=false;if(c.dead)c.hov=0;c.acc+=dt;if(c.acc<1/CREA.thinkHz)continue;const a=Math.min(1,c.acc);c.acc=0;if(!busy){this.think(c,a,t,you);steer(c,a,t);}c.y=null;continue;}
      drawn++;if(!busy){this.think(c,dt,t,you);steer(c,dt,t);}
      if(!c.g){if(c.nobody||!LIB[c.file]){if(!c.nobody)buildBody(c);continue;}if(this.made!==this.frame||this.madeN<2){if(this.made!==this.frame){this.made=this.frame;this.madeN=0;}this.madeN++;buildBody(c);}if(!c.g)continue;}   // two new bodies a frame at most: no hitch
      c.g.visible=true;if(c.born!=null){const g=Math.min(1,(t-c.born)/.9);c.g.scale.setScalar(Math.max(.02,g*g*(3-2*g)));if(g>=1)c.born=null;}
      if(c.fadeAt!=null&&t>=c.fadeAt){const g=1-(t-c.fadeAt)/.9;if(g<=0){c.fadeAt=null;freeBody(c);c.away=true;continue;}c.g.scale.setScalar(Math.max(.02,g*g));}c.adt=(c.adt||0)+dt;place(c,dt,t,every===1);const inkOn=d<CREA.inkM*(c.boss?2.5:1);if(c.inkOn!==inkOn){c.inkOn=inkOn;c.inks.forEach(i=>i.visible=inkOn);}
      if((this.frame+c.id)%every===0){animate(c,c.adt,t);c.adt=0;if(every===1)full++;}
      if(d<CREA.midM){const S=this.shadows[P.i];if(sh[P.i]<S.instanceMatrix.count){const r=c.size*c.k.r*(c.k.hover?.7:1);_t.copy(c.u).multiplyScalar(w.R+c.y+.05);basis(c.u,c.f,_q);const L=c.file==='elk'||c.file==='elephant'||c.file==='rabbit'?1.35:c.file==='helldrake'?1.7:c.file==='titanoboa'?1.2:1;_m.compose(_t,_q,_t2.set(r*(c.file==='titanoboa'?.35:.85),1,r*L));S.setMatrixAt(sh[P.i]++,_m);}}}
    this.shadows.forEach((S,i)=>{S.count=sh[i];S.instanceMatrix.needsUpdate=true;});
    const W=this.walker;if(W){if(W.roarT>0)W.roarT-=dt;W.step(dt,t,you,(k,a,u)=>this.event(k,a,u));if(W.g){W.g.visible=true;if(W.P.w.root.visible)W.pose(t);}}
    this.stepPuffs(dt,camS);this.lod.drawn=drawn;this.lod.full=full;},
  think(c,dt,t,you){if(this.fighter&&this.fighter(c,dt,t,you))return;   // wildfight.js: in a fight (true = it decided)
    if(c.lead&&c.herd.leaving&&!c.k.stay&&!walkerThreat(c))leave(c,t,you);else if(c.lead)thinkLead(c,t,you);else thinkMob(c,t,you);
    if(c.state==='watch'&&you&&you.P===c.P){if(t>c.until-7.2)face(c,you.u,dt);}
    if(c.roar&&c.g&&c.spd<.3&&(c.state!=='watch'||t>c.until-5)){c.roar=false;if(play(c,'special',t))this.event('roar',c);else play(c,'idle2',t);}},
  /* being hit, attacking, dying (no damage or fighting yet: these only play the clips). to = a planet spot to face, or null */
  hurt(c,to){if(!c||c.dead)return false;c.faceTo=to||null;return play(c,'hurt',this.t);},
  attack(c,to){if(!c||c.dead)return false;c.faceTo=to||null;return play(c,'attack',this.t);},
  kill(c,reviveS){if(!c||c.dead)return false;c.dead=true;c.fight=null;c.flee=null;c.deadAt=this.t;c.reviveAt=this.t+(reviveS||R(20,25));c.play=null;c.playUntil=0;c.dest=null;c.want=0;c.spd=0;c.hv=0;if(c.cur==='death')c.cur=null;this.event('die',c);return true;},
  // beaten (wildfight.js): death, it lies there lieS, sinks away, and is back after backS near its group, out of your sight
  slay(c,backS,lieS){if(!this.kill(c,1e9))return false;c.fadeAt=this.t+(lieS==null?8:lieS)+(c.act&&c.act.death?c.act.death.getClip().duration:0);c.backAt=this.t+Math.max(backS,(lieS||8)+3);return true;},
  back(c,you){const h=c.herd,P=c.P,w=P.w,mate=h&&h.all.find(o=>o!==c&&!o.dead&&!o.away),at=mate?mate.u:h?h.u:c.home;c.backAt=this.t+3;
    for(let i=0;i<20;i++){const u=from(at,someTan(at),R(2,9)+c.size*c.k.r*2,w.R);if(you&&you.P===P&&arc(u,you.u,w.R)<60)continue;if(!standable(P,u,c,null))continue;
      Object.assign(c,{u,f:someTan(u),y:null,away:false,dead:false,fadeAt:null,hov:c.k.hover||0,hv:0,lift:0,hold:false,state:'rest',until:this.t+R(2,6),dest:null,spd:0,hp:c.max,born:this.t,cur:null,play:null,playUntil:0});c.reviveAt=0;return true;}
    return false;},
  revive(c){c.dead=false;c.hov=c.k.hover||0;c.hv=0;c.state='rest';c.until=this.t+R(2,6);c.dest=null;},   // gets up after a while (no respawn rules yet)
  // the nearest living creature to spot u on planet P (bosses too), within maxM metres
  nearest(P,u,maxM){let b=null,bd=maxM||1e9;for(const c of this.list){if(c.P!==P||c.dead||c.away)continue;const d=arc(c.u,u,P.w.R);if(d<bd){bd=d;b=c;}}return b;},
  event(k,a,u){if(this.onEvent)this.onEvent(k,a,u);const W=this.walker;
    if(k==='foot'){const w=a.P.w,rr=5.2*a.s/WALK.scale*1.25;let n=0;for(const it of w.items){if(it.dead)continue;const d=arc(it.u,u,w.R);if(d>rr+Math.min(3,it.cols&&it.cols[0]?it.cols[0].r:0))continue;if(++n>6)break;const dir=tan(u,it.u);
          try{if(it.group==='buildings')w.hitItem(it,500,0,dir);else if(it.breakable)w.breakItem(it,dir,20);}catch(e){console.error(e);}}   // what it steps on goes flat (it grows back as set in World Studio 3D)
      for(let i=0;i<9;i++)this.puff(a.P,from(u,someTan(u),R(5,8)*a.s/2.2,w.R),R(1.6,3.4)*a.s/2.2,R(.9,1.6),u);}
    else if(k==='crumble')for(let i=0;i<3;i++)this.puff(a.P,from(a.u,someTan(a.u),R(12,30)*a.s/2.2,a.P.w.R),R(2,4.5)*a.s/2.2,R(1,2),a.u);
    else if(k==='up')for(let i=0;i<16;i++)this.puff(a.P,from(a.u,someTan(a.u),R(14,34)*a.s/2.2,a.P.w.R),R(3,5)*a.s/2.2,R(1.4,2.4),a.u);},
  // dust: soft balls that swell, drift out and shrink away (shared shape and colour per planet)
  puff(P,u,size,life,c){if(!P.w.root.visible)return;let p=this.puffs.find(q=>q.t>=q.life);if(!p){if(this.puffs.length>=70)return;p={m:new THREE.Mesh(Pop.ball||(Pop.ball=new THREE.IcosahedronGeometry(1,1)),null)};this.puffs.push(p);}
    P.dust=P.dust||nb(new THREE.MeshToonMaterial({color:new THREE.Color(P.w.pal.dirt||0xb8a890).lerp(new THREE.Color(0xffffff),.35),gradientMap:grad}));
    if(p.m.parent!==P.w.root)P.w.root.add(p.m);p.m.material=P.dust;p.P=P;p.u=u.clone();p.d=tan(u,c).multiplyScalar(-1);p.size=size;p.life=life;p.t=0;p.h=P.w.hU(u);p.v=R(3,8);p.up=R(.8,2.6);p.m.visible=true;},
  stepPuffs(dt,cam){for(const p of this.puffs){if(p.t>=p.life)continue;p.t+=dt;const q=p.t/p.life;if(q>=1){p.m.visible=false;continue;}const o=1-Math.pow(1-q,2);
      p.m.position.copy(p.u).multiplyScalar(p.P.w.R+p.h+p.size*.35+p.up*o*2).addScaledVector(p.d,p.v*o);let s=p.size*Math.min(1,q*7)*(q<.4?1:1-(q-.4)/.6);
      if(cam){p.P.w.root.localToWorld(_t.copy(p.m.position));s*=Math.max(0,Math.min(1,(_t.distanceTo(cam)-3)/(p.size*3)));}   // never a ball in your face
      p.m.scale.setScalar(Math.max(.01,s));}},
  dispose(){for(const c of this.list)freeBody(c);
    if(this.walker&&this.walker.g){this.walker.g.parent&&this.walker.g.parent.remove(this.walker.g);this.walker.g=null;}
    (this.shadows||[]).forEach(s=>{s.parent&&s.parent.remove(s);s.geometry.dispose();s.material.dispose();});this.puffs.forEach(p=>p.m.parent&&p.m.parent.remove(p.m));this.puffs=[];this.P.forEach(P=>{if(P.dust){P.dust.dispose();P.dust=null;}});this.list=[];this.herds=[];this.slots=[];this.walker=null;},
};
const api={load,LIB,Pop,Walker,arc,from,tan,someTan,turn,standable,solidAt,WALK,buildBody,freeBody,angleTo,face,walkV,runV,play,source:null};
return api;
})();
