'use strict';
/* Stagger bar + daze + finisher (Daniel 2026-12-03, Hands-on core). Every fighter (you, the AI, training dummies) has a
   stagger bar (0..max, shown under the HP bars):
   - FILLS: every landed hit by weight (STG_GAIN: light .. blowback, % of a 100 bar), x1.5 in a juggle combo or during the
     parry counter window, x1.5 for specials (K / L), x2 for the ultimate (I); a blocked / normal-parried hit adds half, a held
     beam's repeat hits a fifth. A PERFECT parry or perfect snap against a fighter adds perfectPct (25 %) of its bar.
   - DRAINS: no stagger added for delayMs (2 s) -> drains drainPct (15 %) of the bar per second.
   - BREAK (bar full): the fighter is DAZED for dazeMs (3 s): cannot act (a stun of kind 'daze', body clip 'stagger', falls back
     to hit_heavy), cannot parry, takes +dazeTakenPct (30 %) damage, the combo cap does not apply; then the bar starts at 0.
   - FINISHER: an ultimate started on a dazed target plays as a finisher: callout, slow-mo, flash, the daze is stretched to
     cover it (up to FIN_HOLD_MS), its hits deal finisherPct (150 %).
   Globals = Settings group "Stagger" (settings.stag*); per character = FX Studio 3D Character section (fxkit stagger
   {max_pct, delay_ms, drain_pct, daze_ms}; 0 / missing = the global). */
const STG_GAIN=[0,5,9,14,20],FIN_HOLD_MS=2500;
function stgCfg(f){const s=(f&&f.k&&f.k.stagger)||{},own=(k,g)=>+s[k]>0?+s[k]:g;
  return {max:100*own('max_pct',100)/100,delayMs:own('delay_ms',settings.stagDelayMs),drainPct:own('drain_pct',settings.stagDrainPct),dazeMs:own('daze_ms',settings.stagDazeMs)};}
function dazed(f){return !!(f&&!f.ko&&(f.dazeUntil||0)>tick);}
function stgTakenMul(t){return dazed(t)?1+settings.stagTakenPct/100:1;}
function stgFinMul(a){return a&&a.act&&a.act.finisher?settings.stagFinisherPct/100:1;}
// add amt (bar units) to t's stagger; src = who caused it
function stgAdd(t,amt,src){if(!settings.stagOn||!t||t.ko||!t.on||!(amt>0)||dazed(t))return;const C=stgCfg(t);
  t.stg=(t.stg||0)+amt;t.stgT=tick;if(t.stg>=C.max)stgBreak(t,src,C);}
// combat.js damage(), after a hit landed: k = damage kept (1 = clean), rep = a held beam's repeat, jug = a juggle combo hit
function stgHit(a,t,wv,k,rep,jug){let g=STG_GAIN[wv]||STG_GAIN[1];
  if(k<1)g*=.5;if(rep)g*=.2;if(jug||parryCounterMult(a,t)>1)g*=1.5;
  const kd=a&&a.act&&a.act.kind;if(kd==='special'||kd==='special2')g*=1.5;else if(kd==='ult')g*=2;
  stgAdd(t,g,a);}
// perfect parry (parry.js) / perfect snap (combat.js perfect): a big chunk of the attacker's bar
function stgPerfect(a,by){enSkill(by);   // energy.js: perfect parry / perfect snap / clash win earn energy
  if(a)stgAdd(a,stgCfg(a).max*settings.stagPerfectPct/100,by);}
function stgBreak(t,src,C){SND.brk(t);t.stg=0;t.dazeUntil=tick+ms2t(C.dazeMs);stun(t,C.dazeMs,t.z>25?'air':'daze');stats.breaks&&stats.breaks[t.side]++;
  FXF=t;fx_ring(t.x,t.y,0xffc857,3.4,.35,1.2);fx_ring(t.x,t.y,0xffffff,2.4,.25,1.2);fx_sparks(t.x,t.y,0xffe7a0,30,9);flash(.18);
  hitstopMs=Math.max(hitstopMs,130);shake=Math.max(shake,.6);camPunch=Math.max(camPunch,.06);camEvent('heavy',t,src);
  if(t.side===0||(src&&src.side===0))callout(t.side===0?'STAGGERED':'BREAK',t.side===0?'You are dazed':t.k.name+' is dazed · finish it (I)',t.side===0?'#ff6a80':'#ffc857',.8,true);
  chainBreak(t,src);}   // chain3d.js: a break opens the team chain attack
// per sim tick, every fielded fighter (fighter.js): drain, keep a daze standing
function stgTick(f){if(!settings.stagOn){f.stg=0;f.dazeUntil=0;return;}const C=stgCfg(f);
  if(dazed(f)){const left=f.dazeUntil-tick;if(f.stun<left)f.stun=left;if(f.stunKind!=='air'&&f.z<=25)f.stunKind='daze';return;}
  if(f.stg>0&&tick-(f.stgT||0)>ms2t(C.delayMs))f.stg=Math.max(0,f.stg-C.max*C.drainPct/100*DT);}
// combat.js startAct: an ultimate on a dazed target = a finisher
function stgFinisher(f,a){if(a.kind!=='ult'||!settings.stagOn)return;const e=enemyOf(f);if(!dazed(e))return;a.finisher=true;SND.finisher(f);
  e.dazeUntil=Math.max(e.dazeUntil,tick+ms2t(Math.min(a.def.dur||0,FIN_HOLD_MS)+300));e.stun=Math.max(e.stun,e.dazeUntil-tick);
  slowmo=Math.max(slowmo,ms2t(320));flash(.3);shake=Math.max(shake,.5);
  callout('FINISHER',a.def.name||f.k.name,cssc(f.k.fx),1.1);}
// render frame (main.js): little gold stars circling a dazed fighter's head
const stgStars=new Map();
function stgDraw(){const all=[];sides.forEach(s=>s.team.forEach(f=>all.push(f)));
  for(const f of all){let g=stgStars.get(f);const on=running&&!ended&&f.on&&!f.ko&&f.gone<=0&&dazed(f);
    if(!on){if(g)g.visible=false;continue;}
    if(!g){g=new THREE.Group();const m=add(0xffc857,.95),w=add(0xffffff,.9);for(let i=0;i<5;i++){const s=new THREE.Mesh(new THREE.OctahedronGeometry(.07,0),i%2?w:m);g.add(s);}scene.add(g);stgStars.set(f,g);}
    g.visible=true;const p=VA(f.x,f.y,f.z,2.15+(f.h||0));g.position.copy(p);const t=performance.now()/1000;
    g.children.forEach((s,i)=>{const a=t*4+i/5*TAU;s.position.set(Math.cos(a)*.36,Math.sin(t*6+i)*.05,Math.sin(a)*.36);s.rotation.y=t*6;});}}
function stgClear(){stgStars.forEach(g=>scene.remove(g));stgStars.clear();}
