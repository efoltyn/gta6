#!/usr/bin/env node
/* tools/night-danger-check.mjs — THE STREET AFTER DARK, IN NODE.

   The real brain (systems/brain.js), the real demand ladder (city/ladder.js),
   the real tiredness (city/hunger.js) and city/nightstreet.js, on a street of
   plain bodies that walk where they are told at the speeds peds.js gives them.
   A scripted player walks, stops, pays, runs, draws, puts his light on them,
   is beaten, sleeps. No picture, no rig, no pathfinding round walls.

     node tools/night-danger-check.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0, n = 0;
const ok = (c, what) => { n++; if (!c) bad++; console.log((c ? "  ok    " : "  FAIL  ") + what); };
const sec = (t) => console.log("\n" + t);

function vec(x, z) { return { x, y: 0, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } }; }

/* One street. x runs along it; a lamp stands at x = 0 and at x = 400, and
   everything between them is black. */
export function street(o) {
  o = o || {};
  const upd = [], said = [], S = { hour: o.hour == null ? 1 : o.hour, day: o.day || 3, now: 0, beam: { on: false }, vit: "ok", sfx: {}, faded: 0, offence: [] };
  const P = { isPlayer: true, pos: vec(o.x == null ? 60 : o.x, 0), group: null, dead: false, speed: 0, hp: 200, maxHp: 200, stamina: 100, maxStamina: 100, _phys: { down: 0 }, driving: false };
  P.group = { position: P.pos, rotation: { y: 0 } };
  const lampAt = o.lamps || [0, 400];
  const CBZ = {
    CONFIG: {}, CITY: { hungerDrain: 0, starveDmg: 0, staminaMax: 100, ambientCops: 7, patrolCars: 4, tireExhaustDmg: 1.4, tireRest: 5, tireNight: 0.07 },
    game: { mode: "city", state: "playing", elapsed: 0, cash: o.cash == null ? 900 : o.cash, wanted: 0, tired: 0, invuln: 0, cityInv: {} },
    player: P, playerChar: {}, keys: {}, cam: { yaw: 0 }, camera: { position: vec(0, 0) }, now: 0,
    onUpdate: (ord, f) => upd.push({ ord, f, i: upd.length }), onAlways: (ord, f) => upd.push({ ord, f, i: upd.length }),
    cityPeds: [], cityCops: [], cityCars: [], cityCamps: [], cityGangs: [],
    get nightAmount() { return S.hour >= 21 || S.hour < 5 ? 1 : S.hour >= 6.5 && S.hour < 19.5 ? 0 : 0.5; },
    cityHour: () => S.hour, dayPhase: () => (((S.hour - 6) / 24) % 1 + 1) % 1, /* the sky's day turns over at SIX in the morning, not at midnight (core/daynight.js: phase 0 is 06:00) */ dayCount: () => S.day - (S.hour < 6 ? 1 : 0), dayTime: () => CBZ.dayCount() + CBZ.dayPhase(), hourSeconds: () => 120,
    advanceClock: (d) => { S.hour += d * 24; while (S.hour >= 24) { S.hour -= 24; S.day++; } },
    lightAt: (x) => { let v = 0.04; for (const l of lampAt) v = Math.max(v, 0.95 * Math.max(0, 1 - Math.abs(x - l) / 13)); return S.beam.on ? Math.max(v, 0.5) : v; },
    nightTrack: (ob, x) => 0.5 + 0.5 * Math.max(0.23, Math.min(1, CBZ.lightAt(x))),
    nightSight: { inBeam: (B, x, z) => !!(B.on && B.hits && B.hits(x, z)), inside: () => 0 },
    playerFlashlight: { beam: S.beam },
    hash01: (x, z, s) => { const q = Math.sin(x * 127.1 + z * 311.7 + (s || 0) * 74.7) * 43758.5453; return q - Math.floor(q); },
    npcMintSafe: () => true, alleyGapAt: () => ({ w: 6, ax: 6, az: 40, inside: false }), wallBetween: () => false,
    cityHasGun: () => !!S.gun, isAimingWeapon: () => false, cityOwnsGun: () => !!S.owns, cityPlayerLevel: () => (o.level || 8),
    citySay: (p, l) => said.push([p && p.name, l]), sfx() {}, sfxAt: (k) => { S.sfx[k] = (S.sfx[k] || 0) + 1; }, shake() {},
    cityFleeFrom: (p, x, z) => { p.state = "flee"; const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz) || 1; p.target.set(p.pos.x + dx / d * 40, 0, p.pos.z + dz / d * 40); },
    cityPedFaceTo() {}, cityNpcOffense: (p, s, t) => S.offence.push(t), interactions: { list: [], register(k, d) { this.list.push(d); }, registerZone(d) { this.list.push(d); }, describe() {} },
    npcLife: { draftableCity: (p) => p.kind === "civilian" && !p.dead && !p.child && !p.controlled && !p._scene && !p.rage && !p.gang },
    cityIsChild: (p) => !!p.child, isProtectedActor: (p) => !!p.child,
    hmFade: (cb) => { S.faded++; cb(); }, cityExitVehicle: () => { P.driving = false; P._vehicle = null; },
    vitals: { state: () => (P.dead ? "dead" : S.vit), ko: () => { S.vit = "ko"; S.koT = 4; }, fall: () => { S.lame = 1; }, lame: () => (S.lame ? 0.8 : 1), cuffable: () => S.vit !== "ok", nudgeUp() {} },
    cityOwnsLot: () => false, rayColliders: (x, y, z, dx, dy, dz, m, out) => (o.open ? null : (out.t = 9, out)), speech: { say: (a, l) => { (a && a.pos ? said : (S.windows = S.windows || [])).push(a && a.pos ? [a.name, l] : l); return true; } },
    cityPanicAt: () => S.panic || 0, cityTagWitnesses: (x, z, sev, what, who) => { (S.seen = S.seen || []).push([what, who && who.name, !!(who && who._nightJob)]); }, economyMode: () => true,
  };
  CBZ.city = { playerActor: P, note: (t) => { S.note = t; }, big() {}, addCash: (v) => { CBZ.game.cash = Math.max(0, CBZ.game.cash + v); }, arena: { lots: [], shopLots: [], groundHeightAt: () => 0, districtAt: () => ({ kind: o.district || "projects" }), clampToCity() {} } };
  const win = { CBZ, console, Math, Date, performance: { now: () => S.now * 1000 }, setTimeout: (f) => f(), addEventListener() {} };
  win.window = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  for (const f of ["src/systems/brain.js", "src/city/ladder.js", "src/city/hunger.js", "src/city/nightstreet.js"]) {
    const p = path.join(ROOT, f); if (fs.existsSync(p)) vm.runInContext(fs.readFileSync(p, "utf8"), ctx, { filename: f });
  }
  if (CBZ.brain && CBZ.brain.seed) CBZ.brain.seed(77);
  upd.sort((a, b) => a.ord - b.ord || a.i - b.i);
  let id = 0;
  const T = { CBZ, P, S, said, vec,
    ped(x, z, q) {
      const pos = vec(x, z);
      const p = Object.assign({ name: "p" + id++, pos, group: { position: pos, rotation: { y: 0 }, visible: true }, target: vec(x, z), aggr: 0.5, hp: 100, maxHp: 100, state: "walk", kind: "civilian", archetype: "resident",
        baseSpeed: 2, speed: 0, pause: 0, dead: false, ko: 0, cash: 10, armed: false, weapon: null, fear: 0, alarmed: 0, reactCD: 0, ammo: 0 }, q || {});
      CBZ.cityPeds.push(p); return p;
    },
    crowd(k) { for (let i = 0; i < k; i++) T.ped(8 + (i * 47) % 330, (i % 2 ? 1 : -1) * (16 + (i * 13) % 16), { aggr: 0.3 + (i % 5) * 0.12 }); },
    // the player's legs: dir in m/s along x and z
    walk: { x: 0, z: 0 },
    step(dt) {
      S.now += dt; CBZ.now = S.now * 1000; CBZ.game.elapsed = S.now; S.hour += dt / 120; if (S.hour >= 24) { S.hour -= 24; S.day++; }
      if (S.vit !== "ok") { S.koT -= dt; if (S.koT <= 0) S.vit = "ok"; }
      const w = S.vit === "ok" && !P.dead ? T.walk : { x: 0, z: 0 };
      P.pos.x += w.x * dt; P.pos.z += w.z * dt; P.speed = Math.hypot(w.x, w.z);
      if (P.speed > 0.1) CBZ.cam.yaw = Math.atan2(-w.x, -w.z);          // he looks where he goes
      if (T.look != null) CBZ.cam.yaw = T.look;
      CBZ.camera.position.set(P.pos.x, 2, P.pos.z);
      for (const p of CBZ.cityPeds) {                                 // peds.js move(), by its own speeds
        if (p.dead || p.ko > 0) continue;
        let v = p.baseSpeed;
        if (p.rage && p.state === "fight") { p.target.set(P.pos.x, 0, P.pos.z); v *= 1.7; } else if (p.state === "flee") v *= 2.2; else if (p.state === "confront") v *= 1.7;
        else if (p.state === "idle" || p.state === "sit") v = 0;
        if (p._boardRun && v > 0) v = Math.max(v, p.baseSpeed * 1.9);
        const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
        if (p.rage && d < 1.2) { p._sw = (p._sw || 0) - dt; if (p._sw <= 0) { p._sw = 0.9; S.blows = (S.blows || 0) + 1; if (S.vit === "ok") P.hp = Math.max(1, P.hp - 9); else S.kicked = (S.kicked || 0) + 1; } continue; }
        if (d > 0.15 && v > 0) { const m = Math.min(d, v * dt); p.pos.x += dx / d * m; p.pos.z += dz / d * m; p.speed = v; } else p.speed = 0;
      }
      for (const u of upd) u.f(dt);
    },
    run(secs, each) { const dt = 1 / 20; for (let t = 0; t < secs; t += dt) { T.step(dt); if (each && each(t)) return t; } return null; },
    N: CBZ.nightStreet, pack: () => (CBZ.nightStreet && CBZ.nightStreet.pack()) || null,
    pay(p) { return CBZ.cityLadder.pay(p); },
  };
  return T;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
const U = street();
const NS = U.CBZ.nightStreet;
if (!NS) { ok(false, "city/nightstreet.js is not there"); console.log("\nFAIL"); process.exit(1); }
const R = NS.rules;

sec("who looks worth it");
const M = (o) => R.mark(Object.assign({ cash: 900, shows: 0.4, alone: true, limp: false, tired: 0, lit: 0.05, gun: false, cop: 99, crowd: 0, rough: 0.8, level: 8, indoors: false, driving: false, child: false }, o)).score;
const base = M({});
ok(base >= 0.5, "alone in the black with a roll of money on him: " + base.toFixed(2));
ok(M({ limp: true }) > base && M({ tired: 90 }) > base, "a limp, or a man asleep on his feet, is worse");
ok(M({ lit: 0.9 }) < 0.5 && M({ crowd: 5 }) < 0.5 && M({ gun: true }) < 0.2 && M({ cop: 20 }) < 0.2, "under a lamp, in company, with a gun out, near an officer: left alone");
ok(M({ cash: 5, shows: 0 }) < 0.5 && M({ level: 80, cash: 900 }) < base, "nothing on him, or a name on the street: left alone, or thought about twice");
ok(M({ driving: true }) === 0 && M({ indoors: true }) === 0 && M({ child: true }) === 0, "never in a car, never indoors, never a child");

sec("a walk through the dark with $900");
{
  let T, kid, day = 3; for (; day < 17; day++) { T = street({ day }); T.crowd(24); T.walk = { x: 1.6, z: 0 }; if (T.run(110, () => T.pack() && T.pack().state === "follow") != null) break; }
  T = street({ day }); T.crowd(24); kid = T.ped(75, 6, { child: true, aggr: 0.9 });
  T.walk = { x: 1.6, z: 0 };
  const seen = new Set(); let behind = 0, foll = 0, lead = null;
  const t = T.run(110, () => { const k = T.pack(); if (!k) return false; seen.add(k.state); if (k.state === "follow") { foll++; if ((k.men[0].pos.x - T.P.pos.x) * Math.sign(T.walk.x) < 0) behind++; } if (k.state === "scene") { lead = k.men[0]; return true; } });
  const k = T.pack();
  ok(t != null && k && k.men.length >= 2 && k.men.length <= 3, "two or three of them get to him" + (t != null ? " after " + t.toFixed(0) + " s: " + k.men.length : ""));
  ok(k && k.men.every((p) => !p.child && p.kind === "civilian") && !kid._nightJob, "grown men off the street, never a child");
  ok(seen.has("lurk") && seen.has("follow") && seen.has("close"), "they waited, they followed, they closed in (" + [...seen].join(", ") + ")");
  ok(foll > 20 && behind / foll > 0.8, "and they followed from behind (" + Math.round(100 * behind / Math.max(1, foll)) + "% of it)");
  ok(T.S.sfx.step > 3, "their steps are the warning");
  T.walk = { x: 0, z: 0 }; T.run(1);
  ok(lead && T.said.some((q) => q[0] === lead.name), "one of them does the talking: " + JSON.stringify((T.said.find((q) => lead && q[0] === lead.name) || [])[1]));
  const L = T.CBZ.cityLadder.of(lead), before = T.CBZ.game.cash, had = lead ? lead.cash : 0;
  ok(L && L.take >= 200, "what he wants is real money: $" + (L && L.take));
  if (lead) T.pay(lead); T.run(8);
  ok(T.CBZ.game.cash === before - L.take && lead.cash === had + L.take, "handed over: it is in his pocket, not gone from the world");
  ok(!T.S.blows && !T.P.dead && T.CBZ.game.cash > 0, "nobody is hit, and some of it is still yours");
  T.run(20); ok(!k.men.some((p) => p.rage) && k.men.every((p) => Math.hypot(p.pos.x - T.P.pos.x, p.pos.z - T.P.pos.z) > 18), "and they are away into the dark");
  T.run(60); ok(k.men.every((p) => !p.controlled && !p._nightJob), "then they are people on the street again");
}
// a night on which it comes to that (the nights differ: a pack may stand where he walks into it, and never follow)
const to = (state, o) => { let T = null; for (let d = 0; d < 14; d++) { T = street(Object.assign({ day: 3 + d }, o)); T.crowd(24); T.walk = { x: 1.6, z: 0 }; const t = T.run(110, () => { const k = T.pack(); return !!(k && k.state === state); }); T.ok = t != null && !(o && o.men && T.pack().men.length !== o.men); if (T.ok) break; } return T; };

{ // a street with nobody on it who would
  const T = street(); for (let i = 0; i < 30; i++) T.ped(8 + i * 11, (i % 2 ? 1 : -1) * 18, { aggr: 0.2, archetype: i % 3 ? "resident" : "tourist", job: "retail worker" });
  const made = []; T.CBZ.npcLife.spawnCity = (id, at, o) => { const p = T.ped(at.x, at.z, Object.assign({ name: "made" + made.length }, o)); made.push(p); return p; }; T.CBZ.npcLife.destroyCity = (p) => { T.CBZ.cityPeds.splice(T.CBZ.cityPeds.indexOf(p), 1); return true; }; T.CBZ.city.arena.root = {};
  T.walk = { x: 1.6, z: 0 }; T.N.force(); let men = null; T.run(60, () => { const k = T.pack(); if (k) men = k.men.slice(); return !!men; });
  ok(men && men.every((p) => made.includes(p) && p.aggr >= 0.6), "no shop assistant and no tourist ever turns robber: men are made for it when the street has none");
  T.S.gun = true; T.run(40); T.walk = { x: 5, z: 0 }; T.run(40); ok(made.filter((p) => !p.vagrant).every((p) => !T.CBZ.cityPeds.includes(p)), "...and they go when nobody is looking"); }

sec("what gets rid of them");
{ const T = to("follow"); ok(T.ok, "(followed)"); T.S.gun = true; T.run(1.5); const k = T.pack(); ok(!k || k.state === "scatter" || k.state === "done", "a gun in your hand: gone"); ok(!T.S.blows, "...without a blow"); }
{ const T = to("follow"); T.P.pos.x = 1; T.walk.x = 0; const k = T.pack(); for (const p of k.men) p.pos.x = 1 - 11; T.run(9); ok(!T.pack() || /scatter|done/.test(T.pack().state), "standing under a lamp: they will not do it there"); }
{ const T = to("follow"); T.CBZ.cityCops.push({ pos: T.vec(T.P.pos.x + 12, 0), dead: false, kind: "cop", group: { position: T.vec(0, 0) } }); T.run(1.5); ok(!T.pack() || /scatter|done/.test(T.pack().state), "an officer round the corner: gone"); }
{ const T = to("follow"); T.CBZ.cityPoliceUnits = () => [{ pos: T.vec(T.P.pos.x + 20, 3) }]; T.run(1.5); ok(!T.pack() || /scatter|done/.test(T.pack().state), "a cruiser with a crew in it comes by: gone"); }
{ const T = to("follow", { men: 2 }); const k = T.pack(); k.hard = false; T.S.beam.on = true; T.S.beam.hits = () => true; T.run(2); ok(!T.pack() || /scatter|done/.test(T.pack().state), "your torch in their faces: gone"); }
{ const T = to("follow"); const k = T.pack(); T.P.crouch = true; T.walk = { x: 0, z: k.men[0].pos.z > 0 ? -2.4 : 2.4 }; T.run(7); T.walk = { x: 0, z: 0 }; let st = {}; T.run(16, () => { if (T.pack()) st[T.pack().state] = 1; }); ok(st.lost && !st.scene && !T.pack(), "going low and slipping aside in the black: they lose you (" + Object.keys(st).join(", ") + ")"); }
{ let met = 0, robbed = 0, kept = 0; for (let i = 0; i < 6; i++) { const T = street({ day: 3 + i, cash: 1500, lamps: [-60, 2000] }); for (let q = 0; q < 60; q++) T.ped(20 + q * 26, (q % 2 ? 1 : -1) * (14 + q % 9), { aggr: 0.5 }); T.walk = { x: 5, z: 0 }; T.N.force(); const t = T.run(260, () => { const k = T.pack(); return !!(k && k.state === "scene"); }); if (t == null) continue; met++; T.walk = { x: 0, z: 5 }; T.run(20); if (T.CBZ.game.cash < 1500) robbed++; else kept++; }
  ok(met >= 3, "running everywhere does not keep you out of it: they step out in front (" + met + " nights of 6)");
  ok(kept >= robbed, "...but keep running and most of the time you keep your money (" + kept + " of " + met + ")"); }
{ const T = street({ hour: 13 }); T.crowd(24); T.walk = { x: 0.3, z: 0 }; T.run(90); ok(!T.pack(), "at one in the afternoon: nobody"); }
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; const k = T.pack(), B = T.CBZ.brain, bang = (who) => { for (const p of k.men) B.register(p); return B.perception.noise(T.P.pos.x + 30, T.P.pos.z, 48, "gunshot", who); };
  T.S.panic = 1.4; T.run(1); ok(T.pack() === k && !/scatter|done/.test(k.state), "two people running from them do not send them home (" + k.state + ")");
  bang(k.men[0]); T.run(0.6); ok(T.pack() === k && !/scatter|done/.test(k.state), "nor does a shot of their own");
  const n = bang({ name: "somebody" }); T.run(1); ok(n > 0 && (!T.pack() || /scatter|done/.test(T.pack().state)), "somebody else lets off a gun up the street: gone"); }
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; T.run(40, () => T.pack() && T.pack().state === "beat" && T.S.blows > 2); const k = T.pack(); for (const p of k.men) p.rage = null; T.run(2, () => { for (const p of k.men) if (p.pos) p.state = "flee"; return false; }); ok(!T.pack() || /scatter|done/.test(T.pack().state), "a stranger with a rifle joins in and they run: it is over, and he still has his money ($" + T.CBZ.game.cash + ")"); }
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; T.CBZ.cityCops.push({ pos: T.vec(T.P.pos.x + 15, 0), dead: false, kind: "cop", group: { position: T.vec(0, 0) } }); T.run(2); ok(!T.S.blows && (!T.pack() || /scatter|done/.test(T.pack().state)), "an officer walks in on it: gone, and your money with you ($" + T.CBZ.game.cash + ")"); }
{ const T = to("follow"); const k = T.pack(), men = k.men.slice(); T.S.hour = 8; T.run(14); ok(!T.pack() && men.every((p) => !p.controlled && !p._nightJob), "daylight sends them home"); }

sec("when it ends, it ends for a reason");
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; T.run(1); const k = T.pack(); k.lead.ko = 5; T.run(0.6); ok(k.state === "scatter" && /knocked down/.test(k.why), "a car knocks the one who asks down: " + k.why); }
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; T.run(1); const k = T.pack(); k.lead.rage = { name: "Sal", pos: T.vec(3, 3) }; T.run(0.6); ok(k.state === "scatter" && /fighting Sal/.test(k.why), "somebody else starts on him: " + k.why); }
{ const T = to("scene"); T.walk = { x: 0, z: 0 }; T.run(40, () => T.pack() && T.pack().state === "take"); const k = T.pack(), men = k.men.slice(); T.run(1.5); const near = men.some((p) => Math.hypot(p.pos.x - T.P.pos.x, p.pos.z - T.P.pos.z) < 3); T.run(2.2); ok(near && !T.S.faded && men.every((p) => p.state === "flee"), "down: one of them goes through your pockets, then you see them run"); T.run(1.5); ok(T.S.faded === 1, "...and only then nothing for a while"); }

sec("the third man");
{ // three of them, he does not move: two hit him, one watches the street
  const T = to("scene", { men: 3 }); T.walk = { x: 0, z: 0 }; T.P.hp = T.P.maxHp = 3000; const face = new Map(); T.CBZ.cityPedFaceTo = (p, x, z) => face.set(p, [x - p.pos.x, z - p.pos.z]); T.run(40, () => T.pack() && T.pack().state === "beat"); T.run(4.6); const k = T.pack(), L = k.men.filter((p) => !p.rage), d = (p) => Math.hypot(p.pos.x - T.P.pos.x, p.pos.z - T.P.pos.z);
  ok(T.ok && k.state === "beat" && L.length === 1 && k.men.length === 3, "two of three go at him, one does not"); const w = L[0], f = face.get(w) || [0, 0], out = ((w.pos.x - T.P.pos.x) * f[0] + (w.pos.z - T.P.pos.z) * f[1]) / (d(w) * Math.hypot(f[0], f[1]) || 1);
  ok(d(w) > 2.5 && d(w) < 7.5 && out > 0.3, "he stands " + d(w).toFixed(1) + " m off with his back to it, watching the street (" + out.toFixed(2) + ")"); ok(T.said.some((q) => q[0] === w.name && /hurry|come on|come\./i.test(q[1])), "...and tells them to hurry: " + JSON.stringify((T.said.filter((q) => q[0] === w.name).pop() || [])[1]));
  w.hp -= 12; T.run(0.3); ok(w.rage && w.state === "fight", "hit him and he is one of them again"); }
{ // a pair, and one of them cannot get at him
  const T = to("scene", { men: 2 }); T.walk = { x: 0, z: 0 }; T.P.hp = T.P.maxHp = 3000; T.run(40, () => T.pack() && T.pack().state === "beat"); const k = T.pack(), p = k.men.find((q) => q !== k.lead), pin = () => { p.pos.x = T.P.pos.x + 4.5; p.pos.z = T.P.pos.z; k.lead.pos.x = T.P.pos.x + 1; k.lead.pos.z = T.P.pos.z; };
  T.run(1.5, pin); const r0 = !!p.rage; T.run(2.4, pin); ok(r0 && !p.rage && k.state === "beat", "a man who cannot get at him for some seconds takes the watch instead of standing there with his fists up");
  T.walk = { x: 5, z: 0 }; T.run(1.2); ok(!T.pack() || p.rage || p.state === "flee", "run, and he is after you with the other"); }

sec("refusing them");
{
  const T = to("scene"); T.walk = { x: 0, z: 0 }; const k = T.pack(), men = k ? k.men.slice() : [], cash = T.CBZ.game.cash, h0 = T.S.hour + T.S.day * 24;
  const t = T.run(40, () => T.S.vit !== "ok");
  ok(t != null && T.S.blows > 0, "saying nothing long enough gets you beaten" + (t != null ? " (" + t.toFixed(0) + " s)" : ""));
  const k0 = T.S.kicked || 0; T.run(6);
  ok((T.S.kicked || 0) - k0 <= 2, "you go down and they stop: it was the money they wanted");
  ok(!T.P.dead && T.P.hp > 0 && T.P.hp <= 0.35 * T.P.maxHp && T.S.lame, "you are alive, and hurt: " + T.P.hp + " of " + T.P.maxHp + ", and limping");
  ok(T.CBZ.game.cash === 0 && men.reduce((a, p) => a + p.cash, 0) >= cash, "every pocket is empty, and one of them has it");
  ok((T.S.seen || []).some((q) => q[0] === "assault" && q[2]) && T.S.seen.some((q) => q[0] === "robbery" && q[2]), "whoever sees it is told who did it: them, not you");
  ok(T.S.faded === 1 && T.S.hour + T.S.day * 24 - h0 > 0.4, "you come round later, on the same ground");
  ok(M({ cash: 0, shows: 0, limp: true }) < 0.5, "and there is nothing left to come back for");
  ok(/bank/.test(T.S.note || ""), "and he has learned where money is safe: " + JSON.stringify(T.S.note));
}
{ // does anybody hear
  let shouts = 0, calls = 0, off = 0, n = 0;
  for (let d = 0; d < 10; d++) { const T = to("scene", { day: 3 + d, district: "residential" }); if (!T.ok) continue; n++; T.walk = { x: 0, z: 0 }; const k = T.pack(); k.hard = false; T.CBZ.player.maxHp = T.CBZ.player.hp = 2000; T.run(40, () => !T.pack() || T.pack().state === "scatter"); if ((T.S.windows || []).length) shouts++; if (T.S.offence.filter((q) => q === "assault").length > 1) calls++; if (/shouted/.test(T.N.state().count.why + k.why)) off++; }
  ok(n >= 6 && shouts >= n * 0.6 && calls >= 2, "in a street with windows somebody shouts (" + shouts + " nights of " + n + ") and somebody rings the police (" + calls + ")");
  ok(off >= shouts * 0.6, "a crew with no stomach for it goes at the shout (" + off + ")");
  const F = to("scene", { open: true }); F.walk = { x: 0, z: 0 }; F.run(25); ok(!(F.S.windows || []).length, "where nobody lives, nobody shouts");
}
{
  const T = to("scene"), k = T.pack(); T.walk = { x: 6, z: 0 }; k.hard = true; T.run(14);
  ok(T.P.pos.x > 100 && !T.P.dead, "running is a choice"); T.P.pos.x = 1; T.walk = { x: 0, z: 0 }; T.crowd(0);
  for (let i = 0; i < 5; i++) T.ped(3 + i, 3); T.run(6); ok(!T.CBZ.cityPeds.some((p) => p.rage && p._nightJob), "and people and lamps are where it ends");
}
{
  const T = to("scene"), k = T.pack(), B = T.CBZ.interactions.list.find((d) => d.id === "night-bluff");
  ok(B && B.canShow(k.men[0]) && !B.canShow(k.men[1] || T.ped(0, 0)), "the third answer is on the man who is talking: " + (B && (typeof B.label === "function" ? B.label(k.men[0]) : B.label)));
  T.S.owns = true; T.walk = { x: 0, z: 0 }; B.onSelect(k.men[0]); T.run(2); ok(!T.S.blows && (!T.pack() || /scatter|done/.test(T.pack().state)), "with a gun under your shirt it is no bluff: they go");
  const T2 = to("scene"), k2 = T2.pack(); k2.hard = true; k2.nerve = 0.95; T2.S.lame = 1; T2.walk = { x: 0, z: 0 }; T2.CBZ.interactions.list.find((d) => d.id === "night-bluff").onSelect(k2.men[0]); T2.run(6);
  ok(T2.S.blows > 0, "limping, nothing there, and hard men: they see it, and now it is a beating");
}

sec("the homeless man in the dark");
{
  const go = (hunter) => { const T = street({ cash: 0 }); T.CBZ.npcMintSafe = () => false; const b = T.ped(72, 4, { vagrant: true, baseSpeed: 0.8, _bumHunter: hunter, _beg: { x: 72, z: 4 }, name: "him" }); let prov = 0; T.CBZ.cityBumProvoke = (p) => { if (p !== b) return false; prov++; p._bumHunt = true; return hunter; };
    const path = []; T.run(60, () => { if (b._nightJob && path.length < 200) path.push(Math.round(b.pos.x * 10)); return prov > 0 || (b._nightJob && b._nightJob.said && T.S.now - (T.t0 = T.t0 || T.S.now) > 12); }); return { T, b, prov, path, first: (T.said.find((q) => q[0] === "him") || [])[1] }; };
  const a = go(false), b = go(true);
  ok(a.path.length > 20 && b.path.length > 20, "he gets up and comes over");
  ok(a.path.slice(0, 100).join() === b.path.slice(0, 100).join() && a.first && a.first === b.first, "one of the harmless ones and one of the others: the same walk, the same words (" + JSON.stringify(a.first) + ")");
  ok(a.prov === 0 && b.prov === 1, "and only then do you find out which");
}

{ // a street with none in it, on a phone
  const T = street({ cash: 0 }); T.CBZ.isMobileDevice = true; T.CBZ.city.arena.root = {}; const made = [];
  T.CBZ.npcLife.spawnCity = (id, at, o) => { const p = T.ped(at.x, at.z, Object.assign({ name: "old" + made.length }, o)); made.push(p); return p; }; T.CBZ.npcLife.destroyCity = (p) => { T.CBZ.cityPeds.splice(T.CBZ.cityPeds.indexOf(p), 1); return true; };
  T.run(30); ok(made.length === 1 && made[0].vagrant && !made[0].child && Math.hypot(made[0].pos.x - 60, made[0].pos.z) < 75, "none about: there is one in the next alley");
  const U = street({ cash: 0 }); const f = U.ped(260, 10, { vagrant: true, _beg: { x: 260, z: 10 }, _bumHunter: false, baseSpeed: 0.8 }); U.run(30); ok(Math.hypot(f.pos.x - 60, f.pos.z) < 75 && f._begDay && f._begDay.x === 260, "or the nearest real one has moved nearer, and knows where he lives");
  U.S.hour = 9; U.run(20); ok(f._beg.x === 260, "by day he is back on his own corner");
  let bad = 0; for (let d = 0; d < 120; d++) { const V = street({ cash: 0, day: d }); V.CBZ.isMobileDevice = true; V.CBZ.city.arena.root = {}; V.CBZ.npcLife.spawnCity = (id, at, o) => V.ped(at.x, at.z, Object.assign({}, o)); V.run(9); if (V.CBZ.cityPeds.some((p) => p._bumHunter)) bad++; }
  ok(bad > 6 && bad < 40, "about one in six of them is one of the others (" + bad + " of 120 nights)");
}

sec("tired");
{
  const T = street({ hour: 8, cash: 0 }); T.CBZ.game.hunger = 100; const h = (v) => { const G = T.CBZ.game; T.S.hour = 8; G.tired = 0; const dt = 0.5; for (let t = 0; t < v * 120; t += dt) { T.CBZ.game.hunger = 100; T.walk = { x: Math.sin(t) * 1.5, z: 0 }; T.step(dt); } return G.tired; };
  const a = h(8), b = h(17.5); const hp = T.P.hp; T.walk = { x: 0, z: 0 }; T.run(60); const c = T.CBZ.game.tired; const e = h(40);
  ok(a < 50 && b >= 70, "eight hours up: " + a.toFixed(0) + "; past midnight after a full day: " + b.toFixed(0));
  ok(c >= b - 0.01, "standing about does not rest you");
  const m = h(23.5); ok(m >= 95, "still up at half past seven the next morning: " + m.toFixed(0) + " (six o'clock going by is not a night's sleep)"); h(40);
  T.P.stamina = 100; T.step(0.05); ok(T.P.stamina < 60 && T.P.hp >= hp, "forty hours: your legs are gone (" + T.P.stamina.toFixed(0) + "% of a run), and it never kills you");
}

sec("where you sleep");
{
  const share = (o, k) => { let c = 0; for (let i = 0; i < 400; i++) { const r = R.night(Object.assign({ kind: "bench", hunted: false, lit: 0.1, rough: 0.8, cash: 500, roll: (i + 0.5) / 400, roll2: ((i * 7) % 400 + 0.5) / 400 }, o)); if (r.event && (!k || k.includes(r.event))) c++; } return c / 400; };
  const own = share({ kind: "own" }), motel = share({ kind: "motel" }), car = share({ kind: "car" }), bench = share({});
  ok(own === 0 && motel === 0, "your own flat, or a room you paid for: nobody comes");
  ok(car > 0.2 && car < bench && bench > 0.75, "a car is a risk (" + Math.round(car * 100) + "%), a bench gets you robbed (" + Math.round(bench * 100) + "%)");
  ok(share({ kind: "car", lit: 0.9, rough: 0.1 }, ["window"]) < 0.15, "a car under a lamp in a good street: hardly ever");
  ok(share({ kind: "motel", hunted: true }) > share({ kind: "own", hunted: true }) && share({ kind: "own", hunted: true }) > 0.15, "unless somebody is after you: a clerk talks sooner than your own front door");
  ok(R.night({ kind: "bench", cash: 0, rough: 1, lit: 0, roll: 0.01, roll2: 0.5 }).event == null, "nothing on you, nothing to take");
  const T = street({ hour: 23, cash: 700 }); T.crowd(10); T.CBZ.game.tired = 85;
  const pl = T.N.sleep({ kind: "own", x: 60, z: 0 }); ok(!pl || (!pl.event && pl.tired === 0), "a night at home: rested");
  const T2 = street({ hour: 23, cash: 700, x: 60 }); T2.crowd(10); T2.CBZ.game.tired = 85; T2.P._propSeat = { kind: "bench", x: 60, z: 0, y: 0 };
  let rob = 0, up = 0; for (let d = 0; d < 6; d++) { T2.S.day = d; T2.S.hour = 23; T2.CBZ.game.cash = 700; T2.CBZ.game.tired = 85; T2.N.rough("bench"); if (T2.CBZ.game.cash < 700) rob++; if (T2.pack()) { up++; T2.run(3); T2.N.reset(); } }
  ok(rob + up >= 4, "six nights on a bench: " + rob + " mornings with empty pockets, " + up + " times woken by a hand in them");
  ok(T2.CBZ.game.tired > 0 && T2.CBZ.game.tired < 60, "and you sleep badly: " + T2.CBZ.game.tired);
}

{ // they come to your door: a town writes its door outside the wall with the normal out, downtown inside it with the normal in
  for (const [name, door] of [["downtown", { x: 60, z: -3.4, nx: 0, nz: 1 }], ["a town", { x: 60, z: -6.6, nx: 0, nz: -1 }]]) for (const withWay of [false, true]) {
    const T = street({ hour: 23, cash: 700, x: 60 }); T.crowd(10); const lot = { cx: 60, cz: 0, building: { w: 10, d: 10, door } }, men = T.CBZ.cityPeds.filter((p) => !p.child).slice(0, 2), was = T.N.rules.night;
    T.CBZ.cityGangs = [{ id: "g", hostility: 3, members: men }]; if (withWay) T.CBZ.cityErrand = { wayIn: () => ({ out: { x: 60, z: -7.6 }, nx: 0, nz: 1 }) }; else T.CBZ.cityErrand = null;
    T.N.rules.night = () => ({ event: "door", hour: 3, tired: 40 }); const r = T.N.sleep({ kind: "own", x: 60, z: 0, lot }); if (r && r.after) r.after(); T.N.rules.night = was;
    ok(r && r.event === "door" && men.every((p) => p.pos.z < -5.6 && p.pos.z > -11 && Math.abs(p.pos.x - 60) < 3), "somebody at your door in " + name + (withWay ? "" : " (without errand.js)") + " stands before it, not in your hall: " + men.map((p) => (-5 - p.pos.z).toFixed(1) + " m").join(", ") + " out");
  }
}

{ // the car
  const T = street({ hour: 23, cash: 700 }); T.crowd(10); T.run(0.2); const C = { heading: 0, pos: T.P.pos, group: {} }; let woke = 0;
  for (let d = 0; d < 12 && !woke; d++) { T.S.day = d; T.S.hour = 23; T.CBZ.game.tired = 85; T.P.driving = true; T.P._vehicle = C; T.N.rough("car"); if (T.pack()) woke++; }
  const k = T.pack(), Z = T.CBZ.interactions.list.find((q) => q.id === "zone-car-robbed"); T.run(0.5);
  ok(woke && T.P.driving && k.men.every((p) => Math.hypot(p.pos.x - T.P.pos.x, p.pos.z - T.P.pos.z) < 5) && Z.find() === k.lead, "woken in the car: they are round it, and you can pay through the glass");
  k.hard = true; T.walk = { x: 12, z: 0 }; T.run(5); ok(T.P.driving && !T.S.blows && (!T.pack() || T.pack().state !== "scene"), "...or drive off");
  const N = street({ hour: 23, cash: 0 }); N.CBZ.game.tired = 80; N.run(1); N.CBZ.advanceClock(8 / 24); N.run(1); ok(N.CBZ.game.tired < 5, "a night slept somewhere this file never heard of rests you as well");
}

sec("the passer-by with a rifle (city/peds.js)");
{
  const src = fs.readFileSync(path.join(ROOT, "src/city/peds.js"), "utf8"), m = /if \((ped\.aggr >= \(B\.violent \|\| 0\.85\) && dpl < 12 && .*)\) \{\n/.exec(src), v = /let _vicT = -1e9[\s\S]*?return _vic;\n  \}/.exec(src);
  const kill = new Function("ped", "dpl", "prov", "hot", "playerArmed", "grudge2", "host", "B", "return !!(" + m[1] + ")"), she = { aggr: 0.94, armed: true }, k = (o) => { o = Object.assign({ prov: 0, hot: false, gun: false, grudge: 0, host: 0 }, o); return kill(she, 8, o.prov, o.hot, o.gun, o.grudge, o.host, { violent: 0.88 }); };
  ok(!k({}), "a violent stranger with a rifle, and no reason: she does not open fire on you for walking by");
  ok(k({ gun: true }) && k({ grudge: 60 }) && k({ grudge: 25 }) && k({ host: 1 }) && k({ prov: 0.5 }), "a gun in your hand, something you did to her, or her crew's war with you: she may");
  const C = { now: 0, nightStreet: null, vitals: { state: () => C.st }, player: {}, st: "ok" }, victim = new Function("CBZ", v[0] + "; return youAreTheVictim;")(C), at = (st, pack) => { C.now += 1000; C.st = st; C.nightStreet = pack ? { pack: () => ({ state: pack }) } : null; return victim(); };
  ok(!at("ok") && at("ko") && at("down") && at("ok", "scene") && at("ok", "beat") && at("ok", "take") && !at("ok", "follow"), "being robbed, beaten, or lying in the street makes you the victim to everybody near");
}

sec("corners and officers");
{
  const T = street({ hour: 22 }); const lot = { cx: 60, cz: 30, w: 20, d: 20 };
  const G = { id: "g1", name: "Eastside", turf: [lot], members: [], center: { x: 60, z: 30 } }; T.CBZ.cityGangs.push(G); T.CBZ.cityGangById = () => G; T.CBZ.cityGangOpSpots = () => [{ x: 52, z: 22 }, { x: 68, z: 22 }, { x: 52, z: 38 }, { x: 68, z: 38 }, { x: 60, z: 30 }];
  for (let i = 0; i < 6; i++) G.members.push(T.ped(58 + i, 34, { kind: "gang", gang: "g1", rank: "soldier", guard: { x: 58 + i, z: 34 } }));
  const home = G.members.map((m) => m.guard); T.P.pos.z = -30;
  T.run(20); const on = G.members.filter((m) => m._nightCorner); const s = on.map((m) => m.guard);
  ok(on.length >= 3 && s.every((q) => Math.hypot(q.x - s[0].x, q.z - s[0].z) < 4), on.length + " of six hold one corner together");
  ok(T.CBZ.CITY.ambientCops <= 3 && T.CBZ.CITY.patrolCars <= 2, "officers on foot after dark: " + T.CBZ.CITY.ambientCops + ", cars " + T.CBZ.CITY.patrolCars);
  const c = on[0]._nightCorner; T.P.pos.x = c.x; T.P.pos.z = c.z - 3; T.run(2); ok(T.said.some((q) => /Go round/.test(q[1])), "walk up to it and you are told to go round");
  T.walk = { x: 0, z: -2 }; T.run(6); T.walk = { x: 0, z: 0 }; T.run(14); ok(!T.S.blows && !G.members.some((m) => m.rage), "go round, and that is all it was");
  T.S.hour = 9; T.run(12); ok(G.members.every((m, i) => m.guard === home[i] && !m._nightCorner) && T.CBZ.CITY.ambientCops === 7 && T.CBZ.CITY.patrolCars === 4, "in the morning everybody is back where he was");
}

sec("what it costs");
{
  const T = to("follow"); T.crowd(120); const t0 = process.hrtime.bigint(); const f = T.N._tick; let k = 0; if (f) for (; k < 4000; k++) { T.S.now += 1 / 60; f(1 / 60); } const ms = Number(process.hrtime.bigint() - t0) / 1e6 / Math.max(1, k);
  ok(f && ms < 0.12, "a frame of it, with 144 people about: " + (ms * 1000).toFixed(0) + " microseconds");
}
console.log(bad ? "\nFAIL " + bad + " of " + n + " checks" : "\nALL " + n + " checks pass");
process.exit(bad ? 1 : 0);
}
