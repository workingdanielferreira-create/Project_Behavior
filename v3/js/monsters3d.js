'use strict';
/* Monsters 3D (Monster Studio 3D, Mr D 2026-12-26): what you decide about every creature, laid over its model facts.
   - Model facts (size of the .glb, clip speeds ...) = CREATURES (creaturecast.js + creaturelib.gen.js). Never written here.
   - Your settings = characters/monsters3d.json (format pb_monsters3d), only what differs from the defaults:
       {world: {...WORLD_DEF}, monsters: {<id>: {base, name, rank, size_m, level, hp, ..., spawns: [...]}}, edited: [<model>]}
     an id that is not in CREATURES = a monster of your own (`base` = the CREATURES id whose model it wears).
   - Defaults: rank from the model's role / boss flag, stats from the rank, spawns from WILD_PLANETS (so no file = the Wild
     world as it was). A creature on no planet has no spawns: it waits in the studio as "Not placed".
   - Worlds: '' = the Wild world (WILD_PLANETS); any other id = a planet you saved in World Studio 3D (its file name in
     characters/planets/ without .planet.json, all its planets). A spawn says `world: <id>` only when it is not the Wild
     world. The planets of WORLD_SET (worldset.js: the game's own hand-made planets) are three such files played as ONE
     world, each with all its own settings; who lives there by default is written in worldset.js. useWorld(id) = the one the studio shows / the game plays: planets(), forPlanet(), models() follow it.
   Read by the game (creatures3d.js Pop, wild.js, wildfight.js: damage, behaviour in a fight, XP) and by tools/monsterstudio3d.html.
   Plain script, global Monsters3D. Needs CREATURES + WILD_PLANETS; Regions only for areaOk. */
const Monsters3D=(function(){
const FORMAT='pb_monsters3d',copy=o=>JSON.parse(JSON.stringify(o)),num=(v,d)=>{v=v===null||v===''||typeof v==='boolean'?NaN:+v;return isFinite(v)?v:d;},lim=(v,a,b)=>Math.max(a,Math.min(b,v));
/* id, name, base stats at level 1 (your fighters have about 2,000 HP), levels, group size, leader */
const RANKS=[
  {id:'animal',name:'Animal',hp:120,attack:8,defence:0,xp:6,level:[1,5],herd:[4,8],leader:true,fight:'flee',aggro_m:0,attack_s:2.4,poise:0,lunge_pct:0,fury:false},
  {id:'mob',name:'Mob',hp:260,attack:22,defence:4,xp:12,level:[1,8],herd:[4,8],leader:true,fight:'hunt',aggro_m:10,attack_s:2.2,poise:0,lunge_pct:35,fury:false},
  {id:'monster',name:'Monster',hp:900,attack:55,defence:14,xp:45,level:[6,16],herd:[1,3],leader:false,fight:'hunt',aggro_m:16,attack_s:2.6,poise:1,lunge_pct:30,fury:false},
  {id:'leader',name:'Pack leader',hp:1400,attack:70,defence:18,xp:80,level:[8,18],herd:[1,1],leader:false,fight:'hunt',aggro_m:16,attack_s:2.6,poise:1,lunge_pct:45,fury:false},
  {id:'semiboss',name:'Semi-boss',hp:6000,attack:130,defence:35,xp:400,level:[18,22],herd:[1,1],leader:false,fight:'hunt',aggro_m:22,attack_s:3,poise:2,lunge_pct:25,fury:true},
  {id:'boss',name:'Boss',hp:14000,attack:200,defence:50,xp:1200,level:[28,32],herd:[1,1],leader:false,fight:'hunt',aggro_m:28,attack_s:3.2,poise:3,lunge_pct:20,fury:true},
  {id:'prop',name:'Scenery',hp:200,attack:0,defence:0,xp:0,level:[1,1],herd:[1,3],leader:false,fight:'never',aggro_m:0,attack_s:3,poise:0,lunge_pct:0,fury:false}];
const RANK=Object.fromEntries(RANKS.map(r=>[r.id,r])),isBoss=r=>r==='boss'||r==='semiboss';
const AREAS=[   // id, name, what it means
  ['any','Anywhere','Any flat, dry ground.'],['start','Near where you start','25 to 50 m from your first step.'],
  ['plains','Open plains','Low flat land away from trees.'],['forest','Among trees','Close to at least three trees.'],
  ['high','High ground','Mountain terraces and hilltops.'],['low','Valleys','Ground sunk below the plains.'],
  ['shore','Lake shores','Dry ground within 12 m of water.'],['water','In the water','Lakes, rivers and the sea. Creatures that swim stay in it.'],
  ['seabed','On the sea floor','Under water, walking on the bottom (swimmers: use Water).'],['town','Town','Between the houses.'],['farm','Farmland','Fields and fences.'],['swamp','Swamp','Reeds and mud.'],['desert','Desert','Dunes.'],
  ['cave','Inside a cave','Also the caves and tunnels you painted. They never leave it, and big ones shrink to fit.'],['spot','A spot you pick','Click the planet to place it.']];
const REGION={town:'urban',farm:'rural',swamp:'swamp',desert:'desert',cave:'cave'};
const TEMPERS=[['shy','Runs from you'],['bold','Stops and watches you'],['calm','Ignores you']];
// in a fight (wildfight.js). hunt: comes for you inside aggro_m; back: only once it or its group is hit; flee: runs when hit
const FIGHTS=[['hunt','Attacks you on sight'],['back','Fights back when hit'],['flee','Runs away when hit'],['never','Never fights']];
const POISES=[[0,'Flinches at every hit'],[1,'Shrugs off light hits'],[2,'Only heavy hits stagger it'],[3,'Only the biggest blows stagger it'],[4,'Never staggers']];
// fight_*: wildfight.js. tokens = how many attack you at once (the rest circle), leash_s = no hits either way this long = it goes home,
// social_m = group mates this close join in, xp_kills = kills of a same-level mob for a level, bench_xp_pct = XP your benched fighters get
const WORLD_DEF={seed:0,day_min:12,start_hour:9,night_dark_pct:55,tags:true,walker_on:true,walker_min:null,fight_on:true,tokens:2,leash_s:8,social_m:16,xp_kills:12,bench_xp_pct:50,xp_first_pct:100,xp_leader_pct:50,xp_secret_pct:100,xp_boss_pct:100};   // tokens 2 + bonus XP: Daniel 2026-12-27
const MAX_ALIVE=340,MAX_GROUPS=12;

let CFG={format:FORMAT,version:1,world:{},monsters:{},edited:[]};
/* read a file's object: unknown monsters' base must exist, broken values fall back to the default */
function parse(o){if(!o||typeof o!=='object'||(o.format&&o.format!==FORMAT))throw new Error('not a monsters3d.json file');
  const r={format:FORMAT,version:1,world:Object.assign({},o.world||{}),monsters:{},edited:Array.isArray(o.edited)?o.edited.filter(id=>CREATURES[id]):[]};
  for(const id in o.monsters||{}){const m=o.monsters[id];if(m&&typeof m==='object'&&!Array.isArray(m)&&/^[\w-]+$/.test(id)&&!(id in Object.prototype))r.monsters[id]=copy(m);}return r;}
function set(o){CFG=o?parse(o):{format:FORMAT,version:1,world:{},monsters:{},edited:[]};KIND={};return CFG;}
function world(){const w=Object.assign({},WORLD_DEF,CFG.world);w.seed=Math.round(lim(num(w.seed,0),0,2147483646));w.day_min=lim(num(w.day_min,12),1,240);w.start_hour=lim(num(w.start_hour,9),0,24)%24;
  w.night_dark_pct=lim(num(w.night_dark_pct,55),0,90);w.fight_on=w.fight_on!==false;w.tokens=Math.round(lim(num(w.tokens,2),1,12));for(const k of ['xp_first_pct','xp_leader_pct','xp_secret_pct','xp_boss_pct'])w[k]=lim(num(w[k],WORLD_DEF[k]),0,1000);w.leash_s=lim(num(w.leash_s,8),2,120);w.social_m=lim(num(w.social_m,16),0,80);w.xp_kills=lim(num(w.xp_kills,12),1,200);w.bench_xp_pct=lim(num(w.bench_xp_pct,50),0,100);w.walker_min=w.walker_min==null?null:lim(num(w.walker_min,10),0,120);return w;}

/* ---------------- your own worlds: [{id, name, n (planets), cfg}] */
let WORLDS=[],WID='';const okWorld=id=>/^[^\\/<>"]{1,90}$/.test(id)&&!id.startsWith('.');
const SET=typeof WORLD_SET!=='undefined'?WORLD_SET:null,HOME_WORLD=SET?SET.id:'',archived=id=>!!SET&&(!id||SET.archived.includes(id));
// planet k of the set, from its own file: what was painted on "planet 1" of the file is on planet k + 1 of the world
function setPlanet(cfg,k){const o=World3D.merge(cfg);if(k){const p='p'+(k+1);o.paint=o.paint.p1?{[p]:o.paint.p1}:{};o.ranges=o.ranges&&o.ranges.p1?{[p]:o.ranges.p1}:{};}Object.assign(o.system,{enabled:true,planets:SET.planets.length});return o;}
// all three files there: they become one world, first in the list, and are not listed on their own
function joinSet(L){if(!SET)return L;const P=SET.planets.map(p=>L.find(w=>w.id===p.id));if(P.some(p=>!p))return L;const cfgs=joinSet.k&&joinSet.k.every((c,k)=>c===P[k].cfg)?joinSet.v:P.map((w,k)=>setPlanet(w.cfg,k));joinSet.k=P.map(w=>w.cfg);joinSet.v=cfgs;
  return [{id:SET.id,name:SET.name,n:cfgs.length,cfg:cfgs[0],cfgs,names:SET.planets.map(p=>p.name),set:true}].concat(L.filter(w=>!P.includes(w)));}
const setWorlds=L=>{WORLDS=joinSet(L.filter(w=>w&&okWorld(w.id)));},useWorld=id=>{WID=id&&WORLDS.some(w=>w.id===id)?id:'';return WID;},worldOf=s=>s.world||'';
const planetN=cfg=>cfg&&cfg.system&&cfg.system.enabled?Math.round(lim(num(cfg.system.planets,1),1,3)):1;
const planetsOf=id=>{if(!id)return WILD_PLANETS;const w=WORLDS.find(w=>w.id===id);return Array.from({length:w?w.n||1:SET&&id===SET.id?SET.planets.length:1},(_,i)=>({name:SET&&id===SET.id?SET.planets[i].name:'Planet '+(i+1)}));},planets=()=>planetsOf(WID);
const worldName=id=>{if(!id)return 'Wild world';if(SET&&id===SET.id)return SET.name;const w=WORLDS.find(w=>w.id===id);return w?w.name:id.replace(/_/g,' ')+' (not found)';};
// a saved planet file's text -> {id, name, n, cfg}, null = not one
function readWorld(file,txt){let j;try{j=JSON.parse(txt);}catch(e){return null;}if(!j||!j.cfg||typeof j.cfg!=='object')return null;const id=file.replace(/\.planet\.json$/i,'');if(!okWorld(id))return null;
  const cfg=World3D.merge(j.cfg);if(!cfg.planet.seed){let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))%2147483647;cfg.planet.seed=h||1;}   // no seed: always the same one, so what you place stays where it is
  return {id,name:String(j.name||id.replace(/_/g,' ')).slice(0,60),n:planetN(cfg),cfg};}
// the *.planet.json files of a folder page (the browser's own listing of characters/planets/)
function listed(html){const S=new Set();for(const m of String(html).matchAll(/addRow\(("(?:[^"\\]|\\.)*")/g))try{S.add(JSON.parse(m[1]));}catch(e){}for(const m of String(html).matchAll(/href="([^"?#]+)"/g))try{S.add(decodeURIComponent(m[1]).split('/').pop());}catch(e){}return [...S].filter(f=>/\.planet\.json$/i.test(f)).sort();}
/* planet k (0..) of a world of yours, as the battles build it (space3d.js sysBuild): what World3D.World needs */
function ownPlanet(cfg,k){const W0=WORLDS.find(w=>w.cfgs&&w.cfgs[k]===cfg);if(W0)return {seed:cfg.planet.seed||1,planet:k+1,sat:k>0,radius:cfg.planet.radius_m,look:(cfg.planet.looks||[])[0],theme:cfg.kits.planet1};   // a planet of the set: all its own
  const s0=cfg.planet.seed||1,sd=k?(s0+7919*k)%2147483647||k:s0;if(!k)return {seed:sd,planet:1};
  const C=cfg.system||{},R0=World3D.rollCfg(cfg,1,s0).planet.radius_m,own=World3D.rangeOf(cfg,k+1,'planet','radius_m',true)?World3D.rollCfg(cfg,k+1,sd).planet.radius_m:0;
  const looks=cfg.planet.looks&&cfg.planet.looks.length?cfg.planet.looks:World3D.LOOKS,rng=World3D.rngOf(s0),used=[looks[(rng()*looks.length)|0]];let look=null;
  for(let i=1;i<=k;i++){const free=looks.filter(l=>!used.includes(l));look=(free.length?free:looks)[(s0*(i+3))%(free.length||looks.length)];used.push(look);}
  const KC=cfg.kits||{};return {seed:sd,planet:k+1,sat:true,radius:own>0?own:R0*(1+(k===1?.8:-.6)*(C.size_mix_pct||0)/100),look,theme:KC['planet'+(k+1)],usedThemes:['planet1','planet2'].slice(0,k).map(q=>KC[q])};}

/* the settings of planet i of world id: its own in the set, the world's otherwise */
const worldCfg=(id,i)=>{const w=WORLDS.find(w=>w.id===id);return w?w.cfgs?w.cfgs[i]||w.cfgs[0]:w.cfg:null;};
/* who lives in the set without a file (worldset.js) */
const setSpawns=id=>{const L=[];if(SET)SET.planets.forEach((P,i)=>((P.cast||{})[id]||[]).forEach(s=>L.push(spawn(Object.assign({world:SET.id,planet:i},s)))));return L;};
/* the planets a creature lives on without a file (WILD_PLANETS) */
function castSpawns(id){const L=[];WILD_PLANETS.forEach((P,i)=>{P.herds.forEach(([k,n])=>{if(k===id)L.push(spawn({planet:i,groups:n}));});if(P.semi===id)L.push(spawn({planet:i}));if(P.cave===id)L.push(spawn({planet:i,area:'cave'}));});return L;}
function spawn(s){s=s||{};const h=Array.isArray(s.hours)?s.hours:[0,24],a=AREAS.some(q=>q[0]===s.area)?s.area:'any',u=Array.isArray(s.u)&&s.u.length===3?s.u.map(v=>num(v,0)):null,l=u?Math.hypot(...u):0;
  const w=typeof s.world==='string'&&okWorld(s.world)?{world:s.world}:{};
  return Object.assign(w,{planet:lim(Math.round(num(s.planet,0)),0,WILD_PLANETS.length-1),area:a,groups:Math.round(lim(num(s.groups,1),0,MAX_GROUPS)),hours:[lim(num(h[0],0),0,24),lim(num(h[1],24),0,24)],
    after_min:lim(num(s.after_min,0),0,240),until_min:s.until_min==null?null:lim(num(s.until_min,0),0,480),levels_add:Math.round(lim(num(s.levels_add,0),-99,99)),u:l>1e-6?u.map(v=>+(v/l).toFixed(5)):null,r_m:lim(num(s.r_m,18),4,80)},s.near&&l>1e-6&&a!=='spot'?{near:true}:{});}   // near: only the part of that area within r_m of u (one lake, one town, one cave)
function rankOf(k){const r=k.role;return RANK[r]?r:r==='plant'?'prop':k.boss?'semiboss':k.shy?'animal':'mob';}
const ids=()=>[...new Set([...Object.keys(CREATURES),...Object.keys(CFG.monsters).filter(id=>CREATURES[CFG.monsters[id].base])])];
const modelOf=id=>CREATURES[id]?id:(CFG.monsters[id]||{}).base;
/* the monster with nothing changed (what "reset" goes back to) */
function defaults(id){const model=modelOf(id),k=CREATURES[model];if(!k)return null;const wildS=CREATURES[id]?castSpawns(id):[],spawns=wildS.concat(setSpawns(id)),cave=wildS.some(s=>s.area==='cave');
  let rank=rankOf(k);if(cave&&!k.role)rank='boss';return ranked({id,model,custom:!CREATURES[id],on:true,name:k.name,size_m:k.size,temper:k.shy?'shy':k.bold?'bold':'calm',notice_m:k.shy||k.bold||12,
    speed_pct:100,stay:rank==='prop',secret:cave&&!isBoss(rank),crit_pct:5,grow_pct:8,size_level_pct:0,leader_levels:3,leader_size_pct:145,notes:'',spawns},rank,k.tris);}
// tris: a very detailed model comes in smaller groups (a whole group stays under about 40,000 triangles)
function ranked(m,rank,tris){const R=RANK[rank];m.rank=rank;m.level=R.level.slice();const most=Math.max(1,Math.floor(40000/(tris||(CREATURES[m.model]||{}).tris||1)));m.herd=R.herd.map(n=>Math.min(n,most));m.leader=R.leader&&most>1;m.roam_m=isBoss(rank)?95:42;m.knockback_pct=isBoss(rank)?10:100;m.respawn_s=rank==='boss'?600:rank==='semiboss'?300:60;for(const s of ['hp','attack','defence','xp','fight','aggro_m','attack_s','poise','lunge_pct','fury'])m[s]=R[s];return m;}
const LIMITS={lunge_pct:[0,100],aggro_m:[0,80],attack_s:[.4,20],poise:[0,4],size_m:[.1,40],notice_m:[0,80],speed_pct:[10,400],respawn_s:[0,7200],crit_pct:[0,100],knockback_pct:[0,300],grow_pct:[0,100],size_level_pct:[0,20],leader_levels:[0,50],leader_size_pct:[50,400],roam_m:[3,200],hp:[1,9999999],attack:[0,999999],defence:[0,999999],xp:[0,999999]};
/* the monster as the game uses it: defaults + the file */
function get(id){const D=defaults(id);if(!D)return null;const f=CFG.monsters[id]||{};const m=Object.assign({},D);
  if(RANK[f.rank]&&f.rank!==D.rank)ranked(m,f.rank);
  for(const k in LIMITS)if(f[k]!=null)m[k]=lim(num(f[k],m[k]),LIMITS[k][0],LIMITS[k][1]);
  for(const k of ['on','leader','stay','fury','secret'])if(typeof f[k]==='boolean')m[k]=f[k];
  if(typeof f.name==='string'&&f.name.trim())m.name=f.name.trim().slice(0,40);if(typeof f.notes==='string')m.notes=f.notes;if(TEMPERS.some(t=>t[0]===f.temper))m.temper=f.temper;if(FIGHTS.some(t=>t[0]===f.fight))m.fight=f.fight;m.poise=Math.round(m.poise);
  const pair=(v,d,a,b)=>{if(!Array.isArray(v))return d;const x=Math.round(lim(num(v[0],d[0]),a,b)),y=Math.round(lim(num(v[1],d[1]),a,b));return [Math.min(x,y),Math.max(x,y)];};
  m.level=pair(f.level,m.level,1,100);m.herd=pair(f.herd,m.herd,1,20);
  if(Array.isArray(f.spawns)){m.spawns=f.spawns.filter(s=>s&&typeof s==='object').map(spawn);if(SET&&f.set!==SET.id)m.spawns=m.spawns.filter(s=>worldOf(s)!==SET.id).concat(setSpawns(id));}return m;}   // places saved before the set existed: its planets are added to them
/* only what differs from the defaults goes in the file */
function put(id,m){const D=defaults(id)||{},base=CREATURES[id]?{}:{base:m.model||modelOf(id)},d0=ranked(Object.assign({},D),RANK[m.rank]?m.rank:D.rank),o=base;
  if(m.rank!==D.rank)o.rank=m.rank;for(const k of [...Object.keys(LIMITS),'on','leader','stay','fury','secret','name','notes','temper','fight','level','herd','spawns'])if(JSON.stringify(m[k])!==JSON.stringify(d0[k]))o[k]=copy(m[k]);if(SET&&o.spawns)o.set=SET.id;
  if(Object.keys(o).length)CFG.monsters[id]=o;else delete CFG.monsters[id];KIND={};}
/* the CREATURES entry a body uses: the model's facts with your size, pace, temper and name */
let KIND={};
function kind(id){if(KIND[id])return KIND[id];const m=get(id);if(!m)return null;const k=Object.assign({},CREATURES[m.model]);
  Object.assign(k,{name:m.name,size:m.size_m,pace:(k.pace||1)*m.speed_pct/100,boss:isBoss(m.rank),shy:0,bold:0,stay:m.stay});if(m.temper!=='calm')k[m.temper]=m.notice_m;return KIND[id]=k;}
// defence stays as set at every level (Daniel 2026-12-27): if it grew too, a same-level fight would get longer as you level
const stat=(m,key,level)=>Math.round(m[key]*(1+(key==='xp'||key==='hp'||key==='attack'?m.grow_pct/100*(level-1):0)));
const sizeAt=(m,level)=>Math.max(.1,m.size_m*Math.max(.2,1+m.size_level_pct/100*(level-m.level[0])));

/* the settings of the Wild world's planets (WILD_PLANETS over the fight's world settings `base`). Game + studio build the
   same planets from it: planet i's seed = (seed + 7919 i), see space3d.js sysBuild */
function planetCfgs(base,scale,seed){base=copy(base);base.ranges={};base.paint={};
  return WILD_PLANETS.map(D=>{const o=applyPlanetPreset(base,PLANET_PRESETS.find(p=>p.id===D.preset));for(const s in D.cfg)o[s]=Object.assign({},o[s]||{},D.cfg[s]);
    o.planet.radius_m=Math.round(D.r*(scale||1));o.planet.seed=seed==null?world().seed:seed;o.planet.enabled=true;o.kits.enabled=base.kits.enabled;
    // the settings of the fight's world that are about you, not the place, stay yours
    o.gravity=Object.assign({},base.gravity);o.system=Object.assign({},base.system,{enabled:true,planets:3,gap_m:Math.max(90,base.system.gap_m)});
    const m=World3D.merge(o);m.ranges={};m.paint={};return m;});}
// models whose moves you changed in Rig Forge 3D: the game reads characters/monsters/<model>.glb instead of the original
const edited=id=>CFG.edited.includes(id);

/* ---------------- time */
const hourAt=(sec,W)=>{W=W||world();return ((W.start_hour+sec/60/W.day_min*24)%24+24)%24;};
function inHours(h,[a,b]){if(a===b||(a===0&&b===24))return true;return a<b?h>=a&&h<b:h>=a||h<b;}
const openNow=(s,sec,W)=>sec>=s.after_min*60&&(s.until_min==null||sec<s.until_min*60)&&inHours(hourAt(sec,W),s.hours);
const clock=h=>{const t=Math.round(h*60)%1440;return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');};
// 1 = full day, 0 = deep night (dawn 5-7, dusk 18-20)
const daylight=h=>{const e=x=>x*x*(3-2*x);return h<5||h>=20?0:h<7?e((h-5)/2):h<18?1:1-e((h-18)/2);};

/* ---------------- places: does this planet have the area, is u in it */
const treesOf=w=>w._mTrees&&w._mTreesN===w.items.length?w._mTrees:(w._mTreesN=w.items.length,w._mTrees=w.items.filter(i=>i.kind==='tree'));
/* painted tunnels and caverns (cave3d.js): the roofed spots something can live in: {c, rad (how far it roams), cap (tallest
   that fits), wet, painted}. Cached until the tunnels change */
function tunnels(w){const L=w.cvN?w.cvPts||[]:[];if(w._mTun&&w._mTunN===L)return w._mTun;w._mTunN=L;const o=[];for(const p of L){const I=w.caveU(p.u);if(!I||!I.roofed)continue;const room=I.vault-I.floor;if(room<1.2)continue;const k=w._cvMode;w._cvMode=1;const wet=w.wetU(p.u);w._cvMode=k;o.push({c:p.u.clone(),rad:24,cap:Math.max(.5,Math.min(p.r*.55,room*.7)),hov:Math.max(.2,room*.3),wet,painted:true});}return w._mTun=o;}
const regionsOf=(w,area)=>(w.regions||[]).filter(g=>g.type===REGION[area]);
function hasArea(w,area){if(area==='cave'&&tunnels(w).length)return true;if(REGION[area])return regionsOf(w,area).length>0;if(area==='water'||area==='shore'||area==='seabed')return !!(w.waterOn&&w.waters&&w.waters.length);if(area==='forest')return treesOf(w).length>=3;if(area==='high'||area==='low')return !!w.terrOn;return true;}
const arcM=(a,b,R)=>Math.acos(Math.max(-1,Math.min(1,a.dot(b))))*R;
const highFrom=w=>Math.max(2.5,Math.min(8,(w.tMax||8)*.3));
function areaOk(w,u,s){const R=w.R,a=s.area;if(s.near&&arcM(u,new THREE.Vector3(...s.u),R)>s.r_m)return false;if(a==='cave'&&w.cvN){const I=w.caveU(u);if(I&&I.roofed)return true;}if(REGION[a])return regionsOf(w,a).some(g=>Regions.inside(w,g,u,-1));
  if(a==='spot')return !!s.u&&arcM(u,new THREE.Vector3(...s.u),R)<=s.r_m;if(a==='start'){const d=Math.acos(Math.max(-1,Math.min(1,u.y)))*R;return d>25&&d<50;}
  if(a==='water'||a==='seabed')return w.wetU(u);if(a==='high')return w.hU(u)>=highFrom(w);if(a==='low')return w.hU(u)<=-1.5&&!w.wetU(u);
  if(a==='plains')return Math.abs(w.hU(u))<2.5&&!treesOf(w).some(t=>arcM(t.u,u,R)<9);
  if(a==='forest'){let n=0;for(const t of treesOf(w))if(arcM(t.u,u,R)<14&&++n>=3)return true;return false;}
  if(a==='shore'){if(w.wetU(u))return false;const x=new THREE.Vector3(Math.abs(u.y)<.9?0:1,Math.abs(u.y)<.9?1:0,0).cross(u).normalize(),y=new THREE.Vector3().crossVectors(u,x);
    for(const d of [6,12])for(let i=0;i<8;i++)if(w.wetU(u.clone().addScaledVector(x,Math.cos(i*Math.PI/4)*d/R).addScaledVector(y,Math.sin(i*Math.PI/4)*d/R).normalize()))return true;return false;}
  return true;}
// where to look first for a small area: its middle + radius (null = the whole planet)
function areaHint(w,s){if(s.area==='spot'||s.near)return s.u?{c:new THREE.Vector3(...s.u),r:s.r_m}:null;if(s.area==='start')return {c:new THREE.Vector3(0,1,0),r:50};
  const L=REGION[s.area]?regionsOf(w,s.area):[];if(L.length){const g=L[(Math.random()*L.length)|0];return {c:g.c,r:(g.rad||12)*1.05};}return null;}

/* everything that should live on planet i: [{id, m, s}] */
function forPlanet(i){const L=[];for(const id of ids()){const m=get(id);if(!m||!m.on)continue;m.spawns.forEach((s,n)=>{if(worldOf(s)===WID&&s.planet===i&&s.groups>0)L.push({id,m,s,n});});}
  return L.sort((a,b)=>isBoss(b.m.rank)-isBoss(a.m.rank));}   // bosses pick their ground first
const models=()=>{const S=new Set();planets().forEach((P,i)=>forPlanet(i).forEach(e=>{S.add(e.m.model);const l=CREATURES[e.m.model].lead;if(l&&e.m.leader)S.add(l);}));return [...S];};
/* a first guess for a creature nobody placed: planet + area from its themes and rank. Water = Overgrowth: it is the planet with open water, Heartland's lakes are dry */
const HOME={ruins:[2,'any'],meadow:[0,'plains'],village:[0,'town'],tech:[0,'town'],night:[2,'any'],fire:[2,'any'],lava:[2,'any'],undead:[2,'any'],demon:[2,'any'],desert:[2,'plains'],dark:[2,'any'],rock:[2,'high'],dragon:[2,'high'],jungle:[1,'forest'],swamp:[1,'swamp'],poison:[1,'swamp'],insect:[1,'forest'],reptile:[1,'low'],prehistoric:[1,'plains'],dinosaur:[1,'plains'],plant:[1,'forest'],
  sea:[1,'water'],water:[1,'water'],ice:[0,'high'],snow:[0,'high'],mountain:[0,'high'],forest:[0,'forest'],cave:[0,'cave'],farm:[0,'farm'],town:[0,'town'],robot:[0,'town'],sky:[0,'high'],plains:[0,'plains'],grass:[0,'plains']};
// In a world of yours (w = its planet `at`, built): the ground that suits it if that planet has it, else anywhere
function suggest(id,w,at){const m=get(id),k=CREATURES[m.model];let h=null;for(const t of k.themes||[])if(HOME[t]&&(!WID||HOME[t][1]==='any'||w&&hasArea(w,HOME[t][1]))){h=HOME[t];break;}
  if(k.swim)h=[1,'water'];if(!h)h=[m.rank==='animal'?0:isBoss(m.rank)?2:1,isBoss(m.rank)?'high':'any'];if(h[1]==='water'&&!k.swim&&!k.hover)h=[h[0],'shore'];if(WID)h=[at||0,h[1]!=='any'&&!k.swim&&!(w&&hasArea(w,h[1]))?'any':h[1]];
  return spawn({world:WID,planet:h[0],area:h[1],groups:m.rank==='mob'||m.rank==='animal'?2:1,hours:(k.themes||[]).some(t=>t==='undead'||t==='dark'||t==='night')&&!isBoss(m.rank)?[19,6]:[0,24]});}
return {FORMAT,RANKS,RANK,AREAS,REGION,TEMPERS,FIGHTS,POISES,WORLD_DEF,LIMITS,MAX_ALIVE,MAX_GROUPS,get cfg(){return CFG;},parse,set,world,ids,modelOf,defaults,get,put,ranked,kind,stat,sizeAt,spawn,isBoss,planetCfgs,edited,hourAt,openNow,inHours,clock,daylight,hasArea,areaOk,areaHint,forPlanet,models,suggest,arcM,tunnels,setWorlds,HOME_WORLD,archived,worldCfg,useWorld,worldOf,worldName,planets,planetsOf,readWorld,listed,ownPlanet,get worlds(){return WORLDS;},get worldId(){return WID;}};
})();
if(typeof window!=='undefined'){window.Monsters3D=Monsters3D;if(window.PB3_MONSTERS)try{Monsters3D.set(window.PB3_MONSTERS);}catch(e){console.warn('monsters3d.json: '+e.message);}}
