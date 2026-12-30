#!/usr/bin/env node
/* ============================================================
   tools/known-check.mjs — WHO SAW IT, WHO TELLS (city/known.js).
   Plain node, no browser (the world: tools/lib/hunt-world.mjs). The price and
   the visitors, with the real politics.js: tools/president-meet-check.mjs.

     A. who really saw it: eyes, walls, sleep, light
     B. News One has it when a witness has told it, not the same second
     C. nobody left to tell it: nobody hears of it
     D. nobody saw it: a plumber is not missed, a senator is, a day later
     E. a man who said no to you may tell it, by what he thinks of you
     F. somebody who got away tells it himself
     G. a load in the middle
     H. what the President does himself: a threat behind a closed door is no news
   Exit 0 = ok.
============================================================ */
import { world } from "./lib/hunt-world.mjs";
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const news = (W) => W.emits.filter((e) => e.k === "act" && e.d.headline).map((e) => ({ h: e.d.headline, s: e.d.sub, t: e.t, d: e.d }));
const W_ = (o) => world(Object.assign({ hunted: true, known: true }, o || {}));

console.log("A. who saw it");
{
  const W = W_({ walls: [[10, 6, 30, 6]] }), K = W.CBZ.known, t = W.mkPed("Dale Morrow", 20, 0, { job: "plumber" }), at = (n, x, z, yaw, e) => { const p = W.mkPed(n, x, z, Object.assign({ job: "clerk" }, e)); p.group.rotation.y = yaw; return p; };
  const near = at("near", 24, -4, 0), far = at("far, looking", 20, -30, 0), away = at("far, looking away", 24, -30, Math.PI), wall = at("behind the wall", 20, 10, Math.PI), sleep = at("asleep", 22, -3, 0, { asleep: true }), ko = at("on the floor", 23, -3, 0, { ko: 3 });
  const n = () => K.seers(t, { loud: false }).map((q) => q.name).join(", "); ok(n() === "near, far, looking", "they saw it: " + n()); ok(!K.seers(t).includes(W.detail[0]), "your own agents are not witnesses"); W.light = 0.03; ok(n() === "near" || n() === "", "in the dark: " + (n() || "nobody")); 
}
console.log("B. when it is told");
{
  const W = W_(), t = W.mkPed("Dale Morrow", 14, 0, { job: "plumber" }), a = W.mkPed("Ann", 18, 3, { job: "clerk" }), b = W.mkPed("Ben", 18, -3, { job: "clerk" }); for (const q of [a, b]) q.group.rotation.y = -Math.PI / 2;
  W.CBZ.hunted.decide = () => "freeze"; W.order("kill", t); W.until(() => { if (W.CBZ.hunted.quit(t)) W.order("kill", t); return t.dead; }, 20); const t0 = W.clock; W.secs(1); const act = W.acts.filter((x) => x.verb === "kill"); ok(t.dead && act.length === 1 && act[0].by === "president" && act[0].witnesses === 2 && act[0].quiet, "it is counted once, with the two who saw it"); ok(news(W).length === 0, "and News One does not have it yet");
  W.until(() => news(W).length, 70); const N = news(W)[0]; ok(N && N.t - t0 > 15, "it has it " + (N ? (N.t - t0).toFixed(0) : "never") + " s later: " + (N && N.h) + ". " + (N && N.s)); ok(W.emits.some((e) => e.k === "order-known" && e.d.known === "seen" && e.d.seen === 2), "the crowds hear the same event"); W.secs(90); ok(news(W).length === 1, "once");
}
console.log("C. nobody left to tell it");
{
  const W = W_(), K = W.CBZ.known, t = W.mkPed("Dale Morrow", 14, 0, { job: "plumber", dead: true }), a = W.mkPed("Ann", 18, 3, { job: "clerk" }), b = W.mkPed("Ben", 18, -3, { job: "clerk" }); for (const q of [a, b]) q.group.rotation.y = -Math.PI / 2; const r = K.deed({ verb: "kill", how: "killed", ped: t, by: "president", inst: "ss", act: true }); ok(r.seen === 2 && K.pending()[0].canTell === 2, "two could tell it"); a.dead = true; b.restraint = { state: "cuffed" }; W.secs(80); ok(!news(W).length && r.known == null && r.silenced, "one dead, one in cuffs: nobody hears of it");
}
console.log("D. nobody saw it");
{
  const W = W_({ day: 3 }), K = W.CBZ.known, a = K.deed({ verb: "kill", how: "killed", ped: W.mkPed("Dale Morrow", 14, 0, { job: "plumber", dead: true }), P: { id: "met:1", notable: 0.1 }, by: "president", inst: "ss" }), b = K.deed({ verb: "kill", how: "killed", ped: W.mkPed("Lena Ortiz", 90, 0, { gender: "f", dead: true }), P: { id: "sen:1", name: "Lena Ortiz", title: "Senator", notable: 0.6, kind: "sen", gender: "f" }, by: "cia", inst: "cia" }); W.secs(120); ok(!news(W).length, "two minutes later nobody knows of either"); W.day = 4; W.secs(3); ok(news(W).length === 1 && b.known === "missing" && a.known == null, "a day later: " + (news(W)[0] || {}).h + ". " + (news(W)[0] || {}).s); ok((W.events || []).length === 1 && W.events[0].scandal > 0, "and it costs you then");
}
console.log("E. a man who said no");
{
  const run = (loyal) => { let told = 0, line = null; for (let i = 0; i < 20; i++) { const W = W_({ loyal }); W.CBZ.command = { issue: (f, men, v, t) => ({ obey: [], refuse: men, turn: [], hesitate: [] }), use() {}, on() {} }; const t = W.mkPed("Dale " + i, 14, 0, { job: "plumber", _sid: "d" + i }); W.order("kill", t); W.secs(130); if (news(W).length) { told++; line = news(W)[0].h + ". " + news(W)[0].s; } } return { told, line }; };
  const bad = run(20), good = run(95); ok(bad.told >= 12, "agents who think little of you: " + bad.told + " of 20 times it is told. " + bad.line); ok(good.told <= 4, "agents who believe in you: " + good.told + " of 20");
}
console.log("F. he got away");
{
  const box = [[20, -90, 20, 12], [20, 12, 34, 12], [26, 18, 60, 18], [34, 12, 34, -20]]; const run = (kill) => { const W = W_({ walls: box, guns: false }), t = W.mkPed("Marco Bell", 16, 10, { job: "clerk" }); W.order("kill", t); W.step(3); const s = W.CBZ.manhunt.of(t).prey; s.knows = true; s.act = "stay"; W.walks(t, [[18, 14], [24, 15], [40, 15], [40, -60]], 7.5); W.until(() => W.emits.some((e) => e.k === "guards-lost"), 150); if (kill) t.dead = true; W.secs(70); return W; };
  const a = run(false), b = run(true); ok(news(a).length === 1 && /says the President's men came to kill him/.test(news(a)[0].h), "he tells it himself: " + (news(a)[0] || {}).h + ". " + (news(a)[0] || {}).s); ok(!news(b).length, "dead before he could: silence"); ok(!a.acts.some((x) => x.verb === "kill"), "and nobody is counted as killed");
}
console.log("G. a load");
{
  const W = W_(), t = W.mkPed("Dale Morrow", 14, 0, { job: "plumber", dead: true }), a = W.mkPed("Ann", 18, 3, { job: "clerk" }); a.group.rotation.y = -Math.PI / 2; W.CBZ.known.deed({ verb: "kill", how: "killed", ped: t, by: "president", inst: "ss" }); const Y = W_({ memory: JSON.parse(JSON.stringify(W.memory)) }); Y.secs(30); ok(news(Y).length === 1, "saved before it was told, loaded: it still comes out: " + (news(Y)[0] || {}).h);
}
console.log("H. he does it himself");
{
  const seat = (o) => { const W = W_(o); W.CBZ.gov = { holds: () => ({ kind: "country", id: "republic" }) }; W.CBZ.politics.owns = () => true; return W; };
  const room = [[8, -6, 30, -6], [8, 6, 30, 6], [30, -6, 30, 6], [8, -6, 8, 6]], sec = (W) => W.mkPed("Imani Sato", 14, 0, { job: "press secretary", _presStaff: "press", _iOnly: true });
  { const W = seat({ walls: room }), t = sec(W); for (let i = 0; i < 6; i++) W.mkPed("Reporter " + i, 10 + i * 2, 9, { job: "reporter" }); W.CBZ.known.mine("threaten", t); W.secs(200); const A = W.acts.filter((a) => a.verb === "threaten"); ok(!news(W).length && A.length === 1 && A[0].witnesses === 0 && A[0].quiet === true, "the press secretary threatened behind a closed door, six reporters outside it: no news, nobody the wiser"); }
  { const W = seat({ walls: room }), t = sec(W); for (const j of ["chief", "aide"]) W.mkPed("Staff " + j, 17, 2, { job: "aide", _presStaff: j }); W.CBZ.known.mine("threaten", t); W.secs(200); ok(!news(W).length, "his own staff hear it and keep it to themselves"); }
  { const W = seat(), t = sec(W); for (let i = 0; i < 3; i++) W.mkPed("Reporter " + i, 12 + i * 2, 4, { job: "reporter" }); W.CBZ.known.mine("threaten", t); W.secs(10); const at = news(W).length; W.secs(60); const N = news(W)[0]; ok(!at && N && /President threatens/.test(N.h) && /3 people heard/.test(N.s), "before three reporters: not at once, then " + (N && N.h) + ". " + (N && N.s)); }
  { const W = seat({ walls: room }), t = W.mkPed("Dale Morrow", 14, 0, { job: "plumber", dead: true }); W.CBZ.known.mine("kill", t); W.secs(200); ok(!news(W).length, "shot by his own hand where nobody sees or hears it: nobody knows"); }
}
const long = []; { const W = W_(), K = W.CBZ.known; for (const how of ["killed", "detained", "refused", "lost"]) for (const inst of ["ss", "police", "fbi", "cia", "army"]) { K.deed({ verb: how === "detained" ? "detain" : "kill", how, P: { id: "x" + how + inst, name: "Persephone Lindqvist", title: "Senator", notable: 0.7, gender: "f" }, by: "president", inst, tellers: [{ anyone: true }] }); } W.secs(140); for (const n of news(W)) if (n.h.length > 78 || /[—–·•]/.test(n.h + n.s) || n.h[0] !== n.h[0].toUpperCase()) long.push(n.h); ok(!long.length && news(W).length === 20, "twenty headlines, short and plain: " + (long[0] || news(W)[3].h)); }
console.log((fails ? "KNOWN: " + fails + " FAILED, " : "KNOWN: OK ") + passes + " passed");
process.exit(fails ? 1 : 0);
