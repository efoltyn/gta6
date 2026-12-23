/* ============================================================
   city/pres_dead.js: THE PRESIDENT HAS BEEN SHOT. (Gang City, Frontier)

   What city/presidency.js does in that minute is the state: the news, the lockdown, the Vice President who swears his oath
   (city/oath.js). This is what one sees of it from the street, and what is still owed:

     THE FLAGS     of that country, all of them, come down half way, for three days (city/flags.js half)
     AT THE GATE   of the White House there are flowers and people, from some hours later on (city/mourning.js)
     WHO PAID      if it was the man who sits there now (city/wants.js `president`): he may keep his word, he may send two
                   men, or he gives away the one who did it. Then he owes something, and a policeman may be told who paid.
                   It comes out the next morning, more often than not, and he is thrown out of that chair. He talks too

   Kept with the life: cityWorld.presDead { day, at, name: [name, gender], face: his colours, you, seen, next, liked, owes: { sid, name } | 0, tell: at | 0 }
   API  CBZ.presDead { state(), owes(who): he has not kept his word, debtor() -> { name } | null, told(), out(): it comes out now }
   LOAD: after city/mourning.js; presidency.js is read when it is there
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.presDead) return;
  const g = CBZ.game, safe = K.safe, DAYS = 3, now = function () { return CBZ.dayTime ? +CBZ.dayTime() || 0 : K.day(); }, Z = function () { return CBZ.presidency || null; }, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const D = function () { const w = K.ledger(); return w && w.presDead || null; }, last = function (n) { const L = String(n || "").trim().split(/\s+/); return L[L.length - 1] || ""; };
  const news = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t, priority: 2 }); }, 0); };
  const site = function () { const z = Z(); return z && z.site ? safe(function () { return z.site(); }, null) : null; }, sits = function () { const z = Z(); return z && z.current ? safe(function () { return z.current(); }, null) : null; };
  const nation = function () { const s = site(), r = s && s.rect; return r && CBZ.flags && CBZ.flags.nationAt ? CBZ.flags.nationAt((r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2) : null; };
  const mourns = function () { const d = D(); return !!d && K.day() - d.day < DAYS; };

  function killed(e) {
    const v = e && e.victim, w = K.ledger(); if (!w || !v || v.kind === "player") return; const id = v.sid && CBZ.officials && CBZ.officials.identityOf ? safe(function () { return CBZ.officials.identityOf(v.sid); }, null) : null, c = sits(), a = site(), r = c && c.seatId && CBZ.polity ? safe(function () { return CBZ.polity.get(c.seatId); }, null) : null;
    w.presDead = { day: K.day(), at: now(), name: [v.name, id && id.gender === "f" ? "f" : "m"], you: e.byPlayer ? 1 : 0, seen: 0, next: e.successor && e.successor.name || "", face: a && a.actor && CBZ.mourning ? CBZ.mourning.face(a.actor) : null, liked: !r || r.approval == null || r.approval >= 42 ? 1 : 0, owes: 0, tell: 0 }; K.save(); flags();
  }
  let FLY = null; function flags() { const id = nation(); if (!id || !CBZ.flags.half) return; const on = mourns(); if (on || FLY === id) CBZ.flags.half(id, on); FLY = on ? id : null; }

  function lines() {
    const d = D(), f = last(d.name[0]), n = last(d.next), L = d.liked ? ["I voted for him. Twice.", "I drove all night to stand here.", "My mother cried till morning.", "They should find whoever did it."] : ["I didn't vote for him. But not like this.", "He never did a thing for us. Now what?", "They should find whoever did it."];
    if (d.out) L.push(n + " paid for it. Everybody knows."); else if (n) L.push("Nobody voted for " + n + "."); if (f) L.push(d.liked ? "There won't be another " + f + "." : f + " is dead, and the rent is the same."); return L;
  }
  // (either side of the gate, clear of the way in and of whoever stands guard at it: city/perimeter.js gateOn, gateOut)
  if (CBZ.mourning) CBZ.mourning.add(function () {
    const d = D(), s = mourns() && site(), R = CBZ.perimeter; if (!s || !s.rect || !R || !R.pen || now() - d.at < 0.1) return []; const p = R.pen(s.id); if (!p) return []; const h = p.half;
    return [{ key: "president", day: d.day, x: p.gate.x, z: p.gate.z, ry: Math.atan2(p.out.x, p.out.z), beds: [[h + 0.6, h + 7.4, 0.5, 2.6], [-h - 6.6, -h - 0.6, 0.5, 2.5]], places: [[h + 2.9, 4], [h + 3.9, 3.45, 1], [h + 4.8, 3.9], [h + 5.6, 4.3], [h + 2, 4.5], [-h - 3.4, 3.8]], who: d.name, face: d.face || null, you: d.you, seen: d.seen, lines: lines }];
  });

  /* ---- WHAT HE OWES. He paid for it, sits in that chair, and did not keep his word */
  const debtor = function () { const d = D(), c = d && d.owes && !d.tell && !d.out ? sits() : null; return c && c.kind === "npc" && c.sid === d.owes.sid ? { name: last(d.owes.name) } : null; };
  function told() { const d = D(); if (!debtor()) return false; d.tell = now() + 0.35 + hash(d.day, 7, 0x5b1) * 0.3; K.save(); return true; }
  function out() {
    const d = D(), z = Z(), c = sits(); if (!d || !d.owes) return; const him = d.owes, there = c && c.kind === "npc" && c.sid === him.sid; d.tell = 0; if (!there) { d.owes = 0; K.save(); return; }
    // (a man in that chair is believed before a man in the street: it does not always come out)
    if (hash(d.day, 11, 0x5b2) > 0.72) { d.owes = 0; news("President " + last(him.name) + " calls it a lie: \"I loved that man.\""); if (CBZ.wants) CBZ.wants.owes(5000, "You talked to the police about the President.", 2, 0.2); K.save(); return; }
    d.out = 1; d.owes = 0; news("President " + him.name + " has been arrested for the death of " + d.name[0] + "."); if (z.oust) safe(function () { z.oust({ how: "arrest", why: "the death of " + d.name[0] }); }, 0);
    if (d.you && hash(d.day, 13, 0x5b3) < 0.5 && CBZ.wants && CBZ.wants.talks) CBZ.wants.talks(him.name, 0.25); K.save();
  }

  let acc = 0, wired = false, WAS = null;
  CBZ.onUpdate(46.8, function (dt) {
    if (g.mode !== "city" || (acc += dt || 0) < 1) return; acc = 0; const z = Z(); if (!wired && z && z.onAssassinated) { wired = true; z.onAssassinated(killed); } const w = g.cityWorld || null, d = D(); if (g.state !== "playing" || !w) return;
    if (w !== WAS) WAS = w; flags(); if (!d) return; if (d.you && !d.seen && now() - d.at < 0.012 && (g.wanted | 0) > 0) { d.seen = 1; K.save(); } if (d.tell && now() > d.tell && K.hour() > 7.5) out();
  });
  CBZ.presDead = { state: function () { return D(); }, mourns: mourns, owes: function (who) { const d = D(); if (d && who && who.sid) { d.owes = { sid: who.sid, name: who.name }; K.save(); } }, debtor: debtor, told: told, out: out };
})();
