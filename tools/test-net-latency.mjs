// Exercise the wire shape the game actually emits, including the host relay.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
const rooms = createRequire(import.meta.url)("../src/net/rooms.js");
const ticks = new Map(), events = [], peers = new Map();
const CBZ = {
  game: { mode: "city", state: "playing" }, player: { pos: { x: 0, y: 0, z: 0 } },
  onAlways: (priority, f) => ticks.set(priority, f),
  netRemoteActor: id => peers.get(id),
  tracer() { events.push("trace"); return { len: 1, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 1 }; },
  gunVoice() { events.push("sound"); },
};
let now = 1;
const THREE = { Vector3: class {}, Matrix4: class {} };
const env = vm.createContext({ window: { CBZ, THREE }, THREE, performance: { now: () => now }, console });
for (const file of ["net", "netseen"]) vm.runInContext(readFileSync(new URL("../src/net/" + file + ".js", import.meta.url), "utf8"), env);
const n = CBZ.net;
n.id = n.hostId = 1;
n.active = true;
n.feat = ["to"];
for (const f of n._handlers.welcome) f({});
const room = rooms.makeRelay(), wires = [], deliveries = [], firm = [], quick = [];
const pair = rooms.pair(s => firm.push(s), s => { quick.push(s); return true; }, s => deliveries.push(JSON.parse(s)));
pair.quick("ok");
for (let i = 1; i <= 4; i++) {
  const w = room.join({ send: s => { if (JSON.parse(s).t === "ev") { assert.equal(i, 2); pair.send(s); } }, close() {}, buffered: () => 0 });
  w.message(JSON.stringify({ t: "hello", name: "p" + i, role: "civ", v: 1 }));
  wires.push(w);
  if (i !== 1) {
    n.players.set(i, {});
    peers.set(i, { at: { x: i === 3 ? 999 : 0, z: 0 }, loading: i === 4 });
  }
}
n.ws = { readyState: 1, send: s => wires[0].message(s) };
const a = CBZ.player.pos, b = { x: 0, y: 2, z: 4 };
CBZ.tracer(a, b, { shooter: { nid: 27 } });
events.length = 0;
n.onShot(a, b, { melee: true });
n.onShot(a, b, { explosive: true });
assert.equal(firm.length, 0);
n.onShot(a, b, { key: "pistol" });
assert.equal(firm.length, 1);
assert.equal(quick.at(-1), firm[0]);
assert.ok(firm[0].startsWith("!"));
pair.quick(firm[0]); pair.firm(firm[0]); pair.quick(firm[0]);
assert.equal(deliveries.length, 1);
const msg = deliveries[0];
assert.equal(msg.e, "shots");
assert.equal(msg.l.length, 1);
assert.equal(msg.l[0][11], 0);
for (const f of n._evHandlers.shots) f(msg);
assert.deepEqual(events, ["trace", "sound"]);
assert.equal(n.shotsHeard(), 0);
for (let i = 0; i < 4; i++) for (const f of n._evHandlers.shots) f(msg);
assert.equal(events.length, 8);
assert.equal(n.shotsHeard(), 1);
const delayed = msg.l[0].slice();
delayed[11] = 20;
for (const f of n._evHandlers.shots) f({ ...msg, l: [delayed] });
ticks.get(46.36)();
assert.equal(events.length, 10);
assert.equal(n.shotsHeard(), 1);
now += 21;
ticks.get(46.36)();
assert.equal(events.length, 12);
assert.equal(n.shotsHeard(), 0);
assert.equal(n.isHearing(), false);
now += 50;
ticks.get(60.4)();
assert.equal(firm.length, 2);
assert.equal(JSON.parse(firm[1]).l[0][0], 27);
pair.stop();

// A guest sends the same format, without the targeted host envelope.
n.hostId = 2;
let data;
n.ws.send = s => { data = JSON.parse(s); events.push("sent"); };
n.onShot(a, b, { key: "pistol" });
assert.equal(data.e, "shots");
assert.equal(data.l[0][0], 0);
CBZ.bodyWound = () => events.push("local wound");
n.localGunHit({ netKind: "player", netId: 2, group: { position: a, rotation: {} } }, { point: b, dist: 1 }, { key: "pistol", damage: 10, dropStart: 5 });
assert.equal(data.e, "pvp");
assert.deepEqual(events.slice(-2), ["sent", "local wound"]);
console.log("Player fire, NPC batching, host scope, duplicate suppression, playback and damage order passed.");

// Motion lead requires a consistent heading and speed across both intervals.
const path = n.track(true);
for (let i = 0; i < 3; i++) path.push(i * 25, { x: i * 0.125, z: 0 });
assert.equal(path.at(55).x, 0.425);
path.push(75, { x: 0.125, z: 0 });
assert.equal(path.at(80).x, 0.1);
path.push(100, { x: 0.125, z: 0 });
assert.equal(path.at(110).x, 0.125);

// Only mutually opted-in guests can signal. The relay, not the payload,
// identifies the sender, and signaling never goes to a bystander.
const relay = rooms.makeRelay({ direct: true });
const all = Array.from({ length: 4 }, (_, i) => {
  const got = [];
  const c = relay.join({ send: s => got.push(JSON.parse(s)), buffered: () => 0, close() {} });
  c.message(JSON.stringify({ t: "hello", name: "g" + i, role: "civ", v: 1 }));
  return { got, link: m => c.message(JSON.stringify({ ...m, t: "link" })), gone: c.gone };
});
const [host, first, second, other] = all;
for (const c of all) c.got.length = 0;
host.link({ on: true });
first.link({ on: true });
first.link({ to: 3, body: { desc: {} } });
assert.ok(all.every(c => !c.got.length));
second.link({ on: true });
assert.equal(first.got[0].id, 3);
assert.equal(second.got[0].id, 2);
first.link({ id: 4, to: 3, body: { ice: "test" } });
assert.equal(second.got[1].id, 2);
assert.equal(second.got[1].body.ice, "test");
assert.equal(host.got.length + other.got.length, 0);
second.link({ on: false });
assert.equal(first.got[1].stop, true);
second.link({ to: 2, body: { ice: "late" } });
first.link({ to: 3, body: { ice: "late" } });
assert.equal(first.got.length + second.got.length, 4);
console.log("Motion lead and direct route consent, identity, scope and opt-out passed.");

// Earlier peers only understand one ID per message. New peers can split the
// first delivery and ignore a reliable copy even if the damage retry won.
const ordered = [], speedy = [], heard = [];
const channel = rooms.pair(s => ordered.push(s), s => { speedy.push(s); return true; }, s => heard.push(JSON.parse(s)));
channel.quick("ok");
const shot = JSON.stringify({ t: "ev", e: "shots", flash: 1, l: [[0, "test"]] });
const hit = JSON.stringify({ t: "ev", e: "pvp", dmg: 10, to: 3 });
channel.quick("!1|" + hit);
channel.send(shot); channel.send(hit);
assert.equal(ordered.length, 2);
channel.quick("!p2|" + hit);
heard.length = 0;
channel.send(shot);
assert.equal(ordered.length, 2);
channel.send(hit);
assert.equal(ordered.length, 3);
const combined = ordered[2];
assert.equal(combined, speedy.at(-1));
const [damage, tracer] = combined.split("\n");
assert.ok(tracer);
channel.quick(damage);
channel.firm(combined);
channel.quick(combined);
channel.quick(tracer);
assert.deepEqual(heard.map(m => m.e), ["pvp", "shots"]);
channel.send(shot);
await Promise.resolve();
assert.equal(ordered.length, 4);
assert.ok(!ordered[3].includes("\n"));
channel.stop();
console.log("Old peer, combined fire, damage retry, duplicate and miss passed.");

// Jitter can put the newest sample on either side of the playback clock.
for (const rate of [60, 120]) {
  const track = n.track(true), queue = [];
  let lastX = 0, next = 0;
  for (let frame = 0; frame < rate * 10; frame++) {
    const t = frame * 1000 / rate;
    while (next <= t) {
      queue.push([next, next + 55 + Math.sin(next * .103) * 10]);
      next += 33;
    }
    while (queue.length && queue[0][1] <= t) {
      const [s] = queue.shift();
      track.push(s, { x: s * .005, z: 0 });
    }
    const sample = track.at(t - 55, 1 / rate);
    if (!sample) continue;
    assert.ok(sample.x >= lastX, "straight stride reversed at " + rate + " FPS");
    lastX = sample.x;
  }
  assert.ok(lastX > 49);
}
console.log("Steady strides under jitter passed.");

// Each compressed world is self-contained, even if earlier messages are lost.
for (const size of [24, 25, 128, 500, 1000]) {
  const world = JSON.stringify({ t: "world", n: 2345, pd: Array.from({length: size},
    (_, i) => [i, -12.5, i * 5.125, 1.1e-8, 0, 1]), sky: "cold \"north\"\n" });
  const packet = rooms.packWorld(world);
  assert.ok(packet.length < world.length * 0.65);
  assert.equal(rooms.unpackWorld(packet), world);
  assert.equal(rooms.unpackWorld(packet.slice(0, -1)), null);
  packet[0] = 2;
  assert.equal(rooms.unpackWorld(packet), null);
}
assert.equal(rooms.packWorld('{"t":"state","x":"' + "0".repeat(700) + '"}'), null);
assert.equal(rooms.packWorld('{"t":"world","x":"' + "🐻".repeat(700) + '"}'), null);
assert.equal(rooms.packWorld('{"t":"world","x":"' + "a".repeat(700) + '"}'), null);
assert.equal(rooms.packWorld('{"t":"world","x":"' + "0".repeat(61000) + '"}'), null);
console.log("Independent world packets, exact round trips and text fallback passed.");

// Only send binary to an explicitly capable guest. A saturated quick
// channel falls back to the original JSON, including with a new guest.
const snapshot = JSON.stringify({ t: "world", n: 12, pd: Array(150).fill([1,-2.25,0]) });
function peer(metadata, guest) {
  const firm = [], quick = [], received = [];
  const channel = { readyState: "open", bufferedAmount: 0, send: data => quick.push(data) };
  const connection = { metadata, send: data => firm.push(data), peerConnection: { createDataChannel: () => channel } };
  const link = rooms.twoLines(connection, s => received.push(s), guest);
  channel.onmessage({ data: "ok" });
  return { firm, quick, received, link, channel };
}
const legacy = peer({}, false), modern = peer({ worldBytes: 1 }, false), guest = peer({ worldBytes: 1 }, true);
try {
  legacy.link.send(snapshot);
  modern.link.send(snapshot);
  assert.equal(legacy.quick.at(-1), snapshot);
  const blob = modern.quick.at(-1);
  assert.ok(blob instanceof Uint8Array);
  const buffer = blob.slice().buffer;
  guest.channel.onmessage({ data: buffer });
  modern.channel.onmessage({ data: buffer });
  guest.channel.onmessage({ data: buffer.slice(0, -1) });
  assert.deepEqual(guest.received, [snapshot]);
  assert.deepEqual(modern.received, []);
  modern.channel.bufferedAmount = 70000;
  modern.link.send(snapshot);
  assert.deepEqual(modern.firm, []);
  modern.channel.readyState = "closed";
  modern.link.send(snapshot);
  assert.deepEqual(modern.firm, [snapshot]);
} finally {
  for (const p of [legacy, modern, guest]) p.link.stop();
}
console.log("Peer capability, direction, truncation and congestion fallback passed.");

// Quantized positions round-trip exactly. Any future fields, other vehicle
// models, unknown weapon names and unusually long sessions keep their JSON.
const sample = {t:"state", p:[-1267.39,0.14,6900.51], h:3.14, s:7.2, hp:169, w:"pistol", n:12345678, id:7};
for(let i=0;i<32;i++) {
  const m={...sample, w:i%2?"auto_shotgun":0};
  if(!(i%3))delete m.id;
  for(const [j,k] of ["cr","dead","aim","ld","q"].entries())if(i & (1<<j))m[k]=1;
  const s=JSON.stringify(m),b=rooms.packState(s);
  assert(b && b.length<s.length);
  assert.deepEqual(JSON.parse(rooms.unpackState(b)),m);
  assert.equal(rooms.unpackState(b.slice(0,-1)),null);
}
for(const extra of [{car:[]},{fly:[]},{hp:-1},{s:7.21},{p:[1,2,3.456]},{future:1},{n:2**32},{id:65536},{w:"🎯"},{cr:false},{p:[0,0,{}]}]){
  assert.equal(rooms.packState(JSON.stringify({...sample,...extra})),null);
}
const badFlags=rooms.packState(JSON.stringify(sample));badFlags[1]=255;
assert.equal(rooms.unpackState(badFlags),null);
console.log("Exact movement packets, optional fields, truncation and JSON fallback passed.");

// A flight is only a prediction. Damage has its own packet, with the
// muzzle as it was at ignition even if the shooter has since moved.
{
  const w = {key:"ranger",v0:786,range:460,dragK:0.44};
  const seen = [], voices = [];
  CBZ.weaponById = k => k === "ranger" ? w : null;
  CBZ.tracer = (o,t,fx) => seen.push([{...o},{...t},fx]);
  CBZ.gunVoice = (...args) => voices.push(args);
  const send = () => {
    const json = JSON.stringify(data);
    const packed = rooms.packEvent(json);
    const m = JSON.parse(rooms.unpackEvent(packed));
    m.id=2;
    for(const f of n._evHandlers.shots) f(m);
  };
  const o={x:1.29,y:1.59,z:-8.11}, target={x:44.04,y:3.55,z:50.37};
  n.onShot(o,target,w,{flight:true,tracer:true,suppressed:true});
  assert.equal(data.l[0].length,12);
  assert.deepEqual(data.l[0].slice(8),[4,0,2,0]);
  send();
  assert.deepEqual(seen[0].slice(0,2),[o,target]);
  assert.equal(seen[0][2].flight,w);
  assert.equal(seen[0][2].tracer,true);
  assert.equal(seen[0][2].muzzleScale,0.2);
  assert.equal(voices[0][4],true);
  n.localGunHit({netKind:"player",netId:2},{muzzle:o,dist:72},w,25);
  assert.equal(data.dmg,25);
  assert.deepEqual(data.o,[o.x,o.y,o.z]);
  // Five drawn pellets, one flash, one report. No additional backstop
  // impacts behind the wall. The sixth pellet cannot be injected.
  ticks.get(46.36)();
  seen.length=voices.length=0;
  n.onShot(o,target,{key:"shotgun"},{volley:[1,10,324,-40,80,400,18,24,260,1,1,17]});
  assert.equal(data.l.length,1);
  assert.equal(data.l[0].length,13);
  data.l[0][12].push(10,20,30);
  send();
  assert.equal(seen.length,5);
  assert.equal(voices.length,1);
  assert.equal(seen.filter(e=>e[2].muzzle!==false).length,1);
  assert.equal(seen.filter(e=>e[2].land!==false).length,0);
  assert.deepEqual(seen[1][1],{x:o.x+0.01,y:o.y+0.1,z:o.z+3.24});
  assert.equal(n.shotsHeard(),0);
}
