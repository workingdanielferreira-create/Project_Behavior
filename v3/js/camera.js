'use strict';
/* ================= camera: the single-player camera =================
   Daniel 2026-12-06: "Instead of focusing on making it a good 2 player experience, I want to focus on making it an amazing
   1 player experience." Research + sources: v3/CAMERA_RESEARCH.md. The old modes (over the shoulder / dynamic / wide /
   cinematic director, knockback tracking shot, sky shot, steady guard) are archived in archive/camera_modes_2026-12-06/.
   His picks: one camera only; the mouse always turns it; the opponent's moves never take the camera; battle distance =
   Claude's call from the research -> pulled back and readable (God of War / Ghost of Yotei: "The closer the camera is, the
   harder it is to see incoming attacks"), with a setting to bring it closer.

   ONE CAMERA, THREE LAYERS
   1. Orbit (yours): yaw / pitch round your fighter, turned by the mouse (pointer lock; click the game to capture it) and
      the pad's right stick (S-curve response: slow near the middle for fine aim). Distance, height and FOV are one curve of
      the pitch (look up = the camera drops and comes in, a little wider; look down = it rises and backs off), and turns ease
      off before the pitch limits. Over the right shoulder (Shoulder offset).
   2. Assist (only once you have left the camera alone for Auto-camera delay; never fights your input):
      - Exploring (no opponent near): drifts round behind the way you actually move (measured, so running into a wall does
        not swing it), eased within 45 deg, never swings round when you run toward the camera; pitch drifts back to level.
      - Battle (opponent within ~22 m, fades out by ~40 m): eases farther and higher (Battle distance), the look point leans
        toward the opponent, the heading turns to keep the opponent ahead of you (Battle turn speed, slower up close, holds
        when you stand on top of each other), the pitch tilts toward an opponent high above / below.
      - Locked on (T / middle mouse / LT): the heading follows the line to the target at once (mouse left / right is ignored).
      - C (pad View) = snap the heading behind your fighter now.
   3. Moments (rare, authored): an action's own camera shot (FX Studio 3D "Camera shot", cam3d) plays ONLY for your
      fighter's moves. Hits: a small punch-in + the smooth shake. K.O.: the look leans toward the fallen for a moment.
   Your fighter's height: small hops do not move the camera (the first Jump dead zone of height is ignored); higher up it
   follows softly. Fast moves: a blink / tag-in / globe wrap re-frames at once (a cut) instead of a whip.
   Off-screen markers: an opponent outside the view shows as an arrow on the screen edge that way (bigger and brighter while
   it attacks you). Sight lines (sightlines.js) still swing / rise / pull in past trees and fade or X-ray what still blocks.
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
const camMouse={want:false,lostAt:-1e9,failedAt:-1e9};
function camMouseOk(){return running&&!ended&&!paused&&!Menu.isOpen();}
function camLockMouse(){if(!settings.mouseLook||!camMouseOk()||document.pointerLockElement)return;const el=renderer.domElement;
  try{const r=el.requestPointerLock();if(r&&r.catch)r.catch(()=>{camMouse.failedAt=performance.now();});}catch(e){camMouse.failedAt=performance.now();}}
function camMouseJustLost(){return performance.now()-camMouse.lostAt<250;}
document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)return;camMouse.lostAt=performance.now();
  // the browser frees the cursor on Esc: pause, as losing focus does (unless the Esc key already did)
  setTimeout(()=>{if(camMouseOk()&&!document.pointerLockElement)setPaused(true);},120);});
window.addEventListener('mousemove',ev=>{if(document.pointerLockElement!==renderer.domElement||!camMouseOk())return;orb.mx+=ev.movementX||0;orb.my+=ev.movementY||0;});
window.addEventListener('mousedown',ev=>{if(ev.button===0&&camMouseOk()&&!document.pointerLockElement)camLockMouse();});
// pad.js padFrame: the right stick this frame (x, y in -1..1, already past the dead zone) or null
let camStick=null;
// input.js: C / pad View = put the camera behind your fighter now
let camRecenterReq=false;
function camRecenter(){camRecenterReq=true;}

/* ---------------- events (combat, clashes, stagger ...) ---------------- */
// kind: heavy | launch | ult | ko. The single-player camera only reacts to the K.O. (the look leans toward the fallen).
function camEvent(kind,f){if(kind==='ko'&&f){orb.ko=f;orb.koUntil=performance.now()/1000+1.6;}}
function camKnock(){}   // the knockback tracking shot is archived (archive/camera_modes_2026-12-06)
function trackReset(){orb.init=false;orb.h=null;orb.p=CAM_P0;orb.w=0;orb.lr=0;orb.side=1;orb.ko=null;orb.punch=0;orb.shA=0;orb.mx=orb.my=0;camStick=null;camRecenterReq=false;acamReset();
  cam.fov=BASE_FOV;cam.updateProjectionMatrix();}

/* ---------------- helpers ---------------- */
// your fighter and the opponent the camera frames (null when there is none near enough to matter)
function camYou(){const a=onField()[0];return a&&a.on&&!a.phantom?a:null;}
function camFoe(you){if(!you)return null;const t=lockTarget();if(t)return t;const e=enemyOf(you);return e&&e.on&&!e.ko&&!e.phantom?e:null;}
// is fighter f inside the safe zone of a camera at p looking at l with fov? (flat points; tested where they are drawn)
const _kc=new THREE.PerspectiveCamera();
function camSees(p,l,fov,f,m){if(!f)return true;const P=bendP(p.clone()),L=bendP(l.clone());
  _kc.fov=fov;_kc.aspect=cam.aspect||1;_kc.near=cam.near;_kc.far=cam.far;_kc.updateProjectionMatrix();
  _kc.position.copy(P);_kc.up.set(0,1,0);_kc.lookAt(L);_kc.updateMatrixWorld();m=m||.85;
  for(const h of [.9,1.6]){const v=bendP(VA(f.x,f.y,f.z,h)).project(_kc);if(!(v.z<1)||Math.abs(v.x)>m||Math.abs(v.y)>m)return false;}
  return true;}
// pitch -> distance factor and extra fov: actcam.js ACTCAM.pitchK (shared with FX Studio 3D)

/* ---------------- the step ---------------- */
function camStep(rdt,idle){sightFrame++;
  if(idle){sightClear();acamReset();orb.init=false;if(cam.fov!==BASE_FOV){cam.fov=BASE_FOV;cam.updateProjectionMatrix();}cam.up.set(0,1,0);
    if(document.pointerLockElement)document.exitPointerLock();
    camOffscreen(null);
    if(PLANET&&world){planetIdleCam();return;}const t=performance.now()/1000*.1;cam.position.set(Math.sin(t)*40,24,Math.cos(t)*40);cam.lookAt(0,6,0);return;}
  if(document.pointerLockElement&&!camMouseOk())document.exitPointerLock();
  const you=camYou();if(!you){camOffscreen(null);return;}
  const now=performance.now()/1000,foe=camFoe(you),lock=lockTarget();
  // ---- your fighter's measured movement (px/s; a blink / tag-in / wrap is a jump, not speed)
  let jumped=!orb.init||(PLANET&&planetWrapped);
  {const dx=you.x-orb.lx,dy=you.y-orb.ly;if(Math.hypot(dx,dy)>600)jumped=true;
    else if(rdt>0){const k=1-Math.exp(-8*rdt);orb.vx+=(dx/rdt-orb.vx)*k;orb.vy+=(dy/rdt-orb.vy)*k;}
    orb.lx=you.x;orb.ly=you.y;}
  if(jumped){orb.vx=orb.vy=0;if(PLANET)planetWrapped=false;}
  if(orb.h==null)orb.h=foe?Math.atan2(foe.y-you.y,foe.x-you.x):you.face||0;
  // ---- long range (planet system, space3d.js; Doodo 2026-12-12): the opponent on another planet / out in space. The camera stays
  // anchored over YOUR shoulder (you never leave the frame), turns + tilts so the opponent sits in the frame, pans sideways to the
  // shoulder that keeps the two of you apart on screen, and widens a little: big you in front, small far opponent = the distance.
  // dv = where the opponent is drawn, from you (scene = flat space round you: the anchor sits under you at range)
  let LRw=0,dv=null;
  if(foe&&typeof sysActive==='function'&&sysActive()){const ds=sysPos(foe).distanceTo(sysPos(you));LRw=camSmooth(clamp((ds-30)/40,0,1));
    if(LRw>0)dv=bendP(VA(foe.x,foe.y,foe.z,1.1)).sub(bendP(VA(you.x,you.y,you.z,1.1)));}
  orb.lr+=(LRw-(orb.lr||0))*(1-Math.exp(-rdt/.6));const LR=orb.lr||0;
  // ---- battle weight: an opponent near enough to fight (fades in / out slowly, no lurch)
  const sep=foe?VA(you.x,you.y,you.z,1.2).distanceTo(VA(foe.x,foe.y,foe.z,1.2)):1e9;
  const wT=lock?1:sep<=22?1:sep>=40?0:1-(sep-22)/18;orb.w+=(wT-orb.w)*(1-Math.exp(-rdt/.9));const W=camSmooth(Math.max(0,Math.min(1,orb.w)));
  // ---- your input: mouse + right stick (S-curve)
  const sens=Math.max(.1,(settings.mouseSens||100)/100),inv=settings.mouseInvertY?-1:1;
  let dh=orb.mx*.0024*sens,dp=orb.my*.0024*sens*inv;orb.mx=orb.my=0;
  if(camStick){const s=Math.max(.1,(settings.padCamSens||100)/100),c=u=>Math.sign(u)*camSmooth(Math.min(1,Math.abs(u)));
    dh+=c(camStick[0])*150*CAM_DEG*s*rdt;dp+=c(camStick[1])*80*CAM_DEG*s*rdt*(settings.padInvertY?-1:1);}
  if(lock)dh=0;   // locked on: the heading follows the target (the stick / a flick switches targets in Training)
  if(dh||dp){orb.inAt=now;orb.h+=dh;
    // ease off before the pitch limits instead of stopping dead
    if(dp){const room=dp>0?CAM_PMAX-orb.p:orb.p-CAM_PMIN;dp*=Math.max(0,Math.min(1,room/(10*CAM_DEG)));orb.p=Math.max(CAM_PMIN,Math.min(CAM_PMAX,orb.p+dp));}}
  if(camRecenterReq){camRecenterReq=false;orb.h=lock?Math.atan2(lock.y-you.y,lock.x-you.x):you.face!=null?you.face:orb.h;orb.p=CAM_P0;orb.inAt=-1e9;jumped=true;}
  // ---- assist: only once the camera has been left alone (locked on: always)
  const idleS=now-orb.inAt,auto=lock||(settings.camAuto&&idleS>=Math.max(0,settings.camAutoDelayS));
  if(auto&&rdt>0){
    if(foe&&(W>.5||lock)){const dx=foe.x-you.x,dy=foe.y-you.y,hz=Math.hypot(dx,dy)*K;
      if(hz>1.2){const near=Math.min(1,(hz-1.2)/2.5),mx=(lock?240:Math.max(10,settings.camTurnDps))*CAM_DEG*rdt*(.25+.75*near);
        // keep the opponent in a comfortable zone, not dead ahead (a dead zone, like a film operator; Nesky / Cinemachine):
        // within 30 deg of the heading = leave it; 30..110 deg = turn just enough to bring it back to 30 deg; further round
        // (you are running away from it) = no swing while you move (the off-screen arrow shows it), a slow turn once you stand.
        // Locked on: straight at it.
        const want=Math.atan2(dy,dx),d=camAng(want-orb.h),ad=Math.abs(d),moving=Math.hypot(orb.vx,orb.vy)>100;
        let need=lock?d:ad<=30*CAM_DEG?0:ad<=110*CAM_DEG?d-Math.sign(d)*30*CAM_DEG:moving?0:d*.5;
        if(need)orb.h+=Math.max(-mx,Math.min(mx,need*(1-Math.exp(-5*rdt))));}
      // tilt toward an opponent high above / far below
      const up=(foe.z-you.z)*K,pT=CAM_P0-Math.max(-.35,Math.min(.45,Math.atan2(up,Math.max(2,hz))*.6));
      orb.p=camTurn(orb.p,pT,40*CAM_DEG*rdt);}
    else if(dv&&LR>.05){const hz=Math.hypot(dv.x,dv.z),want=Math.atan2(dv.z,dv.x),d=camAng(want-orb.h),ad=Math.abs(d),mx=Math.max(10,settings.camTurnDps)*CAM_DEG*rdt;
      const need=ad<=18*CAM_DEG?0:d-Math.sign(d)*18*CAM_DEG;if(need)orb.h+=Math.max(-mx,Math.min(mx,need*(1-Math.exp(-4*rdt))));
      const el=Math.atan2(dv.y,Math.max(1,hz)),pT=clamp(CAM_P0-el*.7,CAM_PMIN,CAM_PMAX);orb.p=camTurn(orb.p,pT,35*CAM_DEG*rdt);}
    else{const sp=Math.hypot(orb.vx,orb.vy);
      if(sp>150){const vh=Math.atan2(orb.vy,orb.vx),d=camAng(vh-orb.h);
        if(Math.abs(d)<120*CAM_DEG){const mx=Math.max(5,settings.camAutoDps)*CAM_DEG*rdt*Math.min(1,sp/600),k=Math.min(1,Math.abs(d)/(45*CAM_DEG));orb.h+=Math.sign(d)*Math.min(Math.abs(d),mx*k);}}
      orb.p=camTurn(orb.p,CAM_P0,30*CAM_DEG*rdt);}}
  orb.h=camAng(orb.h);
  // ---- your fighter's spot: small hops are ignored, higher up it follows softly; the camera never lags more than 2.5 m
  const foot=VA(you.x,you.y,0,0),air=Math.max(0,you.z*K),dead=Math.max(0,settings.camJumpDeadM),yT=foot.y+1.25+Math.max(0,air-dead);
  const P=new THREE.Vector3(foot.x,0,foot.z);
  if(jumped||!orb.init){orb.fp.copy(P);orb.fv.set(0,0,0);orb.fy=yT;orb.fyv=0;orb.init=true;}
  else{const T=Math.max(0,settings.camSmoothMs)/1000;camDamp(orb.fp,orb.fv,P,T,rdt);
    [orb.fy,orb.fyv]=camDamp1(orb.fy,orb.fyv,yT,air>0?.38:.14,rdt);
    const off=Math.hypot(orb.fp.x-P.x,orb.fp.z-P.z);if(off>2.5){const k=2.5/off;orb.fp.x=P.x+(orb.fp.x-P.x)*k;orb.fp.z=P.z+(orb.fp.z-P.z)*k;}
    if(Math.abs(orb.fy-yT)>3){orb.fy=yT+Math.sign(orb.fy-yT)*3;}}
  // ---- the shot: look point, distance, pitch, shoulder
  // (actcam.js ACTCAM.soloFrame: the same code FX Studio 3D's Game camera preview runs)
  const ko=orb.ko&&now<orb.koUntil&&orb.ko.on?{at:VA(orb.ko.x,orb.ko.y,orb.ko.z,.6),u:Math.min(1,(orb.koUntil-now)/.5)*.35}:null;
  const fr=ACTCAM.soloFrame({look:new THREE.Vector3(orb.fp.x,orb.fy,orb.fp.z),h:orb.h,p:orb.p,W,sep,foe:foe?VA(foe.x,foe.y,foe.z,1.1):null,ko,floorY:foot.y,set:settings});
  const tgt=fr.p,look=fr.l;
  if(LR>.01){const dist=fr.p.distanceTo(fr.l),rx=-Math.sin(orb.h),rz=Math.cos(orb.h);
    // the side the opponent is on (relative to your heading) picks the shoulder; eased so it never snaps across
    const sideT=dv?(Math.sign(camAng(Math.atan2(dv.z,dv.x)-orb.h))||1):(orb.side||1);orb.side=(orb.side||1)+(sideT-(orb.side||1))*(1-Math.exp(-rdt/.8));
    const shK=Math.max(0,settings.camShoulderM)*(1-.35*W),ex=(orb.side*(1+1.2*LR)-1)*shK*LR;
    tgt.x+=rx*ex;tgt.z+=rz*ex;look.x+=rx*ex*.6;look.z+=rz*ex*.6;
    // the look leans toward the opponent (it enters the frame; the lean stays shorter than the camera's distance, so you stay in)
    if(dv){const n=dv.clone().normalize(),k=dist*.38*LR;look.addScaledVector(n,k);}
    fr.fov+=6*LR;}
  // sight lines (sightlines.js): swing / rise / pull in to a clear line past trees, pillars, landmarks
  const placed=sightAdjust(tgt,look,rdt,jumped);
  camPos.copy(placed);camLook.copy(look);cam.position.copy(placed);camLookT.copy(look);
  // ---- moments: an action's own camera shot (your fighter only)
  const aw=acamStep(rdt);
  // punch-in on hits: eased in (no pop), then eases back
  orb.punch+=(camPunch-orb.punch)*(1-Math.exp(-16*rdt));if(orb.punch>1e-4)cam.position.lerp(camLookT,orb.punch);camPunch=Math.max(0,camPunch-rdt*.6);
  cam.up.set(0,1,0);cam.lookAt(camLookT);if(PLANET)planetCam(camLookT);
  const fov=fr.fov;
  if(Math.abs(cam.fov-fov)>1e-3){cam.fov=fov;cam.updateProjectionMatrix();}
  if(aw>0)acamFinish(aw);
  camShakeApply(rdt);   // smooth view shake (no position jolts)
  sightFade(rdt);   // sightlines.js: anything still between the camera and the fighters dithers out; X-ray gate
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
  if(f!==camYou())return;const e=enemyOf(f);if(!e)return;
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
