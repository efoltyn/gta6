#!/usr/bin/env node
/* tools/night-check.mjs — IS THE NIGHT DARK, AND DOES LIGHT MATTER IN IT.
   Plain node, no browser (tools/lib/night-vm.mjs: the real light rig, the real
   lamp list, the real brain and torches; a port of the shader's arithmetic for
   the last step, so every colour below is what lands on the screen, 0..255).

     node tools/night-check.mjs              the table and the checks
     node tools/night-check.mjs --before 23a20de6a    the same table for a commit

   1  what each place looks like at noon, dusk, midnight under a full moon and
      under none: downtown, an alley, a highway, the desert
   2  the places are in the right order, and noon has not moved
   3  walking out of a lit shop: black first, then shapes
   4  how lit a spot is (CBZ.lightAt): lamps, a shot-out lamp, rooms, beams
   5  how far an officer sees you there; a torch in your hand
   6  the prison and the disaster island are lit exactly as before
   7  the lights in the shader never pass the budget, whoever carries one
   8  the torch, the phone, the car: how far each still lights a man
   9  an officer's hand really points his torch where he looks (the real rig) */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bootNight, ALB, lumOf } from "./lib/night-vm.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BASE = arg("--base") || "23a20de6a";
let fails = 0, checks = 0; const M0 = {};
const ok = (c, msg) => { checks++; if (!c) fails++; console.log((c ? "  ok    " : "  FAIL  ") + msg); return c; };
const pad = (v, n) => String(v).padEnd(n);

// the light files as they were at another commit, beside this tree's three
function treeAt(ref) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "night-base-"));
  for (const f of ["src/core/lights.js", "src/core/daynight.js", "src/core/gfx.js"]) {
    fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), execFileSync("git", ["-C", ROOT, "show", ref + ":" + f], { maxBuffer: 1 << 26 }));
  }
  fs.mkdirSync(path.join(dir, "src/vendor"), { recursive: true });
  fs.symlinkSync(path.join(ROOT, "src/vendor/three.r187.js"), path.join(dir, "src/vendor/three.r187.js"));
  return dir;
}

// ---- a small town: a 200 m street of lamps every 13 m on alternating kerbs, a
// building with a lit shop in it, an alley behind, a highway and open desert
const doc = { createElement: () => ({ width: 1, height: 1, getContext: () => new Proxy({}, { get: (t, k) => k === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === "createRadialGradient" || k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true }) }) };
const PLACE = {
  lamp: { x: 4, z: -6 }, between: { x: -2.5, z: 0 }, alley: { x: 6, z: 46 }, shop: { x: 0, z: 22 },
  highway: { x: 1500, z: 0 }, desert: { x: 3000, z: 2000 },
};
function boot(mode, more) {
  const N = bootNight({
    root: ROOT, mode, document: doc, config: Object.assign({ LIGHT_BUDGET_POINT: 8, LIGHT_BUDGET_SPOT: 4 }, more && more.config),
    files: ["src/core/lightpin.js", "src/core/lodlights.js", "src/systems/brain.js", "src/systems/fixtures.js", "src/entities/searchlight.js", "src/weapons/flashlight.js",
      "src/systems/playerflashlight.js", "src/systems/nightsight.js", "src/city/nighttorches.js", "src/city/beamshadows.js", "src/city/flare.js"].concat(more && more.files || []),
    cbz: Object.assign({
      city: { arena: { groundHeightAt: () => 0, lots: [{ cx: 0, cz: 24, building: { w: 20.8, d: 20.8, h: 12, oy: 0 } }] } },
      towerHeadY: 18, prisonTowers: [], cityCars: [], cityPeds: [], cityCops: [], guards: [], clearLineOfFire: () => true, floorAt: () => 0, groundAt: () => 0,
      phoneBuildProp() { return new N0.THREE.Group(); },
    }, more && more.cbz),
  });
  N0 = N;
  const far = [];
  for (let i = 0; i < 16; i++) far.push({ x: -100 + i * 13, y: 8.2, z: i % 2 ? 6.5 : -6.5, c: 0xffd29a, s: 1.5, g: 10, f: 70 });
  if (N.CBZ.lodLights) N.CBZ.lodLights.lights("city-lamps", far);
  N.relight = () => N.CBZ.lodLights.lights("city-lamps", far);
  N.lampList = far;
  N.reorder();
  N.stand = (p) => { const P = N.CBZ.player.pos; P.x = p.x; P.y = p.y || 0; P.z = p.z; N.CBZ.camera.position.set(p.x, 2.6 + P.y, p.z + 5.2); N.CBZ.camera.lookAt(p.x, 1.2, p.z - 6); N.CBZ.camera.updateMatrixWorld(true); };
  return N;
}
const lampsNear = []; for (let i = 0; i < 16; i++) lampsNear.push({ x: -100 + i * 13, y: 8.2, z: i % 2 ? 6.5 : -6.5 });
let N0 = null;
const HOURS = [["noon", 12, 2], ["dusk 18:20", 18.33, 2], ["midnight, full moon", 0, 2], ["midnight, no moon", 0, 6]];

/* ---------------------------------------------------------------- 1, 2 */
function look(N, title) {
  console.log("\n" + title);
  console.log("  " + pad("", 22) + pad("place", 12) + pad("ground at 7 m", 16) + pad("ground at 30 m", 16) + pad("your body", 16) + pad("sky's edge", 16) + pad("lens", 6));
  const out = {};
  for (const [h, hour, day] of HOURS) for (const [p, alb] of [["between", ALB.asphalt], ["alley", ALB.asphalt], ["highway", ALB.asphalt], ["desert", ALB.sand]]) {
    N.stand(PLACE[p]); N.at(hour, day); N.settle(16);
    N.lamps = p === "between" ? (N.lampList || lampsNear) : [];
    const r = { near: N.surface(alb, "up", 7), far: N.surface(alb, "up", 30), body: N.surface(ALB.shirt, "z", 5.5), haze: N.haze(), lens: N.seen.expo };
    out[h + "/" + p] = r;
    console.log("  " + pad(h, 22) + pad(p === "between" ? "downtown" : p, 12) + pad(r.near, 16) + pad(r.far, 16) + pad(r.body, 16) + pad(r.haze, 16) + r.lens.toFixed(2));
  }
  return out;
}
const before = arg("--before");
const baseTree = treeAt(before || BASE);
const old = bootNight({ root: baseTree });
old.stand = (p) => { const P = old.CBZ.player.pos; P.x = p.x; P.z = p.z; old.CBZ.camera.position.set(p.x, 2.6, p.z + 5.2); };
const B = look(old, "BEFORE (" + (before || BASE) + ")");
if (before) process.exit(0);
const N = boot("city"), C = N.CBZ;
const A = look(N, "NOW");
N.lamps = [];
const L = (k, f) => lumOf(A[k][f]);
console.log("\nthe order of the places");
for (const p of ["between", "alley", "highway", "desert"]) ok(String(A["noon/" + p].near) === String(B["noon/" + p].near) && String(A["noon/" + p].haze) === String(B["noon/" + p].haze), "noon is untouched: " + p);
const MN = "midnight, no moon/", MF = "midnight, full moon/";
ok(L(MN + "between", "far") > L(MN + "alley", "far") && L(MN + "alley", "far") > L(MN + "highway", "far"), "no moon: downtown > alley > highway, on the same asphalt, 30 m off");
ok(L(MF + "highway", "far") > L(MN + "highway", "far") + 4, "a full moon lights the highway: " + A[MF + "highway"].far + " over " + A[MN + "highway"].far);
ok(L(MN + "highway", "far") < 5 && L(MN + "desert", "far") < 10, "no moon: past thirty metres there is nothing to see (highway " + A[MN + "highway"].far + ", desert " + A[MN + "desert"].far + ")");
ok(L(MN + "highway", "haze") > L(MN + "highway", "far") + 5, "...but a shape against the sky: the sky's edge " + A[MN + "highway"].haze);
ok(L(MN + "highway", "haze") < 0.25 * lumOf(B[MN + "highway"].haze), "the blue wash is gone: the sky's edge was " + B[MN + "highway"].haze);
for (const p of ["highway", "desert", "alley"]) ok(L(MN + p, "near") >= 14 && L(MN + p, "body") >= 28, "you can still walk: " + p + ", ground " + A[MN + p].near + ", your own body " + A[MN + p].body);

// the dome itself (core/sky.js, with a canvas that remembers its gradients)
{
  const grads = [], ctx = new Proxy({}, { get: (t, k) => (k === "createLinearGradient" || k === "createRadialGradient") ? () => { const q = []; grads.push(q); return { addColorStop: (a, c) => q.push([a, c]) }; } : k === "createImageData" || k === "getImageData" ? (a, b, w, h) => ({ data: new Uint8ClampedArray(4 * (w && h ? w * h : a * b)) }) : k in t ? t[k] : () => {}, set: (t, k, x) => { t[k] = x; return true; } });
  const S = bootNight({ root: ROOT, sky: true, document: { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) }, globals: { Image: class { set src(x) {} } }, cbz: { renderer: { isWebGLRenderer: true, shadowMap: {} }, isMobileDevice: true } });
  const sky = (day, town) => {
    S.CBZ.lightRig.place.town = town; S.at(0, day); S.settle(9); grads.length = 0; S.CBZ.skySync();
    const t = S.CBZ.skyDome.material.color, q = grads.find((z) => z.length >= 3) || [], px = (z) => { const m = String(z[1]).match(/[\d.]+/g).slice(0, 3); return S.screen(m.map((x, i) => x / 255 * [t.r, t.g, t.b][i])); };
    let stars = 0; S.CBZ.skyDome.parent.traverse((o) => { if (o.isPoints && o.visible) stars = o.material.color.r; });
    return { zen: px(q[0]), edge: px(q[q.length - 1]), haze: S.haze(), stars };
  };
  const dark = sky(6, 0), moon = sky(2, 0), town = sky(6, 1);
  console.log("  the sky, straight up and at its edge: no moon " + dark.zen + " / " + dark.edge + ", full moon " + moon.zen + " / " + moon.edge + ", over a town " + town.zen + " / " + town.edge);
  ok(lumOf(dark.edge) < lumOf(moon.edge) && dark.stars > 0.7 && moon.stars < dark.stars && town.stars < 0.15, "stars over the empty road (" + dark.stars.toFixed(2) + "), fewer under a moon (" + moon.stars.toFixed(2) + "), hardly any over a town (" + town.stars.toFixed(2) + ")");
  ok([dark, moon, town].every((q) => q.edge.every((x, i) => Math.abs(x - q.haze[i]) <= 3)), "no seam: the sky's edge is the haze");
}

/* ---------------------------------------------------------------- 3 */
console.log("\nout of a lit shop onto the desert road, no moon");
N.at(0, 6); N.stand(PLACE.shop); N.settle(14);
ok(C.lightRig.place.room > 0.95, "in the shop the room is lit (" + C.lightRig.place.room.toFixed(2) + "), a man in it " + N.surface(ALB.skin, "z", 5));
const inside = N.surface(ALB.skin, "z", 5);
N.stand(PLACE.highway);
const T = [];
for (const s of [0.5, 0.5, 1, 1, 2, 2, 3]) { N.settle(s); T.push([(T.length ? T[T.length - 1][0] : 0) + s, N.surface(ALB.shirt, "z", 5.5), N.surface(ALB.asphalt, "up", 7), C.gfxStats().eye.dark]); }
for (const t of T) console.log("    +" + pad(t[0].toFixed(1) + " s", 8) + "your body " + pad(t[1], 14) + "road " + pad(t[2], 14) + "eye " + t[3].toFixed(2));
ok(lumOf(T[0][1]) < 0.65 * lumOf(T[6][1]) && T[6][3] > 0.95, "black first, shapes after some seconds");
ok(T.slice(1).every((t, i) => !i || lumOf(t[1]) >= lumOf(T[i][1]) - 0.6), "and once the shop's own light is behind you it only comes up");
ok(lumOf(T[0][1]) >= 14, "never a blank screen: half a second out, your body is " + T[0][1]);
N.stand(PLACE.lamp); N.settle(0.7);
ok(C.gfxStats().eye.dark < 0.15, "back under a lamp the eye closes in under a second");

/* ---------------------------------------------------------------- 4 */
console.log("\nhow lit is this spot (CBZ.lightAt)");
const lit = (p) => C.lightAt(p.x, p.z, 0);
N.at(12, 2); N.settle(1);
ok(Object.values(PLACE).every((p) => lit(p) >= 0.99 || p === PLACE.shop), "noon: 1 everywhere outdoors");
N.at(0, 6); N.stand(PLACE.desert); N.settle(2);
const v = {}; for (const k in PLACE) v[k] = lit(PLACE[k]);
console.log("    no moon    " + Object.entries(v).map(([k, x]) => k + " " + x.toFixed(2)).join("   "));
ok(v.lamp > 0.85 && v.shop > 0.85 && v.between > v.alley && v.alley > v.highway && v.highway < 0.05 && v.desert < 0.05, "lamp and room > street > alley > highway and desert");
N.at(0, 2); N.settle(2);
const full = lit(PLACE.desert);
ok(full > 0.15 && full < 0.4, "the desert under a full moon " + full.toFixed(2));
C.weather = { overcast: 1, intensity: 0 }; N.settle(1);
ok(lit(PLACE.desert) < 0.08, "...and under cloud " + lit(PLACE.desert).toFixed(2));
C.weather = null; N.at(0, 6); N.settle(1);
const i0 = 7, lampX = -100 + i0 * 13, spot = { x: lampX, z: 6.5 };
const was = lit(spot); C.lodLights.kill("city-lamps", i0); N.settle(1.2);
ok(was > 0.85 && lit(spot) < was - 0.2, "a lamp shot out leaves a darker spot: " + was.toFixed(2) + " -> " + lit(spot).toFixed(2));
for (const j of [5, 6, 8, 9]) C.lodLights.kill("city-lamps", j);
N.settle(1.2);
ok(lit(spot) < 0.35, "...and the whole block out, a dark one: " + lit(spot).toFixed(2));

/* ---------------------------------------------------------------- 4b */
console.log("\nrooms that are on nobody's lot list (the Mansion, a bunker, a town raised after midnight)");
{ // a room 8 x 12 with a lid, as the camera measures it (systems/camera.js clearDist), standing in the black desert
  const D = PLACE.desert, box = (w, d, h, sides) => (ox, oy, oz, px, py, pz) => { const dx = px - ox, dy = py - oy, dz = pz - oz, far = Math.hypot(dx, dy, dz); if (dy > 1) return Math.abs(ox - D.x) < w / 2 && Math.abs(oz - D.z) < d / 2 && h > oy ? Math.min(far, h - oy) : far;
    if (dx) return (dx > 0 ? sides > 0 : sides > 1) ? Math.min(far, dx > 0 ? D.x + w / 2 - ox : ox - D.x + w / 2) : far; return (dz > 0 ? sides > 2 : sides > 3) ? Math.min(far, dz > 0 ? D.z + d / 2 - oz : oz - D.z + d / 2) : far; };
  const at = (f) => { C.camClearDist = f; N.stand(D); N.settle(2); return C.lightAt(D.x, D.z, 0); }, out = at(undefined), room = at(box(8, 12, 3.2, 4)), place = C.lightRig.place.room, body = lumOf(N.surface(ALB.shirt, "z", 3));
  ok(out < 0.1 && room > 0.85 && place > 0.9, "a lid and four walls: " + out.toFixed(2) + " outside, " + room.toFixed(2) + " in it");
  ok(body > 45, "and somebody three metres off in a dark suit can be seen: " + body.toFixed(0) + " of 255");
  ok(C.lightAt(D.x + 3.4, D.z + 5.4, 0) > 0.85 && C.lightAt(D.x + 6, D.z, 0) < 0.1, "whoever is in the same room is in the same light, and past its wall it is night");
  ok(at(box(8, 12, 3.2, 3)) > 0.85 && at(box(8, 12, 3.2, 2)) < 0.1 && at(box(8, 12, 99, 4)) < 0.1, "one side open is still a room; a bridge on two walls, or a yard with no lid, is not");
  C.camClearDist = undefined; const A = C.city.arena, was = A.annex; A.annex = { lots: [{ cx: D.x, cz: D.z, building: { w: 20, d: 20, h: 9, oy: 0 } }] }; N.settle(3);
  ok(C.lightAt(D.x, D.z, 0) > 0.85, "a building that went up after the first question is found (it was one picture, taken once)"); A.annex = was; N.settle(3); ok(C.lightAt(D.x, D.z, 0) < 0.1, "...and forgotten when it is gone");
  // a terminal 160 m long on a field that lies crooked: its plan is its own record (city/airport_kit.js)
  const yaw = 0.5, c = Math.cos(yaw), s = Math.sin(yaw), ap = { yaw, toWorld: (lx, lz) => ({ x: D.x + lx * c + lz * s, z: D.z - lx * s + lz * c }), toLocal: (wx, wz) => { const dx = wx - D.x, dz = wz - D.z; return { lx: dx * c - dz * s, lz: dx * s + dz * c }; }, terminal: { plan: { x0: -80, x1: 80, z0: -15, z1: 15 }, eave: 11 } };
  C.airports = [ap]; N.settle(3); const hall = ap.toWorld(70, 0), apron = ap.toWorld(70, 24);
  ok(C.lightAt(hall.x, hall.z, 4.6) > 0.85 && C.lightAt(apron.x, apron.z, 0) < 0.1, "a terminal's gate hall, 70 m from its middle, is lit; the apron beside it is not");
  { // and it LOOKS lit, whoever built it: plain walls, plain ceiling, no light of their own
    N.stand(hall); C.player.pos.y = 4.6; N.settle(3); const P3 = (lx, y, lz) => { const q = ap.toWorld(lx, lz); return { x: q.x, y, z: q.z }; }, L3 = (a, f, d, w) => N.surface(a, f, d, w);
    const floor = L3(ALB.wall, "up", 6, P3(66, 4.6, 0)), roof = L3(ALB.wall, "down", 12, P3(60, 10.5, 0)), end = L3(ALB.wall, "z", 140, P3(-75, 6, 0)), far = L3(ALB.shirt, "z", 60, P3(10, 5.8, 0)), face = L3(ALB.skin, "z", 5, P3(66, 6, 2)), out = L3(ALB.wall, "z", 30, P3(66, 5, -30));
    console.log("    the gate hall, plain materials: floor " + floor + "   ceiling " + roof + "   the far end, 140 m " + end + "   a man 60 m off " + far + "   a face 5 m off " + face + "   a wall outside the glass " + out);
    ok([floor, roof, end].every((q) => lumOf(q) > 95) && lumOf(far) > 45 && lumOf(face) > 85, "floor, ceiling and far wall of it are lit by its lamps, and so is a man at the other end");
    ok(lumOf(out) < 25, "the apron through the glass is still the night");
    console.log("    a fitted wall, by its own light " + N.screen(ALB.wall.map((q) => q * 0.54)) + ", a plain one in the same room " + L3(ALB.wall, "z", 9, P3(62, 6, 0)));
    C.player.pos.y = 0; N.stand(D); N.settle(3);
  } C.airports = [];
  // a motel (city/motel.js M.bays, M.office.room): no building size, no solid ceiling, and in Frontier not standing until you come near
  const B = { motel: true, motelOf: null }; A.annex = { lots: [{ cx: D.x, cz: D.z, w: 40, d: 40, building: B }] }; N.settle(3); const before = C.lightAt(D.x + 8.5, D.z + 1.5, 0.2);
  B.motelOf = { gy: 0, bays: [{ x: D.x + 5, z: D.z, gy: 0.2, nx: 1, nz: 0 }], office: { room: { a: { x: D.x - 4, z: D.z - 6 }, b: { x: D.x - 12, z: D.z - 12 } } } }; N.settle(1);
  ok(before < 0.1 && C.lightAt(D.x + 8.5, D.z + 1.5, 0.2) > 0.85 && C.lightAt(D.x + 5, D.z + 3, 0.2) < 0.1, "a motel room is lit along its own length as soon as it stands, not the car park beside it");
  ok(C.lightAt(D.x - 8, D.z - 9, 0) > 0.85, "...and so is its office"); A.annex = was; N.settle(3);
  { // from the path, into a lit house: whoever stands in it is lit, the porch is not
    const HX = D.x + 20, hb = { w: 12, d: 10, h: 6, oy: 0, ox: HX, oz: D.z, storeys: 2, isHouse: true, home: { owned: false } }, hl = { cx: HX, cz: D.z, building: hb }, inn = { x: HX, y: 1.2, z: D.z }, porch = { x: HX, y: 1.2, z: D.z + 5.6 }, wall = { x: HX, y: 1.2, z: D.z + 5 }; let up = true; C.household = { lit: () => up, flatAt: () => null };
    C.fitoutLive = () => [{ b: hb, lot: hl, dist: 5 }]; N.stand({ x: HX, z: D.z + 12 }); N.settle(3); const a = lumOf(N.surface(ALB.shirt, "z", 12, inn)), p = lumOf(N.surface(ALB.shirt, "z", 6, porch)), w = lumOf(N.surface(ALB.wall, "z", 7, wall)), leaf = { x: HX, y: 1.2, z: D.z + 4.6 }, dOut = lumOf(N.surface(ALB.wall, "z", 7, leaf)), dIn = lumOf(N.surface(ALB.wall, "-z", 7, leaf)); up = false; N.settle(1); const off = lumOf(N.surface(ALB.shirt, "z", 12, inn));
    ok(a > 60 && p < 40 && off < 25, "a man in a lit living room, from the path: " + a.toFixed(0) + "; on the porch " + p.toFixed(0) + ", the front of the house " + w.toFixed(0) + "; with the light off " + off.toFixed(0)); ok(dOut < w + 3 && dIn > 2.5 * dOut, "its closed front door has the street's light outside (" + dOut.toFixed(0) + ") and the room's inside (" + dIn.toFixed(0) + ")"); C.fitoutLive = null; C.household = null; N.stand(D); N.settle(3);
  }
  // whose light is on
  const house = { w: 12, d: 12, h: 6, oy: 0, storeys: 2, isHouse: true, home: { owned: false } }, lot = { cx: D.x, cz: D.z, building: house }, NS = C.nightSight, here = () => { N.settle(1.5); return C.lightAt(D.x, D.z, 0); };
  A.annex = { lots: [lot] }; N.settle(3); const empty = here(), un = NS.unlit, pl = C.lightRig.place.room;
  ok(empty < 0.1 && un > 0.9 && pl < 0.05 && NS.inside(D.x, D.z, 0) && !NS.indoors(D.x, D.z, 0), "a stranger's house with nobody up in it is dark: " + empty.toFixed(2) + ", its rooms give off " + (1 - un).toFixed(2));
  const who = { pos: { x: D.x + 2, y: 0, z: D.z + 2 }, _propBed: {} }, pedsWas = C.cityPeds; C.cityPeds = [who]; const asleep = here(); who._propBed = null; const up = here(), un2 = NS.unlit;
  ok(asleep < 0.1 && up > 0.85 && un2 < 0.1, "...they sleep in the dark, and whoever gets up puts the light on"); who.dead = true; const dead = here(); C.cityPeds = pedsWas;
  house.home.owned = true; const home = here(); house.home.owned = false; ok(dead < 0.1 && home > 0.85, "a dead man lights nothing; your own house is lit when you are in it");
  delete house.home; const shop = here(); C.structure = { state: () => ({ stage: 4, frac: 0.7 }) }; const hit = here(); C.structure = null; ok(shop > 0.85 && hit < 0.1, "a shop is lit, and out when the building is shot to pieces");
  house.abandoned = true; house.gang = null; const ruin = here(); house.gang = "x"; ok(ruin < 0.1 && here() > 0.85, "a derelict is dark until a gang holds it"); A.annex = was; N.settle(3); ok(NS.unlit === 0, "outside, nothing is left switched off");
}

/* ---------------------------------------------------------------- 4c */
console.log("\na gas flare on a thirty-metre stack, in the desert, no moon (city/flare.js)");
{
  const D = PLACE.desert, S = { x: D.x + 60, z: D.z }, sand = (dx) => N.surface(ALB.sand, "up", 6, { x: S.x + dx, y: 0, z: S.z }), tank = (nx) => N.surface(ALB.wall, nx, 20, { x: S.x - 20, y: 4, z: S.z }), lvl = (dx) => C.lightAt(S.x + dx, S.z, 0), drops = [], LL = C.lodLights, was = LL.lights; let filed = 0;
  LL.lights = function (k) { if (k === "flares") filed++; return was.apply(this, arguments); };
  N.at(0, 6); N.stand(D); N.settle(2); const s0 = sand(0), v0 = lvl(10); const f = C.bigFlame({ x: S.x, y: 30, z: S.z, r: 60, c: 0xff8a3c }), again = C.bigFlame({ x: S.x + 0.2, y: 30, z: S.z, r: 60, c: 0xff8a3c });
  f.k = 0.9; N.settle(20); const [s1, s2, s3] = [sand(5), sand(40), sand(75)], to = tank("x"), away = tank("-x"); const lv = [10, 40, 58, 75].map((d) => lvl(d)); f.k = 0; N.settle(0.3); const s4 = sand(75); f.k = 0.9; N.settle(0.3);      // (the same eye, as long in the dark, without it)
  console.log("    sand under it " + s0 + " -> " + s1 + ", at 40 m " + s2 + ", at 75 m " + s3 + "; a tank's side toward it " + to + ", its other side " + away + "; how lit a man is at 10, 40, 58, 75 m: " + lv.map((q) => q.toFixed(2)).join(", "));
  ok(s1[0] > 110 && s1[0] > s1[1] * 1.25 && s1[1] > s1[2] * 1.3 && s2[0] > 35 && s2[0] < s1[0] && Math.abs(lumOf(s3) - lumOf(s4)) < 1, "the sand is orange under it, less at 40 m, and night again past its reach");
  ok(lumOf(to) > 2.5 * lumOf(away), "a tank is lit on the side that faces it");
  ok(v0 < 0.1 && lvl(10) > 0.8 && lvl(40) > 0.3 && lvl(75) < 0.1, "and a man standing there can be seen");
  ok(again === f && filed === 1 && LL.count("flares") === 1, "asked for twice it is one flame, filed once");
  f.k = null; for (let i = 0; i < 60; i++) { N.settle(0.1); drops.push(f.now); } ok(Math.max(...drops) - Math.min(...drops) > 0.12 && Math.min(...drops) > 0.6 && filed === 1, "left alone it breathes, slowly, and the lamp list is not written again for it");
  N.at(12, 6); N.settle(2); ok(!N.seen.flame, "by day it lights nothing"); N.at(0, 6); f.off(); N.settle(2); ok(!N.seen.flame && lvl(10) < 0.1 && LL.count("flares") === 0, "put out, it is dark there again"); LL.lights = was;
}

/* ---------------------------------------------------------------- 5 */
console.log("\nhow far an officer notices you (range 48 m by day)");
const PER = C.brain.perception, cop = { pos: { x: 0, y: 0, z: 0 }, group: { rotation: { y: 0 }, position: { x: 0, y: 0, z: 0 } }, name: "Officer" };
function sightAt(p) {
  let best = 0;
  for (let d = 1; d <= 60; d += 0.5) {
    cop.pos.x = cop.group.position.x = p.x; cop.pos.z = cop.group.position.z = p.z - d;
    if (PER.seesPoint(cop, p.x, 0, p.z, { range: 48, fovHalf: Math.PI, occlude: false, touch: 0 })) best = d;
  }
  return best;
}
N.relight(); N.settle(1.2);
const R = {}; N.stand({ x: 9000, z: 9000 });
N.at(12, 2); N.settle(1); R.noon = sightAt(PLACE.desert);
N.at(0, 2); N.settle(1); R.moon = sightAt(PLACE.desert);
N.at(0, 6); N.settle(1); R.black = sightAt(PLACE.desert); R.alley = sightAt(PLACE.alley); R.lamp = sightAt(PLACE.lamp);
N.stand(PLACE.desert); C.game.cityInv.Flashlight = 1; C.playerFlashlight.set(true); N.settle(0.5);
R.torch = sightAt(PLACE.desert);
C.playerFlashlight.set(false); delete C.game.cityInv.Flashlight; N.settle(0.5);
const car = { pos: { x: PLACE.desert.x, y: 0, z: PLACE.desert.z - 20 }, heading: 0, _lampsOn: true, group: new N.THREE.Group() };
C.cityCars.push(car); R.headlights = sightAt(PLACE.desert); C.cityCars.length = 0;
console.log("    " + Object.entries(R).map(([k, x]) => k + " " + x + " m").join("   "));
ok(R.noon === 48 && R.lamp === 48, "noon and under a lamp: all of it");
ok(R.black < 12 && R.black < R.alley && R.alley < R.lamp && R.black < R.moon && R.moon < R.noon, "black < alley < lamp, black < moon < noon");
ok(R.torch === 48 && R.headlights === 48, "a torch in your hand, or a car's headlights: all of it back");
ok(C.nightTrack(cop, PLACE.desert.x, PLACE.desert.z) >= 0.5 && C.nightTrack(cop, PLACE.desert.x, PLACE.desert.z) < 0.7, "a man already on your heels keeps " + C.nightTrack(cop, PLACE.desert.x, PLACE.desert.z).toFixed(2) + " of his");

/* ---------------------------------------------------------------- 6 */
console.log("\nthe other games");
for (const mode of ["escape", "survival", "archipelago", "gungame"]) {
  const a = bootNight({ root: ROOT, mode }), b = bootNight({ root: baseTree, mode });
  let same = true;
  for (const [, hour, day] of HOURS) {
    for (const M of [a, b]) { M.at(hour, day); M.settle(3); }
    const num = (M) => JSON.stringify([M.CBZ.sun.intensity, M.CBZ.hemi.intensity, M.CBZ.hemi.color, M.CBZ.hemi.groundColor, M.CBZ.bounce.intensity, M.CBZ.scene.fog.color, M.CBZ.skyDome.material.color, M.seen.expo]);
    if (num(a) !== num(b) || a.seen.eye.some((q) => q !== 0) || a.seen.black !== 0) same = false;
  }
  ok(same, mode + ": the same lights, haze, dome and lens, to the last bit");
}
const J = boot("escape");
ok(J.CBZ.brain.perception.seesPoint(cop, cop.pos.x, 0, cop.pos.z + 40, { range: 48, fovHalf: 4, occlude: false }) === true, "an eye outside the city pays nothing here");

/* ---------------------------------------------------------------- 7 */
console.log("\nthe lights the shader sees");
function crowd(budget, device) {
  const M = boot("city", { config: { LIGHT_BUDGET_POINT: budget.p, LIGHT_BUDGET_SPOT: budget.s }, cbz: { deviceClass: device, isMobileDevice: device !== "desktop" } });
  const K = M.CBZ, TH = M.THREE;
  // the renderer the pin hooks: count what a render would be given
  let theirs = 0, yours = 0, worst = { p: 0, s: 0 }, least = { p: 99, s: 99 };
  K.renderer = { isWebGLRenderer: true, shadowMap: {}, info: {}, render() {
    let p = 0, s = 0;
    K.scene.traverseVisible((o) => { if (o.layers.mask && o.isPointLight) p++; if (o.layers.mask && o.isSpotLight) { s++; if (!o._cbzPinDummy && !o.userData.pinFirst && o.intensity > 0.5) theirs++; if (o.userData.pinFirst && o.intensity > 0) yours++; } });
    worst = { p: Math.max(worst.p, p), s: Math.max(worst.s, s) }; least = { p: Math.min(least.p, p), s: Math.min(least.s, s) };
  }, compile() {} };
  M.stand(PLACE.highway); M.at(0, 6);
  const person = (kind, dx, dz) => { const G = new TH.Group(); G.position.set(PLACE.highway.x + dx, 0, PLACE.highway.z + dz); const q = { name: kind + dx, kind, pos: G.position, group: G, char: { parts: {} }, speed: 0.5 }; (kind === "cop" ? K.cityCops : K.cityPeds).push(q); return q; };
  for (let i = 0; i < 9; i++) person("cop", i * 3 - 12, -8 - i);
  for (let i = 0; i < 20; i++) person("resident", i * 2 - 20, -14 - (i % 5));
  for (let i = 0; i < 4; i++) K.cityCars.push({ pos: { x: PLACE.highway.x + i * 6, y: 0, z: -30 }, heading: 0, _lampsOn: true, group: new TH.Group() });
  K.game.cityInv.Flashlight = 1;
  let most = 0, look = 0;
  for (let i = 0; i < 240; i++) {
    if (i === 60) K.playerFlashlight.set(true);
    if (i === 160) K.playerFlashlight.set(false);
    M.frame(1 / 20); M.at(0, 6);
    K.renderer.render(K.scene, K.camera);
    const st = K.nightTorches.state(); most = Math.max(most, st.on); look = Math.max(look, st.looking);
  }
  ok(worst.s === budget.s && least.s === budget.s && worst.p === budget.p && least.p === budget.p,
    device + ": " + least.s + " spots and " + least.p + " points in every one of 240 frames (budget " + budget.s + " and " + budget.p + "), " + most + " torches carried (cap " + K.nightTorches.slots + ")");
  ok(most === K.nightTorches.slots && look > 0, device + ": in the dark people carry lights, and some turned them on you");
  ok(yours > 0 && theirs > 0, device + ": your torch gets a real lamp, and with yours off somebody else's does");
  M.at(12, 2); M.settle(2);
  ok(K.nightTorches.state().on === 0, device + ": by noon every one is away");
  return M;
}
crowd({ p: 8, s: 4 }, "desktop"); crowd({ p: 3, s: 1 }, "phone");

/* ---------------------------------------------------------------- 8 */
console.log("\nwhat your light does (no moon): a man in a dark shirt, the ground he stands on, lane paint, by distance");
N.stand(PLACE.desert); N.at(0, 6);
C.camera.position.set(PLACE.desert.x, 1.62, PLACE.desert.z); C.camera.rotation.set(-0.06, 0, 0); C.camera.updateMatrixWorld(true);
const vehicle = { pos: { x: PLACE.desert.x, y: 0, z: PLACE.desert.z }, heading: Math.PI, _lampsOn: true, group: new N.THREE.Group() };
vehicle.group.position.set(PLACE.desert.x, 0, PLACE.desert.z); vehicle.group.rotation.y = Math.PI; vehicle.group.userData.vehicleDims = { length: 4.6, height: 1.45, width: 1.9 };
const D8 = [3, 7, 14, 25, 40, 60], PAINT = [0.86, 0.87, 0.88];
function beamRow(what, phoneBudget) {
  C.game.cityInv = what === "torch" ? { Flashlight: 1 } : {};
  C.player.driving = what === "car"; C.player._vehicle = what === "car" ? vehicle : null;
  C.playerFlashlight.set(what !== "car"); N.settle(8);
  const a = C.playerFlashlightAudit(), eye = what === "car" ? [PLACE.desert.x, 2.4, PLACE.desert.z + 6] : [C.camera.position.x, C.camera.position.y, C.camera.position.z];
  const at = (alb, d, y, n) => { const p = [PLACE.desert.x, y, PLACE.desert.z - d - (what === "car" ? 2.4 : 0)], amb = N.radiance(alb, n[1] ? "up" : "z", d + 5); return N.screen(N.spots(alb, p, n, eye).map((q, i) => q + amb[i])); };
  const row = {};
  for (const [k, alb, y, n] of [["man", ALB.shirt, 1.2, [0, 0, 1]], ["road", ALB.asphalt, 0, [0, 1, 0]], ["sand", ALB.sand, 0, [0, 1, 0]], ["paint", PAINT, 0, [0, 1, 0]]]) {
    const px = D8.map((d) => at(alb, d, y, n)); row[k] = px.map(lumOf);
    console.log("    " + pad(k === "man" ? what : "", 7) + pad(k, 7) + D8.map((d, i) => d + " m " + pad(px[i], 12)).join(" "));
  }
  row.kind = a.kind; row.lens = N.seen.expo;
  return row;
}
const tq = beamRow("torch"), ph = beamRow("phone"), cr = beamRow("car");
ok(tq.kind === "torch" && ph.kind === "phone" && cr.kind === "car", "each is its own light (the lens at " + tq.lens.toFixed(2) + ", " + ph.lens.toFixed(2) + ", " + cr.lens.toFixed(2) + ")");
ok(tq.man[2] > 150 && tq.man[4] > 40, "the torch: a man at 14 m is lit clearly, at 40 m he is still there");
ok(tq.road[1] > 60 && tq.sand[1] > 120, "...and the ground on the way to him is bright");
ok(cr.road[1] > 70 && cr.road[3] > 60 && cr.road[4] > 35 && cr.road[5] > 12, "headlights light the road itself out to sixty metres");
ok(cr.paint[3] > 1.8 * cr.road[3] && cr.man[3] > 150, "lane paint flares, and a man at the roadside at 25 m stands in full light");
ok(ph.road[0] > 25 && ph.road[0] < tq.road[0] && ph.man[1] > 60 && ph.man[3] < 12, "the phone: the ground at your feet, a face across a room, nothing at 25 m");
{ // one headlamp smashed (city/carlamps.js _lampSide; this car faces -z, its left is -x)
  C.game.cityInv = {}; C.player.driving = true; C.player._vehicle = vehicle; C.playerFlashlight.set(false); const eye = [PLACE.desert.x, 2.4, PLACE.desert.z + 6];
  const road = (dx) => { const q = N.spots(ALB.asphalt, [PLACE.desert.x + dx, 0, PLACE.desert.z - 7], [0, 1, 0], eye); return q[0] + q[1] + q[2]; }, look = (side) => { vehicle._lampSide = side; N.settle(1.5); return [road(-2.2), road(2.2)]; };
  const both = look(0), left = look(1), right = look(-1); vehicle._lampSide = 0;
  ok(left[0] > 1.15 * left[1] && right[1] > 1.15 * right[0] && left[0] + left[1] < 0.75 * (both[0] + both[1]) && right[0] + right[1] < 0.75 * (both[0] + both[1]), "at the wheel with one lamp gone the road is lit from the other: left only " + left.map((q) => (q / both[0]).toFixed(2)).join(" / ") + ", right only " + right.map((q) => (q / both[0]).toFixed(2)).join(" / ") + " of both");
  C.player.driving = false; C.player._vehicle = null; const them = { pos: { x: PLACE.desert.x, y: 0, z: PLACE.desert.z }, heading: Math.PI, _lampsOn: true, group: vehicle.group, _lampSide: 0 }; C.cityCars.push(them); N.settle(2); const all = () => { let q = 0; for (let x = -9; x <= 9; x += 0.5) q += road(x); return q; }, b2 = all(), light = () => { let q = null; C.scene.traverseVisible((o) => { if (o.isSpotLight && o.intensity > 0.2) q = o; }); return q; }; const x0 = light() ? light().position.x : NaN; them._lampSide = 1; N.settle(1); const x1 = light() ? light().position.x : NaN, l2 = [road(-2.2), road(2.2)], a2 = all();
  ok(x0 - x1 > 0.5 && x0 - x1 < 0.9 && l2[0] > l2[1] && a2 < 0.7 * b2, "a car on the road with only its left lamp: the light has moved " + (x0 - x1).toFixed(2) + " m to that side, and lights the road " + (a2 / b2).toFixed(2) + " as much"); C.cityCars.length = 0; N.settle(1);
}
{ // the car behind you on a lamp-lit street: it lights its own stretch of road, not the block to its roofs
  C.game.cityInv = {}; C.player.driving = false; C.player._vehicle = null; C.playerFlashlight.set(false);
  const cz = C.camera.position.z + 9, them = { pos: { x: PLACE.desert.x + 2, y: 0, z: cz }, heading: Math.PI, _lampsOn: true, group: new N.THREE.Group() };
  them.group.position.set(them.pos.x, 0, cz); C.cityCars.push(them); N.settle(2);
  const eye = [C.camera.position.x, C.camera.position.y, C.camera.position.z], X = PLACE.desert.x;
  const lum = (alb, p, n) => lumOf(N.screen(N.spots(alb, p, n, eye)));
  const near = lum(ALB.asphalt, [X + 2, 0, cz - 14], [0, 1, 0]), far = lum(ALB.asphalt, [X + 2, 0, cz - 55], [0, 1, 0]);
  const low = lum(ALB.wall, [X - 9, 1.2, cz - 26], [1, 0, 0]), high = lum(ALB.wall, [X - 9, 9, cz - 26], [1, 0, 0]);
  ok(C.nightTorches.state().realLamp === "car" && near > 55 && far < 0.45 * near && high < 8 && low > 2 * high, "a car behind you lights the road ahead of it (" + near.toFixed(0) + " at 14 m, " + far.toFixed(0) + " at 55) and not the upper floors (" + low.toFixed(0) + " at chest height, " + high.toFixed(0) + " at nine metres)");
  C.cityCars.length = 0; N.settle(2);
}
{ // the grain of the road under a grazing lamp (core/renderer.js cbzGrain), read out of the shader itself
  const src = fs.readFileSync(path.join(ROOT, "src/core/renderer.js"), "utf8"), m = /return 1\.0 \+ clamp\( \( bump - nl \) \/ max\( nl, ([\d.]+) \), - ([\d.]+), ([\d.]+) \) \* \( 1\.0 - smoothstep\( ([\d.]+), ([\d.]+), dist \) \)/.exec(src);
  const g = (bump, nl, d) => { const t = Math.max(0, Math.min(1, (d - +m[4]) / (+m[5] - +m[4]))); return 1 + Math.max(-+m[2], Math.min(+m[3], (bump - nl) / Math.max(nl, +m[1]))) * (1 - t * t * (3 - 2 * t)); };
  ok(m && g(-0.2, 0.02, 5) >= 0.6 && g(0.3, 0.02, 5) <= 1.4 && g(0.02 - 0.05, 0.02, 5) < 0.9 && g(-0.2, 0.02, 50) === 1 && Math.abs(g(0.7, 0.8, 5) - 0.875) < 1e-6, "the road's grain under a low lamp is a ripple, never a black speck, and is gone past forty-five metres");
}
{ // a pale wall nine metres off: the hot middle must still have the wall in it
  C.game.cityInv = { Flashlight: 1 }; C.player.driving = false; C.player._vehicle = null; C.playerFlashlight.set(true);
  const wz = PLACE.desert.z - 9;
  C.rayColliders = (ox, oy, oz, dx, dy, dz, maxT, out) => { const t = dz < 0 ? (wz - oz) / dz : 1e9; if (!(t > 0.03 && t < maxT)) return null; Object.assign(out, { hit: true, t, x: ox + dx * t, y: oy + dy * t, z: wz, nx: 0, ny: 0, nz: 1 }); return {}; };
  N.settle(4);
  const eye = [C.camera.position.x, C.camera.position.y, C.camera.position.z], p = [PLACE.desert.x, 1.1, wz], mid = (k) => lumOf(N.screen(N.spots(ALB.wall.map((q) => q * k), p, [0, 0, 1], eye)));
  ok(mid(1) > 200 && mid(1) - mid(0.8) >= 7, "a pale wall at 9 m: " + mid(1).toFixed(0) + ", and a board a fifth darker " + mid(0.8).toFixed(0) + ": the wall is still there in the hot middle");
  // a white door five metres off, in the hall of a dark house and as a road sign out of doors
  const A = C.city.arena, was = A.annex, dz = PLACE.desert.z - 5; const cast5 = C.rayColliders; C.rayColliders = (ox, oy, oz, dx, dy, dz2, maxT, out) => { const t = dz2 < 0 ? (dz - oz) / dz2 : 1e9; if (!(t > 0.03 && t < maxT)) return null; Object.assign(out, { hit: true, t, x: ox + dx * t, y: oy + dy * t, z: dz, nx: 0, ny: 0, nz: 1 }); return {}; };
  const WHITE = [0.88, 0.87, 0.82], door = (k) => lumOf(N.screen(N.spots(WHITE.map((q) => q * k), [PLACE.desert.x, 1.4, dz], [0, 0, 1], eye))); N.settle(1); const sign = door(1);
  A.annex = { lots: [{ cx: PLACE.desert.x, cz: PLACE.desert.z, building: { w: 14, d: 14, h: 6, oy: 0, storeys: 2, isHouse: true, home: { owned: false } } }] }; N.settle(4); const d1 = door(1), d2 = door(0.8);
  ok(C.nightSight.unlit > 0.9 && d1 < 246 && d1 - d2 >= 6 && sign > d1, "a white door 5 m off in a dark hall: " + d1.toFixed(0) + ", a panel in it a fifth darker " + d2.toFixed(0) + "; a road sign there " + sign.toFixed(0));
  A.annex = was; C.rayColliders = cast5; N.settle(3);
  C.rayColliders = null; C.playerFlashlight.set(false); C.game.cityInv = {}; N.settle(0.3);
}
let drawn = true; C.player.driving = false; C.player._vehicle = null; C.playerFlashlight.set(true); C.fpsArmed = () => drawn; C.cityHolster = () => { drawn = false; }; C.player.driving = false; C.player._vehicle = null; C.playerFlashlight.set(true); N.settle(0.3);
ok(C.playerFlashlightAudit().kind === null && !C.player.flashlightOn, "a gun in the hand puts the phone's light away");
C.game.cityInv = { Flashlight: 1 }; N.settle(0.3);
ok(C.playerFlashlightAudit().kind === "torch", "...and not the torch");
C.game.cityInv = {}; N.settle(0.3); C.playerFlashlight.toggle(); N.settle(0.3);
ok(!drawn && C.playerFlashlightAudit().kind === "phone", "asking for the phone's light puts the gun away");
C.playerFlashlight.set(false);

console.log("\nthe shape behind a man in the beam");
{
  const TH = N.THREE, G = new TH.Group(); C.player.driving = false; C.player._vehicle = null; C.game.cityInv = { Flashlight: 1 }; C.playerFlashlight.set(true);
  G.position.set(PLACE.desert.x, 0, PLACE.desert.z - 4);
  C.cityPeds.push({ name: "Man", pos: G.position, group: G, char: { parts: {} }, armed: true });
  // a wall five metres behind him, for anything that asks the world for one
  const wz = PLACE.desert.z - 9;
  C.rayColliders = (ox, oy, oz, dx, dy, dz, maxT, out) => { const t = dz < 0 ? (wz - oz) / dz : 1e9; if (!(t > 0.03 && t < maxT)) return null; Object.assign(out, { hit: true, t, x: ox + dx * t, y: oy + dy * t, z: wz, nx: 0, ny: 0, nz: 1 }); return {}; };
  N.settle(1.5); const s = C.beamShadows.state();
  ok(s.floors >= 1 && s.walls >= 1, "one on the ground, one on the wall behind him");
  ok(s.tallest > 2.6, "and on the wall he stands " + s.tallest + " m tall");
  C.playerFlashlight.set(false); N.settle(0.5);
  ok(C.beamShadows.state().floors === 0, "no light, no shadow");
  C.rayColliders = null; C.cityPeds.length = 0;
}

/* ---------------------------------------------------------------- 9 */
console.log("\nan officer's torch, on the real body");
try {
  const { loadRig, read } = await import("./lib/rig-vm.mjs");
  const vm = await import("node:vm");
  const X = loadRig(["src/entities/searchlight.js", "src/weapons/flashlight.js", "src/systems/playerflashlight.js"].slice(1));
  const K = X.CBZ, TH = X.THREE;
  const rig = (K.makeCharacter || K.createCharacter)({ legs: 0x223, torso: 0x334455, arms: 0x334455 });
  const G = rig.group; G.position.set(4, 0, 7); G.rotation.y = 0.7; G.updateMatrixWorld(true);
  const torch = K.buildStreetFlashlight();
  const f = new TH.Vector3(Math.sin(0.7), 0, Math.cos(0.7)), r = new TH.Vector3(-Math.cos(0.7), 0, Math.sin(0.7));
  function aimError(side, place) {
    let worst = 0, sum = 0, n = 0, off = 0;
    for (const yaw of [-0.7, -0.35, 0, 0.35, 0.7]) for (const pitch of [-0.6, -0.3, -0.1, 0.1, 0.35]) {
      const a = 0.7 + yaw, d = new TH.Vector3(Math.sin(a) * Math.cos(pitch), Math.sin(pitch), Math.cos(a) * Math.cos(pitch));
      const at = new TH.Vector3(), eh = new TH.Vector3();
      place(at, eh, d);
      if (!K.torchHold.hand(rig, side, at, d, eh, 1, torch)) throw new Error("no hand on the rig");
      G.updateMatrixWorld(true);
      const dir = torch.userData.forward.clone().transformDirection(torch.matrixWorld);
      const e = Math.acos(Math.min(1, dir.dot(d))) * 180 / Math.PI;
      worst = Math.max(worst, e); sum += e; n++;
      off = Math.max(off, torch.userData.handle.center.clone().applyMatrix4(torch.matrixWorld).distanceTo(at));
    }
    return { worst, mean: sum / n, off };
  }
  const chest = aimError(1, (at, eh) => { at.copy(G.position).addScaledVector(f, 0.40).addScaledVector(r, 0.16); at.y += 1.25; eh.set(0, -1, 0).addScaledVector(r, 0.35).addScaledVector(f, -0.1); });
  console.log("    carried where it used to be: " + chest.mean.toFixed(0) + " degrees off on average, " + chest.worst.toFixed(0) + " at worst");
  for (const side of [1, -1]) {
    const q = aimError(side, (at, eh) => K.torchHold.carry(rig, side, 0.7, at, eh));
    ok(q.worst < 3 && q.off < 0.03, (side > 0 ? "right" : "left") + " hand, carried now: " + q.worst.toFixed(1) + " degrees off at worst, the fist " + (q.off * 100).toFixed(1) + " cm");
  }
  const har = aimError(-1, (at, eh) => { at.copy(G.position).addScaledVector(f, 0.42); at.y += 1.25 - 0.13; at.addScaledVector(f, -0.28); eh.copy(r).negate(); });
  ok(har.worst < 14 && har.mean < 3, "under a pistol: " + har.mean.toFixed(1) + " degrees off on average, " + har.worst.toFixed(1) + " at worst");
  let meshes = 0; torch.traverse((o) => { if (o.isMesh) meshes++; });
  ok(meshes === 2, "his torch is two draws");
} catch (e) { ok(false, "real rig: " + (e && e.stack || e).toString().split("\n").slice(0, 3).join(" | ")); }

{ // a lantern beside a door (city/shopglow.js "estate-lanterns"): its few steps, not a street lamp's
  N.at(0, 6); N.stand(PLACE.desert); C.lodLights.lights("estate-lanterns:0", [{ x: PLACE.desert.x + 2, y: 2.6, z: PLACE.desert.z, s: 0.4, c: 0xffd29a, g: 6, f: 30 }]); N.settle(2.5); const near = C.lightAt(PLACE.desert.x + 1, PLACE.desert.z, 0), far = C.lightAt(PLACE.desert.x + 12, PLACE.desert.z, 0);
  ok(near > 0.5 && far < 0.35, "a lantern by a door lights the step before it (" + near.toFixed(2) + "), not the drive (" + far.toFixed(2) + ")"); C.lodLights.drop("estate-lanterns:0"); N.settle(2);
}

/* --------------------------------------------------------------- 10 */
console.log("\nthe headlight switch");
{
  const crimes = [], calls = []; let cop = null;
  const M = boot("city", { files: ["src/city/carlamps.js"], cbz: { vehicleMat: (k) => (M0[k] = M0[k] || new N0.THREE.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0.9 })), cityLaw: { copWitness: () => cop }, cityCrime: (n, o) => crimes.push(o.type), speech: { say: (a, l) => calls.push(l) } } }), K = M.CBZ;
  M.at(0, 6); M.stand(PLACE.desert); K.game.state = "playing"; K.game.wanted = 0;
  const TH = M.THREE, G = new TH.Group(), lens = new TH.Mesh(new TH.BoxGeometry(0.3, 0.2, 0.1), K.vehicleMat("lightFront")), car = { pos: { x: PLACE.desert.x, y: 0, z: PLACE.desert.z }, group: G, heading: Math.PI, v: 12, player: true };
  G.position.set(car.pos.x, 0, car.pos.z); G.rotation.y = Math.PI; G.add(lens); K.scene.add(G); K.cityCars.push(car); K.player.driving = true; K.player._vehicle = car; M.settle(3);
  const eye = [car.pos.x, 2.4, car.pos.z + 6], road = () => M.spots(ALB.asphalt, [car.pos.x, 0, car.pos.z - 9], [0, 1, 0], eye).reduce((a, q) => a + q, 0), sees = () => K.lightAt(car.pos.x, car.pos.z, 0), key = (k) => { for (const f of M.win.listen.keydown || []) f({ key: k, preventDefault() {}, target: null }); };
  const r0 = road(), v0 = sees(); ok(car._lampsOn && lens.material.emissiveIntensity > 2, "driving at night: they are on, the lenses burn"); ok(v0 > 0.9, "...and whoever looks for you sees the car (" + v0.toFixed(2) + ")");
  key("l"); M.settle(1); const r1 = road(), v1 = sees(); ok(car.lightsOff && !car._lampsOn && r1 < 0.2 * r0 && lens.material.emissiveIntensity < 0.3, "L: dark road (" + r0.toFixed(0) + " -> " + r1.toFixed(0) + "), dull lenses"); ok(v1 < 0.35, "...and you are as hard to see as the night (" + v1.toFixed(2) + ")");
  M.settle(12); ok(!calls.length && !crimes.length, "nobody about: nobody minds");
  cop = { kind: "cop" }; M.settle(2); ok(calls.length === 1 && !crimes.length, "an officer who sees it says so: " + JSON.stringify(calls[0])); key("l"); M.settle(10); ok(car._lampsOn && !crimes.length && calls.length === 1, "lights on: that was all");
  key("l"); M.settle(12); ok(crimes.length === 1 && crimes[0] === "red-light", "drive on past him in the dark: a traffic violation, once"); key("l"); M.settle(0.5); ok(lens.material === M0.lightFront, "the lens is the shared one again");
  K.player.driving = false; K.player._vehicle = null; const was = car.lightsOff; key("l"); ok(car.lightsOff === was, "on foot the key is not his");
}

console.log("\n" + (fails ? "FAIL " + fails + " of " : "ALL ") + checks + " checks" + (fails ? "" : " pass"));
fs.rmSync(baseTree, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
