/* ============================================================
   city/street_hardware.js — THE STEEL ON THE CORNER, AND THE LIGHT IT
   THROWS ON THE ROAD.

   Owner's complaint class: traffic signals were a 0.6 m black box on a
   5 m stick with three spheres stuck to it, street lamps were a box on a
   bent pipe, and at night nothing lit the road. Real US street hardware is
   a small, very standard vocabulary, so this file builds exactly that
   vocabulary as a handful of vertex-coloured prototypes and hands them to
   city/props.js, which places them (it owns the layout, the traffic handles
   and the shoot/break records):

     • MAST POLE        tapered galvanised shaft on a concrete footing, top
                        cap; carries the mast arms, a luminaire, the ped heads
     • MAST ARM         tapered tube, unit length along +Z (instance-scaled
                        in Z only, so its radius and 0.35 m rise never stretch)
     • VEHICLE HEAD     12-inch 3-section head: black housing, tunnel visor
                        over every lens (open at the bottom), black backplate
                        with the 3-inch retroreflective yellow border. Two
                        mounts: TOP bracket (hung under a mast arm) and SIDE
                        brackets (bolted to a pole).
     • PEDESTAL POLE    the slimmer aluminium pole on the far-left corners
     • PED HEAD         2-section pedestrian head (hand over walking person)
                        with hoods, plus the push-button housing below it
     • COBRA LUMINAIRE  a davit arm that bends out of the shaft and a real
                        cobra-head body (domed shell, flat underside) with a
                        drop lens facing the road. With or without its pole.

   Everything is generated here as raw triangle arrays (no THREE geometry
   helpers, no BufferGeometryUtils) so it is exact, cheap, and builds under
   the headless harness stub too. Every triangle is wound by its intended
   normal (triN), so a winding mistake cannot silently cull a face.

   THE LIGHT ON THE ROAD. A lamp that lights nothing is a prop. Instanced
   additive ground decals (the city/carlamps.js idea, no dynamic lights:
   r128 recompiles every lit shader when the light count moves) paint a warm
   elliptical pool under every cobra head, and a faint coloured wash in front
   of every signal approach. A per-instance tint attribute carries the
   colour, so a shot-out lamp simply zero-scales its instance and a signal
   pool retints on the phase change.

   EVERYTHING is chunked (chunked()): one InstancedMesh per 200 m cell per
   part, each with a real world-space bounding sphere, so r128 frustum-culls
   whole cells instead of shading every lamp on the map every frame.

   Exports CBZ.streetHW. Nothing here places anything or owns state.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // ---------------------------------------------------------------------
  //  tiny linear algebra (Euler XYZ, three.js's default order: R = Rx Ry Rz)
  // ---------------------------------------------------------------------
  function rotM(rx, ry, rz) {
    const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
    const ae = a * e, af = a * f, be = b * e, bf = b * f;
    // row-major 3x3 (same numbers as Matrix4.makeRotationFromEuler, order XYZ)
    return [c * e, -c * f, d, af + be * d, ae - bf * d, -b * c, bf - ae * d, be + af * d, a * c];
  }
  function hexRGB(hex) { return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]; }
  function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }

  // ---------------------------------------------------------------------
  //  PROTO — a vertex-coloured triangle soup with a movable local frame
  // ---------------------------------------------------------------------
  function Proto(opts) {
    this.P = []; this.N = []; this.C = []; this.U = (opts && opts.uv) ? [] : null;
    this.R = null; this.T = [0, 0, 0];
  }
  // place subsequent parts at (x,y,z) rotated by Euler XYZ (rx,ry,rz)
  Proto.prototype.at = function (x, y, z, rx, ry, rz) {
    this.T = [x || 0, y || 0, z || 0];
    this.R = (rx || ry || rz) ? rotM(rx || 0, ry || 0, rz || 0) : null;
    return this;
  };
  Proto.prototype._xp = function (v) {
    const R = this.R, T = this.T;
    if (!R) return [v[0] + T[0], v[1] + T[1], v[2] + T[2]];
    return [R[0] * v[0] + R[1] * v[1] + R[2] * v[2] + T[0], R[3] * v[0] + R[4] * v[1] + R[5] * v[2] + T[1], R[6] * v[0] + R[7] * v[1] + R[8] * v[2] + T[2]];
  };
  Proto.prototype._xn = function (n) {
    const R = this.R;
    if (!R) return n;
    return [R[0] * n[0] + R[1] * n[1] + R[2] * n[2], R[3] * n[0] + R[4] * n[1] + R[5] * n[2], R[6] * n[0] + R[7] * n[1] + R[8] * n[2]];
  };
  // one triangle, wound so its face normal agrees with the intended normals
  Proto.prototype.triN = function (a, b, c, na, nb, nc, col, ua, ub, uc) {
    const f = cross(sub(b, a), sub(c, a));
    const want = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
    if (dot(f, want) < 0) { let t = b; b = c; c = t; t = nb; nb = nc; nc = t; t = ub; ub = uc; uc = t; }
    const vs = [a, b, c], ns = [na, nb, nc], us = [ua, ub, uc];
    for (let i = 0; i < 3; i++) {
      const p = this._xp(vs[i]), n = this._xn(ns[i]);
      this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]);
      this.C.push(col[0], col[1], col[2]);
      if (this.U) { const u = us[i] || [0, 0]; this.U.push(u[0], u[1]); }
    }
  };
  // flat quad: centre c, half-axis u, outward normal n (v = n x u)
  Proto.prototype.quad = function (c, u, n, hv, colHex, uvr) {
    const col = hexRGB(colHex);
    n = norm3(n);
    const vv = cross(n, norm3(u));
    const U = [u[0], u[1], u[2]], V = [vv[0] * hv, vv[1] * hv, vv[2] * hv];
    const p = function (su, sv) { return [c[0] + U[0] * su + V[0] * sv, c[1] + U[1] * su + V[1] * sv, c[2] + U[2] * su + V[2] * sv]; };
    const a = p(-1, -1), b = p(1, -1), cc = p(1, 1), d = p(-1, 1);
    const r = uvr || { u0: 0, v0: 0, u1: 1, v1: 1 };
    const ua = [r.u0, r.v0], ub = [r.u1, r.v0], uc = [r.u1, r.v1], ud = [r.u0, r.v1];
    this.triN(a, b, cc, n, n, n, col, ua, ub, uc);
    this.triN(a, cc, d, n, n, n, col, ua, uc, ud);
    return this;
  };
  Proto.prototype.box = function (w, h, d, colHex, x, y, z) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    x = x || 0; y = y || 0; z = z || 0;
    this.quad([x + hw, y, z], [0, 0, -hd], [1, 0, 0], hh, colHex);
    this.quad([x - hw, y, z], [0, 0, hd], [-1, 0, 0], hh, colHex);
    this.quad([x, y + hh, z], [hw, 0, 0], [0, 1, 0], hd, colHex);
    this.quad([x, y - hh, z], [hw, 0, 0], [0, -1, 0], hd, colHex);
    this.quad([x, y, z + hd], [hw, 0, 0], [0, 0, 1], hh, colHex);
    this.quad([x, y, z - hd], [-hw, 0, 0], [0, 0, -1], hh, colHex);
    return this;
  };
  // SWEEP: a tube along a polyline [{x,y,z,r}], parallel-transported frame.
  // th0/th1 cut a partial arc (visors); cap0/cap1 close the ends.
  // ROUND THINGS HAVE FEWER SIDES ON A PHONE. A hydrant was 1,154 triangles and a
  // lamp post 474, on a screen where the post is four pixels wide across the street
  // (the normals are round either way: only the outline has corners).
  const PHONE = CBZ.deviceClass === "phone", sides = (n) => (PHONE && n > 6 ? Math.max(6, Math.ceil(n * 0.6)) : n);
  Proto.prototype.sweep = function (path, seg, colHex, o) {
    seg = sides(seg);
    o = o || {};
    const col = hexRGB(colHex);
    const th0 = o.th0 != null ? o.th0 : 0, th1 = o.th1 != null ? o.th1 : Math.PI * 2;
    const full = Math.abs(th1 - th0 - Math.PI * 2) < 1e-6;
    const n = path.length, rings = [];
    let nrm = null;
    for (let i = 0; i < n; i++) {
      const p0 = path[Math.max(0, i - 1)], p1 = path[Math.min(n - 1, i + 1)];
      const t = norm3([p1.x - p0.x, p1.y - p0.y, p1.z - p0.z]);
      if (!nrm) {
        const ref = o.up || (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
        const k = dot(ref, t);
        nrm = norm3([ref[0] - t[0] * k, ref[1] - t[1] * k, ref[2] - t[2] * k]);
      } else {
        const k = dot(nrm, t);
        nrm = norm3([nrm[0] - t[0] * k, nrm[1] - t[1] * k, nrm[2] - t[2] * k]);
      }
      const bin = cross(t, nrm);
      const ring = [];
      for (let s = 0; s <= seg; s++) {
        const th = th0 + (th1 - th0) * (s / seg);
        const dx = Math.cos(th) * nrm[0] + Math.sin(th) * bin[0];
        const dy = Math.cos(th) * nrm[1] + Math.sin(th) * bin[1];
        const dz = Math.cos(th) * nrm[2] + Math.sin(th) * bin[2];
        const r = path[i].r;
        ring.push({ p: [path[i].x + dx * r, path[i].y + dy * r, path[i].z + dz * r], n: [dx, dy, dz] });
      }
      rings.push({ ring, t, c: [path[i].x, path[i].y, path[i].z] });
    }
    for (let i = 0; i < n - 1; i++) {
      const A = rings[i].ring, B = rings[i + 1].ring;
      for (let s = 0; s < seg; s++) {
        this.triN(A[s].p, A[s + 1].p, B[s + 1].p, A[s].n, A[s + 1].n, B[s + 1].n, col);
        this.triN(A[s].p, B[s + 1].p, B[s].p, A[s].n, B[s + 1].n, B[s].n, col);
      }
    }
    const cap = (R, sign) => {
      const tn = [R.t[0] * sign, R.t[1] * sign, R.t[2] * sign];
      for (let s = 0; s < seg; s++) this.triN(R.c, R.ring[s].p, R.ring[s + 1].p, tn, tn, tn, col);
    };
    if (full && o.cap0) cap(rings[0], -1);
    if (full && o.cap1) cap(rings[n - 1], 1);
    return this;
  };
  // straight tapered tube between two points
  Proto.prototype.tube = function (a, b, r0, r1, seg, colHex, o) {
    return this.sweep([{ x: a[0], y: a[1], z: a[2], r: r0 }, { x: b[0], y: b[1], z: b[2], r: r1 }], seg, colHex, o);
  };
  // half-ellipsoid dome over (cx,cy,cz); dir +1 bulges up, -1 down; closed
  // by a flat ellipse on its base plane when `base` is a colour
  Proto.prototype.dome = function (rx, ry, rz, segU, segV, colHex, cx, cy, cz, dir, baseHex) {
    segU = sides(segU); if (PHONE && segV > 3) segV = Math.max(3, Math.ceil(segV * 0.7));
    const col = hexRGB(colHex);
    dir = dir || 1;
    const pt = (phi, lam) => {
      const s = Math.sin(phi), c = Math.cos(phi);
      const x = rx * s * Math.cos(lam), y = dir * ry * c, z = rz * s * Math.sin(lam);
      return { p: [cx + x, cy + y, cz + z], n: norm3([x / (rx * rx), y / (ry * ry), z / (rz * rz)]) };
    };
    for (let v = 0; v < segV; v++) {
      const p0 = (v / segV) * Math.PI / 2, p1 = ((v + 1) / segV) * Math.PI / 2;
      for (let u = 0; u < segU; u++) {
        const l0 = (u / segU) * Math.PI * 2, l1 = ((u + 1) / segU) * Math.PI * 2;
        const a = pt(p0, l0), b = pt(p0, l1), c = pt(p1, l1), d = pt(p1, l0);
        if (v > 0) this.triN(a.p, b.p, c.p, a.n, b.n, c.n, col);
        this.triN(a.p, c.p, d.p, a.n, c.n, d.n, col);
      }
    }
    if (baseHex != null) {
      const bc = hexRGB(baseHex), bn = [0, -dir, 0], ctr = [cx, cy, cz];
      for (let u = 0; u < segU; u++) {
        const l0 = (u / segU) * Math.PI * 2, l1 = ((u + 1) / segU) * Math.PI * 2;
        this.triN(ctr, [cx + rx * Math.cos(l0), cy, cz + rz * Math.sin(l0)], [cx + rx * Math.cos(l1), cy, cz + rz * Math.sin(l1)], bn, bn, bn, bc);
      }
    }
    return this;
  };
  Proto.prototype.geometry = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.P), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.N), 3));
    if (!this.noColor) g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.C), 3));
    if (this.U) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.U), 2));
    if (g.computeBoundingSphere) g.computeBoundingSphere();
    return g;
  };

  // ---------------------------------------------------------------------
  //  PALETTE (LINEAR Lambert reflectance — sRGB hex 0x9aa0a4 blew out to
  //  blinding pure white poles under ACES + outputColorSpace SRGB)
  // ---------------------------------------------------------------------
  const GALV = 0x464b50, GALV_DK = 0x31353a, CONCRETE = 0x44423d, HOUSING = 0x16181b,
    BACKPLATE = 0x121417, SIG_YELLOW = 0x9e7208, ALU = 0x40454a, LUM_BODY = 0x3c4146, LUM_BELLY = 0x24282c,
    BUTTON = 0x585d62;

  // ---------------------------------------------------------------------
  //  DIMENSIONS the placer needs (single source: the prototypes read them)
  // ---------------------------------------------------------------------
  const D = {
    MAST_TOP: 7.7,          // top of the mast / lamp shaft (the luminaire davit rises out of it)
    MAST_R0: 0.21, MAST_R1: 0.13,
    ARM_Y: 6.25,            // mast-arm root height on the pole axis
    ARM_RISE: 0.35,         // the arm climbs this much root -> tip (absolute, never scaled)
    ARM_R0: 0.12, ARM_R1: 0.075,
    HEAD_HALF_H: 0.54,      // vehicle head housing half-height
    HEAD_HANG: 0.76,        // head centre sits this far below the arm's underside
    LENS_Z: 0.135,          // lens plane in front of the head centre
    LENS_DY: 0.355,         // red / amber / green spacing
    LENS_R: 0.152,
    SIDE_BACK: 0.46,        // side-mount head centre sits this far off the pole surface
    PED_POLE_TOP: 4.9, PED_R0: 0.115, PED_R1: 0.085,
    PED_Y: 2.72,            // pedestrian head centre
    PED_LENS_DY: 0.19, PED_LENS: 0.3, PED_OUT: 0.35,   // PED_OUT: lens plane off the pole surface
    SIDE_HEAD_Y: 3.95,      // pole-mounted vehicle head centre (clears the ped head below)
  };
  // radius of a tapered pole at height y (placement: heads bolt to the SURFACE)
  D.mastRAt = function (y) { const t = Math.max(0, Math.min(1, (y - 0.3) / (D.MAST_TOP - 0.3))); return D.MAST_R0 + (D.MAST_R1 - D.MAST_R0) * t; };
  D.pedRAt = function (y) { const t = Math.max(0, Math.min(1, (y - 0.2) / (D.PED_POLE_TOP - 0.2))); return D.PED_R0 + (D.PED_R1 - D.PED_R0) * t; };
  D.armYAt = function (s, L) { return D.ARM_Y + D.ARM_RISE * Math.max(0, Math.min(1, s / (L || 1))); };
  D.armRAt = function (s, L) { return D.ARM_R0 + (D.ARM_R1 - D.ARM_R0) * Math.max(0, Math.min(1, s / (L || 1))); };

  // ---------------------------------------------------------------------
  //  PROTOTYPES
  // ---------------------------------------------------------------------
  const cache = {};
  function once(key, make) { return cache[key] || (cache[key] = make()); }

  /* A steel post's foot, standing on its footing at y: the plate on its anchor bolts, the weld round the post. The door over the
     wires is on the walk's side (-z: the arm goes over the road), its number beside it on a plate. */
  function postFoot(p, y, w, rPost, rDoor) {
    p.box(w, 0.032, w, GALV_DK, 0, y + 0.016, 0);
    for (let i = 0; i < 4; i++) { const x = (i & 1 ? 1 : -1) * w * 0.38, z = (i & 2 ? 1 : -1) * w * 0.38; p.tube([x, y + 0.03, z], [x, y + 0.062, z], 0.026, 0.026, 6, 0x55595d, { cap1: true }); p.tube([x, y + 0.06, z], [x, y + 0.092, z], 0.012, 0.012, 5, 0x55595d, { cap1: true }); }
    p.tube([0, y + 0.03, 0], [0, y + 0.058, 0], rPost + 0.028, rPost + 0.004, 12, GALV_DK, {});
    const D0 = y + 0.52, zd = -(rDoor + 0.002); p.box(0.13, 0.30, 0.022, GALV_DK, 0, D0, zd); p.box(0.104, 0.274, 0.012, GALV, 0, D0, zd - 0.014);
    for (const e of [-0.115, 0.115]) p.box(0.018, 0.018, 0.01, 0x55595d, 0, D0 + e, zd - 0.023);
  }
  // (a number in black on a yellow plate, strapped round the post)
  function postTag(p, y, r) { p.box(0.07, 0.19, 0.008, 0x8a7414, 0, y, -(r + 0.004)); for (let i = -1; i < 2; i++) p.box(0.034, 0.036, 0.004, HOUSING, 0, y + i * 0.055, -(r + 0.0095)); for (const e of [-0.075, 0.075]) p.tube([0, y + e - 0.008, 0], [0, y + e + 0.008, 0], r + 0.003, r + 0.003, 10, GALV_DK, {}); }
  function footing(p, r, h) {
    p.at(0, 0, 0);
    p.tube([0, -0.1, 0], [0, h, 0], r, r * 0.96, 10, CONCRETE, { cap1: true });
  }
  function mastPole() {
    return once("mastPole", function () {
      const p = new Proto();
      footing(p, 0.42, 0.24);
      postFoot(p, 0.24, 0.56, D.MAST_R0, D.mastRAt(0.76)); postTag(p, 2.1, D.mastRAt(2.1));
      p.tube([0, 0.25, 0], [0, D.MAST_TOP, 0], D.MAST_R0, D.MAST_R1, 14, GALV, { cap1: true });
      // arm-root clamp band at the mast-arm height (both arms bolt through it)
      p.tube([0, D.ARM_Y - 0.28, 0], [0, D.ARM_Y + 0.28, 0], D.mastRAt(D.ARM_Y) + 0.035, D.mastRAt(D.ARM_Y) + 0.03, 14, GALV_DK, { cap0: true, cap1: true });
      for (let k = -1; k <= 1; k += 2) p.tube([0, D.ARM_Y + k * 0.28 - 0.02, 0], [0, D.ARM_Y + k * 0.28 + 0.02, 0], D.mastRAt(D.ARM_Y) + 0.055, D.mastRAt(D.ARM_Y) + 0.055, 14, GALV_DK, { cap0: true, cap1: true });
      return p.geometry();
    });
  }
  function mastArm() {
    return once("mastArm", function () {
      // unit length along +Z; the instance scales Z only
      const p = new Proto();
      p.tube([0, 0, 0], [0, D.ARM_RISE, 1], D.ARM_R0, D.ARM_R1, 10, GALV, { cap1: true });
      return p.geometry();
    });
  }
  function pedPole() {
    return once("pedPole", function () {
      const p = new Proto();
      footing(p, 0.26, 0.2);
      // a cast foot, square below and round above, that breaks away when a car takes it; its door
      p.box(0.34, 0.05, 0.34, ALU, 0, 0.225, 0); p.tube([0, 0.25, 0], [0, 0.52, 0], 0.165, 0.135, 10, ALU, {}); p.tube([0, 0.52, 0], [0, 0.56, 0], 0.145, 0.14, 12, ALU, { cap0: true, cap1: true });
      for (let i = 0; i < 4; i++) { const x = (i & 1 ? 1 : -1) * 0.135, z = (i & 2 ? 1 : -1) * 0.135; p.tube([x, 0.25, z], [x, 0.285, z], 0.02, 0.02, 6, 0x55595d, { cap1: true }); }
      p.box(0.10, 0.15, 0.02, GALV_DK, 0, 0.385, -0.152);
      p.tube([0, 0.2, 0], [0, D.PED_POLE_TOP, 0], D.PED_R0, D.PED_R1, 12, ALU, { cap1: true });
      p.dome(D.PED_R1 + 0.01, 0.06, D.PED_R1 + 0.01, 10, 3, ALU, 0, D.PED_POLE_TOP, 0, 1);
      return p.geometry();
    });
  }
  // 12-inch three-section vehicle head, face on +Z, origin at the head centre
  function vehicleHead(mount) {
    return once("vehHead:" + mount, function () {
      const p = new Proto();
      p.box(0.37, D.HEAD_HALF_H * 2, 0.26, HOUSING, 0, 0, 0);                   // housing
      // three boxes one on another, each with its own door: the joints, the wing screws
      for (let k = -1; k <= 1; k++) { if (k) p.box(0.378, 0.012, 0.264, BACKPLATE, 0, k * D.LENS_DY / 2, 0); p.box(0.02, 0.05, 0.03, GALV_DK, 0.192, k * D.LENS_DY, 0.09); }
      // backplate: yellow border behind a black field, real depth apart
      p.box(0.71, 1.44, 0.02, SIG_YELLOW, 0, 0, -0.155);
      p.box(0.56, 1.29, 0.022, BACKPLATE, 0, 0, -0.143);
      // a tunnel visor over every lens, open underneath (the lens itself is
      // the instanced pool the traffic phase drives)
      for (let k = -1; k <= 1; k++) {
        const y = k * D.LENS_DY;
        p.tube([0, y, 0.13], [0, y, 0.39], D.LENS_R + 0.03, D.LENS_R + 0.045, 12, HOUSING,
          { th0: -Math.PI * 0.74, th1: Math.PI * 0.74, up: [0, 1, 0] });
      }
      if (mount === "top") {
        p.box(0.08, 0.24, 0.08, HOUSING, 0, D.HEAD_HALF_H + 0.12, 0);         // span-wire / arm bracket
        p.box(0.2, 0.04, 0.12, GALV_DK, 0, D.HEAD_HALF_H + 0.24, 0);          // arm clamp saddle
      } else {
        for (let k = -1; k <= 1; k += 2) {                                       // two pole brackets
          p.box(0.06, 0.06, D.SIDE_BACK - 0.16, GALV_DK, 0, k * 0.36, -0.16 - (D.SIDE_BACK - 0.16) / 2);
          p.box(0.14, 0.14, 0.03, GALV_DK, 0, k * 0.36, -D.SIDE_BACK + 0.015);
        }
      }
      return p.geometry();
    });
  }
  // pedestrian head (hand over person) + push-button housing, origin on the
  // POLE SURFACE at the head's centre height, face on +Z
  function pedHead() {
    return once("pedHead", function () {
      const p = new Proto();
      const zc = D.PED_OUT - 0.1;
      p.box(0.44, 0.8, 0.2, HOUSING, 0, 0, zc);
      for (let k = -1; k <= 1; k += 2) p.box(0.06, 0.06, zc - 0.1, GALV_DK, 0, k * 0.27, (zc - 0.1) / 2);   // clamp arms
      for (let k = -1; k <= 1; k += 2) {                                         // hoods: top + sides per section
        const y = k * D.PED_LENS_DY;
        p.box(0.42, 0.02, 0.16, HOUSING, 0, y + 0.17, D.PED_OUT + 0.08);
        p.box(0.02, 0.34, 0.16, HOUSING, -0.2, y, D.PED_OUT + 0.08);
        p.box(0.02, 0.34, 0.16, HOUSING, 0.2, y, D.PED_OUT + 0.08);
      }
      // push button at 1.05 m above the footway
      const by = 1.05 - D.PED_Y;
      p.box(0.12, 0.18, 0.07, 0x23262a, 0, by, 0.035);
      p.tube([0, by + 0.01, 0.07], [0, by + 0.01, 0.085], 0.032, 0.03, 12, BUTTON, { cap1: true });
      return p.geometry();
    });
  }
  // COBRA LUMINAIRE on the CBZ.lampMast solve LM. withPole=false builds the
  // davit + head only (it rises out of a mast pole's top instead).
  function lumOffsets(LM) {
    const bellyY = LM.tipY - 0.04;
    return { bellyY: bellyY, bulbY: bellyY - 0.035, bulbZ: LM.tipZ + 0.33, headZ: LM.tipZ + 0.33 };
  }
  function luminaire(LM, withPole, key) {
    return once("lum:" + key + ":" + (withPole ? 1 : 0), function () {
      const p = new Proto();
      const top = LM.poleH - 0.3;
      if (withPole) {
        footing(p, 0.3, 0.2); postFoot(p, 0.2, 0.42, 0.155, 0.152); postTag(p, 2.0, 0.155 + (LM.poleR - 0.155) * (1.8 / (top - 0.2)));
        p.tube([0, 0.2, 0], [0, top, 0], 0.155, LM.poleR, 12, GALV, { cap1: true });
      }
      // DAVIT: rises vertically out of the shaft top and bends out over the
      // road to the solved tip — one sweep, so pole, arm and head cannot part.
      const y0 = top - 0.25, yT = LM.tipY, bend = Math.min(1.1, LM.tipZ * 0.45);
      const path = [];
      const N = 8;
      for (let i = 0; i <= N; i++) {            // quadratic bezier (0,y0,0) -> ctrl (0,yT,0) -> (0,yT,bend)
        const t = i / N, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
        path.push({ x: 0, y: a * y0 + b * yT + c * yT, z: c * bend, r: 0.085 - 0.012 * t });
      }
      path.push({ x: 0, y: yT, z: LM.tipZ, r: 0.06 });
      p.sweep(path, 9, GALV, {});
      const o = lumOffsets(LM);
      // slip fitter + the head: a domed shell with a flat belly the lens hangs from
      p.tube([0, yT, LM.tipZ - 0.14], [0, yT, LM.tipZ + 0.02], 0.075, 0.08, 10, LUM_BODY, {});
      p.dome(0.26, 0.2, 0.5, 14, 5, LUM_BODY, 0, o.bellyY, o.headZ, 1, null);
      p.tube([0, o.bellyY + 0.17, o.headZ - 0.16], [0, o.bellyY + 0.235, o.headZ - 0.16], 0.042, 0.04, 8, 0x5b6670, { cap1: true });   // the eye that lights it at dusk
      // the belly is an open SKIRT: a shallow elliptical rim hangs 4 cm below
      // the shell, and the flat glass lens sits recessed inside it, so from
      // the side by day you see a grey housing edge, not a glowing disc
      const skirt = [];
      for (let i = 0; i <= 16; i++) {
        const a = i / 16 * Math.PI * 2;
        skirt.push([Math.cos(a) * 0.25, Math.sin(a) * 0.49]);
      }
      for (let i = 0; i < 16; i++) {
        const a0 = skirt[i], a1 = skirt[i + 1];
        const n0 = [a0[0] / 0.25, 0, a0[1] / 0.49], n1 = [a1[0] / 0.25, 0, a1[1] / 0.49];
        const col = hexRGB(LUM_BODY);
        const P0 = [a0[0], o.bellyY + 0.005, o.headZ + a0[1]], P1 = [a1[0], o.bellyY + 0.005, o.headZ + a1[1]];
        const Q0 = [a0[0], o.bellyY - 0.04, o.headZ + a0[1]], Q1 = [a1[0], o.bellyY - 0.04, o.headZ + a1[1]];
        p.triN(P0, P1, Q1, n0, n1, n1, col); p.triN(P0, Q1, Q0, n0, n1, n0, col);
        const m0 = [-n0[0], 0, -n0[2]], m1 = [-n1[0], 0, -n1[2]];   // inner face of the rim
        p.triN(P0, Q1, P1, m0, m1, m1, hexRGB(LUM_BELLY)); p.triN(P0, Q0, Q1, m0, m0, m1, hexRGB(LUM_BELLY));
      }
      return p.geometry();
    });
  }
  // WHAT THEY ARE FROM ACROSS THE STREET (a phone: core/drawpack.js plainForms)
  function pedHeadPlain() {
    const by = 1.05 - D.PED_Y;
    return { err: 0.05, reach: 0.5, r: 1.3, y: -0.5, parts: [{ box: [0.44, 0.8, 0.3], at: [0, 0, D.PED_OUT - 0.05], hex: HOUSING }, { box: [0.05, 0.6, 0.18], at: [0, 0, 0.09], hex: GALV_DK, min: 0.18 }, { box: [0.12, 0.18, 0.075], at: [0, by, 0.038], hex: 0x272a2e, min: 0.12 }] };
  }
  function luminairePlain(LM, withPole) {
    const top = LM.poleH - 0.3, y0 = top - 0.25, yT = LM.tipY, bend = Math.min(1.1, LM.tipZ * 0.45), o = lumOffsets(LM), P = [];
    const bar = function (p, q, r, o) { const y1 = p[0], z1 = p[1], y2 = q[0], z2 = q[1], l = Math.hypot(y2 - y1, z2 - z1); P.push(Object.assign({ box: [r * 1.8, l + r, r * 1.8], at: [0, (y1 + y2) / 2, (z1 + z2) / 2], turn: [Math.atan2(z2 - z1, y2 - y1), 0, 0], hex: GALV }, o)); };
    if (withPole) {
      P.push({ tube: [0.295, 0.3], at: [0, 0.05, 0], hex: CONCRETE, min: 0.12 }, { tube: [0.18, 0.44], at: [0, 0.4, 0], hex: 0x3b3f44, min: 0.1 });
      P.push({ tube: [(0.155 + LM.poleR) / 2, top - 0.2], at: [0, (0.2 + top) / 2, 0], hex: GALV });
    }
    // (the head's underside stays over the lit glass in it, a mesh of its own. The bend of the davit in two pieces,
    // farther off in one, and its arm)
    const h = yT - y0, bz = function (t) { return [(1 - t) * (1 - t) * y0 + (2 * (1 - t) * t + t * t) * yT, t * t * bend]; }, a = bz(0.5), b = bz(0.8);
    const root = [y0, 0], tip = [yT, LM.tipZ]; bar(root, a, 0.08, { min: 0.1 }); bar(a, b, 0.075, { min: 0.1 }); bar(root, b, 0.078, { max: 0.1 }); bar(b, tip, 0.066);
    P.push({ tube: [0.253, 0.1, 0.49], at: [0, o.bellyY + 0.075, o.headZ], hex: LUM_BODY }, { tube: [0.18, 0.07, 0.35], at: [0, o.bellyY + 0.15, o.headZ], hex: LUM_BODY, min: 0.1 });
    return { err: 0.05, reach: 1e6, r: LM.poleH * 0.62 + 1, y: LM.poleH / 2, parts: P };
  }
  // lens-only geometries (no vertex colour: tint lives in instanceColor)
  function discZ(r, seg) {
    const p = new Proto(); p.noColor = true;
    const n = [0, 0, 1];
    for (let s = 0; s < seg; s++) {
      const a0 = s / seg * Math.PI * 2, a1 = (s + 1) / seg * Math.PI * 2;
      p.triN([0, 0, 0], [Math.cos(a0) * r, Math.sin(a0) * r, 0], [Math.cos(a1) * r, Math.sin(a1) * r, 0], n, n, n, [1, 1, 1]);
    }
    return p.geometry();
  }
  function signalLens() { return once("sigLens", function () { return discZ(D.LENS_R, 16); }); }
  function pedLens(which) {
    // one shared icon texture: hand in the left half, walking person in the right
    return once("pedLens:" + which, function () {
      const p = new Proto({ uv: true }); p.noColor = true;
      const h = D.PED_LENS / 2;
      const r = which === "hand" ? { u0: 0, v0: 0, u1: 0.5, v1: 1 } : { u0: 0.5, v0: 0, u1: 1, v1: 1 };
      p.quad([0, 0, 0], [h, 0, 0], [0, 0, 1], h, 0xffffff, r);
      return p.geometry();
    });
  }
  function lampLens() {
    // FLAT glass lens facing straight down (a flat ellipse, normal -Y),
    // recessed inside the head's skirt: edge-on by day, a bright oval from
    // below at night. Never a bowl or a sphere (those read as a white ball).
    return once("lampLens", function () {
      const p = new Proto(); p.noColor = true;
      const n = [0, -1, 0], seg = 16;
      for (let s2 = 0; s2 < seg; s2++) {
        const a0 = s2 / seg * Math.PI * 2, a1 = (s2 + 1) / seg * Math.PI * 2;
        p.triN([0, 0, 0], [Math.cos(a0) * 0.22, 0, Math.sin(a0) * 0.44], [Math.cos(a1) * 0.22, 0, Math.sin(a1) * 0.44], n, n, n, [1, 1, 1]);
      }
      return p.geometry();
    });
  }

  // ---------------------------------------------------------------------
  //  TEXTURES
  // ---------------------------------------------------------------------
  let _pedTex = null;
  function canvas(w, h) {
    if (typeof document === "undefined" || !document.createElement) return null;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    return cv;
  }
  function finishTex(cv) {
    const t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  // MUTCD pedestrian symbols, white on black (instance colour tints them)
  function pedTexture() {
    if (_pedTex) return _pedTex;
    const W = 128, H = 64, cv = canvas(W, H); if (!cv) return null;
    const g = cv.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff"; g.strokeStyle = "#fff"; g.lineCap = "round";
    // raised hand (left half)
    const hx = 32, hy = 34;
    g.fillRect(hx - 11, hy - 4, 22, 20);                      // palm
    for (let i = 0; i < 4; i++) g.fillRect(hx - 11 + i * 5.8, hy - 22 + (i === 0 || i === 3 ? 4 : 0), 4.4, 20);   // fingers
    g.beginPath(); g.moveTo(hx + 11, hy + 6); g.lineTo(hx + 20, hy - 4); g.lineWidth = 5; g.stroke();          // thumb
    g.beginPath(); g.arc(hx, hy + 14, 11, 0, Math.PI); g.fill();                                              // heel of the hand
    // walking person (right half)
    const px = 96, py = 32;
    g.beginPath(); g.arc(px + 2, py - 20, 5.5, 0, Math.PI * 2); g.fill();          // head
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(px + 1, py - 12); g.lineTo(px - 1, py + 6); g.stroke(); // torso
    g.lineWidth = 4.5;
    g.beginPath(); g.moveTo(px, py - 9); g.lineTo(px - 9, py); g.stroke();         // back arm
    g.beginPath(); g.moveTo(px, py - 9); g.lineTo(px + 9, py - 2); g.stroke();     // front arm
    g.lineWidth = 5.5;
    g.beginPath(); g.moveTo(px - 1, py + 6); g.lineTo(px - 10, py + 26); g.stroke(); // back leg
    g.beginPath(); g.moveTo(px - 1, py + 6); g.lineTo(px + 6, py + 16); g.lineTo(px + 9, py + 27); g.stroke(); // front leg
    _pedTex = finishTex(cv);
    return _pedTex;
  }

  // ---------------------------------------------------------------------
  //  CHUNKED INSTANCING — one InstancedMesh per (cell, part), frustum-culled
  // ---------------------------------------------------------------------
  // A city-wide InstancedMesh must be frustumCulled=false (r128 culls it by
  // the PROTOTYPE's bounding sphere, which sits at the origin), and then every
  // lamp in the world is vertex-shaded every frame, even from a highway 2 km
  // away. So each part is split into CELL x CELL m cells; each cell gets its
  // own mesh on a geometry that SHARES the prototype's attribute buffers but
  // carries its own boundingSphere, enclosing that cell's instances in world
  // space. r128 then culls whole cells like any mesh (camera AND shadow).
  //
  // chunked() returns a SET that also behaves like one big InstancedMesh for
  // callers that address instances by their GLOBAL index (city/props.js's
  // hitProp zero-scales a shot lamp through lampPools.bulb/glow by lampIdx):
  // set.setMatrixAt(i, m) / set.setColorAt(i, c) route to (mesh, local) and
  // flag that mesh's buffer; set.instanceMatrix / set.instanceColor are inert
  // stand-ins so `x.instanceMatrix.needsUpdate = true` stays harmless.
  // 260 m spatial cluster cells (4.5x tighter than legacy 550 m): balances
  // frustum/occlusion/shadow-range culling without splitting into 30+ flight calls.
  const CELL = 260;
  // DISTANCE GATE (invisible-distance only): every set registers here and a
  // 2 Hz tick hides any cell whose nearest point is past where it can be seen.
  // No private radii (owner 2026-10-11: nothing may appear in view): a set
  // states its SIZE, { px: metres }, and core/sight.js says how far a thing
  // that size is still a pixel (and inside the eye's fog); "sight" = to the
  // fog. A lamp post's head (0.6 m) is the default. resetSets() at the start
  // of each world build.
  const HW_DIST = CBZ.isMobileDevice ? { px: 0.9 } : { px: 0.7 };
  function gateOf(set) {
    const m = set.maxDist;
    if (!m) return 0;
    if (typeof m === "number") return m;
    if (!CBZ.sight) return 700;
    const reach = CBZ.sight().reach;
    if (m === "sight") return reach;
    if (m.px > 0) return Math.min(reach, CBZ.sightPixelRange ? CBZ.sightPixelRange(m.px) : 700);
    return reach;
  }
  let live = [], tickOn = false, looks = 0;
  function resetSets() { live = []; if (CBZ.plainForms) CBZ.plainForms.clear(); }
  function register(set) {
    live.push(set);
    if (!tickOn && CBZ.onAlways) {
      tickOn = true;
      (CBZ.eyeHides || (CBZ.eyeHides = [])).push(function (L) { for (const q of live) if (q.enabled !== false) for (const m of q.meshes || []) if (m._eyeHid) L.push(m); });
      let acc = 1;
      CBZ.onAlways(999.3, function (dt) {
        const g = CBZ.game;
        if (!g || g.mode !== "city") return;
        acc += (dt || 0.016);
        const occOn = !!(CBZ.viewOcclusionValid && CBZ.viewOcclusionValid());
        if (!occOn && acc < 0.25) return;
        acc = 0;
        // (a freed district's hardware is nobody's: core/citystream.js letGo)
        if (++looks % 40 === 0) live = live.filter(function (s) { return !s.meshes || !s.meshes.length || !s.meshes.every(function (m) { return m.userData && m.userData._cbzFreed; }); });
        cullSets(live, CBZ.camera && CBZ.camera.position, occOn);
      });
    }
    return set;
  }
  // plain meshes (any non-chunked pool) joining the gate
  function registerMeshes(meshes, maxDist) {
    const ms = meshes.filter(function (m) { return m && m.geometry && m.geometry.boundingSphere; });
    for (const m of ms) { const b = m.geometry.boundingSphere; m._cellC = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }; }
    return register({ meshes: ms, enabled: true, maxDist: maxDist });
  }
  // items: [{x,y,z,ry,sx,sy,sz}]
  const _m4 = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
  const _Y = new THREE.Vector3(0, 1, 0);
  function setInst(im, i, it) {
    _p.set(it.x, it.y, it.z);
    if (_q.setFromAxisAngle) _q.setFromAxisAngle(_Y, it.ry || 0);
    _s.set(it.sx == null ? 1 : it.sx, it.sy == null ? 1 : it.sy, it.sz == null ? 1 : it.sz);
    _m4.compose(_p, _q, _s);
    im.setMatrixAt(i, _m4);
  }
  let _litVC = null;
  function hardwareMaterial(doubleSide) {
    if (doubleSide) {
      if (!cache._matDS) { cache._matDS = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }); cache._matDS._shared = true; }
      return cache._matDS;
    }
    if (!_litVC) { _litVC = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); _litVC._shared = true; }
    return _litVC;
  }
  // what lies IN the footway (a tree's grate): drawn as far forward as the footway is (streetkit.js footMat, -1 -3), or its concrete shows through
  // the iron from five metres on
  let _inGround = null;
  function groundMaterial() {
    if (!_inGround) { _inGround = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }); _inGround._shared = true; }
    return _inGround;
  }
  // a geometry that shares every attribute buffer with `geo` (no copy)
  function shareGeo(geo) {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    if (geo.index && g.setIndex) g.setIndex(geo.index);
    return g;
  }
  function protoRadius(geo) {
    if (!geo.boundingSphere && geo.computeBoundingSphere) geo.computeBoundingSphere();
    const s = geo.boundingSphere;
    if (!s || !s.center) return 12;
    return Math.hypot(s.center.x, s.center.y, s.center.z) + s.radius;
  }
  function packOn() {
    const v = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK;
    if (v === false || v === "0") return false;
    if (CBZ.deviceClass === "phone" || v === "all") return true;
    return !!(CBZ.renderer ? CBZ.renderer.capabilities && CBZ.renderer.capabilities.isWebGL2 && !CBZ.renderer.isWebGPURenderer : typeof WebGL2RenderingContext !== "undefined");
  }
  // (drawn instance by instance via core/drawpack.js on phone and desktop WebGL2: small cells only cost draws)
  const CELLS = (PHONE || packOn()) ? CELL * 3 : CELL;
  function cellOf(x, z, cs) { cs = cs || CELLS; return Math.floor(x / cs) + "," + Math.floor(z / cs); }
  // o: {cast, receive, order, userData, perMesh(im, count)}
  function chunked(name, geo, mat, items, o) {
    o = o || {};
    const n = items.length;
    const set = {
      isChunkSet: true, name: name, meshes: [], count: n, material: mat,
      map: new Int32Array(n).fill(-1), local: new Int32Array(n),
      instanceMatrix: { needsUpdate: false }, instanceColor: { needsUpdate: false },
      enabled: true, maxDist: o.maxDist != null ? o.maxDist : (name === "kerb-grate" ? 110 : HW_DIST),
      setMatrixAt: function (i, m) {
        const mi = this.map[i]; if (mi < 0) return;
        const im = this.meshes[mi]; im.setMatrixAt(this.local[i], m); im.instanceMatrix.needsUpdate = true;
      },
      getMatrixAt: function (i, m) { const mi = this.map[i]; if (mi >= 0) this.meshes[mi].getMatrixAt(this.local[i], m); },
      setColorAt: function (i, c) {
        const mi = this.map[i]; if (mi < 0) return;
        const im = this.meshes[mi]; im.setColorAt(this.local[i], c);
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      },
      meshOf: function (i) { const mi = this.map[i]; return mi < 0 ? null : this.meshes[mi]; },
      addTo: function (root) { for (const m of this.meshes) root.add(m); return this; },
    };
    if (!n || !geo || !THREE.InstancedMesh) return set;
    register(set);
    const cells = new Map();
    const cs = (PHONE || packOn()) ? CELL * 3 : CELL;
    for (let i = 0; i < n; i++) {
      const k = cellOf(items[i].x, items[i].z, cs);
      let c = cells.get(k); if (!c) { c = []; cells.set(k, c); }
      c.push(i);
    }
    const pr = protoRadius(geo);
    if (CBZ.softEdge) CBZ.softEdge(mat);              // (it dissolves before its distance ends: core/sight.js)
    cells.forEach(function (idx) {
      const im = new THREE.InstancedMesh(shareGeo(geo), mat, idx.length);
      im.name = "street-hw-" + name;
      let cx = 0, cy = 0, cz = 0, sMax = 1;
      let mnX = 1e9, mxX = -1e9, mnY = 1e9, mxY = -1e9, mnZ = 1e9, mxZ = -1e9;
      for (let j = 0; j < idx.length; j++) {
        const it = items[idx[j]];
        setInst(im, j, it);
        set.map[idx[j]] = set.meshes.length; set.local[idx[j]] = j;
        cx += it.x; cy += it.y; cz += it.z;
        if (it.x < mnX) mnX = it.x; if (it.x > mxX) mxX = it.x;
        if (it.y < mnY) mnY = it.y; if (it.y > mxY) mxY = it.y;
        if (it.z < mnZ) mnZ = it.z; if (it.z > mxZ) mxZ = it.z;
        sMax = Math.max(sMax, it.sx || 1, it.sy || 1, it.sz || 1);
      }
      cx /= idx.length; cy /= idx.length; cz /= idx.length;
      let r = 0;
      for (let j = 0; j < idx.length; j++) {
        const it = items[idx[j]];
        r = Math.max(r, Math.hypot(it.x - cx, it.y - cy, it.z - cz));
      }
      const padR = pr * sMax;
      r += padR;
      // Each instance transforms the prototype. Keep cell coordinates out
      // of that transform, including in secondary views and raycasts.
      if (THREE.Sphere && THREE.Vector3) {
        im.geometry.boundingSphere = geo.boundingSphere && geo.boundingSphere.clone ? geo.boundingSphere.clone() : null;
        im._cbzCellSphere = im.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), r);
      }
      im._cellC = { x: cx, y: cy, z: cz, r: r };
      im._cellBox = { x0: mnX - padR, y0: mnY - 1, z0: mnZ - padR, x1: mxX + padR, y1: mxY + padR + 2, z1: mxZ + padR };
      im._wantCast = !!o.cast;
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = !!o.cast; im.receiveShadow = o.receive !== false;
      im.frustumCulled = true;
      if (o.order != null) im.renderOrder = o.order;
      // userData: batch.js skips it, farcull leaves it to the frustum
      im.userData.terrain = true;
      im.userData.streetHardware = name;
      if (o.userData) for (const k in o.userData) im.userData[k] = o.userData[k];
      if (o.perMesh) o.perMesh(im, idx.length);
      if (o.plain && CBZ.plainForms) CBZ.plainForms.add(im, o.plain);
      set.meshes.push(im);
    });
    return set;
  }
  // distance + occlusion + shadow-range gate for chunked street hardware:
  // a cell draws only when within maxDist and not strictly behind skyscrapers;
  // castShadow only turns on for cells close to the active sun shadow box.
  const HIGH = [300, 420, 0];          // (core/sight.js drawAir)
  function cullSets(sets, cam, occOn) {
    const shFrame = !!(occOn && CBZ.viewOcclusionShadowFrame && CBZ.viewOcclusionShadowFrame());
    const sunT = CBZ.sun && CBZ.sun.target && CBZ.sun.target.position;
    const sx = sunT ? sunT.x : (cam ? cam.x : 0);
    const sz = sunT ? sunT.z : (cam ? cam.z : 0);
    const camY = cam ? cam.y : 0;
    const _arena = CBZ.city && CBZ.city.arena;
    const _gY = (cam && _arena && typeof _arena.groundHeightAt === "function") ? Math.max(0, +_arena.groundHeightAt(cam.x, cam.z) || 0) : 0;
    const camAgl = camY - _gY;
    // All sets share this terrain sample, including the per-draw fade in sight.js.
    HIGH[2] = _gY;
    for (let s = 0; s < sets.length; s++) {
      const set = sets[s];
      const md0 = gateOf(set);
      const nm = set.name || "";
      const isLens = nm === "lamp-lens" || nm.indexOf("lens") >= 0;
      const isMicro = nm === "kerb-grate" || nm === "kerb-meter";
      const md = isLens ? Math.min(md0 || 9999, 180) : (nm === "kerb-meter" ? Math.min(md0 || 9999, 130) : md0);
      const isLampOrMast = nm === "lamp-post" || nm === "signal-mast" || nm === "signal-arm" || nm === "signal-pedestal" || nm === "mast-luminaire";
      const shLim = isLampOrMast ? 72 : 105;
      /* FROM HIGH UP THERE ARE NONE OF THESE. All of them went out in one frame as the eye passed 420 m, trees of six
         pixels among them. Now their distance draws in while it climbs from 300 m to there, and each dissolves before it. */
      const high = (isLens || isMicro || isLampOrMast || nm === "ped-head" || nm === "ped-signal-hand" || nm === "ped-signal-walk" || nm.indexOf("signal") === 0 || nm.indexOf("kerb-tree") === 0);
      const gone = high && camAgl > HIGH[1] + 1;
      for (let i = 0; i < set.meshes.length; i++) {
        const m = set.meshes[i], c = m._cellC;
        m.userData.drawDist = md || 0;      // (each lamp and hydrant by its own distance: core/drawpack.js, and its dissolve: core/sight.js)
        if (high && !m.userData.drawAir) m.userData.drawAir = HIGH;
        let vis = set.enabled && !gone, eye = false;
        if (vis && md && c && cam) vis = Math.hypot(c.x - cam.x, (c.y || 0) - camY, c.z - cam.z) - c.r < md;
        if (vis && occOn && !shFrame && m._cellBox) {
          const b = m._cellBox;
          if (CBZ.isBoxOccluded(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, 1.0)) { vis = false; eye = true; }
        }
        if (vis && cam && m._syncBlades) m._syncBlades(cam, camAgl > HIGH[0] ? 1 : md);
        if (m.visible !== vis) m.visible = vis;
        m._eyeHid = eye;                    // (behind houses for the main eye: another camera has it, core/viewscope.js)
        if (m._wantCast && c) {
          const wantSh = vis && camAgl < 90 && (Math.hypot(c.x - sx, c.z - sz) - c.r < shLim);
          if (m.castShadow !== wantSh) m.castShadow = wantSh;
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  //  GROUND LIGHT POOLS — additive decals, chunked like the hardware
  // ---------------------------------------------------------------------
  // items: [{x,y,z,ry,sx,sz,color:hex,k}] ; sx across local X, sz along local Z
  // The falloff is computed in the fragment shader (no texture, no encoding
  // or alpha-premultiply question) and the tint is a per-instance attribute
  // (aTint), so a pool is exactly: tint * falloff(r) * uI, added to the
  // surface under it. uI is the night ramp (setPoolIntensity).
  function poolGeometry() {
    return once("poolGeo", function () {
      const p = new Proto({ uv: true }); p.noColor = true;
      p.quad([0, 0, 0], [0.5, 0, 0], [0, 1, 0], 0.5, 0xffffff, { u0: 0, v0: 0, u1: 1, v1: 1 });
      return p.geometry();
    });
  }
  function poolMaterial() {
    const m = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: [
        "attribute vec3 aTint;",
        "attribute vec2 aShape;",
        "varying vec3 vTint;",
        "varying vec2 vUv;",
        "varying vec2 vM;",
        "varying vec2 vShape;",
        "void main() {",
        "  vTint = aTint;",
        "  vUv = uv;",
        "  vShape = aShape;",
        // the quad in METRES (local x along uv.x, local +z toward the road =
        // -uv.y; see poolGeometry), from the instance's own scale
        "  vec2 sc = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));",
        "  vM = vec2(uv.x - 0.5, 0.5 - uv.y) * sc;",
        "  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      /* THE LAMP FOOTPRINT (aShape = (nadir z offset m, lamp height m)).
         The output is added AFTER tone mapping (a raw ShaderMaterial writes
         display values), so the falloff is the tone-mapped one, fitted in a
         plain-node model of the real pipeline (renderer.js ACES+grade at the
         deep-night exposure 1.16 x 0.68, asphalt albedo 0.068, night hemi
         0x2c3c62 x 0.34, 8.4 m heads every 13 m on alternating kerbs of an
         18 m road) against the physical sum of cos^3 illuminance, and the
         first answer, (1 + d^2/H^2)^-0.9, was a good fit to that sum: a road
         lit like a room. Every pool kept a third of itself 13 m away, three or
         four lay on any spot, and in the photographs a lamp-lined street was
         one flat orange sheet with the asphalt's own texture gone under it.
         The city's night is dark now (core/lights.js), and a street in it is
         pools with dark between them:
           a = (1 + d^2/H^2)^-2.2
         (6% at 13 m), times a smoothstep(0.6, 1) rim so the ellipse edge is
         never seen. Kerb lane under a lamp to between two: 119 to 20 of 255
         near you, where the real lamps add the texture; it was 133 to 33, and
         88 to 107 all along the centre line, which is 55 to 58 now.
         The old exp/(1-r)^2 disc at 15 x 11 m is kept
         for aShape.y == 0 (the signal washes, which were not re-tuned). */
      fragmentShader: [
        "uniform float uI;",
        "varying vec3 vTint;",
        "varying vec2 vUv;",
        "varying vec2 vM;",
        "varying vec2 vShape;",
        "void main() {",
        "  vec2 d = vUv * 2.0 - 1.0;",
        "  float r2 = dot(d, d);",
        "  if (r2 >= 1.0) discard;",
        "  float r = sqrt(r2);",
        "  float a;",
        "  if (vShape.y > 0.0) {",
        "    vec2 q = vec2(vM.x, vM.y - vShape.x);",
        "    a = pow(1.0 + dot(q, q) / (vShape.y * vShape.y), -2.2) * (1.0 - smoothstep(0.6, 1.0, r));",
        "  } else {",
        // hot spot + a soft shoulder that reaches 0 at the rim (signal washes)
        "    a = 0.62 * exp(-r2 * 9.0) + 0.38 * pow(1.0 - r, 2.0);",
        "  }",
        "  gl_FragColor = vec4(vTint * (a * uI), 1.0);",
        "}",
      ].join("\n"),
    });
    m._shared = true;
    if (CBZ.smokeAir) CBZ.smokeAir.own(m); return m;
  }
  function setPoolColor(set, i, hex, k) {
    const im = set.meshOf ? set.meshOf(i) : null;
    if (!im) return;
    const a = im.geometry.attributes.aTint;
    if (!a) return;
    const rgb = hexRGB(hex), s = k == null ? 1 : k, j = set.local[i] * 3;
    a.array[j] = rgb[0] * s; a.array[j + 1] = rgb[1] * s; a.array[j + 2] = rgb[2] * s;
    a.needsUpdate = true;
  }
  // it.nz / it.h: a lamp's nadir along local z (metres from the quad centre)
  // and its height over the pool; h 0 = the plain wash (signals)
  function setPoolShape(set, i, nz, h) {
    const im = set.meshOf ? set.meshOf(i) : null;
    if (!im) return;
    const a = im.geometry.attributes.aShape;
    if (!a) return;
    const j = set.local[i] * 2;
    a.array[j] = nz || 0; a.array[j + 1] = h || 0;
    a.needsUpdate = true;
  }
  function lightPools(items) {
    if (!items.length || !THREE.InstancedMesh || !THREE.ShaderMaterial || !THREE.InstancedBufferAttribute) return null;
    const mat = poolMaterial();
    const set = chunked("light-pools", poolGeometry(), mat, items.map(function (it) {
      return { x: it.x, y: it.y, z: it.z, ry: it.ry, sx: it.sx, sy: 1, sz: it.sz };
    }), {
      cast: false, receive: false, order: 3, maxDist: "sight",     // a pool of light reads from far at night
      // batch-exempt (batch.js would drop polygonOffset)
      userData: { roadPaint: true },
      perMesh: function (im, count) {
        im.geometry.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
        im.geometry.setAttribute("aShape", new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
      },
    });
    for (let i = 0; i < items.length; i++) {
      setPoolColor(set, i, items[i].color, items[i].k);
      setPoolShape(set, i, items[i].nz, items[i].h);
    }
    set.enabled = false;              // the night driver turns it on at dusk
    for (const m of set.meshes) m.visible = false;
    return set;
  }
  function setPoolIntensity(set, v) {
    if (!set) return;
    set.material.uniforms.uI.value = v;
    set.enabled = v > 0.02;
  }
  // seat a decal footprint on the DRAWN ground stack (world.js's groundDecalY):
  // the highest surface anywhere under the ellipse, so a raised footway never
  // swallows the part of the pool that falls on it.
  function seatY(city, x, z, ry, sx, sz) {
    const f = city && city.groundDecalY;
    if (typeof f !== "function") return 0.1;
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
    let y = -Infinity;
    const pts = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];
    for (const q of pts) {
      const lx = q[0] * sx, lz = q[1] * sz;
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      const h = +f(wx, wz);
      if (Number.isFinite(h) && h > y) y = h;
    }
    return (Number.isFinite(y) ? y : 0) + 0.02;
  }

  CBZ.streetHW = {
    D: D,
    Proto: Proto,
    mastPole: mastPole, mastArm: mastArm, pedPole: pedPole,
    vehicleHead: vehicleHead, pedHead: pedHead,
    luminaire: luminaire, lumOffsets: lumOffsets, luminairePlain: luminairePlain, pedHeadPlain: pedHeadPlain,
    signalLens: signalLens, pedLens: pedLens, lampLens: lampLens,
    pedTexture: pedTexture,
    hardwareMaterial: hardwareMaterial, groundMaterial: groundMaterial, chunked: chunked, cullSets: cullSets, resetSets: resetSets, registerMeshes: registerMeshes, setInst: setInst, CELL: CELL,
    lightPools: lightPools, setPoolColor: setPoolColor, setPoolShape: setPoolShape, setPoolIntensity: setPoolIntensity, seatY: seatY,
  };
})();
