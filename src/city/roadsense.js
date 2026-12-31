/* ============================================================
   city/roadsense.js — WHAT A DRIVER DOES WHEN SOMETHING IS IN HIS WAY.

   ONE SENSE.  CBZ.road.way(car): the nearest person ahead of the bumper, standing or
      lying, alive or dead, you, a policeman, one of a crowd. (The traffic had one that
      did not see the dead and drove over them at ten metres a second; the crowd had one
      of its own, the ambulance a third.)
   ONE RULE.  Who brakes for people: CBZ.crowds.willBrake (entities/crowdstore.js),
      everybody but you, somebody who uses the car as a weapon, and a car nobody steers.
      A car obeys it whoever drives it and by whatever code: a last pass over all of them
      holds each one to the speed it can still stop from (order 36.95, before they move).
   A WAY OUT.  Nothing lies in a street for ever: a driver goes round slowly (round, past),
      back in once he is truly past it; on a narrow street he waits for a gap, after five
      seconds the others let him through (claims, turn about), and if there is no way he
      turns round.
   A CROSSING.  Nobody drives onto one he cannot leave again (enter): not when the street
      beyond is full, not when somebody lies on it (he stops at the bar and walks), not when
      a siren is coming, whatever his light says. Who is on it already drives off it.
   A SIREN BEHIND HIM.  He draws to the kerb and stops; the ambulance threads the middle.
   HE GETS OUT.  The first to stop at somebody who lies there gets out, looks, kneels,
      calls (city/morgue.js sends the ambulance, for the unconscious too), waits with him
      and drives on. After a knock both drivers get out, look at the metal and talk.

   Read by city/vehicles.js (the lane loop), city/traffic.js (patience, ambulances).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return; const g = CBZ.game, R = (CBZ.road = {});
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), stamp = () => CBZ._matrixOwnStamp || CBZ.now || 0, clock = () => (CBZ.now || 0) / 1000;
  const half = (c) => { const d = c._visualDims || c.dims; return { l: ((d && d.length) || 4.6) / 2, w: ((d && d.width) || 1.9) / 2 }; };
  const say = (p, t, s) => { if (CBZ.citySay) try { CBZ.citySay(p, t, null, s || 3); } catch (e) {} };
  const hasPlayer = (c) => c.player && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(c));

  // ---- THE RULE
  R.brakes = function (c) { const rd = c._routeDrive; if (rd && (rd.ram || rd.mode === "driveby")) return false; const K = CBZ.crowds; if (K && K.willBrake) return K.willBrake(c); return !(hasPlayer(c) || c._attackCar || c._driveby || c.roadRageTarget || c._runaway || c.wreckT > 0 || c._husk || (c._crash && c._crash.on) || (c.npcDriver && c.npcDriver.dead)); };

  // ---- THE SENSE
  const lies = R.lies = (p) => !!(p.dead || (p.ko || 0) > 0 || p._needsMedic);
  // (the men on her own deck are not in a craft's way)
  const aboard = (p, c) => { let o = p._npcAttached && p._npcAttached.parent; for (let i = 0; o && i < 8; i++, o = o.parent) if (o === c.group) return true; return false; };
  const there = (p) => !!(p && p.pos && !p.inCar && !p._cbzSeat && !p._inTrunk && !p.collected && !p.culled && !p._carried);
  const pool = [], _rsRem = []; let poolAt = -1, poolTick = -2, _rsFrame = 0, _rsRemAt = -1, _rsRemN = 0;
  // everybody on foot, refreshed every 2nd frame, in the order of x: a car looks only at those abreast of its way
  const PEOPLE_MAX_R2 = 200 * 200;
  function _addPeopleList(L, cam, remN) {
    if (!L) return;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!there(p)) continue;
      if (cam) {
        const px = p.pos.x, pz = p.pos.z;
        const dx = px - cam.x, dz = pz - cam.z;
        if (dx * dx + dz * dz > PEOPLE_MAX_R2) {
          let nearRem = false;
          for (let r = 0; r < remN; r++) {
            const rr = _rsRem[r], q = rr && (rr.pos || (rr.group && rr.group.position));
            if (q) { const rx = px - q.x, rz = pz - q.z; if (rx * rx + rz * rz <= PEOPLE_MAX_R2) { nearRem = true; break; } }
          }
          if (!nearRem) continue;
        }
      }
      pool.push(p);
    }
  }
  function people() {
    const s = stamp();
    if (s === poolAt) return pool;
    const anyNow = !!((CBZ.cityPeds && CBZ.cityPeds.length) || (CBZ.cityCops && CBZ.cityCops.length) || (CBZ.cityMedics && CBZ.cityMedics.length) || (CBZ.player && CBZ.player.pos && !CBZ.player.driving && !CBZ.player._aircraft));
    if (poolAt >= 0 && (_rsFrame - poolTick) < 2 && (pool.length > 0) === anyNow) { poolAt = s; return pool; }
    poolAt = s; poolTick = _rsFrame; pool.length = 0;
    if (s !== _rsRemAt) {
      _rsRemAt = s; _rsRemN = 0;
      if (CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList) { _rsRem.length = 0; CBZ.netRemoteList(_rsRem); _rsRemN = _rsRem.length; }
    }
    const cam = CBZ.camera && CBZ.camera.position;
    const remN = _rsRemN;
    _addPeopleList(CBZ.cityPeds, cam, remN);
    _addPeopleList(CBZ.cityCops, cam, remN);
    _addPeopleList(CBZ.cityMedics, cam, remN);
    const P = CBZ.player; if (P && P.pos && !P.driving && !P._aircraft) pool.push(P);
    const n = pool.length;
    if (n > 1) {
      if (n <= 96) {
        for (let i = 1; i < n; i++) {
          const cur = pool[i], cx = cur.pos.x;
          let j = i - 1;
          while (j >= 0 && pool[j].pos.x > cx) { pool[j + 1] = pool[j]; j--; }
          pool[j + 1] = cur;
        }
      } else {
        pool.sort((a, b) => a.pos.x - b.pos.x);
      }
    }
    return pool;
  }
  const GAP = { up: 2.0, down: 3.6 }, BRAKE = 5;
  R.way = function (c) {
    const s = stamp(); if (c._wayAt === s) return c._wayHit ? c._way : null; c._wayAt = s; c._wayHit = false; if (!c.pos || !R.brakes(c)) return null;
    const v = Math.abs(c.v || 0), h = half(c), fx = Math.sin(c.heading || 0), fz = Math.cos(c.heading || 0), len = clamp(6 + v + v * v / 9, 8, Math.max(46, v * v / 12)), y = c.pos.y || 0, L = people(), W = c._way || (c._way = { d: 0, p: null, down: false, crowd: false, cap: 0 });
    // (the slice of the street its way runs through)
    const x0 = c.pos.x + Math.min(0, fx * (len + h.l)) - 3, x1 = c.pos.x + Math.max(0, fx * (len + h.l)) + 3; let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].pos.x < x0) lo = m + 1; else hi = m; }
    let best = 1e9, who = null, down = false, wl = 0; for (let i = lo; i < L.length && L[i].pos.x <= x1; i++) { const p = L[i]; if (!there(p)) continue; const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, a = dx * fx + dz * fz - h.l; if (a < -h.l || a > len || a >= best) continue; const dn = lies(p); if (Math.abs(dx * fz - dz * fx) > h.w + (dn ? (c._round && c._round.p === p ? 0.55 : 0.75) : 0.60)) continue;          // (already steering by him: his real breadth)
      if (Math.abs((p.pos.y || 0) - y) > 2.6 || p === c.npcDriver || (c._routeDrive && p === c._routeDrive.target) || aboard(p, c)) continue; best = a; who = p; down = dn; wl = Math.abs(dx * fz - dz * fx); }
    let crowd = false; if (CBZ.crowds && CBZ.crowds.ahead) { const a = CBZ.crowds.ahead(c.pos.x + fx * (h.l - 1), c.pos.z + fz * (h.l - 1), fx, fz, Math.min(best, len) + 1, h.w + 0.6) - 1; if (a < best) { best = a; who = null; down = false; crowd = true; } }
    if (best > len) return null; const mul = c._mul || 1, gap = down ? GAP.down : GAP.up; W.d = Math.max(0, best); W.p = who; W.down = down; W.crowd = crowd; W.gap = gap; W.cap = Math.sqrt(2 * BRAKE * mul * Math.max(0, W.d - gap)); if (W.cap < 0.35) W.cap = 0;
    // (going round him he creeps, or he would never get the nose out)
    if (c._round && c._round.p && c._round.p === who) { if (W.d > 0.7) W.cap = Math.max(W.cap, 1.5); else if (W.d > 0.12 && h.w + 0.5 - wl < W.d * 0.6) W.cap = Math.max(W.cap, 0.8); }          // (a hand's breadth to go: rolling on is what gives it to him, standing never does)
    // (he has seen his way past: as fast as he can still be out of that line when he gets there; it swerves before it brakes)
    const T = c._thread; if (T && W.p && T.free > W.d + 6 && W.d > 0.7) W.cap = Math.max(W.cap, Math.min(T.hot ? 24 : 9, W.d / (T.side / 2.6 + 0.45)));
    c._wayHit = true; return W;
  };
  function nearEye(x, z, cam, remN, lim) {
    if (Math.abs(x - cam.x) + Math.abs(z - cam.z) <= lim) return true;
    for (let r = 0; r < remN; r++) {
      const rr = _rsRem[r], q = rr && (rr.pos || (rr.group && rr.group.position));
      if (q && Math.abs(x - q.x) + Math.abs(z - q.z) <= lim) return true;
    }
    return false;
  }
  // every car, whoever drives it: never faster than it can stop
  CBZ.onUpdate(36.95, function (dt) {
    if (!CBZ.economyMode || !CBZ.economyMode()) return;
    _rsFrame++;
    const rsStamp = stamp();
    if (rsStamp !== _rsRemAt) {
      _rsRemAt = rsStamp; _rsRemN = 0;
      if (CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList) { _rsRem.length = 0; CBZ.netRemoteList(_rsRem); _rsRemN = _rsRem.length; }
    }
    const remN = _rsRemN;
    const L = CBZ.cityCars || [], cam = CBZ.camera && CBZ.camera.position;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], v = c && c.v;
      if (!(v > 0.4) || c.dead || hasPlayer(c) || c._sleep || !c.pos) continue;
      const braking = !!(c._wayHit && c._way && v > c._way.cap);
      if (cam && c.ai && c.road && !c.turning && !braking) {
        if (!nearEye(c.pos.x, c.pos.z, cam, remN, 180)) continue;
        if (!nearEye(c.pos.x, c.pos.z, cam, remN, 60)) {
          if (((i + _rsFrame) % 3) !== 0) continue;
        } else if (((i + _rsFrame) & 1) !== 0) {
          continue;
        }
      }
      const W = R.way(c);
      if (!W || v <= W.cap) continue;
      const n = Math.max(W.cap, v - 9 * (c._mul || 1) * dt), k = n / v;
      c.v = n; if (c.vx) c.vx *= k; if (c.vz) c.vz *= k;
    }
    siren(dt); outs(dt);
  });

  /* ---- ROUND IT. `O`: what stands or lies there, x z and half its length along the road.
     The lane he takes is his other one, or the one across the line. He keeps to it until
     he is past O and has his own lane clear before him, and he is slow while beside it. */
  const axis = (c) => (c.road.vertical ? { a: c.pos.z, l: c.pos.x - c.road.x } : { a: c.pos.x, l: c.pos.z - c.road.z });
  const alongOf = (r, p) => (r.vertical ? p.z : p.x), latOf = (r, p) => (r.vertical ? p.x - r.x : p.z - r.z);
  R.obstacle = function (c, car, W) { if (W && W.p && (W.down || c._waitT > (W.p._passed ? 1.2 : 6)) && (!car || W.d < car.gap)) return { x: W.p.pos.x, z: W.p.pos.z, l: 1.1, p: W.p, car: null }; if (car) return { x: car.car.pos.x, z: car.car.pos.z, l: half(car.car).l, p: null, car: car.car }; return null; };
  // all that stands in his lane from there on, in one piece: the car of the one who has stopped, the man, him who kneels
  const stands = (o) => o._standing || o._drvOut || o._knock || o._husk || o.abandoned || (o.wreckT || 0) > 0 || (!o.ai && !o.player);
  function span(c, O) {
    const r = c.road, own = c._round ? c._prevLane : c.lane, h = half(c), at = (p) => alongOf(r, p) * c.dirSign, L = CBZ.cityCars, P = people(); let a0 = at(O) - O.l, a1 = at(O) + O.l; for (let k = 0; k < 3; k++) { let more = false;
      for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.pos || o._heldBy || Math.abs(o.v || 0) > 1 || !stands(o)) continue; const ho = half(o); if (Math.abs(latOf(r, o.pos) - own) > h.w + ho.w + 0.15) continue; const a = at(o.pos); if (a + ho.l > a1 && a - ho.l < a1 + h.l * 2 + 4) { a1 = a + ho.l; more = true; } if (a - ho.l < a1 + 1 && o._drvOut) for (const m of men) if (m.c === o && m.b) { const e = at(m.b.pos) + 1.2; if (e > a1) { a1 = e; more = true; } } }
      for (let i = 0; i < P.length; i++) { const p = P[i]; if (!lies(p) && !p._aiding) continue; if (Math.abs(latOf(r, p.pos) - own) > h.w + 0.9) continue; const a = at(p.pos); if (a + 1 > a1 && a - 1 < a1 + h.l * 2 + 4) { a1 = a + 1.1; more = true; } } if (!more) break; } return { a0: a0, a1: a1 };
  }
  R.stands = stands; R.farSide = function (c, O) { return span(c, O).a1; };          // (whoever drives a laid route goes by the same rule: city/vehicles.js)
  // round a man one goes by a man's width: past his head or past his feet, whichever takes him less far over
  R.beside = function (c, O) { if (!O.p) return []; const h = half(c), l = latOf(c.road, O), s = Math.sign(c.lane) || 1, k = h.w + (lies(O.p) ? 0.80 : 0.68), hw = (c.road.w || 9) / 2, L = [l - s * k]; if (Math.abs(l + s * k) + h.w < hw - 0.15) L.push(l + s * k); return L.sort((a, b) => Math.abs(a - c.lane) - Math.abs(b - c.lane)); };
  // is that lane free from behind him to the far side of O, and nobody coming who would get there first
  R.free = function (c, O, lat) {
    const r = c.road, h = half(c), A = axis(c), Z = span(c, O), mine = R.claimed(c), end = Z.a1 - A.a * c.dirSign + h.l * 2 + (mine ? 0.8 : 3), T = (end + 2) / 4.6 + 0.8, wrong = lat * c.lane < 0 || Math.abs(lat) < h.w, slim = O.p ? 0.02 : 0.25, L = CBZ.cityCars;
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || (o.dead && !o._husk) || o._heldBy || !o.pos) continue; const ho = half(o); if ((o.road && o.road !== r && !!o.road.vertical !== !!r.vertical) || o.turning) { if (cuts(c, o, ho, lat, h, end, T)) return false; continue; }
      if (Math.abs(latOf(r, o.pos) - lat) > h.w + ho.w + slim) continue; const a = (alongOf(r, o.pos) - A.a) * c.dirSign; if (a < -h.l - ho.l - 1.5) { if (!wrong && a > -46 && o.dirSign === c.dirSign && o.ai && (o.v || 0) > 5) { if (a + (o.v - 4) * (Math.abs(c.v || 0) < 4 ? 3.2 : 2.2) > -h.l - ho.l) return false; } continue; } if (o._round && o.dirSign === c.dirSign && (o.v || 0) > 0.8 && a - ho.l > h.l + 0.8) continue;          // (one behind the other, as people do)
      if (a - ho.l < end) return false; const vo = r.vertical ? (o.vz || 0) : (o.vx || 0), to = -vo * c.dirSign; if (wrong && to > 0.5 && (mine ? a - ho.l - end < to * to / 11 + 1.5 : a - ho.l - to * T < end)) return false; }          // (his turn: but not before one who can no longer stop)
    const P = people(); for (let i = 0; i < P.length; i++) { const p = P[i]; if (p === O.p) continue; const a = (alongOf(r, p.pos) - A.a) * c.dirSign; if (a > 0 && a < end && Math.abs(latOf(r, p.pos) - lat) < h.w + 0.7) return false; } return true;
  };
  // shut, not only busy: on the other side too something stands that will not move
  R.shut = function (c, O) { const r = c.road, Z = span(c, O), h = half(c), L = CBZ.cityCars, per = CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(r) : 1, lanes = []; for (let k = 0; k < per; k++) { lanes.push(CBZ.roadLaneCenter(r, c.dirSign, k)); } lanes.push(CBZ.roadLaneCenter(r, -c.dirSign, 0)); for (const l of lanes) { if (Math.abs(l - c.lane) < 0.5) continue; let full = false; for (let i = 0; i < L.length && !full; i++) { const o = L[i]; if (o === c || !o.pos || o._heldBy || Math.abs(o.v || 0) > 0.5 || !stands(o)) continue; const ho = half(o), a = alongOf(r, o.pos) * c.dirSign; full = Math.abs(latOf(r, o.pos) - l) < h.w + ho.w + 0.2 && a + ho.l > Z.a0 - h.l * 2 && a - ho.l < Z.a1 + h.l * 2; } if (!full) return false; } return true; };
  // somebody on the crossing street: is he, or will he be, where I am going
  function cuts(c, o, ho, lat, h, end, T) { const r = c.road, A = axis(c), va = (r.vertical ? o.vz : o.vx) || 0, vl = (r.vertical ? o.vx : o.vz) || 0, a0 = (alongOf(r, o.pos) - A.a) * c.dirSign, l0 = latOf(r, o.pos); for (let t = 0; t <= Math.min(T, 5); t += 0.4) { const a = a0 + va * c.dirSign * t, l = l0 + vl * t; if (a > -h.l - 1 && a < end && Math.abs(l - lat) < h.w + ho.l + 0.4) return true; if (Math.hypot(va, vl) < 0.4) break; } return false; }

  /* ---- THE HORN. Yours is H (HORN on a phone) for as long as you hold it; theirs is city/traffic.js honkAt.
     Whoever stands within eight metres before it goes aside, each in his own way: some hurry, most
     just step off its line, some hold up a finger first. Beside it they only look round. */
  const shy = []; let hornOn = 0, hornT = 0;
  R.horn = function (c, loud) {
    const h = half(c), fx = Math.sin(c.heading || 0), fz = Math.cos(c.heading || 0), L = CBZ.cityPeds || [], now = clock(), v = Math.max(0, c.v || 0), reach = 7.5 + v * 2.4; let n = 0;          // (as far ahead as it will be in two seconds and a half: at a standstill eight metres, at 120 mph a hundred and thirty)
    for (let i = 0; i < L.length && n < 14; i++) {
      const p = L[i]; if (!p || !p.pos || p.dead || p.ko > 0 || p.inCar || p._aiding || p.controlled || p.companion || p.recruited || p.restraint || p.hostage || p.rage || p.state === "flee" || p.state === "fight" || p.vendor || p.staffPost || p.enterT > 0) continue; const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z; if (dx * dx + dz * dz > (h.l + reach + 0.5) * (h.l + reach + 0.5) || Math.abs((p.pos.y || 0) - (c.pos.y || 0)) > 2.5) continue;
      const a = dx * fx + dz * fz, l = dx * fz - dz * fx; if (shy.some((q) => q.p === p) || now - (p._hornAt || -9) < 2.2) continue; const before = a > -h.l && a < h.l + reach && Math.abs(l) < h.w + 1.5; p._hornAt = now; if (!before) { if (loud && CBZ.cityPedFaceTo && a > 0) CBZ.cityPedFaceTo(p, c.pos.x, c.pos.z, 0.9); continue; }
      // to the side he was going to, or the one he is nearer
      const g = p.target ? (p.target.x - c.pos.x) * fz - (p.target.z - c.pos.z) * fx : 0, s = Math.abs(g) > h.w + 1 ? Math.sign(g) : Math.abs(l) > 0.2 ? Math.sign(l) : 1, to = s * (h.w + 1.7 + (n % 3) * 0.5), A = p.child ? 0 : p.aggr == null ? 0.4 : p.aggr; n++;
      shy.push({ p: p, c: c, x: c.pos.x + fz * to + fx * Math.max(a, -h.l), z: c.pos.z - fx * to + fz * Math.max(a, -h.l), v: v > 5 ? 4.6 : A < 0.3 ? 3.3 : A > 0.62 ? 1.35 : 2.0, f: A > 0.62 && v < 5 ? 1.5 : 0, t: 4.5, k: 0 });          // (nobody argues with one who is coming fast)
    }
    // whoever drives before you in your lane lets you by, unless he is one who never does
    if (loud && v > 6) { const C = CBZ.cityCars || []; for (let i = 0; i < C.length; i++) { const o = C[i]; if (o === c || !o.ai || !o.road || o.dead || o.turning || o._drvOut || o._round || o._routeDrive || !o.pos || (o.driver && o.driver.aggr > 0.72)) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, a = dx * fx + dz * fz; if (a < 3 || a > reach + 12 || Math.abs(dx * fz - dz * fx) > 2.2 || Math.sin(o.heading) * fx + Math.cos(o.heading) * fz < 0.8 || onCrossing(o)) continue; o._yield = { lat: kerbSide(o, C, c), until: now + 2.6, stop: false, go: Math.max(6, o.v || 0) }; } }          // (aside, not on the brake)
    return n;
  };
  function shyTick(dt) {
    for (let i = shy.length - 1; i >= 0; i--) {
      const q = shy[i], p = q.p; q.t -= dt; if (q.t <= 0 || p.dead || p.ko > 0 || p.controlled || p.rage || p.state === "flee" || Math.hypot(q.x - p.pos.x, q.z - p.pos.z) < 0.45) { if (p.moveOrder && p.moveOrder._road) p.moveOrder = null; if (q.k) rude(p, false); shy.splice(i, 1); continue; }
      if (q.f > 0) { q.f -= dt; order({ p: p }, p.pos.x, p.pos.z, 0, Math.atan2(q.c.pos.x - p.pos.x, q.c.pos.z - p.pos.z)); if (!q.k && q.f < 1.2) { q.k = 1; rude(p, true); if (CBZ.voice && CBZ.voice.say) try { CBZ.voice.say(p, "carCutoff", { force: true }); } catch (e) {} } continue; }
      if (q.k) { q.k = 0; rude(p, false); } const v = via(p, q.x, q.z); order({ p: p }, v ? v.x : q.x, v ? v.z : q.z, q.v, v ? false : null);
    }
  }
  function rude(p, on) { const ch = p.char; if (!ch) return; if (CBZ.setCharPose && (on || ch.pose === "finger")) CBZ.setCharPose(ch, on ? "finger" : "stand"); if (ch.setHandPose) try { ch.setHandPose("r", on ? "finger" : "relaxed"); } catch (e) {} }
  // the one you hold down. CBZ.playerHorn(car, secs): the same from a script or another button (a tap without secs)
  let hornFor = 0; CBZ.playerHorn = function (car, secs) { const P = CBZ.player, c = P && P.driving ? P._vehicle : null; if (!c || (car && car !== c) || c.airClass || c.boat || c.dead) return false; hornFor = Math.max(hornFor, secs > 0 ? Math.min(6, secs) : 0.25); return true; };
  CBZ.onUpdate(33.2, function (dt) {
    if (shy.length) shyTick(dt); const P = CBZ.player, c = P && P.driving ? P._vehicle : null, on = !!(c && !c.airClass && !c.boat && !c.dead && ((CBZ.keys && CBZ.keys.h) || hornFor > 0) && !CBZ.cityMenuOpen && !(c.mods && c.mods.launcher)); hornFor = Math.max(0, hornFor - dt); if (!on) { hornOn = 0; return; }
    if (!hornOn) { hornT = 0; hornOn = 1; } if (CBZ.hornHold) try { CBZ.hornHold(2); } catch (e) {} if ((hornT -= dt) <= 0) { hornT = 0.9; R.horn(c, true); }
  });

  /* ---- THE CROSSING. -> null, or why he waits at the bar: "siren", "body", "full" */
  // everybody with a siren on, this frame: the ambulances and fire engines on their way, and whoever is after somebody (city/police.js)
  const wail = []; let wailAt = -1; function sirens() { const s = stamp(); if (wailAt === s) return wail; wailAt = s; wail.length = 0; const U = CBZ.cityEmergencyUnits ? CBZ.cityEmergencyUnits() : null, Q = CBZ.cityPursuers ? CBZ.cityPursuers() : null; if (U) for (const e of U) if (e && e.state === "drive" && !e.dead && e.pos) wail.push(e); if (Q) for (const c of Q) if (c && c._unitResp && !c.dead && c.pos && Math.abs(c.v || 0) > 5) wail.push(c); return wail; }
  R.coming = function (J, but) { for (const e of sirens()) { if (e === but) continue; const fx = Math.sin(e.heading), fz = Math.cos(e.heading), dx = J.x - e.pos.x, dz = J.z - e.pos.z, a = dx * fx + dz * fz; if (a > -(J.hx || 9) - 5 && a < 14 + Math.max(8, e.v || 0) * 3.2 && Math.abs(dx * fz - dz * fx) < 14) return e; } return null; };
  function _enterBlocks(o, c, r, J, h, hx, A, own, dist, far_, alongJ) {
    if (o === c || !o.pos || (o.dead && !o._husk) || o._heldBy) return false;
    if (o._round && o.road === r && o.dirSign === -c.dirSign) {
      const b = (alongOf(r, o.pos) - A.a) * c.dirSign;
      return b > 0 && b < dist + hx * 2 + 16;          // (he comes towards me round something, on my side of the line: he first)
    }
    if (Math.abs(o.v || 0) > 1.4) return false;
    const ho = half(o);
    if (Math.abs(latOf(r, o.pos) - own) > h.w + ho.w) return false;
    const a = (alongOf(r, o.pos) - A.a) * c.dirSign;
    if (a > h.l && a - ho.l < far_ && a + ho.l > dist - hx) {
      if (Math.abs(alongOf(r, o.pos) - alongJ) < hx + 1 && o.ai && o.road && !!o.road.vertical !== !!r.vertical && !stands(o)) return false;
      return true;
    }
    return false;
  }
  R.enter = function (c, J, dist) {
    if (R.coming(J, c)) return "siren";
    const r = c.road, h = half(c), hx = (r.vertical ? J.hz : J.hx) || (r.w || 18) / 2, A = axis(c), W = R.way(c);
    if (W && W.p && W.down && W.d < dist + hx + 3 && W.d > Math.max(1.5, dist - hx - h.l - 1)) return "body";
    const own = c._round && c._prevLane != null ? c._prevLane : c.lane;
    const far_ = dist + hx + h.l * 2 + 1.6;
    const alongJ = alongOf(r, J);
    const G = CBZ.carGrid;
    if (G) {
      const d = c.dirSign;
      const maxA = Math.max(dist + hx * 2 + 16, far_) + 8;
      const hwR = (r.w || 18) * 0.5 + 8;
      const latLo = Math.min(-hwR, own - h.w - 5), latHi = Math.max(hwR, own + h.w + 5);
      const a0 = d > 0 ? A.a - 8 : A.a - maxA, a1 = d > 0 ? A.a + maxA : A.a + 8;
      const x0 = r.vertical ? r.x + latLo : a0, x1 = r.vertical ? r.x + latHi : a1;
      const z0 = r.vertical ? a0 : r.z + latLo, z1 = r.vertical ? a1 : r.z + latHi;
      const gx0 = G.cellIndex(x0), gx1 = G.cellIndex(x1), gz0 = G.cellIndex(z0), gz1 = G.cellIndex(z1);
      for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
        const cell = G.bucket(gx, gz); if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          if (_enterBlocks(cell[i], c, r, J, h, hx, A, own, dist, far_, alongJ)) return "full";
        }
      }
      const SL = CBZ.carSleepList;
      if (SL) for (let i = 0; i < SL.length; i++) {
        if (_enterBlocks(SL[i], c, r, J, h, hx, A, own, dist, far_, alongJ)) return "full";
      }
      return null;
    }
    const L = CBZ.cityCars;
    for (let i = 0; i < L.length; i++) {
      if (_enterBlocks(L[i], c, r, J, h, hx, A, own, dist, far_, alongJ)) return "full";
    }
    return null;
  };
  // room in the lane he would turn into
  R.exit = function (road, lane, dir, x, z, c) { const L = CBZ.cityCars, h = half(c), a0 = alongOf(road, { x: x, z: z }); for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.pos || (o.dead && !o._husk) || Math.abs(o.v || 0) > 1.4) continue; const ho = half(o); if (Math.abs(latOf(road, o.pos) - lane) > h.w + ho.w) continue; const a = (alongOf(road, o.pos) - a0) * dir; if (a > -2 && a - ho.l < h.l + 1.5) return false; } const P = people(); for (let i = 0; i < P.length; i++) { if (!lies(P[i])) continue; const a = (alongOf(road, P[i].pos) - a0) * dir; if (a > -2 && a < h.l + 4 && Math.abs(latOf(road, P[i].pos) - lane) < h.w + 0.8) return false; } return true; };
  // in the middle of a turn he bends his arc round him who lies there
  R.skirt = function (c, dt) { const T = c.turning, W = R.way(c); if (!T) return; if (W && W.p && W.d < 9) { const s = Math.sin(c.heading), k = Math.cos(c.heading), dx = W.p.pos.x - c.pos.x, dz = W.p.pos.z - c.pos.z, l = dx * k - dz * s, need = half(c).w + (W.down ? 0.85 : 0.7) - Math.abs(l); c._skirtT = (c._skirtT || 0) + dt; if (need > 0 && (c._skirtT > 1.2 || c.v > 1)) T.want = clamp((T.off || 0) + (l > 0 ? -need : need), -2.6, 2.6); } else c._skirtT = 0; T.off = (T.off || 0) + clamp((T.want || 0) - (T.off || 0), -1.6 * dt, 1.6 * dt); };
  R.crosses = function (c, O) { const A = CBZ.city && CBZ.city.arena, J = A && A.nearestIntersection ? A.nearestIntersection(O.x, O.z) : null; return !!J && Math.abs(O.x - J.x) < (J.hx || 9) + 3 && Math.abs(O.z - J.z) < (J.hz || 9) + 3; };
  // is there a crossing between him and the far side of it, and if so, may he be over it in time
  R.over = function (c, O) { const A = CBZ.city && CBZ.city.arena, J = A && A.nearestIntersection ? A.nearestIntersection(c.pos.x, c.pos.z) : null, r = c.road; if (!J || J.noSignal || !CBZ.cityIsRed || Math.abs(r.vertical ? J.x - r.x : J.z - r.z) > 4) return true; const hx = (r.vertical ? J.hz : J.hx) || 9, a = alongOf(r, c.pos) * c.dirSign, j = alongOf(r, J) * c.dirSign, Z = span(c, O); if (a > j - hx || Z.a1 + half(c).l * 2 < j - hx) return true; if (R.coming(J, c)) return false; return CBZ.cityGreenLeft ? CBZ.cityGreenLeft(r.vertical) > 2.4 : !CBZ.cityIsRed(r.vertical); };
  R.begin = function (c, O0, lat, idx) { const Z = span(c, O0), mid = (Z.a0 + Z.a1) / 2 * c.dirSign, O = { x: c.road.vertical ? O0.x : mid, z: c.road.vertical ? mid : O0.z, l: (Z.a1 - Z.a0) / 2, p: O0.p, car: O0.car }; c._round = { x: O.x, z: O.z, l: O.l, p: O.p, car: O.car, t: 0, wrong: lat * c.lane < 0 }; c._prevLane = c.lane; c._prevLaneIdx = c.laneIdx != null ? c.laneIdx : 0; c.lane = lat; c.laneIdx = idx; c._rageT = 1; c.blockedT = 0; c._waitT = 0; if (O.p) O.p._passed = (O.p._passed || 0) + 1; if (O.car) O.car._passed = (O.car._passed || 0) + 1; };
  // truly past it, and his own lane free before him: then back in
  R.past = function (c, dt) {
    const O = c._round, r = c.road; if (!O) return true; O.t += dt; if (!r) { c._round = null; return true; } const h = half(c), A = axis(c), a = (alongOf(r, O) - A.a) * c.dirSign; if (c.v < 0.3) O.still = (O.still || 0) + dt; else O.still = 0;
    // nose to nose with somebody all the same: the other one turns round, or he does
    if (O.still > 5) { O.still = 0; const L = CBZ.cityCars, h0 = half(c); let f = null; for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.ai || !o.road || o.dirSign !== -c.dirSign || o._drvOut || !o.pos) continue; const b = (alongOf(r, o.pos) - A.a) * c.dirSign; if (b > 0 && b < h0.l + half(o).l + 5 && Math.abs(latOf(r, o.pos) - A.l) < 1.8) f = o; } if (f && R.canTurn(f)) R.turn(f); else if (R.canTurn(c)) { R.turn(c); return false; } }
    // (his middle is past: the nose turns in a little, a hand's breadth beside a man, while his tail is still beside it)
    if (!O.eased && c._prevLane != null && -a > O.l + 0.15) { O.eased = 1; const k = O.p ? 0.16 : 0.5; c.lane += clamp(c._prevLane - c.lane, -k, k); }
    // (past a man: his rear bumper is; past a car: a little more)
    if (-a < (O.p && O.l < 1.3 ? h.l + 0.7 : O.l + h.l + 0.4) && (O.t < 25 || (O.p && Math.abs(a) < O.l + h.l && lies(O.p)))) return false;
    const L = CBZ.cityCars, own = c._prevLane; for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || (o.dead && !o._husk) || o._heldBy || !o.pos) continue; const ho = half(o); if (Math.abs(latOf(r, o.pos) - own) > h.w + ho.w + 0.2) continue; const b = (alongOf(r, o.pos) - A.a) * c.dirSign; if (b > -h.l - ho.l - 1.2 && b < h.l + ho.l + (Math.abs(o.v || 0) < 1 ? 5 : 1.5) && O.t < 25) return false; }
    const P = people(); for (let i = 0; i < P.length; i++) { const b = (alongOf(r, P[i].pos) - A.a) * c.dirSign; if (b > -h.l - 0.8 && b < h.l + 5 && Math.abs(latOf(r, P[i].pos) - own) < h.w + 0.8 && (O.t < 25 || (b < h.l + 1 && lies(P[i])))) return false; }          // (and never back over somebody, however long it takes)
    c._round = null; return true;
  };
  // how fast beside it
  R.pace = (c) => { const O = c._round; if (!O) return 1e9; const d = c.road ? Math.abs(alongOf(c.road, O) - axis(c).a) - O.l : 0; return d > 12 ? 7.5 : O.p ? 3.4 : 4.6; };

  /* ---- TURN ABOUT. A stretch of a narrow street one driver has waited for: those who come
     the other way stop before it, for as long as it takes a few cars; then it is theirs. */
  const claims = [];
  R.ask = function (c, O) { const r = c.road, t = clock(), Z = span(c, O), room = half(c).l * 2 + (O.p ? 8 : 7), lo = Math.min(Z.a0 * c.dirSign, Z.a1 * c.dirSign) - room, hi = Math.max(Z.a0 * c.dirSign, Z.a1 * c.dirSign) + room;          // (room for a whole car to swing back in)
    for (const q of claims) if (q.r === r && Math.abs(q.a - alongOf(r, O)) < 14) { if (t < q.next) return false; if (t < q.until) { if (q.dir === c.dirSign) { q.x0 = Math.min(q.x0, lo); q.x1 = Math.max(q.x1, hi); } return q.dir === c.dirSign; } q.dir = c.dirSign; q.until = t + 14; q.next = 0; q.x0 = lo; q.x1 = hi; return true; } const a = alongOf(r, O); claims.push({ r: r, a: a, x0: lo, x1: hi, dir: c.dirSign, until: t + 14, next: 0 }); if (claims.length > 24) claims.shift(); return true; };
  R.claimed = function (c) { const t = clock(), a = axis(c).a; for (const q of claims) if (q.r === c.road && q.dir === c.dirSign && t < q.until && a > q.x0 - 60 && a < q.x1 + 20) return q; return null; };
  // -> how far to where he has to stop for somebody else's turn, or null
  // somebody of the other side is still in it, or not yet back in his lane
  // (asked by every car that comes the other way, of every car there is: once a quarter of a second for all of them)
  function busy(q, t) { if (t > q.until + 30) return false; if (t < q.askT && t > q.askT - 1) return q.yes; q.askT = t + 0.25; return (q.yes = inIt(q)); }
  function inIt(q) { const L = CBZ.cityCars; for (let i = 0; i < L.length; i++) { const o = L[i]; if (o.road !== q.r || o.dirSign !== q.dir || !o.ai || o.dead || !o.pos || !o.lane) continue; const a = alongOf(q.r, o.pos), l = latOf(q.r, o.pos); if (a > q.x0 && a < q.x1 && (o._round || l * o.lane < 0 || Math.abs(l - o.lane) > 0.9)) return true; } return false; }
  R.hold = function (c) {
    if (!claims.length) return null; const t = clock(), A = axis(c), h = half(c); let best = null; for (let i = claims.length - 1; i >= 0; i--) { const q = claims[i]; if (t > q.until && !q.next) q.next = t + 9; if (t > q.until + 40) { claims.splice(i, 1); continue; } if (q.r !== c.road || q.dir === c.dirSign || (t >= q.until && !busy(q, t))) continue; const near = c.dirSign > 0 ? q.x0 : q.x1, d = (near - A.a) * c.dirSign - h.l; if (d < 0.5) continue; if (d < 45 && (best == null || d < best) && d > (c.v || 0) * (c.v || 0) / 12) best = d; } return best;
  };

  /* ---- WHERE TWO ROADS CROSS AND THERE ARE NO LIGHTS. Nobody had a rule there (the towns of the Frontier
     lie on the crossings of its highways): they drove into each other and on. Now each asks for his way
     through before he is at it, and gets it if it crosses nobody's who has his already; else he stops at
     the bar. Whoever has stood there for two seconds is before those who come after him. */
  const boxes = new Map();
  function boxAt(J) { let L = boxes.get(J); if (!L) { boxes.set(J, (L = [])); L.J = J; } return L; }
  R.atBox = (J) => boxes.get(J) || [];                    // (who asks for his way through this one: for whoever looks into a jam)
  function wayThrough(c, J, plan) {
    const r = c.road, v = !!r.vertical, d = c.dirSign, hl = (v ? J.hb : J.ha) + 1, l = c._round && c._prevLane != null ? c._prevLane : c.lane, P = [];
    const x0 = v ? r.x + l : J.x - d * hl, z0 = v ? J.z - d * hl : r.z + l;
    if (!plan.turn) { for (let k = 0; k <= 12; k++) { const u = -hl + k * hl / 6; P.push(v ? x0 : J.x + d * u, v ? J.z + d * u : z0); } return P; }
    const w = !v, h2 = (w ? J.hb : J.ha) + 1.2, x2 = w ? plan.road.x + plan.lane : J.x + plan.dir * h2, z2 = w ? J.z + plan.dir * h2 : plan.road.z + plan.lane, x1 = v ? x0 : x2, z1 = v ? z2 : z0;
    for (let k = 0; k <= 12; k++) { const t = k / 12, u = 1 - t; P.push(u * u * x0 + 2 * u * t * x1 + t * t * x2, u * u * z0 + 2 * u * t * z1 + t * t * z2); } return P;
  }
  function crossing(a, b) { for (let i = 0; i < a.length; i += 2) for (let k = 0; k < b.length; k += 2) { const dx = a[i] - b[k], dz = a[i + 1] - b[k + 1]; if (dx * dx + dz * dz < 7.8) return true; } return false; }
  // -> may he go through? `d`: how far his bumper still has to the bar
  // (`way`: he who drives a laid line brings his own way through, city/vehicles.js routeBar)
  /* A BUSY CROSSING WITHOUT LIGHTS. One by one, whoever has stood longest: with a full highway on either side that let a car
     through every other second, and stood a kilometre of them still. So when both roads have people waiting they go as at a
     light: one road rolls, everybody on it, five to fourteen seconds by how many they are (a highway half a minute, against a street),
     then the other. -> may his road go? */
  function turn(L, c, t) {
    const v = !!c.road.vertical; let mine = 0, theirs = 0, stood = 0;
    for (const q of L) { if (q.go || !q.c.road) continue; if (!!q.c.road.vertical === v) mine++; else { theirs++; if (q.stood) stood++; } }
    if (mine + theirs < 4 && !(L.busy > t) || !theirs) { if (!theirs && L.ax !== v) { L.ax = v; L.since = t; } return theirs ? 0 : 1; }
    L.busy = t + 6; const rolls = L.ax === v, n = rolls ? mine : theirs, J = L.J, big = (q) => q && q.district === "highway" && CBZ.roadLanesPerDir(q) > 1, on = L.ax ? J.a : J.b, off = L.ax ? J.b : J.a, k = big(on) === big(off) ? 1 : big(on) ? 2.2 : 0.6;
    if ((!rolls || stood) && t - L.since > k * clamp(3 + 2 * n, 5, 14)) { L.ax = !L.ax; L.since = t; return L.ax === v ? 1 : -1; }
    return rolls ? 1 : -1;
  }
  R.first = function (c, J, plan, d, way, lit) {
    const L = boxAt(J), t = clock(); let me = null;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i], o = q.c, dx = Math.abs(o.pos.x - J.x), dz = Math.abs(o.pos.z - J.z), h = half(o).l, inside = dx < J.ha + h && dz < J.hb + h; if (inside) q.in = true;
      if (o.dead || !o.ai || (q.own ? !o._routeDrive : !o.road || o._routeDrive) || o._drvOut || o._uturn || (q.in && !inside) || dx > 70 || dz > 70 || (!inside && t - q.seen > 1.5)) { L.splice(i, 1); continue; }
      if (o === c) me = q;
    }
    if (!me) L.push(me = { c: c, t: t, seen: t, stood: 0, go: d < -1.5, in: false, way: way || null, own: !!way }); 
    /* HE WHO MAY GO AND STANDS ALL THE SAME has it for three seconds, then he asks again. Let through once was let through for good, and
       whoever crossed his way waited for him: the second in the row had it, the first had not, and it was the same on the road across.
       Four roads stood before an empty crossing, light or no light. */
    if (me.go && !me.in && d > -1.5 && Math.abs(c.v || 0) < 0.3) { me.held = (me.held || 0) + Math.min(0.5, t - me.seen); if (me.held > 3) { me.go = false; me.held = 0; } } else me.held = 0;
    me.seen = t; if (way) c._asks = t; if (d < -1.5) me.go = true; if (me.go) return true;      // (who has rolled over the bar is in it, let or not: he was told to stop there, and stood in the middle for good)
    me.way = me.way || wayThrough(c, J, plan); if (Math.abs(c.v || 0) < 0.6 && d < 4) { if (!me.stood) me.stood = t; } else me.stood = 0;
    // (and nobody has it before the one in front of him)
    if (c.road && !way) { const v = c.road.vertical, D = c.dirSign, a = (v ? c.pos.z : c.pos.x) * D; for (const q of L) if (q !== me && !q.go && !q.in && q.c.road === c.road && q.c.dirSign === D && Math.abs(q.c.lane - c.lane) < 1 && (v ? q.c.pos.z : q.c.pos.x) * D > a) return false; }
    const goes = lit || way || !c.road ? 0 : turn(L, c, t); if (goes < 0) return false;
    for (const q of L) { if (q === me || !q.way || (c.road && q.c.road === c.road && q.c.dirSign === c.dirSign && Math.abs(q.c.lane - c.lane) < 1)) continue; if (!q.go && !(q.stood && !(t < q.full) && t - q.stood > 2 && (!me.stood || q.stood < me.stood) && !(goes > 0 && q.c.road && c.road && !!q.c.road.vertical !== !!c.road.vertical))) continue; if (crossing(me.way, q.way)) return false; }
    // whoever does not ask (you, a patrol, a siren): in it, or about to be
    const C = CBZ.cityCars, bx = J.ha + 2, bz = J.hb + 2, up = way ? Math.abs(way[3] - way[1]) > Math.abs(way[2] - way[0]) : c.road.vertical; for (let i = 0; i < C.length; i++) { const o = C[i]; if (o === c || !o.pos || (o.dead && !o._husk) || (o.ai && o.road && !o._routeDrive) || (o._routeDrive && t - o._asks < 1.5)) continue; const dx = o.pos.x - J.x, dz = o.pos.z - J.z, v = Math.hypot(o.vx || 0, o.vz || 0); if (v < 1) continue; const s = Math.min(2.6, 45 / v), nx = dx + (o.vx || 0) * s, nz = dz + (o.vz || 0) * s; if (Math.max(Math.abs(dx), Math.abs(dz)) > 60 || Math.abs((up ? o.vx : o.vz) || 0) < 1) continue;
      if ((Math.min(dx, nx) < bx && Math.max(dx, nx) > -bx) && (Math.min(dz, nz) < bz && Math.max(dz, nz) > -bz)) return false; }
    // and there has to be room for him behind it
    const W = me.way, n = W.length, ex = W[n - 2], ez = W[n - 1], fx = ex - W[n - 4], fz = ez - W[n - 3], fl = Math.hypot(fx, fz) || 1, h = half(c); for (let i = 0; i < C.length; i++) { const o = C[i]; if (o === c || !o.pos || (o.dead && !o._husk) || Math.abs(o.v || 0) > 1.4) continue; const dx = o.pos.x - ex, dz = o.pos.z - ez, a = (dx * fx + dz * fz) / fl; if (a > -3 && a < h.l * 2 + 2.5 + half(o).l && Math.abs(dx * fz - dz * fx) / fl < h.w + half(o).w) { me.full = t + 1; return false; } }      // (and while there is none nobody waits for him: he who turned off into a full street held up all who came towards him)
    me.go = true; return true;
  };

  // NOSE TO DOOR: whoever has stood so for a while backs off two metres, if nobody is behind him -> true while he does
  R.back = function (c, dt) {
    if (!(c._backT > 0)) return false; c._backT -= dt; const s = Math.sin(c.heading), k = Math.cos(c.heading), h = half(c), L = CBZ.cityCars, P = people(), m = 1.1 * dt; c.v = c.vx = c.vz = 0;
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.pos || (o.dead && !o._husk)) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, a = -(dx * s + dz * k), ho = half(o); if (a > 0 && a < h.l + ho.l + 0.5 && Math.abs(dx * k - dz * s) < h.w + ho.w) { c._backT = 0; c._backH = null; return false; } }
    for (let i = 0; i < P.length; i++) { const dx = P[i].pos.x - c.pos.x, dz = P[i].pos.z - c.pos.z, a = -(dx * s + dz * k); if (a > 0 && a < h.l + 1 && Math.abs(dx * k - dz * s) < h.w + 0.5) { c._backT = 0; c._backH = null; return false; } }
    // (on an arc of five metres until he stands along the road again)
    if (c._backH != null) { const q = Math.atan2(Math.sin(c._backH - c.heading), Math.cos(c._backH - c.heading)); c.heading += clamp(q, -m / 5, m / 5); if (!(c._backT > 0)) c._backH = null; }
    c.pos.x -= s * m; c.pos.z -= k * m; return true;
  };

  /* ---- NO WAY AT ALL: he turns round in the street, on an arc, not on a pin. */
  // where he is at u (0..1) of turning about, and whether anybody is under him or in front of him there
  // (first out to the kerb if it is free, then round to the other one: from lane to lane was a circle of 1.8 m)
  function arc(U, r, u) {
    const side = Math.sign(U.l1 - U.lk) || 1, rad = Math.max(1.2, Math.abs(U.l1 - U.lk) / 2), len = U.d + Math.PI * rad, s = u * len; let a, l, dl, da;
    if (s < U.d) { const k = s / U.d; a = U.a + U.dir * s; l = U.l + (U.lk - U.l) * k * k * (3 - 2 * k); da = U.dir; dl = (U.lk - U.l) * 6 * k * (1 - k) / U.d; }
    else { const th = (s - U.d) / rad; a = U.a + U.dir * (U.d + Math.sin(th) * rad); l = U.lk + side * rad * (1 - Math.cos(th)); da = U.dir * Math.cos(th); dl = side * Math.sin(th); }
    return { x: r.vertical ? r.x + l : a, z: r.vertical ? a : r.z + l, len: len, f: r.vertical ? Math.atan2(dl, da) : Math.atan2(da, dl) };
  }
  function under(c, q, m) { const h = half(c), s = Math.sin(q.f), k = Math.cos(q.f), P = people(); for (let i = 0; i < P.length; i++) { const p = P[i].pos, dx = p.x - q.x, dz = p.z - q.z, w = lies(P[i]) ? 0.45 : 0.25; if (Math.abs(dx * s + dz * k) < h.l + w + m && Math.abs(dx * k - dz * s) < h.w + w + m) return P[i]; } return null; }
  const about = (c) => {
    const A = axis(c), r = c.road, h = half(c), sg = Math.sign(c.lane) || Math.sign(A.l) || 1, per = CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(r) : 1, out = Math.max((r.w || 9) / 2 - h.w - 0.5, Math.abs(c.lane)), near = Math.max(Math.abs(c.lane), Math.min(out, 5.4)), L = CBZ.cityCars;
    let mine = near, other = Math.max(near, Math.min(out, per > 1 ? 5.4 : near));
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.pos || (o.dead && !o._husk) || Math.abs(o.v || 0) > 1) continue; const b = (alongOf(r, o.pos) - A.a) * c.dirSign, l = latOf(r, o.pos) * sg, ho = half(o); if (b < -ho.l - 6 || b > ho.l + h.l + 14) continue; if (l > 0) mine = Math.min(mine, Math.max(Math.abs(c.lane), l - ho.w - h.w - 0.3)); else other = Math.min(other, Math.max(Math.abs(c.lane), -l - ho.w - h.w - 0.3)); }
    const lk = sg * mine; return { u: 0, a: A.a, l: A.l, lk: lk, d: Math.max(0.5, Math.abs(lk - A.l) * 2.6), l1: -sg * other, back: -(Math.abs(c.lane) > 0.2 ? c.lane : A.l), dir: c.dirSign, h: c.heading };
  };
  R.canTurn = function (c) { const r = c.road; if (!r || r.oneWay || c.turning || onCrossing(c)) return false; const U = about(c); for (let u = 0.05; u <= 1; u += 0.095) if (under(c, arc(U, r, u), 0.15)) return false; const h = half(c), A = axis(c), L = CBZ.cityCars; for (let i = 0; i < L.length; i++) { const o = L[i]; if (o === c || !o.pos || (o.dead && !o._husk)) continue; const a = (alongOf(r, o.pos) - A.a) * c.dirSign, l = latOf(r, o.pos); if (l * c.lane < 0 && a > -9 - Math.max(0, (o.dirSign === -c.dirSign ? 0 : 0)) && a < 5 + (o.dirSign === -c.dirSign && (o.v || 0) > 1 ? 22 : 0) && Math.abs(l) < Math.abs(c.lane) + 2.4) return false; if (a > 0 && a < h.l + half(o).l + 0.8 && Math.abs(l - c.lane) < 1.6) continue; } const P = people(); for (let i = 0; i < P.length; i++) { const a = (alongOf(r, P[i].pos) - A.a) * c.dirSign; if (a > -5 && a < 3 && Math.abs(latOf(r, P[i].pos)) < Math.abs(c.lane) + 1.5) return false; } return true; };
  // a place nobody gets past: whoever turned back there has seen it, those behind him need not wait to see it again
  const walls = [];
  R.walled = function (c) { if (!walls.length) return false; const t = clock(), a = axis(c).a; for (let i = walls.length - 1; i >= 0; i--) { const q = walls[i]; if (t > q.until) { walls.splice(i, 1); continue; } const d = (q.a - a) * c.dirSign; if (q.r === c.road && q.dir === c.dirSign && d > 0 && d < 90) return true; } return false; };
  R.turn = function (c, O) { const A = axis(c); if (O) { const a = alongOf(c.road, O); let q = walls.find((w) => w.r === c.road && w.dir === c.dirSign && Math.abs(w.a - a) < 10); if (!q) walls.push(q = { r: c.road, a: a, dir: c.dirSign, until: 0 }); q.until = clock() + 45; } c._uturn = about(c); c._round = null; c._rageT = 0; c.blockedT = c._waitT = c._stuckT = 0; };
  // somebody stands where he turns, an officer at a barrier who stood there all day: the horn, and he goes to the nearest place outside the turn
  function waveOff(c, U, p, dt) {
    if (lies(p) || p === CBZ.player || p.controlled || p.companion || p.restraint || !own()) return; c._shooT = (c._shooT || 0) + dt; if (c._shooT < 1.5) return; c._shooT = 0;
    if (CBZ.sfx) try { CBZ.sfx("horn", { dist: far(c.pos) }); } catch (e) {}
    const h = half(c), Q = []; for (let u = U.u; u < 1; u += 0.09) Q.push(arc(U, c.road, u));
    for (const d of [0.8, 1.6, 2.4, 3.4, 4.6, 6]) for (let i = 0; i < 8; i++) { const x = p.pos.x + Math.sin(i * Math.PI / 4) * d, z = p.pos.z + Math.cos(i * Math.PI / 4) * d; if (!Q.some((q) => { const s = Math.sin(q.f), k = Math.cos(q.f), X = x - q.x, Z = z - q.z; return Math.abs(X * s + Z * k) < h.l + 0.6 && Math.abs(X * k - Z * s) < h.w + 0.6; })) { order({ p: p }, x, z, 1.9, null); return; } }
  }
  // and if he stays there (his post is there): back along the way he came and seven metres more, and round from there
  function backUp(c, U, r, dt) {
    const d = 1.8 * dt, h = half(c); let q;
    if (U.u > 0) { q = arc(U, r, Math.max(0, U.u - d / arc(U, r, 0).len)); } else { const s = Math.sin(c.heading), k = Math.cos(c.heading); q = { x: c.pos.x - s * d, z: c.pos.z - k * d, f: c.heading }; }
    const s = Math.sin(q.f), k = Math.cos(q.f), tail = { x: q.x - s * 0.8, z: q.z - k * 0.8, f: q.f }, L = CBZ.cityCars;
    let shut = !!under(c, tail, 0.05) && !under(c, { x: c.pos.x, z: c.pos.z, f: c.heading }, 0.05);
    for (let i = 0; i < L.length && !shut; i++) { const o = L[i]; if (o === c || !o.pos) continue; const X = o.pos.x - q.x, Z = o.pos.z - q.z, a = X * s + Z * k; shut = a < 0 && a > -h.l - half(o).l - 0.8 && Math.abs(X * k - Z * s) < h.w + half(o).w; }
    if (shut) { c.v = c.vx = c.vz = 0; if ((U.wait = (U.wait || 0) + dt) > 4) { U.wait = 0; U.rev = 0; } return true; }              // (somebody behind him: forward again)
    if (U.u > 0) U.u = Math.max(0, U.u - d / arc(U, r, 0).len); else U.rev -= d;
    c.pos.x = q.x; c.pos.z = q.z; c.heading = q.f; c.v = -1.8; c.vx = -s * 1.8; c.vz = -k * 1.8;
    if (U.rev <= 0) { c.v = 0; c._uturn = null; R.turn(c); } return true;
  }
  R.stepTurn = function (c, dt) {
    const U = c._uturn, r = c.road; if (!U || !r) { c._uturn = null; return false; } const v = Math.min(2.4, (c.v || 0) + 2 * dt), len = arc(U, r, 0).len, u = Math.min(1, U.u + v * dt / len), ahead = arc(U, r, Math.min(1, u + 0.7 / len));
    if (U.rev > 0) return backUp(c, U, r, dt);
    const who = under(c, ahead, 0.05); if (who && !under(c, arc(U, r, U.u), 0.05)) { c.v = c.vx = c.vz = 0; waveOff(c, U, who, dt); if ((U.wait = (U.wait || 0) + dt) > 5 + 25 * (c._turnTry || 0)) { U.wait = 0; U.rev = 7; c._turnTry = (c._turnTry || 0) + 1; } return true; }          // (shut in on all sides he does not try all day)          // (somebody stepped into it: he waits)
    c.v = v; U.u = u; const q = arc(U, r, u), f = q.f; c.pos.x = q.x; c.pos.z = q.z; c.heading = f; c.vx = Math.sin(f) * c.v; c.vz = Math.cos(f) * c.v; if (U.u >= 1) { c.dirSign = -U.dir; c.lane = U.back; c._uturn = null; c._turnTry = 0; c.turnCD = 4; c._mustTurn = false; c._prevLane = null; } return true;
  };

  /* ---- THE SIREN. */
  function onCrossing(c) { const A = CBZ.city && CBZ.city.arena, J = A && A.nearestIntersection ? A.nearestIntersection(c.pos.x, c.pos.z) : null, h = half(c).l; return !!J && Math.abs(c.pos.x - J.x) < (J.hx || 9) + (c.road.vertical ? 0 : h) && Math.abs(c.pos.z - J.z) < (J.hz || 9) + (c.road.vertical ? h : 0); }
  function kerbSide(c, L, but) {
    // how near the kerb he can get: the outer lane right to it, the inner one beside that
    const hw = (c.road.w || 9) / 2, h = half(c), sgn = Math.sign(c.lane) || 1, per = CBZ.roadLanesPerDir ? CBZ.roadLanesPerDir(c.road) : 1, idx = c._prevLaneIdx != null && c._round ? c._prevLaneIdx : c.laneIdx || 0, out = per - 1 - idx; let lat = hw - 0.35 - h.w - out * (h.w * 2 + 0.45);
    // (what stands at the kerb already stays there)
    const mine = axis(c); for (let k = 0; k < L.length; k++) { const o = L[k]; if (o === c || o === but || !o.pos || (o.ai && o.road && !o._drvOut)) continue; const b = (alongOf(c.road, o.pos) - mine.a) * c.dirSign; if (b < -h.l - half(o).l - 1 || b > h.l + half(o).l + 6) continue; const lo = Math.abs(latOf(c.road, o.pos)), wo = half(o).w; if (latOf(c.road, o.pos) * sgn > 0 && lo + wo + h.w > lat - 0.3 && lo > Math.abs(mine.l) - 0.6) lat = Math.min(lat, lo - wo - h.w - 0.3); }
    return sgn * Math.max(Math.abs(c.lane) - (out ? 0.2 : 0), lat, 0.9);
  }
  function siren(dt) {
    const U = sirens(), t = clock(); if (!U.length) return; const L = CBZ.cityCars || [];
    for (const e of U) { const fast = Math.max(0, (e.v || 0) - 20) * 2, fx = Math.sin(e.heading), fz = Math.cos(e.heading), he = half(e);
      for (let i = 0; i < L.length; i++) { const c = L[i]; if (c === e || !c.ai || !c.road || c.dead || c.player || c.turning || c._drvOut || !c.pos) continue; const dx = c.pos.x - e.pos.x, dz = c.pos.z - e.pos.z, a = dx * fx + dz * fz; if (a < -7 || a > 60 + fast || Math.abs(dx * fz - dz * fx) > 13) continue; const h = half(c), along = c.road.vertical ? Math.abs(fz) : Math.abs(fx); if (along < 0.8 || onCrossing(c)) continue;
        c._yield = { lat: kerbSide(c, L, e), until: t + 0.7, stop: a > -he.l - h.l - 1.5 && a < 42 + fast }; } }
  }
  R.yield = (c) => (c._yield && clock() < c._yield.until ? c._yield : null);
  // where the unit goes between them: how far to the side of its line, + to its left; and what still stands before it
  // (it looks for its way while the street runs on before it, as far as whoever it was called for)
  const TRY = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8, 3.6, -3.6, 4.6, -4.6];
  // SOMEBODY WHO ONLY STANDS THERE, before a car that cannot go round him (a unit, a car on a script): a second and
  // a half, the horn, and he steps out of its line to the side he is nearer to
  R.shoo = function (c, W, dt) {
    const p = W && !W.down ? W.p : null; if (!p || Math.abs(c.v || 0) > 0.6 || W.d > 5) { c._shooT = Math.max(0, (c._shooT || 0) - dt); return; } c._shooT = (c._shooT || 0) + dt; if (c._shooT < 1.5 || p === CBZ.player || p.controlled || p.companion || p.restraint || !own()) return;
    if (!(c._shooH > 0)) { c._shooH = 1; if (CBZ.sfx) try { CBZ.sfx("horn", { dist: far(c.pos) }); } catch (e) {} } const fx = Math.sin(c.heading), fz = Math.cos(c.heading), l = (p.pos.x - c.pos.x) * fz - (p.pos.z - c.pos.z) * fx, s = (Math.abs(l) > 0.15 ? Math.sign(l) : 1) * (half(c).w + 1.3); order({ p: p }, c.pos.x + fz * s + fx * (half(c).l + 0.8), c.pos.z - fx * s + fz * (half(c).l + 0.8), 1.9, null);
  };
  /* A CAR THAT DRIVES AT SOMEBODY, on no lane and in no particular direction (city/police.js: a pursuit).
     It swerves before it brakes: the smallest turn off its line that has nobody on it, and only when no
     turn has does it stand on the brake. -> { h: the heading to want, cap: how fast, free } */
  const TURN = [0, 0.07, -0.07, 0.14, -0.14, 0.23, -0.23, 0.34, -0.34, 0.48, -0.48, 0.66, -0.66], _sw = { h: 0, cap: 0, free: 0 };
  R.swerve = function (c, want, but) {
    const h = half(c), v = Math.abs(c.v || 0), look = 7 + v * 1.4 + v * v / 26, P = people(), N = [], y = c.pos.y || 0; for (let i = 0; i < P.length; i++) { const p = P[i]; if (p === but || p === c.npcDriver) continue; const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z; if (dx * dx + dz * dz > look * look || Math.abs((p.pos.y || 0) - y) > 2.6) continue; N.push(dx, dz, h.w + (lies(p) ? 0.95 : 0.8)); }
    if (!N.length) { c._swO = 0; c._thread = null; _sw.h = want; _sw.cap = 1e9; _sw.free = look; return _sw; }
    let best = 0, bs = -1e9, bf = 0; for (const o of TURN) { const s = Math.sin(want + o), k = Math.cos(want + o); let f = look; for (let i = 0; i < N.length; i += 3) { const a = N[i] * s + N[i + 1] * k; if (a < -h.l || a - h.l > f || Math.abs(N[i] * k - N[i + 1] * s) > N[i + 2]) continue; f = Math.max(0, a - h.l); } const w = f - Math.abs(o) * 16 - Math.abs(o - (c._swO || 0)) * 9; if (w > bs) { bs = w; best = o; bf = f; } }
    c._swO = best; _sw.h = want + best; _sw.free = bf; _sw.cap = bf > look - 1 ? 1e9 : Math.sqrt(2 * 9 * Math.max(0, bf - 2.2)); c._thread = { free: bf, side: Math.abs(best) * 3, hot: true, men: 1, near: bf, want: 0, off: 0, gap: bf }; return _sw;
  };
  /* A CAR ON A LAID ROUTE (city/vehicles.js stepRouteDrive: a guest, a van, a crew, a chase) looks for its
     way past people as a unit does. -> how far left of its line it wants to be, or null: nobody there. */
  // nose against somebody and no way to swing it out: a car's length back first, if nobody stands behind him
  R.backs = function (c, dt) { const W = c._thread && R.way(c); if (c._thread && !(W && W.p && W.d <= 3) && Math.abs(c.v || 0) < 0.3 && Math.abs(c._off || 0) > 1) { c._faceT = (c._faceT || 0) + dt; if (c._faceT > 3) { c._faceT = 0; return true; } return false; } c._faceT = 0; if (!W || !W.p || W.d > 4.5 || Math.abs(c.v || 0) > 0.3) { c._backT = 0; return false; } c._backT = (c._backT || 0) + dt; if (c._backT < (c._thread.free > 9 && W.d < 3 ? 1.6 : 5)) return false;          // (with no way in sight he tries from further back: from there he may take the other side)
    c._backT = 0; const h = half(c), s = Math.sin(c.heading), k = Math.cos(c.heading), P = people(); for (let i = 0; i < P.length; i++) { const dx = P[i].pos.x - c.pos.x, dz = P[i].pos.z - c.pos.z, a = dx * s + dz * k; if (a < 0 && a > -h.l - 5.5 && Math.abs(dx * k - dz * s) < h.w + 0.8) return false; } return true; };
  R.aside = function (c, x, z, dt, hot, always) {
    const W = R.way(c), b = W && W.p; if (!b && !always && !(c._asideT > 0)) { c._thread = null; if (c._off) c._off = 0; return null; } const T = c._thread = R.thread(c, { x: x, z: z }, dt, hot || c._heldT > 6 ? 22 : 60); c._asideT = b || T.men ? 0.6 : c._asideT - dt;          // (his nose is past him long before his doors are)
    T.hot = !!hot; R.shoo(c, W, dt);
    // nobody goes round for ever: he who lies there with no room beside him is called for, and taken away
    if (W && W.p && W.down && Math.abs(c.v || 0) < 0.6) { c._heldT = (c._heldT || 0) + dt; if (c._heldT > 2 && !b._aid && b !== CBZ.player) { b._aid = clock(); helped.push({ b: b, t: 4 }); } } else c._heldT = 0;
    // (nobody drives by him who lies there as if he were a kerbstone)
    T.slow = !hot && T.men && T.near < 10 ? 5.5 : 1e9; return T.want;
  };
  // HELD BY SOMEBODY ON THE GROUND with no way past: he is an ambulance's first patient, whoever it was
  // called for; any other unit calls one, and goes by him over the kerb if it must. -> true: it has stopped here
  R.held = function (e, dt) {
    const W = R.way(e), l = W && W.p && W.down && W.p !== CBZ.player ? W.p : null; if (l && !l._aid && W.d < 25) { l._aid = clock(); helped.push({ b: l, t: 3 }); }          // (whatever it was called for, it says that somebody lies there)
    if (!W || W.down || Math.abs(e.v || 0) > 0.6) e._shooH = 0; if (!W || !W.p || !W.down || Math.abs(e.v || 0) > 0.6) { e._heldT = Math.max(0, (e._heldT || 0) - dt); return false; } e._heldT = (e._heldT || 0) + dt; const b = W.p;
    if (e._heldT > 1.4 && !b._needsMedic && !b.dead && b !== CBZ.player) call(b); if (e.kind === "ambulance" && e._heldT > 1.4 && b !== CBZ.player && CBZ.morgueTake && CBZ.morgueTake(e, b)) { e._heldT = 0; return true; }
    return false;
  };
  const _threadB = [];
  R.thread = function (e, line, dt, kerb) {
    const fx = Math.round(Math.sin(e.heading)), fz = Math.round(Math.cos(e.heading)), he = half(e), L = CBZ.cityCars || []; if (Math.abs(fx) + Math.abs(fz) !== 1) return { off: e._off || 0, gap: 1e9 }; const lx = fz, lz = -fx, now = (e.pos.x - line.x) * lx + (e.pos.z - line.z) * lz, B = _threadB; B.length = 0;
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c === e || !c.pos || (c.dead && !c._husk)) continue; const dx = c.pos.x - e.pos.x, dz = c.pos.z - e.pos.z, a = dx * fx + dz * fz, h = half(c); const come = -((c.vx || 0) * fx + (c.vz || 0) * fz); if (a < -he.l - h.l || a > (come > 2 ? 90 : 34) + Math.max(0, (e.v || 0) - 14) * 2.2) continue;          // (a fast one looks as far as it needs)
       const l = (c.pos.x - line.x) * lx + (c.pos.z - line.z) * lz; if (Math.abs(l) > 12) continue; const away = (c.vx || 0) * fx + (c.vz || 0) * fz, over = (c.vx || 0) * lx + (c.vz || 0) * lz, broad = !!(c.road && !!c.road.vertical !== !!fz); if (a > 14 && away > e.v - 1) continue; if (come > 2) { const v = Math.max(3, Math.abs(e.v || 0)); B.push(Math.max(0, a - h.l - he.l) * v / (v + come), l, h.w + he.w + 0.25); }
      // (and who crosses its way: over the breadth he takes until it is there)
      else if (Math.abs(over) > 1) { const t = clamp(a / Math.max(4, e.v || 0), 0.4, 2.2), l1 = l + over * t; B.push(a - h.w - he.l, (l + l1) / 2, Math.abs(l1 - l) / 2 + h.l + he.w + 0.2); } else B.push(a - (broad ? h.w : h.l) - he.l, l, (broad ? h.l : h.w) + he.w + 0.25); }
    let nm = 0, near = 1e9; const P = people(); for (let i = 0; i < P.length; i++) { const p = P[i]; if (p === (e._routeDrive && e._routeDrive.target)) continue; if (Math.abs(p.pos.x - e.pos.x) > 130 || Math.abs(p.pos.z - e.pos.z) > 130) continue; const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, a = dx * fx + dz * fz; if (a < -he.l - 0.5 || a > 34 + Math.max(0, (e.v || 0) - 14) * 2.2) continue; const l = (p.pos.x - line.x) * lx + (p.pos.z - line.z) * lz; if (Math.abs(l) > 12) continue; B.push(a - he.l - 0.9, l, he.w + (lies(p) ? 0.85 : 0.7)); if (Math.abs(l) < he.w + 0.9) { nm++; near = Math.min(near, Math.abs(a)); } }
    if (!e.road && CBZ.roadSegmentAt && !(clock() - (e._segT || -9) < 0.5)) { e._segT = clock(); e._seg = CBZ.roadSegmentAt(e.pos.x, e.pos.z, 2.5) || null; } const r0 = e.road || e._seg, rr = r0 && !!r0.vertical === !!fz ? r0 : null, base = rr ? (rr.vertical ? line.x - rr.x : line.z - rr.z) : 0;          // (over the kerb only when the street has no room)
    let best = 0, bs = -1e9, bg = 0; for (const o of TRY) { let gap = 40 + Math.max(0, (e.v || 0) - 14) * 2; for (let i = 0; i < B.length; i += 3) { const b = B[i], l = B[i + 1], w = B[i + 2]; if (Math.abs(l - o) < w || (b < Math.max(5, (e.v || 0) * Math.abs(o - now) / 2.6) && Math.abs(now - l) > 0.35 && (now - l) * (o - l) < 0)) gap = Math.min(gap, Math.max(0, b)); }          // (the other side of him is no way out: it leads through him)
      let s = gap * 1.0 - Math.abs(o) * 1.2 - Math.abs(o - (e._off || 0)) * 1.0; if (rr) { const l = base + o * (rr.vertical ? lx : lz); if (Math.abs(l) + he.w > rr.w / 2 + 0.2) s -= kerb || 22; } if (s > bs) { bs = s; best = o; bg = gap; } }
    e._off = (e._off || 0) + clamp(best - (e._off || 0), -3 * dt, 3 * dt); let gap = 1e9; for (let i = 0; i < B.length; i += 3) if (Math.abs(B[i + 1] - now) < B[i + 2] - 0.15) gap = Math.min(gap, B[i]);
    const out = e._threadBuf || (e._threadBuf = { off: 0, gap: 1e9, free: 0, want: 0, side: 0, hot: false, men: 0, near: 1e9 });
    out.off = e._off; out.gap = gap; out.free = bg; out.want = best; out.side = Math.abs(best - now); out.hot = false; out.men = nm; out.near = near;
    return out;
  };

  /* ---- OUT OF THE CAR. One man, one job, and an end to it: whatever happens he is back
     at his wheel within a minute, or the car is nobody's and the street goes round it. */
  const men = [], NEAR = 48;
  const far = (p) => { const P = CBZ.player && CBZ.player.pos; return P ? Math.hypot(p.x - P.x, p.z - P.z) : 1e9; };
  const pose = (p, n) => { if (p.char && CBZ.setCharPose) CBZ.setCharPose(p.char, n || "stand"); };
  /* ONE MOVER FOR ONE BODY. city/peds.js moves everybody, him who is `controlled` too: walked from
     here as well he was held at his own car door, his feet counted as arrived there. So he gets an
     order (p.moveOrder) and peds.js walks him; round his own car, not through it. */
  function order(m, x, z, speed, face) { const p = m.p; let o = p.moveOrder; if (!o || !o._road) o = p.moveOrder = { _road: true, x: 0, z: 0, speed: 0, stop: 0.2, face: null, strafe: false, leg: false, t: 0 }; o.x = x; o.z = z; o.speed = speed; o.face = face; o.leg = speed > 0 && face === false; if (o.leg || face === false) o.face = null; o.t = CBZ.now || 1; }
  const own = () => !!CBZ.cityMakePed;          // (peds.js is there to walk him)
  /* ROUND A STANDING CAR, for everybody who walks (city/peds.js move(), and the drivers here): nobody's
     route knows of cars, so whoever had one pressed against the bonnet for as long as it stood there.
     -> the corner he goes round first, or null: straight on. He keeps the corner he chose. */
  const _via = { x: 0, z: 0 };
  const parked = []; let parkedAt = -1;          // cars that stand, by x; made once a frame, when somebody asks
  function standing() { const t = stamp(); if (parkedAt === t) return parked; parkedAt = t; parked.length = 0; const L = CBZ.cityCars || []; for (let i = 0; i < L.length; i++) { const c = L[i]; if (c && c.pos && !c._heldBy && !c._sleep && Math.abs(c.v || 0) < 1.2) parked.push(c); } parked.sort((a, b) => a.pos.x - b.pos.x); return parked; }
  const _viaCars = [];
  function via(p, x, z) {
    let dx = x - p.pos.x, dz = z - p.pos.z; const dd = Math.hypot(dx, dz); if (dd < 0.05) return null; if (dd > 9) { dx *= 9 / dd; dz *= 9 / dd; }
    const px = p.pos.x, pz = p.pos.z, py = p.pos.y || 0;
    const x0 = Math.min(px, px + dx) - 5, x1 = Math.max(px, px + dx) + 5;
    let L, lo = 0, hi = 0;
    const G = CBZ.carGrid;
    if (G) {
      _viaCars.length = 0;
      const gx0 = G.cellIndex(x0), gx1 = G.cellIndex(x1 + 3);
      const gz0 = G.cellIndex(pz - 15), gz1 = G.cellIndex(pz + 15);
      for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
        const cell = G.bucket(gx, gz); if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const c = cell[i];
          if (!c || !c.pos || c._heldBy || Math.abs(c.v || 0) >= 1.2) continue;
          const cx = c.pos.x;
          if (cx < x0 || cx > x1 + 3 || Math.abs(c.pos.z - pz) > 15 || Math.abs((c.pos.y || 0) - py) > 2 || c === p.inCar) continue;
          _viaCars.push(c);
        }
      }
      if (!_viaCars.length) { p._viaC = null; return null; }
      L = _viaCars; lo = 0; hi = _viaCars.length;
    } else {
      L = standing(); lo = 0; hi = L.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (L[m].pos.x < x0) lo = m + 1; else hi = m; }
      hi = L.length;
    }
    let bt = 1, hit = null; for (let i = lo; i < hi; i++) { const c = L[i]; if (c.pos.x > x1) { if (G) continue; break; } if (!G && (Math.abs(c.pos.z - pz) > 15 || Math.abs((c.pos.y || 0) - py) > 2 || c === p.inCar)) continue; const t = cut(c, px, pz, dx, dz, 0.35); if (t < bt) { bt = t; hit = c; } }
    if (!hit) { p._viaC = null; return null; } const h = half(hit), s = Math.sin(hit.heading || 0), k = Math.cos(hit.heading || 0), rx = px - hit.pos.x, rz = pz - hit.pos.z, over = Math.max(Math.abs(rx * s + rz * k) - h.l, Math.abs(rx * k - rz * s) - h.w), m = over > 0.35 ? 0.35 : over > 0.02 ? 0.01 : -0.3;          // (he may be up against it already)
    let best = 1e9, ok = false, bq = -1;          // (one way round takes the corner close, the other a stride wider: they do not meet on it)
    for (let q = 0; q < 4; q++) { const ua = q & 1 ? 1 : -1, ul = q & 2 ? 1 : -1, ox = s * ua * h.l + k * ul * h.w, oz = k * ua * h.l - s * ul * h.w, e = ox * dz - oz * dx > 0 ? 1.3 : 0.55, a = ua * (h.l + e), l = ul * (h.w + e), cx = hit.pos.x + s * a + k * l, cz = hit.pos.z + k * a - s * l, d = Math.hypot(cx - px, cz - pz); if (d < 0.35 || cut(hit, px, pz, cx - px, cz - pz, m) < 1) continue; let w = d + Math.hypot(x - cx, z - cz) + (cut(hit, cx, cz, x - cx, z - cz, 0.35) < 1 ? 3 : 0) - (p._viaC === hit && p._viaQ === q ? 1.5 : 0);
      for (let i = lo; i < hi; i++) { const o = L[i]; if (o.pos.x > x1 + 3) { if (G) continue; break; } if (o !== hit && cut(o, cx, cz, 0.01, 0, 0.2) < 1) { w += 40; break; } }          // (another car stands bumper to bumper there: not through)
      if (w < best) { best = w; bq = q; _via.x = cx; _via.z = cz; ok = true; } }
    p._viaC = ok ? hit : null; p._viaQ = bq; return ok ? _via : null;
  }
  R.detour = via;
  /* WHOEVER HE WANTS IS ON A STANDING CAR, OR IN IT. His way ends at its side, the side he is on: nobody walks into it, and
     nobody jumps over it to get at somebody who is on top. (They did: over the bonnet, and there he was behind them, and
     back again, a dozen of them, for as long as he stood up there.) -> the place beside it, or null */
  const _by = { x: 0, z: 0, car: null };
  R.offCar = function (p, x, z) {
    const G = CBZ.carGrid; if (!G) return null; const cell = G.bucket(G.cellIndex(x), G.cellIndex(z)); if (!cell) return null;
    for (let i = 0; i < cell.length; i++) {
      const c = cell[i]; if (!c || !c.pos || c === p.inCar || Math.abs(c.v || 0) > 1.2 || Math.abs((c.pos.y || 0) - (p.pos.y || 0)) > 2) continue;
      const h = half(c), s = Math.sin(c.heading || 0), k = Math.cos(c.heading || 0), gx = x - c.pos.x, gz = z - c.pos.z;
      if (Math.abs(gx * s + gz * k) > h.l + 0.1 || Math.abs(gx * k - gz * s) > h.w + 0.1) continue;
      const px = p.pos.x - c.pos.x, pz = p.pos.z - c.pos.z, a = px * s + pz * k, l = px * k - pz * s, L = h.l + 0.55, W = h.w + 0.55;
      if (a * a + l * l > 196) return null;
      let qa = clamp(a, -L, L), ql = clamp(l, -W, W);
      if (Math.abs(a) < L && Math.abs(l) < W) { if (L - Math.abs(a) < W - Math.abs(l)) qa = a < 0 ? -L : L; else ql = l < 0 ? -W : W; }
      _by.x = c.pos.x + s * qa + k * ql; _by.z = c.pos.z + k * qa - s * ql; _by.car = c; return _by;
    }
    return null;
  };
  // where a line enters a car (0..1), or 2
  function cut(c, x, z, dx, dz, m) {
    const h = half(c), s = Math.sin(c.heading || 0), k = Math.cos(c.heading || 0);
    const rx = x - c.pos.x, rz = z - c.pos.z;
    const a0 = rx * s + rz * k, l0 = rx * k - rz * s;
    const da = dx * s + dz * k, dl = dx * k - dz * s;
    let t0 = 0, t1 = 1;
    const r0 = h.l + m;
    if (Math.abs(da) < 1e-6) { if (Math.abs(a0) > r0) return 2; }
    else { let u = (-r0 - a0) / da, v = (r0 - a0) / da; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
    const r1 = h.w + m;
    if (Math.abs(dl) < 1e-6) { if (Math.abs(l0) > r1) return 2; }
    else { let u = (-r1 - l0) / dl, v = (r1 - l0) / dl; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
    return t0 < t1 ? t0 : 2;
  }
  function knee(m, at) { const V = CBZ.moves; if (!V || !V.kneel || !own() || m.knees) return; const p = m.p; p.moveOrder = null; if (V.kneel(p, { face: Math.atan2(at.x - p.pos.x, at.z - p.pos.z) })) m.knees = true; }
  function by(m, b, dt) { if (!m.knees) { stand(m, b.pos.x, b.pos.z, dt); knee(m, b.pos); } if (m.knees && m.p.target) m.p.target.set(m.p.pos.x, 0, m.p.pos.z); }
  // -> true: he is on his feet
  function feet(m) { const V = CBZ.moves; if (!m.knees) return true; if (V.posture && V.busy && !V.busy(m.p) && V.posture(m.p) !== "kneel") { m.knees = false; return true; } if (!V.busy(m.p)) V.stand(m.p); m.kT = (m.kT || 0) + 1; if (m.kT > 150) { V.stand(m.p, { instant: true }); m.knees = false; m.kT = 0; return true; } return false; }
  function walk(m, x, z, dt, stop, fast) {
    if (!feet(m)) return false;
    const p = m.p, d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d <= stop) { stand(m, x, z, dt); return true; }
    if (own()) { const v = via(p, x, z); if (v) order(m, v.x, v.z, fast ? 3.4 : 2.1, false); else order(m, x, z, fast ? 3.4 : 2.1, null); }
    else { const k = Math.min(1, (fast ? 3.4 : 2.1) * dt / d); p.pos.x += (x - p.pos.x) * k; p.pos.z += (z - p.pos.z) * k; if (p.group) p.group.position.copy(p.pos); } return false;
  }
  function stand(m, x, z, dt) { const p = m.p, w = Math.atan2(x - p.pos.x, z - p.pos.z); if (own()) order(m, p.pos.x, p.pos.z, 0, w); else if (p.group) p.group.rotation.y = w; }
  function out(c, kind, o) { if (men.length >= 6 || far(c.pos) > NEAR || !CBZ.carDriverOut) return null; const p = CBZ.carDriverOut(c); if (!p) return null; const m = Object.assign({ c: c, p: p, kind: kind, ph: "exit", t: 0, T: 0, k: 0 }, o); p._aiding = kind === "aid"; men.push(m); c._standing = true; return m; }
  function call(b) { b._called = true; if (b.dead) { if (CBZ.morgueReportDeath) CBZ.morgueReportDeath(b); } else if (CBZ.morgueWounded) CBZ.morgueWounded(b); }
  const helped = []; // bodies somebody has stopped for, where nobody is near enough to see him do it: he calls all the same
  // the first car to stop at him: does its driver get out? (read by city/traffic.js as he waits)
  R.stopped = function (c, W, dt) { if (!W || !W.p || !W.down || W.d > (c._barred === "body" ? 32 : 9) || c.v > 0.9) { c._aidT = 0; return; } const b = W.p; if (b === CBZ.player && !b.dead && !(b.ko > 0)) return; c._aidT = (c._aidT || 0) + dt; if (c._aidT < 0.9 || b._aid || (far(c.pos) <= NEAR && CBZ.carDriverSoon && !CBZ.carDriverSoon(c))) return; b._aid = clock(); if (c.reckless || !out(c, "aid", { b: b })) helped.push({ b: b, t: 5 }); };

  const SAY = { dead: ["Oh God.", "Somebody call somebody. Oh God."], ko: ["Hey. Can you hear me?", "Don't try to move."], call: ["There's somebody lying in the road. Come quickly.", "I found a man in the road. No, I didn't hit him."], wait: ["They're coming. I'll stay with you.", "Stay with me. Don't close your eyes."], up: ["Easy. Sit down a minute.", "You gave me a fright."],
    knock: [["Look at that. Look at it!", "I was standing still!"], ["Are you all right?", "I think so. You?"], ["Where did you come from?", "From my side of the road."], ["My wife is going to kill me.", "Then we're both in trouble."], ["That was new last week.", "It still has a horn. You could have used it."]], part: ["Fine. Go. Just go.", "Forget it. It's metal."] };
  const YOU = { mine: ["You hit me. Did you not see me?", "I was standing still. Look at it!", "Look at my car. Look at it!"], his: ["I'm sorry. I'm so sorry. I looked away for a second.", "That was me. That was all me."], both: ["Well. Neither of us was looking.", "You came out of nowhere. So did I, I suppose."],
    paid: ["All right. We're done here.", "Good. Drive carefully."], little: ["That's half a headlight. Go on.", "Is that all you have? Fine. Go."], let: ["It's only metal. Go on.", "Well. Nobody's hurt."], poor: ["Nothing? Then we are both having a bad day. Go on.", "Of course you don't. Go."], nothing: ["Not a dollar? Then the police can sort it out.", "Nothing. And you drive a car."], hard: ["Sorry doesn't straighten a door.", "Sorry is nice. The garage wants money."], took: ["Thank you. I'll look next time.", "You won't call anybody? Thank you."], kind: ["Are you sure? That's kind of you.", "You're a better person than I am."],
    gun: ["Okay. Okay. It's only a car.", "Easy. I never saw you."], wait: ["Hello? I'm talking to you.", "You can wind the window down, you know."], plate: ["I've got your plate!", "Hey! I wrote your number down!"], enough: ["That's it. I'm calling them.", "Then they can sort it out."], here: ["Yes, police? I was hit, and nobody wants to pay.", "Can you send somebody? The car is right here."], phone: ["Police? Somebody hit me and drove off. I have the plate.", "Hit and gone. Yes, I have the number."], back: ["So you do stop.", "Changed your mind? Good."], fine: ["Fine. Go, then."] };
  const any = (L, m) => L[Math.floor(Math.abs(Math.sin((m.c.pos.x + m.c.pos.z) * 12.7)) * L.length) % L.length];
  function home(m) { m.ph = "back"; m.t = 0; m.in = 0; m.arc = false; pose(m.p); m.p.reportState = null; }
  function board(m) { m.p.moveOrder = null; if (CBZ.boardingBoard && CBZ.boardingBoard(m.p, m.c, "driver", (ok) => { m.in = ok ? 1 : -1; })) m.arc = true; else m.in = 1; }
  // still climbing out (city/boarding.js, entities/moves_posture.js): the body is theirs until he stands
  const climbs = (p) => !!((CBZ.boardingHolds && CBZ.boardingHolds(p)) || (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)));
  // `lost`: the car is nobody's now. The street goes round it, and city/traffic.js gives it a new driver when no one looks
  function done(m, lost) { const c = m.c, p = m.p; pose(p); if (m.knees && !p.dead && CBZ.moves) CBZ.moves.stand(p, lost ? null : { instant: true }); m.knees = false; if (p.moveOrder && p.moveOrder._road) p.moveOrder = null; p._aiding = false; p.reportState = null; c._standing = false; if (lost) { c._drvOut = null; c.v = 0; p.controlled = false; if (!c.player && !c.owned) { c.ai = false; c.abandoned = true; } return; } if (CBZ.carDriverIn) CBZ.carDriverIn(c, p); c._drvOut = null; c._waitT = 9; c.blockedT = 9; }
  function outs(dt) {
    for (let i = helped.length - 1; i >= 0; i--) { const q = helped[i]; if ((q.t -= dt) <= 0) { if (lies(q.b)) call(q.b); helped.splice(i, 1); } }
    for (let i = men.length - 1; i >= 0; i--) {
      const m = men[i], p = m.p, c = m.c; m.t += dt; m.T += dt; const lost = p.dead || p.ko > 0 || p.state === "flee" || (p.fear || 0) > 8 || p.hostage || !p.group || !p.group.parent, gone = c.dead || c.player || c.owned && c.stolen || !c.group || !c.group.parent;
      if (lost || gone) { if (m.b && !m.b._called) helped.push({ b: m.b, t: 6 }); done(m, true); men.splice(i, 1); continue; } p.controlled = true; c.v = 0; c.vx = c.vz = 0;
      if (m.ph === "exit") { if (m.t > 0.4 && !climbs(p) || m.t > 6) { m.ph = "go"; m.t = 0; } }
      else if (m.ph === "back") { if (m.in === 1 || m.in === -1 || m.t > 16) { done(m); men.splice(i, 1); } else if (!m.arc) { const d = CBZ.carDoorSpot ? CBZ.carDoorSpot(c) : c.pos; if (walk(m, d.x, d.z, dt, 0.7)) board(m); } }
      else if (m.kind === "aid") aid(m, dt); else knock(m, dt);
    }
  }
  // beside him, on the kerb's side: the others go by on the other
  function aid(m, dt) {
    const b = m.b, p = m.p; if (!m.at) { const r = m.c.road, s = Math.sign(m.c.lane) || 1; if (r) m.at = { x: b.pos.x + (r.vertical ? s * 0.85 : 0), z: b.pos.z + (r.vertical ? 0 : s * 0.85) }; else { const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 1; m.at = { x: b.pos.x + dx / d * 0.85, z: b.pos.z + dz / d * 0.85 }; } } const up = !lies(b) || b.collected;
    if (m.T > 48) return home(m); if (up && m.ph !== "go") { if (!b.collected && !b.dead) say(p, any(SAY.up, m)); return home(m); }
    if (m.ph === "go") { const there = walk(m, m.at.x, m.at.z, dt, 0.35, true); if (!there && m.t > 9 && Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) > 2.2) { call(b); return home(m); }          // (he cannot get there: he calls from where he is)
      if (there || m.t > 9) { m.ph = "look"; m.t = 0; say(p, any(b.dead ? SAY.dead : SAY.ko, m)); } }
    else if (m.ph === "look") { by(m, b, dt); pose(p, "tend"); if (m.t > 3) { m.ph = "call"; m.t = 0; pose(p, "phone"); say(p, any(SAY.call, m), 3.6); } }
    else if (m.ph === "call") { by(m, b, dt); pose(p, "phone"); if (m.t > 4) { call(b); m.ph = "wait"; m.t = 0; pose(p); } }
    else { by(m, b, dt); if (!m.k && m.t > 3 && !b.dead) { m.k = 1; say(p, any(SAY.wait, m), 3.4); } let there_ = false; for (const e of (CBZ.cityEmergencyUnits ? CBZ.cityEmergencyUnits() : [])) if (e.kind === "ambulance" && e.state === "work" && Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z) < 26) there_ = true; if (there_ || m.t > (b.dead ? 14 : 30)) home(m); }
  }

  /* ---- A KNOCK (city/vehicles.js crashCars). Two cars touched, hard enough to look at and
     not so hard that they are done for. A driver with you in the other car comes to you. */
  R.met = function (a, b, dv, x, z) {
    if (!(dv > 2.2 && dv < 11)) return; for (const c of [a, b]) if (c.dead || c._husk || c.stolen && !hasPlayer(c) || c.roadRageTarget || c._attackCar || c._driveby || c._drvOut || c._knock || (CBZ.carServiceRole && CBZ.carServiceRole(c)) || c._panicT > 0) return; const drives = (c) => c.ai && c.road && !c.abandoned && !c._runaway; if (!drives(a) && !drives(b)) return; if (!drives(a) && !hasPlayer(a) || !drives(b) && !hasPlayer(b)) return; if ((g.wanted | 0) > 1) return; if (far(a.pos) > NEAR) return; const you = hasPlayer(a) || hasPlayer(b), cross = (a.road && onCrossing(a)) || (b.road && onCrossing(b)); if ((cross || CBZ.trafficFull && (a.road && CBZ.trafficFull(a) || b.road && CBZ.trafficFull(b))) && !you) { for (const c of [a, b]) if (c.npcDriver && !c.npcDriver.dead) { say(c.npcDriver, any(SAY.knock, { c: a })[c === a ? 0 : 1], 2.2); break; } return; }          // (on a crossing nobody gets out, nor on a full highway: they shout and drive on. For one scratched door a hundred and seventy cars stood there)
    // whose own speed closed the gap: he ran into the other. Alike: both of them
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1, vel = (c) => (Number.isFinite(c.vx) && Number.isFinite(c.vz) && Math.abs(c.vx) + Math.abs(c.vz) > 0.01 ? [c.vx, c.vz] : [Math.sin(c.heading || 0) * (c.v || 0), Math.cos(c.heading || 0) * (c.v || 0)]), va = vel(a), vb = vel(b), sa = (va[0] * dx + va[1] * dz) / d, sb = -(vb[0] * dx + vb[1] * dz) / d;
    const K = { a: a, b: b, x: x, z: z, t: 0, said: 0, dv: dv, cross: cross, by: sa > sb + 1.2 ? a : sb > sa + 1.2 ? b : null }; if (drives(a)) a._knock = K; if (drives(b)) b._knock = K; knocks.push(K);
  };
  const knocks = [];
  function settle(dt) { for (let i = knocks.length - 1; i >= 0; i--) { const K = knocks[i]; K.t += dt; const still = (c) => Math.abs(c.v || 0) < 0.3 && !(c._crash && c._crash.on) && !(c.wreckT > 0); for (const c of [K.a, K.b]) if (c._knock === K) {
      // off the crossing first, and to the kerb behind it: nobody has words in the middle
      c._goes = false;
      if (K.cross && c.road && K.t < 12) { const r = c.road, s = Math.sign(c.lane) || 1; if (onCrossing(c) || Math.abs(c.pos.x - K.x) + Math.abs(c.pos.z - K.z) < 9) { c._standing = false; c._goes = true; continue; } c._yield = { lat: s * Math.max(0, (r.w || 9) / 2 - half(c).w - 0.3), until: clock() + 1, stop: true }; if (Math.abs(latOf(r, c.pos) - c._yield.lat) > 0.5 && K.t < 9) { c._standing = false; c._goes = true; continue; } }
      c._standing = true; } if (K.t > 1.2 && [K.a, K.b].every((c) => (still(c) && !c._goes) || hasPlayer(c) && Math.abs(c.v || 0) < 2) && [K.a, K.b].every((c) => hasPlayer(c) || far(c.pos) > NEAR || !CBZ.carDriverSoon || CBZ.carDriverSoon(c))) { let n = 0; for (const c of [K.a, K.b]) if (c._knock === K && out(c, "knock", { K: K, o: c === K.a ? K.b : K.a })) n++; if (!n) free(K); knocks.splice(i, 1); } else if (K.t > (K.cross ? 14 : 7) || (K.t > 1.5 && off(K))) { const o = hasPlayer(K.a) ? K.b : hasPlayer(K.b) ? K.a : null, m = o && o._knock === K && K.by && K.by !== o && still(o) ? out(o, "knock", { K: K, o: o === K.a ? K.b : K.a, gone: 1 }) : null; if (!m) free(K); knocks.splice(i, 1); } } }
  // you did not stop at all
  const off = (K) => { const c = hasPlayer(K.a) ? K.a : hasPlayer(K.b) ? K.b : null; return !!c && Math.hypot(c.pos.x - K.x, c.pos.z - K.z) > 11 && Math.abs(c.v || 0) > 3; };
  function free(K) { for (const c of [K.a, K.b]) if (c._knock === K) { c._knock = null; c._goes = false; c._standing = false; } }
  function knock(m, dt) {
    if (m.win || m.gone || hasPlayer(m.o)) return atWindow(m, dt);
    const K = m.K, p = m.p, first = K.a === m.c; if (!m.at) { const dx = p.pos.x - K.x, dz = p.pos.z - K.z, d = Math.hypot(dx, dz) || 1; m.at = { x: K.x + dx / d * 1.3, z: K.z + dz / d * 1.3 }; }
    if (m.T > 26) { m.c._knock = null; return home(m); }
    if (m.ph === "go") { if (walk(m, m.at.x, m.at.z, dt, 0.4) || m.t > 7) { m.ph = "look"; m.t = 0; } }
    else if (m.ph === "look") { stand(m, K.x, K.z, dt); if (m.t > 1.8) { m.ph = "talk"; m.t = 0; } }
    else { const other = men.find((q) => q.K === K && q !== m), to = other ? other.p.pos : { x: K.x, z: K.z }; stand(m, to.x, to.z, dt); const L = any(SAY.knock, { c: K.a }); if (!m.k && m.t > (first ? 0.4 : 3.4)) { m.k = 1; say(p, L[first ? 0 : 1], 2.8); } if (m.k === 1 && m.t > (first ? 6.6 : 7.4)) { m.k = 2; if (first) say(p, any(SAY.part, m), 2.8); } if (m.t > 10) { m.c._knock = null; home(m); } }
  }
  /* ---- AND ONE OF THEM IS YOU. He comes to your window (or to you, if you have got out). What he says
     depends on who ran into whom. You pay, you say sorry, you show him a gun; or you drive off, and then
     he has your plate: he telephones where he stands, and what comes of it is the police's. */
  const later = [], pin = { x: 0, y: 0, z: 0 };           // (later: he waits until he is away from you, and then he calls)
  // (important: he stands beside the glass, at your window, and his words ride its edge; ear: what he shouts after you is meant to reach you)
  function tell(p, t, s, ear) { if (CBZ.speech && CBZ.speech.say) return CBZ.speech.say(p, t, { secs: s || 2.8, ear: ear || 16, important: true }); return say(p, t, s || 2.8); }
  // the answers: over his head, or, when that is not on the glass (you look out of the windscreen, he stands at your door), before your eyes
  const _pv = typeof THREE !== "undefined" ? new THREE.Vector3() : null;
  function overHorn() { if (!CBZ.touchMode || typeof document === "undefined") return null; const P = CBZ.player, b = P && P.driving ? document.getElementById("tvHorn") : null, r = b ? b.getBoundingClientRect() : null; return r && r.width > 4 ? { left: r.left, bottom: r.top - 4 } : null; }
  function pinTo(p) { const cam = CBZ.camera; pin.x = p.pos.x; pin.y = (p.pos.y || 0) + 1.95; pin.z = p.pos.z; if (!cam || !_pv || !cam.updateMatrixWorld) return; cam.updateMatrixWorld(); _pv.set(pin.x, pin.y, pin.z).project(cam); if (_pv.z < 1 && Math.abs(_pv.x) < 0.86 && _pv.y < 0.8 && _pv.y > -0.5) return; _pv.set(0, -0.12, 0.5).unproject(cam).sub(cam.position).normalize(); pin.x = cam.position.x + _pv.x * 6; pin.y = cam.position.y + _pv.y * 6; pin.z = cam.position.z + _pv.z * 6; }
  const cost = (K, c) => { const n = Math.max(40, Math.min(2500, ((c.model && c.model.value) || 9000) * 0.002 * K.dv + 18 * K.dv)); return Math.round(n / 10) * 10; };
  const purse = () => Math.max(0, Math.floor(g.cash || 0)), pay = (n) => { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); };
  let asks = null; for (let i = 0; i < 3; i++) CBZ["roadAnswer" + i] = function () { const A = asks; if (A && A.list[i]) { A.pick = A.list[i].id; return true; } return false; };
  R.asks = () => asks;
  function atWindow(m, dt) {
    const P = CBZ.player, K = m.K, p = m.p, car = m.o; let W = m.win; if (!W) { W = m.win = { ph: m.gone ? "plate" : "walk", t: 0, side: K.by === m.c ? -1 : K.by ? 1 : 0, n: 0, sorry: 0, line: 0 }; W.n = W.side ? cost(K, W.side < 0 ? car : m.c) : Math.max(20, Math.round(cost(K, m.c) / 20) * 10); } W.t += dt;
    const L = (k) => any(YOU[k], m), to = (ph) => { W.ph = ph; W.t = 0; W.line = 0; }, end = () => { asks = null; m.c._knock = null; home(m); }, driving = P.driving && P._vehicle === car, d = Math.hypot(P.pos.x - p.pos.x, P.pos.z - p.pos.z), away = Math.hypot(P.pos.x - K.x, P.pos.z - K.z), talks = W.ph === "walk" || W.ph === "ask";
    if (m.T > 80 || P.dead) return end(); if (W.ph !== "ask") asks = null;
    if (talks && (away > 17 || (driving && Math.abs(car.v || 0) > 4 && d > 6))) { if (W.side === 1) to("plate"); else { tell(p, L("fine"), 2.2); return end(); } }
    if (W.ph !== "gun" && talks && (p.surrender || p._covered)) { tell(p, L("gun"), 2.6); to("gun"); }
    if (W.ph === "walk") {
      let x, z; if (driving) { const s = CBZ.carDoorSpot ? CBZ.carDoorSpot(car) : P.pos; x = s.x; z = s.z; } else { const k = Math.min(1, 1.5 / Math.max(0.1, d)); x = P.pos.x + (p.pos.x - P.pos.x) * k; z = P.pos.z + (p.pos.z - P.pos.z) * k; }
      if (walk(m, x, z, dt, 0.45) || (W.t > 7 && d < 4)) to("ask"); else if (W.t > 14) return end(); return;
    }
    stand(m, P.pos.x, P.pos.z, dt); const calls_ = () => { W.stays = 1; to("plate"); };          // (you are still there: he calls in front of you)
    if (W.ph === "ask") {
      if (d > 5.5) { to("walk"); return; } if (!W.line) { if (W.open) { W.line = 2; W.t = Math.max(W.t, 3); } else { W.line = W.open = 1; tell(p, L(W.side === 1 ? "mine" : W.side ? "his" : "both"), 2.6); } }
      if (W.line === 1 && W.t > 2.8) { W.line = 2; tell(p, W.side === 1 ? "That's $" + W.n + ". Cash, and nobody has to call anybody." : W.side ? "Here. $" + W.n + ". Please don't call anybody." : "$" + W.n + " and I'll see to my side. You see to yours.", 4); }
      if (W.line === 2 && W.t > 11) { W.line = 3; tell(p, L("wait"), 2.6); } if (W.t > 20) { if (W.side === 1) return calls_(); tell(p, L("fine"), 2.2); return end(); }
      if (W.line < 2) return;
      const have = purse(), list = W.side < 0 ? [{ id: "take", t: "Take the $" + W.n }, { id: "kind", t: "Keep it" }] : [have > 0 ? { id: "pay", t: have >= W.n ? "Pay $" + W.n : "Give " + (p.gender === "f" ? "her" : "him") + " your $" + have } : { id: "broke", t: "I have nothing on me" }, W.sorry ? null : { id: "sorry", t: "Say sorry" }].filter(Boolean);
      if (CBZ.cityHasGun && CBZ.cityHasGun()) list.push({ id: "gun", t: "Show " + (p.gender === "f" ? "her" : "him") + " the gun" });
      if (!asks || asks.m !== m) asks = { m: m, list: list, pick: null }; asks.list = list; pinTo(p);
      const glass = overHorn(); if (CBZ.prisonPrompt) for (let i = 0; i < list.length; i++) CBZ.prisonPrompt("knock-" + i, "@roadAnswer" + i, list[i].t, { at: pin, glass: glass, d2: 0.3, key: String(i + 1), bind: true, city: true, group: "knock", stack: "up", row: list.length - 1 - i, quote: true });
      const a = asks.pick; if (!a) return; asks = null; const again = () => { W.sorry = 1; W.t = 3; W.line = 2; tell(p, L("hard"), 2.6); };
      if (a === "pay") { const n = Math.min(have, W.n); pay(-n); p.cash = (p.cash || 0) + n; if (n >= W.n * 0.4) { tell(p, L(n >= W.n ? "paid" : "little"), 2.6); return end(); } W.n = Math.max(10, W.n - n); return purse() ? again() : calls_(); }
      // not a dollar on you: a mild one lets it go, a hard one has the police sort it out
      if (a === "broke") { const hard = (m.c.driver && m.c.driver.aggr != null ? m.c.driver.aggr : 0.4) + K.dv * 0.045 - (W.side ? 0 : 0.3); tell(p, L(hard < 0.55 ? "poor" : "nothing"), 2.8); return hard < 0.55 ? end() : (W.stays = 1, to("plate"), W.line = 1, undefined); }
      if (a === "take") { pay(W.n); tell(p, L("took"), 2.6); return end(); } if (a === "kind") { tell(p, L("kind"), 2.6); return end(); }
      if (a === "sorry") { const hard = (m.c.driver && m.c.driver.aggr != null ? m.c.driver.aggr : 0.4) + K.dv * 0.045 - (W.side ? 0 : 0.3); if (hard < 0.62) { tell(p, L("let"), 2.6); return end(); } return again(); }
      if (a === "gun") { p.surrender = true; p.surrenderT = Math.max(p.surrenderT || 0, 2.2); if (CBZ.cityMarkGunpoint) CBZ.cityMarkGunpoint(p, 2.2); tell(p, L("gun"), 2.6); return to("gun"); } return;
    }
    // hands up; then into his car, and once he is away from you he telephones
    if (W.ph === "gun") { if (W.t > 2.4) { p.surrender = false; p.surrenderT = 0; later.push({ p: p, c: m.c, t: 11, type: "brandishing", n: 45, x: K.x, z: K.z }); return end(); } return; }
    // he has your plate
    if (!W.line) { W.line = 1; tell(p, L(W.stays ? "enough" : "plate"), 2.4, 60); } if (W.t > 1.4) pose(p, "phone"); if (W.line === 1 && W.t > 2.6) { W.line = 2; tell(p, L(W.stays && away < 12 ? "here" : "phone"), 3.4, 30); }
    if (!W.stays && away < 9 && Math.abs(car.v || 0) < 1 && W.t < 6 && !W.back) { W.back = 1; if (!m.gone) { pose(p); tell(p, L("back"), 2.2); W.sorry = 1; return to("walk"); } }
    if (W.t > 6.4) { report(W.stays && away < 12 ? "reckless" : "hit-and-run", 40, K.x, K.z); return end(); }
  }
  function report(type, n, x, z) { if (CBZ.cityCrime) try { CBZ.cityCrime(n, { type: type, x: x, z: z, instant: true }); } catch (e) {} }
  CBZ.onUpdate(36.97, function (dt) { for (let i = later.length - 1; i >= 0; i--) { const q = later[i]; if (q.p.dead || q.p.ko > 0 || q.c.dead) { later.splice(i, 1); continue; } if ((q.t -= dt) <= 0) { report(q.type, q.n, q.x, q.z); later.splice(i, 1); } } });
  CBZ.onUpdate(36.96, function (dt) { if (CBZ.economyMode && CBZ.economyMode() && knocks.length) settle(dt); });

  R.men = men; R.claims = claims; R.half = half;
  R.reset = function () { while (men.length) done(men.pop(), true); knocks.length = claims.length = helped.length = walls.length = shy.length = later.length = 0; asks = null; };
})();
