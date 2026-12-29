/* CBZ.crewBags: ONE OF YOURS, AND THE MONEY.

   A man told to see to the bags (CBZ.followerOrder "bags", or by himself while
   a place is being held, city/stickup.js) does what you would, with the same
   hands (city/moneywork.js): what lies loose on a counter or stands on a
   strongroom's shelves goes into a bag, the bag is shut and shouldered, walked
   out to the car and put in the trunk, and he comes back for the next. Nobody
   goes for what somebody else is at. Out of sight the same things take the
   same time; there is only nobody to be shown them. Shot, he falls and the bag
   falls off him, with what was in it in it.

   A GUN SHOP the same way: the pane goes if there is one, the gun comes off its
   hook into his hands and goes in the bag under him. The first that is better
   than what he came with is his. And a bag with guns in it arms people: whoever
   of yours stands near and has less walks over and takes one out of it.

     CBZ.crewBags.tick(ped, job, dt)   his order, every frame (city/boarding.js);
                                       false: there is nothing left to do
     CBZ.crewBags.take(ped, bag)       shut it and get it onto his shoulder
     CBZ.crewBags.drop(ped, hard)      set it down (hard: it falls off him) -> bag
     CBZ.crewBags.aboard(ped, veh)     he got in with it
     CBZ.crewBags.left(lot, who)       how many there is work for in this place
     CBZ.crewBags.arm(bag, who)        the people near it (or these) take a gun
                                       each out of it -> how many are on their way

   job (ped._cbzBag): {lot   where the money is, to  the car it goes to,
     goal {kind, ref, x, z, near}  what he is on his way to, at  what he is at,
     fill  the bag he is filling, out  he is on his way out with it} */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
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
    if (!q || q === p || q.dead) return false;
    return !!(q === CBZ.player ? bag.open && hyp(bag.x, bag.z, q.pos.x, q.pos.z) < 2.6 : q._cbzBag && q._cbzBag.fill === bag);
  }
  const noRoom = function (b) { return (b._noRoomT || 0) > (CBZ.now || 0); };       // (nothing would take it a moment ago)
  const W = function () { return CBZ.gunWall; };
  const has = function (b) { return B().holds ? B().holds(b) : b.amount > 0; };        // (money, or guns)
  const lies = function (b) { return !(b.dead || b.carried || b.air || b._cbzBy || b.car || b.goods || b._heldBy); };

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
    holds(p, job, function (H) {
      const d = hyp(H.x, H.z, p.pos.x, p.pos.z) + (H.shut ? 6 : 0);
      if (d < bd) { bd = d; best = { kind: "hold", ref: H.ref, H: H, x: H.x, z: H.z, near: 0.6 }; }
    });
    if (best) return best;                                 // (money first)
    for (const s of wall(p, job)) {
      const q = W().stand(s, p.pos), d = hyp(q.x, q.z, p.pos.x, p.pos.z) + (W().glass(s) ? 4 : 0) - Math.min(3, W().worth(s) / 1500);
      if (d < bd) { bd = d; best = { kind: "gun", ref: s, x: q.x, z: q.z, near: 0.45 }; }
    }
    return best;
  }
  // a safe in this house or shop, the back of a money truck: whatever holds money and is emptied by hand (CBZ.moneyHolds)
  function holds(p, job, each) {
    const L = CBZ.moneyHolds, P = CBZ.player.pos, at = CBZ.cityNav && CBZ.cityNav.indoorLotAt; if (!L) return;
    const lot = lotOf(p, job), py = p.pos.y || 0;
    for (const f of L) f(function (H) {
      if (skipped(job, H.ref) || claimed(H.ref, p) || Math.min(hyp(H.x, H.z, p.pos.x, p.pos.z), hyp(H.x, H.z, P.x, P.z)) > RANGE) return;
      if (Math.min(Math.abs(H.y - py), Math.abs(H.y - (P.y || 0))) > 2.4) return;
      if (!H.outside && (H.lot || at && at(H.x, H.z)) !== lot && !(!lot && hyp(H.x, H.z, P.x, P.z) < 14)) return;
      each(H);
    });
  }
  function wall(p, job) { return W() ? W().free(lotOf(p, job)).filter(function (s) { return !skipped(job, s) && !claimed(s, p); }) : []; }
  // the nearest bag that is ready to go
  function ready(p, job) {
    const P = CBZ.player.pos, L = B().list();
    let best = null, bd = RANGE;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.style === "loose" || !lies(b) || !has(b) || noRoom(b) || skipped(job, b) || claimed(b, p) || filledBy(b, p)) continue;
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
    if (s && (!mine || (s.kind === "gun" ? hyp(s.x, s.z, mine.x, mine.z) < 4.5 && B().armRoom(mine, s.ref.name) : hyp(s.x, s.z, mine.x, mine.z) < 3.2 && CBZ.moneyWork.slides(mine, s.x, s.z)))) return s;
    if (mine) return has(mine) ? bagGoal(mine) : s;
    return s;
  }
  function still(G, p) {                                   // is it still there to go for
    const r = G.ref;
    if (G.kind === "tray") return !!(r.v.stock && r.v.stock.cash[r.id] > 0 && !r.dry && r.v.trays[r.id] === r && !(r.by && r.by !== p && !r.by.dead));
    if (G.kind === "gun") return W().there(r);
    if (G.kind === "hold") return G.H.shut ? !r.open && !(r.job && !r.job.done) : !!(r.stock && r.stock.left > 0) && !(r.job && !r.job.done);
    return lies(r) && has(r) && (G.kind === "heap" || !filledBy(r, p));
  }
  CB.left = function (lot, who) {
    const job = { lot: lot }, p = who || { pos: CBZ.player.pos };
    let n = 0;
    const v = room(lot);
    if (v) for (const t of v.trays) if (v.stock.cash[t.id] > 0 && !t.dry) n++;
    heaps(p, job, function () { n++; });
    holds(p, job, function (H) { n += Math.min(4, 1 + (H.n / 250000 | 0)); });
    n += Math.min(24, wall(p, job).length);
    for (const b of B().list()) if (b.style !== "loose" && lies(b) && has(b) && !noRoom(b) && !filledBy(b, p) && hyp(b.x, b.z, p.pos.x, p.pos.z) < 20) n++;
    return n;
  };

  /* ---- his feet ---- */
  function walk(p, x, z, run) {
    p.state = "walk"; p.pause = 0; p.path = null; p.moveOrder = null; p._boardRun = !!run;
    if (p.target) p.target.set(x, 0, z);
  }
  function stand(p) { p.state = "idle"; p.speed = 0; p._boardRun = false; if (p.target) p.target.set(p.pos.x, 0, p.pos.z); }
  /* BETWEEN THE FURNITURE. The city's navigator (systems/navgrid.js) walks everybody as wide as he is to a wall, a metre; between a
     boss's chair and his bookcase there is less, and the safe is behind the desk. Whoever gets no nearer to what is in the same
     room goes sideways: his way among the chairs is looked for once, for somebody 70 cm wide, and he is that wide while he goes
     it (peds.js bodyR). -> the corners of it, or null */
  const SQ = 0.16, SLIM = 0.35;
  function thread(p, gx, gz, near) {
    const px = p.pos.x, pz = p.pos.z, y = p.pos.y || 0, x0 = Math.min(px, gx) - 3, z0 = Math.min(pz, gz) - 3, nx = Math.ceil((Math.abs(px - gx) + 6) / SQ), nz = Math.ceil((Math.abs(pz - gz) + 6) / SQ);
    if (nx * nz > 14000) return null;
    const x1 = x0 + nx * SQ, z1 = z0 + nz * SQ, D = CBZ.bodyDoors, R2 = SLIM * SLIM;
    const L = (CBZ.colliders || []).filter(function (c) { return c.maxX > x0 && c.minX < x1 && c.maxZ > z0 && c.minZ < z1 && !(c.y1 < y + 0.25) && !(c.y0 > y + 1.7) && !(c._bd && D && D.passable && D.passable(p, c)); });
    const free = function (x, z) { for (const c of L) { const u = Math.max(c.minX - x, 0, x - c.maxX), v = Math.max(c.minZ - z, 0, z - c.maxZ); if (u * u + v * v < R2) return false; } return true; };
    const X = function (i) { return x0 + (i % nx + 0.5) * SQ; }, Z = function (i) { return z0 + ((i / nx | 0) + 0.5) * SQ; }, seen = new Int32Array(nx * nz).fill(-1), Q = [];
    // (he may stand closer to something than that already: from the nearest square he fits in)
    let a = -1, ad = 0.8; for (let i = 0; i < nx * nz; i++) { const d = hyp(X(i), Z(i), px, pz); if (d < ad && free(X(i), Z(i))) { ad = d; a = i; } }
    if (a < 0) return null; Q.push(a); seen[a] = a; let end = -1;
    for (let h = 0; h < Q.length && end < 0; h++) {
      const i = Q[h], cx = i % nx, cz = i / nx | 0; if (hyp(X(i), Z(i), gx, gz) < near * 0.8) { end = i; break; }
      for (const o of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = cx + o[0], v = cz + o[1], k = v * nx + u; if (u < 0 || v < 0 || u >= nx || v >= nz || seen[k] >= 0) continue; seen[k] = -2; if (free(X(k), Z(k))) { seen[k] = i; Q.push(k); } }
    }
    if (end < 0) return null;
    const W = []; for (let i = end; ; i = seen[i]) { W.push([X(i), Z(i)]); if (i === a) break; } W.reverse();
    const sees = function (m, n) { const d = hyp(m[0], m[1], n[0], n[1]), k = Math.ceil(d / 0.1); for (let i = 1; i < k; i++) if (!free(m[0] + (n[0] - m[0]) * i / k, m[1] + (n[1] - m[1]) * i / k)) return false; return true; };
    const out = []; for (let i = 0; i < W.length - 1;) { let j = W.length - 1; while (j > i + 1 && !sees(W[i], W[j])) j--; out.push(W[j]); i = j; }
    return out.length ? out : [W[0]];
  }
  // on his way to G; 1: he is there, -1: he is not getting any nearer
  function going(p, job, x, z, near, dt) {
    const d = hyp(x, z, p.pos.x, p.pos.z);
    if (d < near) { job.lateT = 0; job.best = job.way = null; return 1; }
    const by = W() && job.lot ? W().way(job.lot, p.pos, x, z) : null;        // (round the end of a counter)
    if (job.way && (job.bx !== x || job.bz !== z)) job.way = null;
    if (job.best == null || job.bx !== x || job.bz !== z || d < job.best - 0.15) { if (job.bx !== x || job.bz !== z) job.looked = 0; job.best = d; job.bx = x; job.bz = z; job.lateT = 0; }
    else if ((job.lateT += dt) > (by || job.way ? 14 : 7)) { job.lateT = 0; job.best = job.way = null; return d < near + 0.8 ? 1 : -1; }
    if (!by && !job.way && job.lateT > 1.2 && !job.looked && d < 12) { job.looked = 1; job.way = thread(p, x, z, near); }
    const T = job.way;
    if (T) {
      while (T.length > 1 && hyp(T[0][0], T[0][1], p.pos.x, p.pos.z) < 0.5) T.shift();
      p._cr = SLIM; p._crT = CBZ.now || 0; p._ownWay = (CBZ.now || 0) + 250;
      walk(p, T[0][0], T[0][1], false); return 0;
    }
    walk(p, by ? by.x : x, by ? by.z : z, d > 5);
    return 0;
  }

  /* ============================================================
     THE ORDER
     ============================================================ */
  CB.tick = function (p, job, dt) {
    if (!B() || !CBZ.moneyWork) return false;
    if (workOf(p) || p._cbzTaking) { if (p.pause != null) p.pause = 0; return true; }        // his hands are in it
    if (p._cbzHeldBag) return carry(p, job, dt);
    if (p._gunInHand) return bagGun(p, job, dt);
    if (job.arm) return fetch(p, job, dt);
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
    if (G.kind === "gun") { offWall(p, job, G.ref); return true; }
    if (G.kind === "hold" && G.H.shut) {                    // (he opens it first)
      const sf = G.ref; if (!G.H.open(p, function (cut) { if (cut) skip(job, sf); })) skip(job, sf);
      return true;
    }
    if (G.kind === "bag") { if (!CB.take(p, G.ref)) skip(job, G.ref); else if (job.fill === G.ref) job.fill = null; return true; }
    const MW = CBZ.moneyWork, mine = job.fill && lies(job.fill) && hyp(job.fill.x, job.fill.z, p.pos.x, p.pos.z) < 3.6 ? job.fill : null;
    const then = function (b, cut) {
      if (b && !b.dead) { job.fill = b; b._filler = p; }
      if (cut && cut !== "stopped") skip(job, G.ref);
    };
    const S = G.kind === "hold" ? G.H.store() : null, side = S && G.H.side === false ? { front: false } : null;
    const J = G.kind === "tray" ? CBZ.cityVaultPackBy(p, G.ref, mine, then) : G.kind === "hold" ? S && S.n() ? MW.load(p, S, Object.assign({ bag: mine, done: then }, side)) : null : MW.gather(p, G.ref, { bag: mine, done: then });
    if (J && G.kind === "hold") { if (G.H.job) G.H.job(J); else G.ref.job = J; }
    if (!J) skip(job, G.ref);
    return true;
  };
  /* ---- A GUN OFF THE WALL ---- */
  const gunWorth = function (n) { const E = CBZ.cityEcon; return n && E && E.buyPrice ? E.buyPrice(n) || 0 : 0; };
  // it is his: in his hands from now on, what he had before in the bag or on the floor
  function armed(p, name, rounds, bag) {
    const was = p.armed && p.weapon;
    p.armed = true; p.weapon = name; p.ammo = Math.max(p.ammo | 0, rounds | 0); p._holstered = false;
    if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(p); } catch (e) {}
    if (was && was !== name && gunWorth(was) > 0) { if (bag && B().armRoom(bag, was)) B().armPut(bag, was, 12); else if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(p.pos.x, p.pos.z, was, 12, { y: p.pos.y }); }
    if (CBZ.cityRelShift) { try { CBZ.cityRelShift(p, "gaveGun", 1); } catch (e) {} }
  }
  function offWall(p, job, s) {
    const pane = W().glass(s), q = W().stand(s, p.pos), V = CBZ.verbs;
    if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, s.mid[0], s.mid[2], 1);
    if (pane) {                                            // through the pane first, with the bottom of his fist
      let hit = false; const x = s.mid[0], y = (pane.y1 || s.mid[1] + 0.12) + 0.02, z = s.mid[2], fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
      const go = function () { if (!hit) { hit = true; CBZ.cityShatter(pane.x, pane.z, 0.35, {}); } };
      const J = p.char && V && V.work ? V.work(p, { key: "smash", at: q, calm: true, tick: function (J) { const t = J.t, k = t < 0.42 ? 0.34 : t < 0.52 ? 0.34 - (t - 0.42) * 3.4 : 0.02; J.body.lean = t < 0.42 ? 0.05 : 0.32; J.r.to(x - fx * 0.12, y + k, z - fz * 0.12, 0, 1, 0, fx, -0.1, fz, "fist"); if (t > 0.52) go(); return t > 0.8; }, end: function (J, cut) { if (!cut) go(); else skip(job, s); } }) : null;
      if (!J) go();
      return;
    }
    const o = W().take(s); if (!o) { skip(job, s); return; }
    const b = o.userData.box, take = { n: s.name, a: W().rounds(s), obj: o };
    p._cbzTaking = o; p._gunInHand = take;
    const fell = function () { p._gunInHand = null; if (p._cbzTaking === o) p._cbzTaking = null; if (o.parent) o.parent.remove(o); if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(p.pos.x, p.pos.z, take.n, take.a, { y: p.pos.y }); return true; };
    const done = function () { if (p._cbzTaking === o) p._cbzTaking = null; if (p.dead) return fell(); };
    if (p.char && V && V.pickup) V.pickup(p, o, { carry: { how: "under", keep: true, hold: { kg: 3.4, box: b }, onDrop: fell }, onDone: done }); else done();
  }
  const gone = function (p) { const o = p._gunInHand && p._gunInHand.obj; p._gunInHand = null; if (!o) return; if (CBZ.carry && CBZ.carry.who(o)) CBZ.carry.drop(CBZ.carry.who(o), o, { leave: true }); if (o.parent) o.parent.remove(o); if (o.traverse) o.traverse(function (m) { if (m.geometry && !m.geometry._shared) m.geometry.dispose(); }); };
  // under his arm: it is better than his, and he keeps it; or into the bag that lies open by him, or one he shakes out
  function bagGun(p, job, dt) {
    const T = p._gunInHand, C = B(); let bag = job.fill && lies(job.fill) && hyp(job.fill.x, job.fill.z, p.pos.x, p.pos.z) < 7 && C.armRoom(job.fill, T.n) ? job.fill : null;
    if (!p._armedHere && gunWorth(T.n) > gunWorth(p.armed && p.weapon) * 1.4 && !/launcher|rocket|minigun|bazooka|sniper/i.test(T.n)) { p._armedHere = true; stand(p); gone(p); armed(p, T.n, T.a * 3, bag); return true; }
    if (!bag) {
      const y = p.group ? p.group.rotation.y : 0, at = C.spot(p.pos.x, p.pos.y || 0, p.pos.z, y);
      bag = C.spawn(at.x, at.y, at.z, 0, { empty: true, open: true, rot: y + 1.45, srcName: "guns" }); if (!bag) { stand(p); gone(p); if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(p.pos.x, p.pos.z, T.n, T.a, { y: p.pos.y }); return true; }
      job.fill = bag; bag._filler = p;
    }
    if (!bag.open) C.open(bag, true);
    const w = going(p, job, bag.x, bag.z, 0.85, dt); if (!w) return true;
    stand(p); const o = T.obj, V = CBZ.verbs, sh = CBZ.moneyBagShape ? CBZ.moneyBagShape(C.fill(bag), true, bag.make) : { mouthY: 0.22 };
    const put = function () { if (p._gunInHand !== T) return; gone(p); if (!bag.dead) C.armPut(bag, T.n, T.a); else if (CBZ.cityDropWeapon) CBZ.cityDropWeapon(p.pos.x, p.pos.z, T.n, T.a, { y: p.pos.y }); TALLY.guns = (TALLY.guns || 0) + 1; };
    if (w < 0 || !p.char || !V || !V.putDown) { put(); return true; }
    p._cbzTaking = o; const free = function () { if (p._cbzTaking === o) p._cbzTaking = null; };
    V.putDown(p, o, { x: bag.x, y: bag.y + sh.mouthY - 0.04, z: bag.z, yaw: (bag.rot || 0) + Math.PI / 2 }, { carry: true, onPlaced: put, onDone: free });
    return true;
  }
  /* ---- AND OUT OF THE BAG, TO WHOEVER HAS LESS ---- */
  const arming = [];
  const best = function (bag) { let m = 0; for (const a of bag.arms || []) m = Math.max(m, gunWorth(a.n)); return m; };
  const takers = function (bag, who) {
    const P = CBZ.player; if (!bag.arms) return [];
    return (who || (CBZ.cityPeds || []).filter(function (p) { return p && !p.dead && p.pos && hyp(p.pos.x, p.pos.z, bag.x, bag.z) < 16 && (p.companion || p.playerGang || p.gang && P.gang && p.gang === P.gang || p._yours || CBZ.cityStandsWithYou && CBZ.cityStandsWithYou(p)); }))
      .filter(function (p) { return !p.dead && !(p.ko > 0) && !p._cbzTaking && !p._cbzHeldBag && !p._gunInHand && !(p._cbzBag && p._cbzBag.arm) && gunWorth(p.armed && p.weapon) * 1.2 < best(bag); })
      .sort(function (a, b) { return hyp(a.pos.x, a.pos.z, bag.x, bag.z) - hyp(b.pos.x, b.pos.z, bag.x, bag.z); }).slice(0, bag.arms.length);
  };
  CB.wants = function (bag) { return takers(bag).length; };
  CB.arm = function (bag, who) {
    if (!bag || bag.dead || !bag.arms || !bag.arms.length) return 0;
    if (!bag.open) B().open(bag, true);
    const L = takers(bag, who);
    L.forEach(function (p) { p._cbzWait = null; p._cbzBag = { arm: bag, lateT: 0 }; if (arming.indexOf(p) < 0) arming.push(p); });
    return L.length;
  };
  function fetch(p, job, dt) {
    const bag = job.arm; if (!lies(bag) || !bag.arms || !bag.arms.length || job.got) { stand(p); return false; }
    const n = arming.indexOf(p), a = n * 2.4, q = bag._armBy, wait = q && q !== p && !q.dead && q._cbzBag && q._cbzBag.arm === bag;       // (one at a time; the others stand round it)
    const w = wait ? going(p, job, bag.x + Math.cos(a) * 1.7, bag.z + Math.sin(a) * 1.7, 0.5, dt) : (bag._armBy = p, going(p, job, bag.x, bag.z, 0.95, dt));
    if (!w) return true;
    if (wait) { stand(p); if (CBZ.cityPedFaceTo) CBZ.cityPedFaceTo(p, bag.x, bag.z, 0.3); return true; }
    stand(p); const key = {}; p._cbzTaking = key;
    const got = function () { const g = B().armTake(bag); if (g) armed(p, g.n, Math.max(24, g.a * 2), null); }, free = function () { if (p._cbzTaking === key) p._cbzTaking = null; job.got = true; if (bag._armBy === p) bag._armBy = null; };
    if (p.char && CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(p, { x: bag.x, y: bag.y + 0.24, z: bag.z, kind: "gun" }, { pose: "grip", keep: true, key: key, onTaken: got, onDone: free }); else { got(); free(); }
    return true;
  }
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
    p._cbzHeldBag._noRoomT = (CBZ.now || 0) + 30000;
    down(p, p._cbzHeldBag);
    return false;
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
    if (!bag || bag.style === "loose" || !lies(bag) || p._cbzTaking || p._cbzHeldBag || !bag.mesh) return false;       // (loose notes go into a bag by hand)
    bag._cbzBy = p; p._cbzTaking = bag;
    const clear = function () { if (p._cbzTaking === bag) p._cbzTaking = null; };
    const leave = function () { clear(); if (bag._cbzBy === p) bag._cbzBy = null; bag.carried = false; };
    const up = function () {
      clear();
      if (bag.dead) return;
      if (p.dead) { TALLY.fell++; C.fall(bag, 0, 0, 0); return; }
      if (!CBZ.carry.who(bag.mesh) && !C.mount(bag, p.char)) bag.mesh.visible = false;                // (nobody is drawing him)
      p._cbzHeldBag = bag; if (on.indexOf(p) < 0) on.push(p);
      if (p._cbzBag) p._cbzBag.fails = 0;
      TALLY.carried++;
    };
    const lift = function () {
      if (bag.carried) { clear(); if (bag._cbzBy === p) bag._cbzBy = null; return; }     // (somebody took it while he was closing it)
      if (bag.dead || p.dead) { leave(); return; }
      bag.carried = true; bag.held = true; bag.air = false;
      if (p.char && CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(p, bag.mesh, { carry: C.hold(bag, p.char), onDone: up });
      else up();
    };
    if (bag.open && MW && MW.shut) MW.shut(p, bag, function (b, cut) { if (cut || b.dead) { leave(); if (cut && cut !== "stopped" && p._cbzBag) skip(p._cbzBag, bag); } else lift(); });
    else lift();
    return true;
  };
  // it is no longer on him, wherever it is now
  function let_go(p) {
    p._cbzHeldBag = null;
    const i = on.indexOf(p); if (i >= 0) on.splice(i, 1);
  }
  // down beside him, by hand
  function down(p, bag) {
    const C = B(), yaw = p.group ? p.group.rotation.y : 0;
    if (C.down(bag, p, p.pos.x, p.pos.y || 0, p.pos.z, yaw, { onPlaced: function () { let_go(p); }, onDone: function () { if (p._cbzTaking === bag) p._cbzTaking = null; } })) { p._cbzTaking = bag; return bag; }
    const at = C.spot(p.pos.x, p.pos.y || 0, p.pos.z, yaw);
    let_go(p);
    return C.lay(bag, at.x, at.y, at.z, at.yaw + 1.45);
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
    const C = B(); let bag = p && p._cbzHeldBag;
    if (p) p._cbzBag = null;
    if (!bag && p && p._gunInHand) {                       // (a gun still under his arm: it rides in a bag of its own)
      const T = p._gunInHand; gone(p); if (p._cbzTaking) p._cbzTaking = null;
      bag = C.spawn(p.pos.x, p.pos.y || 0, p.pos.z, 0, { empty: true, arms: [{ n: T.n, a: T.a }], srcName: "guns" });
    }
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

  /* YOU OPEN IT, THEY FILL. A money truck with its doors off, a strongroom or somebody's safe standing open, you beside it and yours
     with you: they get on with it, and one of three keeps his eyes on the street. (A shop being held is city/stickup.js; what you
     told a man to do, he does.) A crew stood round a truck with a million and a half in it, waiting for the word. */
  let joinT = 0;
  function join() {
    const P = CBZ.player, L = CBZ.moneyHolds, O = CBZ.followerOrder; if (!L || !O || !CBZ.followerSquad || !P || P.dead || P.driving || P._vehicle) return;
    const S = CBZ.cityStickup && CBZ.cityStickup.state; if (S && S().scene) return;
    const men = []; let at = 0;
    for (const q of CBZ.followerSquad(30) || []) {
      const p = q.ped; if (q.role !== "crew" || !p || p.dead || p.ko > 0 || p.inCar || p.restraint || p.surrender || p.rage || p._job || p._sicOn || p._cbzWait || p._cbzSeat || p._cbzTaking || p._stick) continue;
      if (p._cbzBag || p._cbzHeldBag) at++; else if (!(p._joinAt > CBZ.now)) men.push(p);
    }
    if (!men.length) return; let open = false, lot = null;
    for (const f of L) f(function (H) { if (!H.shut && Math.abs(H.y - (P.pos.y || 0)) < 2.4 && hyp(H.x, H.z, P.pos.x, P.pos.z) < 14) open = true; });
    if (!open && CBZ.cityVaults) for (const v of CBZ.cityVaults()) if (v.open && Math.abs((v.y || 0) - (P.pos.y || 0)) < 3 && hyp(v.x, v.z, P.pos.x, P.pos.z) < 14 && CBZ.cityVaultTray(v, v.x, v.z, 99)) { open = true; lot = v.lot; break; }
    if (!open) return; const n = men.length + at, want = (n > 2 ? n - 1 : n) - at;
    for (let i = 0; i < want && i < men.length; i++) { const p = men[i]; p._joinAt = CBZ.now + 25000; if (O(p, "bags", { lot: lot }) && !at && !i && CBZ.citySay) CBZ.citySay(p, "I'll fill, you watch the road.", null, { secs: 2.4, ear: 18 }); }
  }

  /* A man who goes down lets go of it, there and then. */
  CBZ.onUpdate && CBZ.onUpdate(40.05, function (dt) {
    const C = B(); if ((joinT -= dt || 0) <= 0) { joinT = 1.1; join(); }
    for (let i = arming.length - 1; i >= 0; i--) {         // (whoever they are: a follower's own orders do not run a man of a crowd)
      const p = arming[i], j = p._cbzBag;
      if (p.dead || !j || !j.arm) { arming.splice(i, 1); continue; }
      if (!p.companion && !CB.tick(p, j, dt || 0.016)) { p._cbzBag = null; arming.splice(i, 1); }
    }
    for (let i = on.length - 1; i >= 0; i--) {
      const p = on[i], bag = p._cbzHeldBag;
      if (!bag || bag.dead) { on.splice(i, 1); p._cbzHeldBag = null; continue; }
      if (p.dead || p.ko > 0 || p.restraint || p.surrender || p._phys) { CB.drop(p, true); continue; }
      if (bag.mesh && p.char && CBZ.carry.who(bag.mesh) !== p.char && !workOf(p) && !p._cbzTaking) C.mount(bag, p.char, true);          // (his body was lent out and he has another)
      bag.x = p.pos.x; bag.y = p.pos.y || 0; bag.z = p.pos.z;
    }
  });
})();
