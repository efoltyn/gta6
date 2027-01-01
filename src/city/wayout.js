/* ============================================================
   city/wayout.js — HOW YOU GET AWAY.

   WHAT WAS WRONG. Getting away was a clock: out of the police's sight for 24
   seconds at five stars and the stars began to fall. Nothing in that rule looked
   at your car, your clothes, the people round you or whose country you stood in.

   THEY LOOK FOR A DESCRIPTION. This car in this colour, or a man on foot in
   these clothes: what whoever saw you last saw. While you are it, everybody
   knows you as far as he can see. When you are not it any more, you are somebody
   until he is close enough for your face (range()):
     another car, or this one in another colour   (the thief's way and the chop
                                                   shop's: city/modshop.js)
     other clothes                                (city/outfits.js)
     a uniform of their own                       closest of all, for its own people
     in the middle of a crowd, not running        nobody finds one head among many
   It only counts when NOBODY SEES YOU CHANGE: whoever has you in sight just
   keeps his eyes on you, and somebody in the street who watched you do it rings
   it in ten seconds later, unless he cannot any more.
   And a changed man is given up sooner (city/wanted.js: the clock runs faster).

   THE BORDER. Their army stops at it, and their warrant does not count on the
   other side (in Frontier it goes by who gets on with whom: over()): two stars at most, the neighbours' own police want no trouble. Come
   back within three days and they remember.

   HANDS UP. With soldiers in front of you who see you: they hold their fire,
   somebody comes, and you keep most of what you carry (city/wanted.js peaceful).
   Move, or draw, and it is off.
   Before a gang the same button: who of them has you in his sights, or holds you
   up, and what they do with you then is city/ladder.js (HANDS UP BEFORE A GANG).
   The state's people come first.

   PUBLIC: CBZ.wayOut = { range(R, who), k(who), changed(), describe(), state() }
   Check: node tools/wayout-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.wayOut) return;
  const g = CBZ.game || (CBZ.game = {});

  const FACE = 9, FACE_CAR = 6;      // m: here he sees who it is
  const TELL_T = 10;                 // s: until a witness has rung it in
  const SEEN_T = 2.5;                // s since anybody had you in sight: you are out of it
  const REMEMBER = 3;                // days
  let CLOCK = 0, D = null, seenAt = -99, was = null, lookT = 0, borderT = 0, HOMELAND = null, UP = null;
  const TELL = [];

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  // (or a General's soldiers are after you, stars or none: city/presrun.js)
  function quarry() { return (g.wanted | 0) < 1 && !!(CBZ.armyHunt && CBZ.armyHunt.quarry && CBZ.armyHunt.quarry()); }
  function after() { return (g.wanted | 0) >= 1 || quarry(); }
  function on() { return g.mode === "city" && g.state === "playing" && after(); }
  function note(t, s) { if (CBZ.city && CBZ.city.note) safe(function () { CBZ.city.note(t, s || 3); }); }
  function day() { return safe(function () { return CBZ.worldDay() | 0; }, 0); }

  // ---- what you look like now ----------------------------------------------------------
  function now() {
    const P = CBZ.player || {}, v = P.driving && P._vehicle ? P._vehicle : null;
    return { car: v ? { v: v, color: v.color != null ? v.color : (v.model && v.model.color) || 0, gun: !!(v.mods && (v.mods.turret || v.mods.launcher)), plate: !!(v.mods && (v.mods.wedge || v.mods.armor === "heavy")) } : null, fit: String(g.cityOutfitId || "") };      // (what you wear; outfits.js cityOutfitRev counts every time a body is dressed, also in the same clothes)
  }
  // (city/modshop.js car.mods) a turret or rockets on the roof are known in any
  // colour, until they come off; heavy plates give it away from close by (k)
  function sameCar(a, b) { return !!a && !!b && a.v === b.v && (a.color === b.color || (a.gun && b.gun)); }
  function differs(a, b) { return !a || !b || (a.car || b.car ? !sameCar(a.car, b.car) && !(b.car && !a.car && a.fit === b.fit) : a.fit !== b.fit); }
  function crowd() {
    const P = CBZ.player, L = CBZ.cityPeds || []; if (!P || !P.pos || P.driving || Math.abs(P.speed || 0) > 3) return 0;
    let n = 0; for (let i = 0; i < L.length && n < 8; i++) { const q = L[i]; if (q && !q.dead && q.pos && !(q.ko > 0) && Math.abs(q.pos.x - P.pos.x) < 8 && Math.abs(q.pos.z - P.pos.z) < 8 && hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z) < 7) n++; }
    return n;
  }
  /* k: how much of his sight he needs to know you by. 1: he knows you as far as
     he sees. who: "army" | "police" | "air" (nobody reads a face from up there). */
  function k(who) {
    if (!D || CLOCK - seenAt < SEEN_T) return 1;
    const n = now(); let v = 1;
    if (n.car) v = sameCar(n.car, D.car) ? 1 : D.car ? (n.car.v === D.car.v && n.car.plate && D.car.plate ? 0.3 : 0.14) : 0.3;                 // (you were on foot: they look for no car at all)
    else if (n.fit !== D.fit) v = 0.26;
    if (v < 1 && who && who !== "air" && CBZ.cityDisguiseOrg && safe(function () { return CBZ.cityDisguiseOrg(); }) === who) v *= 0.5;
    if (CROWD >= 5) v *= 0.55;
    return v;
  }
  let CROWD = 0, crowdT = 0;
  function range(R, who) { const v = k(who); if (v >= 1) return R; const P = CBZ.player, face = P && P.driving ? FACE_CAR : who === "air" ? 0 : FACE; return Math.max(Math.min(R, face), R * v); }
  function describe() { D = now(); was = D; }

  // somebody in the street who saw you do it
  function witness() {
    const P = CBZ.player, L = CBZ.cityPeds || [], B = CBZ.brain && CBZ.brain.perception; let n = 0;
    for (let i = 0; i < L.length && n < 10; i++) {
      const q = L[i]; if (!q || q.dead || !q.pos || q.ko > 0 || q.asleep || q._dormant || q.companion || q.recruited || q.kind === "cop" || (q.vendor && q.vendor.kind === "chop")) continue;      // (a chop shop lives on having seen nothing)
      const d = hyp(q.pos.x, q.pos.z, P.pos.x, P.pos.z); if (d > 25) continue; n++;
      if (B && B.sees ? safe(function () { return B.sees(q, P, { range: 25, eyeY: 1.5, targetY: 1.2 }); }, false) : d < 12) return q;
    }
    return null;
  }
  function changedNow(n) {
    // whoever has you in sight sees it happen
    if (CLOCK - seenAt < SEEN_T) { D = n; return; }
    const q = witness();
    if (q) { TELL.push({ q: q, at: CLOCK + TELL_T, look: n }); note("Somebody saw you do that.", 3); return; }
    if ((g.wanted | 0) >= 2) note(n.car && !sameCar(n.car, D && D.car) ? "They're looking for a different car now. Keep your face hidden." : "You changed clothes. They won't recognize you from far away.", 3.4);
  }

  // ================================================================
  //  THE BORDER
  // ================================================================
  function store() { const w = g.cityWorld, h = w && w.version === 2 ? w : g; return h.wantedAbroad || (h.wantedAbroad = {}); }
  function land() { const P = CBZ.player; const f = CBZ.landAt || CBZ.countryAt; return f && P && P.pos ? safe(function () { return f(P.pos.x, P.pos.z); }) : null; }
  /* SIXTEEN COUNTRIES, A MILE ACROSS (src/frontier/lands.js). What he did counts where he did it. A friend of theirs hands him over:
     the stars come with him, and both want him. Whoever cannot stand them is glad of it. The rest look away, unless it was so
     much that nobody can (one star). And where he is wanted already they have not forgotten him. */
  function over(from, at, n, S) {
    const F = CBZ.frontier, L = F && F.on && F.lands; if (!L) return false;
    const a = L.index(from), b = L.index(at), ha = L.head(a), hb = L.head(b), kesh = a === L.KESH || b === L.KESH;
    const friends = !kesh && (ha === hb || F.realm.allied(ha, hb) || F.realm.likes(ha, hb) >= 25), foes = !kesh && !friends && F.realm.likes(ha, hb) <= -30;
    S[from] = { stars: n, day: day() }; if (CBZ.armyHunt && CBZ.armyHunt.home && !friends) safe(function () { CBZ.armyHunt.home(); });
    const old = S[at] && day() - S[at].day <= REMEMBER ? S[at].stars : 0; delete S[at];
    const want = Math.max(old, friends ? n : !foes && n >= 4 ? 1 : 0);
    if (want < n) safe(function () { CBZ.cityReduceWanted(n - want); }); else if (want > n && CBZ.cityRaiseStars) safe(function () { CBZ.cityRaiseStars(want, "still wanted here"); });
    if (want < n && !old) D = null;
    HOMELAND = want ? at : null;
    note(old ? "They still remember you in " + L.short(b) + "." : friends ? L.short(b) + " and " + L.short(a) + " are allies, so the police are after you here too." : want ? "You made it over the border. " + L.short(b) + " is keeping an eye on you, though." : "You made it over the border. " + L.short(a) + "'s police can't follow you here.", 4);
    return true;
  }
  function border(dt) {
    if ((borderT -= dt) > 0) return; borderT = 1;
    const at = land(); if (!at) return;
    // (up in an airliner he crosses nothing: he is over the border where he gets off. Unless it is his: whoever takes one is wanted
    // wherever it comes down)
    if (CBZ.hijack && CBZ.hijack.now()) { HOMELAND = (g.wanted | 0) >= 1 ? at : null; return; }
    if (CBZ.cityCabinAboard && CBZ.cityCabinAboard()) return;
    const S = store();
    if (!((g.wanted | 0) >= 1)) { HOMELAND = null; if (S[at] && day() - S[at].day <= REMEMBER && (g.wanted | 0) < S[at].stars) { const n = S[at].stars; delete S[at]; if (CBZ.cityRaiseStars) safe(function () { CBZ.cityRaiseStars(n, "still wanted here"); }); note("They still remember you here.", 3.4); HOMELAND = at; } else if (S[at] && day() - S[at].day > REMEMBER) delete S[at]; return; }
    if (HOMELAND == null) { HOMELAND = at; return; }                                 // (whose stars these are)
    if (at === HOMELAND) return;
    if (over(HOMELAND, at, g.wanted | 0, S)) return;
    const n = g.wanted | 0; S[HOMELAND] = { stars: Math.max(1, n - 1), day: day() }; HOMELAND = at;
    if (CBZ.armyHunt && CBZ.armyHunt.home) safe(function () { CBZ.armyHunt.home(); });
    if (n > 2 && CBZ.cityReduceWanted) safe(function () { CBZ.cityReduceWanted(n - 2); });
    D = null; note(n >= 5 ? "You made it over the border. Their army can't follow you here." : "You made it over the border. Their warrant's no good here.", 4);
  }

  // ================================================================
  //  HANDS UP
  // ================================================================
  function facing() { const E = CBZ.armyEyes, l = E && E.sees && E.sees("ground") ? E.last() : null, s = l && l.who; if (s && !s.dead && s.pos) return s;
    // the police stand further off now (city/police.js ring): whoever of them has you in
    // his sight is somebody to give up to. (Close by, the officer's own menu has it.)
    const P = CBZ.player, K = CBZ.cityCops || []; let b = null, bd = 45;
    if (P && P.pos) for (let i = 0; i < K.length; i++) { const c = K[i]; if (!c || c.dead || !c.sees || !c.pos || c.ko > 0) continue; const d = hyp(c.pos.x, c.pos.z, P.pos.x, P.pos.z); if (d > 6 && d < bd) { bd = d; b = c; } }
    return b; }
  // a gangster who is after you and sees you. (A guest in somebody's town: the man whose round just hit him, by the host's word)
  function gangster() {
    const N = CBZ.net; if (N && N.active && N.guest && N.guest()) { const b = N.hitBy, P = CBZ.player; return b && b.gangNet && !b.dead && b.pos && (CBZ.now || 0) - N.hitT < 8000 && hyp(b.pos.x, b.pos.z, P.pos.x, P.pos.z) < 45 ? b : null; }
    const L = CBZ.cityLadder; return L && L.threat ? L.threat() : null;
  }
  function who() { return (after() ? facing() : null) || gangster(); }
  function nameOf(s) { if (s.gangNet || s.gang) { const G = CBZ.cityGangById && CBZ.cityGangById(s.gang || s.gangNet); return G && G.name || ""; } return s.kind === "cop" ? "Police" : "Soldiers"; }
  function handsUp() {
    const P = CBZ.player; if (!P || UP || P.driving) return false;
    const m = after() && facing() ? null : gangster();
    if (m) {
      const far = !!m.gangNet; if (!far && !CBZ.cityLadder.giveUp()) return false;
      if (far && CBZ.cityHolster) CBZ.cityHolster(true);
      UP = { x: P.pos.x, z: P.pos.z, t: 0, gang: true, far: far, ran: 0, pull: 0, clean: false }; if (CBZ.playerChar) CBZ.playerChar.handsUp = true; return true;
    }
    UP = { x: P.pos.x, z: P.pos.z, t: 0 }; g._citySurrender = true; if (CBZ.playerChar) CBZ.playerChar.handsUp = true;
    const s = facing(); if (s && CBZ.citySay && s.group) safe(function () { CBZ.citySay(s, "Stay right there! Don't move!", null, 2.4); });
    return true;
  }
  /* ONE ANSWER FOR EVERYBODY WHO CARRIES THE STATE'S GUN: are your hands up, or are
     you in theirs already? Whoever asks it before he shoots stops in the same frame:
     the soldiers (city/armyrealm.js cwHostile), officers and SWAT (city/police.js
     fireAt), guards and garrison (city/peds.js npcAttack), both helicopters
     (city/armyhunt.js air), and the police dog (city/dogs.js k9Brain). A gang asks
     with "gang" (npcAttack, and the gun in the car: city/gangs.js drivebyVictim):
     only hands that are up now, not the cuffs of somebody else's. */
  CBZ.cityGiveUp = handsUp;                 // (at a sheriff's desk as well: city/civic.js)
  CBZ.cityHandsUp = function (asks) { return !!UP || asks !== "gang" && ( !!g.busted || !!g._citySurrender || !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on && CBZ.cuffedPlayer.on())); };
  // the same thing for the bar under the thumb (city/interactions.js); asked every frame, looked up four times a second
  const OFFER = { id: "army-hands-up", label: "Surrender", name: "", fn: function () { offT = -1; handsUp(); } };
  OFFER.alone = [OFFER];
  let offT = -1, offer_ = null;
  function offer() {
    const P = CBZ.player; if (UP || g.busted || !P || !P.pos || P.dead || P.driving || (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on && CBZ.cuffedPlayer.on())) return null;
    if (CLOCK >= offT) { offT = CLOCK + 0.25; const s = who(); offer_ = s ? OFFER : null; if (s) OFFER.name = nameOf(s); }
    return offer_;
  }
  function drop() { UP = null; g._citySurrender = false; if (CBZ.playerChar && !g.busted) CBZ.playerChar.handsUp = false; }
  // before a gang: their side of it is city/ladder.js
  function gangStep(dt) {
    const P = CBZ.player, L = CBZ.cityLadder, K = CBZ.keys || {}; if (!P || P.dead || g.busted) { drop(); return; }
    if (after() && (UP.lookT = (UP.lookT || 0) - dt) <= 0) { UP.lookT = 0.25; if (facing()) { if (!UP.far) L.handsOff(); drop(); handsUp(); return; } }      // (the police are here: theirs goes first)
    const gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()); if (!gun) UP.clean = true;
    if ((P.speed || 0) > 0.6) UP.ran += P.speed * dt;
    // (with his hands on you nothing you press moves you: pulling away is the key held down)
    const pull = CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld() && (K.w || K.a || K.s || K.d); UP.pull = pull ? UP.pull + dt : 0;
    if (gun && UP.clean || P.driving || UP.ran > 1.6 || UP.pull > 0.35) { const far = UP.far; drop(); if (!far) L.broke(); return; }
    UP.t += dt; if (UP.far ? UP.t > 25 : !L.held()) { drop(); return; }
    if (CBZ.playerChar && !(P.speed > 1)) CBZ.playerChar.handsUp = true;
  }
  function upStep(dt) {
    const P = CBZ.player; if (!UP) return;
    if (UP.gang) { gangStep(dt); return; }
    if (!P || P.dead || g.busted || !after()) { drop(); return; }
    const gun = CBZ.isAimingWeapon && safe(function () { return CBZ.isAimingWeapon(); }, false);
    // RUNNING AWAY IS WHAT YOU DO, NOT WHAT IS DONE TO YOU. (P.speed is how fast you
    // want to go, systems/physics.js.) It used to be a distance from where you stood: the
    // police dog dragged him three metres with his hands up, that was "he runs", and all
    // of them fired again.
    if ((P.speed || 0) > 0.6) UP.ran = (UP.ran || 0) + P.speed * dt;
    if (gun || P.driving || UP.ran > 1.6) { drop(); return; }
    // (they stay up until somebody has you: the arrest takes a moment, and in that
    // moment nobody knew any more that you had given up. 180 rounds in twelve seconds)
    // An officer walks up and does it with his hands (city/law.js: the ladder is back). Only
    // where there is none, or none gets to you, it is over without one.
    UP.t += dt; if ((UP.lookT = (UP.lookT || 0) - dt) <= 0) { UP.lookT = 1; UP.cop = false; const K = CBZ.cityCops || []; for (let i = 0; i < K.length && !UP.cop; i++) UP.cop = !!K[i] && !K[i].dead && !(K[i].ko > 0) && !!K[i].pos && hyp(K[i].pos.x, K[i].pos.z, P.pos.x, P.pos.z) < 70; }
    if (quarry()) { if (UP.t > 3.2 && CBZ.presRun.taken) { const s = facing(); drop(); CBZ.presRun.taken(s); } return; }        // (they are not the police: no station)
    if (UP.t > (UP.cop ? 40 : 4) && CBZ.cityBust && !(CBZ.arrest && CBZ.arrest.active && CBZ.arrest.active())) { UP.t = 0; safe(function () { CBZ.cityBust({ peaceful: true, _noTake: true }); }); }
  }
  function wire() {
    const I = CBZ.interactions; if (!I || !I.registerFixtures) return false;
    I.registerFixtures({ id: "soldiers", kind: "soldiers", prio: 40, reach: function () { return 80; }, dot: function () { return 0.35; }, name: function () { const s = who(); return s ? nameOf(s) : ""; },
      list: function () { const s = offer() ? who() : null; return s ? [{ x: s.pos.x, z: s.pos.z, y: s.pos.y }] : null; },
      verbs: [{ id: "army-hands-up", prio: 90, forceYes: true, label: "Surrender", canShow: function () { return !UP && !g.busted; }, onSelect: function () { handsUp(); } }] });
    return true;
  }
  let wired = wire();

  if (CBZ.onUpdate) CBZ.onUpdate(32.95, function (dt) {
    dt = dt || 0; CLOCK += dt; if (!wired) wired = wire();
    if (g.mode === "city" && g.state === "playing") border(dt);
    upStep(dt);
    if (!on()) { D = null; was = null; TELL.length = 0; return; }
    if ((lookT -= dt) > 0) return; lookT = 0.25;
    const st = CBZ.cityEvadeState ? safe(function () { return CBZ.cityEvadeState(); }) : null, P = CBZ.player; if (!P || !P.pos || P.dead) return;
    if ((crowdT -= 0.25) <= 0) { crowdT = 0.75; CROWD = crowd(); }
    const n = now();
    if (!D) { D = n; was = n; }
    if (st && st.state === 0) { seenAt = CLOCK; D = n; was = n; TELL.length = 0; return; }       // somebody has you in sight: this is what you look like
    if (was && (was.fit !== n.fit || (n.car && !sameCar(n.car, was.car)))) changedNow(n);
    was = n;
    for (let i = TELL.length - 1; i >= 0; i--) { const t = TELL[i]; if (CLOCK < t.at) continue; TELL.splice(i, 1); if (t.q.dead || t.q.ko > 0 || t.q.restraint) continue; D = t.look; note("They know what you look like now.", 3); }
  });

  CBZ.wayOut = {
    k: k, range: range, describe: describe, changed: function () { return !!D && k() < 0.5; }, handsUp: handsUp, offer: offer, holding: function () { return CBZ.cityHandsUp(); },
    state: function () { return { k: +k().toFixed(2), crowd: CROWD, described: D ? { car: !!D.car, color: D.car ? D.car.color : null, fit: D.fit } : null, telling: TELL.length, land: HOMELAND, hands: !!UP }; },
  };
})();
