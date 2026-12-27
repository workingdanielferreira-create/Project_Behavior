// per creature: bones by role + the four clips as key poses (model frame degrees: [pitch(+ lean fwd / swing hanging limb back), yaw(+ turn left), roll(+ tip right)])
const SPECS={};
const K=(t,e,pose)=>({t,e,pose});
const sp=(names,w,v)=>{const o={};names.forEach((n,i)=>{const k=w[i]!=null?w[i]:w[w.length-1];o[n]=v.map(x=>x*k);});return o;};
const merge=(...a)=>{const o={bones:{}};for(const p of a){if(!p)continue;Object.assign(o.bones,p.bones||{});if(p.root)o.root=p.root;if(p.scale)o.scale=Object.assign(o.scale||{},p.scale);if(p.plant===false)o.plant=false;}return o;};
// add several bone dicts
const spN=(names,w,v)=>{const S=names.reduce((a,_,i)=>a+(w[i]!=null?w[i]:w[w.length-1]),0)||1;return sp(names,w.map(x=>x/S).concat(names.slice(w.length).map(()=>w[w.length-1]/S)),v);};
const B=(...ds)=>{const o={};for(const d of ds)for(const n in d){o[n]=o[n]?o[n].map((v,i)=>v+d[n][i]):d[n].slice();}return o;};

const esc=a=>a.filter(Boolean).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
/* ---------------- biped: hips, spine[], neck, head, arms {L:[u,l,h],R}, legs {L:[u,l,f],R} */
function biped(r,o){o=o||{};const s=r.spine,arm=r.arms,leg=r.legs,sw=o.sw||s.map(()=>1/s.length),big=o.big||1;
  const back=(deg)=>sp(s,sw,[-deg,0,0]);
  const hk=o.hitK||1,ak=o.armHitK||.6;const hitP=(k0)=>{const k=k0*hk,a=k0*ak;return {root:{t:[0,0,-.03*k],...(o.hitRoot?{r:[-o.hitRoot*k,0,0]}:{})},bones:B(back(18*k),{[r.neck]:[-8*k,0,0],[r.head]:[-12*k,4*k,3*k]},
     {[arm.L[0]]:[-14*a,0,10*a],[arm.R[0]]:[-12*a+(o.armComp?18*k:0),0,-12*a],[arm.L[1]]:[-12*a,0,0],[arm.R[1]]:[-10*a,0,0]})};};
  const hd=.42*big;
  const hit={dur:hd,ground:'touch',lag:{[r.head]:.035,[arm.L[0]]:.05,[arm.R[0]]:.05,[arm.L[1]]:.07,[arm.R[1]]:.07},show:[0,.07,.13,.22,hd],
    keys:[K(0,'lin',{}),K(.06*big,'snap',hitP(1)),K(.14*big,'out',hitP(1.18)),K(.26*big,'io',hitP(.25)),K(hd,'io',{})]};
  // die: jolt, knees give, topple backward over the heels, land on the back, bounce, go limp
  const F=o.fall||'back', sgn=F==='back'?-1:1;
  const LG=(a,b,c,d)=>leg?{[leg.L[0]]:a,[leg.R[0]]:b,[leg.L[1]]:c,[leg.R[1]]:d}:{};
  const kneel={bones:LG([-38,0,4],[-30,4,-6],[62,0,0],[50,0,0])};
  const die={dur:1.5*big,ground:'touch',touchFrom:0,digOut:o.digOut,settle:{torsoDrop:1,torso:[...s],loose:esc([r.neck,r.head]),looseMax:15,floppy:esc([...arm.L,...arm.R,...(leg?[...leg.L,...leg.R]:[])].filter(n=>!(o.weapon&&!o.flopWeapon&&arm[o.weapon].includes(n)))),floppyMax:o.limbMax||35,...(o.settle||{})},settleFrom:.97*big,lag:{[r.head]:.06,[arm.L[0]]:.08,[arm.R[0]]:.1,[arm.L[1]]:.12,[arm.R[1]]:.12},
    show:[0,.08,.3,.55,.75,.86,.95,1.1,1.5].map(x=>x*big),
    keys:[K(0,'lin',{}),K(.07*big,'snap',hitP(1.2)),
      K(.32*big,'out',{root:{t:[0,-.1,-.02]},bones:B(back(6),{[r.head]:[10,6,4]},kneel.bones,{[arm.L[0]]:[-20,0,10],[arm.R[0]]:[-15,0,-12]})}),
      // tipping: the whole body pivots over the heels, gravity accelerates it
      K(.62*big,'in',{root:{t:[0,-.14,-.08],r:[sgn*32,8,-6],pivot:[0,0,-.06*-sgn]},bones:B(back(-4),{[r.head]:[18,8,6]},kneel.bones,{[arm.L[0]]:[-55,0,25],[arm.R[0]]:[-48,0,-30],[arm.L[1]]:[-20,0,0],[arm.R[1]]:[-25,0,0]})}),
      K(.86*big,'in3',{root:{t:[0,-.15,-.18*-sgn],r:[sgn*86,14,-10],pivot:[0,0,-.06*-sgn]},bones:B(back(-2),{[r.neck]:[sgn*-10,0,0],[r.head]:[sgn*-14,14,10]},(F==='back'?LG([-28,0,8],[-14,6,-10],[40,0,0],[22,0,0]):LG([4,0,6],[-6,4,-8],[16,0,0],[8,0,0])),F==='back'?{[arm.L[0]]:[-80,0,55],[arm.R[0]]:[-70,0,-60],[arm.L[1]]:[-15,0,0],[arm.R[1]]:[-30,0,0]}:{[arm.L[0]]:[-70,0,30],[arm.R[0]]:[-50,0,-40],[arm.L[1]]:[-40,0,0],[arm.R[1]]:[-20,0,0]})}),
      K(.97*big,'out',{root:{t:[0,-.13,-.19*-sgn],r:[sgn*82,14,-10],pivot:[0,0,-.06*-sgn]},bones:B(back(2),{[r.neck]:[sgn*-6,0,0],[r.head]:[sgn*-4,16,12]},(F==='back'?LG([-14,-4,10],[-20,8,-12],[24,0,0],[40,0,0]):LG([2,0,6],[-4,4,-8],[8,0,0],[16,0,0])),F==='back'?{[arm.L[0]]:[-30,0,74],[arm.R[0]]:[-20,0,-66],[arm.L[1]]:[-24,0,0],[arm.R[1]]:[-12,0,0]}:{[arm.L[0]]:[-80,0,50],[arm.R[0]]:[-60,0,-56],[arm.L[1]]:[-30,0,0],[arm.R[1]]:[-15,0,0]})}),
      K(1.5*big,'io',{root:{t:[0,-.15,-.19*-sgn],r:[sgn*(o.fallDeg||90),18,-12],pivot:[0,0,-.06*-sgn]},bones:B(back((F==='back'?2:-2)+(o.deadBack||0)),F==='back'?{[r.neck]:[-4,10,0],[r.head]:[-8,30,14]}:{[r.neck]:[0,12,0],[r.head]:[0,34,16]},(o.deadLG?LG(...o.deadLG):F==='back'?LG([2,-8,12],[-14,10,-14],[6,0,0],[38,0,0]):LG([2,-6,10],[-2,8,-14],[4,0,0],[16,0,0])),F==='back'?{[arm.L[0]]:[-6+(o.deadArm||0),0,80],[arm.R[0]]:[-10+(o.deadArm||0)+(o.deadArmR||0),0,-62],[arm.L[1]]:[-34,0,0],[arm.R[1]]:[-8,0,0],[arm.R[2]]:[o.deadHand||0,0,0]}:{[arm.L[0]]:[-60+(o.deadArmL||0),10,64],[arm.R[0]]:[-24+(o.deadArmR||0),-10,-70],[arm.L[1]]:[-40,0,0],[arm.R[1]]:[-12,0,0]})})]};
  die.keys.forEach(k=>{if(k.t>(o.fallSide?.4*big:.05))k.pose.plant=false;});   // a side fall keeps the feet down while the knees give
  // fall 'side' (round bodies, birds): the same fall turned into a roll onto one flank
  if(o.fallSide){die.settleFrom=(o.sideSettle||.72)*big;die.settleDur=.3*big;}   // the ragdoll rest takes over during the fall: no limb props the body up mid-air
  if(o.fallSide){const lim=new Set([...arm.L,...arm.R,...(leg?[...leg.L,...leg.R]:[])]),lk=o.sideLimbK??.35;die.keys.forEach(k=>{if(k.t>.3*big&&k.pose.bones)for(const b in k.pose.bones)if(lim.has(b))k.pose.bones[b]=k.pose.bones[b].map(v=>v*lk);});}   // no limb flung up mid-fall
  if(o.fallSide)die.keys.forEach(k=>{const R=k.pose.root;if(R&&R.r&&k.t>.3*big){const a=Math.abs(R.r[0]),sd=o.fallSide;R.r=[R.r[0]*.12,R.r[1]*.5,sd*a];if(R.pivot)R.pivot=[sd*.08,0,0];if(R.t)R.t=[sd*Math.abs(R.t[2]),R.t[1],0];}});
  if(o.dieBones)die.keys.forEach(k=>{if(k.t>(o.dieBonesT??.3)*big){k.pose.bones=k.pose.bones||{};for(const b in o.dieBones){const v=k.pose.bones[b]||[0,0,0];k.pose.bones[b]=v.map((x,i)=>x+o.dieBones[b][i]);}}});   // per-rig fix: e.g. a raised weapon arm dropped for the fall
  const last=die.keys[die.keys.length-1].pose;
  const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  // attack: wind up (weapon arm raised behind), snap down onto the target, overshoot, recover
  const W=o.weapon||'R',A=arm[W],ad=.8*big,ws=W==='R'?1:-1,tw=o.twist||1.6;
  const atk={dur:ad,ground:o.atkGround||'touch',digOut:o.atkDig,lag:{[r.head]:.03,[A[1]]:.03,[A[2]]:.04},show:[0,.18,.3,.36,.4,.5,ad].map(x=>x*big),
    keys:[K(0,'lin',{}),
      K(.3*big,'io',{root:{t:[0,-.025,-.04],r:[0,-12*ws*tw,0]},bones:B(back(10),{[r.head]:[6,8*ws,0]},{[A[0]]:[-125*(o.armK||1),0,-10*ws],[A[1]]:[-30,0,0],[A[2]]:[35,0,0]},{[arm[W==='R'?'L':'R'][0]]:[-30,0,6*ws]})}),
      K(.36*big,'in',{root:{t:[0,-.05,.07],r:[0,8*ws*tw,0]},bones:B(back(-20),{[r.head]:[-4,-4*ws,0]},{[A[0]]:[-40*(o.armK||1)+(o.strikeAdd||0)*.6,0,-6*ws],[A[1]]:[-10,0,0],[A[2]]:[10+(o.strikeWrist||0)*.6,0,0]},{[arm[W==='R'?'L':'R'][0]]:[20*(o.offK==null?1:o.offK),0,6*ws]})}),
      K(.42*big,'out',{root:{t:[0,-.06,.08],r:[0,10*ws*tw,0]},bones:B(back(-26),{[r.head]:[-6,-6*ws,0]},{[A[0]]:[-14*(o.armK||1)+(o.strikeAdd||0),0,-4*ws],[A[1]]:[-4,0,0],[A[2]]:[18+(o.strikeWrist||0),0,0]},{[arm[W==='R'?'L':'R'][0]]:[26*(o.offK==null?1:o.offK),0,6*ws+(o.offOut||0)]})}),
      K(.55*big,'io',{root:{t:[0,-.035,.05],r:[0,6*ws*tw,0]},bones:B(back(-14),{[A[0]]:[-24,0,0],[A[1]]:[-8,0,0]})}),
      K(ad,'io',{})]};
  return {hit,die,dead,attack:atk};}

SPECS.goblin=k=>({root:'Hip_30',plant:[['LegUpper_L_26','LegLower_L_25','Foot_L_24'],['LegUpper_R_29','LegLower_R_28','Foot_R_27']],
  clips:biped({spine:['SpineLower_23','SpineUpper_22'],neck:'Neck_5',head:'Head_4',arms:{L:['ArmUpper_L_11','ArmLower_L_10','Hand_L_9'],R:['ArmUpper_R_20','ArmLower_R_19','Hand_R_18']},legs:{L:['LegUpper_L_26','LegLower_L_25','Foot_L_24'],R:['LegUpper_R_29','LegLower_R_28','Foot_R_27']}},{weapon:'R',armK:.75,armHitK:.4,hitK:.7,armComp:1,fall:'fwd',fallDeg:72,deadArmR:-40,digOut:50,strikeWrist:110,strikeAdd:-35,settle:{torsoDrop:1,floppy:'ArmUpper_L.*|ArmLower_L.*'}})});
/* ---------------- quadrupeds: spine[], neck[], head, jaw, ears[], tail[], legs:[{b:[...], s:+1 left/-1 right, f:true front}] */
function quad(r,o){o=o||{};const big=o.big||1,s=r.spine,n=r.neck,legs=r.legs,ear=r.ears||[],tail=r.tail||[],side=o.side||1;// side the body falls on: +1 = its right
  const sw=s.map(()=>1/s.length),nw=n.map(()=>1/n.length),tw=tail.map((_,i)=>1+i*.4);
  const lagE={};ear.forEach(e=>lagE[e]=.06);tail.forEach((t,i)=>lagE[t]=.03+i*.14/Math.max(1,tail.length));(r.trunk||[]).forEach((t,i)=>lagE[t]=.03+i*.018);
  const head=(p,y,ro)=>B(sp(n,nw,[p,y,ro]),{[r.head]:[p*.6,y*.5,ro*.5]});
  const hitP=k0=>{const k=k0*(o.hitK||1);return {root:{t:[0,0,-.03*k],r:[-4*k,0,0]},bones:B(sp(s,sw,[-6*k,0,0]),head(-22*k,6*k,4*k),...ear.map((e,i)=>({[e]:[-25*k,(i?1:-1)*20*k,0]})),spN(tail,tw,[22*k,0,0]),r.jaw?{[r.jaw]:[12*k,0,0]}:{},sp(r.trunk||[],(r.trunk||[]).map((_,i)=>1+i*.3),[22*k,0,0]))};};
  const hd=.45*Math.min(big,1.15);
  const hit={dur:hd,ground:'touch',lag:Object.assign({[r.head]:.03},lagE),show:[0,.06,.13,.22,hd],
    keys:[K(0,'lin',{}),K(.06,'snap',hitP(1)),K(.13,'out',hitP(1.2)),K(.26,'io',hitP(.2)),K(hd,'io',{})]};
  // die: jolt, the front gives, the body sinks, tips over onto its side, lands, a small bounce, goes limp
  const legPose=(fold,sideK)=>{const o={};legs.forEach((L,i)=>{const b=L.b,up=L.s===side?0:1;const j=(i*37%11)/11-.5;// asymmetry
      if(L.f){o[b[0]]=[0,0,0];o[b[1]]=[-25*fold+j*10,0,0];o[b[2]]=[80*fold+j*14,0,0];if(b[3])o[b[3]]=[30*fold,0,0];}
      else{o[b[0]]=[-12*fold,0,0];o[b[1]]=[-30*fold+j*12,0,0];o[b[2]]=[45*fold,0,0];if(b[3])o[b[3]]=[-20*fold,0,0];}
      // the upper legs droop toward the ground once lying, the lower ones stay out
      if(sideK){o[b[0]]=o[b[0]].map((v,q)=>q===2?v+side*(up?14:-4)*sideK:v);}});return o;};
  const dd=1.6*big,ti=.9*big*(o.tiK||1),piv=[-side*(o.pivot||.13),0,0];
  const die={dur:dd,ground:'touch',touchFrom:0,settle:{torsoDrop:o.torsoDrop==null?1:o.torsoDrop,torso:s,loose:esc([...n,r.head]),looseMax:o.neckMax||30,floppy:esc([r.jaw,...ear,...tail,...(r.trunk||[]),...(o.legFlop?legs.map(L=>L.b.slice(1)).flat():[])]),floppyMax:o.flopMax||45,...(o.settle||{})},settleFrom:o.settleAt!=null?o.settleAt*dd:ti+.1*big,settleDur:o.settleDur,lag:Object.assign({[r.head]:.05},lagE),show:[0,.07,.3,.55,.75,.9,1,1.2,1.6].map(x=>x*big),
    keys:[K(0,'lin',{}),K(.07*big,'snap',hitP(1.25)),
      K(.36*big,'out',{plant:false,root:{t:[0,-(o.sink||.15),0],r:[8,0,side*6]},bones:B(sp(s,sw,[3,0,0]),head(o.trunkUp?-12:10,0,0),legPose(1.25*(o.fold||1)),o.trunkUp?sp(r.trunk,r.trunk.map((_,i)=>1+i*.3),[-14,0,0]):{})}),
      K(.62*big,'in',{plant:false,root:{t:[0,-(o.sink||.15)-.02,0],r:[5,side*4,side*38],pivot:piv},bones:B(head(o.trunkUp?-8:8,0,side*10),legPose(.9*(o.fold||1)),o.trunkUp?sp(r.trunk,r.trunk.map((_,i)=>1+i*.3),[-10,0,0]):{})}),
      K(ti,'in3',{plant:false,root:{t:[0,-.17,0],r:[2,side*6,side*(o.roll||88)],pivot:piv},bones:B(sp(s,sw,[0,side*4,0]),head(-4,side*6,side*26),legPose(.3,.6),spN(tail,tw,[0,side*25,0]))}),
      K(ti+.1*big,'out',{plant:false,root:{t:[0,-.15,0],r:[2,side*6,side*((o.roll||88)-4)],pivot:piv},bones:B(sp(s,sw,[0,side*4,0]),head(-8,side*8,side*20),legPose(.35,.5))}),
      K(dd,'io',{plant:false,root:{t:[0,-.17,0],r:[1,side*7,side*((o.roll||88)+2)],pivot:piv},bones:B(sp(s,sw,[2,side*6,0]),head(6,side*14,side*34),o.deadHead?{[r.head]:o.deadHead}:{},legPose(.25,1),r.jaw?{[r.jaw]:[14,0,0]}:{},...ear.map(e=>({[e]:[20,0,side*20]})),spN(tail,tw,[-10,side*40,0]),sp(r.trunk||[],(r.trunk||[]).map((_,i)=>1+i*.2),[6,side*6,side*8]))})]};
  const last=die.keys[die.keys.length-1].pose;
  const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  const atk=o.attack?o.attack(r,{head,sw,s,n,big}):(()=>{const ad=.85*big,lk=o.lunge||1;return {dur:ad,ground:'touch',lag:Object.assign({[r.head]:.025},lagE),show:[0,.22,.32,.38,.44,.6,ad].map(x=>x*big),
    keys:[K(0,'lin',{}),
      K(.22*big,'io',{root:{t:[0,-.01,-.05*lk],r:[-5*(o.atkRoot??1),0,0]},bones:B(sp(s,sw,[-3*(o.atkSpine??1),0,0]),head(-16,0,0),...ear.map(e=>({[e]:[-30,0,0]})))}),
      K(.34*big,'in',{root:{t:[0,-.03,-.02*lk],r:[2*(o.atkRoot??1),0,0]},bones:B(sp(s,sw,[2*(o.atkSpine??1),0,0]),head(26*(o.atkK||1),0,0),...ear.map(e=>({[e]:[-30,0,0]})))}),
      K(.41*big,'snap',{root:{t:[0,-.01,.05*lk],r:[5*(o.atkRoot??1),0,0]},bones:B(sp(s,sw,[4*(o.atkSpine??1),0,0]),head(34*(o.atkK||1),0,0),r.jaw?{[r.jaw]:[18,0,0]}:{})}),
      K(.49*big,'out',{root:{t:[0,.01,.05*lk],r:[1*(o.atkRoot??1),0,0]},bones:B(sp(s,sw,[1*(o.atkSpine??1),0,0]),head(-14*(o.atkK||1),0,0),r.jaw?{[r.jaw]:[6,0,0]}:{})}),
      K(.6*big,'io',{root:{t:[0,0,.05*lk]},bones:B(head(-6,0,0))}),
      K(ad,'io',{})]};})();
  return {hit,die,dead,attack:atk};}
const P4=(pre,names)=>names.map(n=>pre+n);
SPECS.elk=k=>({root:'RigRoot_01',plant:[['RigLFLeg2_016','RigLFLeg3_017','RigLFLegAnkle_018'],['RigRFLeg2_032','RigRFLeg3_033','RigRFLegAnkle_034'],['RigLBLeg2_04','RigLBLeg3_05','RigLBLegAnkle_06'],['RigRBLeg2_08','RigRBLeg3_09','RigRBLegAnkle_010']],
  clips:quad({spine:['RigSpine1_011','RigSpine2_012','RigChest_013'],neck:['RigNeck1_019','RigNeck2_020','RigNeck3_021'],head:'RigHead_00',jaw:'RigJaw1_022',ears:['RigLEar1_026','RigREar1_028'],tail:['RigTail1_035','RigTail2_036'],
    legs:[{b:['RigLFLeg1_015','RigLFLeg2_016','RigLFLeg3_017','RigLFLegAnkle_018'],s:1,f:1},{b:['RigRFLeg1_031','RigRFLeg2_032','RigRFLeg3_033','RigRFLegAnkle_034'],s:-1,f:1},
          {b:['RigLBLeg1_03','RigLBLeg2_04','RigLBLeg3_05','RigLBLegAnkle_06'],s:1},{b:['RigRBLeg1_07','RigRBLeg2_08','RigRBLeg3_09','RigRBLegAnkle_010'],s:-1}]},{side:1,pivot:.12,atkK:1.7,torsoDrop:1,neckMax:30})});
SPECS.elephant=k=>({plant:[['leftLeg1_LoResUpperLeg_06','leftLeg1_LoResLowerLeg_00','leftLeg1_LoResFoot_07'],['rightLeg1_LoResUpperLeg_09','rightLeg1_LoResLowerLeg_010','rightLeg1_LoResFoot_011'],['leftLeg2_LoResUpperLeg_032','leftLeg2_LoResLowerLeg_033','leftLeg2_LoResFoot_034'],['rightLeg2_LoResUpperLeg_036','rightLeg2_LoResLowerLeg_037','rightLeg2_LoResFoot_038']],
  clips:quad({spine:['spine1_hiResSpine1_01','spine1_hiResSpine2_02','spine1_hiResSpine3_03','spine1_hiResSpine5_05'],neck:['head1_neck_013'],head:'head1_head_014',jaw:'jaw_021',ears:['LeftEar01_015','RrightEar01_018'],tail:['tail1_Joint1_040','tail1_Joint2_041','tail1_Joint3_042'],
    trunk:['proboscis01_022','proboscis02_023','proboscis03_024','proboscis04_025','proboscis05_026','proboscis06_027','proboscis07_028','proboscis08_029','proboscis09_030'],
    legs:[{b:['leftLeg1_LoResUpperLeg_06','leftLeg1_LoResLowerLeg_00','leftLeg1_LoResFoot_07','leftLeg1_LoResToe_08'],s:1,f:1},{b:['rightLeg1_LoResUpperLeg_09','rightLeg1_LoResLowerLeg_010','rightLeg1_LoResFoot_011','rightLeg1_LoResToe_012'],s:-1,f:1},
          {b:['leftLeg2_LoResUpperLeg_032','leftLeg2_LoResLowerLeg_033','leftLeg2_LoResFoot_034','leftLeg2_LoResToe_035'],s:1},{b:['rightLeg2_LoResUpperLeg_036','rightLeg2_LoResLowerLeg_037','rightLeg2_LoResFoot_038','rightLeg2_LoResToe_039'],s:-1}]},
    {side:-1,big:1.35,pivot:.2,sink:.28,deadHead:[0,0,45],trunkUp:1,attack:(r,h)=>{const T=r.trunk,big=1.35,ad=1.1*big,tw=T.map((_,i)=>1+i*.25);const lag={};T.forEach((t,i)=>lag[t]=.02+i*.022);
      return {dur:ad,ground:'touch',lag,show:[0,.3,.45,.52,.6,.8,ad].map(x=>x*big),
        keys:[K(0,'lin',{}),
          K(.42*big,'io',{root:{t:[0,0,-.03],r:[-4,10,0]},bones:B(h.head(-14,14,0),sp(T,tw,[-16,8,0]),{[r.ears[0]]:[0,-30,0],[r.ears[1]]:[0,30,0]})}),// trunk curls up and back to its left
          K(.52*big,'in',{root:{t:[0,-.02,.05],r:[3,-12,0]},bones:B(h.head(10,-16,0),sp(T,tw,[8,-18,0]))}),// whips down and across
          K(.6*big,'out',{root:{t:[0,-.02,.06],r:[3,-14,0]},bones:B(h.head(12,-18,0),sp(T,tw,[6,-24,0]))}),
          K(.82*big,'io',{root:{t:[0,0,.02]},bones:B(h.head(4,-6,0),sp(T,tw,[2,-6,0]))}),K(ad,'io',{})]};}})});
SPECS.rabbit=k=>({attach:[['Bone009_031','Bone008_026'],['Bone027_039','Bone026_029'],['Bone015_00','Bone014_014'],['Bone029_042','Bone024_018']],
  clips:quad({spine:['Bone_03','Bone001_04'],neck:['Bone002_05'],head:'Bone002_05',ears:['Bone018_06','Bone020_09'],tail:[],
    legs:[{b:['Bone012_012','Bone013_013','Bone014_014'],s:1,f:1},{b:['Bone022_016','Bone023_017','Bone024_018'],s:-1,f:1},{b:['Bone007_025','Bone008_026','Bone008_026'],s:1},{b:['Bone025_028','Bone026_029','Bone026_029'],s:-1}]},{side:1,big:.8,pivot:.14,roll:80,torsoDrop:0,attack:(r,h)=>{const ad=.6;const HL=['Bone007_025','Bone025_028'],FL=['Bone012_012','Bone022_016'];// crouch on the hind legs, spring forward head first, land, settle
      return {dur:ad,ground:'touch',lag:{Bone018_06:.05,Bone020_09:.05},show:[0,.16,.24,.29,.34,.44,ad],keys:[K(0,'lin',{}),
        K(.16,'io',{plant:false,root:{t:[0,-.1,-.06],r:[-8,0,0]},bones:B(h.head(-12,0,0),{[HL[0]]:[-25,0,0],[HL[1]]:[-25,0,0],[FL[0]]:[-10,0,0],[FL[1]]:[-10,0,0]},{Bone018_06:[-30,0,0],Bone020_09:[-30,0,0]})}),
        K(.25,'in',{plant:false,root:{t:[0,.04,.3],r:[12,0,0]},bones:B(h.head(18,0,0),{[HL[0]]:[45,0,0],[HL[1]]:[45,0,0],[FL[0]]:[-40,0,0],[FL[1]]:[-40,0,0]},{Bone018_06:[30,0,0],Bone020_09:[30,0,0]})}),
        K(.3,'snap',{plant:false,root:{t:[0,-.02,.34],r:[8,0,0]},bones:B(h.head(24,0,0),{[HL[0]]:[25,0,0],[HL[1]]:[25,0,0],[FL[0]]:[-15,0,0],[FL[1]]:[-15,0,0]})}),
        K(.42,'out',{plant:false,root:{t:[0,-.03,.2],r:[2,0,0]},bones:B(h.head(6,0,0))}),K(ad,'io',{})]};}})});
SPECS.helldrake=k=>({attach:[['footL_52','ankleL_43'],['footR_55','ankleR_47'],['elbowL001_58','elbowL_17'],['elbowR001_60','elbowR_20']],
  clips:quad({spine:['spine1_25','spine2_24','back_23'],neck:['neck1_16','neck2_15','neck3_14','neck4_13'],head:'topjaw_12',jaw:'lowerjaw2_11',tail:['tailtip_26','tail_42','tail2_41','tail3_40','tail4_39','tail5_38','tail6_37','tail7_36','tail8_35','tail9_34','tail10_33','tail11_32','tail12_31','tail13_30','tail14_29','tail15_28','tail16_27'],
    legs:[{b:['shoulderL_19','armL_18','elbowL_17'],s:1,f:1},{b:['shoulderR_22','armR_21','elbowR_20'],s:-1,f:1},{b:['legL_45','kneeL_44','ankleL_43'],s:1},{b:['legR_49','kneeR_48','ankleR_47'],s:-1}]},
    {side:1,big:1.3,pivot:.2,roll:40,fold:2,sink:.45,tiK:.72,settleDur:.38,attack:(r,h)=>{const big=1.3,ad=.95*big;const N=r.neck;return {dur:ad,ground:'touch',lag:{[r.head]:.03,[r.jaw]:.02},show:[0,.25,.38,.44,.5,.7,ad].map(x=>x*big),
      keys:[K(0,'lin',{}),K(.36*big,'io',{root:{t:[0,0,-.08],r:[-5,0,0]},bones:B(sp(N,[.4,.3,.2,.1],[-70,0,0]),{[r.head]:[20,0,0],[r.jaw]:[30,0,0]})}),// rears the neck back, jaws open
        K(.44*big,'in',{root:{t:[0,-.03,.56],r:[3,0,0]},bones:B(sp(N,[.25],[12,0,0]),{[r.head]:[-6,0,0],[r.jaw]:[48,0,0]})}),
        K(.52*big,'snap',{root:{t:[0,-.03,.58],r:[4,0,0]},bones:B(sp(N,[.25],[14,0,0]),{[r.head]:[0,0,0],[r.jaw]:[-8,0,0]})}),// snap shut
        K(.72*big,'io',{root:{t:[0,0,.03]},bones:B(sp(N,[.25],[6,0,0]))}),K(ad,'io',{})]};}})});
/* ---------------- many-legged: body[], head, jaws[], abdomen[], legs:[{b:[..], s}] ; legs curl in when dying */
function bug(r,o){o=o||{};const big=o.big||1,body=r.body||[],ab=r.abdomen||[],legs=r.legs,jaw=r.jaws||[];
  const curl=(k,j)=>{const o2={};legs.forEach((L,i)=>{const a=(i*53%17)/17-.5;L.b.forEach((b,q)=>{o2[b]=[0,0,-L.s*k*(q===0?(o.c0||22):(o.c1||48))*(1+a*.4*j)];});});return o2;};
  const splay=k=>{const o2={};legs.forEach((L,i)=>{o2[L.b[0]]=[0,(i%2?6:-6)*k,L.s*10*k];});return o2;};
  const jawO=a=>{const o2={};jaw.forEach((j,i)=>o2[j]=[0,(i%2?-1:1)*a*(r.jawSide||1),0]);return o2;};
  const hitP=k0=>{const k=k0*(o.hitK||1);return {root:{t:[0,(o.fly?.08:.0)*k,-(o.fly?.14:(o.hitBack||.03))*k],r:[-(o.fly?20:(o.hitR||3))*k,0,0]},bones:B(r.head?{[r.head]:[-14*k,0,0]}:{},o.hitBody?sp(body,[1],[-o.hitBody*k,0,0]):{},sp(ab,[1],[12*k/Math.max(1,ab.length),0,0]),splay((o.splayK||.8)*k),jawO(20*k))};};
  const lag={};legs.forEach((L,i)=>{L.b.forEach((b,q)=>lag[b]=.02+q*.02+(i%3)*.012);});ab.forEach((a,i)=>lag[a]=.04+i*.02);
  const hd=.4*Math.min(big,1.2);const hit={dur:hd,ground:o.fly?'free':'touch',plantAll:1,lag,show:[0,.06,.12,.2,hd],keys:[K(0,'lin',{}),K(.06,'snap',hitP(1)),K(.13,'out',hitP(1.2)),K(.25,'io',hitP(.25)),K(hd,'io',{})]};
  const flip=o.flip||0,dd=1.3*big,ti=.7*big;
  const die={dur:dd,ground:'touch',touchFrom:0,settle:{torsoDrop:o.torsoDrop,torso:body,loose:esc([...legs.map(L=>L.b).flat(),r.head,...ab]),looseMax:25,floppy:[esc(jaw),o.loose].filter(Boolean).join('|'),floppyMax:o.looseMax||45,...(o.settle||{})},settleFrom:ti+.1*big,lag,show:[0,.06,.25,.45,.6,.7,.8,1,1.3].map(x=>x*big),
    keys:[K(0,'lin',{}),K(.06*big,'snap',hitP(1.3)),
      K(.3*big,'out',{plant:false,root:{t:[0,-.05,0],r:[0,0,flip*(o.roll0||.15)]},bones:B(curl(.4,1),jawO(24))}),
      o.roll1?K(.52*big,'in',{plant:false,root:{t:[0,-.08,0],r:[0,0,flip*o.roll1]},bones:B(curl(.6,1),jawO(26))}):null,
      K(ti,'in',{plant:false,root:{t:[0,-.15,0],r:[4,8,flip],pivot:[-Math.sign(flip||1)*.2,0,0]},bones:B(curl(.9,1),sp(ab,[1],[-8,6,0]),jawO(28))}),
      K(ti+.1*big,'out',{plant:false,root:{t:[0,-.13,0],r:[4,8,flip*.97],pivot:[-Math.sign(flip||1)*.2,0,0]},bones:B(curl(1.05,1),jawO(26))}),
      K(dd,'io',{plant:false,root:{t:[0,-.15,0],r:[5,10,flip],pivot:[-Math.sign(flip||1)*.2,0,0]},bones:B(curl(1.15,1.4),sp(ab,[1],[-12,10,4]),jawO(30),r.head?{[r.head]:[14,8,0]}:{})})]};
  die.keys=die.keys.filter(Boolean);
  const last=die.keys[die.keys.length-1].pose;const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  const atk=o.attack(r,{big,lag,jawO});
  return {hit,die,dead,attack:atk};}
SPECS.spider=k=>{const L=(a,s)=>({b:a,s});return {root:'Bone_01',
  plant:[['Bone014_019','Bone015_020','Bone016_021'],['Bone034_023','Bone035_024','Bone036_025'],['Bone018_027','Bone019_028','Bone020_029'],['Bone022_031','Bone023_032','Bone024_033'],['Bone038_035','Bone039_036','Bone040_037'],['Bone042_039','Bone043_040','Bone044_041']],
  clips:bug({head:'Bone003_02',abdomen:['Bone001_042','Bone002_043'],jaws:['Bone009_06','Bone029_014'],
    legs:[L(['Bone013_018','Bone014_019','Bone015_020'],1),L(['Bone033_022','Bone034_023','Bone035_024'],-1),L(['Bone017_026','Bone018_027','Bone019_028'],1),L(['Bone021_030','Bone022_031','Bone023_032'],1),L(['Bone037_034','Bone038_035','Bone039_036'],-1),L(['Bone041_038','Bone042_039','Bone043_040'],-1),
      L(['Bone005_03','Bone006_00','Bone007_04'],1),L(['Bone025_010','Bone026_011','Bone027_012'],-1)]},
    {flip:172,c0:-30,c1:55,roll0:.17,roll1:.24,hitK:1.2,hitR:7,hitBack:.06,splayK:.5,attack:(r,h)=>{const ad=.75,F=['Bone005_03','Bone025_010'],F2=['Bone006_00','Bone026_011'];// the two front arms rear up, then stab down; fangs snap
      return {dur:ad,ground:'touch',lag:{Bone006_00:.02,Bone026_011:.02,Bone007_04:.04,Bone027_012:.04},show:[0,.18,.28,.33,.38,.5,ad],
        keys:[K(0,'lin',{}),K(.28,'io',{root:{t:[0,.02,-.05],r:[-14,0,0]},bones:B({[F[0]]:[-45,0,-10],[F[1]]:[-45,0,10],[F2[0]]:[-20,0,0],[F2[1]]:[-20,0,0]},{[r.abdomen[0]]:[8,0,0]},h.jawO(25))}),
          K(.34,'in',{root:{t:[0,-.02,.1],r:[10,0,0]},bones:B({[F[0]]:[30,0,4],[F[1]]:[30,0,-4],[F2[0]]:[20,0,0],[F2[1]]:[20,0,0]},h.jawO(30))}),
          K(.4,'snap',{root:{t:[0,-.02,.11],r:[11,0,0]},bones:B({[F[0]]:[34,0,4],[F[1]]:[34,0,-4],[F2[0]]:[24,0,0],[F2[1]]:[24,0,0]},h.jawO(-10))}),
          K(.55,'io',{root:{t:[0,0,.04],r:[3,0,0]},bones:{[F[0]]:[8,0,0],[F[1]]:[8,0,0]}}),K(ad,'io',{})]};}})};};
SPECS.blightqueen=k=>{const L=(a,s)=>({b:a,s});return {root:'Spine_2_01',
  clips:bug({body:['Spine_1_02'],head:'Head_03',abdomen:['Abdomen_014'],jaws:['Jaw_Left_05','Jaw_Right_04'],
    legs:[L(['Leg_Fore_1_L_06','Leg_Fore_2_L_07'],1),L(['Leg_Fore_1_R_08','Leg_Fore_2_R_09'],-1),L(['Leg_Mid_1_L_010','Leg_Mid_2_L_011'],1),L(['Leg_Mid_1_R_012','Leg_Mid_2_R_013'],-1),L(['Leg_Back_1_L_015','Leg_Back_2_L_016'],1),L(['Leg_Back_1_R_017','Leg_Back_2_R_018'],-1)]},
    {big:1.4,flip:175,c0:60,c1:80,hitK:2.6,hitR:5.5,hitBody:9,hitBack:.05,attack:(r,h)=>{const big=1.4,ad=1.0*big,F=['Leg_Fore_1_L_06','Leg_Fore_1_R_08'],F2=['Leg_Fore_2_L_07','Leg_Fore_2_R_09'];// rears up on its back legs, fore legs + jaws strike down
      return {dur:ad,ground:'touch',lag:{Head_03:.03,Leg_Fore_2_L_07:.03,Leg_Fore_2_R_09:.03,Abdomen_014:.05},show:[0,.25,.4,.46,.52,.7,ad].map(x=>x*big),
        keys:[K(0,'lin',{}),K(.4*big,'io',{root:{t:[0,.08,-.08],r:[-34,0,0],pivot:[0,0,-.3]},bones:B({[r.head]:[-10,0,0],Spine_1_02:[-8,0,0]},{[F[0]]:[-30,0,-15],[F[1]]:[-30,0,15],[F2[0]]:[-25,0,0],[F2[1]]:[-25,0,0]},h.jawO(30),{Abdomen_014:[10,0,0]})}),
          K(.45*big,'in',{root:{t:[0,-.02,.12],r:[10,0,0],pivot:[0,0,-.3]},bones:B({[r.head]:[14,0,0],Spine_1_02:[6,0,0]},{[F[0]]:[30,0,0],[F[1]]:[30,0,0],[F2[0]]:[20,0,0],[F2[1]]:[20,0,0]},h.jawO(34))}),
          K(.5*big,'snap',{root:{t:[0,-.02,.13],r:[11,0,0],pivot:[0,0,-.3]},bones:B({[r.head]:[16,0,0]},{[F[0]]:[32,0,0],[F[1]]:[32,0,0],[F2[0]]:[24,0,0],[F2[1]]:[24,0,0]},h.jawO(-8))}),
          K(.72*big,'io',{root:{t:[0,0,.04],r:[2,0,0],pivot:[0,0,-.3]},bones:{[r.head]:[4,0,0]}}),K(ad,'io',{})]};}})};};
SPECS.wasp=k=>{const L=(a,s)=>({b:a,s});return {root:'Master_01',
  clips:bug({body:['Body_02'],head:'Head_03',abdomen:['Thorax_Base_012','Thorax1_00','Thorax2_013','Thorax_Tip_014'],
    legs:[L(['Front_Leg_Basel_022','Front_Leg_Midl_023','Front_Leg_Tipl_024'],1),L(['Front_Leg_Baser_032','Front_Leg_Midr_033','Front_Leg_Tipr_034'],-1),L(['Mid_Leg_Basel_016','Mid_Leg_Midl_017','Mid_Leg_Tipl_018'],1),L(['Mid_Leg_Baser_026','Mid_Leg_Midr_027','Mid_Leg_Tipr_028'],-1),L(['Back_Leg_Basel_019','Back_Leg_Midl_020','Back_Leg_Tipl_021'],1),L(['Back_Leg_Baser_029','Back_Leg_Midr_030','Back_Leg_Tipr_031'],-1)]},
    {flip:120,c0:35,c1:60,fly:1,hitK:1,torsoDrop:1,loose:'Wing.*',looseMax:80,attack:(r,h)=>{const ad=.7,A=r.abdomen;// abdomen curls under and stabs forward, body darts in
      return {dur:ad,ground:'free',lag:{Thorax2_013:.02,Thorax_Tip_014:.03,Stinger_015:.04},show:[0,.15,.26,.31,.36,.5,ad],
        keys:[K(0,'lin',{}),K(.26,'io',{root:{t:[0,.03,-.08],r:[-14,0,0]},bones:B(sp(A,[.2,.3,.3,.2],[28,0,0]),{Head_03:[-8,0,0]})}),
          K(.32,'in',{root:{t:[0,-.02,.32],r:[18,0,0]},bones:B(sp(A,[.2,.3,.3,.2],[-140,0,0]),{Head_03:[-6,0,0],Stinger_015:[-20,0,0]})}),
          K(.37,'snap',{root:{t:[0,-.03,.36],r:[20,0,0]},bones:B(sp(A,[.2,.3,.3,.2],[-155,0,0]),{Stinger_015:[-25,0,0]})}),
          K(.52,'io',{root:{t:[0,0,.12],r:[4,0,0]},bones:sp(A,[.25],[-30,0,0])}),K(ad,'io',{})]};}})};};
/* ---------------- the snake: chain from the root to the head (neck[] root->head), tail[] root->tip */
SPECS.titanoboa=k=>{const N=["neck_2","neck2_3","neck3_4","head_5"],T=["tail1_7","tail2_8","tail3_9","tail4_10","tail5_11","tail6_12","tail7_13","tail8_14","tail9_15","tail10_16"];
  const lag={};N.forEach((n,i)=>lag[n]=.015*(N.length-i));T.forEach((n,i)=>lag[n]=.02+i*.012);
  const wave=(a,ph)=>{const o={};T.forEach((n,i)=>o[n]=[0,a*Math.sin(ph+i*.9),0]);return o;};
  const hitP=kk=>({root:{t:[0,0,-.5*kk]},bones:B(spN(N,[1,1,1.2,1.4,1.6],[-55*kk,0,0]),wave(14*kk,0))});// head snaps back and up
  const hit={dur:.5,ground:'touch',lag,show:[0,.06,.13,.25,.5],keys:[K(0,'lin',{}),K(.06,'snap',hitP(1)),K(.14,'out',hitP(1.2)),K(.3,'io',hitP(.2)),K(.5,'io',{})]};
  // die: the raised head and neck drop to the ground, the body rolls onto its side, slackening wave down the tail
  const dd=2,ti=.75;
  const die={dur:dd,ground:'touch',touchFrom:.06,lag,show:[0,.06,.3,.55,.75,.9,1.2,1.6,2],
    keys:[K(0,'lin',{}),K(.06,'snap',hitP(1.3)),
      K(.4,'out',{plant:false,bones:B(spN(N,[1],[-18,8,0]),wave(10,1))}),
      K(ti,'in',{plant:false,root:{r:[0,0,0]},bones:B(spN(N,[1,1,1,1,1],[30,20,10]),wave(16,.1))}),
      K(ti+.12,'out',{plant:false,root:{r:[0,0,0]},bones:B(spN(N,[1],[34,22,12]),wave(18,.2))}),
      K(dd,'io',{plant:false,root:{r:[0,0,0]},bones:B(spN(N,[1],[24,30,0]),wave(20,.3))})]};
  const last=die.keys[die.keys.length-1].pose;const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  // attack: coil back into an S, strike straight out, retract
  const S=(a)=>({[N[0]]:[-a*.75,0,0],[N[1]]:[-a*.2,0,0],[N[2]]:[a*.35,0,0],[N[3]]:[a*.5,0,0]});
  const atk={dur:.9,ground:'touch',lag:{[N[3]]:.015,[N[4]]:.025},show:[0,.25,.36,.42,.48,.65,.9],
    keys:[K(0,'lin',{}),K(.36,'io',{root:{t:[0,0,-1.5]},bones:B(S(110),wave(18,0),{jaw_6:[25,0,0]})}),
      K(.43,'in',{root:{t:[0,0,3.8]},bones:B(spN(N,[1],[18,0,0]),wave(5,1),{jaw_6:[40,0,0]})}),
      K(.5,'out',{root:{t:[0,0,4.4]},bones:B(spN(N,[1],[24,0,0]),wave(4,1.3),{jaw_6:[38,0,0]})}),K(.57,'snap',{root:{t:[0,0,3.6]},bones:B(spN(N,[1],[22,0,0]),{jaw_6:[-4,0,0]})}),
      K(.66,'io',{root:{t:[0,0,1.6]},bones:spN(N,[1],[12,0,0])}),K(.9,'io',{})]};
  return {clips:{hit,die,dead,attack:atk}};};
/* ---------------- the slime: squash and stretch of the whole body (size = [side, up, forward]) */
SPECS.slime=k=>{const hd=.55,sq=(x,y,z)=>({root:{size:[x,y,z]}});
  const hit={dur:hd,ground:'touch',show:[0,.05,.12,.2,.28,.38,hd],keys:[K(0,'lin',{}),K(.05,'snap',{root:{size:[1.14,.85,1.12],t:[0,0,-.08]}}),K(.13,'out',{root:{size:[.93,1.08,.93],t:[0,0,-.1]}}),K(.21,'io',{root:{size:[1.05,.95,1.05],t:[0,0,-.1]}}),K(.29,'io',{root:{size:[.97,1.03,.97],t:[0,0,-.08]}}),K(.38,'io',{root:{size:[1.01,.99,1.01],t:[0,0,-.05]}}),K(hd,'io',{})]};
  const dd=1.6;const die={dur:dd,ground:'touch',show:[0,.05,.2,.4,.6,.8,1,1.3,1.6],
    keys:[K(0,'lin',{}),K(.05,'snap',{root:{size:[1.15,.75,1.15],t:[0,0,-.08]}}),K(.2,'out',{root:{size:[.9,1.1,.9],t:[0,0,-.1]}}),
      K(.6,'in',{root:{size:[1.55,.42,1.5],t:[0,0,-.1]}}),K(.75,'out',{root:{size:[1.45,.5,1.42],t:[0,0,-.1]}}),K(.95,'io',{root:{size:[1.78,.24,1.72],t:[0,0,-.1]}}),
      K(1.2,'io',{root:{size:[1.72,.27,1.66],t:[0,0,-.1]}}),K(dd,'io',{root:{size:[1.85,.2,1.8],t:[0,0,-.1]}})]};
  const last=die.keys[die.keys.length-1].pose;const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  const atk={dur:.8,ground:'touch',show:[0,.2,.3,.38,.44,.55,.8],keys:[K(0,'lin',{}),K(.3,'io',{root:{size:[1.2,.68,1.2],t:[0,0,-.06]}}),
      K(.38,'in',{root:{size:[.82,1.3,1.05],t:[0,0,.4]}}),K(.44,'snap',{root:{size:[1.2,.75,1.2],t:[0,0,.75]}}),K(.5,'io',{root:{size:[1.2,.75,1.2],t:[0,0,.74]}}),
      K(.57,'out',{root:{size:[.9,1.12,.92],t:[0,0,.7]}}),K(.64,'io',{root:{size:[1.07,.93,1.06],t:[0,0,.55]}}),K(.71,'io',{root:{size:[.97,1.03,.97],t:[0,0,.3]}}),K(.8,'io',{})]};
  return {clips:{hit,die,dead,attack:atk}};};
SPECS.demon=k=>({attach:[['footL_07','shinL_047'],['footR_020','shinR_052'],['handL_011','forearmL_040'],['handR_024','forearmR_00']],
  plant:[['thighL_046','shinL_047','footL_07'],['thighR_051','shinR_052','footR_020']],
  clips:biped({spine:['spine_032','spine001_033','spine002_034','spine003_035'],neck:'spine004_036',head:'Head_037',arms:{L:['upper_armL_039','forearmL_040','handL_011'],R:['upper_armR_043','forearmR_00','handR_024']},legs:{L:['thighL_046','shinL_047','footL_07'],R:['thighR_051','shinR_052','footR_020']}},{weapon:'R',fall:'fwd',big:1.1,hitK:1.6,twist:2.4,armK:1.25,deadArmR:45,offK:-.3,offOut:-25,settle:{floppy:'upper_arm.*|forearm.*|hand.*|thigh.*|shin.*'}})});
SPECS.zombie=k=>({base:'walk',baseT:0,
  clips:biped({spine:['Spine1_01','Spine2_02'],neck:'Head_06',head:'Head_06',arms:{L:['UpperArmL_04','LowerArmL_05','LowerArmL_05'],R:['UpperArmR_08','LowerArmR_09','LowerArmR_09']},legs:{L:['UpperLegL_010','LowerLegL_011','LowerLegL_011'],R:['UpperLegR_014','LowerLegR_015','LowerLegR_015']}},{fall:'fwd'})});
SPECS.mushroom=k=>({attach:[['ShoulderL_090','Spine003_05'],['ShoulderR_093','Spine003_05'],['HipL_098','Root_02'],['HipR_099','Root_02'],['HandL_066','ArmL002_092'],['HandR_080','ArmR002_095'],['FootL_063','LegL002_058'],['FootR_077','LegR002_060']],
  plant:[['LegL001_057','LegL002_058','FootL_063'],['LegR001_059','LegR002_060','FootR_077']],
  clips:biped({spine:['Spine001_03','Spine002_04','Spine003_05'],neck:'Head001_06',head:'Head002_07',arms:{L:['ArmL001_091','ArmL002_092','HandL_066'],R:['ArmR001_094','ArmR002_095','HandR_080']},legs:{L:['LegL001_057','LegL002_058','FootL_063'],R:['LegR001_059','LegR002_060','FootR_077']}},{fall:'back',big:1.4,hitK:.55})});
SPECS.troll=k=>({
  clips:biped({spine:['cave_troll_Spine1_027','cave_troll_Spine2_028','cave_troll_Spine3_029'],neck:'cave_troll_Spine1_065',head:'cave_troll_Spine2_066',
    arms:{L:['cave_troll_LArm1_032','_033','cave_troll_LArm22_034'],R:['cave_troll_RArm1_049','cave_troll_RArm21_050','cave_troll_RArm22_051']},
    legs:{L:['cave_troll_LLeg1_06','cave_troll_LLeg2_07','cave_troll_LLegAnkle_08'],R:['cave_troll_RLeg1_017','cave_troll_RLeg2_018','cave_troll_RLegAnkle_019']}},{fall:'fwd',big:1.6,armHitK:.25,hitK:1.3,deadArmR:-40,deadLG:[[27,-6,10],[18,8,-14],[-21,0,0],[1,0,0]],armComp:1,digOut:50,settle:{torsoDrop:1,floppy:'cave_troll_LArm.*'}})});
SPECS.smallfry=k=>({
  clips:biped({spine:['spine_Armature','chest_Armature'],neck:'neck_Armature',head:'head_Armature',arms:{L:['upperArmL_Armature','lowerArmL_Armature','lowerArmL001_Armature'],R:['upperArmR_Armature','lowerArmR_Armature','lowerArmR001_Armature']}},{fall:'fwd'})});
SPECS.treemonster=k=>{const legs=[['FrontLeg1L_015','FrontLeg2L_016',1],['FrontLeg1R_019','FrontLeg2R_020',-1],['BackLeg1L_013','BackLeg2L_014',1],['BackLeg1R_017','BackLeg2R_018',-1]];
  const AL=['Arm1L_021','Arm2L_022','Arm3L_023'],AR=['Arm1R_032','Arm2R_033','Arm3R_034'];
  const lag={Head_012:.06,Arm1L_021:.08,Arm1R_032:.09,Arm2L_022:.12,Arm2R_033:.13,Arm3L_023:.16,Arm3R_034:.17};
  const hitP=k=>({root:{t:[0,0,-.02*k],r:[-11*k,0,3*k],pivot:[0,0,-.1]},bones:{Head_012:[-8*k,0,0],Arm1L_021:[-10*k,0,-8*k],Arm1R_032:[-10*k,0,8*k],Arm2L_022:[-8*k,0,0],Arm2R_033:[-8*k,0,0]}});
  const hit={dur:.55,ground:'touch',lag:{Head_012:.04,Arm1L_021:.05,Arm1R_032:.06,Arm2L_022:.07,Arm2R_033:.08,Arm3L_023:.09,Arm3R_034:.1},show:[0,.07,.15,.28,.55],keys:[K(0,'lin',{}),K(.07,'snap',hitP(1)),K(.16,'out',hitP(1.2)),K(.32,'io',hitP(.3)),K(.55,'io',{})]};
  const fold=f=>{const o={};legs.forEach(([a,b,s],i)=>{o[a]=[0,(i%2?8:-8)*f,-s*25*f];o[b]=[0,0,-s*40*f];});return o;};
  // creaks, sags on its roots, then topples forward like a felled tree and lands with its arms flung out
  const dd=2.6,ti=1.55;const die={dur:dd,ground:'touch',touchFrom:ti,lag,show:[0,.1,.5,.9,1.25,1.55,1.75,2.1,2.6],
    keys:[K(0,'lin',{}),K(.1,'snap',hitP(1.3)),K(.6,'io',{plant:false,root:{t:[0,-.06,0],r:[6,0,3],pivot:[0,0,.12]},bones:B(fold(.5),{Head_012:[10,0,0]})}),
      K(1.0,'in',{plant:false,root:{t:[0,-.07,.04],r:[30,6,8],pivot:[0,0,.18]},bones:B(fold(.7),{Head_012:[14,0,0],Arm1L_021:[-40,0,-20],Arm1R_032:[-50,0,30]})}),
      K(ti,'in3',{plant:false,root:{t:[0,-.08,.1],r:[84,10,10],pivot:[0,0,.18]},bones:B(fold(.8),{Head_012:[-10,6,0],Arm1L_021:[-70,10,-40],Arm1R_032:[-60,-8,50],Arm2L_022:[-10,0,0],Arm2R_033:[-20,0,0]})}),
      K(ti+.15,'out',{plant:false,root:{t:[0,-.07,.1],r:[80,10,10],pivot:[0,0,.18]},bones:B(fold(.85),{Head_012:[-14,6,0],Arm1L_021:[-76,10,-44],Arm1R_032:[-66,-8,54]})}),
      K(dd,'io',{plant:false,root:{t:[0,-.08,.1],r:[86,12,11],pivot:[0,0,.18]},bones:B(fold(.9),{Head_012:[-8,10,4],Arm1L_021:[-80,14,-48],Arm1R_032:[-64,-10,58],Arm2L_022:[-14,0,0],Arm2R_033:[-24,0,0],Arm3L_023:[10,0,0]})})]};
  const last=die.keys[die.keys.length-1].pose;const dead={dur:1,ground:'touch',show:[0,1],keys:[K(0,'lin',last),K(1,'lin',last)]};
  return {clips:{hit,die,dead,attack:{src:'special',ground:'touch',blend:[.2,.25]}}};};
/* the skeletons: KayKit's own clips (copied in from the CC0 pack first), only put on the ground */
const kay=k=>({clips:{hit:{src:'hit',ground:'lift'},die:{src:'die',ground:'touch'},dead:{src:'dead',ground:'touch'},attack:{src:'attack',ground:'lift',blend:[.18,.22]}}});
SPECS.skeleton=kay;SPECS.skeleton_boss=kay;
// the troll keeps its own artist swing, trimmed, blended into idle at both ends, with the mace kept out of the ground
{const f=SPECS.troll;SPECS.troll=k=>{const o=f(k);o.clips.attack={src:'special',trim:[.4],ground:'touch',blend:[.25,.3],digOut:80};return o;};}
