// tools/occ-geo-check.mjs — plain node, no browser, no world: the seated
// bodies seen through a car's glass (city/vehicles.js occGeo) keep their
// sources' own triangles instead of being written out corner by corner.
//
// Loads the REAL three r187, entities/character.js and entities/headwear.js
// (the head, hair, brows, beard and hats a seated body is built from) and the
// occupant block of city/vehicles.js, cut out by its two markers, in a vm
// context. Builds every second profile of every list as a driver, and every
// sixth as either passenger (--all: every one, all 135 bodies there are),
// twice: with CBZ.CONFIG.OCC_GEO_INDEXED = false (the old corner-by-corner
// layout), then with the flag as shipped.
// It asserts:
//   1. every body's triangles are the same triangles in the same order: each
//      corner's position, normal and colour bit for bit the old layout's;
//   2. the bounds and the two heights the seating reads (_occEyeY,
//      _occCrownY) are the same numbers;
//   3. one body is ONE geometry however many cars carry it: asking again
//      returns the same object and builds nothing (CBZ.cityOccGeoStats);
//   4. the bodies hold well under half the bytes they did, and the count the
//      game keeps of them (CBZ.cityOccGeoStats.bytes) is the bytes of their
//      arrays;
//   5. a source with no normals (never met today) still gets its face's
//      normal at each corner, as before.
//
//   nice -n 10 node tools/occ-geo-check.mjs            (a sample of the bodies)
//   nice -n 10 node tools/occ-geo-check.mjs --all      (all 135 bodies)
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("FAIL  " + m); } else console.log("ok    " + m); };
const eq = (a, b, m) => ok(a === b, m + " (" + a + (a === b ? "" : ", wanted " + b) + ")");

const V = read("src/city/vehicles.js");
const a0 = V.indexOf("  const OCC_SKINS = ["), a1 = V.indexOf("  function carHash(x, z, salt) {");
if (a0 < 0 || a1 < a0) { console.log("FAIL  the occupant block's markers are gone from city/vehicles.js"); process.exit(1); }
const BLOCK = V.slice(a0, a1);

function world(cfg) {
  const ctx = vm.createContext({ console, performance, queueMicrotask, setTimeout, clearTimeout });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = { readyState: "loading", createElement: () => ({ getContext: () => null, style: {} }), addEventListener() {} };
  ctx.addEventListener = () => {};
  ctx.CBZ = { CONFIG: Object.assign({}, cfg), onUpdate() {}, onAlways() {}, game: { mode: "city" } };
  vm.runInContext(read("src/vendor/three.r187.js"), ctx, { filename: "three.r187.js" });
  for (const f of ["src/world/materials.js", "src/systems/fphands.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/headwear.js", "src/entities/eyewear.js"]) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext("(function () { const CBZ = window.CBZ;\n" + BLOCK +
    "\nwindow.OCC = { geo: occGeo, cache: OCC_GEOS, civ: OCC_CIV_PROFILES, svc: OCC_SVC_PROFILES }; })();", ctx, { filename: "city/vehicles.js (occupants)" });
  return ctx;
}
const ALL = process.argv.includes("--all");
// the bodies: [name, role, hint, variant, isDriver, side]
function everyBody(ctx) {
  const O = ctx.OCC, out = [];
  const lists = [["civ", null, null, O.civ.length]];
  for (const r in O.svc) lists.push([r, r, null, O.svc[r].length]);
  for (const [name, role, hint, n] of lists) for (let i = 0; i < n; i++) {
    if (!ALL && i % 2) continue;
    out.push([name + ":" + i + ":D", role, hint, i, true, 1]);
    if (!ALL && i % 6) continue;
    out.push([name + ":" + i + ":PL", role, hint, i, false, 1]);
    out.push([name + ":" + i + ":PR", role, hint, i, false, -1]);
  }
  return out;
}
const bytesOf = (g) => { let n = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) n += g.attributes[k].array.byteLength; return n; };

const t0 = performance.now();
// ONE world: the flag is read each time a body is built, so the old layout is
// built first (flag off), kept, the cache emptied, and the flag put back
const on = world({}), off = on;
ok(!!(on.CBZ.human && on.CBZ.human.geometry && on.CBZ.human.geometry.head && on.CBZ.headwear && on.CBZ.headwear.geometry && on.CBZ.fpHands && on.CBZ.eyewear), "the real head, hair, hats, hands and glasses are loaded (entities/character.js, headwear.js, eyewear.js, systems/fphands.js)");

const bodies = everyBody(on);
on.CBZ.CONFIG.OCC_GEO_INDEXED = false;
const old = bodies.map(([, role, hint, variant, drv, side]) => on.OCC.geo(variant, role, drv, side, hint));
on.OCC.cache.clear(); delete on.CBZ.CONFIG.OCC_GEO_INDEXED;
const S0 = Object.assign({}, on.CBZ.cityOccGeoStats);
let badCorner = 0, badBound = 0, badLayout = 0, tris = 0, vOn = 0, bOn = 0, bOff = 0, firstBad = "";
for (let bi = 0; bi < bodies.length; bi++) {
  const [name, role, hint, variant, drv, side] = bodies[bi];
  const A = on.OCC.geo(variant, role, drv, side, hint), B = old[bi];
  if (!A.index || B.index) badLayout++;
  const n = A.index ? A.index.count : A.attributes.position.count;
  if (n !== B.attributes.position.count) { badCorner++; firstBad = firstBad || name + " corner count " + n + " against " + B.attributes.position.count; continue; }
  let bad = 0;
  for (const k of ["position", "normal", "color"]) {
    const x = A.attributes[k].array, y = B.attributes[k].array, ia = A.index.array;
    for (let c = 0; c < n && !bad; c++) {
      const i = ia[c] * 3, j = c * 3;
      if (!Object.is(x[i], y[j]) || !Object.is(x[i + 1], y[j + 1]) || !Object.is(x[i + 2], y[j + 2])) { bad = 1; firstBad = firstBad || name + " " + k + " at corner " + c; }
    }
  }
  // (what each corner is: skin, its brow, its lips)
  { const x = A.attributes.bodyFx.array, y = B.attributes.bodyFx.array, ia = A.index.array; let skin = 0;
    for (let c = 0; c < n && !bad; c++) for (let e = 0; e < 4; e++) { if (x[ia[c] * 4 + e] !== y[c * 4 + e]) { bad = 1; firstBad = firstBad || name + " bodyFx at corner " + c; } if (e === 3 && y[c * 4 + 3] > 2 && y[c * 4 + 3] < 66) skin++; }
    if (skin < 600 && !(role === "swat")) { bad = 1; firstBad = firstBad || name + " has no skin (" + skin + " corners of it)"; } }
  badCorner += bad;
  const ba = A.boundingBox, bb = B.boundingBox, sa = A.boundingSphere, sb = B.boundingSphere;
  // (the sphere's radius is found from its points: the same points, so the same number)
  if (!ba.min.equals(bb.min) || !ba.max.equals(bb.max) || !sa.center.equals(sb.center) || sa.radius !== sb.radius ||
      A._occEyeY !== B._occEyeY || A._occCrownY !== B._occCrownY || !A._shared) { badBound++; firstBad = firstBad || name + " bounds"; }
  tris += n / 3; vOn += A.attributes.position.count; bOn += bytesOf(A); bOff += bytesOf(B);
}
eq(badLayout, 0, "bodies not laid out as asked (indexed with the flag on, plain with it off), of " + bodies.length);
eq(badCorner, 0, "bodies with a corner whose position, normal or colour differs from the old layout's" + (firstBad ? " [" + firstBad + "]" : ""));
eq(badBound, 0, "bodies whose box, sphere, eye height or crown height differ");

// one body, one geometry
const S1 = on.CBZ.cityOccGeoStats, S = { geos: S1.geos - S0.geos, bytes: S1.bytes - S0.bytes, triangles: S1.triangles - S0.triangles }, built = S.geos;
eq(built, on.OCC.cache.size, "geometries built = bodies cached");
eq(on.OCC.cache.size, bodies.length, "bodies cached = bodies asked for" + (ALL ? " = every body there is" : ""));
const first = bodies.map(([, role, hint, variant, drv, side]) => on.OCC.geo(variant, role, drv, side, hint));
let same = true;
// (a car hashes its variant anywhere up the number line: the same profile, the same body)
for (let lap = 1; lap <= 3; lap++) bodies.forEach(([name, role, hint, variant, drv, side], i) => {
  const n = name.startsWith("civ:") ? on.OCC.civ.length : on.OCC.svc[role].length;
  if (on.OCC.geo(variant + lap * n, role, drv, side, hint) !== first[i]) same = false;
});
ok(same, "asked again (3 laps over every body, other variants of the same profile): the same geometry objects");
eq(S1.geos - S0.geos, built, "geometries built after asking again");
eq(S.bytes, bOn, "bytes the game counts (CBZ.cityOccGeoStats.bytes) = bytes of the arrays");
eq(S.triangles, tris, "triangles the game counts = triangles there are");

const mb = (n) => (n / 1048576).toFixed(2) + " MB";
console.log("      " + bodies.length + " bodies, " + tris + " triangles: " + (tris * 3) + " corners were " + (tris * 3) + " vertices, now " + vOn + " (" + (tris * 3 / vOn).toFixed(2) + " corners a vertex)");
console.log("      a body: " + Math.round(bOff / bodies.length / 1024) + " KB -> " + Math.round(bOn / bodies.length / 1024) + " KB; all of them: " + mb(bOff) + " -> " + mb(bOn));
ok(bOn < bOff * 0.5, "the bodies hold under half the bytes: " + mb(bOff) + " -> " + mb(bOn) + " (" + Math.round(100 * bOn / bOff) + "%)");

// a source with no normals: each corner takes its face's normal (both layouts
// write such a source corner by corner). The head, for one body, is two bare
// triangles; the same body with no head at all says where they start.
{
  const T = on.THREE;
  const tri = new T.BufferGeometry();
  tri.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 1, 0, 1, 1, 0, 0, 1, -1], 3));
  const cornersOf = (g) => {
    const P = g.attributes.position, N = g.attributes.normal, ix = g.index, n = ix ? ix.count : P.count, out = [];
    for (let c = 0; c < n; c++) { const i = ix ? ix.getX(c) : c; out.push([new T.Vector3().fromBufferAttribute(P, i), new T.Vector3().fromBufferAttribute(N, i)]); }
    return out;
  };
  for (const flag of [true, false]) {
    const ctx = on;
    if (flag) delete ctx.CBZ.CONFIG.OCC_GEO_INDEXED; else ctx.CBZ.CONFIG.OCC_GEO_INDEXED = false;
    const H = ctx.CBZ.human, parts0 = H.headParts;
    const body = (head) => { H.headParts = (c) => Object.assign(parts0(c), { head }); ctx.OCC.cache.clear(); const g = ctx.OCC.geo(0, null, true, 1, null); H.headParts = parts0; return cornersOf(g); };
    const bare = body(null), two = body(tri);
    let d = 0;
    while (d < bare.length && bare[d][0].equals(two[d][0]) && bare[d][1].equals(two[d][1])) d++;
    let flat = 0;
    for (let t = 0; t < 2 && two.length === bare.length + 6; t++) {
      const c = two.slice(d + t * 3, d + t * 3 + 3);
      const fn = c[1][0].clone().sub(c[0][0]).cross(c[2][0].clone().sub(c[0][0])).normalize();
      if (c.every((x) => x[1].distanceTo(fn) < 1e-5)) flat++;
    }
    ok(two.length === bare.length + 6 && flat === 2, "a source with no normals (" + (flag ? "flag on" : "flag off") + "): its 2 triangles are 6 corners more, each with its face's normal (" + flat + " of 2)");
  }
}
console.log((fails ? "occ-geo-check: " + fails + " FAILED" : "occ-geo-check: all passed") + " (" + Math.round(performance.now() - t0) + " ms)");
process.exit(fails ? 1 : 0);
