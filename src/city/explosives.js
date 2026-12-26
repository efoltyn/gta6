/* ============================================================
   city/explosives.js — REMOTE C4: plant a charge on the ground, a wall,
   or A CAR (it sticks and rides!), then detonate everything at once.

   WHY: frags ([G], city/combat.js) are the impulse-buy boom — point and
   throw. C4 is the PLANNED boom: the show-off play is parking a charge
   on a mark's bumper, walking away clean, and sending the whole street
   up when the cops roll past. That's money + spectacle in one key.

   HOW YOU USE IT: it is a HELD OBJECT (systems/helditems.js), not a button.
     Select the charge on the hotbar (or [B]) and the brick is in your hand.
     Look at a wall, a door, a car, a person or the ground within reach: a
     ghost of the brick lies flush on it. HOLD the use input (click / FIRE /
     the pad trigger) and the hand presses it on. Tap or release with no
     surface in reach to throw it. The flying brick sticks to
     whatever it lands on. Once a charge is out the DETONATOR has its own
     hotbar cell; in your hand, a squeeze of its lever sends every charge.

   THE CHARGE HAS A MASS (systems/breach.js). One brick is 5 lb, which is the
   US Army row for a hole ONE MAN can move through; a charge STUCK to something
   opens it, a loose or thrown one only wrecks it, and charges within 2.5 m of
   each other fire together and their masses ADD (det cord). That is why a
   reserve vault can ask for 10 lb and mean it.
   Charges are bought at the gun store (counter crate, same buy path as
   the Ammo Box) and carried as a COUNT in g.cityInv["C4 Charge"]
   (mirrored to g.cityC4 for HUD readers). Hard cap 5 planted at once —
   the receiver only tracks five signals.

   The boom routes through the EXACT same city blast chain as the RPG /
   grenade: CBZ.cityExplosion (byPlayer:true so kills/heat route to you)
   + cityShatter + cityCrime + cityAlarm; a wall charge also fires
   cityBlastWall so the facade scars/avalanches/smokes, and a car charge
   kills the engine via cityDamageCar so the wreck burns through the
   vehicle system's own chain.

   PERF: one shared geo/material set for every charge mesh (flagged
   _shared), the blinking LED is a visibility toggle (no material churn),
   the per-frame updater early-outs when nothing is planted, and the
   plant probe only runs on a keypress. Mode-gated + headless-guarded.

   DETERMINISM: the charge's spawn-time jitter (LED blink phase, ground-plant
   facing) runs off a local seeded LCG, NEVER Math.random() — replay/MP sync.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onAlways) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // ---- deterministic seeded LCG (NEVER Math.random() — replay/MP sync) ------
  let _rs = 51917;
  function rng() { _rs = (_rs * 1103515245 + 12345) & 0x7fffffff; return _rs / 0x7fffffff; }

  const C4 = {
    item: "C4 Charge",
    price: 2500,        // a serious munition — ten frags' worth of bang on a timer YOU own
    power: 1.4,         // matches the RPG class (grenade is 1.0/5.5)
    radius: 6,          // cityExplosion multiplies by power → ~8.4u blast
    // THE CHARGE HAS A MASS NOW (systems/breach.js). 5 lb is not a tuning
    // number — it is the doctrinal row: against non-reinforced concrete, 5 lb
    // of C4 is the charge that opens a hole ONE MAN can move through (2 lb is
    // a mousehole you cannot use, 7 lb takes two abreast). The blast it makes
    // is unchanged; what the mass buys is the SIZE OF THE HOLE, and the fact
    // that a prison door and a bank vault can now both state, in pounds, what
    // it costs to open them.
    lb: 5,
    maxPlanted: 5,      // the remote only tracks five charges
    throwSpeed: 13,     // m/s off the hand when you throw instead of plant
  };

  const MINE = { item: "Proximity Mine", price: 850, maxPlanted: 3, arm: 2, range: 3.2 };

  // ONE ENGINE, EVERY GAME (systems/modecaps.js). C4 was written city-only —
  // three `mode !== "city"` gates — and every one of them guarded a shared
  // verb, not a city record: a brick that sticks to a wall and goes off means
  // the same thing in a prison corridor and on a burning island. The plant
  // probe reads CBZ.colliders and CBZ.worldActors(); the boom routes through
  // the shared blast. Degrade-safe: no modecaps loaded => city-only, as before.
  function c4Live() { return CBZ.modeHas ? CBZ.modeHas("blast") : g.mode === "city"; }

  // ---- the C4 item exists in the city economy (registered here at load so
  // economy.js stays untouched; gunstore.js + the clerk counter both read it
  // through the normal ITEMS / SHOP_STOCK paths once it's in). ----
  function ensureItem() {
    const e = CBZ.cityEcon;
    if (!e || !e.ITEMS) return false;
    if (!e.ITEMS[C4.item]) e.ITEMS[C4.item] = { value: C4.price, tag: "throwable", c4: true, blastPower: C4.power, blastRadius: C4.radius };
    if (!e.ITEMS[MINE.item]) e.ITEMS[MINE.item] = { value: MINE.price, tag: "throwable", mine: true, blastPower: 1, blastRadius: 6 };
    const guns = e.SHOP_STOCK && e.SHOP_STOCK.guns;
    if (guns && guns.indexOf(C4.item) < 0) {
      const gi = guns.indexOf("Grenade");
      if (gi >= 0) guns.splice(gi + 1, 0, C4.item); else guns.push(C4.item);
    }
    if (guns && !guns.includes(MINE.item)) guns.splice(guns.indexOf(C4.item) + 1, 0, MINE.item);
    return true;
  }
  ensureItem();

  // ONE LEDGER PER MODE. This file hardcoded CBZ.cityEcon/g.cityInv, which is
  // why prison C4 could never exist: escape mode's bag is g.inventory
  // (systems/inventory.js is explicit that it is "the count truth"), and
  // g.cityInv isn't even initialised outside a city life — so a stolen brick
  // COUNTED zero and [B] fell through to the stash. systems/economy.js's
  // itemStore() is the ONE mode-aware accessor (city → cityEcon, everything
  // else → g.inventory), the same switchboard buildmode.js and baseclaim.js
  // already buy through. Degrade-safe: no itemStore ⇒ the exact cityEcon
  // path this file shipped with.
  function econ() {
    if (CBZ.econ && CBZ.econ.itemStore) return CBZ.econ.itemStore();
    return CBZ.cityEcon || null;
  }
  function count() { const e = econ(); return (e && e.count) ? e.count(C4.item) : ((g.cityInv && g.cityInv[C4.item]) || 0); }
  function mineCount() { return econ()?.count?.(MINE.item) ?? g.cityInv?.[MINE.item] ?? 0; }
  let liveMines = 0;
  function remoteCount() { return planted.length - liveMines; }
  function canUse(mine) {
    return mine ? mineCount() > 0 && liveMines < MINE.maxPlanted : count() > 0 && remoteCount() < C4.maxPlanted;
  }
  function syncHud() { g.cityC4 = count(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
  // one voice per mode (same routing finishPlant always used, now shared)
  function note(line, s) {
    if (g.mode === "city" && CBZ.city) CBZ.city.note(line, s);
    else if (CBZ.jailTell) CBZ.jailTell.hint(line, s);
    else if (CBZ.flashHint) CBZ.flashHint(line, s);
  }

  // ---- the charge mesh: weapons/appearances/c4.js's 5 lb bundle (four M112
  // blocks, cap, leads, receiver + blinking LED), one merged body per copy.
  function buildMesh() { return CBZ.buildC4Brick(THREE); }
  // the gun store hangs one on its demolition crate as the display model
  CBZ.cityC4Mesh = buildMesh;

  // ---- planted charges --------------------------------------------------------
  // { mesh, car|null, wall:{x,y,z}-normal|null, x,y,z (world seat for statics),
  //   det (countdown once the signal's sent, null otherwise) }
  const planted = [];
  const _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();

  function chargeWorldPos(ch, out) {
    if ((ch.car || ch.machine || ch.body) && ch.mesh.parent) {
      ch.mesh.getWorldPosition(out);
      ch.x = out.x; ch.y = out.y; ch.z = out.z;
      return out;
    }
    out.set(ch.x, ch.y, ch.z); return out;
  }

  function removeCharge(ch) {
    if (ch.door) ch.door._charge = planted.some(other => other !== ch && other.door === ch.door);
    if (ch.mesh && ch.mesh.parent) ch.mesh.parent.remove(ch.mesh);
    const i = planted.indexOf(ch);
    if (i >= 0) {
      planted.splice(i, 1);
      if (ch.mine) {
        liveMines--;
        CBZ.netMineUpdate?.(ch.slot, null);
      }
    }
  }
  function clearPlanted() { while (planted.length) removeCharge(planted[0]); }
  CBZ.cityClearC4 = clearPlanted;

  function aimFwd() {
    const yaw = (CBZ.cam && CBZ.cam.yaw) || 0;
    return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  }

  // Pay and report once on release. Landing uses the same seat as a hand
  // placement without spending a second brick or moving the player's arm.
  function finishPlant(ch) {
    const e = econ();
    if (!(e && e.take && e.take(ch.mine ? MINE.item : C4.item, 1))) { removeCharge(ch); return; }   // count raced to zero — eat the press
    ch.mesh.userData.c4Placed = true;
    ch.mesh.traverse(o => { o.userData.mover = true; });  // keep its meshes out of the static surface index
    if (ch.mine) {
      liveMines++;
      ch.slot = 0;
      while (planted.some(other => other.mine && other.slot === ch.slot)) ch.slot++;
      ch.motion = new WeakMap();
      ch.sample = 0;
      ch.age = ch.waitScan = 0;
      ch.armed = ch.ownerClear = false;
    }
    planted.push(ch);
    syncHud();
    if (!ch.fly && CBZ.fpsPunchAnim) CBZ.fpsPunchAnim(true); // reach-and-press pose, not a punch sound
    // kneeling on a bumper wiring a bomb is NOT subtle — witnesses report it
    const wp = chargeWorldPos(ch, _v);
    if (CBZ.cityCrime && g.mode === "city") CBZ.cityCrime(50, { x: wp.x, z: wp.z, type: "planting-explosives" });
    // no caption: the brick on the wall with its LED blinking IS the feedback
    if (CBZ.sfx) { try { CBZ.sfx("switch", { volume: 0.5, pitch: 0.7 }); } catch (err) {} }
  }

  // ---- PLANT AT A SURFACE: the held-charge path (systems/helditems.js). ----
  // `pl` is systems/helditem_model.js placement(): { stick, kind, ref, normal,
  // pos } for the surface you are LOOKING at. The brick is laid flush (its
  // thin +Y axis along the normal) and, on a car or a person, handed to that
  // object's group so it rides it. Returns true when a charge went on.
  const _q = new THREE.Quaternion(), _nn = new THREE.Vector3();
  function plantAt(pl, mine = false) {
    const P = CBZ.player, e = econ();
    if (!pl || !P || !e || !c4Live()) return false;
    if (!canUse(mine)) return false;
    const ch = { mine, mesh: mine ? CBZ.cityMineMesh() : buildMesh(), car: null, body: null, wall: null, fly: null, x: 0, y: 0, z: 0, det: null, blink: rng() };
    seat(ch, pl, true);
    finishPlant(ch);
    return planted.indexOf(ch) >= 0;
  }

  function seat(ch, pl, byHand) {
    ch.fly = null;
    ch.x = pl.pos.x; ch.y = pl.pos.y; ch.z = pl.pos.z;
    _nn.set(pl.normal.x, pl.normal.y, pl.normal.z).normalize();
    _v.set(pl.pos.x, pl.pos.y, pl.pos.z);
    // a random turn about the normal so two bricks never look stamped
    _q.setFromAxisAngle(_nn, rng() * 6.2832);
    ch.mesh.quaternion.setFromUnitVectors(_up, _nn).premultiply(_q);
    const host = ((pl.stick === "car" || pl.stick === "machine" || pl.stick === "body") && pl.ref && pl.ref.group) ? pl.ref : null;
    if (host) {
      if (pl.stick === "car" && host._proxy && CBZ.carInstances) CBZ.carInstances.release(host);
      host.group.updateWorldMatrix(true, false);
      host.group.worldToLocal(_v);
      ch.mesh.position.copy(_v);
      host.group.getWorldQuaternion(_q).invert();
      ch.mesh.quaternion.premultiply(_q);
      host.group.add(ch.mesh);
      ch[pl.stick] = host;
    } else {
      ch.mesh.position.copy(_v);
      // a wall or a door is a CONTACT charge (breach.js opens what it is stuck
      // to); a brick on the floor is not
      if (pl.stick === "wall") ch.wall = { x: _nn.x, y: _nn.y, z: _nn.z };
      if (!ch.mine && pl.stick === "wall") { ch.door = streetDoor(pl.ref, _v.x, _v.y, _v.z); if (ch.door) ch.door._charge = true; }
      if (CBZ.scene && ch.mesh.parent !== CBZ.scene) CBZ.scene.add(ch.mesh);
    }
    if (byHand && !ch.mine && pl.stick !== "ground") tape(ch.mesh, pl.stick === "body" ? 0.10 : 0.19);
  }
  /* TWO STRIPS OF TAPE over it, their ends pressed flat on whatever it hangs on. */
  let tapeMat = null; const tapes = {};
  function tape(m, wing) {
    let G = tapes[wing];
    if (!G) {
      const T = (m.userData.thick || 0.076) / 2 + 0.002, w = 0.055, P = [], I = [];
      for (const x of [-0.085, 0.078]) {
        const run = [[-T - wing * 0.9, -T + 0.003], [-0.062, -T + 0.003], [-0.053, -T + 0.02], [-0.053, T], [0.053, T], [0.053, -T + 0.02], [0.062, -T + 0.003], [T + wing, -T + 0.003]], b = P.length / 3, lean = x < 0 ? 0.012 : -0.016;
        for (const q of run) P.push(x - w / 2 + lean * q[0] * 6, q[1], q[0], x + w / 2 + lean * q[0] * 6, q[1], q[0]); for (let i = 0; i < run.length - 1; i++) { const k = b + i * 2; I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
      G = tapes[wing] = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); G._shared = true;
    }
    if (!tapeMat) { tapeMat = new THREE.MeshPhongMaterial({ color: 0x8e9396, shininess: 26, specular: 0x33373a, side: THREE.DoubleSide }); tapeMat._shared = true; }
    const t = new THREE.Mesh(G, tapeMat); t.castShadow = false; t.receiveShadow = true; m.add(t);
  }
  // the hinged street door it is stuck to, if it is one
  function streetDoor(ref, x, y, z) {
    if (ref && ref._street && !ref._street.demolished) return ref._street; const L = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : null; if (!L) return null;
    for (const d of L) if (d && !d.demolished && !d.sliding && d.pivot && d.pivot.isObject3D && Math.abs(d.wx - x) + Math.abs(d.wz - z) < 4 && Math.hypot(d.wx - x, d.wz - z) < (d.w || 1.2) / 2 + 0.12 && Math.abs((d.doorY || y) - y) < 2) return d;
    return null;
  }
  /* A DOOR GOES IN AS A DOOR: off its hinges, flat, turning, into the room, bent where the charge sat; what is left of
     the frame is splinters. It lies where it lands (systems/debris.js). */
  function blowDoor(d, p) {
    if (!d || d.demolished) return; const D = CBZ.debris; d.demolished = true; d.blown = true; d.open = false;
    if (d.colIn && CBZ.colliderRemove) { CBZ.colliderRemove(d.col); d.colIn = false; } if (CBZ.doorLeaf) CBZ.doorLeaf.set(d, null, false); if (CBZ.losRemoveMany) CBZ.losRemoveMany([d.leaf, d.leaf2].filter(Boolean));
    [d.pivot, d.pivot2].forEach(function (v, i) {
      if (!v) return; const off = i ? -1 : 1;
      if (D && D.adopt) try { D.adopt(v, { whole: "all", kind: d.home ? "wood" : "metal", owner: "street-door", velocity: new THREE.Vector3(d.inx * (8 + rng() * 2) + off * d.inz * 0.8, 1.6 + rng(), d.inz * (8 + rng() * 2) - off * d.inx * 0.8), angular: new THREE.Vector3(d.inz * -3.4 + (rng() - 0.5) * 2, off * (2 + rng() * 2.5), d.inx * 3.4 + (rng() - 0.5) * 2) }); } catch (e) {}
      v.visible = false;
    });
    if (D && D.chips) for (const s of [-1, 1]) try { D.chips(d.wx - d.inz * s * (d.w || 1) * 0.5, p.y, d.wz + d.inx * s * (d.w || 1) * 0.5, { kind: "wood", count: 12, power: 1.3, dir: { x: d.inx, y: 0.15, z: d.inz }, dust: false }); } catch (e) {}
  }
  CBZ.cityC4PlantAt = pl => plantAt(pl);
  CBZ.cityMinePlantAt = pl => plantAt(pl, true);
  CBZ.cityC4MaxPlanted = function () { return C4.maxPlanted; };

  // ---- THROW: the same brick, given to gravity. It arms on first contact and
  // becomes an ordinary stuck charge — so a charge you cannot reach (across a
  // yard, up a stairwell, onto a moving car) is still a charge you can place.
  // A THROWN charge that lands loose is deliberately NOT a contact breach:
  // systems/breach.js only opens what a charge is STUCK to, which is the real
  // distinction between a satchel charge and a bomb lying on the floor.
  function tryThrow(mine = false) {
    const P = CBZ.player, e = econ();
    if (!P || !P.pos || P.dead || P.driving || !e || !c4Live()) return false;
    if (!canUse(mine)) return false;
    const f = aimFwd();
    const pitch = CBZ.fps?.active ? -(CBZ.fps.fp || 0) : (CBZ.cam?.pitch || 0);
    const h = CBZ.playerChar?.stature || 1, strength = CBZ.careerBuild?.stats().strength || 1;
    const speed = C4.throwSpeed * strength, horizontal = speed * Math.cos(pitch);
    const v = P.vel || P; // same running carry as the other thrown items
    const vx = f.x * horizontal + (Number.isFinite(v.vx) ? .6 * v.vx : 0);
    const vz = f.z * horizontal + (Number.isFinite(v.vz) ? .6 * v.vz : 0);
    const ch = { mine, mesh: mine ? CBZ.cityMineMesh() : buildMesh(), car: null, body: null, wall: null, det: null, blink: rng(),
      x: P.pos.x, y: (P.pos.y || 0) + 1.45 * h, z: P.pos.z,
      fly: { vx, vy: -Math.sin(pitch) * speed + 2.2 * strength, vz, t: 0 } };
    ch.mesh.position.set(ch.x, ch.y, ch.z);
    if (CBZ.scene) CBZ.scene.add(ch.mesh);
    finishPlant(ch);
    if (planted.indexOf(ch) < 0) return false;
    // Check the reach from shoulder to palm too. Spawning at the end of
    // the arm let a tap throw through a closed door at touching distance.
    travel(ch, f.x * .55 * h, 0, f.z * .55 * h, 0, 0);
    return true;
  }
  CBZ.cityC4Throw = () => tryThrow();
  CBZ.cityMineThrow = () => tryThrow(true);

  function travel(ch, dx, dy, dz, dt, lag) {
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-9) return;
    _n.set(dx, dy, dz).multiplyScalar(1 / len);
    const hit = CBZ.heldItem?.surface?.(ch, _n, len, dt, lag);
    if (hit) {
      seat(ch, CBZ.heldItemModel.placement(hit, len + .0001, ch.mesh.userData.thick), false);
      return;
    }
    ch.x += dx; ch.y += dy; ch.z += dz;
    ch.mesh.position.set(ch.x, ch.y, ch.z);
    ch.mesh.rotation.x += dt * 6; ch.mesh.rotation.z += dt * 4;
  }

  // Exact constant-acceleration endpoints. Split long frames so a chord
  // stays within a few millimetres of the arc. Each chord is swept, so
  // thin panels and moving vehicles cannot slip between point probes.
  function stepFlight(ch, dt) {
    const fl = ch.fly;
    for (let left = dt; left > 1e-8 && ch.fly;) {
      const h = Math.min(left, .04);
      travel(ch, fl.vx * h, (fl.vy - 9 * h) * h, fl.vz * h, h, left);
      fl.vy -= 18 * h; fl.t += h; left -= h;
      if (!ch.fly) return;
      const floor = CBZ.floorAt ? CBZ.floorAt(ch.x, ch.z, ch.y) || 0 : 0;
      // Fallback for modes with just a terrain sampler and no surface index.
      if (ch.y <= floor || fl.t > 12) {
        seat(ch, { stick: "ground", normal: _up, pos: { x: ch.x, y: floor + (ch.mesh.userData.thick || .076) / 2, z: ch.z } }, false);
      }
    }
  }

  // ---- DETONATE: every planted charge, rippled 0.12s apart so a daisy-chain
  // reads as a rolling barrage instead of one merged flash ----
  function detonateAll() {
    if (!remoteCount()) return false;
    /* DET CORD. FM 90-10-1 app.M is explicit: breaching charges are "primed
       with detonating cord or MDI to obtain SIMULTANEOUS detonation, which
       will blow a hole large enough for a man to fit through". Two bricks
       going off a tenth of a second apart are two small bangs; two bricks
       going off together are one big one. So charges stuck within CLUSTER_R
       of each other fire as ONE charge and their masses ADD.

       This is what makes a door priced in POUNDS mean something: a 5 lb brick
       opens a branch vault, a reserve vault wants 10 lb, and the answer is to
       go back for a second charge and set them side by side. The table stops
       being a lookup and becomes a decision. */
    const CLUSTER_R = 2.5, CR2 = CLUSTER_R * CLUSTER_R;
    const pos = [];
    for (let i = 0; i < planted.length; i++) pos.push(chargeWorldPos(planted[i], new THREE.Vector3()));
    const claimed = new Array(planted.length).fill(false);
    let wave = 0;
    for (let i = 0; i < planted.length; i++) {
      if (planted[i].mine || claimed[i] || planted[i].det != null) continue;
      claimed[i] = true;
      const lead = planted[i];
      let lb = C4.lb;
      for (let j = i + 1; j < planted.length; j++) {
        if (planted[j].mine || claimed[j] || planted[j].det != null) continue;
        if (pos[i].distanceToSquared(pos[j]) > CR2) continue;
        claimed[j] = true;
        lb += C4.lb;
        // the satellite's explosive went into the lead's bang — it vanishes
        // with it, on the same frame, and never fires a second blast
        planted[j].det = 0.05 + wave * 0.12;
        planted[j].silent = true;
      }
      lead.lb = lb;
      lead.det = 0.05 + wave * 0.12;
      wave++;
    }
    return true;
  }

  // what the charge does to the very thing it sat on, and the dust that stands behind it afterwards
  function cut(ch, p, door) {
    const n = ch.wall; if (door) blowDoor(door, p);
    if (n && CBZ.volfx && CBZ.volfx.room && CBZ.smokeBodies) try { const x = p.x - n.x * 2.2, z = p.z - n.z * 2.2, B = CBZ.volfx.room(x, p.y, z); if (B) CBZ.smokeBodies.blast({ x: x, y: p.y, z: z, R0: 1.5, gy: B.y0, dust: [0.44, 0.42, 0.39], style: "c4", room: B }); } catch (e) {}
    if (ch.car && !ch.car.dead && CBZ.cityCarImpact) {              // its side stove in, the door off, a second bite lower down
      const c = ch.car, cx = c.pos.x - p.x, cz = c.pos.z - p.z, l = Math.hypot(cx, cz) || 1, dir = new THREE.Vector3(cx / l, -0.12, cz / l), at = new THREE.Vector3(p.x, p.y, p.z), still = { r: 1.05, vel: { x: cx / l * 14, z: cz / l * 14 } };
      try { CBZ.cityCarImpact(c, at, dir, 40, still); at.y -= 0.25; CBZ.cityCarImpact(c, at, dir, 34, { r: 0.7, vel: still.vel }); } catch (e) {}
      const h = c.heading || 0, lx = -(Math.cos(h) * cx - Math.sin(h) * cz), lz = -(Math.sin(h) * cx + Math.cos(h) * cz), D = CBZ.debris;
      if (Math.abs(lx) > 0.5 && CBZ.carDents && CBZ.carDents.take) try { const d = CBZ.carDents.take(c, "door:" + (lz > -0.35 ? "F" : "R") + (lx > 0 ? "L" : "R")); if (d && D && D.adopt) D.adopt(d, { whole: "all", kind: "metal", owner: "wreck", velocity: new THREE.Vector3(-cx / l * 4, 6.5, -cz / l * 4), angular: new THREE.Vector3(rng() * 8 - 4, rng() * 8 - 4, 5) }); } catch (e) {}
    }
  }

  function boom(ch) {
    const p = chargeWorldPos(ch, _v);
    const stuck = !!(ch.wall || ch.car || ch.machine || ch.body), door = ch.door && !ch.door.demolished ? ch.door : null;
    removeCharge(ch);
    if (!c4Live()) return;
    // a satellite consumed by a det-cord cluster already went off inside the
    // lead charge's bang — it must not fire a second one.
    if (ch.silent) return;
    if (ch.mine) {
      // A sensor event uses the ordinary area effect. No remote grouping,
      // automatic door destruction or special wall-breach logic.
      const by = CBZ.city?.playerActor || CBZ.player;
      if (CBZ.detonate) CBZ.detonate(p.x, p.y, p.z, "proximity", { by, byPlayer: true });
      else CBZ.cityExplosion?.(p.x, p.z, { y: p.y, power: 1, radius: 6, byPlayer: true, kind: "proximity" });
      CBZ.cityCrime?.(120, {x:p.x, z:p.z, type:"bombing"});
      CBZ.cityAlarm?.(p.x, p.z, 40, 1.6, by);
      CBZ.cityPostEvent?.({type:"explosion",pos:{x:p.x,y:p.y,z:p.z},radius:80,intensity:2});
      return;
    }

    /* THE CHARGE TABLE (systems/breach.js) OWNS WHAT A STUCK CHARGE OPENS.
       This is the owner's "real math, put into Gang City and then throughout
       my games": 5 lb of C4 against non-reinforced concrete is the doctrinal
       ONE-MAN hole, and a charge that is STUCK to something opens it while a
       standoff blast only wrecks it. contactBreach fires the SAME explosion
       the rocket already uses — "C4 can use the same explosion" — then either
       defeats a registered target (a prison door, a vault) or carves an
       opening sized by the charge. Outside city it is also the whole boom,
       because the city-only fan-out below is skipped there. */
    if (ch.machine && !ch.machine.destroyed) {
      const m = ch.machine, craft = m.group.userData.craft;
      const damage = 260 * (ch.lb || C4.lb) / C4.lb;
      if (craft && CBZ.airCraftDamage) CBZ.airCraftDamage(craft, damage, p.x, p.z);
      else if (m.civilian && CBZ.cityDamageCivilAircraft) CBZ.cityDamageCivilAircraft(m, damage, p, { byPlayer: true });
      else if (CBZ.strike?.hardware && CBZ.blastLaw) {
        const W = CBZ.blastLaw.lbToKg(ch.lb || C4.lb);
        CBZ.strike.hardware(p, W, CBZ.strike.numbers("c4", { W }), { attachedMachine: m });
      }
    }
    if (CBZ.contactBreach) {
      const res = CBZ.contactBreach(p.x, p.y, p.z, {
        lb: ch.lb || C4.lb, contact: stuck, byPlayer: true,
        normal: ch.wall || null, cause: "explosion", kind: "c4", dir: ch.wall || null, door: !!door,
      });
      cut(ch, p, door);
      if (res && res.kind === "undercharged") {
        note("The door held, that needs " + (res.needLb || 0) + " lb on it.", 2);
      }
      // contactBreach already detonated; the city couplings below still run.
      if (g.mode !== "city") {
        if (ch.body && CBZ.hurtWorldActor) { try { CBZ.hurtWorldActor(ch.body, 1e6, { fromX: p.x, fromZ: p.z, byPlayer: true, cause: "explosion" }); } catch (e2) {} }
        // A BOMB INSIDE THE WIRE IS THE LOUDEST THING A PRISONER CAN DO. The
        // city couples its blast to cityCrime/cityAlarm below; the pen's
        // equivalents are heat and the guards' heads turning — the same
        // coupling world/door.js's defeat() already applies, now applied to
        // EVERY prison detonation, not only the ones that pay a priced door.
        if (g.mode === "escape") {
          if (CBZ.addHeat) CBZ.addHeat(70);
          const gds = CBZ.guards || [];
          for (let i = 0; i < gds.length; i++) if (gds[i] && !gds[i].dead) gds[i].alert = Math.max(gds[i].alert || 0, 1);
        }
        return;
      }
      if (ch.wall && CBZ.cityBlastWall) CBZ.cityBlastWall({ x: p.x, y: p.y, z: p.z }, ch.wall, { power: 1.8 });
      if (ch.car && !ch.car.dead && CBZ.cityDamageCar) CBZ.cityDamageCar(ch.car, 260, { byPlayer: true });
      if (CBZ.cityShatter) CBZ.cityShatter(p.x, p.z, C4.radius + 2);
      if (CBZ.cityCrime) CBZ.cityCrime(150, { x: p.x, z: p.z, type: "bombing" });
      if (CBZ.cityAlarm && CBZ.city) CBZ.cityAlarm(p.x, p.z, 45, 1.8, CBZ.city.playerActor);
      if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "explosion", pos: p, radius: 80, intensity: 2.0 });
      return;
    }
    if (g.mode !== "city") return;               // no breach block loaded: legacy city-only path
    // THE ORDNANCE BUS (systems/impactbus.js): one verb replaces the blast
    // fan-out this function used to spell out. The "c4" row carries the same
    // power/radius C4 always had (1.4 / 6) plus the two things the inline call
    // could not express — a structural multiplier into city/structural.js's
    // ledger and a small ignition — so a wall charge now genuinely WOUNDS the
    // building instead of scorching it. A charge up a wall still blooms THERE
    // (y), and a wall charge drives its damage INTO the facade (-normal), which
    // is what makes a breaching charge read like one.
    // DEGRADE-SAFE: no bus loaded => the exact pre-bus call, unchanged.
    const by = (CBZ.city && CBZ.city.playerActor) || CBZ.player || null;
    if (CBZ.detonate) {
      CBZ.detonate(p.x, p.y, p.z, "c4", {
        by: by, byPlayer: true,
        dirx: ch.wall ? -ch.wall.x : 0, dirz: ch.wall ? -ch.wall.z : 0,
        normal: ch.wall || null,          // the look throws OUT of the wall (crashfx)
      });
    } else if (CBZ.cityExplosion) {
      const o = { power: C4.power, radius: C4.radius, byPlayer: true, kind: "c4", normal: ch.wall || null };
      if (p.y > 3) o.y = p.y;                 // a charge up a wall blooms THERE
      CBZ.cityExplosion(p.x, p.z, o);
    }
    if (ch.wall && CBZ.cityBlastWall) CBZ.cityBlastWall({ x: p.x, y: p.y, z: p.z }, ch.wall, { power: 1.8 });
    if (ch.car && !ch.car.dead && CBZ.cityDamageCar) CBZ.cityDamageCar(ch.car, 260, { byPlayer: true });
    if (CBZ.cityShatter) CBZ.cityShatter(p.x, p.z, C4.radius + 2);
    if (CBZ.cityCrime) CBZ.cityCrime(150, { x: p.x, z: p.z, type: "bombing" });
    if (CBZ.cityAlarm && CBZ.city) CBZ.cityAlarm(p.x, p.z, 45, 1.8, CBZ.city.playerActor);
    if (CBZ.cityPostEvent) CBZ.cityPostEvent({ type: "explosion", pos: p, radius: 80, intensity: 2.0 });   // crowd panic bus (cityevents.js): a blast is the loudest, widest scare
    if (CBZ.cityEvent) CBZ.cityEvent("explosion", { x: p.x, z: p.z, panic: 12, damage: 6 }, { silent: true, noWanted: true });
  }

  // ---- [B] = TAKE THE CHARGE IN HAND. There is no plant/detonate key any
  // more: the brick and the detonator are held objects (systems/helditems.js)
  // and the ONE use input does what the thing in your hand does. [B] is only
  // the shortcut that puts the brick (or, with none left, the detonator) in
  // your hand; pressed again it swaps brick <-> detonator. Flying the bomber,
  // [B] stays the bomb bay (city/strategic.js).
  addEventListener("keydown", function (e) {
    if (e.repeat) return;
    if ((e.key || "").toLowerCase() !== "b") return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!c4Live() || g.state !== "playing") return;
    if (CBZ.cityMenuOpen || CBZ.invOpen || !CBZ.player || CBZ.player.dead) return;
    if (CBZ.player._aircraft) return;
    if (!(count() > 0 || remoteCount())) return;
    const H = CBZ.heldItem;
    if (!H) return;
    e.preventDefault();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    const cur = H.current();
    H.select(cur === "c4" && remoteCount() ? "detonator" : (count() > 0 ? "c4" : "detonator"));
  }, true);

  // headless / phone / harness handles
  CBZ.cityC4Count = count;
  CBZ.cityC4Planted = remoteCount;
  CBZ.cityMinePlanted = () => liveMines;
  CBZ.cityMineCount = mineCount;
  CBZ.cityMineMaxPlanted = () => MINE.maxPlanted;

  CBZ.cityC4Detonate = detonateAll;

  // The owner simulates the sensor. Compare positions, not facing or
  // idle animation. Cache just the nearby candidates and sweep between
  // samples so a fast vehicle can cross the whole circle in a slow frame.
  const movers = [], minePose = new THREE.Quaternion();
  const range2 = MINE.range ** 2;
  function moved(ch, a, p, vehicle, owner) {
    if (!p || a.dead || a.destroyed || a.loading || a.escaped || a.hp === 0) return false;
    const x = p.x, y = (p.y || 0) + (vehicle ? .65 : .85), z = p.z;
    if (Math.abs(x-ch.x)>22 || Math.abs(z-ch.z)>22 || Math.abs(y-ch.y)>6) return false;
    const dx = x-ch.x, dy = y-ch.y, dz = z-ch.z;
    let last = ch.motion.get(a);
    if (!last) {
      last = {};
      ch.motion.set(a,last);
    }
    const was = last.seq === ch.sample-1;
    const vx = x-last.x, vy = y-last.y, vz = z-last.z;
    last.seq = ch.sample; last.x=x; last.y=y; last.z=z;
    if (!ch.armed || !was || (owner && !ch.ownerClear)) return false;
    const dist2 = vx*vx + vy*vy + vz*vz;
    if (!(dist2 > .0009) || dist2 > 400 || Math.abs(vy)>2.25) return false;
    const t = Math.max(0, Math.min(1, (dx*vx + dy*vy + dz*vz)/dist2));
    const u = dx-t*vx, v = dy-t*vy, w = dz-t*vz;
    if (u*u+v*v+w*w > range2 || Math.abs(v)>2.25) return false;
    if (ch.wall && ch.wall.x*u + ch.wall.y*v + ch.wall.z*w < -.04) return false;
    return !CBZ.clearLineOfFire || CBZ.clearLineOfFire(ch.x,ch.y,ch.z,x-t*vx,y-t*vy,z-t*vz);
  }
  function scan(ch) {
    ch.sample++;
    const P=CBZ.player, ride=P?._vehicle || P?._aircraft, at=ride?.pos || P?.pos;
    const wasClear=ch.ownerClear;
    if (at && !ch.ownerClear && (at.x-ch.x)**2+(at.z-ch.z)**2+((at.y||0)-ch.y)**2 > (MINE.range+.4)**2) ch.ownerClear=true;
    if (P && moved(ch,P,at,!!ride,true) && wasClear) return true;
    const carrier = ch.machine || ch.body || ch.car;
    if (carrier && carrier!==ride && moved(ch,carrier,carrier.pos || carrier.group?.position,!!(ch.machine||ch.car),false)) return true;
    for (let i=0;i<movers.length;i++) {
      const a=movers[i];
      if (!a || a===P || a.isPlayer || a===carrier || a===ride || a.group && a.group===CBZ.playerChar?.group) continue;
      const pos=a.driving && (a.carWay?.last?.() || a.carVis?.position) || a.way?.last?.() || a.pos || a.group?.position;
      if (moved(ch,a,pos,!!a.driving,false)) return true;
    }
    for (const list of [CBZ.cityCars, CBZ.cityMilitaryVehicles, CBZ.netBombTargets?.(ch.x,ch.z)]) {
      if (!list) continue;
      for (let i=0;i<list.length;i++) {
        const car=list[i];
        if (!car || car===ride || car===carrier || car.player || car.group && !car.group.parent) continue;
        if (moved(ch,car,car.pos || car.group?.position,true,false)) return true;
      }
    }
    return false;
  }
  function share(ch,force) {
    if (!CBZ.netMineUpdate || !CBZ.net?.active || ch.fly) return;
    if (!force && ch.sentArm===ch.armed && (ch.x-ch.sx)**2+(ch.y-ch.sy)**2+(ch.z-ch.sz)**2 < .01) return;
    const q=ch.mesh.getWorldQuaternion(minePose);
    ch.sx=ch.x; ch.sy=ch.y; ch.sz=ch.z; ch.sentArm=ch.armed;
    CBZ.netMineUpdate(ch.slot, [ch.x,ch.y,ch.z,q.x,q.y,q.z,q.w,ch.armed?1:0]);
  }
  CBZ.cityShareMines = function () { for(const ch of planted) if(ch.mine) share(ch,true); };
  // ---- per-frame: flight, LED blink, ripple countdown, and
  // the fresh-run reset (same g.elapsed-rewind trick the grenades use). ----
  let _lastElapsed = 0, _blink = 0;
  CBZ.onAlways(53.7, function (dt) {
    const el = g.elapsed || 0;
    if (el + 0.001 < _lastElapsed) { clearPlanted(); g.cityC4 = count(); }
    _lastElapsed = el;
    ensureItem();   // economy may (re)build after us — keep the catalog stocked
    if (!c4Live()) { if (planted.length) clearPlanted(); return; }
    if (!planted.length) return;
    // blink every LED in lockstep (armed charges strobe fast — last warning)
    _blink += dt;
    let rosterReady=false;
    for (let i = planted.length - 1; i >= 0; i--) {
      const ch = planted[i];
      if (ch.mine && g.state !== "playing") continue;
      const inFlight = !!ch.fly;
      // A delayed signal does not freeze a tumbling charge in midair.
      if (ch.fly) stepFlight(ch, ch.det != null ? Math.min(dt, ch.det) : dt);
      const host = ch.car || ch.machine || ch.body;
      if (host) {
        if (!ch.mesh.parent || !host.group?.parent || ch.mesh.parent !== host.group) {
          // Streaming may have recycled the group already. Keep the last
          // world transform, never its now-parentless local coordinates.
          if (ch.lastRotation) ch.mesh.quaternion.copy(ch.lastRotation);
          ch.mesh.position.set(ch.x, ch.y, ch.z);
          if (CBZ.scene) CBZ.scene.add(ch.mesh);
          ch.body = ch.car = ch.machine = null;
          const floor = CBZ.floorAt?.(ch.x, ch.z, ch.y) || 0;
          if (ch.y > floor + .05) ch.fly = { vx: 0, vy: 0, vz: 0, t: 0 };
        } else {
          chargeWorldPos(ch, _v);
          ch.mesh.getWorldQuaternion(ch.lastRotation || (ch.lastRotation = new THREE.Quaternion()));
        }
      }
      if (ch.mine) {
        if (ch.fly) {
          if (ch.sentArm !== undefined) CBZ.netMineUpdate?.(ch.slot,null);
          if (ch.armed) CBZ.setMineArmed(ch.mesh,false);
          ch.age=ch.waitScan=0; ch.armed=false; ch.sentArm=undefined;
          continue;
        }
        if (!inFlight) ch.age+=dt;
        const ready = ch.age+1e-7 >= MINE.arm && !ch.armed;
        if (ready) {
          ch.armed=true;
          CBZ.setMineArmed(ch.mesh,true);
        }
        ch.waitScan-=dt;
        if (ready || ch.waitScan<=0) {
          ch.waitScan=.09;
          share(ch,false);
          if (ch.age >= MINE.arm-.25) {
            if (!rosterReady) {
              movers.length=0;
              const people=CBZ.worldActors?.(movers);
              if (people && people!==movers) for(const a of people) movers.push(a);
              CBZ.netRemoteList?.(movers);
              CBZ.netPuppetTargets?.(movers);
              rosterReady=true;
            }
            if (scan(ch)) { boom(ch); continue; }
          }
        }
        const lamp=ch.mesh.userData.led;
        if (lamp) lamp.visible=ch.armed || (_blink * 3 % 1)<.5;
        continue;
      }
      if (ch.det != null) {
        ch.det -= dt;
        const armed = ch.mesh.userData.led;
        if (armed) armed.visible = (_blink * 9 % 1) < 0.6;
        if (ch.det <= 0) boom(ch);
        continue;
      }
      const led = ch.mesh.userData.led;
      if (led) led.visible = (_blink * 1.6 % 1) < 0.25;   // slow idle blink
    }
    if (rosterReady) movers.length=0;
  });
})();
