'use strict';
/* Move list for the character select (Daniel 2026-12-04): every action a fighter can do, grouped, each with its
   damage, cooldown (or what triggers it), a short description and an icon id (moveicons.js).
   Read-only on the kit data: real kits read their FX Studio file (KITS[key].src.fxkit), stand-ins their hand kit.
   Studio overrides (FX Studio 3D action panel): action_settings[a].description (empty = auto text) and
   action_settings[a].icon (glyph id, empty / 'auto' = picked from the move's FX). */
const MoveDesc=(function(){
  const GROUPS=['Combo','Specials','Ultimate','Holds','Air & dash','Defence','Forms','Tag'];
  // actions that are locomotion / reactions, never shown as moves
  const SKIP=/^(idle|idle_ultimate|run(_\w+)?|walk|sprint|jump(_\w+)?|land|fall|air|air_move|fly_\w+|dodge(_\w+)?|dash|hit_\w+|stagger|knockdown|getup|ko|switch_out|impact)$/;
  const num=a=>{const m=/_(\d+)$/.exec(a);return m?+m[1]:1;};
  function groupOf(a){
    if(typeof COND3D!=='undefined'){if(COND3D.holdInfo&&COND3D.holdInfo(a))return 'Holds';if(COND3D.varInfo&&COND3D.varInfo(a))return 'Air & dash';}
    if(/^attack_(air|dash)/.test(a))return 'Air & dash';
    if(/^attack_normal/.test(a))return 'Combo';
    if(/^ultimate/.test(a))return 'Ultimate';
    if(/^(defend|parry)/.test(a))return 'Defence';
    if(/^transform/.test(a))return 'Forms';
    if(/^(switch_in|chain_attack)$/.test(a))return 'Tag';
    return 'Specials';}
  const GROUP_LINE={Combo:'A strike in the basic combo.',Specials:'A special attack.',Ultimate:'The ultimate.','Holds':'A held attack: keep the button down.',
    'Air & dash':'An attack used in the air or out of a dash.',Defence:'A defensive move.',Forms:'Changes into a stronger form.',Tag:'Plays when this fighter tags in.'};
  // FX technique / primitive -> [phrase, glyph]
  const STYLE={straight_slash:['a clean cut','slash'],diagonal_slash:['a diagonal cut','slash'],overhead_slash:['an overhead cut','slash'],rising_slash:['a rising cut','slash'],
    forward_sweep:['a sweeping cut','slash'],oath_oblivion:['twin keyblade spins','blades'],crescent_drag:['a ground-dragging crescent','crescent'],crescent_scatter:['scattering crescents','crescent'],
    crescent_fall:['a falling moon','crescent'],crescent_helix:['a helix of crescents','crescent'],crescent_return:['a returning crescent','crescent'],crescent_split:['a splitting crescent','crescent'],
    crescent_wave:['a crescent wave','crescent'],forward_thrust:['a thrust','thrust'],drill_bullet:['a drilling shot','thrust'],magnum:['a magnum shot','gun'],shotgun:['a shotgun blast','gun'],
    sniper_rail:['a rail shot','rail'],void_sniper:['a void sniper shot','rail'],rocket_barrage:['a rocket barrage','barrage'],ki_barrage:['a ki barrage','barrage'],charged_blast:['a charged blast','orb'],
    impact_punch:['an impact punch','fist'],serious_punch:['a serious punch','fist'],pfx_rocket_jab:['a rocket jab','fist'],pfx_phantom_rush:['a phantom rush','fist'],
    rising_kick:['a rising kick','kick'],axe_kick:['an axe kick','kick'],thrust_kick:['a thrust kick','kick'],spinning_kick:['a spinning kick','kick'],earth_cleaver:['an earth-splitting cleave','cleave'],
    repulse_nova:['a repulse nova','nova'],ifx_void_implosion:['a void implosion','nova'],gigantic_meteor:['a gigantic meteor','meteor'],aegis_wall:['an aegis wall','shield'],
    mirror_kata:['mirror blades','reflect'],chain_bastion:['binding chains','chain'],sanctuary_tether:['a sanctuary dome on a team-mate','shield'],lotus_mend:['a healing lotus','heal'],
    ssj_aura:['a power aura','aura'],tfx_golden_ascension:['a golden ascension','aura'],ifx_spark_star:['a star flash','star']};
  const PRIM={beam:['a beam','beam'],pulse:['a shockwave','nova'],ribbon:['a slashing trail','slash'],particles:['a burst of sparks','burst'],sprite:['a projectile','orb'],
    ghost:['afterimages','blink'],glow:['a glow','aura'],weapon:['a weapon swing','slash'],arc:['a crescent arc','crescent']};
  const MOVE={leap:'Leaps in',arc:'Arcs in',hit_retreat:'Strikes and springs back',zigzag:'Zig-zags in',back_forth:'Darts back and forth round the target',
    flank:'Fakes out to the flank',back:'Backs off',move:'Keeps moving',ally_dash:'Dashes to a threatened team-mate'};
  const MOVE_GLYPH={leap:'leap',arc:'leap',zigzag:'dash',back_forth:'dash',flank:'dash',hit_retreat:'dash',ally_dash:'dash'};
  const DEFEND={block:'Blocks incoming hits',reflect:'Reflects shots back at the shooter',deflect:'Deflects shots aside',absorb:'Soaks up hits and heals from them',cover:'Covers a team-mate from shots'};
  const GROUP_GLYPH={Combo:'slash',Specials:'star',Ultimate:'star',Holds:'hold','Air & dash':'air',Defence:'shield',Forms:'aura',Tag:'swap'};
  const isDmg=e=>e&&e.battle&&e.battle.deals_damage&&(+e.battle.damage||0)>0;
  const effKey=e=>{const s=e.params&&e.params.style;return s&&STYLE[s]?STYLE[s]:PRIM[e.prim]||null;};

  function secs(ms){if(ms<1000)return Math.round(ms)+' ms';const s=ms/1000;return (s>=10?s.toFixed(0):String(+s.toFixed(1)))+' s';}
  // readable condition text (FX Studio 3D catalogue labels, values filled in)
  function fval(c,f){const v=c[f[0]]!=null?c[f[0]]:f[3],k=f[2],PXM=(typeof COND3D!=='undefined'&&COND3D.PX_M)||1.8/28;
    if(k==='px')return (+v*PXM).toFixed(1)+' m';if(k==='pxs')return (+v*PXM).toFixed(1)+' m/s';if(k==='pct')return v+'%';
    if(k==='ms_'||f[0]==='ms')return secs(+v);if(Array.isArray(v))return v.join(', ');return String(v).replace(/_/g,' ');}
  const COND_TXT={every_ms:(c,v)=>'every '+v.ms,damage_taken:(c,v)=>'lost '+v.hp+' HP within '+v.ms,
    fx_near:(c,v)=>'enemy FX'+(c.tags?' tagged '+c.tags:'')+' within '+v.px,hit_by_fx:c=>'hit by enemy FX'+(c.tags?' tagged '+c.tags:''),
    action_triggered:(c,v)=>(c.who==='self'?'own ':c.who==='target'?'target\'s ':(v.who||'')+' ')+(v.action||'action')+' used within '+v.ms};
  function condText(c){if(!c||!c.type)return '';const T=typeof COND3D!=='undefined'&&COND3D.TYPES[c.type];
    const fs=T&&T.f?T.f.filter(x=>x[2]!=='chk'):[];const v={};fs.forEach(f=>{v[f[0]]=fval(c,f);});
    let l;if(COND_TXT[c.type])l=COND_TXT[c.type](c,v);
    else{l=T?T.l:c.type.replace(/_/g,' ');const f=fs[0];
      if(f){const out=v[f[0]];if(/\bN\b/.test(l))l=l.replace(/\bN\b( ms)?/,out);else if(/%$/.test(l)&&f[2]==='pct')l=l.replace(/\s*%$/,' '+out);else if(/…/.test(l))l=l.replace('…',out||'any');else l+=' '+out;}}
    return (c.not?'not ':'')+l;}
  function trigText(cfg){const cs=(cfg&&cfg.conditions)||[];if(!cs.length)return null;
    const parts=cs.map(condText).filter(Boolean);const join=cfg.logic==='all'?' and ':' or ';
    return parts.slice(0,4).join(join)+(parts.length>4?' …':'');}
  function cdText(m){if(m.cdMs>0)return secs(m.cdMs)+(m.trig?' · when '+m.trig:'');return m.trig?'Triggers: '+m.trig:'No cooldown';}

  function autoDesc(group,effs,cfg,lockMs){
    const out=[];const dm=effs.filter(isDmg),show=(dm.length?dm:effs);
    const ph=[];for(const e of show){const k=effKey(e);if(k&&!ph.includes(k[0]))ph.push(k[0]);if(ph.length>=3)break;}
    const list=ph.length>1?ph.slice(0,-1).join(', ')+' and '+ph[ph.length-1]:ph[0]||'';
    const mv=cfg&&MOVE[cfg.movement];const blink=cfg&&cfg.blink&&cfg.blink.enabled&&(cfg.blink.blinks||[]).length;
    let lead=blink?'Blinks to the target':mv||'';
    if(cfg&&cfg.defend&&DEFEND[cfg.defend.type])out.push(DEFEND[cfg.defend.type]+(list?', with '+list:'')+'.');
    else if(lead)out.push(lead+(list?' with '+list:'')+'.');
    else if(list)out.push((group==='Ultimate'?'Unleashes ':'Hits with ')+list+'.');
    else out.push(GROUP_LINE[group]);
    if(dm.length>1)out.push(dm.length+' hits.');
    if(lockMs>0)out.push('Can\'t be interrupted for '+secs(lockMs)+'.');
    return out.join(' ');}

  /* one action of an FX file -> move (also used by FX Studio 3D for its Description placeholder / Auto icon) */
  function moveOf(F,a,rank){
    const AS=F.action_settings||{},E=(F.effects||[]).filter(e=>e.enabled!==false);
    const cfg=AS[a]||{},group=groupOf(a),effs=E.filter(e=>e.action===a);
    const dmg=effs.filter(isDmg).reduce((s,e)=>s+(+e.battle.damage||0),0);
    const lockMs=Math.max(0,+cfg.uninterruptible_ms||0);
    const name=typeof prettyName==='function'?prettyName(F,a):a.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
    const trig=trigText(cfg);
    const own=typeof cfg.description==='string'&&cfg.description.trim()?cfg.description.trim():'';
    const auto=autoDesc(group,effs,cfg,lockMs);
    const first=effs.find(isDmg)||effs[0];const ek=first&&effKey(first);
    const blink=cfg.blink&&cfg.blink.enabled&&(cfg.blink.blinks||[]).length;
    let autoIcon=ek?ek[1]:blink?'blink':MOVE_GLYPH[cfg.movement]||GROUP_GLYPH[group];
    if(group==='Defence'&&/parry|reflect/.test(a))autoIcon='reflect';
    const icon=cfg.icon&&cfg.icon!=='auto'&&(typeof MoveIcons==='undefined'||MoveIcons.has(cfg.icon))?cfg.icon:autoIcon;
    const tags=[];if(lockMs>0)tags.push('Armor');if(cfg.movement&&cfg.movement!=='stand'&&MOVE[cfg.movement])tags.push('Travels');
    if(effs.some(e=>isDmg(e)&&e.motion&&/travel|homing|path/.test(e.motion.kind)))tags.push('Projectile');
    if(effs.some(e=>isDmg(e)&&e.battle.blockable===false))tags.push('Unblockable');
    const r=rank?rank(a):0;
    return {id:a,a2d:a,group,name,dmg:Math.round(dmg),cdMs:Math.max(0,+cfg.cooldown_ms||0),trig,desc:own||auto,auto,autoIcon,custom:!!own,tags,icon,ult:group==='Ultimate',badge:0,
      order:GROUPS.indexOf(group)*1e5+r*10+num(a)};}
  function realMoves(k){
    const F=k.src.fxkit||{},T=F.timing||{},AS=F.action_settings||{};
    const AO=Array.isArray(F.action_order)?F.action_order:[],rank=a=>{const i=AO.indexOf(a);return i<0?1e4:i;};
    const acts=Object.keys(T).filter(a=>!SKIP.test(a)&&(!/^transform/.test(a)||k.forms3d||((AS[a]||{}).conditions||[]).length));
    return acts.map(a=>moveOf(F,a,rank));}
  function standinMoves(k){const out=[];const add=(d,group,i)=>{if(!d||d.none)return;const dmg=(d.hits||[]).reduce((s,h)=>s+(+h[1]||0),0);
      out.push({id:group+i,a2d:d.n2d||'',group,name:d.name||(group==='Combo'?'Attack '+(i+1):group),dmg,cdMs:d.mcd||d.cd||0,trig:null,
        desc:GROUP_LINE[group]+((d.hits||[]).length>1?' '+d.hits.length+' hits.':''),auto:'',custom:false,tags:d.armor?['Armor']:[],
        icon:group==='Combo'?(k.melee?'slash':'gun'):GROUP_GLYPH[group],ult:group==='Ultimate',badge:0,order:GROUPS.indexOf(group)*1e5+i});};
    (k.normals||[]).forEach((d,i)=>add(d,'Combo',i));add(k.special,'Specials',0);add(k.special2,'Specials',1);add(k.ult,'Ultimate',0);add(k.defend,'Defence',0);
    return out;}

  const cache={};
  function list(key){if(cache[key])return cache[key];const k=typeof KITS!=='undefined'&&KITS[key];if(!k)return [];
    const moves=(k.src&&k.src.fxkit?realMoves(k):standinMoves(k)).sort((a,b)=>a.order-b.order);
    const seen={};for(const m of moves){seen[m.icon]=(seen[m.icon]||0)+1;}
    const n={};for(const m of moves)if(seen[m.icon]>1)m.badge=n[m.icon]=(n[m.icon]||0)+1;   // same glyph twice -> numbered
    return cache[key]=moves;}
  function stats(key){const k=KITS[key];if(!k)return null;
    return {hp:k.hp,speed:k.speed,reach:k.reach,melee:k.melee,desc:(k.src&&k.src.description)||'',forms:k.forms3d?k.forms3d.length:0};}
  return {GROUPS,list,stats,cdText,condText,secs,of:(F,a)=>moveOf(F||{},a,null),clear:()=>{for(const k in cache)delete cache[k];}};
})();
if(typeof module!=='undefined')module.exports=MoveDesc;
