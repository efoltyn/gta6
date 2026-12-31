/* ============================================================
   city/wildlife/beast_bodies.js — EVERY LAND ANIMAL'S NUMBERS.

   The species ROWS (stats, herds, pelts, biome) are in the batch files
   (wildlife_species.js, wildlife/*.js); each row's build(ctx) is one line
   into CBZ.beastBodies.build(id, ctx). Here is what the animal IS: its
   side view in stations, its joints, its feet, its head, its coat, and for
   beast_move.js its weight and its way of going. Drawn on beast_kit.js.

   Lengths are fractions of the withers height W (metres, a grown male),
   heads in fractions of the head's own length. Sources: Budras, Anatomy of
   the Horse / Bovine Anatomy; Goldfinger, Animal Anatomy for Artists
   (proportions, joint heights); Walker's Mammals of the World and the
   Mammalian Species accounts (shoulder height, length, weight).

   A variant (sex, antlers, coat) is drawn off ctx.rng; each is built once
   and shared by every animal that rolls it. Snakes are at the end: one
   tapering tube on a chain of points that beast_move.js draws along the
   path the head took.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.beastKit) return;
  const K = CBZ.beastKit, B = K.BONE, LEG = { FL: 1, FR: 1, HL: 1, HR: 1 };
  const mix = K.mix, shade = K.shade, smooth = K.smooth, lerp = K.lerp, clamp = K.clamp, noise = K.noise, run = K.run, mixW = K.mixW;
  function pick(r, list) { return list[Math.floor(r() * list.length) % list.length]; }

  // ================================================================ the frame
  /* quad(o) -> spec for beastKit.make. o:
       W metres; kg
       trunk  [[top x, top y, belly x, belly y, half width, sk?], ...] from the
              buttock to the poll; o.nk = index of the first neck station
       xS, xH the columns of the fore and the hind foot
       fore   { blade:[x,y], S, E, C, F, foot x }, hind { hip, K, A, F, foot x }
       legF, legH   thickness: { up, lo, z (half the track), zt }
       feet   "hoof" | "cloven" | "paw" | "bear" | "hare" | "column" | "hand"
       head   { L, ang (deg below level), sts:[[t, up, down, w, sk?]...], jaw:[...], eye:{t,u,r,s}, nose }
       ear    { t, u, s, len, w, dir:[x,y,z], face:[x,y,z], kind }
       tail   { sts:[[x,y,r],...], w, bones by quarter }
       coat, paint, fur, hair, extra(E) adds runs (horns, manes)              */
  const HOOF_F = [[0, 0, .065, .065, .03, .72], [0, .5, .108, .107, .058, .92], [1, 0, .12, .12, .074, 1], [1, .5, .08, .085, .064, 1], [2, 0, .054, .054, .05, 1], [2, .45, .037, .037, .035, 1], [2, .84, .031, .031, .027, 1],
    [3, 0, .035, .036, .03, 1], [3, .22, .026, .026, .021, 1], [3, .65, .024, .026, .019, 1], [4, 0, .032, .035, .024, 1], [4, .6, .026, .026, .019, 1], [5, 0, .033, .033, .028, 1], [6, 0, .043, .043, .036, 1]];
  const HOOF_H = [[0, 0, .07, .07, .04, .7], [0, .55, .135, .135, .075, .9], [1, 0, .147, .147, .09, 1], [1, .5, .135, .135, .08, 1], [2, 0, .1, .1, .058, 1], [2, .45, .066, .066, .04, 1], [2, .85, .046, .048, .029, 1],
    [3, 0, .036, .046, .029, 1], [3, .28, .026, .028, .021, 1], [3, .68, .025, .026, .019, 1], [4, 0, .032, .036, .024, 1], [4, .6, .026, .026, .019, 1], [5, 0, .033, .033, .028, 1], [6, 0, .042, .043, .035, 1]];

  function legRun(name, P, tab, th, ids, z, zt, o) {
    const front = name[0] === "F" || name[3] === "F", s = o.side;
    const st = tab.map(function (q, i) {
      const a = P[q[0]], b = P[Math.min(P.length - 1, q[0] + 1)], c = [lerp(a[0], b[0], q[1]), lerp(a[1], b[1], q[1])];
      // across the line of the bone there (feet stand level)
      const p = P[Math.max(0, q[0] - (q[1] === 0 ? 1 : 0))], n = P[Math.min(P.length - 1, q[0] + 1)];
      let dx = n[0] - p[0], dy = n[1] - p[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      if (q[0] >= 5) { dx = 0; dy = -1; }
      const k = q[0] < 2 ? th.up : q[0] === 2 ? lerp(th.up, th.lo, clamp(q[1] * 1.3, 0, 1)) : q[0] >= 5 ? (th.foot || th.lo) : th.lo;
      const kw = (q[0] < 2 ? th.upW || th.up : k), f = q[2] * k, bk = q[3] * k, up = q[0] < 2 ? lerp(zt / z, 1, smooth(0, 1.6, q[0] + q[1])) : 1;
      return { a: [c[0] - dy * f, c[1] + dx * f, s * z * up], b: [c[0] + dy * bk, c[1] - dx * bk, s * z * up], w: q[4] * kw, sq: q[0] >= 5 ? .85 : 1, wts: legW(q[0] + q[1], ids, front), tag: q[0] >= 5 ? "hoof" : "" };
    });
    return st;
  }
  // which bones hold the skin at u along the leg (whole numbers at the joints)
  function legW(u, ids, front) {
    const J = front ? [[.55, ids[0], ids[1]], [1.5, ids[1], ids[2]], [3, ids[2], ids[3]], [4, ids[3], ids[4]]] : [[1.75, ids[0], ids[1]], [3, ids[1], ids[2]], [4, ids[2], ids[3]]];
    const R = front ? [.5, .5, .22, .3] : [.55, .22, .3];
    let w = [J[0][1], 1];
    for (let i = 0; i < J.length; i++) { const f = smooth(-R[i], R[i], u - J[i][0]); if (f > 0) w = f >= 1 ? [J[i][2], 1] : [J[i][1], 1 - f, J[i][2], f]; }
    return w;
  }

  function quad(o) {
    const W = o.W, runs = {}, welds = [], S = { runs: runs, welds: welds };
    const m = function (p) { return [p[0] * W, p[1] * W, (p[2] || 0) * W]; };
    const C = Object.assign({ body: 0x8a6a48, back: null, belly: null, leg: null, hoof: 0x2a2520, face: null, muzzle: null, nose: 0x1d1a18, earIn: 0xc9a58a, eye: 0x1a120c, tail: null, lid: null, pad: 0x242020, claw: 0x2c2620 }, o.coat);
    for (const q of ["back", "belly", "leg", "face", "tail"]) if (C[q] == null) C[q] = C.body;
    if (C.muzzle == null) C.muzzle = C.face; if (C.lid == null) C.lid = shade(C.face, .86);

    // ---- trunk and neck
    const T = o.trunk, nk = o.nk, hx = o.hind.hip[0], sx = o.fore.S[0];
    const tj = function (i) { return [(T[i][0] + T[i][2]) / 2, (T[i][1] + T[i][3]) / 2]; };
    const J = {}, nP = tj(T.length - 1), n0 = o.neck0 || [lerp(tj(nk - 1)[0], tj(nk)[0], .6), lerp(tj(nk - 1)[1], tj(nk)[1], .6)];
    const nAt = function (f) { const u = lerp(nk - .4, T.length - 1, f), i = Math.min(T.length - 2, Math.floor(u)), a = tj(i), b = tj(i + 1); return [lerp(a[0], b[0], u - i), lerp(a[1], b[1], u - i)]; };
    const n1 = nAt(.36), n2 = nAt(.7);
    J[B.pelvis] = m([o.hind.hip[0] + .02, o.hind.hip[1] + .08]);
    const loin = [lerp(hx, sx, .3), o.backJ || .86], chest = [lerp(hx, sx, .58), o.backJ || .86];
    J[B.loin] = m(loin); J[B.chest] = m(chest); J[B.n0] = m(n0); J[B.n1] = m(n1); J[B.n2] = m(n2);
    const H = o.head, ha = H.ang * Math.PI / 180, ax = [Math.cos(ha), -Math.sin(ha)], up = [Math.sin(ha), Math.cos(ha)], hl = H.L;
    const poll = H.at || [T[T.length - 1][0], T[T.length - 1][1]];
    const hp = function (t, u, s) { return [(poll[0] + (ax[0] * t + up[0] * u) * hl) * W, (poll[1] + (ax[1] * t + up[1] * u) * hl) * W, (s || 0) * hl * W]; };
    J[B.head] = H.joint ? hp(H.joint[0], H.joint[1]) : hp(.02, -.18); J[B.jaw] = hp(H.hinge ? H.hinge[0] : .2, H.hinge ? H.hinge[1] : -.3); J[B.lid] = J[B.head];
    const wAt = function (i) {
      const c = tj(i)[0];
      if (i < nk) {
        const a = smooth(hx - .02, loin[0] + .1, c), b = smooth(loin[0] + .02, chest[0] + .06, c);
        return mixW(mixW([B.pelvis, 1], [B.loin, 1], a), [B.chest, 1], b);
      }
      const f = (i - nk + .4) / (T.length - 1 - nk + .4), L = [[-.05, B.chest], [.18, B.n0], [.5, B.n1], [.8, B.n2], [1.12, B.head]];
      for (let q = 0; q < 4; q++) if (f <= L[q + 1][0]) return mixW([L[q][1], 1], [L[q + 1][1], 1], smooth(0, 1, (f - L[q][0]) / (L[q + 1][0] - L[q][0])));
      return [B.head, 1];
    };
    runs.trunk = run("trunk", T.map(function (q, i) { return { a: m([q[0], q[1]]), b: m([q[2], q[3]]), w: q[4] * W, sk: q[5] || 0, sq: i < nk ? o.sq || .94 : 1, wts: wAt(i) }; }), { S: o.segs || 14, n: 2, far: o.trunkFar, farS: 8, capA: .5, capB: .2 });
    const topAt = function (x) { for (let i = 0; i < nk; i++) if (x <= T[i + 1][0]) { const f = clamp((x - T[i][0]) / (T[i + 1][0] - T[i][0] || 1), 0, 1); return lerp(T[i][1], T[i + 1][1], f); } return T[nk][1]; };

    // ---- the head and the lower jaw
    const hs = function (L, w) { return L.map(function (q) { return { a: hp(q[0], q[1]), b: hp(q[0] + (q[5] || 0), q[2]), w: q[3] * hl * W, sk: q[4] || 0, sq: H.sq || 1, wts: typeof w === "function" ? w(q) : w }; }); };
    runs.head = run("head", hs(H.sts, [B.head, 1]), { S: o.headS || 12, n: H.n || 1, far: H.far, farS: 6, capA: .5, capB: H.capB == null ? .45 : H.capB });
    if (H.jaw) runs.jaw = run("jaw", hs(H.jaw, function (q) { return q[0] < .3 ? [B.head, .5, B.jaw, .5] : [B.jaw, 1]; }), { S: 8, n: 1, farS: 5, far: [0, H.jaw.length - 1], capA: .4, capB: .5 });
    welds.push(["trunk", "head", (H.weld || .16) * hl * W]);
    // Keep the mouth inside the existing skinned mesh, with no extra draw
    // calls. Only the close model needs individual teeth and soft tissue.
    const gait = o.move && o.move.gait;
    const arch = o.dentalArch || gait;
    const hasTeeth = !!H.jaw && ["cat","bear","ape","raccoon"].includes(arch);
    if (hasTeeth) {
      J[K.NB] = hp(.60,H.mouth[1]+.095);
      J[K.NB+1] = hp(.58,H.mouth[1]-.045);
      let id = 0;
      K.dentition(arch, 1, (part, rings, sides) => {
        const name = "oral_" + part + id++;
        runs[name] = run(name, rings.map(q => ({
          c: hp(q.u,q.v,q.z), ru:q.h*hl*W, rd:q.h*hl*W, w:q.w*hl*W,
          wts:q.j===1 ? [K.NB+1,1] : q.j===0 ? [K.NB,1] : [K.NB,1-q.j,K.NB+1,q.j],
          tag:K.oralColors[q.color]
        })), { S:sides, n:1, capA:.25, capB:.35, lod:0 });
      });
    }

    // eyes: a wet dark ball, its light, the lid over it
    const E = Object.assign({ r: .05, t: .3, u: -.1, s: .8 }, H.eye || {}), er = E.r * hl * W;
    for (const s of [-1, 1]) {
      const n = s < 0 ? "L" : "R", c = hp(E.t, E.u, s * E.s), fw = E.fwd || .15;
      c[2] -= s * er * .28; const ball = function (nm, c, r, col, wt, S0, oo) { const st = []; const nn = oo && oo.n || 3; for (let i = 0; i < nn; i++) { const a = -Math.PI / 2 + Math.PI * (i + 1) / (nn + 1); st.push({ c: [c[0], c[1], c[2] + s * Math.sin(a) * r * (oo && oo.flat || .8)], r: Math.cos(a) * r, wts: wt, tag: col }); } runs[nm] = run(nm, st, { S: S0, n: 1, capA: .35, capB: .35, flatCap: true, up: [1, 0, 0], far: oo && oo.far, lod: oo && oo.lod, farS: 4 }); };
      ball("eye" + n, c, er, C.eye, [B.head, 1], 8, { far: [1, 2] });
      ball("glint" + n, [c[0] + ax[0] * er * .2 + up[0] * er * .38, c[1] + ax[1] * er * .2 + up[1] * er * .38, c[2] + s * er * .68], er * .24, 0xffffff, [B.head, 1], 4, { n: 2, lod: 0 });
      if (C.pupil != null) ball("pupil" + n, [c[0] + ax[0] * er * .28 + up[0] * er * .04, c[1] + ax[1] * er * .28 + up[1] * er * .04, c[2] + s * er * .5], er * .5, C.pupil, [B.head, 1], 6, { n: 2, lod: 0, flat: .55 });
      if (E.lid !== false) ball("lid" + n, [c[0] + up[0] * er * .4, c[1] + up[1] * er * .4, c[2] - s * er * 1.15], er * 1.12, C.lid, [B.lid, 1], 8, { lod: 0, flat: .8 });
      if (H.pads) { const N = H.pads, q = hp(N[0], N[1], s * N[2]), r = N[3] * hl * W; runs["wh" + n] = run("wh", [-.8, -.25, .35, .85].map(function (k) { const e = Math.sqrt(1.05 - k * k); return { c: [q[0] + ax[0] * k * r * 1.25, q[1] + ax[1] * k * r * 1.25, q[2]], ru: r * e, rd: r * e, w: r * .95 * e, wts: [B.head, 1] }; }), { S: 7, farS: 4, far: [0, 1, 3], capA: .3, capB: .3 }); welds.push(["head", "wh" + n, .05 * hl * W]); }
      if (H.pad && s > 0) { const N = H.pad, L2 = hl * W, q = hp(N[0], N[1]); runs.nose = run("nos", [-1, -.45, .45, 1].map(function (k) { const e = Math.sqrt(1.12 - k * k); return { c: [q[0] - Math.abs(k) * N[2] * .25 * L2, q[1], k * N[2] * L2], ru: N[3] * e * L2, rd: N[3] * e * L2, w: N[3] * 1.1 * e * L2, wts: [B.head, 1], tag: C.nose }; }), { S: 7, farS: 4, far: [0, 1, 2, 3], capA: .3, capB: .3, up: [0, 0, 1], flatCap: true }); }
      if (H.nostril) {
        // on the skin there, wherever the row put it
        const N = H.nostril, L = H.sts; let i = 0; while (i < L.length - 2 && L[i + 1][0] < N[0]) i++;
        const f = clamp((N[0] - L[i][0]) / (L[i + 1][0] - L[i][0]), 0, 1), hi = lerp(L[i][1], L[i + 1][1], f), lo = lerp(L[i][2], L[i + 1][2], f), rim = lerp(L[i][3], L[i + 1][3], f) * Math.sqrt(Math.max(.04, 1 - Math.pow((N[1] - (hi + lo) / 2) / ((hi - lo) / 2), 2)));
        const q = hp(Math.min(N[0], L[L.length - 1][0] + .01), N[1], s * Math.min(N[2], rim * .94)); 
        const d = N[4] ? [ax[0], ax[1], 0] : [ax[0] * .4, ax[1] * .4, s * .9], u = hl * W, at = function (k, r) { return { c: [q[0] + d[0] * k * u, q[1] + d[1] * k * u, q[2] + d[2] * k * u], ru: N[3] * r * u, rd: N[3] * r * u, w: N[3] * r * u * 1.4, wts: [B.head, 1], tag: 0x0d0a09 }; };
        runs["nos" + n] = run("nos" + n, [at(-.02, 1), at(N[4] ? .007 : .006, .85)], { S: 7, capA: false, capB: .1, flatCap: true, lod: 0 }); }
    }
    // ears: a cup, open to the front
    if (o.ear) for (const s of [-1, 1]) {
      const A = o.ear, n = s < 0 ? "L" : "R", id = s < 0 ? B.earL : B.earR, b = hp(A.t, A.u, s * A.s), len = A.len * W, w = A.w * W, d = K.unit([A.dir[0], A.dir[1], A.dir[2] * s]);
      const prof = { point: [.55, .95, 1, .72, .28], leaf: [.42, .85, 1, .78, .3], round: [.8, 1, 1, .85, .5], long: [.5, .8, 1, .85, .35], drop: [.6, .95, 1, .8, .4] }[A.kind || "point"];
      const st = prof.map(function (q, i) { const t = i / (prof.length - 1), dr = (A.droop || 0) * t * t * len, bk = (A.curl || 0) * t * t * len; return { c: [b[0] + d[0] * len * t + bk, b[1] + d[1] * len * t - dr, b[2] + d[2] * len * t], ru: -w * .16 * q * (t < .1 ? -.6 : 1), rd: w * (t < .1 ? .3 : .24) * q, w: w * .5 * q, wts: i === 0 ? [B.head, .6, id, .4] : [id, 1], t: t }; });
      J[id] = b; runs["ear" + n] = run("ear" + n, st, { S: 8, n: 1, far: [0, 2, 4], farS: 4, capA: false, capB: .25, flatCap: true, face: A.face ? [A.face[0], A.face[1], A.face[2] * s] : [1, .2, s * .4] });
    }

    // ---- the legs
    const legs = { FL: [-1, 1], FR: [1, 1], HL: [-1, 0], HR: [1, 0] }, kind = o.feet || "hoof";
    for (const n in legs) {
      const s = legs[n][0], front = legs[n][1], q = front ? o.fore : o.hind, th = Object.assign({ up: 1, lo: 1 }, front ? o.legF : o.legH), ids = B[n], z = th.z * W, zt = (th.zt || th.z * .8) * W;
      const fx = q.foot, cor = (o.hoofH || .047);
      let P, tab;
      if (front) P = [q.blade, [lerp(q.S[0], q.E[0], .6), lerp(q.S[1], q.E[1], .25)], [lerp(q.E[0], q.C[0], .18), lerp(q.E[1], q.C[1], .18)], q.C, q.F];
      else P = [[q.hip[0] + (q.topX || .02), Math.min(topAt(q.hip[0]) - .06, q.hip[1] + .13)], [lerp(q.hip[0], q.K[0], .1) - .015, lerp(q.hip[1], q.K[1], .55)], [lerp(q.K[0], q.A[0], .38), lerp(q.K[1], q.A[1], .38)], q.A, q.F];
      P = P.map(function (p) { return [p[0] * W, p[1] * W]; });
      if (kind === "hoof" || kind === "cloven" || kind === "column") { P.push([(fx - (o.hoofIn || .014)) * W, cor * W], [(fx + .006) * W, 0]); tab = o[front ? "tabF" : "tabH"] || (front ? HOOF_F : HOOF_H); }
      else { P.push([q.F[0] * W, q.F[1] * W * .6]); tab = (o[front ? "tabF" : "tabH"] || (front ? HOOF_F : HOOF_H)).filter(function (r) { return r[0] < 5 && !(r[0] === 4 && r[1] > 0); }); }
      const tk = { up: th.up * W, lo: th.lo * W, upW: (th.upW || th.up) * W, foot: (th.foot || th.lo) * W };
      const st = legRun(n, P, tab, tk, ids, z, zt, { side: s });
      const hoofed = kind === "hoof" || kind === "cloven" || kind === "column";
      if (!hoofed) for (const r of (front ? o.pawF : o.pawH || o.pawF)) st.push({ a: [(fx + r[0]) * W, r[1] * W, s * z], b: [(fx + r[2]) * W, r[3] * W, s * z], w: r[4] * W, sq: .9, wts: [ids[ids.length - 1], 1], tag: "paw" });
      runs[n] = run(n, st, { S: o.legS || 9, n: 1, farS: 5, far: hoofed ? [0, 2, 4, 6, 7, 9, 10, 13] : [0, 2, 4, 6, 7, 9, st.length - 3, st.length - 1], capA: false, capB: hoofed ? .05 : .3, flatCap: true });
      welds.push(["trunk", n, (front ? o.weldF || .1 : o.weldH || .11) * W, front ? .55 : .8]);
      const jm = function (p) { return [p[0] * W, p[1] * W, s * z]; };
      if (front) { const zb = s * lerp(zt, z, .3); J[ids[0]] = [q.blade[0] * W, q.blade[1] * W, zb]; J[ids[1]] = jm(q.S); J[ids[2]] = jm(q.E); J[ids[3]] = jm(q.C); J[ids[4]] = jm(q.F); }
      else { J[ids[0]] = jm(q.hip); J[ids[1]] = jm(q.K); J[ids[2]] = jm(q.A); J[ids[3]] = jm(q.F); }
      // toes with claws
      if (o.toes) for (let i = 0; i < 4; i++) {
        const Q = o.toes, k = i - 1.5, tz = s * z + k * Q.gap * W, x0 = (fx + (front ? Q.xF : Q.xH == null ? Q.xF : Q.xH) - Math.abs(k) * Q.arc) * W, r = Q.r * W, nm = "toe" + n + i, wt = [ids[ids.length - 1], 1];
        runs[nm] = run(nm, [{ a: [x0 - r * 1.2, r * 1.5, tz], b: [x0 - r * 1.1, .1 * r, tz], w: r * .75, wts: wt, tag: "toe" }, { a: [x0, r * 1.75, tz], b: [x0, 0, tz], w: r * .92, wts: wt, tag: "toe" }, { a: [x0 + r * 1.05, r * 1.1, tz], b: [x0 + r * 1.05, .1 * r, tz], w: r * .7, wts: wt, tag: "toe" }], { S: 6, capA: false, capB: .5, flatCap: true, lod: 0 });
        if (Q.claw) runs["claw" + nm] = run("claw" + nm, [{ c: [x0 + r * 1.1, r * .95, tz], r: r * .26, wts: wt, tag: C.claw }, { c: [x0 + r * 1.2 + Q.claw * W * .7, r * .6, tz], r: r * .16, wts: wt, tag: C.claw }, { c: [x0 + r * 1.2 + Q.claw * W, r * .1, tz], r: r * .03, wts: wt, tag: C.claw }], { S: 4, capA: false, capB: .1, flatCap: true, lod: 0 });
      }
    }

    // ---- the tail
    if (o.tail) {
      const L = o.tail.sts, n = L.length - 1, bt = [B.t0, B.t1, B.t2, B.t3], len = [0];
      for (let i = 1; i <= n; i++) len.push(len[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
      const at = function (f) { const d = f * len[n]; let i = 0; while (i < n - 1 && len[i + 1] < d) i++; const u = (d - len[i]) / (len[i + 1] - len[i]); return [lerp(L[i][0], L[i + 1][0], u), lerp(L[i][1], L[i + 1][1], u)]; };
      for (let i = 0; i < 4; i++) J[bt[i]] = m(at(i * .25));
      runs.tail = run("tail", L.map(function (q, i) {
        const f = len[i] / len[n] * 4 - .5, k = Math.floor(f), u = f - k;
        const w = i === 0 ? [B.pelvis, .5, B.t0, .5] : mixW([bt[clamp(k, 0, 3)], 1], [bt[clamp(k + 1, 0, 3)], 1], smooth(.25, .75, u));
        return { c: m([q[0], q[1]]), r: q[2] * W, w: (q[3] || q[2]) * W, wts: w, tag: "tail" };
      }), { S: o.tail.S || 7, n: o.tail.n || 1, farS: 4, far: o.tail.far, capA: .2, capB: .6 });
      if (o.tail.weld !== 0) welds.push(["trunk", "tail", (o.tail.weld || .03) * W]);
    }

    // ---- the coat
    const fam = { trunk: 1, head: 1, jaw: 1, tail: 1 };
    const own = o.paint || null, y1 = T[Math.floor(nk / 2)][1], y0 = T[Math.floor(nk / 2)][3];
    const hide = function (v) { const u = (v.y / W - y0) / (y1 - y0); return mix(mix(C.body, C.back, smooth(.62, 1, u)), C.belly, smooth(.3, .02, u) * smooth(.95, .5, Math.abs(v.z) / (o.legF.z * W + .001))); };
    S.hide = hide;
    // a point of a leg's root as the trunk under it would have it
    const tr = runs.trunk.st, pv = { x: 0, y: 0, z: 0, ca: 0, sa: 0, r: { t: 0 } };
    const over = function (v) {
      const x = v.x / W; let i = 0; while (i < nk - 2 && (T[i + 1][0] + T[i + 1][2]) / 2 < x) i++;
      const a = (T[i][0] + T[i][2]) / 2, b = (T[i + 1][0] + T[i + 1][2]) / 2, f = clamp((x - a) / (b - a), 0, 1), t = lerp(T[i][1], T[i + 1][1], f), u = lerp(T[i][3], T[i + 1][3], f);
      pv.x = v.x; pv.y = v.y; pv.z = v.z; pv.r.t = lerp(tr[i].t, tr[i + 1].t, f); pv.ca = clamp((v.y / W - (t + u) / 2) / ((t - u) / 2), -1, 1); pv.sa = Math.sqrt(1 - pv.ca * pv.ca) * (v.z < 0 ? -1 : 1); return pv;
    };
    S.paint = function (n, v) {
      const tag = v.r && v.r.tag;
      if (typeof tag === "number") return tag;
      if (hasTeeth && n === "jaw" && v.ca > .42) return mix(0x25171a,0x592531,smooth(.52,.84,v.ca));
      if (hasTeeth && n === "head" && v.r.t > .43 && v.ca < -.72)
        return mix(0x311e20,0x51212b,smooth(-.8,-.97,v.ca));
      const h = v.y / W; let c;
      if (n === "trunk") { c = hide(v); if (v.r.t > .7) c = mix(c, C.face, smooth(.75, 1, v.r.t) * .7); }
      else if (n === "head") { c = mix(C.face, C.muzzle, smooth(H.muz || .62, (H.muz || .62) + .2, v.r.t)); if (C.chin && v.ca < -.4) c = mix(c, C.chin, smooth(-.4, -.8, v.ca)); if (v.r.t > .985 && H.nose !== false) c = C.nose; }
      else if (n === "jaw") c = C.chin || C.muzzle;
      else if (n.slice(0, 2) === "wh") c = v.r.t > .3 && v.r.t < .95 && v.ca < .5 && v.ca > -.5 && K.hash(Math.round(v.r.t * 5), Math.round(v.ca * 6), 1) > .62 ? shade(C.muzzle, .62) : C.muzzle;
      else if (n.slice(0, 3) === "ear") c = v.ca > .25 ? mix(C.face, C.earIn, smooth(.25, .6, v.ca)) : C.earBack || C.face;
      else if (fam[n]) c = C.tail;
      else if (LEG[n]) { c = mix(C.leg, hide(v), smooth(.42, .62, h)); if (tag === "hoof") c = shade(C.hoof, .85 + .5 * h / .05); else if (tag === "paw" && v.y < .006 * W) c = C.pad; }
      else if (tag === "toe") c = v.ca < -.75 ? C.pad : C.leg;
      else c = C.body;
      if (own && n.slice(0, 2) !== "wh") { const q = LEG[n] && h > (o.coatY || .52) ? own("trunk", over(v), c, h, C) : own(n, v, c, h, C); if (q != null) c = q; }
      return shade(c, K.grain(v.x * 31, v.y * 31, v.z * 31));
    };
    const FU = o.fur || {};
    S.fur = function (n, v) {
      const tag = v.r && v.r.tag; if (typeof tag === "number" || tag === "hoof") return null;
      const q = FU[n] || (LEG[n] || tag === "toe" ? FU.leg : null) || FU.all || [.3, .004];
      return [q[0], q[1] * (o.furW || 1), LEG[n] || n === "tail" ? 1 : n === "head" ? -1 : -1, n === "trunk" ? .35 : 0];
    };
    S.hair = o.hair || null; S.farHair = o.farHair; S.bump = o.bump || null; S.pattern = o.pattern || null;

    // ---- what the mover needs (metres, the standing animal)
    const F = o.fore, Hh = o.hind, len = (T[nk][2] - T[0][0]) * W;
    S.D = Object.assign({
      j: J, dentition: hasTeeth, W: W, withers: W * (o.high || 1), length: len, kg: o.kg || 100, trunk: !!o.trunkBones,
      legF: B.FL, legH: B.HL, head: { L: hl * W, poll: m(poll), tip: hp(1, -.15), mouth: hp(H.mouth ? H.mouth[0] : .9, H.mouth ? H.mouth[1] : -.25), ang: ha }, eye: { r: er, z: E.s * hl * W, p: hp(E.t, E.u, E.s) },
      footF: [F.foot * W, 0, (o.legF.z) * W], footH: [Hh.foot * W, 0, (o.legH.z) * W],
      saddle: { x: (o.saddle || .1) * W, y: topAt(o.saddle || .1) * W, width: 2 * W * Math.max.apply(null, T.slice(0, nk).map(function (q) { return q[4]; })) },
      feet: kind, half: Math.max.apply(null, T.slice(0, nk).map(function (q) { return q[4]; })) * W, belly: Math.min.apply(null, T.slice(1, nk).map(function (q) { return q[3]; })) * W,
      radius: o.radius ? o.radius * W : 0, gait: "cow", lie: "cow", toe: .04 * W,
    }, o.move || {});
    if (o.extra) o.extra({ S: S, runs: runs, welds: welds, J: J, hp: hp, ax: ax, up: up, hl: hl * W, W: W, C: C, m: m, T: T, nk: nk, topAt: topAt, wAt: wAt, tj: tj, o: o });
    return S;
  }
  const KK = { quad: quad };

  // ================================================================ HORSE
  const HORSE_COATS = {
    bay: { body: 0x7b4527, back: 0x643719, belly: 0x8a5535, leg: 0x1d1917, face: 0x743e22, muzzle: 0x2e2420, mane: 0x16120f, tail: 0x16120f, pts: 1 },
    chestnut: { body: 0x95501f, back: 0x85461b, belly: 0xa55f2e, leg: 0x8c4a20, face: 0x95501f, muzzle: 0x6a4230, mane: 0x8f4a1c, tail: 0x8a4317 },
    black: { body: 0x26211f, back: 0x1e1a18, belly: 0x2e2825, leg: 0x1a1716, face: 0x26211f, muzzle: 0x2e2826, mane: 0x121010, tail: 0x121010 },
    grey: { body: 0xb4b1ac, back: 0xa09d99, belly: 0xc8c5c0, leg: 0x77736f, face: 0xc6c3be, muzzle: 0x4a4644, mane: 0xcac6c0, tail: 0xd2cec8, dapple: 1 },
    palomino: { body: 0xc6964c, back: 0xb78840, belly: 0xd4ab68, leg: 0xc79a55, face: 0xc6964c, muzzle: 0x7a6252, mane: 0xeee2c8, tail: 0xeee2c8 },
    buckskin: { body: 0xc49c62, back: 0xb08a54, belly: 0xd4b27c, leg: 0x1e1a18, face: 0xbc945e, muzzle: 0x3a2e28, mane: 0x16120f, tail: 0x16120f, pts: 1 },
  };
  const HORSE_TRUNK = [[-.505, .84, -.49, .70, .06], [-.465, .93, -.455, .59, .125], [-.35, .99, -.35, .52, .165], [-.19, .985, -.18, .50, .168], [-.03, .945, -.03, .475, .182, .06], [.11, .95, .10, .46, .178, .1], [.225, .995, .22, .455, .155, .2], [.31, 1.0, .355, .47, .14, .3],
    [.40, 1.035, .47, .565, .118, .2], [.485, 1.115, .535, .70, .092, .2], [.57, 1.215, .61, .86, .072, .15], [.645, 1.305, .675, 1.0, .06, .1], [.705, 1.36, .735, 1.10, .056]];
  const HORSE_HEAD = { L: .4, ang: 52, n: 1, hinge: [.16, -.3], sts: [[-.03, -.03, -.36, .13], [.1, .035, -.47, .185, .1], [.23, .05, -.5, .2, .15], [.36, .035, -.41, .185, .1], [.5, .01, -.31, .135], [.66, -.01, -.24, .105], [.8, -.02, -.215, .1], [.91, -.03, -.215, .115], [.98, -.065, -.2, .09]],
    jaw: [[.3, -.3, -.47, .1], [.5, -.22, -.365, .075], [.7, -.19, -.3, .065], [.85, -.17, -.3, .07], [.94, -.18, -.27, .055]], eye: { t: .27, u: -.06, r: .045, s: .17 }, nostril: [.93, -.09, .1, .03], mouth: [.95, -.21] };
  function horse(coatName, blaze, socks) {
    const c = HORSE_COATS[coatName];
    return quad({
      W: 1.55, kg: 500, trunk: HORSE_TRUNK, nk: 8, trunkFar: [0, 2, 4, 6, 7, 9, 11, 12],
      fore: { blade: [.225, .93], S: [.40, .665], E: [.275, .545], C: [.30, .30], F: [.297, .108], foot: .348 },
      hind: { hip: [-.335, .80], K: [-.25, .565], A: [-.435, .335], F: [-.42, .108], foot: -.372 },
      legF: { z: .088, zt: .07 }, legH: { z: .092, zt: .075 },
      head: HORSE_HEAD, ear: { t: .04, u: .02, s: .11, len: .115, w: .055, dir: [.05, 1, .16], face: [1, 0, .5], kind: "leaf" },
      tail: { sts: [[-.485, .915, .026], [-.53, .9, .034], [-.575, .82, .046], [-.59, .66, .055, .05], [-.58, .48, .052, .046], [-.565, .33, .034, .03], [-.555, .24, .01]], far: [0, 2, 4, 6] },
      coat: Object.assign({ hoof: 0x2b2622, nose: 0x232020, earIn: 0x3a302c, chin: c.muzzle, earBack: c.pts ? 0x2a1f19 : null }, c),
      fur: { all: [.16, .004], tail: [1, .006], mane: [1, .006] },
      move: { gait: "horse", lie: "horse", nod: .05, tailRun: .5, swish: 3, toe: .05, runNeck: .2 },
      paint: function (n, v, col, h) {
        if (n === "head" && blaze && v.ca > .55 && Math.abs(v.z) < .028 && v.r.t < .97) return 0xefeae2;
        if (LEG[n] && socks && socks.indexOf(n) >= 0 && h > .045) return mix(0xece6dc, col, smooth(.17, .2, h));
        if (n === "trunk" && c.dapple) return mix(col, 0xdad7d2, .55 * smooth(.55, .75, noise(v.x * 11, v.y * 11, v.z * 11)) * smooth(-.5, .2, v.ca));
        if (n === "mane") return v.ca > 0 ? c.mane : shade(c.mane, .8);
        return null;
      },
      extra: function (E) {
        // the mane falls to the right of the crest, ragged; the forelock between the ears
        const st = [], N = 9;
        for (let i = 0; i <= N; i++) {
          const f = i / N, u = lerp(7.2, 12.15, f), k = Math.min(11, Math.floor(u)), q = E.T[k], r = E.T[k + 1], t = u - k, x = lerp(q[0], r[0], t), y = lerp(q[1], r[1], t);
          const d = Math.sin(Math.PI * clamp(f * .86 + .1, 0, 1)), hang = (.085 + .06 * d) * (i % 2 ? 1 : .82);
          st.push({ a: [(x - .006) * E.W, (y + .02 + .012 * d) * E.W, 0], b: [(x + .035 * d) * E.W, (y - hang) * E.W, (.03 + .06 * d * (q[4] / .1)) * E.W], w: (.018 + .008 * d) * E.W, sk: -.4, wts: E.wAt(k + (t > .5 ? 1 : 0)) });
        }
        E.runs.mane = run("mane", st, { S: 6, n: 1, farS: 4, far: [0, 3, 6, 9], capA: .5, capB: .5 });
        const p0 = E.hp(-.02, .07), p1 = E.hp(.14, .1), p2 = E.hp(.32, .06), p3 = E.hp(.42, .035);
        E.runs.lock = run("mane", [{ c: p0, ru: .012 * E.W, rd: .02 * E.W, w: .026 * E.W, wts: [B.head, 1] }, { c: p1, ru: .012 * E.W, rd: .02 * E.W, w: .03 * E.W, wts: [B.head, 1] }, { c: p2, ru: .008 * E.W, rd: .012 * E.W, w: .02 * E.W, wts: [B.head, 1] }, { c: p3, ru: .003 * E.W, rd: .003 * E.W, w: .006 * E.W, wts: [B.head, 1] }], { S: 5, lod: 0 });
        const pt = E.S.paint; E.S.paint = function (n, v) { return n === "lock" ? shade(c.mane, .9 + .2 * noise(v.x * 90, v.y * 20, v.z * 90)) : n === "mane" || (n === "tail" && v.r.t > .1) ? shade(n === "mane" ? c.mane : c.tail, .82 + .36 * noise(v.x * 60, v.y * 9, v.z * 60)) : pt(n, v); };
      },
    });
  }


  // ================================================================ PATTERNS
  // a net of points jittered in their squares: the two nearest, and which
  const CE = { a: 0, b: 0, id: 0, dx: 0, dy: 0 };
  function cells(x, y, j) {
    const X = Math.floor(x), Y = Math.floor(y); CE.a = CE.b = 9;
    for (let q = -1; q < 2; q++) for (let r = -1; r < 2; r++) {
      const cx = X + q, cy = Y + r, px = cx + .5 + (K.hash(cx, cy, 1) - .5) * j, py = cy + .5 + (K.hash(cx, cy, 2) - .5) * j, d = Math.hypot(px - x, py - y);
      if (d < CE.a) { CE.b = CE.a; CE.a = d; CE.id = K.hash(cx, cy, 3); CE.dx = x - px; CE.dy = y - py; } else if (d < CE.b) CE.b = d;
    }
    return CE;
  }
  // where on the hide (metres): along the run and round it
  function hideUV(n, v, W) {
    const a = Math.acos(clamp(v.ca, -1, 1));
    if (LEG[n]) return [v.y, a * .055 * W + (n[0] === "H" ? 3 : 7) * W];
    if (n === "trunk") return [v.r.t * 1.75 * W, a * .27 * W];
    return [v.x * 1.02 + 9 * W, a * .13 * W];
  }
  const RECT = { trunk: [0, 0, 1, .5], head: [0, .5, .5, .75], FL: [.5, .5, 1, .75], FR: [.5, .5, 1, .75], HL: [0, .75, .5, 1], HR: [0, .75, .5, 1], tail: [.5, .75, .96, .96] };
  const HEAD = { trunk: RECT.trunk, head: RECT.head, FL: RECT.FL, FR: RECT.FR, HL: RECT.HL, HR: RECT.HR, tail: RECT.tail };

  // ================================================================ ZEBRA
  function zebra() {
    const T = HORSE_TRUNK.map(function (q, i) { return i < 8 ? q : [q[0] - .02 * (i - 7) * .5, q[1] - .012 * (i - 7), q[2] - .02 * (i - 7) * .5, q[3] - .01 * (i - 7), q[4] * 1.04, q[5] || 0]; });
    const c = { body: 0xf0ece4, back: 0xf0ece4, belly: 0xf4f1ea, leg: 0xf0ece4, face: 0xeeeae2, muzzle: 0x35302d, chin: 0x35302d, nose: 0x1c1a19, hoof: 0x2b2622, earIn: 0xb8b2a8, tail: 0xeeeae2 }, ink = 0x1b1817, W = 1.35;
    return quad({
      W: W, kg: 320, trunk: T, nk: 8, trunkFar: [0, 2, 4, 6, 7, 9, 11, 12],
      fore: { blade: [.225, .93], S: [.395, .665], E: [.275, .545], C: [.30, .30], F: [.297, .108], foot: .345 }, hind: { hip: [-.335, .80], K: [-.25, .565], A: [-.435, .335], F: [-.42, .108], foot: -.375 },
      legF: { z: .09, zt: .072, lo: .97 }, legH: { z: .094, zt: .076, lo: .97 },
      head: Object.assign({}, HORSE_HEAD, { L: .42 }), ear: { t: .04, u: .02, s: .12, len: .15, w: .08, dir: [.02, 1, .22], face: [1, 0, .5], kind: "round" },
      tail: { sts: [[-.485, .915, .024], [-.53, .88, .024], [-.56, .74, .02], [-.565, .56, .018], [-.565, .42, .032], [-.56, .3, .024], [-.56, .24, .006]], far: [0, 2, 4, 6] },
      coat: c, fur: { all: [.14, .004], tail: [.5, .006], mane: [1, .006] },
      move: { gait: "horse", lie: "horse", nod: .05, tailRun: .4, swish: 2, toe: .05 },
      pattern: { name: "zebra", on: HEAD },
      paint: function (n, v, col, h) {
        const st = function (s, w) { return Math.sin(s * TAU) > w ? ink : null; };
        if (n === "trunk") {
          const s = v.r.t * 11.5, x = v.x / W; if (v.ca < -.86) return x > -.3 && x < .35 ? c.belly : null;
          if (v.ca > .985) return ink;
          // upright on the neck and the ribs, over the haunch they lie down
          const hq = smooth(-.12, -.34, x), y = (1 - h) * 5.2;
          return st(lerp(s + .25 * noise(v.x * 6, v.y * 5, 3) + .12 * (1 - h), y + (x + .34) * 3.1 + .2 * noise(v.x * 7, v.y * 7, 1) + .1, hq), -.05 + .5 * smooth(-.35, -.8, v.ca));
        }
        if (LEG[n]) { if (h > .6 && n[0] === "H") return st((1 - h) * 5.2 + (v.x / W + .34) * 3.1 + .2 * noise(v.x * 7, v.y * 7, 1) + .1, -.05); return st(h * (h < .3 ? 22 : 15) + .3 * noise(v.x * 12, v.y * 6, v.z * 9), .05); }
        if (n === "head") return v.r.t > .8 ? null : st((v.ca > .2 ? v.z / W * 22 + .5 : (v.x * .5 + v.y) / W * 17) + .2 * noise(v.x * 9, v.y * 9, 2), .1);
        if (n === "tail" && v.r.t < .55) return st(v.r.t * 12, .1);
        return null;
      },
      extra: function (E) {
        // an upright mane, striped with the neck
        const st = []; for (let i = 0; i <= 8; i++) { const u = lerp(7.4, 12.1, i / 8), k = Math.min(11, Math.floor(u)), q = E.T[k], r = E.T[k + 1], t = u - k, x = lerp(q[0], r[0], t), y = lerp(q[1], r[1], t), hh = .03 + .055 * Math.sin(Math.PI * clamp(i / 8 * .9 + .08, 0, 1)); st.push({ a: [(x - hh * .6) * W, (y + hh) * W], b: [(x + .02) * W, (y - .03) * W], w: .016 * W, wts: E.wAt(k + (t > .5 ? 1 : 0)) }); }
        E.runs.mane = run("mane", st, { S: 6, n: 2, farS: 4, far: [0, 4, 8] });
        const pt = E.S.paint; E.S.paint = function (n, v) { return n === "mane" ? (v.ca > .7 ? 0x2a2523 : Math.sin(v.r.t * 5.4 * TAU) > 0 ? ink : 0xe9e4da) : n === "tail" && v.r.t > .55 ? shade(0x1b1817, .8 + .5 * noise(v.x * 50, v.y * 9, v.z * 50)) : pt(n, v); };
      },
    });
  }
  const TAU = Math.PI * 2;

  // ================================================================ SIDE VIEWS
  // Back, belly and head of each animal, station by station from rump to poll
  // ([top x, top y, belly x, belly y, half width, skirt], withers = 1), and the
  // head along its own axis. Measured with tools/match.mjs: the body is posed
  // like an animal in a scientific side view (tools/refs/animals) and the lines
  // moved to where two or more of those agree they lie.
  const SIDE = {
    cow: { trunk: [[-.55, .898, -.54, .7, .06], [-.52, .978, -.5, .57, .145], [-.4, .988, -.39, .498, .195], [-.24, .976, -.22, .459, .2], [-.05, .964, -.04, .427, .222, .1], [.12, .962, .12, .428, .212, .12], [.27, .982, .271, .42, .178, .22], [.372, .973, .424, .418, .15, .25], [.463, .974, .534, .49, .12, .2], [.553, .997, .603, .621, .095, .1], [.632, 1.032, .669, .732, .08], [.701, 1.072, .729, .818, .075]],
      head: { L: .37, sts: [[-.04, 0, -.3, .16], [.06, .05, -.38, .215], [.2, .05, -.42, .225], [.38, .025, -.37, .18], [.56, .023, -.331, .15], [.74, .022, -.289, .145], [.89, .024, -.255, .165], [.98, -.026, -.204, .14]], jaw: [[.3, -.28, -.43, .12], [.55, -.21, -.401, .09], [.78, -.19, -.367, .1], [.93, -.2, -.293, .09]] } },
    bison: { trunk: [[-.521, .679, -.508, .456, .05], [-.475, .743, -.459, .416, .11], [-.36, .785, -.35, .396, .145], [-.201, .814, -.189, .377, .155], [-.04, .867, -.029, .35, .172, .2], [.1, .916, .1, .332, .182, .35], [.211, .933, .22, .314, .18, .45], [.313, .906, .36, .31, .168, .35], [.402, .858, .47, .345, .152, .2], [.475, .801, .54, .42, .132, .1], [.543, .742, .585, .5, .118]],
      head: { L: .357, sts: [[-.1, -.06, -.4, .22], [.04, .08, -.46, .3], [.2, .1, -.48, .32], [.38, .06, -.43, .26], [.56, .051, -.35, .2], [.74, .025, -.309, .18], [.9, -.024, -.321, .18], [.98, -.086, -.29, .15]], jaw: [[.3, -.3, -.5, .17], [.55, -.25, -.459, .13], [.78, -.22, -.411, .12], [.93, -.22, -.38, .1]] } },
    whitetail: { trunk: [[-.499, .836, -.493, .755, .04], [-.461, .935, -.452, .673, .095], [-.35, 1.005, -.35, .613, .122], [-.18, 1.001, -.17, .6, .117], [-.02, .975, -.02, .562, .132, .1], [.12, .967, .12, .545, .128, .18], [.23, .985, .24, .53, .11, .28], [.309, 1, .355, .55, .094, .3], [.387, 1.057, .454, .659, .074, .2], [.452, 1.143, .504, .805, .06, .1], [.518, 1.237, .556, .949, .05], [.575, 1.304, .602, 1.085, .045]],
      head: { L: .293, sts: [[-.04, -.02, -.3, .14], [.1, .04, -.42, .2], [.26, .045, -.42, .2], [.42, 0, -.33, .15], [.6, .001, -.273, .105], [.78, -.005, -.211, .085], [.92, -.01, -.196, .088], [.99, -.05, -.178, .065]], jaw: [[.3, -.27, -.42, .1], [.55, -.2, -.352, .07], [.78, -.17, -.296, .06], [.93, -.17, -.233, .05]] } },
    elk: { trunk: [[-.499, .832, -.493, .764, .04], [-.461, .921, -.452, .677, .095], [-.349, .984, -.35, .608, .122], [-.179, .987, -.17, .595, .117], [-.02, .977, -.02, .574, .132, .1], [.12, .985, .12, .581, .128, .18], [.23, 1.004, .239, .582, .11, .28], [.31, .994, .353, .588, .094, .3], [.391, 1.033, .454, .664, .074, .2], [.453, 1.139, .507, .783, .06, .1], [.514, 1.276, .561, .903, .05], [.568, 1.367, .608, 1.029, .045]],
      head: { L: .285 } },
    caribou: { trunk: [[-.503, .905, -.49, .71, .04], [-.463, .975, -.45, .622, .095], [-.35, 1.013, -.35, .577, .122], [-.18, 1, -.17, .588, .117], [-.02, .982, -.02, .569, .132, .1], [.12, .978, .12, .57, .128, .18], [.231, .984, .238, .577, .11, .28], [.312, .973, .351, .598, .094, .3], [.391, 1.03, .452, .676, .074, .2], [.452, 1.144, .505, .803, .06, .1], [.516, 1.25, .555, .951, .05], [.574, 1.309, .601, 1.093, .045]],
      head: { L: .324, sts: [[-.04, -.02, -.3, .14], [.1, .04, -.42, .2], [.26, .045, -.42, .2], [.42, 0, -.33, .15], [.6, .008, -.326, .142], [.78, .007, -.282, .115], [.92, -.001, -.247, .119], [.99, -.049, -.213, .088]], jaw: [[.3, -.27, -.42, .1], [.55, -.2, -.356, .07], [.78, -.17, -.31, .06], [.93, -.17, -.252, .05]] } },
    moose: { trunk: [[-.418, .807, -.413, .728, .04], [-.389, .879, -.382, .66, .09], [-.3, .931, -.3, .602, .115], [-.16, .937, -.15, .575, .118], [-.02, .955, -.02, .545, .13, .15], [.1, .997, .1, .531, .128, .25], [.199, 1.037, .21, .52, .112, .4], [.276, 1.035, .33, .526, .1, .35], [.343, 1.024, .421, .597, .085, .2], [.409, 1.031, .476, .695, .072, .1], [.475, 1.077, .523, .788, .062], [.525, 1.121, .555, .846, .058]],
      head: { L: .375, sts: [[-.04, -.02, -.28, .13], [.08, .03, -.36, .17], [.24, .03, -.35, .17], [.42, 0, -.28, .135], [.6, .002, -.291, .115], [.76, .001, -.314, .125], [.9, -.036, -.317, .13], [.98, -.099, -.289, .1]], jaw: [[.3, -.24, -.37, .09], [.55, -.2, -.351, .075], [.78, -.22, -.363, .075], [.92, -.24, -.338, .06]] } },
    sheep: { trunk: [[-.523, .892, -.51, .68, .05], [-.481, .972, -.47, .57, .125], [-.36, 1, -.36, .501, .16], [-.2, .99, -.19, .489, .17], [-.04, .973, -.03, .467, .185, .1], [.12, .961, .12, .469, .175, .15], [.25, .968, .25, .459, .145, .25], [.33, .975, .372, .476, .12, .28], [.408, 1.037, .472, .586, .095, .2], [.476, 1.12, .531, .745, .078, .1], [.542, 1.194, .579, .894, .068], [.594, 1.244, .617, 1.017, .062]],
      head: { L: .294, sts: [[-.04, -.02, -.32, .16], [.08, .05, -.42, .21], [.24, .06, -.43, .21], [.42, .01, -.34, .155], [.6, .011, -.301, .115], [.78, .004, -.275, .1], [.92, -.019, -.265, .1], [.99, -.078, -.225, .075]], jaw: [[.3, -.28, -.44, .1], [.55, -.21, -.371, .075], [.78, -.18, -.34, .07], [.93, -.18, -.3, .055]] } },
    goat: { trunk: [[-.521, .882, -.514, .755, .05], [-.48, .957, -.472, .634, .125], [-.36, .99, -.36, .526, .16], [-.2, .988, -.19, .494, .17], [-.04, .971, -.03, .467, .185, .1], [.12, .964, .12, .472, .175, .15], [.25, .985, .25, .48, .145, .25], [.33, .99, .37, .503, .12, .28], [.41, 1.029, .469, .603, .095, .2], [.48, 1.099, .53, .749, .078, .1], [.544, 1.189, .581, .879, .068], [.592, 1.262, .621, .986, .062]],
      head: { L: .312, sts: [[-.04, -.02, -.32, .16], [.08, .05, -.42, .21], [.24, .06, -.43, .21], [.42, .01, -.34, .155], [.6, .008, -.301, .115], [.78, -.016, -.275, .1], [.92, -.061, -.27, .1], [.99, -.12, -.24, .075]], jaw: [[.3, -.28, -.44, .1], [.55, -.21, -.371, .075], [.78, -.18, -.34, .07], [.93, -.18, -.3, .055]] } },
    mountainGoat: { trunk: [[-.519, .862, -.51, .68, .05], [-.48, .95, -.47, .566, .125], [-.36, .991, -.36, .479, .16], [-.2, .99, -.19, .454, .17], [-.04, .982, -.03, .434, .185, .1], [.12, .988, .12, .45, .175, .15], [.25, 1.013, .25, .465, .145, .25], [.329, 1.012, .37, .5, .12, .28], [.409, 1.039, .47, .6, .095, .2], [.481, 1.095, .53, .75, .078, .1], [.548, 1.158, .58, .89, .068], [.6, 1.206, .62, 1, .062]],
      head: { L: .351, sts: [[-.04, -.02, -.32, .16], [.08, .05, -.42, .21], [.24, .06, -.43, .21], [.42, .01, -.34, .155], [.6, -.017, -.274, .115], [.78, -.015, -.251, .1], [.92, -.015, -.25, .1], [.99, -.06, -.22, .075]], jaw: [[.3, -.28, -.44, .1], [.55, -.21, -.344, .075], [.78, -.18, -.316, .07], [.93, -.18, -.28, .055]] } },
    bighorn: { trunk: [[-.519, .846, -.51, .68, .05], [-.479, .928, -.47, .57, .125], [-.36, .97, -.36, .5, .16], [-.2, .977, -.19, .487, .17], [-.04, .971, -.03, .465, .185, .1], [.12, .969, .12, .471, .175, .15], [.25, .983, .25, .477, .145, .25], [.331, .982, .368, .521, .12, .28], [.411, 1.025, .465, .634, .095, .2], [.48, 1.099, .527, .772, .078, .1], [.545, 1.18, .579, .897, .068], [.595, 1.24, .619, 1.01, .062]],
      head: { L: .321, sts: [[-.04, -.02, -.32, .16], [.08, .05, -.42, .21], [.24, .06, -.43, .21], [.42, .01, -.34, .155], [.6, .011, -.301, .115], [.78, .009, -.275, .1], [.92, -.002, -.27, .1], [.99, -.054, -.24, .075]], jaw: [[.3, -.28, -.44, .1], [.55, -.21, -.36, .075], [.78, -.18, -.336, .07], [.93, -.18, -.3, .055]] } },
    pig: { trunk: [[-.679, .781, -.669, .459, .09], [-.63, .906, -.619, .377, .2], [-.48, .969, -.47, .348, .255], [-.26, .996, -.251, .342, .275], [0, 1.001, 0, .332, .285], [.22, .986, .22, .33, .275, .05], [.4, .955, .41, .334, .25, .1], [.52, .921, .549, .363, .22, .1], [.6, .88, .64, .397, .19], [.66, .848, .692, .432, .175]],
      head: { L: .472, sts: [[-.1, -.02, -.6, .36], [.08, .04, -.62, .38], [.28, .02, -.56, .33], [.46, -.055, -.45, .24], [.62, -.112, -.385, .18], [.8, -.118, -.34, .155], [.94, -.126, -.324, .155], [1, -.135, -.32, .165]], jaw: [[.3, -.42, -.64, .24], [.5, -.36, -.571, .17], [.72, -.33, -.489, .12], [.88, -.31, -.415, .09]] } },
    boar: { trunk: [[-.6, .747, -.591, .504, .06], [-.56, .839, -.55, .396, .13], [-.43, .901, -.42, .357, .165], [-.24, .926, -.231, .37, .185], [-.04, .937, -.031, .355, .2, .1], [.15, .938, .15, .327, .2, .2], [.3, .942, .299, .348, .19, .3], [.408, .938, .455, .407, .17, .25], [.494, .919, .553, .46, .15, .1], [.572, .89, .615, .499, .135]],
      head: { L: .497, sts: [[-.08, -.02, -.48, .24], [.08, .05, -.5, .26], [.26, .03, -.44, .23], [.44, -.015, -.371, .165], [.62, -.032, -.31, .115], [.8, -.042, -.264, .09], [.93, -.048, -.235, .09], [.99, -.045, -.215, .1]], jaw: [[.3, -.32, -.48, .14], [.5, -.25, -.421, .1], [.72, -.21, -.348, .075], [.88, -.2, -.281, .055]] } },
    giraffe: { trunk: [[-.401, .72, -.39, .6, .03], [-.37, .776, -.36, .525, .085], [-.28, .816, -.28, .5, .115], [-.16, .864, -.15, .504, .125], [-.03, .936, -.02, .502, .135, .1], [.089, 1.024, .099, .498, .13, .2], [.177, 1.079, .198, .516, .115, .35], [.245, 1.095, .293, .587, .1, .35], [.321, 1.169, .385, .743, .082, .2], [.408, 1.316, .457, .988, .062, .1], [.491, 1.498, .528, 1.215, .048], [.567, 1.632, .597, 1.407, .04], [.619, 1.712, .644, 1.537, .037]],
      head: { L: .258, sts: [[-.04, 0, -.26, .12], [.08, .06, -.36, .165], [.24, .08, -.36, .165], [.4, .03, -.3, .13], [.58, .011, -.261, .095], [.76, 0, -.23, .085], [.91, -.005, -.204, .088], [.99, -.04, -.17, .06]], jaw: [[.3, -.24, -.38, .09], [.55, -.18, -.329, .07], [.78, -.16, -.284, .06], [.93, -.16, -.221, .05]] } },
    elephant: { trunk: [[-.492, .698, -.48, .54, .08], [-.465, .789, -.45, .45, .165], [-.36, .876, -.35, .411, .215], [-.19, .916, -.18, .396, .25], [0, .895, 0, .393, .262, .05], [.14, .926, .15, .41, .25, .1], [.26, .978, .268, .462, .22, .15], [.332, .964, .367, .518, .19, .15], [.393, .963, .43, .558, .165, .1], [.444, .986, .474, .593, .15]],
      head: { L: .327 } },
    rhino: { trunk: [[-.781, .746, -.768, .455, .09], [-.72, .877, -.709, .354, .2], [-.55, .956, -.54, .322, .27], [-.3, .961, -.291, .296, .3], [-.02, .928, -.02, .267, .31, .05], [.22, .941, .22, .271, .285, .1], [.4, .983, .4, .295, .25, .2], [.52, .998, .578, .348, .215, .25], [.639, .972, .699, .387, .19, .15], [.736, .903, .793, .387, .165, .1], [.815, .822, .856, .374, .15]],
      head: { L: .498, sts: [[-.06, .02, -.5, .22], [.08, .08, -.5, .25], [.24, .05, -.46, .25], [.42, -.02, -.38, .21], [.6, .011, -.351, .175], [.78, .05, -.34, .175], [.92, .022, -.35, .19], [.99, -.066, -.35, .17]], jaw: [[.3, -.34, -.5, .16], [.55, -.27, -.431, .12], [.78, -.26, -.41, .13], [.93, -.27, -.39, .12]] } },
    lion: { trunk: [[-.62, .797, -.609, .685, .05], [-.575, .882, -.562, .559, .11], [-.45, .942, -.45, .495, .142], [-.26, .933, -.25, .505, .13], [-.071, .912, -.06, .454, .142, .1], [.12, .907, .12, .429, .148, .15], [.29, .952, .291, .391, .138, .25], [.4, .963, .443, .389, .122, .25], [.488, .966, .553, .528, .108, .1], [.572, .992, .622, .661, .1], [.646, 1.026, .684, .733, .095]],
      head: { L: .365, sts: [[-.1, -.08, -.46, .2], [.04, .05, -.53, .33], [.2, .135, -.54, .41], [.36, .155, -.51, .415], [.47, .119, -.449, .35], [.57, .045, -.424, .27], [.67, .002, -.421, .235], [.76, -.032, -.416, .2]], jaw: [[.22, -.4, -.59, .23], [.4, -.42, -.61, .215], [.55, -.42, -.579, .185], [.69, -.42, -.545, .15]] } },
    tiger: { trunk: [[-.671, .812, -.651, .595, .054], [-.621, .899, -.603, .486, .119], [-.486, .952, -.486, .463, .153], [-.281, .937, -.271, .502, .14], [-.076, .921, -.065, .452, .153, .1], [.13, .92, .13, .422, .16, .15], [.313, .959, .313, .411, .149, .25], [.432, .965, .474, .426, .132, .25], [.528, .963, .597, .514, .117, .1], [.62, .977, .676, .618, .108], [.703, .993, .74, .707, .103]],
      head: { L: .355, sts: [[-.1, -.08, -.46, .2], [.04, .05, -.53, .33], [.2, .135, -.54, .41], [.36, .155, -.51, .415], [.47, .121, -.47, .35], [.57, .053, -.434, .27], [.67, .014, -.435, .235], [.76, -.024, -.425, .2]], jaw: [[.22, -.4, -.59, .23], [.4, -.42, -.61, .215], [.55, -.42, -.579, .185], [.69, -.42, -.547, .15]] } },
    cheetah: { trunk: [[-.618, .827, -.606, .708, .04], [-.574, .919, -.56, .605, .085], [-.45, .963, -.45, .576, .108], [-.26, .955, -.25, .608, .1], [-.06, .935, -.051, .567, .112, .1], [.13, .94, .13, .495, .12, .15], [.29, .986, .301, .44, .112, .25], [.39, .988, .44, .481, .096, .2], [.469, .995, .54, .624, .078], [.55, 1.022, .598, .741, .068], [.61, 1.05, .639, .825, .064]],
      head: { L: .305, sts: [[-.1, -.08, -.46, .19], [.04, .05, -.53, .314], [.2, .185, -.54, .389], [.36, .205, -.51, .394], [.47, .174, -.439, .332], [.57, .061, -.41, .257], [.67, .02, -.4, .223], [.76, -.015, -.38, .19]], jaw: [[.22, -.4, -.59, .23], [.4, -.42, -.61, .215], [.55, -.42, -.579, .185], [.69, -.42, -.545, .15]] } },
    snowLeopard: { trunk: [[-.698, .864, -.678, .58, .064], [-.646, .947, -.627, .474, .141], [-.505, 1.002, -.504, .439, .182], [-.293, .993, -.281, .464, .166], [-.08, .969, -.068, .421, .182, .1], [.134, .949, .134, .404, .189, .15], [.325, .969, .324, .4, .177, .25], [.449, .968, .489, .418, .156, .25], [.548, .97, .614, .516, .138, .1], [.642, .99, .697, .614, .128], [.727, 1.014, .767, .68, .122]],
      head: { L: .372, sts: [[-.1, -.08, -.46, .2], [.04, .05, -.53, .33], [.2, .135, -.54, .41], [.36, .155, -.51, .415], [.47, .107, -.469, .35], [.57, .007, -.448, .27], [.67, -.034, -.441, .235], [.76, -.057, -.424, .2]], jaw: [[.22, -.4, -.59, .23], [.4, -.42, -.61, .215], [.55, -.42, -.623, .185], [.69, -.42, -.568, .15]] } },
    brown: { trunk: [[-.66, .695, -.648, .468, .07], [-.61, .816, -.599, .389, .165], [-.46, .903, -.46, .349, .2], [-.261, .936, -.25, .343, .212], [-.05, .942, -.05, .367, .22], [.14, .97, .14, .383, .212, .1], [.28, 1.003, .289, .369, .188, .25], [.39, .963, .45, .376, .165, .2], [.49, .922, .566, .443, .148, .1], [.581, .915, .653, .515, .135], [.661, .928, .715, .583, .126]],
      head: { L: .411, sts: [[-.08, -.04, -.46, .23], [.08, .06, -.49, .33], [.25, .09, -.47, .36], [.41, .06, -.43, .325], [.52, -.039, -.431, .24], [.65, -.069, -.42, .19], [.8, -.067, -.401, .175], [.89, -.09, -.356, .13]], jaw: [[.25, -.35, -.55, .21], [.48, -.35, -.551, .165], [.68, -.33, -.519, .13], [.8, -.33, -.477, .095]] } },
    black: { trunk: [[-.659, .691, -.65, .5, .07], [-.61, .815, -.6, .409, .165], [-.46, .891, -.46, .353, .2], [-.26, .904, -.25, .34, .212], [-.05, .908, -.05, .331, .22], [.14, .924, .14, .312, .212, .1], [.28, .924, .29, .306, .188, .25], [.39, .908, .45, .361, .165, .2], [.489, .933, .563, .46, .148, .1], [.578, .933, .649, .537, .135], [.659, .941, .711, .604, .126]],
      head: { L: .361, sts: [[-.08, -.04, -.46, .23], [.08, .06, -.49, .33], [.25, .09, -.47, .36], [.41, .06, -.43, .325], [.52, -.014, -.416, .24], [.65, -.063, -.397, .19], [.8, -.098, -.369, .175], [.89, -.143, -.318, .13]], jaw: [[.25, -.35, -.55, .21], [.48, -.35, -.536, .165], [.68, -.33, -.496, .13], [.8, -.33, -.447, .095]] } },
    polar: { trunk: [[-.683, .625, -.676, .5, .07], [-.632, .755, -.624, .41, .165], [-.478, .859, -.478, .355, .2], [-.271, .906, -.26, .343, .212], [-.052, .909, -.052, .345, .22], [.146, .919, .146, .348, .212, .1], [.291, .933, .301, .358, .188, .25], [.403, .93, .464, .405, .165, .2], [.555, .939, .63, .52, .127, .1], [.698, .923, .77, .592, .116], [.833, .925, .886, .655, .108]],
      head: { L: .37, sts: [[-.08, -.04, -.46, .19], [.08, .06, -.49, .26], [.25, .09, -.47, .285], [.41, .05, -.43, .25], [.52, .012, -.417, .215], [.65, -.03, -.377, .19], [.8, -.077, -.347, .175], [.89, -.107, -.316, .13]], jaw: [[.25, -.35, -.55, .21], [.48, -.35, -.535, .165], [.68, -.33, -.471, .13], [.8, -.33, -.408, .095]] } },
    raccoon: { trunk: [[-.82, .76, -.811, .515, .08], [-.75, .952, -.74, .397, .2], [-.55, 1.092, -.55, .316, .28], [-.28, 1.125, -.28, .285, .3], [0, 1.062, 0, .264, .29], [.24, .977, .24, .304, .25, .05], [.422, .922, .439, .366, .21, .1], [.547, .893, .599, .419, .175], [.641, .906, .696, .524, .155], [.711, .926, .76, .643, .145], [.77, .946, .8, .714, .14]],
      head: { L: .444, sts: [[-.08, -.04, -.44, .24], [.08, .06, -.46, .35], [.25, .09, -.45, .39], [.42, .03, -.4, .33], [.55, -.092, -.348, .21], [.7, -.139, -.319, .14], [.87, -.17, -.3, .1], [.97, -.2, -.28, .07]], jaw: [[.25, -.33, -.49, .2], [.5, -.31, -.43, .13], [.75, -.29, -.38, .08], [.9, -.28, -.35, .05]] } },
    cottontail: { trunk: [[-.862, .557, -.852, .336, .1], [-.801, .836, -.79, .188, .29], [-.58, 1.056, -.58, .13, .39], [-.28, 1.121, -.28, .198, .38], [.02, 1.081, .02, .25, .33], [.259, 1.004, .271, .254, .28, .05], [.42, .937, .462, .259, .24, .1], [.5, .93, .58, .353, .22, .05], [.56, .96, .647, .477, .205], [.61, 1, .697, .567, .19], [.65, 1.04, .728, .629, .18]],
      head: { L: .715, sts: [[-.12, -.1, -.46, .22], [.04, .06, -.54, .31], [.22, .13, -.55, .34], [.4, .12, -.53, .325], [.56, .088, -.47, .28], [.7, .035, -.434, .24], [.81, -.014, -.425, .2], [.88, -.067, -.397, .15]], jaw: [[.3, -.42, -.57, .2], [.55, -.42, -.509, .16], [.75, -.4, -.44, .1]] } },
    jack: { trunk: [[-.743, .544, -.731, .446, .08], [-.688, .848, -.68, .324, .232], [-.499, 1.086, -.499, .294, .312], [-.241, 1.132, -.241, .369, .304], [.017, 1.045, .017, .424, .264], [.224, .957, .232, .437, .224, .05], [.361, .925, .397, .425, .192, .1], [.43, .93, .501, .485, .176, .05], [.482, .96, .561, .591, .164], [.525, 1, .603, .686, .152], [.559, 1.04, .628, .759, .144]],
      head: { L: .702, sts: [[-.12, -.1, -.46, .22], [.04, .06, -.54, .31], [.22, .13, -.55, .34], [.4, .12, -.53, .325], [.56, .051, -.487, .28], [.7, -.017, -.466, .24], [.81, -.07, -.464, .2], [.88, -.12, -.43, .15]], jaw: [[.3, -.42, -.57, .2], [.55, -.42, -.533, .16], [.75, -.4, -.482, .1]] } },
    snowshoe: { trunk: [[-.862, .549, -.852, .346, .1], [-.8, .851, -.791, .218, .29], [-.58, 1.068, -.58, .15, .39], [-.28, 1.123, -.28, .183, .38], [.02, 1.07, .02, .235, .33], [.26, .989, .271, .255, .28, .05], [.42, .933, .461, .268, .24, .1], [.5, .93, .579, .362, .22, .05], [.56, .96, .648, .472, .205], [.61, 1, .703, .536, .19], [.65, 1.04, .737, .583, .18]],
      head: { L: .72, sts: [[-.12, -.1, -.46, .22], [.04, .06, -.54, .31], [.22, .13, -.55, .34], [.4, .12, -.53, .325], [.56, .049, -.484, .28], [.7, .023, -.473, .24], [.81, -.01, -.481, .2], [.88, -.06, -.45, .15]], jaw: [[.3, -.42, -.57, .2], [.55, -.42, -.514, .16], [.75, -.4, -.455, .1]] } },
    gorilla: { trunk: [[-.449, .589, -.413, .329, .06], [-.407, .72, -.358, .311, .16], [-.284, .793, -.254, .369, .205], [-.132, .857, -.087, .446, .225], [.02, .942, .083, .515, .24], [.141, 1.024, .237, .588, .245, -.05], [.23, 1.068, .353, .671, .215, -.05], [.301, 1.098, .43, .753, .17], [.361, 1.121, .472, .827, .13], [.41, 1.138, .495, .892, .11]],
      head: { L: .24 } },
  };
  // ================================================================ CATTLE
  const COW_HEAD = { ang: 56, hinge: [.2, -.28], muz: .74, eye: { t: .26, u: -.07, r: .046, s: .195 }, nostril: [.95, -.06, .09, .034], mouth: [.95, -.24] };
  function cattle(kind, cow) {
    const c = { holstein: { body: 0xf1eee8, face: 0xf1eee8, muzzle: 0xdca79c, nose: 0xb98a80, leg: 0xf3f0ea, earIn: 0xd9a99d, hoof: 0x4a4038, tail: 0xf1eee8, ink: 0x171413 }, hereford: { body: 0x7c3a1e, back: 0x6d3119, belly: 0x8a4a2c, face: 0xf0e8dc, muzzle: 0xe0b8a4, nose: 0xc09080, leg: 0x7c3a1e, earIn: 0xb07a60, earBack: 0x7c3a1e, hoof: 0x5a4a3c, tail: 0x7c3a1e, chin: 0xf0e8dc },
      angus: { body: 0x24201e, back: 0x1b1816, belly: 0x2c2724, face: 0x24201e, muzzle: 0x1a1716, nose: 0x100e0d, leg: 0x211d1b, earIn: 0x4a3f39, hoof: 0x1d1a18, tail: 0x1b1816 }, brahman: { body: 0xb8b2a8, back: 0x9a948c, belly: 0xcfcac0, face: 0xa39d94, muzzle: 0x3a3532, nose: 0x1c1a19, leg: 0xa9a39a, earIn: 0xb59a88, hoof: 0x2b2622, tail: 0xa39d94 } }[kind];
    const beef = kind !== "holstein", W = beef ? 1.35 : 1.45, k = cow ? .95 : 1;
    const T = SIDE.cow.trunk.map(function (q) { return [q[0], q[1], q[2], q[3] - (beef ? .03 : 0), q[4] * (beef ? 1.1 : 1), q[5] || 0]; });
    return quad({
      W: W * k, kg: beef ? 620 : 650, trunk: T, nk: 8, trunkFar: [0, 2, 3, 5, 7, 9, 11], saddle: .1,
      fore: { blade: [.26, .93], S: [.42, .62], E: [.295, .50], C: [.32, .275], F: [.317, .098], foot: .36 }, hind: { hip: [-.37, .79], K: [-.275, .535], A: [-.46, .32], F: [-.443, .098], foot: -.398 },
      feet: "cloven", legF: { z: .115, zt: .09, up: 1.05, lo: 1.2 }, legH: { z: .12, zt: .095, up: 1.02, upW: 1.05, lo: 1.19 },
      head: Object.assign({}, COW_HEAD, SIDE.cow.head), ear: { t: .08, u: -.05, s: .19, len: .15, w: .095, dir: [-.12, .06, 1], face: [1, -.15, .1], kind: "leaf", droop: .25 },
      tail: { sts: [[-.525, .95, .022], [-.565, .915, .02], [-.578, .72, .015], [-.575, .5, .012], [-.572, .4, .026], [-.57, .28, .026], [-.57, .21, .006]], far: [0, 2, 4, 6] },
      coat: c, fur: { all: [beef ? .4 : .2, .006], tail: [.6, .006] },
      move: { gait: "cow", lie: "cow", cud: 1, nod: .045, swish: 1.4, swishA: .7, toe: .055, wary: .18, carry: -.12, runNeck: .1 },
      pattern: kind === "holstein" ? { name: "holstein", on: HEAD } : null,
      paint: function (n, v, col, h) {
        if (kind === "holstein") {
          if (n === "tail") return v.r.t > .6 ? 0xeee9e0 : null;
          const p = noise(v.x * 2.3 + 5, v.y * 2.1 + v.z * .8, v.z * 1.6 + 2) * .72 + noise(v.x * 6, v.y * 6, v.z * 5 + 4) * .28;
          if (n === "head") return v.ca > .75 && Math.abs(v.z) < .03 * W || v.r.t > .72 ? null : c.ink;
          if (LEG[n]) return h > .5 && p > .5 ? c.ink : null;
          return p > .5 && h > .47 ? c.ink : null;
        }
        if (kind === "hereford") {
          if (n === "trunk" && (v.r.t > .82 && v.ca < .1 || v.ca > .8 && v.r.t > .62 && v.r.t < .8 || v.ca < -.8)) return 0xf0e8dc;
          if (LEG[n] && h < .24 && h > .045) return 0xeee6da; if (n === "tail" && v.r.t > .6) return 0xeee6da;
        }
        return null;
      },
      extra: function (E) {
        const m = E.m;
        if (cow) {                                                                  // the udder, four teats
          E.runs.udder = run("udder", [{ a: m([-.36, .53]), b: m([-.36, .43]), w: .06 * W, wts: [B.pelvis, 1], tag: 0xe0b0a2 }, { a: m([-.30, .54]), b: m([-.29, .365]), w: .1 * W, wts: [B.pelvis, 1], tag: 0xe0b0a2 }, { a: m([-.22, .53]), b: m([-.21, .385]), w: .09 * W, wts: [B.pelvis, .6, B.loin, .4], tag: 0xe4b8aa }, { a: m([-.14, .5]), b: m([-.13, .43]), w: .05 * W, wts: [B.loin, 1], tag: 0xe4b8aa }], { S: 10, n: 1, farS: 6, far: [0, 1, 3] });
          E.welds.push(["trunk", "udder", .05 * W]);
          [[-.30, 1], [-.30, -1], [-.2, 1], [-.2, -1]].forEach(function (q, i) { E.runs["teat" + i] = run("teat", [{ c: m([q[0], .39, q[1] * .045]), r: .014 * W, wts: [B.pelvis, 1], tag: 0xd09a8c }, { c: m([q[0], .345, q[1] * .05]), r: .01 * W, wts: [B.pelvis, 1], tag: 0xd09a8c }], { S: 5, lod: 0, capA: false }); });
        }
        if (kind === "hereford" || kind === "brahman") for (const s of [-1, 1]) horn(E, s, "h", kind === "hereford" ? [[0, 0, 0], [.0, .02, .3], [.12, .08, .52], [.28, .2, .6], [.36, .34, .58]] : [[0, 0, 0], [-.05, .18, .12], [-.12, .42, .2], [-.14, .68, .16]], .05, [.05, .0, .13], 0xdccfae, 0x3a3029);
        if (kind === "brahman") { E.runs.hump = run("hump", [{ a: m([.12, .98]), b: m([.12, .9]), w: .03 * W, wts: [B.chest, 1] }, { a: m([.2, 1.13]), b: m([.22, .9]), w: .07 * W, wts: [B.chest, 1] }, { a: m([.31, 1.15]), b: m([.32, .9]), w: .06 * W, wts: [B.chest, 1] }, { a: m([.38, 1.02]), b: m([.39, .92]), w: .03 * W, wts: [B.chest, 1] }], { S: 8, n: 2, farS: 5, far: [0, 1, 2, 3] }); E.welds.push(["trunk", "hump", .08 * W]); }
      },
    });
  }
  /* a horn: a curve in head lengths (forward along the head, up off the
     forehead, out), thick r, from at:[t, u, s] */
  function horn(E, s, nm, pts, r, at, col, tip, o) {
    o = o || {}; const n = pts.length, H = E.hl, b = at;
    const st = pts.map(function (p, i) { const t = i / (n - 1), q = E.hp(b[0] + p[0], b[1] + p[1], s * (b[2] + p[2])), k = Math.pow(1 - t, o.taper || .7) * .94 + .06; return { c: q, r: r * H * k, w: r * H * k * (o.flat || 1), wts: [B.head, 1], tag: Math.floor(o.ring && i % 2 ? shade(mix(col, tip, t), .78) : mix(col, tip == null ? col : tip, t * t)) }; });
    E.runs[nm + (s < 0 ? "L" : "R")] = run("horn", st, { S: o.S || 7, n: o.n || 2, farS: 4, capA: false, capB: .5, far: o.far, up: [0, 0, 1] });
  }

  // ================================================================ BISON
  function bison(bull) {
    const k = bull ? 1 : .86, W = 1.78 * k, c = { body: 0x6e4a2c, back: 0x7e5934, belly: 0x4a3220, leg: 0x33241a, face: 0x2e2018, muzzle: 0x241a15, nose: 0x14100e, earIn: 0x4a3626, hoof: 0x1b1613, tail: 0x4a3220 };
    return quad({
      W: W, kg: bull ? 850 : 480, trunk: SIDE.bison.trunk, nk: 8, trunkFar: [0, 2, 3, 5, 6, 8, 10],
      backJ: .68, saddle: -.12, fore: { blade: [.19, .84], S: [.35, .5], E: [.24, .4], C: [.265, .215], F: [.262, .074], foot: .298 }, hind: { hip: [-.345, .6], K: [-.255, .415], A: [-.425, .25], F: [-.41, .074], foot: -.372 },
      feet: "cloven", legF: { z: .095, zt: .08, up: .86, lo: 1.07 }, legH: { z: .1, zt: .08, up: .78, lo: 1.01 },
      head: Object.assign({ ang: 63, hinge: [.2, -.3], muz: .7, eye: { t: .33, u: -.09, r: .036, s: .265 }, nostril: [.95, -.06, .09, .03], mouth: [.95, -.25] }, SIDE.bison.head),
      ear: { t: .1, u: -.12, s: .27, len: .075, w: .05, dir: [-.2, .05, 1], face: [1, 0, .1], kind: "leaf" },
      tail: { sts: [[-.495, .71, .016], [-.53, .67, .013], [-.55, .55, .01], [-.555, .44, .01], [-.555, .38, .02], [-.555, .3, .012], [-.555, .27, .004]], far: [0, 2, 4, 6] },
      coat: c, fur: { all: [.7, .012], leg: [.5, .008], head: [1, .014] },
      hair: [{ on: "trunk", len: .11 * W, w: .022 * W, dir: [-.25, -1, 0], out: .35, n: 2, at: function (v) { const x = v.x / W; return v.r.t > .5 && v.ca < -.35 && x > 0 ? 1 : 0; } }, { on: "FL", len: .1 * W, w: .02 * W, dir: [-.1, -1, 0], out: .3, at: function (v) { const h = v.y / W; return h > .22 && h < .4 ? 1 : 0; } }, { on: "FR", len: .1 * W, w: .02 * W, dir: [-.1, -1, 0], out: .3, at: function (v) { const h = v.y / W; return h > .22 && h < .4 ? 1 : 0; } }, { on: "head", len: .1 * W, w: .02 * W, dir: [0, -.8, 0], out: .6, at: function (v) { return v.r.t < .36 && v.ca > -.2 ? .9 : v.r.t > .55 && v.ca < -.7 ? 0 : 0; } }],
      move: { gait: "cow", lie: "cow", cud: 1, nod: .06, swish: 2.5, tailUp: 1.8, tailUpBend: .3, toe: .055, runNeck: .05, wary: .15, goreHead: .6, stiff: .7 },
      paint: function (n, v, col, h) {
        const x = v.x / W, f = n === "trunk" ? smooth(-.12, .12, x + .1 * (noise(v.x * 7, v.y * 7, v.z * 7) - .5)) : 0;
        if (n === "trunk") return mix(mix(c.body, 0x8d683c, smooth(.55, .95, h) * smooth(-.2, .1, x) * .8), mix(0x7a5530, 0x2e2018, smooth(.75, .4, h) * .9), f * .9);
        if (n[0] === "F" && LEG[n] && h > .18) return mix(0x2b1e16, 0x5a3d25, smooth(.45, .8, h));
        return null;
      },
      extra: function (E) {
        for (const s of [-1, 1]) horn(E, s, "h", [[0, 0, 0], [.0, -.02, .16], [-.03, .1, .25], [-.1, .27, .2]], .06, [.06, .02, .26], 0x2a2420, 0x15110f);
        // the beard
        const b = E.hp(.62, -.36), st = []; for (let i = 0; i < 5; i++) { const t = i / 4; st.push({ c: [b[0] - .03 * t * W, b[1] - t * .24 * W, 0], ru: .075 * W * (1 - t * .85), rd: .06 * W * (1 - t * .85), w: .06 * W * (1 - t * .8), wts: [B.jaw, 1], tag: 0x241a13 }); }
        E.runs.beard = run("beard", st, { S: 7, n: 1, farS: 4, far: [0, 2, 4], capA: .4, capB: 1 });
        // the wig between the horns
        const w0 = E.hp(-.04, .02), w1 = E.hp(.06, .15), w2 = E.hp(.2, .15), w3 = E.hp(.32, .08); E.runs.wig = run("beard", [w0, w1, w2, w3].map(function (p, i) { const r = [.5, 1, 1, .5][i]; return { c: p, ru: .05 * W * r, rd: .06 * W * r, w: .095 * W * r, wts: [B.head, 1], tag: i % 2 ? 0x2c1f16 : 0x35261a }; }), { S: 8, n: 1, farS: 5, far: [0, 1, 3] });
      },
    });
  }

  // ================================================================ DEER
  const DEER_HEAD = { L: .295, ang: 36, hinge: [.17, -.28], muz: .8, sts: [[-.04, -.02, -.3, .14], [.1, .04, -.42, .2], [.26, .045, -.42, .2], [.42, 0, -.33, .15], [.6, -.03, -.255, .105], [.78, -.045, -.215, .085], [.92, -.05, -.21, .088], [.99, -.09, -.19, .065]],
    jaw: [[.3, -.27, -.42, .1], [.55, -.2, -.325, .07], [.78, -.17, -.28, .06], [.93, -.17, -.245, .05]], eye: { t: .31, u: -.085, r: .056, s: .165 }, nostril: [.95, -.09, .06, .024], mouth: [.94, -.19] };
  function rack(E, s, o) {
    // a beam (head lengths: forward along the head, up, out) and its tines [at, length, dir]
    const H = E.hl, at = o.at || [.06, .02, .085], pts = o.beam, n = pts.length, P = pts.map(function (p) { return E.hp(at[0] + p[0], at[1] + p[1], s * (at[2] + p[2])); });
    const col = o.col, R = function (t) { return o.r * H * (1 - .72 * t); };
    E.runs["beam" + s] = run("rack", P.map(function (p, i) { const t = i / (n - 1); return { c: p, r: R(t), w: R(t) * (o.palm ? 1 + 3 * o.palm * smooth(.35, .7, t) * smooth(1.05, .8, t) : 1), wts: [B.head, 1], tag: Math.floor(mix(col, o.tip, t * .7)) }; }), { S: 6, n: 1, farS: 4, far: o.far, capA: .3, capB: .7, up: [0, 0, 1] });
    (o.tines || []).forEach(function (q, i) {
      const f = q[0] * (n - 1), k = Math.min(n - 2, Math.floor(f)), u = f - k, b = [0, 1, 2].map(function (c) { return lerp(P[k][c], P[k + 1][c], u); });
      const d = [E.ax[0] * q[2][0] + E.up[0] * q[2][1], E.ax[1] * q[2][0] + E.up[1] * q[2][1], s * q[2][2]], L = q[1] * H, r = R(q[0]) * .8;
      E.runs["tine" + s + i] = run("rack", [0, .5, 1].map(function (t) { return { c: [b[0] + d[0] * L * t, b[1] + d[1] * L * t + (q[3] || 0) * L * t * t, b[2] + d[2] * L * t], r: r * (1 - .85 * t), wts: [B.head, 1], tag: Math.floor(mix(col, o.tip, .3 + .7 * t)) }; }), { S: 5, n: 1, farS: 3, far: [0, 2], capA: false, capB: .5, up: [0, 0, 1] });
    });
  }
  function cervid(o) {
    // the doe's frame with its own neck, depth, legs
    const nT = o.neckT || 1, T = o.base.map(function (q, i) { const n = i >= 8; return [q[0], q[1] + (o.top ? o.top(q[0], i) : 0), q[2], q[3] - (n ? (nT - 1) * .1 : (o.deep || 0) * smooth(-.4, .1, q[2])), q[4] * (n ? nT : o.wide || 1), q[5] || 0]; });
    if (o.neck) for (let i = 8; i < 12; i++) { const k = i - 7; T[i][0] += o.neck[0] * k / 4; T[i][2] += o.neck[0] * k / 4; T[i][1] += o.neck[1] * k / 4; T[i][3] += o.neck[1] * k / 4; }
    return quad(Object.assign({
      trunk: T, nk: 8, trunkFar: [0, 2, 4, 6, 7, 9, 11],
      fore: { blade: [.2, .93], S: [.36, .69], E: [.255, .575], C: [.285, .335], F: [.28, .115], foot: .318 }, hind: { hip: [-.345, .85], K: [-.25, .62], A: [-.445, .405], F: [-.418, .115], foot: -.378 },
      feet: "cloven", hoofH: .042, legF: { z: .068, zt: .055, up: .82, lo: .67, foot: .66 }, legH: { z: .072, zt: .058, up: .84, lo: .7, foot: .66 }, weldF: .085, weldH: .1, head: Object.assign({}, DEER_HEAD, SIDE.whitetail.head), ear: { t: .05, u: .0, s: .13, len: .165, w: .085, dir: [-.22, .75, .62], face: [1, .1, .45], kind: "leaf" },
    }, o));
  }
  function whitetail(buck, white) {
    const c = white ? { body: 0xeae6dd, back: 0xdfdad0, belly: 0xf6f4ef, leg: 0xe6e1d7, face: 0xe8e4db, muzzle: 0xd8d0c4, nose: 0x3a3030, hoof: 0x4a4440, earIn: 0xe0c4b8, tail: 0xeeeae2, chin: 0xf6f4ef, eye: 0x4a241e }
      : { body: 0x95673f, back: 0x7f5532, belly: 0xefe8dc, leg: 0x9a6d45, face: 0x8a6340, muzzle: 0x6a5140, nose: 0x161414, hoof: 0x2a2420, earIn: 0xe2d8c8, earBack: 0x7a5a3e, tail: 0x8a5f3a, chin: 0xf2ede3 };
    const k = white ? 1.2 : buck ? 1 : .9, W = k;
    return cervid({
      base: SIDE.whitetail.trunk, W: W, kg: white ? 150 : buck ? 90 : 60, neckT: buck ? 1.3 : 1, coat: c, fur: { all: [.35, .004], tail: [.9, .005] },
      tail: { sts: [[-.475, .935, .02], [-.515, .915, .032, .036], [-.555, .84, .036, .045], [-.58, .76, .024, .032], [-.59, .71, .006]], far: [0, 2, 4] },
      move: { gait: "deer", lie: "cow", cud: 1, nod: .05, swish: 2.5, swishA: .3, tailUp: 2.1, toe: .035 * W, wary: .5, runNeck: -.05, earBack: .8 },
      hair: [{ on: "tail", len: .07 * W, w: .012 * W, dir: [-.6, -.6, 0], out: .5, n: 1, col: function () { return 0xf6f3ec; }, at: function (v) { return v.r.t > .25 && v.ca < .3 ? 1 : 0; } }],
      paint: function (n, v, col, h) {
        if (white) return null;
        if (n === "trunk" && v.r.t > .86 && v.ca < -.55) return 0xf0ebe1;
        if (n === "trunk" && v.r.t < .06 && v.ca < .2) return 0xf2ede3;
        if (n === "head") { if (v.r.t > .8 && v.r.t < .9 && v.ca < .55) return 0xece5d9; if (v.r.t > .22 && v.r.t < .4 && v.ca > .05 && v.ca < .55) return 0xd9cbb5; if (v.r.t > .98) return c.nose; }
        if (n === "tail" && v.ca < .1) return 0xf6f3ec;
        if (LEG[n] && Math.abs(v.sa) > .5 && v.z * (n[1] === "L" ? 1 : -1) > 0 && h > .3) return mix(col, 0xe9e0d0, .5);
        return null;
      },
      extra: buck ? function (E) { for (const s of [-1, 1]) rack(E, s, white ? { r: .07, col: 0xc9bb9e, tip: 0xf0e9d8, beam: [[0, 0, 0], [-.3, .35, .25], [-.25, .8, .62], [.15, 1.2, .85], [.62, 1.35, .75], [1.05, 1.3, .45]], tines: [[.12, .28, [.6, .8, 0]], [.38, .6, [-.1, 1, .05]], [.56, .62, [.1, 1, 0]], [.72, .55, [.15, 1, -.05]], [.86, .4, [.2, 1, -.1]]], far: [0, 2, 3, 5] }
        : { r: .058, col: 0x7a5e40, tip: 0xe9dfc6, beam: [[0, 0, 0], [-.22, .22, .2], [-.18, .5, .45], [.1, .74, .58], [.42, .82, .48], [.7, .8, .28]], tines: [[.12, .2, [.6, .8, 0]], [.42, .38, [-.05, 1, .05]], [.62, .36, [.12, 1, 0]], [.8, .26, [.2, 1, -.05]]], far: [0, 2, 3, 5] }); } : null,
    });
  }
  function elk(bull) {
    const W = bull ? 1.5 : 1.35, c = { body: 0xa8835a, back: 0x957049, belly: 0x5a4330, leg: 0x54402f, face: 0x5e4430, muzzle: 0x3e2f25, nose: 0x15110f, hoof: 0x1f1a17, earIn: 0xb59a78, earBack: 0x5e4430, tail: 0xd9c49a };
    return cervid({
      base: SIDE.elk.trunk, W: W, kg: bull ? 330 : 235, neckT: bull ? 1.38 : 1.12, deep: .03, wide: 1.06, coat: c, fur: { all: [.45, .007] },
      head: Object.assign({}, DEER_HEAD, SIDE.elk.head), legF: { z: .07, zt: .056, up: .88, lo: .77 }, legH: { z: .074, zt: .06, up: .9, lo: .79 },
      ear: { t: .05, u: 0, s: .13, len: .14, w: .07, dir: [-.2, .7, .65], face: [1, .1, .45], kind: "leaf" },
      tail: { sts: [[-.48, .93, .02], [-.51, .9, .026], [-.53, .84, .02], [-.54, .81, .005]], far: [0, 1, 3] },
      hair: [{ on: "trunk", len: .1 * W, w: .018 * W, dir: [-.2, -1, 0], out: .3, n: 2, at: function (v) { return v.r.t > .68 && v.r.t < .97 && v.ca < (bull ? .1 : -.4) ? 1 : 0; } }],
      move: { gait: "deer", lie: "cow", cud: 1, nod: .05, swishA: .2, toe: .035 * W, wary: .4, runNeck: -.12, tailUp: .5 },
      paint: function (n, v, col, h) { const x = v.x / W; if (n === "trunk") { if (v.r.t > .6) return mix(col, 0x4e3727, smooth(.62, .76, v.r.t + .05 * noise(v.x * 9, v.y * 9, 1))); if (x < -.34 && h > .7) return mix(0xdcc79c, col, smooth(-.42, -.34, x)); } if (n[0] === "H" && LEG[n] && x < -.36 && h > .72) return mix(0xdcc79c, col, smooth(-.44, -.37, x)); return null; },
      extra: bull ? function (E) { for (const s of [-1, 1]) rack(E, s, { r: .085, col: 0x6b5038, tip: 0xeadfc6, beam: [[0, 0, 0], [-.34, .17, .3], [-.8, .26, .58], [-1.3, .35, .74], [-1.72, .52, .74], [-2.02, .8, .64], [-2.2, 1.12, .48]], tines: [[.05, .72, [.95, .25, .15], .3], [.15, .66, [.85, .5, .2], .3], [.36, .58, [.45, .9, .25], .15], [.58, .66, [.2, 1, .1], .1], [.77, .46, [.2, .95, -.05]]], far: [0, 2, 4, 6] }); } : null,
    });
  }
  function caribou(bull) {
    const W = bull ? 1.22 : 1.08, c = { body: 0x7d6650, back: 0x6a5542, belly: 0xc9bfae, leg: 0x4a3b30, face: 0x5e4c3e, muzzle: 0xb8ab9a, nose: 0x2a211c, hoof: 0x1b1715, earIn: 0xc9bfae, earBack: 0x8a7763, tail: 0xefe9de, chin: 0xcfc5b5 };
    return cervid({
      base: SIDE.caribou.trunk, W: W, kg: bull ? 170 : 110, neckT: bull ? 1.55 : 1.35, deep: .035, wide: 1.12, neck: [.05, -.12], coat: c, fur: { all: [.7, .008] }, head: Object.assign({}, DEER_HEAD, { ang: 42 }, SIDE.caribou.head),
      ear: { t: .04, u: -.01, s: .14, len: .1, w: .06, dir: [-.3, .6, .7], face: [1, .1, .45], kind: "leaf" }, legF: { z: .078, zt: .06, up: .88, lo: .82, foot: 1 }, legH: { z: .082, zt: .064, up: .9, lo: .84, foot: 1 },
      tail: { sts: [[-.48, .92, .022], [-.52, .89, .03], [-.545, .82, .024], [-.55, .78, .006]], far: [0, 1, 3] },
      hair: [{ on: "trunk", len: .13 * W, w: .02 * W, dir: [-.1, -1, 0], out: .25, n: 2, col: function (v, t) { return t ? 0xf4f0e8 : 0xe0d8ca; }, at: function (v) { return v.r.t > .66 && v.r.t < .95 && v.ca < -.35 ? 1 : 0; } }],
      move: { gait: "deer", lie: "cow", cud: 1, nod: .06, swishA: .2, toe: .04 * W, wary: .35, runNeck: 0, tailUp: 1.2 },
      paint: function (n, v, col, h) { if (n === "trunk") { if (v.r.t > .6) return mix(col, 0xe9e3d8, smooth(.6, .74, v.r.t)); if (v.r.t < .07) return 0xe9e3d8; if (h < .72 && h > .62 && v.x / W > -.3) return mix(col, 0x4d3d30, .5); } if (LEG[n] && h < .085 && h > .042) return 0xe2dbcf; return null; },
      extra: function (E) { const g = bull ? 1 : .5; for (const s of [-1, 1]) rack(E, s, { r: bull ? .07 : .045, col: 0x8a6d4e, tip: 0xe6dac0, beam: [[0, 0, 0], [-.52 * g, .16 * g, .26 * g], [-1.08 * g, .3 * g, .5 * g], [-1.5 * g, .62 * g, .62 * g], [-1.56 * g, 1.1 * g, .58 * g], [-1.28 * g, 1.52 * g, .44 * g]], tines: bull ? [[.07, .6, [.98, .1, s > 0 ? -.1 : .08], .25], [.2, .48, [.75, .6, .15], .2], [.5, .24, [-.8, .5, 0]], [.72, .4, [-.3, 1, 0]], [.86, .42, [-.25, 1, .05]], [.95, .34, [.1, 1, .1]]] : [[.12, .3, [.9, .3, 0]], [.75, .25, [-.2, 1, 0]]], far: [0, 2, 3, 5] }); },
    });
  }
  function moose(bull) {
    const W = bull ? 1.95 : 1.8, c = { body: 0x4a3526, back: 0x3a291d, belly: 0x5a4231, leg: 0x9a8a78, face: 0x54402f, muzzle: 0x6a5443, nose: 0x3a2d24, hoof: 0x1b1715, earIn: 0x9a8670, tail: 0x3a291d };
    return quad({
      W: W, kg: bull ? 480 : 370, trunk: SIDE.moose.trunk, nk: 8, trunkFar: [0, 2, 3, 5, 6, 8, 10, 11],
      fore: { blade: [.17, .95], S: [.32, .69], E: [.22, .575], C: [.245, .335], F: [.24, .105], foot: .276 }, hind: { hip: [-.29, .825], K: [-.205, .61], A: [-.38, .385], F: [-.355, .105], foot: -.32 },
      feet: "cloven", hoofH: .042, legF: { z: .07, zt: .055, up: .84, lo: .7, foot: .72 }, legH: { z: .074, zt: .058, up: .84, lo: .72, foot: .72 }, weldF: .085,
      head: Object.assign({ ang: 38, hinge: [.17, -.26], muz: .75, eye: { t: .26, u: -.05, r: .036, s: .145 }, nostril: [.93, -.1, .105, .035], mouth: [.95, -.27] }, SIDE.moose.head),
      ear: { t: .04, u: 0, s: .12, len: .13, w: .06, dir: [-.25, .7, .6], face: [1, .1, .45], kind: "leaf" },
      tail: { sts: [[-.405, .875, .015], [-.425, .85, .018], [-.435, .81, .013], [-.44, .79, .004]], far: [0, 1, 3] },
      coat: c, fur: { all: [.6, .009] },
      hair: [{ on: "trunk", len: .04 * W, w: .011 * W, dir: [-.9, .15, 0], out: .5, n: 1, at: function (v) { return v.r.t > .5 && v.r.t < .85 && v.ca > .8 ? 1 : 0; } }],
      move: { gait: "deer", lie: "cow", cud: 1, nod: .06, swishA: .2, toe: .035 * W, wary: .25, runNeck: 0, carry: -.1 },
      paint: function (n, v, col, h) { if (LEG[n]) return h > .045 ? mix(0x9c8c79, c.body, smooth(.5, .68, h)) : null; if (n === "trunk" && h < .62) return mix(col, 0x33251b, .4); return null; },
      extra: function (E) {
        const b = E.hp(.42, -.33), st = []; for (let i = 0; i < 4; i++) { const t = i / 3; st.push({ c: [b[0] - .02 * t * W, b[1] - t * (bull ? .15 : .08) * W, 0], ru: .022 * W * (1 - t * .5), rd: .022 * W * (1 - t * .5), w: .012 * W, wts: [B.jaw, 1], tag: 0x35261b }); }
        E.runs.bell = run("beard", st, { S: 5, n: 1, farS: 4, far: [0, 3], capB: 1 });
        if (bull) for (const s of [-1, 1]) {
          // the palm: a broad bowl, its edge in points; 1.7 m across the two on a grown bull (Walker's: 1.4 to 2)
          const PALM = [[-.03, .14, .42, .08], [-.06, .19, .62, .18], [-.12, .26, .83, .27], [-.21, .37, 1.03, .29], [-.31, .5, 1.19, .23], [-.39, .62, 1.28, .1]];
          const H = E.hl, p = function (f, u, o) { return E.hp(.05 + f, .02 + u, s * (.1 + o)); }, w = [B.head, 1], col = 0x8a6a48;
          E.runs["stem" + s] = run("rack", [{ c: p(0, 0, 0), r: .055 * H }, { c: p(-.04, .08, .24), r: .05 * H }, { c: p(-.08, .19, .43), r: .048 * H }].map(function (q) { q.wts = w; q.tag = col; return q; }), { S: 6, farS: 4, far: [0, 2], capA: false, up: [0, 1, 0] });
          E.runs["palm" + s] = run("rack", PALM.map(function (q, i) { return { c: p(q[0], q[1], q[2]), ru: q[3] * H, rd: q[3] * H, w: .03 * H, wts: w, tag: Math.floor(mix(col, 0xcbb48e, i / 7)) }; }), { S: 8, n: 1, farS: 4, far: [0, 2, 3, 5], capA: .3, capB: .3, face: [1, -.12, 0], flatCap: true });
          // points along the front edge and round the end of it
          const Q = PALM;
          [[.6, 1, .3, .1], [1.3, 1, .35, .1], [2.1, 1, .35, .3], [3, .95, .3, .6], [3.9, .85, .25, .9], [4.8, .3, .25, 1.1], [4.4, -.7, .22, .8]].forEach(function (t, i) {
            const k = Math.min(4, Math.floor(t[0])), f = t[0] - k, q = [0, 1, 2, 3].map(function (c) { return lerp(Q[k][c], Q[k + 1][c], f); }), a = p(q[0], q[1], q[2]), L = (t[2] + (i < 2 ? .15 : 0)) * H;
            a[0] += q[3] * t[1] * .86 * H; a[1] -= q[3] * t[1] * .1 * H; const dx = t[1], du = .25 + .45 * t[3], dz = .9 * t[3], l = Math.hypot(dx, du, dz), d = [(E.ax[0] * dx + E.up[0] * du) / l, (E.ax[1] * dx + E.up[1] * du) / l, s * dz / l];
            E.runs["pt" + s + i] = run("rack", [0, .5, 1].map(function (u) { return { c: [a[0] + d[0] * L * u, a[1] + d[1] * L * u + .25 * L * u * u, a[2] + d[2] * L * u], r: .05 * H * (1 - .86 * u), wts: w, tag: Math.floor(mix(0xb08c62, 0xe9dcc2, u)) }; }), { S: 5, farS: 3, far: [0, 2], capA: false, up: [0, 0, 1] });
          });
        }
      },
    });
  }

  // ================================================================ SHEEP AND GOATS
  const GOAT_HEAD = { ang: 40, hinge: [.17, -.28], muz: .78, eye: { t: .3, u: -.07, r: .05, s: .175 }, nostril: [.95, -.08, .055, .024], mouth: [.94, -.2] };
  function caprine(o) {
    const T = SIDE[o.side].trunk.map(function (q, i) { const w = o.fleece || 0, n = i >= 8; return [q[0] - (i === 0 ? w * .6 : 0), q[1] + w * (n ? .7 : 1) + (o.top ? o.top(q[0], i) : 0), q[2] + (n ? w * .5 : 0), q[3] - w * (n ? .8 : 1) - (n ? 0 : o.deep || 0), q[4] * (o.wide || 1) + w * .9, q[5] || 0]; });
    if (o.neck) for (let i = 8; i < 12; i++) { const k = i - 7; T[i][0] += o.neck[0] * k / 4; T[i][2] += o.neck[0] * k / 4; T[i][1] += o.neck[1] * k / 4; T[i][3] += o.neck[1] * k / 4; }
    return quad(Object.assign({
      trunk: T, nk: 8, trunkFar: [0, 2, 3, 5, 7, 9, 11], fore: { blade: [.21, .92], S: [.375, .64], E: [.265, .525], C: [.29, .29], F: [.287, .1], foot: .327 }, hind: { hip: [-.35, .8], K: [-.255, .555], A: [-.44, .345], F: [-.417, .1], foot: -.375 },
      feet: "cloven", hoofH: .05, legF: { z: .085, zt: .068, up: .82, lo: .92, foot: .9 }, legH: { z: .09, zt: .072, up: .9, lo: .92, foot: .9 }, head: Object.assign({}, GOAT_HEAD, SIDE[o.side].head),
    }, o));
  }
  function sheep(dark) {
    const f = dark ? 0x2a2523 : 0xe6dccb, c = { body: 0xe9e2d3, back: 0xe2dac9, belly: 0xd8cfbd, leg: f, face: f, muzzle: dark ? 0x35302d : 0xd8c4b4, nose: dark ? 0x141110 : 0xb08a80, hoof: 0x2a2420, earIn: dark ? 0x5a4a42 : 0xe0b8a8, tail: 0xe4dccb, chin: f }, W = .7;
    return caprine({
      side: "sheep", W: W, kg: 80, fleece: .055, wide: 1.06, coat: c, neck: [.03, -.16], hoofH: .055, legF: { z: .1, zt: .1, up: .8, lo: .94 }, legH: { z: .105, zt: .105, up: .85, lo: .94 },
      ear: { t: .12, u: -.05, s: .19, len: .15, w: .075, dir: [-.12, .0, 1], face: [1, .1, 0], kind: "leaf", droop: .3 }, tail: { sts: [[-.53, .93, .04], [-.57, .86, .05], [-.58, .72, .045], [-.575, .6, .02]], far: [0, 1, 3] },
      fur: { all: [1, .02], leg: [.2, .004], head: [.2, .004], jaw: [.2, .004] },
      bump: function (n, v, lod) { return !lod && (n === "trunk" || n === "tail") ? .02 * W * (noise(v.x * 26, v.y * 26, v.z * 26) - .35) * 1.6 : 0; },
      move: { gait: "goat", lie: "cow", cud: 1, nod: .04, swishA: .2, toe: .05 * W, wary: .25, runNeck: 0 },
      paint: function (n, v, col, h) { if (n === "trunk") return shade(mix(0xf0eadc, 0xc9bea9, smooth(.5, .75, noise(v.x * 26, v.y * 26, v.z * 26)) * .5), 1); if (LEG[n]) return h > .42 ? 0xe6dfcf : null; return n === "head" && v.r.t < .16 ? 0xe9e2d3 : null; },
      extra: function (E) { const p = E.hp(.03, .06), q = E.hp(.2, .1); E.runs.cap = run("cap", [{ c: E.hp(-.1, -.02), r: .05 * W, wts: [B.head, 1], tag: 0xe9e2d3 }, { c: p, ru: .07 * W, rd: .07 * W, w: .08 * W, wts: [B.head, 1], tag: 0xeee7d8 }, { c: q, ru: .035 * W, rd: .05 * W, w: .055 * W, wts: [B.head, 1], tag: 0xe4dccb }], { S: 8, farS: 5, n: 1 }); },
    });
  }
  function goat(kind) {
    const c = { white: { body: 0xe9e4da, back: 0xe2dcd0, belly: 0xefebe2, leg: 0xe4ded2, face: 0xe9e4da, muzzle: 0xdcc4b4, nose: 0xb08a80, tail: 0xe9e4da, chin: 0xe9e4da }, brown: { body: 0x8a5c38, back: 0x4e3424, belly: 0x5e4230, leg: 0x3c2b21, face: 0x7e5434, muzzle: 0x3e2e26, nose: 0x201a18, tail: 0x3c2b21, chin: 0x4e3424 }, pied: { body: 0xe4ddd0, back: 0xe4ddd0, belly: 0xe9e4da, leg: 0xe4ded2, face: 0x5a3b28, muzzle: 0x4a3226, nose: 0x201a18, tail: 0x4a3226, earBack: 0x5a3b28 } }[kind], W = .74;
    return caprine({
      side: "goat", W: W, kg: 60, coat: Object.assign({ earIn: 0xc9a898, hoof: 0x3a322c, eye: 0xa07a34, pupil: 0x0d0a08 }, c), fur: { all: [.6, .006] }, ear: { t: .08, u: -.02, s: .17, len: .2, w: .085, dir: [.1, .12, 1], face: [1, -.1, 0], kind: "leaf", droop: .35 },
      tail: { sts: [[-.5, .95, .025], [-.55, 1.0, .03], [-.59, 1.05, .024], [-.6, 1.09, .006]], far: [0, 1, 3] },
      move: { gait: "goat", lie: "cow", cud: 1, nod: .05, swishA: .5, swish: 1, toe: .05 * W, wary: .5, goreHead: 1.2 },
      hair: [{ on: "trunk", len: .06 * W, w: .014 * W, dir: [-.2, -1, 0], out: .2, n: 1, at: function (v) { return v.ca < -.55 && v.r.t > .1 && v.r.t < .7 ? 1 : 0; } }],
      paint: function (n, v, col, h) { if (kind === "pied" && n === "trunk" && v.r.t + .12 * noise(v.x * 6, v.y * 6, v.z * 5) > .62) return 0x5a3b28; if (kind === "brown") { if (n === "trunk" && v.ca > .93) return 0x2a1d16; if (n === "head" && v.r.t > .2 && v.r.t < .7 && Math.abs(v.ca - .25) < .16) return 0x2a1d16; } return null; },
      extra: function (E) {
        for (const s of [-1, 1]) horn(E, s, "h", [[0, 0, 0], [-.1, .19, .03], [-.29, .34, .06], [-.52, .39, .1], [-.72, .31, .15]], .07, [.12, .02, .07], 0x6a5a4a, 0x3a3029, { flat: .6, ring: 1, far: [0, 2, 4] });
        const b = E.hp(.86, -.28); E.runs.beard = run("beard", [0, 1, 2].map(function (i) { const t = i / 2; return { c: [b[0] - .03 * t * W, b[1] - t * .15 * W, 0], r: .025 * W * (1 - .8 * t), wts: [B.jaw, 1], tag: Math.floor(shade(c.belly, .95)) }; }), { S: 5, farS: 3, far: [0, 2] });
      },
    });
  }
  function mountainGoat() {
    const W = 1.0, c = { body: 0xf0ece2, back: 0xf4f1e8, belly: 0xe6dfd0, leg: 0xece6da, face: 0xf0ece2, muzzle: 0xe0d6c6, nose: 0x1f1b19, hoof: 0x17130f, earIn: 0xd6c8b8, tail: 0xf0ece2, eye: 0x1d140c };
    return caprine({
      side: "mountainGoat", W: W, kg: 90, fleece: .03, wide: .95, coat: c, neck: [.03, -.14], top: function (x, i) { return i > 4 && i < 8 ? .035 : 0; }, fur: { all: [1, .012], head: [.5, .006] }, legF: { z: .085, zt: .075, up: .95, lo: 1.12, foot: 1.05 }, legH: { z: .09, zt: .078, up: .99, lo: 1.06, foot: 1.05 },
      ear: { t: .06, u: 0, s: .16, len: .11, w: .055, dir: [-.25, .8, .5], face: [1, .1, .4], kind: "leaf" }, tail: { sts: [[-.52, .96, .03], [-.56, .91, .035], [-.575, .84, .008]], far: [0, 1, 2] },
      hair: [{ on: "trunk", len: .11 * W, w: .02 * W, dir: [-.15, -1, 0], out: .3, n: 2, p: .6, at: function (v) { return (v.ca < -.4 && v.r.t > .08) || (v.r.t > .55 && v.r.t < .85 && v.ca < .1) ? 1 : v.ca > .85 && v.r.t > .4 && v.r.t < .8 ? .7 : 0; } }, { on: "FL", len: .09 * W, w: .018 * W, dir: [-.1, -1, 0], out: .3, at: function (v) { return v.y > .32 * W && v.y < .52 * W ? 1 : 0; } }, { on: "FR", len: .09 * W, w: .018 * W, dir: [-.1, -1, 0], out: .3, at: function (v) { return v.y > .32 * W && v.y < .52 * W ? 1 : 0; } }, { on: "HL", len: .1 * W, w: .02 * W, dir: [-.2, -1, 0], out: .3, at: function (v) { return v.y > .42 * W && v.y < .66 * W ? 1 : 0; } }, { on: "HR", len: .1 * W, w: .02 * W, dir: [-.2, -1, 0], out: .3, at: function (v) { return v.y > .42 * W && v.y < .66 * W ? 1 : 0; } }],
      move: { gait: "goat", lie: "cow", cud: 1, nod: .05, swishA: .3, toe: .045 * W, wary: .4 },
      extra: function (E) {
        for (const s of [-1, 1]) horn(E, s, "h", [[0, 0, 0], [-.04, .22, .02], [-.13, .42, .05], [-.28, .59, .08]], .05, [.12, .03, .07], 0x1c1816, 0x0f0c0b, { far: [0, 1, 3] });
        const b = E.hp(.72, -.27); E.runs.beard = run("beard", [0, 1, 2, 3].map(function (i) { const t = i / 3; return { c: [b[0] - .05 * t * W, b[1] - t * .17 * W, 0], ru: .045 * W * (1 - .85 * t), rd: .04 * W * (1 - .85 * t), w: .03 * W * (1 - .85 * t), wts: [B.jaw, 1], tag: 0xece6da }; }), { S: 6, farS: 4, far: [0, 3] });
      },
    });
  }
  function bighorn(ram) {
    const W = ram ? 1.02 : .88, c = { body: 0x8f6f52, back: 0x7c5f46, belly: 0xe9e2d6, leg: 0x5e4838, face: 0x8a6c50, muzzle: 0xe6dfd3, nose: 0x3a302b, hoof: 0x1f1a17, earIn: 0xd6c8b8, tail: 0x3e2f26, eye: 0x9a7628, pupil: 0x0d0a08, chin: 0xe9e2d6 };
    return caprine({
      side: "bighorn", W: W, kg: ram ? 110 : 65, coat: c, wide: 1.02, neck: [.02, -.08], fur: { all: [.3, .005] }, ear: { t: .1, u: -.02, s: .17, len: .1, w: .05, dir: [-.3, .5, .75], face: [1, .1, .3], kind: "leaf" }, legF: { z: .085, zt: .068, up: .97, lo: 1 }, legH: { z: .09, zt: .072, up: .95, lo: .99 },
      tail: { sts: [[-.5, .92, .022], [-.53, .88, .024], [-.545, .8, .016], [-.548, .77, .005]], far: [0, 1, 3] }, move: { gait: "goat", lie: "cow", cud: 1, nod: .05, swishA: .3, toe: .045 * W, wary: .45, goreHead: 1.2 },
      paint: function (n, v, col, h) { const x = v.x / W; if ((n === "trunk" || n[0] === "H") && h > .6 && x < -.38 && !(n === "trunk" && v.ca > .93)) return mix(0xf0eae0, col, smooth(-.47, -.4, x)); if (LEG[n] && h > .06 && h < .5 && v.ca < -.4) return 0xe9e2d6; return null; },
      extra: function (E) {
        const pts = ram ? [[0, 0, 0], [-.22, .22, .06], [-.58, .28, .16], [-.86, .0, .28], [-.86, -.4, .38], [-.52, -.64, .45], [-.1, -.56, .5], [.12, -.26, .56]] : [[0, 0, 0], [-.15, .26, .04], [-.38, .45, .1], [-.62, .5, .16]];
        for (const s of [-1, 1]) horn(E, s, "h", pts, ram ? .15 : .06, [.12, .0, ram ? .11 : .08], 0xa08a66, 0x6a573e, { taper: ram ? .55 : .7, ring: 1, S: ram ? 8 : 6, far: ram ? [0, 2, 4, 6, 7] : [0, 1, 3] });
      },
    });
  }

  // ================================================================ SWINE
  function swine(boar) {
    const c = boar ? { body: 0x4a3a2d, back: 0x33281f, belly: 0x3e3027, leg: 0x241c17, face: 0x44362a, muzzle: 0x5a4a3e, nose: 0x4a3a32, hoof: 0x191411, earIn: 0x5a4636, tail: 0x2c221b } : { body: 0xe2aa9c, back: 0xdca496, belly: 0xe8b8aa, leg: 0xdca294, face: 0xe2aa9c, muzzle: 0xd8978c, nose: 0xcf8a82, hoof: 0x7a5a50, earIn: 0xd68f86, tail: 0xdca294, lid: 0xd69c8e, eye: 0x2a1c18 }, W = boar ? .88 : .8;
    const M = boar ? SIDE.boar : SIDE.pig;
    return quad({
      W: W, kg: boar ? 95 : 170, trunk: M.trunk, nk: 8, trunkFar: [0, 1, 3, 5, 7, 9], backJ: .78, saddle: 0,
      fore: boar ? { blade: [.24, .86], S: [.4, .56], E: [.27, .44], C: [.3, .24], F: [.3, .09], foot: .335 } : { blade: [.32, .84], S: [.48, .52], E: [.36, .41], C: [.385, .23], F: [.385, .09], foot: .42 }, hind: boar ? { hip: [-.4, .68], K: [-.3, .46], A: [-.48, .285], F: [-.455, .09], foot: -.42 } : { hip: [-.47, .7], K: [-.37, .45], A: [-.55, .28], F: [-.525, .09], foot: -.49 },
      feet: "cloven", hoofH: .055, legF: { z: boar ? .1 : .15, zt: boar ? .085 : .13, up: boar ? 1.02 : .95, lo: boar ? .9 : 1.29 }, legH: { z: boar ? .105 : .155, zt: boar ? .09 : .135, up: boar ? .92 : .92, lo: boar ? .9 : 1.26 },
      head: Object.assign(boar ? { ang: 33, hinge: [.18, -.3], muz: .8, nose: false, capB: .1, eye: { t: .34, u: -.06, r: .026, s: .175 }, nostril: [1.0, -.14, .04, .024, 1], mouth: [.92, -.22] }
        : { ang: 34, hinge: [.18, -.32], muz: .82, nose: false, capB: .1, eye: { t: .36, u: -.12, r: .028, s: .235 }, nostril: [1.01, -.23, .06, .03, 1], mouth: [.92, -.34] }, M.head),
      ear: boar ? { t: .14, u: 0, s: .2, len: .15, w: .1, dir: [-.2, .85, .45], face: [1, 0, .4], kind: "point" } : { t: .12, u: -.02, s: .24, len: .2, w: .15, dir: [.62, .72, .4], face: [.75, -.6, .25], kind: "drop", droop: .4 },
      tail: boar ? { sts: [[-.58, .79, .02], [-.62, .73, .015], [-.635, .6, .012], [-.635, .5, .012], [-.635, .44, .02], [-.635, .38, .005]], far: [0, 2, 5] } : { sts: [[-.66, .87, .018], [-.71, .86, .015], [-.735, .81, .013], [-.71, .775, .012], [-.695, .82, .011], [-.735, .86, .008]], far: [0, 2, 5] },
      coat: c, fur: { all: boar ? [1, .01] : [.12, .004] },
      hair: boar ? [{ on: "trunk", len: .1 * W, w: .011 * W, dir: [-1, .35, 0], out: .4, n: 4, col: function (v, t) { return t ? 0x5a4636 : 0x1f1712; }, at: function (v) { return v.ca > .82 && v.r.t > .25 ? smooth(.2, .5, v.r.t) : 0; } }, { on: "trunk", len: .06 * W, w: .013 * W, dir: [-.8, -.5, 0], out: .25, n: 1, at: function (v) { return v.ca < .8 && v.ca > -.8 && v.r.t > .1 ? .8 : 0; } }] : null,
      move: { gait: "pig", lie: "cow", nod: .05, swishA: .8, swish: .5, toe: .06 * W, wary: .12, tailRun: boar ? 1.8 : .3, grazeHead: .95, lieT: 1.3 },
      paint: function (n, v, col, h) { if (n === "head" && v.r.t > .985) return v.ca === 0 && v.sa === 0 ? c.nose : c.nose; if (boar) return null;
        // rosy on the ears, snout and belly, grey with dried mud below the knee and along the flanks
        const m = noise(v.x * 7 + 3, v.y * 9, v.z * 7), d = smooth(.42, .12, h) * .4 + smooth(.5, .8, m) * smooth(.85, .5, h) * .45;
        return mix(mix(col, n === "trunk" ? 0xf0cabb : 0xd98f86, (n === "trunk" ? .55 : .3) * m), 0x8f7464, LEG[n] || n === "trunk" || n === "jaw" ? d : 0); },
      extra: boar ? function (E) { for (const s of [-1, 1]) { horn(E, s, "t", [[0, 0, 0], [.05, .02, .05], [.03, .1, .08], [-.04, .17, .08]], .022, [.74, -.24, .07], 0xe8dcc2, 0xf4ecd8, { S: 5, n: 1, far: [0, 3] }); } } : null,
    });
  }

  // ================================================================ GIRAFFE
  function giraffe(bull) {
    const W = bull ? 3.0 : 2.7, c = { body: 0xe9d6ac, back: 0xe9d6ac, belly: 0xefe2c4, leg: 0xe9d9b4, face: 0xd9bd8c, muzzle: 0x9a7f62, nose: 0x5a4636, hoof: 0x3a2f26, earIn: 0xefe4cc, tail: 0xd9c296, chin: 0xe6d4ae }, patch = 0x8a4c22;
    return quad({
      W: W, kg: bull ? 1200 : 800, trunk: SIDE.giraffe.trunk, nk: 8, trunkFar: [0, 2, 4, 6, 7, 8, 10, 12], backJ: .74, saddle: .05, top: 1,
      fore: { blade: [.15, .93], S: [.27, .72], E: [.18, .645], C: [.2, .365], F: [.198, .09], foot: .228 }, hind: { hip: [-.27, .73], K: [-.19, .565], A: [-.34, .36], F: [-.322, .09], foot: -.292 },
      feet: "cloven", hoofH: .038, legF: { z: .062, zt: .05, up: .67, lo: .58, foot: .6 }, legH: { z: .064, zt: .052, up: .67, lo: .61, foot: .6 }, weldF: .07, weldH: .08,
      head: Object.assign({ ang: 34, hinge: [.17, -.24], muz: .8, eye: { t: .3, u: -.05, r: .055, s: .14 }, nostril: [.94, -.07, .055, .022], mouth: [.94, -.18] }, SIDE.giraffe.head),
      ear: { t: .05, u: -.04, s: .13, len: .065, w: .034, dir: [-.2, .35, .9], face: [1, .1, .3], kind: "leaf" },
      tail: { sts: [[-.385, .765, .014], [-.41, .74, .01], [-.42, .6, .007], [-.42, .47, .007], [-.42, .4, .016], [-.42, .3, .012], [-.42, .26, .003]], far: [0, 2, 4, 6] },
      coat: c, fur: { all: [.15, .006], mane: [1, .008] }, pattern: { name: "giraffe", on: HEAD },
      move: { gait: "giraffe", lie: "cow", cud: 1, nod: .09, swish: 1.6, toe: .035 * W, wary: .4, neckMax: 2.25, runNeck: .08, sway: .5, grazeY: .25 * W, stiff: .5 },
      paint: function (n, v, col, h) {
        if (n === "head") { if (v.r.t > .6 || v.ca < -.3) return null; const q = cells(v.x * 14, v.y * 14 + v.z * 5, .8); return q.b - q.a > .22 ? mix(patch, col, .35) : null; }
        if (n === "tail") return v.r.t > .62 ? 0x1f1814 : null;
        if (LEG[n] && h < .36) return null; if (n === "trunk" && v.ca < -.88) return null;
        const p = hideUV(n, v, W), k = n === "trunk" ? lerp(5.2, 7.4, smooth(.5, 1, v.r.t)) : lerp(9, 5.4, smooth(.36, .6, h)), q = cells(p[0] * k, p[1] * k * .95, .85);
        return q.b - q.a > .13 + .05 * noise(p[0] * 20, p[1] * 20, 1) ? shade(patch, .85 + .3 * q.id) : null;
      },
      extra: function (E) {
        for (const s of [-1, 1]) { const a = E.hp(.1, .04, s * .07), b = E.hp(.05, .2, s * .085), d = E.hp(.02, .32, s * .09), r = .035 * E.hl; E.runs["os" + s] = run("rack", [{ c: a, r: r * 1.1, tag: 0xc9a878 }, { c: b, r: r * .8, tag: 0xb08a5c }, { c: d, r: r * 1.25, tag: 0x2a201a }].map(function (q) { q.wts = [B.head, 1]; return q; }), { S: 6, farS: 4, far: [0, 2], capA: false, up: [0, 0, 1] }); }
        const st = []; for (let i = 0; i <= 9; i++) { const u = lerp(7.2, 12, i / 9), k = Math.min(11, Math.floor(u)), q = E.T[k], r = E.T[k + 1], t = u - k, x = lerp(q[0], r[0], t), y = lerp(q[1], r[1], t); st.push({ a: [(x - .022) * W, (y + .01) * W], b: [(x + .012) * W, (y - .008) * W], w: .009 * W, wts: E.wAt(k + (t > .5 ? 1 : 0)) }); }
        E.runs.mane = run("mane", st, { S: 5, n: 1, farS: 4, far: [0, 3, 6, 9] }); const pt = E.S.paint; E.S.paint = function (n, v) { return n === "mane" ? shade(0x8a5228, .8 + .4 * noise(v.x * 9, v.y * 30, 1)) : pt(n, v); };
      },
    });
  }

  // ================================================================ PACHYDERMS
  const COL_F = [[0, 0, .1, .1, .05, .8], [0, .5, .135, .135, .09, .95], [1, 0, .14, .14, .105, 1], [1, .5, .115, .12, .1, 1], [2, 0, .095, .1, .092, 1], [2, .5, .083, .086, .082, 1], [2, .85, .08, .08, .078, 1], [3, 0, .08, .08, .077, 1], [3, .35, .073, .075, .073, 1], [3, .7, .073, .076, .073, 1], [4, 0, .08, .082, .08, 1], [4, .6, .086, .086, .086, 1], [5, 0, .09, .09, .09, 1], [6, 0, .095, .093, .093, 1]];
  function elephant(bull) {
    const k = bull ? 1 : .84, W = 3.2 * k, c = { body: 0x7a736b, back: 0x827a70, belly: 0x6e675f, leg: 0x756e66, face: 0x7d766d, muzzle: 0x7d766d, nose: 0x6a625a, hoof: 0x8f877c, earIn: 0x8d8078, tail: 0x5e5750, lid: 0x6a635b, eye: 0x3a2412 };
    return quad({
      W: W, kg: bull ? 5500 : 3000, trunk: SIDE.elephant.trunk, nk: 8, trunkFar: [0, 1, 3, 5, 7, 9], backJ: .74, segs: 16, saddle: .28, weldF: .1, weldH: .12,
      fore: { blade: [.24, .88], S: [.33, .62], E: [.26, .47], C: [.285, .235], F: [.285, .085], foot: .295 }, hind: { hip: [-.3, .72], K: [-.235, .42], A: [-.32, .2], F: [-.315, .08], foot: -.305 }, tabF: COL_F, tabH: COL_F.map(function (q) { return [q[0], q[1], q[2] * (q[0] < 2 ? 1.12 : .94), q[3] * (q[0] < 2 ? 1.12 : .94), q[4] * .96, q[5]]; }),
      feet: "column", hoofH: .03, legF: { z: .145, zt: .12 }, legH: { z: .14, zt: .115, lo: .93 }, legS: 10,
      head: { at: [.44, 1.03], L: SIDE.elephant.head.L, ang: 60, joint: [.05, -.3], hinge: [.45, -.45], muz: .9, nose: false, weld: .22, mouth: [.66, -.44], capB: .1, sts: [[-.12, -.18, -.55, .3], [.04, -.07, -.62, .42], [.22, .0, -.62, .47], [.42, .05, -.54, .42], [.62, .07, -.44, .33], [.8, .05, -.36, .27], [.95, .02, -.32, .23]], jaw: [[.35, -.45, -.68, .2], [.55, -.42, -.66, .16], [.75, -.42, -.6, .1], [.88, -.44, -.55, .05]], eye: { t: .4, u: -.18, r: .038, s: .395 } },
      tail: { sts: [[-.455, .79, .024], [-.51, .74, .017], [-.53, .6, .011], [-.528, .45, .009], [-.525, .4, .018, .008], [-.522, .3, .01, .005]], far: [0, 2, 5] },
      coat: c, fur: { all: [.55, .03], leg: [.5, .03] }, trunkBones: true, grazeY: 0,
      move: { gait: "elephant", lie: "cow", lieT: 3, nod: .035, swish: 1.5, swishA: .4, toe: .02 * W, wary: 0, sway: 1.4, earSoft: 1, neckMax: .25, grazeY: 2.4 * k, grazeHead: 1.1, carry: 0, runNeck: 0, blade: .25, stiff: .3, tailUp: .8, earFlat: -1, rearA: .5 },
      paint: function (n, v, col) { const w = noise(v.x * 2.6, v.y * 3.6, v.z * 2.6), q = noise(v.x * 1.7, v.y * 1.7, v.z * 1.7); if (n.slice(0, 3) === "ear") return null; return shade(mix(col, 0x94826e, .35 * smooth(.45, .8, q)), .86 + .26 * w); },
      extra: function (E) {
        const J = E.J, hl = E.hl, P = [E.hp(.86, -.17), E.hp(1.12, -.2)]; const x0 = P[1][0], y0 = P[1][1], L = y0 - .035 * W, pt = [P[0], P[1], [x0 + .012 * W, y0 - L * .25, 0], [x0 + .015 * W, y0 - L * .5, 0], [x0 + .004 * W, y0 - L * .74, 0], [x0 + .0 * W, y0 - L * .9, 0], [x0 + .03 * W, y0 - L * .99, 0]], r = [.086, .075, .062, .05, .04, .034, .027];
        const at = [0, 1, 2.6, 4.1]; at.forEach(function (u, i) { const q = Math.floor(u), f = u - q, a = pt[q], b = pt[q + 1]; J[B.k0 + i] = [lerp(a[0], b[0], f), lerp(a[1], b[1], f), 0]; });
        const ww = function (i) { return i === 0 ? [B.head, .7, B.k0, .3] : i === 1 ? [B.k0, .6, B.k1, .4] : i === 2 ? [B.k1, 1] : i === 3 ? [B.k1, .25, B.k2, .75] : i === 4 ? [B.k2, .55, B.k3, .45] : [B.k3, 1]; };
        E.runs.snout = run("snout", pt.map(function (p, i) { return { c: p, ru: r[i] * W, rd: r[i] * W, w: r[i] * W * (i ? .92 : 1.15), wts: ww(i) }; }), { S: 10, n: 3, farS: 6, capA: .2, capB: .3, up: [0, 0, 1] });
        E.welds.push(["head", "snout", .05 * W]);
        for (const s of [-1, 1]) {
          // ears like the map of Africa, folded back along the neck
          const n = s < 0 ? "L" : "R", id = s < 0 ? B.earL : B.earR, b = E.hp(.2, -.1, s * .46), z0 = b[2]; J[id] = b;
          const f = function (x, y, z) { return [b[0] + x * W, b[1] + y * W, z0 + s * z * W]; };
          E.runs["ear" + n] = run("ear", [[.0, .0, .0, -.24, .0], [-.05, .03, -.03, -.34, .035], [-.12, .045, -.07, -.43, .08], [-.2, .025, -.13, -.4, .12], [-.265, -.025, -.2, -.3, .15], [-.3, -.1, -.26, -.19, .16]].map(function (q, i) { return { a: f(q[0], q[1], q[4]), b: f(q[2], q[3], q[4] * .8), w: .008 * W, wts: i === 0 ? [B.head, .7, id, .3] : [id, 1] }; }), { S: 12, n: 2, farS: 6, far: [0, 1, 3, 5], capA: .5, capB: .5 });
          const T = bull ? 1 : .6; E.runs["tusk" + n] = run("tusk", [[0, 0, 0], [.1, -.35, .06], [.4, -.6, .12], [.8, -.62, .12], [1.15, -.42, .06]].map(function (q, i) { const o = E.hp(.72, -.36, s * .24); return { c: [o[0] + q[0] * T * .34 * W * .75, o[1] + q[1] * T * .34 * W * .75, o[2] + s * q[2] * .34 * W * .75], r: .026 * W * (.7 + .3 * T) * (1 - i * .19), wts: [B.head, 1], tag: 0xe6dabd }; }), { S: 7, n: 1, farS: 4, far: [0, 2, 4], capA: false, capB: .8, up: [0, 0, 1] });
        }
        const pn = E.S.paint; E.S.paint = function (n, v) { const t = v.r.tag; if (typeof t === "number") return t; if (n === "snout") return shade(mix(0x7d766d, 0x8f8175, .4 * noise(v.x * 4, v.y * 4, 1)), .84 + .2 * Math.abs(Math.sin(v.y * 46 / E.o.W * 3))); return pn(n, v); };
      },
    });
  }
  function rhino() {
    const W = 1.75, c = { body: 0x8a857d, back: 0x958f86, belly: 0x79746c, leg: 0x827d75, face: 0x8a857d, muzzle: 0x7e7870, nose: 0x6a655e, hoof: 0x55504a, earIn: 0x9a8a80, tail: 0x5e5a54, lid: 0x75706a };
    return quad({
      W: W, kg: 2200, trunk: SIDE.rhino.trunk, nk: 8, trunkFar: [0, 1, 3, 5, 7, 8, 10], backJ: .72, saddle: .0, segs: 16,
      fore: { blade: [.38, .84], S: [.52, .52], E: [.41, .4], C: [.445, .22], F: [.445, .085], foot: .475 }, hind: { hip: [-.54, .7], K: [-.42, .42], A: [-.6, .24], F: [-.585, .085], foot: -.555 }, tabF: COL_F, tabH: COL_F.map(function (q) { return [q[0], q[1], q[2] * (q[0] < 2 ? 1.25 : 1), q[3] * (q[0] < 2 ? 1.25 : 1), q[4], q[5]]; }),
      feet: "column", hoofH: .05, legF: { z: .17, zt: .15, up: 1.1, lo: 1.02 }, legH: { z: .18, zt: .155, up: 1.15, lo: .93 }, legS: 10,
      head: Object.assign({ ang: 44, hinge: [.22, -.3], muz: .85, nose: false, capB: .25, eye: { t: .42, u: -.14, r: .024, s: .195 }, nostril: [.93, -.12, .14, .03], mouth: [.95, -.29] }, SIDE.rhino.head),
      ear: { t: .02, u: .06, s: .16, len: .175, w: .11, dir: [-.1, .95, .3], face: [1, 0, .4], kind: "round" }, tail: { sts: [[-.735, .845, .034], [-.8, .785, .022], [-.81, .6, .013], [-.81, .46, .012], [-.81, .38, .02], [-.81, .33, .005]], far: [0, 2, 5] },
      coat: c, fur: { all: [.45, .025] }, move: { gait: "cow", lie: "cow", lieT: 2.4, nod: .05, swish: 2, swishA: .4, toe: .02 * W, wary: .1, tailRun: 1.4, runNeck: 0, stiff: .4, goreHead: .7, blade: .35 },
      paint: function (n, v, col, h) { const w = noise(v.x * 3.5, v.y * 3.5, v.z * 3.5), x = v.x / W; let k = .86 + .26 * w; if (n !== "head" && n !== "jaw" && n !== "tail") k *= 1 - .16 * smooth(.45, .6, v.y / W) * smooth(.98, .88, v.y / W) * Math.max(smooth(.12, .0, Math.abs(x - .3)), smooth(.12, .0, Math.abs(x + .3))); return shade(mix(col, 0x9c8a74, .35 * smooth(.5, .8, noise(v.x * 2, v.y * 2, v.z * 2))), k); },
      extra: function (E) {
        const h2 = function (nm, t, pts, r) { const st = pts.map(function (p, i) { const q = E.hp(t + p[0], .0 + p[1]); return { c: q, r: r * E.hl * (1 - .9 * i / (pts.length - 1)), wts: [B.head, 1], tag: Math.floor(mix(0x5a5248, 0x8a7f6e, i / 4)) }; }); E.runs[nm] = run("horn", st, { S: 8, n: 1, farS: 5, far: [0, 2, 4], capA: false, capB: .6, up: [0, 0, 1] }); };
        h2("h1", .84, [[0, -.06], [.07, .13], [.14, .34], [.15, .58], [.09, .82]], .11); h2("h2", .57, [[0, -.05], [.03, .08], [.05, .2], [.05, .31], [.02, .4]], .085);
      },
    });
  }

  // ================================================================ CATS
  const PAW_F = [[.005, .122, -.055, .1, .044], [.024, .094, -.052, .025, .050], [.048, .078, -.01, .0, .054], [.072, .054, .052, .004, .049]];
  const CAT_HEAD = { ang: 15, hinge: [.22, -.36], muz: .62, capB: .3, nose: false, pad: [.815, -.095, .085, .062], pads: [.7, -.29, .115, .125],
    eye: { t: .475, u: .0, r: .06, s: .235 }, mouth: [.7, -.42] };
  function cat(o) {
    return quad(Object.assign({
      trunk: SIDE.lion.trunk, nk: 8, trunkFar: [0, 2, 4, 6, 7, 9, 10], fore: { blade: [.27, .92], S: [.42, .625], E: [.28, .5], C: [.315, .205], F: [.325, .062], foot: .345 }, hind: { hip: [-.43, .76], K: [-.28, .52], A: [-.5, .27], F: [-.455, .06], foot: -.43 },
      feet: "paw", pawF: PAW_F, legF: { z: .098, zt: .085, up: .95, lo: 1.58 }, legH: { z: .1, zt: .082, up: .99, lo: 1.29 }, weldF: .09, weldH: .1, head: CAT_HEAD,
      toes: { r: .029, gap: .0305, xF: .062, arc: .012 }, ear: { t: .17, u: .06, s: .22, len: .1, w: .1, dir: [-.12, .9, .38], face: [1, 0, .35], kind: "round" }, saddle: .02,
    }, o, { move: Object.assign({ gait: "cat", lie: "cat", nod: .035, swish: 2.5, swishA: .5, toe: .05 * o.W, lash: 1, tailTurn: .35, tailRun: .9, tailRunBend: -.1, tailTwitch: .35, blade: .6, bladeUp: .03, sway: .6, wary: .3, grazeHead: .7, carry: .02, lieT: 1.1, gapeA: .8, tailLie: .15, pants: 1 }, o.move || {}) }));
  }
  function catFace(n, v, c, W) {
    // nose leather, the dark line of the mouth, whisker pads, white over the eyes
    if (n === "head") { const t = v.r.t; if (t > .55 && v.ca > .62) return mix(c.face, c.muzzle, smooth(.9, 1, t) * .5); if (t > .93 && Math.abs(v.sa) < .12 && v.ca < .2) return shade(c.muzzle, .45); if (t > .5 && v.ca < -.8) return mix(c.muzzle, 0x1a1412, .55); if (t > .5 && t < .62 && v.ca > .55 && v.ca < .86 && Math.abs(v.sa) > .3) return mix(c.face, 0xf4efe4, .55); }
    if (n === "jaw" && v.ca > .35) return 0x3a2a26;
    return null;
  }
  const TAIL_CAT = [[-.605, .845, .034], [-.68, .75, .026], [-.755, .6, .023], [-.83, .44, .022], [-.92, .33, .022], [-1.02, .3, .022], [-1.1, .315, .02]];
  function lion(white, male) {
    const c = white ? { body: 0xe4d8be, back: 0xd8caa8, belly: 0xf0e8d8, leg: 0xe2d5ba, face: 0xe4d9c0, muzzle: 0xf0e8d8, nose: 0xb08a7e, mane: 0xd6c49c, mane2: 0xb39c70, tail: 0xdccfb0, tuft: 0xb8a078, earIn: 0xeee4d0, earBack: 0xb8a078, chin: 0xf2ece0, pad: 0x6a5a50, eye: 0x8a9aa0, pupil: 0x0d0a08 }
      : { body: 0xc0955a, back: 0xae834b, belly: 0xdcc296, leg: 0xc0965c, face: 0xbc9058, muzzle: 0xe0cca8, nose: 0x6a463c, mane: 0x7a4a22, mane2: 0x35211a, tail: 0xb98d54, tuft: 0x241812, earIn: 0xdcc6a0, earBack: 0x3a2a1e, chin: 0xe9dcc4, pad: 0x2a2220, eye: 0xa8742a, pupil: 0x0d0a08 };
    const k = male ? 1 : .88, W = 1.12 * k;
    return cat({
      head: Object.assign({}, CAT_HEAD, SIDE.lion.head, male ? null : { L: .385 }), W: W, kg: (white ? 210 : 190) * (male ? 1 : .66), coat: c, fur: { all: [.25, .005], tail: [.4, .005] }, tail: { sts: TAIL_CAT.map(function (q, i) { return i === 6 ? [q[0], q[1], .034] : q; }).concat([[-1.16, .32, .012]]), far: [0, 2, 4, 6, 7], n: 1 },
      paint: function (n, v, col, h) { const q = catFace(n, v, c, W); if (q != null) return q; if (n === "tail" && v.r.t > .86) return c.tuft; return null; },
      hair: male ? [{ on: "mane", len: .13 * W, w: .024 * W, dir: [-.55, -.55, 0], out: .45, n: 3, p: .75, col: function (v, t) { return Math.floor(shade(mix(c.mane, c.mane2, clamp(.25 + .9 * (1 - v.r.t) + (v.ca < -.2 ? .3 : 0) - (t ? .15 : 0), 0, 1)), .85 + .3 * K.hash(v.x, v.y, v.z))); }, at: function (v) { return v.r.t < .97 ? 1 : .5; } }] : null, farHair: !!male,
      extra: male ? function (E) {
        // the mane: from the cheeks over the shoulders and down the breast
        const S = [[.20, .99, .30, .36, .115, 6], [.34, 1.03, .44, .33, .165, 7], [.46, 1.08, .56, .38, .19, 8], [.56, 1.12, .66, .45, .19, 9], [.65, 1.125, .735, .52, .165, 10]];
        E.runs.mane = run("mane", S.map(function (q, i) { return { a: E.m([q[0], q[1]]), b: E.m([q[2], q[3]]), w: q[4] * W, wts: i > 3 ? [B.n2, .5, B.head, .5] : E.wAt(q[5]) }; }), { S: 14, n: 1, farS: 9, far: [0, 1, 2, 3, 4], capA: .3, capB: .15 });
        const pt = E.S.paint; E.S.paint = function (n, v) { return n === "mane" ? shade(mix(mix(c.mane, c.body, smooth(.75, 1, v.r.t) * .55), c.mane2, clamp((1 - v.r.t) * .8 + (v.ca < -.2 ? .35 : 0), 0, 1)), .8 + .35 * noise(v.x * 30, v.y * 12, v.z * 30)) : pt(n, v); };
        const fu = E.S.fur; E.S.fur = function (n, v) { return n === "mane" ? [1, .008, -1, .8] : fu(n, v); };
      } : null,
    });
  }
  function tiger() {
    const c = { body: 0xcf7629, back: 0xc06a22, belly: 0xf2ece0, leg: 0xd07d34, face: 0xcf7a30, muzzle: 0xf2ece0, nose: 0xc08078, tail: 0xcf7a30, earIn: 0xefe8dc, earBack: 0x1a1412, chin: 0xf4efe6, pad: 0x2a2220, eye: 0xb88a28, pupil: 0x0d0a08 }, W = 1.0, ink = 0x18120f;
    return cat({
      W: W, kg: 200, coat: c, trunk: SIDE.tiger.trunk, fore: { blade: [.29, .92], S: [.45, .61], E: [.3, .485], C: [.335, .2], F: [.345, .062], foot: .367 }, hind: { hip: [-.46, .76], K: [-.31, .52], A: [-.535, .27], F: [-.49, .06], foot: -.465 }, legF: { z: .104, zt: .09, up: 1.1, lo: 1.8 }, legH: { z: .106, zt: .088, up: .95, lo: 1.32 },
      head: Object.assign({}, CAT_HEAD, SIDE.tiger.head), fur: { all: [.3, .005] }, pattern: { name: "tiger", on: HEAD }, tail: { sts: TAIL_CAT.map(function (q) { return [q[0] * 1.08, q[1], q[2] * 1.15]; }), far: [0, 2, 4, 6] },
      paint: function (n, v, col, h) {
        const f = catFace(n, v, c, W);
        if (n === "trunk") {
          // pairs of narrow stripes, forked, thinning to the belly
          const s = v.r.t * 15 + .55 * noise(v.x * 5, v.y * 4, 3) + .22 * noise(v.x * 16, v.y * 9, 5), q = Math.abs(frac(s) - .5) * 2, wd = (.34 + .22 * noise(s * .9, v.y * 7, 2)) * smooth(-.92, -.3, v.ca) * smooth(.0, .06, v.r.t), split = Math.abs(frac(s) - .5) < .055 * smooth(.35, .0, v.ca) ? 0 : 1;
          return q < wd && split && v.r.t < .93 ? ink : null;
        }
        if (n === "tail") return Math.sin(v.r.t * 58) > .3 || v.r.t > .93 ? ink : null;
        if (LEG[n]) { if (h < .07) return null; const s = h * 17 + .5 * noise(v.x * 9, v.y * 5, 3) + (v.ca > 0 ? .2 : 0), k = n[0] === "F" ? smooth(.28, .6, h) * (v.ca < .3 ? 1 : .3) : 1; return Math.abs(frac(s) - .5) * 2 < .36 * k ? ink : Math.abs(v.sa) > .6 && v.z * (n[1] === "L" ? 1 : -1) > 0 ? 0xefe6d6 : null; }
        if (n === "head" && f == null) { const t = v.r.t; if (t < .52 && v.ca > .25) { const s = t * 11 + .4 * noise(v.z * 30, v.y * 20, 1) - Math.abs(v.sa) * 1.2; if (Math.abs(frac(s) - .5) * 2 < .3) return ink; } if (t < .5 && v.ca < .25) { if (Math.abs(frac(t * 7 + v.ca) - .5) * 2 < .25) return ink; return mix(col, 0xf4efe6, smooth(.2, -.3, v.ca)); } }
        return f;
      },
    });
  }
  function frac(x) { return x - Math.floor(x); }
  function cheetah() {
    const c = { body: 0xd3ab6c, back: 0xc79a58, belly: 0xf0e6d0, leg: 0xd6b27a, face: 0xd0a868, muzzle: 0xefe4cc, nose: 0x2a2120, tail: 0xd3ab6c, earIn: 0xeadfc6, earBack: 0x2f251c, chin: 0xf2eada, pad: 0x2a2220, eye: 0xb07a22, pupil: 0x0d0a08 }, W = .8, ink = 0x17110d;
    return cat({
      W: W, kg: 50, coat: c, fur: { all: [.2, .004] }, pattern: { name: "cheetah", on: HEAD },
      trunk: SIDE.cheetah.trunk,
      fore: { blade: [.26, .94], S: [.41, .67], E: [.27, .56], C: [.305, .235], F: [.315, .062], foot: .335 }, hind: { hip: [-.42, .81], K: [-.27, .57], A: [-.52, .315], F: [-.462, .06], foot: -.438 }, legF: { z: .078, zt: .066, up: .72, lo: 1.1 }, legH: { z: .08, zt: .066, up: .84, lo: .97 }, toes: { r: .027, gap: .028, xF: .055, arc: .01 },
      pawF: PAW_F.map(function (q) { return [q[0], q[1] * .85, q[2] * .85, q[3] * .85, q[4] * .78]; }), head: Object.assign({}, CAT_HEAD, { eye: { t: .46, u: .02, r: .064, s: .24 } }, SIDE.cheetah.head), ear: { t: .17, u: .06, s: .25, len: .062, w: .08, dir: [-.12, .85, .5], face: [1, 0, .35], kind: "round" },
      tail: { sts: TAIL_CAT.map(function (q, i) { return [q[0], q[1] + .03, q[2] * (i > 4 ? 1.25 : 1)]; }), far: [0, 2, 4, 6] }, move: { flexK: 1.6, runNeck: .1, carry: .06, tailTurn: .6 },
      paint: function (n, v, col, h) {
        const f = catFace(n, v, c, W); if (f != null && n === "head") { }
        if (n === "head") { const t = v.r.t; if (t > .55 && t < .9 && Math.abs(v.sa) > .5 && Math.abs(v.ca - lerp(.5, -.45, (t - .55) / .35)) < .1) return ink; if (f != null) return f; if (t < .5 && v.ca > -.2) { const q = cells(v.x * 55, v.z * 55 + v.y * 40, .7); if (q.a < .27) return ink; } return null; }
        if (n === "tail") { if (v.r.t > .95) return 0xf4eee0; if (v.r.t > .68) return Math.sin(v.r.t * 62) > .1 ? ink : null; }
        if (v.ca < -.84 && n === "trunk") return null; if (LEG[n] && h < .06) return null;
        const p = hideUV(n, v, W), k = LEG[n] ? 36 : 27, q = cells(p[0] * k, p[1] * k, .75); return q.a < .26 + .07 * q.id ? ink : null;
      },
    });
  }
  function snowLeopard() {
    const c = { body: 0xc6c1b8, back: 0xb4aea4, belly: 0xf0eee9, leg: 0xcdc9c1, face: 0xcac5bc, muzzle: 0xebe8e2, nose: 0xb89a94, tail: 0xc6c1b8, earIn: 0xe6e2da, earBack: 0x5a5654, chin: 0xf2f0ec, pad: 0x5a504c, eye: 0x9aa89a, pupil: 0x0d0a08 }, W = .62, ink = 0x3a3634;
    return cat({
      W: W, kg: 45, coat: c, fur: { all: [.85, .009], tail: [1, .012] }, pattern: { name: "snow_leopard", on: HEAD }, trunk: SIDE.snowLeopard.trunk,
      fore: { blade: [.3, .92], S: [.47, .6], E: [.31, .47], C: [.35, .2], F: [.36, .065], foot: .385 }, hind: { hip: [-.48, .76], K: [-.31, .5], A: [-.55, .27], F: [-.5, .065], foot: -.475 }, legF: { z: .118, zt: .1, up: 1.1, lo: 2.19 }, legH: { z: .12, zt: .1, up: 1.1, lo: 1.74 }, pawF: PAW_F.map(function (q) { return [q[0] * 1.15, q[1] * 1.15, q[2] * 1.1, q[3] * 1.1, q[4] * 1.35]; }), toes: { r: .045, gap: .05, xF: .072, arc: .016 },
      head: Object.assign({}, CAT_HEAD, SIDE.snowLeopard.head), ear: { t: .17, u: .04, s: .25, len: .085, w: .11, dir: [-.1, .7, .7], face: [1, 0, .35], kind: "round" },
      tail: { sts: [[-.67, .83, .05], [-.76, .72, .062], [-.86, .55, .07], [-.97, .4, .075], [-1.12, .3, .078], [-1.3, .28, .078], [-1.47, .31, .066], [-1.6, .36, .03]], far: [0, 2, 4, 6, 7], S: 8 }, move: { tailTurn: .5, tailLie: .1 },
      paint: function (n, v, col, h) {
        const f = catFace(n, v, c, W); if (f != null) return f;
        if (n === "head") { if (v.r.t < .55 && v.ca > -.1) { const q = cells(v.x * 60, v.z * 60 + v.y * 40, .8); if (q.a < .25) return ink; } return null; }
        if (n === "tail") return v.r.t > .95 ? ink : Math.sin(v.r.t * 44 + v.ca) > .55 && v.ca > -.5 ? ink : null;
        if (v.ca < -.8 && n === "trunk") return null; const p = hideUV(n, v, W), big = n === "trunk" ? smooth(.8, .4, v.r.t) : 0, k = lerp(26, 11.5, big), q = cells(p[0] * k, p[1] * k, .7);
        if (big < .5) return q.a < .3 ? ink : null; const w = q.a + .1 * (noise(p[0] * 60, p[1] * 60, 2) - .5); return w > .27 && w < .42 && noise(p[0] * 45, p[1] * 45, 7) > .3 ? ink : w <= .27 ? mix(col, 0x9a938a, .5) : null;
      },
    });
  }

  // ================================================================ BEARS
  const PAW_B = [[.02, .13, -.075, .11, .07], [.045, .1, -.075, .02, .078], [.08, .085, -.01, 0, .082], [.115, .055, .085, .004, .074]], PAW_BH = [[-.06, .11, -.115, .03, .055], [.0, .095, -.07, 0, .068], [.05, .08, .01, 0, .075], [.09, .05, .06, .004, .068]];
  function bear(kind) {
    const c = { brown: { body: 0x70492b, back: 0x7e5633, belly: 0x583a24, leg: 0x4e3421, face: 0x7e5836, muzzle: 0x9a7650, nose: 0x171210, tail: 0x70492b, earIn: 0x6a4c34, chin: 0x8a6844, claw: 0x9a8468 }, black: { body: 0x201b19, back: 0x28221f, belly: 0x1b1715, leg: 0x1d1816, face: 0x231d1a, muzzle: 0xa07a54, nose: 0x100d0c, tail: 0x201b19, earIn: 0x3a302a, chin: 0x8a6848, claw: 0x2a2420 }, polar: { body: 0xefe8d6, back: 0xf3eddd, belly: 0xe6dcc4, leg: 0xece4d0, face: 0xefe8d6, muzzle: 0xeae1cc, nose: 0x171311, tail: 0xefe8d6, earIn: 0xcfc2a8, chin: 0xe9e0ca, claw: 0x1d1815, lid: 0xcfc4ac } }[kind];
    const W = { brown: 1.2, black: .9, polar: 1.42 }[kind], hump = kind === "brown" ? 1 : 0, pol = kind === "polar";
    const M = SIDE[kind];
    return quad({
      W: W, kg: { brown: 320, black: 130, polar: 450 }[kind], high: hump ? 1 : .95, trunk: M.trunk, nk: 8, trunkFar: [0, 2, 4, 6, 7, 9, 10], backJ: .74, saddle: .02,
      fore: { blade: [.25, .88], S: [.42, .575], E: [.27, .44], C: [.31, .155], F: [.325, .06], foot: .355 }, hind: { hip: [-.42, .66], K: [-.27, .395], A: [-.5, .105], F: [-.4, .05], foot: -.365 },
      feet: "bear", pawF: PAW_B, pawH: PAW_BH, legF: { z: .135, zt: .115, up: 1.12, lo: 2.31 }, legH: { z: .135, zt: .11, up: 1.08, lo: 1.97 }, weldF: .11, weldH: .13, toes: { r: .036, gap: .038, xF: .1, xH: .075, arc: .012, claw: kind === "brown" ? .055 : .035 },
      head: Object.assign({ ang: pol ? 16 : 22, hinge: [.2, -.32], muz: .56, capB: .5, nose: false, pad: [.955, -.175, .068, .064], eye: { t: .47, u: -.04, r: .03, s: .22 }, nostril: [.915, -.2, .035, .016], mouth: [.82, -.36] }, M.head),
      ear: { t: .13, u: .05, s: pol ? .2 : .26, len: pol ? .055 : .085, w: pol ? .06 : .09, dir: [-.1, .85, .5], face: [1, 0, .35], kind: "round" }, tail: { sts: [[-.635, .76, .03], [-.67, .72, .032], [-.69, .66, .01]], far: [0, 2] },
      coat: c, fur: { all: [.95, .011], head: [.7, .007], jaw: [.4, .006] },
      hair: [{ on: "trunk", len: .034 * W, w: .01 * W, dir: [-.8, -.35, 0], out: .25, n: 1, at: function (v) { return v.ca < -.3 && v.r.t > .08 && v.r.t < .9 || (hump && v.ca > .8 && v.r.t > .52 && v.r.t < .72) ? 1 : 0; } }, { on: "HL", len: .04 * W, w: .011 * W, dir: [-.4, -.9, 0], out: .25, n: 1, at: function (v) { return v.y > .3 * W && v.y < .5 * W ? 1 : 0; } }, { on: "HR", len: .04 * W, w: .011 * W, dir: [-.4, -.9, 0], out: .25, n: 1, at: function (v) { return v.y > .3 * W && v.y < .5 * W ? 1 : 0; } }],
      move: { gait: "bear", lie: "cat", nod: .05, sway: 1.5, flat: 1, toe: .06 * W, carry: -.12, runNeck: 0, wary: .25, grazeHead: .75, lieT: 1.7, blade: .45, bladeUp: .012, gapeA: .7, swishA: .1, rearA: .95, pants: 1 },
      paint: function (n, v, col, h) { if (n === "head" && v.r.t > .55 && v.ca < -.8 || n === "jaw" && v.ca > .35) return mix(col, 0x15100e, .7); if (kind === "brown") { if (n === "trunk") return mix(col, 0xa07a4e, .4 * smooth(.45, .75, noise(v.x * 5, v.y * 7, v.z * 5)) * smooth(-.2, .5, v.ca)); if (LEG[n]) return mix(col, 0x3a2618, smooth(.45, .15, h) * .7); } return null; },
    });
  }

  // ================================================================ RACCOON
  function raccoon() {
    const c = { body: 0x77706a, back: 0x4e4844, belly: 0x9c948a, leg: 0x4a433f, face: 0xb8b0a6, muzzle: 0xe6e1d8, nose: 0x141111, tail: 0x8a8279, earIn: 0xd8d2c8, earBack: 0xcfc8be, chin: 0xe6e1d8, pad: 0x2a2523, claw: 0x2a2420, eye: 0x100c0b }, W = .3;
    return quad({
      W: W, kg: 7.5, dentalArch: "raccoon", trunk: SIDE.raccoon.trunk, nk: 8, trunkFar: [0, 1, 3, 5, 7, 10], backJ: .82, saddle: 0,
      fore: { blade: [.3, .88], S: [.5, .58], E: [.33, .46], C: [.39, .16], F: [.42, .05], foot: .46 }, hind: { hip: [-.5, .76], K: [-.3, .48], A: [-.62, .13], F: [-.45, .05], foot: -.4 },
      feet: "bear", pawF: [[.0, .12, -.09, .1, .055], [.03, .085, -.08, .015, .062], [.07, .07, .0, 0, .066], [.11, .045, .08, .004, .058]], pawH: [[-.07, .1, -.14, .03, .05], [.0, .08, -.08, 0, .06], [.06, .065, .02, 0, .066], [.1, .04, .08, .004, .058]], legF: { z: .15, zt: .13, up: 1.05, lo: 1.86 }, legH: { z: .16, zt: .14, up: 1.2, lo: 1.69 }, weldF: .11, weldH: .13, toes: { r: .027, gap: .033, xF: .1, xH: .1, arc: .014 },
      head: Object.assign({ ang: 26, hinge: [.2, -.3], muz: .62, capB: .6, nose: false, pad: [1.0, -.215, .04, .036], eye: { t: .5, u: -.08, r: .045, s: .2 }, mouth: [.9, -.29] }, SIDE.raccoon.head),
      ear: { t: .16, u: .05, s: .27, len: .17, w: .16, dir: [-.1, .85, .45], face: [1, 0, .35], kind: "round" }, tail: { sts: [[-.8, .85, .07], [-.92, .74, .1], [-1.08, .58, .11], [-1.26, .46, .112], [-1.44, .4, .1], [-1.6, .4, .04]], far: [0, 1, 2, 3, 4, 5], S: 8, n: 2 },
      coat: c, fur: { all: [1, .007], leg: [.5, .004] }, hair: [{ on: "trunk", len: .09 * W, w: .022 * W, dir: [-.7, -.4, 0], out: .35, n: 1, p: .4, at: function (v) { return v.r.t > .1 && v.r.t < .85 ? .9 : 0; } }, { on: "tail", len: .09 * W, w: .024 * W, dir: [-.7, -.2, 0], out: .6, n: 1, p: .5, at: function (v) { return 1; } }],
      pattern: { name: "raccoon", on: { head: [0, 0, 1, .5], tail: [0, .5, .96, .96] } },
      move: { gait: "bear", lie: "cat", nod: .04, sway: 1.2, flat: 1, toe: .06 * W, carry: -.12, wary: .3, grazeHead: .8, lieT: .9, tailRun: .3, swishA: .2, gapeA: .6 },
      paint: function (n, v, col, h) {
        // black from eye to cheek, a white bar over it and round behind it, a dark line down the nose
        if (n === "head") {
          const t = v.r.t, u = v.ca, m = t + (u < .35 ? (.35 - u) * .16 : (u - .35) * .1);
          let k = mix(0x6e6761, 0xe9e4da, smooth(.26, .36, m) * smooth(1, .8, u)); k = mix(k, c.muzzle, smooth(.64, .7, m));
          k = mix(k, 0x1a1614, smooth(.41, .45, m) * smooth(.68, .63, m) * smooth(.9, .8, u) * smooth(-.75, -.5, u));
          return mix(k, 0x3a3330, smooth(.93, .985, u) * smooth(.3, .4, t) * smooth(.92, .84, t));
        }
        if (n === "tail") return Math.sin(v.r.t * 36 + .8) > .15 || v.r.t > .9 ? 0x231e1c : 0x9f978c; if (n === "trunk") return mix(col, noise(v.x * 60, v.y * 60, v.z * 60) > .55 ? 0x9a9288 : 0x55504a, .45); return null;
      },
    });
  }

  // ================================================================ HARES
  function hare(kind) {
    const c = { cottontail: { body: 0x8b745a, back: 0x6f5a45, belly: 0xe9e2d6, leg: 0x9c8266, face: 0x8b745a, muzzle: 0xa89278, nose: 0xa87a74, earIn: 0xc9a89e, tail: 0xf4f0e8, chin: 0xe6ddcf }, jack: { body: 0x96835f, back: 0x6e5e47, belly: 0xece6da, leg: 0xa8916c, face: 0x96835f, muzzle: 0xb29d7c, nose: 0xa87a74, earIn: 0xd2bca8, tail: 0x1e1a16, chin: 0xece6da, eye: 0x4a2f10 }, snowshoe: { body: 0xf0eee8, back: 0xeceae3, belly: 0xf6f4f0, leg: 0xf0eee8, face: 0xf0eee8, muzzle: 0xeae6de, nose: 0xb89490, earIn: 0xdccfc8, tail: 0xf6f4f0, chin: 0xf6f4f0, lid: 0xcfc8be } }[kind];
    const J = kind === "jack", W = { cottontail: .19, jack: .3, snowshoe: .22 }[kind], lg = J ? 1.0 : .8, y = function (v) { return v * lg + (1 - lg) * .0; }, slim = J ? .8 : 1, sx = J ? .86 : 1;
    const M = SIDE[kind];
    return quad({
      W: W, kg: { cottontail: 1.2, jack: 2.6, snowshoe: 1.5 }[kind], trunk: M.trunk, nk: 8, trunkFar: [0, 1, 2, 4, 6, 8, 10], backJ: .82, saddle: 0,
      fore: { blade: [.26 * sx, .86], S: [.5 * sx, .62], E: [.31 * sx, .48], C: [.4 * sx, .2], F: [.42 * sx, .06], foot: .46 * sx }, hind: { hip: [-.52 * sx, .8], K: [-.18 * sx, .5], A: [-.68 * sx, .16], F: [-.32 * sx, .05], foot: -.24 * sx },
      feet: "hare", pawF: [[.0, .13, -.07, .11, .045], [.03, .1, -.07, .02, .05], [.07, .07, .0, 0, .05], [.1, .035, .08, .004, .04]], pawH: [[-.22, .13, -.34, .05, .06], [-.08, .1, -.12, 0, .065], [.06, .085, .05, 0, .066], [.13, .04, .12, .004, .05]], legF: { z: .14, zt: .12, up: .9, lo: 1.46 }, legH: { z: .21 * slim, zt: .18 * slim, up: 1.5, lo: 1.35 }, weldF: .1, weldH: .16,
      head: Object.assign({ ang: 24, hinge: [.2, -.34], muz: .68, capB: .5, nose: false, pad: [.945, -.17, .04, .032], eye: { t: .44, u: -.06, r: .066, s: .255 }, mouth: [.8, -.4] }, M.head),
      ear: { t: .1, u: .04, s: .1, len: { cottontail: .4, jack: .62, snowshoe: .4 }[kind], w: { cottontail: .19, jack: .25, snowshoe: .19 }[kind], dir: J ? [-.35, 1, .24] : [-.42, 1, .18], face: [.42, .16, .9], kind: "long" }, tail: { sts: [[-.84 * sx, .5, .07], [-.93 * sx, .55, .12], [-1.0 * sx, .6, .05]], far: [0, 1, 2], weld: 0 },
      coat: c, fur: { all: [.8, .004] }, move: { gait: "hare", lie: "cat", nod: 0, flat: 1, toe: .05 * W, wary: .45, grazeHead: .85, carry: 0, runNeck: .1, sway: 0, lieT: .7, swishA: .1, earBack: .5, blade: .3 },
      paint: function (n, v, col, h) { if (n.slice(0, 3) === "ear" && kind !== "cottontail" && v.r.t > .78) return 0x231d19; if (n === "head" && kind !== "snowshoe" && v.r.t > .3 && v.r.t < .55 && Math.abs(v.ca - .3) < .3) return mix(col, 0xd6c7ae, .6); if (n === "trunk" && kind !== "snowshoe") return mix(col, 0x4a3c30, .4 * smooth(.5, .7, noise(v.x * 90, v.y * 90, v.z * 90)) * smooth(-.2, .5, v.ca)); if (kind === "cottontail" && n === "trunk" && v.r.t > .68 && v.r.t < .8 && v.ca > .5) return mix(col, 0xa8703e, .6); return null; },
    });
  }

  // ================================================================ GORILLA
  function gorilla(silver) {
    const c = { body: 0x221f1e, back: 0x2a2625, belly: 0x2c2827, leg: 0x1f1c1b, face: 0x1a1716, muzzle: 0x211d1c, nose: 0x100e0d, tail: 0x221f1e, earIn: 0x1a1716, chin: 0x211d1c, pad: 0x181514, claw: 0x181514, lid: 0x141110, eye: 0x5a381c, pupil: 0x0b0807 }, W = silver ? 1.2 : 1.0;
    return quad({
      W: W, kg: silver ? 175 : 90, trunk: SIDE.gorilla.trunk, nk: 7, trunkFar: [0, 1, 3, 5, 6, 8, 9], backJ: .74, saddle: -.05, segs: 14,
      fore: { blade: [.14, .98], S: [.27, .9], E: [.24, .52], C: [.31, .165], F: [.325, .06], foot: .34 }, hind: { hip: [-.28, .55], K: [-.09, .37], A: [-.3, .1], F: [-.18, .045], foot: -.14 }, tabF: [[0, 0, .1, .1, .06, .8], [0, .5, .13, .12, .09, .98], [1, 0, .12, .115, .095, 1], [1, .5, .105, .1, .082, 1], [2, 0, .088, .088, .072, 1], [2, .4, .08, .08, .068, 1], [2, .8, .06, .062, .055, 1], [3, 0, .055, .055, .05, 1], [3, .5, .056, .056, .056, 1], [4, 0, .055, .055, .06, 1]],
      feet: "hand", pawF: [[.03, .075, -.055, .055, .062], [.035, .045, -.05, .0, .062]], pawH: [[-.09, .11, -.15, .03, .045], [.0, .085, -.08, 0, .055], [.06, .07, .02, 0, .062], [.13, .04, .11, .004, .055]], legF: { z: .24, zt: .2, up: 1.06, lo: 1.07 }, legH: { z: .15, zt: .13, up: .85, lo: 1.22 }, weldF: .11, weldH: .11,
      head: { at: [.4, 1.2], L: SIDE.gorilla.head.L, ang: 12, joint: [.05, -.5], hinge: [.25, -.55], muz: .5, sts: silver ? [[-.18, .0, -.8, .22], [.0, .24, -.82, .36], [.18, .28, -.8, .4], [.36, .12, -.76, .39], [.5, -.1, -.72, .33], [.64, -.24, -.7, .3], [.78, -.34, -.68, .27], [.88, -.42, -.64, .2]] : [[-.18, -.05, -.8, .22], [.0, .1, -.82, .35], [.18, .14, -.8, .39], [.36, .06, -.76, .37], [.5, -.1, -.72, .32], [.64, -.24, -.7, .29], [.78, -.34, -.68, .26], [.88, -.42, -.64, .2]], capB: .5, jaw: [[.25, -.68, -.92, .3], [.45, -.68, -.95, .28], [.65, -.67, -.92, .23], [.8, -.66, -.86, .15]], eye: { t: .56, u: -.12, r: .042, s: .15 }, nostril: [.85, -.42, .06, .035], mouth: [.8, -.68] },
      ear: { t: .22, u: -.2, s: .39, len: .035, w: .05, dir: [-.2, .4, .9], face: [.8, 0, .6], kind: "round" }, tail: { sts: [[-.42, .5, .02], [-.44, .47, .015], [-.445, .45, .005]], far: [0, 2] },
      coat: c, fur: { all: [1, .012], head: [.5, .006], jaw: [.2, .005] },
      hair: [{ on: "FL", len: .1 * W, w: .02 * W, dir: [-.4, -.9, 0], out: .3, n: 2, at: function (v) { return v.y > .22 * W && v.y < .8 * W && v.ca < .3 ? 1 : 0; } }, { on: "FR", len: .1 * W, w: .02 * W, dir: [-.4, -.9, 0], out: .3, n: 2, at: function (v) { return v.y > .22 * W && v.y < .8 * W && v.ca < .3 ? 1 : 0; } }, { on: "trunk", len: .07 * W, w: .018 * W, dir: [-.7, -.6, 0], out: .3, n: 1, at: function (v) { return v.r.t > .05 && v.r.t < .7 && v.ca > -.6 ? .9 : 0; } }],
      move: { gait: "ape", lie: "cat", nod: .03, sway: 1.1, flat: 1, toe: .03 * W, carry: 0, wary: .4, grazeHead: .7, neckMax: 1.1, grazeY: .3 * W, lieT: 1.2, blade: .3, rearA: 1.05, gapeA: .5, swishA: 0 },
      paint: function (n, v, col, h) {
        if (silver && (n === "trunk" || n[0] === "H") && h > .38 && v.x < .1 * W && (n !== "trunk" || v.ca > -.25)) return mix(col, 0x8a8682, .85 * smooth(.12, -.12, v.x / W) * (n === "trunk" ? smooth(-.3, .35, v.ca) : smooth(.36, .55, h) * .6));
        if (n === "trunk" && v.ca < -.5 && v.x > 0) return 0x2a2422; if (n === "head") { if (v.r.t > .42) return shade(0x1b1716, .9 + .35 * Math.abs(Math.sin(v.y * 70))); return silver && v.ca > .5 ? 0x2c211b : null; } return null;
      },
      extra: function (E) { const b = E.hp(.46, .0), q = E.hp(.5, -.05); E.runs.brow = run("brow", [-1, -.5, 0, .5, 1].map(function (s) { return { c: [lerp(b[0], q[0], 1 - Math.abs(s)) - Math.abs(s) * .02 * W, b[1] - .012 * W * Math.abs(s), s * .3 * E.hl], ru: .035 * E.hl * 2, rd: .03 * E.hl * 2, w: .04 * E.hl * 2 * (1 - .3 * Math.abs(s)), wts: [B.head, 1], tag: 0x171312 }; }), { S: 6, farS: 4, far: [0, 2, 4], capA: .5, capB: .5 }); E.welds.push(["head", "brow", .025 * W]); },
    });
  }

  // ================================================================ SNAKES
  /* L metres, R the girth's radius, n points of the chain. The head is wider
     than the neck in vipers and the boa, and carries the tongue. */
  const HEADS = {
    round: [[1.0, .16, .14, .2], [.9, .34, .3, .44], [.62, .5, .44, .7], [.28, .56, .5, .82], [-.05, .52, .46, .74], [-.35, .42, .4, .56]],
    viper: [[1.0, .18, .16, .22], [.88, .34, .3, .46], [.62, .46, .4, .84], [.25, .56, .5, 1.3], [-.05, .5, .46, 1.26], [-.35, .38, .38, .66]],
    coffin: [[1.0, .22, .18, .26], [.92, .36, .3, .44], [.6, .52, .44, .66], [.25, .56, .5, .74], [-.05, .5, .46, .68], [-.35, .42, .4, .54]],
  };
  const SNAKES = {
    garter_snake: { L: 1.0, R: .016, n: 18, hl: .045, head: "round", hw: .02, body: 0x2c3524, belly: 0xb9bc88, eye: 0x1a120a, paint: function (s, a, c) { if (a < .22) return 0xd3c25a; if (Math.abs(a - 1.75) < .22) return 0xc0b456; if (a < 1.5 && Math.sin(s * 210 + (a > .85 ? 0 : 3.1)) > .35) return shade(c, .5); return null; } },
    rattlesnake: { L: 1.35, R: .036, n: 18, hl: .07, head: "viper", hw: .03, thick: 1, rear: 4, rattle: 1, body: 0xa98d63, belly: 0xe2d4b2, eye: 0xb09040, paint: function (s, a, c, v, u) {
      if (u > .9) return Math.sin(s * 95) > 0 ? 0x1d1814 : 0xe2dac6; const p = Math.abs(frac(s * 17) - .5) * 2, d = p + a / 1.15; if (d < .62) return 0x5e4329; if (d < .8) return 0x3a2818; if (d < 1.0) return 0xe6d9b8; return a > 1.35 && a < 1.8 && p > .7 ? 0x7a5c3a : null; } },
    king_cobra: { L: 3.4, R: .038, n: 22, hl: .1, head: "round", hw: .042, rear: 6, hood: 1, body: 0x51492e, belly: 0xcfc096, eye: 0x100c06, paint: function (s, a, c, v, u) { return a < 2 && frac(s * 7) < .16 + .05 * Math.cos(a * 2) ? 0xc4b684 : null; } },
    black_mamba: { L: 2.6, R: .026, n: 22, hl: .08, head: "coffin", hw: .026, rear: 6, body: 0x55544b, belly: 0xb2b19c, eye: 0x0e0e0c, paint: function (s, a, c, v, u) { return a > 1.0 && a < 2 && Math.sin(s * 60 + a * 5) > .4 ? shade(c, .82) : null; } },
    green_anaconda: { L: 5.2, R: .11, n: 26, hl: .19, head: "round", hw: .075, thick: 1, body: 0x515a2c, belly: 0xbdb468, eye: 0x7a6a24, paint: function (s, a, c) {
      const L = s * 2.7, q = Math.hypot((frac(L) - .5) * 2, (a - .55) * 2.1), r = Math.hypot((frac(L * 1.25 + .3) - .5) * 2.6, (a - 1.62) * 3.2); if (q < .72) return 0x15160e; if (q < .84) return 0x3c4220; if (r < .38) return 0xc9a63c; if (r < .68) return 0x15160e; return null; } },
  };
  function snake(id, o) {
    const n = o.n, d = o.L / (n - 1), hl = o.hl, H = HEADS[o.head], st = [];
    const w = function (x) { const f = clamp(-x / d, 0, n - 1.001), i = Math.floor(f); return [i, 1 - (f - i), i + 1, f - i]; };
    // the origin is the back of the head; the nose is before it, the body behind
    for (const q of H) st.push({ c: [q[0] * hl, 0, 0], ru: q[1] * o.hw * 1.15, rd: q[2] * o.hw * 1.05, w: q[3] * o.hw * 1.3, wts: q[0] > -.1 ? [0, 1] : w(q[0] * hl), t: 0, head: 1 });
    const m = 26, neck = o.thick ? .5 : .74;
    for (let i = 1; i <= m; i++) { const u = i / m, x = -u * o.L, r = o.R * lerp(neck, 1, smooth(0, .22, u)) * (u > .55 ? lerp(1, .16, Math.pow((u - .55) / .45, 1.4)) : 1); st.push({ c: [x, 0, 0], ru: r * .96, rd: r * .8, w: r * 1.06, wts: w(x) }); }
    const runs = { body: run("body", st, { S: 12, n: 2, farS: 6, capA: .5, capB: .8, up: [0, 0, -1] }) };
    for (const s of [-1, 1]) {
      const x = hl * (o.head === "round" ? .55 : .5), y = o.hw * .24, z = o.hw * (o.head === "viper" ? 1.0 : .84) * s, r = o.hw * .15;
      runs["eye" + s] = run("eye", [{ c: [x, y, z - s * r * .5], r: r }, { c: [x, y, z], r: r * 1.05 }, { c: [x, y, z + s * r * .4], r: r * .6 }].map(function (q) { q.wts = [0, 1]; q.tag = o.eye; return q; }), { S: 7, lod: 0, up: [1, 0, 0], flatCap: true });
      runs["pup" + s] = run("eye", [{ c: [x + r * .1, y, z + s * r * .3], ru: r * .8, rd: r * .8, w: r * (o.head === "viper" ? .22 : .5) }, { c: [x + r * .1, y, z + s * r * .72], ru: r * .5, rd: r * .5, w: r * (o.head === "viper" ? .14 : .35) }].map(function (q) { q.wts = [0, 1]; q.tag = 0x070605; return q; }), { S: 6, lod: 0, face: [0, 1, 0], flatCap: true, capB: .2 });
      runs["tongue" + s] = run("tongue", [[.8, 0], [1.25, .0], [1.5, .05]].map(function (q, i) { return { c: [q[0] * hl, -.05 * o.hw, s * (.01 + q[1]) * hl], ru: .008 * hl, rd: .008 * hl, w: .02 * hl * (1 - i * .4), wts: [n, 1], tag: 0x2a1014 }; }), { S: 4, lod: 0, capA: false });
    }
    if (o.rattle) for (let k = 0; k < 6; k++) runs["rat" + k] = run("rattle", [0, 1].map(function (q) { return { c: [-o.L - .004 - k * .0095 - q * .007, 0, 0], ru: .0105 - k * .0007, rd: .0105 - k * .0007, w: .007 - k * .0004, wts: [n - 1, 1], tag: k % 2 ? 0xb9a47a : 0xd8c69c }; }), { S: 7, farS: 4, up: [0, 0, 1] });
    const spec = { runs: runs, pattern: { name: id, on: { body: [0, 0, 1, .97] } } };
    spec.paint = function (nm, v) {
      if (v.r && typeof v.r.tag === "number") return v.r.tag;
      const x = v.x, a = Math.acos(clamp(v.ca, -1, 1)); let c = a > 2.05 ? o.belly : o.body;
      if (x > -.1 * hl) { if (Math.abs(a - 1.95) < .07 && x > 0) c = shade(o.body, .35); else if (id === "rattlesnake" && Math.abs(a - 1.25 - (hl * .5 - x) / hl * .35) < .13 && x < hl * .62) c = 0x43301f; else if (id === "green_anaconda" && a > 1.0 && a < 1.45 && x < hl * .4) c = 0xb5682c; }
      else { const u = -x / o.L, q = o.paint(-x, a, c, v, u); if (q != null && a < 2.05) c = q; }
      // scales
      const sc = Math.sin(-x / (o.R * .33)) * Math.sin(a * 13 + (Math.floor(-x / (o.R * 1.04)) % 2 ? 1.57 : 0)); return shade(c, .94 + .1 * sc + .06 * noise(x * 40, a * 4, 1));
    };
    spec.fur = function () { return null; };
    return { spec: spec, n: n, d: d, L: o.L, hood: !!o.hood, rear: o.rear || 0, rattle: !!o.rattle, R: o.R };
  }
  const SNK = new Map();
  function snakeBody(id) {
    const T3 = window.THREE, sp = CBZ.WILDLIFE_SPECIES[id], sc = (sp && sp.scale) || 1;
    let T = SNK.get(id);
    if (!T) { T = snake(id, SNAKES[id]); T.geo = K.skin(T.spec, 0); T.geo.boundingSphere = new T3.Sphere(new T3.Vector3(-T.L * .4, 0, 0), T.L * .8); T.mat = CBZ.loftKit.furMaterial("beast-fur:" + id); T.mat.map = K.coatOf(T.spec); SNK.set(id, T); }
    const bones = [], inv = [], segs = [];
    for (let i = 0; i <= T.n; i++) { const x = i === T.n ? 0 : -i * T.d, b = new K.Bone("snake" + i); b.matrixWorld.makeTranslation(x, 0, 0); bones.push(b); inv.push(new T3.Matrix4().makeTranslation(-x, 0, 0)); }
    // the chain the engine and predator_anim move: points in the group's units
    for (let i = 0; i < T.n; i++) { const o = new T3.Object3D(); o.position.set(-i * T.d / sc, T.R * .8 / sc, 0); segs.push(o); }
    const mesh = new T3.SkinnedMesh(T.geo, T.mat); mesh.bindMode = "detached"; mesh.name = "body"; const sk = new T3.Skeleton(bones, inv); mesh.bind(sk, new T3.Matrix4()); mesh.boundingSphere = T.geo.boundingSphere; mesh.scale.setScalar(1 / sc); mesh.castShadow = true;
    const rig = { T: T, segs: segs, bones: bones, mesh: mesh, sc: sc, hood: 0, tongue: 0 }, up = sk.update;
    sk.update = function () { CBZ.beastMove.snakeBones(rig); up.call(sk); };
    const g = new T3.Group(); g.name = "beast:" + id; g.add(mesh); g.userData.segs = segs; g.userData.spacing = T.d / sc; g.userData.baseY = T.R * .8 / sc; g.userData.rear = T.rear; g.userData.snakeRig = rig;
    return g;
  }

  // ================================================================ REGISTRY
  const BODIES = {
    zebra: function () { return { key: "z", make: zebra }; },
    cow: function (r) { const k = pick(r, ["holstein", "holstein", "hereford", "angus", "brahman"]), f = r() < .85; return { key: k + f, make: function () { return cattle(k, f); } }; },
    bison: function (r) { const b = r() < .4; return { key: "b" + b, make: function () { return bison(b); } }; },
    whitetail_deer: function (r) { const b = r() < .4; return { key: "d" + b, make: function () { return whitetail(b, false); } }; },
    white_stag: function () { return { key: "w", make: function () { return whitetail(true, true); } }; },
    elk: function (r) { const b = r() < .35; return { key: "e" + b, make: function () { return elk(b); } }; },
    caribou: function (r) { const b = r() < .5; return { key: "c" + b, make: function () { return caribou(b); } }; },
    moose: function (r) { const b = r() < .5; return { key: "m" + b, make: function () { return moose(b); } }; },
    sheep: function (r) { const b = r() < .5; return { key: "s" + b, make: function () { return sheep(b); } }; },
    goat: function (r) { const c = pick(r, ["white", "brown", "pied"]); return { key: c, make: function () { return goat(c); } }; },
    mountain_goat: function () { return { key: "g", make: mountainGoat }; },
    bighorn_sheep: function (r) { const b = r() < .5; return { key: "b" + b, make: function () { return bighorn(b); } }; },
    pig: function () { return { key: "p", make: function () { return swine(false); } }; },
    wild_boar: function () { return { key: "b", make: function () { return swine(true); } }; },
    giraffe: function (r) { const b = r() < .5; return { key: "g" + b, make: function () { return giraffe(b); } }; },
    african_elephant: function (r) { const b = r() < .4; return { key: "e" + b, make: function () { return elephant(b); } }; },
    white_rhino: function () { return { key: "r", make: rhino }; },
    lion: function (r) { const m = r() < .5; return { key: "l" + m, make: function () { return lion(false, m); } }; },
    white_lion: function (r) { const m = r() < .55; return { key: "w" + m, make: function () { return lion(true, m); } }; },
    bengal_tiger: function () { return { key: "t", make: tiger }; },
    cheetah: function () { return { key: "c", make: cheetah }; },
    snow_leopard: function () { return { key: "s", make: snowLeopard }; },
    brown_bear: function () { return { key: "b", make: function () { return bear("brown"); } }; },
    black_bear: function () { return { key: "b", make: function () { return bear("black"); } }; },
    polar_bear: function () { return { key: "p", make: function () { return bear("polar"); } }; },
    raccoon: function () { return { key: "r", make: raccoon }; },
    cottontail_rabbit: function () { return { key: "c", make: function () { return hare("cottontail"); } }; },
    jackrabbit: function () { return { key: "j", make: function () { return hare("jack"); } }; },
    snowshoe_hare: function () { return { key: "s", make: function () { return hare("snowshoe"); } }; },
    gorilla: function (r) { const s = r() < .5; return { key: "g" + s, make: function () { return gorilla(s); } }; },
  };
  const SCULPT = { horse: "horse", zebra: "horse", greyhound: "greyhound" };                     // sculpted ones: animal_mesh.js
  function build(id, ctx) {
    if (SNAKES[id]) return snakeBody(id);
    const S = SCULPT[id]; if (S) { const A = CBZ.animalMesh, look = A.pick(S, (ctx && ctx.rng) || Math.random, (ctx && ctx.horse) || (id === "zebra" ? { breed: "pony", coat: "zebra", marks: { face: "none", legs: [0, 0, 0, 0] } } : null)); return K.body(A.template(S, look), id, look); }
    const f = BODIES[id]; if (!f) return null;
    const v = f((ctx && ctx.rng) || Math.random);
    return K.body(K.make(id, v.key, v.make), id);
  }
  CBZ.beastBodies = { build: build, has: function (id) { return !!(BODIES[id] || SCULPT[id] || SNAKES[id]); }, BODIES: BODIES };
})();
