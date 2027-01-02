/* ============================================================
   city/buses.js: THE BUS MAKER. One shell for everything that carries a
   roomful of people on wheels: the city's own low-floor bus here, and the
   coach between the towns (frontier/coach_body.js hands it a table).

   The body is ONE skin: a plan with round corners, pulled up past the belt,
   leaned back over the windscreen and rolled into the roof. Every panel,
   pane, gasket, stripe and lamp is a patch of that skin, so nothing stands
   off it and nothing has to be bent to fit.

     CBZ.busKit.build(S)          a body from a table (S, below), nose at +z
     CBZ.busKit.lamp(n)           how bright it is inside, 0..1, all of them
     CBZ.busKit.model             the city bus as cityMakeCar orders it
     CBZ.carStyleBuilders.citybus

   A PLACE ON THE SKIN is (t, y): t in metres round the body from the middle
   of the nose, + along the left flank (+x), - along the right (the kerb's,
   where the doors are). T(z, s) is the t of a point on a flank.

   Everything of one material is one mesh. What is inside (floor, seats,
   poles, the driver's place) is one mesh with its colours on the corners and
   is never taken away: it is seen through the glass from the pavement.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI, H = PI / 2, sin = Math.sin, cos = Math.cos, min = Math.min, max = Math.max, abs = Math.abs;
  const phone = !!CBZ.isMobileDevice || CBZ.deviceClass === "phone";
  const LAMP = 0x1000000;                                          // (a colour with this bit is a lamp's: brighter than any paint)
  const lerp = (a, b, k) => a + (b - a) * k, clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  /* THE ROOM'S OWN MATERIAL: colours on the corners, and at night each part
     shines a little in its own colour, as a lit room does (emissive x corner). */
  let _room = null;
  function roomMat() {
    if (_room) return _room;
    const m = _room = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, emissive: 0xffe9c4, emissiveIntensity: 0 });
    m.onBeforeCompile = function (sh) { sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;"); };
    m.customProgramCacheKey = function () { return "cbzBusRoom"; };
    m.name = "bus-room"; m._shared = true;
    return m;
  }
  function lamp(n) { const k = 0.5 * clamp(n), m = roomMat(); if (abs(m.emissiveIntensity - k) > 0.004) m.emissiveIntensity = k; }

  /* THE WORDS are cells of the city's one sign sheet (world/street_furniture.js):
     lit from behind (the board over the screen) or painted on (a flank). */
  const wordMats = {};
  function wordMat(lit) {
    const DK = CBZ.detailKit, k = lit ? "lit" : "flat";
    if (wordMats[k]) return wordMats[k];
    if (typeof document === "undefined" || !DK || !DK.signAtlas || !DK.busWordUV) return null;
    const map = DK.signAtlas(), m = lit ? new THREE.MeshBasicMaterial({ map: map }) : new THREE.MeshLambertMaterial({ map: map });
    m.name = "bus-word-" + k; m._shared = true;
    return (wordMats[k] = m);
  }

  // ---- the pen: triangles by material
  function Pen(floorY) {
    const bins = new Map();
    const bin = (m, key) => { const k = key || m; let b = bins.get(k); if (!b) bins.set(k, b = { m: m, p: [], n: [], c: m === _room ? [] : null, u: null, key: key || null }); return b; };
    function vert(b, p, n, c, u) {
      b.p.push(p[0], p[1], p[2]); b.n.push(n[0], n[1], n[2]);
      if (b.c) { const s = c & LAMP ? 2.3 : 0.62 + 0.38 * clamp((p[1] - floorY) / 1.3) + 0.10 * n[1]; b.c.push((c >> 16 & 255) / 255 * s, (c >> 8 & 255) / 255 * s, (c & 255) / 255 * s); }
      if (u) (b.u || (b.u = [])).push(u[0], u[1]);
    }
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    function tri(b, a, c, d, na, nc, nd, col, ua, uc, ud) {
      const f = cross(sub(c, a), sub(d, a)); if (Math.hypot(f[0], f[1], f[2]) < 1e-7) return;
      vert(b, a, na, col, ua); vert(b, c, nc, col, uc); vert(b, d, nd, col, ud);
    }
    function quad(m, a, b, c, d, col) { const n = unit(cross(sub(b, a), sub(d, a))), B = bin(m); tri(B, a, b, c, n, n, n, col); tri(B, a, c, d, n, n, n, col); }
    /* a sheet fn(u, v) over the values U x V; u x v is its outside. The light
       is the surface's own, asked beside each corner. o: flip, c, key, uv */
    function surf(m, U, V, fn, o) {
      o = o || {};
      const B = bin(m, o.key), P = [], N = [], sg = o.flip ? -1 : 1, du = (o.du || 0.004), dv = (o.dv || 0.004);
      for (const v of V) for (const u of U) {
        P.push(fn(u, v));
        const n = unit(cross(sub(fn(u + du, v), fn(u - du, v)), sub(fn(u, v + dv), fn(u, v - dv)))); N.push([n[0] * sg, n[1] * sg, n[2] * sg]);
      }
      const W = U.length, uv = o.uv ? (i, j) => o.uv(i / (W - 1), j / (V.length - 1)) : () => null;
      for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < W; i++) {
        const a = j * W + i, b = a + 1, c = b + W, d = a + W, ua = uv(i, j), ub = uv(i + 1, j), uc = uv(i + 1, j + 1), ud = uv(i, j + 1);
        if (o.flip) { tri(B, P[a], P[c], P[b], N[a], N[c], N[b], o.c, ua, uc, ub); tri(B, P[a], P[d], P[c], N[a], N[d], N[c], o.c, ua, ud, uc); }
        else { tri(B, P[a], P[b], P[c], N[a], N[b], N[c], o.c, ua, ub, uc); tri(B, P[a], P[c], P[d], N[a], N[c], N[d], o.c, ua, uc, ud); }
      }
    }
    // a box; skip: the faces nobody sees, of "xXyYzZ" (small the low side, big the high)
    function box(m, x0, x1, y0, y1, z0, z1, col, skip) {
      let t; if (x0 > x1) { t = x0; x0 = x1; x1 = t; } if (z0 > z1) { t = z0; z0 = z1; z1 = t; } skip = skip || "";
      const has = (k) => skip.indexOf(k) < 0;
      if (has("X")) quad(m, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
      if (has("x")) quad(m, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
      if (has("Z")) quad(m, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
      if (has("z")) quad(m, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
      if (has("Y")) quad(m, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col);
      if (has("y")) quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
    }
    // any ready shape, set down through a matrix
    const _v = new THREE.Vector3(), _n = new THREE.Matrix3();
    function geo(m, g, mx, col) {
      const B = bin(m), p = g.attributes.position, n = g.attributes.normal, ix = g.index, N = ix ? ix.count : p.count; _n.getNormalMatrix(mx);
      for (let i = 0; i < N; i++) { const k = ix ? ix.getX(i) : i, a = _v.fromBufferAttribute(p, k).applyMatrix4(mx).toArray(); vert(B, a, _v.fromBufferAttribute(n, k).applyMatrix3(_n).normalize().toArray(), col); }
    }
    // a box with its edges rounded; a phone's is a plain one
    const _m = new THREE.Matrix4();
    function rbox(m, x0, x1, y0, y1, z0, z1, r, col, skip) {
      if (phone) return box(m, x0, x1, y0, y1, z0, z1, col, skip);
      geo(m, CBZ.cityCarKit.rboxGeo(abs(x1 - x0), y1 - y0, abs(z1 - z0), r), _m.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), col);
    }
    // a round bar through points
    function rod(m, pts, r, col, sides) {
      sides = phone ? 3 : sides || 7; const B = bin(m), rings = [];
      pts.forEach(function (p, i) {
        const d = unit(sub(pts[min(i + 1, pts.length - 1)], pts[max(0, i - 1)])), a = unit(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), R = [];
        for (let k = 0; k <= sides; k++) { const w = k / sides * 2 * PI, n = [a[0] * cos(w) + b[0] * sin(w), a[1] * cos(w) + b[1] * sin(w), a[2] * cos(w) + b[2] * sin(w)]; R.push([[p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n]); }
        rings.push(R);
      });
      for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) { const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k]; tri(B, a[0], b[0], c[0], a[1], b[1], c[1], col); tri(B, a[0], c[0], d[0], a[1], c[1], d[1], col); }
    }
    function done(root) {
      for (const b of bins.values()) {
        if (!b.p.length) continue;
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(b.n, 3));
        if (b.c) g.setAttribute("color", new THREE.Float32BufferAttribute(b.c, 3)); if (b.u) g.setAttribute("uv", new THREE.Float32BufferAttribute(b.u, 2));
        g._shared = true; const o = new THREE.Mesh(g, b.m); o.castShadow = false; if (b.key && /^word/.test(b.key)) { o.raycast = CBZ.noRay; Object.assign(o.userData, { decal: true, noHit: true, goreDecal: true }); }
        root.add(o);
      }
    }
    return { bins: bins, quad: quad, surf: surf, box: box, rbox: rbox, rod: rod, geo: geo, done: done };
  }

  /* THE SKIN of a table: P(t, y, o) is a place on it, o metres proud.
     L hw   length, half width          rF rB  the corners' radii, nose and tail
     y0 top the skirt's foot, the roof  yr     where the flank rolls into the roof
     lean   how far the top of the nose stands back of its foot                    */
  function skin(S) {
    const BF = S.bow || 0.09, BB = 0.03, zB = S.L / 2 - BF - S.rF, zA = -S.L / 2 + BB + S.rB, fh = S.hw - S.rF, rh = S.hw - S.rB, cF = S.rF * H, cB = S.rB * H;
    const a1 = fh, a2 = a1 + cF, a3 = a2 + zB - zA, a4 = a3 + cB, a5 = a4 + rh;
    const wide = (y) => S.hw - 0.045 * clamp((y - S.belt) / (S.top - S.belt)) - 0.03 * Math.pow(clamp((S.y0 + 0.22 - y) / 0.22), 2);
    const nose = (y) => S.L / 2 - BF - S.lean * Math.pow(clamp((y - S.y0 - 0.45) / (S.top - S.y0 - 0.45)), 1.5) - 0.05 * Math.pow(clamp((S.y0 + 0.3 - y) / 0.3), 2);
    const tail = (y) => -S.L / 2 + BB + 0.07 * clamp((y - S.belt) / (S.top - S.belt));
    function P(t, y, o) {
      let s = t < 0 ? -1 : 1, a = abs(t); if (a > a5) { a = 2 * a5 - a; s = -s; } o = o || 0;
      const w = wide(y); let x, z, nx, nz;
      if (a <= a1) { const k = a / a1; x = k * (w - S.rF); z = nose(y) + BF * (1 - k * k); nx = 2 * BF * k / a1; nz = 1; }
      else if (a <= a2) { const h = (a - a1) / S.rF, r = nose(y) - zB; x = w - S.rF + S.rF * sin(h); z = zB + r * cos(h); nx = sin(h) / S.rF; nz = cos(h) / max(0.05, r); }
      else if (a <= a3) { x = w; z = zB - (a - a2); nx = 1; nz = 0; }
      else if (a <= a4) { const h = (a - a3) / S.rB; x = w - S.rB + S.rB * cos(h); z = zA - (zA - tail(y)) * sin(h); nx = cos(h); nz = -sin(h); }
      else { const k = 1 - (a - a4) / rh; x = k * (w - S.rB); z = tail(y) - BB * (1 - k * k); nx = 2 * BB * k / rh; nz = -1; }
      const l = Math.hypot(nx, nz) || 1; return [s * (x + nx / l * o), y, z + nz / l * o];
    }
    // the values of t worth a corner between two: each turn of the body, and one every so often on the flat
    const step = phone ? 2.6 : 0.62, turn = phone ? 2 : 6, marks = [];
    for (const s of [1, -1]) { for (let i = 0; i <= turn; i++) { marks.push(s * lerp(a1, a2, i / turn), s * lerp(a3, a4, i / turn)); } for (let i = 0; i < (phone ? 1 : 3); i++) marks.push(s * a1 * i / (phone ? 1 : 3)); marks.push(s * (a4 + a5) / 2); }
    marks.push(a5); for (const m of marks.slice()) if (abs(m) > a3) marks.push(m - Math.sign(m) * 2 * a5);
    function cuts(t0, t1, most) {
      const L = [t0, t1]; for (const m of marks) if (m > t0 + 0.03 && m < t1 - 0.03) L.push(m); L.sort((a, b) => a - b);
      const out = [L[0]]; for (let i = 1; i < L.length; i++) { const a = L[i - 1], b = L[i], n = Math.ceil((b - a) / (most || step) - 0.01); if (b - a < 1e-5) continue; for (let k = 1; k <= n; k++) out.push(lerp(a, b, k / n)); }
      return out;
    }
    return { P: P, cuts: cuts, T: (z, s) => s * (a2 + zB - z), corner: a1, flank: a2, back: a3, rear: a4, round: a5, zA: zA, zB: zB };
  }

  const TEAL = 0x1f6f78, YELLOW = 0xe3b021;
  /* THE BODY of either: the walls with their windows let in, the arches, the
     roof, the lamps, the wheels, the mirrors. What differs is in the table. */
  function build(S) { const it = buildSteps(S); let r; do r = it.next(); while (!r.done); return r.value; }
  function* buildSteps(S) {
    const K = CBZ.cityCarKit, root = new THREE.Group(), room = roomMat(), D = Pen(S.floor), F = skin(S), P = F.P, T = F.T, M = S.mats(K);
    const dark = K.roleMat("body-trim", "plastic", 0x14171c), glass = K.glassMat(), head = K.lightFrontMat(), tail = K.lightTailMat(), amber = K.sharedMat("semi-marker", 0xffb347, { emissive: 0xffa028, ei: 0.7 }), alu = K.sharedMat("emg-alu", 0x949ba2);
    const sides = (f) => { f(1); f(-1); }, two = (a, b) => (a < b ? [a, b] : [b, a]), axles = [S.zF].concat(S.zR);
    const Ra = S.Ra, foot = (t) => { for (const z of axles) { const d = abs(abs(t) - abs(T(z, 1))); if (d < Ra) { const y = S.R + Math.sqrt(Ra * Ra - d * d); if (y > S.y0) return y; } } return S.y0; };

    // a panel of the skin: between two t, from y0 (a number, or the foot over the wheels) to y1
    function panel(m, t0, t1, y0, y1, o) {
      o = o || {}; const f = typeof y0 === "function" ? y0 : null, off = o.off || 0; let U = F.cuts(t0, t1, o.most);
      if (f) { for (const z of axles) for (const s of [1, -1]) for (let i = 0, n = phone ? 8 : 18; i <= n; i++) { const t = T(z, s) - Ra * 0.9999 * cos(i / n * PI); if (t > t0 && t < t1) U.push(t); } U = U.sort((a, b) => a - b).filter((v, i, A) => !i || v - A[i - 1] > 1e-3); }
      const n = o.ny || (phone ? 1 : max(1, Math.ceil((y1 - (f ? S.y0 : y0)) / 0.5))), V = []; for (let i = 0; i <= n; i++) V.push(i / n);
      D.surf(m, U, V, (t, v) => { const a = f ? min(f(t), y1) : y0, y = a + (y1 - a) * v; return P(t, y, off); }, o);
    }
    /* a frame: its hole has round corners. Outside it is square to its cell
       (the posts between two windows are their two frames) or runs round the
       hole at one width (a gasket, a seam). */
    function frame(m, t0, t1, y0, y1, g, r, o) {
      o = o || {}; const nC = phone ? 2 : o.n || 4,         // (even: one of them is the cell's corner)
         I = [], E = [];
      const C = [[t1 - g - r, y1 - g - r, 0], [t0 + g + r, y1 - g - r, H], [t0 + g + r, y0 + g + r, PI], [t1 - g - r, y0 + g + r, PI + H]];
      for (const c of C) for (let k = 0; k <= nC; k++) { const a = c[2] + k / nC * H, x = cos(a), y = sin(a), q = o.width ? r + o.width : (r + g) / max(abs(x), abs(y)); I.push([c[0] + x * r, c[1] + y * r]); E.push([c[0] + x * q, c[1] + y * q]); }
      I.push(I[0]); E.push(E[0]);
      const i2 = [], e2 = []; for (let i = 0; i + 1 < I.length; i++) { const w = abs(I[i + 1][0] - I[i][0]), n = o.curved && w > 0.2 ? F.cuts(min(I[i][0], I[i + 1][0]), max(I[i][0], I[i + 1][0])).length - 1 : 1; for (let k = 0; k < n; k++) { const f = k / n; i2.push([lerp(I[i][0], I[i + 1][0], f), lerp(I[i][1], I[i + 1][1], f)]); e2.push([lerp(E[i][0], E[i + 1][0], f), lerp(E[i][1], E[i + 1][1], f)]); } }
      i2.push(i2[0]); e2.push(e2[0]); const N = i2.length, U = i2.map((_, i) => i), off = o.off || 0;
      const at = (L, u) => { const i = max(0, min(N - 2, Math.floor(u))), f = u - i; return [lerp(L[i][0], L[i + 1][0], f), lerp(L[i][1], L[i + 1][1], f)]; };
      // (light: the skin's, whatever way the ring runs there)
      D.surf(m, U, [0, 1], (u, v) => { const a = at(e2, u), b = at(i2, u); return P(lerp(b[0], a[0], v), lerp(b[1], a[1], v), off); }, { c: o.c, flip: !o.flip, du: 0.01, dv: 0.01 });
      if (o.deep && !phone) D.surf(m, U, [0, 1], (u, v) => { const b = at(i2, u); return P(b[0], b[1], off - o.deep * v); }, { c: o.c, du: 0.01, dv: 0.01 });
    }
    function pane(t0, t1, y0, y1, off) { D.surf(glass, F.cuts(t0, t1, 9), [y0, y1], (t, y) => P(t, y, off == null ? -0.02 : off), {}); }
    // the wall below the belt, in the coats of paint it wears (S.coats: up to where, in what), cut round the wheels
    function wall(t0, t1, y1) { let y = S.y0; for (const c of M.coats) { const a = y, b = min(c[0], y1); if (b > a) panel(c[1], t0, t1, a === S.y0 ? foot : (t) => max(a, foot(t)), b, { ny: b - a < 0.2 ? 1 : 0 }); y = b; } }
    // a moulding along the skin, half round: a bumper, a rubbing strip; d how far it stands out
    function bead(m, t0, t1, y0, y1, d, off) { const V = [], n = phone ? 2 : 6; for (let i = 0; i <= n; i++) V.push(lerp(-H, H, i / n)); D.surf(m, F.cuts(t0, t1), V, (t, a) => P(t, (y0 + y1) / 2 + (y1 - y0) / 2 * sin(a), (off || 0) + d * cos(a)), {}); }
    // what of a flank is wall: between its doors, from corner to corner
    function runs(s) { const [a, b] = two(s * F.flank, s * F.back), out = []; let t = a; for (const q of S.doors.filter((d) => d.side === s).map((d) => two(T(d.z0, s), T(d.z1, s))).sort((p, q) => p[0] - q[0])) { if (q[0] > t + 0.01) out.push([t, q[0]]); t = q[1]; } if (b > t + 0.01) out.push([t, b]); return out; }
    // a window: the posts round it, the rubber it sits in, the glass; the wall's inside
    function windowAt(t0, t1, y0, y1, o) {
      o = o || {}; const g = o.g || 0.05, r = o.r || 0.09;
      frame(o.m || M.post, t0, t1, y0, y1, g, r, { deep: 0.022, curved: o.curved }); if (!phone) frame(dark, t0, t1, y0, y1, g + 0.004, r - 0.004, { width: 0.022, off: 0.006, curved: o.curved });
      pane(t0 + g * 0.8, t1 - g * 0.8, y0 + g * 0.8, y1 - g * 0.8, o.off); frame(room, t0, t1, y0, y1, g, r, { off: -0.05, flip: true, c: S.lining, n: 2, curved: o.curved });
    }
    // a round lamp let into the skin: its bezel, its bowl, its lens
    function lampAt(t, y, r, m, o) {
      o = o || {}; const n = phone ? 8 : 20, A = []; for (let i = 0; i <= n; i++) A.push(i / n * 2 * PI);
      const ring = (mm, r0, r1, a, b) => D.surf(mm, A, [0, 1], (u, v) => P(t + cos(u) * lerp(r0, r1, v), y + sin(u) * lerp(r0, r1, v), lerp(a, b, v)), { dv: 0.05 });
      if (!phone) ring(o.rim || M.bright, r * 1.18, r, 0.004, 0.020); ring(dark, r * (phone ? 1.15 : 1), r * 0.86, phone ? 0.008 : 0.020, 0.010); ring(m, r * 0.88, 0.0001, 0.010, 0.022);
    }

    yield;
    // ---- the flanks: the wall to the belt, cut round the wheels and the doors; the windows over it
    sides(function (s) {
      const W = S.windows[s > 0 ? "L" : "R"].map((w) => two(T(w[0], s), T(w[1], s))).sort((a, b) => a[0] - b[0]);
      for (const r of runs(s)) {
        wall(r[0], r[1], S.belt); panel(room, r[0], r[1], (t) => max(S.floor, foot(t)), S.belt, { off: -0.05, flip: true, c: S.lining, ny: 1, most: 9 });
        // (what no window takes is wall: the driver's corner post, the end over the engine)
        let t = r[0]; for (const w of W.filter((w) => w[0] > r[0] - 0.02 && w[1] < r[1] + 0.02).concat([[r[1], r[1]]])) { if (w[0] - t > 0.01) { panel(abs(t) > abs(T(S.zR[0], 1)) ? M.high : M.post, t, w[0], S.belt, S.head); panel(room, t, w[0], S.belt, S.head, { off: -0.05, flip: true, c: S.lining, ny: 1 }); } t = w[1]; }
      }
      for (const w of W) windowAt(w[0], w[1], S.belt, S.head);
      // over the wheels: a lip on the skin, the well behind it, its inner wall
      for (const z of axles) {
        const a0 = Math.asin(max(-0.95, (S.y0 - S.R) / Ra)), A = [], n = phone ? 7 : 18; for (let i = 0; i <= n; i++) A.push(lerp(a0, PI - a0, i / n));
        const at = (u, r, x) => [s * x, S.R + r * sin(u), z + r * cos(u)], fl = s < 0;
        if (!phone) { D.surf(dark, A, [0, 1], (u, v) => at(u, Ra + 0.035 * v, S.hw + 0.012), { flip: fl, dv: 0.02 }); D.surf(dark, A, [0, 1], (u, v) => at(u, Ra + 0.035, S.hw + 0.012 - 0.02 * v), { flip: fl }); }
        D.surf(dark, A, [0, 1], (u, v) => at(u, Ra, S.hw + 0.012 - 0.55 * v), { flip: !fl }); D.surf(dark, A, [0, 1], (u, v) => at(u, Ra * (1 - 0.98 * v), S.hw - 0.54), { flip: !fl, dv: 0.02 });
      }
    });
    yield;
    // ---- the nose: the panel under the screen, the corner posts, the screen, what is over it
    const wt = S.screen.half, w0 = S.screen.y0, w1 = S.screen.y1;
    wall(-wt, wt, w0); sides((s) => { const q = two(s * wt, s * F.flank); wall(q[0], q[1], S.belt); if (S.cornerPane) windowAt(q[0], q[1], S.belt, S.head, { curved: true }); else { panel(M.post, q[0], q[1], S.belt, S.head); } panel(room, q[0], q[1], S.floor, S.cornerPane ? S.belt : S.head, { off: -0.05, flip: true, c: S.lining, ny: 1 }); });
    if (S.screen.split) sides((s) => { const q = two(0, s * wt); windowAt(q[0], q[1], w0, w1, { curved: true, g: 0.045, r: 0.10 }); }); else windowAt(-wt, wt, w0, w1, { curved: true, g: 0.055, r: 0.13 });
    panel(room, -wt, wt, S.floor, w0, { off: -0.05, flip: true, c: S.lining, ny: 1 });
    if (w1 < S.head) panel(M.post, -wt, wt, w1, S.head);
    yield;
    // ---- the tail
    const rq = two(F.back, 2 * F.round - F.back), rw = S.back;
    wall(rq[0], rq[1], S.belt); panel(room, rq[0], rq[1], S.floor, S.belt, { off: -0.05, flip: true, c: S.lining, ny: 1 });
    { const c = F.round, m = M.high; panel(m, rq[0], c - rw.half, S.belt, S.head); panel(m, c + rw.half, rq[1], S.belt, S.head); panel(m, c - rw.half, c + rw.half, S.belt, rw.y0); if (rw.y1 < S.head) panel(m, c - rw.half, c + rw.half, rw.y1, S.head); windowAt(c - rw.half, c + rw.half, rw.y0, rw.y1, { m: m, curved: true }); for (const e of [[rq[0], c - rw.half], [c + rw.half, rq[1]]]) panel(room, e[0], e[1], S.belt, S.head, { off: -0.05, flip: true, c: S.lining, ny: 1 }); }
    yield;
    // ---- from the windows' heads up and over: one sheet, and the crown
    { const U = F.cuts(-F.round, F.round), rr = S.top - S.yr, n = phone ? 3 : 7, V = [-1]; for (let i = 0; i <= n; i++) V.push(i / n);
      const roll = (t, v) => (v < 0 ? P(t, lerp(S.yr, S.head, -v), 0) : P(t, S.yr + rr * sin(v * H), -rr * (1 - cos(v * H)))), cap = (t, v) => { const p = roll(t, 1); return [p[0] * (1 - v), S.top + (S.crown || 0.05) * (1 - (1 - v) * (1 - v)), p[2]]; };
      D.surf(M.high, U, V, roll, { dv: 0.02 }); D.surf(M.high, U, phone ? [0, 1] : [0, 0.4, 1], cap, { dv: 0.02 }); }
    for (const q of S.well ? [[-S.hw + 0.07, -S.well.half, F.zA, F.zB], [S.well.half, S.hw - 0.07, F.zA, F.zB], [-S.well.half, S.well.half, F.zA, S.well.z0], [-S.well.half, S.well.half, S.well.z1, F.zB]] : [[-S.hw + 0.07, S.hw - 0.07, F.zA, F.zB]]) D.box(room, q[0], q[1], S.ceil, S.ceil + 0.01, q[2], q[3], S.lining, "xXzZY");
    for (const s of S.strips) D.box(room, s[0], s[1], S.ceil - 0.022, S.ceil, s[2], s[3], 0xffffff | LAMP, "Y");
    // (over a high floor's gangway the lining goes up to the roof: one stands there)
    if (S.well) { const w = S.well; sides((s) => { D.box(room, s * w.half, s * (w.half + 0.01), S.ceil, w.y, w.z0, w.z1, S.lining, s > 0 ? "XyYzZ" : "xyYzZ"); }); D.box(room, -w.half, w.half, w.y, w.y + 0.01, w.z0, w.z1, S.lining, "xXzZY"); for (const z of [w.z0, w.z1]) D.box(room, -w.half, w.half, S.ceil, w.y, z - 0.005, z + 0.005, S.lining, "xXyY"); }

    yield;
    // ---- under it, and the wheels
    D.box(dark, -S.hw + 0.06, S.hw - 0.06, S.y0 + 0.02, S.y0 + 0.05, S.zF + Ra, S.L / 2 - 0.35, 0, "xXY"); D.box(dark, -S.hw + 0.06, S.hw - 0.06, S.y0 + 0.02, S.y0 + 0.05, S.zR[0] + Ra, S.zF - Ra, 0, "xXY"); D.box(dark, -S.hw + 0.06, S.hw - 0.06, S.y0 + 0.02, S.y0 + 0.05, -S.L / 2 + 0.2, S.zR[S.zR.length - 1] - Ra, 0, "xXY");
    sides(function (s) { axles.forEach(function (z, i) { for (const x of i ? [S.hw - 0.19, S.hw - 0.48] : [S.hw - 0.19]) { if (phone && x < S.hw - 0.3) continue; const w = K.makeWheel(S.R, 0.27, "steel", 0.56); w.rotation.z = -s * H; w.position.set(s * x, S.R, z); root.add(w); } }); });

    yield;
    // ---- mirrors on their arms
    sides(function (s) {
      const m = S.mirror, a = P(s * (F.flank - 0.12), m.y, 0), x = s * (S.hw + 0.20), z = a[2] + 0.32; D.rod(dark, [a, [s * (S.hw + 0.02), m.y + 0.06, a[2] + 0.18], [x, m.y + 0.02, z], [x, m.y - 0.10, z]], 0.018);
      D.rbox(dark, x - 0.11, x + 0.11, m.y - 0.62, m.y - 0.10, z - 0.035, z + 0.05, 0.035); for (const q of [[-0.58, -0.36], [-0.34, -0.14]]) D.box(K.chromeMat(), x - 0.092, x + 0.092, m.y + q[0], m.y + q[1], z - 0.040, z - 0.036, 0, "xXyYZ");
    });
    K.addBox(root, 0.34, 0.17, 0.012, 0, S.plateY, -S.L / 2 - (S.plateOff || 0.012), K.plateMat());

    const B = { root: root, pen: () => Pen(S.floor), D: D, F: F, P: P, T: T, S: S, K: K, M: M, room: room, dark: dark, glass: glass, head: head, tail: tail, amber: amber, alu: alu, sides: sides, two: two, foot: foot, panel: panel, frame: frame, pane: pane, wall: wall, bead: bead, runs: runs, windowAt: windowAt, lampAt: lampAt, seat: seat, word: word, steer: steer };
    // a word off the sheet, on the skin; lit: a board with a lamp behind it
    function word(name, t0, t1, y0, y1, lit, off) {
      const m = wordMat(lit), U = m && CBZ.detailKit.busWordUV(name); if (!U) return;
      D.surf(m, F.cuts(t0, t1, 3), [y0, y1], (t, y) => P(t, y, off || 0.012), { key: "word" + (lit ? "L" : "F"), uv: (i, j) => [lerp(U.u0, U.u1, i), lerp(U.v0, U.v1, j)] });
    }
    // a seat: a cushion and a back in one pressing, its grip, its foot
    function seat(x, z, y, w, o) {
      const c = o.c, h = o.h || 0.62, W = w / 2, Q = phone ? [[0.23, -0.02], [-0.20, 0], [-0.29, h]] : [[0.21, -0.075], [0.245, -0.03], [0.21, 0], [0, -0.012], [-0.16, 0.0], [-0.205, 0.05], [-0.25, h * 0.55], [-0.285, h - 0.04], [-0.30, h], [-0.335, h - 0.02], [-0.325, h * 0.5], [-0.27, -0.03], [-0.16, -0.075]];
      const V = Q.map((_, i) => i), f = (u, v) => { const i = max(0, min(Q.length - 2, Math.floor(v))), k = v - i; return [x + u, y + lerp(Q[i][1], Q[i + 1][1], k), z + lerp(Q[i][0], Q[i + 1][0], k)]; };
      D.surf(room, [-W, W], V, f, { c: c, dv: 0.02 }); if (phone) D.quad(room, [x + W, y - 0.02, z - 0.23], [x - W, y - 0.02, z - 0.23], [x - W, y + h, z - 0.31], [x + W, y + h, z - 0.31], o.shell || c);
      else for (const s of [-1, 1]) { const C = [x + s * W, y - 0.03, z - 0.2]; for (let i = 0; i + 1 < Q.length; i++) { const a = f(s * W, i), b = f(s * W, i + 1); if (s > 0) D.quad(room, C, b, a, a, o.shell || c); else D.quad(room, C, a, b, b, o.shell || c); } }
      if (o.grip != null && !phone) D.rod(room, [[x - W * 0.7, y + h - 0.02, z - 0.31], [x - W * 0.6, y + h + 0.07, z - 0.315], [x + W * 0.6, y + h + 0.07, z - 0.315], [x + W * 0.7, y + h - 0.02, z - 0.31]], 0.013, o.grip, 5);
      if (o.floor != null) D.box(room, x - 0.03, x + 0.03, o.floor, y - 0.06, z - 0.12, z + 0.06, 0x3a3f44, "yY");
    }
    // the wheel he steers by, on its column
    function steer(x, y, z, r, rake) {
      const hub = new THREE.Group(), spin = new THREE.Group(), g = new THREE.TorusGeometry(r, 0.016, phone ? 3 : 6, phone ? 12 : 26), b = new THREE.BoxGeometry(2 * r, 0.03, 0.014); g._shared = b._shared = true;
      hub.name = "cabin_steer"; spin.name = "cabin_steer_spin"; spin.add(new THREE.Mesh(g, dark), new THREE.Mesh(b, dark)); hub.add(spin); hub.position.set(x, y, z); hub.rotation.x = rake; root.add(hub);
      D.rod(dark, [[x, y, z], [x, y - 0.5 * cos(rake), z + 0.5 * sin(rake)]], 0.035);
    }
    S.dress(B);
    D.done(root);
    const seats = S.seats(), d = seats[0];
    root.userData.cabinInfo = { baseY: S.belt, peakY: S.head - S.belt, cx: -0.4, w: S.hw * 2 - 0.12, floorY: S.floor, roofY: S.ceil, beltY: S.belt, zRear: -S.L / 2 + 0.3, zFront: S.L / 2 - 0.3, rows: S.rows, kind: S.kind, zRoofRear: -S.L / 2 + 0.3, cushionY: d.cushionY, seatX: d.x, seatZ: d.z, rearSeatZ: seats[1].z,
      wheel: { x: d.x, y: S.wheel.y, z: S.wheel.z, r: S.wheel.r, tube: 0.016, rake: S.wheel.rake }, steerName: "cabin_steer", cluster: { dials: [] }, board: S.board, dashFaceZ: S.dash.z, dashTopY: S.dash.y, eye: { x: d.x, y: d.eye.y, z: d.eye.z }, doorX: S.hw, windowTopY: S.head - 0.06,
      seatLayout: { kind: S.kind, rows: S.rows, seats: seats, doors: [{ id: "FR", side: -1, row: 0, z0: S.doors[0].z0, z1: S.doors[0].z1, virtual: true }] }, dressed: true,
      gang: { x: 0, floor: S.floor, rises: S.rises || [], doors: S.doors.map((q) => ({ side: q.side, z: (q.z0 + q.z1) / 2, steps: q.steps || [[q.side * (S.hw - 0.12), S.floor]] })) } };
    if (CBZ.carDash) CBZ.carDash.fit(root, root.userData.cabinInfo);                              // the hooded board before him: its dials are real (city/cardash.js)
    root.userData._cabinBuilt = true; root.userData.loftBody = true;
    root.userData.vehicleDims = { width: S.hw * 2, length: S.L, height: S.height, wheelbase: S.zF - S.zR[0] };
    return root;
  }

  /* ============================================================
     THE CITY'S BUS: twelve metres, one step up from the kerb, two double
     doors, forty chairs (the ones over the engine a step higher), white over
     the city's teal.
  ============================================================ */
  const place = (id, row, x, z, y, w, eye, extra) => Object.assign({ id: id, row: row, col: abs(x) > 0.7 ? (x > 0 ? "LW" : "RW") : x > 0 ? "LA" : "RA", side: x > 0 ? 1 : -1, x: x, z: z, cushionY: y, w: w, bench: false, isDriver: false, window: abs(x) > 0.7, eye: { x: x, y: y + eye, z: z + 0.06 }, roofY: 2.36, doors: ["FR"] }, extra);
  const LOW = 0.36, STEP = 0.66, RISE = -1.40;                      // the floor, the floor over the back axle, where it goes up
  function citySeats() {
    const L = [place("driver", 0, 0.70, 4.42, 0.98, 0.5, 0.76, { col: "L", isDriver: true, window: false })]; let r = 0;
    const row = (z, y, xs) => { r++; for (const x of xs) L.push(place("r" + r + (x > 0 ? "L" : "R") + (abs(x) > 0.7 ? "W" : "A"), r, x, z, y, 0.44, 0.76)); };
    for (const z of [2.35, 1.55, 0.75]) row(z, LOW + 0.45, [-0.96, 0.96, -0.50, 0.50]);
    for (const z of [-0.05, -0.85]) row(z, LOW + 0.45, [0.96, 0.50]);
    for (const z of [-1.85, -2.65, -3.45, -4.25]) row(z, STEP + 0.45, [-0.96, 0.96, -0.50, 0.50]);
    r++; for (const x of [-0.96, -0.48, 0, 0.48, 0.96]) L.push(place("b" + (x * 100 | 0), r, x, -5.22, STEP + 0.45, 0.46, 0.76));
    return L;
  }
  const CITY = {
    kind: "citybus", L: 12, hw: 1.275, y0: 0.30, belt: 1.08, head: 2.34, yr: 2.70, top: 2.98, crown: 0.04, rF: 0.42, rB: 0.24, lean: 0.24, bow: 0.10, zF: 3.25, zR: [-2.65], R: 0.48, Ra: 0.575, floor: LOW, ceil: 2.40, height: 3.24, rows: 11, plateY: 0.72, lining: 0xd2d6d4,
    doors: [{ side: -1, z0: 4.02, z1: 5.32 }, { side: -1, z0: -1.12, z1: 0.18 }],
    windows: { L: [[4.10, 5.38], [2.66, 4.10], [1.30, 2.66], [-0.06, 1.30], [-1.42, -0.06], [-2.78, -1.42], [-4.14, -2.78], [-5.10, -4.14]], R: [[2.66, 4.02], [1.42, 2.66], [0.18, 1.42], [-2.62, -1.12], [-3.98, -2.62], [-5.10, -3.98]] },
    screen: { half: 1.18, y0: 0.98, y1: 2.34 }, back: { half: 0.80, y0: 1.62, y1: 2.28 }, mirror: { y: 2.30 }, wheel: { y: 1.30, z: 4.90, r: 0.24, rake: 0.75 }, dash: { z: 5.05, y: 1.16 },
    strips: [[-0.62, -0.50, -5.2, 5.0], [0.50, 0.62, -5.2, 3.9]],
    mats: function (K) { const white = K.paintMat("citybus", 0xeceeec, { metalness: 0.12, roughness: 0.38, envMapIntensity: 0.75 }); return { high: white, post: K.roleMat("body-trim", "plastic", 0x14171c), bright: K.sharedMat("emg-alu", 0x949ba2), coats: [[0.565, K.sharedMat("citybus-teal", TEAL)], [0.595, K.sharedMat("citybus-yellow", YELLOW)], [9, white]] }; },
    seats: citySeats, dress: dressCity, rises: [[RISE, STEP]],
  };
  function dressCity(B) {
    const S = B.S, D = B.D, F = B.F, P = B.P, T = B.T, K = B.K, room = B.room, dark = B.dark, teal = K.sharedMat("citybus-teal", TEAL), trimY = K.sharedMat("citybus-yellow", YELLOW), hw = S.hw, G = 0x9aa19f;
    // ---- the fleet's colours go on with the wall (S.mats); two bands up the tail, its name on either flank
    B.sides(function (s) { for (const q of [[-5.62, -5.30, teal], [-5.25, -5.18, trimY]]) { const r = B.two(T(q[0], s), T(q[1], s)); for (const y of [[0.595, S.belt], [S.belt, 2.31]]) B.panel(q[2], r[0], r[1], y[0], y[1], { off: 0.008, ny: 1 }); } });
    B.word("fleet", T(1.95, 1), T(0.35, 1), 0.70, 0.91, false); B.word("fleet", T(0.32, -1), T(1.92, -1), 0.70, 0.91, false);
    // ---- seams and flaps along the skirt
    if (!phone) { for (const q of [[1, 1.4, 2.55], [1, 0.1, 1.3], [1, -1.9, -0.1], [1, -4.6, -3.4], [-1, 0.35, 2.5], [-1, -2.0, -1.3], [-1, -4.6, -3.4]]) { const t = B.two(T(q[1], q[0]), T(q[2], q[0])); B.frame(dark, t[0], t[1], 0.33, 0.66, 0.012, 0.03, { width: 0.008, off: 0.007, n: 2 }); }
      B.frame(dark, T(-4.95, 1), T(-5.45, 1), 0.66, 1.05, 0.012, 0.03, { width: 0.008, off: 0.007, n: 2 }); }
    B.sides((s) => { for (const z of [4.9, 1.0, -1.6, -4.75]) if (!(s < 0 && (z > 4 || z < -1 && z > -2))) { const t = B.two(T(z - 0.07, s), T(z + 0.07, s)); B.panel(B.amber, t[0], t[1], 0.60, 0.645, { off: 0.014, ny: 1 }); } });

    // ---- the doors: two leaves each, glass from the step to the head in a black frame, a rubber where they meet
    for (const d of S.doors) {
      const m = (d.z0 + d.z1) / 2;
      // (each on its own post: doorHold swings them in)
      for (const e of [-1, 1]) {
        const g = new THREE.Group(), E = B.pen(), W = m - d.z0 - 0.038, X = 0.022, z = (a) => -e * a, y0 = S.y0 + 0.03, y1 = 2.28, c = W - 0.10;
        const bar = (a, b, lo, hi) => E.box(dark, -X, X, lo, hi, z(a), z(b)); bar(0, 0.055, y0, y1); bar(W - 0.055, W, y0, y1); bar(0.055, W - 0.055, y0, y0 + 0.055); bar(0.055, W - 0.055, y1 - 0.055, y1);
        E.box(B.glass, -0.005, 0.005, y0 + 0.055, y1 - 0.055, z(0.055), z(W - 0.055), 0, "yYzZ"); E.rod(trimY, [[0.02, 0.72, z(c)], [0.07, 0.76, z(c)], [0.07, 1.62, z(c)], [0.02, 1.66, z(c)]], 0.015);
        E.done(g); g.name = "busdoor:" + S.doors.indexOf(d) + ":" + e; g.position.set(-hw + 0.048, 0, e < 0 ? d.z0 + 0.03 : d.z1 - 0.03); B.root.add(g);
      }
      const t = B.two(T(d.z0, -1), T(d.z1, -1)); B.panel(dark, t[0], t[1], 2.28, S.head, { off: -0.004, ny: 1 }); B.panel(trimY, t[0] + 0.03, t[1] - 0.03, S.y0 - 0.012, S.y0 + 0.028, { off: -0.004, ny: 1 });
      for (const z of [d.z0, d.z1]) D.box(dark, -hw + 0.10, -hw + 0.012, S.y0, 2.34, z - 0.028, z + 0.028, 0, "yY"); D.box(room, -hw + 0.06, -hw + 0.30, 2.18, S.ceil, d.z0, d.z1, G, "xY");
    }

    // ---- the board over the screen: which line, and where to; its number again by the first door and on the tail
    const line = S.line || "cityhall"; B.panel(dark, -1.24, 1.24, 2.34, 2.70, { off: 0.008, ny: 1 }); B.word(line, -1.02, 1.02, 2.39, 2.655, true, 0.014);
    { const q = B.two(T(2.72, -1), T(3.98, -1)); B.panel(dark, q[0], q[1], 2.37, 2.60, { off: 0.008, ny: 1 }); B.word(line, q[0] + 0.04, q[1] - 0.04, 2.40, 2.565, true, 0.014); }
    B.word(line + "#", F.round - 0.22, F.round + 0.22, 2.40, 2.64, true, 0.014); B.panel(dark, F.round - 0.28, F.round + 0.28, 2.37, 2.67, { off: 0.008, ny: 1 });

    // ---- the face: a black mask with the lamps in it, wipers, the bumper, the tow eye
    B.panel(dark, -0.62, 0.62, 0.60, 0.80, { off: 0.010, ny: 1 }); if (!phone) for (let i = 0; i < 4; i++) B.panel(B.alu, -0.58, 0.58, 0.625 + i * 0.043, 0.637 + i * 0.043, { off: 0.016, ny: 1 }); if (!phone) B.frame(dark, -1.05, 1.05, 0.60, 0.97, 0.012, 0.05, { width: 0.008, off: 0.007, curved: true });
    B.bead(dark, -F.flank, F.flank, S.y0 - 0.02, 0.43, 0.045);
    B.sides(function (s) {
      const t = B.two(s * 0.68, s * 1.42); B.frame(dark, t[0] - 0.02, t[1] + 0.02, 0.595, 0.805, 0.012, 0.08, { width: 0.02, off: 0.016, curved: true }); B.panel(dark, t[0], t[1], 0.60, 0.80, { off: 0.010, ny: 1 });
      B.lampAt(s * 0.81, 0.70, 0.078, B.head); B.lampAt(s * 1.02, 0.70, 0.078, B.head); const a = B.two(s * 1.15, s * 1.38); B.panel(B.amber, a[0], a[1], 0.655, 0.745, { off: 0.014, ny: 1 }); B.lampAt(s * 0.92, 0.47, 0.045, B.head);
      // (the blades lie along the foot of the glass, their arms from the middle)
      const w = (t, y, o) => P(t, y, o); D.rod(dark, [w(s * 0.12, 1.00, 0.02), w(s * 0.52, 1.10, 0.045), w(s * 0.95, 1.14, 0.03)], 0.011, 0, 5); D.rod(dark, [w(s * 0.30, 1.115, 0.018), w(s * 1.06, 1.16, 0.018)], 0.012, 0, 4);
      const m = B.two(s * 1.02, s * 1.12); B.panel(B.amber, m[0], m[1], 2.735, 2.77, { off: 0.012, ny: 1 });
      // ---- the tail's lamps: a stack of three either side
      const c = F.round - s * 1.02, tl = (y, m2) => B.lampAt(c, y, 0.062, m2); tl(0.98, B.tail); tl(1.14, B.tail); tl(1.30, B.amber); const hi = B.two(F.round - s * 0.98, F.round - s * 1.10); B.panel(B.tail, hi[0], hi[1], 2.50, 2.55, { off: 0.012, ny: 1 });
    });
    // the engine's door: slats in a black field, its latches; the bumper
    B.frame(dark, F.round - 0.86, F.round + 0.86, 0.62, 1.52, 0.012, 0.05, { width: 0.012, off: 0.008 }); B.panel(dark, F.round - 0.66, F.round + 0.66, 0.90, 1.36, { off: 0.010, ny: 1 });
    for (let i = 0, n = phone ? 3 : 8; i < n; i++) { const y = 0.93 + i * 0.42 / n; D.surf(B.alu, F.cuts(F.round - 0.62, F.round + 0.62), [0, 1], (t, v) => P(t, y + 0.030 * v, 0.008 + 0.020 * (1 - v)), {}); }
    B.bead(dark, F.back, 2 * F.round - F.back, S.y0 - 0.02, 0.45, 0.05);

    // ---- on the roof: the air plant, the battery box, two hatches
    D.rbox(B.M.high, -0.86, 0.86, 2.96, 3.24, -4.95, -2.75, 0.07, 0, "y"); D.rbox(B.M.high, -0.92, 0.92, 2.96, 3.17, -1.9, 1.5, 0.06, 0, "y");
    if (!phone) { for (const x of [-0.42, 0.42]) { D.surf(dark, Array.from({ length: 19 }, (_, i) => i / 18 * 2 * PI), [0.30, 0.0001], (a, r) => [x + cos(a) * r, 3.243, -4.3 - sin(a) * r], {}); D.surf(B.alu, Array.from({ length: 19 }, (_, i) => i / 18 * 2 * PI), [0.33, 0.29], (a, r) => [x + cos(a) * r, 3.246 + (0.33 - r) * 0.2, -4.3 - sin(a) * r], {}); for (let k = 0; k < 3; k++) { const a = k * PI / 3; D.rod(B.alu, [[x + cos(a) * 0.3, 3.25, -4.3 + sin(a) * 0.3], [x - cos(a) * 0.3, 3.25, -4.3 - sin(a) * 0.3]], 0.008, 0, 4); } }
      for (let i = 0; i < 6; i++) B.sides((s) => D.box(dark, s * 0.858, s * 0.866, 3.03 + i * 0.03, 3.045 + i * 0.03, -3.75, -2.95)); for (const z of [-1.0, 0.6]) D.box(dark, -0.93, 0.93, 3.168, 3.174, z - 0.006, z + 0.006); }
    for (const z of [2.6, -2.3]) D.rbox(B.alu, -0.34, 0.34, 3.0, 3.065, z - 0.3, z + 0.3, 0.02, 0, "y");

    // ================ inside
    const FL = 0x4a5254, IN = -hw + 0.055, floor = (x0, x1, y, z0, z1, c) => D.box(room, x0, x1, y - 0.02, y, z0, z1, c || FL, "xXyzZ");
    for (const [y, a, b, z] of [[LOW, RISE, 5.45, S.zF], [STEP, -5.72, RISE, S.zR[0]]]) { floor(IN, -IN, y, a, z - 0.6); floor(-0.70, 0.70, y, z - 0.6, z + 0.6); floor(IN, -IN, y, z + 0.6, b); }        // (narrow between the wheels)
    D.box(room, IN, -IN, LOW, STEP, RISE - 0.01, RISE, 0x5a6264, "xXyYz"); D.box(trimY, IN, -IN, STEP - 0.03, STEP + 0.004, RISE - 0.01, RISE + 0.006, 0, "xXyz");
    for (const d of S.doors) D.box(trimY, IN, IN + 0.07, LOW, LOW + 0.004, d.z0, d.z1, 0, "xXyzZ");
    // the wheels' boxes: over the front ones there is a shelf, over the back ones chairs
    B.sides((s) => { for (const [z, y] of [[S.zF, LOW], [S.zR[0], STEP]]) { D.box(room, s * 0.69, s * 0.72, y, 1.07, z - 0.60, z + 0.60, G, "y"); D.rbox(room, s * 0.69, s * 1.22, 1.06, 1.085, z - 0.60, z + 0.60, 0.012, G); for (const e of [-1, 1]) D.box(room, s * 0.69, s * 1.22, y, 1.06, z + e * 0.585, z + e * 0.60, G, "xXyY"); } });
    D.box(room, IN, -IN, STEP, 1.5, -5.73, -5.62, S.lining, "xXyz"); D.box(room, IN, -IN, 1.5, 1.52, -5.73, -5.55, G, "xXyz");
    const C = { c: 0x12435c, shell: 0x222d33, grip: YELLOW };
    for (const q of citySeats()) if (!q.isDriver) B.seat(q.x, q.z, q.cushionY, q.w, Object.assign({ floor: abs(q.x) < 0.7 ? q.cushionY > 1 ? STEP : LOW : null }, C, q.x < 0 && q.z > 2 ? { c: 0x8a3512 } : null));       // (the pair by the door are for whoever needs them)
    // poles from floor to roof beside the gangway, a rail either side of it with its straps, a bell on some
    const pole = (x, z, y) => D.rod(room, [[x, y, z], [x, S.ceil, z]], 0.017, YELLOW, 8); for (const [z, y] of [[2.02, LOW], [0.42, LOW], [-1.5, STEP], [-3.12, STEP], [-4.72, STEP]]) for (const x of [-0.27, 0.27]) if (!(phone && x < 0)) pole(x, z, y); for (const [x, z] of [[-0.62, 4.0], [-0.62, 0.22], [-0.62, -1.16], [-0.95, -0.47], [0.27, -1.2]]) pole(x, z, LOW);
    B.sides((s) => { D.rod(room, [[s * 0.30, 1.98, -5.0], [s * 0.30, 1.98, s > 0 ? 3.7 : 3.9]], 0.016, YELLOW, 7); for (let z = -4.6, i = 0; z < 3.6; z += phone ? 2.4 : 0.8, i++) { D.box(room, s * 0.292, s * 0.308, 1.98, S.ceil, z - 0.012, z + 0.012, YELLOW, "yY"); if (!phone) { const x = s * 0.30, zz = z + 0.38; D.box(room, x - 0.012, x + 0.012, 1.84, 1.98, zz - 0.004, zz + 0.004, 0x23282b, "yY"); D.rod(room, [[x, 1.84, zz], [x, 1.79, zz - 0.055], [x, 1.73, zz - 0.055], [x, 1.71, zz], [x, 1.73, zz + 0.055], [x, 1.79, zz + 0.055], [x, 1.84, zz]], 0.009, 0x23282b, 4); } } });
    for (const x of [-0.62, -0.18]) D.box(room, x - 0.03, x + 0.03, 1.40, 1.50, 0.40, 0.46, 0xc8372c);
    // cards along the roof's corner, over the windows
    if (!phone) B.sides((s) => { for (let i = 0; i < 9; i++) { const z = -4.9 + i * 0.95; if (s < 0 && z > -1.7 && z < 0.2) continue; const a = [s * 1.17, 2.34, z], b = [s * 1.17, 2.34, z + 0.86], c = [s * 1.05, S.ceil - 0.004, z + 0.86], d = [s * 1.05, S.ceil - 0.004, z], w = [0xd9c36a, 0x7fa8b8, 0xc98a6a, 0xe6e2d6, 0x8fb08a][(i * 3 + (s > 0 ? 1 : 0)) % 5]; if (s > 0) D.quad(room, a, b, c, d, w); else D.quad(room, a, d, c, b, w); } });

    // ---- the driver's place: a half wall and a pane behind him, a door to it, the board, the machine that takes the fare
    const dx = 0.70; D.box(room, 0.14, 1.20, LOW, 1.45, 3.92, 3.96, S.lining, "xy"); D.box(B.glass, 0.18, 1.18, 1.45, 2.32, 3.935, 3.945); D.rod(room, [[0.14, LOW, 3.94], [0.14, S.ceil, 3.94]], 0.018, YELLOW, 8); D.box(room, 0.12, 0.16, 0.62, 1.32, 3.98, 4.72, S.lining); D.rod(room, [[0.14, 1.34, 3.98], [0.14, 1.34, 4.72]], 0.016, YELLOW, 6);
    D.box(room, dx - 0.10, dx + 0.10, LOW, 0.90, 4.30, 4.52, 0x2a2e31, "yY"); D.rbox(room, dx - 0.25, dx + 0.25, 0.88, 0.98, 4.18, 4.68, 0.04, 0x2b3034); D.rbox(room, dx - 0.24, dx + 0.24, 0.98, 1.66, 4.06, 4.18, 0.045, 0x2b3034); D.rbox(room, dx - 0.14, dx + 0.14, 1.68, 1.88, 4.07, 4.16, 0.03, 0x2b3034);
    D.rbox(room, 0.10, 1.08, 0.80, 1.02, 5.06, 5.86, 0.06, 0x24282b); D.rbox(room, 0.36, 1.04, 0.98, 1.24, 5.08, 5.34, 0.05, 0x1d2124); D.rbox(room, -1.06, 0.10, 0.80, 0.96, 5.36, 5.86, 0.05, 0x24282b);
    B.steer(dx, S.wheel.y, S.wheel.z, S.wheel.r, S.wheel.rake); D.rbox(room, -0.02, 0.14, 1.10, 1.42, 4.74, 4.94, 0.03, 0x2f6f8a); D.box(room, 0.02, 0.10, 0.36, 1.10, 4.80, 4.88, 0x3a3f44, "yY"); D.box(room, 0.01, 0.11, 1.28, 1.38, 4.734, 4.738, 0x0b0d0e, "xXyYZ");
    D.box(room, 0.5, 1.18, 2.06, 2.26, 5.18, 5.20, 0x2a2e31);                                     // (his sun blind)
  }

  /* ---- the city's lines: the places on the route map (city/screens.js "routes"),
     each a cell of the sign sheet. One body to a line: the board is part of it. */
  const LINES = { cityhall: "4 CITY HALL", airport: "9 AIRPORT", speedway: "22 SPEEDWAY" };
  CBZ.carStyleBuilders = CBZ.carStyleBuilders || {};
  const styleOf = (line) => (line === "cityhall" ? "citybus" : "citybus-" + line), models = {};
  for (const line in LINES) {
    const st = styleOf(line); CBZ.carStyleBuilders[st] = function () { return build(Object.assign({}, CITY, { line: line })); }; CBZ.carStyleBuilders[st].steps = function () { return buildSteps(Object.assign({}, CITY, { line: line })); };
    models[line] = { name: "City Transit bus", value: 62000, rarity: 0, color: 0xeceeec, s: 1, body: "truck", detailStyle: st, designStyle: "citybus", bus: line, seatFill: 0.3 };
  }

  /* WHERE THEY STAND. In the bays of the bus station (city/props.js marks the
     kerb before its door) and in the first of the speedway's
     coach bays (city/island_speedway.js). The car park filler puts them there
     when somebody comes near and takes back the ones nobody touched. */
  const ORDER = ["cityhall", "airport", "speedway"];
  function stand(id, bays) { if (CBZ.carParks && bays && bays.length) CBZ.carParks.register({ id: id, kind: "bus", fill: () => 1, stalls: bays.map((b, i) => ({ x: b.x, z: b.z, h: b.h, model: models[b.line || ORDER[i % 3]] })) }); }

  /* ITS DOORS. Whoever goes through one holds it (doorHold, every frame he wants it), and it shuts behind the last of them. */
  const moved = new Set();
  function doorHold(car, i, secs) {
    const D = car._busDoors || (car._busDoors = []), d = D[i] || (D[i] = { t: 0, hold: 0, of: null, L: [] });
    if (!(d.hold > 0) && d.t < 0.1 && CBZ.sfxAt && car.pos) { try { CBZ.sfxAt("door_open", car.pos.x, car.pos.z, {}); } catch (e) {} }
    d.hold = max(d.hold, secs); moved.add(car); return d.t > 0.8;
  }
  function doorsTick(dt) {
    for (const car of moved) {
      const g = car.group; if (!g || !g.parent) { moved.delete(car); continue; }
      let any = false; const v = (g.userData && g.userData.carVisual) || g, D = car._busDoors;
      for (let i = 0; i < D.length; i++) {
        const d = D[i]; if (!d) continue; const go = Math.abs(car.v || 0) > 3 ? 0 : d.hold > 0 ? 1 : 0; d.hold -= dt; d.t += max(-dt * 1.3, min(dt * 1.7, go - d.t)); if (d.t > 0 || d.hold > 0) any = true;
        if (d.of !== v || !d.L.length) { d.of = v; d.L = []; v.traverse((o) => { if (o.name.indexOf("busdoor:" + i + ":") === 0) { o.matrixAutoUpdate = true; d.L.push(o); } }); }
        const k = d.t * d.t * (3 - 2 * d.t);
        for (const o of d.L) { const how = o.name.slice(-1) === "s"; if (how) o.position.set(-0.07 * min(1, k * 3), 0, -0.9 * k); else o.rotation.y = (o.name.slice(-2) === "-1" ? 1 : -1) * 1.48 * k; }
      }
      if (!any) moved.delete(car);
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.9, doorsTick);

  // they are lit inside after dark, wherever they stand
  let _t = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(55.48, function (dt) { if ((_t -= dt || 0.016) > 0) return; _t = 1; if (_room) lamp((CBZ.nightAmount || 0) * 1.1); });

  CBZ.busKit = { doorHold: doorHold, build: build, lamp: lamp, place: place, model: models.cityhall, models: models, stand: stand, spec: CITY, phone: phone };
})();
