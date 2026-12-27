/* ============================================================
   systems/prisoncell.js: A MAN IN HIS OWN CELL.

   Out of bed he went straight to the door, and at night he stood at the bars
   until the lights went. The bunk he slept in, the basin and the shelf over it
   were scenery.

   MORNING. The man on the bottom rack makes his bed: along it from the foot to
   the pillow with the blanket in his fists (the cloth he slept under,
   systems/bedcover.js, comes up behind his hands), then the side tucked in and
   the wrinkles out. Some never do. There is one basin and two men, so one waits
   his turn: teeth or a shave at the mirror, then water on his face.
   EVENING. Home from the yard until lights out he writes a letter, or reads, on
   the edge of his bunk; or he gets down on the floor and works.
   Which of these is his is his own (trait), the same every day.

   YOU can wash (it clears a head that has been rung) and make a bed.

   Runs on the engine in systems/prisonlife.js. In here he is not walked by the
   navigator: a cell is four steps across, and he knows it in the dark.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.prisonLife) return;
  const A = CBZ.prisonLife, HALF = Math.PI / 2, PI = Math.PI;
  const trait = A.trait, sfx = A.sfx, rnd = Math.random;
  const c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sm = (v) => { v = c01(v); return v * v * (3 - 2 * v); };
  const mix = (a, b, t) => a + (b - a) * t;
  const LP = () => CBZ.lifePose;
  const RIM = 1.11, SPOUT = 1.20, DRAIN = 1.03;               // the basin, off the cell's floor (world/cellblock.js toiletSink)
  const EVE = { count: 1, secure: 1 };

  /* ---- THE ROOM: where he stands for each thing in it ----------------------- */
  function use(c) {
    if (c._use) return c._use;
    const north = c.dz !== 0, lat = north ? 1 : c.dx, ix = c.dx ? -c.dx : 0, iz = c.dz ? -c.dz : 0, b = c.bunk, fy = c.fy || 0;
    const sx = north ? c.x + c.hx - 0.55 : c.x + ix * (c.hx - 0.32), sz = north ? c.z + iz * (c.hz - 0.32) : c.z + c.hz - 0.55;
    const side = b.x + lat * 0.92, out = { x: b.x + lat * (b.latOut + 0.58), z: b.z + 0.30 };
    return (c._use = {
      fy: fy, lat: lat, sink: null, sat: null, floor: null, flow: false, under: 0,
      // the basin: his spot, the way he faces, the tap, the shelf over it
      bx: sx - ix * 0.56, bz: sz - iz * 0.56, byaw: Math.atan2(ix, iz), tx: sx + ix * 0.085, tz: sz + iz * 0.085, shx: sx + ix * 0.10, shz: sz + iz * 0.10,
      // from the bed to it without the ladder in his ribs
      vx: north ? sx : side, vz: north ? b.z + 0.4 : sz - iz * 0.56,
      // stood in his door
      dx: north ? c.faceX + (c.oa + c.ob) / 2 : c.faceX - c.dx * 0.85, dz: north ? c.faceZ - c.dz * 0.85 : c.faceZ + (c.oa + c.ob) / 2,
      // the bed: he works along its open side, foot (+z) to pillow
      side: side, z0: b.z + 0.55, z1: b.z - 0.40, syaw: Math.atan2(-lat, 0),
      perch: { x: b.x + lat * (b.latOut - 0.01), y: fy, z: out.z, face: Math.atan2(lat, 0), cushionH: b.top - fy, floorBelow: 0, kind: "bunk", ceiling: b.deckY != null ? b.deckY : null, entry: out, exit: out, _cell: c.i },
      // the length of floor a man can lie down on
      px: north ? c.x + 0.35 : b.x + lat * 1.40, pz: north ? c.z - 0.2 : c.z, pyaw: 0,
    });
  }
  function cellOf(n) {
    const cb = CBZ.cellblock; if (!cb || !cb.cells) return null;
    if (n._cellIdx >= 0 && cb.cells[n._cellIdx] && cb.cells[n._cellIdx].owner === n) return cb.cells[n._cellIdx];
    return (n._restBed && n._restBed._room) || null;
  }
  function inRoom(c, p) { return Math.abs(p.x - c.x) < c.hx - 0.15 && Math.abs(p.z - c.z) < c.hz - 0.15 && Math.abs((p.y || 0) - (c.fy || 0)) < 1.3; }
  function mate(n, c) { for (const o of CBZ.npcs || []) if (o !== n && !o.dead && !o._crowd && o.group && inRoom(c, o.group.position)) return o; return null; }

  /* ---- WHAT IS IN HIS HANDS -------------------------------------------------- */
  let K = null; const drops = [];
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), Z1 = new THREE.Vector3(0, 0, 1), ONE = new THREE.Quaternion();
  const box = (x, y, z, w, h, d, r) => { const g = new THREE.BoxGeometry(w, h, d); if (r) g.rotateZ(r); return g.translate(x, y, z); };
  function build() {
    const m = CBZ.cmat, n = (CBZ.cellblock && CBZ.cellblock.cells.length) || 28;
    K = {
      cover: A.pool(A.fuse([box(-0.062, 0.010, 0, 0.126, 0.004, 0.185, -0.16), box(0.062, 0.010, 0, 0.126, 0.004, 0.185, 0.16)]), m(0x5a3a30), 12, {}),
      pages: A.pool(A.fuse([box(-0.058, 0.019, 0, 0.114, 0.013, 0.172, -0.16), box(0.058, 0.019, 0, 0.114, 0.013, 0.172, 0.16)]), m(0xe9e2cf), 12, {}),
      leaf: A.pool(box(-0.057, 0, 0, 0.114, 0.0012, 0.170), m(0xf2ecdc), 12, {}),
      pad: A.pool(box(0, -0.006, 0, 0.216, 0.010, 0.279), m(0x8a6d45), 12, {}),
      sheet: A.pool(box(0, 0.001, -0.004, 0.200, 0.002, 0.262), m(0xf4f1e6), 12, {}),
      pen: A.pool(A.fuse([new THREE.CylinderGeometry(0.0038, 0.0038, 0.12, 6).rotateX(HALF).translate(0, 0, 0.068), new THREE.ConeGeometry(0.0038, 0.012, 6).rotateX(-HALF).translate(0, 0, 0.004)]), m(0x23303f), 12, {}),
      razor: A.pool(A.fuse([box(0, 0, 0.004, 0.040, 0.007, 0.012), new THREE.CylinderGeometry(0.005, 0.006, 0.10, 7).rotateX(HALF).translate(0, 0, 0.058)]), m(0xd9772c), 8, {}),
      brush: A.pool(A.fuse([box(0, 0.007, 0.008, 0.010, 0.011, 0.024), box(0, 0, 0.066, 0.009, 0.005, 0.140)]), m(0xd8e4ea), 8, {}),
      flow: A.pool(new THREE.CylinderGeometry(1, 0.8, 1, 8, 1, true), new THREE.MeshPhongMaterial({ color: 0xcfe2ea, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.5, depthWrite: false }), n, { recv: false }),
      drop: A.pool(new THREE.SphereGeometry(0.0055, 5, 4), m(0xc4dbe6), 48, {}),
    };
    for (const k in K) K[k].mine = new Uint8Array(K[k].n);
  }
  function take(P) { for (let i = 0; i < P.n; i++) if (!P.mine[i]) { P.mine[i] = 1; return i; } return -1; }
  function give(P, i) { if (i >= 0) { P.mine[i] = 0; A.hide(P, i); } }
  // a tool with its working end on `tip` and the rest of it back through the fist
  function tool(P, i, fist, tip) {
    if (i < 0) return;
    _w.copy(fist).sub(tip); if (_w.lengthSq() < 1e-8) return;
    A.put(P, i, tip.x, tip.y, tip.z, _q.setFromUnitVectors(Z1, _w.normalize()));
  }
  function drip(x, y, z, k) {
    for (let j = 0; j < k; j++) { const i = take(K.drop); if (i < 0) return; drops.push({ i: i, x: x + (rnd() - 0.5) * 0.12, y: y - rnd() * 0.05, z: z + (rnd() - 0.5) * 0.12, vx: (rnd() - 0.5) * 0.3, vy: 0, vz: (rnd() - 0.5) * 0.3, f: y - 1.6 }); }
  }
  function water(dt) {
    for (let j = drops.length - 1; j >= 0; j--) {
      const d = drops[j]; d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < d.f) { give(K.drop, d.i); drops.splice(j, 1); } else A.put(K.drop, d.i, d.x, d.y, d.z, ONE);
    }
    const cells = CBZ.cellblock.cells;
    for (let i = 0; i < cells.length; i++) {
      const U = cells[i]._use; if (!U) continue;
      if (!U.flow) { if (K.flow.out[i]) A.hide(K.flow, i); continue; }
      const lo = U.under ? RIM + 0.05 : DRAIN, r = 0.0065 + 0.0008 * Math.sin(A.clock() * 40 + i);
      A.put(K.flow, i, U.tx, U.fy + (SPOUT + lo) / 2, U.tz, ONE, r, SPOUT - lo, r);
    }
  }
  function tap(U, on) {
    if (U.flow === on) return; U.flow = on; U.under = 0;
    sfx("click", U.tx, U.tz, { y: U.fy + 1.2, ref: 2.2, volume: 0.22, pitch: 0.8 });
    if (on) sfx("water", U.tx, U.tz, { y: U.fy + 1.1, ref: 2.6, volume: 0.22 });
  }
  // things that happen once each as a number goes by them
  function beats(list) { let i = 0; return (k) => { while (i < list.length && k >= list[i][0]) list[i++][1](); }; }

  /* ---- FOUR STEPS ACROSS: on his feet, round the man he shares it with -------- */
  function* pace(L, c, x, z, yaw, speed) {
    const n = L.n, p = n.group.position; let cx = p.x, cz = p.z, wait = 0, v = 0;
    A.hold(L, cx, cz, null);
    for (;;) {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d < 0.015) break;
      const o = d > 0.3 && wait < 2.5 ? mate(n, c) : null, q = o && o.group.position;
      if (q && !o._propLie && !(o.char && o.char.sitting) && Math.hypot(cx + dx / d * 0.45 - q.x, cz + dz / d * 0.45 - q.z) < 0.48) { wait += L.dt; v = 0; yield; continue; }
      // into his stride and out of it
      v = Math.min(v + L.dt * 3.5, speed || 1.05, 0.25 + d * 2.4);
      const s = Math.min(d, v * L.dt); cx += dx / d * s; cz += dz / d * s;
      L.hold.x = cx; L.hold.z = cz; if (d > 0.35) L.hold.yaw = Math.atan2(dx, dz); else if (yaw != null) L.hold.yaw = yaw;
      yield;
    }
    A.hold(L, x, z, yaw); yield 0.3;
  }
  function* up(n) {
    const M = CBZ.moves; if (n._propSeat && n._life) yield* A.rise(n, n._life);
    if (!M || !M.posture || M.posture(n) === "stand") return;
    M.stand(n);
    for (let t = 0; t < 4 && M.posture(n) !== "stand"; t += n._life ? n._life.dt : 1) yield;
  }

  /* ---- THE BED ---------------------------------------------------------------- */
  function bunkSound(U, bz) { return beats([[0.04, 0.4], [0.24, 0.3], [0.60, 0.22], [0.70, 0.22], [0.86, 0.25]].map((b) => [b[0], () => sfx("cloth", U.side, bz, { y: U.fy + 0.7, ref: 3, volume: b[1], pitch: 0.9 + rnd() * 0.25 })])); }
  function* makeBunk(n, L, c) {
    L.indoors = true;
    const U = use(c), bed = c.bed;
    yield* up(n);
    // nobody slept in it, or it has been done: he only squares it off
    const real = !!(CBZ.bedCoverLeft && CBZ.bedCoverLeft(bed)), from = real ? 0 : 0.5;
    yield* pace(L, c, U.side, real ? U.z0 : U.z1, U.syaw);
    const B = LP().play(n, "bunk"), snd = bunkSound(U, c.bunk.z);
    B.p.y = c.bunk.top - U.fy; B.p.dir = -U.lat; B.p.k = from;
    yield* A.ramp(L, 6.8 * (1 - from), (q) => {
      const k = from + (1 - from) * q; B.p.k = k; snd(k);
      if (real) { L.hold.z = mix(U.z0, U.z1, sm(k / 0.5)); B.p.go = Math.max(0, U.z0 - n.group.position.z); }
      if (real) CBZ.bedCoverMake(bed, k);
    });
    LP().stop(n); yield 0.4;
  }

  /* ---- THE BASIN -------------------------------------------------------------- */
  // hands under it, up to his face twice; the water runs off his chin
  function faceBeats(U, face) {
    const sp = (v) => () => { sfx("splash", U.tx, U.tz, { y: U.fy + 1.2, ref: 2.4, volume: v, pitch: 1.5 + rnd() * 0.3 }); const f = face(); drip(f.x, f.y - 0.06, f.z, 5); };
    return beats([[0.04, () => tap(U, true)], [0.10, () => { U.under = 1; }], [0.38, () => { U.under = 0; }], [0.47, sp(0.16)], [0.56, () => { U.under = 1; }], [0.62, () => { U.under = 0; }], [0.71, sp(0.13)], [0.80, () => tap(U, false)]]);
  }
  const _f = new THREE.Vector3();
  function* rinse(n, L, U, secs) {
    const B = LP().play(n, "wash"), go = faceBeats(U, () => LP().mouth(n.char, _f));
    B.p.y = RIM; B.p.z = 0.64; B.p.k = 0;
    yield* A.ramp(L, secs, (k) => { B.p.k = k; go(k); });
  }
  function* basin(n, L, c) {
    L.indoors = true;
    const U = use(c), morning = A.blockId() === "wake"; let B = null, P = null, i = -1;
    U.sink = n;
    try {
      yield* up(n);
      yield* pace(L, c, U.vx, U.vz, null);
      yield* pace(L, c, U.bx, U.bz, U.byaw);
      // a shave takes as long as it takes, so not with the other man stood waiting on it
      const o = mate(n, c), kept = !!o && A.inmate(o) && !(o._cellTurn === turn && o._cellDid & WET);
      const what = trait(n, 91) > 0.45 && morning && !kept ? "shave" : trait(n, 92) > 0.3 ? "teeth" : "";
      if (what) {
        P = what === "shave" ? K.razor : K.brush;
        B = LP().play(n, "reach"); B.p.at = new THREE.Vector3(U.shx, U.fy + 1.68, U.shz); B.p.side = "r"; B.p.grip = "card";
        yield* A.ramp(L, 0.55, (k) => { B.p.k = k; }); i = take(P);
        yield* A.ramp(L, 0.4, (k) => { B.p.k = 1 - k; });
        B = LP().play(n, "shave"); B.p.mode = what; B.p.y = RIM; B.p.z = 0.64; B.p.k = 0;
        B.after = (b) => { if (b.p.tip && b.hands.r.w > 0.5) tool(P, i, b.hands.r.p, b.p.tip); else A.hide(P, i); };
        const wet = beats(what === "shave" ? [[0.47, () => tap(U, true)], [0.52, () => { U.under = 1; }], [0.60, () => tap(U, false)]] : [[0.02, () => tap(U, true)], [0.10, () => tap(U, false)]]);
        let s = -1;
        yield* A.ramp(L, what === "shave" ? 11 : 6.5, (k) => {
          B.p.k = k; wet(k);
          const at = what === "shave" ? B.p.i : (k * 20) | 0;
          if (at !== s) { s = at; if (k > 0.05 && k < 0.95) sfx("paper", U.bx, U.bz, { y: U.fy + 1.6, ref: 1.8, volume: 0.07, pitch: what === "shave" ? 1.7 : 2.1 }); }
        });
        B.after = null; A.hide(P, i);
        B = LP().play(n, "reach"); B.p.at = new THREE.Vector3(U.shx, U.fy + 1.68, U.shz); B.p.side = "r"; B.p.grip = "card";
        yield* A.ramp(L, 0.45, (k) => { B.p.k = k; }); sfx("click", U.shx, U.shz, { y: U.fy + 1.6, ref: 2, volume: 0.12, pitch: 1.6 });
        yield* A.ramp(L, 0.35, (k) => { B.p.k = 1 - k; });
      }
      yield* rinse(n, L, U, what ? 4.2 : 5.4);
      LP().stop(n);
      if (P) { give(P, i); i = -1; } U.sink = null;
      yield* pace(L, c, U.vx, U.vz, null);
      if (morning) { const o2 = c.owner === n ? -0.36 : 0.36; yield* pace(L, c, U.dx + (c.dz ? o2 : 0), U.dz + (c.dz ? 0 : o2), null); }       // out of the other man's way, and to the door for the count
    } finally { if (B) B.after = null; if (P) give(P, i); tap(U, false); if (U.sink === n) U.sink = null; }
  }

  /* ---- A LETTER, A BOOK, on the edge of his bunk ------------------------------ */
  const ASK = ["How you spell February?", "What's today, the ninth?", "You want me to say hi?", "She wrote back."];
  const TALK = ["Listen to this.", "This book's missing a page.", "Lights out in a minute."];
  function* sitDown(n, L, c, U) {
    const M = CBZ.moves, seat = U.perch; if (!M || !M.sit || !M.posture) return false;
    // sat there already, on the edge of it and not laid back
    if (c._lgSeat && M.spotOf(n) === c._lgSeat && !c._lgSeat.scoot && !M.busy(n)) return c._lgSeat;
    yield* up(n);
    yield* pace(L, c, seat.entry.x, seat.entry.z, seat.face);
    A.unhold(L);
    if (!M.sit(n, seat)) return false;
    for (let t = 0; t < 5; t += L.dt) { yield; if (M.posture(n) === "sit" && !M.busy(n)) return seat; if (t > 0.6 && M.posture(n) === "stand") return false; }
    return M.posture(n) === "sit" ? seat : false;
  }
  function* sheet(n, L, c, write) {
    L.indoors = true;
    const U = use(c), M = CBZ.moves; let B = null, i = -1, j = -1, seat = null;
    const flat = write ? K.pad : K.cover, top = write ? K.sheet : K.pages, small = write ? K.pen : K.leaf;
    U.sat = n;
    try {
      seat = yield* sitDown(n, L, c, U);
      if (!seat) return;
      i = take(flat); j = take(small); if (i < 0) return;
      B = LP().play(n, "read"); B.p.y = 1.06; B.p.z = 0.36; B.p.write = write; B.p.turn = 0;
      sfx("paper", n.group.position.x, n.group.position.z, { y: U.fy + 1, ref: 2.4, volume: 0.25 });
      B.after = (b) => {
        const at = b.p.at; if (!at || b.hands.l.w < 0.4) return;
        const r = n.group.rotation.y; _q.setFromEuler(_e.set(-0.5, r, 0, "YXZ"));
        A.put(flat, i, at.x, at.y, at.z, _q); A.put(top, i, at.x, at.y, at.z, _q);
        if (j < 0) return;
        if (write) {
          // the point on the paper, the rest of it back over his knuckles
          const f = b.hands.r.p; if (b.hands.r.w < 0.5) { A.hide(small, j); return; }
          _u.set(0, 1, 0).applyQuaternion(_q); const h = (f.x - at.x) * _u.x + (f.y - at.y) * _u.y + (f.z - at.z) * _u.z;
          _u.multiplyScalar(-Math.max(0.004, h - 0.003)).add(f); LP().dir(b, 0.02, 0, 0.03, _w); _u.add(_w);
          _f.copy(f); tool(small, j, _f, _u);
        } else if (b.p.turn > 0.01) {
          _u.set(0, 0.022, 0).applyQuaternion(_q);
          A.put(small, j, at.x + _u.x, at.y + _u.y, at.z + _u.z, _q2.setFromEuler(_e.set(0, 0, -PI * sm(b.p.turn))).premultiply(_q));
        } else A.hide(small, j);
      };
      const stay = 26 + trait(n, 95) * 26, pages = 5 + trait(n, 96) * 5; let next = pages * rnd(), said = 0;
      for (let t = 0; t < stay && EVE[A.blockId()]; t += L.dt) {
        next -= L.dt;
        if (next <= 0 && write) { next = 0.7 + rnd() * 1.6; sfx("paper", n.group.position.x, n.group.position.z, { y: U.fy + 1, ref: 1.6, volume: 0.06, pitch: 2 + rnd() * 0.4 }); }
        else if (next <= 0) {
          sfx("paper", n.group.position.x, n.group.position.z, { y: U.fy + 1, ref: 2, volume: 0.16, pitch: 1.2 });
          yield* A.ramp(L, 0.85, (k) => { B.p.turn = k; }); B.p.turn = 0; next = pages * (0.7 + 0.6 * rnd()); t += 0.85;
        }
        if (said < 1 && t > 8 && rnd() < L.dt * 0.05 && mate(n, c)) { said++; A.say(n, A.pick(write ? ASK : TALK), 2); }
        yield;
      }
      B.after = null; A.hide(flat, i); A.hide(top, i); if (j >= 0) A.hide(small, j);
      sfx("paper", n.group.position.x, n.group.position.z, { y: U.fy + 1, ref: 2.4, volume: 0.2, pitch: 0.9 });
      LP().stop(n); yield 0.4;
      if (seat === U.perch) yield* up(n);
    } finally {
      if (B) B.after = null; if (i >= 0) A.hide(top, i); give(flat, i); give(small, j);
      if (U.sat === n) U.sat = null;
      if (seat === U.perch && M.spotOf(n) === seat) M.stand(n);
    }
  }
  function* floorWork(n, L, c) {
    L.indoors = true;
    const U = use(c); U.floor = n;
    try {
      yield* up(n);
      yield* pace(L, c, U.px, U.pz, U.pyaw);
      const sets = 1 + (trait(n, 61) * 2.4 | 0);
      for (let i = 0; i < sets && EVE[A.blockId()]; i++) { yield* A.pushups(n, L); LP().stop(n); yield 2.5 + rnd() * 3; }
    } finally { if (U.floor === n) U.floor = null; }
  }

  /* ---- WHAT HE DOES, AND WHEN ------------------------------------------------- */
  const BED = 1, WET = 2, OWN = 4;
  let at = 0, turn = 0, lastId = "";
  function consider(n, id) {
    if (!A.inmate(n) || n._life || A.posted(n) || !A.fit(n) || !n.char) return;
    const e = n._carErrand; if (e && e.kind !== "mess" && e.kind !== "life") return;
    const c = cellOf(n), p = n.group.position, M = CBZ.moves;
    if (!c || !c.bunk || !inRoom(c, p) || !A.close(p.x, p.z, 50) || (M && M.busy && M.busy(n))) return;
    if (n._cellTurn !== turn) { n._cellTurn = turn; n._cellDid = 0; }
    const U = use(c), did = n._cellDid;
    if (id === "wake") {
      if (c.owner === n && !(did & BED)) { n._cellDid |= BED; if (trait(n, 94) > 0.22) { A.start(n, "bunk", makeBunk, c); return; } }
      if (!(did & WET) && !U.sink) { n._cellDid |= WET; A.start(n, "basin", basin, c); }
      return;
    }
    if (!(did & OWN)) {
      const t = trait(n, 93); n._cellDid |= OWN;
      if (t > 0.30 && !U.sat && !satBy(c, n)) A.start(n, t > 0.66 ? "letter" : "book", sheet, c, t > 0.66);
      else if (id === "count" && trait(n, 61) > 0.5 && !U.floor) A.start(n, "floor", floorWork, c);
      return;
    }
    if (id === "secure" && !(did & WET) && !U.sink && trait(n, 92) > 0.45) { n._cellDid |= WET; A.start(n, "basin", basin, c); }
  }
  // the other man has the edge of the bed
  function satBy(c, n) { const M = CBZ.moves, o = mate(n, c); return !!(o && c._lgSeat && M && M.spotOf && M.spotOf(o) === c._lgSeat); }

  /* ---- YOU --------------------------------------------------------------------- */
  const ME = { what: "", c: null, k: 0, go: null };
  function meStart(what) {
    const c = ME.c; if (ME.what || !c) return;
    const U = use(c); if (what === "wash" && U.sink) return;
    ME.what = what; ME.k = 0;
    if (what === "wash") { U.sink = "me"; ME.go = faceBeats(U, () => _f.set(U.tx, U.fy + 1.4, U.tz)); } else ME.go = bunkSound(U, c.bunk.z);
  }
  function meStop() {
    if (!ME.what) return;
    const U = use(ME.c); if (U.sink === "me") { U.sink = null; tap(U, false); }
    ME.what = ""; ME.c = null; ME.go = null; if (CBZ.playerChar) LP().stop(A.meBody());
  }
  function meTick(dt) {
    const P = CBZ.player, PR = CBZ.prisonPrompt, cb = CBZ.cellblock; if (!P || !P.pos || !PR || !CBZ.playerChar) return;
    if (!ME.what) {
      ME.c = null;
      if (P.dead || P.ko > 0 || P._propSeat || P._propLie || CBZ.game.role === "cop") return;
      const c = cb.cellAt(P.pos.x, P.pos.z, 0, P.pos.y); if (!c || !c.bunk) return;
      const U = use(c); ME.c = c;
      if (!U.sink && Math.hypot(P.pos.x - U.bx, P.pos.z - U.bz) < 0.75) PR("cell-wash", "@prisonWash", "Wash", { at: { x: U.tx, y: U.fy + 1.15, z: U.tz }, bind: true });
      else if (c.bed && Math.abs(P.pos.x - U.side) < 0.7 && P.pos.z < U.z0 + 0.5 && P.pos.z > U.z1 - 0.6 && CBZ.bedCoverLeft && CBZ.bedCoverLeft(c.bed))
        PR("cell-bunk", "@prisonMakeBunk", "Make bed", { at: { x: c.bunk.x + U.lat * 0.35, y: c.bunk.top + 0.1, z: P.pos.z }, bind: true, key: "r" });
      return;
    }
    const c = ME.c, U = use(c), wash = ME.what === "wash", g = CBZ.playerChar.group;
    if (P.dead || P.ko > 0 || (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld()) || Math.hypot(P.pos.x - c.x, P.pos.z - c.z) > 4) { meStop(); return; }
    const was = ME.k, k = ME.k = Math.min(1, ME.k + dt / (wash ? 4.4 : 6)), e = Math.min(1, dt * 7);
    const x = wash ? U.bx : U.side, z = wash ? U.bz : mix(U.z0, U.z1, sm(k / 0.5)), yaw = wash ? U.byaw : U.syaw;
    P.stun = Math.max(P.stun || 0, 0.12); if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    P.pos.x += (x - P.pos.x) * e; P.pos.z += (z - P.pos.z) * e; g.position.x = P.pos.x; g.position.z = P.pos.z;
    let d = (yaw - g.rotation.y) % (PI * 2); if (d > PI) d -= PI * 2; if (d < -PI) d += PI * 2; g.rotation.y += d * e;
    ME.go(k);
    const B = LP().play(A.meBody(), wash ? "wash" : "bunk");
    if (B) { B.p.k = k; if (wash) { B.p.y = RIM; B.p.z = 0.64; } else { B.p.y = c.bunk.top - U.fy; B.p.dir = -U.lat; B.p.go = Math.max(0, U.z0 - g.position.z); } }
    if (!wash) CBZ.bedCoverMake(c.bed, k);
    // cold water on it: a rung head clears
    else if (was < 0.7 && k >= 0.7) { const R = CBZ.vitals && CBZ.vitals.peek && CBZ.vitals.peek(P); if (R && R.daze > 0) R.daze *= 0.4; }
    if (k >= 1) meStop();
  }
  CBZ.prisonWash = function () { meStart("wash"); };
  CBZ.prisonMakeBunk = function () { meStart("bunk"); };

  /* ---- THE CLOCK ---------------------------------------------------------------- */
  A.on(build);
  A.lates.push(function (dt) {
    if (!K || !CBZ.cellblock || !CBZ.cellblock.cells) return;
    const id = A.blockId(); if (id !== lastId) { lastId = id; turn++; }
    const list = CBZ.npcs || [];
    if ((id === "wake" || EVE[id]) && list.length && !(CBZ.lockdownActive && CBZ.lockdownActive())) for (let i = 0; i < 8; i++) consider(list[(at = (at + 1) % list.length)], id);
    meTick(dt); water(dt);
  });
  A.resets.push(function () {
    if (ME.what) meStop();
    if (K) for (const d of drops) give(K.drop, d.i);
    drops.length = 0; turn++; lastId = "";
    const cb = CBZ.cellblock; if (cb && cb.cells) for (const c of cb.cells) if (c._use) { c._use.sink = c._use.sat = c._use.floor = null; c._use.flow = false; }
  });
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { K = null; ME.what = ""; ME.c = null; drops.length = 0; });
})();
