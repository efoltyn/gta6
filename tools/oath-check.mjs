#!/usr/bin/env node
/* ============================================================
   tools/oath-check.mjs — THE OATH (city/oath.js).
   Plain node, no browser. Two halves:
     (default)  the real city/oath.js and president_staff.js's hand-over in a
                small world: who takes it, when, what is said, who goes home
     --house    the REAL page (tools/lib/page-node.mjs), the real Mansion: they
                come out of the front door on their own feet, the hand is ON the
                book, nobody appears or vanishes in view. Heavy; run it alone:
                node --max-old-space-size=4096 tools/oath-check.mjs --house
   How it LOOKS nobody here can say.
============================================================ */
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const finish = () => { console.log((fails ? "OATH: " + fails + " FAILED, " : "OATH: OK ") + passes + " passed"); process.exit(fails ? 1 : 0); };
class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(o) { return this.set(o.x, o.y, o.z); } }
if (process.argv.includes("--house")) await house(); else small();

function small() {
  const world = (o) => {
    o = o || {}; const W = { t: 0, bus: {}, said: [], news: [], peds: [], gone: [], crowd: !!o.crowd, upd: [] };
    const obj = () => ({ position: new V3(), rotation: { x: 0, y: 0, z: 0, set() {} }, scale: new V3(1, 1, 1), userData: {}, children: [], add(c) { c.parent = this; this.children.push(c); }, remove(c) { c.parent = null; }, rotateX() {} });
    const root = obj(), mk = (x, z, q) => { const G = obj(); G.position.set(x, 0, z); G.parent = root; const p = Object.assign({ name: "Somebody", pos: G.position, group: G, char: { parts: { ra: { getWorldPosition: (v) => v.set(G.position.x, 1.45, G.position.z) } } }, hp: 100, dead: false, gender: "m", target: new V3() }, q || {}); W.peds.push(p); return p; };
    const P = { pos: new V3(o.at ? o.at[0] : 0, 0, o.at ? o.at[1] : 40), dead: false };
    const vp = o.novp ? null : mk(-20, -40, { name: "Hal Brandt", _sid: "vp1", gender: o.gender || "m" });
    const walk = []; W.arms = [];
    const arm = (ch, v, side, k) => W.arms.push({ ch, x: v.x, y: v.y, z: v.z, side, k });
    const CBZ = W.CBZ = { game: { mode: "city", state: "playing" }, player: P, cityPeds: W.peds, cmat: () => ({}), charArmTo: arm, onUpdate: (ord, fn) => { W.upd.push({ ord, fn }); W.upd.sort((a, b) => a.ord - b.ord); },
      presidency: { site: () => ({ cx: 0, cz: 0 }), on: (k, f) => (W.bus[k] = W.bus[k] || []).push(f) }, presidentStaff: { give: (r, sid) => (vp && !vp.dead && vp._sid === sid ? vp : null) },
      officials: { identityOf: () => ({ gender: o.gender || "m" }) }, presStorm: { active: () => false, crowdOn: () => W.crowd }, leave: { unseen: (q) => !o.watched && !(o.eyes && o.eyes(q)) }, news: { push: (h, q) => { W.news.push(h); return true; } },
      speech: { say: (p, l, q) => { if (Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > ((q && q.ear) || 14)) return false; W.said.push({ t: W.t, by: p.name, l }); return true; } }, cityPostNpc: (x, z, q) => mk(x, z, { job: q.job, gender: q.gender || "m", armed: q.armed, born: W.t, bornSeen: !!o.watched }), cityUnpostNpc: (p) => { W.gone.push(p); p.group.parent = null; const i = W.peds.indexOf(p); if (i >= 0) W.peds.splice(i, 1); },
      // (the West Wing is a house of its own: from there a straight walk to the court ends on its step; the way into the big house is known)
      presidentOffice: { houseOf: (q) => (q.x < -15 && q.z < -30 ? "wing" : Math.abs(q.x) < 14 && q.z < -17 ? "residence" : null), houseRoute: (a, b) => (o.wing && a.x < -15 && b.z > -10 ? [{ x: -20, z: -29 }, { x: b.x, z: b.z }] : [{ x: -20, z: -29 }, { x: 0, z: -12.4 }, { x: 0, z: -18 }, { x: b.x, z: b.z }]),
        walkHouse: (p, to, q) => { p.controlled = true; const pts = to.pts ? to.pts.slice() : [{ x: to.x, z: to.z }]; if (o.wing && !to.pts && p.pos.x < -15 && to.z > -10) { walk.push({ p, pts: [{ x: -20, z: -29 }], q, fail: true }); return true; } walk.push({ p, pts, q }); return true; }, walkCancel: (p) => { for (let i = walk.length - 1; i >= 0; i--) if (walk[i].p === p) walk.splice(i, 1); } } };
    const T3 = { Vector3: V3, Group: function () { return obj(); }, Mesh: function () { return obj(); }, BoxGeometry: class {}, MeshLambertMaterial: class {} };
    const sb = { window: null, CBZ, THREE: T3, Math, Object, Array, String, Number, JSON, isFinite, console }; sb.window = sb; vm.createContext(sb); vm.runInContext(readFileSync(path.join(ROOT, "src/city/oath.js"), "utf8"), sb, { filename: "oath.js" });
    W.emit = (k, d) => (W.bus[k] || []).forEach((f) => f(d)); W.vp = vp;
    // (as city/peds.js does it: a person nobody keeps and nobody steers may become a line in a list, and his body somebody else's, far off)
    if (o.records) W.upd.push({ ord: 999, fn: () => { for (const p of W.peds) if (!p._recKeep && !p.controlled && !p._presStaff) { p.pos.x = -777; p.pos.z = 2047; } } });
    W.secs = (s) => { for (let i = 0; i < s * 20; i++) { W.t += 0.05; W.arms.length = 0; for (let k = walk.length - 1; k >= 0; k--) { const w = walk[k], t9 = w.pts[0], dx = t9.x - w.p.pos.x, dz = t9.z - w.p.pos.z, d = Math.hypot(dx, dz); if (d < 0.3) { w.pts.shift(); if (!w.pts.length) { walk.splice(k, 1); w.q.done(!w.fail); } continue; } const s2 = Math.min(d, 1.5 * 0.05); w.p.pos.x += dx / d * s2; w.p.pos.z += dz / d * s2; } for (const p of W.peds) if (p.staffPost && !p.controlled) p.group.rotation.y = p.staffPost.face; for (const u of W.upd) u.fn(0.05); } };
    W.until = (fn, s) => { for (let i = 0; i < s; i++) { if (fn()) return i; W.secs(1); } return null; }; W.S = () => CBZ.presidentOath.state(); return W;
  };
  const fall = (W, how) => { if (how === "out") W.emit("ousted", { victim: { name: "Eli Foltyn" }, how: "driven out", why: "the crowd", successor: "Hal Brandt", day: 3 }); else if (how === "dead") W.emit("assassinated", { victim: { name: "Rosa Quill" }, successor: {} }); W.emit("succession", { successor: { kind: "npc", name: "Hal Brandt", sid: "vp1", how: "deputy" }, day: 3 }); };
  console.log("A. in front of the house");
  { const W = world({ crowd: true }); fall(W, "out"); W.secs(40); ok(W.S().phase === "wait" && !W.said.length, "while the crowd is in the house nobody swears anything"); W.crowd = false; const n = W.until(() => W.S().phase === "oath", 90); ok(n != null, "it is out: " + n + " s later they stand there"); const M = W.CBZ.presidentOath._w().P; ok(M.man === W.vp, "it is the Vice President himself, the body that had the office next door"); ok(Math.hypot(M.man.pos.x - M.judge.pos.x, M.man.pos.z - M.judge.pos.z) < 1.3, "face to face with the judge");
    W.secs(3); const b = W.CBZ.presidentOath._w().book.position, l = W.arms.find((a) => a.ch === M.man.char && a.side === "l"), r = W.arms.find((a) => a.ch === M.man.char && a.side === "r"); ok(!!l && Math.hypot(l.x - b.x, l.z - b.z) < 0.02 && l.y - b.y > 0.02 && l.y - b.y < 0.08, "one hand on the book"); ok(!!r && r.y > 1.55, "and one up"); W.secs(16); ok(W.said.length === 3 && W.said[0].by === "Hal Brandt" && W.said[1].by !== "Hal Brandt" && /swear/.test(W.said[0].l), "what is said: " + W.said.map((q) => q.l).join(" / ")); ok(!/\u2014|\u00b7/.test(W.said.map((q) => q.l).join("")), "in plain words"); W.secs(40); ok(W.S().phase === "none" && W.S().going === 0 && W.gone.length === 5, "and they are gone in again, all five"); ok(!W.news.length, "you saw it: News One does not tell you again"); }
  { const W = world({ wing: true }); fall(W, "out"); const n = W.until(() => W.S().phase === "oath", 120), P9 = n != null && W.CBZ.presidentOath._w().P; ok(n != null && Math.hypot(P9.man.pos.x - P9.judge.pos.x, P9.man.pos.z - P9.judge.pos.z) < 1.3, "his office is in the other building: he gets here too, and nobody starts without him (" + (n == null ? "never" : Math.hypot(P9.man.pos.x - P9.judge.pos.x, P9.man.pos.z - P9.judge.pos.z).toFixed(1) + " m from the judge") + ")"); }
  { const W = world({ records: true, crowd: true }); fall(W, "out"); W.secs(30); ok(Math.hypot(W.vp.pos.x + 20, W.vp.pos.z + 40) < 1, "while they wait he stays the man he is (the crowd system took his body: " + W.vp.pos.x.toFixed(0) + ", " + W.vp.pos.z.toFixed(0) + ")"); W.crowd = false; ok(W.until(() => W.S().phase === "oath", 120) != null, "and then they stand there, all five themselves"); }
  { // a pillar hides whoever walks past it for a moment: he comes out on the other side of it
    let out = false; const W = world({ eyes: (q) => out && q.z > -17 && !(q.z < -9 && q.z > -10.5) }); fall(W, "out"); W.until(() => W.S().phase === "oath", 120); out = true; let bad = 0; const n0 = W.gone.length; for (let i = 0; i < 90; i++) { W.secs(1); } for (const p of W.gone.slice(n0)) if (p.group.position.z > -17) bad++; ok(!bad && W.gone.length === 5, "going in again, nobody is taken away behind a pillar: they are all inside first (" + bad + ")"); }
  { const W = world({ gender: "f" }); fall(W, "dead"); W.until(() => W.S().phase === "oath", 90); W.secs(20); ok(W.said.some((q) => q.l === "Madam President.") && W.said.some((q) => /Quill is dead/.test(q.l)), "after a killing, a woman: " + W.said.map((q) => q.l).join(" / ")); }
  { const W = world({ novp: true }); fall(W, "dead"); ok(W.until(() => W.S().phase === "oath", 120) != null && W.CBZ.presidentOath._w().P.man.name === "Hal Brandt" && W.CBZ.presidentOath._w().P.man._sid === "vp1", "he was not in the house: he comes, the same person from the books"); }
  console.log("B. not in front of you");
  { const W = world({ at: [3000, 0] }); fall(W, "out"); W.secs(20); ok(W.news.length === 1 && !W.said.length && !W.peds.some((p) => p.job), "far away: News One, and nobody is made for it: " + W.news[0]); }
  { const W = world({ at: [0, 110] }); fall(W, "out"); ok(W.until(() => W.S().phase === "oath", 90) != null, "from the gate, 110 m off, you see them do it"); W.secs(20); ok(!W.said.length && W.news.length === 1, "you cannot hear it from there: News One tells you what he said"); }
  { const W = world({ watched: true, novp: true }); fall(W, "out"); W.secs(60); ok(!W.peds.length, "you look at the door: nobody appears in it"); W.secs(80); ok(W.S().phase === "none" && W.news.length === 1, "and in the end it is told"); }
  { const W = world(); W.emit("succession", { successor: { kind: "npc", name: "Gen. Hale", sid: "g1", how: "junta" } }); ok(W.S().phase === "none", "a general who takes the capital swears nothing"); }
  { const W = world(); fall(W, "out"); W.until(() => W.S().phase === "oath", 90); W.CBZ.presidentOath._w().P.judge.dead = true; W.secs(1); ok(W.S().phase === "none" && !W.S().last.how.includes("seen"), "somebody shoots the judge: it is over (" + W.S().last.how + ")"); }
  finish();
}

async function house() {
  const { bootCity } = await import("./lib/page-node.mjs"); const HZ = 20, W = await bootCity({ search: "?slice=estate&seed=260811", hz: 30 }), C = W.CBZ, THREE = W.THREE;
  { const t = W.document.querySelector('[data-origin="president"]'); if (t) t.click(); if (C.setCityOrigin) C.setCityOrigin("president"); if (C.game.state !== "playing") C.startRun(); }
  for (let i = 0; i < 400 && !(C.game.state === "playing" && C.presidency && C.presidency.site && C.presidency.site() && C.presidentOffice && C.presidentOffice.audit().built); i++) await W.settle(0.5);
  W.sb.requestAnimationFrame = W.sb.window.requestAnimationFrame = () => 0; W.frame(1 / 30);
  const s = C.presidency.site(), mine = new Set(), pops = [], was = new Map(), see = (q) => !C.leave.unseen({ x: q.x, y: q.y, z: q.z });
  const put = (x, z) => { C.player.pos.set(x, 0, z); if (C.playerChar) C.playerChar.group.position.copy(C.player.pos); if (C.cam) { C.cam.yaw = Math.atan2(-(s.cx - x), -(s.cz - 3 - z)); C.cam.pitch = 0.05; } };
  const run = async (sec, stop) => { for (let i = 0; i < sec * HZ; i++) { put(s.cx + 6, s.cz + 14); C.stepSim(1 / HZ); W.frame(1 / HZ); const w = C.presidentOath._w(); if (w) for (const k in w.P) if (w.P[k]) mine.add(w.P[k]); for (const p of mine) { const q = p.group.position, b = was.get(p), on = !!p.group.parent; if (on && !b && k0(p) && see(q)) pops.push(p.name + " appeared in view"); if (b && !on && see(b)) pops.push(p.name + " vanished in view"); if (b && on && Math.hypot(q.x - b.x, q.z - b.z) > 0.8 && see(q)) pops.push(p.name + " jumped " + Math.hypot(q.x - b.x, q.z - b.z).toFixed(1) + " m"); if (on) was.set(p, { x: q.x, y: q.y, z: q.z }); else mine.delete(p); } if (i % 4 === 0) await new Promise((r) => setImmediate(r)); if (stop && stop()) return i / HZ; } return null; }, k0 = (p) => p._occupySrc === "oath";
  await run(20); const rec = C.presidency.seat().rec, sid = rec.office.deputy, id = C.officials.identityOf(sid), vp = C.presidentStaff.bodyOf("vp"); console.log("  the deputy:", id && id.name, "his body:", vp && vp.name + " at " + vp.pos.x.toFixed(0) + "," + vp.pos.y.toFixed(1) + "," + vp.pos.z.toFixed(0));
  rec.office.holder = sid; rec.office.deputy = null; C.presidency.emit("ousted", { victim: { name: "The President" }, how: "driven out", why: "the crowd", successor: { name: id.name, sid }, day: 1 }); C.presidency.emit("succession", { successor: { kind: "npc", name: id.name, sid, how: "deputy" }, day: 1 });
  let lt = -99, tn = 0; const t = await run(190, () => { tn += 1 / HZ; const S = C.presidentOath.state(), w0 = C.presidentOath._w(); if (tn - lt > 10 && w0 && w0.P.man) { lt = tn; const q = w0.P.man.pos; console.log("    " + tn.toFixed(0) + " s: he is at " + (q.x - s.cx).toFixed(0) + "," + q.y.toFixed(1) + "," + (q.z - s.cz).toFixed(0) + " of the house's middle, " + S.phase + ", " + S.people.length + " people"); } return S.phase === "oath" || S.phase === "none"; }), w = C.presidentOath._w(); console.log("  " + JSON.stringify(C.presidentOath.state())); ok(!!w && w.phase === "oath", "they stand in front of the house after " + (t == null ? "never" : t.toFixed(0) + " s")); if (!w) finish();
  for (const k in w.P) console.log("   ", k, w.P[k] && [w.P[k].name, w.P[k].job, w.P[k].pos.x - s.cx, w.P[k].pos.y, w.P[k].pos.z - s.cz].map((v) => (typeof v === "number" ? v.toFixed(2) : v)).join(" ")); ok(!vp || w.P.man === vp, "the Vice President himself");
  await run(3); const hand = (ch, side) => { const part = side === "l" ? ch.parts.la : ch.parts.ra, low = part.userData.low, h = low.userData.hand || low.children[low.children.length - 1], v = new THREE.Vector3(); ch.group.updateMatrixWorld(true); h.getWorldPosition(v); return v; }, b = w.book.position, l = hand(w.P.man.char, "l"), r = hand(w.P.man.char, "r"), d = l.distanceTo(b); ok(d < 0.22, "his hand is on the book (" + (d * 100).toFixed(0) + " cm from its middle)"); ok(r.y > l.y + 0.2, "the other one is up (" + ((r.y - l.y) * 100).toFixed(0) + " cm higher)");
  const e = await run(110, () => C.presidentOath.state().phase === "none" && C.presidentOath.state().going === 0); ok(e != null, "and they are in again after " + (e == null ? "never" : e.toFixed(0) + " s") + " (" + JSON.stringify(C.presidentOath.state().last) + ")"); ok(!pops.length, "nobody appears, jumps or vanishes in view: " + (pops.slice(0, 4).join("; ") || "none")); const bad = W.errors.filter((q) => /oath|president_staff/.test(String(q.stack || q))); ok(!bad.length, "no error of ours: " + bad.slice(0, 2)); finish();
}
