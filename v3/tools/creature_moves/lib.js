/* The creature library (creaturelib.gen.js): its bones by role (ROLES) and the generic makers that turn them into clips:
   idle (breathing / hovering), walk (a step cycle on the planted feet, a flap, a swim wave ...), hit, die, dead, attack.
   A role entry names bones by their name without the trailing _<number> the bake adds (resolved against the file's bones).
   Poses as in specs.js: [pitch (+ lean forward / swing a hanging limb back), yaw (+ turn left), roll (+ tip right)] in degrees. */
const ROLES={};
const LIBGEN={};
(function(){
const TAU=Math.PI*2;
// name -> the file's bone name: exact, else name_<digits>
function resolver(names){const set=new Set(names);return n=>{if(n==null)return n;if(Array.isArray(n))return n.map(resolver(names));if(set.has(n))return n;
  const re=new RegExp('^'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(_\\d+)+$');const m=names.filter(x=>re.test(x));if(m.length===1)return m[0];{const re1=new RegExp('^'+n.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'_\\d+$');const m1=m.filter(x=>re1.test(x));if(m1.length===1)return m1[0];}
  throw new Error('bone '+n+(m.length?' is not unique: '+m.join(' '):' not found'));};}
LIBGEN.resolver=resolver;
// resolve every bone name in a role entry (keys listed in BONEKEYS hold names; nested arrays / {L,R} too)
const BONEKEYS=['hips','spine','neck','head','jaw','tail','ears','trunk','arms','legs','wings','fins','body','abdomen','jaws','chain','chains','lid','extra','root','eyes','free','attach'];
function resolveRoles(r,names){const f=resolver(names);const out={};for(const k in r){const v=r[k];if(k==="attach"){out[k]=v.map(a=>[f(a[0]),f(a[1]),a[2]]);continue;}if(!BONEKEYS.includes(k)){out[k]=v;continue;}
  const kids=names.kids||{};const chainOf=(st,n,skip)=>{const out=[f(st)];while(out.length<n){const c=(kids[out[out.length-1]]||[]).filter(x=>!skip||!new RegExp(skip).test(x));if(!c.length)break;out.push(c[0]);}return out;};
  const deep=x=>x==null?x:typeof x==='string'?f(x):Array.isArray(x)?x.map(deep):x.from?chainOf(x.from,x.n||99,x.skip):x.b&&x.b.from?Object.assign({},x,{b:chainOf(x.b.from,x.b.n||99,x.b.skip)}):(x.b?Object.assign({},x,{b:deep(x.b)}):Object.fromEntries(Object.entries(x).map(([a,b])=>[a,deep(b)])));out[k]=deep(v);}
  return out;}
LIBGEN.resolveRoles=resolveRoles;
const K=(t,e,pose)=>({t,e,pose});
const add=(...ds)=>{const o={};for(const d of ds)for(const n in d||{}){if(n==='undefined'||n==null)continue;o[n]=o[n]?o[n].map((v,i)=>v+d[n][i]):d[n].slice();}return o;};
const each=(names,v,w)=>{const o={};(names||[]).forEach((n,i)=>{const k=typeof w==='function'?w(i,names.length):(w||1);o[n]=v.map(x=>x*k);});return o;};
LIBGEN.add=add;LIBGEN.each=each;LIBGEN.K=K;
// a looping clip from a pose function of the phase 0..1, keyed n times (first key = last key, so it loops without a seam)
function cycle(dur,n,f,extra){const keys=[];for(let i=0;i<=n;i++){const ph=i/n;keys.push(K(dur*ph,'lin',f(ph%1)));}return Object.assign({dur,loop:true,ground:'lift',keys,show:[0,.125,.25,.375,.5,.625,.75,.875].map(x=>x*dur)},extra||{});}
LIBGEN.cycle=cycle;
// helpers on the set-up rig (R from engine.js): a leg's planted spot in the model frame, its length, in body heights
function legInfo(R,l){const v=E.V();const toM=p=>{const q=p.clone().applyMatrix4(R.mesh[0].bindMatrixInverse);const c=R.box0.min.clone().add(R.box0.max).multiplyScalar(.5);q.sub(c);return [q.dot(R.Lv)/R.H,(q.y-R.ground+c.y)/R.H,q.dot(R.Fv)/R.H];};
  const A=l.a.getWorldPosition(E.V()),B=l.b.getWorldPosition(E.V()),C=l.T.clone();const s=1/R.bindScale/R.H;
  return {at:toM(C),hip:toM(A),len:(A.distanceTo(B)+B.distanceTo(C))*s};}
LIBGEN.legInfo=legInfo;
const smooth=x=>x*x*(3-2*x);
// the step cycle runs about the spot under each leg's hip (a wide / lunging still stance walks with its feet under it); o.width keeps a share of the still's spread
function mkCen(I,o){const w=o.width==null?.35:o.width,c=o.centre==null?1:o.centre;return (i,f)=>{const x=I[i];return [f[0]+(x.hip[0]-x.at[0])*(1-w)*c,f[1],f[2]+(x.hip[2]-x.at[2])*c];};}
// one foot's offset in a step cycle: u = its own phase (0 = it lands), duty = share of the cycle it is down, S = stride, h = lift
function foot(u,duty,S,h){u=((u%1)+1)%1;if(u<duty)return [0,0,S*(.5-u/duty)];const s=(u-duty)/(1-duty);return [0,h*Math.sin(Math.PI*Math.min(1,s*1.1)),S*(-.5+smooth(s))];}
LIBGEN.foot=foot;

/* ---------------- walks ---------------- */
// biped: legs = plant indices [L, R] (L lands at phase 0, R at .5); body bob / sway / twist, arms swing opposite the legs
LIBGEN.walkBiped=(r,o)=>R=>{o=o||{};const big=o.big||1;if(R.legs.length<2)return LIBGEN.walkFK(r,o);const I=R.legs.map(l=>legInfo(R,l));const leg=Math.max(.05,o.byHip?(Math.max(I[0].len,I[0].hip[1])+Math.max(I[1].len,I[1].hip[1]))/2:(I[0].len+I[1].len)/2),sL=Math.sign(I[0].at[0])||1;
  const T=o.T||1.05*Math.sqrt(big),S=(o.stride||1.15)*leg*(o.strideK||1),h=(o.lift||.14)*leg,duty=o.duty||.62,bob=(o.bob||.035)*leg,sw=(o.sway||.012);
  const cen=mkCen(I,o);const yawA=o.yaw==null?5:o.yaw,rollA=o.roll==null?3:o.roll,armA=o.arm==null?16:o.arm,lean=o.lean||0;const sp=r.spine||[],arm=r.arms||{L:[],R:[]};
  const lag={};if(r.head)lag[r.head]=.04;(r.tail||[]).forEach((t,i)=>lag[t]=.06+i*.04);[arm.L[0],arm.R[0]].forEach(a=>{if(a)lag[a]=.05;});[arm.L[1],arm.R[1]].forEach(a=>{if(a)lag[a]=.09;});
  return cycle(T,16,ph=>{const c=Math.cos(TAU*ph),s1=Math.sin(TAU*ph);const down=-.5-.5*Math.cos(2*TAU*(ph-.1));
    const yawR=-yawA*c*sL;
    const bones=add(each(sp,[lean/Math.max(1,sp.length),-yawR*1.5/Math.max(1,sp.length),0]),
      r.neck?{[r.neck]:[0,yawR*.4,0]}:{},r.head?{[r.head]:[-(lean*.6),yawR*.5,0]}:{},
      arm.L[0]?{[arm.L[0]]:[armA*c,0,0]}:{},arm.R[0]?{[arm.R[0]]:[-armA*c,0,0]}:{},
      arm.L[1]?{[arm.L[1]]:[-(o.elbow||10)*(.5-.5*c),0,0]}:{},arm.R[1]?{[arm.R[1]]:[-(o.elbow||10)*(.5+.5*c),0,0]}:{},
      each(r.tail,[0,yawR*1.2,0],(i,n)=>(1+i*.5)/n),o.extra?o.extra(ph):{});
    return {lock:true,feet:[cen(0,foot(ph,duty,S,h)),cen(1,foot(ph+.5,duty,S,h))],root:{t:[sw*s1*sL,down*bob,0],r:[0,yawR,rollA*Math.sin(TAU*(ph-.25))*sL]},bones};},{lag});};
// four (or more) legs: legs = plant indices with their footfall phase (lateral sequence LH 0, LF .25, RH .5, RF .75)
LIBGEN.walkQuad=(r,o)=>R=>{o=o||{};const big=o.big||1;const I=R.legs.map(l=>legInfo(R,l));const leg=Math.max(.05,I.reduce((a,x)=>a+(o.byHip?Math.max(x.len,x.hip[1]):x.len),0)/I.length);   // byHip: stride from the hip height (long jointed legs whose IK part is short)
  const T=o.T||Math.max(.6,Math.min(2.2,1.0*Math.sqrt(big))),S=(o.stride||1.1)*leg,h=(o.lift||.16)*leg,duty=o.duty||.68,bob=(o.bob||.02)*leg;
  // phase per leg from its spot: front/back by f, side by l
  const fm=I.reduce((a,x)=>a+x.at[2],0)/I.length;const ph0=o.phases||I.map(x=>{const front=x.at[2]>fm,left=x.at[0]>0;return (left?0:.5)+(front?.25:0);});
  const lag={};if(r.head)lag[r.head]=.05;(r.tail||[]).forEach((t,i)=>lag[t]=.05+i*.03);(r.ears||[]).forEach(e=>lag[e]=.06);
  const cen=mkCen(I,Object.assign({centre:0},o));const nod=o.nod==null?4:o.nod,yawA=o.yaw==null?3:o.yaw,tailA=o.tail==null?10:o.tail,neck=r.neck||[];
  return cycle(T,16,ph=>{const bones=add(each(neck,[nod*Math.cos(2*TAU*(ph-.3))/Math.max(1,neck.length),0,0]),r.head?{[r.head]:[-nod*.5*Math.cos(2*TAU*(ph-.3)),0,0]}:{},
      each(r.spine,[0,yawA*Math.sin(TAU*ph)/Math.max(1,(r.spine||[]).length),0]),each(r.tail,[0,-tailA*Math.sin(TAU*ph),0],(i,n)=>(1+i*.6)/n),o.extra?o.extra(ph):{});
    return {lock:true,feet:ph0.map((p,i)=>cen(i,foot(ph-p,duty,S,h))),root:{t:[0,-bob*(.5+.5*Math.cos(2*TAU*(ph-.1))),0],r:[0,-yawA*.5*Math.sin(TAU*ph),0]},bones};},{lag});};
// many legs: two alternating groups (L1 R2 L3 R4 | R1 L2 R3 L4)
LIBGEN.walkBug=(r,o)=>R=>{o=o||{};const I=R.legs.map(l=>legInfo(R,l));const leg=Math.max(.03,I.reduce((a,x)=>a+x.len,0)/I.length);
  const T=o.T||.55,S=(o.stride||.7)*leg,h=(o.lift||.25)*leg,duty=o.duty||.6;
  const ord=I.map((x,i)=>i).sort((a,b)=>I[b].at[2]-I[a].at[2]);const rank=new Map();const Ls=ord.filter(i=>I[i].at[0]>0),Rs=ord.filter(i=>I[i].at[0]<=0);Ls.forEach((i,k)=>rank.set(i,k%2?.5:0));Rs.forEach((i,k)=>rank.set(i,k%2?0:.5));
  const ph0=o.phases||I.map((_,i)=>rank.get(i));
  return cycle(T,16,ph=>({lock:true,feet:ph0.map(p=>foot(ph-p,duty,S,h)),root:{t:[0,-.01*Math.cos(2*TAU*ph),0],r:[0,(o.yaw||1.5)*Math.sin(TAU*ph),0]},
    bones:add(each(r.abdomen,[2*Math.sin(TAU*ph),0,0]),o.extra?o.extra(ph):{})}),{lag:{}});};
// a body wave down a chain (swimmers, serpents, tails): axis 'yaw' (fish, snakes) or 'pitch' (whales); A grows toward the tip
LIBGEN.wave=(chain,ph,A,axis,waves,grow)=>{const o={};const n=chain.length;chain.forEach((b,i)=>{const k=Math.pow((i+1)/n,grow==null?1:grow);const a=A*k*Math.sin(TAU*(ph-(i/n)*(waves||1)));o[b]=axis==='pitch'?[a,0,0]:axis==='roll'?[0,0,a]:[0,a,0];});return o;};
/* ---------------- idles ---------------- */
// breathing: the chest swells (spine eases back a touch), head and arms follow late; dur ~3.5 s at 1.8 m
LIBGEN.idleBreath=(r,o)=>{o=o||{};const big=o.big||1,T=o.T||Math.max(1.6,Math.min(6,3.5*Math.sqrt(big))),A=o.A||2.2,arm=r.arms||{L:[],R:[]};
  return cycle(T,12,ph=>{const b=.5-.5*Math.cos(TAU*ph),b2=.5-.5*Math.cos(TAU*(ph-.08));
    return {lock:true,root:{t:[0,-.004*b*(o.sink||1),0]},bones:add(each(r.spine,[-A*b/Math.max(1,(r.spine||[]).length),0,0]),each(r.neck?[].concat(r.neck):[],[A*.3*b2,0,0]),r.head?{[r.head]:[A*.4*b2,(o.look||0)*Math.sin(TAU*ph),0]}:{},
      arm.L[0]?{[arm.L[0]]:[0,0,-A*.6*b2]}:{},arm.R[0]?{[arm.R[0]]:[0,0,A*.6*b2]}:{},each(r.tail,[0,(o.tailA||4)*Math.sin(TAU*ph),0],(i,n)=>(1+i)/n),each(r.ears,[(o.ear||0)*b,0,0]),o.extra?o.extra(ph):{})};},{ground:o.ground||'lift',lag:Object.assign({},r.head?{[r.head]:.12}:{})});};
})();
/* ---------------- a library creature's spec (what specs.js gives for the first 18) ---------------- */
LIBGEN.REST={lunge:()=>({}),aDown:(r,a)=>({[r.arms.L[0]]:[0,0,-(a||55)],[r.arms.R[0]]:[0,0,(a||55)]})};
LIBGEN.spec=(id,k,names)=>{const r0=ROLES[id];if(!r0)throw new Error('no roles for '+id);const r=LIBGEN.resolveRoles(r0,names);if(typeof r.rest==='string')r.rest=LIBGEN.REST[r.rest](r,r.restA);const o=Object.assign({big:Math.max(.6,(k.size||1.8)/1.8)},r.o||{});
  const T=LIBGEN.TYPES[r.t];if(!T)throw new Error('no maker for type '+r.t);const s=T(r,o,k);s.yaw=k.yaw||0;if(r.rest)s.rest=r.rest;if(r.base)s.base=r.base;if(r.root&&!s.root)s.root=r.root;if(r.attach)s.attach=r.attach;
  if(r.clips)Object.assign(s.clips,r.clips(r,o,s));(r.skip||[]).forEach(n=>delete s.clips[n]);return s;};
LIBGEN.TYPES={};
LIBGEN.TYPES.biped=(r,o)=>{o=Object.assign({limbMax:55,flopWeapon:1},o);const legs=r.legs;r.arms=r.arms||{L:[],R:[]};const ok=L=>L&&L[2]&&L[2]!==L[1];const s={plant:legs&&ok(legs.L)&&ok(legs.R)?[legs.L.slice(0,3),legs.R.slice(0,3)]:[],clips:biped(r,o.biped||o)};
  s.clips.idle=LIBGEN.idleBreath(r,o.idle||o);if(r.peck)s.clips.attack=LIBGEN.peck(r,o);if(legs)s.clips.walk=LIBGEN.walkBiped(r,Object.assign({big:o.big},o.walk||{}));return s;};
// mixamo-named humanoids (prefix: mixamorig, or a longer one)
LIBGEN.mixamo=(p,o)=>{p=p||'mixamorig';return Object.assign({t:'biped',spine:[p+'Spine',p+'Spine1',p+'Spine2'],neck:p+'Neck',head:p+'Head',
  arms:{L:[p+'LeftArm',p+'LeftForeArm',p+'LeftHand'],R:[p+'RightArm',p+'RightForeArm',p+'RightHand']},legs:{L:[p+'LeftUpLeg',p+'LeftLeg',p+'LeftFoot'],R:[p+'RightUpLeg',p+'RightLeg',p+'RightFoot']}},o||{});};
LIBGEN.TYPES.quad=(r,o)=>{o=Object.assign({legFlop:1,flopMax:55},o);const s={plant:r.legs.map(L=>L.b),clips:quad(r,o)};s.clips.idle=LIBGEN.idleBreath(Object.assign({},r,{spine:r.spine,neck:r.neck}),Object.assign({big:o.big,A:1.5},o.idle||{}));
  s.clips.walk=LIBGEN.walkQuad(r,Object.assign({big:o.big},o.walk||{}));return s;};
// complete clips of its own: only dead (and the death kept on the floor) is made
LIBGEN.TYPES.own=()=>({clips:{}});
/* ---------------- everything that is not a biped / quad: one generic maker over chains ----------------
   r.mode: swim (body wave, belly up when dead), fly (wings flap, fold and drop), rigid (whole body: hop / lean, topple), plant (rooted: sway, whip, wilt),
   crawl (legs as chains, a skitter), worm. r.body = main chain tail -> head order is not needed: [root side ... head side]; r.chains = [{b:[root..tip], k:'wing'|'tail'|'fin'|'tent'|'leg'|'arm'}];
   r.axis = wave plane of the body ('yaw' fish / snakes, 'pitch' whales). */
const TAU=Math.PI*2;
LIBGEN.pos=(R,n)=>{const b=R.byName[n];const q=b.getWorldPosition(E.V()).applyMatrix4(R.bindI);const c=R.box0.min.clone().add(R.box0.max).multiplyScalar(.5);q.sub(c);return [q.dot(R.Lv)/R.H,(q.y-R.ground+c.y)/R.H,q.dot(R.Fv)/R.H];};
LIBGEN.TYPES.gen=(r,o,k)=>{const big=o.big||1,mode=r.mode||'rigid',body=r.body||[],chains=r.chains||[],ax=r.axis||'yaw',sq=Math.sqrt(big);
  const of=kind=>chains.filter(c=>c.k===kind);
  const grow=(i,n,g)=>Math.pow((i+1)/n,g==null?1:g);
  // a pose added over every chain of a kind: f(bone index, chain length, chain side) -> [p,y,r]
  const onCh=(list,f)=>{const o2={};list.forEach(c=>c.b.forEach((b,i)=>{o2[b]=f(i,c.b.length,c.s||1,c);}));return o2;};
  const sideOf=R=>{chains.forEach(c=>{if(c.s==null){const p=LIBGEN.pos(R,c.b[Math.min(1,c.b.length-1)]);c.s=Math.abs(p[0])<.02?1:Math.sign(p[0]);}});};
  const flap=(ph,down)=>{down=down||.58;return ph<down?Math.cos(Math.PI*ph/down):-Math.cos(Math.PI*(ph-down)/(1-down));};// +1 up .. -1 down
  const wingsAt=(w,A,ph)=>onCh(of('wing'),(i,n,s)=>[0,0,s*(A*flap(((ph-i*.05)%1+1)%1)+(o.flapC||0))*(.55+.45*grow(i,n))]);
  const lagAll={};chains.forEach(c=>c.b.forEach((b,i)=>{lagAll[b]=(o.lagK??1)*((c.k==='wing'?.01:.03)+i*(c.k==='tent'||c.k==='tail'?.035:.02));}));if(r.head)lagAll[r.head]=.03;
  const J=a=>r.jaw?{[r.jaw]:(r.jawV||[1,0,0]).map(x=>x*a)}:{};const s={plant:(r.legs||[]).map(L=>L.b||L),clips:{}};const C=s.clips;
  const bodyWave=(ph,A,waves)=>body.length?LIBGEN.wave(body,ph,A,ax,waves||1,1.4):{};
  const tailWave=(ph,A)=>onCh(of('tail').concat(of('tent')),(i,n)=>{const a=A*grow(i,n,.8)*Math.sin(TAU*(ph-i/n*.8));return ax==='pitch'?[a,0,0]:[0,a,0];});
  const finWave=(ph,A)=>onCh(of('fin'),(i,n,s)=>[0,0,s*A*Math.sin(TAU*(ph-i*.08))]);
  const tentSway=(ph,A)=>onCh(of('tent'),(i,n,s,c)=>{const q=(c.ph||0);return [A*grow(i,n,.7)*Math.sin(TAU*(ph+q-i/n*.6)),A*.6*grow(i,n,.7)*Math.cos(TAU*(ph+q*1.3-i/n*.5)),0];});
  const hover=k.hover>0||mode==='fly';const bfly=ph=>{if(o.pulse){const u=((ph%1)+1)%1,p=u<.3?Math.sin(Math.PI/2*u/.3):Math.cos(Math.PI/2*(u-.3)/.7);const sc={};o.pulse.forEach(n=>sc[n]=[1-.14*p,1+.1*p,1-.14*p]);return sc;}   // jellyfish bell: fast squeeze, slow relax
    if(!o.bfly)return undefined;const w=.575+.425*flap(ph);const sc={};o.bfly.forEach(n=>sc[n]=o.bflyAx==='y'?[1,w,1]:o.bflyAx==='z'?[1,1,w]:[w,1,1]);return sc;};
  // ---- idle + walk
  const idleT=o.idleT||Math.max(1.4,Math.min(5,(mode==='fly'?.5:2.8)*sq));
  C.idle=R=>{sideOf(R);return LIBGEN.cycle(idleT,16,ph=>{const b=.5-.5*Math.cos(TAU*ph);return {scale:bfly(ph),root:{t:[0,(mode==='rigid'||mode==='plant'?-.006:.012)*(mode==='fly'?-flap(ph):Math.sin(TAU*ph)),0],r:[mode==='rigid'?1.2*Math.sin(TAU*ph):0,0,0]},
    bones:LIBGEN.add(bodyWave(ph,(o.idleWave||4),1),tailWave(ph,6),finWave(ph,10),tentSway(ph,o.sway||7),mode==='fly'?wingsAt(1,o.flapA||40,ph):{},r.head?{[r.head]:[1.5*b,(o.look||0)*Math.sin(TAU*ph),0]}:{},o.idleX?o.idleX(ph,b):{})};},{ground:hover?'free':'lift',lag:lagAll});};
  if(mode!=='plant'||o.walks){const wT=o.walkT||Math.max(.35,Math.min(2.2,(mode==='fly'?.42:mode==='swim'?1.6:.6)*sq));
    C.walk=R=>{sideOf(R);return LIBGEN.cycle(wT,16,ph=>{let root={t:[0,0,0],r:[0,0,0]};
      if(mode==='fly')root={t:[0,-.025*flap(ph),0],r:[o.flyPitch==null?14:o.flyPitch,0,0]};
      else if(mode==='swim')root={t:[0,.01*Math.sin(2*TAU*ph),0],r:[ax==='pitch'?3*Math.sin(TAU*(ph+.25)):0,ax==='pitch'?0:-2*Math.sin(TAU*ph),0]};
      else if(mode==='rigid'){const hp=Math.abs(Math.sin(TAU*ph));root={t:[0,(o.hop||.06)*hp,0],r:[(o.lean||6)+3*Math.cos(2*TAU*ph),0,(o.rock||4)*Math.sin(TAU*ph)],pivot:[0,0,0]};}
      else if(mode==='crawl'||mode==='worm')root={t:[0,.008*Math.abs(Math.sin(2*TAU*ph)),0],r:[(o.lean||0)+(o.bob||0)*Math.sin(2*TAU*ph),(o.wiggle||5)*Math.sin(TAU*ph),(o.rock||0)*Math.sin(TAU*(ph+.25))]};
      return {lock:true,scale:bfly(ph),root,bones:LIBGEN.add(bodyWave(ph,mode==='swim'?(o.swimA||12):mode==='worm'?(o.wormA||10):3,1),tailWave(ph,mode==='swim'?(o.tailA||22):12),finWave(ph,mode==='swim'?22:8),tentSway(ph,(o.sway||7)*1.6),
        mode==='fly'?wingsAt(1,o.flapA||48,ph):{},onCh(of('leg'),(i,n,s,c)=>mode==='fly'?[i?25:30,0,0]:[(c.ph?-1:1)*(o.legA||18)*Math.sin(TAU*(ph+(c.ph||0)))*(i?.6:1),(o.legYaw||0)*Math.cos(TAU*(ph+(c.ph||0))),0]),o.walkX?o.walkX(ph):{})};},{ground:hover?'free':'lift',lag:lagAll});};}
  // ---- hit: flinch back
  const hitP=k0=>{const q=k0*(o.hitK||1);return {root:{t:[0,mode==='fly'?.04*q:0,-.035*q],r:[-(mode==='rigid'?7:9)*q*(o.hitPitch??1),0,3*q*(o.hitPitch??1)],pivot:o.pivot||[0,0,0]},
    bones:LIBGEN.add(body.length?LIBGEN.each(body,[ax==='pitch'?-8*q*(o.hitBend||1)/body.length:0,ax==='pitch'?0:6*q*(o.hitBend||1)/body.length,0]):{},r.head?{[r.head]:[-14*q,5*q,0]}:{},J(16*q),
      onCh(of('tail').concat(of('tent')),(i,n)=>[(mode==='plant'?-14:10)*q*grow(i,n,.6),0,0]),onCh(of('wing'),(i,n,s)=>[0,0,s*25*q*(o.wingK||.45)]),onCh(of('fin'),(i,n,s)=>[0,0,s*18*q]),onCh(of('leg').concat(of('arm')),()=>[-10*q,0,0]))};};
  const hd=(o.hitT||.45)*Math.min(1.5,sq);
  C.hit=R=>{sideOf(R);return {dur:hd,ground:hover?'free':'touch',lag:lagAll,show:[0,.06,.13,.22,hd],keys:[K(0,'lin',{}),K(.06,'snap',hitP(1)),K(.14,'out',hitP(1.2)),K(.28,'io',hitP(.25)),K(hd,'io',{})]};};
  // ---- die
  const dd=(o.dieT||(mode==='rigid'?1.3:mode==='plant'?2:1.7))*Math.min(1.6,sq),side=o.side||1,fall=o.fall||'back';
  C.die=R=>{sideOf(R);let keys,touchFrom=dd*.55,settleFrom=dd*.72;const H0=hitP(1.3);
    if(mode==='swim'){const roll=o.roll||165;keys=[K(0,'lin',{}),K(.07,'snap',H0),
      K(.3*dd,'io',{root:{t:[0,0,-.02],r:[-6,0,side*20]},bones:LIBGEN.add(bodyWave(.25,(o.swimA||12)*2.2,1),tailWave(.3,30),finWave(.2,30))}),
      K(.5*dd,'io',{root:{t:[0,-.05,-.02],r:[4,0,side*roll*.45]},bones:LIBGEN.add(bodyWave(.75,(o.swimA||12)*1.6,1),tailWave(.8,24),o.finMid?onCh(of('fin'),(i,n,s)=>[0,0,-s*o.finMid*grow(i,n)]):{})}),
      K(.78*dd,'in',{root:{t:[0,-.08,-.02],r:[6,8,side*roll]},bones:LIBGEN.add(bodyWave(.5,o.dieFlat?0:6,1),onCh(of('fin'),(i,n,s)=>[0,0,-s*(20+(o.finMid||0)*.8*grow(i,n))+(i?0:1)*(o.finLevel||0)*side*roll]),J(18))}),
      K(dd,'out',{root:{t:[0,-.08,-.02],r:[6,8,side*roll]},bones:LIBGEN.add(bodyWave(.5,o.dieFlat?0:5,1),onCh(of('fin'),(i,n,s)=>[0,0,-s*25+(i?0:1)*(o.finLevel||0)*side*roll]),J(20),tailWave(.45,o.dieFlat?0:-8))})];}
    else if(mode==='fly'){keys=[K(0,'lin',{}),K(.07,'snap',H0),
      K(.25*dd,'out',{root:{t:[0,.05,-.04],r:[-18,0,side*12]},bones:LIBGEN.add(onCh(of('wing'),(i,n,s)=>[(o.dieWingK??1)*(0),(o.dieWingK??1)*(10),(o.dieWingK??1)*(s*(o.dieFlare??18))+(i?0:1)*(o.dieLevel||0)*side*12]),r.head?{[r.head]:[-20,0,0]}:{})}),
      K(.55*dd,'in',{root:{t:[0,-.15*(o.dieDrop??1),-.06],r:[30*(o.diePitchK??1),10,side*30]},bones:LIBGEN.add(onCh(of('wing'),(i,n,s)=>[(o.dieWingK??1)*(-10),(o.dieWingK??1)*(s*20*grow(i,n)),(o.dieWingK??1)*(-s*35*grow(i,n))+(i?0:1)*(o.dieLevel||0)*side*30]),r.head?{[r.head]:[10,0,0]}:{},onCh(of('leg'),()=>[20,0,0]))}),
      K(.72*dd,'in3',{root:{t:[0,-.3,-.08],r:[o.landPitch??12,14,side*(o.landRoll||24)]},bones:LIBGEN.add(onCh(of('wing'),(i,n,s)=>[(o.dieWingK??1)*(-10),(o.dieWingK??1)*(s*25*grow(i,n)),(o.dieWingK??1)*(-s*50*grow(i,n))+(i?0:1)*(o.dieLevel||0)*side*(o.landRoll||24)]),r.head?{[r.head]:[16,10,0]}:{})}),
      K(.82*dd,'out',{root:{t:[0,-.28,-.08],r:[o.landPitch??10,14,side*((o.landRoll||24)-6)]},bones:LIBGEN.add(onCh(of('wing'),(i,n,s)=>[(o.dieWingK??1)*(-8),(o.dieWingK??1)*(s*20*grow(i,n)),(o.dieWingK??1)*(-s*44*grow(i,n))+(i?0:1)*(o.dieLevelEnd??o.dieLevel??0)*side*((o.landRoll||24)-6)]))}),
      K(dd,'io',{root:{t:[0,-.3,-.08],r:[o.landPitch??12,16,side*(o.landRoll||24)]},bones:LIBGEN.add(onCh(of('wing'),(i,n,s)=>[(o.dieWingK??1)*(-12),(o.dieWingK??1)*(s*28*grow(i,n)),(o.dieWingK??1)*(-s*56*grow(i,n))+(i?0:1)*(o.dieLevelEnd??o.dieLevel??0)*side*(o.landRoll||24)]),r.head?{[r.head]:[22,14,0]}:{},onCh(of('tail'),(i,n)=>[0,side*20*grow(i,n),0]),onCh(of('leg'),(i)=>[30,0,i?20:0]))})];touchFrom=(o.dieTouch??.7)*dd;settleFrom=.84*dd;}
    else if(mode==='plant'){const curl=(a)=>onCh(of('tent').concat(of('tail')),(i,n,s,c)=>[(o.curlK??1)*a*(1+.25*Math.sin(i*1.7+(c.ph||0)*9))/Math.max(1,n)*1.6*(i?1:1+(o.curlBase||0)),((c.ph||0)-.5)*a*.3/Math.max(1,n),0]);
      keys=[K(0,'lin',{}),K(.08,'snap',H0),K(.35*dd,'io',{root:{r:[(o.plantFall||0)*(o.fallEarly||0),0,0],t:[0,-.02,0]},bones:LIBGEN.add(curl(o.curlEarly??25),r.head?{[r.head]:[20,0,0]}:{})}),K(.7*dd,'in',{root:{r:[(o.plantFall||0)*.8,0,0],t:[0,-.05,0]},bones:LIBGEN.add(curl(110*(o.midCurl??1)),r.head?{[r.head]:[40,0,0]}:{})}),
        K(.8*dd,'out',{root:{r:[(o.plantFall||0)*.95,0,0],t:[0,-.05,0]},bones:curl(100*(o.midCurl??1))}),K(dd,'io',{root:{r:[(o.plantFall||0)*1,0,0],t:[0,-.06,0]},bones:LIBGEN.add(curl(120*(o.endCurl??1)),r.head?{[r.head]:[45,0,0]}:{})})];touchFrom=dd*2;}
    else {const bx=R.box0.max.x-R.box0.min.x,bz=R.box0.max.z-R.box0.min.z,len=Math.max(bx,bz),hh=R.H;
      if(!o.fall&&(hh<.6*len||mode==='crawl'||mode==='worm')){   // a long or flat body does not topple onto its nose: it rolls over sideways (flat ones belly up)
        const rd=o.rollDeg||(hh<.35*len||mode==='crawl'||mode==='worm'?170:92);keys=[K(0,'lin',{}),K(.07,'snap',H0),
        K(.3*dd,'out',{root:{t:[0,.01,0],r:[-6,0,side*rd*.15]},bones:LIBGEN.add(bodyWave(.25,8,1),onCh(of('tail').concat(of('tent')),(i,n)=>[-12*grow(i,n),side*10*grow(i,n),0]),onCh(of('leg'),()=>[-15,0,0]))}),
        K(.62*dd,'in',{root:{t:[0,.02,0],r:[-4,side*4,side*rd*.65]},bones:LIBGEN.add(bodyWave(.6,10,1),onCh(of('leg'),()=>[20,0,0]))}),
        K(.82*dd,'in3',{root:{t:[0,0,0],r:[0,side*6,side*rd]},bones:LIBGEN.add(onCh(of('leg'),()=>[25,0,0]),J(14))}),
        K(.9*dd,'out',{root:{t:[0,0,0],r:[0,side*6,side*(rd-7)]},bones:onCh(of('leg'),()=>[22,0,0])}),
        K(dd,'io',{root:{t:[0,0,0],r:[0,side*7,side*rd]},bones:LIBGEN.add(onCh(of('tail').concat(of('tent')),(i,n)=>[0,side*20*grow(i,n),0]),onCh(of('leg'),()=>[28,0,0]),J(16))})];touchFrom=.6*dd;settleFrom=.85*dd;}
      else {const sg=fall==='back'?-1:1,pv=[0,0,sg*(o.edge||.22)],fd=o.fallDeg||86;keys=[K(0,'lin',{}),K(.07,'snap',H0),
      K(.3*dd,'out',{root:{t:[0,-.02,0],r:[sg*8,0,side*4],pivot:pv},bones:LIBGEN.add(r.head?{[r.head]:[sg*-6,0,0]}:{},onCh(of('arm'),()=>[-20,0,0]))}),
      K(.62*dd,'in',{root:{t:[0,-.02,0],r:[sg*fd*.4,side*4,side*8],pivot:pv},bones:LIBGEN.add(onCh(of('tail').concat(of('tent')),(i,n)=>[-10*grow(i,n),0,0]),onCh(of('arm'),()=>[-45,0,side*20]))}),
      K(.82*dd,'in3',{root:{t:[0,-.02,0],r:[sg*fd,side*6,side*10],pivot:pv},bones:LIBGEN.add(onCh(of('arm'),()=>[-60,0,side*30]))}),
      K(.9*dd,'out',{root:{t:[0,-.01,0],r:[sg*(fd-6),side*6,side*10],pivot:pv},bones:onCh(of('arm'),()=>[-55,0,side*28])}),
      K(dd,'io',{root:{t:[0,-.02,0],r:[sg*fd,side*7,side*11],pivot:pv},bones:LIBGEN.add(r.head?{[r.head]:[sg*10,8,0]}:{},onCh(of('tail').concat(of('tent')),(i,n)=>[0,side*25*grow(i,n),0]),onCh(of('arm'),()=>[-50,0,side*34]),J(12))})];touchFrom=.8*dd;settleFrom=.9*dd;}}
    keys.forEach(q=>{if(q.t>.03)q.pose.plant=false;});
    const fl=chains.filter(c=>c.k!=='leg').map(c=>c.b).flat();
    if(o.flipAt&&keys.length>4){const rd=o.rollDeg||170,fa=o.flipAt*dd;keys=keys.filter(k=>!(k.t>.5*dd&&k.t<.7*dd));const r0=K(fa-.07*dd,'io',{root:{t:[0,0,0],r:[-3,side*3,side*rd*.22]},bones:LIBGEN.add(bodyWave(.5,6,1))}),r1=K(fa+.07*dd,'out',{root:{t:[0,0,0],r:[-2,side*5,side*rd*.88]},bones:onCh(of('leg'),()=>[20,0,0])});keys.push(r0,r1);keys.sort((a,b)=>a.t-b.t);}   // a fast belly-up flip: past the edge in ~0.15 s
    return {dur:dd,ground:'touch',touchFrom,lag:lagAll,settle:o.settle===false?undefined:Object.assign({torsoDrop:1,torso:body.slice(0,2),loose:LIBGEN.esc([r.head,...(r.neck||[])]),looseMax:20,floppy:LIBGEN.esc(fl),floppyMax:35},o.settleO||{}),settleFrom,settleDur:o.settleDur,
      show:[0,.07,.3,.5,.62,.75,.85,1].map(x=>x*dd),keys};};
  // ---- attack: coil back, lunge / whip forward, recover
  const ad=(o.atkT||.8)*Math.min(1.6,sq);
  C.attack=R=>{sideOf(R);const ak=o.atkK||(mode==='fly'?1.6:1),lunge=(o.lunge==null?(mode==='fly'?.2:.12):o.lunge)*ak;const whip=a=>onCh(of('tent').concat(mode==='plant'?of('tail'):[],o.whipLegs?of('leg'):[]),(i,n)=>[(o.whipK??1)*a*grow(i,n,.5)/Math.max(1,n)*2.2,0,0]);const stingT=a=>o.whipTail?onCh(of('tail'),(i,n)=>[o.whipTail*a*grow(i,n,.5)/Math.max(1,n)*2.2,0,0]):{};
    const SK=k=>{if(ak!==1){const p=k.pose;if(p.root&&p.root.r)p.root.r=p.root.r.map(v=>v*ak);if(p.bones)for(const b in p.bones)p.bones[b]=p.bones[b].map(v=>v*Math.min(ak,1.6));}return k;};
    return {dur:ad,ground:hover?'free':'touch',lag:lagAll,show:[0,.2,.32,.38,.44,.55,.75,1].map(x=>x*ad),keys:[K(0,'lin',{}),
      K(.34*ad,'io',{root:{t:[0,mode==='fly'?.06:0,-lunge*.4],r:[-12*(o.atkPitch??1),0,0],pivot:o.pivot||[0,0,0]},bones:LIBGEN.add(r.head?{[r.head]:[-16,0,0]}:{},J(22),whip(-60),stingT(-60),onCh(of('wing'),(i,n,s)=>[0,0,s*45*(o.wingK||.45)]),bodyWave(.75,6,1),onCh(of('arm'),()=>[-60,0,0]))}),
      K(.42*ad,'in',{root:{t:[0,mode==='fly'?-.04:0,lunge],r:[12*(o.atkPitch??1),0,0],pivot:o.pivot||[0,0,0]},bones:LIBGEN.add(r.head?{[r.head]:[18,0,0]}:{},J(30),whip(80),stingT(80),onCh(of('wing'),(i,n,s)=>[0,0,-s*30*(o.wingK||.45)]),bodyWave(.25,4,1),onCh(of('arm'),()=>[20,0,0]))}),
      K(.48*ad,'snap',{root:{t:[0,mode==='fly'?-.04:0,lunge*1.08],r:[13*(o.atkPitch??1),0,0],pivot:o.pivot||[0,0,0]},bones:LIBGEN.add(r.head?{[r.head]:[20,0,0]}:{},J(-4),whip(90),stingT(90),onCh(of('arm'),()=>[26,0,0]))}),
      K(.68*ad,'io',{root:{t:[0,0,lunge*.4],r:[4*(o.atkPitch??1),0,0],pivot:o.pivot||[0,0,0]},bones:LIBGEN.add(r.head?{[r.head]:[6,0,0]}:{},whip(25),stingT(25))}),K(ad,'io',{})].map(SK)};};
  C.dead=R=>null;// made from die's end in gen.html
  return s;};
LIBGEN.esc=a=>a.filter(Boolean).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
// many legs (specs.js bug): legs [{b, s}], body[], head, jaws[], abdomen[]; a default attack = the front pair rears up and stabs, jaws snap
LIBGEN.TYPES.bug=(r,o)=>{const legs=r.legs;const F=legs.slice(0,2).map(L=>L.b);
  const attack=o.attack||((rr,h)=>{const ad=.75*Math.min(1.4,Math.sqrt(o.big||1));return {dur:ad,ground:'touch',lag:{},show:[0,.18,.28,.33,.38,.5,ad],keys:[K(0,'lin',{}),
    K(.37*ad,'io',{root:{t:[0,.02,-.05],r:[-12,0,0]},bones:LIBGEN.add({[F[0][0]]:[-40,0,0],[F[1][0]]:[-40,0,0]},F[0][1]?{[F[0][1]]:[-20,0,0],[F[1][1]]:[-20,0,0]}:{},h.jawO(25),rr.head?{[rr.head]:[-10,0,0]}:{})}),
    K(.45*ad,'in',{root:{t:[0,-.02,.1],r:[9,0,0]},bones:LIBGEN.add({[F[0][0]]:[28,0,0],[F[1][0]]:[28,0,0]},h.jawO(30),rr.head?{[rr.head]:[8,0,0]}:{})}),
    K(.52*ad,'snap',{root:{t:[0,-.02,.11],r:[10,0,0]},bones:LIBGEN.add({[F[0][0]]:[32,0,0],[F[1][0]]:[32,0,0]},h.jawO(-10))}),K(.72*ad,'io',{root:{t:[0,0,.04],r:[3,0,0]}}),K(ad,'io',{})]};});
  const s={plant:legs.map(L=>L.b),clips:bug(r,Object.assign({flip:170,c0:30,c1:50},o,{attack}))};
  s.clips.idle=LIBGEN.idleBreath({spine:r.body,head:r.head,tail:r.abdomen},Object.assign({big:o.big,A:1.2},o.idle||{}));
  s.clips.walk=LIBGEN.walkBug(r,o.walk||{});return s;};
// a bird's peck: rears back, jabs forward and down with the head, recovers
LIBGEN.peck=(r,o)=>{const ad=.55*Math.min(1.3,Math.sqrt(o.big||1)),sp=r.spine||[],H=r.head,N=r.neck;const P=(t,e,rt,rr,sk,nk,hk,ak)=>K(t*ad,e,{root:{t:[0,0,rt],r:[rr,0,0],pivot:[0,0,-.1]},bones:LIBGEN.add(LIBGEN.each(sp,[sk,0,0]),N?{[N]:[nk,0,0]}:{},H?{[H]:[hk,0,0]}:{},r.arms&&r.arms.L[0]?{[r.arms.L[0]]:[0,0,-ak],[r.arms.R[0]]:[0,0,ak]}:{})});
  return {dur:ad,ground:'touch',lag:H?{[H]:.02}:{},show:[0,.2,.35,.45,.52,.7,1].map(x=>x*ad),keys:[K(0,'lin',{}),P(.38,'io',-.04,-10,-4,-14,-10,18),P(.47,'in',.08,18,8,20,24,6),P(.53,'snap',.09,20,9,22,26,4),P(.72,'io',.02,4,2,4,4,0),K(ad,'io',{})]};};
// legs with no foot bone: thighs swing, knees bend in the swing, the body bobs (no planting possible)
LIBGEN.walkFK=(r,o)=>{const T=o.T||1.05*Math.sqrt(o.big||1),A=o.thigh||18,arm=r.arms||{L:[],R:[]},armA=o.arm==null?14:o.arm;const L=r.legs.L,Rl=r.legs.R;
  return LIBGEN.cycle(T,16,ph=>{const c=Math.cos(TAU*ph),sw=u=>{u=((u%1)+1)%1;return u>.6?Math.sin(Math.PI*(u-.6)/.4):0;};
    return {plant:false,root:{t:[0,-.012*(.5+.5*Math.cos(2*TAU*(ph-.1))),0],r:[0,-4*c,0]},bones:LIBGEN.add({[L[0]]:[-A*c,0,0],[Rl[0]]:[A*c,0,0]},L[1]!==L[0]?{[L[1]]:[30*sw(ph),0,0],[Rl[1]]:[30*sw(ph+.5),0,0]}:{},
      arm.L[0]?{[arm.L[0]]:[armA*c,0,0]}:{},arm.R[0]?{[arm.R[0]]:[-armA*c,0,0]}:{},LIBGEN.each(r.spine,[0,4*c/Math.max(1,(r.spine||[]).length),0]))};},{ground:'lift'});};
// four legs without usable feet for IK: each leg swings from the hip (lateral sequence), the knee folds in the swing, the body bobs and nods
LIBGEN.walkQuadFK=(r,o)=>{o=o||{};const T=o.T||1.1*Math.sqrt(o.big||1),A=o.thigh||16,K=o.knee||28;const ph0=l=>o.trot?((l.f?0:.5)+(l.s>0?0:.5))%1:(l.f?0:.5)+(l.s>0?.25:0);   // trot: diagonal pairs together
  const yA=o.yaw||0,tA=o.tail||0,sp=r.spine||[],tl=r.tail||[];   // LF .25, RF 0, LH .75, RH .5
  return LIBGEN.cycle(T,16,ph=>{const B={};for(const l of r.legs){const u=((ph+ph0(l))%1+1)%1,sw=u>.65?Math.sin(Math.PI*(u-.65)/.35):0,c=Math.cos(TAU*u);B[l.b[0]]=[A*c,0,0];if(l.b[1])B[l.b[1]]=[-K*sw*(l.f?1:-1),0,0];}
    return {plant:false,root:{t:[0,-.01*(.5+.5*Math.cos(2*TAU*ph)),0],r:[1.5*Math.sin(2*TAU*ph),2*Math.sin(TAU*ph),0]},bones:LIBGEN.add(B,r.head?{[r.head]:[3*Math.sin(2*TAU*ph+1),0,0]}:{},sp.length&&yA?LIBGEN.each(sp,[0,yA*Math.sin(TAU*ph)/sp.length,0]):{},tl.length&&tA?Object.fromEntries(tl.map((t,i)=>[t,[0,-tA*Math.sin(TAU*(ph-.08*i))*(1+i*.5)/tl.length,0]])):{})};},{ground:'lift'});};
