/* ============================================================
   city/ticketing.js — THE TICKET DESK. Eli, 2026-12-24: "buy pass and board".

   At the desk of any airport stand the places one can fly to, each with its price: one press buys a seat in the next
   aeroplane there that can still be caught (systems/airline.js: a true timetable). Who has a ticket finds what he may do
   with it: give it back for half, or fly somewhere else instead. Nothing here owns an aeroplane, a door or a gate: the
   search is city/airport_life.js, the flight systems/airline.js, the seat city/island_airport.js.
   Flag: AIRLINE_TICKETS_V1=false: the desks are furniture.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.AIRLINE_TICKETS_V1 == null) CFG.AIRLINE_TICKETS_V1 = true;
  const REACH = 4.2, WALK = 50, KEYS = ["e", "i", "j"];         // (WALK: seconds from the desk to the seat, at a run)
  const target = { x: 0, z: 0, ap: null, to: [] };
  function note(m, s) { if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(m, s || 3); } catch (e) {} } }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

  // the next one to each place, soonest first; three places at most (a fourth is a flight away)
  function places(ap) {
    const A = CBZ.airline, T = A && A.now(), out = []; if (!A) return out;
    for (const d of A.departures(ap)) { if (d.state === "Cancelled" || d.shut < T + WALK || out.some(function (q) { return q.to === d.to; })) continue; out.push(d); if (out.length === 3) break; }
    return out;
  }
  CBZ.airTravelCheck = function (ticket, stage) {
    if (!ticket || !CBZ.travelCheck) return { ok: true };
    const { from, to, flight } = ticket;
    return CBZ.travelCheck({ from, to, flight, stage, ticket, player: CBZ.player }) || { ok: true };
  };
  function word(d) {
    const check = CBZ.airTravelCheck(d, "desk");
    const fee = check.fee > 0 ? " + " + money(check.fee) + " entry" : "";
    const s = (d.to.city || d.to.name) + " " + money(d.price) + fee, V = CBZ.cityVerbWord;
    return V && V.keep ? V.keep(s) : s;
  }
  let pin = null;
  CBZ.airlinePin = function (t, plane) {
    const m = CBZ.fullMap;
    if (!m || !m.setWaypoint) return;
    if (!t) {
      if (pin && m.waypoint() === pin) m.clearWaypoint();
      pin = null;
      return;
    }
    const a = t.from, gate = t.gate, b = gate.stand.bridge;
    const lx = b ? b.doorX : a.spec?.terminal?.gateDoors?.[a.gates.indexOf(gate)];
    const rec = t.line.rec;
    const sec = a.plan?.sec, upstairs = a.plan?.stair;
    const arch = sec && a.toWorld(sec.lanes[1] + 0.96, sec.zLine + 1);
    const w = !plane && arch ? arch : plane === true ? rec && rec.group && (rec.group.userData.bridgeDock || CBZ.cityStairFoot(rec))
      : lx != null && a.plan ? a.toWorld(lx, a.plan.z0 + 1) : gate;
    if (!w) return;
    m.setWaypoint(w.x, w.z, t.flight + (plane === true ? " · Board" : !plane ? (upstairs ? " · Security upstairs" : " · Security") : " · Gate " + gate.stand.num), {exact:true});
    pin = m.waypoint();
  };
  function buy(d) {
    const A = CBZ.airline, W = CBZ.city; if (!d || !W || !W.spend) return;
    if (CBZ.airlineTicket || A.now() >= d.shut || d.line.held || d.line.out || !A.departures(d.from).some(q => q.line === d.line && q.leg === d.leg && q.state !== "Cancelled")) return;
    const check = CBZ.airTravelCheck(d, "desk");
    if (check.ok === false) { note(check.msg || "Travel unavailable.", 4); return; }
    if (!W.spend(d.price)) { note("You have not got " + money(d.price) + ".", 2.6); return; }
    A.book(d); CBZ.airlinePin(d); if (CBZ.sfx) CBZ.sfx("coin");
    note(d.flight + " · Security" + (d.from.plan?.two ? " upstairs" : "") + " · Gate " + d.gate.stand.num + " at " + A.clock(d.board) +
      (check.fee > 0 ? " · " + money(check.fee) + " entry at gate" : ""), 6);
  }

  let done = false;
  CBZ.onUpdate(42.95, function () {
    if (done || !CBZ.game || CBZ.game.mode !== "city" || !CBZ.airports || !CBZ.airports.length || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    done = true;
    CBZ.interactions.registerZone({
      id: "airline_desk", thumb: true, kind: "counter", prio: 4, radius: REACH,
      find: function (px, pz) {
        if (CFG.AIRLINE_TICKETS_V1 === false) return null;
        const P = CBZ.player; if (!P || P.dead || P.driving || P._aircraft || CBZ.cityCabinAboard && CBZ.cityCabinAboard()) return null;
        let best = null, bd = REACH * REACH;
        for (const ap of CBZ.airports) { if (!ap.desk) continue; const dx = ap.desk.x - px, dz = ap.desk.z - pz, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; best = ap; } }
        if (!best) return null;
        target.ap = best; target.x = best.desk.x; target.z = best.desk.z; target.to = places(best); target.label = "Tickets";
        return target;
      },
      options: KEYS.map(function (slot, i) {
        return { id: "airline_to" + i, slot: slot, label: function () { const d = target.to[i]; return d ? word(d) : ""; },
          canShow: function () { return !CBZ.airlineTicket && !!target.to[i]; }, onSelect: function () { buy(target.to[i]); } };
      }).concat([{
        id: "airline_refund", slot: "j", bad: true, thumb: true,
        label: function () { const t = CBZ.airlineTicket; return "Refund " + money(t ? t.price / 2 : 0); },
        canShow: function () { const t = CBZ.airlineTicket; return !!t && !(CBZ.now - (t.bought || 0) < 2500); },          // (it would stand where the ticket stood a moment ago)
        onSelect: function () { const t = CBZ.airlineTicket; if (!t) return; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(Math.round(t.price / 2)); CBZ.airline.cancel(); note(money(t.price / 2) + " back.", 2.6); },
      }]),
    });
  });

  CBZ.ticketingAudit = function () { let desks = 0; for (const a of CBZ.airports || []) if (a.desk) desks++; return { registered: done, desks: desks, ticket: CBZ.airlineTicket ? CBZ.airlineTicket.to.code : null }; };
})();
