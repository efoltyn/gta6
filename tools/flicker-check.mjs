#!/usr/bin/env node
/* tools/flicker-check.mjs: NOTHING IN THE GAME FLICKERS BECAUSE TWO SURFACES LIE IN ONE PLANE.

   The red carpet outside the President's office had a pale stripe near each edge that broke up and crawled as one walked. The
   stripe was a box laid in the carpet with its top at the carpet's own height: two surfaces, one plane, two colours, and the
   depth buffer picks another winner for every pixel at every step. This stands the real world up in Node (no browser, no
   pictures), takes every triangle the graphics card is given (merged, instanced, built late), and finds every pair that does it:
   facing the same way, in one plane or nearer to each other than the depth buffer can tell from where they are looked at, of
   different colours, and where somebody can see them. The arithmetic and what is not a fight: tools/lib/depth-fights.mjs.

     node tools/flicker-check.mjs                        Frontier: every sort of room, and the ground, streets and houses outdoors
     node tools/flicker-check.mjs --world city           Gang City
     node tools/flicker-check.mjs --only inside --prog ovaloffice,statehall       only the rooms on those plans
     node tools/flicker-check.mjs --only outside --at -80,-700 --r 150            only what stands round a point (or several: x,z;x,z)
     node tools/flicker-check.mjs --only outside --part 2/8                       the second eighth of the map (it is long)

     --device phone     the lighter rooms a phone is given
     --per n            so many floors of each plan, spread over the map (6)
     --passes           with the game's own merging of still things (what it rounds to 2 mm), not as they were built
     --all-gaps         every close pair, also those far enough apart for where they are looked at
     --top n  --json f  how many kinds are printed (40), and all of them in a file
     -v                 a line for every room and tile

   It prints the kinds, worst first: how much of it can be seen, how far apart they are, from where it begins, where the biggest
   one is, the two colours, and which lines of the game made the two. Exit 1 when there is one that is on neither list below.
   Bits smaller than a playing card that do not come to a sheet of paper together are counted, not listed (--small lists them).

   HOW TO MEND ONE: not with polygonOffset. Cut the lower surface away, or draw one surface with the pattern in it, or give it a
   real step. A kit that is put together of boxes gives its parts to CBZ.facadeOpenings.apart (city/facade_openings.js) before it
   merges them, which does that for all of them. */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { loadGame, bootCity } from "./lib/city-node.mjs";
import { FaceSet, fightsFrom, seenTo } from "./lib/depth-fights.mjs";

/* LEFT AS THEY ARE, each with its reason: [what both labels together must match, why]. */
const LEFT = [
  [/^frontier-trees-near[^]*over\s+frontier-trees-near/, "two crowns that grew into each other: painted leaf cards that cross at a slant, a line that comes and goes among moving leaves"],
];
/* STILL TO BE MENDED: known, really there, nobody has been to them yet: [what both labels must match, what it is and what to do,
   and, where a kind is small, how many m2 of it at the most: more of it is something new]. They are printed every time. Take a line out
   when it is done; nothing new goes in here instead of being mended, and no floor, rug or carpet of any room. */
const OPEN = [
  // the Frontier
  [/in hangar[^]*over[^]*in hangar/, "a hangar's gable sheeting and the ends of its roof sheets lie in one slope (airport_kit.js)"],
  [/port boxes/, "a container's corner posts and its rails end in one plane (frontier/port.js)"],
  [/plot conc/, "the gold house's gate: the lintel's front is the posts' front (frontier/goldhouse.js)"],
  [/police\.js/, "papers and signs hang 1 or 2 mm off the board, a door's glass on its leaf: 6 mm (games/police.js)"],
  [/frontier\/(airstrip|port|border|oil)\.js/, "roof strips and painted boards 0 to 5 mm before what carries them: 8 mm"],
  [/frontier\/(sites|dress)\.js/, "painted boxes of one yard, kerb or adobe house that end in one plane (frontier/dress.js Bag has no apart yet)"],
  [/frontier-yard|hideout:boards/, "a fence board across a plank where two fences meet"],
  [/world\/(basekit|dress)|battery\.js|base-static|fort-/, "a fort's kerbs, roofs and gun beds: parts that end in one plane"],
  [/militantcamp\.js/, "a camp's crates and poles"],
  [/worn drives|plain \| in highway/, "the wear on a drive and a road's dirt shoulder where they run onto another road"],
  [/outfitter\.js|plain \| iron/, "the outfitter's boards 2 mm behind their iron frames"],
  [/gunstore\.js/, "a counter's corner posts"],
  // both games
  [/interior_programs\.js:208|buildings\.js:8272/, "a plain box of a room's plan in the face of another (a partition's end in the next one, a shelf's back in its side): b.lbox does not know its neighbours"],
  [/mansion-/, "a painted foot belt 5 mm before a wall, and the paving pulled over the belts by its polygonOffset (city/mansions.js)"],
  [/estate \| house|estate_/, "trim of a great house where two wings meet"],
  [/house-lot/, "a bed or step of the yard at a corner of the house"],
  [/buildings\.js:\d+[^]*over[^]*(buildings\.js:\d+|church-stone|breakable-glass)/, "a facade's boards that meet round a corner, and glass at the edge of its frame"],
  [/poolfloor\.js|fitout_parts\.js:\d+[^]*fitout:shade/, "a pool hall's slab 5 mm over its ceiling, a rug's shade under it"],
  [/^(?![^]*fitout:(rug|carpet|marble|fabric|parquet|wood))[^]*(fitout:|\| kit \||fitout\.js|civic_rooms\.js|lawoffice\.js)/, "small things on desks, shelves and in cabinets", 2],
  [/course_kit\.js/, "a race course's rails, and the chute's sand over the bend's"],
  // Gang City
  [/containers-|freight-|harlan-hoppers/, "a container's or a wagon's ribs, sills and roof end in one plane (city/railstock.js)"],
  [/metro_structs\.js/, "the soffit of the raised metro: beams and deck end at one height"],
  [/cape_harbour\.js|quayside\.js|riverwalls\.js/, "a crane's beams, a steamer's decks, the river walls' caps"],
  [/roadbridges\.js|interchange\.js|highways\.js|road join/, "decks, kerbs and barriers of bridges and ramps where two of them meet"],
  [/towngen\.js:79/, "a town's yards and its lots, two sheets at one height"],
  [/continent|range-land|backcountry/, "the hills' own ground under a range's, and trunks inside crowns"],
  [/propkit\.js|props\.js|street_furniture\.js|office_kit\.js|tower-stair|af-term/, "single props"],
  [/venues\.js|venue_\w+\.js|govcomplex\.js|estates\.js|elevators\.js|annex-island|villagekit\.js|breakable-glass|island_airport\.js/, "single places: a church's stones, a court's walls, a stair hut on its roof, glass at the edge of a motel's frame", 2],
];

const argv = process.argv.slice(2), arg = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d), has = (k) => argv.includes(k);
if (has("--help") || has("-h")) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].split("\n").slice(1).join("\n")); process.exit(0); }
const world = arg("--world", "frontier"), only = arg("--only", null), raw = !has("--passes");
const G = loadGame({ device: arg("--device", "desktop"), frontier: world === "frontier", search: "stream=0" });
const say = G.print, C = G.CBZ, T = G.THREE;

/* WHO MADE IT: the first lines of the game that put a mesh into the world */
Error.stackTraceLimit = 14;
const add = T.Object3D.prototype.add;
const from = () => String(new Error().stack).split("\n").slice(3).filter((l) => !/\blbox\b/.test(l)).map((l) => /\/src\/([\w/.-]+\.js):(\d+)/.exec(l)).filter((m) => m && !/vendor|core\/(batch|staticfreeze)|^config/.test(m[1])).map((m) => m[1].replace(/^city\//, "") + ":" + m[2]);
if (!has("--no-trace")) T.Object3D.prototype.add = function (c) { if (c && c.isMesh && !c._by) { const f = from(); c._by = f.slice(0, 3).join(" < "); } return add.apply(this, arguments); };

/* ... and which line of a floor's plan drew what: the box round every piece put on its list (CBZ.FIT_TRACE), found again by where a face lies */
let PIECES = [];
C.FIT_TRACE = function (floor, later, buckets) {
  PIECES = []; C.FIT_SRC = "";
  later.push = function (fn) {
    const st = from(), own = st.filter((x) => !/^fitout.js/.test(x)), by = C.FIT_SRC ? C.FIT_SRC : (own.length ? own : st).slice(0, 3).join(" < ");      // (a state room's finish is filed first: C.FIT_SRC is who filed it)
    return Array.prototype.push.call(this, new Proxy(fn, { apply(t, me, a) {
      const n0 = {}; for (const k in buckets) if (buckets[k]) n0[k] = buckets[k].pos.length; t.apply(me, a);
      for (const k in buckets) if (buckets[k]) { const P = buckets[k].pos, i0 = n0[k] || 0; if (P.length === i0) continue; const q = { k, by, b: [1e9, -1e9, 1e9, -1e9, 1e9, -1e9] }; for (let i = i0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { if (P[i + c] < q.b[c * 2]) q.b[c * 2] = P[i + c]; if (P[i + c] > q.b[c * 2 + 1]) q.b[c * 2 + 1] = P[i + c]; } PIECES.push(q); }
    } }));
  };
};
C.FIN_TRACE = true;
function pieceOf(it, tri, fl) {
  const key = (it.mat.name || "").replace("fitout:", ""), inv = new T.Matrix4().copy(it.mesh.matrixWorld).invert(), v = new T.Vector3(), b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
  for (let i = 0; i < 3; i++) { v.set(tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]).applyMatrix4(inv); const q = [v.x, v.y, v.z]; for (let c = 0; c < 3; c++) { b[c * 2] = Math.min(b[c * 2], q[c]); b[c * 2 + 1] = Math.max(b[c * 2 + 1], q[c]); } }
  let best = null, bv = 1e9; const e = 3e-4;
  for (const q of PIECES) { if (q.k !== key) continue; const w = q.b; if (b[0] < w[0] - e || b[1] > w[1] + e || b[2] < w[2] - e || b[3] > w[3] + e || b[4] < w[4] - e || b[5] > w[5] + e) continue; const vol = (w[1] - w[0] + 0.01) * (w[3] - w[2] + 0.01) * (w[5] - w[4] + 0.01); if (vol < bv) { bv = vol; best = q; } }
  if (!best) return "";
  return best.by;
}

/* ... and which line of a great house's plan drew what: its mesh is one sheet of pieces (city/facades/estate_kit.js) */
{
  const SP = Object.getPrototypeOf(C.greatHouse.sheet()), poly = SP.poly, mesh = SP.mesh;
  SP.poly = function () { const n = this.n; poly.apply(this, arguments); if (this.n > n) { const w = from().filter((x) => !/estate_kit/.test(x)).slice(0, 2).join(" < "), L = this._who || (this._who = []); if (!L.length || L[L.length - 1][1] !== w) L.push([n, w]); } return this; };
  SP.mesh = function () { const m = mesh.apply(this, arguments); if (m) m._who = this._who; return m; };
}
const partOf = (o, v) => { let w = ""; for (const q of o._who) if (q[0] <= v) w = q[1]; else break; return w; };

let t0 = Date.now(); const lap = (m) => { say("      " + m + " " + ((Date.now() - t0) / 1000).toFixed(1) + " s, " + (process.memoryUsage().rss / 1e6 | 0) + " MB"); t0 = Date.now(); };
const A = bootCity(G, { passes: !raw });
lap("the whole " + world + " world stands;");
// (what threw while it was built is not there to be looked at: a race course that failed was counted as clean)
const threw = G.loadErrors.concat(G.errors, G.warns).map((e) => String((e && e.stack) || e)).filter((e) => /\b\w*Error\b/.test(e) && !/currentScript|Failed to parse URL/.test(e));      // (those two: a page's own, that this stand-in has not)
for (const e of threw) say("NOT BUILT  " + e.split("\n").slice(0, 2).join(" ").slice(0, 260));
const scene = C.scene; A.root.visible = true; scene.updateMatrixWorld(true);

const box3 = new T.Box3(), M = new T.Matrix4();
const far = (o) => (o.userData && (o.userData.metroFar || o.userData.farForm || o.userData.packOnly)) || /^far base/.test(o.name);      // (what stands in for a thing far away, or for many in one draw, and is not drawn beside them)
function records(root, out) {
  (function walk(o) {
    if (!o.visible && !o._cbzScopeHidden) return; if (far(o)) return;
    if (o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count) {
      const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
      if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); box3.copy(g.boundingBox).applyMatrix4(M); if (isFinite(box3.min.x)) out.push({ o, i, x0: box3.min.x, x1: box3.max.x, y0: box3.min.y, y1: box3.max.y, z0: box3.min.z, z1: box3.max.z }); }
      else { box3.copy(g.boundingBox).applyMatrix4(o.matrixWorld); if (isFinite(box3.min.x)) out.push({ o, i: null, x0: box3.min.x, x1: box3.max.x, y0: box3.min.y, y1: box3.max.y, z0: box3.min.z, z1: box3.max.z }); }
    }
    const other = o.isLOD ? o.levels.slice(1).map((l) => l.object) : null;      // (of a thing in three qualities one is drawn: the best)
    for (const c of o.children) if (!other || !other.includes(c)) walk(c);
  })(root);
  return out;
}
const REC = records(scene, []);
lap(REC.length + " things drawn;");
const TILE = 96, GRID = new Map(), BIG = [];
for (const r of REC) {
  const a0 = Math.floor(r.x0 / TILE), a1 = Math.floor(r.x1 / TILE), b0 = Math.floor(r.z0 / TILE), b1 = Math.floor(r.z1 / TILE);
  if ((a1 - a0 + 1) * (b1 - b0 + 1) > 400) { BIG.push(r); continue; }
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) { const k = a + "," + b; let L = GRID.get(k); if (!L) GRID.set(k, L = []); L.push(r); }
}
/* (a mesh of a whole coast has to be cut up once, not walked through for every tile it reaches) */
const BINS = new Map();
function trisIn(r, key) {
  if (r.i != null || Array.isArray(r.o.material)) return null; const g = r.o.geometry, idx = g.index, pos = g.attributes.position, n = Math.min(idx ? idx.count : pos.count, g.drawRange.start + g.drawRange.count); if (n < 60000) return null;
  let B = BINS.get(r.o); if (!B) {
    BINS.set(r.o, B = new Map()); const v = new T.Vector3(), tile = (q) => Math.floor(q / TILE);
    for (let i = g.drawRange.start; i + 2 < n; i += 3) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(r.o.matrixWorld); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
      for (let a = tile(x0 - 1); a <= tile(x1 + 1); a++) for (let b = tile(z0 - 1); b <= tile(z1 + 1); b++) { const k = a + "," + b; let L = B.get(k); if (!L) B.set(k, L = []); L.push(i); }
    }
  }
  return B.get(key) || [];
}
lap(GRID.size + " tiles, " + BIG.length + " things over them all;");
const RIM = 40;      // (what stands so far round a tile is in the way of looking at things in it)
const near = (x0, x1, z0, z1) => {
  const s = new Map(); for (const r of BIG) s.set(r, true);
  for (let a = Math.floor((x0 - RIM) / TILE); a <= Math.floor((x1 + RIM) / TILE); a++) for (let b = Math.floor((z0 - RIM) / TILE); b <= Math.floor((z1 + RIM) / TILE); b++) for (const r of GRID.get(a + "," + b) || []) {
    if (s.has(r) || r.x1 < x0 - RIM || r.x0 > x1 + RIM || r.z1 < z0 - RIM || r.z0 > z1 + RIM) continue;
    const mine = r.x1 >= x0 && r.x0 <= x1 && r.z1 >= z0 && r.z0 <= z1; if (mine || (r.i == null && Math.max(r.x1 - r.x0, r.z1 - r.z0) >= 1)) s.set(r, mine);
  }
  return s;
};

const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("");
function label(it, tri, fl, v) {
  const m = it.mat, o = it.mesh; let p = o, nm = o.name; while (!nm && (p = p.parent)) nm = p.name ? "in " + p.name : "";
  const fit = /^fitout:/.test(m.name || ""), by = fit && fl ? pieceOf(it, tri, fl) : o._who ? partOf(o, v) : o._by;
  return [(m.name || (m.map ? "" : "plain")) + (m.map ? "+map" : ""), fit ? "" : (nm || o.geometry.type).replace(/-?\d{3,}/g, "#"), by || ""].filter(Boolean).join(" | ");
}
const kinds = new Map(); let total = 0;
const LIMIT = +arg("--limit", "0.008"), ALL = has("--all-gaps");
function tell(f, where, fl) {
  const a = label(f.a, f.triA, fl, f.va), b = label(f.b, f.triB, fl, f.vb), k = a + "\n       over  " + b;
  const e = kinds.get(k) || { n: 0, area: 0, from: 1e9, gap: 1e9, w: 0, at: null, where: new Set() }; e.n++; e.area += f.area; if (f.area > (e.best || 0)) { e.best = f.area; e.at = f.at; e.nrm = f.n; e.rgb = [hex(f.rgbA), hex(f.rgbB)]; } if (e.where.size < 6) e.where.add(where);
  e.from = Math.min(e.from, fightsFrom(f)); e.to = Math.max(e.to || 0, seenTo(f)); e.gap = Math.min(e.gap, f.gap); e.gapMax = Math.max(e.gapMax || 0, f.gapMax); e.w = Math.max(e.w, f.w); if (f.swap >= 0) e.swap = Math.min(e.swap == null ? 1e9 : e.swap, f.swap);
  kinds.set(k, e); total++; return 1;
}
if (!only || only === "inside") {
  const progs = arg("--prog", null), per = +arg("--per", "6"), by = new Map(); let n = 0, tb = 0, tf = 0;
  for (const { site: s } of C.fitoutSites()) for (const k in s.floors) { const p = s.floors[k].prog; if (progs && !progs.split(",").includes(p)) continue; if (!by.has(p)) by.set(p, []); by.get(p).push([s, k]); }
  // (so many floors of each kind of room, spread evenly over the map)
  for (const [p, L] of by) for (let q = 0, m = Math.min(per, L.length); q < m; q++) {
    const [s, k] = L[Math.floor(q * L.length / m)]; n++;
    const u0 = Date.now(); let rec = null; try { rec = C.fitoutBuildNow(s.b, +k); } catch (e) { say("FAIL build", p, e.message); } tb += Date.now() - u0; if (!rec || !rec.group) continue;
    const u1 = Date.now(); rec.group.updateMatrixWorld(true);
    const mine = records(rec.group, []); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; for (const r of mine) { x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); z0 = Math.min(z0, r.z0); z1 = Math.max(z1, r.z1); y0 = Math.min(y0, r.y0); y1 = Math.max(y1, r.y1); }
    const S = new FaceSet(T, (x0 + x1) / 2, (z0 + z1) / 2), bx = { x0: x0 - 0.5, x1: x1 + 0.5, z0: z0 - 0.5, z1: z1 + 0.5, wide: RIM };
    for (const r of mine) S.add(r.o, bx, r.i); const isMine = new Set(mine.map((r) => r.o));
    for (const [r] of near(bx.x0, bx.x1, bx.z0, bx.z1)) if (!isMine.has(r.o) && r.y1 > y0 - 1 && r.y0 < y1 + 1) S.add(r.o, bx, r.i);
    let c = 0; for (const f of S.fights({ limit: LIMIT, inside: true, all: ALL })) if (isMine.has(f.a.mesh) || isMine.has(f.b.mesh)) c += tell(f, p + "@" + k, s.floors[k]);
    if (has("-v")) say(p + "@" + k, S.n + " faces", c + " fights", Date.now() - u1 + " ms");
    tf += Date.now() - u1; C.fitoutRebuild(s.b, +k);
  }
  lap(n + " floors fitted out (" + (tb / 1000).toFixed(0) + " s) and looked over (" + (tf / 1000).toFixed(0) + " s);");
}
if (!only || only === "outside") {
  const at = arg("--at", null), R = +arg("--r", "200"), part = arg("--part", "1/1").split("/").map(Number); let nt = 0, i = 0;
  // (the fullest tiles first)
  for (const key of [...GRID.keys()].sort((p, q) => GRID.get(q).length - GRID.get(p).length)) {
    if (i++ % part[1] !== part[0] - 1) continue;
    const [a, b] = key.split(",").map(Number), own = { x0: a * TILE, x1: (a + 1) * TILE, z0: b * TILE, z1: (b + 1) * TILE }, cx = own.x0 + TILE / 2, cz = own.z0 + TILE / 2;
    if (at && !at.split(";").some((s) => { const q = s.split(",").map(Number); return Math.hypot(cx - q[0], cz - q[1]) <= R; })) continue;
    const u = Date.now(), S = new FaceSet(T, cx, cz), bx = { x0: own.x0 - 1, x1: own.x1 + 1, z0: own.z0 - 1, z1: own.z1 + 1, wide: RIM };
    for (const [r, mine] of near(bx.x0, bx.x1, bx.z0, bx.z1)) S.add(r.o, bx, r.i, mine ? trisIn(r, key) : null);
    let c = 0; for (const f of S.fights({ limit: LIMIT, own, all: ALL })) c += tell(f, key, null); nt++;
    const ms = Date.now() - u; if (has("-v")) say(key, S.n + " faces", S.tests + " tests", c + " fights", S.unseen + " unseen", ms + " ms");
  }
  lap(nt + " tiles;");
}
const rows = [...kinds.entries()].sort((p, q) => q[1].area - p[1].area), why = (k) => { const q = LEFT.find((l) => l[0].test(k)); return q && q[1]; };
const line = (k, e) => (e.area.toFixed(3) + " m2").padStart(12) + " x" + e.n + "  w " + (e.w * 1000).toFixed(0) + "  gap " + (e.gap * 1000).toFixed(2) + ".." + (e.gapMax * 1000).toFixed(2) + " mm  fights from " + e.from.toFixed(0) + " m, seen to " + e.to.toFixed(0) + (e.swap != null ? "  the lower shows through from " + e.swap.toFixed(0) + " m" : "") + "  n " + e.nrm.map((v) => v.toFixed(1)) + "  @" + e.at.map((v) => v.toFixed(2)) + "  " + e.rgb.join(" on ") + "  [" + [...e.where].join(" ") + "]\n             " + k;
const sum = (L) => L.reduce((a, q) => a + q[1].area, 0).toFixed(2) + " m2", open = (k, e) => { const q = OPEN.find((l) => l[0].test(k)); return q && !(e && e.area > (q[2] || 1e9)) && q[1]; };
const tiny = ([, e]) => e.best < 0.005 && e.area < 0.05 && !has("--small");
const left = rows.filter(([k]) => why(k)), rest = rows.filter(([k]) => !why(k)), bits = rest.filter(tiny), real = rest.filter((q) => !tiny(q)), known = real.filter(([k, e]) => open(k, e)), bad = real.filter(([k, e]) => !open(k, e));
const list = (L, tag, f) => { for (const [k, e] of L.slice(0, +arg("--top", "40"))) say(line(k, e) + (f ? "\n             " + tag + ": " + f(k) : "")); };
if (left.length) { say(left.length + " kinds left as they are, " + sum(left) + ":"); list(left, "LEFT", why); }
if (known.length) { say(known.length + " kinds known and still to be mended, " + sum(known) + ":"); list(known, "OPEN", open); }
if (bits.length) say(bits.length + " kinds of bits smaller than a playing card, " + sum(bits) + " together (--small lists them)");
if (bad.length) { say(bad.length + " kinds that are on no list, " + sum(bad) + ":"); list(bad); }
if (arg("--json", null)) fs.writeFileSync(arg("--json"), JSON.stringify(rows.map(([k, e]) => [k, Object.assign({}, e, { where: [...e.where] })])));
say("all: " + total + " places of " + rows.length + " kinds, " + sum(rows));
say(bad.length ? "FAIL  " + bad.length + " kinds of surfaces that share a plane, " + sum(bad) : "PASS  no two surfaces of the " + world + " world flicker through each other" + (known.length ? ", but for the " + known.length + " kinds still to be mended" : ""));
if (threw.length) say("FAIL  " + threw.length + " things threw while the world was built (NOT BUILT, above): they were not looked at");
process.exit(bad.length || threw.length ? 1 : 0);
