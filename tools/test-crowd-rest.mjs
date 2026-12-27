// Run the real placement, route and handoff logic with flat ground and a
// recording layer. The renderer and the mob's admission budget are test doubles.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../src/city/crowd_rest.js", import.meta.url), "utf8");
function h01(a, b, salt) {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ (salt * 0x27d4eb2f)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
function run(deviceClass, full, limit) {
  const player = { x:0, y:0, z:0 }, drawn = [], admitted = [];
  let disposed = 0, wall = false, gate = false, room = 0;
  const layer = {
    drawn: [0,0,0,0],
    begin() { drawn.length = 0; },
    add(x,y,z,yaw,look,clip,phase,rate,scale,vx,vz,gear,turn,i) {
      drawn[i] = { x,y,z,yaw,look,clip,gear };
      return i;
    },
    commit() {},
    dispose() { disposed++; },
    clear() { drawn.length = 0; },
  };
  const CBZ = {
    deviceClass, CONFIG:{ CROWD_REST_MAX:limit },
    camera: {position:player}, wallBetween: () => wall,
    crowdGPU: {
      ok: () => true, clip: index => ({index,period:1,radPerM:3}), walkOf: () => ({index:1,period:1,radPerM:3}),
      layer(opts) { assert(opts.near > 1); return layer; },
    },
  };
  vm.runInNewContext(source, {window:{CBZ}, Math, Int32Array, Int8Array, Uint8Array, Int16Array, Uint16Array, Uint32Array, Float32Array});
  const mob = {
    rest:true, at:{x:0,z:0}, full, cap:1200, size:full, total:full, aspect:1.35,
    face:0, id:1, seed:321, agents:Array(1200).fill(0), mood:2,
  };
  const hooks = {
    PER:.5947, h01, keepOut: () => ({moved:gate}), bow: () => 0,
    S:{look:[42],gear:[7]}, player: () => player, rivalsOf: () => [], floorAt: () => 0,
    promote(m,x,y,z,yaw,look,gear) {
      if (!room) return false;
      room--; admitted.push({x,y,z,yaw,look,gear}); m.agents.push(0); return true;
    },
  };
  const tick = () => CBZ.crowdRest.tick([mob], .2, hooks);
  for (let k=0; k<250; k++) {
    tick();
    assert(mob._rest.live + mob.agents.length <= mob.size, "no second front row at startup");
    assert.equal(mob._rest.moving,0,"reserved places stay offstage");
  }
  const e = mob._rest;
  const count = () => mob.agents.length + CBZ.crowdRest.count(1);
  const total = count(), first = drawn.findIndex(Boolean), origin = drawn[first];
  assert(origin);
  assert(e.live <= e.N && e.live === drawn.filter(Boolean).length);
  for (let i=1; i<e.n; i++) assert(e.ord[i] > e.ord[i-1],"unique increasing rear ranks");
  for (let i=0; i<e.n; i++) if (e.ord[i] < mob.cap) assert.equal(e.s[i],e.len[i]);
  assert(e.live > .65 * (limit || full));
  if (limit) assert.equal(e.N,limit);
  assert(total <= full);
  const buddy = e.partner.findIndex((id,i) => id >= 0 && drawn[i] && drawn[id]);
  assert(buddy >= 0 && e.partner[e.partner[buddy]] === buddy);
  player.x = origin.x; player.z = origin.z;
  for (let k=0; k<8; k++) tick();
  const q = drawn[first], gap = Math.hypot(q.x-origin.x,q.z-origin.z);
  assert(gap >= .8 && gap < 1.1, "gives personal space without clearing a ring");
  assert.equal(q.clip,"talk");
  assert.equal(count(),total);
  room = 20;
  for (const blocked of ["gate","wall","height","guest"]) {
    gate = blocked === "gate"; wall = blocked === "wall";
    player.y = blocked === "height" ? 5 : 0;
    mob.far = blocked === "guest";
    e.dirty = true; tick();
    assert.equal(admitted.length,0,blocked);
  }
  mob.far = false; e.dirty = true; tick();
  assert(admitted.length > 0 && admitted.length <= (deviceClass === "phone" ? 1 : 3));
  assert.equal(admitted[0].look,42); assert.equal(admitted[0].gear,7);
  assert.equal(e.out[first],1); assert(!drawn[first]);
  assert.equal(count(),total);
  room = 0; tick();
  assert.equal(admitted.length,e.promoted);
  assert.equal(count(),total);
  CBZ.crowdRest.clear();
  assert.equal(disposed,1); assert.equal(mob._rest,null); assert.equal(count(),mob.agents.length);
  assert.equal(CBZ.crowdRest.audit().length,0);
  console.log(deviceClass, total, "front + rear, promotions",admitted.length,"OK");
}
run("phone",10000);
run("desktop",28000);
run("desktop",28000,1500);
