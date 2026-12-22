#!/usr/bin/env node
/* tools/militants-live.mjs: THE KITES AT HOME, IN THE REAL PAGE, WITHOUT A BROWSER.

   Boots index.html in plain Node (tools/lib/page-node.mjs) on a slice of the
   desert round one camp and lets it run: their real bodies, posts, seats and
   cots, the real peds' brain, the real clock. Asks:
     day      every man is where his day puts him, upright, awake or asleep
     shift    the hour turns and they WALK to the next place: nobody jumps,
              everybody arrives, nobody is left standing on a cot
     words    you come up on foot: seen, warned, shot at
     fight    they fire at you from behind something; the leash holds
     down     you are gone; they go back to it
     block    the checkpoint, its trucks and crews, the toll
     chase    you cut across the sand: who follows, who is stuck, who shoots
   Heavy (a few minutes, one city's worth of memory): alone on the machine.
     node --max-old-space-size=3000 tools/militants-live.mjs [-v] [--camp west] [--phone] [--only day,shift,...] */
import { bootCity } from "./lib/page-node.mjs";
const argv = process.argv.slice(2), V = argv.includes("-v"), val = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const only = val("--only", null), PHONE = argv.includes("--phone"), want = val("--camp", "west");
const SITE = { west: [3909, 1359], south: [6369, 3879], east: [6620, 2259] }[want];
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log("  ok   " + m); } else { fails++; console.log("  FAIL " + m); } }, note = (s) => { if (V) console.log("       " + s); };
const t0 = Date.now(), lap = () => Math.round((Date.now() - t0) / 1000) + " s";
const W = await bootCity({ search: "?slice=" + SITE[0] + "," + SITE[1] + ",320&seed=90210" + (PHONE ? "&device=phone" : ""), hz: 20 });
const C = W.CBZ;
// (what a fence of the airport costs at load: it moves every matrix of the city, airport_kit.js; timed, and spared here)
const AK = C.airfieldParts || {}, fence = { n: 0, ms: 0 }; if (AK.fence) { const f = AK.fence; AK.fence = function (parent) { const t = Date.now(), L = [parent, parent && parent.parent].filter(Boolean); L.forEach((o) => { o.updateMatrixWorld = function () { this.updateWorldMatrix(true, false); }; }); try { return f.apply(this, arguments); } finally { L.forEach((o) => { delete o.updateMatrixWorld; }); fence.n++; fence.ms += Date.now() - t; } }; }
// the world is stepped, nothing is drawn (president-visit-check.mjs does the same)
const RUN = (sec, each) => { const n = Math.round(sec * 20); for (let i = 0; i < n; i++) { C.stepSim(0.05); W.frame(0.05); if (each && each(i * 0.05) === false) return; } };
// there is no <script> here: the loader of the army's units (the technical's gun) reads the disk
{ const fs = await import("node:fs"), vm = await import("node:vm"), src = (r) => fs.readFileSync(new URL("../src/" + r, import.meta.url), "utf8"), run = (r) => vm.runInContext(src(r), W.sb, { filename: r });
  C.army.io = { script: (r) => { try { run(r); } catch (e) { note("script " + r + ": " + e.message); } return Promise.resolve(true); }, text: (r) => Promise.resolve(src(r)) };
  C.army.loadUnits = (ids) => C.army.loadKit().then(() => { for (const id of ids || []) { if (!id || C.unitKit.has(id) || !C.unitKit.fileOf(id)) continue; for (const f of (C.UNIT_MANIFEST[id] && C.UNIT_MANIFEST[id].needs) || []) try { run(f); } catch (e) {} run(C.unitKit.fileOf(id)); } return ids; }); }
await W.settle(0.2); if (C.setMode) C.setMode("city"); if (C.game.state !== "playing" && C.startRun) C.startRun();
for (let i = 0; i < 400 && C.game.state !== "playing"; i++) await W.settle(0.05);
W.sb.requestAnimationFrame = W.sb.window.requestAnimationFrame = () => 0;
W.frame(0.05); W.frame(0.05); RUN(0.5); console.log("booted in " + Math.round((Date.now() - t0) / 1000) + " s, state " + C.game.state + "; " + fence.n + " fences, " + fence.ms + " ms");
const M = C.militants, c = M && M.camps.find((q) => q.id === want), P = C.player;
if (!c || !c.place) { console.log("FAIL the camp is not there: " + (M ? M.camps.map((q) => q.id + (q.place ? "+" : "-")).join(" ") : "no militants.js")); process.exit(1); }
const put = (lx, lz) => { const q = c.place.w(lx, lz), y = C.floorAt ? C.floorAt(q.x, q.z, 60) : 0; P.pos.set(q.x, y, q.z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); P.hp = P.maxHp || 100; if (C.camera) { C.camera.position.set(q.x, y + 2, q.z); C.camera.lookAt(c.x, c.place.y + 1, c.z); C.camera.updateMatrixWorld(true); } };
const men = () => c.men.filter((m) => m.ped && !m.ped.dead), hold = (s, lx, lz, each) => RUN(s, (t) => { put(lx, lz); return each ? each(t) : undefined; });
const place = (m) => { const p = c.place.posts, k = (m.at || "").replace(/\d+$/, ""); return M._t.station(c, m.at || "gate0"); };
const row = (m) => { const s = place(m), d = Math.hypot(m.ped.pos.x - s.x, m.ped.pos.z - s.z), ch = m.ped.char || {}; return m.row[0].padEnd(16) + String(m.at).padEnd(7) + d.toFixed(1).padStart(6) + " m  y " + (m.ped.pos.y - c.place.y).toFixed(2) + "  " + (m.ped._propBed ? "in his cot" : m.ped._propSeat ? "sitting" : ch.pose || m.ped.state) + (m.ped.rage ? "  fights" : "") + (m.going ? "  on his way" : ""); };
const part = async (name, fn) => { if (only && !only.split(",").includes(name)) return; console.log("\n" + name + "  (" + lap() + ")"); if (!/block|chase/.test(name)) { let k = 0; while (!men().length && k++ < 12) hold(1, 10, 120); if (!men().length) { ok(false, "nobody is in the camp"); console.log("       " + JSON.stringify({ hour: C.cityHour(), t: M._t.S.t, mode: C.game.mode, near: C.pedDrawBand && C.pedDrawBand(), safe: C.npcMintSafe && C.npcMintSafe(c.x, c.z, 6), d: Math.hypot(P.pos.x - c.x, P.pos.z - c.z), posts: c.men.slice(0, 4).map((m) => [m.at, m.alive, m.post && m.post.fails, m.post && m.post.lost, m.post && Math.round(m.post.x)]) })); return; } } await fn(); };

await part("day", async () => {
  C.cityHour(12); hold(8, 10, 120); if (C.cityHour() > 13) C.cityHour(12); hold(6, 10, 120);
  const L = men(); L.forEach((m) => note(row(m)));
  ok(L.length === c.men.length, L.length + " of " + c.men.length + " men are there from 120 m");
  const off = L.filter((m) => { const s = place(m); return Math.hypot(m.ped.pos.x - s.x, m.ped.pos.z - s.z) > 1.6; });
  ok(!off.length, "each is at his place" + (off.length ? ": not " + off.map((m) => m.row[0]).join(", ") : ""));
  ok(L.filter((m) => /^bed/.test(m.at)).every((m) => m.ped._propBed), "those off duty are in their cots (" + L.filter((m) => m.ped._propBed).length + ")");
  ok(L.every((m) => m.ped.organization === "cell" && !m.ped.rage), "all of one organisation, nobody angry");
  const arch = {}; L.forEach((m) => { arch[m.ped.archetype + "/" + (m.ped.job || "?")] = 1; }); note(Object.keys(arch).join("  "));
  L.forEach((m) => note(m.row[0] + ": " + (m.ped.outfit && (m.ped.outfit.id || m.ped.outfit.name) || "?") + ", " + (m.ped.weapon || "no gun") + (m.ped._holstered ? ", put away" : ", in his hands")));
});

await part("shift", async () => {
  for (const [h, name] of [[20, "evening"], [2, "night"], [12, "day"]]) {
    C.cityHour(h); const last = new Map(); let jump = null, worst = 0;
    hold(75, 10, 120, () => { for (const m of men()) { const p = m.ped.pos, q = last.get(m); if (q) { const d = Math.hypot(p.x - q[0], p.z - q[1]); if (d > worst) { worst = d; if (d > 0.9) jump = m.row[0] + " " + d.toFixed(2) + " m in a frame, to " + m.at; } } last.set(m, [p.x, p.z]); } });
    const L = men(), late = L.filter((m) => { const s = place(m); return m.going || Math.hypot(m.ped.pos.x - s.x, m.ped.pos.z - s.z) > 1.7; });
    L.forEach((m) => note(row(m)));
    ok(!late.length, name + ": everybody got there in 75 s" + (late.length ? ", not " + late.map((m) => m.row[0] + " (" + m.at + ")").join(", ") : ""));
    ok(!jump, name + ": nobody jumps (" + (jump || "at most " + worst.toFixed(2) + " m a frame") + ")");
    const lying = L.filter((m) => /^bed/.test(m.at)), sit = L.filter((m) => /^sit/.test(m.at));
    ok(lying.every((m) => m.ped._propBed) && sit.every((m) => m.ped._propSeat), name + ": " + lying.filter((m) => m.ped._propBed).length + " of " + lying.length + " in their cots, " + sit.filter((m) => m.ped._propSeat).length + " of " + sit.length + " sitting");
  }
});

await part("words", async () => {
  C.cityHour(12); hold(20, 10, 120); const n = M.log.length, said = []; const w = C.speech.say; C.speech.say = function (a, t) { said.push(t); return w.apply(this, arguments); };
  hold(10, 1, 54); ok(c.warn > 0 || c.up, "54 m from the middle, in front of the gate: " + JSON.stringify(said.slice(-2)));
  hold(3, 1, 80); hold(6, 1, 120); ok(!c.up && !c.warn, "you go, and that is that");
  hold(26, 1, 50); ok(c.up, "you stay: they are up (" + (c.why || "no") + "), after " + JSON.stringify(said.slice(-3)));
  C.speech.say = w; note(M.log.slice(n).map((e) => e.what + (e.why ? ":" + e.why : "")).join("  "));
});

await part("fight", async () => {
  if (!c.up) { C.cityHour(12); hold(12, 1, 60); M.raise(c, C.city.playerActor || P, "test"); }
  let hurt = 0, far = 0, shooters = new Set(), hp = 0; const w = C.cityHurtPlayer; C.cityHurtPlayer = function (d) { hurt += d || 0; };
  hold(20, 1, 50, () => { for (const m of men()) { if (m.ped.rage) shooters.add(m); far = Math.max(far, Math.hypot(m.ped.pos.x - c.x, m.ped.pos.z - c.z)); } });
  men().forEach((m) => note(row(m) + (m.cover ? "  cover " + Math.hypot(m.ped.pos.x - m.cover.x, m.ped.pos.z - m.cover.z).toFixed(1) + " m" : "")));
  C.cityHurtPlayer = w;
  ok(shooters.size >= 4, shooters.size + " of " + men().length + " fight you");
  ok(hurt > 0, "and hit: " + Math.round(hurt) + " in twenty seconds, 50 m off in the open");
  ok(far < 60, "none of them runs out into the desert after you on foot (" + Math.round(far) + " m from the fire at most)");
  ok(!men().some((m) => m.ped._propBed || m.ped._propSeat), "nobody is still in bed");
});

await part("down", async () => {
  hold(60, 10, 200); ok(!c.up, "a minute after they lose you they stand down"); hold(70, 10, 120);
  const L = men(), late = L.filter((m) => { const s = place(m); return Math.hypot(m.ped.pos.x - s.x, m.ped.pos.z - s.z) > 1.7; }); L.forEach((m) => note(row(m)));
  ok(!late.length, "and are back at it" + (late.length ? ", not " + late.map((m) => m.row[0] + " (" + m.at + ")").join(", ") : ""));
});
const R = C.militantRoad, g = c.group || (R && R.groups.find((q) => q.id === want));
const at = (x, z) => { const y = C.floorAt ? C.floorAt(x, z, 60) : 0; P.pos.set(x, y, z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); P.hp = P.maxHp || 100; if (C.camera) { C.camera.position.set(x, y + 2.2, z); C.camera.updateMatrixWorld(true); } };
const trucks = () => g.trucks.filter((t) => t.car), tell = (t) => { const v = t.car, y = C.cityGroundHeightAt ? C.cityGroundHeightAt(v.pos.x, v.pos.z) : 0; return "truck " + t.i + "  " + v.pos.x.toFixed(0) + ", " + v.pos.z.toFixed(0) + "  " + ((v.v || 0) * 3.6).toFixed(0) + " km/h  " + (v.pos.y - y).toFixed(2) + " m over the sand  crew " + t.crew.map((p) => (p._role || "?") + (p._npcAttached ? "" : "*") + (p.dead ? "+" : "")).join(" ") + "  gun " + (t.mount ? (t.mount.turret ? "" : "(not drawn) ") + (t.mount.gunner ? "manned" : "empty") : "none"); };

await part("block", async () => {
  if (c.up) M.standDown(c); C.cityHour(12.5); R.fold && g.real && R.fold(g); g.foe = null; g.state = "block"; g.set = false; const b = g.block, at0 = (d, side) => at(b.x - Math.sin(b.h) * d + Math.cos(b.h) * (side || 1.8), b.z - Math.cos(b.h) * d - Math.sin(b.h) * (side || 1.8));
  RUN(2); RUN(6, () => at0(300)); trucks().forEach((t) => note(tell(t))); ok(g.real && trucks().length === g.trucks.length, "from 300 m: " + trucks().length + " trucks across the road");
  ok(trucks().every((t) => t.crew.length >= 3 && t.mount && t.mount.gunner && t.mount.gunner._npcAttached), "each with its crew and a man at the gun"); ok(trucks().every((t) => Math.abs(t.car.pos.y - (C.cityGroundHeightAt(t.car.pos.x, t.car.pos.z) || 0)) < 0.6), "on the ground");
  const G = trucks().map((t) => t.mount.gunner), feet = G.map((p) => p.pos.y - C.cityGroundHeightAt(p.pos.x, p.pos.z)); ok(feet.every((y) => y > 0.7 && y < 1.2), "the gunners' feet are on the bed (" + feet.map((y) => y.toFixed(2)).join(", ") + " m)");
  const said = [], sw = C.speech.say; C.speech.say = function (a, t) { said.push(t); return sw.apply(this, arguments); }; C.game.cash = 1500; RUN(5, (t) => { at0(90 - t * 14); }); RUN(5, () => at0(20)); note(said.join(" / ")); ok(g.toll && g.toll.stage >= 1, "on foot at 20 m he is asked for " + (g.toll ? "$" + g.toll.ask : "nothing")); const man = g.men && g.men[0]; RUN(6, () => at0(20)); if (man) ok(Math.hypot(man.pos.x - P.pos.x, man.pos.z - P.pos.z) < 6, "and the man comes to him (" + Math.hypot(man.pos.x - P.pos.x, man.pos.z - P.pos.z).toFixed(1) + " m)");
  ok(R.pay(), "he pays"); C.speech.say = sw;
});

await part("chase", async () => {
  C.cityHour(12.5); if (!g.real) { g.state = "block"; const b = g.block; RUN(6, () => at(b.x - Math.sin(b.h) * 200, b.z - Math.cos(b.h) * 200)); } M._t.S.pass = 0; const b = g.block; let x = b.x + Math.sin(b.h) * 40, z = b.z + Math.cos(b.h) * 40; at(x, z); R.hostile(g, C.city.playerActor || P, "test");
  // you run for it across the sand at 60 km/h, standing in for a car
  const d0 = [], stuck = new Map(), dx = Math.cos(b.h), dz = -Math.sin(b.h); let rounds = 0, near = 1e9, air = 0, tip = 0; const m0 = trucks().map((t) => t.mount && t.mount.shots || 0);
  RUN(30, (t) => { x += (Math.sin(b.h) * 0.5 + dx * 0.86) * 13 / 20; z += (Math.cos(b.h) * 0.5 + dz * 0.86) * 13 / 20; at(x, z); for (const k of trucks()) { const v = k.car, d = Math.hypot(v.pos.x - x, v.pos.z - z); near = Math.min(near, d); if (Math.abs(v.v || 0) < 0.6) stuck.set(k.i, (stuck.get(k.i) || 0) + 0.05); air = Math.max(air, v.pos.y - C.cityGroundHeightAt(v.pos.x, v.pos.z)); } });
  trucks().forEach((t) => note(tell(t) + "  " + Math.round(Math.hypot(t.car.pos.x - x, t.car.pos.z - z)) + " m from you, stood still " + (stuck.get(t.i) || 0).toFixed(1) + " s")); trucks().forEach((t, i) => { rounds += (t.mount && t.mount.shots || 0) - (m0[i] || 0); });
  ok(g.state === "hunt" || g.state === "seek", "they are after you (" + g.state + ")"); ok(near < 70, "the nearest got to " + Math.round(near) + " m"); ok([...stuck.values()].every((s) => s < 12), "none of them is stuck in the sand"); ok(rounds > 0, "the guns fired " + rounds + " rounds"); ok(air < 2.5, "no truck flies (" + air.toFixed(1) + " m at most)");
  M.log.slice(-8).forEach((e) => note(JSON.stringify(e)));
});
const E = (W.errors || []).filter((e) => /milit|kites/i.test(String(e && e.stack || e)));
ok(!E.length, "nothing of theirs threw" + (E.length ? ": " + String(E[0]).slice(0, 200) : ""));
console.log("\n" + passes + " ok, " + fails + " failed, " + Math.round((Date.now() - t0) / 1000) + " s"); process.exit(fails ? 1 : 0);
