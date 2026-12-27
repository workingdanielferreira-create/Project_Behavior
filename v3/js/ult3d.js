'use strict';
/* Tracked ultimate (Daniel 2026-12-05, Blademaster's katana -> nodachi -> greatsword ultimate, previz version D).
   An action whose FX Studio 3D settings carry `track3d` (v3/tools/blademaster/make_kit.py copies it from the .glb's
   pb_body.track3d, built by gen_blademaster.py) plays a clip baked IN PLACE; its movement is this track:
     - x / z / alt per clip frame (fps), metres in the clip's frame (+Z = toward the target, +X = the body's left,
       origin = his hips at the start), alt = height of the feet above the floor;
     - tx / tz = where the target stood in that frame; flash [t0, t1] s = the katana flash step. Before the flash the
       path hangs off where he started, after it off the target, blended across the flash: the flash covers whatever
       the gap is (the trigger needs the target within range_m, 14 m);
     - blinks [s] = blink steps (a ghost where he was, a ring where he lands);
     - hold {keys [[s, m]], release s}: the MAIN target is held from the flash on (pinned where it stood, stunned, no
       knockback), lifted to the keys' heights after the knock-up, released at `release`;
     - burst {t s, damage, radius_m}: every cut opens at once: the main target + anyone within radius_m of it, a heavy
       hit thrown down (it drops and lies down);
     - phases [{t0, t1, hit s, weapon, damage, knockback, elev}]: each beat's damage lands AT its hit time on the main
       target + anyone within BEAT_R_M of it (thrown along / tipped up by elev; the main target is held). Direct, not
       through the swing slash: the flash steps move the hand > 1.2 m a tick, which ends a swing stroke (fx3d.js
       SWING_JUMP_M). make_kit.py also turns them into swing3d.phases = the slash drawn in each weapon's colour.
   He is invulnerable for the whole action (combat.js damage, stun) and its beats are unblockable; no team chain
   (chain3d.js) opens off it. fxlive.js mv3Start / mv3Step run the movement through
   f.mv3 (gravity, root motion and drift stay off while it plays). */
function ut3InRange(f,e,def){const T=def&&def.track3d;if(!T)return true;if(!e||!e.on||e.ko)return false;
  return Math.hypot(f.x-e.x,f.y-e.y,(f.z||0)-(e.z||0))*K<=(+T.range_m||14);}
// the movement plan (fxlive.js mv3Start); false = not a tracked action / no target
function ut3Start(f,def){const T=def&&def.track3d;if(!T||!T.x||!T.x.length)return false;const e=enemyOf(f);if(!e||!e.on||e.ko)return false;
  const s=f.glb&&f.glb.model?f.glb.model.scale.x:1;
  const dx=e.x-f.x,dy=e.y-f.y,d=Math.hypot(dx,dy);const ux=d>1?dx/d:Math.cos(f.face),uy=d>1?dy/d:Math.sin(f.face);
  const P={ut3:T,e,S:{x:f.x,y:f.y},T:{x:e.x,y:e.y},ux,uy,s,fwdYaw:Math.atan2(uy,ux),face:'forward',
    blinks:(T.blinks||[]).map(t=>t*1000),burstDone:false,
    at(ms,out){const n=T.x.length,fi=Math.max(0,Math.min(n-1,ms/1000*T.fps)),i=Math.floor(fi),j=Math.min(n-1,i+1),u=fi-i;
      const L=A=>A[i]+(A[j]-A[i])*u,x=L(T.x),z=L(T.z),al=L(T.alt);
      const t=ms/1000,f0=T.flash?T.flash[0]:0,f1=T.flash?T.flash[1]:0;
      if(t<f0&&this.e.on&&!this.e.ko){this.T.x=this.e.x;this.T.y=this.e.y;}   // the target may still move until the flash
      let w=f1>f0?(t-f0)/(f1-f0):t>=f0?1:0;w=Math.max(0,Math.min(1,w));w=w*w*(3-2*w);
      const lx=this.uy,ly=-this.ux,k=this.s/K;   // the body's left in the sim (x, y)
      const ax=this.S.x+(z*this.ux+x*lx)*k,ay=this.S.y+(z*this.uy+x*ly)*k;
      const bx=this.T.x+((z-T.tz)*this.ux+(x-T.tx)*lx)*k,by=this.T.y+((z-T.tz)*this.uy+(x-T.tx)*ly)*k;
      return out.set((ax+(bx-ax)*w)*K,al*this.s,(ay+(by-ay)*w)*K);}};
  f.face=P.fwdYaw;
  f.mv3={plan:P,act:f.act,last:null,dir:P.fwdYaw,bi:0};
  return true;}
// each tick of the action (fxlive.js mv3Step, before the body is placed): hold the main target, the slash burst
function ut3Step(f,a,ms){const P=f.mv3&&f.mv3.plan,T=P&&P.ut3;if(!T)return;const e=P.e,t=ms/1000,H=T.hold;
  if(H&&H.keys&&H.keys.length&&e.on&&!e.ko&&t>=H.keys[0][0]&&t<H.release){const K_=H.keys;let al=K_[K_.length-1][1];
    for(let i=0;i+1<K_.length;i++)if(t<=K_[i+1][0]){const u=Math.max(0,Math.min(1,(t-K_[i][0])/Math.max(1e-3,K_[i+1][0]-K_[i][0])));
      const y0=K_[i][1],y1=K_[i+1][1];al=y0+(y1-y0)*(y1>y0?1-(1-u)*(1-u):u);break;}   // lifted: eases out at the top
    if(al>.3)al+=Math.sin(t*5.3)*.05;   // a slight bob while it hangs there
    e.held={x:P.T.x,y:P.T.y,z:al/K,until:tick+2};}
  if(typeof ufxStep==='function')ufxStep(f,P,t);   // ult3dfx.js: the light blades, glints, streaks, crater, screen slashes, camera shots
  const ph=T.phases||[];while((P.pi||0)<ph.length&&t>=ph[P.pi||0].hit){const q=ph[P.pi||0];P.pi=(P.pi||0)+1;ut3Beat(f,e,q.damage,q.knockback,q.elev||0);}
  const B=T.burst;if(B&&!P.burstDone&&t>=B.t){P.burstDone=true;e.held=null;
    const r=(+B.radius_m||2.4)/K,tg=[];for(const x of (wild?foesOf(f.side):sides.filter(s=>s!==sides[f.side]).flatMap(s=>s.team)))if(x.on&&!x.ko&&(x===e||Math.hypot(x.x-e.x,x.y-e.y)<=r))tg.push(x);
    for(const x of tg){x.held=null;HIT_TAG='slash';if(x===e)x.cmbN=0;const dx=x.x-f.x,dy=x.y-f.y,d=Math.hypot(dx,dy)||1;
      if(damage(f,x,+B.damage||200,'B',false,null,0,true,{dir:[0,0,0]})!==false){x.vx=dx/d*260;x.vy=dy/d*260;x.vz=Math.min(x.vz,-300);x.stunKind='air';x.stun=Math.max(x.stun,ms2t(1300));}}}}   // drops (a little away from him, never onto him) and lies down; no GROUND SPLAT
// one beat: the main target + every other enemy within BEAT_R_M of it
const BEAT_R_M=2;
function ut3Beat(f,e,dmg,kb,elev){if(!e||!e.on||e.ko)return;const r=BEAT_R_M/K,el=elev*Math.PI/180;
  for(const x of (wild?foesOf(f.side):sides.filter(s=>s!==sides[f.side]).flatMap(s=>s.team))){if(!x.on||x.ko||(x!==e&&Math.hypot(x.x-e.x,x.y-e.y)>r))continue;
    const dx=x.x-f.x,dy=x.y-f.y,d=Math.hypot(dx,dy)||1;HIT_TAG='slash';if(x===e)x.cmbN=0;   // one scripted combo: no combo decay on the main target
    damage(f,x,dmg,dmg>=130?'B':dmg>=60?'H':'M',false,null,x===e?0:kb*PX2D*.35,true,{dir:x===e?[0,0,0]:[dx/d*Math.cos(el),dy/d*Math.cos(el),Math.sin(el)]});}}   // the held target: no push (no LAUNCH / SPIKE)
// fighter.js updFighter (after its physics): a held target stays where the ultimate holds it, stunned
function ut3Held(f){const h=f.held;if(!h)return false;if(tick>h.until||f.ko){f.held=null;return false;}
  f.x=h.x;f.y=h.y;f.z=h.z;f.vx=f.vy=f.vz=0;f.snap=null;f.stun=Math.max(f.stun,ms2t(120));f.stunKind=h.z>5?'air':'stag';if(f.act)endAct(f);return true;}
