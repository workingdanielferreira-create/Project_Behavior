'use strict';
/* Wild world fighting (Daniel 2026-12-27: "the interaction between player and monsters, damage, behaviours, xp").
   - Stand-ins: the creatures near you (WF_MAXP nearest within WF_BIND_M, plus every one fighting you) each get a body-less
     fighter (fighterFields, side 1) that sits on the creature's spot on the sim plane (world.flatOf). foesOf(0) = these, so
     FX, shots and stand-in melee hit creatures with the fight's own damage() (hit feel, numbers, parry, combo, stagger).
     enemyOf(your fighter) = your target creature (lock-on keeps it, else the nearest in front).
   - What a hit does to the creature: HP (defence: damage x 100 / (100 + defence)), knockback scaled by "Knocked back" and its
     size (the stand-in slides, the creature follows: c.hold), a stagger only past its poise (proxy.armor), flinch clip.
   - Behaviour in a fight (monster's `fight`): hunt = comes for you inside aggro_m (more for a higher level than you);
     back = only once it or a group mate is hit; flee = runs when hit; never. Group mates within social_m join in.
     Only `tokens` creatures attack you at once, the rest circle round you on uneven rings and swap in.
     An attack: it turns to you, a warning ring, its attack clip, the hit lands part way through (jittered) if you are still
     in reach and in front; attack stat (level-grown), crit_pct = x1.5 and one weight heavier. damage(stand-in, you) so
     you can dodge / block / parry it (a parry staggers it). Leash: no hits either way for leash_s, too far from home or
     from you = it runs home untouchable and heals.
   - Beaten: death clip, lies 8 s, sinks away, back after "back after defeat" near its group, out of your sight (Pop.slay).
     XP: its xp stat at its level x the level gap (+8 % a level above you, max +50 %; nothing at 6+ below), to the fighter
     on the field, bench_xp_pct to the others. Levels are per fighter (localStorage pbWildLevels): +8 % HP, +8 % damage, the
     same as a creature's default growth (grow_pct 8; its defence no longer grows), so a fight with a creature of your own
     level stays as long at level 30 as at level 1 (Daniel 2026-12-27: "kill them after a combo or two").
     Bonus XP (Daniel 2026-12-27), world settings, added together: the first time you beat a kind of creature (xp_first_pct),
     a pack leader (xp_leader_pct), a secret / hidden creature (monster `secret`, xp_secret_pct), a semi-boss or boss
     (xp_boss_pct). First kills are kept in localStorage pbWildSeen.
   - You: no healing while creatures fight you (else 5 %/s after 4 s). 0 HP = down, the next standing team-mate comes in;
     all down = DEFEATED, back at the start after 2.6 s, full HP, every creature lets go. No XP is lost. */
const WF_MAXP=12,WF_BIND_M=45,WF_KEY='pbWildLevels',WF_SEEN_KEY='pbWildSeen',WF_GROW=.08;
const WF={px:[],free:[],foes:[],tgt:null,lv:null,down:false,eng:0,quiet:0,scan:0,lastEx:-99,sid:0};
const wfOn=()=>wild&&WILD.pop&&Monsters3D.world().fight_on;
const wfRnd=(a,b)=>a+Math.random()*(b-a);
const wfM=c=>c&&c.herd&&c.herd.slot&&c.herd.slot.m;
function wfTarget(){const t=WF.tgt;return t&&t.creature&&t.on&&!t.creature.dead?t:null;}
function wfFoes(){return WF.foes;}
function wfBusy(){return WF.eng>0||WF.down;}
function wfYouF(){return sides[0].team[sides[0].on];}

/* ---------------- stand-ins */
function wfProxy(){const p=WF.free.pop();if(p)return p;const k={name:'',fx:0xff8a4a,core:0xfff0d8,col:0x888888,hp:100,melee:false,reach:60,rhythm:false};
  return Object.assign({g:new THREE.Group(),sh:new THREE.Group(),aline:new THREE.Group(),aura:new THREE.Group()},fighterFields('creature',k,1));}
function wfBind(c){const p=wfProxy(),m=wfM(c);c.px=p;p.creature=c;
  Object.assign(p,{hp:c.hp,max:c.max,ko:false,on:true,gone:0,stun:0,stunId:0,sid0:0,vx:0,vy:0,vz:0,z:0,iframe:0,parry:0,block:0,act:null,snap:null,cmbN:0,stg:0,stgT:0,dazeUntil:0,
    hurts:[],dmgLog:[],hitTags:[],lastHurt:-999,flashT:0,recoil:0,armor:m?m.poise:0,takenMul:100/(100+(m?Monsters3D.stat(m,'defence',c.level):0)),v0:[0,0,0]});
  p.k.name=c.k.name;p.k.fx=c.boss?0xff5a3a:0xffa860;wfPlace(p);WF.px.push(p);return p;}
function wfUnbind(p){const c=p.creature;if(c){c.px=null;c.hold=false;c.lift=0;}p.creature=null;p.on=false;const i=WF.px.indexOf(p);if(i>=0)WF.px.splice(i,1);WF.free.push(p);if(WF.tgt===p)WF.tgt=null;}
// the creature's spot on the sim plane, its body size for the hit tests
function wfPlace(p){const c=p.creature,a=world.flatOf(c.u);p.x=a.x/K+W/2;p.y=a.z/K+H/2;p.zb=(c.k.hover?c.hov||0:0)/K;if(!(p.z>p.zb))p.z=p.zb;
  if(world.cvN){const I=world.caveU(c.u);p.cvR=!!(I&&I.roofed);p.cvU=!!c.under&&p.cvR;}else p.cvU=p.cvR=false;   // painted tunnels: rock keeps the ones over it and the ones in it apart
  p.hitR=Math.max(.45,c.size*(c.k.r||.4));p.cH=c.size*(c.k.hover?.4:.5);}
const wfKb=c=>{const m=wfM(c);return (m?m.knockback_pct:100)/100/Math.max(1,Math.sqrt(c.size/1.8));};
const wfReach=c=>Math.max(1.5,c.size*(c.k.r||.4)*1.15+.9);

/* ---------------- per sim tick (wild.js wildSimTick) */
function wfTick(){if(!wfOn()){if(WF.px.length)wfReset();return;}
  const pop=WILD.pop,you=wildYou(),t=pop.t,me=wfYouF();
  if(you&&you.P.w===world&&!WF.down){if(tick%6===0){const R=you.P.w.R,L=[];
      for(const c of pop.list){if(c.P!==you.P||c.dead||c.away||c.dropped)continue;const d=Creatures3D.arc(c.u,you.u,R);if(d<WF_BIND_M||c.fight)L.push([c.fight?d*.5:d,c]);}
      L.sort((a,b)=>a[0]-b[0]);const keep=new Set(L.slice(0,WF_MAXP).map(e=>e[1]));
      WF.px.slice().forEach(p=>{if(!keep.has(p.creature))wfUnbind(p);});keep.forEach(c=>{if(!c.px)wfBind(c);});}}
  else WF.px.slice().forEach(wfUnbind);
  for(const p of WF.px.slice())wfStep(p,t,you,me);
  WF.foes=WF.px.filter(p=>p.on&&p.gone<=0&&!p.creature.dead);
  // who fights you; the hunters notice you
  if(me&&me.wDown&&!WF.down){me.stun=Math.max(me.stun,2);const s=sides[0],nx=s.team.findIndex((g,i)=>i!==s.on&&!g.wDown&&g.hp>0);if(nx>=0)wildTag(nx);}   // down: the next one comes in as soon as it can (not in mid-air)
  let n=0;for(const c of pop.list)if(c.fight&&!c.fight.evade&&!c.dead)n++;WF.eng=n;
  if(n)WF.quiet=0;else WF.quiet+=DT;
  if(WF.quiet>10)sides[0].team.forEach(f=>{if(f.wDown){f.wDown=false;f.stun=0;f.hp=Math.max(f.hp,f.max*.25);callout(f.k.name.toUpperCase(),'Back on its feet','#8fe0b0',1,true);}});
  if(you&&me&&!WF.down&&tick>=WF.scan){WF.scan=tick+15;const R=you.P.w.R,lv=me.lvl||1;
    for(const c of pop.list){if(c.P!==you.P||c.dead||c.away||c.fight||c.flee)continue;const m=wfM(c);if(!m||m.fight!=='hunt'||!(m.aggro_m>0)||!c.under!==!me.cvU)continue;
      const ag=m.aggro_m*clamp(1+.05*(c.level-lv),.5,1.5);if(you.alt>c.size*1.1+1.5+(c.k.hover?c.hov||0:0))continue;if(Creatures3D.arc(c.u,you.u,R)<ag)wfEngage(c,t,false);}}
  wfPick(me);}
function wfStep(p,t,you,me){const c=p.creature;if(!c||c.dead||c.away||c.dropped){wfUnbind(p);return;}
  if(p.stun>0)p.stun--;if(p.iframe>0)p.iframe--;if(p.parry>0)p.parry--;if(p.block>0)p.block--;
  const F=c.fight;p.gone=F&&F.evade?2:0;   // running home: untouchable
  if(p.hp<c.hp-1e-6){const lost=c.hp-p.hp;c.hp=p.hp;const k=wfKb(c);p.vx=p.v0[0]+(p.vx-p.v0[0])*k;p.vy=p.v0[1]+(p.vy-p.v0[1])*k;p.vz=p.v0[2]+(p.vz-p.v0[2])*k;wfHurt(c,p,lost,t,you);if(c.dead){wfUnbind(p);return;}}
  else p.hp=c.hp;p.max=c.max;
  if(p.stunId!==p.sid0){p.sid0=p.stunId;if(!c.dead){WILD.pop.hurt(c,you?you.u:null);if(F)F.hitAt=null;}}
  if(p.held&&p.held.until>=tick){const h=p.held;p.x=h.x;p.y=h.y;p.z=h.z;const u=world.surfaceU(pX(p.x),pZ(p.y));c.u.copy(u);c.lift=Math.max(0,(p.z-p.zb)*K);c.hold=true;p.vx=p.vy=p.vz=0;p.v0=[0,0,0];return;}   // held by a tracked ultimate (ult3d.js)
  if(p.held)p.held=null;
  if(F&&F.lunge){const L=F.lunge,q=Math.min(1,(t-L.t0)/L.dur),e=q*q*(3-2*q);c.u.copy(L.a).lerp(L.b,e).normalize();c.lift=Math.sin(Math.PI*q)*L.h;c.hold=true;wfPlace(p);
    if(q>=1||c.dead||p.stun>0){F.lunge=null;c.lift=0;c.hold=false;if(!c.dead&&typeof fx_dust==='function')fx_dust(p.x,p.y,2+c.size);}return;}   // a pounce: an arc onto you, its attack lands as it arrives
  if(F&&F.slamAt!=null&&t>=F.slamAt){F.slamAt=null;wfSlam(c,p,t,you,me);}
  // knocked back: the stand-in slides (sim px), the creature follows; up in the air: c.lift
  const moving=Math.hypot(p.vx,p.vy)>40||p.z>p.zb+2||p.vz>1;
  if(moving){p.x+=p.vx*DT;p.y+=p.vy*DT;const air=p.z>p.zb+25,fr=Math.exp(-(air?GRAV.airFric:GRAV.groundFric)*DT);p.vx*=fr;p.vy*=fr;
    if(p.z>p.zb||p.vz>0){p.vz-=JUMP.gravity*DT;p.z+=p.vz*DT;if(p.z<=p.zb){p.z=p.zb;p.vz=0;}}
    const u=world.surfaceU(pX(p.x),pZ(p.y));if(Creatures3D.standable(c.P,u,c,null)){c.u.copy(u);c.f.addScaledVector(c.u,-c.f.dot(c.u)).normalize();}else{p.vx=p.vy=0;wfPlace(p);}
    c.lift=(p.z-p.zb)*K;c.hold=true;}
  else{p.vx=p.vy=0;p.vz=0;p.z=p.zb;wfPlace(p);c.lift=0;c.hold=p.stun>0;}
  p.v0[0]=p.vx;p.v0[1]=p.vy;p.v0[2]=p.vz;
  if(F&&F.hitAt!=null&&t>=F.hitAt){F.hitAt=null;wfLand(c,p,F,t,you,me);}}

/* ---------------- a hit on a creature */
function wfHurt(c,p,lost,t,you){c.hitT=t;c.evaded=false;WF.lastEx=t;
  if(c.hp<=0){wfSlay(c,t);return;}
  const m=wfM(c);if(c.fight&&c.fight.evade)return;wfEngage(c,t,true);const F=c.fight;if(!F)return;F.last=t;
  // fury (bosses): at 60 % and 30 % HP a roar, a ground slam round it, faster attacks after
  if(m&&m.fury&&m.fight!=='flee'){const k=c.hp/c.max,n=k<=.3?2:k<=.6?1:0;if(n>(F.fury||0)&&F.slamAt==null){F.fury=n;F.rage=1+.3*n;F.hitAt=null;F.lunge=null;if(!Creatures3D.play(c,'special',t))WILD.pop.attack(c,you?you.u:null);F.slamAt=t+.6;
    if(typeof wildEvent==='function')wildEvent('roar',c);fx_ring(p.x,p.y,0xff3a2a,wfReach(c)*2.6/1.0,.6,.08);callout(c.k.name.toUpperCase()+' IS ENRAGED','Get clear of the slam','#ff5a3a',1,true);}}}
function wfSlam(c,p,t,you,me){if(c.dead)return;const R2=wfReach(c)*2.6;fx_ring(p.x,p.y,0xffd0a0,R2,.4,.1);fx_ring(p.x,p.y,0xff5a3a,R2*.7,.5,.1);if(typeof fx_dust==='function')fx_dust(p.x,p.y,6+c.size);shake=Math.max(shake,.9);hitstopMs=Math.max(hitstopMs,90);
  if(!me||!you||you.P!==c.P||WF.down||me.hp<=0)return;const d=Creatures3D.arc(c.u,you.u,c.P.w.R);if(d>R2||you.alt>c.size+2)return;
  const m=wfM(c);p.face=Math.atan2(me.y-p.y,me.x-p.x);const vx=p.vx,vy=p.vy;damage(p,me,Monsters3D.stat(m,'attack',c.level)*1.3,'B',false,null,0,true);p.vx=vx;p.vy=vy;WF.lastEx=t;}
function wfSlay(c,t){const m=wfM(c);c.hp=0;c.fight=null;c.flee=null;WILD.pop.slay(c,m?m.respawn_s:60,8);if(WF.tgt&&WF.tgt.creature===c)WF.tgt=null;wfGain(c);}
// it (and its group) turns on you / runs
function wfEngage(c,t,hit){const m=wfM(c);if(!m||c.dead||c.away)return;const W=Monsters3D.world();
  if(m.fight==='never')return;
  if(m.fight==='flee'){if(!hit)return;wfFlee(c,t);
    if(c.herd)for(const o of c.herd.all)if(o!==c&&!o.dead&&!o.flee&&Creatures3D.arc(o.u,c.u,c.P.w.R)<W.social_m){const mo=wfM(o);if(mo&&mo.fight==='flee')wfFlee(o,t);}return;}
  if(m.fight==='back'&&!hit&&!c.fight)return;
  if(c.fight){if(!c.fight.evade)c.fight.last=t;return;}
  c.fight={since:t,last:t,next:t+wfRnd(.25,1.1),tok:false,tokWait:t+wfRnd(0,.7),side:Math.random()<.5?1:-1,ring:wfRnd(0,2.4),swap:t+wfRnd(2,5),hitAt:null};
  if(c.boss||c.crown){c.roar=false;if(WILD.pop.attack&&c.act&&c.act.special){Creatures3D.play(c,'special',WILD.pop.t);}if(typeof wildEvent==='function')wildEvent('roar',c);}
  if(c.herd)for(const o of c.herd.all)if(o!==c&&!o.dead&&!o.away&&!o.fight&&Creatures3D.arc(o.u,c.u,c.P.w.R)<W.social_m)wfEngage(o,t,true);}   // a group mate counts as hit
function wfFlee(c,t){const you=wildYou();if(!you||you.P!==c.P)return;const R=c.P.w.R,f=Creatures3D.tan(c.u,you.u).multiplyScalar(-1);
  for(let i=0;i<10;i++){const u=Creatures3D.from(c.u,Creatures3D.turn(c.u,f.clone(),wfRnd(-.9,.9)),wfRnd(18,32),R);if(Creatures3D.standable(c.P,u,c,null)){c.flee={u,until:t+wfRnd(4,7)};return;}}}
function wfEvade(c,t){const F=c.fight;if(!F||F.evade)return;F.evade=true;F.tok=false;F.hitAt=null;F.until=t+20;c.evaded=true;}

/* ---------------- the creature's own mind in a fight (creatures3d.js Pop.fighter). True = it decided */
function wfThink(c,dt,t,you){const m=wfM(c);if(!m)return false;
  if(!c.fight&&!c.dead&&c.hp<c.max&&t-(c.hitT||0)>3)c.hp=Math.min(c.max,c.hp+c.max*dt/(c.evaded?2.5:30));   // heals once left alone (fast after running home)
  if(c.flee){if(t<c.flee.until&&!c.fight){c.dest=c.flee.u;c.want=Creatures3D.runV(c);c.state='flee';return true;}c.flee=null;c.state='rest';c.until=t+wfRnd(1,4);}
  const F=c.fight;if(!F)return false;const C3=Creatures3D,R=c.P.w.R,W=Monsters3D.world();
  if(F.evade){const dh=C3.arc(c.u,c.home,R);if(dh<Math.max(3,c.size*1.2)||t>F.until||m.stay){c.fight=null;c.dest=null;c.state='rest';c.until=t+wfRnd(1,3);return false;}
    c.dest=c.home.clone();c.want=C3.runV(c)*1.1;return true;}
  if(!you||you.P!==c.P||WF.down){wfEvade(c,t);return true;}
  const d=C3.arc(c.u,you.u,R),reach=wfReach(c);
  if(t-Math.max(F.last,WF.lastEx)>W.leash_s||C3.arc(c.u,c.home,R)>c.roam*1.6+m.aggro_m+12||d>Math.max(40,m.aggro_m*3)){wfEvade(c,t);return true;}
  if(m.stay){c.dest=null;c.want=0;C3.face(c,you.u,dt);wfSwing(c,F,t,d,reach,you);return true;}
  // turns: only W.tokens at once come in to strike, the rest circle; a striker hands its turn on now and then
  if(!F.tok&&t>=F.tokWait){let n=0;for(const o of WILD.pop.list)if(o.fight&&o.fight.tok&&!o.fight.evade&&o.P===c.P)n++;if(n<W.tokens)F.tok=true;else F.tokWait=t+wfRnd(.4,1.2);}
  if(d<reach+5&&you.alt<=c.size*1.1+1.5+(c.k.hover?c.hov||0:0))F.last=Math.max(F.last,t-W.leash_s*.5);   // close by and waiting its turn: still in the fight
  if(F.tok){if(d>reach*.85){const a=Math.abs(C3.angleTo(c.u,c.f,C3.tan(c.u,you.u)));if(d<12)C3.face(c,you.u,dt,c.k.turn*2.5);   // close in: turn harder, or it circles round you
      c.dest=you.u.clone();c.want=C3.runV(c)*(a<.5?1:a<1.2?.55:.25);c.state='travel';
      // a pounce from a few metres out
      if(!m.stay&&m.lunge_pct>0&&d<reach+3+c.size*1.5&&a<.7&&t>=F.next&&t>=(F.pounceT||0)){F.pounceT=t+wfRnd(1,2.2);if(Math.random()*100<m.lunge_pct)wfSwing(c,F,t,d,reach,you,true);}}else{c.dest=null;c.want=0;C3.face(c,you.u,dt,c.k.turn*1.6);wfSwing(c,F,t,d,reach,you);}}
  else{if(t>F.swap){F.swap=t+wfRnd(1.5,4);if(Math.random()<.4)F.side*=-1;F.ring=wfRnd(0,2.6);}
    const dir=C3.turn(you.u,C3.tan(you.u,c.u),F.side*wfRnd(.25,.5)),spot=C3.from(you.u,dir,reach+2.2+F.ring,R);
    if(C3.arc(c.u,spot,R)>1.2){c.dest=spot;c.want=C3.walkV(c)*1.25;c.state='travel';}else{c.dest=null;c.want=0;C3.face(c,you.u,dt);}}
  return true;}
// start a swing: facing you, in reach, its time has come
function wfSwing(c,F,t,d,reach,you,lunge){if(F.hitAt!=null||F.lunge||t<F.next||c.dead||!c.px||c.px.stun>0)return;
  if(you.alt>c.size*1.1+1.5+(c.k.hover?c.hov||0:0))return;   // you are above it: no swing (so it gives up in time)
  const C3=Creatures3D,m=wfM(c);
  if(lunge){const b=C3.from(you.u,C3.tan(you.u,c.u),reach*.55,c.P.w.R);if(!C3.standable(c.P,b,c,null))return;C3.face(c,you.u,1,9999);F.lunge={a:c.u.clone(),b,t0:t,dur:clamp(d/(9+c.size*2),.22,.55),h:Math.min(2.5,.25+c.size*.35)*wfRnd(.7,1.3)};}
  else if(d>reach*1.05||Math.abs(C3.angleTo(c.u,c.f,C3.tan(c.u,you.u)))>.5)return;
  const A=c.act&&c.act.attack,dur=A?A.getClip().duration:.7;WILD.pop.attack(c,you.u);
  F.hitAt=lunge?t+F.lunge.dur*wfRnd(.9,1.05):t+dur*wfRnd(.34,.5);F.last=t;WF.lastEx=t;F.next=(lunge?F.hitAt:t)+dur+m.attack_s/(F.rage||1)*wfRnd(.65,1.4);
  const p=c.px;fx_ring(p.x,p.y,c.boss?0xff3a2a:0xff8a4a,1.2+c.size*.6,Math.max(.2,F.hitAt-t),.08);   // the tell: a ring on the ground as it winds up
  if(Math.random()<.35){F.tok=false;F.tokWait=t+dur+wfRnd(.6,1.8);}}
const WF_W=['L','M','H','B'],WF_RANKW={animal:0,mob:0,monster:1,leader:1,semiboss:2,boss:2,prop:0};
function wfLand(c,p,F,t,you,me){if(!me||!me.on||me.hp<=0||WF.down||!you||you.P!==c.P||c.dead||p.stun>0)return;
  const m=wfM(c),R=c.P.w.R,d=Creatures3D.arc(c.u,you.u,R),reach=wfReach(c);
  if(d>reach*1.3||Math.abs(Creatures3D.angleTo(c.u,c.f,Creatures3D.tan(c.u,you.u)))>1.1)return;   // you got out of it
  if(you.alt>c.size*1.1+1.5+(c.k.hover?c.hov||0:0))return;   // out of its reach above
  let dmg=Monsters3D.stat(m,'attack',c.level),w=Math.min(3,(WF_RANKW[m.rank]||0)+(c.size>4?1:0));if(!(dmg>0))return;
  const crit=Math.random()*100<m.crit_pct;if(crit){dmg*=1.5;w=Math.min(3,w+1);}
  p.face=Math.atan2(me.y-p.y,me.x-p.x);const sid=p.stunId,vx=p.vx,vy=p.vy;p.z=Math.min(p.z,me.z+300);
  const hit=damage(p,me,dmg,WF_W[w],false,null,0);p.vx=vx;p.vy=vy;
  if(p.stunId!==sid){p.sid0=p.stunId;WILD.pop.hurt(c,you.u);F.next+=1;}   // parried: it staggers
  if(hit&&crit)callout('CRITICAL',c.k.name,'#ff6a4a',.5,true);F.last=t;WF.lastEx=t;}

/* ---------------- your target: lock-on keeps it, else the nearest in front (a new one only when clearly better) */
function wfPick(me){if(!me){WF.tgt=null;return;}
  if(lockOn&&WF.tgt&&wfTarget()&&lockT===WF.tgt)return;if(lockOn&&lockT&&lockT.creature&&!wfTarget())lockRelease();
  const sc=p=>{const dx=p.x-me.x,dy=p.y-me.y,d=Math.hypot(dx,dy)*K-p.hitR;if(d>30)return 1e9;const a=Math.cos(Math.atan2(dy,dx)-me.face);return Math.max(.5,d)*(1+.8*(1-a))*(p.creature.fight?.75:1);};
  let best=null,bs=1e9;for(const p of WF.foes){const s=sc(p);if(s<bs){bs=s;best=p;}}
  const cur=wfTarget()&&WF.foes.includes(WF.tgt)?sc(WF.tgt):1e9;if(!best||cur<1e9&&bs>cur*.7)best=cur<1e9?WF.tgt:best;
  if(best!==WF.tgt){WF.tgt=best;hudFor=-1;}}

/* ---------------- your fighters down / defeated (combat.js ko) */
function wfKo(f){f.hp=0;if(f.creature||f.side!==0||f.wDown||WF.down)return;f.wDown=true;if(f.act)endAct(f);f.stun=ms2t(5000);f.snap=null;
  const s=sides[0],next=s.team.findIndex((g,i)=>i!==s.on&&!g.wDown&&g.hp>0);
  if(next>=0){callout(f.k.name.toUpperCase()+' IS DOWN',s.team[next].k.name+' takes over','#ff6a5a',1.4);return;}   // wfTick swaps it in
  WF.down=true;callout('DEFEATED','Back at the start in a moment','#ff4a4a',2.4);flash(.35);shake=Math.max(shake,.8);
  if(WILD.pop)for(const c of WILD.pop.list)if(c.fight)wfEvade(c,WILD.pop.t);
  f.stun=ms2t(2700);const sid=WF.sid;later(2600,()=>{if(sid===WF.sid)wfRise();});}
function wfRise(){if(!wild)return;WF.down=false;const s=sides[0];s.team.forEach(g=>{g.wDown=false;g.hp=g.max;g.stun=0;});
  try{wildGoTo(0,new THREE.Vector3(0,1,0),0,null);}catch(e){console.error(e);}const f=wfYouF();if(f){f.iframe=ms2t(2500);f.lastHurt=tick;}
  callout('BACK ON YOUR FEET','The creatures let you go','#8fe0b0',1.6,true);hudFor=-1;}

/* ---------------- XP and levels (per fighter, kept between visits) */
function wfLvAll(){if(WF.lv)return WF.lv;try{WF.lv=JSON.parse(localStorage.getItem(WF_KEY)||'{}')||{};}catch(e){WF.lv={};}return WF.lv;}
function wfProg(key){const L=wfLvAll();let o=L[key];if(!o||typeof o!=='object'||!(o.lv>=1))o=L[key]={lv:1,xp:0};return o;}
const wfNeed=L=>Math.round(Monsters3D.world().xp_kills*Monsters3D.RANK.mob.xp*(1+.08*(L-1)));
function wfSave(){try{localStorage.setItem(WF_KEY,JSON.stringify(WF.lv||{}));}catch(e){}}
// a fighter's level onto it: HP and damage
function wfApply(f){const P=wfProg(f.key);f.lvl=P.lv;f.lvMul=1+WF_GROW*(P.lv-1);const mx=Math.round(f.k.hp*(1+WF_GROW*(P.lv-1))),fr=f.max>0?f.hp/f.max:1;f.max=mx;f.hp=Math.round(mx*fr);}
// the level gap: +8 % a level above you (max +50 %), full down to 2 below, nothing at 6 below
function wfGap(mon,you){const g=mon-you;return g>=0?Math.min(1.5,1+.08*g):-g<=2?1:Math.max(0,1-(-g-2)*.25);}
// bonus XP for what you beat: [extra share of the XP, its name]; a first kill is noted for good
function wfSeen(){if(WF.seen)return WF.seen;try{WF.seen=JSON.parse(localStorage.getItem(WF_SEEN_KEY)||'{}')||{};}catch(e){WF.seen={};}return WF.seen;}
function wfBonus(c,m,W){const B=[],seen=wfSeen();
  if(m.id&&!seen[m.id]&&W.xp_first_pct>0)B.push([W.xp_first_pct,'first kill']);
  if(c.crown&&W.xp_leader_pct>0)B.push([W.xp_leader_pct,'pack leader']);
  if(m.secret&&W.xp_secret_pct>0)B.push([W.xp_secret_pct,'secret']);
  if(Monsters3D.isBoss(m.rank)&&W.xp_boss_pct>0)B.push([W.xp_boss_pct,m.rank==='boss'?'boss':'semi-boss']);
  return B;}
function wfGain(c){const m=wfM(c);if(!m)return;const W=Monsters3D.world(),B=wfBonus(c,m,W),bk=1+B.reduce((n,b)=>n+b[0],0)/100,base=Monsters3D.stat(m,'xp',c.level)*bk;if(!(base>0))return;const s=sides[0];let shown=0;
  s.team.forEach((f,i)=>{if(f.wDown&&i!==s.on)return;const k=(i===s.on?1:W.bench_xp_pct/100)*wfGap(c.level,f.lvl||1),n=Math.round(base*k);if(n<=0)return;const P=wfProg(f.key);P.xp+=n;if(i===s.on)shown=n;
    let up=0;while(P.lv<100&&P.xp>=wfNeed(P.lv)){P.xp-=wfNeed(P.lv);P.lv++;up++;}
    if(up){wfApply(f);f.hp=f.max;callout(f.k.name.toUpperCase()+' · LEVEL '+P.lv,'+'+Math.round(WF_GROW*100)+'% HP and +'+Math.round(WF_GROW*100)+'% damage a level','#ffc857',1.8);flash(.18);if(SND.snap)try{SND.snap(f);}catch(e){}}});
  wfSave();if(shown&&m.id&&!wfSeen()[m.id]){WF.seen[m.id]=1;try{localStorage.setItem(WF_SEEN_KEY,JSON.stringify(WF.seen));}catch(e){}}   // a first kill counts only once it paid XP
  if(shown)callout('+'+shown+' XP',c.k.name+' beaten'+(B.length?' · '+B.map(b=>b[1]).join(' · '):''),B.length?'#ffd27a':'#8fe0b0',B.length?1.1:.7,true);else callout(c.k.name.toUpperCase(),'Too weak to teach you anything','#9aa1bd',.6,true);}
// the wild panel's line (wild.js wildHud)
function wfHud(){const f=wfYouF();if(!f||!f.key)return '';const P=wfProg(f.key),n=wfNeed(P.lv),k=Math.min(1,P.xp/n);
  return '<div class="wxp"><span>'+wildEsc(f.k.name)+' <b>Lv '+P.lv+'</b></span><i><u style="width:'+(k*100).toFixed(1)+'%"></u></i><em>'+P.xp+' / '+n+' XP</em></div>'+(WF.eng?'<div class="wfight">'+WF.eng+(WF.eng===1?' creature fights you':' creatures fight you')+'</div>':'');}

/* ---------------- start / end (wild.js) */
function wfReset(){WF.px.slice().forEach(wfUnbind);WF.foes=[];WF.tgt=null;WF.down=false;WF.eng=0;WF.quiet=0;WF.scan=0;}
function wfBegin(){wfReset();WF.sid++;sides[0].team.forEach(f=>{f.wDown=false;wfApply(f);f.hp=f.max;});}
