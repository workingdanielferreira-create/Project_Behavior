'use strict';
/* Real hit timing (Daniel 2026-12-03, Hands-on core). When an action's hits land, in ms from its start, so defence reads
   the real moment instead of "an attack started < 150 ms ago":
   - DATA (worked out once per action from the character's FX file): every damaging effect of the action at its start_frame
     (+ a technique's swing_ticks), the weapon swing slash (action_settings[a].swing3d) at its start frame; effects that travel
     (motion not attached / orbit / static) arrive after spawn + distance / their speed.
   - MEASURED: each time a real-kit action really lands (fxlive.js fxHit, first contact of an effect on a target; a held
     beam's repeats skipped), its ms into the action is learned (moments within MERGE_MS merge, eased). An action with
     measured moments uses them for its body-bound hits instead of the data; travelling effects keep the data + distance.
     Kept per character between sessions (localStorage HT_KEY).
   Uses: combat.js incoming() (AI dodges / sidesteps, perfect-snap HUD), the HUD Parry / Space keys lighting up, and the TELL:
   a white-hot cross glint on the attacker's weapon tip settings.tellMs (250) before a hit that will reach your fighter.
   Stand-in kits keep their own hits table (def.hits). */
const HT_KEY='pb3.hittime.v1',HT_MERGE_MS=80,HT_EASE=.35,HT_MAX=8;
const htLearn=(()=>{try{return JSON.parse(localStorage.getItem(HT_KEY)||'{}')||{};}catch(e){return {};}})();
let htDirty=0;
function htSave(){if(!htDirty||tick-htDirty<ms2t(2000))return;htDirty=0;try{localStorage.setItem(HT_KEY,JSON.stringify(htLearn));}catch(e){}}
const htPlans=new Map();   // def -> [{ms, travel (sim px/s, 0 = body-bound)}]
const HT_STILL={attached:1,orbit:1,static:1};
// data plan of one real-kit action (cached on the def)
function htPlan(k,def){let p=htPlans.get(def);if(p)return p;p=[];
  const F=(k.src&&k.src.fxkit)||{},n=def.n2d,fm=def.frameMs||16;
  for(const e of F.effects||[]){if(e.enabled===false||e.action!==n||!(e.battle&&e.battle.deals_damage))continue;
    const P=e.params||{},M=e.motion||{};let ms=(+e.start_frame||0)*fm;if(e.prim==='technique')ms+=(+P.swing_ticks||0)*16;
    const travel=HT_STILL[M.kind||'static']?0:Math.max(200,(+M.speed||8)*PX2D/.016);p.push({ms,travel});}
  const S=((F.action_settings||{})[n]||{}).swing3d;if(S&&S.on)p.push({ms:Math.max(0,+S.start_frame||0)*fm,travel:0});
  const SL=((F.action_settings||{})[n]||{}).starline3d;if(SL&&+SL.ignite_ms>0)p.push({ms:+SL.ignite_ms,travel:0});   // starline3d.js: Starfall / Zodiac detonate here
  p.sort((a,b)=>a.ms-b.ms);
  // merge body-bound moments closer than HT_MERGE_MS (one beat)
  const out=[];for(const q of p){const L=out[out.length-1];if(L&&!L.travel&&!q.travel&&q.ms-L.ms<HT_MERGE_MS)continue;out.push(q);}
  htPlans.set(def,out);return out;}
// the moments of the action a fighter is playing: body-bound (measured if known, else data) + travelling (data)
function htMoments(f){const a=f.act;if(!a||!a.def)return null;const d=a.def;
  if(!d.fx2d)return d.hits&&d.hits.length?d.hits.map(h=>({ms:h[0],travel:0,reach:h[3]})):null;
  const plan=htPlan(f.k,d),own=(htLearn[f.key]||{})[d.n2d];
  if(own&&own.length)return own.map(ms=>({ms,travel:0})).concat(plan.filter(q=>q.travel));
  return plan;}
// The attack is live (Daniel 2026-12-27): from its first hit moment on, your stick no longer turns it; only the wind-up
// before it can be steered. Worked out once per action run (f.act.live0 = ms of the first hit, Infinity = none).
function htLive(f){const a=f&&f.act;if(!a)return false;if(a.live0==null){const M=htMoments(f);a.live0=M&&M.length?Math.min(...M.map(q=>q.ms)):Infinity;}
  return a.t*TICK>=a.live0-TICK;}
/* The next hit of f's running action on t: {dt (ms from now), i (moment index), travel} or null.
   lead = how far ahead to look (ms); skip = {moment index: 1} to pass over (moments already told). Body-bound hits only count while t is near enough for them to reach it. */
function htNext(f,t,lead,skip){const M=htMoments(f);if(!M||!M.length||!t)return null;const a=f.act;if(a.kind==='react')return null;
  const now=a.t*TICK,d=Math.hypot(f.x-t.x,f.y-t.y),dz=Math.abs((f.z||0)-(t.z||0));let best=null;
  for(let i=0;i<M.length;i++){const q=M[i];let dt=q.ms-now;
    if(q.travel){if(dt<-1500)continue;dt=Math.max(dt,0)+d/q.travel*1000;if(d>3200)continue;}
    else{const mv=a.def.move3d||a.def.lunge||f.snap;const r=q.reach>0?q.reach+40:mv?1400:Math.max((f.k.reach||120)*1.6,260);if(d>r||dz>(mv?3000:420))continue;}   // an action that moves (move3d / lunge / a dash) closes the gap itself
    if(a.wu&&a.wu.left>0&&q.ms>=a.wu.at*TICK)dt+=a.wu.left*TICK;   // a wind-up still holding delays it
    if(dt<=0||dt>lead||skip&&skip[i])continue;if(!best||dt<best.dt)best={dt,i,travel:q.travel};}
  return best;}
// fxlive.js fxHit: a real-kit effect just landed on a target: learn the moment of each new beat of the action
function htNote(f,inst){const a=f&&f.act;if(!a||!a.def||!a.def.fx2d||a.kind==='react'||a.hold&&a.hold.mode!=='once')return;
  const M=inst&&inst.fx&&inst.fx.motion;if(M&&!HT_STILL[M.kind||'static'])return;   // travelling: its time depends on the distance
  const ms=a.t*TICK,prev=a.htLast;a.htLast=ms;if(prev!=null&&ms-prev<HT_MERGE_MS)return;   // one beat: hits less than HT_MERGE_MS after the action's last landed hit (a beam, a flurry) are the same beat
  const n=a.def.n2d,K=htLearn[f.key]||(htLearn[f.key]={}),L=K[n]||(K[n]=[]);
  let j=L.findIndex(m=>Math.abs(m-ms)<HT_MERGE_MS);
  if(j>=0)L[j]=Math.round(L[j]+(ms-L[j])*HT_EASE);else{L.push(ms);L.sort((x,y)=>x-y);if(L.length>HT_MAX)L.shift();}
  htDirty=htDirty||tick;}
/* ---- the tell: a cross glint on the attacker before a hit that will reach your fighter ---- */
function htTick(){htSave();if(!settings.tellOn||level==='watch')return;const me=sides[0].team[sides[0].on];if(!me||me.ko||!me.on)return;
  for(const a of foesOf(0)){if(!a||a.ko||!a.on||a.phantom||!a.act||a.gone>0)continue;
    const seen=a.act.tells||(a.act.tells={});let n;while((n=htNext(a,me,settings.tellMs,seen))){seen[n.i]=1;if(ppOn()&&settings.ppRingOn)SND.glint(a);else htGlint(a,n.dt);}}}   // parryphase.js: the ring is the cue, the glint keeps its sound   // every moment due within the lead, once each
// is a hit on your fighter due within the tell time? (HUD keys light up)
function htThreat(me){if(!me)return false;for(const a of foesOf(0))if(a&&!a.ko&&a.on&&a.act&&htNext(a,me,settings.tellMs))return true;return false;}
const _htP=new THREE.Vector3();
function htGlint(f,dt){SND.glint(f);const b=f.glb&&f.glb.model&&(f.glb.model.getObjectByName('WeaponTip_R')||f.glb.model.getObjectByName('RightHand'));
  const g=new THREE.Group(),core=add(0xffffff,1),rim=add(f.k.fx,.9);
  const mk=(w,h,m,r)=>{const s=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m);s.rotation.z=r;g.add(s);};
  mk(.05,1.5,core,0);mk(.05,1.5,core,Math.PI/2);mk(.11,.7,rim,Math.PI/4);mk(.11,.7,rim,-Math.PI/4);
  const dur=Math.max(.12,dt/1000);
  const place=()=>{if(b){b.getWorldPosition(_htP);g.position.copy(_htP);}else g.position.copy(VA(f.x,f.y,f.z,1.4));g.quaternion.copy(cam.quaternion);};
  place();temp(g,dur,u=>{place();const s=u<.25?u/.25:u<.6?1:1-(u-.6)/.4;g.scale.setScalar(.25+.85*s);g.rotation.z=0;core.opacity=s;rim.opacity=.9*s;});}
/* ---- enemy wind-up (Daniel 2026-12-03): an AI attack on your fighter whose first hit would land sooner than the tell lead
   plays normally to halfway to that hit, then HOLDS the coil pose (body clip, FX lane and 3D movement paused: a.freeze)
   until the glint has had settings.tellMs, then strikes. Your own attacks and AI vs AI (Watch) keep full speed. ---- */
function htWindup(f,a){if(!settings.windupOn||!settings.tellOn||level==='watch'||!a||a.kind==='react'||a.hold)return;
  const me=sides[0].team[sides[0].on];if(!me||me===f||me.ko||f.side===me.side&&!f.dummy||enemyOf(f)!==me)return;
  const n=htNext(f,me,1e9);if(!n||n.travel)return;   // shots: their flight gives the lead
  const lack=settings.tellMs-n.dt;if(lack<TICK)return;
  a.wu={at:Math.floor(n.dt/2/TICK),left:ms2t(lack)};}
// fighter.js action timeline: true while the wind-up holds (the action's clock stands still)
function htWindStep(f,a){const w=a.wu;if(!w)return false;if(w.left>0&&a.t>=w.at){w.left--;a.freeze=true;return true;}a.freeze=false;if(w.left<=0)a.wu=null;return false;}
