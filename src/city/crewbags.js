/* CBZ.crewBags: ONE OF YOURS, AND THE MONEY.

   A man told to see to the bags (CBZ.followerOrder "bags", or by himself while
   a place is being held, city/stickup.js) does what you would, with the same
   hands (city/moneywork.js): what lies loose on a counter or stands on a
   strongroom's shelves goes into a bag, the bag is shut and shouldered, walked
   out to the car and put in the trunk, and he comes back for the next. Nobody
   goes for what somebody else is at. Out of sight the same things take the
   same time; there is only nobody to be shown them. Shot, he falls and the bag
   falls off him, with what was in it in it.

     CBZ.crewBags.tick(ped, job, dt)   his order, every frame (city/boarding.js);
                                       false: there is nothing left to do
     CBZ.crewBags.take(ped, bag)       shut it and get it onto his shoulder
     CBZ.crewBags.drop(ped, hard)      set it down (hard: it falls off him) -> bag
     CBZ.crewBags.aboard(ped, veh)     he got in with it
     CBZ.crewBags.left(lot, who)       how many there is work for in this place

   job (ped._cbzBag): {lot   where the money is, to  the car it goes to,
     goal {kind, ref, x, z, near}  what he is on his way to, at  what he is at,
     fill  the bag he is filling, out  he is on his way out with it} */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const CB = CBZ.crewBags = CBZ.crewBags || {};
  const TALLY = CB.tally = { carried: 0, stowed: 0, fell: 0 };
  const hyp = function (ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); };
  const B = function () { return CBZ.cashBags; };
  const workOf = function (p) { return CBZ.verbs && CBZ.verbs.workOf ? CBZ.verbs.workOf(p) : null; };
  const on = [];                                           // the men with one on their shoulder

  /* ---- whose is what ---- */
  function claimed(ref, p) {
    const q = ref._for, j = q && q !== p && !q.dead && q._cbzBag;
    return !!(j && (j.goal && j.goal.ref === ref || j.at === ref && workOf(q)));
  }
  function filledBy(bag, p) {                              // somebody else's open bag, his or yours
    if (bag._by && bag._by !== p) return true;
    const q = bag._filler;
    if (q && q !== p && !q.dead && q._cbzBag && q._cbzBag.fill === bag) return true;
    const P = CBZ.player;
    return !!(bag.open && q !== p && P && !P.dead && hyp(bag.x, bag.z, P.pos.x, P.pos.z) < 2.6);
  }
  const lies = function (b) { return !(b.dead || b.carried || b.air || b._cbzBy || b.car || b.goods); };

  // he could not get at it: not again for a while, and not for ever
  function skip(job, ref) { job.skip = ref; job.skipT = (CBZ.now || 0) + 5000; job.fails = (job.fails || 0) + 1; }
  function skipped(job, ref) { return job.fails > 8 || job.skip === ref && (CBZ.now || 0) < job.skipT; }

  /* ---- what there is to do: the money of the place he is in ---- */
  function lotOf(p, job) {
    if (job.lot) return job.lot;
    const at = CBZ.cityNav && CBZ.cityNav.indoorLotAt, P = CBZ.player;
    return job.lot = at ? at(p.pos.x, p.pos.z) || P && at(P.pos.x, P.pos.z) || null : null;
  }
  function room(lot) { const v = lot && lot._vaultRoom; return v && v.open && v.stock && v.kind === "bank" ? v : null; }
  const RANGE = 44;
  function heaps(p, job, each) {
    const P = CBZ.player.pos, L = B().list();
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.style !== "loose" || !lies(b) || !(b.amount > 0) || skipped(job, b) || claimed(b, p)) continue;
      if (Math.min(hyp(b.x, b.z, p.pos.x, p.pos.z), hyp(b.x, b.z, P.x, P.z)) < RANGE) each(b);
    }
  }
  // the nearest money that is in no bag
  function store(p, job) {
    let best = null, bd = 1e9;
    const v = room(lotOf(p, job)), t = v && CBZ.cityVaultTray ? CBZ.cityVaultTray(v, p.pos.x, p.pos.z, 99, p, function (q) { return skipped(job, q) || claimed(q, p); }) : null;
    if (t) {
      const s = CBZ.cityVaultStand(t, p.pos);
      bd = hyp(s.x, s.z, p.pos.x, p.pos.z); best = { kind: "tray", ref: t, x: s.x, z: s.z, near: 1.0 };
    }
    heaps(p, job, function (b) {
      const S = CBZ.moneyWork.pile(b, p.pos), x = b.x - S.fx * (S.edge + 0.55), z = b.z - S.fz * (S.edge + 0.55), d = hyp(x, z, p.pos.x, p.pos.z);
      if (d < bd) { bd = d; best = { kind: "heap", ref: b, x: x, z: z, near: 0.9 }; }
    });
    return best;
  }
  // the nearest bag that is ready to go
  function ready(p, job) {
    const P = CBZ.player.pos, L = B().list();
    let best = null, bd = RANGE;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.style === "loose" || !lies(b) || !(b.amount > 0) || skipped(job, b) || claimed(b, p) || filledBy(b, p)) continue;
      const d = Math.min(hyp(b.x, b.z, p.pos.x, p.pos.z), hyp(b.x, b.z, P.x, P.z) + 6);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  const bagGoal = function (b) { return { kind: "bag", ref: b, x: b.x, z: b.z, near: 1.25 }; };
  function next(p, job) {
    const mine = job.fill && lies(job.fill) ? job.fill : (job.fill = null), full = mine && B().fill(mine) >= 1;
    if (!mine && job.leave) return null;                   // (they are leaving: not one more)
    if (mine && (full || job.out)) return bagGoal(mine);
    if (!mine) { const b = ready(p, job); if (b) return bagGoal(b); }
    if (job.out) return null;
    const s = store(p, job);
    // (his own bag goes along the floor to what is next to it, over his shoulder to what is not)
    if (s && (!mine || hyp(s.x, s.z, mine.x, mine.z) < 3.2)) return s;
    if (mine) return mine.amount > 0 ? bagGoal(mine) : s;
    return s;
  }
  function still(G, p) {                                   // is it still there to go for
    const r = G.ref;
    if (G.kind === "tray") return !!(r.v.stock && r.v.stock.cash[r.id] > 0 && r.v.trays[r.id] === r && !(r.by && r.by !== p && !r.by.dead));
    return lies(r) && r.amount > 0 && (G.kind === "heap" || !filledBy(r, p));
  }
  CB.left = function (lot, who) {
    const job = { lot: lot }, p = who || { pos: CBZ.player.pos };
    let n = 0;
    const v = room(lot);
    if (v) for (const t of v.trays) if (v.stock.cash[t.id] > 0) n++;
    heaps(p, job, function () { n++; });
    for (const b of B().list()) if (b.style !== "loose" && lies(b) && b.amount > 0 && !filledBy(b, p) && hyp(b.x, b.z, p.pos.x, p.pos.z) < 20) n++;
    return n;
  };

  /* ---- his feet ---- */
  function walk(p, x, z, run) {
    p.state = "walk"; p.pause = 0; p.path = null; p.moveOrder = null; p._boardRun = !!run;
    if (p.target) p.target.set(x, 0, z);
  }
  function stand(p) { p.state = "idle"; p.speed = 0; p._boardRun = false; if (p.target) p.target.set(p.pos.x, 0, p.pos.z); }
  // on his way to G; 1: he is there, -1: he is not getting any nearer
  function going(p, job, x, z, near, dt) {
    const d = hyp(x, z, p.pos.x, p.pos.z);
    if (d < near) { job.lateT = 0; job.best = null; return 1; }
    if (job.best == null || job.bx !== x || job.bz !== z || d < job.best - 0.15) { job.best = d; job.bx = x; job.bz = z; job.lateT = 0; }
    else if ((job.lateT += dt) > 7) { job.lateT = 0; job.best = null; return d < near + 0.8 ? 1 : -1; }
    walk(p, x, z, d > 5);
    return 0;
  }

  /* ============================================================
     THE ORDER
     ============================================================ */
  CB.tick = function (p, job, dt) {
    if (!B() || !CBZ.moneyWork) return false;
    if (workOf(p) || p._cbzTaking) { if (p.pause != null) p.pause = 0; return true; }        // his hands are in it
    if (p._cbzHeldBag) return carry(p, job, dt);
    let G = job.goal;
    if (!G || !still(G, p)) {
      G = job.goal = next(p, job);
      // (there is something, and he has just failed to get at it: he looks at it for a moment)
      if (!G && job.skip && job.fails <= 8 && (CBZ.now || 0) < job.skipT && !job.leave && CB.left(lotOf(p, job), p)) { stand(p); return true; }
      if (!G) return shutLid(p, job) || home(p);
      G.ref._for = p;
    }
    const w = going(p, job, G.x, G.z, G.near, dt);
    if (w < 0) { skip(job, G.ref); job.goal = null; return true; }
    if (!w) return true;
    stand(p);
    job.goal = null; job.at = G.ref;
    if (G.kind === "bag") { if (!CB.take(p, G.ref)) skip(job, G.ref); else { if (job.fill === G.ref) job.fill = null; job.fails = 0; } return true; }
    const MW = CBZ.moneyWork, mine = job.fill && lies(job.fill) && hyp(job.fill.x, job.fill.z, p.pos.x, p.pos.z) < 3.6 ? job.fill : null;
    const then = function (b, cut) {
      if (b && !b.dead) { job.fill = b; b._filler = p; }
      if (cut && cut !== "stopped") skip(job, G.ref);
    };
    const J = G.kind === "tray" ? CBZ.cityVaultPackBy(p, G.ref, mine, then) : MW.gather(p, G.ref, { bag: mine, done: then });
    if (!J) skip(job, G.ref);
    return true;
  };
  /* On his shoulder: to where there is more for it, if it is not full; then to
     the car. */
  function carry(p, job, dt) {
    const bag = p._cbzHeldBag;
    if (!job.out && B().fill(bag) < 0.75) {
      const G = job.goal && job.goal.kind !== "bag" && still(job.goal, p) ? job.goal : (job.goal = store(p, job));
      if (G) {
        G.ref._for = p;
        const w = going(p, job, G.x, G.z, G.near + 0.2, dt);
        if (w < 0) { skip(job, G.ref); job.goal = null; }
        else if (w) { stand(p); if (down(p, bag)) { job.fill = bag; bag._filler = p; } else job.out = true; }
        return true;
      }
    }
    job.out = true;
    const veh = carFor(p, job);
    if (!veh) return false;                               // (it stays on his shoulder; he comes with you)
    job.car = veh;
    const hold = CBZ.vehicleHoldOf ? CBZ.vehicleHoldOf(veh) : null;
    if (hold && hold._hold && hold._hold.ramp) return into(p, job, bag, hold, dt);
    const K = B().berth(bag, veh, "trunk");
    if (typeof K === "string" || K.where !== "trunk") { bag.kept = null; return withHim(p, job, veh); }
    // (one at a time at the back of it: the next waits a step off its corner)
    const s = CBZ.carTrunk.standAt(veh), q = veh._stowing, wait = q && q !== p && !q.dead && (workOf(q) || {}).key === "stow";
    const ax = s.faceX - s.x, az = s.faceZ - s.z, al = Math.hypot(ax, az) || 1, sd = ((p.pos.x - s.x) * az - (p.pos.z - s.z) * ax) >= 0 ? 1 : -1;
    const w = wait ? going(p, job, s.x - ax / al * 0.7 + az / al * 1.0 * sd, s.z - az / al * 0.7 - ax / al * 1.0 * sd, 0.35, dt) : going(p, job, s.x, s.z, 1.3, dt);
    if (wait && w) { stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, s.faceX, s.faceZ, 0.3); return true; }
    if (!w) return true;
    if (w < 0) return withHim(p, job, veh);
    stand(p);
    if (speedOf(veh) > 0.6) return true;
    const J = CBZ.moneyWork.stow(p, bag, K, { off: function () { let_go(p); }, down: function (cut) { if (!cut) stowed(p, job); else job.out = false; }, kept: function () { if (!workOf(p)) stand(p); } });
    if (J) veh._stowing = p; else { let_go(p); B().seat(bag, K); stowed(p, job); }
    return true;
  }
  function speedOf(c) { return Math.max(Math.hypot(c.vx || 0, c.vz || 0), Math.abs(c.v || 0)); }
  // the car it all goes to: the one he was told, yours, the nearest of yours
  function carFor(p, job) {
    const ok = function (c) { return c && !c.dead && c.pos && c.group && c.group.parent; };
    if (ok(job.to)) return job.to;
    const P = CBZ.player;
    if (P._vehicle && (P._vehicle.group || P._aircraft)) return P._vehicle;
    if (P._aircraft) return P._aircraft;
    let best = null, bd = 60;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!ok(c) || !(c.player || c.owned || c.stolen)) continue;
      const d = hyp(c.pos.x, c.pos.z, P.pos.x, P.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  // no trunk for it: it rides on his knees
  function withHim(p, job, veh) {
    job.job = "riding";
    if (CBZ.followerOrder && CBZ.followerOrder(p, "board", { veh: veh })) return true;
    return !!down(p, p._cbzHeldBag) && false;
  }
  // a van's hold, from the foot of its ramp: he slings it in
  function into(p, job, bag, hold, dt) {
    const H = hold._hold, R = H.ramp, wo = H.rig && H.rig.worldOf;
    if (!wo) return withHim(p, job, job.car);
    const at = wo(R.x, 0, R.sillZ + R.dir * (R.len + 0.5), {}), w = going(p, job, at.x, at.z, 0.9, dt);
    if (!w) return true;
    if (w < 0) return withHim(p, job, job.car);
    stand(p);
    if (!hold.open) { if (!H.phase || H.phase !== "opening") hold.openRamp(); return true; }
    const J = CBZ.moneyWork.intoHold(p, bag, hold, { off: function () { let_go(p); }, down: function (cut) { if (!cut) stowed(p, job); else job.out = false; } });
    if (!J) { let_go(p); B().free(bag); CBZ.vehicleHoldPut(hold, bag); stowed(p, job); }
    return true;
  }
  const UP = new THREE.Vector3(0, 1, 0);
  function stowed(p, job) {
    TALLY.stowed++;
    job.out = job.leave ? true : false; job.goal = null;
    if (CBZ.cityRelShift) { try { CBZ.cityRelShift(p, "ranWork", 0.6); } catch (e) {} }
  }
  // done; and if you are at the wheel, in with him
  function home(p) {
    const P = CBZ.player;
    if (P && P.driving && P._vehicle && CBZ.followerOrder) CBZ.followerOrder(p, "board", { veh: P._vehicle, run: true });
    return false;
  }
  // the last one of them shuts it
  function shutLid(p, job) {
    const car = job.car, CT = CBZ.carTrunk;
    job.car = null;
    if (!car || !CT || !CT.of || !car.pos || !(CT.openT(car) > 0.5) || hyp(car.pos.x, car.pos.z, p.pos.x, p.pos.z) > 7) return false;
    const L = CBZ.cityPeds || [];
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (q !== p && !q.dead && q._cbzBag && (q._cbzHeldBag || q._cbzTaking || q._cbzBag.fill || q._cbzBag.goal || workOf(q))) return false; }
    return !!(CBZ.moneyWork.lid && CBZ.moneyWork.lid(p, car, false));
  }

  /* ============================================================
     ONTO HIS SHOULDER, AND OFF IT
     ============================================================ */
  CB.take = function (p, bag) {
    const MW = CBZ.moneyWork, C = B();
    if (!bag || !lies(bag) || p._cbzTaking || p._cbzHeldBag || !bag.mesh) return false;
    bag._cbzBy = p; p._cbzTaking = bag;
    const clear = function () { if (p._cbzTaking === bag) p._cbzTaking = null; };
    const leave = function () { clear(); if (bag._cbzBy === p) bag._cbzBy = null; bag.carried = false; };
    const up = function (cut) {
      clear();
      if (bag.dead) return;
      if (cut || p.dead) { TALLY.fell++; C.fall(bag, 0, 0, 0); return; }
      if (!C.hang(bag, p.char)) bag.mesh.visible = false;                // (nobody is drawing him)
      p._cbzHeldBag = bag; if (on.indexOf(p) < 0) on.push(p);
      TALLY.carried++;
    };
    const lift = function () {
      if (bag.dead || p.dead) { leave(); return; }
      bag.carried = true; bag.held = true; bag.air = false;
      if (MW && MW.heave && MW.heave(p, bag, { mount: function (m) { return C.hang(bag, p.char) ? m.parent : null; }, up: up, lost: leave })) return;
      if (CBZ.verbs && CBZ.verbs.pickup && CBZ.verbs.pickup(p, bag.mesh, { pose: "grip", keep: true, onDone: function () { up(null); } })) return;
      up(null);
    };
    if (bag.open && MW && MW.shut) MW.shut(p, bag, function (b, cut) { if (cut || b.dead) leave(); else lift(); });
    else lift();
    return true;
  };
  // it is no longer on him, wherever it is now
  function let_go(p) {
    const bag = p._cbzHeldBag, m = bag && bag.mesh, at = m && m.parent;
    p._cbzHeldBag = null;
    const i = on.indexOf(p); if (i >= 0) on.splice(i, 1);
    if (m) { B().off(bag); if (at) at.add(m); }            // (his pose and his arms are his own again; the bag is where it was)
  }
  // down beside him, by hand
  function down(p, bag) {
    const at = B().spot(p.pos.x, p.pos.y || 0, p.pos.z, p.group ? p.group.rotation.y : 0), rot = at.yaw + 1.45, size = bag.mesh.userData._bagScale || 1;
    const lay = function (b) { B().lay(b, at.x, at.y, at.z, rot); };
    const J = CBZ.moneyWork.setDown(p, bag, { stand: { x: p.pos.x, z: p.pos.z, yaw: at.yaw }, at: function (q, r) { q.set(at.x, at.y, at.z); r.setFromAxisAngle(UP, rot); return size; }, take: lay },
      { off: function () { let_go(p); } });
    if (!J) { let_go(p); lay(bag); }
    return bag;
  }
  CB.drop = function (p, hard) {
    const bag = p && p._cbzHeldBag;
    if (!bag) return null;
    p._cbzBag = null;
    if (!hard) return down(p, bag);
    let_go(p); TALLY.fell++;
    const yaw = p.group ? p.group.rotation.y : 0;
    return B().fall(bag, (p.vx || 0) * 0.6 - Math.cos(yaw) * 0.7, 0.4, (p.vz || 0) * 0.6 + Math.sin(yaw) * 0.7);
  };
  // he got into something with it: on the seat, in the box, or it is left at the door
  CB.aboard = function (p, veh) {
    const bag = p && p._cbzHeldBag, C = B();
    if (p) p._cbzBag = null;
    if (!bag) return false;
    let_go(p);
    const hold = CBZ.vehicleHoldOf ? CBZ.vehicleHoldOf(veh) : null;
    if (hold && CBZ.vehicleHoldPut) { C.free(bag); if (CBZ.vehicleHoldPut(hold, bag)) { TALLY.stowed++; return true; } }
    for (const where of ["cab", "trunk"]) {
      const K = C.berth(bag, veh, where);
      if (typeof K !== "string") { C.seat(bag, K); TALLY.stowed++; if (CBZ.cityRelShift) { try { CBZ.cityRelShift(p, "ranWork", 0.6); } catch (e) {} } return true; }
    }
    C.fall(bag, 0, 0, 0);
    return false;
  };

  /* A man who goes down lets go of it, there and then. */
  CBZ.onUpdate && CBZ.onUpdate(40.05, function () {
    for (let i = on.length - 1; i >= 0; i--) {
      const p = on[i], bag = p._cbzHeldBag;
      if (!bag || bag.dead) { on.splice(i, 1); p._cbzHeldBag = null; continue; }
      if (p.dead || p.ko > 0 || p.restraint || p.surrender || p._phys) { CB.drop(p, true); continue; }
      const ch = p.char, host = ch && (ch.body || ch.group);
      if (bag.mesh && host && bag.mesh.parent !== host && !workOf(p)) B().hang(bag, ch);          // (his body was lent out and he has another)
      bag.x = p.pos.x; bag.y = p.pos.y || 0; bag.z = p.pos.z;
    }
  });
})();
