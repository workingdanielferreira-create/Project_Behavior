'use strict';
/* Sound (Daniel 2026-12-03): every sound is SYNTHESIZED with Web Audio (no files): noise bursts through filters, pitched
   thumps, inharmonic metal rings, filtered whooshes. Each play varies a little (pitch, length, layers), so no two hits sound
   the same. Placed in 3D: quieter, duller (low-pass) and panned by where it happens relative to the camera.
   Bus: voice -> pan -> distance low-pass -> effects gain (settings.sfxVol) -> master gain (settings.sfxMaster, sfxOn) ->
   compressor -> speakers. The context starts on the first key / click / pad button (browsers need a gesture).
   Sounds: hits by weight (light tick .. blowback boom, a sub layer on heavy ones), block, parries (normal / perfect ring),
   perfect snap, break, finisher, K.O., splats; dash whoosh, blink zap, jump / double jump, landing thud, Lv3 rush; strike
   whooshes ON each hit moment of an attack (hittime.js), shots fired, the tell glint 'shing', transformations. */
const SFX={ctx:null,bus:null,master:null,noise:null,voices:0,MAXV:28};
function sfxInit(){if(SFX.ctx){if(SFX.ctx.state==='suspended')SFX.ctx.resume();return;}const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  try{const c=new AC();SFX.ctx=c;const comp=c.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=4;comp.attack.value=.003;comp.release.value=.18;comp.connect(c.destination);
    SFX.master=c.createGain();SFX.master.connect(comp);SFX.bus=c.createGain();SFX.bus.connect(SFX.master);sfxLevels();
    const n=c.createBuffer(1,c.sampleRate,c.sampleRate),d=n.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;SFX.noise=n;}catch(e){SFX.ctx=null;}}
function sfxLevels(){if(!SFX.ctx)return;const m=settings.sfxOn?settings.sfxMaster/100:0;SFX.master.gain.value=m*m;SFX.bus.gain.value=Math.pow(settings.sfxVol/100,2);}
['keydown','mousedown','touchstart'].forEach(ev=>window.addEventListener(ev,sfxInit,{capture:true}));
const _sfP=new THREE.Vector3(),_sfR=new THREE.Vector3();
// a voice output at a sim spot (x, y, z 2D px; null = on the listener): {node, t, end} or null when muted / too many
function sfxOut(x,y,z,vol){const c=SFX.ctx;if(!c||!settings.sfxOn||c.state!=='running'||SFX.voices>=SFX.MAXV)return null;
  let g=vol==null?1:vol,pan=0,cut=18000;
  if(x!=null&&typeof VA==='function'&&cam){const p=VA(x,y,z||0,1);if(typeof bendP==='function')bendP(p);_sfP.copy(p).sub(cam.position);const d=_sfP.length();
    g*=1/(1+Math.max(0,d-5)/9);cut=Math.max(900,18000/(1+Math.max(0,d-6)/6));_sfR.set(1,0,0).applyQuaternion(cam.quaternion);pan=clamp(_sfP.dot(_sfR)/Math.max(4,d),-.85,.85);}
  if(g<.02)return null;const t=c.currentTime;
  const out=c.createGain();out.gain.value=g;const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=cut;out.connect(lp);
  let tail=lp;if(c.createStereoPanner){const P=c.createStereoPanner();P.pan.value=pan;lp.connect(P);tail=P;}tail.connect(SFX.bus);
  SFX.voices++;return {node:out,t,c,done(end){setTimeout(()=>{SFX.voices--;try{tail.disconnect();}catch(e){}},(end-t)*1000+80);}};}
const vr=k=>1+rnd(-k,k);   // a little variation
// envelope: quick attack, exponential decay
function sfxEnv(g,t,a,dur,peak){g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+dur);}
// a filtered noise burst
function sfxNoise(V,type,f0,f1,q,a,dur,peak,delay){const c=V.c,t=V.t+(delay||0),s=c.createBufferSource();s.buffer=SFX.noise;s.loop=true;
  const fl=c.createBiquadFilter();fl.type=type;fl.Q.value=q;fl.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)fl.frequency.exponentialRampToValueAtTime(f1,t+a+dur);
  const g=c.createGain();sfxEnv(g,t,a,dur,peak);s.connect(fl);fl.connect(g);g.connect(V.node);s.start(t,Math.random()*.8);s.stop(t+a+dur+.05);return t+a+dur;}
// a pitched tone sweeping f0 -> f1
function sfxTone(V,type,f0,f1,a,dur,peak,delay){const c=V.c,t=V.t+(delay||0),o=c.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+a+dur);
  const g=c.createGain();sfxEnv(g,t,a,dur,peak);o.connect(g);g.connect(V.node);o.start(t);o.stop(t+a+dur+.05);return t+a+dur;}
// an inharmonic metal ring (parries, blade glints)
function sfxRing(V,base,dur,peak,delay){let end=0;[1,2.76,5.4,8.93].forEach((m,i)=>{end=Math.max(end,sfxTone(V,'sine',base*m*vr(.01),base*m*.995,.002,dur*(1-i*.18),peak/(1+i*.8),delay));});return end;}
function sfxPlay(fn,x,y,z,vol){const V=sfxOut(x,y,z,vol);if(!V)return;let end=V.t;try{end=fn(V)||V.t+.5;}catch(e){}V.done(end);}
const SND={
  // a landed hit, weight 1..4 (light .. blowback); big = the hit-stop moment (heavier layer)
  hit(f,wv,big){const w=clamp(wv|0,1,4);sfxPlay(V=>{let e=sfxNoise(V,'bandpass',2400*vr(.15),900,1.2,.001,.05+w*.035,.55+w*.1);
      e=Math.max(e,sfxTone(V,'triangle',180*vr(.1)/w*1.6,45,.002,.06+w*.05,.5+w*.15));
      if(w>=2)e=Math.max(e,sfxNoise(V,'lowpass',1800,300,.7,.002,.12+w*.06,.35+w*.1));
      if(w>=3&&big!==false)e=Math.max(e,sfxTone(V,'sine',70*vr(.1),28,.003,.25+w*.08,.9));
      if(w>=4)e=Math.max(e,sfxNoise(V,'lowpass',600,120,.5,.01,.6,.5));return e;},f.x,f.y,f.z);},
  block(f){sfxPlay(V=>Math.max(sfxNoise(V,'bandpass',1500*vr(.1),700,3,.001,.09,.6),sfxTone(V,'square',320*vr(.08),260,.001,.06,.12)),f.x,f.y,f.z);},
  parry(f){sfxPlay(V=>Math.max(sfxRing(V,900*vr(.06),.35,.35),sfxNoise(V,'highpass',4000,4000,.7,.001,.05,.3)),f.x,f.y,f.z);},
  perfect(f){sfxPlay(V=>{let e=sfxRing(V,1250*vr(.04),.9,.5);e=Math.max(e,sfxRing(V,1870*vr(.04),.7,.25,.04));return Math.max(e,sfxNoise(V,'highpass',6000,3000,.7,.001,.12,.4));},f.x,f.y,f.z);},
  snap(f){sfxPlay(V=>Math.max(sfxNoise(V,'bandpass',600,5000,1.5,.12,.08,.5),sfxRing(V,1500*vr(.05),.6,.35,.12)),f.x,f.y,f.z);},
  brk(f){sfxPlay(V=>{let e=sfxNoise(V,'highpass',3000*vr(.1),1500,.7,.001,.35,.7);e=Math.max(e,sfxTone(V,'sawtooth',220,55,.002,.5,.35));
      return Math.max(e,sfxTone(V,'sine',90,30,.004,.7,.9));},f.x,f.y,f.z);},
  finisher(f){sfxPlay(V=>{let e=sfxNoise(V,'bandpass',300,6000,1.2,.35,.05,.45);e=Math.max(e,sfxTone(V,'sine',55,25,.4,.9,1,0));
      return Math.max(e,sfxRing(V,660,1.2,.3,.35));},f.x,f.y,f.z);},
  ko(f){sfxPlay(V=>Math.max(sfxTone(V,'sine',80,22,.004,1.3,1),sfxNoise(V,'lowpass',900,100,.5,.005,1.4,.7),sfxRing(V,440,1.5,.15,.05)),f.x,f.y,f.z);},
  splat(f){sfxPlay(V=>Math.max(sfxTone(V,'sine',100*vr(.1),35,.003,.35,.9),sfxNoise(V,'lowpass',2500,200,.6,.002,.3,.7)),f.x,f.y,f.z);},
  dash(f,vol){sfxPlay(V=>sfxNoise(V,'bandpass',500*vr(.15),2600,1.4,.03,.18,.45),f.x,f.y,f.z,vol);},
  blink(f,vol){sfxPlay(V=>Math.max(sfxTone(V,'sine',2400*vr(.1),300,.002,.12,.25),sfxNoise(V,'highpass',5000,5000,.7,.001,.06,.25)),f.x,f.y,f.z,vol);},
  jump(f,second){sfxPlay(V=>second?Math.max(sfxNoise(V,'bandpass',800,3000,2,.02,.15,.35),sfxRing(V,1100,.3,.15)):sfxNoise(V,'bandpass',300,900,1.2,.01,.12,.35),f.x,f.y,f.z,.8);},
  land(f,hard){sfxPlay(V=>Math.max(sfxTone(V,'sine',hard?90:120,40,.002,hard?.25:.12,hard?.7:.35),sfxNoise(V,'lowpass',hard?1200:700,150,.6,.002,hard?.2:.1,hard?.5:.25)),f.x,f.y,f.z,.8);},
  rush(f){sfxPlay(V=>Math.max(sfxNoise(V,'bandpass',400,4000,1,.08,.4,.4),sfxTone(V,'sawtooth',90,180,.1,.35,.08)),f.x,f.y,f.z);},
  // a strike / swing whoosh, k = weight 1..3
  swing(f,k,vol){sfxPlay(V=>sfxNoise(V,'bandpass',(900+k*200)*vr(.2),k>=3?350:2200*vr(.15),1.6,.025,.07+k*.04,.3+k*.08),f.x,f.y,f.z,vol);},
  fire(f,vol){sfxPlay(V=>Math.max(sfxTone(V,'square',700*vr(.1),180,.001,.08,.15),sfxNoise(V,'bandpass',1800,600,1.5,.001,.1,.35)),f.x,f.y,f.z,vol);},
  clash(f,vol){sfxPlay(V=>Math.max(sfxRing(V,1700*vr(.05),.8,.45),sfxRing(V,2550*vr(.05),.6,.25,.02),sfxNoise(V,'highpass',5000,2500,.8,.001,.15,.55)),f.x,f.y,f.z,vol);},   // clash3d.js: blades / FX meeting
  grind(f,vol){sfxPlay(V=>sfxNoise(V,'bandpass',3000*vr(.2),3500,4,.005,.05,.25),f.x,f.y,f.z,vol);},   // clash3d.js: a lock / beam struggle grinding
  glint(f){sfxPlay(V=>sfxRing(V,2600*vr(.03),.28,.22),f.x,f.y,f.z);},
  transform(f){sfxPlay(V=>Math.max(sfxNoise(V,'bandpass',200,4000,1,.4,.6,.55),sfxTone(V,'sawtooth',60,240,.4,.6,.2),sfxTone(V,'sine',50,25,.5,.8,.8)),f.x,f.y,f.z);}};
/* ---- per sim tick: strike whooshes ON each hit moment of every fielded fighter's action, shots leaving (hittime.js), Lv3 rush ---- */
function sfxTick(){sfxLevels();if(!SFX.ctx||!settings.sfxOn)return;const me=sides[0].team[sides[0].on];
  const all=training?[me].concat(trainDummies()):onField();
  for(const f of all){if(!f||!f.on||f.ko)continue;const a=f.act;
    if(a&&a.kind!=='react'){const M=htMoments(f);if(M){const now=a.t*TICK,prev=a.sfxT==null?-1:a.sfxT;a.sfxT=now;
      if(now!==prev)for(const q of M){const at=q.travel?q.ms:q.ms-40;if(prev<at&&now>=at){const k=a.kind==='ult'?3:a.kind==='normal'?1:2;if(q.travel)SND.fire(f,f===me?1:.8);else SND.swing(f,k,f===me?1:.8);}}}}
    const lv=f.spdLv||1;if(lv>=3&&(f.sfxLv||1)<3)SND.rush(f);f.sfxLv=lv;}}
