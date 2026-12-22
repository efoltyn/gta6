/* ============================================================
   systems/bodydoors.js — CBZ.bodyDoors: PEOPLE OPEN DOORS.

   Owner wave (2026-09-30): staff, the Secret Service, guards, cops and
   residents walked into shut doors and stood there. Every door system in
   the engine answered the PLAYER only (an [E], a tap, a card reader that
   saw him); a body walking a route met a shut leaf as a wall, and the
   navigator, which rasterises colliders, planned every route as if each
   shut door were concrete.

   ONE LAYER, EVERY GAME. Door owners declare their doors here through a
   PROVIDER (what a door is for this engine: its collider, open?, open it,
   may THIS person open it); the city's interior door kit
   (city/interior_programs.js CBZ.cityUnitDoors) and the prison's door
   registry (CBZ._prisonDoorSpecs, read below) are the two. Then:

     · CBZ.moves.step (entities/moves.js, which every AI body in every game
       walks through) asks `ahead()` a few times a second: a SHUT door across
       the next stride is opened if this person is cleared for it, and
       refused if not (m.doorBlockT, m.stuckN bumped, a pause): a free
       walker's brain picks another errand, a routed one waits as at any
       sealed door.
     · systems/navgrid.js (one navigator, both games) plans THROUGH a shut
       door this person may open and around one he may not (`passable`).
     · a door a body opened shuts behind it once nobody is in or near the
       doorway (a door the player opened is his and stays as he left it).

   CLEARANCE is the provider's `may(rec, actor)`:
     city   a room of state / an office (free): anybody; the Situation Room
            (secured): the President's staff, the detail, police; a flat:
            whoever carries its key (housing.js hands the tenant one);
     prison a room door with no lock: anybody; a card / key / padlock door:
            officers (CBZ.guards); the Warden's office: the warden; a CELL
            FRONT: nobody. Cell fronts are racked by the schedule, the console
            and the officer's own keys, never by a man walking up to them.
============================================================ */
(function () {
  "use strict";
  const CBZ = (typeof window !== "undefined" ? window : globalThis).CBZ;
  if (!CBZ) return;

  // ---- the registry: every door collider, tagged, in an 8 m hash ---------
  // col._bd = { p: provider, rec }  (the tag is also what navgrid reads)
  const CELL = 8;
  const GRID = new Map();
  const key = (x, z) => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
  function tag(col, p, rec) {
    if (!col || !p) return;
    if (col._bd) { if (col._bd.rec === rec) return; untag(col); }
    col._bd = { p: p, rec: rec };
    col.door = true;
    const k = key((col.minX + col.maxX) / 2, (col.minZ + col.maxZ) / 2);
    let a = GRID.get(k);
    if (!a) GRID.set(k, a = []);
    a.push(col);
  }
  function untag(col) {
    if (!col || !col._bd) return;
    const a = GRID.get(key((col.minX + col.maxX) / 2, (col.minZ + col.maxZ) / 2));
    if (a) { const i = a.indexOf(col); if (i >= 0) a.splice(i, 1); }
    const k = OPENED.findIndex((o) => o.col === col);
    if (k >= 0) OPENED.splice(k, 1);
    col._bd = null;
  }
  function isOpen(col) {
    const e = col && col._bd;
    if (!e) return false;
    try { return !!e.p.isOpen(e.rec); } catch (err) { return false; }
  }
  function may(actor, col) {
    const e = col && col._bd;
    if (!e) return false;
    // a door racked in its frame (a building settling over a sinkhole,
    // world/sinkhole.js) opens for nobody
    if (col.jammed) return false;
    try { return !!e.p.may(e.rec, actor); } catch (err) { return false; }
  }
  // can THIS person get through this door collider right now (open, or his to open)?
  function passable(actor, col) {
    if (!col || !col._bd) return false;
    return isOpen(col) || may(actor, col);
  }

  // ---- AHEAD: the shut door across the next stride -------------------------
  // segment (px,pz)->(px+hx*L, pz+hz*L) against a box grown by r (slab test).
  // THROUGH the leaf, not past it: the stride must point across the door's
  // thin axis (a man walking along a row of cell fronts a hand off the bars
  // is not walking into any of them).
  function crosses(c, px, pz, hx, hz, L, r) {
    const thinX = (c.maxX - c.minX) < (c.maxZ - c.minZ);
    // Allow angled approaches (~77 deg off normal) so runners/fighters entering
    // a doorway from a corridor still pop the leaf, while strictly parallel
    // walking along a row of prison cell bars (~0) still ignores them.
    if (Math.abs(thinX ? hx : hz) < 0.22) return false;
    let t0 = 0, t1 = L;
    const lo = [c.minX - r, c.minZ - r], hi = [c.maxX + r, c.maxZ + r], p = [px, pz], h = [hx, hz];
    for (let i = 0; i < 2; i++) {
      if (Math.abs(h[i]) < 1e-9) { if (p[i] < lo[i] || p[i] > hi[i]) return false; continue; }
      let a = (lo[i] - p[i]) / h[i], b = (hi[i] - p[i]) / h[i];
      if (a > b) { const s = a; a = b; b = s; }
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) return false;
    }
    return true;
  }
  const LOOK = 1.45;                      // metres of stride looked down (clears door before fast runners bump the leaf)
  let nOpened = 0, nRefused = 0;
  /* -> null (nothing shut ahead), "open" (opened it / it is opening), "deny" */
  function ahead(m, pos, hx, hz, dist) {
    if (!GRID.size || !pos) return null;
    const L = Math.min(LOOK, (dist || LOOK) + 0.3);
    const x = pos.x, z = pos.z, y = pos.y || 0;
    const gx0 = Math.floor((Math.min(x, x + hx * L) - 2) / CELL), gx1 = Math.floor((Math.max(x, x + hx * L) + 2) / CELL);
    const gz0 = Math.floor((Math.min(z, z + hz * L) - 2) / CELL), gz1 = Math.floor((Math.max(z, z + hz * L) + 2) / CELL);
    const actor = m && m.actor;
    for (let i = gx0; i <= gx1; i++) for (let j = gz0; j <= gz1; j++) {
      const a = GRID.get(i + "," + j);
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const c = a[q];
        if (c.y0 != null && (y < c.y0 - 0.7 || y > c.y0 + 1.5)) continue;   // another storey
        if (!crosses(c, x, z, hx, hz, L, 0.28)) continue;
        if (isOpen(c)) continue;
        if (!may(actor, c)) { refuse(m, actor, c); return "deny"; }
        const e = c._bd;
        try { e.p.set(e.rec, true, undefined, actor); } catch (err) {}
        if (isOpen(c)) {
          nOpened++;
          if (!OPENED.some((o) => o.col === c)) OPENED.push({ col: c, t: 0, clear: 0 });
        }
        return "open";
      }
    }
    return null;
  }
  // REFUSED: the body stops at the leaf and stands a beat; a free walker gives
  // the errand up, and the navigator already plans with the door counted shut
  // for him (navgrid's `passable`).
  const REFUSED_AT = new Map();          // door id -> refusals (the audit's "where")
  function refuse(m, actor, col) {
    nRefused++;
    const rid = (col._bd && col._bd.rec && (col._bd.rec.id || col._bd.rec.label)) || "?";
    if (REFUSED_AT.size < 64 || REFUSED_AT.has(rid)) REFUSED_AT.set(rid, (REFUSED_AT.get(rid) | 0) + 1);
    if (actor) actor._doorDenied = col;
    /* A BODY THE NAVIGATOR STEERS IS LEFT TO IT (it has a `_nav` record:
       systems/navgrid.js walks him, straight shot or route). The navigator
       already plans with this door shut for him and its sealed wait is the
       answer at a door that is the only way; the leaf's collider holds him.
       Holding him here as well (or throwing his route away) fought it:
       measured on the prison nav gate, 23% -> 31% of the cast's movement
       stalled at the corridor grilles. */
    if (actor && actor._nav) return;
    // a free walker is told (stuckN: entities/npc.js picks another spot,
    // peds.js drops the path) and stands a beat at a door he cannot open
    if (m) { m.doorBlockT = 1.5; if ((m.stuckN | 0) < 3) m.stuckN = 3; }
    if (actor && typeof actor.pause === "number") actor.pause = Math.max(actor.pause, 0.8);
  }

  /* ---- THE PLAYER IS A BODY TOO ----------------------------------------------
     OWNER (iPad, the President's house): "When you run into doors, they
     don't open." Only [E] opened a door for the player; a staffer walking
     the same corridor pushed straight through. Same rule now, one place: a
     SHUT door across the player's next stride (his DESIRED motion,
     player.moveX/moveZ, which a blocking leaf cannot zero) opens if the
     door's owner says the player may walk through it (provider.playerMay):
     in the city an unlocked door of state or office, or one already forced.
     A locked flat, the Situation Room's secured door: still [E] / a key.
     A door he opens, walking into it or with [E], stays as he left it
     (OWNER: "they should open when the player runs into them, not close
     automatically"); a door a body opened on its route shuts behind it. A provider with no
     playerMay (the prison: its doors are the game) is never pushed. */
  const PLOOK = 0.75;                     // metres of stride: the body's radius and a step
  let nPushed = 0;
  function playerStep() {
    const P = CBZ.player, g = CBZ.game;
    const pushOk = CBZ.economyMode ? CBZ.economyMode() : (g && g.mode === "city");
    if (!P || !P.pos || P.dead || P.driving || !g || !pushOk || !GRID.size) return null;
    const mx = +P.moveX || 0, mz = +P.moveZ || 0, sp = Math.hypot(mx, mz);
    if (sp < 0.4) return null;
    const hx = mx / sp, hz = mz / sp, x = P.pos.x, z = P.pos.z, y = P.pos.y || 0;
    const gx0 = Math.floor((Math.min(x, x + hx * PLOOK) - 2) / CELL), gx1 = Math.floor((Math.max(x, x + hx * PLOOK) + 2) / CELL);
    const gz0 = Math.floor((Math.min(z, z + hz * PLOOK) - 2) / CELL), gz1 = Math.floor((Math.max(z, z + hz * PLOOK) + 2) / CELL);
    for (let i = gx0; i <= gx1; i++) for (let j = gz0; j <= gz1; j++) {
      const a = GRID.get(i + "," + j);
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const c = a[q], e = c._bd;
        if (!e || typeof e.p.playerMay !== "function") continue;
        if (c.y0 != null && (y < c.y0 - 0.7 || y > c.y0 + 1.5)) continue;
        if (!crosses(c, x, z, hx, hz, PLOOK, 0.3)) continue;
        if (isOpen(c)) continue;
        let ok = false;
        try { ok = !!e.p.playerMay(e.rec); } catch (err) { ok = false; }
        if (!ok) return "deny";
        try { e.p.set(e.rec, true, "push", P); } catch (err) {}
        if (isOpen(c)) {
          nPushed++;
          if (!OPENED.some((o) => o.col === c)) OPENED.push({ col: c, t: 0, clear: 0 });
        }
        return "open";
      }
    }
    return null;
  }

  /* ---- WITH HIS HAND ON IT --------------------------------------------------
     Every door flew open a stride and a half before the man walking at it, on
     its own, and he strolled through with his hands by his sides. Whoever walks,
     and is near enough to be made out, puts a palm on the leaf and pushes it
     ahead of him: it opens as far as he has come, his hand stays on the spot it
     landed on, and he goes a little slower while he does it. (Runners, the far
     away and doors that come towards their opener are as they were.)
       push(rec, who, s, leaf, ang, dt) -> how far the leaf may be open now,
           0..1, or null: he is not pushing, let it swing. s = metres from him
           to the door's plane, falling as he comes; ang = the leaf's full swing
           (rad). The leaf is where his arm is: at arm's length in front of him.
       palm(actor, ch, leaf, K, y, key, hinge) -> true while the hand is on. K
           keeps the spot, in the leaf's own frame. (The player's palm on a
           street door, city/buildings.js, is this one.) */
  const HAND2 = 16 * 16, _pp = { x: 0, y: 0, z: 0 };
  let _pq = null, _pn = null, nHands = 0;
  function palm(actor, ch, leaf, K, y, key, hinge) {
    const V = CBZ.verbs, T3 = CBZ.THREE || (typeof THREE !== "undefined" ? THREE : null), p = posOf(actor);
    if (!V || !V.touch || !V.touchSurface || !T3 || !p || !ch || !ch.group || !leaf) { K._palmL = null; return false; }
    if (!_pq) _pq = new T3.Vector3(); if (!_pn) _pn = new T3.Vector3();
    if (!K._palmL || K._palmOf !== actor || K._palmLeaf !== leaf) {
      _pp.x = p.x; _pp.y = y; _pp.z = p.z; K._palmArm = null;
      if (hinge) {
        // the arm on the hinge's side, the hand in front of its own shoulder
        const P = ch.parts || {}, d2 = function (o) { o.getWorldPosition(_pn); return (_pn.x - _pq.x) * (_pn.x - _pq.x) + (_pn.z - _pq.z) * (_pn.z - _pq.z); };
        hinge.getWorldPosition(_pq);
        const lx = p.x - _pq.x, lz = p.z - _pq.z, fx = Math.sin(ch.group.rotation.y), fz = Math.cos(ch.group.rotation.y), side = lx * fz - lz * fx > 0 ? 1 : -1;
        _pp.x -= fz * side * 0.14; _pp.z += fx * side * 0.14;
        if (P.la && P.ra) K._palmArm = d2(P.la) < d2(P.ra) ? "l" : "r";
      }
      const s = V.touchSurface(leaf, _pp, y, 0.14);
      if (!s) return false;
      leaf.updateWorldMatrix(true, false);
      K._palmOf = actor; K._palmLeaf = leaf;
      K._palmL = leaf.worldToLocal(s.point.clone());
      K._palmN = s.normal.clone().applyMatrix3(new T3.Matrix3().getNormalMatrix(leaf.matrixWorld).invert()).normalize();
    }
    leaf.updateWorldMatrix(true, false);
    _pq.copy(K._palmL); leaf.localToWorld(_pq);
    _pn.copy(K._palmN).transformDirection(leaf.matrixWorld);
    // in front of the chest, within an arm: else the hand lets go
    const yaw = ch.group.rotation.y, dx = _pq.x - p.x, dz = _pq.z - p.z;
    if (dx * Math.sin(yaw) + dz * Math.cos(yaw) < 0.14 || Math.hypot(dx, dz) > (hinge ? 0.95 : 0.72)) { K._palmL = null; return false; }
    V.touch(actor, { point: _pq, normal: _pn, kind: "palm", sustain: true, key: key, step: false, arm: K._palmArm || undefined });
    return true;
  }
  function walksAt(a) {
    const ch = a && a.char, P = CBZ.player && CBZ.player.pos, p = posOf(a), m = a && a._mv;
    if (!ch || !ch.group || ch.group.visible === false || !p || !P || !m || a.culled || a.ko > 0 || a.inCar || a.state === "flee" || a.state === "fight") return false;
    if (Math.hypot(m.vx || 0, m.vz || 0) > 2.2) return false;
    const dx = p.x - P.x, dz = p.z - P.z; return dx * dx + dz * dz < HAND2;
  }
  const ARM = 0.50;                       // metres in front of him a pushing palm is
  function push(rec, who, s, leaf, ang, dt) {
    if (rec._pw !== who) { rec._pw = who; rec._pt = 0; rec._ps = s; rec._palmL = null; }
    rec._pt += dt || 0.016;
    if (!walksAt(who) || s < -0.12 || s > 1.9 || rec._pt > 4) { rec._palmL = null; return null; }
    if (s < rec._ps - 0.02) { rec._ps = s; rec._pt = 0; }                     // he is coming: the four seconds are for one who has stopped
    who._mv.doorSlow = 0.12;
    const k = bodyK(who.char), arm = ARM * k;
    if (s < arm + 0.3 && palm(who, who.char, leaf, rec, (who.pos.y || 0) + 1.2 * k, "door", leaf.parent)) nHands++;
    // the palm is r out from the hinge: it is an arm's length ahead of him when the leaf stands at this angle
    const r = rec._palmL ? Math.max(0.35, Math.hypot(rec._palmL.x + leaf.position.x, rec._palmL.z + leaf.position.z)) : 0.6;
    // (past seventy degrees it is out of his arm's way: he lets go, and it swings the rest itself)
    return Math.min(0.72, Math.asin(Math.max(0, Math.min(1, (arm - s) / r))) / Math.max(0.5, Math.abs(ang || 1.6)));
  }
  /* AND PULLED, WHEN IT COMES TOWARDS HIM (a shop's door from inside). It is ajar as
     he puts his hand out, he takes it by its edge a step and a half before the
     doorway and swings it past himself to the wall as he walks on: the edge is in
     front of him at 55 degrees and beside him when it is open, never further than
     an arm. s0: where he has it in his hand; s1: where it is all the way open. */
  let _pe = null;
  function pull(rec, who, s, leaf, ang, dt) {
    const V = CBZ.verbs, T3 = CBZ.THREE || (typeof THREE !== "undefined" ? THREE : null), hinge = leaf && leaf.parent;
    if (rec._pw !== who) { rec._pw = who; rec._pt = 0; rec._ps = s; rec._palmL = null; rec._pe = null; }
    rec._pt += dt || 0.016;
    if (!T3 || !hinge || !walksAt(who) || s < 0.1 || s > 2.6 || rec._pt > 4) return null;
    if (s < rec._ps - 0.02) { rec._ps = s; rec._pt = 0; }
    if (!rec._pe || rec._plf !== leaf && rec._peOf !== leaf) {
      // the leaf's free edge, in its hinge's frame, and the side of it he is on
      const g = leaf.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox; leaf.updateMatrix();
      let far = 0, ex = 0, ez = 0; const q = new T3.Vector3();
      for (let i = 0; i < 4; i++) { q.set(i & 1 ? b.max.x : b.min.x, 0, i & 2 ? b.max.z : b.min.z).applyMatrix4(leaf.matrix); const d = Math.hypot(q.x, q.z); if (d > far) { far = d; ex = q.x; ez = q.z; } }
      const ax = Math.abs(ex) > Math.abs(ez), half = ax ? Math.abs(ez) : Math.abs(ex), L = Math.abs(ax ? ex : ez), sg = Math.sign(ax ? ex : ez);
      hinge.getWorldPosition(q); const p = who.pos, l = hinge.worldToLocal(q.set(p.x, q.y, p.z)), sd = Math.sign(ax ? l.z : l.x) || 1;
      rec._pe = ax ? { x: sg * (L - 0.12), z: sd * (half + 0.02), nx: 0, nz: sd, r: L - 0.12 } : { x: sd * (half + 0.02), z: sg * (L - 0.12), nx: sd, nz: 0, r: L - 0.12 }; rec._peOf = leaf;
    }
    const E = rec._pe, k = bodyK(who.char), full = Math.abs(ang || 1.6), A0 = 0.96;
    // (who comes close by the hinge has the whole leaf going past him: he takes it sooner)
    hinge.getWorldPosition(_pq || (_pq = new T3.Vector3())); const by = Math.sqrt(Math.max(0, (_pq.x - who.pos.x) * (_pq.x - who.pos.x) + (_pq.z - who.pos.z) * (_pq.z - who.pos.z) - s * s));
    const early = Math.max(0, Math.min(0.35, (0.62 - by) * 1.2)) * (E.r > 0.9 ? 1 : 0), s0 = E.r * 0.82 + 0.52 * k + early, s1 = Math.max(0.45, E.r * 0.86) + early;
    who._mv.doorSlow = 0.12;
    if (s < s0 + 0.32 && V && V.touch) {
      if (!_pn) _pn = new T3.Vector3(); if (!_pe) _pe = new T3.Vector3(0, 1, 0);
      hinge.updateWorldMatrix(true, false); const y = (who.pos.y || 0) + 1.12 * k; hinge.getWorldPosition(_pq); const ly = y - _pq.y;
      _pq.set(E.x, ly, E.z); hinge.localToWorld(_pq); _pn.set(E.nx, 0, E.nz).transformDirection(hinge.matrixWorld);
      const yaw = who.char.group.rotation.y, dx = _pq.x - who.pos.x, dz = _pq.z - who.pos.z, lat = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      if (dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0.02 && Math.hypot(dx, dz) < 0.86) {
        if (!rec._pArm) { const P = who.char.parts || {}, d2 = function (o) { o.getWorldPosition(_pe); return (_pe.x - _pq.x) * (_pe.x - _pq.x) + (_pe.z - _pq.z) * (_pe.z - _pq.z); }; hinge.getWorldPosition(_pq); rec._pArm = P.la && P.ra && d2(P.la) < d2(P.ra) ? "l" : "r"; _pq.set(E.x, ly, E.z); hinge.localToWorld(_pq); }
        _pe.set(0, 1, 0); V.touch(who, { point: _pq, normal: _pn, axis: _pe, kind: "handle", sustain: true, key: "door", step: false, arm: rec._pArm }); nHands++; rec._palmL = rec._pe;
      } else rec._palmL = null;
    }
    const a = s >= s0 ? A0 * Math.max(0, Math.min(1, (s0 + 0.35 - s) / 0.35)) : A0 + (full - A0) * Math.max(0, Math.min(1, (s0 - s) / Math.max(0.1, s0 - s1)));
    return Math.min(1, a / full);
  }
  function bodyK(ch) { const k = ch.group && ch.group.scale ? ch.group.scale.y : 1; return k > 0.3 && k < 1.6 ? k : 1; }

  // ---- AND IT SHUTS BEHIND THEM --------------------------------------------
  const OPENED = [];
  function posOf(b) { return b && !b.dead ? (b.pos || (b.group && b.group.position) || null) : null; }
  function anyPosOf(b) { return b && !b.culled && !b.inCar ? (b.pos || (b.group && b.group.position) || null) : null; }
  function bodyNear(col, pad) {
    const lists = [];
    const P = CBZ.player;
    if (P && P.pos) lists.push([P]);
    const e = col._bd;
    if (e && e.p.bodies) { try { const b = e.p.bodies(); if (b) for (let i = 0; i < b.length; i++) if (b[i]) lists.push(b[i]); } catch (err) {} }
    if (CBZ.cityCops) lists.push(CBZ.cityCops);
    if (CBZ.corpses && CBZ.corpses.list) lists.push(CBZ.corpses.list);
    for (let l = 0; l < lists.length; l++) {
      const L = lists[l];
      for (let i = 0; i < L.length; i++) {
        const b = L[i], p = anyPosOf(b);
        if (!p) continue;
        if (col.y0 != null && p.y != null && (p.y < col.y0 - 1.2 || p.y > col.y0 + 1.6)) continue;
        const down = !!(b.dead || (b.ko || 0) > 0 || (b._bf && b._bf.on) || (b.char && b.char.fall && b.char.fall.on) || b._ragSlot != null);
        // Dead/fallen bodies prop an already-open door open when lying across its threshold
        const r = down ? Math.min(pad, 1.15) : pad;
        if (p.x > col.minX - r && p.x < col.maxX + r && p.z > col.minZ - r && p.z < col.maxZ + r) return true;
        if (down && b.char && b.char.head && b.char.head.matrixWorld) {
          const he = b.char.head.matrixWorld.elements;
          if (he && he[12] > col.minX - 0.5 && he[12] < col.maxX + 0.5 && he[14] > col.minZ - 0.5 && he[14] < col.maxZ + 0.5) return true;
        }
      }
    }
    return false;
  }
  function tick(dt) {
    if (!OPENED.length) return;
    for (let i = OPENED.length - 1; i >= 0; i--) {
      const o = OPENED[i];
      const e = o.col._bd;
      if (!e || !isOpen(o.col)) { OPENED.splice(i, 1); continue; }
      // somebody else took the door over (the player opened it on his own
      // [E]): his door now, left as he leaves it
      if (e.p.ownedByBody && !e.p.ownedByBody(e.rec)) { OPENED.splice(i, 1); continue; }
      o.t += dt;
      if (bodyNear(o.col, 1.6)) { o.clear = 0; continue; }
      o.clear += dt;
      if (o.t > 1.0 && o.clear > 0.6) {
        try { e.p.set(e.rec, false); } catch (err) {}
        OPENED.splice(i, 1);
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onThirdDriving(34.32, function (dt) { playerStep(); tick(dt || 0.016); prisonSync(); });

  /* ---- THE PRISON'S PROVIDER -----------------------------------------------
     The prison's doors are already one registry (systems/interactions.js:
     CBZ._prisonDoorSpecs, every door primitive declares into it). This reads
     it; a spec may add `npc(actor)` to state its own clearance. */
  function isOfficer(a) {
    if (!a) return false;
    if (a.kind === "warden" || a.kind === "guard" || a.isGuard) return true;
    const G = CBZ.guards;
    return !!(G && G.indexOf(a) >= 0);
  }
  function specKeys(s) {
    try { return typeof s.keys === "function" ? s.keys() : s.keys; } catch (e) { return null; }
  }
  /* WHO MAY OPEN A PRISON DOOR (the rules world/corridorkit.js wrote for its
     own leaves, now the whole compound's):
       unlocked      anybody: an officer, an inmate, the warden
       Keycard       any officer: every officer on the floor is issued a card
       Corridor Key  any officer (the ring the floor rides)
       Gate Key      the gate post and the warden only
       Cell Key      nobody by walking: a cell is opened on purpose, with the
                     key, at the door; a CELL FRONT is racked by the schedule
     An officer who is tied, asleep or down opens nothing. A spec may state
     its own rule with `npc(actor)` (the Warden's office: the warden). */
  function awake(a) { return !!a && !a.dead && !(a.ko > 0) && !a.tied && !a.asleep; }
  function prisonMay(s, a) {
    if (s.permanent && s.permanent()) return true;
    if (!awake(a)) return false;
    if (typeof s.npc === "function") return !!s.npc(a);
    if (/^prison-cell-/.test(s.id || "")) return false;
    const k = specKeys(s);
    if (!s.keyed && !(k && k.length)) return true;               // a room door: a handle
    if (!isOfficer(a)) return false;
    if (k && k.indexOf("Gate Key") >= 0) return a.post === "gate" || a.kind === "warden";
    if (k && k.length === 1 && k[0] === "Cell Key") return false;
    return true;
  }
  const PRISON = {
    name: "prison",
    isOpen: function (s) { return !!(s.isOpen() || (s.permanent && s.permanent())); },
    // a body's hand, not the player's: specs whose set() books the player
    // (corridorkit's port alarm) hand an `npcSet`
    set: function (s, v) { return s.npcSet ? s.npcSet(v) : s.set(v); },
    may: prisonMay,
    bodies: function () { return [CBZ.guards, CBZ.npcs]; },
  };
  /* THE CARD READER'S QUESTION ("is somebody who may open me standing at
     me?"), asked by the prison's door owners (corridorkit, prisonwings,
     adminwing) of the one rule above instead of three private copies of it.
     Officers within R; an inmate only for a door with no lock, and closer. */
  function openerNear(s, x, z, R) {
    if (!s) return null;
    R = R || 2.4;
    const G = CBZ.guards || [];
    for (let i = 0; i < G.length; i++) {
      const g = G[i], p = posOf(g);
      if (!p) continue;
      const dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= R * R && prisonMay(s, g)) return g;
    }
    const k = specKeys(s);
    if (s.keyed || (k && k.length)) return null;
    const N = CBZ.npcs || [], r = Math.min(R, 1.8);
    for (let i = 0; i < N.length; i++) {
      const n = N[i];
      if (!n || n._crowd) continue;
      const p = posOf(n);
      if (!p || Math.abs(p.x - x) > r || Math.abs(p.z - z) > r) continue;
      if ((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) <= r * r && prisonMay(s, n)) return n;
    }
    return null;
  }
  let prisonSeen = 0;
  function prisonSync() {
    const specs = CBZ._prisonDoorSpecs;
    if (!specs || specs.length === prisonSeen) return;
    for (let i = prisonSeen; i < specs.length; i++) {
      const s = specs[i];
      if (!s) continue;
      let cols = null;
      try { cols = s.cols ? s.cols() : [s.col()]; } catch (e) { cols = null; }
      if (cols) for (let j = 0; j < cols.length; j++) if (cols[j]) tag(cols[j], PRISON, s);
    }
    prisonSeen = specs.length;
  }

  // every tagged door collider whose centre is within r of (x, z), open or shut
  function near(x, z, r, out) {
    out = out || [];
    out.length = 0;
    prisonSync();
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > GRID.size) {
      GRID.forEach(function (a) { for (let q = 0; q < a.length; q++) { const c = a[q]; if (Math.abs((c.minX + c.maxX) / 2 - x) <= r && Math.abs((c.minZ + c.maxZ) / 2 - z) <= r) out.push(c); } });
      return out;
    }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = GRID.get(i + "," + j);
      if (a) for (let q = 0; q < a.length; q++) out.push(a[q]);
    }
    return out;
  }

  CBZ.bodyDoors = {
    tag: tag, near: near, untag: untag, ahead: ahead, passable: passable, may: may, isOpen: isOpen,
    sync: prisonSync, tick: tick, isOfficer: isOfficer, openerNear: openerNear, prisonMay: prisonMay,
    playerStep: playerStep, palm: palm, push: push, pull: pull, walksAt: walksAt,
    opened: function () { return OPENED.length; },
    stats: function () {
      const top = Array.from(REFUSED_AT.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      return { doors: Array.from(GRID.values()).reduce((n, a) => n + a.length, 0), opened: nOpened, refused: nRefused, pushed: nPushed, hands: nHands, holding: OPENED.length, refusedAt: top };
    },
  };
})();
