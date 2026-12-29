#!/usr/bin/env node
/* ============================================================
   tools/president-visit-check.mjs — HE REALLY COMES, AND HE REALLY GOES.

   OWNER (2026-12-21): "I want to see vice president, be able to call anyone
   to meet in my office and they can reject me." And of old: "I don't like how
   people disappear. They need to walk out of the room."

   Plain node, no browser: the REAL page (tools/lib/page-node.mjs), the real
   Mansion, its doors, stairs and checkpoint, the real peds on their own feet.
   One President at his desk sends for people:
     vp        the Vice President is in his own office next door; he walks
               over, talks, and walks back to his desk
     guest     a governor: a car up the access road with him in the back, out
               at the gate, the officer, the arch, the drive, the front door,
               the stairs, the outer office, your desk; and out the same way
     arrest    taken in by the police between the gate and the door
     death     killed in front of your desk: the body stays, the visit is over,
               and the rest of the country has heard
     walkout   you leave the room while he is talking: he sees himself out
     table     you go down to the Situation Room: the Vice President comes too
     stage     you speak from the balcony: he stands at your shoulder
   And for every body of the house, every tick: nobody appears, vanishes or
   jumps where the camera can see it.

   It cannot say how any of it LOOKS. The whole world runs, crowd and all, so
   it is heavy: a boot of the estate slice (minutes) and about ten minutes of
   world time at several real seconds each. Run it alone, --only one visit at
   a time. The seconds-long version is president-routes-check.mjs.
     node --max-old-space-size=4096 tools/president-visit-check.mjs [-v] [--phone] [--only vp,guest,...]
   ============================================================ */
import { bootCity } from "./lib/page-node.mjs";
const argv = process.argv.slice(2), V = argv.includes("-v");
const only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1].split(",") : null;
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok   " + m); } else { fails++; console.log("  FAIL " + m); } }
const note = (s) => { if (V) console.log("       " + s); };
const HZ = 20;

// (--phone: a phone's settings. People are drawn, and kept whole, to a shorter
// distance there: the gate is past it from your desk)
const PHONE = argv.includes("--phone");
const W = await bootCity({ search: "?slice=estate&seed=260811" + (PHONE ? "&device=phone" : ""), hz: 30 });
const C = W.CBZ, THREE = W.THREE;
globalThis.__visit = { W };                    // for a debugger that imports this file and wants to look round afterwards
{ const t = W.document.querySelector('[data-origin="president"]'); if (t) t.click(); if (C.setCityOrigin) C.setCityOrigin("president"); if (C.game.state !== "playing") C.startRun(); }
for (let i = 0; i < 400 && !(C.game.state === "playing" && C.presidency && C.presidency.site && C.presidency.site() && C.presidentOffice); i++) await W.settle(0.5);
// From here the sim is stepped and nothing is drawn. NOTHING ELSE IS OFF. This
// check once dropped every updater that cost it time and everybody far from the
// walls, to run faster: with them went the crowd at the gate and the rule that
// puts far people to sleep, a visitor was lost at the gate in the real page
// every time, and this said he had arrived.
W.sb.requestAnimationFrame = W.sb.window.requestAnimationFrame = () => 0; W.frame(1 / 30); W.frame(1 / 30);
const R = C.presidency.site().rect;

// ---- everybody of the house, every tick: no pops
const pops = [], track = new Map(); let dozed = null;
const crowd = () => C.cityPeds.filter((p) => !p.dead && (p._mob || p._protest || p._crowd) && Math.hypot(p.pos.x - C.presidency.site().security.gate.arch.x, p.pos.z - C.presidency.site().security.gate.arch.z) < 60).length;
const away = (p) => C.cityPeds.indexOf(p) < 0 && !p._dormant;      // out of the world, not asleep in it
const mine = (p) => /^(presstaff|presoffice)/.test(String(p._occupySrc || "")) || p._presGuest;
const see = (q) => !C.leave.unseen({ x: q.x, y: q.y, z: q.z });
let first = true;
function watch() {
  for (const p of C.cityPeds) {
    if (!mine(p) && !track.has(p)) continue;
    const w = p.group.getWorldPosition(new THREE.Vector3()), q = track.get(p);
    if (!q) { if (!first && see(w)) pops.push(p.name + " appeared in view at " + w.x.toFixed(1) + "," + w.z.toFixed(1)); }
    else if (!p.dead && Math.hypot(w.x - q.x, w.z - q.z) > (p.inCar || p._cbzArc ? 1.3 : 0.8) && (see(w) || see(q))) pops.push(p.name + " jumped " + Math.hypot(w.x - q.x, w.z - q.z).toFixed(1) + " m in view");
    track.set(p, w);
  }
  const g = C.presidentOffice.guest(); if (g && g.ped && g.ped._dormant) dozed = g.id + " at " + g.phase;
  for (const [p, q] of track) if (C.cityPeds.indexOf(p) < 0) { if (!p._dormant && see(q)) pops.push(p.name + " vanished in view at " + q.x.toFixed(1) + "," + q.z.toFixed(1)); track.delete(p); }
  first = false;
}
async function run(sec, stop) {
  const n = Math.round(sec * HZ);
  for (let i = 0; i < n; i++) { C.stepSim(1 / HZ); W.frame(1 / HZ); watch(); if (i % 4 === 0) await new Promise((r) => setImmediate(r)); if (stop && stop()) return i / HZ; }
  return null;
}
const O = () => C.presidentOffice, M = C.presidentMeet, G = () => O().guest(), phase = () => (G() ? G().phase : null);
const at = (p) => [p.pos.x, p.pos.y, p.pos.z].map((v) => v.toFixed(1)).join(",");
// follow one visit until it is in the state asked for; returns the phases it went through
async function until(want, sec, sees) {
  const L = []; let last = null;
  const t = await run(sec, () => { const g = G(), ph = g ? g.phase : null; if (ph !== last) { last = ph; if (ph) { L.push(ph); note(ph + (g.ped ? "  " + g.ped.name + " @" + at(g.ped) : "")); } } if (sees) sees(g); return ph === want; });
  return { t, L };
}
// answer him: the first of `want` that is on offer, until the visit is over
async function talkThrough(id, want, sec = 60) {
  const did = []; let wait = 0;
  await run(sec, () => {
    const v = M.expected(id), r = C.campaignUI.replies && C.campaignUI.replies();
    if (!v) return true;
    if (!r || !r.actor || !r.labels || !r.labels.length) return false;
    const say = want.find((w) => / /.test(w) && !did.includes(w));       // a sentence: said on the line
    if (say) { did.push(say); note("you: " + say); C.sayLine.send(say, r.actor); wait = 3; return false; }
    if ((wait -= 1 / 60) > 0) return false;
    const L = M.menu(v), c = want.map((w) => L.find((o) => o.id === w)).find((o) => o && (o.id === "again" ? false : !did.includes(o.id))) || L.find((o) => o.id === "bye" || o.id === "c:no") || L[0];
    did.push(c.id); note("you: " + c.label); C.campaignUI.choose(c.id);
    return false;
  });
  return did;
}
const doing = (k) => !only || only.includes(k);
const free = async () => { await run(60, () => !G() && !C.presidentStaff.audit().vpJob && O().audit().aide == null); };
const calm = () => { const m = M.memory(); m.who = {}; m.trap.length = 0; };

await run(4); O()._relocate(); await run(3); await free();
const S = C.presidentStaff;
const vpr = C.presidentInteriorRooms().find((r) => r.key === "vpoffice");
ok(!!vpr, "the West Wing has a Vice President's office");
const inVp = (p) => p && Math.abs(p.pos.x - vpr.x) < vpr.w / 2 + 0.3 && Math.abs(p.pos.z - vpr.z) < vpr.d / 2 + 0.3 && Math.abs(p.pos.y - vpr.floorY) < 1;
await run(20, () => S.vpHere() && S.audit().vpAt === "office");
const vp = S.vpHere();
ok(!!vp && inVp(vp), "and he is in it: " + (vp && vp.name + " @" + at(vp)));
ok(!!vp && vp._sid === C.presidency.cabinet().vp.sid && !vp.armed && C.cityPersonTitle(vp) === "Vice President " + vp.name.split(" ").pop(), "he is the country's deputy, unarmed, and wears his title: " + (vp && C.cityPersonTitle(vp)));

if (doing("vp")) {
  console.log("THE VICE PRESIDENT");
  calm(); S.nudge("vp", 30);
  const a = M.ask("vp"); ok(a.verdict === "now", "he will come: " + a.line);
  const u = await until("in:talk", 60);
  ok(u.t != null, "he walks from his desk to yours in " + (u.t || 0).toFixed(0) + " s: " + u.L.join(" > "));
  const did = await talkThrough("vp", ["What do you really think?", "bye"]); ok(did.length === 2 && did[1] === "bye" && !M.expected("vp"), "he answers and is done: " + did.join(" > "));
  await run(70, () => S.audit().vpAt === "office" && !S.audit().vpJob);
  ok(S.vpHere() === vp && inVp(vp) && S.audit().vpAt === "office", "and he is back in his own office: " + at(vp));
}
if (doing("guest")) {
  console.log("A GOVERNOR FROM OUTSIDE");
  calm(); const P = M.people().find((p) => p.kind === "gov"); M.memory().who[P.id] = { like: 30, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 };
  let a = M.answerFor(P.id); if (a.verdict !== "now") { a = Object.assign({}, a); } a = M.ask(P.id);
  const v = M.expected(P.id); ok(!!v, P.name + ": " + a.line); if (v) { v.t = C.dayTime(); v.sub = null; }
  let car = null, rode = 0, arch = false, body = null, stairs = false;
  const s = C.presidency.site().security;
  let most = 0;
  const u = await until("in:talk", 260, (g) => { if (!g || !g.ped) return; body = g.ped; if (g.phase === "check") most = Math.max(most, crowd()); if (g.car) car = g.car; if (g.ped.inCar) rode += 1 / HZ; if (Math.abs(g.ped.pos.x - s.gate.arch.x) < 0.6 && Math.abs(g.ped.pos.z - s.gate.arch.z) < 0.6) arch = true; if (g.ped.pos.y > 1.5 && g.ped.pos.y < 3) stairs = true; });
  ok(!!car && rode > 3, "a car brings him up the road, with him in it for " + rode.toFixed(0) + " s");
  ok(most > 0, "there is a crowd at the gate while he stands for the officer: " + most + " people");
  ok(arch, "he walks through the arch"); ok(stairs, "and up the stairs");
  ok(u.t != null, "and stands in front of your desk after " + (u.t || 0).toFixed(0) + " s: " + u.L.join(" > ") + (u.t == null ? " (" + O().audit().turnedBack + "; you were told: " + O().audit().told + ")" : ""));
  ok(body && body.name === P.name && C.presidency.lockdown && C.protection.posture("president") === "normal", "it is him, and nobody has drawn on him: posture " + C.protection.posture("president"));
  const did = await talkThrough(P.id, ["Will you stand with me?", "c:no", "bye"]); ok(did.length >= 2, "you talk: " + did.join(" > "));
  const t = body && await run(200, () => away(body));
  ok(!M.expected(P.id), "the visit is over");
  ok(t != null, "he walks out and is gone from the world, unseen, after " + (t || 0).toFixed(0) + " s");
  await run(30, () => !car || (C.cityCars || []).indexOf(car) < 0); ok(!car || (C.cityCars || []).indexOf(car) < 0, "and so is his car");
}
if (doing("arrest")) {
  console.log("ARRESTED ON THE WAY IN");
  await free(); calm(); M.ask("interior"); const v = M.expected("interior"); ok(!!v, "a minister is on his way"); if (v) v.t = C.dayTime();
  await until("walk", 60); const p = G() && G().ped; await run(3);
  if (p) { const j = C.custody.take(p, { by: "police", verb: "arrest", act: false }); ok(!!j, "the police take him at " + at(p)); }
  await run(60, () => !M.expected("interior"));
  ok(!M.expected("interior") && M.trapped() > 0, "the visit is off, and it is remembered: " + M.trapped().toFixed(2)); ok(p && (p.restraint || C.custody.holds(p) || away(p)), "he is custody's now, not the office's");
  ok(/taken away/.test(O().audit().told || ""), "and the outer office tells you: " + O().audit().told);
  await run(20);
}
if (doing("death")) {
  console.log("KILLED IN YOUR OFFICE");
  await free(); calm(); M.ask("treasury"); const v = M.expected("treasury"); ok(!!v, "the Treasury Secretary is on his way"); if (v) v.t = C.dayTime();
  const u = await until("in:talk", 110); const p = G() && G().ped; ok(u.t != null && !!p, "he is in front of you after " + (u.t || 0).toFixed(0) + " s");
  if (p) { C.cityKillPed(p, { byPlayer: true, force: 2 }, "shot"); await run(4); ok(p.dead && !M.expected("treasury") && !G(), "he is dead and the visit is over"); ok(C.cityPeds.indexOf(p) >= 0, "his body stays where it fell"); ok(S.vacant("treasury"), "his chair at the cabinet is empty"); ok(M.trapped() > 1 && M._fear("biz:" + M.people().find((q) => q.kind === "biz").org) > 25, "and the next man you ring has heard"); ok(!(C.campaignUI.replies && C.campaignUI.replies()), "nobody is still asking you anything"); }
}
if (doing("walkout")) {
  console.log("YOU LEAVE HIM STANDING");
  await free(); calm(); M.ask("cia"); const v = M.expected("cia"); if (v) v.t = C.dayTime();
  const u = await until("in:talk", 110); const p = G() && G().ped; ok(u.t != null && !!p, "the CIA Director is in front of you");
  const P = C.player, D = O().doorway(); const back = P.pos.clone(); P.pos.set(D.out2.x - 6, back.y, D.out2.z); if (C.playerChar) C.playerChar.group.position.copy(P.pos);
  await run(12, () => !M.expected("cia")); ok(!M.expected("cia") && M.memory("cia").wrong === "waited", "you go; five seconds later so does he, and he minds");
  const t = await run(120, () => away(p)); ok(t != null, "he leaves by himself, unseen, after " + (t || 0).toFixed(0) + " s");
  P.pos.copy(back); if (C.playerChar) C.playerChar.group.position.copy(P.pos);
}
if (doing("table")) {
  console.log("THE SITUATION ROOM");
  await free(); await run(3);
  const Z = C.presidency.sitRoom(), P = C.player, back = P.pos.clone();
  ok(!!Z, "the Situation Room is there");
  if (Z) {
    const cx = (Z.rect.minX + Z.rect.maxX) / 2, cz = (Z.rect.minZ + Z.rect.maxZ) / 2;
    P.pos.set(Z.doorPt ? Z.doorPt.x + (cx - Z.doorPt.x) * 0.3 : cx, Z.floorY, Z.doorPt ? Z.doorPt.z + (cz - Z.doorPt.z) * 0.3 : cz); if (C.playerChar) C.playerChar.group.position.copy(P.pos);
    ok(Z.inRoom(P.pos.x, P.pos.z), "you are in it");
    const t = await run(170, () => S.audit().vpAt === "table"), q = S.vpHere();
    ok(t != null && Z.inRoom(q.pos.x, q.pos.z), "the Vice President comes down and takes his place at the table after " + (t || 0).toFixed(0) + " s: " + (q ? at(q) : "nobody") + " " + JSON.stringify(S.vpPlan()));
  }
  P.pos.copy(back); if (C.playerChar) C.playerChar.group.position.copy(P.pos);
}
if (doing("stage")) {
  console.log("AT YOUR SIDE");
  await run(2); const id = C.presidentPublic._startNow("speech"); ok(!!id, "a speech from the balcony");
  const t = await run(170, () => S.audit().vpAt === "stage"), q = S.vpHere(), P = C.player;
  ok(t != null && Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z) < 3 && Math.abs(q.pos.y - P.pos.y) < 0.6, "he stands at your shoulder after " + (t || 0).toFixed(0) + " s: " + (q ? at(q) : "nobody") + ", you " + at(P) + " " + JSON.stringify(S.vpPlan()));
}
ok(!dozed, "no visitor was put to sleep as a far person" + (dozed ? ": " + dozed : ""));
ok(!pops.length, "nobody appeared, vanished or jumped in view" + (pops.length ? ": " + [...new Set(pops)].slice(0, 8).join("; ") : ""));
const errs = W.errors.filter((e) => /president|presidency|phone_apps|interior_programs/.test(String(e.where) + String(e.e && e.e.stack)));
ok(!errs.length, "none of these files threw" + (errs.length ? ": " + errs.slice(0, 3).map((e) => String(e.e && e.e.stack).split("\n").slice(0, 3).join(" < ")).join(" | ") : ""));
console.log((fails ? "PRES-VISIT: FAIL " : "PRES-VISIT: OK ") + passes + " passed, " + fails + " failed");
process.exit(fails ? 1 : 0);
