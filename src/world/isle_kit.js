/* ============================================================
   world/isle_kit.js — WHAT THE ISLES' SMALL BUILDERS DRAW WITH.

   One pen: solid pieces (boxes at any turn, beams between two points,
   turned columns, gables, boulders) laid straight into flat arrays with a
   linear albedo a piece, flushed as ONE mesh on ONE shared material. The
   landmarks an island has and no other (world/island_landmarks.js), the
   small wild places between the islands (world/isles_wild.js) and what
   floats in the fairways (world/isles_sea.js) are all drawn with it.

     const K = CBZ.isleKit();
     K.box(x, y, z, w, h, d, rgb, {ry, rx, rz})   y is the middle
     K.beam([x,y,z], [x,y,z], w, h, rgb)
     K.cyl(x, y0, z, r0, r1, h, seg, rgb, {cap, a0, sweep})
     K.gable(x, y, z, w, h, d, rgb, rgbEnd, ry)   ridge along local x
     K.rock(x, y, z, sx, sy, sz, rgb, salt)
     K.quad(a, b, c, d, rgb)  K.tri(a, b, c, rgb)
     K.mesh(name[, mat]) -> THREE.Mesh or null     K.n() triangles so far
     K.push(turn, x, y, z, ry) / K.pop()           a local frame
   CBZ.isleSolid / CBZ.isleGlow: the shared materials (lit / not).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const PI2 = Math.PI * 2;

  const solid = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  solid.name = "isles-solid"; solid._shared = true;
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  glow.name = "isles-glow"; glow._shared = true;
  CBZ.isleSolid = solid; CBZ.isleGlow = glow;

  CBZ.isleKit = function () {
    const pos = [], nor = [], col = [];
    const stack = [];
    let F = null;                       // the frame: {x, y, z, c, s}
    function P(x, y, z) {
      if (!F) return [x, y, z];
      return [F.x + x * F.c + z * F.s, F.y + y, F.z - x * F.s + z * F.c];
    }
    function tri0(a, b, c, k) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-9) return;
      x /= l; y /= l; z /= l;
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      for (let i = 0; i < 3; i++) { nor.push(x, y, z); col.push(k[0], k[1], k[2]); }
    }
    function quad0(a, b, c, d, k) { tri0(a, b, c, k); tri0(a, c, d, k); }
    const K = {
      n: function () { return pos.length / 9; },
      push: function (x, y, z, ry) {
        stack.push(F);
        const o = P(x, y, z), base = F ? Math.atan2(F.s, F.c) : 0, a = base + (ry || 0);
        F = { x: o[0], y: o[1], z: o[2], c: Math.cos(a), s: Math.sin(a) };
        return K;
      },
      pop: function () { F = stack.pop() || null; return K; },
      at: function (x, y, z) { return P(x, y, z); },
      tri: function (a, b, c, k) { tri0(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), P(c[0], c[1], c[2]), k); return K; },
      quad: function (a, b, c, d, k) { quad0(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), P(c[0], c[1], c[2]), P(d[0], d[1], d[2]), k); return K; },
      box: function (x, y, z, w, h, d, k, o) {
        const hx = w / 2, hy = h / 2, hz = d / 2, V = [];
        const cy = Math.cos(o && o.ry || 0), sy = Math.sin(o && o.ry || 0), cx = Math.cos(o && o.rx || 0), sx = Math.sin(o && o.rx || 0), cz = Math.cos(o && o.rz || 0), sz = Math.sin(o && o.rz || 0);
        for (let i = 0; i < 8; i++) {
          let a = i & 1 ? hx : -hx, b = i & 2 ? hy : -hy, c = i & 4 ? hz : -hz, t;
          t = a * cz - b * sz; b = a * sz + b * cz; a = t;
          t = b * cx - c * sx; c = b * sx + c * cx; b = t;
          t = a * cy + c * sy; c = -a * sy + c * cy; a = t;
          V.push(P(x + a, y + b, z + c));
        }
        quad0(V[4], V[5], V[7], V[6], k); quad0(V[1], V[0], V[2], V[3], k);
        quad0(V[5], V[1], V[3], V[7], k); quad0(V[0], V[4], V[6], V[2], k);
        quad0(V[6], V[7], V[3], V[2], k); quad0(V[0], V[1], V[5], V[4], k);
        return K;
      },
      beam: function (p, q, w, h, k) {
        const a = P(p[0], p[1], p[2]), b = P(q[0], q[1], q[2]);
        let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        // side: level, across the run; up: the rest
        let sx = -dz, sz = dx; const m = Math.hypot(sx, sz);
        if (m < 1e-4) { sx = 1; sz = 0; } else { sx /= m; sz /= m; }
        const ux = -sz * dy, uy = sz * dx - sx * dz, uz = sx * dy;
        const V = [];
        for (const e of [a, b]) for (const u of [-1, 1]) for (const s of [-1, 1]) V.push([e[0] + sx * s * w / 2 + ux * u * h / 2, e[1] + uy * u * h / 2, e[2] + sz * s * w / 2 + uz * u * h / 2]);
        const f = function (i, j, m2, n) {
          // (wind it outward whatever way the run points)
          const A = V[i], B = V[j], C = V[m2], cxm = (a[0] + b[0]) / 2, cym = (a[1] + b[1]) / 2, czm = (a[2] + b[2]) / 2;
          const x1 = B[0] - A[0], y1 = B[1] - A[1], z1 = B[2] - A[2], x2 = C[0] - A[0], y2 = C[1] - A[1], z2 = C[2] - A[2];
          const nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2;
          if (nx * (A[0] - cxm) + ny * (A[1] - cym) + nz * (A[2] - czm) >= 0) quad0(V[i], V[j], V[m2], V[n], k); else quad0(V[n], V[m2], V[j], V[i], k);
        };
        f(0, 1, 3, 2); f(4, 5, 7, 6); f(0, 1, 5, 4); f(2, 3, 7, 6); f(0, 2, 6, 4); f(1, 3, 7, 5);
        return K;
      },
      cyl: function (x, y0, z, r0, r1, h, seg, k, o) {
        const A0 = o && o.a0 || 0, SW = o && o.sweep || PI2, n = seg;
        const R = function (a, r, y) { return P(x + Math.cos(a) * r, y, z + Math.sin(a) * r); };
        for (let i = 0; i < n; i++) {
          const a = A0 + SW * i / n, b = A0 + SW * (i + 1) / n;
          const p = R(a, r0, y0), q = R(b, r0, y0), s = R(b, r1, y0 + h), t = R(a, r1, y0 + h);
          quad0(q, p, t, s, k);
          if (o && o.inside) quad0(p, q, s, t, o.inside === true ? k : o.inside);
          if (!(o && o.cap === false)) { tri0(P(x, y0 + h, z), s, t, o && o.top || k); if (o && o.base) tri0(P(x, y0, z), p, q, k); }
        }
        return K;
      },
      // a gable roof: w along the ridge (local x), d across, h to the ridge
      gable: function (x, y, z, w, h, d, k, kEnd, ry) {
        K.push(x, y, z, ry || 0);
        const a = w / 2, c = d / 2;
        K.quad([-a, 0, c], [a, 0, c], [a, h, 0], [-a, h, 0], k); K.quad([a, 0, -c], [-a, 0, -c], [-a, h, 0], [a, h, 0], k);
        K.tri([a, 0, c], [a, 0, -c], [a, h, 0], kEnd || k); K.tri([-a, 0, -c], [-a, 0, c], [-a, h, 0], kEnd || k);
        K.quad([a, 0, c], [-a, 0, c], [-a, 0, -c], [a, 0, -c], kEnd || k);
        return K.pop();
      },
      // a boulder: a cut icosahedron, each corner knocked in by its own hash
      rock: function (x, y, z, sx, sy, sz, k, salt) {
        const t = (1 + Math.sqrt(5)) / 2, H = CBZ.hash01 || function () { return 0.5; }, s0 = salt | 0;
        const B = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
        const I = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
        const V = B.map(function (v, i) { const q = 0.62 + 0.5 * H(x + i * 3.1, z - i * 1.7, 0x8100 + s0), l = 1.902; return P(x + v[0] / l * sx * q, y + v[1] / l * sy * q, z + v[2] / l * sz * q); });
        for (let i = 0; i < I.length; i += 3) { const g = 0.86 + 0.24 * H(i, s0, 0x8120); tri0(V[I[i]], V[I[i + 1]], V[I[i + 2]], [k[0] * g, k[1] * g, k[2] * g]); }
        return K;
      },
      geometry: function () {
        const g = new THREE.BufferGeometry(), n = pos.length / 3;
        const ni = new Int8Array(n * 3); for (let i = 0; i < n * 3; i++) ni[i] = Math.round(nor[i] * 127);
        const cu = new Uint16Array(n * 3); for (let i = 0; i < n * 3; i++) cu[i] = Math.round(Math.max(0, Math.min(1, col[i])) * 65535);
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute("normal", new THREE.BufferAttribute(ni, 3, true));
        g.setAttribute("color", new THREE.BufferAttribute(cu, 3, true));
        g.computeBoundingSphere();
        return g;
      },
      mesh: function (name, mat) {
        if (!pos.length) return null;
        const m = new THREE.Mesh(K.geometry(), mat || solid);
        m.name = name; m.castShadow = !mat; m.receiveShadow = !mat;
        return m;
      },
    };
    return K;
  };
})();
