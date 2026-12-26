'use strict';
/* 3D weapon editor shapes (Rig Forge 3D "Weapons", Daniel 2026-11-22; the original Rig Forge's weapon editor in 3D).
   A character's .glb scene extras pb_body.weapons = {R: cfg, L: cfg}; cfg = true / false (old files: the body's own
   blade shown or not) or {on, shape, len, w, thick, curve, tip, guard, handle, grip, roll} (metres / degrees). A cfg
   with a shape builds that weapon from code as a child of the hand's Weapon_R / Weapon_L bone (pointing along the
   bone's rest Weapon -> WeaponTip line, grip slides it along that line, roll turns it about it) and hides the body's
   skinned blade on that hand. Used by V3 (glbody.js glbBuild) and Rig Forge 3D (preview + save). */
const PBW_SHAPES={
  sword:     {len:1.00,w:.055,thick:.012,curve:0,   tip:.14,single:false,guard:.18,handle:.20},
  katana:    {len:1.02,w:.034,thick:.010,curve:.07, tip:.08,single:true, guard:.08,handle:.26},
  dagger:    {len:.36, w:.045,thick:.010,curve:0,   tip:.30,single:false,guard:.10,handle:.11},
  greatsword:{len:1.40,w:.10, thick:.018,curve:0,   tip:.12,single:false,guard:.30,handle:.34},
  rapier:    {len:1.05,w:.018,thick:.010,curve:0,   tip:.20,single:false,guard:.14,handle:.16},
  cleaver:   {len:.72, w:.13, thick:.014,curve:0,   tip:0,  single:true, guard:.06,handle:.18},
  /* pistol (Daniel 2026-11-22): len = barrel / slide length, w = slide height, thick = slide width, handle = grip
     length, guard = trigger guard size, curve = grip rake; tip unused. The grip lies along the weapon line (in the
     fist), the barrel points out the edge side (+X) from the top of the grip: roll turns it to the finger side. */
  pistol:    {len:.19, w:.034,thick:.026,curve:.18, tip:0,  single:true, guard:.045,handle:.10},
  /* mesh (Daniel 2026-11-25, Oathkeeper & Oblivion on hooded_blades): a modelled weapon, characters/weapons3d/<mesh>.glb
     (credits in characters/weapons3d/CREDITS.md), already in the weapon frame (origin = middle of the grip, +Y = to
     the tip, +X = edge / teeth side). cfg.mesh = its id; len = grip -> tip length in m (0 = as modelled); grip / roll
     as for the other shapes; the rest unused. Keeps its own texture, drawn toon + ink like the rest. */
  mesh:      {len:0,   w:0,   thick:0,   curve:0,   tip:0,  single:false,guard:0,  handle:0}};
const PBW_KEYS=['len','w','thick','curve','tip','guard','handle'];
/* Modelled weapon catalogue (Daniel 2026-12-13, the basic weapon set; v3/tools/weapons_import.py, credits in
   characters/weapons3d/CREDITS.md). id -> name (lists), kind (group in the lists), hands (one / two / off = off-hand),
   hand (R / L: the hand it is meant for), ax (its length axis: y = grip -> tip, x = guns / crossbow: out the barrel),
   and its OWN starting settings, used when it is picked in Rig Forge 3D and as the defaults of a cfg that leaves them
   out: len (overall length in m along ax, 0 = as modelled), grip, roll, the mesh-only settings below, and parts = its
   own part settings (Daniel 2026-12-13 "variations of length ... each weapon its own configurations"): each part
   {k: key in cfg.parts, l: label, r: [[a, b], ...] ranges (m) along its axis (ax, else the model's), len: stretches
   that stretch along the axis (the fist stays put: everything past it moves out), wid: the axes it widens inside the
   ranges (soft edges), c: [x, y, z] centre it widens about}. cfg.parts[k] = multiplier (1 = as modelled).
   note = what its settings do on this weapon (shown in Rig Forge 3D). A mesh not listed here (a new file dropped in
   weapons3d/) still works with the plain defaults and its file name. */
const pbwPL=(k,l,r,o)=>Object.assign({k,l,r:typeof r[0]==='number'?[r]:r,len:1},o||{});
const pbwPW=(k,l,r,wid,o)=>Object.assign({k,l,r:typeof r[0]==='number'?[r]:r,wid},o||{});
const pbwPS=(k,l,r,wid,o)=>Object.assign({k,l,r:typeof r[0]==='number'?[r]:r,len:1,wid},o||{});
/* the usual sets: swords (handle / guard / blade), hafted heads (haft / head), guns along x (stock / body / barrel) */
const pbwSword=(h,g,b)=>[pbwPL('handle_len','Handle length',h)].concat(g?[pbwPW('guard_size','Guard size',g,'xz')]:[],
  [pbwPL('blade_len','Blade length',b),pbwPW('blade_wid','Blade width',b,'x'),pbwPW('blade_thick','Blade thickness',b,'z')]);
const pbwHaft=(h,hd,nm)=>[pbwPL('haft_len','Haft length',h),pbwPW('haft_thick','Haft thickness',h,'xz'),
  pbwPL('head_len',(nm||'Head')+' height',hd),pbwPW('head_reach',(nm||'Head')+' reach',hd,'x'),pbwPW('head_thick',(nm||'Head')+' thickness',hd,'z')];
const pbwGun=(st,bd,br,cy)=>(st?[pbwPL('stock_len','Stock length',st)]:[]).concat([pbwPL('body_len','Body length',bd),
  pbwPL('barrel_len','Barrel length',br),pbwPW('barrel_thick','Barrel thickness',[br[0]+.02,br[1]+.05],'yz',{c:[0,cy,0]})]);
const PBW_MODELS={
  dragonslayer:    {name:'Dragonslayer (giant slab)', kind:'Swords', hands:'two', hand:'R',grip:0,    roll:0,  note:'The huge sword of the Berserk armour, 2.7 m of blade. Size makes it smaller.',
                    parts:pbwSword([-0.21,0.22],null,[0.22,2.75])},
  kk_sword:        {name:'Sword (low-poly)',         kind:'Swords', hands:'one', hand:'R',grip:0,    roll:0,  note:'Arming sword. Bulk widens the blade; Tilt leans it in the swing plane.',
                    parts:pbwSword([-0.25,0.05],[0.05,0.18],[0.18,0.94])},
  kk_greatsword:   {name:'Greatsword (low-poly)',    kind:'Swords', hands:'two', hand:'R',grip:0,    roll:0,  note:'Two-handed. Grip slides it up so the second hand fits on the long handle.',
                    parts:pbwSword([-0.28,0.08],[0.08,0.32],[0.32,1.35])},
  q_claymore:      {name:'Claymore (low-poly)',      kind:'Swords', hands:'two', hand:'R',grip:0,    roll:0,  note:'Long two-handed sword with a wide cross guard.',
                    parts:pbwSword([-0.12,0.25],[0.25,0.40],[0.40,1.35])},
  ph_katana:       {name:'Katana (detailed)',        kind:'Swords', hands:'two', hand:'R',grip:0,    roll:0,  note:'Curved single edge on the weapon edge side (+X). Roll 180 flips the edge.',
                    parts:pbwSword([-0.14,0.16],[0.16,0.20],[0.20,0.89])},
  oga_double_sword:{name:'Double sword (twin-edged)',kind:'Swords', hands:'one', hand:'R',grip:0,    roll:0,  note:'Two blades side by side from one guard.',
                    parts:pbwSword([-0.08,0.10],[0.10,0.13],[0.13,0.99])},
  kk_dagger:       {name:'Dagger (low-poly)',        kind:'Swords', hands:'one', hand:'R',grip:0,    roll:0,  note:'Short blade. Roll 180 + Tilt 180 holds it reverse-grip.',
                    parts:pbwSword([-0.11,0.10],null,[0.10,0.44])},
  oga_double_blade:{name:'Double-bladed sword',      kind:'Polearms', hands:'two', hand:'R',grip:0,  roll:0,  note:'A blade out of each end of one long hilt, held in the middle. Both blades follow the blade settings.',
                    parts:[pbwPL('hilt_len','Hilt length',[-0.32,0.32]),pbwPW('guard_size','Guard size',[[0.31,0.38],[-0.38,-0.31]],'xz'),
                      pbwPL('blade_len','Blade length',[[0.37,1.2],[-1.2,-0.37]]),pbwPW('blade_wid','Blade width',[[0.37,1.2],[-1.2,-0.37]],'x'),
                      pbwPW('blade_thick','Blade thickness',[[0.37,1.2],[-1.2,-0.37]],'z')]},
  q_spear:         {name:'Spear (low-poly)',         kind:'Polearms', hands:'two', hand:'R',grip:0,  roll:0,  note:'Held a third of the way up the shaft. Grip moves the hold.',
                    parts:[pbwPL('shaft_len','Shaft length',[-0.74,1.0]),pbwPW('shaft_thick','Shaft thickness',[-0.74,1.0],'xz'),
                      pbwPL('head_len','Head length',[1.0,1.52]),pbwPW('head_wid','Head width',[1.0,1.52],'x')]},
  gen_lance:       {name:'Lance (knight\'s)',        kind:'Polearms', hands:'one', hand:'R',grip:0,  roll:0,  note:'Jousting lance: the fist sits in the grip just behind the round hand guard.',
                    parts:[pbwPL('grip_len','Grip length',[-0.23,0.12]),pbwPW('guard_size','Hand guard size',[0.12,0.44],'xz'),
                      pbwPL('cone_len','Lance length',[0.44,2.43]),pbwPW('cone_thick','Lance thickness',[0.44,2.43],'xz')]},
  q_scythe:        {name:'Scythe (low-poly)',        kind:'Polearms', hands:'two', hand:'R',grip:0,  roll:0,  note:'Blade sweeps out the edge side (+X) from the top of the snath.',
                    parts:[pbwPL('snath_len','Snath length',[-0.73,0.5]),pbwPW('snath_thick','Snath thickness',[-0.73,0.45],'xz'),
                      pbwPW('blade_reach','Blade reach',[0.5,0.96],'x'),pbwPL('blade_len','Blade height',[0.5,0.96]),pbwPW('blade_thick','Blade thickness',[0.5,0.96],'z')]},
  kk_axe:          {name:'Axe (low-poly)',           kind:'Axes & blunt', hands:'one', hand:'R',grip:-0.06,roll:0,  note:'Head on the edge side (+X). Grip slides the fist toward the butt for a longer swing.',
                    parts:pbwHaft([-0.21,0.17],[0.17,0.74])},
  kk_great_axe:    {name:'Great axe (low-poly)',     kind:'Axes & blunt', hands:'two', hand:'R',grip:-0.1, roll:0,  note:'Double head. Two-handed: grip low on the haft.',
                    parts:pbwHaft([-0.37,0.30],[0.30,1.07])},
  q_double_axe:    {name:'Double axe (low-poly)',    kind:'Axes & blunt', hands:'two', hand:'R',grip:0,    roll:0,  note:'Two crescent heads, one each side.',
                    parts:pbwHaft([-0.36,0.45],[0.45,1.06])},
  ph_mace:         {name:'Mace (detailed)',          kind:'Axes & blunt', hands:'one', hand:'R',grip:0,    roll:0,  note:'Flanged head. Bulk thickens the whole mace.',
                    parts:[pbwPL('handle_len','Handle length',[-0.13,0.15]),pbwPL('shaft_len','Shaft length',[0.15,0.45]),
                      pbwPS('head_size','Head size',[0.45,0.68],'xz'),pbwPW('head_wid','Flange spread',[0.45,0.68],'xz')]},
  ph_war_hammer:   {name:'War hammer (detailed)',    kind:'Axes & blunt', hands:'one', hand:'R',grip:0,    roll:0,  note:'Hammer face on the edge side (+X), spike on the back. Roll 180 swings with the spike.',
                    parts:pbwHaft([-0.21,0.55],[0.55,0.74])},
  q_double_hammer: {name:'Great hammer (low-poly)',  kind:'Axes & blunt', hands:'two', hand:'R',grip:0,    roll:0,  note:'Two-faced hammer head across the haft.',
                    parts:pbwHaft([-0.28,0.62],[0.62,0.88])},
  kk_staff:        {name:'Staff (low-poly)',         kind:'Staves & ranged', hands:'two', hand:'R',grip:0,    roll:0,  note:'Held mid-shaft. Grip moves the hold toward either end.',
                    parts:[pbwPL('shaft_len','Shaft length',[-0.73,0.43]),pbwPW('shaft_thick','Shaft thickness',[-0.73,0.40],'xz'),
                      pbwPS('head_size','Head size',[0.43,1.01],'xz'),pbwPW('head_wid','Head width',[0.43,1.01],'xz')]},
  kk_wand:         {name:'Wand (low-poly)',          kind:'Staves & ranged', hands:'one', hand:'R',grip:0,    roll:0,  note:'Short focus. Tip = where wand FX should start (anchor wtip).',
                    parts:[pbwPL('handle_len','Handle length',[-0.16,0.10]),pbwPL('tip_len','Tip length',[0.10,0.40]),pbwPS('tip_size','Tip size',[0.25,0.40],'xz')]},
  q_bow:           {name:'Bow (low-poly)',           kind:'Staves & ranged', hands:'one', hand:'L',grip:0,    roll:0,  note:'Held at the grip, limbs up and down the weapon line, the arrow flies out the edge side (+X).',
                    parts:[pbwPL('grip_len','Grip length',[-0.1,0.1]),pbwPL('limb_len','Limb length',[[0.1,0.61],[-0.61,-0.1]]),
                      pbwPW('draw','Bow depth',[-0.61,0.61],'x'),pbwPW('limb_thick','Limb thickness',[-0.61,0.61],'z')]},
  kk_crossbow:     {name:'Crossbow (low-poly)',      kind:'Staves & ranged', hands:'one', hand:'R',grip:0,    roll:0,  ax:'x', note:'Like the pistol: grip in the fist, the bolt points out the edge side (+X). Tilt aims it up / down.',
                    parts:[pbwPL('stock_len','Stock length',[0.03,0.38]),pbwPW('limb_span','Limb span',[0.38,0.58],'z'),pbwPL('nose_len','Nose length',[0.56,0.67])]},
  q_sniper:        {name:'Sniper rifle (low-poly)',  kind:'Guns', hands:'two', hand:'R',grip:0,    roll:0,  ax:'x', note:'Grip in the fist, barrel out the edge side (+X). Tilt aims it up / down.',
                    parts:pbwGun([-0.36,-0.08],[0.05,0.36],[0.36,0.90],0.09)},
  q_shotgun:       {name:'Shotgun (low-poly)',       kind:'Guns', hands:'two', hand:'R',grip:0,    roll:0,  ax:'x', note:'Pump shotgun, barrel out the edge side (+X).',
                    parts:pbwGun([-0.27,-0.05],[0.05,0.34],[0.34,0.74],0.04)},
  q_rifle:         {name:'Assault rifle (low-poly)', kind:'Guns', hands:'two', hand:'R',grip:0,    roll:0,  ax:'x', note:'Barrel out the edge side (+X).',
                    parts:pbwGun(null,[0.05,0.61],[0.61,0.86],0.22)},
  q_smg:           {name:'SMG (low-poly)',           kind:'Guns', hands:'one', hand:'R',grip:0,    roll:0,  ax:'x', note:'Compact automatic, barrel out the edge side (+X).',
                    parts:pbwGun([-0.13,-0.03],[0.05,0.39],[0.39,0.50],0.17)},
  q_revolver:      {name:'Revolver (low-poly)',      kind:'Guns', hands:'one', hand:'R',grip:0,    roll:0,  ax:'x', note:'Six-shooter, barrel out the edge side (+X).',
                    parts:pbwGun(null,[0.03,0.13],[0.13,0.28],0.085)},
  kk_shield:       {name:'Round shield (low-poly)',  kind:'Shields', hands:'off', hand:'L',grip:0,    roll:0,  side:0.02, note:'Face out the edge side (+X). Side pushes it off the fist, Tilt turns its face up / down, Roll round the forearm.',
                    parts:[pbwPS('diameter','Diameter',[-0.4,0.4],'z',{ax:'y'}),pbwPL('height','Height only',[-0.4,0.4]),pbwPW('width','Width only',[-0.4,0.4],'z'),
                      pbwPW('thick','Thickness',[-0.4,0.4],'x')]},
  kk_shield_spiked:{name:'Spiked shield (low-poly)', kind:'Shields', hands:'off', hand:'L',grip:0,    roll:0,  side:0.02, note:'As the round shield, with spikes on its face.',
                    parts:[pbwPS('diameter','Diameter',[-0.45,0.45],'z'),pbwPL('height','Height only',[-0.45,0.45]),pbwPW('width','Width only',[-0.45,0.45],'z'),
                      pbwPW('thick','Thickness',[-0.45,0.45],'x'),pbwPL('spike_len','Spike length',[0.12,0.3],{ax:'x'})]},
  oathkeeper:      {name:'Oathkeeper (keyblade)',    kind:'Keyblades', hands:'one', hand:'R',grip:0,    roll:0,  note:'Keyblade, teeth on the edge side.',
                    parts:[pbwPW('guard_size','Guard size',[-0.30,0.30],'xz'),pbwPL('shaft_len','Shaft length',[0.30,0.60]),
                      pbwPL('teeth_len','Teeth height',[0.60,1.03]),pbwPW('teeth_reach','Teeth reach',[0.60,1.03],'x')]},
  oblivion:        {name:'Oblivion (keyblade)',      kind:'Keyblades', hands:'one', hand:'L',grip:0,    roll:0,  note:'Keyblade, teeth on the edge side.',
                    parts:[pbwPW('guard_size','Guard size',[-0.23,0.28],'xz'),pbwPL('shaft_len','Shaft length',[0.28,0.70]),
                      pbwPL('teeth_len','Teeth height',[0.70,1.11]),pbwPW('teeth_reach','Teeth reach',[0.70,1.11],'x')]}};
/* mesh-only settings: size = the whole weapon scaled evenly, bulk = width / thickness scale (1 = as modelled; the
   length is len's), side = m out along the edge side (+X, shields off the fist), tilt = degrees turned in the edge
   plane (about the flat-face axis), tint = a colour laid over the model's own texture, tint_pct = how much (0 = its
   own colours). len on a model STRETCHES it along its length axis to that many metres (Daniel 2026-12-13: "length
   adjusts the actual length"; 0 = as modelled x size), it no longer scales it evenly. */
if(typeof PB_LOCAL!=='undefined'&&PB_LOCAL.weapons)Object.assign(PBW_MODELS,PB_LOCAL.weapons);   // the PC-only pack (characters/weapons3d/local_*.glb)
const PBW_MESH_DEF={size:1,bulk:1,side:0,tilt:0,tint:'#ffffff',tint_pct:0};
const PBW_MESH_KEYS=['size','bulk','side','tilt','tint_pct'];
const PBW_AXI={x:0,y:1,z:2};
function pbwModel(id){const m=PBW_MODELS[id];return m?m:{name:String(id||''),kind:'Other',hands:'one',hand:'R',grip:0,roll:0,note:''};}
function pbwParts(id){const m=PBW_MODELS[id];return m&&m.parts||[];}
/* the model's own starting cfg (Rig Forge 3D: picking a model) */
function pbwModelCfg(id,on){const m=pbwModel(id),c={on:on!==false,shape:'mesh',mesh:id,len:m.len||0,grip:m.grip||0,roll:m.roll||0,parts:{}};
  Object.keys(PBW_MESH_DEF).forEach(k=>{c[k]=m[k]!=null?m[k]:PBW_MESH_DEF[k];});
  pbwParts(id).forEach(p=>{c.parts[p.k]=p.d!=null?p.d:1;});return c;}
function pbwOn(c){return c&&typeof c==='object'?c.on!==false:!!c;}
function pbwCustom(c){return !!(c&&typeof c==='object'&&c.shape&&PBW_SHAPES[c.shape]);}
function pbwFull(c){const d=PBW_SHAPES[c.shape]||PBW_SHAPES.sword,o={on:c.on!==false,shape:c.shape,grip:+c.grip||0,roll:+c.roll||0,single:d.single};
  if(c.mesh)o.mesh=String(c.mesh);
  if(c.shape==='mesh'){const m=PBW_MODELS[o.mesh]||{};
    if(c.grip==null)o.grip=+m.grip||0;if(c.roll==null)o.roll=+m.roll||0;
    PBW_MESH_KEYS.forEach(k=>{const v=c[k]!=null?+c[k]:m[k]!=null?+m[k]:PBW_MESH_DEF[k];o[k]=isFinite(v)?v:PBW_MESH_DEF[k];});
    o.bulk=Math.max(0.1,o.bulk);o.tint_pct=Math.max(0,Math.min(100,o.tint_pct));
    o.size=Math.max(0.05,o.size);
    const t=c.tint!=null?c.tint:m.tint;o.tint=typeof t==='string'&&/^#[0-9a-f]{6}$/i.test(t)?t:PBW_MESH_DEF.tint;
    const cp=c.parts&&typeof c.parts==='object'?c.parts:{},ps=pbwParts(o.mesh);o.parts={};
    (ps.length?ps.map(p=>p.k):Object.keys(cp)).forEach(k=>{const p=ps.find(x=>x.k===k),v=cp[k]!=null?+cp[k]:p&&p.d!=null?p.d:1;
      o.parts[k]=isFinite(v)?Math.max(0.05,Math.min(10,v)):1;});}
  PBW_KEYS.forEach(k=>{o[k]=c[k]!=null&&isFinite(+c[k])?+c[k]:d[k];});return o;}
/* weapon meshes by id: the game packs them (window.PB3_WEAPONS = {id: base64 glb}, tools/build_kits.py); a tool can
   set pbwMeshSource = async id => ArrayBuffer (Rig Forge 3D / FX Studio 3D read characters/weapons3d/ from the picked
   folder); last try = fetch next to the page. Parsed once; groups waiting for a mesh are filled when it arrives. */
const PBW_MESH={};          // id -> {state: 0 loading / 1 ready / -1 failed, tpl: Object3D, len, wait: [fn]}
let pbwMeshSource=null;
function pbwB64(b64){const bin=atob(b64),u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);return u8.buffer;}
async function pbwMeshBuf(id){
  const P=window.PB3_WEAPONS;if(P&&P[id])return pbwB64(P[id]);
  if(pbwMeshSource){try{const b=await pbwMeshSource(id);if(b)return b;}catch(e){}}
  for(const u of ['../characters/weapons3d/','../../characters/weapons3d/']){try{const r=await fetch(u+id+'.glb');if(r.ok)return await r.arrayBuffer();}catch(e){}}
  return null;}
function pbwMesh(id,fn){let M=PBW_MESH[id];
  if(M&&M.state){fn(M.state>0?M:null);return;}
  if(M){M.wait.push(fn);return;}
  M=PBW_MESH[id]={state:0,tpl:null,len:1,wait:[fn]};
  const end=ok=>{M.state=ok?1:-1;const w=M.wait;M.wait=[];if(!ok)delete PBW_MESH[id];w.forEach(f=>f(ok?M:null));};   // a miss is retried next time (a tool's folder may be picked later)
  pbwMeshBuf(id).then(buf=>{if(!buf||!THREE.GLTFLoader){console.warn('PB3: weapon mesh not found',id);end(false);return;}
    new THREE.GLTFLoader().parse(buf,'',g=>{g.scene.updateMatrixWorld(true);
      /* flattened: every mesh's node transform baked into its geometry, so parts deform in the weapon frame */
      const tpl=new THREE.Group();g.scene.traverse(o=>{if(!o.isMesh)return;const geo=o.geometry.clone();geo.applyMatrix4(o.matrixWorld);
        const mm=new THREE.Mesh(geo,o.material);mm.name=o.name;tpl.add(mm);});
      M.tpl=tpl;const box=new THREE.Box3().setFromObject(tpl);M.len=Math.max(.05,box.max.y);M.max=[box.max.x,box.max.y,box.max.z];end(true);},
      err=>{console.error('PB3: weapon mesh failed',id,err);end(false);});});}
/* ---- part deformation (Daniel 2026-12-13): stretches / widens parts of a model's geometry ----
   plan = {lens: [map per axis or null], wids: [{ax, r, k, ws, c}], ax: the model's length axis} or null (nothing set) */
function pbwLenMap(segs){const pts=[0];segs.forEach(s=>{pts.push(s[0],s[1]);});
  const P=Array.from(new Set(pts)).sort((a,b)=>a-b),n=P.length-1,K=[],F=new Array(P.length);
  for(let i=0;i<n;i++){const m=(P[i]+P[i+1])/2;let k=1;segs.forEach(s=>{if(m>s[0]&&m<s[1])k*=s[2];});K.push(k);}
  const i0=P.indexOf(0);F[i0]=0;                                   /* the fist (0) stays put, both ways out from it */
  for(let i=i0+1;i<=n;i++)F[i]=F[i-1]+(P[i]-P[i-1])*K[i-1];
  for(let i=i0-1;i>=0;i--)F[i]=F[i+1]-(P[i+1]-P[i])*K[i];
  return u=>{if(u<=P[0])return [F[0]+u-P[0],1];if(u>=P[n])return [F[n]+u-P[n],1];
    let i=0;while(i<n-1&&u>P[i+1])i++;return [F[i]+(u-P[i])*K[i],K[i]];};}
function pbwBlend(u,a,b){const m=Math.min(.03,(b-a)*.25)/2;if(!(m>0))return u>=a&&u<=b?1:0;
  const ss=(e0,e1,x)=>{const t=Math.max(0,Math.min(1,(x-e0)/(e1-e0)));return t*t*(3-2*t);};
  return ss(a-m,a+m,u)*(1-ss(b-m,b+m,u));}
function pbwPlan(id,vals){const m=PBW_MODELS[id]||{},ax0=PBW_AXI[m.ax]!=null?PBW_AXI[m.ax]:1,segs=[[],[],[]],wids=[];
  if(!vals)return null;
  pbwParts(id).forEach(p=>{const v=+vals[p.k];if(!isFinite(v)||v===1||v<=0)return;const ax=PBW_AXI[p.ax]!=null?PBW_AXI[p.ax]:ax0;
    if(p.len)p.r.forEach(r=>segs[ax].push([r[0],r[1],v]));
    if(p.wid)wids.push({ax,r:p.r,k:v,ws:p.wid.split('').map(ch=>PBW_AXI[ch]),c:p.c||[0,0,0]});});
  if(!wids.length&&!segs.some(s=>s.length))return null;
  return {lens:segs.map(s=>s.length?pbwLenMap(s):null),wids,ax:ax0};}
function pbwDeformGeo(geo,plan){const g=geo.clone(),pa=g.attributes.position,na=g.attributes.normal,p=[0,0,0],q=[0,0,0],sc=[1,1,1];
  for(let i=0;i<pa.count;i++){p[0]=q[0]=pa.getX(i);p[1]=q[1]=pa.getY(i);p[2]=q[2]=pa.getZ(i);sc[0]=sc[1]=sc[2]=1;
    plan.wids.forEach(w=>{let wt=0;w.r.forEach(r=>{wt=Math.max(wt,pbwBlend(p[w.ax],r[0],r[1]));});if(wt<=0)return;
      const f=1+(w.k-1)*wt;w.ws.forEach(j=>{q[j]=w.c[j]+(q[j]-w.c[j])*f;sc[j]*=f;});});
    for(let j=0;j<3;j++)if(plan.lens[j]){const r=plan.lens[j](q[j]);q[j]=r[0];sc[j]*=r[1];}
    pa.setXYZ(i,q[0],q[1],q[2]);
    if(na){let x=na.getX(i)/sc[0],y=na.getY(i)/sc[1],z=na.getZ(i)/sc[2];const l=Math.hypot(x,y,z)||1;na.setXYZ(i,x/l,y/l,z/l);}}
  pa.needsUpdate=true;if(na)na.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();return g;}
/* the model's length (m, along its axis: fist -> far end) with its part settings, before size / len */
function pbwPartTip(M,id,plan){const m=PBW_MODELS[id]||{},ax=PBW_AXI[m.ax]!=null?PBW_AXI[m.ax]:1,t=M.max[ax];
  return Math.max(.02,plan&&plan.lens[ax]?plan.lens[ax](t)[0]:t);}
/* the length (m) a mesh cfg is drawn at now (Rig Forge 3D shows it on the Length slider); 0 = model not loaded yet */
function pbwMeshLen(c){const M=c&&PBW_MESH[c.mesh];if(!M||M.state!==1)return 0;
  return c.len>0?c.len:pbwPartTip(M,c.mesh,pbwPlan(c.mesh,c.parts))*(c.size>0?c.size:1);}
/* fill group g with a copy of the mesh (toon with its own texture + ink): parts deformed, stretched along its length
   axis to c.len (0 = as modelled), size = even scale, bulk = the other two axes; tinted tint_pct toward tint; side /
   tilt are placed on g by pbwBuild */
function pbwMeshInto(g,c,mats){pbwMesh(c.mesh,M=>{if(!M)return;for(let x=g;x;x=x.parent)if(x.userData.pbwGone)return;
  const m=PBW_MODELS[c.mesh]||{},ax=PBW_AXI[m.ax]!=null?PBW_AXI[m.ax]:1,plan=pbwPlan(c.mesh,c.parts),cp=M.tpl.clone(true);
  if(plan)cp.traverse(o=>{if(o.isMesh){o.geometry=pbwDeformGeo(o.geometry,plan);o.userData.pbwOwnGeo=true;}});
  const sz=c.size>0?c.size:1,b=c.bulk>0?c.bulk:1,grad=mats.blade&&mats.blade.gradientMap||null,k=[sz*b,sz*b,sz*b];
  k[ax]=c.len>0?c.len/pbwPartTip(M,c.mesh,plan):sz;cp.scale.set(k[0],k[1],k[2]);
  const tk=Math.max(0,Math.min(1,(+c.tint_pct||0)/100)),tc=new THREE.Color(c.tint||'#ffffff');
  const ms=[];cp.traverse(o=>{if(o.isMesh)ms.push(o);});   // collected first: the ink copies are added as children
  ms.forEach(o=>{const src=o.material||{};
    const col=new THREE.Color(src.map?0xffffff:(src.color||0xcccccc));if(tk>0)col.lerp(tc,tk);
    o.material=new THREE.MeshToonMaterial({map:src.map||null,color:col,gradientMap:grad});
    if(tk>0&&src.map)o.material.emissive=tc.clone().multiplyScalar(0.35*tk);
    o.castShadow=false;o.frustumCulled=false;
    if(mats.ink){const ink=new THREE.Mesh(o.geometry,mats.ink);ink.renderOrder=-1;o.add(ink);}});
  g.add(cp);});}
/* blade along +Y (0 = guard .. len = tip), edge toward +X, spine toward -X when single-edged; curve bends it toward -X */
function pbwBladeGeo(c){const n=16,pos=[],idx=[];
  for(let i=0;i<=n;i++){const t=i/n,y=t*c.len,taper=c.tip>0&&t>1-c.tip?Math.max(0,(1-t)/c.tip):1,hw=c.w/2*taper,
      x=-c.curve*c.len*t*t,ht=c.thick/2*(0.35+0.65*taper);
    const back=c.single?-hw*0.15:-hw;                 // single edge: a thick spine stays near the middle
    pos.push(x+hw,y,0, x,y,ht, x+back,y,0, x,y,-ht);}
  for(let i=0;i<n;i++)for(let j=0;j<4;j++){const a=i*4+j,b=i*4+(j+1)%4,c2=a+4,d=b+4;idx.push(a,c2,b,b,c2,d);}
  idx.push(0,1,2,0,2,3);const t0=n*4;idx.push(t0,t0+2,t0+1,t0,t0+3,t0+2);
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;}
function pbwInk(geo,inkMat){const m=new THREE.Mesh(geo,inkMat);m.renderOrder=-1;return m;}
/* pistol parts in the weapon's local frame (+Y = weapon line through the fist, +X = barrel) */
function pbwPistol(c,add,mats){const top=c.handle*0.3,rake=Math.atan(c.curve);
  const slide=new THREE.BoxGeometry(c.len,c.w,c.thick);slide.translate(c.len/2-c.handle*0.25,top+c.w/2,0);add(slide,mats.blade);
  const bar=new THREE.CylinderGeometry(c.thick*0.28,c.thick*0.28,c.len*0.12,10);bar.rotateZ(Math.PI/2);
  bar.translate(c.len*1.06-c.handle*0.25,top+c.w*0.62,0);add(bar,mats.hilt||mats.blade);
  const grip=new THREE.BoxGeometry(c.thick*1.15,c.handle,c.thick*1.05);grip.translate(0,top-c.handle/2,0);
  grip.rotateZ(rake);add(grip,mats.hilt||mats.blade);
  if(c.guard>0){const gd=new THREE.TorusGeometry(c.guard*0.5,c.thick*0.14,6,14,Math.PI);gd.rotateZ(Math.PI);
    gd.translate(c.guard*0.55+c.thick*0.4,top,0);add(gd,mats.hilt||mats.blade);}}
/* the weapon as a Group (local +Y = blade direction), mats = {blade, hilt, ink} */
function pbwBuild(cfg,mats){const c=pbwFull(cfg),g=new THREE.Group();g.name='pbw_'+c.shape;
  const add=(geo,mat)=>{const m=new THREE.Mesh(geo,mat);m.castShadow=false;g.add(m);if(mats.ink)g.add(pbwInk(geo,mats.ink));return m;};
  if(c.shape==='pistol'){pbwPistol(c,add,mats);return g;}
  if(c.shape==='mesh'){if(!c.mesh)return g;
    const inner=new THREE.Group();inner.position.x=c.side||0;inner.rotation.z=-(c.tilt||0)*Math.PI/180;g.add(inner);
    pbwMeshInto(inner,c,mats);g.userData.pbwInner=inner;return g;}
  add(pbwBladeGeo(c),mats.blade);
  if(c.guard>0){const gg=new THREE.BoxGeometry(c.single?c.guard*0.6:c.guard,c.thick*2.2,c.thick*3.2);gg.translate(0,-c.thick*1.1,0);add(gg,mats.hilt||mats.blade);}
  if(c.handle>0){const hg=new THREE.CylinderGeometry(c.thick*1.5,c.thick*1.7,c.handle,10);hg.translate(0,-c.thick*2.2-c.handle/2,0);add(hg,mats.hilt||mats.blade);}
  return g;}
/* (re)attach the custom weapons to a skeleton scene; returns the meshes it hid (body's skinned blades) */
function pbwAttach(root,weapons,mats){pbwDetach(root);if(!weapons)return;
  ['R','L'].forEach(side=>{const cfg=weapons[side],bone=root.getObjectByName('Weapon_'+side),tip=root.getObjectByName('WeaponTip_'+side);
    const skin=[];root.traverse(o=>{if(o.isSkinnedMesh&&(side==='L'?/blade_?L$/i.test(o.name):/^blade$/i.test(o.name)))skin.push(o);});
    if(!bone)return;
    if(!pbwCustom(cfg)){return;}
    skin.forEach(o=>{o.userData.pbwHid=o.userData.pbwHid==null?o.visible:o.userData.pbwHid;o.visible=false;});
    if(!pbwOn(cfg))return;
    const c=pbwFull(cfg),axis=tip?tip.position.clone().normalize():new THREE.Vector3(0,1,0);
    const g=pbwBuild(cfg,mats);g.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
    g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,c.roll*Math.PI/180));
    g.position.copy(axis).multiplyScalar(c.grip);
    g.userData.pbw=true;g.userData.pbwSide=side;if(c.mesh)g.userData.pbwMesh=c.mesh;bone.add(g);});}
/* show / hide the weapon built for one hand (V3: a keyblade's FX copy is out, so the one in the hand hides) */
function pbwShow(root,side,on){root.traverse(o=>{if(o.userData&&o.userData.pbw&&o.userData.pbwSide===side)o.visible=on;});}
/* One of each blade (Daniel 2026-11-25, hooded_blades' Oathkeeper & Oblivion): while a weapon FX of a style in
   PBW_FX_HELD is alive (FX3D.Runner lanes), the 3D weapon that IS that FX blade hides (slot model name = the hand's
   mesh id; slot 1 = w_blade first, 2 = second, both = both), and so does the hand the FX draws it in when it rides a
   hand (w_follow on, or Hold mode: w_hand1 / w_hand2, right = R, left = L). Back when that FX is gone. lanes null =
   show both. memo = any object (keeps the last state, so the scene is only walked on a change). V3 + FX Studio 3D. */
const PBW_FX_HELD={oath_oblivion:['oathkeeper','oblivion']};
function pbwFxHeld(root,lanes,memo){const out={R:false,L:false},ids={};
  root.traverse(o=>{if(o.userData&&o.userData.pbw&&o.userData.pbwMesh)ids[o.userData.pbwMesh]=o.userData.pbwSide;});
  if(lanes)for(const l of lanes)for(const inst of l.player.insts){const P=inst.fx&&inst.fx.params||{},models=PBW_FX_HELD[P.style];
    if(!models||inst.age>=(inst.life||0)+12)continue;   // the blade itself is drawn for life + DISMISS (12); after that only its afterglow
    const wb=P.w_blade||'both',rides=(P.w_follow&&P.w_follow!=='off')||P.w_mode==='hold';
    [[0,'first',P.w_hand1||'right'],[1,'second',P.w_hand2||'left']].forEach(([i,nm,hand])=>{
      if(wb!=='both'&&wb!==nm)return;
      const side=ids[models[i]]||(i?'L':'R');out[side]=true;
      if(rides)out[hand==='left'?'L':'R']=true;});}
  const key=(out.R?1:0)+(out.L?2:0);if(memo&&memo._pbwHide===key)return;if(memo)memo._pbwHide=key;
  pbwShow(root,'R',!out.R);pbwShow(root,'L',!out.L);}
function pbwDetach(root){const rm=[];root.traverse(o=>{if(o.userData&&o.userData.pbw)rm.push(o);});rm.forEach(o=>{o.userData.pbwGone=true;o.traverse(x=>{if(x.userData.pbwOwnGeo&&x.geometry)x.geometry.dispose();});if(o.parent)o.parent.remove(o);});
  root.traverse(o=>{if(o.isSkinnedMesh&&o.userData.pbwHid!=null){o.visible=o.userData.pbwHid;delete o.userData.pbwHid;}});}
