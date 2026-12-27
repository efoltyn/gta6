/* ============================================================
   city/townkit.js — what stands at the edge of a small town, built as the
   things they are (the layout sweep, 2026-12).

   A town used to be shops and houses on a grid and nothing else: no church,
   no school, no water tower, and beyond the last kerb only grass. The plan
   (city/townplan.js) now gives every town an edge; this file builds what the
   plan puts there:

     church(o)       a nave under a pitched roof with lancet windows in real
                     openings, a tower with a louvred belfry and a spire, a
                     porch door up three steps, a walled yard with a gate and
                     graves. Five kinds, by where the town is: a white
                     clapboard church with a spire, a dark timber mountain
                     chapel, an adobe mission with a bell wall, a domed
                     mosque with a minaret, and a fishing town's: low and
                     whitewashed under slate, a squat battlemented tower with
                     a leading light in it for the boats, no spire for the
                     wind, a fish for a weathervane.
     school(o)       a brick schoolhouse: tall sash windows, a porch, a bell
                     cupola, a flagpole, swings and a see-saw in a railed yard
     waterTower(o)   a steel tank on four braced legs with a riser, a catwalk
                     and a ladder, the town's name on the tank
     sheds(o)        the garden sheds at the bottom of the outer lots
     laneEnds(o)     the field gate and fence where a lane out of town stops
     villageGate(o)  the pole gateway a village is entered through
     boma(o)         the pole fence round a village compound

   Every builder works in a local frame (origin on the ground, -z the front)
   through city/outskirts_kit.js's Frame: one merged mesh per material, real
   colliders. Needs CBZ.outskirts and CBZ.airfieldParts.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  function kit() { return CBZ.outskirts && CBZ.airfieldParts ? { O: CBZ.outskirts, K: CBZ.airfieldParts, L: CBZ.outskirts.mats() } : null; }
  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; }
  // the turn that points a builder's front (-z) along the world direction (nx, nz)
  function turnTo(nx, nz) { return Math.atan2(-nx, -nz); }

  // ---- walls as extruded profiles, so an opening is a hole of any shape ----
  // a wall along x at z (thickness T, centred), holes in (x, y)
  function wallX(k, F, key, pts, z, T, holes) {
    const g = k.K.prism(pts, T, holes || null);
    g.translate(0, 0, z - T / 2);
    return F.put(key, g);
  }
  // a wall along z at x: the profile's first coordinate runs along z
  function wallZ(k, F, key, pts, x, T, holes) {
    const g = k.K.prism(pts, T, holes || null);
    g.rotateY(-Math.PI / 2);                 // (p, y, t) -> (-t, y, p)
    g.translate(x + T / 2, 0, 0);
    return F.put(key, g);
  }
  function rectPts(a0, a1, y0, y1) { return [[a0, y0], [a1, y0], [a1, y1], [a0, y1]]; }
  // a lancet: a tall opening with a pointed head
  function lancet(c, y0, w, h, peak) { return [[c - w / 2, y0], [c + w / 2, y0], [c + w / 2, y0 + h], [c, y0 + h + peak], [c - w / 2, y0 + h]]; }
  // a round-headed opening (five segments of arch)
  function arched(c, y0, w, h) {
    const pts = [[c - w / 2, y0], [c + w / 2, y0], [c + w / 2, y0 + h]];
    for (let i = 1; i < 6; i++) { const a = (Math.PI * i) / 6; pts.push([c + Math.cos(a) * w / 2, y0 + h + Math.sin(a) * w / 2]); }
    pts.push([c - w / 2, y0 + h]);
    return pts;
  }
  // a pitched roof over a ridge that runs along z: two slabs and a ridge cap
  function roofZ(F, key, capKey, hw, yEave, yRidge, zc, zlen, over, th) {
    for (const sx of [-1, 1]) {
      const a = [sx * (hw + over), yEave - over * (yRidge - yEave) / hw], b = [0, yRidge];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      F.box(key, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + th / 2 + 0.02, zc, len + 0.08, th, zlen, 0, 0, ang);
    }
    F.box(capKey, 0, yRidge + th + 0.05, zc, 0.36, 0.1, zlen + 0.06);
  }
  // the same over a ridge that runs along x
  function roofX(F, key, capKey, hd, yEave, yRidge, xc, xlen, over, th) {
    for (const sz of [-1, 1]) {
      const a = [sz * (hd + over), yEave - over * (yRidge - yEave) / hd], b = [0, yRidge];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      F.box(key, xc, (a[1] + b[1]) / 2 + th / 2 + 0.02, (a[0] + b[0]) / 2, xlen, th, len + 0.08, 0, ang, 0);
    }
    F.box(capKey, xc, yRidge + th + 0.05, 0, xlen + 0.06, 0.1, 0.36);
  }
  // a pane set back in its opening with glazing bars, on a wall along x
  function paneX(F, c, y0, w, h, z, bars, glassKey, barKey) {
    F.glaze(glassKey, c, y0 + h / 2, z, w, h, 0.03);
    for (let i = 1; i < bars; i++) F.box(barKey, c - w / 2 + (w * i) / bars, y0 + h / 2, z, 0.04, h, 0.06);
    F.box(barKey, c, y0 + h * 0.55, z, w, 0.04, 0.06);
  }
  function paneZ(F, c, y0, w, h, x, bars, glassKey, barKey) {
    F.glaze(glassKey, x, y0 + h / 2, c, 0.03, h, w);
    for (let i = 1; i < bars; i++) F.box(barKey, x, y0 + h / 2, c - w / 2 + (w * i) / bars, 0.06, h, 0.04);
    F.box(barKey, x, y0 + h * 0.55, c, 0.06, 0.04, w);
  }
  // a low wall with a coping from (x0, z0) to (x1, z1), axis-aligned, solid
  function yardWall(F, key, capKey, x0, z0, x1, z1, h, t) {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    if (len < 0.3) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    F.box(key, cx, h / 2, cz, alongX ? len : t, h, alongX ? t : len);
    F.box(capKey, cx, h + 0.04, cz, alongX ? len + 0.06 : t + 0.12, 0.08, alongX ? t + 0.12 : len + 0.06);
    F.solid(Math.min(x0, x1) - (alongX ? 0 : t / 2), Math.max(x0, x1) + (alongX ? 0 : t / 2), Math.min(z0, z1) - (alongX ? t / 2 : 0), Math.max(z0, z1) + (alongX ? t / 2 : 0), 0, h + 0.1);
  }
  // a rail fence (posts and two rails) along an axis-aligned run, solid
  function railFence(F, key, x0, z0, x1, z1, h, gapAt, gapW) {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const n = Math.max(1, Math.round(len / 2.4));
    const at = function (t) { return alongX ? [x0 + (x1 - x0) * t, z0] : [x0, z0 + (z1 - z0) * t]; };
    const runs = [];
    if (gapAt != null) { const g0 = Math.max(0, (gapAt - gapW / 2) / len), g1 = Math.min(1, (gapAt + gapW / 2) / len); if (g0 > 0.02) runs.push([0, g0]); if (g1 < 0.98) runs.push([g1, 1]); }
    else runs.push([0, 1]);
    for (const r of runs) {
      const a = at(r[0]), b = at(r[1]), l = len * (r[1] - r[0]), m = Math.max(1, Math.round(l / (len / n)));
      for (let i = 0; i <= m; i++) { const p = [a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m]; F.box(key, p[0], h / 2, p[1], 0.1, h, 0.1); }
      for (const ry of [h - 0.12, h * 0.48]) F.box(key, (a[0] + b[0]) / 2, ry, (a[1] + b[1]) / 2, alongX ? l : 0.05, 0.09, alongX ? 0.05 : l);
      F.solid(Math.min(a[0], b[0]) - 0.06, Math.max(a[0], b[0]) + 0.06, Math.min(a[1], b[1]) - 0.06, Math.max(a[1], b[1]) + 0.06, 0, h, { noLook: true });       // (posts and rails: seen through)
    }
  }
  // a gravestone: a slab on a base with a rounded, pointed or cross head
  function grave(F, x, z, kind, lean) {
    F.box("stoneDk", x, 0.06, z, 0.62, 0.12, 0.3);
    if (kind === 2) {
      F.box("stone", x, 0.62, z, 0.14, 1.0, 0.12, 0, 0, lean);
      F.box("stone", x, 0.82, z, 0.52, 0.14, 0.12, 0, 0, lean);
    } else {
      F.box("stone", x, 0.45, z, 0.5, 0.66, 0.1, 0, 0, lean);
      if (kind === 1) F.box("stone", x, 0.84, z, 0.36, 0.36, 0.1, 0, 0, lean + Math.PI / 4);
      else { const g = new THREE.CylinderGeometry(0.25, 0.25, 0.1, 10, 1, false, 0, Math.PI); g.rotateX(Math.PI / 2); g.rotateZ(lean - Math.PI / 2 + Math.PI / 2); g.translate(x, 0.78, z); F.put("stone", g); }
    }
  }
  // The two leaves rest against the reveals, outside the walkable opening.
  function openDoor(F, c, z, w, h, y0, leafKey, ironKey) {
    for (const s of [-1, 1]) {
      const px = c + s * (w / 2 - 0.05), lz = z + w / 4 + 0.06;
      F.box(leafKey, px, y0 + h / 2, lz, 0.07, h, w / 2 - 0.02);
      for (const hy of [0.32, h - 0.32]) F.box(ironKey, px - s * 0.045, y0 + hy, lz, 0.02, 0.07, w / 2 - 0.12);
    }
  }
  // WALLS THAT ARE WALLS. A hall was one solid block, doors painted on it, nothing inside (Eli, Dec 23: "a lot of completely
  // fake buildings"). Now four slabs round a room, a gap in the front wall (-z) at cx, a lintel over the gap, a floor to walk on.
  function hall(F, x0, x1, z0, z1, t, y1, cx, gapHalf, headY, floorY, backGap) {
    F.glazedWall(x0, x0 + t, z0, z1, 0, y1); F.glazedWall(x1 - t, x1, z0, z1, 0, y1);
    if (backGap) { F.glazedWall(x0 + t, cx - backGap, z1 - t, z1, 0, y1); F.glazedWall(cx + backGap, x1 - t, z1 - t, z1, 0, y1); F.glazedWall(cx - backGap, cx + backGap, z1 - t, z1, headY, y1); }
    else F.glazedWall(x0 + t, x1 - t, z1 - t, z1, 0, y1);
    F.glazedWall(x0 + t, cx - gapHalf, z0, z0 + t, 0, y1); F.glazedWall(cx + gapHalf, x1 - t, z0, z0 + t, 0, y1);
    F.glazedWall(cx - gapHalf, cx + gapHalf, z0, z0 + t, headY, y1);
    F.plat(x0 + t, x1 - t, z0, z1, floorY);                      // (under the sills as well: a doorway is floor)
  }
  // a pew: seat, back, two ends, and a body that stops a walker (x0..x1 along the row)
  function pew(F, key, x0, x1, z, y) {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    F.box(key, cx, y + 0.45, z, w, 0.07, 0.46); F.box(key, cx, y + 0.82, z + 0.25, w, 0.6, 0.06);
    for (const e of [x0 + 0.04, x1 - 0.04]) F.box(key, e, y + 0.4, z, 0.08, 0.8, 0.5);
    F.solid(x0, x1, z - 0.27, z + 0.3, y, y + 0.9, { noLook: true });
  }

  // ===================================================================
  //  THE CHURCH. o: { root, x, z, y, nx, nz (front faces this way, toward
  //  town), style: "spire" | "chapel" | "mission" | "mosque", name }
  // ===================================================================
  function church(o) {
    const k = kit(); if (!k) return null;
    if (o.style === "mosque") return mosque(k, o);
    if (o.style === "mission") return mission(k, o);
    const L = k.L, chapel = o.style === "chapel", sea = o.style === "harbour";
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, turnTo(o.nx, o.nz));
    const HW = 4.2, T = 0.3, PL = chapel ? 0.9 : 0.5;          // nave half width, wall thickness, plinth
    const Z0 = -5.6, Z1 = 9.0;                                  // nave front and back walls (local z)
    const WH = PL + (chapel ? 3.6 : sea ? 3.3 : 4.8);           // eaves
    const RH = HW * Math.tan(chapel ? 0.95 : sea ? 0.7 : 0.84); // ridge above the eaves
    const TW = 1.9, TZ0 = Z0 - 3.8, TH = chapel ? 12.6 : sea ? 9.6 : 13.2;   // tower half width, its front face, its height
    // ---- plinth and floor
    F.box("stoneDk", 0, PL / 2, (Z0 + Z1) / 2, HW * 2 + 0.3, PL, Z1 - Z0 + 0.3);
    F.box("stoneDk", 0, PL / 2, (TZ0 + Z0) / 2, TW * 2 + 0.3, PL, Z0 - TZ0 + 0.3);
    // ---- nave side walls: four lancets a side in real openings
    const winZ = [-3.4, 0.0, 3.4, 6.8], LW = 0.95, LH = chapel ? 1.5 : sea ? 1.3 : 2.3, LY = PL + (chapel ? 0.65 : sea ? 1.0 : 1.08);
    for (const sx of [-1, 1]) {
      wallZ(k, F, "wall", rectPts(Z0, Z1, PL, WH), sx * (HW - T / 2), T, winZ.map(function (z) { return lancet(z, LY, LW, LH, 0.55); }));
      for (const z of winZ) {
        paneZ(F, z, LY, LW, LH + 0.5, sx * (HW - T / 2), 2, "stained", "lead");
        F.box("trim", sx * (HW + 0.06), LY - 0.07, z, 0.3, 0.1, LW + 0.3);                 // the sill
      }
      F.box("trim", sx * (HW + 0.02), WH - 0.12, (Z0 + Z1) / 2, 0.12, 0.24, Z1 - Z0);      // eaves board
      for (const z of [Z0 + 0.1, Z1 - 0.1]) F.box("trim", sx * (HW + 0.03), (PL + WH) / 2, z, 0.14, WH - PL, 0.2);   // corner boards
    }
    // ---- gable walls: the back one has a round window
    const gable = [[-HW, PL], [HW, PL], [HW, WH], [0, WH + RH], [-HW, WH]];
    const roseY = WH + 1.12, rose = []; for (let i = 0; i < 12; i++) { const a = (Math.PI * 2 * i) / 12; rose.push([Math.cos(a) * 0.8, roseY + Math.sin(a) * 0.8]); }
    wallX(k, F, "wall", gable, Z0 + T / 2, T, [rectPts(-0.8, 0.8, PL + 0.04, PL + 2.5)]);                  // (the way from the porch into the nave)
    wallX(k, F, "wall", gable, Z1 - T / 2, T, [rose]);
    F.glaze("stained", 0, roseY, Z1 - T / 2, 1.6, 1.6, 0.03);
    F.box("lead", 0, roseY, Z1 - T / 2, 1.6, 0.05, 0.06); F.box("lead", 0, roseY, Z1 - T / 2, 0.05, 1.6, 0.06);
    roofZ(F, "roof", "roofDk", HW, WH, WH + RH, (Z0 + Z1) / 2, Z1 - Z0 + 0.7, 0.45, 0.14);
    // barge boards up the back gable
    for (const sx of [-1, 1]) {
      const len = Math.hypot(HW + 0.45, RH + 0.4);
      F.box("trim", sx * (HW + 0.45) / 2, WH + RH / 2 - 0.12, Z1 + 0.36, len, 0.2, 0.06, 0, 0, sx * -Math.atan2(RH, HW));
    }
    // the nave: walls, the way in from the tower, a floor at the plinth's top, the roof's body over one's head, pews, an altar
    hall(F, -HW, HW, Z0, Z1, T, WH + RH, 0, 0.8, PL + 2.5, PL);
    // The attic follows the eaves. Leave the central gable clear below
    // the ridge, including the round rose above the altar.
    for (const sx of [-1,1]) {
      const a = sx < 0 ? -HW : 1.1;
      F.solid(a, a+HW-1.1, Z0, Z1, WH, WH+RH);
    }
    F.solid(-1.1,1.1,Z0,Z1,roseY+.84,WH+RH);
    F.solid(-HW - 0.15, -HW, Z0 - 0.15, Z1 + 0.15, 0, PL, { noLook: true }); F.solid(HW, HW + 0.15, Z0 - 0.15, Z1 + 0.15, 0, PL, { noLook: true });
    for (const sx of [-1, 1]) for (let r = 0; r < 6; r++) pew(F, "wood", sx > 0 ? 0.75 : -2.7, sx > 0 ? 2.7 : -0.75, Z0 + 1.6 + r * 1.7, PL);
    F.box("stone", 0, PL + 0.45, Z1 - 1.3, 2.4, 0.9, 0.9); F.box("stoneDk", 0, PL + 0.95, Z1 - 1.3, 2.6, 0.1, 1.1); F.solid(-1.3, 1.3, Z1 - 1.85, Z1 - 0.75, PL, PL + 1.0);
    F.box("bell", 0, PL + 2.9, Z1 - T - 0.04, 0.12, 1.2, 0.05); F.box("bell", 0, PL + 3.2, Z1 - T - 0.04, 0.7, 0.12, 0.05);               // (the cross over it)
    F.box("wood", -2.4, PL + 0.55, Z1 - 2.2, 0.5, 1.1, 0.4); F.solid(-2.65, -2.15, Z1 - 2.4, Z1 - 2.0, PL, PL + 1.1, { noLook: true });   // (the lectern)
    // ---- the tower: four walls with their openings, a string course, the belfry
    const BY = TH - 2.7;                                          // belfry sill
    const belf = function (c) { return lancet(c, BY, 1.1, 1.5, 0.6); };
    const DW = 1.7, DH = 2.5;
    wallX(k, F, "wall", rectPts(-TW, TW, PL, TH), TZ0 + T / 2, T, [lancet(0, PL + 0.04, DW, DH - 0.54, 0.8), lancet(0, PL + (sea ? 4.0 : 5.7), 0.6, sea ? 0.9 : 1.4, 0.4), belf(0)]);
    wallX(k, F, "wall", rectPts(-TW, TW, WH, TH), Z0 + T / 2 + 0.01, T, [belf(0)]);
    for (const sx of [-1, 1]) wallZ(k, F, "wall", rectPts(TZ0, Z0, PL, TH), sx * (TW - T / 2), T, [lancet((TZ0 + Z0) / 2, PL + 2.2, 0.6, 1.5, 0.4), belf((TZ0 + Z0) / 2)]);
    for (const sx of [-1, 1]) paneZ(F, (TZ0 + Z0) / 2, PL + 2.2, 0.6, 1.9, sx * (TW - T / 2), 1, "stained", "lead");
    paneX(F, 0, PL + (sea ? 4.0 : 5.7), 0.6, sea ? 1.3 : 1.8, TZ0 + T / 2, 1, "stained", "lead");
    for (const yy of [WH + 0.4, BY - 0.35]) {
      F.box("trim", 0, yy, TZ0 - 0.04, TW * 2 + 0.2, 0.16, 0.12); if (yy > WH + RH) F.box("trim", 0, yy, Z0 + T + 0.04, TW * 2 + 0.2, 0.16, 0.12);
      for (const sx of [-1, 1]) F.box("trim", sx * (TW + 0.04), yy, (TZ0 + Z0) / 2, 0.12, 0.16, Z0 - TZ0 + 0.2);
    }
    // louvres in the four belfry openings, and the bell behind them
    for (let i = 0; i < 6; i++) {
      const ly = BY + 0.15 + i * 0.28;
      F.box("louvre", 0, ly, TZ0 + T / 2, 1.08, 0.04, 0.3, 0, 0.6, 0);
      F.box("louvre", 0, ly, Z0 + T / 2, 1.08, 0.04, 0.3, 0, -0.6, 0);
      for (const sx of [-1, 1]) F.box("louvre", sx * (TW - T / 2), ly, (TZ0 + Z0) / 2, 0.3, 0.04, 1.08, 0, 0, sx * -0.6);
    }
    F.cyl("bell", 0, BY + 0.75, (TZ0 + Z0) / 2, 0.22, 0.5, 0.7, 12);
    F.box("iron", 0, BY + 1.3, (TZ0 + Z0) / 2, 0.1, 0.1, 2 * TW - 0.6);
    // cornice and spire
    F.box("trim", 0, TH + 0.1, (TZ0 + Z0) / 2, TW * 2 + 0.5, 0.2, Z0 - TZ0 + 0.5);
    if (sea) {
      // battlements round a flat leaded roof, and on it the leading light: a
      // glazed lantern on a stone drum under a lead cap, the mark the boats
      // steer in by, with a fish for a vane
      const zc = (TZ0 + Z0) / 2, hz = (Z0 - TZ0) / 2, y = TH + 0.2;
      F.box("roofDk", 0, y + 0.03, zc, TW * 2 + 0.1, 0.06, hz * 2 + 0.1);
      for (const e of [-1, 1]) {
        F.box("wall", 0, y + 0.2, zc + e * (hz + 0.05), TW * 2 + 0.4, 0.4, 0.3); F.box("wall", e * (TW + 0.05), y + 0.2, zc, 0.3, 0.4, hz * 2 - 0.2);
        for (let i = -1.5; i <= 1.5; i++) { F.box("wall", i * (TW * 2 + 0.1) / 3.4, y + 0.62, zc + e * (hz + 0.05), 0.6, 0.46, 0.3); F.box("trim", i * (TW * 2 + 0.1) / 3.4, y + 0.88, zc + e * (hz + 0.05), 0.68, 0.07, 0.38); }
        for (let i = -0.5; i <= 0.5; i++) { F.box("wall", e * (TW + 0.05), y + 0.62, zc + i * hz * 0.95, 0.3, 0.46, 0.6); F.box("trim", e * (TW + 0.05), y + 0.88, zc + i * hz * 0.95, 0.38, 0.07, 0.68); }
      }
      F.cyl("wall", 0, y + 0.5, zc, 0.85, 0.95, 1.0, 12); F.cyl("trim", 0, y + 1.04, zc, 1.0, 1.0, 0.1, 12);
      F.cyl("light", 0, y + 1.65, zc, 0.55, 0.55, 1.1, 10);
      for (let i = 0; i < 6; i++) { const q = i * Math.PI / 3; F.box("iron", Math.cos(q) * 0.66, y + 1.65, zc + Math.sin(q) * 0.66, 0.06, 1.15, 0.06); }
      F.cyl("roof", 0, y + 2.6, zc, 0.08, 0.95, 0.8, 12); F.cyl("iron", 0, y + 3.4, zc, 0.03, 0.03, 0.9, 6);
      { const g = k.K.prism([[-0.55, 0.16], [-0.4, 0], [-0.55, -0.16], [-0.25, -0.05], [0.1, -0.15], [0.42, 0], [0.1, 0.15], [-0.25, 0.05]], 0.03); g.translate(0, y + 3.75, zc); F.put("bell", g); }
    } else {
      const SH = chapel ? 7.5 : 6.8;
      { const g = new THREE.CylinderGeometry(0.02, (TW + 0.2) * Math.SQRT2, SH, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, TH + 0.2 + SH / 2, (TZ0 + Z0) / 2); F.put("roof", g); }
      F.cyl("iron", 0, TH + SH + 0.45, (TZ0 + Z0) / 2, 0.035, 0.035, 0.9, 6);
      F.box("iron", 0, TH + SH + 0.62, (TZ0 + Z0) / 2, 0.5, 0.06, 0.06);
    }
    // the tower's foot is the porch: walls, the door's gap under its lintel, a ceiling a man's height and a half up, solid above that
    hall(F, -TW, TW, TZ0, Z0, T, TH, 0, DW / 2, PL + 2.2, PL, 0.8);
    F.solid(-TW, TW, TZ0, Z0, BY, TH);
    F.box("wall", 0, PL + 3.5, (TZ0 + Z0) / 2, TW * 2 - T * 2, 0.16, Z0 - TZ0 - T);
    F.solid(-TW - 0.15, -DW / 2 - 0.5, TZ0 - 0.15, TZ0, 0, PL, { noLook: true }); F.solid(DW / 2 + 0.5, TW + 0.15, TZ0 - 0.15, TZ0, 0, PL, { noLook: true });
    // ---- the door: a pointed head, two plank leaves thrown back against the reveals, three steps
    openDoor(F, 0, TZ0 + T - 0.06, DW, DH - 0.5, PL, "door", "iron");
    { const g = k.K.prism([[-DW / 2, PL + DH - 0.5], [DW / 2, PL + DH - 0.5], [0, PL + DH + 0.3]], 0.07); g.translate(0, 0, TZ0 + T - 0.1); F.put("door", g); }
    for (let s = 0; s < 3; s++) {
      const top = PL - (s * PL) / 3, dz = 0.34 * (s + 1);
      // (the top step ends at the plinth, which stands 0.15 out and is as high)
      const d = s ? 0.34 : 0.19;
      F.box("stone", 0, top / 2, TZ0 - dz + d / 2, DW + 1.0, top, d);
      F.plat(-DW / 2 - 0.5, DW / 2 + 0.5, TZ0 - dz, TZ0 - dz + 0.34, top);
    }
    // ---- the chancel: a lower gabled end
    const CW = 2.7, CZ1 = Z1 + 2.6, CH = Math.max(WH - 1.2, LY + 2.05), CR = Math.min(CW * .58, roseY - 1.1 - CH);
    for (const sx of [-1, 1]) wallZ(k, F, "wall", rectPts(Z1, CZ1, PL, CH), sx * (CW - T / 2), T, [lancet((Z1 + CZ1) / 2, LY, 0.6, 1.4, 0.4)]);
    for (const sx of [-1, 1]) paneZ(F, (Z1 + CZ1) / 2, LY, 0.6, 1.8, sx * (CW - T / 2), 1, "stained", "lead");
    wallX(k, F, "wall", [[-CW, PL], [CW, PL], [CW, CH], [0, CH + CR], [-CW, CH]], CZ1 - T / 2, T, null);
    F.box("stoneDk", 0, PL / 2, (Z1 + CZ1) / 2, CW * 2 + 0.3, PL, CZ1 - Z1 + 0.3);
    roofZ(F, "roof", "roofDk", CW, CH, CH + CR, (Z1 + CZ1) / 2 + 0.1, CZ1 - Z1 + 0.5, 0.35, 0.12);
    hall(F, -CW, CW, Z1, CZ1, T, CH, 0, 0, CH, PL);
    F.solid(-CW, CW, Z1, CZ1, CH, CH + CR);
    // ---- the yard: a stone wall on three sides, gate piers on the path, graves
    const YX = (o.w || 18) / 2 - 0.4, YZ0 = -(o.d || 30) / 2 + 0.3, YZ1 = (o.d || 30) / 2 - 0.4;
    yardWall(F, "stone", "stoneDk", -YX, YZ0, -1.5, YZ0, 0.9, 0.35);
    yardWall(F, "stone", "stoneDk", 1.5, YZ0, YX, YZ0, 0.9, 0.35);
    for (const sx of [-1, 1]) {
      yardWall(F, "stone", "stoneDk", sx * YX, YZ0, sx * YX, YZ1, 0.9, 0.35);
      F.box("stone", sx * 1.5, 0.7, YZ0, 0.5, 1.4, 0.5); F.box("stoneDk", sx * 1.5, 1.46, YZ0, 0.62, 0.12, 0.62);
      F.solid(sx * 1.5 - 0.28, sx * 1.5 + 0.28, YZ0 - 0.28, YZ0 + 0.28, 0, 1.5);
      // an iron gate leaf, standing open
      F.box("iron", sx * 1.28, 0.65, YZ0 + 0.62, 0.04, 1.1, 1.2);
      for (let b = 0; b < 6; b++) F.box("iron", sx * 1.28, 0.62, YZ0 + 0.12 + b * 0.2, 0.025, 1.0, 0.025);
    }
    F.box("gravel", 0, 0.03, (YZ0 + TZ0 - 1.0) / 2, 2.2, 0.04, TZ0 - 1.0 - YZ0);            // the path
    for (let i = 0; i < 9; i++) {
      const sx = i % 2 ? 1 : -1, gx = sx * (HW + 1.6 + 1.3 * h01(o.x + i, o.z, 51)), gz = Z0 + 1.5 + i * 1.5 + h01(o.x, o.z + i, 53);
      if (Math.abs(gx) > YX - 0.6 || gz > YZ1 - 0.6) continue;
      grave(F, gx, gz, i % 3, (h01(o.x + i, o.z - i, 57) - 0.5) * 0.12);
    }
    // the notice board by the gate
    for (const sx of [-1, 1]) F.box("wood", 3.6 + sx * 0.55, 0.85, YZ0 + 1.1, 0.09, 1.7, 0.09);
    F.box("wood", 3.6, 1.25, YZ0 + 1.1, 1.2, 0.8, 0.06);
    F.box("roofDk", 3.6, 1.75, YZ0 + 1.1, 1.4, 0.06, 0.3);
    const mats = chapel
      ? { wall: L.wood(0x5d4630), trim: L.wood(0x3f2f20), roof: L.paint(0x4d535a), roofDk: L.paint(0x3a3f45), stone: L.conc(0x8d8a84), stoneDk: L.conc(0x74716b),
          stained: L.paint(0x2c4a63), lead: L.paint(0x23262a), louvre: L.wood(0x3f2f20), bell: L.paint(0x8a6a2c), iron: L.paint(0x26272a), door: L.wood(0x7a2f22), gravel: L.paint(0x8a8378), wood: L.wood(0x6b5238) }
      : { wall: L.paint(0xe6e1d4), trim: L.paint(0xf1ede2), roof: L.paint(0x45413d), roofDk: L.paint(0x34312e), stone: L.conc(0x9a958b), stoneDk: L.conc(0x7c786f),
          stained: L.paint(0x2f4f6e), lead: L.paint(0x23262a), louvre: L.paint(0x5b5f58), bell: L.paint(0x8a6a2c), iron: L.paint(0x26272a), door: L.wood(0x6b2a22), gravel: L.paint(0x8a8378), wood: L.wood(0x6b5238) };
    if (o.style === "brick") Object.assign(mats, { wall: L.paint(0x9c5238), trim: L.paint(0xe2d8c0), roof: L.paint(0x3d6b52), roofDk: L.paint(0x2e5340), door: L.wood(0x5a3a22), louvre: L.paint(0x5a4a3a) });      // red brick under a painted tin roof
    if (sea) Object.assign(mats, { wall: L.paint(0xe8e6de), trim: L.paint(0x8fa3a8), roof: L.paint(0x4f5b66), roofDk: L.paint(0x3c464f), door: L.wood(0x2b5170), louvre: L.paint(0x3f5664), wood: L.wood(0x6f7a7c), light: L.glow(0xffe6b0, 0.75) });
    const grp = F.finish(mats, { gravel: false });
    grp.name = "town-church";
    return { group: grp, frame: F, door: F.wp(0, 0, TZ0 - 1.4) };
  }

  // an adobe mission: thick tan walls, a low tiled roof, the front wall
  // carried up as a bell gable with two bells in its arches
  function mission(k, o) {
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, turnTo(o.nx, o.nz));
    const HW = 4.4, T = 0.55, Z0 = -8, Z1 = 8, WH = 5.0, RH = HW * Math.tan(0.36);
    F.box("adobeDk", 0, 0.2, 0, HW * 2 + 0.5, 0.4, Z1 - Z0 + 0.5);
    const winZ = [-4.2, 0, 4.2];
    for (const sx of [-1, 1]) {
      wallZ(k, F, "adobe", rectPts(Z0, Z1, 0.4, WH), sx * (HW - T / 2), T, winZ.map(function (z) { return arched(z, 1.40, 0.9, 1.65); }));
      for (const z of winZ) { paneZ(F, z, 1.40, 0.9, 2.1, sx * (HW - T / 2), 1, "stained", "lead"); F.box("wood", sx * (HW + 0.05), 1.34, z, 0.35, 0.1, 1.0); }
      // the roof beams run through the wall and show their ends
      for (let z = Z0 + 1.2; z < Z1; z += 1.6) F.cyl("wood", sx * (HW + 0.25), WH - 0.45, z, 0.11, 0.11, 0.6, 8, 0, Math.PI / 2);
      // a buttress at each corner
      for (const z of [Z0 + 0.6, Z1 - 0.6]) { const g = k.K.prism([[0, 0], [1.3, 0], [0.25, 3.4], [0, 3.4]], 1.0); if (sx < 0) g.rotateY(Math.PI); g.translate(sx * HW, 0, z + (sx < 0 ? 0.5 : -0.5)); F.put("adobe", g); }
    }
    // the front: a door in a deep round-headed opening, the wall stepped up as a bell gable
    const TOP = WH + RH + 3.0;
    const front = [[-HW, 0.4], [HW, 0.4], [HW, WH + 0.3], [2.6, WH + 0.3], [2.6, TOP - 1.0], [1.3, TOP - 1.0], [1.3, TOP], [-1.3, TOP], [-1.3, TOP - 1.0], [-2.6, TOP - 1.0], [-2.6, WH + 0.3], [-HW, WH + 0.3]];
    wallX(k, F, "adobe", front, Z0 + T / 2, T, [arched(0, 0.44, 1.8, 1.96), arched(-1.2, WH + RH + 0.2, 0.9, 0.9), arched(1.2, WH + RH + 0.2, 0.9, 0.9), arched(0, 3.9, 0.7, 0.7)]);
    for (const bx of [-1.2, 1.2]) { F.cyl("bell", bx, WH + RH + 0.8, Z0 + T / 2, 0.14, 0.33, 0.5, 10); F.box("wood", bx, WH + RH + 1.3, Z0 + T / 2, 0.9, 0.1, 0.12); }
    F.glaze("stained", 0, 4.4, Z0 + T / 2, 0.7, 1.05, 0.03);
    F.box("wood", 0, TOP + 0.6, Z0 + T / 2, 0.12, 1.2, 0.12); F.box("wood", 0, TOP + 0.85, Z0 + T / 2, 0.7, 0.12, 0.12);
    openDoor(F, 0, Z0 + T - 0.08, 1.8, 2.0, 0.4, "door", "iron");
    { const pts = [[-0.9, 2.4]]; for (let i = 0; i <= 6; i++) { const a = Math.PI - (Math.PI * i) / 6; pts.push([Math.cos(a) * 0.9, 2.4 + Math.sin(a) * 0.9]); } const g = k.K.prism(pts, 0.07); g.translate(0, 0, Z0 + T - 0.12); F.put("door", g); }
    for (let s = 0; s < 2; s++) { F.box("adobeDk", 0, 0.1 + s * 0.1, Z0 - 0.3 - (1 - s) * 0.35, 2.8, 0.2 + s * 0.2, 0.35); F.plat(-1.4, 1.4, Z0 - 0.65 + s * 0.35, Z0 - 0.3 + s * 0.35, 0.2 + s * 0.2); }
    wallX(k, F, "adobe", [[-HW, 0.4], [HW, 0.4], [HW, WH], [0, WH + RH], [-HW, WH]], Z1 - T / 2, T, null);
    roofZ(F, "tile", "tileDk", HW, WH, WH + RH, 0.3, Z1 - Z0 - 0.2, 0.5, 0.16);
    for (let z = Z0 + 1.0; z < Z1; z += 0.9) for (const sx of [-1, 1]) F.box("tileDk", sx * (HW + 0.5) / 2, WH + RH / 2 + 0.14, z, Math.hypot(HW + 0.5, RH), 0.05, 0.08, 0, 0, sx * -Math.atan2(RH, HW + 0.5));
    // the nave: four walls, the doorway under its lintel, a floor, the roof's body overhead, pews and an altar
    hall(F, -HW, HW, Z0, Z1, T, WH + RH, 0, 0.9, 2.3, 0.4);
    F.solid(-HW, HW, Z0, Z1, WH, WH + RH);
    for (const sx of [-1, 1]) for (let r = 0; r < 6; r++) pew(F, "wood", sx > 0 ? 0.8 : -2.7, sx > 0 ? 2.7 : -0.8, Z0 + 2.4 + r * 1.6, 0.4);
    F.box("adobeDk", 0, 0.85, Z1 - 1.4, 2.4, 0.9, 0.9); F.box("wood", 0, 1.35, Z1 - 1.4, 2.6, 0.1, 1.1); F.solid(-1.3, 1.3, Z1 - 1.95, Z1 - 0.85, 0.4, 1.4);
    F.box("wood", 0, 3.2, Z1 - T - 0.04, 0.12, 1.5, 0.05); F.box("wood", 0, 3.5, Z1 - T - 0.04, 0.8, 0.12, 0.05);                          // (the cross over it)
    // the walled forecourt, a well-worn path, a few wooden crosses
    const YX = (o.w || 18) / 2 - 0.4, YZ0 = -(o.d || 30) / 2 + 0.3;
    yardWall(F, "adobe", "adobeDk", -YX, YZ0, -1.6, YZ0, 1.1, 0.45);
    yardWall(F, "adobe", "adobeDk", 1.6, YZ0, YX, YZ0, 1.1, 0.45);
    for (const sx of [-1, 1]) yardWall(F, "adobe", "adobeDk", sx * YX, YZ0, sx * YX, Z0 + 2, 1.1, 0.45);
    F.box("gravel", 0, 0.03, (YZ0 + Z0 - 0.7) / 2, 2.6, 0.04, Z0 - 0.7 - YZ0);
    for (let i = 0; i < 6; i++) {
      const gx = (i % 2 ? 1 : -1) * (HW + 1.8 + h01(o.x + i, o.z, 61)), gz = Z0 + 3 + i * 2.1;
      if (Math.abs(gx) > YX + 2) continue;
      F.box("wood", gx, 0.55, gz, 0.1, 1.1, 0.08, 0, 0, (h01(o.x, o.z + i, 63) - 0.5) * 0.2); F.box("wood", gx, 0.8, gz, 0.6, 0.1, 0.08);
    }
    const mats = { adobe: L.plaster(0xc2a078), adobeDk: L.plaster(0x9f8260), tile: L.corr(0x8f4a30), tileDk: L.paint(0x6f3822), stained: L.paint(0x2f4f6e), lead: L.paint(0x23262a),
      wood: L.wood(0x5d4630), bell: L.paint(0x8a6a2c), iron: L.paint(0x26272a), door: L.wood(0x4f3a26), gravel: L.paint(0xa8946e) };
    const grp = F.finish(mats, { gravel: false });
    grp.name = "town-church";
    return { group: grp, frame: F, door: F.wp(0, 0, Z0 - 1.6) };
  }

  // a mud-brick mosque: a square prayer hall under a dome, a round minaret
  // with a gallery, a pointed door, a fountain in the walled court
  function mosque(k, o) {
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, turnTo(o.nx, o.nz));
    const HW = 5.2, T = 0.5, Z0 = -2, Z1 = Z0 + HW * 2, WH = 5.4, CZ = (Z0 + Z1) / 2;
    F.box("adobeDk", 0, 0.2, CZ, HW * 2 + 0.5, 0.4, HW * 2 + 0.5);
    const win = [-2.6, 2.6];
    wallX(k, F, "adobe", rectPts(-HW, HW, 0.4, WH), Z0 + T / 2, T, [lancet(0, 0.44, 1.7, 2.06, 0.9)].concat(win.map(function (x) { return lancet(x, 1.4, 0.9, 1.9, 0.45); })));
    wallX(k, F, "adobe", rectPts(-HW, HW, 0.4, WH), Z1 - T / 2, T, win.map(function (x) { return lancet(x, 1.4, 0.9, 1.9, 0.45); }));
    for (const x of win) { paneX(F, x, 1.4, 0.9, 2.3, Z0 + T / 2, 1, "stained", "lead"); paneX(F, x, 1.4, 0.9, 2.3, Z1 - T / 2, 1, "stained", "lead"); }
    for (const sx of [-1, 1]) {
      wallZ(k, F, "adobe", rectPts(Z0, Z1, 0.4, WH), sx * (HW - T / 2), T, [CZ - 2.6, CZ + 2.6].map(function (z) { return lancet(z, 1.4, 0.9, 1.9, 0.45); }));
      for (const z of [CZ - 2.6, CZ + 2.6]) paneZ(F, z, 1.4, 0.9, 2.3, sx * (HW - T / 2), 1, "stained", "lead");
    }
    // the flat roof behind a parapet with a notched top, the drum and the dome
    F.box("adobeDk", 0, WH - 0.15, CZ, HW * 2 - 0.2, 0.3, HW * 2 - 0.2);
    for (const s of [-1, 1]) {
      F.box("adobe", 0, WH + 0.35, CZ + s * (HW - 0.2), HW * 2, 0.7, 0.4); F.box("adobe", s * (HW - 0.2), WH + 0.35, CZ, 0.4, 0.7, HW * 2);
      for (let i = -4; i <= 4; i++) { F.box("adobe", i * 1.1, WH + 0.88, CZ + s * (HW - 0.2), 0.5, 0.36, 0.4); F.box("adobe", s * (HW - 0.2), WH + 0.88, CZ + i * 1.1, 0.4, 0.36, 0.5); }
    }
    F.cyl("adobe", 0, WH + 0.82, CZ, 3.3, 3.4, 1.66, 8);
    { const g = new THREE.SphereGeometry(3.2, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 1.08, 1); g.translate(0, WH + 1.65, CZ); F.put("dome", g); }
    F.cyl("brass", 0, WH + 5.45, CZ, 0.05, 0.05, 0.9, 6); F.cyl("brass", 0, WH + 5.35, CZ, 0.16, 0.16, 0.16, 8);
    hall(F, -HW, HW, Z0, Z1, T, WH, 0, 0.85, 2.5, 0.4);
    F.solid(-HW, HW, Z0, Z1, WH - 0.3, WH + 1.2);
    // Leave an aisle from the court to the far wall, with rugs to each side.
    for (const side of [-1,1]) for (let i=0; i<4; i++) {
      const z = Z0 + 1.65 + i * 2.25;
      F.box("door", side * 2.65, .412, z, 3.4, .024, 1.78);
      for (const h of [-.76,.76]) F.box("brass", side * 2.65, .426, z+h, 3.2, .004, .045);
    }
    openDoor(F, 0, Z0 + T - 0.08, 1.7, 2.1, 0.4, "door", "iron");
    { const g = k.K.prism([[-0.85, 2.5], [0.85, 2.5], [0, 3.4]], 0.07); g.translate(0, 0, Z0 + T - 0.12); F.put("door", g); }
    for (let s = 0; s < 2; s++) { F.box("adobeDk", 0, 0.1 + s * 0.1, Z0 - 0.3 - (1 - s) * 0.35, 2.8, 0.2 + s * 0.2, 0.35); F.plat(-1.4, 1.4, Z0 - 0.65 + s * 0.35, Z0 - 0.3 + s * 0.35, 0.2 + s * 0.2); }
    // the minaret at the front corner: a square foot, a tapering round shaft,
    // the gallery on its brackets, the lantern and its cap
    const MX = -HW - 1.6, MZ = Z0 + 1.2, MH = 14;
    F.box("adobe", MX, 1.6, MZ, 2.4, 3.2, 2.4);
    F.box("adobeDk", MX, 3.26, MZ, 2.56, 0.14, 2.56);
    if (CBZ.civicShapes) F.put("adobe", CBZ.civicShapes.hipped(2.4, 2.4, 1.56, 1.56, 3.32, 4.4).translate(MX, 0, MZ));      // (the square draws in to the round by a slope, not a step)
    F.cyl("adobe", MX, 3.2 + (MH - 3.2) / 2, MZ, 0.85, 1.1, MH - 3.2, 14);
    F.cyl("adobeDk", MX, MH + 0.1, MZ, 1.6, 1.15, 0.3, 14);
    for (let i = 0; i < 12; i++) { const a = (Math.PI * 2 * i) / 12; F.box("wood", MX + Math.cos(a) * 1.5, MH + 0.75, MZ + Math.sin(a) * 1.5, 0.07, 1.0, 0.07); }
    { const g = new THREE.TorusGeometry(1.5, 0.04, 5, 16); g.rotateX(Math.PI / 2); g.translate(MX, MH + 1.25, MZ); F.put("wood", g); }
    F.cyl("adobe", MX, MH + 1.5, MZ, 0.6, 0.7, 2.6, 12);
    { const g = new THREE.SphereGeometry(0.72, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, 1.3, 1); g.translate(MX, MH + 2.8, MZ); F.put("dome", g); }
    F.cyl("brass", MX, MH + 4.0, MZ, 0.04, 0.04, 0.7, 6);
    F.solid(MX - 1.2, MX + 1.2, MZ - 1.2, MZ + 1.2, 0, MH);
    // the court: a wall, the ablution fountain
    const YX = (o.w || 18) / 2 - 0.4, YZ0 = -(o.d || 30) / 2 + 0.3;
    yardWall(F, "adobe", "adobeDk", -YX, YZ0, -1.6, YZ0, 1.3, 0.45);
    yardWall(F, "adobe", "adobeDk", 1.6, YZ0, YX, YZ0, 1.3, 0.45);
    for (const sx of [-1, 1]) yardWall(F, "adobe", "adobeDk", sx * YX, YZ0, sx * YX, Z0 + 3, 1.3, 0.45);
    F.box("gravel", 0, 0.03, (YZ0 + Z0 - 0.7) / 2, 2.6, 0.04, Z0 - 0.7 - YZ0);
    const FX = 4.6, FZ = (YZ0 + Z0) / 2;
    F.cyl("adobeDk", FX, 0.35, FZ, 1.2, 1.25, 0.7, 14); F.cyl("water", FX, 0.66, FZ, 1.0, 1.0, 0.04, 14); F.cyl("adobeDk", FX, 0.7, FZ, 0.14, 0.2, 1.1, 8);
    F.solid(FX - 1.2, FX + 1.2, FZ - 1.2, FZ + 1.2, 0, 0.75);
    const mats = { adobe: L.plaster(0xb8946a), adobeDk: L.plaster(0x957650), dome: L.plaster(0xd9d2bf), stained: L.paint(0x2c5a55), lead: L.paint(0x23262a),
      wood: L.wood(0x5d4630), brass: L.paint(0xa8873a), iron: L.paint(0x26272a), door: L.wood(0x3f5a4a), gravel: L.paint(0xa08a66), water: L.paint(0x2f5560) };
    const grp = F.finish(mats, { gravel: false, water: false });
    grp.name = "town-church";
    return { group: grp, frame: F, door: F.wp(0, 0, Z0 - 1.6) };
  }

  // ===================================================================
  //  THE SCHOOL. o: { root, x, z, y, nx, nz, w, d (the site), wall, roof }
  // ===================================================================
  function school(o) {
    const k = kit(); if (!k) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, turnTo(o.nx, o.nz));
    const HW = 7.5, HD = 4.4, T = 0.3, PL = 0.45, WH = PL + 4.0, RH = HD * Math.tan(0.6);
    const ZB = 3.0;                                    // the building's centre, back of the site's middle
    const z0 = ZB - HD, z1 = ZB + HD;
    F.box("conc", 0, PL / 2, ZB, HW * 2 + 0.3, PL, HD * 2 + 0.3);
    // front: the door in the middle, two tall sash windows either side
    const fw = [-5.3, -2.9, 2.9, 5.3], WW = 1.3, WY = PL + 1.0, WHt = 2.2;
    wallX(k, F, "brick", rectPts(-HW, HW, PL, WH), z0 + T / 2, T, [rectPts(-0.75, 0.75, PL + 0.04, PL + 2.9)].concat(fw.map(function (x) { return rectPts(x - WW / 2, x + WW / 2, WY, WY + WHt); })));
    wallX(k, F, "brick", rectPts(-HW, HW, PL, WH), z1 - T / 2, T, [-5.3, -3.05, 3.05, 5.3].map(function (x) { return rectPts(x - WW / 2, x + WW / 2, WY, WY + WHt); }));
    for (const x of fw) { paneX(F, x, WY, WW, WHt, z0 + T / 2, 2, "glass", "white"); F.box("white", x, WY - 0.06, z0 - 0.04, WW + 0.3, 0.1, 0.24); F.box("white", x, WY + WHt + 0.08, z0 + 0.02, WW + 0.2, 0.14, 0.1); }
    for (const x of [-5.3, -3.05, 3.05, 5.3]) { paneX(F, x, WY, WW, WHt, z1 - T / 2, 2, "glass", "white"); F.box("white", x, WY - 0.06, z1 + 0.04, WW + 0.3, 0.1, 0.24); }
    // the gable ends, a round vent in each
    const gab = [[z0, PL], [z1, PL], [z1, WH], [ZB, WH + RH], [z0, WH]];
    const vent = []; for (let i = 0; i < 10; i++) { const a = (Math.PI * 2 * i) / 10; vent.push([ZB + Math.cos(a) * 0.45, WH + 0.5 + Math.sin(a) * 0.45]); }
    for (const sx of [-1, 1]) {
      wallZ(k, F, "brick", gab, sx * (HW - T / 2), T, [vent, rectPts(ZB - WW / 2, ZB + WW / 2, WY, WY + WHt)]);
      paneZ(F, ZB, WY, WW, WHt, sx * (HW - T / 2), 2, "glass", "white");
      for (let i = 0; i < 4; i++) F.box("white", sx * (HW - T / 2), WH + 0.2 + i * 0.2, ZB, 0.06, 0.04, 0.8);
      F.box("white", sx * (HW + 0.05), WY - 0.06, ZB, 0.24, 0.1, WW + 0.3);
    }
    // the roof (ridge along x), in the frame's own z about the building's centre
    for (const sz of [-1, 1]) {
      const a = [sz * (HD + 0.5), WH - 0.5 * RH / HD], b = [0, WH + RH];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      F.box("roof", 0, (a[1] + b[1]) / 2 + 0.09, ZB + (a[0] + b[0]) / 2, HW * 2 + 0.8, 0.14, len + 0.08, 0, ang, 0);
    }
    F.box("roofDk", 0, WH + RH + 0.2, ZB, HW * 2 + 0.86, 0.1, 0.36);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const len = Math.hypot(HD + 0.5, RH + 0.3);
      F.box("white", sx * (HW + 0.4), WH + RH / 2 - 0.12, ZB + sz * (HD + 0.5) / 2, 0.06, 0.2, len, 0, sz * Math.atan2(RH, HD + 0.5), 0);
    }
    F.box("brick", 4.6, WH + RH + 0.5, ZB + 1.2, 0.8, 2.4, 0.8); F.box("conc", 4.6, WH + RH + 1.75, ZB + 1.2, 0.95, 0.12, 0.95);     // the chimney
    // the bell cupola on the ridge
    const CY = WH + RH + 0.2;
    F.box("white", 0, CY + 0.25, ZB, 1.5, 0.5, 1.5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box("white", sx * 0.6, CY + 1.2, ZB + sz * 0.6, 0.14, 1.4, 0.14);
    F.cyl("bell", 0, CY + 1.1, ZB, 0.16, 0.36, 0.5, 10);
    F.box("white", 0, CY + 1.4, ZB, 1.2, 0.12, 0.12); for (const sz of [-1, 1]) F.box("white", 0, CY + 1.4, ZB + sz * 0.6, 1.2, 0.12, 0.12); F.box("white", 0, CY + 1.4, ZB, 0.12, 0.12, 1.2);      // (the beams it hangs from)
    { const g = new THREE.CylinderGeometry(0.02, 1.25, 1.3, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, CY + 2.55, ZB); F.put("roof", g); }
    // the classroom: walls round it, the door's gap under its lintel, a floor, rows of desks facing the board
    hall(F, -HW, HW, z0, z1, T, WH + RH, 0, 0.75, PL + 2.18, PL);
    F.solid(-HW, HW, z0, z1, WH, WH + RH);
    for (let r = 0; r < 3; r++) for (const x of [-5.4, -2.7, 2.7, 5.4]) { F.box("doorDk", x, PL + 0.72, z0 + 2.4 + r * 1.6, 0.9, 0.06, 0.6); F.box("bell", x, PL + 0.36, z0 + 2.4 + r * 1.6, 0.06, 0.72, 0.5); F.solid(x - 0.45, x + 0.45, z0 + 2.1 + r * 1.6, z0 + 2.7 + r * 1.6, PL, PL + 0.78, { noLook: true }); }
    F.box("doorDk", 0, PL + 0.75, z1 - 1.3, 1.6, 0.08, 0.8); F.solid(-0.8, 0.8, z1 - 1.7, z1 - 0.9, PL, PL + 0.8, { noLook: true });
    F.box("doorDk", 0, PL + 1.9, z1 - T - 0.03, 4.2, 1.2, 0.04);                                                                          // (the board)
    // the porch: a slab and two steps, two posts, a little gabled roof; the door
    F.box("conc", 0, PL / 2, z0 - 1.1, 3.4, PL, 2.2); F.plat(-1.7, 1.7, z0 - 2.2, z0, PL);
    for (let s = 0; s < 2; s++) { const top = PL - ((s + 1) * PL) / 3; F.box("conc", 0, top / 2, z0 - 2.2 - 0.3 * s - 0.15, 3.0, top, 0.3); F.plat(-1.5, 1.5, z0 - 2.5 - 0.3 * s, z0 - 2.2 - 0.3 * s, top); }
    for (const sx of [-1, 1]) { F.box("white", sx * 1.45, PL + 1.45, z0 - 2.0, 0.16, 2.9, 0.16); F.solid(sx * 1.45 - 0.1, sx * 1.45 + 0.1, z0 - 2.1, z0 - 1.9, 0, 3.3); }
    for (const sx of [-1, 1]) F.box("roof", sx * 0.95, PL + 3.45, z0 - 1.05, 2.15, 0.1, 2.5, 0, 0, sx * -0.5);
    { const g = k.K.prism([[-1.8, PL + 2.95], [1.8, PL + 2.95], [0, PL + 3.95]], 0.1); g.translate(0, 0, z0 - 2.25); F.put("white", g); }
    F.box("door", -0.69, PL + 1.05, z0 + T + 0.72, 0.06, 2.1, 1.44);                                                                    // (the leaf, thrown back inward)
    F.box("white", 0, PL + 2.14, z0 + T / 2 - 0.02, 1.5, 0.08, 0.1);
    F.glaze("glass", 0, PL + 2.52, z0 + T / 2, 1.44, 0.68, 0.03);
    for (const sy of [0.55, 1.5]) for (const sx of [-1, 1]) F.box("doorDk", sx * 0.36, PL + sy, z0 + T / 2 - 0.04, 0.5, 0.7, 0.02);
    F.cyl("bell", 0.55, PL + 1.05, z0 + T / 2 - 0.07, 0.035, 0.035, 0.06, 8, Math.PI / 2);
    // ---- the yard: a rail fence with a gate gap, the path, swings, a see-saw
    const YX = (o.w || 30) / 2 - 0.5, YZ0 = -(o.d || 32) / 2 + 0.4, YZ1 = (o.d || 32) / 2 - 0.5;
    railFence(F, "white", -YX, YZ0, YX, YZ0, 1.05, YX, 3.0);
    for (const sx of [-1, 1]) railFence(F, "white", sx * YX, YZ0, sx * YX, YZ1, 1.05);
    railFence(F, "white", -YX, YZ1, YX, YZ1, 1.05);
    F.box("conc", 0, 0.03, (YZ0 + z0 - 2.8) / 2, 2.0, 0.05, z0 - 2.8 - YZ0);
    // swings: two A-frames, a top bar, three seats on chains
    const SX = -9.5, SZ = -6.5;
    for (const e of [-2.2, 2.2]) for (const sz of [-1, 1]) F.bar("steel", SX + e, 2.4, SZ, SX + e, 0, SZ + sz * 1.0, 0.07);
    F.bar("steel", SX - 2.3, 2.4, SZ, SX + 2.3, 2.4, SZ, 0.08);
    for (const e of [-1.4, 0, 1.4]) {
      for (const c of [-0.22, 0.22]) F.rod("chain", SX + e + c, 2.36, SZ, SX + e + c, 0.52, SZ, 0.012, 4);
      F.box("seat", SX + e, 0.5, SZ, 0.5, 0.04, 0.2);
    }
    F.solid(SX - 2.3, SX + 2.3, SZ - 0.15, SZ + 0.15, 1.9, 2.5);
    // see-saw: a plank on a trestle, handles
    const EX = 9.0, EZ = -7.0;
    for (const sz of [-1, 1]) F.bar("steel", EX, 0.55, EZ, EX, 0, EZ + sz * 0.3, 0.06);
    F.box("seat", EX, 0.62, EZ, 3.2, 0.05, 0.24, 0, 0, 0.16);
    for (const e of [-1, 1]) F.box("steel", EX + e * 1.25, 0.62 + e * 0.2 + 0.18, EZ, 0.03, 0.3, 0.26);
    F.solid(EX - 1.6, EX + 1.6, EZ - 0.15, EZ + 0.15, 0, 0.9);
    const mats = { brick: L.plaster(o.wall != null ? o.wall : 0x8f4a3a), white: L.paint(0xe9e5d8), roof: L.paint(o.roof != null ? o.roof : 0x3f4347), roofDk: L.paint(0x2f3235), conc: L.conc(0x9a958c),
      glass: L.glass(), door: L.wood(0x2f4f3f), doorDk: L.wood(0x263f32), bell: L.paint(0x8a6a2c), steel: L.steel(0x7b8186), chain: L.paint(0x3a3c40), seat: L.paint(0xa33327) };
    const grp = F.finish(mats, { glass: false });
    grp.name = "town-school";
    // the flag in front of it
    const fp = F.wp(-3.6, 0, z0 - 4.2);
    if (CBZ.flags && CBZ.flags.pole) { try { CBZ.flags.pole(o.root, { x: fp.x, y: fp.y, z: fp.z, height: 8, base: true }); } catch (e) {} if (CBZ.colliders) CBZ.colliders.push({ minX: fp.x - 0.25, maxX: fp.x + 0.25, minZ: fp.z - 0.25, maxZ: fp.z + 0.25, y0: 0, y1: 8, noCam: true }); }
    return { group: grp, frame: F, door: F.wp(0, 0, z0 - 3.2) };
  }

  // ===================================================================
  //  THE WATER TOWER. o: { root, x, z, y, name, tank (hex) }
  // ===================================================================
  function waterTower(o) {
    const k = kit(); if (!k) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, 0);
    const H = 15.5, RT = 3.3, TH = 4.6, A0 = 3.6, A1 = 2.5;          // tank floor, tank radius and height, leg spread at foot and top
    const leg = function (sx, sz, y) { const t = y / H; return [sx * (A0 + (A1 - A0) * t), sz * (A0 + (A1 - A0) * t)]; };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = leg(sx, sz, 0), b = leg(sx, sz, H);
      F.box("conc", a[0], 0.2, a[1], 1.0, 0.4, 1.0);
      F.bar("steel", a[0], 0.4, a[1], b[0], H, b[1], 0.26);
      F.solid(Math.min(a[0], b[0]) - 0.2, Math.max(a[0], b[0]) + 0.2, Math.min(a[1], b[1]) - 0.2, Math.max(a[1], b[1]) + 0.2, 0, H, { noLook: true });
    }
    // three tiers of struts, a pair of tie rods crossed in every bay
    const tiers = [0.4, 5.3, 10.3, H];
    for (let i = 1; i < tiers.length; i++) {
      const y = tiers[i], y0 = tiers[i - 1];
      for (const q of [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]]) {
        const a = leg(q[0], q[1], y), b = leg(q[2], q[3], y), a0 = leg(q[0], q[1], y0), b0 = leg(q[2], q[3], y0);
        if (i < tiers.length - 1) F.bar("steel", a[0], y, a[1], b[0], y, b[1], 0.14);
        F.rod("rod", a0[0], y0 + 0.1, a0[1], b[0], y - 0.1, b[1], 0.035, 5);
        F.rod("rod", b0[0], y0 + 0.1, b0[1], a[0], y - 0.1, a[1], 0.035, 5);
      }
    }
    // the tank: a ring girder, the shell with its hoops, a dished floor, a cone roof
    F.cyl("steel", 0, H + 0.12, 0, RT + 0.12, RT + 0.12, 0.3, 20);
    F.cyl("tank", 0, H + 0.25 + TH / 2, 0, RT, RT, TH, 22);
    for (const hy of [0.5, 1.7, 2.9, 4.1]) F.cyl("steel", 0, H + 0.25 + hy, 0, RT + 0.03, RT + 0.03, 0.08, 22, 0, 0, true);
    F.cyl("tank", 0, H - 0.6, 0, RT - 0.1, 0.7, 1.5, 22);
    F.cyl("tankRoof", 0, H + 0.25 + TH + 0.75, 0, 0.25, RT + 0.25, 1.5, 22);
    F.cyl("steel", 0, H + 0.25 + TH + 1.7, 0, 0.18, 0.18, 0.5, 8);
    // the riser down the middle, in its frost box at the foot
    F.cyl("tank", 0, (H - 1.2) / 2, 0, 0.42, 0.42, H - 1.2, 12);
    F.box("conc", 0, 0.5, 0, 1.6, 1.0, 1.6);
    F.solid(-0.8, 0.8, -0.8, 0.8, 0, H);
    // the catwalk round the tank's foot, its rail, and the ladder up a leg
    const CR = RT + 0.85;
    for (let i = 0; i < 20; i++) {
      const a = (Math.PI * 2 * (i + 0.5)) / 20, c = Math.cos(a), s = Math.sin(a);
      F.box("grate", c * (RT + 0.45), H + 0.05, s * (RT + 0.45), 0.9, 0.05, 2 * Math.PI * (RT + 0.45) / 20 + 0.03, -a, 0, 0);
      F.box("steel", c * CR, H + 0.6, s * CR, 0.05, 1.1, 0.05);
    }
    for (const ry of [H + 1.12, H + 0.6]) { const g = new THREE.TorusGeometry(CR, 0.028, 5, 20); g.rotateX(Math.PI / 2); g.translate(0, ry, 0); F.put("steel", g); }
    { const a = leg(1, 1, 0.4), b = leg(1, 1, H);
      for (const c of [-0.22, 0.22]) F.bar("steel", a[0] + 0.3, 0.4, a[1] + c, b[0] + 0.3 + 1.0, H + 1.2, b[1] + c, 0.05);
      for (let y = 0.7; y < H + 1; y += 0.32) { const t = (y - 0.4) / (H + 0.8), x = a[0] + 0.3 + (b[0] + 1.0 - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; F.box("steel", x, y, z, 0.03, 0.03, 0.44); } }
    const mats = { steel: L.steel(0x7f868c), rod: L.paint(0x5a5f64), tank: L.steel(o.tank != null ? o.tank : 0xb9bfc4), tankRoof: L.steel(0x8e959b), conc: L.conc(0x8e8a82), grate: L.paint(0x4a4e52) };
    const grp = F.finish(mats, {});
    grp.name = "town-water-tower";
    // the town's name on a board fixed to the catwalk rail, both ways
    if (CBZ.makeLabelSprite && o.name) {
      for (const s of [-1, 1]) {
        const m = CBZ.makeLabelSprite(String(o.name).toUpperCase(), { color: "#f1f3f4", board: "#27343f" });
        if (!m) continue;
        m.position.set(o.x, (o.y || 0) + H + 0.72, o.z + s * (CR + 0.07));
        m.rotation.y = s > 0 ? 0 : Math.PI;
        m.scale.set(Math.min(4.6, String(o.name).length * 0.42 + 1.4), 0.86, 1);
        o.root.add(m);
      }
    }
    return { group: grp, frame: F };
  }

  // ===================================================================
  //  SHEDS, one mesh set for the town. o: { root, x, z (the town's
  //  centre), y, list: [{ x, z, nx, nz }] }
  // ===================================================================
  function sheds(o) {
    const k = kit(); if (!k || !o.list || !o.list.length) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, 0);
    for (const s of o.list) {
      const sx = s.x - o.x, sz = s.z - o.z, q = s.nx ? 1 : 0, fs = (s.nx || s.nz) > 0 ? 1 : -1;
      // a piece in the shed's own frame (u along its front, v back from the door)
      const B = function (key, u, y, v, wu, h, dv, tilt) {
        const px = q ? fs * -v : u, pz = q ? u : fs * -v;
        if (key === "glass") return F.glaze(key, sx+px, y, sz+pz, q ? dv : wu, h, q ? wu : dv);
        F.box(key, sx + px, y, sz + pz, q ? dv : wu, h, q ? wu : dv, 0, q ? 0 : (tilt ? -fs * tilt : 0), q ? (tilt ? fs * tilt : 0) : 0);
      };
      const W = 3.0, D = 2.4, H0 = 2.25, H1 = 1.95, T = 0.08;
      B("conc", 0, 0.05, 0, W + 0.2, 0.1, D + 0.2);
      // walls: the front in three pieces round its door, the back, two sides (one round a window)
      B("board", -W / 2 + 0.45, H0 / 2, -D / 2, 0.9, H0, T); B("board", W / 2 - 0.55, H0 / 2, -D / 2, 1.1, H0, T); B("board", -0.1, H0 - 0.12, -D / 2, 1.0, 0.24, T);
      B("board", 0, H1 / 2, D / 2, W, H1, T);
      // (the walls close up to the slope of the roof)
      for (const c of [-1, 1]) B("board", c * W / 2, 1.955, 0, T + 0.012, 0.44, D, Math.atan2(H0 - H1, D));
      B("board", 0, H1 + 0.03, D / 2, W, 0.08, T + 0.01); B("board", 0, H0 + 0.02, -D / 2, W, 0.08, T + 0.01);
      B("board", -W / 2, H1 / 2, 0, T, H1, D);
      const sill = .82, lintel = 1.66, mid = (sill + lintel) / 2;
      B("board", W / 2, sill / 2, 0, T, sill, D);
      B("board", W / 2, (lintel + H1) / 2, 0, T, H1 - lintel, D);
      for (const side of [-1, 1]) B("board", W / 2, mid, side * .85, T, lintel - sill, .7);
      B("glass", W / 2, mid, 0, .02, lintel - sill, 1);
      for (const y of [sill - .025, lintel + .025]) B("trim", W / 2 + .03, y, 0, .08, .05, 1.12);
      for (const c of [-1, 1]) for (const e of [-1, 1]) B("trim", c * W / 2, H1 / 2, e * D / 2, 0.1, H1, 0.1);
      // the door stands open, square to the wall: boards, two ledges, a hasp
      const S = function (u0, u1, v0, v1, y0, y1) { const a = q ? -fs * v0 : u0, b = q ? -fs * v1 : u1, c = q ? u0 : -fs * v0, d = q ? u1 : -fs * v1; F.solid(sx + Math.min(a, b), sx + Math.max(a, b), sz + Math.min(c, d), sz + Math.max(c, d), y0, y1); };
      B("door", -0.63, 1.0, -D / 2 - 0.52, 0.05, 1.96, 0.96);
      for (const ly of [0.35, 1.65]) B("trim", -0.594, ly, -D / 2 - 0.52, 0.022, 0.1, 0.9);
      B("iron", -0.59, 1.05, -D / 2 - 0.93, 0.02, 0.05, 0.12);
      S(-0.66, -0.58, -D / 2 - 1, -D / 2, 0, 1.98);
      S(-W / 2, -0.6, -D / 2 - T / 2, -D / 2 + T / 2, 0, H1); S(0.4, W / 2, -D / 2 - T / 2, -D / 2 + T / 2, 0, H1); S(-0.6, 0.4, -D / 2 - T / 2, -D / 2 + T / 2, 2.01, H0);
      // inside: a bench down one wall with a drawer and a vice, a shelf of tins at the back, a spade and a rake in the corner
      B("board", -1.17, 0.86, 0.1, 0.54, 0.05, 1.9); for (const e of [-0.78, 0.98]) for (const u of [-1.38, -0.96]) B("board", u, 0.46, e, 0.06, 0.76, 0.06);
      B("door", -0.915, 0.76, 0.3, 0.03, 0.13, 0.5); B("iron", -0.95, 0.96, -0.55, 0.16, 0.15, 0.12); S(-1.46, -0.9, -0.85, 1.05, 0, 0.9);
      B("board", 0.45, 1.35, D / 2 - 0.19, 1.9, 0.03, 0.28);
      for (let i = 0; i < 6; i++) { const h = 0.1 + 0.05 * ((i * 5) % 4); B(i % 3 ? "tin" : "iron", -0.3 + i * 0.28, 1.365 + h / 2, D / 2 - 0.19, 0.13, h, 0.13); }
      for (const e of [0, 1]) { B("trim", 1.3 - e * 0.2, 0.85, D / 2 - 0.5, 0.032, 1.3, 0.032); B("iron", 1.3 - e * 0.2, e ? 0.2 : 0.24, D / 2 - 0.5, e ? 0.36 : 0.18, e ? 0.05 : 0.28, 0.03); }
      // a tin roof falling to the back, with its fascia
      B("tin", 0, (H0 + H1) / 2 + 0.1, 0, W + 0.5, 0.05, D + 0.6, Math.atan2(H0 - H1, D));
      B("trim", 0, H0 + 0.06, -D / 2 - 0.26, W + 0.5, 0.12, 0.04);
      const hw = (q ? D : W)/2, hd = (q ? W : D)/2;
      for (const side of [-1, 1]) {
        if (q || side !== fs) F.glazedWall(sx-hw, sx+hw, sz+side*hd-T/2, sz+side*hd+T/2, 0, H1);
        if (!q || side !== fs) F.glazedWall(sx+side*hw-T/2, sx+side*hw+T/2, sz-hd, sz+hd, 0, H1);
      }
      F.solid(sx-hw,sx+hw,sz-hd,sz+hd,H1,H0+.12);
    }
    const mats = { board: L.wood(o.wood != null ? o.wood : 0x7a5f44), trim: L.paint(0xd9d4c6), door: L.wood(0x5a4632), tin: L.corr(0x8d9296), conc: L.conc(0x8e8a82), glass: L.glass(), iron: L.paint(0x2a2b2e) };
    const grp = F.finish(mats, { glass: false });
    grp.name = "town-sheds";
    return { group: grp };
  }

  // ===================================================================
  //  WHERE A LANE STOPS: a five-bar field gate between two posts, standing
  //  ajar, and a run of post-and-wire fence either side. o: { root, x, z, y,
  //  list: [{ x, z, nx, nz (the way the lane runs out), w }] }
  // ===================================================================
  function laneEnds(o) {
    const k = kit(); if (!k || !o.list || !o.list.length) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, 0);
    for (const s of o.list) {
      const ex = s.x - o.x, ez = s.z - o.z, tx = -s.nz, tz = s.nx, hw = (s.w || 5.5) / 2 + 0.3;
      const P = function (t, a) { return [ex + tx * t + s.nx * a, ez + tz * t + s.nz * a]; };
      // gate posts
      for (const sg of [-1, 1]) { const p = P(sg * hw, 0); F.box("post", p[0], 0.8, p[1], 0.2, 1.6, 0.2); F.solid(p[0] - 0.12, p[0] + 0.12, p[1] - 0.12, p[1] + 0.12, 0, 1.6); }
      // the gate, hung on the left post and swung a third open
      const ang = 0.9, gl = hw * 2 - 0.3, h0 = P(-hw + 0.12, 0);
      const gx = tx * Math.cos(ang) + s.nx * Math.sin(ang), gz = tz * Math.cos(ang) + s.nz * Math.sin(ang);
      for (const y of [0.25, 0.5, 0.75, 1.0, 1.25]) F.bar("gate", h0[0], y, h0[1], h0[0] + gx * gl, y, h0[1] + gz * gl, 0.05, 0.09);
      for (const t of [0.02, 0.5, 0.98]) F.bar("gate", h0[0] + gx * gl * t, 0.2, h0[1] + gz * gl * t, h0[0] + gx * gl * t, 1.3, h0[1] + gz * gl * t, 0.06, 0.09);
      F.bar("gate", h0[0], 0.25, h0[1], h0[0] + gx * gl, 1.25, h0[1] + gz * gl, 0.04, 0.08);
      // the fence each way: posts and three wires
      for (const sg of [-1, 1]) {
        const n = 4 + ((h01(s.x, s.z, 71 + sg) * 3) | 0), step = 2.6;
        for (let i = 1; i <= n; i++) { const p = P(sg * (hw + i * step), 0); F.box("post", p[0], 0.65, p[1], 0.11, 1.3, 0.11); }
        const a = P(sg * hw, 0), b = P(sg * (hw + n * step), 0);
        for (const y of [0.45, 0.8, 1.15]) F.rod("wire", a[0], y, a[1], b[0], y, b[1], 0.012, 4);
        F.solid(Math.min(a[0], b[0]) - 0.06, Math.max(a[0], b[0]) + 0.06, Math.min(a[1], b[1]) - 0.06, Math.max(a[1], b[1]) + 0.06, 0, 1.2);
      }
    }
    const mats = { post: L.wood(0x6b5238), gate: L.wood(0x8a7556), wire: L.paint(0x5f6367) };
    const grp = F.finish(mats, {});
    grp.name = "town-lane-ends";
    return { group: grp };
  }

  // ===================================================================
  //  A VILLAGE'S GATEWAY: two forked poles and a cross pole over the lane,
  //  the village's name on a board hung from it. o: { root, x, z, y, nx, nz
  //  (the way in), w (the lane), name }
  // ===================================================================
  function villageGate(o) {
    const k = kit(); if (!k) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, turnTo(-o.nx, -o.nz));
    const hw = (o.w || 7.5) / 2 + 0.7;
    for (const sx of [-1, 1]) {
      F.cyl("pole", sx * hw, 2.1, 0, 0.11, 0.16, 4.2, 8);
      F.bar("pole", sx * hw, 3.2, 0, sx * (hw - 0.9), 4.5, 0, 0.12);
      F.cyl("stone", sx * hw, 0.2, 0, 0.5, 0.6, 0.4, 9);
      F.solid(sx * hw - 0.3, sx * hw + 0.3, -0.3, 0.3, 0, 4.2);
    }
    F.cyl("pole", 0, 4.3, 0, 0.1, 0.1, hw * 2 + 0.8, 8, 0, Math.PI / 2);
    for (const sx of [-1, 1]) { F.rod("rope", sx * 1.3, 4.25, 0, sx * 1.3, 3.75, 0, 0.02, 4); }
    F.box("board", 0, 3.4, 0, 3.2, 0.7, 0.07);
    const mats = { pole: L.wood(0x6b5238), stone: L.conc(0x8a8073), rope: L.paint(0xa89468), board: L.wood(0x4a3a28) };
    const grp = F.finish(mats, {});
    grp.name = "village-gate";
    if (CBZ.makeLabelSprite && o.name) {
      for (const s of [-1, 1]) {
        const m = CBZ.makeLabelSprite(o.name, { color: "#f4e7c2", board: "#3a2c1e" });
        if (!m) continue;
        const p = F.wp(0, 3.4, s * 0.05);
        m.position.set(p.x, p.y, p.z);
        m.rotation.y = F.ry + (s > 0 ? 0 : Math.PI);
        m.scale.set(3.0, 0.6, 1);
        o.root.add(m);
      }
    }
    return { group: grp };
  }

  // ===================================================================
  //  A VILLAGE COMPOUND'S FENCE: upright poles a hand apart is too many to
  //  draw, so it is a stake every 0.5 m, leaning as cut poles do, lashed
  //  with two rails, with a gap where the way in is. One mesh for the
  //  village. o: { root, x, z, y, runs: [{ x0, z0, x1, z1 }] }
  // ===================================================================
  function boma(o) {
    const k = kit(); if (!k || !o.runs || !o.runs.length) return null;
    const L = k.L;
    const F = new k.O.Frame(o.root, o.x, o.y || 0, o.z, 0);
    for (const r of o.runs) {
      const x0 = r.x0 - o.x, z0 = r.z0 - o.z, x1 = r.x1 - o.x, z1 = r.z1 - o.z;
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 0.55));
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        const hh = 1.25 + 0.3 * h01(r.x0 + x, r.z0 + z, 81);
        F.box("stake", x, hh / 2, z, 0.07, hh, 0.07, 0, (h01(x, z, 83) - 0.5) * 0.16, (h01(z, x, 85) - 0.5) * 0.16);
      }
      for (const y of [0.45, 1.0]) F.bar("rail", x0, y, z0, x1, y, z1, 0.05);
      F.solid(Math.min(x0, x1) - 0.08, Math.max(x0, x1) + 0.08, Math.min(z0, z1) - 0.08, Math.max(z0, z1) + 0.08, 0, 1.3);
    }
    const mats = { stake: L.wood(0x6f5a40), rail: L.wood(0x57452f) };
    const grp = F.finish(mats, {});
    grp.name = "village-boma";
    return { group: grp };
  }

  // ===================================================================
  //  THE TREES OF A TOWN'S EDGE: the shade trees behind the last gardens,
  //  along the lanes, in the churchyard. The street tree's own bole and
  //  crown (world/treeaudit.js, as city/props.js plants them on a footway),
  //  grown to a field tree's size: three instanced draws for the town.
  //  o: { root, y, list: [{ x, z, s (scale) }], conifer }
  // ===================================================================
  const _treeGeo = {};
  function trees(o) {
    if (!o.list || !o.list.length || !CBZ.treeCrownGeo || !CBZ.treeTrunkGeo) return null;
    const VK = CBZ.vegetationKit || null, cmat = CBZ.cmat || CBZ.mat;
    const key = o.conifer ? "c" : "b";
    let G = _treeGeo[key];
    if (!G) {
      let tg = CBZ.treeTrunkGeo({ rTop: 0.09, rBase: 0.15, h: 2.9, seg: 7, roots: 4, rise: 0.18, dip: 0.04, spread: 1.6, flare: 1.4, uvRepeat: 3, site: "street" });
      if (tg && CBZ.streetPropKit && CBZ.streetPropKit.barkShade) tg = CBZ.streetPropKit.barkShade(tg);
      const cg = CBZ.treeCrownGeo(o.conifer ? { tiers: 3, r: 1.05, h: 3.9, seg: 7, site: "street", leaf: !!VK, cards: 12 }
                                            : { tiers: 2, r: 1.25, h: 2.7, seg: 7, taper: 0.66, site: "street", leaf: !!VK, cards: 12 });
      if (!tg || !cg) return null;
      G = _treeGeo[key] = { tg: tg, cg0: cg, cg: VK && VK.leaves ? VK.leaves(cg).geometry : cg };
    }
    const trunkM = VK ? VK.material("wood", 0x8c6a48) : cmat(0x6e4a2c);
    const leaf = function (c) { return VK.leaves ? VK.leaves(G.cg0 || G.cg, c).material : VK.material("foliage", c); };
    const crownMs = VK ? [leaf(o.conifer ? 0x47744f : 0x5f9a4c), leaf(o.conifer ? 0x52805a : 0x76a856)] : [cmat(0x3f7d3a), cmat(0x4f9942)];
    const n = o.list.length, pick = o.list.map(function (t) { return h01(t.x, t.z, 0x7e2) < 0.5 ? 0 : 1; });
    /* Each town draws its own copy. The crown is the vegetation kit's cached
       card cloud, the very object the street trees of every town and of
       downtown draw: a streamed town that is freed disposes the geometry of
       whatever it holds, and it held that one. */
    const tg = G.tg.clone(), cg = G.cg.clone();
    const tIM = new THREE.InstancedMesh(tg, trunkM, n);
    const cIM = [0, 1].map(function (ci) { return new THREE.InstancedMesh(cg, crownMs[ci], Math.max(1, pick.filter(function (p) { return p === ci; }).length)); });
    const d = new THREE.Object3D(), used = [0, 0];
    for (let i = 0; i < n; i++) {
      const t = o.list[i], sc = (t.s || 1.9) * (0.9 + 0.25 * h01(t.x, t.z, 0x7e3)), y = o.y || 0;
      d.position.set(t.x, y, t.z); d.rotation.set(0, h01(t.x, t.z, 0x7e1) * 6.283, 0); d.scale.set(sc, sc, sc); d.updateMatrix();
      tIM.setMatrixAt(i, d.matrix);
      d.position.y = y + 2.3 * sc; d.updateMatrix();
      cIM[pick[i]].setMatrixAt(used[pick[i]]++, d.matrix);
      if (CBZ.colliders) CBZ.colliders.push({ minX: t.x - 0.2 * sc, maxX: t.x + 0.2 * sc, minZ: t.z - 0.2 * sc, maxZ: t.z + 0.2 * sc, y0: 0, y1: 2.6 * sc, noCam: true });
    }
    for (const m of [tIM, cIM[0], cIM[1]]) {
      if (m !== tIM) m.count = used[cIM.indexOf(m)];
      m.instanceMatrix.needsUpdate = true; m.castShadow = true; m.receiveShadow = false; m.matrixAutoUpdate = false; m.frustumCulled = false;
      m.name = "town-trees"; o.root.add(m);
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (o.key && CBZ.farStand) CBZ.farStand.real(o.key, tIM);
    return { count: n };
  }
  // the same trees from afar, before the town is built (world/far_stand.js); o as above
  function farTrees(root, o) {
    if (!CBZ.farStand || !o || !o.list || !o.list.length) return null;
    return CBZ.farStand.trees(o.key, root, o.list.map(function (t) {
      const sc = (t.s || 1.9) * (0.9 + 0.25 * h01(t.x, t.z, 0x7e3)), a = h01(t.x, t.z, 0x7e2) < 0.5;
      return { x: t.x, y: o.y || 0, z: t.z, h: 2.3 * sc, top: (2.3 + (o.conifer ? 3.9 : 2.7)) * sc, r: (o.conifer ? 1.05 : 1.25) * sc, bole: 0.13 * sc, conifer: !!o.conifer,
        hex: o.conifer ? (a ? 0x47744f : 0x52805a) : a ? 0x5f9a4c : 0x76a856, ry: h01(t.x, t.z, 0x7e1) * 6.283 };
    }));
  }

  CBZ.townKit = { church: church, school: school, waterTower: waterTower, sheds: sheds, laneEnds: laneEnds, villageGate: villageGate, boma: boma, trees: trees, farTrees: farTrees };
})();
