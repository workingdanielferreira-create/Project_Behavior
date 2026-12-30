'use strict';
/* Energy meter (Daniel 2026-12-03, battle overhaul idea #4; Battle + Training, you and the AI). Every fighter has its own meter
   of settings.enBars (3) bars, 100 units each (f.en), shown under the stagger bar.
   EARN: landed hits by weight (enHitL/M/H/B units, x1.5 in a juggle combo or a counter, a held beam's repeat hits x0.2),
   damage taken (enTakenPct units per 1 % of max HP lost), skill moments (perfect parry, perfect snap, clash win: enSkill, via
   stagger.js stgPerfect, which all three call), a slow trickle (enRegen units/s).
   SPEND (cost in units, settings):
   - EX special: Shift+K / Shift+L (pad: R3 held + Y / RB), enExCost. Plays the character's own attack_special_ex /
     attack_special_2_ex if it has one (Rig Forge 3D / FX Studio 3D), else the plain special BOOSTED: enExDmgPct % damage, armour
     (medium hits do not interrupt it), a burst in its colour. The key's cooldown is ignored (the meter pays) and restarts.
   - Ultimate: needs a FULL meter and empties it; its own cooldown is ignored (AI: its conditions still apply).
   - Flash cancel: Shift+Space (pad: R3 + B), enFlashCost. Cuts your current move / dash at once (uninterruptible time too, not an
     ultimate), a short time-slow (enFlashSlowMs) and a flash; chain into anything.
   - Break free: Shift+Space while in hit-stun (not dazed), enBreakCost. Bursts out of the combo: stun ends, invulnerable
     enBreakIframeMs, the attacker nearby is pushed away and staggered.
   AI: same earning; EX on a special when it can keep a bar or the target is open; flash cancels a landed normal into a punish
   when it has two bars; breaks free from a combo of enAiBreakHits+ hits; ultimate when full. */
function enOn(){return !!settings.enOn;}
function enMax(){return Math.max(1,settings.enBars|0)*100;}
function enGain(f,u){if(!enOn()||!f||f.ko||!(u>0))return;const before=f.en||0;f.en=Math.min(enMax(),before+u);
  if(Math.floor(f.en/100)>Math.floor(before/100)&&f.on)enBarFx(f,f.en>=enMax());}
function enSpend(f,u){if(!enOn())return true;if((f.en||0)<u-1e-6)return false;f.en=(f.en||0)-u;return true;}
function enUltReady(f){return !enOn()||(f.en||0)>=enMax()-1e-6;}
function enAi(f){return !(f.side===0&&level!=='watch'&&!f.dummy);}
function enStat(k,side){const s=stats[k]||(stats[k]=[0,0]);s[side]++;}
// a bar just filled: a ring in the fighter's colour (full meter = white)
function enBarFx(f,full){fx_ring(f.x,f.y,full?0xffffff:f.k.fx,full?2.4:1.6,.3,.9+f.z*K);if(full&&f.side===0&&!enAi(f))callout('MAX ENERGY','Ultimate ready',cssc(f.k.fx),.5,true);}
// combat.js damage(): a landed hit (a dealt dm of weight wv to t)
function enHit(a,t,wv,dm,jug,rep){if(!enOn())return;const g=[0,settings.enHitL,settings.enHitM,settings.enHitH,settings.enHitB][wv]||settings.enHitL;
  const ctr=parryCounterMult(a,t)>1;enGain(a,g*(jug||ctr?1.5:1)*(rep?.2:1));
  if(t&&t.max>0)enGain(t,dm/t.max*100*settings.enTakenPct);}
// stagger.js stgPerfect(a, by): perfect parry, perfect snap, a clash win: by earns the skill bonus
function enSkill(by){if(by)enGain(by,settings.enSkill);}
// combat.js startAct(): ultimates empty the meter; an EX request (yours or the AI's) swaps / boosts the special
function enStart(f,def,kind){if(!enOn())return def;
  if(kind==='ult'){f.en=0;return def;}
  if(kind!=='special'&&kind!=='special2'){f.exReq=false;return def;}
  let ex=!!f.exReq;f.exReq=false;
  if(!ex&&enAi(f)&&f.k.special&&(f.en||0)>=settings.enExCost){const e=enemyOf(f);const keep=(f.en||0)>=settings.enExCost*2;
    if((keep||isOpen(e))&&Math.random()<.5&&enSpend(f,settings.enExCost))ex=true;}
  if(!ex)return def;
  const own=f.k.ex&&f.k.ex[kind];f.exNow=own?'own':'boost';enStat('ex',f.side);return own||def;}
function enMark(f,a){if(!f.exNow)return;a.ex=f.exNow;f.exNow=null;if(a.ex==='boost'){a.exMul=settings.enExDmgPct/100;f.armor=Math.max(f.armor||0,2);}
  fx_ring(f.x,f.y,0xffffff,2.2,.25,.9+f.z*K);fx_ring(f.x,f.y,f.k.fx,3,.35,.9+f.z*K);fx_sparks(f.x,f.y,f.k.fx,16,7,1.1+f.z*K);flash(.08);SND.snap(f);
  if(f.on)callout('EX','',cssc(f.k.fx),.35,true);}
// combat.js damage(): the boost on an EX special's hits
function enDmgMul(a){return a&&a.act&&a.act.exMul||1;}
// Shift+K / Shift+L (input.js command ExK / ExL)
function enEx(f,which){if(!enOn()||!f||f.ko||f.stun>0||f.gone>0)return false;const sk=(f.modeOn&&f.k.mode&&f.k.mode[which])||f.k[which];if(!sk||sk.none||!formAllows(f,sk))return false;
  if(f.act&&(f.act.kind!=='normal'||actLocked(f)||!cancelOk(f,'skill')))return false;
  if((f.en||0)<settings.enExCost)return false;enSpend(f,settings.enExCost);
  f.exReq=true;if(f.act)endAct(f);startAct(f,sk,which,which);f.cds[which]=tick+ms2t(sk.mcd||sk.cd||2500);
  const st=f.trig[which]||(f.trig[which]={});st.last=tick;st.fired=tick;stats.used[f.side][which]++;if(f.side===0)stats.pSkills++;return true;}
// Shift+Space: break free while in hit-stun, else flash cancel
function enFlash(f){if(!enOn()||!f||f.ko||f.gone>0)return false;
  if(f.stun>0)return enBreak(f);
  if(clashLocked(f))return false;
  const a=f.act;if(!(a&&a.kind!=='ult'&&a.kind!=='transform')&&!f.snap)return false;
  if(!enSpend(f,settings.enFlashCost))return false;
  if(a)endAct(f);f.snap=null;f.gapUntil=0;f.bufChain=false;
  slowmo=Math.max(slowmo,ms2t(settings.enFlashSlowMs));fx_ghost(f,f.x,f.y);fx_ring(f.x,f.y,0xffffff,2.6,.22,.9+f.z*K);fx_ring(f.x,f.y,f.k.fx,1.8,.3,.9+f.z*K);flash(.14);SND.blink(f,1);
  enStat('flash',f.side);if(f.on)callout('FLASH CANCEL','',cssc(f.k.fx),.35,true);director.cnt++;return true;}
function enBreak(f){if(f.stunKind==='daze'||!(f.stun>0))return false;if(!enSpend(f,settings.enBreakCost))return false;
  f.stun=0;f.stunKind=null;f.cmbN=0;f.vx*=.15;f.vy*=.15;if(f.vz<0)f.vz=0;f.iframe=ms2t(settings.enBreakIframeMs);f.perfectReady=false;f.gapUntil=0;
  for(const e of foesOf(f.side)){if(!e||e.ko||!e.on||e.gone>0)continue;const dx=e.x-f.x,dy=e.y-f.y,d=Math.hypot(dx,dy)||1;if(d>320||Math.abs(e.z-f.z)>300)continue;
    e.vx+=dx/d*900;e.vy+=dy/d*900;stun(e,220,'stag');}
  fx_dome(f.x,f.y,f.k.fx,4);fx_ring(f.x,f.y,0xffffff,3.4,.3,.9+f.z*K);flash(.2);shake=Math.max(shake,.5);hitstopMs=Math.max(hitstopMs,60);SND.parry(f);
  enStat('brk',f.side);callout('BREAK FREE',f.k.name,cssc(f.k.fx),.55,true);director.cnt+=2;return true;}
// main.js / training.js each tick, every fielded fighter: the trickle + the AI's flash cancels / break frees
function enTick(f){if(!enOn()||!f||!f.on||f.ko)return;if(settings.enRegen>0)enGain(f,settings.enRegen*DT);
  if(!enAi(f)||f.dummy&&f.dummy.beh!=='fight')return;const e=enemyOf(f);if(!e)return;
  if(f.stun>0&&f.stunKind!=='daze'&&(f.cmbN||0)>=settings.enAiBreakHits&&(f.en||0)>=settings.enBreakCost&&Math.random()<.12){enBreak(f);return;}
  if(f.act&&f.act.kind==='normal'&&f.landedThisAct&&e.stun>0&&(f.en||0)>=settings.enFlashCost+settings.enExCost&&Math.random()<.04&&enFlash(f)){if(f.k.rhythm!==false)enter(f,'punish');}}
