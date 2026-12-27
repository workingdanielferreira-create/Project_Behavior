'use strict';
/* Team chain attack (Daniel 2026-12-04, battle overhaul idea #2; Battle only, you and the AI). A break you cause (stagger.js
   stgBreak: the enemy's bar fills, it is dazed) opens a CHAIN: time slows and the two bench partners show as cards (Q / E,
   pad D-pad left / right). Pick one inside chainWindowMs and it cuts in beside the dazed target and plays its chain strike:
   the character's own chain_attack action (Rig Forge 3D / FX Studio 3D), else its switch_in, else the stand-in cut-in
   slash. Then it LEAVES again (back to the bench) and your fighter blinks back in. Up to chainMax (2) cut-ins, each partner
   once; then the FINISHER prompt: wheel click for the ultimate (it needs a full energy meter, as always; stagger.js makes it a
   finisher on the dazed target). No pick in time / no meter = the chain ends and the daze runs on.
   - The target's daze is held while the chain runs (it resumes with the time it had left at the break).
   - Chain strikes deal chainDmgPct % (on top of the dazed bonus).
   - AI (the enemy team, and your team in Watch): picks after chainAiReactMs, the healthiest partner first, and finishes
     when its meter is full.
   - Hooks: stagger.js stgBreak -> chainBreak; main.js simTick -> chainTick (after the fighters), AI tagging skipped while a
     chain runs; input.js Q / E -> chainKey, other keys ignored while a partner strikes; combat.js damage -> chainDmgMul;
     realkits.js k.chainAtk; main.js clearAll -> chainClear. Settings group "Chain attack". */
let CHAIN=null;
function chainOn(){return !!settings.chainOn&&!training&&!wild;}
function chainBusy(){return !!CHAIN;}
function chainAi(side){return !(side===0&&level!=='watch');}
// the Q / E partners of a side, relative to the fighter that started the chain (same order as the tag keys)
function chainBench(C){return [0,1,2].filter(i=>i!==C.home);}
function chainFree(C,i){const g=sides[C.side].team[i];return !!(g&&!g.ko&&!g.phantom&&!g.dummy&&!C.used.includes(i));}
function chainUltReady(h){const u=h&&h.k.ult;return !!(u&&!u.none&&(enOn()?enUltReady(h):h.cds.ult<=tick));}
function chainWin(){return Math.max(1,ms2t(settings.chainWindowMs*.35));}   // the prompt runs in slow-mo (x0.35): real time ~ chainWindowMs
function chainReact(){return Math.max(1,ms2t(settings.chainAiReactMs*rnd(.75,1.3)*.35));}
// stagger.js stgBreak: t was just dazed by src
function chainBreak(t,src){if(!chainOn()||CHAIN||ended||!src||src.ko||!src.on||src.dummy||t.side===src.side||enemyOf(src)!==t)return;
  if(src.act&&src.act.def&&src.act.def.track3d)return;   // ult3d.js: a tracked ultimate plays out, no team chain on top of it
  if(!(settings.chainMax>0))return;const s=sides[src.side];
  const C={side:src.side,t,home:s.on,step:0,used:[],phase:'',left:0,aiAt:0,p:null,act:null,until:0,dz:Math.max(0,t.dazeUntil-tick),ang:Math.random()*TAU,done:0};
  if(!chainBench(C).some(i=>chainFree(C,i)))return;   // nobody on the bench to call
  CHAIN=C;chainPrompt(C);}
function chainPrompt(C){C.phase='prompt';C.left=chainWin();C.aiAt=tick+chainReact();slowmo=Math.max(slowmo,2);
  const h=sides[C.side].team[C.home];
  if(C.step===0){flash(.16);SND.snap(h);if(C.side===0||!chainAi(C.side))callout('CHAIN ATTACK',chainAi(C.side)?'':'Q / E: call a partner in','#ffc857',.8,true);}
  chainDraw();}
function chainFinPrompt(C){const h=sides[C.side].team[C.home];
  if(!h||h.ko||!chainUltReady(h)){chainEnd();return;}
  C.phase='fin';C.left=chainWin();C.aiAt=tick+chainReact();slowmo=Math.max(slowmo,2);
  if(!chainAi(C.side))callout('FINISHER READY','Wheel click · '+h.k.ult.name,'#ffc857',.7,true);chainDraw();}
// Q / E (input.js) on your prompt: true = taken
function chainKey(code){const C=CHAIN;if(!C)return false;
  if(C.side!==0||chainAi(0)||C.phase!=='prompt'){deny(code);return true;}   // no tagging while a chain runs (theirs or yours)
  const i=chainBench(C)[code==='KeyQ'?0:1];if(i==null||!chainFree(C,i)){deny(code);return true;}
  flashKey(code);chainCall(C,i);return true;}
// any other key while a partner strikes (your side) is ignored
function chainHold(){return !!(CHAIN&&CHAIN.side===0&&CHAIN.phase==='strike'&&!chainAi(0));}
// put fighter idx of the chain's side on the field beside the target (from angle ang), the one there now goes off
function chainField(C,idx,ang){const s=sides[C.side],t=C.t;const out=s.team[s.on];
  if(out!==s.team[idx]){if(out.act)endAct(out);out.snap=null;out.leap=0;fx_ghost(out,out.x,out.y);setOn(out,false);out.bench=tick;
    s.on=idx;}
  const f=s.team[idx];setOn(f,true);f.pose.rotation.set(0,0,0);f.stun=0;f.dazeUntil=0;f.vx=f.vy=0;f.vz=0;f.act=null;f.snap=null;f.gone=0;f.leap=0;f.buf=null;f.bufChain=false;
  f.x=clamp(t.x+Math.cos(ang)*360,60,W-60);f.y=clamp(t.y+Math.sin(ang)*360,60,H-60);f.z=clamp(t.z+120,0,ZMAX);f.face=Math.atan2(t.y-f.y,t.x-f.x);
  enter(f,'engage');f.snapCd=0;const tx=t.x-Math.cos(f.face)*70,ty=t.y-Math.sin(f.face)*70;snapTo(f,tx,ty,true,true,t.z);
  if(C.side===0)hudFor=-1;return f;}
// a new angle each cut-in: never the same side twice (chaos, not a beat)
function chainAngle(C){C.ang+=rnd(.6,1.4)*Math.PI*(Math.random()<.5?1:-1);return C.ang;}
function chainCall(C,i){C.used.push(i);C.step++;C.phase='strike';slowmo=0;chainDraw();
  const t=C.t,f=chainField(C,i,chainAngle(C));C.p=f;C.act=null;C.until=tick+ms2t(settings.chainStrikeMaxMs);
  const st=stats.chain||(stats.chain=[0,0]);st[C.side]++;director.cnt+=2;
  fx_ring(f.x,f.y,f.k.fx,3,.3,.9+f.z*K);fx_sparks(f.x,f.y,f.k.fx,14,7,1+f.z*K);flash(.12);shake=Math.max(shake,.4);SND.blink(f,1);camEvent('heavy',f,t);
  callout('CHAIN '+C.step,f.k.name+' cuts in',cssc(f.k.fx),.7,true);
  later(80,()=>{if(CHAIN!==C||C.p!==f||f.ko||!f.on)return;const def=f.k.chainAtk||f.k.switchIn;
    if(def){const a=startAct(f,def,'chain','chain_attack');a.chain=true;C.act=a;return;}
    // stand-in kits: the cut-in slash
    fx_slash(f,4.8,f.k.fx,true);fx_ring(f.x,f.y,f.k.fx,3.5,.35);if(!t.ko&&Math.hypot(t.x-f.x,t.y-f.y)<190)damage(f,t,90*settings.chainDmgPct/100,'H');C.until=Math.min(C.until,tick+ms2t(450));});}
// the partner leaves, your fighter blinks back in
function chainReturn(C){const s=sides[C.side],h=s.team[C.home];if(!h||h.ko)return null;
  if(s.on===C.home)return h;const p=s.team[s.on];if(p&&!p.ko)fx_ring(p.x,p.y,p.k.fx,2,.25,.9+p.z*K);
  return chainField(C,C.home,chainAngle(C));}
// combat.js damage(): a chain strike's hits
function chainDmgMul(a){return a&&a.act&&a.act.chain?settings.chainDmgPct/100:1;}
function chainEnd(){const C=CHAIN;if(!C)return;CHAIN=null;const s=sides[C.side];
  if(!ended&&s.on!==C.home&&!s.team[s.on].ko)chainReturn(C);chainDraw();}
function chainClear(){CHAIN=null;chainDraw();}
// main.js simTick, after the fighters
function chainTick(){const C=CHAIN;if(!C)return;if(!chainOn()||ended){chainEnd();return;}
  const s=sides[C.side],t=C.t,h=s.team[C.home];
  if(t.ko||!t.on||h.ko){chainEnd();return;}
  // the target stays dazed while the chain runs
  if(t.dazeUntil<tick+C.dz){t.dazeUntil=tick+C.dz;if(t.stun<C.dz)t.stun=C.dz;}
  if(C.phase==='prompt'||C.phase==='fin'){slowmo=Math.max(slowmo,2);C.left--;
    if(C.phase==='fin'&&h.act&&h.act.kind==='ult'){const st=stats.chainFin||(stats.chainFin=[0,0]);st[C.side]++;CHAIN=null;chainDraw();return;}   // the finisher is on (stagger.js holds the daze)
    if(chainAi(C.side)&&tick>=C.aiAt){
      if(C.phase==='prompt'){const opts=chainBench(C).filter(i=>chainFree(C,i)).sort((x,y)=>s.team[y].hp/s.team[y].max-s.team[x].hp/s.team[x].max);
        if(opts.length){chainCall(C,opts[0]);return;}chainFinPrompt(C);return;}
      if(C.phase==='fin'&&!(h.stun>0)){if(h.act&&h.act.kind==='normal'&&!actLocked(h))endAct(h);useSkill(h,'ult');}}   // a chain hit in the way is cut
    if(C.left<=0){chainEnd();return;}
    if(tick%3===0)chainDraw();return;}
  if(C.phase==='strike'){const p=C.p;if(!p||p.ko){CHAIN=null;chainDraw();return;}   // a K.O.'d partner: the usual rescue tag takes over
    const over=tick>C.until||(C.act&&p.act!==C.act);if(!over)return;
    if(!C.done){C.done=tick+ms2t(120);return;}if(tick<C.done)return;C.done=0;   // a beat after the strike
    chainReturn(C);
    const more=C.step<Math.min(2,settings.chainMax|0)&&chainBench(C).some(i=>chainFree(C,i));
    if(more)chainPrompt(C);else chainFinPrompt(C);}}
// the prompt cards (your chains only; the enemy's cut-ins just call out)
function chainDraw(){let el=document.getElementById('chainbox');const C=CHAIN;
  const show=!!(C&&!chainAi(C.side)&&(C.phase==='prompt'||C.phase==='fin')&&running&&!ended);
  if(!show){if(el)el.style.display='none';return;}
  if(!el){el=document.createElement('div');el.id='chainbox';document.body.appendChild(el);}
  el.style.display='';const s=sides[C.side],frac=clamp(C.left/chainWin(),0,1);
  let html='<div class="chh">'+(C.phase==='fin'?'FINISHER':'CHAIN ATTACK · '+(C.step+1))+'</div><div class="chc">';
  if(C.phase==='prompt')chainBench(C).forEach((i,j)=>{const g=s.team[i];if(!g)return;const ok=chainFree(C,i);
    html+='<div class="chp'+(ok?'':' off')+'" style="border-color:'+cssc(g.k.fx)+'"><b>'+(j?'E':'Q')+'</b><span>'+g.k.name+'</span><small>'+(g.k.chainAtk?g.k.chainAtk.name||'Chain attack':g.k.switchIn?'Switch-in strike':'Cut-in slash')+'</small><i><u style="width:'+(g.hp/g.max*100)+'%;background:'+cssc(g.k.fx)+'"></u></i></div>';});
  else{const h=s.team[C.home];html+='<div class="chp" style="border-color:'+cssc(h.k.fx)+'"><b>Wheel click</b><span>'+h.k.ult.name+'</span><small>'+h.k.name+' · ultimate finisher</small></div>';}
  html+='</div><div class="cht"><u style="width:'+(frac*100)+'%"></u></div>';
  if(el.innerHTML!==html)el.innerHTML=html;}
