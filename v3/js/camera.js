'use strict';
/* Camera: over the shoulder / dynamic cuts / wide, shake, punch-in, knockback tracking shot. */
/* ================= camera ================= */
const camPos=new THREE.Vector3(0,20,26),camLook=new THREE.Vector3();
cam.fov=56;cam.updateProjectionMatrix();
const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
let camMode='shoulder';const cut={t:0,kind:'shoulder',snap:false,hold:0,glide:0};
// Steady camera (Daniel 2026-12-04: "too rocky ... difficult to keep track of your character"): Dynamic cuts and event
// cuts GLIDE (a slower smooth move, cut.glide) instead of snapping, are held longer, and never pick the reverse / low
// angles (they lose your fighter).
function camEvent(kind,f,by){if(camMode==='cinematic'){cineEvent(kind,f,by);return;}if(camMode!=='dynamic'||kind==='heavy')return;const now=performance.now()/1000;if(now<cut.hold)return;
  cut.kind=kind==='ult'||kind==='launch'||kind==='ko'?'side':cut.kind;cut.t=now+rnd(2.2,3.2);cut.hold=now+1.4;cut.glide=now+1.1;}
function camShot(mode,pa,pb,sep,ax){return ACTCAM.gameShot(mode,pa,pb,sep,ax);}   // actcam.js (shared with FX Studio 3D's Game camera preview)
/* ---- Steady camera (Daniel 2026-12-04; Settings group "Steady camera"; every camera mode) ----
   - Steady axis: the shots are built round the line your fighter -> the opponent. That line used to be taken raw each
     frame, so fighters circling or passing through each other spun the camera round. Now its heading turns at most
     camTurnDps deg/s (slower still when they are close) and holds while they stand on top of each other.
   - Smooth follow: the camera spot / look point ride a critically damped follow (camSmoothMs; no overshoot, no jerk
     when a fighter starts moving) instead of a plain lerp.
   - Keep my fighter in frame (camKeepOn): after every shot (Dynamic, Cinematic, tracking, sky, action shots) the
     camera checks that your fighter (chest + head) sits inside the safe zone (camSafePct % of the screen). If it
     stays out for 0.2 s the camera glides back to the steady over-the-shoulder shot and holds it until the shot
     underneath has had your fighter in frame for 0.8 s. Shots known to leave your fighter out are not started.
   - Shake (shakePct): a smooth, small turn of the view (no position jolts), eased in. */
const steady={yaw:null,pv:new THREE.Vector3(),lv:new THREE.Vector3(),gp:new THREE.Vector3(),gpv:new THREE.Vector3(),gl:new THREE.Vector3(),glv:new THREE.Vector3(),
  ginit:false,on:false,w:0,k:0,bad:0,good:0,q0:new THREE.Quaternion(),shA:0,shT:0,shP:[rnd(0,TAU),rnd(0,TAU),rnd(0,TAU),rnd(0,TAU)],punch:0};
// critically damped follow of vector cur toward tgt (velocity vel), smooth time T (s)
function camDamp(cur,vel,tgt,T,dt){if(dt<=0)return;if(T<=1e-3){cur.copy(tgt);vel.set(0,0,0);return;}
  const w=2/T,x=w*dt,e=1/(1+x+.48*x*x+.235*x*x*x);
  for(const a of ['x','y','z']){const ch=cur[a]-tgt[a],tmp=(vel[a]+w*ch)*dt;vel[a]=(vel[a]-w*tmp)*e;cur[a]=tgt[a]+(ch+tmp)*e;}}
// the steadied heading of the line your fighter (pa) -> the opponent (pb), as a flat unit {x, z}
function steadyAxis(pa,pb,rdt){const dx=pb.x-pa.x,dz=pb.z-pa.z,h=Math.hypot(dx,dz);
  if(steady.yaw==null)steady.yaw=h>1e-3?Math.atan2(dz,dx):-Math.PI/2;
  else if(h>1.2&&rdt>0){let d=Math.atan2(dz,dx)-steady.yaw;d=((d+Math.PI)%TAU+TAU)%TAU-Math.PI;
    const near=Math.min(1,(h-1.2)/2.5),mx=Math.max(1,settings.camTurnDps)*Math.PI/180*rdt*(.25+.75*near);
    steady.yaw+=Math.max(-mx,Math.min(mx,d*(1-Math.exp(-7*rdt))));}
  return {x:Math.cos(steady.yaw),z:Math.sin(steady.yaw)};}
function steadyReset(){steady.yaw=null;steady.ginit=false;steady.on=false;steady.w=steady.k=steady.bad=steady.good=0;steady.pv.set(0,0,0);steady.lv.set(0,0,0);steady.shA=0;steady.punch=0;}
// is fighter f inside the safe zone of a camera at p looking at l with fov? (flat points; tested where they are drawn)
const _kc=new THREE.PerspectiveCamera();
function camSees(p,l,fov,f){if(!f)return true;const P=bendP(p.clone()),L=bendP(l.clone());
  _kc.fov=fov;_kc.aspect=cam.aspect||1;_kc.near=cam.near;_kc.far=cam.far;_kc.updateProjectionMatrix();
  _kc.position.copy(P);_kc.up.set(0,1,0);_kc.lookAt(L);_kc.updateMatrixWorld();
  const m=Math.max(.3,Math.min(.98,settings.camSafePct/100));
  for(const h of [.9,1.6]){const v=bendP(VA(f.x,f.y,f.z,h)).project(_kc);if(!(v.z<1)||Math.abs(v.x)>m||Math.abs(v.y)>m)return false;}
  return true;}
// your fighter (the one the shots are built round), when the guard applies
function keepF(){if(!settings.camKeepOn||!running||ended)return null;const a=onField()[0];return a&&a.on&&!a.ko&&!a.phantom?a:null;}
// would a shot at p / l / fov keep your fighter framed? (true when the guard is off)
function camShotOk(p,l,fov){const f=keepF();return !f||camSees(p,l,fov,f);}
// the guard: after the shots placed cam.position / camLookT (candidate fov fovC), glide to the steady shoulder shot
// while your fighter is out of the safe zone
function keepStep(rdt,pa,pb,sep,ax,fovC){
  let [tp,tl]=camShot('shoulder',pa,pb,sep,ax);if(tp.y<.4)tp.y=.4;
  const T=Math.max(.05,settings.camSmoothMs/1000);
  if(!steady.ginit){steady.gp.copy(tp);steady.gl.copy(tl);steady.gpv.set(0,0,0);steady.glv.set(0,0,0);steady.ginit=true;}
  else{camDamp(steady.gp,steady.gpv,tp,T,rdt);camDamp(steady.gl,steady.glv,tl,T*.7,rdt);}
  const f=keepF(),koShot=camMode==='cinematic'&&cine.ev&&cine.ev.kind==='ko'&&cineNow()<cine.ev.until;
  if(!f||koShot){steady.on=false;steady.bad=steady.good=0;}
  else{const ok=camSees(cam.position,camLookT,fovC,f);
    if(ok){steady.good+=rdt;steady.bad=0;}else{steady.bad+=rdt;steady.good=0;}
    if(steady.on){if(steady.good>=.8)steady.on=false;}else if(steady.bad>=.2)steady.on=true;}
  steady.w=steady.on?Math.min(1,steady.w+rdt/.7):Math.max(0,steady.w-rdt/1.2);   // glide in 0.7 s, back out 1.2 s
  const w=steady.w;steady.k=w*w*(3-2*w);   // smoothstep: gentle start and finish
  if(steady.k>0){cam.position.lerp(steady.gp,steady.k);camLookT.lerp(steady.gl,steady.k);}
  keepAim(rdt,fovC+(BASE_FOV-fovC)*steady.k,koShot?null:f);}
// last safety: if your fighter is still outside the safe zone (high in the air over a far-below opponent, very close),
// turn the aim toward it just enough, eased (never a snap)
function keepAim(rdt,fov,f){let t=0,dL=0;
  if(f){const c=bendP(cam.position.clone()),A=bendP(VA(f.x,f.y,f.z,1.25)),L=bendP(camLookT.clone());
    _sA.subVectors(A,c);const dA=_sA.length();_sL.subVectors(L,c);dL=_sL.length();
    if(dA>.3&&dL>1e-3){_sA.divideScalar(dA);_sL.divideScalar(dL);const m=Math.max(.3,Math.min(.98,settings.camSafePct/100))*.85;
      const lim=Math.atan(Math.tan(fov*Math.PI/360)*Math.min(1,cam.aspect||1)*m),ang=Math.acos(Math.max(-1,Math.min(1,_sA.dot(_sL))));
      if(ang>lim)t=(ang-lim)/ang;steady.aimC=c;}}
  steady.aim=(steady.aim||0)+(t-(steady.aim||0))*(1-Math.exp(-8*rdt));
  if(steady.aim<1e-3||!(dL>1e-3)||!steady.aimC)return;
  _sL.lerp(_sA,Math.min(1,steady.aim)).normalize();camLookT.copy(unbendP(steady.aimC.clone().addScaledVector(_sL,dL)));}
// smooth shake: a small turn of the view (radians) on two slow sine mixes; amplitude eased in so a hit never jolts
function shakeApply(rdt){const tgt=reduce?0:Math.min(1.2,shake)*Math.max(0,settings.shakePct)/100*.05;
  steady.shA+=(tgt-steady.shA)*(1-Math.exp(-22*rdt));steady.shT+=rdt;if(steady.shA<1e-5)return;
  const t=steady.shT,P=steady.shP,n1=Math.sin(t*23+P[0])*.6+Math.sin(t*37+P[1])*.4,n2=Math.sin(t*19+P[2])*.6+Math.sin(t*41+P[3])*.4;
  cam.rotateX(n1*steady.shA*.7);cam.rotateY(n2*steady.shA);}
/* Knockback tracking shot (Daniel 2026-11-24; over the shoulder + dynamic, either on-field fighter):
   a single hit that will carry a fighter at least settings.trackMinPx -> ONE continuous move: the camera swoops from
   where it is to just behind the flying fighter, facing the way it travels, and zooms in (fov); then it rides rigidly
   with it (same speed, the fighter stays in frame) until it lands and stops sliding (or trackMaxS), then glides back
   to the normal shot. View only: never touches the sim. Cooldown trackCdS between two shots. */
const track={f:null,ph:0,side:1,frozen:false,t:0,p0:new THREE.Vector3(),l0:new THREE.Vector3(),f0:56,dir:new THREE.Vector3(0,0,-1),p:new THREE.Vector3(),l:new THREE.Vector3(),fov:56,next:0};
const BASE_FOV=56;
// combat.js damage(): the knockback this hit added (px/s). Predicts the carry (speed / slide friction) and starts the shot.
function camKnock(f,dvx,dvy){if(!settings.trackOn||lockBlocksTrack()||!running||ended||(camMode!=='shoulder'&&camMode!=='dynamic'&&camMode!=='cinematic'))return;
  const [a,b]=onField();if((f!==a&&f!==b)||f.phantom||!f.on)return;
  if(settings.camKeepOn&&f!==a)return;   // steady camera: riding behind the thrown opponent leaves your fighter behind the camera
  const s=Math.hypot(dvx,dvy),air=f.vz>0||f.z>25,carry=s/(air?GRAV.airFric:GRAV.groundFric);if(carry<settings.trackMinPx)return;
  const now=performance.now()/1000;
  if(track.f===f&&(track.ph===1||track.ph===2)){if(track.ph===2)track.t=0;return;}   // hit again while tracked: keep riding
  if(track.ph||now<track.next)return;
  track.f=f;track.ph=1;track.t=0;track.p0.copy(camPos);track.l0.copy(camLook);track.f0=cam.fov;
  track.dir.set(f.vx,0,f.vy);if(track.dir.lengthSq()<1e-6)track.dir.set(dvx,0,dvy);track.dir.normalize();
  // 3/4 side (Daniel 2026-11-24: "the right quarter"): settings.trackSide, right of the flight line by default
  track.side=settings.trackSide==='left'?1:-1;}
// the chase pose: behind the fighter along its travel, swung trackAngle deg to its right (side -1) or left (+1) (3/4 view, Daniel 2026-11-24:
// a thrown fighter flies backwards, so straight behind its travel = full face), looking the way it moves
function trackPose(rdt){const f=track.f;const fp=VA(f.x,f.y,f.z,1);const h=Math.hypot(f.vx,f.vy);
  if(h>60){const d=new THREE.Vector3(f.vx,0,f.vy).normalize();track.dir.lerp(d,1-Math.exp(-6*rdt)).normalize();}
  const th=settings.trackAngle*Math.PI/180*(track.side||1),bx=-track.dir.x,bz=-track.dir.z,c=Math.cos(th),sn=Math.sin(th);
  const ox=bx*c-bz*sn,oz=bx*sn+bz*c;   // the back direction turned round the fighter
  track.p.set(fp.x+ox*settings.trackDist,fp.y+settings.trackHeight,fp.z+oz*settings.trackDist);if(track.p.y<.4)track.p.y=.4;
  track.fov=BASE_FOV*(1-settings.trackZoom/100);
  if(settings.trackGolden){if(PLANET){goldenLook(bendP(track.p),bendP(fp),track.fov,track.l);track.l.copy(unbendP(track.l));}   // frame in drawn (curved) space
    else goldenLook(track.p,fp,track.fov,track.l);}
  else{track.l.copy(fp).addScaledVector(track.dir,1.6);track.l.y=fp.y+.15;}}
/* Golden-ratio framing (Daniel 2026-11-24): aim from p so the point fp lands on the top-right crossing of the phi grid
   (x = 61.8 % across, y = 38.2 % down = NDC (0.236, 0.236)) with view fov / the camera's aspect. Writes the look point. */
const _gc=new THREE.PerspectiveCamera(),_gf=new THREE.Vector3(),PHI_NDC=2/1.6180339887-1;
function goldenLook(p,fp,fov,out){_gc.position.copy(p);_gc.up.set(0,1,0);_gc.lookAt(fp);
  const tv=Math.tan(fov*Math.PI/360),th=tv*cam.aspect;
  _gc.rotateY(Math.atan(PHI_NDC*th));_gc.rotateX(-Math.atan(PHI_NDC*tv));   // turn left / tilt down: the fighter moves right / up in frame
  _gf.set(0,0,-1).applyQuaternion(_gc.quaternion);out.copy(p).addScaledVector(_gf,Math.max(1,p.distanceTo(fp)));}
// seconds until the knockback is over: fall to the ground (stunned gravity), then the ground slide down to 220 px/s
function trackLeft(f){const g=JUMP.gravity;let t=0,s=Math.hypot(f.vx,f.vy);
  if(f.z>1){const tl=(f.vz+Math.sqrt(Math.max(0,f.vz*f.vz+2*g*f.z)))/g;t+=tl;s*=Math.exp(-GRAV.airFric*tl);}
  if(s>220)t+=Math.log(s/220)/GRAV.groundFric;return t;}
const ease=u=>u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;
// returns true while the shot owns the camera (camStep then skips its own placement)
function trackStep(rdt){if(!track.ph)return false;const f=track.f;track.t+=rdt*1000;
  const gone=!f||!f.on||(camMode!=='shoulder'&&camMode!=='dynamic'&&camMode!=='cinematic')||!settings.trackOn||lockBlocksTrack();
  if(gone&&track.ph<3){track.ph=3;track.t=0;track.frozen=true;track.f0=cam.fov;}
  if(!track.frozen&&f&&f.on)trackPose(rdt);   // live chase pose in every phase (the glide back leaves from it, no freeze)
  if(track.ph===1){const u=ease(Math.min(1,track.t/Math.max(1,settings.trackInMs)));
    cam.position.lerpVectors(track.p0,track.p,u);camLookT.lerpVectors(track.l0,track.l,u);cam.fov=track.f0+(track.fov-track.f0)*u;
    if(u>=1){track.ph=2;track.t=0;}}
  else if(track.ph===2){cam.position.copy(track.p);camLookT.copy(track.l);cam.fov=track.fov;
    // ease out JUST BEFORE the knockback ends (trackLeadMs ahead of the predicted stop), or at the longest track
    if(trackLeft(f)*1000<=settings.trackLeadMs||track.t>settings.trackMaxS*1000){track.ph=3;track.t=0;track.f0=cam.fov;}}
  if(track.ph===3){const u=ease(Math.min(1,track.t/Math.max(1,settings.trackOutMs)));
    cam.position.lerpVectors(track.p,camPos,u);camLookT.lerpVectors(track.l,camLook,u);cam.fov=track.f0+(camBaseFov-track.f0)*u;
    if(u>=1){track.ph=0;track.f=null;track.frozen=false;cam.fov=camBaseFov;track.next=performance.now()/1000+settings.trackCdS;}}
  cam.updateProjectionMatrix();return true;}
const camLookT=new THREE.Vector3();
let camBaseFov=BASE_FOV;   // the fov the shot underneath wants (cinecam.js sets it in the Cinematic mode); the tracking shot glides back to it
function trackReset(){track.ph=0;track.f=null;track.frozen=false;track.next=0;skyReset();acamReset();steadyReset();cam.fov=BASE_FOV;cam.updateProjectionMatrix();}
/* Sky shot (Daniel 2026-11-28): one fighter high in the sky AND far from the other -> over the HIGH fighter's shoulder,
   looking down at the lower one. Over the shoulder, Dynamic and Cinematic; owns the camera over everything (tracking
   shot, lock-on, cinematic event shots keep running underneath for the glide back). Entry = a gradual pull away that
   orbits round the high fighter (the short way, up to 180 deg) and ends behind it; exit = a glide back to the shot
   underneath. Starts when the height gap >= skyGapM and the distance >= skyDistM; ends once either drops under
   skyEndPct % of its start value for skyEndMs (no flicker on a bobbing jump). View only: never touches the sim. */
const sky={ph:0,t:0,hi:null,lo:null,off:0,a0:0,r0:0,y0:0,da:0,p0:new THREE.Vector3(),l0:new THREE.Vector3(),f0:56,
  h:new THREE.Vector3(0,0,-1),p:new THREE.Vector3(),l:new THREE.Vector3(),fov:56};
function skyReset(){sky.ph=0;sky.t=0;sky.hi=sky.lo=null;sky.off=0;}
function skyModeOk(){return settings.skyOn&&(camMode==='shoulder'||camMode==='dynamic'||camMode==='cinematic');}
// the finished pose: behind the high fighter (away from the low one), skyShoulder to its right, skyUp above, looking at the low one
// drawn (globe-bent) space <-> flat: the pose is worked out where it is SEEN (high up, the bend stretches sideways offsets ~ (R+h)/R)
const skyBd=q=>PLANET?bendP(q):q.clone(),skyUb=q=>PLANET?unbendP(q):q.clone();
function skyPose(rdt){const A=skyBd(VA(sky.hi.x,sky.hi.y,sky.hi.z,1.2)),B=skyBd(VA(sky.lo.x,sky.lo.y,sky.lo.z,1.2));
  const hx=B.x-A.x,hz=B.z-A.z,hl=Math.hypot(hx,hz);
  if(hl>1){const k=rdt>0?1-Math.exp(-5*rdt):1;sky.h.x+=(hx/hl-sky.h.x)*k;sky.h.z+=(hz/hl-sky.h.z)*k;sky.h.y=0;sky.h.normalize();}   // straight above: keep the last line
  // Fix (Daniel 2026-11-28, "the character ends up past the camera"): the camera sat behind A on the FLAT plane at A's
  // height, so looking steeply down at B pushed A out above / behind the frame. Now it sits on the 3D line B -> A,
  // past A: A is always between the camera and B; shoulder / up offsets are across that line.
  const d=new THREE.Vector3().subVectors(B,A);if(d.lengthSq()<1e-6)d.copy(sky.h);d.normalize();   // view direction (camera -> B)
  const W=new THREE.Vector3(0,1,0),up=W.clone().addScaledVector(d,-d.dot(W));
  if(up.lengthSq()<.04)up.copy(sky.h).multiplyScalar(-1).addScaledVector(d,-d.dot(sky.h)*-1);   // looking straight down: screen up = away from the line
  up.normalize();const right=new THREE.Vector3().crossVectors(d,up).normalize(),sd=settings.skySide==='left'?-1:1;
  sky.p.copy(A).addScaledVector(d,-settings.skyBack).addScaledVector(right,sd*settings.skyShoulder).addScaledVector(up,settings.skyUp);
  sky.p.copy(skyUb(sky.p));sky.l.copy(skyUb(B.addScaledVector(up,.4)));
  sky.fov=BASE_FOV*(1-settings.skyZoom/100);}
// keep the high fighter in the frame: if the aim from cam.position puts A further off than 75 % of the half view,
// turn the aim toward A just enough
const _sA=new THREE.Vector3(),_sL=new THREE.Vector3();
function skyKeep(fov){if(!sky.hi)return;const c=skyBd(cam.position),A=skyBd(VA(sky.hi.x,sky.hi.y,sky.hi.z,1.2)),L=skyBd(camLookT);
  _sA.subVectors(A,c);const dA=_sA.length();if(dA<.3)return;_sA.divideScalar(dA);
  _sL.subVectors(L,c);const dL=_sL.length();if(dL<1e-3)return;_sL.divideScalar(dL);
  const lim=.75*Math.atan(Math.tan(fov*Math.PI/360)*Math.min(1,cam.aspect||1)),ang=Math.acos(Math.max(-1,Math.min(1,_sA.dot(_sL))));
  if(ang<=lim)return;const t=(ang-lim)/ang;_sL.lerp(_sA,t).normalize();camLookT.copy(skyUb(c.addScaledVector(_sL,dL)));}
// is the gap wide enough? (m) -> [height gap, distance, high fighter, low fighter]
function skyGap(a,b){if(!a||!b||a===b||!a.on||!b.on||a.phantom||b.phantom)return null;
  const hi=a.z>=b.z?a:b,lo=hi===a?b:a,pa=VA(a.x,a.y,a.z,0),pb=VA(b.x,b.y,b.z,0);return [Math.abs(a.z-b.z)*K,pa.distanceTo(pb),hi,lo];}
// runs after the normal shot / tracking shot placed cam.position + camLookT; under = the fov the shot underneath wants.
// Returns true while the sky shot owns the camera.
function skyStep(rdt,a,b,under){const g=skyGap(a,b);sky.t+=rdt*1000;
  const ok=skyModeOk()&&running&&!ended;
  if(!sky.ph){if(!ok||!g||g[0]<settings.skyGapM||g[1]<settings.skyDistM)return false;
    sky.ph=1;sky.t=0;sky.off=0;sky.hi=g[2];sky.lo=g[3];sky.p0.copy(cam.position);sky.l0.copy(camLookT);sky.f0=cam.fov;
    const A=VA(sky.hi.x,sky.hi.y,sky.hi.z,1.2);sky.h.set(sky.lo.x-sky.hi.x,0,sky.lo.y-sky.hi.y);if(sky.h.lengthSq()<1e-6)sky.h.set(Math.cos(sky.hi.face),0,Math.sin(sky.hi.face));sky.h.normalize();
    const dx=sky.p0.x-A.x,dz=sky.p0.z-A.z;sky.a0=Math.atan2(dz,dx);sky.r0=Math.max(.5,Math.hypot(dx,dz));sky.y0=sky.p0.y-A.y;}
  // still the same pair? (a tag-in / K.O. swaps who is on the field) -> glide back
  const same=g&&((g[2]===sky.hi&&g[3]===sky.lo)||(g[2]===sky.lo&&g[3]===sky.hi));
  if(sky.ph<3){const k=settings.skyEndPct/100;
    if(!ok||!same)sky.off=1e9;else if(g[0]<settings.skyGapM*k||g[1]<settings.skyDistM*k)sky.off+=rdt*1000;else sky.off=0;
    if(sky.off>=settings.skyEndMs){sky.ph=3;sky.t=0;sky.f0=cam.fov;}}
  if(sky.ph<3||same)skyPose(rdt);   // live pose (the glide back leaves from it)
  if(sky.ph===1){const u=Math.min(1,sky.t/Math.max(1,settings.skyInMs)),e=ease(u);
    // orbit round the high fighter: bearing from where the camera was to behind it (short way), pulling away mid-swing
    const A=VA(sky.hi.x,sky.hi.y,sky.hi.z,1.2),a1=Math.atan2(sky.p.z-A.z,sky.p.x-A.x),r1=Math.hypot(sky.p.x-A.x,sky.p.z-A.z);
    let da=((a1-sky.a0+Math.PI)%TAU+TAU)%TAU-Math.PI;const ang=sky.a0+da*e,pull=settings.skyPull*Math.sin(Math.PI*e);
    const r=sky.r0+(r1-sky.r0)*e+pull;
    cam.position.set(A.x+Math.cos(ang)*r,A.y+sky.y0+(sky.p.y-A.y-sky.y0)*e+pull*.35,A.z+Math.sin(ang)*r);
    camLookT.lerpVectors(sky.l0,sky.l,e);cam.fov=sky.f0+(sky.fov-sky.f0)*e;skyKeep(cam.fov);if(u>=1){sky.ph=2;sky.t=0;}}
  else if(sky.ph===2){cam.position.copy(sky.p);camLookT.copy(sky.l);cam.fov=sky.fov;skyKeep(cam.fov);}
  else if(sky.ph===3){const u=Math.min(1,sky.t/Math.max(1,settings.skyOutMs)),e=ease(u);
    cam.position.lerpVectors(sky.p,cam.position,e);camLookT.lerpVectors(sky.l,camLookT,e);cam.fov=sky.f0+(under-sky.f0)*e;
    if(u>=1){skyReset();cam.fov=under;}}
  if(cam.position.y<.4)cam.position.y=.4;
  cam.updateProjectionMatrix();return !!sky.ph;}
function camStep(rdt,idle){sightFrame++;
  if(idle){sightClear();cineReset();skyReset();acamReset();steadyReset();camBaseFov=BASE_FOV;if(cam.fov!==BASE_FOV){cam.fov=BASE_FOV;cam.updateProjectionMatrix();}cam.up.set(0,1,0);
    if(PLANET&&world){planetIdleCam();return;}const t=performance.now()/1000*.1;cam.position.set(Math.sin(t)*40,24,Math.cos(t)*40);cam.lookAt(0,6,0);return;}
  const [a,b]=onField();const pa=VA(a.x,a.y,a.z,1.2),pb=VA(b.x,b.y,b.z,1.2);const sep=pa.distanceTo(pb);
  const ax=steadyAxis(pa,pb,rdt);   // steady camera: the fighter -> opponent heading, turn-rate limited
  // Cinematic (cinecam.js, Daniel 2026-11-26): its own director + spring rig write camPos / camLook; lock-on still wins
  const cineOn=camMode==='cinematic'&&!lockTarget();
  if(cineOn){cineStep(rdt,a,b,pa,pb,sep,ax);steady.pv.set(0,0,0);steady.lv.set(0,0,0);}else{cineReset();camBaseFov=BASE_FOV;
  let mode=camMode;const now=performance.now()/1000;
  if(camMode==='dynamic'&&!lockTarget()){if(now>cut.t){const r=Math.random();cut.kind=sep>28?(r<.6?'side':'wide'):(r<.6?'shoulder':r<.9?'side':'wide');cut.t=now+rnd(4.5,8);cut.glide=now+1.1;}mode=cut.kind;}
  mode=lockCamMode(mode);   // combo.js: locked on = the over-the-shoulder shot on the target
  let [tgt,look]=camShot(mode,pa,pb,sep,ax);if(tgt.y<.4)tgt.y=.4;
  const snap=PLANET&&planetWrapped;
  tgt=sightAdjust(tgt,look,rdt,snap);   // cinecam.js: swing / rise / pull in to a clear line past trees, pillars, landmarks
  if(snap){planetWrapped=false;camPos.copy(tgt);camLook.copy(look);steady.pv.set(0,0,0);steady.lv.set(0,0,0);}   // a fighter came round the globe: re-frame at once
  else{const T=Math.max(0,settings.camSmoothMs)/1000*(mode==='wide'?1.6:1)*(now<cut.glide?3:1);   // a Dynamic cut glides ~3x slower
    camDamp(camPos,steady.pv,tgt,T,rdt);camDamp(camLook,steady.lv,look,T*.7,rdt);}}
  // the knockback tracking shot owns the camera while it runs (the normal shot keeps updating underneath, for the glide back)
  const tracked=trackStep(rdt);if(!tracked){cam.position.copy(camPos);camLookT.copy(camLook);}
  // the sky shot owns the camera over everything (Daniel 2026-11-28)
  const skyed=skyStep(rdt,a,b,tracked?cam.fov:cineOn?camBaseFov:BASE_FOV);
  const aw=acamStep(rdt);   // an action's own camera shot (FX Studio 3D), blended over whatever shot is underneath
  // steady camera: your fighter out of the safe zone -> glide back to the steady over-the-shoulder shot
  const fovC=aw>0&&acam.pose.fov?cam.fov+(acam.pose.fov-cam.fov)*aw:(tracked||skyed)?cam.fov:cineOn?camBaseFov:BASE_FOV;
  keepStep(rdt,pa,pb,sep,ax,fovC);
  padCamApply(camLookT);   // pad.js: the right stick orbits the shot
  // punch-in on hits: eased in (no pop), then eases back
  steady.punch+=(camPunch-steady.punch)*(1-Math.exp(-16*rdt));if(steady.punch>1e-4)cam.position.lerp(camLookT,steady.punch);camPunch=Math.max(0,camPunch-rdt*.6);
  cam.up.set(0,1,0);cam.lookAt(camLookT);if(PLANET)planetCam(camLookT);
  steady.q0.copy(cam.quaternion);   // the plain aim, before framing / dutch tilt
  if(!track.ph&&!skyed){if(cineOn)cineFinish(rdt,sep);else if(cam.fov!==BASE_FOV){cam.fov=BASE_FOV;cam.updateProjectionMatrix();}}
  if(aw>0)acamFinish(aw);
  if(steady.k>0){cam.quaternion.slerp(steady.q0,steady.k);cam.fov+=(BASE_FOV-cam.fov)*steady.k;cam.updateProjectionMatrix();}   // the guard's shot is level, normal fov
  shakeApply(rdt);   // smooth view shake (no position jolts)
  sightFade(rdt);   // cinecam.js: anything still between the camera and the fighters dithers out; X-ray gate
  shake=Math.max(0,shake-rdt*3.2);}
/* Action camera shots (Daniel 2026-11-28; data action_settings[a].cam3d, made in FX Studio 3D "Camera shot", pose maths in
   actcam.js). An action with a shot, started by an on-field fighter (yours or the opponent, any camera mode), takes the
   camera: blended in over In (0 = a cut), held for the action (or Length) + Hold, blended back out over Out. Cut short
   when the action is (hit / stunned / K.O.). Priority against the game's shots:
     low    = yields to lock-on, the Cinematic event shots, the knockback tracking shot, the sky shot and the K.O.
     normal = beats lock-on + the Cinematic event shots (ultimate / launch / crash / break); yields to tracking, sky, K.O.
     high   = also beats the tracking + sky shots; yields only to the K.O.
     always = beats everything.
   A new action's shot replaces the running one unless the running one has a higher priority. The shot clock is the sim's
   (hit-stop / slow-mo slow it with the action). Extras: Slow-mo (sim pace x Slow % for Slow ms of screen time, from
   Slow at), Shake, Crash zoom (fov narrower by Crash %, eases back), Letterbox bars while it plays. View only, except
   the slow-mo. The authored spot is played as set: sight lines don't move it, but what blocks still dithers out. */
const acam={c:null,f:null,act:null,dur:0,tick0:0,len:0,w:0,prio:0,flip:1,line:null,last:-1,out:false,crash:0,crashHold:0,slowUntil:0,pose:{}};
function acamReset(){acam.c=null;acam.f=null;acam.act=null;acam.w=0;acam.crash=0;acam.slowUntil=0;acamBars(false);}
function acamMs(){return (tick-acam.tick0+Math.max(0,Math.min(1,acc2/TICK)))*TICK;}
function acamFeet(f){return VA(f.x,f.y,f.z,0);}
// combat.js startAct: an action with a shot started
function actCamStart(f,def,a){const c=def&&def.cam3d;if(!c||!running||ended||!f||f.phantom||!f.on)return;
  const [p,q]=onField();if(f!==p&&f!==q)return;const e=enemyOf(f);if(!e)return;
  const pr=ACTCAM.PRIO[c.priority]||2;if(acam.c&&!acam.out&&pr<acam.prio)return;   // a stronger shot is playing
  acam.c=c;acam.f=f;acam.e=e;acam.act=a;acam.dur=def.dur;acam.tick0=tick;acam.len=ACTCAM.lenOf(c,def.dur);acam.prio=pr;acam.out=false;acam.last=-1;
  acam.flip=c.flip==='always'?-1:c.flip==='random'?(Math.random()<.5?-1:1):1;
  acam.line=c.lock_line?ACTCAM.lineOf(acamFeet(f),acamFeet(e),{x:Math.cos(f.face),z:Math.sin(f.face)}):null;
  // steady camera: a shot that would leave your fighter out of frame (at its start or half way) is not played
  if(settings.camKeepOn&&!acamKeeps(c,f,e)){acam.c=null;acam.f=null;acam.act=null;acam.w=0;return;}
  if(c.in_ms<=0)acam.w=1;}
function acamKeeps(c,f,e){const F=acamFeet(f),T=acamFeet(e),face={x:Math.cos(f.face),z:Math.sin(f.face)},o={};
  for(const ms of [0,acam.len*.5]){ACTCAM.pose(c,F,T,face,ms,acam.len,acam.flip,acam.line,o);if(o.p&&!camShotOk(o.p,o.l,o.fov))return false;}
  return true;}
function acamBlocked(){const p=acam.prio;if(p>=4)return false;
  const ko=camMode==='cinematic'&&cine.ev&&cine.ev.kind==='ko'&&cineNow()<cine.ev.until;if(ko)return true;
  if(p>=3)return false;if(track.ph||sky.ph)return true;
  if(p>=2)return false;return !!(lockTarget()||(camMode==='cinematic'&&cine.ev&&cineNow()<cine.ev.until));}
// after the normal / tracking / sky shot placed cam.position + camLookT: blend toward the action's shot. Returns its weight.
function acamStep(rdt){if(!acam.c)return 0;const c=acam.c,f=acam.f,e=acam.e,ms=acamMs();
  if(!acam.out){const cut=!f.on||f.ko||!e||!e.on||(f.act!==acam.act&&ms<acam.dur-TICK);if(cut||ms>=acam.len||!running||ended)acam.out=true;}
  // one-off moments
  if(!acam.out){for(const m of ACTCAM.moments(c,acam.last,ms)){
      if(m==='slow')acam.slowUntil=performance.now()+c.slow_ms;
      else if(m==='shake')shake=Math.max(shake,c.shake);
      else if(m==='crash'){acam.crash=Math.min(.8,c.crash_pct/100);acam.crashHold=performance.now()+70;}}
    acam.last=ms;}
  const want=!acam.out&&!acamBlocked()?1:0;
  if(want>acam.w)acam.w=c.in_ms<=0?1:Math.min(1,acam.w+rdt*1000/c.in_ms);
  else if(want<acam.w)acam.w=Math.max(0,acam.w-rdt*1000/Math.max(1,c.out_ms));
  if(acam.out&&acam.w<=0){acam.c=null;acam.slowUntil=0;acamBars(false);return 0;}
  if(e&&e.on)ACTCAM.pose(c,acamFeet(f),acamFeet(e),{x:Math.cos(f.face),z:Math.sin(f.face)},Math.min(ms,acam.len),acam.len,acam.flip,acam.line,acam.pose);
  const k=ACTCAM.ease(acam.w);if(!acam.pose.p)return 0;
  cam.position.lerp(acam.pose.p,k);camLookT.lerp(acam.pose.l,k);if(cam.position.y<.35)cam.position.y=.35;
  acamBars(c.letterbox&&k>.5);return k;}
// after the look / planet bend: the shot's fov (with its crash zoom) and dutch tilt
function acamFinish(k){const P=acam.pose;if(!P||!P.p)return;
  if(performance.now()>acam.crashHold)acam.crash*=.95;
  const fov=P.fov*(1-acam.crash);cam.fov=cam.fov+(fov-cam.fov)*k;cam.updateProjectionMatrix();if(P.roll)cam.rotateZ(P.roll*k);}
// main.js: sim pace while the shot's slow-mo runs
function acamSlow(){return acam.c&&performance.now()<acam.slowUntil?acam.c.slow_pct/100:1;}
let _acamBarsOn=false;function acamBars(on){if(on===_acamBarsOn)return;_acamBarsOn=on;const el=document.getElementById('lbox');if(el)el.classList.toggle('on',on);}
