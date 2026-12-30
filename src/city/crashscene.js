/* ============================================================
   city/crashscene.js — WHO COMES TO A CRASH, AND WHO TAKES IT AWAY.

   A wreck used to lie where it lay until it vanished behind your back. Now a bad
   crash (somebody hurt, a lane blocked, or somebody rang) is a scene:
     police   one patrol car by the dispatch there is (city/police.js cityPoliceCall):
              it stops across the lane before the wreck with its bar on. One of the two
              stands at its tail and waves the street past, the other goes to the drivers.
     medics   as they always did (city/morgue.js).
     tow      after one to three minutes a car carrier with a man at the wheel, for one
              wreck at a time: past it, back to it, the bed down, the winch, up, away.
   Then the police get back in and drive on, and the street is a street again. Far from
   you, where nobody looks, the wrecks are simply fetched. Cars that are yours stay.
     report(car, other, x, z, ebs)   it happened
     phoned(x, z)                    somebody has rung
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || CBZ.crashScene) return;
  const S = [], hyp = Math.hypot, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
  const now = () => (CBZ.now || 0) / 1000, you = () => (CBZ.player && CBZ.player.pos) || { x: 1e6, z: 1e6 }, far = (p) => hyp(p.x - you().x, p.z - you().z), econ = () => !!(CBZ.economyMode && CBZ.economyMode()), arena = () => (CBZ.city && CBZ.city.arena) || null;
  const h01 = (x, z, k) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.7) * 43758.5453; return s - Math.floor(s); }, safe = (f, d) => { try { return f(); } catch (e) { if (!CBZ.crashScene.failed) CBZ.crashScene.failed = String(e && e.stack || e).slice(0, 400); return d; } };
  const unseen = (p) => (CBZ.leave && CBZ.leave.unseen ? !!safe(() => CBZ.leave.unseen(p), false) : far(p) > 160), scrap = (c) => { if (CBZ.cityScrapCar && CBZ.cityCars.indexOf(c) >= 0) CBZ.cityScrapCar(c); };
  const here = (c) => c && c.group && c.group.parent && CBZ.cityCars && CBZ.cityCars.indexOf(c) >= 0;
  // a car nobody will drive again and nobody owns
  const wreck = (c) => here(c) && !c.player && !c.owned && !c._towed && !c._raceCar && !c._military && !c._unitResp && (c._husk || !c.dead && c.abandoned && !c.ai && ((c.crumple || 0) > 0.5 || c._crash && (c._crash.front > 0.3 || c._crash.rear > 0.4 || c._crash.left + c._crash.right > 0.35 || c._crash.a)));
  const still = (c) => !(c._crash && c._crash.on) && hyp(c.vx || 0, c.vz || 0) < 0.3;

  // ---- the road under it: which way its lane runs and where its middle is
  const _near = [];
  function laneAt(x, z) {
    const L = CBZ.roadsNear ? CBZ.roadsNear(x, z, 4, _near) : null; let best = null, bd = 1e9; if (!L) return null;
    for (const r of L) { if (!r || r.elevated) continue; const p = Math.abs(r.vertical ? x - r.x : z - r.z), a = Math.abs(r.vertical ? z - r.z : x - r.x), W = CBZ.roadLanes ? CBZ.roadLanes(r) : null, half = W && W.laneW ? (W.medianHalf || 0) + W.lanesPerDir * W.laneW : 7; if (a > (r.len || 0) / 2 + 2 || p > half + 1.2) continue; if (p < bd) { bd = p; best = r; } }
    if (!best) return null; const r = best, off = r.vertical ? x - r.x : z - r.z;
    const plus = CBZ.roadLaneCenter ? Math.sign(CBZ.roadLaneCenter(r, 1, 0)) || 1 : r.vertical ? -1 : 1, side = Math.sign(off) || plus, dir = r.oneWay ? r.dirSign || 1 : side === plus ? 1 : -1;      // (config.js: which side they keep)
    return { r: r, dir: dir, fx: r.vertical ? 0 : dir, fz: r.vertical ? dir : 0, mx: r.vertical ? -side : 0, mz: r.vertical ? 0 : -side, off: Math.abs(off) };
  }

  function report(car, other, x, z, ebs) {
    if (!econ() || ebs < 4.2 || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return; const t = now();
    let s = null; for (const q of S) if (hyp(q.x - x, q.z - z) < 16 && !q.over) s = q;
    if (!s) { if (S.length > 5) S.splice(S.findIndex((q) => !q.unit && !q.tow), 1); s = { x: x, z: z, t0: t, cars: [], ebs: ebs, ph: 0, rung: 0, hurt: false, call: null, tries: 0, over: false, towAt: t + 62 + 105 * h01(x, z, 1), ask: 0, posts: [], seenTo: [] }; S.push(s); }
    for (const c of [car, other]) if (c && s.cars.indexOf(c) < 0) s.cars.push(c); s.ebs = Math.max(s.ebs, ebs);
  }
  function phoned(x, z) { for (const s of S) if (!s.over && hyp(s.x - x, s.z - z) < 30 && !s.rung) s.rung = now(); }
  const blocks = (c) => !!laneAt(c.pos.x, c.pos.z);

  function think(s) {
    const t = now(), age = t - s.t0; s.wrecks = s.cars.filter((c) => wreck(c) && still(c) && blocks(c)); const moving = s.cars.some((c) => here(c) && c._crash && c._crash.on);
    if (!s.hurt) for (const c of s.cars) if (c.occ && c.occ.seats) for (const q of c.occ.seats) if ((q.harm || 0) > 25 || q.ped && (q.ped.dead || q.ped.hp < (q.ped.maxHp || 100) * 0.7)) s.hurt = true;
    if (!s.hurt && s.ebs > 9) s.hurt = true;
    if (age < 5 || moving) return; const d = far(s);
    // ---- the police
    const why = s.rung ? s.rung + 5 : s.hurt ? s.t0 + 14 : s.wrecks.length ? s.t0 + 26 : 0;
    if (!s.call && !s.noCar && why && t > why && d < 320 && !((CBZ.game.wanted | 0) >= 2) && CBZ.cityPoliceCall) {
      const c = s.wrecks[0] || s.cars.filter(here)[0]; if (c) { const L = laneAt(c.pos.x, c.pos.z), back = 11.5 + (c.dims && c.dims.length || 4.6) / 2; s.L = L; const x = L ? c.pos.x - L.fx * back : c.pos.x, z = L ? c.pos.z - L.fz * back : c.pos.z; s.park = { x: x, z: z }; s.call = safe(() => CBZ.cityPoliceCall({ x: x, z: z, crash: s }), null); if (!s.call) { s.noCar = (s.noCar || 0) + 1; } }
    } else if (s.noCar && s.noCar < 4 && (s.ask -= 1) <= 0) { s.ask = 20; const k = s.noCar; s.noCar = 0; think1(s, k); }
    // ---- the truck
    if (s.wrecks.length && t > s.towAt && !truck) {
      if (d < 260 && s.tries < 3) { if (towReady(s) && !sendTruck(s)) { s.towAt = t + 25; s.tries++; } }
      else if (d > 150 || s.tries >= 3) { for (const c of s.wrecks.slice()) if (unseen(c.pos) && far(c.pos) > 60) { c._towed = true; scrap(c); } }
    }
    if (!s.wrecks.length && !(truck && truck.s === s) || age > 660) { if (!s.clearAt) s.clearAt = t + 4; if (t > s.clearAt) s.over = true; } else s.clearAt = 0;
    if (s.over && (!s.unit || s.home) || age > 760) {
      if (s.unit && !s.home) sendHome(s, true);
      // nothing is left lying for good: what no truck could reach goes when nobody looks, and until then it is asked for again
      const left = s.cars.filter((c) => wreck(c) && still(c) && blocks(c)); for (const c of left.slice()) if (unseen(c.pos) && far(c.pos) > 60) { c._towed = true; scrap(c); left.splice(left.indexOf(c), 1); }
      if (left.length) { s.over = false; s.clearAt = 0; s.t0 = t - 40; s.tries = 0; s.towAt = t + 50; s.unit = null; s.call = null; s.noCar = 4; s.home = false; s.posts = []; } else S.splice(S.indexOf(s), 1);
    }
  }
  function think1(s, k) { think(s); if (!s.call) s.noCar = k + 1; }

  /* ---- THE TWO OFFICERS. police.js hands each of them here every frame of the call
     (H: { go(x, z, speed), stand(yaw) }); -> true: he still has something to do. */
  (CBZ.charPoses || (CBZ.charPoses = {})).crashWave = function (ch, dt) {
    const P = ch.parts || {}, J = ch.low || {}, k = dt >= 1 ? 1 : 1 - Math.exp(-9 * dt), t = (ch._pubT = (ch._pubT || 0) + dt) * 3.4, to = (o, a, v) => { if (o) o.rotation[a] += (v - o.rotation[a]) * k; };
    // the left arm out, palm to those who wait; the right one swings the others through
    to(P.la, "x", -1.45); to(P.la, "z", 0.16); to(J.la, "x", -0.12); to(P.ra, "x", -0.55 - 0.35 * Math.sin(t)); to(P.ra, "z", -0.95 + 0.42 * Math.sin(t + 0.6)); to(J.ra, "x", -0.75 - 0.55 * Math.sin(t + 0.9)); if (ch.neck) to(ch.neck, "x", 0);
  };
  function pose(c, n) { const ch = c.char; if (ch && ch.pose !== n && (!ch.pose || ch.pose === c._csPose)) { ch.pose = n || null; } c._csPose = n || null; }
  function officer(c, s, dt, H) {
    const u = s.unit; if (!u && s.call && s.call.unit) s.unit = s.call.unit;
    if (s.over) { pose(c, null); return board(c, s, dt, H); }
    let k = s.posts.indexOf(c); if (k < 0) { if (s.posts.length >= 2) return false; s.posts.push(c); k = s.posts.length - 1; } const car = s.unit, L = s.L;
    if (k === 0 && car && L) {
      // behind his car as the traffic sees it, where the open lane begins, and he looks at who comes
      const x = car.pos.x - L.fx * 3.6 + L.mx * 1.5, z = car.pos.z - L.fz * 3.6 + L.mz * 1.5; if (hyp(x - c.pos.x, z - c.pos.z) > 0.7) { pose(c, null); H.go(x, z, 1.7); return true; }
      H.stand(Math.atan2(-L.fx - L.mx * 0.25, -L.fz - L.mz * 0.25)); pose(c, "crashWave");
      if ((s.wave = (s.wave || 0) - dt) <= 0) { s.wave = 3.2; let n = null, nd = 34; for (const o of CBZ.cityCars) { if (!o.ai || o.dead || !o.road || o._unitResp || o === (truck && truck.car) || Math.abs(o.v || 0) > 1.5) continue; const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z, a = -(dx * L.fx + dz * L.fz); if (a < 2 || a > nd || Math.abs(dx * L.fz - dz * L.fx) > 5) continue; nd = a; n = o; } if (n) n.blockedT = 99; }        // (the first of them goes: city/traffic.js takes him round when the other lane is free)
      return true;
    }
    // the drivers, one after the other; then the wreck itself
    let m = s.ask1; if (!m || m.t > 13) {
      if (m) s.seenTo.push(m.p); const W = CBZ.crashWitness ? CBZ.crashWitness.list : []; let p = null; for (const a of W) if (a.role === "out" && !a.p.dead && s.seenTo.indexOf(a.p) < 0 && hyp(a.p.pos.x - s.x, a.p.pos.z - s.z) < 22) { p = a.p; break; }
      if (!p) for (const w of s.cars) if (here(w) && w.occ) for (const q of w.occ.seats) if (!p && q.ped && !q.gone && s.seenTo.indexOf(q.ped) < 0) p = q.ped;
      m = s.ask1 = { p: p || s, t: 0, in: p && p.inCar || null, end: !p };
    }
    const w = m.in && !m.in._towed && here(m.in) ? m.in : m.end ? s.cars.filter((q) => here(q) && !q._towed && !q._heldBy)[0] || null : null; let tx, tz, r = 1.15; if (w) { const sp = CBZ.carDoorSpot ? CBZ.carDoorSpot(w) : w.pos; tx = sp.x; tz = sp.z; r = 0.6; } else if (m.end || m.in) { const q = car || c; tx = q.pos.x + (L ? L.fx * 2.4 - L.mx * 2.6 : 0); tz = q.pos.z + (L ? L.fz * 2.4 - L.mz * 2.6 : 0); r = 0.6; if (m.in) m.t = 99; }        // (the truck has it: he stands clear, by his own car)
    else { tx = m.p.pos ? m.p.pos.x : s.x; tz = m.p.pos ? m.p.pos.z : s.z; }
    const off = hyp(tx - c.pos.x, tz - c.pos.z); if (off <= r) m.there = true; else if (off > r + 1.4) m.there = false;
    if (!m.there && (m.way = (m.way || 0) + dt) < 14) { pose(c, null); H.go(tx, tz, 2.0); return true; }
    const at = w ? w.pos : { x: tx, z: tz }; H.stand(Math.atan2(at.x - c.pos.x, at.z - c.pos.z)); m.t += m.end ? 0 : dt; pose(c, m.end ? null : now() % 6 < 3.6 ? "talk" : null);
    if (!m.said && !m.end && CBZ.citySay) { m.said = true; safe(() => CBZ.citySay(c, m.p.dead ? "This one's gone." : w ? "Can you hear me? Stay still." : "Are you hurt? Sit down a moment.", null, { secs: 2.6 })); }
    return true;
  }
  // back into the car by the doors they came out of
  function board(c, s, dt, H) {
    const car = s.unit; if (!car || !here(car) || car.player || car.dead) { s.home = true; return false; } const k = Math.max(0, s.posts.indexOf(c)), slot = k ? "shotgun" : "driver"; s.leaveT = s.leaveT || now(); if (c._csIn) return true;
    const h = car.heading || 0, sd = k ? -1 : 1, x = car.pos.x + Math.cos(h) * sd * 1.75 + Math.sin(h) * 0.25, z = car.pos.z - Math.sin(h) * sd * 1.75 + Math.cos(h) * 0.25, d = hyp(x - c.pos.x, z - c.pos.z);
    if (d > 0.9 && now() - s.leaveT < 18) { H.go(x, z, 2.2); return true; }
    c._csIn = true; const sit = () => { if (c.dead || c._csSat) return; c._csSat = true; if (CBZ.cityCopBoard) CBZ.cityCopBoard(car, slot, c); s.aboard = (s.aboard || 0) + 1; };
    if (!(CBZ.boardingBoard && safe(() => CBZ.boardingBoard(c, car, slot, sit), false))) sit(); return true;
  }
  function sendHome(s, force) { if (s.home) return; const n = s.posts.filter((c) => !c.dead).length; if (!force && !(s.aboard >= n) && now() - (s.leaveT || now()) < 26) return; s.home = true; for (const c of s.posts) { pose(c, null); c._csIn = c._csSat = false; } if (s.unit && CBZ.cityPoliceResume) CBZ.cityPoliceResume(s.unit, s.posts); }

  /* ---- THE TRUCK. One in the world at a time. It drives itself there (vehicles.js's
     route driver); the last thirty metres, round the wreck and back to it, are a line
     laid for it, taken at a walking pace, and it waits for whoever stands on it. */
  let truck = null; const loads = []; let cable = null;
  const EK = () => CBZ.emergencyKit, bedOf = (c) => c._towBed || (c._towBed = c.group.getObjectByName("tow_bed"));
  function plan(s) {
    // which wreck first, and from which end: there must be sixteen metres of free road for the truck
    let best = null; for (const w of s.wrecks) { const L = laneAt(w.pos.x, w.pos.z); if (!L) continue; const hl = (w.dims && w.dims.length || 4.6) / 2;
      for (const g of [1, -1]) { let bad = 0; for (const o of CBZ.cityCars) { if (o === w || !o.pos || o.player && far(o.pos) > 60) continue; const dx = o.pos.x - w.pos.x, dz = o.pos.z - w.pos.z, a = (dx * L.fx + dz * L.fz) * g, u = Math.abs(dx * L.mx + dz * L.mz); if (a > 0 && a < 17 + hl && u < 2.6 && Math.abs(o.v || 0) < 1) bad += o.abandoned || o._unitResp ? 10 : 2; } if (!best || bad < best.bad) best = { w: w, L: L, g: g, bad: bad, hl: hl }; } }
    return best;
  }
  // (the truck and its man are made beforehand, a piece at a time: in one step it was the longest of the whole crash)
  const TOWMAN = { job: "mechanic", src: "crashscene:tow" };
  function towReady(s) { const K = EK(), w = s.wrecks[0].pos, c = CBZ.cityCarAhead(K && K.models && K.models.towtruck); return CBZ.cityPostBeat.ahead("crashscene:tow", w.x, w.z, TOWMAN) && c || (s.towAsk = (s.towAsk || 0) + 1) > 40; }
  function sendTruck(s) {
    const P = plan(s), K = EK(); if (!P || P.bad >= 10 && s.tries < 1 || !K || !K.tow || !CBZ.roadPick || !CBZ.cityMakeCar || !CBZ.cityRouteDrive) return false;
    const w = P.w, fx = P.L.fx * P.g, fz = P.L.fz * P.g, side = Math.max(3.4, P.L.off > 1.2 ? 3.6 : 3.4), gx = w.pos.x - fx * 27 + P.L.mx * (P.g > 0 ? 0 : side), gz = w.pos.z - fz * 27 + P.L.mz * (P.g > 0 ? 0 : side);
    let sp = null; for (const D of [[130, 260], [90, 330]]) { sp = safe(() => CBZ.roadPick({ near: { x: w.pos.x, z: w.pos.z }, minDist: D[0], maxDist: D[1], cls: "emergency", tries: 40, spacing: 9, filter: (r) => !r.elevated }), null); if (sp && !(CBZ.roadInView && CBZ.roadInView(sp.x, sp.z) && far(sp) < 150)) break; sp = null; } if (!sp) return false;
    const c = safe(() => CBZ.cityMakeCar(sp.x, sp.z, sp.heading, !!sp.vertical, K.models.towtruck, 0), null); if (!c) return false; if (CBZ.cityWakeCar) CBZ.cityWakeCar(c);
    c._towTruck = true; c._persist = true; c.heading = sp.heading; c.ai = true; c.road = null; c.abandoned = false; let man = null; if (CBZ.carOccupancyClear) safe(() => CBZ.carOccupancyClear(c));
    if (CBZ.cityPostNpc && CBZ.carOccupancySeat) { man = safe(() => CBZ.cityPostBeat("crashscene:tow", sp.x, sp.z, TOWMAN), null); if (man && !safe(() => CBZ.carOccupancySeat(c, "driver", man), false)) { safe(() => CBZ.cityUnpostNpc(man)); man = null; } }
    CBZ.cityRouteDrive(c, { mode: "goto", goalX: gx, goalZ: gz, topV: 12.5, offRoadTopV: 5, stopDist: 3, allowOffRoad: false, dirty: true });
    c._towBar = K.barOf(c.group); w._towed = true; truck = { s: s, car: c, man: man, w: w, P: P, fx: fx, fz: fz, side: side, gx: gx, gz: gz, ph: "come", t: 0, T: 0, bed: 0, u: 0, v: 0 }; return true;
  }
  // the line: from where it stands, out past the wreck, in again, straight, and then back
  function line(k) {
    const w = k.w, o = { x: w.pos.x, z: w.pos.z }, mx = k.P.L.mx, mz = k.P.L.mz, c = k.car, a0 = (c.pos.x - o.x) * k.fx + (c.pos.z - o.z) * k.fz, u0 = (c.pos.x - o.x) * mx + (c.pos.z - o.z) * mz, hl = k.P.hl, stop = hl + 0.9 + 2.6 + 4.4, sd = k.side, pts = [[a0, u0], [Math.min(a0 + 5, -hl - 9), u0 + (sd - u0) * 0.35], [-hl - 5.5, sd], [hl + 1, sd], [hl + 7, sd * 0.62], [stop + 1.2, sd * 0.1], [stop + 5, 0], [stop + 7, 0]], out = []; let len = 0;
    for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < 14; j++) { const t = j / 14, g = (n) => { const p = pts[Math.max(0, i - 1)][n], q = pts[i][n], r = pts[i + 1][n], y = pts[Math.min(pts.length - 1, i + 2)][n]; return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - y) * t * t + (3 * q - p - 3 * r + y) * t * t * t); }, a = g(0), u = g(1), x = o.x + k.fx * a + mx * u, z = o.z + k.fz * a + mz * u, l = out[out.length - 1]; if (l) { const d = hyp(x - l.x, z - l.z); if (d < 0.02) continue; len += d; } out.push({ x: x, z: z, s: len, a: a }); }
    k.line = out; k.len = len; k.at = 0; k.back = stop;
  }
  function along(k, s) { const L = k.line; let i = 1; while (i < L.length - 1 && L[i].s < s) i++; const a = L[i - 1], b = L[i], t = clamp((s - a.s) / Math.max(1e-6, b.s - a.s), 0, 1); return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: Math.atan2(b.x - a.x, b.z - a.z) }; }
  // somebody or something in front of it (behind it, going back)
  function clear(k, sgn) {
    const c = k.car, h = c.heading || 0, fx = Math.sin(h) * sgn, fz = Math.cos(h) * sgn, hit = (p, r, pad) => { const dx = p.x - c.pos.x, dz = p.z - c.pos.z, a = dx * fx + dz * fz, u = Math.abs(dx * fz - dz * fx); return a > 0 && a < 4.4 + pad && u < 1.3 + r; };
    if (hit(you(), 0.5, 2.5)) return false; for (const L of [CBZ.cityPeds, CBZ.cityCops]) if (L) for (const p of L) if (p && p.pos && !p.dead && !p.inCar && p !== k.man && hit(p.pos, 0.35, 1.8)) return false;
    for (const o of CBZ.cityCars) if (o !== c && o !== k.w && o.pos && !o.abandoned && !o._towed && (o.ai || o.player) && hit(o.pos, 1.0, 4)) return false; return true;
  }
  const wheels = (c) => { if (c._towWh) return c._towWh; const L = []; c.group.traverse((o) => { if (o.userData && o.userData.playerWheel) L.push(o); }); return (c._towWh = L); };
  function set(c, x, z, h, moved) { c.pos.x = x; c.pos.z = z; c.heading = h; c.vx = c.vz = 0; for (const w of wheels(c)) w.rotation.x -= clamp(moved / 0.375, -0.42, 0.42); }
  function bedTo(k, s, a) { EK().tow.pose(bedOf(k.car), s, a); }
  // ---- the wreck on its way up: u its middle along the bed from the lip, or behind it on the road
  const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
  function lay(car, w, u, off) {
    const bed = bedOf(car); if (!bed) return; car.group.updateWorldMatrix(true, false); bed.updateWorldMatrix(true, false); const wb = (w.dims && w.dims.wheelbase || 2.8) / 2, tip = _v.set(0, 0, 0).applyMatrix4(bed.matrixWorld).clone(), dir = _f.set(0, 0, 1).transformDirection(bed.matrixWorld), hx = dir.x, hz = dir.z, l = hyp(hx, hz) || 1, sn = dir.y, gy = tip.y;
    // (its front axle is on the bed while the rear one is on the road)
    const y1 = gy + Math.max(0, u + wb) * sn, y2 = gy + Math.max(0, u - wb) * sn, C = w._crash, rev = w._towRev ? -1 : 1, x = tip.x + (hx / l) * u * (u > 0 ? l : 1), z = tip.z + (hz / l) * u * (u > 0 ? l : 1);
    w.pos.x = x; w.pos.z = z; w.pos.y = (y1 + y2) / 2; w.heading = wrap(Math.atan2(hx, hz) + (rev < 0 ? Math.PI : 0)); w.group.position.set(x, w.pos.y + 0.035 + (C && C.a ? C.y : 0), z); w.group.rotation.set(-Math.atan2(y1 - y2, wb * 2) * rev + (off || 0), w.heading, C && C.a ? C.a : 0);
  }
  function rope(k, on) {
    if (!on) { if (cable) cable.visible = false; return; }
    if (!cable) { cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 5).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x3a3d40 })); cable.name = "tow_cable"; cable.frustumCulled = false; CBZ.scene.add(cable); }
    const bed = bedOf(k.car), w = k.w, a = _v.set(0, 0.17, EK().tow.dims.bedL - 0.40).applyMatrix4(bed.matrixWorld), hl = k.P.hl - (w._crash ? (w._towRev ? w._crash.rear : w._crash.front) : 0) - 0.15, s = w._towRev ? -1 : 1, b = _f.set(w.pos.x + Math.sin(w.heading) * hl * s, w.group.position.y + 0.38, w.pos.z + Math.cos(w.heading) * hl * s).sub(a);
    cable.visible = true; cable.position.copy(a); cable.scale.set(1, b.length(), 1); cable.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, b.normalize());
  }
  const hold = {};
  function drop(k, why) {                                             // it is not to be: the wreck is nobody's again, the truck goes home
    const w = k.w; if (w) { w._towed = false; if (w._heldBy === hold) { w._heldBy = null; w._parkX = null; } } rope(k, false); k.s.tries++; k.s.towAt = now() + 40; k.why = why; k.w = null; k.ph = "in"; k.t = 0; bedTo(k, 0, 0);
  }
  function mech(k, x, z, v, face, dt) { const p = k.man; if (!p || p.dead) return true; p.controlled = true; p.path = null; let o = p.moveOrder; if (!o || !o._cs) o = p.moveOrder = { _cs: true, x: 0, z: 0, speed: 0, stop: 0.3, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 }; const d = hyp(x - p.pos.x, z - p.pos.z); o.x = x; o.z = z; o.t = CBZ.now || 0; if (d < 0.5) { o.speed = 0; o.face = face; p.state = "idle"; return true; } o.speed = v; o.face = null; p.state = "walk"; return false; }
  function step(dt) {
    const k = truck, c = k.car; k.t += dt; k.T += dt; const w = k.w; if (c._towBar && EK()) EK().flash(c._towBar, k.T);
    if (!here(c) || c.dead || c.player || k.man && k.man.dead || c._crash && c._crash.on && k.ph !== "come" && k.ph !== "away") { if (w && w._heldBy !== hold) w._towed = false; rope(k, false); if (w && w._heldBy === hold) loads.push({ car: c, w: w, u: Math.max(k.u, 0) }); if (k.ph !== "away") { k.s.tries++; k.s.towAt = now() + 60; } if (here(c) && !c.player) c._persist = false; if (k.man && !k.man.dead) { k.man.controlled = false; if (k.man.moveOrder && k.man.moveOrder._cs) k.man.moveOrder = null; } truck = null; return; }
    const h = c.heading || 0, S1 = Math.sin(h), C1 = Math.cos(h), lever = { x: c.pos.x + C1 * 1.75 + S1 * 0.55, z: c.pos.z - S1 * 1.75 + C1 * 0.55 };
    if (k.ph === "come") {
      const d = hyp(c.pos.x - k.gx, c.pos.z - k.gz), slow = Math.abs(c.v || 0) < 0.6; k.stood = slow ? (k.stood || 0) + dt : 0;
      if (d < 7 || c._routeDrive && c._routeDrive.arrived && d < 24 || k.stood > 5 && d < 34) { c._routeDrive = null; c.ai = false; c.road = null; c.v = 0; line(k); k.ph = "round"; k.t = 0; }
      else if (k.t > 130 || k.stood > 45) drop(k, "no way through"); return;
    }
    if (k.ph === "round") {
      if (!here(w) || w.player) return drop(k, "the wreck is gone"); const go = clear(k, 1); k.v = clamp(k.v + (go ? 1.4 : -5) * dt, 0, Math.min(4.2, 0.5 + (k.len - k.at) * 0.8)); const was = k.at; k.at = Math.min(k.len, k.at + k.v * dt); const q = along(k, k.at); set(c, q.x, q.z, h + clamp(wrap(q.h - h), -1.1 * dt, 1.1 * dt), k.at - was); if (k.t > 90) return drop(k, "somebody stands in the way"); if (k.at >= k.len - 0.05) { k.ph = "back"; k.t = 0; k.v = 0; } return;
    }
    if (k.ph === "back") {
      const ox = k.o0 || (k.o0 = { x: w.pos.x, z: w.pos.z }), a = (c.pos.x - ox.x) * k.fx + (c.pos.z - ox.z) * k.fz, u = (c.pos.x - ox.x) * k.P.L.mx + (c.pos.z - ox.z) * k.P.L.mz, go = clear(k, -1), want = Math.atan2(k.fx, k.fz); k.v = clamp(k.v + (go ? 0.9 : -4) * dt, 0, clamp((a - k.back) * 0.9, 0, 1.5)); const m = k.v * dt; set(c, c.pos.x - k.fx * m - k.P.L.mx * u * Math.min(1, dt * 0.8), c.pos.z - k.fz * m - k.P.L.mz * u * Math.min(1, dt * 0.8), h + clamp(wrap(want - h), -0.5 * dt, 0.5 * dt), -m);
      if (CBZ.sfxAt && (k.beep = (k.beep || 0) - dt) <= 0) { k.beep = 1; safe(() => CBZ.sfxAt("blip", c.pos.x, c.pos.z)); }
      if (a - k.back < 0.12 || k.t > 30) { k.ph = "out"; k.t = 0; c.v = 0; if (k.man && CBZ.carOccupantStepOut) safe(() => CBZ.carOccupantStepOut(c, k.man, { state: "idle", stumble: false })); } return;
    }
    if (k.ph === "out") { if (k.t < 1.2 || k.man && CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(k.man) && k.t < 7) return; if (mech(k, lever.x, lever.z, 1.5, Math.atan2(-C1, S1), dt) || k.t > 14) { k.ph = "tip"; k.t = 0; } return; }
    mech(k, lever.x, lever.z, 1.5, Math.atan2(-C1, S1), dt);
    const tip = EK().tow.tip(2.6);
    if (k.ph === "tip") {
      if (!here(w) || w.player) return drop(k, "the wreck is gone"); const s = 2.6 * ss(0, 5, k.t), a = tip * ss(2.6, 7.5, k.t); bedTo(k, s, a); if (k.t < 8) return;
      // the hook is on: from here it is the truck's
      w._towRev = Math.abs(wrap((w.heading || 0) - h)) > Math.PI / 2; w._heldBy = hold; w._parkX = null; if (CBZ.cityWakeCar) CBZ.cityWakeCar(w); k.x0 = w.pos.x; k.z0 = w.pos.z; k.h0 = w.heading || 0; k.y0 = w.group.position.y; k.p0 = w.group.rotation.x; k.r0 = w.group.rotation.z; k.ph = "drag"; k.t = 0; if (CBZ.sfxAt) safe(() => CBZ.sfxAt("metal_hit", w.pos.x, w.pos.z)); return;
    }
    if (k.ph === "drag") {
      const T = 7, q = ss(0, T, k.t), u1 = -(k.P.hl + 0.12), px = w.pos; lay(c, w, u1); const x = px.x, z = px.z, y = w.group.position.y, H = w.heading, rx = w.group.rotation.x, rz = w.group.rotation.z; w.pos.x = k.x0 + (x - k.x0) * q; w.pos.z = k.z0 + (z - k.z0) * q; w.heading = k.h0 + wrap(H - k.h0) * ss(0, T * 0.85, k.t); w.group.position.set(w.pos.x, k.y0 + (y - k.y0) * q, w.pos.z); w.group.rotation.set(k.p0 + (rx - k.p0) * q, w.heading, k.r0 + (rz - k.r0) * q); rope(k, true); if (k.t >= T) { k.ph = "pull"; k.t = 0; k.u = u1; } return;
    }
    if (k.ph === "pull") { const REST = Math.min(3.2, EK().tow.dims.bedL - 0.62 - k.P.hl); k.u = Math.min(REST, k.u + dt * 0.75 * ss(0, 0.8, k.t) * (0.25 + 0.75 * ss(0, 0.7, REST - k.u))); lay(c, w, k.u); rope(k, true); if (REST - k.u < 0.02) { k.ph = "level"; k.t = 0; } return; }
    if (k.ph === "level") { bedTo(k, 2.6 * (1 - ss(1.8, 7, k.t)), tip * (1 - ss(0, 4.6, k.t))); lay(c, w, k.u); rope(k, true); if (k.t > 7.4) { k.ph = "in"; k.t = 0; k.o0 = null; } return; }
    if (k.ph === "in") {
      if (w) { lay(c, w, k.u); rope(k, true); } const p = k.man, D = { x: c.pos.x + C1 * 1.75 + S1 * 2.6, z: c.pos.z - S1 * 1.75 + C1 * 2.6 };
      if (p && p.inCar !== c && !k.sat) { if (!k.sit) { if (!mech(k, D.x, D.z, 1.7, h, dt) && k.t < 12) return; if (p.moveOrder && p.moveOrder._cs) p.moveOrder = null; k.sit = true; const sit = () => { if (!k.sat && here(c) && !p.dead) { k.sat = true; safe(() => CBZ.carOccupancySeat(c, "driver", p)); } }; if (!(CBZ.boardingBoard && safe(() => CBZ.boardingBoard(p, c, "driver", sit), false))) sit(); } if (!k.sat && k.t < 20) return; if (!k.sat) { k.sat = true; safe(() => CBZ.carOccupancySeat(c, "driver", p)); } }
      // away with it: on down the road it stands in, to where nobody looks
      let sp = null; for (let i = 0; i < 3 && !sp; i++) sp = safe(() => CBZ.roadPick({ near: { x: c.pos.x, z: c.pos.z }, minDist: 170, maxDist: 420, cls: "emergency", tries: 40, filter: (r) => !r.elevated }), null); c.ai = true; c.road = null; c.abandoned = false; if (sp) CBZ.cityRouteDrive(c, { mode: "goto", goalX: sp.x, goalZ: sp.z, topV: 11.5, offRoadTopV: 5, allowOffRoad: false, dirty: true }); if (w) k.s.towAt = now() + 45 + 30 * h01(c.pos.x, c.pos.z, 2); k.ph = "away"; k.t = 0; return;
    }
    if (k.ph === "away") {
      if (w) { lay(c, w, k.u); rope(k, true); } const d = far(c.pos); if (k.t > 20 && (!c._routeDrive || c._routeDrive.arrived) && CBZ.roadPick) { const sp = safe(() => CBZ.roadPick({ near: { x: c.pos.x, z: c.pos.z }, minDist: 170, maxDist: 420, cls: "emergency", tries: 40 }), null); if (sp) CBZ.cityRouteDrive(c, { mode: "goto", goalX: sp.x, goalZ: sp.z, topV: 11.5, offRoadTopV: 5, allowOffRoad: false, dirty: true }); }
      if (d > 95 && k.t > 8 && unseen(c.pos)) { rope(k, false); if (w) { w._heldBy = null; scrap(w); } if (k.man) safe(() => CBZ.cityUnpostNpc(k.man)); scrap(c); truck = null; }
    }
  }
  let tick = 0;
  // after everything that drives has driven (vehicles.js 37, 37.6; crashdeform 37.9)
  CBZ.onUpdate(37.97, function (dt) {
    if (truck) safe(() => step(dt)); for (let i = loads.length - 1; i >= 0; i--) { const q = loads[i]; if (!here(q.car) || !here(q.w) || q.w.player) { if (here(q.w)) { q.w._heldBy = null; q.w._towed = false; q.w._parkX = null; } loads.splice(i, 1); continue; } safe(() => lay(q.car, q.w, q.u)); }
    if ((tick -= dt) > 0) return; tick = 1; if (!S.length) return; if (!econ()) { reset(); return; }
    for (let i = S.length - 1; i >= 0; i--) { const s = S[i]; if (!s) continue; if (s.call && s.call.unit && !s.unit) s.unit = s.call.unit; safe(() => think(s)); if (s.over && s.unit) sendHome(s, false); }
  });
  function reset() { S.length = 0; loads.length = 0; if (truck) { rope(truck, false); truck = null; } }
  CBZ.crashScene = { report: report, phoned: phoned, officer: officer, scenes: S, truck: () => truck, laneAt: laneAt, reset: reset, _send: sendTruck, failed: null };
})();
