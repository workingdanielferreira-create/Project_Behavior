// node shoot.js <version> <step_s>  -> out/<version>_f/<i>_<view>.png + meta.json (camera follows fighter + target)
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const [ver,step]=process.argv.slice(2);const out=`${__dirname}/out/${ver}_f`;fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--allow-file-access-from-files']});
const p=await b.newPage({viewport:{width:640,height:420}});p.on('console',m=>console.log('pg:',m.text()));p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+__dirname+'/view.html#'+ver);await p.waitForFunction('window.READY',null,{timeout:120000});
const M=await p.evaluate('META'),meta=[];let c=null,dd=null;
for(let i=0,t=0;t<=M.len+1e-6;i++,t=i*(+step)){const h=await p.evaluate(t=>hipsAt(t),t),e=await p.evaluate(t=>enemyPos(t),t);
  const sep=Math.hypot(h[0]-e[0],h[2]-e[2]),mid=[(h[0]+e[0])/2,Math.max(1.0,(Math.max(h[1],e[1]+1.0)+Math.min(h[1],e[1]+1.0))/2+.1),(h[2]+e[2])/2];
  const want=Math.max(6.5,sep*1.25+4+Math.max(h[1],e[1]+1.0)*1.1);
  if(!c){c=mid;dd=want;}else{c=c.map((v,k)=>v+(mid[k]-v)*0.25);dd+=(want-dd)*0.15;}
  const row={t,files:[]};for(const v of ['q34','side']){const d=await p.evaluate(([t,v,c,dd])=>shot(t,v,c[0],c[1],c[2],v==='side'?dd*1.05:dd),[t,v,c,dd]);
    const f=`${out}/${i}_${v}.png`;fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));row.files.push(f);}
  row.lab=await p.evaluate(t=>label(t),t);meta.push(row);}
fs.writeFileSync(out+'/meta.json',JSON.stringify({M:{title:M.title,ending:M.ending,stops:M.stops,hits:M.hits},rows:meta}));await b.close();})();
