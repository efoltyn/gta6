/* ============================================================
   entities/spine.js — CBZ.spine: A BACK THAT BENDS.

   `ch.body` is a person's CHEST: arms, neck and everything he wears hang on
   it, and it is hinged at the hips. The pelvis is on it too, so a man folding
   over a blow, crouching or turning into a punch tipped as one board. Here the
   pelvis has an orientation of its own, the chest rides on the end of a curve
   that starts at the hips, and what covers the two (shirt, trousers' top,
   jacket, belt, tie, the wounds in them) is laid along that curve.

   TWO HALVES
     in the pose    lockCharacterHips (character.js) asks lock(): the chest is
                    put where the end of the curve is, so arms and head solved
                    afterwards are solved from the right place, and the legs
                    hang from the pelvis (hip()).
     in the picture order 95.65, after every pose writer and before the bodies
                    are gathered to be drawn: the few nearest bent people get
                    their own copy of the trunk's corners, moved along the
                    curve; the top of the chest goes with his shoulders where a
                    pose has lifted them or brought them forward, and the top of
                    the trousers, below the hip joints, with his thighs. At the
                    start of the next frame every mesh has its shared shape
                    again, so no other file ever meets the copy.

   API
     spine.ask(ch, k)   this frame's pose bends (0..1). Asked every frame it is
                        wanted; it eases in and out by itself.
     ch.hipYaw          where the pelvis faces, radians in the model's frame
                        (a punch: the hips lead the chest). null: it takes its
                        share of the chest's turn.
     ch.hipPitch        the same for its tilt (+ = tipped forward)
     spine.pelvis(ch,q) this frame's pelvis outright, a quaternion in the model's
                        frame (a man on the floor: no angles to share out)
     spine.place(ch,p,n) a point on his trunk (and a direction) as if he stood
                        straight -> where it is on him now (the chest's frame)
     spine.stats()      { active, drawn, verts, ms }
   Nobody asks: a body is hinged as ever, and nothing here runs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const N = 6;                                  // pieces of the curve
  const FAR2 = 24 * 24;                         // m^2: nobody sees a back bend past this
  const MOST = CBZ.isMobileDevice ? 5 : 12;     // bodies bent at once, the nearest
  const LEAST = 0.05;                           // rad between hips and chest worth drawing
  const SHOULDER = 0.012;                       // rig units a shoulder has to have moved to be worth drawing
  const FLEX_MAX = 0.92, EXT_MAX = 0.42, SIDE_MAX = 0.44, TWIST_MAX = 0.80;

  const active = [];
  const _qc = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qe = new THREE.Quaternion();
  const _e = new THREE.Euler(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const _M = new THREE.Matrix4(), _I = new THREE.Matrix4();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const S = { active: 0, drawn: 0, verts: 0, ms: 0 };

  function rec(ch) {
    let s = ch._sp;
    if (s) return s;
    const la = ch.parts && ch.parts.la, rl = ch.parts && ch.parts.rl, hy = ch.hipY > 0 ? ch.hipY : 0.95, ay = la ? la.position.y - (ch._mShL || 0) : hy + 0.71, h = ay - hy;
    s = ch._sp = {
      k: 0, ask: 0, at: -1, ch: ch,
      hy: hy, y0: hy + 0.06 * h, y1: hy + 0.74 * h,             // the pelvis is whole below y0, the ribs above y1
      given: false, gq: new THREE.Quaternion(),
      q: new THREE.Quaternion(), hx: 0, hh: hy, hz: 0,          // the pelvis, and where its middle is (model frame)
      F: new Float32Array((N + 1) * 12),                        // the curve in the chest's own frame: 3x3 + place, row major
      sx: la ? Math.abs(la.position.x) : 0.28, sy: ay, G: new Float32Array(4),       // where the shoulders are, and how far each is from there now: up, forward (his left, his right)
      lx: rl ? Math.abs(rl.userData._rootX != null ? rl.userData._rootX : rl.position.x) : 0.128, T: new Float32Array(24),       // how far out his hip joints are, and both thighs in the chest's frame: 3x4, row major
      parts: null, kids: -1, seen: 0, round: 0, bent: false, on: false, d2: 0,
    };
    return s;
  }

  /* How much of the chest's lean the back makes, the rest being the hips'.
     A man starts to bend in his back and finishes at the hips. */
  function pelvisOf(ch, s, k, out) {
    if (s.given) { out.copy(s.gq); return out; }
    const r = ch.body.rotation, x = r.x, z = r.z;
    const fx = x >= 0 ? FLEX_MAX * Math.tanh(0.74 * x) : -EXT_MAX * Math.tanh(1.35 * -x);
    let px = x - fx, pz = z - SIDE_MAX * Math.tanh(1.45 * z);
    if (ch.hipPitch != null) px = clamp(ch.hipPitch, x - FLEX_MAX, x + EXT_MAX);
    let py = ch.hipYaw != null ? ch.hipYaw : r.y * 0.55;
    py = clamp(py, r.y - TWIST_MAX, r.y + TWIST_MAX);
    _e.set(px, py, pz, r.order);
    out.setFromEuler(_e);
    if (k < 0.999) { _qe.setFromEuler(r); out.slerpQuaternions(_qe, out, k); }
    return out;
  }

  function ask(ch, k) {
    const s = rec(ch);
    if (k > s.ask) s.ask = k > 1 ? 1 : k;
  }
  // the start of a body's frame: how much of a back he has
  function tick(ch, dt) {
    const s = ch._sp;
    if (!s) return;
    const want = s.ask, c = s.k;
    s.ask = 0; s.given = false;
    s.k = want > c ? Math.min(want, c + dt * 7) : Math.max(want, c - dt * 5);
    if (!want) { ch.hipYaw = null; ch.hipPitch = null; }
  }

  function pelvis(ch, q) {
    const s = rec(ch);
    s.given = true; s.gq.copy(q); s.k = s.ask = 0.01;
  }
  // the chest goes where the curve ends. base: where the body node stands without it
  function lock(ch) {
    const s = rec(ch), b = ch.body, hy = s.hy;
    const px = b.position.x - (ch._hipCompX || 0), py = b.position.y - (ch._hipCompY || 0), pz = b.position.z - (ch._hipCompZ || 0);
    pelvisOf(ch, s, s.k, s.q);
    _qc.setFromEuler(b.rotation);
    s.hx = px; s.hh = py + hy; s.hz = pz;
    let cx = 0, cy = 0, cz = 0;
    _v.set(0, s.y0 - hy, 0).applyQuaternion(s.q); cx += _v.x; cy += _v.y; cz += _v.z;
    const ds = (s.y1 - s.y0) / N;
    for (let i = 0; i < N; i++) {
      _qi.slerpQuaternions(s.q, _qc, (i + 0.5) / N);
      _v.set(0, ds, 0).applyQuaternion(_qi); cx += _v.x; cy += _v.y; cz += _v.z;
    }
    _v.set(0, s.y1, 0).applyQuaternion(_qc);
    const nx = cx - _v.x, ny = hy + cy - _v.y, nz = cz - _v.z;
    b.position.set(px + nx, py + ny, pz + nz);
    ch._hipCompX = nx; ch._hipCompY = ny; ch._hipCompZ = nz;
    s.at = frame;
    if (!s.on) { s.on = true; active.push(s); }
  }
  const locks = (ch) => !!(ch._sp && ch._sp.k > 0.002 && ch.body && ch.parts && ch.parts.ll);
  // a point given from the middle of the hips, turned with the pelvis: model frame
  function hip(ch, v) {
    const s = ch._sp;
    v.applyQuaternion(s.q); v.x += s.hx; v.y += s.hh; v.z += s.hz;
    return v;
  }

  /* ---- THE PICTURE ------------------------------------------------------- */
  // the curve, in the chest's own frame, from where hips and chest really are now
  function curve(s) {
    const ch = s.ch, b = ch.body, F = s.F;
    b.updateMatrix();
    _qc.copy(b.quaternion);
    _qe.copy(_qc).invert();
    // pelvis against chest, and the hips' middle seen from the chest
    _qp.multiplyQuaternions(_qe, s.q);
    const pa = ch._pelvYaw || 0, pr = ch._pelvR || 0;
    if (pa || pr) { _e.set(0, pa, pr, "XYZ"); _qi.setFromEuler(_e); _qp.multiply(_qi); }
    _v.set(s.hx - b.position.x, s.hh - b.position.y, s.hz - b.position.z).applyQuaternion(_qe);
    const hx = _v.x, hy = _v.y, hz = _v.z;
    const ang = 2 * Math.acos(Math.min(1, Math.abs(_qp.w)));
    _qi.identity();
    // places: from the hips up, then whatever is left over spread along it
    _w.set(0, s.y0 - s.hy, 0).applyQuaternion(_qp);
    let x = hx + _w.x, y = hy + _w.y, z = hz + _w.z;
    const ds = (s.y1 - s.y0) / N;
    for (let i = 0; i <= N; i++) {
      _qe.slerpQuaternions(_qp, _qi, i / N);
      _M.makeRotationFromQuaternion(_qe);
      const m = _M.elements, o = i * 12;
      F[o] = m[0]; F[o + 1] = m[4]; F[o + 2] = m[8]; F[o + 4] = m[1]; F[o + 5] = m[5]; F[o + 6] = m[9]; F[o + 8] = m[2]; F[o + 9] = m[6]; F[o + 10] = m[10];
      F[o + 3] = x; F[o + 7] = y; F[o + 11] = z;
      if (i < N) { _qe.slerpQuaternions(_qp, _qi, (i + 0.5) / N); _w.set(0, ds, 0).applyQuaternion(_qe); x += _w.x; y += _w.y; z += _w.z; }
    }
    const L = N * 12, ex = -F[L + 3], ey = s.y1 - F[L + 7], ez = -F[L + 11];
    for (let i = 1; i <= N; i++) { const t = i / N, o = i * 12; F[o + 3] += ex * t; F[o + 7] += ey * t; F[o + 11] += ez * t; }
    return Math.max(ang, Math.hypot(hx, hy - s.hy, hz) * 2);
  }

  // how far a pose has moved his shoulders: the arms' own roots tell
  function girdle(s) {
    const P = s.ch.parts, G = s.G, l = P.la, r = P.ra;
    G[0] = l.position.y - s.sy; G[1] = l.position.z; G[2] = r.position.y - s.sy; G[3] = r.position.z;
    return Math.max(Math.abs(G[0]), Math.abs(G[1]), Math.abs(G[2]), Math.abs(G[3])) > SHOULDER;
  }
  // the thighs as they are, in the chest's frame: x' = R x + place (his left, his right)
  function thighs(s) {
    const b = s.ch.body, P = s.ch.parts, T = s.T, m = _M.elements;
    _qe.copy(b.quaternion).invert();
    for (let i = 0; i < 2; i++) {
      const leg = i ? P.ll : P.rl, jx = i ? -s.lx : s.lx, jy = s.hy, o = i * 12;
      _M.makeRotationFromQuaternion(_qi.multiplyQuaternions(_qe, leg.quaternion));
      _v.copy(leg.position).sub(b.position).applyQuaternion(_qe);
      T[o] = m[0]; T[o + 1] = m[4]; T[o + 2] = m[8]; T[o + 3] = _v.x - m[0] * jx - m[4] * jy;
      T[o + 4] = m[1]; T[o + 5] = m[5]; T[o + 6] = m[9]; T[o + 7] = _v.y - m[1] * jx - m[5] * jy;
      T[o + 8] = m[2]; T[o + 9] = m[6]; T[o + 10] = m[10]; T[o + 11] = _v.z - m[2] * jx - m[6] * jy;
    }
  }
  const up3 = (v, a, b) => { v = (v - a) / (b - a); return v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v); };
  const way = (s, x, y) => up3(x, 0.25 * s.sx, 0.95 * s.sx) * up3(y, s.y1, s.sy - 0.02);

  /* A shape's corners in the chest's frame, once for everybody who wears it. Below the ribs:
     [x, y, z, nx, ny, nz, t] and which corner it is. The top of the chest out towards the arms:
     [x, y, z, nx, ny, nz, how much of the shoulder's way it goes, how fast that changes across and up].
     The top of the trousers under the hip joints (lx: how far out those are, 0 = not the trousers):
     [x, y, z, nx, ny, nz, how much of it is thigh]. */
  const cuts = new WeakMap();
  // (a shape is cut in rooms that are kept; only the cut itself, to its size, is new)
  const CI = [new Uint32Array(1024), new Uint32Array(1024), new Uint32Array(1024)], CD = [new Float32Array(7168), new Float32Array(9216), new Float32Array(7168)];
  function cutOf(geo, s, M, lx) {
    let by = cuts.get(geo);
    if (!by) cuts.set(geo, by = []);
    const m = M.elements;
    for (let i = 0; i < by.length; i++) { const c = by[i]; if (c.y0 === s.y0 && c.y1 === s.y1 && c.sx === s.sx && c.lx === lx && c.m13 === m[13] && c.m0 === m[0] && c.m5 === m[5] && c.m12 === m[12] && c.m14 === m[14] && c.ver === geo.attributes.position.version) { if (i < by.length - 1) { for (let j = i + 1; j < by.length; j++) by[j - 1] = by[j]; by[by.length - 1] = c; } return c; } }      // (what was asked for last goes last: the first is the one that is given up)
    const P = geo.attributes.position, Q = geo.attributes.normal;
    if (!P || !Q || !P.array || !Q.array) return null;
    const n = P.count; if (CI[0].length < n) for (let i = 0; i < 3; i++) { CI[i] = new Uint32Array(n); CD[i] = new Float32Array(n * (i === 1 ? 9 : 7)); }
    const id = CI[0], d = CD[0], sid = CI[1], sd = CD[1], lid = CI[2], ld = CD[2]; let ni = 0, ns = 0, nl = 0, a = 0;
    _I.copy(M).invert();
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(M);
      if (_v.y >= s.y1) {
        const x = Math.abs(_v.x), e = 1e-3, w = way(s, x, _v.y);
        if (w > 0.01) { _w.fromBufferAttribute(Q, i).transformDirection(M); a = ns * 9; sid[ns++] = i; sd[a] = _v.x; sd[a + 1] = _v.y; sd[a + 2] = _v.z; sd[a + 3] = _w.x; sd[a + 4] = _w.y; sd[a + 5] = _w.z; sd[a + 6] = w; sd[a + 7] = (way(s, x + e, _v.y) - w) / e * (_v.x < 0 ? -1 : 1); sd[a + 8] = (way(s, x, _v.y + e) - w) / e; }
        continue;
      }
      _w.fromBufferAttribute(Q, i).transformDirection(M);
      const leg = lx ? up3(s.hy + 0.03 - _v.y, 0, 0.15) * up3(Math.abs(_v.x), 0.01, 0.55 * lx) : 0;
      if (leg > 0.01) { a = nl * 7; lid[nl++] = i; ld[a] = _v.x; ld[a + 1] = _v.y; ld[a + 2] = _v.z; ld[a + 3] = _w.x; ld[a + 4] = _w.y; ld[a + 5] = _w.z; ld[a + 6] = leg; }
      a = ni * 7; id[ni++] = i; d[a] = _v.x; d[a + 1] = _v.y; d[a + 2] = _v.z; d[a + 3] = _w.x; d[a + 4] = _w.y; d[a + 5] = _w.z; d[a + 6] = (_v.y - s.y0) / (s.y1 - s.y0) * N;
    }
    const c = { y0: s.y0, y1: s.y1, sx: s.sx, lx: lx, lid: lid.slice(0, nl), ld: ld.slice(0, nl * 7), sid: sid.slice(0, ns), sd: sd.slice(0, ns * 9), m0: m[0], m5: m[5], m12: m[12], m13: m[13], m14: m[14], ver: P.version, id: n > 65535 ? id.slice(0, ni) : new Uint16Array(id.subarray(0, ni)), d: d.slice(0, ni * 7), inv: _I.clone() };
    if (by.length > 7) by.shift();
    by.push(c);
    return c;
  }
  function fill(g, geo) {
    const A = geo.attributes, P = g.attributes.position.array, Q = g.attributes.normal.array;
    for (let i = 0, n = A.position.count; i < n; i++) {
      _v.fromBufferAttribute(A.position, i); P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      _v.fromBufferAttribute(A.normal, i); Q[i * 3] = _v.x; Q[i * 3 + 1] = _v.y; Q[i * 3 + 2] = _v.z;
    }
  }
  function own(geo) {
    const g = new THREE.BufferGeometry(), A = geo.attributes;
    for (const k in A) if (k !== "position" && k !== "normal") g.setAttribute(k, A[k]);
    if (geo.index) g.setIndex(geo.index);
    const n = A.position.count, p = new THREE.BufferAttribute(new Float32Array(n * 3), 3), q = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    p.setUsage(THREE.DynamicDrawUsage); q.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", p); g.setAttribute("normal", q);
    fill(g, geo);
    for (let i = 0; i < geo.groups.length; i++) g.addGroup(geo.groups[i].start, geo.groups[i].count, geo.groups[i].materialIndex);
    g.setDrawRange(geo.drawRange.start, geo.drawRange.count);
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    g.boundingSphere = geo.boundingSphere.clone(); g.boundingSphere.radius *= 1.6;
    g.userData = geo.userData; g.name = geo.name;
    return g;
  }

  /* A copy is lent, not made anew each time a man squares up: the last few stay
     here by the shape they are copies of. */
  const spare = [];
  function take(src, cut) {
    for (let i = 0; i < spare.length; i++) if (spare[i].src === src) {
      const g = spare.splice(i, 1)[0].geo;
      if (g._cut !== cut) fill(g, src);
      g._cut = cut;
      return g;
    }
    const g = own(src);
    g._cut = cut;
    return g;
  }
  function give(p) {
    if (!p.geo) return;
    spare.push({ src: p.src, geo: p.geo });
    p.geo = null;
    if (spare.length > MOST * 3) {
      // (what it shares with the shape everybody wears stays on the card)
      const g = spare.shift().geo;
      for (const k in g.attributes) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      g.setIndex(null); g.dispose();
    }
  }

  const trunk = (o) => !!(o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.normal && o.geometry.attributes.position.count > 60);
  // everything on the chest that is not an arm or the neck, one after another
  function gather(s, node, M, up) {
    const ch = s.ch, P = ch.parts, L = s.parts, C = node.children, pv = ch._pelv;
    for (let i = 0; i < C.length; i++) {
      const o = C[i];
      if (o === ch.neck || o === P.la || o === P.ra || o.userData.onArm) continue;      // (onArm: a shield, it goes with the arm that is in its strap)
      let p = null;
      for (let j = 0; j < L.length; j++) if (L[j].o === o) { p = L[j]; break; }
      if (!p) L.push(p = { o: o, up: null, M: new THREE.Matrix4(), mesh: false, src: null, geo: null, cut: null, y: 0, px: 0, py: 0, pz: 0, q: new THREE.Quaternion(), moved: false, skip: false, keep: 0 });
      p.keep = s.round; p.up = up;
      if (o === pv) _M.makeTranslation(o.userData._x0 != null ? o.userData._x0 : o.position.x, o.position.y, o.position.z);
      else { if (o.matrixAutoUpdate) o.updateMatrix(); _M.copy(o.matrix); }
      p.M.multiplyMatrices(M, _M);
      p.mesh = trunk(o);
      if (p.mesh) gather(s, o, p.M, p);
      else {
        // a thing: it goes where the cloth under its middle goes
        if (o.isMesh && o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); _v.copy(o.geometry.boundingSphere.center); } else _v.set(0, 0, 0);
        p.y = _v.applyMatrix4(p.M).y;
      }
    }
  }
  function kidsOf(ch, node) {
    const C = node.children, P = ch.parts; let n = C.length;
    for (let i = 0; i < C.length; i++) { const o = C[i]; if (o.isMesh && o.children.length && o !== ch.neck && o !== P.la && o !== P.ra && trunk(o)) n += 100 + kidsOf(ch, o); }
    return n;
  }
  const _ID = new THREE.Matrix4();
  function look(s) {
    const ch = s.ch, L = s.parts || (s.parts = []);
    if (ch._pelv === undefined) ch._pelv = (ch.skinSlots && ch.skinSlots.pelvis && ch.skinSlots.pelvis[0]) || null;
    s.kids = kidsOf(ch, ch.body); s.round = (s.round | 0) + 1;
    gather(s, ch.body, _ID, null);
    for (let i = L.length - 1; i >= 0; i--) if (L[i].keep !== s.round) { putBack(L[i]); free(L[i]); L.splice(i, 1); }
  }

  function putBack(p) {
    const o = p.o;
    if (p.geo && o.geometry === p.geo) o.geometry = p.src;
    if (p.moved) { o.position.set(p.px, p.py, p.pz); o.quaternion.copy(p.q); if (!o.matrixAutoUpdate) o.updateMatrix(); p.moved = false; }
  }
  // the instancer lets go of what is his alone, and takes it again after
  function hold(p) {
    const u = p.o.userData;
    if (!u.pedInstSkip) u.pedInstSkip = p.skip = true;
    if (CBZ.pedInstanceRelease) CBZ.pedInstanceRelease(p.o);
    p.held = true;
  }
  function free(p) {
    if (p.skip) { delete p.o.userData.pedInstSkip; p.skip = false; }
    p.held = false;
    give(p); p.src = null; p.cut = null;
  }
  function straight(s) {
    if (!s.bent) return;
    s.bent = false;
    for (let i = 0; i < s.parts.length; i++) { const p = s.parts[i]; putBack(p); free(p); if (p.o._wset && CBZ.woundRedraw) CBZ.woundRedraw(p.o); }
    s.ch._tierN = (s.ch._tierN | 0) + 1;
  }

  const _r = new Float32Array(12);
  function frameAt(F, t) {
    let i = t <= 0 ? 0 : t >= N ? N - 1 : t | 0;
    const f = clamp(t, 0, N) - i, a = i * 12, b = a + 12;
    for (let k = 0; k < 12; k++) _r[k] = F[a + k] + (F[b + k] - F[a + k]) * f;
  }
  // his own shape for this picture (character.js THE FLESH), or a mark on one: its corners are elsewhere every frame, so they are read as they are now
  function onFlesh(p, src) {
    if (src && src._fleshOf) return true;
    if (!p.up || !p.up.src || !p.up.src._fleshOf) return false;
    if (p.o.matrixAutoUpdate) p.o.updateMatrix(); p.M.multiplyMatrices(p.up.M, p.o.matrix); return true;
  }
  function bend(s, p) {
    const o = p.o, src = o.geometry;
    if (src !== p.src || !p.cut) { give(p); p.src = src; p.cut = cutOf(src._fleshOf || src, s, p.M, o === s.ch._pelv && !s.ch.legGone ? s.lx : 0); }
    const c = p.cut;
    if (!c || !(c.id.length || c.sid.length)) return;
    if (!p.held) hold(p);
    if (!p.geo) p.geo = take(src, c);
    const P = p.geo.attributes.position.array, Q = p.geo.attributes.normal.array, id = c.id, d = c.d, F = s.F, y0 = s.y0;
    const LP = onFlesh(p, src) ? src.attributes.position.array : null, LN = LP && src.attributes.normal.array, K = p.M.elements, per = N / (s.y1 - y0); let over = 0; if (LP) { P.set(LP); Q.set(LN); }
    // back into the mesh's own frame (the pelvis may be turned on its node)
    if (o.matrixAutoUpdate) o.updateMatrix();
    _I.copy(p.up ? p.M : o.matrix).invert();
    const m = _I.elements, m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4], m5 = m[5], m6 = m[6], m8 = m[8], m9 = m[9], m10 = m[10], m12 = m[12], m13 = m[13], m14 = m[14];
    for (let i = 0, n = id.length, a = 0; i < n; i++, a += 7) {
      let x = d[a], y = d[a + 1], z = d[a + 2], nx = d[a + 3], ny = d[a + 4], nz = d[a + 5], t = d[a + 6];
      if (LP) {
        const q = id[i] * 3, a0 = LP[q], a1 = LP[q + 1], a2 = LP[q + 2], b0 = LN[q], b1 = LN[q + 1], b2 = LN[q + 2];
        x = K[0] * a0 + K[4] * a1 + K[8] * a2 + K[12]; y = K[1] * a0 + K[5] * a1 + K[9] * a2 + K[13]; z = K[2] * a0 + K[6] * a1 + K[10] * a2 + K[14];
        nx = K[0] * b0 + K[4] * b1 + K[8] * b2; ny = K[1] * b0 + K[5] * b1 + K[9] * b2; nz = K[2] * b0 + K[6] * b1 + K[10] * b2; t = (y - y0) * per; if (t > N) { over = y - s.y1; t = N; } else over = 0;
      }
      let r0, r1, r2, r3, r4, r5, r6, r7, r8, tx, ty, tz, h;
      if (t <= 0) {
        r0 = F[0]; r1 = F[1]; r2 = F[2]; tx = F[3]; r3 = F[4]; r4 = F[5]; r5 = F[6]; ty = F[7]; r6 = F[8]; r7 = F[9]; r8 = F[10]; tz = F[11]; h = y - y0;
      } else {
        const j = t >= N ? N - 1 : t | 0, f = t - j, u = 1 - f, A = j * 12, B = A + 12;
        r0 = F[A] * u + F[B] * f; r1 = F[A + 1] * u + F[B + 1] * f; r2 = F[A + 2] * u + F[B + 2] * f; tx = F[A + 3] * u + F[B + 3] * f;
        r3 = F[A + 4] * u + F[B + 4] * f; r4 = F[A + 5] * u + F[B + 5] * f; r5 = F[A + 6] * u + F[B + 6] * f; ty = F[A + 7] * u + F[B + 7] * f;
        r6 = F[A + 8] * u + F[B + 8] * f; r7 = F[A + 9] * u + F[B + 9] * f; r8 = F[A + 10] * u + F[B + 10] * f; tz = F[A + 11] * u + F[B + 11] * f; h = over;
      }
      const X = tx + r0 * x + r1 * h + r2 * z, Y = ty + r3 * x + r4 * h + r5 * z, Z = tz + r6 * x + r7 * h + r8 * z;
      const U = r0 * nx + r1 * ny + r2 * nz, V = r3 * nx + r4 * ny + r5 * nz, W = r6 * nx + r7 * ny + r8 * nz, k = id[i] * 3;
      P[k] = m0 * X + m4 * Y + m8 * Z + m12; P[k + 1] = m1 * X + m5 * Y + m9 * Z + m13; P[k + 2] = m2 * X + m6 * Y + m10 * Z + m14;
      Q[k] = m0 * U + m4 * V + m8 * W; Q[k + 1] = m1 * U + m5 * V + m9 * W; Q[k + 2] = m2 * U + m6 * V + m10 * W;
    }
    const lid = c.lid, ld = c.ld, T = s.T;
    for (let i = 0, n = lid.length, a = 0; i < n; i++, a += 7) {
      const x = ld[a], y = ld[a + 1], z = ld[a + 2], nx = ld[a + 3], ny = ld[a + 4], nz = ld[a + 5], w = ld[a + 6], u = 1 - w, h = y - y0, o = x < 0 ? 12 : 0, k = lid[i] * 3;
      const X = u * (F[3] + F[0] * x + F[1] * h + F[2] * z) + w * (T[o + 3] + T[o] * x + T[o + 1] * y + T[o + 2] * z);
      const Y = u * (F[7] + F[4] * x + F[5] * h + F[6] * z) + w * (T[o + 7] + T[o + 4] * x + T[o + 5] * y + T[o + 6] * z);
      const Z = u * (F[11] + F[8] * x + F[9] * h + F[10] * z) + w * (T[o + 11] + T[o + 8] * x + T[o + 9] * y + T[o + 10] * z);
      let U = u * (F[0] * nx + F[1] * ny + F[2] * nz) + w * (T[o] * nx + T[o + 1] * ny + T[o + 2] * nz);
      let V = u * (F[4] * nx + F[5] * ny + F[6] * nz) + w * (T[o + 4] * nx + T[o + 5] * ny + T[o + 6] * nz);
      let W = u * (F[8] * nx + F[9] * ny + F[10] * nz) + w * (T[o + 8] * nx + T[o + 9] * ny + T[o + 10] * nz);
      const l = 1 / Math.max(1e-4, Math.sqrt(U * U + V * V + W * W)); U *= l; V *= l; W *= l;
      P[k] = m0 * X + m4 * Y + m8 * Z + m12; P[k + 1] = m1 * X + m5 * Y + m9 * Z + m13; P[k + 2] = m2 * X + m6 * Y + m10 * Z + m14;
      Q[k] = m0 * U + m4 * V + m8 * W; Q[k + 1] = m1 * U + m5 * V + m9 * W; Q[k + 2] = m2 * U + m6 * V + m10 * W;
    }
    const G = s.G, sid = c.sid, sd = c.sd;
    if (!LP) for (let i = 0, n = sid.length, a = 0; i < n; i++, a += 9) {
      const q = sd[a] < 0 ? 2 : 0, g = G[q], h = G[q + 1], w = sd[a + 6], X = sd[a], Y = sd[a + 1] + w * g, Z = sd[a + 2] + w * h, k = sid[i] * 3;
      const wx = sd[a + 7], wy = sd[a + 8], t = (g * sd[a + 4] + h * sd[a + 5]) / (1 + wy * g), W = sd[a + 5];
      let U = sd[a + 3] - wx * t, V = sd[a + 4] - wy * t; const l = 1 / Math.sqrt(U * U + V * V + W * W); U *= l; V *= l;
      P[k] = m0 * X + m4 * Y + m8 * Z + m12; P[k + 1] = m1 * X + m5 * Y + m9 * Z + m13; P[k + 2] = m2 * X + m6 * Y + m10 * Z + m14;
      Q[k] = m0 * U + m4 * V + m8 * W * l; Q[k + 1] = m1 * U + m5 * V + m9 * W * l; Q[k + 2] = m2 * U + m6 * V + m10 * W * l;
    }
    p.geo.attributes.position.needsUpdate = true; p.geo.attributes.normal.needsUpdate = true;
    p.geo.setDrawRange(src.drawRange.start, src.drawRange.count);
    o.geometry = p.geo; if (o._wset && CBZ.woundRedraw) CBZ.woundRedraw(o);
    S.verts += id.length;
  }
  // a belt's holster, a badge, the hole a round made: carried along whole
  const _m2 = new THREE.Matrix4(), _q2 = new THREE.Quaternion(), _s2 = new THREE.Vector3();
  function carry(s, p) {
    if (p.y >= s.y1) return;
    onFlesh(p, null);
    const o = p.o, t = (p.y - s.y0) / (s.y1 - s.y0) * N;
    frameAt(s.F, t);
    const h = t <= 0 ? 0 : clamp(p.y, s.y0, s.y1) - s.y0, y = s.y0 + h;
    // chest frame -> chest frame: x' = R (x - (0, y, 0)) + place
    _M.set(_r[0], _r[1], _r[2], _r[3] - _r[1] * y, _r[4], _r[5], _r[6], _r[7] - _r[5] * y, _r[8], _r[9], _r[10], _r[11] - _r[9] * y, 0, 0, 0, 1);
    _m2.multiplyMatrices(_M, p.M);
    if (p.up) _m2.premultiply(_I.copy(p.up.M).invert());
    p.px = o.position.x; p.py = o.position.y; p.pz = o.position.z; p.q.copy(o.quaternion); p.moved = true;
    _m2.decompose(o.position, _q2, _s2); o.quaternion.copy(_q2); if (!o.matrixAutoUpdate) o.updateMatrix(); if (o._wset && CBZ.woundRedraw) CBZ.woundRedraw(o);
  }

  /* Where a place on the trunk of a man standing straight is on him as he is bent now, and
     a direction with it: both in the chest's frame, moved in place. */
  function place(ch, p, n) {
    const s = ch._sp;
    if (!s || !(s.k > 0.002) || p.y >= s.y1) return p;
    curve(s);
    frameAt(s.F, (p.y - s.y0) / (s.y1 - s.y0) * N);
    const h = Math.min(0, p.y - s.y0), x = p.x, z = p.z;
    p.set(_r[3] + _r[0] * x + _r[1] * h + _r[2] * z, _r[7] + _r[4] * x + _r[5] * h + _r[6] * z, _r[11] + _r[8] * x + _r[9] * h + _r[10] * z);
    if (n) n.set(_r[0] * n.x + _r[1] * n.y + _r[2] * n.z, _r[4] * n.x + _r[5] * n.y + _r[6] * n.z, _r[8] * n.x + _r[9] * n.y + _r[10] * n.z);
    return p;
  }

  function restore() {
    for (let i = 0; i < active.length; i++) if (active[i].bent) { const L = active[i].parts; for (let j = 0; j < L.length; j++) putBack(L[j]); }
  }
  const _near = [];
  let frame = 0;
  function draw() {
    frame++;
    S.drawn = S.verts = 0; S.active = active.length;
    if (!active.length) return;
    const t0 = performance.now(), cam = CBZ.camera, cp = cam && cam.position;
    _near.length = 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const s = active[i], g = s.ch.group;
      if (!g || !g.parent || s.k <= 0.002 || frame - s.at > 20) { straight(s); s.on = false; active[i] = active[active.length - 1]; active.pop(); continue; }
      const own = g.parent.isScene, e = g.matrixWorld.elements, x = own ? g.position.x : e[12], y = own ? g.position.y : e[13], z = own ? g.position.z : e[14];
      s.d2 = cp ? (x - cp.x) * (x - cp.x) + (y - cp.y) * (y - cp.y) + (z - cp.z) * (z - cp.z) : 0;
      if (g.visible === false || s.d2 > FAR2) { straight(s); continue; }
      _near.push(s);
    }
    if (_near.length > MOST) { _near.sort(byNear); for (let i = MOST; i < _near.length; i++) straight(_near[i]); _near.length = MOST; }
    for (let i = 0; i < _near.length; i++) {
      const s = _near[i];
      const moved = girdle(s);
      if (curve(s) < LEAST && !moved) { straight(s); continue; }
      thighs(s);
      if (!s.parts || (++s.seen & 15) === 0 || kidsOf(s.ch, s.ch.body) !== s.kids) look(s);
      if (!s.bent) { s.bent = true; s.ch._tierN = (s.ch._tierN | 0) + 1; }
      const L = s.parts;
      for (let j = 0; j < L.length; j++) if (L[j].mesh && L[j].o.visible !== false) bend(s, L[j]);
      for (let j = 0; j < L.length; j++) if (!L[j].mesh && L[j].o.visible !== false) carry(s, L[j]);
      S.drawn++;
    }
    S.ms += (performance.now() - t0 - S.ms) * 0.1;
  }
  const byNear = (a, b) => a.d2 - b.d2;

  CBZ.spine = { ask: ask, tick: tick, lock: lock, locks: locks, hip: hip, pelvis: pelvis, place: place, rec: rec, stats: () => Object.assign({}, S), restore: restore, draw: draw };
  // (the game's own frame starts at the first line, a paused one at the second)
  if (CBZ.onUpdate) CBZ.onUpdate(0.02, restore);
  if (CBZ.onAlways) { CBZ.onAlways(0.02, restore); CBZ.onAlways(95.65, draw); }
})();
