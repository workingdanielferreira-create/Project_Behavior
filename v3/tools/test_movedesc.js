// node v3/tools/test_movedesc.js : checks movedesc.js + moveicons.js against the built kits (v3/data/kits.gen.js)
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const R=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const ctx={window:{},console};ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(R('js/conds3d.js'),ctx);vm.runInContext(R('data/kits.gen.js'),ctx);
const rk=R('js/realkits.js');vm.runInContext(rk.slice(rk.indexOf('function prettyName'),rk.indexOf('\n',rk.indexOf('return t(n&&n.length'))+1),ctx);
vm.runInContext('var KITS={};for(const k in PB3_KITS)KITS[k]={src:PB3_KITS[k],hp:1,melee:true};',ctx);
vm.runInContext(R('js/movedesc.js')+';this.MoveDesc=MoveDesc;',ctx);vm.runInContext(R('js/moveicons.js')+';this.MoveIcons=MoveIcons;',ctx);
const {MoveDesc,MoveIcons,PB3_KITS}=ctx;
for(const key in PB3_KITS){const L=MoveDesc.list(key);assert(L.length>0,key+' has moves');
  assert.strictEqual(new Set(L.map(m=>m.id)).size,L.length,key+' ids unique');
  for(const m of L){assert(MoveIcons.has(m.icon),key+'/'+m.id+' glyph '+m.icon);assert(MoveIcons.svg(m.icon,0xff0000,m).includes('<svg'));
    const cd=MoveDesc.cdText(m);if(!m.cdMs&&m.trig)assert(cd.startsWith('Triggers:'),cd);assert(!/^0 s/.test(cd));assert(m.desc.length>3);}}
const F=PB3_KITS.tough.fxkit,ult=MoveDesc.list('tough').find(m=>m.id==='ultimate');
const want=F.effects.filter(e=>e.enabled!==false&&e.action==='ultimate'&&e.battle&&e.battle.deals_damage).reduce((s,e)=>s+(+e.battle.damage||0),0);
assert.strictEqual(ult.dmg,Math.round(want));assert.strictEqual(ult.group,'Ultimate');
F.action_settings.defend.description='Custom words';MoveDesc.clear();assert.strictEqual(MoveDesc.list('tough').find(m=>m.id==='defend').desc,'Custom words');
if(process.argv[2]==='-v')for(const key of ['tough','hooded_blades','sueko'])for(const m of MoveDesc.list(key))console.log(key,'|',m.group,'|',m.name,'|',m.icon,m.badge||'','|',m.dmg,'|',MoveDesc.cdText(m),'|',m.desc);
console.log('ok');
