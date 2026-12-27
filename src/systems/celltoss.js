/* ============================================================
   systems/celltoss.js — A CELL IS SEARCHED.

   Two officers. One has the man: he is called out, puts his hands on his own
   bars and is patted down (CBZ.verbs.frisk), and stays there with somebody
   behind him. The other goes in and takes the place apart with his hands:
   the pillow is felt along its seam and thrown on the floor, the blanket is
   pulled off after it, the mattress goes up on its edge and an arm goes in
   underneath, he gets down and feels behind the toilet, and what is on the
   shelf is swept off it. What he finds goes in a bag and into his pocket. They
   leave it as it is.

   The bed he lifts is the bed that is drawn there: its bedding is pressed
   flat in the wing's baked geometry for the length of it and one loose set
   (mattress, blanket, pillow) stands in, on a hinge along the wall edge. It
   lies crooked where it was dropped until nobody is looking.

     CBZ.cellToss.run(cell, {n, why, quiet, done}) -> the search | null
     CBZ.cellToss.inmate(n, dt)     brain_prison.js: where the man stands
     CBZ.cellToss.hooks.push(fn(cell, officer, place) -> [item names])
                                    what is hidden there: place is one of
                                    CBZ.cellToss.PLACES, the only list of them
     CBZ.cellToss.keeps(n)          the place this man keeps his, or null: on him
     CBZ.cellToss.live()

   THE OFFICER MAY BE YOU (systems/prisonshift.js). Same bed, same shelf, same
   four places, the same hands; you say what is next and what is taken:
     CBZ.cellToss.byHand(cell, {say}) -> t        the cell is yours to go through
     CBZ.cellToss.ask(t) -> {id, label, sub, x, y, z} | null    what is under your hand
     CBZ.cellToss.go(t, id)         do it          CBZ.cellToss.took(t) -> item name
     CBZ.cellToss.gone(t)           every place done and nothing lying there
     CBZ.cellToss.end(t)            you are finished with it
   Walk off in the middle of something and it is let go of where it is.

   The warden orders yours (prisonwarden.js). Theirs are picked in the working
   hours of the day, the men who carry something and are watched first.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const V3 = THREE.Vector3, _v = new V3(), _box = new THREE.Box3(), _b2 = new THREE.Box3(), _m = new THREE.Matrix4();
  const OB = () => CBZ.officerBody, OF = () => CBZ.officers, g0 = CBZ.game;
  const now = () => (g0 && g0.elapsed) || 0;
  const smooth = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
  const say = (g, l, s) => { if (OF()) OF().say(g, l, s || 1.6); };
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const sfx = (n, x, z, v, ref) => { if (CBZ.worldSfx) CBZ.worldSfx(n, x, z, { ref: ref || 6, volume: v == null ? 0.6 : v, gap: 0.08 }); };
  const root = () => CBZ.prisonRoot || CBZ.scene;
  const hooks = [], PLACES = ["pillow", "bed", "toilet", "shelf"];
  const posOf = (g) => (g === CBZ.player ? g.pos : g.group.position);
  let T = null;                                                   // one cell at a time

  // a point on a cell's front: `t` along it, `off` out of it
  function face(c, t, off) { return c.dx !== 0 ? { x: c.faceX + c.dx * off, z: c.faceZ + t } : { x: c.faceX + t, z: c.faceZ + c.dz * off }; }
  const MW = 0.96, ML = 2.35, MH = 0.18;                          // the mattress (world/cellblock.js bunkRig)

  // ---------------------------------------------------------------- THE BAKED THINGS, PRESSED FLAT
  /* Everything drawn inside a box, wherever the batcher put it. Read a few
     thousand vertices a frame while they walk over: nothing hitches. */
  function* scan(x0, x1, y0, y1, z0, z1) {
    const out = [], list = []; _box.min.set(x0, y0, z0); _box.max.set(x1, y1, z1);
    root().traverseVisible(function (m) {
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry || (m.userData && (m.userData.dynamic || m.userData.mover))) return;
      const p = m.geometry.attributes.position; if (!p || p.isInterleavedBufferAttribute || p.count < 8) return;
      const g = m.geometry; if (!g.boundingBox) { try { g.computeBoundingBox(); } catch (e) { return; } }
      if (!g.boundingBox || !_b2.copy(g.boundingBox).applyMatrix4(m.matrixWorld).intersectsBox(_box)) return;
      list.push(m);
    });
    let n = 0;
    for (const m of list) {
      const p = m.geometry.attributes.position, at = []; if (!p.array || !p.array.length) continue;
      m.updateWorldMatrix(true, false); _m.copy(m.matrixWorld); const e = _m.elements.slice();
      for (let i = 0; i < p.count; i++) {
        if (++n % 7000 === 0) yield null;
        const lx = p.getX(i), ly = p.getY(i), lz = p.getZ(i);
        const x = e[0] * lx + e[4] * ly + e[8] * lz + e[12]; if (x < x0 || x > x1) continue;
        const z = e[2] * lx + e[6] * ly + e[10] * lz + e[14]; if (z < z0 || z > z1) continue;
        const y = e[1] * lx + e[5] * ly + e[9] * lz + e[13]; if (y < y0 || y > y1) continue;
        at.push(i);
      }
      if (at.length) out.push({ m: m, at: at, was: null });
    }
    return out;
  }
  function press(L, y) {
    let did = 0;
    for (const r of L || []) {
      const p = r.m.geometry && r.m.geometry.attributes.position; if (!p || !p.array || p.array.length < 3 || r.was) continue;
      r.was = new Float32Array(r.at.length); r.n = p.count;
      const inv = _m.copy(r.m.matrixWorld).invert(), mw = r.m.matrixWorld;
      for (let k = 0; k < r.at.length; k++) {
        const i = r.at[k]; r.was[k] = p.getY(i);
        _v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(mw); _v.y = y; _v.applyMatrix4(inv); p.setY(i, _v.y);
      }
      send(p, r.at); did += r.at.length;
    }
    return did;
  }
  function raise(L) {
    for (const r of L || []) {
      const p = r.m.geometry && r.m.geometry.attributes.position; if (!r.was) continue;
      if (p && p.array && p.count === r.n) { for (let k = 0; k < r.at.length; k++) p.setY(r.at[k], r.was[k]); send(p, r.at); }
      r.was = null;
    }
  }
  // (only the stretch that moved goes to the card; three clears the ranges itself once they are up)
  function send(p, at) {
    if (p.addUpdateRange) { const a = at[0] * p.itemSize, b = (at[at.length - 1] + 1) * p.itemSize; p.addUpdateRange(a, b - a); }
    p.needsUpdate = true;
  }

  // ---------------------------------------------------------------- THE LOOSE SET
  let SET = null, bedOf = null;                                   // bedOf: the cell whose bed is lying loose
  function soft(w, h, d, r) {
    const g = new THREE.BoxGeometry(w, h, d, 3, 2, 6), p = g.attributes.position, q = new V3();
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); q.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, _v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, _v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, _v.z)));
      _v.sub(q); if (_v.lengthSq() > 1e-9) _v.normalize().multiplyScalar(r); _v.add(q); p.setXYZ(i, _v.x, _v.y, _v.z);
    }
    g.computeVertexNormals(); return g;
  }
  function build() {
    const cl = (c) => new THREE.MeshLambertMaterial({ color: c }), S = SET = { root: new THREE.Group() };
    S.hinge = new THREE.Group(); S.in = new THREE.Group(); S.root.add(S.hinge); S.hinge.add(S.in);
    S.matt = new THREE.Mesh(soft(MW, MH, ML, 0.06), cl(0xb9bdb6)); S.matt.position.y = MH / 2;
    // the ticking it lies on: what you see when it is up
    S.under = new THREE.Mesh(new THREE.PlaneGeometry(MW - 0.12, ML - 0.12).rotateX(Math.PI / 2), cl(0x8f958f)); S.under.position.y = -0.001;
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(MW - 0.14, 0.004, 0.03), S.stripe || (S.stripe = cl(0x6f7c8a))); s.position.set(0, -0.003, -0.8 + i * 0.8); S.in.add(s); }
    S.in.add(S.matt, S.under);
    S.blanket = new THREE.Mesh(soft(MW + 0.04, 0.07, 1.30, 0.03), cl(0x5c6470));
    S.pillow = new THREE.Mesh(soft(0.72, 0.15, 0.40, 0.07), cl(0xe6e9ed));
    S.root.traverse(function (m) { if (m.isMesh) m.castShadow = m.receiveShadow = true; m.userData.dynamic = true; });
    for (const m of [S.blanket, S.pillow]) { m.castShadow = m.receiveShadow = true; m.userData.dynamic = true; }
  }
  // the loose bed laid exactly where the drawn one is
  function lay(t) {
    if (!SET) build();
    const S = SET, b = t.bed, rs = t.rs;
    root().add(S.root); S.root.position.set(b.x - rs * MW / 2, b.top - MH, b.z); S.root.rotation.set(0, 0, 0);
    S.hinge.rotation.set(0, 0, 0); S.in.position.set(rs * MW / 2, 0, 0); S.in.rotation.set(0, 0, 0);
    S.blanket.material.color.setHex(b.blanket != null ? b.blanket : 0x5c6470);
    S.in.add(S.blanket); S.in.add(S.pillow);
    S.blanket.position.set(0, MH + 0.01, 0.55); S.blanket.rotation.set(0, 0, 0); S.blanket.scale.setScalar(1);
    S.pillow.position.set(0, MH + 0.06, -1.0); S.pillow.rotation.set(0, 0, 0);
    bedOf = t.c; t.th = 0; t.om = 0;
  }
  // his own bed again: the drawn one stands up, the loose one is put away
  function make(c) {
    const L = c && c._bedV; if (L) raise(L);
    if (c && c._shelfV) raise(c._shelfV);
    if (c && OF() && OF().tidy) OF().tidy(c.x, c.z, 3.4);
    if (bedOf === c && SET) { for (const m of [SET.root, SET.blanket, SET.pillow]) if (m.parent) m.parent.remove(m); bedOf = null; }
    if (c) c._tossed = 0;
  }
  function world(o) { root().attach ? root().attach(o) : root().add(o); }

  // ---------------------------------------------------------------- WHAT IS LET FALL
  function litterKinds(B) {
    if (B.BUILD.book) return;
    const K = B.kit;
    B.BUILD.book = function () {
      const m = new THREE.Mesh(K.geo("book", () => K.merged([[K.box(0.15, 0.030, 0.21), 0xf0ead8], [K.box(0.156, 0.004, 0.216, 0, 0.017, 0), 0x7a3b2e], [K.box(0.156, 0.004, 0.216, 0, -0.017, 0), 0x7a3b2e], [K.box(0.004, 0.036, 0.216, -0.077, 0, 0), 0x7a3b2e]])), K.vc()); m.userData.rest = 0.02; m.userData.flat = true; return m;
    };
    B.BUILD.cup = function () { const m = new THREE.Mesh(K.geo("cup", () => K.merged([[new THREE.CylinderGeometry(0.042, 0.036, 0.10, 12), 0xdfe6ec]])), K.vc()); m.userData.rest = 0.04; m.userData.sfx = "click"; return m; };
  }

  // ---------------------------------------------------------------- THE SEARCH
  const free = (g) => OF().free(g);
  function outName(n) { const s = n && n.data && n.data.name; return s ? String(s).split(/\s+/)[0].replace(/["']/g, "") : ""; }
  const SN = () => CBZ.prisonSnitch;
  const holds = (n) => !!(n && n !== "player" && SN() && SN().holds && SN().holds(n));

  function run(c, o) {
    o = o || {}; const F = OF(), B = OB();
    if (T || !F || !B || !c || !c.bunk || c.fy || (CBZ.lockdownActive && CBZ.lockdownActive())) return null;
    const n = o.n !== undefined ? o.n : c.player ? "player" : c.owner, door = face(c, (c.oa + c.ob) / 2, 1.25);
    const A = F.nearest(door.x, door.z, 70, (q) => free(q) && q !== o.not); if (!A) return null;
    const W = F.nearest(door.x, door.z, 70, (q) => free(q) && q !== A && q !== o.not);
    // his own man is dealt with only if he is at home; searched while he is out, he hears about it after
    const own = n && n !== "player" && n.group && !n.dead && !n.escaped ? n : null, home = own && Math.hypot(own.group.position.x - c.x, own.group.position.z - c.z) < 9 && !own.cuffed && !own._lawBy;
    if (home && !W) return null;
    // the harder man goes in; the easier one watches
    let a = A, w = W; if (w && F.temper(a).name === "easy" && F.temper(w).name !== "easy") { a = W; w = A; }
    if (bedOf && bedOf !== c) make(bedOf);
    const north = c.dz !== 0, t = {
      c: c, n: n === "player" ? n : home ? own : null, own: own, why: o.why || "", a: a, w: w, t: 0, bed: c.bunk, rs: north ? 1 : c.dx, th: 0, om: 0, found: [], done: o.done || null, quiet: !!o.quiet,
      door: door, mid: (c.oa + c.ob) / 2, side: c.flip ? (-c.half + c.oa) / 2 : (c.ob + c.half) / 2, scans: null, manOut: false, over: false, locked: !!c.locked,
    };
    // is he the kind who keeps it in his bed, or on him
    t.keeps = keeps(own); t.scans = survey(c);
    a._job = job(t, stepA); if (w) w._job = job(t, stepB); if (F.endPost) { F.endPost(a); if (w) F.endPost(w); }
    a._slim = 0.28; if (home) { own._toss = t; t.man = { ph: "wait", t: 0 }; }
    T = t; return t;
  }
  // the drawn things in it that will have to get out of the way, found over a few frames
  function survey(c) {
    const s = c.shelf, north = c.dz !== 0;
    return c._bedV ? null : (function* () {
      const b = c.bunk; c._bedV = yield* scan(b.x - 0.508, b.x + 0.508, b.top - 0.172, b.top + 0.15, b.z - 1.22, b.z + 1.22);
      if (s) { const hx = north ? 0.37 : 0.15, hz = north ? 0.15 : 0.37; c._shelfV = yield* scan(s.x - hx, s.x + hx, s.y + 0.012, s.y + 0.31, s.z - hz, s.z + hz); }
    })();
  }
  /* WHERE HE KEEPS IT. Four men in ten have it on them. The rest have a place,
     each his own, until it is found once: then he finds another. */
  function keeps(n) { return holds(n) && ((n.id | 0) * 37 + 11) % 10 < 6 ? PLACES[((n.id | 0) * 53 + 7 + (n._hideN | 0) * 31) % PLACES.length] : null; }
  // behind the bowl, low, from the open side of it (world/cellblock.js fitOutCell)
  function loo(c) {
    const north = c.dz !== 0, IN = 0.32, x = north ? c.x + (c.hx - 0.55) : c.x - c.dx * (c.hx - IN), z = north ? c.z - c.dz * (c.hz - IN) : c.z + (c.hz - 0.55);
    return { x: x - (north ? 0.27 : 0), y: (c.fy || 0) + 0.32, z: z - (north ? 0 : 0.27), nx: north ? -1 : 0, nz: north ? 0 : -1 };
  }
  function job(t, fn) { return { kind: "toss", step: function (g, dt) { return !t.over && fn(t, g, dt); }, end: function (g) { const B = OB(); if (B) for (const k of ["hands", "bag", "torch"]) B.stop(g, k); if (g === t.a && !t.gone) finish(t); } }; }

  /* He goes to the spot and squares up to it; true once he is there. Inside
     the cell (`near`) the last metre and a half is side-stepped with his face
     to the work: there is no route to a mark against a bed frame. */
  function at(t, g, q, dt, fx, fz, sp, near) {
    if (g === CBZ.player) return t.loose || yours(q, dt, fx, fz);
    const p = g.group.position, d = Math.hypot(q.x - p.x, q.z - p.z);
    if (q.here !== g && d > (near ? 0.07 : 0.30)) {
      q.t = (q.t || 0) + dt;
      if (near && d < 1.5 && CBZ.guardSidle) CBZ.guardSidle(g, q.x, q.z, 1.25, p.x + fx * 4, p.z + fz * 4, dt); else { CBZ.guardWalkTo(g, q.x, q.z, sp || 1.9, dt, 0.14); if (d > 1.6) q.t = 0; }
      if (q.t > (near ? 2.6 : 5) && d < 1.1) q.here = g;
      return false;
    }
    q.here = g; CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, p.x + fx * 4, p.z + fz * 4, 0.0005, dt); return true;
  }
  function next(t, ph) {
    if (t.you) { if (t.undone) t.undone = false; else t.did[t.ph] = true; if (t.ph === "feel") t.did.pillow = t.did.blanket = t.did.lift = true; ph = null; t.s = null; t.loose = false; }
    t.ph = ph; t.pt = 0; t.k = 0; t.q = null;
  }
  // (what is still to be gone through after each place)
  const AFTER = { pillow: "blanket", bed: "loo", toilet: "to", shelf: "out" };
  const after = (t, was) => { const n = AFTER[was]; return n === "to" && !t.c.shelf ? "out" : n; };

  // ---- the one who goes in
  function stepA(t, g, dt) {
    const c = t.c, B = OB(), b = t.bed, p = g.group.position; t.t += dt; t.pt = (t.pt || 0) + dt;
    if (t.t > 120) return false;
    falls(t, dt);
    if (t.scans && t.scans.next().done) t.scans = null;
    if (!t.ph) next(t, "go");
    const ix = -c.dx, iz = -c.dz;                                 // into the cell
    if (t.ph === "go") {
      if (!t.q) t.q = { x: t.door.x, z: t.door.z };
      if (!at(t, g, t.q, dt, ix, iz, t.why === "warden" ? 2.7 : 2.1)) { t.pt = 0; return true; }
      const n = t.n && t.n !== "player" ? t.n : null, there = n && !n.dead && inside(c, n.group.position);
      if (n && !t.manOut && t.pt < 14 || there && !n.cuffed && t.pt < 26) return true;       // (not with him in there)
      if (t.scans) return true;
      if (c.locked && CBZ.cellblock.setDoor) { if (!t.unl) { t.unl = true; const d = face(c, t.mid, 0.04); B.start(g, "keys", { x: d.x, y: 1.04, z: d.z, nx: c.dx, nz: c.dz, onTurn: function () { CBZ.cellblock.setDoor(c, false, true); t.pt = 0; } }); } else if (t.pt > 4) return false; return true; }
      if (t.unl && t.pt < 0.9) return true;
      next(t, "in"); return true;
    }
    if (t.ph === "in") {
      if (!spot(t, g, dt, 0.86, b.z - 0.86)) return true;
      if (onBed(b)) {                                             // somebody is on it
        if (!t.up) { t.up = true; say(g, "Off the bunk.", 1.6); }
        if (t.pt < 6) return true;
        next(t, "loo"); return true;
      }
      if (t.pt < 0.35) return true;
      t.real = press(c._bedV, b.top - 0.174) > 0; if (t.real) lay(t);
      next(t, t.real ? "pillow" : "feel"); return true;
    }
    if (work(t, g, dt)) return true;
    if (t.ph === "bag") {
      CBZ.guardStand(g, dt);
      if (!t.k) { t.k = 1; say(g, pick(["What's this?", "Well, well.", "Got something."]), 1.7); B.start(g, "bag", {}); sfx("cloth", p.x, p.z, 0.4); }
      if (t.pt > 1.9) { t.found = t.found.concat(t.got); t.got = null; next(t, after(t, t.was)); }
    } else if (t.ph === "to") {                                   // the shelf over the sink
      const s = c.shelf; if (!t.q) t.q = { x: s.x + s.nx * 0.68, z: s.z + s.nz * 0.68 };
      if (at(t, g, t.q, dt, -s.nx, -s.nz, 1.9, true)) { if (t.pt0 == null) t.pt0 = t.pt; if (t.pt - t.pt0 > 0.3) { t.pt0 = null; next(t, "shelf"); } }
      else if (t.pt > 7) { t.pt0 = null; next(t, "out"); }
    } else if (t.ph === "out") {
      if (!t.q) { t.q = { x: t.door.x, z: t.door.z }; }
      if (!t.k) { t.k = 1; if (!t.quiet) say(g, t.found.length ? pick(["Look at that.", "Bag it. We're done."]) : pick(["Clean.", "Nothing.", "Clean it up."]), 1.6); }
      if (at(t, g, t.q, dt, c.dx, c.dz) || t.pt > 9) { finish(t); return false; }
    }
    return true;
  }
  // beside the bed, at `z` along it, square to it
  function spot(t, g, dt, dx, z, nx, nz) {
    if (!t.q) t.q = { x: t.bed.x + t.rs * dx, z: z };
    if (at(t, g, t.q, dt, nx == null ? -t.rs : nx, nz || 0, 1.9, true)) return true;
    t.pt = 0; if ((t.q.tt = (t.q.tt || 0) + dt) > 12) next(t, "out"); return false;
  }
  /* THE WORK ITSELF, a place at a time, by whoever is doing it: true while
     this is one of those. Each ends in next(). */
  function work(t, g, dt) {
    const c = t.c, B = OB(), b = t.bed, rs = t.rs, p = posOf(g);
    if (t.ph === "pillow") {                                      // felt along its seam, and on the floor with it
      if (!spot(t, g, dt, 0.86, b.z - 0.86, -rs, -0.12)) return true;
      const u = t.pt, S1 = SET;
      if (!t.k) {
        t.k = 1;
        // the pillow's own place, up off the bed and toward him, and his two hands on the ends of it
        const ends = function (o, s) {
          const pu = t.pt, up = smooth((pu - 0.35) / 0.5), thr = smooth((pu - 1.55) / 0.22), run1 = smooth((pu - 0.9) / 0.3) * (1 - smooth((pu - 1.3) / 0.2)), sq = 0.012 * Math.sin(pu * 13) * up;
          o.p.set(b.x + rs * (0.32 + 0.20 * up + 0.30 * thr), b.top + 0.05 + 0.40 * up + 0.05 * thr, b.z - 1.0 + rs * s * (0.19 - sq - 0.10 * run1 * (s < 0 ? 1 : 0)) + 0.45 * thr);
          o.n.set(rs * 0.3, 0.1, rs * s); o.f.set(-rs, -0.15 - 0.2 * (1 - up), -rs * s * 0.2); o.pose = "hold034"; return pu > 1.80 ? false : undefined;
        };
        t.s = B.start(g, "hands", { lean: 0.80, nod: -0.05, l: (o) => ends(o, 1), r: (o) => ends(o, -1) });
      }
      if (t.s) { t.s.o.lean = u < 0.55 ? 0.80 : 0.22; t.s.o.nod = u < 0.55 ? -0.05 : 0.30; t.s.o.turn = u > 1.5 && u < 1.95 ? 0.5 * rs : 0; }
      if (t.k < 3) {
        if (u > 0.35 && t.k === 1) { t.k = 2; world(S1.pillow); sfx("cloth", b.x, b.z, 0.6); }
        if (t.k === 2) { const up = smooth((u - 0.35) / 0.5), thr = smooth((u - 1.55) / 0.22); S1.pillow.position.set(b.x + rs * (0.20 * up + 0.30 * thr), b.top + 0.06 + 0.40 * up + 0.05 * thr, b.z - 1.0 + 0.45 * thr); S1.pillow.rotation.set(0, 0, -rs * 0.45 * up); }
        if (u > 1.77) { t.k = 3; t.fall = [{ o: S1.pillow, vx: rs * 1.5, vy: 0.7, vz: 1.7, rest: 0.08, rz: -rs * 2.2 }]; }
      }
      if (u > 1.2) slip(t);
      if (u > 2.05) { B.stop(g, "hands"); next(t, t.got ? "bag" : "blanket"); }
    } else if (t.ph === "blanket") {                              // both hands in it, and off
      if (!spot(t, g, dt, 0.86, b.z + 0.15)) return true;
      const pull = smooth((t.pt - 0.45) / 0.55), S1 = SET;
      if (!t.k) {
        t.k = 1; const y0 = b.top + 0.05, f = function (o, s) { const u = smooth((t.pt - 0.45) / 0.55); o.p.set(b.x + rs * (0.38 + 0.30 * u), y0 + 0.30 * Math.sin(Math.PI * Math.min(1, u * 0.8)), b.z + 0.15 + rs * s * 0.16 + 0.42 * u); o.n.set(rs * 0.15, 1, 0); o.f.set(-rs, -0.45, 0); o.pose = "grip"; return t.pt > 1.02 ? false : undefined; };
        t.s = B.start(g, "hands", { lean: 0.76, nod: -0.05, l: (o) => f(o, 1), r: (o) => f(o, -1) });
      }
      if (t.s) { t.s.o.lean = t.pt < 0.5 ? 0.76 : 0.30; t.s.o.turn = t.pt > 0.5 && t.pt < 1.1 ? 0.55 * rs : 0; }
      if (t.pt > 0.45 && t.k === 1) { t.k = 2; world(S1.blanket); sfx("cloth", b.x, b.z, 0.9); t.bx = S1.blanket.position.x; t.by = S1.blanket.position.y; t.bz = S1.blanket.position.z; }
      if (t.k === 2) {                                            // over the rail and down in a heap at the foot of the bed
        const m = S1.blanket, dn = smooth((t.pt - 0.75) / 0.42);
        m.position.set(t.bx + rs * 1.02 * pull, t.by + 0.18 * Math.sin(Math.PI * pull) - (t.by - 0.09) * dn, t.bz + 0.62 * pull);
        m.rotation.set(0, 0.5 * pull * rs, -rs * (0.9 * pull - 0.9 * dn)); m.scale.set(1 - 0.42 * dn, 1 + 1.4 * dn, 1 - 0.40 * dn);
        if (dn >= 1) t.k = 3;
      }
      if (t.pt > 1.45) { B.stop(g, "hands"); next(t, "lift"); }
    } else if (t.ph === "lift") {                                 // up on its edge, an arm in under it, his head down to see
      if (!spot(t, g, dt, 0.86, b.z - 0.05)) return true;
      const UP = 1.02, u = t.pt, S1 = SET;
      if (u > 0.4 && u < 3.55) { t.th = UP * smooth((u - 0.4) / 0.85); t.om = 0; }
      else if (t.th > 0) { t.om += (6.5 * Math.cos(t.th) + 1) * dt; t.th -= t.om * dt; if (t.th <= 0) { if (t.om > 1.1) { sfx("metal_hit", b.x, b.z, 0.30, 7); sfx("cloth", b.x, b.z, 1, 8); t.om *= -0.16; t.th = 0.001; } else { t.th = 0; t.om = 0; } } }
      S1.hinge.rotation.z = rs * t.th; if (u > 3.6) { const s = smooth((u - 3.6) / 0.4); S1.root.rotation.y = 0.075 * s * rs; S1.root.position.z = b.z + 0.07 * s; }
      if (!t.k) {
        // a hand on the free edge: on the side of it while it lies flat, round under it as it comes up
        const edge = function (o, dz) {
          const cs = Math.cos(t.th), sn = Math.sin(t.th), k = smooth(t.th / 0.5), r = MW * (0.985 - 0.03 * k), h = 0.11 - 0.125 * k;
          o.p.set(b.x + rs * (r * cs - h * sn - MW / 2), b.top - MH + r * sn + h * cs, b.z + dz);
          o.n.set(rs * ((1 - 0.7 * k) * cs + k * sn), (1 - 0.7 * k) * sn - k * cs, 0); o.f.set(-rs * cs, -sn - 0.25 * (1 - k), 0); o.pose = "hold034";
        };
        t.k = 1; t.s = B.start(g, "hands", { lean: 0.86, nod: -0.05,
          l: function (o) { if (t.pt > 3.55) return false; edge(o, -0.05 + rs * 0.24); },
          r: function (o) {                                       // helps it up, then goes in under
            if (t.pt > 3.4 || t.holding) return false; if (t.pt < 1.35) { edge(o, -0.05 - rs * 0.24); return; }
            const s = smooth((t.pt - 1.35) / 0.3), w = Math.sin((t.pt - 1.65) * 2.5); o.p.set(b.x + rs * (0.34 - 0.10 * s), b.top - 0.115 + 0.012 * Math.sin(t.pt * 11), b.z - 0.05 - rs * 0.20 + 0.27 * w); o.n.set(0, 1, 0); o.f.set(-rs, -0.05, 0.25 * w); o.pose = "plant";
          } });
        sfx("cloth", b.x, b.z, 0.8);
      }
      if (t.s) { const lo = u > 1.3 && u < 3.35; t.s.o.low = lo; t.s.o.lean = lo ? 0.66 : u < 0.5 ? 0.86 : 0.42; t.s.o.nod = lo ? -0.15 : 0; }
      if (u > 1.9 && t.k === 1) { t.k = 2; look(t, "bed", b.x + rs * 0.20, b.top - MH + 0.02, b.z - 0.10); }
      // (yours stays up on one hand while the other goes in for it)
      t.holding = !!t.you && !!t.got && t.k === 2 && u > 2.5; if (t.holding) t.pt = 2.5;
      else if (u > (t.got ? 2.6 : 3.4) && t.k === 2) { t.k = 3; t.pt = Math.max(t.pt, 3.4); }
      if (t.pt > 4.35) { B.stop(g, "hands"); next(t, t.got ? "bag" : after(t, "bed")); }
    } else if (t.ph === "feel") {                                 // pressed along with both palms, end to end
      if (!spot(t, g, dt, 0.86, b.z - 0.40)) return true;
      if (!t.k) {
        t.k = 1; const f = function (o, s) { const w = Math.sin(t.pt * 1.7), q = Math.abs(Math.sin(t.pt * 5.1)); o.p.set(b.x + rs * 0.32, b.top + 0.045 + 0.03 * q, b.z - 0.40 + rs * s * 0.17 + 0.25 * w); o.n.set(0, 1, 0); o.f.set(-rs, -0.1, 0); o.pose = "plant"; };
        B.start(g, "hands", { lean: 0.84, nod: -0.05, l: (o) => f(o, 1), r: (o) => f(o, -1) }); sfx("cloth", b.x, b.z, 0.6);
      }
      if (t.pt > 1.6 && t.k === 1) { t.k = 2; look(t, "bed", b.x + rs * 0.22, b.top + 0.02, b.z - 0.20); if (!t.got) look(t, "pillow", b.x + rs * 0.22, b.top + 0.02, b.z - 0.70); }
      if (t.pt > 3.2) { B.stop(g, "hands"); if (t.was === "pillow") t.was = "bed"; next(t, t.got ? "bag" : after(t, "bed")); }
    } else if (t.ph === "loo") {                                  // down on his haunches, and an arm in behind the bowl
      const L = t.loo || (t.loo = loo(c)); if (!t.q) t.q = { x: L.x + L.nx * 0.56, z: L.z + L.nz * 0.56 };
      if (!at(t, g, t.q, dt, -L.nx, -L.nz, 1.9, true)) { t.pt = 0; if ((t.q.tt = (t.q.tt || 0) + dt) > 7) next(t, after(t, "toilet")); return true; }
      if (!t.k) {
        t.k = 1; const rx = L.nz, rz = -L.nx;                       // (his right as he faces it)
        t.s = B.start(g, "hands", { lean: 0.62, nod: 0.10, low: true, r: function (o) {
          const u = t.pt, s = smooth((u - 0.35) / 0.35), w = Math.sin((u - 0.6) * 4.2) * s; if (u > 1.75) return false;
          o.p.set(L.x + L.nx * 0.16 * (1 - s) + rx * 0.10 * w, L.y + 0.05 * (1 - s) + 0.05 * Math.abs(w), L.z + L.nz * 0.16 * (1 - s) + rz * 0.10 * w); o.n.set(rx, 0.35, rz); o.f.set(-L.nx, -0.25, -L.nz); o.pose = "plant";
        } });
      }
      if (t.pt > 0.75 && t.k === 1) { t.k = 2; sfx("metal_hit", L.x, L.z, 0.22, 5); }
      if (t.pt > 1.35 && t.k === 2) { t.k = 3; look(t, "toilet", L.x + L.nx * 0.24, (c.fy || 0) + 0.02, L.z + L.nz * 0.24); }
      if (t.s && t.pt > 1.75) { t.s.o.low = false; t.s.o.lean = 0.1; }
      if (t.pt > 2.15) { B.stop(g, "hands"); next(t, t.got ? "bag" : after(t, "toilet")); }
    } else if (t.ph === "shelf") {
      const s = c.shelf;
      if (t.you) { if (!t.q) t.q = { x: s.x + s.nx * 0.68, z: s.z + s.nz * 0.68 }; if (!at(t, g, t.q, dt, -s.nx, -s.nz)) { t.pt = 0; return true; } }
      sweep(t, g, dt, b);
    } else return false;
    return true;
  }
  // what he had in the pillow drops out of the slip, where the pillow was
  function slip(t) { const b = t.bed; if (!t.felt) { t.felt = true; look(t, "pillow", b.x + t.rs * 0.10, b.top + 0.02, b.z - 0.92); } }
  // everything on the shelf, along it and off the end
  function sweep(t, g, dt, b) {
    const c = t.c, s = c.shelf, B = OB(), n = c.dz !== 0, ax = n ? 1 : 0, az = n ? 0 : 1, half = 0.33;
    if (!t.you) { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, g.group.position.x - s.nx * 4, g.group.position.z - s.nz * 4, 0.001, dt); }
    // from his right to his left
    const rx = s.nz, rz = -s.nx, sg = rx * ax + rz * az > 0 ? 1 : -1;
    if (!t.k) {
      t.k = 1; t.items = [];
      if (press(c._shelfV, s.y - 0.007) > 0) {                    // (down inside the board)
        litterKinds(B);
        const put = function (kind, along, y) { const o = B.take(kind); o.scale.setScalar(1); o.quaternion.set(0, 0, 0, 1); o.position.set(s.x + ax * along, s.y + y, s.z + az * along); root().add(o); t.items.push({ o: o, along: along * sg, y: y }); };
        if (s.mug) put("cup", -0.24, 0.065);
        if (s.books) { put("book", 0.02, 0.035); put("book", 0.03, 0.071); put("book", 0.20, 0.035); }
      }
      t.s = B.start(g, "hands", { lean: 0.16, nod: -0.12,
        r: function (o) { const u = smooth((t.pt - 0.35) / 0.8), a = sg * (half - 0.49 * u); if (t.pt > 1.25) return false; o.p.set(s.x + ax * a + s.nx * 0.04, s.y + 0.09, s.z + az * a + s.nz * 0.04); o.n.set(rx, 0.1, rz); o.f.set(-s.nx, 0.02, -s.nz); o.pose = "plant"; },
        l: function (o) { if (t.pt > 1.9) return false; o.p.set(s.x - rx * 0.30 + s.nx * 0.16, s.y - 0.03, s.z - rz * 0.30 + s.nz * 0.16); o.n.set(s.nx, 0.9, s.nz); o.f.set(-s.nx, -0.1, -s.nz); o.pose = "plant"; } });
    }
    if (t.s) t.s.o.turn = t.pt > 0.4 && t.pt < 1.3 ? 0.34 : 0;
    const u = smooth((t.pt - 0.35) / 0.8), a = half - 0.49 * u;            // (what is ahead of his hand is pushed along by what it meets)
    for (let i = t.items.length - 1; i >= 0; i--) {
      const q = t.items[i]; if (t.pt < 0.36 || a > q.along + 0.10) continue;
      t.items.splice(i, 1); OF().drop(q.o, q.o.position.x, q.o.position.y, q.o.position.z, s.nx * (0.7 + 0.5 * Math.random()) - rx * 0.9, 0.5, s.nz * (0.7 + 0.5 * Math.random()) - rz * 0.9, c.fy || 0, 150);
      sfx("cloth", s.x, s.z, 0.3);
    }
    if (t.k === 1 && t.pt > 1.5) { t.k = 2; look(t, "shelf", s.x + s.nx * 0.05, s.y + 0.012, s.z + s.nz * 0.05); }
    if (t.pt > 1.95) { B.stop(g, "hands"); t.was = "shelf"; next(t, t.got ? "bag" : "out"); }
  }
  // small free fall for the pillow
  function falls(t, dt) {
    const L = t.fall; if (!L) return;
    for (const q of L) {
      if (q.down) continue; q.vy -= 9.8 * dt; const o = q.o; o.position.x += q.vx * dt; o.position.y += q.vy * dt; o.position.z += q.vz * dt; o.rotation.z += q.rz * dt;
      if (o.position.y <= q.rest) { o.position.y = q.rest; if (q.vy < -1.5) { q.vy *= -0.18; q.vx *= 0.35; q.vz *= 0.35; q.rz *= 0.2; sfx("cloth", o.position.x, o.position.z, 0.5); } else { q.down = true; o.rotation.z = Math.round(o.rotation.z / Math.PI) * Math.PI + 0.06; } }
    }
  }
  // is there anything in it: what other files hid there, and what the man keeps there. It lies at x, y, z
  function look(t, place, x, y, z) {
    // (let fall on it before you had it: it is still under there)
    if (t.under && place === "bed") { t.got = t.under; t.under = null; t.lies = { x: x, y: y, z: z }; t.was = place; lie(t); return; }
    let got = []; t.his = null;
    for (const h of hooks) { try { const r = h(t.c, t.a, place); if (r && r.length) got = got.concat(r); } catch (e) {} }
    // (an easy officer pats and lets it lie as often as not)
    if (t.keeps === place && holds(t.own) && (t.you || !(OF().temper(t.a).name === "easy" && ((t.own.id | 0) + ((now() / 60) | 0)) % 2))) { got = got.concat(SN().strip(t.own, t.you)); t.own._hideN = (t.own._hideN | 0) + 1; t.his = got.slice(); }
    t.got = got.length ? got : null; t.was = place;
    if (t.you && t.got) { t.lies = { x: x, y: y, z: z }; lie(t); }
  }

  // ---- the one who has the man
  function stepB(t, g, dt) {
    const c = t.c, m = t.man, n = t.n, p = g.group.position; t.bt = (t.bt || 0) + dt;
    if (!n || n === "player" || !m || n.dead || n.escaped || n.cuffed || n._lawBy) {
      // nobody to hold: he stands in the mouth of it with his back to the cell
      if (!t.bq) t.bq = face(c, t.side, 1.15);
      if (at(t, g, t.bq, dt, c.dx, c.dz)) CBZ.guardLookAt(g, p.x + c.dx * 5 + c.dz * Math.sin(t.bt * 0.6) * 5, p.z + c.dz * 5 + c.dx * Math.sin(t.bt * 0.6) * 5);
      return true;
    }
    const q = n.group.position;
    if (m.ph === "wait" || m.ph === "out") {
      if (!t.bq) t.bq = face(c, t.side, 1.95);
      const there = at(t, g, t.bq, dt, -c.dx, -c.dz, 2.3); CBZ.guardLookAt(g, q.x, q.z);
      if (m.ph === "wait" && (there || Math.hypot(p.x - t.door.x, p.z - t.door.z) < 2.6)) {
        m.ph = "out"; m.t = 0; const s = outName(n); say(g, (s ? s + ". " : "") + pick(["Step out. Hands on the bars.", "Out. Face the bars."]), 2.1);
        // a man who has something to lose, and the nerve for it, will not
        m.no = holds(n) && ((n.ratings && n.ratings.fighting) || 40) > 62 && ((n.id | 0) * 13) % 10 < 5;
      } else if (m.ph === "out") {
        m.t += dt;
        if (m.t > 5 && !m.again) { m.again = true; say(g, m.no ? "I won't ask again." : "Move.", 1.4); }
        if (m.t > (m.no ? 8 : 16)) { const PB = CBZ.prisonBrain; t.manOut = true; release(t); if (PB && PB.beginCase) { g._job = null; PB.beginCase(g, n, "refuse"); return false; } }
      }
      return true;
    }
    t.manOut = true;
    if (m.ph === "wall") {                                         // hands on him, head to ankle
      const V = CBZ.verbs;
      if (!m.pat) { m.t += dt; if (m.t > 0.7 && V && V.frisk) { m.pat = V.frisk(g, n, { far: true, onEnd: function () { m.patted = true; } }) || true; if (m.pat === true) m.patted = true; m.t = 0; } else if (!V || !V.frisk) m.pat = m.patted = true; if (!m.pat) { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, q.x, q.z, 0.001, dt); } return true; }
      m.t += dt;
      if (!m.patted && m.t < 7) return true;                       // (the verb has them both)
      if (!m.told) {
        m.told = true; m.ph = "wall2"; t.bq = null;
        if (holds(n) && !t.keeps) { const got = SN().strip(n); if (got.length) { t.found = t.found.concat(got); say(g, "On you? Really?", 1.7); const B = OB(); if (B) B.start(g, "bag", {}); } }
      }
      return true;
    }
    if (!t.bq) t.bq = face(c, t.side, 1.75);
    if (at(t, g, t.bq, dt, -c.dx, -c.dz)) { const s = Math.sin(t.bt * 0.5) > 0.55; CBZ.guardLookAt(g, s ? c.x : q.x, s ? c.z : q.z); }
    return true;
  }

  // ---- the man himself (brain_prison.js inmateThink): a pace, 0 to stand, null = his own
  function inmate(n, dt) {
    const t = n._toss; if (!t) return null;
    const m = t.man, p = n.group.position, tg = n.target, c = t.c;
    if (t.over || !m || n.cuffed || n._lawBy || n.aiState === "fight" || t !== T) { release(t, n); return null; }
    if (m.ph === "wait" || (m.ph === "out" && (m.no || m.t < 0.6))) {
      if (m.ph === "wait") return null;
      if (tg && tg.set) tg.set(p.x, 0, p.z); const w = t.you ? CBZ.player.pos : t.w && t.w.group.position; if (w) { n._faceYaw = Math.atan2(w.x - p.x, w.z - p.z); n._faceTTL = 0.3; } return 0;
    }
    n.pause = 0; n.social = null; n._goHome = null; if (n.aiState !== "wander") { n.aiState = "wander"; n.aiTimer = 2; }
    if ((n._propSeat || n._propBed) && CBZ.propStand) { try { CBZ.propStand(n); } catch (e) {} n._bunkGiveUp = Math.max(n._bunkGiveUp || 0, 60); return 0; }
    const w = m.at || (m.at = face(c, t.side, 0.62)), d = Math.hypot(w.x - p.x, w.z - p.z);
    if (m.ph === "out") {
      if (d > 0.34) { if (tg && tg.set) tg.set(w.x, 0, w.z); return 1.7; }
      m.ph = "wall"; m.t = 0;
    }
    if (tg && tg.set) tg.set(p.x, 0, p.z);
    n._faceYaw = Math.atan2(-c.dx, -c.dz); n._faceTTL = 0.3;
    // hands on the bars, over his head, feet back
    const B = OB(), hs = CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(n);
    if (B && !hs && !B.on(n, "hands")) B.start(n, "hands", { keep: (q) => q._toss === t && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(q)), lean: 0.12, nod: 0.22, l: (o) => bar(o, n, c, 1), r: (o) => bar(o, n, c, -1) });
    return 0;
  }
  function bar(o, n, c, s) {
    const p = n.group.position, lx = -c.dz, lz = c.dx;                // (his left as he faces in: -d turned)
    const fx = c.dx !== 0 ? c.faceX + c.dx * 0.07 : p.x, fz = c.dz !== 0 ? c.faceZ + c.dz * 0.07 : p.z;
    o.p.set(fx + lx * 0.27 * s, (p.y || 0) + 1.52, fz + lz * 0.27 * s); o.n.set(c.dx, 0.1, c.dz); o.f.set(lx * 0.12 * s, 1, lz * 0.12 * s); o.pose = "plant";
  }
  function release(t, n) { n = n || t.n; if (n && n !== "player" && n._toss === t) { n._toss = null; const B = OB(); if (B) B.stop(n, "hands"); if (n.char) { n.char.handsUp = false; } } }

  function finish(t) {
    if (t.gone) return; t.gone = true; t.over = true; t.a._slim = 0; if (t.you) leave(t);
    // whatever was in the air is on the floor
    if (t.fall) for (const q of t.fall) if (!q.down) q.o.position.y = q.rest;
    if (t.items) for (const q of t.items) OF().drop(q.o, q.o.position.x, q.o.position.y, q.o.position.z, 0, 0, 0, t.c.fy || 0, 150);
    if (SET && t.real) {
      SET.hinge.rotation.z = 0;
      if (t.ph === "pillow" && t.k === 2) SET.pillow.position.y = 0.08;
      if (t.ph === "blanket" && t.k === 2) heap(t);
    }
    t.c._tossed = now() + 0.01;
    const n = t.n === "player" ? null : t.own, w = t.w, held = t.man && t.man.ph !== "wait" && (!t.you || !!n && n._toss === t); release(t);
    for (const g of [t.a, w]) if (g && g._job && g._job.kind === "toss") { g._job = null; g._returning = true; const B = OB(); if (B) B.stop(g, "hands"); }
    if (T === t) T = null; lastT = now();
    if (n && !n.dead && !n.escaped && !n.cuffed && !n._lawBy) {
      if (t.found.length && w && !w.dead && !(w.ko > 0) && CBZ.prisonBrain && CBZ.prisonBrain.beginCase) { try { CBZ.prisonBrain.beginCase(w, n, "report"); } catch (e) {} }
      else if (held) { if (w && !t.quiet) say(w, "Back inside.", 1.4); else if (t.you && g0.state === "playing") t.say("Back inside.", 1.3); if (CBZ.cellblock.sendHome) CBZ.cellblock.sendHome(n); }
      if (!t.found.length && held && n.stress != null) n.stress = Math.min(1, n.stress + 0.1);
    }
    if (t.unl && t.locked && CBZ.cellblock.setDoor && !inside(t.c, CBZ.player.pos)) CBZ.cellblock.setDoor(t.c, true);
    if (t.done) t.done(t.found);
  }
  // ---------------------------------------------------------------- YOU GO IN
  const _d = new V3();
  /* Your feet: the last step to where any officer stands for it, and still
     there while your hands are busy. Pushing off (youTick) ends it. */
  function yours(q, dt, fx, fz) {
    const P = CBZ.player, p = P.pos, ch = CBZ.playerChar; if (q.px == null) { q.px = p.x; q.pz = p.z; }       // (his own line there: the bed frame would hold him off it)
    const d = Math.hypot(q.x - q.px, q.z - q.pz), k = d < 0.03 ? 1 : Math.min(1, 1.9 * dt / d);
    if (k === 1) q.here = true;
    p.x = q.px += (q.x - q.px) * k; p.z = q.pz += (q.z - q.pz) * k;
    if (ch && ch.group) {
      const want = Math.atan2(fx, fz), y = ch.group.rotation.y; let a = want - y; a = Math.atan2(Math.sin(a), Math.cos(a)); q.t = (q.t || 0) + dt;
      ch.group.position.x = p.x; ch.group.position.z = p.z; ch.group.rotation.y = y + a * (1 - Math.exp(-11 * dt));
      // through his eyes they go to the work once, and are yours again
      if (CBZ.fpsActive && CBZ.fpsActive() && CBZ.fps && CBZ.cam && q.t < 0.7) { const e = 1 - Math.exp(-5 * dt); let b = Math.atan2(-fx, -fz) - CBZ.cam.yaw; b = Math.atan2(Math.sin(b), Math.cos(b)); CBZ.cam.yaw += b * e; CBZ.fps.fp += (-0.85 - CBZ.fps.fp) * e; }
    }
    return !!q.here;
  }
  function byHand(c, o) {
    if (T || !c || !c.bunk || c.fy || !OB() || !CBZ.playerChar) return null;
    if (bedOf && bedOf !== c) make(bedOf); else if (c._tossed) make(c);
    const n = c.owner, own = n && n !== "player" && n.group && !n.dead && !n.escaped ? n : null, north = c.dz !== 0;
    const t = { c: c, you: true, a: CBZ.player, w: null, n: own, own: own, why: "you", t: 0, pt: 0, ph: null, did: {}, bed: c.bunk, rs: north ? 1 : c.dx, th: 0, om: 0, found: [], done: null, quiet: true, say: (o && o.say) || function () {},
      door: face(c, (c.oa + c.ob) / 2, 1.25), mid: (c.oa + c.ob) / 2, side: c.flip ? (-c.half + c.oa) / 2 : (c.ob + c.half) / 2, manOut: true, over: false, keeps: keeps(own), scans: survey(c), push: 0 };
    T = t; return t;
  }
  // his own man, still in there
  function inThere(t) { const n = t.own; return n && !n.dead && !n.escaped && !n.cuffed && !(n.ko > 0) && !(t.man && t.man.ph === "wall") && inside(t.c, n.group.position) ? n : null; }
  const WORDS = { pillow: "Check the pillow", blanket: "Pull the blanket", lift: "Lift the mattress", feel: "Feel the bed", loo: "Behind the toilet", shelf: "Search the shelf" };
  const bedStep = (t) => (t.did.pillow ? t.did.blanket ? t.did.lift ? null : "lift" : "blanket" : t.real === false ? "feel" : "pillow");
  const _ask = { id: "", label: "", sub: "", x: 0, y: 0, z: 0 };
  function ask(t) {
    if (!t || t.over || (t.ph && !t.holding)) return null;
    const c = t.c, p = CBZ.player.pos, b = t.bed, A = _ask; if (Math.abs((p.y || 0) - (c.fy || 0)) > 1.2) return null;
    if (t.got && t.lies) { if (!t.holding && Math.hypot(t.lies.x - p.x, t.lies.z - p.z) > 1.7) return null; A.id = "take"; A.label = "Take"; A.sub = t.got[0]; A.x = t.lies.x; A.y = t.lies.y + 0.05; A.z = t.lies.z; return A; }
    A.sub = ""; const n = inThere(t);
    if (n) { const q = n.group.position; if (Math.hypot(q.x - p.x, q.z - p.z) > 3.4 || (t.man && t.man.t < (t.man.no ? 3.2 : 6))) return null; A.id = "man"; A.label = "Order him out"; A.x = q.x; A.y = (q.y || 0) + 1.45; A.z = q.z; return A; }
    if (!inside(c, p)) return null;
    // whichever of them you are nearest to, and turned to
    let id = null, bd = 1.9; const L = t.loo || (t.loo = loo(c)), cam = CBZ.camera, bs = bedStep(t); if (cam) cam.getWorldDirection(_d);
    const by = function (k, x, y, z) { const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz), f = Math.hypot(_d.x, _d.z) || 1, s = l * (l < 0.3 || (dx * _d.x + dz * _d.z) / (l * f) > 0.4 ? 0.7 : 1.35); if (s < bd) { bd = s; id = k; A.x = x; A.y = y; A.z = z; } };
    if (bs) by(bs, b.x + t.rs * 0.40, b.top + 0.08, bs === "pillow" ? b.z - 0.95 : bs === "blanket" ? b.z + 0.2 : b.z - 0.05);
    if (!t.did.loo) by("loo", L.x, L.y, L.z);
    if (c.shelf && !t.did.shelf) by("shelf", c.shelf.x, c.shelf.y, c.shelf.z);
    if (!id) return null; A.id = id; A.label = WORDS[id]; return A;
  }
  function go(t, id) {
    if (!t || t.over || (t.ph && id !== "take")) return false;
    if (id === "man") {
      const n = inThere(t), again = !!t.man; if (!n) return false;
      if ((n._propSeat || n._propLie || n._propBed) && CBZ.rest && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} }
      // a man who has something in there, and the nerve for it, will not, the first time
      const no = !again && !!t.keeps && ((n.ratings && n.ratings.fighting) || 40) > 62 && ((n.id | 0) * 13) % 10 < 5;
      n._toss = t; t.man = { ph: "out", t: 0, no: no, again: again };
      const s = outName(n); t.say(again ? "I won't ask again. Out." : (s ? s + ". " : "") + pick(["Step out. Hands on the bars.", "Out. Face the bars."]), 2.1); return true;
    }
    if (!WORDS[id]) return false;
    if (id !== "loo" && id !== "shelf") {
      while (t.scans) if (t.scans.next().done) t.scans = null;
      if (onBed(t.bed)) { t.say("Off the bunk.", 1.5); for (const n of CBZ.npcs || []) if (n && n.group && (n._propLie || n._propBed) && CBZ.rest && CBZ.rest.up && Math.hypot(n.group.position.x - t.bed.x, n.group.position.z - t.bed.z) < 1.4) try { CBZ.rest.up(n); } catch (e) {} return false; }
      if (t.real == null) { t.real = press(t.c._bedV, t.bed.top - 0.174) > 0; if (t.real) lay(t); else id = "feel"; }
    } else while (t.scans) if (t.scans.next().done) t.scans = null;
    t.ph = id; t.pt = 0; t.k = 0; t.q = null; t.push = 0; t.loose = false; t.felt = false; return true;
  }
  // the thing itself, lying where he left it
  function lie(t) {
    const B = OB(), L = t.lies; unlie(t); if (!t.got || !t.got.length || !B.thing) return;
    const o = t.thing = B.thing(t.got[0]); root().add(o); o.scale.setScalar(1); o.position.set(L.x, L.y + 0.012, L.z); o.rotation.set(Math.PI / 2, 0, 0.7);
  }
  function unlie(t) { if (t.thing) { OB().put(t.thing); t.thing = null; } }
  // out of its place and into your hand
  function took(t) {
    if (!t || !t.got) return null; const it = t.got.shift(); t.found.push(it); unlie(t);
    if (t.got.length) lie(t); else { t.got = null; t.lies = null; }
    return it;
  }
  const gone = (t) => !!t && !t.ph && !t.got && !bedStep(t) && !!t.did.loo && (!t.c.shelf || !!t.did.shelf);
  // your hand is back at your side: what you were in the middle of drops
  function stopWork(t) {
    const B = OB(), S = SET; t.push = 0;
    if (t.ph === "shelf") return;                                 // (the arm is already along it)
    if (t.ph === "lift") {
      if (t.th > 0) {
        if (t.k < 2 || t.got) t.undone = true; if (t.got) { t.under = t.got; t.got = null; unlie(t); }
        t.holding = false; t.loose = true; t.k = 3; t.pt = Math.max(t.pt, 3.56); return;
      }
    } else if (t.ph === "pillow" && t.k === 2) { slip(t); t.did.pillow = true; t.fall = [{ o: S.pillow, vx: t.rs * 0.9, vy: 0, vz: 0.4, rest: 0.08, rz: -t.rs * 1.6 }]; }
    else if (t.ph === "blanket" && t.k === 2) { t.did.blanket = true; heap(t); }
    B.stop(CBZ.player, "hands"); t.ph = null; t.k = 0; t.q = null; t.s = null;
  }
  function heap(t) { SET.blanket.position.set(t.bx + t.rs * 1.02, 0.09, t.bz + 0.62); SET.blanket.rotation.set(0, 0.5 * t.rs, 0); SET.blanket.scale.set(0.58, 2.4, 0.60); }
  function youTick(t, dt) {
    if (t.scans && t.scans.next().done) t.scans = null;
    falls(t, dt); t.t += dt;
    const m = t.man, n = t.own;
    if (m && n) {
      m.t += dt;
      if (m.no && m.t > 1.4 && !m.said) { m.said = true; say(n, pick(["For what?", "Nah. I'm good here.", "You got no reason."]), 2); }
    }
    if (!t.ph) return;
    const P = CBZ.player;
    t.push = (P.speed || 0) > 1.2 && t.q && t.q.here ? t.push + dt : 0;
    if (t.push > 0.35 && !t.loose) { stopWork(t); if (!t.ph) return; }
    t.pt += dt; work(t, P, dt);
  }
  // done with it, or taken off it: what you left lying he has back
  function leave(t) {
    const B = OB(); if (B) B.stop(CBZ.player, "hands"); unlie(t); t.got = t.got || t.under;
    if (t.got && t.his && t.own && t.own.loadout && t.own.loadout.items) for (const it of t.got) if (t.his.indexOf(it) >= 0) t.own.loadout.items.push(it);
    t.got = null;
  }

  // is anybody lying or sitting on this bed
  function onBed(b) {
    const on = (p) => p && Math.abs(p.x - b.x) < 0.52 && Math.abs(p.z - b.z) < 1.25 && Math.abs((p.y || 0) - (b.fy || 0)) < 1.4;
    if (on(CBZ.player && CBZ.player.pos)) return true;
    for (const n of CBZ.npcs || []) if (n && n.group && n.group.visible && !n.dead && on(n.group.position)) return true;
    return false;
  }
  function inside(c, p) { return p && Math.abs(p.x - c.x) < c.hx && Math.abs(p.z - c.z) < c.hz && Math.abs((p.y || 0) - (c.fy || 0)) < 1.6; }

  // ---------------------------------------------------------------- WHY, AND WHEN
  let lastT = 0, slow = 0;
  function seen(c) {
    const p = CBZ.player && CBZ.player.pos; if (!p) return false;
    const d = Math.hypot(p.x - c.x, p.z - c.z); if (d > 26) return false; if (d < 4) return true;
    const cam = CBZ.camera; if (!cam) return true; cam.getWorldDirection(_v); return (_v.x * (c.x - cam.position.x) + _v.z * (c.z - cam.position.z)) / d > -0.1;
  }
  function choose() {
    const CB = CBZ.cellblock, p = CBZ.player && CBZ.player.pos; if (!CB || !CB.v2 || !p) return null;
    let best = null, bs = 0;
    for (const c of CB.cells) {
      const n = c.owner; if (c.fy || c.player || c.locked || !n || n === "player" || n.dead || n.escaped || n.cuffed || n._lawBy || n.ko > 0 || !n.group.visible || c.blown || n._toss) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z); if (d > 30 || (c._tossedAt && now() - c._tossedAt < 600)) continue;
      // somebody they have their eye on, and one who is in there
      const s = 1 + (holds(n) ? 1.6 : 0) + (inside(c, n.group.position) ? 1.5 : 0) + (n._stickN ? 1 : 0) + Math.random() * 1.6; if (s > bs) { bs = s; best = c; }
    }
    return best;
  }
  function tick() {
    const c = bedOf;
    if (c && !T) {
      // somebody gets into it, or nobody is looking any more
      if (onBed(c.bunk) || (!seen(c) && now() - (c._tossed || 0) > 20)) make(c);
    }
    const S = CBZ.prisonSchedule; if (T || !S || !S.enabled() || g0.state !== "playing" || S.countLive() || S.searching()) return;
    if (CBZ.prisonShift && CBZ.prisonShift.tossing()) return;                              // (that one is yours)
    if (CBZ.lockdownActive && CBZ.lockdownActive() || CBZ.lawSerious && CBZ.lawSerious()) return;
    const h = S.hour(); if (!((h > 8.6 && h < 11.4) || (h > 13.4 && h < 17.2) || (h > 18.6 && h < 20.2)) || now() - lastT < 170 || now() < 60) return;
    if (Math.random() > 0.16) return;
    const k = choose(); if (k && run(k, { why: "round" })) k._tossedAt = now();
  }
  function reset() {
    if (T) { const t = T; t.quiet = true; t.done = null; t.found = []; t.n = null; finish(t); }
    if (bedOf) make(bedOf); T = null; lastT = 0;
    const CB = CBZ.cellblock; if (CB && CB.cells) for (const c of CB.cells) { if (c._shelfV) raise(c._shelfV); c._tossedAt = 0; }
    for (const n of CBZ.npcs || []) if (n) n._toss = null;
  }
  const newRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher(0.5) : null;
  CBZ.onUpdate(19.25, function (dt) {
    if (!g0 || g0.mode !== "escape") return;
    if (newRun && newRun()) reset();
    if (T && T.you) { if (T.a.dead || g0.role !== "cop") finish(T); else youTick(T, dt); }
    else if (T && (CBZ.lockdownActive && CBZ.lockdownActive() || T.a.dead || T.a.ko > 0 || !T.a._job || T.a._job.kind !== "toss")) finish(T);
    slow -= dt; if (slow > 0) return; slow = 2; tick();
  });
  if (CBZ.jailBoost && CBZ.jailBoost.onStateExit) CBZ.jailBoost.onStateExit(reset, ["title", "won", "lost"]);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { T = null; bedOf = null; if (SET) for (const m of [SET.root, SET.blanket, SET.pillow]) if (m.parent) m.parent.remove(m); });

  CBZ.cellToss = { run: run, inmate: inmate, hooks: hooks, PLACES: PLACES, keeps: keeps, byHand: byHand, ask: ask, go: go, took: took, gone: gone, end: finish, live: function () { return T; }, make: make, reset: reset };
})();
