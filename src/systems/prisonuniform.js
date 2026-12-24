/* ============================================================
   systems/prisonuniform.js: IN A GUARD'S CLOTHES.

   A guard who lies knocked out or tied up has a uniform on. Take it (systems/
   interact.js "Wear uniform") and he lies there in your orange. While nobody
   knows, no officer minds where you walk, no tower follows you, a sally port
   opened with the Gate Key rings nothing. What a door wants it still wants: the
   card and the keys are in his pockets, not in his cloth.

   IT LASTS UNTIL SOMEBODY KNOWS:
     a close look     an officer an arm's length away for a few seconds (the
                      warden, who hired them all, in half the time)
     something seen   a blow, a shot, a theft in front of a guard
     the man himself  he comes round, and he has a mouth
   From then on it is a prisoner in a stolen uniform, on every radio.

     CBZ.prisonUniform.wear(guard)   true when he has it on
     .on()                           he wears one (the way out dresses him so)
     .trusted()                      and nobody knows: what the eyes ask
     .blow(by)                       now they do
     .off()                          the cuffs, a new run
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.game) return;
  const g = CBZ.game;
  const NEAR = 3.4, LOOK_S = 7, ASK_S = 3.6, TELL_S = 6;
  let U = null;                       // { from, blown, wokeT, t0 }
  const pass = function () { const F = CBZ.frontier; return !!(F && F.jailPass && F.jailPass()); };
  const looks = new Map();            // officer -> seconds he has had a good look
  const jail = function () { return g.mode === "escape" && g.role !== "cop"; };
  const say = function (a, line) { if (CBZ.prisonSay) { try { CBZ.prisonSay(a, line, { force: true, secs: 2.4 }); } catch (e) {} } };
  function dress() { if (CBZ.prisonOutfitSyncNow) { try { CBZ.prisonOutfitSyncNow(); } catch (e) {} } }

  const API = CBZ.prisonUniform = {
    can: function (a) { return !!(jail() && a && a.kind === "guard" && !a._inOrange && !a.dead && (a.ko > 0 || a.tied) && !U); },
    wear: function (a) {
      if (!API.can(a)) return false;
      const p = CBZ.player.pos, w = CBZ.guardWatching ? CBZ.guardWatching(p.x, p.y || 0, p.z) : null;
      a._inOrange = true; looks.clear();
      U = { from: a, blown: false, wokeT: 0, t0: g.elapsed || 0 };
      if (CBZ.sfx) CBZ.sfx("whoosh");
      dress();
      if (w && w !== a) API.blow(w);
      return true;
    },
    on: function () { return !!U; },
    // he came in with one on (frontier/jail_visit.js)
    assume: function () { looks.clear(); U = { from: null, blown: false, wokeT: 0, t0: 0 }; dress(); },
    // (a visitor in the visitors' room has every right to be there: the same eyes, the same question)
    trusted: function () { return jail() && (!!U && !U.blown || pass()); },
    blow: function (by) {
      if (!API.trusted()) return false;
      if (pass()) CBZ.jailHost.as = "intruder"; else U.blown = true;
      if (by && by.group && !by.dead) { say(by, !U ? "Guards! In here!" : by === U.from ? "He's got my uniform!" : "That's no officer!"); by.alert = 1; }
      if (CBZ.prisonOffense) CBZ.prisonOffense("restricted", { seenBy: by || null });
      if (CBZ.addHeat) CBZ.addHeat(45);
      return true;
    },
    off: function () { if (!U) return; if (U.from) U.from._inOrange = false; U = null; looks.clear(); dress(); if (CBZ.jailHost && CBZ.jailHost.guest && CBZ.jailHost.guest()) CBZ.jailHost.own(); },
  };

  function tick(dt) {
    if (!U) return;
    if (!jail() || (g.elapsed || 0) + 0.5 < U.t0) { API.off(); return; }
    const P = CBZ.player;
    if (P.captureState === "cuffed" || CBZ.playerChar && CBZ.playerChar.cuffed) { API.off(); return; }
    if (U.blown) return;
    const f = U.from;
    if (f && !f.dead && !(f.ko > 0) && !f.tied) { if ((U.wokeT += dt) > TELL_S) { API.blow(f); return; } } else U.wokeT = 0;
    const L = CBZ.guards || [], run = (P.speed || 0) > 3.4 ? 2 : 1;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; let t = looks.get(a) || 0;
      if (a === f || a.dead || a.ko > 0 || a.tied || a.asleep) { if (t) looks.delete(a); continue; }
      const p = a.group.position, dx = p.x - P.pos.x, dz = p.z - P.pos.z;
      if (a.seesPlayer && dx * dx + dz * dz < NEAR * NEAR && Math.abs((p.y || 0) - (P.pos.y || 0)) < 1.5) {
        const was = t; t += dt * run * (a.kind === "warden" ? 2 : 1);
        if (was < ASK_S && t >= ASK_S) say(a, "Which shift are you on?");
        if (t >= LOOK_S) { API.blow(a); return; }
      } else if (t) t = Math.max(0, t - dt * 0.4);
      if (t) looks.set(a, t); else looks.delete(a);
    }
  }
  CBZ.onUpdate(20.2, tick);           // (after the officers have looked: entities/guards.js 20)
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { U = null; looks.clear(); });
})();
