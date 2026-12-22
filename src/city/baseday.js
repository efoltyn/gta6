/* ============================================================
   city/baseday.js — A DAY AT FORT BRANDT.

   Thirty-two men stood on the parade field and saluted for ever: at noon, at
   midnight, in the rain. Nobody ate in the mess, nobody slept in the barracks.
   Now they have a day (hours of the city's clock):

     06:00  out of bed, to the parade field      06:30  parade
     08:00  work, a rank to each: the motor pool, the shooting range, the
            supply yard, a run round the base; after noon each rank does another
     12:00  the mess                             13:00  parade, then work again
     17:00  parade: the flag                     17:45  the mess
     19:00  the evening, outside the barracks    22:00  asleep

   So where they are depends on when you come. At night the beds are full and
   the motor pool is empty; at noon it is the other way round. The guards (the
   gates, the towers, city/garrison.js) have no part in it: they stand.

   WHAT IS HERE  which place a man has at an hour (`place`, plain numbers off
   the base's plan, world/basekit.js), how he gets there, what his hands do
   when he is there. WHO HE IS and what happens when somebody shoots is
   island_military.js's and fortresponse.js's: a man who fights, flees or is
   ordered about has no day, and goes back to it afterwards.
   At stand-to (city/basewatch.js) everybody is up and armed, and stands where
   the alarm puts him.

   Nobody appears or vanishes in front of you: a man walks to his place, and is
   only ever put there when neither he nor it can be seen (CBZ.npcMintSafe).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  if (CBZ.CONFIG && CBZ.CONFIG.BASE_DAY == null) CBZ.CONFIG.BASE_DAY = true;

  const HOURS = [[0, "sleep"], [6, "parade"], [8, "work"], [12, "eat"], [13, "parade"], [13.75, "work2"], [17, "parade"], [17.75, "eat"], [19, "free"], [22, "sleep"]];
  function phaseAt(h) { let p = HOURS[0][1]; for (let i = 0; i < HOURS.length; i++) if (h >= HOURS[i][0]) p = HOURS[i][1]; return p; }
  const JOBS = ["motor", "range", "supply", "run"];
  function jobOf(phase, row) { return phase === "work" ? JOBS[row % 4] : phase === "work2" ? JOBS[(row + 1) % 4] : phase; }

  /* WHERE: base-local metres off the plan. u = { i, row, column }.
     -> { x, z, yaw, act } ; for "run" the place is on a lap, `s` metres round it */
  function find(P, id) { for (let i = 0; i < P.build.length; i++) if (P.build[i].id === id) return P.build[i]; return null; }
  function doorOf(b) { const s = b.door === 0 ? -1 : 1; return { x: b.x, z: b.z + s * (b.d / 2 + 1.6), yaw: s > 0 ? Math.PI : 0 }; }
  function lapOf(P) { const R = P.roads, m = function (r, k) { return (r[k + "0"] + r[k + "1"]) / 2; }; const xw = m(R.west, "x"), xn = R.north ? m(R.north, "x") : 60, z0 = m(R.main, "z") - 4, z1 = m(R.cross, "z") + 3; return [[xw, z0], [xn, z0], [xn, z1], [xw, z1]]; }
  function onLap(L, s) {
    let n = 0; const d = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); d.push(l); n += l; }
    s = ((s % n) + n) % n; for (let i = 0; i < L.length; i++) { if (s <= d[i]) { const a = L[i], b = L[(i + 1) % L.length], k = s / d[i]; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }; } s -= d[i]; }
    return { x: L[0][0], z: L[0][1], yaw: 0 };
  }
  function place(P, phase, u, lap) {
    const job = jobOf(phase, u.row), c = u.column;
    if (job === "motor") {
      const S = P.stands.filter(function (s) { return s.rank === "A" || s.rank === "B" || s.rank === "C"; }), s = S[(c * 2 + u.row) % S.length], side = c % 2 ? 1 : -1, w = (s.rect.x1 - s.rect.x0) / 2;
      return { x: s.x + side * (w + 0.7), z: s.z + ((c % 3) - 1) * 1.7, yaw: -side * Math.PI / 2, act: "fix" };
    }
    if (job === "range") {
      const b = find(P, "range"), near = b.z + b.d / 2, n = Math.floor((b.w - 4) / 4), lane = (b.w - 4) / n;
      if (c < n) return { x: b.x - b.w / 2 + 2 + (c + 0.5) * lane, z: near - 6.3, yaw: Math.PI, act: "shoot", at: { x: b.x - b.w / 2 + 2 + (c + 0.5) * lane, z: near - 8 - [25, 50, 100][c % 3] } };
      return { x: b.x - 3 + (c - n) * 2.4, z: near - 1.6, yaw: Math.PI, act: "wait" };
    }
    if (job === "supply") {
      const b = find(P, "supply"), T = P.stands.filter(function (s) { return s.rank === "supply"; })[0], z = b.z + b.d / 2 - 2.5;
      return { x: b.x - 6 + c * 1.5, z: z, yaw: 0, act: "carry", to: T ? { x: T.rect.x0 - 1.1, z: T.z + ((c % 3) - 1) * 0.8 } : { x: b.x - 6 + c * 1.5, z: z + 9 } };
    }
    if (job === "run") { const q = onLap(lapOf(P), (lap || 0) - (c >> 1) * 1.9); return { x: q.x + Math.cos(q.yaw) * (c % 2 ? 0.75 : -0.75), z: q.z - Math.sin(q.yaw) * (c % 2 ? 0.75 : -0.75), yaw: q.yaw, act: "run" }; }
    if (job === "eat") { const d = doorOf(find(P, "mess")); return { x: d.x - 4.2 + (u.i % 8) * 1.2, z: d.z + (find(P, "mess").door === 0 ? -1 : 1) * (0.4 + (u.i >> 3) * 1.1), yaw: d.yaw, act: "eat" }; }
    if (job === "sleep") { const k = ["barracks0", "barracks2", "barracks3"][u.i % 3], b = find(P, k), d = doorOf(b); const n = u.i / 3 | 0; return { x: d.x + (n % 6 - 2.5) * 0.9, z: d.z + (b.door === 0 ? -1 : 1) * (n > 5 ? 1.1 : 0), yaw: d.yaw, act: "sleep", house: k }; }
    if (job === "free") { const k = u.i >> 2, x = [-92, -58, -24, 8][k % 4], z = k < 4 ? -183.6 : -202.4, a = (u.i % 4) * Math.PI / 2 + k * 0.7; return { x: x + Math.sin(a) * 0.95, z: z + Math.cos(a) * 0.95, yaw: a + Math.PI, act: "talk" }; }
    if (job === "alarm") { const a = u.i / 32 * Math.PI * 2, r = 26 + (u.i % 3) * 8, h = P.anchors.hq; return { x: h.x + Math.cos(a) * r, z: h.z + 24 + Math.sin(a) * r * 0.55, yaw: Math.atan2(Math.cos(a), Math.sin(a)), act: "guard" }; }
    return null;                                  // parade: his own place in the ranks
  }
  /* THE MEN WHO WALK. Five pairs, day and night: three on the track inside the wire,
     a third of it apart, so that every place on it is passed every eight minutes; one
     up and down the gate road; one behind the aircraft. Always the same way round at
     the same pace, side by side: you can learn it. (Ten men strolled about at random.)
     After dark they carry lights (city/nighttorches.js). */
  const PATROL_V = 1.35;
  function beats(P) { const a = P.apron; return [P.track, P.track, P.track, [[-190, -5.6], [200, -5.6], [200, 5.6], [-190, 5.6]], [[a.x0 + 6, a.z0 + 3], [118, a.z0 + 3], [118, a.z0 + 5], [a.x0 + 6, a.z0 + 5]]]; }
  function beat(P, k, t) { const n = (k >> 1) % 5, L = beats(P)[n], len = lapLen(L), q = onLap(L, len * (n < 3 ? n / 3 : 0.1) + t * PATROL_V), o = k % 2 ? 0.65 : -0.65; return { x: q.x + Math.cos(q.yaw) * o, z: q.z - Math.sin(q.yaw) * o, yaw: q.yaw, act: "beat" }; }
  function lapLen(L) { let n = 0; for (let i = 0; i < L.length; i++) { const b = L[(i + 1) % L.length]; n += Math.hypot(b[0] - L[i][0], b[1] - L[i][1]); } return n; }
  const rules = { beat: beat, beats: beats, lapLen: lapLen, phaseAt: phaseAt, jobOf: jobOf, place: place, lapOf: lapOf, onLap: onLap };

  // ------------------------------------------------------------------
  //  the rooms (city/base_fitout.js puts the bunks and the benches here as it builds them)
  const ROOMS = CBZ.fortRooms = CBZ.fortRooms || { beds: {}, seats: [] };

  const D = { phase: "parade", t: 0, lap: 0, now: 0, box: null, runners: 0 };
  function base() { return CBZ._militaryBase || null; }
  function unseen(x, z) { return CBZ.npcMintSafe ? CBZ.npcMintSafe(x, z, 26) : true; }
  function alarm() { const S = CBZ.cityBaseStandTo, L = CBZ.cityBaseLast ? CBZ.cityBaseLast() : null; return !!(S && S.on && S.on()) || !!(L && L.level >= 3); }
  // (the general's job wants his ranks where they always stood: city/hitman_m_general.js)
  function lent(L) { for (let i = 0; i < L.length; i++) if (L[i] && L[i]._hmStaff) return true; return false; }

  function release(t) {
    if (t._propBed || t._propLie) { if (CBZ.propWake) { try { CBZ.propWake(t); } catch (e) {} } }
    else if (t._propSeat) { if (CBZ.propStand) { try { CBZ.propStand(t); } catch (e) {} } else if (CBZ.propSeatRelease) CBZ.propSeatRelease(t); }
    t.finalGoal = null; t.path = null; t.moveOrder = null; t.poseAimBack = false; if (t._crate) t._crate.visible = false; t._load = false; t._in = false;
  }
  function put(t, x, z, y) { t.pos.x = x; t.pos.z = z; t.pos.y = y || 0; if (t.group && t.group.position !== t.pos) t.group.position.set(x, y || 0, z); if (t.target && t.target.set) t.target.set(x, 0, z); if (t._mv && CBZ.moves && CBZ.moves.reset) { try { CBZ.moves.reset(t._mv, t.pos); } catch (e) {} } }
  function walk(t, x, z, run) { if (t.target && t.target.set && (t.target.x !== x || t.target.z !== z)) { t.target.set(x, 0, z); t.path = null; } t.state = "walk"; t.pause = 0; t._boardRun = !!run; t.activityState = "return-to-post"; }
  function stand(t, yaw, dt) { t.state = "idle"; t.pause = Math.max(t.pause || 0, 1); t._boardRun = false; if (t.group && yaw != null) t.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(t.group.rotation.y, yaw, Math.min(1, dt * 7)) : yaw; }

  /* ONE MAN, ONE FRAME (island_military.js garrisonTick hands him over when he is
     neither fighting nor somebody else's). true: his day has him. */
  function tick(t, dt) {
    const U = t._squad, B = base(); if (!U || !B || !B.plan || !B.center || CBZ.CONFIG && CBZ.CONFIG.BASE_DAY === false) return false;
    const P = B.plan, cx = B.center.x, cz = B.center.z;
    if (U.drive && CBZ.fortLorry && CBZ.fortLorry.man(t, U, dt)) return true;      // (he has the lorry: city/baselorry.js)
    if (U.beat != null) { if (D.phase === "alarm" ) { t.moveOrder = null; return false; } march(t, beat(P, U.beat, D.now), PATROL_V, cx, cz); relief(t, U); return true; }
    if (U.phase !== D.phase) {                    // not all at once: a man every third of a second
      U.wait = (U.wait == null ? (U.phase == null || D.phase === "alarm" ? 0.05 : 0.34) * U.i : U.wait) - dt; if (U.wait > 0 && U.phase != null) return U.phase !== "parade" ? act(t, U, P, cx, cz, dt) : false;
      release(t); U.phase = D.phase; U.wait = null; U.q = place(P, D.phase, U, D.lap); t._drill = D.phase === "parade" ? U.drill : null; t._stationed = U.q ? { x: cx + U.q.x, z: cz + U.q.z, yaw: U.q.yaw } : U.rank;
      // neither he nor the place in sight: he is there already
      const at = t._stationed; if (Math.hypot(at.x - t.pos.x, at.z - t.pos.z) > 24 && unseen(t.pos.x, t.pos.z) && unseen(at.x, at.z)) put(t, at.x, at.z);
    }
    if (!U.q) return false;                       // on parade: island_military.js's own ranks
    return act(t, U, P, cx, cz, dt);
  }
  function act(t, U, P, cx, cz, dt) {
    const q = U.q; if (!q) return false; const x = cx + q.x, z = cz + q.z, d = Math.hypot(x - t.pos.x, z - t.pos.z);
    t.rage = null; U.there = false;
    if (q.act === "run") {
      const s = place(P, D.phase, U, D.lap); if (!s) return true; q.x = s.x; q.z = s.z; q.yaw = s.yaw; march(t, s, RUN_V, cx, cz); return true;
    }
    if (q.act === "eat" || q.act === "sleep") return indoors(t, U, q, x, z, d, cx, cz, dt);
    if (q.act === "carry") {
      const to = t._load ? { x: cx + q.to.x, z: cz + q.to.z } : { x: x, z: z }, e = Math.hypot(to.x - t.pos.x, to.z - t.pos.z); t._hold = (t._hold || 0) - dt;
      if (e > 0.7) { if (!(t._hold > 0)) walk(t, to.x, to.z); return true; }
      stand(t, t._load ? Math.PI / 2 : Math.PI, dt); t._turn = (t._turn || 0) + dt; if (t._turn > 1.5) { t._turn = 0; t._load = !t._load; t._hold = 0.2; crate(t, t._load); } return true;
    }
    if (d > 0.9) { walk(t, x, z, D.phase === "alarm"); return true; }
    stand(t, q.yaw, dt); U.there = true; t.activityState = q.act;
    if (q.act === "shoot") shoot(t, U, cx + q.at.x, cz + q.at.z, dt);
    return true;
  }
  const RUN_V = 3.1;                              // m/s: a rank running together
  // a place that moves (a rank on the run, a pair on its beat): he goes with it, and comes up to it from wherever he was
  function march(t, s, v, cx, cz) {
    const X = cx + s.x, Z = cz + s.z, far = Math.hypot(X - t.pos.x, Z - t.pos.z);
    if (far > 30) { t.moveOrder = null; walk(t, X, Z, v > 2); if (unseen(t.pos.x, t.pos.z) && unseen(X, Z)) put(t, X, Z); return; }
    const o = t.moveOrder && t.moveOrder._day ? t.moveOrder : (t.moveOrder = { _day: true, x: 0, z: 0, speed: 0, stop: 0.2, leg: true, vffX: 0, vffZ: 0, face: null, strafe: false, t: 0 });
    o.x = X; o.z = Z; o.speed = Math.min(v > 2 ? 5 : 2.6, v + Math.max(0, far - 0.8) * 0.9); o.vffX = Math.sin(s.yaw) * v; o.vffZ = Math.cos(s.yaw) * v; o.t = CBZ.now || 0; t.state = "walk"; t.pause = 0; t._boardRun = false; t.activityState = v > 2 ? "run" : "patrol";
  }
  /* THE GUARD CHANGES at six, two and ten: the pair on the gate road stops by the two
     men at the gate, takes their places, and those two walk the beat from there. */
  const SHIFTS = [6, 14, 22];
  function shiftAt(h) { let n = 2; for (let i = 0; i < SHIFTS.length; i++) if (h >= SHIFTS[i]) n = i; return n; }
  function relief(t, U) {
    if (U.beat < 6 || U.beat > 7 || !D.due || t._shift === D.shift) return; const L = CBZ.cityMilitaryPersonnel || []; let left = 0;
    for (let i = 0; i < L.length; i++) {
      const q = L[i]; if (!q || q.dead || !q._handOver || q._shift === D.shift) continue; left++; if (q.rage || Math.hypot(q.pos.x - t.pos.x, q.pos.z - t.pos.z) > 48) continue;
      const Y = CBZ.player && CBZ.player.pos, near = Y && Math.hypot(Y.x - q.pos.x, Y.z - q.pos.z) < 60; t.moveOrder = null; t._squad = null; q._squad = U; q._handOver(t); t._shift = q._shift = D.shift;
      if (near && CBZ.citySay) { try { CBZ.citySay(t, i % 2 ? "I've got it. Go and eat." : "Relieving you. Anything?"); CBZ.citySay(q, i % 2 ? "About time." : "Quiet. All yours."); } catch (e) {} }
      return;
    }
    if (!left) D.due = false;
  }
  // into the house and onto his own bench or bunk; out of sight he is simply there
  function indoors(t, U, q, x, z, d, cx, cz, dt) {
    if (t._propBed || t._propLie || t._propSeat && t.state === "sit") { t.pause = Math.max(t.pause || 0, 1); return true; }
    const L = q.act === "sleep" ? ROOMS.beds[q.house] : ROOMS.seats, k = L && L.length ? L[(q.act === "sleep" ? (U.i / 3 | 0) * 3 + U.i % 3 : U.i * 3 + 1) % L.length] : null;
    if (!t._in) { if (d > 1.6) { walk(t, x, z); return true; } t._in = true; t._try = 0; }
    if (!k) { stand(t, q.yaw, dt); return true; }        // (his house is not fitted out yet: nobody is near)
    if ((t._try = (t._try || 0) - dt) > 0) return true; t._try = 1.2;
    const hid = unseen(t.pos.x, t.pos.z) && unseen(k.x, k.z), e = Math.hypot(k.x - t.pos.x, k.z - t.pos.z);
    try {
      if (q.act === "sleep") { if ((hid || e < 5) && CBZ.propSleep && !k.occupant) { if (hid) put(t, k.x, k.z, k.y); CBZ.propSleep(t, k, { instant: hid }); } else { const E = CBZ.propEntryPoint ? CBZ.propEntryPoint(k) : null; walk(t, E && E.ok ? E.x : k.x, E && E.ok ? E.z : k.z); } }
      else if (hid && CBZ.propSit && !k.occupant) { put(t, k.x, k.z, k.y); CBZ.propSit(t, k, { instant: true }); } else if (CBZ.propGoSit && !t._propSeat) CBZ.propGoSit(t, k);
    } catch (err) {}
    return true;
  }
  function crate(t, on) {
    const TH = window.THREE; if (!TH || !t.group) return;
    if (!D.box) { D.box = { g: new TH.BoxGeometry(0.52, 0.34, 0.38), m: CBZ.cmat ? CBZ.cmat(0x6b6a45) : new TH.MeshLambertMaterial({ color: 0x6b6a45 }) }; }
    if (!t._crate) { t._crate = new TH.Mesh(D.box.g, D.box.m); t._crate.position.set(0, 1.08, 0.42); t._crate.castShadow = true; t.group.add(t._crate); } t._crate.visible = on;
  }
  // a round every two or three seconds, down his own lane; heard, and nobody is frightened of it
  const _aim = { pos: { x: 0, y: 0, z: 0 } }, _from = { x: 0, y: 0, z: 0 }, _to = { x: 0, y: 0, z: 0 };
  function shoot(t, U, x, z, dt) {
    const Y = CBZ.player && CBZ.player.pos; if (!Y || Math.hypot(Y.x - t.pos.x, Y.z - t.pos.z) > 320) return;
    _aim.pos.x = x; _aim.pos.z = z; if (CBZ.actorAimAt) { try { CBZ.actorAimAt(t, _aim, dt); } catch (e) {} }
    if ((U.gun = (U.gun == null ? U.i * 0.37 : U.gun) - dt) > 0) return; U.gun = 1.7 + ((U.i * 7 + (U.n = (U.n | 0) + 1) * 5) % 11) * 0.21;
    _from.x = t.pos.x + Math.sin(t.group.rotation.y) * 0.8; _from.z = t.pos.z + Math.cos(t.group.rotation.y) * 0.8; _from.y = (t.pos.y || 0) + 1.45; _to.x = x + ((U.n * 13) % 7 - 3) * 0.05; _to.z = z; _to.y = 1.4;
    if (CBZ.tracer) { try { CBZ.tracer(_from, _to, { muzzleScale: 1, hit: false, shooter: t, weapon: t.weapon, brass: true }); } catch (e) {} }
    if (CBZ.gunVoice) { try { CBZ.gunVoice(t.weapon || "AK-47", Math.hypot(Y.x - t.pos.x, Y.z - t.pos.z)); } catch (e) {} }
  }

  if (CBZ.onUpdate) {
    CBZ.onUpdate(38.69, function (dt) {
      const g = CBZ.game, B = base(); if (!g || g.mode !== "city" || !B) return; D.now += dt; D.lap += RUN_V * dt; D.runners = 0;
      if ((D.t -= dt) > 0) return; D.t = 0.5; const L = CBZ.cityMilitaryPersonnel || [], h = CBZ.cityHour ? CBZ.cityHour() : 12; D.phase = lent(L) ? "parade" : alarm() ? "alarm" : phaseAt(h); const s = shiftAt(h); if (D.shift == null) { D.shift = s; for (let i = 0; i < L.length; i++) if (L[i]) L[i]._shift = s; } else if (s !== D.shift) { D.shift = s; D.due = true; }
    });
    // what his hands do: after the rig's own pose of the frame, before it is drawn
    CBZ.onUpdate(37.37, function () {
      const L = CBZ.cityMilitaryPersonnel || []; for (let i = 0; i < L.length; i++) {
        const t = L[i], U = t && t._squad; if (!U || !U.q || t.dead || !t.char || !t.char.parts || t.group.visible === false) continue; const ra = t.char.parts.ra, la = t.char.parts.la; if (!ra || !la) continue;
        if (U.q.act === "fix" && U.there) { const s = D.now * 5 + U.i; ra.rotation.x = -1.2 + 0.24 * Math.sin(s); ra.rotation.z = -0.12; la.rotation.x = -1.05 + 0.1 * Math.sin(s * 0.5); la.rotation.z = 0.14; }
        else if (t._load && t._crate && t._crate.visible) { ra.rotation.x = la.rotation.x = -1.22; ra.rotation.z = -0.1; la.rotation.z = 0.1; }
      }
    });
  }
  CBZ.baseDay = { rules: rules, tick: tick, release: release, phase: function () { return D.phase; }, lap: function () { return D.lap; }, squad: function (i, a) { return { i: i, row: a.row, column: a.column, phase: null, rank: { x: a.x, z: a.z, yaw: a.yaw }, drill: null, q: null }; },
    audit: function () { const n = {}; (CBZ.cityMilitaryPersonnel || []).forEach(function (t) { const U = t && t._squad; if (U) { const k = (U.beat != null ? "patrol" : U.q ? U.q.act : "parade") + (t._propBed ? " in bed" : t._propSeat ? " seated" : U.there ? " there" : ""); n[k] = (n[k] | 0) + 1; } }); return { hour: CBZ.cityHour ? CBZ.cityHour() : null, phase: D.phase, men: n }; } };
})();
