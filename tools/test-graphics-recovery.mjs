// node tools/test-graphics-recovery.mjs <built portal> <log prefix> [--frontier] [--long] [--drive]
import { launch } from './lib/cdp.mjs';
import { writeFileSync, readFileSync, statSync } from 'node:fs';
import { resolve, sep, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
const has = (k) => process.argv.includes('--' + k),
  dir = resolve(process.argv[2]),
  prefix = resolve(process.argv[3]);
const page = has('frontier') ? 'frontier.html' : 'gang-city.html';
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
};
const srv = createServer((req, res) => {
  const path = resolve(dir, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!path.startsWith(dir + sep) || !statSync(path, { throwIfNoEntry: false })?.isFile())
    return res.writeHead(404).end();
  let bytes = readFileSync(path);
  const type = types[extname(path)],
    headers = { 'Content-Type': type || 'application/octet-stream' };
  if (type) {
    bytes = gzipSync(bytes);
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = bytes.length;
  res.writeHead(200, headers);
  res.end(bytes);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + srv.address().port + '/' + page + '?seed=42817';
let rig;
try {
  rig = await launch({ gpu: 'real', window: '1280,800', rafBudget: 0 });
  await rig.send('Emulation.setDeviceMetricsOverride', { mobile: true, width: 390, height: 844, deviceScaleFactor: 2 });
  await rig.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await rig.send('Emulation.setUserAgentOverride', {
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  console.log('Launching', url, rig.dbg);
  await rig.open(url);
  assert(await rig.wait('window.CBZ && CBZ.bootComplete && CBZ.setCityOrigin', 120000, 100));
  await rig.evl(`(()=>{
    const C=CBZ;document.querySelector('.origin-btn[data-origin="president"]')?.click();
    if(C.game.cityOrigin!=="president")C.setCityOrigin("president",true);
    document.getElementById("playBtn").click();
  })()`);
  console.log('Playing as President');
  assert(await rig.wait('CBZ.game.state==="playing"&&CBZ.city?.arena&&!CBZ.loadScreen.up()', 150000, 200));
  console.log('City ready', await rig.evl('CBZ.mob.audit()'));
  assert(await rig.evl('!!CBZ.presidency?.seat?.() && CBZ.deviceClass==="phone"'));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await sleep(2300);
  if (has('drive')) {
    await rig.evl(`(()=>{
      const C=CBZ, P=C.player, pen=C.perimeter.pen('execmansion');
      if(P._propSeat) C.seatExit();
      const x=pen.at.x-25*pen.along.x+3.5*pen.out.x, z=pen.at.z-25*pen.along.z+3.5*pen.out.z;
      P.pos.set(x,C.floorAt(x,z)||0,z);
      const car=C.citySpawnOwnedCar(x,z,'Bison Vista');
      car.heading=Math.atan2(pen.along.x,pen.along.z);
      C.cityEnterVehicle(car,{instant:true});
    })()`);
    await sleep(2000);
    assert(await rig.evl('!!CBZ.player.driving && !!CBZ.player._vehicle'));
  }
  console.log('Before', await rig.evl('CBZ.glContextAudit()'), rig.errors.slice(0, 2));
  rig.clearErrors();
  await rig.evl('window.originalWorld = [CBZ.game, CBZ.player, CBZ.city.arena, CBZ.renderer, CBZ.renderer.domElement, CBZ.player._vehicle]; void 0');
  const baseline = await rig.evl('CBZ.renderer.info.render.triangles');
  console.log('Triangles before loss', baseline);
  const results = [];
  for (let i = 1; i <= 2; i++) {
    await rig.evl('window.testExt = CBZ.renderer.getContext().getExtension("WEBGL_lose_context"); testExt.loseContext()');
    assert(await rig.wait('CBZ.graphicsSuspended', 5000, 100));
    await sleep(i === 1 && has('long') ? 11000 : 900);
    assert(await rig.evl('!!window.originalWorld && CBZ.graphicsSuspended'));
    await rig.evl('testExt.restoreContext()');
    const resumed = await rig.wait('CBZ.glContextAudit().phase==="drawing"', 30000, 150);
    await sleep(1700);
    const stats = await rig.evl(`(()=>{
      const C=CBZ,r=C.renderer,g=r.getContext();
      return {audit:C.glContextAudit(),same:[C.game,C.player,C.city.arena,r,r.domElement,C.player._vehicle].every((a,i)=>a===originalWorld[i]),
        driving:!!C.player.driving, president:!!C.presidency.seat(), state:C.game.state, calls:r.info.render.calls, triangles:r.info.render.triangles,
        unlinkedDraws:r.info.programs.filter(p=>p.cbzDrawn&&!p.cbzLinked).length,
        frame:r.info.render.frame,gl:g.getError(), missing:Object.keys(C.lostArrays||{}).length};
    })()`);
    await sleep(750);
    stats.advanced = await rig.evl('CBZ.renderer.info.render.frame') > stats.frame;
    results.push({stats, errors:rig.errors.slice(0,8)});
    console.log(results.at(-1));
    writeFileSync(prefix+'.json',JSON.stringify(results,null,2));
    assert(resumed && stats.same && stats.advanced && stats.state==='playing');
    assert(stats.calls>0 && stats.triangles>0 && !stats.gl && !stats.audit.failed && !stats.missing);
    assert(stats.president);
    // This stationary test scene should still be there after the shader queue restarts.
    if (has('drive')) assert(stats.triangles > baseline * 0.65, 'Most of the scene disappeared');
    if (has('drive')) assert(stats.driving);
    assert.equal(stats.audit.restoredCount,i);
    assert.equal(rig.errors.length,0);
  }
} finally {
  await rig?.close();
  srv.close();
}
