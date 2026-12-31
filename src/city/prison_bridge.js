/* ============================================================
   city/prison_bridge.js — Gang City <-> State Penitentiary arrest bridge.

   Replaces the deleted County Jail package (src/games/jail.js).
   All arrests book at Precinct 13 and transfer to the real Prison Escape
   compound (mode: "escape"). Serving time or posting bail returns the
   player to Precinct 13's step; breaking out drops them back into Gang City
   as an escaped convict.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // Sentence/bail formula: stars 1..5 -> { jail, prison, bail, hold }
  CBZ.cityJailSentence = function (stars) {
    const s = Math.max(1, Math.min(5, Math.round(stars || 1)));
    const jail = 16 + 12 * s;
    return { jail: jail, prison: Math.round(jail * 3.0), bail: 500 + 850 * s, hold: 34 + 3 * s };
  };

  CBZ.cityJailHeldSentence = function () {
    return (g && g.jailSentence) ? Math.max(0, g.jailSentence) : 0;
  };

  function isleStep(side) {
    const ist = CBZ.cityPoliceStation && CBZ.cityPoliceStation(), PP = CBZ.player;
    if (!ist || !ist.out || !PP || !PP.pos) return false;
    let x = ist.out.x, z = ist.out.z;
    if (side && isFinite(ist.x) && isFinite(ist.z)) {
      const ox = ist.out.x - ist.x, oz = ist.out.z - ist.z, m = Math.hypot(ox, oz) || 1;
      x += (-oz / m) * 9; z += (ox / m) * 9;
    }
    const y = CBZ.floorAt ? CBZ.floorAt(x, z, 50) : 0;
    PP.pos.set(x, isFinite(y) ? y : 0, z); PP.vy = 0; PP.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(PP.pos);
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(PP); } catch (e) {} }
    return true;
  }

  /* OUT, AND THE WORLD HE CAME FROM STANDS UP AGAIN: seconds of work, so behind the black and a turn of the
     page at a time (city/wanted.js blackCut). Till he stands there nothing can reach him, and whatever asks for
     the way out again (the gate goes on asking) is told he is on it. */
  let crossing = false;
  CBZ.cityJailCrossing = function () { return crossing; };
  function cross(line, isles, land) {
    crossing = true;
    g.invuln = Math.max(g.invuln || 0, 4);
    CBZ.blackCut(line, function* () {
      try {
        if (g.mode !== "escape" || g.state !== "playing") return;      // (he left for the menu meanwhile)
        yield* CBZ.stepped(CBZ.setMode, null, [isles ? "archipelago" : "city"]);
        if (CBZ.setRole) CBZ.setRole("inmate");
        yield* CBZ.stepped(CBZ.startRun, null);
        land();
      } finally { crossing = false; }
    }, 900);
    return true;
  }

  CBZ.cityJailRelease = function (reason) {
    if (!g || g.mode !== "escape") return false;
    if (crossing) return true;
    if (CBZ.jailHost && CBZ.jailHost.on) return CBZ.jailHost.release(reason, function () { settle(reason); });
    g.jailSentence = 0; g._jailSentenceIn = 0; g._jailBailIn = 0;
    g.escapedConvict = false; g.escapedFromJail = false;
    // he was brought here out of Gang City or off the islands: that is where he
    // walks out to, saved world or not (the city makes one). The prison game's
    // own ending is for a run that began in the prison. Page, 2026-12-22: a
    // President taken from office was shown "Out in 00:00. Play again".
    const sent = !!(g._cityArrestRun || g._arrestFrom);
    g._cityArrestRun = false;
    if (!g.cityWorld && !sent) {
      if (CBZ.winGame) { try { CBZ.winGame("route"); } catch (e) {} }
      return true;
    }
    const isles = g._arrestFrom === "archipelago";
    g._arrestFrom = null;
    return cross(reason === "served" ? "Time served." : "", isles, function () {
      if (CBZ.cityEvidenceReturn) CBZ.cityEvidenceReturn();
      if (isles) isleStep(false); else precinctStep();
      settle(reason, isles);
    });
  };

  function precinctStep() {
    const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
    const P = CBZ.player;
    if (!st || !P || !P.pos) return;
    const d = st.lot && st.lot.building && st.lot.building.door;
    const nx = d && d.nx != null ? d.nx : 0, nz = d && d.nz != null ? d.nz : 1;
    const nl = Math.hypot(nx, nz) || 1;
    P.pos.set(st.x + (nx / nl) * 3.0, 0, st.z + (nz / nl) * 3.0);
    P.vy = 0; P.grounded = true;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (e) {} }
    if (typeof CBZ.cityFaceOpen === "function") { try { CBZ.cityFaceOpen(P); } catch (e) {} }
  }

  // clean in the city's books: the manhunt off, the bail paid or the charge closed
  function settle(reason, isles) {
    if (CBZ.cityWantedReset) { try { CBZ.cityWantedReset(); } catch (e) {} }
    if (CBZ.cityClearConvict) { try { CBZ.cityClearConvict(); } catch (e) {} }
    if (CBZ.arrestCount) CBZ.arrestCount("releases");
    if (reason === "bail") {
      const cost = g._bailCost | 0;
      if (cost > 0) g.cash = Math.max(0, (g.cash || 0) - cost);
      if (!isles && g._bailCrew && CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(-4);
      g._bailCost = 0; g._bailCrew = false;
      if (!isles && CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    } else if (reason === "served") g.cityOpenCharge = null;
  }

  CBZ.cityJailBreakout = function (reason) {
    if (g && CBZ.jailHost && CBZ.jailHost.on) return CBZ.jailHost.out(reason);
    if (!g || g.mode !== "escape" || !g.cityWorld) return false;
    if (crossing) return true;
    const isles = g._arrestFrom === "archipelago";
    g._arrestFrom = null;
    g.escapedConvict = true;
    g.jailSentence = 0; g._jailSentenceIn = 0; g._jailBailIn = 0;
    g._cityArrestRun = false;
    g._breakoutJumpsuit = !isles;
    if (CBZ.arrestCount) CBZ.arrestCount("escapes");
    return cross("", isles, function () {
      if (!isles) return;
      isleStep(true);
      g.escapedConvict = true; g.escapedFromJail = true;
      const HT = (CBZ.CITY && CBZ.CITY.starHeat) || [0, 300, 650, 1100, 3200, 12000];
      g.heat = Math.max(g.heat || 0, (HT[3] || 1100) + 5);
      if ((g.wanted | 0) < 3) g.wanted = 3;
      if (CBZ.cityAddStars) { try { CBZ.cityAddStars(0, "Escaped Convict"); } catch (e) {} }
      g.cityCrimeLabel = "Escaped Convict";
      if (CBZ.cityWardrobeHydrate) { try { CBZ.cityWardrobeHydrate(); } catch (e) {} }
      if (CBZ.cityWearOutfit) { try { CBZ.cityWearOutfit("inmate", { silent: true }); } catch (e) {} }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    });
  };
})();
