// A wall or range limit behind a running peer cannot change a nearer hit.
// Exercise the shipped collision and flight code in an isolated Node world.
import assert from "node:assert/strict";
import vm from "node:vm";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const run = vm.runInThisContext;
let G;
try {
  vm.runInThisContext = function (source, options) {
    if (options?.filename?.endsWith("/systems/fpsmode.js")) {
      source = source.replace("  function resolveShot(", "  CBZ.testRay = { resolveShot, flightSegment, launchBullet, wakeAtPass, updateBullets };\n  function resolveShot(");
    }
    return run.call(this, source, options);
  };
  G = loadGame({ frontier, device });
} finally { vm.runInThisContext = run; }
const { CBZ:C, THREE:T, print } = G;
const { resolveShot, flightSegment, launchBullet, wakeAtPass, updateBullets } = C.testRay;
const root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots:[], roads:[], shopLots:[], center:{x:0,z:0}, groundHeightAt:()=>0 };
C.registerGroundBase("city", () => 0);
Object.assign(C.game, { mode:"city", state:"playing", elapsed:35 });
C.player.pos.set(0,0,-4);
C.net.active = true;
C.net.id = C.net.hostId = 1;
C.net.players.set(2, { id:2, name:"Target" });
const char = C.makeCharacter({ build:"m", stature:1, physique:"average" });
const peer = { char, group:char.group, netKind:"player", netId:2, hp:200,
  pos:char.group.position, _strideDelta:new T.Vector3() };
root.add(peer.group);
C.netRemoteTargets = out => { out.push(peer); return out; };
for (let i=0; i<25; i++) C.animChar(char,0,.05);
peer.group.updateMatrixWorld(true);
const head = char.head.getWorldPosition(new T.Vector3());
const weapon = C.weaponById("carbine"), dir = new T.Vector3(0,0,1);
const start = new T.Vector3(), end = new T.Vector3(), bore = new T.Vector3();
const shot = { acc:{}, muzzle:new T.Vector3() };
const dt = C.bulletFlightTime(weapon,20);
function ray(x, limit, remaining=1, stepFraction=1) {
  start.set(x,head.y,-4);
  launchBullet(weapon,start,dir,1,false,shot);
  shot.max = limit;
  shot.remaining = remaining;
  shot.stepFraction = stepFraction;
  const length = flightSegment(shot,dt,start,end,bore);
  assert(Math.abs(shot.span - 20) < .001);
  assert.equal(length, Math.min(shot.span, limit));
  const hit = resolveShot(weapon,bore,start,length,true,null,shot);
  assert(hit.dist <= length + 1e-6);
  if (!hit.actor) return { obstacle:hit.wall ? "wall" : hit.car ? "car" : "none" };
  assert.equal(hit.actor, peer);
  const shift = peer._strideDelta.x * (remaining - stepFraction * hit.dist / shot.span);
  assert(Math.abs((hit.bodyPoint || hit.point).x - hit.point.x - shift) < 1e-7);
  return { zone:hit.peerZone, head:hit.head, dist:hit.dist };
}
function cover(type, distance) {
  C.losBlockers = [];
  C.cityCars = [];
  if (type === "wall") {
    const wall = new T.Mesh(new T.BoxGeometry(6,5,.1), new T.MeshBasicMaterial());
    wall.position.set(0,2.5,distance - 4 + .05);
    wall.updateMatrixWorld(true);
    C.losBlockers.push(wall);
  } else if (type === "car") {
    C.cityCars.push({ group:new T.Group(), pos:new T.Vector3(0,0,distance - 4 + 2.05),
      dims:{ height:3, width:4, length:4 }, heading:0, bulletproof:true });
  }
}
let rays = 0, hits = 0;
for (const stride of [0,.2,-.2,.6,-.6,1.3,-1.3]) {
  peer._strideDelta.set(stride,0,0);
  const xs = Array.from({length:301}, (_,i) => head.x + (i - 150)/100);
  cover();
  const open = xs.map(x => ray(x,30));
  // At four metres the bullet has covered a fifth of the full step.
  assert(ray(head.x - stride*.8,30).head);
  if (Math.abs(stride) >= .6) assert(!ray(head.x,30).head);
  // A half-frame sweep and half the displacement represent the same path.
  const half = xs.map(x => ray(x,30,.5,.5));
  peer._strideDelta.x /= 2;
  assert.deepEqual(xs.map(x => ray(x,30)),half);
  peer._strideDelta.x = stride;
  for (const kind of ["range","wall","car"]) for (const distance of [3,5]) {
    cover(kind,distance);
    for (let i=0; i<xs.length; i++) {
      const actual = ray(xs[i], kind === "range" ? distance : 30);
      if (distance === 5 && open[i].zone) {
        assert.deepEqual(actual,open[i]);
        hits++;
      } else assert.equal(actual.obstacle, kind === "range" ? "none" : kind);
      rays++;
    }
  }
}
assert(hits > 0);

// Firing the pass timer before the next 33 ms frame must agree with
// delivering the same shot on the frame. A stationary peer still gets
// the benefit of early delivery. Capture the real outbound hit events.
cover();
C.netRemoteActor = () => peer;
C.bodyWound = C.roundStreak = C.cityShatterRay = null;
const packets = [];
C.net.send = m => { if (m.e === "pvp") packets.push(m); };
C.net.roomEpoch = 17;
let serial = 0, earlyHits = 0, pairs = 0, clock = 1000;
const clockNow = performance.now, schedule = globalThis.setTimeout;
function shoot(x,stride,signal,early) {
  packets.length = 0;
  clock += 100;
  const fired = clock;
  peer.pos.x = 0;
  // The first sign of movement can be a newly arrived pose or speed
  // before netactors has drawn its first step. Test each signal alone.
  peer._strideDelta.x = signal === "step" ? stride : 0;
  peer._lastFoot = signal === "pose" ? [stride,0,0] : null;
  peer._footSpeed = signal === "speed" ? Math.abs(stride)/.033 : 0;
  peer.group.updateMatrixWorld(true);
  const b = launchBullet(weapon,start.set(x,head.y,-11),dir,1,false);
  b.clock = fired;
  b.serial = ++serial;
  b.roomEpoch = C.net.roomEpoch;
  let callback, delay;
  globalThis.setTimeout = (fn,ms) => { callback = fn; delay = ms; };
  try { wakeAtPass(b,dir); } finally { globalThis.setTimeout = schedule; }
  assert(callback && delay > 0 && delay < 33);
  if (early) {
    clock = fired + delay;
    callback();
    if (stride) assert.equal(b.dist,0,"moving pose must wait for a swept step");
    else earlyHits += packets.length;
  }
  clock = fired + 33;
  peer.pos.x = stride;
  peer._strideDelta.x = stride;
  peer.group.updateMatrixWorld(true);
  updateBullets(.033);
  if (!early) callback();
  b.live = false;
  assert(packets.length <= 1);
  return packets.map(m => [m.to,m.head,m.dmg]);
}
try {
  performance.now = () => clock;
  const motions = [[0,"still"],[.2,"step"],[.3,"step"],[-.2,"pose"],[-.3,"speed"]];
  for (const [stride,signal] of motions) for (let i=-30; i<=30; i++) {
    const x = head.x + i/100;
    assert.deepEqual(shoot(x,stride,signal,true),shoot(x,stride,signal,false));
    pairs++;
  }
} finally { performance.now = clockNow; }
assert(earlyHits > 0);
assert.deepEqual(G.errors, []);
print("PASS", { frontier, device, rays, hits, pairs, earlyHits });
