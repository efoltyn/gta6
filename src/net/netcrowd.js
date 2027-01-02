/* ============================================================
   net/netcrowd.js: CROWDS, THE WAVE, THE STORM AND THE WEATHER, the same for everybody.

   None of the four is sent as a picture of itself. Each comes out of a seed, a
   time and a place, and every machine makes it from those:

     crowd     what it was called together with, its seed, and what has happened
               to it since (city/mob.js tell() / NET.hear). Once a second how it
               stands: its stage, its temper, the ground it won. Three thousand
               people on the Mall are some two hundred bytes a second.
     wave      where it was called, how high, how long ago (city/tsunami.js)
     storm     where it stands and what it is, once a second (systems/tornado.js)
     weather   which stretch of the day's list, and how long it still lasts
               (systems/weather.js CBZ.weatherDay); a bolt when one falls

   The host has them; whoever comes later is told once how they stand. The people of
   a crowd one can deal with are the host's own bodies (networld.js), round every
   player who stands near it: each steps into the place of the one drawn there.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net, NET = CBZ && CBZ.mobNet; if (!net || !NET) return;
  NET.see = function () { return net.guestsSee ? net.guestsSee() : 0; };      // (how far the furthest-sighted guest is shown people: they are whole that far)
  const live = function () { return net.active && CBZ.game.mode === "city"; }, talk = function () { return live() && net.isHost() && net.players.size > 0; };

  // ---- the host tells ----
  let words = [], wT = 0, sT = 0, waveOn = false, stormN = 0, dayN = -1, dayT = 0;
  function crowdSay(w) { if (!talk() || net.isHearing() && w[0] !== "fell") return; if (w[0] === "form") { const f = NET.whole(w[1]); if (f) words.push(["whole", f]); } else words.push(w); }
  const storm = function () { return CBZ.tornado && CBZ.tornado.word ? CBZ.tornado.word() : []; };
  const wave = function () { return CBZ.cityTsunamiSeed ? CBZ.cityTsunamiSeed() : null; };
  net.on("join", function (m) {
    if (!net.isHost()) return;
    const w = NET.list().map(function (id) { return ["whole", NET.whole(id)]; });
    for (const who in NET.pens || {}) w.unshift(["pen", who, true]);
    net.sendEv({ e: "crowd", to: m.id, w: w });
    net.sendEv({ e: "sky", to: m.id, day: CBZ.weatherDay ? CBZ.weatherDay.now() : null, all: 1, wave: wave(), storm: storm() });
  });
  net.on("welcome", function () { if (CBZ.weatherDay) CBZ.weatherDay.said = function (a) { if (talk()) net.sendEv({ e: "sky", bolt: a }); }; });
  if (CBZ.onAlways) CBZ.onAlways(60.6, function (dt) {
    const wdt = CBZ.wallDt == null ? dt : CBZ.wallDt;
    const on = talk(); NET.say = on ? crowdSay : null; if (on && have.length) { have = []; NET.quit(); }      // (the host has left and I am he now)
    if (!on) { words.length = 0; NET.near.length = 0; if (live() && !net.isHost() && (sT += wdt) > 1) { sT = 0; net.crowdBodies(); } return; }
    if ((wT += wdt) > 0.1) {
      wT = 0; let n = 0; for (const id of net.players.keys()) { const R = CBZ.netRemoteActor(id); if (R && !R.loading && R.at) { NET.near[n++] = R.at; } } NET.near.length = n;
      if (words.length) { net.sendEv({ e: "crowd", w: words }); words = []; }
      const s = wave(); if (!!s !== waveOn) { waveOn = !!s; net.sendEv({ e: "sky", wave: s || 0 }); }
      const c = CBZ.tornado && CBZ.tornado.count ? CBZ.tornado.count() : 0; if (c !== stormN) { stormN = c; net.sendEv({ e: "sky", storm: storm() }); }
    }
    if ((sT += wdt) > 1) {
      sT = 0; const L = NET.list(); if (L.length || net._crowdsWere) { net._crowdsWere = L.length; net.sendEv({ e: "crowds", l: L.map(function (id) { return [id, NET.now(id)]; }) }); }
      const s = wave(); if (s) net.sendEv({ e: "sky", at: s.at });
      if (stormN) net.sendEv({ e: "sky", storm: storm() });
      const D = CBZ.weatherDay && CBZ.weatherDay.now(); if (D && ((dayT += 1) > 20 || D[0] !== dayN)) { dayT = 0; dayN = D[0]; net.sendEv({ e: "sky", day: D }); }
    }
  });

  // ---- the others make it ----
  const guest = function (m) { return live() && !net.isHost() && m.id === net.hostId; };
  net.onEv("crowd", function (m) {
    if (!guest(m) || !Array.isArray(m.w)) return;
    for (const w of m.w) try {
      if (w[0] === "whole") { NET.build(w[1]); net.crowdBodies(); }
      else if (w[0] === "pen") { if (CBZ.presidentPublic && CBZ.presidentPublic.pen) CBZ.presidentPublic.pen(w[1], w[2]); } else if (w[0] === "racks") { if (CBZ.presidentPublic) CBZ.presidentPublic.racks(w[1]); }
      else NET.hear(w);
    } catch (e) { console.error("[net] crowd", w[0], e); }
  });
  const asked = new Map();
  let have = [];
  net.onEv("crowds", function (m) {
    if (!guest(m) || !Array.isArray(m.l)) return;
    const now = performance.now(), ids = m.l.map(function (q) { return q[0]; });
    for (const q of m.l) if (!NET.take(q[0], q[1]) && !(now - asked.get(q[0]) < 6000)) { asked.set(q[0], now); net.sendEv({ e: "crowdAsk", to: net.hostId, c: q[0] }); }
    for (const id of have) if (ids.indexOf(id) < 0) NET.gone(id);
    have = ids;
  });
  net.onEv("crowdAsk", function (m) { if (!talk()) return; const f = NET.whole(m.c); if (f) net.sendEv({ e: "crowd", to: m.id, w: [["whole", f]] }); });
  // one of the host's crowd goes down by my hand: here at once, and the host is told who
  NET.mine = function (id, ord, dead, cause, o) {
    if (net.isHearing() || !o || !o.byPlayer || /explo|blast|bomb|nuc|rocket|grenade|stampede/i.test(cause || "")) return false;
    net.sendEv({ e: "crowdHit", to: net.hostId, c: id, n: ord, k: dead, w: cause, x: o.fromX, z: o.fromZ }); return true;
  };
  net.onEv("crowdHit", function (m) { if (net.isHost() && live()) NET.struck(m.c, m.n | 0, m.k, String(m.w || "gunfire").slice(0, 24), { fromX: +m.x || 0, fromZ: +m.z || 0 }); });

  net.onEv("sky", function (m) {
    if (!guest(m)) return; const D = CBZ.weatherDay;
    if (m.day && D) D.set(m.day, !!m.all);
    if (m.bolt && D) D.strike(m.bolt);
    if (Array.isArray(m.storm) && CBZ.tornado && CBZ.tornado.hear) CBZ.tornado.hear(m.storm);
    if (m.wave && CBZ.cityTsunami && !wave()) CBZ.cityTsunami(Object.assign({ told: true }, m.wave));
    else if (m.wave === 0 && CBZ.cityTsunamiState && CBZ.cityTsunamiState() && CBZ.cityTsunamiState().stage !== "calm") CBZ.cityTsunamiAt(1e4);
    if (m.at != null && CBZ.cityTsunamiAt) CBZ.cityTsunamiAt(m.at);
  });
  net.on("_offline", function () { NET.quit(); NET.say = null; have = []; asked.clear(); });
})();
