'use strict';
/* ================= settings =================
   Everything the Settings / Teams screens change, kept between sessions in
   localStorage (the app window has its own profile, see run_v3.bat). If
   storage is blocked the game still runs on the defaults. */
const SETTINGS_KEY='pb3.settings.v1';
const DEFAULT_SETTINGS={
  level:'handson',            // watch | commander | handson (Hands-on = the core game, Daniel 2026-12-03)
  pace:100,                   // game speed %, 25..100
  // camera (camera.js, Daniel 2026-12-06: one single-player camera; the old modes are archived in archive/camera_modes_2026-12-06)
  camDist:4.8,                // m behind your fighter at the rest pitch (exploring)
  camShoulderM:.6,            // m to the right (over the shoulder)
  camFov:56,                  // field of view (deg)
  camBattlePct:35,            // % farther in a fight (pulled back = you see incoming attacks)
  camSmoothMs:160,            // follow smoothing (critically damped), ms
  camJumpDeadM:1.2,           // m of height a jump may reach before the camera follows it up
  camAuto:true,               // assist: drift behind your movement / keep the opponent ahead, once you leave the camera alone
  camAutoDelayS:1.2,          // s after your last camera input before the assist turns it
  camAutoDps:100,             // deg/s, the most the assist swings round behind your movement
  camTurnDps:120,             // deg/s, the most the assist turns to keep the opponent ahead in a fight
  camOffscreen:true,          // arrows on the screen edge toward an opponent out of view
  camMoments:true,            // action camera shots (FX Studio 3D "Camera shot") for your fighter's moves
  camSlowmo:true,             // ... with their slow-mo
  camBars:true,               // ... with their letterbox bars
  mouseLook:true,             // the mouse turns the camera (the cursor is captured while you fight)
  mouseSens:100,              // mouse camera speed %
  mouseInvertY:false,         // mouse up / down inverted
  shakePct:35,                // smooth view shake strength %
  // sight lines (sightlines.js, planet): move round obstacles, then fade, X-ray what is still hidden
  sightMove:true,             // swing / rise / pull in to a clear line
  sightMaxDeg:50,             // largest swing off the shot (deg)
  sightRaise:4,               // largest rise (m)
  sightFade:true,             // what still blocks dithers out
  sightFadePct:20,            // % of a blocking object left drawn
  xrayOn:true,                // hidden fighters as team-coloured silhouettes
  xrayPct:55,                 // silhouette strength %
  labels:false,               // rhythm intent above each fighter (dev overlay, off by default 2026-12-03)
  feel:false,                 // live numbers vs the 2D duel (dev overlay, off by default 2026-12-03)
  wildWakeMin:10,wildSizePct:100,wildHerdsPct:100,wildWalkerPct:100,   // Wild world (wild.js): minutes until the Worldwalker wakes, planet size, herds, its size
  quality:'high',             // low | medium | high (render resolution)
  aiParry:true,               // AI fighters parry by chance (parry.js)
  // parry & block (parryphase.js, Daniel 2026-12-11): tap = timed parry graded by time to the hit, hold = block, one ring cue
  ppOn:true,ppPerfectMs:150,ppGoodMs:350,ppWhiffMs:300,ppCounterWinMs:600,ppRingOn:true,ppRingAll:false,ppRingLeadMs:600,
  ppMeleeM:10,ppTimedTgtPct:20,ppBlockPct:60,ppCounterStagMs:500,ppMeleeStagMs:350,aiPerfectPct:6,aiGoodPct:8,aiBlockPct:15,
  ppSlowOn:true,ppSlowMs:320,ppSlowPct:30,ppSlowCdMs:700,ppDeflectStagMs:0,   // Daniel 2026-12-12: slow-mo on an enemy attack, J = deflect only
  // knockback combos + lock-on (combo.js, Daniel 2026-11-26)
  comboOn:true,               // a fighter still stunned by a hit can be hit again: each hit redirects its flight
  comboChase:false,           // auto chase: a melee attacker snaps after the fighter it knocked back (off = snap yourself)
  comboChaseMs:120,           // auto chase: delay after the hit
  comboCap:6,                 // the hit that reaches this count still lands, then the target breaks free
  comboDecayPct:12,           // each hit already in the combo: this % less damage and stun
  comboBreakMs:400,           // break free: invulnerable until the stun ends + this
  comboReachPct:60,           // melee reach on a juggled target, % more
  comboLift:350,              // air juggle: upward speed each combo hit gives an airborne target (px/s, decays)
  lockHomePx:900,             // locked on: attack keys snap in to the target from up to this far
  dashPx:300,                 // Space dash length (input.js), 2D sim px (88 = one body)
  holdMs:250,                 // hold attacks (hold.js): an attack key still down this long plays its hold action
  tellOn:true,                // hittime.js: a glint on the attacker before a hit that will reach your fighter
  tellMs:250,                 // how long before the hit (ms)
  windupOn:true,              // hittime.js: an AI attack on you that would land sooner than tellMs holds its coil pose until it can be read
  // sound (sfx.js) + gamepad (pad.js), Daniel 2026-12-03
  sfxOn:true,                 // sound on / off
  sfxMaster:80,               // master volume %
  sfxVol:80,                  // effects volume %
  padDead:20,                 // stick dead zone %
  padCamSens:100,             // right stick camera speed %
  padInvertY:false,           // right stick up / down inverted
  padRumble:true,             // rumble on hits
  // stagger bar (stagger.js, Daniel 2026-12-03): per character overrides in FX Studio 3D
  stagOn:true,                // every fighter has a stagger bar; full = dazed
  stagDelayMs:2000,           // no stagger added this long -> it drains
  stagDrainPct:15,            // % of the bar per second
  stagDazeMs:3000,            // how long a break dazes
  stagTakenPct:30,            // % more damage taken while dazed
  stagPerfectPct:25,          // % of the bar a perfect parry / perfect snap adds to the attacker
  stagFinisherPct:150,        // an ultimate on a dazed target: its damage %
  // energy meter (energy.js, Daniel 2026-12-03): units, 100 = one bar
  enOn:true,                  // energy meter on (off = ultimates on their cooldowns, no EX / flash cancel / break free)
  enBars:3,                   // bars in the meter (the ultimate needs them all)
  enHitL:3,enHitM:5,enHitH:8,enHitB:12,   // units per landed hit by weight (x1.5 combo / counter)
  enTakenPct:60,              // units per 1 % of max HP lost x this / 100
  enSkill:35,                 // perfect parry / perfect snap / clash win
  enRegen:1.5,                // units per second, always
  enExCost:100,               // EX special
  enExDmgPct:140,             // a boosted EX special's damage %
  enFlashCost:100,            // flash cancel
  enFlashSlowMs:220,          // flash cancel time-slow
  enBreakCost:100,            // break free
  enBreakIframeMs:450,        // invulnerable after breaking free
  enAiBreakHits:3,            // the AI breaks free from a combo of this many hits
  // clashes + beam struggles (clash3d.js, Daniel 2026-12-03)
  clashOn:true,               // clashes at all
  clashMelee:true,            // melee hits landing together lock
  clashFx:true,               // slash FX touching lock
  clashShots:true,            // shots meeting in flight burst
  clashBeams:true,            // held beams meeting = beam struggle
  clashWindowMs:110,          // melee: how close the two hit moments must be
  clashCdMs:3500,             // no new clash this long after one
  clashFlashMinMs:350,        // the flash comes this long after the lock ...
  clashFlashMaxMs:800,        // ... up to this (random each time)
  clashAiReactMs:240,         // AI reaction to the flash
  clashAiJitterMs:90,         // +- this
  clashStaggerMs:700,         // the loser's stagger
  clashMashPct:4,             // beam struggle: push per press (% of the gap)
  clashAiMashHz:6,            // beam struggle: AI presses per second (more with HP / momentum)
  clashBeamMaxMs:6000,        // beam struggle time limit (the side ahead wins)
  clashBeamWinPct:12,         // overwhelm damage: % of the loser's max HP
  // team chain attack (chain3d.js, Daniel 2026-12-04)
  chainOn:true,               // a break you cause opens the chain prompt (Battle; needs a standing bench partner)
  chainMax:2,                 // partner cut-ins per chain (each partner once), then the finisher prompt
  chainWindowMs:2000,         // time to pick a partner / press I (slow-mo)
  chainDmgPct:100,            // chain strikes' damage % (on top of the dazed bonus)
  chainStrikeMaxMs:2500,      // a partner leaves after this at the latest
  chainAiReactMs:450,         // AI pick delay
  // rig layers (rigpost.js, Daniel 2026-12-15): pose fix-ups after the clip; all off = the clips exactly as before
  rigInert:true,              // move switches: the new clip leads at once, the jump is smoothed away (no cross-fade)
  rigInertMs:160,             // how long that smoothing takes for state changes (run / idle / hits); moves use 80 ms
  rigFeet:true,               // feet on the ground: legs re-solved onto the terrain under each foot, feet tilt to the slope
  rigLook:true,               // head + neck turn toward the opponent
  rigLookPct:100,             // look-at strength %
  rigTwist:true,              // forearm twist bones turn with the hand's roll (no wrist pinch)
  rigStride:true,             // run / walk / sprint clips play at the rate that matches the real ground speed (no foot skating)
  rigFace:true,               // studio faces: one mouth / brow shape at a time, no idle blink under wide eyes / an angry brow (VRM overrides)
  rigSpringCenter:90,         // hair / cloth swing: % of the body's own travel + turning the hair rides along with (0 = world space, as before)
  groundCheck:false,          // groundsense.js: show each fighter's ground state (ring + line) and log standing on nothing (Daniel 2026-12-05)
  teams:[['blades','sueko','puck'],['ronin','tough','gunner']],
  teamPresets:[]              // character select: saved teams [{name, teams}] (menus.js)
};
function loadSettings(){
  const out=JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  try{const s=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');
    for(const k in out)if(s[k]!==undefined&&typeof s[k]===typeof out[k])out[k]=s[k];
    // once (Daniel 2026-12-03, Hands-on is the core): saved settings move to Hands-on with the dev overlays off; later choices stay
    if(!s.handsOnCore&&Object.keys(s).length){if(out.level==='commander')out.level='handson';out.labels=false;out.feel=false;}
    // once (Daniel 2026-12-06, single-player camera): the fight turn limit moves to the calmer 120 deg/s; later choices stay
    if(!s.soloCam&&Object.keys(s).length)out.camTurnDps=Math.min(out.camTurnDps,120);
  }catch(e){}
  out.handsOnCore=true;out.soloCam=true;
  return out;}
const settings=loadSettings();
function saveSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));}catch(e){}}
