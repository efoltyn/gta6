#!/usr/bin/env node
/* tools/guard-bump-check.mjs: A SHOULDER IS NOT AN ATTACK.

   Page run 2026-12-22: visitors on their way to the President walked into a gate
   officer's back, he remembered them as his attackers, and one was shot dead at
   that gate. Plain node, the real contact code (systems/humancontact.js) and the
   real question a guard's post brain asks (city/security.js
   citySecurityIntruder), nobody else:
     a stranger walks, runs or is swept into a guard     nobody is his target
     you bump him once, twice                            a look
     you keep at it, or throw your weight into him       now you are
     you are the President                               your own men never mind
     a man in the street is bumped                       he minds, as ever
     node tools/guard-bump-check.mjs [humancontact.js]   exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
const at = (p) => new URL("../src/" + p, import.meta.url), HC = process.argv[2] || at("systems/humancontact.js");
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
function world() {
  const ctx = { console, Math }; ctx.window = ctx; const upd = [];
  const CBZ = ctx.CBZ = { game: { mode: "city", state: "playing", wanted: 0 }, player: { pos: { x: 90, y: 0, z: 90 }, radius: 0.55, speed: 0 }, onUpdate: (o, fn) => upd.push([o, fn]), cityPeds: [], cityCops: [], citySecurity: [], now: 0, city: {} };
  CBZ.city.playerActor = { isPlayer: true, pos: CBZ.player.pos, name: "you" };
  vm.createContext(ctx); for (const f of [at("systems/spatialgrid.js"), HC, at("city/security.js")]) vm.runInContext(readFileSync(f, "utf8"), ctx);
  const body = (o) => { const p = Object.assign({ pos: { x: 0, y: 0, z: 0 }, group: { rotation: { y: 0 }, position: {} }, target: { set() {} }, hp: 100, aggr: 0.3, state: "idle", radius: 0.42 }, o); CBZ.cityPeds.push(p); return p; };
  const tick = (s) => { for (let t = 0; t < s; t += 1 / 30) { CBZ.now += 33; for (const [, fn] of upd.sort((a, b) => a[0] - b[0])) { try { fn(1 / 30); } catch (e) {} } } };
  return { CBZ, body, tick, react: (a, source, severity) => CBZ.humanContact.react(a, { mode: "city", source, kind: "shoved", severity }) };
}
const guards = [["gate officer", { kind: "security", _post: {}, armed: true, weapon: "SMG" }], ["shop guard", { kind: "security", armed: true, weapon: "Pistol" }], ["posted soldier", { kind: "civilian", _post: {}, armed: true, weapon: "Rifle" }]];
for (const [name, o] of guards) {
  for (const [how, sev] of [["walks into his back", 0.5], ["stumbles into him at a run", 0.75], ["is swept into him by the crowd", 1]]) {
    const w = world(), g = w.body(Object.assign({ name }, o)), p = w.body({ kind: "civilian", name: "a reporter", pos: { x: 1, y: 0, z: 0 } });
    w.react(g, p, sev); ok(w.CBZ.citySecurityIntruder(g) !== p && g.rage !== p && !g.fear, name + ": a reporter " + how + ", and is nobody's target");
  }
  const w = world(), g = w.body(Object.assign({ name }, o)), you = w.CBZ.city.playerActor, step = () => { w.react(g, w.CBZ.city.playerActor, 0.5); const t = w.CBZ.citySecurityIntruder(g); w.tick(3); return t; };
  const one = step(), two = step(), three = step(); ok(!one && !two && three === you, name + ": you shove past him once, twice: a look; the third time he acts");
  const w2 = world(), g2 = w2.body(Object.assign({ name }, o)); w2.react(g2, w2.CBZ.city.playerActor, 1); ok(w2.CBZ.citySecurityIntruder(g2) === w2.CBZ.city.playerActor, name + ": you run him down: he acts at once");
  const w3 = world(), g3 = w3.body(Object.assign({ name }, o)); w3.CBZ.isSittingPresident = () => true; for (let k = 0; k < 5; k++) { w3.react(g3, w3.CBZ.city.playerActor, 0.5); w3.tick(3); } ok(!w3.CBZ.citySecurityIntruder(g3), name + ": you are the President and brush him five times: never his target");
}
{ const w = world(), a = w.body({ kind: "civilian", name: "a man" }), b = w.body({ kind: "civilian", name: "b" }); w.react(a, b, 0.5); ok(a.mem === b && a.alarmed > 0, "a man in the street still remembers who walked into him"); }
console.log(fails ? "GUARD-BUMP: FAIL " + fails : "GUARD-BUMP: OK"); process.exit(fails ? 1 : 0);
