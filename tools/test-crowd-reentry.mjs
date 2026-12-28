// node tools/test-crowd-reentry.mjs <portal dir> <log prefix> [--frontier] [--deep] [--long] [--profile] [--pages]
// One real WebGL game per run. Place the president in a sedan at the end of
// the gate road, use the normal driving, exit and locomotion paths thereafter.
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
function drive(deep, long) {
  const C = CBZ,
    g = C.game,
    P = C.player;
  const pen = C.perimeter.pen('execmansion'),
    a = pen.at,
    u = pen.along,
    v = pen.out,
    now = () => performance.now();
  const loc = (side, back) => [a.x + side * u.x + back * v.x, a.z + side * u.z + back * v.z];
  const ab = (p) => [
    +(u.x * (p.x - a.x) + u.z * (p.z - a.z)).toFixed(1),
    +(v.x * (p.x - a.x) + v.z * (p.z - a.z)).toFixed(1),
  ];
  const X = (window.ride = { rows: [], phase: 'setup', totals: {}, begin: now() }),
    k = C.keys;
  let mode = 'setup',
    frame = 0,
    t = X.begin,
    f = 0,
    logs = X.rows,
    cost = {},
    car;
  const hook = (o, key, id = key) => {
    const fun = o?.[key];
    if (typeof fun !== 'function') return;
    o[key] = function (...args) {
      const start = now();
      try {
        return fun.apply(this, args);
      } finally {
        let m = now() - start;
        if (m >= 0.3) cost[id] = (cost[id] || 0) + m;
      }
    };
  };
  for (const q of ['updaters', 'always']) for (const s of C[q]) hook(s, 'fn', q[0] + s.order);
  for (const key of [
    'cityFleeFrom',
    'cityExitVehicle',
    'cityEnterVehicle',
    'cityMakePed',
    'newCharacter',
    'makeCharacter',
    'buildCharacter',
    'goreCarStrike',
    'cityPanic',
    'cityNotify',
    'cityCrime',
    'dropRig',
    'makePed',
    'citySpawnPed',
    'rayMesh',
    'ragdoll',
    'cityPedDeath',
  ])
    hook(C, key);
  hook(C.renderer, 'render');
  let lost = 0;
  C.renderer.domElement.addEventListener('webglcontextlost', () => lost++);
  function sample() {
    const m = C.mob.audit(),
      r = C.renderer.info,
      d = r.memory,
      ps = C.cityPeds || [],
      p = P.pos;
    const here = ps.filter((b) => b.pos && b.pos.distanceToSquared(p) < 100);
    const n = now();
    logs.push({
      n: logs.length,
      t: Math.round(n - X.begin),
      dt: Math.round(n - t),
      phase: mode,
      sim: Math.round(C.now),
      pos: ab(p),
      y: +p.y.toFixed(1),
      car: car && ab(car.pos),
      speed: car && +car.v.toFixed(1),
      inCar: !!P.driving,
      seat: !!C.presidency?.seat?.(),
      dead: !!P.dead,
      actors: ps.length,
      near: here.length,
      gone: ps.filter((q) => q.dead).length,
      close: ps.filter((q) => q._handLod === 1).length,
      rigs: m.rigs,
      agents: m.agents,
      hit: m.struck,
      fallen: m.fallen,
      geo: d.geometries,
      tex: d.textures,
      tri: r.render.triangles,
      draw: r.render.calls,
      gpu: C.memory?.at ? Math.round(C.memory.card) : null,
      arrays: C.memory?.at ? Math.round(C.memory.arrays) : null,
      pools: f++ % 15 === 0 ? C.pedInstanceAudit?.() : undefined,
      heap: Math.round(performance.memory.usedJSHeapSize / 1048576),
      lost,
      cost: Object.fromEntries(
        Object.entries(cost)
          .filter(([k, v]) => v > 1)
          .map(([k, v]) => [k, Math.round(v)]),
      ),
    });
    t = n;
    cost = {};
    frame++;
  }
  function phase(p) {
    X.phase = mode = p;
    frame = 0;
  }
  function aim(s, b) {
    const [x, z] = loc(s, b);
    C.cam.yaw = Math.atan2(P.pos.x - x, P.pos.z - z);
    C.cam.pitch = -0.08;
  }
  function tick() {
    try {
      sample();
      let [s, b] = ab(P.pos);
      if (mode === 'setup' && frame === 3) {
        if (P._propSeat) C.seatExit();
        if (!C.presidentPublic.protests().length) C.presidentPublic._protestNow(18);
        phase('approach');
        const [x, z] = loc(-25, 3.5);
        P.pos.set(x, C.floorAt(x, z) || 0, z);
        aim(0, 4);
        car = C.citySpawnOwnedCar(x, z, 'Bison Vista');
        car.heading = Math.atan2(u.x, u.z);
        C.cityEnterVehicle(car, { instant: true });
      } else if (mode === 'approach' && frame === 32) {
        phase('drive');
        car.v = 22;
        k.w = true;
      } else if (mode === 'drive') {
        if (s > (deep ? 0 : -4) || frame >= 90) {
          k.w = false;
          car.v = 0;
          car.vLat = 0;
          C.cityExitVehicle();
          phase('exit');
        }
      } else if (mode === 'exit') {
        if (frame > 14 && !P.driving) {
          phase('run');
          k.w = k.shift = true;
        } else if (frame > 90) throw Error('exit failed');
      } else if (mode === 'run') {
        aim(3, 1);
        k.w = k.shift = true;
        if (frame >= 115 || Math.hypot(s - 3, b - 1) < 0.75) {
          k.w = k.shift = false;
          phase('inside');
        }
      } else if (mode === 'inside' && frame >= 70) {
        if (long) {
          phase('leave');
          k.w = k.shift = true;
        } else {
          phase('done');
          return;
        }
      } else if (mode === 'leave') {
        aim(12, 2);
        if (s >= 10 || frame >= 90) phase('return');
      } else if (mode === 'return') {
        aim(-2, 2);
        if (s <= 0 || frame >= 110) {
          k.w = k.shift = false;
          phase('settle');
        }
      } else if (mode === 'settle' && frame >= 70) {
        phase('done');
        return;
      }
      requestAnimationFrame(tick);
    } catch (e) {
      X.fail = String(e.stack);
      X.phase = 'failed';
    }
  }
  requestAnimationFrame(tick);
  return { at: a, initial: C.mob.audit(), mem: C.renderer.info.memory };
}
// A real GPU readback, after the last measured frame. Exercise new classes,
// multiple pages and growth with four distinct corners and the edge gutters.
function pageProbe() {
  const C = window.CBZ,
    gl = C.renderer.getContext();
  const prev = gl.checkFramebufferStatus;
  let polls = 0,
    uploads = 0,
    maxDelta = 0;
  const before = gl.getError(),
    count = C.pedInstanceAudit().pageGpuCopies;
  gl.checkFramebufferStatus = function (target) {
    polls++;
    return prev.call(this, target);
  };
  try {
    for (const [w, h] of [
      [76, 52],
      [88, 80],
      [192, 132],
    ]) {
      for (let i = 0; i < 14; i++) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: false });
        for (let j = 0; j < 4; j++) {
          ctx.fillStyle = 'rgb(' + (31 + i * 11) + ',' + j * 73 + ',' + (240 - j * 47) + ')';
          ctx.fillRect(((j & 1) * w) / 2, ((j >> 1) * h) / 2, w / 2, h / 2);
        }
        const t = new THREE.CanvasTexture(canvas);
        const r = C.pedPageCopyCheck(t);
        if (!r.ok || !r.gpu) throw new Error('page ' + w + ' slot ' + i + ' ' + JSON.stringify(r));
        maxDelta = Math.max(maxDelta, r.maxDelta);
        uploads++;
      }
    }
    return {
      before,
      after: gl.getError(),
      uploads,
      maxDelta,
      polls,
      copied: C.pedInstanceAudit().pageGpuCopies - count,
    };
  } finally {
    gl.checkFramebufferStatus = prev;
  }
}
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
  await rig.evl('if(!CBZ.presidentPublic.protests().length)CBZ.presidentPublic._protestNow(18);');
  assert(
    await rig.wait('CBZ.mob.audit().agents>=40 && CBZ.mob.audit().rigs>=CBZ.mob.audit().agents*.98', 55000, 150),
    'crowd incomplete',
  );
  const mem = async () =>
    Object.fromEntries(
      Object.entries((await rig.send('Runtime.getHeapUsage')).result).map(([k, v]) => [k, Math.round(v / 1048576)]),
    );
  const start = await mem();
  if (has('profile')) {
    await rig.send('Profiler.enable');
    await rig.send('Profiler.setSamplingInterval', { interval: 1700 });
    await rig.send('Profiler.start');
  }
  const initial = await rig.evl('(' + drive.toString() + ')(' + has('deep') + ',' + has('long') + ')');
  console.log(JSON.stringify({ page, start, initial }));
  const log = [],
    deadline = Date.now() + 135000;
  let phase;
  while (Date.now() < deadline) {
    const part = await rig.evl('({phase:ride.phase,rows:ride.rows.slice(' + log.length + '),fail:ride.fail})');
    if (part.fail) throw Error(part.fail);
    if (part.rows.length) {
      part.rows.at(-1).mem = await mem();
      log.push(...part.rows);
      writeFileSync(prefix + '.ndjson', part.rows.map((r) => JSON.stringify(r) + '\n').join(''), {
        flag: part.rows[0].n === 0 ? 'w' : 'a',
      });
    }
    phase = part.phase;
    if (phase === 'done') break;
    await new Promise((r) => setTimeout(r, 220));
  }
  if (has('profile'))
    writeFileSync(prefix + '.cpuprofile', JSON.stringify((await rig.send('Profiler.stop')).result.profile));
  console.log(
    JSON.stringify({ phase, end: await mem(), errorCount: rig.errors.length, errors: rig.errors.slice(0, 5) }),
  );
  if (has('pages')) {
    const pages = await rig.evl('(' + pageProbe.toString() + ')()');
    console.log(JSON.stringify({ pages }));
    assert.equal(pages.after, 0);
    assert.equal(pages.polls, 0);
    assert.equal(pages.copied, pages.uploads);
  }
  assert.equal(phase, 'done');
  assert.equal(rig.errors.length, 0);
  if (has('long')) {
    assert(
      log.some((r) => r.phase === 'leave' && r.pos[0] >= 10),
      'did not clear the center',
    );
    assert(
      log.some((r) => r.phase === 'return' && !r.inCar && r.pos[0] <= 0 && r.near > 10),
      'missed second crossing',
    );
  }
  assert(
    log.some((r) => r.phase === 'inside' && !r.inCar && r.pos[0] >= 2 && r.near > 10),
    'missed first crossing',
  );
  assert(log.some((r) => r.inCar && r.speed > 10));
  assert(log.some((r) => r.phase === 'run' && !r.inCar && r.near > 10));
  assert(log.at(-1).gone > log[0].gone || log.at(-1).fallen > 0, 'missed the crowd');
  assert(!log.some((r) => r.lost));
  for (const tag of new Set(log.map((r) => r.phase))) {
    const rows = log.filter((r) => r.phase === tag),
      times = rows.map((r) => r.dt).sort((a, b) => a - b);
    const max = (key) => Math.max(...rows.map((r) => r[key] || 0));
    console.log(
      JSON.stringify({
        tag,
        frames: rows.length,
        median: times[times.length >> 1],
        p95: times[Math.floor(times.length * 0.95)],
        max: max('dt'),
        near: max('near'),
        deaths: max('gone'),
        peakHeapAndBuffersMiB:
          Math.max(...rows.map((r) => (r.mem ? r.mem.usedSize + r.mem.backingStorageSize : 0))) || null,
        worstRender: Math.max(...rows.map((r) => r.cost.render || 0)),
        worstPed: Math.max(...rows.map((r) => r.cost.u34 || 0)),
        close: max('close'),
      }),
    );
  }
} finally {
  await rig?.close();
  srv.close();
}
