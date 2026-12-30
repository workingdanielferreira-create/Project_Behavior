'use strict';
/* Gamepad (Daniel 2026-12-03, "action layout"; Xbox names, standard mapping, PlayStation buttons in the same places).
   Buttons are sent to the game as the matching keyboard keys, so every key rule (buffer, holds, cancel windows, menus) is
   the same for both:
     (Mr D 2026-12-30) A jump (R) · B dash (Space) · X light (KeyJ) · Y heavy (X) · X+Y grab · RB projectile (Z) · LB parry (Ctrl+Space)
     RT held: X special (KeyK), Y special 2 (L), RB special mode (B) · LT held: X / Y EX special, B flash cancel, RB ultimate (KeyI)
     R3 lock-on (T) · D-pad up transform (G), down fast fall / descend (F) or drop a form (H), left / right tag (Q / E)
     View tap camera behind you (C), held = planet leap (V) · Start pause (Esc).
   Sticks: LEFT = move (pad.js padDir -> input.js readDir), how far it is pushed = speed (walk .. run); click L3 = sprint Lv2,
   double-click = Lv3, until the stick goes back to the middle. RIGHT = turn the camera (camera.js camStick, S-curve there;
   Daniel 2026-12-06 single-player camera); locked on in Training, a flick left / right switches to the next dummy that way.
   Menus: D-pad / left stick = arrows, A = press, B = back, Start = pause / resume.
   Rumble on hits you deal / take (settings.padRumble). Settings group "Gamepad": dead zone, camera speed, invert Y. */
const PAD_MAP={0:'KeyR',1:'Space',2:'KeyJ',3:'KeyX',4:'Parry',5:'KeyZ',6:'LT',7:'RT',8:'View',9:'Escape',10:'L3',11:'Lock',12:'KeyG',13:'Down',14:'KeyQ',15:'KeyE'};
// held trigger -> what the buttons become (LT wins over RT): RT = specials + special mode, LT = EX, flash cancel, ultimate
const PAD_RT={2:'KeyK',3:'KeyL',5:'KeyB'},PAD_LT={2:'ExK',3:'ExL',1:'Flash',5:'KeyI'};
const PAD_HOLD_MS=300;   // View held this long aims a planet leap; a tap = the camera behind you
const PAD_MENU={12:'ArrowUp',13:'ArrowDown',14:'ArrowLeft',15:'ArrowRight',0:'Enter',1:'Escape',9:'Escape'};
// Teams screen extras (menus.js character select, Daniel 2026-12-04): X clear slot, Y switch side, LB / RB previous / next slot, Start = Fight
const PAD_TEAMS={2:'Delete',3:'KeyY',4:'BracketLeft',5:'BracketRight',9:'KeyF'};
const pad={idx:-1,prev:[],stick:null,mag:0,sprint:0,l3At:-1e9,flick:0,menuRep:0,menuDir:null,down:{},viewAt:0,viewLeap:false};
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
function padFrame(rdt){const p=padGet();camStick=null;if(!p){pad.stick=null;pad.mag=0;return;}
  const B=p.buttons.map(b=>b.pressed||b.value>.5),menu=Menu.isOpen(),inFight=running&&!ended&&!paused&&!menu;
  if(B.some(x=>x))sfxInit();
  // left stick
  const L=padAxis(p.axes[0]||0,p.axes[1]||0);pad.stick=inFight&&L?[L.x,L.y]:null;pad.mag=L?Math.max(.3,L.u):0;if(!L)pad.sprint=0;
  // buttons
  for(let i=0;i<B.length;i++){const on=B[i],was=!!pad.prev[i];if(on===was)continue;
    if(!on&&(pad.down[i]||!(menu||!running||ended))){const d=pad.down[i];delete pad.down[i];   // let go: the same code that went down, whatever the triggers do now
      if(d==='Parry'){PARRY_HELD.pad=false;}
      else if(d==='View'){if(pad.viewLeap){if(inFight)padFire('keyup','KeyV');else{SYS.leapHold=0;keys.KeyV=false;}}else if(inFight)padFire('keydown','KeyC'),padFire('keyup','KeyC');}
      else if(d&&d!=='LT'&&d!=='RT'&&d!=='L3')padFire('keyup',d);
      continue;}
    if(menu||!running||ended){const tm=menu&&Menu.current()==='teams';const k=(tm&&PAD_TEAMS[i])||PAD_MENU[i];if(on&&k){if(k==='Enter'){const el=document.activeElement;if(el&&el.tagName==='BUTTON'&&!el.dataset.cyc)el.click();else padFire('keydown',k);}else padFire('keydown',k);}continue;}
    if(!on)continue;
    let k=(B[6]&&PAD_LT[i])||(B[7]&&!B[6]&&PAD_RT[i])||PAD_MAP[i];if(!k)continue;
    if(k==='L3'){const now=performance.now();pad.sprint=now-pad.l3At<=SPRINT.tapMs?3:2;pad.l3At=now;continue;}
    if(k==='LT'||k==='RT')continue;
    if(k==='Lock'){padFire('keydown','KeyT');continue;}
    if(k==='Parry'){PARRY_HELD.pad=true;pad.down[i]=k;padFire('keydown','Space',true);continue;}   // held: parryphase.js hold parry
    if(k==='View'){pad.down[i]=k;pad.viewAt=performance.now();pad.viewLeap=false;continue;}
    if(k==='ExK'||k==='ExL'||k==='Flash'){padFire('keydown',k==='ExK'?'KeyK':k==='ExL'?'KeyL':'Space',false,true);continue;}   // energy.js
    if(k==='Down'){const f=sides[0].team[sides[0].on];k=f&&f.z<=8&&f.form3>0&&!canFly(f)?'KeyH':'KeyF';}   // on the ground in a form: drop it
    pad.down[i]=k;padFire('keydown',k);}
  if(inFight&&pad.down[8]==='View'&&!pad.viewLeap&&performance.now()-pad.viewAt>PAD_HOLD_MS){pad.viewLeap=true;padFire('keydown','KeyV');}
  pad.prev=B;
  // menus: left stick as arrows (with repeat)
  if(menu||!running){const M=padAxis(p.axes[0]||0,p.axes[1]||0);const d=M?(Math.abs(M.y)>Math.abs(M.x)?(M.y<0?'ArrowUp':'ArrowDown'):(M.x<0?'ArrowLeft':'ArrowRight')):null;
    if(d&&(d!==pad.menuDir||performance.now()>pad.menuRep)){padFire('keydown',d);pad.menuRep=performance.now()+(d===pad.menuDir?120:380);}pad.menuDir=d;
    if(menu&&Menu.current()==='teams'&&typeof TeamView!=='undefined'){const RS=padAxis(p.axes[2]||0,p.axes[3]||0);if(RS)TeamView.rotate(RS.x*RS.u*rdt*3);}   // right stick turns the preview
    return;}
  // right stick: the camera (camera.js) / lock switch
  const R=padAxis(p.axes[2]||0,p.axes[3]||0);
  if(lockOn){if(R&&Math.abs(R.x)*R.u>.7&&!pad.flick){pad.flick=1;padLockSwitch(R.x>0?1:-1);}else if(!R)pad.flick=0;if(R)camStick=[0,R.y*R.u];}
  else if(R)camStick=[R.x*R.u,R.y*R.u];}
// Training, locked on: switch to the next dummy to the right (+1) / left (-1) of the current one, as seen from your fighter
function padLockSwitch(dir){if(!training||!lockT)return;const p=lockPlayer();if(!p)return;const base=Math.atan2(lockT.y-p.y,lockT.x-p.x);let best=null,bd=1e9;
  for(const d of trainDummies()){if(d===lockT||d.phantom)continue;let a=Math.atan2(d.y-p.y,d.x-p.x)-base;a=((a+Math.PI)%TAU+TAU)%TAU-Math.PI;
    if(Math.sign(a)!==dir)continue;if(Math.abs(a)<bd){bd=Math.abs(a);best=d;}}
  if(best){lockT=best;callout('LOCK ON',best.k.name,'#ffc857',.35,true);}}
window.addEventListener('gamepadconnected',ev=>{pad.idx=ev.gamepad.index;if(running)callout('Gamepad connected',ev.gamepad.id.slice(0,40),'#8fd3ff',.8,true);});
