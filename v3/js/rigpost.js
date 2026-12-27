'use strict';
/* Rig layers (Daniel 2026-12-15, "advanced rigging"): small pose fix-ups that run AFTER the clip, every frame, on a
   .glb fighter (glbody.js glbAnim). They never touch the skeleton, the skin, the clips or a RIG_SPEC bone's setup:
   they only nudge this frame's pose, and every bone they nudge is put back before the next clip update
   (rigRestore), so nothing builds up. Settings > Rig layers turns each one on / off; all off = exactly the old code
   path (glbAnim's cross-fade, no post pass).

   - Inertialization (settings.rigInert): a move switch jumps straight to the new clip (it leads from its first
     frame, no blending in of the old move) and only the pose difference at the switch is smoothed away over
     rigInertMs, with a quintic that starts at the old move's speed (Bollo, "Inertialization", GDC 2018). Replaces
     the cross-fade.
   - Feet on the ground (settings.rigFeet): standing / running / attacking on the ground, each foot follows the
     terrain under it (hills, the planet's curve, craters), and a PLANTED foot (the clip has its sole within 12 cm of
     the floor, or sunk into it) lands exactly on the ground and tilts to the slope; the hips drop for the lower foot;
     each leg is re-solved with two-bone IK (the knee keeps bending in its own plane). A lifted foot keeps the clip's
     height over the ground under it. Sole height = the foot / toe joints' bind-pose heights.
   - Look at the target (settings.rigLook): neck + head turn toward the opponent's head (clamped, smoothed, eased
     out in K.O. / flips / when the target is behind; lighter during a move).

   - Forearm twist (settings.rigTwist): every body gets 3 twist bones per forearm at load (rigTwistPrep: leaves under
     ForeArm at 1/3, 2/3 and the wrist, bind poses = the forearm's own frame moved along it). The forearm's skin weight
     is shared out along its length between ForeArm and them; each turns 1/3, 2/3, 3/3 of the hand's roll about the
     forearm (swing-twist), so a rolled wrist turns the forearm like a real one instead of pinching (the
     candy-wrapper of linear skinning). Not turning (off) they sit exactly on ForeArm, so the skin is the same.

   - Stride matching (settings.rigStride): a looping run / walk / sprint clip plays at the rate that makes its planted
     foot travel at the fighter's real ground speed (clip speed measured once per clip on a scratch copy: the lower
     foot's ground speed while it is down), within 0.6x .. 2x, eased. No more feet skating at sprint speeds or
     treading on the spot when slowed. Off = every loop at 1x, as before.

   Rest data comes from the skin's bind pose (inverse bind matrices), never from the scene's current pose. */
const RIG_SKIP=/^Swing_/;                 // swing bones: char3d.js springs them itself
const RIG_INERT_ACT_MS=80,RIG_FEET_MAXD=.35,RIG_FEET_RATE=8,RIG_LOOK_RATE=6;
const RIG_LOOK_YAW=70*Math.PI/180,RIG_LOOK_PITCH=35*Math.PI/180,RIG_LOOK_BEHIND=125*Math.PI/180;
const _rq=new THREE.Quaternion(),_rq2=new THREE.Quaternion(),_rq3=new THREE.Quaternion(),_rqI=new THREE.Quaternion(),_rm=new THREE.Matrix4();
const _rv=new THREE.Vector3(),_rv2=new THREE.Vector3(),_rv3=new THREE.Vector3(),_rv4=new THREE.Vector3(),_rv5=new THREE.Vector3(),_rUp=new THREE.Vector3(0,1,0),_rE=new THREE.Euler(0,0,0,'YXZ');
function rigOn(){return !!(settings.rigInert||settings.rigFeet||settings.rigLook||settings.rigTwist);}   // (stride matching runs in glbAnim itself: rigStride)
/* once per fighter copy (glbBuild): bones by name, the bones the layers may move, bind-pose data */
function rigSetup(G){const B={},list=[];
  G.model.traverse(o=>{if(o.isBone&&o.name){if(!B[o.name])B[o.name]=o;if(!RIG_SKIP.test(o.name))list.push(o);}});
  const bind={};G.model.traverse(o=>{if(!o.isSkinnedMesh||!o.skeleton)return;const S=o.skeleton;
    S.bones.forEach((b,i)=>{if(!b||bind[b.name]||!S.boneInverses[i])return;_rm.copy(S.boneInverses[i]).invert();
      const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();_rm.decompose(p,q,s);bind[b.name]={p,q};});});
  const n=list.length;
  G.rig={B,list,bind,keepQ:list.map(()=>new THREE.Quaternion()),keepP:list.map(()=>new THREE.Vector3()),kept:false,
    snapQ:list.map(()=>new THREE.Quaternion()),snapP:list.map(()=>new THREE.Vector3()),prevQ:list.map(()=>new THREE.Quaternion()),prevP:list.map(()=>new THREE.Vector3()),
    snapped:false,snapDt:0,inert:null,
    legs:['Left','Right'].map(s=>({a:B[s+'UpLeg'],b:B[s+'Leg'],c:B[s+'Foot'],sole:[B[s+'Foot'],B[s+'ToeBase'],B[s+'Toe_End']].filter(Boolean)})).filter(l=>l.a&&l.b&&l.c),
    twist:['Left','Right'].map(s=>({f:B[s+'ForeArm'],h:B[s+'Hand'],t:[1,2,3].map(i=>B[s+'ForeArmTwist'+i]),qb:bind[s+'ForeArm']&&bind[s+'Hand']?bind[s+'ForeArm'].q.clone().invert().multiply(bind[s+'Hand'].q):null})).filter(a=>a.f&&a.h&&a.qb&&a.t.every(Boolean)),
    feetW:0,lookW:0,dy:0,dp:0,n};
  return G.rig;}
/* before the mixer writes this frame: bones the layers moved last frame go back to the clip's values, so a bone the
   current clip does not key never collects the layers' changes */
function rigRestore(G){const R=G.rig;if(!R||!R.kept)return;for(let i=0;i<R.n;i++){const b=R.list[i];b.quaternion.copy(R.keepQ[i]);b.position.copy(R.keepP[i]);}R.kept=false;}
function rigKeep(R){for(let i=0;i<R.n;i++){const b=R.list[i];R.keepQ[i].copy(b.quaternion);R.keepP[i].copy(b.position);}R.kept=true;}
/* ---------- inertialization ---------- */
/* quintic decay of x0 (with start speed v0) to 0 over tf (Bollo); returns x(t) */
function rigQuintic(x0,v0,tf,t){if(t>=tf||tf<=0)return 0;
  const a0=(-8*v0*tf-20*x0)/(tf*tf),A=-(a0*tf*tf+6*v0*tf+12*x0)/(2*Math.pow(tf,5)),Bq=(3*a0*tf*tf+16*v0*tf+30*x0)/(2*Math.pow(tf,4)),
    C=-(3*a0*tf*tf+12*v0*tf+20*x0)/(2*tf*tf*tf);
  return A*Math.pow(t,5)+Bq*Math.pow(t,4)+C*t*t*t+a0*.5*t*t+v0*t+x0;}
/* a move switch (glbAnim, inertialization on): remember the pose shown so far; the offsets are taken after the new
   clip's first update (rigInertStart) */
function rigInertArm(G,ms){const R=G.rig;if(!R||!R.snapped)return;R.inert={arm:true,tf:Math.max(.01,ms/1000)};}
function rigInertStart(R){const I=R.inert,dt=R.snapDt;I.arm=false;I.t=0;I.b=[];const tf=I.tf;
  for(let i=0;i<R.n;i++){const b=R.list[i];
    // rotation offset (shown -> new), as an axis + angle
    _rq.copy(R.snapQ[i]).multiply(_rq2.copy(b.quaternion).invert());if(_rq.w<0){_rq.x=-_rq.x;_rq.y=-_rq.y;_rq.z=-_rq.z;_rq.w=-_rq.w;}
    let ang=2*Math.acos(Math.min(1,_rq.w)),s=Math.sqrt(Math.max(0,1-_rq.w*_rq.w));const ax=s>1e-6?new THREE.Vector3(_rq.x/s,_rq.y/s,_rq.z/s):null;
    let v0=0;if(ax&&dt>1e-4){// the shown pose's own turn speed along that axis (toward 0 only, so it never overshoots)
      _rq3.copy(R.snapQ[i]).multiply(_rq2.copy(R.prevQ[i]).invert());if(_rq3.w<0){_rq3.x=-_rq3.x;_rq3.y=-_rq3.y;_rq3.z=-_rq3.z;_rq3.w=-_rq3.w;}
      const a2=2*Math.acos(Math.min(1,_rq3.w)),s2=Math.sqrt(Math.max(0,1-_rq3.w*_rq3.w));
      if(s2>1e-6)v0=(_rq3.x/s2*ax.x+_rq3.y/s2*ax.y+_rq3.z/s2*ax.z)*a2/dt;v0=Math.min(0,v0);}
    const pd=_rv.copy(R.snapP[i]).sub(b.position),pl=pd.length();let pv=0;
    if(pl>1e-6&&dt>1e-4){pv=_rv2.copy(R.snapP[i]).sub(R.prevP[i]).dot(_rv3.copy(pd).divideScalar(pl))/dt;pv=Math.min(0,pv);}
    if(ang<1e-5&&pl<1e-6){I.b.push(null);continue;}
    I.b.push({ax,ang,v0:ax?Math.max(v0,-5*ang/tf):0,pd:pl>1e-6?pd.clone().divideScalar(pl):null,pl,pv:pl>1e-6?Math.max(pv,-5*pl/tf):0});}}
function rigInertStep(G,dt){const R=G.rig,I=R&&R.inert;if(!I)return;if(I.arm)rigInertStart(R);
  I.t+=dt;if(I.t>=I.tf){R.inert=null;return;}
  for(let i=0;i<R.n;i++){const o=I.b[i];if(!o)continue;const b=R.list[i];
    if(o.ax){const x=rigQuintic(o.ang,o.v0,I.tf,I.t);if(Math.abs(x)>1e-6)b.quaternion.premultiply(_rq.setFromAxisAngle(o.ax,x));}
    if(o.pd){const x=rigQuintic(o.pl,o.pv,I.tf,I.t);if(Math.abs(x)>1e-7)b.position.addScaledVector(o.pd,x);}}}
/* the pose as shown (clip + inertialization), kept for the next switch */
function rigSnap(R,dt){if(dt<=0&&R.snapped)return;for(let i=0;i<R.n;i++){const b=R.list[i];R.prevQ[i].copy(R.snapQ[i]);R.prevP[i].copy(R.snapP[i]);R.snapQ[i].copy(b.quaternion);R.snapP[i].copy(b.position);}
  if(!R.snapped){for(let i=0;i<R.n;i++){R.prevQ[i].copy(R.snapQ[i]);R.prevP[i].copy(R.snapP[i]);}}R.snapped=true;R.snapDt=dt;}
/* ---------- feet on the ground ---------- */
/* bone b's world rotation set to q (world), written as its local rotation */
function rigSetWorldQ(b,q){b.parent.getWorldQuaternion(_rq3);b.quaternion.copy(_rq3.invert().multiply(q));b.updateMatrixWorld(true);}
/* two-bone IK (hip a -> knee b -> ankle c) putting c on target t; the knee keeps bending in the plane it already
   bends in. Knee first (the hip-to-ankle distance), then the whole leg swings onto the target. */
function rigTwoBone(a,b,c,t){const A=a.getWorldPosition(new THREE.Vector3()),Bp=b.getWorldPosition(new THREE.Vector3()),C=c.getWorldPosition(new THREE.Vector3());
  const lab=A.distanceTo(Bp),lcb=Bp.distanceTo(C);if(lab<1e-5||lcb<1e-5)return;
  const lat=Math.min(lab+lcb-1e-4,Math.max(Math.abs(lab-lcb)+1e-4,A.distanceTo(t)));
  const cl=x=>Math.max(-1,Math.min(1,x));
  const ba=_rv.copy(A).sub(Bp).normalize(),bc=_rv2.copy(C).sub(Bp).normalize();
  const k0=Math.acos(cl(ba.dot(bc))),k1=Math.acos(cl((lab*lab+lcb*lcb-lat*lat)/(2*lab*lcb)));
  const ax=new THREE.Vector3().crossVectors(bc,ba);if(ax.lengthSq()<1e-10)return;ax.normalize();   // a straight leg: no plane, leave it
  // opening the knee = turning the shin away from the thigh about ax (bc -> away from ba)
  const qb=b.getWorldQuaternion(new THREE.Quaternion());rigSetWorldQ(b,new THREE.Quaternion().setFromAxisAngle(ax,-(k1-k0)).multiply(qb));
  const C2=c.getWorldPosition(new THREE.Vector3()),from=C2.sub(A).normalize(),to=_rv3.copy(t).sub(A).normalize();
  const qa=a.getWorldQuaternion(new THREE.Quaternion());rigSetWorldQ(a,new THREE.Quaternion().setFromUnitVectors(from,to).multiply(qa));}
function rigGround(x,z){const sx=x/K+W/2,sy=z/K+H/2;return gH(sx,sy)-planetHole(x,z);}
function rigFeet(f,G,dt){const R=G.rig;
  const want=settings.rigFeet&&R.legs.length===2&&!f.ko&&!(f.gone>0)&&!f.phantom&&onGround(f)&&f.z<=1&&!canFly(f)&&
    !f.g.rotation.x&&!f.g.rotation.z&&!GroundCheck.airName(G.cur)?1:0;
  R.feetW+=(want-R.feetW)*Math.min(1,dt*RIG_FEET_RATE);
  if(R.feetW<1e-3){R.feetW=0;return;}const w=R.feetW;
  const sc=G.model.scale.y,maxd=RIG_FEET_MAXD*Math.max(.5,(G.body.h||1.8)*sc/1.8);
  const g0=gH(f.x,f.y);G.model.updateMatrixWorld(true);const rest=R.bind;
  // per foot: the ground step under it (terrain + craters vs where the body stands); a planted foot (the clip has it
  // within a few cm of the floor, or sunk into it) also lands exactly on that ground: ankle = its bind-pose height
  const L=R.legs.map(l=>{const c=l.c.getWorldPosition(new THREE.Vector3()),gf=rigGround(c.x,c.z);
    // the sole's lowest point above the ground the body stands on: each foot joint's height minus its bind-pose height
    let lift=Infinity;l.sole.forEach(j=>{const r=rest[j.name];if(r)lift=Math.min(lift,j.getWorldPosition(_rv).y-g0-r.p.y*sc);});if(!isFinite(lift))lift=0;
    const plant=lift<=.12?1:lift>=.2?0:(.2-lift)/.08;
    const d=Math.max(-maxd,Math.min(maxd,(1-plant)*(gf-g0)+plant*(gf-g0-lift)));return {l,c,d,gf,plant};});
  const po=Math.min(0,L[0].d,L[1].d)*w;
  const hips=R.B.Hips;if(hips&&Math.abs(po)>1e-5){const hp=hips.getWorldPosition(new THREE.Vector3());hp.y+=po;hips.parent.updateMatrixWorld(true);
    hips.position.copy(hips.parent.worldToLocal(hp));hips.updateMatrixWorld(true);}
  L.forEach(({l,c,d,plant})=>{const t=c.clone();t.y+=d*w;rigTwoBone(l.a,l.b,l.c,t);
    if(plant<=0)return;   // a planted foot lies on the slope
    const e=.15,h1=rigGround(c.x+e,c.z),h2=rigGround(c.x-e,c.z),h3=rigGround(c.x,c.z+e),h4=rigGround(c.x,c.z-e);
    const n=_rv.set(-(h1-h2)/(2*e),1,-(h3-h4)/(2*e)).normalize();if(n.y<.9995){
      _rq.setFromUnitVectors(_rUp,n);_rq2.identity().slerp(_rq,Math.min(1,w*plant));
      const fq=l.c.getWorldQuaternion(new THREE.Quaternion());rigSetWorldQ(l.c,_rq2.clone().multiply(fq));}});}
/* ---------- look at the target ---------- */
function rigLook(f,G,dt){const R=G.rig,head=R.B.Head,hr=head&&R.bind.Head;let e=typeof aimOf==='function'?aimOf(f):null;
  let want=settings.rigLook&&hr&&e&&e.on&&!e.ko&&!e.phantom&&!f.ko&&!(f.gone>0)&&!f.g.rotation.x&&!f.g.rotation.z&&!/^(ko|knockdown|getup)/.test(G.cur||'')?1:0;
  if(want&&f.act&&f.act.kind!=='react')want=.55;want*=(settings.rigLookPct==null?100:settings.rigLookPct)/100;
  R.lookW+=(want-R.lookW)*Math.min(1,dt*RIG_LOOK_RATE);if(R.lookW<1e-3&&!want){R.lookW=0;R.dy=R.dp=0;return;}
  if(want)R.lookE=e;else e=R.lookE;if(!e){R.lookW=0;R.dy=R.dp=0;return;}   // no aim any more (combo.js aimOf: you, unlocked): the head eases back from the last one
  G.model.updateMatrixWorld(true);const mq=G.model.getWorldQuaternion(new THREE.Quaternion()),imq=mq.clone().invert();
  const hp=head.getWorldPosition(new THREE.Vector3());let tp;
  const eh=e.glb&&e.glb.rig&&e.glb.rig.B.Head;if(eh){e.glb.model.updateMatrixWorld(true);tp=eh.getWorldPosition(new THREE.Vector3());}
  else{tp=VA(e.x,e.y,e.z,e.h||0);tp.y+=1.5;}
  // the head's forward now (bind-pose forward = the body's +Z) and the way to the target, both in the body's frame
  const fw=_rv.set(0,0,1).applyQuaternion(_rq.copy(hr.q).invert()).applyQuaternion(head.getWorldQuaternion(_rq2)).applyQuaternion(imq);
  const to=_rv2.copy(tp).sub(hp);if(to.lengthSq()<1e-8)return;to.normalize().applyQuaternion(imq);
  const yF=Math.atan2(fw.x,fw.z),pF=Math.asin(Math.max(-1,Math.min(1,fw.y))),yT=Math.atan2(to.x,to.z),pT=Math.asin(Math.max(-1,Math.min(1,to.y)));
  let dy=((yT-yF+Math.PI)%TAU+TAU)%TAU-Math.PI,dp=pT-pF;
  if(Math.abs(dy)>RIG_LOOK_BEHIND){dy=0;dp=0;}   // behind: never wring the neck round
  dy=Math.max(-RIG_LOOK_YAW,Math.min(RIG_LOOK_YAW,dy));dp=Math.max(-RIG_LOOK_PITCH,Math.min(RIG_LOOK_PITCH,dp));
  const k=Math.min(1,dt*RIG_LOOK_RATE);R.dy+=(dy-R.dy)*k;R.dp+=(dp-R.dp)*k;
  const w=R.lookW;
  _rE.set(-(pF+R.dp*w),yF+R.dy*w,0,'YXZ');_rq.setFromEuler(_rE);_rE.set(-pF,yF,0,'YXZ');_rq2.setFromEuler(_rE).invert();
  const qW=mq.clone().multiply(_rq.multiply(_rq2)).multiply(imq);   // the turn, in the world
  const neck=R.B.Neck,parts=neck?[[neck,.4],[head,.6]]:[[head,1]];
  parts.forEach(([b,s])=>{_rq3.identity().slerp(qW,s);rigSetWorldQ(b,_rq3.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())));});}
/* ---------- forearm twist ---------- */
const RIG_TWIST_U=[1/3,2/3,1];
/* once per loaded body scene (before any copy is made): add the twist bones and share the forearm's skin weight out
   to them. Bind data only; returns how many vertices were re-weighted */
function rigTwistPrep(scene){if(!scene||scene.userData.rigTwist)return 0;scene.userData.rigTwist=true;let moved=0;
  const done=new Map();   // geometry -> its new skeleton: a mesh's outline shares the geometry, so it needs the same bones (else its forearm points shoot off to the ground)
  scene.traverse(o=>{if(!o.isSkinnedMesh||!o.skeleton)return;if(done.has(o.geometry)){o.bind(done.get(o.geometry),o.bindMatrix);return;}const S=o.skeleton,g=o.geometry;
    if(!g.attributes.skinIndex||!g.attributes.skinWeight||!g.attributes.position)return;
    if(S.bones.some(b=>b&&/ForeArmTwist\d$/.test(b.name)))return;
    const bones=S.bones.slice(),inv=S.boneInverses.map(m=>m.clone());const arms=[];
    ['Left','Right'].forEach(side=>{const fi=bones.findIndex(b=>b&&rtCanon(b.name)===side+'ForeArm'),hi=bones.findIndex(b=>b&&rtCanon(b.name)===side+'Hand');
      if(fi<0||hi<0)return;const F=bones[fi],FB=inv[fi].clone().invert(),HB=inv[hi].clone().invert();
      const E=new THREE.Vector3().setFromMatrixPosition(FB),Hp=new THREE.Vector3().setFromMatrixPosition(HB);
      const loc=Hp.clone().applyMatrix4(inv[fi]);   // the wrist in the forearm's own (bind) frame
      if(loc.lengthSq()<1e-12)return;const idx=[];
      RIG_TWIST_U.forEach((u,k)=>{let t=F.children.find(c=>c.isBone&&c.name===side+'ForeArmTwist'+(k+1));
        if(!t){t=new THREE.Bone();t.name=side+'ForeArmTwist'+(k+1);t.position.copy(loc).multiplyScalar(u);F.add(t);t.updateMatrixWorld(true);}
        bones.push(t);inv.push(FB.clone().multiply(new THREE.Matrix4().makeTranslation(loc.x*u,loc.y*u,loc.z*u)).invert());idx.push(bones.length-1);});
      arms.push({fi,idx,E,D:Hp.clone().sub(E)});});
    if(!arms.length)return;
    // weights as plain floats (a normalized byte attribute would round the split)
    let sw=g.attributes.skinWeight;if(!(sw.array instanceof Float32Array)){const a=new Float32Array(sw.count*4);for(let i=0;i<sw.count;i++){a[i*4]=sw.getX(i);a[i*4+1]=sw.getY(i);a[i*4+2]=sw.getZ(i);a[i*4+3]=sw.getW(i);}
      sw=new THREE.BufferAttribute(a,4);g.setAttribute('skinWeight',sw);}
    let si=g.attributes.skinIndex;if(!(si.array instanceof Uint16Array)){const a=new Uint16Array(si.count*4);for(let i=0;i<si.count*4;i++)a[i]=si.array[i];si=new THREE.BufferAttribute(a,4);g.setAttribute('skinIndex',si);}
    const P=g.attributes.position,v=new THREE.Vector3(),I=si.array,Wt=sw.array;
    for(let i=0;i<P.count;i++){for(const A of arms){let slot=-1;for(let j=0;j<4;j++)if(I[i*4+j]===A.fi&&Wt[i*4+j]>0){slot=j;break;}if(slot<0)continue;
      v.fromBufferAttribute(P,i).applyMatrix4(o.bindMatrix);const u=Math.max(0,Math.min(1,v.sub(A.E).dot(A.D)/A.D.lengthSq()))*3;   // 0 elbow .. 3 wrist, in thirds
      const k=Math.min(2,Math.floor(u)),f=u-k,lo=k===0?A.fi:A.idx[k-1],hi=A.idx[k],w=Wt[i*4+slot];
      if(f<1e-6&&lo===A.fi)continue;
      const free=[0,1,2,3].find(j=>j!==slot&&Wt[i*4+j]<=0);
      if(free===undefined){I[i*4+slot]=f<.5?lo:hi;moved++;continue;}   // no free influence: the nearer bone takes it all
      I[i*4+slot]=lo;Wt[i*4+slot]=w*(1-f);I[i*4+free]=hi;Wt[i*4+free]=w*f;moved++;}}
    si.needsUpdate=sw.needsUpdate=true;
    o.bind(new THREE.Skeleton(bones,inv),o.bindMatrix);done.set(g,o.skeleton);});
  return moved;}
/* each frame: the hand's roll about the forearm (its swing-twist twist part), shared out to the twist bones */
function rigTwist(G){const R=G.rig;R.twist.forEach(a=>{const q=_rq.copy(a.h.quaternion).multiply(_rq2.copy(a.qb).invert()),ax=_rv.copy(a.h.position);if(ax.lengthSq()<1e-12)return;ax.normalize();   // the hand's turn away from its bind pose
  const d=q.x*ax.x+q.y*ax.y+q.z*ax.z;let ang=2*Math.atan2(d,q.w);if(ang>Math.PI)ang-=TAU;else if(ang<-Math.PI)ang+=TAU;
  a.t.forEach((t,k)=>{t.quaternion.setFromAxisAngle(ax,ang*RIG_TWIST_U[k]);});});}
/* ---------- stride matching ---------- */
const RIG_STRIDE=/^(run|walk|sprint|run_back|run_left|run_right)(@|$)/,RIG_STRIDE_MIN=.6,RIG_STRIDE_MAX=2;
/* a locomotion clip's own ground speed (body scene units / s): the planted (lower) foot's speed along the ground while
   it is down, median over the loop; measured once on a scratch copy of the body (never the fighter's own model) */
function rigClipSpeed(body,clip){const U=clip.userData||(clip.userData={});if(U.rigV!==undefined)return U.rigV;U.rigV=0;
  let S=body.rigScratch;if(!S){const m=glbClone(body.scene);m.position.set(0,0,0);m.rotation.set(0,0,0);m.scale.set(1,1,1);
    S=body.rigScratch={m,mixer:new THREE.AnimationMixer(m),feet:['LeftFoot','RightFoot'].map(n=>m.getObjectByName(n))};}
  if(S.feet.some(x=>!x)||!(clip.duration>0))return 0;
  const act=S.mixer.clipAction(clip);act.reset();act.play();const N=48,dt=clip.duration/N,pos=[];
  for(let i=0;i<=N;i++){act.time=i*dt;S.mixer.update(0);S.m.updateMatrixWorld(true);pos.push(S.feet.map(b=>b.getWorldPosition(new THREE.Vector3())));}
  act.stop();S.mixer.uncacheAction(clip);
  /* the planted foot must sweep BACKWARD (-z, the model faces +z) and mostly straight; any other clip is left alone */
  let lo=Infinity;pos.forEach(p=>p.forEach(v=>{lo=Math.min(lo,v.y);}));const sp=[];let side=0,back=0;
  for(let i=1;i<=N;i++){const a=pos[i-1],b=pos[i],k=b[0].y<b[1].y?0:1;if(b[k].y>lo+.04||a[k].y>lo+.04)continue;
    const dz=a[k].z-b[k].z,dx=Math.abs(b[k].x-a[k].x);sp.push(dz/dt);back+=dz;side+=dx;}
  sp.sort((x,y)=>x-y);const v=sp.length>=4?sp[sp.length>>1]:0,good=sp.filter(x=>x>0).length>=sp.length*.7&&back>side;
  U.rigV=good&&v>0?v:0;return U.rigV;}
/* glbAnim, before the mixer update: the looping locomotion clip's rate */
function rigStride(f,G,name,rdt){const A=G.act;if(!A)return;const loop=A.loop===THREE.LoopRepeat;
  if(!settings.rigStride||!loop||!RIG_STRIDE.test(name)){if(G.strideR){if(loop)A.timeScale=1;G.strideR=0;}return;}
  const v=rigClipSpeed(G.body,A.getClip())*G.model.scale.x,real=Math.hypot(f.gvx||0,f.gvy||0)*K;
  if(!(v>.05)||!(real>.05))return;
  const want=Math.max(RIG_STRIDE_MIN,Math.min(RIG_STRIDE_MAX,real/v));if(!G.strideR)G.strideR=want;
  G.strideR+=(want-G.strideR)*Math.min(1,rdt*8);A.timeScale=G.strideR;}
/* glbAnim, right after the mixer: the layers, in order */
function rigPost(f,G,dt){const R=G.rig||rigSetup(G);rigKeep(R);
  if(settings.rigInert){rigInertStep(G,dt);rigSnap(R,dt);}else{R.inert=null;R.snapped=false;}
  if(settings.rigFeet||R.feetW>0)rigFeet(f,G,dt);
  if(settings.rigLook||R.lookW>0)rigLook(f,G,dt);
  if(settings.rigTwist&&R.twist.length)rigTwist(G);}
