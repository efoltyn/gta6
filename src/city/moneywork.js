/* CBZ.moneyWork: MONEY, IN SOMEBODY'S HANDS.

   Every place that has money in it is a STORE: a tray in a strongroom, a
   safe's shelf, a pile on a counter, the back of a truck, a rack of your own.
   This file is the body that empties one into a bag, an armful at a time, and
   the few hundred loose bundles that are between the two. Whoever owns a store
   owns its ledger: money leaves it when the hands close (store.take), is in the
   hands (moneyWork.held), and is in the bag when the hands open (cashBags.put).
   A man who is stopped half way drops what he holds, and it lies there, worth
   what it was.

     CBZ.moneyWork.load(actor, store, opts) -> job | null
     CBZ.moneyWork.zip(actor, bag, done)       press it down, close it
     CBZ.moneyWork.gather(actor, pile)         loose money off the floor
     CBZ.moneyWork.pocket(actor, store)        a pocketful of it, by hand
     CBZ.moneyWork.empty(actor, store)         whichever of those it is worth
     CBZ.moneyWork.lay(store, dollars, o)      his own, out of his jacket onto a shelf
     CBZ.moneyWork.thing(mesh, K, out, o)      one thing, between that jacket and its place
     CBZ.moneyWork.shelve(bag, K, o)           a full bag off him onto a rack
     CBZ.moneyWork.offShelf(rec, K, o)         and off it, onto him
     CBZ.moneyWork.spill(x, y, z, dollars, o)  a heap of loose bundles there (a real one)
     CBZ.moneyWork.notes(x, y, z, n, o)        loose notes in the air (paper, not money)
     CBZ.moneyWork.held(actor?)                dollars between a store and a bag now
     CBZ.moneyWork.setDown(actor, bag, K, o)   off him and into a place that is no floor
     CBZ.moneyWork.stow(actor, bag, K)         into a car (K from cashBags.berth), lid and all
     CBZ.moneyWork.unboot(actor, bag, car, o)  out of it again, over the sill
     CBZ.moneyWork.intoHold(actor, bag, hold)  into a van
     CBZ.moneyWork.lid(actor, car, up)         a hand on a trunk lid, up or down

   A STORE: { x, y, z     the middle of its money, the board it lies on, world
              fx, fz      the way a man at it faces
              edge        from there to its front edge, m
              low         clear height under that edge (a bag goes under it), or 0
              n()         bundles in it;  unit()  dollars in a full one;  note()
              slot(j, m)  bundle j as a world matrix
              block(n, want)  how many go in one armful (optional)
              take(k)     k bundles off the end -> dollars that really left
              give(d)     d dollars laid at the end of it (one that is added to)
              landed(d)   d dollars came to rest in a bag;  mark(bag, d)  this bag holds them
              purse(d)    d dollars went into the player's jacket
              stand       he does not go down on a knee for it, low as it is
              ok()        still there }                                        */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const MW = CBZ.moneyWork = CBZ.moneyWork || {};
  const g = CBZ.game || (CBZ.game = {});
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const V3 = THREE.Vector3;
  const hash = function (a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const sfx = function (n, x, z, vol) {
    if (!CBZ.sfx) return;
    const P = CBZ.player && CBZ.player.pos;
    try { CBZ.sfx(n, { dist: P ? Math.hypot(P.x - x, P.z - z) : 0, volume: vol == null ? 1 : vol }); } catch (e) {}
  };
  const bags = function () { return CBZ.cashBags; };
  const root = function () { const B = bags(); return (B && B.root && B.root()) || CBZ.scene; };
  MW.root = root;
  const UNIT = 2000;                                      // a strap of twenties: what a bag is counted in when nobody says

  const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
  const _p = new V3(), _s = new V3(1, 1, 1), _t = new V3(), _u = new V3();

  /* ============================================================
     THE BUNDLES THAT ARE IN NO STORE: in open bags, in hands, in the air.
     One draw for all of them.
     ============================================================ */
  const CAP = 420;
  let pool = null, n = 0;
  const open = [];                                        // bags whose mouth is open
  const air = [];                                         // on their way from a hand into a bag
  const movers = [];
  function ensurePool() {
    const r = root();
    if (!CBZ.moneyBundles || !r) return null;
    if (!pool) { pool = CBZ.moneyBundles(CAP); pool.name = "money-in-hand"; pool.frustumCulled = false; pool.castShadow = true; pool.receiveShadow = true; }
    if (pool.parent !== r) r.add(pool);
    return pool;
  }
  function put(m, note) { if (n < CAP) { pool.setMatrixAt(n, m); pool.setNote(n, note); n++; } }
  function bagCount(bag) { return Math.ceil((bag.amount || 0) / (bag.unit || UNIT)); }
  function heapOf(bag, i, total, out) {
    CBZ.moneyBagSlot(bags().fill(bag), i, total, out, bag.make);
    return out.premultiply(bag.mesh.matrix);
  }
  function draw() {
    n = 0;
    if (!open.length && !air.length && !movers.length) { if (pool) pool.visible = false; return; }
    if (!ensurePool()) return;
    const cam = CBZ.camera && CBZ.camera.position;
    for (let b = open.length - 1; b >= 0; b--) {
      const bag = open[b];
      if (bag.dead || !bag.open || !bag.mesh) { open.splice(b, 1); continue; }
      if (!bag.mesh.visible || cam && Math.abs(cam.x - bag.x) + Math.abs(cam.z - bag.z) > 60) continue;
      const total = bagCount(bag), last = total - (bag._air || 0);
      bag.mesh.updateMatrix();
      for (let i = Math.max(0, total - 27); i < last; i++) put(heapOf(bag, i, total, _m), bag.note == null ? 1 : bag.note);
    }
    for (let i = 0; i < air.length; i++) { const a = air[i]; if (a.t >= 0) put(a.m, a.note); }
    for (let i = 0; i < movers.length; i++) { const M = movers[i]; if (M.k > 0 && M.seen) for (let j = 0; j < M.k; j++) put(M.mat[j], M.note); }
    pool.count = n; pool.visible = n > 0;
    pool.instanceMatrix.needsUpdate = true;
  }
  /* from a hand into its place in a bag: over the lip, a tumble, and it lies */
  function fall(bag, i, from, note, wait) {
    const a = { bag: bag, i: i, note: note, t: -(wait || 0), d: 0.15 + 0.07 * hash(i, 3), m: new THREE.Matrix4().copy(from), p: new V3(), q: new THREE.Quaternion(), spin: (hash(i, 9) - 0.5) * 2.4 };
    from.decompose(a.p, a.q, _s); _s.set(1, 1, 1);
    air.push(a); bag._air = (bag._air || 0) + 1;
  }
  function stepAir(dt) {
    for (let k = 0; k < air.length; k++) {
      const a = air[k], bag = a.bag;
      a.t += dt;
      if (a.t < 0) continue;
      const u = Math.min(1, a.t / a.d);
      if (bag.dead || !bag.mesh || u >= 1) {
        if (bag._air > 0) bag._air--;
        if (!bag.dead) { jolt(bag, -0.12); if (k % 3 === 0) sfx("paper", bag.x, bag.z, 0.5); }
        air.splice(k--, 1); continue;
      }
      bag.mesh.updateMatrix();
      heapOf(bag, a.i, bagCount(bag), _m).decompose(_t, _q, _u);
      _p.set(lerp(a.p.x, _t.x, u), lerp(a.p.y, _t.y, u * u), lerp(a.p.z, _t.z, u));
      _q2.copy(a.q).slerp(_q, u * u);
      _q.setFromEuler(_e.set(a.spin * u * (1 - u), 0, a.spin * 0.6 * u * (1 - u)));
      a.m.compose(_p, _q2.multiply(_q), _s.set(1, 1, 1));
    }
  }
  /* canvas gives when something lands in it, or when it is thrown down */
  const soft = [];
  MW.jolt = jolt;
  function jolt(bag, v) { bag._sv = (bag._sv || 0) + v; if (soft.indexOf(bag) < 0) soft.push(bag); }
  function stepSoft(dt) {
    for (let i = soft.length - 1; i >= 0; i--) {
      const b = soft[i], x = b._sx || 0, v = b._sv || 0, m = b.mesh;
      if (b.dead || !m || b.carried) { b._sx = b._sv = 0; soft.splice(i, 1); continue; }
      const nv = v + (-260 * x - 17 * v) * dt, nx = clamp(x + nv * dt, -0.7, 0.25);
      b._sv = nv; b._sx = nx;
      const k = (m.userData._bagScale || 1) * (bags().stretch ? bags().stretch(b) : 1);
      m.scale.y = k * (1 + nx);
      if (Math.abs(nx) < 0.002 && Math.abs(nv) < 0.02) { m.scale.y = k; b._sx = b._sv = 0; soft.splice(i, 1); }
    }
  }

  /* ============================================================
     LOOSE NOTES IN THE AIR. Paper: it goes up with whatever threw it, comes
     down rocking, slides a little and lies. Worth nothing, for the money is
     counted where it is.
     ============================================================ */
  const NCAP = 220;
  let paper = null;
  const slips = [];
  let slipAt = 0;
  MW.notes = function (x, y, z, count, o) {
    o = o || {};
    const r = root();
    if (!CBZ.moneyNotes || !r) return;
    if (!paper) { paper = CBZ.moneyNotes(NCAP); paper.name = "loose-notes"; paper.frustumCulled = false; paper.receiveShadow = true; }
    if (paper.parent !== r) r.add(paper);
    const floor = o.floorY != null ? o.floorY : (CBZ.floorAt ? CBZ.floorAt(x, z, y + 0.3) : 0) || 0;
    const sp = o.spread == null ? 1 : o.spread, up = o.up == null ? 1.6 : o.up;
    for (let i = 0; i < Math.min(count, 90); i++) {
      const k = slipAt++, s = slips[k % NCAP] || (slips[k % NCAP] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, b: 0, w: 0, ph: 0, floor: 0, t: 0, life: 0, note: 1, lie: false, live: false });
      const a = hash(k, 1) * 6.2832, v = (0.35 + hash(k, 2)) * sp;
      s.x = x + Math.cos(a) * 0.12 * hash(k, 4); s.z = z + Math.sin(a) * 0.12 * hash(k, 4); s.y = y + 0.1 * hash(k, 5);
      s.vx = Math.cos(a) * v + (o.vx || 0) * (0.5 + hash(k, 12)); s.vz = Math.sin(a) * v + (o.vz || 0) * (0.5 + hash(k, 12)); s.vy = up * (0.3 + 0.9 * hash(k, 6));
      s.a = a; s.b = hash(k, 7) * 6.2832; s.w = 2 + 4 * hash(k, 8); s.ph = hash(k, 9) * 6.2832; s.floor = floor + 0.002 + 0.004 * hash(k, 10);
      s.t = 0; s.life = (o.life || 26) * (0.7 + 0.6 * hash(k, 11)); s.note = o.note == null ? 1 : o.note; s.lie = false; s.live = true;
    }
  };
  function stepNotes(dt) {
    if (!paper || !slips.length) return;
    let c = 0;
    for (let i = 0; i < slips.length; i++) {
      const s = slips[i];
      if (!s || !s.live) continue;
      s.t += dt;
      if (s.t > s.life) { s.live = false; continue; }
      if (!s.lie) {
        const drag = Math.exp(-2.6 * dt), rock = Math.sin(s.t * s.w * 1.7 + s.ph);
        s.vx = s.vx * drag + Math.cos(s.a) * rock * 1.7 * dt; s.vz = s.vz * drag + Math.sin(s.a) * rock * 1.7 * dt;
        s.vy += -6.5 * dt; if (s.vy < -0.85 - 0.35 * rock) s.vy = -0.85 - 0.35 * rock;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.b += s.w * 0.5 * dt;
        if (s.y <= s.floor) { s.y = s.floor; s.lie = true; }
        _e.set(0.75 * rock, s.b, 0.55 * Math.cos(s.t * s.w + s.ph));
      } else _e.set(0, s.b, 0);
      const gone = s.life - s.t < 0.6 ? (s.life - s.t) / 0.6 : 1;                // (the last of it is swept away, not switched off)
      _m.compose(_p.set(s.x, s.y, s.z), _q.setFromEuler(_e), _s.set(gone, 1, gone)); _s.set(1, 1, 1);
      paper.setMatrixAt(c, _m); paper.setNote(c, s.note); c++;
    }
    paper.count = c; paper.visible = c > 0;
    if (c) paper.instanceMatrix.needsUpdate = true; else slips.length = 0;
  }

  /* ============================================================
     LOOSE BUNDLES ON THE FLOOR: a record like any bag (inventory.js), worth
     what fell, drawn as the bundles that fell, from where they fell.
     ============================================================ */
  const falling = [];
  let laying = null;                                       // what is being put down on it just now
  // the same paper with a dye pack's red in it: another colour of the one material, so the same program
  let red = null;
  function stained(m) {
    if (red && red.map === m.map) return red;
    red = m.clone(); if (m.defines) red.defines = Object.assign({}, m.defines); red.onBeforeCompile = m.onBeforeCompile; red.customProgramCacheKey = m.customProgramCacheKey; red.color.setHex(0xd23a2c); red._shared = true;
    return red;
  }
  MW.looseMesh = function (rec) {                          // (inventory.js bagMesh asks, style "loose")
    if (!CBZ.moneyBundles) return null;
    const c = clamp(Math.ceil(rec.amount / (rec.unit || UNIT)), 1, 26), m = CBZ.moneyBundles(c), kinds = rec.kinds || (rec.kinds = []);
    if (kinds.length > c) kinds.length = c;
    while (kinds.length < c) kinds.push(laying != null ? laying : rec.note == null ? 1 : rec.note);
    const T = Math.max.apply(null, kinds.map(CBZ.BILL.thick));
    for (let i = 0; i < c; i++) {
      const on = rec.on, a = hash(i, rec.seed || 1) * 6.2832, per = on ? 5 : 9, l = Math.min(on ? 5 : 2, Math.floor(i / per)), r = on ? 0.03 + 0.10 * Math.sqrt(hash(i, 5)) * (1 - 0.1 * l) : (0.05 + 0.24 * Math.sqrt(hash(i, 5))) * (1 - 0.25 * l) * Math.min(1, 0.4 + c / 14);
      m.setMatrixAt(i, _m.compose(_p.set(Math.cos(a) * r, l * T + 0.001 + (hash(i, 8) < 0.2 ? T * 0.5 : 0), Math.sin(a) * r),
        _q.setFromEuler(_e.set((hash(i, 6) - 0.5) * 0.14 * l, hash(i, 7) * 6.2832, (hash(i, 9) - 0.5) * 0.18 * l)), _s.set(1, 1, 1)));
      m.setNote(i, kinds[i]);
    }
    m.count = c; m.instanceMatrix.needsUpdate = true;
    m.name = "loose-money"; m.castShadow = true; m.receiveShadow = true;
    if (rec.dyed) m.material = stained(m.material);
    return m;
  };
  MW.spill = function (x, y, z, dollars, o) {
    o = o || {};
    dollars = Math.round(dollars || 0);
    const B = bags();
    if (dollars <= 0) return null;
    // onto money already lying there: one heap, not a drift of little ones
    const near = B && B.list ? B.list().find(function (b) { return b.style === "loose" && !b.carried && !b.dead && !b.on === !o.on && (o.on ? Math.abs(b.y - y) < 0.1 : b.y - y < 0.4 && y - b.y < 2.2) && Math.hypot(b.x - x, b.z - z) < 0.5; }) : null;
    let had = 0, rec = near;
    laying = o.note != null ? o.note : null;
    if (near) { had = near.mesh ? near.mesh.count : 0; B.put(near, dollars); B.redraw(near); }
    else {
      const floor = o.on ? y : CBZ.floorAt ? CBZ.floorAt(x, z, y + 0.3) : 0;
      rec = B && B.spawn(x, isFinite(floor) ? floor : 0, z, dollars, { style: "loose", src: o.src || null, srcName: o.srcName || "money", unit: o.unit, note: o.note, on: o.on || null, rot: 0, seed: Math.round((x * 13 + z * 7) * 10) });
      if (!rec) {                                          // the world has all the bags it can hold: yours to pocket, a crewman's into the nearest of them
        laying = null;
        if (o.by === "player") { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(dollars); return null; }
        let to = null, bd = 1e9;
        for (const b of B ? B.list() : []) { const d = b.dead || b.goods ? 1e9 : Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; to = b; } }
        if (to) { B.put(to, dollars); B.redraw(to); }
        return to;
      }
    }
    laying = null;
    if (o.mats && rec.mesh && rec.mesh.isInstancedMesh && rec.mesh.count > had) falling.push({ rec: rec, t: 0, at: had, to: rec.mesh.instanceMatrix.array.slice(), from: o.mats.slice(0, rec.mesh.count - had).map(function (m) { return m.clone(); }) });
    sfx("paper", x, z);
    return rec;
  };
  function stepFalling(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const F = falling[i], m = F.rec.mesh;
      F.t += dt;
      if (!m || F.rec.dead || F.rec.carried) { falling.splice(i, 1); continue; }
      let going = false;
      m.updateMatrix(); _m2.copy(m.matrix).invert();
      for (let k = 0; k < F.from.length; k++) {
        const at = F.at + k; if (at >= m.count) break;
        _m.fromArray(F.to, at * 16); _m.decompose(_t, _q, _u);
        F.from[k].decompose(_p, _q2, _u); _p.applyMatrix4(_m2);
        const T = Math.max(0.12, Math.sqrt(2 * Math.max(0.02, _p.y - _t.y) / 9.8)) * (1 + 0.35 * hash(k, 4)), u = Math.min(1, F.t / T);
        if (u < 1) going = true;
        _p.set(lerp(_p.x, _t.x, u), lerp(_p.y, _t.y, u * u), lerp(_p.z, _t.z, u));
        m.setMatrixAt(at, _m.compose(_p, _q2.slerp(_q, u), _s.set(1, 1, 1)));
      }
      m.instanceMatrix.needsUpdate = true;
      if (!going) falling.splice(i, 1);
    }
  }

  /* ============================================================
     THE MAN BETWEEN A STORE AND A BAG
     ============================================================ */
  const SIDE = 0.35;                                       // the bag's middle, to his left
  function Mover(actor, S, bag, o) {
    this.S = S; this.bag = bag; this.o = o; this.k = 0; this.dollars = 0; this.note = 1; this.unit = UNIT;
    this.mat = []; for (let i = 0; i < 16; i++) this.mat.push(new THREE.Matrix4());
    this.src = []; for (let i = 0; i < 16; i++) this.src.push(new THREE.Matrix4());
    this.C = new V3(); this.C0 = new V3(); this.D = new V3(); this.look = new V3(); this.hw = 0.1; this.hw0 = 0.1; this.roll = null;
    this.ph = "come"; this.u = 0; this.d = 0.2; this.trips = 0; this.moved = 0; this.full = false; this.seen = true;
    const id = actor && actor.sid != null ? actor.sid : actor && actor.pos ? Math.round(actor.pos.x * 31 + actor.pos.z * 17) : 1;
    this.id = id; this.pace = (o.pace || 1) * (0.94 + 0.16 * hash(id, 2));
    // the frame he works in: F toward the store, L to his left
    const m = this.m = S.side === -1 ? -1 : 1;               // (-1: mirrored, the bag to his right, where a safe's door is not)
    this.fx = S.fx; this.fz = S.fz; this.lx = S.fz * m; this.lz = -S.fx * m; this.yaw = Math.atan2(S.fx, S.fz);
    this.floor = o.floorY;
    this.h = S.y - this.floor;
    // the bag lies between him and the shelf and he stoops over it, or (at a low
    // shelf) beside him, and he is on one knee
    const under = S.roof != null && S.roof - this.floor < 1.5;             // (something he would have to put his head into)
    this.front = this.h > 0.6 && !under && (o.front != null ? o.front : !actor || actor.isPlayer || actor === CBZ.player || hash(id, 7) < 0.6);
    this.kneel = !this.front && this.h < 0.92 ? 1 : 0;
    this.tuck = this.kneel && S.roof != null ? tuck(this.h, S.edge, S.roof - this.floor) : null;
    this.reachX = S.edge + (this.front ? 0.60 : this.tuck ? this.tuck.x : 0.40);
    this.sx = S.x - S.fx * this.reachX; this.sz = S.z - S.fz * this.reachX;
    const xb = this.front ? 0.03 : SIDE + 0.08, zb = this.front ? 0.35 : -0.04, wob = (hash(id, 5) - 0.5) * 0.2;
    this.bx = this.sx + this.lx * xb + this.fx * zb; this.bz = this.sz + this.lz * xb + this.fz * zb;
    this.byaw = this.yaw + wob - (this.front ? m * Math.PI / 2 : 0);
    this.nx = this.front ? -this.fx : -this.lx; this.nz = this.front ? -this.fz : -this.lz;      // from the bag to him
    this.D.set(0, 0, 0);
    this.focus = new V3((S.x + this.bx) / 2, S.y - 0.1, (S.z + this.bz) / 2);
  }
  /* On both knees at something with a top on it (its front `edge` before the
     thing, its top at `roof`, the thing at h): how far from the front his knees
     are, and how far he bends, so that his hand gets to it, he sees what he
     takes and his head is not in the lid. Hip, shoulder, nape and head as the
     body has them; the shoulder of the hand that goes in is turned forward. */
  const TURN = 0.42;
  function tuck(h, edge, roof) {
    const HIP = 0.449, R = 0.60, t = 0.198 * Math.sin(TURN);
    let best = null, cost = 1e9;
    for (let th = 0.2; th < 1.42; th += 0.05) {
      const s = Math.sin(th), c = Math.cos(th), dy = HIP + 0.495 * c - t * s - h - 0.03, r2 = R * R - dy * dy;
      if (r2 <= 0) continue;
      const far = 0.495 * s + t * c - edge + Math.sqrt(r2), hx = 0.645 * s + 0.17 * Math.sin(th + 0.2), hy = HIP + 0.645 * c + 0.17 * Math.cos(th + 0.2);
      const x = hy + 0.13 < roof - 0.05 ? far - 0.02 : Math.max(0.3, hx + 0.15);
      if (x > far || x < 0.3 || hx < x && hy + (h - hy) * (x - hx) / (x + edge - hx) > roof - 0.03) continue;
      const w = th + 3 * Math.max(0, hx + 0.13 - x); if (w < cost) { cost = w; best = { x: x, lean: th }; }
    }
    return best || { x: 0.76, lean: 1.38 };
  }
  /* Down at K, floor under him: how far off he is, and how his body is. */
  function down(K, floor) {
    const h = K.y - floor, low = h < 0.72 && !K.stand, edge = K.edge || 0, T = low && K.roof != null ? tuck(h, edge, K.roof - floor) : null;
    return { low: low, tuck: T, brace: T && K.brace || null, off: edge + (T ? T.x : low ? 0.47 : 0.40), lean: T ? T.lean - 0.04 : low ? 0.16 : 0.08, leanMax: T ? T.lean + 0.08 : low ? 1.2 : 0.95 };
  }
  // (up: out of it again, his hand at his jacket; two: both hands in it)
  function bow(b, D, look, up, two) {
    const T = D.tuck; b.kneel = D.low ? 1 : 0; b.both = T ? 1 : 0; b.look = look;
    b.lean = T && up ? 0.36 : D.lean; b.leanMax = D.leanMax; b.arms = T ? 0.97 : 0.86; b.twist = T && !up && !two ? TURN : null;
  }
  // his hand is not on it yet, the body is still on its way: it waits, not for long, and not for a man nobody sees
  function short(J, W, dt, h, i) {
    if (!J.near || !(h.miss > 0.045 || i && i.miss > 0.045) || W.late > 0.6) { W.late = 0; return false; }
    W.late = (W.late || 0) + dt; return true;
  }
  // where this armful goes in: up and down the length of the mouth, so the heap comes up even
  Mover.prototype.aim = function () {
    const b = this.bag, s = Math.sin(b.rot || 0), c = Math.cos(b.rot || 0), z = this.front ? (hash(this.trips, 8) - 0.5) * 0.22 : 0.10 + 0.06 * hash(this.trips, 8), d = this.front ? 1 : Math.sign(s * this.fx + c * this.fz) || 1;
    this.D.set(b.x + s * z * d, this.mouth() + 0.10 + this.k / 3 * 0.0063 + (this.kneel ? 0 : clamp((this.S.y - this.mouth()) * 0.35, 0, 0.16)), b.z + c * z * d);
    if (this.tuck) { this.D.y = Math.max(this.D.y, this.floor + 0.46); this.D.x -= this.lx * 0.06; this.D.z -= this.lz * 0.06; }        // (tossed in, from where he is)
  };
  Mover.prototype.go = function (ph, d) { this.ph = ph; this.u = 0; this.d = d; };
  Mover.prototype.mouth = function () {
    const b = this.bag, m = b && b.mesh, sh = this.lips = CBZ.moneyBagShape(b ? bags().fill(b) : 0, true, b && b.make);
    return (b ? b.y : this.floor) + sh.mouthY * (m ? m.userData._bagScale || 1 : 1);
  };
  // how many go in one armful
  Mover.prototype.want = function (left, all) {
    if (this.one) return Math.min(left, all > 14 ? 4 : 3);
    const w = clamp(Math.ceil(all / 5), 5, 16);
    return Math.min(left, 16, this.S.block ? this.S.block(left, w) : w);
  };
  // the block of bundles he is about to lift: its middle and how wide it is
  Mover.prototype.block = function (mats, k) {
    this.C0.set(0, 0, 0);
    for (let i = 0; i < k; i++) { _p.setFromMatrixPosition(mats[i]); this.C0.add(_p); }
    this.C0.multiplyScalar(1 / Math.max(1, k));
    let w = 0.04, top = -1e9;
    for (let i = 0; i < k; i++) { _p.setFromMatrixPosition(mats[i]); w = Math.max(w, Math.abs((_p.x - this.C0.x) * this.lx + (_p.z - this.C0.z) * this.lz) + 0.034); top = Math.max(top, _p.y); }
    this.C0.y += 0.006; this.hw0 = Math.min(0.24, w);
  };
  // bundle i of k as it lies between two hands, about the middle C
  Mover.prototype.inHand = function (i, k, out) {
    const cols = this.one ? 1 : k > 8 ? 3 : 2, c = i % cols, l = Math.floor(i / cols), nl = Math.ceil(k / cols);
    const a = (c - (cols - 1) / 2) * 0.0675, y = (l - (nl - 1) / 2) * CBZ.BILL.thick(this.note) - 0.006, z = (hash(i, this.trips + 3) - 0.5) * 0.030;
    _p.set(this.C.x + this.lx * a + this.fx * z, this.C.y + y, this.C.z + this.lz * a + this.fz * z);
    return out.compose(_p, _q.setFromEuler(_e.set(0.02 * (hash(i, 6) - 0.5), this.yaw + (hash(i, this.trips + 1) - 0.5) * 0.22, 0)), _s.set(1, 1, 1));
  };
  Mover.prototype.handW = function (k) { return (k > 8 ? 3 : 2) * 0.0675 / 2 + 0.002; };
  // between where they lay and how they are held
  Mover.prototype.carry = function (e, mats) {
    const dx = this.C.x - this.C0.x, dy = this.C.y - this.C0.y, dz = this.C.z - this.C0.z;
    for (let i = 0; i < this.k; i++) {
      this.inHand(i, this.k, _m); _m.decompose(_t, _q, _u);
      mats[i].decompose(_p, _q2, _u);
      _p.x += dx; _p.y += dy; _p.z += dz;
      _p.lerp(_t, e); _q2.slerp(_q, e);
      this.mat[i].compose(_p, _q2, _s.set(1, 1, 1));
    }
  };
  // the two palms on the sides of what is held, hw from its middle
  Mover.prototype.hands = function (J, hw, y, open, pose) {
    const C = this.C, w = hw + (open || 0), fl = this.kneel ? 0.35 : 0.5;
    J.L.to(C.x + this.lx * w, y, C.z + this.lz * w, this.lx, 0.12, this.lz, this.fx - this.lx * 0.18, -fl, this.fz - this.lz * 0.18, pose);
    J.R.to(C.x - this.lx * w, y, C.z - this.lz * w, -this.lx, 0.12, -this.lz, this.fx + this.lx * 0.18, -fl, this.fz + this.lz * 0.18, pose);
  };
  // one hand on the stack's right side, the other holding the bag's near lip up and out
  Mover.prototype.oneHand = function (J, w, y, pose, hold) {
    const C = this.C, br = this.S.brace;
    if (this.tuck) {                                       // (the hand by the bag does it all; he leans on the other)
      J.L.to(C.x + this.lx * w - this.fx * 0.055, y + 0.012, C.z + this.lz * w - this.fz * 0.055, this.lx, 0.35, this.lz, this.fx - this.lx * 0.25, -0.35, this.fz - this.lz * 0.25, pose); J.L.rate = 55;
      if (br) J.R.to(br.x, br.y, br.z, 0, 1, 0, this.fx + this.lx * 0.2, 0, this.fz + this.lz * 0.2, "plant"); else J.R.knee();
      return;
    }
    J.R.rate = pose === "clasp" ? 55 : 26;
    J.R.to(C.x - this.lx * w - this.fx * 0.05, y + 0.02, C.z - this.lz * w - this.fz * 0.05, -this.lx, 0.35, -this.lz, this.fx + this.lx * 0.25, -0.55, this.fz + this.lz * 0.25, pose);
    if (!hold) { J.L.off(); return; }
    const b = this.bag, s = Math.sin(b.rot || 0), c = Math.cos(b.rot || 0), nx = this.nx, nz = this.nz, sd = nx * c - nz * s >= 0 ? 1 : -1;
    const z = this.front ? -0.16 : -0.10;                   // (his left end of it)
    const my = this.mouth() + 0.02, lx = this.lips.mouthX + 0.01, lz = z * this.lips.mouthZ / 0.27;
    _p.set(b.x + c * sd * lx + s * lz, my, b.z - s * sd * lx + c * lz);
    J.L.to(_p.x, _p.y, _p.z, nx * 0.7, 0.75, nz * 0.7, -nx * 0.5, -0.8, -nz * 0.5, "card");
  };

  Mover.prototype.tick = function (J, dt) {
    const S = this.S, B = bags(), b = J.body, look = this.look, P = J.B.pos;
    this.seen = J.near;
    if (S.ok && !S.ok()) return true;
    if (this.bag && (this.bag.dead || this.bag.carried && this.ph !== "come")) return true;
    this.u += dt / (this.d * this.pace);
    const u = Math.min(1, this.u), e = smooth(u);
    b.look = look; b.twist = null;
    b.kneel = this.kneel && (J.there || this.trips || this.ph !== "come") ? 1 : 0; b.drop = 0; b.lean = this.kneel ? 0.18 : 0.10; b.leanMax = 1.2;
    if (this.tuck) {                                       // (he sees to the bag a little way off, then moves in)
      const in_ = this.ph === "come" && !(this.bag && this.bag.open) || this.ph === "throw" || this.ph === "unzip" ? 0.26 : 0;
      J.at.x = this.sx - this.fx * in_; J.at.z = this.sz - this.fz * in_; J.at.speed = this.ph === "come" ? 1.7 : 0.9;
      const at = this.ph === "reach" || this.ph === "close";      // (in it, or up again and at the bag)
      b.both = 1; b.arms = 0.97; b.twist = at ? -this.m * TURN : null; b.lean = in_ ? 0.3 : at ? this.tuck.lean - 0.04 : 0.2; b.leanMax = in_ ? 1.1 : this.tuck.lean + 0.08;
    }

    // (standing at a shelf, he goes down to the bag to open it, and up again)
    else if (!this.kneel && (this.ph === "throw" && u > 0.2 || this.ph === "unzip" && u < 0.94)) { b.kneel = b.both = 1; b.lean = 0.3; b.arms = 0.97; }
    else if (!this.kneel) { b.both = 0; b.arms = 0.86; }

    if (this.ph === "come") {                              // to his place; the rolled-up bag comes out from behind his belt
      look.set(S.x, S.y, S.z);
      J.L.off();
      if (this.bag) {
        this.dragBag(J, dt); J.R.off();
        if (J.there && J.t > 0.12 && this.bagThere) { if (this.bag.open) this.reach(); else this.go("unzip", 0.34); }
        return false;
      }
      const o = smooth((J.t - 0.16) / 0.24), y = (P.y || 0) + (J.B.hipY || 0.9) + (J.c.sink || 0) + 0.16, out = 0.16 + 0.16 * o, bk = -0.20 + 0.30 * o;
      J.R.off();
      J.L.to(P.x + this.lx * out + this.fx * bk, y + 0.16 * o, P.z + this.lz * out + this.fz * bk, this.lx, 0.25, this.lz, this.fx, -0.5, this.fz, "grip");
      if (J.t > 0.18) this.showRoll(J);
      if (J.there && J.t > 0.42) { this.go("throw", 0.30); this.C0.copy(J.L.p); sfx("whoosh", P.x, P.z, 0.4); }
      return false;
    }
    if (this.ph === "throw") {                             // down it goes, and falls open along the shelf
      look.set(this.bx, this.floor + 0.1, this.bz);
      const o = u < 0.45 ? u / 0.45 : 1;
      J.L.to(lerp(this.C0.x, this.bx, 0.5 * o), lerp(this.C0.y, this.floor + 0.52, o), lerp(this.C0.z, this.bz, 0.5 * o), this.lx, 0.6, this.lz, this.fx, -0.7, this.fz, u < 0.42 ? "grip" : "scoop");
      if (u < 0.42) this.showRoll(J);
      else if (!this.bag) {
        if (this.roll) { this.roll.parent && this.roll.parent.remove(this.roll); this.roll = null; }
        const h = J.L.q, nb = B && B.spawn(this.bx, this.floor, this.bz, 0, { empty: true, rot: this.byaw, src: S.src || null, srcName: S.name || "money", unit: S.unit(), note: S.note ? S.note() : 1, flash: S.flash, tone: S.tone });
        if (!nb) return true;
        this.bag = nb; nb._by = J.actor;
        if (S.onBag) S.onBag(nb, J.actor);
        this.fly = { x: h.x, y: h.y, z: h.z };
      }
      if (this.fly) {
        const v = smooth((u - 0.42) / 0.5), nb = this.bag;
        if (nb.mesh) { nb.mesh.position.set(lerp(this.fly.x, nb.x, v), lerp(this.fly.y, nb.y, v * v), lerp(this.fly.z, nb.z, v)); nb.mesh.scale.y = (nb.mesh.userData._bagScale || 1) * (0.25 + 0.75 * v); }
        if (v >= 1) { this.fly = null; jolt(nb, -3.2); sfx("cloth", nb.x, nb.z); }
      }
      if (u >= 1) this.go("unzip", 0.36);
      return false;
    }
    if (this.ph === "unzip") {                             // one hand on the end of it, the other runs the slider back
      if (u > 0.16 && !this.zs && short(J, this, dt, J.R, J.L)) this.u = 0.16;
      const bag = this.bag, bs = Math.sin(this.byaw), bc = Math.cos(this.byaw), y = this.mouth() + 0.012, zk = this.lips.mouthZ / 0.27, z = lerp(-0.25, 0.26, smooth((u - 0.12) / 0.76)) * zk;
      look.set(bag.x + bs * z, y, bag.z + bc * z);
      J.L.to(bag.x - bs * 0.29 * zk, y, bag.z - bc * 0.29 * zk, this.lx * 0.4, 1, this.lz * 0.4, bs * 0.7 - this.lx * 0.5, -0.5, bc * 0.7 - this.lz * 0.5, "card");
      J.R.to(bag.x + bs * z, y + 0.01, bag.z + bc * z, -this.lx * 0.6, 0.9, -this.lz * 0.6, bs * 0.6 + this.lx * 0.6, -0.45, bc * 0.6 + this.lz * 0.6, "card");
      if (u > 0.2 && !this.zs) { this.zs = 1; sfx("cloth", bag.x, bag.z, 0.8); }
      if (u > 0.62 && !bag.open) { B.open(bag, true); if (open.indexOf(bag) < 0) open.push(bag); }
      if (u >= 1) this.reach();
      return false;
    }
    if (this.ph === "reach") {
      if (this.k0 <= 0) return true;
      const C = this.C, y0 = this.from.y;
      C.set(lerp(this.from.x, this.C0.x, e), lerp(y0, this.C0.y, e) + 0.09 * Math.sin(Math.PI * Math.min(1, u * 1.05)) * (1 - 0.4 * u), lerp(this.from.z, this.C0.z, e));
      this.hands(J, lerp(this.hwf, this.hw0, e), C.y, 0.045 * (1 - smooth((u - 0.75) / 0.25)) + 0.012, "scoop");
      // every so often his eyes are on the door, not on the money
      if (this.trips % 3 === 2 && u < 0.62) look.set(P.x - this.lx * 2.4 - this.fx * 0.6, this.floor + 1.5, P.z - this.lz * 2.4 - this.fz * 0.6);
      else look.copy(this.C0);
      if (this.one) this.oneHand(J, lerp(0.09, 0.036, e), C.y + 0.02, "scoop", true);
      if (u >= 1 && !short(J, this, dt, J.L, this.one ? null : J.R)) this.close(J);
      return false;
    }
    if (this.ph === "close") {
      this.C.copy(this.C0); look.copy(this.C0);
      if (this.one) this.oneHand(J, 0.036, this.C.y + 0.012, "clasp", true); else
      this.hands(J, this.hw0, this.C.y, 0.012 * (1 - e), "clasp");
      if (this.k > 0) this.carry(0, this.src);
      if (u >= 1) {
        if (this.k <= 0) return true;
        this.aim();
        this.go("carry", this.one ? 0.26 : 0.36);
      }
      return false;
    }
    if (this.ph === "carry") {
      const C = this.C, D = this.D, back = 0.13 * Math.sin(Math.PI * u);
      C.set(lerp(this.C0.x, D.x, e) - this.fx * back, lerp(this.C0.y, D.y, e) + 0.10 * Math.sin(Math.PI * Math.min(1, u * 1.1)), lerp(this.C0.z, D.z, e) - this.fz * back);
      this.carry(smooth(u / 0.45), this.src);
      if (this.one) this.oneHand(J, 0.035, C.y + 0.006, "clasp", true); else
      this.hands(J, lerp(this.hw0, this.handW(this.k), smooth(u / 0.45)), C.y, 0, "clasp");
      look.set(D.x, D.y - 0.1, D.z);
      if (!this.kneel) b.drop = 0.16 * e;
      if (u >= 1) { this.release(J); this.go("drop", 0.10); }
      return false;
    }
    if (this.ph === "drop") {
      look.set(this.C.x, this.C.y - 0.15, this.C.z);
      if (this.one) this.oneHand(J, 0.04 + 0.03 * e, this.C.y + 0.04 * e, "scoop", true); else
      this.hands(J, this.handW(8), this.C.y + 0.05 * e, 0.035 * e, "scoop");
      if (!this.kneel) b.drop = 0.16;
      if (u >= 1) {
        this.trips++;
        if (S.n() <= 0 || this.stopping || bags().fill(this.bag) >= 1) return true;
        this.reach();
      }
      return false;
    }
    return true;
  };
  // the next armful: which bundles, and where his hands start from
  Mover.prototype.reach = function () {
    const total = this.S.n();
    if (this.all == null) { this.all = total; this.one = this.S.one || !!this.tuck || total <= 12; }
    this.k0 = Math.min(this.want(total, this.all), Math.max(1, Math.ceil(bags().room(this.bag))));      // (only what still fits)
    for (let i = 0; i < this.k0; i++) this.S.slot(total - this.k0 + i, this.src[i]);
    this.block(this.src, this.k0);
    this.from = this.from || new V3();
    if (this.trips || this.ph === "drop") this.from.copy(this.C); else { this.aim(); this.from.copy(this.D); this.from.y = this.floor + (this.kneel ? 0.62 : 0.9); }
    this.hwf = 0.12;
    this.go("reach", this.one ? 0.24 : this.trips ? 0.30 : 0.36);
  };
  // the hands close: it has left the store and is his
  Mover.prototype.close = function (J) {
    const k = this.k0;
    this.unit = this.S.unit();
    this.note = this.S.note ? this.S.note() : 1;
    const got = this.S.take(k, J.actor) | 0;
    this.dollars = got; this.k = got > 0 ? k : 0;
    this.go("close", 0.09);
    sfx("paper", this.C0.x, this.C0.z, 0.7);
  };
  // the hands open
  Mover.prototype.release = function (J) {
    const B = bags(), d = this.dollars, k = this.k;
    this.dollars = 0; this.k = 0; this.moved += d;
    const had = bagCount(this.bag);
    B.put(this.bag, d, this.unit);
    const nf = Math.min(k, bagCount(this.bag) - had);
    if (J.near) for (let i = 0; i < nf; i++) fall(this.bag, had + i, this.mat[k - 1 - i], this.note, i * 0.014);
    if (this.S.landed) this.S.landed(d, J.actor);
    if (this.S.mark) this.S.mark(this.bag, d);
    // now and then one slips a note out of its strap
    if (J.near && this.trips % 2 && hash(this.trips, this.id) < 0.55) MW.notes(this.D.x, this.D.y + 0.05, this.D.z, 1 + Math.round(hash(this.trips, 4) * 2), { spread: 0.6, up: 0.6, note: this.note, floorY: this.floor });
    sfx("paper", this.C.x, this.C.z);
  };
  Mover.prototype.showRoll = function (J) {
    if (!J.near) return;
    if (!this.roll && CBZ.itemAssetBaked) { this.roll = CBZ.itemAssetBaked(null, null, null, { kind: "moneybag", folded: true, canvas: this.S.tone != null ? this.S.tone : 0x2f3a2c }); const r = root(); if (this.roll && r) r.add(this.roll); }
    if (!this.roll) return;
    const q = J.L.q;
    this.roll.position.set(q.x, q.y - 0.055, q.z);
    this.roll.rotation.set(0, this.yaw + 0.15, 0.1);
  };
  // his open bag from the last shelf comes along the floor by its end strap
  // nothing a man would walk into between P and x, z
  function clear(P, x, z) {
    if (!CBZ.collideSlide) return true;
    const y = P.y || 0;
    for (let i = 1; i <= 4; i++) {
      const ax = lerp(P.x, x, i / 4), az = lerp(P.z, z, i / 4);
      _p.set(ax, y, az); CBZ.collideSlide(_p, 0.22, y + 0.45, y + 1.5);
      if (Math.hypot(_p.x - ax, _p.z - az) > 0.1) return false;
    }
    return true;
  }
  // can a bag at b be pulled along the floor to x, z
  MW.slides = function (b, x, z) { return Math.hypot(b.x - x, b.z - z) < 0.9 || clear(b, x, z); };
  Mover.prototype.dragBag = function (J, dt) {
    const b = this.bag, P = J.B.pos, dx = this.bx - b.x, dz = this.bz - b.z, d = Math.hypot(dx, dz);
    this.bagThere = d < 0.03;
    J.at.x = this.sx; J.at.z = this.sz;
    if (this.bagThere) return;
    // the loop at the end of it: first he goes there and takes it, then it comes along
    const rs = Math.sin(b.rot || 0), rc = Math.cos(b.rot || 0), hx = b.x - rs * 0.36, hz = b.z - rc * 0.36;
    J.L.to(hx, b.y + 0.2, hz, this.lx, 0.6, this.lz, 0, -1, 0, "grip");
    J.body.drop = this.kneel ? 0.2 : 0.34; J.body.leanMax = 1.35; J.body.arms = 0.97; J.body.look = b.mesh ? b.mesh.position : null;
    if (J.near && !this.has) {
      const ex = P.x - hx, ez = P.z - hz, e = Math.hypot(ex, ez) || 1;
      if (this.late2 == null && !(e < 1.5 && clear(P, hx + ex / e * 0.42, hz + ez / e * 0.42))) { this.has = 1; return; }     // (too far, or something stands in between)
      this.late2 = (this.late2 || 0) + dt;
      if (J.L.miss < 0.08 && J.L.w > 0.9 || this.late2 > 1.8) this.has = 1;
      else { J.at.x = hx + ex / e * Math.min(e, 0.42); J.at.z = hz + ez / e * Math.min(e, 0.42); return; }
    }
    const v = Math.min(1.6 * dt, d);
    b.x += dx / d * v; b.z += dz / d * v; b.y = this.floor;
    b.rot = (b.rot || 0) + Math.atan2(Math.sin(this.byaw - b.rot), Math.cos(this.byaw - b.rot)) * Math.min(1, dt * 6);
    if (b.mesh) { b.mesh.position.set(b.x, b.y, b.z); b.mesh.rotation.y = b.rot; }
  };
  Mover.prototype.end = function (J, cut) {
    const i = movers.indexOf(this); if (i >= 0) movers.splice(i, 1);
    if (this.roll && this.roll.parent) this.roll.parent.remove(this.roll);
    this.roll = null;
    if (this.fly && this.bag && this.bag.mesh) { const b = this.bag; b.mesh.position.set(b.x, b.y, b.z); b.mesh.scale.y = (b.mesh.userData._bagScale || 1); }
    if (this.dollars > 0) {
      const d = this.dollars, k = this.k; this.dollars = 0; this.k = 0;
      const h = this.C;
      const heap = MW.spill(h.x, h.y, h.z, d, { mats: this.mat.slice(0, k), unit: this.unit, note: this.note, src: this.S.src || null, srcName: this.S.name, by: J.isP ? "player" : "ped" });
      if (heap && this.S.mark) this.S.mark(heap, d);
    }
    if (this.bag) { this.bag._by = null; this.bag._filler = J.actor; }
    if (this.o.done) this.o.done(this.bag, cut, this);
  };

  function start(actor, S, bag, o) {
    const V = CBZ.verbs, pl = !actor || actor.isPlayer || actor === CBZ.player;
    if (!V || !V.work || !S || !CBZ.moneyBundles) return null;
    const pos = pl ? CBZ.player.pos : actor.pos;
    o = Object.assign({ floorY: pos.y || 0 }, o || {});
    const M = new Mover(actor, S, bag, o);
    const J = V.work(actor, {
      key: o.key || "load", at: { x: M.sx, z: M.sz, yaw: M.yaw, speed: o.speed }, calm: true, broken: o.broken, focus: M.focus,
      tick: function (J, dt) { return M.tick(J, dt); }, end: function (J, cut) { M.end(J, cut); },
    });
    if (!J) return null;
    J.L = M.m > 0 ? J.l : J.r; J.R = M.m > 0 ? J.r : J.l;      // the hand on the bag's side, and the other
    J.mover = M; M.J = J;
    movers.push(M);
    return J;
  }
  // the bag he is filling, if he has one by him: open, his, and not full
  MW.bagBy = function (actor, x, z, reach, y) {
    const B = bags(); if (!B || !B.list) return null;
    let best = null, bd = (reach || 2.6) * (reach || 2.6);
    for (const b of B.list()) {
      if (!b.open || b.carried || b.car || b.dead || b.style === "loose" || b._by && b._by !== actor || B.fill(b) >= 1) continue;
      if (y != null && Math.abs(b.y - y) > 0.8) continue;
      const d = (b.x - x) * (b.x - x) + (b.z - z) * (b.z - z);
      const P = actor && !actor.isPlayer && actor.pos || CBZ.player.pos;
      if (d < bd && MW.slides(b, P.x, P.z)) { bd = d; best = b; }
    }
    return best;
  };
  // what lies in an open bag is drawn from here
  MW.openBag = function (bag) { if (bag && bag.open && open.indexOf(bag) < 0) open.push(bag); };
  /* THE ONE YOU BROUGHT. The pack comes off your back (or the case out of your hand) and stands open by you before anything is
     put into it; `then(bag)` when it is down. null: you have none with room in it. */
  MW.setOff = function (S, o, then) {
    const B = bags(), P = CBZ.player, own = B && B.spare && B.spare(), G = CBZ.playerChar && CBZ.playerChar.group; if (!own) return null;
    const fy = o.floorY != null ? o.floorY : P.pos.y || 0, W = new Mover(P, S, null, Object.assign({}, o, { floorY: fy })), spot = Math.hypot(W.bx - P.pos.x, W.bz - P.pos.z) < 1.15 ? { x: W.bx, y: fy, z: W.bz, yaw: W.byaw } : null;       // (where he is going to have it, if he can get to that from here)
    const go = function () { if (own.dead || own.carried) return; own._by = P; then(own); };
    if (B.down(own, P, P.pos.x, P.pos.y || 0, P.pos.z, G ? G.rotation.y : 0, { onDone: go, at: spot })) return CBZ.verbs.workOf(P) || { key: "setdown", stop: function () {} };
    const at = B.spot(P.pos.x, P.pos.y || 0, P.pos.z, G ? G.rotation.y : 0); B.lay(own, at.x, at.y, at.z, at.yaw + 1.45); go();
    return CBZ.verbs && CBZ.verbs.workOf(P) || { key: "setdown", stop: function () {} };
  };
  MW.load = function (actor, S, o) {
    o = o || {};
    const pos = !actor || actor.isPlayer ? CBZ.player.pos : actor.pos;
    const bag = o.bag || MW.bagBy(actor, pos.x, pos.z, 2.6, pos.y || 0);
    if (!bag && (!actor || actor.isPlayer || actor === CBZ.player)) { const J = MW.setOff(S, o, function (b) { MW.load(actor, S, Object.assign({}, o, { bag: b })); }); if (J) return J; }
    if (!bag && !(bags() && bags().canSpawn())) return null;
    return start(actor, S, bag, o);
  };

  /* ---- a heap on the floor is a store like any other ---- */
  MW.pile = function (rec, from) {
    let dx = rec.x - from.x, dz = rec.z - from.z, edge = 0.10;
    const m = rec.mesh, unit = rec.unit || UNIT, on = rec.on;
    if (on) { const s = dx * on.x + dz * on.z >= 0 ? 1 : -1; dx = on.x * s; dz = on.z * s; edge = s > 0 ? on.front : on.back; }      // (square to the counter it lies on)
    const d = Math.hypot(dx, dz) || 1;
    return {
      x: rec.x, y: rec.y, z: rec.z, fx: dx / d, fz: dz / d, edge: edge, low: 0, src: rec.src, name: rec.srcName, pile: rec,
      n: function () { return rec.dead ? 0 : Math.max(1, Math.min(m && m.isInstancedMesh ? m.count : 1, Math.ceil(rec.amount / unit))); },
      unit: function () { return unit; }, note: function () { const k = rec.kinds; return k && k.length ? k[k.length - 1] : rec.note == null ? 1 : rec.note; },
      slot: function (j, out) { if (m && m.isInstancedMesh && j < m.count) { m.getMatrixAt(j, out); m.updateMatrix(); return out.premultiply(m.matrix); } return out.makeTranslation(rec.x, rec.y, rec.z); },
      take: function (k) {
        const c = this.n(), d = k >= c ? rec.amount : Math.min(rec.amount, k * Math.ceil(rec.amount / c));
        if (d >= rec.amount) return bags().take(rec);
        bags().draw(rec, d); if (m && m.isInstancedMesh) { m.count = Math.max(1, c - k); if (rec.kinds) rec.kinds.length = Math.min(rec.kinds.length, m.count); }
        return d;
      },
      mark: function (bag, d) { if (rec._hot && CBZ.cityStickup && CBZ.cityStickup.bagged) CBZ.cityStickup.bagged(bag, d, rec._hotBank, rec); },
      purse: function (d) { if (rec._hot && CBZ.cityStickup && CBZ.cityStickup.pocketed) CBZ.cityStickup.pocketed(d, rec._hotBank, rec); },
      ok: function () { return !rec.dead && !rec.carried || M_held(rec); },
    };
  };
  function M_held(rec) { for (const M of movers) if (M.S.pile === rec && M.dollars > 0) return true; return false; }

  /* Loose money goes into the bag he has open beside him, or into his clothes
     if it is a pocketful; more than that wants a bag, and he shakes one out. */
  MW.gather = function (actor, rec, o) {
    const pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos, B = bags();
    if (!rec || rec.dead) return null;
    const S = MW.pile(rec, pos), by = MW.bagBy(actor, pos.x, pos.z, 2.6, pos.y || 0);
    if (by || rec.amount >= (B.BAG_MIN || 25000) || !pl) return MW.load(actor, S, Object.assign({ bag: by }, o || {}));
    return MW.pocket(actor, S, o);
  };
  /* A store emptied by whoever it is: into the bag open beside him, or his
     jacket if it is a pocketful, or a bag he shakes out for it; and when that
     was all there was, up onto his shoulder with it. */
  MW.empty = function (actor, S, o) {
    o = o || {};
    const pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos, B = bags();
    const by = MW.bagBy(actor, pos.x, pos.z, 2.6, pos.y || 0);
    if (pl && !by && S.n() * S.unit() < (B.BAG_MIN || 25000)) return MW.pocket(actor, S, o);
    return MW.load(actor, S, Object.assign({}, o, { bag: by, done: function (bag, cut, M) {
      if (o.done) o.done(bag, cut, M);
      else if (!cut && bag && !bag.dead) MW.haul(actor, bag);
    } }));
  };
  /* A pocketful: one hand (or both, for a heap) closes on it, and it goes
     inside his jacket. */
  MW.pocket = function (actor, S, o) {
    const V = CBZ.verbs; if (!V || !V.work || !CBZ.moneyBundles || !S.n()) return null;
    o = o || {};
    const pos = CBZ.player.pos, floor = pos.y || 0, many = !S.pile && S.n() > 24, two = !!S.pile || many, most = S.pile ? 9 : many ? 16 : 4, D = down(S, floor), low = D.low;
    let got = 0, ph = 0, u = 0;
    const mats = [], src = []; for (let i = 0; i < 16; i++) { mats.push(new THREE.Matrix4()); src.push(new THREE.Matrix4()); }
    const M = { k: 0, mat: mats, note: S.note(), seen: true, dollars: 0, J: null, S: S };
    const C = new V3(S.x, S.y, S.z), A = new V3(S.x, S.y, S.z), from = new V3(), look = new V3(S.x, S.y, S.z), yaw = Math.atan2(S.fx, S.fz), lx = S.fz, lz = -S.fx, rx = -lx, rz = -lz;
    const off = S.pile ? (onTop(S) ? S.edge + 0.40 : 0.42) : D.off, sh = two ? 0 : 0.12;                      // (his right shoulder on it)
    const spot = function () {                                 // the next handful
      const n = S.n(), k = Math.min(n, most); A.set(0, 0, 0);
      for (let i = 0; i < k; i++) { S.slot(n - k + i, src[i]); _p.setFromMatrixPosition(src[i]); A.add(_p); }
      A.multiplyScalar(1 / k); return k;
    };
    let k = spot();
    const J = V.work(actor, {
      key: "gather", focus: look, at: { x: A.x - S.fx * off - rx * sh, z: A.z - S.fz * off - rz * sh, yaw: yaw }, calm: true, broken: o.broken, lens: S.pile || low ? null : { pitch: 0.34, boom: 2.3, up: 1.12 },
      tick: function (J, dt) {
        const P = J.B.pos; bow(J.body, D, look, ph === 1, two); M.seen = J.near;
        if (S.ok && !S.ok()) return true;
        if (ph === 0) {
          if (u <= 0) { k = spot(); from.copy(C); M.note = S.note(); }
          look.copy(A);
          if (!J.there || J.t < (low ? 0.3 : 0.16)) { if (!two) { J.r.to(P.x + S.fx * 0.3 + rx * 0.2, floor + (low ? 0.6 : 1.0), P.z + S.fz * 0.3 + rz * 0.2, rx, 0.5, rz, S.fx, -0.3, S.fz, "scoop"); C.copy(J.r.p); from.copy(C); } return false; }
          u += dt / (two ? 0.30 : 0.26);
          const e = smooth(u), lift = 0.05 * Math.sin(Math.PI * e);
          if (two) { C.set(A.x, A.y + 0.03, A.z); both(J, C, lx, lz, S.fx, S.fz, 0.13 - 0.05 * e, "scoop"); }
          else { C.copy(from).lerp(A, e); C.y += lift; single(J, C, S, "scoop", 0.045 * (1 - e) + 0.036); rest(J, D, S); }
          if (u >= 1 && !short(J, M, dt, J.r, two ? J.l : null)) {
            got = S.take(k, J.actor) | 0; M.dollars = got; M.k = got > 0 ? k : 0; ph = 1; u = 0; sfx("paper", C.x, C.z);
            if (!M.k) return true;
            C.copy(A); from.copy(A);
          }
          return false;
        }
        u += dt / 0.40;
        const e = smooth(u / 0.82), ax = P.x + S.fx * 0.14 + lx * 0.05, az = P.z + S.fz * 0.14 + lz * 0.05, ay = floor + (low ? 0.66 : 1.10);
        C.set(lerp(from.x, ax, e), lerp(from.y, ay, e) + 0.07 * Math.sin(Math.PI * e), lerp(from.z, az, e));
        if (two) both(J, C, lx, lz, S.fx, S.fz, 0.075, "clasp"); else { single(J, C, S, "clasp", 0.036); rest(J, D, S); }
        J.body.look = u < 0.7 ? C : null;
        const cols = M.k > 4 ? 2 : 1, q = smooth(u / 0.4);
        for (let i = 0; i < M.k; i++) {
          const c = i % cols, l = Math.floor(i / cols);
          _t.set(C.x + lx * (c - (cols - 1) / 2) * 0.067, C.y - 0.02 + l * CBZ.BILL.thick(M.note), C.z + lz * (c - (cols - 1) / 2) * 0.067);
          src[i].decompose(_p, _q2, _u); _p.add(C).sub(from);
          mats[i].compose(_p.lerp(_t, q), _q2.slerp(_q.setFromEuler(_e.set(0, yaw, 0)), q), _s.set(1, 1, 1));
        }
        if (u >= 0.9 && got > 0) { purse(got); if (S.purse) S.purse(got); got = 0; M.dollars = 0; M.k = 0; }
        if (u >= 1) { if (S.n() <= 0 || S.ok && !S.ok()) return true; ph = 0; u = 0; }
        return false;
      },
      end: function (J, cut) {
        const i = movers.indexOf(M); if (i >= 0) movers.splice(i, 1);
        if (got > 0) { const d = got; got = 0; M.dollars = 0; MW.spill(C.x, C.y, C.z, d, { mats: mats.slice(0, M.k), note: M.note, unit: S.unit(), src: S.src || null, srcName: S.name, by: "player" }); }
        if (o.done) o.done(null, cut, M);
      },
    });
    if (J) { M.J = J; movers.push(M); }
    return J;
  };
  // his right hand round a stack in front of him; the other on his knee, or at his side
  function single(J, C, S, pose, w) { const rx = -S.fz, rz = S.fx; J.r.rate = 45; J.r.to(C.x + rx * w - S.fx * 0.05, C.y + 0.018, C.z + rz * w - S.fz * 0.05, rx, 0.35, rz, S.fx - rx * 0.25, -0.5, S.fz - rz * 0.25, pose); }
  // the hand that has nothing to do: on top of the box, on his knee, or at his side
  function rest(J, D, S) { const b = D.brace; if (b) J.l.to(b.x, b.y, b.z, 0, 1, 0, S.fx + S.fz * 0.2, 0, S.fz - S.fx * 0.2, "plant"); else if (D.low) J.l.knee(); else J.l.off(); }
  // inside his jacket, on the left
  function breast(P, S, floor, low, out) { return out.set(P.x + S.fx * 0.14 + S.fz * 0.05, floor + (low ? 0.66 : 1.10), P.z + S.fz * 0.14 - S.fx * 0.05); }
  function stack(mats, k, C, S, yaw, note) {
    const cols = k > 4 ? 2 : 1;
    for (let i = 0; i < k; i++) {
      const c = i % cols, l = Math.floor(i / cols);
      mats[i].compose(_t.set(C.x + S.fz * (c - (cols - 1) / 2) * 0.067, C.y - 0.02 + l * CBZ.BILL.thick(note), C.z - S.fx * (c - (cols - 1) / 2) * 0.067), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(1, 1, 1));
    }
  }
  /* HIS OWN MONEY, out of his jacket and onto a shelf. o.out(d) -> dollars that
     really left his pocket; they are the store's when the hand opens on it. */
  MW.lay = function (S, dollars, o) {
    const V = CBZ.verbs; if (!V || !V.work || !CBZ.moneyBundles || !S || !(dollars > 0)) return null;
    o = o || {};
    const floor = CBZ.player.pos.y || 0, D = down(S, floor), low = D.low, unit = S.unit(), yaw = Math.atan2(S.fx, S.fz), look = new V3(S.x, S.y, S.z), two = dollars / unit > 24, most = two ? 16 : 4;
    const M = { k: 0, mat: [], note: S.note(), seen: true, dollars: 0, J: null, S: S }, dst = [], src = []; for (let i = 0; i < most; i++) { M.mat.push(new THREE.Matrix4()); dst.push(new THREE.Matrix4()); src.push(new THREE.Matrix4()); }
    const C = new V3(), A = new V3(S.x, S.y, S.z), B0 = new V3();
    let left = dollars, ph = 0, u = 0;
    const hold = function (J, pose) { if (two) both(J, C, S.fz, -S.fx, S.fx, S.fz, 0.075, pose); else { single(J, C, S, pose, 0.036); rest(J, D, S); } };
    const off = D.off, sh = two ? 0 : 0.12, J = V.work(CBZ.player, {
      key: "stash", focus: look, at: { x: S.x - S.fx * off + S.fz * sh, z: S.z - S.fz * off - S.fx * sh, yaw: yaw }, calm: true, broken: o.broken,
      tick: function (J, dt) {
        const P = J.B.pos; bow(J.body, D, look, ph === 0, two); M.seen = J.near;
        if (S.ok && !S.ok()) return true;
        if (ph === 0) {                                      // in for it
          breast(P, S, floor, low, C); hold(J, u > 0.6 ? "clasp" : "scoop");
          if (!J.there || J.t < (low ? 0.3 : 0.16)) return false;
          if ((u += dt / 0.24) < 1) return false;
          const got = o.out(Math.min(left, most * unit)) | 0;
          if (!(got > 0)) return true;
          M.dollars = got; M.k = Math.ceil(got / unit); left -= got; A.set(0, 0, 0);
          for (let i = 0; i < M.k; i++) { S.slot(S.n() + i, dst[i]); _p.setFromMatrixPosition(dst[i]); A.add(_p); }
          A.multiplyScalar(1 / M.k); B0.copy(C); ph = 1; u = 0; sfx("paper", C.x, C.z);
          return false;
        }
        u += dt / 0.40;
        const e = smooth(u);
        C.copy(B0).lerp(A, e); C.y += 0.06 * Math.sin(Math.PI * e); if (u > 0.3) look.copy(A);
        hold(J, u < 0.94 ? "clasp" : "scoop");
        stack(src, M.k, C, S, yaw, M.note);
        for (let i = 0; i < M.k; i++) {                      // the last of the way each to its own place
          src[i].decompose(_p, _q2, _u); dst[i].decompose(_t, _q, _u);
          M.mat[i].compose(_p.lerp(_t, smooth((u - 0.6) / 0.4)), _q2.slerp(_q, smooth((u - 0.6) / 0.4)), _s.set(1, 1, 1));
        }
        if (u < 1 || short(J, M, dt, J.r, two ? J.l : null)) return false;
        S.give(M.dollars); M.dollars = 0; M.k = 0; sfx("paper", A.x, A.z, 0.6);
        ph = 0; u = 0;
        return left <= 0;
      },
      end: function (J, cut) {
        const i = movers.indexOf(M); if (i >= 0) movers.splice(i, 1);
        if (M.dollars > 0) { const d = M.dollars; M.dollars = 0; MW.spill(C.x, C.y, C.z, d, { mats: M.mat.slice(0, M.k), note: M.note, unit: unit, by: "player" }); }
        if (o.done) o.done(cut);
      },
    });
    if (J) { M.J = J; movers.push(M); }
    return J;
  };
  /* ONE THING by hand, between his jacket and its place K: { x, y, z, q, fx, fz,
     edge, roof, brace } in the world. out: it is his when the hand closes (o.took), else it
     lies there when the hand opens (o.laid). */
  MW.thing = function (mesh, K, out, o) {
    const V = CBZ.verbs; if (!V || !V.work || !mesh) return null;
    o = o || {};
    const floor = CBZ.player.pos.y || 0, D = down(K, floor), low = D.low, yaw = Math.atan2(K.fx, K.fz), off = D.off, look = new V3(K.x, K.y, K.z);
    const C = new V3(), A = new V3(K.x, K.y + 0.02, K.z), B0 = new V3(), Q0 = new THREE.Quaternion().copy(K.q || mesh.quaternion), Q1 = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 0, 1), 0.5));
    let ph = 0, u = 0, his = !out; const W = {};
    if (!out) mesh.visible = false;
    return V.work(CBZ.player, {
      key: "stash", focus: look, at: { x: K.x - K.fx * off + K.fz * 0.12, z: K.z - K.fz * off - K.fx * 0.12, yaw: yaw }, calm: true, broken: o.broken,
      tick: function (J, dt) {
        const P = J.B.pos; bow(J.body, D, look, out ? ph === 1 : ph === 0);
        rest(J, D, K);
        if (ph === 0) {
          if (out) C.copy(A); else breast(P, K, floor, low, C);
          single(J, C, K, "scoop", 0.030);
          if (!J.there || J.t < 0.2 || J.r.q.distanceTo(J.r.p) > 0.05 && J.t < 1.3 || out && u <= 0 && short(J, W, dt, J.r)) return false;
          if ((u += dt / 0.12) < 1) return false;
          ph = 1; u = 0; B0.copy(C); mesh.visible = true;
          if (out) { his = true; if (o.took) o.took(); }
          return false;
        }
        const e = smooth(u += dt / (o.secs || 0.55));
        breast(P, K, floor, low, _t);
        if (out) C.copy(B0).lerp(_t, e); else C.copy(B0).lerp(A, e);
        C.y += 0.07 * Math.sin(Math.PI * e);
        single(J, C, K, "clasp", 0.030);
        mesh.position.set(C.x, C.y - 0.02, C.z); mesh.quaternion.copy(out ? Q0 : Q1).slerp(out ? Q1 : Q0, e);
        look.copy(C);
        if (u < 1) return false;
        if (out) { mesh.parent && mesh.parent.remove(mesh); sfx("cloth", C.x, C.z); }
        else { his = false; mesh.position.set(K.x, K.y, K.z); if (o.laid) o.laid(); sfx("pickup", C.x, C.z, 0.6); }
        ph = 2;
        return true;
      },
      end: function (J, cut) { if (ph < 2 && his && mesh.parent) mesh.parent.remove(mesh); if (o.done) o.done(ph < 2 ? cut || "stopped" : null, his); },
    });
  };
  function onTop(S) { return !!(S.pile && S.pile.on); }
  function purse(n) { if (n > 0) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = (g.cash || 0) + n; sfx("cloth", CBZ.player.pos.x, CBZ.player.pos.z); } }
  function both(J, C, lx, lz, fx, fz, w, pose) {
    J.l.to(C.x + lx * w, C.y, C.z + lz * w, lx, 0.15, lz, fx - lx * 0.2, -0.4, fz - lz * 0.2, pose);
    J.r.to(C.x - lx * w, C.y, C.z - lz * w, -lx, 0.15, -lz, fx + lx * 0.2, -0.4, fz + lz * 0.2, pose);
  }

  /* ============================================================
     PRESS IT DOWN AND ZIP IT, AND GET IT ONTO A SHOULDER
     ============================================================ */
  // where he stands to work on it: beside its long side, on the side he is already unless there is no room there
  function beside(bag, pos, off) {
    const s = Math.sin(bag.rot || 0), c = Math.cos(bag.rot || 0), dx = pos.x - bag.x, dz = pos.z - bag.z;
    const his = dx * c - dz * s >= 0 ? 1 : -1, along = clamp(dx * s + dz * c, -0.10, 0.10), y = pos.y || 0;
    const at = function (side) { return { x: bag.x + c * side * off + s * along, z: bag.z - s * side * off + c * along, yaw: Math.atan2(-c * side, s * side), side: side, s: s, c: c }; };
    const room = function (A) { if (!CBZ.collideSlide) return true; _p.set(A.x, y, A.z); CBZ.collideSlide(_p, 0.24, y + 0.45, y + 1.5); return Math.hypot(_p.x - A.x, _p.z - A.z) < 0.12; };
    const A = at(his); if (room(A)) return A;
    const B = at(-his); return room(B) ? B : A;
  }
  MW.shut = function (actor, bag, done) {
    const V = CBZ.verbs, B = bags(), pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos;
    if (!bag || bag.dead) return null;
    if (!V || !V.work || !bag.mesh) { B.open(bag, false); if (done) done(bag, null); return null; }
    const at = beside(bag, pos, 0.44), look = new V3(bag.x, bag.y + 0.2, bag.z);
    let u = 0, ph = 0, hit = 0;
    const p = new V3();
    const on = function (x, y, z) { bag.mesh.updateMatrix(); return p.set(x, y, z).applyMatrix4(bag.mesh.matrix); };
    const J = V.work(actor, {
      key: "zip", at: at, calm: true, focus: new V3(bag.x, bag.y + 0.25, bag.z),
      tick: function (J, dt) {
        const b = J.body; b.kneel = 1; b.look = look; b.leanMax = 1.1;
        if (bag.dead || bag.carried) return true;
        if (!J.there) return false;
        const sh = CBZ.moneyBagShape(B.fill(bag), !!bag.open, bag.make), zk = sh.mouthZ / 0.27, top = Math.max(sh.mouthY || 0, sh.top || 0) + 0.02, bx = -at.side;       // (away from him, in the bag's frame)
        const nx = at.c * bx, nz = -at.s * bx;                                          // the same in the world
        if (ph === 0) {                                                                  // twice, with his weight on it
          u += dt / 0.62;
          const beat = Math.abs(Math.sin(u * Math.PI * 2)), d = 0.05 - 0.075 * beat * Math.min(1, B.fill(bag) * 2.5);
          for (let i = 0; i < 2; i++) { const h = i ? J.r : J.l, sg = (i ? -1 : 1) * at.side; on(0, top + d, sg * 0.13 * zk); h.to(p.x, p.y, p.z, 0, 1, 0, nx - at.s * sg * 0.3, -0.15, nz - at.c * sg * 0.3, "scoop"); }
          b.lean = 0.35 + 0.18 * beat;
          if (u > 0.2 && hit < 1 || u > 0.7 && hit < 2) { hit++; jolt(bag, -1.6); sfx("cloth", bag.x, bag.z, 0.8); }
          if (u >= 1) { ph = 1; u = 0; sfx("cloth", bag.x, bag.z); }
          return false;
        }
        u += dt / 0.52;                                                                  // the slider, end to end
        const z = lerp(0.25, -0.26, smooth(u)) * at.side * zk;                                 // (his left end to his right)
        on(0, top - 0.006, 0.32 * at.side * zk); J.l.to(p.x, p.y, p.z, 0, 1, 0, nx, -0.4, nz, "card");
        on(0, top + 0.004, z); J.r.to(p.x, p.y, p.z, 0, 1, 0, nx, -0.5, nz, "card");
        look.copy(p);
        if (u > 0.55 && bag.open) { B.open(bag, false); jolt(bag, -0.6); }
        return u >= 1;
      },
      end: function (J, cut) { if (!cut && bag.open) B.open(bag, false); if (done) done(bag, cut); },
    });
    if (!J && done) { B.open(bag, false); done(bag, null); }
    return J;
  };

  /* OUT OF A CAR: bent in over the sill, both handles, up over the edge of it and
     against his belly; it goes onto him from there (o.up, entities/carry.js).
     o.took: it is off its floor; o.lost(cut): he never had it. */
  MW.unboot = function (actor, bag, car, o) {
    const V = CBZ.verbs, pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos, mesh = bag.mesh;
    const G = CBZ.carTrunk && CBZ.carTrunk.of && CBZ.carTrunk.of(car) ? tail(car, bag) : null;
    if (!G || !V || !V.work || !mesh || !mesh.parent) return null;
    // (his thighs at the bumper)
    const at = Object.assign(beside(bag, G.stand, 0.40), G.stand); at.x += Math.sin(at.yaw) * 0.16; at.z += Math.cos(at.yaw) * 0.16;
    if (Math.hypot(at.x - pos.x, at.z - pos.z) > 1.6) return null;
    const full = bags().fill(bag), top = bag.style === "sack" ? 0.40 : CBZ.moneyBagShape(full, false, bag.make).top + 0.085;
    const eye = new V3(), O = new V3(), p = new V3(), P0 = new V3(), Q0 = new THREE.Quaternion(), Q1 = new THREE.Quaternion();
    const handle = function (z) { return p.set(0, top, z).applyMatrix4(mesh.matrix); };
    let ph = 0, u = 0;
    return V.work(actor, {
      key: "unboot", at: at, calm: true, focus: new V3(bag.x, bag.y + 0.5, bag.z), lens: { pitch: 0.42, boom: 3.0, up: 1.15 },
      tick: function (J, dt) {
        const b = J.body, P = J.B.pos, py = P.y || 0, yaw = facing(J), fx = Math.sin(yaw), fz = Math.cos(yaw);
        if (bag.dead) return true;
        b.leanMax = 1.25;
        if (ph === 0) {
          b.look = eye.set(bag.x, bag.y + 0.2, bag.z); b.lean = 1.12;
          if (!J.there && J.t < 1) return false;
          u += dt / 0.34; mesh.updateMatrix();
          const lift = 0.10 * (1 - smooth(u)), pose = u > 0.7 ? "grip" : "scoop";
          for (let i = 0; i < 2; i++) { handle((i ? -0.055 : 0.055) * at.side); (i ? J.r : J.l).to(p.x, p.y + lift, p.z, fx * 0.3, 0.95, fz * 0.3, fx, -0.3, fz, pose); }
          if (u < 1) return false;
          P0.copy(mesh.position); Q0.copy(mesh.quaternion); ph = 1; u = 0; J.spec.keep = true; J.at = null; J.l.rate = J.r.rate = 60;
          _t.set(0, 0, 1).applyQuaternion(Q0); Q1.setFromAxisAngle(_u.set(0, 1, 0), yaw + (_t.x * fz - _t.z * fx >= 0 ? 1.57 : -1.57));
          if (o.took) o.took();
          sfx("cloth", P0.x, P0.z); rock(car, -0.5 * full);
          return false;
        }
        u += dt / (0.40 + 0.22 * full);
        const v = Math.min(1, u), e = smooth(v), d = Math.min(1, e / 0.55), w = smooth((e - 0.55) / 0.45);
        G.over(O);
        mesh.position.set(lerp(lerp(P0.x, O.x, d * d), P.x + fx * 0.36, w), lerp(lerp(P0.y, O.y, smooth(d * 1.25)), Math.max(py + 0.80, O.y + 0.02), w), lerp(lerp(P0.z, O.z, d * d), P.z + fz * 0.36, w));
        mesh.quaternion.copy(Q0).slerp(Q1, w); mesh.updateMatrix();
        b.lean = lerp(1.12, 0.06, smooth((v - 0.12) / 0.88)); b.roll = 0.05 * Math.sin(Math.PI * v); b.look = eye.copy(mesh.position);
        for (let i = 0; i < 2; i++) { handle((i ? -0.055 : 0.055) * at.side); (i ? J.r : J.l).to(p.x, p.y, p.z, fx * 0.3, 0.95, fz * 0.3, fx, -0.3, fz, "grip"); }
        return u >= 1;
      },
      end: function (J, cut) { if (ph) { if (o.up) o.up(cut); } else if (o.lost) o.lost(cut); },
    });
  };
  /* OFF HIM, by hand, into a place that is no floor (that is V.putDown's). K, the place:
       at(p, q) -> size   where it will lie, in the world (0: the place is gone)
       take(bag)          and there it lies
       stand {x, z, yaw}  where he puts it down from (or nothing: where he is)
       toss               too far to reach: he lets it go
       over(p)            an edge in between: a point its bottom goes over
       first(J, dt)       what he does before; true when that is done
     o.off() when it leaves the shoulder; o.kept(cut): it never did;
     o.down(cut): it lies there, or (cut) it fell from where it was. */
  MW.setDown = function (actor, bag, K, o) {
    o = o || {};
    const V = CBZ.verbs, B = bags(), mesh = bag && bag.mesh;
    if (!V || !V.work || !mesh || !mesh.parent || bag.goods) return null;
    const P0 = new V3(), Q0 = new THREE.Quaternion(), S0 = new V3(), T = new V3(), QT = new THREE.Quaternion(), V0 = new V3(), p = new V3(), eye = new V3();
    const full = B.fill(bag), top = bag.style === "sack" ? 0.40 : CBZ.moneyBagShape(full, false, bag.make).top + 0.085;
    const handle = function (z) { return p.set(0, top, z).applyMatrix4(mesh.matrixWorld); };
    let ph = 0, u = 0, e = 0, side = 1, vx = 0, vz = 0, deep = false;
    if (!K.at(T, QT)) return null;
    const J = V.work(actor, {
      key: o.key || "setdown", at: K.stand || null, calm: true, focus: eye.copy(T), lens: o.lens, broken: o.broken,
      tick: function (J, dt) {
        const b = J.body, P = J.B.pos, py = P.y || 0, yaw = facing(J), fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
        if (bag.dead && ph < 2) return true;
        const k = ph < 2 ? K.at(T, QT) : 1;
        if (!k) { J.stop("gone"); return true; }
        if (ph === 0) {
          mesh.updateWorldMatrix(true, false);
          handle(-0.055); J.r.to(p.x, p.y, p.z, rx * 0.4, 0.9, rz * 0.4, -rx, -0.3, -rz, "grip");
          b.look = T; b.lean = 0.04; b.leanMax = 0.5;
          if (!J.there && J.t < 4) return false;
          if (K.first && !K.first(J, dt)) return false;
          u += dt / 0.14;
          if (u < 1) return false;
          mesh.updateWorldMatrix(true, false); mesh.matrixWorld.decompose(P0, Q0, S0);
          B.offBody(bag); { const r = root(); if (r) r.add(mesh); }
          mesh.position.copy(P0); mesh.quaternion.copy(Q0); mesh.scale.copy(S0); mesh.visible = true;
          _t.set(0, 0, 1).applyQuaternion(QT); side = _t.x * fz - _t.z * fx >= 0 ? 1 : -1;                        // (which end of it is to his left when it is down)
          if (o.off) o.off();
          ph = 1; u = 0; J.l.rate = J.r.rate = 60; sfx("cloth", P0.x, P0.z);
          return false;
        }
        if (ph === 1) {
          u += dt / ((K.toss ? 0.66 : 0.74) + 0.26 * full);
          const v = Math.min(1, u); e = v < 0.55 ? 0.5 * smooth(v / 0.55) : 0.5 + 0.5 * smooth((v - 0.55) / 0.45);
          // the shoulder, out past the right hip, in front of him, down; or over the edge first, and then down
          const O = K.over && K.over(V0) ? V0 : null, a = O ? Math.min(1, e / 0.66) : e, E = O || T;
          const lift = K.toss ? 0.62 : O ? 0.12 : 0.32, out = K.toss ? 0.85 : 0.40, y1 = Math.max(py + (K.toss ? 1.2 : 0.55), E.y + lift);
          const w0 = Math.pow(1 - a, 3), w1 = 3 * a * (1 - a) * (1 - a), w2 = 3 * a * a * (1 - a), w3 = a * a * a, x0 = mesh.position.x, z0 = mesh.position.z;
          mesh.position.set(P0.x * w0 + (P.x + rx * 0.44 + fx * 0.22) * w1 + (P.x + fx * out) * w2 + E.x * w3, P0.y * w0 + (py + 1.02) * w1 + y1 * w2 + E.y * w3,
            P0.z * w0 + (P.z + rz * 0.44 + fz * 0.22) * w1 + (P.z + fz * out) * w2 + E.z * w3);
          if (O && e > 0.66) { const d = (e - 0.66) / 0.34; mesh.position.set(lerp(O.x, T.x, smooth(d * 1.25)), lerp(O.y, T.y, d * d), lerp(O.z, T.z, smooth(d * 1.25))); }
          if (dt > 0) { vx = (mesh.position.x - x0) / dt; vz = (mesh.position.z - z0) / dt; }
          mesh.quaternion.copy(Q0).slerp(QT, smooth((e - 0.15) / 0.7));
          const g1 = smooth((e - 0.5) / 0.5), sy = k * (B.stretch ? B.stretch(bag) : 1);
          mesh.scale.set(lerp(S0.x, k, g1), lerp(S0.y, sy, g1), lerp(S0.z, k, g1)); mesh.updateMatrix(); mesh.updateMatrixWorld(true);
          deep = !!O && O.y - T.y > 0.15;                                                       // (behind a wall his arms do not go through: over the top of it he lets it drop)
          const low = deep ? 0 : clamp(1 - (T.y - py) / 0.5, 0, 1), off = K.toss ? v > 0.6 : deep && e > 0.74;
          b.look = T; b.drop = 0.24 * low * smooth((v - 0.4) / 0.6); b.lean = lerp(-0.02, off ? 0.2 : 0.30 + 0.15 * low, smooth(v / 0.75)); b.leanMax = off ? 0.3 : 1.25;
          b.twist = -0.30 * Math.sin(Math.PI * smooth(v)); b.roll = 0.09 * Math.sin(Math.PI * clamp(v * 1.2, 0, 1));
          if (off) { J.l.off(); J.r.off(); }
          else {
            const gx = lerp(-rx, fx, smooth((e - 0.2) / 0.45)), gz = lerp(-rz, fz, smooth((e - 0.2) / 0.45));
            handle(-0.055 * side); J.r.to(p.x, p.y, p.z, -gx * 0.4, 0.9, -gz * 0.4, gx, -0.3, gz, "grip");
            if (v < 0.10) J.l.off();
            else if (v < 0.52) { p.set(0, 0.02, 0.16 * side).applyMatrix4(mesh.matrixWorld); J.l.to(p.x, p.y, p.z, 0, -1, 0, rx, 0.3, rz, "open"); }
            else { handle(0.055 * side); J.l.to(p.x, p.y, p.z, fx * 0.3, 0.95, fz * 0.3, fx, -0.3, fz, "grip"); }
          }
          if (u < 1) return false;
          land(J);
          if (K.toss || deep) return true;
          ph = 2; u = 0; J.l.rate = J.r.rate = 30;
          return false;
        }
        u += dt / 0.30;                                                                          // and home with it: two palms, and his weight
        const s = Math.sin(Math.PI * clamp(u, 0, 1));
        mesh.updateWorldMatrix(true, false);
        for (let i = 0; i < 2; i++) { const sg = (i ? -1 : 1) * side; p.set(0, top - 0.09 - 0.02 * s, sg * 0.15).applyMatrix4(mesh.matrixWorld); (i ? J.r : J.l).to(p.x - fx * 0.04, p.y, p.z - fz * 0.04, 0, 1, 0, fx, -0.2, fz, "scoop"); }
        b.look = T; b.drop = 0.05 * s; b.lean = 0.35 + 0.1 * s; b.leanMax = 1.25;
        return u >= 1;
      },
      end: function (J, cut) {
        if (ph === 0) { if (o.kept) o.kept(cut); return; }
        if (ph === 1) {
          if (bag._letGo) return;
          if (e > 0.72 && K.at(T, QT)) land(J);                                                 // (over the edge already)
          else { B.fall(bag, clamp(vx, -2, 2), 0, clamp(vz, -2, 2)); if (o.down) o.down(cut || "stopped", bag); return; }
        }
        if (o.down) o.down(null, bag);
      },
    });
    return J;
    function land() { ph = 2; bag._letGo = true; K.take(bag); bag._letGo = false; sfx("thud", T.x, T.z); if (!bag.dead) jolt(bag, -1.8); }
  };
  function facing(J) { const g = J.B.ch && J.B.ch.group; return g ? g.rotation.y : J.at && J.at.yaw != null ? J.at.yaw : 0; }

  /* A TRUNK LID, by its edge: where that is with the lid e of the way up. */
  function lidEdge(car, x, out) {
    const CT = CBZ.carTrunk, T = CT.of(car), t = CT.openT(car) || 0, e = t * t * (3 - 2 * t), L = !T.end && CBZ.carLid ? CBZ.carLid(car) : null, s = T.nose ? -1 : 1;
    const hy = L ? L.hy : T.top.y + 0.04, hz = L ? L.hz : T.nose ? T.z0 : T.z1, a = (L ? L.openRx || 1.2 : 0.9) * e * s, tail = T.stand.z + 0.62 * s;
    const y = (L ? L.cutY + 0.05 : T.top.y) - hy, z = tail - 0.01 * s - hz, c = Math.cos(a), n = Math.sin(a);
    return CT.toWorld(car, x * s, hy + y * c - z * n, hz + y * n + z * c, out);
  }
  // his hand under the edge of it and up, or over it and down; true when it is there
  function lidHand(car, up) {
    const CT = CBZ.carTrunk, L = new V3(), M = CT.standAt(car);
    let t = 0;
    return function (J, dt) {
      const spec = CT.of(car);
      if (!spec || !spec.lid || !M) return true;
      const at = CT.openT(car) || 0;
      if (up ? at > 0.98 : at < 0.02 && t === 0) return true;
      if ((t += dt) > 2) return true;                                    // (stuck: he does without)
      const yaw = facing(J), fx = Math.sin(yaw), fz = Math.cos(yaw), py = J.B.pos.y || 0, one = J.key === "stow";
      lidEdge(car, 0.14, L);
      const y = Math.min(L.y, py + 1.86), far = 0.06 + 0.10 * at;
      J.body.look = L; J.body.lean = 0.12 * (1 - at); J.body.leanMax = 0.7;
      if (up) {
        J.l.to(L.x - fx * 0.02, y - 0.03, L.z - fz * 0.02, 0, -0.7 + at, -0.5, fx * (1 - at * 0.6), 0.5 * at, fz * (1 - at * 0.6), at < 0.3 ? "grip" : "open");
        if (!one && at < 0.7) { lidEdge(car, -0.14, L); J.r.to(L.x - fx * 0.02, Math.min(L.y, py + 1.86) - 0.03, L.z - fz * 0.02, 0, -0.7 + at, -0.5, fx * (1 - at * 0.6), 0.5 * at, fz * (1 - at * 0.6), at < 0.3 ? "grip" : "open"); }
        if (t > 0.24) CT.lid(car, 1);
        return at > 0.8;
      }
      J.r.to(L.x - fx * far, y + 0.03, L.z - fz * far, 0, 1, 0, fx, -0.15 - 0.3 * (1 - at), fz, "open");
      if (t > 0.26) { CT.lid(car, 0); J.r.rate = 60; }
      return at < 0.02 && t > 0.26;
    };
  }
  function lidStand(car) { const s = CBZ.carTrunk.standAt(car); return s ? { x: s.x, z: s.z, yaw: Math.atan2(s.faceX - s.x, s.faceZ - s.z), speed: 1.4 } : null; }
  MW.lid = function (actor, car, up, done) {
    const CT = CBZ.carTrunk, V = CBZ.verbs, at = CT && CT.of && CT.of(car) && CT.of(car).lid ? lidStand(car) : null, pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos;
    if (!at || !V || !V.work || Math.hypot(at.x - pos.x, at.z - pos.z) > 1.7) return null;
    const hand = lidHand(car, up), T = CT.of(car), f = CT.toWorld(car, 0, T.top.y, T.zc, new V3());
    let was = 0;
    return V.work(actor, {
      key: "lid", at: at, calm: true, focus: null,
      tick: function (J, dt) { if (!J.there && J.t < 1.5) { J.body.look = f; return false; } if (was) return (was += dt) > 0.12; if (hand(J, dt)) was = 0.001; return false; },
      end: function (J, cut) { if (!cut || cut === "far") CT.lid(car, up ? 1 : 0); if (done) done(cut); },      // (no room to stand behind it: from the side of it, as it always went)
    });
  };
  /* INTO A CAR: the lid up with the hand that is free, the bag off the shoulder
     and over the sill, and home. K is the place the car keeps for it
     (city/inventory.js berth). */
  MW.stow = function (actor, bag, K, o) {
    o = o || {};
    const CT = CBZ.carTrunk, at = K.where === "trunk" && CT && CT.standAt ? lidStand(K.car) : null, pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos;
    if (!at || Math.hypot(at.x - pos.x, at.z - pos.z) > 3) return null;
    const T = new V3(), Q = new THREE.Quaternion(); if (!K.at(T, Q)) return null;
    const G = tail(K.car, T);
    const J = MW.setDown(actor, bag, {
      over: G.over,
      at: K.at, stand: G.stand, first: lidHand(K.car, true),
      take: function (b) { bags().seat(b, K); rock(K.car, 0.4 + 0.6 * bags().fill(b)); },
    }, { key: "stow", lens: { pitch: 0.42, boom: 3.0, up: 1.15 }, off: o.off, broken: o.broken,
      kept: function (cut) { bag.kept = null; if (o.kept) o.kept(cut); }, down: o.down });
    if (!J) bag.kept = null;
    return J;
  };
  /* A RACK: a full bag off his shoulder onto its place there, and off it again.
     K: { x, y, z, rot } in the world, { dx, dz } from it to where he works at it. */
  MW.shelve = function (bag, K, o) {
    const Q = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), K.rot || 0), k = bag.mesh ? bag.mesh.userData._bagScale || 1 : 1, d = Math.hypot(K.dx, K.dz) || 1, up = K.y - (CBZ.player.pos.y || 0) > 1.75;
    return MW.setDown(CBZ.player, bag, { toss: up, stand: { x: K.x + K.dx / d * 0.68, z: K.z + K.dz / d * 0.68, yaw: Math.atan2(-K.dx, -K.dz), speed: 1.7 },
      at: function (p, q) { p.set(K.x, K.y, K.z); q.copy(Q); return k; }, take: o.take }, { key: "shelve", broken: o.broken, down: o.down, kept: o.kept });
  };
  MW.offShelf = function (rec, K, o) {
    const b = bags().spawn(K.x, K.y, K.z, rec.a, Object.assign({ rot: K.rot || 0, dyed: !!rec.dyed }, o));
    if (b) bags().pickup(b);
    return b;
  };
  /* INTO A VAN: onto the next free place on its deck, slung from the foot of the
     ramp or set down from inside (city/vehicle_hold.js straps it there). */
  MW.intoHold = function (actor, bag, hold, o) {
    const s = CBZ.vehicleHoldSpot ? CBZ.vehicleHoldSpot(hold, hold._hold.cargo.length) : null, pl = !actor || actor.isPlayer || actor === CBZ.player, pos = pl ? CBZ.player.pos : actor.pos;
    if (!s) return null;
    let dx = s.x - pos.x, dz = s.z - pos.z, d = Math.hypot(dx, dz);
    if (d > 5) return null;
    if (d < 0.1) { const y = CBZ.playerChar && pl ? CBZ.playerChar.group.rotation.y : actor.group ? actor.group.rotation.y : 0; dx = Math.sin(y); dz = Math.cos(y); d = 1; }
    const w = clamp(Math.hypot(s.x - pos.x, s.z - pos.z), 0.6, 2.4), yaw = Math.atan2(dx, dz), Q = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), yaw + 1.35), k = bag.mesh.userData._bagScale || 1;
    return MW.setDown(actor, bag, { stand: { x: s.x - dx / d * w, z: s.z - dz / d * w, yaw: yaw, speed: 1.4 }, toss: w > 1.2,
      at: function (p, q) { p.set(s.x, s.y, s.z); q.copy(Q); return k; },
      take: function (b) { bags().free(b); b.rot = yaw + 1.35; CBZ.vehicleHoldPut(hold, b); b.mesh.quaternion.copy(Q); },
    }, o);
  };
  /* FROM BEHIND A CAR, or to it: over against the place T in it (he does not
     reach across for it), and the edge a bag goes over. */
  function tail(car, T) {
    const CT = CBZ.carTrunk, spec = CT.of(car), at = lidStand(car), L = CBZ.carLid && !spec.end ? CBZ.carLid(car) : null, s = spec.nose ? -1 : 1, back = spec.stand.z + 0.62 * s;
    const lx = Math.cos(at.yaw), lz = -Math.sin(at.yaw), side = clamp(((T.x - at.x) * lx + (T.z - at.z) * lz) * 0.7, -0.35, 0.35);
    const sill = spec.kind === "boot" && L ? L.cutY : spec.kind === "gate" ? spec.floorY : spec.kind === "bed" ? spec.top.y : spec.topY;
    return {
      stand: { x: at.x + lx * side, z: at.z + lz * side, yaw: at.yaw, speed: 1.5 },
      over: function (q) { CT.toWorld(car, 0, sill + 0.04, back + 0.16 * s, q); const d = (T.x - q.x) * lx + (T.z - q.z) * lz; q.x += lx * d; q.z += lz * d; return true; },
    };
  }
  // the car takes the weight on its springs
  function rock(car, k) { if (car && car._susp && CBZ.carDyn && CBZ.carDyn.suspKick) CBZ.carDyn.suspKick(car._susp, -k); }

  // shut it if it is open, and up with it
  MW.haul = function (actor, bag) {
    const pl = !actor || actor.isPlayer || actor === CBZ.player, B = bags();
    if (!bag || bag.dead) return null;
    const up = function (b, cut) { if (!cut && !b.dead) { if (pl) B.pickup(b); else if (CBZ.crewBags) CBZ.crewBags.take(actor, b); } };
    if (bag.open) return MW.shut(actor, bag, up);
    up(bag, null);
    return null;
  };

  MW.held = function (actor) {
    let s = 0;
    for (const M of movers) if (!actor || M.J && (M.J.actor === actor || actor.isPlayer && M.J.isP)) s += M.dollars;
    return s;
  };
  MW.movers = movers;

  // a hand round a stack: the fingers bent under it, the thumb along the top
  // edge; and the same hand on its way there, half open
  (function () {
    const H = CBZ.fpHands;
    if (!H || !H.POSES || H.POSES.clasp) return;
    const th = [[-0.70, -0.30, -0.62], [-0.40, -0.52, -0.75], [-0.20, -0.62, -0.75]];
    H.POSES.clasp = { flex: [[0.30, 0.52, 0.34], [0.28, 0.50, 0.32], [0.30, 0.52, 0.34], [0.34, 0.56, 0.36]], splay: 1.15, thumb: th, cup: 0.004, stub: 0 };
    H.POSES.scoop = { flex: [[0.14, 0.32, 0.20], [0.16, 0.34, 0.22], [0.20, 0.38, 0.24], [0.26, 0.42, 0.28]], splay: 1.1, thumb: th, cup: 0.003, stub: 0 };
  })();

  CBZ.onUpdate && CBZ.onUpdate(91.7, function (dt) {
    dt = Math.min(0.1, Math.max(0, dt || 0));
    if (air.length) stepAir(dt);
    if (soft.length) stepSoft(dt);
    if (falling.length) stepFalling(dt);
    if (slips.length) stepNotes(dt);
    draw();
  });
})();
