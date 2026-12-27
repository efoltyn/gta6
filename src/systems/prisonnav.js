/* ============================================================
   systems/prisonnav.js — THE PRISON'S SIDE OF CBZ.navGrid.

   This file used to BE the navigator: the grid, the A*, the follower, all of
   it, written for escape mode when that was the only cast walking into walls.
   The city measured worse (56% of attempted movement against geometry, versus
   the prison's 24% at its worst), and the answer to "why do gang city NPCs run
   into walls" turned out to be the same answer, so the machinery moved to
   systems/navgrid.js where both games use one copy of it.

   What is genuinely the PRISON's, and stays here:
     · the window is the whole world — 252 m square, built in one 0.3 ms pass,
       and rebuilt whenever a door splices its wall in or out of CBZ.colliders
       (`watchColliders`), because in here a door is the whole story.
     · the per-frame plan budget for this cast.
   The call site itself is inside entities/npc.js's mover; see navGrid.step.

   Flag: CONFIG.PRISON_NAV_V1. Gate: tools/prison-nav-check.mjs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const PLANS_PER_FRAME = 2;

  // (rooms: which side of the doors a place is on, for canReach)
  const FOCUS = { watchColliders: true, ignoreDoors: true, rooms: true };

  function on() { return !CBZ.CONFIG || CBZ.CONFIG.PRISON_NAV_V1 !== false; }
  function reach() {
    const W = CBZ.WORLD;
    if (!W || W.minX == null) return 0;
    // one window over the whole wing, centred on it
    return Math.max(W.maxX - W.minX, W.maxZ - W.minZ) / 2 + 2;
  }
  function centre() {
    const W = CBZ.WORLD;
    return { x: (W.minX + W.maxX) / 2, z: (W.minZ + W.maxZ) / 2 };
  }

  // one options record for the whole cast (it was a fresh object + closure per
  // body per frame)
  const NAV_O = {
    speed: 1.8,
    // a cell door is 1.6 m clear and the grid grows its jambs by a body
    // radius: the lane through it is ONE 0.4 m square. A waypoint counted
    // "reached" from 0.85 m away is a body cutting the jamb; 0.55 keeps
    // him on the lane through the leaf.
    arrive: 0.55,
    // a sealed door is retried every 3.5 s; a shorter wait had him pushing
    // at the leaf for the other two seconds of every cycle
    sealedWait: 3.4,
    wait: function (a, s) { a.pause = Math.max(a.pause || 0, s); },
    sealed: noWay,
    goalY: undefined,
  };

  /* THERE IS NO WAY, AND HE KNOWS IT. A corridor door out of hours, a racked
     cell front: the navigator says so before he has taken a step (canReach).
     A man going about his day drops whatever it was, remembers that place for
     a while, and finds something on his own side of the door. If he was
     already up against it he turns round and walks off. What does NOT give
     up: a man being counted in (he waits at the gate for it to open), one
     running for his life, fighting, or after somebody. Those go as near as
     they can get and stand. */
  const DROPS = { wander: 1, socialize: 1, idle: 1, errand: 1, "": 1 };
  let nGave = 0;
  function noWay(a, gx, gz) {
    if (a._muster || a._goHome || a.huntPlayer > 0 || a.rage || a._demand || a.intimidMode || a.cuffed || a._haul) return false;
    if (!DROPS[a.aiState || ""]) return false;
    nGave++;
    const p = a.group.position, now = (CBZ.game && CBZ.game.elapsed) || 0;
    a._noWay = { x: gx, z: gz, until: now + 45 };
    if (a.aiState === "socialize") { a.aiState = "wander"; a.social = null; }
    if (a._life) a._life.stuck = 99;                              // his own errand ends itself (systems/prisonlife.js)
    if (a._carErrand && CBZ.prisonCars && a._carErrand.kind !== "life") CBZ.prisonCars.release(a);
    if (CBZ.npcPickTarget && a.region) CBZ.npcPickTarget(a); else a.target.set(p.x, 0, p.z);
    // nowhere in his own patch either: a few steps back the way he came
    if (Math.hypot(a.target.x - p.x, a.target.z - p.z) < 1) {
      const d = Math.hypot(gx - p.x, gz - p.z) || 1, back = Math.atan2(p.x - gx, p.z - gz);
      for (let i = 0; i < 7 && d > 0.3; i++) {
        const yaw = back + (i ? (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.5 : 0), l = 3 + Math.random() * 3;
        const x = p.x + Math.sin(yaw) * l, z = p.z + Math.cos(yaw) * l;
        if (CBZ.navGrid.standable(x, z) && !CBZ.navGrid.lineBlocked(p.x, p.z, x, z, 0.5)) { a.target.set(x, 0, z); break; }
      }
    }
    if (a._lifeActivity) { a._lifeActivity = "walk"; a._lifeT = 4 + Math.random() * 6; }
    a.pause = Math.max(a.pause || 0, 0.25);
    return true;
  }

  /* THE TIER. A resident of an upper cell (world/cellblock.js, c.tier) whose
     errand is his own cell — home at the count, his bed at night — is going
     UP: the goal carries the tier's floor height, so systems/navgrid.js walks
     him to the stair and up it instead of to the cell under his. A chase has
     its level from the mark (navgrid's markY: the player's standing height). */
  function tierGoalY(n) {
    const CB = CBZ.cellblock;
    if (!CB || !CB.cells || !(n._cellIdx >= 0)) return undefined;
    const c = CB.cells[n._cellIdx];
    if (!c || !c.tier || !(c.fy > 0)) return undefined;
    const t = n.target;
    // his cell, or the deck in front of it (npcConfine stages a way home
    // through the door mouth, ~1.3 m out)
    if (Math.abs(t.x - c.x) <= c.hx + 1.6 && Math.abs(t.z - c.z) <= c.hz + 1.6) return c.fy;
    return undefined;
  }

  // ready() is what entities/npc.js's mover asks before handing a body over
  CBZ.prisonNav = {
    ready: function () {
      const G = CBZ.navGrid;
      return !!(G && on() && CBZ.game && CBZ.game.mode === "escape" && G.ready());
    },
    // the mover's per-body call; keeps npc.js free of grid vocabulary
    step: function (n, dt) {
      const G = CBZ.navGrid;
      if (!G || !on()) return false;
      if (!n || !n.group || !n.target || n.dead || (n.ko > 0) || n.escaped || n._crowd) return false;
      if (n._propLie || n._propBed || n._propSeat) return false;
      if (CBZ.propArcActive && CBZ.propArcActive(n)) return false;
      if (n.char && (n.char.sitting || n.char.lying)) return false;
      NAV_O.speed = n._spd != null ? n._spd : (n.speed || 1.8);
      NAV_O.goalY = tierGoalY(n);
      return G.step(n, n.group.position, n.target, dt, NAV_O);
    },
    owns: function (n) { return !!(CBZ.navGrid && CBZ.navGrid.owns(n)); },
    plan: function (from, to, opts) { return CBZ.navGrid ? CBZ.navGrid.plan(from, to, opts) : null; },
    lineBlocked: function (a, b, c, d, e) { return CBZ.navGrid ? CBZ.navGrid.lineBlocked(a, b, c, d, e) : false; },
    // can he walk there, opening only what is his to open? (true while nobody knows)
    canReach: function (n, x, z) {
      const G = CBZ.navGrid;
      if (!G || !on() || !n || !n.group) return true;
      const p = n.group.position, w = n._noWay;
      if (w && w.until > ((CBZ.game && CBZ.game.elapsed) || 0) && Math.hypot(w.x - x, w.z - z) < 1.5 && !(CBZ.prisonMove && CBZ.prisonMove.live())) return false;
      return G.canReach(n, p.x, p.z, x, z) !== false;
    },
    standable: function (x, z) { return CBZ.navGrid ? CBZ.navGrid.standable(x, z) : true; },
    // systems/navigation.js's escapeRoute (the player's map arrows) calls this
    // before planning, to be sure the wing's grid is up
    ensure: function () {
      const G = CBZ.navGrid;
      if (!G || !on() || !CBZ.WORLD) return false;
      const c = centre();
      return G.focus(c.x, c.z, reach(), FOCUS);
    },
  };

  // the frame hook: hold the wing's window open and share the plan budget out
  CBZ.onUpdate(21.75, function () {
    const G = CBZ.navGrid, g = CBZ.game;
    if (!G) return;
    if (!on() || !g || g.mode !== "escape" || g.state !== "playing" || !CBZ.WORLD) { G.idle(); return; }
    const c = centre();
    if (!G.focus(c.x, c.z, reach(), FOCUS)) { G.idle(); return; }
    G.frame(PLANS_PER_FRAME);
  });

  CBZ.prisonNavAudit = function () { return CBZ.navGridAudit ? Object.assign(CBZ.navGridAudit(), { gaveUp: nGave }) : { gaveUp: nGave }; };
})();
