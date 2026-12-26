const REPO='/v3/';
async function loadGlb(id,url){const r=await fetch(url||REPO+'assets/creatures/'+id+'.glb');const b=await r.arrayBuffer();
  return new Promise((res,rej)=>new THREE.GLTFLoader().parse(b,'',res,rej));}
const NMAX={Uint8Array:255,Int8Array:127,Uint16Array:65535,Int16Array:32767};
function attrGet(a,i,c){let v=a.array[i*(a.data?a.data.stride:a.itemSize)+(a.offset||0)+c];if(a.normalized){const m=NMAX[a.array.constructor.name];if(m)v=Math.max(v/m,-1);}return v;}
const _sk={v:new THREE.Vector3(),b:new THREE.Vector3(),m:new THREE.Matrix4()};
function skinV(o,i,out){const P=o.geometry.attributes.position,J=o.geometry.attributes.skinIndex,W=o.geometry.attributes.skinWeight;
  _sk.b.set(attrGet(P,i,0),attrGet(P,i,1),attrGet(P,i,2)).applyMatrix4(o.bindMatrix);out.set(0,0,0);let ws=0;
  for(let q=0;q<4;q++){const w=attrGet(W,i,q);if(!w)continue;const j=attrGet(J,i,q);ws+=w;_sk.m.multiplyMatrices(o.skeleton.bones[j].matrixWorld,o.skeleton.boneInverses[j]);out.addScaledVector(_sk.v.copy(_sk.b).applyMatrix4(_sk.m),w);}
  if(ws>0)out.multiplyScalar(1/ws);return out.applyMatrix4(o.bindMatrixInverse);}
function skinnedPts(g,step){const out=[];const v=new THREE.Vector3();g.scene.updateMatrixWorld(true);g.scene.traverse(o=>{if(!o.isSkinnedMesh||/ink/.test(o.name))return;const n=o.geometry.attributes.position.count;
  for(let i=0;i<n;i+=step||1){skinV(o,i,v);out.push(v.x,v.y,v.z);}});return out;}
function setPose(g,clipName,t){const mx=new THREE.AnimationMixer(g.scene);const c=g.animations.find(a=>a.name===clipName);if(c){const a=mx.clipAction(c);a.play();mx.setTime(t||0);}g.scene.updateMatrixWorld(true);return mx;}
