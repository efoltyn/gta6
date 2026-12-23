/* ============================================================
   city/motelwatch.js: A MOTEL THAT PAYS YOU. ITS NIGHTS ARE YOUR PROBLEM.
   (Gang City, Frontier)

   Owner: "think about what makes Gang City great, which is the ability to extort
   businesses ... go chase down people who stole from a business that you're
   extorting."

   A motel can be leaned on like any shop (city/racket.js). What it has that a
   shop has not is the night, and who sleeps there. So some nights the clerk rings
   you, once, and it is about something that is really there:

     row      the couple beside the cheap room (city/motelnight.js) fight and the
              house is full. Quiet before two: knock, or throw them out
     men      two men have come for the man with the bag. They walk in off the
              road when you are there, and to his door. Say whose motel it is, or
              stand in the way, or get him out before they come
     handles  somebody goes along the doors trying the locks

   Seen to, he trusts you more and pays on. Not seen to, he has a house full of
   people who heard it, and the second time he stops paying (cityRacketNight).
   You have as long as a drive across town takes.

   One look a second, one motel at a time, nothing at all while none pays you.

   API  CBZ.cityMotelWatch { job(), force(lot, kind) }
   Flag: CONFIG.MOTEL_WATCH (?cfg_MOTEL_WATCH=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.MOTEL_WATCH == null) CFG.MOTEL_WATCH = true;
  const LIMIT = 210, HERE = 60;                              // seconds to be there; metres that count as there
  const hash = function (lot, n, s) { return CBZ.hash01 ? CBZ.hash01(lot.cx * 0.7 + n * 3.3, lot.cz * 0.7 - n * 2.1, s) : 1; };
  const night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const late = function () { const h = CBZ.citySunHour ? CBZ.citySunHour() : 12; return h >= 20 ? h - 20 : h < 6 ? h + 4 : -1; };      // hours since eight in the evening, -1 by day
  const CALL = {
    row: function (r) { return "Room " + r.label + " is at it again and I have a full house. Make them stop."; },
    men: function (r) { return "Two men want to know who I have in room " + r.label + ". I told them to come back later. They will."; },
    handles: function () { return "Somebody is going along my doors, trying the locks."; },
  };
  const GOOD = { row: "Not a sound since. That's what I pay for.", men: "They haven't been back. Good.", handles: "He won't try my doors again." };
  const BAD = { row: "They went on till two. Four people wanted their money back.", men: "They broke his door in, and nobody stopped them.", handles: "He had the television out of room" };
  let J = null; const HAD = new Map();                       // the call that is open; lot -> the night it last rang

  function begin(lot, kind) {
    const M = lot.building && lot.building.motelOf; if (!M || !M.next) return false;
    HAD.set(lot, night()); J = { lot: lot, M: M, kind: kind, t: 0, night: night(), stage: "called", room: M.next, men: null };
    if (kind === "handles") {
      const L = CBZ.cityLodgingRoom ? CBZ.cityLodgingRoom() : null; J.room = M.lets.filter(function (r) { return !(L && L.lot === lot && L.label === r.label) && !(lot._held && lot._held[r.label]); })[0]; if (!J.room) { J = null; return false; }
    }
    const from = (CBZ.cityRacketOwnerName ? CBZ.cityRacketOwnerName(lot) : "The clerk") + " · " + ((lot.building && lot.building.name) || "the motel");
    if (CBZ.city && CBZ.city.note) CBZ.city.note(CALL[kind](J.room), 5, { from: from, app: "biz", urgent: true });
    const F = CBZ.fullMap; if (F && F.setWaypoint && !(F.waypoint && F.waypoint())) { try { F.setWaypoint(M.desk ? M.desk.x : lot.cx, M.desk ? M.desk.z : lot.cz, "The motel"); } catch (e) {} }
    return true;
  }
  function over(good) { const j = J; J = null; if (CBZ.cityRacketNight) CBZ.cityRacketNight(j.lot, good, good ? GOOD[j.kind] : BAD[j.kind] + (j.kind === "handles" ? " " + j.room.label + "." : "")); }

  function pick() {
    const h = late(); if (h < 1 || h > 7 || !CBZ.cityMotels || !CBZ.cityRacketMine || !CBZ.cityMotelNight) return;
    const n = night(), L = CBZ.cityMotels();
    for (let i = 0; i < L.length; i++) {
      const lot = L[i].lot; if (!L[i].M || !L[i].M.next || HAD.get(lot) === n || !CBZ.cityRacketMine(lot)) continue;
      if (hash(lot, n, 0x91a) > 0.4) { HAD.set(lot, n); continue; }
      if (h < 1 + hash(lot, n, 0x91b) * 3.5) continue;        // (nine in the evening to half past twelve)
      const T = CBZ.cityMotelNight.tonight(lot), near = T && !T.gone ? T.kind : "";
      begin(lot, near === "couple" && !T.quiet ? "row" : near === "bag" ? "men" : "handles"); return;
    }
  }
  function tend(dt) {
    J.t += dt; const lot = J.lot, P = CBZ.player, C = CBZ.cityMotelCaller, N = CBZ.cityMotelNight, d = P && P.pos ? Math.hypot(P.pos.x - J.room.x, P.pos.z - J.room.z) : 1e9;
    if (!CBZ.cityRacketMine(lot) || lot.demolished) { J = null; return; }                                                  // (he does not pay you any more)
    if (J.stage === "fight") {
      const T = N.tonight(lot), up = J.men.filter(function (p) { return p && !p.dead && !(p.ko > 0) && !p.surrender && Math.hypot(p.pos.x - J.room.x, p.pos.z - J.room.z) < 45 && (p.rage || p.state === "fight"); });
      if (P && P.dead) over(false); else if (!up.length) over(J.kind !== "men" || !!T && (!T.gone || T.quiet)); else if (J.t > 75) over(false);
      return;
    }
    if (J.stage === "there") return;                          // city/motelcaller.js has them, and says how it ended
    if (J.kind === "row") { const T = N.tonight(lot); if (!T || T.gone || T.quiet) { over(true); return; } if (J.t > LIMIT || late() > 6) over(false); return; }
    if (J.kind === "men") { const T = N.tonight(lot); if (!T || T.gone) { over(true); return; } }                          // (you sent him away before they came)
    if (d < HERE && C && !C.live()) {
      if ((J.wait = (J.wait || 0) + dt) < 3) return;
      const j = J, rec = J.kind === "men" ? J.M.lets[J.M.lets.length - 1] : J.room;
      if (C.start({ kind: J.kind === "men" ? "askers" : "thief", rec: rec, lot: lot, watch: true, wait: 0.5, onEnd: function (why, men) {
        if (J !== j) return;
        if (why === "it came to blows") { J.stage = "fight"; J.men = men; J.t = 0; } else over(/^(they left|he runs|he is gone|he is still there|he wants money)$/.test(why));
      } }, null)) J.stage = "there"; else J.wait = -20;
      return;
    }
    if (J.t > LIMIT) over(false);
  }

  /* ---- what you say to them */
  let wired = false; const T = { x: 0, y: 0, z: 0 };
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    I.registerZone({ id: "zone-motel-mine", thumb: "armed", near: 3.4, kind: "motelmine", prio: 12, driving: false,
      find: function (px, pz) { const K = J && J.stage === "there" && CBZ.cityMotelCaller.live(), a = K && !K.said && K.ph !== "reckon" && K.men[0]; if (!a || Math.hypot(a.pos.x - px, a.pos.z - pz) > 4) return null; T.x = a.pos.x; T.y = (a.pos.y || 0) + 1.2; T.z = a.pos.z; return T; },
      options: [{ id: "motel-mine", slot: "e", label: "This is my motel", canShow: function () { return true; }, onSelect: function () { CBZ.cityMotelCaller.away(); } }] });
    if (I.describe) I.describe("motelmine", function () { return { label: J && J.kind === "handles" ? "The man at the lock" : "They came for a guest", note: "" }; });
  }
  let acc = 0;
  CBZ.onUpdate(39.39, function (dt) {
    if ((acc += dt || 0.016) < 1) return; const s = acc; acc = 0;
    if (CFG.MOTEL_WATCH === false || g.mode !== "city" || g.state !== "playing") { J = null; return; }
    wire(); if (J) tend(s); else pick();
  });
  CBZ.cityMotelWatch = { job: function () { return J ? { lot: J.lot, kind: J.kind, stage: J.stage, t: Math.round(J.t), room: J.room.label } : null; }, force: begin };
})();
