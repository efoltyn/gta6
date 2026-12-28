// Time a real Play and a subsequent Continue in one fresh Chrome profile.
// node tools/test-city-startup.mjs <portal build dir> [--frontier] [--phone] [--wifi] [--check]
import {launch} from './lib/cdp.mjs';
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {resolve, extname, sep} from 'node:path';
import {createServer} from 'node:http';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';

const has = flag => process.argv.includes('--' + flag);
const dir = resolve(process.argv[2]), game = has('frontier') ? 'frontier' : 'gang-city';
const phone = has('phone'), wifi = has('wifi');
const page = game + '.html';
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.wasm':'application/wasm', '.jpg':'image/jpeg', '.png':'image/png', '.woff2':'font/woff2', '.svg':'image/svg+xml', '.webp':'image/webp'};
const cache = new Map();
function asset(path) {
  if (!path.startsWith(dir + sep) || !statSync(path, {throwIfNoEntry:false})?.isFile()) return;
  if (!cache.has(path)) {
    const ext = extname(path);
    const headers = {'Content-Type':types[ext] || 'application/octet-stream', 'Cache-Control':'public, max-age=600'};
    let data = readFileSync(path);
    if (['.html','.js','.css','.json','.wasm'].includes(ext)) {
      data = gzipSync(data); headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = data.length;
    cache.set(path, {headers,data});
  }
  return cache.get(path);
}
const html = readFileSync(resolve(dir,page),'utf8');
for (const m of html.matchAll(/(?:src|href)="([^"?#]+)/g)) asset(resolve(dir,m[1]));
asset(resolve(dir,page));
const srv = createServer((req,res)=>{
  if (has('train') && req.url.startsWith('/assets/programs/')) {
    return res.writeHead(200,{'Content-Type':'application/json'}).end('{"rows":[],"lines":[]}');
  }
  const file = asset(resolve(dir, '.' + new URL(req.url, 'http://localhost').pathname));
  if (!file) return res.writeHead(404).end();
  res.writeHead(200,file.headers); res.end(file.data);
});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const url = 'http://127.0.0.1:' + srv.address().port + '/' + page;
function track(){
  if (window !== top) return;
  const s = window.startSample = {};
  const now = ()=>Math.round(performance.now());
  const ev = document.addEventListener.bind(document);
  ev('DOMContentLoaded',()=>{
    const C=window.CBZ, b=document.getElementById('playBtn');
    s.dom=now(); s.label=b.textContent; s.selected=C.game.cityOrigin;
    const take = () => {
      s.pressed=now(); s.action=b.textContent; s.menu=C.menuBuild();
      b.click();
      let built;
      function frame(){
        if (!built && C.game.state==='playing') { s.playing=now(); built=true; }
        if (built && !C.loadScreen.up()) { s.visible=now(); return; }
        requestAnimationFrame(frame);
      }
      frame();
    };
    setTimeout(take,window.launchDelay);
  });
}
let rig;
const delay = +(process.env.CITY_WAIT_MS||0);
try {
  rig = await launch({gpu:'real',window:'1280,800',rafBudget:0,preload:'window.launchDelay='+delay+';('+track+')()'});
  if(phone) {
    await rig.send('Emulation.setDeviceMetricsOverride',{mobile:true,width:390,height:844,deviceScaleFactor:2});
    await rig.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    await rig.send('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
  }
  if (wifi) {
    await rig.send('Network.enable');
    await rig.send('Network.emulateNetworkConditions',{offline:false,latency:55,downloadThroughput:25e6/8,uploadThroughput:5e6/8});
  }
  let saved;
  for (const run of has('train') ? ['fresh'] : ['fresh','continue']) {
    rig.clearErrors();
    await rig.open(url);
    if (!await rig.wait('startSample.visible',155000,100)) {
      console.error(await rig.evl('({s:window.startSample, state:window.CBZ?.game?.state,step:window.CBZ?.bootMeter?.log().slice(-3),half:!!document.getElementById("cbzHalf")})'),rig.errors.slice(0,5));
      throw new Error('Did not clear loading screen');
    }
    const result = await rig.evl(`(()=>{
      const C=CBZ, w=C.game.cityWorld, B=C.bakeStats, s=startSample, steps=C.bootMeter.measured(), r=performance.getEntriesByType("resource");
      const js=r.filter(x=>x.name.includes('.js?')||x.name.endsWith('.js'));
      return {...s,device:C.deviceClass,book:C.programBook?.stats(),bakeLog:B?.log,afterClick:s.visible-s.pressed,steps,origin:w?.origin,
        pos:C.player.pos.toArray(),cash:C.game.cash,life:w?.originPlayed,
        bakes:B&&{hits:B.hits,misses:B.misses,ship:B.ship},transfer:js.reduce((n,x)=>n+x.transferSize,0),jsEnd:Math.round(Math.max(...js.map(x=>x.responseEnd))),
        js:js.map(x=>[x.name.split('/').pop().split('?')[0],Math.round(x.startTime),Math.round(x.responseEnd),x.transferSize])};
    })()`);
    if (has('train')) {
      const dump=await rig.evl("CBZ.loopHold=true; CBZ.programBook.dump()",true);
      assert.ok(JSON.parse(dump).rows.length>40,'No usable program book');
      writeFileSync(resolve(process.env.CITY_BOOKS || '.',result.book.world+'.json'),dump);
    }
    if(run==='fresh') {
      saved=await rig.evl(`(()=>{const C=CBZ;C.setState('paused');C.player.pos.x+=0.7; C.setState('title');return {pos:C.player.pos.toArray(),origin:C.game.cityWorld?.origin}})()`);
    } else {
      result.delta = Math.hypot(...result.pos.map((x,i)=>x-saved.pos[i]));
    }
    console.log(JSON.stringify({game,run,phone,wifi,...result,saved,errors:rig.errors.slice(0,4)}));
    assert.equal(result.device,phone?'phone':'desktop');
    if(has('check')) {
      assert.equal(rig.errors.length,0);
      assert.equal(result.action,run==='fresh'?'Play':'Continue');
      assert.equal(result.origin,saved.origin);
      if (run==='continue') assert.ok(result.delta<0.15,'restored position error in metres '+result.delta);
    }
    await rig.open('about:blank');
    await rig.wait("location.href==='about:blank'",3000);
  }
} finally {
  if (rig) await rig.close();
  srv.close(); srv.closeAllConnections();
}
