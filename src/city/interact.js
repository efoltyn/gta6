/* ============================================================
   city/interact.js — every street verb, registered into the ONE
   interaction registry (city/interactions.js · CBZ.interactions).

   This file no longer owns a panel, a key handler or a priority chain —
   it OWNS THE VERBS: what you can do to a person, a cop, a clerk, a
   body, a car, the club rope, a gang stash, and your own pockets. Each
   is an option record with a live canShow gate; the registry decides
   what you're looking at and which keys do what (and always SHOWS you
   before you press).

   Rules the design follows:
     • Every verb changes something real (a wallet, a wanted level, a
       crew, a key). No flavour verbs: Talk, Flirt, Propose, Ask, the
       smoke and the compliment are deleted (owner 2026-10-09). Which of
       these a person offers is city/roles.js's role -> verbs table.
     • Point a drawn gun at someone and the panel becomes a HOSTAGE menu
       (needsGunDrawn options): rob, hostage, ransom, execute.
     • Keys (city/interactions.js): E the one obvious verb, hold E the
       heavier one, F rides, Q the wheel; touch taps the thing.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;
  const I = CBZ.interactions;

  const REACH = I.REACH;   // 3.8 — the shared interaction reach

  // PROPS_WIRED_V1 (owner audit — "interactable or gone"): gates the "Check the
  // mail" mailbox verb below (props.js gates the propane/meter mechanics off the
  // same flag). Defaulted in both files — idempotent, whichever loads first wins.
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.PROPS_WIRED_V1 == null) CBZ.CONFIG.PROPS_WIRED_V1 = true;

  function dist(a, x, z) { const s = CBZ.ragdollHips && CBZ.ragdollHips(a); return s ? Math.hypot(s.cx - x, s.cz - z) : Math.hypot(a.pos.x - x, a.pos.z - z); }      // (a body: to its middle)
  function nearest(list, x, z, test) { let best = null, bd = REACH; for (const p of list) { if (!test(p)) continue; const d = dist(p, x, z); if (d < bd) { bd = d; best = p; } } return best; }
  // EVERY body in reach is a candidate, not only the nearest one: which person
  // you MEAN is the one you are looking at (city/interactions.js scoreOf), and
  // a nearest-only source made the man at your elbow win over the one you
  // faced. The five closest are plenty for a prompt.
  const _near = [];
  function pushNear(list, x, z, test, push) {
    _near.length = 0;
    if (!list) return;
    const maxR2 = REACH * REACH;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || p.dead || !p.pos) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= maxR2) continue;
      if (!test(p)) continue;
      _near.push({ p: p, d: Math.sqrt(d2) });
    }
    _near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < _near.length && i < 5; i++) push(_near[i].p, _near[i].d);
  }

  // NO-DECOY FIX: a nearest-finder over city.streetProps (city/props.js's flat
  // registry of every street prop: bins, meters, newsboxes, cones, lamps…),
  // filtered by TYPE — the exact idiom cityNearestCar/cityNearestStash/
  // cityNearestCorpse already use, just scanning a plain {x,z,type} array
  // instead of an entity list (these records have no .pos, so this can't
  // reuse dist()/nearest() above as-is). types is an array of type strings
  // ("bin","newsbox",…); pass null/omit to match ANY street prop.
  CBZ.cityNearestStreetProp = function (px, pz, maxd, types) {
    // streetProps live on the built ARENA level (props.js furnishes CBZ.city.
    // arena), exactly like lots live at CBZ.city.arena.lots — the mode wrapper
    // (CBZ.city) has no streetProps of its own. Read the arena, falling back to
    // a flat CBZ.city.streetProps for any config that keeps them there. (This
    // also un-breaks the existing bin/newsbox "Check it" zone, which read the
    // empty wrapper field and thus never surfaced.)
    const A = CBZ.city && (CBZ.city.arena || CBZ.city);
    const list = A && A.streetProps;
    if (!list || !list.length) return null;
    let best = null, bd = (maxd || REACH) * (maxd || REACH);
    for (let i = 0; i < list.length; i++) {
      const sp = list[i];
      if (types && types.indexOf(sp.type) < 0) continue;
      const dx = sp.x - px, dz = sp.z - pz, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = sp; }
    }
    return best;
  };

  function isChildPed(p) {
    if (!p) return false;
    if (p.child) return true;
    const band = p.band || (p.char && p.char.band);
    if (band && band !== "adult") return true;
    return !!(CBZ.isProtectedActor && CBZ.isProtectedActor(p));
  }

  function inClosedTrunk(p) {
    if (!p || !p._inTrunk) return false;
    return !CBZ.carTrunk || !CBZ.carTrunk.openT || CBZ.carTrunk.openT(p._inTrunk) < 0.35;
  }

  // Show demands on the one person the gunpoint sweep has actually acquired.
  function aimedPed(px, pz) {
    const p = CBZ.cityGunpointTarget?.();
    if (!p || p.dead || !p.pos || p.vendor || p === g.cityHostage || p.hostage ||
        isChildPed(p) || isKo(p) || inClosedTrunk(p) || dist(p, px, pz) > 7) return null;
    return p;
  }

  // ---- valuables / pawn helpers ------------------------------------------
  // Everything reads from the shared econ catalog so the player can judge a
  // haul: a Patek (clean $350k) pawns FAT, a Wallet ($40) is scraps. All
  // feature-detected — if the econ helpers are absent we degrade.
  function econ() { return CBZ.cityEcon || null; }
  function itemDef(name) { const e = econ(); return e && e.ITEMS ? e.ITEMS[name] : null; }
  function itemVal(name) { const it = itemDef(name); return it ? (it.value | 0) : 0; }
  function isLuxe(name) { const it = itemDef(name); return !!(it && (it.luxe || (it.value | 0) >= 90000)); }
  // a short $-amount: $40 / $6.5k / $350k / $3.0M so the worth is instantly legible.
  function money(n) { n = Math.round(n || 0); return n >= 1e6 ? "$" + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M" : n >= 1000 ? "$" + Math.round(n / 1000) + "k" : "$" + n; }
  // what a fence/pawn would actually PAY for it (sellPrice when present, else value).
  function pawnPay(name) { const e = econ(); const v = (e && e.sellPrice) ? e.sellPrice(name, "pawn") : 0; return v > 0 ? v : Math.round(itemVal(name) * 0.65); }
  // a worth hint the player reads as "go pawn this": "(~$227k at the pawn shop)".
  function pawnHint(name) { return "(~" + money(pawnPay(name)) + " at the pawn shop)"; }
  // route ONE valuable item NAME into inventory; fire a satisfying headline for a
  // jackpot, return a legible fragment ("a Patek Philippe (~$280k …)") for the haul line.
  function takeValuable(name, opts) {
    const e = econ(); if (!name || !e || !e.add) return "";
    e.add(name, 1);
    const luxe = isLuxe(name), v = itemVal(name);
    if (luxe || v >= 20000) {
      const head = (opts && opts.head) || "You bagged a " + name;
      if (CBZ.city && CBZ.city.big) CBZ.city.big(head + " — " + money(pawnPay(name)) + "!");
      if (CBZ.sfx) CBZ.sfx("coin");
      if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(luxe ? 6 : 2);
    }
    return name + " " + pawnHint(name);
  }
  // the first edible / drug in a ctx's pockets (gates the self options)
  function foodIn(ctx) { const e = econ(); if (!e) return null; let best = null, bh = 0;
    for (const n in (ctx.items || {})) { const it = e.ITEMS[n]; if (ctx.items[n] > 0 && it && it.heal > bh) { bh = it.heal; best = n; } } return best; }
  function drugIn(ctx) { const e = econ(); if (!e) return null; return Object.keys(ctx.items || {}).find((n) => ctx.items[n] > 0 && e.ITEMS[n] && e.ITEMS[n].tag === "drug") || null; }

  // ---- gang membership / relationship helpers (all feature-detected) ----
  // your CURRENT membership in an NPC crew (you as a member, not the boss), or null.
  function myMemb() { return (CBZ.cityMembership && CBZ.cityMembership()) || null; }
  // a gang record by id (feature-detected).
  function gangRec(id) { return (id && CBZ.cityGangById) ? CBZ.cityGangById(id) : null; }
  // are you a PROSPECT for any crew right now? returns its standing 0..1 (or -1).
  function myProspectStanding() { return CBZ.cityProspectStanding ? CBZ.cityProspectStanding() : -1; }
  // is this ped a soldier of YOUR founded gang?
  function inMyGang(p) { return !!(CBZ.cityPlayerGangIsMember && CBZ.cityPlayerGangIsMember(p)); }
  // are you and this ped patched into the SAME NPC crew?
  function crewmate(p) { const m = myMemb(); return !!(m && p.gang && p.gang === m.gangId); }
  function relOf(p) { return CBZ.cityRel ? CBZ.cityRel(p) : null; }
  function fearsYou(p) { const r = relOf(p); return !!(r && r.fear > 55 && !(r.respect > r.fear)); }

  // Can this ped's crew be PROSPECTED/JOINED by the player? You can court a crew
  // when you don't run your own gang, aren't already patched in, and the ped's
  // gang is a real living rival crew (has a boss) that you're NOT at war with.
  // Use the same hand-to-hand conversation as the existing gang invitation.
  // The job named on a disguise never confers authority to recruit.
  function postOf(p) {
    if (!p || p.dead || p.restraint || p._npcAttached || p.asleep || p.surrender || p.ko > 0 ||
        p._campaignTarget || p._iOnly || p.rage === CBZ.city?.playerActor && p.rage) return null;
    const f = CBZ.factions, id = f?.outfitOf?.(p);
    if (id === "army" && CBZ.CONFIG?.ARMY_ENLIST !== false && CBZ.cityArmyPost) return id;
    if (id === "cell" && p._kite != null && CBZ.militants?.enlist) return id;
    if (id === "pirates" && p._pirCrew) return id;
    return null;
  }
  function servicePost(p) {
    const id = postOf(p);
    return id && id !== "pirates" && CBZ.factions.inOutfit(p) ? id : null;
  }

  function joinableGangOf(p) {
    if (!p || !p.gang) return null;
    if (!CBZ.cityProspectGang) return null;                     // system absent → no-op
    if (CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists()) return null;  // you're a boss
    if (myMemb()) return null;                                  // already in a crew
    const rec = gangRec(p.gang);
    if (!rec || rec.isPlayer || rec.absorbed) return null;
    if (!rec.boss || rec.boss.dead) return null;               // leaderless crew can't patch you in
    if (CBZ.cityAtWar && CBZ.cityAtWar("player", rec.id)) return null;  // at war → no welcome
    return rec;
  }

  // ---- the raw VERBS (unchanged behavior) ---------------------------------
  // "Swing on" is a PUNCH: the same thrown, contact-resolved blow as a
  // left-click (city/combat.js → systems/verbs_strike.js), aimed at him. It
  // used to be a flat 35 HP and a guaranteed knockout with no swing at all.
  function attack(p) {
    CBZ.player._fighting = 1.5;
    if (CBZ.citySwingOn) CBZ.citySwingOn(p);
  }
  function execute(p) {
    const fx = CBZ.player.pos.x, fz = CBZ.player.pos.z;
    const from = CBZ.playerMuzzleWorld ? CBZ.playerMuzzleWorld() : { x: fx, y: 1.4, z: fz };
    if (CBZ.muzzleFlash) CBZ.muzzleFlash(from, {});
    if (CBZ.sfx) CBZ.sfx(CBZ.gunVoiceName ? CBZ.gunVoiceName((CBZ.cityCurrentWeapon && CBZ.cityCurrentWeapon() || {}).key) : "report");
    if (p.kind === "cop") CBZ.cityHurtCop && CBZ.cityHurtCop(p, 200, { fromX: fx, fromZ: fz });
    else CBZ.cityKillPed(p, { fromX: fx, fromZ: fz, force: 6, fling: 3 }, "executed");
  }
  CBZ.cityExecutePed = execute;
  // SHAKEDOWN / EXTORTION — REALISTIC + BOUNDED (no infinite faucet).
  // A person carries a FINITE wallet (economy.js rollCashFor: a broke Lv.1 has
  // $5–40, a tycoon $10k–90k). A shakedown empties THAT wallet and DEPLETES it —
  // it does NOT mint fresh cash. Once tapped they have nothing left to give, so
  // spamming one mark yields a few crumpled bills at most, then zero. And every
  // shakedown is a CRIME that escalates: their fear/grudge climb, heat + witness
  // attention rise, and a brave/armed mark fights back, the timid bolt, a snitch
  // runs to the law. Pushing your luck gets you into trouble, not riches.
  function shakeBraveEnough(p) {
    // a made/armed/aggressive mark, or one whose respect outweighs their fear,
    // dares to refuse and swing back instead of paying.
    const r = relOf(p);
    const aggr = p.aggr || 0.3;
    if (p.armed) return true;
    if (r && r.respect > r.fear + 20) return true;
    return aggr >= 0.62;   // "crook"/"violent" bands stand their ground
  }
  function demandRansom(p) {
    if (CBZ.cityPocketsBlocked?.(p)) return;
    if (p === g.cityHostage) { CBZ.cityReleaseHostage && CBZ.cityReleaseHostage(true); return; }
    if (!p || p.dead) return;
    const now = (typeof CBZ.now === "number") ? CBZ.now : (Date.now ? Date.now() : 0);

    // A wallet that's already been fully tapped (mugged/robbed/drained) is dry —
    // you cannot squeeze water from a stone.
    const wallet = Math.max(0, p.cash | 0);

    // RESISTANCE FIRST. A brave/armed mark refuses and turns on you; spamming a
    // shakedown is how you start a fight, not how you get paid. Resistance grows
    // every time you lean on the SAME person (they get fed up / desperate).
    const prior = p._shakeCount | 0;
    const sinceLast = now - (p._shakeT || 0);
    const fearNow = (relOf(p) && relOf(p).fear) || p.fear * 10 || 0;
    // HIS ANSWER IS THE DEMAND LADDER'S OTHER SIDE (CBZ.brain.demand.answer):
    // under a gun pointed at him he gives it up unless he is armed and hard;
    // with no gun shown a tough one refuses (a very aggressive one swings)
    // until you SHOW it; the meek pay or run. Every squeeze on the same man
    // makes him more fed up than scared.
    const DM = CBZ.brain && CBZ.brain.demand;
    const gunOut = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    const onHim = gunOut && !!p._covered && !!(CBZ.isAimingWeapon && CBZ.isAimingWeapon());
    let answer;
    if (DM) {
      answer = DM.answer(p, { armed: gunOut, aiming: onHim, shown: onHim, armedSelf: !!(p.armed || p._holster), pressed: prior });
    } else {
      let refuse = 0.04 + prior * 0.12 + Math.max(0, (40 - fearNow)) * 0.004;
      if (shakeBraveEnough(p)) refuse += 0.35;
      answer = Math.random() < Math.min(0.92, refuse) ? (shakeBraveEnough(p) ? "fight" : "flee") : "comply";
    }
    // he pays into the hand held out to him (or past the gun); whoever will not, hears it first and answers then
    if (answer === "comply") handOver(p, gunOut ? "gun" : "ask", function () { shakePay(p, prior, sinceLast, now); }, function () {});
    else menace(p, answer === "flee", function () { shakeNo(p, answer, prior, now); });
  }
  function shakeNo(p, answer, prior, now) {
    // they don't pay — and it costs YOU. Grudge/fear shift, heat, witnesses.
    if (CBZ.cityRelShift) CBZ.cityRelShift(p, "threatened");
    p.alarmed = Math.max(p.alarmed || 0, 8);
    const pa = CBZ.city && CBZ.city.playerActor;
    if (answer === "refuse") {
      // he stands there and says no: show him the gun, or walk away
      if (CBZ.citySayTopic) CBZ.citySayTopic(p, "refusePay", { force: true });
      p.state = "idle"; p.speed = 0;
    } else if (answer === "fight" && pa) {
      // a hard mark squares up — now you've got a fight on your hands.
      p.rage = pa; p.state = "fight"; p.fear = 0;
      if (CBZ.citySayTopic) CBZ.citySayTopic(p, "refusePay", { force: true });
    } else {
      // the timid bolt; a snitch makes a beeline for the cops.
      p.state = "flee"; p.target && p.target.set(p.pos.x, 0, p.pos.z);
      if (CBZ.citySayTopic) CBZ.citySayTopic(p, "cower", { force: true });
    }
    CBZ.cityAlarm(p.pos.x, p.pos.z, 18, 1.1, pa);
    CBZ.cityCrime && CBZ.cityCrime(45, { x: p.pos.x, z: p.pos.z, type: "extortion" });
    if (CBZ.sfx) CBZ.sfx("punch");
    p._shakeT = now; p._shakeCount = prior + 1;
  }
  function shakePay(p, prior, sinceLast, now) {
    const wallet = Math.max(0, p.cash | 0);
    // THEY PAY — but only what they actually have on them, and only the cut a
    // first squeeze can extract. The cut SHRINKS every time you re-lean on the
    // same person within a stretch (they've handed over their cash already).
    // A fully recovered wallet (long gap) lets the cut reset toward the top.
    let cutFrac;
    if (sinceLast > 90000 || prior === 0) cutFrac = 0.6 + Math.random() * 0.25;  // fresh mark: 60–85%
    else cutFrac = Math.max(0.05, 0.45 - prior * 0.15);                          // diminishing on repeats
    let pay = Math.round(wallet * cutFrac);
    // a floor so a fearful mark still coughs up pocket change the FIRST time, but
    // never out of an empty wallet — once dry, repeats give nothing.
    if (pay <= 0 && wallet > 0) pay = Math.min(wallet, 2 + ((Math.random() * 6) | 0));
    pay = Math.min(pay, wallet);

    if (pay <= 0) {
      // dry — leaning on a tapped mark just raises heat for no reward.
      p.alarmed = Math.max(p.alarmed || 0, 6);
      if (CBZ.cityRelShift) CBZ.cityRelShift(p, "threatened");
      CBZ.cityCrime && CBZ.cityCrime(30, { x: p.pos.x, z: p.pos.z, type: "extortion" });
      if (CBZ.citySayTopic) CBZ.citySayTopic(p, "tapped", { force: true });
      p._shakeT = now; p._shakeCount = prior + 1;
      return;
    }

    p.cash = wallet - pay;          // DEPLETE the finite wallet — no fresh money minted
    p.alarmed = 8; p.fear = Math.min(10, (p.fear || 0) + 2);
    CBZ.city.addCash(pay);
    CBZ.city.big("EXTORTED + " + money(pay));
    if (CBZ.citySayTopic) CBZ.citySayTopic(p, "mugged", { force: true });
    if (CBZ.cityRelShift) CBZ.cityRelShift(p, "extorted");
    CBZ.cityAlarm(p.pos.x, p.pos.z, 16, 1, CBZ.city.playerActor);
    // repeat extortion of the same block draws more heat, not less.
    CBZ.cityCrime && CBZ.cityCrime(50 + prior * 12, { x: p.pos.x, z: p.pos.z, type: "extortion" });
    if (CBZ.sfx) CBZ.sfx("coin");
    p._shakeT = now; p._shakeCount = prior + 1;
  }
  // MUG / ROBBERY — takes their cash + the loot item (cityRobPed's payout) AND
  // transfers EVERY valuable they're carrying into your inventory to pawn. A
  // rich victim = a big haul (a Patek + a ring); a broke one = scraps.
  // THE HANDS DO IT (systems/verbs.js ROB): he gives it up himself, one hand
  // in the air, and the money is yours when his wallet is in your hand.
  const VB = () => CBZ.verbs || null, meA = () => { const v = VB(); return v && v.playerActor ? v.playerActor() : null; };
  const gunUp = () => !!(CBZ.cityHasGun && CBZ.cityHasGun());
  // a gun in the hand is on him while the deed runs; whoever was not aiming is not aiming after it
  function levelGun(p, secs) {
    if (!gunUp()) return false;
    if (CBZ.cityMarkGunpoint && !p.armed) CBZ.cityMarkGunpoint(p, secs || 2);
    if (!CBZ.fpsSetAim || CBZ.fpsAimHeld && CBZ.fpsAimHeld()) return false;
    CBZ.fpsSetAim(true); return true;
  }
  // a moment later (game time: a paused game waits with it)
  const _soon = [];
  function soon(s, f) { _soon.push({ t: s, f: f }); }
  CBZ.onUpdate(38.1, function (dt) { for (let i = _soon.length - 1; i >= 0; i--) if ((_soon[i].t -= dt) <= 0) _soon.splice(i, 1)[0].f(); });
  const lowerGun = (was) => { if (was && CBZ.fpsSetAim) CBZ.fpsSetAim(false); };
  // how: "fist" | "gun" | "ask". took() on the frame the wallet changes hands, after(how it ended) once the hands are off him
  function handOver(p, how, took, after, refuse) {
    const v = VB(), me = meA(); if (!v || !v.mug || !me) { took(); if (after) after("took"); return true; }
    if (v.sessionOf(me)) return false;
    const was = how === "gun" && levelGun(p, 2.6);
    const S = v.mug(me, p, { far: true, how: how, refuse: !!refuse, onOutcome: took, onEnd: function (S) { lowerGun(was); if (after) after(S.result && S.result.outcome); } });
    if (!S) lowerGun(was);
    return !!S;
  }
  // a step at him and a finger in his face, then what he makes of it
  function menace(p, flinch, then) {
    const v = VB(), me = meA(); if (!v || !v.menace || !me || v.sessionOf(me)) { then(); return; }
    const was = levelGun(p, 1.4), at = !!(p.vendor || p._propSeat || p._npcAttached || p._deskAnchor || p._propBed || p._propLie || p.state === "sit");
    const S = v.menace(me, p, { far: true, flinch: flinch && !at, loose: !flinch || at, onEnd: function (S) { lowerGun(was); if (!p.dead && S.result && S.result.outcome === "said") then(); } });
    if (!S) { lowerGun(was); then(); }
  }
  CBZ.cityMenace = menace;
  // he runs from whoever robbed him, at once
  function getsAway(p) {
    if (!p || p.dead || p.vendor || p.restraint || p.ko > 0 || p.rage) return;
    p.surrender = false; p.surrenderT = 0; p.poseHandsUp = false;
    if (CBZ.voice) CBZ.voice.react(p, "seeRun", { by: CBZ.city && CBZ.city.playerActor, how: "sprint", force: true });
  }
  // a hard man does not hand his wallet to a bare fist
  function standsUp(p) { return !gunUp() && (p.armed && (p.aggr || 0) >= 0.45 || (p.aggr || 0) >= 0.7) && Math.random() < 0.8; }
  function mug(p) {
    if (!p || p.dead || p.robbed || CBZ.cityPocketsBlocked?.(p)) return;
    handOver(p, gunUp() ? "gun" : "fist", function () { mugPayout(p); }, function (how) {
      if (how === "took") getsAway(p);
      else if (how === "refused") {
        const pa = CBZ.city && CBZ.city.playerActor, v = VB();
        p.rage = pa; p.state = "fight"; p.fear = 0; p.alarmed = 8;
        if (CBZ.cityRelShift) CBZ.cityRelShift(p, "threatened");
        if (CBZ.citySayTopic) CBZ.citySayTopic(p, "refusePay", { force: true });
        CBZ.cityCrime && CBZ.cityCrime(45, { x: p.pos.x, z: p.pos.z, type: "assault" });
        if (v && v.shove && pa) v.shove(p, pa, { far: true });
      }
    }, standsUp(p));
  }
  function mugPayout(p) {
    if (!p || p.dead || CBZ.cityPocketsBlocked?.(p)) return;
    // snapshot the valuables BEFORE the rob (cityRobPed only handles cash + loot;
    // we own routing the watch/ring/etc into inventory). Clear so it can't re-drop.
    const vals = (Array.isArray(p.valuables) && p.valuables.length) ? p.valuables.slice() : [];
    if (vals.length) p.valuables = [];
    const wasRobbed = p.robbed;
    const res = CBZ.cityRobPed ? CBZ.cityRobPed(p) : null;
    // cityRobPed no-ops if already robbed/dead — don't claim a phantom haul then.
    if (wasRobbed || !res) {
      if (!wasRobbed && vals.length) p.valuables = vals;  // restore: nothing was taken
      return;
    }
    // The payout can precede the next wardrobe tick on a newly boarded
    // vessel. Remove only pieces that actually changed hands.
    if (vals.length && p._bling) CBZ.cityBlingResyncPed?.(p);
    if (CBZ.citySayTopic) CBZ.citySayTopic(p, "mugged", { force: true });
    const got = [];                       // legible haul fragments for the headline
    const cash = res.cash | 0;
    if (res.item) got.push(res.item + " " + pawnHint(res.item));
    let topVal = 0, topName = "";
    for (const name of vals) {
      const frag = takeValuable(name, { head: "You ripped off a " + name });
      if (frag) got.push(frag);
      if (itemVal(name) > topVal) { topVal = itemVal(name); topName = name; }
    }
    // surface the haul. A real score earns a headline; otherwise a small note.
    if (topVal >= 20000) {
      // takeValuable already fired the jackpot big() for the top piece; add a haul line.
      CBZ.city.note("Mugged " + (p.name || "them") + ": " + (cash > 0 ? "$" + cash + " + " : "") + got.join(", "), 3);
    } else if (got.length || cash > 0) {
      const line = "MUGGED" + (cash > 0 ? " + $" + cash : "") + (got.length ? " · " + got.join(", ") : "");
      if (CBZ.city.big) CBZ.city.big(line);
    } else {
      CBZ.city.note((p.name || "They") + " had nothing worth taking, scraps.", 1.8);
    }
  }
  CBZ.cityMugPayout = mugPayout;
  // PICKPOCKET — lift a SLICE of their cash (scaled to WHO they are: a billionaire's
  // pocket slice dwarfs a junkie's), and on a lucky dip palm ONE of their valuables
  // (a watch/ring) into your inventory to fence. A pickpocketed billionaire = jackpot.
  // THE DIP (systems/verbs.js DEF.dip): beside him, in step with him, two
  // fingers into the nearest pocket. Whether he feels it is settled before
  // they are in it; a hand that is felt comes out empty.
  function pickpocket(p) {
    if (!p || p.dead || p.robbed || p._dipping || CBZ.cityPocketsBlocked?.(p)) return;
    const v = VB(), me = meA(), caught = Math.random() > dipOdds(p);
    if (!v || !v.dip || !me) { dipDone(p, caught); return; }
    if (v.dip(me, p, { far: true, caught: caught, onOutcome: function () { dipDone(p, caught); }, onEnd: function () { p._dipping = false; } })) p._dipping = true;
  }
  // easiest from behind, on somebody who suspects nothing
  function dipOdds(p) {
    const P = CBZ.player.pos, y = p.group ? p.group.rotation.y : 0, dx = P.x - p.pos.x, dz = P.z - p.pos.z, d = Math.hypot(dx, dz) || 1, front = (dx * Math.sin(y) + dz * Math.cos(y)) / d;
    return 0.80 - Math.max(0, front + 0.3) * 0.3 - (p.alarmed > 0 ? 0.2 : 0) - (p.armed ? 0.08 : 0);
  }
  function dipDone(p, caught) {
    if (!p || p.dead || CBZ.cityPocketsBlocked?.(p)) return;
    p._dipT = CBZ.now || 0;
    if (!caught) { dipHaul(p); return; }
    // he has felt it: round he comes, and does what he is made for
    const pa = CBZ.city && CBZ.city.playerActor, v = VB(), hard = (p.aggr || 0) >= 0.5 || p.armed && (p.aggr || 0) >= 0.35;
    p.alarmed = 6; p._faceAt = CBZ.player.pos; p._faceT = 1.2;
    CBZ.cityAlarm(p.pos.x, p.pos.z, 12, 0.6, pa);
    CBZ.cityCrime && CBZ.cityCrime(30, { x: p.pos.x, z: p.pos.z, type: "theft" });
    if (CBZ.citySayTopic) CBZ.citySayTopic(p, "caught", { force: true });
    const c = { sx: CBZ.player.pos.x, sz: CBZ.player.pos.z, by: pa };
    if (CBZ.voice && CBZ.voice.perform) CBZ.voice.perform(p, "squareUp", c);
    soon(hard ? 0.45 : 0.85, function () {
      if (p.dead || p.ko > 0 || p.restraint || v && v.heldBy && v.heldBy(p)) return;
      if (hard && pa) { p.rage = pa; p.state = "fight"; p.fear = 0; if (v && v.shove && !v.sessionOf(pa)) v.shove(p, pa, { far: true }); } else getsAway(p);
    });
  }
  function dipHaul(p) {
    /* THE KEY COMES OFF FIRST. A dip that finds a vault key and hands you $14
       instead is the whole feature going missing, so city/keys.js gets the
       pocket before the cash roll does — and a successful lift IS the dip
       (you don't also get the wallet on the same reach). */
    if (CBZ.cityKeys && CBZ.cityKeys.pedKeys && CBZ.cityKeys.pedKeys(p).length) {
      if (CBZ.cityKeys.lift(p, "pickpocket") > 0) { CBZ.city.addRespect(1); return; }
    }
    {
      // a slice of what they're actually carrying (15-40%), with a small floor so
      // even a near-broke mark yields a few bucks; capped so you don't clean them out.
      const have = p.cash | 0;
      let take = have > 0 ? Math.round(have * (0.15 + Math.random() * 0.25)) : 0;
      take = Math.max(take, Math.min(have, 3 + ((Math.random() * 10) | 0)));
      take = Math.min(take, have);
      p.cash = have - take; if (take > 0) CBZ.city.addCash(take);
      // LUCKY DIP: a chance (better on a flashier mark) to palm ONE valuable — the
      // watch/ring slips out with the wallet. A whale's pocket is where Pateks live.
      let lifted = "";
      const vals = Array.isArray(p.valuables) ? p.valuables : null;
      const dipChance = 0.18 + (p.wealth || 0) * 0.22;
      if (vals && vals.length && Math.random() < dipChance) {
        // grab the BEST piece on a generous dip, a random one otherwise.
        const idx = Math.random() < 0.5
          ? vals.reduce((bi, n, i) => (itemVal(n) > itemVal(vals[bi]) ? i : bi), 0)
          : (Math.random() * vals.length) | 0;
        const name = vals.splice(idx, 1)[0];
        lifted = takeValuable(name, { head: "Lifted a " + name });
        if (!isLuxe(name) && itemVal(name) < 20000)
          CBZ.city.note("Lifted a " + name + " " + pawnHint(name) + " · fence it at the pawn shop.", 2.6);
      }
      if (!lifted) { CBZ.city.note("Lifted $" + take + " unseen.", 1.6); }
      else if (take > 0) CBZ.city.note("…and $" + take + " in cash, clean.", 1.8);
      if (CBZ.sfx) CBZ.sfx("coin");
      CBZ.city.addRespect(1);
    }
  }
  // ---- SEARCH A STREET PROP (bin / newsbox): a small, bounded chance the
  // player finds a few loose bucks or a scrap item inside. Modest by design —
  // this is a trash can, not a mark's wallet — and BOUNDED per-prop like
  // demandRansom's wallet: a prop that just paid out goes quiet for a real
  // stretch so it can't be spammed into a faucet. Uses CBZ.cityEcon.rng()
  // (the shared city RNG other new city files route through) with a
  // Math.random() fallback if econ isn't loaded — same idiom as gigfleet.js /
  // empire.js / wealth.js's own `rng()` helpers.
  function propRng() { return (CBZ.cityEcon && CBZ.cityEcon.rng) ? CBZ.cityEcon.rng() : Math.random(); }
  // CBZ.now is a requestAnimationFrame timestamp — MILLISECONDS (see
  // core/loop.js: CBZ.now = t), same unit demandRansom's _shakeT bookkeeping
  // above already assumes (sinceLast > 90000). Cooldown expressed to match.
  const SEARCH_COOLDOWN_MS = 90000;   // 90s before the same can/box is worth checking again
  function searchStreetProp(sp) {
    const now = (typeof CBZ.now === "number") ? CBZ.now : (Date.now ? Date.now() : 0);
    if ((sp._searchT || 0) > now) { CBZ.city.note("Already picked through, nothing new.", 1.6); return; }
    sp._searchT = now + SEARCH_COOLDOWN_MS;
    const r = propRng();
    if (r < 0.55) {
      // a caller that isn't a trash can names its own empty (citySearchStreetProp)
      CBZ.city.note(sp._searchEmpty || "Nothing but trash.", 1.4);
      return;
    }
    if (r < 0.9) {
      const cash = 3 + ((propRng() * 12) | 0);
      CBZ.city.addCash(cash);
      if (CBZ.sfx) CBZ.sfx("coin");
      CBZ.city.note((sp._searchHit || "Found $") + cash + (sp._searchHit ? "." : " someone tossed."), 1.8);
      return;
    }
    // rare: a usable scrap item, if the econ catalog is loaded
    const econ = CBZ.cityEcon;
    if (econ && econ.add && econ.ITEMS && econ.ITEMS["Hotdog"]) {
      econ.add("Hotdog", 1);
      CBZ.city.note("Found a half-eaten Hotdog, still wrapped.", 1.8);
      return;
    }
    const cash = 15 + ((propRng() * 20) | 0);
    CBZ.city.addCash(cash);
    if (CBZ.sfx) CBZ.sfx("coin");
    CBZ.city.note("Jackpot, someone dumped $" + cash + " in there.", 2);
  }
  // PUBLIC: rummage ANY street-prop record on the bin/newsbox terms — the same
  // bounded roll, the same 90 s per-prop cooldown, the same city RNG. A second
  // rummagable prop (a bum's loaded shopping cart, city/roleverbs.js) must
  // reuse THIS, not re-roll its own faucet with its own cooldown clock.
  // `opts.empty` / `opts.hit` re-word the two flavour lines for the caller's
  // object; the payouts and the bound are not negotiable. Returns TRUE only
  // when the prop was actually READY — a caller that files heat for the act
  // must not file it again for bouncing off the cooldown.
  CBZ.citySearchStreetProp = function (sp, opts) {
    if (!sp) return false;
    const t = (typeof CBZ.now === "number") ? CBZ.now : (Date.now ? Date.now() : 0);
    const ready = (sp._searchT || 0) <= t;
    if (opts) { sp._searchEmpty = opts.empty || null; sp._searchHit = opts.hit || null; }
    searchStreetProp(sp);
    return ready;
  };
  // ---- CHECK THE MAIL (mailbox street prop) — searchStreetProp's cousin, but
  // keyed to a LETTERBOX: mostly junk flavor, sometimes a cash envelope ($5–40),
  // and rarely a scrap of street intel naming a nearby shop/crew (flavor only —
  // a single feed line, no new system). Bounded ONCE PER MAILBOX PER DAY
  // (CBZ.paceDay, 150 real s) so a row of boxes isn't a faucet; falls back to once-per-
  // session when the day clock is absent. Reuses propRng() (the same city-RNG-
  // with-Math.random-fallback searchStreetProp uses). Flag: PROPS_WIRED_V1.
  const MAIL_JUNK = [
    "Bills, coupons, and a pizza flyer. The usual.",
    "A jury summons, addressed to someone who moved out.",
    "Somebody's tax refund check. Not yours, sadly.",
    "A postcard from nowhere: 'Wish you were here.'",
    "Nothing but takeout menus and debt collectors.",
  ];
  // nearest named shop / gang to a point, for the rare intel line (flavor only).
  function mailIntelLine(x, z) {
    let shop = null, sd = 130 * 130;
    const lots = (CBZ.city && CBZ.city.arena && CBZ.city.arena.lots) || [];
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      if (!l || !l.building || !l.building.shop) continue;
      const nm = l.building.name || (l.building.shop && l.building.shop.name);
      if (!nm) continue;
      const dx = l.cx - x, dz = l.cz - z, d = dx * dx + dz * dz;
      if (d < sd) { sd = d; shop = nm; }
    }
    let gang = null, gd = 170 * 170;
    for (const gg of (CBZ.cityGangs || [])) {
      if (!gg || !gg.center) continue;
      const dx = gg.center.x - x, dz = gg.center.z - z, d = dx * dx + dz * dz;
      if (d < gd) { gd = d; gang = gg.name; }
    }
    if (shop && (!gang || sd <= gd)) return "A misdelivered invoice · " + shop + " is sitting on a fat week. Worth a look.";
    if (gang) return "A threat note meant for a neighbor: the " + gang + " are collecting on this block.";
    return "A tip-off scrawled on a napkin, but the ink's too smeared to read.";
  }
  function checkMailbox(sp) {
    const day = (typeof CBZ.paceDay === "function") ? CBZ.paceDay() : -1;
    if (day >= 0) {
      if (sp._mailDay === day) { CBZ.city.note("Already cleared this box today.", 1.6); return; }
      sp._mailDay = day;
    } else {
      if (sp._mailChecked) { CBZ.city.note("Already cleared this box.", 1.6); return; }
      sp._mailChecked = true;
    }
    const r = propRng();
    if (r < 0.62) {                                  // mostly junk
      CBZ.city.note(MAIL_JUNK[(propRng() * MAIL_JUNK.length) | 0], 1.8);
      return;
    }
    if (r < 0.93) {                                  // a cash envelope
      const cash = 5 + ((propRng() * 36) | 0);       // $5–40
      CBZ.city.addCash(cash);
      if (CBZ.sfx) CBZ.sfx("coin");
      CBZ.city.note("A cash envelope in the mail. $" + cash + " inside.", 1.9);
      return;
    }
    // rare: a scrap of street intel (flavor feed line, no new system)
    CBZ.city.note(mailIntelLine(sp.x, sp.z), 2.4);
  }
  // THE REGISTER MINTER IS DEAD (till doctrine — shops.js's header law): a
  // stick-up moves money OUT OF THE DRAWER'S REAL BALANCE via CBZ.cityTill,
  // never a rolled constant. city/racket.js owns the full modern chain
  // (drawer take + owner memory + protector retaliation); the inline path
  // below is the degrade-safe fallback for a build without that file, and
  // even it routes through the till so this verb can never print again.
  function robRegister(v) {
    if (CBZ.cityPocketsBlocked?.(v)) return;
    const ped = v, lot = ped && ped.vendor;
    if (lot && CBZ.cityRacket && CBZ.cityRacket.rob) {
      CBZ.cityRacket.rob(lot, { armed: !!(CBZ.cityHasGun && CBZ.cityHasGun()) });
      return;
    }
    let take = ped.cash | 0;
    if (lot && CBZ.cityTill && CBZ.cityTill.take) {
      const r = CBZ.cityTill.take(lot, { point: "register", frac: 1, by: "player", rob: true });
      take += (r && r.taken) | 0;
    }
    ped.cash = 0; ped.robbed = true; ped.alarmed = 10;
    if (take > 0) { CBZ.city.addCash(take); CBZ.city.big("ROBBERY + $" + take); if (CBZ.sfx) CBZ.sfx("coin"); }
    else CBZ.city.note("The register is empty — this place was already bled.", 1.8);
    CBZ.city.addRespect(2);
    CBZ.cityAlarm(ped.pos.x, ped.pos.z, 26, 1.5, CBZ.city.playerActor);
    CBZ.cityCrime && CBZ.cityCrime(160, { x: ped.pos.x, z: ped.pos.z, type: "armed-robbery" });
  }

  // Where you stand with a set, FROM THE STREET, in the mouth of the member
  // you are talking to (CBZ.citySay): there is no menu to be pointed at.
  //   • Not yet courting this crew → start prospecting it (cityProspectGang).
  //   • Courting + this member is befriendable → do them a FAVOR, which raises
  //     their affinity AND your gang standing (cityDoFavor).
  //   • They have seen enough → Get jumped in / Do a hit are their own verbs.
  //   • Already patched in → he gives you the set's next job (cityCrewWork).
  function tellMe(p, line) { if (CBZ.citySay && p && !p.dead) { try { CBZ.citySay(p, line, "#ffffff", 2.8); } catch (e) {} } }
  function prospectOrWork(p) {
    const rec = gangRec(p && p.gang);
    // patched in: he tells you what the set needs done (city/careers.js)
    if (myMemb()) { if (CBZ.cityCrewWork) CBZ.cityCrewWork(p); else tellMe(p, "Put one of the other side down. That's how you move up."); return; }
    const courting = myProspectStanding() > 0 || (CBZ.cityProspectTask && CBZ.cityProspectTask());
    if (!courting) {
      if (rec && CBZ.cityProspectGang) CBZ.cityProspectGang(rec);
      return;
    }
    if (myProspectStanding() >= 1) { tellMe(p, "You're ready. Take the beating or do a job for us."); return; }
    if (CBZ.cityCanBefriend && CBZ.cityCanBefriend(p) && CBZ.cityDoFavor) { CBZ.cityDoFavor(p); return; }
    tellMe(p, "Be around. Do right by us. We'll see.");
  }

  // ---- police helpers -----------------------------------------------------
  // Surrender only exists when you're actually wanted (you can't give up to
  // nothing); an alibi only shows while the heat is still low enough that a
  // story is believable. With a clean record a cop is just a person to talk to.
  // hands up, in front of him: he comes and cuffs you (CBZ.arrest's take via
  // wanted.js; cooperative = the lighter collar). Your hands going up is the
  // whole of the feedback: no narration line.
  function copSurrender(c) {
    if (CBZ.playerChar) CBZ.playerChar.handsUp = true;
    g._citySurrender = true;
    if (c) { c.curTarget = CBZ.city.playerActor; c.sees = true; }
    CBZ.cityBust && CBZ.cityBust({ peaceful: true, cop: c || null });   // cooperative → lighter than a violent bust
  }
  function copAlibi(c) {
    const stars = g.wanted | 0;
    if (stars < 1) return;
    // believability falls as the heat climbs; selling it buys you down a level
    const chance = stars === 1 ? 0.6 : 0.32;
    if (Math.random() < chance) {
      CBZ.cityReduceWanted && CBZ.cityReduceWanted(2);
      if (c) { c.curTarget = null; c.sees = false; c.retarget = 2.5; c.arrestT = 0; }
      // (no big — the cop's own line carries it)
      if (CBZ.citySayTopic) CBZ.citySayTopic(c, "copOk", { force: true });
      CBZ.city && CBZ.city.addRespect(1);
    } else {
      if (CBZ.citySayTopic) CBZ.citySayTopic(c, "copNo", { force: true });
      CBZ.cityCrime && CBZ.cityCrime(40, { instant: true, law: true, x: c.pos.x, z: c.pos.z, type: "lying-to-police" });
      if (c) c.retarget = 0;        // lock straight onto you
    }
  }
  function copAssault(c) {
    CBZ.cityCrime && CBZ.cityCrime(70, { instant: true, law: true, x: c.pos.x, z: c.pos.z, type: "assault-officer" });
    attack(c);
  }

  // ---- CORPSE WARDROBE helpers (city/outfits.js) --------------------------
  // Loot is automatic (walk over it); the FIT is a choice — swap outfits with
  // the dead. WHY: a cop's uniform makes the law read you as one of theirs, a
  // crew's colors flip turf hostility, a tycoon's tuxedo is pure worn status.
  /* A BODY THAT STILL HAS SOMETHING ON IT: clothes to strip, money to loot,
     armor to unstrap. It was "a dressed body", so stripping a man first took
     him off the list with his wallet still in his pocket. */
  function bodyHasMore(p) {
    if (!p.char || !p.char.skinSlots) return false;
    if (!p._clothesTaken && CBZ.cityOutfitSwapWithCorpse) return true;
    if (p.deadLoot && !p.deadLoot.looted && (CBZ.cityLootBody || CBZ.cityLootCorpse)) return true;
    if (p._armorLoot && !p._armorTaken && CBZ.cityLootArmorFromCorpse) return true;
    return !!CBZ.theDead && CBZ.theDead.lies(p);                 // (he can still be picked up and taken away)
  }
  function nearestDressedBody(px, pz) {
    let best = null, bd = REACH;
    const scan = (list) => {
      if (!list) return;
      for (const p of list) {
        if (!p || !p.dead || p.culled || inClosedTrunk(p)) continue;
        if (!bodyHasMore(p)) continue;
        const d = dist(p, px, pz);
        if (d < bd) { bd = d; best = p; }
      }
    };
    scan(CBZ.cityPeds);
    scan(CBZ.cityCops);
    scan(CBZ.cityMedics);
    // the war's dead (city/army.js): a soldier's fatigues come off like anybody's
    const R = CBZ.army && CBZ.army.ready && CBZ.army.realm;
    if (R && R.corpseNear && CBZ.cityOutfitSwapWithCorpse) {
      const m = R.corpseNear(px, pz, bd);
      if (m && m.char.skinSlots) best = m;
    }
    return best;
  }
  // the WHY line for a fit, read off what it buys you on the street
  function bodyFitNote(fit) {
    if (!fit) return "Their clothes could fit you";
    if (fit.cop) return "A uniform, the law reads its own colors";
    if (fit.gang) return "Their colors, that set would read you as kin";
    if (fit.id === "tuxedo") return "A tuxedo, ropes open for cloth like this";
    return "A clean change of clothes";
  }

  // ---- THE CLUB (the velvet rope) -----------------------------------------
  // buildings.js stamps lot.building.club = { bouncerSpot, ropePost, door, ... }
  // on exactly one lot (CBZ.city.clubLot). At the rope we offer a "step to the
  // bouncer" verb that hands off to club.js's gate check — the bouncer reads
  // CBZ.cityPlayerDrip() vs CBZ.CITY.CLUB_DRIP to admit/reject you.
  function clubInfo() {
    const lot = CBZ.city && CBZ.city.clubLot;
    const c = lot && lot.building && lot.building.club;
    // club is the structured object (not just the boolean flag); needs a spot.
    if (c && typeof c === "object" && (c.bouncerSpot || c.ropePost)) return c;
    return null;
  }
  function clubSpot(c) { return (c && (c.bouncerSpot || c.ropePost)) || null; }
  // a touch wider than REACH so the queue lane / rope reads as one approachable zone.
  const CLUB_REACH = 4.6;
  // hand off to club.js's entry/gate function — try the agreed global first, then
  // sensible aliases. If club.js isn't loaded yet, describe the gate instead.
  function clubTryEnter() {
    const fn = CBZ.cityClubTryEnter || CBZ.cityClubApproach || CBZ.cityClubEnter || CBZ.cityClubGate;
    if (typeof fn === "function") fn();
  }
  function clubNote() {
    const drip = CBZ.cityPlayerDrip ? CBZ.cityPlayerDrip() : 0;
    const need = (CBZ.CITY && CBZ.CITY.CLUB_DRIP) || 30;
    return "Velvet rope · " + (drip >= need ? "your fit gets you in" : "not dressed for it yet");
  }

  // ---- GIG WORK (city/gigs.js · CBZ.cityGig) ------------------------------
  // The honest-money loop: accept (phone) → PICKUP → CARRY → DROP-OFF → paid.
  // gigs.js owns the state; interact.js owns the in-world VERBS that drive it.
  // EVERYTHING here is feature-detected — if CBZ.cityGig is absent, every gig
  // verb's canShow returns false and nothing surfaces (no breakage).
  function gig() { return CBZ.cityGig || null; }
  function gigActive() { const G = gig(); if (!G || typeof G.active !== "function") return null; try { return G.active() || null; } catch (e) { return null; } }
  function gigStageStr(a) { return a ? String(a.stage || a.phase || a.step || a.state || "").toLowerCase() : ""; }
  // call the FIRST available advance fn on CBZ.cityGig (the state machine's
  // "advance the loop one step" — pickup grabbed / fare aboard / dropped off).
  // We try several plausible names so we line up with gigs.js however it lands.
  function gigAdvance(arg) {
    const G = gig(); if (!G) return false;
    const fn = G.advance || G.step || G.interact || G.handoff || G.progress || G.action;
    if (typeof fn === "function") { try { fn.call(G, arg); return true; } catch (e) {} }
    return false;
  }
  // is the player at the gig's PICKUP spot right now? Prefer a gigs.js predicate;
  // else fall back to a distance check against an exposed pickup coordinate.
  function gigAtPickup() {
    const G = gig(), a = gigActive(); if (!G || !a) return false;
    if (typeof G.atPickup === "function") { try { return !!G.atPickup(); } catch (e) {} }
    const st = gigStageStr(a);
    if (st && st.indexOf("pickup") < 0 && st.indexOf("offered") < 0 && st.indexOf("hail") < 0) return false;
    const spot = a.pickup || a.from || a.origin || a.pickupSpot;
    if (!spot || a.hasCargo || a.carrying) return st.indexOf("pickup") >= 0 ? !!spot : false;
    return Math.hypot(CBZ.player.pos.x - num(spot.x), CBZ.player.pos.z - num(spot.z)) < REACH;
  }
  // is the player at the gig's DROP-OFF spot, with the cargo/fare in hand?
  function gigAtDropoff() {
    const G = gig(), a = gigActive(); if (!G || !a) return false;
    if (typeof G.atDropoff === "function") { try { return !!G.atDropoff(); } catch (e) {} }
    const st = gigStageStr(a);
    const carrying = a.hasCargo || a.carrying || st.indexOf("carry") >= 0 || st.indexOf("drop") >= 0 || st.indexOf("ride") >= 0;
    if (!carrying) return false;
    const spot = a.dropoff || a.to || a.dest || a.destination || a.dropSpot;
    if (!spot) return st.indexOf("drop") >= 0;
    return Math.hypot(CBZ.player.pos.x - num(spot.x), CBZ.player.pos.z - num(spot.z)) < REACH;
  }
  function num(n) { return (typeof n === "number" && isFinite(n)) ? n : 0; }
  // a kind-aware verb label for the pickup action.
  function gigPickupLabel(a) {
    const k = a ? String(a.kind || a.line || "") : "";
    if (k === "taxi" || k === "uber" || k === "rideshare") return "Pick up the fare";
    if (k === "smuggling" || k === "smuggle") return "Load the shipment";
    return "Grab the bag";
  }
  function gigDropLabel(a) {
    const k = a ? String(a.kind || a.line || "") : "";
    if (k === "taxi" || k === "uber" || k === "rideshare") return "Drop the fare off";
    if (k === "smuggling" || k === "smuggle") return "Hand over the shipment";
    return "Drop off the delivery";
  }
  // HAIL-A-CAB: while driving a taxi/empty car, a waiting fare nearby you can
  // pick up. gigs.js may auto-zone fares; this verb is the manual hand-off so a
  // player who pulls up to a flagged rider can stop and take them. We look for a
  // gigs.js-flagged waiting ped, else any nearby idle ped when a taxi gig wants one.
  function gigWaitingFare(px, pz) {
    const G = gig(); if (!G) return null;
    if (typeof G.waitingFare === "function") { try { return G.waitingFare(px, pz, REACH + 1.2) || null; } catch (e) {} }
    // fallback: a ped explicitly flagged as a fare by gigs.js
    let best = null, bd = REACH + 1.6;
    for (const p of (CBZ.cityPeds || [])) {
      if (p.dead || p.vendor) continue;
      if (!p._gigFare && !p.hailingCab) continue;
      const d = dist(p, px, pz);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function gigHailFare(p) {
    const G = gig(); if (!G) return;
    if (typeof G.pickupFare === "function") { try { G.pickupFare(p); return; } catch (e) {} }
    if (!gigAdvance(p)) {
      CBZ.city && CBZ.city.note && CBZ.city.note("They climb in.", 1.4);
    }
  }

  // ================== SOURCES: what can be targeted ==================
  // (the people, the police and the dead are the islands' too: city/peds.js
  // runs on the island in force, world/island_people.js stands them there)
  // Base prios mirror the old strict chain (vendor > club > stash > cop > ped >
  // corpse > car) but the registry's facing weighting can pull the thing you're
  // actually LOOKING AT ahead of a near-tied neighbor — that's the point.
  I.registerSource({
    id: "src-gunpoint", islands: true, kind: "ped:gunpoint", layers: ["ped:civ", "ped"], prio: 0, gunpoint: true, driving: false,
    find: function (px, pz, ctx, push) {
      if (!ctx.gunDrawn) return;
      // while you are holding a hostage / grabbed person, keep the card on THEM
      if (CBZ.cityPlayerHostage && CBZ.cityPlayerHostage()) return;
      const p = aimedPed(px, pz);
      if (p) push(p, dist(p, px, pz));
    },
  });
  I.registerSource({
    id: "src-vendor", islands: true, kind: "vendor", layers: ["ped:vendor", "ped"], prio: 12, driving: false,
    find: function (px, pz, ctx, push) { pushNear(CBZ.cityPeds, px, pz, (p) => p.vendor && !p.dead && !inClosedTrunk(p), push); },
  });
  I.registerSource({
    id: "src-cop", islands: true, kind: "cop", layers: ["ped:cop", "ped"], prio: 8, driving: false,
    find: function (px, pz, ctx, push) { pushNear(CBZ.cityCops, px, pz, (q) => !q.dead && !inClosedTrunk(q), push); },
  });
  I.registerSource({
    id: "src-ped", islands: true, kind: "ped", layers: ["ped:civ", "ped"], prio: 6, driving: false,
    find: function (px, pz, ctx, push) {
      pushNear(CBZ.cityPeds, px, pz, (q) => !q.vendor && !q.dead && !q.player && !inClosedTrunk(q), push);
      pushNear(CBZ.cityMedics, px, pz, (q) => !q.dead && !inClosedTrunk(q), push);
    },
  });
  // Human opponents have their own network actors. Never attach NPC
  // interactions or invent a second body for them.
  const nearbyPlayers = [];
  I.registerSource({
    id: "src-security-player", kind: "ped", layers: ["ped:security"], prio: 8, driving: false,
    find(px, pz, ctx, push) {
      if (!CBZ.net?.active || !CBZ.netRemoteTargets || !CBZ.cityOrders2?.hasSecurity?.()) return;
      nearbyPlayers.length = 0;
      CBZ.netRemoteTargets(nearbyPlayers);
      pushNear(nearbyPlayers, px, pz, p => p.group?.visible && !p.driving && !p.loading &&
        Math.abs(p.pos.y - ctx.pos.y) < 2.5, push);
      nearbyPlayers.length = 0;
    }
  });
  // Battle soldiers have a separate AI and inventory. Use their real
  // standing bodies for enlistment, without exposing civilian actions.
  I.registerSource({
    id:"src-army", kind:"ped", layers:["ped:army"], prio:6, driving:false,
    find(px,pz,ctx,push) {
      if (!CBZ.cityArmy?.length) return;
      const enlist = CBZ.CONFIG?.ARMY_ENLIST !== false && CBZ.cityArmyPost;
      const security = CBZ.cityOrders2?.hasSecurity?.();
      if (!enlist && !security) return;
      const post = p => enlist && p.force?.side?.nation && p.force.hostile !== "always" && !p.tgt;
      pushNear(CBZ.cityArmy, px, pz, p => p.armyUnit && !p.force?.gone && !p.vehicle && !p.inVeh &&
        p.group?.visible && (security || post(p)), (p,d) => {
        if (!security) return push(p,d);
        push(p,d,{ layers: post(p) ? ["ped:army","ped:security"] : ["ped:security"] });
      });
    }
  });
  I.register("ped:army", { id:"army-enlist", slot:"e", prio:43, forceYes:true,
    canShow:p=>!!postOf(p), label:p=>servicePost(p) ? "Report in" : "Enlist",
    onSelect:p=>{ if (postOf(p)) CBZ.cityArmyPost(p); } });
  I.register("ped:army", { id:"army-discharge", slot:"l", prio:40, forceYes:true, bad:true,
    canShow:p=>!!servicePost(p), label:"Quit", onSelect:p=>{ if (servicePost(p)) CBZ.factions.leave("army"); } });
  I.registerSource({
    id: "src-corpse", islands: true, kind: "corpse", layers: ["corpse"], prio: 4, driving: false,
    find: function (px, pz, ctx, push) {
      if ((g.cityOutfitChanging || 0) > 0) return;
      const b = nearestDressedBody(px, pz);
      if (b) push(b, dist(b, px, pz));
    },
  });
  I.registerSource({
    id: "src-car", thumb: "armed", rides: true, only: function (c) { return !(CBZ.carSeats && CBZ.carSeats.of(c)); }, kind: "vehicle", layers: ["vehicle"], prio: 3, driving: false,
    find: function (px, pz, ctx, push) { if (!CBZ.cityNearestCar) return; const c = CBZ.cityNearestCar(px, pz, REACH);
      if (c && !(CBZ.boatHelmFree && CBZ.CONFIG.BOAT_WALK!==false && CBZ.isMarineHull?.(c))) push(c, dist(c, px, pz)); },
  });
  // behind the wheel: the only target is the car you're IN (exit lives here now)
  I.registerSource({
    id: "src-mycar", kind: "vehicle:inside", layers: ["vehicle:inside"], prio: 50, driving: true,
    find: function (px, pz, ctx, push) { if (ctx.vehicle) push(ctx.vehicle, 0); },
  });
  // your own pockets — the no-target fallback (eat / do drugs surface here, so
  // the old bare-E and X keys are gone but nothing is hidden from the player)
  const POCKETS = { pockets: true };
  I.registerSource({
    id: "src-self", kind: "self", layers: ["self"], prio: -5, driving: false,
    // ONLY surface the pockets card when there's a real pocket action (food to
    // eat). It used to push unconditionally, so "Your pockets / Open the gig app"
    // sat on screen forever as its own dumb always-open panel. The gig app lives
    // in the phone now ([P] → Gig Work), so nothing is lost — the HUD just stays
    // clean when you've got nothing to do in your pockets.
    find: function (px, pz, ctx, push) { if (foodIn(ctx) && !(CBZ.cityPaper && CBZ.cityPaper.isUp())) push(POCKETS, 0); },      // (hands full of paper)
  });

  // ---- ZONES: interaction spots with no entity ----
  I.registerZone({
    id: "zone-club", thumb: true, near: 3, kind: "club", prio: 11, driving: false,
    find: function (px, pz) {
      const c = clubInfo(); if (!c) return null;
      const s = clubSpot(c); if (!s) return null;
      if (Math.hypot(px - s.x, pz - s.z) > CLUB_REACH) return null;
      // stable wrapper so hysteresis sees one identity (carries x,z for scoring)
      if (!c._izTarget) c._izTarget = { x: s.x, z: s.z, club: c };
      return c._izTarget;
    },
    options: [{ id: "club-enter", slot: "i", label: "Enter", onSelect: function () { clubTryEnter(); } }],
  });
  I.registerZone({
    id: "zone-stash", thumb: "armed", near: 2.4, kind: "stash", prio: 10, driving: false,
    // only a stash with NO count table: a fitted hideout's stash is the count
    // table itself and is taken there (zone-interior-loot "Take the count");
    // cityNearestStash skips those, so one table never carries two verbs
    find: function (px, pz) { return CBZ.cityNearestStash ? CBZ.cityNearestStash(px, pz, REACH) : null; },
    // the hand goes into their duffel (systems/verbs_pickup.js); robbed on the grab frame
    options: [{ id: "stash-rob", slot: "i", bad: true, label: "Rob", onSelect: function (lot) {
      const st = lot && lot.building && lot.building.stash, V = CBZ.verbs, P = CBZ.player;
      if (!st || st.looted || !V || !V.pickup || !P || !P.pos) { CBZ.cityRobStash(lot); return; }
      V.pickup(P, { x: st.x, y: (P.pos.y || 0) + 0.3, z: st.z, kind: "bag" }, { key: st, pose: "grip", onTaken: function () { CBZ.cityRobStash(lot); } });
    } }],
  });
  // NO-DECOY FIX: street furniture used to be pure decoration (or gunfire-only —
  // see props.js's shootables). Trash cans and news boxes are exactly the kind
  // of prop a street would let you rummage through — a low-prio, low-reward
  // "Check it" that occasionally pays a few bucks. One zone registration covers
  // BOTH prop types city-wide (cityNearestStreetProp filters by type), not a
  // per-instance option — the category-wide ask from the task.
  I.registerZone({
    id: "zone-streetprop", thumb: "last", near: 1.6, kind: "streetprop", prio: 2, driving: false,
    find: function (px, pz) { return CBZ.cityNearestStreetProp ? CBZ.cityNearestStreetProp(px, pz, REACH, ["bin", "newsbox"]) : null; },
    options: [{
      id: "streetprop-search", slot: "i",
      label: function (sp) { return "Search"; },
      onSelect: function (sp) { searchStreetProp(sp); },
    }],
  });
  // PROPS_WIRED_V1: MAILBOXES get "[E] Check the mail" — searchStreetProp's
  // cousin (junk / cash envelope / rare intel), bounded once-per-box-per-day. Its
  // OWN zone (slot "e", distinct from the [I] bin/newsbox rummage) so a letterbox
  // reads as a deliberate check, not trash-picking. find() returns null when the
  // flag is off, so the card never surfaces (one-line revert).
  I.registerZone({
    id: "zone-mailbox", thumb: "last", near: 1.6, kind: "mailbox", prio: 3, driving: false,
    find: function (px, pz) {
      if (!CBZ.CONFIG.PROPS_WIRED_V1) return null;
      return CBZ.cityNearestStreetProp ? CBZ.cityNearestStreetProp(px, pz, REACH, ["mailbox"]) : null;
    },
    options: [{ id: "mailbox-check", slot: "e", label: "Check", onSelect: function (sp) { checkMailbox(sp); } }],
  });

  /* INTERIOR_LOOT_V1 — THE INDOOR VERB, and until now there wasn't one.
     Audit finding that produced this zone: every interior program in
     city/interior_programs.js (up to 96 desk stations a floor, rack rows,
     footlockers, weapons lockers, a boss's drinks cabinet and floor safe)
     had ZERO entries in this registry. The complete indoor vocabulary of the
     game was sit / sleep / read a poster — you could not open a single drawer
     inside any building in the city. That, not the furnishing, is why
     interiors read as pointless.

     ONE zone covers every container city-wide, exactly like zone-streetprop
     covers every bin and news box: interior_programs.js owns the registry, the
     payouts, the witnesses and the safe's timed hold; this file owns only the
     VERB. The label is per-container ("Search the desk" / "Force the weapons
     locker" / "Crack the floor safe") so the card tells you which rung of the
     ladder you are standing on before you press anything.

     COST: interiorLootAt is coordinate-bucketed, so out on the street this is
     four failed Map lookups at the panel's 12 Hz — it can never turn the
     39-order detection pass into a hotspot no matter how many towers exist.
     It also takes ctx.pos.y, because a desk on the floor above you is at zero
     plan distance and must never be offered.

     Slot "e": it is the primary (and only) verb on the thing you are standing
     at. `bad: true` is honest — this is theft, and the panel's own colouring
     should say so before you take a boss's safe apart. */
  I.registerZone({
    id: "zone-interior-loot", thumb: "last armed", near: 1.8, kind: "interiorloot", prio: 7, driving: false,
    find: function (px, pz, ctx) {
      if (!CBZ.interiorLootAt) return null;
      // while the safe's timed hold owns you there is no verb — you are
      // already committed (the same rule zone-seat applies during a body arc).
      if (CBZ.interiorLootBusy && CBZ.interiorLootBusy()) return null;
      const r = CBZ.interiorLootAt(px, pz, REACH, ctx.pos.y);
      if (r && r.kind === "closet" && !r._iopts && CBZ.hiding) r._iopts = [CBZ.hiding.option];      // (what one goes through one can also stand in)
      return r;
    },
    options: [{
      id: "interior-loot-search", slot: "e", bad: true,
      label: function (rec) { return (CBZ.interiorLootLabel && CBZ.interiorLootLabel(rec)) || "Search"; },
      onSelect: function (rec) { if (CBZ.interiorLootTake) CBZ.interiorLootTake(rec); },
    }],
  });

  // ---- PROPS WITH PURPOSE (city/propuse.js): every chair/bench/couch is a
  // SEAT, every bed SLEEPS, wanted posters READ. All feature-detected — when
  // propuse.js is absent or CBZ.CONFIG.PROPS_PURPOSE=false the registries stay
  // empty and these zones never surface.
  I.registerZone({
    id: "zone-seat", islands: true, kind: "seat", prio: 6, driving: false, thumb: "last", near: 1.6,
    // BODY ARCS: while a sit/stand/lie transition owns the body there is no
    // verb — you're already committed. (CBZ.propArcActive, degrade-safe.)
    find: function (px, pz, ctx) {
      if (CBZ.propArcActive && CBZ.propArcActive(CBZ.player)) return null;
      // SITTING, the next chair is not a verb: you stand first (F). The guest
      // chairs across the President's desk used to out-shout the phone and
      // the folders in front of him from his own chair.
      if (CBZ.player && (CBZ.player._propSeat || CBZ.player._propBed)) return null;
      return CBZ.propNearestSeat ? CBZ.propNearestSeat(px, pz, REACH, ctx.pos.y) : null;
    },
    options: [{ id: "seat-sit", slot: "e", label: "Sit down", onSelect: function (seat) { CBZ.propSit(CBZ.player, seat); } }],
  });
  I.registerZone({
    id: "zone-bed", islands: true, kind: "bed", prio: 6, driving: false, thumb: true, near: 1.9,
    find: function (px, pz, ctx) {
      if (CBZ.propArcActive && CBZ.propArcActive(CBZ.player)) return null;
      const Pz = CBZ.presidency; if (Pz && Pz.former && Pz.former() && Pz.inHouse && Pz.inHouse(px, pz)) return null;        // (the bed in the Mansion is the next President's)
      return CBZ.propNearestBed ? CBZ.propNearestBed(px, pz, REACH, ctx.pos.y) : null;
    },
    options: [{
      id: "bed-sleep", slot: "e",
      label: function (b) { return "Sleep"; },
      onSelect: function (bed) { CBZ.propSleep(CBZ.player, bed); },
    }],
  });
  I.registerZone({
    id: "zone-wanted-poster", thumb: "last", near: 2.6, kind: "wantedposter", prio: 5, driving: false,
    find: function (px, pz, ctx) {
      const p = CBZ.propNearestWantedPoster ? CBZ.propNearestWantedPoster(px, pz, REACH + 1.2) : null;
      if (!p) return null;
      if (Math.abs((p.y || 0) - ctx.pos.y) > 12) return null;   // a rooftop board isn't readable from its own roof only — big boards read from the street below
      return p;
    },
    options: [{
      id: "wanted-read", slot: "i",
      label: "Read",
      onSelect: function (poster) { if (CBZ.bountyFromPoster) CBZ.bountyFromPoster(poster); },
    }],
  });
  /* BANK_VAULT_V1 / CASH_BAGS_V1 — THE THREE VERBS PHYSICAL MONEY NEEDS.

     OWNER (2026-08-02): "bags that the player can pick up and throw
     (interaction options)… only npcs or physical bombs can open them… this is
     interaction/animation options and physical assets."

     city/bank.js owns the strongroom, its door and its consequences;
     city/inventory.js owns the bag registry and the carry. This file owns only
     the VERBS, exactly as zone-interior-loot owns the search verb and
     interior_programs.js owns everything behind it.

     THE VAULT CARD IS DELIBERATELY HONEST WHEN IT REFUSES, because a door
     that silently offers nothing is a wall and a door that tells you what it
     wants is a gradient (doctrine LAW 1). But honesty is not a paragraph on a
     button: the row is the verb ("Open the vault" / "Try the vault") and what
     the door WANTS is a fact about the door, printed on the card's subtitle by
     the describe() below. Press a door that refuses and the full line still
     lands in the note channel.
     The bomb route needs no verb at all: you plant C4 on it like any wall. */
  I.registerZone({
    id: "zone-vault-door", thumb: "armed", near: 3, kind: "vaultdoor", prio: 9, driving: false,
    find: function (px, pz, ctx) {
      if (!CBZ.cityVaultAt) return null;
      return CBZ.cityVaultAt(px, pz, REACH, ctx.pos.y);
    },
    options: [{
      id: "vault-open", slot: "e", bad: true,
      label: function (v) { return (CBZ.cityVaultLabel && CBZ.cityVaultLabel(v)) || "Open"; },
      onSelect: function (v) { if (CBZ.cityVaultTry) CBZ.cityVaultTry(v); },
    }],
  });
  I.describe("vaultdoor", function (v) {
    const st = (CBZ.cityVaultState && v.lot) ? CBZ.cityVaultState(v.lot) : null;
    const nm = v.tier === "reserve" ? "The cash centre" : v.tier === "count" ? "The count room" : "The vault";
    // WHAT IS BEHIND IT IS THE WHOLE MOTIVATION, so the card says the number.
    const holds = st ? st.holds : 0;
    return { label: nm, note: (holds > 0 ? "$" + Math.round(holds).toLocaleString() + " behind it · " : "") +
      (st ? "steel at " + Math.round(st.hp / st.hp0 * 100) + "%" : "sealed steel") };
  });

  // the teller window itself — the bottom rung of the bank's ladder, and the
  // one you can reach without a single charge of C4.
  I.registerZone({
    id: "zone-bank-drawer", thumb: "armed", near: 2.2, kind: "bankdrawer", prio: 7, driving: false,
    find: function (px, pz, ctx) {
      return CBZ.cityBankDrawerReach ? CBZ.cityBankDrawerReach(px, pz, REACH, ctx.pos.y) : null;
    },
    options: [{
      id: "bank-drawer-take", slot: "e", bad: true,
      label: function (dr) { return CBZ.cityBankDrawerLabel(dr); },
      onSelect: function (dr) { if (CBZ.cityBankDrawerTake) CBZ.cityBankDrawerTake(dr); },
    }],
  });
  I.describe("bankdrawer", function () { return { label: "Teller window", note: "the working float" }; });

  // a pocketful out of a bag, to spend (inventory.js bagSkim)
  const stackLabel = function (b) {
    const n = Math.min(b.amount | 0, CBZ.cashBags.STACK || 20000);
    return (n >= (b.amount | 0) ? "Take the last " : "Take ") + "$" + n.toLocaleString();
  };
  // Every loose cash bag in reach is its own fixture candidate (not just the
  // single nearest bag), so staring straight at a vault duffel 1.9 m ahead is
  // never shadowed by another bag 1.5 m behind your heels, and fixture:true
  // lets looking straight at a bag beat a distant gunpoint target.
  I.registerFixtures({
    id: "zone-cashbag", thumb: "armed", near: 2.2, kind: "cashbag", prio: 12, driving: false,
    list: function (ctx, px, pz) {
      if (!CBZ.cashBags || !CBZ.cashBags.list) return null;
      if (CBZ.cashBags.full()) return null;
      const all = CBZ.cashBags.list();
      if (!all || !all.length) return null;
      const py = ctx && ctx.pos ? ctx.pos.y : null;
      const r = REACH + 0.35, r2 = r * r;
      const out = [];
      for (let i = 0; i < all.length; i++) {
        const b = all[i];
        if (!b || b.carried || b.air || b.dead || b.car) continue;   // (b.car: in a vehicle, zone-cashbag-car)
        if (py != null && Math.abs((b.y || 0) - py) > 2.4) continue;
        const dx = b.x - px, dz = b.z - pz;
        if (dx * dx + dz * dz <= r2) out.push(b);
      }
      return out.length ? out : null;
    },
    reach: function () { return REACH + 0.35; },
    dot: function (b) {
      const P = CBZ.player && CBZ.player.pos;
      if (P && Math.hypot(b.x - P.x, b.z - P.z) <= 1.55) return -1;
      return 0.2;
    },
    verbs: [{
      id: "cashbag-lift", slot: "e", prio: 12,
      label: function (b) { return (b.make === "backpack" && !CBZ.cashBags.worn() ? "Put on" : "Pick up") + (b.amount > 0 ? " $" + (b.amount | 0).toLocaleString() : ""); },
      onSelect: function (b) { CBZ.cashBags.pickup(b); },
    }, ...gunsOut("i", "j"), {
      // a pocketful out of it, to spend (inventory.js bagSkim) — on hold E + Q wheel
      id: "cashbag-skim", slot: "e", hold: true, prio: 10, canShow: function (b) { return b.amount > 0; },
      label: stackLabel,
      onSelect: function (b) { CBZ.cashBags.skim(b); },
    }],
  });
  I.describe("cashbag", function (b) {
    const sack = b && b.style === "sack";
    if (b && (b.make || b.arms || !(b.amount > 0))) return { label: b.arms && !b.make && !(b.amount > 0) ? "Bag of guns" : CBZ.cashBags.makeOf(b).name, note: inBag(b) };
    return { label: b.dyed ? (sack ? "Stained bank sack" : "Stained money bag") : (sack ? "Bank sack" : "Money bag"),
             note: "$" + (b.amount | 0).toLocaleString() + (b.dyed ? " · dye-stained, worth less" : " · heavy") };
  });

  /* A DUFFEL RIDING IN A VEHICLE — in a boot (lid up: cartrunk.js's [E] pin
     opens it), in a pickup's bed, on a seat, in the back of a van. You reach
     in and lift it out onto your shoulder, or take a pocketful from it. */
  I.registerZone({
    id: "zone-cashbag-car", thumb: "armed", kind: "cashbagcar", prio: 9, driving: false, islands: true,
    find: function (px, pz, ctx) {
      if (!CBZ.cashBags || !CBZ.cashBags.inVehicleNearest) return null;
      if (CBZ.cashBags.full()) return null;
      return CBZ.cashBags.inVehicleNearest(px, pz, 2.6, ctx.pos.y);
    },
    options: [{
      id: "cashbag-car-out", slot: "k",
      label: function (b) { return b.amount > 0 ? "Take out $" + (b.amount | 0).toLocaleString() : b.arms ? "Take out guns" : "Take out"; },
      onSelect: function (b) { CBZ.cashBags.pickup(b); },
    }, {
      id: "cashbag-car-skim", slot: "e", hold: true, prio: 10,
      label: stackLabel,
      onSelect: function (b) { CBZ.cashBags.skim(b); },
    }],
  });
  I.describe("cashbagcar", function (b) {
    if (b.arms && !(b.amount > 0)) return { label: "Guns " + CBZ.cashBags.placeName(b), note: inBag(b) };
    const all = b.car ? CBZ.cashBags.inVehicle(b.car) : [b];
    let v = 0; for (let i = 0; i < all.length; i++) v += all[i].amount | 0;
    const nm = (b.car && b.car.model && b.car.model.name) || "car";
    return { label: "Money " + CBZ.cashBags.placeName(b),
             note: all.length + (all.length === 1 ? " bag · $" : " bags · $") + v.toLocaleString() + " in the " + nm };
  });

  // THE BAG ON YOUR SHOULDER rides a zero-distance held source, the same shape
  // the "stand up" verb uses, so it always owns the panel while you are hauling.
  I.registerSource({
    id: "src-cashbagheld", thumb: "foot armed", look: false, after: 2.5, kind: "cashbagheld", layers: ["cashbagheld"], prio: 41, driving: false, held: true, islands: true,
    find: function (px, pz, ctx, push) {
      const b = CBZ.cashBags && CBZ.cashBags.carried();
      if (b) push(b, 0, { held: true });
    },
  });
  I.register("cashbagheld", {
    id: "cashbag-down", slot: "e", prio: 100,
    label: "Put down", onSelect: function () { CBZ.cashBags.drop(); },
  });
  I.register("cashbagheld", {
    id: "cashbag-throw", slot: "i", prio: 100,
    // a two-handed heave — over a fence, into a boot, down to somebody below.
    label: "Throw", onSelect: function () { CBZ.cashBags.throw(); },
  });
  I.register("cashbagheld", {
    id: "cashbag-held-skim", slot: "e", hold: true, prio: 100, canShow: function (b) { return b.amount > 0; },
    label: function (b) { return stackLabel(b); },
    onSelect: function (b) { CBZ.cashBags.skim(b); },
  });
  // WHAT IS IN IT, in words; and the guns in it: one into your own hands, or one each to your people round it
  function inBag(b) { if (b.make === "football") return b.void ? "Codes changed" : ""; const n = b.arms ? b.arms.length : 0, L = []; if (b.amount > 0) L.push("$" + (b.amount | 0).toLocaleString()); if (n) L.push(n === 1 ? b.arms[0].n : n + " guns"); return L.join(" · ") || "Empty"; }
  function gunsOut(one, all) {
    return [{
      id: "cashbag-gun", slot: one, prio: 9, label: function (b) { return "Take " + b.arms[0].n; }, canShow: function (b) { return !!(b.arms && b.arms.length); },
      onSelect: function (b) { const n = b.arms[0].n, C = CBZ.cashBags, got = function () { const a = C.armTake(b, n); if (a) C.armYours(a); }; if (!b.open) C.open(b, true); if (CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(CBZ.player, { x: b.x, y: b.y + 0.24, z: b.z, kind: "gun" }, { pose: "grip", keep: true, key: b, onTaken: got }); else got(); },
    }, {
      id: "cashbag-arm", slot: all, prio: 8, label: "Arm my people", canShow: function (b) { return !!(b.arms && b.arms.length && CBZ.crewBags && CBZ.crewBags.wants && CBZ.crewBags.wants(b)); }, onSelect: function (b) { CBZ.crewBags.arm(b); },
    }];
  }
  // THE PACK ON YOUR BACK asks for nothing: you can take it off when there is nothing else before you.
  I.registerSource({
    id: "src-packworn", thumb: "foot", look: false, after: 2.5, kind: "packworn", layers: ["packworn"], prio: -5, driving: false, held: true, islands: true,
    find: function (px, pz, ctx, push) { const B = CBZ.cashBags, b = B && B.worn && B.worn(); if (b && B.holds(b) && !B.carried()) push(b, 0, { held: true }); },
  });
  I.register("packworn", { id: "pack-off", slot: "e", prio: 1, label: "Take off", onSelect: function () { CBZ.cashBags.drop(); } });
  I.register("packworn", { id: "pack-skim", slot: "e", hold: true, prio: 1, label: function (b) { return stackLabel(b); }, onSelect: function (b) { CBZ.cashBags.skim(b); } });
  I.describe("packworn", function (b) { return { label: "Backpack", note: inBag(b) }; });
  /* THE BACK OF THE TRUCK. Owner: "you bring a van and open the back of it …
     and put the money in it … and drive to your warehouse."

     It has to live on the SHOULDER layer. That layer is a zero-distance source
     at prio 41, so the moment a duffel is on your back it owns the whole panel
     — which means the van's own "Lower the tailgate" verb (prio 6) is
     unreachable exactly when you need it. One adaptive row fixes both halves:
     ramp up: let it down; ramp down: the bag is slung in and strapped to the
     deck by city/vehicle_hold.js, the same latch that chains a tank down. */
  function holdAtHand() {
    if (!CBZ.vehicleHoldNear) return null;
    const P = CBZ.player; if (!P || !P.pos) return null;
    return CBZ.vehicleHoldNear(P.pos.x, P.pos.y, P.pos.z, 5.0);
  }
  /* …AND EVERY OTHER VEHICLE. A walk-in hold (the van's bay, the semi's
     trailer) is answered first, exactly as before; anything else with room —
     a boot, a pickup's bed, an SUV's tailgate floor, a seat — is
     city/inventory.js's loadSpotNear. One frame-cached answer so the label,
     the gate and the press can never disagree about which vehicle. */
  let _ltT = -1, _lt = null;
  function loadTarget() {
    const now = g.elapsed || 0;
    if (now === _ltT) return _lt;
    _ltT = now; _lt = null;
    const h = holdAtHand();
    if (h) { _lt = { hold: h }; return _lt; }
    const P = CBZ.player;
    const CB = CBZ.cashBags;
    if (P && P.pos && CB && CB.loadSpotNear) {
      const s = CB.loadSpotNear(P.pos.x, P.pos.z, P.pos.y);
      if (s) _lt = s;
    }
    return _lt;
  }
  function trunkWord(car) {
    const C = CBZ.cashBags.cargoOf(car);
    const k = C && C.trunk ? C.trunk.kind : "boot";
    return k === "bed" ? "bed" : k === "gate" ? "tailgate" : "boot";
  }
  function cargoFull(t) {
    const C = CBZ.cashBags.cargoOf(t.car);
    const sp = C && (t.where === "trunk" ? C.trunk : C.cab);
    return !sp || CBZ.cashBags.inVehicle(t.car, t.where).length >= sp.slots.length;
  }
  // AT A VEHICLE, LOADING IS THE BAG'S [E]. A thing's card keys only its best
  // option (interactions.js resolveRows: everything else is in the Q wheel),
  // and this row used to sit at Put down's prio, so standing at an open
  // tailgate the card still said "[E] Put down" and the load hid in the wheel.
  // Shown only while it can do something: a full truck gives E back to Put down.
  I.register("cashbagheld", {
    id: "cashbag-load", slot: "k", prio: 120,
    canShow: function () {
      const t = loadTarget();
      if (!t) return false;
      return t.hold ? true : !cargoFull(t);
    },
    label: function () {
      const t = loadTarget();
      if (!t) return "";
      // the hold is under the label; the button is what your hands do to it
      if (t.hold) return t.hold.open ? "Load" : "Open";
      if (cargoFull(t)) return "Full";
      if (t.where === "trunk") { const w = trunkWord(t.car); return w === "bed" ? "Load bed" : w === "tailgate" ? "Load back" : "Load trunk"; }
      const C = CBZ.cashBags.cargoOf(t.car);
      return C && C.cab.kind === "back" ? "Load back" : "Put on seat";
    },
    enabled: function () {
      const t = loadTarget();
      if (!t) return false;
      if (t.hold) { const H = t.hold._hold; return !!H && H.phase !== "opening" && H.phase !== "closing"; }
      return !cargoFull(t);
    },
    onSelect: function () {
      const t = loadTarget(); if (!t) return;
      _ltT = -1;
      if (t.hold) { if (!t.hold.open) t.hold.openRamp(); else CBZ.cashBags.sling(t.hold); return; }
      const r = CBZ.cashBags.load(t.car, t.where);
      if (r === "body") {
        CBZ.city.note("There's somebody in there already.", 1.8);
      } else if (r === "full") {
        CBZ.city.note("No room for another one.", 1.6);
      }
    },
  });
  I.describe("cashbagheld", function (b) {
    const plain = !b.make && b.amount > 0;
    return { label: plain ? b.style === "sack" ? "Bank sack" : "Money bag" : b.arms && !b.make && !(b.amount > 0) ? "Bag of guns" : CBZ.cashBags.makeOf(b).name, note: inBag(b) };
  });

  /* ==================================================================
     THE MONEY YOU OWN A PLACE FOR — city/cashstore.js's verbs.

     Three registrations, and between them they are the whole back half of
     the cash-bag loop: put the duffel on your shoulder somewhere that is
     YOURS, unload a whole load at the dock, and take it back out again.
     Every gate is feature-detected on CBZ.cashStore, so a build without
     that file (or with CASH_STORE_V1 off) shows none of them and the
     existing bag verbs are byte-identical.

     The first one rides the SHOULDER layer that already exists rather
     than a new source: the panel is already yours while you are hauling,
     and "where can this go" is a property of the place you are standing
     in, which is exactly what a canShow gate is for.
     ================================================================== */
  I.register("cashbagheld", {
    // at a place you own this IS the obvious verb, so it outranks Put down
    // for the card's one key (a thing's card keys only its best option on
    // [E]; the rest are the Q wheel's — interactions.js resolveRows)
    id: "cashbag-stow", slot: "j", prio: 115,
    canShow: function () { return !!(CBZ.cashStore && CBZ.cashStore.stowLabel && CBZ.cashStore.stowLabel()); },
    label: function () { return CBZ.cashStore.stowLabel(); },
    onSelect: function () { CBZ.cashStore.stow(); },
  });

  // THE STASH ITSELF — a zone at the racks (or at a floor safe in a house
  // you bought), so the pile you built is a thing you walk up to.
  I.registerZone({
    id: "zone-cashstash", thumb: true, near: 3, kind: "cashstash", prio: 9, driving: false,
    find: function (px, pz) {
      /* YOUR OWN STRONGROOM is a cash stash like the racks and the floor safe,
         so it rides the SAME zone rather than a fourth one. city/propertyvault
         .js answers "am I standing behind my own steel"; everything below is
         unchanged. */
      const PV = CBZ.cityPropVault;
      if (PV && PV.at) {
        const v = PV.at(px, pz);
        if (v) { const st = PV.site(v.propId); return { vault: v, x: st ? st.x : px, z: st ? st.z : pz }; }
      }
      const CS = CBZ.cashStore;
      if (!CS) return null;
      if (CS.owned() && CS.inside(px, pz)) {
        const W = CS.warehouse();
        return { rack: true, x: W ? W.origin.x : px, z: W ? W.origin.z : pz };
      }
      // (the floor safe in a house you own is city/realestate.js's: cash in
      // and out by hand, and these same bags, on one card)
      return null;
    },
    options: [
      { id: "cashstash-pull", slot: "e",
        label: function (t) {
          const s = stashOf(t);
          return "Take";
        },
        canShow: function (t) { return stashOf(t).bags > 0; },
        onSelect: function (t) {
          if (t.vault) CBZ.cityPropVault.pull(t.vault.propId);
          else if (t.home) CBZ.cashStore.homePull(t.home);
          else CBZ.cashStore.pullBag();
        },
      },
      { id: "cashstash-wire", slot: "i",
        label: function (t) {
          const s = stashOf(t);
          const net = s.value - Math.round(s.stained * CBZ.cashStore.STAINED_FEE);
          return "Wire $" + net.toLocaleString("en-US");
        },
        canShow: function (t) { return stashOf(t).value > 0; },
        onSelect: function (t) {
          if (t.vault) CBZ.cityPropVault.bank(t.vault.propId);
          else if (t.home) CBZ.cashStore.homeBank(t.home);
          else CBZ.cashStore.bankIt();
        },
      },
    ],
  });
  // ONE reader for the three places a duffel can live, so a label and the verb
  // under it can never disagree about how many bags are on the shelf.
  function stashOf(t) {
    if (t && t.vault) return CBZ.cityPropVault.stored(t.vault.propId);
    if (t && t.home) return CBZ.cashStore.homeStored(t.home.id);
    return CBZ.cashStore.stored();
  }
  I.describe("cashstash", function (t) {
    const CS = CBZ.cashStore;
    const s = stashOf(t);
    const owed = CS.crewDebt();
    const vaultName = t.vault ? (CBZ.cityPropVault.tierOf(t.vault.rec).name + " · yours") : null;
    return {
      label: vaultName || (t.home ? (t.home.name + " · floor safe") : "Freeport racks"),
      note: s.bags + "/" + s.cap + " bags · $" + s.value.toLocaleString("en-US")
        + (s.stained ? " · $" + s.stained.toLocaleString("en-US") + " stained" : "")
        + (owed && !t.home && !t.vault ? " · crew owed $" + owed.toLocaleString("en-US") : ""),
    };
  });

  // THE DOCK — the bulk verb, and the buying of it, at the yard's own sign, while the place is not yours.
  I.registerZone({
    id: "zone-freeport", thumb: true, near: 3.4, kind: "freeport", prio: 8, driving: false,
    find: function (px, pz) {
      const CS = CBZ.cashStore;
      if (!CS || !CS.warehouse()) return null;
      const W = CS.warehouse();
      if (!CS.owned() && CS.atSale(px, pz)) return { sale: true, x: W.board.x, z: W.board.z };
      if (CS.owned() && CS.atDock(px, pz)) return { dock: true, x: W.dock.x, z: W.dock.z };
      return null;
    },
    options: [
      { id: "freeport-unload", slot: "e",
        canShow: function (t) { return !!t.dock; },
        label: "Unload",
        onSelect: function () { CBZ.cashStore.unloadHere(); },
      },
      { id: "freeport-close", slot: "e",
        canShow: function (t) { return !!t.sale; },
        label: function () { return "Buy $" + CBZ.cashStore.remaining().toLocaleString("en-US"); },
        onSelect: function () { CBZ.cashStore.buy(); },
      },
    ],
  });
  I.describe("freeport", function (t) {
    const CS = CBZ.cashStore;
    if (t.sale) {
      return { label: "Freeport Compound",
               note: "$" + CS.remaining().toLocaleString("en-US") + " to close, duffels taken" };
    }
    const s = CS.stored();
    return { label: "Freeport loading dock", note: "Racks " + s.bags + "/" + s.cap + " · back a load up and unload it" };
  });

  /* ==================================================================
     UNLOAD THE TRUCK WHERE YOU ARE STANDING — one option on the
     `vehhold` layer city/vehicle_hold.js already registers.

     OWNER: "put the money in it... and drive to your warehouse." The
     drive-to-the-warehouse half already worked: cashstore.js's
     unloadHere() has been hold-aware since it shipped (it releases any
     duffel strapped within a truck's length of the dock), and
     zone-freeport above offers it. What it offered it from was the DOCK
     PAD — so having backed a trailer up to the shed and walked round to
     open the back, you had to walk away from the open trailer to a
     patch of concrete to unload it.

     This is that same verb, on the panel that is already up while you
     stand at the tailgate. It is a CONVENIENCE and never a capability:
     it calls the identical function, which does its own ownership,
     position and shelf-space checks, and every bag it moves is one you
     could have carried in by hand. No hold in the build, no cashstore in
     the build, or a truck parked anywhere but the dock — the option
     simply is not there, and the two shipped verbs are byte-identical.
     ================================================================== */
  function holdBagCount(h) {
    const CBg = CBZ.cashBags;
    if (!CBg || !CBg.list || !h || !h._hold) return 0;
    let n = 0;
    let list = null;
    try { list = CBg.list(); } catch (e) { return 0; }
    for (let i = 0; list && i < list.length; i++) {
      const b = list[i];
      if (b && b._heldBy === h._hold) n++;
    }
    return n;
  }
  if (I.register) {
    I.register("vehhold", {
      id: "vehhold-unload", slot: "i", prio: 100,
      canShow: function (h) {
        const CS = CBZ.cashStore;
        if (!CS || !CS.owned || !CS.atDock || !CS.owned()) return false;
        const P = CBZ.player; if (!P || !P.pos) return false;
        if (!CS.atDock(P.pos.x, P.pos.z) && !(CS.inside && CS.inside(P.pos.x, P.pos.z))) return false;
        return holdBagCount(h) > 0;
      },
      label: function (h) {
        const n = holdBagCount(h);
        return "Unload " + n;
      },
      onSelect: function () { if (CBZ.cashStore && CBZ.cashStore.unloadHere) CBZ.cashStore.unloadHere(); },
    });
  }

  // SEATED / ASLEEP: no card and no row. Standing up (and getting out of a
  // bed) is systems/seat_exit.js's: the verb pinned on the chair on a
  // keyboard, the one EXIT button on touch. The zero-distance "propself"
  // source that used to live here fed a card that was never shown
  // (CITY_SEAT_SILENT), so on a desktop nothing ever told you the key.

  // ================== DESCRIBERS: the card header per kind ==================
  // A PERSON (a ped, a cop, a keeper, a man at gunpoint) is titled by
  // city/roles.js: "General Brandt", "Officer Ruiz", "Pawnbroker", "Security".
  I.describe("corpse", function (b) { const fit = CBZ.cityOutfitOf ? CBZ.cityOutfitOf(b) : null; return { label: "" + (b.name || "A body"), note: bodyFitNote(fit) }; });
  I.describe("vehicle", function (car) {
    const cond = CBZ.cityVehicleCondition ? CBZ.cityVehicleCondition(car) : null;
    const why = car.owned ? "Your ride" : car.npcDriver ? "Someone's at the wheel" : "Boost it · chop shop pays by condition";
    return { label: "" + (car.model ? car.model.name : "Car"), note: (cond ? cond.label + " · " : "") + why };
  });
  I.describe("vehicle:inside", function (car) {
    const cond = CBZ.cityVehicleCondition ? CBZ.cityVehicleCondition(car) : null;
    return { label: "" + (car.model ? car.model.name : "Car"), note: "Behind the wheel" + (cond ? " · " + cond.label : "") };
  });
  I.describe("club", function (t) { return { label: "" + ((t.club && t.club.name) || "The Velvet Club"), note: clubNote() }; });
  I.describe("stash", function (lot) { return { label: "Gang Stash", note: ((lot.building && lot.building.gang) || "gang") + " cache" }; });
  I.describe("streetprop", function (sp) {
    const isBox = sp.type === "newsbox";
    const now = (typeof CBZ.now === "number") ? CBZ.now : (Date.now ? Date.now() : 0);
    const picked = (sp._searchT || 0) > now;
    return { label: (isBox ? "News box" : "Trash can"), note: picked ? "Picked through recently" : "Might be worth a look" };
  });
  I.describe("gig", function (t) {
    const a = (t && t.gig) || gigActive();
    const k = a ? String(a.kind || a.line || "gig") : "gig";
    const at = gigAtDropoff() ? "drop-off" : "pickup";
    const pay = a && a.pay ? " · " + money(a.pay) : "";
    return { label: "" + (k.charAt(0).toUpperCase() + k.slice(1)) + " gig", note: "At the " + at + pay };
  });
  I.describe("modshop", function () { return { label: "Mod Garage", note: "Sell · respray · armor · booster · turret · rockets" }; });
  I.describe("self", function () { return { label: "Pockets", note: "what you're carrying" }; });
  const SEAT_NAMES = { stool: "Bar stool", bench: "Bench", sofa: "Couch", couch: "Couch", booth: "Booth", patio: "Patio chair", waiting: "Waiting chair", chair: "Chair" };
  I.describe("seat", function (s) { return { label: "" + (SEAT_NAMES[s.kind] || "Chair"), note: "Take a seat" }; });
  I.describe("bed", function (b) { return { label: "" + (b.kind === "bedroll" ? "Bedroll" : "Bed"), note: b.kind === "bedroll" ? "A rough sleep, til morning" : "Sleep until morning" }; });
  I.describe("wantedposter", function (p) { return { label: "Wanted poster", note: "Bounty $" + ((p && p.bounty) || 0).toLocaleString() }; });
  // INTERIOR_LOOT_V1 card header. The NOTE is the reward LADDER in one line —
  // it reads off rec.tier, so a drawer says "pocket change, if that" and the
  // boss's safe says "the reason you came up here" before you commit to seven
  // loud seconds. Nothing new on screen: this is the existing card's subtitle.
  const LOOT_NAMES = {
    desk: "Desk", reception: "Front desk", kitchen: "Kitchenette", rack: "Storage rack",
    crate: "Supply crate", footlocker: "Footlocker", weapons: "Weapons locker",
    cabinet: "Drinks cabinet", safe: "Floor safe",
  };
  const LOOT_NOTES = ["pocket change, if that", "worth a look", "somebody's kit", "the good stuff", "the reason you came up here"];
  I.describe("interiorloot", function (rec) {
    const tier = Math.max(0, Math.min(LOOT_NOTES.length - 1, (rec && rec.tier) | 0));
    return { label: (rec && LOOT_NAMES[rec.kind]) || "Container", note: LOOT_NOTES[tier] };
  });

  // ================== OPTIONS ==================
  const nm = (p) => p.name || "them";
  const isKo = (p) => !!(CBZ.cityIsKnockedOut
    ? CBZ.cityIsKnockedOut(p)
    : (p && !p.dead && ((p.ko || 0) > 0 || (CBZ.vitals && CBZ.vitals.cuffable && CBZ.vitals.cuffable(p)))));
  // there is something to take, and he is neither running from it nor swinging at anybody
  const full = (p) => !!p && !p.robbed && !p._dipping && p.state !== "flee" && !(p.rage && p.state === "fight");
  /* PULLING AT WHAT HE WEARS: down beside him as for his pockets (systems/verbs_pickup.js takeFrom, opts.work), secs long,
     and up with it in the hand. then(): what it was for; broken(): he was driven off before it was off. */
  function atBody(p, kind, secs, then, broken) {
    const v = VB(); if (!v || !v.takeFrom || !p || !p.char || CBZ.player.driving) { then(); return; }
    let got = false;
    const k = v.takeFrom(CBZ.player, p, { at: "chest", kind: kind, pose: "grip", dur: 0.9, work: secs, key: "strip", onTaken: function (P) { if (!P || P.t >= P.T.reach + secs - 0.12) { got = true; then(); } }, onDone: function () { if (!got && broken) broken(); } });
    if (!k && !got) then();
  }
  // the change takes its 2.4 s (city/outfits.js): he spends them on his knee, and whoever gets up early has nothing
  function strip(b) { if (CBZ.cityOutfitSwapWithCorpse && CBZ.cityOutfitSwapWithCorpse(b)) atBody(b, "none", 2.2, function () {}, function () { if (CBZ.cityOutfitSwapCancel) CBZ.cityOutfitSwapCancel(); }); }
  function lootBodyAction(p) {
    if (!p) return;
    const doLoot = function () {
      const fn = CBZ.cityLootBody || CBZ.cityLootCorpse;
      const dl = fn ? fn(p) : null;
      if (dl) surfaceLoot(dl);
    };
    const Vb = CBZ.verbs;
    if (!CBZ.player.driving && Vb && Vb.takeFrom) {
      if (Vb.pickupOf?.(CBZ.player)) return;
      // The body may be face down or turned away. Reach for the nearer
      // accessible pocket and let the hand come clear before the rise.
      if (!p.dead && p.char?.fall?.phase === "getup") return;
      Vb.takeFrom(CBZ.player, p, { at:"pocketR", kind:"cash", key:p, search:true, onTaken:doLoot });
    } else {
      doLoot();
    }
  }

  // ---- KNOCKED OUT PERSON (civ, gangster, cop, guard, vendor, official):
  //      you don't need to kill them to loot them — knocking someone out gives
  //      the exact same Loot / Strip / Unstrap options as a corpse, while hiding
  //      awake-only talk/mug/threaten verbs until they get back up.
  //      anyone + campaignSafe + koOk ensure these work on EVERY knocked-out
  //      body (including _iOnly Secret Service / Mansion / Army security,
  //      President-mode duty, and campaign contracts). ----
  I.register("ped", {
    id: "ped-ko-loot", slot: "i", prio: 95, anyone: true, campaignSafe: true, koOk: true,
    canShow: (p) => isKo(p) && !p._koLooted && !(p.deadLoot && p.deadLoot.looted) && !!(CBZ.cityLootBody || CBZ.cityLootCorpse),
    label: "Loot",
    onSelect: (p) => lootBodyAction(p),
  });
  I.register("ped", {
    id: "ped-ko-armor", slot: "j", prio: 96, bad: true, anyone: true, campaignSafe: true, koOk: true,
    canShow: (p) => g.mode === "city" && isKo(p) && !p._armorTaken && !!CBZ.cityLootArmorFromCorpse &&
      !!((p._armorLoot && p._armorLoot.length) || (p._armorKit && p._armorKit.length)),
    label: "Unstrap",
    onSelect: function (p) {
      if (!p || p._armorTaken || !CBZ.cityLootArmorFromCorpse) return;
      if ((!p._armorLoot || !p._armorLoot.length) && p._armorKit && p._armorKit.length) p._armorLoot = p._armorKit.slice();
      atBody(p, "vest", 1.0, function () {
        if (p._armorTaken) return;
        const label = corpseArmorKitName(p) || "their armor", took = CBZ.cityLootArmorFromCorpse(p);
        p._armorTaken = true;
        if (CBZ.city && CBZ.city.note) CBZ.city.note(took === false ? "Nothing to strip." : "Stripped " + label + " · armor equipped.", 1.8);
      });
    },
  });
  I.register("ped", {
    id: "ped-ko-strip", slot: "k", prio: 95, bad: true, anyone: true, campaignSafe: true, koOk: true,
    canShow: (p) => isKo(p) && !isChildPed(p) && !p._clothesTaken && (g.cityOutfitChanging || 0) <= 0 &&
      !!(p.char && p.char.skinSlots) && !!CBZ.cityOutfitSwapWithCorpse,
    label: "Strip",
    onSelect: (p) => strip(p),
  });

  // ---- GUNPOINT (needsGunDrawn): the HOSTAGE demands ----
  I.register("ped:civ", { id: "gp-rob", anyone: true, campaignSafe: true, needsPockets: true, slot: "i", needsGunDrawn: true, bad: true, canShow: (p) => !isKo(p) && !isChildPed(p) && full(p), label: "Rob", onSelect: (p) => mug(p) });
  I.register("ped:civ", { id: "gp-hostage", anyone: true, campaignSafe: true, slot: "j", needsGunDrawn: true, bad: true, canShow: (p) => !isKo(p) && !isChildPed(p) && !(CBZ.cityPlayerHostage && CBZ.cityPlayerHostage()), label: "Grab", onSelect: (p) => CBZ.cityTakeHostage && CBZ.cityTakeHostage(p) });
  I.register("ped:civ", { id: "gp-ransom", needsPockets: true, slot: "k", needsGunDrawn: true, bad: true, canShow: (p) => !isKo(p) && !isChildPed(p), label: "Ransom", onSelect: (p) => demandRansom(p) });
  // A VERB THE ATTACK BUTTON ALREADY DOES IS NEVER A KEY (owner 2026-10-22:
  // "Punch as one of IJKL is dumb because pressing the attack button is
  // already punch"). Execute (the trigger), Punch and Sucker-punch (LMB) are
  // `wheel:true`: on the Q wheel / a tap, never on I J K L.
  I.register("ped:civ", { id: "gp-execute", wheel: true, needsGunDrawn: true, bad: true, canShow: (p) => !isChildPed(p), label: "Execute", onSelect: (p) => execute(p) });

  // ---- LIVING PED: your soldier > NPC crew-mate > anyone (mug) ----
  // The `slot` letters below are history: city/interactions.js keys a
  // person's options I J K L in priority order (best first), and who sees
  // which verb at all is city/roles.js's table plus each canShow.
  // GRAMMAR LAW (owner): an option label is a BUTTON — a bare verb phrase,
  // never the target's name (the card TITLE already says it once; "Mug Marcus"
  // under a card titled Marcus said it twice). Names live only in describe()
  // titles and in dialogue/notes, which are exempt.
  I.register("ped:civ", {
    id: "ped-promote", wheel: true, prio: 60, canShow: (p) => !isKo(p) && inMyGang(p) && p.rank !== "lt" && !!CBZ.cityPlayerGangPromote,
    label: "Promote",
    onSelect: (p) => CBZ.cityPlayerGangPromote(p),
  });
  I.register("ped:civ", { id: "ped-mug", needsPockets: true, slot: "i", prio: 10, bad: true, canShow: (p) => !isKo(p) && full(p), label: "Rob", onSelect: (p) => mug(p) });

  // ---- LIVING PED, slot J ----
  // (your gang member's Hold / Follow are city/orders.js's, one verb each)
  I.register("ped:civ", { id:"ped-put-in-work", slot:"j", prio:50, anyone:true, forceYes:true,
    canShow:p=>!isKo(p) && (crewmate(p) || !!servicePost(p)),
    label:p=>servicePost(p)==="army" ? "Report in" : "Ask for work",
    onSelect:p=>{
      const post=servicePost(p);
      if (post==="army") CBZ.cityArmyPost(p);
      else if (post==="cell") CBZ.cityOrderBoard?.(post);
      else if (crewmate(p)) prospectOrWork(p);
    } });
  I.register("ped:civ", { id: "ped-swing", wheel: true, prio: 10, bad: true, label: "Punch", onSelect: (p) => attack(p) });

  // ---- LIVING PED, slot K: the crew ladder (claim-crew > prospect >
  //      shakedown > recruit > sell). Which of these a person can offer at
  //      all is city/roles.js's table (role -> verbs); prio only orders them.
  I.register("ped:civ", {
    id: "ped-crew-favor", slot: "k", prio: 50,
    canShow: (p) => !isKo(p) && crewmate(p) && !!(CBZ.cityCanBefriend && CBZ.cityCanBefriend(p) && CBZ.cityDoFavor),
    label: "Help",
    onSelect: (p) => CBZ.cityDoFavor(p),
  });
  // (A crew whose boss you dropped is asked who it works for now with the
  // same word as anybody else: Recruit, city/playergang.js THE ASK.)
  // PROSPECT / JOIN this ped's crew. The label walks the courtship:
  // I want in → Help / What now? → (they have seen enough) Get jumped in / Do a hit.
  const initReady = () => !!(CBZ.cityGangInitiateReady && CBZ.cityGangInitiateReady());
  const courtedBy = (p) => !!(p && p.gang && CBZ.cityProspectGangId && CBZ.cityProspectGangId() === p.gang);
  I.register("ped:civ", {
    id: "ped-prospect", slot: "k", prio: 43, anyone:true, forceYes:true,
    canShow(p) {
      if (isKo(p)) return false;
      const post = postOf(p);
      if (post) return post !== "pirates" && !CBZ.factions.inOutfit(p);
      return !!joinableGangOf(p) && !(initReady() && courtedBy(p));
    },
    label: function (p) {
      const post = postOf(p);
      if (post === "army") return "Enlist";
      if (post === "cell") return "Join";
      const courting = courtedBy(p);
      if (courting && CBZ.cityCanBefriend && CBZ.cityCanBefriend(p)) return "Help";
      return courting ? "Ask for task" : "Join gang";
    },
    onSelect: function (p) {
      const post = postOf(p);
      if (post === "army") return CBZ.cityArmyPost(p);
      if (post === "cell") return CBZ.militants.enlist(p);
      const rec = joinableGangOf(p);
      if (courtedBy(p) && CBZ.cityCanBefriend?.(p)) { prospectOrWork(p); return; }
      if (rec && CBZ.cityProspectGang) CBZ.cityProspectGang(rec);
    },
  });
  // GETTING MADE, asked of one of them to his face: the beating, or the job
  I.register("ped:civ", { id: "ped-put-in-jump", prio: 46, forceYes: true, canShow: (p) => !isKo(p) && initReady() && courtedBy(p),
    label: "Take beating", onSelect: () => CBZ.cityGangInitiate("jump") });
  I.register("ped:civ", { id: "ped-put-in-hit", prio: 45, forceYes: true, canShow: (p) => !isKo(p) && initReady() && courtedBy(p),
    label: "Do a hit", onSelect: () => CBZ.cityGangInitiate("work") });
  // a feared ped hands over cash without a fight
  I.register("ped:civ", { id: "ped-shakedown", needsPockets: true, slot: "k", prio: 42, bad: true, canShow: (p) => !isKo(p) && full(p) && fearsYou(p), label: "Shake down", onSelect: (p) => demandRansom(p) });
  // (Recruit is city/playergang.js's: the question, and what he says to it.)
  // (a dealer or a man with a crew, with whatever he has; and whoever has no trade and carries three of them. Asked in every scan of everybody: no price here)
  const toSell = function (ctx) { const d = drugIn(ctx); return d && (ctx.role === "dealer" || ctx.role === "gangster" || !ctx.role && ctx.items[d] >= 3) ? d : null; };
  I.register("ped:civ", { id: "ped-sell", slot: "k", prio: 38, bad: true, thumb: true, canShow: (p) => !isKo(p) && !p.restraint && !(p.boughtT && CBZ.now - p.boughtT < 8000), needsItem: toSell,
    label: (p) => { const o = CBZ.cityDealPrice && CBZ.cityDealPrice(p), t = o ? "Sell $" + o.price : "Sell"; if (o && CBZ.cityVerbWord && CBZ.cityVerbWord.keep) CBZ.cityVerbWord.keep(t); return t; }, onSelect: (p) => CBZ.cityDealTo(p) });

  // ---- LIVING PED, slot L ----
  // Once you sign on, the raiders spare your boat. The broker back on
  // the quay can take your resignation without needing another attack.
  function leaveAtDock(p) {
    return (p._marinaRole === "broker" || p.job === "yacht broker") && CBZ.factions?.isMember("pirates");
  }
  I.register("ped:civ", { id:"ped-leave-crew", slot:"l", prio:50, anyone:true, forceYes:true, bad:true,
    canShow:p=>!isKo(p) && (crewmate(p) || !!postOf(p) && CBZ.factions.inOutfit(p) || leaveAtDock(p)),
    label:"Quit", onSelect:p=>{
      const post=postOf(p);
      if (leaveAtDock(p)) CBZ.factions.leave("pirates");
      else if (post && CBZ.factions.inOutfit(p)) CBZ.factions.leave(post);
      else if (crewmate(p)) CBZ.cityLeaveGang?.();
    } });
  I.register("ped:civ", { id: "ped-pickpocket", needsPockets: true, slot: "l", prio: 10, bad: true, canShow: (p) => !isKo(p) && full(p) && !(p._dipT > (CBZ.now || 0) - 40000), label: "Pickpocket", onSelect: (p) => pickpocket(p) });

  // ---- COPS: the menu is built from the SITUATION, not a fixed list ----
  // surrender is also live whenever a cop is mid-CHALLENGE (police.js
  // arrest-first stamps c._challenged) — the FREEZE hint points here.
  I.register("ped:cop", { id: "cop-surrender", slot: "i", canShow: (c, ctx) => !isKo(c) && (ctx.wanted >= 1 || !!(c && c._challenged && !c.dead)), label: "Surrender", onSelect: (c) => copSurrender(c) });
  I.register("ped:cop", { id: "cop-alibi", slot: "j", canShow: (c, ctx) => !isKo(c) && ctx.wanted >= 1 && ctx.wanted <= 2, label: "Bluff", onSelect: (c) => copAlibi(c) });
  // the design rule: there's ALWAYS a malicious option — here, assault
  I.register("ped:cop", { id: "cop-punch", wheel: true, bad: true, label: "Sucker-punch", onSelect: (c) => copAssault(c) });

  // ---- VENDOR COUNTER ----
  // (there is no "shop" verb on a clerk: a shop's goods stand in its room,
  //  and what you can ask the person behind the counter is city/shops.js's
  //  counter rows, options on him like these)
  // A KEEPER WITH A TILL: his money comes right after his trade, before the
  // street's orders about him (Threaten). It came last, so a pawnbroker, whose
  // trade fills three keys (Fence, Haggle, Ask about work), had Threaten on
  // the fourth and Rob only on the wheel. A desk with no register (a bank
  // teller, the realtor, a civic counter) keeps it after everything else.
  const tillTrade = (lot) => !!(lot && CBZ.cityTillTrade && CBZ.cityTillTrade(lot.kind, lot));
  // (a deputy at his desk has no till and no goods: there is nothing there to rob)
  const lawDesk = (lot) => !!(CBZ.cityLawOffice && CBZ.cityLawOffice(lot));
  // (no unarmed "Rob" on a clerk: robbing the man behind the counter takes a
  //  drawn gun, and that menu is city/racket.js's ped:vendor:gp rows)
  I.register("ped:vendor", { id: "vendor-rob-desk", needsPockets: true, slot: "i", bad: true, canShow: (v) => !isKo(v) && !!v.vendor && !v.vendor.demolished && !tillTrade(v.vendor) && !lawDesk(v.vendor), label: "Rob", onSelect: (v) => robRegister(v) });

  // ---- CORPSE: explicit Loot (if still unlooted in reach) + take the fit ----
  I.register("corpse", {
    id: "corpse-loot", slot: "i", prio: 95,
    canShow: (b) => !!b && !!b.dead && !!b.deadLoot && !b.deadLoot.looted && !!(CBZ.cityLootBody || CBZ.cityLootCorpse),
    label: "Loot",
    onSelect: (b) => lootBodyAction(b),
  });
  I.register("corpse", {
    id: "corpse-clothes", slot: "i", bad: true,
    // the same gate as a knocked-out man's Strip (a stripped body can still be looted)
    canShow: (b) => !!b && !b._clothesTaken && !isChildPed(b) && (g.cityOutfitChanging || 0) <= 0 &&
      !!(b.char && b.char.skinSlots) && !!CBZ.cityOutfitSwapWithCorpse,
    label: "Strip",   // bare verb (owner: never "take their clothes, <outfit>")
    onSelect: (b) => strip(b),
  });

  // ---- CORPSE: strip their ARMOR (cop/SWAT plate carrier, riot helmet). Mirrors
  //      the clothes-swap above but routes through the armor system (armor.js). It
  //      is DELIBERATE (its own slot, not the walk-over auto-loot) — you crouch and
  //      peel the vest off. canShow is fully feature-detected: the action vanishes
  //      whole if the armor module isn't loaded, the body never carried armor, or
  //      it's already been taken. ----
  function corpseArmorKitName(b) {
    const loot = b && b._armorLoot;
    if (!loot) return "";
    const KITS = CBZ.ARMOR_KITS || null;
    // _armorLoot may be a kit-id, a {chest,head} record, or already a name
    let id = loot;
    if (loot && typeof loot === "object") id = (loot.chest != null) ? loot.chest : (loot.id != null ? loot.id : loot.name);
    const k = (KITS && id != null) ? KITS[id] : null;
    return (k && (k.name || k.short)) || (typeof id === "string" ? id : "armor");
  }
  I.register("corpse", {
    id: "corpse-armor", slot: "k", bad: true,
    canShow: function (b) {
      return g.mode === "city" && !!b && !!b._armorLoot && !b._armorTaken && !!CBZ.cityLootArmorFromCorpse;
    },
    label: "Unstrap",
    onSelect: function (b) {
      if (!b || b._armorTaken || !CBZ.cityLootArmorFromCorpse) return;
      atBody(b, "vest", 1.0, function () {
        if (b._armorTaken) return;
        const nm = corpseArmorKitName(b) || "their armor", took = CBZ.cityLootArmorFromCorpse(b);   // equips it onto the player + returns what was taken
        b._armorTaken = true;
        if (CBZ.city && CBZ.city.note) CBZ.city.note(took === false ? "Nothing to strip." : "Stripped " + nm + " · armor equipped.", 1.8);
      });
    },
  });

  // ---- CARS (the old F key, surfaced): tap E gets in, HOLD E jacks a driver ----
  // _cineLocked: an authored scene car (city/cinematics.js) — its seats are the
  // scene's own labeled choices, never a boost/get-in target.
  // The person at the wheel determines the verb. A passenger alone is
  // never a reason to yank someone out of the driver's door.
  const occupied = (car) => CBZ.pullOut ? !!CBZ.pullOut.occupantOf(car, "driver") : !!car.npcDriver;
  const available = (car) => !car._cineLocked && !CBZ.boarding?.playerCar?.() &&
    (!car.pos || Math.abs(car.pos.y - CBZ.player.pos.y) <= 2.35) &&
    (!CBZ.pullOut || (!CBZ.pullOut.busy(car) && CBZ.pullOut.speedOf(car) <= CBZ.pullOut.MAX_V));
  const takeWheel = (car) => CBZ.cityEnterVehicle(car, { seat: "driver" });
  const aboard = (car) => (CBZ.carOccupantCount ? CBZ.carOccupantCount(car) : (car.npcDriver ? 1 : 0));
  I.register("vehicle", {
    id: "car-get-in", slot: "e", ride: true, canShow: (car) => !occupied(car) && available(car) && (car.owned || car.stolen),
    label: "Get in", onSelect: (car) => CBZ.cityEnterVehicle(car),
  });
  I.register("vehicle", {
    id: "car-boost", slot: "e", ride: true, bad: true, canShow: (car) => !occupied(car) && available(car) && !car.owned && !car.stolen,
    label: "Steal it", onSelect: takeWheel,
  });
  // someone's behind the wheel: the pull-out verb (city/pullout.js) opens the
  // door, drags them out, and you get in
  I.register("vehicle", {
    id: "car-jack", slot: "e", ride: true, bad: true, canShow: (car) => occupied(car) && available(car),
    // one verb for everyone (city/pullout.js): the same words the door pin says
    label: "Pull out",
    onSelect: takeWheel,
  });
  // Trunk verb on the vehicle's Q-wheel / touch menu when standing at the rear
  // (wheel:true so desktop keeps the pinned [E] trunk pill with no duplicate card).
  I.register("vehicle", {
    id: "car-trunk-wheel", wheel: true, campaignSafe: true, prio: 12,
    canShow: (car, ctx) => !!(CBZ.carTrunk && CBZ.carTrunk.canUse && ctx && ctx.pos &&
      CBZ.carTrunk.canUse(car, ctx.pos.x, ctx.pos.y, ctx.pos.z)),
    label: (car) => {
      const v = CBZ.carTrunk && CBZ.carTrunk.verbFor ? CBZ.carTrunk.verbFor(car) : null;
      return v === "Take out" ? "Take out" : v === "Shut" ? "Shut trunk" : "Open trunk";
    },
    onSelect: (car) => { if (CBZ.carTrunk && CBZ.carTrunk.use) CBZ.carTrunk.use(car); },
  });
  // NO "car-out" ROW. Getting out is systems/seat_exit.js's: [E] pinned on
  // your door on a keyboard, the one EXIT button on touch. The row that lived
  // here could never be pressed (the "vehicle:inside" card is silent and the
  // E press is consumed before this panel sees it) and said "Step out" while
  // the real verb said something else.
  /* NO SEAT-SWAP ROW LIVES HERE, ON PURPOSE. This is where a verb belongs,
     but read interactions.js's SILENT_RIDE fold first: "vehicle:inside" is in
     that set, so while you are driving the whole card is hidden and NONE of
     these rows reaches a key or a pill — including the three below it
     ("Let them out", "Everyone out", "run it to the warehouse"). Registering
     a seat-swap on one of their slots would therefore buy nothing today and
     SHADOW a hostage-release verb the day that fold learns to admit in-car
     crew verbs. The live controls are [G] and the touch SEAT pill, both owned
     by city/passengerseat.js, which is also where that gap is written up. */
  // SOMEBODY IS STILL IN THE BACK. A passenger who froze when you took the car
  // is riding with you, and once you have driven off he is a hostage on the
  // record (vehicles.js files it through social.js's own hostage entry). The
  // counterpart verb has to exist or the only way to end it is to kill him.
  I.register("vehicle:inside", {
    id: "car-let-them-out", slot: "j",
    canShow: (car) => !!(CBZ.carOccupancyHeld && CBZ.carOccupancyHeld(car)),
    label: (car) => {
      const p = CBZ.carOccupancyHeld && CBZ.carOccupancyHeld(car);
      return p && p.hostage ? "Let go" : "Let out";
    },
    onSelect: (car) => {
      const n = CBZ.carOccupancyRelease ? CBZ.carOccupancyRelease(car) : 0;
      if (n && CBZ.city && CBZ.city.note) CBZ.city.note(n > 1 ? "They scramble out." : "They scramble out and run.", 1.6);
    },
  });
  // HAIL-A-CAB: behind the wheel, a waiting fare in reach → pick them up. The WHY:
  // rideshare is a driving job — you pull over for a rider, not press a menu. Only
  // shows when a gig system is live AND a flagged fare is actually waiting nearby.
  I.register("vehicle:inside", {
    id: "car-pickup-fare", slot: "i",
    canShow: (car, ctx) => !!gig() && !!gigWaitingFare(ctx.pos.x, ctx.pos.z),
    label: "Pick up",
    onSelect: (car, ctx) => { const p = gigWaitingFare(ctx.pos.x, ctx.pos.z); if (p) gigHailFare(p); },
  });

  /* ============================================================
     TELLING THE PEOPLE WITH YOU WHAT TO DO (city/boarding.js).

     OWNER: "also add the ability for me to tell them to get out."  There was
     no way to say ANYTHING to a specific follower — the [O] menu spoke only to
     a founded gang, and the ped card's one companion verb was "Follow me".
     A hostage in your back seat could only be let out by killing him.

     These are the per-BODY orders (the same to everybody in earshot is on a
     gang member's wheel, city/playergang.js): five verbs, all of them additive, all of them gated on the person
     in front of you actually being one of yours, and every one of them a
     single call into `CBZ.followerOrder`. Feature-detected end to end — with
     boarding.js absent not one of these rows can appear.
  ============================================================ */
  const ordersOn = () => !!(CBZ.followerOrder && (!CBZ.CONFIG || CBZ.CONFIG.FOLLOWER_ORDERS_V1 !== false));
  const mine = (p) => {
    if (!ordersOn() || !p || p.dead) return false;
    if (p._cbzSeat || p._cbzWait || p._cbzArc) return true;
    if (p.companion || p.hostage) return true;
    if (p.restraint && (p.restraint.state === "cuffed" || p.restraint.state === "escorted")) return true;
    if (p.job === "hired security" && p.controlled) return true;
    return false;
  };
  const rideNear = (ctx) => {
    const P = CBZ.player;
    if (P && P._aircraft) return P._aircraft;
    if (P && P.driving && P._vehicle) return P._vehicle;
    const c = CBZ.cityNearestCar && CBZ.cityNearestCar(ctx.pos.x, ctx.pos.z, 18);
    return (c && (c.owned || c.stolen || c.player)) ? c : null;
  };
  I.register("ped:civ", {
    id: "fol-out", slot: "j", prio: 76,
    canShow: (p) => mine(p) && !!p._cbzSeat,
    label: (p) => (p.hostage || p.restraint) ? "Pull out" : "Get out",
    onSelect: (p) => { CBZ.followerOrder(p, "alight"); },
  });
  I.register("ped:civ", {
    id: "fol-in", slot: "j", prio: 74,
    canShow: (p, ctx) => mine(p) && !p._cbzSeat && !!rideNear(ctx),
    label: (p, ctx) => { const v = rideNear(ctx); const n = (CBZ.boarding && CBZ.boarding.freeSeats) ? CBZ.boarding.freeSeats(v) : 1; return "Get in"; },
    onSelect: (p, ctx) => {
      const v = rideNear(ctx);
      if (!CBZ.followerOrder(p, "board", { veh: v, run: true })) CBZ.city.note("No seat left for them.", 1.6);
    },
  });
  // Hold / Follow for your people are city/orders.js's (one verb each, the
  // follower engine underneath for a follower); "Wait here" / "On me" here
  // were the same two orders a second time.
  I.register("ped:civ", {
    id: "fol-bags", slot: "i", prio: 44,
    canShow: (p) => mine(p) && !p._cbzSeat && !p._cbzHeldBag &&
      !!(CBZ.crewBags && CBZ.crewBags.left(null, p) > 0),
    label: CBZ.cityVerbWord && CBZ.cityVerbWord.keep ? CBZ.cityVerbWord.keep("Bag it up") : "Bag it up",      // (the loose money, the safe, the guns on the wall)
    onSelect: (p) => { if (!CBZ.followerOrder(p, "bags", {})) CBZ.city.note("Nothing in reach to take.", 1.6); },
  });

  // ---- BEHIND THE WHEEL, TALKING TO THE CABIN BEHIND YOU ----
  const aboardCrew = (car) => (CBZ.boarding && CBZ.boarding.aboard) ? CBZ.boarding.aboard(car) : [];
  I.register("vehicle:inside", {
    id: "car-crew-out", slot: "k", prio: 60,
    canShow: (car, ctx) => ordersOn() && ctx.driving && aboardCrew(car).length > 0,
    label: (car) => { const n = aboardCrew(car).length; return n > 1 ? "Order out " + n : "Order out"; },
    onSelect: (car) => { const n = CBZ.boarding.squadAlight(car); if (n) CBZ.city.note(n > 1 ? "They pile out." : "They step out.", 1.6); },
  });
  I.register("vehicle:inside", {
    id: "car-crew-drive", slot: "l", prio: 60,
    canShow: (car, ctx) => ordersOn() && ctx.driving && !car.airClass && aboardCrew(car).length > 0,
    label: "Send off",
    onSelect: (car) => {
      const crew = aboardCrew(car);
      for (let i = 0; i < crew.length; i++) {
        const p = crew[i];
        if (p.restraint || p.hostage) continue;      // you do not hand a hostage your truck
        if (CBZ.followerOrder(p, "drive", { veh: car })) return;
      }
      CBZ.city.note("Nobody aboard you'd trust with it.", 1.8);
    },
  });

  // ---- YOUR POCKETS (the no-target fallback): old bare-E eat + X drugs ----
  I.register("self", {
    id: "self-eat", slot: "e", needsItem: foodIn,
    label: "Eat",
    onSelect: function (t, ctx) { const food = foodIn(ctx); if (food && CBZ.cityEat) CBZ.cityEat(food); },
  });
  // THE GIG APP no longer rides the pockets card (it was the always-open
  // "Open the gig app" clutter, and grabbing slot "i" stole [I] from the
  // inventory). It lives in the phone — [P] → Gig Work — mixed in with the
  // other phone services, where a dispatcher app belongs.

  // ---- GIG PICKUP / DROP-OFF ZONE: the in-world hand-off spots that drive the
  //      loop. One zone target, slot E. canShow flips its label between "grab the
  //      bag / load the shipment" (at the pickup) and "drop off / hand over" (at
  //      the dropoff). Both call gigs.js's advance. Feature-detected end to end. ----
  I.registerZone({
    id: "zone-gig", thumb: true, look: false, kind: "gig", prio: 9, driving: false,
    find: function (px, pz) {
      if (!gig() || !gigActive()) return null;
      if (!gigAtPickup() && !gigAtDropoff()) return null;
      const a = gigActive();
      if (!a._izTarget) a._izTarget = { x: px, z: pz, gig: a };
      // keep the wrapper near the player so the registry scores it as in-reach
      a._izTarget.x = px; a._izTarget.z = pz; a._izTarget.gig = a;
      return a._izTarget;
    },
    options: [{
      id: "gig-handoff", slot: "e",
      label: function () { const a = gigActive(); return gigAtDropoff() ? gigDropLabel(a) : gigPickupLabel(a); },
      onSelect: function () { if (!gigAdvance() && CBZ.city && CBZ.city.note) CBZ.city.note("…", 0.8); },
    }],
  });

  // The "Do the COKE/WEED 🌀" pocket auto-button was REMOVED (owner: a real
  // drug-use would be opt-in roleplay, not a button that pops into your pockets
  // panel and breaks the fourth wall). Carried drugs are still sellable/loot;
  // there's just no auto-consume option surfaced here. Eating (self-eat above)
  // and pickpocketing stay.

  // ---- auto-loot: walk over a body YOU laid there and what he carried is yours, no key.
  //      Somebody else's dead are another matter: that is a hand in a dead man's coat, and
  //      one decides it (the corpse's own Loot, above). Never from a car: in passing, at
  //      forty miles an hour, a dead man's four hundred dollars were in the driver's pocket.
  const LOOT_R = 2.6;
  (CBZ.onHz ? CBZ.onHz : function (_hz, o, f) { CBZ.onUpdate(o, f); })(10, 38, function () {
    if (g.mode !== "city" || g.state !== "playing" || CBZ.player.dead) return;
    if (CBZ.player._aircraft && CBZ.player.pos && CBZ.player.pos.y > 10) return;
    if (!CBZ.cityNearestCorpse || !CBZ.cityLootCorpse) return;
    if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return;     // cuffed: no hands to go through his pockets
    const px = CBZ.player.pos.x, pz = CBZ.player.pos.z;
    // ON FOOT IT IS A HAND (systems/verbs_pickup.js): one body at a time, the
    // hand takes what spilled out of his pockets (the wallet/cash prop beside
    // him) or goes into the pocket itself; the loot lands on the grab frame.
    const Vb = CBZ.verbs;
    if (CBZ.player.driving) return;
    if (Vb && Vb.pickup) {
      if (Vb.pickupOf && Vb.pickupOf(CBZ.player)) return;       // the hand is busy
      const c = CBZ.cityNearestCorpse(px, pz, LOOT_R, true);
      if (!c) return;
      const loot = function () { const dl = CBZ.cityLootCorpse(c); if (dl) surfaceLoot(dl); };
      const prop = c._invLootProp;
      if (prop && prop.parent) Vb.pickup(CBZ.player, prop, { pose: "card", key: c, onTaken: loot });
      else if (Vb.takeFrom) Vb.takeFrom(CBZ.player, c, { at: "pocketR", kind: "cash", key: c, search:true, onTaken: loot });
      else loot();
      return;
    }
    let c;
    while ((c = CBZ.cityNearestCorpse(px, pz, LOOT_R, true))) {
      const dl = CBZ.cityLootCorpse(c);    // routes cash + items (incl. valuables) into inv
      if (!dl) break;                       // looted() flips so the next call skips it
      surfaceLoot(dl);
    }
  });
  function surfaceLoot(dl) {
    // SURFACE THE JACKPOT: cityLootCorpse already added every item to inventory
    // (no double-add here). If the body was carrying a high-value valuable, fire a
    // satisfying headline so the score feels great. Bounty cash, if any, was already
    // paid in cityKillPed — we only surface the loot, never re-pay it.
    if (Array.isArray(dl.items) && dl.items.length) {
      let topName = "", topVal = 0;
      for (const it of dl.items) { const v = itemVal(it); if (v > topVal) { topVal = v; topName = it; } }
      if (topName && (isLuxe(topName) || topVal >= 20000) && CBZ.city && CBZ.city.big) {
        CBZ.city.big("You looted a " + topName + " — " + money(pawnPay(topName)) + " at the pawn!");
        if (CBZ.city.addRespect) CBZ.city.addRespect(isLuxe(topName) ? 6 : 2);
      }
    }
  }
})();
