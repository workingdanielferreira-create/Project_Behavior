// node verify_run.js <creature ...>: contact sheets + metrics of the baked work/glb files into work/review<ROUND>
const {chromium}=require('playwright');const fs=require('fs');
const path=require('path');const W=path.join(__dirname,'work');const URL='http://localhost:'+(process.env.PORT||8123)+'/v3/tools/creature_moves/';
(async()=>{const ids=process.argv.slice(2);const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});const p=await b.newPage();p.on('pageerror',e=>console.log('PERR',e.message));
await p.goto(URL+'verify.html?'+Date.now());const dir=W+'/review'+(process.env.ROUND||1);fs.mkdirSync(dir,{recursive:true});const M={};
for(const id of ids){const r=await p.evaluate(([i,c])=>{if(c)window.VERIFY_CLIPS=c.split(',');return verify(i);},[id,process.env.CLIPS]);for(const n in r.sheets)fs.writeFileSync(`${dir}/${id}_${n}.jpg`,Buffer.from(r.sheets[n].split(',')[1],'base64'));
  for(const n in r.clips)for(const n in r.clips)if(r.clips[n].lows)delete r.clips[n].lows;M[id]={H:r.H,clips:r.clips,loopSeamDeg:r.loopSeamDeg};const c=r.clips;console.log(id,JSON.stringify(Object.fromEntries(Object.entries(c).map(([k,v])=>[k,v==='MISSING'?v:[v.dur,v.lowMin.toFixed(3),v.lowMax.toFixed(3),v.lowEnd.toFixed(3),v.seamStartDeg,v.seamEndDeg,v.vsDieEndDeg]]))));}
fs.writeFileSync(dir+'/metrics'+(process.env.TAG||'')+'.json',JSON.stringify(M,null,1));await b.close();})();
