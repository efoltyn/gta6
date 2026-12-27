/* ============================================================
   src/deadwater/wreckkit.js: how a sunk ship is made.

   A wreck is plated the way a ship is: a hull in strakes over frames, decks
   and bulkheads cut to the hull, deckhouses, doors, ports. Plates can be
   missing, dented or hanging; whatever stands is solid from every side (thin
   turned boxes a swimming body is pushed out of), so the way in is the hole
   you can see and the way out is the way you came.

     const w = new DW.Wreck("reef", { list, trim, sink });
     w.hull({...}); w.deck(...); w.bulkhead(...); w.house({...}); w.P.bunk(...)
     w.done();

   Frame of a wreck: +z the bow, +x port, y up from the keel, metres.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, lerp, sm } = DW, V3 = THREE.Vector3;
  const scene = CBZ.scene;

  /* ---- SOLIDS: turned boxes in the world, filed by 4 m cells ----------------- */
  const CELL = 4, grid = new Map(), all = DW.solids = []; let stamp = 0;
  const kOf = (x, y, z) => (x + 2048) * 16777216 + (y + 512) * 4096 + (z + 2048);
  function cells(s, fn) {
    const ex = Math.abs(s.a[0]) * s.h[0] + Math.abs(s.b[0]) * s.h[1] + Math.abs(s.c[0]) * s.h[2] + 0.7, ey = Math.abs(s.a[1]) * s.h[0] + Math.abs(s.b[1]) * s.h[1] + Math.abs(s.c[1]) * s.h[2] + 0.7, ez = Math.abs(s.a[2]) * s.h[0] + Math.abs(s.b[2]) * s.h[1] + Math.abs(s.c[2]) * s.h[2] + 0.7;
    for (let i = Math.floor((s.x - ex) / CELL); i <= Math.floor((s.x + ex) / CELL); i++) for (let j = Math.floor((s.y - ey) / CELL); j <= Math.floor((s.y + ey) / CELL); j++) for (let k = Math.floor((s.z - ez) / CELL); k <= Math.floor((s.z + ez) / CELL); k++) fn(kOf(i, j, k));
  }
  DW.addSolid = function (s) { s.st = 0; all.push(s); cells(s, (k) => { let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(s); }); return s; };
  DW.cutSolid = function (s) { cells(s, (k) => { const l = grid.get(k); if (l) { const i = l.indexOf(s); if (i >= 0) l.splice(i, 1); } }); const i = all.indexOf(s); if (i >= 0) all.splice(i, 1); };
  const at = (x, y, z) => grid.get(kOf(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)));
  const _n = new V3();
  // push a ball out of everything it is in; n collects the last way out
  DW.push = function (p, r, out) {
    const L = at(p.x, p.y, p.z); let hit = null; if (!L) return null;
    for (let i = 0; i < L.length; i++) {
      const s = L[i], dx = p.x - s.x, dy = p.y - s.y, dz = p.z - s.z, u = dx * s.a[0] + dy * s.a[1] + dz * s.a[2], v = dx * s.b[0] + dy * s.b[1] + dz * s.b[2], w = dx * s.c[0] + dy * s.c[1] + dz * s.c[2];
      const cu = clamp(u, -s.h[0], s.h[0]), cv = clamp(v, -s.h[1], s.h[1]), cw = clamp(w, -s.h[2], s.h[2]); let eu = u - cu, ev = v - cv, ew = w - cw; const d2 = eu * eu + ev * ev + ew * ew;
      if (d2 >= r * r) continue;
      let m;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); m = r - d; eu /= d; ev /= d; ew /= d; }
      else { const q = [s.h[0] - Math.abs(u), s.h[1] - Math.abs(v), s.h[2] - Math.abs(w)]; eu = ev = ew = 0; if (q[0] < q[1] && q[0] < q[2]) { eu = u < 0 ? -1 : 1; m = q[0] + r; } else if (q[1] < q[2]) { ev = v < 0 ? -1 : 1; m = q[1] + r; } else { ew = w < 0 ? -1 : 1; m = q[2] + r; } }
      const nx = eu * s.a[0] + ev * s.b[0] + ew * s.c[0], ny = eu * s.a[1] + ev * s.b[1] + ew * s.c[1], nz = eu * s.a[2] + ev * s.b[2] + ew * s.c[2];
      p.x += nx * m; p.y += ny * m; p.z += nz * m; hit = s; if (out) out.set(nx, ny, nz);
    }
    return hit;
  };
  // how far along a ray the first solid is (max when none); step through the cells
  DW.ray = function (ox, oy, oz, dx, dy, dz, max, pad) {
    let best = max; stamp++; pad = pad || 0;
    for (let t = 0; t <= max + 1.4; t += 1.4) {
      if (t > best + 1.4) break; const L = at(ox + dx * t, oy + dy * t, oz + dz * t); if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const s = L[i]; if (s.st === stamp || s.soft) continue; s.st = stamp;
        const px = s.x - ox, py = s.y - oy, pz = s.z - oz; let t0 = -1e9, t1 = 1e9, ok = true;
        for (let e = 0; e < 3 && ok; e++) {
          const A = e === 0 ? s.a : e === 1 ? s.b : s.c, H = s.h[e] + pad, o = A[0] * px + A[1] * py + A[2] * pz, f = A[0] * dx + A[1] * dy + A[2] * dz;
          if (Math.abs(f) > 1e-7) { let q0 = (o - H) / f, q1 = (o + H) / f; if (q0 > q1) { const w = q0; q0 = q1; q1 = w; } if (q0 > t0) t0 = q0; if (q1 < t1) t1 = q1; if (t0 > t1 || t1 < 0) ok = false; } else if (o - H > 0 || o + H < 0) ok = false;
        }
        if (ok && t0 < best) best = Math.max(0, t0);
      }
    }
    return best;
  };
  DW.sees = function (a, b) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < 0.01) return true; return DW.ray(a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - 0.05; };
  DW.ceilAt = function (x, y, z, up) { const L = at(x, y + up, z); if (!L) return null; for (let i = 0; i < L.length; i++) { const s = L[i], dx = x - s.x, dy = y + up - s.y, dz = z - s.z; if (Math.abs(dx * s.a[0] + dy * s.a[1] + dz * s.a[2]) < s.h[0] && Math.abs(dx * s.b[0] + dy * s.b[1] + dz * s.b[2]) < s.h[1] + 0.02 && Math.abs(dx * s.c[0] + dy * s.c[1] + dz * s.c[2]) < s.h[2]) return y; } return null; };

  // ---- the section of a hull: keel to rail, a full box amidships, a V at the ends ----
  const FULL = [[0, 0], [0.5, 0.015], [0.86, 0.07], [0.985, 0.24], [1, 0.5], [1, 0.76], [1, 1]];
  const VEE = [[0, 0], [0.10, 0.10], [0.22, 0.24], [0.38, 0.42], [0.56, 0.62], [0.76, 0.81], [1, 1]];
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _m = new THREE.Matrix4(), _one = new V3(1, 1, 1);

  class Wreck {
    constructor(key, o) {
      const S = DW.SITES.find((s) => s.key === key); this.key = key; this.site = S; this.o = o = o || {};
      this.root = new THREE.Group(); this.root.name = "dw-wreck-" + key;
      const x = S.x + (o.dx || 0), z = S.z + (o.dz || 0);
      this.root.position.set(x, DW.bedY(x, z) + (o.sink || 0), z); this.root.rotation.set(o.trim || 0, S.yaw + (o.yaw || 0), o.list || 0, "YXZ"); this.root.updateMatrixWorld(true);
      this.m = new DW.Mold(); this.rooms = []; this.open = []; this.sol = []; this.skin = []; this.loads = []; this.gates = []; this.loose = []; this.nets = []; this.rnd = DW.rng("wreck:" + key); this.live = [];
      this.up = new V3(0, 1, 0).transformDirection(this.root.matrixWorld.clone().invert());
      this.P = {}; for (const k in PROPS) this.P[k] = (x, y, z, ry, ...rest) => { const own = this.m.m; this.m.m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), _one); this.m.occ = this.occ(x, y + 0.6, z); PROPS[k](this, this.m, ...rest); this.m.m = own; this.m.occ = 1; };
    }
    // open water at a point of the wreck: 1 outside, falling off from the openings within
    occ(x, y, z) {
      let inn = false; for (const r of this.rooms) if (x > r[0] && x < r[3] && y > r[1] && y < r[4] && z > r[2] && z < r[5]) { inn = true; break; }
      if (!inn) return 1; let b = 0.03; for (const q of this.open) { const d = Math.hypot(x - q[0], y - q[1], z - q[2]); b = Math.max(b, (q[3] || 0.7) * Math.exp(-d / 1.7)); } return Math.min(1, b);
    }
    room(x0, y0, z0, x1, y1, z1) { this.rooms.push([x0, y0, z0, x1, y1, z1]); }
    hole(x, y, z, k) { this.open.push([x, y, z, k]); }
    solid(x, y, z, w, h, d, rx, ry, rz, soft) { _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); this.sol.push({ p: [x, y, z], q: _q.clone(), h: [w / 2, h / 2, d / 2], soft }); return this.sol.length - 1; }
    // a part that is drawn and solid
    box(w, h, d, x, y, z, hex, rx, ry, rz) { this.m.occ = this.occ(x, y, z); this.m.box(w, h, d, x, y, z, hex, rx, ry, rz); this.m.occ = 1; this.solid(x, y, z, w, h, d, rx, ry, rz); }

    /* o: L length, B beam, D(t) keel to rail, keel(t), plan, vee(t), col(h) hex, gone(t,h,side), dent, z0,z1 the stretch that is here */
    hull(o) {
      this.H = o; const n = o.n || Math.round(o.L / 1.7), sub = o.sub || 1, half = o.L / 2, S = [];
      const pts = []; for (let i = 0; i < FULL.length - 1; i++) for (let k = 0; k < sub; k++) pts.push([i, k / sub]); pts.push([FULL.length - 2, 1]);
      this.sec = (t) => { const v = o.vee(t), pw = o.plan(t) * o.B / 2, k = o.keel ? o.keel(t) : 0, top = o.sheer(t); return pts.map(([i, f]) => { const a = lerp(FULL[i][0], FULL[i + 1][0], f), b = lerp(FULL[i][1], FULL[i + 1][1], f), c = lerp(VEE[i][0], VEE[i + 1][0], f), d = lerp(VEE[i][1], VEE[i + 1][1], f); return [lerp(a, c, v) * pw, k + (top - k) * lerp(b, d, v)]; }); };
      this.hb = (z, y) => { const s = this.sec(c01(z / o.L + 0.5)); if (y <= s[0][1]) return 0; for (let i = 1; i < s.length; i++) if (y <= s[i][1]) return lerp(s[i - 1][0], s[i][0], (y - s[i - 1][1]) / Math.max(1e-4, s[i][1] - s[i - 1][1])); return s[s.length - 1][0]; };
      this.rail = (z) => o.sheer(c01(z / o.L + 0.5));
      const zr = o.z || [-half, half], t0 = zr[0] / o.L + 0.5, t1 = zr[1] / o.L + 0.5;
      for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n); S.push({ t, z: (t - 0.5) * o.L, s: this.sec(t) }); }
      const dent = o.dent == null ? 0.05 : o.dent, m = this.m, R = pts.length - 1;
      const pt = (i, j, sd, inn) => { const a = S[i], q = a.s[j], dn = (DW.noise(a.z * 0.9 + sd * 7, j * 1.3, 61) - 0.5) * 2 * dent * (j > 0 && j < R ? 1 : 0.3); return [sd * Math.max(0, q[0] + dn - (inn ? 0.05 : 0)), q[1] + (inn ? 0.02 : 0), a.z]; };
      const here = (i, j, sd) => { if (i < 0 || i >= n || j < 0 || j >= R) return false; const t = (S[i].t + S[i + 1].t) / 2, a = S[i].s, h = (j + 0.5) / R; return !(o.gone && o.gone(t, h, sd, i, j)); };
      for (const sd of [1, -1]) for (let i = 0; i < n; i++) for (let j = 0; j < R; j++) {
        const A = pt(i, j, sd), B = pt(i + 1, j, sd), C = pt(i + 1, j + 1, sd), D = pt(i, j + 1, sd), h0 = j / R, h1 = (j + 1) / R;
        if (Math.abs(A[0]) + Math.abs(B[0]) + Math.abs(C[0]) + Math.abs(D[0]) < 0.02) continue;
        const mid = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2, (A[2] + C[2]) / 2];
        if (!here(i, j, sd)) {
          // torn edges stand off the neighbours: a curled lip where a plate still is
          for (const [di, dj, P, Q] of [[-1, 0, A, D], [1, 0, B, C], [0, -1, A, B], [0, 1, D, C]]) if (here(i + di, j + dj, sd)) {
            const steps = 4; for (let k = 0; k < steps; k++) { const f0 = k / steps, f1 = (k + 1) / steps, l0 = 0.08 + 0.34 * this.rnd(), a = [lerp(P[0], Q[0], f0), lerp(P[1], Q[1], f0), lerp(P[2], Q[2], f0)], b = [lerp(P[0], Q[0], f1), lerp(P[1], Q[1], f1), lerp(P[2], Q[2], f1)], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; const tip = [lerp(c[0], mid[0], l0) + sd * 0.16 * (o.curl == null ? -1 : o.curl), lerp(c[1], mid[1], l0), lerp(c[2], mid[2], l0)]; m.quad(a, b, tip, tip, o.col(h0), 0x6a3a22); }
          }
          continue;
        }
        const hx = o.col((h0 + h1) / 2, S[i].t, sd); m.occ = 1;
        if (sd > 0) m.quad(A, B, C, D, hx); else m.quad(B, A, D, C, hx);
        const A2 = pt(i, j, sd, 1), B2 = pt(i + 1, j, sd, 1), C2 = pt(i + 1, j + 1, sd, 1), D2 = pt(i, j + 1, sd, 1); m.occ = this.occ(mid[0] * 0.9, mid[1] + 0.05, mid[2]);
        if (sd > 0) m.quad(A2, D2, C2, B2, 0x6d5f50); else m.quad(B2, C2, D2, A2, 0x6d5f50); m.occ = 1;      // (the same diagonal as outside, or a twisted plate shows its lining)
        const ux = B[0] - A[0], uz = B[2] - A[2], uy = B[1] - A[1], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2]; this.plate(mid, [ux, uy, uz], [vx, vy, vz], Math.max(Math.hypot(ux, uy, uz), Math.hypot(C[0] - D[0], C[1] - D[1], C[2] - D[2])), Math.max(Math.hypot(vx, vy, vz), Math.hypot(C[0] - B[0], C[1] - B[1], C[2] - B[2])), 0.10);
        if (this.rnd() < 0.5) this.skin.push([mid[0], mid[1], mid[2], sd * 0.9, 0.3, 0]);
      }
      // frames: the ribs, standing where plates are gone and seen from within
      const fr = o.frames || 1; for (let i = 0; i <= n; i += fr) for (const sd of [1, -1]) for (let j = 0; j < R; j++) { if (o.gone && !here(i, j, sd) && !here(i - 1, j, sd) && this.rnd() < 0.45) continue; const a = pt(i, j, sd, 1), b = pt(i, j + 1, sd, 1); a[0] -= sd * 0.06; b[0] -= sd * 0.06; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.08) continue; m.occ = Math.min(1, 0.12 + this.occ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2])); m.cyl(a, b, 0.05, 0.05, 4, 0x5a4636, false); m.occ = 1; }
      return this;
    }
    // a solid from two edges of a plate
    plate(mid, u, v, lu, lv, th) {
      const U = new V3(u[0], u[1], u[2]).normalize(), W = new V3().crossVectors(U, new V3(v[0], v[1], v[2])).normalize(), V = new V3().crossVectors(W, U); if (!(W.lengthSq() > 0.5)) return;
      this.sol.push({ p: mid, q: new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(U, V, W)), h: [lu / 2, lv / 2, th / 2] });
    }
    /* a flat sheet with openings: o0 its corner, U and V its edges (unit), w by h,
       holes [u0, v0, u1, v1]. trim(u, v) can turn a cell away (cut to a hull). */
    sheet(o0, U, V, w, h, holes, hex, th, keep) {
      th = th || 0.06; holes = holes || []; const m = this.m, N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
      const cut = (len, a, b, max) => { const s = new Set([0, len]); for (const q of holes) { if (q[a] > 0 && q[a] < len) s.add(q[a]); if (q[b] > 0 && q[b] < len) s.add(q[b]); } const r = [...s].sort((x, y) => x - y); if (!max) return r; const out = []; for (let i = 0; i + 1 < r.length; i++) { const k = Math.max(1, Math.ceil((r[i + 1] - r[i]) / max)); for (let j = 0; j < k; j++) out.push(lerp(r[i], r[i + 1], j / k)); } out.push(len); return out; };
      const at = (u, v, d) => [o0[0] + U[0] * u + V[0] * v + N[0] * d, o0[1] + U[1] * u + V[1] * v + N[1] * d, o0[2] + U[2] * u + V[2] * v + N[2] * d], inHole = (u, v) => holes.some((q) => u > q[0] && u < q[2] && v > q[1] && v < q[3]);
      const us = cut(w, 0, 2, 1.5), vs = cut(h, 1, 3, 1.5);
      for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
        const u0 = us[i], u1 = us[i + 1], v0 = vs[j], v1 = vs[j + 1], cu = (u0 + u1) / 2, cv = (v0 + v1) / 2; if (inHole(cu, cv)) continue; if (keep && !keep(cu, cv)) continue;
        for (const s of [1, -1]) { const d = s * th / 2, c = at(cu, cv, s * 0.25); const Q = s > 0 ? [at(u0, v0, d), at(u1, v0, d), at(u1, v1, d), at(u0, v1, d)] : [at(u1, v0, d), at(u0, v0, d), at(u0, v1, d), at(u1, v1, d)]; m.occ = this.occ(c[0], c[1], c[2]); m.quad(Q[0], Q[1], Q[2], Q[3], hex); if (s > 0 && m.occ > 0.9 && this.rnd() < 0.35) this.skin.push([...at(cu, cv, d), N[0], N[1], N[2]]); }
      }
      m.occ = 1;
      for (const q of holes) { const a = clamp(q[0], 0, w), b = clamp(q[1], 0, h), c = clamp(q[2], 0, w), d = clamp(q[3], 0, h), k = th / 2 + 0.015; const E = [[a, b, c, b], [c, b, c, d], [c, d, a, d], [a, d, a, b]]; m.occ = 0.4; for (const e of E) m.quad(at(e[0], e[1], -k), at(e[2], e[3], -k), at(e[2], e[3], k), at(e[0], e[1], k), 0x584a3c); m.occ = 1; }
      const U3 = new V3(...U), V3_ = new V3(...V), N3 = new V3(...N), Q = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(U3, V3_, N3)), gu = cut(w, 0, 2), gv = cut(h, 1, 3);
      if (keep) { for (let i = 0; i + 1 < us.length; i++) { let run = -1; for (let j = 0; j < vs.length; j++) { const ok = j + 1 < vs.length && !inHole((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2) && keep((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2); if (ok && run < 0) run = j; if (!ok && run >= 0) { this.sol.push({ p: at((us[i] + us[i + 1]) / 2, (vs[run] + vs[j]) / 2, 0), q: Q, h: [(us[i + 1] - us[i]) / 2, (vs[j] - vs[run]) / 2, th / 2] }); run = -1; } } } }
      else for (let i = 0; i + 1 < gu.length; i++) { let run = -1; for (let j = 0; j < gv.length; j++) { const ok = j + 1 < gv.length && !inHole((gu[i] + gu[i + 1]) / 2, (gv[j] + gv[j + 1]) / 2); if (ok && run < 0) run = j; if (!ok && run >= 0) { this.sol.push({ p: at((gu[i] + gu[i + 1]) / 2, (gv[run] + gv[j]) / 2, 0), q: Q, h: [(gu[i + 1] - gu[i]) / 2, (gv[j] - gv[run]) / 2, th / 2] }); run = -1; } } }
      return this;
    }
    // a deck across the hull between z0 and z1 at height y; holes in hull metres [x0, z0, x1, z1]
    deck(y, z0, z1, holes, hex, keep) {
      let B = 0; for (let z = z0; z <= z1; z += 0.5) B = Math.max(B, this.hb(z, y)); holes = (holes || []).map((q) => [q[1] - z0, q[0] + B, q[3] - z0, q[2] + B]);
      return this.sheet([-B, y, z0], [0, 0, 1], [1, 0, 0], z1 - z0, B * 2, holes, hex || 0x7a6b58, 0.07, (u, v) => { const x = v - B, z = z0 + u; return Math.abs(x) < this.hb(z, y - 0.02) + 0.1 && (!keep || keep(x, z)); });
    }
    // a bulkhead across the hull at z; holes [x0, y0, x1, y1]
    bulkhead(z, y0, y1, holes, hex, keep) {
      const B = this.hb(z, y1) + 0.01; holes = (holes || []).map((q) => [q[0] + B, q[1] - y0, q[2] + B, q[3] - y0]);
      return this.sheet([-B, y0, z], [1, 0, 0], [0, 1, 0], B * 2, y1 - y0, holes, hex || 0x776a59, 0.06, (u, v) => Math.abs(u - B) < this.hb(z, y0 + v) + 0.12 && (!keep || keep(u - B, y0 + v)));
    }
    // a wall from (ax, az) to (bx, bz); holes [along0, up0, along1, up1]
    wall(ax, az, bx, bz, y0, h, holes, hex, th) { const l = Math.hypot(bx - ax, bz - az); return this.sheet([ax, y0, az], [(bx - ax) / l, 0, (bz - az) / l], [0, 1, 0], l, h, holes, hex || 0x8b8374, th || 0.06); }
    floor(x0, z0, x1, z1, y, holes, hex) { return this.sheet([x0, y, z0], [0, 0, 1], [1, 0, 0], z1 - z0, x1 - x0, (holes || []).map((q) => [q[1] - z0, q[0] - x0, q[3] - z0, q[2] - x0]), hex || 0x7a6b58, 0.06); }
    /* a deckhouse: x0..x1, z0..z1, floor y, height h. fore/aft/port/star: holes in
       that wall, along then up. roof: holes, or false for none. */
    house(o) {
      const { x0, x1, z0, z1, y, h } = o, c = o.hex || 0xb9b3a2; this.room(x0, y, z0, x1, y + h, z1);
      const mark = (ax, az, bx, bz, L) => { for (const q of L || []) { const l = Math.hypot(bx - ax, bz - az), u = (q[0] + q[2]) / 2 / l; this.hole(lerp(ax, bx, u), y + (q[1] + q[3]) / 2, lerp(az, bz, u), 0.45 + 0.4 * c01((q[2] - q[0]) * (q[3] - q[1]) / 1.6)); } };
      mark(x0, z0, x1, z0, o.aft); mark(x0, z1, x1, z1, o.fore); mark(x1, z0, x1, z1, o.port); mark(x0, z0, x0, z1, o.star); if (o.roof) for (const q of o.roof) this.hole((q[0] + q[2]) / 2, y + h, (q[1] + q[3]) / 2, 0.8);
      if (o.aft !== false) this.wall(x0, z0, x1, z0, y, h, o.aft, c); if (o.fore !== false) this.wall(x0, z1, x1, z1, y, h, o.fore, c); if (o.port !== false) this.wall(x1, z0, x1, z1, y, h, o.port, c); if (o.star !== false) this.wall(x0, z0, x0, z1, y, h, o.star, c);
      if (o.roof !== false) this.floor(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, y + h, o.roof, o.roofHex || c);
      return this;
    }
    rails(pts, h, gap, hex) { // a guard rail along the edge, stanchions bent, some gone
      const m = this.m; h = h || 1; m.occ = 1;
      for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / (gap || 1.3))); let last = null; for (let k = 0; k <= n; k++) { const t = k / n, p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; if (this.rnd() < 0.22) { last = null; continue; } const q = [p[0] + (this.rnd() - 0.5) * 0.35, p[1] + h * (0.82 + this.rnd() * 0.2), p[2] + (this.rnd() - 0.5) * 0.35]; m.cyl(p, q, 0.022, 0.022, 5, hex || 0x9a9484, false); if (last) { m.cyl(last, q, 0.02, 0.02, 5, hex || 0x9a9484, false); if (this.rnd() < 0.7) m.cyl([(last[0] * 0.5 + lastF[0] * 0.5), (last[1] + lastF[1]) / 2, (last[2] + lastF[2]) / 2], [(q[0] + p[0]) / 2, (q[1] + p[1]) / 2, (q[2] + p[2]) / 2], 0.012, 0.012, 4, 0x8a8474, false); } last = q; var lastF = p; } }
    }
    // her name, as much of it as the paint has kept
    name(text, x, y, z, ry, w, h, hex, rx, rz) {
      const c = document.createElement("canvas"); c.width = 512; c.height = 96; const g = c.getContext("2d"); g.font = "700 62px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = hex || "#d9d2be"; g.fillText(text, 256, 50, 500);
      g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 260; i++) { g.globalAlpha = 0.25 + this.rnd() * 0.6; g.beginPath(); g.arc(this.rnd() * 512, this.rnd() * 96, 1 + this.rnd() * this.rnd() * 11, 0, 7); g.fill(); }
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0, "YXZ"); this.root.add(m); return this;
    }
    ladder(x, y0, y1, z, ry, hex) { this.P.ladder(x, y0, z, ry, y1 - y0, hex); }
    // things that hang by a rusted edge: {w,h,d,x,y,z, hinge:[x,y,z], axis:[..], turn, hex}
    hang(o) { this.loose.push(o); return o; }
    load(o) { o.wreck = this; this.loads.push(o); return o; }
    gate(o) { o.wreck = this; this.gates.push(o); return o; }
    net(o) { this.nets.push(o); return o; }
    W(x, y, z, out) { return (out || new V3()).set(x, y, z).applyMatrix4(this.root.matrixWorld); }
    L(p, out) { return (out || new V3()).copy(p).applyMatrix4(this._inv || (this._inv = this.root.matrixWorld.clone().invert())); }
    inside(p) { const q = this.L(p, _p); for (const r of this.rooms) if (q.x > r[0] && q.x < r[3] && q.y > r[1] && q.y < r[4] && q.z > r[2] && q.z < r[5]) return true; return false; }
    toSolid(s) { const q = _q.copy(this.root.quaternion).multiply(s.q), a = _p.set(1, 0, 0).applyQuaternion(q).toArray(), b = _p.set(0, 1, 0).applyQuaternion(q).toArray(), c = _p.set(0, 0, 1).applyQuaternion(q).toArray(), w = this.W(s.p[0], s.p[1], s.p[2], _p); return { x: w.x, y: w.y, z: w.z, a, b, c, h: s.h, w: this, soft: s.soft }; }
    done() {
      const m = this.m, r = this.rnd;
      m.age(this.up, this.o.age || {});
      // what has moved in: sponges, cup corals and tube worms on every open face
      const K = Math.min(this.skin.length, this.o.growth || 90), col = [0x8d5140, 0xa27848, 0x7a5f6c, 0x71794f, 0xaa9a72, 0x54685f];
      for (let i = 0; i < K; i++) { const s = this.skin[(r() * this.skin.length) | 0], k = 0.05 + r() * r() * 0.24, n = 1 + ((r() * 3) | 0); for (let e = 0; e < n; e++) m.lump(s[0] + s[3] * k * 0.4 + (r() - 0.5) * k * 2, s[1] + s[4] * k * 0.4 + (r() - 0.5) * k, s[2] + s[5] * k * 0.4 + (r() - 0.5) * k * 2, k, k * (0.6 + r()), k, col[(r() * 6) | 0], i * 13 + e, k > 0.25 ? 1 : 0); }
      const mesh = m.mesh(CBZ.waterCausticMaterial(DW.mat.steel)); this.mesh = mesh; this.root.add(mesh); this.m = null; this.skin = null;
      for (const s of this.sol) DW.addSolid(this.toSolid(s)); this.sol = null;
      this.root.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); }); scene.add(this.root); this.root.updateMatrixWorld(true); this.r = this.site.len * 0.6 + 6;
      DW.wrecks.push(this); return this;
    }
  }
  DW.Wreck = Wreck; DW.wrecks = [];
  DW.wreckAt = function (p) { for (const w of DW.wrecks) { const dx = p.x - w.root.position.x, dz = p.z - w.root.position.z; if (dx * dx + dz * dz < w.r * w.r) return w; } return null; };
  DW.inside = function (p) { for (const w of DW.wrecks) { const dx = p.x - w.root.position.x, dz = p.z - w.root.position.z; if (dx * dx + dz * dz < w.r * w.r && w.inside(p)) return w; } return null; };
  const _sh = new V3(); DW.shelter = (x, y, z) => (DW.inside(_sh.set(x, y, z)) ? 0.95 : 0);

  /* ---- WHAT SHIPS ARE FULL OF ------------------------------------------------
     each drawn at its own origin (floor, turned by ry); s = solid for the big ones */
  const box = (w, m, W, H, D, x, y, z, hex, rx, ry, rz) => { m.box(W, H, D, x, y, z, hex, rx, ry, rz); };
  const sld = (w, m, W, H, D, x, y, z) => { const p = new V3(x, y, z).applyMatrix4(m.m), q = new THREE.Quaternion().setFromRotationMatrix(m.m); w.sol.push({ p: p.toArray(), q, h: [W / 2, H / 2, D / 2] }); };
  const PROPS = {
    bunk(w, m, tiers) { for (let i = 0; i < (tiers || 2); i++) { const y = 0.42 + i * 0.92; box(w, m, 0.78, 0.05, 1.92, 0, y, 0, 0x6d5a45); box(w, m, 0.70, 0.13, 1.84, 0, y + 0.09, 0, 0x8d8672, 0, 0, 0.03); box(w, m, 0.04, 0.22, 1.92, 0.38, y + 0.06, 0, 0x7a6248); box(w, m, 0.5, 0.11, 0.34, -0.02, y + 0.2, 0.72, 0xa39c86, 0.1, 0.2, 0); sld(w, m, 0.8, 0.24, 1.94, 0, y + 0.03, 0); } for (const z of [-0.95, 0.95]) for (const x of [-0.37, 0.37]) m.cyl([x, 0, z], [x, 0.42 + ((tiers || 2) - 0.45) * 0.92 + 0.3, z], 0.025, 0.025, 6, 0x5f5145); },
    table(w, m, L, D) { L = L || 1.5; D = D || 0.8; box(w, m, L, 0.05, D, 0, 0.74, 0, 0x7c5a3a); for (const x of [-1, 1]) m.cyl([x * (L / 2 - 0.2), 0, 0], [x * (L / 2 - 0.2), 0.74, 0], 0.05, 0.05, 6, 0x5a4a3c); sld(w, m, L, 0.76, D, 0, 0.38, 0); },
    chair(w, m, tip) { const o = m.m; if (tip) m.m = o.clone().multiply(new THREE.Matrix4().makeRotationZ(1.45)); box(w, m, 0.44, 0.05, 0.42, 0, 0.45, 0, 0x6f4e33); box(w, m, 0.42, 0.5, 0.04, 0, 0.72, -0.2, 0x6f4e33, -0.12); for (const x of [-0.18, 0.18]) for (const z of [-0.17, 0.17]) m.cyl([x, 0, z], [x, 0.45, z], 0.018, 0.018, 5, 0x5a3f2a); m.m = o; },
    locker(w, m, open) { box(w, m, 0.42, 1.8, 0.04, 0, 0.9, -0.22, 0x6e7468); for (const x of [-0.2, 0.2]) box(w, m, 0.03, 1.8, 0.46, x, 0.9, 0, 0x6e7468); box(w, m, 0.42, 0.03, 0.46, 0, 1.8, 0, 0x6e7468); box(w, m, 0.42, 0.03, 0.46, 0, 1.4, 0, 0x5e6458); if (open) box(w, m, 0.40, 1.74, 0.025, 0.36, 0.9, 0.38, 0x767c6e, 0, -1.1, 0); else box(w, m, 0.40, 1.74, 0.03, 0, 0.9, 0.23, 0x767c6e); sld(w, m, 0.44, 1.82, 0.48, 0, 0.91, 0); },
    stove(w, m) { box(w, m, 0.9, 0.85, 0.62, 0, 0.43, 0, 0x3a3634); for (const x of [-0.22, 0.22]) m.cyl([x, 0.86, 0], [x, 0.88, 0], 0.12, 0.12, 10, 0x201e1c); box(w, m, 0.4, 0.3, 0.02, 0.1, 0.4, 0.32, 0x4a4542); m.cyl([-0.3, 0.86, 0.02], [-0.3, 1.08, 0.02], 0.13, 0.13, 10, 0x8a8a84); sld(w, m, 0.9, 0.88, 0.62, 0, 0.44, 0); },
    crate(w, m, s, open) { s = s || 0.8; const h = s * 0.7, c = 0x7b6243; box(w, m, s, 0.04, s, 0, 0.02, 0, c); for (const x of [-1, 1]) { box(w, m, 0.04, h, s, x * s / 2, h / 2, 0, c); box(w, m, s, h, 0.04, 0, h / 2, x * s / 2, c); for (const z of [-1, 1]) box(w, m, 0.07, h + 0.03, 0.07, x * s / 2, h / 2, z * s / 2, 0x5f4a32); } if (!open) box(w, m, s, 0.04, s, 0, h, 0, c); else box(w, m, s, 0.04, s, s * 0.7, h * 0.35, 0, c, 0, 0, -1.0); sld(w, m, s, h, s, 0, h / 2, 0); },
    drum(w, m, lie) { const a = lie ? [-0.43, 0.29, 0] : [0, 0, 0], b = lie ? [0.43, 0.29, 0] : [0, 0.87, 0]; m.cyl(a, b, 0.29, 0.29, 12, 0x4f6470); for (const t of [0.32, 0.66]) { const p = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), 0], d = lie ? [0.02, 0, 0] : [0, 0.02, 0]; m.cyl([p[0] - d[0], p[1] - d[1], 0], [p[0] + d[0], p[1] + d[1], 0], 0.305, 0.305, 12, 0x43565f); } sld(w, m, lie ? 0.86 : 0.5, lie ? 0.5 : 0.86, 0.5, 0, lie ? 0.28 : 0.43, 0); },
    // a pair of boots side by side: leather outlasts the man
    boots(w, m) { for (const x of [-0.075, 0.075]) { const r = x < 0 ? 0.1 : -0.16; box(w, m, 0.095, 0.09, 0.28, x, 0.045, 0.03, 0x2c2019, 0, r, 0); m.cyl([x, 0.05, -0.06], [x + r * 0.15, 0.27, -0.08], 0.055, 0.062, 8, 0x33261c); } },
    coat(w, m) { m.quad([-0.24, 1.5, 0.02], [0.24, 1.5, 0.02], [0.30, 0.45, 0.14], [-0.28, 0.4, 0.10], 0xa08a2e); m.quad([0.24, 1.48, 0.02], [0.33, 1.4, 0.03], [0.37, 0.85, 0.08], [0.27, 0.85, 0.09], 0x94802a); m.quad([-0.33, 1.4, 0.03], [-0.24, 1.48, 0.02], [-0.27, 0.85, 0.09], [-0.37, 0.85, 0.08], 0x94802a); m.lump(0, 1.6, 0.02, 0.10, 0.11, 0.06, 0x8c7928, 5, 1); },
    mug(w, m) { m.cyl([0, 0, 0], [0, 0.09, 0], 0.038, 0.04, 8, 0xd6d2c4); m.pipe([[0.04, 0.07, 0], [0.065, 0.05, 0], [0.04, 0.02, 0]], 0.007, 0xd6d2c4, 4); },
    bottle(w, m, lie) { const a = lie ? [0, 0.035, -0.12] : [0, 0, 0], d = lie ? [0, 0, 1] : [0, 1, 0], P = (t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]; m.cyl(P(0), P(0.17), 0.036, 0.036, 8, 0x35553a); m.cyl(P(0.17), P(0.21), 0.036, 0.014, 8, 0x35553a, false); m.cyl(P(0.21), P(0.28), 0.014, 0.014, 6, 0x35553a); },
    frame(w, m) { box(w, m, 0.24, 0.30, 0.02, 0, 0, 0, 0x5a4028); box(w, m, 0.18, 0.24, 0.022, 0, 0, 0.002, 0xb7b09a); },
    case_(w, m, hex) { box(w, m, 0.62, 0.42, 0.20, 0, 0.21, 0, hex || 0x5c3d27, 0, 0, 0.05); box(w, m, 0.64, 0.03, 0.21, 0, 0.26, 0, 0x3d2a1c, 0, 0, 0.05); m.pipe([[-0.08, 0.43, 0], [-0.06, 0.48, 0], [0.06, 0.48, 0], [0.08, 0.43, 0]], 0.012, 0x3d2a1c, 4); },
    doll(w, m) { m.lump(0, 0.05, 0.1, 0.05, 0.05, 0.05, 0xd8c8b4, 3, 1); box(w, m, 0.09, 0.05, 0.13, 0, 0.035, -0.02, 0x7d4552); for (const x of [-1, 1]) { m.cyl([x * 0.03, 0.03, -0.08], [x * 0.05, 0.02, -0.18], 0.014, 0.012, 5, 0xd8c8b4); m.cyl([x * 0.05, 0.04, 0.03], [x * 0.12, 0.02, 0.0], 0.012, 0.01, 5, 0xd8c8b4); } },
    engine(w, m, n) { n = n || 6; const L = n * 0.52 + 0.4; box(w, m, 1.0, 0.7, L, 0, 0.45, 0, 0x4e5a52); for (let i = 0; i < n; i++) { const z = -L / 2 + 0.45 + i * 0.52; box(w, m, 0.62, 0.62, 0.42, 0, 1.1, z, 0x5d6a5e); box(w, m, 0.5, 0.12, 0.36, 0, 1.47, z, 0x7b4c30); m.pipe([[0.3, 1.2, z], [0.5, 1.35, z], [0.5, 1.62, z]], 0.05, 0x7a5a42, 6); m.pipe([[-0.3, 1.3, z], [-0.46, 1.2, z], [-0.46, 0.8, z]], 0.018, 0x8a6a3a, 5); } m.cyl([0.5, 1.66, -L / 2 + 0.2], [0.5, 1.66, L / 2 - 0.1], 0.11, 0.11, 8, 0x6c5040); m.cyl([0, 0.55, L / 2], [0, 0.55, L / 2 + 0.16], 0.55, 0.55, 16, 0x5a554c); m.cyl([0, 0.5, -L / 2], [0, 0.42, -L / 2 - 2.0], 0.09, 0.09, 8, 0x8a8478); sld(w, m, 1.1, 1.6, L, 0, 0.8, 0); },
    boiler(w, m) { m.cyl([0, 1.1, -1.4], [0, 1.1, 1.4], 1.05, 1.05, 16, 0x5a4a40); for (const x of [-0.42, 0.42]) m.cyl([x, 0.75, 1.4], [x, 0.75, 1.46], 0.28, 0.28, 12, 0x2e2622); for (const z of [-0.9, 0, 0.9]) m.cyl([0, 1.1, z - 0.04], [0, 1.1, z + 0.04], 1.09, 1.09, 16, 0x4b3d34); sld(w, m, 1.9, 2.1, 2.8, 0, 1.08, 0); },
    winch(w, m, W) { W = W || 1.6; for (const x of [-1, 1]) { box(w, m, 0.10, 0.9, 0.9, x * W / 2, 0.45, 0, 0x55605e); m.cyl([x * W * 0.42 - 0.03, 0.62, 0], [x * W * 0.42 + 0.03, 0.62, 0], 0.46, 0.46, 14, 0x4c5654); m.cyl([x * W / 2, 0.62, 0], [x * (W / 2 + 0.34), 0.62, 0], 0.16, 0.13, 10, 0x6b6558); } m.cyl([-W * 0.42, 0.62, 0], [W * 0.42, 0.62, 0], 0.30, 0.30, 14, 0x8b7c5a); for (let i = 0; i < 9; i++) { const x = -W * 0.36 + i * W * 0.09; m.cyl([x - 0.018, 0.62, 0], [x + 0.018, 0.62, 0], 0.325, 0.325, 12, 0x6e6148); } sld(w, m, W + 0.5, 1.05, 0.9, 0, 0.52, 0); },
    wheel(w, m, r) { r = r || 0.42; const y = 1.02; m.cyl([0, 0, 0.1], [0, y, 0.05], 0.11, 0.07, 8, 0x6b5a3c); const P = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * 6.283; P.push([Math.cos(a) * r, y + Math.sin(a) * r, -0.05]); } m.pipe(P, 0.022, 0x7b5430, 6); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; m.cyl([0, y, -0.05], [Math.cos(a) * r * 1.28, y + Math.sin(a) * r * 1.28, -0.05], 0.013, 0.016, 5, 0x7b5430); } m.cyl([0, y, -0.1], [0, y, 0.02], 0.06, 0.06, 8, 0xa78a48); },
    ladder(w, m, h, hex) { for (const x of [-0.2, 0.2]) m.cyl([x, 0, 0], [x, h, 0], 0.024, 0.024, 6, hex || 0x6a5c4c); for (let y = 0.25; y < h; y += 0.3) m.cyl([-0.2, y, 0], [0.2, y, 0], 0.014, 0.014, 5, hex || 0x6a5c4c); },
    coil(w, m) { for (let k = 0; k < 3; k++) { const P = [], r = 0.30 - k * 0.03; for (let i = 0; i <= 12; i++) { const a = i / 12 * 6.283; P.push([Math.cos(a) * r, 0.05 + k * 0.07, Math.sin(a) * r]); } m.pipe(P, 0.035, 0x7a6a48, 5); } },
    shelf(w, m, L) { L = L || 1.4; for (let i = 0; i < 4; i++) box(w, m, L, 0.03, 0.30, 0, 0.35 + i * 0.42, 0, 0x6b573f); for (const x of [-1, 1]) box(w, m, 0.03, 1.7, 0.30, x * L / 2, 0.85, 0, 0x6b573f); for (let i = 0; i < 11; i++) { const t = w.rnd(), y = 0.365 + ((i % 4)) * 0.42; if (w.rnd() < 0.5) box(w, m, 0.05, 0.22, 0.17, (t - 0.5) * L * 0.85, y + 0.11, 0, [0x5a2f2a, 0x2f4436, 0x4a4030][i % 3], 0, 0, (w.rnd() - 0.5) * 0.5); else m.cyl([(t - 0.5) * L * 0.85, y, 0], [(t - 0.5) * L * 0.85, y + 0.12, 0], 0.045, 0.045, 7, 0x8f8a74); } sld(w, m, L, 1.7, 0.32, 0, 0.85, 0); },
    desk(w, m) { box(w, m, 1.3, 0.05, 0.7, 0, 0.75, 0, 0x5f4128); for (const x of [-0.45, 0.45]) box(w, m, 0.38, 0.72, 0.62, x, 0.36, 0, 0x553a24); for (let i = 0; i < 3; i++) box(w, m, 0.34, 0.2, 0.02, 0.45, 0.14 + i * 0.23, 0.32, 0x6a4a2e); sld(w, m, 1.3, 0.78, 0.7, 0, 0.39, 0); },
    piano(w, m) { box(w, m, 1.5, 0.34, 1.7, 0, 0.82, 0, 0x231a16, 0.05, 0, 0.10); box(w, m, 1.4, 0.05, 0.28, 0, 0.72, 0.95, 0xcfc8b4, 0, 0, 0.10); for (const p of [[-0.6, 0.7], [0.6, 0.7], [0, -0.7]]) m.cyl([p[0], 0, p[1]], [p[0], 0.68, p[1]], 0.06, 0.05, 6, 0x231a16); box(w, m, 1.4, 0.03, 1.5, -0.5, 1.45, -0.1, 0x2b201a, 0, 0, 0.75); sld(w, m, 1.5, 1.0, 1.7, 0, 0.5, 0); },
    stair(w, m, n, W, rise, run, hex) { for (let i = 0; i < n; i++) { box(w, m, W, 0.05, run + 0.03, 0, (i + 1) * rise, i * run, hex || 0x6b4c32); } const a = Math.atan2(n * rise, n * run), L = Math.hypot(n * rise, n * run); const p = new V3(0, n * rise / 2, n * run / 2 - run / 2).applyMatrix4(m.m), q = new THREE.Quaternion().setFromRotationMatrix(m.m).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-a, 0, 0))); w.sol.push({ p: p.toArray(), q, h: [W / 2, 0.06, L / 2] }); },
    lamp(w, m) { m.cyl([0, 0, 0], [0, -0.35, 0], 0.008, 0.008, 4, 0x7a6a40); m.cyl([0, -0.35, 0], [0, -0.52, 0], 0.05, 0.13, 8, 0x9a8448); },
    chandelier(w, m) { m.cyl([0, 0, 0], [0.25, -1.1, 0.1], 0.02, 0.02, 5, 0x8a7038); const c = [0.25, -1.1, 0.1]; for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + k, r = 0.62 - k * 0.25, y = c[1] - 0.05 + k * 0.28; m.pipe([[c[0], c[1] + 0.1, c[2]], [c[0] + Math.cos(a) * r * 0.6, y - 0.12, c[2] + Math.sin(a) * r * 0.6], [c[0] + Math.cos(a) * r, y + 0.05, c[2] + Math.sin(a) * r]], 0.014, 0xa88a44, 4); m.lump(c[0] + Math.cos(a) * r, y + 0.11, c[2] + Math.sin(a) * r, 0.05, 0.07, 0.05, 0xd9d6c8, i, 0); } },
    bath(w, m) { box(w, m, 0.7, 0.06, 1.6, 0, 0.14, 0, 0xc8c8bc); for (const x of [-1, 1]) box(w, m, 0.06, 0.5, 1.6, x * 0.35, 0.34, 0, 0xd2d2c6, 0, 0, x * -0.08); for (const z of [-1, 1]) box(w, m, 0.7, 0.5, 0.06, 0, 0.34, z * 0.8, 0xd2d2c6, z * 0.1); sld(w, m, 0.74, 0.55, 1.64, 0, 0.3, 0); },
    pipes(w, m, L, n) { for (let i = 0; i < (n || 4); i++) { const y = i * 0.13, r = 0.03 + (i % 3) * 0.018; m.cyl([0, y, -L / 2], [0, y + (i % 2) * 0.05, L / 2], r, r, 6, [0x7a5a3a, 0x6f675a, 0x8a5a34, 0x5d6660][i % 4]); } },
  };
});
