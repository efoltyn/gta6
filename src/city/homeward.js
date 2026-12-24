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
     about  from the bed to the table to the sofa, on one floor

   Upstairs, or over a hall with a lift in it, he stands where he has come to till
   nobody looks. When nobody sees him none of this is walked: he is in, or he is
   out, as the clock says.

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
  function rec(p, k, ph) {
    for (let i = L.length - 1; i >= 0; i--) if (L[i].p === p) L.splice(i, 1);
    const q = RS.parse(k), lot = q && RS.lotOf(q.h), w = lot && E() ? E().wayIn(lot) : null; if (!q || !E()) return null;
    const r = { p: p, k: k, q: q, w: w, ph: ph, t: 0, hid: 0, post: null }; L.push(r); if (lot) p._digs = lot;      // (the door knows him: city/plots.js)
    RS.body(k, p); return r;
  }
  function enter(p, k) { const r = rec(p, k, "door"); if (!r) return false; if (!r.w) { L.splice(L.indexOf(r), 1); return false; } p.staffPost = null; p.moveOrder = null; E().hold(p); return true; }

  function left(p, k, why) {
    if (!p || p.dead) return false; if (upset(p)) return true;          // (whatever has come up, he is about, and he is one man)
    if (!inWorld(p)) { off(p, k); return false; }
    if (why !== "gone" || unseen(p)) { away(p, k); return true; }
    const lying = !!p._propBed; try { if ((p._propSeat || p._propBed) && CBZ.propStand) CBZ.propStand(p); } catch (e) {}
    p.staffPost = null; const r = rec(p, k, "up"); if (!r) return false; r.wait = lying ? 2.2 : 1.1; return true;
  }

  // his place in the house at this hour, if it is on this floor and nobody has it
  function place(r) {
    const P = CBZ.cityStaffPosts ? CBZ.cityStaffPosts() : [], y = r.p.pos.y || 0;
    for (const p of P) if (p.res === r.k && !p.ped && !p.lost && (p.floorY == null || Math.abs(p.floorY - y) < 1.2)) { let ok = false; try { ok = !p.alive || p.alive({ ped: r.p }); } catch (e) { ok = false; } if (ok) return p; }
    return null;
  }
  function sit(r, p) {
    const m = r.p, bed = p.bed, seat = p.seat; m.controlled = false; m._navOk = false; m.moveOrder = null; m._errandTo = null; m._keepThrough = false; m.path = null; m.state = "idle";
    if (!bed && !seat) m.staffPost = { x: p.x, z: p.z, face: p.face };
    else if (!(bed ? CBZ.propSleep(m, bed) : CBZ.propSit(m, seat))) return false;
    return CBZ.cityStaffTake(p, m);
  }
  const drop = function (r, i) { L.splice(i, 1); const m = r.p; if (m && !m.dead) { m.controlled = false; m._navOk = false; m.moveOrder = null; m._errandTo = null; m._keepThrough = false; } };
  const floorOf = function (r) { return Math.abs((r.p.pos.y || 0) - (CBZ.floorAt && r.w ? CBZ.floorAt(r.w.inside.x, r.w.inside.z, r.p.pos.y) || 0 : r.p.pos.y || 0)) < 1.3; };

  function step(r, i, d) {
    const p = r.p, w = r.w; r.t += d;
    if (!inWorld(p) || p._res !== r.k || p.dead) { L.splice(i, 1); return; }
    if (upset(p)) { drop(r, i); return; }                    // (something else has come up: he is his own man, and has one body still)
    const hid = unseen(p); r.hid = hid ? r.hid + d : 0;
    if (r.ph === "up") {
      if (r.t < r.wait || CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)) return; const a = RS.at(r.q.h, r.q.i); r.ph = a.in ? "in" : "out"; r.t = 0; E().hold(p); return;
    }
    // nobody sees him: he is where he was going
    if (r.hid > (r.ph === "door" ? 0.6 : 1.4)) { L.splice(i, 1); away(p, r.k); return; }
    if (r.ph === "door") {
      const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz; if (n > 1.1) { r.ph = "in"; r.t = 0; return; }
      if (r.t > 14) { E().stand(p); return; }                 // (somebody stands in his door)
      if (n < -4 && hyp(p.pos.x - w.out.x, p.pos.z - w.out.z) > 1.2) E().go(p, w.out.x, w.out.z); else E().through(p, w.inside, 1.4, w); return;
    }
    if (r.ph === "in") {
      if (!r.post || r.post.ped || (r.ask = (r.ask || 0) - d) <= 0) { const had = r.post; r.post = place(r); r.ask = 1; if (r.post && r.post !== had) r.t = 0; }
      if (!r.post || r.t > 40) { E().stand(p); return; }
      const f = r.post.face || 0, s = r.post.bed || !r.post.seat ? 0 : 0.62, x = r.post.x + Math.sin(f) * s, z = r.post.z + Math.cos(f) * s, dd = hyp(p.pos.x - x, p.pos.z - z), near = r.post.bed ? 1.5 : r.post.seat ? 0.75 : 0.35;
      if (dd > near && !(r.t > 9 && dd < 1.7)) { E().go(p, x, z); return; }
      if (sit(r, r.post)) L.splice(i, 1); else { r.post = null; E().stand(p); } return;
    }
    // out
    if (!w || !r.floor && !(r.floor = floorOf(r)) || r.t > 45) { E().stand(p); return; }
    const n = (p.pos.x - w.door.x) * w.nx + (p.pos.z - w.door.z) * w.nz;
    if (n < -1.6) { drop(r, i); p._home = null; if (p._leased) { loose(p, r.k); return; } if (CBZ.streetLife && CBZ.streetLife.join && CBZ.streetLife.join(p, r.k)) return; if (CBZ.leave) CBZ.leave.go(p, { tag: "home", away: 20, remove: function (b) { away(b, r.k); } }); return; }
    if (n > 1.4 && hyp(p.pos.x - w.inside.x, p.pos.z - w.inside.z) > 0.8 && !r.thru) E().go(p, w.inside.x, w.inside.z); else { r.thru = true; E().through(p, w.out, 1.4, w); }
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

  function dress(p, k) {
    const q = RS.parse(k); if (!q || q.i >= 10 || !p.char || p._leased || !CBZ.paintPerson || !CBZ.streetLife || !CBZ.streetLife.lookOf) return; if (RS.met(k)) p.nameKnown = true;
    const look = CBZ.streetLife.lookOf(k); if (look != null) try { CBZ.paintPerson(p, look); } catch (e) {}
  }
  CBZ.homeward = { enter: enter, left: left, bring: bring, dress: dress, list: function () { return L.map(function (r) { return { name: r.p.name, key: r.k, ph: r.ph, t: +r.t.toFixed(1), post: r.post && r.post.id }; }); } };
})();
