'use strict';
/* Animation: per-frame sync of models to the sim (position, facing, lean, legs, swing, recoil, hit flash, shadows, aura, guard).
   A .glb body (f.glb) plays its rig clips instead of the stand-in lean / legs / swing (glbody.js glbAnim). */
/* Air pivot (Daniel 2026-11-28): a fighter in the air doing an action tilts its whole body up / down so it points
   straight at the target in 3D (full angle, no cap), on top of the usual yaw toward it (fighter.js). Pivots about the
   body centre (AIR_PIVOT_C m up), eases in, and eases back upright when the action ends, it lands or is hit.
   Actions whose FX Studio 3D movement says face: travel keep their travel facing (no tilt). Paint only: hits,
   reach and the sim position are untouched. */
const AIR_PIVOT_C=.9,AIR_PIVOT_EASE=10;
function airPivot(f,p,rdt){
  if(f.g.rotation.order!=='YXZ')f.g.rotation.order='YXZ';   // pitch in the fighter's own (yawed) frame
  let want=0;const a=f.act,e=aimOf(f);
  if(a&&a.kind!=='react'&&!f.ko&&f.stun<=0&&f.z>8&&e&&e.on&&!e.ko&&!e.phantom&&!(f.mv3&&(f.mv3.plan.face==='travel'||f.mv3.plan.face==='forward'||f.mv3.plan.rot))){
    const dh=Math.hypot(e.x-f.x,e.y-f.y)*K,dz=(e.z-f.z)*K;if(dh>1e-4||Math.abs(dz)>1e-4)want=Math.atan2(-dz,dh);}   // + = nose down
  f.pitch=(f.pitch||0)+(want-(f.pitch||0))*Math.min(1,rdt*AIR_PIVOT_EASE);if(Math.abs(f.pitch)<1e-4)f.pitch=0;
  // FX Studio 3D rotate steps (Daniel 2026-12-05): yaw on top of the facing, pitch (flip) + roll (cartwheel), held while the
  // action plays (fxlive.js mv3Rot); after it the body eases back upright (yaw the short way round). Body pivots (centre /
  // feet + offsets) stay still here; fixed pivots (step / start spot) already swung the feet in the plan (fx3d.js selfPlan)
  const R=f.mv3&&f.mv3.R,KS=['yaw','pitch','roll','byaw','bpitch','broll'];
  if(R){f.mvR=f.mvR||{};for(const q of KS)f.mvR[q]=R[q];f.mvR.lx=R.lx;f.mvR.ly=R.ly;f.mvR.lz=R.lz;}
  else if(f.mvR){const k=Math.min(1,rdt*AIR_PIVOT_EASE);let z=true;
    for(const q of KS){let v=((f.mvR[q]+Math.PI)%TAU+TAU)%TAU-Math.PI;v-=v*k;if(Math.abs(v)<1e-3)v=0;else z=false;f.mvR[q]=v;}
    if(z)f.mvR=null;}
  const M=f.mvR,pt=f.pitch+(M?M.pitch:0),rl=M?M.roll:0;
  f.g.rotation.y=f.face3+(M?M.yaw:0);f.g.rotation.x=pt;f.g.rotation.z=rl;if(!pt&&!rl&&!(M&&(M.lx||M.lz)))return;
  if(!M){   // air pivot alone: keep the body centre where it was
    _pivC.set(0,AIR_PIVOT_C,0).applyEuler(f.g.rotation);f.g.position.set(p.x-_pivC.x,p.y+AIR_PIVOT_C-_pivC.y,p.z-_pivC.z);return;}
  // the body pivot point: where the fixed-pivot turns alone put it, minus where the whole turn puts it
  _pivL.set(M.lx,M.ly,M.lz);_pivC.copy(_pivL).applyEuler(f.g.rotation);
  _pivE.set(f.pitch+M.pitch-M.bpitch,f.face3+M.yaw-M.byaw,M.roll-M.broll,'YXZ');_pivL.applyEuler(_pivE);
  f.g.position.set(p.x+_pivL.x-_pivC.x,p.y+_pivL.y-_pivC.y,p.z+_pivL.z-_pivC.z);}
const _pivC=new THREE.Vector3(),_pivL=new THREE.Vector3(),_pivE=new THREE.Euler(0,0,0,'YXZ');
/* ================= render sync ================= */
// Hit stop shake (Sakurai): side to side on the ground, up and down in the air, fading over the freeze; the attacker
// shakes a little (jitA .3). Offsets are in sim px (88 = 1.8 m; 3.5 px = about 7 cm, the old random jitter) across the facing.
function sync(f,rdt){if(!f.on)return;const vis=!f.ko&&f.gone<=0;f.g.visible=vis||f.ko;let jx=0,jy=0,jz=0;
  if(f.jitT>0){f.jitT-=rdt;if(hitstopMs>0){f.jitN=(f.jitN||0)+1;const fade=Math.max(0,Math.min(1,f.jitT/Math.max(f.jit0||.1,f.jitT))),A=3.5*(f.jitA||1)*(.35+.65*fade)*(f.jitN%2?1:-1);
    if(f.z>8)jz=A*.8;else{jx=-Math.sin(f.face)*A;jy=Math.cos(f.face)*A;}}}
  const p=VA(f.x+jx,f.y+jy,f.z+jz,f.h||0);
  const mvx=(f.x-f.lx),mvy=(f.y-f.ly);f.lx=f.x;f.ly=f.y;const spd=Math.min(1,Math.hypot(mvx,mvy)/12);f.lean+=(spd-f.lean)*Math.min(1,rdt*14);
  if(rdt>0){const kv=Math.min(1,rdt*14);f.gvx=(f.gvx||0)+(mvx/rdt-(f.gvx||0))*kv;f.gvy=(f.gvy||0)+(mvy/rdt-(f.gvy||0))*kv;}   // smoothed ground velocity (2D px/s): glbody.js directional clips
  f.g.position.copy(p);if(f.ko&&!f.glb){f.pose.rotation.x=Math.max(-1.45,f.pose.rotation.x-rdt*5);}
  f.face3=Math.PI/2-f.face;f.g.rotation.y=f.face3;f.sh.position.set(p.x,.02+gH(f.x,f.y),p.z);
  airPivot(f,p,rdt);f.sh.visible=vis;{const hz=Math.max(0,f.z*K);f.sh.scale.setScalar(Math.max(.35,1-hz*.035));f.sh.material.opacity=Math.max(.12,.42-hz*.012);f.aline.visible=vis&&hz>.8;if(f.aline.visible){f.aline.scale.y=hz;f.aline.position.set(f.g.position.x,hz/2+gH(f.x,f.y),f.g.position.z);}}
  const mv=!f.act&&f.stun<=0&&f.lean>.15;const ph=f.stepT/.24*TAU;f.legs[0].rotation.x=mv?Math.sin(ph)*.6:0;f.legs[1].rotation.x=-f.legs[0].rotation.x;
  // swing: slow wind-up, then a snap through the hit frame and a held follow-through
  let sw=0,twist=0;if(f.act&&f.act.kind!=='react'){const d=f.act.def;const hitAt=(d.hits&&d.hits.length?d.hits[0][0]:d.fx.length?d.fx[0][0]:d.dur*.4)||60;const tms=f.act.t*TICK;const sg=(f.ni%2?1:-1);
    if(tms<hitAt){const u=tms/hitAt;sw=-1.5*u*u*sg;twist=-.35*u*sg;}else{const u=Math.min(1,(tms-hitAt)/60);sw=(-1.5+3.3*u)*sg;twist=.45*u*sg;}}
  f.wp.rotation.y+= (sw-f.wp.rotation.y)*Math.min(1,rdt*(Math.abs(sw)>1?60:20));
  f.recoil=Math.max(0,f.recoil-rdt*4);
  if(f.glb){f.pose.rotation.set(0,0,0);f.pose.position.y=0;glbAnim(f,rdt);}   // the .glb body's own clips do the posing
  else if(!f.ko){let rx=f.lean*.28-f.recoil*.55;if(f.antic>0)rx=.35;if(f.stun>0)rx=f.stunKind==='down'?-1:-.3-f.recoil*.4;f.pose.rotation.x+=(rx-f.pose.rotation.x)*Math.min(1,rdt*24);f.pose.rotation.y+=(twist-f.pose.rotation.y)*Math.min(1,rdt*30);
    f.pose.position.y=f.antic>0?-.1:0;}
  if(f.flashT>0){f.flashT-=rdt;f.mat.emissive.setHex(0xffffff);f.mat.emissiveIntensity=Math.max(0,f.flashT/.11);}else f.mat.emissive.setHex(f.form?0x3a2a00:0);
  if(f.aura.visible){f.aura.rotation.y+=rdt*6;f.aura.children.forEach((c,i)=>{c.scale.y=.8+Math.random()*.6;});}
  f.guard.visible=f.parry>0||f.block>0;if(f.guard.visible)f.guard.material.opacity=f.parry>0?.35:.22;}
