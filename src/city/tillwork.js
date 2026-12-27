/* CBZ.tillWork: A MONEY DRAWER, AND THE HANDS IN IT.

   A till's drawer, a teller's drawer: a steel front that slides out on its
   rails, five compartments of notes and four cups of coins behind it. The
   notes in it are the balance (as many as there are dollars, compartment by
   compartment); the coins are left, as they always are.

     CBZ.tillWork.show(rec, parent)        its body (rec: city/shops.js cityRegisters)
     CBZ.tillWork.hide(rec)
     CBZ.tillWork.sync(rec)                as many notes as the ledger says
     CBZ.tillWork.store(rec, actor)        the notes as a STORE (city/moneywork.js)
     CBZ.tillWork.spot(rec)                where money for you is put down on its counter
     CBZ.tillWork.hand(ped, rec, o) -> job | null
        the one whose drawer it is empties it on the counter in front of you,
        a compartment at a time, one hand after the other. o.broken(J) a
        reason to stop, o.done(dollars, cut), o.fear 0..1.6, o.max dollars
     CBZ.tillWork.grab(actor, rec, o) -> job | null
        hands that are not his: into a jacket, or the bag that lies open there

   rec: { x, y, z   the middle of the shut front, world
          outX, outZ  the way it slides (toward whoever works it)
          width, height, depth, underCounter
          left()    dollars in it;  take(want, n) dollars that really left, on handful n of this job
          src, srcName, bank, spotAt {x, y, z}? }                            */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const TW = CBZ.tillWork = CBZ.tillWork || {};
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const hash = function (a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const V3 = THREE.Vector3;
  const sfx = function (n, x, z, vol) {
    const P = CBZ.player && CBZ.player.pos;
    if (CBZ.sfx) try { CBZ.sfx(n, { dist: P ? Math.hypot(P.x - x, P.z - z) : 0, volume: vol == null ? 1 : vol }); } catch (e) {}
  };
  const SLOTS = 5, CAP = 20;
  const COLS = [2, 1, 3, 0, 4];                            // the last of these is cleaned out first: the far right, the far left, and so on in
  const slideOf = function (rec) { return rec.underCounter ? 0.30 : 0.255; };

  /* ============================================================
     THE BODY: two merged meshes per kind of drawer, shared by all of them,
     and one draw of notes while it is open.
     ============================================================ */
  const SHELL = new Map();
  function shell(rec) {
    const W = rec.width || 0.40, H = rec.height || 0.10, D = rec.depth || 0.34, key = W + "," + H + "," + D;
    let s = SHELL.get(key);
    if (s || !CBZ.storeFixtureKit) return s || null;
    const bake = function (draw) {
      const k = CBZ.storeFixtureKit.create();
      k.frame(0, 0, 0, 0); draw(k);
      return k.build(new THREE.Group()).map(function (m) { m.geometry._shared = true; return [m.geometry, m.material]; });
    };
    const td = D - 0.03, tw = W - 0.024, th = H - 0.018, fl = -th / 2 + 0.007, zc = -td / 2, coin = Math.min(0.105, td * 0.34), bill = td - coin - 0.016, slot = (tw - 0.020) / SLOTS;
    s = { floor: fl, slot: slot, x0: -(tw - 0.020) / 2 + slot / 2, z: -coin - bill / 2 - 0.004, top: th / 2 };
    s.front = bake(function (k) {
      const fz = 0.008;
      k.box(0, 0, fz, W - 0.006, H - 0.008, 0.016, 0x272b31, "gloss");
      k.box(0, -H * 0.24, fz + 0.007, W - 0.022, 0.010, 0.006, 0x090a0c, "gloss");
      k.box(-W * 0.26, H * 0.22, fz + 0.008, 0.095, 0.005, 0.004, 0x090a0c, "gloss");
      k.box(0, -H * 0.22, fz + 0.012, 0.115, 0.012, 0.012, 0xc5cbd2, "metal");
      k.cyl(W * 0.28, H * 0.14, fz + 0.009, 0.013, 0.013, 0.008, 0xc5cbd2, "metal", Math.PI / 2, 0, 0, 12);
      k.cyl(W * 0.28, H * 0.14, fz + 0.010, 0.0085, 0.0085, 0.010, 0xc5a24a, "metal", Math.PI / 2, 0, 0, 10);
      k.box(W * 0.28, H * 0.14, fz + 0.0155, 0.0025, 0.010, 0.001, 0x090a0c, "metal");
    });
    s.tray = bake(function (k) {
      const ST = 0x1f2328, TR = 0x15171b, DV = 0x20232a;
      k.box(0, -th / 2 + 0.002, zc, tw + 0.008, 0.010, td, ST);
      for (const sx of [-1, 1]) k.box(sx * tw / 2, 0, zc, 0.009, th, td, ST);
      k.box(0, 0, -td + 0.005, tw, th, 0.010, TR);
      k.box(0, fl, zc, tw - 0.014, 0.006, td - 0.014, TR);
      k.box(0, -th * 0.08, -coin, tw - 0.016, th * 0.78, 0.008, DV);
      for (let i = 1; i < SLOTS; i++) k.box(-(tw - 0.020) / 2 + i * slot, -th * 0.06, s.z, 0.006, th * 0.80, bill, DV);
      const cup = (tw - 0.020) / 4;
      for (let i = 1; i < 4; i++) k.box(-(tw - 0.020) / 2 + i * cup, -th * 0.12, -coin / 2, 0.006, th * 0.68, coin - 0.008, DV);
      const C = [[0.012, 0xd2d6dc], [0.009, 0xd2d6dc], [0.0105, 0xc9cdd2], [0.0095, 0xb86e3d]];
      for (let i = 0; i < 4; i++) {
        const cx = -(tw - 0.020) / 2 + (i + 0.5) * cup;
        for (let j = 0; j < 7; j++) {                       // heaps, and a few on their backs beside them
          const a = hash(i * 7 + j, 2) * 6.28, r = (j < 3 ? 0.006 : 0.026) * hash(j, i + 4), h = j < 3 ? 0.006 + 0.018 * hash(j, i) : 0.0016;
          k.cyl(cx + Math.cos(a) * r, fl + 0.003 + h / 2, -coin / 2 + Math.sin(a) * r * 1.2, C[i][0], C[i][0], h, C[i][1], "metal", j < 3 ? 0 : 0.12, 0, 0, 10);
        }
      }
      for (let i = 0; i < SLOTS; i++) {                     // the sprung arm over each compartment, up on its hinge
        const x = s.x0 + i * slot;
        k.box(x, 0.016, -td + 0.034, 0.005, 0.0035, 0.085, 0xb9bec5, "metal", 1.05);
        k.cyl(x, 0.050, -td + 0.055, 0.0045, 0.0045, slot * 0.4, 0xd2d6dc, "metal", 0, 0, Math.PI / 2, 8);
      }
    });
    SHELL.set(key, s);
    return s;
  }
  const LIVE = [], SPARE = [];
  TW.show = function (rec, parent) {
    const s = shell(rec);
    if (!s || !parent || rec.mesh) return rec.mesh || null;
    const root = new THREE.Group(), slider = new THREE.Group(), tray = new THREE.Group();
    root.name = "cash-register-drawer"; root.userData.transient = true; root.userData.dynamic = true;
    root.position.set(rec.x, rec.y, rec.z); root.rotation.y = Math.atan2(rec.outX, rec.outZ);
    root.add(slider); slider.add(tray); tray.visible = false;
    for (const q of s.front) slider.add(new THREE.Mesh(q[0], q[1]));
    for (const q of s.tray) { const m = new THREE.Mesh(q[0], q[1]); m.receiveShadow = true; tray.add(m); }
    parent.add(root); root.updateMatrixWorld(true);
    rec.mesh = root; rec.slider = slider; rec.tray = tray; rec.notes = null; rec.shell = s; rec.vel = rec.vel || 0; rec.slide = rec.slide || 0;
    LIVE.push(rec);
    TW.sync(rec);
    return root;
  };
  TW.hide = function (rec) {
    if (!rec || !rec.mesh) return;
    if (rec.notes) { rec.tray.remove(rec.notes); SPARE.push(rec.notes); }
    if (rec.mesh.parent) rec.mesh.parent.remove(rec.mesh);
    rec.mesh = rec.slider = rec.tray = rec.notes = null;
    const i = LIVE.indexOf(rec); if (i >= 0) LIVE.splice(i, 1);
  };

  /* WHAT IS IN IT. A handful is worth the same all through one job; how many
     there are is what is left. A bank's come strapped, a hundred notes to the
     strap; a till's, and the odd money on top, are loose. */
  function unitFor(n, bank) {
    if (bank && n >= 4000) { for (const u of [2000, 5000, 10000]) if (n <= u * 15) return u; }
    else for (const u of [20, 50, 100, 200, 500, 1000]) if (n <= u * 15) return u;
    return Math.ceil(n / 15000) * 1000;
  }
  const count = function (rec, left) { return Math.min(CAP, Math.ceil(left / (rec.unit || 100))); };
  const NOTE = [0, 2, 1, 1, 1], STRAP = { 2000: 1, 5000: 2, 10000: 0 };      // by compartment: hundreds, fifties, and twenties
  const odd = function (rec, j) { const left = rec.left() | 0; return j >= Math.floor(left / rec.unit); };        // not a full one
  const noteAt = function (rec, j) { return STRAP[rec.unit] != null && !odd(rec, j) ? STRAP[rec.unit] : 3 + NOTE[SLOTS - 1 - COLS[Math.min(SLOTS - 1, Math.floor(j / rec.deep))]]; };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3(1, 1, 1), _t = new V3(), _u = new V3();
  function local(rec, j, out) {
    const s = rec.shell, g = Math.min(SLOTS - 1, Math.floor(j / rec.deep)), c = COLS[g], l = j - g * rec.deep;
    return out.compose(_p.set(s.x0 + c * s.slot + (hash(j, 3) - 0.5) * 0.004, s.floor + 0.003 + l * CBZ.BILL.thick(STRAP[rec.unit] != null ? 0 : 3), s.z + (hash(j, 5) - 0.5) * 0.010), _q.setFromEuler(_e.set(0, (hash(j, 7) - 0.5) * 0.07, 0)), _s.set(1, 1, 1));
  }
  TW.sync = function (rec) {
    if (!rec.mesh) return;
    const left = rec.left() | 0, open = rec.slide > 0.015;
    if (!rec.job && (rec._was == null || left > rec._was || !rec.unit)) { rec.unit = unitFor(Math.max(1, left), rec.bank); rec.deep = Math.max(1, Math.ceil(count(rec, left) / SLOTS)); }
    rec._was = left;
    rec.slider.position.z = rec.slide * slideOf(rec); rec.tray.visible = open;
    if (!open || !CBZ.moneyBundles) return;
    let m = rec.notes;
    if (!m) { m = rec.notes = SPARE.pop() || CBZ.moneyBundles(CAP); m.name = "till-notes"; m.receiveShadow = true; m.frustumCulled = false; rec.tray.add(m); rec._n = -1; }
    const n = count(rec, left);
    if (n === rec._n && rec._d === rec.deep) return;
    rec._n = n; rec._d = rec.deep;
    for (let j = 0; j < n; j++) { m.setMatrixAt(j, local(rec, j, _m)); m.setNote(j, noteAt(rec, j)); }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
  };
  TW.tick = function (dt) {                                 // the spring behind it
    const step = Math.min(0.05, dt || 0.016);
    for (let i = LIVE.length - 1; i >= 0; i--) {
      const r = LIVE[i], to = r.open ? 1 : 0;
      if (r.drawn) { TW.sync(r); continue; }                // (a hand has it)
      if (Math.abs(r.slide - to) < 0.001 && Math.abs(r.vel) < 0.01) { if (r.open && (r._look = (r._look || 0) - dt) <= 0) { r._look = 0.25; TW.sync(r); } continue; }
      r.vel += ((to - r.slide) * (r.open ? 95 : 70) - r.vel * (r.open ? 11.5 : 13)) * step;
      r.slide += r.vel * step;
      if (r.slide < 0) { r.slide = 0; r.vel = 0; }
      if (r.slide > 1.09) { r.slide = 1.09; r.vel *= -0.25; }
      if (Math.abs(r.slide - to) < 0.002 && Math.abs(r.vel) < 0.02) { r.slide = to; r.vel = 0; }
      TW.sync(r);
    }
  };

  /* ---- the notes in it, for a pair of hands ---- */
  TW.store = function (rec, actor) {
    const pos = !actor || actor.isPlayer || actor === CBZ.player ? CBZ.player.pos : actor.pos, C = TW.counter(rec);
    TW.sync(rec);
    const near = (pos.x - rec.x) * rec.outX + (pos.z - rec.z) * rec.outZ >= 0 ? 1 : -1;     // his side of it, or over the counter
    const sl = slideOf(rec), s = rec.shell || shell(rec), z = sl + s.z;
    let nth = 0;
    return {
      x: rec.x + rec.outX * z, y: rec.y + s.floor + 0.01, z: rec.z + rec.outZ * z, fx: -rec.outX * near, fz: -rec.outZ * near,
      edge: near > 0 ? -s.z + 0.02 : z + C.front, low: 0, one: true, stand: true, src: rec.src, name: rec.srcName, rec: rec,
      n: function () { return count(rec, rec.left() | 0); }, unit: function () { return rec.unit; },
      note: function () { return noteAt(rec, Math.max(0, count(rec, rec.left() | 0) - 1)); },
      block: function (left) { if (left === count(rec, rec.left() | 0) && STRAP[rec.unit] != null && odd(rec, left - 1)) return 1; const over = left - (SLOTS - 1) * rec.deep; return Math.min(3, over > 0 ? over : (left - 1) % rec.deep + 1); },
      slot: function (j, out) {
        local(rec, j, out);
        if (rec.slider) { rec.mesh.updateMatrix(); rec.slider.updateMatrix(); return out.premultiply(rec.slider.matrix).premultiply(rec.mesh.matrix); }
        return out.premultiply(_m.makeRotationY(Math.atan2(rec.outX, rec.outZ)).setPosition(rec.x + rec.outX * sl, rec.y, rec.z + rec.outZ * sl));
      },
      take: function (k) {
        const left = rec.left() | 0, n = count(rec, left), d = k >= n ? left : Math.min(left, left - (n - k) * rec.unit), got = d > 0 ? rec.take(d, ++nth) | 0 : 0;
        TW.sync(rec);
        return got;
      },
      mark: function (bag, d) { if (CBZ.cityStickup && CBZ.cityStickup.bagged) CBZ.cityStickup.bagged(bag, d, !!rec.bank); },
      purse: function (d) { if (CBZ.cityStickup && CBZ.cityStickup.pocketed) CBZ.cityStickup.pocketed(d, !!rec.bank); },
      ok: function () { return !!rec.open; },
    };
  };

  /* ---- the counter it is in ---- */
  const _near = [], _ray = new THREE.Raycaster();
  // front: from the drawer's shut face to the customer's edge; top: its top
  TW.counter = function (rec) {
    if (rec._ctr) return rec._ctr;
    const x = rec.x - rec.outX * 0.12, z = rec.z - rec.outZ * 0.12, L = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 0.3, _near) || _near : CBZ.colliders || [];
    let best = null;
    for (const c of L) {
      if (!c || c.y1 == null || x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      if (c.y1 < rec.y - 0.35 || c.y1 > rec.y + 0.65 || c.y0 > rec.y) continue;
      if (!best || c.y1 > best.y1) best = c;
    }
    _near.length = 0;
    let front = 0.55, top = rec.y + (rec.underCounter ? 0.12 : -0.04);
    if (best) {
      top = best.y1; const ox = -rec.outX, oz = -rec.outZ;
      front = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? best.maxX - rec.x : rec.x - best.minX) : (oz > 0 ? best.maxZ - rec.z : rec.z - best.minZ);
      front = clamp(front, 0.2, 1.4);
    }
    return rec._ctr = { front: front, top: top };
  };
  // a clear place on the customer's side of it, as near the drawer as there is one
  TW.spot = function (rec) {
    if (rec.spotAt) return rec.spotAt;
    const C = TW.counter(rec), fx = -rec.outX, fz = -rec.outZ, rx = -fz, rz = fx, f = C.front - 0.17;
    const host = rec.lot && rec.lot.building && rec.lot.building.group, W = (rec.width || 0.4) / 2;
    let best = null, bs = 1e9;
    for (const l of [W + 0.24, -W - 0.24, W + 0.42, -W - 0.42, 0, W + 0.62, -W - 0.62]) {
      const x = rec.x + fx * f + rx * l, z = rec.z + fz * f + rz * l;
      let y = C.top;
      if (host && host.isObject3D) {
        for (const q of [[0, 0], [0.09, 0.05], [-0.09, -0.05]]) {
          _ray.set(_p.set(x + rx * q[0] + fx * q[1], C.top + 0.5, z + rz * q[0] + fz * q[1]), _t.set(0, -1, 0)); _ray.far = 0.75;
          const h = _ray.intersectObject(host, true)[0];
          if (h) y = Math.max(y, h.point.y);
        }
      }
      const s = Math.max(0, y - C.top - 0.03) * 6 + Math.abs(l);
      if (s < bs) { bs = s; best = { x: x, y: y, z: z }; }
    }
    return rec.spotAt = { x: best.x, y: best.y + 0.002, z: best.z };
  };
  // money lying on it is taken from the customer's side, or from his
  function surface(rec) { const T = TW.spot(rec), in_ = (rec.x - T.x) * rec.outX + (rec.z - T.z) * rec.outZ; return { x: rec.outX, z: rec.outZ, front: Math.max(0.05, TW.counter(rec).front - in_), back: in_ + 0.03 }; }

  /* ============================================================
     HIS OWN HANDS IN IT
     ============================================================ */
  const REACH = 0.28, SHUT = 0.07, CARRY = 0.29, LET = 0.08;
  function Arm(J, side, S) {                                // one of the two: a mover of its own
    this.J = J; this.S = S; this.side = side; this.h = side > 0 ? J.r : J.l; this.ph = "wait"; this.u = 0;
    this.k = 0; this.dollars = 0; this.note = 1; this.seen = true;
    this.mat = [0, 1, 2].map(function () { return new THREE.Matrix4(); }); this.src = [0, 1, 2].map(function () { return new THREE.Matrix4(); });
    this.C = new V3(); this.from = new V3(); this.slot = new V3();
  }
  TW.hand = function (ped, rec, o) {
    o = o || {};
    const V = CBZ.verbs, MW = CBZ.moneyWork, B = CBZ.cashBags;
    if (!V || !V.work || !MW || !MW.movers || !rec || rec.job || !ped || !ped.char || !ped.char.parts || !CBZ.moneyBundles || !B || !B.canSpawn || !B.canSpawn()) return null;
    if (!rec.mesh) TW.show(rec, MW.root());
    if (!rec.mesh) return null;
    rec.open && TW.sync(rec);
    const S = TW.store(rec, { pos: { x: rec.x + rec.outX, z: rec.z + rec.outZ } }), T = TW.spot(rec), fx = -rec.outX, fz = -rec.outZ, rx = -fz, rz = fx;
    const id = ped.sid != null ? ped.sid : ped.slice != null ? ped.slice * 91 + 7 : 3, pace = (o.pace || 1) * (0.92 + 0.26 * hash(id, 4)), fear = o.fear == null ? 1 : o.fear;
    const lat = clamp((T.x - rec.x) * rx + (T.z - rec.z) * rz, -0.28, 0.28) * 0.5, sl = slideOf(rec);
    const top = T.y, back = Math.min(0.02, TW.counter(rec).front), look = new V3(rec.x, rec.y, rec.z), face = new V3();
    const slip = hash(id, 11) < 0.62 ? 1 + Math.floor(hash(id, 12) * 3) : -1;       // (which handful he fumbles, if he does)
    let ph = rec.open && rec.slide > 0.9 ? 2 : 0, u = 0, trip = 0, total = 0, drawn = 0, heap = null, reserved = 0, arms = null;
    const gunman = function () { const P = CBZ.player && CBZ.player.pos; if (P) face.set(P.x, (P.y || 0) + 1.35, P.z); return face; };
    const shake = function (h, k) { const t = J.t * 57 + (h.side === "l" ? 2 : 0), a = 0.0045 * (0.4 + fear) * k; h.p.x += Math.sin(t) * a; h.p.y += Math.sin(t * 1.31 + 1) * a; h.p.z += Math.sin(t * 0.83 + 2) * a; };
    const up = function (h, s, P, y) { h.to(P.x + fx * 0.16 + rx * s * 0.30, y, P.z + fz * 0.16 + rz * s * 0.30, -fx, 0.1, -fz, rx * s * 0.15, 1, rz * s * 0.15, "open"); };
    // over the edge of the counter, not through it
    const way = function (A, e) {
      const s = A.slot, x1 = T.x - fx * 0.16 + rx * A.side * 0.05, z1 = T.z - fz * 0.16 + rz * A.side * 0.05, y1 = top + 0.035;
      const mx = rec.x + rec.outX * (back + 0.10) + rx * (lat + A.side * 0.14), mz = rec.z + rec.outZ * (back + 0.10) + rz * (lat + A.side * 0.14), my = Math.max(top, s.y) + 0.13;
      const a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e;
      A.C.set(s.x * a + (2 * mx - (s.x + x1) / 2) * b + x1 * c, s.y * a + (2 * my - (s.y + y1) / 2) * b + y1 * c, s.z * a + (2 * mz - (s.z + z1) / 2) * b + z1 * c);
    };
    const hold = function (A, pose, lift) {
      const n = A.C;
      A.h.rate = 48;
      A.h.to(n.x - fx * 0.055 + rx * A.side * 0.012, n.y + 0.022 + (lift || 0), n.z - fz * 0.055 + rz * A.side * 0.012, rx * A.side * 0.5 - fx * 0.25, 0.85, rz * A.side * 0.5 - fz * 0.25, fx - rx * A.side * 0.22, -0.42, fz - rz * A.side * 0.22, pose);
      shake(A.h, 1);
    };
    const wads = function (A) {
      for (let i = 0; i < A.k; i++) A.mat[i].compose(_p.set(A.C.x + rx * (hash(i, trip) - 0.5) * 0.006, A.C.y + i * CBZ.BILL.thick(A.note), A.C.z + rz * (hash(i, trip) - 0.5) * 0.006), _q.setFromEuler(_e.set(0, Math.atan2(fx, fz) + (hash(i, A.side + 4) - 0.5) * 0.18, 0)), _s.set(1, 1, 1));
    };
    const next = function (A) {
      const n = S.n() - reserved, most = o.max > 0 ? Math.ceil((o.max - drawn) / rec.unit) - reserved : n;
      if (n <= 0 || most <= 0) { A.ph = "done"; return; }
      A.k0 = Math.min(most, Math.max(1, S.block(n))); reserved += A.k0; A.slot.set(0, 0, 0);
      for (let i = 0; i < A.k0; i++) { S.slot(n - A.k0 + i, A.src[i]); _p.setFromMatrixPosition(A.src[i]); A.slot.add(_p); }
      A.slot.multiplyScalar(1 / A.k0); A.note = noteAt(rec, n - 1); A.from.copy(A.fresh ? A.C : A.h.q); A.fresh = false; A.ph = "reach"; A.u = 0;
    };
    const land = function (A) {
      let d = A.dollars, k = A.k; const mats = A.mat.slice(0, k); A.dollars = 0; A.k = 0; trip++; total += d;
      if (trip === slip && (k > 1 ? d > rec.unit : heap)) {   // one of them goes off the edge
        const m = mats[k - 1], one = k > 1 ? rec.unit : d; d -= one; k--;
        const x = T.x + fx * 0.36 + rx * A.side * 0.1, z = T.z + fz * 0.36 + rz * A.side * 0.1, r = MW.spill(x, T.y, z, one, { mats: [m], unit: rec.unit, note: A.note, src: rec.src, srcName: rec.srcName, by: "player" });
        if (r) S.mark(r, one);
        sfx("thud", x, z, 0.4);
      }
      const r = d > 0 && MW.spill(T.x, T.y, T.z, d, { on: surface(rec), mats: mats.slice(0, k), unit: rec.unit, note: A.note, src: rec.src, srcName: rec.srcName, by: "player" });
      if (r) { S.mark(r, d); heap = r; }
      if (J.near && hash(trip, id) < 0.5) MW.notes(T.x, T.y + 0.05, T.z, 1 + Math.round(hash(trip, id + 3) * 2), { spread: 0.8, up: 0.5, vx: fx * 0.7, vz: fz * 0.7, note: A.note % 3, floorY: hash(trip, 6) < 0.5 ? T.y : undefined });
    };
    const J = V.work(ped, {
      key: "till", calm: true, broken: o.broken,
      at: { x: rec.x + rec.outX * (sl + 0.25) + rx * lat, z: rec.z + rec.outZ * (sl + 0.25) + rz * lat, yaw: Math.atan2(fx, fz), speed: 1.9 },
      tick: function (J, dt) {
        const b = J.body, P = J.B.pos, fl = P.y || 0;
        b.look = look; b.leanMax = 0.95; b.arms = 0.92; b.lean = 0.10; b.twist = lat * 0.5;
        if (!rec.mesh) return true;
        if (ph === 0) {                                      // his hands come down, slowly, and his eyes stay on you
          const e = smooth(J.t / 0.55);
          look.copy(gunman());
          up(J.l, -1, P, fl + lerp(1.52, 1.22, e)); up(J.r, 1, P, fl + lerp(1.52, 1.22, e)); shake(J.l, 1.3); shake(J.r, 1.3);
          if (J.there && J.t > 0.5 * pace) { ph = 1; u = 0; }
          return false;
        }
        if (ph === 1) {                                      // the drawer: pulled, or sprung with a key
          u += dt / ((rec.underCounter ? 0.62 : 0.42) * pace);
          look.set(rec.x, rec.y, rec.z);
          up(J.l, -1, P, fl + 1.16);
          if (rec.underCounter) {
            const s = smooth((u - 0.42) / 0.55) * sl;
            if (u > 0.42 && !rec.drawn) { rec.drawn = true; rec.open = true; if (o.opened) o.opened(); sfx("click", rec.x, rec.z); }
            if (rec.drawn) { rec.slide = s / sl; rec.vel = 0; }
            J.r.to(rec.x + rec.outX * (0.03 + s), rec.y - 0.012, rec.z + rec.outZ * (0.03 + s), rec.outX * 0.3, 0.9, rec.outZ * 0.3, fx, -0.35, fz, "card");
          } else {
            J.r.to(rec.x + fx * 0.10 + rx * 0.08, rec.y + 0.13, rec.z + fz * 0.10 + rz * 0.08, -fx, 0.7, -fz, fx, -0.5, fz, "point");
            if (u > 0.75 && !rec.open) { if (o.open) o.open(); rec.open = true; rec.vel = 7.2; sfx("click", rec.x, rec.z); }
          }
          shake(J.r, 1);
          if (u >= 1 && (rec.slide > 0.9 || u > 2.5)) { rec.drawn = false; ph = 2; }
          return false;
        }
        if (ph === 2) {
          if (!arms) {
            TW.sync(rec); rec.job = J;
            arms = [new Arm(J, 1, S), new Arm(J, -1, S)];
            for (const A of arms) { A.C.copy(A.h.w > 0.1 ? A.h.q : _p.set(P.x + fx * 0.25 + rx * A.side * 0.2, fl + 1.1, P.z + fz * 0.25 + rz * A.side * 0.2)); A.fresh = true; MW.movers.push(A); }
            arms[1].wait = 0.5 * (REACH + SHUT + CARRY + LET);
          }
          let busy = false;
          for (const A of arms) {
            A.seen = J.near;
            if (A.ph === "wait") { if (A.wait > 0) { A.wait -= dt / pace; busy = true; up(A.h, A.side, P, fl + 1.12); continue; } next(A); }
            if (A.ph === "done") { up(A.h, A.side, P, fl + 1.2); shake(A.h, 1); continue; }
            busy = true;
            A.u += dt / ((A.ph === "reach" ? REACH : A.ph === "shut" ? SHUT : A.ph === "carry" ? CARRY : LET) * pace);
            const e = smooth(A.u);
            if (A.ph === "reach") {
              A.C.set(lerp(A.from.x, A.slot.x, e), lerp(A.from.y, A.slot.y, e) + 0.07 * Math.sin(Math.PI * e), lerp(A.from.z, A.slot.z, e));
              hold(A, "scoop", 0.012 * (1 - e));
              look.lerp(trip % 3 === 2 && A.u < 0.6 ? gunman() : A.slot, 0.35);
              if (A.u >= 1) { const d = S.take(A.k0) | 0; reserved -= A.k0; drawn += d; A.dollars = d; A.k = d > 0 ? A.k0 : 0; A.C.copy(A.slot); A.ph = "shut"; A.u = 0; sfx("paper", rec.x, rec.z, 0.7); }
            } else if (A.ph === "shut") {
              hold(A, "clasp"); for (let i = 0; i < A.k; i++) A.mat[i].copy(A.src[i]);
              if (A.u >= 1) { if (A.k) { A.ph = "carry"; A.u = 0; } else next(A); }
            } else if (A.ph === "carry") {
              way(A, e); hold(A, "clasp"); wads(A);
              look.lerp(T, 0.25);
              if (A.u >= 1) { land(A); A.ph = "let"; A.u = 0; sfx("paper", T.x, T.z); }
            } else if (A.ph === "let") {
              way(A, 1); hold(A, "scoop", 0.02 * e);
              if (A.u >= 1) next(A);
            }
          }
          if (!busy) { ph = 3; u = 0; }
          return false;
        }
        // empty: he shows you
        u += dt / (0.75 * pace); look.copy(gunman());
        const e = smooth(u * 1.6);
        up(J.l, -1, P, fl + lerp(1.2, 1.5, e)); up(J.r, 1, P, fl + lerp(1.2, 1.5, e)); shake(J.l, 1.4); shake(J.r, 1.4);
        return u >= 1;
      },
      end: function (J, cut) {
        rec.job = null; rec.drawn = false;
        if (arms) for (const A of arms) {
          const i = MW.movers.indexOf(A); if (i >= 0) MW.movers.splice(i, 1);
          if (A.dollars > 0) { const d = A.dollars; A.dollars = 0; const r = MW.spill(A.C.x, A.C.y, A.C.z, d, { mats: A.mat.slice(0, A.k), unit: rec.unit, note: A.note, src: rec.src, srcName: rec.srcName, by: "player" }); A.k = 0; total += d; if (r) S.mark(r, d); }
        }
        TW.sync(rec);
        if (o.done) o.done(total, cut, heap);
      },
    });
    if (J) rec.job = J;
    return J;
  };

  /* Somebody else's hands in it. */
  TW.grab = function (actor, rec, o) {
    const MW = CBZ.moneyWork;
    if (!MW || !MW.empty || !rec || rec.job || !rec.mesh || !rec.open) return null;
    const J = MW.empty(actor, TW.store(rec, actor), Object.assign({}, o, { done: function (bag, cut, M) { rec.job = null; TW.sync(rec); if (o && o.done) o.done(bag, cut, M); else if (bag && !cut && !bag.dead) MW.haul(actor, bag); } }));
    if (J) rec.job = J;
    return J;
  };

  if (CBZ.onUpdate) CBZ.onUpdate(38.56, function (dt) { if (LIVE.length) TW.tick(dt); });
})();
