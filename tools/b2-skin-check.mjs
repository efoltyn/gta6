#!/usr/bin/env node
/* tools/b2-skin-check.mjs — the B-2 (src/units/vehicles/b2_spirit.js) built in
   plain node and measured: is its skin one closed surface, and does anything
   stand through it?

   It loads the unit file, the unit registry and the vendored three.js; no
   city, no browser, no world. Every number is geometry, so it is the same on
   every machine and every run.

     BUFFERS  every index points at a vertex, every attribute is finite and
              the set each material reads is there
     CLOSED   the windscreen panes and the engine openings are CELLS OF THE
              SKIN (their knots are the skin's knots, to the bit), so the
              skin, the panes and the openings weld into one surface whose
              only edges are the bay openings and the outer-panel joints; a
              plumb line through the aeroplane never meets it once
     FLUSH    in the cruise (gear up, bays shut) nothing that is drawn stands
              proud of that surface by more than its own section, and what the
              shut doors hide is not drawn
     LINERS   behind the panes is a closed cabin (panes + liner weld shut),
              handed to the host that must hide it from the seat; the bay's
              inside stands on the opening's own edge and stays under the
              upper skin with the doors open
     COLOUR   the glass, the cabin and the frames are darker than the paint
              they are set in (one colour space), the splitter is painted
     COST     draws and triangles in the cruise, bytes of geometry

   USAGE   nice -n 10 node tools/b2-skin-check.mjs [-v]     exit 1 on any failure */
import fs from "fs";
import vm from "vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const V = process.argv.includes("-v");
const ctx = { console, Math, Date, JSON, Object, Array, Number, String, Boolean, Set, Map, WeakMap, Symbol, Error, Promise,
  Float32Array, Float64Array, Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, ArrayBuffer,
  parseInt, parseFloat, isFinite, isNaN, setTimeout, clearTimeout };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
ctx.document = fakeDocument();
vm.createContext(ctx);
function load(rel) { vm.runInContext(fs.readFileSync(ROOT + "/" + rel, "utf8"), ctx, { filename: rel }); }
load("src/vendor/three.r187.js");
const THREE = ctx.THREE;
ctx.CBZ = { CONFIG: {}, floorAt: () => 0 };
load("src/units/unitkit.js");
load("src/units/vehicles/b2_spirit.js");

let fails = 0;
function check(ok, msg) { if (!ok) { fails++; console.log("  FAIL " + msg); } else if (V) console.log("  ok   " + msg); }
const f3 = (v) => v.toFixed(3);

const def = ctx.CBZ.unitKit.get("b2_spirit");
const made = def.build({ seed: 1 });
const root = made.group, rig = made.rig, R = rig.state;
root.updateMatrixWorld(true);                // as built: on its wheels, every control surface neutral

function shown(o) { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; }
function all() { const out = []; root.traverse((o) => { if (o.isMesh) out.push(o); }); return out; }
function named(n) { return all().filter((o) => o.name === n); }
function triCount(o) { const g = o.geometry; return (g.index ? g.index.count : g.attributes.position.count) / 3; }
// a mesh's triangles in the airframe's own frame (root at the origin), 9 numbers each
const inv = new THREE.Matrix4();
function tris(o) {
  // Closed bay liners are hidden, so normal scene updates skip them.
  // Sample the requested mesh at the same altitude as the skin.
  o.updateWorldMatrix(true, false);
  inv.copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
  const g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count;
  const v = new THREE.Vector3(), P = new Float64Array(pos.count * 3), out = [];
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
    out.push([P[a * 3], P[a * 3 + 1], P[a * 3 + 2], P[b * 3], P[b * 3 + 1], P[b * 3 + 2], P[c * 3], P[c * 3 + 1], P[c * 3 + 2]]);
  }
  return out;
}
function trisOf(list) { let out = []; for (const o of list) out = out.concat(tris(o)); return out; }
// the edges of a set of triangles that only one triangle uses, after welding by position
const key = (x, y, z) => Math.round(x * 1e4) + "," + Math.round(y * 1e4) + "," + Math.round(z * 1e4);
function openEdges(T) {
  const use = new Map();
  for (const t of T) {
    const k = [key(t[0], t[1], t[2]), key(t[3], t[4], t[5]), key(t[6], t[7], t[8])];
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
    for (let e = 0; e < 3; e++) {
      const a = k[e], b = k[(e + 1) % 3], id = a < b ? a + "|" + b : b + "|" + a;
      const r = use.get(id);
      if (r) r.n++; else use.set(id, { n: 1, mid: [(t[e * 3] + t[((e + 1) % 3) * 3]) / 2, (t[e * 3 + 1] + t[((e + 1) % 3) * 3 + 1]) / 2, (t[e * 3 + 2] + t[((e + 1) % 3) * 3 + 2]) / 2] });
    }
  }
  const out = new Map();
  for (const [id, r] of use) if (r.n === 1) out.set(id, r.mid);
  return out;
}

// ============================================================ BUFFERS
console.log("BUFFERS");
{
  const NEED = { MeshPhongMaterial: ["position", "normal"], MeshLambertMaterial: ["position", "normal"], MeshBasicMaterial: ["position"] };
  let bad = 0, n = 0;
  const seen = new Set();
  for (const o of all()) {
    const g = o.geometry, m = o.material;
    if (seen.has(g)) continue;
    seen.add(g); n++;
    const pc = g.attributes.position.count;
    // (the insignia patch is drawn with a flag's map once a nation is set: it carries uv, not colour)
    const need = o.name === "b2-insignia" ? ["position", "normal", "uv"] : NEED[m.type].concat(m.map ? ["uv"] : [], m.vertexColors ? ["color"] : []);
    for (const a of need) if (!g.attributes[a] || g.attributes[a].count !== pc) { bad++; console.log("    " + o.name + " lacks " + a); }
    for (const a in g.attributes) { const arr = g.attributes[a].array; for (let i = 0; i < arr.length; i++) if (!isFinite(arr[i])) { bad++; console.log("    " + o.name + "." + a + " not finite"); break; } }
    if (g.index) {
      const ix = g.index.array; let mx = 0;
      for (let i = 0; i < ix.length; i++) if (ix[i] > mx) mx = ix[i];
      if (mx >= pc || ix.length % 3) { bad++; console.log("    " + o.name + " index " + mx + " of " + pc + " vertices"); }
    } else if (pc % 3) { bad++; console.log("    " + o.name + " loose vertices"); }
    if (!o.name) { bad++; console.log("    a mesh has no name"); }
  }
  check(bad === 0, n + " geometries: indices inside the vertex count, attributes finite and complete, every mesh named");
  let unshared = 0;
  for (const o of all()) if (!o.geometry._shared || !o.material._shared) unshared++;
  check(unshared === 0, "every geometry and material is flagged _shared (a host's dispose leaves the template alone)");
  const again = def.build({ seed: 2 });
  let same = 0, tot = 0;
  const g0 = all().map((o) => o.geometry);
  again.group.traverse((o) => { if (o.isMesh) { tot++; if (g0.includes(o.geometry)) same++; } });
  check(same === tot, "a second B-2 uploads nothing new (" + same + " of " + tot + " geometries shared)");
}

// ============================================================ the outer surface
// (gridded as built: a deflected control surface opens a hair's width of plan
// between its nose and the hinge wall, which is two walls and not a hole)
const skin = named("b2-skin"), doors = named("b2-door"), glass = named("b2-glass")[0], mouth = named("b2-mouth")[0];
const centre = skin[0];
const OUT = trisOf(skin.concat(doors, [glass, mouth]));
const CELL = 0.5, grid = new Map();
for (const t of OUT) {
  const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
  const ny = uz * vx - ux * vz, len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
  if (len < 1e-12 || Math.abs(ny / len) < 0.05) continue;          // a wall does not bound a plumb line
  const x0 = Math.floor(Math.min(t[0], t[3], t[6]) / CELL), x1 = Math.floor(Math.max(t[0], t[3], t[6]) / CELL);
  const z0 = Math.floor(Math.min(t[2], t[5], t[8]) / CELL), z1 = Math.floor(Math.max(t[2], t[5], t[8]) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = i + "," + j; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(t); }
}
// where a plumb line at (x, z) meets the outer surface: { n, top, bot }
function plumb(x, z) {
  const a = grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL));
  let top = -Infinity, bot = Infinity, n = 0;
  if (a) for (const t of a) {
    const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, l2 = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, l3 = 1 - l1 - l2;
    if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue;
    const y = l1 * t[1] + l2 * t[4] + l3 * t[7];
    if (y > top) top = y;
    if (y < bot) bot = y;
    n++;
  }
  return { n: n, top: top, bot: bot };
}
// a mesh against the surface: how far its highest point stands over the top, its lowest under the belly
function against(list) {
  const NS = 4, r = { above: -Infinity, below: -Infinity, off: 0, at: null, tris: 0 };
  for (const t of trisOf(list)) {
    r.tris++;
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NS - i; j++) {
      const a = i / NS, b = j / NS, c = 1 - a - b;
      const x = t[0] * c + t[3] * a + t[6] * b, y = t[1] * c + t[4] * a + t[7] * b, z = t[2] * c + t[5] * a + t[8] * b;
      const s = plumb(x, z);
      if (s.n < 2 || s.top - s.bot < 1e-6) { r.off++; continue; }
      if (y - s.top > r.above) { r.above = y - s.top; r.at = [x, y, z]; }
      if (s.bot - y > r.below) r.below = s.bot - y;
    }
  }
  return r;
}

// ============================================================ CLOSED
console.log("CLOSED");
{
  // the panes' and the openings' knots are the skin's own
  const at = new Set(), P = centre.geometry.attributes.position.array;
  for (let i = 0; i < P.length; i += 3) at.add(P[i] + "," + P[i + 1] + "," + P[i + 2]);
  for (const o of [glass, mouth]) {
    const p = o.geometry.attributes.position.array; let stray = 0;
    for (let i = 0; i < p.length; i += 3) if (!at.has(p[i] + "," + p[i + 1] + "," + p[i + 2])) stray++;
    check(stray === 0 && o.parent === centre.parent, o.name + ": " + p.length / 3 + " knots, " + stray + " of them not a knot of the skin");
  }
  // one cell, one owner
  const own = new Set(); let twice = 0;
  for (const o of [centre, glass, mouth]) for (const t of tris(o)) {
    const k = [key(t[0], t[1], t[2]), key(t[3], t[4], t[5]), key(t[6], t[7], t[8])].sort().join("|");
    if (own.has(k)) twice++; else own.add(k);
  }
  check(twice === 0, "no cell is drawn by two of skin / panes / openings (" + twice + ")");
  // welded, the whole airframe's only open edges are the two bay openings
  // (body, outer panels, every control surface: the doors are leaves of their own)
  const E = openEdges(trisOf(skin.concat([glass, mouth])));
  let bay = 0, other = 0, where = null;
  for (const mid of E.values()) {
    const s = plumb(mid[0], mid[2]);
    if (Math.abs(mid[0]) < 2.2 && mid[1] < (s.top + s.bot) / 2) bay++;
    else { other++; where = mid; }
  }
  console.log("    skin + panes + openings welded: " + E.size + " open edges = " + bay + " round the two bay openings + " + other + " elsewhere");
  check(other === 0, "the skin has no open edge anywhere but the bay openings" + (where ? " (one at " + where.map(f3).join(", ") + ")" : ""));
  check(bay === 60, "the bay openings are where they were (" + bay + " edges)");
  // a plumb line never meets the surface once
  let once = 0, cols = 0, w = null;
  for (let x = -26; x <= 26; x += 0.25) for (let z = -11; z <= 11; z += 0.25) {
    const s = plumb(x + 0.013, z + 0.017);
    if (!s.n) continue;
    cols++;
    if (s.n === 1 || s.top - s.bot < 1e-6) { once++; w = [x, z]; }
  }
  check(once === 0, cols + " plumb lines through the planform, " + once + " meet the surface only once" + (w ? " (one at x " + w[0] + ", z " + w[1] + ")" : ""));
  check(triCount(glass) === 104 && triCount(mouth) > 60, "panes " + triCount(glass) + " triangles, openings " + triCount(mouth) + " (inlet faces, lip teeth, nozzle slots)");
}

// ============================================================ FLUSH
console.log("FLUSH (cruise: gear up, bays shut)");
root.position.y = 500;                       // gear up, bays shut, lamps out, surfaces trimmed
rig.settle();
root.updateMatrixWorld(true);
const cruise = all().filter(shown);
{
  const LIMIT = {       // [proud of the top, under the belly], metres
    "b2-fittings": [0.10, 0.24],     // the frame posts' own section; the blade antennas under the centrebody
    "b2-crew": [-0.10, 0],                  // inside, with room
    "b2-cabin": [1e-6, 0],                                         // hung from the panes' own edge: never over it
  };
  const names = Array.from(new Set(cruise.map((o) => o.name)));
  for (const n of names) {
    if (/^b2-(skin|door|glass|mouth)$/.test(n)) continue;
    const lim = LIMIT[n];
    if (!lim) { check(false, n + " is drawn in the cruise and has no business there"); continue; }
    const r = against(cruise.filter((o) => o.name === n));
    console.log("    " + n.padEnd(12) + " " + String(r.tris).padStart(5) + " triangles   highest point " + f3(r.above) + " over the top skin, lowest " + f3(r.below) + " under the belly");
    check(r.above <= lim[0] && r.below <= lim[1] && r.off === 0, n + " within " + lim[0] + " of the top and " + lim[1] + " of the belly, none of it outside the planform" +
      (r.above > lim[0] ? " (worst at " + r.at.map(f3).join(", ") + ")" : ""));
  }
  const E = openEdges(trisOf(skin.concat([glass, mouth])));
  check(E.size === 60, "trimmed for the cruise the skin still has no open edge but the bay openings (" + E.size + " open edges)");
  const hid = ["b2-launcher", "b2-store", "b2-bay", "b2-gear", "b2-wells", "b2-lamps"];
  for (const n of hid) check(named(n).length > 0 && named(n).every((o) => !shown(o)), n + " is not drawn in the cruise (" + named(n).length + " meshes)");
}

// ============================================================ LINERS
console.log("LINERS");
{
  // behind the panes: panes + liner weld into one closed solid, so no line in through a pane leaves the cabin
  const cabin = named("b2-cabin");
  const E = openEdges(trisOf([glass].concat(cabin)));
  check(cabin.length === 1 && E.size === 0, "the cabin behind the panes is closed (" + E.size + " open edges in panes + liner)" +
    (E.size ? " (one at " + E.values().next().value.map(f3).join(", ") + ")" : ""));
  // ... and the seat's host can take it away: it is the group's cabinShell, and city/cockpit_view.js hides and restores it
  const view = fs.readFileSync(ROOT + "/src/city/cockpit_view.js", "utf8");
  const hides = (view.match(/shell\.visible = false/g) || []).length, restores = (view.match(/shell\.visible = r\._shellWas/g) || []).length;
  check(root.userData.cabinShell === cabin[0] && cabin[0].userData.seeThrough === true && /userData\.cabinShell/.test(view) && hides === 1 && restores === 1,
    "the liner is the host's to hide from the seat (userData.cabinShell; cockpit_view.js mount hides it, unmount restores it)");
  // the bay: its walls stand on the opening's own edge
  const rim = openEdges(trisOf([centre, glass, mouth]));
  const shell = named("b2-bay");
  const SE = openEdges(trisOf(shell));
  let offRim = 0;
  for (const id of SE.keys()) if (!rim.has(id)) offRim++;
  check(SE.size > 0 && offRim === 0, "the bay liner's " + SE.size + " open edges are edges of the belly opening (" + offRim + " are not)");
  let covered = 0, bayRim = 0;
  for (const [id, mid] of rim) { if (Math.abs(mid[0]) < 2.2) { bayRim++; if (SE.has(id)) covered++; } }
  check(covered === bayRim, "every edge of the belly opening carries the liner (" + covered + " of " + bayRim + ")");
}

// ============================================================ BAYS OPEN
console.log("BAYS OPEN");
{
  rig.setBay(1);
  root.updateMatrixWorld(true);
  check(R.bays.length === 2 && R.bays.every((B) => B.open === 1 && B.rla.visible && B.bombs.length === 8 && B.bombs.every((b) => b.home && shown(b.mesh))), "two launchers, eight weapons each, drawn while the doors are open");
  for (const n of ["b2-bay", "b2-launcher", "b2-store"]) {
    const list = named(n);
    check(list.length > 0 && list.every(shown), n + " is drawn (" + list.length + ")");
    const r = against(list);      // against the CLOSED hull: the surface was gridded with the doors shut
    console.log("    " + n.padEnd(12) + " " + String(r.tris).padStart(5) + " triangles   highest point " + f3(r.above) + " over the top skin, lowest " + f3(r.below) + " under the shut doors");
    check(r.above <= -0.05, n + " stays under the upper skin (" + f3(r.above) + ")");
    if (n === "b2-bay") check(r.below <= 0, "the bay liner does not hang below the belly (" + f3(r.below) + ")");
  }
  rig.setBay(0);
  root.updateMatrixWorld(true);
  check(R.bays.every((B) => !B.rla.visible) && !R.bayWalls.visible, "and hidden again when they shut");
  rig.setGear(1);
  root.updateMatrixWorld(true);
  const r = against(named("b2-wells"));
  console.log("    b2-wells     " + String(r.tris).padStart(5) + " triangles   lowest " + f3(r.below) + " under the belly (gear down)");
  check(shown(named("b2-wells")[0]) && r.below <= 0.03 && r.below > 0, "the open wells lie on the belly (within 0.03 of it)");
  rig.setGear(0);
  root.updateMatrixWorld(true);
}

// ============================================================ COLOUR
console.log("COLOUR");
{
  const dec = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // the paint: the mean of the upper half of the skin's canvas, decoded as the renderer decodes it
  const map = centre.material.map, img = map && map.image, d = img && img._data ? img._data() : null;
  check(!!d && map.colorSpace === THREE.SRGBColorSpace, "the skin is painted in a canvas the renderer decodes from sRGB");
  let paint = 0, n = 0;
  if (d) for (let y = 0; y < img.height / 2; y += 4) for (let x = 0; x < img.width; x += 4) { const o = (y * img.width + x) * 4; paint += lum(dec(d[o] / 255), dec(d[o + 1] / 255), dec(d[o + 2] / 255)); n++; }
  paint /= n || 1;
  const gm = glass.material, gl = lum(gm.color.r, gm.color.g, gm.color.b);
  console.log("    linear luminance: paint " + paint.toFixed(4) + ", glass " + gl.toFixed(4) + " at opacity " + gm.opacity);
  check(gl < 0.5 * paint, "the glass is darker than the paint around it (" + gl.toFixed(4) + " < half of " + paint.toFixed(4) + ")");
  check(gm.transparent && gm.opacity >= 0.75 && gm.depthWrite === false, "the panes hide the cabin: opacity " + gm.opacity);
  const mm = mouth.material;
  check(lum(mm.color.r, mm.color.g, mm.color.b) < 0.01 && mm.side === THREE.FrontSide, "the engine openings are black and one-sided");
  for (const nme of ["b2-fittings", "b2-crew"]) {
    const c = named(nme)[0].geometry.attributes.color.array; let mx = 0;
    for (let i = 0; i < c.length; i += 3) mx = Math.max(mx, lum(c[i], c[i + 1], c[i + 2]));
    console.log("    " + nme + ": brightest vertex " + mx.toFixed(4));
    if (nme === "b2-fittings") check(mx < paint, "nothing in the cabin or the frames is brighter than the paint (" + mx.toFixed(4) + " < " + paint.toFixed(4) + ")");
  }
  // the splitter: a dark band across the nacelle ahead of each inlet, in the paint
  if (d) {
    // the upper surface's (x, z) -> uv is one affine map; take it from the skin itself
    const g = centre.geometry, p = g.attributes.position, uv = g.attributes.uv;
    let a = -1, b = -1, c = -1;
    for (let i = 0; i < p.count && c < 0; i++) {
      if (uv.getY(i) < 0.5) continue;                        // the upper half of the sheet is the upper surface
      if (a < 0) a = i;
      else if (b < 0) { if (Math.abs(p.getX(i) - p.getX(a)) < 1e-6 && Math.abs(p.getZ(i) - p.getZ(a)) > 1) b = i; }
      else if (Math.abs(p.getX(i) - p.getX(a)) > 1) c = i;
    }
    const dz = p.getZ(b) - p.getZ(a), dx = p.getX(c) - p.getX(a);
    const vz = (uv.getY(b) - uv.getY(a)) / dz, ux = (uv.getX(c) - uv.getX(a)) / dx;
    const U = (x) => uv.getX(a) + (x - p.getX(a)) * ux, Vv = (z) => uv.getY(a) + (z - p.getZ(a)) * vz;
    // scan the chord line through the middle of each inlet, from its face forward
    const mp = mouth.geometry.attributes.position;
    for (const side of [-1, 1]) {
      const x = side * 5.0, col = [];
      let face = -Infinity;
      for (let i = 0; i < mp.count; i++) if (Math.abs(mp.getX(i) - x) < 1e-4 && mp.getZ(i) > face) face = mp.getZ(i);
      for (let z = face + 0.06; z < face + 1.3; z += 0.02) {
        const tx = Math.min(img.width - 1, Math.floor(U(x) * img.width)), ty = Math.min(img.height - 1, Math.floor((1 - Vv(z)) * img.height)), o = (ty * img.width + tx) * 4;
        col.push(lum(dec(d[o] / 255), dec(d[o + 1] / 255), dec(d[o + 2] / 255)));
      }
      const sorted = col.slice().sort((p0, p1) => p0 - p1), dark = sorted[0], med = sorted[col.length >> 1];
      check(dark < 0.45 * med, "a painted splitter ahead of the " + (side > 0 ? "port" : "starboard") + " inlet (darkest " + dark.toFixed(4) + " against " + med.toFixed(4) + " along the chord)");
    }
  }
}

// ============================================================ COST
console.log("COST");
{
  let draws = 0, tri = 0;
  for (const o of cruise) { draws++; tri += triCount(o); }
  const seen = new Set(); let bytes = 0, total = 0;
  for (const o of all()) {
    total += triCount(o);
    const g = o.geometry; if (seen.has(g)) continue; seen.add(g);
    for (const a in g.attributes) bytes += g.attributes[a].array.byteLength;
    if (g.index) bytes += g.index.count * (g.attributes.position.count > 65535 ? 4 : 2);   // as the renderer uploads it
  }
  console.log("    cruise: " + draws + " draws, " + tri + " triangles   (was 41 draws, 23,816 triangles)");
  console.log("    whole airframe: " + all().length + " meshes, " + total + " triangles, " + (bytes / 1024).toFixed(0) + " KB of geometry, built once for every B-2");
  check(draws <= 24, "cruise draws " + draws + " <= 24");
  check(tri <= 17500, "cruise triangles " + tri + " <= 17,500");
  check(bytes <= 1100 * 1024, "geometry " + (bytes / 1024).toFixed(0) + " KB <= 1,100 KB");
  const ud = root.userData;
  check(ud.rig === rig && ud.bombBay === true && ud.pilot && ud.pilot.userData.crewFigure && ud.cockpit && ud.crewSeats.length === 2 && ud.aircraftDims.family === "B-2-stealth",
    "the host's handles are intact (rig, bombBay, pilot, cockpit eye, crew seats, dims)");
}

console.log(fails ? "\n" + fails + " FAILED" : "\nthe B-2's skin is closed and nothing stands through it");
process.exit(fails ? 1 : 0);
