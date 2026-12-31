#!/usr/bin/env node
/* ============================================================
   tools/wayout-check.mjs — HOW YOU GET AWAY (city/wayout.js).
   Plain node, no browser (the world: tools/fivestar-check.mjs; the real
   wanted.js, law.js, brain.js and armyhunt.js).

     A. they look for a description: this car, these clothes
     B. somebody who sees you change tells it
     C. a crowd, a uniform
     D. the border
     E. hands up
   Exit 0 = ok.
============================================================ */
import { world } from "./fivestar-check.mjs";
let fails = 0, passes = 0;
function ok(c, m) { if (c) { passes++; console.log("  ok " + m); } else { fails++; console.log("  FAIL " + m); } }
const mk = (o) => { const W = world(Object.assign({ files: ["src/city/wayout.js"] }, o)); W.CBZ.cityOutfitRev = 1; W.CBZ.game.cityOutfitId = "street"; W.K = W.CBZ.wayOut; W.S = () => W.CBZ.game; W.cop = (x, z, yaw) => { const c = { kind: "cop", pos: { x, y: 0, z }, group: { rotation: { y: yaw } }, hp: 100 }; W.CBZ.cityCops.push(c); return c; }; return W; };
const PA = (W) => { W.P.isPlayer = true; return W.P; };
const car = (color) => ({ color, model: {} }), start = (W, stars) => { W.S().wanted = stars; W.S().heat = [0, 400, 800, 2000, 5000, 60000][stars]; W.S().cityLastKnown = { x: W.P.pos.x, z: W.P.pos.z, t: 0 }; };
// somebody has you in sight for a moment, then nobody
const seenThenLost = (W) => { const s = W.soldier(W.P.pos.x, W.P.pos.z + 12, Math.PI); W.secs(2); s.dead = true; W.CBZ.cityArmy.length = 0; W.secs(4); };

console.log("A. the description");
{
  const W = mk(); start(W, 5); const red = car(0xff0000); W.P.driving = true; W.P._vehicle = red; seenThenLost(W); ok(W.K.k() === 1 && W.K.range(75, "army") === 75, "the same red car: they know it as far as they see it"); W.P._vehicle = car(0x222222); W.secs(1); ok(W.K.k() < 0.2 && W.K.range(75, "army") < 12, "another car, and nobody saw you change: known from " + W.K.range(75, "army").toFixed(0) + " m on, not 75"); ok(W.notes.some((n) => /a different car now/.test(n)), "you are told: " + W.notes[W.notes.length - 1]);
  W.P._vehicle = red; W.secs(1); red.color = 0x2b2f36; W.secs(0.5); ok(W.K.k() < 0.2, "the same car in another colour, from the chop shop: the same");
  // the man who sprayed it stands beside it, and his living is that he saw nothing. A customer of the street's is another matter
  for (const [who, quiet, lot] of [["and the man at the chop shop does not ring anybody", true, { kind: "chop" }], ["a passer-by beside you does", false, null], ["a shopkeeper in his door does", false, { kind: "food" }]]) { const Q = mk(), c = car(0x992222); Q.P.driving = true; Q.P._vehicle = c; start(Q, 4); seenThenLost(Q); Q.CBZ.cityPeds.push({ name: "He", job: "clerk", vendor: lot, hp: 100, dead: false, pos: { x: Q.P.pos.x + 4, y: 0, z: Q.P.pos.z }, group: { rotation: { y: -Math.PI / 2 } } }); c.color = 0x2b2f36; Q.secs(16); ok(quiet ? Q.K.k() < 0.2 : Q.K.k() > 0.9, who + " (" + Q.K.k().toFixed(2) + ")"); }
  const X = mk(); start(X, 5); seenThenLost(X); X.S().cityOutfitId = "fit2"; X.S().cityOutfitId = "suit"; X.secs(1); ok(X.K.k() < 0.3 && X.K.range(75, "army") < 22, "on foot in other clothes: from " + X.K.range(75, "army").toFixed(0) + " m"); ok(X.K.range(48, "police") >= 9, "close up they know your face"); const st = X.CBZ.cityEvadeState; const hold = (W2) => { let t = 0; const h = W2.S().heat; while (W2.S().heat === h && t < 60) { W2.secs(0.5); t += 0.5; } return t; };
  const a = mk(); start(a, 5); seenThenLost(a); const b = mk(); start(b, 5); seenThenLost(b); b.S().cityOutfitId = "fit2"; const ta = hold(a), tb = hold(b); ok(tb < ta - 5, "and they give you up sooner: " + tb.toFixed(0) + " s instead of " + ta.toFixed(0));
  const s = X.soldier(0, 40, Math.PI); X.secs(3); ok(!X.CBZ.armyEyes.sees(), "a soldier 40 m off looks straight at you and does not know you"); s.pos.z = 8; X.secs(1.5); ok(X.CBZ.armyEyes.sees() && X.K.k() === 1, "8 m off he does, and now this is what you look like");
  const Y = mk(); start(Y, 2); seenThenLost(Y); const c = Y.cop(0, 30, Math.PI), LAW = Y.CBZ.cityLaw; ok(LAW.sight(c, PA(Y), 40, false), "an officer 30 m off knows you"); Y.S().cityOutfitId = "fit9"; Y.secs(1); ok(!LAW.sight(c, PA(Y), 40, false) && LAW.sight(c, PA(Y), 40, true), "in other clothes he does not notice you; one who is on your heels is not fooled");
}
{
  // a gun on the roof is a gun on the roof, in any colour (city/modshop.js car.mods); without it the paint counts again
  const go = (mods, then) => { const Q = mk(), c = car(0x992222); c.mods = mods; Q.P.driving = true; Q.P._vehicle = c; start(Q, 4); seenThenLost(Q); then(c); Q.secs(1); return Q.K.k(); }; const spray = (c) => { c.color = 0x2b2f36; };
  ok(go({ turret: true }, spray) === 1, "a turret on it: no paint hides that"); ok(go({ launcher: { ammo: 4 } }, spray) === 1, "nor rockets"); ok(go({ turret: true }, (c) => { spray(c); c.mods.turret = false; }) < 0.2, "taken off, and in another colour: another car"); ok(go({}, (c) => { spray(c); c.mods.turret = true; }) < 0.2, "bolted on since they saw it: they are not looking for one with a gun"); const h = go({ armor: "heavy" }, spray), l = go({}, spray); ok(h > l && h < 0.5, "heavy armour: known from closer than a gun, further than plain paint (" + (75 * h).toFixed(0) + " m, not " + (75 * l).toFixed(0) + ")");
}
{
  // the counter runs by itself: 2126 in two minutes of the real page, and the army took you for a man in disguise from the first second
  const Q = mk(); start(Q, 5); seenThenLost(Q); for (let i = 0; i < 60; i++) { Q.CBZ.cityOutfitRev++; Q.secs(0.2); } ok(Q.K.k() === 1 && !Q.notes.some((n) => /clothes/.test(n)), "dressed again and again in the same clothes: you have not changed (" + Q.K.k() + ")");
}
console.log("B. a witness");
{
  const W = mk(); start(W, 3); seenThenLost(W); const q = { pos: { x: 6, y: 0, z: 6 }, group: { rotation: { y: -2.35 } }, hp: 100, job: "clerk" }; W.CBZ.cityPeds.push(q); W.S().cityOutfitId = "fit2"; W.secs(1); ok(W.K.state().telling === 1 && W.K.k() < 0.3, "somebody watched you change: " + W.notes[W.notes.length - 1]); W.secs(11); ok(W.K.k() === 1, "ten seconds later they know: " + W.notes[W.notes.length - 1]);
  const X = mk(); start(X, 3); seenThenLost(X); const p = { pos: { x: 6, y: 0, z: 6 }, group: { rotation: { y: -2.35 } }, hp: 100 }; X.CBZ.cityPeds.push(p); X.S().cityOutfitId = "fit2"; X.secs(1); p.ko = 30; X.secs(12); ok(X.K.k() < 0.3, "unless he cannot tell it"); const Y = mk(); start(Y, 3); seenThenLost(Y); Y.CBZ.cityPeds.push({ pos: { x: 6, y: 0, z: 6 }, group: { rotation: { y: 0.8 } }, hp: 100 }); Y.S().cityOutfitId = "fit2"; Y.secs(1); ok(Y.K.state().telling === 0, "or was looking the other way");
  const Z = mk(); start(Z, 5); const s = Z.soldier(0, 12, Math.PI); Z.secs(2); Z.S().cityOutfitId = "fit2"; Z.secs(4); ok(Z.K.k() === 1, "changing while they have you in sight changes nothing");
}
console.log("C. a crowd, a uniform");
{
  const W = mk(); start(W, 5); seenThenLost(W); const r0 = W.K.range(75, "army"); for (let i = 0; i < 7; i++) W.CBZ.cityPeds.push({ pos: { x: Math.cos(i) * 4, y: 0, z: Math.sin(i) * 4 }, group: { rotation: { y: 0 } }, hp: 100 }); W.secs(1.5); const r1 = W.K.range(75, "army"); ok(r1 < r0 * 0.6, "in the middle of seven people: " + r1.toFixed(0) + " m instead of " + r0); W.P.speed = 6; W.secs(1.5); ok(W.K.range(75, "army") === 75, "running, you stand out");
  const X = mk(); start(X, 5); seenThenLost(X); X.S().cityOutfitId = "fit3"; X.secs(1); const p = X.K.range(75, "army"); X.CBZ.cityDisguiseOrg = () => "army"; ok(X.K.range(75, "army") < p && X.K.range(75, "police") === p, "in a soldier's clothes a soldier comes to within " + X.K.range(75, "army").toFixed(0) + " m; a policeman does not care");
}
console.log("D. the border");
{
  const W = mk({ army: true }); W.CBZ.cityRaiseStars = (n) => { W.S().wanted = n; W.S().heat = 5000; }; W.CBZ.countryAt = (x) => (x > 1000 ? "salt" : "republic"); W.P.pos.set(300, 0, 160); start(W, 5); W.S().heat = 90000; W.secs(30); const cols = W.CBZ.armyHunt.columns().length; W.P.pos.set(1100, 0, 160); W.secs(3); ok(W.S().wanted <= 2, "five stars, over the border: two at most (" + W.notes[W.notes.length - 1] + ")"); ok(cols > 0 && W.CBZ.armyHunt.columns().every((c) => c.state === "home"), "their columns turn round");
  W.S().wanted = 0; W.S().heat = 0; W.secs(2); W.CBZ.worldDay = () => 1; W.P.pos.set(300, 0, 160); W.secs(3); ok(W.S().wanted === 4, "back the next day: " + W.S().wanted + " stars. " + W.notes[W.notes.length - 1]); const X = mk(); X.CBZ.countryAt = (x) => (x > 1000 ? "salt" : "republic"); X.CBZ.cityRaiseStars = (n) => { X.S().wanted = n; }; let d = 0; X.CBZ.worldDay = () => d; start(X, 4); X.secs(2); X.P.pos.set(1100, 0, 0); X.secs(3); X.S().wanted = 0; X.S().heat = 0; X.secs(2); d = 5; X.P.pos.set(0, 0, 0); X.secs(3); ok(X.S().wanted === 0, "after five days nobody remembers");
}
console.log("E. hands up");
{
  const W = mk(); let bust = null; W.CBZ.cityBust = (o) => { bust = o; W.S().busted = true; }; const fx = []; start(W, 5); const s = W.soldier(0, 30, Math.PI); W.secs(1); ok(W.K.handsUp(), "a soldier in front of you: your hands go up"); W.secs(1); ok(W.CBZ.armyEyes.hit(180, { kind: "bullet" }, s) === 0, "nobody shoots"); W.secs(4); ok(bust && bust.peaceful, "they come and take you, and you keep more than half of it");
  const X = mk(); let b2 = null; X.CBZ.cityBust = (o) => { b2 = o; }; start(X, 5); X.soldier(0, 30, Math.PI); X.secs(1); X.K.handsUp(); X.secs(1); X.P.pos.x += 3; X.secs(5); ok(!b2 && !X.K.holding(), "you run: it is off");
}
console.log((fails ? "WAYOUT: " + fails + " FAILED, " : "WAYOUT: OK ") + passes + " passed"); process.exit(fails ? 1 : 0);
