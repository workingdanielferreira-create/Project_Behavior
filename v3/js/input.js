'use strict';
/* Input: keyboard state, camera-relative WASD, commands (snap, chain, skills, intents, tag, jump / fast fall or fly, sprint, camera recenter, control level). Mouse look: camera.js.
   Attacks are on the mouse (Mr D 2026-12-27): left click = KeyJ (normal chain), Ctrl + left click = KeyK (special), wheel click = KeyI
   (ultimate); L (special 2) stays a key. KeyJ / KeyK / KeyI (and "J / K / I" in comments) are still the names of those attack slots in
   the code; the letter keys themselves no longer attack. The gamepad (pad.js) sends the same codes. */
/* ================= input ================= */
const keys={};let inputDir=null;const GAMEK={KeyX:1,KeyZ:1,KeyB:1,KeyH:1,KeyR:1,KeyF:1,KeyC:1,KeyW:1,KeyA:1,KeyS:1,KeyD:1,ArrowUp:1,ArrowDown:1,ArrowLeft:1,ArrowRight:1,Space:1,KeyJ:1,KeyK:1,KeyL:1,KeyI:1,Digit1:1,Digit2:1,Digit3:1,Digit4:1,KeyQ:1,KeyE:1,KeyT:1,KeyG:1,KeyV:1,Tab:1,Escape:1,KeyP:1};
let inputMag=1;   // how far the move input is pushed (0..1): keys = 1, the pad's left stick = its depth (pad.js)
function readDir(){let x=0,y=0;const ps=padDir();inputMag=1;if(ps){x=ps[0];y=ps[1];inputMag=pad.mag;}else{if(keys.KeyW||keys.ArrowUp)y-=1;if(keys.KeyS||keys.ArrowDown)y+=1;if(keys.KeyA||keys.ArrowLeft)x-=1;if(keys.KeyD||keys.ArrowRight)x+=1;}const l=Math.hypot(x,y);if(!l){dirHold.mask=0;dirHold.off=0;return null;}x/=l;y/=l;
  // locked on (combo.js): W = toward the target, S = away, A / D = circle it
  const LA=lockAxes();if(LA){dirHold.cam=null;dirHold.off=0;}if(LA)return [LA[0][0]*(-y)+LA[1][0]*x,LA[0][1]*(-y)+LA[1][1]*x];
  // camera-relative: W = away from the camera along the ground. Held across camera cuts (Daniel 2026-12-03): while the same
  // keys stay down, a jump in the camera's heading (a cut / whip) is cancelled by an offset, so you keep running the same world
  // way; gradual swings still steer. New keys / let go = the live camera frame again.
  const fx=camLook.x-cam.position.x,fz=camLook.z-cam.position.z;let ca=Math.atan2(fz,fx);
  const mask=ps?16+((Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8):(x<0?1:0)|(x>0?2:0)|(y<0?4:0)|(y>0?8:0);   // the stick: its 45 deg sector
  if(mask!==dirHold.mask){dirHold.mask=mask;dirHold.off=0;}
  else if(dirHold.cam!=null){const d=((ca-dirHold.cam+Math.PI)%TAU+TAU)%TAU-Math.PI;if(Math.abs(d)>DIR_CUT_RAD)dirHold.off-=d;}
  dirHold.cam=ca;ca+=dirHold.off;
  const F=[Math.cos(ca),Math.sin(ca)],Rt=[-F[1],F[0]];return [F[0]*(-y)+Rt[0]*x,F[1]*(-y)+Rt[1]*x];}
const DIR_CUT_RAD=25*Math.PI/180;   // a heading change bigger than this between two reads = a cut
const dirHold={mask:0,off:0,cam:null};
const MOUSE_SLOT={KeyJ:1,KeyK:1,KeyI:1};
window.addEventListener('keydown',ev=>{if(ev.code==='ShiftLeft'||ev.code==='ShiftRight'){if(!ev.repeat&&!Menu.isOpen()&&running&&!ended&&!paused)sprintKeyDown();return;}   // sprint (sprint.js)
  if(Menu.isOpen()||!running||ended||!GAMEK[ev.code])return;ev.preventDefault();if(ev.code==='Escape'||ev.code==='KeyP'){if(ev.code==='Escape'&&camMouseJustLost())return;/* camera.js: the Esc that freed the mouse already paused */setPaused(!paused);return;}if(paused)return;if(ev.isTrusted&&MOUSE_SLOT[ev.code])return;   // moved to the mouse (only the pad still sends these)
  if(ev.code==='Space'&&ev.ctrlKey){if(ev.isTrusted)PARRY_HELD.key=true;if(!ev.repeat)command('Parry');return;}   // held: parryphase.js hold parry
  gamePress(ev.code,ev.shiftKey,ev.repeat);});
// a game key or attack button goes down. Shift + special / special 2 = EX, Shift+Space = flash cancel / break free (energy.js)
function gamePress(code,shift,repeat){
  if(shift&&(code==='KeyK'||code==='KeyL'||code==='Space')){if(!repeat)command(code==='KeyK'?'ExK':code==='KeyL'?'ExL':'Flash');return;}
  keys[code]=true;if(repeat)return;holdPress(code);command(code);}   // holdPress: hold attacks (hold.js)
const mouseHeld={};   // button -> the attack slot it pressed (letting go of Ctrl first still releases the special)
// a left / wheel press that is an attack: not on a HUD button, and not the click that only captures the cursor (if the browser
// refused the last capture, clicks attack anyway)
function mouseAttacks(ev){if(ev.target&&ev.target.closest&&ev.target.closest('.ck,button,input,select,textarea,a'))return false;
  return ev.button!==0||!settings.mouseLook||!!document.pointerLockElement||camMouse.failedAt>camMouse.lostAt;}
function mouseRelease(b){const c=mouseHeld[b];if(!c)return;delete mouseHeld[b];keys[c]=false;holdRelease(c);}
window.addEventListener('mousedown',ev=>{if(ev.button>4||Menu.isOpen()||!running||ended||paused)return;
  if(ev.button===2){ev.preventDefault();PARRY_HELD.mouse=true;command('Parry');return;}   // right mouse = parry (Daniel 2026-12-03)
  if(ev.button===1||ev.button>2)ev.preventDefault();   // no browser autoscroll / back / forward
  if(!mouseAttacks(ev))return;mouseRelease(ev.button);
  const code=ev.button===3?'KeyX':ev.button===4?'KeyZ':ev.button===1?'KeyI':ev.ctrlKey?'KeyK':'KeyJ';mouseHeld[ev.button]=code;gamePress(code,ev.shiftKey,false);});
window.addEventListener('wheel',ev=>{if(ev.ctrlKey&&running&&!ended&&!paused&&!Menu.isOpen())ev.preventDefault();},{passive:false});   // Ctrl held for the special: no page zoom
// Ctrl held for the special + W: the game's own window lets the page keep it, a normal browser tab closes. Ask first, only then.
let ctrlDown=false;for(const t of ['keydown','keyup'])window.addEventListener(t,ev=>{if(ev.isTrusted)ctrlDown=ev.ctrlKey;},true);
window.addEventListener('beforeunload',ev=>{if(ctrlDown&&running&&!ended&&!paused){ev.preventDefault();ev.returnValue='';}});
window.addEventListener('mouseup',ev=>{if(ev.button>2&&running&&!ended)ev.preventDefault();if(ev.button===2)PARRY_HELD.mouse=false;else mouseRelease(ev.button);});   // held right mouse = hold parry (parryphase.js)
window.addEventListener('contextmenu',ev=>{if(running&&!ended&&!paused&&!Menu.isOpen())ev.preventDefault();});   // right mouse is the parry in a fight
window.addEventListener('keyup',ev=>{if(ev.isTrusted&&MOUSE_SLOT[ev.code])return;keys[ev.code]=false;if(ev.isTrusted&&/^(Space|ControlLeft|ControlRight)$/.test(ev.code))PARRY_HELD.key=false;holdRelease(ev.code);if(ev.code==='KeyV')sysLeapRelease();if(ev.code==='ShiftLeft'||ev.code==='ShiftRight')sprintKeyUp();});
window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false;for(const b in mouseHeld)mouseRelease(b);ctrlDown=false;PARRY_HELD.key=PARRY_HELD.mouse=PARRY_HELD.pad=false;sprintKeyUp();if(running&&!ended)setPaused(true);});
function command(code,retry){const f=sides[0].team[sides[0].on];if(!f||f.ko)return;if(code!=='KeyT'&&code!=='KeyC'&&code!=='Tab'&&clashPress(code))return;   // clash3d.js: J / parry on the flash, J / K mash a beam struggle
  if((code==='KeyQ'||code==='KeyE')&&chainKey(code))return;if(chainHold()&&code!=='KeyC'&&code!=='Tab')return;   // chain3d.js: pick a partner; keys wait while one strikes
  if(code==='KeyJ'&&level!=='watch'&&ppCounterPress(f)){flashKey('KeyJ');f.buf=null;stats.pChains++;return;}   // parryphase.js: J in the counter window after a perfect parry
  if(ppBlocking(f)&&/^(Key[JKLIRXZBH]|Space|Ex[KL]|Flash)$/.test(code)){deny(code==='ExK'?'KeyK':code==='ExL'?'KeyL':code==='Flash'?'Space':code);return;}   // a block can move but not act: let go of parry to act
  if(code==='ExK'||code==='ExL'){if(enEx(f,code==='ExK'?'special':'special2'))f.buf=null;else deny(code==='ExK'?'KeyK':'KeyL');return;}   // energy.js
  if(code==='Flash'){if(!enFlash(f))deny('Space');return;}
  const e=enemyOf(f);
  const busy=()=>!!(f.act||f.stun>0||f.gone>0||f.snap||f.leap>0);
  // a press during an action's uninterruptible time waits until it is up (+400 ms); if the action is still busy then, the usual 400 ms wait
  const fail=c=>{if(busy()&&(!retry||(f.buf&&f.buf.lock&&!actLocked(f)))){const L=retry?0:actLockLeft(f);f.buf={code:c,until:tick+ms2t(400+L),lock:L>0};return;}if(!retry||tick>=(f.buf&&f.buf.until||0))deny(c);};
  if(code==='KeyC'){camRecenter();return;}   // camera.js: the camera behind your fighter now
  if(code==='KeyV'){if(level==='watch')return;sysLeapPress(f);return;}   // space3d.js: hold V = aim a planet leap, let go = leap
  if(code==='Tab'&&typeof wild!=='undefined'&&wild)return;   // wild.js: nobody to watch
  if(code==='Tab'){const L=['watch','commander','handson'];setLevel(L[(L.indexOf(level)+1)%3]);return;}
  if(code==='KeyT'&&level!=='watch'){lockToggle();return;}   // lock-on (combo.js)
  if(level==='watch'){callout('Watch mode','Press Tab to take command','#9aa1bd',.6,true);return;}
  if(!retry)stats.inputs++;
  // Ctrl+Space: parry / deflect (parry.js). Works while staggered too (parry the counter back).
  if(code==='Parry'){if(f.gone>0){deny('Parry');return;}if(ppPress(f)){flashKey('Parry');f.buf=null;}else deny('Parry');return;}
  // R = jump / double jump, F = fast fall (ground fighters, gravity.js). Flyers hold R / F to climb / descend (main.js).
  if(code==='KeyR'){if(canFly(f))return;if(f.act&&(f.act.kind!=='normal'||actLocked(f)||!cancelOk(f,'jump'))){fail('KeyR');return;}if(f.stun>0||f.gone>0||f.snap||f.leap>0){fail('KeyR');return;}
    if(!canJump(f))return;if(f.act)endAct(f);if(jumpPress(f))f.buf=null;return;}
  if(code==='KeyF'){if(!canFly(f)&&f.z>.5&&f.stun<=0)f.ffall=true;return;}
  // Space = a fixed-length dash (Daniel 2026-11-29): settings.dashPx the way WASD points (camera-relative / lock-on axes),
  // no direction = the way the fighter faces. Always a real dash (no blink). Flyers holding R / F dash up / down (with WASD:
  // diagonally), the same length. Pressing an attack key during it plays its attack_dash_* action (airdash.js).
  if(code==='Space'){const D=settings.dashPx||300,fly=canFly(f),v=fly&&keys.KeyR?1:fly&&keys.KeyF?-1:0;let dir=readDir();const held=!!dir;
    if(!dir&&!v)dir=[Math.cos(f.face),Math.sin(f.face)];
    const l=Math.hypot(dir?1:0,v)||1,tx=f.x+(dir?dir[0]:0)*D/l,ty=f.y+(dir?dir[1]:0)*D/l,tz=f.z+v*D/l;
    if(f.stun>0||f.gone>0){fail('Space');return;}if(f.act&&((f.act.kind!=='normal'&&f.act.kind!=='react')||actLocked(f)||!cancelOk(f,'dash'))){fail('Space');return;}   // cancelOk: the action's cancel window (combat.js)
    if(f.act)endAct(f);f.snapCd=0;if(snapTo(f,tx,ty,false,'fixed',tz)){f.snap.dodge=held?'dash':true;f.iframe=ms2t(160);f.perfectReady=true;f.perfectUntil=tick+ms2t(160);stats.pSnaps++;f.buf=null;}else fail('Space');return;}
  // locked on (combo.js): an attack key out of reach snaps in to the target first, the key waits for the snap
  if(!retry&&(code==='KeyJ'||((code==='KeyX'||code==='KeyK'||code==='KeyL'||code==='KeyI')&&f.k.melee))&&lockHome(f,e,code==='KeyJ'||f.k.melee)){f.buf={code,until:tick+ms2t(500)};return;}
  if((code==='KeyJ'||code==='KeyX')&&!retry&&m2Press(f,code)){f.buf=null;return;}   // light + heavy together = grab (moves2.js)
  if(code==='KeyX'){const r=m2Heavy(f,e);if(!r)fail('KeyX');else if(r===true){stats.pChains++;f.buf=null;}return;}
  if(code==='KeyZ'){if(m2Projectile(f)){stats.pSkills++;f.buf=null;}else if((f.cds.proj||0)>tick&&!busy())deny(code);else fail(code);return;}
  if(code==='KeyB'){if(m2Mode(f)){stats.pSkills++;f.buf=null;}else if((f.modeCd||0)>tick&&!busy())deny(code);else fail(code);return;}
  if(code==='KeyH'){if(m2DropForm(f))f.buf=null;else deny(code);return;}
  if(code==='KeyJ'){if(actLocked(f)){fail('KeyJ');return;}if(f.act&&f.act.kind==='normal'){if(chainReady(f))endAct(f);else{f.bufChain=true;return;}}   // chainReady: the hit's cancel point (combat.js)
    if(!tryAttack(f,e,true))fail('KeyJ');else{stats.pChains++;f.buf=null;}return;}
  if(code==='KeyG'){if(formPress(f))f.buf=null;else if(!formReady(f))deny(code);else fail(code);return;}   // transform (forms3d.js)
  if(code==='KeyK'||code==='KeyL'||code==='KeyI'){const w=code==='KeyK'?'special':code==='KeyL'?'special2':'ult';if(!useSkill(f,w)){if((f.cds[w]>tick||f.vdeny===tick||w==='ult'&&!enUltReady(f))&&!busy())deny(code);else fail(code);}else{stats.pSkills++;f.buf=null;}return;}
  if(code.startsWith('Digit')){const n=+code[5];const map={1:'engage',2:'punish',3:'reset',4:'feint'};const it=map[n];
    if(level==='handson'){deny(code);return;}
    if(it==='punish'&&!isOpen(e)){deny(code);callout('Not open','Punish only works on a stunned or whiffing target','#ff6a80',.6,true);return;}
    enter(f,it);f.manualUntil=0;if(it==='punish'){f.gapUntil=0;f.snapCd=0;const a=Math.atan2(f.y-e.y,f.x-e.x);snapTo(f,e.x+Math.cos(a)*45,e.y+Math.sin(a)*45,Math.random()<f.k.blink);}
    stats.pIntents++;flashKey(code);return;}
  if(code==='KeyQ'||code==='KeyE'){if(training){deny(code);return;}const s=sides[0];const bench=[0,1,2].filter(i=>i!==s.on);const idx=bench[code==='KeyQ'?0:1];if(s.team[idx].ko||s.tagCd>tick){deny(code);return;}tagIn(0,idx,'tag');stats.pTags++;return;}}
