'use strict';
/* ================= menus =================
   The in-game screens that replace the old page text: title, teams,
   settings, controls, pause and results. One overlay (#menu), one screen at
   a time, a back stack (Esc = back; on the pause screen Esc resumes).
   Keyboard: Up / Down move between items, Left / Right change a value,
   Enter / Space press. Mouse works everywhere. */
const Menu=(function(){
  const root=$('menu');
  let cur=null,stack=[],result=null;

  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const btn=(id,label,cls)=>'<button type="button" class="mb'+(cls?' '+cls:'')+'" data-nav data-act="'+id+'">'+label+'</button>';
  const KEYS=Object.keys(NAMES);
  const SLOT=['Lead','Tag 1','Tag 2'];

  /* ---------- screens ---------- */
  function title(){
    const t=settings.teams;const nm=a=>a.map(k=>esc(NAMES[k]||k)).join(' · ');
    return '<div class="scr title"><div class="brand"><span class="eyebrow">Project Behavior</span><h1>BEHAVIOR <em>3D</em></h1><span class="ver">V3 · foundation build</span></div>'+
      '<nav class="stack">'+btn('fight','Fight','primary')+btn('training','Training')+btn('teams','Teams')+btn('settings','Settings')+btn('controls','Controls')+btn('fullscreen',document.fullscreenElement?'Leave fullscreen':'Fullscreen')+'</nav>'+
      '<p class="foot"><b>'+nm(t[0])+'</b> <span>vs</span> <b>'+nm(t[1])+'</b><br><small>F11 fullscreen · Alt+F4 quit</small></p></div>';}

  /* ---------- teams: the character select (Daniel 2026-12-04) ----------
     Portrait grid of every fighter, your 3 slots + the enemy's 3, the hovered fighter standing in 3D (teamview.js)
     with every move as an icon (moveicons.js) and a tooltip: description, damage, cooldown / triggers (movedesc.js).
     The showcase (info, moves, 3D) changes only when a card or a filled slot is CLICKED (Enter / pad A), never on hover.
     Picking fills the ACTIVE slot and moves on to the next empty one; right-click fills the enemy's next slot;
     drag a card onto a slot / a slot onto a slot (swap). The edit is a draft: settings.teams only takes it once all
     six slots are filled, and the scene is rebuilt when leaving the screen. Presets = settings.teamPresets. */
  const SIDE=['You','Enemy'];
  const SEL={draft:null,act:[0,0],show:null,preOpen:false,naming:false,dirty:false};
  const selDraft=()=>SEL.draft||(SEL.draft=settings.teams.map(t=>[0,1,2].map(i=>KITS[t[i]]?t[i]:null)));
  const selFull=()=>selDraft().every(t=>t.every(Boolean));
  const ORDER=[[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]];
  function selNext(s,i){const D=selDraft(),at=ORDER.findIndex(o=>o[0]===s&&o[1]===i);
    for(let j=1;j<=6;j++){const o=ORDER[(at+j)%6];if(!D[o[0]][o[1]])return o.slice();}return ORDER[(at+1)%6].slice();}
  function selSet(s,i,k){const D=selDraft();D[s][i]=k;SEL.dirty=true;if(selFull()){settings.teams=D.map(t=>t.slice());saveSettings();}}
  function selPick(k,toEnemy){if(!KITS[k])return;let s=SEL.act[0],i=SEL.act[1];
    if(toEnemy){const D=selDraft();s=1;i=D[1].indexOf(null);if(i<0)i=SEL.act[0]===1?SEL.act[1]:0;selSet(s,i,k);if(SEL.act[0]===1&&SEL.act[1]===i)SEL.act=selNext(s,i);}
    else{selSet(s,i,k);SEL.act=selNext(s,i);}
    selRefresh();}
  const initials=k=>esc((KITS[k]&&KITS[k].short)||String(NAMES[k]||k).slice(0,2).toUpperCase());
  const ptImg=(k,cls)=>{const u=TeamView.cached(k);return '<span class="'+cls+'" style="--c:'+cssc(KITS[k].col)+';--f:'+cssc(KITS[k].fx)+'">'+
    (u?'<img src="'+u+'" alt="">':'<img data-pt="'+esc(k)+'" alt="" hidden>')+'<em>'+initials(k)+'</em></span>';};
  function selSlotsHTML(){const D=selDraft();
    return [0,1].map(s=>'<section class="sside s'+s+'"><h2>'+SIDE[s]+'</h2>'+[0,1,2].map(i=>{const k=D[s][i],on=SEL.act[0]===s&&SEL.act[1]===i;
      return '<button type="button" class="sslot'+(on?' on':'')+(k?'':' empty')+'" data-nav data-key="slot" data-side="'+s+'" data-i="'+i+'" draggable="'+(!!k)+'">'+
        '<span class="sl">'+SLOT[i]+'</span>'+(k?ptImg(k,'mini')+'<span class="who2"><b>'+esc(NAMES[k])+'</b><small>'+esc(ROLES[k]||'')+'</small></span><i class="clr" data-clr title="Clear">✕</i>'
        :'<span class="mini blank">+</span><span class="who2"><b>Empty</b><small>'+(on?'Pick a fighter':'Click to pick here')+'</small></span>')+'</button>';}).join('')+'</section>').join('');}
  function selChips(k){const D=selDraft();let h='';for(let s=0;s<2;s++)for(let i=0;i<3;i++)if(D[s][i]===k)h+='<i class="chip c'+s+'">'+(s?'E':'Y')+(i?'·T'+i:'·L')+'</i>';return h;}
  function selCardsHTML(){return KEYS.map(k=>'<button type="button" class="card" data-nav data-key="card:'+esc(k)+'" data-k="'+esc(k)+'" draggable="true" title="'+esc(NAMES[k])+'">'+
    ptImg(k,'pt')+'<b>'+esc(NAMES[k])+'</b><span class="chips">'+selChips(k)+'</span></button>').join('');}
  function selRange(f){let lo=1e9,hi=-1e9;for(const k of KEYS){const v=+KITS[k][f]||0;lo=Math.min(lo,v);hi=Math.max(hi,v);}return [lo,hi];}
  function selBar(label,v,f,txt){const [lo,hi]=selRange(f);const p=hi>lo?.15+.85*(v-lo)/(hi-lo):1;
    return '<div class="sbar"><span>'+label+'</span><i><u style="width:'+Math.round(p*100)+'%"></u></i><b>'+txt+'</b></div>';}
  function selShowHTML(k){const kit=KITS[k];if(!kit)return '';const st=MoveDesc.stats(k),mv=MoveDesc.list(k),fx=cssc(kit.fx);
    let h='<div class="shead" style="--f:'+fx+'"><h2>'+esc(NAMES[k])+'</h2><span class="role">'+esc(ROLES[k]||'')+'</span></div>'+
      (st.desc?'<p class="cdesc">'+esc(st.desc)+'</p>':'')+
      '<div class="sbars" style="--f:'+fx+'">'+selBar('HP',kit.hp,'hp',kit.hp)+selBar('Speed',kit.speed,'speed',Math.round(kit.speed/BODY*1.8*10)/10+' m/s')+
      selBar('Reach',kit.reach,'reach',(kit.reach/BODY*1.8).toFixed(1)+' m')+'<div class="stags"><i>'+(kit.melee?'Melee':'Ranged')+'</i>'+(st.forms?'<i>'+st.forms+' form'+(st.forms>1?'s':'')+'</i>':'')+(kit.flight?'<i>Flies</i>':'')+'</div></div>';
    h+='<div class="moves">';for(const g of MoveDesc.GROUPS){const ms=mv.filter(m=>m.group===g);if(!ms.length)continue;
      h+='<div class="mg"><span>'+g+'</span><div class="mrow">'+ms.map(m=>'<button type="button" class="mv'+(m.ult?' u':'')+'" data-nav data-key="mv:'+esc(m.id)+'" data-mv="'+esc(m.id)+'" aria-label="'+esc(m.name)+'">'+
        MoveIcons.svg(m.icon,kit.fx,{ult:m.ult,badge:m.badge})+'</button>').join('')+'</div></div>';}
    return h+'</div><div class="seltip" hidden></div>';}
  function selTipHTML(k,m){const kit=KITS[k];
    return '<div class="th">'+MoveIcons.svg(m.icon,kit.fx,{ult:m.ult})+'<div><b>'+esc(m.name)+'</b><small>'+esc(m.group)+' · '+esc(m.a2d.replace(/_/g,' '))+'</small></div></div>'+
      '<p>'+esc(m.desc)+'</p><div class="tn"><span>Damage <b>'+(m.dmg?m.dmg:'—')+'</b></span><span>'+(m.cdMs>0?'Cooldown <b>'+esc(MoveDesc.secs(m.cdMs))+'</b>':'<b>'+esc(m.trig?'Triggered':'No cooldown')+'</b>')+'</span></div>'+
      (m.trig?'<p class="tt">'+(m.cdMs>0?'When ':'Triggers when ')+esc(m.trig)+'</p>':'')+(m.tags.length?'<div class="tg">'+m.tags.map(t=>'<i>'+esc(t)+'</i>').join('')+'</div>':'');}
  function selPresetsHTML(){const P=settings.teamPresets||[];
    return '<div class="selpre"'+(SEL.preOpen?'':' hidden')+'>'+(P.length?P.map((p,j)=>'<div class="pr"><button type="button" class="mb" data-nav data-key="pre" data-i="'+j+'" data-pre="'+j+'">'+esc(p.name)+
      '<small>'+esc(p.teams.map(t=>t.map(x=>NAMES[x]||'—').join(' · ')).join('  vs  '))+'</small></button><button type="button" class="mb x" data-nav data-key="predel" data-i="'+j+'" data-predel="'+j+'" aria-label="Delete preset">✕</button></div>').join('')
      :'<p class="note">No saved teams yet.</p>')+
      (SEL.naming?'<div class="pr"><input id="prename" maxlength="28" placeholder="Team name" value="Team '+(P.length+1)+'"><button type="button" class="mb primary" data-nav data-act="presave">Save</button></div>'
        :'<button type="button" class="mb" data-nav data-act="prenew"'+(selFull()?'':' disabled title="Fill all six slots first"')+'>+ Save current teams</button>')+'</div>';}
  function teams(){selDraft();const k0=SEL.show||selDraft()[SEL.act[0]][SEL.act[1]]||KEYS[0];SEL.show=null;
    return '<div class="scr sel"><header class="selbar"><h1>Teams</h1><span class="sub">One fighter per side is on the field; the other two wait to be tagged in.</span>'+
      '<nav class="row">'+btn('prtoggle','Presets ▾')+btn('random','Random')+btn('swap','Swap')+btn('mirror','Mirror')+btn('clear','Clear')+'</nav>'+selPresetsHTML()+'</header>'+
      '<div class="selbody"><div class="selslots">'+selSlotsHTML()+'</div>'+
      '<div class="selmid"><div class="selgrid">'+selCardsHTML()+'</div><div class="selshow"></div></div>'+
      '<div class="selview" data-k="'+esc(k0)+'"><div id="selv3d"></div><div class="big"><em></em></div><small>Drag to turn</small></div></div>'+
      '<footer class="selfoot"><span class="hint"></span><nav class="row">'+btn('back','Back')+btn('fight','Fight','primary')+'</nav></footer></div>';}
  function selHint(){const D=selDraft(),[s,i]=SEL.act,h=root.querySelector('.selfoot .hint');if(!h)return;
    h.innerHTML='Picking: <b class="c'+s+'">'+SIDE[s]+' · '+SLOT[i]+'</b> &nbsp; <kbd>Click</kbd> pick <kbd>Right-click</kbd> enemy <kbd>Drag</kbd> place / swap <kbd>Del</kbd> clear <kbd>[ ]</kbd> slot <kbd>Y</kbd> side'+(selFull()?'':' &nbsp; <em>Fill every slot to fight</em>');
    const f=root.querySelector('[data-act="fight"]');if(f)f.disabled=!selFull();}
  /* the showcase: fighter info + moves + the 3D preview follow the hovered / focused card, else the active slot */
  function selShow(k){if(!k||!KITS[k])return;const box=root.querySelector('.selshow'),v=root.querySelector('.selview');if(!box||!v)return;
    if(box.dataset.k===k)return;box.dataset.k=k;box.innerHTML=selShowHTML(k);selWireMoves(box,k);
    v.dataset.k=k;v.style.setProperty('--c',cssc(KITS[k].col));v.style.setProperty('--f',cssc(KITS[k].fx));
    v.querySelector('.big em').textContent=(KITS[k].short||'').toUpperCase();
    const host=v.querySelector('#selv3d');const ok=TeamView.attach(host)&&TeamView.show(k);v.classList.toggle('no3d',!ok);}
  function selActiveKey(){const D=selDraft();return D[SEL.act[0]][SEL.act[1]];}
  function selWireMoves(box,k){const tip=box.querySelector('.seltip');const mv=MoveDesc.list(k);
    const on=el=>{const m=mv.find(x=>x.id===el.dataset.mv);if(!m)return;tip.innerHTML=selTipHTML(k,m);tip.hidden=false;
      const b=box.getBoundingClientRect(),r=el.getBoundingClientRect();let x=r.left-b.left+r.width/2-tip.offsetWidth/2;x=clamp(x,0,Math.max(0,b.width-tip.offsetWidth));
      tip.style.left=x+'px';const up=r.top-b.top-tip.offsetHeight-8;tip.style.top=(up>=0?up:r.bottom-b.top+8)+'px';};
    const off=()=>{tip.hidden=true;};
    box.querySelectorAll('.mv').forEach(el=>{el.addEventListener('mouseenter',()=>on(el));el.addEventListener('focus',()=>on(el));el.addEventListener('mouseleave',off);el.addEventListener('blur',off);});}
  function selRefresh(){const sl=root.querySelector('.selslots');if(!sl)return;const f=document.activeElement,fk=f&&f.dataset?navKey(f):null;
    sl.innerHTML=selSlotsHTML();root.querySelectorAll('.card').forEach(c=>{c.querySelector('.chips').innerHTML=selChips(c.dataset.k);});
    const pre=root.querySelector('.selpre');if(pre){pre.outerHTML=selPresetsHTML();}
    selWire(root.querySelector('.selslots'));selWire(root.querySelector('.selpre'));selPortraits();selHint();
    if(fk&&!document.activeElement.isConnected||document.activeElement===document.body){const n=nav().find(e=>navKey(e)===fk);n&&n.focus({preventScroll:true});}}
  function selPortraits(){const want={};root.querySelectorAll('img[data-pt]').forEach(img=>{const k=img.dataset.pt;img.removeAttribute('data-pt');img.dataset.ptk=k;want[k]=1;});
    for(const k in want)TeamView.portrait(k,u=>{if(!u)return;root.querySelectorAll('img[data-ptk="'+k+'"]').forEach(im=>{im.src=u;im.hidden=false;im.removeAttribute('data-ptk');});});}
  // wire the parts that selRefresh rebuilds (slots, presets panel)
  function selWire(scope){if(!scope)return;
    scope.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('click',()=>act(b.dataset.act)));
    scope.querySelectorAll('.sslot').forEach(b=>{const s=+b.dataset.side,i=+b.dataset.i;
      b.addEventListener('click',ev=>{if(ev.target.closest('[data-clr]')){selSet(s,i,null);SEL.act=[s,i];}else SEL.act=[s,i];selRefresh();selShow(selActiveKey());});
      b.addEventListener('dragstart',ev=>{ev.dataTransfer.setData('text/pb-slot',s+','+i);ev.dataTransfer.effectAllowed='move';});
      b.addEventListener('dragover',ev=>{ev.preventDefault();b.classList.add('drop');});b.addEventListener('dragleave',()=>b.classList.remove('drop'));
      b.addEventListener('drop',ev=>{ev.preventDefault();b.classList.remove('drop');const D=selDraft();const k=ev.dataTransfer.getData('text/pb-card');const from=ev.dataTransfer.getData('text/pb-slot');
        if(k)selSet(s,i,k);else if(from){const [fs,fi]=from.split(',').map(Number);const a=D[fs][fi];selSet(fs,fi,D[s][i]);selSet(s,i,a);}
        SEL.act=[s,i];selRefresh();});});
    scope.querySelectorAll('[data-pre]').forEach(b=>b.addEventListener('click',()=>{const p=(settings.teamPresets||[])[+b.dataset.pre];if(!p)return;
      SEL.draft=[0,1].map(s=>[0,1,2].map(i=>KITS[p.teams[s]&&p.teams[s][i]]?p.teams[s][i]:null));SEL.dirty=true;if(selFull()){settings.teams=SEL.draft.map(t=>t.slice());saveSettings();}
      SEL.preOpen=false;SEL.act=selNext(1,2);selRefresh();selShow(selActiveKey());}));
    scope.querySelectorAll('[data-predel]').forEach(b=>b.addEventListener('click',()=>{settings.teamPresets.splice(+b.dataset.predel,1);saveSettings();selRefresh();}));
    const inp=scope.querySelector('#prename');if(inp){inp.focus();inp.select();}}
  function selSetup(){selWire(root.querySelector('.selslots'));selWire(root.querySelector('.selpre'));
    const grid=root.querySelector('.selgrid');
    grid.querySelectorAll('.card').forEach(c=>{const k=c.dataset.k;
      c.addEventListener('click',()=>{selPick(k,false);selShow(k);});   // the showcase changes on a click only (Daniel 2026-12-04), never on hover / focus
      c.addEventListener('contextmenu',ev=>{ev.preventDefault();selPick(k,true);selShow(k);});
      c.addEventListener('dragstart',ev=>{ev.dataTransfer.setData('text/pb-card',k);ev.dataTransfer.effectAllowed='copy';});});
    const v=root.querySelector('.selview');selShow(v.dataset.k);selPortraits();selHint();}
  // arrow keys / D-pad: move to the nearest item that way (cards, slots, moves, buttons are one 2D field)
  function selMove(dx,dy){const items=nav().filter(e=>e.offsetParent&&!e.disabled);const a=document.activeElement;
    if(!items.includes(a)){items[0]&&items[0].focus();return;}
    const r=a.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;let best=null,bs=1e9;
    for(const e of items){if(e===a)continue;const q=e.getBoundingClientRect(),ex=q.left+q.width/2,ey=q.top+q.height/2;
      const along=(ex-cx)*dx+(ey-cy)*dy,across=Math.abs((ex-cx)*dy)+Math.abs((ey-cy)*dx);if(along<=4)continue;
      const sc=along+across*2.2;if(sc<bs){bs=sc;best=e;}}
    best&&best.focus();}
  function selKey(ev){const a=document.activeElement;
    if(a&&a.id==='prename'){if(ev.code==='Enter'){ev.preventDefault();act('presave');}else if(ev.code==='Escape'){ev.preventDefault();SEL.naming=false;selRefresh();}
      ev.stopImmediatePropagation();return true;}
    const D={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[ev.code];
    if(D){ev.preventDefault();selMove(D[0],D[1]);return true;}
    if(ev.code==='Delete'||ev.code==='Backspace'){ev.preventDefault();const t=a&&a.classList.contains('sslot')?[+a.dataset.side,+a.dataset.i]:SEL.act;
      selSet(t[0],t[1],null);SEL.act=t;selRefresh();return true;}
    if(ev.code==='BracketLeft'||ev.code==='BracketRight'){ev.preventDefault();const at=ORDER.findIndex(o=>o[0]===SEL.act[0]&&o[1]===SEL.act[1]);
      SEL.act=ORDER[(at+(ev.code==='BracketLeft'?5:1))%6].slice();selRefresh();selShow(selActiveKey());return true;}
    if(ev.code==='KeyY'){ev.preventDefault();SEL.act=[1-SEL.act[0],SEL.act[1]];selRefresh();selShow(selActiveKey());return true;}
    if(ev.code==='KeyF'){ev.preventDefault();act('fight');return true;}
    return false;}
  function selLeave(){TeamView.stop();if(SEL.dirty&&selFull()&&!running)newGame();SEL.draft=null;SEL.dirty=false;SEL.preOpen=false;SEL.naming=false;}

  function seg(key,opts){return '<div class="seg" data-nav data-cyc="seg" data-key="'+key+'" tabindex="0">'+opts.map(o=>'<button type="button" tabindex="-1" data-v="'+o[0]+'" aria-pressed="'+(settings[key]===o[0])+'">'+o[1]+'</button>').join('')+'</div>';}
  function tog(key){return '<button type="button" class="tog" data-nav data-tog="'+key+'" aria-pressed="'+!!settings[key]+'">'+(settings[key]?'On':'Off')+'</button>';}
  // a numeric setting: slider + value, Left / Right steps it (data-cyc="num")
  function num(key,label,mn,mx,st,unit,help){const v=settings[key];return '<div class="srow"><div><b>'+label+'</b>'+(help?'<small>'+help+'</small>':'')+'</div><div class="rng" data-nav data-cyc="num" data-key="'+key+'" data-min="'+mn+'" data-max="'+mx+'" data-step="'+st+'" data-unit="'+unit+'" tabindex="0"><input type="range" min="'+mn+'" max="'+mx+'" step="'+st+'" value="'+v+'" tabindex="-1" aria-label="'+label+'"><output>'+String(+(+v).toFixed(2))+unit+'</output></div></div>';}
  function settingsScr(){
    const row=(l,ctl,help)=>'<div class="srow"><div><b>'+l+'</b>'+(help?'<small>'+help+'</small>':'')+'</div>'+ctl+'</div>';
    return '<div class="scr wide"><h1>Settings</h1><div class="sets">'+
      row('Control level',seg('level',[['watch','Watch'],['commander','Commander'],['handson','Hands-on']]),'Watch: AI vs AI. Commander: the AI fights, your inputs take over. Hands-on: your fighter only acts when you press. (Tab in game)')+
      row('Game speed','<div class="rng" data-nav data-cyc="pace" tabindex="0"><input type="range" min="25" max="100" step="5" value="'+settings.pace+'" tabindex="-1"><output>'+settings.pace+'%</output></div>')+
      row('Camera',seg('cam',[['shoulder','Over the shoulder'],['dynamic','Dynamic'],['wide','Wide'],['cinematic','Cinematic']]),'Dynamic cuts between angles and on launches and ultimates. Cinematic: a director picks composed shots (two-shot, low hero angle, crane, orbit, long lens), event shots on ultimates / heavy hits / launches / K.O.s and on scenery breaking, on a weighted camera rig. (C in game)')+
      '<h3 class="sgroup">Steady camera (every camera)</h3>'+
      row('Keep my fighter in frame',tog('camKeepOn'),'If a shot (Dynamic, Cinematic, tracking, sky or an action shot) lets your fighter slip out of the safe zone, the camera glides back to the steady over-the-shoulder shot. Shots that would lose your fighter are skipped.')+
      num('camSafePct','Safe zone',50,95,5,'%','How much of the screen your fighter must stay inside (100 = the very edge).')+
      num('camSmoothMs','Camera smoothing',0,600,10,' ms','How softly the camera follows. Higher = calmer but lags more behind dashes.')+
      num('camTurnDps','Turn speed limit',30,360,10,'°/s','The most the camera swings round per second when the fighters circle or pass through each other.')+
      num('shakePct','Shake strength',0,100,5,'%','Hits gently rock the view. 0 = no shake.')+
      '<h3 class="sgroup">Sight lines (every camera)</h3>'+
      row('Move round obstacles',tog('sightMove'),'Planet: when a tree, pillar or landmark would block the fighters, the camera swings, rises or pulls in to a clear line first.')+
      num('sightMaxDeg','Max swing',0,80,5,'°','How far round the fighters the camera may swing off the shot to see past something.')+
      num('sightRaise','Max rise',0,10,.5,' m','How far it may rise to look over something.')+
      row('See-through',tog('sightFade'),'Anything still between the camera and the fighters dithers out (and comes back once clear).')+
      num('sightFadePct','See-through amount',0,80,5,'%','How much of a blocking object is left drawn. 0 = gone.')+
      row('X-ray silhouettes',tog('xrayOn'),'A fighter still hidden (by something not faded, or the planet horizon) shows as a flat team-coloured silhouette.')+
      num('xrayPct','X-ray strength',5,100,5,'%','')+
      '<h3 class="sgroup">Cinematic camera</h3>'+
      num('cineShotMin','Shortest shot',.5,10,.1,' s','Each shot is held a random time between these (shorter in a burst).')+
      num('cineShotMax','Longest shot',.5,15,.1,' s','')+
      num('cineCutPct','Cut chance',0,100,5,'%','A shot change is a hard cut this often, else the camera glides to the next shot.')+
      num('cineWeight','Camera weight',0,100,5,'%','Low = a heavy camera that lags and swings in; high = snappy.')+
      num('cineDamp','Overshoot damping',30,120,5,'%','Below 100 the camera overshoots a little and settles, like a real operator. 100 = no overshoot.')+
      num('cineLeadMs','Look ahead',0,800,25,' ms','The view leads the fighters by this much of their movement.')+
      num('cineFrame','Composed framing',0,150,5,'%','Lead room: the fighters sit off centre with space the way they move (rule of thirds). 0 = always centred.')+
      num('cineDutch','Dutch tilt',0,25,1,'°','The most the camera tilts on intense moments (bursts, low shots, ultimates).')+
      row('Event shots',tog('cineEvents'),'Ultimate = low hero shot pushing in; launch / spike = a crane on the thrown fighter; K.O. = slow orbit on the fallen.')+
      num('cineCrash','Crash zoom',0,50,1,'%','Heavy hits punch the view in by this much, then it springs back.')+
      row('Destruction shots',tog('cineBreakOn'),'A tree, pillar or scenery piece breaking near the fight cuts to a short shot of the break with a touch of slow-mo.')+
      num('cineBreakMinM','Least height',0,20,.5,' m','Only pieces at least this tall get a shot.')+
      num('cineBreakS','Break shot length',.3,4,.1,' s','More breaks during it stretch it a little (a chain through a grove reads as one shot).')+
      num('cineBreakSlowMs','Break slow-mo',0,1500,50,' ms','')+
      num('cineBreakCdS','Break shot cooldown',0,30,.5,' s','')+
      '<h3 class="sgroup">Knockback tracking shot</h3>'+
      row('Tracking shot',tog('trackOn'),'Over the shoulder, Dynamic and Cinematic: when one hit throws a fighter far, the camera swoops in behind it in one move, rides along with it facing the way it flies, then glides back just before the knockback ends.')+
      num('trackMinPx','Starts at knockback',200,3000,50,' px','A single hit must carry the fighter at least this far.')+
      num('trackDist','Distance behind',1.5,14,.5,' m','')+
      num('trackHeight','Height above',0,6,.25,' m','')+
      row('Golden-ratio framing',tog('trackGolden'),'Puts the flying fighter on the top-right golden-ratio crossing of the frame (off = centred).')+
      row('Side',seg('trackSide',[['right','Right'],['left','Left']]),'Which quarter the camera swings to.')+
      num('trackAngle','Angle',0,90,5,'°','3/4 view: how far the camera swings off straight behind the flight. 0 = straight behind (full face of a fighter thrown backwards).')+
      num('trackZoom','Zoom in',0,60,5,'%','How much narrower the view gets while tracking.')+
      num('trackInMs','Swoop-in time',100,1500,20,' ms','The single move from the normal shot to the fighter.')+
      num('trackOutMs','Glide-back time',100,2000,20,' ms','')+
      num('trackLeadMs','Ease out early',0,1000,25,' ms','Start the glide back this long before the knockback ends.')+
      num('trackMaxS','Longest track',.5,6,.25,' s','Ends sooner when the fighter lands and stops.')+
      num('trackCdS','Cooldown',0,30,.5,' s','Least time between two tracking shots.')+
      '<h3 class="sgroup">Sky shot</h3>'+
      row('Sky shot',tog('skyOn'),'Over the shoulder, Dynamic and Cinematic: when one fighter is high in the sky and far from the other, the camera pulls away, swings round to behind the higher fighter and looks down over its shoulder at the lower one. Wins over every other shot.')+
      num('skyGapM','Least height gap',1,40,.5,' m','One body = 1.8 m.')+
      num('skyDistM','Least distance',2,80,1,' m','Between the two fighters.')+
      num('skyEndPct','Ends under',30,100,5,'%','Ends once the height gap or distance drops under this share of its start value...')+
      num('skyEndMs','... for',0,2000,50,' ms','...for this long (a bobbing jump does not flicker the shot).')+
      num('skyBack','Distance behind',1,15,.5,' m','')+
      num('skyShoulder','Shoulder offset',0,5,.25,' m','')+
      row('Shoulder',seg('skySide',[['right','Right'],['left','Left']]),'')+
      num('skyUp','Height above',-2,6,.25,' m','Above the high fighter\'s chest.')+
      num('skyZoom','Zoom in',0,60,5,'%','')+
      num('skyPull','Pull away',0,20,.5,' m','How far the camera pulls out mid-swing on the way in.')+
      num('skyInMs','Swing-in time',200,4000,50,' ms','The gradual pull away + turn round to behind the high fighter.')+
      num('skyOutMs','Glide-back time',100,3000,50,' ms','')+
      '<h3 class="sgroup">Hit timing</h3>'+
      row('Tell glint',tog('tellOn'),'A white-hot glint flashes on the attacker\'s weapon just before a hit that will reach you (the Parry / Space keys light up then too). The hit moment comes from the character\'s FX file, then from where its hits really land.')+
      row('Enemy wind-up',tog('windupOn'),'An AI attack on you that would land sooner than the lead time plays to halfway to its hit, then holds that coil pose while the glint shines, so every hit can be read. Your own attacks keep full speed.')+
      num('tellMs','Tell lead time',100,600,10,' ms','How long before the hit the glint shows. The parry window is 330 ms (perfect: its first 130 ms).')+
      '<h3 class="sgroup">Sound</h3>'+
      row('Sound',tog('sfxOn'),'Synthesized sound effects: hits, parries, dashes, jumps, strikes, shots. Quieter and duller the further from the camera.')+
      num('sfxMaster','Master volume',0,100,1,'%','')+
      num('sfxVol','Effects volume',0,100,1,'%','')+
      '<h3 class="sgroup">Gamepad</h3>'+
      num('padDead','Stick dead zone',5,60,1,'%','How far a stick must move before it counts.')+
      num('padCamSens','Camera speed',20,300,5,'%','Right stick: how fast the camera orbits.')+
      row('Invert camera up / down',tog('padInvertY'),'')+
      row('Rumble',tog('padRumble'),'The pad rumbles on hits you deal and take.')+
      '<h3 class="sgroup">Stagger</h3>'+
      row('Stagger bar',tog('stagOn'),'Every fighter (you too) has a stagger bar under its HP. Hits fill it by weight (more in a combo, a counter, from specials and the ultimate); a perfect parry or perfect snap fills a big chunk of the attacker\'s. Full = dazed: cannot act, takes more damage, no combo cap. An ultimate on a dazed target is a FINISHER.')+
      num('stagDelayMs','Drain delay',0,10000,100,' ms','No stagger added for this long: the bar drains.')+
      num('stagDrainPct','Drain rate',0,100,1,'%/s','Share of the bar drained per second.')+
      num('stagDazeMs','Daze time',500,8000,100,' ms','How long a full bar dazes.')+
      num('stagTakenPct','Dazed damage bonus',0,200,5,'%','Extra damage a dazed fighter takes.')+
      num('stagPerfectPct','Perfect parry / snap',0,100,1,'%','Share of the attacker\'s bar a perfect parry or perfect snap fills.')+
      num('stagFinisherPct','Finisher damage',100,400,5,'%','An ultimate started on a dazed target deals this much.')+
      '<h3 class="sgroup">Energy</h3>'+
      row('Energy meter',tog('enOn'),'Every fighter has an energy meter under its stagger bar. Earn it by landing hits, perfect parries / snaps / clash wins, taking damage and a slow trickle. Spend it: Shift+K / L = EX special, Shift+Space = flash cancel (or break free while stunned), the ultimate needs a full meter. Off = ultimates on their cooldowns.')+
      num('enBars','Bars',1,6,1,'','The ultimate needs them all.')+
      num('enHitL','Gain: light hit',0,50,1,'','Energy per landed hit (100 = one bar); x1.5 in a combo or a counter.')+
      num('enHitM','Gain: medium hit',0,50,1,'','')+
      num('enHitH','Gain: heavy hit',0,50,1,'','')+
      num('enHitB','Gain: blowback hit',0,80,1,'','')+
      num('enTakenPct','Gain from damage taken',0,300,5,'%','Energy per 1 % of max HP lost, in % of a unit (60 = a 10 % HP hit gives 6).')+
      num('enSkill','Gain: perfect / clash win',0,100,1,'','Perfect parry, perfect snap, clash won.')+
      num('enRegen','Trickle',0,20,.5,'/s','Energy per second, always.')+
      num('enExCost','EX special cost',0,300,5,'','Shift+K / Shift+L. Plays the character\'s attack_special_ex / attack_special_2_ex, else the special boosted.')+
      num('enExDmgPct','EX boost damage',100,300,5,'%','Damage of a boosted EX special (no own EX action); it also has armour.')+
      num('enFlashCost','Flash cancel cost',0,300,5,'','Shift+Space: cut your current move or dash at once.')+
      num('enFlashSlowMs','Flash cancel slow-mo',0,1000,10,' ms','')+
      num('enBreakCost','Break free cost',0,300,5,'','Shift+Space while stunned (not dazed): burst out of a combo.')+
      num('enBreakIframeMs','Break free guard',0,2000,25,' ms','Invulnerable after breaking free.')+
      num('enAiBreakHits','AI breaks free after',1,20,1,' hits','The AI bursts out of a combo this long (if it has the energy).')+
      '<h3 class="sgroup">Clashes</h3>'+
      row('Clashes',tog('clashOn'),'Blades, FX, shots and beams that meet clash. You and the AI.')+
      row('Melee clash',tog('clashMelee'),'Two hits landing together lock the blades. Press J (or parry) on the white flash: the faster reaction wins (its strike lands, a counter window opens); the loser is staggered. Too early = you lose. AI vs AI: the heavier move + momentum.')+
      row('Slash FX clash',tog('clashFx'),'Two damaging slash / punch FX touching lock the same way.')+
      row('Shot clash',tog('clashShots'),'Shots / orbs / travelling FX meeting in flight: about even = both burst, else the stronger flies on.')+
      row('Beam struggle',tog('clashBeams'),'Two held beams meeting head on: mash J / K to push the contact point. Reaching the other fighter overwhelms them (their beam is swallowed, yours hits).')+
      num('clashWindowMs','Melee timing window',20,300,5,' ms','How close two hit moments must be to lock.')+
      num('clashCdMs','Time between clashes',0,20000,250,' ms','No new clash this long after one (shots excepted).')+
      num('clashFlashMinMs','Flash after (min)',100,3000,25,' ms','The flash comes a random time after the lock, from this ...')+
      num('clashFlashMaxMs','Flash after (max)',100,3000,25,' ms','... to this.')+
      num('clashAiReactMs','AI reaction',60,1000,10,' ms','How fast the AI answers the flash.')+
      num('clashAiJitterMs','AI reaction spread',0,500,10,' ms','+- this, random each clash.')+
      num('clashStaggerMs','Loser stagger',100,3000,50,' ms','How long the loser of a melee clash is staggered.')+
      num('clashMashPct','Push per press',1,20,1,'%','Beam struggle: how far one press pushes the contact point.')+
      num('clashAiMashHz','AI push rate',1,20,1,'/s','Beam struggle: AI presses per second (more with more HP and momentum).')+
      num('clashBeamMaxMs','Struggle time limit',1000,20000,250,' ms','The side ahead when time runs out wins.')+
      num('clashBeamWinPct','Overwhelm damage',0,60,1,'%','Of the loser\'s max HP, on top of the winning beam.')+
      '<h3 class="sgroup">Chain attack</h3>'+
      row('Team chain attack',tog('chainOn'),'A break you cause (the enemy\'s stagger bar full, dazed) slows time and shows your two bench partners: Q / E calls one in for its chain strike (its chain_attack action, else its switch-in), then it leaves and your fighter comes back. After the cut-ins, I = the ultimate finisher (needs a full meter). No pick in time = the chain ends, the daze runs on. The AI chains too.')+
      num('chainMax','Cut-ins per chain',1,2,1,'','Each partner once.')+
      num('chainWindowMs','Time to pick',500,6000,100,' ms','Per prompt, in slow-mo.')+
      num('chainDmgPct','Chain strike damage',25,300,5,'%','On top of the dazed bonus.')+
      num('chainStrikeMaxMs','Cut-in length (max)',500,6000,100,' ms','A partner leaves after its strike, or after this at the latest.')+
      num('chainAiReactMs','AI pick delay',100,2000,25,' ms','')+
      '<h3 class="sgroup">Knockback combos</h3>'+
      row('Combos',tog('comboOn'),'A fighter still stunned by a hit can be hit again. Each hit redirects its flight: a light hit holds it near you, a heavy one throws it the new way. You and the AI.')+
      row('Auto chase',tog('comboChase'),'A melee attacker snaps after the fighter it knocked back. Off: catch it yourself (dash in with Space) or with the lock-on.')+
      num('comboChaseMs','Chase delay',0,600,10,' ms','Auto chase: how long after the hit it sets off.')+
      num('comboCap','Combo cap',2,20,1,' hits','The hit that reaches this count still lands, then the target breaks free.')+
      num('comboDecayPct','Decay per hit',0,40,1,'%','Each hit already in the combo: this much less damage and stun.')+
      num('comboBreakMs','Break-free guard',0,2000,50,' ms','After breaking free the target cannot be hit until its stun ends plus this.')+
      num('comboReachPct','Extra reach',0,200,5,'%','Melee reach against a stunned, flying target.')+
      num('comboLift','Air juggle lift',0,1500,25,' px/s','Each combo hit on an airborne target lifts it this much (less each hit).')+
      '<h3 class="sgroup">Lock-on (T or middle mouse)</h3>'+
      num('lockHomePx','Homing range',0,3000,50,' px','Attack keys snap in to the locked target from up to this far.')+
      row('Tracking shot while locked',tog('lockTrack'),'Off: the camera stays on the over-the-shoulder shot of your target while locked on.')+
      '<h3 class="sgroup">Hold attacks</h3>'+
      num('holdMs','Hold time',100,1000,10,' ms','An attack key (J / K / L / I) still down this long plays its hold action (attack_hold ...), cutting into the tap attack it started.')+
      '<h3 class="sgroup">Dash (Space)</h3>'+
      num('dashPx','Dash distance',100,1200,10,' px','Space dashes exactly this far the way WASD points (no direction = the way you face). 88 px = one body (1.8 m); 300 px is about 6 m. Attack keys during a dash play the attack_dash_* actions.')+
      '<h3 class="sgroup">Display</h3>'+
      row('Show intents',tog('labels'),'Each fighter\'s rhythm intent above its head.')+
      row('Feel panel',tog('feel'),'Live numbers against the 2D duel ranges.')+
      row('Ground check',tog('groundCheck'),'A ring under each fighter\'s feet: green = on the ground, blue = in the air on purpose (jump, launch, flight, a movement lift), red = standing on nothing (feet in the air while it should stand, or over a crater / trench), amber = sunk into the ground. Each new red / amber case is logged in the console (F12) with the fighter and clip.')+
      row('AI parries',tog('aiParry'),'Computer fighters parry by chance (you always parry with Ctrl+Space).')+
      '<h3 class="sgroup">Phase parry (normals / specials)</h3>'+
      row('Phase parry',tog('ppOn'),'Normal attacks and specials: a signal icon over the defender (you and the AI) turns yellow when an attack / FX is within the far distance (a press = HOLD parry, keep holding) and red when the hit is under the red time away (a press = TIMED parry, armed until contact). Projectile: timed = reflect, hold = deflect. Beam: timed = deflect (split if you hold a weapon), hold = block. Ranged melee / melee: timed = counter, hold = block. Off = the old parry for everything. Ultimates always use the old parry.')+
      row('Signal icon',tog('ppIconOn'),'Show the yellow / red signal icon above heads.')+
      num('ppIconPct','Signal icon size',30,300,5,'%','')+
      num('ppFarM','Yellow distance',5,60,1,' m','An attack / FX this close turns the icon yellow (hold parry).')+
      num('ppRedMs','Red time',200,2000,50,' ms','A hit this soon turns the icon red (timed parry).')+
      num('ppMeleeM','Ranged melee from',2,30,.5,' m','A weapon hit from this far or further is ranged melee (timed = counter + knockback); closer is melee (timed = deflect + counter).')+
      num('ppBlockPct','Hold block cut',0,100,5,'%','Damage a hold parry block takes off (no knockback).')+
      num('ppHoldOwnPct','Hold: own stagger',0,100,1,'%','Share of your own stagger bar a hold parry fills, once per threat (a string of shots, one beam, one attack).')+
      num('ppTimedTgtPct','Timed: target stagger',0,100,1,'%','Share of the attacker\'s stagger bar a timed reflect / counter fills.')+
      num('ppBeamOwnPct','Timed beam: own stagger',0,100,1,'%','Share of your own bar a timed beam deflect / split fills.')+
      num('ppCounterStagMs','Ranged counter stagger',0,2000,50,' ms','How long a timed parry of a ranged melee hit staggers the attacker.')+
      num('ppMeleeStagMs','Melee deflect stagger',0,2000,50,' ms','How long a timed parry of a melee hit staggers the attacker (time for your counter).')+
      num('aiHoldPct','AI hold chance',0,100,1,'%','Chance the AI hold-parries when its icon turns yellow.')+
      num('aiTimedPct','AI timed chance',0,100,1,'%','Chance the AI timed-parries when its icon turns red.')+
      row('Quality',seg('quality',[['low','Low'],['medium','Medium'],['high','High']]),'Render resolution. Lower it if the game stutters.')+
      row('Fullscreen','<button type="button" class="tog" data-nav data-act="fullscreen" aria-pressed="'+!!document.fullscreenElement+'">'+(document.fullscreenElement?'On':'Off')+'</button>','Or press F11.')+
      '</div><nav class="row">'+btn('back','Back','primary')+'</nav></div>';}

  function controls(){
    const K=[['WASD','Steer, relative to the camera. Through a camera cut you keep running the same way until you change keys. (Commander: the AI takes back over 0.6 s after you let go)'],['Shift (hold)','Sprint: Lv2 speed while held. Double-tap and hold = Lv3 (characters with Lv3 speed on in FX Studio 3D)'],['Space','Dash a fixed distance (Settings: Dash distance) your WASD way, else the way you face. Flyers + R / F: up / down. An attack key during it = its dash attack. An enemy hit that reaches you during the dash = perfect snap. A glint on the attacker\'s weapon shows a hit is coming'],['Right mouse / Ctrl+Space','Parry. Normals / specials (phase parry): watch the icon over your head. Yellow = press and HOLD: block (projectiles deflected away). Red = press once, TIMED, armed until the hit: a projectile goes back at its shooter, a beam is deflected (split if you hold a weapon), a weapon hit is countered. No icon = a short whiff. Ultimates: right on the hit = perfect (no damage, attacker staggered, counter window), a bit late = normal parry'],['J','Chain: the next attack. Pressed during a chain hit, it starts once that hit reaches its cancel point (FX Studio 3D: Chain cancel at %, default 60 %)'],['Shift+K / Shift+L','EX special (1 bar): the character\'s own EX move, else the special boosted (more damage, armour). Pad: hold R3 + Y / RB'],['Shift+Space','Flash cancel (1 bar): cut your current move or dash at once. While stunned: break free (1 bar). Pad: hold R3 + B'],['I (full meter)','The ultimate needs a full energy meter and empties it'],['Clash','Blades or slash FX meeting lock: press J (or parry) on the white flash, faster than the enemy. Beam struggle: mash J / K to push the contact point'],['K / L','Special / second special'],['I','Ultimate'],['J / K / L / I (hold)','Hold the key: after the hold time (Settings) the hold action cuts in (attack_hold / attack_special_hold / attack_special_2_hold / ultimate_hold). Hold R / F, be in the air, or hold WASD forward / back / left / right for that action\'s _up / _down / _air / _fwd / _bwd / _left / _right version where the character has one. It charges, loops or repeats while held as set in FX Studio 3D'],['G','Transform: step up to the next form (characters with Transformations set in FX Studio 3D). Each form changes speed / damage / damage taken, which actions can be used and the body\'s clips'],['1 2 3 4','Call an intent: pressure · punish (target open) · reset · feint'],['Q / E','Tag a partner in (enters with an attack). After a BREAK (enemy dazed): call that partner in for a chain attack; then I = finisher'],['R','Jump. Press again in the air = double jump, then gravity brings you down'],['F','Fast fall (in the air)'],['R / F (flyers)','Characters that can fly: hold to climb / descend, let go to stay at that height. With Space: snap straight up / down'],['T / Middle mouse','Lock on to the enemy (Training: the nearest dummy). WASD: in / out / circle it, the camera holds the shot on it, attacks snap in to it. Again to release'],['C','Camera: over the shoulder / dynamic / wide / cinematic'],['Tab','Control level'],['Esc / P','Pause'],['Gamepad','Left stick move (push depth = walk .. run), click L3 = sprint Lv2, double-click = Lv3 · Right stick camera orbit (eases back after 2 s; locked on in Training, flick = next dummy) · A jump · B dash · X chain · Y special · RB special 2 · RT ultimate · LB parry · LT hold = lock-on · D-pad up transform, down fast fall, left / right tag · View camera · Start pause. Menus: D-pad / stick, A press, B back']];
    return '<div class="scr wide"><h1>Controls</h1><dl class="keys">'+K.map(k=>'<dt>'+k[0]+'</dt><dd>'+esc(k[1])+'</dd>').join('')+'</dl>'+
      '<nav class="row">'+btn('back','Back','primary')+'</nav></div>';}

  function pause(){
    return '<div class="scr"><h1>Paused</h1><nav class="stack">'+btn('resume','Resume','primary')+(running&&training?btn('training','Training settings')+btn('restart','Restart training'):btn('restart','Restart fight'))+btn('settings','Settings')+btn('controls','Controls')+btn('title','Quit to title')+'</nav></div>';}

  function results(){
    const r=result||{win:false,rows:[]};
    return '<div class="scr"><h1 class="'+(r.win?'win':'lose')+'">'+(r.win?'Victory':'Defeat')+'</h1><table class="res">'+r.rows.map(x=>'<tr><td>'+esc(x[0])+'</td><td>'+esc(x[1])+'</td></tr>').join('')+'</table>'+
      '<nav class="row">'+btn('fight','Rematch','primary')+btn('teams','Change teams')+btn('title','Title')+'</nav></div>';}


  /* ---------- training screen: top-down map of the arena (training.js) ----------
     Click empty ground = drop a dummy (it takes the last behaviour / character you picked), drag = move it,
     right-click = remove it, Delete = remove the selected one. The panel sets the selected dummy. */
  let trSel=0,trDrag=-1,trLast={beh:'stand',kit:''};
  const who=(k,sub)=>{const kit=KITS[k];return '<span class="who"><i style="background:'+cssc(kit.col)+';box-shadow:0 0 0 2px '+cssc(kit.fx)+'"></i><b>'+esc(NAMES[k]||kit.name)+'</b><small>'+esc(sub||((ROLES[k]||'')+' · '+kit.hp+' HP'))+'</small></span>';};
  const pick=(cyc,k,sub)=>'<div class="slot" data-nav data-cyc="'+cyc+'" tabindex="0"><button type="button" class="ar" data-step="-1" tabindex="-1" aria-label="Previous">◀</button>'+who(k,sub)+'<button type="button" class="ar" data-step="1" tabindex="-1" aria-label="Next">▶</button></div>';
  function trainingScr(){
    const T=trainCfg(),ds=T.dummies;trSel=Math.min(trSel,ds.length-1);const d=ds[trSel];const live=running&&training;
    const m=z=>(z/BODY*1.8).toFixed(1)+' m';
    let side='<h3>Your fighter</h3>'+pick('trfighter',trainFighterKey());
    side+='<h3>'+(d?'Dummy '+(trSel+1):'Dummies')+' <small style="color:var(--muted);letter-spacing:0">'+ds.length+' / '+TRAIN.maxDummies+'</small></h3>';
    if(d){side+='<div class="seg" data-nav data-cyc="trbeh" tabindex="0">'+TRAIN_BEH.map(b=>'<button type="button" tabindex="-1" data-v="'+b[0]+'" aria-pressed="'+(d.beh===b[0])+'">'+b[1]+'</button>').join('')+'</div>'+
        '<p class="note">'+({stand:'Never moves or acts. A good punching bag.',guard:'Blocks every hit (damage −70 %) and parries by chance.',fight:'Fights back with its character\'s AI, at half damage.'}[d.beh]||'')+'</p>'+
        pick('trkit',trainDummyKit(d))+
        '<div class="rng" data-nav data-cyc="trz" tabindex="0"><span style="font-size:.85em;color:var(--muted)">Height</span><input type="range" min="0" max="'+ZMAX+'" step="25" value="'+Math.round(d.z||0)+'" tabindex="-1"><output>'+m(d.z||0)+'</output></div>'+
        '<nav class="row" style="justify-content:flex-start">'+btn('trdel','Remove dummy')+btn('trclear','Clear all')+'</nav>';}
    else side+='<p class="note">Click the map to drop a dummy. With none, your fighter trains alone (it only acts on your inputs).</p>';
    return '<div class="scr wide"><h1>Training</h1><p class="sub">You alone on the field with practice dummies. Nobody is K.O.\'d: HP refills after a short pause.</p>'+
      '<div class="trgrid"><div class="trmapw"><canvas id="trmap"></canvas><small>Click = drop a dummy · drag = move · right-click / Delete = remove · ◆ = you'+(live?' (now)':' (start)')+'</small></div><div class="trside">'+side+'</div></div>'+
      '<nav class="row">'+(live?btn('back','Back to training','primary'):btn('back','Back')+btn('trstart','Start training','primary'))+'</nav></div>';}
  function trMapXY(cv,ev){const r=cv.getBoundingClientRect();return [clamp((ev.clientX-r.left)/r.width*MAPW,60,MAPW-60),clamp((ev.clientY-r.top)/r.height*MAPH,60,MAPH-60)];}   // map px (the old arena area)
  function trHit(cv,ev){const r=cv.getBoundingClientRect(),ds=trainCfg().dummies;let bi=-1,bd=14;
    ds.forEach((d,i)=>{const dd=Math.hypot(ev.clientX-r.left-d.x/MAPW*r.width,ev.clientY-r.top-d.y/MAPH*r.height);if(dd<bd){bd=dd;bi=i;}});return bi;}
  function trDraw(){const cv=root.querySelector('#trmap');if(!cv)return;const dpr=window.devicePixelRatio||1,cw=Math.max(200,Math.floor(cv.parentNode.clientWidth-parseFloat(getComputedStyle(cv.parentNode).paddingLeft)*2)),ch=Math.round(cw*MAPH/MAPW);
    if(cv.width!==Math.round(cw*dpr)||cv.style.width!==cw+'px'){cv.width=Math.round(cw*dpr);cv.height=Math.round(ch*dpr);cv.style.width=cw+'px';cv.style.height=ch+'px';}
    const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,cw,ch);const sx=cw/MAPW,sy=ch/MAPH;
    g.fillStyle='#0c1026';g.fillRect(0,0,cw,ch);g.strokeStyle='#1e2548';g.lineWidth=1;
    for(let x=0;x<=MAPW;x+=300){g.beginPath();g.moveTo(x*sx+.5,0);g.lineTo(x*sx+.5,ch);g.stroke();}for(let y=0;y<=MAPH;y+=300){g.beginPath();g.moveTo(0,y*sy+.5);g.lineTo(cw,y*sy+.5);g.stroke();}
    g.strokeStyle='#2a3360';g.strokeRect(.5,.5,cw-1,ch-1);
    // you: start spot, or where your fighter is now while training runs
    const p=running&&training?sides[0].team[0]:null;const px=((p?p.x:TRAIN_START[0])-MX0)*sx,py=((p?p.y:TRAIN_START[1])-MY0)*sy,kit=KITS[trainFighterKey()];
    g.save();g.translate(px,py);g.rotate(Math.PI/4);g.fillStyle=cssc(kit.col);g.strokeStyle='#fff';g.lineWidth=1.5;g.fillRect(-6,-6,12,12);g.strokeRect(-6,-6,12,12);g.restore();
    g.font='600 11px '+getComputedStyle(document.body).fontFamily;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#e8ecfb';g.fillText('YOU',px,py-15);
    const COL={stand:'#9aa1bd',guard:'#8fd3ff',fight:'#ff6a80'};
    trainCfg().dummies.forEach((d,i)=>{const x=d.x*sx,y=d.y*sy;
      if(d.z>0){const up=Math.min(28,d.z/ZMAX*28+4);g.strokeStyle=COL[d.beh]||'#9aa1bd';g.setLineDash([2,2]);g.beginPath();g.moveTo(x,y);g.lineTo(x,y-up);g.stroke();g.setLineDash([]);
        g.fillStyle='#c9cfe6';g.textAlign='left';g.fillText('↑'+(d.z/BODY*1.8).toFixed(1)+'m',x+11,y-up);g.textAlign='center';}
      g.beginPath();g.arc(x,y,9,0,TAU);g.fillStyle=COL[d.beh]||'#9aa1bd';g.fill();
      if(i===trSel){g.lineWidth=2.5;g.strokeStyle='#ffffff';g.stroke();g.beginPath();g.arc(x,y,13,0,TAU);g.lineWidth=1;g.strokeStyle='rgba(255,255,255,.45)';g.stroke();}
      g.fillStyle='#0c1026';g.fillText(String(i+1),x,y+.5);});}
  function trSetup(){const cv=root.querySelector('#trmap');if(!cv)return;trDraw();
    cv.addEventListener('mousedown',ev=>{if(ev.button!==0)return;ev.preventDefault();const T=trainCfg(),i=trHit(cv,ev);
      if(i>=0){trSel=i;trDrag=i;}else if(T.dummies.length<TRAIN.maxDummies){const [x,y]=trMapXY(cv,ev);T.dummies.push({x,y,z:0,beh:trLast.beh,kit:trLast.kit});trSel=trDrag=T.dummies.length-1;saveSettings();}
      else{trDrag=-1;}render(root.querySelector('[data-cyc="trbeh"]'));});
    cv.addEventListener('contextmenu',ev=>{ev.preventDefault();const i=trHit(cv,ev);if(i<0)return;trRemove(i);});}
  function trRemove(i){const T=trainCfg();if(i<0||i>=T.dummies.length)return;T.dummies.splice(i,1);trSel=Math.max(0,Math.min(trSel,T.dummies.length-1));saveSettings();render();}
  window.addEventListener('mousemove',ev=>{if(trDrag<0||cur!=='training')return;const cv=root.querySelector('#trmap'),d=trainCfg().dummies[trDrag];if(!cv||!d)return;[d.x,d.y]=trMapXY(cv,ev);trDraw();});
  window.addEventListener('mouseup',()=>{if(trDrag<0)return;trDrag=-1;saveSettings();});
  window.addEventListener('resize',()=>{if(cur==='training')trDraw();});

  const SCREENS={title,teams,settings:settingsScr,controls,pause,results,training:trainingScr};

  /* ---------- actions ---------- */
  function act(id){
    switch(id){
    case'fight':if(cur==='teams'){if(!selFull())return;SEL.dirty=false;selLeave();}begin();break;
    case'teams':show('teams');break;
    case'settings':show('settings');break;
    case'controls':show('controls');break;
    case'back':back();break;
    case'resume':setPaused(false);break;
    case'restart':if(training)trainBegin();else begin();break;
    case'training':show('training');break;
    case'trstart':trainBegin();break;
    case'trdel':trRemove(trSel);break;
    case'trclear':trainCfg().dummies.length=0;trSel=0;saveSettings();render();break;
    case'title':toTitle();break;
    case'fullscreen':toggleFullscreen();break;
    case'random':{const r=()=>KEYS.slice().sort(()=>Math.random()-.5).slice(0,3);const D=selDraft();[r(),r()].forEach((t,s)=>t.forEach((k,i)=>selSet(s,i,k)));selRefresh();selShow(selActiveKey());break;}
    case'swap':{const D=selDraft();SEL.draft=[D[1],D[0]];selSet(0,0,SEL.draft[0][0]);selRefresh();break;}
    case'mirror':{const D=selDraft();D[0].forEach((k,i)=>selSet(1,i,k));selRefresh();break;}
    case'clear':SEL.draft=[[null,null,null],[null,null,null]];SEL.act=[0,0];SEL.dirty=true;selRefresh();break;
    case'prtoggle':SEL.preOpen=!SEL.preOpen;SEL.naming=false;selRefresh();{const f=root.querySelector('.selpre [data-nav]');SEL.preOpen&&f&&f.focus();}break;
    case'prenew':if(selFull()){SEL.naming=true;selRefresh();}break;
    case'presave':{const inp=root.querySelector('#prename');const name=(inp&&inp.value.trim())||'Team '+((settings.teamPresets||[]).length+1);
      if(!Array.isArray(settings.teamPresets))settings.teamPresets=[];settings.teamPresets.push({name,teams:selDraft().map(t=>t.slice())});
      if(settings.teamPresets.length>12)settings.teamPresets.shift();saveSettings();SEL.naming=false;selRefresh();break;}}}
  function refreshTitleTeams(){if(!running)newGame();}
  function cycle(el,step){
    const c=el.dataset.cyc;
    if(c==='seg'){const key=el.dataset.key;const vs=[...el.querySelectorAll('button')].map(b=>b.dataset.v);setSeg(key,vs[clamp(vs.indexOf(settings[key])+step,0,vs.length-1)]);render(el);}
    else if(c==='pace'){setPace(clamp(settings.pace+step*5,25,100));render(el);}
    else if(c==='num'){const k=el.dataset.key,st=+el.dataset.step;settings[k]=clamp(Math.round((settings[k]+step*st)/st)*st,+el.dataset.min,+el.dataset.max);saveSettings();render(el);}
    else if(c==='trfighter'){const T=trainCfg();const k=trainFighterKey();T.fighter=KEYS[(KEYS.indexOf(k)+step+KEYS.length)%KEYS.length];saveSettings();render(el);}
    else if(c==='trkit'||c==='trbeh'||c==='trz'){const d=trainCfg().dummies[trSel];if(!d)return;
      if(c==='trkit'){const k=trainDummyKit(d);d.kit=KEYS[(KEYS.indexOf(k)+step+KEYS.length)%KEYS.length];trLast.kit=d.kit;}
      else if(c==='trbeh'){const vs=TRAIN_BEH.map(b=>b[0]);d.beh=vs[clamp(vs.indexOf(d.beh)+step,0,vs.length-1)];trLast.beh=d.beh;}
      else d.z=clamp((+d.z||0)+step*50,0,ZMAX);
      saveSettings();render(el);}}
  function setSeg(key,v){if(key==='level')setLevel(v);else if(key==='cam')setCam(v);else{settings[key]=v;saveSettings();if(key==='quality')applyQuality();}}
  function toggleFullscreen(){try{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen();}catch(e){}}
  document.addEventListener('fullscreenchange',()=>{if(cur==='title'||cur==='settings')render();setTimeout(resize,50);});

  /* ---------- rendering + input ---------- */
  function render(keep){
    if(cur!=='teams'&&SEL.draft)selLeave();   // left the character select: free its 3D preview, rebuild the scene
    if(!cur){root.hidden=true;return;}
    const sel=keep&&keep.dataset?navKey(keep):null;
    root.hidden=false;root.className='menu m-'+cur+(running&&!ended?' over':'');root.innerHTML=SCREENS[cur]();
    root.querySelectorAll('[data-act]').forEach(b=>b.addEventListener('click',()=>act(b.dataset.act)));
    root.querySelectorAll('[data-tog]').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.tog;settings[k]=!settings[k];saveSettings();render(b);}));
    root.querySelectorAll('[data-cyc="trfighter"],[data-cyc="trkit"]').forEach(el=>el.querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',ev=>{ev.stopPropagation();cycle(el,+b.dataset.step);})));
    root.querySelectorAll('[data-cyc="seg"]').forEach(el=>el.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{setSeg(el.dataset.key,b.dataset.v);render(el);})));
    root.querySelectorAll('[data-cyc="trbeh"]').forEach(el=>el.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const d=trainCfg().dummies[trSel];if(!d)return;d.beh=trLast.beh=b.dataset.v;saveSettings();render(el);})));
    root.querySelectorAll('[data-cyc="trz"] input').forEach(inp=>inp.addEventListener('input',()=>{const d=trainCfg().dummies[trSel];if(!d)return;d.z=+inp.value;inp.nextElementSibling.textContent=(d.z/BODY*1.8).toFixed(1)+' m';saveSettings();trDraw();}));
    if(cur==='training')trSetup();
    if(cur==='teams')selSetup();
    root.querySelectorAll('[data-cyc="num"] input').forEach(inp=>inp.addEventListener('input',()=>{const el=inp.parentNode,st=+el.dataset.step;settings[el.dataset.key]=+inp.value;inp.nextElementSibling.textContent=String(+(+inp.value).toFixed(2))+el.dataset.unit;saveSettings();}));
    root.querySelectorAll('[data-cyc="pace"] input').forEach(inp=>inp.addEventListener('input',()=>{setPace(+inp.value);inp.nextElementSibling.textContent=inp.value+'%';}));
    const items=nav();let f=sel?items.find(e=>navKey(e)===sel):null;(f||items[0])&&(f||items[0]).focus({preventScroll:true});}
  function nav(){return [...root.querySelectorAll('[data-nav]')];}
  function navKey(el){return [el.dataset.act,el.dataset.tog,el.dataset.cyc,el.dataset.key,el.dataset.side,el.dataset.i].join('|');}
  window.addEventListener('keydown',ev=>{
    if(!cur)return;
    const items=nav();const i=items.indexOf(document.activeElement);
    if(cur==='teams'&&selKey(ev))return;   // character select: 2D grid moves, slot keys, preset name typing
    if(ev.code==='Escape'||ev.code==='KeyP'&&cur==='pause'){ev.preventDefault();ev.stopImmediatePropagation();if(cur==='pause')setPaused(false);else if(cur!=='title'&&cur!=='results')back();return;}
    if(ev.code==='ArrowDown'||ev.code==='ArrowUp'||ev.code==='Tab'){ev.preventDefault();const d=(ev.code==='ArrowUp'||(ev.code==='Tab'&&ev.shiftKey))?-1:1;const n=items[(i+d+items.length)%items.length];n&&n.focus();return;}
    if((ev.code==='ArrowLeft'||ev.code==='ArrowRight')&&i>=0&&items[i].dataset.cyc){ev.preventDefault();cycle(items[i],ev.code==='ArrowLeft'?-1:1);return;}
    if((ev.code==='Enter'||ev.code==='Space')&&i>=0){const el=items[i];if(el.dataset.cyc){ev.preventDefault();if(el.dataset.cyc!=='pace'&&el.dataset.cyc!=='trz')cycle(el,1);}}
    if(cur==='training'&&(ev.code==='Delete'||ev.code==='Backspace')){ev.preventDefault();trRemove(trSel);}
  },true);

  /* ---------- API ---------- */
  function show(name,reset){if(reset)stack=[];else if(cur&&cur!==name)stack.push(cur);cur=name;render();}
  function back(){const was=cur;if(was==='training')trainApply();   // training.js: rebuild the dummies from the map
    cur=stack.length?stack.pop():null;if(!cur&&running&&!ended){paused=false;host.focus();}render();}
  function close(){cur=null;stack=[];render();}
  return {show,back,close,isOpen:()=>cur!=null,results:(win,rows)=>{result={win,rows};show('results',true);},current:()=>cur};
})();
