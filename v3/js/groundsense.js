'use strict';
/* Ground sense (Daniel 2026-12-05: "identify when characters are literally standing on nothing vs floating"), the game
   side of js/groundcheck.js. Every other drawn frame, each on-field .glb fighter's lowest FOOT point (as drawn: clip,
   Rig Forge 3D placement, air pivot) is measured against the real ground under it: the terrain (gH) minus any crater /
   trench dug there (world3d.js holeAt; the walk height ignores holes). State per fighter, f.gnd:
     {state: 'ground' | 'air' | 'nothing' | 'sunk', gap (m, + = feet above the ground), hole (m dug under the feet),
      air (off the ground is allowed now: jump / fall / launch / flight / a movement lift), clip, t (tick)}
   'air' vs 'nothing' comes from the sim: off the ground on purpose = the fighter is not on the ground in the sim
   (gravity.js onGround) or can fly; feet in the air while the sim says it stands = standing on nothing.
   Ask it with groundState(f) / standingOnNothing(f) / groundGap(f). Settings > Display > Ground check (off by
   default) shows it: a ring under the feet (green / blue / red / amber) + a line from the feet down to the ground, and
   logs each new "standing on nothing" / "sunk" (fighter, clip, cm) to the console and GROUND_LOG. Flags only: nothing
   is moved. */
const GROUND_LOG=[];   // [{t, who, clip, state, cm}] newest last, 100 kept
function groundState(f){return f&&f.gnd?f.gnd.state:'ground';}
function standingOnNothing(f){return groundState(f)==='nothing';}
function groundGap(f){return f&&f.gnd?f.gnd.gap:0;}
function groundAirOk(f){return !onGround(f)||canFly(f);}
function groundSense(f){
  if(!f||!f.on||f.ko||f.gone>0||!f.glb||!f.glb.model||f.phantom){f.gnd=null;groundViz(f,null);return;}
  const G=f.glb;if(G.gsModel!==G.model){G.gsModel=G.model;G.gs=GroundCheck.sampler(G.model);}
  f.gsN=(f.gsN||0)+1;if(f.gnd&&f.gsN%2){groundViz(f,f.gnd);return;}
  f.g.updateMatrixWorld(true);const lo=G.gs.low();if(!isFinite(lo.y)){f.gnd=null;groundViz(f,null);return;}
  const sx=lo.x/K+W/2,sy=lo.z/K+H/2,hole=planetHole(lo.x,lo.z),gy=gH(sx,sy)-hole,gap=lo.y-gy,air=groundAirOk(f);
  const state=GroundCheck.classify(gap,air),prev=f.gnd;
  f.gnd={state,gap,hole,air,clip:G.cur||'',t:tick,x:lo.x,y:lo.y,z:lo.z,gy,run:prev&&prev.state===state?(prev.run||0)+1:1};
  if((state==='nothing'||state==='sunk')&&f.gnd.run===3){const who=f.k&&f.k.name||'fighter',key=who+'|'+f.gnd.clip+'|'+state;
    if(f.gsLast!==key){f.gsLast=key;const e={t:tick,who,clip:f.gnd.clip,state,cm:Math.round(gap*100),hole:Math.round(hole*100)};GROUND_LOG.push(e);if(GROUND_LOG.length>100)GROUND_LOG.shift();
      if(settings.groundCheck)console.info('Ground check: '+who+' '+GroundCheck.STATES[state].label+' in '+(e.clip||'?')+' ('+(e.cm>=0?'+':'')+e.cm+' cm'+(e.hole>3?', over a '+e.hole+' cm deep hole':'')+')');}}
  else if(state==='ground')f.gsLast='';
  groundViz(f,f.gnd);}
// Settings > Display > Ground check: ring under the lowest foot + a line down to the ground
function groundViz(f,g){if(!f)return;let V=f.gsViz;
  if(!settings.groundCheck||!g){if(V){V.ring.visible=V.line.visible=false;}return;}
  if(!V){const ring=new THREE.Mesh(new THREE.RingGeometry(.16,.24,28),new THREE.MeshBasicMaterial({color:0x22c97a,transparent:true,opacity:.95,depthTest:false,side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;ring.renderOrder=40;const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,0,1,0],3));
    const line=new THREE.Line(lg,new THREE.LineBasicMaterial({color:0xff4d5e,depthTest:false,transparent:true}));line.renderOrder=40;scene.add(ring,line);V=f.gsViz={ring,line};}
  const col=new THREE.Color(GroundCheck.STATES[g.state].col);V.ring.material.color.copy(col);V.line.material.color.copy(col);
  V.ring.visible=true;V.ring.position.set(g.x,g.gy+.02,g.z);V.ring.scale.setScalar(g.state==='ground'||g.state==='air'?.8:1.25);
  V.line.visible=g.state!=='ground'&&Math.abs(g.gap)>.02;if(V.line.visible){const a=V.line.geometry.attributes.position;a.setXYZ(0,g.x,g.y,g.z);a.setXYZ(1,g.x,g.gy,g.z);a.needsUpdate=true;V.line.geometry.computeBoundingSphere();}}
function groundSenseAll(){sides.forEach(s=>s.team.forEach(f=>{if(f)groundSense(f);}));}
