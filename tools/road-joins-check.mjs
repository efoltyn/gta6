// The shape of a road join (src/city/road_joins.js), pure maths: node tools/road-joins-check.mjs
import fs from "node:fs"; import vm from "node:vm"; import assert from "node:assert";
const CBZ = {}; const sb = { CBZ, console }; sb.window = sb;
vm.runInNewContext(fs.readFileSync(new URL("../src/city/road_joins.js", import.meta.url), "utf8"), sb);
const { endPlan, teePlan } = CBZ.roadJoins;
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, m + ": " + a + " / " + b);
const monotone = (f, a, b, m) => { const up = f(b) >= f(a); let was = f(a); for (let s = a; s <= b; s += 0.1) { const v = f(s); assert(up ? v >= was - 1e-9 : v <= was + 1e-9, m + " turns back at " + s); assert(Math.abs(v - was) < 0.08, m + " steps at " + s); was = v; } };

const H = { half: 10.2, trav: 7.2, lanes: 2, laneW: 3.6, mid: 0 }, C = { half: 5.5, trav: 3.6, lanes: 1, laneW: 3.6, mid: 0 }, M = { half: 15.3, trav: 12.3, lanes: 3, laneW: 3.6, mid: 1.5 };
for (const [name, hw, st] of [
  ["highway to an avenue", H, { half: 5, lanes: 1, laneW: 3.6, mid: 0, foot: 3.1 }],
  ["country road to a Main Street", C, { half: 6.3, lanes: 1, laneW: 3.6, mid: 0, foot: 2.4 }],
  ["freeway to a city's edge", M, { half: 7, lanes: 2, laneW: 3.5, mid: 0, foot: 0, cross: true }],
]) for (const L of [9, 26, 40, 45]) {
  const P = endPlan({ L, over: 4, hw, st });
  near(P.width(0), hw.half, name + " starts at the deck's width");
  if (L > 25) { monotone(P.width, 0, L, name + " width"); monotone(P.edge, 0, L, name + " edge line"); monotone((s) => P.mid(s, 0.1, 0.16), 0, L, name + " middle line"); }
  near(P.mid(0, 0.1, 0.16), 0.1, "middle, highway side"); near(P.mid(L, 0.1, 0.16), 0.16, "middle, street side");
  assert(P.edge(L) < st.half && P.width(L) >= st.half, name + " street end");
  for (let s = 0; s <= L; s += 0.25) {
    assert(P.edge(s) < P.width(s), name + " edge line on asphalt");
    const w = P.walkAt(s); if (w) assert(w[0] >= st.half - 1e-9 && w[0] > P.edge(s) && w[1] >= w[0] - 1e-9, name + " pavement in the carriageway at " + s);
  }
  // no waist: asphalt and what stands beside it, outer edge to outer edge, go one way
  const out = (s) => { const w = P.walkAt(s); return Math.max(P.width(s) + 0.7, w ? w[1] : 0); };
  near(P.width(L), st.half, name + " ends at the street's width");
  for (let s = 0.25; s <= P.Lt; s += 0.25) assert((P.width(s) - P.width(s - 0.25)) * (st.half - hw.half) >= -1e-9, name + " has a waist at " + s);
  if (st.foot) for (let s = P.Lt + 0.25; s <= L; s += 0.25) assert(out(s) >= out(s - 0.25) - 1e-9, name + " pavement narrows at " + s);
  if (st.foot) { near(P.kerb(P.Lt), 0, "kerb starts flush"); near(P.kerb(L > 25 ? L : P.Lt + 2.2), 1, "kerb at height"); const w = P.walkAt(L); near(w[0], st.half, "kerb meets the street's"); assert(w[1] >= P.width(L), name + " leaves bare deck"); }
  for (let k = st.lanes; k < hw.lanes; k++) { const sp = P.laneSpan(k); assert(sp && P.edge(sp[1]) - P.lane(k, sp[1]) > 2.2 && sp[1] < L, name + " lane " + k + " runs out"); }
}
for (const [h, R] of [[4.4, 5], [3, 3], [9, 7]]) {
  const P = teePlan({ h, R, from: 7.2, line: 7.35, to: 17 });
  near(P.width(P.from), h + R, "mouth"); near(P.width(P.to), h, "throat"); assert(P.from >= 7.2, "touches the lanes");
  let was = P.width(P.line); for (let v = P.line; v <= P.to; v += 0.05) { const w = P.width(v); assert(w <= was + 1e-9, "corner turns back"); was = w; }
}
// a bend's edges never fold back on themselves
for (const [hw, st, ra, rb, lead] of [[H, H, 24.2, 24.2, 0], [{ half: 14.4, trav: 11.4, lanes: 3, laneW: 3.6, mid: 0.6 }, { half: 7, trav: 3.4, lanes: 1, laneW: 3.4, mid: 0 }, 18.5, 23, 0], [M, { half: 9, trav: 4.2, lanes: 1, laneW: 3.6, mid: 0 }, 29.3, 29.3, 40]]) {
  const C = CBZ.roadJoins.bendLine({ x: 0, z: 0, a: { dx: 0, dz: -1 }, b: { dx: 1, dz: 0 }, ra, rb, lead }), P = endPlan({ L: C.L, over: 0, hw, st: { ...st, edge: st.trav + 0.05, foot: 0 } });
  near(P.width(C.L), st.half, "bend ends at the other deck's width"); near(P.edge(C.L), st.trav + 0.05, "and on its edge line");
  for (const side of [-1, 1]) for (let s = 0.5; s <= C.L; s += 0.5) {
    const a = C.at(s - 0.5), b = C.at(s), q = (m, w) => [m[0] - m[3] * w * side, m[1] + m[2] * w * side], u = q(a, P.edge(s - 0.5)), v = q(b, P.edge(s));
    assert((v[0] - u[0]) * b[2] + (v[1] - u[1]) * b[3] > 0, "a bend folds at " + s);
  }
}
console.log("road joins: shapes hold");
