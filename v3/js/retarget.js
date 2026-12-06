'use strict';
/* Clip retargeting between humanoid skeletons (three.js only; used by V3 glbody.js and Rig Forge 3D).
   The fighters' clips (characters/<name>/<name>.glb, skeleton + clips, no mesh) were solved on the placeholder body
   (characters/ual_swordsman/ual_swordsman.glb). When the body is swapped for another humanoid (Mixamo, Quaternius,
   a Blender / Rigify export ...) the clips are moved onto it here, so a new body needs no hand fixing:
   - bones are matched by RIG_SPEC (Mixamo) name; a "mixamorig" / "mixamorig:" prefix and the UE-mannequin names
     (pelvis, spine_01, upperarm_l ...) are understood (rtCanon);
   - each bone's WORLD rotation change from its rest pose is carried over, so the new skeleton's own bone axes don't
     matter, and its rest pose is lined up first (rest bone direction turned onto the clip's: T-pose vs A-pose);
   - the hips' move is scaled by hip height. Same skeleton as the clip (the placeholder) = clips used unchanged.
   Bodies must face +Z with +Y up (glTF default, as Mixamo / Blender exports do). */
const RT_UE={pelvis:'Hips',spine_01:'Spine',spine_02:'Spine1',spine_03:'Spine2',spine_04:'Spine2',spine_05:'Spine2',neck_01:'Neck',neck_02:'Neck',head:'Head'};
const RT_LIMB={clavicle:'Shoulder',upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot',ball:'ToeBase',ball_leaf:'Toe_End'};
const RT_FING={thumb:'Thumb',index:'Index',middle:'Middle',ring:'Ring',pinky:'Pinky'};
const RT_SIDE={l:'Left',r:'Right'};
function rtCanon(name){let n=String(name||'').replace(/^mixamorig\d*[:_]?/i,'');
  if(RT_UE[n]||RT_UE[n.toLowerCase()])return RT_UE[n]||RT_UE[n.toLowerCase()];
  const m=n.toLowerCase().match(/^(.*)_(l|r)$/);
  if(m){const base=m[1],side=RT_SIDE[m[2]];if(RT_LIMB[base])return side+RT_LIMB[base];
    const p=base.split('_');if(RT_FING[p[0]]&&p[1])return side+'Hand'+RT_FING[p[0]]+(+p[1]);}
  return n;}
/* rest data of a skeleton scene: canonical name -> {node, wq (world quat), wp (world pos)} */
function rtRest(root){root.updateMatrixWorld(true);const out={};
  root.traverse(o=>{if(o===root||!o.name||o.isMesh)return;const k=rtCanon(o.name);if(out[k])return;
    out[k]={node:o,wq:o.getWorldQuaternion(new THREE.Quaternion()),wp:o.getWorldPosition(new THREE.Vector3()),lq:o.quaternion.clone()};});
  return out;}
function rtSame(src,dst){// same skeleton (names + rest local rotations): clips can be used as they are
  for(const k in src){const d=dst[k];if(!d)continue;if(d.node.name!==src[k].node.name)return false;
    if(Math.abs(d.lq.dot(src[k].lq))<0.9999)return false;}
  return true;}
const RT_CHAIN=[['Hips','Spine'],['Spine','Spine1'],['Spine1','Spine2'],['Spine2','Neck'],['Neck','Head'],['Head','HeadTop_End']];
['Left','Right'].forEach(s=>{RT_CHAIN.push([s+'Shoulder',s+'Arm'],[s+'Arm',s+'ForeArm'],[s+'ForeArm',s+'Hand'],[s+'Hand',s+'HandMiddle1'],
  [s+'UpLeg',s+'Leg'],[s+'Leg',s+'Foot'],[s+'Foot',s+'ToeBase'],[s+'ToeBase',s+'Toe_End']);
  ['Thumb','Index','Middle','Ring','Pinky'].forEach(f=>{for(let i=1;i<4;i++)RT_CHAIN.push([s+'Hand'+f+i,s+'Hand'+f+(i+1)]);});});
/* retarget clips from the skeleton scene srcRoot onto dstRoot; returns {name: clip} (same objects if the skeletons match) */
function rtClips(clips,srcRoot,dstRoot){
  const S=rtRest(srcRoot),D=rtRest(dstRoot);const out={};
  if(rtSame(S,D)){clips.forEach(c=>{out[c.name]=c;});return out;}
  // rest line-up: turn each new bone's rest direction onto the clip skeleton's (world)
  const align={};RT_CHAIN.forEach(([a,b])=>{if(!S[a]||!S[b]||!D[a]||!D[b])return;
    const ds=S[b].wp.clone().sub(S[a].wp),dd=D[b].wp.clone().sub(D[a].wp);if(ds.lengthSq()<1e-10||dd.lengthSq()<1e-10)return;
    align[a]=new THREE.Quaternion().setFromUnitVectors(dd.normalize(),ds.normalize());});
  const hipK=S.Hips&&D.Hips&&Math.abs(S.Hips.wp.y)>1e-4?D.Hips.wp.y/S.Hips.wp.y:1;
  // destination bones parent-first, with their canonical names
  const order=[];dstRoot.traverse(o=>{if(o.name&&!o.isMesh&&S[rtCanon(o.name)]&&D[rtCanon(o.name)]&&D[rtCanon(o.name)].node===o)order.push(o);});
  const mixer=new THREE.AnimationMixer(srcRoot);
  clips.forEach(clip=>{
    const times=[...new Set([].concat(...clip.tracks.map(t=>Array.from(t.times))))].sort((a,b)=>a-b);
    const act=mixer.clipAction(clip);act.play();
    const Q={},P=[];order.forEach(o=>{Q[o.name]=[];});
    const wq=new Map();
    times.forEach(t=>{act.time=t;mixer.update(0);srcRoot.updateMatrixWorld(true);wq.clear();
      order.forEach(o=>{const k=rtCanon(o.name),s=S[k];
        const cur=s.node.getWorldQuaternion(new THREE.Quaternion());
        const delta=cur.multiply(s.wq.clone().invert());                       // world change from rest
        const want=delta.multiply(align[k]||new THREE.Quaternion()).multiply(D[k].wq);  // new bone's world rotation
        const par=o.parent;const pw=wq.get(par)||par.getWorldQuaternion(new THREE.Quaternion());
        const local=pw.clone().invert().multiply(want);wq.set(o,want);
        const arr=Q[o.name];const prev=arr.length?arr[arr.length-1]:null;if(prev&&prev.dot(local)<0)local.set(-local.x,-local.y,-local.z,-local.w);
        arr.push(local);});
      if(S.Hips&&D.Hips){const d=S.Hips.node.getWorldPosition(new THREE.Vector3()).sub(S.Hips.wp).multiplyScalar(hipK);
        const wp=D.Hips.wp.clone().add(d);const par=D.Hips.node.parent;par.updateMatrixWorld(true);
        P.push(par.worldToLocal(wp));}});
    act.stop();mixer.uncacheAction(clip);
    const tracks=[];order.forEach(o=>{const v=[];Q[o.name].forEach(q=>v.push(q.x,q.y,q.z,q.w));
      tracks.push(new THREE.QuaternionKeyframeTrack(o.name+'.quaternion',times,v));});
    if(P.length){const v=[];P.forEach(p=>v.push(p.x,p.y,p.z));tracks.push(new THREE.VectorKeyframeTrack(D.Hips.node.name+'.position',times,v));}
    out[clip.name]=new THREE.AnimationClip(clip.name,clip.duration,tracks);});
  return out;}
/* Root motion (shared by the game's glbody.js and FX Studio 3D; Daniel 2026-11-23: moves travel, the fighter ends where the move ends). A clip whose hips end
   >= GLB_RM_MIN m (on the ground, body scale) away from where they started is a travelling clip: its hips' ground
   path is taken OUT of the clip (the hips keep only their height, so cross-fades stay put) and kept as
   clip.userData.rm {t, xz}; glbAnim moves the fighter's sim position along it while the clip plays (Solo +
   Battle). In-place clips (sway only) and sim-driven clips (GLB_RM_SKIP) are untouched.
   The ground plane is the BODY's (+Y up), never the Hips' parent's own axes: a Blender skeleton's 'root' is turned -90
   deg about X (its z is up), so its local z is the hip HEIGHT. FX Studio 3D kept its own copies of this code: the
   first flattened local x / z (froze the hip height at frame 0: Blademaster attack_normal, hooded_blades
   attack_normal_2 / _3 sank up to 0.3 m through the floor), the next missed 'rise'. Keep it here, used by both. */
const GLB_RM_MIN=.25;
// clips the sim moves itself (knockback, K.O., dodges, tag switch, jumps): never root motion
const GLB_RM_SKIP=/^(idle|run|walk|sprint|ko|getup|knockdown|stagger|hit_|dodge|dash|switch_|jump|land|fall|air|parry|defend)/;
/* Rise (Daniel 2026-12-05, Blademaster's nodachi launcher: "launch + jump chase"): a clip named in the body's pb_body.rise
   also has its hips' LIFT above the first frame taken out (dips below it stay in the clip) and kept as rm.y; while it
   plays the fighter's real altitude f.z follows it (from where it stood at the start), so it is airborne beside the
   target it launched; when the clip ends gravity takes over with the clip's last vertical speed (the arc carries on). */
function glbPrepRM(clips,scene,h,rise){const hips=scene&&scene.getObjectByName('Hips');if(!hips||!hips.parent)return;
  scene.updateMatrixWorld(true);const m4=new THREE.Matrix4().copy(scene.matrixWorld).invert().multiply(hips.parent.matrixWorld);
  const M=new THREE.Matrix3().setFromMatrix4(m4),Mi=M.clone().invert(),v=new THREE.Vector3(),min=GLB_RM_MIN*(h||1.8)/1.8;
  for(const n in clips){const c=clips[n];if(c.userData&&c.userData.rmDone)continue;c.userData=c.userData||{};c.userData.rmDone=1;
    if(GLB_RM_SKIP.test(n))continue;
    const tr=c.tracks.find(t=>t.name==='Hips.position');if(!tr||tr.values.length<6)continue;
    const V=tr.values,N=V.length/3,x0=V[0],y0=V[1],z0=V[2],xz=new Float32Array(N*2);const up=!!(rise&&rise.indexOf(n)>=0),y=up?new Float32Array(N):null;
    v.set(V[N*3-3]-x0,V[N*3-2]-y0,V[N*3-1]-z0).applyMatrix3(M);if(Math.hypot(v.x,v.z)<min&&!up)continue;
    const out=new Float32Array(V.length);
    for(let i=0;i<N;i++){v.set(V[i*3]-x0,V[i*3+1]-y0,V[i*3+2]-z0).applyMatrix3(M);xz[i*2]=v.x;xz[i*2+1]=v.z;
      let hy=v.y;if(up){y[i]=Math.max(0,hy);hy-=y[i];}
      v.set(0,hy,0).applyMatrix3(Mi);out[i*3]=x0+v.x;out[i*3+1]=y0+v.y;out[i*3+2]=z0+v.z;}
    tr.values=out;c.userData.rm={t:Float32Array.from(tr.times),xz,y};}}
// rm.y (rise clips) at clip time t
function glbRMY(rm,t){const T=rm.t,n=T.length,Y=rm.y;if(t<=T[0])return Y[0];if(t>=T[n-1])return Y[n-1];
  let a=0,b=n-1;while(b-a>1){const m=(a+b)>>1;if(T[m]<=t)a=m;else b=m;}return Y[a]+(Y[b]-Y[a])*(t-T[a])/Math.max(1e-9,T[b]-T[a]);}
function glbRMAt(rm,t,o){const T=rm.t,n=T.length;if(t<=T[0]){o[0]=rm.xz[0];o[1]=rm.xz[1];return o;}
  if(t>=T[n-1]){o[0]=rm.xz[n*2-2];o[1]=rm.xz[n*2-1];return o;}
  let a=0,b=n-1;while(b-a>1){const m=(a+b)>>1;if(T[m]<=t)a=m;else b=m;}
  const u=(t-T[a])/Math.max(1e-9,T[b]-T[a]);o[0]=rm.xz[a*2]+(rm.xz[b*2]-rm.xz[a*2])*u;o[1]=rm.xz[a*2+1]+(rm.xz[b*2+1]-rm.xz[a*2+1])*u;return o;}
