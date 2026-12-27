// Creature clip engine: key poses in MODEL space (vertex space: +Y up, F forward) on any skeleton.
const E={};
(function(){
const V=(x,y,z)=>new THREE.Vector3(x,y,z),D2R=Math.PI/180;
const EASE={lin:t=>t,io:t=>t<.5?2*t*t:1-2*(1-t)*(1-t),in:t=>t*t,in3:t=>t*t*t,out:t=>1-(1-t)*(1-t),out3:t=>1-Math.pow(1-t,3),snap:t=>1-Math.pow(1-t,4),hold:t=>0};
E.EASE=EASE;
function setup(g,spec){
  const R={g,spec,mesh:[],bones:[],byName:{}};
  g.scene.traverse(o=>{if(o.isSkinnedMesh)R.mesh.push(o);});
  const set=new Set();R.mesh.forEach(m=>m.skeleton.bones.forEach(b=>set.add(b)));
  // all skin bones + their ancestors that are bones, in hierarchy order
  g.scene.traverse(o=>{if(set.has(o)){R.bones.push(o);}});
  // the body root: a named bone, else the nearest common ancestor of every skin bone (moves the whole body)
  if(spec.root){R.root=null;g.scene.traverse(o=>{if(o.name===spec.root)R.root=o;});}else{const anc=b=>{const a=[];let o=b;while(o){a.push(o);o=o.parent;}return a;};let c=anc(R.bones[0]);for(const b of R.bones){const a=new Set(anc(b));c=c.filter(x=>a.has(x));}R.root=c[0];
    if(R.root===g.scene||!g.parser.associations.get(R.root))throw new Error('no animatable root');}
  
  
  R.skin=new Set(R.bones);R.bones=[];R.root.traverse(o=>{if(!o.isMesh)R.bones.push(o);});
  R.bones.forEach(b=>{R.byName[b.name]=b;});
  const m0=R.mesh[0];R.bind=new THREE.Matrix3().setFromMatrix4(m0.bindMatrix);R.bindI=new THREE.Matrix4().copy(m0.bindMatrixInverse);
  // base pose
  const clip=spec.base==='bind'||spec.base==='skin'?null:g.animations.find(a=>a.name===(spec.base||'idle'))||g.animations.find(a=>a.name==='walk')||g.animations[0];
  const mx=new THREE.AnimationMixer(g.scene);if(clip){const a=mx.clipAction(clip);a.play();mx.setTime(spec.baseT||0);}R.mx=mx;   // never stop it: stopping puts the bind pose back
  if(spec.base==='skin'){g.scene.updateMatrixWorld(true);g.scene.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.pose();});}   // the skin's own bind pose (when the file's node pose is a mid-move frame)
  g.scene.updateMatrixWorld(true);
  // model axes -> bone world
  const yaw=(spec.yaw||0)*D2R,Fv=V(Math.sin(-yaw),0,Math.cos(-yaw));
  const toW=v=>v.clone().applyMatrix3(R.bind).normalize();
  R.U=toW(V(0,1,0));R.F=toW(Fv);R.L=toW(V(0,1,0).cross(Fv));R.Fv=Fv;R.Lv=V(0,1,0).cross(Fv);
  // vertex sample + height
  R.vs=[];const step=Math.max(1,Math.floor(R.mesh.reduce((a,m)=>a+m.geometry.attributes.position.count,0)/2500));
  R.mesh.forEach(m=>{for(let i=0;i<m.geometry.attributes.position.count;i+=step)R.vs.push([m,i]);});
  const b=bbox(R);R.H=b.max.y-b.min.y;R.ground=b.min.y;R.box0=b;   // measured on the model's own still (idle), before spec.rest: the game stands it on this ground
  // spec.rest: a pose laid over the model's still before anything (an A/T-pose relaxed); every clip is made from it
  if(spec.rest){const D=new THREE.Quaternion();for(const b of R.bones){const d=spec.rest[b.name];if(!d)continue;const Pw=new THREE.Quaternion();b.parent.getWorldQuaternion(Pw);
    const k=Pw.clone().invert().multiply(dq(R,d[0],d[1],d[2],D)).multiply(Pw);for(const t of [b])t.quaternion.premultiply(k);b.updateMatrixWorld(true);}g.scene.updateMatrixWorld(true);}
  R.base=new Map();R.bones.forEach(b=>R.base.set(b,{q:b.quaternion.clone(),p:b.position.clone(),s:b.scale.clone()}));
  // the base pose's world rotations
  R.baseW=new Map();R.bones.forEach(b=>{const q=new THREE.Quaternion();b.getWorldQuaternion(q);R.baseW.set(b,q);});
  R.baseParentW=new Map();R.bones.forEach(b=>{const q=new THREE.Quaternion();b.parent.getWorldQuaternion(q);R.baseParentW.set(b,q);});
  R.bindScale=V(1,0,0).applyMatrix3(R.bind).length();
  // twins: same parent + same world position (duplicated skins)
  R.twins=new Map();const wp=new Map();R.bones.forEach(b=>wp.set(b,b.getWorldPosition(V())));
  R.bones.forEach(b=>{const t=R.bones.filter(o=>o!==b&&o.parent===b.parent&&o.getWorldPosition(V()).distanceTo(wp.get(b))<1e-5*R.H/R.bindScale+1e-7&&o.name.replace(/_\d+$/,'')===b.name.replace(/_\d+$/,'').replace(/_\d+$/,''));if(t.length)R.twins.set(b,t);});
  // twins by stripped name (cave_troll_Spine1_027 vs cave_troll_Spine1_027_0)
  R.bones.forEach(b=>{const t=R.bones.filter(o=>o!==b&&o.parent===b.parent&&(o.name===b.name+'_0'||o.name===b.name+'_1'||b.name===o.name+'_0'||b.name===o.name+'_1'||(o.name.replace(/_[01]$/,'')===b.name.replace(/_[01]$/,'')&&o.name!==b.name)));if(t.length){const s=new Set([...(R.twins.get(b)||[]),...t]);R.twins.set(b,[...s]);}});
  R.attach=(spec.attach||[]).map(([c,p,chain])=>{const C=R.byName[c],P=R.byName[p];if(!C||!P)throw new Error('attach '+c+' '+p);const rel=new THREE.Matrix4().copy(P.matrixWorld).invert().multiply(C.matrixWorld);
    // chain: a flat rig's virtual parent; C keeps its own keyed turn on top of following P (its local change since the base, a.fk set in apply)
    return {C,P,rel,chain:!!chain,baseI:chain?C.matrix.clone().invert():null};});
  // a leg given as a whole chain (hip -> toe): plant the first bone near the ground (within 30 % of the hip's height), bend the two above it
  const autoLeg=ch=>{const bs=ch.map(n=>R.byName[n]);if(bs.some(b=>!b))throw new Error('leg '+ch);const y=bs.map(b=>b.getWorldPosition(V()).applyMatrix4(R.bindI).y-R.ground);
    let i=bs.findIndex((b,k)=>k>=2&&y[k]<=.3*y[0]);if(i<0)i=bs.length-1;i=Math.max(2,i);return [ch[i-2],ch[i-1],ch[i]];};
  R.legs=(spec.plant||[]).map(l=>l.length>3||l.auto?autoLeg(l.auto||l):l).map(l=>{const a=R.byName[l[0]],b2=R.byName[l[1]],c=R.byName[l[2]];if(!a||!b2||!c)throw new Error('leg '+l);const relE=c.getWorldPosition(V()).applyMatrix4(b2.matrixWorld.clone().invert());const A0=a.getWorldPosition(V()),B0=b2.getWorldPosition(V()),C0=c.getWorldPosition(V()),ac=C0.clone().sub(A0).normalize();let kf=B0.clone().sub(A0);kf.sub(ac.clone().multiplyScalar(kf.dot(ac)));
    if(kf.length()<.03*A0.distanceTo(B0))kf=R.F.clone();kf.normalize();const pq=new THREE.Quaternion();a.parent.getWorldQuaternion(pq);const kfL=kf.applyQuaternion(pq.invert());   // the knee's side in the base pose, kept in the hip's frame
    return {a,b:b2,c,relE,kfL,T:c.getWorldPosition(V())};});
  return R;}
function bbox(R){const v=V(),mn=V(1e30,1e30,1e30),mx=V(-1e30,-1e30,-1e30);R.g.scene.updateMatrixWorld(true);
  for(const [m,i] of R.vs){skinV(m,i,v);mn.min(v);mx.max(v);}return {min:mn,max:mx};}
function maxY(R){const v=V();let y=-1e30;R.g.scene.updateMatrixWorld(true);for(const [m,i] of R.vs){skinV(m,i,v);if(v.y>y)y=v.y;}return y;}
function minY(R){const v=V();let y=1e30;R.g.scene.updateMatrixWorld(true);for(const [m,i] of R.vs){skinV(m,i,v);if(v.y<y)y=v.y;}return y;}
E.setup=setup;E.bbox=bbox;E.minY=minY;
function reset(R){for(const b of R.bones){const s=R.base.get(b);b.quaternion.copy(s.q);b.position.copy(s.p);b.scale.copy(s.s);}}
const _q=new THREE.Quaternion(),_q2=new THREE.Quaternion(),_q3=new THREE.Quaternion();
function dq(R,p,y,r,out){out=out||new THREE.Quaternion();
  out.setFromAxisAngle(R.U,(y||0)*D2R).multiply(_q.setFromAxisAngle(R.L,(p||0)*D2R)).multiply(_q2.setFromAxisAngle(R.F,(r||0)*D2R));return out;}
// apply a pose: {bones:{name:[p,y,r]}, root:{t:[l,u,f] in H, r:[p,y,r], pivot:[l,u,f] in H}, scale:{name:[sl,su,sf]}}
function apply(R,P){reset(R);const H=R.H;
  // root first (whole body)
  if(P.root){const r=P.root,rb=R.root;rb.parent.updateMatrixWorld(true);rb.updateMatrixWorld(true);
    const W=rb.matrixWorld.clone();const D=dq(R,...(r.r||[0,0,0]));
    const piv=r.pivot?vtx2w(R,r.pivot):rb.getWorldPosition(V());
    const M=new THREE.Matrix4().makeTranslation(piv.x,piv.y,piv.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(D)).multiply(new THREE.Matrix4().makeTranslation(-piv.x,-piv.y,-piv.z));
    const t=r.t||[0,0,0],dv=R.Lv.clone().multiplyScalar(t[0]*H).add(V(0,t[1]*H,0)).add(R.Fv.clone().multiplyScalar(t[2]*H)).applyMatrix3(R.bind);
    if(r.size){const z=r.size,c=vtx2w(R,[0,0,0]);const Sm=new THREE.Matrix4().makeBasis(R.L,R.U,R.F);const S=Sm.clone().multiply(new THREE.Matrix4().makeScale(z[0],z[1],z[2])).multiply(Sm.clone().invert());
      M.premultiply(new THREE.Matrix4().makeTranslation(-c.x,-c.y,-c.z)).premultiply(S).premultiply(new THREE.Matrix4().makeTranslation(c.x,c.y,c.z));}
    M.premultiply(new THREE.Matrix4().makeTranslation(dv.x,dv.y,dv.z));
    setWorld(R,rb,M.multiply(W));}
  // bones in hierarchy order: FK delta in the parent's base frame
  const B=P.bones||{};
  for(const b of R.bones){const d=B[b.name];if(!d||b===R.root&&false)continue;
    const Pw=R.baseParentW.get(b),D=dq(R,d[0],d[1],d[2],_q3);
    // q' = Pw^-1 D Pw q
    const k=Pw.clone().invert().multiply(D).multiply(Pw);
    for(const t of [b,...(R.twins.get(b)||[])])t.quaternion.premultiply(k);}
  if(P.scale)for(const n in P.scale){const b=R.byName[n]||R.bones.find(x=>x.name.replace(/_\d+$/,'')===n);if(!b)throw new Error('scale '+n);const s=P.scale[n];
    // scale in bone local axes approximated: model axes mapped into bone local
    const bs=R.base.get(b).s;b.scale.set(bs.x*s[0],bs.y*s[1],bs.z*s[2]);}
  R.g.scene.updateMatrixWorld(true);
  for(const a of R.attach)if(a.chain){a.C.updateMatrix();a.fk=a.C.matrix.clone();}
  attachAll(R);
  if(P.plant!==false)R.legs.forEach((l,i)=>ik2(R,l,P.feet&&P.feet[i],P.lock));
  R.g.scene.updateMatrixWorld(true);attachAll(R);
  R.g.scene.updateMatrixWorld(true);}
function attachAll(R){for(const a of R.attach){const M=a.P.matrixWorld.clone().multiply(a.rel);if(a.chain&&a.fk)M.multiply(a.baseI.clone().multiply(a.fk));setWorld(R,a.C,M);a.C.updateMatrixWorld(true);}}
function vtx2w(R,a){// [l,u,f] in H about the base box bottom centre -> bone world
  const c=R.box0.min.clone().add(R.box0.max).multiplyScalar(.5);c.y=R.ground;
  const v=c.add(R.Lv.clone().multiplyScalar(a[0]*R.H)).add(V(0,a[1]*R.H,0)).add(R.Fv.clone().multiplyScalar(a[2]*R.H));
  const m=R.mesh[0];return v.applyMatrix4(m.bindMatrix);}
function setWorld(R,b,M){b.parent.updateMatrixWorld(true);const L=new THREE.Matrix4().copy(b.parent.matrixWorld).invert().multiply(M);L.decompose(b.position,b.quaternion,b.scale);b.updateMatrixWorld(true);
  for(const t of R.twins.get(b)||[]){t.position.copy(b.position);t.quaternion.copy(b.quaternion);t.scale.copy(b.scale);t.updateMatrixWorld(true);}}
// two-bone IK: keep end c at its base world spot, knee stays in its current bend plane
// off = [l,u,f] in body heights added to the planted spot (walk cycles); lock = the end bone keeps its base world turn (a flat foot)
function ik2(R,l,off,lock){const A=l.a.getWorldPosition(V()),B=l.b.getWorldPosition(V()),C=l.relE.clone().applyMatrix4(l.b.matrixWorld),T=off?l.T.clone().add(R.Lv.clone().multiplyScalar(off[0]*R.H).add(V(0,off[1]*R.H,0)).add(R.Fv.clone().multiplyScalar(off[2]*R.H)).applyMatrix3(R.bind)):l.T;
  const la=A.distanceTo(B),lb=B.distanceTo(C);let d=A.distanceTo(T);d=Math.min(d,(la+lb)*.999);
  // rotate a so the chain reaches: first solve the angle at A
  const dirT=T.clone().sub(A).normalize(),pole=B.clone().sub(A);const pq=new THREE.Quaternion();l.a.parent.getWorldQuaternion(pq);const kf=l.kfL.clone().applyQuaternion(pq);const n=V().crossVectors(dirT,kf).normalize();
  if(n.lengthSq()<1e-12)return;
  const ca=Math.max(-1,Math.min(1,(la*la+d*d-lb*lb)/(2*la*d)));const ang=Math.acos(ca);
  // side of bend: keep the knee on the same side of A->C as now
  const side=V().crossVectors(n,dirT).normalize();const cur=side.clone();   // the knee goes to the side it had in the base pose (no flips when the leg straightens)
  let Bn=A.clone().add(dirT.clone().multiplyScalar(Math.cos(ang)*la)).add(side.clone().multiplyScalar(Math.sin(ang)*la*(cur.dot(side)>=0?1:-1)));
  rotTo(R,l.a,B.clone().sub(A),Bn.clone().sub(A));R.g.scene.updateMatrixWorld(true);if(R.attach.length){attachAll(R);}
  const B2=l.b.getWorldPosition(V()),C2=l.relE.clone().applyMatrix4(l.b.matrixWorld);rotTo(R,l.b,C2.clone().sub(B2),T.clone().sub(B2));R.g.scene.updateMatrixWorld(true);
  if(lock){const pw=new THREE.Quaternion();l.c.parent.getWorldQuaternion(pw);const nl=pw.invert().multiply(R.baseW.get(l.c).clone());for(const t of [l.c,...(R.twins.get(l.c)||[])])t.quaternion.copy(nl);R.g.scene.updateMatrixWorld(true);}}
function rotTo(R,b,from,to){const q=new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());const pw=new THREE.Quaternion();b.parent.getWorldQuaternion(pw);
  const bw=new THREE.Quaternion();b.getWorldQuaternion(bw);const nw=q.multiply(bw);const nl=pw.invert().multiply(nw);for(const t of [b,...(R.twins.get(b)||[])])t.quaternion.copy(nl);
  const a=R.attach.find(x=>x.chain&&x.C===b);if(a){b.updateMatrixWorld(true);const PR=a.P.matrixWorld.clone().multiply(a.rel);a.fk=a.baseI.clone().invert().multiply(PR.invert().multiply(b.matrixWorld));}}
E.apply=apply;E.reset=reset;
// interpolate keys: clip = {dur, keys:[{t, e(ease into this key), pose}], lag:{bone:s}, ground:'lift'|'touch', touchFrom}
function poseAt(clip,t){const K=clip.keys;let i=0;while(i<K.length-1&&K[i+1].t<=t)i++;
  const a=K[i],b=K[Math.min(K.length-1,i+1)];if(a===b||t<=a.t)return a.pose;const u=(t-a.t)/(b.t-a.t),e=(EASE[b.e||'io'])(Math.max(0,Math.min(1,u)));
  return mix(a.pose,b.pose,e);}
function mix(a,b,e){const o={bones:{},root:{t:[0,0,0],r:[0,0,0]}};const lerp3=(x,y)=>[0,1,2].map(i=>((x||[0,0,0])[i]||0)*(1-e)+((y||[0,0,0])[i]||0)*e);
  const names=new Set([...Object.keys(a.bones||{}),...Object.keys(b.bones||{})]);for(const n of names)o.bones[n]=lerp3((a.bones||{})[n],(b.bones||{})[n]);
  const ra=a.root||{},rb=b.root||{};o.root.t=lerp3(ra.t,rb.t);o.root.r=lerp3(ra.r,rb.r);o.root.pivot=lerp3(ra.pivot||rb.pivot,rb.pivot||ra.pivot);if(ra.size||rb.size){const x=ra.size||[1,1,1],y=rb.size||[1,1,1];o.root.size=[0,1,2].map(i=>x[i]*(1-e)+y[i]*e);}if(!ra.pivot&&!rb.pivot)delete o.root.pivot;
  if(a.scale||b.scale){o.scale={};const sn=new Set([...Object.keys(a.scale||{}),...Object.keys(b.scale||{})]);for(const n of sn){const x=(a.scale||{})[n]||[1,1,1],y=(b.scale||{})[n]||[1,1,1];o.scale[n]=[0,1,2].map(i=>x[i]*(1-e)+y[i]*e);}}
  if(a.feet||b.feet){const fa=a.feet||[],fb=b.feet||[];o.feet=[];for(let i=0;i<Math.max(fa.length,fb.length);i++)o.feet.push(lerp3(fa[i],fb[i]));}if(a.lock||b.lock)o.lock=true;
  o.plant=b.plant===false||a.plant===false?false:true;return o;}
function sample(R,clip,t){// per-bone lag: sample the pose at t - lag for that bone
  let P=poseAt(clip,t);if(clip.lag&&clip.loop){P=JSON.parse(JSON.stringify(P));P.bones=P.bones||{};for(const n in clip.lag){const q=poseAt(clip,((t-clip.lag[n])%clip.dur+clip.dur)%clip.dur);P.bones[n]=q.bones&&q.bones[n]||[0,0,0];}}else if(clip.lag){P=JSON.parse(JSON.stringify(P));P.bones=P.bones||{};for(const n in clip.lag){const q=poseAt(clip,Math.max(0,t-clip.lag[n]));if(q.bones&&q.bones[n])P.bones[n]=q.bones[n];else if(P.bones[n])P.bones[n]=[0,0,0];}}
  return P;}
E.sample=sample;
// bake: returns {tracks:[{bone, times, q:[...], p:[...]}], metrics}
E.bake=function(R,clip,fps){fps=fps||30;if(clip.lag&&!clip._tail&&!clip.loop){clip._tail=1;clip.dur+=Math.max(0,...Object.values(clip.lag));}const n=Math.max(2,Math.round(clip.dur*fps)+1),times=[],Q=new Map(),Pp=new Map(),Sc=new Map(),lows=[],tops=[];let lift=0;
  const moved=new Set();
  const blendTo=(S,w)=>{for(const b of R.bones){const s=S.get(b);if(!s)continue;b.quaternion.slerp(s.q,w);b.position.lerp(s.p,w);b.scale.lerp(s.s,w);}R.g.scene.updateMatrixWorld(true);};
  if(clip.settle&&!clip._S){apply(R,sample(R,clip,clip.dur));const y0=minY(R);const dv=V(0,R.ground-y0,0).applyMatrix3(R.bind);setWorld(R,R.root,R.root.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(dv.x,dv.y,dv.z)));R.g.scene.updateMatrixWorld(true);attachAll(R);R.g.scene.updateMatrixWorld(true);
    clip._S=E.settle(R,clip.settle);reset(R);}
  const BASE=R.base;
  let SM=null;if(clip.src){SM=new THREE.AnimationMixer(R.g.scene);}
  for(let f=0;f<n;f++){const t=clip.loop?clip.dur*f/(n-1):Math.min(clip.dur,f/fps);times.push(+t.toFixed(4));const P=clip.src?{plant:false}:sample(R,clip,t);
    if(clip.useS){for(const b of R.bones){const s=clip.useS.get(b);b.quaternion.copy(s.q);b.position.copy(s.p);b.scale.copy(s.s);}R.g.scene.updateMatrixWorld(true);}
    else if(clip.src){SM.stopAllAction();const a=SM.clipAction(R.g.animations.find(x=>x.name===clip.src));a.reset();a.play();SM.setTime(t+(clip.trim?clip.trim[0]:0));R.g.scene.updateMatrixWorld(true);
      if(clip.blend){const [bi,bo]=clip.blend;let w=Math.min(1,bi?t/bi:1,bo?(clip.dur-t)/bo:1);w=Math.max(0,w);w=w*w*(3-2*w);if(w<1){const cur=new Map();R.bones.forEach(b=>cur.set(b,{q:b.quaternion.clone(),p:b.position.clone(),s:b.scale.clone()}));reset(R);blendTo(cur,w);}}}
    else apply(R,P);
    if(clip._S&&t>=clip.settleFrom){const u=Math.min(1,(t-clip.settleFrom)/Math.max(1e-6,clip.settleDur||clip.dur-clip.settleFrom-.15));blendTo(clip._S,clip.settleDur?u*u:u*u*(3-2*u));attachAll(R);R.g.scene.updateMatrixWorld(true);}
    if(clip.digOut&&minY(R)<R.ground-.004*R.H)E.settle(R,{liftOnly:true,liftMax:clip.digOut});
    // ground
    const y=minY(R),g=R.ground;let dy=0;
    if(clip.useS)dy=0;else if(clip.ground==='touch'&&t>=(clip.touchFrom||0))dy=g-y;else if(clip.ground!=='free'&&y<g)dy=g-y;
    if(clip.ground==='touch'&&t<(clip.touchFrom||0)&&y<g)dy=g-y;
    if(Math.abs(dy)>1e-9){const dv=V(0,dy,0).applyMatrix3(R.bind);const rb=R.root;const M=rb.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(dv.x,dv.y,dv.z));setWorld(R,rb,M);R.g.scene.updateMatrixWorld(true);
      if(P.plant!==false)R.legs.forEach((l,i)=>ik2(R,l,P.feet&&P.feet[i],P.lock));R.g.scene.updateMatrixWorld(true);attachAll(R);}
    if(clip.ground!=='free'&&!clip.useS){const y2=minY(R);if(y2<g-.002*R.H||(clip.ground==='touch'&&t>=(clip.touchFrom||0)&&y2>g+.002*R.H)){const dv=V(0,g-y2,0).applyMatrix3(R.bind);setWorld(R,R.root,R.root.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(dv.x,dv.y,dv.z)));R.g.scene.updateMatrixWorld(true);attachAll(R);R.g.scene.updateMatrixWorld(true);}}
    lows.push((minY(R)-g)/R.H);if(clip.wantTops)tops.push((maxY(R)-g)/R.H);
    for(const b of R.bones){if(!Q.has(b)){Q.set(b,[]);Pp.set(b,[]);Sc.set(b,[]);}Sc.get(b).push(b.scale.x,b.scale.y,b.scale.z);Q.get(b).push(...b.quaternion.toArray());Pp.get(b).push(b.position.x,b.position.y,b.position.z);}}
  if(clip.loop&&n>2){for(const b of R.bones){const cp=(A,k)=>{const L=A.length;for(let j=0;j<k;j++)A[L-k+j]=A[j];};cp(Q.get(b),4);cp(Pp.get(b),3);cp(Sc.get(b),3);}lows[lows.length-1]=lows[0];}   // a loop ends exactly where it starts
  const tracks=[];for(const b of R.bones){const q=Q.get(b),p=Pp.get(b),s=R.base.get(b);let dq=0,dp=0;for(let i=0;i<q.length;i+=4){const a=new THREE.Quaternion(q[i],q[i+1],q[i+2],q[i+3]);dq=Math.max(dq,a.angleTo(s.q));}
    for(let i=0;i<p.length;i+=3)dp=Math.max(dp,Math.hypot(p[i]-s.p.x,p[i+1]-s.p.y,p[i+2]-s.p.z));
    const sc=Sc.get(b);let ds=0;for(let i=0;i<sc.length;i+=3)ds=Math.max(ds,Math.abs(sc[i]-s.s.x)+Math.abs(sc[i+1]-s.s.y)+Math.abs(sc[i+2]-s.s.z));tracks.push({bone:b,q,p,s:ds>1e-6?sc:null});}
  return {times,tracks,lows,tops};};

// ---- ragdoll-like settle for a lying body: torso down onto the ground, parts that dig in turn out of it, hanging parts fall until they touch
E.settle=function(R,o){o=o||{};const H=R.H,g=R.ground,tol=.004*H,max=(o.max||50)*D2R,mb=R.mesh[0];
  const sc=R.g.scene;sc.updateMatrixWorld(true);
  if(!R.dom){R.dom=R.vs.map(([m,i])=>{const W=m.geometry.attributes.skinWeight,J=m.geometry.attributes.skinIndex;let bw=-1,bj=0;for(let q=0;q<4;q++){const w=attrGet(W,i,q);if(w>bw){bw=w;bj=attrGet(J,i,q);}}return m.skeleton.bones[bj];});
    const canon=new Map();R.bones.forEach(b=>{if(canon.has(b))return;canon.set(b,b);(R.twins.get(b)||[]).forEach(t=>{if(!canon.has(t))canon.set(t,b);});});R.canon=canon;
    R.own=new Map();R.dom.forEach((b,k)=>{const c=canon.get(b)||b;if(!R.own.has(c))R.own.set(c,[]);R.own.get(c).push(k);});
    R.sub=new Map();const subOf=b=>{if(R.sub.has(b))return R.sub.get(b);const L=[];b.traverse(x=>{const c=canon.get(x);if(c===x&&R.own.has(x))L.push(...R.own.get(x));});
      for(const a of R.attach){let p=a.P,inside=false;while(p){if(p===b){inside=true;break;}p=p.parent;}if(inside)a.C.traverse(x=>{if(canon.get(x)===x&&R.own.has(x))L.push(...R.own.get(x));});}
      const u=[...new Set(L)];R.sub.set(b,u);return u;};R.bones.forEach(subOf);}
  const v=V(),N=R.vs.length;
  const ys=L=>{let mn=1e30,cy=0,cx=V();for(const k of L){const [m,i]=R.vs[k];skinV(m,i,v);if(v.y<mn)mn=v.y;cx.add(v);}if(L.length)cx.multiplyScalar(1/L.length);return {mn,c:cx};};
  const toW=d=>d.clone().applyMatrix3(R.bind).normalize();
  const shift=dy=>{if(Math.abs(dy)<1e-9)return;const dv=V(0,dy,0).applyMatrix3(R.bind);const rb=R.root;setWorld(R,rb,rb.matrixWorld.clone().premultiply(new THREE.Matrix4().makeTranslation(dv.x,dv.y,dv.z)));sc.updateMatrixWorld(true);attachAll(R);sc.updateMatrixWorld(true);};
  const rot=(b,axV,a)=>{const q=new THREE.Quaternion().setFromAxisAngle(toW(axV),a),bw=new THREE.Quaternion(),pw=new THREE.Quaternion();b.getWorldQuaternion(bw);b.parent.getWorldQuaternion(pw);
    const nl=pw.invert().multiply(q.multiply(bw));for(const t of [b,...(R.twins.get(b)||[])])t.quaternion.copy(nl);b.parent.updateMatrixWorld(true);attachAll(R);};
  const Q0=new Map();R.bones.forEach(b=>Q0.set(b,b.quaternion.clone()));const loose=o.loose?new RegExp('^(?:'+o.loose+')$'):null;
  const flop=o.floppy?new RegExp('^(?:'+o.floppy+')$'):null;const capOf=b=>(flop&&flop.test(b.name)?(o.floppyMax||55):loose&&loose.test(b.name)?(o.looseMax||30):(o.max||20))*D2R,over=b=>b.quaternion.angleTo(Q0.get(b))>capOf(b)+1e-4;
  const jointV=b=>b.getWorldPosition(V()).applyMatrix4(mb.bindMatrixInverse);
  const all=[...Array(N).keys()];
  const list=R.bones.filter(b=>b!==R.root&&R.canon.get(b)===b&&R.sub.get(b).length&&!(o.skip||[]).includes(b.name));
  const torso=[R.root,...(o.torso||[]).map(n=>R.byName[n]).filter(Boolean)];
  const torsoV=[].concat(...torso.map(b=>R.own.get(b)||[]));
  const fixed=new Set(torso);for(const b of list){let inside=false;for(const t of torso){let p=t.parent;while(p){if(p===b){inside=true;break;}p=p.parent;}if(inside)break;}if(inside)fixed.add(b);}R._dbg={torso:torso.map(b=>b.name),tv:torsoV.length,tmn:torsoV.length?(ys(torsoV).mn-g)/H:null,allmn:(minY(R)-g)/H};
  // 1. torso onto the ground
  const lift=b=>{// a part that digs into the ground turns out of it by the smallest turn
    const own=o.liftOnly?(R.own.get(b)||[]):R.sub.get(b);if(!own.length)return;let t=ys(own);if(t.mn>=g-tol)return;const J=jointV(b),d=t.c.clone().sub(J);if(d.lengthSq()<1e-12)return;
    const a1=V().crossVectors(d,V(0,-1,0)).normalize(),a2=d.clone().normalize(),axes=[a1,a1.clone().negate(),a2,a2.clone().negate(),V().crossVectors(a1,a2).normalize()];axes.push(axes[4].clone().negate());for(const h of [V(1,0,0),V(0,0,1),V(-1,0,0),V(0,0,-1)])axes.push(h);
    const save=b.quaternion.clone();let best=null,part=null,pm=t.mn;const cap=(o.liftOnly?(o.liftMax||70):(o.liftCap||30))*D2R;
    for(let a=3*D2R;a<=cap+1e-6&&!best;a+=3*D2R)for(const ax of axes){if(ax.lengthSq()<.5)continue;rot(b,ax,a);sc.updateMatrixWorld(true);if(!o.liftOnly&&b.quaternion.angleTo(Q0.get(b))>Math.max(capOf(b),(o.liftTotal||60)*D2R)+1e-4){b.quaternion.copy(save);for(const t2 of R.twins.get(b)||[])t2.quaternion.copy(save);b.parent.updateMatrixWorld(true);attachAll(R);continue;}const s2=ys(own).mn;b.quaternion.copy(save);for(const t2 of R.twins.get(b)||[])t2.quaternion.copy(save);b.parent.updateMatrixWorld(true);attachAll(R);if(s2>=g-tol){best=[ax,a];break;}if(s2>pm+1e-6*H){pm=s2;part=[ax,a];}}
    if(best||part){rot(b,...(best||part));sc.updateMatrixWorld(true);}};
  const fall=b=>{// a hanging part falls about its joint until it touches (tries the gravity swing and a few twisted swings, keeps the lowest)
    const sub=R.sub.get(b);let t=ys(sub);const J=jointV(b),d=t.c.clone().sub(J);if(d.lengthSq()<1e-12*H*H)return;const ax0=V().crossVectors(d,V(0,-1,0));if(ax0.lengthSq()<1e-12*H*H)return;ax0.normalize();
    const isL=(loose&&loose.test(b.name))||(flop&&flop.test(b.name)),dn=d.clone().normalize(),axes=[ax0];
    if(isL)for(const k of [-50,50,-90,90])axes.push(ax0.clone().applyAxisAngle(dn,k*D2R));
    const floor=Math.min(g-(o.give||.02)*H,t.mn),save=b.quaternion.clone();let best=null,bestY=t.c.y;const mx2=capOf(b);
    const undo=()=>{b.quaternion.copy(save);for(const t2 of R.twins.get(b)||[])t2.quaternion.copy(save);b.parent.updateMatrixWorld(true);attachAll(R);};
    for(const ax of axes)for(const sg of (isL&&ax!==ax0?[1,-1]:[1]))for(let a=3*D2R;a<=mx2+1e-6;a+=3*D2R){rot(b,ax,sg*a);sc.updateMatrixWorld(true);if(over(b)){undo();break;}const s2=ys(sub);undo();if(s2.mn<floor)break;if(s2.c.y<bestY-1e-4*H){bestY=s2.c.y;best=[ax,sg*a];}}
    if(best){rot(b,...best);sc.updateMatrixWorld(true);}};
  if(o.liftOnly){for(const b of list){const own=R.own.get(b)||[];if(own.length&&ys(own).mn<g-tol)lift(b);}return null;}
  if(o.torsoDrop&&torsoV.length)for(let it=0;it<(o.iters||5);it++){const t=ys(torsoV);shift(g-t.mn+(o.sink||0)*H);let any=false;for(const b of list)if(!fixed.has(b)){const q=b.quaternion.clone();lift(b);if(q.angleTo(b.quaternion)>1e-4)any=true;}(R._it=R._it||[]).push([(minY(R)-g)/H,any]);if(!any)break;}
  const canFall=b=>flop&&flop.test(b.name);
  for(let pass=0;pass<(o.passes||2);pass++){for(const b of list)if(!fixed.has(b)&&canFall(b))fall(b);shift(g-minY(R));}
  for(const b of list)if(!fixed.has(b))lift(b);shift(g-minY(R));
  {let mn=1e30,who=null;R.vs.forEach(([m,i],k)=>{skinV(m,i,v);if(v.y<mn){mn=v.y;who=R.dom[k].name;}});R._dbg2={low:who,torso:torsoV.length?(ys(torsoV).mn-g)/H:null};}
  const S=new Map();R.bones.forEach(b=>S.set(b,{q:b.quaternion.clone(),p:b.position.clone(),s:b.scale.clone()}));return S;};
E.V=V;
})();
