#!/usr/bin/env node
/* tools/engine-bay-check.mjs — LIFT THE HOOD OF EVERY CAR IN THE GAME.

   OWNER: "cars crashing like the hood pops up and there's no engine inside".

   Plain node, no browser (tools/lib/car-node.mjs builds the real cars). Every
   catalogue car, every fleet unit and the three trucks are driven into a wall
   and looked at the way a man beside the car would: the lid is taken away and
   rays go down through the hole. A car fails when

     empty     what stands under the lid is the car's own closed skin, the road
               shows through, or nothing but bare tray is there
     pokes     any corner of the bay is outside the body: over the shut lid's
               inside, past a wing, ahead of the bumper, under the floor
     floats    a part touches nothing that is held by the car
     budget    more than 6 draws for an open bay with its lid, or more than
               2,650 triangles in the bay on a phone; anything at all built or
               drawn for a car whose hood is shut
     the lid   is not the body's own metal, has no thickness or inside, turns
               about the wrong edge, does not rest on its catch when bent, does
               not stand when popped, is not one loose panel when torn off, or
               the car is not whole again after a repair
     health    the bay does not follow car.engineHp

     node tools/engine-bay-check.mjs [name]          exit 0 = every car passes
     CAR_ROOT=/another/tree node tools/engine-bay-check.mjs                  */
import { carWorld } from "./lib/car-node.mjs";
const only = process.argv[2] || "", MAX_DRAWS = 6, MAX_TRIS = 2650;
let checks = 0; const fails = [];
const ok = (c, who, m) => { checks++; if (!c) fails.push(who + ": " + m); return !!c; };

// ---- triangles of a subtree in the car's frame
function trisOf(W, root, frame, want) {
  const { THREE } = W, inv = new THREE.Matrix4(), M = new THREE.Matrix4(), v = new THREE.Vector3(), out = [];
  frame.updateWorldMatrix(true, true); inv.copy(frame.matrixWorld).invert();
  (function walk(o) {
    if (o.visible === false) return;
    if (o.isMesh && o.geometry && o.geometry.attributes.position && !(want && !want(o))) {
      M.multiplyMatrices(inv, o.matrixWorld);
      const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, N = o.geometry.attributes.normal;
      for (let t = 0; t + 2 < n; t += 3) {
        const T = { o, p: [], n: [] };
        for (let k = 0; k < 3; k++) { const i = I ? I.getX(t + k) : t + k; v.fromBufferAttribute(P, i).applyMatrix4(M); T.p.push([v.x, v.y, v.z]); if (N) { v.fromBufferAttribute(N, i).transformDirection(M); T.n.push([v.x, v.y, v.z]); } }
        out.push(T);
      }
    }
    for (const c of o.children) walk(c);
  })(root);
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const area = (T) => { const c = cross(sub(T.p[1], T.p[0]), sub(T.p[2], T.p[0])); return Math.hypot(...c) / 2; };
// nearest hit of a ray along an axis; both faces count. Every list of triangles
// is dropped once per axis into 6 cm squares across it.
const grids = new WeakMap(), CELL = 0.06;
function gridOf(tris, ax) {
  let G = grids.get(tris); if (!G) grids.set(tris, G = {}); if (G[ax]) return G[ax];
  const u = (ax + 1) % 3, v = (ax + 2) % 3, M = new Map(); G[ax] = M;
  for (const T of tris) {
    const [a, b, c] = T.p, i0 = Math.floor(Math.min(a[u], b[u], c[u]) / CELL), i1 = Math.floor(Math.max(a[u], b[u], c[u]) / CELL), j0 = Math.floor(Math.min(a[v], b[v], c[v]) / CELL), j1 = Math.floor(Math.max(a[v], b[v], c[v]) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 4096 + j, L = M.get(k); if (L) L.push(T); else M.set(k, [T]); }
  }
  return M;
}
function ray(o, d, all) {
  const ax = d[0] ? 0 : d[1] ? 1 : 2, tris = gridOf(all, ax).get(Math.floor(o[(ax + 1) % 3] / CELL) * 4096 + Math.floor(o[(ax + 2) % 3] / CELL)); if (!tris) return null;
  let best = null, bt = 1e9;
  for (const T of tris) {
    const [a, b, c] = T.p, e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h); if (Math.abs(det) < 1e-12) continue;
    const s = sub(o, a), u = dot(s, h) / det; if (u < -1e-6 || u > 1 + 1e-6) continue;
    const q = cross(s, e1), w = dot(d, q) / det; if (w < -1e-6 || u + w > 1 + 1e-6) continue;
    const t = dot(e2, q) / det; if (t > 1e-5 && t < bt) { bt = t; best = T; }
  }
  return best ? { t: bt, T: best } : null;
}
const bbox = (tris) => { const b = [9e9, -9e9, 9e9, -9e9, 9e9, -9e9]; for (const T of tris) for (const p of T.p) for (let k = 0; k < 3; k++) { b[k * 2] = Math.min(b[k * 2], p[k]); b[k * 2 + 1] = Math.max(b[k * 2 + 1], p[k]); } return b; };
const isBay = (o) => { for (let p = o; p; p = p.parent) if (/^engine_bay/.test(p.name || "")) return true; return false; };
const isLid = (o) => { for (let p = o; p; p = p.parent) if (/^hood_(front|rear)$/.test(p.name || "")) return true; return false; };
const isSkin = (o) => !!(o.material && !o.material.transparent && (o.material._bodyPaint || o.material._playerCarOwned));
const loose = (o) => !o.userData.playerWheel && !(o.parent && o.parent.userData && o.parent.userData.playerWheel);

const W = carWorld(), WP = carWorld({ phone: true }), { CBZ, THREE } = W;
const EB = CBZ.engineBay;
const thrown = []; CBZ.debris = { adopt: (o, q) => { let n = 0; o.traverse((m) => { if (m.isMesh) n++; }); const T = trisOf(W, o, CBZ.scene); thrown.push({ o, q, n, box: bbox(T) }); return { pieces: 1 }; } };

function look(q) {
  const who = q.name, car = W.make(q), g = car.group, root = g.userData.carVisual || g, d = car.dims, zN = d.length / 2;
  const before = []; g.traverse((o) => { if (o.isMesh) before.push([o, o.geometry, o.visible]); });
  let drawn = 0; g.traverse((o) => { if (isBay(o) || isLid(o)) drawn++; });
  ok(drawn === 0 && (!EB || EB.audit().built === 0 || EB._checked), who, "a closed car already carries " + drawn + " parts of a bay");
  const whole = trisOf(W, root, g, loose);
  const spec = CBZ.carHoodSpec ? CBZ.carHoodSpec(car) : null, cabOver = q.style === "firetruck";
  if (cabOver) { W.crash(car, 14); W.tick(1 / 60, 60); let n = 0; g.traverse((o) => { if (o.isMesh && before.every((b) => b[0] !== o) && o.geometry.type === "BoxGeometry" && o.parent.rotation.x) n++; }); ok(n === 0, who, "a cab-over has no hood, yet one popped"); W.scrap(car); return who.padEnd(17) + " cab over engine: no hood to pop"; }

  // ---- 1. A WALL AT 14 m/s: the hood is up; take the lid away and look down
  W.crash(car, 14, 1, 0.25); W.tick(1 / 60, 150);
  const z0 = spec ? Math.min(spec.z0, spec.z1) : zN - 1.1, z1 = spec ? Math.max(spec.z0, spec.z1) : zN - 0.2, hx = spec ? spec.halfX : d.width * 0.36;
  const state = CBZ.carHoodState ? CBZ.carHoodState(car) : "a slab";
  let lids = []; g.traverse((o) => { if (/^hood_(front|rear)$/.test(o.name || "")) lids.push(o); });
  if (!lids.length) g.traverse((o) => { if (o.type === "Group" && before.every((b) => b[0] !== o) && o.children.length === 1 && Math.abs(o.rotation.x) > 0.3) lids.push(o); });   // the old bolted-on flap
  lids.forEach((o) => (o.visible = false));
  const after = trisOf(W, g, g, loose); lids.forEach((o) => (o.visible = true));
  let n = 0, open = 0, road = 0, parts = 0;
  for (let i = 0; i < 11; i++) for (let j = 0; j < 9; j++) {
    const x = hx * 0.86 * (i / 5 - 1), z = z0 + (z1 - z0) * (0.08 + 0.80 * j / 8), o = [x + 0.0013, 4, z + 0.0017], skin = ray(o, [0, -1, 0], whole); if (!skin || spec && 4 - skin.t > spec.y + 0.45) continue;      // (a tractor's sun visor hangs over the back of its hood)
    const h = ray(o, [0, -1, 0], after); n++;
    if (!h) { road++; continue; }
    if (4 - h.t < 4 - skin.t - 0.05) { open++; if (/^bay_[MD]$/.test(h.T.o.name)) parts++; }
  }
  ok(open / n > 0.85, who, "empty: under the popped hood is the car's own closed skin (" + (100 * open / n).toFixed(0) + " % of the hole is open)");
  ok(parts / n > 0.30, who, "empty: only " + (100 * parts / n).toFixed(0) + " % of what is seen is an engine or its parts");
  ok(road === 0 || EB && EB.frameFor(car, "front").bare && road / n < 0.3, who, "the road shows through the bay at " + road + " of " + n + " points");
  if (!EB) { W.scrap(car); return who.padEnd(17) + " no bay"; }
  const F = EB.frameFor(car, "front"), up = F.tilt ? "bent" : "up";
  ok(state === up, who, "after a 14 m/s wall the hood is " + state + ", not " + up);

  // ---- 2. repaired: the same meshes, the same geometry, nothing left over
  const lidArea = {};
  CBZ.cityCarImpactReset(car);
  let left = 0; g.traverse((o) => { if (isBay(o) || isLid(o)) left++; });
  ok(left === 0 && before.every((b) => b[0].geometry === b[1]), who, "not whole after a repair (" + left + " parts left, " + before.filter((b) => b[0].geometry !== b[1]).length + " panels changed)");

  // ---- 3. each lid opened by hand, undamaged: does what is under it fit?
  let line = "";
  for (const end of ["front", "rear"]) {
    const sp = CBZ.carHoodSpec(car, end); if (!sp) continue;
    const tag = who + (end === "rear" ? " (rear)" : ""), Fe = EB.frameFor(car, end), dir = Fe.dir;
    CBZ.carHoodPose(car, 0.001 + 1e-6, end); const H = EB.get(car, end); if (!ok(H && H.lid, tag, "the hood does not open")) continue;
    EB.angle(H, 0);
    const bay = trisOf(W, H.holder, g), lid = trisOf(W, H.lid, g), under = lid.filter((T) => T.o.name === "hood_under"), shut = trisOf(W, g, g, (o) => loose(o) && !isBay(o) && o.name !== "hood_under");
    // the lid is the body's metal: what the body lost, the lid has
    const A = (list) => list.reduce((s, T) => s + (isSkin(T.o) ? area(T) : 0), 0), a0 = A(whole), a1 = A(shut);
    ok(Math.abs(a0 - a1) < a0 * 0.004, tag, "metal went missing in the cut (" + a0.toFixed(3) + " m2 before, " + a1.toFixed(3) + " after)");
    const la = A(lid.filter((T) => T.o.name === "hood_skin")); lidArea[end] = la;
    let hw = 0; for (let i = 0; i <= 8; i++) hw = Math.max(hw, Fe.cutX(Fe.zMin + Fe.len * i / 8));
    ok(la > sp.halfX * Fe.len * 1.2 && (Fe.box || la < hw * 2 * Fe.len * 1.12 + (end === "rear" ? 1.1 : 0)), tag, "the lid is not the hood: " + la.toFixed(2) + " m2 of paint for a hole of " + (hw * 2 * Fe.len).toFixed(2));
    ok(under.length > 40, tag, "the lid has no inside");
    // thickness: from the skin straight down to the inside
    { const x = Fe.box ? 0.02 : sp.halfX * 0.22, z = (sp.z0 + sp.z1) / 2 + 0.013, skin = lid.filter((T) => T.o.name === "hood_skin"), s = ray([x, 4, z], [0, -1, 0], skin), u = ray([x, 4, z], [0, -1, 0], under); ok(s && u && u.t - s.t > 0.009 && u.t - s.t < 0.3, tag, "the lid has no thickness (" + (s && u ? ((u.t - s.t) * 1000).toFixed(0) + " mm" : "no hit") + ")"); }
    // inside the body, on every side that has a side: up is the lid or the skin
    const near = shut.filter((T) => { const zs = T.p.map((p) => p[2]); return Math.max(...zs) > Fe.zMin - 0.5 && Math.min(...zs) < Fe.zMax + 0.6; }), seen = new Set(); let worst = 0, bad = 0, where = "", lowY = bbox(near)[2];
    for (const T of bay) for (const p of T.p) {
      const key = p.map((v) => Math.round(v * 250)).join(); if (seen.has(key)) continue; seen.add(key);
      const rim = T.o.name === "bay_T" || sp.kind === "boot" && Math.abs(p[0]) > Fe.low(p[2]) - 0.01;                                                             // the edge of the hole lies ON the edge of the lid
      const inHole = p[2] > Fe.zMin && p[2] < Fe.zMax && Math.abs(p[0]) < Fe.cutX(p[2]);
      let out = 0, why = "";
      // (an edge that lies exactly on the skin's edge is asked about 3 mm inside itself, either way along the car)
      const tries = rim ? [[p[0] - Math.sign(p[0]) * 0.003, p[1] - 0.0025, p[2] + 0.003], [p[0] - Math.sign(p[0]) * 0.003, p[1] - 0.0025, p[2] - 0.003]] : [[p[0] + 1e-4, p[1] - 3e-4, p[2] + 1e-4]];
      for (const o of tries) {
        why = !ray(o, [0, 1, 0], near) ? "over the skin" : !ray(o, [Math.sign(p[0]) || 1, 0, 0], near) ? "past the wing" : !ray(o, [0, 0, dir], near) ? (dir > 0 ? "ahead of the bumper" : "behind the bumper") : "";
        if (!why) break;
      }
      // (the inner wing is a sheet: over the wheel of a very low car it may lie up to 1 cm down in the arch's own liner)
      if (why === "past the wing" && rim && ray([p[0] - Math.sign(p[0]) * 0.003, p[1] + 0.010, p[2]], [Math.sign(p[0]) || 1, 0, 0], near)) why = "";
      if (Fe.bare && p[1] < 0.93) why = Math.abs(p[0]) > 0.62 ? "past the frame" : "";             // a tractor's engine shows under its hood
      if (why) out = 0.01;
      else if (p[1] < lowY - 0.001) { out = lowY - p[1]; why = "under the floor"; }
      else if (inHole && !rim) { const u = ray([p[0], p[1], p[2]], [0, 1, 0], under), dn = ray([p[0], p[1], p[2]], [0, -1, 0], under); if (!u && dn) { out = dn.t; why = "through the lid's inside"; } }
      if (out > 0) { bad++; if (out > worst) { worst = out; where = T.o.name + " " + why + " at " + p.map((v) => v.toFixed(2)).join(", "); } }
    }
    ok(bad === 0, tag, "pokes out at " + bad + " corners, e.g. " + where);
    // every part held by another, down to the tub (or the truck's frame rails)
    { const comp = [], at = new Map(), find = (i) => { while (comp[i] !== i) i = comp[i] = comp[comp[i]]; return i; };
      bay.forEach((T, i) => { comp[i] = i; for (const p of T.p) { const k = p.map((v) => Math.round(v * 1000)).join(), j = at.get(k); if (j == null) at.set(k, i); else { const a = find(i), b = find(j); if (a !== b) comp[a] = b; } } });
      const B = new Map(); bay.forEach((T, i) => { const r = find(i); let b = B.get(r); if (!b) B.set(r, b = { t: [], name: T.o.name }); b.t.push(T); });
      const L = [...B.values()]; L.forEach((c) => { c.b = bbox(c.t); c.held = c.name === "bay_T"; });
      if (Fe.bare) { const rails = trisOf(W, g, g, (o) => loose(o) && !isBay(o) && !isLid(o)); L.forEach((c) => { const b = c.b; if (b[2] < 0.83 && ray([(b[0] < 0 ? -1 : 1) * 0.45, b[3], (b[4] + b[5]) / 2], [0, -1, 0], rails)) c.held = true; if (b[4] < Fe.zw + 0.02) c.held = true; }); }
      const touch = (a, b, e) => a[0] - e < b[1] && b[0] - e < a[1] && a[2] - e < b[3] && b[2] - e < a[3] && a[4] - e < b[5] && b[4] - e < a[5];
      for (let again = true; again;) { again = false; for (const c of L) if (!c.held && L.some((o) => o.held && touch(c.b, o.b, 0.012))) { c.held = true; again = true; } }
      const f = L.filter((c) => !c.held); ok(f.length === 0, tag, f.length + " parts float, e.g. " + (f[0] && f[0].name + " at " + f[0].b.map((v) => v.toFixed(2)).join(" "))); }
    // the light falls on the side that is drawn
    { let wrong = 0, at = ""; for (const T of bay.concat(under)) { const c = cross(sub(T.p[1], T.p[0]), sub(T.p[2], T.p[0])); if (Math.hypot(...c) > 4e-5 && dot(c, T.n[0]) + dot(c, T.n[1]) + dot(c, T.n[2]) < 0) { wrong++; at = T.o.name + " " + T.p.map((p) => p.map((v) => v.toFixed(3)).join(" ")).join(" / "); } } ok(wrong < 6, tag, wrong + " triangles are lit from behind, e.g. " + at); }
    // draws and triangles
    const draws = new Set(bay.concat(lid).map((T) => T.o)).size; ok(draws <= MAX_DRAWS, tag, draws + " draws for an open bay: " + [...new Set(bay.concat(lid).map((T) => T.o))].map((o) => o.name + "/" + (o.material.name || o.material.type) + "/" + (o.geometry.attributes.position.count / 3 | 0)).join(", "));
    // the hinge: the held edge stays, the free edge rises
    { const zf = Fe.tilt ? sp.z0 : sp.z1, zh = Fe.hinge.z, edge = (T0, z) => T0.reduce((m, T) => { for (const p of T.p) if (Math.abs(p[2] - z) < 0.05) m = Math.max(m, p[1]); return m; }, -9), y0 = edge(lid, zf);
      CBZ.carHoodPose(car, 1, end); const L2 = trisOf(W, H.lid, g).filter((T) => T.o.name === "hood_skin"), top = bbox(L2);
      const held = L2.reduce((m, T) => { for (const p of T.p) m = Math.min(m, Math.hypot(p[1] - Fe.hinge.y, p[2] - zh)); return m; }, 9);
      ok(held < 0.06, tag, "the lid left its hinge by " + (held * 100).toFixed(0) + " cm"); ok(top[3] > y0 + (Fe.tilt ? 0.35 : 0.45) * Fe.len, tag, "the free edge rose only " + (top[3] - y0).toFixed(2) + " m"); }
    CBZ.carHoodPose(car, 0, end);
    ok(!EB.get(car, end) && before.every((b) => b[0].geometry === b[1]), tag, "shutting it does not put the body back");
    line += (end === "rear" ? " | rear " : " ") + sp.kind + " " + bay.length + " tris " + draws + " draws";
  }

  // ---- 4. a softer knock leaves it on its catch; a hard one takes it off whole
  { const y = (() => { const p = ray([0.02, 4, spec.z1 - Fe0(F).s * 0.03], [0, -1, 0], whole); return 4 - p.t; })();
    CBZ.cityCarImpact(car, { x: 0.1, y: d.height * 0.4, z: zN }, { x: 0, y: 0, z: -1 }, 6.5); W.tick(1 / 60, 150);
    const H = EB.get(car, "front"); ok(CBZ.carHoodState(car) === "bent" && H && H.lid, who, "after a knock at 6.5 m/s the hood is " + CBZ.carHoodState(car));
    if (H && H.lid && !F.box) { const e = trisOf(W, H.lid, g).filter((T) => T.o.name === "hood_skin").reduce((m, T) => { for (const p of T.p) if (Math.abs(p[0]) < 0.3) m = Math.max(m, p[1]); return m; }, -9), top = trisOf(W, H.lid, g).length; ok(e > y && H.ang > 0.01 && H.ang < 0.25 && top, who, "a bent hood does not rest on its catch (" + H.ang.toFixed(3) + " rad)"); } }
  thrown.length = 0; W.crash(car, 32, 1, 0.2); W.tick(1 / 60, 30);
  { const T = thrown[0], w = T ? T.box[1] - T.box[0] : 0; ok(CBZ.carHoodState(car) === "gone" && thrown.length === 1 && T.q.whole === "all" && w > spec.halfX * 1.5, who, "at 32 m/s the hood is " + CBZ.carHoodState(car) + ", " + thrown.length + " panels thrown");
    let on = 0; g.traverse((o) => { if (isLid(o)) on++; }); ok(on === 0 && EB.get(car, "front"), who, "a torn-off hood is still on the car, or the bay left with it"); }

  // ---- 5. the number: 100, 70, 30, 5
  { const st = [], tint = []; for (const hp of [100, 70, 30, 5]) { car.engineHp = hp; W.tick(1 / 60, 2); const E = CBZ.carEngine(car), H = EB.get(car, "front"); st.push(E.stage); ok(Math.abs(E.hp - hp) < 1e-6, who, "carEngine says " + E.hp + " at " + hp); tint.push(H.bayRef ? H.bayRef.key : ""); }
    ok(st.join() === "0,1,2,3" && new Set(tint).size === 4, who, "the bay does not follow the engine (stages " + st.join() + ")"); }
  EB._checked = true;
  W.scrap(car);
  return who.padEnd(17) + line;
}
function Fe0(F) { return { s: F.dir }; }

for (const q of W.models) { if (only && !q.name.toLowerCase().includes(only.toLowerCase())) continue; let r; try { r = look(q); } catch (e) { fails.push(q.name + ": threw " + String(e && e.message).slice(0, 160) + " " + String(e && e.stack).split("\n").filter((l) => /^ {4}at/.test(l)).slice(0, 3).join(" ").slice(0, 300)); r = q.name + " THREW"; } console.log(r); }

// ---- things happen in any order: opened by hand on a dented car, hit while it is up, shut, resprayed, burnt, evicted
if (EB && (!only || /order/.test(only))) {
  const who = "order", q = W.models.find((m) => m.name === "Bison Rampart"), nan = (g) => { let bad = 0; g.traverse((o) => { if (o.isMesh) { const p = o.geometry.attributes.position.array; for (let i = 0; i < p.length; i++) if (!isFinite(p[i])) { bad++; break; } } }); return bad; };
  const paintArea = (car) => trisOf(W, car.group, car.group, loose).reduce((t, T) => t + (isSkin(T.o) ? area(T) : 0), 0);
  { const car = W.make(q), a0 = paintArea(car), first = []; car.group.traverse((o) => { if (o.isMesh) first.push([o, o.geometry]); });
    W.crash(car, 8, -1); const dented = paintArea(car);                                            // a dented tail, then the hood by hand
    ok(CBZ.carHoodPose(car, 1) && CBZ.carHoodState(car) === "open", who, "a car with a dented tail does not open its hood");
    CBZ.cityCarImpact(car, { x: 0.95, y: 0.8, z: 0.7 }, { x: -1, y: 0, z: 0 }, 9); W.tick(1 / 60, 5);   // struck in the wing while it is up
    ok(nan(car.group) === 0, who, "a hit with the hood up left broken corners");
    ok(CBZ.carHoodPose(car, 0) && !EB.get(car, "front"), who, "it does not shut again"); W.tick(1 / 60, 5);
    const back = paintArea(car); ok(Math.abs(back - dented) < a0 * 0.02 && nan(car.group) === 0, who, "shutting it lost metal or dents (" + dented.toFixed(2) + " -> " + back.toFixed(2) + ")");
    W.crash(car, 14); W.tick(1 / 60, 120); ok(CBZ.carHoodState(car) === "up" && nan(car.group) === 0, who, "then a wall: " + CBZ.carHoodState(car));
    // resprayed with the hood up: the wings and the lid's inside follow
    const H = EB.get(car, "front"), was = H.bay.T.mesh.material; CBZ.cityRecolorCarBody(car.group.userData.carVisual, 0x1144cc); W.tick(1 / 60, 2); ok(H.bay.T.mesh.material !== was, who, "a respray leaves the old colour under the hood");
    // held open at a shop, let go: back to where the crash left it
    CBZ.carHoodPose(car, 0.5); W.tick(1 / 60, 60); const held = H.ang; CBZ.carHoodPose(car, 0); W.tick(1 / 60, 200); ok(Math.abs(held - H.F.open * 0.5) < 1e-6 && CBZ.carHoodState(car) === "up" && H.ang > H.F.open * 0.8, who, "a crashed hood held by hand and let go stands at " + H.ang.toFixed(2));
    CBZ.cityCarImpactReset(car); ok(first.every((b) => b[0].geometry === b[1]), who, "a repair does not give back the first metal"); W.scrap(car); }
  { const car = W.make(q); thrown.length = 0; car.dead = true; car._husk = true; CBZ.cityCarBurnOut(car); W.tick(1 / 60, 5); const H = EB.get(car, "front"); ok(CBZ.carHoodState(car) === "gone" && H && H.stage === 3 && thrown.length === 1, who, "a burnt-out car: hood " + CBZ.carHoodState(car) + ", bay stage " + (H && H.stage)); W.scrap(car); }
  { const car = W.make(W.models.find((m) => m.name === "Falcone Rondine")); thrown.length = 0; car._husk = car.dead = true; CBZ.cityCarBurnOut(car); W.tick(1 / 60, 5); ok(CBZ.carHoodState(car, "rear") === "gone" && CBZ.carHoodState(car, "front") === "shut", who, "a burnt mid-engined car loses the wrong lid"); W.scrap(car); }
  { // far away nothing is cut; walk up to it and it is
    const car = W.make(q, 0, -400); CBZ.camera.position.set(0, 1.7, 6); W.crash(car, 14); W.tick(1 / 60, 30); let n = 0; car.group.traverse((o) => { if (o.userData.engineBay) n++; }); ok(n === 0, who, "a hood was cut 400 m from the camera");
    CBZ.camera.position.set(0, 1.7, -390); W.tick(1 / 60, 60); ok(CBZ.carHoodState(car) === "up", who, "and is still shut when you get there"); CBZ.camera.position.set(0, 1.7, 6); W.scrap(car); }
  { // a split radiator: steam near the nose, a green pool under a standing car, none for a whole one
    const car = W.make(q); let puffs = 0, high = 0; EB.poolsReset(); /* the pools other cars left stay on the road */ CBZ.cityCrashSmoke = (x, y, z, o) => { puffs++; if (o.shade < 0.7) high++; }; W.crash(car, 14); car.engineHp = 90; W.tick(1 / 60, 240); ok(puffs === 0, who, "a whole radiator steams"); car.engineHp = 60; W.tick(1 / 60, 600); ok(puffs > 10 && high === 0 && EB.audit().pools === 1, who, "at 60 it does not steam (" + puffs + " puffs) or leaves " + EB.audit().pools + " pools"); W.scrap(car); }
  { const cars = []; for (let i = 0; i < 34; i++) { const c = W.make(q, i * 4 - 60, 0); cars.push(c); W.crash(c, 14); W.tick(1 / 60, 2); } W.tick(1 / 60, 90); let n = 0; for (const c of cars) if (EB.get(c, "front")) n++; ok(n <= 28 && !EB.failed, who, n + " open hoods after 34 crashes" + (EB.failed ? ", and " + EB.failed : "")); ok(EB.audit().bays <= 12, who, EB.audit().bays + " bays kept"); cars.forEach((c) => W.scrap(c)); }
  { // a car set down for sale, never driven, never hurt, asleep: its hood opens; and what smokes is the engine, wherever it is
    CBZ.city = { arena: { root: CBZ.scene } }; CBZ.vehicleModeOn = () => true; CBZ.vehicleInWorld = () => true; CBZ.cityCars.length = 0;
    const car = CBZ.cityAddParkedCar(30, 0, 0.7, { modelName: "Kotori Pip" }); ok(!!car, who, "no parked car to try"); if (car) { car._sleep = true; car.group.visible = false; ok(CBZ.carHoodPose(car, 1) && CBZ.carHoodState(car) === "open" && car.group.visible, who, "a parked car that was never driven does not open its hood"); CBZ.scene.remove(car.group); CBZ.cityCars.length = 0; }
    for (const [name, lo, hi] of [["Falcone Rondine", -2.3, -0.5], ["Bison Vista", 1.0, 2.6], ["semi", 4.6, 7.2]]) {
      const c = W.make(W.models.find((m) => m.name === name)), had = new Set(CBZ.scene.children); c.engineHp = 30; CBZ.camera.position.set(3, 1.7, 5); W.update(38, 1 / 30, 40);
      const z = CBZ.scene.children.filter((o) => o.isSprite && !had.has(o)).map((o) => o.position.z); ok(z.length > 3 && z.every((v) => v > lo && v < hi), who, "a " + name + " smokes at z " + z.slice(0, 5).map((v) => v.toFixed(1)).join(", ") + ", not from its engine"); CBZ.scene.children.filter((o) => o.isSprite).forEach((o) => CBZ.scene.remove(o)); W.scrap(c); } }
  console.log("order: opened by hand, hit, shut, resprayed, burnt, evicted");
}

// ---- the phone's bays, and a street of shut hoods
if (WP.CBZ.engineBay) {
  const E = WP.CBZ.engineBay, seen = new Set(); let worst = 0, name = "";
  const cars = WP.models.map((q) => WP.make(q)); WP.tick(1 / 60, 60);
  ok(E.audit().built === 0 && E.audit().opened === 0, "phone", "a street of shut hoods built " + E.audit().built + " bays");
  WP.models.forEach((q, i) => { const k = E.kindOf(cars[i]); for (const end of ["front", "rear"]) { const F = E.frameFor(cars[i], end), kd = end === "front" ? (E.isRear(k) ? "boot" : k) : E.isRear(k) ? k : null; if (!F || !kd || seen.has(F.key + kd)) continue; seen.add(F.key + kd); for (const st of [0, 1, 2, 3]) { const t = E.build(F, kd, st).tris; if (t > worst) { worst = t; name = q.name + " " + kd + " stage " + st; } } } });
  ok(worst > 0 && worst <= MAX_TRIS, "phone", worst + " triangles in the " + name + " bay (limit " + MAX_TRIS + ")");
  console.log("phone: " + seen.size + " bays, the biggest " + worst + " triangles (" + name + ")");
}
console.log("\n" + (fails.length ? fails.slice(0, 60).map((f) => "FAIL " + f).join("\n") + "\n" + fails.length + " of " + checks + " checks FAILED" : "OK " + checks + " checks: every hood opens on an engine that fits"));
process.exit(fails.length ? 1 : 0);
