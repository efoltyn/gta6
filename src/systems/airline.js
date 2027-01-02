/* ============================================================
   systems/airline.js — AEROPLANES WITH A TIMETABLE.

   Eli, 2026-12-24: "airports and airplanes in frontier should actually be running".

   Every scheduled aeroplane is one LINE: a round of airfields it flies for ever, a stand of its own at each. A leg from
   stand to stand is flown ONCE, when the world is made, by a pilot who is only numbers: pushed back, taxies, lines up,
   rolls, rotates, climbs, cruises, comes down the glideslope, brakes, taxies in and parks. That flight is kept as a FILM
   (twice a second: where, which way, how steep). All the rounds take the same time, so where every aeroplane is at any
   hour, the past ones and the coming ones, is one lookup (`poseAt`): far away it costs nothing, a departures board is
   simply true, and after a night's sleep the country has flown on.

   NEAR, THE SAME AEROPLANE IS REAL: the hull, cabin, pilots, passengers and damage of city/island_airport.js, put where
   the film says. Far away it is a small jet of its own shape in one draw for all of them, which lies a hand inside the
   real one: there is no moment at which one becomes the other. Whoever steals it, or shoots it, has taken it out of the
   timetable: the hull is his, the rest of its flights are cancelled, and a day later the airline has another.

   THE FLIGHT IS PLANNED as one is filed (planFlight): both ends of both runways, clear of every building
   (city/airspace.js) and the ground, steeper where it has to be, a dog-leg where the way is too short to climb and
   come down. CBZ.airlineNet says how high and how fast for this country (Frontier flies low and short).

     CBZ.airlineNet = { lines: [{ id, loop: [airport ids], stands: [gate index], phase }], wind: { id: end }, ground(x,z,r), ...N }
     CBZ.airline.now()                    seconds of the timetable;  .clock(t) "2:20 PM"
     CBZ.airline.departures(ap)           [{ line, leg, flight, to, gate, board, go, price, state }], soonest first
     CBZ.airline.arrivals(ap)             [{ line, flight, from, gate, at, state }]
     CBZ.airline.book(dep) / .cancel()    the seat (CBZ.airlineTicket)
     CBZ.airline.standing(ap)             [{ line, rec, gate, dep, since, left }]: who stands there now
     CBZ.airline.solve(steps)             finds stands and phases (tools/airline-timetable.mjs)
   Flag: AIRLINE_V1=false: nobody flies.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.AIRLINE_V1 == null) CFG.AIRLINE_V1 = true;
  const DEG = Math.PI / 180, tan = function (d) { return Math.tan(d * DEG); };

  // ---- the numbers: metres, seconds, tangents. (A real country's: CBZ.airlineNet overrides them for a small one)
  const REAL = {
    taxi: 8.5, taxiAcc: 2.2, turn: 0.55,                 // on the ground
    rollAcc: 4.5, vr: 66,                                // the shortest field is 900 m: 484 m of roll
    vClimb: 92, vTerm: 128, vCruise: 150, vFaf: 72, vApp: 58, brake: 3.2, bank: 25,
    cruise: 3000, climb: tan(7), climbMax: tan(14), gs: tan(3), gsMax: tan(5.5), desc: tan(4), descMax: tan(6),
    fafAlt: 600, ifLeg: 8000, depLeg: 6000, cruiseSeg: 8000,
    moc: 35, stand: 170, fare: 120, farePerM: 0.25,
    lines: null, wind: null, ground: null,
  };
  let N = Object.assign({}, REAL);
  const G = 9.81, FLARE_D = 60, SAMPLE = 150, MOC_ENROUTE = 300, MAX_PITCH = 12 * DEG;
  const DT = 0.05, KEEP = 10, FPS = 1 / (DT * KEEP);     // the pilot thinks twenty times a second, the film keeps two
  const PH = { stand: 0, push: 1, out: 2, lineup: 3, roll: 4, air: 5, rollout: 6, in: 7, park: 8, halt: 9 };
  const ALIGHT = 6, BOARD_FROM = 40, DOORS = 14;         // after it has stopped: they get off, they get on; the doors shut so long before it goes

  function takeoffRun() { return (N.vr * N.vr) / (2 * N.rollAcc); }
  function landingRun() { return (N.vApp * N.vApp) / (2 * N.brake); }
  function note(m, s) { if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(m, s || 2.6); } catch (e) {} } }
  function fwd(h) { return { x: Math.cos(h), z: -Math.sin(h) }; }
  function headingTo(x, z, tx, tz) { return Math.atan2(z - tz, tx - x); }
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function dist(ax, az, bx, bz) { return Math.hypot(bx - ax, bz - az); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lineupPt(ap, end) { return ap.toWorld(end.sign * (ap.runway.len / 2 - 25), 0); }
  function farEndPt(ap, end) { return ap.toWorld(-end.sign * (ap.runway.len / 2), 0); }
  function cityCentre() { const a = CBZ.city && CBZ.city.arena; return a && a.center ? { x: a.center.x, z: a.center.z } : { x: 0, z: 0 }; }
  function apOf(id) { return CBZ.airportById ? CBZ.airportById(id) : null; }

  /* ==============================================================
     THE FLIGHT PLAN
     ============================================================== */
  // The altitude a plan commands `flown` metres past liftoff with `rem`
  // metres of path left to the touchdown point: the lower of the cruise, the
  // climb line and the descent line (the en-route descent to the final fix,
  // then the glideslope). Absolute world y.
  function profAlt(F, flown, rem) {
    const climb = F.depY + Math.max(0, flown) * F.tanC;
    const desc = rem <= F.fafD
      ? F.arrY + Math.max(0, rem - FLARE_D) * F.tanGS
      : F.arrY + N.fafAlt + (rem - F.fafD) * F.tanD;
    return Math.min(F.cruise, climb, desc);
  }

  function makePlan(from, to, de, ae, gr) {
    const fd = fwd(de.dir), ad = fwd(ae.dir);
    const lu = lineupPt(from, de), fe = farEndPt(from, de);
    const LO = { x: lu.x + fd.x * takeoffRun(), z: lu.z + fd.z * takeoffRun() };
    const DEP = { x: fe.x + fd.x * N.depLeg, z: fe.z + fd.z * N.depLeg };
    const TD = { x: ae.tdz.x, z: ae.tdz.z };
    const fafD = N.fafAlt / gr.tanGS + FLARE_D;          // path metres, final fix -> touchdown
    const FAF = { x: TD.x - ad.x * fafD, z: TD.z - ad.z * fafD };
    const IFX = { x: TD.x - ad.x * (fafD + N.ifLeg), z: TD.z - ad.z * (fafD + N.ifLeg) };
    const depY = +from.y || 0, arrY = +to.y || 0;
    let wps = [LO, DEP, IFX, FAF, TD];
    let M = null;
    // THE ROUTE IS AS LONG AS THE PROFILE NEEDS. The fields are a couple of
    // kilometres apart; a climb to cruise and a descent from it are tens. So
    // the en-route leg doglegs through a waypoint off the DEP -> IF line, on
    // the side `gr.side`, far enough out that both fit with level flight
    // between them.
    const runEnd = dist(LO.x, LO.z, fe.x, fe.z);
    const need = (gr.cruise - depY) / gr.tanC + N.cruiseSeg + Math.max(0, gr.cruise - arrY - N.fafAlt) / gr.tanD + N.ifLeg + fafD;
    const L0 = dist(LO.x, LO.z, DEP.x, DEP.z) + dist(DEP.x, DEP.z, IFX.x, IFX.z) + N.ifLeg + fafD;
    if (L0 < need) {
      const lx = IFX.x - DEP.x, lz = IFX.z - DEP.z;
      const d = Math.hypot(lx, lz);
      let nx, nz;
      if (d > 1) { nx = -lz / d; nz = lx / d; } else { nx = -fd.z; nz = fd.x; }
      const extra = need - L0;
      const h = Math.sqrt(Math.max(0, Math.pow((d + extra) / 2, 2) - Math.pow(d / 2, 2)));
      M = { x: (DEP.x + IFX.x) / 2 + nx * h * gr.side, z: (DEP.z + IFX.z) / 2 + nz * h * gr.side };
      wps = [LO, DEP, M, IFX, FAF, TD];
    }
    const cum = new Array(wps.length);
    cum[wps.length - 1] = 0;
    for (let i = wps.length - 2; i >= 0; i--) cum[i] = cum[i + 1] + dist(wps[i].x, wps[i].z, wps[i + 1].x, wps[i + 1].z);
    return {
      wps: wps, cum: cum, total: cum[0], iIF: wps.length - 3, iFAF: wps.length - 2,
      fafD: fafD, depY: depY, arrY: arrY, tanC: gr.tanC, tanGS: gr.tanGS, tanD: gr.tanD, cruise: gr.cruise,
      de: de, ae: ae, ad: ad, TD: TD, M: M, side: gr.side,
      runEnd: runEnd, tdThr: dist(TD.x, TD.z, ae.x, ae.z),
    };
  }

  /* IS THE PLAN CLEAR? Walk it every SAMPLE metres. At each point: the
     altitude the plan commands, the tallest building (every building in the
     world, city/airspace.js) and the terrain inside the corridor, and the
     margin required there. Returns what the plan would NEED to clear all of
     it — a climb gradient, a descent scale, a cruise level — and `worst`,
     the largest shortfall the plan as given has (0 = clear). */
  // Sample the same corridor and integrate the same trajectory on every device.
  // Yield between samples if this slice has used its time allowance. The world
  // loader and the live city scheduler both consume this iterator.
  const clockMs = () => typeof performance !== "undefined" ? performance.now() : Date.now();
  function* checkPlan(F) {
    let until = clockMs() + 2;
    const AS = CBZ.airspace;
    const out = { needC: F.tanC, needK: 1, needCr: F.cruise, worst: 0, samples: 0 };
    if ((!AS || !AS.corridorTop) && !N.ground) return out;
    const W = F.wps;
    for (let i = 0; i < W.length - 1; i++) {
      const a = W[i], b = W[i + 1];
      const L = dist(a.x, a.z, b.x, b.z);
      if (L < 1) continue;
      const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
      let t = 0;
      while (t < L) {
        if (clockMs() >= until) { yield; until = clockMs() + 2; }
        const rem = F.cum[i] - t, flown = F.total - rem;
        const dDep = flown - F.runEnd, dArr = rem - F.tdThr;
        const alt = profAlt(F, flown, rem);
        const dField = Math.min(dDep, dArr);
        const x = a.x + ux * t, z = a.z + uz * t;
        t += alt >= F.cruise - 1 && dField > 15000 ? SAMPLE * 4 : SAMPLE;
        if (dDep < 0 || dArr < 0) continue;              // over the runway itself
        const Wc = Math.min(1500, 100 + 0.15 * dField);   // the ICAO surface splay
        const moc = Math.min(MOC_ENROUTE, N.moc + 0.03 * dField);
        const top = AS && AS.corridorTop ? AS.corridorTop(x, z, Wc, ux, uz) : 0, req = Math.max(top, N.ground ? N.ground(x, z, Wc) : 0) + moc;
        out.samples++;
        if (alt >= req) continue;
        out.worst = Math.max(out.worst, req - alt);
        const climb = F.depY + flown * F.tanC;
        const desc = rem <= F.fafD ? F.arrY + Math.max(0, rem - FLARE_D) * F.tanGS : F.arrY + N.fafAlt + (rem - F.fafD) * F.tanD;
        if (climb <= desc && climb < F.cruise) out.needC = Math.max(out.needC, (req - F.depY) / Math.max(1, flown));
        else if (desc < climb && desc < F.cruise) out.needK = Math.max(out.needK, (req - F.arrY) / Math.max(1, desc - F.arrY));
        else out.needCr = Math.max(out.needCr, req);
      }
    }
    return out;
  }

  function gradeFor(c, side) {
    return {
      tanC: Math.min(N.climbMax, Math.max(N.climb, c.needC * 1.03)),
      tanGS: Math.min(N.gsMax, N.gs * Math.max(1, c.needK * 1.03)),
      tanD: Math.min(N.descMax, N.desc * Math.max(1, c.needK * 1.03)),
      cruise: Math.min(10000, Math.max(N.cruise, c.needCr + 50)),
      side: side,
    };
  }

  // Every departure end x every arrival end x both dogleg sides: the plan that needs the least steepening and flies the least far
  function* planFlight(s) {
    const from = s.at, to = s.to;
    const course = headingTo(from.x, from.z, to.x, to.z);
    const cc = cityCentre();
    let best = null, bestCost = Infinity;
    for (let i = 0; i < from.ends.length; i++) for (let j = 0; j < to.ends.length; j++) for (let k = -1; k <= 1; k += 2) {
      const de = from.ends[i], ae = to.ends[j];
      // (the wind: at a field with one, everybody takes off and lands the same way, and nobody meets anybody head on)
      if (N.wind && (N.wind[from.id] != null && N.wind[from.id] !== i || N.wind[to.id] != null && N.wind[to.id] !== j)) continue;
      const g0 = { tanC: N.climb, tanGS: N.gs, tanD: N.desc, cruise: N.cruise, side: k };
      let F, c;
      try { F = makePlan(from, to, de, ae, g0); } catch (e) { continue; }
      if (k > 0 && !F.M) continue;                       // no dogleg: both sides are one plan
      try { c = yield* checkPlan(F); } catch (e) { continue; }
      const gr = gradeFor(c, k);
      let cost = (gr.tanC / N.climb - 1) * 4 + (gr.tanGS / N.gs - 1) * 8 + (gr.cruise - N.cruise) / 500
        + F.total / 25000 + (1 - Math.cos(de.dir - course)) * 0.25 + (1 - Math.cos(ae.dir - course)) * 0.25;
      if (F.M) cost += Math.max(0, 6000 - dist(F.M.x, F.M.z, cc.x, cc.z)) / 3000;
      // a shortfall the steepening caps cannot cover counts heavily
      if (c.needC > N.climbMax) cost += 50;
      if (N.gs * c.needK > N.gsMax) cost += 50;
      if (cost < bestCost) { bestCost = cost; best = { F: F, gr: gr, c: c }; }
    }
    if (!best) return null;
    let F = best.F, c = best.c;
    const gr = best.gr;
    if (gr.tanC !== F.tanC || gr.tanGS !== F.tanGS || gr.cruise !== F.cruise) {
      F = makePlan(from, to, F.de, F.ae, gr);
      c = yield* checkPlan(F);
    }
    F.residual = Math.round(c.worst);                    // metres short of clearance as filed (audit: 0)
    F.samples = c.samples;
    s.flight = F;
    s.depEnd = F.de; s.arrEnd = F.ae;
    return F;
  }

  /* ==============================================================
     ONE LEG, FLOWN ONCE. From the stand gf at `from` to the stand gt at `to`; what comes out is the film.
     ============================================================== */
  // how the ground is taxied: only across where there is pavement (ap.connectors)
  function nearestConn(ap, lx, sign) {
    const H = ap.runway.len / 2, cs = ap.connectors && ap.connectors.length ? ap.connectors : [-H + 45, 0, H - 45];
    let best = cs[0], bd = Infinity;
    // (sign: rolling out that way, only an exit still ahead of him)
    for (const c of cs) { const d = Math.abs(c - lx) + (sign && (c - lx) * sign < 12 ? 1e4 : 0); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  // metres it comes too low over a hill or a roof on its way (0: sixty clear everywhere)
  function tight(F) {
    const AS = CBZ.airspace, W = F.wps; let worst = 0;
    for (let i = 0; i < W.length - 1; i++) { const a = W[i], b = W[i + 1], l = dist(a.x, a.z, b.x, b.z) || 1; for (let t = 0; t < l; t += 160) { const rem = F.cum[i] - t; if (rem < 1100) break; const x = a.x + (b.x - a.x) * t / l, z = a.z + (b.z - a.z) * t / l; let h = N.ground ? N.ground(x, z, 320) : 0; if (AS && AS.corridorTop) h = Math.max(h, AS.corridorTop(x, z, 260, (b.x - a.x) / l, (b.z - a.z) / l)); worst = Math.max(worst, h + 60 - profAlt(F, F.total - rem, rem)); } }
    return worst;
  }
  /* THE PILOT IS TOLD TO GO SOMEWHERE ELSE (city/hijack.js): from where he is in the air, up if he has to, and down on whichever
     end of that field is the easier, with a turn wide enough to come down in. */
  function divertPlans(o, to) {
    const ALL = []; const f = fwd(o.h), P0 = { x: o.x, z: o.z }, AH = { x: o.x + f.x * 700, z: o.z + f.z * 700 }, arrY = to.y || 0;
    for (const ae of to.ends) for (const wide of [0, 1700, 3200]) for (const side of [-1, 1]) for (const top of [0, 260, 560]) {
      const ad = fwd(ae.dir), TD = { x: ae.tdz.x, z: ae.tdz.z }, fafD = N.fafAlt / N.gs + FLARE_D, FAF = { x: TD.x - ad.x * fafD, z: TD.z - ad.z * fafD }, IFX = { x: FAF.x - ad.x * N.ifLeg, z: FAF.z - ad.z * N.ifLeg }, cr = Math.max(N.cruise + top, o.y);
      const lx = IFX.x - AH.x, lz = IFX.z - AH.z, d = Math.hypot(lx, lz) || 1, need = Math.max(3000, (cr - o.y) / N.climbMax + (cr - arrY - N.fafAlt) / N.desc) - 700 - N.ifLeg, more = Math.max(need - d, 0), h = Math.max(Math.sqrt(Math.max(0, Math.pow((d + more) / 2, 2) - d * d / 4)), wide);
      if (!h && side > 0) continue;
      const wps = [P0, AH, { x: (AH.x + IFX.x) / 2 - lz / d * h * side, z: (AH.z + IFX.z) / 2 + lx / d * h * side }, IFX, FAF, TD], cum = [0, 0, 0, 0, 0, 0]; for (let i = 4; i >= 0; i--) cum[i] = cum[i + 1] + dist(wps[i].x, wps[i].z, wps[i + 1].x, wps[i + 1].z);
      const F = { wps: wps, cum: cum, total: cum[0], iIF: 3, iFAF: 4, fafD: fafD, depY: o.y, arrY: arrY, tanC: N.climbMax, tanGS: N.gs, tanD: N.desc, cruise: cr, de: ae, ae: ae, ad: ad, TD: TD, side: side, runEnd: -1e5, tdThr: dist(TD.x, TD.z, ae.x, ae.z) };
      // (sharp corners are where he would be late on the line)
      let turn = 0; for (let i = 1; i < 4; i++) { const p = wps[i - 1], q = wps[i], r = wps[i + 1], t = Math.abs(wrap(headingTo(q.x, q.z, r.x, r.z) - headingTo(p.x, p.z, q.x, q.z))); turn += Math.max(0, t - 0.9) * 3; }
      ALL.push({ F: F, c: F.total / 1000 + turn });
    }
    return ALL.sort(function (a, b) { return a.c - b.c; });
  }
  // the shortest that is clear of the ground
  function* divertPlan(o, to) {
    let best = null, bc = 1e9, n = 0;
    for (const q of divertPlans(o, to)) { if (q.c >= bc) break; if (n++) yield; const w = tight(q.F), c = q.c + (w > 0 ? 3 + w / 4 : 0); q.F.residual = Math.round(w); if (c < bc) { bc = c; best = q.F; } }
    return best;
  }
  const plans = new Map();
  function planOf(a, b) { const k = a.id + ">" + b.id; if (!plans.has(k)) plans.set(k, drained(planFlight({ at: a, to: b }))); return plans.get(k); }
  // (air: where he is and how he flies, for one that is diverted; no stand to go to, gt null: it stops on the middle link, by itself)
  function film(from, to, gf, gt, air) { return drained(filmParts(from, to, gf, gt, air)); }
  function drained(it) { let q; while (!(q = it.next()).done); return q.value; }
  function* filmParts(from, to, gf, gt, air) {
    const F = air ? yield* divertPlan(air, to) : planOf(from, to); if (!F) return null; let hill = 0;
    const out = [], P = air ? { x: air.x, y: air.y, z: air.z, h: air.h, p: air.p, b: air.b, v: air.v } : { x: gf.x, y: from.y || 0, z: gf.z, h: gf.worldHeading, p: 0, b: 0, v: 0 };
    let ph = PH.push, n = 0, route = null, wp = 0, best = null, stale = 0, t = 0;
    let flown = 0, awp = 1, final = false, alt = P.y, vy = 0, on = 0, off = 0, mark = null, parkT = 0;
    const H = from.runway.len / 2, conn = nearestConn(from, F.de.sign * (H - 60));
    const keep = function () { out.push(P.x, P.y, P.z, P.h, P.p, P.b, P.v, ph); };
    const lay = function (ap, pts) { route = pts.map(function (q) { return ap.toWorld(q[0], q[1]); }); wp = 0; best = null; stale = 0; };
    const steer = function (tx, tz, rate) { const dh = wrap(headingTo(P.x, P.z, tx, tz) - P.h), s = Math.max(-rate * DT, Math.min(rate * DT, dh)); P.h += s; return { dh: dh, rate: s / DT }; };
    const go = function (s) { const f = fwd(P.h); P.x += f.x * P.v * DT * (s || 1); P.z += f.z * P.v * DT * (s || 1); };
    const acc = function (v, a) { P.v = P.v < v ? Math.min(v, P.v + a * DT) : Math.max(v, P.v - a * DT); };
    const nose = !gf || gf.nose === "in";
    if (air) ph = PH.air;
    if (!nose) { ph = PH.out; lay(from, [[gf.lx, from.taxiZ], [conn, from.taxiZ], [conn, 0], [F.de.sign * (H - 25), 0]]); }
    let until = clockMs() + 2;
    for (let i = 0; i < 40000; i++) {
      if (!air && i % 128 === 127 && clockMs() >= until) { yield; until = clockMs() + 2; }
      if (i % KEEP === 0) keep(); if (air && i % 200 === 199) yield;
      if (ph === PH.push) {
        // A NOSE-IN STAND IS LEFT BACKWARDS, onto the taxiway, and swung the way it will go
        const l = from.toLocal(P.x, P.z), left = l.lz - from.taxiZ;
        if (left > 0.4) { acc(Math.min(2.4, 0.35 + left * 0.16), 0.5); go(-1); }
        else {
          P.v = 0; const want = from.dirWorld(conn >= gf.lx ? 0 : Math.PI), dh = wrap(want - P.h);
          P.h += Math.max(-0.2 * DT, Math.min(0.2 * DT, dh));
          if (Math.abs(dh) < 0.02) { P.h = want; ph = PH.out; lay(from, [[conn, from.taxiZ], [conn, 0], [F.de.sign * (H - 25), 0]]); }
        }
      } else if (ph === PH.out || ph === PH.in) {
        const w = route[wp];
        if (!w) { if (ph === PH.out) { ph = PH.lineup; } else if (!gt) { P.v = 0; keep(); break; } else { ph = PH.park; mark = { x: P.x, z: P.z, h: P.h }; parkT = 0; } continue; }
        const d = dist(P.x, P.z, w.x, w.z), last = wp === route.length - 1, q = steer(w.x, w.z, N.turn);
        acc(Math.max(1.6, N.taxi * (1 - Math.min(0.72, Math.abs(q.dh) * 0.55)) * (last ? Math.min(1, d / 18) : 1)), N.taxiAcc); go();
        // (a corner is made when it is within the turn he can make, or when he stops getting nearer: nobody circles a crossing)
        if (best == null || d < best - 0.5) { best = d; stale = 0; } else stale += DT;
        if (d < (last ? 2.2 : 20) || stale > 10) { wp++; best = null; stale = 0; }
      } else if (ph === PH.lineup) {
        const dh = wrap(F.de.dir - P.h); P.h += Math.max(-N.turn * DT, Math.min(N.turn * DT, dh)); acc(1.2, N.taxiAcc); go();
        if (Math.abs(dh) < 0.02) { P.h = F.de.dir; ph = PH.roll; }
      } else if (ph === PH.roll) {
        const w = from.toWorld(-F.de.sign * (H - 20), 0); acc(N.vClimb, N.rollAcc); steer(w.x, w.z, 0.25); go();
        if (P.v >= N.vr) { ph = PH.air; off = t; }
      } else if (ph === PH.air) {
        const W = F.wps, omega = G * Math.tan(N.bank * DEG) / Math.max(40, P.v); let q;
        if (!final) {
          // a corner of the way is passed when he is abeam of it, the turn begun in time
          const a = W[awp - 1], b = W[awp], c = W[awp + 1], lx = b.x - a.x, lz = b.z - a.z, ll = Math.hypot(lx, lz) || 1, along = ((P.x - b.x) * lx + (P.z - b.z) * lz) / ll;
          let lead = 0;
          if (c) { const ox = c.x - b.x, oz = c.z - b.z, ol = Math.hypot(ox, oz) || 1, turn = Math.acos(Math.max(-1, Math.min(1, (lx * ox + lz * oz) / (ll * ol)))); lead = Math.min(P.v / omega * Math.tan(Math.min(turn, 2.4) / 2), 0.45 * Math.min(ll, ol)); }
          if (along >= -lead) { awp++; if (awp > F.iIF) final = true; }
        }
        const ad = F.ad, along = (P.x - F.TD.x) * ad.x + (P.z - F.TD.z) * ad.z;
        if (final) { const ahead = Math.max(0, Math.min(-along, Math.max(N.vApp * 9, P.v * N.ahead))); q = steer(F.TD.x + ad.x * (along + ahead), F.TD.z + ad.z * (along + ahead), omega * 1.5); }
        else q = steer(W[awp].x, W[awp].z, omega);
        const rem = final ? Math.max(0, -along) : Math.hypot(W[awp].x - P.x, W[awp].z - P.z) + F.cum[awp];
        // the speed and the height are closed forms of the way flown and the way left: he crosses the threshold as he should
        const dep = Math.min(N.vCruise, N.vClimb + flown * 0.012);
        const arr = rem <= F.fafD ? N.vApp + (N.vFaf - N.vApp) * clamp01((rem - 400) / Math.max(1, F.fafD - 400)) : rem <= F.fafD + N.ifLeg ? N.vFaf + (N.vTerm - N.vFaf) * clamp01((rem - F.fafD) / N.ifLeg) : Math.min(N.vCruise, N.vTerm + (rem - F.fafD - N.ifLeg) * 0.004);
        const v = Math.min(dep, arr); acc(v, P.v > v ? (rem < F.fafD ? 1.2 : 0.9) : 1.5); go(); flown += P.v * DT;
        // (turned off his way he cuts a corner of it, and there may be a mountain in that: he looks where he is going)
        if (air && N.ground && i % 10 === 0) { hill = 0; const f = fwd(P.h); if (rem > F.fafD) for (let k = 0; k < 9; k++) hill = Math.max(hill, N.ground(P.x + f.x * k * 170, P.z + f.z * k * 170, k * 90) + 85 - k * 38); }
        const was = alt; alt += (Math.max(hill, profAlt(F, flown, rem)) - alt) * Math.min(1, DT * (final && alt - F.arrY < 25 ? 3.6 : 1.4)); P.y = alt; vy = (alt - was) / DT;
        P.p += (Math.max(-MAX_PITCH, Math.min(MAX_PITCH, Math.atan2(vy, P.v))) - P.p) * Math.min(1, DT * 2);
        P.b += (Math.max(-N.bank * DEG, Math.min(N.bank * DEG, Math.atan(q.rate * P.v / G))) - P.b) * Math.min(1, DT * 1.4);
        if (final && ((alt - F.arrY < 0.35 && rem < 90) || along >= 0)) { P.y = F.arrY; ph = PH.rollout; on = t; F.miss = Math.abs(to.toLocal(P.x, P.z).lz); }
      } else if (ph === PH.rollout) {
        P.p *= 1 - DT * 2; P.b *= 1 - DT * 3;
        const l = to.toLocal(P.x, P.z), s = -F.ae.sign, HT = to.runway.len / 2, left = Math.max(20, HT - s * l.lx - 25), w = to.toWorld(s * (HT - 20), 0);
        acc(N.taxi, Math.max(N.brake, (P.v * P.v - N.taxi * N.taxi) / (2 * left))); steer(w.x, w.z, 0.2); go();
        if (P.v <= N.taxi + 0.1) { P.p = P.b = 0; const l2 = to.toLocal(P.x, P.z), c = nearestConn(to, l2.lx, s); ph = PH.in; const m = nearestConn(to, 0); lay(to, gt ? [[c, 0], [c, to.taxiZ], [gt.lx, to.taxiZ], [gt.lx, gt.lz]] : [[c, 0], [c, to.taxiZ], [m, to.taxiZ], [m, to.taxiZ * 0.55]]); }
      } else {
        // onto the mark exactly: the next leg begins there
        parkT += DT; P.v = 0; const k = Math.min(1, parkT / 3), e = k * k * (3 - 2 * k);
        P.x = mark.x + (gt.x - mark.x) * e; P.z = mark.z + (gt.z - mark.z) * e; P.h = mark.h + wrap(gt.worldHeading - mark.h) * e; P.y = to.y || 0;
        if (k >= 1) { t += DT; keep(); break; }
      }
      t += DT;
    }
    return { from: from, to: to, gf: gf, gt: gt, plan: F, n: out.length / 8, a: new Float32Array(out), dur: (out.length / 8 - 1) / FPS, off: off, on: on, flown: flown };
  }

  /* ==============================================================
     THE LINES. A line's round: stand, leg, stand, leg ... All rounds are made as long as the longest one.
     ============================================================== */
  let LINES = [], PERIOD = 0, ready = false;
  const _p = { x: 0, y: 0, z: 0, h: 0, p: 0, b: 0, v: 0, ph: 0, leg: 0, t: 0, left: 0 };
  function mod(a, b) { return ((a % b) + b) % b; }
  function onFilm(f, t, o) {
    const u = Math.max(0, Math.min(f.n - 1, t * FPS)), i = Math.min(f.n - 2, Math.floor(u)), k = u - i, a = f.a, p = i * 8, q = p + 8;
    o.x = a[p] + (a[q] - a[p]) * k; o.y = a[p + 1] + (a[q + 1] - a[p + 1]) * k; o.z = a[p + 2] + (a[q + 2] - a[p + 2]) * k;
    o.h = a[p + 3] + wrap(a[q + 3] - a[p + 3]) * k; o.p = a[p + 4] + (a[q + 4] - a[p + 4]) * k; o.b = a[p + 5] + (a[q + 5] - a[p + 5]) * k; o.v = a[p + 6] + (a[q + 6] - a[p + 6]) * k; o.ph = a[p + 7];
    return o;
  }
  // where this line's aeroplane is at T: at its stand (ph 0; t since it stopped, left till it goes) or so far into a leg
  function poseAt(L, T, o) {
    o = o || _p; const u = mod(T - L.phase, PERIOD); let k = 0; while (k + 1 < L.legs.length && u >= L.legs[k + 1].at) k++;
    const g = L.legs[k], s = u - g.at; o.leg = k;
    if (s < g.stand) { const q = g.film.gf; o.x = q.x; o.y = g.film.from.y || 0; o.z = q.z; o.h = q.worldHeading; o.p = o.b = o.v = 0; o.ph = PH.stand; o.t = s; o.left = g.stand - s; return o; }
    onFilm(g.film, s - g.stand, o); o.t = s - g.stand; o.left = g.film.dur - o.t; return o;
  }
  // when leg k of this line next leaves its stand, from T on
  function nextGo(L, k, T) { const g = L.legs[k], u = mod(T - L.phase, PERIOD), go = g.at + g.stand; return T + mod(go - u, PERIOD); }

  const films = new Map();
  function filmOf(a, b, ga, gb) { const key = [a.id, ga.id, b.id, gb.id].join(">"); let f = films.get(key); if (f === undefined) { f = film(a, b, ga, gb); films.set(key, f); } return f; }
  // the way there, and the legs, one at a time: half a second of a phone's work in pieces
  function* filmSteps(defs) {
    for (const d of defs) for (let k = 0; k < d.loop.length; k++) {
      const m = (k + 1) % d.loop.length, a = apOf(d.loop[k]), b = apOf(d.loop[m]);
      if (!a || !b || a === b || !a.gates.length || !b.gates.length) continue;
      const path = a.id + ">" + b.id;
      if (!plans.has(path)) {
        plans.set(path, yield* planFlight({ at: a, to: b }));
        yield;
      }
      const ga = gateOf(a, d.stands[k]), gb = gateOf(b, d.stands[m]);
      const key = [a.id, ga.id, b.id, gb.id].join(">");
      if (!films.has(key)) {
        films.set(key, yield* filmParts(a, b, ga, gb));
        yield;
      }
    }
  }
  function gateOf(ap, k) { return ap.gates[k % ap.gates.length]; }
  function lineUp(defs, period) {
    const L = [];
    defs.forEach(function (d, i) {
      const aps = d.loop.map(apOf); if (aps.some(function (a) { return !a || !a.gates.length; })) return;
      const legs = aps.map(function (a, k) { const m = (k + 1) % aps.length; return { film: filmOf(a, aps[m], gateOf(a, d.stands[k]), gateOf(aps[m], d.stands[m])), at: 0, stand: N.stand }; });
      if (legs.some(function (g) { return !g.film; })) return;
      L.push({ i: i, id: d.id || "line" + i, livery: d.livery, type: d.type || "narrowbody", phase: d.phase || 0, legs: legs, rec: null, on: false, out: 0, pose: { x: 0, y: 0, z: 0, h: 0, p: 0, b: 0, v: 0, ph: 0, leg: 0, t: 0, left: 0 } });
    });
    let per = 0; for (const q of L) { q.sum = q.legs.reduce(function (s, g) { return s + g.film.dur + g.stand; }, 0); per = Math.max(per, q.sum); }
    per = Math.max(period || 0, Math.ceil(per / 10) * 10);
    for (const q of L) { const more = (per - q.sum) / q.legs.length; let at = 0; for (const g of q.legs) { g.stand += more; g.at = at; at += g.stand + g.film.dur; } }
    return { lines: L, period: per };
  }
  function flightNo(L, k) { return "FR " + (100 + (L.i + 1) * 10 + k + 1); }

  /* WHO IS IN WHOSE WAY. Two aeroplanes at one field: 47 m between them on the ground, and one at a time on a runway, from
     the moment it turns on to it until it is off; a landing one has it from its last eight hundred metres. */
  const CLOSE = 47;
  function uses(L) {                                     // second by second over the round: where on the ground, on whose runway
    const out = [], o = {}, save = L.phase; L.phase = 0;
    for (let t = 0; t < PERIOD; t += 2) {
      poseAt(L, t, o); const f = L.legs[o.leg].film, air = o.ph === PH.air, near = air && f.dur - o.t > 0 && f.on - o.t < 14 && f.on >= o.t, ap = o.ph === PH.stand || o.ph <= PH.roll || air && o.t - f.off < 8 ? f.from : f.to;
      if (air && !near && !(o.t - f.off < 8)) { out.push(null); continue; }
      const l = ap.toLocal(o.x, o.z); out.push({ ap: ap.id, x: o.x, z: o.z, air: air, rwy: air || Math.abs(l.lz) < 40, still: o.ph === PH.stand });
    }
    L.phase = save; return out;
  }
  function clash(A, B, shift) {                          // (shift: how much later B is, in steps of two seconds)
    let n = 0; const M = A.length;
    for (let i = 0; i < M; i++) { const a = A[i], b = B[((i - shift) % M + M) % M]; if (!a || !b || a.ap !== b.ap) continue; if (a.rwy && b.rwy) { n += 1; continue; } if (a.air || b.air || a.still && b.still && a.x !== b.x) continue; if (Math.abs(a.x - b.x) < CLOSE && Math.hypot(a.x - b.x, a.z - b.z) < CLOSE) n += 1; }
    return n;
  }
  // one line after another gets the hour at which it is in nobody's way, spread over the round
  function solve() { return drained(solveSteps()); }
  function* solveSteps() {
    const U = LINES.map(uses), M = U.length ? U[0].length : 0, shifts = []; let bad = 0;
    for (let i = 0; i < LINES.length; i++) {
      const L = LINES[i]; let best = 0, bc = Infinity;
      for (let s = 0; s < M; s += 2) { if (s % 48 === 46) yield; let c = 0; for (let j = 0; j < i && c < bc; j++) c += clash(U[j], U[i], s - shifts[j]) * 100; const want = i / LINES.length * M, off = Math.abs(mod(s - want + M / 2, M) - M / 2); c += off * 0.02; if (c < bc) { bc = c; best = s; } }
      shifts.push(best); L.phase = best * 2; bad += Math.floor(bc / 100); yield;
    }
    return { phases: LINES.map(function (L) { return L.phase; }), period: PERIOD, clashes: bad };
  }

  /* WHERE THERE IS A FIELD IT IS KNOWN, raised or not. A phone raises an airport when somebody comes near it, so there was one or
     none on the list, nowhere to fly, and an empty hall under a black board (Halloran on a phone, 2026-12-24). Frontier has its own list. */
  function known() { if (CBZ.FRONTIER || CBZ.frontier && CBZ.frontier.on || !CBZ.airfieldRecord) return; for (const q of CBZ.airportPlans || []) if (q.spec && !apOf(q.id)) CBZ.airfieldRecord(q.spec); }
  function* bootSteps() {
    for (const L of LINES) dropBody(L);
    LINES = []; ready = false; films.clear(); plans.clear(); ticket = null; CBZ.airlineTicket = null; far = null; T = null;
    if (CFG.AIRLINE_V1 === false || !CBZ.airports || CBZ.airports.length < 2) return;
    N = Object.assign({}, REAL, CBZ.airlineNet || {}); if (N.ahead == null) N.ahead = 22;
    let defs = N.lines;
    if (!defs) {
      // two fields and nobody has said more (Gang City): there and back, three from the one and three from the other
      const A = CBZ.airports.slice().sort(function (a, b) { return (b.hub ? 1 : 0) - (a.hub ? 1 : 0); });
defs = [0, 1, 2, 3, 4, 5].map(function (i) { return { loop: i % 2 ? [A[1].id, A[0].id] : [A[0].id, A[1].id], stands: i < 3 ? [i, i] : [i - 3, (i - 2) % 3], livery: [0x2d5fb0, 0xb33636, 0x1f7a4d, 0xc78a1f][i % 4] }; });
    }
    if (N.ground && CBZ.frontier?.layoutSteps) yield* CBZ.frontier.layoutSteps();
    yield* filmSteps(defs);
    const R = lineUp(defs, N.period); LINES = R.lines; PERIOD = R.period; if (!LINES.length) return;
    if (defs.some(function (d) { return d.phase == null; }) || N.period && N.period !== PERIOD) yield* solveSteps();
    ready = true;
  }
  function boot() { const it = bootSteps(); while (!it.next().done); }
  CBZ.airlineReset = boot;

  /* ==============================================================
     THE HOUR. The timetable goes by the world's clock. It runs evenly while somebody looks, and is put on after a sleep;
     with him in the air nothing is put on: the clock he lands by is the one he took off by.
     ============================================================== */
  let T = null, skew = 0;
  function sph() { return (CBZ.dayCycleSeconds ? +CBZ.dayCycleSeconds() || 2880 : 2880) / 24; }
  function world() { const h = CBZ.citySunHour ? CBZ.citySunHour() : CBZ.cityHour ? CBZ.cityHour() : 12, d = CBZ.dayCount ? CBZ.dayCount() | 0 : 0; return (d * 24 + (h + 18) % 24) * sph(); }
  function clock(t) { return CBZ.clock ? CBZ.clock.textAt(t / sph() + 6) : ""; }       // the one clock (core/daynight.js): a flight at 3:20 PM goes when the watch says so
  function tickClock(dt, aboard) {
    const w = world(); if (T == null) { T = w; skew = 0; return; }
    T += dt; const d = w + skew - T;
    if (Math.abs(d) > 30) { if (aboard) skew -= d; else T += d; } else T += Math.max(-0.04 * dt, Math.min(0.04 * dt, d));
  }

  /* ==============================================================
     THE BODY: near enough to be looked at, it is the real aeroplane
     ============================================================== */
  let ticket = null, far = null, rideL = null, missing = null;
  const phone = function () { return CBZ.deviceClass === "phone"; };
  function reach() { const S = CBZ.sight ? CBZ.sight() : null; return phone() ? 430 : Math.min(900, (S && S.detail) || 900); }
  let making = null;
  function body(L) {
    if (L.rec) { if (!L.on) { CBZ.airportKit.unstow(L.rec); L.on = true; if (CBZ.airsideCraft) CBZ.airsideCraft(L.rec.group); } return; }
    const K = CBZ.airportKit, AF = CBZ.airframes; if (!K || !K.airliner || making) return;
    const put = function () {
      making = null; if (!ready || LINES.indexOf(L) < 0 || L.rec) return; const p = L.pose, D = CBZ.airfieldParts && CBZ.airfieldParts.aircraftEnvelope ? CBZ.airfieldParts.aircraftEnvelope(L.type) : { span: 36, length: 38 };
      const g = K.airliner(p.x, p.z, p.h, L.livery || 0x2d5fb0, L.type);
      // (people in it, but not a hundred bodies on one apron: the rest get on and off here)
      let n = phone() ? 9 : 18; for (const s of g.userData.cabin && g.userData.cabin.seats || []) if (s.reservedForNpc && s.kind === "aircraft-seat" && --n < 0) s.reservedForNpc = false;
      K.boardable(g, p.x, p.z, p.h, D.span * 0.6, D.length * 0.6, "Airliner");
      g.rotation.order = "YXZ"; L.rec = K.record(g); L.rec._line = L; L.on = true; if (CBZ.airsideCraft) CBZ.airsideCraft(g); set(L, 0);
    };
    // (the first of its kind is a tenth of a second of work: a piece a frame)
    if (AF && AF.templateSteps && CBZ.farStand && !CBZ.cardUp && CBZ.game.state === "playing") { making = L; CBZ.farStand.later((function* () { try { yield* AF.templateSteps(L.type); yield; put(); } finally { if (making === L) making = null; } })()); }
    else put();
  }
  /* THE ONE HE IS GOING TO FLY IN IS FULL OF PEOPLE: a third of what he sees from the door and more, thinner towards the tail. Before he is
     in it (they take their seats one a frame, entities/npclife.js), and only this one: a whole cabin on every stand is a hundred bodies. */
  const FULL = phone() ? 28 : CBZ.isMobileDevice ? 38 : 54;
  function fill(L) {
    const rec = L.rec, P = CBZ.player, c = rec.group.userData.cabin, h = c && c.passengerCabin; if (L.full === rec || L.pose.ph !== PH.stand || !h || !P || !P.pos) return;
    const d = Math.hypot(P.pos.x - L.pose.x, P.pos.z - L.pose.z); if (d > (ticket && ticket.line === L ? 150 : 34)) return; L.full = rec;
    const on = h.passengerSeats, S = c.seats.filter(function (s) { return s.kind === "aircraft-seat"; }); let n = FULL; for (const s of S) if (s.occupant || on.indexOf(s) >= 0) n--;
    const rows = Math.max(1, c.rows || 1), at = function (s) { return s.row / rows + 0.9 * (CBZ.hash01 ? CBZ.hash01(s.x * 7.1 + L.pose.leg, s.z * 11.7, 0x5ea8) : 0.5); };
    for (const s of S.filter(function (s) { return !s.occupant && on.indexOf(s) < 0; }).sort(function (a, b) { return at(a) - at(b); })) { if (--n < 0) break; s.reservedForNpc = true; on.push(s); }
  }
  function stow(L) { if (L.rec && L.on) { leave(L); unhitch(L); CBZ.airportKit.stow(L.rec); L.on = false; } }
  // the film it is on now, and where on it: the timetable's, or its own since somebody took it over
  function filmNow(L) { return L.own ? L.own.film : L.legs[L.pose.leg].film; }
  function place(L) {
    const o = L.own, p = L.pose; if (!o) return poseAt(L, T, p); const f = o.film, s = T - o.t0;
    if (o.hold) { p.x = f.gf.x; p.y = f.from.y || 0; p.z = f.gf.z; p.h = f.gf.worldHeading; p.p = p.b = p.v = 0; p.ph = PH.stand; p.t = 60; p.left = 1e6; return p; }
    onFilm(f, s, p); p.t = Math.min(s, f.dur); p.left = f.dur - s; if (s >= f.dur) { p.ph = PH.halt; p.v = 0; p.t = s - f.dur; o.done = true; } return p;
  }
  /* SOMEBODY ELSE SAYS WHERE IT GOES. hold: it stays at its stand. to: there, now if it flies, when it is up if it rolls. */
  function turns(L) {
    const q = L.turn; if (!q) return; if (!q.film) { let n; do { n = q.it.next(); } while (!n.done && T >= q.at); if (n.done) q.film = n.value || { bad: true }; }
    if (q.film && T >= q.at) { L.turn = null; if (!q.film.bad) L.own = { film: q.film, t0: q.at }; }
  }
  function hold(L) { if (!L.own && L.pose.ph === PH.stand) L.own = { film: L.legs[L.pose.leg].film, hold: true, t0: T }; L.held = true; }
  function divert(L, to) {
    const p = L.pose, f = filmNow(L); L.held = true; L.want = null; L.goal = to;
    if (p.ph === PH.air) {
      if (f.on - p.t < 25 && f.to !== to) return "down";
      // (he works out the way for where he will be in three seconds, a piece a frame, and then turns)
      const at = T + 3, o = {}; if (L.own) onFilm(f, at - L.own.t0, o); else poseAt(L, at, o); o.v = Math.max(60, o.v);
      L.turn = { at: at, it: filmParts(f.from, to, null, null, o), film: null }; return "turn";
    }
    if (p.ph === PH.stand) { const n = film(f.from, to, f.gf, null); if (!n) return null; L.own = { film: n, t0: T }; return "go"; }
    if (p.ph < PH.air) { L.want = to; return "up"; } return "down";
  }
  function dropBody(L) { if (L.rec) { const g = L.rec.group; stow(L); if (CBZ.airframes && CBZ.airframes.dispose) try { CBZ.airframes.dispose(g); } catch (e) {} } L.rec = null; L.on = false; }
  function leave(L) { const g = L.stoodAt; if (g && g.occupant === L.rec) g.occupant = null; L.stoodAt = null; }

  // THE TUG (city/airside.js's), on the nose gear for the length of the push. It stands there before (put there unseen), and
  // afterwards it drives back to the stand and is gone once nobody looks
  const BACK = [];
  function hitch(L) {
    const d = L.rec.aircraftDims, m = (d && d.length ? d.length * 0.5 : 19) + 2.2, f = fwd(L.pose.h), x = L.pose.x + f.x * m, z = L.pose.z + f.z * m;
    if (!L.tug) {
      const B = CBZ.airsideBodies; if (!B || !B.tug || !L.rec.group.parent || L.noTug > T) return;
      if (CBZ.unseen && !CBZ.unseen({ x: x, y: L.pose.y, z: z, r: 2.5, h: 2 })) { L.noTug = T + 0.5; return; }
      try { const r = B.tug(0xe8c020); r.grp.userData.dynamic = true; L.rec.group.parent.add(r.grp); L.tug = r.grp; } catch (e) { return; }
      L.tug.userData.home = { x: x, z: z };
    }
    L.tug.position.set(x, L.pose.y, z); L.tug.rotation.y = Math.atan2(-f.x, -f.z);
  }
  function unhitch(L) { const t = L.tug; if (!t) return; L.tug = null; BACK.push({ g: t, v: 0, n: 0 }); }
  function tugsBack(dt) {
    for (let i = BACK.length - 1; i >= 0; i--) {
      const q = BACK[i], t = q.g, h = t.userData.home, dx = h.x - t.position.x, dz = h.z - t.position.z, d = Math.hypot(dx, dz);
      if (!t.parent || !CBZ.unseenAge || CBZ.unseenAge(q, t)) { BACK.splice(i, 1); if (t.parent) t.parent.remove(t); t.traverse(function (o) { if (o.geometry && !o.geometry._shared) o.geometry.dispose(); }); continue; }
      if (d < 0.6) continue; const e = Math.atan2(dx, dz) - t.rotation.y, a = Math.atan2(Math.sin(e), Math.cos(e));
      q.v += (Math.min(5, d * 0.8) * (Math.abs(a) > 1 ? 0.35 : 1) - q.v) * Math.min(1, dt * 1.2); t.rotation.y += Math.max(-1, Math.min(1, a * 2)) * Math.min(1, q.v / 2) * dt;
      t.position.x += Math.sin(t.rotation.y) * q.v * dt; t.position.z += Math.cos(t.rotation.y) * q.v * dt;
    }
  }

  // the hull where the film has it, and its gear, flaps, lights and doors as they are at that point of a flight
  function set(L, dt) {
    const rec = L.rec, g = rec.group, p = L.pose, bx = g.position.x, by = g.position.y, bz = g.position.z;
    g.position.set(p.x, p.y, p.z); g.rotation.set(p.b, p.h, p.p); rec.heading = p.h; rec._underway = p.ph !== PH.halt && (p.ph !== PH.stand || p.left < 3);
    const f = filmNow(L), alt = p.y - (p.t < f.dur / 2 ? f.from.y || 0 : f.to.y || 0);
    if (p.ph === PH.stand) {
      const q = f.gf; if (L.stoodAt !== q) { leave(L); L.stoodAt = q; if (!q.occupant || !q.occupant.group) q.occupant = rec; }
      const open = p.t > ALIGHT && p.left > DOORS - 4; if (L.door !== open) { L.door = open; if (CBZ.cityAircraftDoorSet) CBZ.cityAircraftDoorSet(rec, open); }
      L.stair = Math.max(0, Math.min(1, (L.stair || 0) + (open ? dt / 2.4 : -dt / 2)));
    } else if (p.ph === PH.halt) { const open = p.t > 3; if (L.door !== open) { L.door = open; if (CBZ.cityAircraftDoorSet) CBZ.cityAircraftDoorSet(rec, open); } L.stair = Math.max(0, Math.min(1, (L.stair || 0) + (open ? dt / 2.4 : 0))); leave(L); }
    else { if (L.door !== null) { L.door = null; if (CBZ.cityAircraftDoorSet) CBZ.cityAircraftDoorSet(rec, false); } L.stair = 0; leave(L); }
    if (CBZ.aircraftStair && !(L.stoodAt && L.stoodAt.stand && L.stoodAt.stand.bridge) && L.stairs !== L.stair) { L.stairs = L.stair; CBZ.aircraftStair(rec, L.stair); }
    if (p.ph === PH.push || p.ph === PH.stand && p.left < 60) hitch(L); else unhitch(L);
    if (CBZ.airframes && CBZ.airframes.rig(g)) {
      const a = L.afs || (L.afs = { gear: 1, running: false, power: 0, lights: "nav", flap: 0 }), air = p.ph === PH.air, up = p.p > 0.01, on = air || p.ph === PH.roll || p.ph === PH.lineup || p.ph === PH.rollout;
      a.running = p.ph !== PH.stand && p.ph < PH.park; a.power = p.ph === PH.roll ? 1 : air ? (up ? 0.9 : 0.45) : a.running ? 0.12 : 0;
      a.gear = !air ? 1 : alt < 45 || !up && f.on - p.t < 45 ? 1 : 0; a.flap = p.ph === PH.roll || p.ph === PH.lineup || p.ph === PH.rollout || air && !up && alt < 260 ? 0.6 : air && up && alt < 110 ? 0.35 : 0;
      a.lights = on ? "on" : "nav"; a.landing = on && alt < 300; a.ail = Math.max(-1, Math.min(1, p.b * 1.5));
      CBZ.airframes.animate(g, a, dt);
    }
    if (dt && CBZ.cabinRider && CBZ.cabinRider(rec)) CBZ.cabinCarry(rec, p.x - bx, p.y - by, p.z - bz);
  }

  /* ==============================================================
     IT IS SHOT, OR STOLEN
     ============================================================== */
  function airDims(s) {
    if (s._dims) return s._dims;
    const d = (s.rec && s.rec.aircraftDims) || (s.grp.userData && s.grp.userData.aircraftDims) || null;
    s._dims = {
      length: Math.max(8, (d && d.length) || 38), span: Math.max(6, (d && d.span) || 34),
      height: Math.max(3, (d && d.height) || 12), fuselage: Math.max(2, (d && d.fuselage) || 4),
    };
    return s._dims;
  }
  function groundY(x, z) {
    let gy = CBZ.airspace && CBZ.airspace.terrainAt ? CBZ.airspace.terrainAt(x, z) : 0;
    if (N.ground) gy = Math.max(gy, N.ground(x, z, 0));
    if (CBZ.floorAt) { const f = +CBZ.floorAt(x, z); if (isFinite(f) && f > gy) gy = f; }
    return gy;
  }
  const _sa = { x: 0, y: 0, z: 0 }, _sb = { x: 0, y: 0, z: 0 };

  // no lift and nobody flying: down, with what way it had, till it meets something
  const FALL = [], _tv = window.THREE ? new window.THREE.Vector3() : null;
  function fall(s, dt) {
    // (the line's order turns the nose about a banked axis: past ninety degrees of bank it pointed up while she fell)
    if (s.grp.rotation.order !== "YZX") { s.grp.rotation.reorder("YZX"); s.pitch = s.grp.rotation.z; s.bank = s.grp.rotation.x; }
    const P = s.grp.position, bx = P.x, by = P.y, bz = P.z, f = fwd(s.grp.rotation.y); s.t += dt; const one = s.side || 0; if (!one) s.vy -= G * 0.85 * dt; s.spd = Math.max(30, s.spd - (one ? 1.2 + 2.6 * Math.abs(Math.sin(s.bank)) : 2.5) * dt);
    P.x += f.x * s.spd * dt; P.z += f.z * s.spd * dt; P.y += s.vy * dt; if (!one) { s.pitch = Math.max(-1.1, s.pitch - dt * 0.3); s.bank += s.roll * dt; }
    else {
      /* ONE WING LEFT. All its lift is on one side: she goes over towards the other at once, a turn in five seconds; what lift there
         is points sideways and then down, so she falls away and round (the spiral), and the nose goes after the way she falls.
         Three to four seconds of that and the tail does not hold. */
      s.roll += (one * 1.3 - s.roll) * Math.min(1, dt / 0.8); s.bank += s.roll * dt; const L = 0.52 * Math.min(1.25, s.spd / 95); s.vy -= G * (1 - L * Math.cos(s.bank)) * dt; if (s.vy < -95) s.vy = -95; s.grp.rotation.y -= Math.sin(s.bank) * G * L / s.spd * dt;
      const to = Math.max(-1.25, Math.atan2(s.vy, s.spd) - 0.14); s.pitch += (to - s.pitch) * Math.min(1, dt * (s.torn ? 0.6 : 1.3)); if (s.torn) s.pitch -= 0.5 * dt * Math.sin(s.t * 1.7);
      if (!s.torn && s.t > s.breaks && P.y > 45 && CBZ.airBreak) { s.torn = true; s.roll *= 0.6; try { CBZ.airBreak.shed(s.grp, "tail", { x: f.x * s.spd, y: s.vy, z: f.z * s.spd }); } catch (e) {} }
    } s.grp.rotation.z = s.pitch; s.grp.rotation.x = s.bank;
    if (CBZ.airFire && CBZ.airFire.ahead) { const d = airDims(s); CBZ.airFire.ahead(s, P, f.x * s.spd, s.vy, f.z * s.spd, d.span, d.fuselage, dt); }
    // out of the torn root: fire and black smoke, and what is left of the fuel beside it, all the way down
    if (s.smoke < 1e8 && CBZ.airWound && CBZ.airWound.trail) { const w = airDims(s).span, z = -(one ? -one : 1) * w * 0.17; s.grp.updateMatrixWorld(); _tv.set(-1.5, 0.2, z).applyMatrix4(s.grp.matrixWorld); try { CBZ.airWound.trail(s.wd || (s.wd = {}), _tv.x, _tv.y, _tv.z, 0.9, dt, 1); if (s.torn) { const L = airDims(s).length; _tv.set(-L * 0.24, 0.3, 0).applyMatrix4(s.grp.matrixWorld); CBZ.airWound.trail(s.wt || (s.wt = {}), _tv.x, _tv.y, _tv.z, 0.8, dt, 0.75); } if (CBZ.airFire && (s.bits = (s.bits || 0) - dt) <= 0 && s.t < 12) { s.bits = 0.12 + (s.t < 1.5 ? 0 : s.torn ? 0.12 : 0.3); CBZ.airFire.loose({ x: _tv.x, y: _tv.y, z: _tv.z, vx: f.x * s.spd * 0.5, vy: s.vy * 0.5, vz: f.z * s.spd * 0.5, n: 3, spread: 1, what: "cabin" }); } if (s.t < 7) { _tv.set(-2, 0, z * 1.5).applyMatrix4(s.grp.matrixWorld); CBZ.airWound.fuel(s.wf || (s.wf = {}), _tv.x, _tv.y, _tv.z); } else if (s.wf) { CBZ.airWound.close(s.wf); s.wf = null; } } catch (e) {} }
    if (CBZ.cabinRider && CBZ.cabinRider(s.rec)) { s.playerAboard = true; CBZ.cabinCarry(s.rec, P.x - bx, P.y - by, P.z - bz); }
    const AS = CBZ.airspace; if (AS && AS.sweepAirframe) { const d = airDims(s), c = d.height * 0.35; _sa.x = bx; _sa.y = by + c; _sa.z = bz; _sb.x = P.x; _sb.y = P.y + c; _sb.z = P.z; let h = null; try { h = AS.sweepAirframe(_sa, _sb, d); } catch (e) { h = null; } if (h) { crash(s, h); return true; } }
    const gy = groundY(P.x, P.z); if (P.y < gy + 0.2 || s.t > 90) { crash(s, { x: P.x, y: gy, z: P.z, building: false }); return true; } return false;
  }
  function crash(s, hit) {
    if (s.crashed) return;
    const rec = s.rec, grp = s.grp;
    const f = fwd(grp.rotation.y);
    // a falling airliner was shot down, and the only thing in the city that
    // shoots airliners down is the player
    const byPlayer = !!s.shotBy;
    s.crashed = true;
    if (s.playerAboard) CBZ.killReplay?.airImpact(rec, hit);
    if (s.playerAboard && CBZ.cityHurtPlayer) { try { CBZ.cityHurtPlayer(9999, hit.x, hit.z, "plane crash", false, null, false); } catch (e) {} }
    const cab = grp.userData && grp.userData.cabin && grp.userData.cabin.passengerCabin;
    if (cab && cab.state !== "destroyed") {
      cab.state = "destroyed"; cab.active = false;
      if (CBZ.citySpillCabin) { try { CBZ.citySpillCabin(cab, hit.x, hit.z, byPlayer); } catch (e) {} }
    }
    rec.destroyed = true; rec.hot = false; rec.hijackable = false; rec.hp = 0;
    if (grp.userData) { grp.userData.destroyed = true; grp.userData.hijackable = false; grp.userData.craft = null; }
    if (CBZ.cityAircraftStrike) {
      try {
        CBZ.cityAircraftStrike(rec, hit, { group: grp, cls: "airliner", dims: airDims(s),
          vx: f.x * s.spd, vy: s.vy || 0, vz: f.z * s.spd, byPlayer: byPlayer });
      } catch (e) {}
    } else if (CBZ.cityAirstrikeExplosion) {
      try { CBZ.cityAirstrikeExplosion(hit.x, hit.z, { power: 3.2, radius: 18, y: hit.y, byPlayer: byPlayer }); } catch (e) {}
    }
    if (CBZ.cityFlavor) { try { CBZ.cityFlavor(hit.building ? "An airliner has flown into a building!" : "An airliner has crashed!", "#ff8b6b"); } catch (e) {} }
    // INTO A BUILDING the hull does not survive as a hull: the deformation
    // above sheared its sections off as debris carrying its momentum, and the
    // rest of it is inside the building. On the ground the wreck stays where
    // it came down (the impact cartwheels it).
    if (hit.building) { if (grp.parent) grp.parent.remove(grp); }
    else { grp.position.y = hit.y; }
    lose(s, "crashed");
  }


  // the airline has lost this aeroplane; the hull is somebody else's now. In a day it has another.
  function lose(s, why) {
    const L = s.line || s; if (!L.rec) return; leave(L); unhitch(L); L.rec._line = null; L.rec._fromLine = L.id; L.rec._underway = false; L.own = L.turn = null; L.held = false; L.want = null; L.rec = null; L.on = false; L.stair = L.stairs = 0; L.door = null; L.out = T + Math.max(PERIOD, 24 * sph());
    if (ticket && ticket.line === L) { note("Flight " + ticket.flight + " is cancelled. Your fare is refunded.", 4); if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(ticket.price); ticket = null; CBZ.airlineTicket = null; }
  }
  function lost(L) {
    const r = L.rec, p = L.pose; if (!r || !r.group || !r.group.parent && L.on) { if (r) lose(L, "gone"); return true; }
    if (r.destroyed) { if (p.ph === PH.air && p.y > 3 && CBZ.airBreak) { const left = (CBZ.hash01 ? CBZ.hash01(p.x, p.z, 0x5a) : 0.3) < 0.5, f = fwd(p.h), c = Math.cos(p.p) * p.v; CBZ.airBreak.shed(r.group, r._struck || (left ? "wingL" : "wingR"), { x: f.x * c, y: Math.sin(p.p) * p.v, z: f.z * c }); }
      if (p.ph === PH.air && p.y > 3) FALL.push({ line: null, rec: r, grp: r.group, t: 0, vy: Math.sin(p.p) * p.v, spd: p.v, pitch: p.p, bank: p.b, roll: r._struck === "tail" ? 0.12 : (r._struck ? r._struck === "wingL" : (CBZ.hash01 ? CBZ.hash01(p.x, p.z, 0x5a) : 0.3) < 0.5) ? -0.4 : 0.4, side: r._struck && !/wing/.test(r._struck) ? 0 : (r._struck ? r._struck === "wingL" : (CBZ.hash01 ? CBZ.hash01(p.x, p.z, 0x5a) : 0.3) < 0.5) ? -1 : 1, breaks: 3 + (CBZ.hash01 ? CBZ.hash01(p.z, p.x, 0x5b) : 0.5) * 1.6, smoke: 0, shotBy: true, phase: "falling" }); lose(L, "destroyed"); return true; }
    if (r.taken) { lose(L, "taken"); return true; }
    return false;
  }

  /* ==============================================================
     FROM AFAR: all of them in two draws (the hull, the colours), each a hand inside the real one
     ============================================================== */
  function farMake() {
    const THREE = window.THREE; if (!THREE || far) return; const A = CBZ.city && CBZ.city.arena; if (!A || !A.root) return;
    const pos = [[], []], face = function (k, q) { for (let i = 1; i + 1 < q.length; i++) pos[k].push.apply(pos[k], q[0].concat(q[i], q[i + 1])); };
    // the tube: nose at +x, eight sides; [x, radius, height of its middle]
    const S = [[18.4, .2, 3.3], [17.2, 1.1, 3.5], [14.5, 1.85, 3.85], [-8, 1.9, 3.85], [-14, 1.2, 4.5], [-18.6, .3, 5.2]], ring = function (s) { const o = []; for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; o.push([s[0], s[2] + Math.sin(a) * s[1], Math.cos(a) * s[1]]); } return o; };
    for (let i = 1; i < S.length; i++) { const a = ring(S[i - 1]), b = ring(S[i]); for (let j = 0; j < 8; j++) { const n = (j + 1) % 8; face(i === S.length - 1 ? 1 : 0, [a[j], a[n], b[n], b[j]]); } }
    // wings, tailplane and fin: thin slabs, both faces
    const slab = function (k, p, t) { const a = p.map(function (q) { return [q[0], q[1] + t, q[2]]; }), b = p.map(function (q) { return [q[0], q[1] - t, q[2]]; }); face(k, a); face(k, b.slice().reverse()); };
    for (const s of [1, -1]) { const w = [[4.5, 2.9, s * 1.5], [-3.6, 3.9, s * 17.4], [-5, 3.9, s * 17.4], [-3.6, 2.9, s * 1.5]], h = [[-14.4, 5, s * .3], [-17, 5.5, s * 6], [-18.3, 5.5, s * 6], [-17.8, 5, s * .3]]; if (s > 0) { w.reverse(); h.reverse(); } slab(0, w, .16); slab(0, h, .1);
      const e = function (x, r) { const o = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; o.push([x, 2 + Math.sin(a) * r, s * 5.7 + Math.cos(a) * r]); } return o; }, a = e(5.6, .95), b = e(1.6, .7); for (let j = 0; j < 6; j++) { const n = (j + 1) % 6; face(1, [a[j], a[n], b[n], b[j]]); } face(1, a.slice().reverse()); }
    for (const s of [1, -1]) { const f = [[-11.6, 5.4, s * .14], [-16.6, 11.4, s * .14], [-18.6, 11.4, s * .14], [-17.6, 5.4, s * .14]]; if (s < 0) f.reverse(); face(1, f); }
    const c = new THREE.Color(), n = LINES.length, geo = pos.map(function (q) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); return g; });
    const mesh = geo.map(function (g, k) { const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), n); m.name = "far airliners"; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.raycast = CBZ.noRay; m.userData.dynamic = true; m.count = 0; for (let i = 0; i < n; i++) m.setColorAt(i, c.setHex(k ? LINES[i].livery || 0x2d5fb0 : 0xe8eaec)); A.root.add(m); return m; });
    far = { mesh: mesh, m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, "YXZ"), v: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), c: c, root: A.root };
  }
  function farDraw(cam) {
    if (!far) farMake(); if (!far) return; const S = CBZ.sight ? CBZ.sight() : null, most = Math.max(1200, (S && S.horizon) || 4000) + 100; let n = 0;
    for (const L of LINES) {
      if (L.out) continue; const p = L.pose, d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z); if (d > most || L.on && d < 260) continue;
      far.e.set(p.b, p.h, p.p); far.m.compose(far.v.set(p.x, p.y, p.z), far.q.setFromEuler(far.e), far.one); far.mesh[0].setMatrixAt(n, far.m); far.mesh[1].setMatrixAt(n, far.m); far.mesh[1].setColorAt(n, far.c.setHex(L.livery || 0x2d5fb0)); n++;
    }
    for (const m of far.mesh) { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; } } if (n && far.mesh[1].instanceColor) far.mesh[1].instanceColor.needsUpdate = true;
  }

  // ---------------------------------------------------------------- every frame
  let cityRef = null, coming = null;
  CBZ.onUpdate(42.9, function (dt) {
    if (CFG.AIRLINE_V1 === false || !CBZ.game || CBZ.game.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena; if (cityRef !== A) known();
    if (!CBZ.airports || CBZ.airports.length < 2) return;
    if (cityRef !== A) { cityRef = A; coming = bootSteps(); }
    if (coming) { try { if (coming.next().done) coming = null; } catch (e) { coming = null; console.error("[airline]", e); } return; }
    if (!ready) return;
    if (dt > 0.25) dt = 0.25;                            // (a stall does not throw an aeroplane)
    if (BACK.length) tugsBack(dt);
    let ride = null; if (CBZ.cabinRider) for (const L of LINES) if (L.rec && CBZ.cabinRider(L.rec)) ride = L;
    tickClock(dt, !!ride);
    if (missing) { const L = LINES.find(function (q) { return q.id === missing; }); missing = null; if (L && !L.rec) L.out = T + Math.max(PERIOD, 24 * sph()); }
    const P = CBZ.player, cam = CBZ.camera ? CBZ.camera.position : P.pos, R = reach();
    for (const L of LINES) {
      if (L.out) { if (T < L.out) continue; poseAt(L, T, L.pose); if (Math.hypot(L.pose.x - cam.x, L.pose.z - cam.z) < R * 2 || L.pose.ph !== PH.air) continue; L.out = 0; }
      if (L.on && lost(L)) continue;
      const was = L.pose.ph, leg = L.pose.leg; turns(L); place(L); if (L.held && !L.own && L.pose.ph === PH.stand) hold(L); if (L.want && L.pose.ph === PH.air && L.pose.y - (L.legs[leg].film.from.y || 0) > 60) divert(L, L.want);
      const d = Math.hypot(L.pose.x - cam.x, L.pose.y - cam.y, L.pose.z - cam.z);
      if (L === ride || d < (L.on ? R * 1.2 : R)) body(L); else if (L.on) stow(L);
      if (L.rec && L.on) { set(L, dt); fill(L); }
      if (L === ride && !L.held) says(L, was, leg);
      // (whoever took it has gone, and nobody is near: the airline fetches it, and flies that round again tomorrow)
      if (L.held && L !== ride && d > R && (!L.own || L.own.hold || L.own.done)) { stow(L); L.own = L.turn = null; L.held = false; L.want = null; L.out = T + PERIOD; }
    }
    for (let i = FALL.length - 1; i >= 0; i--) if (fall(FALL[i], dt)) FALL.splice(i, 1);
    if (ticket && !ride && T > ticket.go) {              // it has gone without him: the seat is one in the next
      const d = CBZ.airline.departures(ticket.from).find(function (q) { return q.to === ticket.to && q.go > T + 20 && q.state !== "Cancelled"; });
      if (d) { const pr = ticket.price; ticket = CBZ.airlineTicket = Object.assign(d, { from: ticket.from, price: pr }); if (CBZ.airlinePin) CBZ.airlinePin(ticket); note("It has gone without you. Your seat is on " + d.flight + " at " + clock(d.go) + ".", 4.5); }
    }
    farDraw(cam);
  });
  function says(L, was, leg) {
    const p = L.pose, f = L.legs[p.leg].film;
    if (was === p.ph) return;
    if (p.ph === PH.push) note("Doors closed. " + f.to.name + ", " + Math.max(1, Math.round((f.on - f.off) / sph() * 60 / 10) * 10) + " minutes.", 4);
    else if (p.ph === PH.stand && was === PH.park) {
      const pass = ticket && ticket.line === L ? ticket : null;
      const r = CBZ.airTravelCheck?.(pass, "arrival");
      if (r?.alert) {
        CBZ.airportLife?.raise(f.from);
      }
      note(r?.msg || f.from.name + " · Leave at the front door.", 4);
      if (pass) CBZ.airline.cancel();
    }
  }

  /* ==============================================================
     THE BOARD, THE DESK
     ============================================================== */
  function fare(a, b) { return Math.round((N.fare + CBZ.airportDistance(a, b) * N.farePerM) / 10) * 10; }
  function same(a, b) { return !!a && !!b && a.id === b.id; }
  function departures(ap) {
    const out = []; if (!ready || !ap || T == null) return out;
    for (const L of LINES) for (let k = 0; k < L.legs.length; k++) {
      const g = L.legs[k], f = g.film; if (!same(f.from, ap)) continue; const go = nextGo(L, k, T), off = L.held || L.out && go < L.out || N.closed && N.closed(f.from, f.to);
      const here = go - T < g.stand, left = go - T, st = off ? "Cancelled" : here ? (g.stand - left < BOARD_FROM ? "Landed" : left > DOORS ? "Boarding" : "Closed") : "On time";
      out.push({ line: L, leg: k, flight: flightNo(L, k), from: f.from, to: f.to, gate: f.gf, board: go - g.stand + BOARD_FROM, shut: go - DOORS, go: go, at: go + f.dur, price: fare(f.from, f.to), state: st });
    }
    return out.sort(function (a, b) { return a.go - b.go; });
  }
  function arrivals(ap) {
    const out = []; if (!ready || !ap || T == null) return out;
    for (const L of LINES) for (let k = 0; k < L.legs.length; k++) {
      const f = L.legs[k].film; if (!same(f.to, ap) || L.out || L.held) continue; let at = nextGo(L, k, T) + f.dur; if (at - PERIOD > T) at -= PERIOD;
      out.push({ line: L, flight: flightNo(L, k), from: f.from, gate: f.gt, at: at, state: at - T < f.dur ? (at - T < f.dur - f.on ? "Landed" : "On the way") : "On time" });
    }
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  function standing(ap) { const o = []; for (const L of LINES) { const p = L.pose; if (L.out || L.held || p.ph !== PH.stand) continue; const f = L.legs[p.leg].film; if (same(f.from, ap)) o.push({ line: L, rec: L.on ? L.rec : null, gate: f.gf, to: f.to, flight: flightNo(L, p.leg), since: p.t, left: p.left, boarding: p.t > BOARD_FROM && p.left > DOORS }); } return o; }
  CBZ.airline = {
    now: function () { return T; }, clock: clock, departures: departures, arrivals: arrivals, standing: standing, fare: fare, PH: PH,
    book: function (d) { ticket = d ? Object.assign({}, d, { bought: CBZ.now || 0 }) : null; CBZ.airlineTicket = ticket; return ticket; },
    cancel: function () { if (CBZ.airlinePin) CBZ.airlinePin(null); ticket = null; CBZ.airlineTicket = null; },
    lineOf: function (rec) { return rec && rec._line || null; }, lines: function () { return LINES; }, period: function () { return PERIOD; }, poseAt: poseAt, solve: solve, boot: boot, hold: hold, divert: divert,
    // nobody flies it any more: it falls
    drop: function (L) { const p = L.pose, r = L.rec; if (!r || p.ph !== PH.air) return false; FALL.push({ line: null, rec: r, grp: r.group, t: 0, vy: Math.sin(p.p) * p.v, spd: p.v, pitch: p.p, bank: p.b, roll: 0.12, smoke: 1e9, phase: "falling" }); lose(L, "down"); return true; },
    bootSteps: function* (A) { cityRef = A; coming = null; yield* bootSteps(); },          // (with the world, under its card: frontier/airports.js)
    gone: function (id) { missing = id; },               // (he had taken that one when the game was left: playeraircraft.js airRestore)
    clash: clash, uses: uses, lineUp: function (d, p) { const R = lineUp(d, p); PERIOD = R.period; return R; },
  };

  // Is every runway long enough, does every plan clear the ground, did every leg come down on the middle line?
  CBZ.airlineAudit = function () {
    const rows = [], seen = new Set(); let unclear = 0, wide = 0, short = 0;
    for (const ap of CBZ.airports || []) if (ap.gates.length && (ap.runway.len < takeoffRun() * 1.15 || ap.runway.len - ap.runway.tdz < landingRun() * 1.15)) short++;
    for (const L of LINES) for (const g of L.legs) { const f = g.film, F = f.plan, key = f.from.id + f.gf.id + f.to.id + f.gt.id; if (seen.has(key)) continue; seen.add(key); if (F.residual > 0) unclear++; if (F.miss > 3) wide++; rows.push({ leg: f.from.code + " " + f.gf.id + " > " + f.to.code + " " + f.gt.id, s: Math.round(f.dur), air: Math.round(f.on - f.off), km: +(F.total / 1000).toFixed(1), cruise: Math.round(F.cruise), residual: F.residual || 0, miss: +(F.miss || 0).toFixed(1) }); }
    return { lines: LINES.length, period: PERIOD, airborne: LINES.filter(function (L) { return !L.out && L.pose.ph === PH.air; }).length, real: LINES.filter(function (L) { return L.on; }).length, out: LINES.filter(function (L) { return L.out; }).length, unclear: unclear, wide: wide, shortFields: short, ticket: ticket ? ticket.flight : null, rows: rows };
  };
})();
