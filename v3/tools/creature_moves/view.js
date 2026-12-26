// render contact sheets: frames x views
const VIEW={};
(function(){
let ren,scene,cam;
function init(w,h){if(ren){ren.setSize(w,h);return;}ren=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});ren.setPixelRatio(1);ren.setSize(w,h);document.body.appendChild(ren.domElement);
  scene=new THREE.Scene();scene.background=new THREE.Color(0xdfe6ee);scene.add(new THREE.HemisphereLight(0xffffff,0x667788,1.1));const d=new THREE.DirectionalLight(0xffffff,.7);d.position.set(3,5,4);scene.add(d);}
VIEW.sheet=async function(R,clip,frames,opt){opt=opt||{};const cell=opt.cell||200,views=opt.views||['side','front'];const W=cell*frames.length,Hh=cell*views.length;
  const cv=document.createElement('canvas');cv.width=W;cv.height=Hh+18;const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,W,Hh+18);
  init(cell,cell);
  const holder=new THREE.Group();scene.add(holder);const m=R.g.scene;const par=m.parent;holder.add(m);
  // place: vertex space -> show; mesh bindMatrix maps vertex to bone world. Draw model so vertex space is the view space:
  holder.matrixAutoUpdate=false;holder.matrix.copy(R.mesh[0].bindMatrixInverse);
  m.traverse(o=>{if(o.isMesh){o.frustumCulled=false;if(!o.userData.mm){const s=o.material;o.userData.mm=new THREE.MeshLambertMaterial({map:s.map||null,skinning:true,color:s.map?0xffffff:0xbbbbbb});}o.material=o.userData.mm;}});
  const H=R.H;let b=R.box0.clone?R.box0.clone():new THREE.Box3(R.box0.min.clone(),R.box0.max.clone());
  if(clip._baked||opt.setT){for(const t of frames){if(opt.setT)opt.setT(t);else applyBaked(R,clip._baked,t);const bb=E.bbox(R);b={min:b.min.clone().min(bb.min),max:b.max.clone().max(bb.max)};}}
  const c=b.min.clone().add(b.max).multiplyScalar(.5);const span=Math.max(b.max.x-b.min.x,b.max.z-b.min.z,b.max.y-R.ground)*(opt.zoom||1.15);
  cam=new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,-100*span,100*span);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(span*3,span*3),new THREE.MeshBasicMaterial({color:0x99a8b5,side:THREE.DoubleSide,transparent:true,opacity:.45}));ground.rotation.x=-Math.PI/2;ground.position.set(c.x,R.ground,c.z);scene.add(ground);
  for(let fi=0;fi<frames.length;fi++){const t=frames[fi];if(clip.keys)E.apply(R,E.sample(R,clip,t));if(clip._baked){applyBaked(R,clip._baked,t);}
    views.forEach((v,vi)=>{const Lv=R.Lv,Fv=R.Fv;let dir=v==='side'?Lv.clone().multiplyScalar(-1):v==='front'?Fv.clone():v==='top'?new THREE.Vector3(0,1,0):Lv.clone().multiplyScalar(-1).add(Fv).normalize();
      // side = seen from its right side
      const tgt=new THREE.Vector3(c.x,v==='top'?c.y:R.ground+span*.45,c.z);cam.position.copy(tgt).addScaledVector(dir,span*10);cam.up.set(0,1,0);if(v==='top'){cam.up.copy(Fv);}cam.lookAt(tgt);
      ren.render(scene,cam);cx.drawImage(ren.domElement,fi*cell,vi*cell);});
    cx.fillStyle='#000';cx.font='12px sans-serif';cx.fillText(t.toFixed(2)+'s',fi*cell+4,Hh+14);}
  scene.remove(ground);scene.remove(holder);if(par)par.add(m);return cv.toDataURL('image/jpeg',.85);};
function applyBaked(R,bk,t){const i=Math.min(bk.times.length-1,Math.round(t*30));for(const tr of bk.tracks){tr.bone.quaternion.fromArray(tr.q,i*4);if(tr.p)tr.bone.position.fromArray(tr.p,i*3);if(tr.s)tr.bone.scale.fromArray(tr.s,i*3);}R.g.scene.updateMatrixWorld(true);}
VIEW.applyBaked=applyBaked;
VIEW.sheet2=async function(R,frames,views,setT){const clip={keys:[{t:0,pose:{}}],dur:1};const save=E.apply,save2=E.sample;let T=0;E.sample=(r,c,t)=>{T=t;return {};};E.apply=(r,p)=>{setT(T);};
  try{return await VIEW.sheet(R,clip,frames,{views,cell:170,setT});}finally{E.apply=save;E.sample=save2;}};
})();
