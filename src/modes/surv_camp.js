/* ============================================================
   modes/surv_camp.js: CBZ.survCamp, THE LAWN BY THE CHURCH.

   Between two disasters a hundred people used to go back to strolling. Now
   there is somewhere to go: an awning on the lawn beside St. Mary's with six
   cots under it, a table with a water can and bread on it, benches, and the
   ambulance and the fire engine at the kerb (surv_medics.js, surv_fire.js
   ask this file for their bays).

   WHO IS THERE IS WHO CAME. In a calm the people nearest walk over and sit
   down; the ones who were hurt come from wherever they were patched up and
   take a cot; whoever patched somebody up kneels beside that cot for a while.
   They drink, look at each other, say what they saw. When it starts again
   they get up and run like everybody else. Nobody is spawned, nobody waits
   off screen.

   YOU use the same things: a cup off the table, a piece of bread, a cot. A
   cot puts you on your feet better than standing about does.

   THE WIND TAKES IT. A hurricane or a tornado has the canvas off its poles;
   two people put it back up when it is quiet.

   API: bay(kind) -> { x, z, h, side } | null · cot(p) -> bed | null ·
        send(b, want) · rest(p) · center · lines(fn)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const g = CBZ.game, clamp = C.clamp, smooth = C.smooth, MV = () => CBZ.moves;
  const PHONE = CBZ.deviceClass === "phone";
  // the quiet between two rounds is long enough to walk somewhere and sit down
  CBZ.CONFIG.SURV_CALM_MIN = 28; CBZ.CONFIG.SURV_CALM_MAX = 38;
  const K = CBZ.survCamp = { center: null, people: [], cots: [], seats: [] };
  const HOLDS = PHONE ? 8 : 14;                       // people the lawn takes
  let S = null;                                        // this arena's camp

  /* ---- where: the strip of grass between the church and the street -------- */
  function site(A) {
    let ch = null;
    for (const b of A.fragile || []) if (/church|St\. Mary/i.test(b.name || (b.lot && b.lot.name) || "")) ch = b;
    const cross = A.plan && A.plan.streets && A.plan.streets.cross;
    if (!ch || !cross) return null;
    const x = ch.ox != null ? ch.ox : ch.x, z = ch.oz != null ? ch.oz : ch.z;
    let at = null;
    for (const s of cross) if (s.at > z && (s.runs || []).some((r) => x > r[0] && x < r[1]) && (at == null || s.at < at)) at = s.at;
    if (at == null || at - z > 60) return null;
    // (a rotated lot keeps its own width and depth: the church's door looks at Church Street)
    const deep = Math.abs(Math.sin(ch.rotY || 0)) > 0.7 ? ch.w : ch.d;
    const z0 = z + deep / 2 + 0.9, z1 = at - 6.1;
    if (z1 - z0 < 6) return null;
    return { x: x + 1.5, z0, z1, street: at, ch };
  }
  function clearOf(A, x, z, r) {
    for (const t of A.flammable || []) if (Math.hypot(t.x - x, t.z - z) < r) return false;
    return true;
  }
  // slide the whole layout along the lawn until no tree stands in the canopy
  function slide(A, q) {
    let best = q.x, bs = -1;
    for (const dx of [0, 1.5, -1.5, 3, -3, 4.5, 6, -4.5, 7.5]) {
      let ok = 0;
      for (let u = -4.4; u <= 7.4; u += 1.1) for (const v of [1.4, 3.6, 5.8]) if (clearOf(A, q.x + dx + u, q.z0 + v, 1.1)) ok++;
      ok -= Math.abs(dx) * 0.05;
      if (ok > bs) { bs = ok; best = q.x + dx; }
    }
    return best;
  }

  /* ---- what it is made of ---------------------------------------------------- */
  const WOOD = 0x8a6a45, DARK = 0x4b3a28, STEEL = 0x9aa0a4, CANVAS = 0x6f7a5a, SHEET = 0xdcd8cc, BLUE = 0x3f5f86;
  function cotMesh(i) {
    const B = C.build();
    B.box(0.74, 0.035, 1.92, 0, 0.42, 0, CANVAS);
    for (const s of [-1, 1]) B.rod(0.018, s * 0.37, 0.42, -0.98, s * 0.37, 0.42, 0.98, STEEL);
    for (const z of [-0.8, 0, 0.8]) { B.rod(0.014, -0.35, 0, z, 0.35, 0.41, z, STEEL); B.rod(0.014, 0.35, 0, z, -0.35, 0.41, z, STEEL); }
    B.box(0.44, 0.09, 0.28, 0, 0.48, 0.78, SHEET);
    B.box(0.52, 0.10, 0.30, 0, 0.49, -0.74, i & 1 ? BLUE : 0x8c4a3c);               // a blanket, folded at the foot
    B.box(0.52, 0.02, 0.30, 0, 0.51, -0.74, i & 1 ? 0x4c6f9a : 0x9c5a4a);
    return B.mesh();
  }
  function benchMesh() {
    const B = C.build();
    B.box(0.32, 0.045, 1.75, 0, 0.43, 0, WOOD); B.box(0.30, 0.012, 1.73, 0, 0.456, 0, 0x9a7850);
    for (const z of [-0.66, 0.66]) { B.box(0.30, 0.41, 0.06, 0, 0.205, z, DARK); }
    B.box(0.05, 0.08, 1.3, 0, 0.30, 0, DARK);
    return B.mesh();
  }
  const TABLE = { cup: [0.06, 0.79, 0.45], bread: [0.02, 0.80, -0.42] };
  function tableMesh() {
    const B = C.build();
    B.box(0.80, 0.04, 2.3, 0, 0.74, 0, WOOD);
    for (const s of [-1, 1]) for (const z of [-0.98, 0.98]) B.rod(0.022, s * 0.33, 0, z, s * 0.33, 0.73, z, STEEL);
    // the water can and its tap, a stack of cups, a crate of bottles underneath
    B.cyl(0.155, 0.42, -0.10, 0.98, 0.72, 0xd9772b); B.cyl(0.16, 0.05, -0.10, 1.21, 0.72, 0xeeeae0); B.box(0.05, 0.03, 0.03, 0.07, 0.83, 0.72, 0x222222);
    for (let i = 0; i < 5; i++) B.cyl(0.035, 0.085, 0.10 + (i % 2) * 0.085, 0.80, 0.34 + (i >> 1) * 0.09, 0xf1eee4);
    B.box(0.42, 0.24, 0.62, 0, 0.13, -0.55, 0x3d6b46); for (let i = 0; i < 6; i++) B.cyl(0.035, 0.24, -0.12 + (i % 3) * 0.12, 0.30, -0.70 + (i > 2 ? 0.28 : 0), 0xbcd6de);
    // bread on a board, a knife, a pot
    B.box(0.34, 0.02, 0.56, -0.02, 0.77, -0.44, 0xb8905c);
    for (const z of [-0.60, -0.44, -0.28]) B.ball(0.075, -0.05, 0.815, z, 0xb67a3c, 0.62);
    B.box(0.02, 0.008, 0.24, 0.14, 0.785, -0.44, 0xc8ccd0);
    B.cyl(0.14, 0.17, -0.12, 0.845, -0.02, 0x5b6066); B.cyl(0.15, 0.015, -0.12, 0.935, -0.02, 0x7a8086);
    // the radio (modes/surv_warn.js)
    B.box(0.11, 0.17, 0.26, 0.20, 0.845, 1.00, 0x3a4348); B.cyl(0.060, 0.006, 0.257, 0.835, 1.045, 0x15181a, 0, 0, Math.PI / 2); B.box(0.006, 0.05, 0.08, 0.257, 0.865, 0.93, 0xc9c4a0); B.rod(0.004, 0.20, 0.93, 0.90, 0.17, 1.33, 0.80, 0xb9bec0);
    return B.mesh();
  }
  /* the canvas: a ridge along its length, sagging between the poles, a deep hem.
     It is its own mesh because it is the thing the wind takes. */
  const CW = 9.2, CD = 4.5, CH = 2.35, RIDGE = 0.72;
  function canvasGeo() {
    const nx = 24, nz = 10, g2 = new THREE.PlaneGeometry(1, 1, nx, nz), p = g2.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5;
      const bay = Math.abs(Math.sin(u * Math.PI * 3)), across = 1 - Math.abs(v - 0.5) * 2;
      let y = CH + RIDGE * across - 0.09 * bay * (0.35 + across * 0.6);
      let z = (v - 0.5) * CD;
      if (v < 0.001 || v > 0.999) { y -= 0.30 + 0.04 * Math.cos(u * 60); z *= 1.012; }     // the hem hangs, scalloped
      p.setXYZ(i, (u - 0.5) * CW, y, z);
    }
    g2.computeVertexNormals();
    return g2;
  }
  function poleMesh(gy) {
    const B = C.build();
    for (let i = 0; i < 4; i++) {
      const x = -CW / 2 + 0.12 + i * (CW - 0.24) / 3;
      for (const s of [-1, 1]) {
        B.rod(0.024, x, gy(x, s * CD / 2) , s * (CD / 2 - 0.06), x, CH - 0.02, s * (CD / 2 - 0.06), STEEL);
        // a guy line from every pole head to a peg outside it
        const px = x + (i === 0 ? -0.9 : i === 3 ? 0.9 : 0), pz = s * (CD / 2 + (i === 0 || i === 3 ? 0.6 : 0.9));
        if (s < 0 || i === 0 || i === 3) { B.rod(0.006, x, CH - 0.05, s * (CD / 2 - 0.06), px, gy(px, pz) + 0.05, pz, 0xe6e0cc); B.rod(0.012, px, gy(px, pz) - 0.1, pz, px, gy(px, pz) + 0.1, pz, DARK); }
      }
      B.rod(0.02, x, CH - 0.02, -CD / 2 + 0.06, x, CH + RIDGE - 0.03, 0, STEEL); B.rod(0.02, x, CH - 0.02, CD / 2 - 0.06, x, CH + RIDGE - 0.03, 0, STEEL);
    }
    B.rod(0.02, -CW / 2 + 0.12, CH + RIDGE - 0.03, 0, CW / 2 - 0.12, CH + RIDGE - 0.03, 0, STEEL);
    return B.mesh();
  }

  /* ---- put up once per island ------------------------------------------------- */
  function build(A) {
    const q = site(A);
    S = A._survCamp = { ok: false, bays: {} };
    if (!q) return;
    const x0 = slide(A, q), root = new THREE.Group();
    root.name = "surv-camp"; A.root.add(root);
    const cz = q.z0 + 2.35;                                         // the canopy's middle
    S.root = root; S.x = x0; S.z = cz; S.street = q.street;
    S.gy = C.ground(x0, cz);
    const at = (u, v) => [x0 + u, cz + v];
    const put = (m, u, v, yaw) => { const p = at(u, v); m.position.set(p[0], C.ground(p[0], p[1]), p[1]); m.rotation.y = yaw || 0; root.add(C.still(m)); return m; };
    // the poles stand in the ground they are on; the canvas hangs level from them
    const poles = poleMesh((px, pz) => C.ground(x0 + px, cz + pz) - S.gy);
    poles.position.set(x0, S.gy, cz); root.add(C.still(poles));
    const cm = new THREE.MeshLambertMaterial({ color: 0xe4dfcf, side: THREE.DoubleSide });
    S.canvas = new THREE.Mesh(canvasGeo(), cm); S.canvas.castShadow = true; S.canvas.receiveShadow = true;
    S.canvas.position.set(x0, S.gy, cz); root.add(S.canvas);
    S.up = 1; S.torn = false;
    // cots: heads to the church
    K.cots.length = K.seats.length = 0;
    const cots = PHONE ? 4 : 6;
    for (let i = 0; i < cots; i++) {
      const u = (i - (cots - 1) / 2) * 1.44; put(cotMesh(i), u, -0.35, Math.PI);
      const p = at(u, -0.35), gy = C.ground(p[0], p[1]);
      K.cots.push({ x: p[0], z: p[1], hx: 0, hz: -1, len: 1.95, y: gy, top: gy + 0.44, kind: "cot", who: null, i });
      CBZ.colliderAdd ? CBZ.colliderAdd({ minX: p[0] - 0.22, maxX: p[0] + 0.22, minZ: p[1] - 0.85, maxZ: p[1] + 0.85, y0: gy, y1: gy + 0.44, _camp: true }) : 0;
    }
    // benches in pairs, facing each other, on the street side of the canopy
    const bv = 3.55;
    for (const c of PHONE ? [0] : [-2.7, 1.6]) for (const s of [-1, 1]) {
      const u = c + s * 0.95; put(benchMesh(), u, bv, 0);
      const p = at(u, bv);
      CBZ.colliderAdd ? CBZ.colliderAdd({ minX: p[0] - 0.12, maxX: p[0] + 0.12, minZ: p[1] - 0.8, maxZ: p[1] + 0.8, y0: C.ground(p[0], p[1]), y1: C.ground(p[0], p[1]) + 0.45, _camp: true }) : 0;
      for (const dz of [-0.45, 0.45]) { const gy = C.ground(p[0], p[1] + dz); K.seats.push({ x: p[0], z: p[1] + dz, y: gy, face: s > 0 ? -Math.PI / 2 : Math.PI / 2, cushion: 0.46, kind: "bench", who: null, pair: c + "/" + dz, i: K.seats.length }); }
    }
    // the table at the end, with its long side to the cots
    S.table = put(tableMesh(), CW / 2 + 1.25, -0.2, 0);
    const t = at(CW / 2 + 1.25, -0.2), ty = C.ground(t[0], t[1]);
    CBZ.colliderAdd ? CBZ.colliderAdd({ minX: t[0] - 0.4, maxX: t[0] + 0.4, minZ: t[1] - 1.15, maxZ: t[1] + 1.15, y0: ty, y1: ty + 0.78, _camp: true }) : 0;
    S.cup = { x: t[0] + TABLE.cup[0], y: ty + TABLE.cup[1] + 0.05, z: t[1] + TABLE.cup[2] };
    S.bread = { x: t[0] + TABLE.bread[0], y: ty + TABLE.bread[1] + 0.03, z: t[1] + TABLE.bread[2] };
    S.radio = { x: t[0] + 0.2, y: ty + 0.95, z: t[1] + 1.0 };
    S.drop = at(4.15, 1.7);                                         // where a trolley is brought up to: the end of the awning
    // the kerb outside: the ambulance nearest the awning, the engine behind her
    const kerb = q.street - 2.35;
    S.bays.ambulance = bay(A, x0 - 1.5, kerb, 3.6); S.bays.firetruck = bay(A, x0 + 9.6, kerb, 4.8);
    if (Math.abs(S.bays.firetruck.x - S.bays.ambulance.x) < 9.4) S.bays.firetruck.x = S.bays.ambulance.x + 9.6;
    S.ok = true;
  }
  // westbound along the kerb, clear of the cars that are parked there
  function bay(A, x, z, half) {
    let bx = x;
    for (const dx of [0, 2, -2, 4, 6, -4, 8, 10]) {
      let ok = true;
      for (const s of A.carSpots || []) if (Math.abs(s.z - z) < 3.2 && Math.abs(s.x - (x + dx)) < half + 3) { ok = false; break; }
      if (ok) { bx = x + dx; break; }
    }
    return { x: bx, z, h: -Math.PI / 2, side: -1 };
  }
  K.bay = (kind) => (S && S.ok ? S.bays[kind] || null : null);
  K.at = () => (S && S.ok ? S : null);

  /* ---- who is here ---------------------------------------------------------------- */
  const people = K.people;
  const rec = (b) => { for (const p of people) if (p.b === b) return p; return null; };
  const freeCot = () => { for (const c of K.cots) if (!c.who) return c; return null; };
  const freeSeat = () => { let best = null, bn = -1; for (const s of K.seats) { if (s.who) continue; let n = 0; for (const o of K.seats) if (o.who && o.pair === s.pair) n += 3; else if (o.who && Math.abs(o.x - s.x) < 2) n++; if (n > bn) { bn = n; best = s; } } return best; };
  K.cot = function (p) { if (!S || !S.ok) return null; const r = p && rec(p); if (r && r.spot && r.kind === "cot") return r.spot; return freeCot(); };
  // open for sitting down at: nothing falling, nothing blowing, nothing coming
  const OUT = { storm: 1, meteor: 1 };
  function open() {
    if (!S || !S.ok || C.shut()) return false;
    const D = CBZ.disasters;
    if (D && D.state && D.state() !== "idle" && OUT[D.currentId()]) return false;
    return C.danger(S.x, S.z) < 0.15;
  }
  K.open = open;
  function add(b, kind, spot, st) {
    if (!C.claim(b, "camp")) return null;
    const p = { b, kind, spot, st: st || "go", t: 0, act: 2 + (b.reactivity || 0) * 6, sip: 0, cup: false };
    if (spot) spot.who = b;
    people.push(p);
    return p;
  }
  /* somebody who has been hurt, or is only tired: want 1 = he should lie down.
     by = whoever he is here for: a hand to hold if he is in a cot, else the place beside him */
  K.send = function (b, want, by) {
    if (!S || !S.ok || !b || b.dead || rec(b) || !C.idle(b) || people.length >= HOLDS + 3 || C.shut()) return false;
    const r = by && rec(by);
    if (r && r.kind === "cot" && !r.watched) return !!vigil(b, r);
    const c = want >= 0.8 ? freeCot() : null, s = c || (r && r.kind === "seat" && beside(r.spot)) || freeSeat();
    if (!s) return false;
    return !!add(b, c ? "cot" : "seat", s);
  };
  function beside(q) { let best = null, bd = 1.1; for (const s of K.seats) { const d = Math.hypot(s.x - q.x, s.z - q.z); if (!s.who && d < bd) { bd = d; best = s; } } return best; }
  // on his knees by the cot with his hand in both of hers
  function vigil(m, p) {
    const v = add(m, "vigil", null); if (!v) return null;
    p.watched = true; v.spot = { x: p.spot.x, z: p.spot.z, pair: "", who: null }; v.spot2 = p; return v;
  }
  // he is standing by the cots already (off the trolley)
  K.rest = function (b) { return K.send(b, 1); };
  function drop(p, quick, to) {
    const b = p.b, i = people.indexOf(p);
    if (i >= 0) people.splice(i, 1);
    if (p.spot && p.spot.who === b) p.spot.who = null;
    cupOff(p);
    if (b._svc !== "camp") return;
    b._bedfast = false;
    if (quick || MV().posture(b) === "stand") { C.free(b); if (to) C.claim(b, to); return; }
    // he gets up as anybody gets up, and only then is he his own again
    leaving.push({ b, t: 0, to: to || null });
    MV().stand(b, { onDone() {} });
  }
  const leaving = [];
  /* called away from it (the boat): up the way anybody gets up, and then he is
     `to`'s. null = never mind, he is his own man when he is on his feet. */
  K.rouse = function (b, to) {
    const p = rec(b); if (p) return drop(p, false, to);
    for (const L of leaving) if (L.b === b) L.to = to || null;
  };
  K.rising = (b) => leaving.some((L) => L.b === b);
  function leaveTick(dt) {
    for (let i = leaving.length - 1; i >= 0; i--) {
      const L = leaving[i], b = L.b; L.t += dt;
      if (b.dead || b._svc !== "camp") { leaving.splice(i, 1); continue; }
      C.pose(b, dt, 0);
      if (L.t > 3 || (MV().posture(b) === "stand" && !MV().busy(b)) || C.danger(b.pos.x, b.pos.z) > 0.7) { leaving.splice(i, 1); C.free(b); if (L.to) C.claim(b, L.to); }
    }
  }

  /* ---- each of them, a frame at a time ------------------------------------------------ */
  function personTick(p, dt, ok) {
    const b = p.b; p.t += dt;
    if (b.dead || b._svc !== "camp" || CBZ.bots.indexOf(b) < 0) { if (p.spot && p.spot.who === b) p.spot.who = null; cupOff(p); people.splice(people.indexOf(p), 1); return; }
    const hot = C.danger(b.pos.x, b.pos.z);
    if (!C.up(b) || hot > 0.6 || b.swim) return drop(p, true);
    if (!ok) return drop(p, false);
    if (p.st === "go") {
      const s = p.spot;
      // to the open side of it: in front of the bench, the foot of the cot
      const tx = p.kind === "cot" ? s.x + 0.72 : p.kind === "vigil" ? s.x + 0.74 : s.x + Math.sin(s.face) * 0.62, tz = p.kind === "cot" ? s.z + 0.9 : p.kind === "vigil" ? s.z - 0.35 : s.z + Math.cos(s.face) * 0.62;
      const d = C.go(b, tx, tz, { speed: 2.7 });
      if (d < 0.9) {
        C.stop(b); C.hold(b); p.st = "down"; p.t = 0;
        let r = false;
        if (p.kind === "cot") { b._bedfast = true; r = MV().lie(b, s, { onDone() { p.st = "set"; p.t = 0; }, onAbort() { p.st = "bad"; } }); }
        else if (p.kind === "vigil") r = MV().kneel(b, { at: { x: s.x + 0.60, z: s.z - 0.35 }, look: { x: s.x, z: s.z - 0.35 }, onDone() { p.st = "set"; p.t = 0; }, onAbort() { p.st = "bad"; } });
        else r = MV().sit(b, s, { onDone() { p.st = "set"; p.t = 0; }, onAbort() { p.st = "bad"; } });
        if (!r) p.st = "bad";
      } else if (p.t > 55) return drop(p, true);
      return;
    }
    if (p.st === "bad") return drop(p, true);
    C.pose(b, dt, 0);
    if (p.st === "down") { if (p.t > 9) drop(p, true); return; }
    // set: he mends, slowly
    if (b.hp < 100) b.hp = Math.min(100, b.hp + (p.kind === "cot" ? 2.2 : 0.8) * dt);
    if (p.kind === "vigil" && (p.t > 26 || !p.spot2 || p.spot2.b.dead || people.indexOf(p.spot2) < 0)) return drop(p, false);
    if (p.kind === "cot" && b.hp >= 99 && p.t > 30) { if (b.life && b.life.lame < 0.4) b.life.lame = 0; return drop(p, false); }
    if (p.kind === "seat") {
      p.act -= dt;
      if (p.sip > 0) p.sip = Math.max(0, p.sip - dt);
      else if (p.act <= 0) { p.act = 6 + (b.reactivity || 0) * 7; if (p.cup || p.spot.i % 2 === 0) { cupOn(p); p.sip = 2.2; } }
    }
  }

  /* ---- a cup in a hand ----------------------------------------------------------------- */
  let CUP = null, LOAF = null;
  function thing(kind) {
    if (kind === "bread") { if (!LOAF) { LOAF = C.build().ball(0.062, 0, 0, 0, 0xb67a3c, 0.66).box(0.05, 0.004, 0.07, 0, 0.041, 0, 0xe6c48c).geo(); LOAF._shared = true; } return new THREE.Mesh(LOAF, C.mat()); }
    if (!CUP) { const B = C.build(); B.cyl(0.034, 0.085, 0, 0, 0, 0xf1eee4); B.cyl(0.030, 0.004, 0, 0.041, 0, 0x7fa6b4); CUP = B.geo(); CUP._shared = true; }
    return new THREE.Mesh(CUP, C.mat());
  }
  function cupOn(p) {
    const so = p.b.char && p.b.char.sockets && p.b.char.sockets.rightHand;
    if (p.cup || !so) return;
    p.cupM = thing("cup"); p.cupM.position.set(0, -0.03, 0.03); so.add(p.cupM); p.cup = true;
  }
  function cupOff(p) { if (p.cupM && p.cupM.parent) p.cupM.parent.remove(p.cupM); p.cupM = null; p.cup = false; }
  // 0..1 of the way from the lap to the mouth over a 2.2 s sip
  const lift = (t) => smooth(t / 0.55) * (1 - smooth((t - 1.5) / 0.6));
  const _m = new THREE.Vector3(), _h = new THREE.Vector3();
  function mouth(ch, x, z, yaw, out) {                         // two fingers in front of the lips, off his own head
    const V = CBZ.verbs;
    if (V && V.contactPoint && V.contactPoint(ch, "headCenter", out)) { out.x += Math.sin(yaw) * 0.135; out.z += Math.cos(yaw) * 0.135; out.y -= 0.055; return true; }
    return false;
  }
  C.late(function (dt) {
    for (let i = 0; i < people.length; i++) {
      const p = people[i], b = p.b, ch = b.char;
      if (p.st !== "set" || !ch || (CBZ.rigEyePx && CBZ.rigEyePx(ch) < 9)) continue;
      const yaw = b.group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (p.kind === "seat" && ch.neck) {
        p.lookT = Math.max(0, (p.lookT || 0) - dt);
        const want = p.lookT > 0 && p.look && !p.look.dead ? clamp(MV().wrap(Math.atan2(p.look.pos.x - b.pos.x, p.look.pos.z - b.pos.z) - yaw), -1.05, 1.05) : 0;
        p.hy = (p.hy || 0) + (want - (p.hy || 0)) * Math.min(1, dt * 4);
        ch.neck.rotation.y = p.hy; ch.neck.rotation.x = 0.10 - 0.26 * (p.sip > 0 ? lift(2.2 - p.sip) : 0);
      }
      if (p.kind === "seat" && p.cup) {
        const k = p.sip > 0 ? lift(2.2 - p.sip) : 0;
        _h.set(b.pos.x + fx * 0.34 - fz * 0.10, b.pos.y + 0.80, b.pos.z + fz * 0.34 + fx * 0.10);       // on his knee
        if (k > 0.01 && mouth(ch, b.pos.x, b.pos.z, yaw, _m)) _h.lerp(_m, k);
        C.reach(ch, _h, "r", 1); if (ch.setHandPose) ch.setHandPose("r", "grip");
      } else if (p.kind === "vigil" && p.spot2 && p.spot2.b.char) {
        // his hand in both of hers
        C.point(p.spot2.b, "forearmL", _h); _h.y += 0.03;
        ch.body.rotation.x += (0.34 - ch.body.rotation.x) * Math.min(1, p.t); if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
        ch.group.updateMatrixWorld(true);
        C.reach(ch, _h, "l", 1); _h.y += 0.03; C.reach(ch, _h, "r", 1);
      }
    }
    if (S && S.ok && me.t > 0) meLate(dt);
  });

  /* ---- what they say ------------------------------------------------------------------- */
  const SAY = {
    quake: ["The whole street moved under me.", "I still feel it swaying."], flood: ["The sea just went out. Then it came back.", "It took the cars like toys."],
    flashflood: ["The ghaut came up in a minute.", "Stay off the low road."], hurricane: ["When it went quiet I thought it was over.", "I saw a roof go."],
    tornado: ["It went right past the window.", "You could hear it chewing."], volcano: ["The ash got in everything.", "I couldn't see my own hands."],
    wildfire: ["The hill went up like paper.", "It jumped the road."], blizzard: ["I never knew cold like that.", "Snow. Here."],
    storm: ["It hit the pole beside me.", "Count after the flash. Count."], meteor: ["It came down two doors from me.", "The sky was full of them."],
    sinkhole: ["The road just wasn't there.", "Walk by the walls."], nuke: ["Don't look at it. I looked.", "What was that? Who does that?"],
  };
  const PLAIN = ["Has anybody seen my brother?", "Drink something. Go on.", "How long until the next one?", "You're shaking. Sit.", "Is there a boat coming?", "Keep your shoes on.", "Listen for the siren.", "We stay together this time."];
  let talkT = 5, lastId = null, extra = [];
  K.lines = (fn) => { extra.push(fn); };                      // surv_evac.js: news of the boat
  function talk(dt) {
    const D = CBZ.disasters;
    if (D && D.currentId && D.currentId()) lastId = D.currentId();
    talkT -= dt; if (talkT > 0) return;
    talkT = 6.5;
    const P = CBZ.player; if (!P || Math.hypot(P.pos.x - S.x, P.pos.z - S.z) > 26) return;
    const L = people.filter((p) => p.st === "set" && p.kind !== "cot"); if (L.length < 2) return;
    const n = (S.n = (S.n || 0) + 1), a = L[(n * 5) % L.length];
    let line = null;
    for (const f of extra) { const s = f(n); if (s) line = s; }
    if (!line) { const own = SAY[lastId]; line = own && n % 3 !== 1 ? own[(n >> 1) % own.length] : PLAIN[n % PLAIN.length]; }
    C.say(a.b, line, 2.8);
    // whoever sits across from him looks up at him
    for (const p of L) if (p !== a && p.kind === "seat" && a.spot && Math.abs(a.spot.x - p.spot.x) < 2.4) { p.look = a.b; p.lookT = 3.4; }
  }

  /* ---- you ------------------------------------------------------------------------------ */
  const me = { t: 0, dur: 0, kind: "", m: null, fed: 0, wet: 0, cot: null, on: false };
  const P = () => CBZ.player;
  function handsFree() { const p = P(); return p && !p.dead && !p._doorArc && !p.driving && !p._swim && g.state === "playing" && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(p)) && !(CBZ.survAid && CBZ.survAid.busy && CBZ.survAid.busy()); }
  function take(kind) {
    if (!handsFree() || me.t > 0) return false;
    if (CBZ.heldItem && CBZ.heldItem.clear) CBZ.heldItem.clear();
    const so = CBZ.playerChar.sockets && CBZ.playerChar.sockets.rightHand;
    me.kind = kind; me.t = 0.001; me.dur = kind === "bread" ? 4.6 : 3.4; me.got = false; me.m = thing(kind); me.m.visible = false; me.so = so;
    me.at = kind === "bread" ? S.bread : S.cup;
    if (so) { me.m.position.set(0, -0.03, 0.03); so.add(me.m); }
    return true;
  }
  CBZ.survCampDrink = () => take("cup");
  CBZ.survCampEat = () => take("bread");
  function meOff() { if (me.m && me.m.parent) me.m.parent.remove(me.m); me.m = null; me.t = 0; }
  function meTick(dt) {
    if (me.t <= 0) return;
    const p = P(); if (!p || p.dead || p._swim || p.driving || (CBZ.body && CBZ.body.busy(C.playerActor()))) return meOff();
    const was = me.t; me.t += dt;
    if (!me.got && me.t > 0.42) { me.got = true; me.m.visible = true; if (CBZ.sfx) CBZ.sfx(me.kind === "cup" ? "splash" : "cloth", { volume: me.kind === "cup" ? 0.1 : 0.4, pitch: 1.6 }); }
    const beat = me.kind === "bread" ? 1.25 : 1.1;
    if (Math.floor((me.t - 0.9) / beat) !== Math.floor((was - 0.9) / beat) && me.t > 0.9 && me.t < me.dur - 0.5) {
      // each swallow does its bit; three of them and you are better for it
      if (me.kind === "cup") { p.stamina = Math.min(CBZ.SURV.staminaMax, p.stamina + CBZ.SURV.staminaMax * 0.3); if (CBZ.survKit && CBZ.survKit.drank) CBZ.survKit.drank(0.4); }
      else p.hp = Math.min(100, p.hp + 5);
      if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.16, pitch: 0.6 });
    }
    if (me.t >= me.dur) meOff();
  }
  function meLate() {
    const ch = CBZ.playerChar, p = P(); if (!ch || !p || (CBZ.fps && CBZ.fps.active)) return;
    const yaw = ch.group.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), t = me.t;
    _h.set(p.pos.x + fx * 0.34 - fz * 0.2, p.pos.y + 1.08, p.pos.z + fz * 0.34 + fx * 0.2);
    // down to the table for it, then up to the mouth and back, a swallow at a time
    if (t < 0.85) { const k = Math.sin(clamp(t / 0.85, 0, 1) * Math.PI); _m.set(me.at.x, me.at.y, me.at.z); if (_m.distanceTo(_h) < 1.1) _h.lerp(_m, k); }
    else {
      const beat = me.kind === "bread" ? 1.25 : 1.1, u = ((t - 0.85) % beat) / beat, k = smooth(u / 0.34) * (1 - smooth((u - 0.62) / 0.34));
      if (mouth(ch, p.pos.x, p.pos.z, yaw, _m)) _h.lerp(_m, k);
      if (ch.neck && me.kind === "cup") ch.neck.rotation.x = -0.24 * k;
    }
    C.reach(ch, _h, "r", Math.min(1, t / 0.2) * Math.min(1, Math.max(0, me.dur - t) / 0.3));
    if (ch.setHandPose) ch.setHandPose("r", "grip");
  }
  // a cot: down on it, and up again when you push the stick
  CBZ.survCampLie = function () {
    if (!handsFree() || me.cot) return false;
    const c = nearCot(); if (!c || c.who) return false;
    if (!MV().lie(P(), c, { onDone() { me.on = true; }, onAbort() { cotOff(); } })) return false;
    c.who = P(); me.cot = c; me.on = false; me.ct = 0;
    return true;
  };
  CBZ.survCampUp = function () { if (!me.cot) return false; MV().stand(P(), { onDone: cotOff }); me.on = false; me.ct = 0; return true; };
  function cotOff() { if (me.cot && me.cot.who === P()) me.cot.who = null; me.cot = null; me.on = false; }
  function nearCot() { const p = P(); let best = null, bd = 1.5; for (const c of K.cots) { const d = Math.hypot(c.x - p.pos.x, (c.z - p.pos.z) * 0.7); if (d < bd) { bd = d; best = c; } } return best; }
  const _pa = { x: 0, y: 0, z: 0 };
  function prompts(dt) {
    const p = P(), PP = CBZ.prisonPrompt; if (!p || p.dead || !PP) return;
    if (me.cot) {
      me.ct += dt;
      if (MV().posture(p) === "stand" && !MV().busy(p) && me.ct > 1) return cotOff();
      if (!me.on) return;
      p.hp = Math.min(100, p.hp + 3.4 * dt); p.stamina = Math.min(CBZ.SURV.staminaMax, p.stamina + CBZ.SURV.staminaMax * 0.12 * dt);
      _pa.x = me.cot.x; _pa.y = me.cot.top + 0.5; _pa.z = me.cot.z;
      PP("camp-up", "@survCampUp", "Get up", { at: _pa, key: "E", bind: true, d2: 0.1 });
      if (CBZ.survAid && CBZ.survAid.wantsOut && CBZ.survAid.wantsOut() && me.ct > 1.2) CBZ.survCampUp();
      return;
    }
    if (me.t > 0 || !handsFree()) return;
    const dc = Math.hypot(S.cup.x - p.pos.x, S.cup.z - p.pos.z), db = Math.hypot(S.bread.x - p.pos.x, S.bread.z - p.pos.z);
    if (dc < 1.7 && dc <= db) PP("camp-cup", "@survCampDrink", "Drink", { at: S.cup, key: "E", bind: true, d2: dc * dc });
    else if (db < 1.7) PP("camp-bread", "@survCampEat", "Eat", { at: S.bread, key: "E", bind: true, d2: db * db });
    const c = nearCot();
    if (c && !c.who) { const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); _pa.x = c.x; _pa.y = c.top + 0.3; _pa.z = c.z; PP("camp-cot", "@survCampLie", "Lie down", { at: _pa, key: "E", bind: true, d2: d * d }); }
  }

  /* ---- the canvas and the wind ------------------------------------------------------------ */
  function canvasTick(dt) {
    const m = S.canvas, D = CBZ.disasters, id = D && D.state && D.state() === "active" ? D.currentId() : null;
    S.ct = (S.ct || 0) + dt;
    if (!S.torn) {
      const blow = id === "hurricane" ? 1 : id === "tornado" ? C.danger(S.x, S.z) : id === "nuke" ? 1 : id === "flood" && C.wet(S.x, S.z) > 1.2 ? 1 : 0;
      S.strain = clamp((S.strain || 0) + (blow > 0.35 ? dt * 0.35 : -dt * 0.5), 0, 1);
      // it bellies and cracks before it goes
      m.rotation.x = Math.sin(S.ct * 7) * 0.012 * S.strain; m.position.y = S.gy + 0.16 * S.strain * Math.abs(Math.sin(S.ct * 5.3)); m.scale.y = 1 + 0.10 * S.strain;
      if (S.strain > 0.05 && (S.flap = (S.flap || 0) - dt) <= 0) { S.flap = 0.5 - 0.3 * S.strain; if (CBZ.sfxAt) CBZ.sfxAt("cloth", S.x, S.z, { volume: 1.2 * S.strain, pitch: 0.55 }); }
      if (S.strain >= 1) { S.torn = true; S.fly = 0; S.up = 0; const H = CBZ.hurricane, w = id === "hurricane" && H && H.windAt ? H.windAt(S.x, S.z) : null, a = w && (w.x || w.z) ? Math.atan2(w.x, w.z) : S.ct; S.fx = Math.sin(a) * 15; S.fz = Math.cos(a) * 15; if (CBZ.sfxAt) CBZ.sfxAt("cloth", S.x, S.z, { volume: 2, pitch: 0.4 }); }
      return;
    }
    if (S.fly != null) {                                       // away over the roofs, turning over
      S.fly += dt; const t = S.fly;
      m.position.set(S.x + S.fx * t * (0.6 + 0.25 * t), S.gy + 9 * t - 1.1 * t * t + Math.sin(t * 4) * 0.8, S.z + S.fz * t * (0.6 + 0.25 * t));
      m.rotation.set(t * 1.4, t * 0.7, Math.sin(t * 2.3) * 0.8); m.scale.set(1, 1 - 0.5 * Math.abs(Math.sin(t * 3)), 1);
      if (t > 7) { m.visible = false; S.fly = null; }
      return;
    }
    // quiet, and two pairs of hands under it: a spare one goes up
    if (S.up > 0 || (C.calm() > 6 && people.filter((p) => p.st === "set").length >= 2)) {
      if (!m.visible) { m.visible = true; m.rotation.set(0, 0, 0); if (CBZ.sfxAt) CBZ.sfxAt("cloth", S.x, S.z, { volume: 0.8 }); }
      S.up = Math.min(1, S.up + dt / 5);
      const k = smooth(S.up); m.position.set(S.x, S.gy, S.z); m.scale.set(1, 0.12 + 0.88 * k, 0.35 + 0.65 * k); m.position.y = S.gy + (1 - k) * 1.1;
      if (S.up >= 1) { S.torn = false; S.strain = 0; m.scale.set(1, 1, 1); m.position.y = S.gy; }
    }
  }

  /* ---- the clock ---------------------------------------------------------------------------- */
  let gT = 0;
  const cand = [];
  function gather(dt) {
    gT -= dt; if (gT > 0) return; gT = 0.8;
    // whoever put somebody back together sits with him a while
    for (const p of people) {
      if (p.kind !== "cot" || p.st !== "set" || p.watched) continue;
      const m = p.b._savedBy;
      if (m && m !== CBZ.player && !m.dead && C.idle(m) && C.dist(m, S.x, S.z) < 70) vigil(m, p);
    }
    if (C.calm() < 9 || people.length >= HOLDS) return;
    // the hurt first, then the neighbors: one every little while, not a crowd on a whistle
    C.near(S.x, S.z, 85, (b) => C.idle(b) && !b._crew && (b.hp < 62 || b._nd < 48 * 48), cand);
    let pick = null;
    for (const b of cand) if (b.hp < 62) { pick = b; break; }
    if (!pick) { const n = cand.length; if (n) pick = cand[(S.gn = (S.gn || 0) + 3) % Math.min(n, 6)]; }
    if (pick) K.send(pick, pick.hp < 62 ? 1 : 0.2);
  }
  C.onMatch(function (A) {
    for (const p of people) cupOff(p);
    people.length = leaving.length = 0; for (const c of K.cots) c.who = null; for (const s of K.seats) s.who = null;
    meOff(); me.cot = null; me.on = false; lastId = null;
    if (!A._survCamp) build(A); else S = A._survCamp;
    if (!S.ok) return;
    K.center = { x: S.x, z: S.z };
    S.torn = false; S.fly = null; S.up = 1; S.strain = 0; S.canvas.visible = true; S.canvas.scale.set(1, 1, 1); S.canvas.rotation.set(0, 0, 0); S.canvas.position.set(S.x, S.gy, S.z);
  });
  CBZ.onUpdate(24.6, function (dt) {
    if (!C.on() || !S || !S.ok) return;
    const ok = open();
    for (let i = people.length - 1; i >= 0; i--) { const p = people[i]; if (p) personTick(p, dt, ok); }
    leaveTick(dt);
    if (ok) { gather(dt); talk(dt); }
    canvasTick(dt); meTick(dt); prompts(dt);
  });
})();
