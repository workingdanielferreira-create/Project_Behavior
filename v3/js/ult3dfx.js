'use strict';
/* Tracked ultimate FX (Daniel 2026-12-05, Blademaster ultimate step 2). Game only (the clip's FX are keyed to its own
   beats in track3d, so FX Studio 3D does not preview them). ult3d.js ut3Step calls ufxStep each sim tick with the clip
   time; render-frame parts ride fx.js temp() tweens. Every event comes from the action's track3d (gen_blademaster.py):
   - summon [[s, weapon]]: a LIGHT BLADE forms behind his right shoulder (Daniel's Kingdom Hearts keyblade reference: a
     glint, a white-hot bar of light with a yellow-tinted edge, a halo ring + wisps, the sword forms inside it, glints run
     up the blade), then floats there (katana left, greatsword middle, nodachi right), bobbing, until it is drawn;
   - draws [[s, weapon]]: the weapon in hand goes back to light, its floating sword fades, the new one forms in his hand
     the same way (glbody.js glbSwap's materialise plays inside it);
   - phases (hit s, weapon): a cross-glint on the blade tip ~3 ticks before each beat, a bloom on the contact frame
     (the beat's damage brings the hit-stop / screen flash, combat.js); the swing slash lingers (trail_ms 380);
   - flashes [[t0, t1]]: a light streak along the flash step + after-images;
   - dive {hit, land}: a streak straight down from where he hung, a crater + shock rings + dust on the landing frame;
   - burst.t: slashes ACROSS THE SCREEN with an impact frame (Daniel: "slashes across the screen like fx that has an
     impact frame in at the moment it procs"): one inverted, high-contrast frame while black cuts strike through the
     target, then the cuts show in the weapons' colours with white-hot cores and fade;
   - shots [[s, cam3d]]: camera shots on the big beats (actcam.js settings, played in turn through actCamStart). */
const UFX_WHITE=0xffffff,UFX_MID=0xfff3c4,UFX_GOLD=0xffd84a,UFX_EDGE=0xffc22e;
const UFX_COL={katana:0x29f0ff,nodachi:0xff2e88,greatsword:0xffaa1a};
// floating slots, his body frame (x = his left, z = forward, metres above his feet): katana left .. nodachi right, behind him
const UFX_SLOT={katana:[-.38,1.22,-.42,-8],greatsword:[-.78,1.42,-.55,-14],nodachi:[-1.18,1.2,-.42,-20]};
const _ufP=new THREE.Vector3(),_ufQ=new THREE.Quaternion(),_ufS=new THREE.Vector3(),_ufY=new THREE.Vector3(0,1,0),_ufV=new THREE.Vector3();
function ufxLen(f,id){const W=f.glb&&f.glb.body&&f.glb.body.wset;return W&&W[id]&&+W[id].len||1.1;}
// the held right-hand weapon: {p hilt, q (+Y = to the tip)} or null
function ufxHand(f,o){const G=f.glb;if(!G||!G.wg)return null;G.wg.updateWorldMatrix(true,false);G.wg.matrixWorld.decompose(o.p,o.q,_ufS);return o;}
// a camera-facing cross glint (two thin bars), white with a tint
function ufxGlint(col,size){const g=new THREE.Group();for(const r of [0,Math.PI/2,Math.PI/4,-Math.PI/4]){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,.06),add(r%(Math.PI/2)?col:UFX_WHITE,r%(Math.PI/2)?.55:1));
  m.rotation.z=r;if(r%(Math.PI/2))m.scale.set(.55,1,1);g.add(m);}g.add(new THREE.Mesh(new THREE.CircleGeometry(.09,16),add(UFX_WHITE,.9)));g.userData.size=size||1;return g;}
function ufxFace(o){o.quaternion.copy(cam.quaternion);}
/* The light blade (summon / swap): get(o) fills o.p (hilt) / o.q (+Y to the tip) each frame; len m; form() is called
   once the sword should appear inside the light; dur s. dissolve = the reverse (a weapon going back to light). */
function ufxBar(get,len,dur,form,dissolve){const g=new THREE.Group(),L=[],o={p:new THREE.Vector3(),q:new THREE.Quaternion()};
  const layer=(r,col,op)=>{const m=add(col,op),b=new THREE.Group(),c=new THREE.Mesh(new THREE.CylinderGeometry(r,r,1,14,1,true),m);c.position.y=.5;b.add(c);
    const s0=new THREE.Mesh(new THREE.SphereGeometry(r,14,8),m),s1=s0.clone();b.add(s0,s1);b.userData={c,s0,s1,m,op};g.add(b);L.push(b);};
  layer(.032,UFX_WHITE,1);layer(.07,UFX_MID,.6);layer(.13,UFX_GOLD,.26);layer(.24,UFX_EDGE,.09);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.92,1,48),add(UFX_GOLD,.8)),ring2=new THREE.Mesh(new THREE.RingGeometry(.97,1,48),add(UFX_WHITE,.6));scene.add(ring,ring2);
  const wisps=[];for(let i=0;i<3;i++){const w=new THREE.Mesh(new THREE.TorusGeometry(rnd(.18,.32),.006,4,40,rnd(1.6,2.6)),add(i?UFX_GOLD:UFX_WHITE,.7));
    w.userData={h:rnd(.15,.85),sp:rnd(5,9)*(i%2?1:-1),r0:Math.random()*TAU,tilt:rnd(-.5,.5)};g.add(w);wisps.push(w);}
  const gl=ufxGlint(UFX_GOLD,1);scene.add(gl);
  const sp=[];for(let i=0;i<4;i++){const s=ufxGlint(UFX_GOLD,1);s.userData.at=.55+i*.1;scene.add(s);sp.push(s);}
  let formed=false;
  temp(g,dur,u=>{if(!get(o)){g.visible=false;return;}g.position.copy(o.p);g.quaternion.copy(o.q);
    const grow=dissolve?1:Math.min(1,Math.max(0,(u-.1)/.26)),ge=1-Math.pow(1-grow,3);
    const fade=dissolve?1-u:u<.45?1:Math.max(0,1-(u-.45)/.55),fat=dissolve?1+u*.8:1+.25*Math.sin(Math.min(1,u/.5)*Math.PI);
    const len2=Math.max(.02,len*ge);
    for(const b of L){const d=b.userData;d.c.scale.set(fat,len2,fat);d.s0.position.y=0;d.s1.position.y=len2;d.s0.scale.setScalar(fat);d.s1.scale.setScalar(fat);d.m.opacity=d.op*fade;}
    for(const w of wisps){const d=w.userData;w.position.set(0,len2*d.h,0);w.rotation.set(Math.PI/2+d.tilt,0,d.r0+u*d.sp);w.material.opacity=.7*fade*Math.min(1,u*5);}
    if(!formed&&(dissolve||u>=.34)){formed=true;if(form)form();}
    // halo ring round the bar's middle (faces the camera), opening as the bar forms
    _ufV.set(0,len2*.5,0).applyQuaternion(o.q).add(o.p);const ru=Math.min(1,u/.7),rr=(dissolve?.3:.15)+ru*(dissolve?.6:len*.55);
    for(const r of [ring,ring2]){r.position.copy(_ufV);ufxFace(r);r.scale.setScalar(rr*(r===ring2?1.15:1));r.material.opacity=(r===ring2?.6:.8)*(1-ru)*(dissolve?.6:1);}
    // the glint at the hilt that starts it
    gl.position.copy(o.p);ufxFace(gl);const gu=dissolve?0:Math.max(0,1-Math.abs(u-.08)/.09);gl.scale.setScalar(.05+gu*.75);gl.visible=gu>0;
    // glints running up the formed blade
    for(const s of sp){const k=(u-s.userData.at)/.25;s.visible=!dissolve&&k>0&&k<1;if(!s.visible)continue;
      s.position.set(0,len*(.15+.8*k),0).applyQuaternion(o.q).add(o.p);ufxFace(s);s.scale.setScalar(.25*Math.sin(k*Math.PI));}});
  fxs[fxs.length-1].done=()=>{scene.remove(ring,ring2,gl);sp.forEach(s=>scene.remove(s));};}
// the floating light swords (one holder per fighter), following his hips (position + a smoothed heading)
function ufxHolder(f,act){const U=f.ufx||(f.ufx={});if(U.holder&&U.act===act)return U;
  if(U.holder)ufxDrop(f,true);U.act=act;U.yaw=null;U.swords={};const h=U.holder=new THREE.Group();
  temp(h,1e6,(u,dt)=>{if(f.act!==act||f.ko||!f.on){ufxDrop(f,false);return;}const M=f.glb&&f.glb.model,hips=M&&M.getObjectByName('Hips');if(!hips)return;
    hips.updateWorldMatrix(true,false);hips.matrixWorld.decompose(_ufP,_ufQ,_ufS);
    _ufV.set(0,0,1).applyQuaternion(_ufQ);const yaw=Math.atan2(_ufV.x,_ufV.z);
    if(U.yaw==null)U.yaw=yaw;else{let d=((yaw-U.yaw+Math.PI)%TAU+TAU)%TAU-Math.PI;U.yaw+=d*Math.min(1,(dt||.016)*6);}
    h.position.set(_ufP.x,VA(f.x,f.y,f.z,0).y,_ufP.z);h.rotation.set(0,U.yaw,0);
    const tt=performance.now()/1000;for(const id in U.swords){const s=U.swords[id],S=UFX_SLOT[id];s.position.set(S[0],S[1]+Math.sin(tt*2.1+S[0]*3)*.05,S[2]);
      s.rotation.set(Math.sin(tt*1.3+S[0])*.05,0,S[3]*Math.PI/180);}});
  U.rec=fxs[fxs.length-1];return U;}
function ufxDrop(f,now){const U=f.ufx;if(!U||!U.holder)return;const h=U.holder;U.holder=null;U.swords={};
  if(U.rec)U.rec.t=U.rec.dur;   // ends its tween: fx.js removes it from the scene
  if(!now)for(const c of h.children.slice()){c.updateWorldMatrix(true,false);c.matrixWorld.decompose(_ufP,_ufQ,_ufS);const p=_ufP.clone(),q=_ufQ.clone();ufxBar(o=>{o.p.copy(p);o.q.copy(q);return o;},1.1,.3,null,true);}}
function ufxLightMats(){return {blade:add(0xfff6da,.92),hilt:add(UFX_GOLD,.75),ink:add(UFX_EDGE,.22)};}
function ufxSummon(f,act,id){const U=ufxHolder(f,act),S=UFX_SLOT[id];if(!S||U.swords[id]||typeof pbwBuild!=='function')return;
  const W=f.glb&&f.glb.body&&f.glb.body.wset;const s=new THREE.Group(),w=pbwBuild(W&&W[id]||{shape:'sword'},ufxLightMats());w.visible=false;s.add(w);U.holder.add(s);U.swords[id]=s;
  s.position.set(S[0],S[1],S[2]);s.rotation.set(0,0,S[3]*Math.PI/180);
  ufxBar(o=>{s.updateWorldMatrix(true,false);s.matrixWorld.decompose(o.p,o.q,_ufS);return o;},ufxLen(f,id),.55,()=>{w.visible=true;});}
// a weapon drawn into his hand: the one in hand returns to light, its floating copy fades, the new one forms in the fist
function ufxDraw(f,act,id){const U=f.ufx;const o={p:new THREE.Vector3(),q:new THREE.Quaternion()};
  if(ufxHand(f,o)&&f.glb.wid&&f.glb.wid!=='none'){const p=o.p.clone(),q=o.q.clone(),L=ufxLen(f,f.glb.wid);ufxBar(x=>{x.p.copy(p);x.q.copy(q);return x;},L,.28,null,true);}
  if(U&&U.swords&&U.swords[id]){const s=U.swords[id];delete U.swords[id];s.updateWorldMatrix(true,false);s.matrixWorld.decompose(_ufP,_ufQ,_ufS);
    const p=_ufP.clone(),q=_ufQ.clone();s.parent.remove(s);ufxBar(x=>{x.p.copy(p);x.q.copy(q);return x;},ufxLen(f,id),.3,null,true);}
  ufxBar(x=>ufxHand(f,x),ufxLen(f,id),.5,null,false);}
// a held cross glint on the blade tip (the beat's anticipation)
function ufxTipGlint(f,col){const o={p:new THREE.Vector3(),q:new THREE.Quaternion()};if(!ufxHand(f,o))return;const L=ufxLen(f,f.glb.wid);
  const g=ufxGlint(col,1);temp(g,.11,u=>{if(!ufxHand(f,o))return;g.position.set(0,L,0).applyQuaternion(o.q).add(o.p);ufxFace(g);g.scale.setScalar(.9*Math.sin(Math.min(1,u*1.4)*Math.PI*.5+.2)*(1-u*.4));});}
// the bloom on the contact frame, at the target
function ufxBloom(e,col,big){const p=VA(e.x,e.y,e.z,.95),g=new THREE.Group(),a=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),add(UFX_WHITE,.95)),b=new THREE.Mesh(new THREE.SphereGeometry(1,20,14),add(col,.5));
  g.add(a,b);g.position.copy(p);const R=big?1.1:.75;temp(g,.14,u=>{const e1=1-Math.pow(1-u,3);a.scale.setScalar(.08+e1*R*.4);b.scale.setScalar(.12+e1*R);a.material.opacity=.7*(1-u)*(1-u);b.material.opacity=.28*(1-u);});
  const gl=ufxGlint(col,1);gl.position.copy(p);temp(gl,.16,u=>{ufxFace(gl);gl.scale.setScalar((big?2.4:1.5)*(1-u));});}
// a light streak between two points (flash step / dive), white core + coloured halo, thinning as it fades
function ufxStreak(a,b,col,life,w){const d=new THREE.Vector3().subVectors(b,a),len=d.length();if(len<.2)return;const g=new THREE.Group();
  const mk=(r,c,op)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,1,10,1,true),add(c,op));g.add(m);return m;};
  const L=[mk(w*.3,UFX_WHITE,1),mk(w*.7,col,.5),mk(w*1.4,col,.12)];g.position.copy(a).addScaledVector(d,.5);g.quaternion.setFromUnitVectors(_ufY,d.clone().normalize());
  temp(g,life,u=>{const k=1-u;L.forEach((m,i)=>{m.scale.set(k*(1+u*.6),len,k*(1+u*.6));m.material.opacity=[1,.5,.12][i]*k*k;});});}
/* Screen slashes + impact frame (the burst). One 2D canvas over the game, made on first use. */
let ufxCv=null;
function ufxCanvas(){if(ufxCv)return ufxCv;const c=document.createElement('canvas');c.id='ufxSlash';
  c.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:5';host.appendChild(c);ufxCv=c;return c;}
function ufxScreenSlash(e,cols){const c=ufxCanvas(),r=host.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);c.width=Math.max(1,r.width*dpr);c.height=Math.max(1,r.height*dpr);
  const x=c.getContext('2d'),P=VA(e.x,e.y,e.z,1).project(cam),cx=(P.x*.5+.5)*c.width,cy=(.5-P.y*.5)*c.height,D=Math.hypot(c.width,c.height);
  const S=[];const n=13;for(let i=0;i<n;i++){const a=(i/n)*Math.PI+rnd(-.12,.12);S.push({a,ox:rnd(-.09,.09)*c.width,oy:rnd(-.09,.09)*c.height,at:rnd(0,.07),w:rnd(.006,.016)*D,col:cols[i%cols.length],l:rnd(.9,1.3)*D,sl:rnd(-.04,.04)*D});}
  const hex=v=>'#'+v.toString(16).padStart(6,'0');let impact=true;cvs.style.filter='invert(1) grayscale(1) contrast(3.2)';
  temp(new THREE.Group(),.62,u=>{const T=u*.62;if(impact&&T>.075){impact=false;cvs.style.filter='';}
    x.clearRect(0,0,c.width,c.height);
    for(const s of S){const k=(T-s.at)/.05;if(k<0)continue;const grow=Math.min(1,k),fade=Math.max(0,1-(T-s.at-.05)/.5);if(fade<=0)continue;
      const ca=Math.cos(s.a),sa=Math.sin(s.a),mx=cx+s.ox+ca*s.sl*u,my=cy+s.oy+sa*s.sl*u,h=s.l*.5*grow,w=s.w*(impact?1.3:fade*(1+.4*(1-fade)));
      const x0=mx-ca*h,y0=my-sa*h,x1=mx+ca*h,y1=my+sa*h,nx=-sa,ny=ca;
      // a long tapered blade of light: pointed at both ends, fat in the middle
      const quad=(ww,fill)=>{x.beginPath();x.moveTo(x0,y0);x.lineTo(mx+nx*ww,my+ny*ww);x.lineTo(x1,y1);x.lineTo(mx-nx*ww,my-ny*ww);x.closePath();x.fillStyle=fill;x.fill();};
      if(impact){quad(w*1.6,'#ffffff');quad(w*.8,'#000000');}
      else{x.globalAlpha=fade;quad(w*2.2,hex(s.col));quad(w*.9,'#fff6da');quad(w*.35,'#ffffff');x.globalAlpha=1;}}});
  fxs[fxs.length-1].done=()=>{cvs.style.filter='';const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);};}
// each sim tick of a tracked ultimate (ult3d.js ut3Step): t = clip time s, P = its plan
function ufxStep(f,P,t){const T=P.ut3,a=f.act,X=P.ufx||(P.ufx={si:0,di:0,pi:0,gi:0,fi:0,fs:null,shot:0,dive:0,land:0,burst:false});
  const S=T.summon||[];while(X.si<S.length&&t>=S[X.si][0]){ufxSummon(f,a,S[X.si][1]);X.si++;}
  const D=T.draws||[];while(X.di<D.length&&t>=D[X.di][0]){if(D[X.di][1]&&D[X.di][1]!=='none')ufxDraw(f,a,D[X.di][1]);X.di++;}
  const ph=T.phases||[];
  while(X.gi<ph.length&&t>=ph[X.gi].hit-.05){ufxTipGlint(f,UFX_COL[ph[X.gi].weapon]||UFX_GOLD);X.gi++;}
  while(X.pi<ph.length&&t>=ph[X.pi].hit){const q=ph[X.pi];if(P.e&&P.e.on)ufxBloom(P.e,UFX_COL[q.weapon]||UFX_GOLD,q.damage>=100);if(q.damage<60)flash(.14);X.pi++;}
  const F=T.flashes||[];
  if(X.fi<F.length){const fl=F[X.fi];
    if(!X.fs&&t>=fl[0])X.fs={x:f.x,y:f.y,z:f.z};
    if(X.fs&&t>=fl[1]){const A=VA(X.fs.x,X.fs.y,X.fs.z,1.0),B=VA(f.x,f.y,f.z,1.0),col=f.glb&&UFX_COL[f.glb.wid]||UFX_GOLD;ufxStreak(A,B,col,.45,.22);
      for(let i=1;i<=3;i++){const u=i/4;fx_ghost(f,X.fs.x+(f.x-X.fs.x)*u,X.fs.y+(f.y-X.fs.y)*u);}X.fs=null;X.fi++;}}
  const dv=T.dive;
  if(dv&&!X.dive&&t>=dv.hit){X.dive=1;ufxStreak(VA(f.x,f.y,f.z,1.6),V(f.x,f.y,0),UFX_COL.greatsword,.5,.34);}
  if(dv&&!X.land&&t>=dv.land){X.land=1;planetCrater(f.x,f.y,2.6);fx_ring(f.x,f.y,UFX_COL.greatsword,6.5,.5,.1);fx_ring(f.x,f.y,UFX_WHITE,3.6,.32,.12);
    fx_dust(f.x,f.y,16);fx_crack(f.x,f.y,4);fx_sparks(f.x,f.y,UFX_COL.greatsword,26,10,.4);shake=Math.max(shake,1);hitstopMs=Math.max(hitstopMs,90);}
  const B=T.burst;if(B&&!X.burst&&t>=B.t&&P.e){X.burst=true;ufxScreenSlash(P.e,[UFX_COL.katana,UFX_COL.nodachi,UFX_COL.greatsword]);ufxBloom(P.e,UFX_WHITE,true);}
  const SH=T.shots||[];while(X.shot<SH.length&&t>=SH[X.shot][0]){const c=typeof ACTCAM!=='undefined'&&ACTCAM.cfg(SH[X.shot][1]);if(c&&typeof actCamStart==='function')actCamStart(f,{cam3d:c,dur:c.length_ms},a);X.shot++;}}
