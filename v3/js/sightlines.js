'use strict';
/* Clear sight lines + X-ray (split out of the archived cinecam.js, Daniel 2026-12-06: the single-player camera keeps them;
   the Cinematic director and its event / destruction shots are archived in archive/camera_modes_2026-12-06/).
   Daniel 2026-11-26: "avoid all instances of potentially blocking the view of the battle by environmental objects".
   Settings group "Sight lines" (planet on):
   - Sight rays: from the camera to each on-field fighter's feet / chest / head, tested in DRAWN (bent) space against
     every standing pillar / boulder / tree / crystal / column / building near the fight (planet.js planetSight: upright
     cylinders measured from each mesh, world3d.js _sightShapes; a tree = trunk + crown) and against the globe itself.
   - Move first (sightAdjust): every 0.1 s the camera spot is tried swung round the look point (up to Max swing), raised
     (up to Max rise) and pulled in toward the fighters; the clearest spot wins, with a small cost for leaving the shot as
     framed and for changing the pick (no flicker). The offset eases in, so the camera glides round trees.
   - Then fade (sightFade): whatever still cuts a sight ray or stands within 3 m of the camera (foreground clutter)
     dithers out to See-through amount (world3d.js setFade), and comes back once clear.
   - X-ray (xrayRender, after the frame): a fighter still hidden by something solid or the globe's horizon is drawn again
     as a flat team-coloured silhouette where it is behind (depth test "greater"). */
const V3c=THREE.Vector3;
let sightFrame=0;
const SIGHT_H=[.35,1.0,1.65];

/* ---------------------------------------------------------------- sight lines */
function sightFighters(){const [a,b]=onField();const out=[];for(const f of [a,b])if(f&&f.on&&!f.phantom&&out.indexOf(f)<0)out.push(f);return out;}
function sightPoints(fs){const out=[];for(const f of fs)for(const h of SIGHT_H)out.push({f,p:bendP(VA(f.x,f.y,f.z,h))});
  // the space between two fighters (where their FX clash) counts too
  if(fs.length===2){const a=fs[0],b=fs[1];for(const h of [1.0,2.2])out.push({f:null,p:bendP(VA((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,h))});}
  return out;}
const SIGHT_NEAR_M=3;   // anything this close to the camera fades too (foreground clutter)
// segment c -> t (drawn space) against one item's sight shapes: true = blocked
function sightRayItem(c,t,S){const B=S.B,n=S.n,e1=S.e1,e2=S.e2,s=S.s;
  const ax=c.x-B.x,ay=c.y-B.y,az=c.z-B.z,bx=t.x-B.x,by=t.y-B.y,bz=t.z-B.z;
  const cx=ax*e1.x+ay*e1.y+az*e1.z,cy=ax*n.x+ay*n.y+az*n.z,cz=ax*e2.x+ay*e2.y+az*e2.z;
  const tx=bx*e1.x+by*e1.y+bz*e1.z,ty=bx*n.x+by*n.y+bz*n.z,tz=bx*e2.x+by*e2.y+bz*e2.z;
  for(const sh of S.it.sight){const r=sh.r*s,y0=sh.y0*s,y1=sh.y1*s;const dx=tx-cx,dz=tz-cz,A=dx*dx+dz*dz;let t0,t1;
    if(A<1e-9){if(cx*cx+cz*cz>=r*r)continue;t0=0;t1=1;}
    else{const Bq=2*(cx*dx+cz*dz),C=cx*cx+cz*cz-r*r,D=Bq*Bq-4*A*C;if(D<=0)continue;const q=Math.sqrt(D);t0=(-Bq-q)/(2*A);t1=(-Bq+q)/(2*A);}
    t0=Math.max(0,t0);t1=Math.min(1,t1);if(t0>=t1)continue;
    const ya=cy+(ty-cy)*t0,yb=cy+(ty-cy)*t1;if(Math.max(ya,yb)<y0||Math.min(ya,yb)>y1)continue;return true;}
  return false;}
// is drawn point c inside (or within m of) an item's shapes (the camera standing in a tree's crown)?
function sightInside(c,S,m){const B=S.B,s=S.s,ax=c.x-B.x,ay=c.y-B.y,az=c.z-B.z;
  const x=ax*S.e1.x+ay*S.e1.y+az*S.e1.z,y=ax*S.n.x+ay*S.n.y+az*S.n.z,z=ax*S.e2.x+ay*S.e2.y+az*S.e2.z;
  for(const sh of S.it.sight){const r=sh.r*s+m;if(x*x+z*z<r*r&&y>sh.y0*s-m&&y<sh.y1*s+m)return true;}return false;}
// the globe hides t from c (the horizon): the segment dips under the ground
function sightRayGlobe(c,t){if(!PLANET||!world)return false;const R=world.R,ox=world.A.x,oy=-R,oz=world.A.z;
  const dx=t.x-c.x,dy=t.y-c.y,dz=t.z-c.z,L=dx*dx+dy*dy+dz*dz;if(L<1e-9)return false;
  const u=Math.max(0,Math.min(1,((ox-c.x)*dx+(oy-c.y)*dy+(oz-c.z)*dz)/L));
  return Math.hypot(c.x+dx*u-ox,c.y+dy*u-oy,c.z+dz*u-oz)<R-.25;}
function sightExtent(S){let e=0;for(const sh of S.it.sight)e=Math.max(e,sh.r+sh.y1);return e*S.s;}
// the items that could stand between c and the points (rough sphere test first)
function sightNear(L,c,pts){if(!pts.length)return [];let mx=0,my=0,mz=0;pts.forEach(o=>{mx+=o.p.x;my+=o.p.y;mz+=o.p.z;});mx/=pts.length;my/=pts.length;mz/=pts.length;
  const cx=(c.x+mx)/2,cy=(c.y+my)/2,cz=(c.z+mz)/2;let rad=Math.hypot(c.x-mx,c.y-my,c.z-mz)/2;pts.forEach(o=>{rad=Math.max(rad,Math.hypot(o.p.x-cx,o.p.y-cy,o.p.z-cz));});
  return L.filter(S=>{if(S.ext==null)S.ext=sightExtent(S);return Math.hypot(S.B.x-cx,S.B.y-cy,S.B.z-cz)<rad+S.ext+1;});}
// share of sight rays from drawn spot c that something blocks (items + the globe)
function sightBlocked(c,pts,L){if(!pts.length)return 0;const near=sightNear(L,c,pts);let n=0;
  for(const o of pts){if(sightRayGlobe(c,o.p)){n++;continue;}for(const S of near)if(sightRayItem(c,o.p,S)||sightInside(c,S,.3)){n++;break;}}
  return n/pts.length;}

const sight={y:0,r:0,p:0,cy:0,cr:0,cp:0,next:0,faded:new Set(),xr:[false,false]};
// the camera spot tgt (flat) turned yaw round the look point, raised, pulled in toward it
function sightOff(tgt,look,yaw,raise,pull){const dx=tgt.x-look.x,dz=tgt.z-look.z,c=Math.cos(yaw),s=Math.sin(yaw),k=1-pull;
  const o=new V3c(look.x+(dx*c-dz*s)*k,look.y+(tgt.y+raise-look.y)*k,look.z+(dx*s+dz*c)*k);if(o.y<.4)o.y=.4;return o;}
const SIGHT_YAWS=[0,.2,-.2,.4,-.4,.6,-.6,.85,-.85,1.1,-1.1,1.4,-1.4],SIGHT_PULLS=[0,.3,.55];
// NOT called since the fixed third-person camera (Daniel 2026-12-27: nothing in the world moves the camera); kept for reference
function sightAdjust(tgt,look,rdt,snap){
  if(!PLANET||!world||!settings.sightMove){sight.y=sight.r=sight.p=0;const k=1-Math.exp(-4*rdt);sight.cy+=(0-sight.cy)*k;sight.cr+=(0-sight.cr)*k;sight.cp+=(0-sight.cp)*k;
    return (Math.abs(sight.cy)+Math.abs(sight.cr)+Math.abs(sight.cp))>1e-3?sightOff(tgt,look,sight.cy,sight.cr,sight.cp):tgt;}
  const now=performance.now()/1000;
  if(snap||now>=sight.next){sight.next=now+.1;
    const pts=sightPoints(sightFighters()),L=planetSight(90,sightFrame);
    const maxY=Math.max(0,settings.sightMaxDeg)*Math.PI/180,maxR=Math.max(0,settings.sightRaise);
    const base=sightBlocked(bendP(tgt),pts,L);
    if(base===0&&!sight.y&&!sight.r&&!sight.p){}   // clear as framed: stay
    else{let best=null,bs=1e9;const raises=maxR>0?[0,maxR*.5,maxR]:[0];
      for(const yaw of SIGHT_YAWS){if(Math.abs(yaw)>maxY+1e-6)continue;
        for(const raise of raises)for(const pull of SIGHT_PULLS){
          const c=sightOff(tgt,look,yaw,raise,pull);const k=yaw===0&&raise===0&&pull===0?base:sightBlocked(bendP(c),pts,L);
          const sc=k*10+(maxY>0?Math.abs(yaw)/maxY:0)*1.2+(maxR>0?raise/maxR:0)+pull*1.6
            +(Math.abs(yaw-sight.y)+(maxR>0?Math.abs(raise-sight.r)/maxR:0)+Math.abs(pull-sight.p))*.6;
          if(sc<bs){bs=sc;best=[yaw,raise,pull];}}}
      if(best){sight.y=best[0];sight.r=best[1];sight.p=best[2];}}}
  const k=snap?1:1-Math.exp(-3.2*rdt);sight.cy+=(sight.y-sight.cy)*k;sight.cr+=(sight.r-sight.cr)*k;sight.cp+=(sight.p-sight.cp)*k;
  return sightOff(tgt,look,sight.cy,sight.cr,sight.cp);}
// after the camera is placed (drawn space): fade what still blocks, decide who needs the X-ray
function sightFade(rdt){sight.xr[0]=sight.xr[1]=false;if(!PLANET||!world){return;}
  const c=cam.position,fs=sightFighters(),pts=sightPoints(fs),L=planetSight(90,sightFrame),near=sightNear(L,c,pts);
  const want=new Map(),fadeOn=settings.sightFade,lo=Math.max(0,Math.min(1,settings.sightFadePct/100));
  for(const S of near){let hit=sightInside(c,S,SIGHT_NEAR_M);if(!hit)for(const o of pts)if(sightRayItem(c,o.p,S)){hit=true;break;}if(hit&&fadeOn)want.set(S.it,lo);}
  for(const [it] of want)sight.faded.add(it);
  for(const it of Array.from(sight.faded)){const tg=want.has(it)?want.get(it):1;if(it._fk==null)it._fk=1;
    it._fk=tg<it._fk?Math.max(tg,it._fk-rdt*12):Math.min(tg,it._fk+rdt*5);
    if(it.dead){it._fk=1;sight.faded.delete(it);continue;}
    world.setFade(it,it._fk);if(it._fk>=.999&&!want.has(it))sight.faded.delete(it);}
  // X-ray: a fighter still hidden by something solid (not faded) or the horizon
  if(!settings.xrayOn)return;
  for(const o of pts){if(!o.f||sight.xr[o.f.side])continue;if(sightRayGlobe(c,o.p)){sight.xr[o.f.side]=true;continue;}
    for(const S of near)if((S.it._fk==null||S.it._fk>.6)&&sightRayItem(c,o.p,S)){sight.xr[o.f.side]=true;break;}}}
function sightClear(){for(const it of sight.faded){it._fk=1;if(world)world.setFade(it,1);}sight.faded.clear();sight.y=sight.r=sight.p=sight.cy=sight.cr=sight.cp=0;sight.xr[0]=sight.xr[1]=false;}

/* ---------------------------------------------------------------- X-ray silhouettes */
const XRAY_COL=[0x6fd8ff,0xff5a6e];
const xrayMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.55,depthWrite:false,depthFunc:THREE.GreaterDepth,skinning:true,fog:false});
function xrayTag(f){if(f._xrG===f.g)return;f._xrG=f.g;const L=1+f.side;
  f.g.traverse(o=>{const m=o.material;if(!o.isMesh||!m||Array.isArray(m))return;if(m.side===THREE.BackSide||m.transparent||m.blending!==THREE.NormalBlending)return;o.layers.enable(L);});}
function xrayRender(){if(!running||ended||!settings.xrayOn||!(sight.xr[0]||sight.xr[1]))return;
  const fs=sightFighters();fs.forEach(xrayTag);
  const ac=renderer.autoClear,bg=scene.background;renderer.autoClear=false;scene.background=null;scene.overrideMaterial=xrayMat;xrayMat.opacity=Math.max(.05,Math.min(1,settings.xrayPct/100));
  try{for(let s=0;s<2;s++){if(!sight.xr[s])continue;xrayMat.color.setHex(XRAY_COL[s]);cam.layers.set(1+s);renderer.render(scene,cam);}}
  finally{cam.layers.set(0);scene.overrideMaterial=null;scene.background=bg;renderer.autoClear=ac;}}
