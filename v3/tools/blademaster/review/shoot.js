// node shoot.js step_s out_dir views  -> out_dir/<i>_<view>.png + out_dir/meta.json
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const [step,out,views]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist','--allow-file-access-from-files']});
const p=await b.newPage({viewport:{width:560,height:520}});p.on('console',m=>console.log('pg:',m.text()));
await p.goto('file://'+__dirname+'/view.html');await p.waitForFunction('window.READY',null,{timeout:60000});
const L=await p.evaluate('LEN'),meta=[];let cx=null,cz=null;
for(let i=0,t=0;t<=L+1e-6;i++,t=i*(+step)){const h=await p.evaluate(t=>hipsAt(t),t);
  cx=cx==null?h[0]:cx+(h[0]-cx)*0.35;cz=cz==null?h[2]:cz+(h[2]-cz)*0.35;   // eased follow camera
  const row={t,files:[]};for(const v of views.split(',')){const [d,id]=await p.evaluate(([t,v,cx,cz])=>shot(t,v,cx,cz),[t,v,cx,cz]);
    const f=`${out}/${i}_${v}.png`;fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));row.files.push(f);row.w=id;}
  meta.push(row);}
fs.writeFileSync(out+'/meta.json',JSON.stringify(meta));await b.close();})();
