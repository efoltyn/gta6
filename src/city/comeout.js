/* ============================================================
   city/comeout.js — NOBODY OF A BASE STAYS INVISIBLE, AND NOBODY APPEARS.

   A person made while the player looks at the spot is not drawn (city/peds.js
   _spawnHidden) until he looks away. In a street that is right. At a base he stands
   before the gate and looks at nothing else, and the guard he looks at was never
   there: sixty-two soldiers, and nobody at eleven metres.

   Who comes from afar has it easy: whoever is made further off than a person can be
   made out is simply there (peds.js 95.5). For the rest: a base says where somebody
   can come OUT of, a tent, a hut, the back of a wall, a door. Whoever has not been
   shown after a moment is put into the nearest of those that the player cannot see
   into just now, is drawn there, where nobody sees it, and walks out to his place.

     CBZ.comeOut = { base(id, { minX, maxX, minZ, maxZ, covers: [{ x, z }], who(p) }), drop(id), step(dt), stats }
   Whoever brings him home is who always does: his post (city/garrison.js), his day
   (city/baseday.js), his order. Costs nothing where nobody is hidden.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const BASES = {}, GAP = 0.7, WAIT = 0.5, NEAR = 5, stats = { out: 0, waits: 0 }; let T = 0;
  const _o = { minDistance: NEAR, maxDistance: 1e9, y: 0, occlusion: true };
  // can he not see somebody who stands there?
  function blind(x, z, y) { _o.y = (y || 0) + 1.05; return !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(x, z, _o); }
  function put(p, x, z, y) {
    p.pos.x = x; p.pos.z = z; if (y != null) p.pos.y = y; if (p.group && p.group.position !== p.pos) p.group.position.set(x, p.pos.y || 0, z); p.path = null; p.moveOrder = null; p._feetT = 0; p._feetY = null;
    if (p._mv && CBZ.moves && CBZ.moves.reset) { try { CBZ.moves.reset(p._mv, p.pos); } catch (e) {} }
  }
  function step(dt) {
    if ((T -= dt) > 0) return; T = 0.2; const g = CBZ.game, P = CBZ.player && CBZ.player.pos, L = CBZ.cityPeds; if (!g || g.mode !== "city" || !P || !L) return;
    for (const id in BASES) {
      const B = BASES[id]; if (P.x < B.minX - 420 || P.x > B.maxX + 420 || P.z < B.minZ - 420 || P.z > B.maxZ + 420) continue; B.t = (B.t || 0) + 0.2;
      for (let i = 0; i < L.length; i++) {
        const p = L[i]; if (!p || !p.pos || p.pos.x < B.minX || p.pos.x > B.maxX || p.pos.z < B.minZ || p.pos.z > B.maxZ) continue; if (B.who && !B.who(p)) continue; p._stands = true;      // (and seen from down the road as well: city/far_people.js)
        if (!p._spawnHidden || p.dead || p.inCar || p._npcAttached || p._parked || p._propBed || p._propSeat || p.enterT > 0 || (p.pos.y || 0) > 2.5) { p._coT = 0; continue; }
        if ((p._coT = (p._coT || 0) + 0.2) < WAIT) continue; let best = null, bd = 1e9;
        for (let k = 0; k < B.covers.length; k++) { const c = B.covers[k]; if (B.t - (c.at == null ? -9 : c.at) < GAP) continue; const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < bd && blind(c.x, c.z, c.y)) { bd = d; best = c; } }
        if (!best) { stats.waits++; continue; } best.at = B.t; p._coT = -1.5; p._from = { x: p.pos.x, z: p.pos.z }; put(p, best.x, best.z, best.y); stats.out++;
        // (asked just now: he cannot be seen there. The roster's own question knows no walls within forty metres, and he would wait behind his for ever)
        p._spawnHidden = false; p._hidT = 0; if (p.group) p.group.visible = true;
        // (nobody who brings him home: then he goes where he was meant to stand)
        if (!p._post && !p._squad && !p._stationed && p.target && p.target.set) { p.target.set(p._from.x, 0, p._from.z); p.state = "walk"; p.pause = 0; }
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.76, step);
  CBZ.comeOut = { base: function (id, o) { BASES[id] = o; o.covers = (o.covers || []).map(function (c) { return { x: c.x, z: c.z, y: c.y || 0 }; }); return o; }, drop: function (id) { delete BASES[id]; }, step: step, blind: blind, stats: stats, bases: BASES };
})();
