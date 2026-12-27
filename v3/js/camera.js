'use strict';
/* ================= camera: the single-player camera =================
   Daniel 2026-12-06: "Instead of focusing on making it a good 2 player experience, I want to focus on making it an amazing
   1 player experience." Research + sources: v3/CAMERA_RESEARCH.md. The old modes (over the shoulder / dynamic / wide /
   cinematic director, knockback tracking shot, sky shot, steady guard) are archived in archive/camera_modes_2026-12-06/.
   His picks: one camera only; the mouse always turns it; the opponent's moves never take the camera; battle distance =
   Claude's call from the research -> pulled back and readable (God of War / Ghost of Yotei: "The closer the camera is, the
   harder it is to see incoming attacks"), with a setting to bring it closer.

   Since 2026-12-27 (Daniel: "I want fixed third person view") it is a FIXED third-person camera: your orbit only (mouse /
   right stick, C = behind you; locked on with T the heading follows the target), the look point locked to your fighter every
   frame, no assist / battle framing / long-range framing / K.O. lean / punch-in / sight-line moves. See "the step" below.
   Off-screen markers: an opponent outside the view shows as an arrow on the screen edge that way (bigger and brighter while
   it attacks you).
   View only: nothing here touches the sim, except an action shot's slow-mo (Moments). */
const camPos=new THREE.Vector3(0,20,26),camLook=new THREE.Vector3(),camLookT=new THREE.Vector3();
const BASE_FOV=56;
cam.fov=BASE_FOV;cam.updateProjectionMatrix();
const camReduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const CAM_DEG=Math.PI/180,CAM_PMIN=ACTCAM.SOLO.pmin,CAM_PMAX=ACTCAM.SOLO.pmax,CAM_P0=ACTCAM.SOLO.p0;   // pitch limits + rest pitch (rad)
// orbit state: h = heading the camera looks along the ground (rad, sim / scene x-z angle), p = pitch (+ = looking down)
const orb={h:null,p:CAM_P0,w:0,lr:0,side:1,inAt:-1e9,fp:new THREE.Vector3(),fv:new THREE.Vector3(),fy:0,fyv:0,init:false,
  lx:0,ly:0,vx:0,vy:0,ko:null,koUntil:0,punch:0,shA:0,shT:0,shP:[rnd(0,TAU),rnd(0,TAU),rnd(0,TAU),rnd(0,TAU)],mx:0,my:0};
const camAng=a=>((a+Math.PI)%TAU+TAU)%TAU-Math.PI;
const camSmooth=u=>u*u*(3-2*u);
// critically damped follow of vector cur toward tgt (velocity vel), smooth time T (s)
function camDamp(cur,vel,tgt,T,dt){if(dt<=0)return;if(T<=1e-3){cur.copy(tgt);vel.set(0,0,0);return;}
  const w=2/T,x=w*dt,e=1/(1+x+.48*x*x+.235*x*x*x);
  for(const a of ['x','y','z']){const ch=cur[a]-tgt[a],tmp=(vel[a]+w*ch)*dt;vel[a]=(vel[a]-w*tmp)*e;cur[a]=tgt[a]+(ch+tmp)*e;}}
// the same for one number: returns [value, velocity]
function camDamp1(cur,vel,tgt,T,dt){if(dt<=0||T<=1e-3)return [tgt,0];const w=2/T,x=w*dt,e=1/(1+x+.48*x*x+.235*x*x*x),ch=cur-tgt,tmp=(vel+w*ch)*dt;
  return [tgt+(ch+tmp)*e,(vel-w*tmp)*e];}
// turn angle a toward b by at most mx (rad)
const camTurn=(a,b,mx)=>{const d=camAng(b-a);return a+Math.max(-mx,Math.min(mx,d));};

/* ---------------- your input ---------------- */
// mouse: pointer lock on the game canvas while you fight (click to capture; Esc / pause frees the cursor)
const camMouse={click:false,lostAt:-1e9,failedAt:-1e9};
function camMouseOk(){return running&&!ended&&!paused&&!Menu.isOpen();}
// click = asked by a click in the fight: only then does a refusal count (input.js mouseAttacks: the next clicks attack anyway)
function camLockMouse(click){if(!settings.mouseLook||!camMouseOk()||document.pointerLockElement)return;const el=renderer.domElement,no=()=>{if(camMouse.click)camMouse.failedAt=performance.now();};camMouse.click=!!click;
  try{const r=el.requestPointerLock();if(r&&r.catch)r.catch(no);else document.addEventListener('pointerlockerror',no,{once:true});}catch(e){no();}}
function camMouseJustLost(){return performance.now()-camMouse.lostAt<250;}
document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)return;camMouse.lostAt=performance.now();
  // the browser frees the cursor on Esc: pause, as losing focus does (unless the Esc key already did)
  setTimeout(()=>{if(camMouseOk()&&!document.pointerLockElement)setPaused(true);},120);});
window.addEventListener('mousemove',ev=>{if(document.pointerLockElement!==renderer.domElement||!camMouseOk())return;orb.mx+=ev.movementX||0;orb.my+=ev.movementY||0;});
window.addEventListener('mousedown',ev=>{if(ev.button===0&&camMouseOk()&&!document.pointerLockElement)camLockMouse(true);});
// pad.js padFrame: the right stick this frame (x, y in -1..1, already past the dead zone) or null
let camStick=null;
// input.js: C / pad View = put the camera behind your fighter now
let camRecenterReq=false;
function camRecenter(){camRecenterReq=true;}

/* ---------------- events (combat, clashes, stagger ...) ---------------- */
// kind: heavy | launch | ult | ko. The fixed camera (2026-12-27) reacts to none of them (the old K.O. lean is gone).
function camEvent(kind,f){}
function camKnock(){}   // the knockback tracking shot is archived (archive/camera_modes_2026-12-06)
function trackReset(){orb.init=false;orb.h=null;orb.p=CAM_P0;orb.w=0;orb.lr=0;orb.side=1;orb.ko=null;orb.punch=0;orb.shA=0;orb.mx=orb.my=0;camStick=null;camRecenterReq=false;acamReset();
  cam.fov=BASE_FOV;cam.updateProjectionMatrix();}

/* ---------------- helpers ---------------- */
// your fighter (the only thing the camera frames)
function camYou(){const a=onField()[0];return a&&a.on&&!a.phantom?a:null;}
// is fighter f inside the safe zone of a camera at p looking at l with fov? (flat points; tested where they are drawn)
const _kc=new THREE.PerspectiveCamera();
function camSees(p,l,fov,f,m){if(!f)return true;const P=bendP(p.clone()),L=bendP(l.clone());
  _kc.fov=fov;_kc.aspect=cam.aspect||1;_kc.near=cam.near;_kc.far=cam.far;_kc.updateProjectionMatrix();
  _kc.position.copy(P);_kc.up.set(0,1,0);_kc.lookAt(L);_kc.updateMatrixWorld();m=m||.85;
  for(const h of [.9,1.6]){const v=bendP(VA(f.x,f.y,f.z,h)).project(_kc);if(!(v.z<1)||Math.abs(v.x)>m||Math.abs(v.y)>m)return false;}
  return true;}
// pitch -> distance factor and extra fov: actcam.js ACTCAM.pitchK (shared with FX Studio 3D)

/* ---------------- the step ----------------
   Fixed third-person camera (Daniel 2026-12-27): "I want the camera to be permanently placed as a third person perspective of
   the character ... always held in that central space of the screen. If the character jumps, the camera needs to be fixed on
   the character. There cannot be a time when the camera is trying to catch up ... it needs to primarily and only focus on the
   character ... remove all of those camera features where it automatically pulls away". So, every frame:
   - the look point IS your fighter (1.25 m over its feet, jumps / falls / swims included): no smoothing, no lag, no dead zone;
   - the camera sits Distance behind it along the heading, at the pitch, over the shoulder (ACTCAM.soloFrame, W = 0);
   - only YOU turn it (mouse / right stick, C = behind you). The one exception: locked on (T) the heading follows the line to
     your target. No battle pull-back, no turning toward an opponent, no long-range framing, no K.O. lean, no punch-in;
   - nothing in the world moves it off its line: sight lines only fade / X-ray what blocks (sightFade), ground / rock between
     pulls it IN along its line toward your fighter (planet.js planetCam), it never rises or turns top-down.
   Action camera shots (Settings, off by default since this change) and the view shake still play if switched on.
   space3d.js sysCamPost (after this) turns the finished pose so "up" follows the planets; it relies on camStep writing the
   whole pose every frame and on orb.h being the chart heading (it may nudge it at a gravity handover). */
let camBoomDt=0;   // planet.js planetCam: this frame's dt, for the boom easing back out
function camStep(rdt,idle){sightFrame++;
  if(idle){sightClear();acamReset();orb.init=false;if(cam.fov!==BASE_FOV){cam.fov=BASE_FOV;cam.updateProjectionMatrix();}cam.up.set(0,1,0);
    if(document.pointerLockElement)document.exitPointerLock();
    camOffscreen(null);
    if(PLANET&&world){planetIdleCam();return;}const t=performance.now()/1000*.1;cam.position.set(Math.sin(t)*40,24,Math.cos(t)*40);cam.lookAt(0,6,0);return;}
  if(document.pointerLockElement&&!camMouseOk())document.exitPointerLock();
  const you=camYou();if(!you){camOffscreen(null);return;}
  const now=performance.now()/1000,lock=lockTarget();camBoomDt=rdt;
  if(PLANET)planetWrapped=false;   // a wrap moves the chart, not the drawn fighter: nothing to re-frame (the look point is your fighter every frame)
  if(orb.h==null)orb.h=you.face||0;
  // ---- your input: mouse + right stick (S-curve)
  const sens=Math.max(.1,(settings.mouseSens||100)/100),inv=settings.mouseInvertY?-1:1;
  let dh=orb.mx*.0024*sens,dp=orb.my*.0024*sens*inv;orb.mx=orb.my=0;
  if(camStick){const s=Math.max(.1,(settings.padCamSens||100)/100),c=u=>Math.sign(u)*camSmooth(Math.min(1,Math.abs(u)));
    dh+=c(camStick[0])*150*CAM_DEG*s*rdt;dp+=c(camStick[1])*80*CAM_DEG*s*rdt*(settings.padInvertY?-1:1);}
  if(lock)dh=0;   // locked on: the heading follows the target (the stick / a flick switches targets in Training)
  if(dh||dp){orb.inAt=now;orb.h+=dh;
    // ease off before the pitch limits instead of stopping dead
    if(dp){const room=dp>0?CAM_PMAX-orb.p:orb.p-CAM_PMIN;dp*=Math.max(0,Math.min(1,room/(10*CAM_DEG)));orb.p=Math.max(CAM_PMIN,Math.min(CAM_PMAX,orb.p+dp));}}
  if(camRecenterReq){camRecenterReq=false;orb.h=lock?Math.atan2(lock.y-you.y,lock.x-you.x):you.face!=null?you.face:orb.h;orb.p=CAM_P0;orb.inAt=-1e9;}
  // ---- locked on (T): the heading turns to the line to your target (slower when you stand on top of each other)
  if(lock&&rdt>0){const dx=lock.x-you.x,dy=lock.y-you.y,hz=Math.hypot(dx,dy)*K;
    if(hz>1.2){const near=Math.min(1,(hz-1.2)/2.5),mx=240*CAM_DEG*rdt*(.25+.75*near),d=camAng(Math.atan2(dy,dx)-orb.h);orb.h+=Math.max(-mx,Math.min(mx,d*(1-Math.exp(-5*rdt))));}}
  orb.h=camAng(orb.h);
  // ---- your fighter's spot, exactly, every frame (jumps, falls, flight and water included)
  const at=VA(you.x,you.y,you.z,0),floorY=VA(you.x,you.y,0,0).y;
  orb.fp.set(at.x,0,at.z);orb.fv.set(0,0,0);orb.fy=at.y+1.25;orb.fyv=0;orb.init=true;orb.lx=you.x;orb.ly=you.y;
  // ---- the shot: look point, distance, pitch, shoulder (actcam.js ACTCAM.soloFrame: the same code FX Studio 3D's Game camera preview runs)
  const fr=ACTCAM.soloFrame({look:new THREE.Vector3(orb.fp.x,orb.fy,orb.fp.z),h:orb.h,p:orb.p,W:0,sep:1e9,foe:null,ko:null,floorY:Math.min(floorY,at.y),set:settings});
  camPos.copy(fr.p);camLook.copy(fr.l);cam.position.copy(fr.p);camLookT.copy(fr.l);
  // ---- moments: an action's own camera shot (your fighter only; Settings "Action camera shots", off by default)
  const aw=acamStep(rdt);
  orb.punch=0;camPunch=0;   // no punch-in on hits (the camera never zooms by itself)
  cam.up.set(0,1,0);cam.lookAt(camLookT);if(PLANET)planetCam(camLookT);
  const fov=fr.fov;
  if(Math.abs(cam.fov-fov)>1e-3){cam.fov=fov;cam.updateProjectionMatrix();}
  if(aw>0)acamFinish(aw);
  camShakeApply(rdt);   // smooth view shake (no position jolts; Settings "Shake strength", 0 = none)
  sightFade(rdt);   // sightlines.js: anything still between the camera and your fighter dithers out; X-ray gate
  shake=Math.max(0,shake-rdt*3.2);
  camOffscreen(you);}
// smooth shake: a small turn of the view (radians) on two slow sine mixes; amplitude eased in so a hit never jolts
function camShakeApply(rdt){const tgt=camReduce?0:Math.min(1.2,shake)*Math.max(0,settings.shakePct)/100*.05;
  orb.shA+=(tgt-orb.shA)*(1-Math.exp(-22*rdt));orb.shT+=rdt;if(orb.shA<1e-5)return;
  const t=orb.shT,Q=orb.shP,n1=Math.sin(t*23+Q[0])*.6+Math.sin(t*37+Q[1])*.4,n2=Math.sin(t*19+Q[2])*.6+Math.sin(t*41+Q[3])*.4;
  cam.rotateX(n1*orb.shA*.7);cam.rotateY(n2*orb.shA);}

/* ---------------- off-screen markers ---------------- */
let camOffEls=null;const _cov=new THREE.Vector3();
function camOffscreen(you){
  const list=[];if(you&&settings.camOffscreen&&running&&!ended&&!paused)for(const f of sides[1].team)if(f&&f.on&&!f.ko&&!f.phantom&&f.gone<=0)list.push(f);
  if(!camOffEls){if(!list.length)return;camOffEls=[];}
  while(camOffEls.length<list.length){const el=document.createElement('div');
    el.style.cssText='position:fixed;left:0;top:0;width:0;height:0;border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:20px solid #ff5a6e;pointer-events:none;z-index:4;filter:drop-shadow(0 0 4px rgba(0,0,0,.8));transition:opacity .15s;opacity:0';
    document.body.appendChild(el);camOffEls.push(el);}
  const vw=innerWidth,vh=innerHeight;
  camOffEls.forEach((el,i)=>{const f=list[i];if(!f){el.style.opacity='0';return;}
    _cov.copy(bendP(VA(f.x,f.y,f.z,1.1))).project(cam);let x=_cov.x,y=_cov.y;const behind=_cov.z>1;
    if(behind){x=-x;y=-y;}
    if(!behind&&Math.abs(x)<.94&&Math.abs(y)<.9){el.style.opacity='0';return;}
    const m=Math.max(Math.abs(x)/.9,Math.abs(y)/.82,1e-6);x/=m;y/=m;   // onto the edge box
    const sx=(x*.5+.5)*vw,sy=(-y*.5+.5)*vh,ang=Math.atan2(-y,x)+Math.PI/2;
    const hot=!!(f.act&&enemyOf(f)===you),sc=hot?1.45:1;
    el.style.opacity=hot?'1':'.75';el.style.transform='translate('+(sx-11)+'px,'+(sy-10)+'px) rotate('+ang+'rad) scale('+sc+')';});}

/* ---------------- moments: action camera shots ----------------
   (Daniel 2026-11-28; data action_settings[a].cam3d, made in FX Studio 3D "Camera shot", pose maths in actcam.js.)
   An action with a shot, started by YOUR fighter (Daniel 2026-12-06: the opponent's moves never take the camera), takes the
   camera: blended in over In (0 = a cut), held for the action (or Length) + Hold, blended back out over Out. Cut short when
   the action is (hit / stunned / K.O.). Priority: low yields to lock-on; normal and up play over it. A shot that would
   leave your fighter off the screen (at its start or half way) is not played. Extras: Slow-mo (sim pace x Slow % for Slow
   ms, setting "Action shot slow-mo"), Shake, Crash zoom, Letterbox bars (setting "Letterbox bars"). Settings "Action
   camera shots" off = none play. */
const acam={c:null,f:null,act:null,dur:0,tick0:0,len:0,w:0,prio:0,flip:1,line:null,last:-1,out:false,crash:0,crashHold:0,slowUntil:0,pose:{}};
function acamReset(){acam.c=null;acam.f=null;acam.act=null;acam.w=0;acam.crash=0;acam.slowUntil=0;acamBars(false);}
function acamMs(){return (tick-acam.tick0+Math.max(0,Math.min(1,acc2/TICK)))*TICK;}
function acamFeet(f){return VA(f.x,f.y,f.z,0);}
// combat.js startAct: an action with a shot started
function actCamStart(f,def,a){const c=def&&def.cam3d;if(!c||!settings.camMoments||!running||ended||!f||f.phantom||!f.on)return;
  if(f!==camYou())return;const e=aimOf(f)||{x:f.x+Math.cos(f.face)*300,y:f.y+Math.sin(f.face)*300,z:f.z,on:true,ko:false};   // combo.js: no lock = the shot frames a spot ahead of you
  const pr=ACTCAM.PRIO[c.priority]||2;if(acam.c&&!acam.out&&pr<acam.prio)return;   // a stronger shot is playing
  acam.c=c;acam.f=f;acam.e=e;acam.act=a;acam.dur=def.dur;acam.tick0=tick;acam.len=ACTCAM.lenOf(c,def.dur);acam.prio=pr;acam.out=false;acam.last=-1;
  acam.flip=c.flip==='always'?-1:c.flip==='random'?(Math.random()<.5?-1:1):1;
  acam.line=c.lock_line?ACTCAM.lineOf(acamFeet(f),acamFeet(e),{x:Math.cos(f.face),z:Math.sin(f.face)}):null;
  if(!acamKeeps(c,f,e)){acam.c=null;acam.f=null;acam.act=null;acam.w=0;return;}
  if(c.in_ms<=0)acam.w=1;}
function acamKeeps(c,f,e){const F=acamFeet(f),T=acamFeet(e),face={x:Math.cos(f.face),z:Math.sin(f.face)},o={};
  for(const ms of [0,acam.len*.5]){ACTCAM.pose(c,F,T,face,ms,acam.len,acam.flip,acam.line,o);if(o.p&&!camSees(o.p,o.l,o.fov,f,.98))return false;}   // anywhere on screen (an authored framing may sit off centre)
  return true;}
function acamBlocked(){return acam.prio<2&&!!lockTarget();}
// after the orbit placed cam.position + camLookT: blend toward the action's shot. Returns its weight.
function acamStep(rdt){if(!acam.c)return 0;const c=acam.c,f=acam.f,e=acam.e,ms=acamMs();
  if(!acam.out){const cut=!f.on||f.ko||!e||!e.on||(f.act!==acam.act&&ms<acam.dur-TICK);if(cut||ms>=acam.len||!running||ended)acam.out=true;}
  if(!acam.out){for(const m of ACTCAM.moments(c,acam.last,ms)){
      if(m==='slow'){if(settings.camSlowmo)acam.slowUntil=performance.now()+c.slow_ms;}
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
  acamBars(settings.camBars&&c.letterbox&&k>.5);return k;}
// after the look / planet bend: the shot's fov (with its crash zoom) and dutch tilt
function acamFinish(k){const P=acam.pose;if(!P||!P.p)return;
  if(performance.now()>acam.crashHold)acam.crash*=.95;
  const fov=P.fov*(1-acam.crash);cam.fov=cam.fov+(fov-cam.fov)*k;cam.updateProjectionMatrix();if(P.roll)cam.rotateZ(P.roll*k);}
// main.js: sim pace while the shot's slow-mo runs
function acamSlow(){return acam.c&&performance.now()<acam.slowUntil?acam.c.slow_pct/100:1;}
let _acamBarsOn=false;function acamBars(on){if(on===_acamBarsOn)return;_acamBarsOn=on;const el=document.getElementById('lbox');if(el)el.classList.toggle('on',on);}
