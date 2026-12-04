'use strict';
/* Character select 3D preview (Daniel 2026-12-04): the hovered / picked fighter stands in its idle clip on a small
   turntable, in its OWN WebGL renderer (not the fight's), alive only while the Teams screen is open.
   Also renders each fighter's portrait still once (upper body, 3/4 view) into a data URL for the grid cards.
   Never disposes geometry: the bodies' geometry is shared with the fight renderer (glbClone shares it). */
const TeamView=(function(){
  const PR_W=192,PR_H=240;                       // portrait size (px)
  let R=null,scene=null,cam=null,canvas=null,host=null,raf=0,last=0,ro=null;
  let cur=null,curKey=null,yaw=-.35,spin=.32,dragX=null,idleAt=0,rim=null,disc=null;
  const portraits={},queue=[];let rt=null,busy=false;

  function ensure(){if(R)return true;
    try{canvas=document.createElement('canvas');canvas.className='selcv';
      R=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});R.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));R.setClearColor(0x000000,0);}
    catch(e){console.warn('PB3: team preview has no WebGL',e);R=null;return false;}
    scene=new THREE.Scene();cam=new THREE.PerspectiveCamera(28,.8,.05,50);
    scene.add(new THREE.HemisphereLight(0xc8d4ff,0x1a1020,.85));
    const key=new THREE.DirectionalLight(0xffffff,.95);key.position.set(-2,4,3);scene.add(key);
    rim=new THREE.DirectionalLight(0x8fd3ff,.9);rim.position.set(2.5,2.5,-3);scene.add(rim);
    const dc=document.createElement('canvas');dc.width=dc.height=128;const g=dc.getContext('2d');const gr=g.createRadialGradient(64,64,4,64,64,64);
    gr.addColorStop(0,'rgba(255,255,255,.9)');gr.addColorStop(.45,'rgba(255,255,255,.35)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.fillRect(0,0,128,128);
    disc=new THREE.Mesh(new THREE.PlaneGeometry(1.9,1.9),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(dc),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
    disc.rotation.x=-Math.PI/2;disc.position.y=.005;scene.add(disc);
    canvas.addEventListener('pointerdown',ev=>{dragX=ev.clientX;canvas.setPointerCapture(ev.pointerId);});
    canvas.addEventListener('pointermove',ev=>{if(dragX==null)return;yaw+=(ev.clientX-dragX)*.012;dragX=ev.clientX;idleAt=performance.now();});
    canvas.addEventListener('pointerup',()=>{dragX=null;});canvas.addEventListener('pointercancel',()=>{dragX=null;});
    return true;}

  function build(key){const k=KITS[key];if(!k||typeof useGlb!=='function'||!useGlb(k))return null;
    try{const g=new THREE.Group();const G=glbBuild(k,g);const B=G.body;
      const clip=B.clips[glbClip(B,'idle')]||Object.values(B.clips)[0];
      if(clip){const a=G.mixer.clipAction(clip);a.play();}
      // centre on the hips and measure the head: some idle clips stand off the origin (a forward crouch, a step back)
      G.mixer.update(.6);g.updateMatrixWorld(true);const v=new THREE.Vector3();let hips=null,head=null;
      G.model.traverse(o=>{if(!o.isBone)return;if(!hips&&/^hips$/i.test(o.name))hips=o;if(!head&&/^head$/i.test(o.name))head=o;});
      if(hips){hips.getWorldPosition(v);G.model.position.x-=v.x;G.model.position.z-=v.z;g.updateMatrixWorld(true);}
      const headY=head?head.getWorldPosition(v).y:1.6;
      return {g,mixer:G.mixer,key,k,head,headY:clamp(headY,.6,2.4)};}
    catch(e){console.error('PB3: team preview build failed',key,e);return null;}}

  function frame(){const box=host&&host.getBoundingClientRect();if(!box||!box.width)return;
    const w=Math.round(box.width),h=Math.round(box.height);const sz=R.getSize(new THREE.Vector2());
    if(sz.x!==w||sz.y!==h){R.setSize(w,h,false);}
    // fit the whole fighter: height = head + room for hair / raised arms, width ~2 m (weapons, wide stances)
    const H=(cur?cur.headY:1.6)+.45,ty=H*.48,vf=cam.fov*Math.PI/360,hf=Math.atan(Math.tan(vf)*w/h);
    const d=Math.max(H*.62/Math.tan(vf),1.15/Math.tan(hf))+.4;
    cam.aspect=w/h;cam.position.set(0,ty+.15,d);cam.lookAt(0,ty,0);cam.updateProjectionMatrix();}
  function loop(now){raf=requestAnimationFrame(loop);const dt=Math.min(.05,(now-(last||now))/1000);last=now;
    if(!host||!host.isConnected){stop();return;}
    frame();
    if(cur){cur.mixer.update(dt);if(dragX==null&&now-idleAt>1800)yaw+=spin*dt;cur.g.rotation.y=yaw;
      const s=cur.g.scale.x;if(s<1)cur.g.scale.setScalar(Math.min(1,s+dt*6));}
    R.render(scene,cam);}

  /* put the preview canvas into a host element (the Teams screen re-renders its HTML; this moves the canvas back) */
  function attach(el){if(!ensure())return false;host=el;el.appendChild(canvas);if(!raf){last=0;raf=requestAnimationFrame(loop);}if(ro)ro.disconnect();
    if('ResizeObserver' in window){ro=new ResizeObserver(()=>R&&frame());ro.observe(el);}return true;}
  /* show a fighter (returns false when it has no 3D body: the screen shows its initials card instead) */
  function show(key){if(!ensure())return false;if(key===curKey)return !!cur;curKey=key;
    if(cur){scene.remove(cur.g);cur.mixer.stopAllAction();cur=null;}
    const n=build(key);if(!n)return false;cur=n;n.g.scale.setScalar(.85);n.g.rotation.y=yaw;scene.add(n.g);
    const fx=new THREE.Color(n.k.fx||0x8fd3ff);rim.color.copy(fx);disc.material.color.copy(fx);return true;}
  function rotate(d){yaw+=d;idleAt=performance.now();}

  /* portrait still for the grid cards, cached for the session; cb(dataUrl | null) */
  function portrait(key,cb){if(key in portraits){cb(portraits[key]);return;}queue.push([key,cb]);pump();}
  function pump(){if(busy||!queue.length)return;if(!ensure()){queue.splice(0).forEach(([,cb])=>cb(null));return;}
    busy=true;const [key,cb]=queue.shift();
    const done=url=>{if(!(key in portraits))portraits[key]=url;busy=false;cb(portraits[key]);setTimeout(pump,0);};
    if(key in portraits){done(portraits[key]);return;}
    const n=build(key);if(!n){done(null);return;}
    try{if(!rt)rt=new THREE.WebGLRenderTarget(PR_W,PR_H);
      const sc=new THREE.Scene();sc.add(new THREE.HemisphereLight(0xc8d4ff,0x1a1020,.9));const l=new THREE.DirectionalLight(0xffffff,1);l.position.set(-2,4,3);sc.add(l);
      const r2=new THREE.DirectionalLight(new THREE.Color(n.k.fx||0x8fd3ff),1.1);r2.position.set(2.5,2.5,-3);sc.add(r2);
      n.g.rotation.y=-.45;sc.add(n.g);sc.updateMatrixWorld(true);
      const hp=n.head?n.head.getWorldPosition(new THREE.Vector3()):new THREE.Vector3(0,n.headY,0);   // upper body round the head
      const c2=new THREE.PerspectiveCamera(26,PR_W/PR_H,.05,20);c2.position.set(hp.x,hp.y+.05,hp.z+2.4);c2.lookAt(hp.x,hp.y-.32,hp.z);
      const prevRT=R.getRenderTarget(),prevC=R.getClearAlpha();R.setRenderTarget(rt);R.setClearColor(0x000000,0);R.clear();R.render(sc,c2);
      const px=new Uint8Array(PR_W*PR_H*4);R.readRenderTargetPixels(rt,0,0,PR_W,PR_H,px);R.setRenderTarget(prevRT);R.setClearColor(0x000000,prevC);
      const cv=document.createElement('canvas');cv.width=PR_W;cv.height=PR_H;const g=cv.getContext('2d');const img=g.createImageData(PR_W,PR_H);
      for(let y=0;y<PR_H;y++)img.data.set(px.subarray((PR_H-1-y)*PR_W*4,(PR_H-y)*PR_W*4),y*PR_W*4);   // GL rows are bottom-up
      g.putImageData(img,0,0);done(cv.toDataURL('image/png'));}
    catch(e){console.error('PB3: portrait failed',key,e);done(null);}}

  /* leave the screen: stop the loop and free this renderer's WebGL context (portraits stay cached) */
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;if(ro){ro.disconnect();ro=null;}
    if(cur){cur.mixer.stopAllAction();cur=null;}curKey=null;host=null;
    if(R){if(rt){rt.dispose();rt=null;}R.dispose();try{R.forceContextLoss();}catch(e){}if(canvas&&canvas.parentNode)canvas.parentNode.removeChild(canvas);}
    R=null;scene=null;cam=null;canvas=null;busy=false;
    queue.splice(0).forEach(([key,cb])=>cb(key in portraits?portraits[key]:null));}
  return {attach,show,rotate,portrait,stop,live:()=>!!R,cached:k=>portraits[k]||null};
})();
