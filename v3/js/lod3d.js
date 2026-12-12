'use strict';
/* Efficiency layers (Doodo 2026-12-12: "distance based rendering, view-based rendering each with their own defined layers and
   conditions"). A small framework: subjects (planets, the home planet's scenery, fighters) are put in ONE distance layer and
   ONE view layer each frame, and each subject's own apply() turns that into what is drawn / simulated. The planet system
   (space3d.js) registers the subjects; the numbers are World Studio 3D "Planet system" settings.

   DISTANCE LAYERS (camera -> the subject's surface, m)
     0 bubble   < bubble_m   full detail, full sim (the fight)
     1 near     < near_m     full models; planets keep their scenery; cosmetic sims every frame
     2 far      < far_m      planets = bare shells (ground, landmarks); cosmetic sims every 4th frame; fighters = stand-in + marker
     3 horizon  beyond       planets = one stand-in sphere; no cosmetic sims; fighters = marker only
   VIEW LAYERS
     in    inside the view (sphere vs the camera frustum)
     edge  just outside it (the frustum grown by EDGE_PAD of the distance): kept built, not drawn, cosmetic sims slowed
     out   behind the camera / well outside the view / hidden behind the home planet (horizon test): not drawn, sims frozen
   CONDITIONS ON TOP
     size        projected radius over BIG_PX = one layer nearer (a big planet close to the lens keeps its detail);
                 under TINY_PX = one layer farther
     hysteresis  a subject leaves a distance layer only HYST past its edge (no flicker at a border)
     stagger     subjects with stagger > 1 (the home planet's scenery: hundreds of items) are re-tested 1 / stagger of them
                 per frame
   Rates: lodRate(layer, view) = update every N frames (0 = frozen). */
const LOD={LAYERS:['bubble','near','far','horizon'],VIEWS:['in','edge','out'],EDGE_PAD:.35,BIG_PX:260,TINY_PX:3,HYST:.08,
  subs:[],frame:0,fr:new THREE.Frustum(),frE:null,m:new THREE.Matrix4(),stats:null};
// sub = {id, kind, center(out Vector3) -> scene point, radius (m), apply(sub) [reads sub.layer / sub.view], occl (true = the
//   horizon test applies), stagger (1 = every frame)}
function lodAdd(sub){sub.layer=sub.layer==null?-1:sub.layer;sub.view=sub.view||'';sub.k=LOD.subs.length;LOD.subs.push(sub);return sub;}
function lodClear(kind){LOD.subs=kind?LOD.subs.filter(s=>s.kind!==kind):[];}
// update every N frames for a layer / view (0 = frozen)
function lodRate(layer,view){if(view==='out')return 0;const r=[1,1,4,0][layer];return view==='edge'&&r?r*2:r;}
function lodDue(sub){const r=lodRate(sub.layer,sub.view);return r>0&&(LOD.frame+sub.k)%r===0;}
const _lc=new THREE.Vector3(),_ls=new THREE.Sphere(),_lo=new THREE.Vector3();
// the home planet sphere (scene) used by the horizon test: {c, r} or null
let lodOccluder=null;
// is a sphere (centre p, radius r) fully hidden behind the occluder sphere, seen from camera point C?
function lodHidden(C,p,r){const O=lodOccluder;if(!O)return false;const dO=_lo.copy(O.c).sub(C),LO=dO.length();if(LO<=O.r)return false;
  const dp=_lc.copy(p).sub(C),Lp=dp.length();if(Lp<LO)return false;   // nearer than the planet's centre: never behind it
  const aO=Math.asin(Math.min(1,O.r/LO)),ap=Math.asin(Math.min(1,r/Math.max(r,Lp))),ang=dO.angleTo(dp);
  return ang+ap<aO*.985;}
// the segment C -> q passes through the occluder (a point behind the planet's horizon)
function lodBehind(C,q){const O=lodOccluder;if(!O)return false;const d=_lc.copy(q).sub(C),L2=d.lengthSq();if(L2<1e-6)return false;
  const t=Math.max(0,Math.min(1,_lo.copy(O.c).sub(C).dot(d)/L2));const x=C.x+d.x*t-O.c.x,y=C.y+d.y*t-O.c.y,z=C.z+d.z*t-O.c.z;
  return x*x+y*y+z*z<O.r*O.r*.985;}
function lodEval(camera,C){LOD.frame++;camera.updateMatrixWorld();LOD.m.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);LOD.fr.setFromProjectionMatrix(LOD.m);
  const S=WORLD_CFG.system,edges=[S.bubble_m,S.near_m,S.far_m],tanH=Math.tan(camera.fov*Math.PI/360),hpx=(renderer.domElement.height||720)/(renderer.getPixelRatio()||1)*.5;
  const st={layer:[0,0,0,0],view:{in:0,edge:0,out:0}};
  for(const s of LOD.subs){
    if(s.stagger>1&&(LOD.frame+s.k)%s.stagger!==0&&s.layer>=0){st.layer[s.layer]++;st.view[s.view]++;continue;}
    const p=s.center(_lc.set(0,0,0)).clone(),r=s.radius,d=Math.max(0,p.distanceTo(C)-r);
    // distance layer with hysteresis
    let L=0;while(L<3&&d>edges[L]*(s.layer>L?1-LOD.HYST:s.layer>=0&&s.layer<=L?1+LOD.HYST:1))L++;
    // size condition
    const px=r/Math.max(.01,(d+r)*tanH)*hpx;if(px>LOD.BIG_PX&&L>0)L--;else if(px<LOD.TINY_PX&&L<3)L++;
    // view layer
    _ls.set(p,r);let v='in';
    if(!LOD.fr.intersectsSphere(_ls)){_ls.radius=r+(d+r)*LOD.EDGE_PAD;v=LOD.fr.intersectsSphere(_ls)?'edge':'out';}
    if(v!=='out'&&s.occl&&lodHidden(C,p,r))v='out';
    const ch=L!==s.layer||v!==s.view;s.layer=L;s.view=v;s.px=px;s.dist=d;if(ch||s.always)s.apply(s);
    st.layer[L]++;st.view[v]++;}
  LOD.stats=st;}
