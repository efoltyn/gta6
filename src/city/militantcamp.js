/* ============================================================
   city/militantcamp.js — A CAMP OF THE KITES: the place, not the people.

   Owner (2026-12-22): "driving in sand biome is boring because there aren't
   random pickup trucks with terrorists or camps of terrorists".

   The Kites are nobody's army: men who live off what stops moving on the desert
   road, named by the people of Dry Gulch after the birds. This file stands up
   one place of theirs. city/militants.js puts them in it and says what they do.

   WHAT A PLACE LIKE THIS IS, and every piece of it is for something:
     the wall     wrecks of cars that stopped, dragged nose to tail into a ring,
                  with sandbags, tin sheet and tyres in the gaps: cover from
                  outside and from inside. One gate, toward the road
     the tents    a man sleeps in each; the headman's stands at the back with
                  the radio in it
     the fire     where they sit and eat. By day its smoke stands over the dunes,
                  by night its glow does: that is how a careful driver finds
                  them, and how he knows to turn round
     the mast     how one camp tells the next. Cut its foot and they are alone
     the fuel     drums and cans, in the open because nobody sleeps next to it.
                  It burns, and it takes what is near it along
     the arms     crates under a tarp
     the cage     tin and mesh, for a person somebody will pay for. Behind it two
                  wrecks do not touch: the one place where the ring is open and
                  nobody stands. From above one sees it at once
     the bays     where the pickups stand, noses to the gate
     the tracks   two ruts off the highway and through the dunes, from years of
                  the same trucks. They are the honest sign; follow them or not

   ONE LOCAL FRAME: the camp's middle is 0,0 and +z looks out of the gate, so a
   site is a point, a facing and nothing else, and it is the same camp in Gang
   City (CBZ.desertCamps, biome_desert.js) and in Frontier (CBZ.frontier.reserved,
   kind "camp"). The ground inside 32 m is level in both.

   COST. Everything that stands is one merged mesh and the canvas a second, drawn
   within 700 m; smoke is one Points of 16 puffs, moved only when it can be seen.

   PUBLIC  CBZ.militantCamp = { sites(), build(site) -> camp, camps, NAME }
     camp = { id, x, z, face, gate, posts: {...}, bays: [...], seats, beds,
              fire, mast, fuel, stash, cage, w(lx, lz) -> world point }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI, HP = PI / 2;
  const camps = [];

  // ---- WHERE ---------------------------------------------------------------
  function sites() {
    const F = CBZ.frontier && CBZ.frontier.reserved;
    if (F) return F.filter(function (q) { return q.kind === "camp"; }).map(function (q) {
      // the desert highway runs north and south at one x (places.js): that way out
      const cps = F.filter(function (c) { return c.kind === "checkpoint"; });
      let rd = null, bd = 1e9;
      cps.forEach(function (c) { const d = Math.abs(c.z - q.z); if (d < bd) { bd = d; rd = { x: c.x, z: q.z }; } });
      return { id: q.id.replace("camp-", ""), x: q.x, z: q.z, road: rd };
    });
    return (CBZ.desertCamps || []).slice();
  }
  // the sand's height: the formula (cheap: who can see whom over a dune) ...
  function ground(x, z) {
    if (CBZ.frontier && CBZ.floorAt) { const y = +CBZ.floorAt(x, z); return isFinite(y) ? y : 0; }
    const f = CBZ.desertCamps && CBZ.desertCamps.ground;
    return f ? f(x, z) : 0;
  }
  // ... and the surface as it is drawn (flat triangles 7 m wide: a rut pressed
  // into the formula would hang in the air on one side of a crest)
  function drawn(x, z) {
    if (CBZ.desertTerrainHeightAt && CBZ.cityGroundHeightAt) return CBZ.cityGroundHeightAt(x, z);
    return ground(x, z);
  }
  function lcg(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  }
  function h01(a, b) { let n = Math.imul((a * 73856093) ^ (b * 19349663), 2654435761) >>> 0; n ^= n >>> 15; return ((Math.imul(n, 2246822519) >>> 0) % 10007) / 10007; }
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
  /* CLOTH AND ANYTHING ELSE THAT IS A SURFACE: f(u, v) -> [x, y, z] over nu x nv
     cells, ink(u, v, i, j) -> its colour or null for a hole, into a baker. The
     normal is the surface's own, so a sag is lit as a sag. */
  function sheet(B, nu, nv, f, ink) {
    const e = 1e-3;
    function n(u, v) { const a = f(u - e, v), b = f(u + e, v), c = f(u, v - e), d = f(u, v + e); V1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); V2.set(d[0] - c[0], d[1] - c[1], d[2] - c[2]); V1.cross(V2).normalize(); return [V1.x, V1.y, V1.z]; }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const u0 = i / nu, u1 = (i + 1) / nu, v0 = j / nv, v1 = (j + 1) / nv, k = ink((u0 + u1) / 2, (v0 + v1) / 2, i, j);
      if (k == null) continue;
      const q = [[u0, v0], [u0, v1], [u1, v1], [u0, v0], [u1, v1], [u1, v0]];
      for (let m = 0; m < 6; m++) { const p = f(q[m][0], q[m][1]), w = n(q[m][0], q[m][1]); B.P.push(p[0], p[1], p[2]); B.N.push(w[0], w[1], w[2]); B.C.push(((k >> 16) & 255) / 255, ((k >> 8) & 255) / 255, (k & 255) / 255); }
    }
    return B;
  }
  function mix(a, b, t) { const c = function (s) { return Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); }; return (c(16) << 16) | (c(8) << 8) | c(0); }
  /* THEIR MARK: a bird far off, the way anybody draws one: two strokes of a brush
     that meet low in the middle, thin at the tips. No letter, no emblem of
     anybody's. (u, v) in the cloth, 0..1. */
  function mark(u, v) {
    const t = (u - 0.5) / 0.4, w = Math.abs(t);
    return w < 1 && Math.abs(v - (0.36 + 0.33 * Math.sin(PI * Math.pow(w, 0.72)) + (t < 0 ? 0.04 * w : 0))) < 0.085 * (1.1 - w * 0.8);
  }

  // ---- THE PIECES (each drawn once, about its own middle, y = 0 its foot) ----
  const cache = {};
  function once(k, fn) { return cache[k] || (cache[k] = fn()); }
  const RUST = [0x6d3b22, 0x7b4a2c, 0x59331f, 0x84552f], SOOT = 0x2b2724, STEEL = 0x4b4a47, SAND = 0xb99f6e, CANVAS = 0x8d7d58, OLIVE = 0x5d6042, WOOD = 0x7a5a38, TIN = 0x8b8378;
  /* A CAR THAT WAS LEFT. Burnt through and stripped: the shell on its rims, the
     glass gone, the roof down a hand where the pillars went soft. v 0 a saloon,
     1 a pickup. Nose along +x. */
  function hulk(v) {
    return once("hulk" + v, function () {
      const B = CBZ.kerbBake(), r = RUST[v], r2 = RUST[(v + 2) % 4], L = v ? 4.9 : 4.5, W = 1.78;
      B.box(L, 0.34, W, r, 0, 0.42, 0, 0.012, 0, 0.02);                                    // the sill and floor
      B.box(1.25, 0.26, W * 0.96, r2, L / 2 - 0.66, 0.7, 0, 0.02, 0, -0.05);                // the hood, sprung
      B.box(v ? 1.85 : 1.0, v ? 0.12 : 0.26, W * 0.96, r2, -L / 2 + (v ? 0.95 : 0.52), v ? 0.62 : 0.7, 0, 0, 0, 0.03);
      if (v) for (const s of [-1, 1]) B.box(1.85, 0.42, 0.07, r, -L / 2 + 0.95, 0.82, s * (W / 2 - 0.05), 0.03 * s, 0, 0);
      const cx = v ? 0.28 : -0.05, cl = v ? 1.35 : 1.95;
      for (const s of [-1, 1]) {
        B.box(cl + 0.5, 0.36, 0.08, r, cx, 0.76, s * (W / 2 - 0.05), 0.03 * s, 0, 0);       // the doors
        B.box(0.09, 0.62, 0.07, SOOT, cx + cl / 2, 1.18, s * (W / 2 - 0.16), 0.12 * s, 0, 0.42);
        B.box(0.09, 0.58, 0.07, SOOT, cx - cl / 2, 1.18, s * (W / 2 - 0.16), 0.12 * s, 0, -0.3);
        B.box(0.08, 0.56, 0.07, SOOT, cx - 0.05, 1.18, s * (W / 2 - 0.13), 0.12 * s, 0, 0);
        for (const e of [-1, 1]) B.cyl(0.27, 0.27, 0.17, 12, STEEL, e * (L / 2 - 0.85), 0.25, s * (W / 2 - 0.12), HP, 0, 0);
      }
      B.box(cl - 0.42, 0.05, W - 0.42, r2, cx - 0.04, 1.43, 0, 0.05, 0, -0.04);             // the roof, sagging
      B.box(0.5, 0.42, 0.5, SOOT, cx + 0.1, 0.8, 0.38); B.box(0.5, 0.42, 0.5, SOOT, cx + 0.1, 0.8, -0.38);        // seat frames
      B.box(0.12, 0.18, W * 0.9, STEEL, L / 2 + 0.02, 0.5, 0, 0, 0.05, 0);
      B.box(1.1, 0.02, W * 0.8, SOOT, L / 2 - 0.7, 0.845, 0, 0.02, 0, -0.05); B.box(0.9, 0.02, W * 0.7, 0x35302b, cx, 1.462, 0.05, 0.05, 0, -0.04);         // where it burnt
      B.box(L * 0.8, 0.12, 0.16, STEEL, 0, 0.22, 0); for (const e of [-1, 1]) B.cyl(0.05, 0.05, W * 0.8, 6, STEEL, e * (L / 2 - 0.85), 0.25, 0, HP, 0, 0); // shaft and axles
      B.box(0.9, 0.1, 0.5, 0x3a3632, -L / 2 + 0.9, 0.2, 0.3);
      return B.geo();
    });
  }
  function bags() {          // a wall of sandbags, 2.4 m, breast high to a kneeling man
    return once("bags", function () {
      const B = CBZ.kerbBake();
      for (let y = 0; y < 5; y++) for (let i = 0; i < 5 - (y & 1); i++) {
        const c = (i * 7 + y * 3) % 3;
        B.sph(0.27, 6, 4, [SAND, 0xa98f60, 0xc4ab7b][c], (i - 2 + (y & 1) * 0.5) * 0.5, 0.12 + y * 0.185, ((i * 5 + y) % 3 - 1) * 0.02, 1.02, 0.42, 0.72);
      }
      return B.geo();
    });
  }
  function tin() {           // corrugated sheet on two posts
    return once("tin", function () {
      const B = CBZ.kerbBake();
      for (const s of [-1, 1]) B.box(0.09, 2.0, 0.09, WOOD, s * 1.0, 1.0, 0.06, 0, 0, 0.02 * s);
      for (let i = 0; i < 14; i++) B.box(0.165, 1.7, 0.02, i % 3 === 1 ? 0x7d5a40 : i & 1 ? TIN : 0x7a7369, -1.05 + i * 0.162, 1.0, i & 1 ? 0.02 : 0, 0, 0, 0.015);
      return B.geo();
    });
  }
  function tyres() {
    return once("tyres", function () {
      const B = CBZ.kerbBake();
      for (let k = 0; k < 4; k++) B.cyl(0.36, 0.36, 0.22, 14, k & 1 ? 0x26241f : 0x1d1c1a, (k % 2) * 0.05, 0.12 + k * 0.225, (k % 3) * 0.03);
      for (let k = 0; k < 2; k++) B.cyl(0.36, 0.36, 0.22, 14, 0x211f1c, 0.72, 0.12 + k * 0.225, 0.1);
      return B.geo();
    });
  }
  function drum(hex) {
    return once("drum" + hex, function () {
      const B = CBZ.kerbBake();
      B.cyl(0.29, 0.29, 0.88, 14, hex, 0, 0.44, 0);
      for (const y of [0.05, 0.3, 0.58, 0.84]) B.cyl(0.302, 0.302, 0.03, 14, 0x3c3a37, 0, y, 0);
      B.cyl(0.04, 0.04, 0.03, 8, 0x2a2927, 0.16, 0.89, 0.06);
      return B.geo();
    });
  }
  function jerry() {
    return once("jerry", function () {
      const B = CBZ.kerbBake();
      B.box(0.34, 0.42, 0.16, OLIVE, 0, 0.22, 0); B.box(0.2, 0.04, 0.05, OLIVE, -0.02, 0.47, 0); B.cyl(0.03, 0.03, 0.08, 8, STEEL, 0.12, 0.46, 0);
      B.box(0.24, 0.26, 0.17, 0x4f5238, 0, 0.2, 0);
      return B.geo();
    });
  }
  function crate(hex) {
    return once("crate" + hex, function () {
      const B = CBZ.kerbBake();
      B.box(1.1, 0.34, 0.44, hex, 0, 0.18, 0); B.box(1.14, 0.05, 0.48, 0x55492f, 0, 0.36, 0);
      for (const s of [-1, 1]) { B.box(0.06, 0.36, 0.47, 0x4a3f28, s * 0.38, 0.18, 0); B.box(0.03, 0.05, 0.16, 0xb59a64, s * 0.565, 0.24, 0); }
      return B.geo();
    });
  }
  function firePit() {
    return once("fire", function () {
      const B = CBZ.kerbBake();
      for (let i = 0; i < 10; i++) { const a = i * PI / 5; B.sph(0.17, 6, 5, [0x7d7466, 0x6b6357, 0x8c8272][i % 3], Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62, 1.1, 0.75, 0.9); }
      B.cyl(0.52, 0.56, 0.05, 14, 0x211c18, 0, 0.03, 0);
      for (let i = 0; i < 5; i++) { const a = i * 1.257; B.cyl(0.045, 0.05, 0.72, 7, i & 1 ? 0x3a2a1c : 0x241a12, Math.cos(a) * 0.16, 0.2, Math.sin(a) * 0.16, 0.9 * Math.sin(a), 0, -0.9 * Math.cos(a)); }
      // the pot on its three legs
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; B.cyl(0.018, 0.018, 1.25, 5, 0x3b3936, Math.cos(a) * 0.36, 0.58, Math.sin(a) * 0.36, 0.55 * Math.sin(a), 0, -0.55 * Math.cos(a)); }
      B.cyl(0.19, 0.15, 0.22, 12, 0x24211f, 0, 0.62, 0);
      return B.geo();
    });
  }
  function mast() {          // 13 m of lattice, three guys, a whip and a dipole
    return once("mast", function () {
      const B = CBZ.kerbBake(), H = 13, n = 11;
      const leg = [0, 1, 2].map(function (i) { const a = i * 2.094; return [Math.cos(a) * 0.19, Math.sin(a) * 0.19]; });
      leg.forEach(function (p) { B.cyl(0.022, 0.026, H, 6, 0x8f8a80, p[0], H / 2, p[1]); });
      for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) {
        const a = leg[i], b = leg[(i + 1) % 3], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
        B.box(0.34, 0.018, 0.018, k & 1 ? 0x8a3b2c : 0x99938a, mx, (k + 0.5) * H / n, mz, 0, yaw, k & 1 ? 0.7 : -0.7);
      }
      B.cyl(0.012, 0.02, 2.6, 5, 0x2f2d2a, 0, H + 1.2, 0); B.box(2.2, 0.02, 0.02, 0x2f2d2a, 0, H - 0.6, 0);
      B.cyl(0.5, 0.56, 0.16, 10, 0x8c8575, 0, 0.08, 0);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 1.05, r = 3.7, h = H * 0.86, L = Math.hypot(r, h), t = Math.atan2(r, h);
        B.cyl(0.009, 0.009, L, 4, 0x3a3835, Math.cos(a) * r / 2, h / 2, Math.sin(a) * r / 2, -Math.sin(a) * t, 0, Math.cos(a) * t);
        B.box(0.08, 0.3, 0.08, STEEL, Math.cos(a) * r, 0.1, Math.sin(a) * r);
      }
      return B.geo();
    });
  }
  function radioDesk() {
    return once("radio", function () {
      const B = CBZ.kerbBake();
      B.box(1.5, 0.05, 0.7, WOOD, 0, 0.74, 0); for (const x of [-0.68, 0.68]) for (const z of [-0.28, 0.28]) B.box(0.06, 0.72, 0.06, 0x5f4529, x, 0.36, z);
      B.box(0.52, 0.26, 0.34, OLIVE, -0.3, 0.9, -0.06); B.box(0.46, 0.2, 0.02, 0x23261c, -0.3, 0.9, 0.12);
      for (let i = 0; i < 4; i++) B.cyl(0.022, 0.022, 0.03, 8, 0xb0a68c, -0.46 + i * 0.1, 0.85, 0.14, HP, 0, 0);
      B.box(0.3, 0.2, 0.24, 0x2c2b29, 0.26, 0.87, -0.1); B.cyl(0.03, 0.03, 0.14, 8, 0x1f1e1c, 0.1, 0.79, 0.2, 0, 0, HP);
      B.box(0.42, 0.012, 0.3, 0xd5c79c, 0.52, 0.772, 0.12, 0, 0.3, 0);                      // a road map, folded wrong
      return B.geo();
    });
  }
  function bench() {         // a door on two drums, a rifle in pieces on a cloth
    return once("bench", function () {
      const B = CBZ.kerbBake();
      for (const s of [-1, 1]) B.cyl(0.29, 0.29, 0.72, 12, s < 0 ? 0x5b4a33 : 0x41503f, s * 0.72, 0.36, 0);
      B.box(2.05, 0.05, 0.82, 0x6a6257, 0, 0.75, 0); B.box(1.1, 0.012, 0.6, 0x9b8a62, 0.05, 0.782, 0);
      B.box(0.42, 0.05, 0.06, 0x2b2b2d, -0.15, 0.81, -0.1); B.cyl(0.012, 0.012, 0.42, 6, 0x2b2b2d, 0.3, 0.8, -0.12, 0, 0, HP);
      B.box(0.26, 0.09, 0.035, WOOD, -0.42, 0.82, 0.08, 0, 0.3, 0); B.box(0.05, 0.03, 0.17, 0x3a3936, 0.22, 0.8, 0.12, 0, 0.5, 0); B.cyl(0.035, 0.035, 0.12, 8, 0x8a7440, 0.62, 0.84, 0.1);
      return B.geo();
    });
  }
  function stool() { return once("stool", function () { const B = CBZ.kerbBake(); B.box(0.46, 0.38, 0.36, WOOD, 0, 0.2, 0); B.box(0.5, 0.05, 0.4, 0x8b6c45, 0, 0.42, 0); return B.geo(); }); }
  function cage() {          // 2.6 x 2.2: pipe, mesh, a tin roof, a chain on the door
    return once("cage", function () {
      const B = CBZ.kerbBake(), L = 2.6, D = 2.2, H = 2.05, P = 0x54504a;
      for (const x of [-L / 2, L / 2]) for (const z of [-D / 2, D / 2]) B.cyl(0.035, 0.035, H, 7, P, x, H / 2, z);
      for (const y of [0.05, 1.0, H]) { for (const z of [-D / 2, D / 2]) B.box(L, 0.04, 0.04, P, 0, y, z); for (const x of [-L / 2, L / 2]) B.box(0.04, 0.04, D, P, x, y, 0); }
      for (let i = 1; i < 11; i++) { const x = -L / 2 + i * L / 11; for (const z of [-D / 2, D / 2]) B.box(0.014, H, 0.014, 0x6d675e, x, H / 2, z); }
      for (let i = 1; i < 9; i++) { const z = -D / 2 + i * D / 9; for (const x of [-L / 2, L / 2]) B.box(0.014, H, 0.014, 0x6d675e, x, H / 2, z); }
      for (let i = 0; i < 9; i++) B.box(0.32, 0.02, D + 0.3, i & 1 ? TIN : 0x776f64, -L / 2 + 0.14 + i * 0.3, H + 0.06, 0, 0.03, 0, 0);
      B.box(0.1, 0.12, 0.06, 0xa88d4a, L * 0.22, 1.0, D / 2 + 0.04); B.box(1.7, 0.05, 0.7, 0x6f6449, -0.2, 0.03, -0.5);
      return B.geo();
    });
  }
  /* A TENT A MAN STANDS UP IN: ridge along x, the mouth in +z. Canvas and frame
     apart (the canvas is drawn from both sides). The cloth hangs: between ridge
     and eave it sags, the walls belly, and the sand has crept up the hem. */
  const TENT = { L: 4.2, D: 3.1, EH: 1.72, RH: 2.6 };
  function tent(hex) {
    return once("tent" + hex, function () {
      const C = CBZ.kerbBake(), G = CBZ.kerbBake(), hl = TENT.L / 2, hd = TENT.D / 2, EH = TENT.EH, RH = TENT.RH, DUST = 0xb29a6c;
      const ink = function (low) { return function (u, v, i, j) { const k = 0.9 + 0.16 * h01(i * 3 + (low ? 7 : 1), j + 11); return mix(mix(hex, 0x4a4431, 1.06 - k), DUST, low ? Math.max(0, 0.75 - v * 1.5) : 0.1 + 0.12 * (i % 2)); }; };
      for (const s of [-1, 1]) sheet(C, 9, 4, function (u, v) { const w = v * (hd + 0.2); return [(u - 0.5) * (TENT.L + 0.26), RH + 0.03 - (RH - EH) * w / hd - 0.09 * Math.sin(PI * v) * (0.55 + 0.45 * Math.abs(Math.sin(3 * PI * u))), s * w]; }, ink(false));
      sheet(C, 8, 4, function (u, v) { return [(u - 0.5) * TENT.L, v * EH, -hd - 0.07 * Math.sin(PI * v) * Math.abs(Math.sin(2 * PI * u))]; }, ink(true));
      for (const s of [-1, 1]) {
        sheet(C, 8, 5, function (u, v) { const z = (u - 0.5) * TENT.D; return [s * (hl + 0.05 * Math.sin(PI * v) * Math.sin(PI * u)), v * (EH + (RH - EH) * (1 - Math.abs(z) / hd)), z]; }, ink(true));
        sheet(C, 4, 4, function (u, v) { return [s * (0.86 + u * (hl - 0.86)), v * EH, hd + 0.06 * Math.sin(PI * v) * Math.sin(PI * u)]; }, ink(true));
        C.cyl(0.07, 0.1, EH * 0.9, 7, mix(hex, 0x4a4431, 0.25), s * 0.86, EH * 0.5, hd + 0.05, 0, 0, 0.03 * s);              // the flap, tied back
      }
      for (const s of [-1, 1]) { G.cyl(0.035, 0.04, RH, 7, WOOD, s * (hl - 0.08), RH / 2, 0); for (const z of [-1, 1]) { G.cyl(0.011, 0.011, 1.75, 5, 0xcbbf9d, s * (hl + 0.42), 0.88, z * (hd + 0.1), 0, 0, s * 0.42); G.box(0.05, 0.26, 0.05, STEEL, s * (hl + 0.8), 0.09, z * (hd + 0.1), 0, 0, s * 0.3); } }
      G.cyl(0.028, 0.028, TENT.L, 6, WOOD, 0, RH - 0.02, 0, 0, 0, HP);
      // the floor: a mat, a rug at the mouth with its stripes
      G.box(TENT.L - 0.25, 0.015, TENT.D - 0.2, 0x6b5b3c, 0, 0.01, 0); G.box(1.5, 0.02, 0.95, 0x6e2c26, 0.2, 0.016, hd - 0.35); for (const x of [-0.42, -0.2, 0.6, 0.82]) G.box(0.07, 0.022, 0.95, 0xb99a5a, x, 0.0165, hd - 0.35);
      // a cot along the back: canvas on crossed legs, a blanket kicked down, a pack, a crate with a lamp on it
      G.box(1.95, 0.05, 0.74, 0x7d7350, -0.35, 0.42, -hd + 0.62);
      sheet(G, 6, 4, function (u, v) { return [-1.28 + u * 1.0, 0.455 + 0.05 * Math.sin(u * 9) * Math.sin(v * 7) + 0.03, -hd + 0.24 + v * 0.78]; }, function (u, v, i, j) { return j === 1 ? 0x8a5a3c : 0x5f3a30; });
      G.box(0.4, 0.1, 0.5, 0xa79a77, 0.42, 0.5, -hd + 0.62);
      for (const x of [-1.2, 0.5]) for (const s of [-1, 1]) G.box(0.04, 0.6, 0.04, WOOD, x, 0.22, -hd + 0.62, s * 0.85, 0, 0);
      G.sph(0.24, 8, 6, OLIVE, 1.45, 0.24, -hd + 0.5, 0.9, 1.05, 0.7); G.box(0.5, 0.34, 0.36, WOOD, 1.4, 0.18, 0.2); G.cyl(0.05, 0.06, 0.16, 8, 0x3b3a36, 1.4, 0.43, 0.2); G.cyl(0.04, 0.04, 0.08, 8, 0xd8b46a, 1.4, 0.55, 0.2);
      return { canvas: C.geo(), gear: G.geo() };
    });
  }
  /* A SHEET OVER POLES, w along x and d along z. net: torn strips of scrim on
     string, what hides a truck from the air; else one worn tarpaulin. */
  function cover(w, d, h, net) {
    return once("cover" + [w, d, h, net], function () {
      const C = CBZ.kerbBake(), G = CBZ.kerbBake(), nu = Math.round(w / (net ? 0.36 : 0.6)), nv = Math.round(d / (net ? 0.36 : 0.6)), seed = Math.round(w * 10 + d);
      const top = function (u, v) { return h - (net ? 0.55 : 0.3) * Math.pow(Math.sin(PI * u) * Math.sin(PI * v), 0.7) - 0.25 * (1 - v) + (net ? 0.07 * Math.sin(u * 23) * Math.sin(v * 19) : 0); };
      const f = function (u, v) { u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v)); return [(u - 0.5) * w, top(u, v), (v - 0.5) * d]; };
      sheet(C, nu, nv, f, net ? function (u, v, i, j) { if (h01(i + seed, j * 3) < 0.15) return null; const n = Math.sin(u * w * 1.5 + 2 * Math.sin(v * d * 0.9 + seed)) * Math.sin(v * d * 1.4 + 1.7 * Math.sin(u * w * 0.8)); return mix(n > 0.32 ? 0x66663f : n > -0.18 ? 0x958455 : 0x594c34, 0xb29a6c, 0.16 * h01(j, i)); }
        : function (u, v, i, j) { return mix(0x86784f, 0xb29a6c, 0.5 * h01(i, j + 5)); });
      if (net) for (let i = 0; i < nu * 2; i++) { const u = h01(i, 5 + seed), v = h01(i, 9 + seed), p = f(u, v), L = 0.18 + 0.4 * h01(i, 3); C.box(0.09, L, 0.012, i % 3 ? 0x6b6a45 : 0x8d7d50, p[0], p[1] - L / 2, p[2], 0, i, 0.1); }       // the ends that hang
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const y = top(x < 0 ? 0 : 1, z < 0 ? 0 : 1); G.cyl(0.035, 0.045, y, 6, WOOD, x * w / 2, y / 2, z * d / 2, 0, 0, 0); G.cyl(0.009, 0.009, 1.5, 4, 0xcbbf9d, x * (w / 2 + 0.36), y - 0.68, z * d / 2, 0, 0, x * 0.5); }
      return { canvas: C.geo(), gear: G.geo() };
    });
  }
  function flag() {          // 5.4 m of pipe and a yard and a half of red cloth with the bird on it
    return once("flag", function () {
      const C = CBZ.kerbBake(), G = CBZ.kerbBake();
      G.cyl(0.03, 0.045, 5.4, 8, 0x8a8478, 0, 2.7, 0); G.cyl(0.32, 0.4, 0.3, 9, 0x8c8575, 0, 0.15, 0); G.sph(0.05, 7, 5, 0x5b574e, 0, 5.42, 0, 1, 1, 1);
      sheet(C, 26, 16, function (u, v) { return [0.05 + u * 1.75, 4.2 + v * 1.12 - 0.16 * u * u, 0.17 * u * Math.sin(u * 7.5 + v * 0.8)]; },
        function (u, v, i, j) { return i > 22 && h01(i, j) < 0.35 * (i - 22) ? null : mark(u, v) ? 0xd9cda6 : mix(0x74281f, 0x4d1a15, h01(i >> 1, j >> 1) * 0.45); });
      return { canvas: C.geo(), gear: G.geo() };
    });
  }
  function board() {         // the same bird on a sheet of tin, wired to a drum, where a driver meets it
    return once("board", function () {
      const B = CBZ.kerbBake(), nu = 22, nv = 16;
      B.cyl(0.29, 0.29, 0.88, 14, 0x5e554a, 0, 0.44, 0); B.box(0.07, 1.2, 0.07, WOOD, 0, 1.15, 0.02);
      for (const s of [1, -1]) sheet(B, nu, nv, function (u, v) { return [(u - 0.5) * 1.25 * s, 1.02 + v * 0.86 + (u - 0.5) * 0.06, 0.07 * s * 0.4 + 0.05]; }, function (u, v, i, j) { return s > 0 && mark(u, v) ? 0x6e241c : h01(i, j) < 0.1 ? 0x8a5f3f : 0xa39a88; });
      return B.geo();
    });
  }
  function water() {         // a drum on a timber stand, a tap, a bucket under it
    return once("water", function () {
      const B = CBZ.kerbBake();
      for (const x of [-0.5, 0.5]) for (const z of [-0.32, 0.32]) B.box(0.09, 1.0, 0.09, WOOD, x, 0.5, z); for (const z of [-0.32, 0.32]) B.box(1.2, 0.08, 0.1, WOOD, 0, 0.98, z); B.box(1.05, 0.06, 0.07, WOOD, 0, 0.45, 0.32, 0, 0, 0.5);
      B.cyl(0.36, 0.36, 1.15, 14, 0x3f6a86, 0, 1.36, 0, 0, 0, HP); for (const x of [-0.5, 0, 0.5]) B.cyl(0.372, 0.372, 0.04, 14, 0x34566c, x, 1.36, 0, 0, 0, HP);
      B.cyl(0.02, 0.02, 0.16, 6, 0xa88d4a, 0.3, 1.02, 0.42, HP, 0, 0); B.cyl(0.17, 0.13, 0.28, 12, 0x6d6a62, 0.3, 0.14, 0.5);
      return B.geo();
    });
  }
  function washing(len) {    // a line between two poles and what four men own
    return once("wash" + len, function () {
      const C = CBZ.kerbBake(), G = CBZ.kerbBake(), INK = [0x6a6b52, 0xb7a98a, 0x4d4a44, 0x7c3b30, 0x8c8263];
      for (const s of [-1, 1]) G.cyl(0.035, 0.04, 2.0, 6, WOOD, s * len / 2, 1.0, 0);
      G.box(len, 0.012, 0.012, 0xcbbf9d, 0, 1.92, 0);
      for (let i = 0; i < 5; i++) { const x = (i - 2) * len / 5.6, w = i === 3 ? 0.95 : 0.52, h = i % 2 ? 0.66 : 0.95; sheet(C, 5, 5, function (u, v) { return [x + (u - 0.5) * w * (i === 1 && v < 0.75 ? 0.7 : 1), 1.91 - (1 - v) * h, 0.05 * Math.sin(u * 6 + i) * (1 - v)]; }, function (u, v, a, b) { return i % 2 === 0 && a === 2 && b < 3 && h > 0.9 ? null : mix(INK[i], 0xb29a6c, 0.12 * h01(a, b + i)); }); }
      return { canvas: C.geo(), gear: G.geo() };
    });
  }
  function litter(k) {       // tins, a crushed box, a holed can: what is kicked round a fire
    return once("litter" + k, function () {
      const B = CBZ.kerbBake();
      for (let i = 0; i < 7; i++) { const a = h01(i, k) * 6.3, r = 0.3 + h01(i, k + 9) * 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r; if (i % 3 === 2) B.box(0.24, 0.07, 0.17, 0x9c7f55, x, 0.035, z, 0, a, 0); else B.cyl(0.036, 0.036, 0.11, 8, [0xa8a296, 0x8a3b2c, 0x6b6f58][i % 3], x, 0.037, z, HP, 0, a); }
      return B.geo();
    });
  }

  let truckArt = null;
  function truckKit() {
    if (truckArt) return truckArt;
    const B = CBZ.kerbBake(), C = CBZ.kerbBake(), add = function (D, g, x, y, z, k, ry) { const q = g.clone(); q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), new THREE.Vector3(k, k, k))); const p = q.attributes; for (let i = 0; i < p.position.array.length; i++) { D.P.push(p.position.array[i]); D.N.push(p.normal.array[i]); D.C.push(p.color.array[i]); } };
    // (x to the car's left, z ahead, y from the bed's floor; the bed runs 1.7 m back from z = 0)
    const f = flag(); add(B, f.gear, 0.82, 0.0, -1.55, 0.38, 0); add(C, f.canvas, 0.82, 0.0, -1.55, 0.38, 2.6);
    for (let i = 0; i < 5; i++) B.sph(0.2, 6, 4, i & 1 ? SAND : 0xa98f60, -0.52 + (i % 3) * 0.52 + (i > 2 ? 0.26 : 0), 0.09 + (i > 2 ? 0.15 : 0), -0.14, 1.3, 0.45, 0.8);
    add(B, jerry(), -0.7, 0, -1.5, 1, 1.57); add(B, jerry(), -0.7, 0, -1.22, 1, 1.57);
    truckArt = { gear: B.geo(), cloth: C.geo(), door: null };
    const D = CBZ.kerbBake(); sheet(D, 30, 20, function (u, v) { return [0, v * 0.60, (0.5 - u) * 0.92]; }, function (u, v, i, j) { return mark(u, v) && h01(i, j) > 0.06 ? 0x5e1c16 : null; });
    truckArt.door = D.geo();
    [truckArt.gear, truckArt.cloth, truckArt.door].forEach(function (g) { g._shared = true; });
    return truckArt;
  }
  /* dress a car as one of theirs. bed: { z1, floorY } (playercars.js partCtx.bed), w: its width */
  function dressTruck(host, bed, w) {
    mats(); const K = truckKit(), g = new THREE.Group(); g.name = "kites-truck";
    const a = new THREE.Mesh(K.gear, matS), b = new THREE.Mesh(K.cloth, matC); a.position.set(0, bed.floorY, bed.z1); b.position.copy(a.position); a.castShadow = b.castShadow = true; g.add(a, b);
    for (const s of [-1, 1]) { const d = new THREE.Mesh(K.door, matC); d.position.set(s * (w / 2 + 0.004), 0.58, 0.36); g.add(d); }
    host.add(g); return g;
  }

  // ---- MATERIALS -------------------------------------------------------------
  let matS = null, matC = null, matR = null;
  function mats() {
    if (matS) return;
    matS = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); matS._shared = true;
    matC = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }); matC._shared = true;
    matR = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); matR._shared = true;
  }

  /* THE TRACKS. Two ruts from the gate to the road. They go where a driver
     would: over a 7 m lattice of the sand between the two, the cheapest way is
     found (a slope costs by its square, a side slope too, a crest is gone round),
     and rounded off. The path is kept (`camp.path`, gate first): it is also how a
     pickup of theirs gets home without asking a road. */
  const tracks = {};
  function frameOf(site) {
    const face = site.road ? Math.atan2(site.road.x - site.x, site.road.z - site.z) : (site.face || 0), cs = Math.cos(face), sn = Math.sin(face);
    return { x: site.x, z: site.z, road: site.road || null, face: face, w: function (lx, lz) { return { x: site.x + lx * cs + lz * sn, z: site.z - lx * sn + lz * cs }; } };
  }
  function track(site) { const k = site.id + ":" + Math.round(site.x); return tracks[k] || (tracks[k] = trackPath(frameOf(site))); }
  function trackPath(camp) {
    const g = camp.w(0, 15), g1 = camp.w(0, 40), r = camp.road; if (!r) return [g, g1];
    return findPath(g1, r, { lead: g, bar: [{ x: camp.x, z: camp.z, r: 33 }] });            // (round the camp, not through its wall)
  }
  /* THE CHEAPEST WAY A TRUCK CAN DRIVE from a to b over the sand. o.bar: circles
     it may not enter; o.cost(x, z): what a metre there costs besides (1 is a
     metre more); o.cell, o.pad: the lattice and how far round the two it looks. */
  function findPath(a0, b0, o) {
    const C = o.cell || 7, pad = o.pad || 84, bar = o.bar || [], x0 = Math.min(a0.x, b0.x) - pad, z0 = Math.min(a0.z, b0.z) - pad, nx = Math.ceil((Math.max(a0.x, b0.x) + pad - x0) / C), nz = Math.ceil((Math.max(a0.z, b0.z) + pad - z0) / C), N = nx * nz;
    const H = new Float32Array(N).fill(NaN), h = function (i, k) { const q = k * nx + i; if (H[q] !== H[q]) H[q] = ground(x0 + i * C, z0 + k * C); return H[q]; };
    const X = new Float32Array(N).fill(NaN), extra = function (q, x, z) { if (!o.cost) return 0; if (X[q] !== X[q]) X[q] = o.cost(x, z); return X[q]; };
    const D = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), heap = [], done = new Uint8Array(N);
    const push = function (q, d) { let c = heap.length; heap.push([d, q]); while (c) { const u = (c - 1) >> 1; if (heap[u][0] <= heap[c][0]) break; const t = heap[u]; heap[u] = heap[c]; heap[c] = t; c = u; } };
    const pop = function () { const top = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let c = 0; for (;;) { let m = c; const a = 2 * c + 1, b = a + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === c) break; const t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m; } } return top; };
    const at = function (q) { return Math.round((q.z - z0) / C) * nx + Math.round((q.x - x0) / C); }, s = at(a0), e = at(b0);
    D[s] = 0; push(s, 0);
    while (heap.length) {
      const q = pop()[1]; if (done[q]) continue; done[q] = 1; if (q === e) break;
      const i = q % nx, k = (q / nx) | 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const ii = i + a, kk = k + b; if ((!a && !b) || ii < 1 || kk < 1 || ii >= nx - 1 || kk >= nz - 1) continue;
        const x = x0 + ii * C, z = z0 + kk * C; let shut = false; for (let m = 0; m < bar.length; m++) if (Math.hypot(x - bar[m].x, z - bar[m].z) < bar[m].r) { shut = true; break; } if (shut) continue;
        const L = C * Math.hypot(a, b), up = Math.abs(h(ii, kk) - h(i, k)) / L, lean = Math.abs(h(ii + b, kk - a) - h(ii - b, kk + a)) / (2 * L);
        const d = D[q] + L * (1 + 60 * up * up + 40 * lean * lean + (up > 0.32 || lean > 0.36 ? 30 : 0) + extra(kk * nx + ii, x, z)) + 0.4 * Math.max(0, h(ii, kk)), n = kk * nx + ii;
        if (d < D[n]) { D[n] = d; from[n] = q; push(n, d); }
      }
    }
    let P = [{ x: b0.x, z: b0.z }];
    for (let q = from[e]; q >= 0 && q !== s; q = from[q]) P.push({ x: x0 + (q % nx) * C, z: z0 + ((q / nx) | 0) * C });
    P.push({ x: a0.x, z: a0.z }); if (o.lead) P.push(o.lead); P.reverse();
    for (let n = 0; n < 3; n++) { const R = [P[0]]; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; R.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 }); } R.push(P[P.length - 1]); P = R; }
    const out = [P[0]]; let need = 5; for (let i = 0; i + 1 < P.length; i++) { const L = Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); if ((need -= L) <= 0) { out.push(P[i + 1]); need = 5; } } if (out[out.length - 1] !== P[P.length - 1]) out.push(P[P.length - 1]);
    return out;
  }
  /* THE GROUND AS MEN LEAVE IT: one mesh on the sand, its alpha per vertex. The
     ruts; the earth trodden dark inside the wall, darkest round the fire and in
     the way to the gate; oil under the trucks; the scorch round a burnt wreck. */
  function soil(camp, P, spots, faint) {
    const pos = [], col = [], idx = [], rgba = function (hex, a) { col.push(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, a); };
    for (const old of faint ? [0] : [0, 1]) for (const s of [-1, 1]) for (let e = 0; e < 3; e++) {             // a rut: dark in the middle, lost at its edges; an older pair wanders beside it
      const b0 = pos.length / 3;
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, o = s * 0.78 + (e - 1) * 0.31 + 0.06 * Math.sin(i * 1.7 + s) + old * (1.6 + 1.5 * Math.sin(i * 0.31)) * Math.min(1, i / 9), x = P[i].x + (b.z - a.z) / L * o, z = P[i].z - (b.x - a.x) / L * o;
        pos.push(x, drawn(x, z) + 0.014, z); rgba(0x6a502d, e === 1 ? (faint ? 0.30 + 0.16 * Math.sin(i * 0.23) : old ? 0.36 : 0.74) * Math.min(1, (P.length - i) / 5 + 0.3) : 0);
        if (i && e) { const q = b0 + i, w = P.length; idx.push(q - 1 - w, q - w, q - 1, q - 1, q - w, q); }
      }
    }
    const blob = function (x, z, r, hex, a0, core) {                     // round, ragged, gone at the rim
      const b0 = pos.length / 3, nu = r > 8 ? 40 : 16, nv = r > 8 ? 9 : 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
        const t = i / nu * 2 * PI, v = j / nv, R = r * v * (1 + 0.13 * Math.sin(t * 3 + x) + 0.08 * Math.sin(t * 7 + z)), px = x + Math.sin(t) * R, pz = z + Math.cos(t) * R;
        pos.push(px, drawn(px, pz) + 0.006 + (r < 8 ? 0.004 : 0), pz); rgba(hex, v > 0.999 ? 0 : a0 * (core ? Math.pow(1 - v, 0.8) : (1 - v * v * v)) * (0.78 + 0.44 * h01(i + b0, j)));
        if (j) { const q = b0 + j * nu + i, w = b0 + j * nu + (i + 1) % nu; idx.push(q - nu, q, w - nu, q, w, w - nu); }
      }
    };
    if (camp) blob(camp.x, camp.z, 24, 0x8a6b41, 0.46, false);
    spots.forEach(function (q) { blob(q[0], q[1], q[2], q[3], q[4], true); });
    const g = new THREE.BufferGeometry(), nrm = new Float32Array(pos.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, matR); m.name = "kites-ground"; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 1;
    return m;
  }

  /* THE OLD TRACK: from the pumps, round behind the dunes, back to the highway past
     the last checkpoint. One pair of ruts nobody has driven for years, half blown
     over, and a leaning post where it leaves the pumps. militants.js finds the way
     and says why it is worth finding. */
  function oldTrack(P, parent) {
    mats(); const g = new THREE.Group(); g.name = "kites-old-track"; g.userData.dynamic = true; const m = soil(null, P, [], true); m.name = "old-track"; g.add(m);
    const B = CBZ.kerbBake(); B.box(0.1, 1.9, 0.1, WOOD, 0, 0.9, 0, 0, 0, 0.16); B.box(1.25, 0.24, 0.04, 0x8b6c45, 0.32, 1.52, 0.07, 0, 0, 0.12); B.box(0.3, 0.3, 0.035, 0x8b6c45, 0.94, 1.6, 0.07, 0, 0, 0.12 + PI / 4); for (let i = 0; i < 6; i++) B.box(0.09, 0.03, 0.045, 0x4a3422, -0.08 + i * 0.14, 1.49 + i * 0.017, 0.075, 0, 0, 0.12 + (i % 2) * 0.5);
    const a = P[0], b = P[Math.min(P.length - 1, 6)], f = Math.atan2(b.x - a.x, b.z - a.z), s = new THREE.Mesh(B.geo(), matS); s.position.set(a.x + Math.cos(f) * 2.6, drawn(a.x, a.z), a.z - Math.sin(f) * 2.6); s.rotation.y = f - HP; s.castShadow = true; g.add(s);
    (parent || (CBZ.city && CBZ.city.root) || CBZ.scene).add(g); return g;
  }

  // ---- STAND ONE UP ------------------------------------------------------------
  function build(site, parent) {
    if (!CBZ.kerbBake) return null;
    mats();
    const rng = lcg(Math.round(site.x * 13.7 + site.z * 7.9) ^ 0x4b17e5);
    const y0 = ground(site.x, site.z), face = site.road ? Math.atan2(site.road.x - site.x, site.road.z - site.z) : (site.face || 0);
    const cs = Math.cos(face), sn = Math.sin(face);
    const camp = { id: site.id, x: site.x, y: y0, z: site.z, face: face, road: site.road || null, r: 23, seats: [], beds: [], bays: [], posts: { gate: [], look: [], sit: [], sleep: [], cover: [], talk: [] },
      // camp frame -> world: +z out of the gate, +x to its left as you look out
      w: function (lx, lz) { return { x: site.x + lx * cs + lz * sn, z: site.z - lx * sn + lz * cs }; } };
    const solid = [], cloth = [], spots = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
    function block(lx, lz, hw, hd, yaw, h, tag, y) {
      if (!CBZ.colliders || !CBZ.orientedCollider) return;
      const p = camp.w(lx, lz), c = CBZ.orientedCollider(p.x, p.z, hw, hd, face + yaw, y0 + (y || 0), y0 + h);
      if (c) { c.tag = "kites:" + tag; CBZ.colliders.push(c); camp.solids.push(c); }
    }
    camp.solids = [];
    // put a piece down in camp space; o: { y, tilt (nose up), roll (onto its side), s, box: [half x, half z, height], tag }
    function put(list, geo, lx, lz, yaw, o) {
      o = o || {};
      const g = geo.index ? geo.toNonIndexed() : geo.clone(), p = camp.w(lx, lz), s = o.s || 1;
      M.compose(P.set(p.x, y0 + (o.y || 0), p.z), Q.setFromEuler(E.set(o.roll || 0, face + (yaw || 0), o.tilt || 0, "YZX")), S.set(s, s, s));
      g.applyMatrix4(M); list.push(g);
      if (o.box) block(lx, lz, o.box[0], o.box[1], yaw || 0, o.box[2], o.tag || "camp");
      return p;
    }
    function both(g, lx, lz, yaw, o) { put(cloth, g.canvas, lx, lz, yaw, o); return put(solid, g.gear, lx, lz, yaw, o); }
    function turn(lx, lz, yaw, dx, dz) { return [lx + dx * Math.cos(yaw) + dz * Math.sin(yaw), lz - dx * Math.sin(yaw) + dz * Math.cos(yaw)]; }

    // THE WALL: round from one side of the gate to the other. Every third wreck
    // has another on top, one lies on its side, one stands on its nose's rims
    const N = 15, A0 = 0.112, SP = 0.776, RW = 21.3;
    for (let i = 0; i < N; i++) {
      const a = (A0 + SP * (i + 0.5) / N) * 2 * PI, R = RW + (rng() - 0.5) * 0.9, lx = Math.sin(a) * R, lz = Math.cos(a) * R, k = i % 5, g = a + SP * PI / N;
      if (k === 4) { put(solid, tin(), lx, lz, a - 0.05, { box: [1.1, 0.12, 1.9], tag: "tin" }); const q = turn(lx, lz, a, 2.1, 0); put(solid, tyres(), q[0], q[1], rng() * 6, { box: [0.75, 0.5, 1.0], tag: "tyres" }); const w = turn(lx, lz, a, -2.2, 0.3); put(solid, bags(), w[0], w[1], a, { box: [1.25, 0.24, 1.0], tag: "bags" }); }
      else {
        const y = a + (rng() - 0.5) * 0.22, side = i === 7 || i === 13;
        if (side) put(solid, hulk(i & 1), lx, lz, y, { y: 0.88, roll: -HP + 0.06, box: [2.3, 0.75, 1.75], tag: "wreck" });
        else put(solid, hulk(i & 1), lx, lz, y, { box: [2.35, 0.9, i % 3 === 1 ? 2.35 : 1.35], tag: "wreck", y: -0.06, tilt: (rng() - 0.5) * 0.05 });
        if (!side && i % 3 === 1) put(solid, hulk((i + 1) & 1), lx, lz, y + 0.24 * (i & 2 ? 1 : -1), { y: 1.08, tilt: 0.05, roll: 0.04 });
        spots.push([camp.w(lx, lz).x, camp.w(lx, lz).z, 2.6, 0x3a3027, 0.4]);
      }
      const slew = (rng() - 0.5) * 0.12; if (i === 8) continue;            // (the hole behind the cage: a man wide, and no bags before it)
      put(solid, bags(), Math.sin(g) * (RW - 1.3), Math.cos(g) * (RW - 1.3), g + slew, { box: [1.25, 0.24, 1.0], tag: "bags" });
      camp.posts.cover.push(Object.assign(camp.w(Math.sin(g) * (RW - 2.5), Math.cos(g) * (RW - 2.5)), { face: face + g }));      // (kneeling behind them, looking out)
    }
    // THE GATE: bags each side, drums, and the bird where a driver meets it
    for (const s of [-1, 1]) { put(solid, bags(), s * 5.2, 20.6, s * 0.35, { box: [1.25, 0.24, 1.0], tag: "bags" }); put(solid, bags(), s * 7.6, 19.4, s * 0.6, { box: [1.25, 0.24, 1.0], tag: "bags" }); camp.posts.gate.push(Object.assign(camp.w(s * 5.3, 19.0), { face: face })); put(solid, drum(s < 0 ? 0x4c5a52 : 0x7a3a2b), s * 3.5, 21.3, 0, { box: [0.3, 0.3, 0.9], tag: "drum" }); }
    put(solid, board(), 4.6, 22.6, 0.25, { box: [0.3, 0.3, 0.9], tag: "drum" });

    // THE TENTS, mouths to the fire
    [[-1.32, 14.0, CANVAS], [-1.92, 14.4, 0x7f7a5c], [-2.5, 14.6, 0x95835c], [1.34, 14.2, 0x7f7a5c], [1.9, 14.5, CANVAS], [PI, 14.9, 0x6f6a4e]].forEach(function (t, i) {
      const lx = Math.sin(t[0]) * t[1], lz = Math.cos(t[0]) * t[1], yaw = t[0] + PI, head = i === 5, k = head ? 1.16 : 1, hl = TENT.L / 2 * k, hd = TENT.D / 2 * k;
      both(tent(t[2]), lx, lz, yaw, { s: k });
      let q = turn(lx, lz, yaw, 0, -hd); block(q[0], q[1], hl, 0.06, yaw, TENT.EH * k, "tent");
      for (const s of [-1, 1]) { q = turn(lx, lz, yaw, s * hl, 0); block(q[0], q[1], 0.06, hd, yaw, TENT.RH * k, "tent"); q = turn(lx, lz, yaw, s * (0.86 * k + (hl - 0.86 * k) / 2), hd); block(q[0], q[1], (hl - 0.86 * k) / 2, 0.06, yaw, TENT.EH * k, "tent"); }
      // (a man in the cot: its middle and which way his head is, in the world)
      q = turn(lx, lz, yaw, -0.35 * k, -hd + 0.62 * k); const b = camp.w(q[0], q[1]), hx = Math.cos(face + yaw), hz = -Math.sin(face + yaw);
      const bed = CBZ.propRegisterBed ? CBZ.propRegisterBed(b.x, y0, b.z, hx, hz, 1.95 * k, y0 + 0.47 * k, "cot", null) : null;
      q = turn(lx, lz, yaw, 0, hd + 1.1); camp.beds.push(bed); camp.posts.sleep.push(Object.assign(b, { face: face + yaw, bed: bed, out: camp.w(q[0], q[1]) }));        // (out: before the mouth, the only way in)
    });
    // THE HEADMAN'S CORNER: the radio by his tent under a sheet, the mast behind, the flag
    both(cover(3.0, 2.4, 2.35, false), 4.3, -12.2, 0.2); put(solid, radioDesk(), 4.3, -12.5, PI + 0.2, { box: [0.78, 0.38, 0.8], tag: "radio" });
    camp.posts.radio = Object.assign(camp.w(4.2, -11.7), { face: face + PI + 0.2 });
    camp.posts.head = Object.assign(camp.w(-1.5, -11.4), { face: face });
    { const m = camp.w(6.9, -16.2); block(6.9, -16.2, 0.32, 0.32, 0.4, 13, "mast"); camp.mast = { x: m.x, y: y0, z: m.z, h: 13, up: true, face: face + 0.4 }; }         // (its own mesh: it can come down)
    both(flag(), -3.6, -11.8, 0.9, { box: [0.3, 0.3, 5.4], tag: "flag" });
    // THE FIRE, and what they sit on
    { const f = put(solid, firePit(), 0, 0.6, 0, { box: [0.6, 0.6, 0.35], tag: "fire" }); camp.fire = { x: f.x, y: y0 + 0.35, z: f.z, lit: true }; spots.push([f.x, f.z, 3.4, 0x4a3a2a, 0.7]);
      for (let i = 0; i < 6; i++) {
        const a = i * PI / 3 + 0.35, lx = Math.sin(a) * 2.15, lz = 0.6 + Math.cos(a) * 2.15, p = put(solid, i % 3 ? stool() : crate(0x5e5a3c), lx, lz, a), fc = face + a + PI;
        const seat = CBZ.propRegisterSeat ? CBZ.propRegisterSeat(p.x, y0, p.z, fc, "crate", null, { cushion: i % 3 ? 0.445 : 0.385, floorBelow: 0 }) : null;
        camp.seats.push(seat); camp.posts.sit.push({ x: p.x, z: p.z, face: fc, seat: seat });
      }
      put(solid, litter(3), 1.6, -2.6, 0); put(solid, litter(5), -3.4, 2.4, 1.2); }
    camp.posts.cook = Object.assign(camp.w(-0.28, 2.05), { face: face + PI + 0.19 });      // over the pot, between two of the seats
    camp.posts.talk.push(Object.assign(camp.w(2.6, 9.2), { face: face + HP }), Object.assign(camp.w(3.6, 9.35), { face: face - HP }));
    // THE GUN BENCH, THE WATER, THE WASHING
    put(solid, bench(), -7.3, 6.6, 0.5, { box: [1.05, 0.42, 0.82], tag: "bench" }); camp.posts.bench = Object.assign(camp.w(-7.65, 5.85), { face: face + 0.5 });
    put(solid, water(), -15.0, 8.9, 1.2, { box: [0.62, 0.42, 1.75], tag: "water" }); { const w = camp.w(-14.5, 9.2); spots.push([w.x, w.z, 1.5, 0x5a452b, 0.55]); }
    both(washing(4.2), 14.6, -0.6, HP + 0.05);
    // THE FUEL: off by itself, in the open
    { for (let i = 0; i < 9; i++) put(solid, drum([0x7a3a2b, 0x4c5a52, 0x8a7a3a][(i * 2 + (i >> 1)) % 3]), 11.6 + (i % 3) * 0.64, 9.9 + Math.floor(i / 3) * 0.64, i); put(solid, drum(0x7a3a2b), 10.4, 9.1, 0, { y: 0.29, roll: HP });
      for (let i = 0; i < 7; i++) put(solid, jerry(), 10.2 + (i % 2) * 0.4, 10.6 + (i >> 1) * 0.28, 0.15 * i);
      const c = camp.w(12.2, 10.5); camp.fuel = { x: c.x, y: y0, z: c.z, litres: 1800, full: true }; spots.push([c.x, c.z, 2.4, 0x2f2922, 0.5]); block(12.24, 10.54, 0.98, 0.98, 0, 0.9, "fuel"); }
    // THE ARMS, under their sheet
    { const a = 2.45 + PI, ax = 9.0, az = -10.6; both(cover(4.4, 3.2, 2.15, false), ax, az, a);
      [[0, 0, 0], [1.3, 0.1, 0], [0.1, 0.62, 0], [0.6, 0.3, 0.38], [-1.2, 0.3, 0], [0.2, 0.3, 0.76]].forEach(function (c, i) { const q = turn(ax, az, a, c[0], c[1]); put(solid, crate(i & 1 ? 0x5e5a3c : 0x6a5c3b), q[0], q[1], a + (i - 2) * 0.05, { y: c[2] }); });
      const m = turn(ax, az, a, 0.15, 0.3), f = turn(ax, az, a, -0.5, 1.45); block(m[0], m[1], 1.85, 0.62, a, 0.8, "arms");
      camp.posts.stash = Object.assign(camp.w(f[0], f[1]), { face: face + a + PI }); const c = camp.w(m[0], m[1]); camp.stash = { x: c.x, y: y0, z: c.z, rifles: 12, ammo: 40, taken: false }; }
    // THE CAGE, where the headman can see it
    { const a = 0.45, lx = -7.4, lz = -14.8, c = put(solid, cage(), lx, lz, a); camp.cage = { x: c.x, y: y0, z: c.z, face: face + a, who: null };
      for (const q of [[0, -1.1, 1.3, 0.05], [-1.3, 0, 0.05, 1.1], [1.3, 0, 0.05, 1.1], [-0.55, 1.1, 0.75, 0.05]]) { const w = turn(lx, lz, a, q[0], q[1]); block(w[0], w[1], q[2], q[3], a, 2.1, "cage"); } }
    // THE BAYS, each pointing at the gate's middle so a truck is out in one go, under nets; the lookouts on the lip of the hollow
    [[-5.4, 12.6, 0.53], [-9.2, 10.9, 0.70], [6.0, 12.7, -0.58]].forEach(function (b) { const p = camp.w(b[0], b[1]); camp.bays.push({ x: p.x, z: p.z, face: face + b[2], car: null }); spots.push([p.x, p.z, 1.9, 0x2f2922, 0.45]); });
    both(cover(8.6, 7.0, 3.1, true), -7.4, 11.6, 0.3); both(cover(5.0, 6.6, 3.1, true), 6.2, 12.5, -0.3);
    [[2.35, 44], [-2.1, 46]].forEach(function (q) { const p = camp.w(Math.sin(q[0]) * q[1], Math.cos(q[0]) * q[1]); camp.posts.look.push({ x: p.x, z: p.z, face: face + q[0] }); });

    // ONE MESH, ONE OF CANVAS, ONE ON THE GROUND
    const BU = THREE.BufferGeometryUtils, merge = BU && (BU.mergeGeometries || BU.mergeBufferGeometries), root = parent || (CBZ.city && CBZ.city.root) || CBZ.scene;
    const grp = new THREE.Group(); grp.name = "kites-camp:" + camp.id; grp.userData.dynamic = true;       // (merged already, and hidden by distance here: core/batch.js keeps out)
    function mesh(list, mat, name) {
      if (!merge || !list.length) return null;
      const g = merge(list, false); if (!g) return null;
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.name = "kites-" + name; m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); grp.add(m);
      return m;
    }
    camp.mesh = mesh(solid, matS, "gear"); camp.canvas = mesh(cloth, matC, "canvas");
    { const m = new THREE.Mesh(mast(), matS); m.name = "kites-mast"; m.position.set(camp.mast.x, y0, camp.mast.z); m.rotation.y = camp.mast.face; m.castShadow = true; grp.add(m); camp.mast.mesh = m; }
    camp.path = track(site);
    if (camp.road) camp.sign = roadSign(camp, grp, spots);
    grp.add(camp.soil = soil(camp, camp.path, spots));
    sightBlock(camp, grp);
    root.add(grp); camp.group = grp;
    camp.tris = [camp.mesh, camp.canvas].reduce(function (n, m) { return n + (m ? m.geometry.attributes.position.count / 3 : 0); }, 0);
    camps.push(camp);
    lights(camp);
    return camp;
  }

  /* WHAT A DRIVER SEES FIRST: a car like his, burnt out on the shoulder a little
     way before the tracks leave the road, a door standing open, holes in it. */
  function roadSign(camp, grp, spots) {
    const P = camp.path, e = P[P.length - 1], n = P[Math.max(0, P.length - 6)], L = Math.hypot(n.x - e.x, n.z - e.z) || 1, ux = (n.x - e.x) / L, uz = (n.z - e.z) / L;       // (off the road, the way the tracks go)
    const x = e.x + ux * 11 - uz * 24, z = e.z + uz * 11 + ux * 24, y = drawn(x, z), yaw = Math.atan2(ux, uz) + HP + 0.5;
    const B = CBZ.kerbBake(); B.box(0.95, 0.62, 0.06, 0x59331f, 0.75, 0.72, 1.32, 0, 0.95, 0); for (let i = 0; i < 9; i++) B.cyl(0.028, 0.028, 0.01, 6, 0x14110f, -1.4 + h01(i, 2) * 2.6, 0.55 + h01(i, 4) * 0.4, 0.915, HP, 0, 0);
    const BU = THREE.BufferGeometryUtils, g = (BU.mergeGeometries || BU.mergeBufferGeometries)([hulk(0), B.geo()].map(function (q) { return q.index ? q.toNonIndexed() : q.clone(); }), false);
    { const c = g.attributes.color; for (let i = 0; i < c.count; i++) { const k = 0.3 + 0.18 * h01(i / 3 | 0, 7), l = (c.getX(i) + c.getY(i) + c.getZ(i)) / 3; c.setXYZ(i, (c.getX(i) * 0.45 + l * 0.55) * k, (c.getY(i) * 0.4 + l * 0.6) * k, l * k); } }       // (black, the rust only starting)
    const m = new THREE.Mesh(g, matS); m.name = "kites-burnt-car"; m.position.set(x, y - 0.05, z); m.rotation.y = yaw; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); grp.add(m);
    if (CBZ.colliders && CBZ.orientedCollider) { const c = CBZ.orientedCollider(x, z, 2.3, 0.9, yaw, y, y + 1.4); if (c) { c.tag = "kites:burnt"; CBZ.colliders.push(c); } }
    spots.push([x, z, 4.2, 0x241e19, 0.75]);
    return { x: x, z: z, y: y, yaw: yaw };
  }
  /* A WRECK STOPS AN EYE AND A ROUND. One unseen mesh of plain boxes, a box to a
     collider, for everything that asks CBZ.losBlockers (the merged mesh has forty
     thousand triangles and is not for asking). */
  function sightBlock(camp, grp) {
    if (!CBZ.losBlockers) return;
    const pos = [], box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed().attributes.position.array;
    camp.solids.forEach(function (c) {
      if (/drum|fire|flag|mast|cage|radio|bench|arms|fuel|water/.test(c.tag)) return;
      const w = c.yaw != null ? c.hw * 2 : c.maxX - c.minX, d = c.yaw != null ? c.hd * 2 : c.maxZ - c.minZ, x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2, co = Math.cos(c.yaw || 0), si = Math.sin(c.yaw || 0), h = c.y1 - c.y0;
      for (let i = 0; i < box.length; i += 3) { const a = box[i] * w, b = box[i + 2] * d; pos.push(x + a * co + b * si, c.y0 + (box[i + 1] + 0.5) * h, z - a * si + b * co); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, matS); m.name = "kites-los"; m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true); grp.add(m);
    CBZ.losBlockers.push(m); camp.los = m;
  }

  /* BY NIGHT: THE GLOW. The fire, a lantern over the radio and one at the gate are lamps
     like any other (core/lodlights.js): seen across the desert, and read by
     systems/nightsight.js, so a man sitting at it is lit and one behind the wall
     is not. Put out with the fire (militants.js). */
  function lights(camp) {
    if (!CBZ.lodLights || !CBZ.lodLights.lights) return;
    const L = [], h = camp.w(4.3, -12.4), g = camp.w(4.6, 20.4);
    if (camp.fire.lit) L.push({ x: camp.fire.x, y: camp.y + 0.9, z: camp.fire.z, c: 0xff8a3a, g: 11, s: 1.5, f: 40 });
    if (!camp.dead) { L.push({ x: h.x, y: camp.y + 1.9, z: h.z, c: 0xffc074, g: 8, s: 0.5, f: 5 }); L.push({ x: g.x, y: camp.y + 1.5, z: g.z, c: 0xffb060, g: 8, s: 0.45, f: 5 }); }
    CBZ.lodLights.lights("kites:" + camp.id, L);
  }
  /* ...AND CLOSE BY: what those points hand over to. The flame itself, its light on the
     sand, the tents and the men (the light budget's nearest, core/lightpin.js; one more
     at the gate's lantern), and the shine that stands over the dune: that is what a
     driver sees from the road, a mile before he sees a tent. */
  let matF = null, matH = null;
  function fireOf(camp) {
    if (camp.glow !== undefined) return camp.glow;
    const tex = puff(); if (!tex || !THREE.Sprite || !THREE.PointLight) return (camp.glow = null);
    if (!matF) {
      matF = new THREE.SpriteMaterial({ map: tex, color: 0xff9238, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
      matH = new THREE.SpriteMaterial({ map: tex, color: 0xff7a2c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    }
    const G = { on: false, flames: [], halo: new THREE.Sprite(matH), fire: new THREE.PointLight(0xff8a3a, 0, 36, 1.7), gate: new THREE.PointLight(0xffb060, 0, 15, 2) }, g = camp.w(4.6, 20.4), f = camp.fire;
    for (let i = 0; i < 3; i++) { const q = new THREE.Sprite(matF); q.position.set(f.x + (i - 1) * 0.16, f.y + 0.3, f.z + (i === 1 ? 0.1 : -0.08)); q.name = "kites-flame"; camp.group.add(q); G.flames.push(q); }
    G.halo.name = "kites-shine"; G.halo.position.set(f.x, camp.y + 7, f.z); G.halo.scale.set(78, 40, 1); G.halo.renderOrder = 2;
    G.fire.position.set(f.x, f.y + 1.5, f.z); G.gate.position.set(g.x, camp.y + 1.7, g.z);
    camp.group.add(G.halo, G.fire, G.gate); G.halo.visible = G.fire.visible = G.gate.visible = false;
    return (camp.glow = G);
  }
  function burn(camp, d, night) {
    const lit = camp.fire.lit, near = d < 420, far = d < 2200 && night > 0.05; if (!(lit && (near || far)) && !camp.glow) return;
    const G = fireOf(camp); if (!G) return;
    const fl = 0.86 + Math.sin(clock * 9.3 + camp.x) * 0.09 + Math.sin(clock * 23.7) * 0.05;
    for (let i = 0; i < 3; i++) { const q = G.flames[i], on = lit && near; if (q.visible !== on) q.visible = on; if (on) { const s = 0.46 + 0.12 * Math.sin(clock * 11 + i * 2.1) + 0.04 * Math.sin(clock * 27 + i); q.scale.set(s, s * 1.7, 1); q.position.y = camp.fire.y + 0.22 + s * 0.5; } }
    const h = lit && far; if (G.halo.visible !== h) G.halo.visible = h; if (h) matH.opacity = 0.2 * night * fl;
    const l = lit && night > 0.05 && d < 300; if (G.fire.visible !== l) G.fire.visible = l; if (l) G.fire.intensity = 2.6 * night * fl;
    const e = !camp.dead && night > 0.05 && d < 160; if (G.gate.visible !== e) G.gate.visible = e; if (e) G.gate.intensity = 1.1 * night;
    G.on = h || l;
  }

  /* BY DAY: THE SMOKE. A thin grey thread off the cooking fire that stands forty
     metres over the dunes and leans with the wind. One Points per camp, its puffs
     recycled up the column; moved only when the camera could see it. */
  let puffTex = null, matP = null;
  function puff() {
    if (puffTex || typeof document === "undefined") return puffTex;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x && x.createRadialGradient ? x.createRadialGradient(32, 32, 2, 32, 32, 31) : null; if (!g) return null;
    g.addColorStop(0, "rgba(255,255,255,0.75)"); g.addColorStop(0.5, "rgba(255,255,255,0.32)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (puffTex = new THREE.CanvasTexture(c));
  }
  function smokeOf(camp) {
    if (camp.smoke !== undefined) return camp.smoke;
    if (typeof document === "undefined" || !THREE.Points) return (camp.smoke = null);
    if (!puff()) return (camp.smoke = null);
    if (!matP) matP = new THREE.PointsMaterial({ size: 7, map: puffTex, color: 0x8d8579, transparent: true, opacity: 0.34, depthWrite: false, sizeAttenuation: true });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(16 * 3), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(camp.x, camp.y + 22, camp.z), 60);
    const p = new THREE.Points(g, matP); p.name = "kites-smoke"; p.matrixAutoUpdate = false; p.renderOrder = 3;
    camp.group.add(p);
    return (camp.smoke = p);
  }
  let clock = 0;
  function tick(dt) {
    if (!camps.length) return;
    clock += dt;
    const c = CBZ.camera && CBZ.camera.position; if (!c) return;
    for (let i = 0; i < camps.length; i++) {
      const k = camps[i], d = Math.hypot(c.x - k.x, c.z - k.z);
      if (k.mesh) { const near = d < 700; if (k.mesh.visible !== near) { k.mesh.visible = near; if (k.canvas) k.canvas.visible = near; if (k.soil) k.soil.visible = near; if (k.mast.mesh) k.mast.mesh.visible = near; } }
      burn(k, d, CBZ.nightAmount || 0);
      const night = CBZ.nightAmount || 0, show = k.fire.lit && d < 1500 && night < 0.75, P = show || k.smoke ? smokeOf(k) : null;
      if (!P) continue;
      if (P.visible !== show) P.visible = show;
      if (!show) continue;
      const w = CBZ.weatherWind ? CBZ.weatherWind() : null, wx = w && isFinite(w.x) ? w.x : 0.8, wz = w && isFinite(w.z) ? w.z : 0.35, A = P.geometry.attributes.position;
      for (let j = 0; j < 16; j++) {
        const t = ((clock * 0.045 + j / 16) % 1), h = 1 + t * 42, b = t * t * 13;
        A.setXYZ(j, k.fire.x + wx * b + Math.sin(j * 2.4 + clock * 0.5) * t * 1.6, k.y + h, k.fire.z + wz * b + Math.cos(j * 1.9 + clock * 0.4) * t * 1.6);
      }
      A.needsUpdate = true;
    }
  }
  if (CBZ.onAlways) CBZ.onAlways(61.3, tick);

  CBZ.militantCamp = { sites: sites, build: build, camps: camps, lights: lights, ground: ground, hulk: hulk, bags: bags, tyres: tyres, drum: drum, tent: tent, TENT: TENT, track: track, frameOf: frameOf, findPath: findPath, oldTrack: oldTrack, drawn: drawn, dressTruck: dressTruck, mats: function () { mats(); return { solid: matS, canvas: matC, rut: matR }; }, NAME: "the Kites",
    reset: function () { camps.length = 0; } };
})();
