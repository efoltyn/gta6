/* tools/lib/taken-land.mjs: WHOSE GROUND IS IT?

   What the two worlds keep, as the scripts say it once they are loaded and
   before anything is built (about three seconds): boxes, and roads as lines.

     takenLand(CBZ)     { boxes: [{ n, k, x0, x1, z0, z1 }], ways: [{ n, half, pts }], dry(x, z) }
     landOf(D)          the box of a mansion's land, turned as it stands
     clashes(D, T, gap) what lies on it or nearer than gap metres; a road may
                        pass at two metres, and in Frontier one has to within REACH
                        of its gate, and the ground be level

   A metro plans its streets, and Cape Harbor its quay, only while the world is
   built, after the mansions have stood: here they are the whole land the plan
   gives them.                                   */
export const REACH = 150;
const turn = (q, x, z) => [[x, z], [z, -x], [-x, -z], [-z, x]][q & 3];
export function landOf(D) {
  const [a, b, c, d] = D.land, p = turn(D.q, a, c), r = turn(D.q, b, d);
  return { n: D.name, k: "mansion", x0: D.x + Math.min(p[0], r[0]), x1: D.x + Math.max(p[0], r[0]), z0: D.z + Math.min(p[1], r[1]), z1: D.z + Math.max(p[1], r[1]) };
}
export const gateOf = (D) => { const p = turn(D.q, 0, D.land[2]); return [D.x + p[0], D.z + p[1]]; };
export function takenLand(C) {
  const boxes = [], ways = [], round = (n, k, x, z, r) => boxes.push({ n, k, x0: x - r, x1: x + r, z0: z - r, z1: z + r, r }), box = (n, k, x, z, hx, hz) => boxes.push({ n, k, x0: x - hx, x1: x + hx, z0: z - (hz ?? hx), z1: z + (hz ?? hx) }), way = (n, half, pts) => ways.push({ n, half, pts });
  if (C.FRONTIER) {
    const F = C.frontier;
    for (const q of F.reserved) if (!/^mansion-/.test(q.id)) box(q.name || q.id, q.kind, q.x, q.z, q.hx || q.r, q.hz || q.r);
    for (const p of F.plots) box(p.label, "plot", p.x, p.z, 25);
    for (const [x, z, n] of F.houseSites) box(n, "house", x, z, 16);
    F.motels = F.motels || F.motelSites();
    for (const m of F.motels) box("a motel", "motel", m.x, m.z, 17);
    for (const m of F.crewSites()) box("a crew house", "crew", m.x, m.z, 17);
    for (const k in F.government) box(k, "government", ...F.government[k], 175, 190);
    box("Fort Brandt", "base", -3160, -2350, 260, 270); box("Juniper", "town", 0, -700, 165, 115);
    for (const m of F.mesaPlan || []) box("the mesa " + m.id, "mesa", m.x, m.z, Math.max(m.a, m.b) + 12);
    for (const q of F.squares()) box("the square of " + q.name, "square", q.x + Math.sin(q.face) * 14, q.z + Math.cos(q.face) * 14, 26);
    for (const [n, L] of [["Renner's drive", F.rennerDrive], ["the road to Vane Rock", F.vaneRoad]]) { const p = L && L(); if (p && p.length) way(n, 4, p.map((q) => (Array.isArray(q) ? q : [q.x, q.z]))); }
    F.places.forEach(([name, X, Z], i) => {
      const L = F.layoutOf(i); if (!L) return; const D = L.def;
      for (const l of L.lots.concat(L.dead || [])) box(name + ": " + ((l.pick && l.pick.name) || "a lot"), "lot", l.cx, l.cz, (l.w || 12) / 2, (l.d || l.w || 12) / 2);
      for (const l of L.lanes) way(name + ": " + (l.name || "a street"), l.half, l.pts);
      for (const k in F.MARKS || {}) if (D[k] && D[k].x != null) box(name + ": " + k, "mark", X + D[k].x, Z + D[k].z, F.MARKS[k]);
      for (const q of D.pads || []) boxes.push({ n: name + ": a yard", k: "pad", x0: X + q[0], x1: X + q[1], z0: Z + q[2], z1: Z + q[3] });
      for (const j of D.jacks || []) box(name + ": a pump jack", "well", X + j[0], Z + j[1], 7);
      if (D.oil) box(name + ": the oil yard", "well", X + D.oil.x, Z + D.oil.z, F.oilPlan.r);
      if (D.prison) box(name + ": the prison", "prison", X + D.prison.x, Z + D.prison.z, F.prisonPlan.w + 4, F.prisonPlan.d + 6);
      if (D.sawmill) box(name + ": the sawmill", "mill", X + D.sawmill.x, Z + D.sawmill.z, F.millPlan.r);
      if (D.port) box(name + ": the port", "port", X + D.port.x, Z + D.port.z, 190, 80);
      if (D.strip) box(name + ": the airstrip", "strip", X + D.strip.x, Z + (D.strip.z0 + D.strip.z1) / 2, 30, (D.strip.z1 - D.strip.z0) / 2 + 10);
      if (D.wheel) box(name + ": the big wheel", "wheel", X + D.wheel.x, Z + D.wheel.z, 26);
      if (D.mine) box(name + ": the mine", "mine", X + D.mine.x, Z + D.mine.z, 40);
      if (D.stack) box(name + ": the smelter", "mark", X + D.stack.x - 22, Z + D.stack.z + 18, 32, 28);
      if (D.ski) way(name + ": the ski run", D.ski.half + 4, D.ski.run.map((p) => [X + p[0], Z + p[1]]));
      if (D.trail) way(name + ": the trail", 3, D.trail.map((p) => [X + p[0], Z + p[1]]));
      for (const [x, z, dx, dz, len, w] of D.piers || []) way(name + ": a pier", (w || 3.2) / 2, [[X + x, Z + z], [X + x + dx * len, Z + z + dz * len]]);
      for (const [x, z] of D.camps || []) box(name + ": a camp", "camp", X + x, Z + z, 6);
    });
    F.routes.forEach((r, n) => way("highway " + n, 13.5, F.wayLine(n, 24).map((p) => [p.x, p.z])));
    return { boxes, ways, whole: true, dry: (x, z) => F.coast(x, z), lies: (x, z) => F.height(x, z) };
  }
  const W = C.worldPlan;
  box("the downtown", "town", 0, -700, 165); round("Commerce Annex", "town", 380, -700, 120); round("the speedway", "speedway", C.speedway.CX, C.speedway.CZ, 210);
  for (const k of ["goldspire", "capeharbor", "neonreef", "foundry", "veridia", "kesh", "solara", "mbeya"]) box(k, "town", ...W.places[k].at, 135);
  for (const k in W.sites) { const g = (C.govComplexDefs || []).find((q) => q.id === k); if (k !== "precinct") box(k, "site", W.sites[k].x, W.sites[k].z, g ? g.hx : 110, g ? g.hz : 110); }
  for (const t of W.towns) box(t.name, "town", t.cx, t.cz, 74, 62);
  for (const s of W.stops) box(s.name, "stop", s.axis === "x" ? s.along - 25 : s.roadAt + s.side * 25, s.axis === "x" ? s.roadAt + s.side * 25 : s.along, 45, 45);
  for (const k in W.metros) { const m = W.metros[k], f = m.frame || { dx: 0, dz: 0 }, b = m.clip || m.bounds; boxes.push({ n: "the metro " + k, k: "metro", x0: b.minX + f.dx, x1: b.maxX + f.dx, z0: b.minZ + f.dz, z1: b.maxZ + f.dz }); }
  { const [x, z] = W.places.capeharbor.at; box("Cape Harbor's quay and sheds", "port", x + 760, z - 110, 190, 170); }
  const B = (n, k, b) => boxes.push({ n, k, x0: b.minX, x1: b.maxX, z0: b.minZ, z1: b.maxZ });
  B("the precinct", "site", W.precinct.lot); box("Fort Brandt", "base", ...W.places.military.at, 240, 250);
  for (const a of C.airportPlans || []) a.bounds ? B(a.name, "airport", a.bounds) : box(a.name, "airport", a.x, a.z, 610, 460);
  for (const c of [C.courseKit.HORSE, C.courseKit.DOG]) B(c.name || c.id, "course", C.courseKit.rectOf(c));
  for (const r of C.highwayNetTable()) way(r.name + " " + r.id, r.width / 2, r.pts.map((p) => [p.x, p.z]));
  return { boxes, ways, dry: (x, z) => Math.min(W.landAt(x, z), W.riverDist(x, z) - 66) };
}
// how far a road lies from a box (0: it runs through)
export function wayGap(w, b) {
  let g = Infinity;
  for (let i = 1; i < w.pts.length && g > 0; i++) {
    const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3));
    if (Math.min(ax, bx) > b.x1 + 400 || Math.max(ax, bx) < b.x0 - 400 || Math.min(az, bz) > b.z1 + 400 || Math.max(az, bz) < b.z0 - 400) continue;
    for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; g = Math.min(g, Math.max(0, Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)) - w.half)); }
  }
  return g;
}
export function clashes(D, T, gap) {
  const b = landOf(D), out = [];
  for (const q of T.boxes) { const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, g = q.r ? Math.hypot(Math.max(b.x0 - cx, 0, cx - b.x1), Math.max(b.z0 - cz, 0, cz - b.z1)) - q.r : Math.max(q.x0 - b.x1, b.x0 - q.x1, q.z0 - b.z1, b.z0 - q.z1); if (g < gap) out.push((g < 0 ? "stands on " : g.toFixed(0) + " m from ") + q.n + " (" + q.k + ")"); }
  let near = Infinity; const [gx, gz] = gateOf(D), at = { x0: gx, x1: gx, z0: gz, z1: gz };
  for (const w of T.ways) { const g = wayGap(w, b); if (g < 2) out.push(w.n + " runs through it"); near = Math.min(near, wayGap(w, at)); }
  if (T.whole && near > REACH) out.push("no road within " + REACH + " m of its gate");
  for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) if (T.dry(x, z) < 0) out.push("a corner in the water at " + x + ", " + z); else if (T.lies && T.lies(x, z) > 0.3) out.push("the ground is not level at " + x + ", " + z);
  return out;
}
