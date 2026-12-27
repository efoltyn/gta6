/* ============================================================
   systems/surv_crew.js: CBZ.survCrew, PEOPLE WITH A JOB ON THE DISASTER ISLAND.

   Nobody here is a new kind of person. The fire crew, the ambulance crew and
   whoever walks to the camp or the boat are survivors out of the same
   hundred (entities/survivorbot.js): they walk with that file's own walk,
   swim, vault, get hurt, and drop what they are doing and run like anybody
   when the danger is on top of them. This file is only what the jobs share:

     go(b, x, z, {speed, face})   an ERRAND: the survivor's own mover takes him
                                  there; this file picks the corners of the
                                  buildings in the way. Returns metres left.
     stop(b)                      the errand is over, his own head has him back
     claim(b, who) / free(b)      one job owns a person at a time (b._svc)
     hold(b) / let(b)             a body being posed (kneeling, riding,
                                  climbing down): his mover leaves him alone
     truck(model, x, z, h)        a real parked vehicle driven down the
                                  island's streets (roadgraph lanes), braking
                                  for people and wrecks
     climb(b, T, seat, down, cb)  down out of a cab backward, hands on the
                                  rail, one foot after the other; and up
     late(fn)                     hands on things, after every other pose
     wail(kind)                   a sound that goes on and comes from a place
     danger(x, z)                 is it on top of us right here, right now
   Everything is dropped and rebuilt when a match starts (surv.stats is a new
   object every match).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const C = CBZ.survCrew = {};
  const HOLD = { survCrew: true };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const surv = () => CBZ.surv;
  C.clamp = clamp;
  C.smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  C.on = () => !!(g.mode === "survival" && surv() && surv().arena && surv().stats);
  C.arena = () => surv() && surv().arena;
  C.ground = (x, z) => { const A = C.arena(); return A ? A.groundHeightAt(x, z) : 0; };
  C.wet = (x, z) => CBZ.survFloodDepthMeanAt ? CBZ.survFloodDepthMeanAt(x, z) : 0;
  C.playerActor = () => surv() && surv().playerActor;
  C.up = (b) => !!(b && !b.dead && !(CBZ.body && CBZ.body.busy && CBZ.body.busy(b)));

  /* ---- a new match ------------------------------------------------------- */
  let stats = null;
  const resets = [];
  C.onMatch = (fn) => { resets.push(fn); };

  /* ---- is it dangerous here -------------------------------------------- */
  C.danger = function (x, z) {
    const D = CBZ.disasters;
    let t = C.wet(x, z) > 0.45 ? 1 : 0;
    if (D && D.threatAt && D.state && D.state() !== "idle") t = Math.max(t, D.threatAt(x, z) || 0);
    return t;
  };
  // a disaster nobody works outdoors in (the sea coming in, the wind that lifts cars, the ash)
  const SHUT = { flood: 1, flashflood: 1, hurricane: 1, tornado: 1, volcano: 1, nuke: 1, blizzard: 1 };
  C.shut = function () {
    const D = CBZ.disasters; if (!D || !D.state) return false;
    return D.state() !== "idle" && !!SHUT[D.currentId()];
  };
  C.calm = function () {
    const D = CBZ.disasters, p = D && D.pace && D.pace();
    return p && p.calm ? p.calmLeft : 0;
  };

  /* ---- jobs ---------------------------------------------------------------- */
  C.claim = function (b, who) {
    if (b._svc && b._svc !== who) return false;
    if (b._svc !== who && b.life && CBZ.survLife) CBZ.survLife.giveUp(b);          // (out of whatever he was in the middle of)
    b._svc = who; return true;
  };
  C.idle = function (b) {
    const L = b && b.life;                                   // (not on his knees by somebody, nor on his way to be)
    return !!(b && !b.dead && !b._svc && !b._aboard && !b._inj && !b.swim && !(L && (L.act || L.sup || L.go || L.then)) && C.up(b) && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(b)));
  };
  C.hold = function (b) { b._aboard = HOLD; b._errand = null; };
  C.held = (b) => b._aboard === HOLD;
  C.let = function (b) {
    if (b._aboard !== HOLD) return;
    b._aboard = null;
    if (b._mv && CBZ.moves) CBZ.moves.reset(b._mv, b.pos);
    if (b.target) b.target.set(b.pos.x, 0, b.pos.z);
  };
  C.free = function (b) {
    if (!b) return;
    b._bedfast = false;
    if (b._svc && b.life && CBZ.survLife) CBZ.survLife.giveUp(b);
    if (CBZ.moves && CBZ.moves.posture && b._pz && CBZ.moves.posture(b) !== "stand" && !b.dead) CBZ.moves.stand(b, { instant: true });
    const ch = b.char;
    if (ch) { ch.sitting = false; ch.seatRef = null; ch.crouch = false; ch.carryPose = false; if (ch.pose && CBZ.setCharPose) CBZ.setCharPose(ch, "stand"); }
    b._ride = b._seat = null;
    C.let(b); C.stop(b); b._svc = null; b._walk = null;
  };
  C.near = function (x, z, r, test, out) {
    out = out || []; out.length = 0;
    const L = CBZ.bots, r2 = r * r;
    for (let i = 0; i < L.length; i++) {
      const b = L[i]; if (b.dead) continue;
      const dx = b.pos.x - x, dz = b.pos.z - z, d = dx * dx + dz * dz;
      if (d < r2 && (!test || test(b))) { b._nd = d; out.push(b); }
    }
    return out.sort((a, b) => a._nd - b._nd);
  };
  C.dist = (b, x, z) => Math.hypot(b.pos.x - x, b.pos.z - z);
  /* WHO IT IS TONIGHT. The hundred have just been put down all over the town;
     the ones nearest the post when the match begins are the crew, in their
     working clothes, standing by their vehicle. `spot` = {x, z, h, side}. */
  C.enlist = function (n, spot, spec, dress, svc) {
    const L = [], out = [];
    for (let i = 0; i < CBZ.bots.length; i++) if (C.idle(CBZ.bots[i])) L.push(CBZ.bots[i]);
    L.sort((a, b) => C.dist(a, spot.x, spot.z) - C.dist(b, spot.x, spot.z));
    const lx = Math.cos(spot.h) * (spot.side || 1), lz = -Math.sin(spot.h) * (spot.side || 1), fx = Math.sin(spot.h), fz = Math.cos(spot.h);
    for (let i = 0; i < n && i < L.length; i++) {
      const b = L[i], f = 1.6 - i * 1.7, x = spot.x + lx * 2.7 + fx * f, z = spot.z + lz * 2.7 + fz * f;
      b.pos.set(x, C.ground(x, z), z); b.group.rotation.y = Math.atan2(lx, lz) + (i - 1) * 0.5;
      try { CBZ.redressSurvivorBot(b, spec, dress); } catch (e) {}
      if (b.target) b.target.set(x, 0, z);
      if (b._mv && CBZ.moves) CBZ.moves.reset(b._mv, b.pos);
      b._crew = svc; C.claim(b, svc); out.push(b);
    }
    return out;
  };
  /* a walk with corners in it (round the end of a trolley, to the far side of
     the engine): pts = [[x, z], ...]. Answers true when he is at the last. */
  C.walk = function (b, key, pts, o) {
    let W = b._walk;
    if (!W || W.key !== key) W = b._walk = { key: key, i: 0 };
    if (W.i >= pts.length) return true;
    const last = W.i === pts.length - 1, q = pts[W.i];
    const d = C.go(b, q[0], q[1], { speed: (o && o.speed) || 2.6, face: last && o ? o.face : null });
    if (d < (last ? 0.34 : 0.75)) W.i++;
    return W.i >= pts.length;
  };

  /* ---- errands: his own legs, round the corners of the houses ------------ */
  C.go = function (b, x, z, o) {
    const E = b._errand || (b._errand = { x: x, z: z, wx: b.pos.x, wz: b.pos.z, speed: 2.4, face: null, ck: 0, side: 0, sx: b.pos.x, sz: b.pos.z, st: 0 });
    if (Math.hypot(E.x - x, E.z - z) > 0.6) E.ck = 0;
    E.x = x; E.z = z;
    E.speed = (o && o.speed) || 2.4;
    E.face = o && o.face != null ? o.face : null;
    return Math.hypot(x - b.pos.x, z - b.pos.z);
  };
  C.stop = function (b) {
    if (!b || !b._errand) return;
    b._errand = null; b.state = "wander"; b.pause = 0.6;
    if (b.target) b.target.set(b.pos.x, 0, b.pos.z);
  };
  // does the straight line a->b cross this block (grown by m)? -> entry 0..1, or 2
  function cuts(q, m, ax, az, bx, bz) {
    const x0 = q.x - q.w / 2 - m, x1 = q.x + q.w / 2 + m, z0 = q.z - q.d / 2 - m, z1 = q.z + q.d / 2 + m;
    const dx = bx - ax, dz = bz - az;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (ax < x0 || ax > x1) return 2; }
    else { let a = (x0 - ax) / dx, b = (x1 - ax) / dx; if (a > b) { const s = a; a = b; b = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
    if (Math.abs(dz) < 1e-6) { if (az < z0 || az > z1) return 2; }
    else { let a = (z0 - az) / dz, b = (z1 - az) / dz; if (a > b) { const s = a; a = b; b = s; } t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
    return t0 < t1 ? t0 : 2;
  }
  function inside(q, m, x, z) { return Math.abs(x - q.x) < q.w / 2 + m && Math.abs(z - q.z) < q.d / 2 + m; }
  /* THE WAY ROUND. The corners of the houses, a stride out from the wall, and
     which of them can see each other (worked out the first time somebody asks,
     and again when a house has come down). A way is the shortest string of them;
     in or out of a house it goes through that house's own front door. */
  let NET = null;
  const houses = () => (C.arena() && C.arena().fragile) || [];
  function sees(ax, az, bx, bz) {
    const L = houses(), x0 = Math.min(ax, bx) - 1, x1 = Math.max(ax, bx) + 1, z0 = Math.min(az, bz) - 1, z1 = Math.max(az, bz) + 1;
    for (let i = 0; i < L.length; i++) {
      const q = L[i], hw = q.w / 2, hd = q.d / 2;
      if (q.fallen || q.x + hw < x0 || q.x - hw > x1 || q.z + hd < z0 || q.z - hd > z1) continue;
      if (inside(q, 0, ax, az) && inside(q, 0, bx, bz)) continue;                 // the same room, more or less
      const m = inside(q, 0.6, ax, az) || inside(q, 0.6, bx, bz) ? 0.02 : 0.6;     // (somebody up against a wall is still outdoors)
      if (cuts(q, m, ax, az, bx, bz) < 2) return false;
    }
    return true;
  }
  C.sees = sees;
  function net() {
    const A = C.arena(), L = houses(); let down = 0; for (let i = 0; i < L.length; i++) if (L[i].fallen) down++;
    if (NET && NET.A === A && NET.down === down && NET.n === L.length) return NET;
    const P = [], floor = (A.oceanY == null ? -0.8 : A.oceanY) + 0.7;
    for (const q of L) {
      if (q.fallen) continue;
      for (let k = 0; k < 4; k++) {
        const x = q.x + (k & 1 ? 1 : -1) * (q.w / 2 + 1.05), z = q.z + (k & 2 ? 1 : -1) * (q.d / 2 + 1.05);
        if (C.inHouse(x, z, 0.6) || C.ground(x, z) < floor) continue;
        P.push({ x, z, to: null, g: 0, f: 0, st: 0, from: null });
      }
    }
    return (NET = { A, P, down, n: L.length });
  }
  let warm = 0;                                                      // (a few corners a frame while nobody is asking)
  function links(p) {
    if (p.to) return p.to;
    p.to = [];
    for (const q of NET.P) if (q !== p) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 95 && sees(p.x, p.z, q.x, q.z)) p.to.push(q, d); }
    return p.to;
  }
  // out of (or into) a house: just inside its front door, and a stride outside it
  function door(q, out) {
    const y = q.rotY || 0, d = (q.ld || q.d) / 2, cx = q.ox != null ? q.ox : q.x, cz = q.oz != null ? q.oz : q.z, s = Math.sin(y), c = Math.cos(y);
    const a = { x: cx - s * (d - 0.9), z: cz - c * (d - 0.9) }, b = { x: cx - s * (d + 1.1), z: cz - c * (d + 1.1) };
    return out ? [a, b] : [b, a];
  }
  C.route = function (x, z, tx, tz) {
    const end = { x: tx, z: tz }, h0 = C.inHouse(x, z, -0.05), h1 = C.inHouse(tx, tz, -0.05);
    if (h0 && h0 === h1) return [end];
    const head = h0 ? door(h0, true) : [], tail = h1 ? door(h1, false) : []; tail.push(end);
    const a = h0 ? head[1] : { x, z }, b = tail[0];
    if (sees(a.x, a.z, b.x, b.z)) return head.concat(tail);
    const P = net().P, open = [], H = (p) => Math.hypot(p.x - b.x, p.z - b.z);
    for (const p of P) {
      p.st = 0; p.from = null;
      if (sees(a.x, a.z, p.x, p.z)) { p.g = Math.hypot(p.x - a.x, p.z - a.z); p.f = p.g + H(p); p.st = 1; open.push(p); }
    }
    let last = null, best = 1e9;
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[k].f) k = i;
      const p = open[k]; open[k] = open[open.length - 1]; open.pop(); p.st = 2;
      if (p.f >= best) break;
      if (sees(p.x, p.z, b.x, b.z)) { if (p.f < best) { best = p.f; last = p; } continue; }
      const L = links(p);
      for (let i = 0; i < L.length; i += 2) {
        const q = L[i], g2 = p.g + L[i + 1]; if (q.st && g2 >= q.g - 1e-6) continue;
        q.g = g2; q.f = g2 + H(q); q.from = p; if (q.st !== 1) { q.st = 1; open.push(q); }
      }
    }
    const mid = []; for (let p = last; p; p = p.from) mid.unshift({ x: p.x, z: p.z });
    return head.concat(mid, tail);
  };
  // is there a house between these two points (one of them may stand against `skip`) / is this point in one
  C.blocked = function (ax, az, bx, bz, skip) {
    const L = (C.arena() && C.arena().fragile) || [];
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (q !== skip && !q.fallen && Math.abs(q.x - ax) < 70 && Math.abs(q.z - az) < 70 && cuts(q, 0.1, ax, az, bx, bz) < 2) return true; }
    return false;
  };
  C.inHouse = function (x, z, m) {
    const L = (C.arena() && C.arena().fragile) || [];
    for (let i = 0; i < L.length; i++) if (!L[i].fallen && inside(L[i], m || 0, x, z)) return L[i];
    return null;
  };
  function errands(dt) {
    const L = CBZ.bots;
    let asks = 2;                                                    // (ways worked out in one frame, everybody together)
    { const N = net(); if (N !== errands.N) { errands.N = N; warm = 0; } for (let k = 0; k < 2 && warm < N.P.length; k++) links(N.P[warm++]); }
    for (let i = 0; i < L.length; i++) {
      const b = L[i], E = b._errand;
      if (!E) continue;
      if (b.dead) { b._errand = null; continue; }
      E.ck -= dt;
      if (E.dodge > 0) { E.dodge -= dt; continue; }
      if (E.ck > 0) continue;
      E.ck = 0.28;
      const far = Math.hypot(E.x - b.pos.x, E.z - b.pos.z);
      // held on something that is not a house (a parked car, a fence): a step round it
      if (far > 1.6 && Math.hypot(b.pos.x - E.sx, b.pos.z - E.sz) < 0.16) {
        if (++E.st >= 3) {
          E.st = 0; E.side = E.side > 0 ? -1 : 1; E.R = null;
          const dx = (E.wx - b.pos.x), dz = (E.wz - b.pos.z), m = Math.hypot(dx, dz) || 1;
          E.wx = b.pos.x - dz / m * 2.6 * E.side + dx / m * 0.6; E.wz = b.pos.z + dx / m * 2.6 * E.side + dz / m * 0.6;
          E.dodge = 1.0; E.sx = b.pos.x; E.sz = b.pos.z;
          continue;
        }
      } else E.st = 0;
      E.sx = b.pos.x; E.sz = b.pos.z;
      if (!E.R || Math.hypot(E.rx - E.x, E.rz - E.z) > 2) {
        if (asks-- <= 0) { E.ck = 0.02; continue; }
        E.R = C.route(b.pos.x, b.pos.z, E.x, E.z); E.i = 0; E.rx = E.x; E.rz = E.z;
      }
      const R = E.R;
      while (E.i < R.length - 1 && (Math.hypot(R[E.i].x - b.pos.x, R[E.i].z - b.pos.z) < 0.7 || sees(b.pos.x, b.pos.z, R[E.i + 1].x, R[E.i + 1].z))) E.i++;
      if (E.i >= R.length - 1) { E.wx = E.x; E.wz = E.z; } else { E.wx = R[E.i].x; E.wz = R[E.i].z; }
    }
  }

  /* ---- hands, after every other pose --------------------------------------- */
  const lates = [];
  C.late = (fn) => { lates.push(fn); };
  C.reach = function (ch, p, arm, k) { return CBZ.charArmTo && ch ? CBZ.charArmTo(ch, p, arm, k == null ? 1 : k) : 9; };
  C.pose = function (b, dt, speed) { if (b.char && CBZ.animChar) CBZ.animChar(b.char, speed || 0, dt); };

  /* ---- plain solids, one draw each ------------------------------------------
     A cot, a trolley, a siren mast: boxes and rods with their colours baked
     into the vertices, so a whole object is one mesh on one shared material. */
  let vmat = null, UB = null, UC = null, US = null;
  C.mat = function () { if (!vmat) { vmat = new THREE.MeshLambertMaterial({ vertexColors: true }); vmat._shared = true; } return vmat; };
  C.build = function () {
    if (!UB) { UB = new THREE.BoxGeometry(1, 1, 1); UC = new THREE.CylinderGeometry(1, 1, 1, 9, 1); US = new THREE.SphereGeometry(1, 9, 7); }
    const P = [], N = [], K = [], I = [];
    const M = new THREE.Matrix4(), NM = new THREE.Matrix3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), T = new THREE.Vector3(), S = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const put = (geo, hex) => {
      const p = geo.attributes.position, n = geo.attributes.normal, base = P.length / 3, r = ((hex >> 16) & 255) / 255, gg = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
      NM.getNormalMatrix(M);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(M); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(NM).normalize(); N.push(v.x, v.y, v.z);
        K.push(r, gg, b);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) I.push(base + geo.index.getX(i));
      else for (let i = 0; i < p.count; i++) I.push(base + i);
    };
    const B = {
      add(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz) {
        Q.setFromEuler(E.set(rx || 0, ry || 0, rz || 0)); M.compose(T.set(x, y, z), Q, S.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
        put(geo, hex); return B;
      },
      box(w, h, d, x, y, z, hex, rx, ry, rz) { return B.add(UB, hex, x, y, z, rx, ry, rz, w, h, d); },
      cyl(r, h, x, y, z, hex, rx, ry, rz, r2) { return B.add(UC, hex, x, y, z, rx, ry, rz, r, h, r2 || r); },
      ball(r, x, y, z, hex, sy) { return B.add(US, hex, x, y, z, 0, 0, 0, r, r * (sy || 1), r); },
      // a round bar from a to b
      rod(r, ax, ay, az, bx, by, bz, hex) {
        v.set(bx - ax, by - ay, bz - az); const L = v.length(); if (L < 1e-5) return B;
        Q.setFromUnitVectors(up, v.multiplyScalar(1 / L)); M.compose(T.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), Q, S.set(r, L, r));
        put(UC, hex); return B;
      },
      geo() {
        const G = new THREE.BufferGeometry();
        G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
        G.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); G.setIndex(I); G.computeBoundingSphere();
        return G;
      },
      mesh(cast) { const m = new THREE.Mesh(B.geo(), C.mat()); m.castShadow = cast !== false; m.receiveShadow = true; return m; },
    };
    return B;
  };
  C.still = function (m) { m.updateMatrix(); m.matrixAutoUpdate = false; return m; };
  // free what a match made (never the shared materials)
  C.scrap = function (o) { if (!o) return; if (o.parent) o.parent.remove(o); o.traverse && o.traverse((q) => { if (q.geometry && !q.geometry._shared) q.geometry.dispose(); }); };

  /* ---- a sound that goes on, from a place --------------------------------- */
  const wails = [];
  C.wail = function (kind) {
    const A = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, bus = CBZ.audioLoopBus ? CBZ.audioLoopBus() : null;
    const W = { kind: kind, x: 0, z: 0, level: 0, t: 0, dead: false, set(x, z, l) { W.x = x; W.z = z; W.level = l; }, stop() { W.level = 0; W.dead = true; } };
    if (!A || !bus) return W;
    try {
      const out = A.createGain(); out.gain.value = 0;
      const pan = A.createStereoPanner ? A.createStereoPanner() : null;
      if (pan) { out.connect(pan); pan.connect(bus); } else out.connect(bus);
      const f = A.createBiquadFilter(); f.connect(out);
      W.out = out; W.pan = pan; W.f = f; W.src = [];
      if (kind === "spray") {                       // water under pressure
        const n = A.sampleRate * 2, buf = A.createBuffer(1, n, A.sampleRate), d = buf.getChannelData(0);
        let y = 0, s = 9137;
        for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const r = s / 1073741823.5 - 1; y += (r - y) * 0.55; d[i] = y; }
        const q = A.createBufferSource(); q.buffer = buf; q.loop = true; q.connect(f); q.start();
        f.type = "bandpass"; f.frequency.value = 1900; f.Q.value = 0.35; W.src.push(q); W.gain = 0.5; W.ref = 9;
      } else if (kind === "diesel") {
        for (let i = 0; i < 2; i++) { const o = A.createOscillator(); o.type = "sawtooth"; o.frequency.value = 34 + i * 1.7; o.connect(f); o.start(); W.src.push(o); }
        f.type = "lowpass"; f.frequency.value = 210; W.gain = 0.34; W.ref = 11;
      } else if (kind === "voice") {                 // somebody reading the news on a small speaker, through a wall
        for (let i = 0; i < 2; i++) { const o = A.createOscillator(); o.type = "sawtooth"; o.frequency.value = 118 * (i ? 2.01 : 1); o.connect(f); o.start(); W.src.push(o); }
        f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 1.5; W.gain = 0.20; W.ref = 3.6; W.syl = 0; W.open = 0;
      } else {                                       // two detuned horns on one motor
        for (let i = 0; i < 2; i++) { const o = A.createOscillator(); o.type = kind === "mast" ? "square" : "sawtooth"; o.frequency.value = 400; o.connect(f); o.start(); W.src.push(o); }
        f.type = "lowpass"; f.frequency.value = kind === "mast" ? 1100 : 2300; W.gain = kind === "mast" ? 0.20 : 0.13; W.ref = kind === "mast" ? 34 : 20;
      }
    } catch (e) { W.out = null; }
    wails.push(W);
    return W;
  };
  function wailTick(dt) {
    if (!wails.length) return;
    const A = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, cam = CBZ.camera;
    for (let i = wails.length - 1; i >= 0; i--) {
      const W = wails[i];
      W.t += dt;
      const live = g.state === "playing" && C.on();
      if (W.out && A && cam) {
        const dx = W.x - cam.position.x, dz = W.z - cam.position.z, d = Math.hypot(dx, dz);
        let k = live ? W.level * W.gain / (1 + (d / W.ref) * (d / W.ref)) : 0;
        if (W.kind === "voice") {                    // syllables: an open mouth, a shut one, a breath after a few of them, the pitch falling toward it
          W.syl -= dt;
          if (W.syl <= 0) { W.n = (W.n || 0) + 1; W.open = W.n % 9 === 0 ? 0 : W.open > 0.3 ? 0.12 : 0.65 + 0.35 * Math.random(); W.syl = W.n % 9 === 0 ? 0.32 : W.open > 0.3 ? 0.10 + 0.09 * Math.random() : 0.045;
            const p = 126 - 3.2 * (W.n % 9) + 9 * Math.random(); for (let k2 = 0; k2 < W.src.length; k2++) W.src[k2].frequency.setTargetAtTime(p * (k2 ? 2.01 : 1), A.currentTime, 0.03); W.f.frequency.setTargetAtTime(520 + 1150 * Math.random(), A.currentTime, 0.025); }
          k *= W.open;
        }
        W.out.gain.setTargetAtTime(k, A.currentTime, W.kind === "voice" ? 0.018 : 0.09);
        if (W.pan) { const e = cam.matrixWorld.elements; W.pan.pan.setTargetAtTime(clamp((dx * e[0] + dz * e[2]) / (d + 4), -0.85, 0.85), A.currentTime, 0.1); }
        if (W.kind === "wail") {                    // the American wail: up in a second and a half, down in three
          const u = (W.t % 4.4) / 4.4, q = u < 0.34 ? C.smooth(u / 0.34) : 1 - C.smooth((u - 0.34) / 0.66);
          for (let k2 = 0; k2 < W.src.length; k2++) W.src[k2].frequency.setTargetAtTime((620 + 760 * q) * (1 + k2 * 0.006), A.currentTime, 0.03);
        } else if (W.kind === "mast") {             // a motor siren takes seconds to wind up and seconds to run down
          const u = (W.t % 14) / 14, q = u < 0.45 ? 1 - Math.exp(-u * 9) : Math.exp(-(u - 0.45) * 5.5);
          for (let k2 = 0; k2 < W.src.length; k2++) W.src[k2].frequency.setTargetAtTime((k2 ? 1.2 : 1) * (150 + 330 * q), A.currentTime, 0.06);
        } else if (W.kind === "diesel" && W.revs) for (let k2 = 0; k2 < W.src.length; k2++) W.src[k2].frequency.setTargetAtTime(30 + 34 * W.revs + k2 * 1.7, A.currentTime, 0.15);
      }
      if (W.dead) {
        W.deadT = (W.deadT || 0) + dt;
        if (W.deadT > 0.8) {
          if (W.src) for (const s of W.src) { try { s.stop(); s.disconnect(); } catch (e) {} }
          if (W.out) { try { W.out.disconnect(); if (W.pan) W.pan.disconnect(); } catch (e) {} }
          wails.splice(i, 1);
        }
      }
    }
  }

  /* ---- the streets as the router wants them ------------------------------- */
  C.roads = function () {
    const A = C.arena(); if (!A) return null;
    if (A._svcRoads) return A._svcRoads;
    const S = A.plan && A.plan.streets, out = [];
    if (S) {
      (S.ave || []).forEach((s) => (s.runs || []).forEach((r) => out.push({ x: s.at, z: (r[0] + r[1]) / 2, vertical: true, len: Math.abs(r[1] - r[0]), w: 7 })));
      (S.cross || []).forEach((s) => (s.runs || []).forEach((r) => out.push({ x: (r[0] + r[1]) / 2, z: s.at, vertical: false, len: Math.abs(r[1] - r[0]), w: 7 })));
    }
    return (A._svcRoads = { roads: out });
  };
  // the point of the street nearest (x, z), pulled back from the ends
  C.kerb = function (x, z, out) {
    const W = C.roads(); out = out || {};
    let bd = 1e9;
    const R = W ? W.roads : [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i], h = Math.max(1, r.len / 2 - 3);
      const px = r.vertical ? r.x : clamp(x, r.x - h, r.x + h), pz = r.vertical ? clamp(z, r.z - h, r.z + h) : r.z;
      const d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; out.x = px; out.z = pz; out.vertical = r.vertical; out.d = d; }
    }
    return bd < 1e8 ? out : null;
  };

  /* ---- a vehicle with somewhere to be --------------------------------------- */
  const trucks = [];
  C.trucks = trucks;
  const usable = (c) => !!(c && !c.dead && !c._husk && !c._disaster && !c._wrecked && !c._scrapped && !c._flooded && !c.flung && c.group && c.group.parent);
  C.truck = function (model, x, z, h) {
    if (!CBZ.cityAddParkedCar || !CBZ.emergencyKit) return null;
    const M = CBZ.emergencyKit.models[model]; if (!M) return null;
    const car = CBZ.cityAddParkedCar(x, z, h, { force: true, model: M });
    if (!car) return null;
    const T = {
      model: model, car: car, homeX: x, homeZ: z, homeH: h, P: null, s: 0, v: 0, off: 0, wantOff: 0, state: "parked",
      siren: false, wail: null, t: 0, blockT: 0, done: null, bar: CBZ.emergencyKit.barOf ? CBZ.emergencyKit.barOf(car.group) : null,
      hw: model === "ambulance" ? 1.22 : 1.27, hl: model === "ambulance" ? 3.5 : 4.6,
      ok() { return usable(T.car) && !T.gone; },
      goTo(tx, tz, done) { return drive(T, tx, tz, done); },
      halt() { T.P = null; T.state = "parked"; T.v = 0; },
      drop() { T.gone = true; T.siren = false; if (T.wail) T.wail.stop(); T.wail = null; dark(T); const i = trucks.indexOf(T); if (i >= 0) trucks.splice(i, 1); },
      // a point on the vehicle, world (lx to its left, lz forward)
      at(lx, lz, out) { const p = T.car.pos || T.car.group.position, yaw = T.car.group.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw); out.x = p.x + lx * c + lz * s; out.z = p.z - lx * s + lz * c; return out; },
      yaw() { return T.car.group.rotation.y; },
    };
    car._svcTruck = true; car.ai = false; car.parked = true;
    trucks.push(T);
    return T;
  };
  function dark(T) { try { if (T.bar && CBZ.emergencyKit.dark) CBZ.emergencyKit.dark(T.bar); } catch (e) {} }
  function drive(T, tx, tz, done) {
    const W = C.roads(), RG = CBZ.roadGraph;
    if (!W || !RG || !T.ok()) return false;
    const p = T.car.pos;
    let pl = null;
    try { pl = RG.plan(W, { x: p.x, z: p.z }, { x: tx, z: tz }, {}); } catch (e) { pl = null; }
    if (!pl || !pl.pts || pl.pts.length < 2 || pl.ok === false) return false;
    T.P = RG.path(pl.pts, pl.radii);
    if (!(T.P && T.P.len > 1)) { T.P = null; return false; }
    T.caps = T.P.caps ? T.P.caps(T.siren ? 15 : 10, 3.2, 4.5) : null;
    T.s = 0; T.done = done || null; T.state = "driving"; T.blockT = 0; T.off = 0; T.wantOff = 0;
    // where it stands and the lane start are not the same place: carry the difference and ease it out
    const q = RG.pathAt(T.P, 0);
    T.ex = p.x - q.x; T.ez = p.z - q.z; T.eh = CBZ.moves ? CBZ.moves.wrap(T.car.group.rotation.y - q.h) : 0;
    return true;
  }
  const _p = { x: 0, z: 0 };
  // anything on the lane ahead at this offset? -> metres to it (99 = clear)
  function ahead(T, off, reach) {
    const RG = CBZ.roadGraph, cars = CBZ.cityCars || [];
    let best = 99;
    const q = RG.pathAt(T.P, Math.min(T.P.len, T.s + reach * 0.5)), rx = -Math.cos(q.h), rz = Math.sin(q.h);
    const cx = q.x - rx * off, cz = q.z - rz * off, fx = Math.sin(q.h), fz = Math.cos(q.h);
    const me = T.car.pos;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (c === T.car || !c.pos) continue;
      const dx = c.pos.x - me.x, dz = c.pos.z - me.z; if (dx * dx + dz * dz > 900) continue;
      const lx = (c.pos.x - cx) * rx + (c.pos.z - cz) * rz;
      const fwd = dx * fx + dz * fz; if (fwd < T.hl - 1 || fwd > reach + T.hl + 3) continue;
      if (Math.abs(lx) < T.hw + 1.15) best = Math.min(best, fwd - T.hl - 2.2);
    }
    return best;
  }
  // who is in front of her: metres to him. Whoever can walk gets out of the road, to the side he is nearer
  function people(T) {
    let best = 99;
    const h = T.car.group.rotation.y, fx = Math.sin(h), fz = Math.cos(h), rx = -fz, rz = fx, me = T.car.pos, L = CBZ.bots;
    for (let i = -1; i < L.length; i++) {
      const b = i < 0 ? CBZ.player : L[i]; if (!b || b.dead || b._ride) continue;
      const dx = b.pos.x - me.x, dz = b.pos.z - me.z, f = dx * fx + dz * fz; if (f < T.hl - 0.4 || f > T.hl + 20) continue;
      const l = dx * rx + dz * rz, w = Math.abs(l); if (w > T.hw + 1.2) continue;
      if (w < T.hw + 0.55 && f < T.hl + 14) best = Math.min(best, f - T.hl);
      if (i < 0 || T.v < 0.1 && f - T.hl > 6 || !C.idle(b)) continue;
      const sd = l < 0 ? -1 : 1, x = b.pos.x + rx * sd * (5.4 - w), z = b.pos.z + rz * sd * (5.4 - w);
      if (C.wet(x, z) > 0.4 || !C.claim(b, "aside")) continue;
      b._asideT = 3.5; C.go(b, x, z, { speed: 3.8, face: Math.atan2(-rx * sd, -rz * sd) });
    }
    return best;
  }
  // what is in the lane to her side of that offset and is not going to walk: a body, somebody being seen to
  function bodies(T, off, reach) {
    let best = 99;
    const q = CBZ.roadGraph.pathAt(T.P, Math.min(T.P.len, T.s + reach * 0.5)), rx = -Math.cos(q.h), rz = Math.sin(q.h), fx = Math.sin(q.h), fz = Math.cos(q.h), me = T.car.pos, L = CBZ.bots;
    for (let i = -1; i < L.length; i++) {
      const b = i < 0 ? CBZ.player : L[i]; if (!b || b._ride || (i >= 0 && !b.dead && !b._inj && C.up(b))) continue;
      const dx = b.pos.x - me.x, dz = b.pos.z - me.z, f = dx * fx + dz * fz; if (f < T.hl - 0.4 || f > reach + T.hl) continue;
      if (Math.abs((b.pos.x - q.x + rx * off) * rx + (b.pos.z - q.z + rz * off) * rz) < T.hw + 0.8) best = Math.min(best, f - T.hl);
    }
    return best;
  }
  function asides(dt) {
    const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (b._svc === "aside" && ((b._asideT -= dt) <= 0 || !b._errand || !C.up(b))) C.free(b); }
  }
  function truckTick(T, dt) {
    const K = CBZ.emergencyKit, car = T.car;
    T.t += dt;
    if (!T.ok()) { if (T.siren) { T.siren = false; } if (T.wail) { T.wail.stop(); T.wail = null; } T.P = null; T.state = "lost"; return; }
    if (T.lights && T.bar && K.flash) K.flash(T.bar, T.t);
    else if (T.wasLit && !T.lights) dark(T);
    T.wasLit = T.lights;
    if (T.siren && !T.wail) T.wail = C.wail("wail");
    if (T.wail) { T.wail.set(car.pos.x, car.pos.z, T.siren ? 1 : 0); if (!T.siren) { T.wail.stop(); T.wail = null; } }
    if (!T.P) { T.v = 0; return; }
    const RG = CBZ.roadGraph;
    // a kerb-parked car, a wreck: round it on the side with room
    T.look = (T.look || 0) - dt;
    if (T.look <= 0) {
      T.look = 0.2;
      const reach = 9 + T.v * 1.1;
      const see = (o) => Math.min(ahead(T, o, reach), bodies(T, o, reach));
      let pick = 0, room = see(0);
      if (room < 90) for (const o of [1.1, 2.2, 3.4, 4.6]) { const r2 = see(o); if (r2 > room + 0.5) { room = r2; pick = o; if (r2 > 90) break; } }
      T.wantOff = pick; T.room = room;
    }
    T.off += clamp(T.wantOff - T.off, -1.9 * dt, 1.9 * dt) * Math.min(1, T.v / 3 + 0.15);
    let cap = T.siren ? 15 : 10;
    if (T.caps && RG.capAt) cap = Math.min(cap, RG.capAt(T.P, T.s, T.caps) || cap);
    cap = Math.min(cap, Math.sqrt(2 * 4.2 * Math.max(0, T.P.len - T.s)) + 0.15);
    if (T.room < 90) cap = Math.min(cap, Math.sqrt(2 * 5 * Math.max(0, T.room)));
    const ppl = people(T);
    if (ppl < 9 && T.v < 1.2 && (T.honk = (T.honk || 0) - dt) <= 0) { T.honk = 1.6; if (CBZ.sfxAt) CBZ.sfxAt("horn", car.pos.x, car.pos.z, { volume: 0.9, pitch: T.model === "firetruck" ? 0.7 : 0.95 }); }
    if (ppl < 90) cap = Math.min(cap, Math.sqrt(2 * 6 * Math.max(0, ppl - 0.8)));
    T.v += clamp(cap - T.v, -7.5 * dt, 3.4 * dt);
    if (T.v < 0.05 && cap < 0.1) T.v = 0;
    T.blockT = T.v < 0.25 ? T.blockT + dt : 0;
    const s0 = T.s;
    T.s = Math.min(T.P.len, T.s + T.v * dt);
    const q = RG.pathAt(T.P, T.s), k = Math.exp(-T.s / 6);
    const rx = -Math.cos(q.h), rz = Math.sin(q.h);
    const nx = q.x - rx * T.off + T.ex * k, nz = q.z - rz * T.off + T.ez * k;
    // it points where it is going
    const mx = nx - car.pos.x, mz = nz - car.pos.z, mm = Math.hypot(mx, mz);
    let h = q.h + T.eh * k;
    if (mm > 0.02 && T.v > 1) h = q.h + clamp(CBZ.moves.wrap(Math.atan2(mx, mz) - q.h), -0.5, 0.5);
    const cur = car.group.rotation.y;
    const yaw = cur + clamp(CBZ.moves.wrap(h - cur), -1.5 * dt, 1.5 * dt) * Math.min(1, T.v / 2);
    car.pos.x = nx; car.pos.z = nz; car.heading = yaw; car.group.rotation.y = yaw; car.v = T.v;
    const gy = CBZ.cityCarGroundY ? CBZ.cityCarGroundY(nx, nz, null, car) : C.ground(nx, nz);
    if (Number.isFinite(gy)) car.group.position.y = gy;
    if (car.pos !== car.group.position) { car.group.position.x = nx; car.group.position.z = nz; }
    T.moved = T.s - s0;
    // (stopped by something that is not going to move: this is as far as she goes)
    if (T.s >= T.P.len - 0.3 && T.v < 0.6 || T.blockT > 5) {
      T.P = null; T.v = 0; car.v = 0; T.state = "parked";
      const f = T.done; T.done = null; if (f) f(T);
    }
  }

  /* ---- in and out of a cab --------------------------------------------------
     A big cab is climbed down backward: both hands on the rail, the outside
     foot to the step, the other to the road. `seat` = { x, y, z } in the
     vehicle's own frame (x to its left), y the seat's floor. */
  const climbs = [];
  // the seats this body really has (city/carseats.js), driver first
  C.seats = function (T) {
    if (T.seats) return T.seats;
    const out = [], hi = T.model === "firetruck", ids = hi ? ["driver", "shotgun", "rearL", "rearR"] : ["driver", "shotgun"];
    for (let i = 0; i < ids.length; i++) {
      let a = null;
      try { const p = CBZ.carSeatPlacement && CBZ.carSeatPlacement(T.car, ids[i]); a = p && p.anchor; } catch (e) {}
      const s = i & 1 ? -1 : 1, z = i > 1 ? 2.1 : hi ? 3.05 : 1.62;
      out.push(a && Number.isFinite(a.x) && a.x * s > 0.1 ? { x: a.x, y: a.y, z: a.z, ref: { cushion: a.cushionH || 0.4, floorBelow: 0, kind: "car" } }
        : { x: 0.52 * s, y: hi ? 1.22 : 0.64, z: z, ref: { cushion: 0.42, floorBelow: 0, kind: "car" } });
    }
    return (T.seats = out);
  };
  C.seated = function (b, T, seat) {
    C.hold(b); b._ride = T; b._seat = seat;
    b.char.sitting = true; b.char.seatRef = seat.ref || null;
  };
  /* everybody to his own door and in; true when they are all sat down */
  C.board = function (T, L) {
    const S = C.seats(T); let n = 0;
    for (let i = 0; i < L.length; i++) {
      const b = L[i], q = S[i % S.length];
      if (b._ride) { if (!C.climbing(b)) n++; continue; }
      const sd = q.x < 0 ? -1 : 1; T.at(sd * (T.hw + 0.5), q.z, _q);
      if (C.go(b, _q.x, _q.z, { speed: 4, face: T.yaw() - sd * Math.PI / 2 }) < 0.5) { C.stop(b); C.climb(b, T, q, false); }
    }
    return n === L.length;
  };
  /* and out again; true when they are all on the road */
  C.alight = function (T, L) {
    let out = true;
    for (let i = 0; i < L.length; i++) { const b = L[i]; if (!b._ride) continue; out = false; if (!C.climbing(b)) C.climb(b, T, b._seat || C.seats(T)[i], true); }
    return out;
  };
  C.climb = function (b, T, seat, down, cb) {
    for (let i = 0; i < climbs.length; i++) if (climbs[i].b === b) return;
    C.hold(b); b._ride = T; b._seat = seat;
    climbs.push({ b, T, seat, down, cb, t: 0, dur: down ? 1.5 : 1.7 });
    if (CBZ.sfxAt) CBZ.sfxAt("door_open", b.pos.x, b.pos.z, { volume: 0.5 });
  };
  C.climbing = (b) => climbs.some((c) => c.b === b);
  const _v = new THREE.Vector3(), _q = { x: 0, z: 0 };
  function lerp(a, b, t) { return a + (b - a) * t; }
  function climbTick(c, dt) {
    const b = c.b, T = c.T, S = c.seat, sd = S.x < 0 ? -1 : 1;
    if (b.dead || !T.car.group) return true;
    c.t += dt;
    const u = clamp(c.t / c.dur, 0, 1), k = c.down ? u : 1 - u;       // 0 seated .. 1 on the road
    const base = T.car.group.position.y;
    const lx1 = sd * (T.hw - 0.12), lx2 = sd * (T.hw + 0.46);
    const a1 = C.smooth(k / 0.36), a2 = C.smooth((k - 0.36) / 0.64);
    const lx = k < 0.36 ? lerp(S.x, lx1, a1) : lerp(lx1, lx2, a2);
    T.at(lx, S.z, _q);
    const road = C.ground(_q.x, _q.z);
    // two drops, a foot at a time
    const stepY = a2 < 0.5 ? lerp(base + S.y, base + S.y * 0.5, C.smooth(a2 * 2)) : lerp(base + S.y * 0.5, road, C.smooth(a2 * 2 - 1));
    b.pos.x = _q.x; b.pos.z = _q.z; b.pos.y = k < 0.36 ? base + S.y : stepY;
    const inYaw = T.yaw(), outYaw = T.yaw() - sd * Math.PI / 2;        // facing the cab
    b.group.rotation.set(0, lerp(0, CBZ.moves.wrap(outYaw - inYaw), a1) + inYaw, 0);
    b.char.sitting = k < 0.14; b.char.seatRef = k < 0.14 ? S.ref || null : null;
    C.pose(b, dt, 0);
    c.k = k; c.a2 = a2;
    if (u >= 1) {
      if (c.down) { b._ride = null; b.char.sitting = false; b.char.seatRef = null; C.let(b); if (CBZ.sfxAt) CBZ.sfxAt("land", b.pos.x, b.pos.z, { volume: 0.35 }); }
      else { C.seated(b, T, S); if (CBZ.sfxAt) CBZ.sfxAt("door_close", b.pos.x, b.pos.z, { volume: 0.6 }); }
      if (c.cb) c.cb(b);
      return true;
    }
    return false;
  }
  function climbLate(c) {
    const b = c.b, T = c.T, S = c.seat, ch = b.char, sd = S.x < 0 ? -1 : 1;
    if (!ch || c.k == null || c.k < 0.16) return;
    const w = C.smooth((c.k - 0.16) / 0.2) * (1 - C.smooth((c.k - 0.86) / 0.14));
    if (w <= 0.01) return;
    const base = T.car.group.position.y;
    for (let i = 0; i < 2; i++) {
      T.at(sd * (T.hw + 0.04), S.z + (i ? -0.34 : 0.34), _q);
      _v.set(_q.x, Math.min(base + S.y + 1.35, b.pos.y + 1.55), _q.z);
      C.reach(ch, _v, (i === 0) === (sd > 0) ? "r" : "l", w);
      if (ch.setHandPose) ch.setHandPose(i ? "l" : "r", "grip");
    }
    // the legs: one bent on the step while the other goes for the next
    const P = ch.parts, L = ch.low || {}, s2 = Math.sin(clamp(c.a2, 0, 1) * Math.PI * 2);
    if (P.ll) { P.ll.rotation.x += Math.max(0, s2) * -0.7 * w; P.rl.rotation.x += Math.max(0, -s2) * -0.7 * w; }
    if (L.ll) { L.ll.rotation.x += Math.max(0, s2) * 1.05 * w; L.rl.rotation.x += Math.max(0, -s2) * 1.05 * w; }
  }
  // whoever rides, rides: his seat in the vehicle's own frame, every frame
  function riders(dt) {
    const L = CBZ.bots;
    for (let i = 0; i < L.length; i++) {
      const b = L[i], T = b._ride;
      if (!T || !b._seat || b.dead || b._stretch) continue;
      if (C.climbing(b)) continue;
      if (!T.ok || !T.ok()) { b._ride = null; if (b.char) { b.char.sitting = false; b.char.seatRef = null; } C.let(b); continue; }
      T.at(b._seat.x, b._seat.z, _q);
      b.pos.x = _q.x; b.pos.z = _q.z; b.pos.y = T.car.group.position.y + b._seat.y;
      b.group.rotation.set(0, T.yaw() + (b._seat.yaw || 0), 0);
      b.char.sitting = true; b.char.seatRef = b._seat.ref || null;
      C.pose(b, dt, 0);
    }
  }

  /* ---- a body lifted, a thing carried: the shared bits ---------------------- */
  // which way is somebody lying: from his belt toward his head, flat on the ground
  const _a = new THREE.Vector3(), _b2 = new THREE.Vector3();
  C.lieDir = function (b, out) {
    const V = CBZ.verbs; out = out || {};
    if (V && V.contactPoint && b.char && V.contactPoint(b.char, "belt", _a) && V.contactPoint(b.char, "headCenter", _b2)) {
      const dx = _b2.x - _a.x, dz = _b2.z - _a.z, m = Math.hypot(dx, dz);
      if (m > 0.12) { out.x = dx / m; out.z = dz / m; return out; }
    }
    const y = b.group.rotation.y; out.x = -Math.sin(y); out.z = -Math.cos(y);
    return out;
  };
  C.point = function (b, name, out) { const V = CBZ.verbs; if (V && V.contactPoint && b.char) { const r = V.contactPoint(b.char, name, out); if (r) return out; } return out.copy(b.pos).setY(b.pos.y + 0.3); };
  // dust, steam, spray: the engine every other puff in the game goes through (systems/gpufx.js)
  C.puff = function (look, o) { const GP = CBZ.gpuParticles; if (GP && GP.emit) { try { GP.emit(look, o); } catch (e) {} } };
  C.say = function (who, line, secs, o) { if (CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(who, line, Object.assign({ secs: secs || 2.4 }, o || {})); } catch (e) {} } };

  /* ---- the clock -------------------------------------------------------------- */
  CBZ.onUpdate(22.6, function (dt) {
    if (!C.on()) return;
    if (stats !== surv().stats) {
      stats = surv().stats;
      for (let i = trucks.length - 1; i >= 0; i--) { const T = trucks[i]; T.drop(); try { if (CBZ.cityScrapCar && T.car) CBZ.cityScrapCar(T.car); } catch (e) {} }
      climbs.length = 0;
      for (const w of wails) w.stop();
      for (const f of resets) f(surv().arena);
    }
    errands(dt);
  });
  CBZ.onUpdate(23.6, function (dt) {
    if (!C.on()) return;
    asides(dt);
    for (let i = trucks.length - 1; i >= 0; i--) truckTick(trucks[i], dt);
    for (let i = climbs.length - 1; i >= 0; i--) if (climbTick(climbs[i], dt)) climbs.splice(i, 1);
    riders(dt);
  });
  CBZ.onUpdate(91.7, function (dt) {
    if (!C.on()) return;
    for (let i = 0; i < climbs.length; i++) climbLate(climbs[i]);
    for (let i = 0; i < lates.length; i++) lates[i](dt);
  });
  if (CBZ.onAlways) CBZ.onAlways(86.5, wailTick);
})();
