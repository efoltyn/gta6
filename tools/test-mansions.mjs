/* tools/test-mansions.mjs: ARE THE MANSIONS HOUSES ONE CAN WALK THROUGH?

   Runs every design (src/city/mansion_designs.js, src/frontier/
   mansion_designs.js) through the kit's far pass in plain node, no world, no
   browser (~2 s), and reads what it says of itself:

     the rooms of a storey tile the block; every room has a way to it from the
     front door; the stair stands in a hall and arrives on a landing; a door
     outside is not on a partition nor against the next block; blocks do not
     overlap and keep inside the land; ids, names, prices, beds, baths and
     floor area are what is built; no roof runs on into a taller block, no two
     crowns grow together, nothing stands before a door or round a column.

   Then it loads each game's scripts (lib/city-node.mjs) and asks whose ground
   each one stands on (lib/taken-land.mjs), and raises every one near and
   furnished, with the older estates of Frontier that wear the same rooms, and
   walks a body through it: lib/house-walk.mjs. Some twenty-five seconds.

     node tools/test-mansions.mjs [id]
     node tools/test-mansions.mjs --land city|frontier
     node tools/test-mansions.mjs --walk city|frontier [id|renner|vane|seats] */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
if (process.argv[2] === "--land") {
  const { loadGame } = await import("./lib/city-node.mjs"), { takenLand, clashes, landOf } = await import("./lib/taken-land.mjs"), front = process.argv[3] === "frontier";
  const G = loadGame({ device: "desktop", frontier: front, search: "" }), list = G.CBZ.mansions[front ? "frontier" : "city"], T = takenLand(G.CBZ); let bad = 0;
  list.forEach((D, i) => { const c = clashes(D, { ...T, boxes: T.boxes.concat(list.slice(0, i).map(landOf)) }, 25); if (c.length) { bad++; G.print("  FAIL " + D.id + " at " + D.x + ", " + D.z + ": " + c.join("; ")); } });
  G.print("  the ground of " + (list.length - bad) + " of " + list.length + " in " + (front ? "Frontier" : "Gang City") + " is free (" + T.boxes.length + " places, " + T.ways.length + " roads)"); process.exit(bad ? 1 : 0);
}
if (process.argv[2] === "--walk") {
  const { loadGame } = await import("./lib/city-node.mjs"), { nans, walkHouse } = await import("./lib/house-walk.mjs"), front = process.argv[3] === "frontier", one = process.argv[4];
  const G = loadGame({ device: "desktop", frontier: front, search: "" }), C = G.CBZ, M = C.mansions, T = G.THREE, world = () => { const root = new T.Group(); root.userData = {}; return { root, lots: [], homeLots: [], roads: [] }; }; C.game.mode = "city"; C.sliceAt = null; let bad = 0, n = 0, ways = 0;
  const report = (id, root, B, from, o, more = []) => {
    const N = nans(root), V = walkHouse(C, B, { from, o }), L = N.map((q) => "no position: " + q).concat(V.bad, more); n++; ways += V.doors; if (L.length) bad++;
    G.print((L.length ? "  FAIL " : "  ") + id.padEnd(16) + V.rooms + " rooms, " + V.doors + " doorways, " + N.length + " NaN, " + V.bad.length + " unreachable"); for (const q of L) G.print("       " + q);
  };
  const fit = (b, name) => { for (let k = 0; k < b._house.floors.length; k++) C.fitoutBuildNow(b, k); return { name, b, plan: b._house }; };
  for (const [i, D] of M[front ? "frontier" : "city"].entries()) {
    if (one && one !== D.id) continue; const x = i * 400, A = world(), rec = { id: D.id, name: D.name, x, z: 0, q: 0, D, A, lot: { cx: x, cz: 0, w: 100, d: 100, i: 600 + i, j: 100, wealth: 1, outskirtsId: "mansion_" + D.id } }, E = new M.Estate(rec, false), B = [];
    M.drain(D.build(E)); M.drain(M.finish(E)); for (const id in E.blocks) { const q = E.blocks[id]; if (!q.b) continue; if (q.o.main) C.cityHouse.furnish(q.b, rec.lot); B.push(fit(q.b, id)); }
    const more = []; for (const [name, q] of Object.entries(M.posts(D, E))) {
      for (const c of C.colliders) if (c.minX < q.x + 0.55 && c.maxX > q.x - 0.55 && c.minZ < q.z + 0.55 && c.maxZ > q.z - 0.55 && !(c.y0 > 2.2)) more.push(name + " stands in a solid " + [c.minX - x, c.maxX - x, c.minZ, c.maxZ].map((v) => v.toFixed(2)).join(" "));
      for (const t of E.trees) { const p = E.w(t[1], t[2]); if (Math.hypot(p[0] - q.x, p[1] - q.z) < 1.3) more.push(name + " stands in a tree at " + t[1] + ", " + t[2]); }
    }
    const f = E.blocks.main, d = f.o.door || "F"; report(D.id, A.root, B, E.w(f.x + (d === "L" ? -f.w / 2 - 1.6 : d === "R" ? f.w / 2 + 1.6 : 0), f.z + (d === "F" ? -f.d / 2 - 1.6 : d === "B" ? f.d / 2 + 1.6 : 0)), [x, 0], more);
  }
  // the houses that stood here before them and are furnished with the same rooms (src/frontier/estate_rooms.js)
  const F = C.frontier, old = (id, A, lot) => { const b = lot.building, d = b.door; report(id, A.root, [fit(b, "main")], [d.x + (d.nx ? 3.2 * Math.sign(d.x - b.ox) : 0), d.z + (d.nz ? 3.2 * Math.sign(d.z - b.oz) : 0)], [b.ox, b.oz]); };
  if (front) {
    if (!one || one === "renner") { const A = world(); F.southEstate(A); for (const k in F.renner.built.shells) if (F.renner.built.shells[k].building._house) old("renner " + k, A, F.renner.built.shells[k]); }
    if (!one || one === "vane") { const A = world(); F.westEstate(A); old("vane house", A, F.vane.built.shells.house); }
    // (at its full size one of each way of building: src/frontier/seats.js TOWN)
    if (!one || one === "seats") for (const k of [1, 2, 3]) { const A = world(); C.colliders.length = C.platforms.length = 0; F.realm.size = () => k; F.seatsStand(A); for (const s of F.seats) if (s && (k === 3 ? [1, 2, 3, 4, 5, 10, 16].includes(s.i) : s.i === k)) old("seat " + s.i + " size " + k, A, s.lot); }
  }
  G.print("  " + (n - bad) + " of " + n + " houses in " + (front ? "Frontier" : "Gang City") + " are walked through whole (" + ways + " doorways)"); process.exit(bad ? 1 : 0);
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), only = process.argv[2];
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
globalThis.window = globalThis; globalThis.self = globalThis;
const three = fs.readdirSync(path.join(ROOT, "src/vendor")).find((f) => /^three\.r\d+\.js$/.test(f));
vm.runInThisContext(read("src/vendor/" + three));
let warned = []; console.warn = (...a) => warned.push(a.join(" "));
let bad = 0, n = 0; const fail = (id, m) => { bad++; console.log("  FAIL " + id + ": " + m); };
const ids = new Set(), names = new Set();
for (const [mode, file] of [["city", "src/city/mansion_designs.js"], ["frontier", "src/frontier/mansion_designs.js"]]) {
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  globalThis.CBZ = { FRONTIER: mode === "frontier", frontier: { reserved: [] }, onUpdate() {}, hash01: (x, z, s) => { const v = Math.sin(x * 12.9898 + z * 78.233 + (s || 0) * 37.719) * 43758.5453; return v - Math.floor(v); } };
  vm.runInThisContext(read("src/city/mansions.js")); vm.runInThisContext(read(file));
  const M = CBZ.mansions, OPP = { F: "B", B: "F", L: "R", R: "L" };
  console.log(mode + ": " + (M[mode] || []).length + " designs");
  for (const D of M[mode] || []) {
    if (only && D.id !== only) continue; n++; warned = [];
    if (ids.has(D.id)) fail(D.id, "the id is taken"); ids.add(D.id); if (names.has(D.name)) fail(D.id, "the name is taken"); names.add(D.name);
    if (!(D.price >= 3e6 && D.price <= 9e7)) fail(D.id, "price " + D.price); for (const k of ["address", "blurb", "beds", "baths", "sqft", "land"]) if (!D[k]) fail(D.id, "no " + k);
    const E = new M.Estate({ id: D.id, name: D.name, x: 0, z: 0, q: 0, D }, true);
    // (a roof belongs to the walls it stands on; its eaves must not run on inside the walls of a taller neighbour)
    const roofs = [], P = M.Estate.prototype; for (const f of ["gable", "rings", "flat"]) E[f] = function (o) {
      const X = o.axis === "x", ov = Array.isArray(o.ov) ? o.ov : [o.ov ?? (f === "flat" ? 0 : 0.5), o.ov ?? (f === "flat" ? 0 : 0.5)], rk = Array.isArray(o.rake) ? o.rake : [o.rake ?? 0.35, o.rake ?? 0.35], S = o.sect;
      const wall = [o.x0, o.x1, o.z0, o.z1], y = f === "rings" ? o.rings[0][1] : o.y, a = f === "flat" && Array.isArray(o.ov) ? o.ov : f === "rings" ? Array(4).fill(o.rings[0][0]) : f === "flat" ? Array(4).fill(o.ov ?? 0) : X ? rk.concat(ov) : ov.concat(rk);
      let m = E.reach(...wall, y, a); if (S) m = X ? [m[0], m[1], wall[2] - S[0][0], S[S.length - 1][0] - wall[3]] : [wall[0] - S[0][0], S[S.length - 1][0] - wall[1], m[2], m[3]];
      const r = [wall[0] - m[0], wall[1] + m[1], wall[2] - m[2], wall[3] + m[3], y];
      roofs.push({ r, own: [o.x0, o.x1, o.z0, o.z1] }); return P[f].call(E, o);
    };
    // (what is stood about out of doors, against the ways out)
    const about = []; for (const f of ["chair", "sofa", "table", "lounger", "bbq", "pot", "topiary", "boulder", "column", "lampPost", "firepit", "woodpile"]) E[f] = function (x, z, ...a) { if (f !== "column" || a[0] < 1) about.push([f, x, z, ...(f === "table" ? [a[0] / 2, a[1] / 2] : f === "woodpile" ? [a[1] / 2, 0.3] : f === "sofa" ? (a[0] ? [0.43, a[2] / 2] : [a[2] / 2, 0.43]) : [0.3, 0.3])]); return P[f].call(E, x, z, ...a); };
    try { M.drain(D.build(E)); } catch (e) { fail(D.id, "build threw " + (e.stack || e).split("\n").slice(0, 3).join(" | ")); continue; }
    warned.forEach((w) => fail(D.id, w));
    const B = Object.entries(E.blocks), box = (b) => [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2], over = (a, b, e) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > e && Math.min(a[3], b[3]) - Math.max(a[2], b[2]) > e;
    if (!E.blocks.main) fail(D.id, "no main block");
    for (const { r, own } of roofs) for (const [id, b] of B) { const q = box(b), top = b.st * (b.o?.fh || b.fh), w = Math.min(r[1], q[1]) - Math.max(r[0], q[0]), d = Math.min(r[3], q[3]) - Math.max(r[2], q[2]); if (Math.min(w, d) > 0.12 && r[4] < top - 0.5 && !(own[0] >= q[0] - 0.6 && own[1] <= q[1] + 0.6 && own[2] >= q[2] - 0.6 && own[3] <= q[3] + 0.6)) fail(D.id, "a roof at " + r.map((v) => +v.toFixed(2)) + " runs " + Math.min(w, d).toFixed(2) + " m into " + id); }
    for (const [x, z, nx, nz, w] of E.doorways()) for (const [f, a, b, u, v] of about) { const out = (a - x) * nx + (b - z) * nz, off = Math.abs((a - x) * nz + (b - z) * nx) - (nx ? v : u) + 0.3; if (out > -0.3 && out < 1.3 && off < w + 0.1) fail(D.id, "a " + f + " at " + a.toFixed(1) + ", " + b.toFixed(1) + " stands before the door at " + x.toFixed(1) + ", " + z.toFixed(1)); }
    for (const [f, x, z] of about) if (f === "column") for (const [g, a, b, u, v] of about) if (/chair|sofa|table|lounger/.test(g) && Math.abs(a - x) < u + 0.12 && Math.abs(b - z) < v + 0.12) fail(D.id, "a column at " + x.toFixed(1) + ", " + z.toFixed(1) + " stands in a " + g);
    const wide = { oak: 0.4, lime: 0.4, plane: 0.4, maple: 0.4, cherry: 0.4, olive: 0.4, apple: 0.4, birch: 0.4, oakGold: 0.4 }; E.trees.forEach((a, i) => { for (let j = 0; j < i; j++) { const b = E.trees[j]; if (wide[a[0]] && wide[b[0]] && Math.hypot(a[1] - b[1], a[2] - b[2]) < 0.75 * (wide[a[0]] * a[3] + wide[b[0]] * b[3])) fail(D.id, "crowns grown together at " + a.slice(1, 3) + " and " + b.slice(1, 3)); } for (const [id, b] of B) { const q = box(b), r = wide[a[0]] ? a[3] * 0.28 : a[0] === "palm" ? 1.2 : a[3] * 0.12; if (a[1] > q[0] - r && a[1] < q[1] + r && a[2] > q[2] - r && a[2] < q[3] + r) fail(D.id, a[0] + " at " + a.slice(1, 3) + " stands in " + id); } });
    for (let i = 0; i < B.length; i++) { const a = box(B[i][1]); if (a[0] < D.land[0] || a[1] > D.land[1] || a[2] < D.land[2] || a[3] > D.land[3]) fail(D.id, B[i][0] + " leaves the land"); for (let j = 0; j < i; j++) if (over(a, box(B[j][1]), 0.05)) fail(D.id, B[i][0] + " overlaps " + B[j][0]); }
    const node = new Map(), edge = [], key = (id, k, i) => id + "/" + k + "/" + i; let beds = 0, baths = 0, area = 0;
    const roomAt = (id, k, x, z, e) => { const R = E.blocks[id].o.rooms; if (!R) return null; const i = R.r.findIndex((q) => q[0] === k && x > q[2] + e && x < q[3] - e && z > q[4] + e && z < q[5] - e); return i < 0 ? null : key(id, k, i); };
    const inward = (b, f, a, d) => { const m = f === "F" ? [a, b.z - b.d / 2 + d] : f === "B" ? [a, b.z + b.d / 2 - d] : f === "L" ? [b.x - b.w / 2 + d, a] : [b.x + b.w / 2 - d, a]; return m; };
    // what is at an opening in an outer wall: the same room from edge to edge of it
    const behind = (id, k, f, a, w) => { const b = E.blocks[id], l = inward(b, f, a - w / 2, 0.5), r = inward(b, f, a + w / 2, 0.5), p = roomAt(id, k, l[0], l[1], 0), q = roomAt(id, k, r[0], r[1], 0); return p && p === q ? p : null; };
    for (const [id, b] of B) {
      const R = b.o.rooms; area += b.w * b.d * b.st; if (!R) { fail(D.id, id + " has no rooms"); continue; }
      const bx = box(b);
      for (let k = 0; k < b.st; k++) {
        const L = R.r.map((q, i) => [q, i]).filter(([q]) => q[0] === k); let s = 0;
        for (const [q, i] of L) { node.set(key(id, k, i), q[1]); s += (q[3] - q[2]) * (q[5] - q[4]); if (q[2] < bx[0] - 0.01 || q[3] > bx[1] + 0.01 || q[4] < bx[2] - 0.01 || q[5] > bx[3] + 0.01) fail(D.id, id + " " + k + " " + q[1] + " leaves the block"); if (Math.min(q[3] - q[2], q[5] - q[4]) < 1.55) fail(D.id, id + " " + k + " " + q[1] + " is " + Math.min(q[3] - q[2], q[5] - q[4]).toFixed(1) + " m across"); if (/^(master|bed|guest)$/.test(q[1])) beds++; if (/^(bath|ensuite)$/.test(q[1])) baths++; for (const [p, j] of L) if (j < i && over([q[2], q[3], q[4], q[5]], [p[2], p[3], p[4], p[5]], 0.02)) fail(D.id, id + " " + k + ": " + q[1] + " overlaps " + p[1]); }
        if (Math.abs(s - b.w * b.d) > 0.05) fail(D.id, id + " storey " + k + ": rooms fill " + s.toFixed(1) + " of " + (b.w * b.d).toFixed(1) + " m2");
        for (const q of (R.d || []).filter((d) => d[0] === k)) {
          const w = q[3] || 0.95; let hit = null;
          for (const [r, i] of L) for (const [p, j] of L) { if (i === j) continue;
            if (Math.abs(r[3] - p[2]) < 0.02 && Math.abs(q[1] - r[3]) < 0.05 && q[2] - w / 2 > Math.max(r[4], p[4]) + 0.1 && q[2] + w / 2 < Math.min(r[5], p[5]) - 0.1) hit = [i, j];
            if (Math.abs(r[5] - p[4]) < 0.02 && Math.abs(q[2] - r[5]) < 0.05 && q[1] - w / 2 > Math.max(r[2], p[2]) + 0.1 && q[1] + w / 2 < Math.min(r[3], p[3]) - 0.1) hit = [i, j]; }
          if (!hit) fail(D.id, id + " storey " + k + ": no wall for the door at " + q[1] + ", " + q[2]); else edge.push([key(id, k, hit[0]), key(id, k, hit[1])]);
          const S = R.stair; if (S && b.st > 1 && q[1] > S.x0 - 0.5 && q[1] < S.x1 + 0.5 && q[2] > S.z0 - 0.5 && q[2] < S.z1 + 0.5) { const X = !/F|B/.test(b.o.door || "F"), a = X ? q[1] : q[2], lo = X ? S.x0 : S.z0, hi = X ? S.x1 : S.z1; if (a + w / 2 > lo + 0.05 && a - w / 2 < hi - 0.05) fail(D.id, id + " storey " + k + ": the door at " + q[1] + ", " + q[2] + " opens on the stair"); }
        }
      }
      const f = b.o.door || "F", dr = behind(id, 0, f, b.mid(f), 1.7); if (!dr) fail(D.id, id + ": its own door " + f + " stands on a partition"); else edge.push(["out", dr]);
      for (const j of b.o.join || []) if (j[0] === f && j[1] < b.mid(f) + 0.9 && j[2] > b.mid(f) - 0.9) fail(D.id, id + ": its own door " + f + " is against the next block");
      for (const w of b.ways) { const a = w.a + b.mid(w.f), r = behind(id, w.k, w.f, a, w.w), J = (b.o.join || []).find((j) => j[0] === w.f && a > j[1] && a < j[2] && (w.k + 0.5) * b.fh < j[3]); if (!r) { fail(D.id, id + ": the way " + w.f + " storey " + w.k + " at " + a.toFixed(1) + " stands on a partition"); continue; } if (Math.abs(w.a) + w.w / 2 > b.half(w.f) - 0.3) fail(D.id, id + ": the way " + w.f + " at " + a.toFixed(1) + " is past the corner"); if (!J && w.k === 0) edge.push(["out", r]); }
      for (const w of b.wins) if (Math.abs(w.a) + w.w / 2 > b.half(w.f) - 0.3) fail(D.id, id + ": a window " + w.f + " storey " + w.k + " at " + (w.a + b.mid(w.f)).toFixed(1) + " is past the corner"); else if ((b.o.join || []).some((j) => j[0] === w.f && w.a + b.mid(w.f) + w.w / 2 > j[1] && w.a + b.mid(w.f) - w.w / 2 < j[2] && w.y0 < j[3] - 0.05)) fail(D.id, id + ": a window " + w.f + " storey " + w.k + " at " + (w.a + b.mid(w.f)).toFixed(1) + " looks into the next block");
      for (let i = 0; i < b.wins.length; i++) for (let j = 0; j < i; j++) { const p = b.wins[i], q = b.wins[j]; if (p.f === q.f && p.k === q.k && Math.abs(p.a - q.a) < (p.w + q.w) / 2 + 0.15) fail(D.id, id + ": two windows meet, " + p.f + " storey " + p.k + " at " + (p.a + b.mid(p.f)).toFixed(1)); }
      if (b.st > 1) {
        const S = R.stair; if (!S) { if (!E.links.some((l) => l[2] > 0 && (l[0] === id || l[1] === id))) fail(D.id, id + ": no stair and no way upstairs"); continue; }
        const X = !/F|B/.test(f), run = X ? S.x1 - S.x0 : S.z1 - S.z0, need = (Math.round(b.fh / 0.172) - 1) * 0.25; if (run < need - 0.01) fail(D.id, id + ": the stair has " + run.toFixed(1) + " m and wants " + need.toFixed(1));
        for (let k = 0; k < b.st; k++) { const mx = (S.x0 + S.x1) / 2, mz = (S.z0 + S.z1) / 2, r = R.r.find((q) => q[0] === k && mx > q[2] && mx < q[3] && mz > q[4] && mz < q[5]); if (!r || !/^(hall|landing)$/.test(r[1])) { fail(D.id, id + " storey " + k + ": the stair is in " + (r && r[1])); continue; } const in_ = f === "F" || f === "L" ? 1 : -1, lo = X ? r[2] : r[4], hi = X ? r[3] : r[5], s0 = X ? S.x0 : S.z0, s1 = X ? S.x1 : S.z1, foot = in_ > 0 ? s0 - lo : hi - s1, head = in_ > 0 ? hi - s1 : s0 - lo; if (k < b.st - 1 && foot < 0.95) fail(D.id, id + ": " + foot.toFixed(1) + " m at the foot of the stair"); if (k && head < 0.95) fail(D.id, id + ": " + head.toFixed(1) + " m at its head"); }
        const at = (k) => R.r.findIndex((q) => q[0] === k && (S.x0 + S.x1) / 2 > q[2] && (S.x0 + S.x1) / 2 < q[3] && (S.z0 + S.z1) / 2 > q[4] && (S.z0 + S.z1) / 2 < q[5]); for (let k = 1; k < b.st; k++) edge.push([key(id, k - 1, at(k - 1)), key(id, k, at(k))]);
      }
    }
    for (const [a, b, k, at, w] of E.links || []) {
      const p = E.blocks[a], q = E.blocks[b]; if (!p || !q) { fail(D.id, "a link to nothing: " + a + ", " + b); continue; } const f = Math.abs(p.x + p.w / 2 - q.x + q.w / 2) < 0.12 ? "R" : Math.abs(p.x - p.w / 2 - q.x - q.w / 2) < 0.12 ? "L" : p.z < q.z ? "B" : "F", r0 = behind(a, k, f, at, w), r1 = behind(b, k, OPP[f], at, w);
      if (!r0 || !r1) fail(D.id, "the link " + a + " to " + b + " storey " + k + " at " + at + " stands on a partition or past the wall"); else edge.push([r0, r1]);
    }
    const seen = new Set(["out"]), todo = ["out"]; while (todo.length) { const a = todo.pop(); for (const [p, q] of edge) for (const [u, v] of [[p, q], [q, p]]) if (u === a && !seen.has(v)) { seen.add(v); todo.push(v); } }
    for (const [k, t] of node) if (!seen.has(k)) fail(D.id, "no way to " + t + " (" + k + ")");
    const ft = area * 10.764; if (beds !== D.beds) fail(D.id, "says " + D.beds + " beds, has " + beds); if (baths !== D.baths) fail(D.id, "says " + D.baths + " baths, has " + baths); if (Math.abs(ft - D.sqft) > ft * 0.04) fail(D.id, "says " + D.sqft + " sq ft, has " + Math.round(ft / 100) * 100);
    if (!E.doors || E.doors.length < 4) fail(D.id, "a garage for " + E.doors.length);
    console.log("  " + D.id.padEnd(14) + B.length + " blocks, " + node.size + " rooms, " + beds + " beds, " + baths + " baths, " + Math.round(ft) + " sq ft, " + E.doors.length + " garage doors, far form " + E.g.tris + " tris, " + E.trees.length + " trees");
  }
}
const kids = ["city", "frontier"].flatMap((w) => (only ? [] : [["--land", w]]).concat([["--walk", w].concat(only || [])]));
for (const code of await Promise.all(kids.map((a) => new Promise((ok) => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...a]); let t = ""; c.stdout.on("data", (d) => { t += d; }); c.stderr.on("data", (d) => { t += d; }); c.on("close", (q) => { console.log(t.trimEnd()); ok(q); }); })))) if (code) bad++;
console.log(bad ? bad + " failures in " + n + " mansions" : "PASS " + n + " mansions"); process.exit(bad ? 1 : 0);
