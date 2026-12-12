/* ============================================================
   city/poolfloor.js: THE POOL FLOOR OF A TOWER (CBZ.cityPoolFloor).

   What it replaced: a white plate with a blue rectangle laid on it for a
   pool, three white boxes for sun beds, a grey box for a hot tub; nowhere
   to change, no shower, no steps into the water. On the flagship the pool
   itself was never drawn: the storey was an empty white floor.

   The plan, in the shell's door frame (city/res_plan.js: dep in from the
   front wall, lat along it), keeps clear of the lift and the stair door:
     the POOL down the middle: a tiled tank with a stone coping, steps and
        handrails at one end, a ladder at the other, lane lines on its floor
     LOUNGERS down both long sides, a table between each pair
     the CHANGING ROOMS in a back corner: lockers and benches, then showers,
        a WC and a basin behind
     a HOT TUB in one front corner, a SAUNA cabin in the other
     a towel stand, palms in tubs

   A storey above other flats cannot be dug out, so the tank stands on the
   slab: its coping is a 0.45 m wall you step over, the way a lap pool on an
   upper floor is built.

   furnish(b, y)   EAGER: the deck, the tank and its lit water, the changing
                   rooms' walls and doors; declares the storey "poolhall".
   "poolhall"      LAZY (city/fitout.js): everything else.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const PI = Math.PI;
  const PW = 0.16, RIM = 0.45, RIM_H = 0.42, WATER = 0.34, DOOR_H = 2.1;
  const STONE = 0xd9d5cb, COPING = 0xe9e6de, TILE = 0x2f8fb0, WALLC = 0xe6e3da, LEAFC = 0xf1eee7;
  const CHROME = 0xc9cdd1, TEAK = 0x9a6f45, WHITE = 0xf2f1ec;

  function plan(b) {
    const C = CBZ.resCore ? CBZ.resCore(b) : null;
    if (!C || !C.F || C.F.D < 18 || C.F.Hw < 8) return null;
    const F = C.F, D = F.D, Hw = F.Hw, s0 = F.s0, sp = C.stair, lift = C.lift;
    const ss = sp ? (sp.side > 0 ? 1 : -1) : 0;
    const liftBack = !!(lift && lift.back);
    const sideSgn = lift && !lift.back ? lift.sgn : 0;
    // the back of the floor: the stair's cross hall line, or 7 m off the wall
    const E0 = sp ? sp.D0 - 1.9 : D - 7.0;
    const LH = liftBack ? lift.half + 0.05 : 0.85;
    const p0 = 3.4, p1 = Math.min(p0 + 14, E0 - 1.8);
    const pool = { d0: p0, d1: p1, l0: s0 - 3.2, l1: s0 + 3.2 };
    // the changing rooms: the back corner away from the stair
    const cs = ss ? -ss : (sideSgn || 1);
    const inner = s0 + cs * (LH + PW / 2), mid = s0 + cs * Math.min(LH + 6.2, (LH + Hw) / 2 + 0.6), outer = cs * Hw;
    const block = { d0: E0, d1: D, cs: cs, inner: inner, mid: mid, outer: outer,
      doorA: (inner + mid) / 2, doorB: E0 + 2.2 };
    // the hot tub and the sauna take the two front corners (the tub the stair's side)
    const spaSgn = ss || -(sideSgn || -1);
    return { F: F, D: D, Hw: Hw, s0: s0, pool: pool, block: block, E0: E0,
      spa: { d: 2.7, l: spaSgn * (Hw - 2.9) }, sauna: { d0: 0.15, d1: 2.75, sgn: -spaSgn, l0: Hw - 3.2, l1: Hw - 0.15 } };
  }

  /* ---- EAGER --------------------------------------------------------------- */
  function furnish(b, baseY) {
    const P = plan(b);
    if (!P || typeof b.lbox !== "function") return null;
    const F = P.F, y = baseY || 0, FH = b.FH || 3.2, wallH = FH - 0.1;
    const box = function (d0, d1, l0, l1, y0, y1, col, o) {
      const r = F.rect(Math.min(d0, d1), Math.max(d0, d1), Math.min(l0, l1), Math.max(l0, l1));
      if (r.x1 - r.x0 < 0.01 || r.z1 - r.z0 < 0.01) return null;
      return b.lbox((r.x0 + r.x1) / 2, y + (y0 + y1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0, y1 - y0, r.z1 - r.z0, col, o || { cast: false });
    };
    const SOLID = { cast: false, solid: true };
    // the deck
    box(0.05, P.D - 0.05, -P.Hw + 0.05, P.Hw - 0.05, 0.005, 0.025, STONE);
    // the tank: four coping walls, the lit floor of it
    const T = P.pool;
    box(T.d0, T.d0 + RIM, T.l0, T.l1, 0, RIM_H, COPING, SOLID);
    box(T.d1 - RIM, T.d1, T.l0, T.l1, 0, RIM_H, COPING, SOLID);
    box(T.d0 + RIM, T.d1 - RIM, T.l0, T.l0 + RIM, 0, RIM_H, COPING, SOLID);
    box(T.d0 + RIM, T.d1 - RIM, T.l1 - RIM, T.l1, 0, RIM_H, COPING, SOLID);
    box(T.d0 + RIM, T.d1 - RIM, T.l0 + RIM, T.l1 - RIM, 0.025, 0.06, TILE, { emissive: 0x1a6a8a, ei: 0.5, cast: false });
    if (b.group && CBZ.cityPools) {
      const tank = F.rect(T.d0+RIM,T.d1-RIM,T.l0+RIM,T.l1-RIM);
      CBZ.cityPools.add(b.group,"indoor",(tank.x0+tank.x1)/2,y+WATER,(tank.z0+tank.z1)/2,
        tank.x1-tank.x0,tank.z1-tank.z0,2.25);
      const spa=F.pt(P.spa.d,P.spa.l);
      CBZ.cityPools.add(b.group,"spa",spa.x,y+.78,spa.z,1.8,1.8,.78,true);
    }
    // a strip of light over it, the read from across the street
    { const m = box(T.d0 + 1.5, T.d1 - 1.5, P.s0 - 0.25, P.s0 + 0.25, FH - 0.215, FH - 0.205, 0xeaf6ff, { emissive: 0xeaf6ff, ei: 0.4, cast: false }); void m; }
    // the changing rooms: walls, and a door into each
    const K = P.block, D = CBZ.cityUnitDoors;
    const lo = Math.min(K.inner, K.outer), hi = Math.max(K.inner, K.outer);
    const wall = function (d0, d1, l0, l1, gap, gw) {
      // a wall along lat (d0 === d1) or along dep (l0 === l1), one doorway at `gap`
      const alongLat = Math.abs(d1 - d0) < 0.01;
      const a = alongLat ? Math.min(l0, l1) : Math.min(d0, d1), e = alongLat ? Math.max(l0, l1) : Math.max(d0, d1), at = alongLat ? d0 : l0;
      const seg = function (s0, s1, y0, y1) {
        if (s1 - s0 < 0.04) return;
        if (alongLat) box(at - PW / 2, at + PW / 2, s0, s1, y0, y1, WALLC, SOLID); else box(s0, s1, at - PW / 2, at + PW / 2, y0, y1, WALLC, SOLID);
      };
      if (gap == null) { seg(a - PW / 2, e + PW / 2, 0, wallH); return; }
      seg(a - PW / 2, gap - gw / 2, 0, wallH); seg(gap + gw / 2, e + PW / 2, 0, wallH); seg(gap - gw / 2, gap + gw / 2, DOOR_H + 0.06, wallH);
      if (!D || !D.freeDoor) return;
      const p = alongLat ? F.pt(at, gap) : F.pt(gap, at);
      // the wall's own run in world terms
      const runX = alongLat ? !F.along : F.along;
      try { D.freeDoor(b, y, p.x, p.z, runX, gw - 0.04, DOOR_H, LEAFC, -1, 1, "the changing room", "pool" + Math.round(at * 10), { style: "state", house: true }); } catch (e2) {}
    };
    wall(K.d0, K.d0, lo, hi, K.doorA, 0.95);                     // front, the door from the pool
    wall(K.d0, K.d1, K.inner, K.inner);                          // the side along the way to the lift
    wall(K.d0, K.d1, K.mid, K.mid, K.doorB, 0.86);               // changing | showers
    if (CBZ.fitoutDeclare) {
      const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(b) : null;
      try { CBZ.fitoutDeclare(b, y, "poolhall", SH ? { x0: SH.x0, x1: SH.x1, z0: SH.z0, z1: SH.z1, y: y } : null, { pool: P }); } catch (e) {}
    }
    return P;
  }

  /* ---- THE PIECES ------------------------------------------------------------ */
  function AT(B, x, z, yaw, y0) { return CBZ.homeProps.at(B, x, z, yaw, y0); }
  /* A HOT TUB: a round stone drum, a wide rim, lit water with the bench ring
     under it, head rests, two steps and a grab rail. */
  function hotTub(B, x, z, yaw) {
    const f = AT(B, x, z, yaw), R = 2.3;
    f.post(0, 0.36, 0, R, 0.72, 0xbdb7aa, { seg: 20 });
    f.post(0, 0.745, 0, R + 0.1, 0.05, COPING, { seg: 20 });
    f.post(0, 0.7715, 0, R - 0.5, 0.004, 0x9adfe8, { seg: 20, glow: true, faces: 4 });
    f.post(0, 0.774, 0, R - 1.3, 0.004, 0x4fb4c8, { seg: 16, glow: true, faces: 4 });      // the deep middle
    for (let i = 0; i < 6; i++) { const a = i * PI / 3 + 0.5; f(Math.cos(a) * (R / 2 - 0.02), 0.8, Math.sin(a) * (R / 2 - 0.02), 0.3, 0.06, 0.14, 0x2a2d31, { yaw: -a + PI / 2 }); }
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.2; f.post(Math.cos(a) * (R / 2 - 0.34), 0.776, Math.sin(a) * (R / 2 - 0.34), 0.07, 0.006, CHROME); }   // jets
    f(0, 0.12, R / 2 + 0.36, 1.0, 0.24, 0.5, TEAK); f(0, 0.36, R / 2 + 0.18, 1.0, 0.24, 0.24, TEAK);              // steps
    for (const sx of [-1, 1]) { f.post(sx * 0.56, 0.6, R / 2 + 0.4, 0.035, 1.2, CHROME); }
    f.bar(0, 1.2, R / 2 + 0.4, 1.12, 0.035, CHROME);
    f(R / 2 - 0.08, 0.5, 0.5, 0.06, 0.16, 0.24, 0x33373c); f(R / 2 - 0.045, 0.5, 0.5, 0.01, 0.06, 0.12, 0x8fe3d0, { glow: true });   // controls
    const p = f.P(0, 0); B.lamp(p.x, p.z, f.fy + 0.9, { r: 3.4, i: 0.45, color: 0x9adfe8 });
    if (!CBZ.cityPools) B.solid(p.x - R / 2, p.x + R / 2, p.z - R / 2, p.z + R / 2, f.fy, f.fy + 0.78);
  }
  /* A SAUNA CABIN: boarded walls and roof, a glass door, two tiers of bench,
     a stove with its stones, a pail and ladle, a dim light. Its front is +z;
     w across, d deep. */
  function sauna(B, x, z, yaw, w, d) {
    const f = AT(B, x, z, yaw), H = 2.15, WD = 0xc9a06a, JOINT = 0xa9824f;
    // pale pine boards: a wall, and a joint line every 14 cm on its outside
    const wallAt = function (lx, lz, bw, bd) {
      f(lx, H / 2, lz, bw, H, bd, WD, { solid: true });
      const alongX = bw > bd, n = Math.floor((alongX ? bw : bd) / 0.14);
      for (let i = 1; i < n; i++) {
        const o = -((alongX ? bw : bd) / 2) + i * 0.14;
        for (const e of [-1, 1]) f(lx + (alongX ? o : e * (bw / 2 + 0.002)), H / 2, lz + (alongX ? e * (bd / 2 + 0.002) : o), alongX ? 0.008 : 0.004, H, alongX ? 0.004 : 0.008, JOINT);
      }
    };
    wallAt(0, -d / 2 + 0.04, w, 0.08); wallAt(-w / 2 + 0.04, 0, 0.08, d); wallAt(w / 2 - 0.04, 0, 0.08, d);
    wallAt(-w / 2 + 0.55, d / 2 - 0.04, 1.1, 0.08); wallAt(w / 2 - 0.3, d / 2 - 0.04, 0.6, 0.08);
    f(0, H + 0.04, 0, w + 0.1, 0.08, d + 0.1, 0xa9824f);
    const dx = (-w / 2 + 1.1 + w / 2 - 0.6) / 2, dw = (w / 2 - 0.6) - (-w / 2 + 1.1);
    f(dx, 2.05, d / 2 - 0.04, dw, 0.18, 0.08, WD);
    if (B.unitDoor && window.THREE) {
      const THREE = window.THREE;
      const p0 = f.P(dx, d / 2 - 0.04), pR = f.P(dx + 1, d / 2 - 0.04), pOut = f.P(dx, d / 2 + 0.96);
      let ux = pR.x - p0.x, uz = pR.z - p0.z;
      const uL = Math.hypot(ux, uz) || 1; ux /= uL; uz /= uL;
      const ox2 = pOut.x - p0.x, oz2 = pOut.z - p0.z;
      const nx = -uz, nz = ux;
      const swingSide = (ox2 * nx + oz2 * nz) >= 0 ? 1 : -1;
      const hw = (Math.abs(ux) * dw + Math.abs(uz) * 0.12) / 2;
      const hd = (Math.abs(uz) * dw + Math.abs(ux) * 0.12) / 2;
      const col = { minX: B.ox + p0.x - hw, maxX: B.ox + p0.x + hw, minZ: B.oz + p0.z - hd, maxZ: B.oz + p0.z + hd, y0: f.fy, y1: f.fy + 1.98, door: true };
      B.unitDoor({
        id: "sauna-door:" + Math.round((B.ox + p0.x) * 10) + ":" + Math.round((B.oz + p0.z) * 10) + ":" + Math.round(f.fy * 10),
        label: "Sauna",
        x: B.ox + p0.x, z: B.oz + p0.z, floorY: f.fy, col: col,
        dirX: ux, dirZ: uz, runX: Math.abs(ux) > 0.5,
        w: dw, h: 1.98, hex: 0xcfe3ea, hinge: -1, side: swingSide, free: true,
        leaf: function (Lw, Hh) {
          const grp = new THREE.Group();
          const glass = new THREE.Mesh(
            new THREE.BoxGeometry(Lw, Hh, 0.016),
            new THREE.MeshPhongMaterial({ color: 0xcfe3ea, transparent: true, opacity: 0.36, shininess: 110, depthWrite: false })
          );
          glass.position.set(Lw / 2, Hh / 2, 0);
          grp.add(glass);
          const teak = new THREE.MeshLambertMaterial({ color: TEAK });
          for (const s of [-1, 1]) {
            const pull = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.025), teak);
            pull.position.set(Lw - 0.1, 1.02, s * 0.024);
            grp.add(pull);
          }
          const chm = new THREE.MeshLambertMaterial({ color: CHROME });
          for (const hy of [0.32, Hh - 0.32]) {
            const hg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.08, 0.03), chm);
            hg.position.set(0.015, hy, 0);
            grp.add(hg);
          }
          return grp;
        },
      });
    } else {
      f(dx, 1.0, d / 2 - 0.04, dw - 0.04, 1.96, 0.012, 0xcfe3ea, { glass: true });
      f(dx + dw / 2 - 0.12, 1.05, d / 2, 0.03, 0.34, 0.05, TEAK);
    }
    // benches: a low one in front, a high one against the back
    f(0.15, 0.45, -d / 2 + 0.7, w - 0.9, 0.05, 0.5, 0xd4ae7a); f(0.15, 0.22, -d / 2 + 0.92, w - 0.9, 0.04, 0.06, 0xd4ae7a);
    f(0.15, 0.9, -d / 2 + 0.36, w - 0.9, 0.05, 0.56, 0xd4ae7a);
    for (let i = 0; i < 3; i++) f(-w / 2 + 0.75 + i * (w - 1.3) / 2, 0.45, -d / 2 + 0.4, 0.05, 0.9, 0.05, 0xb98a5a);
    // the stove in the corner by the door
    f(-w / 2 + 0.42, 0.35, d / 2 - 0.5, 0.44, 0.7, 0.44, 0x2a2d31);
    for (let i = 0; i < 9; i++) f(-w / 2 + 0.3 + (i % 3) * 0.12, 0.73 + ((i * 7) % 3) * 0.02, d / 2 - 0.62 + ((i / 3) | 0) * 0.12, 0.11, 0.09, 0.11, 0x6a6660, { shape: "oct" });
    f(-w / 2 + 0.42, 0.4, d / 2 - 0.275, 0.3, 0.2, 0.004, 0xff8a3a, { glow: true });
    f.post(w / 2 - 0.5, 0.56, -d / 2 + 0.95, 0.24, 0.2, 0x8a6a45); f(w / 2 - 0.4, 0.7, -d / 2 + 0.95, 0.3, 0.02, 0.03, 0x8a6a45);   // pail, ladle
    const p = f.P(0, 0); B.lamp(p.x, p.z, f.fy + 1.9, { r: 2.6, i: 0.35, color: 0xffb070 });
  }
  /* A TOWEL STAND: an open teak shelf of rolled towels, a hamper beside it. */
  function towelStand(B, x, z, yaw) {
    const f = AT(B, x, z, yaw);
    for (const sx of [-1, 1]) f(sx * 0.58, 0.85, 0.2, 0.04, 1.7, 0.4, TEAK);
    for (let r = 0; r < 4; r++) {
      f(0, 0.2 + r * 0.45, 0.2, 1.16, 0.03, 0.4, TEAK);
      if (r < 3) for (let i = 0; i < 5; i++) for (let k = 0; k < (r === 1 ? 1 : 2); k++)
        f.disc(-0.44 + i * 0.22, 0.31 + r * 0.45 + k * 0.17, 0.2, 0.17, 0.34, [WHITE, 0xbfd6dc, WHITE][(i + k + r) % 3]);
    }
    f(0.95, 0.35, 0.22, 0.44, 0.7, 0.4, 0xcbb994); f(0.95, 0.71, 0.22, 0.46, 0.03, 0.42, 0x9a8a6a);
    f.solid(0.6, 0.22, 1.7, 0.2);
  }
  /* A SIDE TABLE: a disc on a stem, a folded towel and a glass on it. */
  function sideTable(B, x, z, salt) {
    const f = AT(B, x, z, 0);
    f.post(0, 0.015, 0, 0.3, 0.03, 0x33373c); f.post(0, 0.24, 0, 0.04, 0.44, 0x33373c); f.post(0, 0.47, 0, 0.46, 0.03, WHITE);
    f(0.04, 0.515, 0.05, 0.24, 0.05, 0.18, [0xbfd6dc, 0xe8c9a0, WHITE][(salt | 0) % 3]);
    f.post(-0.12, 0.54, -0.08, 0.06, 0.11, 0xd9ecf0, { taper: 0.75 });
  }
  /* A PALM IN A TUB: a square planter, a ringed trunk, fronds as long blades. */
  function palm(B, x, z, salt) {
    const f = AT(B, x, z, 0);
    f(0, 0.3, 0, 0.7, 0.6, 0.7, 0x4a4d50); f(0, 0.6, 0, 0.62, 0.03, 0.62, 0x3a2e24);
    for (let i = 0; i < 5; i++) f.post((i % 2) * 0.02, 0.8 + i * 0.3, 0, 0.14 - i * 0.012, 0.32, i % 2 ? 0x7a6a50 : 0x6b5c44);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + (salt || 0), r = 0.75 + (i % 3) * 0.12, up = 2.3 + (i % 4) * 0.1;
      const p = f.P(0, 0), q = f.P(Math.cos(a) * r, Math.sin(a) * r);
      B.beam(p.x, f.fy + 2.2, p.z, q.x, f.fy + up - 0.35 * (i % 2), q.z, 0.02, 0.22, i % 2 ? 0x3f8a4f : 0x2f7a44);
    }
    f.solid(0.36, 0.36, 0.62);
  }

  CBZ.fitoutPlan && CBZ.fitoutPlan("poolhall", function (B) {
    const P = (B.info && B.info.pool) || null;
    if (!P || !CBZ.homeProps) return;
    const F = P.F, fy = B.fy, HP = CBZ.homeProps, PH = (CBZ.cityPenthouse && CBZ.cityPenthouse.props) || {};
    const pt = F.pt, R = B.rect || F.rect(0, P.D, -P.Hw, P.Hw);
    const face = function (dd, dl) { return Math.atan2(F.nx * dd + F.tx * dl, F.nz * dd + F.tz * dl); };
    const boxF = function (d0, d1, l0, l1, y0, y1, col, o) {
      const r = F.rect(Math.min(d0, d1), Math.max(d0, d1), Math.min(l0, l1), Math.max(l0, l1));
      return B.box((r.x0 + r.x1) / 2, fy + (y0 + y1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0, y1 - y0, r.z1 - r.z0, col, o);
    };
    const T = P.pool, K = P.block;
    const lo = Math.min(K.inner, K.outer), hi = Math.max(K.inner, K.outer);
    // ---- finishes: stone deck, the changing rooms' own floor, the ceiling
    const blockR = F.rect(K.d0 + PW / 2, P.D, lo + (K.cs > 0 ? PW / 2 : 0), hi - (K.cs > 0 ? 0 : PW / 2));
    const tankR = F.rect(T.d0, T.d1, T.l0, T.l1);
    B.plane(R.x0, R.z0, R.x1, R.z1, fy + 0.02, "tile", 0xe6e2d8, { cell: 1.2, holes: [tankR, blockR].concat(B.holes()) });
    B.plane(blockR.x0, blockR.z0, blockR.x1, blockR.z1, fy + 0.02, "tile", 0xcfd6d8, { cell: 0.6 });
    B.plane(R.x0, R.z0, R.x1, R.z1, B.ceil - 0.01, "plaster", 0xf2f1ec, { down: true, cell: 1.4, holes: B.holes("ceil") });
    // ---- the tank: tiled inside, water you see the floor through, lane lines
    const i0 = T.d0 + RIM, i1 = T.d1 - RIM, j0 = T.l0 + RIM, j1 = T.l1 - RIM;
    boxF(i0, i0 + 0.012, j0, j1, 0.03, RIM_H, 0x3aa3c4); boxF(i1 - 0.012, i1, j0, j1, 0.03, RIM_H, 0x3aa3c4);
    boxF(i0, i1, j0, j0 + 0.012, 0.03, RIM_H, 0x3aa3c4); boxF(i0, i1, j1 - 0.012, j1, 0.03, RIM_H, 0x3aa3c4);
    for (let k = 1; k <= 2; k++) {
      const ll = j0 + (j1 - j0) * k / 3;
      boxF(i0 + 1.2, i1 - 1.2, ll - 0.1, ll + 0.1, 0.06, 0.066, 0x14506a, { faces: 4 });
      for (const e of [i0 + 1.2, i1 - 1.2]) boxF(e - 0.1, e + 0.1, ll - 0.4, ll + 0.4, 0.06, 0.066, 0x14506a, { faces: 4 });
    }
    if (!CBZ.cityPools) boxF(i0, i1, j0, j1, WATER - 0.012, WATER, 0x9fdcec, { glass: true, faces: 4 });
    // the coping's nosing and the waterline tile
    boxF(T.d0 - 0.03, T.d1 + 0.03, T.l0 - 0.03, T.l0 + 0.02, RIM_H - 0.05, RIM_H + 0.012, 0xf2efe8);
    boxF(T.d0 - 0.03, T.d1 + 0.03, T.l1 - 0.02, T.l1 + 0.03, RIM_H - 0.05, RIM_H + 0.012, 0xf2efe8);
    boxF(T.d0 - 0.03, T.d0 + 0.02, T.l0, T.l1, RIM_H - 0.05, RIM_H + 0.012, 0xf2efe8);
    boxF(T.d1 - 0.02, T.d1 + 0.03, T.l0, T.l1, RIM_H - 0.05, RIM_H + 0.012, 0xf2efe8);
    // steps over the coping at the front end, a handrail each side
    { const sc = P.s0, w = 1.6;
      boxF(T.d0 - 0.7, T.d0, sc - w / 2, sc + w / 2, 0, 0.14, COPING); boxF(T.d0 - 0.35, T.d0, sc - w / 2, sc + w / 2, 0.14, 0.28, COPING);
      boxF(i0, i0 + 0.4, sc - w / 2, sc + w / 2, 0.03, 0.26, 0x3aa3c4); boxF(i0 + 0.4, i0 + 0.8, sc - w / 2, sc + w / 2, 0.03, 0.14, 0x3aa3c4);
      for (const e of [-1, 1]) {
        const a = pt(T.d0 - 0.62, sc + e * (w / 2 + 0.04)), c = pt(T.d0 + 0.2, sc + e * (w / 2 + 0.04)), g = pt(i0 + 0.7, sc + e * (w / 2 + 0.04));
        B.box(a.x, fy + 0.5, a.z, 0.04, 1.0, 0.04, CHROME, { shape: "cyl" }); B.box(g.x, fy + 0.62, g.z, 0.04, 1.2, 0.04, CHROME, { shape: "cyl" });
        B.beam(a.x, fy + 1.0, a.z, c.x, fy + 1.32, c.z, 0.04, 0.04, CHROME); B.beam(c.x, fy + 1.32, c.z, g.x, fy + 1.22, g.z, 0.04, 0.04, CHROME);
      } }
    // a ladder at the far end
    { const lc = P.s0 + 2.0;
      for (const e of [-1, 1]) {
        const a = pt(T.d1 + 0.12, lc + e * 0.25), c = pt(i1 - 0.1, lc + e * 0.25);
        B.box(a.x, fy + 0.5, a.z, 0.04, 1.0, 0.04, CHROME, { shape: "cyl" }); B.box(c.x, fy + 0.55, c.z, 0.04, 1.02, 0.04, CHROME, { shape: "cyl" });
        B.beam(a.x, fy + 1.0, a.z, c.x, fy + 1.06, c.z, 0.04, 0.04, CHROME);
      }
      for (let q = 0; q < 2; q++) boxF(i1 - 0.14, i1 - 0.06, lc - 0.25, lc + 0.25, 0.1 + q * 0.14, 0.13 + q * 0.14, CHROME); }
    // ---- loungers down both sides, heads away from the water
    const nL = Math.max(2, Math.min(4, Math.floor((T.d1 - T.d0 - 1.0) / 2.9)));
    for (const e of [-1, 1]) for (let i = 0; i < nL; i++) {
      const dd = T.d0 + 1.2 + (T.d1 - T.d0 - 2.4) * (nL === 1 ? 0.5 : i / (nL - 1));
      const ll = (e < 0 ? T.l0 : T.l1) + e * 2.0;
      const p = pt(dd, ll);
      B.furn("lounger", p.x, p.z, face(0, e), { len: 1.95, wide: 0.72, tone: { cloth: i % 2 ? 0xe8e4d8 : 0xbfd6dc, frame: TEAK } });
      if (i < nL - 1) { const q = pt(dd + (T.d1 - T.d0 - 2.4) / (nL - 1) / 2, ll - e * 0.3); sideTable(B, q.x, q.z, i + (e > 0 ? 3 : 0)); }
    }
    // ---- hot tub, sauna, towels, palms
    { const p = pt(P.spa.d, P.spa.l); hotTub(B, p.x, p.z, face(1, 0)); }
    { const S = P.sauna, lc = S.sgn * (S.l0 + S.l1) / 2, p = pt((S.d0 + S.d1) / 2, lc); sauna(B, p.x, p.z, face(1, 0), S.l1 - S.l0, S.d1 - S.d0); }
    { const p = pt(K.d0 - 0.1, K.cs > 0 ? hi - 1.6 : lo + 1.6); towelStand(B, p.x, p.z, face(-1, 0)); }
    for (const c of [[P.D - 0.9, -K.cs * (P.Hw - 6.2)], [0.9, P.s0 + 4.6], [0.9, P.s0 - 4.6], [(T.d0 + T.d1) / 2, P.Hw - 0.8], [(T.d0 + T.d1) / 2, -P.Hw + 0.8]]) {
      const p = pt(c[0], c[1]);
      if (B.clear(p.x, p.z, 0.6)) palm(B, p.x, p.z, c[0] + c[1]);
    }
    // ---- the changing rooms
    // a wall face along lat at dep `at` looking `sd` in dep, or along dep at lat `at` looking `sl` in lat
    const skinDep = function (at, l0, l1, sd, o) {
      const p = pt(at, l0), q = pt(at, l1);
      if (F.along) B.skin("z", p.x, p.z, q.z, sd * F.nx, o); else B.skin("x", p.z, p.x, q.x, sd * F.nz, o);
    };
    const skinLat = function (at, d0, d1, sl, o) {
      const p = pt(d0, at), q = pt(d1, at);
      if (F.along) B.skin("x", p.z, p.x, q.x, sl * F.tz, o); else B.skin("z", p.x, p.z, q.z, sl * F.tx, o);
    };
    const gapOn = function (dep, lat, alongLat, w) { const p = pt(dep, lat); return [{ c: alongLat ? (F.along ? p.z : p.x) : (F.along ? p.x : p.z), w: w, h: DOOR_H + 0.06 }]; };
    {
      const cs = K.cs, PAINT = 0xdfe6e4, DEEP = P.D;
      const aC = (K.inner + K.mid) / 2, bC = (K.mid + K.outer) / 2;
      // paint: the front wall both sides, the lift-side wall both sides, the wall between the rooms
      skinDep(K.d0 - PW / 2, lo, hi, -1, { tint: 0xe9e4d8, gaps: gapOn(K.d0, K.doorA, true, 0.97) });
      skinDep(K.d0 + PW / 2, lo, hi, 1, { tint: PAINT, gaps: gapOn(K.d0, K.doorA, true, 0.97) });
      skinLat(K.inner - cs * PW / 2, K.d0, DEEP, -cs, { tint: 0xe9e4d8 });
      skinLat(K.inner + cs * PW / 2, K.d0, DEEP, cs, { tint: PAINT });
      skinLat(K.mid - cs * PW / 2, K.d0, DEEP, -cs, { tint: PAINT, gaps: gapOn(K.doorB, K.mid, false, 0.88) });
      skinLat(K.mid + cs * PW / 2, K.d0, DEEP, cs, { tint: 0xffffff, mat: "subway", noSkirt: true, gaps: gapOn(K.doorB, K.mid, false, 0.88) });
      // changing: lockers on the wall beside the lift's way, a bench down the middle, basins at the back
      { const p = pt((K.d0 + DEEP) / 2 + 0.6, K.inner + cs * (PW / 2 + 0.26)); B.furn("locker", p.x, p.z, face(0, cs), { n: 8 }); }
      { const p = pt((K.d0 + DEEP) / 2 + 0.6, aC); B.furn("bench", p.x, p.z, face(0, cs), { len: 2.6, back: false, loose: false }); }
      { const p = pt(DEEP - 0.02, aC); if (PH.vanityRun) PH.vanityRun(B, p.x, p.z, face(-1, 0), 2.0, 2); }
      // showers: a cubicle in each back corner (a prop facing -dep has its +x toward +lat), a WC by the door wall
      if (PH.showerCorner) {
        { const p = pt(DEEP - 0.01, K.outer - cs * 0.01); PH.showerCorner(B, p.x, p.z, face(-1, 0), 1.3, 1.3, -cs); }
        { const p = pt(DEEP - 0.01, K.mid + cs * (PW / 2 + 0.01)); PH.showerCorner(B, p.x, p.z, face(-1, 0), 1.3, 1.3, cs); }
      }
      if (PH.wc) { const p = pt(K.d0 + PW / 2 + 0.02, bC + cs * 0.9); PH.wc(B, p.x, p.z, face(1, 0)); }
      for (const c of [aC, bC]) { const p = pt((K.d0 + DEEP) / 2, c); B.light(p.x, p.z, { kind: "panel", r: 6, i: 0.7 }); }
    }
    // ---- light: cans over the deck, the water's own glow
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) {
      const p = pt(T.d0 + (i + 0.5) * (T.d1 - T.d0) / 4, (e < 0 ? T.l0 : T.l1) + e * 2.4);
      B.light(p.x, p.z, { kind: "can", r: 6, i: 0.5 });
    }
    for (let i = 0; i < 3; i++) { const p = pt(T.d0 + (i + 0.5) * (T.d1 - T.d0) / 3, P.s0); B.lamp(p.x, p.z, fy + 0.6, { r: 5.5, i: 0.4, color: 0x9fe6f4 }); }
    { const p = pt(1.6, P.s0); B.light(p.x, p.z, { kind: "can", r: 6, i: 0.5 }); const q = pt(P.E0 + 0.6, P.s0); B.light(q.x, q.z, { kind: "can", r: 6, i: 0.5 }); }
  });

  CBZ.cityPoolFloor = { plan: plan, furnish: furnish };
})();
