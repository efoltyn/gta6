/* tools/crash-check.mjs — A CRASH GOES THE WAY THE WEIGHTS AND THE SPEEDS SAY.

   Runs the game's own vehicles.js, crashphys.js and crashdeform.js in plain
   Node (tools/lib/car-node.mjs), sets real cars at each other and at walls,
   and measures what happens frame by frame. The numbers it holds them to are
   those of real crashes: crush depths of the test films, tyres on tarmac at
   three quarters of a g, momentum that does not appear or vanish.

     node tools/crash-check.mjs            CAR_ROOT=<tree> runs another tree */
import { carWorld } from "./lib/car-node.mjs";
const quiet = process.argv.includes("-q");
const W = carWorld({ files: ["src/systems/spatialgrid.js"] }), { CBZ, THREE } = W, dt = 1 / 60;
let cols = [], fails = 0, n = 0, biome = "asphalt";
const ok = (name, good, got) => { n++; if (!good) fails++; if (!good || !quiet) console.log((good ? "  ok   " : "  FAIL ") + name + (got != null ? "   [" + got + "]" : "")); };
const f = (x, d = 2) => (+x).toFixed(d), head = (s) => console.log("\n" + s);
Object.assign(CBZ, { vehicleModeOn: () => true, vehicleInWorld: () => true, city: { arena: { root: CBZ.scene, roads: [], ROAD: 9 }, note() {}, big() {}, addCash() {} }, floorAt: () => 0, cityPeds: [], cityCops: [],
  queryCollidersNear: (x, z, r, out) => { out.length = 0; for (const c of cols) out.push(c); return out; }, cityBiomeAt: () => biome, keys: {}, cam: { yaw: 0, pitch: 0 }, lerpAngle: (a, b, t) => a + (b - a) * t });
CBZ.CITY = CBZ.CITY || { road: 9 };
CBZ.playerChar = { group: new THREE.Group() };
const put = (name, x, z, h = 0) => { const c = W.make(W.models.find((m) => m.name === name), x, z); c.heading = h; c.group.rotation.y = h; c._propParked = true; return c; };
const go = (c, vx, vz) => { c.vx = vx; c.vz = vz; c.v = Math.hypot(vx, vz); c.wreckT = 9; };
const clear = () => { while (CBZ.cityCars.length) W.scrap(CBZ.cityCars[0]); cols = []; biome = "asphalt"; };
const run = (t, fn) => { for (let i = 0; i < Math.round(t * 60); i++) { W.update(0.01, dt); if (CBZ.player.driving) W.update(11, dt); W.update(37, dt); W.update(37.6, dt); W.tick(dt); if (fn && fn(i * dt) === false) break; } };
const kg = (c) => (CBZ.carKg ? CBZ.carKg(c) : c.mass * 1350);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const deg = 57.2958;
// how far the car's drawn metal reaches along its own length: { front, rear } from its middle
function reach(c, band = 0.9) {
  const inv = new THREE.Matrix4().copy(c.group.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(); let a = -9, b = 9;
  c.group.updateMatrixWorld(true); inv.copy(c.group.matrixWorld).invert();
  c.group.traverse((o) => { if (!o.geometry || !o.material || Array.isArray(o.material) || o.userData.playerWheel || o.userData.engineBay) return; let p = o.parent, w = false; while (p && p !== c.group) { if (p.userData.playerWheel || p.userData.engineBay) w = true; p = p.parent; } if (w || !(o.material._bodyPaint || o.material._playerCarOwned)) return;
    const P = o.geometry.attributes.position; M.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < P.count; i += 3) { v.fromBufferAttribute(P, i).applyMatrix4(M); if (Math.abs(v.x) < band) { if (v.z > a) a = v.z; if (v.z < b) b = v.z; } } });
  return { front: a, rear: b };
}

head("A saloon into a wall, square");
{
  const out = [];
  for (const v of [2, 9, 15.6, 25]) {
    const c = put("Bison Vista", 0, 0), L = c.dims.length / 2, r0 = reach(c), face = L + 0.4; cols = [{ minX: -20, maxX: 20, minZ: face, maxZ: face + 1, y0: 0, y1: 6 }];
    go(c, 0, v); let slow = 0, steps = 0, v0 = v, worst = 0, back = 0;
    run(1.2, () => { const d = v0 - c.vz; if (d > 0.02 * v && v0 > 0.3) { steps++; worst = Math.max(worst, d); } v0 = c.vz; slow = Math.min(slow, c.vz); });
    const r1 = reach(c); out.push({ v, short: r0.front - r1.front, gap: face - c.pos.z - r1.front, back: -slow, steps, worst, hp: c.engineHp }); clear();
  }
  const [a, b, c, d] = out;
  ok("walking pace leaves no mark and costs the motor nothing", a.short < 0.03 && a.hp > 99, f(a.short) + " m, motor " + f(a.hp, 0));
  ok("20 mph: a hand to a foot and a half of nose gone, it still runs", b.short > 0.15 && b.short < 0.45 && b.hp > 80, f(b.short) + " m, motor " + f(b.hp, 0));
  ok("35 mph: the test films say 0.45 to 0.75 m", c.short > 0.42 && c.short < 0.78, f(c.short) + " m");
  ok("56 mph: the end of the motor", d.hp < 15, f(d.hp, 0));
  ok("it takes the nose's own depth to stop: several frames, no stop in one", c.steps >= 4 && c.worst < 0.45 * c.v, c.steps + " frames, worst " + f(c.worst) + " m/s of " + c.v);
  ok("no rubber: it comes back at a tenth of the speed at most", c.back < 1.56 && d.back < 2.5, f(c.back) + ", " + f(d.back) + " m/s");
  ok("the drawn nose stands at the wall it hit", [b, c].every((q) => Math.abs(q.gap) < 0.4), [b, c].map((q) => f(q.gap)).join(", ") + " m");
}

head("A pole, and a corner of a building");
{
  const depth = (cs, v, x) => { const c = put("Bison Vista", x || 0, 0), L = c.dims.length / 2, r0 = reach(c, 0.25); cols = [cs(L)]; go(c, 0, v); run(1); const r1 = reach(c, 0.25), w = c.spin || 0, o = { d: r0.front - r1.front, w, h: c.heading * deg, z: c.pos.z, post: c }; const z0 = c.pos.z; run(1); o.crept = c.pos.z - z0; clear(); return o; };
  const wall = depth((L) => ({ minX: -20, maxX: 20, minZ: L + 0.3, maxZ: L + 1 }), 10), pole = depth((L) => ({ minX: -0.15, maxX: 0.15, minZ: L + 0.3, maxZ: L + 0.6 }), 10);
  ok("the same speed into a pole goes at least half as deep again", pole.d > 0.3 && pole.d > wall.d * 1.5, f(pole.d) + " against " + f(wall.d) + " m");
  ok("and it stays wrapped round it", Math.abs(pole.crept) < 0.1, f(pole.crept) + " m of creep");
  const half = depth((L) => ({ minX: 0.45, maxX: 20, minZ: L + 0.3, maxZ: L + 4 }), 14);
  ok("a corner of the nose turns the car round it", half.h < -4 || half.h > 4, f(half.h, 0) + " deg");
}

head("Along a wall at ten degrees, 56 mph");
{
  const c = put("Bison Vista", 0, 0, 0.175); cols = [{ minX: 3.2, maxX: 4, minZ: -20, maxZ: 300 }]; go(c, Math.sin(0.175) * 25, Math.cos(0.175) * 25); c._runaway = true; let vz = 0;
  run(0.75, () => { vz = c.vz; });
  ok("it keeps its way along the wall", vz > 20, f(vz) + " of 24.6 m/s"); ok("and is turned to run along it", Math.abs(wrap(c.heading)) < 0.16, f(c.heading * deg, 1) + " deg"); ok("one flank rubbed, the motor untouched", c.engineHp > 97, f(c.engineHp, 0)); clear();
}

head("Two cars");
const two = (an, az, ah, av, bn, bx, bh, bv, t = 3) => {
  const a = put(an, 0, 0, ah), b = put(bn, bx, 0, bh); b.pos.z = az; go(a, Math.sin(ah) * av, Math.cos(ah) * av); if (bv) go(b, Math.sin(bh) * bv, Math.cos(bh) * bv);
  const ma = kg(a), mb = kg(b), r = { jump: 0, turn: 0, a, b, va: null, vb: null, ma, mb, p0: null };
  let pa = [a.pos.x, a.pos.z, a.heading], pb = [b.pos.x, b.pos.z, b.heading], hit = -1, bx0 = b.pos.x, bz0 = b.pos.z; r.keep = [av, bv || 0];
  run(t, (s) => { r.jump = Math.max(r.jump, Math.hypot(b.pos.x - pb[0], b.pos.z - pb[1]), Math.hypot(a.pos.x - pa[0], a.pos.z - pa[1])); r.turn = Math.max(r.turn, Math.abs(wrap(b.heading - pb[2])), Math.abs(wrap(a.heading - pa[2])));
    if (hit < 0) { if (Math.hypot(b.vx || 0, b.vz || 0) > 0.05 + (bv || 0) || (bv && (b.wreckT || 0) < 8 )) hit = s; else r.p0 = [ma * (a.vx || 0) + mb * (b.vx || 0), ma * (a.vz || 0) + mb * (b.vz || 0)]; }
    if (hit >= 0 && r.va == null && s - hit > 0.2) { r.va = [a.vx, a.vz]; r.vb = [b.vx, b.vz]; r.p1 = [ma * a.vx + mb * b.vx, ma * a.vz + mb * b.vz]; }
    pa = [a.pos.x, a.pos.z, a.heading]; pb = [b.pos.x, b.pos.z, b.heading]; });
  r.moved = Math.hypot(b.pos.x - bx0, b.pos.z - bz0); r.turned = (b.heading - bh) * deg; return r;
};
{
  let r = two("semi", 7.25 + 2.1 + 0.6, 0, 14, "Kotori Pip", 0, 0, 0);
  ok("30 mph of tractor-trailer hardly notices a hatchback", r.va && 14 - r.va[1] < 2.2, r.va && f(14 - r.va[1]) + " m/s lost in 0.2 s");
  ok("which leaves at the truck's speed", r.vb && r.vb[1] > 11.5 && r.vb[1] < 15.5, r.vb && f(r.vb[1]) + " m/s");
  ok("without a jump: no frame moves a car further than its speed", r.jump < 15.5 / 60 + 0.12, f(r.jump) + " m"); clear();
  r = two("Kotori Pip", 2.1 + 7.25 + 0.6, 0, 14, "semi", 0, 0, 0);
  ok("a hatchback into its tail stops", r.va && r.va[1] < 2, r.va && f(r.va[1]) + " m/s"); ok("and does not push it", r.moved < 0.35, f(r.moved) + " m"); clear();
  r = two("Bison Vista", 2.35 + 0.93 + 0.5, 0, 20, "Kotori Pip", 0.9, Math.PI / 2, 0, 4);
  ok("T-boned behind the middle at 45 mph it is spun round, not set to a new heading", Math.abs(r.turned) > 25 && r.turn * deg < 8, f(r.turned, 0) + " deg in all, at most " + f(r.turn * deg, 1) + " a frame");
  ok("and shoved several metres", r.moved > 3 && r.moved < 20, f(r.moved, 1) + " m");
  ok("what one car loses the other gains (within the tyres' share)", r.p1 && Math.abs(r.p1[1] - r.p0[1]) < 0.18 * Math.abs(r.p0[1]), r.p1 && f(r.p0[1] / 1000) + " -> " + f(r.p1[1] / 1000) + " t m/s"); clear();
  r = two("Bison Vista", 2.345 * 2 + 0.5, 0, 13, "Bison Vista", 0, Math.PI, 13);
  ok("nose to nose at 29 mph each: both stop where they meet", r.va && Math.hypot(...r.va) < 2.2 && Math.hypot(...r.vb) < 2.2, r.va && f(Math.hypot(...r.va)) + ", " + f(Math.hypot(...r.vb)) + " m/s"); clear();
  r = two("Bison Vista", 4.69 + 0.5, 0, 2.6, "Bison Vista", 0, 0, 0, 1.5);
  ok("a nudge at a red light is a nudge", r.b.engineHp > 99 && r.a.engineHp > 99 && r.b.crumple < 0.05, "motor " + f(r.b.engineHp, 0) + ", dents " + f(r.b.crumple)); clear();
}

head("Leaning on it");
{
  const P = CBZ.player, a = put("Bison Rampart", 0, 0), b = put("Kotori Pip", 0, 5.4); b._propParked = true; a._propParked = false; a.player = true; P.driving = true; P._vehicle = a; P.pos = new THREE.Vector3(); CBZ.keys = { w: true }; a.v = 1; a.vz = 1; const z0 = b.pos.z;
  run(3); P.driving = false; P._vehicle = null; CBZ.keys = {};
  ok("a pickup pushes a parked hatchback along, bumper to bumper, no harm done", b.pos.z - z0 > 1.5 && b.engineHp > 99 && b.crumple < 0.05, f(b.pos.z - z0, 1) + " m in 3 s"); a.player = false; clear();
}

head("Sliding");
{
  const c = put("Bison Vista", 0, 0); go(c, 0, 25); c.spin = 1.2; let t = 0, s = 0; run(9, (x) => { if (Math.hypot(c.vx, c.vz) > 0.3) t = x; }); s = Math.hypot(c.pos.x, c.pos.z);
  ok("a wreck at 56 mph slides 35 to 110 m on tarmac", s > 35 && s < 110, f(s, 0) + " m in " + f(t, 1) + " s"); ok("and comes to a real stop", c.v < 0.05 && Math.abs(c.spin || 0) < 0.05, f(c.v)); clear();
}

head("Over");
{
  const side = (name, ground, v, obstacle) => { biome = ground; const c = put(name, 0, 0, 0); if (obstacle) cols = [{ minX: 3, maxX: 3.4, minZ: -20, maxZ: 20, y0: 0, y1: obstacle }]; go(c, v, 0); c._propParked = false; c.abandoned = true; let top = 0; run(7, () => { top = Math.max(top, Math.abs(c._crash ? c._crash.a : 0)); });
    const a = c._crash ? c._crash.a : 0, u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.group.quaternion).y, low = new THREE.Box3().setFromObject(c.group).min.y; const o = { a, top, up: u, low, v: c.v }; clear(); return o; };
  let r = side("Bison Frontier", "farmland", 16); ok("a tall car sideways into soft ground at 36 mph goes over", r.top > 1.2, f(r.top * deg, 0) + " deg");
  ok("it lies still, on the ground and not in it", r.v < 0.05 && Math.abs(r.low) < 0.25, "lowest point " + f(r.low) + " m, up " + f(r.up));
  r = side("Falcone Furia", "asphalt", 16); ok("a low one on tarmac only slides", r.top < 0.3, f(r.top * deg, 0) + " deg");
  r = side("Bison Hauler", "asphalt", 11, 0.35); ok("a van tripped by a low kerb wall at 25 mph goes over", r.top > 1.2, f(r.top * deg, 0) + " deg");
  r = side("Bison Vista", "asphalt", 5, 0.35); ok("a saloon at 11 mph does not", r.top < 0.6, f(r.top * deg, 0) + " deg");
}

head("Traffic");
{
  const c = put("Bison Hauler", 0, 0); c._propParked = false; c.ai = true; biome = "farmland"; go(c, 17, 0); c._runaway = true; run(9);
  ok("a van on its side is nobody's traffic any more", c.abandoned === true && c.ai === false && c._crash && Math.abs(Math.sin(c._crash.a / 2)) > 0.5, "abandoned " + c.abandoned); clear();
  const a = put("Bison Vista", 0, 0), b = put("Bison Vista", 0, 5.3); b._propParked = false; b.ai = true; go(a, 0, 4); a._runaway = true; let free = null; run(3, (t) => { if (free == null && t > 0.3 && b._crash && !b._crash.on && !(b.wreckT > 0)) free = t; });
  ok("a driver nudged at 9 mph has his car back within the second", free != null && free < 1.5 && !b.abandoned, free == null ? "never" : f(free) + " s"); clear();
}

head("At the wheel");
{
  const P = CBZ.player, sit = (c) => { P.driving = true; P._vehicle = c; P.pos = new THREE.Vector3(); c.player = true; c._propParked = false; }, out = () => { P.driving = false; if (P._vehicle) P._vehicle.player = false; P._vehicle = null; CBZ.keys = {}; };
  let err = null; const drive = (t, fn) => { try { run(t, fn); } catch (e) { err = err || String(e.stack).split("\n").slice(0, 3).join(" | ").slice(0, 300); } };
  let c = put("Bison Vista", 0, 0); sit(c); c.v = 6; c.vx = 0; c.vz = 6; cols = [{ minX: -20, maxX: -0.2, minZ: 5, maxZ: 9 }]; CBZ.keys = { w: true };
  let hurt = 0; CBZ.cityHurtPlayer = (d) => { hurt += d; }; drive(2);
  ok("a clip at 13 mph: you are not hurt and it still drives", !err && hurt === 0 && c.engineHp > 90, err || "motor " + f(c.engineHp, 0)); out(); clear();
  c = put("Bison Vista", 0, 0); sit(c); c.v = 26; c.vz = 26; cols = [{ minX: -20, maxX: 20, minZ: 5, maxZ: 9 }]; hurt = 0; let worst = 0, v0 = 26; drive(1, () => { worst = Math.max(worst, v0 - c.vz); v0 = c.vz; });
  ok("58 mph into a wall: badly hurt, and it takes the crumple zone to stop", !err && hurt > 60 && worst < 16, err || hurt + " hurt, worst frame " + f(worst)); out(); clear();
  c = put("Bison Vista", 0, 0); const h = put("Bison Rampart", -5.5, 0.9, Math.PI / 2); sit(c); c.v = 0; go(h, 13, 0); let side = 0; drive(2.5, () => { side = Math.max(side, Math.abs(c.vx || 0)); });
  ok("standing at a light and hit in the side, you are pushed sideways", !err && side > 4 && c.pos.x > 1.5, err || f(side) + " m/s, " + f(c.pos.x, 1) + " m"); 
  const yours = c._crash ? c._crash.on : null; ok("and it is yours again when the tyres bite", yours === false, String(yours)); out(); clear();
}
console.log("\n" + (fails ? fails + " of " + n + " FAILED" : "OK " + n + " checks: cars crash like cars")); process.exit(fails ? 1 : 0);
