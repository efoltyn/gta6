/* THE SHAPE OF A SAND SEA, one set of numbers for both worlds. Pure arithmetic: it loads in Node and gives every machine the same dune.

   They were summed waves. A sum of waves is egg boxes: as steep behind as in front, round on top, the same all over. A dune is
   sand carried up a long back by the wind and dropped over an edge: 6 degrees up on the average, 10 to 15 near the top, a brink
   as sharp as a fold, and down the other side as steep as dry sand lies, 32 to 34, and never steeper, anywhere. So the ground is made
   of RIDGES here, each with a line of its own that wanders, a height that rises and sinks along it, saddles, and ends; and where
   two of them meet, the ground is the higher of the two, never the sum: that crease is the Y one sees in every picture of the
   Rub al Khali. Small ones ride on the feet and between the big ones; a stretch in between is bare.

   What is left out is left out on purpose: the ripples are a hand wide and belong to the light (world/sand_look.js), not to the ground.

     dunes.WIND                       the wind that built them, from the west: the sun goes over them from side to side and every ridge
                                      has a lit side and a dark one, morning and evening (core/daynight.js: it hardly leaves east-west)
     dunes.height(x,z,big,small,o,bx,bz)   metres. (bx, bz: how `big` changes a metre to the east and to the south, if anybody knows: the slip faces are laid by it.) big, small: 0..1, how much of the great and of the little dunes there is there. That goes into the
                                      HEIGHT of a ridge and not onto the finished ground: a dune that is pressed flat has no slip face
                                      o: { d, c, lee, nx, nz, wx, wz, big } where the nearest brink is (below)
     dunes.low(u,v,amount,o)          the little ones alone and everywhere, for a field with a wind of its own (NPC War's): u metres down that
                                      wind, v across it. o: { h, d, c, m }: the ridge's height is c, its line is turned by m (a sine)
     dunes.at(x,z)                    { d, c, lee, firm } of the world one is in, or null off the sand. One record, used again
     dunes.smoke(dt)                  sand blown off the brinks near by in a high wind
     dunes.field(x,z,o)               set by the world: o.big, o.small at a place                                                     */
(function (C) {
  "use strict";
  const { floor, sqrt, imul, min, max, abs } = Math;
  const sm = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
  const h1 = (i, s) => { let h = imul(i | 0, 374761393) ^ imul(s | 0, 668265263); h = imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  let ND = 0, NC = 0;                                  // the slope of the last n1, and how that turns
  const n1 = (x, s) => { const i = floor(x), f = x - i, a = h1(i, s), b = h1(i + 1, s); ND = (b - a) * 30 * f * f * (f - 1) * (f - 1); NC = (b - a) * 60 * f * (f - 1) * (2 * f - 1); return a + (b - a) * f * f * f * (f * (f * 6 - 15) + 10); };
  const vn = (x, z, s) => { const i = floor(x), j = floor(z), f = x - i, g = z - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), p = i * 7919, q = p + 7919;
    return (h1(p + j, s) * (1 - a) + h1(q + j, s) * a) * (1 - b) + (h1(p + j + 1, s) * (1 - a) + h1(q + j + 1, s) * a) * b; };

  const TS = 0.632;                                    // tan 32.3: the slip face
  const WIND = { x: 0.9397, z: 0.3420 }, SW = { x: 0.9848, z: 0.1737 };   // (each one long to a millionth: the smoke's search goes there and back, three kilometres out)
  /* L: from ridge to ridge, H: how high, wm, am: how long and how far the crest swings, wh: how long till its height changes,
     wf: how many times its height the back is long, s: which throw of the dice */
  const BIG = { L: 390, H: 50, wm: 640, am: 150, wh: 460, s: 11, wf: 7.0, w: WIND };

  /* HOW FAST A SLIP FACE FALLS away from its brink so that the ground there lies at TS and no steeper. What adds to it: the ridge sinks along
     its length (hv) or down the wind (hu: there is less sand there), it runs aslant (md: how much the crest is turned), and it bends (mc):
     on the inside of a bend the face is a funnel. */
  const fall = (md, mc, g, hu, hv, d) => {
    const l = sqrt(hu * hu + hv * hv); if (l > 0.45) { hu *= 0.45 / l; hv *= 0.45 / l; }
    const q = md / g + max(-0.5, min(0.5, d * md * mc / (g * g))), a = 1 / (g * g) + q * q, b = q * hv - hu / g;
    return min(1, max(0.25, (sqrt(b * b - a * (hu * hu + hv * hv - TS * TS)) - b) / a));
  };

  // one family of ridges at u along its wind, v across it. o: height h, signed metres to the brink d, that ridge's height c, keep (0: a great dune is here)
  function ridges(u, v, P, amp, o, au, av) {
    const { L, H, wm, am, wh, s, wf } = P, k0 = floor(u / L), lo = -wf * H * 1.2, hi = (H * 1.2) / TS + 6;
    let best = 0, bd = 1e9, bh = 0, bm = 0, bv = 0, keep = 1;
    for (let k = k0 - 1; k <= k0 + 2; k++) {
      const r = u - (k * L + (h1(k, s + 3) - 0.5) * 0.4 * L); if (r < lo - 1.6 * am || r > hi * 1.4 + 1.6 * am) continue;
      const s1 = s + k * 7, o1 = h1(k, s + 1) * 50;
      let m = (n1(v / wm + o1, s1) - 0.5) * 2 * am, md = ND * 2 * am / wm, mc = NC * 2 * am / (wm * wm);
      m += (n1(v / (wm * 0.37) + o1, s1 + 1) - 0.5) * 0.36 * am; md += ND * 0.36 * am / (wm * 0.37); mc += NC * 0.36 * am / (wm * wm * 0.1369);
      const a = 0.4 + 0.8 * n1(v / wh + o1, s1 + 2), ad = 0.8 * ND / wh, q = n1(v / (wh * 1.7) + o1, s1 + 3), qd = ND / (wh * 1.7), w = (q - 0.16) / 0.24, gap = w <= 0 ? 0 : w >= 1 ? 1 : w * w * (3 - 2 * w);
      const full = H * a * gap, hh = amp * full; if (hh < 0.02) continue;
      const g = sqrt(1 + md * md), d = (r - m) / g, hv = av * full + amp * H * (ad * gap + (w > 0 && w < 1 ? a * 6 * w * (1 - w) / 0.24 * qd : 0)), T = d > 0 ? fall(md, mc, g, au * full, hv, d) : TS;
      keep *= 1 - (1 - (d <= 0 ? sm(8, 120, -d) : sm(4, 90, d - hh / T))) * sm(0, 14, hh);
      let y;
      if (d <= 0) { const t = 1 + d / (wf * hh); if (t <= 0) continue; y = hh * t * t * (1.9 - 0.9 * t); }                    // the long back
      else { y = hh - T * d; const e = min(4, 0.2 * hh); if (y < e) { const z = y + e; y = z > 0 ? z * z / (4 * e) : 0; } }    // straight down, and a short foot
      if (y > best) { best = y; bd = d; bh = hh; bm = md / g; bv = hv; }
    }
    o.h = best; o.d = bd; o.c = bh; o.keep = keep; o.m = bm; o.hv = bv; return best;
  }
  /* THE LITTLE ONES ARE CRESCENTS, each with its horns down the wind, some alone on the flat, most of them run together into a scalloped
     line. L: from row to row, W: from one to the next in a row, horn: how far the tips run ahead */
  const LOW = { L: 118, W: 108, H: 9.5, wf: 7.2, horn: 0.62, s: 901, w: SW };
  function crescents(u, v, P, amp, o) {
    const { L, W, H, wf, horn, s } = P, k0 = floor(u / L);
    let best = 0, bd = 1e9, bh = 0, bm = 0;
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const s1 = s + k * 7, base = k * L + (n1(v / 260 + h1(k, s) * 50, s1) - 0.5) * 90, off = h1(k, s + 1) * W; if (u - base < -wf * H * 1.3 || u - base > 150) continue;
      const j0 = floor((v + off) / W);
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const a = h1(j, s1 + 2); if (a < 0.14) continue;
        const w = W * (0.62 + 0.40 * h1(j, s1 + 3)), t = ((v + off) - (j + 0.2 + 0.6 * h1(j, s1 + 4)) * W) / w, f = 1 - t * t; if (f <= 0) continue;
        const hh = amp * H * (0.25 + a) * f * (0.35 + 0.65 * f); if (hh < 0.02) continue;
        const md = 2 * horn * t, g = sqrt(1 + md * md), d = (u - base - (h1(j, s1 + 5) - 0.5) * 46 - horn * w * t * t) / g, T = d > 0 ? fall(md, 2 * horn / w, g, 0, -amp * H * (0.25 + a) * (0.35 + 1.3 * f) * 2 * t / w, d) : TS;
        let y;
        if (d <= 0) { const q = 1 + d / (wf * hh); if (q <= 0) continue; y = hh * q * q * (1.9 - 0.9 * q); }
        else { y = hh - T * d; const e = min(4, 0.2 * hh); if (y < e) { const z = y + e; y = z > 0 ? z * z / (4 * e) : 0; } }
        if (y > best) { best = y; bd = d; bh = hh; bm = md / g; }
      }
    }
    o.h = best; o.d = bd; o.c = bh; o.m = bm; return best;
  }
  const A = { h: 0, d: 0, c: 0, keep: 1, m: 0, hv: 0 }, B = { h: 0, d: 0, c: 0, keep: 1, m: 0, hv: 0 };
  function height(x, z, aBig, aSmall, o, bx, bz) {
    const h = aBig > 0 ? ridges(x * WIND.x + z * WIND.z, -x * WIND.z + z * WIND.x, BIG, aBig, A, bx ? bx * WIND.x + bz * WIND.z : 0, bx ? bz * WIND.x - bx * WIND.z : 0) : (A.d = 1e9, A.c = 0, A.keep = 1, A.h = 0), k = aSmall > 0 ? aSmall * A.keep * sm(0.42, 0.68, vn(x / 310, z / 310, 5)) : 0;
    const l = k > 0.01 ? crescents(x * SW.x + z * SW.z, -x * SW.z + z * SW.x, LOW, k, B) : (B.d = 1e9, B.c = 0, B.h = 0);
    if (o) {
      const b = B.c > 0.35 && abs(B.d) < abs(A.d) || !(A.c > 0) ? B : A, w = b === B ? SW : WIND, P = b === B ? LOW : BIG;
      o.d = b.d; o.c = b.c; o.big = A.c;
      // the two sides of that brink: (nx, nz) the way the slip face looks, down the wind square to the crest, and what the back rises to, there
      const t = sqrt(1 - b.m * b.m); o.nx = w.x * t + w.z * b.m; o.nz = w.z * t - w.x * b.m; o.up = 1.1 / P.wf;
      o.lee = b.d > 0 && b.d < b.c / TS + 1 ? 1 : 0;
    }
    return h + l;
  }

  const F = { big: 0, small: 0 }, W = { d: 0, c: 0, lee: 0, nx: 0, nz: 0, up: 0, big: 0 }, R = { d: 0, c: 0, lee: 0, firm: 1 };
  function at(x, z) {
    if (!D.field) return null; D.field(x, z, F); if (!(F.big > 0.02 || F.small > 0.02)) return null;
    height(x, z, F.big, F.small, W); R.d = W.d; R.c = W.c; R.lee = W.lee; R.firm = W.lee ? 0 : 1 - 0.5 * sm(3, 0, abs(W.d)); return R;
  }
  /* A SQUARE OF A MESH, CUT ALONG THE BRINK. Wherever one goes through a side of a square a point is set there, at the crest's own height, and the
     square is cut from the one to the other: the crest is an edge of the mesh and no saw, from any side. Both worlds' meshes are cut by this and both
     worlds' feet stand on it (frontier/world.js, city/biome_desert.js).
       X, Y, H    the points: 0..3 the corners (0,0) (1,0) (0,1) (1,1), 4 on the north side, 5 south, 6 west, 7 east. The caller sets the
                  heights, and X[4] X[5] Y[6] Y[7]: how far along that side, 0: no brink there
       split()    how many triangles; T: their points, three each, wound to face up
       on(n, u, v)  the height at (u, v) in those n
       plain(a, b, c, d, u, v)  a square with no brink: cut across along the higher ground, so that a crest is a line there too
       way(d, e, most)  how far along a side whose ends lie d and e metres from the brink it goes through, 0: it does not */
  const cell = {
    X: [0, 1, 0, 1, 0, 0, 0, 1], Y: [0, 0, 1, 1, 0, 1, 0, 0], H: [0, 0, 0, 0, 0, 0, 0, 0], T: new Uint8Array(24),
    split() {
      const { X, Y, T } = cell; let n = 0, cuts = 0, first = -1, second = -1;
      for (let k = 0; k < 8; k++) { const p = RING[k]; if (p > 3) { if (!(p < 6 ? X[p] : Y[p])) continue; cuts++; if (first < 0) first = n; else if (second < 0) second = n; } ring[n++] = p; }
      if (!cuts) return 0;
      let t = 0; const put = (a, b, c) => { T[t * 3] = ring[a % n]; T[t * 3 + 1] = ring[c % n]; T[t * 3 + 2] = ring[b % n]; t++; };
      if (cuts === 2) { for (let k = first + 1; k < second; k++) put(first, k, k + 1); for (let k = second + 1; k < first + n; k++) put(second, k, k + 1); }
      else for (let k = 1; k < n - 1; k++) put(first, first + k, first + k + 1);
      return t;
    },
    on(n, u, v) {
      const { X, Y, H, T } = cell; let best = -1e9, y = 0;
      for (let t = 0; t < n; t++) {
        const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], x0 = X[a], y0 = Y[a], x1 = X[b] - x0, y1 = Y[b] - y0, x2 = X[c] - x0, y2 = Y[c] - y0, A = x1 * y2 - x2 * y1;
        const p = ((u - x0) * y2 - x2 * (v - y0)) / A, r = (x1 * (v - y0) - (u - x0) * y1) / A, i = min(p, r, 1 - p - r);
        if (i > best) { best = i; y = H[a] + (H[b] - H[a]) * p + (H[c] - H[a]) * r; if (i >= 0) break; }
      }
      return y;
    },
    plain: (a, b, c, d, u, v) => b + c > a + d ? u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v) : u >= v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v,
    way: (d, e, most) => (d > 0) === (e > 0) || abs(d - e) > most ? 0 : max(0.04, min(0.96, d / (d - e))),
  }, RING = [0, 4, 1, 7, 3, 5, 2, 6], ring = [0, 0, 0, 0, 0, 0, 0, 0];
  /* THE SLOPE AT A POINT OF A MESH near a brink. (G.x, G.z) comes in as what the points round it say, `far` metres apart: across a brink that is
     neither side's. Up to it the back's own is laid in, behind it (slip) that of sand at rest. o: what height() said there; c: that dune's height */
  const G = { x: 0, z: 0 };
  function slope(o, d, c, slip, far) {
    const w = sm(0.3, 1.1, c) * (1 - sm(far, far * 1.5, abs(d))) * (slip ? 1 - sm(0.5, 1, d * TS / c) : 1 - sm(0.5, 1, -d / (7 * c))); if (!(w > 0)) return G;
    const nx = o.nx, nz = o.nz, l = max(-0.5, min(0.5, -G.x * nz + G.z * nx)), up = slip ? -sqrt(TS * TS - l * l) : o.up;
    G.x += (up * nx - l * nz - G.x) * w; G.z += (up * nz + l * nx - G.z) * w; return G;
  }
  const D = C.dunes = { WIND, SMALL_WIND: SW, TS, height, low: (u, v, amount, o) => crescents(u, v, LOW, amount, o), at, cell, slope, G, field: null };

  /* A CREST SMOKES. In a wind of seven metres a second and more that comes over the backs (within sixty degrees of the wind that made them) a thin sheet of
     sand leaves the brinks near by and falls down the lee. At most five puffs a second, of the game's one particle engine; nothing is made for one. */
  const NEAR = 120, PTS = new Float32Array(3 * 40), PUFF = { x: 0, y: 0, z: 0, n: 1, r: 0.9, rUp: 0.2, vx: 0, vy: 0, vz: 0, vr: 0.5, life: 2.2, lifeR: 0.7, size: 0.7, grow: 4.5, color: 0xdcc096, op: 0.1, drag: 0.35, buoy: -0.25, turb: 0.5, ground: 0 };
  let pn = 0, wait = 0, turn = 0;
  /* THE GREAT CRESTS NEAR BY, looked for a little at a time: every nine metres along each ridge, what the ridge's own line says of its height first,
     and the land (how much dune there is here: roads, roofs, the edge of the sand) of no more than six points a turn. */
  const LOOK = { x: 1e9, z: 1e9, k: 0, j: 0, n: 0, going: false }, NEXT = new Float32Array(PTS.length);
  function look() {
    const u = LOOK.x * WIND.x + LOOK.z * WIND.z, v = -LOOK.x * WIND.z + LOOK.z * WIND.x, { L, H, wm, am, wh, s } = BIG, kE = floor((u + NEAR) / L) + 1, j0 = Math.ceil((v - NEAR) / 9);
    for (let asks = 0; LOOK.k <= kE && LOOK.n < 40; LOOK.k++, LOOK.j = j0) for (; LOOK.j * 9 < v + NEAR && LOOK.n < 40; LOOK.j++) {
      const k = LOOK.k, q = LOOK.j * 9, s1 = s + k * 7, o1 = h1(k, s + 1) * 50, U = k * L + (h1(k, s + 3) - 0.5) * 0.4 * L + (n1(q / wm + o1, s1) - 0.5) * 2 * am + (n1(q / (wm * 0.37) + o1, s1 + 1) - 0.5) * 0.36 * am;
      if ((U - u) * (U - u) + (q - v) * (q - v) > NEAR * NEAR) continue;
      const full = H * (0.4 + 0.8 * n1(q / wh + o1, s1 + 2)) * sm(0.16, 0.40, n1(q / (wh * 1.7) + o1, s1 + 3)); if (full < 4) continue;
      if (++asks > 6) return;
      const X = U * WIND.x - q * WIND.z, Z = U * WIND.z + q * WIND.x; D.field(X, Z, F); if (F.big * full < 4) continue;
      height(X, Z, F.big, 0, W); if (abs(W.d) > 1.5) continue;                               // (another one has gone over it)
      const o = LOOK.n++ * 3; NEXT[o] = X; NEXT[o + 1] = Z; NEXT[o + 2] = F.big * full;
    }
    LOOK.going = false; pn = LOOK.n; PTS.set(NEXT);
  }
  D.smoke = (dt) => {                                  // (every frame: city/biome_desert.js, this file is read before the clock is)
    const P = D.field && C.gpuParticles && C.gpuParticles.on !== undefined && C.camera && C.camera.position; if (!P || (wait -= dt) > 0) return; wait = 0.2;
    const w = C.weatherWind && C.weatherWind(); if (!w || !(w.speed > 7)) return;
    const l = Math.hypot(w.x, w.z) || 1; if ((w.x * WIND.x + w.z * WIND.z) / l < 0.5) return;
    if (LOOK.going) look();
    else if (Math.hypot(P.x - LOOK.x, P.z - LOOK.z) > 25 && !(C.floorAt && P.y > +C.floorAt(P.x, P.z) + 60)) {
      LOOK.x = P.x; LOOK.z = P.z; LOOK.n = 0; LOOK.going = true;
      LOOK.k = floor((P.x * WIND.x + P.z * WIND.z - NEAR) / BIG.L) - 1; LOOK.j = Math.ceil((-P.x * WIND.z + P.z * WIND.x - NEAR) / 9);
    }
    if (!pn) return;
    const q = floor(h1(++turn, 77) * pn) * 3, x = PTS[q] + (h1(turn, 78) - 0.5) * 3, z = PTS[q + 1] + (h1(turn, 79) - 0.5) * 3, y = C.floorAt ? +C.floorAt(PTS[q], PTS[q + 1]) : NaN; if (y !== y || y > P.y + 60) return;
    const v = min(16, w.speed) * 0.7 / l;
    PUFF.x = x; PUFF.y = y + 0.25; PUFF.z = z; PUFF.vx = w.x * v; PUFF.vz = w.z * v; PUFF.vy = 0.5; PUFF.ground = y - 6; PUFF.op = min(0.12, 0.05 + (w.speed - 7) * 0.01);
    C.gpuParticles.emit("dust", PUFF);
  };
})(window.CBZ || (window.CBZ = {}));
