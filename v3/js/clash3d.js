'use strict';
/* Clashes + beam struggles (Daniel 2026-12-03, battle overhaul idea #1; Battle + Training, you and the AI).
   Four kinds, each its own Settings toggle (group "Clashes"):
   - MELEE: two fighters' body-bound hit moments (hittime.js htNext: FX data / measured / a stand-in's hits table) land within
     settings.clashWindowMs of each other while both are in reach -> the blades LOCK. Both actions hold (clock, FX lane, .glb
     clip, 3D movement), both bodies are pinned and cannot be hurt, sparks grind at the contact point. After an uneven delay
     (clashFlashMinMs .. clashFlashMaxMs) a white-hot cross FLASHES: left click (or parry) on it. Your reaction is raced against
     the AI's (clashAiReactMs +- clashAiJitterMs); pressing before the flash = TOO EARLY (you lose). AI vs AI: weight of the
     action + momentum + a roll. Winner: its action resumes and its strike lands, a counter window (parry.js counterOn) opens.
     Loser: its live FX are cut, staggered clashStaggerMs, pushed back, + stagger bar (stgPerfect). A tie both ways = STALEMATE
     (both bounce apart).
   - SLASH FX: two damaging non-travelling FX (slashes, punches, crescents on the body ...) of the two fighters touching in 3D
     (fx3d.js Runner.worldFx) -> the same melee lock at the point where they touch.
   - SHOTS: two damaging travelling FX (orbs, travelling beams, blades ...) or two stand-in shots meeting in flight: within
     25 % damage both burst; otherwise the weaker bursts and the stronger flies on.
   - BEAMS: two held beams (attached / static / orbit) of the two fighters meeting head on -> BEAM STRUGGLE. Both fighters
     hold, the beams are cut at a contact point (FXK beamReach inst.cap) that each side pushes: you mash J / K
     (settings.clashMashPct per press), the AI pushes at clashAiMashHz (more with more HP / momentum), the beam with more
     damage drifts it slowly. Reaching the other fighter = OVERWHELMED: the loser's beam is swallowed, the winner's runs on at
     full length into it + clashBeamWinPct % of the loser's max HP and a launch. clashBeamMaxMs = time limit (the side ahead
     wins).
   One clash at a time; clashCdMs between two (melee / FX / beam; shots have none). */
let CLASH=null,clashNext=0;
const CLASH_STILL={attached:1,orbit:1,static:1};
function clashLocked(f){return !!(CLASH&&f&&(CLASH.a===f||CLASH.b===f));}
function clashHuman(f){return !!(f&&!f.dummy&&f.side===0&&level!=='watch'&&sides[0].team[sides[0].on]===f);}
// the pairs that can clash: Battle = the two on-field fighters; Training = you and every "fight back" dummy
function clashPairs(){if(training){const p=typeof trainPlayer==='function'?trainPlayer():null;if(!p)return [];
    return sides[1].team.filter(d=>d&&!d.phantom&&d.dummy&&d.dummy.beh==='fight').map(d=>[p,d]);}
  return [onField()];}
function clashFree(f){return !!(f&&f.on&&!f.ko&&f.gone<=0&&!(f.stun>0));}
function clashActOk(f){const a=f.act;return !!(a&&a.kind!=='react'&&!a.clashed);}
// world metres (flat scene) <-> sim x / y / height
function clashSim(P){const x=P.x/K+W/2,y=P.z/K+H/2;const h=P.y-gH(x,y);return {x,y,h,z:Math.max(0,h-1.1)/K};}
const _clP=new THREE.Vector3();
function clashTip(f){const b=f.glb&&f.glb.model&&(f.glb.model.getObjectByName('WeaponTip_R')||f.glb.model.getObjectByName('RightHand'));
  if(b){b.getWorldPosition(_clP);return _clP.clone();}return VA(f.x,f.y,f.z,1.2);}
function clashMid(a,b){const ca=VA(a.x,a.y,a.z,1.15),cb=VA(b.x,b.y,b.z,1.15),m=ca.clone().lerp(cb,.5);
  const ta=clashTip(a),tb=clashTip(b);if(ta.distanceTo(tb)<1.6)m.lerp(ta.clone().lerp(tb,.5),.7);return m;}
function clashWeight(f){const a=f.act;return a?{normal:1,special:2,special2:2,ult:3}[a.kind]||1:0;}
// a cross glint (white core + the fighter's colour) at a world point
function clashGlint(P,col,dur,size){const g=new THREE.Group(),core=add(0xffffff,1),rim=add(col,.9);
  const mk=(w,h,m,r)=>{const s=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);s.rotation.z=r;g.add(s);};
  mk(.07,2.4,core,0);mk(.07,2.4,core,Math.PI/2);mk(.16,1.1,rim,Math.PI/4);mk(.16,1.1,rim,-Math.PI/4);g.position.copy(P);
  temp(g,dur,u=>{g.quaternion.copy(cam.quaternion);const s=u<.2?u/.2:1-(u-.2)/.8;g.scale.setScalar((size||1)*(.3+1.1*s));core.opacity=s;rim.opacity=.9*s;});}
function clashBurst(P,col,big){const s=clashSim(P);fx_sparks(s.x,s.y,0xffffff,big?36:18,big?11:7,s.h);fx_sparks(s.x,s.y,col,big?28:12,big?9:6,s.h);fx_ring(s.x,s.y,0xffffff,big?3.4:2,.28,s.h);}
// cut every damaging live effect of f (the loser of a clash)
function clashKillFx(f){const S=f&&f.fx3;if(S)for(const l of S.run.lanes)for(const inst of l.player.insts){const b=inst.fx&&inst.fx.battle;if(b&&b.deals_damage)inst.age=Math.max(inst.age,inst.life);}
  if(f&&f.beam){scene.remove(f.beam.m);f.beam=null;}}
function clashStats(side){const c=stats.clashW||(stats.clashW=[0,0]);c[side]++;}
function clashRelease(){const C=CLASH;if(!C)return;CLASH=null;clashNext=tick+ms2t(settings.clashCdMs);
  [C.a,C.b].forEach(f=>{if(f.act&&f.act.clash){f.act.clash=false;f.act.freeze=false;}});
  // beams: uncut; a travelling beam flies on from the contact point at its own speed
  if(C.kind==='beam')for(const B of [C.A,C.B]){const i=B.inst;if(B.mv&&i.age<i.life){const c=i.cap!=null?i.cap:0;i.x=B.mv.tx+i.dir[0]*c;i.y=B.mv.ty+i.dir[1]*c;i.vx=B.mv.vx;i.vy=B.mv.vy;}i.cap=null;}
  if(C.ball)scene.remove(C.ball);clashBar(null);}
// fighter.js action timeline: true while a clash holds the action (its clock stands still)
function clashHoldStep(f,a){if(!a.clash)return false;if(!clashLocked(f)){a.clash=false;a.freeze=false;return false;}a.freeze=true;return true;}
function clashHold(f){f.bufChain=false;f.buf=null;f.snap=null;if(f.act){f.act.clash=true;f.act.clashed=true;f.act.freeze=true;}}
// both fighters stay where the clash caught them
function clashPin(){const C=CLASH;if(!C)return;for(const k of ['a','b']){const f=C[k],p=C.pos[k];f.x=p[0];f.y=p[1];f.z=p[2];f.vx=f.vy=f.vz=0;f.snap=null;f.bufChain=false;f.buf=null;}}

/* ---- melee lock ---- */
function clashStartMelee(a,b,P){CLASH={kind:'melee',a,b,t0:tick,P:P||clashMid(a,b),pos:{a:[a.x,a.y,a.z],b:[b.x,b.y,b.z]},
    flashAt:tick+ms2t(rnd(settings.clashFlashMinMs,Math.max(settings.clashFlashMinMs,settings.clashFlashMaxMs))),react:{}};
  const C=CLASH;clashHold(a);clashHold(b);
  for(const k of ['a','b']){const f=C[k];C.react[k]=clashHuman(f)?(level==='commander'?{auto:true,ai:1}:{auto:false}):{auto:true,ai:1};
    if(C.react[k].auto)C.react[k].at=C.flashAt+ms2t(Math.max(60,settings.clashAiReactMs+rnd(-settings.clashAiJitterMs,settings.clashAiJitterMs)));}
  C.ai=!clashHuman(a)&&!clashHuman(b);
  hitstopMs=Math.max(hitstopMs,90);shake=Math.max(shake,.55);flash(.12);clashBurst(C.P,a.k.fx,true);clashBurst(C.P,b.k.fx,false);SND.clash(clashSim(C.P),1);
  camEvent('heavy',a,b);director.cnt+=2;
  if(!C.ai)callout('CLASH','Left click on the flash','#ffffff',.9,true);else if(level==='watch')callout('CLASH','','#ffffff',.6,true);}
function clashPress(code){const C=CLASH;if(!C)return false;const me=sides[0].team[sides[0].on];
  if(!clashLocked(me))return false;
  const k=C.a===me?'a':'b',opp=k==='a'?'b':'a';
  if(C.kind==='melee'){if(code!=='KeyJ'&&code!=='Parry')return true;const R=C.react[k];if(R.pressed||R.early)return true;
    if(tick<C.flashAt){R.early=true;R.auto=false;R.at=undefined;callout('TOO EARLY','','#ff6b6b',.5,true);}
    else{R.pressed=true;R.at=Math.min(R.at!=null?R.at:1e12,tick);}
    return true;}
  if(C.kind==='beam'){if(code!=='KeyJ'&&code!=='KeyK')return true;clashBeamPush(k,settings.clashMashPct/100,true);return true;}
  return true;}
function clashMeleeStep(){const C=CLASH;const {a,b}=C;
  if(tick%3===0){const col=tick%6===0?a.k.fx:b.k.fx;const s=clashSim(C.P);fx_sparks(s.x,s.y,0xffffff,5,5,s.h);fx_sparks(s.x,s.y,col,4,4,s.h);a.jitT=b.jitT=.05;}
  if(tick%7===0)SND.grind(clashSim(C.P),.5);
  shake=Math.max(shake,.12);
  if(tick===C.flashAt){clashGlint(C.P,0xffffff,.32,1.4);flash(.18);SND.glint(clashSim(C.P));SND.clash(clashSim(C.P),.6);}
  if(tick<C.flashAt)return;
  if(C.ai){const sa=clashWeight(a)+(a.tp?a.tp.mom:0)+rnd(0,1.6),sb=clashWeight(b)+(b.tp?b.tp.mom:0)+rnd(0,1.6);
    if(Math.abs(sa-sb)<.25)clashTie();else if(sa>sb)clashWin(a,b);else clashWin(b,a);return;}
  const ra=C.react.a.at,rb=C.react.b.at;const da=ra!=null&&ra<=tick,db=rb!=null&&rb<=tick;
  if(da&&db){if(Math.abs(ra-rb)<=1)clashTie();else if(ra<rb)clashWin(a,b);else clashWin(b,a);return;}
  if(da){clashWin(a,b);return;}if(db){clashWin(b,a);return;}
  if(tick-C.flashAt>ms2t(1200))clashTie();}
function clashWin(w,l){const C=CLASH,P=C.P;clashRelease();clashStats(w.side);
  clashKillFx(l);stun(l,settings.clashStaggerMs,'stag');l.lastWhiff=true;
  const dx=l.x-w.x,dy=l.y-w.y,d=Math.hypot(dx,dy)||1;l.vx+=dx/d*650;l.vy+=dy/d*650;
  stgPerfect(l,w);
  if(typeof pstate==='function'){const st=pstate(w);st.counterOn=l;st.counterUntil=tick+ms2t(parryCfg(w).counterMs);}
  w.gapUntil=0;if(w.tp&&w.tp.mom!=null)w.tp.mom=1;if(!clashHuman(w)&&w.k.rhythm!==false)enter(w,'punish');
  slowmo=Math.max(slowmo,ms2t(260));hitstopMs=Math.max(hitstopMs,120);shake=Math.max(shake,.8);flash(.22);clashBurst(P,w.k.fx,true);clashGlint(P,w.k.fx,.4,1.8);SND.clash(clashSim(P),1);
  camEvent('launch',l);director.cnt+=3;
  if(clashHuman(w))callout('CLASH WON','Counter ready',cssc(w.k.fx),.8);else if(clashHuman(l))callout('CLASH LOST',w.k.name+' breaks through','#ff6b6b',.8);
  else callout('CLASH',w.k.name+' wins','#ffffff',.6,true);
  if(clashHuman(w)||clashHuman(l))padRumble(3,clashHuman(w));}
function clashTie(){const C=CLASH,{a,b}=C,P=C.P;clashRelease();
  [a,b].forEach(f=>{clashKillFx(f);if(f.act)endAct(f);});
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;a.vx-=dx/d*700;a.vy-=dy/d*700;b.vx+=dx/d*700;b.vy+=dy/d*700;
  stun(a,260,'stag');stun(b,260,'stag');
  hitstopMs=Math.max(hitstopMs,100);shake=Math.max(shake,.7);flash(.2);clashBurst(P,a.k.fx,true);clashBurst(P,b.k.fx,true);SND.clash(clashSim(P),1);
  callout('STALEMATE','Both thrown back','#e8ecfb',.7,true);}

/* ---- beam struggle ---- */
function clashBeamHeld(inst){const m=inst.fx&&inst.fx.motion,mk=m&&m.kind;return !mk||!!CLASH_STILL[mk]||Math.hypot(+inst.vx||0,+inst.vy||0)<1e-4;}
function clashSegDist(p1,q1,p2,q2){// closest points of two segments (3D): {d, c1, c2}
  const d1=q1.clone().sub(p1),d2=q2.clone().sub(p2),r=p1.clone().sub(p2),a=d1.dot(d1),e=d2.dot(d2),f=d2.dot(r);let s,t;
  if(a<=1e-9&&e<=1e-9){s=t=0;}else if(a<=1e-9){s=0;t=clamp(f/e,0,1);}else{const c=d1.dot(r);if(e<=1e-9){t=0;s=clamp(-c/a,0,1);}
    else{const b=d1.dot(d2),den=a*e-b*b;s=den!==0?clamp((b*f-c*e)/den,0,1):0;t=(b*s+f)/e;if(t<0){t=0;s=clamp(-c/a,0,1);}else if(t>1){t=1;s=clamp((b-c)/a,0,1);}}}
  const c1=p1.clone().addScaledVector(d1,s),c2=p2.clone().addScaledVector(d2,t);return {d:c1.distanceTo(c2),c1,c2};}
function clashBeamInfo(f,e){const inst=e.inst,host=f.fx3&&f.fx3.run&&f.fx3.run.host;let px=0;
  let s=null;try{s=FXK.beamSegs(inst,host,1);if(s)px=Math.hypot(s.hx-s.tx,s.hy-s.ty);}catch(err){}
  const L=e.H.distanceTo(e.T);if(!(px>0)||!(L>1e-3))return null;
  return {inst,T:e.T.clone(),k:px/L,r0:Math.min(.6,inst.age/Math.max(1,inst.life)),dmg:e.dmg,left:Math.max(40,inst.life-inst.age),
    mv:clashBeamHeld(inst)?null:{vx:inst.vx,vy:inst.vy,tx:s.tx,ty:s.ty}};}
// a travelling beam in a struggle stops: its tail stays put and it is drawn from there (FXK beamReach's held branch) up to the cut
function clashBeamStop(B){if(!B.mv)return;const i=B.inst;i.x=B.mv.tx;i.y=B.mv.ty;i.vx=i.vy=0;}
function clashStartBeam(a,b,ea,eb,hit){const A=clashBeamInfo(a,ea),B=clashBeamInfo(b,eb);if(!A||!B)return false;clashBeamStop(A);clashBeamStop(B);
  const P=hit.c1.clone().lerp(hit.c2,.5),da=P.distanceTo(A.T),db=P.distanceTo(B.T);
  CLASH={kind:'beam',a,b,t0:tick,pos:{a:[a.x,a.y,a.z],b:[b.x,b.y,b.z]},A,B,p:clamp(da/Math.max(1e-3,da+db),.15,.85),P,
    ai:{a:!clashHuman(a)||level==='commander',b:!clashHuman(b)||level==='commander'}};
  clashHold(a);clashHold(b);
  // the contact ball: white-hot core inside both colours
  const g=new THREE.Group(),core=new THREE.Mesh(new THREE.SphereGeometry(.5,16,12),add(0xffffff,1)),ra=new THREE.Mesh(new THREE.SphereGeometry(.85,16,12),add(a.k.fx,.45)),rb=new THREE.Mesh(new THREE.SphereGeometry(1.05,16,12),add(b.k.fx,.3));
  g.add(core);g.add(ra);g.add(rb);g.position.copy(P);scene.add(g);CLASH.ball=g;CLASH.ballParts=[core,ra,rb];
  clashBeamApply();hitstopMs=Math.max(hitstopMs,110);shake=Math.max(shake,.7);flash(.2);clashBurst(P,a.k.fx,true);SND.clash(clashSim(P),1);camEvent('heavy',a,b);director.cnt+=3;
  callout('BEAM STRUGGLE',clashHuman(a)||clashHuman(b)?'Mash left click':'',cssc(a.k.fx),1,clashHuman(a)||clashHuman(b)?false:true);
  clashBar(CLASH);return true;}
// push the contact point toward the other side: k 'a' pushes p up (toward b), 'b' down
function clashBeamPush(k,amt,you){const C=CLASH;if(!C||C.kind!=='beam')return;C.p=clamp(C.p+(k==='a'?amt:-amt),0,1);
  if(you){const s=clashSim(C.P);fx_sparks(s.x,s.y,0xffffff,6,7,s.h);shake=Math.max(shake,.25);if(C.ball)C.ball.scale.setScalar(1.25);}}
function clashBeamPoint(){const C=CLASH;const TB=C.B.T;return C.A.T.clone().lerp(TB,C.p);}
function clashBeamApply(){const C=CLASH;const P=clashBeamPoint();C.P=P;
  C.A.inst.cap=Math.max(1,P.distanceTo(C.A.T)*C.A.k);C.B.inst.cap=Math.max(1,P.distanceTo(C.B.T)*C.B.k);
  if(C.ball)C.ball.position.copy(P);}
function clashBeamStep(){const C=CLASH;const {a,b}=C;const el=(tick-C.t0)*TICK;
  if(C.A.inst.age>=C.A.inst.life&&C.B.inst.age>=C.B.inst.life){clashRelease();return;}
  const rate=f=>settings.clashAiMashHz*(.75+.5*f.hp/f.max)*(1+.25*((f.tp&&f.tp.mom)||0))*rnd(.6,1.4);
  for(const k of ['a','b'])if(C.ai[k]&&Math.random()<rate(C[k])*DT)clashBeamPush(k,settings.clashMashPct/100*(clashHuman(C[k])?.7:1),false);
  const da=C.A.dmg,db=C.B.dmg;if(da+db>0)C.p=clamp(C.p+(da-db)/(da+db)*.02*DT,0,1);   // the stronger beam drifts it
  clashBeamApply();
  // the ball: grows with time, throbs, sparks
  const g=C.ball;if(g){const s=g.scale.x+(1+Math.min(1.2,el/3000)+.12*Math.sin(tick*.9)-g.scale.x)*.35;g.scale.setScalar(s);
    C.ballParts[1].material.opacity=.3+.25*C.p;C.ballParts[2].material.opacity=.3+.25*(1-C.p);}
  if(tick%4===0){const s=clashSim(C.P);fx_sparks(s.x,s.y,tick%8?a.k.fx:b.k.fx,6,8,s.h);}
  if(tick%9===0)fx_ring(clashSim(C.P).x,clashSim(C.P).y,0xffffff,2.2+Math.min(2,el/2000),.3,clashSim(C.P).h);
  if(tick%6===0)SND.grind(clashSim(C.P),.7);
  shake=Math.max(shake,.15+Math.min(.35,el/12000));clashBar(C);
  if(C.p>=.94)clashBeamWin(a,b,'A','B');else if(C.p<=.06)clashBeamWin(b,a,'B','A');
  else if(el>=settings.clashBeamMaxMs){if(C.p>.5)clashBeamWin(a,b,'A','B');else if(C.p<.5)clashBeamWin(b,a,'B','A');else if(Math.random()<.5)clashBeamWin(a,b,'A','B');else clashBeamWin(b,a,'B','A');}}
// after every fighter's FX tick: a beam in a struggle keeps its look (fade / width) and lasts as long as the struggle
function clashBeamKeep(){const C=CLASH;if(!C||C.kind!=='beam')return;for(const B of [C.A,C.B]){const i=B.inst;if(i.age<i.life||i.cap!=null)i.life=Math.max(i.age+1,i.age/Math.max(.05,B.r0));}}
function clashBeamWin(w,l,WK,LK){const C=CLASH,Wb=C[WK],Lb=C[LK],P=C.P;
  Lb.inst.age=Lb.inst.life;Wb.inst.life=Wb.inst.age+Wb.left;
  clashRelease();clashStats(w.side);clashKillFx(l);
  if(l.act)endAct(l);
  const dmg=l.max*settings.clashBeamWinPct/100;if(dmg>0)damage(w,l,dmg,'B',false,null,0,true);
  stgPerfect(l,w);
  hitstopMs=Math.max(hitstopMs,160);shake=1;flash(.35);slowmo=Math.max(slowmo,ms2t(350));clashBurst(P,w.k.fx,true);fx_dome(l.x,l.y,w.k.fx,5);clashGlint(VA(l.x,l.y,l.z,1.1),w.k.fx,.45,2.2);
  SND.clash(clashSim(P),1);camEvent('launch',l);director.cnt+=4;
  callout('OVERWHELMED',w.k.name+' breaks through',cssc(w.k.fx),.9);
  if(clashHuman(w)||clashHuman(l))padRumble(4,clashHuman(w));}
// the struggle meter (top middle): the contact point between the two colours
function clashBar(C){let el=document.getElementById('clashbar');
  if(!C||C.kind!=='beam'){if(el)el.style.display='none';return;}
  if(!el){el=document.createElement('div');el.id='clashbar';el.style.cssText='position:fixed;left:50%;top:18%;width:360px;height:12px;margin-left:-180px;border:2px solid #fff;border-radius:7px;overflow:hidden;z-index:20;pointer-events:none;box-shadow:0 0 14px rgba(255,255,255,.6)';
    el.innerHTML='<div style="position:absolute;left:0;top:0;bottom:0"></div><div style="position:absolute;right:0;top:0;bottom:0"></div><div style="position:absolute;top:-4px;bottom:-4px;width:6px;margin-left:-3px;background:#fff"></div>';document.body.appendChild(el);}
  el.style.display='block';const [L,R,M]=el.children;const me0=clashHuman(C.b);   // your side on the left
  const left=me0?C.b:C.a,right=me0?C.a:C.b,u=me0?1-C.p:C.p;
  L.style.background=cssc(left.k.fx);R.style.background=cssc(right.k.fx);L.style.width=(u*100)+'%';R.style.width=((1-u)*100)+'%';M.style.left=(u*100)+'%';}

/* ---- per tick ---- */
// main.js / training.js, before the fighters update: run the clash in progress, else look for a melee lock
function clashTick(){if(!settings.clashOn){if(CLASH)clashRelease();return;}
  const C=CLASH;
  if(C){const {a,b}=C;if(!a.on||a.ko||!b.on||b.ko||a.gone>0||b.gone>0||!running){clashRelease();return;}
    clashPin();if(C.kind==='melee')clashMeleeStep();else clashBeamStep();return;}
  if(tick<clashNext||!settings.clashMelee)return;
  for(const [a,b] of clashPairs()){if(!clashFree(a)||!clashFree(b)||!clashActOk(a)||!clashActOk(b))continue;
    if(a.act.hold||b.act.hold)continue;
    if(Math.hypot(a.x-b.x,a.y-b.y)>Math.max(a.k.reach||120,b.k.reach||120)*1.6+60||Math.abs(a.z-b.z)>220)continue;   // close enough for blades to meet
    const w=settings.clashWindowMs;
    const na=htNext(a,b,2*TICK+1),nb=htNext(b,a,w),nb2=htNext(b,a,2*TICK+1),na2=htNext(a,b,w);
    if((na&&!na.travel&&nb&&!nb.travel)||(nb2&&!nb2.travel&&na2&&!na2.travel)){clashStartMelee(a,b);return;}}}
// main.js / training.js, after every fighter's FX tick: beams meeting, slash FX touching, shots meeting
function clashAfterFx(){if(!settings.clashOn)return;clashBeamKeep();
  for(const [a,b] of clashPairs()){if(!a||!b||!a.on||!b.on||a.ko||b.ko)continue;
    const la=fxWorld(a),lb=fxWorld(b);if(!la.length&&!lb.length)continue;
    const free=!CLASH&&tick>=clashNext&&clashFree(a)&&clashFree(b);
    for(const ea of la){if(!(ea.dmg>0)||!ea.H)continue;const ia=ea.inst;
      for(const eb of lb){if(!(eb.dmg>0)||!eb.H)continue;const ib=eb.inst;
        const beamA=ea.prim==='beam',beamB=eb.prim==='beam';   // held or travelling
        // beam struggle: two held beams meeting head on
        if(beamA&&beamB){if(!free||!settings.clashBeams||ia._clashed||ib._clashed)continue;
          const hit=clashSegDist(ea.T,ea.H,eb.T,eb.H);if(hit.d>ea.r+eb.r+.5)continue;
          const ua=ea.H.clone().sub(ea.T).normalize(),ub=eb.H.clone().sub(eb.T).normalize();if(ua.dot(ub)>-.5)continue;
          ia._clashed=ib._clashed=1;if(clashStartBeam(a,b,ea,eb,hit))return;continue;}
        const movA=ea.moving,movB=eb.moving,d=ea.H.distanceTo(eb.H);
        // shots meeting in flight
        if(movA&&movB){if(!settings.clashShots||ia._clashed||ib._clashed||d>ea.r+eb.r+.35)continue;clashShots(ea,eb,a,b);continue;}
        // slash FX vs slash FX -> the melee lock
        if(!movA&&!movB&&ea.prim!=='pulse'&&eb.prim!=='pulse'){if(!free||!settings.clashFx||!clashActOk(a)||!clashActOk(b)||a.act.hold||b.act.hold)continue;
          if(d>ea.r+eb.r+.3)continue;ia._clashed=ib._clashed=1;clashStartMelee(a,b,ea.H.clone().lerp(eb.H,.5));return;}}}}
  if(settings.clashShots)clashStandShots();}
function clashShots(ea,eb,a,b){const ia=ea.inst,ib=eb.inst,P=ea.H.clone().lerp(eb.H,.5),hi=Math.max(ea.dmg,eb.dmg),lo=Math.min(ea.dmg,eb.dmg);
  ia._clashed=ib._clashed=1;
  if(hi<=lo*1.25){ia.age=Math.max(ia.age,ia.life);ib.age=Math.max(ib.age,ib.life);}
  else if(ea.dmg>eb.dmg){ib.age=Math.max(ib.age,ib.life);ia._clashed=0;}else{ia.age=Math.max(ia.age,ia.life);ib._clashed=0;}
  clashBurst(P,ea.dmg>=eb.dmg?a.k.fx:b.k.fx,hi>=30);shake=Math.max(shake,.25);SND.clash(clashSim(P),.5);director.cnt++;}
// stand-in kits' shots (combat.js shots)
function clashStandShots(){for(let i=0;i<shots.length;i++){const s=shots[i];if(s.life<=0)continue;
  for(let j=i+1;j<shots.length;j++){const q=shots[j];if(q.life<=0||q.side===s.side)continue;
    if(Math.hypot(s.x-q.x,s.y-q.y)>34||Math.abs((s.z||0)-(q.z||0))>70)continue;
    const hi=Math.max(s.dmg,q.dmg),lo=Math.min(s.dmg,q.dmg);
    if(hi<=lo*1.25){s.life=0;q.life=0;}else if(s.dmg>q.dmg){s.dmg-=q.dmg;q.life=0;}else{q.dmg-=s.dmg;s.life=0;}
    fx_sparks((s.x+q.x)/2,(s.y+q.y)/2,0xffffff,10,6,((s.z+q.z)/2)*K+1.1);SND.clash({x:s.x,y:s.y,z:s.z},.4);if(s.life<=0)break;}}}
