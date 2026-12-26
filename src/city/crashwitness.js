/* ============================================================
   city/crashwitness.js — THE STREET AFTER A CRASH.

   Cars used to fold up beside people who went on walking. Now the ones who
   see it duck and turn within half a second, stop, and stand off and look
   (city/brain_city.js's ring, the one a fight draws); the two boldest run to
   the nearest door that can be reached, one or two put a phone to the ear.
   And whoever climbs out of the car is not fit: a hand to the head, a few slow
   steps clear of it, and then he stands or squats there and looks at it.
   Everything goes through what a body already has: moveOrder, pose, the ring.

     saw(x, z, ebs, car, other)     it happened here, that hard
     out(p, car, harm, dv)          he has got out of this one
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.crashWitness) return;
  const A = [], RING = []; const now = () => (CBZ.now || 0) / 1000, pos = (p) => p.pos;
  const h01 = (p, k) => { const s = p.name || ""; let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
  const free = (p) => p && p.pos && !p.dead && !p.isPlayer && !p.inCar && !p._npcAttached && !p.controlled && !p.staffPost && !p.vendor && !p.guard && !p.companion && !p.recruited && !p.rage && !p.reportState && !p.surrender && !p.restraint && !(p.ko > 0) && !p._parked && !p.culled &&
    p.kind !== "cop" && p.kind !== "security" && p.state !== "flee" && p.state !== "fight" && p.state !== "sit" && !p._cwOn && !(p.char && p.char.sitting) && !p.moveOrder;
  function pose(p, name) { const ch = p.char; if (!ch) return; if (ch.pose && ch.pose !== p._cwPose) return; ch.pose = name || null; p._cwPose = name || null; }
  function go(p, x, z, speed, stop, fx, fz) {
    let o = p.moveOrder; if (!o || !o._cw) o = p.moveOrder = { _cw: true, x: 0, z: 0, speed: 0, stop: 0.3, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
    o.x = x; o.z = z; o.speed = speed; o.stop = stop; o.t = CBZ.now || 0; o.face = fx == null ? null : Math.atan2(fx - p.pos.x, fz - p.pos.z); p.path = null; p.finalGoal = null; p.pause = Math.max(p.pause || 0, 0.3); if (p.chatT > 0) p.chatT = 0;
  }
  function stand(p, fx, fz) { go(p, p.pos.x, p.pos.z, 0, 0.5, fx, fz); if (CBZ.cityPedFaceYaw && Math.hypot(fx - p.pos.x, fz - p.pos.z) > 0.3) CBZ.cityPedFaceYaw(p, Math.atan2(fx - p.pos.x, fz - p.pos.z), 0.12); if (p.state === "walk" || p.state === "wander" || p.state === "chat") p.state = "idle"; }
  function let_(p) { if (p.moveOrder && p.moveOrder._cw) p.moveOrder = null; pose(p, null); if (p._cwCrouch && p.char) p.char.crouch = false; p._cwCrouch = p._cwOn = false; if (p.state === "idle") { p.state = "walk"; p.pause = 0; } }
  // a place beside the car, on the side `from` is on, that no other car stands on
  function beside(car, from, out) {
    const d = car.dims || {}, h = car.heading || 0, s = Math.sin(h), c = Math.cos(h), side = (from.x - car.pos.x) * c - (from.z - car.pos.z) * s >= 0 ? 1 : -1;
    for (const k of [side, -side]) { const u = k * ((d.width || 1.9) / 2 + 0.75), f = 0.25; out.x = car.pos.x + c * u + s * f; out.z = car.pos.z - s * u + c * f; if (!blocked(car, out.x, out.z)) return true; }
    return false;
  }
  // another car's metal is there
  function blocked(car, x, z) {
    const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) { const o = L[i]; if (!o || o === car || !o.pos || !o.group || Math.abs(o.pos.x - x) > 7 || Math.abs(o.pos.z - z) > 7) continue; const d = o.dims || {}, s = Math.sin(o.heading || 0), c = Math.cos(o.heading || 0), dx = x - o.pos.x, dz = z - o.pos.z; if (Math.abs(dx * c - dz * s) < (d.width || 1.9) / 2 + 0.4 && Math.abs(dx * s + dz * c) < (d.length || 4.6) / 2 + 0.35) return true; }
    return false;
  }
  const near = [];
  function saw(x, z, ebs, car, other) {
    const cam = CBZ.camera && CBZ.camera.position; if (ebs < 2.6 || !CBZ.cityPeds || !cam || Math.hypot(cam.x - x, cam.z - z) > 75) return;
    const t = now(); for (const r of RING) if (Math.hypot(r.x - x, r.z - z) < 7 && t - r.t0 < 25) { r.t1 = Math.max(r.t1, t + 8); return; }
    near.length = 0; for (const p of CBZ.cityPeds) { if (!p || !p.pos) continue; const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d < 44 && Math.abs(p.pos.y - (car.pos.y || 0)) < 3 && free(p)) near.push({ p: p, d: d }); }
    if (!near.length) return; near.sort((a, b) => a.d - b.d);
    let help = ebs > 5 ? 3 : 0, call = ebs > 4 ? 2 : 0, look = ebs > 5 ? 14 : 5;
    const r = { x: x, z: z, t0: t, t1: t + 7 + Math.min(12, ebs), who: [] }; RING.push(r);
    for (const q of near) {
      const p = q.p, at = 0.16 + q.d / 60 + h01(p, 0x31) * 0.32;                    // (nobody on the same frame)
      const nerve = p._brain && p._brain.personality ? p._brain.personality.courage : 0.4;
      if (help > 0 && !p.child && q.d > 3 && q.d < 36 && (nerve == null || nerve > 0.32) && h01(p, 0x32) < 0.85) { help--; take(p, "help", t + at, car, other, x, z); }
      else if (call > 0 && !p.child && q.d > 5 && h01(p, 0x33) < 0.45) { call--; take(p, "call", t + at, car, other, x, z); }
      else if (look > 0 && h01(p, 0x34) < 0.8) { look--; r.who.push({ p: p, at: t + at, on: false, d: q.d }); }
      else r.who.push({ p: p, at: t + at, on: false, d: q.d, glance: true });
    }
  }
  function take(p, role, at, car, other, x, z) { p._cwOn = true; A.push({ p: p, role: role, at: at, t0: at, ph: 0, car: car, x: x, z: z, n: 0 }); }
  function out(p, car, harm, dv) {
    if (!p || p.dead || p._cwOn || p.kind === "cop") return; p._cwOn = true; const s = h01(p, 0x41);
    if (harm > 30 && p.char && !p.char.legHurt) p.char.legHurt = { side: s < 0.5 ? -1 : 1, sev: Math.min(0.6, harm / 110), t: 60 };
    A.push({ p: p, role: "out", at: now(), t0: now(), ph: 0, car: car, x: car.pos.x, z: car.pos.z, n: 0, bad: harm > 25 || dv > 14, s: s });
  }
  const _q = { x: 0, z: 0 };
  function step() {
    const t = now();
    for (let i = RING.length - 1; i >= 0; i--) {
      const r = RING[i]; if (t < r.t0 || t > r.t1 + 6) { RING.splice(i, 1); continue; }
      const B = CBZ.cityBrain;
      for (const w of r.who) {
        const p = w.p; if (t < w.at || !p.pos || p.dead) continue;
        if (!w.on) {
          w.on = true; if (w.d < 13) p.poseCower = Math.max(p.poseCower || 0, 0.35 + (1 - w.d / 13) * 0.4);          // a flinch
          if (w.glance || !B || !B.watch) { if (CBZ.cityPedFaceYaw) CBZ.cityPedFaceYaw(p, Math.atan2(r.x - p.pos.x, r.z - p.pos.z), 0.5); p.pause = Math.max(p.pause || 0, 0.9 + h01(p, 0x35) * 1.6); p.speed = 0; continue; }
          if (free(p) && B.watch(p, r.x, r.z, null, null) && p._cbRec) { p._cbRec._cbRad += 3.1; if (!p.child && h01(p, 0x39) < 0.45) p._cbRec._cbFilm = true; }                      // (round two cars, not two men)
          w.next = t + 2.5; continue;
        }
        if (w.next && t > w.next && t < r.t1 && p._cbResp === "watch") { w.next = t + 2.5; B.watch(p, r.x, r.z, null, null); }
      }
    }
    for (let i = A.length - 1; i >= 0; i--) {
      const a = A[i], p = a.p, c = a.car;
      if (p.dead || p.inCar || p.rage || p.reportState || p.surrender || p.ko > 0 || (p.state === "flee" && (a.role !== "out" || a.calm)) || p.state === "fight" || p.isPlayer || !c || !c.pos || c.dead && !c._husk || c._onFire && a.role !== "call") { let_(p); A.splice(i, 1); if (c && c._onFire && !p.dead && CBZ.cityFleeFrom && !p.isPlayer && !(p.ko > 0)) CBZ.cityFleeFrom(p, c.pos.x, c.pos.z); continue; }
      if (t < a.at) continue; const u = t - a.t0;
      if (a.role === "out") {
        if (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p) && t - a.at < 9) continue;
        if (p.controlled) { if (t - a.at > 12) { let_(p); A.splice(i, 1); } continue; }
        if (!a.calm) { a.calm = true; p.fear = 0; p.alarmed = 0; p.panic = 0; p.path = null; p.finalGoal = null; p.poseCower = 0; if (p.state !== "idle") p.state = "walk"; }      // (he is not running from anything: it has happened)
        if (a.ph === 0) { a.ph = 1; a.t0 = t; const h = c.heading || 0, sd = (p.pos.x - c.pos.x) * Math.cos(h) - (p.pos.z - c.pos.z) * Math.sin(h) >= 0 ? 1 : -1; a.ex = c.pos.x + Math.cos(h) * sd * 4.1 + Math.sin(h) * (a.s - 0.5) * 3; a.ez = c.pos.z - Math.sin(h) * sd * 4.1 + Math.cos(h) * (a.s - 0.5) * 3; continue; }
        if (a.ph === 1) { stand(p, c.pos.x + Math.sin(c.heading || 0) * 2, c.pos.z + Math.cos(c.heading || 0) * 2); pose(p, "crashHead"); if (u > 1.8 + a.s * 2.6) { a.ph = 2; a.t0 = t; } continue; }
        if (a.ph === 2) { p.state = "walk"; go(p, a.ex, a.ez, 0.62 + 0.2 * a.s, 0.4); if (Math.hypot(p.pos.x - a.ex, p.pos.z - a.ez) < 0.6 || u > 7) { a.ph = 3; a.t0 = t; } continue; }
        stand(p, a.x, a.z); if (a.bad && a.s < 0.75 && p.char && u > 0.6) { p.char.crouch = p._cwCrouch = true; } pose(p, a.bad ? "crashHead" : u % 7 < 3 ? "crashHead" : null);
        if (u > (a.bad ? 22 : 11) + a.s * 8) { let_(p); A.splice(i, 1); }
        continue;
      }
      if (a.role === "call") {
        if (a.ph === 0) { a.ph = 1; p.poseCower = Math.max(p.poseCower || 0, 0.35); }
        stand(p, a.x, a.z); if (u > 1.2) pose(p, "phone"); if (u > 7 && !a.rang) { a.rang = true; if (CBZ.crashScene) CBZ.crashScene.phoned(a.x, a.z); } if (u > 12 + h01(p, 0x36) * 9) { let_(p); A.splice(i, 1); } continue;
      }
      // he looks, he understands, he runs; by the door he bends down to whoever is in there
      if (a.ph === 0) { stand(p, a.x, a.z); if (u > 0.7 + h01(p, 0x37) * 0.7) { a.ph = 1; a.t0 = t; } continue; }
      if (a.ph === 1) {
        const v = Math.hypot(c.vx || 0, c.vz || 0); if (v > 1.5 && u < 6) { stand(p, c.pos.x, c.pos.z); continue; }
        if (a.n++ % 20 === 0) { if (!beside(c, p.pos, _q)) { a.role = "call"; a.t0 = t; continue; } a.ex = _q.x; a.ez = _q.z; }
        p.state = "walk"; go(p, a.ex, a.ez, 3.1, 0.35); if (Math.hypot(p.pos.x - a.ex, p.pos.z - a.ez) < 0.7 || u > 9) { a.ph = 2; a.t0 = t; } continue;
      }
      stand(p, c.pos.x, c.pos.z); pose(p, u % 5.6 < 3.4 ? "talk" : null); if (u > 9 + h01(p, 0x38) * 8) { let_(p); A.splice(i, 1); }
    }
  }
  // a hand to the head, the head bent into it, the other arm hanging
  const damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
  (CBZ.charPoses || (CBZ.charPoses = {})).crashHead = function (ch, dt) {
    const P = ch.parts || {}, J = ch.low || {}, k = dt >= 1 ? 1e3 : 6;
    if (P.ra) { P.ra.rotation.x = damp(P.ra.rotation.x, -1.6, k, dt); P.ra.rotation.y = damp(P.ra.rotation.y, 0.46, k, dt); P.ra.rotation.z = damp(P.ra.rotation.z, -1.05, k, dt); }
    if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, -2.26, k, dt);
    if (P.la) { P.la.rotation.x = damp(P.la.rotation.x, 0.02, k, dt); P.la.rotation.z = damp(P.la.rotation.z, 0.1, k, dt); } if (J.la) J.la.rotation.x = damp(J.la.rotation.x, -0.22, k, dt);
    if (ch.neck) { ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.36, k, dt); ch.neck.rotation.z = damp(ch.neck.rotation.z, -0.14, k, dt); }
  };
  CBZ.onUpdate(33.7, function () { if (A.length || RING.length) step(); });
  CBZ.crashWitness = { saw: saw, out: out, blocked: blocked, list: A, rings: RING };
})();
