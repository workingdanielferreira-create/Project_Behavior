'use strict';
/* ================= settings =================
   Everything the Settings / Teams screens change, kept between sessions in
   localStorage (the app window has its own profile, see run_v3.bat). If
   storage is blocked the game still runs on the defaults. */
const SETTINGS_KEY='pb3.settings.v1';
const DEFAULT_SETTINGS={
  level:'handson',            // watch | commander | handson (Hands-on = the core game, Daniel 2026-12-03)
  pace:100,                   // game speed %, 25..100
  cam:'shoulder',             // shoulder | dynamic | wide | cinematic
  // steady camera (camera.js, Daniel 2026-12-04: "too rocky ... difficult to keep track of your character")
  camKeepOn:true,             // keep your fighter in frame: out of the safe zone -> glide back to the steady over-the-shoulder shot
  camSafePct:80,              // safe zone, % of the half screen your fighter must stay inside
  camSmoothMs:160,            // follow smoothing (critically damped), ms
  camTurnDps:150,             // the most the shot's heading turns per second (fighters circling / passing through)
  shakePct:35,                // smooth view shake strength %
  // sight lines (cinecam.js, every camera mode, planet): move round obstacles, then fade, X-ray what is still hidden
  sightMove:true,             // swing / rise / pull in to a clear line
  sightMaxDeg:50,             // largest swing off the shot (deg)
  sightRaise:4,               // largest rise (m)
  sightFade:true,             // what still blocks dithers out
  sightFadePct:20,            // % of a blocking object left drawn
  xrayOn:true,                // hidden fighters as team-coloured silhouettes
  xrayPct:55,                 // silhouette strength %
  // cinematic camera (cinecam.js)
  cineShotMin:3.5,            // s, shortest base shot
  cineShotMax:7,            // s, longest base shot
  cineCutPct:20,              // % of shot changes that are hard cuts (else a glide)
  cineWeight:45,              // spring stiffness 0..100 (heavy .. snappy)
  cineDamp:100,               // damping ratio % (below 100 = a little overshoot)
  cineLeadMs:250,             // look ahead along the fighters' movement
  cineFrame:100,              // composed framing (lead room) strength %
  cineDutch:9,                // max dutch tilt (deg)
  cineEvents:true,            // event shots (ultimate / launch / K.O.)
  cineCrash:12,               // crash zoom on heavy hits, % narrower
  cineBreakOn:true,           // destruction shots
  cineBreakMinM:3,            // least height of a broken piece (m)
  cineBreakS:1.2,             // break shot length (s)
  cineBreakSlowMs:450,        // slow-mo during it (ms of sim slowmo)
  cineBreakCdS:4,             // cooldown between two break shots (s)
  labels:false,               // rhythm intent above each fighter (dev overlay, off by default 2026-12-03)
  feel:false,                 // live numbers vs the 2D duel (dev overlay, off by default 2026-12-03)
  quality:'high',             // low | medium | high (render resolution)
  aiParry:true,               // AI fighters parry by chance (parry.js)
  // phase parry for normals / specials (parryphase.js, Daniel 2026-12-06)
  ppOn:true,ppIconOn:true,ppIconPct:100,ppFarM:20,ppRedMs:1000,ppMeleeM:10,ppHoldOwnPct:10,ppTimedTgtPct:20,ppBeamOwnPct:10,ppBlockPct:60,
  ppCounterStagMs:500,ppMeleeStagMs:350,aiHoldPct:15,aiTimedPct:8,
  // knockback tracking shot (camera.js, over the shoulder + dynamic)
  trackOn:true,               // on / off
  trackMinPx:500,             // a single hit must carry the fighter at least this far (px)
  trackDist:4.5,              // metres behind the flying fighter
  trackHeight:1.4,            // metres above it
  trackGolden:true,           // frame the flying fighter on the golden-ratio top-right crossing
  trackSide:'right',          // 3/4 view on the right / left of the flight line
  trackAngle:45,              // 3/4 view: degrees off straight behind the flight line (0 = behind = full face of a fighter flying backwards)
  trackLeadMs:250,            // start the glide back this long before the knockback is predicted to end
  trackZoom:25,               // % narrower view while tracking (zoom in)
  trackInMs:600,              // the one-move swoop in
  trackOutMs:750,             // the glide back
  trackMaxS:2.5,              // longest track (s)
  trackCdS:4,                 // cooldown between two tracking shots (s)
  // sky shot (camera.js, Daniel 2026-11-28): one fighter high + far -> over its shoulder looking down at the other
  skyOn:true,                 // on / off
  skyGapM:6,                  // starts when the height gap is at least this (m; one body = 1.8 m)
  skyDistM:10,                // ... and the two are at least this far apart (m)
  skyEndPct:75,               // ends once the gap or distance drops under this % of its start value ...
  skyEndMs:350,               // ... for this long (ms)
  skyBack:4,                  // metres behind the high fighter
  skyShoulder:1.3,            // metres to its side
  skySide:'right',            // over the right / left shoulder
  skyUp:1.1,                  // metres above its chest
  skyZoom:10,                 // % narrower view
  skyPull:6,                  // metres the camera pulls away mid-swing on the way in
  skyInMs:1400,               // the gradual pull away + orbit round to behind the high fighter
  skyOutMs:900,               // the glide back
  // knockback combos + lock-on (combo.js, Daniel 2026-11-26)
  comboOn:true,               // a fighter still stunned by a hit can be hit again: each hit redirects its flight
  comboChase:false,           // auto chase: a melee attacker snaps after the fighter it knocked back (off = snap yourself)
  comboChaseMs:120,           // auto chase: delay after the hit
  comboCap:6,                 // the hit that reaches this count still lands, then the target breaks free
  comboDecayPct:12,           // each hit already in the combo: this % less damage and stun
  comboBreakMs:400,           // break free: invulnerable until the stun ends + this
  comboReachPct:60,           // melee reach on a juggled target, % more
  comboLift:350,              // air juggle: upward speed each combo hit gives an airborne target (px/s, decays)
  lockTrack:false,            // locked on: the knockback tracking shot may still take the camera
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
    // once (Daniel 2026-12-04, steady camera): saved camera settings move to the calmer values; later choices stay
    if(!s.steadyCam&&Object.keys(s).length){out.cineShotMin=Math.max(out.cineShotMin,3.5);out.cineShotMax=Math.max(out.cineShotMax,7);out.cineCutPct=Math.min(out.cineCutPct,20);
      out.cineDamp=Math.max(out.cineDamp,100);out.cineCrash=Math.min(out.cineCrash,12);out.trackInMs=Math.max(out.trackInMs,600);out.trackOutMs=Math.max(out.trackOutMs,750);out.skyOutMs=Math.max(out.skyOutMs,900);}}catch(e){}
  out.handsOnCore=true;out.steadyCam=true;
  return out;}
const settings=loadSettings();
function saveSettings(){try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));}catch(e){}}
