// node dump_run.js <creature ...>: skeleton tree + a still picture of each into work/dump
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');const W=path.join(__dirname,'work/dump');const URL='http://localhost:'+(process.env.PORT||8123)+'/v3/tools/creature_moves/';
(async()=>{const ids=process.argv.slice(2);fs.mkdirSync(W,{recursive:true});const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
await Promise.all([0,1,2,3].map(async w=>{const p=await b.newPage();p.on('pageerror',e=>console.log('PERR',e.message));await p.goto(URL+'dump.html?'+Date.now());
 for(let i=w;i<ids.length;i+=4){const id=ids[i];try{const r=await p.evaluate(i=>dump(i),id);fs.writeFileSync(`${W}/${id}.jpg`,Buffer.from(r.sheet.split(',')[1],'base64'));
  fs.writeFileSync(`${W}/${id}.txt`,`${id} H=${r.H.toPrecision(4)} root=${r.root} ext(lr,ud,fb)=${r.ext} clips=${r.clips.join(' ')}\n${r.tree}\n`);console.log('ok',id);}catch(e){console.log('FAIL',id,e.message.slice(0,200));}}}));
await b.close();})();
