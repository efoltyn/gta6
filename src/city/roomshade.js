/* ============================================================
   city/roomshade.js: HOW LIGHT LIES IN A ROOM (CBZ.roomShade).

   city/fitout.js bakes a floor's lamps into the corners of what stands on it.
   A planner that also says where its ROOMS are (B.rooms) gets the whole of it,
   and still for nothing a frame:

     day    each window is an area of sky: it falls off across the floor, the
            wall it is in stays dim, a room without one is dim altogether
     lamp   the lamps' pools, brighter and warmer than the room round them;
            shown as the city's own light goes (uFitLit)
     where walls, floor and ceiling meet, and behind what stands against a
            wall, less of either arrives

   Two numbers and a warmth a corner, in one attribute (fitL: day, lamp,
   warmth, 0). A mesh without the attribute is lit as it always was: the
   attribute's default is (0, 0, 0, 1), and w = 1 says so.

   under() is the shadow a thing throws on the floor it stands on: one soft
   dark quad, all of a floor's in one draw.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.roomShade) return;

  // the light that reaches a point `d` from an inner corner, along the wall it is on
  const WIDE = 0.27, TIGHT = 0.17;
  function corner(d, H) { if (d < 0) d = 0; return (1 - WIDE * (1 - d / Math.sqrt(d * d + H * H))) * (1 - TIGHT * Math.exp(-d / 0.085)); }
  function inGap(g, a) { if (g) for (let i = 0; i < g.length; i++) if (a > g[i][0] && a < g[i][1]) return true; return false; }

  /* rooms: [{ x0, x1, z0, z1, y0, y1, gaps?: { x0: [[z, z]], ... } }] building-local; a side with a gap is open there.
     windows: B.windows(). Returns shade(pos, nor, fit, from, to, bins, BIN). */
  function begin(rooms, windows) {
    const RS = rooms.map(function (r) {
      const area = Math.max(1, (r.x1 - r.x0) * (r.z1 - r.z0)), W = [];
      for (const w of windows || []) {
        const inX = w.x > r.x0 - 0.7 && w.x < r.x1 + 0.7, inZ = w.z > r.z0 - 0.7 && w.z < r.z1 + 0.7; if (!inX || !inZ) continue;
        let nx = 0, nz = 0;
        if (w.axis === "x") { if (w.x < r.x0 - 0.05 || w.x > r.x1 + 0.05) continue; nz = Math.abs(w.z - r.z0) < Math.abs(w.z - r.z1) ? 1 : -1; if (Math.min(Math.abs(w.z - r.z0), Math.abs(w.z - r.z1)) > 0.7) continue; }
        else { if (w.z < r.z0 - 0.05 || w.z > r.z1 + 0.05) continue; nx = Math.abs(w.x - r.x0) < Math.abs(w.x - r.x1) ? 1 : -1; if (Math.min(Math.abs(w.x - r.x0), Math.abs(w.x - r.x1)) > 0.7) continue; }
        W.push({ x: w.x, y: w.y, z: w.z, nx: nx, nz: nz, a: 4 * w.hw * w.hh });
      }
      const sky = W.reduce(function (m, w) { return m + w.a; }, 0) / area;
      return { r: r, W: W, amb: r.amb != null ? r.amb : 0.36 + Math.min(0.24, sky * 1.15) };
    });
    let last = RS[0];
    const has = function (R, x, y, z, e) { const r = R.r; return x > r.x0 - e && x < r.x1 + e && z > r.z0 - e && z < r.z1 + e && y > r.y0 - 0.3 && y < r.y1 + 0.3; };
    const find = function (x, y, z) {
      if (last && has(last, x, y, z, 0.001)) return last;
      for (const R of RS) if (has(R, x, y, z, 0.001)) return (last = R);
      // (in a wall's thickness, a window's reveal: the nearest room)
      let best = null, bd = 0.6;
      for (const R of RS) { const r = R.r; if (y < r.y0 - 0.3 || y > r.y1 + 0.3) continue; const d = Math.max(r.x0 - x, x - r.x1, r.z0 - z, z - r.z1); if (d < bd) { bd = d; best = R; } }
      return best;
    };
    return function (pos, nor, fit, from, to, bins, BIN) {
      for (let v = from; v < to; v++) {
        const i = v * 3, x = pos[i], y = pos[i + 1], z = pos[i + 2], nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
        // (asked a hand's breadth off the surface, so that a wall's own skin is in its own room)
        const R = find(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06); let day = 0.62, ao = 1;
        if (R) {
          const r = R.r, G = r.gaps; day = R.amb;
          for (let k = 0; k < R.W.length; k++) {
            const w = R.W[k], dx = w.x - x, dy = w.y - y, dz = w.z - z, q = dx * dx + dy * dy + dz * dz, d = Math.sqrt(q) + 1e-4;
            const cw = -(dx * w.nx + dz * w.nz) / d; if (cw <= 0) continue;
            const cn = (dx * nx + dy * ny + dz * nz) / d;
            day += 2.3 * w.a * cw * (cn > 0 ? 0.16 + 0.84 * cn : 0.16 * (1 + cn)) / (3.14159 * q + w.a);
          }
          const H = r.y1 - r.y0;
          // each wall: along it the corner's shade; a back turned to it, close to, sees nothing else
          for (let k = 0; k < 4; k++) {
            const dw = k === 0 ? x - r.x0 : k === 1 ? r.x1 - x : k === 2 ? z - r.z0 : r.z1 - z; if (dw > 3) continue;
            const n = k === 0 ? nx : k === 1 ? -nx : k === 2 ? nz : -nz; if (n > 0.7) continue;
            if (G && inGap(k === 0 ? G.x0 : k === 1 ? G.x1 : k === 2 ? G.z0 : G.z1, k < 2 ? z : x)) continue;
            if (n < -0.7) ao *= 0.5 + 0.5 * Math.min(1, Math.max(0, dw) / 0.7); else ao *= corner(dw, H);
          }
          if (ny < 0.7) { const f = y - r.y0; if (ny < -0.7) ao *= f < 0.9 ? 0.45 + 0.55 * Math.max(0, f) / 0.9 : 1; else ao *= corner(f, 1.6); }
          if (ny > -0.7) { const c = r.y1 - y; if (ny < 0.7) ao *= corner(c, 1.6); }
        }
        let lr = 0, lg = 0, lb = 0; const L = bins.get(Math.floor(x / BIN) * 65536 + Math.floor(z / BIN));
        if (L) for (let l = 0; l < L.length; l++) {
          const q = L[l], c = q.rect; if (c && (x < c.x0 - 0.25 || x > c.x1 + 0.25 || z < c.z0 - 0.25 || z > c.z1 + 0.25)) continue;
          const dx = q.x - x, dy = q.y - y, dz = q.z - z, s = dx * dx + dy * dy + dz * dz; if (s >= q.r2) continue;
          const d = Math.sqrt(s) + 1e-4, f = 1 - d / q.r, lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / d) * 0.74 + 0.26, e = q.i * f * f * lam * 1.75;
          lr += e * q.c[0]; lg += e * q.c[1]; lb += e * q.c[2];
        }
        const lamp = (0.3 + (lr + lg + lb) / 3) * ao, warm = lr > lb && lr > 0.001 ? Math.min(1, (lr - lb) / lr * (0.6 + 0.7 * Math.min(1, lr))) : 0.25;
        day *= ao; if (ny < -0.7) day *= 1.45;                  // (what looks down sees the lit floor: the street's light model has it nearly black)
        const o = v * 4;
        fit[o] = Math.min(255, day * 127.5) | 0; fit[o + 1] = Math.min(255, lamp * 127.5) | 0; fit[o + 2] = (warm * 255) | 0; fit[o + 3] = 0;
      }
    };
  }

  // ---- the shadow under a thing ------------------------------------------------
  const F = function (t) { t = Math.max(0, Math.min(1, t)); return (1 - t) * (1 - t) * (1 + 2 * t); };
  let made = false;
  function mat() {
    if (made) return true;
    const T = window.THREE; if (!T || !CBZ.fitoutMat || typeof document === "undefined") return false;
    const n = 32, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"), D = x.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) D.data[(j * n + i) * 4 + 3] = Math.round(150 * F(i / (n - 1)) * F(1 - j / (n - 1)));
    x.putImageData(D, 0, 0);
    const t = new T.CanvasTexture(c); t.minFilter = T.LinearFilter; t.generateMipmaps = false;
    const m = new T.MeshBasicMaterial({ color: 0x0a0806, map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    m.name = "fitout:shade"; m._shared = true; m.userData.order = 1;
    CBZ.fitoutMat("shade", m); return (made = true);
  }
  // where on the falloff the shadow is `k` strong (0..1)
  function at(k) { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (F(m) > k) a = m; else b = m; } return a; }
  /* w along the thing's own x, d along its front (yaw), centre (x, z) building-local. o: k how dark, y the floor, out / in how far
     the edge is soft past and under it; o.wall: { nx, nz } laid up a wall (then z is up: d its height, o.y its middle). */
  function under(B, x, z, w, d, yaw, o) {
    if (!mat() || !B.bucket) return;
    o = o || {};
    const bk = B.bucket("shade"), k = at(Math.sqrt(Math.min(1, o.k == null ? 0.85 : o.k))), out = o.out == null ? 0.1 : o.out, inn = Math.min(o.in == null ? 0.12 : o.in, w * 0.45, d * 0.45);
    const y = o.y != null ? o.y : B.fy + 0.021, c = Math.cos(yaw || 0), s = Math.sin(yaw || 0);
    const X = [-w / 2 - out, -w / 2 + inn, w / 2 - inn, w / 2 + out], Z = [-d / 2 - out, -d / 2 + inn, d / 2 - inn, d / 2 + out], U = [1, k, k, 1];
    B.later.push(function () {
      const b = bk.pos.length / 3;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        if (o.wall) { bk.pos.push(x + X[i] * -o.wall.nz, y + Z[j], z + X[i] * o.wall.nx); bk.nor.push(o.wall.nx, 0, o.wall.nz); }
        else { bk.pos.push(x + X[i] * c + Z[j] * s, y, z - X[i] * s + Z[j] * c); bk.nor.push(0, 1, 0); }
        bk.col.push(1, 1, 1); bk.uv.push(U[i], U[j]);
      }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const p = b + j * 4 + i; bk.idx.push(p, p + 4, p + 5, p, p + 5, p + 1); }
    });
  }
  // how dark each kit piece stands on its floor (a thing on legs lets light under it)
  const DARK = { sofa: 0.95, bed: 0.95, armchair: 0.95, credenza: 1, wardrobe: 1, counter: 1, shelf: 1, locker: 1, desk: 0.6, bossDesk: 0.8, table: 0.42, coffee: 0.6, planter: 0.8, lamp: 0.55, bench: 0.6, lounger: 0.6 };
  function piece(B, name, x, z, yaw, r) { const k = DARK[name]; if (k && r && !r.loose) under(B, x, z, r.w, r.d, yaw, { k: k }); }

  CBZ.roomShade = { begin: begin, under: under, piece: piece, mat: mat };
})();
