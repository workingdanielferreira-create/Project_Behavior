'use strict';
/* Wild world (2026-12-26): walk three planets full of creatures. No fighting, damage, levels or loot yet: this mode is for
   watching how the creatures live in the world. Cast + planets = creaturecast.js, behaviour = creatures3d.js.
   - Your team against nobody: the other side is the invisible stand-in of the training mode (phantom).
   - Its own planets (WILD_PLANETS: a planet preset + changes, bigger than the fight's), built by the normal planet code:
     planet.js planetReset and space3d.js sysBuild ask wildCfg(i) first. characters/world3d.json is never touched.
   - Clock: at Settings "Worldwalker wakes after" (10 min) the hill on planet 1 gets up and walks. It only runs while you play.
   - Keys: N = go to the next creature group (every planet), M = go to the Worldwalker, B = wake it now, H = hide the panel.
     Clip test on the nearest creature (within 40 m): U = it attacks, O = it is hit, X = it dies (gets up after 20-25 s). */
let wild=false;
const WILD={pop:null,cfg:null,t:0,woke:false,next:0,hudT:0,hide:false,found:{},stops:null,last:0,loading:false,coverTris:200};
const wildCfg=i=>wild&&WILD.cfg?WILD.cfg[i]||WILD.cfg[0]:null;
const wildScale=()=>clamp(settings.wildSizePct||100,60,170)/100;

function wildMakeCfg(){const base=JSON.parse(JSON.stringify(WORLD_CFG));base.ranges={};base.paint={};
  WILD.cfg=WILD_PLANETS.map(D=>{const pr=PLANET_PRESETS.find(p=>p.id===D.preset),o=applyPlanetPreset(base,pr);
    for(const s in D.cfg)o[s]=Object.assign({},o[s]||{},D.cfg[s]);
    o.planet.radius_m=Math.round(D.r*wildScale());o.planet.seed=0;o.planet.enabled=true;o.kits.enabled=base.kits.enabled;
    // the settings of the fight's world that are about you, not the place, stay yours
    o.gravity=Object.assign({},base.gravity);o.system=Object.assign({},base.system,{enabled:true,planets:3,gap_m:Math.max(90,base.system.gap_m)});
    const m=World3D.merge(o);m.ranges={};m.paint={};return m;});}
// the art of the three planets + the creature models, then go
function wildLoad(done){const need=[];WILD.cfg.forEach(c=>{const T=EnvKits.THEMES[c.kits.planet1];if(c.kits.enabled&&T)need.push(...T.kits);need.push(...Regions.kitsFor(c,c.kits.planet1));});
  const ids=['worldwalker'];WILD_PLANETS.forEach(P=>{P.herds.forEach(h=>{ids.push(h[0]);const l=CREATURES[h[0]].lead;if(l)ids.push(l);});ids.push(P.semi,P.cave);});
  let n=2,fin=false;const one=()=>{if(--n<=0&&!fin){fin=true;done();}};setTimeout(()=>{if(!fin){fin=true;done();}},30000);
  Creatures3D.load(ids).then(one,one);const K=[...new Set(need)];if(K.length)EnvKits.loadKits(K,one);else one();}
function wildBegin(){if(WILD.loading)return;if(!PLANET){callout('WILD WORLD','Turn the planet on in World Studio 3D first','#ff9a5a',2,true);return;}
  WILD.loading=true;Menu.show('wildload',true);
  setTimeout(()=>{try{wildMakeCfg();}catch(e){console.error(e);WILD.loading=false;Menu.show('title',true);return;}
    wildLoad(()=>setTimeout(()=>{WILD.loading=false;try{newWild();}catch(e){console.error(e);toTitle();return;}
      running=true;paused=false;Menu.close();host.focus();document.body.classList.add('playing','wild');camLockMouse();
      callout('WILD WORLD','Nothing here fights yet. Walk, watch, press N for the next herd','#8fe0b0',3);},30));},60);}

function newWild(){clearAll();wild=true;training=false;document.body.classList.remove('training');level='handson';WILD.t=0;WILD.woke=false;   // before the planets: wildPopulate reads it
  planetReset();trackReset();lockRelease();
  const T0=validTeam(settings.teams[0],DEFAULT_SETTINGS.teams[0]);sides[0].team=T0.map(k=>mkFighter(k,0));sides[1].team=[mkPhantom(T0[0])];
  sides[0].on=0;sides[1].on=0;sides.forEach(s=>s.tagCd=0);
  sides[0].team.forEach((f,i)=>{setOn(f,i===0);f.x=W/2;f.y=H/2;f.face=0;enter(f,'neutral');});
  tick=0;hitstopMs=0;slowmo=0;shake=0;ended=false;Object.assign(director,{I:0,phase:'calm',left:0,at:.8,quiet:0,hits:0,dmg:0,cnt:0,taken:0,ko:0});
  for(const k in metr)metr[k]=[];
  stats={starts:[0,0],used:[{normal:0,special:0,special2:0,ult:0},{normal:0,special:0,special2:0,ult:0}],snaps:[0,0],dealt:[0,0],kos:[0,0],tags:[0,0],parries:[0,0],breaks:[0,0],clashW:[0,0],ex:[0,0],flash:[0,0],brk:[0,0],perfect:0,inputs:0,pSnaps:0,pChains:0,pSkills:0,pIntents:0,pTags:0,actions:0,t0:0,pParries:0,perfectParries:0};
  sides.forEach(s=>s.team.forEach(f=>{f._ls=0;}));hudFor=-1;Object.assign(WILD,{t:0,woke:false,next:0,found:{},hudT:0,last:0});
  sides.forEach(s=>s.team.forEach(f=>sync(f,0)));}
// planet.js planetReset, once the three planets stand (also when World Studio 3D rebuilds the world live)
function wildPopulate(){WILD.stops=null;WILD.next=0;if(WILD.pop){WILD.pop.dispose();WILD.pop=null;}if(!wild||!SYS.on)return;SYS.pl.forEach((p,i)=>{p.name=WILD_PLANETS[i].name;});
  const pop=new Creatures3D.Pop(SYS.pl.map((p,i)=>({w:p.w,name:WILD_PLANETS[i].name,def:WILD_PLANETS[i]})),{herds:clamp(settings.wildHerdsPct||100,25,250)/100,walker:clamp(settings.wildWalkerPct||100,50,160)/100});
  pop.build();pop.onEvent=wildEvent;WILD.pop=pop;
  // the first things you see: you face the sleeping hill
  if(WILD.woke&&pop.walker){pop.walker.wake();pop.walker.t=99;}}
// clearAll / newGame / training: back to the fight's own world
function wildEnd(){if(!wild)return;wild=false;if(WILD.pop){WILD.pop.dispose();WILD.pop=null;}level=settings.level||'handson';document.body.classList.remove('wild');}
// main.js simTick
function wildSimTick(){level='handson';const [a,b]=onField();updFighter(a);updDummy2(b,a);clashPin();fxTick(a);clashAfterFx();enTick(a);
  if(a.hp<a.max&&tick-a.lastHurt>ms2t(1500))a.hp=Math.min(a.max,a.hp+a.max*DT);}
function updDummy2(f,p){f.x=p.x+Math.cos(p.face)*900;f.y=p.y+Math.sin(p.face)*900;f.z=0;}   // z 0: flyers keep their height relative to the enemy, a stand-in that follows would lift them for ever
// a tag swaps the fighter where it stands (nobody to cut in on)
function wildTag(idx){const s=sides[0],o=s.team[s.on],f=s.team[idx];if(o.act)endAct(o);if(o.sx&&o.sx.space&&!o.sx.grounded)return;setOn(o,false);s.on=idx;setOn(f,true);f.pose.rotation.set(0,0,0);
  Object.assign(f,{stun:0,dazeUntil:0,vx:0,vy:0,vz:0,act:null,snap:null,gone:0,x:o.x,y:o.y,z:o.z,lx:o.x,ly:o.y,face:o.face,tgP:null,trL:null,lpos:null});
  if(f.sx){const S=f.sx;S.space=false;S.path=null;S.V.set(0,0,0);S.P=chartToSig(f.x,f.y,f.z);S.cx=f.x;S.cy=f.y;S.cz=f.z;S.well=sysWell(S.P,null);}
  s.tagCd=tick+ms2t(800);fx_ring(f.x,f.y,f.k.fx,3,.3,.2);if(SND.dash)SND.dash(f);callout(f.k.name,'','#e8ecfb',.6,true);hudFor=-1;}

/* where you are, for the creatures: the planet + the spot on it */
function wildYou(){const f=sysPlayer();if(!f||!WILD.pop)return null;const Pp=sysPos(f);let bi=-1,bd=1e9;SYS.pl.forEach((p,i)=>{if(p.dead)return;const a=Pp.distanceTo(p.c)-p.R;if(a<bd){bd=a;bi=i;}});if(bi<0||bd>40)return null;
  return {P:WILD.pop.P[bi],u:Pp.sub(SYS.pl[bi].c).normalize(),alt:bd};}
// main.js frame, after sysFrame
function wildFrame(dt){if(!wild||!WILD.pop)return;const you=wildYou(),now=performance.now();WILD.t+=WILD.last?Math.min(1,(now-WILD.last)/1000):dt;WILD.last=now;   // the clock is real time, whatever the game speed
  if(!WILD.woke&&WILD.t>=(settings.wildWakeMin||10)*60)wildWake();
  WILD.pop.update(dt,cam.position,you);wildHud(dt,you);}
function wildWake(){const w=WILD.pop&&WILD.pop.walker;if(!w||!w.wake())return;WILD.woke=true;callout('THE WORLDWALKER WAKES','The hill on '+w.P.name+' is getting up. Press M to go to it','#ffc857',4);shake=Math.max(shake,.9);wildSnd('wake',w,1);}
// footsteps + roars: louder and shakier the nearer you are
function wildSnd(k,c,vol){const f=sysPlayer();if(!f)return;sfxPlay(V=>k==='foot'?Math.max(sfxTone(V,'sine',58*vr(.08),20,.004,.9,1),sfxNoise(V,'lowpass',420,70,.5,.006,.8,.75))
  :k==='wake'?Math.max(sfxTone(V,'sine',34,19,.9,3.6,1),sfxNoise(V,'lowpass',240,60,.6,.8,4.2,.8),sfxTone(V,'sawtooth',46,30,1.4,2.8,.16))
  :Math.max(sfxTone(V,'sawtooth',(c&&c.size>7?62:92)*vr(.12),38,.09,1.1,.3),sfxNoise(V,'bandpass',420*vr(.15),160,1.1,.07,1.15,.55)),f.x,f.y,f.z,vol);}
function wildEvent(k,c,u){const you=wildYou();if(!you||you.P!==c.P){if(k==='up'&&you)shake=Math.max(shake,.2);return;}
  const d=Creatures3D.arc(you.u,u||c.u,c.P.w.R),q=k==='roar'?clamp(1-d/70,0,1):clamp(1-d/(150*(c.s||1)/2.2),0,1);if(q<=0)return;
  if(k==='foot'){shake=Math.max(shake,.12+q*q*.95);wildSnd('foot',c,.25+q*.75);if(q>.3&&typeof padRumble==='function')try{padRumble(q*.8,q*.5,220);}catch(e){}}
  else if(k==='crumble')shake=Math.max(shake,q*.4);else if(k==='up'){shake=Math.max(shake,q);wildSnd('wake',c,q);}
  else if(k==='roar'){wildSnd('roar',c,q);if(q>.6)shake=Math.max(shake,.25*q);}}

/* ---------------- go and look (N / M) */
function wildStops(){const p=WILD.pop,L=[];if(!p)return L;p.P.forEach((P,i)=>{const at=p.herds.filter(h=>h.P===P).map(h=>({P,i,c:h.lead,name:h.name+' herd',sub:h.all.length-1+' + leader'}));
    // nearest first, each next one the nearest of what is left: a walk round the planet, not zigzags
    let cur=i===0?new THREE.Vector3(0,1,0):at[0]&&at[0].c.u;const o=[];while(at.length){at.sort((a,b)=>b.c.u.dot(cur)-a.c.u.dot(cur));const n=at.shift();o.push(n);cur=n.c.u;}
    if(P.semi)o.push({P,i,c:P.semi,name:P.semi.k.name,sub:'Semi-boss of '+P.name});if(P.cave)o.push({P,i,c:P.cave,name:P.cave.k.name,sub:'Hidden in the cave of '+P.name});L.push(...o);});
  return L;}
function wildGoNext(){const L=WILD.stops||(WILD.stops=wildStops());if(!L.length)return;const s=L[WILD.next%L.length];WILD.next++;wildGoTo(s.i,s.c.u,s.c.cave?Math.min(7,s.c.roam):s.c.boss?s.c.size*1.7+4:9,s.c);callout(s.name.toUpperCase(),s.sub+' · '+(WILD.next-1)%L.length+1+' of '+L.length,'#8fe0b0',1.8,true);}
function wildGoWalker(){const w=WILD.pop&&WILD.pop.walker;if(!w)return;const i=w.P.i,ahead=Creatures3D.turn(w.u,w.f.clone(),(w.state==='sleep'?.5:.42)*(Math.random()<.5?-1:1)),u=Creatures3D.from(w.u,ahead,(w.state==='sleep'?56:66)*w.s/2.2,w.P.w.R);
  wildGoTo(i,u,0,w);callout('THE WORLDWALKER',w.state==='sleep'?'Asleep. B wakes it now':'Awake','#ffc857',1.8,true);}
// V let go with no planet in the middle of the view: the next planet, its side that faces you
function wildLeapAim(){const f=sysPlayer();if(!wild||!f)return null;for(let k=1;k<SYS.pl.length;k++){const i=(SYS.home+k)%SYS.pl.length,p=SYS.pl[i];if(p.dead)continue;
    const n=sysPos(f).sub(p.c).normalize();for(let j=0;j<30;j++){const u=j?Creatures3D.from(n,Creatures3D.someTan(n),4+j,p.w.R):n;if(p.w.wetU(u))continue;return {pl:i,P:p.c.clone().addScaledVector(u,p.R+sysGroundH(i,u))};}}return null;}
// put your fighter on planet i, about dist m from spot u, facing thing c
function wildGoTo(i,u,dist,c){const f=sysPlayer(),p=SYS.pl[i];if(!f||!p||p.dead)return;const C3=Creatures3D,w=p.w,P=WILD.pop.P[i];let q=null;
  for(let n=0;n<40&&!q;n++){const e=dist>0||n?C3.from(u,c&&c.f&&!c.walker&&n<14?C3.turn(u,c.f.clone(),(Math.random()-.5)*1.4):C3.someTan(u),   // in front of it, so you see its face
    (dist||3)*(1+(n%10)*.06)+(dist?0:n*.7),w.R):u.clone();if(w.wetU(e)||C3.solidAt(P,e,.8))continue;if(!(c&&c.cave)&&Math.abs(w.hU(e)-w.hU(u))>6)continue;q=e;}
  q=q||u.clone();if(f.act)endAct(f);f.snap=null;f.vx=f.vy=f.vz=0;f.stun=0;const h=w.terrOn?w.hU(q):0,S=sysState(f);
  if(p.w===world&&!S.space){const a=world.flatOf(q);world.setAnchor(a.x,a.z,true);f.x=world.A.x/K+W/2;f.y=world.A.z/K+H/2;f.z=0;}
  else{if(!S.space)sysEnter(f);S.path=null;S.V.set(0,0,0);S.P.copy(p.c).addScaledVector(q,w.R+h+.1);S.grounded=true;const t=sigToChart(S.P);f.x=t[0];f.y=t[1];f.z=t[2];
    if(p.w!==world){SYS.hoT=0;sysHandover(i);SYS.cam=null;}else{world.setAnchor(pX(f.x),pZ(f.y),true);}
    S.space=false;S.well=i;f.x=world.A.x/K+W/2;f.y=world.A.z/K+H/2;f.z=0;}
  S.P=chartToSig(f.x,f.y,0);S.cx=f.x;S.cy=f.y;S.cz=0;S.V.set(0,0,0);f.lx=f.x;f.ly=f.y;f.tgP=null;f.trL=null;f.lpos=null;planetSolids=null;planetSightC=null;planetWrapped=true;
  if(c){const a=world.flatOf(c.u);f.face=Math.atan2(a.z-pZ(f.y),a.x-pX(f.x));}camRecenterReq=true;sysPlace();}

// test the creature clips on the nearest one (no damage yet)
function wildTest(code){const you=wildYou(),p=WILD.pop;if(!you||!p)return;const c=p.nearest(you.P,you.u,40);if(!c){callout('NO CREATURE NEAR','Walk up to one (40 m)','#ff9a5a',1.2,true);return;}
  const ok=code==='KeyU'?p.attack(c,you.u):code==='KeyO'?p.hurt(c,you.u):p.kill(c);if(ok&&code==='KeyX')callout(c.k.name.toUpperCase(),'Down. It gets up in a little while','#e8ecfb',1.2,true);}
/* ---------------- panel */
function wildHud(dt,you){WILD.hudT-=dt;if(WILD.hudT>0)return;WILD.hudT=.25;const el=$('wild');if(!el)return;if(WILD.hide){el.innerHTML='<div class="wk"><kbd>H</kbd> panel</div>';return;}
  const p=WILD.pop,w=p.walker,left=Math.max(0,(settings.wildWakeMin||10)*60-WILD.t),mm=Math.floor(left/60),ss=String(Math.floor(left%60)).padStart(2,'0');
  const row=(cls,n,s,d)=>'<li class="'+cls+'"><b>'+n+'</b><span>'+s+'</span><em>'+(d==null?'':Math.round(d)+' m')+'</em></li>',dist=c=>you&&you.P===c.P?Creatures3D.arc(you.u,c.u,c.P.w.R):null;
  let h='<h3>'+(you?you.P.name:'Between planets')+'</h3>';
  if(w)h+='<div class="ww'+(w.state==='sleep'?'':' up')+'">'+(w.state==='sleep'?'<span>Worldwalker wakes in</span><b>'+mm+':'+ss+'</b>':w.state==='wake'?'<span>Worldwalker</span><b>is getting up</b>':'<span>Worldwalker</span><b>'+(dist(w)==null?'walks '+w.P.name:Math.round(dist(w))+' m away')+'</b>')+'</div>';
  if(you){const P=you.P;h+='<ul>';p.herds.filter(q=>q.P===P).map(q=>({q,d:dist(q.lead)})).sort((a,b)=>a.d-b.d).slice(0,4).forEach(({q,d})=>{h+=row('',q.name,(q.all.length-1)+' + leader',d);});
    if(P.semi)h+=row('semi',P.semi.k.name,'semi-boss',dist(P.semi));
    if(P.cave){const d=dist(P.cave);if(d<24&&(you.P.w.hNoCave?P.w.hNoCave(you.u)-P.w.hU(you.u)>1:true)||d<9)WILD.found[P.i]=1;h+=WILD.found[P.i]?row('cave',P.cave.k.name,'cave boss',d):row('cave','???','something lives in the cave',null);}
    h+='</ul>';}
  h+='<div class="wk"><kbd>N</kbd> next creatures <kbd>M</kbd> Worldwalker '+(w&&w.state==='sleep'?'<kbd>B</kbd> wake it now ':'')+'<kbd>V</kbd> hold: leap to another planet <kbd>H</kbd> hide<br>Nearest creature: <kbd>U</kbd> attack <kbd>O</kbd> hit <kbd>X</kbd> die</div>';
  if(WILD.html!==h){WILD.html=h;el.innerHTML=h;}}
window.addEventListener('keydown',ev=>{if(!wild||!running||paused||ended||Menu.isOpen()||ev.repeat||ev.ctrlKey||ev.altKey||ev.metaKey)return;
  if(ev.code==='KeyU'||ev.code==='KeyO'||ev.code==='KeyX'){wildTest(ev.code);ev.preventDefault();return;}
  if(ev.code==='KeyN')wildGoNext();else if(ev.code==='KeyM')wildGoWalker();else if(ev.code==='KeyB')wildWake();else if(ev.code==='KeyH'){WILD.hide=!WILD.hide;WILD.hudT=0;WILD.html='';}else return;ev.preventDefault();});
