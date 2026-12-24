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

  CBZ.cityJailRelease = function (reason) {
    if (!g || g.mode !== "escape") return false;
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
    if (CBZ.setMode) CBZ.setMode(isles ? "archipelago" : "city");
    if (CBZ.setRole) CBZ.setRole("inmate");
    if (CBZ.startRun) CBZ.startRun();
    if (isles) {
      if (CBZ.cityEvidenceReturn) CBZ.cityEvidenceReturn();
      isleStep(false);
      if (CBZ.cityWantedReset) { try { CBZ.cityWantedReset(); } catch (e) {} }
      if (CBZ.cityClearConvict) { try { CBZ.cityClearConvict(); } catch (e) {} }
      if (reason === "served") g.cityOpenCharge = null;
      else if (reason === "bail") {
        const cost = g._bailCost | 0;
        if (cost > 0) g.cash = Math.max(0, (g.cash || 0) - cost);
        g._bailCost = 0; g._bailCrew = false;
      }
      if (CBZ.arrestCount) CBZ.arrestCount("releases");
      return true;
    }
    if (CBZ.cityEvidenceReturn) CBZ.cityEvidenceReturn();
    const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
    const P = CBZ.player;
    if (st && P && P.pos) {
      const d = st.lot && st.lot.building && st.lot.building.door;
      const nx = d && d.nx != null ? d.nx : 0, nz = d && d.nz != null ? d.nz : 1;
      const nl = Math.hypot(nx, nz) || 1;
      P.pos.set(st.x + (nx / nl) * 3.0, 0, st.z + (nz / nl) * 3.0);
      P.vy = 0; P.grounded = true;
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
      if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (e) {} }
      if (typeof CBZ.cityFaceOpen === "function") { try { CBZ.cityFaceOpen(P); } catch (e) {} }
    }
    settle(reason);
    return true;
  };

  // clean in the city's books: the manhunt off, the bail paid or the charge closed
  function settle(reason) {
    if (CBZ.cityWantedReset) { try { CBZ.cityWantedReset(); } catch (e) {} }
    if (CBZ.cityClearConvict) { try { CBZ.cityClearConvict(); } catch (e) {} }
    if (CBZ.arrestCount) CBZ.arrestCount("releases");
    if (reason === "bail") {
      const cost = g._bailCost | 0;
      if (cost > 0) g.cash = Math.max(0, (g.cash || 0) - cost);
      if (g._bailCrew && CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(-4);
      g._bailCost = 0; g._bailCrew = false;
      if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    } else if (reason === "served") g.cityOpenCharge = null;
  }

  CBZ.cityJailBreakout = function (reason) {
    if (g && CBZ.jailHost && CBZ.jailHost.on) return CBZ.jailHost.out(reason);
    if (!g || g.mode !== "escape" || !g.cityWorld) return false;
    const isles = g._arrestFrom === "archipelago";
    g._arrestFrom = null;
    g.escapedConvict = true;
    g.jailSentence = 0; g._jailSentenceIn = 0; g._jailBailIn = 0;
    g._cityArrestRun = false;
    g._breakoutJumpsuit = !isles;
    if (CBZ.arrestCount) CBZ.arrestCount("escapes");
    if (CBZ.setMode) CBZ.setMode(isles ? "archipelago" : "city");
    if (CBZ.setRole) CBZ.setRole("inmate");
    if (CBZ.startRun) CBZ.startRun();
    if (isles) {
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
    }
    return true;
  };
})();
