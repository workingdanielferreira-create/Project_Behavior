'use strict';
/* .glb fighter bodies (v3/RIG_SPEC.md rig). ONE shared body mesh: characters/ual_swordsman/ual_swordsman.glb (a
   placeholder; any RIG_SPEC / Mixamo-style humanoid can replace it), packed by tools/build_kits.py into
   data/body.gen.js (window.PB3_BODY). A kit's own characters/<folder>/<folder>.glb (window.PB3_BODIES[folder]) holds
   only a skeleton + that character's clips (tools/retarget2d.py) and scene extras pb_body {weapons {R, L}}: its clips
   are retargeted onto the shared body (retarget.js; unchanged while the body is the placeholder) and merged with the
   body's own clips (hit reactions, K.O., dodges, air ...; the body's attack / locomotion clips are left out so the
   character's own play through the fallbacks). An old full own .glb (with a mesh) is still worn as its own body.
   loadGlbBody parses everything once at boot; glbBuild gives each fighter its own skinned copy, toon + ink, tinted in
   the kit colour; glbAnim picks the clip for the fighter's state every frame (anim.js sync). */
let GLB_BODY=null;          // shared body {scene, clips:{name: AnimationClip}, h: model height, name}
const GLB_OWN={};           // folder -> {scene, clips, h, name, weapons}
// body clips a character with its own clips doesn't use (its own play through the fallbacks instead)
const GLB_DROP=/^(idle|run|walk|sprint|attack_normal(_?\d+)?|attack_special(_\d+)?|ultimate(_\d+)?|transform|switch_in|switch_out|defend|parry)$/;
function glbParse(b64,name,done){
  try{const bin=atob(b64),u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(u8.buffer,'',g=>{ktExpandAll(g);const clips={};g.animations.forEach(c=>{clips[c.name]=c;});   // key poses -> tweened (keytween.js)
      let mesh=false;g.scene.traverse(o=>{if(o.isSkinnedMesh)mesh=true;});
      g.scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(g.scene);
      done({scene:g.scene,clips,list:g.animations,mesh,h:Math.max(.5,box.max.y-box.min.y),name,
        meta:(g.scene.userData&&g.scene.userData.pb_body)||null,rig:(g.scene.userData&&g.scene.userData.pb_rig3d)||null});},
      err=>{console.error('PB3: body .glb failed',name,err);done(null);});}
  catch(err){console.error('PB3: body .glb failed',name,err);done(null);}}
function loadGlbBody(done){
  if(!THREE.GLTFLoader){done();return;}
  const B=window.PB3_BODY,own=window.PB3_BODIES||{};const parsed={};const jobs=[];
  if(B&&B.glb)jobs.push([B.glb,B.name,b=>{GLB_BODY=b;}]);
  for(const folder in own)jobs.push([own[folder],folder,b=>{if(b)parsed[folder]=b;}]);
  /* a fighter made from a base body (character.json moves_from, build_kits.py clips_from): its clips are in the base's own file */
  const KS=window.PB3_KITS||{},CF=(window.PB3_C3D||{}).files||{};
  for(const key in KS){const R=KS[key];if(!R.clips_from)continue;const put=b=>{if(b){b.linked=true;parsed[R.folder]=b;}};
    if(own[R.folder]){jobs.find(j=>j[1]===R.folder)[2]=put;}else if(CF[R.clips_from])jobs.push([CF[R.clips_from],R.folder,put]);}
  let left=jobs.length;if(!left){done();return;}
  const finish=()=>{for(const folder in parsed){const o=parsed[folder];
      if(o.mesh){o.anchors3d=(o.rig&&o.rig.anchors)||null;o.placement=(o.rig&&o.rig.placement)||null;GLB_OWN[folder]=o;continue;}                   // old full .glb: its own body
      if(!GLB_BODY)continue;
      let mine;try{mine=rtClips(o.list,o.scene,GLB_BODY.scene);}
      catch(err){console.error('PB3: retarget failed',folder,err);continue;}
      const clips={};for(const n in GLB_BODY.clips)if(!GLB_DROP.test(n))clips[n]=GLB_BODY.clips[n];
      Object.assign(clips,mine);
      GLB_OWN[folder]={scene:GLB_BODY.scene,clips,h:GLB_BODY.h,name:folder,weapons:(o.meta&&o.meta.weapons)||null,anchors3d:(o.rig&&o.rig.anchors)||null,placement:(o.rig&&o.rig.placement)||null,
        wset:(o.meta&&o.meta.wset)||null,swaps:(o.meta&&o.meta.swaps)||null,wrest:(o.meta&&o.meta.wrest)||'',
        stance:(o.meta&&o.meta.stance)||null,rise:(o.meta&&o.meta.rise)||null};}   // stance.js guard frames; rise = clips whose hips' lift is the fighter's altitude (glbPrepRM)   // weapon swaps inside a clip (glbSwap)   // anchors3d: Rig Forge 3D FX anchors (fx3d.js)
    const prep=()=>{const tw=new Set();if(GLB_BODY)tw.add(GLB_BODY.scene);for(const folder in GLB_OWN)tw.add(GLB_OWN[folder].scene);
      tw.forEach(s=>{try{rigTwistPrep(s);}catch(err){console.error('PB3: forearm twist bones failed',err);}});   // rigpost.js: twist bones (still unless Settings > Rig layers > Forearm twist)
      if(GLB_BODY)glbPrepRM(GLB_BODY.clips,GLB_BODY.scene,GLB_BODY.h);
      for(const folder in GLB_OWN)glbPrepRM(GLB_OWN[folder].clips,GLB_OWN[folder].scene,GLB_OWN[folder].h,GLB_OWN[folder].rise);
      done();};
    glbC3D(parsed).then(prep,err=>{console.error('PB3: Character Studio bodies failed',err);prep();});};
  jobs.forEach(([b64,name,put])=>glbParse(b64,name,b=>{put(b);if(--left===0)finish();}));}
/* Root motion + rise prep (GLB_RM_MIN, GLB_RM_SKIP, glbPrepRM, glbRMY, glbRMAt) live in retarget.js: ONE copy shared
   with FX Studio 3D, so the studio previews exactly the clips the game plays. */
function glbBodyOf(k){const own=k.src&&(k.src.own_glb||k.src.c3d)&&GLB_OWN[k.src.folder];return own||GLB_BODY;}
/* Character Studio 3D bodies (Daniel 2026-12-13, "per fighter"): a kit whose folder holds <folder>.char3d.json wears
   that character, built at load by char3d.js (the studio's own code) from the files build_kits.py packed
   (window.PB3_C3D = {designs: {folder: design}, files: {path: base64}}). Its own clips (and the shared body's hit
   reactions, dodges ...) are retargeted onto it with retarget.js, the same way they reach the placeholder body. The
   body keeps its own colours (the kit colour does not tint it); hit flashes still light it. */
async function glbC3D(parsed){const P=window.PB3_C3D;if(!P||!P.designs||typeof c3dBuild!=='function'||!GLB_BODY)return;
  const load=async path=>{if(P.files&&P.files[path])return pbwB64(P.files[path]);
    if(window.PB3_BODY&&/ual_swordsman\/ual_swordsman\.glb$/.test(path))return pbwB64(window.PB3_BODY.glb);return null;};
  for(const folder in P.designs){try{const ch=await c3dBuild(P.designs[folder],load,grad);
      ch.root.remove(ch.model);ch.model.position.set(0,0,0);ch.model.updateMatrixWorld(true);
      const o=parsed[folder],meta=(o&&o.meta)||{},clips={};
      const shared=rtClips(GLB_BODY.list||Object.values(GLB_BODY.clips),GLB_BODY.scene,ch.model);
      for(const n in shared)if(!o||!GLB_DROP.test(n))clips[n]=shared[n];
      if(o&&(!o.mesh||o.linked)){Object.assign(clips,rtClips(o.list,o.scene,ch.model));if(o.linked)glbGrip(o.rig,ch.model);}
      const W=ch.design.weapons,own=W&&(W.R||W.L);
      GLB_OWN[folder]={scene:ch.model,clips,h:ch.restH||1.8,name:folder,c3d:ch,c3dScale:(ch.design.height||1.8)/1.8,
        weapons:own?{R:W.R||false,L:W.L||false}:(meta.weapons||null),anchors3d:(o&&o.rig&&o.rig.anchors)||null,placement:(o&&o.rig&&o.rig.placement)||null,
        wset:meta.wset||null,swaps:meta.swaps||null,wrest:meta.wrest||'',stance:meta.stance||null,rise:meta.rise||null};
      if(ch.problems.length)console.warn('PB3: '+folder+' Character Studio body:',ch.problems.join('; '));}
    catch(err){console.error('PB3: Character Studio body failed',folder,err);}}}
/* Rig Forge 3D keeps a weapon moved in its grip beside a base's file (pb_rig3d.attach), not in its bones */
function glbGrip(rig,model){const at=rig&&rig.attach||{};for(const w in at){const b=model.getObjectByName(w);if(!b||!b.parent||b.parent.name!==at[w].bone)continue;
  b.position.fromArray(at[w].pos);b.quaternion.fromArray(at[w].quat);}model.updateMatrixWorld(true);}
function useGlb(k){return !!glbBodyOf(k);}
/* skinned deep copy (what three's SkeletonUtils.clone does): clone, then rebind each mesh to the copy's own bones */
function glbClone(src){const out=src.clone(true);const bones={};out.traverse(o=>{if(o.isBone)bones[o.name]=o;});
  const orig={};src.traverse(o=>{if(o.isSkinnedMesh)orig[o.name]=o;});
  out.traverse(o=>{if(!o.isSkinnedMesh)return;const s=orig[o.name]||o;
    o.bind(new THREE.Skeleton(s.skeleton.bones.map(b=>bones[b.name]),s.skeleton.boneInverses.map(m=>m.clone())),s.bindMatrix.clone());});
  return out;}
function glbBuild(k,g){const body=glbBodyOf(k);if(body.c3d)return glbBuildC3D(k,g,body);const model=glbClone(body.scene);const s=1.8/body.h;model.scale.setScalar(s);g.add(model);
  // Rig Forge 3D "Model placement" (size / height / facing), as Rig Forge 3D and FX Studio 3D show it (Daniel 2026-12-05: it was preview-only)
  const pl=body.placement;if(pl){model.scale.multiplyScalar(+pl.scale||1);model.position.y=+pl.height||0;model.rotation.y=(+pl.yaw||0)*Math.PI/180;}
  const mat=new THREE.MeshToonMaterial({color:k.col,gradientMap:grad,skinning:true});
  const blade=new THREE.MeshToonMaterial({color:0xe8f4ff,gradientMap:grad,skinning:true,emissive:new THREE.Color(0x223044)});
  const inkM=new THREE.MeshToonMaterial({color:0x05070d,side:THREE.BackSide,skinning:true});
  inkM.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>','transformed += normalize(objectNormal) * 0.012;\n#include <project_vertex>');};
  const skinned=[];model.traverse(o=>{if(o.isSkinnedMesh)skinned.push(o);});
  skinned.forEach(o=>{const isBlade=/blade/i.test(o.name)||/blade/i.test(o.material&&o.material.name||'');o.material=isBlade?blade:mat;o.frustumCulled=false;
    if(isBlade){const left=/blade_?L/i.test(o.name),W=body.weapons;  // melee kits only; a character's file says which hands hold one
      const cw=W?(left?W.L:W.R):!left;o.visible=!!k.melee&&pbwOn(cw)&&!pbwCustom(cw);}   // a custom weapon (weapons3d.js) replaces this blade
    const out=new THREE.SkinnedMesh(o.geometry,inkM);out.bind(o.skeleton,o.bindMatrix);out.frustumCulled=false;out.visible=o.visible;o.parent.add(out);});
  const mixer=new THREE.AnimationMixer(model);
  if(k.melee&&body.weapons){const inkW=new THREE.MeshToonMaterial({color:0x05070d,side:THREE.BackSide});   // weapons built in the editor
    inkW.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>','transformed += normalize(objectNormal) * 0.006;\n#include <project_vertex>');};
    var wmats={blade:blade,hilt:new THREE.MeshToonMaterial({color:0x2a2f3c,gradientMap:grad}),ink:inkW};pbwAttach(model,body.weapons,wmats);}
  return {model,mat,mixer,body,cur:'',curId:null,act:null,wmats:wmats||null,wid:''};}
/* a Character Studio body: its own toon + ink meshes and colours (per-fighter material copies, so one fighter's hit
   flash lights only it). mat = a stand-in the game can tint / flash: its colour is ignored, its emissive is shared by
   every copied material. */
function glbBuildC3D(k,g,body){const model=glbClone(body.scene);if(typeof gfOwnCloth==='function')gfOwnCloth(model);   // each fighter's cloth moves on its own
  model.scale.setScalar(1.8/body.h*(body.c3dScale||1));g.add(model);
  const pl=body.placement;if(pl){model.scale.multiplyScalar(+pl.scale||1);model.position.y=+pl.height||0;model.rotation.y=(+pl.yaw||0)*Math.PI/180;}
  const em=new THREE.Color(0),mats=[];
  model.traverse(o=>{if(!o.isSkinnedMesh)return;o.frustumCulled=false;if(/_ink$/.test(o.name))return;
    const m=o.material.clone();if(typeof c3dShadeHook==='function')c3dShadeHook(m);m.emissive=em;mats.push(m);o.material=m;});   // anime shading (Character Studio 3D) rides on the material's userData
  /* live face (Character Studio 3D shape keys): a clone gets its own influence list, so each ink shell is pointed back
     at its mesh's list again; glbAnim drives them (blinks, mood of the clip playing) */
  const byName={};model.traverse(o=>{if(o.isSkinnedMesh&&!/_ink$/.test(o.name))byName[o.name]=o;});
  model.traverse(o=>{if(o.isSkinnedMesh&&/_ink$/.test(o.name)){const b=byName[o.name.slice(0,-4)];if(b&&b.morphTargetInfluences)o.morphTargetInfluences=b.morphTargetInfluences;}});
  const face=typeof c3dFaceMeshes==='function'?c3dFaceMeshes(model):[];
  const mat={color:new THREE.Color(k.col),emissive:em};
  Object.defineProperty(mat,'emissiveIntensity',{get(){return mats.length?mats[0].emissiveIntensity:1;},set(v){mats.forEach(m=>{m.emissiveIntensity=v;});}});
  const mixer=new THREE.AnimationMixer(model);let wmats=null;
  if(body.weapons){const inkW=new THREE.MeshToonMaterial({color:0x05070d,side:THREE.BackSide});
    inkW.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <project_vertex>','transformed += normalize(objectNormal) * 0.006;\n#include <project_vertex>');};
    wmats={blade:new THREE.MeshToonMaterial({color:0xe8f4ff,gradientMap:grad,emissive:new THREE.Color(0x223044)}),hilt:new THREE.MeshToonMaterial({color:0x2a2f3c,gradientMap:grad}),ink:inkW};
    pbwAttach(model,body.weapons,wmats);}
  /* swing bones (hair / cloth chains the studio added; their spring settings ride on the bones' userData, so this clone
     has them): glbAnim springs them after the clip */
  const swing=typeof c3dSwingSetup==='function'&&body.c3d&&body.c3d.design.swing_on!==false?c3dSwingSetup(model):null;
  return {model,mat,mixer,body,cur:'',curId:null,act:null,wmats,wid:'',face,faceSt:{},swing};}
/* Weapon swaps inside a clip (Daniel 2026-12-05, blademaster: katana -> nodachi -> greatsword in one string). The
   character's .glb extras pb_body.wset = {id: weapons3d cfg} and pb_body.swaps = {clip: [[t s, id], ...]}: while that
   clip plays, the right hand holds the weapon of the last swap at or before the clip time (clips without a list and
   every other state = pb_body.weapons.R). Rebuilt only when the id changes. */
function glbSwap(G,dt){const B=G.body;if(!B.swaps||!B.wset||!G.wmats)return;
  const L=G.act&&B.swaps[String(G.cur).split('@')[0]];let id='';
  if(L){const t=G.act.time;for(const s of L)if(s[0]<=t+1e-4)id=s[1];}
  if(!id)id=B.wrest||'';   // every other clip: the resting weapon (pb_body.wrest), so leaving a string that ends on it is no swap
  if(id!==G.wid){const real=!!G.wid;G.wid=id;   // real = a swap (also back to the resting weapon when the string ends), not the first pick
    const R=id==='none'?false:id&&B.wset[id]?B.wset[id]:(B.weapons&&B.weapons.R);   // 'none' = an empty hand (Blademaster's ultimate summon)
    pbwAttach(G.model,{R:R,L:B.weapons?B.weapons.L:false},G.wmats);
    G.wg=null;G.model.traverse(o=>{if(o.userData&&o.userData.pbw&&o.userData.pbwSide==='R')G.wg=o;});
    G.wT=real?GLB_SWAP_S:0;}
  /* materialise (Daniel 2026-12-05): the new weapon grows out of the fist along its length in GLB_SWAP_S with a
     white-hot flash that cools to the blade's own glow */
  if(G.wg&&G.wT>0){G.wT=Math.max(0,G.wT-(dt||0));const k=1-G.wT/GLB_SWAP_S,e=1-Math.pow(1-k,3);
    G.wg.scale.set(.6+.4*e,.08+.92*e,.6+.4*e);
    const m=G.wmats.blade;if(m&&m.emissive){if(!m.userData.e0)m.userData.e0=m.emissive.clone();m.emissive.copy(m.userData.e0).lerp(GLB_SWAP_HOT,1-e);}}}
const GLB_SWAP_S=.14,GLB_SWAP_HOT=new THREE.Color(0xffffff);

/* clip fallbacks (v3/rig_spec.json clips) */
const GLB_FALLBACK={attack_normal:null,attack_special:null,ultimate:null,attack_special_ex:'attack_special',attack_special_2_ex:'attack_special_2',chain_attack:'switch_in',idle_ultimate:'idle',defend_reflect:'defend',defend_recovery:'stagger',
  parry:'defend',parry_counter:'attack_normal',switch_in:'dash',switch_out:'dodge_back',transform:'ultimate',dodge_back:'dodge',dodge_left:'dodge',dodge_right:'dodge',
  walk:'run',sprint:'run',dash:'dodge',jump:'idle',air:'idle',air_move:'air',fall:'air',land:'idle',hit_heavy:'hit_light',hit_air:'hit_heavy',
  stagger:'hit_heavy',knockdown:'hit_heavy',getup:'idle',
  /* directional locomotion (Daniel 2026-11-26): runs, run stop, jump phases, flight directions */
  run_back:'run',run_left:'run',run_right:'run',run_stop:'idle',jump_start:'jump',jump_air:'fall',jump_land:'land',
  fly_forward:'air_move',fly_back:'air_move',fly_left:'air_move',fly_right:'air_move',fly_incline:'air_move',fly_decline:'air_move'};
if(window.STDACTS)Object.assign(GLB_FALLBACK,STDACTS.FB);
function glbClip(body,name){const C=body.clips;
  if(/@M$/.test(name)){if(C[name])return name;name=name.slice(0,-2);}   // special mode's own clip, else the plain one
  {const hc=COND3D.holdClips(name);if(hc){const own=hc.find(x=>C[x]);if(own)return own;name=hc[hc.length-1];}}   // hold actions (hold.js): own > less specific > the tap clip
  {const vc=COND3D.varClips(name);if(vc){const own=vc.find(x=>C[x]);if(own)return own;name=vc[vc.length-1];}}   // air / dash attacks (airdash.js): own > less specific > the plain key's clip
  let n=name,guard=0;
  while(n&&!C[n]&&guard++<8){const m=n.match(/^(attack_normal|attack_heavy|attack_special|ultimate)_?\d+$/);n=m?m[1]:GLB_FALLBACK[n];}
  return n&&C[n]?n:'idle';}
/* the body has a clip of its own for this name or along its fallback chain (not just the idle every name ends on) */
function glbHas(body,name){const c=glbClip(body,name);return !!body.clips[c]&&(c!=='idle'||name==='idle');}
const GLB_LOOPS={idle:1,run:1,walk:1,sprint:1,air:1,air_move:1,fall:1,idle_ultimate:1,
  run_back:1,run_left:1,run_right:1,jump_air:1,fly_forward:1,fly_back:1,fly_left:1,fly_right:1,fly_incline:1,fly_decline:1};
const GLB_STOP_MS=250;          // run_stop: plays this long when a running fighter comes to a stop on the ground
const GLB_FLY_VZ=120;           // flyers: vertical speed (2D px/s) needed before incline / decline can win
/* which way the fighter moves compared to where it faces: 'forward' | 'back' | 'left' | 'right'
   (sim y = world +z, so a positive angle from the facing = the fighter's right). 12 deg of hysteresis
   at each sector edge keeps the clip from flickering at 45 / 135 deg. */
function glbDir(f){const G=f.glb,vx=f.gvx||0,vy=f.gvy||0;if(Math.hypot(vx,vy)<1)return G.dir||'forward';
  const r=((Math.atan2(vy,vx)-f.face+Math.PI)%TAU+TAU)%TAU-Math.PI,a=Math.abs(r)*180/Math.PI,h=G.dir?12:0;
  const keep=G.dir==='forward'?a<45+h:G.dir==='back'?a>135-h:G.dir==='right'?r>0&&a>45-h&&a<135+h:G.dir==='left'?r<0&&a>45-h&&a<135+h:false;
  if(!keep)G.dir=a<45?'forward':a>135?'back':r>0?'right':'left';return G.dir;}
/* state -> [clip, id that restarts it when it changes, length to fit in s (0 = natural speed)] */
function glbPick(f,body,bare){   // bare = what he would be doing if he were not defending (the legs' clip under an upper-body action)
  if(f.ko)return ['ko','ko',0];
  if(f.stun>0){const n=f.stunKind==='daze'?'stagger':f.stunKind==='down'?'knockdown':f.stunKind==='air'?'hit_air':f.recoil>.45?'hit_heavy':'hit_light';return [n,'stun'+f.stunKind+(f.stunId||0),0];}
  const a=bare&&upperAct(f)?null:f.act;
  {const Q=f.glb;if(Q){if(f.stun>0&&f.stunKind==='down')Q.wasDown=true;else if(Q.wasDown&&!(f.stun>0)){Q.wasDown=false;if(body.clips.getup&&f.z<=0)Q.upT=tick+ms2t(500);}
    if(!a&&f.stun<=0&&Q.upT>tick&&body.clips.getup)return ['getup','getup',.5];}}
  if(a){const nm=String(a.name||''),id=a.def&&a.def.n2d;let c;
    if(id&&(body.clips[id]||window.STDACTS&&STDACTS.is(id)))c=id;   // the body has this very action's clip (own bodies: one per 2D action); standard moves fall back by name (glbClip)
    else if(a.kind==='normal'){const n=parseInt(nm.replace(/\D/g,''),10)||1;c=n>1?'attack_normal_'+n:'attack_normal';}
    else if(a.kind==='ult')c='ultimate';
    else if(a.kind==='transform')c='transform';
    else if(nm==='switch_in')c='switch_in';
    else if(a.kind==='special'){const n=parseInt(nm.replace(/\D/g,''),10)||1;c=n>1?'attack_special_'+n:'attack_special';}
    else if(nm==='defend')c='defend';
    else c=nm||'idle';
    return [c,a,(a.def&&a.def.dur||0)/1000];}
  if(!bare&&f.parry>0)return ['parry','parry',0];
  if(!bare){const pw=f.pw;if(pw&&pw.until>=tick&&glbHas(body,'parry'))return ['parry','pw'+pw.start,0];}   // a parry window (parry.js: Ctrl+Space, AI rolls) plays the parry clip, restarting per parry
  if(!bare&&f.block>0)return ['defend','block',0];
  if(f.snap){const s=f.snap;
    /* a dodge snap (auto dodge / sidestep, your Space dash): the dodge clip for the way it moves compared to the facing
       (frozen during a snap): dodge (forward; Space: dash) / dodge_back / dodge_left / dodge_right; a missing one falls back to dodge */
    if(s.dodge){const r=((Math.atan2(s.ty-s.sy,s.tx-s.sx)-f.face+Math.PI)%TAU+TAU)%TAU-Math.PI,a=Math.abs(r)*180/Math.PI;
      const n=a<45?(s.dodge==='dash'?'dash':'dodge'):a>135?'dodge_back':r>0?'dodge_right':'dodge_left';
      if(glbHas(body,n))return [n,'snap',0];}
    if(Math.cos(Math.atan2(s.ty-f.y,s.tx-f.x)-f.face)<-.3)return ['dodge_back','snap',0];
    return [glbHas(body,'dash')?'dash':'sprint','snap',0];}   // forward snap = the dash clip (own, else the body's dodge); without either, the sprint as before
  if(!canFly(f)&&f.z>8){   // jumps (gravity.js): start while rising fast, then airborne; fast fall keeps `fall`
    if(f.vz>120)return ['jump_start','jump'+(f.jumps||0),0];
    return f.ffall?['fall','fall',0]:['jump_air','fall',0];}
  if(f.landT>tick&&f.z<=0&&f.lean<=.15)return ['jump_land','land',0];
  const air=f.z*K>1.2,G=f.glb;
  if(air&&canFly(f)){   // flight: the strongest of vertical speed and ground speed picks the clip
    const gs=Math.hypot(f.gvx||0,f.gvy||0),vz=f.vz||0;
    if(Math.abs(vz)>GLB_FLY_VZ&&Math.abs(vz)>gs)return glbId(body,vz>0?'fly_incline':'fly_decline');
    if(f.lean>.15)return glbId(body,'fly_'+glbDir(f));
    return ['air','still',0];}
  if(f.lean>.15){if(air)return ['air_move','move',0];
    const d=glbDir(f),sp=(f.spdLv||1)>=2;   // sprint.js: Lv2 / Lv3 = the sprint clip when going forward
    return glbId(body,d==='forward'||(sp&&!body.clips['run_'+d])?(sp?'sprint':'run'):'run_'+d);}   // no own run_<dir> while sprinting: keep the sprint clip
  if(!air&&G&&G.stopT>tick)return glbId(body,'run_stop');
  return [air?'air':'idle','still',0];}
/* Upper body only while moving (Mr D 2026-12-30): parry / block / defend (and any action ticked "Upper body only" in FX Studio 3D)
   on the move leave the hips and legs to the run / jump / flight clip; the action poses the spine and everything above it,
   eased in and out over whatever the legs are doing. Standing still = the whole body plays it, as before. */
const GLB_UP_IN=.07,GLB_UP_OUT=.18;
const glbMoving=f=>f.lean>.15||(!canFly(f)&&f.z>8);
function glbUpBones(G){if(G.upB!==undefined)return G.upB;const sp=G.model.getObjectByName('Spine'),hips=G.model.getObjectByName('Hips');
  if(!sp||!hips||sp.parent!==hips)return G.upB=null;const list=[];sp.traverse(b=>{if(b.isBone)list.push({b,q:new THREE.Quaternion(),p:new THREE.Vector3()});});
  return G.upB={spine:sp,hips,list,kept:false,hq:new THREE.Quaternion()};}
function glbUpTracks(B,name,U){const C=B.upTracks||(B.upTracks={});if(C[name])return C[name];
  const by={};for(const t of B.clips[name].tracks)by[t.name]=t;const it=n=>by[n]?by[n].createInterpolant():null;
  return C[name]={hips:it('Hips.quaternion'),list:U.list.map(e=>({q:it(e.b.name+'.quaternion'),p:it(e.b.name+'.position')}))};}
function glbUpRestore(G){const U=G.upB;if(!U||!U.kept)return;for(const e of U.list){e.b.quaternion.copy(e.q);e.b.position.copy(e.p);}U.kept=false;}
const glbUpQ=new THREE.Quaternion(),glbUpQ2=new THREE.Quaternion(),glbUpV=new THREE.Vector3();
/* after the mixer: blend the action's upper body over the legs' clip. The first spine bone is solved against the hips so the
   chest faces the way it does in the action's own clip, whatever the run's hips are doing. */
function glbUpApply(G,B,dt){const O=G.up;if(!O||!O.on&&O.w<=0)return;const U=glbUpBones(G);if(!U)return;
  O.w=O.on?Math.min(1,O.w+dt/GLB_UP_IN):Math.max(0,O.w-dt/GLB_UP_OUT);if(O.w<=0)return;
  const dur=B.clips[O.name].duration,T=glbUpTracks(B,O.name,U),t=GLB_LOOPS[O.name.split('@')[0]]?O.t%dur:Math.min(O.t,dur);
  for(let i=0;i<U.list.length;i++){const e=U.list[i],k=T.list[i],b=e.b;e.q.copy(b.quaternion);e.p.copy(b.position);
    if(k.q){glbUpQ.fromArray(k.q.evaluate(t));
      if(b===U.spine&&T.hips){glbUpQ2.fromArray(T.hips.evaluate(t));glbUpQ.premultiply(glbUpQ2);glbUpQ.premultiply(U.hq.copy(U.hips.quaternion).invert());}
      b.quaternion.slerp(glbUpQ,O.w);}
    if(k.p&&b!==U.spine)b.position.lerp(glbUpV.fromArray(k.p.evaluate(t)),O.w);}
  U.kept=true;}
/* which clip the legs play and which one the upper body plays this frame -> the main pick; sets G.up */
function glbUpPick(f,B,rdt){const G=f.glb;let p=glbPick(f,B),over=null;const O=G.up||(G.up={on:false,w:0,t:0,id:null,name:null,scale:1});
  const hurt=f.ko||f.stun>0,def=!hurt&&upperDoing(f)&&glbUpBones(G);
  if(def){const name=glbFormClip(B,p[0],f.form3||0);
    if(B.clips[name]){if(O.id!==p[1]){O.id=p[1];O.t=0;}
      else O.t+=(hitstopMs>0?0:rdt)*O.scale;
      O.name=name;O.scale=p[2]>0&&!GLB_LOOPS[name.split('@')[0]]?B.clips[name].duration/p[2]:1;
      const A=f.act;if(A&&(A.hold||A.stance)&&p[1]===A)O.t=A.t*TICK/1000*O.scale;
      if(glbMoving(f)){over=p;if(!O.on&&G.curId===p[1]&&G.act){O.w=1;O.t=G.act.time;}p=glbPick(f,B,true);}}}
  if(!def)O.id=null;
  if(hurt||f.act&&!upperAct(f))O.w=0;
  O.on=!!over;return p;}
/* a looping move's restart id = the clip it really plays, so swapping between names that fall back to the same clip
   (e.g. run_left -> run on a body without run_left) does not restart it */
/* a form's own clip (forms3d.js): <clip>@<form>, for the picked name or the clip it falls back to; else the usual one */
function glbFormClip(B,n,fm){const base=glbClip(B,n);if(!fm)return base;return B.clips[n+'@'+fm]?n+'@'+fm:B.clips[base+'@'+fm]?base+'@'+fm:base;}
function glbId(body,name){return [name,'mv:'+glbClip(body,name),0];}
function glbAnim(f,rdt){const G=f.glb,B=G.body;const p=glbUpPick(f,B,rdt);const name=glbFormClip(B,p[0],f.form3||0);
  /* run_stop: armed when a ground run ends with no move / hit taking over, only on bodies that have the clip */
  const moving=typeof p[1]==='string'&&p[1].indexOf('mv:')===0&&p[0].indexOf('fly_')<0;
  if(G.wasRun&&!moving&&p[1]==='still'&&B.clips.run_stop&&f.z<=0){G.stopT=tick+ms2t(GLB_STOP_MS);G.wasRun=false;return glbAnim(f,0);}
  G.wasRun=moving&&p[0]!=='run_stop';
  if(name!==G.cur||p[1]!==G.curId){const clip=B.clips[name];const act=G.mixer.clipAction(clip);
    const inert=!!settings.rigInert;if(inert)G.mixer.stopAllAction();   // rigpost.js inertialization: the new clip alone, from its first frame
    const loop=!!GLB_LOOPS[name.split('@')[0]];act.reset();act.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,Infinity);act.clampWhenFinished=!loop;
    act.timeScale=p[2]>0&&!loop?clip.duration/p[2]:1;
    const fade=name==='ko'||!G.act?0:p[2]>0?.06:.14;
    if(inert){act.setEffectiveWeight(1);act.play();if(fade>0)rigInertArm(G,p[2]>0?RIG_INERT_ACT_MS:settings.rigInertMs);}
    else{act.play();if(G.act&&G.act!==act)G.act.crossFadeTo(act,fade,false);else act.fadeIn(fade);}
    if(G.up&&!G.up.on&&G.up.id===p[1])act.time=G.upAt=Math.min(clip.duration,G.up.t);   // he stopped mid-action: the whole body picks it up where the arms are
    G.act=act;G.cur=name;G.curId=p[1];
    G.rm=!loop&&clip.userData&&clip.userData.rm||null;G.rmP=[0,0];if(G.rm)glbRMAt(G.rm,Math.min(G.upAt||0,G.rm.t[G.rm.t.length-1]),G.rmP);G.upAt=0;}
  if(settings.rigStride||G.strideR)rigStride(f,G,name,hitstopMs>0?0:rdt);   // rigpost.js: run / walk / sprint at the rate that matches the real ground speed
  if(G.rig)rigRestore(G);   // rigpost.js: last frame's layer nudges off before the clip writes
  glbUpRestore(G);
  G.mixer.update(hitstopMs>0?0:rdt);
  glbUpApply(G,B,hitstopMs>0?0:rdt);
  if(rigOn()||(G.rig&&(G.rig.feetW||G.rig.lookW||G.rig.kept)))rigPost(f,G,hitstopMs>0?0:rdt);   // rigpost.js: inertialization, feet on the ground, look at the target
  if(G.face&&G.face.length)c3dFaceTick(G.faceSt,G.face,c3dMood(G.cur),hitstopMs>0?0:rdt,undefined,settings.rigFace);   // studio characters: blink + the clip's mood
  if(G.swing)c3dSwingTick(G.swing,hitstopMs>0?0:rdt,undefined,(settings.rigSpringCenter||0)/100);   // studio characters: hair / cloth swing (holds still in hit-stop)
  glbSwap(G,hitstopMs>0?0:rdt);
  {const A=f.act;if(A&&(A.hold||A.wu||A.clash||A.stance)&&G.curId===A&&G.act&&(A.freeze||A.gseek)){   // a held action (hold.js): the clip stands on the charge frame / jumps with the loop
    A.gseek=false;const T=Math.min(G.act.getClip().duration,A.t*TICK/1000*G.act.timeScale);G.act.time=T;if(G.rm)G.rmP=glbRMAt(G.rm,Math.min(T,G.rm.t[G.rm.t.length-1]),[0,0]);}}
  if(G.rm&&G.act&&!f.mv3){   // root motion (not while FX Studio 3D movement drives the body): carry the fighter along the clip's ground path (body forward = +Z = facing)
    const q=glbRMAt(G.rm,Math.min(G.act.time,G.rm.t[G.rm.t.length-1]),[0,0]),s=G.model.scale.x;
    const lx=(q[0]-G.rmP[0])*s,lz=(q[1]-G.rmP[1])*s;G.rmP=q;
    if(lx||lz){const r=f.g.rotation.y,wx=lx*Math.cos(r)+lz*Math.sin(r),wz=-lx*Math.sin(r)+lz*Math.cos(r);
      const nx=clamp(f.x+wx/K,30,W-30),ny=clamp(f.y+wz/K,30,H-30);f.g.position.x+=(nx-f.x)*K;f.g.position.z+=(ny-f.y)*K;
      f.x=nx;f.y=ny;f.lx=f.x;f.ly=f.y;}}}
// rise clips (glbPrepRM): gravity.js groundAltitude, each sim tick of the action: the fighter's altitude = where it stood
// + the clip's lift at the action's time, its vertical speed kept so gravity carries the arc on after the action. True =
// the altitude is the clip's this tick.
function glbRiseStep(f){const a=f.act,G=f.glb;if(!a||!G||!a.def||!a.def.n2d)return false;const c=G.body.clips[a.def.n2d],rm=c&&c.userData&&c.userData.rm;
  if(!rm||!rm.y)return false;const ct=Math.min(rm.t[rm.t.length-1],a.t*TICK/1000*c.duration/Math.max(.001,a.def.dur/1000));
  const L=glbRMY(rm,ct)*G.model.scale.x/K;if(a.rz0===undefined){a.rz0=f.z;a.rzl=L;}
  f.z=Math.max(0,a.rz0+L);f.vz=(L-a.rzl)/DT;a.rzl=L;if(f.z>1){f.jumps=Math.max(f.jumps||0,1);f.ffall=false;}return true;}
