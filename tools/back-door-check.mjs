// EVERY BACK DOOR IS A WAY THROUGH. Raises the shops and the law offices on
// real shells, fits their ground floors out as a town does (city/towngen.js),
// and asks of each one with a door in its back wall whether a body can walk
// from the street door to that door past everything solid, whether the floor on
// both sides of it is clear for the leaf and whoever comes through it, and in a
// law office whether every room can be walked into. A few seconds: no renderer,
// no city.
// node tools/back-door-check.mjs [-v] [--only bar]
import { loadGame } from "./lib/city-node.mjs";
const argv = process.argv, only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : "", V = argv.includes("-v");
const G = loadGame({ device: "desktop", frontier: true, search: "" }), C = G.CBZ, T = G.THREE, say = G.print, RAD = 0.36, STEP = 0.1;
C.game.mode = "city";
const root = new T.Group(); C.scene?.add(root);

// what is solid in a door's own floor: in = 1.45 m of it for the leaf, out = 1 m of the yard; hw to each side
function blocked(b, B, din, dout, hw) {
  const doors = new Set((b.doors || []).map(d => d.col)), y = 0.15, x0 = b.ox + B.x, z0 = b.oz + B.z, tx = Math.abs(B.nz), tz = Math.abs(B.nx);
  const p = [x0 - B.nx * dout - tx * hw, x0 + B.nx * (din + 0.4) + tx * hw], q = [z0 - B.nz * dout - tz * hw, z0 + B.nz * (din + 0.4) + tz * hw];
  const X0 = Math.min(...p), X1 = Math.max(...p), Z0 = Math.min(...q), Z1 = Math.max(...q);
  return C.colliders.find(c => !c.door && !doors.has(c) && !(c.y1 != null && c.y1 < y + 0.3) && !(c.y0 != null && c.y0 > y + 1.9) && c.maxX > X0 + 0.02 && c.minX < X1 - 0.02 && c.maxZ > Z0 + 0.02 && c.minZ < Z1 - 0.02);
}
function route(b, from, to, also) {
  const x0 = b.ox - b.w / 2 - 2.4, z0 = b.oz - b.d / 2 - 2.4, nx = Math.ceil((b.w + 4.8) / STEP), nz = Math.ceil((b.d + 4.8) / STEP), F = new Uint8Array(nx * nz), y = 0.15;
  const doors = new Set((b.doors || []).map(d => d.col)); for (const u of C.cityUnitDoors.all()) doors.add(u.col);
  for (const c of C.colliders) {
    if (c.door || doors.has(c) || c.y1 != null && c.y1 < y + 0.4 || c.y0 != null && c.y0 > y + 1.75) continue;
    for (let j = Math.max(0, Math.floor((c.minZ - RAD - z0) / STEP)); j < Math.min(nz, Math.ceil((c.maxZ + RAD - z0) / STEP) + 1); j++) for (let i = Math.max(0, Math.floor((c.minX - RAD - x0) / STEP)); i < Math.min(nx, Math.ceil((c.maxX + RAD - x0) / STEP) + 1); i++) {
      const x = x0 + i * STEP, z = z0 + j * STEP, dx = Math.max(0, c.minX - x, x - c.maxX), dz = Math.max(0, c.minZ - z, z - c.maxZ);
      if (dx * dx + dz * dz < RAD * RAD) F[j * nx + i] = 1;
    }
  }
  // nobody walks round the outside: only the ground before each door counts
  const ok = (x, z) => Math.abs(x - b.ox) < b.w / 2 - 0.05 && Math.abs(z - b.oz) < b.d / 2 - 0.05 || Math.hypot(x - from.x, z - from.z) < 1.9 || Math.hypot(x - to.x, z - to.z) < 1.9;
  const id = p => Math.round((p.z - z0) / STEP) * nx + Math.round((p.x - x0) / STEP), s = id(from), t = id(to), seen = new Int32Array(nx * nz).fill(-1), Q = [s]; seen[s] = 0;
  for (let q = 0; q < Q.length; q++) { const k = Q[q], i = k % nx, j = (k / nx) | 0; if (k === t && !also) return { m: seen[k] * STEP };
    for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + a, J = j + e, n = J * nx + I; if (I < 0 || J < 0 || I >= nx || J >= nz || seen[n] >= 0 || F[n] || !ok(x0 + I * STEP, z0 + J * STEP)) continue; seen[n] = seen[k] + 1; Q.push(n); } }
  const near = p => { let m = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const k = id({ x: p.x + i * STEP, z: p.z + j * STEP }); if (seen[k] > 0) m = seen[k]; } return m * STEP; };
  return { m: seen[t] > 0 ? seen[t] * STEP : 0, F, seen, nx, nz, shut: (also || []).filter(p => !near(p)).map(p => p.what) };
}
// city/towngen.js's ground floor of a shop
function shop(b, sk, name, town) {
  const D = b.localDoor, inx = D.nx, inz = D.nz, w = b.w, d = b.d; let ccx = inx * (w / 2 - 2.8), ccz = inz * (d / 2 - 2.8), cw = inx ? 0.8 : Math.min(w - 2, 4.5), cd = inz ? 0.8 : Math.min(d - 2, 4.5), P = null;
  if (["guns", "pawn", "clothing"].includes(sk)) { b.townShop = town; P = C.shopRoomPlan(b, sk); }
  if (P) ({ ccx, ccz, cw, cd } = P.counterBox); else ({ ccx, ccz, cw, cd } = C.cityFitCounter(b, inx, ccx, ccz, cw, cd));
  b.lbox(ccx, 0.6, ccz, cw, 1.2, cd, 0x6b4a2a, { solid: true });
  if (P) { b.shopPlan = P; if (sk !== "guns") C.shopPlans.walls(b, P); C.shopPlans.backOfHouse(b, P); }
  C.cityFurnishInterior?.(b, sk, { nx: inx, nz: inz });
  C.fitoutDeclare(b, 0, "shop", C.interiorFloorRoom ? C.interiorFloorRoom(b, 0) : null, { kind: sk, name, town, counter: { x: ccx, z: ccz, w: cw, d: cd }, door: D, flags: { retail: true } });
}
// a law office's rooms, each by a spot of floor in it (its plan's a, v)
function rooms(b) {
  const S = b.shopPlan, P = S.law, at = (what, a, v) => Object.assign(S.w(a, v), { what });
  return [at("the desk side of the counter", ...S.clerk), at("the interview room", P.interviewDoor, P.vF - 0.75), at("the sheriff's office", P.officeDoor, P.vF - 0.75), at("the evidence room", P.aK + 0.7, P.cageDoor),
    at("the break room", P.aE + 0.8, P.vR + 0.6), ...P.cells.map((c, i) => at("cell " + (i + 1), c.door, P.vB + 0.7))];
}
const JOBS = [];
for (const sk of ["store", "hardware", "electronics", "pharmacy", "barber", "eyewear", "gym", "food", "bar", "liquor", "guns", "pawn", "clothing"]) for (const [w, d, st] of [[13.5, 13.5, 1], [15.5, 14.5, 1], [18.5, 16.5, 1], [16, 15, 2], [22, 18, 3]]) JOBS.push([sk, w, d, st, true]);
// Gang City's own shops: bigger shells, the same rooms, no town flag
for (const sk of ["store", "hardware", "electronics", "pharmacy", "barber", "gym", "guns", "pawn", "clothing"]) for (const [w, d, st] of [[29, 26, 2], [23, 23, 2], [18, 18, 1]]) JOBS.push([sk, w, d, st, false]);
// (each size at four places: which way round the rooms run is the place's own)
for (let q = 0; q < 4; q++) for (const [w, d] of [[15.4, 13.4], [13.4, 15.4], [13, 14], [18, 15]]) JOBS.push(["law", w, d, 1]);
let n = 0, doors = 0, bad = 0; const tally = {};
for (const [sk, w0, d0, st, town] of JOBS) for (const side of [0, 3]) {
  if (only && sk !== only) continue;
  const x = 3000 + 60 * n++, z = 3000, w = side < 2 ? w0 : d0, d = side < 2 ? d0 : w0, name = sk + " " + w0 + "x" + d0 + " " + st + "st side " + side + (town ? " town" : ""), r = tally[sk] || (tally[sk] = [0, 0]); r[1]++;
  const b = C.cityMakeBuilding(root, x, z, w, d, st, 0xb8a58c, side, sk === "law" ? { retail: false, storefront: false, dress: { style: "lawoffice", mat: "brick", form: "gable" } }
    : { retail: true, dress: { style: "mainstreet" }, backDoor: q => C.shopPlans.rear(sk, q, town) });
  if (!b) continue;
  if (!b.backDoor) { if (sk === "law") { bad++; say("FAIL " + name + ": a law office with no rear door"); } continue; }
  r[0]++; doors++;
  if (sk === "law") { const lot = { cx: x, cz: z, w: w + 4, d: d + 4, building: b }; if (!C.lawOffice.install(b, b, lot, "TEST SHERIFF")) { bad++; say("FAIL " + name + ": no rooms fit"); continue; } } else shop(b, sk, name, town);
  C.fitoutBuildNow(b, 0);
  const F = b.localDoor, B = b.backDoor, R = route(b, { x: x + F.x - F.nx * 0.9, z: z + F.z - F.nz * 0.9 }, { x: x + B.x - B.nx * 0.9, z: z + B.z - B.nz * 0.9 }, sk === "law" ? rooms(b) : null);
  if (!R.m) { bad++; say("FAIL " + name + ": no way from the street door to the back door"); }
  if (!R.m || R.shut?.length) {
    if (V) for (let j = 0; j < R.nz; j += 4) { let s = ""; for (let i = 0; i < R.nx; i += 2) { const k = j * R.nx + i; s += R.F[k] ? "#" : R.seen[k] >= 0 ? "." : " "; } say(s); } }
  else if (V) say("ok   " + name + ": " + R.m.toFixed(0) + " m");
  if (R.shut?.length) { bad++; say("FAIL " + name + ": shut off: " + R.shut.join(", ")); }
  const K = blocked(b, B, 1.4, 1.0, sk === "law" ? 0.72 : 0.5);
  if (K) { bad++; const D = v => v.toFixed(2); say("FAIL " + name + ": something stands before the back door: x " + D(K.minX - x - B.x) + ".." + D(K.maxX - x - B.x) + " z " + D(K.minZ - z - B.z) + ".." + D(K.maxZ - z - B.z) + " (n " + B.nx + "," + B.nz + ") y " + K.y0 + ".." + K.y1); }
  const A = C.fitoutAudit?.(); if (A && A.stats && A.stats.errors) { bad++; say("FAIL " + name + ": fit-out threw " + A.stats.lastError); A.stats.errors = 0; }
  C.fitoutForget(b);
}
say("with a back door / raised: " + Object.entries(tally).map(([k, v]) => k + " " + v[0] + "/" + v[1]).join(", "));
if (G.errors.length) say("console errors " + G.errors.length + ":\n  " + [...new Set(G.errors)].slice(0, 6).join("\n  "));
say(doors + " back doors, " + bad + " failed"); process.exit(bad ? 1 : 0);
