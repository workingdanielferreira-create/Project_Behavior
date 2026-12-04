'use strict';
/* Move icons for the character select (Daniel 2026-12-04): flat ink-outlined SVG glyphs in the fighter's FX colour,
   white-hot core, the 2.5D cel look. viewBox 0 0 48 48. In a glyph: C = the fighter's colour, W = white core,
   K = ink. Ids are what action_settings[a].icon stores (FX Studio 3D icon picker). */
const MoveIcons=(function(){
  const G={
    slash:'<path d="M9 40 L34 9 L40 7 L38 13 L13 43 Z" fill="C"/><path d="M14 39 L36 12" stroke="W" stroke-width="2" fill="none"/><path d="M6 33 L15 42" stroke="K" stroke-width="4"/>',
    blades:'<path d="M6 38 L26 6 L30 6 L28 10 L10 40 Z" fill="C"/><path d="M18 42 L38 10 L42 10 L40 14 L22 44 Z" fill="C"/><path d="M12 36 L27 10 M24 40 L39 14" stroke="W" stroke-width="1.6"/>',
    crescent:'<path d="M12 38 A18 18 0 1 0 38 10 A13 13 0 0 1 12 38 Z" fill="C"/><path d="M17 36 A15 15 0 0 0 38 14" stroke="W" stroke-width="2" fill="none"/>',
    thrust:'<path d="M4 21 H30 L30 15 L45 24 L30 33 L30 27 H4 Z" fill="C"/><path d="M8 24 H38" stroke="W" stroke-width="2"/>',
    beam:'<circle cx="11" cy="24" r="8" fill="C"/><path d="M14 17 H44 V31 H14 Z" fill="C"/><path d="M12 24 H44" stroke="W" stroke-width="4"/>',
    orb:'<circle cx="24" cy="24" r="14" fill="C"/><circle cx="24" cy="24" r="7" fill="W" stroke="none"/><circle cx="24" cy="24" r="19" fill="none" stroke="C" stroke-width="2" stroke-dasharray="4 5"/>',
    burst:'<path d="M24 4 L27 18 L40 10 L31 22 L45 26 L30 29 L37 42 L25 32 L18 45 L18 30 L4 32 L15 23 L6 11 L20 17 Z" fill="C"/><circle cx="24" cy="24" r="5" fill="W" stroke="none"/>',
    barrage:'<circle cx="12" cy="30" r="7" fill="C"/><circle cx="26" cy="16" r="7" fill="C"/><circle cx="36" cy="34" r="7" fill="C"/><circle cx="12" cy="30" r="2.5" fill="W" stroke="none"/><circle cx="26" cy="16" r="2.5" fill="W" stroke="none"/><circle cx="36" cy="34" r="2.5" fill="W" stroke="none"/>',
    gun:'<path d="M5 14 H40 V23 H25 L21 38 H12 L15 23 H5 Z" fill="C"/><path d="M40 18 H46" stroke="C" stroke-width="3"/><path d="M8 18 H36" stroke="W" stroke-width="1.6"/>',
    rail:'<path d="M3 24 H45" stroke="C" stroke-width="5"/><path d="M3 24 H45" stroke="W" stroke-width="1.6"/><ellipse cx="14" cy="24" rx="3" ry="10" fill="none" stroke="C" stroke-width="2.5"/><ellipse cx="28" cy="24" rx="3" ry="8" fill="none" stroke="C" stroke-width="2.5"/>',
    fist:'<path d="M11 15 H31 A7 7 0 0 1 38 22 V31 A7 7 0 0 1 31 38 H17 A6 6 0 0 1 11 32 Z" fill="C"/><path d="M18 15 V24 M25 15 V24 M31 16 V24 M11 26 H22" stroke="K" stroke-width="2"/><path d="M4 20 H8 M2 27 H8 M4 34 H8" stroke="C" stroke-width="2.5"/>',
    kick:'<path d="M12 4 H22 V24 L39 30 A5 5 0 0 1 42 35 V40 H12 Z" fill="C"/><path d="M15 8 V36" stroke="W" stroke-width="1.6"/><path d="M30 14 L40 8 M33 20 L45 18" stroke="C" stroke-width="2.5"/>',
    cleave:'<path d="M22 6 L26 6 L26 44 L22 44 Z" fill="K"/><path d="M26 8 C40 8 44 18 42 30 C36 26 30 24 26 24 Z" fill="C"/><path d="M29 12 C37 13 40 18 40 25" stroke="W" stroke-width="1.6" fill="none"/>',
    slam:'<path d="M17 4 H31 V20 H39 L24 34 L9 20 H17 Z" fill="C"/><path d="M4 42 H44 M12 42 L8 36 M24 42 V36 M36 42 L40 36" stroke="C" stroke-width="2.5"/>',
    nova:'<circle cx="24" cy="24" r="9" fill="C"/><circle cx="24" cy="24" r="16" fill="none" stroke="C" stroke-width="3"/><circle cx="24" cy="24" r="21" fill="none" stroke="C" stroke-width="1.6" stroke-dasharray="3 4"/><circle cx="24" cy="24" r="4" fill="W" stroke="none"/>',
    meteor:'<path d="M44 4 L20 22 L26 28 Z" fill="C" opacity=".7"/><path d="M38 4 L16 20 L20 24 Z" fill="C" opacity=".5"/><circle cx="17" cy="31" r="12" fill="C"/><circle cx="14" cy="34" r="4" fill="W" stroke="none"/>',
    shield:'<path d="M24 5 L40 11 V23 C40 33 33 40 24 44 C15 40 8 33 8 23 V11 Z" fill="C"/><path d="M24 11 V38 M14 21 H34" stroke="W" stroke-width="1.8"/>',
    reflect:'<path d="M28 5 L42 10 V21 C42 30 36 36 28 40 Z" fill="C"/><path d="M4 12 L22 22 L6 34" stroke="C" stroke-width="3.5" fill="none"/><path d="M2 34 L6 34 L5 30" stroke="C" stroke-width="2.5" fill="none"/>',
    chain:'<rect x="5" y="17" width="20" height="13" rx="6.5" fill="none" stroke="C" stroke-width="4"/><rect x="23" y="17" width="20" height="13" rx="6.5" fill="none" stroke="C" stroke-width="4"/>',
    heal:'<path d="M19 6 H29 V19 H42 V29 H29 V42 H19 V29 H6 V19 H19 Z" fill="C"/><path d="M24 11 V37 M11 24 H37" stroke="W" stroke-width="2"/>',
    aura:'<path d="M24 3 C30 13 39 18 37 31 C36 39 30 45 24 45 C18 45 12 39 11 31 C9 21 18 17 24 3 Z" fill="C"/><path d="M24 20 C27 26 31 29 30 35 C29 39 27 41 24 41 C21 41 18 39 18 35 C18 30 22 27 24 20 Z" fill="W" stroke="none"/>',
    star:'<path d="M24 3 L28.5 19.5 L45 24 L28.5 28.5 L24 45 L19.5 28.5 L3 24 L19.5 19.5 Z" fill="C"/><circle cx="24" cy="24" r="4" fill="W" stroke="none"/>',
    blink:'<path d="M29 3 L11 27 H22 L17 45 L37 19 H26 Z" fill="C"/><path d="M27 9 L16 25" stroke="W" stroke-width="1.6"/>',
    leap:'<path d="M6 40 C10 16 30 8 38 12" stroke="C" stroke-width="4" fill="none"/><path d="M32 4 L44 13 L31 19 Z" fill="C"/><path d="M4 44 H18" stroke="C" stroke-width="2.5"/>',
    dash:'<path d="M5 10 L19 24 L5 38 L11 38 L25 24 L11 10 Z" fill="C"/><path d="M21 10 L35 24 L21 38 L27 38 L41 24 L27 10 Z" fill="C"/>',
    swap:'<path d="M6 16 H34 V10 L44 19 L34 28 V22 H6 Z" fill="C"/><path d="M42 32 H14 V26 L4 35 L14 44 V38 H42 Z" fill="C"/>',
    hold:'<circle cx="24" cy="24" r="17" fill="none" stroke="C" stroke-width="5" stroke-dasharray="80 30" transform="rotate(-90 24 24)"/><circle cx="24" cy="24" r="8" fill="C"/><circle cx="24" cy="24" r="3" fill="W" stroke="none"/>',
    air:'<path d="M8 30 L24 14 L40 30 L34 30 L24 20 L14 30 Z" fill="C"/><path d="M8 42 L24 26 L40 42 L34 42 L24 32 L14 42 Z" fill="C"/><path d="M14 8 H34" stroke="C" stroke-width="2.5"/>'};
  const NAMES={slash:'Slash',blades:'Twin blades',crescent:'Crescent',thrust:'Thrust',beam:'Beam',orb:'Orb',burst:'Burst',barrage:'Barrage',gun:'Gun',rail:'Rail',
    fist:'Fist',kick:'Kick',cleave:'Cleave',slam:'Slam',nova:'Nova',meteor:'Meteor',shield:'Shield',reflect:'Reflect',chain:'Chain',heal:'Heal',aura:'Aura',
    star:'Star',blink:'Blink',leap:'Leap',dash:'Dash',swap:'Tag swap',hold:'Hold',air:'Air'};
  const hex=c=>'#'+(c>>>0&0xffffff).toString(16).padStart(6,'0');
  function svg(id,col,o){o=o||{};const g=G[id]||G.star;const c=typeof col==='number'?hex(col):col||'#8fd3ff';
    const body=g.replace(/"C"/g,'"'+c+'"').replace(/"W"/g,'"#ffffff"').replace(/"K"/g,'"#05070d"');
    return '<svg class="mi'+(o.ult?' ult':'')+'" viewBox="0 0 48 48" aria-hidden="true"><g stroke="#05070d" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">'+body+'</g>'+
      (o.badge?'<g><circle cx="40" cy="40" r="7.5" fill="#05070d"/><text x="40" y="43.5" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">'+o.badge+'</text></g>':'')+'</svg>';}
  return {GLYPHS:G,NAMES,ids:Object.keys(G),svg,has:id=>!!G[id]};
})();
if(typeof module!=='undefined')module.exports=MoveIcons;
