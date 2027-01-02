/* ============================================================
   city/course_kit.js   CBZ.courseKit: what the two racing venues
   (city/course_horse.js, city/course_dog.js) are both made of.

     SITES     where each venue lies in each world: an origin at the foot of its
               finish post and a number of quarter turns. In a venue's own frame
               +x is the way the home straight is run and +z is toward the stand
     Site      that frame: local to world, colliders, floors, what a rebuild takes away
     Oval      the maths of a track: s metres past the post, d metres out from the
               inside rail, to a place and a heading, and back
     Bag       one mesh for a whole building: boxes, tubes, turned shapes and sheets
               of any colour in one draw call; each corner also says how it is lit
     skins     the few materials, all of them lit by the venue's own floodlights
     Course    a venue in the world: what is always there, what is built when one
               comes near, the crowd, the night, the big board

   How a corner is lit is a number in its colour's fourth byte (LIT): by the
   floodlights, by a room's own lamps (day and night), a lamp that burns after
   dark, a lamp or a screen that always does.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.courseKit) return;
  const PHONE = CBZ.deviceClass === "phone", HAND = !!CBZ.isMobileDevice, PI = Math.PI;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, k) => a + (b - a) * k;
  const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + (b || 0) * 311.7) * 43758.5453; return v - Math.floor(v); };

  // ------------------------------------------------------------------ places
  const SITES = {
    gang: { horse: { x: 750, z: -1790, q: 1 }, dog: { x: -1600, z: 880, q: 2, road: [-1614, 776] } },
    // (Frontier's horses ran across the highway from the White House: they run west of Westhaven now)
    frontier: { horse: { x: -3200, z: -490, q: 2, way: [-3284, -700, -3284, -680] }, dog: { x: 1660, z: -800, q: 0, way: [1674, -738, 1674, -700], grass: [1.32, 1.12, 1.4] } },
  };
  const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];

  class Site {
    constructor(id, root) {
      const s = SITES[CBZ.FRONTIER ? "frontier" : "gang"][id];
      this.id = id; this.root = root; this.ox = s.x; this.oz = s.z; this.c = COS[s.q]; this.s = SIN[s.q]; this.turn = s.q * PI / 2;
      this.cols = []; this.plats = []; this.grass = s.grass;
    }
    w(x, z) { return [this.ox + x * this.c - z * this.s, this.oz + x * this.s + z * this.c]; }
    wx(x, z) { return this.ox + x * this.c - z * this.s; }
    wz(x, z) { return this.oz + x * this.s + z * this.c; }
    l(X, Z) { const x = X - this.ox, z = Z - this.oz; return [x * this.c + z * this.s, z * this.c - x * this.s]; }
    heading(h) { h += this.turn; return Math.atan2(Math.sin(h), Math.cos(h)); }
    // the yaw of a person who looks along local (fx, fz)
    yaw(fx, fz) { return Math.atan2(fx * this.c - fz * this.s, fx * this.s + fz * this.c); }
    rect(x0, x1, z0, z1) {
      const a = this.w(x0, z0), b = this.w(x1, z1);
      return { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) };
    }
    group(name) {
      const g = new THREE.Group(); g.name = name; g.position.set(this.ox, 0, this.oz); g.rotation.y = -this.turn;
      g.userData.dynamic = true; g.updateMatrix(); g.matrixAutoUpdate = false; this.root.add(g); g.updateMatrixWorld(true);
      return g;
    }
    solid(x0, x1, z0, z1, y0, y1, more) {
      const c = Object.assign(this.rect(x0, x1, z0, z1), { y0, y1, ref: "course-" + this.id }, more);
      CBZ.colliders.push(c); this.cols.push(c); return c;
    }
    // a wall of thickness t between two points, at any angle
    fence(ax, az, bx, bz, t, y0, y1, more) {
      const a = this.w(ax, az), b = this.w(bx, bz), dx = b[0] - a[0], dz = b[1] - a[1];
      const c = CBZ.orientedCollider((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(dx, dz) / 2, t / 2, Math.atan2(-dz, dx), y0, y1);
      c.ref = "course-" + this.id; Object.assign(c, more); CBZ.colliders.push(c); this.cols.push(c); return c;
    }
    plat(x0, x1, z0, z1, top, more) {
      const p = Object.assign(this.rect(x0, x1, z0, z1), { top: more && more.thick ? top : laid(top), ref: "course-" + this.id }, more);
      CBZ.platforms.push(p); this.plats.push(p); return p;
    }
    settle() { CBZ.markCollidersDirty?.(); CBZ.markPlatformsDirty?.(); }
    clear() {
      const drop = (L, mine) => { const S = new Set(mine); for (let i = L.length - 1; i >= 0; i--) if (S.has(L[i])) L.splice(i, 1); mine.length = 0; };
      drop(CBZ.colliders, this.cols); drop(CBZ.platforms, this.plats); this.settle();
    }
  }

  // ------------------------------------------------------------------ the oval
  /* R the inside rail's radius, L a straight, xb where the home straight ends (the
     post stands at x 0), W the width, bank metres up a metre out in the middle of a
     bend, y the height of the inside rail's foot, chute how far the backstretch is
     carried back beyond the first bend (0: none). */
  class Oval {
    constructor(o) {
      Object.assign(this, { bank: 0, chute: 0, y: 0.05 }, o);
      this.xa = this.xb - this.L; this.T = PI * this.R; this.lap = 2 * (this.L + this.T);
      this.s1 = this.xb; this.s2 = this.s1 + this.T; this.s3 = this.s2 + this.L; this.s4 = this.s3 + this.T;
      this.from = Infinity;                                   // a race out of the chute: from this s its runners are still in it
    }
    wrap(s) { s %= this.lap; return s < 0 ? s + this.lap : s; }
    slope(s) {
      s = this.wrap(s); if (!this.bank) return 0;
      const T = this.T, k = s > this.s1 && s < this.s2 ? s - this.s1 : s > this.s3 && s < this.s4 ? s - this.s3 : -1;
      return k < 0 ? 0 : this.bank * smooth(k / 50) * smooth((T - 62 - k) / 60);
    }
    inChute(s) { return s >= this.from && s < this.s2; }
    local(s, d, o) {
      if (this.inChute(s)) { o.x = this.xb + this.s2 - s; o.y = this.y; o.z = -2 * this.R - d; o.heading = -PI; return o; }
      s = this.wrap(s); const R = this.R; let a;
      if (s < this.s1) { o.x = s; o.z = d; o.heading = 0; }
      else if (s < this.s2) { a = (s - this.s1) / R; o.x = this.xb + (R + d) * Math.sin(a); o.z = -R + (R + d) * Math.cos(a); o.heading = -a; }
      else if (s < this.s3) { o.x = this.xb - (s - this.s2); o.z = -2 * R - d; o.heading = -PI; }
      else if (s < this.s4) { a = (s - this.s3) / R; o.x = this.xa - (R + d) * Math.sin(a); o.z = -R - (R + d) * Math.cos(a); o.heading = -PI - a; }
      else { o.x = s - this.lap; o.z = d; o.heading = 0; }
      o.y = this.y + this.slope(s) * Math.max(0, d);
      return o;
    }
    nearest(x, z, o) {
      const R = this.R, zc = z + R; o = o || {};
      if (x > this.xb || x < this.xa) {
        const right = x > this.xb, dx = right ? x - this.xb : this.xa - x, a = right ? Math.atan2(dx, zc) : Math.atan2(dx, -zc);
        o.d = Math.hypot(dx, zc) - R; o.s = (right ? this.s1 : this.s3) + a * R;
      } else if (zc >= 0) { o.d = z; o.s = this.wrap(x); }
      else { o.d = -2 * R - z; o.s = this.s2 + this.xb - x; }
      return o;
    }
    // the ground's height: the strip, and the grass bank down from its high side
    height(x, z) {
      const q = this.nearest(x, z, Q), k = this.slope(q.s) * this.W;
      return this.y + (q.d <= 0 ? 0 : q.d <= this.W ? k * q.d / this.W : k * clamp(1 - (q.d - this.W) / 5, 0, 1));
    }
    // metres run for a metre of s, d metres out
    scale(s, d) { s = this.wrap(s); return !this.inChute(s) && (s > this.s1 && s < this.s2 || s > this.s3 && s < this.s4) ? (this.R + d) / this.R : 1; }
  }
  const Q = {};

  // ------------------------------------------------------------------ one mesh of many shapes
  // what is laid on the ground lies on it: paving, lines and stains stood up to 4 cm over the feet. Their order is kept (and skins() pulls each forward)
  const laid = y => y > 0.05 && y <= 0.095 ? 0.05 + (y - 0.05) * 0.25 : y;
  const LIT = { dark: 0, flood: 128, half: 64, room: 178, dim: 164, lamp: 216, low: 208, on: 246 };
  class Bag {
    constructor(uv) { this.n = 0; this.cap = 2048; this.uv = !!uv; this.P = new Float32Array(6144); this.N = new Int8Array(8192); this.K = new Uint8Array(8192); if (uv) this.U = new Float32Array(4096); this.I = []; this.R = []; this.F = []; this.lit = LIT.flood; this.tx = 0; this.ty = 0; this.tz = 0; this.tc = 1; this.ts = 0; }
    grow() {
      this.cap *= 2; const up = (A, n) => { const B = new A.constructor(n); B.set(A); return B; };
      this.P = up(this.P, this.cap * 3); this.N = up(this.N, this.cap * 4); this.K = up(this.K, this.cap * 4); if (this.U) this.U = up(this.U, this.cap * 2);
    }
    // what fn draws stands at x, y, z, turned by ry the way a mesh's rotation.y turns
    at(x, y, z, ry, fn) {
      const { tx, ty, tz, tc, ts } = this, c = Math.cos(ry || 0), s = Math.sin(ry || 0);
      this.tx = tx + x * tc + z * ts; this.ty = ty + y; this.tz = tz - x * ts + z * tc; this.tc = tc * c - ts * s; this.ts = ts * c + tc * s;
      fn(this); this.tx = tx; this.ty = ty; this.tz = tz; this.tc = tc; this.ts = ts; return this;
    }
    in(lit, fn) { const was = this.lit; this.lit = lit; fn(this); this.lit = was; return this; }
    v(x, y, z, nx, ny, nz, hex, u, v) {
      if (this.n >= this.cap) this.grow();
      const i = this.n++, p = i * 3, q = i * 4, c = this.tc, s = this.ts;
      this.P[p] = this.tx + x * c + z * s; this.P[p + 1] = this.ty + y; this.P[p + 2] = this.tz - x * s + z * c;
      this.N[q] = (nx * c + nz * s) * 127; this.N[q + 1] = ny * 127; this.N[q + 2] = (nz * c - nx * s) * 127;
      this.K[q] = hex >> 16; this.K[q + 1] = hex >> 8; this.K[q + 2] = hex; this.K[q + 3] = this.lit;
      if (this.U) { this.U[i * 2] = u || 0; this.U[i * 2 + 1] = v || 0; }
      return i;
    }
    // four corners, counter-clockwise from the front; r: [u0, v0, u1, v1] from a to c
    quad(a, b, c, d, hex, r) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const i = this.v(a[0], a[1], a[2], nx, ny, nz, hex, r && r[0], r && r[1]);
      this.v(b[0], b[1], b[2], nx, ny, nz, hex, r && r[2], r && r[1]); this.v(c[0], c[1], c[2], nx, ny, nz, hex, r && r[2], r && r[3]); this.v(d[0], d[1], d[2], nx, ny, nz, hex, r && r[0], r && r[3]);
      this.I.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
    }
    tri(a, b, c, hex) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      const i = this.v(a[0], a[1], a[2], nx / l, ny / l, nz / l, hex); this.v(b[0], b[1], b[2], nx / l, ny / l, nz / l, hex); this.v(c[0], c[1], c[2], nx / l, ny / l, nz / l, hex);
      this.I.push(i, i + 1, i + 2); return this;
    }
    // what fn draws is one thing laid on the ground: a patch, a stain (see Course.build)
    laid(fn) { const a = this.I.length; fn(this); this.F.push(a, this.I.length); return this; }
    // a box about its centre; turned by rz, then rx, then ry. bare: no underside
    box(x, y, z, w, h, d, hex, ry, rx, rz, bare) {
      const a = w / 2, b = h / 2, e = d / 2, cy = Math.cos(ry || 0), sy = Math.sin(ry || 0), cx = Math.cos(rx || 0), sx = Math.sin(rx || 0), cz = Math.cos(rz || 0), sz = Math.sin(rz || 0);
      const p = (X, Y, Z) => { const x1 = X * cz - Y * sz, y1 = X * sz + Y * cz, y2 = y1 * cx - Z * sx, z2 = y1 * sx + Z * cx; return [x + x1 * cy + z2 * sy, y + y2, z - x1 * sy + z2 * cy]; };
      const A = p(-a, -b, e), B = p(a, -b, e), C = p(a, b, e), D = p(-a, b, e), E = p(-a, -b, -e), F = p(a, -b, -e), G = p(a, b, -e), H = p(-a, b, -e), n0 = this.n;
      this.quad(A, B, C, D, hex).quad(F, E, H, G, hex).quad(B, F, G, C, hex).quad(E, A, D, H, hex).quad(D, C, G, H, hex); if (!bare) this.quad(E, F, B, A, hex);
      this.R.push(n0, this.n, hex); return this;
    }
    // a flat piece on the ground
    flat(x0, x1, z0, z1, y, hex) { this.F.push(this.I.length, this.I.length + 6); return this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], hex); }
    // a square or round member from a to b
    bar(ax, ay, az, bx, by, bz, t, hex, tt) { return this.rod(ax, ay, az, bx, by, bz, t * 0.7071, hex, 4, (tt || t) * 0.7071); }
    rod(ax, ay, az, bx, by, bz, r, hex, seg, r2, cap) {
      seg = seg || 6; r2 = r2 == null ? r : r2; let dx = bx - ax, dy = by - ay, dz = bz - az; const l = Math.hypot(dx, dy, dz); if (l < 1e-5) return this; dx /= l; dy /= l; dz /= l;
      let ux, uy, uz; if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; uz = 0; } else { ux = -dz; uy = 0; uz = dx; const m = Math.hypot(ux, uz); ux /= m; uz /= m; }
      if (Math.abs(dy) > 0.95) { const k = ux * dx + uy * dy + uz * dz; ux -= dx * k; uy -= dy * k; uz -= dz * k; const m = Math.hypot(ux, uy, uz); ux /= m; uy /= m; uz /= m; }
      const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, sq = seg === 4, n0 = this.n;
      const ring = (k, j) => { const a = (k + (sq ? 0.5 : 0)) / seg * 2 * PI, c = Math.cos(a), s = Math.sin(a), m = sq ? (Math.floor(j) + 1) / 4 * 2 * PI : a, nc = Math.cos(m), ns = Math.sin(m);
        for (const [X, Y, Z, q] of [[ax, ay, az, r], [bx, by, bz, r2]]) this.v(X + (ux * c + wx * s) * q, Y + (uy * c + wy * s) * q, Z + (uz * c + wz * s) * q, ux * nc + wx * ns, uy * nc + wy * ns, uz * nc + wz * ns, hex); };
      if (sq) for (let k = 0; k < 4; k++) { ring(k, k); ring(k + 1, k); const i = n0 + k * 4; this.I.push(i, i + 3, i + 1, i, i + 2, i + 3); }
      else { for (let k = 0; k <= seg; k++) ring(k, 0); for (let k = 0; k < seg; k++) { const i = n0 + k * 2; this.I.push(i, i + 3, i + 1, i, i + 2, i + 3); } }
      if (cap !== false && l > 0.02 && r2 > 0.03) { const m = this.v(bx, by, bz, dx, dy, dz, hex); for (let k = 0; k < seg; k++) { const a = (k + (sq ? 0.5 : 0)) / seg * 2 * PI, i = this.v(bx + (ux * Math.cos(a) + wx * Math.sin(a)) * r2, by + (uy * Math.cos(a) + wy * Math.sin(a)) * r2, bz + (uz * Math.cos(a) + wz * Math.sin(a)) * r2, dx, dy, dz, hex); if (k) this.I.push(m, i - 1, i); if (k === seg - 1) this.I.push(m, i, m + 1); } }
      return this;
    }
    // a wheel on an axle along z, its tyre and its hub
    wheel(x, y, z, r, w, hub, tyre) { for (const f of [-1, 1]) { this.rod(x, y, z, x, y, z + f * w / 2, r, tyre || 0x1a1b1c, 16); this.rod(x, y, z, x, y, z + f * (w / 2 + 0.015), r * 0.55, hub, 12); } return this; }
    // turned on a lathe: prof [[r, y], ...] bottom to top; flat: a face to each side (a spire of eight sides)
    lathe(x, y, z, prof, seg, hex, flat, a0) {
      const C = Array.isArray(hex) ? k => hex[k % hex.length] : () => hex; a0 = a0 || 0;
      for (let j = 0; j + 1 < prof.length; j++) {
        const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
        if (l < 1e-5) continue;
        for (let k = 0; k < seg; k++) {
          const a = a0 + k / seg * 2 * PI, b = a0 + (k + 1) / seg * 2 * PI, m = (a + b) / 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
          const na = flat ? m : a, nb = flat ? m : b, h = C(j), i = this.n;
          this.v(x + ca * r0, y + y0, z + sa * r0, Math.cos(na) * nr, ny, Math.sin(na) * nr, h); this.v(x + cb * r0, y + y0, z + sb * r0, Math.cos(nb) * nr, ny, Math.sin(nb) * nr, h);
          this.v(x + cb * r1, y + y1, z + sb * r1, Math.cos(nb) * nr, ny, Math.sin(nb) * nr, h); this.v(x + ca * r1, y + y1, z + sa * r1, Math.cos(na) * nr, ny, Math.sin(na) * nr, h);
          this.I.push(i, i + 2, i + 1, i, i + 3, i + 2);
        }
      }
      return this;
    }
    // a surface: f(i, j, out) puts corner i of nu, j of nv in out.x, y, z (and out.u, v, hex)
    sheet(nu, nv, f, hex) {
      const n0 = this.n, G = [], o = { hex }; this.F.push(this.I.length, this.I.length + nu * nv * 6);
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { o.hex = hex; o.u = o.v = 0; f(i, j, o); G.push([o.x, o.y, o.z, o.hex, o.u, o.v]); }
      const at = (i, j) => G[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = at(i - 1, j), b = at(i + 1, j), c = at(i, j - 1), d = at(i, j + 1), g = at(i, j);
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-9) this.v(g[0], g[1], g[2], 0, 1, 0, g[3], g[4], g[5]); else this.v(g[0], g[1], g[2], nx / l, ny / l, nz / l, g[3], g[4], g[5]);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = n0 + j * (nu + 1) + i, q = p + nu + 1; this.I.push(p, p + 1, q + 1, p, q + 1, q); }
      return this;
    }
    // a lump: a shrub, a stone, a sack
    lump(x, y, z, rx, ry, rz, hex, seed, nu, nv) {
      nu = nu || 9; nv = nv || 6;
      return this.sheet(nu, nv, (i, j, o) => {
        const a = -i / nu * 2 * PI, b = (j / nv) * PI, k = 1 + (hash((i % nu) * 3.1 + seed, j * 7.7 + seed) - 0.5) * 0.3 * (j > 0 && j < nv ? 1 : 0);
        o.x = x + Math.cos(a) * Math.sin(b) * rx * k; o.y = y - Math.cos(b) * ry * k; o.z = z + Math.sin(a) * Math.sin(b) * rz * k;
      }, hex);
    }
    // a wall along x (dir "x") or z from a to b, its middle at p, thickness t, with openings [[a, b, y0, y1], ...]
    wall(dir, a, b, p, t, y0, y1, hex, holes, site) {
      const put = (m, n, lo, hi) => { if (n - m < 0.01 || hi - lo < 0.01) return; const c = (m + n) / 2, l = n - m; if (dir === "x") this.box(c, (lo + hi) / 2, p, l, hi - lo, t, hex); else this.box(p, (lo + hi) / 2, c, t, hi - lo, l, hex); };
      const stop = (m, n, lo, hi) => { if (site && n - m > 0.02) { if (dir === "x") site.solid(m, n, p - t / 2, p + t / 2, lo, hi); else site.solid(p - t / 2, p + t / 2, m, n, lo, hi); } };
      let q = a;
      for (const [m, n, lo, hi] of holes || []) { put(q, m, y0, y1); stop(q, m, y0, y1); put(m, n, y0, lo); put(m, n, hi, y1); if (lo > y0 + 0.45) stop(m, n, y0, y1); q = n; }
      put(q, b, y0, y1); stop(q, b, y0, y1); return this;
    }
    mesh(mat, name, o) {
      if (!this.n) return null;
      if (o && o.laid) for (let i = 1; i < this.n * 3; i += 3) this.P[i] = laid(this.P[i]);
      const g = new THREE.BufferGeometry(), n = this.n, A = THREE.BufferAttribute;
      g.setAttribute("position", new A(this.P.slice(0, n * 3), 3)); g.setAttribute("normal", new A(this.N.slice(0, n * 4), 4, true)); g.setAttribute("color", new A(this.K.slice(0, n * 4), 4, true));
      if (this.U) g.setAttribute("uv", new A(this.U.slice(0, n * 2), 2));
      g.setIndex(new A(n > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat); m.name = name || "course"; m.castShadow = !(o && o.cast === false); m.receiveShadow = !(o && o.receive === false);
      m.matrixAutoUpdate = false; m.userData.dynamic = true; if (o && o.far) { m.userData.drawDist = o.far; CBZ.softEdge?.(mat); }
      this.P = this.N = this.K = this.U = this.I = this.R = this.F = null; return m;
    }
  }

  // ------------------------------------------------------------------ pictures
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const texture = (w, h, paint, name, o) => {
    const t = CBZ.lazyCanvasTexture ? CBZ.lazyCanvasTexture(w, h, x => paint(x, w, h), { name }) : (() => { const c = canvas(w, h), it = paint(c.getContext("2d"), w, h); if (it && it.next) while (!it.next().done) {} return new THREE.CanvasTexture(c); })();
    t.name = name; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = PHONE ? 2 : 8; if (!o || o.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  const once = {}, keep = (k, f) => once[k] || (once[k] = f());

  // a fine, seamless grain and faint stains: paint, plaster, concrete and tin all have some
  const grain = () => keep("grain", () => texture(256, 256, function* (x, W, H) {
    x.fillStyle = "#f2f2f2"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { const r = 18 + hash(i, 1) * 46, X = hash(i, 2) * W, Y = hash(i, 3) * H, d = hash(i, 4) < 0.6; for (const a of [-W, 0, W]) for (const b of [-H, 0, H]) { const g = x.createRadialGradient(X + a, Y + b, 0, X + a, Y + b, r); g.addColorStop(0, d ? "rgba(70,60,45,.03)" : "rgba(255,255,255,.06)"); g.addColorStop(1, "rgba(128,128,128,0)"); x.fillStyle = g; x.fillRect(X + a - r, Y + b - r, 2 * r, 2 * r); } }
    for (let i = 0; i < 5200; i++) { if (i % 1300 === 0) yield; x.fillStyle = hash(i, 5) < 0.6 ? `rgba(40,34,28,${0.02 + hash(i, 6) * 0.06})` : `rgba(255,255,255,${0.05 + hash(i, 6) * 0.12})`; const r = 0.6 + hash(i, 7) * 1.1; x.fillRect(hash(i, 8) * W, hash(i, 9) * H, r, r); }
  }, "course-grain"));

  /* THE CUT-OUTS: strips that run on along their length, each as wide as the sheet. mm metres of the thing to a sheet's width,
     h its height in metres, y0 and px its place on the sheet. White is what the corner's colour paints. */
  const CUT = {}, CW = 1024, CH = 1280;
  let cutY = 2;
  const strip = (name, mm, h, px, draw) => { CUT[name] = { mm, h, y0: cutY, px, draw, v0: 1 - (cutY + px - 1) / CH, v1: 1 - (cutY + 1) / CH }; cutY += px + 6; };
  const rnd = (x, X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); x.fill(); };
  strip("back", 4.32, 0.46, 104, (x, W, H) => {                                         // the backs of eight tip-up seats, slatted
    for (let i = 0; i < 8; i++) { const w = W / 8, X = i * w; x.fillStyle = "#4c4c4c"; x.fillRect(X + 10, 40, 6, H - 40); x.fillRect(X + w - 16, 40, 6, H - 40);
      for (let k = 0; k < 4; k++) { const Y = 2 + k * 18; x.fillStyle = `rgb(${236 - k * 14},${236 - k * 14},${236 - k * 14})`; if (k) x.fillRect(X + 5, Y, w - 10, 14); else rnd(x, X + 5, Y, w - 10, 15, [11, 11, 0, 0]); x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(X + 5, Y + 13, w - 10, 2); } }
  });
  strip("pan", 4.32, 0.42, 96, (x, W, H) => {
    for (let i = 0; i < 8; i++) { const w = W / 8, X = i * w; for (let k = 0; k < 6; k++) { x.fillStyle = k === 5 ? "#c9c9c9" : `rgb(${206 + k * 8},${206 + k * 8},${206 + k * 8})`; x.fillRect(X + 6, k * 16, w - 12, 13); } x.fillStyle = "#6a6a6a"; x.fillRect(X + 1, 4, 5, H - 8); }
  });
  strip("iron", 4, 1.0, 190, (x, W, H) => {                                              // cast-iron balustrade
    x.strokeStyle = "#fff"; x.fillStyle = "#fff"; x.fillRect(0, 0, W, 11); x.fillRect(0, 34, W, 6); x.fillRect(0, H - 22, W, 8);
    for (let i = 0; i < 32; i++) { const X = i * 32 + 16; x.fillRect(X - 3, 8, 6, H - 22); if (i % 2) { x.lineWidth = 5; x.beginPath(); x.arc(X, 96, 13, 0, 7); x.stroke(); } else { x.lineWidth = 4; x.beginPath(); x.arc(X, 132, 9, 0, 7); x.stroke(); x.beginPath(); x.arc(X, 62, 9, 0, 7); x.stroke(); } }
    for (let i = 0; i < 4; i++) x.fillRect(i * 256, 0, 13, H);
  });
  strip("valance", 4, 0.62, 100, (x, W, H) => {                                          // the fringe of boards under an eave
    for (let i = 0; i < 32; i++) { const X = i * 32; x.fillStyle = i % 2 ? "#fff" : "#e9e9e9"; x.fillRect(X, 0, 30, H - 40); x.beginPath(); x.arc(X + 15, H - 40, 15, 0, PI); x.fill(); x.globalCompositeOperation = "destination-out"; x.beginPath(); x.arc(X + 15, H - 44, 5.5, 0, 7); x.fill(); x.globalCompositeOperation = "source-over"; }
  });
  strip("link", 2, 0.25, 128, (x, W, H) => {                                              // chain link
    x.strokeStyle = "#e6e6e6"; x.lineWidth = 3.4; x.beginPath(); for (let i = -H; i < W + H; i += 32) { x.moveTo(i, 0); x.lineTo(i + H, H); x.moveTo(i, H); x.lineTo(i + H, 0); } x.stroke();
  });
  strip("bloom", 3, 0.42, 116, (x, W, H) => {                                            // a bed in flower: leaves below, heads above
    for (let i = 0; i < 900; i++) { const y = H - hash(i, 1) * 74, X = hash(i, 2) * W; x.fillStyle = ["#2c4a1c", "#3a5c25", "#243d18", "#4b6e2e"][i & 3]; x.beginPath(); x.ellipse(X, y, 9, 4, hash(i, 3) * 6, 0, 7); x.fill(); }
    for (let i = 0; i < 210; i++) { const y = 10 + hash(i, 5) * 56, X = hash(i, 6) * W, r = 8 + hash(i, 7) * 5; for (let k = 0; k < 6; k++) { x.fillStyle = k & 1 ? "#fff" : "#e6e6e6"; x.beginPath(); x.arc(X + Math.cos(k * 1.05) * r * 0.55, y + Math.sin(k * 1.05) * r * 0.55, r * 0.5, 0, 7); x.fill(); } x.fillStyle = "#c8b060"; x.beginPath(); x.arc(X, y, r * 0.28, 0, 7); x.fill(); }
  });
  strip("leaf", 3, 0.6, 205, (x, W, H) => {                                              // the face of a clipped hedge
    x.fillStyle = "#1d3313"; x.fillRect(0, 10, W, H - 10);
    for (let i = 0; i < 4200; i++) { const X = hash(i, 1) * W, y = hash(i, 2) * H, l = 5 + hash(i, 3) * 6; x.fillStyle = ["#2f4f1c", "#3f6426", "#26421a", "#527a30", "#345722"][i % 5]; for (const o of [0, W]) { x.beginPath(); x.ellipse(X - o, y, l, l * 0.5, hash(i, 4) * 6.3, 0, 7); x.fill(); } }
  });
  strip("weed", 3, 0.6, 128, (x, W, H) => {                                              // rank grass
    for (let i = 0; i < 620; i++) { const X = hash(i, 1) * W, h = 26 + Math.pow(hash(i, 2), 2) * 98, b = (hash(i, 3) - 0.5) * 52; x.strokeStyle = ["#ffffff", "#d8d8c0", "#b9c09a", "#efe6b8"][i & 3]; x.lineWidth = 2 + hash(i, 4) * 2.4; x.beginPath(); x.moveTo(X, H); x.quadraticCurveTo(X, H - h * 0.6, X + b, H - h); x.stroke(); if (hash(i, 5) < 0.09) { x.fillStyle = "#e8d9a0"; x.beginPath(); x.ellipse(X + b, H - h, 3, 9, b / 80, 0, 7); x.fill(); } }
  });
  const HATS = ["#e8dcc0", "#fff", "#23262b", "#c9566b", "#e6b84c", "#7fa6c9", "#d9c7a3"], COATS = ["#c5cbd2", "#2d3a55", "#e9e2d0", "#8d2f36", "#d9a441", "#5f7f5a", "#e7b9c0", "#3d3a38", "#7ea3c4", "#b9b2a5"];
  strip("folk", 8.64, 0.95, 60, (x, W, H) => {                                           // a row of people seated, for whoever is far off
    for (let i = 0; i < 16; i++) { if (hash(i, 11) < 0.16) continue; const X = (i + 0.5) * W / 16 + hash(i, 1) * 8 - 4, y = 14 + hash(i, 2) * 5; x.fillStyle = COATS[(hash(i, 3) * COATS.length) | 0]; rnd(x, X - 14, y + 10, 28, H, [9, 9, 0, 0]); x.fillStyle = ["#c99a78", "#8a5d42", "#e0b594", "#6b4733"][(hash(i, 4) * 4) | 0]; x.beginPath(); x.arc(X, y, 8, 0, 7); x.fill(); x.fillStyle = hash(i, 5) < 0.6 ? HATS[(hash(i, 6) * HATS.length) | 0] : "#3a2a20"; x.beginPath(); x.ellipse(X, y - 5, hash(i, 5) < 0.6 ? 12 : 8, 5, 0, 0, 7); x.fill(); }
  });
  const cutouts = () => keep("cut", () => texture(CW, CH, function* (x) {
    x.clearRect(0, 0, CW, CH);
    for (const k in CUT) { const c = CUT[k]; x.save(); x.beginPath(); x.rect(0, c.y0, CW, c.px); x.clip(); x.translate(0, c.y0); c.draw(x, CW, c.px); x.restore(); yield; }
  }, "course-cut"));
  // a run of a cut-out from a to b, standing up (up: another way it stands), h metres high or its own height
  Bag.prototype.cut = function (name, a, b, hex, h, up) {
    const c = CUT[name], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u0 = (a[0] * 0.37 + a[2] * 0.21) % 1, u1 = u0 + l / c.mm; h = h || c.h; up = up || [0, 1, 0];
    const snap = name === "back" || name === "pan" ? [0, Math.round(l / c.mm * 8) / 8] : [u0, u1];
    const t = p => [p[0] + up[0] * h, p[1] + up[1] * h, p[2] + up[2] * h];
    return this.quad(a, b, t(b), t(a), hex, [snap[0], c.v0, snap[1], c.v1]);
  };

  // a clipped hedge from a to b
  Bag.prototype.hedge = function (ax, az, bx, bz, w, h, y) {
    y = y || 0; const l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l * w / 2, nz = (bx - ax) / l * w / 2;
    this.cut("leaf", [ax + nx, y, az + nz], [bx + nx, y, bz + nz], 0xffffff, h); this.cut("leaf", [bx - nx, y, bz - nz], [ax - nx, y, az - nz], 0xffffff, h); this.cut("leaf", [ax - nx, y, az - nz], [ax + nx, y, az + nz], 0xffffff, h); this.cut("leaf", [bx + nx, y, bz + nz], [bx - nx, y, bz - nz], 0xffffff, h);
    this.cut("leaf", [ax + nx, y + h - 0.05, az + nz], [bx + nx, y + h - 0.05, bz + nz], 0xffffff, w, [-nx * 2 / w, 0.04, -nz * 2 / w]); return this;
  };

  /* Corrugated sheets side by side: o a corner, u the way they lie next to each other, v the way they run (length len), both of
     length 1; n sheets. of(i) says of sheet i { hex, rust 0..1, skip, lift, len }; seen from both sides. */
  const lerpHex = (a, b, k) => (mix(a >> 16, b >> 16, k) << 16) | (mix(a >> 8 & 255, b >> 8 & 255, k) << 8) | mix(a & 255, b & 255, k);
  Bag.prototype.tin = function (o, u, v, n, len, of, w) {
    w = w || 0.92; const N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], R = PHONE ? 4 : 6, nu = R * (PHONE ? 2 : 4), nv = 4;
    for (let i = 0; i < n; i++) {
      const q = of(i) || {}; if (q.skip) continue; const L = q.len || len, r0 = q.rust || 0;
      for (const f of [0, 1]) this.sheet(nu, nv, (a, j, p) => {
        const k = f ? 1 - a / nu : a / nu, b = j / nv, c = Math.cos(k * R * 2 * PI) * 0.028 + (q.lift || 0) * (1 - b) * (0.4 + k) + (i & 1 ? 0.006 : 0), x = i * w + k * (w + 0.05), y = b * L - (hash(i, 7) - 0.5) * 0.1;
        p.x = o[0] + u[0] * x + v[0] * y + N[0] * c; p.y = o[1] + u[1] * x + v[1] * y + N[1] * c; p.z = o[2] + u[2] * x + v[2] * y + N[2] * c;
        const e = clamp(r0 * (0.4 + 1.1 * Math.abs(b - 0.45) * 2) + (hash(i * 7 + Math.floor(k * R), 3) - 0.5) * 0.5 * r0, 0, 1); p.hex = lerpHex(q.hex || 0x9aa19e, hash(i, j) < 0.5 ? 0x8a4a28 : 0x6e3820, e);
      });
    }
    return this;
  };
  // how much of the floodlight falls where: of(x, z) 0..1.1, for every corner drawn so far that the floodlights light
  Bag.prototype.glow = function (of) { for (let i = 0; i < this.n; i++) if (this.K[i * 4 + 3] === LIT.flood) this.K[i * 4 + 3] = clamp(of(this.P[i * 3], this.P[i * 3 + 2]), 0.04, 1.1) * 128; return this; };
  // a flat piece of land of any outline, with holes; its picture 4 m wide
  Bag.prototype.land = function (outline, holes, y, hex) {
    const V = p => new THREE.Vector2(p[0], p[1]), A = outline.map(V), H = holes.map(h => h.map(V)); if (THREE.ShapeUtils.isClockWise(A)) A.reverse(); for (const h of H) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    const n0 = this.n; for (const p of [...A, ...H.flat()]) this.v(p.x, y, p.y, 0, 1, 0, hex, p.x / 4, -p.y / 4);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(A, H)) this.I.push(n0 + a, n0 + c, n0 + b); return this;
  };
  /* A sign painted by hand: letters that do not stand quite straight, and paint that has come off in flakes. */
  const hand = (x, str, X, Y, z, col, o) => {
    o = o || {}; x.save(); x.font = `${o.weight || "bold"} ${z}px ${o.font || "'Arial Narrow', Arial, sans-serif"}`; x.fillStyle = col; x.textAlign = "left"; x.textBaseline = "middle";
    const S = String(str), W = x.measureText(S).width, fit = o.max && W > o.max ? o.max / W : 1; let at = X - (o.align === "left" ? 0 : o.align === "right" ? W * fit : W * fit / 2);
    for (let i = 0; i < S.length; i++) { const c = S[i], w = x.measureText(c).width * fit; x.save(); x.translate(at + w / 2, Y + (hash(i, z + S.length) - 0.5) * z * (o.wild || 0.07)); x.rotate((hash(i, z + 3) - 0.5) * (o.wild || 0.07)); x.scale(fit, 1 + (hash(i, z + 5) - 0.5) * 0.1); x.fillText(c, -w / fit / 2, 0); x.restore(); at += w; }
    x.restore();
  };
  const flake = (x, w, h, col, n, seed) => { for (let i = 0; i < n; i++) { x.fillStyle = col[i % col.length]; const X = hash(i, seed) * w, Y = hash(i, seed + 1) * h, r = 1 + Math.pow(hash(i, seed + 2), 5) * h * 0.09; x.beginPath(); for (let k = 0; k < 7; k++) x.lineTo(X + Math.cos(k * 0.9) * r * (0.6 + hash(i, k) * 0.9), Y + Math.sin(k * 0.9) * r * (0.4 + hash(k, i) * 0.7)); x.fill(); } };

  // the signs of one venue on one sheet: add(w, h, paint) gives a place on it back
  class Signs {
    constructor(W, H, name) { this.W = W; this.H = H; this.L = []; this.x = 2; this.y = 2; this.row = 0; this.name = name; }
    add(w, h, paint) {
      if (this.x + w + 4 > this.W) { this.x = 2; this.y += this.row + 4; this.row = 0; }
      const r = { x: this.x, y: this.y, w, h, paint, uv: [this.x / this.W, 1 - (this.y + h) / this.H, (this.x + w) / this.W, 1 - this.y / this.H] };
      if (this.y + h > this.H) console.error("[course signs] no room for one more", this.name);
      this.x += w + 4; this.row = Math.max(this.row, h); this.L.push(r); return r.uv;
    }
    text(w, h, str, o) {
      o = o || {};
      return this.add(w, h, x => {
        if (o.bg !== null) { x.fillStyle = o.bg || "#1d4231"; x.fillRect(0, 0, w, h); }
        if (o.rim) { x.strokeStyle = o.rim; x.lineWidth = Math.max(2, h * 0.04); x.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h - h * 0.1); }
        const L = String(str).split("\n"); x.fillStyle = o.fg || "#f2ead2"; x.textAlign = "center"; x.textBaseline = "middle";
        L.forEach((s, i) => { let z = h / L.length * (o.size || 0.62); const f = () => { x.font = `${o.weight || "bold"} ${z}px ${o.font || "Georgia, 'Times New Roman', serif"}`; }; f(); const m = x.measureText(s).width; if (m > w * 0.92) { z *= w * 0.92 / m; f(); } x.fillText(s, w / 2, h * (i + 0.52) / L.length); });
        if (o.after) o.after(x, w, h);
      });
    }
    texture() { return texture(this.W, this.H, function* (x) { x.clearRect(0, 0, this.W, this.H); for (const r of this.L) { yield; x.save(); x.translate(r.x, r.y); x.beginPath(); x.rect(0, 0, r.w, r.h); x.clip(); r.paint(x, r.w, r.h); x.restore(); } }.bind(this), this.name, { repeat: false }); }
  }
  // a flat board facing +z before it is turned by ry, its middle at x, y, z
  Bag.prototype.board = function (x, y, z, w, h, uv, ry, hex) {
    return this.at(x, y, z, ry || 0, b => b.quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], hex == null ? 0xffffff : hex, uv));
  };

  const dirtPicture = (kind) => keep("dirt" + kind, () => texture(1024, 1024, function* (x, W, H) {
    /* 8 m along the running and 4 m across, so 8 mm by 4 mm to a pixel: what is round on the ground is drawn half as long as it
       is wide. The harrow's teeth run 5 cm apart; between them lies crumb, none of it bigger than a fingertip. */
    const sand = kind === "sand", base = sand ? [196, 178, 146] : [118, 100, 79], dk = sand ? "96,74,48" : "38,28,22", lt = sand ? "255,244,220" : "196,176,158", teeth = 80;
    x.fillStyle = `rgb(${base})`; x.fillRect(0, 0, W, H);
    for (let k = 0; k < teeth; k++) {
      if (k % 10 === 0) yield; const Y = (k + 0.5 + (hash(k, 15) - 0.5) * 0.3) / teeth * H, p = hash(k, 5) * 6.28, wob = q => Math.sin(q / W * 2 * PI + p) * 1.6 + Math.sin(q / W * 10 * PI + p * 2) * 0.8;
      for (let q = 0; q < W; q += 32) { const n = 0.35 + 0.65 * hash(k, q + 3); for (const [off, col, al, lw] of [[0, dk, sand ? 0.11 : 0.2, 3.2], [3.4, lt, sand ? 0.12 : 0.09, 2.6]]) { x.strokeStyle = `rgba(${col},${al * n * 0.8})`; x.lineWidth = lw; x.beginPath(); for (let e = 0; e <= 32; e += 8) x[e ? "lineTo" : "moveTo"](q + e, Y + off + wob(q + e)); x.stroke(); } }
    }
    for (let i = 0; i < 30000; i++) { if (i % 3000 === 0) yield; const X = hash(i, 6) * W, Y = hash(i, 7) * H, r = 0.35 + Math.pow(hash(i, 8), 3) * 0.75, d = hash(i, 9); x.fillStyle = d < 0.6 ? `rgba(${dk},${0.1 + d * 0.3})` : `rgba(${lt},${(d - 0.55) * 0.42})`; x.fillRect(X, Y, r * 1.1, r * 2.2); }
  }, "course-" + kind));
  /* What feet left on it since: 4 m square, mid grey where nothing trod, dark in the print and light on the lip it pushed up. */
  const printPicture = (kind) => keep("prints" + kind, () => texture(512, 512, (x, W, H) => {
    const sand = kind === "sand"; x.fillStyle = "#808080"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < (sand ? 150 : 210); i++) {
      const X = hash(i, 11) * W, Y = hash(i, 12) * H, turn = (hash(i, 13) - 0.5) * 0.7, al = 0.35 + 0.6 * hash(i, 14), r = sand ? 3.4 : 7.6;
      for (const a of [-W, 0, W]) for (const b of [-H, 0, H]) {
        if (X + a < -20 || X + a > W + 20 || Y + b < -20 || Y + b > H + 20) continue; x.save(); x.translate(X + a, Y + b); x.rotate(turn); x.globalAlpha = al;
        x.strokeStyle = "#b4b4b4"; x.lineWidth = sand ? 1 : 2; x.beginPath(); x.arc(-1.4, 0, r + 1.6, 1.9, 4.4); x.stroke(); x.fillStyle = "#3c3c3c";
        if (sand) { for (const [u, v] of [[2.6, -2.4], [3.8, 0], [2.6, 2.4], [-0.6, 0]]) { x.beginPath(); x.arc(u, v, 1.4, 0, 7); x.fill(); } } else { x.beginPath(); x.arc(0, 0, r, 0.75, 5.53); x.arc(-r * 0.12, 0, r * 0.56, 5.53, 0.75, true); x.fill(); x.globalAlpha = al * 0.4; x.beginPath(); x.arc(0, 0, r * 0.6, 0, 7); x.fill(); }
        x.restore();
      }
    }
  }, "course-prints-" + kind));
  // rubber pavers, twenty by ten, 3.2 m of them: nearly white, so that the corner's colour is the brick's
  const brickPicture = () => keep("brick", () => texture(1024, 1024, function* (x, W, H) {
    x.fillStyle = "#6e6862"; x.fillRect(0, 0, W, H); const w = W / 16, h = H / 32;
    for (let j = 0; j < 32; j++) { if (j % 8 === 0) yield; for (let i = -1; i < 16; i++) { const n = hash((i + 16) % 16, j * 3 + 1), v = 196 + n * 46, c = hash((i + 16) % 16, j * 3 + 2) * 12; x.fillStyle = `rgb(${v | 0},${v - c | 0},${v - c * 1.3 | 0})`; x.fillRect((i + (j & 1) / 2) * w + 1.5, j * h + 1.5, w - 3, h - 3); x.fillStyle = "rgba(255,255,255,.12)"; x.fillRect((i + (j & 1) / 2) * w + 1.5, j * h + 1.5, w - 3, 1.5); } }
    for (let i = 0; i < 14000; i++) { x.fillStyle = hash(i, 5) < 0.6 ? `rgba(30,24,20,${0.05 + hash(i, 6) * 0.16})` : `rgba(255,248,236,${0.05 + hash(i, 6) * 0.14})`; x.fillRect(hash(i, 8) * W, hash(i, 9) * H, 1.6, 1.6); }
  }, "course-brick"));
  const turfPicture = () => keep("turf", () => texture(512, 512, function* (x, W, H) {
    x.fillStyle = "#6f7a4c"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 26000; i++) { if (i % 3000 === 0) yield; const X = hash(i, 1) * W, Y = hash(i, 2) * H, a = hash(i, 3) * PI, l = 3 + hash(i, 4) * 6; x.strokeStyle = ["rgba(58,72,34,.42)", "rgba(138,148,96,.4)", "rgba(94,108,60,.5)", "rgba(170,164,112,.32)"][i & 3]; x.lineWidth = 1.1; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); x.stroke(); }
  }, "course-turf"));

  // ------------------------------------------------------------------ materials
  /* U: flood (a colour, how strongly the floodlights light the place now), night (0..1), fans (0..1, how many real people sit in
     the seats: the far off row of people gives way to them), mown (the width of a mown stripe, turf only) */
  const GL_LIT = `
    float cl = vColor.a; vec3 upV = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz; float ny = dot( normal, upV );
    if ( cl < 0.56 ) totalEmissiveRadiance += diffuseColor.rgb * cFlood * cl * 2.0 * ( 0.42 + 0.42 * max( ny, 0.0 ) + 0.16 * abs( normal.x ) );
    else if ( cl < 0.78 ) totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.93, 0.8 ) * ( cl - 0.6 ) * 5.6 * ( 0.72 + 0.28 * abs( ny ) + 0.1 * normal.x );
    else if ( cl < 0.9 ) totalEmissiveRadiance += diffuseColor.rgb * mix( 0.04, ( cl - 0.79 ) * 42.0, cNight );
    else totalEmissiveRadiance += diffuseColor.rgb * 1.25;
    { vec3 kv = ( viewMatrix * vec4( cKey.xyz, 1.0 ) ).xyz + vViewPosition; float kd = length( kv ); totalEmissiveRadiance -= diffuseColor.rgb * cKeyC * max( 0.0, dot( normal, kv / kd ) ) * max( 0.0, 1.0 - kd * cKey.w ); }`;
  /* The running surface, d metres out from the inside rail: wetter and drier where the water truck's bars passed and where the
     sun got at it since; trodden along the rail, where they all run. */
  const GL_DIRT = `
    { float d = vMapUv.y * 4.0, s = vMapUv.x * 8.0; vec2 w = vec2( s * 0.021, d * 0.34 );
      float wet = 0.62 * cNoise( w ) + 0.38 * cNoise( w * vec2( 5.0, 2.6 ) + 7.3 ); wet = smoothstep( 0.36, 0.66, wet );
      float trod = 0.14 + 0.86 * smoothstep( cTrod, 0.9, d + 1.6 * cNoise( vec2( s * 0.13, 3.0 ) ) );
      diffuseColor.rgb *= mix( 1.07, 0.76, wet ) * ( 1.0 - 0.1 * trod ) * ( 1.0 + ( texture2D( cPrints, vec2( vMapUv.x * 2.0, vMapUv.y ) ).g - 0.5 ) * 1.25 * trod ); }`;
  /* The grass: its triangles are too big to be lit at their corners. What spills off the track (cOval: xb, xa, R, W; the chute
     cSpill.z long) fades within cSpill.x metres to cSpill.y; cSpot is one more lit place (x, z, reach, how much). */
  const GL_SPILL = `float cl = vColor.a;
    if ( cSpill.x > 0.0 ) { vec2 p = vMapUv * vec2( 4.0, -4.0 ); float hw = cOval.w * 0.5, m = cOval.z + hw;
      float o = abs( length( vec2( p.x - clamp( p.x, cOval.y, cOval.x ), p.y + cOval.z ) ) - m );
      if ( cSpill.z > 0.0 ) o = min( o, length( vec2( p.x - clamp( p.x, cOval.x, cOval.x + cSpill.z ), p.y + 2.0 * cOval.z + hw ) ) );
      o = max( 0.0, o - hw ) / cSpill.x; vec2 q = ( p - cSpot.xy ) / cSpot.z;
      cl *= clamp( cSpill.y + 0.62 * exp( - o * o ) + cSpot.w * exp( - dot( q, q ) ), 0.0, 1.0 ); }`;
  const GL_NOISE = `
    float cHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1130 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x * 43.17 ); }
    float cNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( cHash( i ), cHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( cHash( i + vec2( 0.0, 1.0 ) ), cHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }`;
  function lit(m, U, kind, more) {
    m.userData.course = kind;
    m.onBeforeCompile = sh => {
      sh.uniforms.cFlood = U.flood; sh.uniforms.cNight = U.night; sh.uniforms.cFans = U.fans; sh.uniforms.cMown = U.mown; sh.uniforms.cKey = U.key; sh.uniforms.cKeyC = U.keyC; sh.uniforms.cOval = U.oval; sh.uniforms.cSpill = U.spill; sh.uniforms.cSpot = U.spot; if (more) Object.assign(sh.uniforms, more);
      if (kind === "paint" || kind === "brick") sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", "vec3 an = abs( normal ); vMapUv = ( an.y > 0.7 ? position.xz : an.x > an.z ? position.zy : position.xy ) * " + (kind === "brick" ? "0.3125;" : "0.42;"));
      const tint = kind === "cut" ? "diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb * vColor.rgb, smoothstep( 0.028, 0.05, min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) ) ) );" : "diffuseColor.rgb *= vColor.rgb * vColor.rgb;";     // (what is white on the sheet takes the colour)
      let f = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 cFlood; uniform float cNight; uniform float cFans; uniform float cMown; uniform vec4 cKey; uniform vec3 cKeyC;" + (kind === "dirt" ? "\nuniform sampler2D cPrints; uniform float cTrod;" + GL_NOISE : kind === "turf" ? "\nuniform vec4 cOval; uniform vec4 cSpill; uniform vec4 cSpot;" : ""));
      f = f.replace("#include <color_fragment>", tint +
        (kind === "turf" ? "\n{ float w = vMapUv.x / cMown, q = fract( w ), e = fwidth( w ) * 1.2 + 0.004; float st = smoothstep( 0.0, e, q ) * ( 1.0 - smoothstep( 0.5, 0.5 + e, q ) ); diffuseColor.rgb *= 0.92 + 0.17 * st; }" : "") +
        (kind === "dirt" ? GL_DIRT : ""));
      if (kind === "cut") f = f.replace("#include <alphatest_fragment>", "if ( vColor.a > 0.9 && fract( floor( vMapUv.x * 16.0 ) * 0.618 ) < max( cFans, smoothstep( 75.0, 35.0, length( vViewPosition ) ) * 1.01 ) ) discard;\n#include <alphatest_fragment>");
      f = f.replace("#include <emissivemap_fragment>", kind === "cut" ? GL_LIT.replace("float cl = vColor.a;", "float cl = vColor.a > 0.9 ? 0.4 : vColor.a;") : kind === "turf" ? GL_LIT.replace("float cl = vColor.a;", GL_SPILL) : GL_LIT);
      sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => "course-" + kind;
    return m;
  }
  function skins(U, signs, dirt) {
    const L = o => new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, o));
    const off = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = k; m.polygonOffsetUnits = k * 2; return m; };
    return {
      paint: lit(L({ map: grain() }), U, "paint"),
      cut: lit(L({ map: cutouts(), alphaTest: 0.42, side: THREE.DoubleSide }), U, "cut"),
      sign: lit(L({ map: signs.texture(), alphaTest: 0.3 }), U, "sign"),
      // (the ground's layers are drawn a hair nearer than they lie, so that none flickers through another from the air)
      turf: off(lit(L({ map: turfPicture() }), U, "turf"), -1), dirt: off(lit(L({ map: dirtPicture(dirt) }), U, "dirt", { cPrints: { value: printPicture(dirt) }, cTrod: { value: dirt === "sand" ? 4.5 : 9 } }), -1), pave: off(lit(L({ map: grain() }), U, "paint"), -2), brick: off(lit(L({ map: brickPicture() }), U, "brick"), -3), marks: off(lit(L({ map: grain() }), U, "paint"), -5),
      glass: CBZ.airfieldParts ? CBZ.airfieldParts.glassMat(0.34) : new THREE.MeshLambertMaterial({ color: 0x9fb7bf, transparent: true, opacity: 0.34 }),
    };
  }
  // a board whose picture is drawn anew: redraw(key, paint) only paints when the key is another one
  class Board {
    constructor(w, h, U, name) {
      this.c = canvas(w, h); this.w = w; this.h = h; this.key = null; this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; this.t.name = name; this.t.anisotropy = PHONE ? 1 : 4; this.t.generateMipmaps = true;
      this.m = new THREE.MeshBasicMaterial({ map: this.t }); this.m.toneMapped = false;
    }
    redraw(key, paint) { if (key === this.key) return false; this.key = key; const x = this.c.getContext("2d"); x.save(); x.clearRect(0, 0, this.w, this.h); paint(x, this.w, this.h); x.restore(); this.t.needsUpdate = true; return true; }
  }

  CBZ.courseKit = { SITES, Site, Oval, Bag, LIT, CUT, Signs, Board, laid, skins, lit, texture, keep, hand, flake, lerpHex, hash, clamp, mix, smooth, PHONE, HAND, GROUND: 0.05 };
})();

/* ============================================================
   THE VENUE IN THE WORLD. A Course holds what a venue file gives it:
     spec.id, name, oval, dirt, lapse of parts:
       far*(b)     what is always there, laid in steps
       near*(b)    what is added when one comes near (rooms, furniture, fittings)
   and turns it into meshes, floors, walls, people, light and the calls of CBZ.courses[id].
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.courseKit;
  if (!K || K.Course) return;
  const { Site, Oval, Bag, laid, skins, clamp, hash, PHONE, HAND } = K, g = CBZ.game;
  const NEAR_IN = PHONE ? 330 : 520, NEAR_OUT = PHONE ? 480 : 1e9, STEP_MS = HAND ? 3 : 5;
  const LIVE = CBZ.courses = CBZ.courses || {};
  const all = [];                                                     // the venues that stand in this world

  class Course {
    constructor(spec, root) {
      this.spec = spec; this.id = spec.id; this.site = new Site(spec.id, root); this.oval = new Oval(spec.oval);
      this.U = { flood: { value: new THREE.Color(0, 0, 0) }, night: { value: 0 }, fans: { value: 0 }, mown: { value: spec.mown || 3 }, key: { value: new THREE.Vector4(0, 0, 0, 1 / 90) }, keyC: { value: new THREE.Color(0, 0, 0) } }; { const o = this.oval, s = spec.spill || {}, V = (...a) => ({ value: new THREE.Vector4(...a) }); this.U.oval = V(o.xb, o.xa, o.R, o.W); this.U.spill = V(s.reach || 0, s.floor || 0, o.chute, 0); this.U.spot = V(...(s.spot || [0, 0, 1, 0])); }
      this.signs = new K.Signs(PHONE ? 1024 : 2048, PHONE ? 1024 : 2048, "course-signs-" + spec.id); this.SK = PHONE ? 0.5 : 1;
      this.seats = []; this.standing = []; this.lamps = []; this.staff = []; this.stalls = []; this.trees = [];
      this.farOn = false; this.nearG = null; this.job = null; this.level = 0.06; this.exNow = 0; this.t = 0; this.poll = 0; this.moving = [];
      this.box = this.site.rect(...spec.rect); this.cx = (this.box.minX + this.box.maxX) / 2; this.cz = (this.box.minZ + this.box.maxZ) / 2;
      this.api = this.publish();
    }
    // the bags one part of the building draws into
    bags() { return { p: new Bag(), c: new Bag(true), s: new Bag(true), g: new Bag(), turf: new Bag(true), dirt: new Bag(true), f: this.pave, r: this.brick, d: this.marks }; }
    lay(group, b, name, o) {
      const M = this.M, S = Object.assign({}, o);
      // no face of one box in the plane of another's (city/facade_openings.js apart): the paint and the signs on it stand in one frame
      if (CBZ.facadeOpenings) { const L = []; for (const k of ["p", "s", "c", "g"]) { const B = b[k]; for (let i = 0; i < B.R.length; i += 3) L.push(B.P, B.N, B.R[i], B.R[i + 1], k === "p" ? B.R[i + 2] : k + B.R[i + 2]); } CBZ.facadeOpenings.apart(L); }
      const put = (bag, mat, more) => { const m = bag.mesh(mat, "course-" + this.id + "-" + name, Object.assign({}, S, more)); if (m) { group.add(m); m.updateMatrixWorld(true); } return m; };
      put(b.p, M.paint); put(b.c, M.cut, { cast: false }); put(b.s, M.sign, { cast: false }); const gl = put(b.g, M.glass, { cast: false, receive: false }); if (gl) gl.renderOrder = 3;
      for (const k of ["turf", "dirt"]) { const m = put(b[k], M[k], { cast: false }); if (m) { m.userData.terrain = true; if (k === "turf" && !CBZ.FRONTIER) m.userData.worldSurface = true; } }
    }
    *build() {
      const S = this.spec;
      S.plan?.(this);                                                 // the signs, before their sheet is a texture
      this.M = skins(this.U, this.signs, S.dirt); if (this.site.grass) this.M.turf.color.setRGB(...this.site.grass);
      this.far = this.site.group("course-" + this.id);
      this.pave = new Bag(); this.brick = new Bag(); this.marks = new Bag();                  // what lies flat on the ground, a mesh each for the whole venue: paving, pavers, and what is on top of those (lines, stains, patches)
      yield* S.far(this, this.far); this.site.settle(); yield;
      // what is laid over something else on the ground lies over it by a step, not in it (F: the flats and sheets of a bag, in the order they came)
      for (const b of [this.pave, this.brick, this.marks]) for (let i = 1; i < b.n * 3; i += 3) b.P[i] = laid(b.P[i]);
      if (CBZ.facadeOpenings) { const L = []; for (const b of [this.pave, this.brick, this.marks]) for (let i = 0; i < b.F.length; i += 2) L.push({ P: b.P, I: b.I, a: b.F[i], b: b.F[i + 1] }); CBZ.facadeOpenings.lay(L); }
      if (S.glow) { for (const b of [this.pave, this.brick, this.marks]) b.glow(S.glow); }
      for (const [k, mat] of [["pave", "pave"], ["brick", "brick"], ["marks", "marks"]]) { const m = this[k].mesh(this.M[mat], "course-" + this.id + "-" + k, { cast: false }); if (m) { m.userData.terrain = true; this.far.add(m); m.updateMatrixWorld(true); } this[k] = new Bag(); } yield;
      yield* this.plant(); this.lampsUp(); this.farOn = true;
    }
    // trees in two draws: stems and crowns
    *plant() {
      const T = this.trees, V = CBZ.vegetationKit; if (!T.length || !V || !V.planted) return;
      const G = ["big", "street"].map(k => V.planted(k)); yield;
      const at = T.map(([x, z, h, tint], i) => { const w = this.site.w(x, z), v = i & 1; return { x: w[0], z: w[1], ry: hash(i, 3) * 6.28, v, s: (h || 8) / (G[v].seat + G[v].h), tint: tint || G[v].hex[0] }; });
      const own = o => Object.assign({ owner: "course", frustumCulled: true, castShadow: !HAND, name: "course-trees" }, o);
      const add = (o, L) => { const m = V.instanceLayer(this.site.root, own(o), L); if (m) { m.computeBoundingSphere?.(); m.userData.dynamic = true; (this.wood || (this.wood = [])).push(m); } };
      add({ geometry: G[1].wood, material: V.material("wood"), color: c => c.set(G[1].bark), transform: (d, t) => { d.position.set(t.x, 0, t.z); d.rotation.set(0, t.ry, 0); d.scale.setScalar(t.s * G[t.v].grown); } }, at);
      for (const v of [0, 1]) add({ geometry: G[v].crown, material: V.material("foliage"), color: (c, t) => c.set(t.tint), transform: (d, t) => { d.position.set(t.x, G[v].seat * t.s, t.z); d.rotation.set(0, t.ry, 0); d.scale.setScalar(t.s); } }, at.filter(t => t.v === v));
      for (const t of at) { const c = { minX: t.x - 0.25, maxX: t.x + 0.25, minZ: t.z - 0.25, maxZ: t.z + 0.25, y0: 0, y1: 4, ref: "course-" + this.id }; CBZ.colliders.push(c); this.site.cols.push(c); }
    }
    // the poles' lamps are lamps of the world's own (city/shopglow.js) and points of light to the horizon
    lampsUp() {
      const H = this.lamps.filter(l => !l.dead).map(l => { const w = this.site.w(l.x, l.z); return { im: null, i: 0, x: w[0], z: w[1], y: l.y, h: Math.max(4.2, l.y), ang: 0, course: this.id }; });
      if (this.city) (this.city._townLampHeads || (this.city._townLampHeads = [])).push(...H.filter((h, i) => !this.lamps[i] || !this.lamps[i].far));
      CBZ.lodLights?.lights?.("course-" + this.id, H.map(h => ({ x: h.x, y: h.y, z: h.z, c: this.spec.lampHex || 0xfff2d8, s: this.spec.lampSize || 1.6, g: 9 })));
    }
    *raise() {
      const G = new THREE.Group(); G.name = "course-near"; G.userData.dynamic = true;
      try { yield* this.spec.near(this, G); } catch (e) { console.error("[course " + this.id + "]", e); }      // (what stands by then stays)
      return G;
    }
    // ---- a frame
    tick(dt) {
      if (!this.farOn) return;
      this.pictures();
      const P = CBZ.player, eye = CBZ.camera ? CBZ.camera.position : P.pos, dx = Math.max(this.box.minX - P.pos.x, 0, P.pos.x - this.box.maxX), dz = Math.max(this.box.minZ - P.pos.z, 0, P.pos.z - this.box.maxZ);
      const d = this.dist = Math.hypot(dx, dz, Math.max(0, eye.y - 60)); this.t += dt;
      const n = CBZ.litAmount == null ? 0 : clamp(CBZ.litAmount, 0, 1), on = this.spec.flood; this.U.night.value = n; this.U.flood.value.setRGB(on[0] * n, on[1] * n, on[2] * n);
      this.bodies(n, eye, d);
      // ---- what is near is built in steps, and on a phone given back
      if (!this.nearG && d < NEAR_IN) {
        this.job = this.job || this.raise(); const until = performance.now() + (d < 40 ? STEP_MS * 2 : STEP_MS);
        try { let r; do r = this.job.next(); while (!r.done && performance.now() < until); if (r.done) { this.job = null; this.nearG = r.value; this.far.add(this.nearG); this.nearG.updateMatrixWorld(true); this.site.settle(); } }
        catch (e) { console.error("[course " + this.id + "]", e); this.job = null; this.nearG = new THREE.Group(); }
      } else if (this.nearG && d > NEAR_OUT) this.drop();
      if (d > 900) return;
      this.poll -= dt; if (this.poll < 0) { this.poll = 0.25; const s = CBZ.derby?.state?.(this.id); if (s) { this.api.tote(s); if (s.phase === "betting" && s.race && this.gate && this.gate.id !== s.race.dist) this.api.gate.place(s.race.dist); } this.people(d); }
      this.spec.tick?.(this, dt, d); this.fans(dt, d);
    }
    /* ITS PICTURES ARE PAINTED ON THE WAY HERE, a slice of a frame at a time, not when it first comes into the picture: each was
       painted then, whole, a tenth of a second for the sheet of signs, and a drive past stopped for every one of them. */
    pictures() {
      const see = CBZ.camera ? CBZ.camera.far : 1500; if (this.dist == null) return;
      if (this.pics) { if (this.dist > see + 700) this.pics = null; return; }
      if (this.dist > see + 250 || !CBZ.uploadSteps || !CBZ.inPieces) return;
      const far = this.far; this.pics = CBZ.inPieces((function* () { yield* CBZ.uploadSteps(far, { bytes: PHONE ? 1.5e6 : 4e6 }); })(), { name: "course pictures " + this.id });
    }
    drop() { this.nearG.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.far.remove(this.nearG); this.nearG = null; this.unstaff(); this.crowdG?.dispose(); this.crowdG = null; this.fill = 0; this.U.fans.value = 0; this.spec.dropped?.(this); }
    clear() { if (this.nearG) this.drop(); this.unstaff(); this.site.clear(); this.far?.parent?.remove(this.far); for (const m of this.wood || []) m.parent?.remove(m); this.farOn = false; }

    /* The floodlights are worked out in the venue's own paint, which people and animals do not wear. One real lamp up above the
       camera lights those, and that paint takes the lamp's share off again (GL_LIT). */
    bodies(n, eye, d) {
      const k = n < 0.02 ? 0 : n * clamp(1 - d / 60, 0, 1) * 0.9; let L = this.key; if (!L) { if (!k) return; L = this.key = new THREE.PointLight(0xffffff, 0, 90, 1); L.castShadow = false; L.userData.pinFirst = true; L.name = "course-key"; this.far.add(L); this.far.updateMatrixWorld(true); }
      const on = this.spec.flood; if (k) { const y = clamp(eye.y + 9, 11, 40); L.position.set(eye.x, y, eye.z); L.parent.worldToLocal(L.position); L.updateMatrixWorld(true); L.color.setRGB(on[0], on[1], on[2]); this.U.key.value.set(eye.x, y, eye.z, 1 / 90); }
      if (L.intensity !== k) { L.intensity = k; L.visible = k > 0; } this.U.keyC.value.setRGB(on[0] * k, on[1] * k, on[2] * k);
    }

    // ---- whoever works here: a post is { x, z, fx, fz, job, outfit, y }; asked on a phone for the nearest few
    people(d) {
      // (from further off than he makes a man out, and nobody in his sight: config.js npcMintSafe)
      const near = d < 150 && this.nearG;
      if (!near) { if (d > 190) this.unstaff(true); return; }
      if (!CBZ.cityPostSoon) return; const P = CBZ.player.pos, max = PHONE ? 5 : 14;
      const L = this.staff.filter(s => !s.ped && !(s.gone > this.t)).sort((a, b) => Math.hypot(a.wx - P.x, a.wz - P.z) - Math.hypot(b.wx - P.x, b.wz - P.z));
      for (const s of this.staff) if (s.ped && (s.ped.dead || !s.ped.group || !s.ped.group.parent)) { s.ped = null; s.gone = this.t + 300; }
      const live = this.staff.filter(s => s.ped).length; if (!L.length || live >= max) return;
      const s = L.find(s => s.note?.J && !s.note.J.done) || L.find(s => !CBZ.npcMintSafe || CBZ.npcMintSafe(s.wx, s.wz)); if (!s) return;      // (one being made goes on; he who is ready waits till nobody sees his post)
      const H = s.note || (s.note = {}); try { s.ped = CBZ.cityPostSoon(H, s.wx, s.wz, { job: s.job, kind: s.kind || "civilian", archetype: "worker", armed: false, aggr: 0.1, pin: true, allowVisibleSpawn: true, face: s.yaw, floorY: s.y, outfit: s.outfit, src: "course:" + this.id }); } catch (e) { s.ped = null; }
      if (!s.ped) { if (!H.J) s.gone = this.t + 20; return; }          // (he is being made: asked for again on the next step)
      s.note = null;
      if (s.y != null) s.ped.pos.y = s.y; s.ped._course = s; s.on?.(s.ped);
    }
    // `unseen`: he has only walked off, so whoever he can still see stays (asked again on the next step)
    unstaff(unseen) { for (const s of this.staff) if (s.note) { s.note.J?.drop(); s.note = null; } for (const s of this.staff) if (s.ped) { if (unseen && CBZ.leave && !CBZ.leave.unseen(s.ped.pos)) continue; try { CBZ.cityUnpostNpc?.(s.ped); } catch (e) {} s.ped = null; } }
    post(x, z, y, fx, fz, o) { const w = this.site.w(x, z), s = Object.assign({ wx: w[0], wz: w[1], y, yaw: this.site.yaw(fx, fz), x, z }, o); this.staff.push(s); return s; }

    /* THE PUBLIC. seats and standing are places [x, y, z, fx, fz, room]; who takes them is a row of the one crowd store
       (entities/crowdstore.js). They come in a few at a time, and the painted row far off gives way to them. */
    fans(dt, d) {
      const CS = CBZ.crowds, CG = CBZ.crowdGPU; if (!CS || !CG || !this.nearG || CBZ.CONFIG.COURSE_CROWD === false) return;
      if (d > (PHONE ? 200 : 420)) { if (this.crowdG) { this.crowdG.dispose(); this.crowdG = null; this.fill = 0; this.U.fans.value = 0; } return; }
      if (!this.crowdG) {
        if (this.noRoom > this.t) return;
        const N = this.seats.length + this.standing.length, want = Math.min(N, PHONE ? 420 : CBZ.deviceClass === "tablet" ? 1200 : this.spec.crowd || 2600);
        CS.make?.(want, null); const room = Math.min(want, CS.room?.() ?? want); if (room < 20) { this.noRoom = this.t + 5; return; }
        this.rows = []; this.looks = this.looks || this.spec.looks(CG);
        this.crowdG = CS.group({ name: "course-" + this.id, kind: "race", place: this.spec.name, who: "racegoers", parent: this.site.root, mode: "city", cap: room, maxDraw: 460, aff: { id: "fans:course-" + this.id, name: "racegoers" },
          onLife: r => { const q = this.rows.find(o => o.r === r); if (q) q.r = -1; }, onYield: () => { const G = this.crowdG, n = G ? G.count() : 0; this.crowdG = null; this.fill = 0; this.rows = []; this.U.fans.value = 0; this.noRoom = this.t + 30; G?.dispose(); return n; } });
        if (!this.crowdG) { this.noRoom = this.t + 5; return; }
        // standing people first, then seats in clumps spread over the whole stand
        const S = this.seats, clump = Math.ceil(S.length / 5), step = coprime(clump), L = this.standing.map(p => [p, p[5] === "sit"]); for (let k = 0; k < clump; k++) for (let j = 0; j < 5; j++) { const p = S[(k * step % clump) * 5 + j]; if (p) L.push([p, true]); }
        this.queue = L.slice(0, room); this.fill = 0;
      }
      const G = this.crowdG, n = Math.min(this.queue.length, this.fill + (PHONE ? 8 : 40));
      if (this.fill < n) {
        for (; this.fill < n; this.fill++) {
          const [p, sits] = this.queue[this.fill], i = this.fill, w = this.site.w(p[0], p[2]), ph = hash(i, 21), look = this.looks[(hash(i, 22) * this.looks.length) | 0], c = sits ? "sit" : p[5] === "talk" ? "talk" : IDLE[(ph * IDLE.length) | 0];
          const r = G.add(w[0], p[1], w[1], this.site.yaw(p[3], p[4]) + (hash(i, 23) - 0.5) * (sits ? 0.2 : 0.7), look.id, c, ph, 0.18 + ph * 0.13, { scale: 0.95 + hash(i, 24) * 0.1 });
          if (r >= 0) { if (look.gear && CS.S.gear) CS.S.gear[r] = look.gear; this.rows.push({ r, sits, ph, up: false, base: c, still: p[5] === "talk" }); }
        }
        G.markDirty(); this.U.fans.value = Math.max(this.U.fans.value, clamp(this.fill / this.queue.length, 0, 1));
      }
      // ---- they get up and shout as the level rises
      this.exNow += (this.level - this.exNow) * Math.min(1, dt * 1.6); this.cut = (this.cut || 0) - dt; if (this.cut > 0) return; this.cut = HAND ? 0.3 : 0.18;
      const q = Math.round(this.exNow * 12) / 12; if (q === this.lastQ && q < 0.1) return; this.lastQ = q; let dirty = false;
      for (const o of this.rows) {
        if (o.r < 0 || o.still || CS.life(o.r) !== CS.ALIVE || CS.S.panicT[o.r] > 0) continue; const up = (o.ph * 7.13 + Math.floor(this.t / 3 + o.ph * 9) * 0.37) % 1 < q * 0.92; if (up === o.up) continue; o.up = up; dirty = true;
        const fist = o.ph > 0.6; G.anim(o.r, up ? o.sits ? "sitCheer" : fist ? "fist" : "cheer" : o.base, o.ph, up ? (fist ? 5 : 8) / 6.28 * (0.84 + 0.32 * o.ph) : 0.18 + o.ph * 0.13);
      }
      if (dirty) G.markDirty();
    }

    // ---- what everyone else calls
    publish() {
      const C = this, S = this.spec, O = this.oval, site = this.site, B = this.box;
      const world = (o, out) => { out = out || {}; const w = site.w(o.x, o.z); out.x = w[0]; out.y = o.y; out.z = w[1]; out.heading = site.heading(o.heading); return out; };
      const T = {}; this.world = world;
      const api = {
        id: S.id, name: S.name, lap: O.lap, width: O.W, laneW: S.laneW, surface: S.dirt === "sand" ? "sand" : "dirt", finishS: 0, distances: S.distances, box: B,
        at: (s, d, out) => world(O.local(s, d, T), out), scale: (s, d) => O.scale(s, d), nearest: (x, z, out) => { const l = site.l(x, z); return O.nearest(l[0], l[1], out || {}); },
        near: (x, z) => x > B.minX - 40 && x < B.maxX + 40 && z > B.minZ - 40 && z < B.maxZ + 40,
        crowd: l => { C.level = clamp(l, 0, 1); }, tote: s => { C.state = s; S.tote(C, s); },
        // the track as a line of points for a small map: [[x, z], ...] from the post, the way it is run
        line: n => { const L = []; n = n || 96; const f = O.from; O.from = Infinity; for (let i = 0; i < n; i++) { const p = O.local(i / n * O.lap, O.W / 2, T); L.push(site.w(p.x, p.z)); } O.from = f; return L; },
        audit: () => { const r = { draws: 0, tris: 0, near: !!C.nearG, people: C.crowdG ? C.crowdG.count() : 0, staff: C.staff.filter(s => s.ped).length }; for (const m of [C.far, ...(C.wood || [])]) m?.traverse(o => { if (o.isMesh && o.visible) { r.draws++; r.tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } }); r.cols = site.cols.length; r.plats = site.plats.length; return r; },
        _c: C,
      };
      S.publish(this, api, world); return api;
    }
  }
  const IDLE = ["idle", "waitEasy", "talk", "waitFolded", "idle", "waitHip"];
  const gcd = (a, b) => b ? gcd(b, a % b) : a, coprime = n => { let s = Math.max(1, Math.floor(n * 0.618)); while (gcd(s, n) > 1) s++; return s; };

  /* A venue is put in the world by its file: K.open(spec). The ground under it is asked for before the country is laid
     (order below 97), the building itself is a job of the streamer's on a phone. */
  const specs = [];
  K.open = spec => { specs.push(spec); };
  K.rectOf = spec => new Site(spec.id, null).rect(...spec.rect);
  function* stand(city) {
    for (const c of all.splice(0)) { c.clear(); delete LIVE[c.id]; }
    for (const spec of specs) {
      const c = new Course(spec, city.root), B = c.box; c.city = city; all.push(c); LIVE[spec.id] = c.api;
      if (!CBZ.FRONTIER) CBZ.terrainFlattenUnder?.({ name: spec.name, minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ, pad: 6 });
      if (CBZ.registerCityRegion) CBZ.registerCityRegion(city, { name: spec.name, subtitle: spec.subtitle, biome: "racecourse", course: spec.id, country: CBZ.FRONTIER ? "republic" : undefined, kind: "rect", minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ, pad: 2, underlay: true, terrainGrade: true });
      CBZ.registerNoSpawnZone?.(city, { kind: "rect", minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ, name: spec.name });
      const site = c.site, O = c.oval; CBZ.registerCityGroundHeight?.((x, z) => { const l = site.l(x, z); return O.height(l[0], l[1]); }, { minX: B.minX, maxX: B.maxX, minZ: B.minZ, maxZ: B.maxZ, name: spec.name });
      const d = site.w(...spec.door), lot = { cx: d[0], cz: d[1], w: 20, d: 20, kind: spec.kind, venue: true, course: spec.id }; lot.building = { name: spec.name, kind: spec.kind, door: { x: d[0], z: d[1] }, shop: { kind: spec.kind, name: spec.name } }; c.lot = lot; (city.venues || (city.venues = [])).push(lot);
      spec.roads?.(c, city); yield;
      const gen = function* () { yield* c.build(); }, now = () => { const it = c.build(); while (!it.next().done) {} };
      if (PHONE && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt) { const j = CBZ.sliceAt(B, now, { name: "course " + spec.id, gen, see: true, defer: true }); if (j) j.noFree = true; } else yield* c.build();
    }
  }
  K.standSteps = stand; K.stand = city => CBZ.steps ? stand(city) : (() => { const it = stand(city); while (!it.next().done) {} })();
  K.all = all; K.Course = Course;
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) { const it = stand(city); while (!it.next().done) {} }, 24);
  CBZ.onUpdate?.(55.7, dt => { if (!g || g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; for (const c of all) c.tick(dt); });
})();
