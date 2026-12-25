/* ============================================================
   city/crashcabin.js — THE PEOPLE IN A CAR WHILE IT IS HIT.

   crashphys.js inside() says how each of them fares; this is what is seen of
   it through the glass. The car stops, they do not: they fold over their belts
   within a tenth of a second, the head last, are thrown back into the seat, and
   then sit there with their heads down until they have found out what happened.
   Hit from the side they go to that side, from behind back first.
   In front of the front row the bags are out of the wheel and the dash before
   that (full four hundredths of a second after the touch), and are limp cloth a
   second later; the powder they were packed in hangs in the cabin.

     jolt(car, along, across, bag)   change of speed along / across the car (m/s)
     mend(car)                       the bags are taken out again
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || CBZ.crashCabin) return;
  const list = [], clamp = (x, a, b) => (x < a ? a : x > b ? b : x), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let bagGeo = null, bagMat = null;
  function bagMesh() {
    if (!bagMat) {
      const g = bagGeo = new THREE.SphereGeometry(1, 14, 10), P = g.attributes.position; g._shared = true;      // a cushion sewn out of two rounds: flat rim, puckered seam
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), r = Math.hypot(x, y), a = Math.atan2(y, x), k = 1 + 0.035 * Math.sin(a * 11) * ss(0.7, 1, r); P.setXY(i, x * k, y * k); }
      g.computeVertexNormals(); bagMat = new THREE.MeshLambertMaterial({ color: 0xd8d4c8, side: THREE.DoubleSide }); bagMat._shared = true; bagMat.name = "airbag";
    }
    const m = new THREE.Mesh(bagGeo, bagMat); m.castShadow = false; m.receiveShadow = false; m.raycast = function () {}; m.userData.engineBay = true; m.name = "airbag"; return m;
  }
  const visOf = (car) => { const u = car.group && car.group.userData; return (u && u.carVisual) || car._playerCarVisual || car.group; };
  const seatOf = (car, id) => (CBZ.carSeats ? CBZ.carSeats.seat(car, id) : null);

  /* one bend of the body over the belt: forward by 0.11 s, back into the seat by 0.34, and down again as he sags */
  function fold(t, k) { return k * (ss(0.015, 0.11, t) - 1.16 * ss(0.13, 0.33, t) + 0.16 * ss(0.36, 0.7, t)); }
  /* THE BELT, as it is when it has had somebody's weight on it: from the post by his shoulder across the chest to
     the buckle, and over the lap. It goes forward with him and lies on him afterwards. */
  let beltMat = null;
  function beltMesh() {
    if (!beltMat) { beltMat = new THREE.MeshLambertMaterial({ color: 0x1b1c1f, side: THREE.DoubleSide }); beltMat._shared = true; beltMat.name = "belt"; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(14 * 6 * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(14 * 6 * 3).fill(0.577), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(14 * 6 * 2), 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 1.2);
    const m = new THREE.Mesh(g, beltMat); m.castShadow = m.receiveShadow = false; m.raycast = function () {}; m.name = "belt"; m.userData.engineBay = true; return m;
  }
  function beltPose(m, sd, a) {
    const P = m.geometry.attributes.position.array, s = Math.sin(a), c = Math.cos(a), W = 0.024; let o = 0;
    // (his chest: 15 cm deep at the breastbone, bent about the hip)
    const at = (u, v) => { const x = sd * (0.21 - 0.41 * u), y = 0.60 - 0.50 * u + v, z = -0.03 + 0.19 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)); return u < 0.02 ? [sd * 0.25, 0.66 + v, -0.12] : [x, y * c - (z - 0) * s, z * c + y * s * (1 - u * 0.75)]; };
    const lap = (u, v) => { const x = sd * (0.2 - 0.4 * u); return [x, 0.135 + v * 0.6, 0.15 + 0.05 * Math.sin(Math.PI * u) + v * 0.6]; };
    const quad = (f, u0, u1) => { const A = f(u0, -W), B = f(u0, W), C = f(u1, -W), D = f(u1, W); for (const q of [A, B, C, B, D, C]) { P[o++] = q[0]; P[o++] = q[1]; P[o++] = q[2]; } };
    for (let i = 0; i < 9; i++) quad(at, i / 9, (i + 1) / 9); for (let i = 0; i < 5; i++) quad(lap, i / 5, (i + 1) / 5);
    m.geometry.attributes.position.needsUpdate = true;
  }
  function belts(car, J) {
    const S0 = car.occ && car.occ.seats, V = visOf(car); if (car._belts || !CBZ.carSeats) return; const L = [], cam = CBZ.camera.position; if (Math.hypot(car.pos.x - cam.x, car.pos.z - cam.z) > 22) return;
    const add = (id, st) => { const S = seatOf(car, id); if (!S || S.row > 0 || L.length > 1) return; const m = beltMesh(); m.position.set(S.x, S.cushionY, S.z); V.add(m); L.push({ m: m, st: st, side: S.x >= 0 ? 1 : -1 }); };
    if (S0) for (const st of S0) { if (!st.gone && (st.slot === "driver" || st.slot === "shotgun")) add(st.slot, st); } else if (car.player || car.npcDriver) add("driver", null);
    if (L.length) car._belts = L;
  }
  function jolt(car, along, across, bag) {
    const dv = Math.hypot(along, across); if (dv < 2.2 || !car.group) return;
    const cam = CBZ.camera.position; if (Math.hypot(car.pos.x - cam.x, car.pos.z - cam.z) > 60) return;
    let J = car._jolt; if (J && J.t < 0.25 && dv <= J.dv) return; if (!J) { J = car._jolt = {}; list.push(car); } else if (list.indexOf(car) < 0) list.push(car);
    J.t = 0; J.dv = dv; J.f = clamp(-along * 0.034, -0.3, bag ? 0.36 : 0.52); J.s = clamp(across * 0.05, -0.55, 0.55); J.sit = Math.min(9, 0.7 + dv * 0.34); J.pow = false;
    try { belts(car, J); } catch (e) {}
    if (bag && !car._bags) {
      const V = visOf(car), out = []; for (const id of ["driver", "shotgun"]) { const S = seatOf(car, id); if (!S) continue; const m = bagMesh(), y = S.cushionY + 0.47, z = S.z + (id === "driver" ? 0.50 : 0.60); m.position.set(S.x, y, z); m.scale.setScalar(0.001); V.add(m); out.push({ m: m, x: S.x, y: y, z: z, big: id === "driver" ? 1 : 1.18 }); }
      if (out.length) { car._bags = out; J.bags = true; }
    }
  }
  function bagStep(b, t) {
    // out of its cover, full, and going soft at once; then it hangs
    const k = ss(0.018, 0.052, t), soft = ss(0.14, 1.7, t), lim = ss(1.2, 4.5, t), over = 1 + 0.10 * Math.sin(clamp((t - 0.05) / 0.06, 0, 1) * Math.PI), r = 0.30 * b.big;
    b.m.visible = k > 0; b.m.scale.set(r * k * over * (1 - 0.22 * soft), r * k * over * (1 - 0.18 * soft - 0.14 * lim), 0.19 * b.big * k * over * (1 - 0.55 * soft - 0.22 * lim) + 0.001);
    b.m.position.set(b.x, b.y - 0.04 * soft - 0.05 * lim, b.z + 0.03 * soft); b.m.rotation.x = 0.34 + 0.35 * lim;
  }
  const _v = new THREE.Vector3();
  // what the seated body does, over whatever the seat has it doing (entities/character.js calls it by ch.sitPose)
  function pose(ch) {
    const J = ch._joltOf; if (!J) return; const t = J.t, up = 1 - ss(J.sit * 0.72, J.sit, t), a = fold(t, J.f), s = J.s * (ss(0.01, 0.1, t) - 1.1 * ss(0.12, 0.4, t) + 0.1 * ss(0.4, 0.8, t));
    if (ch.neck) ch.neck.rotation.y = 0;                                    // (he looks at nothing yet, and certainly not at you)
    const nod = J.f * (1.3 * ss(0.05, 0.15, t) - 2.0 * ss(0.17, 0.38, t) + 0.7 * ss(0.42, 0.8, t)), look = up * 0.42 * ss(0.5, 1.1, t), fly = ss(0.02, 0.11, t) * (1 - ss(0.2, 0.55, t)), lap = ss(0.3, 0.7, t) * up;
    // (from where the seat had him at the blow: the seat eases towards its own angles from whatever it finds, and a bend added to that would grow)
    const P = ch.parts || {}, B = ch._joltAt || (ch._joltAt = { bx: ch.body ? ch.body.rotation.x : 0, bz: ch.body ? ch.body.rotation.z : 0, by: ch.body ? ch.body.rotation.y : 0, nx: ch.neck ? ch.neck.rotation.x : 0, nz: ch.neck ? ch.neck.rotation.z : 0, la: P.la ? P.la.rotation.x : 0, ra: P.ra ? P.ra.rotation.x : 0 });
    if (ch.body) { ch.body.rotation.x = B.bx + a + 0.10 * lap; ch.body.rotation.z = B.bz + s; ch.body.rotation.y = B.by - s * 0.3; }
    if (ch.neck) { ch.neck.rotation.x = B.nx + nod + look; ch.neck.rotation.z = B.nz + s * 0.9 + 0.16 * look; }
    for (const k of ["la", "ra"]) if (P[k]) P[k].rotation.x = B[k] - 0.75 * fly * Math.min(1, Math.abs(J.f) * 1.6) + 0.42 * lap;
  }
  (CBZ.charPoses || (CBZ.charPoses = {})).crashJolt = function (ch) { pose(ch); };
  function give(ch, J) { if (!ch || (ch.sitPose && ch.sitPose !== "crashJolt")) return; if (ch._joltOf !== J) ch._joltAt = null; ch.sitPose = "crashJolt"; ch._joltOf = J; }
  function take(ch, J) { if (ch && ch._joltOf === J) { ch._joltOf = ch._joltAt = null; if (ch.sitPose === "crashJolt") ch.sitPose = null; } }
  function people(car, fn) {
    const L = car.occ && car.occ.seats; if (L) for (const st of L) { if (st.ped && st.ped.char) fn(st.ped.char, null); else if (st.blob && !st.gone) fn(null, st.blob); }
    if (car.npcDriver && car.npcDriver.char) fn(car.npcDriver.char, null); if (car.player && CBZ.playerChar) fn(CBZ.playerChar, null);
  }
  function step(dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const car = list[i], J = car._jolt; if (!J || !car.group || !car.group.parent) { list.splice(i, 1); continue; }
      J.t += dt; const t = J.t, done = t > J.sit && t > 2.6;
      if (J.bags && car._bags) { for (const b of car._bags) bagStep(b, t); if (!J.pow && t > 0.05) { J.pow = true; if (CBZ.crashBurst) for (const b of car._bags) { b.m.getWorldPosition(_v); CBZ.crashBurst.powder(_v.x, _v.y, _v.z, car.vx || 0, car.vz || 0); } } }
      if (car._belts) for (const b of car._belts) { const gone = b.st ? b.st.gone : !car.player && !car.npcDriver; b.m.visible = !gone; if (!gone && (t < 1.2 || !b.set)) { beltPose(b.m, b.side, fold(t, J.f) + 0.1 * (1 - ss(J.sit * 0.72, J.sit, t)) * ss(0.3, 0.7, t)); b.set = t > 1.1; } }
      people(car, function (ch, blob) {
        if (ch) { if (done) take(ch, J); else give(ch, J); return; }
        // (the painted passengers of traffic bend at the hip, in one piece)
        const up = 1 - ss(J.sit * 0.72, J.sit, t); blob.rotation.x = done ? 0 : fold(t, J.f) * 0.85 + 0.12 * up * ss(0.4, 0.9, t); blob.rotation.z = done ? 0 : J.s * (ss(0.01, 0.1, t) - ss(0.12, 0.4, t));
      });
      if (done && !(car._belts && t < 40 && car._belts.some((b) => b.m.visible))) { car._jolt = null; list.splice(i, 1); unbelt(car); }
    }
  }
  function unbelt(car) { if (car && car._belts) { for (const b of car._belts) { if (b.m.parent) b.m.parent.remove(b.m); b.m.geometry.dispose(); } car._belts = null; } }
  function mend(car) { unbelt(car); if (car && car._bags) { for (const b of car._bags) if (b.m.parent) b.m.parent.remove(b.m); car._bags = null; } if (car && car._jolt) { const J = car._jolt; people(car, (ch, b) => { if (ch) take(ch, J); else b.rotation.set(0, 0, 0); }); car._jolt = null; } }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "airbag", order: 47, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn); }, make: function () { bagMesh(); return [CBZ.warmStandIn(bagMat, "nu")]; } });
  CBZ.onUpdate(36.9, function (dt) { if (list.length) step(dt); });
  CBZ.crashCabin = { jolt: jolt, mend: mend, list: list, _step: step };
})();
