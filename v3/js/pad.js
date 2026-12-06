'use strict';
/* Gamepad (Daniel 2026-12-03, "action layout"; Xbox names, standard mapping, PlayStation buttons in the same places).
   Buttons are sent to the game as the matching keyboard keys, so every key rule (buffer, holds, cancel windows, menus) is
   the same for both:
     A jump (R) · B dash (Space) · X chain (J) · Y special (K) · RB special 2 (L) · RT ultimate (I) · LB parry (Ctrl+Space)
     LT held = lock-on (T on press, T again on release) · D-pad up transform (G), down fast fall / descend (F),
     left / right tag (Q / E) · View camera mode (C) · Start pause (Esc).
   Sticks: LEFT = move (pad.js padDir -> input.js readDir), how far it is pushed = speed (walk .. run); click L3 = sprint Lv2,
   double-click = Lv3, until the stick goes back to the middle. RIGHT = orbit the camera round the shot (camera.js padCamApply;
   eases back 2 s after you let go); locked on in Training, a flick left / right switches to the next dummy that way.
   Menus: D-pad / left stick = arrows, A = press, B = back, Start = pause / resume.
   Rumble on hits you deal / take (settings.padRumble). Settings group "Gamepad": dead zone, camera speed, invert Y. */
const PAD_MAP={0:'KeyR',1:'Space',2:'KeyJ',3:'KeyK',5:'KeyL',7:'KeyI',4:'Parry',6:'Lock',12:'KeyG',13:'KeyF',14:'KeyQ',15:'KeyE',8:'KeyC',9:'Escape',10:'L3'};
const PAD_MENU={12:'ArrowUp',13:'ArrowDown',14:'ArrowLeft',15:'ArrowRight',0:'Enter',1:'Escape',9:'Escape'};
// Teams screen extras (menus.js character select, Daniel 2026-12-04): X clear slot, Y switch side, LB / RB previous / next slot, Start = Fight
const PAD_TEAMS={2:'Delete',3:'KeyY',4:'BracketLeft',5:'BracketRight',9:'KeyF'};
const pad={idx:-1,prev:[],stick:null,mag:0,sprint:0,l3At:-1e9,cam:{yaw:0,pitch:0,idle:0},flick:0,menuRep:0,menuDir:null,locked:false};
// sent to the focused element (as a real key press is), not window: a key dispatched on window itself reaches every window listener in
// registration order, so the pause menu would see the same Escape that opened it and close it again
const padFire=(type,code,ctrl,shift)=>(document.activeElement||document.body).dispatchEvent(new KeyboardEvent(type,{code,key:code,ctrlKey:!!ctrl,shiftKey:!!shift,bubbles:true,cancelable:true}));
function padGet(){const P=navigator.getGamepads?navigator.getGamepads():[];if(pad.idx>=0&&P[pad.idx]&&P[pad.idx].connected)return P[pad.idx];
  for(const p of P)if(p&&p.connected&&p.buttons.length>=16){pad.idx=p.index;return p;}pad.idx=-1;return null;}
const padDead=()=>clamp((settings.padDead||20)/100,.05,.6);
function padAxis(x,y){const m=Math.hypot(x,y),d=padDead();if(m<d)return null;const u=Math.min(1,(m-d)/(1-d));return {x:x/m,y:y/m,u};}
// input.js readDir: the left stick (unit dir in stick space, y down = back) or null; pad.mag = how far it is pushed (0..1)
function padDir(){return pad.stick;}
// sprint.js playerLv: L3 sprint level (0 = none)
function padSprintLv(){return pad.sprint;}
function padRumble(wv,mine){if(!settings.padRumble)return;const p=padGet();const A=p&&p.vibrationActuator;if(!A||!A.playEffect)return;
  try{A.playEffect('dual-rumble',{duration:40+wv*35,strongMagnitude:clamp(.15*wv+(mine?0:.15),0,1),weakMagnitude:clamp(.25+.12*wv,0,1)});}catch(e){}}
// render frame (main.js): read the pad
function padFrame(rdt){const p=padGet();if(!p){pad.stick=null;pad.mag=0;return;}
  const B=p.buttons.map(b=>b.pressed||b.value>.5),menu=Menu.isOpen(),inFight=running&&!ended&&!paused&&!menu;
  if(B.some(x=>x))sfxInit();
  // left stick
  const L=padAxis(p.axes[0]||0,p.axes[1]||0);pad.stick=inFight&&L?[L.x,L.y]:null;pad.mag=L?Math.max(.3,L.u):0;if(!L)pad.sprint=0;
  // buttons
  for(let i=0;i<B.length;i++){const on=B[i],was=!!pad.prev[i];if(on===was)continue;
    if(menu||!running||ended){const tm=menu&&Menu.current()==='teams';const k=(tm&&PAD_TEAMS[i])||PAD_MENU[i];if(on&&k){if(k==='Enter'){const el=document.activeElement;if(el&&el.tagName==='BUTTON'&&!el.dataset.cyc)el.click();else padFire('keydown',k);}else padFire('keydown',k);}continue;}
    const k=PAD_MAP[i];if(!k)continue;
    if(k==='L3'){if(on){const now=performance.now();pad.sprint=now-pad.l3At<=SPRINT.tapMs?3:2;pad.l3At=now;}continue;}
    if(k==='Lock'){if(on&&!lockOn)padFire('keydown','KeyT');else if(!on&&lockOn)padFire('keydown','KeyT');continue;}
    if(k==='Parry'){PARRY_HELD.pad=on;if(on)padFire('keydown','Space',true);continue;}   // held: parryphase.js hold parry
    if(on&&B[11]&&(k==='KeyK'||k==='KeyL'||k==='Space')){padFire('keydown',k,false,true);continue;}   // energy.js: R3 held + Y / RB = EX, + B = flash cancel / break free
    padFire(on?'keydown':'keyup',k);}
  pad.prev=B;
  // menus: left stick as arrows (with repeat)
  if(menu||!running){const M=padAxis(p.axes[0]||0,p.axes[1]||0);const d=M?(Math.abs(M.y)>Math.abs(M.x)?(M.y<0?'ArrowUp':'ArrowDown'):(M.x<0?'ArrowLeft':'ArrowRight')):null;
    if(d&&(d!==pad.menuDir||performance.now()>pad.menuRep)){padFire('keydown',d);pad.menuRep=performance.now()+(d===pad.menuDir?120:380);}pad.menuDir=d;
    if(menu&&Menu.current()==='teams'&&typeof TeamView!=='undefined'){const RS=padAxis(p.axes[2]||0,p.axes[3]||0);if(RS)TeamView.rotate(RS.x*RS.u*rdt*3);}   // right stick turns the preview
    return;}
  // right stick: camera orbit / lock switch
  const R=padAxis(p.axes[2]||0,p.axes[3]||0),C=pad.cam;
  if(lockOn){if(R&&Math.abs(R.x)*R.u>.7&&!pad.flick){pad.flick=1;padLockSwitch(R.x>0?1:-1);}else if(!R)pad.flick=0;C.idle+=rdt;}
  else if(R){const s=(settings.padCamSens||100)/100;C.yaw+=R.x*R.u*2.6*s*rdt;C.pitch=clamp(C.pitch+(settings.padInvertY?-1:1)*R.y*R.u*1.3*s*rdt,-.35,.7);C.idle=0;}
  else C.idle+=rdt;
  if(C.idle>2){const k=1-Math.exp(-2.5*rdt);C.yaw*=1-k;C.pitch*=1-k;if(Math.abs(C.yaw)<1e-3)C.yaw=0;if(Math.abs(C.pitch)<1e-3)C.pitch=0;}}
// camera.js camStep, before shake: orbit the camera round its look point by the right stick's offset
const _pcV=new THREE.Vector3();
function padCamApply(look){const C=pad.cam;if(!C.yaw&&!C.pitch)return;_pcV.copy(cam.position).sub(look);
  const r=_pcV.length();if(r<1e-3)return;let yaw=Math.atan2(_pcV.x,_pcV.z)+C.yaw,el=Math.asin(clamp(_pcV.y/r,-1,1))+C.pitch;el=clamp(el,-.15,1.35);
  cam.position.set(look.x+r*Math.cos(el)*Math.sin(yaw),look.y+r*Math.sin(el),look.z+r*Math.cos(el)*Math.cos(yaw));}
// Training, locked on: switch to the next dummy to the right (+1) / left (-1) of the current one, as seen from your fighter
function padLockSwitch(dir){if(!training||!lockT)return;const p=lockPlayer();if(!p)return;const base=Math.atan2(lockT.y-p.y,lockT.x-p.x);let best=null,bd=1e9;
  for(const d of trainDummies()){if(d===lockT||d.phantom)continue;let a=Math.atan2(d.y-p.y,d.x-p.x)-base;a=((a+Math.PI)%TAU+TAU)%TAU-Math.PI;
    if(Math.sign(a)!==dir)continue;if(Math.abs(a)<bd){bd=Math.abs(a);best=d;}}
  if(best){lockT=best;callout('LOCK ON',best.k.name,'#ffc857',.35,true);}}
window.addEventListener('gamepadconnected',ev=>{pad.idx=ev.gamepad.index;if(running)callout('Gamepad connected',ev.gamepad.id.slice(0,40),'#8fd3ff',.8,true);});
