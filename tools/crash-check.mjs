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
const clear = () => { while (CBZ.cityCars.length) W.scrap(CBZ.cityCars[0]); cols = []; biome = "asphalt"; if (CBZ.fuelHazards) CBZ.fuelHazards.clearFx(); };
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
  { biome = "farmland"; const c = put("Bison Frontier", 0, 0); go(c, 11, 0); c._propParked = false; c.abandoned = true; c._runaway = true; let most = 0, was = 0; run(7, () => { const g = CBZ.carGlass.paneList(c), n = g ? Object.values(g).filter((q) => q.broken).length : 0; most = Math.max(most, n - was); was = n; });
    ok("its windows go as it rolls, one at a time and not all in one frame", was >= 3 && most === 1, was + " broken, at most " + most + " in a frame"); clear(); }
  { let worst = 0, up = 0, who = ""; for (const [nm, v] of [["Bison Hauler", 11], ["Bison Hauler", 14], ["Bison Rampart", 13], ["Bison Frontier", 12]]) { biome = "farmland"; const c = put(nm, 0, 0); go(c, v, 0); let a0 = null; run(8, () => { const C = c._crash; if (C && C.a && a0 == null && Math.hypot(c.vx || 0, c.vz || 0) < 0.05) a0 = C.a; if (a0 != null && C && Math.abs(C.a - a0) > worst) { worst = Math.abs(C.a - a0); who = nm + " " + v; } }); if (c._crash && Math.cos(c._crash.a) > 0.7) up++; clear(); }
    ok("once it has stopped sliding it does not roll on by itself, and at 25 to 30 mph it does not stand up again", worst < 0.9 && up === 0, f(worst * deg, 0) + " degrees at most (" + who + "), " + up + " of 4 back on their wheels"); }
  r = side("Falcone Furia", "asphalt", 16); ok("a low one on tarmac only slides", r.top < 0.3, f(r.top * deg, 0) + " deg");
  r = side("Bison Hauler", "asphalt", 11, 0.35); ok("a van tripped by a low kerb wall at 25 mph goes over", r.top > 1.2, f(r.top * deg, 0) + " deg");
  r = side("Bison Vista", "asphalt", 5, 0.35); ok("a saloon at 11 mph does not", r.top < 0.6, f(r.top * deg, 0) + " deg");
}

head("Traffic");
{
  const c = put("Bison Hauler", 0, 0); c._propParked = false; c.ai = true; biome = "farmland"; go(c, 17, 0); c._runaway = true; run(9);
  ok("a van that has been over is nobody's traffic any more, on its side or its wheels", c.abandoned === true && c.ai === false && !!c._crash, "abandoned " + c.abandoned + ", " + f((c._crash.a || 0) * deg, 0) + " deg"); clear();
  const a = put("Bison Vista", 0, 0), b = put("Bison Vista", 0, 5.3); b._propParked = false; b.ai = true; b.roadRageTarget = { dead: true, pos: b.pos };      /* (somewhere to be: a car with nowhere to go just stops) */ go(a, 0, 4); a._runaway = true; let free = null; run(3, (t) => { if (free == null && t > 0.3 && b._crash && !b._crash.on && !(b.wreckT > 0)) free = t; });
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
head("What breaks where it is hit");
{
  const parts = (c) => c._parts || { lamps: 0, mirrors: 0, gone: 0, toe: [0, 0, 0, 0], cam: [0, 0, 0, 0], doors: {}, bump: {}, cool: 0, fuel: 0 }, drive = (c) => (CBZ.carDrive ? CBZ.carDrive(c) : { power: -1, pull: 0, gripF: 1 });
  const hit = (v, box, name = "Bison Vista") => { const c = put(name, 0, 0), L = c.dims.length / 2; cols = [box(L)]; go(c, 0, v); run(1); cols = []; return c; };
  CBZ.nightAmount = 1; const lampTick = () => { try { W.update(37.7, dt); } catch (e) { ok("carlamps runs here", false, String(e).slice(0, 120)); } };
  // the left third of the nose (its left is +x)
  let c = hit(11, (L) => ({ minX: 0.35, maxX: 9, minZ: L + 0.3, maxZ: L + 3 })); c._propParked = false; c.ai = true; c.abandoned = false; lampTick();
  ok("hit on the left of the nose: that lamp is out, the other burns", parts(c).lamps === 1 && c._lampsOn === true && c._lampSide === -1, "broken " + parts(c).lamps + ", side " + c._lampSide);
  ok("and its left front wheel is bent, not the right one", parts(c).cam[0] > 0.05 && parts(c).cam[1] === 0, parts(c).cam.map((x) => f(x)).join(" "));
  ok("so it pulls to the left", drive(c).pull > 0.002, f(drive(c).pull, 4) + " rad"); clear();
  c = hit(11, (L) => ({ minX: -9, maxX: 9, minZ: L + 0.3, maxZ: L + 3 })); c._propParked = false; c.ai = true; lampTick();
  ok("square on: both out, and the road ahead is dark", (parts(c).lamps & 3) === 3 && c._lampsOn === false, "broken " + parts(c).lamps + ", lit " + c._lampsOn);
  ok("the radiator with them", parts(c).cool > 0, f(parts(c).cool));
  // put right again
  const fresh = W.make(W.models.find((m) => m.name === "Bison Vista"), 40, 0), shape = (q) => { let n = 0, sum = 0; const M = new THREE.Matrix4(), v = new THREE.Vector3(); q.group.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(q.group.matrixWorld).invert(); q.group.traverse((o) => { if (!o.geometry || !o.visible || !o.geometry.attributes.position) return; M.multiplyMatrices(inv, o.matrixWorld); const P = o.geometry.attributes.position; n += P.count; for (let i = 0; i < P.count; i += 7) { v.fromBufferAttribute(P, i).applyMatrix4(M); sum += v.z * 1.7 + v.x * 0.3 + v.y; } }); return [n, sum]; };
  if (CBZ.cityCarUncrumple) CBZ.cityCarUncrumple(c); c.group.rotation.set(0, 0, 0); const A1 = shape(c), A2 = shape(fresh);
  ok("a shop puts it right: every panel, lamp and wheel as new", A1[0] === A2[0] && Math.abs(A1[1] - A2[1]) < A2[1] * 0.002 && !c._parts, A1[0] + " corners against " + A2[0] + ", " + f(A1[1] - A2[1]) + " m apart in all (its springs)"); W.scrap(fresh); clear();
  // the side
  c = put("Bison Vista", 0, 0); const r = put("Bison Rampart", 5.6, -0.1, -Math.PI / 2); go(r, -17, 0); run(2);
  const D = parts(c).doors, left = Object.keys(D).filter((k) => /L$/.test(k) && D[k] >= 2), right = Object.keys(D).filter((k) => /R$/.test(k)), glass = CBZ.carGlass.paneList(c) || {};
  ok("struck in the left side: its left doors hang, its right ones are untouched", left.length > 0 && right.length === 0, JSON.stringify(D));
  ok("the windows of that side are gone, the far ones whole", glass.door_FL && glass.door_FL.broken && glass.door_FR && !glass.door_FR.broken, Object.keys(glass).filter((k) => glass[k].broken).join(" "));
  ok("so is the mirror", parts(c).mirrors === 1, String(parts(c).mirrors));
  ok("the hanging door is open", CBZ.carDoorOpenT(c, "FL") > 0.02, f(CBZ.carDoorOpenT(c, "FL") || 0)); clear();
  // a corner on a pole, hard
  c = hit(17, (L) => ({ minX: 0.55, maxX: 0.85, minZ: L + 0.3, maxZ: L + 0.6 }));
  ok("the front corner on a pole at 38 mph takes the wheel off", parts(c).gone === 1, "gone " + parts(c).gone + ", cam " + f(parts(c).cam[0])); clear();
  // tail
  c = put("Bison Vista", 0, 0); const q = put("Bison Rampart", 0, -5.7); go(q, 0, 21); run(1);
  ok("rammed from behind at 47 mph: the tank leaks, the lamps in the nose still burn", parts(c).fuel > 0 && !(parts(c).lamps & 3) && (parts(c).lamps & 12) === 12, "fuel " + f(parts(c).fuel) + ", lamps " + parts(c).lamps); clear();
  // a round
  c = put("Bison Vista", 0, 0); c.ai = true; c._propParked = false; CBZ.cityDamageCar(c, 4, { point: { x: c.dims.width * 0.37, y: 0.66, z: c.dims.length / 2 - 0.05 }, normal: { x: 0, y: 0, z: 1 }, cal: 1 }); lampTick();
  ok("a round through a headlamp puts that one out", parts(c).lamps === 1 && c._lampSide === -1, "broken " + parts(c).lamps); clear(); CBZ.nightAmount = 0;
  { /* with the lights switched off the lenses wear a dimmer copy of the same glass (carlamps.js, the L switch): they still break, and stay broken */
    const c = put("Bison Vista", 0, 0), swap = new Map(); c.group.traverse((o) => { if (!o.isMesh || Array.isArray(o.material) || !o.material.emissive || o.material.emissive.r < 0.6) return; let d = swap.get(o.material); if (!d) { d = o.material.clone(); d.emissiveIntensity *= 0.12; swap.set(o.material, d); } o.material = d; });
    c.lightsOff = c._lensOff = true; W.crash(c, 14); for (let i = 0; i < 90; i++) W.tick(dt); ok("a crash with the lights off breaks the lamps all the same", swap.size > 0 && (parts(c).lamps & 3) !== 0, swap.size + " kinds of lens, broken " + parts(c).lamps); clear(); }
}

head("A bullet hole is in the metal");
{
  const c = put("Bison Vista", 0, 0); let host = null; c.group.updateMatrixWorld(true); const v = [0, 1, 2].map(() => new THREE.Vector3());
  // a hole laid on one triangle of the hood and one on the front bumper, as gunfx.js lays them
  const lay = (want) => { let got = null; c.group.traverse((o) => { if (got || !o.geometry || !o.material || !o.material._bodyPaint) return; const P = o.geometry.attributes.position; for (let i = 0; i + 2 < P.count; i += 3) { v.forEach((q, k) => q.fromBufferAttribute(P, i + k)); const m = v[0].clone().add(v[1]).add(v[2]).divideScalar(3); if (!want(m.clone().applyMatrix4(o.matrixWorld))) continue; const g = new THREE.BufferGeometry().setFromPoints(v.map((q) => q.clone().lerp(m, 0.7))), h = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); h._bulletHole = true; h.userData.decal = h.userData.goreDecal = true; h.matrixAutoUpdate = false; g.computeBoundingSphere(); o.add(h); got = h; host = o; return; } }); return got; };
  const hood = lay((m) => m.y > 0.8 && m.z > 1.2 && m.z < 1.7 && Math.abs(m.x) < 0.4), bump = lay((m) => m.y < 0.42 && m.y > 0.3 && m.z > 2.1 && Math.abs(m.x) < 0.5);
  const L = c.dims.length / 2; cols = [{ minX: -9, maxX: 9, minZ: L + 0.3, maxZ: L + 2 }]; go(c, 0, 13); run(1.5); c.group.updateMatrixWorld(true);
  const near = (h) => { const P = h.geometry.attributes.position, m = new THREE.Vector3(); for (let i = 0; i < 3; i++) m.add(v[0].fromBufferAttribute(P, i)); m.divideScalar(3).applyMatrix4(h.matrixWorld); let d = 9; const T = new THREE.Triangle(), q = new THREE.Vector3(); c.group.traverse((o) => { if (!o.geometry || !o.visible || !o.material || !o.material._bodyPaint) return; const Q = o.geometry.attributes.position, ix = o.geometry.index; for (let i = 0; i + 2 < (ix ? ix.count : Q.count); i += 3) { const g = (k) => (ix ? ix.getX(i + k) : i + k); T.a.fromBufferAttribute(Q, g(0)).applyMatrix4(o.matrixWorld); if (T.a.distanceToSquared(m) > 1) continue; T.b.fromBufferAttribute(Q, g(1)).applyMatrix4(o.matrixWorld); T.c.fromBufferAttribute(Q, g(2)).applyMatrix4(o.matrixWorld); T.closestPointToPoint(m, q); d = Math.min(d, q.distanceTo(m)); } }); return d; };
  const up = (h) => { let o = h; while (o && o !== c.group) o = o.parent; return !!o; }, onLid = !!hood && /^hood_/.test(hood.parent && hood.parent.name || "");
  ok("a hole in the hood goes up with the hood, still in it", !!hood && onLid && near(hood) < 0.05, hood ? "on " + (hood.parent && hood.parent.name) + ", " + f(near(hood) * 100, 1) + " cm off the metal" : "no hood found");
  ok("one in the bumper goes with the bumper", !!bump && (!up(bump) || near(bump) < 0.05), bump ? (up(bump) ? "on the car" : "gone with it") : "no bumper found"); clear();
}

head("How it drives then");
{
  const P = CBZ.player; const go4 = (set, t = 4, v = 14) => { const c = put("Bison Vista", 0, 0); c._propParked = false; c.player = true; P.driving = true; P._vehicle = c; P.pos = new THREE.Vector3(); c.v = v; c.vz = v; c.vx = 0; CBZ.keys = { w: true }; set(c); run(t); const o = { x: c.pos.x, v: c.v }; P.driving = false; P._vehicle = null; c.player = false; CBZ.keys = {}; clear(); return o; };
  const whole = go4(() => {}), half = go4((c) => { c.engineHp = 30; }), dead = go4((c) => { c.engineHp = 0; }), bent = go4((c) => { if (!CBZ.crashPhys) return; const p = CBZ.crashPhys.partsOf(c); p.cam[0] = 0.35; p.toe[0] = 0.2; });
  ok("whole, it runs straight", Math.abs(whole.x) < 0.3, f(whole.x) + " m in 4 s"); ok("a bent left front wheel takes it left", bent.x > 1.5, f(bent.x, 1) + " m");
  ok("a motor at 30 pulls worse", half.v < whole.v - 2, f(half.v, 1) + " against " + f(whole.v, 1) + " m/s"); ok("a dead one does not pull at all", dead.v < 14, f(dead.v, 1) + " m/s");
}

head("What runs out of it");
{
  const CP = CBZ.crashPhys, P0 = () => (CP ? CP.newParts() : {}), age = (P, t, w, hp = 74) => { if (!CP) return { hp: -1, F: {} }; const F = CP.newFluids(30); for (let i = 0; i < t * 5; i++) hp -= CP.fluids(F, P, hp, 0.2, Object.assign({ running: true, sparks: false, ev: false }, w)); return { hp, F }; };
  const holed = P0(); holed.cool = 0.6; const a = age(holed, 60), b = age(holed, 240), off = age(holed, 240, { running: false });
  ok("a holed radiator: a minute on it still runs well, four minutes on it is cooked", a.hp > 70 && b.hp < 20 && b.hp > -30, f(a.hp, 0) + ", then " + f(b.hp, 0)); ok("switched off it does not cook", off.hp > 73, f(off.hp, 0));
  const tank = P0(); tank.fuel = 0.4; ok("petrol running out and no spark: no fire", !age(tank, 60, {}).F.fire); ok("petrol and sparks: fire", age(tank, 2, { sparks: true }).F.fire === "fuel"); ok("sparks and a sound tank: none", CP && !age(P0(), 60, { sparks: true }).F.fire);
  let lit = 0; for (let i = 0; i < 24; i++) { const c = put("Bison Vista", 0, 0), L = c.dims.length / 2; cols = [{ minX: -9, maxX: 9, minZ: L + 0.3, maxZ: L + 2 }]; go(c, 0, 30); run(0.4); for (let k = 0; k < 10; k++) W.update(38, 0.1); if (c._onFire) lit++; clear(); }
  ok("two dozen cars with their noses in: none burns by chance", lit === 0, lit + " of 24 on fire");
  { const c = put("Bison Vista", 0, 0); c._propParked = false; c.ai = true; c.v = c.vz = 12; c.engineHp = 0.05; if (CBZ.cityEngineWear) CBZ.cityEngineWear(c, 1); let jerk = 0, v0 = 12; run(14, () => { jerk = Math.max(jerk, v0 - c.v); v0 = c.v; });
    ok("a motor that dies under way rolls out and is left there", c.abandoned === true && c.pos.z > 25 && jerk < 1.2, f(c.pos.z, 0) + " m, hardest frame " + f(jerk)); clear(); }
  // oil on the road
  const FH = CBZ.fuelHazards; if (FH) FH.clearFx();
  const slick = (kind) => { const c = put("Bison Vista", 0, 0); c._propParked = false; c.ai = true; c.v = 15; c.vz = 15; if (kind && FH) for (let z = -1; z < 3; z++) { const p = FH.spawnOilPuddle(0, z * 1.2, { radius: 1.6, startR: 1.6 }); if (p) p.slick = kind; } W.update(37.95, 0.2); const spun = !!(c._crash && c._crash.on), g = CBZ.cityCarSurfaceGrip(c).mul; clear(); if (FH) FH.clearFx(); return { spun, g }; };
  const dry = slick(null), oil = slick("oil"); ok("traffic on somebody's oil lets go of the road, on dry tarmac it does not", oil.spun && !dry.spun, "oil " + oil.spun + ", dry " + dry.spun); ok("and so do your tyres", oil.g < dry.g * 0.4, f(oil.g) + " against " + f(dry.g));
  /* A TRAIL OF PETROL BURNS LOW (page run 2026-12-22: a leaking car had left a wall of tan
     cotton wool as high as the shop). Every drop of it burned like a tanker's load. */
  if (FH) { FH.clearFx(); const all = []; CBZ.scene.traverse((o) => { if (o.userData && o.userData.fuelFx) all.push(o); }); for (const o of all) if (o.parent) o.parent.remove(o);
    const drops = 12; for (let i = 0; i < drops; i++) FH.spawnOilPuddle(i * 2.1, 40, { radius: 0.55, startR: 0.5 }); FH.igniteAt(0, 40, 0.5);
    let top = 0, fire = 0, wide = 0, most = 0, out = null; for (let i = 0; i < 60 * 40; i++) { FH.step(dt); let k = 0; CBZ.scene.traverse((o) => { if (!o.isSprite || !o.userData.fuelFx || o.material.opacity < 0.04) return; k++; top = Math.max(top, o.position.y + o.scale.y * 0.36); wide = Math.max(wide, o.scale.x); if (o.material.color.r > 0.9) fire = Math.max(fire, o.position.y + o.scale.y * 0.36); }); most = Math.max(most, k); if (!k && i > 60 && out == null && !FH.puddles.some((p) => p.lit)) { out = i * dt; break; } }
    ok("a burning trail is knee to chest high, not a wall as high as a shop", fire > 0.4 && fire < 1.6 && top < 2.8 && wide < 1.6, "flames " + f(fire) + " m, smoke " + f(top) + " m, widest puff " + f(wide) + " m"); ok("a thin film is burnt off in seconds, smoke and all", out != null && out < 14, out == null ? "still burning after 40 s" : f(out, 1) + " s"); ok("and it costs few pictures", most < drops * 6, most + " puffs for " + drops + " drops");
    FH.clearFx(); const big = FH.spawnOilPuddle(0, 40, { radius: 2.2, startR: 2.0 }); FH.igniteAt(0, 40, 0.5); let t2 = 0; for (let i = 0; i < 180; i++) { FH.step(dt); CBZ.scene.traverse((o) => { if (o.isSprite && o.userData.fuelFx && o.material.opacity > 0.04) t2 = Math.max(t2, o.position.y + o.scale.y * 0.36); }); } ok("a tanker's load still burns like one", !!big && t2 > 4, f(t2) + " m"); FH.clearFx(); }
  // a trail to it, lit at the far end
  const c = put("Bison Vista", 0, 0), q = put("Bison Rampart", 0, -5.7); go(q, 0, 21); run(0.8); W.scrap(q); c._propParked = false; c.vz = 6; c.v = 6; c.wreckT = 9; c._runaway = true; run(3, () => { if (FH) FH.step(dt); }); const trail = FH ? FH.puddles.filter((p) => p.slick === "fuel") : [];
  ok("a holed tank leaves a trail", trail.length > 1, trail.length + " puddles"); if (trail.length) { FH.igniteAt(trail[0].x, trail[0].z, 0.5); for (let i = 0; i < 60; i++) { FH.step(0.1); W.update(37.95, 0.1); } } ok("light the far end of it and the fire comes to the car", !!c._onFire && c._burnsOut === true, "on fire " + !!c._onFire); clear(); if (FH) FH.clearFx();
}

head("The people in it");
{
  const CP = CBZ.crashPhys, fare = (dv, w) => (CP ? CP.inside(dv, Object.assign({ belt: true, bag: false, rear: false, face: "front", near: false, intr: 0, rolls: 0, hole: false, u: 0.5 }, w)) : { harm: -1, word: "?", out: "?" });
  const a = fare(16, { bag: true }), b = fare(16, { belt: false }), c = fare(5, { belt: false }), s1 = fare(9, { face: "left", near: true, intr: 0.3 }), s2 = fare(9, { face: "left" });
  ok("35 mph into a wall, belt and bag: shaken; without: through the screen, badly hurt or dead", a.word === "shaken" && b.harm > 90 && b.out === "front", f(a.harm, 0) + ", " + f(b.harm, 0) + " " + b.out);
  ok("a bump in town hurts nobody", c.harm >= 0 && c.harm < 10, f(c.harm, 0)); ok("hit in the side, the one at that door has it worst", s1.harm > s2.harm * 2 && s2.harm >= 0, f(s1.harm, 0) + " against " + f(s2.harm, 0));

  // on real cars: people in the seats
  let kills = [], thrown = [], belts = 0; const Vec = THREE.Vector3;
  CBZ.hash01 = (x, z, salt) => (salt >= 960 && salt < 1040 ? (belts ? 0 : 0.99) : 0.5);
  CBZ.cityKillPed = (p, o, why) => { p.dead = true; p.hp = 0; kills.push([p.name, why]); }; CBZ.cityUnseat = (p) => { p._npcAttached = false; if (p.group.parent) p.group.parent.remove(p.group); CBZ.scene.add(p.group); };
  CBZ.ragdollOut = (p, car, o) => { thrown.push({ p, car, o, v: Math.hypot(o.vx, o.vz), inCar: p.inCar, held: p.controlled, world: !!p.group && p.group.parent === CBZ.scene, seen: !!p.group && p.group.visible }); return true; };
  const man = (car, slot, o) => { const S = CBZ.carSeats.seat(car, slot), p = Object.assign({ name: slot, hp: 100, maxHp: 100, dead: false, ko: 0, fear: 0, pos: new Vec(), group: new THREE.Group(), inCar: car, controlled: true, _npcAttached: true, _occCar: car }, o); car.group.add(p.group); const st = { slot, side: S.side, row: S.row, ped: p, blob: null }; p._occSeat = st; car.occ.seats.push(st); car.occ.rigs++; if (slot === "driver") { car.npcDriver = p; car._occOwnsDriver = true; } return p; };
  const full = (v, set) => { const c = put("Bison Vista", 0, 0), L = c.dims.length / 2; c._propParked = false; c.ai = true; c.occ = { hx: 3, hz: 4, seats: [], rigs: 0 }; const who = set(c); cols = [{ minX: -9, maxX: 9, minZ: L + 0.3, maxZ: L + 2 }]; go(c, 0, v); c._runaway = true; kills = []; thrown = []; run(0.5); return { c, who }; };
  belts = 1; let r = full(16, (c) => [man(c, "driver"), man(c, "shotgun")]);
  ok("both belted at 36 mph: nobody dies, nobody leaves the car", kills.length === 0 && thrown.length === 0 && r.who.every((p) => p.inCar === r.c), kills.length + " dead, " + thrown.length + " thrown, hp " + r.who.map((p) => f(p.hp, 0)).join(" ")); clear();
  belts = 0; r = full(16, (c) => [man(c, "driver"), man(c, "shotgun")]); const t = thrown[0];
  ok("neither belted: both go through the screen, at the speed the car had", thrown.length === 2 && thrown.every((q) => q.o.pane === "windshield" && q.v > 11 && q.v <= 16.5), thrown.length + " thrown" + (t ? ", " + f(t.v, 1) + " m/s, " + t.o.pane : ""));
  ok("let go by the car in every record, in the world, seen, and it knows which car he leaves", !!t && t.car === r.c && !t.inCar && !t.held && t.world && t.seen && !r.c.npcDriver && r.c.abandoned === true); clear();
  r = full(16, (c) => [man(c, "driver", { child: true }), man(c, "rearL"), man(c, "rearR")]); ok("never a child, whatever happened", !r.who[0].dead && r.who[0].hp >= 60 && !thrown.some((q) => q.p.child), "hp " + f(r.who[0].hp, 0)); clear();
  belts = 1; r = full(33, (c) => [man(c, "driver"), man(c, "shotgun")]); ok("74 mph is the end of the driver, belt or not, and he stays where he sat", r.who[0].dead && thrown.length === 0, kills.map((k) => k.join(": ")).join("; ")); clear();
  // over, and out
  { const c = put("Bison Frontier", 0, 0); c._propParked = false; c.ai = true; c.occ = { hx: 3, hz: 4, seats: [], rigs: 0 }; const who = [man(c, "driver"), man(c, "rearL")]; biome = "farmland"; go(c, 11, 0); c._runaway = true; run(12); const alive = who.filter((p) => !p.dead), over = c._crash && Math.abs(Math.sin(c._crash.a / 2)) > 0.4;
    ok("rolled over: whoever lives climbs out of it", over && alive.length > 0 && alive.every((p) => !p.inCar && !p.controlled) && !c.npcDriver && c.abandoned === true, alive.length + " alive, out " + alive.filter((p) => !p.inCar).length + ", over " + over); clear(); }
  { const c = put("Bison Vista", 0, 0); c._propParked = false; c.ai = true; c.occ = { hx: 3, hz: 4, seats: [], rigs: 0 }; const who = [man(c, "driver"), man(c, "shotgun"), man(c, "rearL")]; const sc = CBZ.CONFIG.CAR_COOKOFF_V2; CBZ.CONFIG.CAR_COOKOFF_V2 = true; CBZ.cityCarIgnite(c, false, { crash: true, fuse: 20, burnsOut: true }); run(4); CBZ.CONFIG.CAR_COOKOFF_V2 = sc;
    ok("a car on fire empties, the passengers too", who.every((p) => !p.inCar), who.map((p) => p.name + (p.inCar ? " inside" : " out")).join(", ")); clear(); }
  // you
  const P = CBZ.player, you = (sec) => { const c = put("Bison Vista", 0, 0), L = c.dims.length / 2; c._propParked = false; c.player = true; P.driving = true; P._vehicle = c; P.dead = false; P.pos = new Vec(); c.v = c.vz = 14; c._beltT = sec; cols = [{ minX: -9, maxX: 9, minZ: L + 0.3, maxZ: L + 2 }]; let hurt = 0, flung = 0; CBZ.cityHurtPlayer = (d) => { hurt += d; }; CBZ.ragdollOut = (p) => { if (p.isPlayer) flung++; return true; }; CBZ.cityExitVehicle = () => { P.driving = false; P._vehicle = null; c.player = false; }; run(0.6); P.driving = false; P._vehicle = null; c.player = false; clear(); return { hurt, flung }; };
  const strapped = you(20), loose = you(0); ok("you, at 31 mph, belted: shaken at worst", strapped.hurt < 25 && !strapped.flung, strapped.hurt + " hurt"); ok("jumped in and floored it: out through the screen", loose.flung === 1 && loose.hurt > strapped.hurt, loose.hurt + " hurt, thrown " + loose.flung);
  CBZ.hash01 = null; CBZ.ragdollOut = null; CBZ.cityKillPed = null;
}

head("what a crash shows for the first time was painted before it (core/fxwarm.js warmSets)");
{ const X = carWorld({ phone: true, files: ["src/systems/spatialgrid.js", "src/city/crashfx.js"] }), B = X.CBZ, T = X.THREE, SLOTS = ["map", "bumpMap", "normalMap", "roughnessMap", "emissiveMap", "alphaMap"]; let wall = [], warmed = new Set(), late = [], at = -1;
  Object.assign(B, { vehicleModeOn: () => true, vehicleInWorld: () => true, city: { arena: { root: B.scene, roads: [], ROAD: 9 }, note() {} }, floorAt: () => 0, cityPeds: [], cityCops: [], queryCollidersNear: (x, z, r, o) => { o.length = 0; for (const c of wall) o.push(c); return o; },
    warmStandIn: (m, a, k) => (k === "s" ? new T.Sprite(m) : new T.Mesh(new T.BufferGeometry(), m)) });
  const pics = (o, fn) => o.traverseVisible((q) => { for (const m of q.material ? (Array.isArray(q.material) ? q.material : [q.material]) : []) for (const s of SLOTS) if (m[s]) fn(m[s], (m.name || m.type) + "." + s + " " + ((m[s].image || {}).width || 0) + "px", m); });
  for (const s of B.warmSets || []) { let L = []; try { L = !s.ready || s.ready() ? s.make() : []; } catch (e) {} for (const o of [].concat(L || [])) if (o) pics(o, (t) => warmed.add(t)); }
  const c = X.make(X.models.find((m) => m.name === "Bison Vista")), L = c.dims.length / 2; c._propParked = true; c.vz = c.v = 15; c.wreckT = 9; wall = [{ minX: 0.1, maxX: 0.5, minZ: L + 1.3, maxZ: L + 1.7 }]; pics(B.scene, (t) => warmed.add(t));
  for (let i = 0; i < 150; i++) { B.now = i * 16.7; if (i === 90 && c._parts) B.cityCarIgnite(c, true); for (const o of [0.01, 37, 37.6]) X.update(o, dt); X.tick(dt); X.update(38, dt); if (at < 0 && c._crash && c._crash.n) at = i; pics(B.scene, (t, nm) => { if (!warmed.has(t)) { warmed.add(t); late.push("+" + (i - at) + " " + nm); } }); }
  ok("a pole at 34 mph, oil, water and then fire: not one picture painted while it happens", at > 0 && c._parts && c._parts.oil > 0 && late.length === 0, late.length + " late: " + late.slice(0, 9).join(", ")); }

console.log("\n" + (fails ? fails + " of " + n + " FAILED" : "OK " + n + " checks: cars crash like cars")); process.exit(fails ? 1 : 0);
