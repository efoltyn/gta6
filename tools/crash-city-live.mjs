#!/usr/bin/env node
/* tools/crash-city-live.mjs — CRASHES IN THE REAL CITY, no browser.

   Boots the whole game in Node (tools/lib/city-node.mjs) and
     traffic   lets it drive by itself for a while: it must go on driving, not
               pile up, and the frame's crash share must stay small
     ram       a stolen car into a car standing in the street: both move as they
               should, the parts and the people follow
     pile      a truck into a queue
   Slow and heavy: ONE at a time (pgrep -fl city-node first).
   Usage: node --max-old-space-size=4096 tools/crash-city-live.mjs [seconds of traffic, default 60] */
import { loadGame, startRun } from "./lib/city-node.mjs";
const SEC = +(process.argv[2] || 60), t0 = Date.now(); let fails = 0;
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s ", ...a), ok = (c, n, i) => { if (!c) fails++; say((c ? "ok   " : "FAIL ") + n + (i != null ? "  (" + i + ")" : "")); };
const W = loadGame({ frontier: process.env.FRONTIER === "1", search: "seed=90210", device: process.env.DEVICE || "desktop" }), C = W.CBZ; console.log = W.print;
const errs = () => { const m = {}; for (const x of W.errors.concat(W.loadErrors.map(String))) if (!/no network|Failed to parse URL/.test(x)) { const k = String(x).split("\n").slice(0, 3).join(" | ").slice(0, 260); m[k] = (m[k] || 0) + 1; } return m; };
let played = 0; C.onUpdate(0.001, (dt) => { played += dt; });
const sim = async (sec, each) => { const from = played; while (played - from < sec) { await W.play(1); if (each && each(played - from) === false) break; } };
await startRun(W); await W.play(12); C.renderer.render = () => {}; await sim(3);
const P = C.player, cars = () => C.cityCars || []; say("the city is up,", cars().length, "cars", JSON.stringify(errs()).slice(0, 300));

// ---- it drives by itself
{
  const seen = new Set(), hard = new Map(); let maxOn = 0, moving = 0, n = 0;
  await sim(SEC, () => { let on = 0, mv = 0; for (const c of cars()) { if (c.ai && c.v > 2) mv++; const K = c._crash; if (K && K.on) { on++; if (!K.still) seen.add(c); if ((K.hard || 0) > 4) hard.set(c, Math.max(hard.get(c) || 0, K.hard)); } } maxOn = Math.max(maxOn, on); moving += mv; n++; });
  const left = [...seen].filter((c) => c.abandoned).length;
  say("traffic:", (moving / n).toFixed(1), "cars moving on average,", seen.size, "touched something,", hard.size, "hard,", left, "given up; at most", maxOn, "at once");
  ok(moving / n > 2, "traffic: it goes on driving"); ok(hard.size <= Math.max(3, SEC / 12), "traffic: it does not crash into everything", hard.size + " hard hits in " + SEC + " s"); ok(maxOn < 9, "traffic: no pile-up", maxOn + " at once");
}
// ---- you, a stolen car, somebody in the way
// (somebody with a clear run-up behind him: nothing solid and no other car in the lane for `back` metres)
const near = [], clear = (c, back) => { const s = Math.sin(c.heading), k = Math.cos(c.heading); for (let d = 4; d <= back; d += 1.5) { const x = c.pos.x - s * d, z = c.pos.z - k * d; if (C.queryCollidersNear(x, z, 1.7, near).some((q) => !(q.y0 > 2.5) && !(q.y1 < 0.3) && !(x < q.minX - 1.7 || x > q.maxX + 1.7 || z < q.minZ - 1.7 || z > q.maxZ + 1.7))) return false; if (cars().some((o) => o !== c && o.pos && !o.dead && Math.hypot(o.pos.x - x, o.pos.z - z) < 3.4)) return false; } return true; };
const free = (back) => cars().find((c) => c.ai && c.road && !c.dead && !c.turning && !(c._crash && c._crash.on) && c.occ && c.occ.seats.length && !c._crewIn && c._bk !== "semi" && Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z) < 260 && clear(c, back));
{
  let v = null; await sim(30, () => !(v = free(19))); if (!v) ok(false, "ram: no car to hit"); else {
    C.cityWakeCar && C.cityWakeCar(v); const h = v.heading, s = Math.sin(h), k = Math.cos(h), mine = C.cityMakeCar(v.pos.x - s * 14, v.pos.z - k * 14, h, false, C.cityEcon.CARS.find((m) => m.name === "Bison Rampart"), 0.2);
    mine.ai = false; P.pos.x = mine.pos.x + 2; P.pos.z = mine.pos.z; if (P.group) P.group.position.copy(P.pos); await sim(0.3); C.cityEnterVehicle(mine, { instant: true }); await sim(0.5); mine._beltT = 20;
    v.v = 0; v.baseV = 0.01; mine.heading = h; mine.v = 22; mine.vx = s * 22; mine.vz = k * 22; const hp0 = P.hp, z0 = { x: v.pos.x, z: v.pos.z }; let jump = 0, px = v.pos.x, pz = v.pos.z, hit = false;
    await sim(5, () => { jump = Math.max(jump, Math.hypot(v.pos.x - px, v.pos.z - pz)); px = v.pos.x; pz = v.pos.z; if (v._crash) hit = true; });
    ok(P.driving !== undefined && hit, "ram: 49 mph into a standing car", "you drove " + (P._vehicle === mine)); const Q = v._parts || {};
    ok(Math.hypot(v.pos.x - z0.x, v.pos.z - z0.z) > 4 && jump < 1.2, "ram: it is shoved up the road, without a jump", Math.hypot(v.pos.x - z0.x, v.pos.z - z0.z).toFixed(1) + " m, " + jump.toFixed(2) + " m in the hardest frame");
    ok((mine._parts && (mine._parts.lamps & 3)) || (Q.lamps & 12), "ram: lamps out where they met", "mine " + (mine._parts && mine._parts.lamps) + ", his " + Q.lamps); say("     motor", Math.round(mine.engineHp), "you", Math.round(hp0), "->", Math.round(P.hp), "his doors", JSON.stringify(Q.doors), "leaks", Q.cool, Q.fuel, "drive", JSON.stringify(C.carDrive(mine), (a, b) => (typeof b === "number" ? +b.toFixed(3) : b)));
    await sim(6); say("     the people in it:", v.occ.seats.map((q) => q.slot + (q.gone ? " out" : q.ped ? (q.ped.dead ? " dead" : " hp " + Math.round(q.ped.hp)) : " inside")).join(", "), "abandoned", !!v.abandoned);
    if (P.driving) C.cityExitVehicle(); await sim(1);
  }
}
// ---- 27 tonnes into a queue
{
  let v = null; await sim(30, () => !(v = free(31))); if (v) { const h = v.heading, s = Math.sin(h), k = Math.cos(h), M = C.cityEcon.CARS, q = [v]; for (let i = 1; i < 4; i++) { const c = C.cityMakeCar(v.pos.x + s * 6.5 * i, v.pos.z + k * 6.5 * i, h, false, M[i], 0.3); c.ai = false; c._propParked = true; q.push(c); } v.v = 0; v.baseV = 0.01;
    const semi = C.cityMakeCar(v.pos.x - s * 22, v.pos.z - k * 22, h, false, { name: "Tractor", body: "semi", detailStyle: "semi", s: 1, color: 0x8c1f22, value: 90000 }, 0.3); semi.ai = false; semi.abandoned = true; semi._runaway = true; semi.v = 17; semi.vx = s * 17; semi.vz = k * 17; semi.wreckT = 9; const at = q.map((c) => [c.pos.x, c.pos.z]); P.pos.x = v.pos.x + k * 9; P.pos.z = v.pos.z - s * 9;
    await sim(6); const d = q.map((c, i) => Math.hypot(c.pos.x - at[i][0], c.pos.z - at[i][1])); say("     truck weighs", Math.round(C.carKg(semi)), "kg; the queue moved", d.map((x) => x.toFixed(1)).join(", "), "m; crushed", q.map((c) => (c._crash ? (c._crash.front + c._crash.rear).toFixed(2) : "0")).join(", "));
    ok(d[0] > 3 && d[1] > 1 && q.every((c) => isFinite(c.pos.x)), "pile: the whole queue goes, the first the furthest crushed"); } else ok(false, "pile: no car"); }
ok(!Object.keys(errs()).length, "nothing threw", JSON.stringify(errs()).slice(0, 1200));
console.log("\n  " + (fails ? fails + " FAILED" : "all of it holds") + "   (" + ((Date.now() - t0) / 60000).toFixed(1) + " min, " + (process.memoryUsage().rss / 1e6 | 0) + " MB)"); process.exit(fails ? 1 : 0);
