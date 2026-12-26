/* ============================================================
   city/ownhouse.js — NOBODY OF ONE HOUSE SHOOTS AT HIS OWN.
   (log of the first hour, 2026-12-22: the Secret Service shot at the
   President's family and at the receptionist, two guards of one shop at each
   other, with the player a kilometre away.)

   HOW IT BEGAN. A guard fires at somebody and a stray round catches the man
   beside him. The one who was hit took his colleague for his attacker, the
   shooter was booked for an assault, and the guards' question "is there
   somebody here who is wanted?" (city/security.js) found him: every guard
   within eighteen metres turned on him, and each of their rounds could catch
   the next. The President's own detail had its cure (city/protection.js
   keepFaith), nobody else.

   ONE QUESTION, asked wherever somebody becomes an enemy (city/peds.js struck,
   npcAttack, think, groupReact; city/security.js; city/brain_city.js):
     CBZ.ownHouse(a, b)    "house"  one of his own, never his enemy: the people of
                                    one seat (its guards, its family, its office),
                                    whoever serves the state, one firm of guards,
                                    a guard and the shop he stands for, your crew
                           "gang"   the same set: they may have it out with their
                                    fists, and nobody draws on his own
                           ""       nobody of his
     CBZ.ownStray(att, tgt)   he did not mean him: an accident
     CBZ.ownSorry(att, tgt)   the gun comes down for a moment, and the other says so
   Whoever has changed sides (_turned, a coup, a rampage), and whoever was
   ordered to (_order, city/orders.js), has no house.
   LOAD: before city/peds.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const out = function (p) { return !!(p._turned || p._coup || p._presStorm || p._stormer || p.rampage); };
  const crew = function (p) { return !!(p.companion || p.recruited || p.faction === "player" || p._compoundCrew); };
  const state = function (p) { return !!(CBZ.cityStateMan && CBZ.cityStateMan(p)); };
  // the people of a public house who carry no badge: the family, the office, a guest who was sent for
  const inside = function (p) { return !!(p.isFamily || p._presGuest || p._presStaff || p._presOfficer || p._stateStaff || p._presPublic); };
  const firm = function (p) { return p.kind === "security" && !p.gang ? String(p.name || p.job || "guard") : ""; };

  function ownHouse(a, b) {
    if (!a || !b || a === b || a.isPlayer || b.isPlayer || a.animal || b.animal || out(a) || out(b)) return "";
    if (a._navalSide && b._navalSide) return a._navalSide === b._navalSide ? "house" : "";
    const ra = a._powerOf, rb = b._powerOf;
    if ((ra && (ra === rb || ra.actor === b)) || (rb && rb.actor === a)) return "house";
    if (a.gang || b.gang) return a.gang && a.gang === b.gang ? "gang" : "";
    if (crew(a) || crew(b)) return crew(a) && crew(b) ? "house" : "";
    const sa = state(a), sb = state(b);
    if (sa && sb || sa && inside(b) || sb && inside(a)) return "house";
    if (firm(a) && firm(a) === firm(b)) return "house";
    if (a.protectLot && b.vendor && b.lot === a.protectLot || b.protectLot && a.vendor && a.lot === b.protectLot) return "house";
    return "";
  }
  function ownStray(att, tgt) { return !!att && !!tgt && att.rage !== tgt && !att._order && !!ownHouse(att, tgt); }
  let said = -1e9;
  function ownSorry(att, tgt) {
    att.attackCD = Math.max(att.attackCD || 0, 1.6);
    if (tgt.mem === att) tgt.mem = null; if (tgt.rage === att) { tgt.rage = null; if (tgt.state === "fight") tgt.state = "idle"; }
    const now = CBZ.now || 0; if (tgt.dead || now - said < 6000 && now >= said || !CBZ.speech || !CBZ.speech.say) return; said = now;
    try { CBZ.speech.say(tgt, tgt.armed ? "That's me! Watch your fire!" : "Don't shoot! It's me!", { secs: 2.4, ear: 22 }); } catch (e) {}
  }
  CBZ.ownHouse = ownHouse; CBZ.ownStray = ownStray; CBZ.ownSorry = ownSorry;
})();
