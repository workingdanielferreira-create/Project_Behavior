// node gen_run.js <creature> [clips] [sheet|json|both]  (a web server on the repo root, port PORT or 8123)
const {chromium}=require('playwright');const fs=require('fs');
const path=require('path');const W=path.join(__dirname,'work');const URL='http://localhost:'+(process.env.PORT||8123)+'/v3/tools/creature_moves/';
(async()=>{const [id,clips,mode]=[process.argv[2],(process.argv[3]||'hit,die,dead,attack').split(','),process.argv[4]||'sheet'];
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const p=await b.newPage();p.on('console',m=>{if(m.type()!=='log'||/ERR|^CUT/.test(m.text()))console.log('LOG',m.text())});p.on('pageerror',e=>console.log('PERR',e.message));
await p.goto(URL+'gen.html?'+Date.now());
const r=await p.evaluate(([i,c,m,cl,sd])=>run(i,c,{json:m!=='sheet',sheet:m!=='json',from:false,srcDie:sd,cell:cl}),[id,clips,mode,+process.env.CELL||undefined,!!process.env.SRC_DIE]);
fs.mkdirSync(W+'/out',{recursive:true});
for(const n in r.sheets){fs.writeFileSync(`${W}/out/${id}_${n}.jpg`,Buffer.from(r.sheets[n].split(',')[1],'base64'));}
if(mode!=='sheet'){fs.writeFileSync(`${W}/out/${id}.clips.json`,JSON.stringify(r));}
for(const n in r.clips){const l=r.clips[n].lows;console.log(id,n,'dur',r.clips[n].dur,'low min',Math.min(...l).toFixed(3),'max',Math.max(...l).toFixed(3),'last',l[l.length-1]);}
await b.close();})();
