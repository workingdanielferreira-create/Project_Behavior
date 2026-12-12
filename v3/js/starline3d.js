'use strict';
/* Starlines: Sueko's signature mechanic (2026-12-12; Daniel gave the design freedom: "a unique mechanism ... fun to
   play, and engaging to play against").

   Sueko flies and fights with beams. Every beam he marks with `starline3d.draw` leaves a STARLINE where it passed: a
   thin gold line hanging in the air along the beam's path (scene metres, 3D, so a beam fired down from the sky leaves
   a slanted line). Lines are harmless on their own and last `life_ms`; he keeps at most `max_lines` (the oldest fades).
   Two lines passing within `cross_m` of each other make a CROSSING (a bright four-point star marks it).

   STARFALL (an action with `starline3d.ignite_ms`, his L): the moment it starts, every line he has is PRIMED (it turns
   white and shivers = the tell), then at ignite_ms they all detonate along their whole length:
     - a foe within `width_m` of a line takes `dmg` (two lines at most count);
     - within `nova_m` of a crossing: + `nova_dmg` and a launch;
     - inside a triangle of three lines (seen from above, within the lines' heights): CONSTELLATION, + `cage_dmg`
       and held `cage_stun_ms`.
   With no lines, Starfall is a short nova round Sueko (`empty_dmg`, pushes rushers off him).
   Ultimate ZODIAC (`starline3d.zodiac`): at at_ms three lines fall from the sky in a triangle round the target
   (side_m), primed at once, and everything detonates at ignite_ms: a constellation unless the target gets out.

   Counterplay (the point of the design): every line is visible long before it can hurt; detonation always has a tell
   (the priming flash + Sueko's snap); hitting Sueko before the snap FIZZLES it (the lines stay, unprimed); and DASHING
   through a line (Space snap / dodge i-frames) CUTS it - one cut side breaks a constellation. Parry & block work on
   the detonation like on any hit.

   Data: fxkit `starlines3d` (STAR_DEF below, kit level) + action_settings[a].starline3d {draw | ignite_ms | zodiac}
   (realkits.js: k.star / def.star). Runs from main.js simTick (starTick, after the FX), startAct (starStart),
   clearAll (starClear). Condition `starlines` (conds3d.js): lines held / target near a line, for the AI. */
const STAR_DEF={life_ms:7000,max_lines:3,min_len_m:2.5,max_len_m:26,width_m:1.1,cross_m:2.0,nova_m:2.2,
  dmg:34,nova_dmg:40,cage_dmg:55,cage_stun_ms:900,empty_dmg:18,empty_m:4.5,color:'#ffd36b',cut:true};
function starCfg(S){if(!S||typeof S!=='object'||S.enabled===false)return null;const c={};
  for(const k in STAR_DEF){const d=STAR_DEF[k],v=S[k]===undefined?d:S[k];c[k]=typeof d==='number'?(isFinite(+v)?+v:d):typeof d==='boolean'?v!==false:v;}
  c.max_lines=Math.max(1,Math.round(c.max_lines));return c;}
const STARS=[];   // every live line: {f (owner), A, B (THREE.Vector3, scene m), born, live (beam still drawing), inst, primed, zod, g (mesh group), dead}
const _sv=new THREE.Vector3(),_sw=new THREE.Vector3();
function starClear(){for(const l of STARS)if(l.g)scene.remove(l.g);STARS.length=0;if(typeof STAR_MARKS!=='undefined')STAR_MARKS.forEach(m=>m.visible=false);}
function starsOf(f){return STARS.filter(l=>l.f===f&&!l.dead);}
// a line's mesh: white core + gold glow + a star at each end (MeshBasic additive; the planet bend applies to it)
const _cyl=new THREE.CylinderGeometry(1,1,1,8,1,true),_oct=new THREE.OctahedronGeometry(1,0);
function starMesh(l,col){const g=new THREE.Group();
  const core=new THREE.Mesh(_cyl,add(0xffffff,.85)),glow=new THREE.Mesh(_cyl,add(col,.45));
  const n1=new THREE.Mesh(_oct,add(col,.95)),n2=new THREE.Mesh(_oct,add(col,.95));
  g.add(core,glow,n1,n2);g.userData={core,glow,n1,n2};scene.add(g);return g;}
function starPlace(l){const u=l.g.userData,d=_sv.subVectors(l.B,l.A),len=Math.max(.01,d.length());
  const mid=_sw.copy(l.A).addScaledVector(d,.5),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.clone().normalize());
  for(const m of [u.core,u.glow]){m.position.copy(mid);m.quaternion.copy(q);}
  u.core.scale.set(.025,len,.025);u.glow.scale.set(.09,len,.09);u.n1.position.copy(l.A);u.n2.position.copy(l.B);}
function starNew(f,A,B,extra){const S=f.k.star;const l=Object.assign({f,A:A.clone(),B:B.clone(),born:tick,live:false,primed:null,dead:false,zod:false},extra||{});
  l.g=starMesh(l,hexInt(S.color,0xffd36b));starPlace(l);STARS.push(l);return l;}
// keep at most max_lines settled lines per owner (zodiac lines come on top, they never push the others out)
function starCap(f){const S=f.k.star,L=STARS.filter(l=>l.f===f&&!l.dead&&!l.live&&!l.zod&&!l.primed);
  while(L.length>S.max_lines){const o=L.shift();o.dead=true;o.fadeAt=tick;}}
function starKill(l,how){if(l.dead)return;l.dead=true;l.fadeAt=tick;
  if(how==='cut'){const P=_sv.copy(l.A).lerp(l.B,.5);for(let i=0;i<10;i++)starSpark(l.A.clone().lerp(l.B,Math.random()),0xffffff,.25,.35);starSpark(P,hexInt(l.f.k.star.color,0xffd36b),.6,.3);}}
// a short-lived additive star / burst at a scene point
function starSpark(P,col,r,dur){const m=new THREE.Mesh(_oct,add(col,.95));m.position.copy(P);m.rotation.set(Math.random()*3,Math.random()*3,0);
  temp(m,dur,u=>{const s=r*(1-u*.7);m.scale.setScalar(Math.max(.01,s));m.material.opacity=.95*(1-u);m.rotation.y+=.2;});}
function starBurst(P,col,r,dur){const m=new THREE.Mesh(new THREE.SphereGeometry(1,16,10),add(col,.6));m.position.copy(P);
  temp(m,dur,u=>{m.scale.setScalar(.15+u*r);m.material.opacity=.6*(1-u)*(1-u);});
  const ring=new THREE.Mesh(new THREE.RingGeometry(.86,1,40),add(0xffffff,.85));ring.position.copy(P);ring.lookAt(cam.position);
  temp(ring,dur*.8,u=>{ring.scale.setScalar(.2+u*r*1.4);ring.material.opacity=.85*(1-u);});}

/* geometry */
// closest points of segments AB and CD -> {d, P (midpoint between them)}
function starSegSeg(A,B,C,D){const u=B.clone().sub(A),v=D.clone().sub(C),w=A.clone().sub(C);
  const a=u.dot(u),b=u.dot(v),c=v.dot(v),d=u.dot(w),e=v.dot(w),den=a*c-b*b;let s,t;
  if(den<1e-9){s=0;t=c>1e-9?clamp(e/c,0,1):0;}else{s=clamp((b*e-c*d)/den,0,1);t=clamp((a*e-b*d)/den,0,1);}
  for(let i=0;i<2;i++){t=c>1e-9?clamp((b*s+e)/c,0,1):0;s=a>1e-9?clamp((b*t-d)/a,0,1):0;}
  const P=A.clone().addScaledVector(u,s),Q=C.clone().addScaledVector(v,t);return {d:P.distanceTo(Q),P:P.add(Q).multiplyScalar(.5)};}
function starCrossings(L,cross){const out=[];for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){const r=starSegSeg(L[i].A,L[i].B,L[j].A,L[j].B);if(r.d<=cross)out.push({P:r.P,i,j});}return out;}
// seen from above (x / z): is P inside a triangle made by three of the lines (their pairwise crossings on the ground plan)?
function starCaged(L,P){if(L.length<3)return false;const X=(A,B,C,D)=>{const r=(B.x-A.x)*(D.z-C.z)-(B.z-A.z)*(D.x-C.x);if(Math.abs(r)<1e-9)return null;
    const s=((C.x-A.x)*(D.z-C.z)-(C.z-A.z)*(D.x-C.x))/r,t=((C.x-A.x)*(B.z-A.z)-(C.z-A.z)*(B.x-A.x))/r;
    return s>=-.05&&s<=1.05&&t>=-.05&&t<=1.05?{x:A.x+(B.x-A.x)*s,z:A.z+(B.z-A.z)*s}:null;};
  const side=(p,a,b)=>(b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x);
  for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++)for(let k=j+1;k<L.length;k++){const a=L[i],b=L[j],c=L[k];
    const p1=X(a.A,a.B,b.A,b.B),p2=X(b.A,b.B,c.A,c.B),p3=X(c.A,c.B,a.A,a.B);if(!p1||!p2||!p3)continue;
    const lo=Math.min(a.A.y,a.B.y,b.A.y,b.B.y,c.A.y,c.B.y)-2.5,hi=Math.max(a.A.y,a.B.y,b.A.y,b.B.y,c.A.y,c.B.y)+2.5;if(P.y<lo||P.y>hi)continue;
    const d1=side(P,p1,p2),d2=side(P,p2,p3),d3=side(P,p3,p1);if((d1>=0&&d2>=0&&d3>=0)||(d1<=0&&d2<=0&&d3<=0))return true;}
  return false;}
// a fighter's body as a segment (feet to crown): lines hit / are cut by the whole body, not just its chest
function starBody(e){const h=e.h||0;return [VA(e.x,e.y,e.z,.12+h),VA(e.x,e.y,e.z,1.72+h)];}
function starTouch(e,l){const b=starBody(e);return starSegSeg(l.A,l.B,b[0],b[1]).d;}
// condition `starlines` (realkits.js realCond): f holds at least n settled lines; near_m > 0 = and e's body is that close to one
function starCond(f,e,n,near){const L=starsOf(f).filter(l=>!l.live);if(L.length<n)return false;if(!(near>0))return true;
  return L.some(l=>starTouch(e,l)<=near);}

/* startAct (combat.js): Starfall primes every line; Zodiac queues its triangle */
function starStart(f,def,a){const C=def&&def.star,S=f.k.star;if(!C||!S)return;
  if(C.ignite_ms>0){a.star={ignite:+C.ignite_ms,done:false,zod:C.zodiac||null,zodDone:false};
    for(const l of starsOf(f)){l.primed=a;l.live=false;}
    if(f.side===0||enemyOf(f).side===0)SND.glint(f);}}
// Zodiac: three lines fall round the target in a triangle (side side_m), extended past the corners so they cross there
function starZodiac(f,a,Z){const e=enemyOf(f);if(!e||e.ko||!e.on)return;const C=bodyC(e),side=+Z.side_m||7.5,R=side/Math.sqrt(3),ext=+Z.ext_m||1.6;
  const th=Math.random()*TAU,P=[0,1,2].map(i=>new THREE.Vector3(C.x+Math.cos(th+i*TAU/3)*R,C.y+(i-1)*.35,C.z+Math.sin(th+i*TAU/3)*R));
  [0,1,2].forEach(i=>later(i*110,()=>{if(f.ko||!f.on||f.act!==a)return;const A=P[i],B=P[(i+1)%3],d=B.clone().sub(A).normalize();
    const A2=A.clone().addScaledVector(d,-ext),B2=B.clone().addScaledVector(d,ext);const l=starNew(f,A2,B2,{zod:true});l.primed=a;
    // the falling star that lays it: a streak from high above onto the line's middle
    const M=A2.clone().lerp(B2,.5),top=M.clone().add(new THREE.Vector3(rnd(-3,3),14,rnd(-3,3)));if(typeof fx_streak==='function')fx_streak(top,M,hexInt(f.k.star.color,0xffd36b),.12);
    starBurst(M,0xffffff,1.6,.35);SND.blink(f,.8);}));
  if(f.side===0||e.side===0)callout('ZODIAC','Get out of the triangle',cssc(f.k.fx),.8,true);}

/* the detonation */
function starIgnite(f,a){const S=f.k.star,L=STARS.filter(l=>l.f===f&&!l.dead&&l.primed===a);const col=hexInt(S.color,0xffd36b);
  shake=Math.max(shake,.45);if(typeof flash==='function')flash(.12);SND.brk(f);
  if(!L.length){   // empty Starfall: a nova round Sueko that pushes rushers off him
    const O=bodyC(f);starBurst(O,col,S.empty_m,.4);
    for(const e of foesOf(f.side)){if(!e||e.ko||!e.on)continue;const P=bodyC(e);if(P.distanceTo(O)>S.empty_m)continue;
      const dx=e.x-f.x,dy=e.y-f.y,d=Math.hypot(dx,dy)||1;HIT_TAG='starline';damage(f,e,S.empty_dmg,'M',false,null,180,false,{dir:[dx/d*.9,dy/d*.9,.42]});}
    return;}
  const X=starCrossings(L,S.cross_m);
  for(const l of L){const d=_sv.subVectors(l.B,l.A),n=Math.max(2,Math.round(d.length()/1.6));
    for(let i=0;i<=n;i++)later(i*14,()=>starBurst(l.A.clone().addScaledVector(d.clone(),i/n),i%2?col:0xffffff,rnd(.7,1.2),.32));}
  for(const x of X)later(60,()=>{starBurst(x.P,0xffffff,S.nova_m*1.3,.5);starBurst(x.P,col,S.nova_m*.9,.7);});
  for(const e of foesOf(f.side)){if(!e||e.ko||!e.on||e.gone>0)continue;const P=bodyC(e);
    let near=0,nl=null;for(const l of L){const dd=starTouch(e,l);if(dd<=S.width_m){near++;if(!nl)nl=l;}}
    const nova=X.some(x=>x.P.distanceTo(P)<=S.nova_m),cage=starCaged(L,P);
    if(!near&&!nova&&!cage)continue;
    let dmg=S.dmg*Math.min(2,near),w=near?'M':'L',dir=null;
    if(nl){const ab=_sv.subVectors(nl.B,nl.A),t=clamp(_sw.subVectors(P,nl.A).dot(ab)/Math.max(1e-6,ab.lengthSq()),0,1),Q=nl.A.clone().addScaledVector(ab,t),o=P.clone().sub(Q);o.y=Math.max(o.y,.3);o.normalize();dir=[o.x,o.z,o.y];}
    if(nova){dmg+=S.nova_dmg;w='B';dir=[dir?dir[0]*.4:0,dir?dir[1]*.4:0,1];}
    if(cage){dmg+=S.cage_dmg;w=nova?'B':'H';}
    const dl=dir?Math.hypot(dir[0],dir[1],dir[2])||1:1;HIT_TAG='starline';const hit=damage(f,e,dmg,w,false,null,0,false,{dir:dir?[dir[0]/dl,dir[1]/dl,dir[2]/dl]:[0,0,1]});
    if(hit&&cage){stun(e,S.cage_stun_ms,'stag');e.vx*=.2;e.vy*=.2;}
    if(hit&&(f.side===0||e.side===0))callout(cage?'CONSTELLATION':nova?'NOVA':'STARFALL',cage?'Caged inside the stars':nova?'Caught on a crossing':'',cage?'#fff1b8':cssc(f.k.fx),cage?.9:.6,!cage);}
  for(const l of L)starKill(l,'spent');}

/* per sim tick (main.js simTick, after the FX ran) */
function starTick(){const all=training?[sides[0].team[sides[0].on]].concat(trainDummies()):onField();
  for(const f of all){if(!f||!f.k||!f.k.star)continue;const S=f.k.star;
    // 1) beams marked `draw` lay their line while they fly (the longest reach they had; tail at the hand)
    if(f.on&&!f.ko){const seen=new Set();
      for(const x of fxWorld(f)){if(x.prim!=='beam'||!x.T||!x.H)continue;const fx=x.inst.fx||{};const D=f.k.starDraw;if(!D||!D[fx.action])continue;
        let l=x.inst._star;seen.add(x.inst);
        // A = where the beam left the palm (first seen); the line runs along the beam's CURRENT direction as far as its
        // head has reached (a travelling bolt carries its tail away, a held beam grows / turns), capped at max_len_m
        if(x.T.distanceTo(x.H)<.3)continue;
        if(!l||l.dead){l=x.inst._star=starNew(f,x.T,x.H,{live:true,inst:x.inst});}
        // once the beam has struck a foe the line is aimed through that spot (the 3D beam can pass above / below a body
        // its width still hits), so two beams that both connect cross where the target stood
        const dir=x.inst._starHit?_sv.subVectors(x.inst._starHit,l.A).normalize():_sv.subVectors(x.H,x.T).normalize(),reach=Math.min(S.max_len_m,Math.max(l.A.distanceTo(l.B),_sw.subVectors(x.H,l.A).dot(dir)));
        l.B.copy(l.A).addScaledVector(dir,reach);starPlace(l);}
      for(const l of STARS)if(l.f===f&&l.live&&!seen.has(l.inst)){l.live=false;l.born=tick;if(l.A.distanceTo(l.B)<S.min_len_m)starKill(l,'short');}
      starCap(f);}
    // 2) Starfall / Zodiac in the action that primed them
    const a=f.act;if(a&&a.star&&!a.star.done){const ms=a.t*TICK;
      if(a.star.zod&&!a.star.zodDone&&ms>=(+a.star.zod.at_ms||0)){a.star.zodDone=true;starZodiac(f,a,a.star.zod);}
      if(ms>=a.star.ignite){a.star.done=true;starIgnite(f,a);}}
    // a Starfall cut before its snap fizzles: the lines stay, unprimed
    {let fz=false;for(const l of STARS)if(l.f===f&&l.primed&&!l.dead&&(f.act!==l.primed||f.ko||!f.on)){l.primed=null;fz=true;}
      if(fz&&f.on&&!f.ko&&(f.side===0||enemyOf(f).side===0))callout('FIZZLE','Starfall cut off','#9aa4c8',.5,true);}
    // 3) a foe dashing through a line cuts it
    if(S.cut)for(const e of foesOf(f.side)){if(!e||e.ko||!e.on||!(e.snap||e.iframe>0))continue;
      {let cut=0;for(const l of STARS)if(l.f===f&&!l.dead&&!l.live&&starTouch(e,l)<=S.width_m){starKill(l,'cut');cut++;}if(cut&&(e.side===0||f.side===0))callout('CUT',cut>1?cut+' starlines broken':'Starline broken',cssc(e.k.fx),.5,true);}}}
  // 4) life, fading, the look (primed = white and shivering, the last second = blinking out)
  for(let i=STARS.length-1;i>=0;i--){const l=STARS[i],S=l.f.k.star;
    if(!l.dead&&!l.live&&!l.primed&&tick-l.born>ms2t(S.life_ms)){l.dead=true;l.fadeAt=tick;}
    if(!l.dead&&(!l.f.on||l.f.ko)&&!l.live){l.dead=true;l.fadeAt=tick;}
    const u=l.g.userData;
    if(l.dead){const k=1-(tick-l.fadeAt)/ms2t(220);if(k<=0){scene.remove(l.g);STARS.splice(i,1);continue;}u.core.material.opacity=.85*k;u.glow.material.opacity=.45*k;u.n1.material.opacity=u.n2.material.opacity=.95*k;continue;}
    const left=ms2t(S.life_ms)-(tick-l.born),blink=!l.live&&!l.primed&&left<ms2t(1000)?(Math.sin(tick*.6)>0?.35:1):1;
    const pr=!!l.primed,sh=pr?.035+Math.sin(tick*1.7)*.02:.025,gw=pr?.16+Math.sin(tick*1.3)*.05:.09;
    u.core.scale.x=u.core.scale.z=sh;u.glow.scale.x=u.glow.scale.z=gw;u.glow.material.color.setHex(pr?0xffffff:hexInt(S.color,0xffd36b));
    u.core.material.opacity=.85*blink;u.glow.material.opacity=(pr?.6:.4)*blink;
    const ns=pr?.22:.15;u.n1.scale.setScalar(ns);u.n2.scale.setScalar(ns);u.n1.rotation.y+=.08;u.n2.rotation.y-=.08;}
  starMarks();}
// crossings drawn as bright four-point stars (the player can read where a nova will go off)
const STAR_MARKS=[];
function starMarks(){let n=0;const owners=new Set(STARS.filter(l=>!l.dead&&!l.live).map(l=>l.f));
  for(const f of owners){const L=starsOf(f).filter(l=>!l.live);for(const x of starCrossings(L,f.k.star.cross_m)){
    let m=STAR_MARKS[n];if(!m){m=new THREE.Group();const a=new THREE.Mesh(new THREE.PlaneGeometry(1,.12),add(0xffffff,.9)),b=a.clone();b.rotation.z=Math.PI/2;m.add(a,b);scene.add(m);STAR_MARKS.push(m);}
    m.visible=true;m.position.copy(x.P);m.lookAt(cam.position);m.rotateZ(tick*.05);const pr=L[x.i].primed||L[x.j].primed;m.scale.setScalar(pr?1.6+Math.sin(tick*1.7)*.3:1.1);n++;}}
  for(let i=n;i<STAR_MARKS.length;i++)STAR_MARKS[i].visible=false;}
