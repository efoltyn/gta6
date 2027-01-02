/* JOIN, RISE, LEAD, TAKE THE HOUSE (src/city/movement.js), in the whole game without a screen.
     node --max-old-space-size=6000 tools/movement-check.mjs [--gang] [--fast]
   --fast: stops before the White House. */
import { loadGame, startRun } from "./lib/city-node.mjs";
const ARG = process.argv, gang = ARG.includes("--gang");
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} bezierCurveTo() {} quadraticCurveTo() {} ellipse() {} addPath() {} };
const G = loadGame({ device: "desktop", frontier: !gang }), C = G.CBZ; let bad = 0;
const ok = (n, v, x) => { if (!v) bad++; G.print(v ? "  ok " : "  BAD", n, x === undefined ? "" : typeof x === "string" ? x : JSON.stringify(x)); };
await startRun(G, { origin: "barfly" }); await G.play(200);
const M = C.movement, P = C.player, F = C.factions, log = []; const pn = C.phoneNotify; C.phoneNotify = (o) => { log.push(o.from + ": " + o.text); return pn(o); };
const go = async (x, z, n) => { P.pos.set(x, C.floorAt ? C.floorAt(x, z) : 0, z); P.hp = P.maxHp || 100; await G.play(n || 30); };
ok("somebody else is President", C.presidency.current().kind === "npc", C.presidency.current().name);
const gov = C.politics.coalition(); ok("and governs with somebody", gov && gov.ids.length >= 1 && !gov.mine, gov && gov.line + ", " + gov.seats);
for (const id of C.causes.ids) { const w = M.where(id); ok(id + " meets", !!w, w && [M.leader(id).name, w.name, w.from, w.to].join(" ")); }
const id = "com", w = M.where(id); C.cityHour(w.from + 1); await G.play(4);
await go(w.x + Math.sin(w.face) * 150, w.z + Math.cos(w.face) * 150, 20); await go(w.x + Math.sin(w.face) * 30, w.z + Math.cos(w.face) * 30, 60);
let s = M.state(); ok("they are there", s.meeting && s.meeting.id === id, s.meeting); const live = M._live();
ok("a crowd of real size", live && C.mob.get(live.mob).agents >= 30, live && C.mob.get(live.mob).agents);
const rig = C.cityPeds.filter((p) => p._cause === id && !p._leads && p._mobAgent != null); ok("people of theirs to talk to", rig.length > 0, rig.length);
ok("join", M.join(id, rig[0]) && M.mine() === id, M.state().rank);
M._credit("orders", 1); ok("organizer", M.state().tier === 1);
M._credit("bodies", 2); M._credit("orders", 2); ok("captain", M.state().tier === 2);
// what he is asked for
const j = M.ask(); ok("a job", j && j.k, j);
// a life that is left and taken up again
C.cityContinueSave ? C.cityContinueSave() : C.cityWorldCommit(); const kept = JSON.parse(JSON.stringify(C.game.cityWorld)); ok("kept", kept.movement && kept.movement.job && kept.organizations.orgs["mv-com"].member, kept.movement);
// shoot him
if (!M._live()) { G.print("nobody there", C.cityHour(), P.pos.x, P.pos.z, C.game.state, G.errors.slice(0, 5).join("\n").slice(0, 2500)); process.exit(1); }
const him = M._live().lead, name = him.name; C.cityKillPed(him, { byPlayer: true, x: P.pos.x, z: P.pos.z, attacker: C.city.playerActor }, "shot"); await G.play(10);
ok(name + " is dead and it is yours", M.leads() === id, M.state().rank); ok("the next one has another name", M.second(id).name !== name, M.second(id).name);
ok("the phone", C.phoneBook.some((b) => (b.contacts() || []).some((c) => c.id === "mv:com"))); const sc = C.phoneBook.map((b) => b.script("mv:com")).find(Boolean); ok("what a leader can say", sc && sc.choices.length === 5, sc && sc.line + " | " + sc.choices.map((c) => c.label).join(", "));
C.game.cash = 200000; for (let i = 0; i < 3; i++) sc.choices[1].run(); ok("rifles", M.state().book.m.com.guns === 60, M.state().book.m.com.guns);
if (!ARG.includes("--fast")) {
  const S = C.presidency.site(), gate = S.gate; C.cityHour(10); await go(gate.x + 30, gate.z - 60, 60);
  const PP = C.presidentPublic, K = PP._gate; if (K.prot.active) { K.end("end"); await G.play(30); }
  const r = M.storm(); ok("they come out", r.ok, r.line); let t = 0, last = "";
  const was = C.presidency.current().name;
  while (t < 9000 && C.presidency.current().kind !== "player" && (K.prot.coup || K.prot.active || C.presStorm.active())) { await G.play(150); t += 150; P.hp = 100; P.dead = false; const q = K.prot.mob && C.mob.get(K.prot.mob); const l = q ? [q.stage, q.mood, K.prot.breached ? "breached" : "", C.presStorm.active() ? "in the house" : ""].join(" ") : "no crowd"; if (l !== last) { G.print("   ", t, l, q && q.agents, q && q.anger); last = l; } }
  G.print("   ended", t, K.prot.stormHow, C.presStorm.audit ? JSON.stringify(C.presStorm.audit()).slice(0, 300) : "");
  ok("the country is yours", C.presidency.current().kind === "player", C.presidency.current().name + " after " + was); ok("of their kind", C.takeover.formOf(0) === "commune", C.takeover.formOf(0));
  await G.play(60); const c = C.politics.coalition(); ok("and they govern", c && c.mine && c.lead === "com", c && c.line);
}
G.print("phone:\n  " + log.slice(-14).join("\n  ")); G.print(bad ? bad + " BAD" : "all good", "errors", G.errors.length, G.errors.slice(0, 4).join("\n").slice(0, 1200));
process.exit(bad ? 1 : 0);
