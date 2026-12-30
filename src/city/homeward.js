/* ============================================================
   city/homeward.js: IN AT HIS OWN DOOR, AND OUT OF IT. (Gang City, Frontier)

   Who lives where, and where he is at an hour, is city/residents.js. The
   street (city/streetlife.js) walks him to his house, and the house
   (city/fitout_house.js, city/fitout_plans.js) has a place for him on the
   sofa, at the table and in his bed. This is the way between them, on his own
   feet, while somebody can see it:

     in     he opens the door, goes in, and sits down where his place is. Go in
            after him and he is there
     out    he gets up, goes to the door and is somebody in the street
     about  from the bed to the table to the sofa, by the rooms and the stair

   THE WAY (way, below) is made of what the house has: its rooms and their doors, its
   own stair, a block's stair core or its lift (city/elevators.js cityLiftSend), the
   corridor, the door of the flat. When nobody sees him none of it is walked: he is
   in, or he is out, as the clock says.

     CBZ.homeward
       enter(ped, key)        he stands before his door: he goes in
       left(ped, key, why)    his place has let go of him -> true: he is ours
       bring(post)            the city's own people whose flat it is, put in it unseen:
                              the body | null: nobody's, make one | false: not now
       dress(ped, key)        his own skin and hair, and what he has on today
       list()                 for tools
   LOAD: after city/residents.js, city/errand.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.residents) return;
  const RS = CBZ.residents, L = [], hyp = Math.hypot, STEP = 0.12;
  const E = function () { return CBZ.cityErrand; }, unseen = function (p) { return !CBZ.leave || CBZ.leave.unseen(p.pos); };
  const upset = function (p) { return p.dead || p.ko > 0 || p.rage || p.surrender || p.state === "fight" || p.state === "flee" && !p._errandTo || p.restraint || p._ladder || p.companion || p.recruited || p.inCar; };
  const inWorld = function (p) { return !!(p && p.pos && p.group && (p.group.parent || p._dormant)); };

  // (one of the city's own: he is never taken off the world, his life is his again)
  const off = function (p, k) { if (RS.body(k) === p) RS.body(k, null); };
  function loose(p, k) { off(p, k); p._res = null; p._home = null; p.staffPost = null; try { if (p._propSeat || p._propBed) CBZ.propStand(p, { instant: true }); } catch (e) {} if (E()) E().free(p); return true; }
  function away(p, k) { if (p._leased) return loose(p, k); off(p, k); p._res = null; if (CBZ.cityUnpostNpc) { try { if (p._propSeat || p._propBed) CBZ.propStand(p, { instant: true }); CBZ.cityUnpostNpc(p); } catch (e) {} } }
  function rec(p, k, ph, shop) {
    for (let i = L.length - 1; i >= 0; i--) if (L[i].p === p) L.splice(i, 1);
    const q = RS.parse(k), lot = shop || q && RS.lotOf(q.h), w = !lot || !E() ? null : !shop && q.h.kind === "room" && RS.roomWay ? RS.roomWay(q.h) || E().wayIn(lot) : E().wayIn(lot); if (!q || !E()) return null;
    const r = { p: p, k: k, q: q, w: w, ph: ph, t: 0, hid: 0, post: null, pts: null, i: 0, leg: 0, ride: null, shop: shop || null }; L.push(r); if (lot && !shop) p._digs = lot; if (!shop && q.h.U && CBZ.cityKeys && CBZ.cityKeys.givePed) try { CBZ.cityKeys.givePed(p, w && w.key || q.h.id, "Key to " + (w && w.label || q.h.U.label || "the flat")); } catch (e) {} r.y0 = lot && lot.building.oy || 0;      // (the door knows him: city/plots.js)
    RS.body(k, p); return r;
  }
  function enter(p, k) { const r = rec(p, k, "door"); if (!r) return false; if (!r.w) { L.splice(L.indexOf(r), 1); return false; } p.staffPost = null; p.moveOrder = null; E().hold(p); return true; }

  function left(p, k, why, shop) {
    if (!p || p.dead) return false; if (upset(p)) return true;          // (whatever has come up, he is about, and he is one man)
    if (!inWorld(p)) { off(p, k); return false; }
    if (why !== "gone" || unseen(p)) { away(p, k); return true; }
    const lying = !!p._propBed; try { if ((p._propSeat || p._propBed) && CBZ.propStand) CBZ.propStand(p); } catch (e) {}
    p.staffPost = null; const r = rec(p, k, "up", shop); if (!r) return false; r.wait = lying ? 2.2 : 1.1; return true;
  }

  // his place in the house at this hour, if nobody has it
  function place(r) {
    const P = CBZ.cityStaffPosts ? CBZ.cityStaffPosts() : [];
    for (const p of P) if (p.res === r.k && !p.ped && !p.lost) { let ok = false; try { ok = !p.alive || p.alive({ ped: r.p }); } catch (e) { ok = false; } if (ok) return p; }
    return null;
  }

  // ---------------------------------------------------------------- the way through the house
  // a building's own metres and the world's (one on a crooked street is turned)
  function frame(b) { const a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), ox = b.ox || 0, oz = b.oz || 0; return { out: function (x, z) { return { x: ox + x * c + z * s, z: oz - x * s + z * c }; }, inn: function (x, z) { const dx = x - ox, dz = z - oz; return { x: dx * c - dz * s, z: dx * s + dz * c }; } }; }
  /* From one point of a storey of a house to another by its doorways (city/house_plan.js): the points either side of each. */
  function byRooms(b, W, y, from, to) {
    const plan = b._house, F = plan && plan.F; if (!F) return []; const by = Number.isFinite(b.oy) ? b.oy : 0; let fl = null, bd = 1.6; for (const f of plan.floors) { const d = Math.abs(by + f.y - y); if (d < bd) { bd = d; fl = f; } } if (!fl) return [];
    const O = F.P(0, 0), D = F.P(1, 0), T = F.P(0, 1), rooms = fl.rooms || [], dt = function (q) { const l = W.inn(q.x, q.z), x = l.x - O.x, z = l.z - O.z; return [x * (D.x - O.x) + z * (D.z - O.z), x * (T.x - O.x) + z * (T.z - O.z)]; };
    const at = function (d, t, m) { return rooms.find(function (r) { return d > r.d0 - m && d < r.d1 + m && t > r.t0 - m && t < r.t1 + m; }) || null; }, A = dt(from), Z = dt(to), a = at(A[0], A[1], 0.1), z = at(Z[0], Z[1], 0.1); if (!a || !z || a === z) return [];
    const ports = []; for (const r of rooms) for (const q of r.doors || []) {
      const fb = q.wall === "front" || q.wall === "back", w = fb ? (q.wall === "front" ? r.d0 : r.d1) : q.wall === "lo" ? r.t0 : r.t1, s = q.wall === "front" || q.wall === "lo" ? 1 : -1, near = fb ? [w + s * 0.6, q.a] : [q.a, w + s * 0.6], far = fb ? [w - s * 0.7, q.a] : [q.a, w - s * 0.7], o = at(far[0], far[1], 0.02);
      if (o && o !== r) ports.push({ a: r, b: o, pa: near, pb: far });
    }
    const prev = new Map([[a, null]]), Q = [a]; while (Q.length && !prev.has(z)) { const r = Q.shift(); for (const p of ports) { const n = p.a === r ? p.b : p.b === r ? p.a : null; if (n && !prev.has(n)) { prev.set(n, { r: r, i: p.a === r ? p.pa : p.pb, o: p.a === r ? p.pb : p.pa }); Q.push(n); } } }
    const L = []; for (let r = z; prev.get(r); r = prev.get(r).r) { const e = prev.get(r); L.unshift(e.i, e.o); } return L.map(function (q) { const l = F.P(q[0], q[1]); return W.out(l.x, l.z); });
  }
  // from the way out of the core or the lift to the door of a flat, and in at it as far as its living room
  function byCorridor(b, W, h, from) {
    const U = h.U, S = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null, f = S && S.floors ? S.floors[h.floor] : null, C = f && f.info && f.info.corridor, L = []; if (!U || !U.door) return L;
    const d = U.door, l = W.inn(from.x, from.z), pt = function (x, z) { L.push(W.out(x, z)); }; if (C) { const c = (C.cLo + C.cHi) / 2; if (C.alongX) { pt(l.x, c); pt(d.x, c); } else { pt(c, l.z); pt(c, d.z); } }
    pt(d.x - U.inX * 0.75, d.z - U.inZ * 0.75); pt(d.x + U.inX * 0.8, d.z + U.inZ * 0.8); const R = U.plan && U.plan.living; if (R) { const m = Math.max(0.9, Math.min(R.d1 - 0.3, R.d0 + 0.35)); pt(d.x + U.inX * m, d.z + U.inZ * m); } return L;
  }
  // through a house: its rooms and their doors on one storey, its own stair between two. null: there is no way
  function houseWay(b, from, to) {
    const W = frame(b); if (Math.abs(to.y - from.y) <= 1.2) return byRooms(b, W, from.y, from, to).concat([to]);
    const S = CBZ.stairs && CBZ.stairs.route ? CBZ.stairs.route(from, to) : null; if (!S || !S.length) return null; const st = S.slice(0, -1); if (!st.length) return null;
    return byRooms(b, W, from.y, from, st[0]).concat(st.map(function (q) { return { x: q.x, z: q.z, stair: true }; }), byRooms(b, W, to.y, st[st.length - 1], to), [to]);
  }
  function way(r, from, to) {
    const lot = RS.lotOf(r.q.h), b = lot && lot.building; if (!b) return [to]; const W = frame(b), up = Math.abs(to.y - from.y) > 1.2, flat = r.q.h.kind === "flat" || r.q.h.kind === "room" && !!(r.q.h.U && r.q.h.U.door && !r.q.h.motel), hi = to.y > from.y ? to : from, lo = hi === to ? from : to;
    if (b._house && !flat) return houseWay(b, from, to);
    if (flat && !up && r.q.h.U) { const U = r.q.h.U, l = W.inn(from.x, from.z), inside = l.x > U.x0 && l.x < U.x1 && l.z > U.z0 && l.z < U.z1; if (!inside) return byCorridor(b, W, r.q.h, from).concat([to]); }
    if (!flat || !up) return [to];
    // a block: the lift if it stops there and it is some way up, else the stair
    let head = null, foot = null, mid = null, lift = -1; const core = b._stairCore, tops = b.floorTops || [], k = r.q.h.floor;
    if (k > 2 || !core) for (let i = 1; i < 60 && CBZ.cityLiftLanding; i++) { const q = CBZ.cityLiftLanding(lot, i); if (!q) break; if (Math.abs(q.y - hi.y) < 1) { lift = i; head = q.out; foot = CBZ.cityLiftLanding(lot, 0).out; } }
    if (lift < 0) { if (!core || !core.route || !(tops.length > k)) return null; const R = core.route(0, k); if (R.length < 2) return null; foot = R[0]; head = R[R.length - 1]; mid = R.map(function (q) { return { x: q.x, z: q.z, stair: true }; }); }
    const above = byCorridor(b, W, r.q.h, head), F0 = { x: foot.x, z: foot.z, nav: true };
    if (hi === to) return [F0].concat(mid || [{ lift: lift, x: head.x, z: head.z }], above, [to]);
    return above.reverse().concat(mid ? mid.reverse() : [{ x: head.x, z: head.z }, { lift: 0, x: foot.x, z: foot.z }], [F0, Object.assign({ nav: true }, to)]);
  }
  /* Point after point. True when he is there; null when it cannot be done (the caller has him stand till nobody looks) */
  function walk(r, near) {
    const p = r.p, L = r.pts; if (!L) return null; const q = L[r.i]; if (!q) return true; const last = r.i === L.length - 1;
    if (q.lift != null) {
      if (r.ride) { if (!r.ride.done) return false; const ok = r.ride.phase === "done"; r.ride = null; if (ok) { r.i++; r.leg = 0; return false; } return null; }
      r.leg += STEP; const lot = RS.lotOf(r.q.h); r.ride = lot && CBZ.cityLiftSend ? CBZ.cityLiftSend(lot, p, q.lift, { speed: 1.6 }) : null; if (r.ride) p._occupyY = 0; else E().stand(p); return !r.ride && r.leg > 20 ? null : false;
    }
    const d = hyp(p.pos.x - q.x, p.pos.z - q.z); if (d < (last ? near : q.stair ? 0.55 : q.nav ? 0.9 : 0.45)) { r.i++; r.leg = 0; return last; }
    r.leg += STEP; if (last && r.leg > 7 && d < 1.7) { r.i++; return true; } if (r.leg > 6 + d * 2.5 && r.leg > 14) return null;
    // a desk or a sofa in the way: past it on one side, and if that is shut on the other
    if (r.si !== r.i || d < r.sd - 0.12) { r.si = r.i; r.sd = d; r.st = 0; } else if ((r.st += STEP) > 0.8 && !q.stair && !q.nav && (r.round || 0) < 6) {
      while (L[r.i] && L[r.i].round) L.splice(r.i, 1); const g = L[r.i], n = r.round = (r.round || 0) + 1, gd = hyp(g.x - p.pos.x, g.z - p.pos.z) || 1, ux = (g.x - p.pos.x) / gd, uz = (g.z - p.pos.z) / gd, w = (n & 1 ? 1 : -1) * (n < 3 ? 1.5 : 2.3), x = p.pos.x - uz * w, z = p.pos.z + ux * w;
      L.splice(r.i, 0, { x: x, z: z, round: 1 }, { x: x + ux * Math.min(2, gd), z: z + uz * Math.min(2, gd), round: 1 }); r.si = -1; r.leg = 0; return false;
    }
    if (q.stair && p._occupyY > 0.2 && CBZ.cityFloorPed) CBZ.cityFloorPed(p, 0);
    if (q.nav && Math.abs(p.pos.y || 0) < 1.2) { E().go(p, q.x, q.z); return false; }
    E().hold(p); p._errandTo = null; p.state = "walk"; p._keepThrough = true; p.moveOrder = { x: q.x, z: q.z, speed: r.speed || 1.35, stop: 0.2, leg: !last, t: CBZ.now || 1 }; return false;
  }
  function sit(r, p) {
    const m = r.p, bed = p.bed, seat = p.seat; if (p.floorY > 0.2 && CBZ.cityFloorPed) CBZ.cityFloorPed(m, p.floorY); m.controlled = false; m._navOk = false; m.moveOrder = null; m._errandTo = null; m._keepThrough = false; m.path = null; m.state = "idle";
    if (!bed && !seat) m.staffPost = { x: p.x, z: p.z, face: p.face };
    else if (!(bed ? CBZ.propSleep(m, bed) : CBZ.propSit(m, seat))) return false;
    return CBZ.cityStaffTake(p, m);
  }
  const drop = function (r, i) { L.splice(i, 1); const m = r.p; if (r.ride && r.ride.cancel) r.ride.cancel(); if (m && !m.dead) { m.controlled = false; m._navOk = false; m.moveOrder = null; m._errandTo = null; m._keepThrough = false; } };
  function step(r, i, d) {
    const p = r.p, w = r.w; r.t += d;
    if (!inWorld(p) || p._res !== r.k || p.dead) { L.splice(i, 1); return; }
    if (upset(p)) { drop(r, i); return; }                    // (something else has come up: he is his own man, and has one body still)
    const hid = unseen(p); r.hid = hid ? r.hid + d : 0;
    if (r.ph === "up") {
      if (r.t < r.wait || CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)) return; const a = RS.at(r.q.h, r.q.i); r.ph = a.in && !r.shop ? "in" : "out"; r.t = 0; E().hold(p); return;
    }
    // nobody sees him: he is where he was going (behind the doors of the lift he is still riding it)
    if (r.hid > (r.ph === "door" ? 0.6 : 1.4) && !r.ride) { L.splice(i, 1); away(p, r.k); return; }
    if (r.ph === "door") {
      const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz; if (n > 1.1) { r.ph = "in"; r.t = 0; return; }
      if (r.t > (w.street ? 70 : 14)) { E().stand(p); return; }                 // (somebody stands in his door)
      if (n < -4 && hyp(p.pos.x - w.out.x, p.pos.z - w.out.z) > 1.2) E().go(p, w.out.x, w.out.z); else E().through(p, w.inside, 1.4, w); return;
    }
    const here = { x: p.pos.x, y: p.pos.y || 0, z: p.pos.z };
    if (r.ph === "in") {
      if (!r.post || r.post.ped || (r.ask = (r.ask || 0) - d) <= 0) {
        const had = r.post; r.post = place(r); r.ask = 1;
        if (r.post && r.post !== had) { r.t = 0; const o = r.post, f = o.face || 0, s = o.seat && !o.bed ? 0.62 : 0; r.near = o.bed ? 1.5 : o.seat ? 0.6 : 0.35; const to = { x: o.x + Math.sin(f) * s, y: o.floorY || 0, z: o.z + Math.cos(f) * s };
          if (r.pts && r.i < r.pts.length && r.pts.y != null && Math.abs(r.pts.y - to.y) < 1) { r.pts.push(to); }      // (on his way up there already)
          else { r.i = 0; r.leg = 0; r.pts = way(r, here, to); if (r.pts) r.pts.y = to.y; } }
      }
      if (!r.post) {                                            // (his flat is not made yet: up to its door, where it will be)
        const U = r.q.h.U, b = RS.lotOf(r.q.h); if (U && U.door && b && !r.up && r.q.h.kind === "flat") { const o = frame(b.building).out(U.door.x + U.inX, U.door.z + U.inZ); r.up = true; r.i = 0; r.leg = 0; r.pts = way(r, here, { x: o.x, y: U.y || 0, z: o.z }); r.near = 0.6; if (r.pts) r.pts.y = U.y || 0; }
        if (r.up && r.pts && r.i < r.pts.length) { if (walk(r, r.near) === null) r.pts = null; } else E().stand(p); return;
      }
      const ok = walk(r, r.near); if (ok === null) { E().stand(p); return; } if (!ok) return;
      if (sit(r, r.post)) L.splice(i, 1); else { r.post = null; E().stand(p); } return;
    }
    // out
    if (!w) { E().stand(p); return; }
    if (!r.down) { r.down = true; r.i = 0; r.leg = 0; r.pts = r.shop ? [{ x: w.inside.x, z: w.inside.z, nav: true }] : way(r, here, { x: w.inside.x, y: r.y0 || 0, z: w.inside.z }); }
    if (r.pts && r.i < r.pts.length) { const ok = walk(r, 0.8); if (ok === null) r.pts = null; if (ok !== true) return; r.t = 0; }
    if (!r.pts) { E().stand(p); return; }
    const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz;
    if (n < -1.6) {
      if (w.street && hyp(p.pos.x - w.street.x, p.pos.z - w.street.z) > 1.4 && r.t < 40) { E().go(p, w.street.x, w.street.z); return; }      // (over the court of a motel to the road)
      drop(r, i); p._home = null; if (p._leased) { loose(p, r.k); return; }
      if (!r.shop && CBZ.homeward.drives && CBZ.homeward.drives(p, r.k)) return;
      if (CBZ.streetLife && CBZ.streetLife.join && CBZ.streetLife.join(p, r.k)) return; if (CBZ.leave) CBZ.leave.go(p, { tag: "home", away: 20, remove: function (b) { away(b, r.k); } }); return;
    }
    E().through(p, w.out, 1.4, w);
  }
  let acc = 0;
  CBZ.onUpdate(41.88, function (dt) {
    if (!L.length) return; if (!CBZ.game || CBZ.game.mode !== "city" || !E()) { L.length = 0; return; }
    if ((acc += Math.min(0.1, dt || 0)) < STEP) return; const d = acc; acc = 0; for (let i = L.length - 1; i >= 0; i--) step(L[i], i, d);
  });

  /* The city's own named people live in the flats they have taken (city/housing.js). One of them who should be at home
     by now, whom nobody sees and nobody needs, is: himself, not somebody like him. */
  function bring(post) {
    const q = RS.parse(post.res), w = q && !q.i ? RS.who(q.h, 0) : null, p = w && w.ped; if (!p) return null;
    if (p.dead || !inWorld(p) || p._parked) return p.dead ? false : null; if (p.vendor || p._venueStaff) return false;
    if (!E() || !(p.enterT > 0 && p.pos) && !E().fit(p) || !unseen(p) || CBZ.npcMintSafe && !CBZ.npcMintSafe(post.x, post.z, 6)) return false;
    if (p._dormant && CBZ.cityPersonWake) CBZ.cityPersonWake(p); const was = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
    p.enterT = 0; p.path = null; p.finalGoal = null; p.pos.set(post.x, post.floorY || 0, post.z); if (CBZ.bodyTeleported) CBZ.bodyTeleported(p); if (p.group) p.group.visible = true;
    const bed = post.bed, seat = post.seat; if (!bed && !seat) p.staffPost = { x: post.x, z: post.z, face: post.face };
    else if (!(bed ? CBZ.propSleep(p, bed, { instant: true }) : CBZ.propSit(p, seat, { instant: true }))) { p.pos.set(was.x, was.y, was.z); return false; }
    RS.body(post.res, p); return p;
  }

  /* AT WORK. The keeper of a shop is there anyhow (city/keepers.js). Whoever else works in it stands in it, two at the
     most, while it is open and he has his hours, for as long as the player is near enough to look in. */
  const HANDS = /^(food|store|bar|clothing|electronics|hardware|pharmacy|pawn|guns|barber|gym|chop|jewelry|eyewear|shoes)$/, SHIFT = new Map();
  function crew(lot, L) {
    const b = lot.building, w = E().wayIn(lot); if (!w || !b.door) return L; const K = RS.staffOf(lot).filter(function (q) { return RS.alive(q[0], q[1]); }).slice(0, 2);
    const W = frame(b), spots = []; for (const m of [1.6, 2.6, 3.6]) for (const s of [2, -2, 3, -3, 1.2, -1.2]) spots.push({ x: w.inside.x + w.nx * m - w.nz * s, z: w.inside.z + w.nz * m + w.nx * s, s: s });
    for (const [h, i, o] of K) {
      const at = spots.findIndex(function (q) { const l = W.inn(q.x, q.z), v = b.vendorSpot; return Math.abs(l.x) < b.w / 2 - 0.7 && Math.abs(l.z) < b.d / 2 - 0.7 && (!b.clearFloorPoint || b.clearFloorPoint(l.x, l.z, 0.45, 0)) && (!v || hyp(v.x - q.x, v.z - q.z) > 1.6); }); if (at < 0) break;
      const q = spots.splice(at, 1)[0], k = RS.key(h, i), who = RS.who(h, i), y = b.oy || 0;
      L.push(CBZ.cityStaffPost({ venue: "shift", id: "shift:" + k, res: k, job: o.job, x: q.x, z: q.z, face: Math.atan2(-w.nx, -w.nz) + (q.s > 0 ? 0.5 : -0.5), near: 70, far: 110, opts: { name: who.name || undefined, gender: who.gender, seed: "tenant:" + h.id + (i ? ":" + i : ""), archetype: "worker", floorY: y },
        after: function (p) { dress(p, k); }, release: function (p, why) { return left(p, k, why, lot); },
        alive: function (p) { if (SHIFT.get(lot) !== L || b._down || lot.demolished || b.group && !b.group.parent) return false; const m = RS.body(k); if (m && !(p && p.ped && p.ped === m)) return false; return RS.alive(h, i) && RS.at(h, i).what === "work" && !(CBZ.shopNight && CBZ.shopNight.shut && CBZ.shopNight.shut(lot)); } }));
    }
    return L;
  }
  let shiftT = 0;
  CBZ.onUpdate(41.89, function (dt) {
    if ((shiftT += dt || 0) < 1.7 || !CBZ.game || CBZ.game.mode !== "city" || !E() || !CBZ.cityStaffPost) return; shiftT = 0;
    const P = CBZ.player && CBZ.player.pos, A = CBZ.city && CBZ.city.arena; if (!P || !A) return; let made = 0;
    for (const l of SHIFT.keys()) if (hyp(l.cx - P.x, l.cz - P.z) > 130) { const L = SHIFT.get(l); SHIFT.delete(l); if (L.length && CBZ.cityStaffUnpost) CBZ.cityStaffUnpost(L); }
    for (const l of A.shopLots || []) { if (made) break; const b = l && l.building; if (!RS.staffOf(l)) break; if (!b || !b.group || SHIFT.has(l) || !HANDS.test(l.kind || "") || hyp(l.cx - P.x, l.cz - P.z) > 90) continue; made = 1; const L = []; SHIFT.set(l, L); crew(l, L); }
  });

  function dress(p, k) {
    const q = RS.parse(k); if (!q || q.i >= 10 || !p.char || p._leased || !CBZ.paintPerson || !CBZ.streetLife || !CBZ.streetLife.lookOf) return; if (RS.met(k)) p.nameKnown = true;
    const look = CBZ.streetLife.lookOf(k); if (look == null) return;
    // (nobody has seen him yet: his clothes a piece at a time, and he shows himself in them: peds.js cityTailorLook, dressed)
    const on = function () { CBZ.paintPerson(p, look, k); }; try { if (p._spawnHidden && CBZ.cityTailorLook) CBZ.cityTailorLook(p, on); else on(); } catch (e) {}
  }
  /* THE ROOMS OF A HOUSE in the world's metres: [{ type, label, k, x, y, z, w, d, r }], x and z its middle (city/takeover.js: where
     somebody hides, where his men stand) */
  function roomsOf(b) {
    const plan = b && b._house, F = plan && plan.F; if (!F) return []; const W = frame(b), by = Number.isFinite(b.oy) ? b.oy : 0, L = [];
    for (const f of plan.floors) for (const r of f.rooms || []) { const at = function (d, t) { const l = F.P(d, t); return W.out(l.x, l.z); }, m = at((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2); L.push({ type: r.type, label: r.label || r.type, k: f.k, x: m.x, y: by + f.y, z: m.z, w: r.t1 - r.t0, d: r.d1 - r.d0, at: at, r: r }); }
    return L;
  }
  CBZ.homeward = { houseWay: houseWay, walk: walk, roomsOf: roomsOf, enter: enter, left: left, bring: bring, dress: dress, rec: rec, list: function () { return L.map(function (r) { return { name: r.p.name, key: r.k, ph: r.ph, t: +r.t.toFixed(1), post: r.post && r.post.id }; }); } };
})();
