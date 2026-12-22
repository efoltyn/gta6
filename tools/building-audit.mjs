#!/usr/bin/env node
/* tools/building-audit.mjs: EVERY BUILDING IN THE WORLD, ASKED WHETHER IT IS ONE.

   Builds the WHOLE of Gang City or Frontier (every town, ?stream=0) through
   the game's own scripts in plain node (tools/lib/city-node.mjs), as a desktop
   or as a phone, and reads every shell's record and every box it is made of:

     bare      a storey's face with no wall standing on it
     hole      a storey's face open for more than 2.6 m at breast height: no
               wall, glass, door or drive-in bay (a missing ground-floor front)
     pane      a window whose glass stands off its building or over its roof
     floats    parts of a building more than 10 cm from anything that stands
               (a sign, a cornice, a stair in the air)
     base      a building standing over its ground, or sunk into it
     overlap   two buildings in one place
     road      a building on a carriageway
     black     a drawn mesh that can only come out black or not at all: vertex
               colours asked for and none given, no material, a colour that is
               not a number

     nice -n 10 node tools/building-audit.mjs --world gang|frontier [--device phone] [--json out.json] [--seed n]

   IT READS THE SHELLS, NOT THE FIT-OUT: rooms furnished when somebody walks in
   (a bank's vault, a flat) are not built, so what waits on their furniture
   (the money on the vault's cart) reads as floating.

   ONE TOWN AT A TIME (only that town is built: seconds, not minutes). Run it
   on a town after redrawing it:
     nice -n 10 node tools/building-audit.mjs --world frontier --town "Red Bluff"
     nice -n 10 node tools/building-audit.mjs --world gang --at 150,1370,300      x, z, radius in metres
     nice -n 10 node tools/building-audit.mjs --world frontier --town list
   Exit 1 when it finds any. */
import fs from "node:fs";
import { loadGame, bootCity, ROOT } from "./lib/city-node.mjs";

const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
const WORLD = arg("--world", "gang"), DEVICE = arg("--device", "desktop"), JSONF = arg("--json", null);
const G = loadGame({ device: DEVICE, frontier: WORLD === "frontier", root: arg("--root", ROOT), search: "stream=0&seed=" + arg("--seed", "90210") });
const C = G.CBZ, T = G.THREE, say = G.print;
const t0 = Date.now();
/* one town: a fixed slice round it (core/slice.js), so nothing else is raised */
let AT = arg("--at", null), WHERE = "the whole world"; const TOWN = arg("--town", null);
if (TOWN) {
  const P = (C.frontier && C.frontier.places) || Object.entries(C.SLICES || {}).map(([k, q]) => [k, q.x, q.z]);
  const t = P.find((q) => q[0].toLowerCase() === TOWN.toLowerCase());
  if (!t) { say("towns: " + P.map((q) => q[0]).join(", ")); process.exit(TOWN === "list" ? 0 : 2); }
  AT = t[1] + "," + t[2] + ",230"; WHERE = t[0];
}
let NEAR = null;
if (AT) {
  const q = C.sliceParse(AT); NEAR = q; if (!TOWN) WHERE = AT;
  q.view = () => 60; q.keepR = () => q.r + q.view(); C.slice = q;
}
const A = bootCity(G, { origin: "exec", passes: false }), root = A.root;
// (window frames, shutters, brickwork: written down by the build, drawn once pooled)
if (C.cityFlushPools) C.cityFlushPools();
const near = (x, z) => !NEAR || Math.hypot(x - NEAR.x, z - NEAR.z) < NEAR.r;
C.scene.updateMatrixWorld(true); root.updateWorldMatrix(true, true);
const found = { bare: [], hole: [], pane: [], floats: [], base: [], overlap: [], road: [], black: [] };

const inScene = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
const lots = (A.lots || []).concat((A.annex && A.annex.lots) || []), useOf = new Map();
for (const l of lots) if (l && l.building && l.building.group) useOf.set(l.building.group, (l.plan && l.plan.use) || l.kind || l.building.name);
const shells = [], seen = new Set();
for (const b of (root.userData.shells || []).concat(lots.map((l) => l && l.building).filter(Boolean))) {
  if (!b || !b.group || b.park || seen.has(b.group) || !(b.w > 1) || !(b.d > 1) || !(b.storeys > 0) || !inScene(b.group) || !near(b.ox, b.oz)) continue;
  seen.add(b.group); shells.push(b);
}
const label = (b) => [useOf.get(b.group) || b.dressStyle || b.facade || "shell", Math.round(b.ox), Math.round(b.oz), "st " + b.storeys].join(" ");

/* ---- the boxes a mesh is made of, in `inv`'s frame ----------------------- */
const m4 = new T.Matrix4(), v = new T.Vector3(), im = new T.Matrix4(), bb = new T.Box3();
function boxesOf(o, inv, out, tag) {
  const g = o.geometry; if (!g || !g.attributes || !g.attributes.position) return;
  const p = g.attributes.position, n = p.count; if (!n) return;
  m4.multiplyMatrices(inv, o.matrixWorld);
  const boxes = n % 24 === 0 && (!g.index || g.index.count === n * 1.5) && (n === 24 || n > 24), step = boxes ? 24 : n;
  for (let s = 0; s < n; s += step) {
    const b = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, tag: tag };
    for (let i = s; i < s + step; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m4);
      if (v.x < b.x0) b.x0 = v.x; if (v.x > b.x1) b.x1 = v.x; if (v.y < b.y0) b.y0 = v.y; if (v.y > b.y1) b.y1 = v.y; if (v.z < b.z0) b.z0 = v.z; if (v.z > b.z1) b.z1 = v.z;
    }
    if (b.x1 >= b.x0) out.push(b);
  }
}
/* the pools that dress shells stand at the root in world metres: dealt to the
   shell whose footprint (and 1.2 m round it) holds the instance */
const CELL = 24, grid = new Map(), key = (x, z) => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
for (const b of shells) { const r = Math.hypot(b.w, b.d) / 2 + 3; for (let x = Math.floor((b.ox - r) / CELL); x <= Math.floor((b.ox + r) / CELL); x++) for (let z = Math.floor((b.oz - r) / CELL); z <= Math.floor((b.oz + r) / CELL); z++) { const k = x + "," + z; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(b); } }
const dressOf = new Map(shells.map((b) => [b, []]));
const invOf = new Map(); for (const b of shells) invOf.set(b, new T.Matrix4().copy(b.group.matrixWorld).invert());
C.scene.traverse((o) => {
  if (!o.isInstancedMesh || !(o.name === "facade-trim" || (o.userData && (o.userData.glassPool || o.userData.masonryPool)))) return;
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, im); v.setFromMatrixPosition(im); const x = v.x, z = v.z;
    let best = null, bd = 1e9;
    for (const b of grid.get(key(x, z)) || []) { v.set(x, 0, z).applyMatrix4(invOf.get(b)); const d = Math.max(Math.abs(v.x) - b.w / 2, Math.abs(v.z) - b.d / 2); if (d < 1.2 && d < bd) { bd = d; best = b; } }
    if (best) dressOf.get(best).push(new Float32Array(im.elements));
  }
});
if (!shells.length) { say("FAIL  no building was built at " + WHERE); process.exit(2); }
say(WORLD + ", " + WHERE + ", " + DEVICE + ": built in " + ((Date.now() - t0) / 1000).toFixed(0) + " s, " + shells.length + " shells, " + G.errors.length + " script errors");
for (const e of [...new Set(G.errors.map((x) => x.split("\n")[0].slice(0, 180)))].slice(0, 6)) say("  error: " + e);

const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
let nBoxes = 0;
for (const b of shells) {
  const inv = invOf.get(b), hw = b.w / 2, hd = b.d / 2, fh = b.FH || 3.2, top = b.h || b.storeys * fh, L = [];
  b.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) boxesOf(o, inv, L, o.name || (o.material && o.material.color ? "#" + o.material.color.getHexString() : "mesh")); });
  // (furniture is often a pool: one box an instance)
  b.group.traverse((o) => {
    if (!o.isInstancedMesh || !o.count || o.count > 2000 || !o.geometry || !o.geometry.attributes.position) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); im.premultiply(o.matrixWorld).premultiply(inv); bb.copy(o.geometry.boundingBox).applyMatrix4(im); if (bb.max.y - bb.min.y + bb.max.x - bb.min.x > 0.01) L.push({ x0: bb.min.x, x1: bb.max.x, y0: bb.min.y, y1: bb.max.y, z0: bb.min.z, z1: bb.max.z, tag: o.name || "pool" }); }
  });
  const mine = L.length;
  for (const e of dressOf.get(b)) {
    m4.fromArray(e).premultiply(inv); const q = m4.elements;
    const hx = (Math.abs(q[0]) + Math.abs(q[4]) + Math.abs(q[8])) / 2, hy = (Math.abs(q[1]) + Math.abs(q[5]) + Math.abs(q[9])) / 2, hz = (Math.abs(q[2]) + Math.abs(q[6]) + Math.abs(q[10])) / 2;
    if (hx + hy + hz > 0.001) L.push({ x0: q[12] - hx, x1: q[12] + hx, y0: q[13] - hy, y1: q[13] + hy, z0: q[14] - hz, z1: q[14] + hz, tag: "dress" });
  }
  nBoxes += L.length;
  // (its glass by its own record: a pool may be empty by day or sized for later)
  for (const g of b.windows || []) if (g && isFinite(g.x) && g.hh > 0) { v.set(g.x, g.y, g.z).applyMatrix4(inv); const q = b.group.matrixWorld.elements, turn = Math.abs(q[0]) < 0.5, hx = turn ? g.hd : g.hw, hz = turn ? g.hw : g.hd; L.push({ x0: v.x - hx, x1: v.x + hx, y0: v.y - g.hh, y1: v.y + g.hh, z0: v.z - hz, z1: v.z + hz, tag: "glass", soft: true }); }
  for (const dr of b.doors || []) if (dr && isFinite(dr.wx)) { v.set(dr.wx, 0, dr.wz).applyMatrix4(inv); const w = 1.4; L.push({ x0: v.x - w, x1: v.x + w, z0: v.z - w, z1: v.z + w, y0: (dr.y0 || 0), y1: (dr.y0 || 0) + 2.4, tag: "door", soft: true }); }
  for (const s of b.bays || []) { const hz = s.s < 2, at = (s.s === 0 || s.s === 2 ? -1 : 1) * (hz ? hd : hw); L.push(hz ? { x0: s.t0, x1: s.t1, z0: at - 0.3, z1: at + 0.3, y0: s.y0 || 0, y1: s.y1 || 3, tag: "bay", soft: true } : { z0: s.t0, z1: s.t1, x0: at - 0.3, x1: at + 0.3, y0: s.y0 || 0, y1: s.y1 || 3, tag: "bay", soft: true }); }
  // walls, face by face and storey by storey
  const bare = [], holes = [];
  for (let k = 0; k < b.storeys; k++) for (let f = 0; f < 4; f++) {
    const alongX = f < 2, half = alongX ? hw : hd, plane = (f === 0 || f === 2 ? -1 : 1) * (alongX ? hd : hw), y = k * fh + Math.min(1.5, fh * 0.47);
    const spans = []; let wall = 0;
    for (const q of L) {
      const n0 = alongX ? q.z0 : q.x0, n1 = alongX ? q.z1 : q.x1; if (n1 < plane - 0.75 || n0 > plane + 0.75) continue;
      const t0 = alongX ? q.x0 : q.z0, t1 = alongX ? q.x1 : q.z1;
      if (!q.soft && q.y1 - q.y0 >= 0.5 && Math.min(q.y1, (k + 1) * fh - 0.2) - Math.max(q.y0, k * fh + 0.2) > 0.35 && n1 - n0 < 1.6) wall++;
      if (q.y0 <= y && q.y1 >= y) spans.push([t0, t1]);
    }
    if (!wall) { bare.push(k + "NSWE"[f]); continue; }
    spans.sort((p, q) => p[0] - q[0]);
    let at = -half + 0.4, gap = 0, where = 0; for (const [p, q] of spans) { if (p > at && p - at > gap) { gap = Math.min(p, half - 0.4) - at; where = at; } if (q > at) at = q; }
    if (half - 0.4 - at > gap) { gap = half - 0.4 - at; where = at; }
    if (gap > 2.6) holes.push(k + "NSWE"[f] + " " + gap.toFixed(1) + " m from " + where.toFixed(1));
  }
  if (bare.length) found.bare.push([label(b), bare.length + " of " + 4 * b.storeys, bare.slice(0, 8).join(" ")]);
  if (holes.length) found.hole.push([label(b), holes.length, holes.slice(0, 4).join("; ")]);
  // panes off the building
  { let off = 0, ex = ""; for (const g of b.windows || []) { if (!g || !isFinite(g.x)) continue; v.set(g.x, g.y, g.z).applyMatrix4(inv); if (Math.abs(v.x) > hw + 1.6 || Math.abs(v.z) > hd + 1.6 || v.y > top + 3 || v.y < -0.5) { off++; ex = ex || [v.x, v.y, v.z].map((q) => q.toFixed(1)).join(","); } } if (off) found.pane.push([label(b), off, ex]); }
  // what touches nothing: join boxes that touch within 6 cm, from the ground up
  {
    const E = 0.06, S = L.filter((q) => !q.soft), par = S.map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const order = S.map((_, i) => i).sort((p, q) => S[p].x0 - S[q].x0); const act = [];
    for (const i of order) { const p = S[i]; let w = 0; for (const j of act) { const q = S[j]; if (q.x1 + E < p.x0) continue; act[w++] = j; if (q.y0 - E <= p.y1 && q.y1 + E >= p.y0 && q.z0 - E <= p.z1 && q.z1 + E >= p.z0) { const a = find(i), c = find(j); if (a !== c) par[a] = c; } } act.length = w; act.push(i); }
    const good = new Set(); S.forEach((q, i) => { if (q.y0 < 0.35) good.add(find(i)); });
    const parts = new Map(); S.forEach((q, i) => { const r = find(i); if (good.has(r)) return; let e = parts.get(r); if (!e) parts.set(r, e = { n: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9, tags: new Set() }); e.n++; for (const a of ["x", "y", "z"]) { e[a + "0"] = Math.min(e[a + "0"], q[a + "0"]); e[a + "1"] = Math.max(e[a + "1"], q[a + "1"]); } e.tags.add(q.tag); });
    // how far from the nearest thing that stands
    for (const e of parts.values()) { let d = 1e9; S.forEach((q, i) => { if (!good.has(find(i))) return; const dx = Math.max(0, q.x0 - e.x1, e.x0 - q.x1), dy = Math.max(0, q.y0 - e.y1, e.y0 - q.y1), dz = Math.max(0, q.z0 - e.z1, e.z0 - q.z1); d = Math.min(d, Math.hypot(dx, dy, dz)); }); e.gap = d; }
    const big = [...parts.values()].filter((e) => Math.max(e.x1 - e.x0, e.y1 - e.y0, e.z1 - e.z0) > 0.35 && e.gap > 0.1);
    if (big.length) { big.sort((p, q) => q.gap - p.gap); found.floats.push([label(b), big.length, big.slice(0, 3).map((e) => [...e.tags].slice(0, 2).join("+") + " x" + e.n + " at " + [(e.x0 + e.x1) / 2, e.y0, (e.z0 + e.z1) / 2].map((q) => q.toFixed(1)).join(",") + " size " + [e.x1 - e.x0, e.y1 - e.y0, e.z1 - e.z0].map((q) => q.toFixed(1)).join("x") + ", " + e.gap.toFixed(2) + " m off").join("; ")]); }
  }
  // its ground
  { let hi = -1e9, lo = 1e9; for (const [a, c] of corner) { v.set(a * hw, 0, c * hd).applyMatrix4(b.group.matrixWorld); const h = A.groundHeightAt(v.x, v.z); hi = Math.max(hi, h); lo = Math.min(lo, h); }
    const y = b.group.matrixWorld.elements[13]; let bottom = 1e9; for (let i = 0; i < mine; i++) bottom = Math.min(bottom, L[i].y0);
    if (y + bottom > lo + 0.35) found.base.push([label(b), "stands " + (y + bottom - lo).toFixed(2) + " m over its ground"]); else if (hi > y + 0.9) found.base.push([label(b), "sunk " + (hi - y).toFixed(2) + " m"]); }
}
// two buildings in one place; a building on a road
const rect = (b) => { const e = b.group.matrixWorld.elements, c = Math.abs(e[0]), s = Math.abs(e[2]); return [(b.w * c + b.d * s) / 2, (b.w * s + b.d * c) / 2]; };
for (let i = 0; i < shells.length; i++) {
  const a = shells[i], [aw, ad] = rect(a), ay = a.group.matrixWorld.elements[13];
  for (let j = i + 1; j < shells.length; j++) {
    const b = shells[j]; if (Math.abs(a.ox - b.ox) > 90 || Math.abs(a.oz - b.oz) > 90) continue;
    const [bw, bd] = rect(b), x = aw + bw - Math.abs(a.ox - b.ox), z = ad + bd - Math.abs(a.oz - b.oz), by = b.group.matrixWorld.elements[13];
    if (x > 0.45 && z > 0.45 && ay < by + b.h && by < ay + a.h) found.overlap.push([label(a), label(b), x.toFixed(1) + " x " + z.toFixed(1) + " m"]);
  }
  for (const r of A.roads || []) {
    if (r.elevated || r.tunnel || !(r.len > 0)) continue;
    const rw = (r.w || r.width || 10) / 2, x = aw + (r.vertical ? rw : r.len / 2) - Math.abs(a.ox - r.x), z = ad + (r.vertical ? r.len / 2 : rw) - Math.abs(a.oz - r.z);
    if (x > 0.4 && z > 0.4 && Math.abs((r.y || 0) - ay) < 4) found.road.push([label(a), (r.name || r.owner || r.district || "road") + " w " + (rw * 2).toFixed(0) + " at " + Math.round(r.x) + "," + Math.round(r.z), Math.min(x, z).toFixed(1) + " m onto it"]);
  }
}
{
  const bad = new Map(), p = new T.Vector3();
  C.scene.traverseVisible((o) => {
    if (!o.isMesh || (o.isInstancedMesh && !o.count)) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material]; let why = "";
    for (const m of ms) { if (!m) { why = "no material"; continue; } if (m.visible === false) continue; if (m.vertexColors && !(o.geometry.attributes && o.geometry.attributes.color)) why = "vertex colours asked for, none given"; if (m.color && !(m.color.r >= 0)) why = "its colour is not a number"; }
    if (!why) return; o.getWorldPosition(p); if (NEAR && !near(p.x, p.z) && (p.x || p.z)) return; let n = ""; for (let q = o; q && !n; q = q.parent) n = q.name || (q.userData && q.userData._builder) || "";
    const k = (n || "?") + ": " + why, e = bad.get(k) || [k, 0, Math.round(p.x) + "," + Math.round(p.y) + "," + Math.round(p.z)]; e[1]++; bad.set(k, e);
  });
  found.black = [...bad.values()];
}
let total = 0;
for (const k in found) { const F = found[k]; total += F.length; say((F.length ? "FOUND " : "ok    ") + k.padEnd(8) + F.length); for (const r of F.slice(0, +arg("--show", 12))) say("        " + r.join(" | ")); if (F.length > +arg("--show", 12)) say("        ... " + (F.length - +arg("--show", 12)) + " more"); }
if (JSONF) fs.writeFileSync(JSONF, JSON.stringify({ world: WORLD, device: DEVICE, shells: shells.length, boxes: nBoxes, found }, null, 1));
process.exit(total ? 1 : 0);
