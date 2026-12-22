#!/usr/bin/env node
/* ============================================================
   tools/president-security-check.mjs — NO GUARD COMES FROM NOWHERE.

   OWNER (2026-12-22): "fixing random security spawn ins". This plays the
   President's day (and a hired guard's evening) on the real estate with the
   real protection.js, and logs every guard's every step: did he come into
   being where you could see or hear it, vanish, jump, or turn up behind your
   back where no legs could have taken him. tools/lib/security-world.mjs says
   what is real and what is a stand-in.

     node tools/president-security-check.mjs                 every scene; exit 1 on a fault
     node tools/president-security-check.mjs --from <ref>     protection.js as it was there (numbers only)
     --only a,b     --phone     --tall / --wide     -v (every event)     --json <file>
   ============================================================ */
import fs from "fs";
import { makeWorld } from "./lib/security-world.mjs";
const argv = process.argv.slice(2), has = (k) => argv.includes(k), val = (k) => (has(k) ? argv[argv.indexOf(k) + 1] : null), V = has("-v");
const only = val("--only") ? val("--only").split(",") : null, from = val("--from");
const phone = has("--phone") || has("--tall") || has("--wide"), aspect = has("--tall") ? 390 / 844 : has("--wide") ? 844 / 390 : null;
const opts = { from, device: phone ? "phone" : "desktop", aspect: aspect || undefined };
const t0 = Date.now();

// ---- the places
function places(W) {
  const C = W.CBZ, O = C.presidentOffice, rooms = C.presidentInteriorRooms(), ov = rooms.find((r) => r.key === "ovaloffice"), L = ov.landmarks, S = W.S, site = W.site;
  const step = (n, d) => { const q = S.doors[n]; return { x: q.x - q.nx * d, y: 0, z: q.z - q.nz * d }; };
  const desk = { x: L.presidentialDesk.x + ov.approach.nx * 1.4, y: ov.floorY, z: L.presidentialDesk.z + ov.approach.nz * 1.4 };
  return { O, ov, L, desk, front: { x: L.presidentialDesk.x - ov.approach.nx * 2.75, y: ov.floorY, z: L.presidentialDesk.z - ov.approach.nz * 2.75 }, wing: step("wing", 4.6), house: step("mansion", 5), gateIn: { x: S.gate.arch.x, y: 0, z: S.gate.arch.z - 4 }, gateOut: { x: S.gate.arch.x, y: 0, z: S.gate.arch.z + 6 }, lawn: { x: site.cx + 30, y: 0, z: site.cz + 40 }, street: { x: site.cx, y: 0, z: site.rect.maxZ + 60 }, gz: site.rect.maxZ, cx: site.cx };
}
const put = (W, q) => { W.P.pos.set(q.x, q.y || 0, q.z); };
const route = (W, A, a, b) => { const r = A.O.houseRoute(a, b); if (!r) throw new Error("no way " + JSON.stringify([a, b])); return r; };
function fresh(at, face, more) { const W = makeWorld(Object.assign({}, opts, more)), A = places(W); if (at) put(W, typeof at === "function" ? at(A) : at); if (face != null) W.look(face); W.look(W.CBZ.cam.yaw); return [W, A]; }
// sworn in at the desk: the curtain (state "title") is still up for the first frames, as in the game
function sworn(more) { const [W, A] = fresh((q) => q.desk, null, more); W.lookAt(A.front.x, A.front.z); W.seat.on = true; W.CBZ.game.state = "title"; W.run(0.6); W.CBZ.game.state = "playing"; W.logging = true; return [W, A]; }
const gun = (W, x, z) => { const p = W.CBZ.cityPostNpc(x, z, { job: "gunman", armed: true, weapon: "Pistol", allowVisibleSpawn: true }); p.controlled = true; p.state = "fight"; p.rampage = true; p.rage = W.PA; p._campaignTarget = true; return p; };
const shot = (W, p, by) => { p.dead = true; p.hp = 0; if (by) p._presByPlayer = true; };
const near = (W, r) => W.det().filter((q) => Math.hypot(q.pos.x - W.P.pos.x, q.pos.z - W.P.pos.z) + Math.abs(q.pos.y - W.P.pos.y) * 4 < r).length;

// ---- the scenes: each returns what it wants said besides the log
const SCENES = {
  /* he takes office at his desk, looks round the room */
  start() { const [W, A] = sworn(); W.run(4); for (let i = 0; i < 4; i++) W.turnTo(W.CBZ.cam.yaw + Math.PI / 2, 0.7); W.run(12); void A; return [W, { detail: W.det().length }]; },
  /* he leaves the Oval, goes down the stairs and out of the wing, turning round on the step */
  leave() { const [W, A] = sworn(); W.run(20); W.scene = "leave"; W.walk(route(W, A, W.P.pos, A.wing), 3); W.run(1); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); W.run(3); const at = W.until(45, () => near(W, 9) >= 4); return [W, { "together after": at == null ? "never" : at.toFixed(0) + " s", near9: near(W, 9) }]; },
  /* the grounds: across the lawn, and round on his heel three times */
  lawn() { const [W, A] = sworn(); W.run(6); put(W, A.wing); W.logging = false; W.run(70); W.logging = true; W.scene = "lawn"; W.walk([{ x: A.cx - 30, z: A.lawn.z - 30 }, A.lawn], 3); for (let i = 0; i < 3; i++) { W.run(1.2); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.3); } W.walk([A.house], 5.5); W.run(4); return [W, { near9: near(W, 9) }]; },
  /* out through the arch on foot, down the street, running, and turning round */
  gate() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, A.gateIn); W.run(75); W.logging = true; W.scene = "gate"; W.walk([A.gateOut, { x: A.cx + 3, z: A.gz + 30 }], 3); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); W.run(2); W.walk([{ x: A.cx + 3, z: A.gz + 60 }, { x: A.cx + 100, z: A.gz + 62 }, { x: A.cx + 152, z: A.gz + 62 }, { x: A.cx + 153, z: A.gz + 170 }], 7.5); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); const at = W.until(60, () => near(W, 10) >= 4); W.run(5); return [W, { "caught up after": at == null ? "never" : at.toFixed(0) + " s", near10: near(W, 10) }]; },
  /* a gunman in the street: a guard falls in front of him; the wait for the next man */
  fight() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, { x: A.cx, z: A.gz - 60 }); W.run(60); W.logging = true; W.scene = "fight"; const before = W.det().length; W.walk([{ x: A.cx, z: A.gz - 50 }], 2); const g = gun(W, A.cx + 3, A.gz - 28); W.run(5); const v = W.det().sort((a, b) => a.pos.distanceTo(g.pos) - b.pos.distanceTo(g.pos))[0]; W.lookAt(v.pos.x, v.pos.z); shot(W, v); W.run(3); g.dead = true; W.run(40); let t = null; const deadAt = W.T; for (let k = 0; k < 50 && t == null; k++) { W.turnTo(W.CBZ.cam.yaw + 0.9, 1.2); W.run(5); if (W.det().length >= before) t = W.T - deadAt; } W.until(150, () => near(W, 10) >= before - 1); W.run(6); return [W, { before, "man back on the books after": t == null ? "never" : t.toFixed(0) + " s", near10: near(W, 10) }]; },
  /* in by the front door of the house, upstairs to bed, and down again */
  indoors() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, { x: A.cx, z: A.house.z + 20 }); W.run(60); W.logging = true; W.scene = "indoors"; const bed = W.CBZ.presidentInteriorRooms().find((r) => r.key === "familysalon"), to = { x: bed.x, y: bed.floorY, z: bed.z }; W.walk([A.house], 3); W.walk(route(W, A, W.P.pos, to), 3); W.run(20); W.walk(route(W, A, W.P.pos, A.house), 3); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); const at = W.until(60, () => near(W, 9) >= 4); return [W, { "together after": at == null ? "never" : at.toFixed(0) + " s" }]; },
  /* the state car: into town, out of it, round the block, back in, home */
  motorcade() { const [W, A] = sworn(); W.run(4); W.logging = false; const C = W.CBZ; put(W, { x: A.cx + 6, z: W.site.cz - 2 }); W.run(50); W.lookAt(A.cx, W.site.cz - 5); W.run(8); W.logging = true; W.scene = "motorcade"; const M = C.motorcade; M._boardPlayer(); M.run({ principal: "player", to: { x: A.cx + 60, z: A.gz + 260 }, name: "town" }); W.lookAt(W.P.pos.x + 5, W.P.pos.z); const got = W.until(220, () => { const a = M.active(); return a && a.phase === "venue"; }); W.run(1); C.cityExitVehicle(); W.lookAt(W.P.pos.x + 10, W.P.pos.z + 3); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.4); const at = W.until(60, () => near(W, 10) >= 3); W.walk([{ x: W.P.pos.x + 25, z: W.P.pos.z + 3 }, { x: W.P.pos.x + 45, z: W.P.pos.z + 3 }], 3); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); W.run(4); return [W, { "arrived after": got == null ? "never" : got.toFixed(0) + " s", "guards round him after": at == null ? "never" : at.toFixed(0) + " s", near10: near(W, 10) }]; },
  /* his own car, alone and fast: 600 m, out, and they have to come */
  owncar() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, { x: A.cx + 4, z: A.gz - 40 }); W.run(60); const c = W.CBZ.cityMakeCar(A.cx + 5, A.gz - 34, 0); W.logging = true; W.scene = "owncar"; W.CBZ.cityEnterVehicle(c); W.drive.c = c; W.drive.pts = [{ x: A.cx + 4.5, z: A.gz + 50 }, { x: A.cx - 20, z: A.gz + 64 }, { x: A.cx - 280, z: A.gz + 64 }, { x: A.cx - 296, z: A.gz + 80 }, { x: A.cx - 296, z: A.gz + 250 }]; W.until(120, () => { W.look(c.heading + Math.PI); return !W.drive.pts; }); W.CBZ.cityExitVehicle(); W.run(2); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); const at = W.until(120, () => near(W, 12) >= 3); W.run(5); return [W, { "caught up after": at == null ? "never" : at.toFixed(0) + " s", near12: near(W, 12) }]; },
  /* a lockdown and a crowd at the gate while he watches from the lawn; then all clear */
  lockdown() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, { x: A.cx + 2, z: A.gz - 45 }); W.run(60); W.lookAt(A.cx, A.gz); W.logging = true; W.scene = "lockdown"; W.run(2); W.seat.lock = true; for (let k = 0; k < 8; k++) { W.lookAt(A.cx, A.gz); W.run(6); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.4); W.run(3); } const u = W.CBZ.protection._presidential().posts.filter((p) => p.ped && /lock/.test(p.id)).length; W.seat.lock = false; for (let k = 0; k < 6; k++) { W.lookAt(A.cx, A.gz); W.run(5); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.4); W.run(2); } return [W, { "extra men in the lane": u }]; },
  /* THE CROWD'S RULE (president_public.js tickProtest) breaks the gate when gateDefenseCount() says two or fewer men are alive. A calm crowd stands at
     the pen for the first five minutes of a term, nobody is hurt, and he is at his desk, then on the lawn, then in town: how long did the gate read as broken? */
  crowd() { const [W, A] = sworn({ pen: [-9, -5.5, -2, 2, 5.5, 9].map((x) => ({ x: -258 + x, z: -671, face: 0 })) }); W.scene = "crowd"; const C = W.CBZ, seen = {}; for (const p of C.cityPeds.slice()) C.cityUnpostNpc(p); C.citySpawnDraining = true; let broken = 0, n = 0, low = 99; const where = (w, sec, fn) => { seen[w] = 0; W.run(sec, (t) => { if (fn) fn(t); n++; const g = C.protection.gateDefenseCount(); if (g.total > 0 && g.alive <= 2) { broken += W.dt; seen[w] += W.dt; } low = Math.min(low, g.alive); }); }; W.logging = false; W.pen = true; where("at his desk while the city is still being peopled", 60); C.citySpawnDraining = false; where("at his desk", 60); put(W, { x: A.cx + 2, z: A.gz - 70 }); W.lookAt(A.cx, A.gz); where("on the lawn", 50); put(W, { x: A.cx, z: A.gz + 420 }); where("in town", 100); put(W, A.wing); where("home again", 30); const g = C.protection.gateDefenseCount(); if (broken > 0.01) bad++; const u = C.protection._presidential().posts.filter((p) => /gate/.test(p.id) && p.ped); u.slice(0, 2).forEach((p) => shot(W, p.ped)); W.run(1); const g2 = C.protection.gateDefenseCount(); return [W, { "the gate read as broken for": broken.toFixed(0) + " s of 300" + (broken ? " (" + Object.entries(seen).filter(([, v]) => v > 0.1).map(([k, v]) => k + " " + v.toFixed(0) + " s").join("; ") + ")" : ""), "fewest alive": low, "at the end": g.total + " posts, " + g.alive + " alive" + (g.onPost != null ? ", " + g.onPost + " on post, " + g.coming + " coming" : ""), "two shot": g2.alive + " alive of " + g2.total }]; },
  /* you drive up to the Mansion as anybody: the gate is manned before you can see it */
  approach() { const [W, A] = fresh({ x: -258, y: 0, z: -200 }); W.CBZ.game.state = "playing"; W.look(0); W.logging = true; W.scene = "approach"; const c = W.CBZ.cityMakeCar(A.cx + 5, A.gz + 400, Math.PI); W.CBZ.cityEnterVehicle(c); W.drive.c = c; W.drive.want = 25; W.drive.pts = [{ x: A.cx - 4, z: A.gz + 380 }, { x: A.cx - 4, z: A.gz + 25 }]; W.until(60, () => { W.lookAt(A.cx, A.gz - 60); return !W.drive.pts; }); const man = W.CBZ.protection._presidential().posts.filter((p) => p.ped).length; W.run(6); return [W, { "men at their posts when he pulls up": man }]; },
  /* not the President: two hired guards, a walk, a run, a car, one shot, one let go */
  hired() { const [W, A] = fresh({ x: -240, y: 0, z: -520 }); const C = W.CBZ; C.game.state = "playing"; W.look(Math.PI / 2); W.run(1); W.logging = true; W.scene = "hired"; C.protection.hire(1); C.protection.hire(1); const men = () => { const d = C.protection.details().find((q) => q.principal.kind === "player"); return d ? d.memberPedRefs.filter((q) => q && !q.dead) : []; }; const nr = (r) => men().filter((q) => Math.hypot(q.pos.x - W.P.pos.x, q.pos.z - W.P.pos.z) < r).length; for (let k = 0; k < 6; k++) { W.turnTo(W.CBZ.cam.yaw + 1.3, 0.8); W.run(1.5); } const at = W.until(120, () => nr(8) >= 2); W.walk([{ x: -200, z: -518 }, { x: -120, z: -516 }], 7); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); W.run(12); const c = C.cityMakeCar(-112, -512, Math.PI / 2); C.cityEnterVehicle(c); W.drive.c = c; W.drive.pts = [{ x: 30, z: -512 }, { x: 45, z: -500 }, { x: 45, z: -330 }]; W.until(80, () => { W.look(c.heading + Math.PI); return !W.drive.pts; }); C.cityExitVehicle(); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.35); const at2 = W.until(150, () => nr(12) >= 2); const v = men()[0]; if (v) { W.lookAt(v.pos.x, v.pos.z); shot(W, v); } for (let k = 0; k < 40; k++) { W.turnTo(W.CBZ.cam.yaw + 1.1, 0.8); W.run(3.2); } const d = C.protection.details().find((q) => q.principal.kind === "player"); if (d && men()[0]) { const q = men()[0]; W.lookAt(q.pos.x, q.pos.z); C.protection.dropMember(d, q); W.run(2); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.3); W.run(1.5); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.3); W.run(20); } return [W, { "hired men with you after": at == null ? "never" : at.toFixed(0) + " s", "after your drive": at2 == null ? "never" : at2.toFixed(0) + " s" }]; },
  /* the seat is lost in the street: the Service goes home */
  dismissed() { const [W, A] = sworn(); W.run(4); W.logging = false; put(W, { x: A.cx, z: A.gz - 50 }); W.run(60); W.logging = true; W.scene = "dismissed"; const q = W.det()[1]; if (q) W.lookAt(q.pos.x, q.pos.z); W.run(1); W.seat.on = false; W.run(1.5); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.3); W.run(1.2); W.turnTo(W.CBZ.cam.yaw + Math.PI, 0.3); W.run(25); return [W, {}]; },
};

const rows = [], total = { popIn: 0, popOut: 0, jump: 0, near: 0, behind: 0 }, all = [];
let cpu = 0, frames = 0, bad = 0, carried = 0;
for (const k of Object.keys(SCENES)) {
  if (only && !only.includes(k)) continue;
  const s0 = Date.now(); let r = null;
  try { r = SCENES[k](); } catch (e) { console.log("  FAIL " + k + ": " + e.stack.split("\n").slice(0, 4).join(" < ")); bad++; continue; }
  const [W, say] = r, c = W.counts(); carried += W.teleports;
  for (const q in c) total[q] += c[q];
  cpu += W.cpu; frames += W.frames; all.push(...W.events.map((e) => Object.assign({ play: k }, e)));
  rows.push([k, c, say, W]);
  console.log(k.padEnd(10) + " in view: +" + c.popIn + " -" + c.popOut + "  jumps " + c.jump + "  beside you " + c.near + "  behind your back " + c.behind + "  moved unseen " + W.teleports + "   " + Object.entries(say).map(([a, b]) => a + " " + b).join(", ") + "   (" + (W.T).toFixed(0) + " s of play, " + ((Date.now() - s0) / 1000).toFixed(0) + " s, " + (W.cpu / W.frames).toFixed(2) + " ms a frame)");
  if (V) { for (const e of W.events) console.log("     " + e.t.toFixed(1).padStart(6) + " " + e.kind.padEnd(7) + (e.who + ", " + e.role).padEnd(32) + (e.m ? e.m + " m " : "") + e.why + "  (" + e.d + " m off, at " + e.at.join(",") + (e.from ? " from " + e.from.join(",") : "") + ")"); for (const q of W.said) console.log("     " + q.t.toFixed(1).padStart(6) + " says " + q.who + ": " + q.line); }
  if (W.errors.length) { console.log("     threw: " + W.errors.slice(0, 4).join("\n            ")); bad++; }
}
const n = Object.values(total).reduce((a, b) => a + b, 0);
if (val("--json")) fs.writeFileSync(val("--json"), JSON.stringify({ from: from || "tree", device: opts.device, total, events: all }, null, 1));
console.log("PRES-SECURITY" + (from ? " (" + from + ")" : "") + (phone ? " phone" + (has("--tall") ? " tall" : has("--wide") ? " wide" : "") : "") + ": " + (n || bad ? "FAIL " : "OK ") + "appeared in view " + total.popIn + ", vanished in view " + total.popOut + ", jumped " + total.jump + ", minted or gone beside you " + total.near + ", moved or gone behind your back " + total.behind + ", carried somewhere unseen " + carried + "; " + (cpu / Math.max(1, frames)).toFixed(2) + " ms a frame; " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
process.exit(!from && (n || bad) ? 1 : 0);
