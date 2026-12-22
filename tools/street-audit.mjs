#!/usr/bin/env node
/* tools/street-audit.mjs: THE SMALL WEIRD THINGS A PLAYER SEES IN THE STREET.

   tools/building-audit.mjs asks every shell of the shared building code
   whether it is a building. This asks everything else: the airports, the
   marina, the docks, the planned cities, the street furniture. It starts the
   game at a place (its own small world there, core/slice.js), plays it for a
   few seconds so what is built when somebody comes is built, takes the static
   batching off so every mesh is still the one its builder made, and splits
   all of it into PARTS (the pieces of a mesh that hang together). Then:

     floats    a part (or a group of parts that touch) that stands on nothing
     bare      a mesh with no material, a white default one, or asking for
               vertex colours or a picture it does not have
     board     a sign with a picture on it and no words or drawing in that
               picture; the same words twice in one place
     fight     two faces in one plane that do not draw the same pixel
     doorway   something solid standing in a door people use
     road      something solid standing on a carriageway
     through   a tree or a pole up through a roof, an awning or a wall
     parked    a parked car inside something solid
     step      a door with no floor behind it or before it, or with the ground
               higher than its sill
     seat      a seat with its back to the room: a wall where the knees go

   Each finding says which file and line put the thing there.

     nice -n 10 node tools/street-audit.mjs --world gang --at 252,-700,90
     nice -n 10 node tools/street-audit.mjs --world frontier --at 0,-700,90 --device phone
       --only floats,bare   --show n   --json f.json   --frames n   --each (every pair of faces)
       --small 0.1          floating things down to this size (0.3 m)
       --y 4.6              stand at this height: a room is only fitted out on the storey you are on
       --full               the whole world's builders for real, nothing from
                            the recording (src/city/slice_manifest.js)
   Exit 1 when it finds any. */
import fs from "node:fs";
import { loadGame, startRun, ROOT } from "./lib/city-node.mjs";
import { meshQuads } from "./lib/facade-geom.mjs";

const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d), flag = (k) => argv.includes(k);
const WORLD = arg("--world", "gang"), DEVICE = arg("--device", "desktop"), SHOW = +arg("--show", 14), FRAMES = +arg("--frames", 80);
const [X, Z, R] = arg("--at", "252,-700,90").split(",").map(Number);
const ONLY = arg("--only", null), want = (k) => !ONLY || ONLY.split(",").includes(k);
Error.stackTraceLimit = 14;
const G = loadGame({ device: DEVICE, frontier: WORLD === "frontier", root: arg("--root", ROOT),
  search: "seed=90210&slice=" + [X, Z, R].join(",") + "&sliceView=" + arg("--view", 40) + (flag("--full") ? "&stream=0" : "") });
const C = G.CBZ, T = G.THREE, say = G.print, t0 = Date.now();

/* WHO PUT IT THERE: the first lines of the game's own code on the stack when an
   object was added to something. Kits add for their callers, so a few deep. */
const srcs = new Map(), srcOf = new WeakMap(), SRC = arg("--root", ROOT) + "/src/";
{
  const add = T.Object3D.prototype.add, short = new Map(), sites = (e, cs) => cs;
  const name = (f) => { let q = short.get(f); if (q === undefined) short.set(f, q = f && f.startsWith(SRC) && !/vendor/.test(f) ? f.slice(SRC.length).replace(/^(city|world|core|systems)\//, "") : ""); return q; };
  T.Object3D.prototype.add = function (o) {
    if (arguments.length === 1 && o && !srcOf.has(o)) {
      const was = Error.prepareStackTrace; Error.prepareStackTrace = sites; const cs = new Error().stack; Error.prepareStackTrace = was;
      let q = "", n = 0, last = ""; for (let i = 0; i < cs.length && n < 4; i++) { const f = name(cs[i].getFileName()); if (!f) continue; const l = f + ":" + cs[i].getLineNumber(); if (l === last) continue; q += (n ? " < " : "") + l; last = l; n++; }
      let k = srcs.get(q); if (k === undefined) srcs.set(q, k = q || "?"); srcOf.set(o, k);      // (one string for all that come from there)
    }
    return add.apply(this, arguments);
  };
}
const srcFor = (o) => { for (let p = o; p; p = p.parent) { const s = srcOf.get(p); if (s && s !== "?") return s; } return "?"; };
// nothing is merged: a mesh stays the one its builder made
for (const k of ["batchStaticUnder", "instanceStaticUnder"]) C[k] = () => null;
// ... and keeps its vertices (given to a card that is not there they read back as zeros)
for (const k of ["gpuOnlyAttrs", "freeStaticArrays"]) if (C[k]) C[k] = () => 0;

// (nobody in the street: the people are not what is asked about, and they are half the memory)
if (C.CITY && !flag("--people")) { C.CITY.peds = 0; C.CITY.cops = 0; C.CITY.traffic = 0; }
const A = await startRun(G, { origin: "exec" });
const P = C.player;
const put = () => { P._aircraft = null; P.pos.x = X; P.pos.z = Z; P.pos.y = arg("--y", null) != null ? +arg("--y") : (C.floorAt ? C.floorAt(X, Z, 3) : 0) || 0; P.vy = 0; P.hp = 100; const ch = C.playerChar && C.playerChar.group; if (ch) ch.position.copy(P.pos); if (C.camera) C.camera.position.set(X + 4, P.pos.y + 2.2, Z - 4); };
for (let i = 0; i < FRAMES; i += 10) { put(); await G.play(10); }
// (a planned city's near buildings are built a slice a frame, city/metro.js: all of them now)
if (C.metroStream && C.metroStream.pump) for (let i = 0; i < 600 && C.metroStream.pump(60); i++) if (i % 20 === 19) { put(); await G.play(1); }
// (and its near tile here whatever the streamer thinks of a player it cannot see walk)
let nearTiles = 0;
for (const M of C.metroCities || []) for (const t of M.tiles || []) {
  if (!(t.x0 < X + R && t.x1 > X - R && t.z0 < Z + R && t.z1 > Z - R) || !C.metroStream) continue;
  C.metroStream.buildPart(M, t, "gnd"); C.metroStream.buildPart(M, t, "fab"); nearTiles++;
  for (const q of [t.fab && t.fab.mesh, t.gnd && t.gnd.mesh]) for (let p = q; p && p !== C.scene; p = p.parent) p.visible = true; if (t.fab && t.fab.far) t.fab.far.visible = false;
}
if (C.cityFlushPools) C.cityFlushPools();
C.scene.updateMatrixWorld(true); A.root.updateWorldMatrix(true, true);
const near = (x, z, m) => Math.hypot(x - X, z - Z) < R + (m || 0);
const off = (o) => o.visible === false && !(C.farcullHides && C.farcullHides(o));      // (what the game hides because its camera is far is still there)
const ground = (x, z) => { const h = +A.groundHeightAt(x, z); return Number.isFinite(h) ? h : 0; };
const wet = (x, z) => { try { return !!(C.cityWaterAt && C.cityWaterAt(x, z)); } catch (e) { return false; } };

/* ---- what is not a thing standing there: people, animals, cars, sky, sea,
   ground, light ---------------------------------------------------------- */
const moving = new Set();
for (const L of [C.cityPeds, C.cityCars, C.cityCops, C.npcs, C.cityAnimals, C.cityBoats, C.cityAircraft]) for (const a of L || []) { const g = a && (a.group || (a.char && a.char.group) || a.mesh); if (g) moving.add(g); }
if (C.playerChar && C.playerChar.group) moving.add(C.playerChar.group);
// (whole words where a word hides in another: a mooring is no ring, a seat no sea, a drain no rain)
const SKIP = /crowd|pedinst|corona|glow|halo|cloud|smoke|shadow|decal|terrain|grass|pointer|marker|lens-?flare|light-?beam|(^|[^a-z])ring$|(^|[^a-z])(fx|sea|star|stars|rain|river|sky|bird|birds|dust|trail|foam|water|spark|sparks|ground)([^a-z]|$)/i;
const why = (o) => {      // (what it is, when it is not a thing standing there)
  for (let p = o; p; p = p.parent) {
    if (moving.has(p)) return "people and cars";
    const u = p.userData || {}; if (u.ped || u.char || u.car || u.crowd) return "people and cars"; if (u.terrain && p === o || u.worldSurface) return "ground"; if (u.fx || u.isShadow) return "effects"; if (u.farLod != null || u.metroFar) return "far copies";
    if (p === C.camera) return "the camera's";
  }
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (o.isSkinnedMesh) return "people and cars"; if (o.isSprite || o.isPoints || o.isLine) return "effects";
  if (m && (m.blending === T.AdditiveBlending || m.colorWrite === false || m.isShadowMaterial)) return "effects";
  return SKIP.test(o.name || "") ? "by name" : m && SKIP.test(m.name || "") ? "by material" : "";
};
const skipped = new Map();

/* ---- the parts ---------------------------------------------------------- */
const parts = [], meshes = [], v = new T.Vector3(), im = new T.Matrix4(), bb = new T.Box3(), wide = [];
const hex = (m) => (m && m.color ? "#" + m.color.getHexString() : m ? m.type : "none");
function split(o, M, tag) {
  const g = o.geometry, p = g.attributes.position, n = p.count, I = g.index, nT = (I ? I.count : n) / 3 | 0;
  if (!p.array && !p.isInterleavedBufferAttribute) return;
  const W = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
  // only the triangles round here (a planned city's tile is 800 m of buildings in one mesh)
  const T3 = []; for (let t = 0; t < nT; t++) { const a = (I ? I.getX(t * 3) : t * 3), b = (I ? I.getX(t * 3 + 1) : t * 3 + 1), c = (I ? I.getX(t * 3 + 2) : t * 3 + 2), x0 = Math.min(W[a * 3], W[b * 3], W[c * 3]), x1 = Math.max(W[a * 3], W[b * 3], W[c * 3]), z0 = Math.min(W[a * 3 + 2], W[b * 3 + 2], W[c * 3 + 2]), z1 = Math.max(W[a * 3 + 2], W[b * 3 + 2], W[c * 3 + 2]); if (x1 < X - R - 30 || x0 > X + R + 30 || z1 < Z - R - 30 || z0 > Z + R + 30) continue; T3.push(a, b, c); }
  const nL = T3.length / 3; if (!nL) return;
  // weld by place, join by triangle
  const weld = new Map(), id = new Int32Array(n).fill(-1), par = []; const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const i of T3) { if (id[i] >= 0) continue; const k = Math.round(W[i * 3] * 500) + "," + Math.round(W[i * 3 + 1] * 500) + "," + Math.round(W[i * 3 + 2] * 500); let w = weld.get(k); if (w === undefined) { w = par.length; par.push(w); weld.set(k, w); } id[i] = w; }
  const at = (t, k) => T3[t * 3 + k];
  for (let t = 0; t < nL; t++) { const a = find(id[at(t, 0)]), b = find(id[at(t, 1)]), c = find(id[at(t, 2)]); par[b] = a; par[find(c)] = find(a); }
  // two passes: every part's box, then the triangles' own boxes of the big ones
  // (a big part is asked by its triangles: a fence round a yard holds nothing in it)
  const by = new Map(), root = new Int32Array(nL);
  for (let t = 0; t < nL; t++) {
    const r = root[t] = find(id[at(t, 0)]); let e = by.get(r); if (!e) by.set(r, e = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, n: 0, tri: null, big: false, o, tag }); e.n++;
    for (let k = 0; k < 3; k++) { const q = at(t, k) * 3, x = W[q], y = W[q + 1], z = W[q + 2]; if (x < e.x0) e.x0 = x; if (x > e.x1) e.x1 = x; if (y < e.y0) e.y0 = y; if (y > e.y1) e.y1 = y; if (z < e.z0) e.z0 = z; if (z > e.z1) e.z1 = z; }
  }
  const mine = new Map();
  for (const [r, e] of by) {
    if (!Number.isFinite(e.x0 + e.y0 + e.z0) || e.x1 < X - R - 6 || e.x0 > X + R + 6 || e.z1 < Z - R - 6 || e.z0 > Z + R + 6) continue; /* (a long one is here if any of it is) */
    e.big = (e.x1 - e.x0 > 2.5 && e.z1 - e.z0 > 2.5 || Math.max(e.x1 - e.x0, e.y1 - e.y0, e.z1 - e.z0) > 6) && e.n > 1;
    if (e.big) { e.tri = new Float32Array(e.n * 6); mine.set(r, 0); } parts.push(e);
  }
  if (mine.size) for (let t = 0; t < nL; t++) {
    const w = mine.get(root[t]); if (w === undefined) continue; const q = by.get(root[t]).tri;
    for (let a = 0; a < 3; a++) { const p0 = W[at(t, 0) * 3 + a], p1 = W[at(t, 1) * 3 + a], p2 = W[at(t, 2) * 3 + a]; q[w + a * 2] = Math.min(p0, p1, p2); q[w + a * 2 + 1] = Math.max(p0, p1, p2); }
    mine.set(root[t], w + 6);
  }
  // (only what is near is kept of a mesh that goes on for a kilometre)
  for (const [r] of mine) { const e = by.get(r), q = e.tri; let w = 0; for (let k = 0; k < q.length; k += 6) { if (q[k + 1] < X - R - 6 || q[k] > X + R + 6 || q[k + 5] < Z - R - 6 || q[k + 4] > Z + R + 6) continue; for (let a = 0; a < 6; a++) q[w++] = q[k + a]; } e.tri = w === q.length ? q : q.slice(0, w); }
}
const each = (o, f) => { if (off(o)) return; f(o); for (const c of o.children) each(c, f); };
each(C.scene, (o) => {
  if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position ) return;
  { const w = why(o); if (w) { bb.copy(o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)).applyMatrix4(o.matrixWorld); if (bb.max.x > X - R && bb.min.x < X + R && bb.max.z > Z - R && bb.min.z < Z + R) { const k = w + ": " + (o.name || (o.material && o.material.name) || "unnamed"); skipped.set(k, (skipped.get(k) || 0) + 1); } return; } }
  const g = o.geometry; if (!g.boundingBox) try { g.computeBoundingBox(); } catch (e) { return; } if (!g.boundingBox) return;
  const tag = o.name || hex(Array.isArray(o.material) ? o.material[0] : o.material);
  if (o.isInstancedMesh) {
    let any = 0;
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); im.premultiply(o.matrixWorld); bb.copy(g.boundingBox).applyMatrix4(im); if (bb.max.x - bb.min.x + bb.max.y - bb.min.y + bb.max.z - bb.min.z < 0.01 || !near((bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2, 6)) continue; any++;
      parts.push({ x0: bb.min.x, x1: bb.max.x, y0: bb.min.y, y1: bb.max.y, z0: bb.min.z, z1: bb.max.z, n: 1, o, tag, inst: i, tri: null }); }
    if (any) meshes.push(o); return;
  }
  bb.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
  if (bb.min.x > X + R || bb.max.x < X - R || bb.min.z > Z + R || bb.max.z < Z - R) return;
  if (Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) > 1500) { wide.push(tag); return; }
  meshes.push(o); split(o, o.matrixWorld, tag);
});
{ let w = 0; for (const e of parts) if (!e.tri || e.tri.length) parts[w++] = e; parts.length = w; }      // (a long one whose triangles are all elsewhere)
function planned() { let n = 0, best = null, bd = 1e9; for (const M of C.metroCities || []) for (const b of (M.plan && M.plan.bldgs) || []) { const d = Math.hypot(b.x - X, b.z - Z); if (d < R + 8) n++; if (d < bd) { bd = d; best = b; } } return n + " buildings planned here" + (best ? " (nearest " + Math.round(best.x) + "," + Math.round(best.z) + ")" : ""); }
// (is the place there? its recorded buildings, standing or put away)
const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
const recorded = (A.root.userData.shells || []).filter((b) => b && b.group && near(b.ox, b.oz)), up = recorded.filter((b) => { for (let p = b.group; p; p = p.parent) { if (off(p)) return false; if (p === C.scene) return true; } return false; });
if (up.length < recorded.length) for (const b of recorded.filter((q) => !up.includes(q)).slice(0, 5)) { let t = b.group, vis = []; while (t.parent) { if (t.visible === false) vis.push(t.name || t.type); t = t.parent; } say("    not standing: " + Math.round(b.ox) + "," + Math.round(b.oz) + " st " + b.storeys + ", top of its tree " + (t === C.scene ? "the scene" : t.name || t.type) + (vis.length ? ", hidden at " + vis.join(" < ") : "")); }
say("  buildings recorded here " + recorded.length + ", standing " + up.length + (nearTiles ? ", planned-city tiles built " + nearTiles + ", " + planned() : "") + "; slice " + (C.slice ? Math.round(C.slice.x) + "," + Math.round(C.slice.z) + " keeps " + Math.round(C.slice.keepR()) + " m" : "none"));
say(WORLD + " " + [X, Z, R].join(",") + " " + DEVICE + ": " + ((Date.now() - t0) / 1000).toFixed(0) + " s, " + meshes.length + " meshes in " + parts.length + " parts, " + G.errors.length + " script errors" + (wide.length ? "; world-wide, not asked: " + [...new Set(wide)].slice(0, 6).join(", ") : ""));
for (const e of [...new Set(G.errors.map((x) => x.split("\n")[0].slice(0, 180)))].slice(0, 6)) say("  error: " + e);

{ const L = [...skipped].filter(([k]) => !/^(people|the camera|effects: unnamed)/.test(k)).sort((p, q) => q[1] - p[1]); if (L.length) say("  not looked at: " + L.slice(0, 24).map(([k, n]) => k + (n > 1 ? " x" + n : "")).join("; ") + (L.length > 24 ? "; and " + (L.length - 24) + " more" : "")); }
// --dump x,z,r[;x,z,r]: every part at a spot, to look a finding in the eye
for (const spot of arg("--dump", "").split(";").filter(Boolean)) { const [dx, dz, dr] = spot.split(",").map(Number); const L = parts.filter((e) => e.x1 > dx - dr && e.x0 < dx + dr && e.z1 > dz - dr && e.z0 < dz + dr).sort((a, b) => a.y0 - b.y0); say("  " + L.length + " parts at " + dx + "," + dz + ", ground " + ground(dx, dz).toFixed(2) + (wet(dx, dz) ? ", water" : "")); for (const e of L.slice(0, 60)) say("    y " + e.y0.toFixed(2) + ".." + e.y1.toFixed(2) + " x " + e.x0.toFixed(2) + ".." + e.x1.toFixed(2) + " z " + e.z0.toFixed(2) + ".." + e.z1.toFixed(2) + (e.big ? " big" : "") + " " + e.tag + " " + hex(Array.isArray(e.o.material) ? e.o.material[0] : e.o.material) + "; " + srcFor(e.o).split(" < ").slice(0, 2).join(" < ")); }

const found = {}, put1 = (k, sig, line, at, size) => { const F = found[k] || (found[k] = new Map()); const e = F.get(sig); if (e) { e.n++; if ((size || 0) > e.size) { e.size = size; e.at = at; e.line = line; } } else F.set(sig, { n: 1, line, at, size: size || 0 }); };
const f1 = (a) => (Math.round(a * 10) / 10).toString(), mid = (e) => f1((e.x0 + e.x1) / 2) + "," + f1(e.y0) + "," + f1((e.z0 + e.z1) / 2), dim = (e) => f1(e.x1 - e.x0) + "x" + f1(e.y1 - e.y0) + "x" + f1(e.z1 - e.z0);

/* ---- floats ------------------------------------------------------------- */
if (want("floats")) {
  const E = 0.06, CELL = 3, grid = new Map(), par = Int32Array.from(parts, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  let nB = 0; for (const e of parts) nB += e.tri ? e.tri.length / 6 : 1;
  const B = new Float32Array(nB * 6), own = new Int32Array(nB); { let w = 0; parts.forEach((e, i) => { if (e.tri) for (let k = 0; k < e.tri.length; k += 6) { for (let a = 0; a < 6; a++) B[w * 6 + a] = e.tri[k + a]; own[w++] = i; } else { B.set([e.x0, e.x1, e.y0, e.y1, e.z0, e.z1], w * 6); own[w++] = i; } }); }
  for (let bi = 0; bi < nB; bi++) { const q = bi * 6; for (let a = Math.floor((B[q] - E) / CELL); a <= Math.floor((B[q + 1] + E) / CELL); a++) for (let b = Math.floor((B[q + 4] - E) / CELL); b <= Math.floor((B[q + 5] + E) / CELL); b++) { const k = a * 8192 + b; let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(bi); } }
  for (const L of grid.values()) {
    L.sort((p, q) => B[p * 6 + 2] - B[q * 6 + 2]); const act = []; let n = 0;
    for (const i of L) { const p = i * 6; let w = 0; for (let k = 0; k < n; k++) { const j = act[k], q = j * 6; if (B[q + 3] + E < B[p + 2]) continue; act[w++] = j; if (own[j] !== own[i] && B[q] - E <= B[p + 1] && B[q + 1] + E >= B[p] && B[q + 4] - E <= B[p + 5] && B[q + 5] + E >= B[p + 4]) { const r = find(own[j]), s = find(own[i]); if (r !== s) par[r] = s; } } act[w++] = i; n = w; }
  }
  const stands = new Set();
  parts.forEach((e, i) => { const cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2; let lo = Math.max(ground(cx, cz), ground(e.x0, e.z0), ground(e.x1, e.z1)); if (wet(cx, cz)) lo = Math.max(lo, 0.6); if (e.y0 <= lo + 0.14) stands.add(find(i)); });
  const groups = new Map(); parts.forEach((e, i) => { const r = find(i); if (stands.has(r)) return; let g = groups.get(r); if (!g) groups.set(r, g = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, n: 0, top: null }); g.n++; for (const k of ["x0", "y0", "z0"]) g[k] = Math.min(g[k], e[k]); for (const k of ["x1", "y1", "z1"]) g[k] = Math.max(g[k], e[k]); const s = (e.x1 - e.x0) * (e.y1 - e.y0 + 0.05) * (e.z1 - e.z0 + 0.05); if (!g.top || s > g.s) { g.top = e; g.s = s; } });
  for (const g of groups.values()) {
    const cx = (g.x0 + g.x1) / 2, cz = (g.z0 + g.z1) / 2; if (!near(cx, cz) || Math.max(g.x1 - g.x0, g.y1 - g.y0, g.z1 - g.z0) < +arg("--small", 0.3)) continue;
    // the nearest thing that stands
    let gap = g.y0 - ground(cx, cz), S = 4; const a0 = Math.floor((g.x0 - S) / CELL), a1 = Math.floor((g.x1 + S) / CELL), b0 = Math.floor((g.z0 - S) / CELL), b1 = Math.floor((g.z1 + S) / CELL);
    if ((a1 - a0) * (b1 - b0) < 900) for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) for (const bi of grid.get(a * 8192 + b) || []) { const q = bi * 6; if (!stands.has(find(own[bi]))) continue; const d = Math.hypot(Math.max(0, B[q] - g.x1, g.x0 - B[q + 1]), Math.max(0, B[q + 2] - g.y1, g.y0 - B[q + 3]), Math.max(0, B[q + 4] - g.z1, g.z0 - B[q + 5])); if (d < gap) gap = d; }
    if (gap < 0.1) continue;
    const s = srcFor(g.top.o); put1("floats", g.top.tag + "|" + s.split(" < ")[0] + "|" + dim(g.top), g.n + " part" + (g.n > 1 ? "s" : "") + ", " + g.top.tag + " " + dim(g) + ", " + gap.toFixed(2) + " m from anything; " + s, mid(g), gap);
  }
}

/* ---- bare --------------------------------------------------------------- */
if (want("bare")) for (const o of meshes) {
  const ms = Array.isArray(o.material) ? o.material : [o.material], g = o.geometry; let why = "";
  for (const m of ms) {
    if (!m) { why = "no material"; continue; }
    if (m.vertexColors && !g.attributes.color) why = "asks for vertex colours, has none";
    else if (m.isMeshNormalMaterial) why = "the rainbow test material";
    else if (m.color && !Number.isFinite(m.color.r + m.color.g + m.color.b)) why = "its colour is not a number";
    else if (m.map && m.map.image && m.map.image._blank && m.map.image.width * m.map.image.height > 1) why = "its picture is an empty canvas";   // (1x1: given back after the upload, core/texfree.js)
    else if ((m.type === "MeshBasicMaterial" || m.type === "MeshStandardMaterial" || m.type === "MeshLambertMaterial") && !m.map && !m.vertexColors && !o.instanceColor && m.color.getHex() === 0xffffff && !m.transparent && !m.name && !Object.prototype.hasOwnProperty.call(m, "onBeforeCompile") && !(m.emissive && m.emissive.getHex())) why = "plain white " + m.type;
  }
  if (!why) continue;
  bb.setFromObject(o); const e = { x0: bb.min.x, x1: bb.max.x, y0: bb.min.y, y1: bb.max.y, z0: bb.min.z, z1: bb.max.z }, s = srcFor(o);
  put1("bare", why + "|" + s.split(" < ").slice(0, 2).join(), why + ", " + (o.name || "mesh") + " " + dim(e) + "; " + s, mid(e), 1);
}

/* ---- board: what is painted on the signs --------------------------------- */
if (want("board")) {
  const said = [], n = new T.Vector3();
  for (const o of meshes) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material, c = m && (m.map || m.emissiveMap) && (m.map || m.emissiveMap).image; if (!c || !c._said || o.isInstancedMesh) continue;
    o.geometry.computeBoundingBox(); const q = o.geometry.boundingBox, d = [q.max.x - q.min.x, q.max.y - q.min.y, q.max.z - q.min.z], thin = d.indexOf(Math.min(...d)); if (d[thin] > 0.35 || Math.max(...d) > 40) continue;
    n.set(thin === 0 ? 1 : 0, thin === 1 ? 1 : 0, thin === 2 ? 1 : 0).transformDirection(o.matrixWorld); if (Math.abs(n.y) > 0.8) continue;       // (standing, not lying)
    bb.setFromObject(o); const e = { x0: bb.min.x, x1: bb.max.x, y0: bb.min.y, y1: bb.max.y, z0: bb.min.z, z1: bb.max.z };
    const uv = o.geometry.attributes.uv; let whole = true; if (uv) { let a = 1, b = 0; for (let i = 0; i < Math.min(uv.count, 400); i++) { a = Math.min(a, uv.getX(i)); b = Math.max(b, uv.getX(i)); } whole = b - a > 0.95; }
    if (!c._said.length && !c._ink && /sign|board|plate|poster|banner|name|menu|notice|screen/i.test((o.name || "") + (m.name || "") + srcFor(o))) put1("board", "blank|" + srcFor(o).split(" < ")[0], "a sign with nothing on it, " + (o.name || "mesh") + " " + dim(e) + "; " + srcFor(o), mid(e), 1);
    if (c._said.length && whole) said.push({ t: c._said.join(" / "), n: n.clone(), e, o, front: thin });
  }
  for (let i = 0; i < said.length; i++) for (let j = i + 1; j < said.length; j++) {
    const a = said[i], b = said[j], dot = a.n.dot(b.n); if (Math.abs(dot) < 0.95) continue;
    const ox = Math.min(a.e.x1, b.e.x1) - Math.max(a.e.x0, b.e.x0), oy = Math.min(a.e.y1, b.e.y1) - Math.max(a.e.y0, b.e.y0), oz = Math.min(a.e.z1, b.e.z1) - Math.max(a.e.z0, b.e.z0), alongX = Math.abs(a.n.x) < 0.5, along = alongX ? ox : oz, off = alongX ? -oz : -ox;
    const w = Math.min(alongX ? a.e.x1 - a.e.x0 : a.e.z1 - a.e.z0, alongX ? b.e.x1 - b.e.x0 : b.e.z1 - b.e.z0), h = Math.min(a.e.y1 - a.e.y0, b.e.y1 - b.e.y0);
    if (along > 0.3 * w && oy > 0.3 * h && off < 0.06 && dot > 0) put1("board", "over|" + srcFor(a.o).split(" < ")[0] + srcFor(b.o).split(" < ")[0], '"' + a.t.slice(0, 40) + '" and "' + b.t.slice(0, 40) + '" on one spot; ' + srcFor(a.o) + " and " + srcFor(b.o), mid(a.e), 2);
    else if (a.t === b.t && dot > 0 && a.t.length > 2 && Math.hypot((a.e.x0 + a.e.x1 - b.e.x0 - b.e.x1) / 2, (a.e.y0 + a.e.y1 - b.e.y0 - b.e.y1) / 2, (a.e.z0 + a.e.z1 - b.e.z0 - b.e.z1) / 2) < 2.2) put1("board", "twice|" + srcFor(a.o).split(" < ")[0], '"' + a.t.slice(0, 40) + '" twice within 2 m; ' + srcFor(a.o) + " and " + srcFor(b.o), mid(a.e), 1);
  }
}

/* ---- what is where, by the metre ------------------------------------------- */
const CELL2 = 4, pg = new Map(); parts.forEach((e, i) => { const wideOne = e.x1 - e.x0 > 60 || e.z1 - e.z0 > 60; if (wideOne) return; for (let a = Math.floor(e.x0 / CELL2); a <= Math.floor(e.x1 / CELL2); a++) for (let b = Math.floor(e.z0 / CELL2); b <= Math.floor(e.z1 / CELL2); b++) { const k = a * 8192 + b; let L = pg.get(k); if (!L) pg.set(k, L = []); L.push(e); } });
const inBox = (x0, x1, y0, y1, z0, z1) => { const out = new Set(); for (let a = Math.floor(x0 / CELL2); a <= Math.floor(x1 / CELL2); a++) for (let b = Math.floor(z0 / CELL2); b <= Math.floor(z1 / CELL2); b++) for (const e of pg.get(a * 8192 + b) || []) { if (e.x1 < x0 || e.x0 > x1 || e.y1 < y0 || e.y0 > y1 || e.z1 < z0 || e.z0 > z1) continue; if (e.tri) { const q = e.tri; let hit = false; for (let k = 0; k < q.length && !hit; k += 6) hit = q[k + 1] >= x0 && q[k] <= x1 && q[k + 3] >= y0 && q[k + 2] <= y1 && q[k + 5] >= z0 && q[k + 4] <= z1; if (!hit) continue; } out.add(e); } return out; };

/* is a point on a face hidden? Look out from it along the face's own way: the first
   surface met is seen from behind (we are inside a solid), or is too close to look past */
const flatOf = new Map();
const worldOf = (o) => { let q = flatOf.get(o); if (q) return q; const g = o.geometry, P = g.attributes.position, n = P.count, I = g.index, W = new Float32Array(n * 3); for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
  const T3 = I ? I.array : Uint32Array.from({ length: n }, (_, i) => i), m = Array.isArray(o.material) ? o.material[0] : o.material; bb.setFromBufferAttribute({ count: n, getX: (i) => W[i * 3], getY: (i) => W[i * 3 + 1], getZ: (i) => W[i * 3 + 2], isBufferAttribute: true }); flatOf.set(o, q = { W, T3, clear: !!(m && m.transparent), b: bb.clone() }); return q; };
function covered(p, ax, sg) {
  const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, from = p[ax] + sg * 0.004, k = ["x", "y", "z"]; let best = 0.8, back = false;
  for (const o of meshes) {
    if (o.isInstancedMesh || !o.geometry.attributes.position.array) continue; const q = worldOf(o); if (q.clear) continue;
    if (p[a1] < q.b.min[k[a1]] || p[a1] > q.b.max[k[a1]] || p[a2] < q.b.min[k[a2]] || p[a2] > q.b.max[k[a2]] || (sg > 0 ? q.b.max[k[ax]] < from : q.b.min[k[ax]] > from)) continue;
    const W = q.W, T3 = q.T3;
    for (let t = 0; t + 2 < T3.length; t += 3) {
      const A = T3[t] * 3, B = T3[t + 1] * 3, D = T3[t + 2] * 3, u0 = W[A + a1] - p[a1], v0 = W[A + a2] - p[a2], u1 = W[B + a1] - p[a1], v1 = W[B + a2] - p[a2], u2 = W[D + a1] - p[a1], v2 = W[D + a2] - p[a2];
      const c0 = u1 * v2 - u2 * v1, c1 = u2 * v0 - u0 * v2, c2 = u0 * v1 - u1 * v0; if (!((c0 >= 0 && c1 >= 0 && c2 >= 0) || (c0 <= 0 && c1 <= 0 && c2 <= 0))) continue; const s = c0 + c1 + c2; if (!s) continue;
      const d = ((c0 * W[A + ax] + c1 * W[B + ax] + c2 * W[D + ax]) / s - from) * sg; if (d <= 0 || d >= best) continue; best = d; back = s * sg > 0;
    }
  }
  return best < 0.8 && (back || best < 0.06);
}

/* ---- fight: two faces in one plane --------------------------------------- */
if (want("fight")) {
  const cells = new Map(), S = 24; const own = [];
  for (const o of meshes) {
    if (o.isInstancedMesh) continue; const m = o.material; if (!m || Array.isArray(m) || m.polygonOffset || m.transparent || m.depthWrite === false) continue;
    const up = o.parent; let q; try { q = meshQuads(T, { updateMatrixWorld() {}, traverse(f) { f(o); } }, { meshBounds: false }); } catch (e) { continue; }
    for (const f of q.quads) { f.mesh = o; const c = f.ax === 0 ? [f.off, (f.v0 + f.v1) / 2] : f.ax === 1 ? [(f.u0 + f.u1) / 2, (f.v0 + f.v1) / 2] : [(f.u0 + f.u1) / 2, f.off]; if (!near(c[0], c[1])) continue; const k = Math.floor(c[0] / S) + "," + Math.floor(c[1] / S); let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(f); }
    void up;
  }
  for (const L of cells.values()) {
    L.sort((p, q) => p.ax - q.ax || p.sg - q.sg || p.off - q.off);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length && L[j].ax === L[i].ax && L[j].sg === L[i].sg && L[j].off - L[i].off < 0.003; j++) {
      const a = L[i], b = L[j]; if (a.key === b.key && (!a.vc && !b.vc || a.rgb && b.rgb && Math.abs(a.rgb[0] - b.rgb[0]) + Math.abs(a.rgb[1] - b.rgb[1]) + Math.abs(a.rgb[2] - b.rgb[2]) < 0.04)) continue; const u = Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0), w = Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0); if (u < 0.05 || w < 0.05 || u * w < 0.05) continue;
      const cu = (Math.max(a.u0, b.u0) + Math.min(a.u1, b.u1)) / 2, cv = (Math.max(a.v0, b.v0) + Math.min(a.v1, b.v1)) / 2, at = a.ax === 0 ? [a.off, cu, cv] : a.ax === 1 ? [cu, a.off, cv] : [cu, cv, a.off];
      if (a.ax === 1 && a.sg < 0) continue;             // (an underside)
      // (behind something, or inside it: a worktop lies on both, a wall stands round the back of its own trim. Asked at nine places of the shared piece, and four must be open)
      { const u0 = Math.max(a.u0, b.u0), u1 = Math.min(a.u1, b.u1), v0 = Math.max(a.v0, b.v0), v1 = Math.min(a.v1, b.v1); let hid = 0;
        for (const p of [0.1, 0.5, 0.9]) for (const q of [0.1, 0.5, 0.9]) { const U = u0 + (u1 - u0) * p, V = v0 + (v1 - v0) * q; if (covered(a.ax === 0 ? [a.off, U, V] : a.ax === 1 ? [U, a.off, V] : [U, V, a.off], a.ax, a.sg)) hid++; }
        if (hid > 5) continue; }
      if (flag("--each")) say("    " + ["x", "y", "z"][a.ax] + (a.sg > 0 ? "+" : "-") + " at " + a.off.toFixed(3) + " and " + b.off.toFixed(3) + ", " + [Math.max(a.u0, b.u0), Math.min(a.u1, b.u1), Math.max(a.v0, b.v0), Math.min(a.v1, b.v1)].map((q) => q.toFixed(2)).join(" ") + "; " + hex(a.mesh.material) + " [" + [a.u0, a.u1, a.v0, a.v1].map((q) => q.toFixed(2)).join(" ") + "], " + hex(b.mesh.material) + " [" + [b.u0, b.u1, b.v0, b.v1].map((q) => q.toFixed(2)).join(" ") + "]");
      put1("fight", srcFor(a.mesh).split(" < ")[0] + "|" + srcFor(b.mesh).split(" < ")[0], (u * w).toFixed(1) + " m2, " + ["side", "top", "side"][a.ax] + ", " + (a.mesh.name || hex(a.mesh.material)) + " with " + (b.mesh.name || hex(b.mesh.material)) + "; " + srcFor(a.mesh) + (a.mesh === b.mesh ? "" : " and " + srcFor(b.mesh)), at.map(f1).join(","), u * w);
    }
  }
}

// (the floor a door stands on: its collider's foot; doorY is where a body's chest answers it, city/buildings.js)
const sill = (b, d) => d.col && isFinite(d.col.y0) ? d.col.y0 : (d.doorY != null ? d.doorY - 1.5 : b.group.matrixWorld.elements[13]);
// (which way is out of a door)
const doorOut = (b, d) => { if (isFinite(d.inx) && isFinite(d.inz)) return [-d.inx, -d.inz]; const ax = d.wx - b.ox, az = d.wz - b.oz; return Math.abs(ax) / b.w > Math.abs(az) / b.d ? [Math.sign(ax), 0] : [0, Math.sign(az)]; };
/* ---- doorway, road, parked ------------------------------------------------ */
const shells = (A.root.userData.shells || []).filter((b) => b && b.group && near(b.ox, b.oz, 20) && (() => { for (let p = b.group; p; p = p.parent) if (p === C.scene) return true; })());
if (want("doorway")) for (const b of shells) for (const d of b.doors || []) {
  if (!d || !isFinite(d.wx) || !near(d.wx, d.wz)) continue; const [nx, nz] = doorOut(b, d);
  const y = sill(b, d);
  for (const s of [1, -1]) {
    const ax = d.wx + nx * 0.75 * s, az = d.wz + nz * 0.75 * s, hw = 0.32, hd = 0.25, ex = nx ? hd : hw, ez = nx ? hw : hd;
    for (const e of inBox(ax - ex, ax + ex, y + 0.4, y + 1.7, az - ez, az + ez)) { const m = Array.isArray(e.o.material) ? e.o.material[0] : e.o.material; if (m && m.transparent) continue; put1("doorway", srcFor(e.o).split(" < ")[0] + "|" + s, (s > 0 ? "outside" : "inside") + " a door: " + e.tag + " " + dim(e) + "; " + srcFor(e.o), f1(d.wx) + "," + f1(y) + "," + f1(d.wz), 1); }
  }
}
if (want("road")) {
  const seen = new Set(), FT = C.frontier, lanes = FT && FT.layoutOf ? FT.places.map((q, i) => { try { return FT.layoutOf(i); } catch (e) { return null; } }).filter((l) => l && l.rect.maxX > X - R && l.rect.minX < X + R && l.rect.maxZ > Z - R && l.rect.minZ < Z + R).flatMap((l) => l.lanes) : [];
  // (a drawn Frontier town's street is a line with a width; its road records are boxes laid along it)
  const onLane = (x, z) => !lanes.length || lanes.some((l) => l.pts.some((p, i) => { if (!i) return false; const a = l.pts[i - 1], dx = p[0] - a[0], dz = p[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k) < l.half - 0.4; }));
  for (const r of A.roads || []) {
    if (!r || r.elevated || r.tunnel || !(r.len > 0) || !isFinite(r.x)) continue; const w = (r.w || r.width || 10) / 2 - 0.5, h = r.len / 2, y = r.y || 0;
    const x0 = r.vertical ? r.x - w : r.x - h, x1 = r.vertical ? r.x + w : r.x + h, z0 = r.vertical ? r.z - h : r.z - w, z1 = r.vertical ? r.z + h : r.z + w; if (x0 > X + R || x1 < X - R || z0 > Z + R || z1 < Z - R) continue;
    for (const e of inBox(Math.max(x0, X - R), Math.min(x1, X + R), y + 0.5, y + 1.8, Math.max(z0, Z - R), Math.min(z1, Z + R))) { const mx = (e.x0 + e.x1) / 2, mz = (e.z0 + e.z1) / 2; if (seen.has(e) || !near(mx, mz) || lanes.length && !/highway/i.test(r.district || "") && !onLane(mx, mz)) continue; seen.add(e); const deck = C.floorAt ? C.floorAt(mx, mz, y + 5) : y;      /* (a bridge's beams are under its deck) */
      if (e.y1 < deck + 0.35 || e.y0 > deck + 1.9) continue; if (/^stunt-ramp|cone|barrier|bollard/i.test(e.tag)) continue; /* (put there to be there: city/stuntjumps.js, road works) */
      // (a lamp's arm is over the road, its foot is not: an instance is asked by its own corners)
      if (e.inst != null) { const P = e.o.geometry.attributes.position; e.o.getMatrixAt(e.inst, im); im.premultiply(e.o.matrixWorld); let on = false; for (let i = 0; i < P.count && !on; i++) { v.fromBufferAttribute(P, i).applyMatrix4(im); on = v.x > x0 && v.x < x1 && v.z > z0 && v.z < z1 && v.y > deck + 0.3 && v.y < deck + 2.2; } if (!on) continue; } put1("road", srcFor(e.o).split(" < ")[0] + "|" + e.tag, e.tag + " " + dim(e) + " on " + (r.name || r.owner || r.district || "a road") + "; " + srcFor(e.o), mid(e), Math.max(e.x1 - e.x0, e.z1 - e.z0)); }
  }
}
let stood = 0; if (want("parked")) for (const c of C.cityCars || []) {
  const p = c && c.pos || (c && c.group && c.group.position); if (!p || c.v > 0.2 || !near(p.x, p.z)) continue; stood++; const yaw = c.heading != null ? c.heading : c.group ? c.group.rotation.y : 0, L = (c.len || 4.4) / 2 - 0.5, W = (c.wid || 1.8) / 2 - 0.3, ex = Math.abs(Math.sin(yaw)) * L + Math.abs(Math.cos(yaw)) * W, ez = Math.abs(Math.cos(yaw)) * L + Math.abs(Math.sin(yaw)) * W;
  for (const q of C.colliders) { if (!q || q.y0 > (p.y || 0) + 1.1 || q.y1 < (p.y || 0) + 0.5 || q.maxX < p.x - ex || q.minX > p.x + ex || q.maxZ < p.z - ez || q.minZ > p.z + ez || q.car || q.ref && moving.has(q.ref)) continue; const s = q.ref ? srcFor(q.ref) : q.tag || "a solid"; put1("parked", String(c.kind || c.name || "car") + "|" + s.split(" < ")[0], (c.kind || c.name || "car") + " inside " + (q.ref && q.ref.name || q.tag || "a solid") + "; " + s, f1(p.x) + "," + f1(p.y || 0) + "," + f1(p.z), 1); break; }
}

/* ---- step: a door that opens on nothing ----------------------------------- */
// (what a foot finds at a spot, as the body itself asks: systems/physics.js; reach is a step up)
const foot = (x, z, y) => { const h = C.groundAt ? +C.groundAt(x, z, y + 0.1) : NaN; return Number.isFinite(h) ? h : ground(x, z); };
let asked = 0, sat = 0; const colNear = (C.colliders || []).filter((q) => q && q.maxX > X - R - 2 && q.minX < X + R + 2 && q.maxZ > Z - R - 2 && q.minZ < Z + R + 2 && !(q.ref && moving.has(q.ref)));
if (want("step")) for (const b of shells) for (const d of b.doors || []) {
  if (!d || !isFinite(d.wx) || !near(d.wx, d.wz) || d.bay || d.vehicle) continue; const n = doorOut(b, d); asked++;
  const y = sill(b, d);
  for (const s of [1, -1]) {
    const x = d.wx + n[0] * 0.8 * s, z = d.wz + n[1] * 0.8 * s, h = foot(x, z, y), side = s > 0 ? "outside" : "inside";
    if (y - h > 0.45) put1("step", "drop|" + side + (b.name || "") + (b.style || ""), "a door " + f1(y - h) + " m over what is " + side + "; " + srcFor(b.group), f1(x) + "," + f1(y) + "," + f1(z), y - h);
    else if (ground(x, z) - y > 0.45 && y < ground(b.ox, b.oz) + 1.5) put1("step", "sunk|" + side + (b.name || ""), "the ground " + side + " is " + f1(ground(x, z) - y) + " m over a door's sill; " + srcFor(b.group), f1(x) + "," + f1(y) + "," + f1(z), ground(x, z) - y);
  }
}

/* ---- seat: a wall where the knees go --------------------------------------- */
if (want("seat")) for (const s of C.propSeats || []) {
  if (!s || !near(s.x, s.z) || !isFinite(s.y)) continue; sat++; const fx = Math.sin(s.face), fz = Math.cos(s.face); let hit = null;
  for (const t of [0.3, 0.42, 0.54]) { const x = s.x + fx * t, z = s.z + fz * t; hit = hit || colNear.find((q) => q.y0 <= s.y + 0.35 && q.y1 >= s.y + 1.7 && x > q.minX && x < q.maxX && z > q.minZ && z < q.maxZ); }
  if (hit) put1("seat", s.kind + "|" + (s._src || ""), "a " + s.kind + " facing a wall, " + ((hit.ref && hit.ref.name) || "collider") + " " + f1(hit.maxX - hit.minX) + "x" + f1(hit.y1 - hit.y0) + "x" + f1(hit.maxZ - hit.minZ), f1(s.x) + "," + f1(s.y) + "," + f1(s.z), 1);
}

/* ---- through: a tree or a pole up through a building, an awning ----------- */
if (want("through")) {
  const TREE = /tree|trunk|bark|palm|wood$|crown|canopy|leaf|foliage/i;
  for (const e of parts) {
    const u = e.o.userData || {}, dx = e.x1 - e.x0, dz = e.z1 - e.z0, dy = e.y1 - e.y0, tree = u.vegetationLayer || TREE.test(e.o.name || "") || TREE.test((e.o.material && e.o.material.name) || ""), pole = !tree && dx < 0.45 && dz < 0.45 && dy > 2.4; if (!tree && !pole) continue;
    const cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2; if (!near(cx, cz)) continue;
    for (const b of shells) {
      const q = b.group.matrixWorld.elements, lx = (cx - q[12]) * q[0] + (cz - q[14]) * q[2], lz = (cx - q[12]) * q[8] + (cz - q[14]) * q[10], top = q[13] + (b.h || b.storeys * (b.FH || 3.2));
      if (Math.abs(lx) < b.w / 2 - 0.3 && Math.abs(lz) < b.d / 2 - 0.3 && e.y0 < q[13] + 0.6 && e.y1 > top + 0.3) { put1("through", (tree ? "tree" : "pole") + "|" + srcFor(e.o).split(" < ")[0], (tree ? "a tree" : "a pole") + " up through a building (" + Math.round(b.ox) + "," + Math.round(b.oz) + "), " + e.tag + " " + dim(e) + "; " + srcFor(e.o), mid(e), dy); break; }
    }
    // through a flat thing overhead: more than its own top bracket on both sides of it
    if (pole || dx < 0.8 && dz < 0.8) for (const f of inBox(cx - 0.05, cx + 0.05, e.y0 + 1.2, e.y1 - 0.35, cz - 0.05, cz + 0.05)) {
      if (f.tri) { let on = false; for (let k = 0; k < f.tri.length && !on; k += 6) on = f.tri[k + 1] - f.tri[k] > 0.3 && f.tri[k + 5] - f.tri[k + 4] > 0.3 && cx > f.tri[k] + 0.15 && cx < f.tri[k + 1] - 0.15 && cz > f.tri[k + 4] + 0.15 && cz < f.tri[k + 5] - 0.15; if (!on) continue; }      // (a cornice is a ring: a pipe up beside it is not through it)
      const fx = f.x1 - f.x0, fz = f.z1 - f.z0, fy = f.y1 - f.y0; if (f.o === e.o || fy > 0.5 || Math.min(fx, fz) < 0.7 || fx * fz < 1.2 || f.y0 < e.y0 + 1.2 || f.y1 > e.y1 - 0.35) continue; if (cx - f.x0 < 0.15 || f.x1 - cx < 0.15 || cz - f.z0 < 0.15 || f.z1 - cz < 0.15) continue;
      put1("through", "flat|" + srcFor(e.o).split(" < ")[0] + srcFor(f.o).split(" < ")[0], (tree ? "a trunk" : "a pole") + " " + dim(e) + " through " + f.tag + " " + dim(f) + "; " + srcFor(e.o) + " and " + srcFor(f.o), mid(f), fx * fz); break;
    }
  }
}

let total = 0; if (want("step") || want("seat")) say("  doors asked " + asked + ", seats asked " + sat + ", parked cars asked " + stood);
for (const k of ["floats", "bare", "board", "fight", "doorway", "road", "through", "parked", "step", "seat"]) {
  if (!want(k)) continue; const F = [...(found[k] || new Map()).values()].sort((a, b) => b.size - a.size || b.n - a.n), n = F.reduce((s, e) => s + e.n, 0); total += n;
  say((n ? "FOUND " : "ok    ") + k.padEnd(8) + n + (F.length !== n ? " (" + F.length + " kinds)" : ""));
  for (const e of F.slice(0, SHOW)) say("        " + (e.n > 1 ? "x" + e.n + " " : "") + e.line + "  at " + e.at); if (F.length > SHOW) say("        and " + (F.length - SHOW) + " kinds more");
}
if (arg("--json", null)) fs.writeFileSync(arg("--json"), JSON.stringify({ world: WORLD, at: [X, Z, R], device: DEVICE, found: Object.fromEntries(Object.entries(found).map(([k, F]) => [k, [...F.values()]])) }, null, 1));
process.exit(total ? 1 : 0);
