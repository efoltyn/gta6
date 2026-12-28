// node tools/action-art/shoot.mjs <built portal> <out> [--city] [--phone]
// One real game and one GPU at a time. Interactive camera scene names and takes
// are read from stdin. No tools or alternate scene scripts ship to players.
import { launch } from '../lib/cdp.mjs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
const scripts = fileURLToPath(new URL('.', import.meta.url));
const dir = resolve(process.argv[2]), out = resolve(process.argv[3]);
const phone = process.argv.includes('--phone'), city = process.argv.includes('--city');
const page = city ? 'gang-city' : 'frontier';
mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const srv = createServer((req,res)=>{
 const file = resolve(dir, '.' + new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(dir+sep)||!statSync(file,{throwIfNoEntry:false})?.isFile()) return res.writeHead(404).end();
 const mime=types[extname(file)]||'application/octet-stream', headers={'Content-Type':mime};
 let bytes=readFileSync(file);
 if(mime.startsWith('text/')||mime.includes('json')){bytes=gzipSync(bytes,{level:1});headers['Content-Encoding']='gzip';}
 res.writeHead(200,headers);res.end(bytes);
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const rig=await launch({gpu:'real',window:'1480,960',rafBudget:0,
 preload:`(() => { const real=requestAnimationFrame.bind(window);let list=[];window.requestAnimationFrame=fn=>real(t=>window.freezeShots?list.push(fn):fn(t));window.resumeShots=()=>{window.freezeShots=false;for(let fn of list)real(fn);list=[];};})();`});
const run=(js)=>rig.evl('(async()=>{'+js+'})()',true);
const save=(n,img)=>writeFileSync(resolve(out,n),Buffer.from(img.split(',').pop(),'base64'));
const snap=async n=>save(n+'.jpg',(await rig.send('Page.captureScreenshot',{format:'jpeg',quality:91})).result.data);
const viewport=async(w,h,d=1)=>rig.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:d,mobile:phone});
const load=async()=>{
 const files=['studio','cast','air','sea','street'];
 const code=files.map(f=>resolve(scripts,f+'.js')).filter(existsSync).map(f=>readFileSync(f,'utf8')).join('\n;\n');
 return run(code+';return ActionArt.list()');
};
const take=async (name,w,h,format,over,filename)=>{
 const d=await run('return await ActionArt.take(...'+JSON.stringify([name,w,h,format,over])+')');
 save((filename||name)+'.'+format,d.image);delete d.image;console.log(name,d);
};
try {
 await viewport(phone?390:1440,phone?844:900,phone?2:1);
 if(phone)await rig.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 await rig.open('http://127.0.0.1:'+srv.address().port+'/'+page+'.html?seed=42817'+(phone?'&device=phone':''));
 if(!await rig.wait('window.CBZ && CBZ.bootComplete && CBZ.setCityOrigin',120000,150))throw Error('No menu');
 console.log('Menu',page,rig.dbg);
 await snap('menu-'+page);
 if(!process.argv.includes('--menu')){
 await run("document.querySelector('.origin-btn[data-origin=president]')?.click();CBZ.setCityOrigin('president',true);document.getElementById('playBtn').click()");
 await new Promise(r=>setTimeout(r,950));await snap('load-'+page);
 if(!await rig.wait('CBZ.game.state==="playing"&&CBZ.city?.arena&&!CBZ.loadScreen.up()',160000,180))throw Error('No city');
 await snap('playing-'+page);
 console.log('Playing',await run('return [CBZ.game.cityOrigin,CBZ.deviceClass,CBZ.cityPeds.length,!!CBZ.milModels]'));
 if(!process.argv.includes('--bare'))await run("await CBZ.milModels?.load(['f15','f16','f35','b2_spirit','ah64_apache','technical','harrier','m1_abrams'])");
 await run('window.freezeShots=true;');
 }
 console.log('Ready',rig.errors.slice(-2));
 for await(const line of createInterface({input:process.stdin,terminal:false})){
   const [cmd,...args]=line.trim().split(/\s+/);if(cmd==='exit')break;
   try{
     if(cmd==='snap')await snap(args[0]);
     else if(cmd==='size') await viewport(...args.map(Number));
     else if(cmd==='eval')console.log(await run(line.slice(5)));
     else if(cmd==='errors')console.log(rig.errors.slice(-4),rig.netErrors.slice(-3));
     else if(cmd==='run')console.log(await run(readFileSync(args[0],'utf8')));
     else if(cmd==='list')console.log(await load());
     else {
       let all=await load();
       if(cmd==='plan'){
         const jobs=JSON.parse(readFileSync(args[0]));
         for(const job of jobs)await take(...job);
       }else{
         const [w,h]=cmd==='portrait'?[900,1600]:cmd==='icon'?[768,768]:cmd==='wide'?[1920,1080]:[960,540];
         for(let name of args[0]==='all'?all:args)try{await take(name,w,h,cmd==='icon'?'png':'webp',{},name+'-'+cmd)}catch(e){console.log(name,e.message?.slice(0,640));}
       }
     }
   }catch(e){console.log(e.stack?.slice(0,750))}
   console.log('Ready');
 }
}finally{process.stdin.pause();await rig.close();srv.close();}
