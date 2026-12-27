/* ============================================================
   entities/chaps.js: CBZ.chaps, LEATHER OVER THE LEGS.

   Two pieces a leg, cut to the trousers and boots that are really on it: one
   hangs on the thigh, one on the shin, so they bend where he does. A knee is a
   ball round its hinge (entities/character.js): the thigh's piece goes on over
   the front of that ball and under it, the shin's turns round outside it, so
   no cloth comes out between them however far the leg is bent. The belt
   and the two panels at the hips are on his body (entities/wornkit.js,
   "chapyoke").

     CBZ.chaps.wear(ch, { style, hex, trim })    null takes them off
     style  "shotgun"  a tube over the boot, a zip and a short fringe outside
            "chinks"   to under the knee, a long fringe
            "batwing"  wide outside, three silver conchos, open behind
   An outfit says it as rec.chaps (city/outfits.js).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const TAU = Math.PI * 2, cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), sm = (t) => { t = cl(t); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const dim = (h, k) => (Math.min(255, Math.round((h >> 16 & 255) * k)) << 16) | (Math.min(255, Math.round((h >> 8 & 255) * k)) << 8) | Math.min(255, Math.round((h & 255) * k));
  const N = 26;

  // how far out the cloth is, all the way round, at height y of `root`: cut through what is on that leg
  function section(root, meshes, y) {
    const R = new Float32Array(N), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const m of meshes) {
      const g = m.geometry, p = g.attributes.position, ix = g.index, s = new THREE.Vector3(1, 1, 1); let ox = 0, oy = 0, oz = 0; for (let o = m; o && o !== root; o = o.parent) { s.multiply(o.scale); ox = ox * o.scale.x + o.position.x; oy = oy * o.scale.y + o.position.y; oz = oz * o.scale.z + o.position.z; }      // (as he stands: no joint's bend is in it)
      const n = ix ? ix.count : p.count, at = (i, q) => { const k = ix ? ix.getX(i) : i; q.set(p.getX(k) * s.x + ox, p.getY(k) * s.y + oy, p.getZ(k) * s.z + oz); };
      for (let i = 0; i < n; i += 3) {
        at(i, v[0]); at(i + 1, v[1]); at(i + 2, v[2]); const a = v[0].y - y, b = v[1].y - y, c = v[2].y - y; if ((a > 0 && b > 0 && c > 0) || (a < 0 && b < 0 && c < 0)) continue;
        const P = []; for (const [e, f] of [[0, 1], [1, 2], [2, 0]]) { const A = v[e], B = v[f], d = B.y - A.y; if ((A.y - y) * (B.y - y) > 0 || Math.abs(d) < 1e-9) continue; const t = (y - A.y) / d; P.push([A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t]); }
        if (P.length > 1) for (let q = 0; q <= 4; q++) { const x = lerp(P[0][0], P[1][0], q / 4), z = lerp(P[0][1], P[1][1], q / 4), k = Math.round((Math.atan2(x, z) + TAU) / TAU * N) % N; R[k] = Math.max(R[k], Math.hypot(x, z)); }
      }
    }
    for (let pass = 0; pass < 3; pass++) for (let k = 0; k < N; k++) if (!R[k]) { const a = R[(k + N - 1) % N], b = R[(k + 1) % N]; R[k] = a && b ? (a + b) / 2 : a || b; }
    return (th) => { const f = (((th % TAU) + TAU) % TAU) / TAU * N, k = Math.floor(f), t = f - k; return lerp(R[k % N], R[(k + 1) % N], t); };
  }

  function Hide() { this.p = []; this.c = []; this.i = []; }
  Hide.prototype.sheet = function (rows) { const b = this.p.length / 3, n = rows[0].length; for (const r of rows) for (const q of r) { this.p.push(q[0], q[1], q[2]); this.c.push((q[3] >> 16 & 255) / 255, (q[3] >> 8 & 255) / 255, (q[3] & 255) / 255); } for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < n; k++) { const a = b + r * n + k, c = a + n; this.i.push(a, c, a + 1, a + 1, c, c + 1); } };
  Hide.prototype.disc = function (x, y, z, th, r, hex) { const nx = Math.sin(th), nz = Math.cos(th), c = [], e = [], o = []; for (let k = 0; k <= 12; k++) { const a = k / 12 * TAU, u = Math.cos(a), w = Math.sin(a); const q = (R, d, s) => [x + nz * u * R + nx * d, y + w * R, z - nx * u * R + nz * d, dim(hex, s * (R > r * .8 && k & 1 ? .8 : 1))]; c.push(q(r * .1, .010, 1.15)); e.push(q(r * .75, .007, .95)); o.push(q(r, 0, .6)); } this.sheet([c, e, o]); };
  Hide.prototype.geometry = function () {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3; g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    const f = new Uint8Array(n * 4); for (let i = 0; i < n; i++) f[i * 4 + 3] = 128; g.setAttribute("bodyFx", new THREE.BufferAttribute(f, 4, true)); g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); g._shared = true; return g;
  };

  const CUT = {
    shotgun: { back: 0, off: [.012, .016], low: .415, wing: 0, fringe: .055, hem: 0, zip: 1 },
    chinks: { back: .62, off: [.016, .030], low: .17, wing: .02, fringe: .10, hem: .15, zip: 0 },
    batwing: { back: .70, off: [.016, .026], low: .435, wing: .12, fringe: 0, hem: 0, conchos: 3 },
  };
  /* One piece: rows from y0 to y1 of a shell round the leg, open behind by `back`, its outer edge a wing.
     hip: the seat of his trousers; the top of the thigh's piece lies outside that too.
     ball: how far from the hinge the shin's piece keeps, all round it. The geometry says how far the thigh's came: userData.ball */
  function piece(root, meshes, side, C, y0, y1, top, hex, trim, m, ball, hip) {
    const H = new Hide(), R = 9, rows = [], under = [], hips = hip ? [0, 1, 2, 3, 4].map((i) => section(root, [hip], y0 - i * .0425 * m)) : null; let carry = null;
    const overHip = (th, y) => { const f = cl((y0 - y) / (.17 * m)) * 4, a = Math.min(3, Math.floor(f)); return lerp(hips[a](th), hips[a + 1](th), f - a); };
    for (let r = 0; r <= R; r++) {
      const t = r / R, y = lerp(y0, y1, t), S = section(root, meshes, top ? Math.max(y, y1 + .004) : Math.max(y, -.33 * m)), row = [], inn = [], reach = [];
      for (let k = 0; k <= N; k++) {
        const u = k / N, th = Math.PI + lerp(C.back, TAU - C.back, u), o = Math.sin(th) * side, Y = top && r < 3 ? Math.min(y, lerp(y0 - .17 * m, y0, sm((o + 1) / 2 + .42 * Math.max(0, Math.cos(th)))) - (r * .02 * m)) : y;
        const edge = o > 0 ? cl((-Math.cos(th) + .15) / .9) : 0, wing = C.wing * m * edge * (top ? sm(t * 1.2) : 1), wave = .004 * m * Math.sin(th * 5 + y * 9) * (C.back > .1 ? 1.6 : .7);
        let q = S(th) + (lerp(C.off[0], C.off[1], top ? t : 1) + (top ? 0 : (C.back ? .020 : .008) * sm(t * 1.6))) * m + wave;
        if (hips && r < 6) q = Math.max(q, (overHip(th, Y) + (C.off[0] + .017 * cl(Math.cos(th) + .4)) * m) * sm((o + .8) / .5) * (Y < y0 - .13 * m ? cl(1 - (y0 - .13 * m - Y) / (.05 * m)) : 1));
        if (carry) q = Math.max(q, carry[k] - .010 * m); if (ball && Math.abs(y) < ball) q = Math.max(q, Math.sqrt(ball * ball - y * y)); reach.push(q); q += wing;
        const rim = k === 0 || k === N || (!top && r === R) || (top && r === 0), nearRim = k === 1 || k === N - 1, kn = 1 + .07 * Math.sin(th * 3 + y * 17) * Math.sin(y * 23);
        row.push([Math.sin(th) * q, Y, Math.cos(th) * q, dim(rim ? trim : hex, (nearRim ? .8 : 1) * kn * (.94 + .10 * Math.cos(th)))]);
        inn.push([Math.sin(th) * (q - .006 * m), Y, Math.cos(th) * (q - .006 * m), dim(hex, .55)]);
      }
      carry = reach; rows.push(row); under.push(inn);
    }
    H.sheet(rows); H.sheet(under.map((r) => r.slice().reverse())); const col = (k) => rows.map((r) => r[k]);
    // over the kneecap: the front half of the last row, turned about the hinge until it is under and behind
    let far = 0; if (top) { const L = rows[R], front = L.filter((q) => q[2] >= -1e-6), cap = []; for (const q of L) far = Math.max(far, q[2] >= -1e-6 ? Math.hypot(q[0], q[2]) : 0); for (let i = 0; i <= 14; i++) { const a = i / 14 * 2.55, s = Math.sin(a), c = Math.cos(a); cap.push(front.map((q) => [q[0], y1 - q[2] * s, q[2] * c, dim(q[3], 1 - .03 * Math.sin(a * 5 + q[0] * 30))])); } H.sheet(cap); }
    const E = Math.sin(Math.PI + C.back + .3) * side > 0 ? 0 : N;
    // the fringe: along the outer seam, and along the hem of a short pair
    if (C.fringe) { const kf = C.back < .1 ? Math.round(N * (side > 0 ? .75 : .25)) : E, L = col(kf), n = Math.round(Math.abs(y0 - y1) / (.013 * m)); for (let i = top ? Math.round(n * .22) : 0; i < n; i++) { const f = i / n * R, a = Math.floor(f), t = f - a, p = [0, 1, 2].map((j) => lerp(L[a][j], L[Math.min(R, a + 1)][j], t)), l = Math.hypot(p[0], p[2]) || 1, nx = p[0] / l, nz = p[2] / l, len = C.fringe * m * (.75 + .5 * rnd(i, 3)), w = .0045 * m, hx = dim(hex, .82 + .3 * rnd(i, 5)); H.sheet([[[p[0] + nx * .004 * m, p[1] + w, p[2] + nz * .004 * m, hx], [p[0] + nx * .004 * m, p[1] - w, p[2] + nz * .004 * m, hx]], [[p[0] + nx * .022 * m, p[1] - len * .35 + w, p[2] + nz * .022 * m, hx], [p[0] + nx * .022 * m, p[1] - len * .35 - w, p[2] + nz * .022 * m, hx]], [[p[0] + nx * .020 * m, p[1] - len, p[2] + nz * .020 * m - .006 * m, dim(hx, .85)], [p[0] + nx * .018 * m, p[1] - len, p[2] + nz * .018 * m + .003 * m, dim(hx, .85)]]]); } }
    if (C.hem && !top) { const L = rows[R], n = 64; for (let i = 0; i < n; i++) { const f = (i + .5) / n * N, a = Math.floor(f), t = f - a, p = [0, 1, 2].map((j) => lerp(L[a][j], L[Math.min(N, a + 1)][j], t)), l = Math.hypot(p[0], p[2]) || 1, tx = p[2] / l, tz = -p[0] / l, w = .0052 * m, len = C.hem * m * (.82 + .3 * rnd(i, 9)), hx = dim(hex, .80 + .32 * rnd(i, 7)), k = 1 + .03 * rnd(i, 1); H.sheet([[[p[0] - tx * w, p[1] + .004, p[2] - tz * w, hx], [p[0] + tx * w, p[1] + .004, p[2] + tz * w, hx]], [[p[0] * k - tx * w, p[1] - len * .5, p[2] * k - tz * w, hx], [p[0] * k + tx * w, p[1] - len * .5, p[2] * k + tz * w, hx]], [[p[0] * k - tx * w * .5, p[1] - len, p[2] * k - tz * w * .5, dim(hx, .85)], [p[0] * k + tx * w * .5, p[1] - len, p[2] * k + tz * w * .5, dim(hx, .85)]]]); } }
    if (C.conchos) for (let i = 0; i < 2; i++) { const r = Math.round(R * (top ? .45 + .38 * i : .22 + .42 * i)), k = E ? N - 3 : 3, q = rows[r][k], th = Math.atan2(q[0], q[2]), l = Math.hypot(q[0], q[2]); H.disc(Math.sin(th) * (l + .004 * m), q[1], Math.cos(th) * (l + .004 * m), th, .021 * m, 0xb6bac1); }
    if (C.zip) { const k = Math.round(N * (side > 0 ? .75 : .25)) - 1, L = col(k); H.sheet([L.map((q) => { const l = Math.hypot(q[0], q[2]); return [q[0] * (1 + .003 / l), q[1] + .0, q[2] * (1 + .003 / l) - .004 * m, 0x8a8d92]; }), L.map((q) => { const l = Math.hypot(q[0], q[2]); return [q[0] * (1 + .003 / l), q[1], q[2] * (1 + .003 / l) + .004 * m, 0x5a5d62]; })]); }
    const g = H.geometry(); g.userData.ball = far; return g;
  }

  function cut(leg, low, th, shin, hip, side, C, knee, hex, trim, m) { const a = piece(leg, [th], side, C, .055 * m, knee, true, hex, trim, m, 0, hip); return [a, piece(low, shin, side, C, .035 * m, -Math.min(C.low * m, .67), false, hex, trim, m, a.userData.ball + .004 * m)]; }
  const GEO = Object.create(null); let held = 0;
  function strip(ch) { for (const o of (ch && ch._chaps) || []) if (o.parent) o.parent.remove(o); if (ch) ch._chaps = null; }
  function wear(ch, spec) {
    if (!ch || !ch.parts) return; if (!spec || ch.child || ch.legGone) return strip(ch);
    const C = CUT[spec.style] || CUT.shotgun, hex = spec.hex != null ? spec.hex : 0x6b4022, trim = spec.trim != null ? spec.trim : dim(hex, .6), s = ch.skinSlots, on = [];
    const seat = s.pelvis && [].concat(s.pelvis)[0], at = (o) => { const p = new THREE.Vector3(); for (; o && o !== ch.group; o = o.parent) p.add(o.position); return p; };
    const m = 1 / ((ch.group && ch.group.userData && ch.group.userData.humanScale) || .7);
    ["ll", "rl"].forEach((k, i) => {
      const leg = ch.parts[k], low = leg && leg.userData.low; if (!low) return;
      const side = Math.sign(leg.position.x) || (i ? 1 : -1), th = s.legs[i], sh = s.legsLower[i], shin = [sh]; low.traverse((o) => { if (o.isMesh && o.geometry.index && /^shoe/.test(o.name)) shin.push(o); });
      const id = [th, seat].concat(shin).filter(Boolean).map((q) => q.geometry.uuid + q.scale.x.toFixed(2)).join("|") + [spec.style, hex, trim, side].join(","), knee = low.position.y;
      const G = GEO[id] || (held++ > 60 && (Object.keys(GEO).forEach((q) => delete GEO[q]), held = 1), GEO[id] = cut(leg, low, th, shin, seat && { geometry: seat.geometry, scale: seat.scale, position: at(seat).sub(at(leg)), parent: leg }, side, C, knee, hex, trim, m));
      [leg, low].forEach((p, j) => { const o = new THREE.Mesh(G[j], CBZ.wornKit ? CBZ.wornKit.material(false, null) : new THREE.MeshLambertMaterial({ vertexColors: true })); o.name = "chaps"; o.castShadow = true; o.userData.clothingPart = true; p.add(o); on.push(o); });
    });
    strip(ch); ch._chaps = on;
  }
  CBZ.chaps = { CUT, wear, strip, closed: (spec) => (CUT[spec.style] || CUT.shotgun).back < .1 };
})();
