/* ============================================================
   city/streetprops_kit.js - the steel and canvas of the bigger street
   props, built from the parts the real ones have.

   Owner's complaint (layout + fake-3D sweep, 2026-12): "lemonade stand
   looking things" - props that are a coloured box on two sticks and only
   read as what they are from where they stand.

   What was here before, in city/props.js:
     - a billboard was two round sticks, two loose bars between them and a
       black box with the ad pasted on each face, plus a glowing plank;
     - a rooftop board was the same black box on two 2.6 m sticks standing
       on nothing;
     - a homeless camp tent was a three-sided prism with a black card stuck
       to one end, the fire barrel a plain 8-sided can.

   This file only BUILDS geometry (one merged, vertex-coloured geometry per
   prop type, cached). city/props.js still places everything, owns the ad
   faces, the colliders and the night-light lists.

   Local frames (metres, origin on the ground the prop stands on):
     billboard(o)  faces look along +z and -z, width along x.
     tent()        ridge along x, door end at +x.
     barrel()      upright, centred.
   Uses CBZ.kerbBake (city/props.js), so call it only at build time.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI, HP = PI / 2;
  const cache = new Map();
  function shade(hex, k) {
    const r = Math.round(((hex >> 16) & 255) * k), g = Math.round(((hex >> 8) & 255) * k), b = Math.round((hex & 255) * k);
    return (r << 16) | (g << 8) | b;
  }
  function once(key, make) { let v = cache.get(key); if (!v) { v = make(); cache.set(key, v); } return v; }

  // an I-beam column: web along z, flanges facing +-x
  function ibeam(B, h, d, wf, hex, x, y0, z) {
    B.box(0.022, h, d, hex, x, y0 + h / 2, z);
    for (const s of [-1, 1]) B.box(wf, h, 0.02, hex, x, y0 + h / 2, z + s * d / 2);
  }
  // a straight member between two points (square section)
  function strut(B, a, b, t, hex) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const L = Math.hypot(dx, dy, dz);
    const g = new THREE.BoxGeometry(t, L, t);
    // align local +y with the member
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
    const e = new THREE.Euler().setFromQuaternion(q);
    B.put(g, hex, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z, 1, 1, 1);
  }

  /* BILLBOARD. Back-to-back two-face sign on a steel structure:
       - two I-beam columns on concrete footings (street) or a steel A-frame
         on timber sleepers with kicker braces (roof)
       - X-bracing between the columns
       - the head frame between the two faces: horizontal channel stringers
         and vertical uprights, so the faces are hung on something
       - a moulded trim frame round each face
       - a grated catwalk under each face on knee brackets, with a guard rail
       - LED floodlights on arms off the catwalk, aimed up at the face
       - a caged ladder up one column, starting 2.4 m up (anti-climb gap)
     o = { W, H, post (face bottom height), gap (face half-spacing, the ad
           planes sit at +-gap), roof (bool) }
     returns { frame: geometry, lamps: geometry } - lamps is the emissive
     lens set (props.js drives it after dark). */
  function billboard(o) {
    const W = o.W, H = o.H, post = o.post, gap = o.gap, roof = !!o.roof;
    const key = "bb|" + W + "|" + H + "|" + post + "|" + gap + "|" + (roof ? 1 : 0);
    return once(key, function () {
      const B = CBZ.kerbBake(), L = CBZ.kerbBake();
      const STEEL = 0x5b6168, STEEL_D = 0x3c4147, GALV = 0x8d9399, CONC = 0x9a968c, TRIM = 0x23262b,
        GRATE = 0x4a4e53, LAMP = 0x2b2e33, TIMBER = 0x6b5a44, YEL = 0xc9a227;
      const colX = W * 0.3;
      const core = Math.max(0.08, gap - 0.04);            // structure lives inside +-core
      const top = post + H;
      // ---- columns
      if (!roof) {
        for (const cx of [-colX, colX]) {
          B.box(1.0, 0.36, 1.0, CONC, cx, 0.18, 0, 0, 0, 0, { clean: true });
          B.box(0.46, 0.03, 0.46, STEEL_D, cx, 0.375, 0);
          for (const ax of [-0.17, 0.17]) for (const az of [-0.17, 0.17]) B.cyl(0.018, 0.018, 0.07, 6, STEEL_D, cx + ax, 0.42, az);
          ibeam(B, post + 0.25 - 0.39, 0.32, 0.26, STEEL, cx, 0.39, 0);
          // a cap plate where the column meets the head frame
          B.box(0.34, 0.025, 0.4, STEEL_D, cx, post + 0.01, 0);
        }
        // X-bracing between the columns, two bays
        const yA = 1.2, yB = post * 0.5 + 0.4, yC = post - 0.3;
        for (const [y0, y1] of [[yA, yB], [yB, yC]]) {
          strut(B, [-colX + 0.15, y0, 0], [colX - 0.15, y1, 0], 0.07, STEEL_D);
          strut(B, [-colX + 0.15, y1, 0], [colX - 0.15, y0, 0], 0.07, STEEL_D);
        }
        for (const y of [yA, yB, yC]) B.box(colX * 2 - 0.3, 0.1, 0.08, STEEL, 0, y, 0);
        // caged ladder up the left column, from 2.4 m to the catwalk
        const lx = -colX - 0.42, ly0 = 2.4, ly1 = post;
        for (const s of [-1, 1]) B.box(0.04, ly1 - ly0, 0.04, GALV, lx + s * 0.22, (ly0 + ly1) / 2, 0.0);
        for (let y = ly0 + 0.15; y < ly1; y += 0.3) B.cyl(0.014, 0.014, 0.44, 5, GALV, lx, y, 0, 0, 0, HP);
        // the safety cage: half hoops on the climbing side, tied by verticals
        const cy0 = ly0 + 0.5;
        for (let y = cy0; y < ly1; y += 0.9) B.tor(0.3, 0.012, 3, 10, PI, GALV, lx, y, 0, HP, 0, 0);
        for (const a of [0.5, PI / 2, PI - 0.5]) B.box(0.02, ly1 - cy0, 0.02, GALV, lx + Math.cos(a) * 0.3, (cy0 + ly1) / 2, Math.sin(a) * 0.3);
        for (const y of [ly0 + 0.3, ly1 - 0.3]) B.box(0.22, 0.05, 0.05, GALV, -colX - 0.2, y, 0);
      } else {
        // roof: sleepers on the deck, two A-frame legs, kickers back to the sleepers
        for (const cx of [-colX, colX]) {
          B.box(0.2, 0.15, 2.6, TIMBER, cx, 0.075, 0, 0, 0, 0, { clean: true });
          B.box(0.34, 0.02, 0.34, STEEL_D, cx, 0.16, 0);
          ibeam(B, post - 0.17, 0.26, 0.2, STEEL, cx, 0.17, 0);
          for (const s of [-1, 1]) {
            B.box(0.26, 0.02, 0.26, STEEL_D, cx, 0.16, s * 1.15);
            strut(B, [cx, 0.17, s * 1.15], [cx, post * 0.78, s * 0.08], 0.08, STEEL_D);
          }
        }
        strut(B, [-colX + 0.12, 0.4, 0], [colX - 0.12, post - 0.2, 0], 0.06, STEEL_D);
        strut(B, [-colX + 0.12, post - 0.2, 0], [colX - 0.12, 0.4, 0], 0.06, STEEL_D);
      }
      // ---- the head frame between the faces
      const nUp = Math.max(3, Math.round(W / 1.4));
      for (let i = 0; i <= nUp; i++) {
        const x = -W / 2 + 0.06 + (W - 0.12) * i / nUp;
        B.box(0.08, H, 0.06, STEEL, x, post + H / 2, -core + 0.03);
        B.box(0.08, H, 0.06, STEEL, x, post + H / 2, core - 0.03);
        if (i % 2 === 0 && i < nUp) {
          const x1 = -W / 2 + 0.06 + (W - 0.12) * (i + 1) / nUp;
          strut(B, [x, post + 0.1, 0], [x1, top - 0.1, 0], 0.05, STEEL_D);
        }
      }
      for (const fy of [post + 0.08, post + H / 2, top - 0.08]) {
        for (const s of [-1, 1]) B.box(W, 0.12, 0.05, STEEL_D, 0, fy, s * (core - 0.075));
      }
      // ---- the trim moulding round each face (sits just proud of the ad plane)
      for (const s of [-1, 1]) {
        const tz = s * (gap + 0.02);
        B.box(W + 0.24, 0.12, 0.1, TRIM, 0, top + 0.06, tz - s * 0.03);
        B.box(W + 0.24, 0.12, 0.1, TRIM, 0, post - 0.06, tz - s * 0.03);
        for (const sx of [-1, 1]) B.box(0.12, H + 0.24, 0.1, TRIM, sx * (W / 2 + 0.06), post + H / 2, tz - s * 0.03);
        // the face's back sheet, so the ad is a panel and not a sticker on air
        B.box(W, H, 0.02, 0x2c3036, 0, post + H / 2, s * (gap - 0.025));
      }
      // ---- catwalk under each face: grating on knee brackets + a guard rail
      const cwD = roof ? 0.55 : 0.75, cwY = post - 0.16;
      for (const s of [-1, 1]) {
        const z0 = s * (gap + 0.05), zc = z0 + s * cwD / 2, zo = z0 + s * cwD;
        B.box(W + 0.1, 0.035, cwD, GRATE, 0, cwY, zc);
        for (let x = -W / 2 + 0.2; x <= W / 2 - 0.19; x += 0.25) B.box(0.012, 0.03, cwD, 0x30343a, x, cwY + 0.03, zc);
        B.box(W + 0.1, 0.1, 0.03, STEEL_D, 0, cwY - 0.02, zo);
        const nb = Math.max(2, Math.round(W / 2.2));
        for (let i = 0; i <= nb; i++) {
          const x = -W / 2 + 0.15 + (W - 0.3) * i / nb;
          // Tie each knee to the lower stringer and carry the grate to its outer edge.
          B.box(0.06, 0.9, 0.075, STEEL_D, x, post - 0.35, s * (core - 0.02));
          B.box(0.06, 0.085, cwD + 0.11, STEEL_D, x, cwY - 0.055, zc - s * 0.055);
          strut(B, [x, cwY - 0.62, s * core], [x, cwY - 0.06, zo - s * 0.08], 0.05, STEEL_D);
          // rail posts
          B.box(0.035, 1.0, 0.035, YEL, x, cwY + 0.5, zo - s * 0.02);
        }
        B.box(W + 0.05, 0.035, 0.035, YEL, 0, cwY + 1.0, zo - s * 0.02);
        B.box(W + 0.05, 0.03, 0.03, YEL, 0, cwY + 0.52, zo - s * 0.02);
        // LED floods on gooseneck arms, aimed up and back at the face
        const nl = Math.max(2, Math.round(W / 2.6));
        for (let i = 0; i < nl; i++) {
          const x = -W / 2 + W * (i + 0.5) / nl;
          const ax = zo - s * 0.05;
          strut(B, [x, cwY + 0.02, ax], [x, cwY + 0.55, ax + s * 0.28], 0.035, LAMP);
          const tilt = s * -0.9;
          B.box(0.42, 0.1, 0.22, LAMP, x, cwY + 0.6, ax + s * 0.3, tilt, 0, 0);
          // local +y of the tilted head points up and back at the face
          const uy = Math.cos(tilt), uz = Math.sin(tilt);
          for (let f = -2; f <= 2; f++) B.box(0.015, 0.06, 0.2, LAMP, x + f * 0.07, cwY + 0.6 - 0.075 * uy, ax + s * 0.3 - 0.075 * uz, tilt, 0, 0);
          // the lens on the face side of the head (emissive, its own geometry)
          L.box(0.36, 0.012, 0.17, 0xfff4d0, x, cwY + 0.6 + 0.052 * uy, ax + s * 0.3 + 0.052 * uz, tilt, 0, 0, { clean: true });
        }
      }
      return { frame: B.geo(), lamps: L.geo() };
    });
  }

  /* THE CAMP'S TENTS (world/propmodels.js campTent, campCabin). returns { tarp, gear }: the cloth in the camp's own colour, and what
     stays when it is torn off. SHELTER: the cabin's numbers, for its walls and its bed (props.js). */
  const camp = function (name) { return function (hex) { const K = CBZ.propKind(name, hex == null ? undefined : { hex: hex }); return { tarp: K.parts[0].geo, gear: K.parts[1].geo }; }; };
  const tent = camp("campTent"), shelter = camp("campCabin");
  const SHELTER = { L: 2.6, D: 2.2, EH: 1.8, RH: 2.3, DW: 0.95, DH: 1.78, bed: { x: -0.3, z: -0.64, len: 1.95, headX: -1 } };

  /* BURN BARREL: a 55-gallon steel drum, ribbed, rusted, with axe-cut vents
     round the bottom, a rolled rim, a grill bar across the top and
     charred wood in it. Upright, origin on the ground. */
  function barrel() {
    return once("barrel", function () {
      const B = CBZ.kerbBake();
      const RUST = 0x6a3a22, RUST_D = 0x4a2616, CHAR = 0x1c1a18, ASH = 0x5a5550;
      const R = 0.29, Hh = 0.88;
      B.cyl(R, R, Hh, 16, RUST, 0, Hh / 2, 0, 0, 0, 0, { open: true });
      // inside skin: the same tube turned inside out, so the drum is hollow
      const n0 = B.P.length;
      B.cyl(R - 0.008, R - 0.008, Hh, 16, RUST_D, 0, Hh / 2, 0, 0, 0, 0, { open: true });
      for (let i = n0; i < B.P.length; i += 9) {
        for (let k = 0; k < 3; k++) { const t = B.P[i + 3 + k]; B.P[i + 3 + k] = B.P[i + 6 + k]; B.P[i + 6 + k] = t;
          const u = B.N[i + 3 + k]; B.N[i + 3 + k] = B.N[i + 6 + k]; B.N[i + 6 + k] = u;
          const c = B.C[i + 3 + k]; B.C[i + 3 + k] = B.C[i + 6 + k]; B.C[i + 6 + k] = c; }
      }
      for (let i = n0; i < B.N.length; i++) B.N[i] = -B.N[i];
      for (const y of [0.29, 0.59]) B.tor(R + 0.004, 0.012, 4, 18, PI * 2, RUST_D, 0, y, 0, HP, 0, 0);
      B.tor(R, 0.016, 4, 18, PI * 2, RUST_D, 0, Hh, 0, HP, 0, 0);
      B.tor(R, 0.014, 4, 18, PI * 2, RUST_D, 0, 0.01, 0, HP, 0, 0);
      // vent holes round the bottom (dark slots) and a few rust streaks
      for (let k = 0; k < 6; k++) {
        const a = k * PI / 3 + 0.2;
        B.box(0.1, 0.06, 0.02, 0x120c08, Math.cos(a) * (R + 0.002), 0.14, Math.sin(a) * (R + 0.002), 0, -a + HP, 0, { clean: true });
      }
      // ash bed + charred sticks poking above the rim, a grill bar across
      B.cyl(R - 0.02, R - 0.02, 0.04, 14, ASH, 0, Hh - 0.12, 0, 0, 0, 0, { clean: true });
      const sticks = [[0.1, 0.4, 0.5], [-0.08, -0.6, 2.1], [0.02, 0.5, 3.6], [-0.1, -0.3, 4.9]];
      for (const s of sticks) strut(B, [s[0], Hh - 0.13, s[0] * 0.5], [s[0] + Math.cos(s[2]) * 0.18, Hh + 0.08, Math.sin(s[2]) * 0.18], 0.045, CHAR);
      B.cyl(0.012, 0.012, 2 * R + 0.04, 5, 0x3a3634, 0, Hh + 0.02, 0, 0, 0, HP);
      B.cyl(0.012, 0.012, 2 * R + 0.04, 5, 0x3a3634, 0, Hh + 0.02, 0.08, 0, 0, HP);
      return B.geo();
    });
  }

  /* SHOPPING CART: a nesting wire cart. Chassis on four swivel casters,
     a basket that is wider at the top than the bottom (that is how they
     nest), wire walls, a fold-down child seat at the handle end, the
     handle with its plastic grip, and a lower tray. Handle end at -x. */
  function cart() {
    return once("cart", function () {
      const B = CBZ.kerbBake();
      const W = 0x9ca3ab, WD = 0x6f767e, BLK = 0x1d1f22, GRIP = 0xa8322b;
      const y0 = 0.42, y1 = 0.98;                     // basket floor / rim
      const bx0 = 0.36, bx1 = 0.44, bz0 = 0.2, bz1 = 0.27;   // half sizes bottom / top
      // rim and floor frames
      for (const [y, hx, hz, t] of [[y1, bx1, bz1, 0.02], [y0, bx0, bz0, 0.016]]) {
        for (const s of [-1, 1]) { B.box(2 * hx, t, t, W, 0, y, s * hz); B.box(t, t, 2 * hz, W, s * hx, y, 0); }
      }
      // floor wires
      for (let k = -4; k <= 4; k++) B.box(2 * bx0, 0.008, 0.008, W, 0, y0, k * bz0 / 4.5);
      // side wall wires (vertical, leaning out) and two horizontal bands
      const nx = 9;
      for (let i = 0; i <= nx; i++) {
        const t = -1 + 2 * i / nx;
        for (const s of [-1, 1]) strut(B, [t * bx0, y0, s * bz0], [t * bx1, y1, s * bz1], 0.008, W);
      }
      const nz = 5;
      for (let i = 0; i <= nz; i++) {
        const t = -1 + 2 * i / nz;
        for (const s of [-1, 1]) strut(B, [s * bx0, y0, t * bz0], [s * bx1, y1, t * bz1], 0.008, W);
      }
      for (const f of [0.35, 0.7]) {
        const y = y0 + (y1 - y0) * f, hx = bx0 + (bx1 - bx0) * f, hz = bz0 + (bz1 - bz0) * f;
        for (const s of [-1, 1]) { B.box(2 * hx, 0.008, 0.008, W, 0, y, s * hz); B.box(0.008, 0.008, 2 * hz, W, s * hx, y, 0); }
      }
      // the child seat flap at the handle end
      B.box(0.012, 0.22, 2 * bz1 - 0.06, WD, -bx1 + 0.02, y1 - 0.14, 0, 0, 0, 0.35);
      // chassis: two side rails from the front casters back and up to the handle
      for (const s of [-1, 1]) {
        strut(B, [0.4, 0.12, s * 0.2], [-0.4, 0.12, s * 0.22], 0.025, WD);
        strut(B, [-0.4, 0.12, s * 0.22], [-bx1 - 0.08, y1 + 0.04, s * 0.24], 0.025, WD);
        strut(B, [0.32, 0.12, s * 0.2], [0.3, y0, s * bz0], 0.02, WD);
        strut(B, [-0.36, 0.12, s * 0.21], [-0.3, y0, s * bz0], 0.02, WD);
      }
      // lower tray
      B.box(0.6, 0.012, 0.36, WD, 0, 0.2, 0);
      for (let k = -3; k <= 3; k++) B.box(0.6, 0.008, 0.008, W, 0, 0.21, k * 0.05);
      // handle bar and grip
      B.cyl(0.016, 0.016, 0.54, 8, W, -bx1 - 0.08, y1 + 0.04, 0, HP, 0, 0);
      B.cyl(0.022, 0.022, 0.4, 8, GRIP, -bx1 - 0.08, y1 + 0.04, 0, HP, 0, 0);
      // swivel casters: fork + wheel
      for (const cx of [0.36, -0.34]) for (const s of [-1, 1]) {
        B.box(0.04, 0.04, 0.04, WD, cx, 0.12, s * 0.21);
        B.box(0.05, 0.07, 0.012, WD, cx - 0.02, 0.08, s * 0.21 + 0.022);
        B.box(0.05, 0.07, 0.012, WD, cx - 0.02, 0.08, s * 0.21 - 0.022);
        B.cyl(0.05, 0.05, 0.03, 10, BLK, cx - 0.03, 0.05, s * 0.21, HP, 0, 0);
      }
      return B.geo();
    });
  }

  /* CLIPPED HEDGE: a box hedge as a gardener leaves it - a slightly
     battered (narrower at the top) body, a rounded crown, and a surface that
     bulges and dips where the shoots grow back, not a flat slab. One
     subdivided box, its vertices pushed out by a smooth hash noise. Runs
     along x, base at y=0, UVs in metres / `tile`. */
  function hedge(len, H, D, tile) {
    const key = "hedge|" + len.toFixed(2) + "|" + H + "|" + D + "|" + tile;
    return once(key, function () {
      const nx = Math.max(4, Math.round(len / 0.22));
      const g = new THREE.BoxGeometry(len, H, D, nx, 6, 4);
      const pos = g.attributes.position, uv = g.attributes.uv;
      const n3 = function (x, y, z) {
        const v = Math.sin(x * 7.1 + z * 3.3) * Math.cos(y * 6.3 + x * 2.1) + 0.6 * Math.sin(x * 15.7 + y * 11.3 + z * 9.1);
        return v * 0.5;
      };
      // every displacement is a function of the ORIGINAL position only, so
      // the coincident corner vertices of two box faces move together and
      // no crack opens along an edge
      for (let i = 0; i < pos.count; i++) {
        const x0 = pos.getX(i), y0 = pos.getY(i) + H / 2, z0 = pos.getZ(i);
        const t = y0 / H;                                // 0 at the root, 1 at the crown
        let half = D / 2 * (1 - 0.12 * t);               // battered sides
        if (t > 0.72) { const u = (t - 0.72) / 0.28; half *= Math.sqrt(Math.max(0, 1 - u * u * 0.85)); }   // rounded crown
        const zr = z0 / (D / 2);                         // -1..1 across
        const z = zr * half;
        let y = y0;
        if (t > 0.999) y = H - 0.05 * zr * zr;           // the crown domes over
        const ex = Math.pow(Math.abs(x0) / (len / 2), 8) * Math.sign(x0);
        const ey = t > 0.999 ? 1 : 0;
        const bump = (0.05 + 0.04 * t) * n3(x0, y0, z0) * Math.min(1, t * 8);
        pos.setXYZ(i, x0 + ex * bump, y + ey * bump, z + zr * bump);
      }
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / tile, uv.getY(i) * Math.max(H, D) / tile);
      g.computeVertexNormals();
      return g;
    });
  }

  /* BARK SHADE. CBZ.treeTrunkGeo (world/treeaudit.js) returns a bole with no
     `color` attribute, but the vegetation kit's bark material draws with
     vertexColors on, and WebGL feeds a missing attribute as (0,0,0): every
     park and kerb tree trunk drew pitch black, bark texture and all. Give
     the street and park boles a soft ramp (darker at the root flare, the
     same idea as the crowns' baked AO). Returns the same geometry. */
  function barkShade(g) {
    if (!g || !g.attributes || !g.attributes.position || g.attributes.color) return g;
    const pos = g.attributes.position, n = pos.count, c = new Float32Array(n * 3);
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { const y = pos.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const h = Math.max(0.01, y1 - y0);
    for (let i = 0; i < n; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (h * 0.4)));
      const v = 0.7 + 0.3 * t;
      c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v;
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
  }

  CBZ.streetPropKit = { hedge: hedge, billboard: billboard, tent: tent, shelter: shelter, SHELTER: SHELTER, barrel: barrel, cart: cart, strut: strut, barkShade: barkShade };
})();
