/* ============================================================
   city/wildlife/beast_move.js — CBZ.beastMove: HOW A LAND ANIMAL GOES.

   The bodies of beast_kit.js, moved. Nothing here knows a species: a row of
   beast_bodies.js names its family (GAITS) and a few numbers, the rest
   follows from its own legs and weight.

   GOING. The feet are CBZ.quadGait's (units/kit/gait.js): a foot that is
   down stays where it came down. How long a stride is at a speed is the
   same law for all of them (Alexander: stride / hip height = 2.3 (v2/gh)^0.3),
   and the gait is picked by v2/gh with a margin each way, so nobody
   flutters between two. Walk: hind, then the fore of the same side; trot:
   the diagonals; canter: three beats; gallop: hinds, fores, and off the
   ground between, the back folding and opening; a hare bounds, a bear and
   a giraffe pace, an elephant never leaves the ground.

   THE LEGS bend where bone meets bone: blade, shoulder, elbow, knee,
   fetlock; hip, stifle, hock, fetlock. The knee folds only in the swing,
   the hock and the stifle fold together, the hoof tips off its toe.

   THE REST OF HIM: withers and croup ride on what carries them (up over a
   stiff leg at the walk, down on a springy one, a ballistic arc in the
   air); the head counters the stride; into a turn he leans and bends; tail
   and ears follow late. Standing he shifts his weight, flicks an ear,
   blinks, breathes; he grazes (reach, tear, chew, a step on), looks up,
   scratches, shakes himself, lies down and gets up in the order his kind
   does, sleeps; alarmed the head goes up first.

     beastMove.actor(a, dt)      an actor of wildlife.js (or the arena's)
     beastMove.pose(rig, dt, c)  c: { x y z heading ground, ...what he is about }
     beastMove.mouth(rig, out)   between his teeth, in the world
     beastMove.busyLying(a)      lying or getting up: wildlife.js lets him
   One writer: the bones' matrices, in the mesh's own space.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.beastKit) return;
  const THREE = window.THREE, B = CBZ.beastKit.BONE;
  const PI = Math.PI, TAU = PI * 2, HALF = PI / 2, G0 = 9.81;
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, sqrt = Math.sqrt, atan2 = Math.atan2, hypot = Math.hypot, min = Math.min, max = Math.max;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ss(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function frac(x) { return x - Math.floor(x); }
  function wrap(a) { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; }
  function ease(cur, want, rate, dt) { return cur + (want - cur) * (1 - Math.exp(-rate * dt)); }
  function toward(cur, want, step) { return cur < want ? min(want, cur + step) : max(want, cur - step); }

  // ================================================================ GAITS
  /* off: a foot lands at phase -off (FL FR HL HR). up: v2/gh where the next
     gait begins. lift: of the leg's length. fold: how far the knee closes.
     flex: how far the back folds, hollow: how much of that it bends the other
     way. fling: a leg thrown on behind after it leaves, and out before it lands. */
  const WALK = [.75, .25, 0, .5];
  const GAITS = {
    horse: [{ off: WALK, duty: .64, lift: .09, fold: .95, up: .42 }, { off: [.5, 0, 0, .5], duty: .44, lift: .15, fold: 1.35, up: 1.5 }, { off: [.7, -.05, -.05, .25], duty: .36, lift: .16, fold: 1.45, up: 4 }, { off: [.69, -.11, .13, .25], duty: .25, lift: .19, fold: 1.75 }],
    cow: [{ off: [.78, .28, 0, .5], duty: .67, lift: .075, fold: .85, up: .42 }, { off: [.5, 0, 0, .5], duty: .48, lift: .12, fold: 1.15, up: 1.7 }, { off: [.71, -.17, .13, .25], duty: .32, lift: .15, fold: 1.4 }],
    // off the ground twice, gathered and stretched; a high knee
    deer: [{ off: WALK, duty: .63, lift: .12, fold: 1.05, up: .42 }, { off: [.5, 0, 0, .5], duty: .42, lift: .2, fold: 1.5, up: 1.4 }, { off: [.83, -.27, .16, .28], duty: .2, lift: .24, fold: 1.85, leap: 1 }],
    goat: [{ off: [.72, .22, 0, .5], duty: .64, lift: .1, fold: 1, up: .42 }, { off: [.5, 0, 0, .5], duty: .45, lift: .16, fold: 1.35, up: 1.5 }, { off: [.83, -.27, .16, .28], duty: .25, lift: .2, fold: 1.7, leap: .5 }],
    cat: [{ off: [.74, .24, 0, .5], duty: .67, lift: .1, fold: .8, up: .5 }, { off: [.5, 0, 0, .5], duty: .46, lift: .15, fold: 1.1, up: 1.4 }, { off: [.83, -.27, .16, .28], duty: .21, lift: .22, fold: 1.5, leap: .8, flex: 1.5 }],
    // a sighthound: off the ground twice a stride, stretched after the hinds and folded up after the fores
    greyhound: [{ off: [.74, .24, 0, .5], duty: .63, lift: .11, fold: .95, up: .45 }, { off: [.5, 0, 0, .5], duty: .42, lift: .18, fold: 1.4, up: 2.4 }, { off: [.86, -.25, .19, .30], duty: .2, lift: .30, fold: 1.8, leap: 1, flex: 2.3, hollow: .42, fling: .17 }],
    // the fore follows the hind of its side closely: they roll
    bear: [{ off: [.88, .38, 0, .5], duty: .65, lift: .09, fold: .7, up: .55 }, { off: [.93, .43, 0, .5], duty: .5, lift: .13, fold: .9, up: 1.3 }, { off: [.71, -.17, .13, .25], duty: .32, lift: .17, fold: 1.2, flex: 1.2 }],
    giraffe: [{ off: [.93, .43, 0, .5], duty: .66, lift: .1, fold: .8, up: .6 }, { off: [.71, -.17, .13, .25], duty: .3, lift: .15, fold: 1.3 }],
    // faster, he only walks faster
    elephant: [{ off: [.8, .3, 0, .5], duty: .7, lift: .075, fold: .6, up: .22 }, { off: [.84, .34, 0, .5], duty: .56, lift: .1, fold: .75 }],
    // hinds together past the fores
    hare: [{ off: [.6, .5, 0, .04], duty: .55, lift: .14, fold: .7, up: .5, flex: 1.2 }, { off: [.62, .5, -.02, .02], duty: .24, lift: .32, fold: 1, leap: 1.4, flex: 1.6 }],
    pig: [{ off: WALK, duty: .64, lift: .1, fold: .8, up: .45 }, { off: [.5, 0, 0, .5], duty: .45, lift: .16, fold: 1.1, up: 1.6 }, { off: [.71, -.17, .13, .25], duty: .3, lift: .18, fold: 1.3 }],
    ape: [{ off: [.8, .3, 0, .5], duty: .64, lift: .1, fold: .35, up: .6 }, { off: [.71, -.17, .13, .25], duty: .36, lift: .16, fold: .5 }],
  };
  const TABLES = new Map();
  function tableOf(D) {
    const k = D.gait || "cow", h = D.legLen, key = k + "|" + h.toFixed(3) + "|" + D.kg;
    let T = TABLES.get(key); if (T) return T;
    const gs = GAITS[k], Kq = D.withers / .62, fr = 1 / (G0 * h), cap = k === "greyhound" ? 3.6 : min(5.2, 2.05 * Math.pow(h, -.55));
    T = {
      gaits: gs.map(function (g, i) { return { name: k + i, off: g.off, duty: g.duty, lift: g.lift * h / Kq }; }), trans: [],
      vMove: .05 * sqrt(h), turnMove: .3, turnF: 1.25 * sqrt(Kq) / sqrt(h), settleRate: 2.4 / sqrt(max(.3, h)), restLift: .05 * h / Kq, restStep: .1 * h / Kq,
      passT: .32, reach: k === "elephant" ? .95 : k === "cat" ? 1.2 : k === "greyhound" ? 1.3 : k === "horse" ? 1.22 : 1.08,
      pick: function (G, v) {
        const F = v * v * fr; let i = G.gait || 0;
        while (i < gs.length - 1 && F > gs[i].up * 1.15) i++;
        while (i > 0 && F < gs[i - 1].up * .8) i--;
        return G.only != null ? min(G.only, gs.length - 1) : i;
      },
      // strides a second at v
      fOf: function (v) { const F = max(.012, v * v * fr), L = (2 + .3 * ss(.3, 1, F)) * h * Math.pow(F, .3); return min(cap, v / L); },
      // up quickly, over, and down gently
      swingAt: function (F, u, lift) { const q = u * (1.35 - .35 * u); return lift * sin(PI * min(1, q)) * (F.i < 2 ? 1 : .85); },
    };
    TABLES.set(key, T); return T;
  }

  // ================================================================ THE STANDING ANIMAL
  // everything about the skeleton that never changes, once a template
  function prepare(D) {
    if (D.ready) return D;
    const j = D.j, L = D.legs = [];
    D.legLen = j[D.legH[0]][1]; D.chestLeg = j[D.legF[1]][1];
    ["FL", "FR", "HL", "HR"].forEach(function (n, i) {
      const ids = B[n], fr = i < 2, s = i % 2 ? 1 : -1, P = fr ? D.footF : D.footH, q = {};
      const p = ids.map(function (b) { return j[b]; });
      const seg = function (a, b) { return { l: hypot(b[0] - a[0], b[1] - a[1]), a: atan2(b[1] - a[1], b[0] - a[0]) }; };
      q.front = fr; q.s = s; q.ids = ids; q.z = P[2] * s; q.px = P[0];
      const o = fr ? 1 : 0;                                                       // (the blade is its own)
      q.J = p[o]; q.A = seg(p[o], p[o + 1]); q.Bn = seg(p[o + 1], p[o + 2]); q.C = seg(p[o + 2], p[o + 3]);
      q.ank = [p[o + 3][0] - P[0], p[o + 3][1]];                                  // fetlock over the sole
      q.dev = atan2(P[0] - q.J[0], q.J[1]);                                       // how the whole leg stands
      q.top = fr ? p[0] : null; q.max = q.A.l + q.Bn.l + q.C.l;
      L.push(q);
    });
    D.K = D.withers / .62; if (typeof D.feet === "string") D.sole = D.feet; D.feet = [0, 1, 2, 3].map(function (i) { return { x: L[i].px, z: L[i].z, front: i < 2 }; });
    // the neck: from its root to the poll, and the head
    const n = [B.n0, B.n1, B.n2, B.head].map(function (b) { return j[b]; });
    D.neck = [0, 1, 2].map(function (i) { return { l: hypot(n[i + 1][0] - n[i][0], n[i + 1][1] - n[i][1]), a: atan2(n[i + 1][1] - n[i][1], n[i + 1][0] - n[i][0]) }; });
    const mo = D.head.mouth, hd = n[3]; D.mo = { l: hypot(mo[0] - hd[0], mo[1] - hd[1]), a: atan2(mo[1] - hd[1], mo[0] - hd[0]) };
    D.neckL = D.neck[0].l + D.neck[1].l + D.neck[2].l;
    D.graze = down(D, D.grazeY == null ? .012 * D.W : D.grazeY); D.drink = down(D, -.01 * D.W);
    D.tailA = [B.t0, B.t1, B.t2, B.t3].map(function (b) { return j[b]; });
    // what lies on the ground when he lies: half widths and the belly
    D.ready = true; return D;
  }
  /* the neck that brings the mouth to a height over the ground: its three
     bends, the head's own, and how far the forehand must come down for it */
  function down(D, y) {
    const ha = D.head.ang, want = D.grazeHead == null ? max(ha, 1.12) : D.grazeHead;
    const at = function (k, dr) { let a = 0, h = D.j[B.n0][1] - dr; const W = [.62, .24, .14]; for (let i = 0; i < 3; i++) { a -= k * W[i]; h += sin(D.neck[i].a + a) * D.neck[i].l; } return h + sin(D.mo.a + ha - want) * D.mo.l; };
    let best = [2.4, 0]; const kM = D.neckMax || 2.1;
    for (let dr = 0; dr <= .5; dr += .02) { let hit = 0; for (let k = 0; k <= kM; k += .03) if (at(k, dr * D.W) <= y) { hit = k; break; } if (hit || dr >= .5) { best = [hit || kM, dr * D.W]; break; } }
    return { k: best[0], drop: best[1], head: want - ha };                        // (the head turned this much further down, in the world)
  }

  // ================================================================ MATRICES
  // rows are written straight into the bones: [R | p] in the mesh's space
  function put(b, r, x, y, z) {
    const e = b.matrixWorld.elements;
    e[0] = r[0]; e[1] = r[3]; e[2] = r[6]; e[4] = r[1]; e[5] = r[4]; e[6] = r[7]; e[8] = r[2]; e[9] = r[5]; e[10] = r[8]; e[12] = x; e[13] = y; e[14] = z;
  }
  // R = Ry(yaw) Rz(pitch) Rx(roll)
  function rot(o, yaw, pitch, roll) {
    const cy = cos(yaw), sy = sin(yaw), cz = cos(pitch), sz = sin(pitch), cx = cos(roll), sx = sin(roll);
    o[0] = cy * cz; o[1] = -cy * sz * cx + sy * sx; o[2] = cy * sz * sx + sy * cx;
    o[3] = sz; o[4] = cz * cx; o[5] = -cz * sx;
    o[6] = -sy * cz; o[7] = sy * sz * cx + cy * sx; o[8] = -sy * sz * sx + cy * cx;
    return o;
  }
  function mul(o, a, b) {
    for (let r = 0; r < 9; r += 3) { const x = a[r], y = a[r + 1], z = a[r + 2]; o[r] = x * b[0] + y * b[3] + z * b[6]; o[r + 1] = x * b[1] + y * b[4] + z * b[7]; o[r + 2] = x * b[2] + y * b[5] + z * b[8]; }
    return o;
  }
  const M0 = new Float64Array(9), M1 = new Float64Array(9), M2 = new Float64Array(9), M3 = new Float64Array(9);
  const V = [0, 0, 0];
  // where a point of the standing animal is, carried by bone b
  function carry(rig, b, p, out) {
    const e = rig.bones[b].matrixWorld.elements, j = rig.D.j[b], x = p[0] - j[0], y = p[1] - j[1], z = p[2] - j[2];
    out[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    return out;
  }
  function read(rig, b, o) { const e = rig.bones[b].matrixWorld.elements; o[0] = e[0]; o[1] = e[4]; o[2] = e[8]; o[3] = e[1]; o[4] = e[5]; o[5] = e[9]; o[6] = e[2]; o[7] = e[6]; o[8] = e[10]; return o; }
  // bone b hangs on bone pa and turns by R in pa's frame
  function hang(rig, b, pa, R) { carry(rig, pa, rig.D.j[b], V); read(rig, pa, M2); mul(M3, M2, R); put(rig.bones[b], M3, V[0], V[1], V[2]); }
  function bend(rig, b, pa, yaw, pitch, roll) { hang(rig, b, pa, rot(M1, yaw, pitch, roll)); }

  // ================================================================ ONE LEG
  const O2 = [0, 0], U1 = [0, 0, 0];
  function ik(jx, jy, tx, ty, a, b, side) {
    const dx = tx - jx, dy = ty - jy, d = clamp(hypot(dx, dy), abs(a - b) + 1e-4, a + b - 1e-4), base = atan2(dy, dx);
    const A = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), t = base + side * A;
    O2[0] = t; O2[1] = atan2(jy + sin(base) * d - jy - a * sin(t), jx + cos(base) * d - jx - a * cos(t));
    return O2;
  }
  const LEGA = [0, 0, 0, 0];                                                       // the four bones' angles in the leg's plane
  /* solve: the joint J (its place now), the sole at (tx, ty) under it in the
     leg's plane; su the swing (0..1 as a hump), late 0..1 rolling off the toe */
  function solve(q, jx, jy, tx, ty, u, fold, foot) {
    const A = q.A, Bn = q.Bn, C = q.C, ch = cos(foot), sh = sin(foot);
    const fx = tx + q.ank[0] * ch - q.ank[1] * sh, fy = ty + q.ank[0] * sh + q.ank[1] * ch;      // the fetlock
    const d = hypot(fx - jx, fy - jy);
    if (q.front) {
      // the knee: straight under weight, closed in the swing
      const bow = C.a - Bn.a; let k = fold * sin(PI * Math.pow(u, .75));
      const reachAt = function (k) { return sqrt(Bn.l * Bn.l + C.l * C.l + 2 * Bn.l * C.l * cos(bow - k)); };
      let r = reachAt(k);
      if (d > (A.l + r) * .998) { k = min(k, bow); r = Bn.l + C.l; k = bow; }
      const S = ik(jx, jy, fx, fy, A.l, r, -1), be = S[1] - atan2(C.l * sin(bow - k), Bn.l + C.l * cos(bow - k));
      LEGA[0] = S[0]; LEGA[1] = be; LEGA[2] = be + bow - k;
    } else {
      // hock and stifle go together: the cannon leans with the leg, and folds
      const dev = atan2(fx - jx, jy - fy) - atan2(q.px + q.ank[0] - q.J[0], q.J[1] - q.ank[1]);
      let g = C.a + dev * (q.flat ? .25 : .55) - fold * .62 * sin(PI * Math.pow(u, .7)) + fold * .22 * ss(.55, .95, u) * (1 - ss(.95, 1, u));
      if (q.flat && dev < 0 && u === 0) g += dev * .9;
      const m = (A.l + Bn.l) * .997;
      let ax = fx - C.l * cos(g), ay = fy - C.l * sin(g);
      if (hypot(ax - jx, ay - jy) > m) {                                          // stretched: the cannon points to the hip as far as it must
        const D = min(d, m + C.l - 1e-4), back = atan2(jy - fy, jx - fx), w = Math.acos(clamp((C.l * C.l + D * D - m * m) / (2 * C.l * D), -1, 1));
        g = back - w + PI; ax = fx - C.l * cos(g); ay = fy - C.l * sin(g);
      }
      const S = ik(jx, jy, ax, ay, A.l, Bn.l, 1);
      LEGA[0] = S[0]; LEGA[1] = S[1]; LEGA[2] = g;
    }
    LEGA[3] = foot;
    return LEGA;
  }
  /* write a leg from its angles: bone by bone down the plane that leans by
     `lean` about the line of travel and is turned by `yaw` */
  function setLeg(rig, q, jx, jy, jz, a, lean, yaw) {
    const D = rig.D, o = q.front ? 1 : 0, cl = cos(lean), sl = sin(lean), cy = cos(yaw), sy = sin(yaw), S = [q.A, q.Bn, q.C];
    let x = jx, y = jy, z = jz;
    for (let i = 0; i < 4; i++) {
      const t = i < 3 ? a[i] - S[i].a : a[3], c = cos(t), s = sin(t), b = q.ids[i + o], r = M0;
      // Ry(yaw) Rx(lean) Rz(t)
      const m0 = c, m1 = -s, m3 = cl * s, m4 = cl * c, m5 = -sl, m6 = sl * s, m7 = sl * c, m8 = cl;
      r[0] = cy * m0 + sy * m6; r[1] = cy * m1 + sy * m7; r[2] = sy * m8; r[3] = m3; r[4] = m4; r[5] = m5; r[6] = -sy * m0 + cy * m6; r[7] = -sy * m1 + cy * m7; r[8] = cy * m8;
      put(rig.bones[b], r, x, y, z);
      if (i < 3) { const j0 = D.j[b], j1 = D.j[q.ids[i + o + 1]], dx = j1[0] - j0[0], dy = j1[1] - j0[1]; x += r[0] * dx + r[1] * dy; y += r[3] * dx + r[4] * dy; z += r[6] * dx + r[7] * dy; }
    }
  }

  // ================================================================ STATE
  function state(rig) {
    const seed = rig.seed * 7919 + 13; let s = seed % 2147483647 || 1;
    const rnd = function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    prepare(rig.D);
    return rig.st = { rnd: rnd, G: CBZ.quadGait.create(rig.D, tableOf(rig.D)), v: 0, turn: 0, px: null, pz: 0, ph: 0, stood: 0, gF: 0, gH: 0, lean: 0,
      nk: 0, hd: 0, ny: 0, hy: 0, hr: 0, look: 0, lookP: 0, lookT: 1 + rnd() * 3, lookTo: 0, gr: 0, chew: 0, bite: 0, jaw: 0, ears: [0, 0], earT: [rnd() * 3, rnd() * 3], earK: [0, 0], earF: 0,
      blink: 0, blinkT: 1 + rnd() * 4, sleep: 0, br: rnd() * 6, lF: 0, lH: 0, lying: 0, act: null, aT: 0, aD: 0, aS: 1, actT: 4 + rnd() * 14, ty: [0, 0, 0, 0], tz: [0, 0, 0, 0], tv: [0, 0, 0, 0, 0, 0, 0, 0], sw: rnd() * 4, sws: 0,
      shift: 0, shiftT: 2 + rnd() * 5, shiftTo: 0, up: 0, fl: 0, flS: 1, flX: 0, rear: 0, crouch: 0, gore: 0, gait: 0, hurt: [0, 0, 0, 0], wake: 0, lod: 0, lodT: 0, bank: 0, tr: [0, 0, 0, 0], trT: rnd() * 9, dead: 0, shake: 0, shakeH: 0, yawn: 0, scr: null, side: 0, stot: 0 };
  }

  // the rise of one end over its feet: vaulting at the walk, sprung at the trot, flying between
  function endLift(G, a, b, f, walk, Av, Ac, sc) {
    const M = G.mix, d = M.duty; let c = 0, any = 0, t1 = 9, t2 = 9;
    for (let k = 0; k < 2; k++) { const p = frac(G.phase + M.off[k ? b : a]); if (p < d) { any = 1; c += sin(PI * p / d); } else { t1 = min(t1, p - d); t2 = min(t2, 1 - p); } }
    if (any) { c = min(1, c); return walk * Av * c - (1 - walk) * Ac * c; }
    // (never longer off the ground than a real one, also when it stops out of a gallop and the beat is slow for a moment)
    const T = (1 - d) / max(.3, f), q = T > .26 ? .26 / T : 1; return .5 * G0 * (t1 / max(.3, f)) * (t2 / max(.3, f)) * q * q / sc;
  }
  // what he hears under his own feet: a road rings, turf does not
  const GROUND = function (x, z) { const G = CBZ.ground; if (!CBZ.game || CBZ.game.mode !== "city") return "dirt"; for (const k in CBZ.courses || {}) { const C = CBZ.courses[k], b = C.box; if (b && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return C.surface === "sand" ? "sand" : "track"; } return (G && G.at && G.at(x, z)) || "dirt"; };
  const _g = {}; let gFn = null, gS = 1, gY = 0;
  // what kind of foot it is, and how long, by its weight (systems/ground_marks.js)
  const PRINT = { hoof: ["hoof", .13, 500], cloven: ["cloven", .115, 600], column: ["pad", .44, 5000], paw: ["paw", .125, 150], bear: ["paw", .19, 200], hare: ["paw", .045, 4], hand: ["bare", .28, 160] };
  function tread(G, D, sc, c) {
    const P = PRINT[D.sole], K = G.mark || (G.mark = { kind: "", size: 0, sc: 1, who: 1 }); if (!P) return; if (c.wet && c.wet.d > .08 || c.dead) { K.kind = ""; return; }
    K.kind = D.gait === "giraffe" ? "cloven" : P[0]; K.size = P[1] * Math.pow((D.kg || P[2]) / P[2], .33); K.sc = sc;
    const R = CBZ.player; K.who = R && R._mountedAnimal && hypot(R.pos.x - c.x, R.pos.z - c.z) < 1.5 ? 0 : 1;                                          // (his own horse's trail lasts as long as his own)
  }
  _g.f = function (x, z) { const y = gFn(x * gS, z * gS); return y == null || !isFinite(y) ? null : y / gS; };

  // ================================================================ THE POSE
  function pose(rig, dt, c) {
    const D = rig.D, st = rig.st || state(rig), G = st.G, T = rig.D, h = c.heading, kM = rig.mesh.scale.x * (rig.group.scale.x || 1), sc = kM;
    dt = clamp(dt, 1e-4, .1);
    const gx = c.x / sc, gz = c.z / sc, W = D.withers;
    if (st.px == null || hypot(gx - st.px, gz - st.pz) > 3 * W + 14 * dt / sc) { st.px = gx; st.pz = gz; st.ph = h; st.v = 0; st.turn = 0; gFn = c.ground; gS = sc; gY = c.y; CBZ.quadGait.reset(G, gx, gz, h, c.ground ? _g.f : null, c.y / sc); }
    const dx = gx - st.px, dz = gz - st.pz, dh = wrap(h - st.ph), hm = st.ph + dh / 2, vm = (dx * cos(hm) + dz * sin(hm)) / dt, vs = (dz * cos(hm) - dx * sin(hm)) / dt;
    st.px = gx; st.pz = gz; st.ph = h;
    st.v = ease(st.v, vm, 14, dt); G.vl = ease(G.vl || 0, vs, 12, dt); st.turn = ease(st.turn, dh / dt, 10, dt);
    const v = abs(st.v) < 1e-3 ? 0 : st.v, av = abs(v);

    // ---- lying: what is asked for, and in which order his kind goes down and comes up
    lie(st, D, dt, c);
    const lF = st.lF, lH = st.lH, lk = max(lF, lH), dead = st.dead = toward(st.dead, c.dead ? 1 : 0, dt * 3);
    // ---- the feet
    gFn = c.ground; gS = sc; gY = c.y;
    const leapK = (G.gait != null && GAITS[D.gait][G.gait].leap) || 0;
    G.only = c.stot > 0 ? 9 : null;
    const single = ss(.4, 2.2, v * v / (G0 * D.legLen)) * .55;
    for (let i = 0; i < 4; i++) G.D === D && (D.feet[i].z = D.legs[i].z * (1 - single));
    if (lk < .04) {
      if (st.lay) { st.lay = false; CBZ.quadGait.reset(G, gx, gz, h, c.ground ? _g.f : null, c.y / sc); }
      tread(G, D, sc, c); CBZ.quadGait.step(G, dt, vm * .5 + v * .5, st.turn, gx, gz, h, c.ground ? _g.f : null, c.y / sc);
    } else st.lay = true;
    if ((CBZ.horseSound || CBZ.hoofDirt) && D.kg > 25 && (D.gait === "horse" || D.gait === "greyhound" || D.gait === "cow" || D.gait === "deer")) { const w = st.wasUp || (st.wasUp = [0, 0, 0, 0]); for (let i = 0; i < 4; i++) { const q = G.feet[i].sw ? 1 : 0; if (c.wet && c.wet.d > .08) { if (w[i] !== q && c.wet.k < .9 && av * sc > 1 && !dead && CBZ.waterSplashAt && CBZ.camera && hypot(CBZ.camera.position.x - gx * sc, CBZ.camera.position.z - gz * sc) < 60) { const F = G.feet[i], ch = cos(h), sh = sin(h); CBZ.waterSplashAt((gx + F.lx * ch - F.lz * sh) * sc, c.wet.sea, (gz + F.lx * sh + F.lz * ch) * sc, .22 + min(.5, av * sc * .05)); } } else if (!w[i] && q && av * sc > 3.5 && CBZ.hoofDirt && !dead) { const F = G.feet[i], ch = cos(h), sh = sin(h); CBZ.hoofDirt.off((gx + F.lx * ch - F.lz * sh) * sc, c.y, (gz + F.lx * sh + F.lz * ch) * sc, h, av * sc, D.kg, st.on, i > 1); } if (w[i] && !q && av > .3 && CBZ.horseSound && !c.wet) CBZ.horseSound.step(gx * sc, gz * sc, av * sc, D.kg, st.hard); w[i] = q; } st.hardT = (st.hardT || 0) - dt; if (st.hardT < 0) { st.hardT = .4; st.on = GROUND(gx * sc, gz * sc); st.hard = st.on === "asphalt" || st.on === "setts"; if (D.gait === "horse" && !dead && CBZ.horseSound) { st.blown = clamp((st.blown || 0) + (av * sc > 9 ? .03 : -.02), 0, 1); if (st.rnd() < (c.alert > .5 ? .035 : .0025)) CBZ.horseSound.voice("neigh", gx * sc, gz * sc); else if (st.rnd() < .006 + (av * sc < 3 ? st.blown * .5 : 0)) CBZ.horseSound.voice(st.rnd() < .5 ? "snort" : "blow", gx * sc, gz * sc); } } }
    const M = G.mix, f = M.f || 1, ph = G.phase, walk = M.w[0], fast = G.gait != null ? 1 - walk : 0;
    const mv = st.mv = ease(st.mv || 0, av > G.T.vMove || abs(G.vl) > G.T.vMove * 2 ? 1 : 0, 7, dt), run = M.w[M.w.length - 1] * mv * (GAITS[D.gait].length > 1 && D.gait !== "elephant" ? 1 : 0);

    // ---- the trunk over them
    const hL = D.legLen, Av = .022 * hL * mv * (D.gait === "elephant" ? .5 : 1), Ac = .03 * hL * mv;
    let uF = mv > .01 ? endLift(G, 0, 1, f, walk, Av, Ac, sc) * mv : 0, uH = mv > .01 ? endLift(G, 2, 3, f, walk, Av, Ac, sc) * mv : 0;
    if (D.gait === "elephant") { uF = min(uF, Av); uH = min(uH, Av); }
    let a0 = 0, n0 = 0, a1 = 0, n1 = 0;
    for (let i = 0; i < 4; i++) { const F = G.feet[i]; if (!F.sw) { if (i < 2) { a0 += F.ly; n0++; } else { a1 += F.ly; n1++; } } }
    if (n0) st.gF = ease(st.gF, a0 / n0, 9, dt); if (n1) st.gH = ease(st.gH, a1 / n1, 9, dt);
    // standing: the weight goes from one side to the other, a hind leg rests
    st.shiftT -= dt; if (st.shiftT <= 0) { st.shiftT = 4 + st.rnd() * 9; st.shiftTo = st.rnd() < .3 ? 0 : st.rnd() < .5 ? -1 : 1; }
    st.shift = ease(st.shift, (mv > .1 ? 0 : st.shiftTo), 1.6, dt);
    const shp = sin(ph * TAU), sway = walk * mv * (D.sway == null ? .7 : D.sway);
    st.crouch = ease(st.crouch, c.crouch || 0, 5, dt); st.up = ease(st.up, c.alert || 0, 7, dt); st.rear = ease(st.rear, c.rear || 0, 11, dt); st.gore = ease(st.gore, c.gore || 0, 14, dt);
    st.fl = c.flinch ? 1 : st.fl * Math.exp(-5 * dt); if (c.flinch) { st.flS = c.flinchS || 1; st.flX = c.flinchX || 0; }
    const g1 = GAITS[D.gait][G.gait || 0]; let flex = (g1.flex || 1) * .2 * run * cos(TAU * (ph - gather(M))) * (D.stiff == null ? 1 : D.stiff); if (flex < 0 && g1.hollow) flex *= g1.hollow;
    // a head down to the ground draws the forehand after it when the neck is short of it
    const gr = st.gr, dk = c.drink ? D.drink : D.graze, drop = dk.drop * gr;
    const Lb = D.j[B.n0][0] - D.j[B.pelvis][0], cr = st.crouch * .16 * W;
    let yF = uF + st.gF - drop - cr - .03 * W * run - .2 * W * (st.bow = ease(st.bow || 0, c.bow || 0, 10, dt)), yH = uH + st.gH - cr * .8 - .02 * W * run;
    if (c.kick) yH += .13 * W * sin(PI * clamp(c.kick, 0, 1));                    // (the croup goes up with the heels)
    // lying: the trunk goes down on its breast
    const LY = lyingAt(D); yF = lerp(yF, LY.F + st.gF, lF); yH = lerp(yH, LY.H + st.gH, lH);
    // legs that would not reach pull the trunk down
    if (lk < .5 && (mv + abs(yF - yH) > .01 || st.pull > .002)) { const need = reach(rig, st, yF, yH); st.pull = ease(st.pull || 0, need, need > (st.pull || 0) ? 14 : 1.2, dt); yF -= st.pull; yH -= st.pull; } else { st.pull = ease(st.pull || 0, 0, 8, dt); yF -= st.pull; yH -= st.pull; }
    const pitch = atan2(yF - yH, Lb), rear = st.rear;
    st.lean = ease(st.lean, clamp(Math.atan(v * sc * st.turn / G0), -.42, .42) * mv, 8, dt);
    const roll = st.lean + .03 * sway * shp + .02 * st.shift * (1 - lk) + st.shake * 1 + .1 * st.fl * st.flS, bendY = clamp(-st.turn * .16, -.32, .32) * (1 - lk);
    const yawP = .035 * sway * shp, pz = (.012 * sway * shp + .014 * st.shift * (1 - lk)) * W;
    // the hindquarters
    const J = D.j, ra = rear * (D.rearA || .75), hipX = J[D.legH[0]][0], hipY = J[D.legH[0]][1];
    let px = J[B.pelvis][0] + .05 * W * flex, py = J[B.pelvis][1] + yH, pr = pitch + flex * .85 + ra;
    if (ra > .001) { const ox = J[B.pelvis][0] - hipX, oy = J[B.pelvis][1] - hipY; px = hipX - .16 * W * rear + ox * cos(ra) - oy * sin(ra); py = hipY + yH - .1 * W * rear + ox * sin(ra) + oy * cos(ra); }
    const br = breathe(st, D, dt, av, c);
    const SW = c.swat, wA = SW ? ss(0, .3, SW.k) * (1 - ss(.36, .5, SW.k)) : 0, wB = SW ? ss(.36, .52, SW.k) * (1 - ss(.62, 1, SW.k)) : 0, tw = SW ? SW.s * (.26 * wB - .17 * wA) : 0, tr = SW ? SW.s * (.1 * wB - .16 * wA) : 0;
    if (SW) { px += (.07 * wB - .06 * wA) * W; py -= .035 * W * wA; pr += .1 * wA - .03 * wB; }
    rot(M0, yawP - bendY * .5, pr, roll * .85); put(rig.bones[B.pelvis], M0, px, py, pz);
    bend(rig, B.loin, B.pelvis, bendY * .55 - yawP + tw * .4, -flex * .75, roll * .05 + tr * .4);
    bend(rig, B.chest, B.loin, bendY * .45 - yawP * .8 + tw * .6, -flex * .75, roll * .1 - .025 * sway * shp + tr * .6);
    // the ribs with each breath (the chest bone's sides and depth), and what the belly holds
    { const e = rig.bones[B.chest].matrixWorld.elements, l = rig.bones[B.loin].matrixWorld.elements, k = 1 + br * .022, bl = (rig.belly || 1) * (1 + br * .012); for (let i = 8; i < 11; i++) { e[i] *= k; l[i] *= bl; } }

    // ---- the legs
    legs(rig, st, D, G, dt, c, { yF: yF, lF: lF, lH: lH, rear: rear, run: run, mv: mv, walk: walk, roll: roll, yaw: bendY, LY: LY });
    // ---- neck, head, jaw, ears, tail
    neck(rig, st, D, dt, c, { ph: ph, walk: walk, run: run, mv: mv, flex: flex, pitch: pr - flex * 1.5, lk: lk, av: av, sc: sc, h: h, br: br, roll: roll });
    tail(rig, st, D, dt, c, { run: run, mv: mv, pr: pr, ph: ph, walk: walk });
    return st;
  }
  // the middle of the gathered flight: the back at its roundest
  function gather(M) { const d = M.duty, o = M.off, l = max(frac(-o[0]), frac(-o[1])) + d; let k = min(frac(-o[2]), frac(-o[3])); while (k < l) k += 1; return frac((l + k) / 2); }
  function breathe(st, D, dt, av, c) {
    // breaths a minute by weight (53 kg^-0.26), three times it out of breath
    st.puff = ease(st.puff || 0, clamp(av / (2.6 * sqrt(D.legLen)) - .4, 0, 1), av > 1 ? .5 : .12, dt);
    const r = 53.5 * Math.pow(D.kg, -.26) / 60 * (1 + 3 * st.puff) * (st.sleep > .5 ? .6 : 1);
    st.br = (st.br + dt * r * TAU) % TAU; const s = sin(st.br);
    return (s > 0 ? s : s * .7) * (.8 + 1.2 * st.puff);
  }
  // how far the trunk must come down for the feet that stand to be reached
  function reach(rig, st, yF, yH) {
    const D = rig.D, G = st.G; let need = 0;
    for (let i = 0; i < 4; i++) {
      const F = G.feet[i], q = D.legs[i]; if (F.sw) continue;
      const jy = q.J[1] + (q.front ? yF : yH), dx = F.lx + q.ank[0] - q.J[0], dz = F.lz - q.z, m = q.max * .985, room = m * m - dx * dx - dz * dz;
      const y = room > 0 ? sqrt(room) : 0; if (q.front) { const s = clamp((atan2(F.lx - q.J[0], q.J[1]) - q.dev) * (D.blade || .5), -.36, .36), t = D.j[q.ids[0]], rx = q.J[0] - t[0], ry = q.J[1] - t[1]; const X = t[0] + cos(s) * rx - sin(s) * ry, Y = t[1] + sin(s) * rx + cos(s) * ry + yF, ex = F.lx + q.ank[0] - X, r2 = m * m - ex * ex - dz * dz; need = max(need, Y - F.ly - q.ank[1] - (r2 > 0 ? sqrt(r2) : 0)); } else need = max(need, jy - (F.ly + q.ank[1]) - y);
    }
    return clamp(need, 0, .3 * D.withers);
  }

  // ================================================================ LEGS
  const TA = [0, 0, 0, 0];
  function legs(rig, st, D, G, dt, c, k) {
    const g = GAITS[D.gait], gi = G.gait || 0, foldG = g[gi].fold;
    st.fold = ease(st.fold == null ? foldG : st.fold, k.mv > .1 ? foldG : .7, 6, dt);
    for (let i = 0; i < 4; i++) {
      const q = D.legs[i], F = G.feet[i], fr = q.front, L = fr ? k.lF : k.lH, hurt = st.hurt[i];
      let tx = F.lx, ty = F.ly, tz = F.lz, u = F.sw ? F.u : 0, foot = 0;
      if (u && g[gi].fling) tx += g[gi].fling * k.run * D.W * ((fr ? 1 : .5) * sin(PI * clamp((u - .58) / .42, 0, 1)) - (fr ? .5 : 1.25) * sin(PI * clamp(u / .34, 0, 1)));
      if (hurt > .02 && k.mv < .3) ty += .12 * D.legLen * hurt;                   // it does not bear on the hurt one
      const dev = atan2(tx - q.J[0], q.J[1]) - q.dev;
      if (F.sw) foot = -.95 * st.fold * sin(PI * Math.pow(u, .62)) * (1 - ss(.62, .95, u)) + .28 * k.mv * sin(PI * ss(.55, 1, u));
      else if (k.mv > .05) foot = -max(0, -dev - .16) * (D.feet === "column" ? .8 : 1.5) * k.mv;      // off the toe
      // rolling over the toe the sole's middle comes up
      if (foot < 0 && !F.sw) ty += sin(-foot) * D.toe;
      // the forehand off the ground (rearing): the fore feet hang
      if (fr && k.rear > .02) { const w = ss(0, .35, k.rear), P = c.paw && (c.paw === q.s || c.paw === 2) ? 1 : 0, wx = q.J[0] + (.18 + .3 * P * sin((c.pawT || 0) * PI)) * D.W, wy = (.42 + .3 * k.rear + .15 * P) * D.W + (P ? -.35 * D.W * ss(.5, 1, c.pawT || 0) : 0) + (i ? .05 : 0) * D.W; tx = lerp(tx, wx, w); ty = lerp(ty, wy, w); u = lerp(u, .5, w); foot = lerp(foot, -.9, w); }
      if (c.swat && fr && q.s === c.swat.s) { const K = c.swat.k, w = ss(0, .16, K) * (1 - ss(.66, .96, K)), g1 = ss(.34, .52, K), lo = c.swat.low || 0, ax = q.J[0] + lerp(-.02, .5, g1) * D.W, ay = lerp(.42, lerp(.4, .03, lo), g1) * D.W, az = q.s * lerp(.46, -.2 + .25 * lo, g1) * D.W; tx = lerp(tx, ax, w); ty = lerp(ty, ay, w); tz = lerp(tz, az, w); u = lerp(u, .45 * (1 - .6 * g1), w); foot = lerp(foot, lerp(-1.1, -.2, g1), w); }
      if (c.kick && !fr) { const w = sin(PI * clamp(c.kick, 0, 1)), wd = ss(0, .35, c.kick); tx = lerp(tx, q.J[0] - q.max * (.35 + .55 * wd), w); ty = lerp(ty, .55 * D.legLen, w); foot = lerp(foot, -1.1, w); }
      let jx, jy, jz, leanA = 0;
      if (fr) {
        // the blade swings against the ribs and slides up under the weight
        const s0 = clamp(dev * (D.blade || .5), -.36, .36) * (1 - L), slide = (D.bladeUp || .012) * D.W * (F.sw ? -.5 * sin(PI * u) : 1) * k.mv * (1 - k.run * .5);
        const top = D.j[q.ids[0]], e = rot(M1, 0, s0, 0); carry(rig, B.chest, top, V); read(rig, B.chest, M2); mul(M3, M2, e);
        put(rig.bones[q.ids[0]], M3, V[0] + M3[1] * slide, V[1] + M3[4] * slide, V[2] + M3[7] * slide);
        carry(rig, q.ids[0], q.J, V);
      } else carry(rig, B.pelvis, q.J, V);
      jx = V[0]; jy = V[1]; jz = V[2];
      // lying his feet go with him
      if (L > .001) { tz = lerp(tz, q.z, L); }
      const ddy = jy - ty, ddz = tz - jz; leanA = -atan2(ddz, max(.02, ddy));
      const A = solve(q, jx, jy, tx, jy - hypot(ddy, ddz), u, st.fold * (1 + .3 * hurt), foot);
      TA[0] = A[0]; TA[1] = A[1]; TA[2] = A[2]; TA[3] = A[3];
      if (L > .001) {
        const P = k.LY[fr ? "front" : "hind"], w = L, s = fr ? 0 : 1;
        // the folding goes knee first, then the leg under him
        for (let n = 0; n < 4; n++) TA[n] += wrap(P[n] - TA[n]) * w;
        leanA = lerp(leanA, -q.s * P[4] * (s && q.s * st.side > 0 ? 1.7 : 1), L);
      }
      if (st.scr && i === st.scr.leg) scratchLeg(st, q, TA, D);
      setLeg(rig, q, jx, jy, jz, TA, leanA, fr ? k.yaw * .3 : -k.yaw * .3);
    }
  }
  function scratchLeg(st, q, A, D) {
    // a hind foot at the ear or the ribs
    const w = st.scr.k, t = st.aT; A[0] = lerp(A[0], -.35, w); A[1] = lerp(A[1], -2.75, w); A[2] = lerp(A[2], .35 + .22 * sin(t * 38), w); A[3] = lerp(A[3], .5, w);
  }

  // ================================================================ LYING
  /* the folded animal, once a template: how far each end comes down, and the
     bones' angles. Hoofed: knees under him, cannons back along the forearm,
     hind feet out beside the belly. A cat or a bear: forearms flat before it. */
  function lyingAt(D) {
    if (D.lyp) return D.lyp;
    const W = D.W, f = D.legs[0], h = D.legs[2], cat = D.lie === "cat", r = .035 * W;
    const F = -(D.briskY == null ? D.belly : D.briskY) + .012 * W, H = -(D.belly) + .03 * W;
    const sy = f.J[1] + F, hy = h.J[1] + H;
    // the elbow on the ground behind the shoulder, the forearm along the ground
    const eb = -PI + Math.asin(clamp((sy - r * 1.6) / f.A.l, -1, 1));
    let front, hind;
    if (cat) front = [eb, atan2(-r * .4, f.Bn.l), 0, 0, .12];
    else {
      const ey = sy + sin(eb) * f.A.l, fa = -Math.asin(clamp((ey - r) / f.Bn.l, -1, 1));
      front = [eb, fa, fa - PI + .12 > -PI ? fa - PI + .14 : -PI + .06, -2.6, .1];
    }
    // the stifle up by the flank, the hock on the ground, the cannon forward
    const ta = -Math.asin(clamp((hy - (cat ? .2 : .17) * W) / h.A.l, -.95, .95)), ky = hy + sin(ta) * h.A.l, tb = -PI + Math.asin(clamp((ky - r * 1.5) / h.Bn.l, -1, 1));
    hind = [ta, tb, -.05, .1, cat ? .3 : .34];
    return D.lyp = { F: F, H: H, front: front, hind: hind };
  }
  function lie(st, D, dt, c) {
    const want = c.lie ? 1 : 0, T = (D.lieT || 1.6) * Math.pow(D.kg / 300, .12), k = dt / T;
    // cattle, deer, sheep: down on the knees first, up on the hind legs first.
    // horse: down knees first, up on the forelegs first. cat, bear: sits, then lies; the forehand comes up first.
    const sits = D.lie === "cat", upF = sits || D.lie === "horse";
    if (want) {
      st.side = st.side || (st.rnd() < .5 ? -1 : 1);
      if (sits) { st.lH = toward(st.lH, 1, k * 1.3); if (st.lH > .75 && c.lie !== 2) st.lF = toward(st.lF, 1, k * 1.3); }
      else { st.lF = toward(st.lF, st.lH > .2 ? 1 : .8, k * 1.4); if (st.lF > .62) st.lH = toward(st.lH, 1, k * 1.2); }
    } else if (st.lF > 0 || st.lH > 0) {
      const q = k * (c.hurry ? 3 : 1.25);
      if (upF) { st.lF = toward(st.lF, 0, q); if (st.lF < .35) st.lH = toward(st.lH, 0, q); }
      else { st.lH = toward(st.lH, 0, q); if (st.lH < .35) st.lF = toward(st.lF, 0, q); }
      if (!st.lF && !st.lH) st.side = 0;
    }
  }

  // ================================================================ NECK AND HEAD
  function neck(rig, st, D, dt, c, k) {
    // eating: down, tear, chew, a look round now and then
    const eat = c.graze && k.mv < .75 ? 1 : c.drink ? 1 : 0;
    if (eat) {
      st.gT = (st.gT || 0) - dt;
      if (st.gT <= 0) { st.gUp = !st.gUp && st.rnd() < (D.wary == null ? .3 : D.wary); st.gT = st.gUp ? 1.2 + st.rnd() * 2.6 : 3 + st.rnd() * 6; }
    } else st.gUp = false;
    const down = eat && !(st.gUp && !c.drink) && st.up < .4 ? 1 : 0;
    st.gr = toward(st.gr, down, dt * (down ? .95 : c.alert > .5 ? 3.5 : 1.2) / Math.pow(max(.4, D.neckL), .3));
    const gr = ss(0, 1, st.gr), P = c.drink ? D.drink : D.graze;
    // where he looks: at what he heard or fears, else about him
    st.lookT -= dt;
    if (st.lookT <= 0) { st.lookT = 1.5 + st.rnd() * 5; st.lookTo = st.rnd() < .45 ? 0 : (st.rnd() - .5) * 1.6; st.lookPT = (st.rnd() - .5) * .3; }
    let ly = k.mv > .2 ? st.lookTo * .25 : st.lookTo, lp = st.lookPT || 0;
    if (c.lookYaw != null) { ly = clamp(c.lookYaw, -1.5, 1.5); lp = clamp(c.lookPitch || 0, -.5, .5); }
    if (down) { ly = .22 * sin(st.br * .37 + rig.seed) + clamp(st.turn, -.4, .4); lp = 0; }
    if (st.sleep > .3) { ly = lerp(ly, D.lie === "cat" ? .3 : 1.15 * (st.side || 1), st.sleep); }
    st.look = ease(st.look, ly, c.lookYaw != null ? 6 : 2.6, dt); st.lookP = ease(st.lookP, lp, 4, dt);
    // the nod: up as the forehand comes down, against the stride (a rider's rein feels it)
    const nod = (D.nod == null ? .06 : D.nod) * k.walk * k.mv * sin(2 * TAU * k.ph + 1.2) - (D.runNod || .1) * k.run * cos(TAU * (k.ph - gather(st.G.mix)));
    // carriage
    const car = (D.carry || 0) * (1 - gr) + (.22 * st.up - (D.runNeck == null ? .22 : D.runNeck) * k.run - .5 * st.crouch) * (1 - gr) - 1.15 * st.gore - (c.low || 0);
    let n0 = car * .55 - gr * P.k * .62 - .5 * st.sleep, n1 = car * .3 - gr * P.k * .24 - .15 * st.sleep, n2 = car * .15 - gr * P.k * .14;
    n0 += nod * .6 + k.flex * .5; n1 += nod * .3; n2 -= nod * .3;
    n0 -= k.pitch * .8;                                                           // (the neck keeps its line when the trunk tips)
    if (c.toss) { n0 += .5 * c.toss; }
    if (c.reachDown) n0 -= c.reachDown;
    const y = st.look, W0 = .34, W1 = .26, W2 = .2;
    const mt = c.mouthTo, mK = st.mK = ease(st.mK || 0, mt ? 1 : 0, 14, dt); if (!mt) { st.mP = ease(st.mP || 0, 0, 5, dt); st.mY = ease(st.mY || 0, 0, 5, dt); }
    const aP = mK * (st.mP || 0), aY = mK * (st.mY || 0) + (c.shakeY || 0);
    bend(rig, B.n0, B.chest, y * W0 + aY * .4, n0 + aP * .45, -k.roll * .5);
    bend(rig, B.n1, B.n0, y * W1 + aY * .3, n1 + aP * .3, 0);
    bend(rig, B.n2, B.n1, y * W2 + aY * .3, n2 + aP * .25, 0);
    // the head: level with the world whatever the neck does, down to the grass, the poll tips when he tucks
    const sum = n0 + n1 + n2 + k.pitch;
    let hp = -sum * (1 - gr) * .82 - gr * (P.head + sum) + st.lookP * (1 - gr) + .1 * st.up - .7 * st.gore * (D.goreHead == null ? 1 : D.goreHead) + (c.toss || 0) * .6 - nod * .4 - (c.headP || 0);
    // tearing grass: short tugs
    if (gr > .9 && !c.drink) { st.bite += dt * 7; hp += .05 * sin(st.bite) * (sin(st.bite * .23) > -.2 ? 1 : .15); }
    const shk = st.shakeH || 0;
    bend(rig, B.head, B.n2, y * .2 + shk * .2 + (c.headYaw || 0), hp, shk + .25 * y * st.sleep);
    if (mt) {                                                                     // (seen from the root of the neck: how far the teeth are off it, taken back a part a frame)
      const b0 = rig.bones[B.n0].matrixWorld.elements, ch = cos(k.h), sh = sin(k.h), dx = (mt.x - c.x) / k.sc, dz = (mt.z - c.z) / k.sc, tx = ch * dx + sh * dz - b0[12], tz = ch * dz - sh * dx - b0[14], ty = (mt.y - c.y) / k.sc - b0[13]; carry(rig, B.head, D.head.mouth, P3); const mx = P3[0] - b0[12], my = P3[1] - b0[13], mz = P3[2] - b0[14], q = 1 - Math.exp(-22 * dt);
      st.mP = clamp((st.mP || 0) + (atan2(ty, hypot(tx, tz)) - atan2(my, hypot(mx, mz))) * q, -1.9, 1.1); st.mY = clamp((st.mY || 0) - wrap(atan2(tz, tx) - atan2(mz, mx)) * q, -1.5, 1.5);
    }
    if (rig.headK > 1) { const e = rig.bones[B.head].matrixWorld.elements; for (let i = 0; i < 11; i++) if ((i & 3) !== 3) e[i] *= rig.headK; }
    // the jaw: chewing goes round (sideways), a cud for minutes; a gape
    const chewing = (gr > .9 && !c.drink) || (D.cud && (st.lF > .9 || (st.stood > 3 && k.mv < .1 && st.cud))) || (c.graze && st.gUp);
    st.chew = ease(st.chew, chewing && st.sleep < .5 ? 1 : 0, 4, dt); st.cT = (st.cT || 0) + dt * TAU * (D.kg > 200 ? 1.05 : 1.6);
    const op = c.biting ? c.gape : max(c.gape || 0, .16 * st.chew * (.5 + .5 * sin(st.cT)), st.yawn || 0, st.puff > .6 && D.pants ? .3 : 0);
    st.jaw = ease(st.jaw, op, c.biting ? (op < st.jaw ? 62 : 36) : 26, dt);
    bend(rig, B.jaw, B.head, .07 * st.chew * cos(st.cT), -st.jaw * (D.gapeA || .55), 0);
    CBZ.beastKit.poseMouth(rig,st.jaw * (D.gapeA || .55));
    // blink; asleep the lids are down
    st.blinkT -= dt; if (st.blinkT <= 0) { st.blinkT = 1.5 + st.rnd() * 5; st.blink = 1; } st.blink = max(0, st.blink - dt * 6);
    const lid = max(st.sleep, sin(PI * st.blink), st.fl * .8, c.dead ? .45 : 0, .3 * k.br * 0) * D.eye.r * .42;
    { const e = rig.bones[B.head].matrixWorld.elements, a = D.head.ang, ux = sin(a), uy = cos(a); read(rig, B.head, M2); put(rig.bones[B.lid], M2, e[12] - (M2[0] * ux + M2[1] * uy) * lid, e[13] - (M2[3] * ux + M2[4] * uy) * lid, e[14] - (M2[6] * ux + M2[7] * uy) * lid);
      const w = rig.bones[B.lid].matrixWorld.elements, k = 1 + lid * 3.2 / max(.01, D.eye.z); w[8] *= k; w[9] *= k; w[10] *= k; }
    // ears: each to its own sound; forward when he minds something, flat in anger and flight
    const flat = max(st.gore, c.angry || 0, k.run * .75, c.dead ? .6 : 0); st.earF = ease(st.earF, flat, 6, dt);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1; st.earT[i] -= dt;
      if (st.earT[i] <= 0) { st.earT[i] = .8 + st.rnd() * 4.5; st.earK[i] = st.rnd() < .4 ? 9 : (st.rnd() - .45) * 1.5; }
      let e = st.earK[i]; if (e === 9) { e = .5 * sin(st.earT[i] * 60); if (st.earT[i] < .5) st.earK[i] = 0; }                      // a flick at a fly
      e = lerp(e, c.lookYaw != null ? clamp(-c.lookYaw * s, -.5, .4) : .15, st.up);
      st.ears[i] = ease(st.ears[i], e * (1 - st.earF), 11, dt);
      const lag = clamp(-(nod + k.flex) * 1.2, -.3, .3) * (D.earSoft || .3);
      bend(rig, i ? B.earR : B.earL, B.head, -s * st.ears[i] - s * .5 * st.earF, (D.earBack || .9) * st.earF * (D.earFlat == null ? 1 : D.earFlat) + lag, s * (D.earSoft ? .3 * lag : 0));
    }
    if (D.trunk) proboscis(rig, st, D, dt, c, k, gr);
  }
  function proboscis(rig, st, D, dt, c, k, gr) {
    // an elephant's trunk: hangs and swings with the walk; picks grass and brings it to the mouth; goes up when he smells you
    st.trT += dt; const cyc = (st.trT / 7) % 1, pick = c.graze ? ss(.05, .2, cyc) * (1 - ss(.4, .5, cyc)) : 0, eat = c.graze ? ss(.45, .62, cyc) * (1 - ss(.8, .95, cyc)) : 0, up = max(st.up, c.toss ? 1 : 0);
    const sw = .12 * sin(st.trT * 1.3) + .16 * k.mv * sin(TAU * k.ph);
    const want = [-.12 * pick + .35 * eat + .55 * up, -.1 * pick + .85 * eat + .75 * up, .5 * pick + 1.25 * eat + .8 * up + .1 * sin(st.trT * .9), .9 * pick + 1.1 * eat - .5 * up + .15 * sin(st.trT * 1.7)];
    for (let i = 0; i < 4; i++) { st.tr[i] = ease(st.tr[i], want[i], 4, dt); bend(rig, B.k0 + i, i ? B.k0 + i - 1 : B.head, 0, st.tr[i], sw * (.5 + i * .25)); }
  }

  // ================================================================ THE TAIL
  // four links on damped springs: thrown by the body, swished at flies, carried as the mood is
  function tail(rig, st, D, dt, c, k) {
    st.sw -= dt; if (st.sw <= 0) { st.sws = st.sws ? 0 : (st.rnd() < .5 ? -1 : 1); st.sw = st.sws ? .55 + st.rnd() * .5 : (D.swish || 2) * (.5 + st.rnd() * 2); }
    const sm = D.swishA == null ? .55 : D.swishA, lift = (D.tailRun || 0) * k.run + (D.tailWalk || 0) * k.mv + (D.tailUp || 0) * max(st.up, c.flag || 0) + st.lH * (D.tailDown == null ? D.tailDown = D.lie === "cat" ? 0 : D.tailA[3][1] < .62 * D.W && D.tailA[0][1] - D.tailA[3][1] > .2 * D.W ? 1.3 : 0 : D.tailDown) - k.pr * .7, turn = clamp(-st.turn * (D.tailTurn || .15), -.7, .7);
    const n = 9, sd = dt / 2, lash = c.angry && D.lash ? .5 : 0;
    for (let i = 0; i < 4; i++) {
      const y = turn + (st.sws || lash) * sm * (i ? .55 : .8) * sin((st.sw - i * .07) * 9) * (st.sws ? 1 : 0) + lash * sin(st.br * 7 - i * .8) * (.2 + i * .2) + (D.tailTwitch && i === 3 ? D.tailTwitch * sin(st.br * 3.1) * (sin(st.br * .7) > .4 ? 1 : 0) : 0) + .05 * k.walk * k.mv * sin(k.ph * TAU + i * .5);
      const p = i === 0 ? lift : (D.tailRunBend || 0) * k.run + (D.tailUpBend || 0) * max(st.up, c.flag || 0) + (c.lie || st.lH > .5 ? (D.tailLie || 0) : 0);
      for (let q = 0; q < 2; q++) { st.tv[i] += ((y - st.ty[i]) * n * n - st.tv[i] * 1.1 * n) * sd; st.ty[i] += st.tv[i] * sd; st.tv[i + 4] += ((p - st.tz[i]) * n * n - st.tv[i + 4] * 1.2 * n) * sd; st.tz[i] += st.tv[i + 4] * sd; }
      bend(rig, B.t0 + i, i ? B.t0 + i - 1 : B.pelvis, st.ty[i], -st.tz[i], 0);
    }
  }

  // ================================================================ BY HIMSELF
  // what he does when nothing is asked of him
  const ACTS = { horse: ["shake", "stamp", "yawn"], cow: ["shake", "stamp"], deer: ["scratch", "stamp", "shake"], goat: ["scratch", "shake", "stamp"], cat: ["yawn", "shake", "scratch"], bear: ["shake", "yawn", "scratch"], giraffe: ["stamp"], elephant: ["shake"], hare: ["scratch", "shake"], greyhound: ["shake", "yawn", "scratch"], pig: ["shake"], ape: ["yawn"] };
  function idle(st, D, dt, still) {
    st.stood = still ? st.stood + dt : 0;
    if (st.act) {
      st.aT += dt; const u = st.aT / st.aD;
      if (u >= 1 || !still) { st.act = null; st.scr = null; st.shake = st.shakeH = st.yawn = 0; st.actT = 6 + st.rnd() * 18; return; }
      const e = sin(PI * u);
      if (st.act === "shake") { const w = st.aT * TAU * 4.4 * Math.pow(D.kg / 30, -.22); st.shake = .26 * e * sin(w - 1); st.shakeH = .5 * e * sin(w); }
      else if (st.act === "yawn") st.yawn = 1.1 * ss(0, .35, u) * (1 - ss(.7, 1, u));
      else if (st.act === "scratch") st.scr = { leg: st.aS > 0 ? 3 : 2, k: ss(0, .18, u) * (1 - ss(.84, 1, u)) };
      else if (st.act === "stamp") { const F = st.G.feet[st.aS > 0 ? 1 : 2]; if (!F.sw && u < .1) { F.sw = true; F.u = 0; F.sx = F.lx; F.sz = F.lz; F.sy = F.ly; } }
    } else if (still) { st.actT -= dt; if (st.actT <= 0) { const L = ACTS[D.gait] || ACTS.cow; st.act = L[Math.floor(st.rnd() * L.length)]; st.aT = 0; st.aS = st.rnd() < .5 ? -1 : 1; st.aD = { shake: 1.3, yawn: 2.4, scratch: 2.6, stamp: .8 }[st.act]; } }
  }

  // ================================================================ AN ACTOR
  const _m = { x: 0, y: 0, z: 0 }, P3 = [0, 0, 0];
  function mouth(rig, out) {
    carry(rig, B.head, rig.D.head.mouth, P3); const m = rig.mesh, e = m.matrixWorld.elements;
    out.x = e[0] * P3[0] + e[4] * P3[1] + e[8] * P3[2] + e[12]; out.y = e[1] * P3[0] + e[5] * P3[1] + e[9] * P3[2] + e[13]; out.z = e[2] * P3[0] + e[6] * P3[1] + e[10] * P3[2] + e[14];
    return out;
  }
  const busyLying = function (a) { const r = a.group && a.group.userData.beast, s = r && r.st; return !!s && (s.lF > .3 || s.lH > .3); };
  // a strike of creature_combat.js (0..1, it lands at .45): what the body does
  function strike(c, st, style, p, D) {
    // Damage lands at .45. Cock the head, expose the arch, close fast
    // through contact, then ease the bite pressure before withdrawing.
    const bite = D.gait === "cat" || D.gait === "bear" || style === "ape_bite";
    const w = ss(0, .42, p), hit = ss(.38, .52, p), off = ss(.6, 1, p), e = w * (1 - off);
    if (style === "gore" || style === "ram") { c.gore = w * (1 - hit * .75) * (1 - off); c.toss = hit * (1 - off) * (style === "ram" ? .3 : 1); }
    else if (style === "stomp") { c.rear = w * (1 - hit); c.paw = 2; c.pawT = hit; c.angry = 1; }
    else if (style === "maul" && (D.gait === "bear" || D.gait === "ape")) { c.swat = { k: p * .98, s: (st.sws || 1) > 0 ? 1 : -1, low: 0 }; c.rear = .22 * w * (1 - hit); c.gape = .6 * e; c.angry = 1; }      // (a blow with the paw, at a man too)
    else if (style === "maul") { c.rear = .62 * w * (1 - .6 * hit) * (1 - off); c.paw = (st.sws || 1) > 0 ? 1 : -1; c.pawT = ss(.2, .6, p); c.gape = e; }
    else if (style === "pounce") { c.crouch = w * (1 - hit); c.rear = .4 * hit * (1 - off); c.paw = 2; c.pawT = ss(.35, .7, p); c.gape = hit * (1 - off); }
    else if (style && style.slice(0, 3) === "ape") {
      if (style === "ape_drum") { c.rear = ss(0, .15, p) * (1 - off); c.paw = sin(p * PI * 14) > 0 ? 1 : -1; c.pawT = .5; }
      else if (style === "ape_smash") { c.rear = w * (1 - hit); c.paw = 2; c.pawT = ss(.3, .6, p); }
      else if (style === "ape_sweep" || style === "ape_grab") { c.rear = .35 * e; c.paw = 1; c.pawT = ss(.1, .6, p); }
      else if (style === "ape_bite") { c.gape = e; c.reachDown = .5 * e; }
      else c.gape = .4 * e;
    } else { c.gape = p < .3 ? .9 * ss(0, .3, p) : .9 * (1 - ss(.42, .5, p)); c.reachDown = .35 * e; c.angry = 1; }
    if (bite && style !== "stomp" && style !== "ram" && style !== "gore") {
      const open = ss(.025,.265,p) * (1 - ss(.34,.465,p));
      const release = ss(.54,.66,p) * (1 - ss(.66,.94,p));
      c.biting = true;
      c.gape = open + .09 * e + .22 * release;
      c.headP = -.14 * open + .13 * ss(.35,.46,p) * (1 - ss(.51,.77,p));
    }
  }
  function actor(a, dt) {
    const g = a.group, rig = g && g.userData.beast; if (!rig) return false;
    const st = rig.st || state(rig), D = rig.D, u = rig.u || (rig.u = { c: { ground: null }, bank: 0, hp: a.hp, lost: 0 });
    if (!a._beast || a._beast !== rig) {
      a._beast = rig; a._bodyMesh = null;
      const k = rig.mesh.scale.x, m = D.head.mouth; a._jawL = { x: m[0] * k, y: m[1] * k, z: 0 }; a._jawGripL = { x: a._jawL.x - .03 * D.K * k, y: a._jawL.y - .02 * D.K * k, z: 0 };
      rig.mesh.scale.y = rig.mesh.scale.z = k;
    }
    level(rig, a, dt);
    if (a.dead) { rig.up = null; if (!rig.fall) corpse(a, rig, dt); return true; }
    if (a._down > 0) { if (!rig.fall) die(a, a._downO || null); return true; }            // (knocked over: the fall below has him)
    if (rig.fall) rise(rig, g, st);
    else if (rig.limp) stand(rig);
    const LG = a._landGrip; if (LG && LG.on && !LG.now) return true;                      // (the seize moves him first, then asks)
    if (g.visible === false) { st.px = null; return true; }
    // a way off he is posed every second or third step
    const far = u.far || 0; u.bank += dt; if (far > 1 && !(LG && LG.on) && ((u.n = (u.n | 0) + 1) % far)) { audit(a, u, 0); return true; } dt = min(.2, u.bank); u.bank = 0;
    const c = u.c, s = a.state, p = g.position;
    c.x = p.x; c.y = p.y; c.z = p.z; c.heading = a.faceH == null ? a.heading : a.faceH; c.ground = a._wade ? CBZ.wade.foot(a) : CBZ.groundAt || CBZ.floorAt || null; c.wet = a._wade;
    if (s === "stalk" && a._crouchY == null) c.y = c.ground ? c.ground(p.x, p.z) || p.y : p.y;
    const hp = a.maxHp ? clamp(a.hp / a.maxHp, 0, 1) : 1, scared = s === "flee", hot = s === "charge", mv = st.mv || 0;
    c.flinch = false;
    if (u.hp - a.hp > .25) { hurt(a, rig, st, c, (u.hp - a.hp) / (a.maxHp || 50)); } u.hp = a.hp;
    for (let i = 0; i < 4; i++) if (st.hurt[i] > 0) st.hurt[i] = max(0, st.hurt[i] - dt / 70);
    c.biting = false; c.headP = 0;
    c.gore = 0; c.toss = 0; c.rear = 0; c.gape = 0; c.paw = 0; c.reachDown = 0; c.headYaw = 0; c.crouch = s === "stalk" ? 1 : 0; c.angry = hot ? 1 : 0; c.kick = 0; c.low = s === "stalk" ? .2 : 0;
    // ---- what he minds: whoever hunts him or he hunts, a shot, somebody coming near
    let tx = null, tz = 0, ty = 0, al = 0; const prey = a._prey || (hot || s === "stalk" ? CBZ.player : null), tp = prey && (prey.pos || (prey.group && prey.group.position)), P = CBZ.player && !CBZ.player.dead && CBZ.player.pos;
    if (tp) { tx = tp.x; tz = tp.z; ty = tp.y + 1.2; al = 1; }
    else if (a._hearT > 0) { a._hearT -= dt; tx = a._hearX; tz = a._hearZ; ty = p.y + 1; al = 1; }
    else if (P && !a.ridden) {
      const dx = P.x - p.x, dz = P.z - p.z, d = hypot(dx, dz), R = (a.species && a.species.spook || 18) * 1.9;
      if (a.tamed ? d < 9 : d < R && !scared) { tx = P.x; tz = P.z; ty = P.y + 1.4; al = a.tamed ? .3 : clamp(1.35 - d / R, .25, 1); }
    }
    c.alert = scared || (a.herd && a.herd.panic > .3) ? 1 : al; c.flag = scared ? 1 : al > .7 && !a.tamed ? .5 : 0;
    if (tx != null && !scared) { c.lookYaw = clamp(-wrap(atan2(tz - p.z, tx - p.x) - c.heading), -1.35, 1.35) * (al < .45 ? sin(st.br * .21 + rig.seed) > -.1 ? 1 : 0 : 1); c.lookPitch = clamp((ty - p.y - D.head.poll[1] * (g.scale.x || 1)) / max(1.5, hypot(tx - p.x, tz - p.z)), -.4, .4); if (abs(wrap(atan2(tz - p.z, tx - p.x) - c.heading)) > 2.3) c.lookYaw = null; } else c.lookYaw = null;
    // ---- eating, drinking, resting
    c.graze = s === "graze" && !a.tamed; c.drink = c.graze && !!a._drink;
    c.lie = a._rest && s === "idle" ? 1 : a.tamed && (a._sitK || 0) > .5 ? D.lie === "cat" ? 2 : 0 : 0; c.hurry = scared || hot;
    st.sleep = ease(st.sleep, a._rest && a._rest > 1 && st.lF > .97 && c.alert < .3 ? 1 : 0, c.alert > .5 ? 5 : .7, dt);
    if (st.sleep > .4 || c.lie) c.graze = false;
    const UP = rig.up; if (UP) { UP.t += dt / .62; const e = 1 - ss(0, .8, UP.t); g.rotation.x = UP.r * e; g.rotation.z = UP.p * e; rig.mesh.position.set(UP.x * e, UP.y * e, UP.z * e); c.lie = UP.t < .55 ? 1 : 0; c.hurry = true; if (UP.t >= 1.3) { rig.up = null; g.rotation.x = g.rotation.z = 0; g.rotation.order = "XYZ"; rig.mesh.position.set(0, 0, 0); } }
    c.swat = null; c.mouthTo = null; c.shakeY = 0; c.bow = 0; if (a._afp && CBZ.animalFight) CBZ.animalFight.beast(a, c, st);      // (two animals at each other: city/animal_fight.js)
    // ---- a blow, a hold
    const k = a._atkAnim; if (k != null && k >= 0 && k <= 1) strike(c, st, a._atkStyle, k, D);
    const HP = a._posed; if (HP && HP.k > 0) {
      const w = HP.k, f = frac(HP.p);
      if (HP.style === "maul") { c.rear = max(c.rear, .55 * w * ss(0, .57, f) * (1 - ss(.57, .7, f))); c.paw = 2; c.pawT = ss(.4, .7, f); c.gape = .5 * w; }
      else if (HP.style === "pin") { c.crouch = .5 * w; c.gape = .3 * w; c.reachDown = .5 * w; }
      else if (HP.style === "worry" || HP.style === "thrash") { c.gape = .25 * w; c.crouch = .35 * w; c.reachDown = .4 * w; c.headYaw = .5 * w * sin(f * TAU * 3); }
      else strike(c, st, HP.style, HP.p, D);
      c.graze = false; c.angry = 1;
    }
    if (LG && LG.on) {
      mouth(rig, _m); const W = D.withers * rig.mesh.scale.x * g.scale.x, e = _m.y - LG.to.y;
      c.biting = true; c.headP = 0;
      st.aim = clamp((st.aim || 0) + e / W * 7 * dt, -.7, 1.7); c.reachDown = st.aim; c.gape = LG.gape || 0; c.graze = false; c.lie = 0; c.alert = 1; c.angry = 1; c.lookYaw = null;
      c.rear = LG.to.y - p.y > W * 1.05 ? .5 * ss(1.05, 1.5, (LG.to.y - p.y) / W) : 0; c.headYaw = LG.shake ? .42 * sin(st.br * 0 + (u.shk = (u.shk || 0) + dt) * TAU * 2.6) : 0;
    } else st.aim = 0;
    if (CBZ.wildlifeHunger && (u.bt = (u.bt || 0) - dt) <= 0) { u.bt = 2; try { const h = CBZ.wildlifeHunger(a); if (isFinite(h)) rig.belly = 1 + (.5 - h) * .2; } catch (e) {} }
    idle(st, D, dt, mv < .08 && !c.graze && !c.lie && c.alert < .5 && !(k >= 0) && !c.gape && st.lF < .05);
    if (st.lF > .97 && !st.sleep) st.cud = 1; else if (st.stood > 2 && st.cud == null) st.cud = st.rnd() < .5; else if (mv > .2) st.cud = null;
    young(a, rig, st);
    pose(rig, dt, c);
    // the creature seams' mouth, in the group's units
    { const K = rig.mesh.scale.x; carry(rig, B.head, D.head.mouth, P3); a._jawL.x = P3[0] * K; a._jawL.y = P3[1] * K; a._jawL.z = P3[2] * K; a._jawGripL.x = a._jawL.x - .03 * D.K * K; a._jawGripL.y = a._jawL.y - .02 * D.K * K; a._jawGripL.z = a._jawL.z; }
    audit(a, u, dt);
    return true;
  }
  // a young one: a larger head, longer legs than its body
  function young(a, rig, st) { const y = a.grow != null && a.grow < 1 ? 1 - a.grow : 0; st.young = y; if (y > .01) rig.headK = 1 + .3 * y; else rig.headK = 1; }
  function hurt(a, rig, st, c, lost) {
    const D = rig.D, h = a._hitAt; c.flinch = true; c.flinchS = st.rnd() < .5 ? -1 : 1; a._hitAt = null;
    let leg = -1;
    if (h) {
      const g = a.group, k = g.scale.x * rig.mesh.scale.x, dx = h.x - g.position.x, dz = h.z - g.position.z, H = c.heading == null ? a.heading : c.heading, x = (cos(H) * dx + sin(H) * dz) / k, z = (-sin(H) * dx + cos(H) * dz) / k, y = (h.y - g.position.y) / k;
      c.flinchS = z > 0 ? -1 : 1; if (y < D.belly * 1.05) leg = (x > 0 ? 0 : 2) + (z > 0 ? 1 : 0);
    } else if (st.rnd() < .25) leg = Math.floor(st.rnd() * 4);
    if (leg >= 0) st.hurt[leg] = min(1, st.hurt[leg] + .35 + lost * 2);
  }
  function audit(a, u) {
    const p = a.group.position, mx = u.ax == null ? 0 : p.x - u.ax, mz = u.ax == null ? 0 : p.z - u.az, m = hypot(mx, mz), h = a.faceH == null ? a.heading : a.faceH;
    u.ax = p.x; u.az = p.z; a._motionMoved = m > .0025 ? m : 0; a._motionAlignment = m > .0025 ? (mx * cos(h) + mz * sin(h)) / m : 1;
  }
  // near and far skin on the same bones, and how often he is posed
  function level(rig, a, dt) {
    if ((rig.lodT = (rig.lodT || 0) - dt) > 0) return; rig.lodT = .25 + (rig.seed % 7) * .02;
    const cam = CBZ.camera; if (!cam || !cam.matrixWorld) return;
    const e = cam.matrixWorld.elements, p = a.group.position, d = hypot(e[12] - p.x, e[13] - p.y, e[14] - p.z) * (cam.zoom > 1 ? 1 / cam.zoom : 1) * ((cam.fov || 60) / 60), D = 14 + 17 * Math.pow(rig.D.withers, .8) * (a.group.scale.x || 1) * rig.mesh.scale.x;
    const want = d > D * (rig.lod ? .92 : 1.08) ? 1 : 0;
    if (want && !rig.lod && !rig.T.geo[1] && CBZ.inPieces) { const T = rig.T; if (!T.farAsked) { T.farAsked = true; CBZ.inPieces((function* () { CBZ.beastKit.far(T); })(), { name: "a beast's far shell" }); } }      // (the first time: between two steps)
    else if (want !== rig.lod) { rig.lod = want; if (rig.T.sculpt) CBZ.animalMesh.lod(rig, want); else rig.mesh.geometry = want ? CBZ.beastKit.far(rig.T) : rig.T.geo[0]; }
    if (rig.u) rig.u.far = d > 120 ? 3 : d > 60 ? 2 : 1;
  }

  // ================================================================ DEAD
  /* However he came to lie (the fall below, or the tumble of wildlife.js with
     the whole group turning), the bones go slack, what sinks into the ground is
     lifted out of it, and head and legs come down on it. */
  function touch(T) {
    // the outermost points of the skin, by bone
    if (T.touch) return T.touch;
    const A = T.geo[0].attributes, P = A.position.array, I = A.skinIndex.array, w = A.skinWeight.array, best = new Map(), dir = [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [.6, 0, .8], [.6, 0, -.8], [0, -.7, .7], [0, -.7, -.7]];
    for (let i = 0; i < P.length / 3; i++) { const b = I[i * 4]; if (w[i * 4] < .6 || b === B.lid || b >= B.t0 && b <= B.t3 || b === B.earL || b === B.earR) continue; let L = best.get(b); if (!L) best.set(b, L = dir.map(function () { return [-1e9, 0]; })); for (let d = 0; d < 8; d++) { const v = P[i * 3] * dir[d][0] + P[i * 3 + 1] * dir[d][1] + P[i * 3 + 2] * dir[d][2]; if (v > L[d][0]) { L[d][0] = v; L[d][1] = i; } } }
    const out = []; best.forEach(function (L, b) { const seen = {}; for (const q of L) if (!seen[q[1]]) { seen[q[1]] = 1; out.push([b, [P[q[1] * 3], P[q[1] * 3 + 1], P[q[1] * 3 + 2]]]); } });
    return T.touch = out;
  }
  function limp(rig) {
    const D = rig.D, st = rig.st, J = D.j; rig.limp = true; rig.settle = 0; rig.sunk = []; st.lay = true;
    rot(M0, 0, 0, 0); put(rig.bones[B.pelvis], M0, J[B.pelvis][0], J[B.pelvis][1], 0); bend(rig, B.loin, B.pelvis, .06, 0, 0); bend(rig, B.chest, B.loin, .06, 0, 0);
    const s = st.rnd() < .5 ? 1 : -1; neckTo(rig, -.35, .2 * s); 
    for (let i = 0; i < 4; i++) bend(rig, B.t0 + i, i ? B.t0 + i - 1 : B.pelvis, .1 * s, .12, 0);
    for (let i = 0; i < 4; i++) legTo(rig, i, D.legs[i].px + (i < 2 ? .1 : -.06) * D.W * (1 + st.rnd()), .1 * D.W * st.rnd(), D.legs[i].z);
  }
  function neckTo(rig, pitch, yaw) { rig.nk = [pitch, yaw]; bend(rig, B.n0, B.chest, yaw * .4, pitch * .5, 0); bend(rig, B.n1, B.n0, yaw * .3, pitch * .3, 0); bend(rig, B.n2, B.n1, yaw * .3, pitch * .2, 0); bend(rig, B.head, B.n2, 0, -pitch * .3, 0);
    bend(rig, B.jaw, B.head, 0, -.22, 0); CBZ.beastKit.poseMouth(rig,.22); bend(rig, B.earL, B.head, .5, .3, 0); bend(rig, B.earR, B.head, -.5, .3, 0); const D = rig.D, e = rig.bones[B.head].matrixWorld.elements, l = D.eye.r * .3, a = D.head.ang; read(rig, B.head, M2); put(rig.bones[B.lid], M2, e[12] - (M2[0] * sin(a) + M2[1] * cos(a)) * l, e[13] - (M2[3] * sin(a) + M2[4] * cos(a)) * l, e[14]);
    if (D.trunk) for (let i = 0; i < 4; i++) bend(rig, B.k0 + i, i ? B.k0 + i - 1 : B.head, 0, .12, 0); }
  // a slack leg whose sole is at a place in the mesh's space
  function legTo(rig, i, x, y, z) {
    const D = rig.D, q = D.legs[i], fr = q.front; (rig.pts || (rig.pts = []))[i] = [x, y, z];
    if (fr) { bend(rig, q.ids[0], B.chest, 0, 0, 0); carry(rig, q.ids[0], q.J, V); } else carry(rig, B.pelvis, q.J, V);
    const jx = V[0], jy = V[1], jz = V[2], dy = jy - y, dz = z - jz, down = hypot(dy, dz), L = hypot(x - jx, down), short = clamp(1 - L / q.max, 0, .8);
    const A = solve(q, jx, jy, x, jy - down, .5 * min(1, short * 3), short * 2.2, -.35);
    setLeg(rig, q, jx, jy, jz, A, -atan2(dz, dy), 0);
  }
  function corpse(a, rig, dt) {
    const st = rig.st || state(rig);
    if (!rig.limp) limp(rig);
    if (a.skinned || rig.settle > 1.5 && !a._deathPhys) return;
    if ((rig.touchT = (rig.touchT || 0) - dt) > 0) return; rig.touchT = .03;
    // lift him bodily out of the ground, or let him down onto it
    const g = a.group, m = rig.mesh, F = CBZ.floorAt, L = touch(rig.T); g.updateMatrixWorld(true); const e = m.matrixWorld.elements; let lo = 1e9;
    for (let i = 0; i < L.length; i++) { carry(rig, L[i][0], L[i][1], P3); const x = e[0] * P3[0] + e[4] * P3[1] + e[8] * P3[2] + e[12], y = e[1] * P3[0] + e[5] * P3[1] + e[9] * P3[2] + e[13], z = e[2] * P3[0] + e[6] * P3[1] + e[10] * P3[2] + e[14], f = F ? F(x, z) : 0, h = y - (isFinite(f) ? f : 0); if (h < lo) lo = h; }
    // nothing holds him any more: legs and head sink to the ground on the side he lies on
    if (a.dead && !a._deathPhys && (!rig.fall || rig.fall.rest) && !(rig.fall && rig.fall.pin) && e[5] < .8 * m.matrixWorld.getMaxScaleOnAxis()) {
      const D = rig.D, k = m.matrixWorld.getMaxScaleOnAxis(), dx = -e[1] / k, dy = -e[5] / k, dz = -e[9] / k, W = D.W * k; let any = false;
      const over = function () { const x = e[0] * P3[0] + e[4] * P3[1] + e[8] * P3[2] + e[12], y = e[1] * P3[0] + e[5] * P3[1] + e[9] * P3[2] + e[13], z = e[2] * P3[0] + e[6] * P3[1] + e[10] * P3[2] + e[14], f = F ? F(x, z) : 0; return y - (isFinite(f) ? f : 0); };
      for (let i = 0; i < 4; i++) { const q = rig.pts[i]; carry(rig, D.legs[i].ids[D.legs[i].ids.length - 1], [D.legs[i].px, .02 * D.W, D.legs[i].z], P3); const h = over(); if (h > (D.feet === "hoof" || D.feet === "cloven" ? .065 : .14) * W && (rig.sunk[i] || 0) < .55 * D.W) { const n = min(h / k, .025 * D.W); rig.sunk[i] = (rig.sunk[i] || 0) + n; legTo(rig, i, q[0] + dx * n, q[1] + dy * n, q[2] + dz * n); any = true; } }
      carry(rig, B.head, D.head.tip, P3); if (over() > .1 * W && abs(rig.nk[1]) < 1.3) { neckTo(rig, rig.nk[0] + (dy < -.3 ? -.02 : 0), rig.nk[1] - .035 * (dz > 0 ? 1 : -1)); any = true; }
      if (any) rig.settle = 0;
    }
    const up = lo < 0 ? -lo : a._deathPhys || lo > .5 ? 0 : -min(lo, .5); st.sink = (st.sink || 0); const d = up > 0 ? up : max(up, -1.2 * .03);
    if (abs(d) > .004) { _q.copy(g.quaternion).invert(); _v.set(0, d / (g.scale.x || 1), 0).applyQuaternion(_q); m.position.add(_v); rig.settle = 0; } else rig.settle = (rig.settle || 0) + .03;
  }
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
  // from his side onto his breast, and up from there
  function rise(rig, g, st) { const r = g.rotation.x, m = rig.mesh.position, L = lyingAt(rig.D); rig.up = { t: 0, r: Math.atan2(sin(r), cos(r)), p: g.rotation.z, x: m.x, y: m.y - (L.F + L.H) / 2 * rig.mesh.scale.x, z: m.z }; rig.fall = null; rig.limp = false; st.px = null; st.lF = st.lH = 1; st.lay = true; }
  function stand(rig) { rig.limp = false; rig.mesh.position.set(0, 0, 0); rig.st.px = null; }
  /* THE FALL (systems/quadruped_ragdoll.js hands every beast's death here). The
     legs give way under him, first those nearest the hit; he goes over his feet
     to the side the blow pushed him, with whatever way he had on; the ground
     takes him on the flank, along its slope, and he slides out and lies. A blast
     or a car lifts him first and he turns over in the air.                    */
  const FALLING = [];
  function die(a, o) {
    const g = a.group, rig = g && g.userData.beast; if (!rig || !g.parent) return false;
    if (rig.fall && rig.limp && abs(rig.fall.r) > .9) { rig.settle = 0; if (FALLING.indexOf(rig) < 0) FALLING.push(rig); return true; }      // (killed where he lies)
    const st = rig.st || state(rig), D = rig.D, k = g.scale.x * rig.mesh.scale.x, h = a.faceH == null ? (a.heading || 0) : a.faceH, d = o && o.dir, W = D.W * k;
    let dx = d ? +d.x || 0 : 0, dz = d ? +d.z || 0 : 0; const dl = hypot(dx, dz), imp = clamp(o && o.imp || 6, 1, 30), m = Math.pow(max(.4, k * k * k * D.kg / 60), .4); if (dl > .01) { dx /= dl; dz /= dl; }
    const ch = cos(h), sh = sin(h), lat = -sh * dx + ch * dz, P = o && o.point; let side = lat > .12 ? 1 : lat < -.12 ? -1 : 0;
    if (!side && P) side = (-sh * (P.x - g.position.x) + ch * (P.z - g.position.z)) > 0 ? -1 : 1; if (!side) side = st.rnd() < .5 ? 1 : -1;
    const front = P ? clamp((ch * (P.x - g.position.x) + sh * (P.z - g.position.z)) / W * 1.5 + .5, 0, 1) : st.rnd(), v = clamp(st.v || 0, -2, 14) * k, push = min(7, imp * .42 / m), lift = imp > 13 ? min(7.5, (imp - 11) * .42 / m) : 0;
    const F = rig.fall = { a: a, t: 0, h: h, side: side, front: front, vx: ch * v * .8 + dx * push, vz: sh * v * .8 + dz * push, vy: lift, y: 0, r: 0, w: side * (.5 + st.rnd() * .5 + abs(lat) * push * .35 + lift * .55), wy: (st.rnd() - .5) * (.8 + push * .25), p: 0, run: clamp(v / 6, 0, 1), aim: side, rest: false, pin: null, gy: g.position.y, neck: (st.look || 0) * .5 };
    if (lift > 3) F.aim = side * (st.rnd() < .5 ? 1 : 3);
    g.rotation.order = "YXZ"; g.rotation.x = 0; g.rotation.z = 0; a._deathPhys = null; rig.mesh.position.set(0, 0, 0); rig.settle = 0; rig.sunk = []; rig.limp = true; st.lay = true; st.sleep = 0;
    if (FALLING.indexOf(rig) < 0) FALLING.push(rig);
    return true;
  }
  function fallStep(rig, dt) {
    const F = rig.fall, a = F.a, g = a.group, D = rig.D, st = rig.st, k = g.scale.x * rig.mesh.scale.x, W = D.W * k, fl = CBZ.floorAt; F.t += dt;
    if (F.pin) {                                                                    // held in something's jaws by the shoulders
      F.pin.t -= dt; F.pin.at(_v); if (F.pin.t <= 0) { F.pin = null; F.rest = false; F.y = max(0, g.position.y - (fl ? fl(g.position.x, g.position.z) || 0 : 0)); }
      else { F.r = ease(F.r, F.side * 1.4, 5, dt); g.rotation.set(F.r, -F.h, 0); g.updateMatrixWorld(true); carry(rig, B.chest, D.j[B.chest], P3); _w.set(P3[0], P3[1], P3[2]).applyMatrix4(rig.mesh.matrixWorld); g.position.x += _v.x - _w.x; g.position.y += _v.y - _w.y; g.position.z += _v.z - _w.z; body(rig, F, 1, dt); return; }
    }
    // over his feet like something tall let go of
    const end = F.aim * HALF, near = abs(F.r) >= abs(end) - .02, sg = Math.sign(F.aim);
    if (!near) { const q = F.y > .02 ? 0 : 3.1 * sqrt(G0 / W) * sqrt(G0 / W) * .32 * max(.12, abs(sin(F.r))); F.w += sg * q * dt * (F.t > .12 ? 1 : .3); F.w *= Math.exp(-.5 * dt); F.r += F.w * dt; if (abs(F.r) > abs(end)) { F.r = end; F.w *= F.hit ? 0 : -.16; F.hit = true; F.wy *= .3; } }
    else { F.r += F.w * dt; F.w = ease(F.w, (end - F.r) * 9, 10, dt); if (abs(F.r) > abs(end)) F.r = end; }
    // through the air, then along the ground
    F.y += F.vy * dt; F.vy -= 20 * dt; if (F.y <= 0) { F.y = 0; if (F.vy < 0) F.vy = F.vy < -4 ? -F.vy * .16 : 0; const u = hypot(F.vx, F.vz), f = max(0, u - (F.hit ? 9 : 4) * dt) / (u || 1); F.vx *= f; F.vz *= f; F.wy *= Math.exp(-(F.hit ? 5 : 1) * dt); }
    g.position.x += F.vx * dt; g.position.z += F.vz * dt; F.h -= F.wy * dt;
    const x = g.position.x, z = g.position.z, c = cos(F.h), s = sin(F.h), y0 = fl ? fl(x, z) : F.gy, e = W * .5; let sp = 0, sr = 0;
    if (fl && isFinite(y0)) { sp = Math.atan((fl(x + c * e, z + s * e) - fl(x - c * e, z - s * e)) / (2 * e)) || 0; sr = Math.atan((fl(x - s * e, z + c * e) - fl(x + s * e, z - c * e)) / (2 * e)) || 0; }
    const lay2 = ss(.3, 1, abs(F.r) / abs(end)); F.p = ease(F.p, clamp(sp, -.6, .6) * (F.y > .1 ? .3 : 1) - F.run * .3 * sin(PI * clamp(F.t / .7, 0, 1)), 9, dt);
    g.position.y = (isFinite(y0) ? y0 : F.gy) + F.y; g.rotation.set(F.r - clamp(sr, -.6, .6) * lay2, -F.h, F.p);
    a.heading = a.faceH = F.h; body(rig, F, abs(F.r) / HALF, dt);
    if (near && F.y === 0 && hypot(F.vx, F.vz) < .05 && abs(F.w) < .06) F.rest = true;
  }
  // the bones while he falls: legs that gave way, then all of him loose on the ground
  function body(rig, F, q, dt) {
    const D = rig.D, J = D.j, W = D.W, t = F.t, u = ss(.35, 1, q), T0 = .1, dF = ss(T0 * (1 - F.front), .42 + .15 * (1 - F.front), t), dH = ss(T0 * F.front, .42 + .15 * F.front, t), out = 1 - u;
    const yF = -.3 * D.legLen * dF * out, yH = -.26 * D.legLen * dH * out, pt = atan2(yF - yH, J[B.n0][0] - J[B.pelvis][0]);
    rot(M0, 0, pt, 0); put(rig.bones[B.pelvis], M0, J[B.pelvis][0], J[B.pelvis][1] + yH, 0); bend(rig, B.loin, B.pelvis, .05 * F.side, 0, 0); bend(rig, B.chest, B.loin, .05 * F.side, 0, 0);
    // the head goes last: it trails the shoulders and meets the ground
    // (alive he kicks, in bursts, and has his head up)
    const A = F.a.dead ? 0 : u, kp = A ? A * (.55 + .7 * max(0, sin(t * 2.3 + F.h))) : 0, kf = t * TAU * 2.1;
    F.neck = ease(F.neck, -F.side * (.15 + .75 * u) * (1 - .9 * A) + A * F.side * .5, 7, dt); const np = lerp(-.3 * dF, -.25, u) + A * (.12 + .1 * sin(kf * .5)); neckTo(rig, np, F.neck);
    for (let i = 0; i < 4; i++) bend(rig, B.t0 + i, i ? B.t0 + i - 1 : B.pelvis, .08 * F.side, .1, 0);
    for (let i = 0; i < 4; i++) {
      const L = D.legs[i], fr = i < 2, sp = (fr ? .16 : -.12) * W * (i % 2 ? 1.25 : .7), under = L.s === F.side ? 0 : 1;
      legTo(rig, i, lerp(L.px + (F.side * L.s) * .04 * W * dF, L.px + sp, u) + kp * .3 * W * sin(kf + (fr ? 0 : 1.9) + (i % 2) * 2.6), lerp(0, (.05 + .07 * under) * W, u) + kp * .16 * W * (.5 + .5 * sin(kf + 1.4 + (fr ? 0 : 1.9) + (i % 2) * 2.6)), L.z * lerp(1.15, .9, u));
    }
  }
  const _w = new THREE.Vector3();
  // one step for everybody who is falling or not yet still (quadRagdollStep: the page's own clock)
  function deadStep(dt) {
    for (let i = FALLING.length - 1; i >= 0; i--) {
      const r = FALLING[i], F = r.fall, a = F && F.a;
      if (!F || !(a.dead || a._down > 0) || !a.group || !a.group.parent || a.group.userData.beast !== r) { FALLING.splice(i, 1); continue; }      // (alive again: actor() gets him up)
      if (!F.rest || F.pin) { fallStep(r, min(.05, dt)); r.touchT = 0; r.settle = 0; }
      if (!a.dead) { if (F.rest) { F.t += dt; body(r, F, 1, dt); } r.touchT = 0; r.settle = 0; }
      corpse(a, r, dt); if (F.rest && !F.pin && r.settle > 1.5) FALLING.splice(i, 1);
    }
  }
  function pin(a, o) { const r = a.group && a.group.userData.beast; if (!r) return false; if (!r.fall && !die(a, { imp: 1 })) return false; r.fall.pin = { at: o.at, t: clamp(o.until == null ? 3 : o.until, .05, 8) }; if (FALLING.indexOf(r) < 0) FALLING.push(r); return true; }

  // ================================================================ SNAKES
  /* Where the head went, the rest of him goes: the chain's points lie on the
     path of the head, a wave to the left and right, at their own distance
     along it. Nothing slides sideways, and one that stops lies as it came.   */
  function snake(a, dt) {
    const g = a.group, rig = g && g.userData.snakeRig; if (!rig) return;
    const T = rig.T, n = T.n, k = (g.scale.x || 1), L = T.L * k / rig.sc, d = L / (n - 1), p = g.position, h = a.heading, step = d * .5, N = n * 4 + 8, F = CBZ.floorAt;
    let S = a._sn; const cs = cos(h), sn = sin(h), lam = L * .42, A = L * (T.L > 3 ? .055 : .07);
    if (!S || hypot(p.x - S.x, p.z - S.z) > max(1.5, L * .5) || S.L !== L) {
      S = a._sn = { L: L, x: p.x, z: p.z, s: 0, P: new Float64Array(N * 2), head: 0, rear: 0, tT: 1, wave: 1 };
      for (let i = 0; i < N; i++) { const b = i * step * .8, w = A * sin(-b / lam * TAU) * min(1, b / lam); S.P[((N - i) % N) * 2] = p.x - cs * b - sn * w; S.P[((N - i) % N) * 2 + 1] = p.z - sn * b + cs * w; }
    }
    const mx = p.x - S.x, mz = p.z - S.z, m = hypot(mx, mz); S.x = p.x; S.z = p.z; S.s += m;
    const reared = a.reared ? 1 : 0; S.rear = toward(S.rear, reared, dt * 2.6);
    const w = A * sin(S.s / lam * TAU), hx = p.x - sn * w, hz = p.z + cs * w;
    { const o = S.head * 2; if (hypot(hx - S.P[o], hz - S.P[o + 1]) > step) { S.head = (S.head + 1) % N; S.P[S.head * 2] = hx; S.P[S.head * 2 + 1] = hz; } }
    // back along the path from the head
    let q = S.head, x0 = hx, z0 = hz, left = 0, i = 0, X = S.P[q * 2], Z = S.P[q * 2 + 1], seen = 0, l = hypot(X - x0, Z - z0);
    const strike = a.strikeAnim > 0 ? sin(PI * min(1, a.strikeAnim)) : 0, R = T.rear, rk = ss(0, 1, S.rear);
    while (i < n) {
      const want = i * d; while (left + l < want && seen < N - 1) { left += l; x0 = X; z0 = Z; q = (q - 1 + N) % N; seen++; X = S.P[q * 2]; Z = S.P[q * 2 + 1]; l = hypot(X - x0, Z - z0) || 1e-6; }
      const f = l > 1e-9 ? (want - left) / l : 0, x = x0 + (X - x0) * f, z = z0 + (Z - z0) * f, dx = x - p.x, dz = z - p.z;
      let lx = cs * dx + sn * dz, lz = -sn * dx + cs * dz, y = (F ? (F(x, z) || 0) - p.y : 0) + T.R * .8 * k / rig.sc;
      if (R && i < R + 2 && (rk > 0 || strike > 0)) {
        // the forebody stands up in an S; the blow throws it forward and down
        const u = i / (R + 1), up2 = (1 - u) * (1 - u) * (R + .5) * d * (T.rattle ? .42 : .72), bx = -(.9 - .55 * sin(u * PI)) * d * R * .42 * (.4 + u);
        lx = lerp(lx, bx, rk * (1 - ss(.6, 1, u))); lz = lerp(lz, .25 * d * sin(u * 5 + S.tT), rk * (1 - ss(.6, 1, u))); y += up2 * rk * (1 - strike * .75); lx += strike * (1 - u) * R * d * .85;
      } else if (!R && strike > 0 && i < 4) lx += strike * (4 - i) * d * .5;
      if (T.rattle && a.alarm > .1 && i > n - 3) { y += (i - n + 3) * d * .3; lz += .02 * sin(S.tT * 90); }
      const s = rig.segs[i].position; s.set(lx / k, y / k, lz / k); i++;
    }
    if (a.strikeAnim > 0) a.strikeAnim = max(0, a.strikeAnim - dt * 3.2);
    S.tT += dt; const c = S.tT % (a.alarm > .1 ? 1.1 : 3.4); rig.tongue = c < .45 ? sin(PI * c / .45) * (.8 + .2 * sin(c * 60)) : 0; rig.wag = c < .45 ? .5 * sin(c * 32) : 0;
    rig.hood = ease(rig.hood, T.hood && a.reared ? 1 : 0, 6, dt);
  }
  // the bones on the chain: each looks from the point behind it to the one before
  function snakeBones(rig) {
    const n = rig.T.n, G = rig.segs, sc = rig.sc;
    for (let i = 0; i < n; i++) {
      const p = G[i].position, a = G[max(0, i - 1)].position, b = G[min(n - 1, i + 1)].position; let x = a.x - b.x, y = a.y - b.y, z = a.z - b.z;
      if (i === 0) { const e = p.y - b.y; if (e > abs(p.x - b.x) * .5) { x = 1; y = -.12; z = (p.z - b.z) * .3; } }
      const l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      // the side level, the back up
      let sx = -z, sz = x; let m = hypot(sx, sz); if (m < 1e-3) { sx = 0; sz = 1; m = 1; } sx /= m; sz /= m; const ux = -sz * y, uy = sz * x - sx * z, uz = sx * y;
      const w = 1 + (rig.hood > .01 ? rig.hood * 2.6 * (i === 1 ? .8 : i === 2 ? 1 : i === 3 ? .55 : 0) : 0), h = w > 1 ? 1 - .3 * (w - 1) / 2.6 : 1, e = rig.bones[i].matrixWorld.elements;
      e[0] = x; e[1] = y; e[2] = z; e[4] = ux * h; e[5] = uy * h; e[6] = uz * h; e[8] = sx * w; e[9] = 0; e[10] = sz * w; e[12] = p.x * sc; e[13] = p.y * sc; e[14] = p.z * sc;
    }
    const e = rig.bones[0].matrixWorld.elements, t = rig.bones[n].matrixWorld.elements, k = max(.001, rig.tongue);
    for (let i = 0; i < 16; i++) t[i] = e[i]; for (let i = 0; i < 3; i++) { t[i] = e[i] * k; t[i + 4] = e[i + 4]; t[i + 8] = e[i + 8] * k; }
  }

  // his bulk as capsules in the world: trunk, neck, head, the four thighs and upper arms
  const CAPS = [[B.pelvis, B.chest, .9], [B.chest, B.n1, .7], [B.n1, B.head, .45], [B.head, B.jaw, .5], [B.FL[1], B.FL[3], .3], [B.FR[1], B.FR[3], .3], [B.HL[0], B.HL[2], .34], [B.HR[0], B.HR[2], .34]];
  function capsules(rig, out) {
    out = out || CAPS.map(function () { return { wa: new THREE.Vector3(), wb: new THREE.Vector3(), wr: 0 }; });
    const M = rig.mesh.matrixWorld, D = rig.D, k = M.getMaxScaleOnAxis();
    for (let i = 0; i < CAPS.length; i++) { const c = CAPS[i], o = out[i], a = rig.bones[c[0]].matrixWorld.elements, b = rig.bones[c[1]].matrixWorld.elements, dn = i < 2 ? (D.j[B.chest][1] - D.belly) * .45 : 0; o.wa.set(a[12], a[13] - dn, a[14]).applyMatrix4(M); o.wb.set(b[12], b[13] - dn, b[14]).applyMatrix4(M); if (i === 3) { carry(rig, B.head, D.head.tip, P3); o.wb.set(P3[0], P3[1], P3[2]).applyMatrix4(M); } o.wr = D.half * c[2] * k; }
    return out;
  }

  // an eye in the world and where the head looks (city/beamshadows.js: the shine in a headlamp)
  function eye(rig, i, out, fwd) {
    const p = rig.D.eye.p, e = rig.mesh.matrixWorld.elements, h = rig.bones[B.head].matrixWorld.elements; E3[0] = p[0]; E3[1] = p[1]; E3[2] = i ? p[2] : -p[2]; carry(rig, B.head, E3, P3);
    out.set(P3[0], P3[1], P3[2]).applyMatrix4(rig.mesh.matrixWorld); const c = cos(rig.D.head.ang * .5), s = -sin(rig.D.head.ang * .5), x = h[0] * c + h[4] * s, y = h[1] * c + h[5] * s, z = h[2] * c + h[6] * s;
    fwd.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z).normalize();
  }
  const E3 = [0, 0, 0];

  CBZ.beastMove = { die: die, deadStep: deadStep, pin: pin, eye: eye, capsules: capsules, snake: snake, snakeBones: snakeBones, GAITS: GAITS, pose: pose, actor: actor, prepare: prepare, state: state, carry: carry, mouth: mouth, busyLying: busyLying, corpse: corpse,
    jawRadius: function (rig) { return rig.D.head.L * .13 * rig.mesh.scale.x * (rig.group.scale.x || 1); } };
})();
