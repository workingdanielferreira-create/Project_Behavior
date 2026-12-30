'use strict';
/* Wild world (2026-12-26): walk three planets full of creatures and fight them. Cast + planets = creaturecast.js, behaviour =
   creatures3d.js, fighting (damage, creatures that hunt you, XP and levels, being beaten) = wildfight.js.
   - Your team against nobody: the other side is the invisible stand-in of the training mode (phantom).
   - Its own planets (WILD_PLANETS: a planet preset + changes, bigger than the fight's), built by the normal planet code:
     planet.js planetReset and space3d.js sysBuild ask wildCfg(i) first. characters/world3d.json is never touched.
   - Who lives where + when = monsters3d.js (Monster Studio 3D). The file characters/monsters3d.json is read again every second:
     saved changes show in the running world at once (wildLive). World time runs from it too (day length, dark nights, U = +2 h).
   - Clock: at Settings "Worldwalker wakes after" (10 min) the hill on planet 1 gets up and walks. It only runs while you play.
   - Keys: N = go to the next creature group (every planet), M = go to the Worldwalker, B = wake it now, U = two hours later, H = hide the panel and the name tags.
     Clip test on the nearest creature (within 40 m): Z = it attacks, O = it is hurt, X = it dies (gets up after 20-25 s).
   - Your own worlds (Mr D 2026-12-27): every planet saved in World Studio 3D (characters/planets/) can be the world instead of
     the three above. wildWorld(id) lays its settings over WORLD_CFG and the normal battle code builds it (all its planets,
     everything painted), wildEnd puts the battle world back. Same creatures code; the Worldwalker stays out (it flattens what
     stands in its way). Title > Wild world asks which one.
   - ?wild=1&world=<planet file name> (the studio's Play button) starts here: &see=<monster id> takes you to it (&place=<n> = its nth place), &draft=1 plays the unsaved settings. */
let wild=false;
const WILD={pop:null,cfg:null,t:0,woke:false,next:0,hudT:0,hide:false,found:{},stops:null,last:0,loading:false,coverTris:200,skip:0,live:{url:'../characters/monsters3d.json',last:null,next:0,fails:0},play:null,world:'',saved:null};
// planet i's own settings, null = the shared ones (WORLD_CFG). In a battle only planets 2 and 3 can have their own: World Studio
// "Planets 2 and 3" = the other active planets (worldset.js)
const wildCfg=i=>wild?WILD.cfg?WILD.cfg[i]||WILD.cfg[0]:null:i>0&&WORLD_CFG.system.siblings==='set'?wildSet(i):null;
let _set=null;function wildSet(i){if(!_set)_set=wildSetRead()||[];return _set[i]||null;}
// the set's planets from their files (null = not all readable)
function wildSetRead(){if(typeof WORLD_SET==='undefined')return null;const L=WORLD_SET.planets.map(p=>Monsters3D.readWorld(p.id+'.planet.json',wildText(WILD_DIR+encodeURIComponent(p.id)+'.planet.json')));
  if(L.some(w=>!w))return null;Monsters3D.setWorlds(L);const w=Monsters3D.worlds[0];return w&&w.cfgs||null;}
const wildHome=()=>typeof WORLD_SET!=='undefined'?WORLD_SET.id:'';   // the world you get when nothing else is asked for
const wildScale=()=>clamp(settings.wildSizePct||100,60,170)/100;

// your saved worlds: the folder's own page lists them (file://, http), else the names packed at start. Read when one is opened
const WILD_DIR='../characters/planets/';
function wildText(url){try{const x=new XMLHttpRequest();x.open('GET',url,false);x.overrideMimeType('text/plain');x.send();return x.status===0||x.status===200?x.responseText||'':'';}catch(e){return '';}}
// the worlds you can pick: the set first, then planets of your own. all = also the archived ones and the set's single files
function wildWorlds(all){const packed=window.PB3_PLANETS||[],L=Monsters3D.listed(wildText(WILD_DIR)),files=L.length?L:packed.map(p=>p.file);
  const O=files.map(f=>({id:f.replace(/\.planet\.json$/i,''),file:f,name:(packed.find(p=>p.file===f)||{}).name||f.replace(/\.planet\.json$/i,'').replace(/_/g,' ')}));if(all||!wildHome())return O;
  const S=WORLD_SET.planets.map(p=>p.id),has=S.every(id=>O.some(w=>w.id===id));return (has?[{id:WORLD_SET.id,file:'',name:WORLD_SET.name}]:[]).concat(O.filter(w=>!(has&&S.includes(w.id))&&!Monsters3D.archived(w.id)));}
function wildWorld(id){if(WILD.saved){worldCfgSet(WILD.saved);WILD.saved=null;}WILD.world='';Monsters3D.useWorld('');if(!id)return true;
  if(id===wildHome()){const L=wildSetRead();if(!L)return false;_set=L;Monsters3D.useWorld(id);WILD.world=id;WILD.saved=World3D.merge(JSON.parse(JSON.stringify(WORLD_CFG)));worldCfgSet(World3D.merge(L[0]));return true;}
  const e=wildWorlds(true).find(w=>w.id===id),w=e&&Monsters3D.readWorld(e.file,wildText(WILD_DIR+encodeURIComponent(e.file)));if(!w)return false;
  Monsters3D.setWorlds([w]);Monsters3D.useWorld(id);WILD.world=id;WILD.saved=World3D.merge(JSON.parse(JSON.stringify(WORLD_CFG)));
  const cfg=World3D.merge(w.cfg);Object.assign(cfg.system,{enabled:true,planets:w.n});worldCfgSet(cfg);return true;}
const wildTitle=()=>WILD.world?Monsters3D.worldName(WILD.world):'Wild world';
function wildMakeCfg(){WILD.cfg=WILD.world?WILD.world===wildHome()?_set:null:Monsters3D.planetCfgs(WORLD_CFG,wildScale());}
// the art of the three planets + the creature models, then go
const wildWake0=()=>{const m=Monsters3D.world().walker_min;return (m==null?settings.wildWakeMin||10:m)*60;};
const wildSec=()=>WILD.t+WILD.skip;   // seconds this world has lived (U skips ahead; the Worldwalker's alarm only counts real ones)
// characters/monsters3d.json, as the studio last saved it. True = it changed
function wildRead(){const L=WILD.live;let txt=null;try{const x=new XMLHttpRequest();x.open('GET',L.url,false);x.overrideMimeType('application/json');x.send();if((x.status===0||x.status===200)&&x.responseText)txt=x.responseText;}catch(e){}
  if(txt==null){L.fails++;return false;}L.fails=0;if(txt===L.last)return false;let o;try{o=JSON.parse(txt);}catch(e){return false;}   // caught mid-write: next time
  L.last=txt;try{Monsters3D.set(o);}catch(e){console.warn('monsters3d.json: '+e.message);return false;}return true;}
// once a second while you play: only the monsters that changed are touched, and they stay where they are
function wildLive(){const L=WILD.live,now=performance.now();if(now<L.next||WILD.play&&WILD.play.draft)return;L.next=now+(L.fails>3?15000:1000);
  const sig=()=>Object.fromEntries(Monsters3D.ids().map(id=>[id,JSON.stringify(Monsters3D.get(id))])),a=sig(),w0=JSON.stringify(Monsters3D.world()),h0=Monsters3D.hourAt(wildSec());if(!wildRead())return;const b=sig(),w1=JSON.stringify(Monsters3D.world());
  const ch=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(id=>a[id]!==b[id]);if(!ch.length&&w0===w1)return;
  const s=Monsters3D.world().seed;if(!WILD.world&&s&&SYS.pl[0]&&s!==SYS.pl[0].w.seed){callout('NEW PLANETS','The studio changed which planets these are','#8fe0b0',2,true);setTimeout(()=>{if(!wild)return;const k={t:WILD.t,skip:WILD.skip};wildMakeCfg();newWild();Object.assign(WILD,k);WILD.pop.nextSpawn=0;wildSee();},60);return;}
  const W=Monsters3D.world();if(w0!==w1&&W.start_hour===JSON.parse(w0).start_hour)WILD.skip+=((h0-Monsters3D.hourAt(wildSec(),W)+24)%24)/24*W.day_min*60;   // another day length: the hour stays
  if(!W.walker_on)WILD.woke=false;WILD.pop.setWalker(W.walker_on);WILD.pop.reload(ch,wildYou());callout('MONSTERS UPDATED',ch.length?ch.length+(ch.length===1?' monster':' monsters')+' changed':'World settings changed','#8fe0b0',1.2,true);}
function wildLoad(done){const need=[];if(WILD.cfg)WILD.cfg.forEach(c=>{const T=EnvKits.THEMES[c.kits.planet1];if(c.kits.enabled&&T)need.push(...T.kits);need.push(...Regions.kitsFor(c,c.kits.planet1),...WorldPaint.kitsFor(c));});
  const ids=['worldwalker',...Monsters3D.models()];
  let n=2,fin=false;const one=()=>{if(--n<=0&&!fin){fin=true;done();}};setTimeout(()=>{if(!fin){fin=true;done();}},30000);
  Creatures3D.load(ids).then(one,one);if(WILD.world&&!WILD.cfg){envKitsFirst(one);return;}const K=[...new Set(need)];if(K.length)EnvKits.loadKits(K,one);else one();}
// id: '' = the Wild world, else one of yours; nothing = the same one again
function wildBegin(id){if(WILD.loading)return;if(id==null)id=wild?WILD.world:wildHome();if(!PLANET){callout('WILD WORLD','Turn the planet on in World Studio 3D first','#ff9a5a',2,true);return;}
  WILD.loading=true;WILD.want=id;Menu.show('wildload',true);
  setTimeout(()=>{try{if(!(WILD.play&&WILD.play.draft))wildRead();if(!wildWorld(id)){WILD.loading=false;WILD.play=null;Menu.show('title',true);callout('WORLD NOT FOUND','characters/planets/'+id+'.planet.json could not be read','#ff9a5a',4,true);return;}wildMakeCfg();}catch(e){console.error(e);try{wildWorld('');}catch(q){}WILD.loading=false;Menu.show('title',true);return;}
    wildLoad(()=>setTimeout(()=>{WILD.loading=false;try{newWild();}catch(e){console.error(e);toTitle();return;}
      running=true;paused=false;Menu.close();host.focus();document.body.classList.add('playing','wild');camLockMouse();
      callout(wildTitle().toUpperCase(),!WILD.pop.list.length?'No monsters live here yet. Place them in Monster Studio 3D':'Hunters come for you, the rest fight back. N = the next herd','#8fe0b0',3);wildSee();},30));},60);}

function newWild(){clearAll();wild=true;training=false;document.body.classList.remove('training');level='handson';WILD.t=0;WILD.skip=0;WILD.woke=false;   // before the planets: wildPopulate reads it
  planetReset();trackReset();lockRelease();
  const T0=validTeam(settings.teams[0],DEFAULT_SETTINGS.teams[0]);sides[0].team=T0.map(k=>mkFighter(k,0));sides[1].team=[mkPhantom(T0[0])];
  sides[0].on=0;sides[1].on=0;sides.forEach(s=>s.tagCd=0);
  sides[0].team.forEach((f,i)=>{setOn(f,i===0);f.x=W/2;f.y=H/2;f.face=0;enter(f,'neutral');});
  tick=0;hitstopMs=0;slowmo=0;shake=0;ended=false;Object.assign(director,{I:0,phase:'calm',left:0,at:.8,quiet:0,hits:0,dmg:0,cnt:0,taken:0,ko:0});
  for(const k in metr)metr[k]=[];
  stats={starts:[0,0],used:[{normal:0,special:0,special2:0,ult:0},{normal:0,special:0,special2:0,ult:0}],snaps:[0,0],dealt:[0,0],kos:[0,0],tags:[0,0],parries:[0,0],breaks:[0,0],clashW:[0,0],ex:[0,0],flash:[0,0],brk:[0,0],perfect:0,inputs:0,pSnaps:0,pChains:0,pSkills:0,pIntents:0,pTags:0,actions:0,t0:0,pParries:0,perfectParries:0};
  sides.forEach(s=>s.team.forEach(f=>{f._ls=0;}));hudFor=-1;Object.assign(WILD,{t:0,woke:false,next:0,found:{},hudT:0,last:0});wfBegin();   // wildfight.js: levels onto your fighters
  sides.forEach(s=>s.team.forEach(f=>sync(f,0)));}
// planet.js planetReset, once the three planets stand (also when World Studio 3D rebuilds the world live)
function wildPopulate(){const PL=Monsters3D.planets();WILD.at=0;WILD.stops=null;WILD.next=0;if(WILD.pop){WILD.pop.dispose();WILD.pop=null;}if(!wild||!SYS.on)return;SYS.pl.forEach((p,i)=>{p.name=PL[i].name;});
  const pop=new Creatures3D.Pop(SYS.pl.map((p,i)=>({w:p.w,name:PL[i].name,def:WILD.world?{}:PL[i]})),{herds:clamp(settings.wildHerdsPct||100,25,250)/100,walker:clamp(settings.wildWalkerPct||100,50,160)/100,walkerOn:Monsters3D.world().walker_on,clock:wildSec,near:typeof WORLD_SET!=='undefined'&&WILD.world===WORLD_SET.id?wildNear:null});
  pop.build();pop.onEvent=wildEvent;pop.fighter=wfThink;pop.onChange=()=>{WILD.stops=null;};WILD.pop=pop;
  // the first things you see: you face the sleeping hill
  if(WILD.woke&&pop.walker){pop.walker.wake();pop.walker.t=99;}}
// clearAll / newGame / training: back to the fight's own world
function wildEnd(){if(!wild)return;wfReset();wild=false;wildWorld('');if(WILD.pop){WILD.pop.dispose();WILD.pop=null;}level=settings.level||'handson';document.body.classList.remove('wild');wildLight(1);if(WILD.play&&WILD.play.draft){Monsters3D.set(WILD.play.saved);WILD.live.last=null;}WILD.play=null;const t=$('wildtags');if(t)t.innerHTML='';TAGS.length=0;}
// main.js simTick
function wildSimTick(){level='handson';const [a,b]=onField();updFighter(a);updDummy2(b,a);clashPin();fxTick(a);clashAfterFx();enTick(a);wfTick();   // wildfight.js
  if(!a.wDown&&a.hp>0&&a.hp<a.max&&!wfBusy()&&tick-a.lastHurt>ms2t(4000))a.hp=Math.min(a.max,a.hp+a.max*.05*DT);}   // heals only once nothing fights you
function updDummy2(f,p){f.x=p.x+Math.cos(p.face)*900;f.y=p.y+Math.sin(p.face)*900;f.z=0;}   // z 0: flyers keep their height relative to the enemy, a stand-in that follows would lift them for ever
// a tag swaps the fighter where it stands (nobody to cut in on)
function wildTag(idx){const s=sides[0],o=s.team[s.on],f=s.team[idx];if(!f||f===o)return;if(f.wDown||f.hp<=0){callout(f.k.name.toUpperCase()+' IS DOWN','It gets up once nothing fights you','#ff6a5a',.9,true);return;}if(o.act)endAct(o);if(o.sx&&o.sx.space&&!o.sx.grounded)return;o.modeOn=false;setOn(o,false);s.on=idx;setOn(f,true);f.pose.rotation.set(0,0,0);
  Object.assign(f,{stun:0,dazeUntil:0,vx:0,vy:0,vz:0,act:null,snap:null,gone:0,x:o.x,y:o.y,z:o.z,lx:o.x,ly:o.y,face:o.face,tgP:null,trL:null,lpos:null,cvU:!!o.cvU,cvR:!!o.cvR});
  if(f.sx){const S=f.sx;S.space=false;S.path=null;S.V.set(0,0,0);S.P=chartToSig(f.x,f.y,f.z);S.cx=f.x;S.cy=f.y;S.cz=f.z;S.well=sysWell(S.P,null);}
  s.tagCd=tick+ms2t(800);fx_ring(f.x,f.y,f.k.fx,3,.3,.2);if(SND.dash)SND.dash(f);callout(f.k.name,'','#e8ecfb',.6,true);hudFor=-1;}

/* day and night: the lights, the haze and the sky's ground colour go down by "How dark nights get" */
const hemi=scene.children.find(o=>o.isHemisphereLight),LIGHT0=[hemi?hemi.intensity:0,sun.intensity];
function wildLight(k){if(hemi)hemi.intensity=LIGHT0[0]*k;sun.intensity=LIGHT0[1]*k;}
let wildK=1;   // how light it is now (1 = day)
function wildSky(){const W=Monsters3D.world(),d=Monsters3D.daylight(Monsters3D.hourAt(wildSec(),W)),k=wildK=1-(1-d)*W.night_dark_pct/100;wildLight(k);const p0=SYS.pl[0];
  if(p0&&scene.background&&scene.background.isColor)scene.background.setHex(p0.w.pal.sky[1]).multiplyScalar(k);if(scene.fog&&world)scene.fog.color.setHex(world.pal.fog).multiplyScalar(k);
  if(p0)for(const o of p0.w.sky.children)if(o.isMesh&&o.renderOrder===-10)o.material.color.setScalar(Math.max(.12,1-(1-k)*1.25));}   // the dome goes darker than the ground, so the stars come out
/* names + levels over the creatures near you (at most 10, nearest first) */
const TAGS=[],_tg=new THREE.Vector3(),_tu=new THREE.Vector3();
function wildTags(you){const el=$('wildtags');if(!el)return;let n=0;
  if(you&&!WILD.hide&&Monsters3D.world().tags){const r=cvs.getBoundingClientRect(),h=host.getBoundingClientRect(),L=[];
    for(const c of WILD.pop.list){if(c.P!==you.P||!c.g||!c.g.visible)continue;const d=Creatures3D.arc(c.u,you.u,c.P.w.R);if(d<(c.boss?60:26)+c.size*2||c.fight&&d<60)L.push([d,c]);}
    L.sort((a,b)=>a[0]-b[0]);for(const [,c] of L){if(n>=10)break;_tu.set(0,1,0).transformDirection(c.g.matrixWorld);_tg.setFromMatrixPosition(c.g.matrixWorld).addScaledVector(_tu,c.size*(c.k.hover?.7:1.08)+.25).project(cam);
      if(_tg.z>1||Math.abs(_tg.x)>1.05||Math.abs(_tg.y)>1.05)continue;let t=TAGS[n];if(!t){t=TAGS[n]={e:document.createElement('div'),h:''};el.appendChild(t.e);}
      const hp=c.fight||c.hp<c.max?Math.max(0,Math.ceil(c.hp/c.max*60)):-1,tg=c.px&&c.px===WF.tgt;   // wildfight.js: health once hurt or fighting, your target marked
      const q=(c.boss?'boss':c.crown?'lead':'')+(tg?' tgt':'')+'|'+c.level+'|'+c.k.name+'|'+hp;if(t.h!==q){t.h=q;t.e.className=q.split('|')[0];t.e.innerHTML='<i>'+c.level+'</i><b></b>'+(hp>=0?'<s><u style="width:'+(hp/.6).toFixed(1)+'%"></u></s>':'');t.e.children[1].textContent=c.k.name;}
      t.e.style.transform='translate('+(r.left-h.left+(_tg.x+1)/2*r.width).toFixed(1)+'px,'+(r.top-h.top+(1-_tg.y)/2*r.height).toFixed(1)+'px) translate(-50%,-100%)';t.e.style.display='';n++;}}
  for(let i=n;i<TAGS.length;i++)TAGS[i].e.style.display='none';}

/* where you are, for the creatures: the planet + the spot on it */
function wildYou(){const f=sysPlayer();if(!f||!WILD.pop)return null;const Pp=sysPos(f);let bi=-1,bd=1e9;SYS.pl.forEach((p,i)=>{if(p.dead)return;const a=Pp.distanceTo(p.c)-p.R;if(a<bd){bd=a;bi=i;}});if(bi<0||bd>40+(SYS.pl[bi].w.tMax||0))return null;
  const u=Pp.sub(SYS.pl[bi].c).normalize(),w=SYS.pl[bi].w;
  return {P:WILD.pop.P[bi],u,alt:bd-(f.cvU&&w.hFloorU?w.hFloorU(u):w.hU(u))};}   // alt = over the ground there
// The Three Worlds: which planets have life now = the one you are at (the last one, out in space) + the one you leap at
function wildNear(){const y=wildYou(),f=typeof sysPlayer==='function'&&sysPlayer(),a=y?y.P.i:WILD.at||0;WILD.at=a;const p=f&&f.sx&&f.sx.path?f.sx.path.pl:-1,b=typeof p==='number'?p:SYS.pl.indexOf(p);return b>=0&&b!==a?[a,b]:[a];}
// main.js frame, after sysFrame
function wildFrame(dt){if(!wild||!WILD.pop)return;const you=wildYou(),now=performance.now();WILD.t+=WILD.last?Math.min(1,(now-WILD.last)/1000):dt;WILD.last=now;   // the clock is real time, whatever the game speed
  if(!WILD.woke&&WILD.t>=wildWake0())wildWake();
  wildLive();WILD.pop.update(hitstopMs>0?0:dt,cam.position,you);wildSky();wildTags(you);wildHud(dt,you);}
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
const wildLv=h=>{const L=h.all.map(c=>c.level),a=Math.min(...L),b=Math.max(...L);return 'Lv '+(a===b?a:a+'-'+b);};
const wildEsc=s=>String(s).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';');
const wildNum=h=>h.all.length===1?'':h.lead.crown?h.all.length-1+' + leader':h.all.length+'';
const wildRank=h=>Monsters3D.RANK[h.rank].name;
function wildStops(){const p=WILD.pop,L=[];if(!p)return L;const stop=(P,i,h)=>({P,i,h,c:h.lead,name:h.name+(h.all.length>1?' group':''),sub:(h.cave?'Hidden in the cave of '+P.name:h.boss?wildRank(h)+' of '+P.name:wildNum(h)||wildRank(h))+' · '+wildLv(h)});
  p.P.forEach((P,i)=>{const all=p.herds.filter(h=>h.P===P),at=all.filter(h=>!h.boss&&!h.cave).map(h=>stop(P,i,h));
    // nearest first, each next one the nearest of what is left: a walk round the planet, not zigzags
    let cur=i===0?new THREE.Vector3(0,1,0):at[0]&&at[0].c.u;const o=[];while(at.length){at.sort((a,b)=>b.c.u.dot(cur)-a.c.u.dot(cur));const n=at.shift();o.push(n);cur=n.c.u;}
    all.filter(h=>h.boss||h.cave).sort((a,b)=>a.cave-b.cave).forEach(h=>o.push(stop(P,i,h)));L.push(...o);});
  return L;}
// the studio's Play button: straight to that monster (its hour is set, "comes after" is skipped)
function wildSee(){const p=WILD.pop,id=WILD.play&&WILD.play.see,m=id&&Monsters3D.get(id);if(!p||!id)return;const say=(a,b)=>callout(a,b,'#ff9a5a',4);
  if(!m)return;if(!m.on){say(m.name.toUpperCase()+' IS SWITCHED OFF','Tick "In the game" in the studio');return;}
  // the place picked in the studio first, then places that have a group already, then the rest
  const at=WILD.play.place,L=p.slots.filter(q=>q.id===id).sort((a,b)=>(b.n===at)-(a.n===at)||b.herds.length-a.herds.length),skip0=WILD.skip;if(!L.length){say('NOT IN THE WORLD',m.name+' has no place to live yet');return;}
  let q=null;for(const s of L){if(!s.herds.length){const W=Monsters3D.world(),h=Monsters3D.hourAt(wildSec(),W);if(!Monsters3D.inHours(h,s.s.hours))WILD.skip+=((s.s.hours[0]-h+24)%24+.05)/24*W.day_min*60;p.forced.add(id);p.room(s.m.herd[1]+1,id);p.fill(s,null);s.was=true;}
    if(s.herds.length){q=s;break;}WILD.skip=skip0;}
  if(!q){say('NO ROOM FOR IT',({none:'This planet has no such place',nospot:'Pick its spot in the studio',drown:'It cannot swim',dry:'It lives in water: pick In the water',cap:'The world is full: fewer groups',full:'No free flat ground there'})[L[0].skip]||'');return;}
  wildGoStop({i:q.P.i,h:q.herds[0],c:q.herds[0].lead});}
const wildGoStop=s=>wildGoTo(s.i,s.c.u,s.c.cave?Math.min(7,s.c.roam):s.c.boss?s.c.size*1.7+4:9,s.c);
function wildGoNext(){const L=WILD.stops||(WILD.stops=wildStops());if(!L.length)return;const s=L[WILD.next%L.length];WILD.next++;wildGoStop(s);callout(s.name.toUpperCase(),s.sub+' · '+(WILD.next-1)%L.length+1+' of '+L.length,'#8fe0b0',1.8,true);}
function wildGoWalker(){const w=WILD.pop&&WILD.pop.walker;if(!w)return;const i=w.P.i,ahead=Creatures3D.turn(w.u,w.f.clone(),(w.state==='sleep'?.5:.42)*(Math.random()<.5?-1:1)),u=Creatures3D.from(w.u,ahead,(w.state==='sleep'?56:66)*w.s/2.2,w.P.w.R);
  wildGoTo(i,u,0,w);callout('THE WORLDWALKER',w.state==='sleep'?'Asleep. B wakes it now':'Awake','#ffc857',1.8,true);}
// V let go with no planet in the middle of the view: the next planet, its side that faces you
function wildLeapAim(){const f=sysPlayer();if(!wild||!f)return null;for(let k=1;k<SYS.pl.length;k++){const i=(SYS.home+k)%SYS.pl.length,p=SYS.pl[i];if(p.dead)continue;
    const n=sysPos(f).sub(p.c).normalize();for(let j=0;j<30;j++){const u=j?Creatures3D.from(n,Creatures3D.someTan(n),4+j,p.w.R):n;if(p.w.wetU(u))continue;return {pl:i,P:p.c.clone().addScaledVector(u,p.R+sysGroundH(i,u))};}}return null;}
// put your fighter on planet i, about dist m from spot u, facing thing c
function wildGoTo(i,u,dist,c){const f=sysPlayer(),p=SYS.pl[i];if(!f||!p||p.dead)return;const C3=Creatures3D,w=p.w,P=WILD.pop.P[i];let q=null;const und=!!(c&&c.under);
  if(und)for(let n=0;n<60&&!q;n++){const e=n<58?C3.from(u,C3.someTan(u),3+Math.random()*5,w.R):u.clone();if(C3.standable(P,e,Object.assign({},c,{swim:false,size:1.8,keep:0}),null))q=e;}   // into the tunnel with it
  else for(let n=0;n<40&&!q;n++){const e=dist>0||n?C3.from(u,c&&c.f&&!c.walker&&n<14?C3.turn(u,c.f.clone(),(Math.random()-.5)*1.4):C3.someTan(u),   // in front of it, so you see its face
    (dist||3)*(1+(n%10)*.06)+(dist?0:n*.7),w.R):u.clone();if(w.wetU(e)&&!(c&&c.wade&&n>14)||C3.solidAt(P,e,.8))continue;if(!(c&&c.cave)&&Math.abs(w.hU(e)-w.hU(u))>6)continue;q=e;}
  q=q||u.clone();if(f.act)endAct(f);f.snap=null;f.vx=f.vy=f.vz=0;f.stun=0;const h=w.terrOn?und?w.hFloorU(q):w.hU(q):0,S=sysState(f);
  if(p.w===world&&!S.space){const a=world.flatOf(q);world.setAnchor(a.x,a.z,true);f.x=world.A.x/K+W/2;f.y=world.A.z/K+H/2;f.z=0;}
  else{if(!S.space)sysEnter(f);S.path=null;S.V.set(0,0,0);S.P.copy(p.c).addScaledVector(q,w.R+h+.1);S.grounded=true;const t=sigToChart(S.P);f.x=t[0];f.y=t[1];f.z=t[2];
    if(p.w!==world){SYS.hoT=0;sysHandover(i,true);}else{world.setAnchor(pX(f.x),pZ(f.y),true);}
    S.space=false;S.well=i;f.x=world.A.x/K+W/2;f.y=world.A.z/K+H/2;f.z=0;}
  S.P=chartToSig(f.x,f.y,0);S.cx=f.x;S.cy=f.y;S.cz=0;S.V.set(0,0,0);f.lx=f.x;f.ly=f.y;f.tgP=null;f.trL=null;f.lpos=null;planetSolids=null;planetSightC=null;planetWrapped=true;f.cvR=f.cvU=und;sysCamCut();
  if(c){const a=world.flatOf(c.u);f.face=Math.atan2(a.z-pZ(f.y),a.x-pX(f.x));}camRecenterReq=true;sysPlace();}

// test the creature clips on the nearest one (no damage yet)
function wildTest(code){const you=wildYou(),p=WILD.pop;if(!you||!p)return;const c=p.nearest(you.P,you.u,40);if(!c){callout('NO CREATURE NEAR','Walk up to one (40 m)','#ff9a5a',1.2,true);return;}
  const ok=code==='Digit7'?p.attack(c,you.u):code==='Digit8'?p.hurt(c,you.u):p.kill(c);if(ok&&code==='Digit9')callout(c.k.name.toUpperCase(),'Down. It gets up in a little while','#e8ecfb',1.2,true);}
/* ---------------- panel */
function wildHud(dt,you){WILD.hudT-=dt;if(WILD.hudT>0)return;WILD.hudT=.25;const el=$('wild');if(!el)return;if(WILD.hide){el.innerHTML='<div class="wk"><kbd>`</kbd> panel</div>';return;}
  const p=WILD.pop,w=p.walker,W=Monsters3D.world(),hr=Monsters3D.hourAt(wildSec(),W),left=Math.max(0,wildWake0()-WILD.t),mm=Math.floor(left/60),ss=String(Math.floor(left%60)).padStart(2,'0');
  const row=(cls,n,s,d)=>'<li class="'+cls+'"><b>'+n+'</b><span>'+s+'</span><em>'+(d==null?'':Math.round(d)+' m')+'</em></li>',dist=c=>you&&you.P===c.P?Creatures3D.arc(you.u,c.u,c.P.w.R):null;
  let h='<h3>'+(you?you.P.name:'Between planets')+'<time>'+Monsters3D.clock(Math.floor(hr*12)/12)+(Monsters3D.daylight(hr)<.5?' night':' day')+'</time></h3>';
  if(w)h+='<div class="ww'+(w.state==='sleep'?'':' up')+'">'+(w.state==='sleep'?'<span>Worldwalker wakes in</span><b>'+mm+':'+ss+'</b>':w.state==='wake'?'<span>Worldwalker</span><b>is getting up</b>':'<span>Worldwalker</span><b>'+(dist(w)==null?'walks '+w.P.name:Math.round(dist(w))+' m away')+'</b>')+'</div>';
  if(you){const P=you.P,all=p.herds.filter(q=>q.P===P).map(q=>({q,d:dist(q.lead)}));h+='<ul>';
    all.filter(e=>!e.q.boss&&!e.q.cave).sort((a,b)=>a.d-b.d).slice(0,4).forEach(({q,d})=>{h+=row('',wildEsc(q.name),wildLv(q)+(wildNum(q)?' · '+wildNum(q):''),d);});
    all.filter(e=>e.q.boss&&!e.q.cave).slice(0,3).forEach(({q,d})=>{h+=row('semi',wildEsc(q.name),wildLv(q)+' · '+wildRank(q),d);});
    all.filter(e=>e.q.cave).slice(0,2).forEach(({q,d})=>{const k=P.i+'|'+q.kind;if(d<24&&(P.w.hNoCave?P.w.hNoCave(you.u)-P.w.hU(you.u)>1:true)||d<9)WILD.found[k]=1;h+=WILD.found[k]?row('cave',wildEsc(q.name),wildLv(q)+' · in the cave',d):row('cave','???','something lives in the cave',null);});
    if(!all.length)h+='<li><b>Nobody here right now</b><span></span><em></em></li>';h+='</ul>';}
  h+=wfHud();h+='<div class="wk"><kbd>N</kbd> next creatures '+(w?'<kbd>M</kbd> Worldwalker ':'')+(w&&w.state==='sleep'?'<kbd>0</kbd> wake it now ':'')+''+(SYS.pl.length>1?'<kbd>V</kbd> hold: leap to another planet ':'')+'<kbd>U</kbd> 2 hours later <kbd>`</kbd> hide<br>Nearest creature: <kbd>7</kbd> attack <kbd>8</kbd> hurt <kbd>9</kbd> die</div>';
  if(WILD.html!==h){WILD.html=h;el.innerHTML=h;}}
window.addEventListener('keydown',ev=>{if(!wild||!running||paused||ended||Menu.isOpen()||ev.repeat||ev.ctrlKey||ev.altKey||ev.metaKey)return;
  if(ev.code==='Digit7'||ev.code==='Digit8'||ev.code==='Digit9'){wildTest(ev.code);ev.preventDefault();return;}
  if(ev.code==='KeyN')wildGoNext();else if(ev.code==='KeyM')wildGoWalker();else if(ev.code==='Digit0')wildWake();else if(ev.code==='KeyU'){WILD.skip+=Monsters3D.world().day_min*60/12;WILD.hudT=0;}else if(ev.code==='Backquote'){WILD.hide=!WILD.hide;WILD.hudT=0;WILD.html='';}else return;ev.preventDefault();});
// ?wild=1 (Monster Studio 3D, Play): main.js calls this once the title is up
function wildFromUrl(){const q=new URLSearchParams(location.search);if(q.get('wild')!=='1')return;WILD.play={see:q.get('see')||'',place:+(q.get('place')||0),draft:false};const at=q.get('world')||'';
  if(q.get('draft')==='1')try{const o=JSON.parse(localStorage.getItem('pbMonsters3dPlay')||'null');if(o){WILD.play.saved=JSON.parse(JSON.stringify(Monsters3D.cfg));Monsters3D.set(o);WILD.play.draft=true;}}catch(e){console.warn(e);}
  wildBegin(at);}
