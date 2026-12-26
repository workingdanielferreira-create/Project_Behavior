'use strict';
/* Creature cast (Wild world, 2026-12-26): every creature model of the game, how big it is and how it moves, and which ones
   live on which planet. Files = assets/creatures/<file>.glb, baked by tools/creatures_bake.mjs from the original downloads
   (credits: assets/creatures/CREDITS.md). creatures3d.js reads this, nothing else does.

   KINDS  file, name (HUD); size = height in m; base / y0 / cx / cz = the model's own height, lowest point and middle in its
          units (measured); yaw = turn (deg) that makes it face forward; walk / run = ground speed of the clip, in body
          heights per second (so the feet never slide: the clip plays faster or slower with the real speed); pace = how fast
          it likes to go (x walk); hover = m over the ground (0 = walks); r = body radius in heights (spacing);
          shy = runs from you, bold = turns and watches you; lift = 0..1 brightens dark skins; turn = deg/s.
          lead = its herd leader's own model (else the same model, bigger). */
const CREATURES={
  elk:{name:'Elk',size:2.3,base:2.413,y0:-0.004826813,cx:0,cz:0.2147932,walk:.7,run:3.25,pace:.95,r:.45,shy:14,turn:110,lift:.3},
  slime:{name:'Slime',size:1.05,base:1.444,y0:-0.580652,cx:0.4564329,cz:0,walk:.75,pace:1,r:.8,bold:9,turn:140,lift:.35},
  goblin:{name:'Goblin shaman',size:1.45,base:1.749,y0:-0.00524669,cx:-0.0524669,cz:.2,walk:.4,pace:1.7,r:.45,bold:13,turn:170,lift:.25},
  wasp:{name:'Wasp',size:1.05,base:1.748,y0:0.3042099,cx:0,cz:0.2272832,walk:0,pace:2.6,hover:1.7,r:.8,bold:11,turn:220,lift:.2},
  rabbit:{name:'Rabbit',size:.62,base:0.002617,y0:0.1966212,cx:-5.20975,cz:2.207445,walk:1.23,run:3.6,pace:1,r:.7,shy:10,turn:260,lift:.15},
  elephant:{name:'Elephant',size:3.4,base:1.356,y0:-0.02441254,cx:0,cz:0.1017189,walk:.47,run:1.86,pace:1,r:.7,bold:16,turn:55,lift:.25},
  spider:{name:'Hybrid spider',size:.95,base:0.771,y0:0.1858114,cx:-0.09560418,cz:-0.8457886,yaw:-90,walk:2.12,pace:.9,r:1.6,bold:13,turn:160,lift:.3},
  smallfry:{name:'Small fry',size:1.6,base:2.682,y0:.85,cx:0.02145695,cz:-0.270894,walk:.8,pace:1.1,hover:.15,r:.45,bold:12,turn:190,lift:.1},
  demon:{name:'Demon',size:2.2,base:3.503,y0:0,cx:-0.1891544,cz:-0.1821487,walk:1.97,pace:.62,r:.5,bold:14,turn:170,lift:.15},
  skeleton:{name:'Skeleton',size:1.5,base:2.108,y0:0,cx:-0.006325115,cz:0.006325115,walk:.6,run:2.48,pace:1.25,r:.5,bold:14,turn:190,lift:.1,lead:'skeleton_boss'},
  skeleton_boss:{name:'Skeleton',size:1.7,base:2.398,y0:0,cx:0.01438684,cz:-0.01198903,walk:.6,run:2.31,pace:1.1,r:.5,bold:14,turn:160,lift:.15},
  zombie:{attack:'special',name:'Zombie',size:1.65,base:1.628,y0:-4.216181,cx:0.2848771,cz:-0.6478918,walk:.42,pace:1.3,r:.45,bold:16,turn:120,lift:.2,still:'walk'},
  // one per planet: the semi-bosses
  troll:{name:'Mountain troll',size:6.6,base:174,y0:-0.8702389,cx:-5.047385,cz:10,walk:.33,run:1.36,pace:1.05,r:.5,bold:26,turn:50,lift:.55,boss:1},
  treemonster:{name:'Rootwalker',size:8.2,base:286.3,y0:1.431511,cx:0.2863022,cz:6.584951,walk:.24,pace:1.1,r:.6,bold:28,turn:40,lift:.35,boss:1},
  helldrake:{name:'Hell drake',size:4.8,base:2.304,y0:-0.0184328,cx:-0.009216402,cz:-.5,walk:1.3,pace:.62,r:1.1,bold:30,turn:60,lift:.5,boss:1},
  // hidden in the caves
  mushroom:{attack:'special',name:'Mushroom king',size:4.3,base:3.227,y0:0,cx:0,cz:-0.09358012,walk:.25,pace:1.1,r:.45,bold:18,turn:70,lift:.2,boss:1},
  titanoboa:{name:'Titanoboa',size:1.35,base:0.5129,y0:-0.009232153,cx:-0.3503089,cz:-0.9370635,walk:1.1,pace:.8,r:3,bold:18,turn:45,lift:.35,boss:1},
  blightqueen:{name:'Blight queen',size:3,base:1.623,y0:0.06165573,cx:0.03082787,cz:-0.4689081,walk:1.5,pace:.45,r:1.1,bold:20,turn:60,lift:.5,boss:1},
};
/* The three planets of the Wild world. preset = the planet preset (planetpresets.js) it grows from, cfg = what this mode
   changes on top; r = radius in m at planet size 100 %; herds = [kind, how many herds] at herds 100 %; semi / cave = the
   planet's semi-boss and the hidden one in its cave. */
const WILD_PLANETS=[
  {name:'Heartland',preset:'heartland',r:120,accent:0xffc857,herds:[['elk',3],['goblin',2],['slime',2],['wasp',2],['rabbit',2]],semi:'troll',cave:'mushroom',walker:true,
    cfg:{planet:{start_clear_m:16},kits:{planet1:'nature',buildings:2,props:2},
      terrain:{mountains:5,mountain_height_m:22,mountain_size_m:24,valleys:5,hills:16,hill_groups:4,flat_start_m:22},
      regions:{urban:1,urban_style:'village',urban_size_m:30,rural:1,swamp:0,desert:0,caves:1,cave_depth_m:8,start_in:'none'},
      scenery:{trees:1.6,groves:12,grove_density:6},cover:{grass:28,stones:3},water:{lake_chance:60}}},
  {name:'Overgrowth',preset:'sakura_shrine',r:96,accent:0x7dffb0,herds:[['elephant',2],['spider',2],['smallfry',2],['wasp',1]],semi:'treemonster',cave:'titanoboa',
    cfg:{planet:{start_clear_m:12,looks:['meadow']},kits:{planet1:'jungle',buildings:3,props:3,tint_pct:15},
      terrain:{mountains:4,mountain_height_m:20,mountain_size_m:22,mountain_form:'massif',valleys:4,hills:14,layer_m:2},
      regions:{urban:0,rural:0,swamp:1,swamp_size_m:26,caves:1,cave_depth_m:8,start_in:'none'},
      scenery:{trees:2.4,groves:10,grove_density:7},cover:{grass:30,stones:3}}},
  {name:'Cinder',preset:'lava_forge',r:86,accent:0xff7a4a,herds:[['skeleton',2],['demon',2],['zombie',2]],semi:'helldrake',cave:'blightqueen',
    cfg:{planet:{start_clear_m:12},kits:{planet1:'dunes'},
      terrain:{mountain_form:'massif',mountain_place:'scatter',mountain_near_m:0,mountains:4,mountain_height_m:20,mountain_size_m:20,valley_form:'hollows',valleys:3,valley_size_m:14,hills:14},
      regions:{enabled:true,urban:0,rural:0,swamp:0,desert:0,caves:1,cave_depth_m:8,start_in:'none'}}},
];
