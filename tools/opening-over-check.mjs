#!/usr/bin/env node
/* tools/opening-over-check.mjs — THE CURTAIN GOES UP.

   CBZ.cityOriginIntroActive() means "the opening is playing". It was raised for
   everybody who begins with an opening and never put down, so everything that
   asks it answered as if the picture had not come up yet, for the whole life:
   the President's guards were allowed to appear in front of him all his term.
   The real city/origins.js, begun as the President; its camera a stand-in.

     node tools/opening-over-check.mjs     exit 1 on a fault */
import { readFileSync, readdirSync, statSync } from "node:fs";
import vm from "node:vm";
const ROOT = new URL("../", import.meta.url), read = (f) => readFileSync(new URL(f, ROOT), "utf8");
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

// ---- the flag, through an opening
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () {} : k === "length" ? 0 : any()), apply: () => any(), construct: () => any(), set: () => true });
const upd = [], world = { origin: null, originPlayed: false, ledger: {} }; let cam = 0;
const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], setAttribute() {}, remove() {} });
const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, Math, Date, JSON, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, performance: { now: () => 0 }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { search: "", href: "" }, navigator: { userAgent: "node" }, document: Object.assign(el(), { createElement: el, getElementById: () => null, body: el(), head: el(), documentElement: el() }) });
ctx.window = ctx; ctx.addEventListener = () => {};
ctx.THREE = any();
const P = { pos: { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; }, copy() {} } };
const base = { CONFIG: {}, game: { mode: "city", state: "playing", cityOrigin: "president", cityOriginPicked: true, cash: 0 }, player: P, onUpdate: (o, f) => upd.push([o, f]), onAlways() {}, cityWorldEnsure: () => world, cityWorldCommit() {}, camIntroActive: () => cam > 0, cityPeds: [], cityCops: [], cityCars: [], colliders: [], city: { arena: { spawn: { x: 0, z: 0 }, lots: [], shopLots: [], roads: [], root: any(), minX: -9, maxX: 9, minZ: -9, maxZ: 9, center: { x: 0, z: 0 } }, note() {}, big() {} }, keys: {}, cam: { yaw: 0, pitch: 0 }, floorAt: () => 0, groundAt: () => 0, seedStream: () => () => 0.5, hash01: () => 0.5 };
ctx.CBZ = base; ctx.g = base.game;
vm.runInContext(read("src/city/origins.js"), ctx, { filename: "origins.js" });
const C = ctx.CBZ; let r = null, why = ""; for (const id of ["president", "exec", "tenant", "pilot"]) { base.game.cityOrigin = id; base.game.cityOriginPicked = true; world.origin = null; world.originPlayed = false; try { r = C.cityOriginApply(base.game); } catch (e) { why = e.message; } if (r && r.introActive) { why = id; break; } }
ok(!!(r && r.introActive), "a run that begins with an opening says so (" + why + ")");
ok(C.cityOriginIntroActive() === true, "and is answered yes in the same breath, before the camera has started");
cam = 1; const tick = (n) => { for (let i = 0; i < n; i++) for (const u of upd) try { u[1](1 / 30); } catch (e) { /* the scene has no bodies here */ } };
tick(120); ok(C.cityOriginIntroActive() === true, "while its camera runs: yes");
cam = 0; tick(15); ok(C.cityOriginIntroActive() === false, "half a second after its camera is done: no");
tick(300); ok(C.cityOriginIntroActive() === false, "and ten seconds later: still no");

// ---- who asks: nobody may take it for "this run began with an opening"
const files = []; (function walk(d) { for (const f of readdirSync(new URL(d, ROOT))) { const p = d + f; if (/\/(vendor|lab)$/.test(p)) continue; if (statSync(new URL(p, ROOT)).isDirectory()) walk(p + "/"); else if (f.endsWith(".js")) files.push(p); } })("src/");
const KNOWN = { "src/city/origins.js": "raises it, puts it down", "src/city/campaign.js": "no opening of its own over a campaign beat", "src/systems/state.js": "starts the camera, in the breath it was raised in", "src/core/sight.js": "a wobble off the floor during the opening is not a fall" };
const readers = files.filter((f) => /cityOriginIntroActive\b *(&&|\(|=)/.test(read(f).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")));
ok(readers.every((f) => KNOWN[f]), "asked by: " + readers.map((f) => f + (KNOWN[f] ? " (" + KNOWN[f] + ")" : " (NEW: is it asking whether the opening is PLAYING?)")).join("; "));
console.log("OPENING-OVER: " + (bad ? "FAIL " + bad : "OK")); process.exit(bad ? 1 : 0);
