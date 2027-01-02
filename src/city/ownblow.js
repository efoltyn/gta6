/* ============================================================
   city/ownblow.js — YOU HIT ONE OF YOUR OWN.
   (2026-12-27: the President punched an agent once. The agent took him for
   his enemy, as anybody would a stranger, drew and fired; the others knew the
   agent for a colleague and looked on.)

   HE KNOWS WHO YOU ARE. Whoever works for you (CBZ.ownBoss, city/ownhouse.js)
   never answers a fist of yours with a gun, and none of the others takes it
   for an attack. What they do depends on how far you go, and who they are:
     once        he staggers, steps back out of your reach with his palms up
                 and asks what that was for; one of the others asks you
     again       two of them step between; he goes behind them
     and again   everybody keeps his distance: no hands on the President, but
                 nobody stands where you can reach him either
     a blade     they get away from it
     a gun       he is nobody of yours from that round on: whoever is hit, and
                 whoever of your guards stands there and has one, shoots back.
                 One stray round while somebody else is attacking you is a
                 stray round
     too often   EVERY MAN HAS HIS OWN PATIENCE (his nature, and what his
                 service thinks of you). Past it he hands in his badge and goes
                 home, and the papers have it. One in a few, where you are not
                 loved, hits you back: with his fists. From that moment he is
                 an attacker like any other, and the rest pull him off you
                 (city/protection.js seize)
   It costs: their service's loyalty (city/politics.js), a hired man's own.
   SOMEBODY ELSE: hit a passer-by with your people round you and they say so,
   then stand in your way.

   PUBLIC  CBZ.ownBlow(q, { down, gun, blade })  true: he is one of yours, and seen to
           CBZ.ownBlow.busy(q)      he is stepping back, or standing between
           CBZ.ownBlow.drives(q)    one step of it (protection.js, instead of the formation)
           CBZ.ownBlow.state()
   LOAD    after city/ownhouse.js; asked by city/peds.js struck, city/combat.js,
           systems/fpsmode.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.ownBlow || !CBZ.onUpdate) return;
  const g = CBZ.game || {}, QUIET = 45, HELD = [0, 3.2, 9, 15], BACK = [0, 2.2, 4.4, 6.5];
  const B = { n: 0, t: -1e9, lvl: 0, strayT: -1e9, asked: 0, news: -1e9, other: 0, otherT: -1e9, otherWho: null };
  const LINES = [], GOING = [], ON = new Set(); let clock = 0;
  const P = () => CBZ.player, safe = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const h01 = (q, salt) => CBZ.hash01 ? CBZ.hash01((q._roleSeedX != null ? q._roleSeedX : (q._roleSeedX = q.pos.x)), (q._roleSeedZ != null ? q._roleSeedZ : (q._roleSeedZ = q.pos.z)), salt) : 0.5;
  const gap = q => Math.hypot(q.pos.x - P().pos.x, q.pos.z - P().pos.z);
  const sir = kind => kind === "crew" ? "boss" : P().gender === "f" ? "ma'am" : "sir";
  function say(q, text) {
    if (!q || q.dead || q.ko > 0) return; const S = CBZ.speech; text = text.replace(/(^|[.?!] )([a-z])/g, (m, a, b) => a + b.toUpperCase());
    if (S && S.say) safe(() => S.say(q, text, { secs: 2.4, ear: 26, force: true, important: true })); else if (CBZ.citySay) safe(() => CBZ.citySay(q, text, "#dfe8f5", 2.4));
  }
  const later = (s, q, text) => { LINES.push({ t: clock + s, q, text }); };
  const pick = (q, L) => L[Math.min(L.length - 1, Math.floor(h01(q, 0x0b1 + B.n * 7) * L.length))];

  // his people near you who can move, the shift leader first, then the nearest
  function mates(r, not, sent) {
    const out = [], L = CBZ.cityPeds || [], y = P().pos.y || 0;
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (q && q._protUnit && q !== not && !q.dead && !(q.ko > 0) && !q.restraint && (sent || !q._order) && !q.inCar && !q._cbzSeat && !q.rage && q.pos && Math.abs((q.pos.y || 0) - y) < 2 && gap(q) < r && CBZ.ownBoss(q)) out.push(q); }
    return out.sort((a, b) => (b._protRole === "shift-leader") - (a._protRole === "shift-leader") || gap(a) - gap(b));
  }
  function loyal(q, kind) {
    if (kind === "state") return safe(() => CBZ.politics.instLoyalty(inst(q)) / 100, 0.6);
    const r = CBZ.cityRel ? safe(() => CBZ.cityRel(q), null) : q.relPlayer; return r ? Math.max(0, Math.min(1, 0.5 + ((r.loyalty || 0) - (r.grudge || 0)) / 200)) : 0.5;
  }
  const inst = q => q.kind === "cop" ? "police" : q.organization === "military" ? "army" : "ss";
  function cost(q, kind, n) {
    if (kind === "state") { safe(() => CBZ.politics.instNudge(inst(q), -n)); return; }
    const r = CBZ.cityRel ? safe(() => CBZ.cityRel(q), null) : q.relPlayer; if (r) { r.loyalty = Math.max(0, (r.loyalty || 0) - n * 6); r.grudge = Math.min(100, (r.grudge || 0) + n * 6); }
  }
  // how many of these he takes: three to six, his own number
  const patience = (q, l) => 3 + Math.floor(h01(q, 0x9a7) * 3) + (l > 0.7 ? 1 : l < 0.4 ? -1 : 0);

  function forget(q) {
    const you = a => a === P() || a === (CBZ.city && CBZ.city.playerActor);
    if (you(q.rage)) q.rage = null; if (you(q.mem)) q.mem = null; if (q._post && you(q._post.seen)) q._post.seen = null;
    q.alarmed = 0; if (q.state === "fight" || q.state === "confront" || q.state === "flee") { q.state = "idle"; q.path = null; }
  }
  function part(q, role, lvl, about) { q._ob = { role, till: clock + HELD[lvl], r: BACK[lvl] * (0.9 + h01(q, 0x51) * 0.25), about: about || null, pose: null }; ON.add(q); }
  function done(q) { const o = q._ob; q._ob = null; ON.delete(q); if (o && o.pose && q.char && q.char.pose === o.pose) q.char.pose = null; }

  function blow(q, how) {
    const kind = CBZ.ownBoss ? CBZ.ownBoss(q) : ""; if (!q || !kind) { stranger(q); return false; }
    how = how || {}; if (how.gun) return shot(q, kind);
    const hard = !!how.blade;
    if (clock - B.t > QUIET) B.n = 0;
    B.n++; q._obN = (clock - (q._obT || -1e9) > 300 ? 0 : q._obN || 0) + (hard ? 2 : 1); cost(q, kind, hard ? 5 : B.n > 1 ? 1.6 : 1);
    q._obT = B.t = clock;
    forget(q); q.fear = Math.min(6, (q.fear || 0) + 1);
    if (kind === "staff") { if (q.dead) return false; later(0.4, q, pick(q, ["What are you doing?", "Please! Stop!", "Have you lost your mind?"])); gather(q, B.lvl = Math.min(3, Math.max(hard ? 3 : 1, B.n))); return false; }      // (he runs from you, like anybody: peds.js)
    if (q._protUnit) q._guardHitAt = CBZ.now;
    const lvl = B.lvl = hard || B.n >= 5 ? 3 : B.n >= 2 ? 2 : 1, s = sir(kind), l = loyal(q, kind);
    if (!how.down && !(q.ko > 0) && !q.dead) {
      if (q._protUnit) part(q, "back", lvl);
      if (q._obN > patience(q, l) && !GOING.some(o => o.q === q)) { GOING.push({ q, kind, t: clock + (hard ? 3 : 1.6), swings: !hard && (l < 0.4 && h01(q, 0x3f1) > 0.45 || h01(q, 0x3f1) > 0.93) }); return true; }
      later(0.35, q, pick(q, hard ? ["Jesus! It's me!", "Stop! Stop!"] : lvl === 1 ? [s + "?!", "What was that for, " + s + "?", "Ow. " + s + ", it's me.", "Did I do something, " + s + "?"]
        : ["Stop it, " + s + ".", "I work for you!", "That's enough. Please.", "I'm not going to hit you back, " + s + "."]));
    }
    gather(q, lvl);
    return true;
  }
  /* YOU SHOT HIM. (page, 2027-01-01: the agents stepped back and asked for the gun, please, while you were firing it at them.)
     False: he is not yours any more, and answers like anybody who was shot (peds.js cityShotBack). */
  function shot(q, kind) {
    const you = CBZ.city.playerActor, stray = clock - B.strayT > QUIET && (CBZ.cityPeds || []).some(o => o !== q && o.rage === you && !o._turned && !o.dead && !(o.ko > 0) && o.pos && gap(o) < 45);
    if (stray) { B.strayT = clock; if (q.hp > 0) say(q, "Watch your fire!"); return true; }
    if (clock - B.strayT < 0.5) return true;                  // (the same burst)
    const L = mates(26, q, true); cost(q, kind, 5); turn(q);
    // (the others turn on him in the next frame: what they do is not owed in the one of the shot)
    const all = function () {
      for (const m of L) if (!m.dead) { turn(m); CBZ.cityShotBack(m, you); }
      if (L[0]) say(L[0], "He's shooting at us!".replace("He", P().gender === "f" ? "She" : "He"));
    };
    if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("own.turn", all))) all();
    return false;
  }
  // he works for you no longer, and is his own man
  function turn(q) {
    const Pr = CBZ.protection; done(q); if (q._order && CBZ.cityOrders2) CBZ.cityOrders2.clear(q); q._order = null;
    if (q._protUnit && Pr && Pr.relieve) Pr.relieve(q, false);
    q.companion = q.recruited = false; if (q.faction === "player") q.faction = null; q._turned = true; q.controlled = false; q.staffPost = null; q.aggr = Math.max(q.aggr || 0, 0.9); q.fear = 0;
  }
  // what the others do about it
  function gather(q, lvl) {
    const L = mates(14, q), s = sir("state"), a = L[0]; if (!a) return;
    if (lvl === 1) { later(1.5, a, pick(a, ["Everything all right, " + s + "?", s + "? What happened?", "Do we have a problem, " + s + "?"])); return; }
    if (lvl === 2) { part(a, "between", 2, q); if (L[1]) part(L[1], "between", 2, q); later(0.9, a, pick(a, ["That's enough, " + s + ".", "Easy, " + s + ". Look at me.", "Walk with me, " + s + "."])); return; }
    for (const m of L) part(m, "back", 3);
    if (clock > B.asked) { B.asked = clock + 10; later(0.8, a, pick(a, ["Give the President room. Nobody touches him.", "Back up, everybody. Give him room."]).replace("him", P().gender === "f" ? "her" : "him")); }
  }
  // you hit somebody who is nobody of yours, and did nothing to you
  function stranger(q) {
    const you = CBZ.city && CBZ.city.playerActor; if (!q || !q.pos || q.kind === "cop" || q.animal || q.rage === you || q.armed || q._mob || q._stormer || q.restraint || (q.npcWanted | 0) > 0) return;
    const L = mates(10, q), a = L[0]; if (!a) return; if (clock - B.otherT > 30 || B.otherWho !== q) B.other = 0; B.other++; B.otherT = clock; B.otherWho = q; const s = sir("state");
    if (B.other === 1) later(0.8, a, pick(a, [s + ", not here.", s + "! People are watching.", "Leave it, " + s + "."]));
    else { part(a, "between", 2, q); if (B.other === 2) later(0.6, a, pick(a, ["That's enough, " + s + ". We'll take care of it.", "Walk away, " + s + ". Now, please."])); }
  }

  // ---- out of patience ---------------------------------------------------------------------------------------------
  function leaves(o) {
    const q = o.q, Pr = CBZ.protection; if (q.dead || q.ko > 0 || q.restraint || !CBZ.ownBoss(q)) return; done(q);
    if (o.swings) {
      say(q, pick(q, ["Enough!", "You want to fight? Fight!", "Try that again!"])); q._holster = null; q.armed = false; q.weapon = null; q.ammo = 0; if (CBZ.syncActorWeapon) safe(() => CBZ.syncActorWeapon(q));      // (his gun stays out of it)
      turn(q);
      q.rage = CBZ.city.playerActor; q.state = "fight"; return news(o, "swings");
    }
    say(q, o.kind === "crew" ? "Find yourself another fool. I'm out." : pick(q, ["I'm done. Hit somebody else.", "You can have the badge back.", "I swore to protect you. Not this."]));
    if (q._protUnit && Pr && Pr.relieve) Pr.relieve(q, true); else if (CBZ.cityDismiss) safe(() => CBZ.cityDismiss(q, { nod: 0 })); news(o, "quits");
  }
  function news(o, what) {
    if (o.kind !== "state" || clock - B.news < 90 || !CBZ.news || !CBZ.news.push) return; B.news = clock;
    safe(() => CBZ.news.push(what === "swings" ? "Agent strikes the President, who struck him first" : "Secret Service agent quits: the President hit him", { cat: "SECURITY", phone: true }));
  }

  // ---- one step of it, in place of the formation ----------------------------------------------------------------------
  function busy(q) { return !!q._ob; }
  function drives(q) {
    const o = q._ob, Pr = CBZ.protection, p = P(); if (!o || !Pr) return false;
    if (clock > o.till || p.driving || p._vehicle || p.dead) { done(q); return false; }
    let dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1, r = o.r;
    if (o.role === "between") {
      const v = o.about; if (!v || v.dead || !v.pos) { done(q); return false; }
      // before you, on the line to him, one a little to the left and the other to the right
      const a = Math.atan2(v.pos.x - p.pos.x, v.pos.z - p.pos.z) + (q._protRole === "shift-leader" || h01(q, 0x77) > 0.5 ? 0.3 : -0.3); dx = Math.sin(a); dz = Math.cos(a); d = 1; r = 1.15;
      if (Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) > 7) { done(q); return false; }
    } else if (d > r) { r = d; }                              // (far enough: he stands)
    const x = p.pos.x + dx / d * r, z = p.pos.z + dz / d * r, off = Math.hypot(x - q.pos.x, z - q.pos.z);
    q.path = null; q.pause = 0; q.state = off > 0.35 ? "walk" : "idle";
    Pr.order(q, x, z, off > 1.2 ? 2.4 : 1.3, Math.atan2(p.pos.x - q.pos.x, p.pos.z - q.pos.z), true, 0, 0, 0.3);
    const pose = gap(q) < 5 ? "backup" : null, ch = q.char;
    if (ch && pose !== o.pose && (!ch.pose || ch.pose === o.pose)) { ch.pose = pose; o.pose = pose; }
    return true;
  }

  CBZ.onUpdate(34.2, function (dt) {
    clock += dt || 0; if (!LINES.length && !GOING.length && !ON.size && !B.lvl) return; if (!P() || g.mode !== "city") { LINES.length = GOING.length = 0; return; }
    for (let i = LINES.length - 1; i >= 0; i--) if (clock >= LINES[i].t) { const l = LINES.splice(i, 1)[0]; if (!l.q.rage && gap(l.q) < 30) say(l.q, l.text); }
    for (let i = GOING.length - 1; i >= 0; i--) if (clock >= GOING[i].t) leaves(GOING.splice(i, 1)[0]);
    for (const q of ON) if (q.dead || q.ko > 0 || !q._ob || clock > q._ob.till + 0.5) done(q);
    if (B.lvl >= 2 && clock - B.t > 11 && !ON.size) { B.lvl = 0; const a = safe(() => CBZ.protection.posture("president"), "normal") === "normal" ? mates(20)[0] : null; if (a) say(a, "Are we good, " + sir("state") + "?"); }
    else if (clock - B.t > QUIET) B.lvl = 0;
  });
  CBZ.ownBlow = blow; blow.busy = busy; blow.drives = drives;
  blow.state = () => ({ n: B.n, lvl: B.lvl, on: ON.size, going: GOING.length });
})();
