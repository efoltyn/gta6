#!/usr/bin/env node
/* tools/rescue-check.mjs: YOU ARE SHOT AND YOURS COME FOR YOU, IN THE REAL PAGE, WITHOUT A BROWSER.

   Boots index.html in plain Node (tools/lib/page-node.mjs) on a slice of the city round the hospital and plays city/rescue.js:
     light    a graze: somebody of yours ties it off, and nobody is carried anywhere
     near     friends with nothing to hide, round the corner from the hospital: over his shoulder, through the door, on a bed, a
              doctor, healed, billed
     car      the same a few streets away: one drives, one carries you, you are on the back seat, and out again at the hospital
     gang     your crew, next to the hospital: never there. To their own place (here the flat of the doctor who asks nothing),
              on a bed, he sees to you and is paid in cash; the stars you have are still yours
     hideout  the same with a hideout of your own: on a mattress in it, and he comes in at the door
     down     you ask to be put down half way: he puts you down and does not grab you again
     carrier  the one who carries you is shot: you live through the fall, and the next one picks you up
     nobody   nobody of yours is near: nothing comes out of thin air
   and through all of it: your feet are never under the floor, you never jump, nobody throws.
   Heavy (a boot is some minutes of processor time): alone on the machine.
     node --max-old-space-size=3000 tools/rescue-check.mjs [-v] [--only light,near,car,gang,hideout,down,carrier,nobody] */
import { bootCity } from "./lib/page-node.mjs";
const argv = process.argv.slice(2), V = argv.includes("-v"), oi = argv.indexOf("--only"), only = oi >= 0 ? argv[oi + 1].split(",") : null;
let fails = 0, passes = 0; const t0 = Date.now();
const ok = (c, m) => { if (c) { passes++; console.log("  ok   " + m); } else { fails++; console.log("  FAIL " + m); } }, note = (s) => { if (V) console.log("       " + s); };
const W = await bootCity({ search: "?slice=0,-620,110&seed=90210", hz: 20 }), C = W.CBZ;
await W.settle(0.2); if (C.setMode) C.setMode("city"); if (C.game.state !== "playing" && C.startRun) C.startRun();
for (let i = 0; i < 400 && C.game.state !== "playing"; i++) await W.settle(0.05);
W.sb.requestAnimationFrame = W.sb.window.requestAnimationFrame = () => 0;
// (the big map paints itself a little a frame, by a clock that stands still here: it took more than half of the time)
if (C.city && C.city.arena) C.city.arena.mapTerrain = null;
const P = C.player, R = C.cityRescue, VT = C.vitals, f1 = (x) => (+x).toFixed(1);
const RUN = (sec, each) => { const n = Math.round(sec * 20); for (let i = 0; i < n; i++) { C.stepSim(0.05); W.frame(0.05); if (each && each(i * 0.05) === false) return i * 0.05; } return sec; };
RUN(1); console.log("booted in " + Math.round((Date.now() - t0) / 1000) + " s, state " + C.game.state);
const H = C.cityHospitalFor(P.pos.x, P.pos.z); if (!H) { console.log("FAIL no hospital in the slice"); process.exit(1); }
const put = (x, z) => { P.pos.set(x, C.floorAt(x, z), z); C.playerChar.group.position.copy(P.pos); P.vx = P.vz = P.vy = 0; };
const street = (d) => { for (let r = d; r < d + 60; r += 6) for (let k = 0; k < 24; k++) { const x = H.step.x + Math.sin(k * 0.262) * r, z = H.step.z + Math.cos(k * 0.262) * r; if (!C.cityNav.indoorLotAt(x, z) && Math.abs(C.floorAt(x, z) - 0.15) < 0.25 && C.airLandable && !C.collidersNear?.length) return { x, z }; } return { x: H.step.x + d, z: H.step.z }; };
// three of yours: friends with nothing to hide, until the crew's own cases make a gang of them
const gang = C.cityPeds.filter((p) => p && !p.dead && !p.vendor && !p.child && p.kind === "civilian" && !p.inCar && !p._propSeat && p.pos.y < 1).slice(0, 3); for (const p of gang) p.companion = true;
// (the crews across the street are somebody else's check: at war with one of them you are shot again on the way)
const peace = () => { for (const G of C.cityGangs || []) if (!G.isPlayer && G.id !== "player") { G.absorbed = true; G.recruitPool = 0; G.bench = []; } for (const p of C.cityPeds) if (p && !p.dead && p.gang && p.gang !== "player") C.cityKillPed(p, {}); if (C.cityWantedReset) C.cityWantedReset(); };
const crew = () => { peace(); if (C.cityPlayerGangEnsure) C.cityPlayerGangEnsure(); for (const p of gang) if (!p.dead && !p.gang) C.cityRecruit(p); return gang.some((p) => p.gang); };
const bring = (x, z, n) => gang.forEach((p, i) => { if (p.dead) return; const q = i < n ? { x: x + 5 + i * 2, z: z + 3 } : { x: x + 400, z: z + 400 }; p.pos.set(q.x, C.floorAt(q.x, q.z), q.z); if (p.target && p.target.set) p.target.set(q.x, 0, q.z); });
const shoot = (bad) => { P.hp = bad ? 60 : 100; VT.wound(P, { zone: bad ? "abdomen" : "forearm_l", kind: "bullet", cal: bad ? 1.1 : 0.5, critical: !!bad }); if (bad) VT.wound(P, { zone: "abdomen", kind: "bullet", cal: 0.5 }); };
function play(sec, stop) {
  const seen = []; let of = null, kind = null, far = 1e9, under = 0, jump = 0, last = null, end = null, stood = 0, sx = 0, sz = 0;
  // he stands still with you on his shoulder: where to, along which way, and what is in front of him
  const still = (j) => { const q = j.lead.pos; if (j.st !== "haul" || !j.S || j.S.phase !== "hold" || Math.hypot(q.x - sx, q.z - sz) > 0.5) { stood = 0; sx = q.x; sz = q.z; return; } if ((stood += 0.05) < 4 || stood > 4.06) return;
    const a = []; C.queryCollidersNear(q.x, q.z, 1.6, a); note("STANDS at " + f1(q.x) + "," + f1(q.y) + "," + f1(q.z) + " to " + f1(j.to.x) + "," + f1(j.to.z) + " stuck " + f1(j.stuck || 0) + " way " + (j.way && j.way.pts ? j.way.i + " of " + j.way.pts.map((e) => f1(e.x) + "," + f1(e.z)).join(" ") : "none") + " beside " + a.map((c) => [c.minX, c.maxX, c.minZ, c.maxZ].map(f1).join(",") + (c.doorLeaf ? " leaf" : "")).join(" | ").slice(0, 400)); };
  RUN(sec, (t) => { const j = R.job(), s = j ? j.st : "-"; if (seen[seen.length - 1] !== s) { seen.push(s); note(f1(t) + " " + s + " " + (j && j.lead ? j.lead.name + " " + f1(j.lead.pos.x) + "," + f1(j.lead.pos.z) : "") + " me " + f1(P.pos.x) + "," + f1(P.pos.y) + "," + f1(P.pos.z) + " " + VT.state(P) + " hp " + Math.round(P.hp) + (j && j.car ? " car " + f1(j.car.v || 0) : "") + (j ? "" : " " + R.stats.last)); }
    if (j && j.H) { of = j.H.of || (j.H.here ? "here" : "hospital"); if (j.bed) kind = j.bed.kind; if (j.S || j.st === "drive" || j.st === "doctor") far = Math.min(far, Math.hypot(P.pos.x - H.door.x, P.pos.z - H.door.z)); }
    if (V && j && j.st === "drive" && (j.t % 5) < 0.045 && j.car) { const k = j.car; note("  " + (k.model && k.model.name) + " at " + f1(k.pos.x) + "," + f1(k.pos.z) + " facing " + f1(k.heading || 0) + ", " + f1(k.v || 0) + " m/s, to " + f1(j.goal.x) + "," + f1(j.goal.z) + " lost " + j.lost); }
    if (V && j && j.st === "board" && Math.abs((j.t % 4) - 2) < 0.026 && j.driver) { const d = j.driver, k = j.car; note("  the driver " + d.name + " at " + f1(d.pos.x) + "," + f1(d.pos.z) + " " + d.state + (d._cbzArc ? " on his way in: " + d._cbzArc.phase : "") + (d._cbzSeat ? " seated " + d._cbzSeat.id : "") + ", car " + f1(k.pos.x) + "," + f1(k.pos.z) + " facing " + f1(k.heading || 0)); }
    if (V && j && j.lead) still(j);
    under = Math.min(under, P.pos.y - C.floorAt(P.pos.x, P.pos.z, P.pos.y + 1)); if (last && !P._vehicle) { const d = Math.hypot(P.pos.x - last[0], P.pos.z - last[1]); if (d > jump) jump = d; } last = P._vehicle ? null : [P.pos.x, P.pos.z];
    if (P.dead) { end = "dead"; return false; } if (stop && stop(j, t)) { end = "stop"; return false; } if (!j && seen.length > 1) { end = R.stats.last; return false; } });
  return { seen, of, kind, far, under, jump, end, has: (s) => seen.includes(s) };
}
const part = (name, fn) => { if (only && !only.includes(name)) return; console.log("\n" + name + "  (" + Math.round((Date.now() - t0) / 1000) + " s)"); if (R.job()) R.stop(); if (P._vehicle) C.cityVehicleGetOut(); RUN(2); C.cityPlayerMended(); R._quiet(0); fn(); };
const clean = (r, n) => { ok(!P.dead && r.end !== "dead", n + ": you live"); ok(r.under > -0.35, n + ": never under the floor (" + r.under.toFixed(2) + " m)"); ok(r.jump < 2.2, n + ": you do not jump (" + r.jump.toFixed(2) + " m in a frame)"); };
const ai = argv.indexOf("--at"), near = ai >= 0 ? (([x, z]) => ({ x, z }))(argv[ai + 1].split(",").map(Number)) : street(34), far = street(95);      // (--at x,z: be hit there)

part("nobody", () => { put(far.x, far.z); bring(far.x, far.z, 0); shoot(false); const r = play(6); ok(!r.has("come"), "nobody of yours near, nobody comes"); });
part("light", () => { put(near.x, near.z); bring(near.x, near.z, 2); shoot(false); const r = play(40); ok(r.has("tend") && !r.has("haul"), "tied off, not carried (" + r.seen.join(" ") + ")"); clean(r, "light"); });
part("near", () => { put(near.x, near.z); bring(near.x, near.z, 1); const m0 = R.stats.treated; shoot(true); const r = play(110); ok(r.has("haul") && r.has("bed") && r.has("doctor"), "carried in, laid on a bed, a doctor (" + r.seen.join(" ") + ")"); ok(R.stats.treated === m0 + 1 && P.hp >= (P.maxHp || 200) * 0.95, "healed (" + Math.round(P.hp) + " hp, " + r.end + ")"); clean(r, "near"); });
part("car", () => { put(far.x, far.z); bring(far.x, far.z, 3); const m0 = R.stats.treated; shoot(true); const r = play(200); ok(r.has("drive") && r.has("bed"), "driven, and in a bed at the end (" + r.seen.join(" ") + ")"); ok(R.stats.treated === m0 + 1, "treated (" + r.end + ")"); clean(r, "car"); });
const quack = (r, n, m0) => { ok(r.has("haul") && r.has("bed") && r.has("doctor"), n + ": on a bed, and a doctor (" + r.seen.join(" ") + ")"); ok(R.stats.treated === m0 + 1 && P.hp > (P.maxHp || 200) * 0.9, n + ": patched up (" + Math.round(P.hp) + " hp, " + r.end + ")"); ok(r.far > 12, n + ": nobody went near the hospital (" + f1(r.far) + " m)"); };
part("gang", () => { ok(crew(), "they are a gang now"); put(near.x, near.z); bring(near.x, near.z, 3); C.game.cash = 2600; C.game.wanted = 2; C.game.heat = Math.max(C.game.heat || 0, 200); const m0 = R.stats.treated; shoot(true); const r = play(200); quack(r, "gang", m0); ok(C.game.cash === 600, "he took two thousand in cash (" + C.game.cash + " left)"); ok(r.of === "doc" || r.of === "his", "to a place of theirs (" + r.of + ")"); clean(r, "gang"); C.game.wanted = 0; C.game.heat = 0; });
part("hideout", () => {
  ok(crew(), "they are a gang now"); const l = (C.city.arena.abandonedLots || []).map((q) => [q, Math.hypot(q.cx - H.step.x, q.cz - H.step.z)]).sort((a, b) => a[1] - b[1])[0][0]; C.cityPlayerGangClaimTurf(l.cx, l.cz);
  const s = C.cityLotStep(l), at = { x: s.x + s.out.x * 9, z: s.z + s.out.z * 9 }; put(at.x, at.z); bring(at.x, at.z, 2); RUN(4);
  // (the block is yours now and pays you while you lie there: three hundred on you until he is done, and then the least you had)
  let low = 1e9, on = true; C.onUpdate(1, () => { if (!on) return; if (R.job()) C.game.cash = 300; else if (low < 1e9 || C.game.cash < 300) low = Math.min(low, C.game.cash); }); C.game.cash = 300; const m0 = R.stats.treated; shoot(true); const r = play(200); quack(r, "hideout", m0); ok(r.of === "crew" && r.kind === "mattress", "in your own hideout, on a mattress (" + r.of + ", " + r.kind + ")"); on = false; low = Math.min(low, C.game.cash); ok(low < 100, "you had three hundred, and one of yours paid the rest (" + low + " left)"); clean(r, "hideout");
});
part("down", () => { put(near.x, near.z); bring(near.x, near.z, 1); shoot(true); const a = play(60, (j, t) => j && j.S && j.S.phase === "hold"); ok(a.end === "stop", "he has you on his shoulder"); R.stop(); const r = play(8); ok(!r.has("come") && !r.has("lift"), "put down, and left alone (" + r.seen.join(" ") + ")"); clean(r, "down"); });
part("carrier", () => { put(near.x, near.z); bring(near.x, near.z, 2); C.game.cash = 20000;      /* (who is not paid goes home: city/careers.js) */ shoot(true); const a = play(60, (j) => j && j.S && j.S.phase === "hold"), who = R.job() && R.job().lead; ok(a.end === "stop" && !!who, "he has you on his shoulder"); if (!who) return; C.cityKillPed(who, { fromX: who.pos.x + 9, fromZ: who.pos.z, byPlayer: false, force: 3 }, "drive-by"); const r = play(110);      /* (not by you: who sees you kill one of them is no friend of yours any more) */ ok(r.seen.some((s) => s === "come" || s === "lift") && !P.dead, "the next one takes over (" + r.seen.join(" ") + ")"); clean(r, "carrier"); });
const E = (W.errors || []).filter((e) => /rescue/i.test(String((e && e.stack) || e))); ok(!E.length, "nothing threw" + (E.length ? ": " + String(E[0]).slice(0, 200) : ""));
console.log("\n" + passes + " ok, " + fails + " failed, " + Math.round((Date.now() - t0) / 1000) + " s"); process.exit(fails ? 1 : 0);
