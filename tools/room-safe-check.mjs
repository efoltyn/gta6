#!/usr/bin/env node
/* tools/room-safe-check.mjs — THE SAFE IN A RENTED ROOM: every dollar has a place.

   city/roomsafe.js against a stub motel: money goes in and out, the room runs
   out, another room is taken, the game is closed and opened, somebody breaks in;
   after each, what is in his pocket, the safe, the motel's books and the
   thief's pocket is the same total. And the box stands under the coat rail
   whichever way the motel faces.      node tools/room-safe-check.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0, n = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? "  ok    " : "  FAIL  ") + m); };
function world(o) {
  o = o || {};
  const upd = [], notes = [], S = { hour: 22, day: 4, till: 0, rent: null };
  const yaw = o.yaw || 0, nx = Math.round(Math.sin(yaw)), nz = Math.round(Math.cos(yaw)), O = { x: 100, z: 200 };
  const at = (x, z) => ({ x: O.x + x * Math.cos(yaw) + z * Math.sin(yaw), z: O.z - x * Math.sin(yaw) + z * Math.cos(yaw) });      // three's rotation.y
  const rec = (label, dx) => ({ label, nx, nz, gy: 1, hide: at(dx + 0.75, -0.35), _spot: at(dx + 1.87, -2.72), _dx: dx });
  const lot = { cx: 100, cz: 200, kind: "motel", building: { vendor: { cash: 5 }, motelOf: { group: { parent: {} }, lets: [rec("4", 0), rec("7", 12)] } } };
  const CBZ = { CONFIG: {}, game: { mode: "city", state: "playing", cash: 1000, cityHomeStash: o.stash || {} }, player: { pos: { x: 400, y: 1, z: 200 } }, now: 0, colliders: [], cityPeds: [{ name: "Trey", archetype: "thug", kind: "civilian", cash: 3, pos: { x: 120, y: 0, z: 200 } }, { name: "kid", child: true, kind: "civilian", cash: 0, pos: { x: 101, y: 0, z: 200 } }],
    onUpdate: (k, f) => upd.push(f), cityHour: () => S.hour, dayCount: () => S.day, dayTime: () => S.day + (((S.hour - 6) / 24) % 1 + 1) % 1, hash01: () => (S.roll == null ? 0.99 : S.roll), cityLodgingRental: () => S.rent, interactions: { z: [], registerZone(d) { this.z.push(d); }, describe() {} },
    nightStreet: { hunters: () => (S.hunted ? [{}] : []) }, cityTill: { deposit: (l, v) => (l === lot && v > 0 ? (S.till += Math.floor(v), Math.floor(v)) : 0) }, sfx() {} };
  CBZ.phoneNotify = (o) => notes.push(o.text); CBZ.city = { arena: {}, note: (t) => notes.push(t), addCash: (v) => { CBZ.game.cash += v; }, spend: (v) => (CBZ.game.cash >= v ? ((CBZ.game.cash -= v), true) : false) };
  const win = { CBZ, console, Math, WeakMap }; win.window = win; vm.runInNewContext(fs.readFileSync(path.join(ROOT, "src/city/roomsafe.js"), "utf8"), win);
  const W = { CBZ, S, notes, lot, g: CBZ.game, safe: CBZ.cityRoomSafe, tick: (k) => { for (let i = 0; i < (k || 2); i++) for (const f of upd) f(0.6); }, rent: (l) => { S.rent = l ? { lot, room: { n: l }, until: 9 } : null; W.tick(); }, zone: () => CBZ.interactions.z[0], at, total: () => CBZ.game.cash + W.box() + S.till + lot.building.vendor.cash + CBZ.cityPeds.reduce((a, p) => a + p.cash, 0), box: () => Object.values(CBZ.game.cityHomeStash).reduce((a, s) => a + (s.cash || 0), 0) };
  return W;
}
{ const W = world(), T = W.total(); W.tick(); ok(W.zone() && !W.zone().find(100, 200, {}), "no room, no safe");
  W.rent("4"); W.safe.put(); ok(W.g.cash === 0 && W.safe.cash() === 1000, "one tap: all of it in the box"); W.g.cash += 0; W.safe.take(); ok(W.g.cash === 1000 && W.safe.cash() === 0 && W.total() === T, "one hold: all of it back");
  W.safe.put(); W.rent(null); ok(W.S.till === 1000 && W.g.cash === 0 && W.box() === 0 && W.total() === T && /ours now/.test(W.notes.at(-1)), "past noon it is the motel's, in its own books, and he is told"); }
{ const W = world(), T = W.total(); W.rent("4"); W.safe.put(); W.rent("7"); ok(W.g.cash === 1000 && W.S.till === 0 && W.safe.state().label === "7" && W.total() === T, "another room at the same desk: he is handed what was in the first"); }
{ const W = world({ stash: { "room:100,200:4": { cash: 640, guns: [] }, "5,5": { cash: 77, guns: ["Pistol"] } } }), T = W.total(); W.tick(); ok(W.g.cash === 1640 && W.total() === T && W.g.cityHomeStash["5,5"].cash === 77, "after a reload the room is gone, the money is in his pocket, and the safe at home is untouched"); }
{ const W = world(), T = W.total(); W.rent("4"); W.safe.put(); W.S.roll = 0.2; W.S.hour = 3.1; W.tick(); ok(!W.safe.state().forced, "an ordinary night, a thousand dollars: nobody comes");
  W.S.hunted = true; W.S.hour = 4; W.tick(); ok(!W.safe.state().forced, "(asked once a night)"); W.S.day = 5; W.CBZ.player.pos.x = W.at(1, 0).x; W.CBZ.player.pos.z = W.at(1, 0).z; W.tick(); ok(!W.safe.state().forced, "somebody after him, but he is in the room"); W.S.hour = 23; W.tick(); W.CBZ.player.pos.x = 400; W.S.day = 6; W.S.hour = 8; W.tick();
  ok(W.safe.state().forced && W.safe.cash() === 0 && W.CBZ.cityPeds[0].cash === 1003 && W.CBZ.cityPeds[1].cash === 0 && W.total() === T, "somebody after him, and he sleeps somewhere else that night (the clock skips three o'clock): it is forced, and the money is on a grown man's person"); W.g.cash = 50; ok(W.safe.put() === 0, "a forced safe keeps nothing"); }
{ let c = 0; const W = world(); W.rent("4"); W.safe.put(); let s = 7; W.S.hour = 3; for (let d = 0; d < 400; d++) { W.S.day = 100 + d; s = (s * 16807) % 2147483647; W.S.roll = s / 2147483647; const was = W.safe.state(); if (was.forced) { c++; W.rent(null); W.rent("4"); W.g.cash = 1000; W.safe.put(); } W.tick(1); } ok(c > 8 && c < 50, "left alone a night at a time, a thousand dollars goes missing about one night in " + Math.round(400 / Math.max(1, c))); }
for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const W = world({ yaw }); let worst = 0, face = 0; for (const r of W.lot.building.motelOf.lets) { const p = W.safe.place(r); worst = Math.max(worst, Math.hypot(p.x - r._spot.x, p.z - r._spot.z)); const f = W.at(r._dx + 0.87, -2.72); face = Math.max(face, Math.hypot(p.x + Math.sin(p.yaw) - f.x, p.z + Math.cos(p.yaw) - f.z)); } ok(worst < 1e-6 && face < 1e-6, "a motel facing " + Math.round(yaw * 180 / Math.PI) + " degrees: under the rail in both rooms, its door to the room"); }
{ const W = world(); W.rent("4"); const p = W.safe.place(W.lot.building.motelOf.lets[0]), z = W.zone(); ok(z.find(p.x, p.z, { pos: { y: 1 } }) && !z.find(p.x + 3, p.z, { pos: { y: 1 } }) && !z.find(p.x, p.z, { pos: { y: 6 } }), "it answers a hand within reach, on its own floor"); W.lot.building.motelOf = { group: { parent: null }, lets: [] }; W.S.rent = { lot: W.lot, room: { n: "4" } }; W.safe.put; W.tick(); ok(!z.find(p.x, p.z, { pos: { y: 1 } }) && W.safe.state(), "the building put away while he is far off: the box is still his"); }
console.log(bad ? "\nFAIL " + bad + " of " + n : "\nALL " + n + " checks pass"); process.exit(bad ? 1 : 0);
