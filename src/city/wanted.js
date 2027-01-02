/* ============================================================
   city/wanted.js — the 5-star WANTED system, RDR2-style: you don't get
   stars for the ACT, you get them when a WITNESS REPORTS it.

   • Commit a crime → nearby people (and cops) become WITNESSES and
     remember it. After a beat of panic a witness phones it in — THAT is
     what raises your stars. Silence every witness before they call and
     you stay clean. A cop who sees it radios in immediately.
   • Stars scale with the worst thing reported (a mugging is one star, a
     murder several). Killing a cop is an automatic 5 stars.
   • Heat bleeds off when you break line of sight and lay low; at zero the
     cops give up. Getting CUFFED routes you to the prison ESCAPE game.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const _walkO = { posture: "stand", radius: 0.3, clearRadius: 0.5 };
  const g = CBZ.game;

  // ---- BOUNTY: a live dollar price on the player's head (PROG owns). Default 0,
  // rises in report() with reported-crime severity, resets to 0 on death. Read-only
  // accessor for the HUD/charpanel. (Plain field on g so it serializes with state.)
  if (g.cityBounty == null) g.cityBounty = 0;
  CBZ.cityBounty = function () { return g.cityBounty || 0; };

  // ---- WANTED_STARS_V2 — theft tiers + the military-hardware lane (self-
  // defaulted here; config.js is owned by a parallel agent). Master flag off ⇒
  // every V2 behavior below (theft floors, carjack/boost split, military 5★
  // aircraft lane, the campaign-HUD star exemption) reverts to legacy. (The
  // base-trespass 5★ zone that lived here is gone: city/basewatch.js.)
  if (CBZ.CONFIG && CBZ.CONFIG.WANTED_STARS_V2 == null) CBZ.CONFIG.WANTED_STARS_V2 = true;
  if (CBZ.CONFIG && CBZ.CONFIG.WANTED_THEFT_COOLDOWN == null) CBZ.CONFIG.WANTED_THEFT_COOLDOWN = 2000; // ms double-fire guard per theft type
  function v2() { return !!(CBZ.CONFIG && CBZ.CONFIG.WANTED_STARS_V2); }

  // cop response per star (read by police.js maintain() as g.cityCopTarget).
  // Steeper at the top: the now-RARE 5★ floods the streets with heavy units so it
  // FEELS overwhelming — a brutal crescendo to match the much harder wanted climb.
  const COP_TARGET = [0, 2, 4, 8, 12, 20];
  /* THE ONE GATE: the economy's worlds (Gang City and the islands) have a law.
     CBZ.economyMode is the shared answer; the fallback is the same two modes. */
  function econ() { return CBZ.economyMode(); }
  function onIsles() { return g.mode === "archipelago"; }
  let lastCrimeT = 0, busting = false, arrestScene = null;
  // V2 module state: the "military hardware just got stolen" stamp (lets
  // forceStars escalate an air theft to a real 5★) and the per-type theft
  // cooldown. All module-local — never serialized.
  let _milTheftT = -1e9, _theftCtx = null, _theftCoolT = {}, _v2Body = null;
  // de-stack multi-witness reports of the SAME act: every ped in earshot of one
  // crime would otherwise call in its OWN full charge (N witnesses → N stacks).
  // A corroborating witness inside this space/time window only adds a small bump.
  let lastReport = { t: -1e9, x: 0, z: 0, stars: 0 };

  function starsFromHeat(h) {
    const T = CBZ.CITY.starHeat;
    let s = 0;
    for (let i = 1; i < T.length; i++) if (h >= T[i]) s = i;
    return s;
  }

  // ---- THE LINE BETWEEN A FINE AND A CELL, said once as you cross it. 1-2
  // stars end in a fine and a release outside the precinct (bust → pettyRelease
  // below); 3+ is County booking and then the prison van. That rule is only
  // fair if you are told the moment it starts to apply to you.
  /* EACH STAR IS ONE SENTENCE, said when you reach it (again only after a while):
     what comes for you now, and what it costs to be caught. */
  const STAR_SAYS = ["", "One star. Caught now, you pay a fine and walk.", "Two stars. They have a description now: your car, your clothes.", "Three stars. The helicopter is up, and caught now it's County, not a fine.",
    "Four stars. SWAT is on its way and the roads ahead of you close.", "Five stars. The army has left its base."];
  const STAR_AT = [-1e9, -1e9, -1e9, -1e9, -1e9, -1e9];
  function tierWarn(prev) {
    const n = Math.min(5, g.wanted | 0);
    if ((prev | 0) >= n || n < 1 || !CBZ.city || !CBZ.city.note) return;
    const t = CBZ.now || 0; if (t - STAR_AT[n] < 90000) return; STAR_AT[n] = t;
    CBZ.city.note(STAR_SAYS[n], n >= 3 ? 3.4 : 2.6, { urgent: n >= 3 });
  }

  // ---- ESCAPED CONVICT FLOOR: while g.escapedConvict is set (you broke OUT of
  // jail, mode.js stamped it on the city reset), the manhunt cannot end on its
  // own — heat/stars can't bleed below the 3★ band. Only CBZ.cityClearConvict()
  // (a pardon / paying it off / leaving the manhunt behind) lifts it. Cheap; runs
  // off the existing decay tick. Idempotent — re-asserting the floor is harmless.
  // THE ORANGE IS THE FACE. An escaped convict still in the prison jumpsuit he
  // went over the wall in is known on sight: the floor holds. Out of it (any
  // other clothes), he is a man the manhunt has to find again, and the stars
  // bleed off like any other heat; the escape stays on his record (the charge
  // sheet reads g.escapedConvict).
  function inJumpsuit() {
    const w = g.cityWornOutfit;
    return !!(w && typeof w.id === "string" && w.id.indexOf("inmate") === 0);
  }
  CBZ.cityInJumpsuit = inJumpsuit;
  function convictFloor() {
    if (!g.escapedConvict || CBZ.jurisdiction?.convict() === false) return false;
    if (!inJumpsuit()) return false;
    const floor = CBZ.CITY.starHeat[3] + 1;
    if ((g.heat || 0) < floor) g.heat = floor;
    if ((g.wanted | 0) < 3) g.wanted = 3;
    if (!g.cityCrimeLabel) g.cityCrimeLabel = "Escaped Convict";
    return true;
  }
  // lift the convict status: clears the flag + lets the heat decay normally again.
  // Stars are NOT zeroed (you may still be hot from a fresh crime) — only the
  // permanent 3★ floor is removed; the next decay tick can carry you back to 0.
  CBZ.cityClearConvict = function () {
    g.escapedConvict = false;
    if (g.cityCrimeLabel === "Escaped Convict") g.cityCrimeLabel = null;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  };
  CBZ.cityIsConvict = function () { return !!g.escapedConvict; };

  // RDR2-style: every crime has a real NAME and a star TIER. Your stars are the
  // WORST single thing you're wanted for — not a stack of petty heat. Killing
  // escalates by body count. Killing a cop is an automatic 5.
  const CRIME = {
    // ticket: a traffic infraction an officer clocks (roadrules.js speed,
    // traffic.js red light) is a ticket's worth of heat, not a manhunt; the
    // first-hand floor in report() leaves these on the heat ladder
    "speed":             { stars: 1, label: "Reckless Driving", ticket: true },
    "reckless":          { stars: 1, label: "Reckless Driving" },
    "theft":             { stars: 1, label: "Petty Theft" },
    "pickpocket":        { stars: 1, label: "Pickpocketing" },
    "extortion":         { stars: 1, label: "Extortion" },
    "assault":           { stars: 1, label: "Assault" },
    "mugging":           { stars: 1, label: "Mugging" },
    "lying-to-police":   { stars: 1, label: "Obstruction" },
    // police.js gun-stop outcomes + the tackle break. These three ids were
    // being FIRED and silently charging nothing (unknown id → "Disturbance"):
    // walking off a stop three times and tearing loose from a tackle were free.
    "brandishing":       { stars: 1, label: "Brandishing a Firearm" },
    "armed-refusal":     { stars: 1, label: "Refusing a Lawful Order" },
    "resisting":         { stars: 2, label: "Resisting Arrest" },
    "shots-fired":       { stars: 2, label: "Discharging a Firearm" },
    "gta":               { stars: 2, label: "Grand Theft Auto" },
    "vehicular-assault": { stars: 2, label: "Vehicular Assault" },
    "armed-robbery":     { stars: 2, label: "Armed Robbery" },
    "robbery":           { stars: 2, label: "Robbery" },
    "burglary":          { stars: 2, label: "Burglary" },
    "red-light":         { stars: 1, label: "Traffic Violation", ticket: true },
    "hit-and-run":       { stars: 1, label: "Leaving an Accident" },   // city/roadsense.js: he had your plate
    "trespass":          { stars: 1, label: "Trespassing" },
    "animal-cruelty":    { stars: 1, label: "Animal Cruelty" },   // city/dogs.js: hurting a dog that was not on you
    "dealing":           { stars: 1, label: "Drug Dealing" },
    "chop":              { stars: 1, label: "Vehicle Trafficking" },
    "till grab":         { stars: 2, label: "Robbery" },
    "gang-assault":      { stars: 2, label: "Gang Assault" },
    "planting-explosives": { stars: 2, label: "Planting Explosives" },
    "bombing":           { stars: 4, label: "Bombing" },
    "car-bomb":          { stars: 3, label: "Vehicle bombing" },
    "police-bomb":       { stars: 4, label: "Police vehicle bombing" },
    "kidnapping":        { stars: 3, label: "Kidnapping" },
    "corpse":            { stars: 2, label: "Moving a Body" },   // seen with one in his hands (city/thedead.js)
    "getaway":           { stars: 2, label: "Getaway Driver" },   // whom they want sits beside him (city/wants.js)
    // ---- WANTED_STARS_V2 theft ladder: 1★ boost < 2★ hijack < 3★ cruiser <
    // 4★ aircraft < 5★ military aircraft. `floor` snaps heat to that tier the
    // moment the theft is REPORTED (a single witnessed theft used to charge
    // ~96 heat — below even the 1★ band — so stealing a car NEVER showed a
    // star). `mil` marks the military lane: sensors, not witnesses — a mask
    // doesn't beat radar. Floors/mil are read only while the V2 flag is on.
    "boosting":          { stars: 1, floor: 1, label: "Grand Theft Auto" },
    "carjacking":        { stars: 2, floor: 2, label: "Carjacking" },
    "grand-theft-police":{ stars: 3, floor: 3, label: "Stolen Police Cruiser" },
    "aircraft-hijacking":{ stars: 4, floor: 4, label: "Stolen Aircraft" },
    "grand-theft-military":{ stars: 4, floor: 4, mil: true, label: "Stolen Military Hardware" },
    "store robbery":     { stars: 2, label: "Armed Robbery" },   // shops.js fires this exact type — it was a silent no-op
    "grand-theft-aircraft":{ stars: 4, floor: 5, mil: true, label: "Stolen Military Aircraft" },
    "escaped-convict":   { stars: 3, label: "Escaped Convict" },
    "assault-officer":   { stars: 3, label: "Assaulting an Officer" },
    // a police car is the officers in it (police.js cityPoliceUnitHit): a
    // bump is the unit's own complaint, a hard ram is an attack on the crew
    "police-vehicle":    { stars: 1, label: "Hitting a Police Car" },
    "ramming-police":    { stars: 2, label: "Ramming a Police Car" },
    "murder":            { stars: 3, label: "Murder", kill: true },
    "attempted-murder":  { stars: 3, label: "Attempted Murder" },            // shot or stabbed, and he lived to say so (city/hospital.js)
    "vehicular homicide":{ stars: 3, label: "Vehicular Manslaughter", kill: true },
    "vehicular-homicide":{ stars: 3, label: "Vehicular Manslaughter", kill: true },
    "terrorism":         { stars: 4, label: "Terrorism" },   // only the SPREE path reaches 5★ now
    "_copkill":          { stars: 5, label: "Cop Killer" },
  };
  function crimeInfo(type, sev) {
    const c = CRIME[type];
    if (c) return c;
    // Unknown identifiers used to disappear silently, so a typo could disable
    // an entire crime/wanted path. Keep production play resilient but make the
    // broken contract visible once per identifier in development and audits.
    crimeInfo._warned = crimeInfo._warned || {};
    if (type && !crimeInfo._warned[type]) {
      crimeInfo._warned[type] = true;
      try { console.warn("[wanted] unknown crime id:", type); } catch (_) {}
    }
    return { stars: 0, label: "Disturbance" };   // unknown type fallback — NOT a chargeable crime
  }
  CBZ.cityCrimeTypes = Object.freeze(Object.keys(CRIME));

  function sittingPresident(x, z) {
    return !!(CBZ.isSittingPresident && CBZ.isSittingPresident(x, z));
  }
  // the ONLY thing that raises your stars: a crime gets REPORTED (a witness calls
  // it in, or a cop sees it). If you're MASKED, nobody can ID you → no stars.
  let fleetRun=null;
  function report(sev, opts) {
    opts = opts || {};
    const T = CBZ.CITY.starHeat;
    const info = crimeInfo(opts.type, sev);
    // masked (shiesty/bandana) → witnesses can't ID you… EXCEPT the military
    // lane (V2): base sensors and radar track the MACHINE, not your face.
    if (g.cityMasked && !(v2() && info.mil)) return;
    // (CUT: "🎭 A masked suspect was reported — not ID'd as you." — you can't
    // hear a stranger's phone call. The mask's [T] toggle line already taught
    // the mechanic; the stars not climbing IS the feedback.)
    // a non-crime (unknown/"Disturbance") never charges heat or grants a star —
    // and it prints NOTHING ("Disturbance reported" cut: a phone call you
    // can't hear, about nothing, going nowhere). Bail before any heat math.
    if (info.stars <= 0) return;
    const x = opts.x != null ? opts.x : CBZ.player.pos.x;
    const z = opts.z != null ? opts.z : CBZ.player.pos.z;
    // THE SITTING PRESIDENT DOES NOT GET GTA WANTED STARS. Witnessed crimes in
    // their own country cost scandal, approval and the loyalty of the police and
    // the Secret Service, and open a case in Congress (city/removal.js). Once he
    // is out of office, normal stars apply.
    if (sittingPresident(x, z)) {
      const sameEvent = (CBZ.now - lastReport.t < 4000)
        && Math.hypot(x - lastReport.x, z - lastReport.z) < 14
        && info.stars <= lastReport.stars;
      lastReport = { t: CBZ.now, x: x, z: z, stars: info.stars };
      g.heat = 0; g.wanted = 0; g.cityCopTarget = 0; g.cityCrimeLabel = null;
      // (Congress, the paper and the polls hear of it in the next frames, not in the one of the shot)
      const act = { type: opts.type, label: info.label, stars: info.stars, sev: sev, kill: !!info.kill, copKill: opts.type === "_copkill", x: x, z: z, sameEvent: sameEvent };
      const told = function () {
        if (CBZ.presidency && CBZ.presidency.onPresidentialCrime) { try { CBZ.presidency.onPresidentialCrime(act); } catch (e) {} }
        if (CBZ.cityEvent) CBZ.cityEvent("crime-reported", { crime: info.label, severity: sev, panic: Math.min(8, info.stars * 1.4), wantedPeak: 0 }, { silent: true, noWanted: true });
      };
      if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("crime.office", told))) told();
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return;
    }
    if (CBZ.jurisdiction?.report(x, z, info.stars, info.label)) return;
    let target = info.stars;
    if(opts.type==="police-bomb"){
      const t=CBZ.now||0,land=CBZ.landAt?.(x,z);
      if(!fleetRun||fleetRun.world!==g.cityWorld||fleetRun.land!==land||g.wanted<4||t<fleetRun.first||t-fleetRun.first>90000)
        fleetRun={world:g.cityWorld,land,first:t,count:0};
      if(++fleetRun.count>=3&&g.wanted>=4)target=5;
    }
    // 5★ is meant to be RARE + earned — it scrambles the gunship + airstrikes, so it
    // must be REALLY hard to reach. A single killing (even a cop) tops out at 4★;
    // only a long, sustained SPREE gets you to 5★, AND only once you've already
    // survived 4★ for a while (heat already at the 4★ floor). Cops weigh 3× a
    // civilian toward the spree (down from 5× — even a cop-kill alone caps at 4★).
    if (opts.type === "_copkill" || info.kill) {
      if (opts.type === "_copkill") g.cityCopKills = (g.cityCopKills || 0) + 1;
      else g.cityMurders = (g.cityMurders || 0) + 1;
      const spree = (g.cityMurders || 0) + (g.cityCopKills || 0) * 3;
      // 5★ requires BOTH a big spree AND that you're already deep at 4★ — never
      // popped from a single act. Otherwise the spree tops out at 4★.
      const fiveOk = spree >= 40 && (g.heat || 0) >= T[4];
      target = fiveOk ? 5 : (spree >= 12 ? 4 : 3);
    }
    lastCrimeT = CBZ.now;
    g.cityLastKnown = { x: x, z: z, t: CBZ.now };
    // is this a second witness corroborating the SAME act (close in space + time,
    // and no worse than the act already on record)? If so its per-crime gain is
    // a fraction — N onlookers to one bump don't stack into a multi-star event.
    const sameEvent = (CBZ.now - lastReport.t < 4000)
      && Math.hypot(x - lastReport.x, z - lastReport.z) < 14
      && target <= lastReport.stars;
    const prev = g.wanted | 0;
    const want = Math.max(prev, Math.min(5, target));
    // ACCUMULATE heat toward the NEXT star instead of snapping to a tier floor —
    // crimes build pressure, so climbing to 4★/5★ is a long grind while petty
    // crime still reaches 1-2★ promptly. K scales the per-crime gain by severity:
    // a single armed robbery (sev 160) ~ a 2★ band, while clawing to 4★ (3200) /
    // 5★ (12000) takes a long string of kills. A non-kill crime can NEVER push
    // heat above the top of its OWN CRIME.stars tier (so a run of muggings can't
    // sneak you to 4★); only a kill/spree carries you into the heavy tiers.
    // petty crimes (1★) barely charge; only real (2★+) acts get the full rate.
    const K = (info.stars >= 2 ? 1.6 : 0.7);
    // a corroborating witness of an act already on record only nudges the heat.
    // P6: fascism/dictatorship charges heat faster (CBZ.regimeHeatMul() ×1.4
    // while the player stands in one — city/regimes.js; guarded, defaults to 1).
    const charge = Math.max(1, sev || 1) * K * (sameEvent ? 0.25 : 1) * (CBZ.regimeHeatMul ? CBZ.regimeHeatMul() : 1);
    const gain = (g.heat || 0) + charge;
    // ceiling: climb toward just under the next star up, but a GRANTED tier must
    // always at least reach its own floor (so a target=5 spree kill can finally
    // cross the 12000 wall into 5★ instead of clamping one shy of it).
    let ceil = Math.max(T[Math.min(5, want)], T[Math.min(5, want + 1)] - 1);
    if (!(opts.type === "_copkill" || info.kill)) {
      // petty crime is capped to its OWN tier band (a run of muggings can't sneak
      // you up to 4★) — but it can still snap to the floor of the tier it earns.
      ceil = Math.min(ceil, Math.max(T[Math.min(5, info.stars)], T[Math.min(5, info.stars + 1)] - 1));
    }
    g.heat = Math.max(g.heat || 0, Math.min(ceil, gain));
    g.wanted = starsFromHeat(g.heat);
    // ---- THE FLOOR: a report snaps heat 20% INTO the crime's own tier band
    // when the police KNOW what you did. Two ways they know:
    //  • V2 THEFT: a reported theft (a single witnessed car theft charged ~96
    //    heat — below even the 1★ band — so stealing a car never showed a star).
    //  • FIRST-HAND (opts.firsthand, set by crime()): an officer saw it with his
    //    own eyes, or it was done TO the police (a cop, a cruiser and its crew).
    //    The heat ladder above is for hearsay: a civilian's phone call is weighed
    //    as pressure. An officer's own report is the charge itself, so his
    //    "Assaulting an Officer" is three stars, not the 40 heat (0★) that
    //    sev 25 x 1.6 used to come to under a 300-heat first star.
    // 20% in (not the bare threshold+1) so the earned star survives more than
    // one decay tick once you slip out of sight. Floors only fire on a report
    // that already passed the witness/mask gates, so an UNSEEN boost in an
    // empty lot still stays clean (the stealth reward).
    {
      let f = (v2() && info.floor) ? info.floor : 0;
      if (opts.firsthand && !info.ticket) f = Math.max(f, target);
      f = Math.min(5, f | 0);
      if (f > 0) {
        const pad = ((T[f + 1] || T[5] * 1.4) - T[f]) * 0.2;   // top tier: a synthetic band cap
        g.heat = Math.max(g.heat, T[f] + pad);
        g.wanted = starsFromHeat(g.heat);
      }
    }
    if (v2() && info.mil) _milTheftT = CBZ.now;   // lets forceStars escalate a military AIR theft to 5★
    // a crime reported INSIDE the base wire: the base is hostile at once
    // (city/basewatch.js — the soldiers, not a zone, own trespass)
    if (CBZ.cityBaseIncident) { try { CBZ.cityBaseIncident(x, z, opts.type); } catch (e) {} }
    // ---- BOUNTY ($ on your head): rises with every REPORTED crime, scaled by how
    // bad the reported act is. Petty (1★) reports add ~$500; a serious act several
    // thousand; a cop-killing spree (target 5) drops a big chunk each report — so a
    // sustained rampage stacks toward ~$50k+. A corroborating same-event witness
    // only nudges it (matches the heat de-stack). Hard cap so it can't run away.
    // Reads as infamy by the level/title read and is zeroed on death.
    {
      const tierPay = [0, 500, 2200, 6000, 14000, 32000];   // per-report base by GRANTED tier (want)
      let pay = tierPay[Math.min(5, Math.max(0, want))];
      // a spree kill (5★ target) or a cop-kill earns its own heavy bump on top.
      if (opts.type === "_copkill") pay += 18000;
      else if (info.kill) pay += 4000;
      pay *= (sameEvent ? 0.2 : 1);                          // de-stack multi-witness
      g.cityBounty = Math.min(250000, Math.max(0, (g.cityBounty || 0) + Math.round(pay)));
    }
    lastReport = { t: CBZ.now, x: x, z: z, stars: target };
    g.cityCrimeLabel = info.label;
    // A witness has actually finished the call. Respond to the sighting
    // they gave to dispatch, not the current position of the suspect.
    if (!sameEvent && g.wanted > 0 && opts.type === "armed-robbery")
      CBZ.cityPoliceDispatch?.(x,z,{stars:g.wanted});
    // the centre flash fires ONLY when a star is actually GAINED (that's direct
    // personal danger — the response just got heavier). A same-tier report no
    // longer prints "Reported: <crime>": you can't overhear a witness's call,
    // and the heat ring/star meter already carry the pressure.
    if (g.wanted > prev) { CBZ.city && CBZ.city.big("★".repeat(g.wanted) + " WANTED: " + info.label); tierWarn(prev); }
    if (CBZ.cityEvent) CBZ.cityEvent("crime-reported", { crime: info.label, severity: sev, panic: Math.min(8, want * 1.4), wantedPeak: g.wanted }, { silent: true, noWanted: true });
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  CBZ.cityReport = report;

  function forceStars(n) {
    if (sittingPresident()) {
      g.heat = 0; g.wanted = 0; g.cityCopTarget = 0;
      if (CBZ.presidency && CBZ.presidency.onPresidentialCrime) {
        try { CBZ.presidency.onPresidentialCrime({ type: "crisis", label: "Public Crisis", stars: Math.min(4, n | 0), sev: (n | 0) * 80 }); } catch (e) {}
      }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return;
    }
    // V2 MILITARY-AIR ESCALATION: militaryvehicles.js boards a machine as
    // cityCrime(type:"grand-theft-military") + cityForceStars(ground?3:4) — the
    // fresh mil-theft stamp plus an AIR-tier (4) force means a military
    // aircraft just left the wire ⇒ the owner-mandated hard 5★. Ground
    // hardware forces 3 and stays at its 4★ report floor; civilian aircraft
    // ("aircraft-hijacking") never stamp, so they cap at 4★ as before.
    if (v2() && n >= 4 && (CBZ.now - _milTheftT) < 800) { _milTheftT = -1e9; raiseStars(5, "Stolen Military Aircraft"); return; }
    // empire raids / wealth heat / heists can crank you to 4★ but NEVER hand a
    // free 5★ — the top star is reserved for an earned spree (see report()).
    n = Math.min(4, n);
    g.heat = Math.max(g.heat || 0, CBZ.CITY.starHeat[n] + 5);
    const prev = g.wanted | 0; g.wanted = starsFromHeat(g.heat);
    lastCrimeT = CBZ.now; g.cityLastKnown = { x: CBZ.player.pos.x, z: CBZ.player.pos.z, t: CBZ.now };
    if (g.wanted > prev) { CBZ.city && CBZ.city.big("★".repeat(g.wanted) + " WANTED"); tierWarn(prev); }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  CBZ.cityForceStars = forceStars;

  // ---- V2 PUBLIC STAR API (guard-callable by jail escape / minimap / any
  // system agent). raiseStars is the one grant primitive: "ensure at least
  // `tier` stars" as REAL heat (so it decays normally and never lowers
  // anything). Reasons naming the military (case-insensitive "military")
  // may grant the top star — every other caller clamps at 4, preserving the
  // "5★ is earned" law for ordinary scripted grants.
  function raiseStars(tier, reason) {
    if (sittingPresident()) {
      g.heat = 0; g.wanted = 0; g.cityCopTarget = 0;
      if (CBZ.presidency && CBZ.presidency.onPresidentialCrime) {
        try { CBZ.presidency.onPresidentialCrime({ type: "crisis", label: reason ? String(reason) : "Misconduct", stars: Math.min(4, tier | 0), sev: (tier | 0) * 70 }); } catch (e) {}
      }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return 0;
    }
    const maxTier = (reason && /military/i.test(String(reason))) ? 5 : 4;
    tier = Math.max(0, Math.min(maxTier, tier | 0));
    if (tier <= 0) return g.wanted | 0;
    const prev = g.wanted | 0;
    g.heat = Math.max(g.heat || 0, CBZ.CITY.starHeat[tier] + 5);
    g.wanted = starsFromHeat(g.heat);
    lastCrimeT = CBZ.now;
    if (CBZ.player && CBZ.player.pos) g.cityLastKnown = { x: CBZ.player.pos.x, z: CBZ.player.pos.z, t: CBZ.now };
    if (reason) g.cityCrimeLabel = String(reason);
    g.cityCopTarget = COP_TARGET[Math.min(5, g.wanted | 0)];
    if (g.wanted > prev) { CBZ.city && CBZ.city.big("★".repeat(g.wanted) + " WANTED" + (reason ? ": " + reason : "")); tierWarn(prev); }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return g.wanted;
  }
  CBZ.cityStars = function () { return g.wanted | 0; };
  CBZ.cityRaiseStars = raiseStars;
  CBZ.cityAddStars = function (n, reason) { return raiseStars((g.wanted | 0) + (n == null ? 1 : (n | 0)), reason); };

  // ---- SCRIPTED ARREST SETUP (campaign/director API) -------------------------
  // A scripted beat that must END IN CUFFS (the campaign's rooftop trap) cannot
  // hand-poke g.wanted/g.heat: police.js's arrest-first AI flips to LETHAL force
  // at 4★+ (and legacy flag-off cops shoot from 2★), and any stale fired-upon
  // stamp or spree memory re-escalates the responders. This puts the whole force
  // into a "close in and take them" posture:
  //   • heat is FORCED into the highest still-arrestable band (3★ arrest-first,
  //     2★ legacy) — clamped DOWN too, a prior rampage can't out-rank the script;
  //   • fired-upon stamps + spree counters get a fresh slate (the officers on
  //     this call have no reason to shoot first — yet; shooting one of them
  //     re-stamps fired-upon and lethality returns honestly);
  //   • any stale bust latch is cleared so the scripted CBZ.cityBust always fires.
  // opts: { stars, heat, reason }. Returns the stars actually granted.
  CBZ.cityForceArrestSetup = function (opts) {
    opts = opts || {};
    const T = CBZ.CITY.starHeat;
    // police.js defaults CITY_ARREST_FIRST true; mirror that read here.
    const arrestFirst = !(CBZ.CONFIG && CBZ.CONFIG.CITY_ARREST_FIRST === false);
    const cap = arrestFirst ? 3 : 2;
    const want = Math.max(1, Math.min(cap, opts.stars != null ? (opts.stars | 0) : cap));
    let heat = opts.heat != null ? +opts.heat : T[want] + 5;
    heat = Math.max(T[want] + 1, Math.min(T[Math.min(5, cap + 1)] - 1, heat));
    g.heat = heat;
    g.wanted = starsFromHeat(g.heat);
    g._copsFiredUponT = 0; g._copWoundT = 0;          // arrest posture, not payback
    g.cityMurders = 0; g.cityCopKills = 0;            // spree memory would re-escalate
    g.busted = false; busting = false;                // a stale latch would eat the scripted bust
    lastCrimeT = CBZ.now;
    if (CBZ.player && CBZ.player.pos) g.cityLastKnown = { x: CBZ.player.pos.x, z: CBZ.player.pos.z, t: CBZ.now };
    if (opts.reason) g.cityCrimeLabel = String(opts.reason);
    g.cityCopTarget = COP_TARGET[Math.min(5, g.wanted | 0)];
    CBZ.city && CBZ.city.big("★".repeat(Math.max(1, g.wanted)) + " WANTED" + (opts.reason ? ": " + opts.reason : ""));
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return g.wanted;
  };
  CBZ.cityCopKilled = function () { report(9999, { type: "_copkill", x: CBZ.player.pos.x, z: CBZ.player.pos.z }); };

  // THE LAW (city/law.js, over CBZ.brain): who saw it, who heard it, and the
  // witness reports that come back from brain.social all go through there.
  const LAW = CBZ.cityLaw;
  LAW.bindWanted({
    report: function (sev, opts) { report(sev, opts); },
    npcOffense: function (ped, heat, type) { if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, heat, type); },
  });

  // you committed a crime. This does NOT raise stars by itself — it tags
  // witnesses, who CALL IT IN after a beat of panic (→ report()). A cop who sees
  // it radios immediately; opts.instant reports now (used for face-to-face acts).
  function crime(amount, opts) {
    opts = opts || {}; if (CBZ.gangMansion && CBZ.player && CBZ.player.pos) CBZ.gangMansion.crime(opts.type, opts.x != null ? opts.x : CBZ.player.pos.x, opts.z != null ? opts.z : CBZ.player.pos.z);      // (whose house was it?)
    // A GUNSHOT IS HEARD BEFORE IT IS JUDGED: every officer and bystander in
    // earshot gets it through brain.perception.noise, mask and uniform or not.
    // (Player gunfire from fpsmode/combat/aircraft all arrives here as
    // "shots-fired", which makes this the player's one noise door.)
    if (opts.type === "shots-fired") {
      CBZ.cityGunshot(opts.x != null ? opts.x : CBZ.player.pos.x, opts.z != null ? opts.z : CBZ.player.pos.z, CBZ.city && CBZ.city.playerActor, opts.suppressed ? 14 : 55);
      if (CBZ.warVolunteer && CBZ.warVolunteer.duty()) return;         // (at the front, with the rifle his country gave him: nobody rings the police)
    }
    // THE PRESIDENT KILLED SOMEBODY: the body is counted once, whoever rings it in (city/removal.js); a gunman who came for him
    // is no crime of his
    if (opts.victim) {
      const v = opts.victim; opts = Object.assign({}, opts); delete opts.victim;
      if (CBZ.removal && sittingPresident(v.pos && v.pos.x, v.pos && v.pos.z) && !CBZ.removal.body(v, { cop: opts.type === "_copkill", armed: !!opts.armed })) return;
    }
    // ---- V2 THEFT TIERS: vehicles.js fires every player car entry as a flat
    // cityCrime(60, "gta"). The cityEnterVehicle wrap below stamps _theftCtx
    // with what the door ACTUALLY was — a parked boost stays a witnessed 1★
    // misdemeanor, dragging a driver out is a face-to-face 2★ (the victim IS
    // the witness → instant), and a police cruiser is a 3★ (an occupied one
    // radios in immediately). Legacy behavior when the flag is off.
    if (v2() && _theftCtx && opts.type === "gta") {
      const t = _theftCtx; _theftCtx = null;   // consume — one theft, one charge
      opts = Object.assign({}, opts);
      if (t.police) { opts.type = "grand-theft-police"; amount = Math.max(amount, 130); if (t.occupied) opts.instant = true; }
      else if (t.occupied) { opts.type = "carjacking"; amount = Math.max(amount, 120); opts.instant = true; }
      else { opts.type = "boosting"; opts.instant = true; }
    }
    // V2 double-fire guard: a re-fired theft of the same type inside the window
    // (board/eject glitches, double interact) charges nothing.
    if (v2()) {
      const inf = CRIME[opts.type];
      if (inf && inf.floor) {
        if (inf.mil) _milTheftT = CBZ.now;   // stamp BEFORE any gate — radar saw the machine move
        const cd = +CBZ.CONFIG.WANTED_THEFT_COOLDOWN || 0;
        if (CBZ.now - (_theftCoolT[opts.type] || -1e9) < cd) return;
        _theftCoolT[opts.type] = CBZ.now;
      }
    }
    // THE UNIFORM READS (outfits.js §DISGUISE). Two KINDS of uniform, and the
    // difference matters — it is the whole reason this is not one rule:
    //
    //  AUTHORITY (police, army): the badge buys the benefit of the doubt.
    //    Civilians don't call the law on "an officer" doing minor work. This
    //    is the original cop rule, unchanged in behaviour and now asked
    //    org-agnostically, so a stolen army uniform finally works too.
    //
    //  ACCESS (a flight attendant's, a dockhand's, a guard's): buys you
    //    THROUGH doors, never ABOVE the law. A cashier's tunic does not make
    //    mugging somebody look like work. What it does buy is ANONYMITY —
    //    a witness describes the uniform, not the face — so it is a partial
    //    mask, in the same spirit as g.cityMasked but honest about being
    //    weaker than one. Getting the strong version here would have been the
    //    "disguise that always works" the design explicitly refuses.
    //
    // Either way VIOLENCE blows the costume, and a manhunt at 2★+ outranks any
    // of it (cityDisguiseTrust owns that rule for every org at once).
    const _dTrust = CBZ.cityDisguiseTrust;
    const _authority = _dTrust ? (_dTrust("police") || _dTrust("army")) : (CBZ.cityOutfitCopTrust && CBZ.cityOutfitCopTrust());
    let _ownCop = null;   // the officer who watched "an officer" throw it: he is the witness, whichever way his cone was turned
    if (_authority) {
      // a blow thrown in view of the org you wear is no police work: it blows the cover and is the assault it is
      const _own = amount < 60 && /assault/.test(opts.type || "") && CBZ.cityDisguiseOrgWitness ? CBZ.cityDisguiseOrgWitness() : null;
      if (amount >= 60 || _own) {
        // (only when somebody is near enough to see WHO did it: outfits.js's
        // own 22 m. A shot from a roof across the base burns nobody's uniform;
        // the men hunting the shooter still have to work out which of them it is.)
        if (_own && CBZ.cityDisguiseBlow) { CBZ.cityDisguiseBlow(_own); if (_own.kind === "cop" && !_own.dead) _ownCop = _own; }
        else if (CBZ.cityDisguiseWitness && !CBZ.cityDisguiseWitness()) { if (CBZ.cityDisguiseUnseenAct) CBZ.cityDisguiseUnseenAct(); }
        else if (CBZ.cityDisguiseBlow) CBZ.cityDisguiseBlow(null, "That's no officer!");
        else if (CBZ.cityOutfitBlow) CBZ.cityOutfitBlow();
        amount = Math.round(amount * (CBZ.cityOutfitHeatMult ? CBZ.cityOutfitHeatMult() : 1.5));
      } else return;   // minor crime in uniform: witnesses saw "police work"
    } else if (_dTrust && _dTrust(null)) {
      // an ACCESS disguise: they saw a uniform do it, not you.
      if (amount >= 60 && CBZ.cityDisguiseBlow) CBZ.cityDisguiseBlow(null, "It was one of the staff!");
      amount = Math.round(amount * 0.55);
    }
    const x = opts.x != null ? opts.x : CBZ.player.pos.x;
    const z = opts.z != null ? opts.z : CBZ.player.pos.z;
    // the police of this country have been told, or paid, to look away from you (city/laws.js)
    if (CBZ.laws && amount > 0) amount = Math.max(1, Math.round(amount * CBZ.laws.seen(x, z)));
    // (the paper, the streets' nerves and the tally hear of it in the next frame: 20 to 30 ms of the frame of the act, looks/tour/sh)
    const act = { crime: (CRIME[opts.type] && CRIME[opts.type].label) || opts.type || "crime", type: opts.type || "", you: true, severity: amount, x, z, panic: Math.min(5, amount / 40) }, tell = function () { if (CBZ.cityEvent) CBZ.cityEvent("crime", act, { silent: true, noWanted: true }); };
    if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("crime.event", tell))) tell();
    // opts.law: the act was done to / in front of an officer by the caller's
    // own knowledge (a gun stop, a blow on a cop, a hit on a crewed cruiser)
    if (opts.instant) { report(amount, opts.law ? firsthand(opts) : opts); return; }
    // WITNESSES are brain.social's (cityTagWitnesses is the street's one door
    // into social.crime, city/brain_city.js): every body that could see or,
    // for a loud crime, hear it picks flee/film/report/intervene by its own
    // personality; a reporter's call lands in city/law.js's subscriber once
    // it's actually made, goes through dispatch, and only then raises stars,
    // at the witness's LAST SIGHTING of you.
    if (CBZ.netIncident?.(opts.type,x,z,amount)) return;
    if (CBZ.cityTagWitnesses) CBZ.cityTagWitnesses(x, z, amount, opts.type);
    // an OFFICER who saw it (brain perception: his cone, his light, no wall)
    // radios it in on the spot and opens the ladder on you himself.
    // For the sitting President, the incident reports into political/institutional
    // consequences rather than a street arrest ladder (cops only fight back in
    // self-defense if directly attacked).
    // An officer in a passing cruiser counts: copWitness asks the crews too
    // (police.js cityPoliceUnits), and a crew that saw it lights up and comes.
    const eye = LAW.copWitness(x, z) || _ownCop;
    if (eye) {
      report(amount, firsthand(opts));
      if (!sittingPresident(x, z)) {
        if (eye.kind === "cop") { if (CBZ.cityCopSawCrime) CBZ.cityCopSawCrime(eye); }
        else if (CBZ.cityPoliceUnitSaw) CBZ.cityPoliceUnitSaw(eye);
      }
    }
  }
  function firsthand(opts) { const o = Object.assign({}, opts); o.firsthand = true; return o; }

  // ---- V2: see the door for what it is. vehicles.js (loads after us) owns
  // CBZ.cityEnterVehicle and ejects the driver BEFORE it fires the "gta" crime,
  // so occupancy is unreadable by the time crime() runs. This wrap (the
  // cityKillPlayer lazy-wrap pattern below) captures occupied/police at the
  // door handle and hands it to crime() via _theftCtx. Idempotent, flag-guarded.
  function wrapEnterVehicle() {
    if (typeof CBZ.cityEnterVehicle !== "function") return false;   // not loaded yet → retry
    if (CBZ.cityEnterVehicle._starsWrapped) return true;
    const orig = CBZ.cityEnterVehicle;
    const wrapped = function (car) {
      if (!v2() || !car || car.stolen || car.owned || car.player) return orig.apply(this, arguments);
      _theftCtx = { occupied: !!car.npcDriver, police: !!(car._patrolCar || car.cop || car.police) };
      try { return orig.apply(this, arguments); } finally { _theftCtx = null; }
    };
    // copy EVERY *Wrapped marker forward (the explosion-wrapper law) so other
    // modules' idempotence guards (e.g. modshop's _modPerfWrapped) survive us.
    for (const k in orig) { if (/Wrapped$/.test(k)) wrapped[k] = orig[k]; }
    wrapped._starsWrapped = true;
    CBZ.cityEnterVehicle = wrapped;
    return true;
  }
  if (!wrapEnterVehicle()) { const ivEV = setInterval(function () { if (wrapEnterVehicle()) clearInterval(ivEV); }, 0); }

  function addHeat(n) {
    if (n > 0 && sittingPresident()) { g.heat = 0; g.wanted = 0; g.cityCopTarget = 0; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return; }
    g.heat = Math.max(0, (g.heat || 0) + n); g.wanted = starsFromHeat(g.heat); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // what he says with the cuffs on: what it is for, and what comes of it ("It's a ticket, relax", to a man who had tried to buy him)
  function arrestLine(sc) {
    const l = String(g.cityCrimeLabel || "").trim(), what = l && !/^(arrested|charges pending)$/i.test(l) ? " " + l + "." : "";
    return "You're under arrest." + what + (sc.petty ? " You pay, you walk." : " You're going to County.");
  }
  function clearWanted() { g.heat = 0; g.wanted = 0; g.cityMurders = 0; g.cityCopKills = 0; g.cityCrimeLabel = null; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }

  // ---- DISGUISE: pull a mask up and witnesses can't ID you (no stars). [T] ----
  addEventListener("keydown", function (e) {
    if (e.repeat || !econ() || g.state !== "playing") return;
    if ((e.key || "").toLowerCase() !== "t") return;
    e.preventDefault();
    g.cityMasked = !g.cityMasked;
    if (CBZ.city && CBZ.city.note) CBZ.city.note(g.cityMasked ? "Mask up, witnesses can't ID you." : "Mask off, your face is showing.", 1.8);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  });
  // talk your stars DOWN by `levels` (a bought alibi) without fully clearing them
  CBZ.cityReduceWanted = function (levels) {
    const to = Math.max(0, (g.wanted | 0) - (levels || 1));
    g.heat = to === 0 ? 0 : (CBZ.CITY.starHeat[to] + 1);
    g.wanted = starsFromHeat(g.heat);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  };

  // ============================================================
  //  BOUNTIES_V2 — HITMAN CONTRACTS (owner: "wanted posters that spawn a
  //  mission to find and kill… bounties given to a hitman… some MASSIVE
  //  bounties"). A live BOARD of open contracts on real city NPCs — gang
  //  bosses & lieutenants, corrupt company owners, tycoons, and the world's
  //  own rollBounty fugitives — with an occasional MASSIVE $1M+ contract on
  //  the richest eligible mark (ties into ECONOMY_V2's cityNetWorthOf).
  //
  //  THE TRICK THAT KEEPS THIS SMALL: peds.js ALREADY pays out ped.bounty on
  //  a player kill (cash + "BOUNTY CLAIMED" + respect, clears the bounty,
  //  paid once) AND exempts a bountied ped from crowd recycling AND floats a
  //  ☠ tag over them. So accepting a contract just stamps ped.bounty/
  //  bountyTag on the target and the engine does kill-detection, payout and
  //  keep-alive for free. Completion is read back as "target dead + bounty
  //  cleared" (only a player kill clears it); "dead but bounty intact" means
  //  someone else got them → contract failed. NO cityKillPed wrap needed —
  //  and no double payout, because completion here never calls addCash.
  //
  //  ONE contract active at a time (one unambiguous waypoint, mirrors the
  //  campaign's single-mission model, no competing map pins). The board may
  //  OFFER several. CBZ.bountyFromPoster(poster) is the props-side entry:
  //  interacting with a wanted poster accepts the nearest/best open offer.
  //  The contract record is MODULE-LOCAL, never on g — it holds a live ped
  //  reference (circular three.js graph) that must not enter serialization.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.BOUNTIES_V2 == null) CBZ.CONFIG.BOUNTIES_V2 = true;
  function bountiesOn() { return !!(CBZ.CONFIG && CBZ.CONFIG.BOUNTIES_V2); }
  let contract = null;          // { id, tag, reward, target, targetName, expireT, pingT, lastSeen, massive, _weSetBounty }
  let bountyBoard = [];         // open offers: { id, kind, tag, reward, ref, name, massive, _weSetBounty }
  let bountyCooldown = 0;       // seconds until the board deals again after a close
  let boardT = 0, offerSeq = 1;
  let _bs = 777001;             // local LCG (runtime mission state — never world-build input)
  function brng() { _bs = (_bs * 1103515245 + 12345) & 0x7fffffff; return _bs / 0x7fffffff; }

  function bNotify(text) {
    try {
      if (CBZ.phoneNotify) { CBZ.phoneNotify({ from: "BLKLST", app: "contracts", text: text }); return; }
    } catch (e) {}
    if (CBZ.city && CBZ.city.note) CBZ.city.note(text, 3);
  }
  function bMoney(n) { return "$" + Math.round(n || 0).toLocaleString(); }
  function districtNameAt(x, z) {
    const e = CBZ.cityEcon;
    return (e && e.districtAt && e.districtName) ? e.districtName(e.districtAt(x, z)) : "the city";
  }
  // gigs/jobs own the shared map pin while active — the contract ping yields.
  function waypointBusy() { return !!(g.cityJob || g.cityGig); }
  function contractWaypoint(t) {
    if (waypointBusy()) return;
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(t.pos.x, t.pos.z, "" + (t.name || "MARK")); } catch (e) {} }
  }
  function dropContractWaypoint() {
    if (waypointBusy()) return;   // never clear a gig's pin
    if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) { try { CBZ.fullMap.clearWaypoint("city"); } catch (e) {} }
  }

  // a ped we may put a contract on: live, in the world, not the player's
  // people, not already carrying OUR contract, not a scripted campaign target.
  function contractable(p) {
    if (!p || p.dead || p.isPlayer || p.vendor || p.companion || p.recruited) return false;
    if (p._campaignTarget || p._contractId) return false;
    if (p.protectGang === "player" || p.gang === "player") return false;
    return true;
  }
  function pushOffer(kind, p, reward, tag, massive) {
    if (!p || reward < 1000) return;
    for (let i = 0; i < bountyBoard.length; i++) if (bountyBoard[i].ref === p) return;   // one offer per head
    bountyBoard.push({ id: "bo" + (offerSeq++), kind: kind, tag: tag, reward: Math.round(reward), ref: p, name: p.name || tag, massive: !!massive, _weSetBounty: !(p.bounty > 0) });
    if (massive) {
      const dk = districtNameAt(p.pos.x, p.pos.z);
      if (CBZ.cityFeed) { try { CBZ.cityFeed("Word on the street: a " + bMoney(reward) + " contract is out on " + (p.name || "a big name") + " (" + dk + ")", "#ff6a5e"); } catch (e) {} }
    }
  }
  // top the board up to 5 open offers from live city sources (throttled ~4s)
  function topUpBoard() {
    // drop stale offers (dead/despawned/claimed heads)
    for (let i = bountyBoard.length - 1; i >= 0; i--) {
      const o = bountyBoard[i];
      // (a far record on a phone, city/peds.js `_dormant`, is still in the world)
      if (!o.ref || o.ref.dead || (CBZ.cityPeds && !o.ref._dormant && CBZ.cityPeds.indexOf(o.ref) < 0)) bountyBoard.splice(i, 1);
    }
    if (bountyBoard.length >= 5) return;
    const peds = CBZ.cityPeds || [];
    let hasMassive = contract && contract.massive ? 1 : 0;
    for (let i = 0; i < bountyBoard.length; i++) if (bountyBoard[i].massive) hasMassive++;
    // 1) adopt the world's own fugitives (rollBounty peds) — their price IS the reward
    for (let i = 0; i < peds.length && bountyBoard.length < 5; i++) {
      const p = peds[i];
      if (p && p.bounty > 0 && contractable(p)) pushOffer("fugitive", p, p.bounty, p.bountyTag || "WANTED", p.bounty >= 1000000);
    }
    // 2) gang bosses / lieutenants (crime-war contracts)
    const gangs = CBZ.cityGangs || [];
    for (let i = 0; i < gangs.length && bountyBoard.length < 5; i++) {
      const gn = gangs[i];
      if (!gn || gn.isPlayer || gn.absorbed) continue;
      if (gn.boss && contractable(gn.boss) && brng() < 0.35) pushOffer("boss", gn.boss, 80000 + brng() * 170000, "GANG BOSS");
      else if (gn.members) {
        for (let j = 0; j < gn.members.length; j++) {
          const m = gn.members[j];
          if (m && (m.rank === "lt" || m.rank === "enforcer") && contractable(m) && brng() < 0.2) { pushOffer("lt", m, 25000 + brng() * 55000, "LIEUTENANT"); break; }
        }
      }
    }
    // 3) corrupt money: company owners + tycoons — priced off their REAL worth
    //    (ECONOMY_V2), so the MASSIVE contracts land on the ultra-rich.
    for (let i = 0; i < peds.length && bountyBoard.length < 5; i++) {
      const p = peds[i];
      if (!contractable(p)) continue;
      if (p.isCompanyOwner && brng() < 0.25) {
        const nw = CBZ.cityNetWorthOf ? CBZ.cityNetWorthOf(p) : 5e6;
        pushOffer("owner", p, Math.min(500000, Math.max(50000, nw * 0.005)), "CORRUPT EXEC");
      } else if (p._milli && brng() < 0.18) {
        const nw = CBZ.cityNetWorthOf ? CBZ.cityNetWorthOf(p) : 5e6;
        const massive = !hasMassive && nw >= 100e6 && brng() < 0.5;   // the rare ultra-rich head
        if (massive) hasMassive = 1;
        pushOffer("tycoon", p, Math.min(massive ? 5000000 : 2000000, Math.max(50000, nw * (massive ? 0.02 : 0.01))), massive ? "HIGH-VALUE CONTRACT" : "TYCOON", massive);
      }
    }
  }

  function stampTarget(o) {
    const t = o.ref;
    if (!t || t.dead || !contractable(t)) return null;
    if (t.bounty > 0) o._weSetBounty = false;              // adopt a world fugitive's own price
    else { t.bounty = Math.round(o.reward); o._weSetBounty = true; }
    t.bountyTag = o.tag;
    t._contractId = o.id;
    return t;
  }
  function clearOurBounty(c) {
    const t = c && c.target;
    if (t) { if (c._weSetBounty) { t.bounty = 0; t.bountyTag = null; } t._contractId = null; }
  }
  // `told`: somebody said it to your face (a desk), so the phone does not say it again
  function acceptContract(o, told) {
    const t = stampTarget(o);
    if (!t) { if (!told) bNotify("Couldn't get a fix on the target. Check the board again later."); return null; }
    const dk = districtNameAt(t.pos.x, t.pos.z);
    contract = {
      id: o.id, kind: o.kind, tag: o.tag, reward: (t.bounty | 0) || o.reward, target: t,
      targetName: t.name || o.tag, expireT: CBZ.now + 8 * 60 * 1000, pingT: 12,
      lastSeen: { x: t.pos.x, z: t.pos.z }, massive: !!o.massive, _weSetBounty: o._weSetBounty,
    };
    for (let i = bountyBoard.length - 1; i >= 0; i--) if (bountyBoard[i].id === o.id) bountyBoard.splice(i, 1);
    contractWaypoint(t);
    if (!told) bNotify("Contract accepted: " + contract.targetName + " (" + bMoney(contract.reward) + "), last seen in " + dk + ". The map ping refreshes as they move.");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return contract;
  }
  function completeContract() {
    const c = contract; if (!c) return;
    // peds.js already PAID the cash + announced "BOUNTY CLAIMED" — bookkeeping only here.
    if (CBZ.cityFeed) { try { CBZ.cityFeed("Contract fulfilled: " + c.targetName + ", +" + bMoney(c.reward), "#7ed957"); } catch (e) {} }
    if (CBZ.city) CBZ.city.addRespect(c.reward >= 1000000 ? 20 : 6);
    // CONSEQUENCE: a sanctioned hit on a KNOWN CRIMINAL earns a partial pardon
    // ("the law looks the other way"); murdering a respectable tycoon/exec
    // does NOT — the witnesses saw a murder and you stay hot.
    const sanctioned = /WANTED|FUGITIVE|DANGEROUS|BOSS|LIEUTENANT/i.test(c.tag || "");
    if (sanctioned && CBZ.cityReduceWanted) CBZ.cityReduceWanted(1);
    bNotify("Contract paid: " + bMoney(c.reward) + "." + (sanctioned ? " The police let it go this time." : ""));
    dropContractWaypoint();
    contract = null; bountyCooldown = 90;
  }
  function failContract(why) {
    const c = contract; if (!c) return;
    clearOurBounty(c);
    dropContractWaypoint();
    bNotify("Contract failed: " + why + ".");
    if (CBZ.cityFeed) { try { CBZ.cityFeed("Contract failed: " + why, "#ff8a8a"); } catch (e) {} }
    contract = null; bountyCooldown = 60;
  }
  function pingContract(manual) {
    const c = contract, t = c && c.target;
    if (!t || t.dead) return;
    c.lastSeen = { x: t.pos.x, z: t.pos.z };
    contractWaypoint(t);
    if (manual) bNotify("Ping: " + c.targetName + " last seen in " + districtNameAt(t.pos.x, t.pos.z) + ".");
  }
  // the per-frame contract brain — folded into the existing order-33 tick below
  function bountyTick(dt) {
    if (!bountiesOn() || g.mode !== "city") return;
    if (bountyCooldown > 0) bountyCooldown -= dt;
    boardT -= dt;
    if (boardT <= 0) { boardT = 4; try { topUpBoard(); } catch (e) {} }
    const c = contract; if (!c) return;
    const t = c.target;
    if (t && (t.dead || (t.bounty | 0) === 0)) {
      // price gone ⇒ it was paid to you: he is dead (peds.js), or in a cell (restrain.js turnIn); intact ⇒ somebody else got him
      if ((t.bounty | 0) === 0) { if (t.dead || t.restraint || t._custody || t._custodyExit) completeContract(); else failContract("nobody is looking for them any more"); }
      else { t.bounty = 0; t.bountyTag = null; failContract("someone else got to them first"); }
      return;
    }
    // (a mark who is a far record on a phone, city/peds.js, is made whole: the
    // trail is warm, he is only out of sight)
    if (t && t._dormant && CBZ.cityPersonWake) CBZ.cityPersonWake(t);
    if (!t || (CBZ.cityPeds && CBZ.cityPeds.indexOf(t) < 0)) { failContract("the trail went cold"); return; }
    if (CBZ.now >= c.expireT) { failContract("the contract expired"); return; }
    c.pingT -= dt;
    if (c.pingT <= 0) { c.pingT = 12; pingContract(false); }
  }

  // ---- public surface --------------------------------------------------------
  // The props agent wires wanted-poster interaction to this: accept the best
  // open contract (bias: nearest offer to the poster). `poster` may be a lot,
  // a prop record, a position, or nothing at all — read defensively.
  CBZ.bountyFromPoster = function (poster) {
    if (!bountiesOn() || g.mode !== "city") return null;
    if (contract) {
      bNotify("You've already got a live contract: " + contract.targetName + " (" + bMoney(contract.reward) + "). Finish it or let it expire.");
      pingContract(true);
      return contract;
    }
    if (bountyCooldown > 0) { bNotify("The board's quiet right now. Check back soon."); return null; }
    try { topUpBoard(); } catch (e) {}
    if (!bountyBoard.length) { bNotify("Just old paper, nothing active on this one."); return null; }
    const px = (poster && typeof poster.x === "number") ? poster.x : (poster && poster.pos && typeof poster.pos.x === "number") ? poster.pos.x : (CBZ.player ? CBZ.player.pos.x : 0);
    const pz = (poster && typeof poster.z === "number") ? poster.z : (poster && poster.pos && typeof poster.pos.z === "number") ? poster.pos.z : (CBZ.player ? CBZ.player.pos.z : 0);
    // MASSIVE contracts headline the poster; otherwise the biggest purse near it
    let best = null, bs = -1;
    for (let i = 0; i < bountyBoard.length; i++) {
      const o = bountyBoard[i];
      if (!o.ref || o.ref.dead) continue;
      const d = Math.hypot(o.ref.pos.x - px, o.ref.pos.z - pz);
      const s = (o.massive ? 1e9 : 0) + o.reward - d * 20;
      if (s > bs) { bs = s; best = o; }
    }
    return best ? acceptContract(best) : null;
  };
  // one offer off the board, by its id (a law office's desk, a bondsman: city/civic.js)
  CBZ.cityContractTake = function (id) {
    if (!bountiesOn() || contract) return null;
    const o = bountyBoard.find(function (q) { return q.id === id; });
    return o ? acceptContract(o, true) : null;
  };
  CBZ.cityContract = function () { return contract; };
  CBZ.cityContracts = function () { return bountyBoard.slice(); };
  CBZ.cityContractPing = function () { if (contract) pingContract(true); };
  CBZ.cityContractAbandon = function () { if (contract) failContract("abandoned"); };

  // ============================================================
  //  THE TAKE — the city side of CBZ.arrest.take (systems/arrest.js).
  //  Owner: "when I get handcuffed it's almost like a cutscene... I'm
  //  getting handcuffed too easily." An arrest the world makes is now HANDS
  //  ON YOU: the officer walks up and takes your arm (your controls are yours
  //  until he does: walk off and he missed), the cuffs go on one wrist then
  //  the other while you can still fight them, and only a closed pair of
  //  cuffs starts the arc (bust with opts.take). The escort to the car is
  //  the same take: pull away, drop your weight, a crewmate can jump him.
  //  Tear out of it and you are loose IN CUFFS, with a resisting charge.
  // ============================================================
  function nearestCop(r) {
    const P = CBZ.player;
    if (!P) return null;
    let best = null, bd = r || 14;
    for (const c of CBZ.cityCops || []) {
      if (!c || c.dead || c.ko > 0 || c._airPilot || c._swatPassenger) continue;
      const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function resisting(x, z, heat) {
    if (CBZ.cityCrime) { try { CBZ.cityCrime(heat || 60, { instant: true, x: x, z: z, type: "resisting" }); } catch (e) {} }
  }
  CBZ.cityArrestTake = function (cop, opts) {
    opts = opts || {};
    if (!opts.scripted && sittingPresident()) return false;   // street cops cannot cuff the sitting President
    const AR = CBZ.arrest;
    // no officer, no arrest: an arrest is a pair of hands (never a bust from
    // nowhere; that was the "phantom handcuffed")
    if (!cop || cop.dead) return false;
    if (!AR || !AR.take) { bust({ cop: cop, peaceful: !opts.violent, arc: opts.arc, take: null, _noTake: true }); return true; }
    const live = AR.active();
    if (live) return live;
    if ((busting || g.busted) && !opts.arcWalk) return true;   // the arc has you (its own walk-in asks with arcWalk)
    const P = CBZ.player;
    // in a car (driving or riding): pursued, never cuffed through the glass
    if (P && P.driving) return false;
    if (AR.playerInVehicle && AR.playerInVehicle()) return false;
    // a man giving himself up puts his hands up BEFORE the hands come (the
    // take refuses a man on his feet who has not given up)
    if (opts.surrender && CBZ.playerChar) CBZ.playerChar.handsUp = true;
    const h = AR.take(cop, {
      behind: !!opts.grab, pinned: !!opts.pinned,
      walk: WALK_SPD,
      crew: function () { return CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : []; },
      // where the escort walks you: the arc sets it (the cruiser door, the gate, the desk)
      to: function () { return arrestScene && arrestScene._goal ? arrestScene._goal : null; },
      // stuck against a wall or a crowd: clear the way, re-plan, try the far door
      onStall: function (hh) { stalled(hh); },
      onCuffed: function (hh) {
        if (opts.arcWalk || (arrestScene && arrestScene.take === hh)) return;    // the arc's own walk-in
        if (CBZ.playerChar) CBZ.playerChar.handsUp = false;
        bust({ cop: hh.officer, peaceful: !opts.violent, take: hh, arc: opts.arc });
      },
      onEscaped: function (hh) {
        // tore out of his hands before the second cuff closed
        if (CBZ.citySay) { try { CBZ.citySay(hh.officer, "He's resisting!", "#9fc3ff", { secs: 1.8, force: true }); } catch (e) {} }
        resisting(P ? P.pos.x : 0, P ? P.pos.z : 0, 60);
      },
      onBroke: function (hh, why) {
        const sc = arrestScene;
        // ONLY A STRUGGLE IS BREAKING LOOSE. An escort that ended any other
        // way (his officer shot dead beside him, the walk verb interrupted or
        // never started) was the arc quietly dropping a man in cuffs and
        // filing it as resisting: the collar fell through on the pavement
        // (and, in a gunfight, the next round found a man stood there with
        // his hands up). The arc keeps him: its own walk takes over, with
        // the nearest other officer if his own is down; with nobody near he
        // is loose in the cuffs, which is not a crime of his.
        if (why !== "struggle" && sc && !sc.finished && (sc.take === hh || !sc.take)) {
          sc.take = null; sc._goal = null;
          const c = sc.cop && !sc.cop.dead && !(sc.cop.ko > 0) ? sc.cop : nearestCop(26);
          if (c) { sc.cop = c; c._arrestingPlayer = true; return; }
          abortArc("broke");
          return;
        }
        // out of the escort, still in cuffs: the arc is off, the charge is on
        if (sc && (sc.take === hh || !sc.take)) abortArc("broke");
        resisting(P ? P.pos.x : 0, P ? P.pos.z : 0, 90);
      },
    });
    if (h && opts.surrender && CBZ.playerChar) CBZ.playerChar.handsUp = true;
    return h || false;
  };

  // ---- BUST: cuffed by police → off to the jail (escape) game ----
  // opts.bigLabel / opts.note (city/origins.js, the EXEC fraud arrest): an
  // optional custom big-text + overlay sub-line for a scripted bust that
  // isn't the generic wanted-star cuffing (e.g. "BUSTED — SECURITIES FRAUD").
  // Both default to the existing generic text when omitted — fully backward
  // compatible with every other bust() caller.
  function bust(opts) {
    opts = opts || {};
    const scriptedPre = opts.arc === false || !!opts.bigLabel || !!opts.note;
    if (!scriptedPre && sittingPresident()) return;           // sitting President is removed by impeachment/warrant, not petty street cuffs
    // a real pair of cuffs just closed (opts.take) with no scene running: the
    // latch is stale (an arc torn down by a mode change, a booking that never
    // cleared it) and must not eat this arrest. Before, it did: the cuffs
    // stayed on, the escort had nowhere to walk you, and every unit on the
    // street closed in and stood there.
    if (busting || g.busted) {
      if (!(opts.take && (!arrestScene || arrestScene.finished))) return;
      busting = false; g.busted = false;
    }
    // AN ARREST THE WORLD MADE IS HANDS ON YOU, OR IT IS NOTHING. With no
    // cuffs on yet this is a take (he walks up and cuffs you; the arc starts
    // when the cuffs close and comes back through here with opts.take). If
    // the take cannot happen (nobody near enough, you are in a car, on your
    // feet and not giving up, a wall between you) there is NO arrest. This
    // used to fall through to the hands-up/cuff scene below with the nearest
    // cop up to 14 m away, and the cuffs closed in 0.16 s by themselves:
    // the owner's "phantom handcuffed". Only an authored beat (the campaign's
    // collar, the exec-fraud opening, the menu's "turn yourself in") skips
    // the take, and it says so (opts.arc === false / bigLabel / note).
    const scripted0 = opts.arc === false || !!opts.bigLabel || !!opts.note;
    if (!opts.take && !scripted0 && !opts._noTake) {
      if (CBZ.player && CBZ.player.driving) return;
      if (CBZ.arrest && CBZ.arrest.take) {
        if (CBZ.arrest.active()) return;
        const near = opts.cop && !opts.cop.dead ? opts.cop : nearestCop(6);
        if (near) CBZ.cityArrestTake(near, { violent: !opts.peaceful, surrender: !!opts.peaceful });
        return;
      }
    }
    busting = true; g.busted = true;
    const P = CBZ.player;
    if (P && P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} }
    if (P) { P._cityArrested = true; P.speed = 0; }
    if (CBZ.playerChar && !opts.take) { CBZ.playerChar.handsUp = true; CBZ.playerChar.cuffed = false; }
    // Prefer the officer who made contact; cooperative/scripted arrests still
    // pick the nearest real officer instead of inventing an invisible captor.
    let cop = opts.cop || null;
    if (!cop && P) {
      let bd = 14;
      for (const c of CBZ.cityCops || []) {
        if (!c || c.dead) continue;
        const d = Math.hypot(c.pos.x - P.pos.x, c.pos.z - P.pos.z);
        if (d < bd) { bd = d; cop = c; }
      }
    }
    if (cop) {
      cop._arrestingPlayer = true; cop.curTarget = null; cop.npcTarget = null;
      cop.sees = true; cop.speed = 0; cop.state = "arrest";
    }
    // A SCRIPTED ARREST KEEPS THE SCRIPT. The campaign's rooftop collar and
    // city/origins.js's exec-fraud opening are authored beats that supply their
    // own big-text/sub-line and expect the short pose + straight transfer; the
    // arc is for arrests the WORLD produced. `opts.arc === false` is the
    // explicit opt-out for anything written later.
    const scripted = scripted0 || !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive());
    // A PETTY COLLAR STAYS IN THE CITY. Every arrest used to end in the prison
    // escape MODE (via County), so a first-minute mugging threw you out of the
    // game you were playing. At 1-2 stars the ride goes to the precinct desk
    // instead: a fine, the gun in your hand confiscated, released on the step.
    // 3+ stars, an escaped convict, or a third petty collar inside ten minutes
    // still goes to County (and from there, the prison van).
    const stars0 = Math.max(1, g.wanted | 0);
    const petty = !scripted && arcOn() && stars0 <= 2 && !g.escapedConvict && pettyBustsRecent() < 2;
    arrestScene = { t: 0, dur: opts.peaceful ? 2.2 : 3.0, opts: opts, cop: cop, finished: false,
      phase: opts.take ? "cuffed" : (arcOn() && !scripted) ? "hands" : "legacy", total: 0, car: null, ourCar: false,
      take: opts.take || null, _goal: null,
      cine: false, route: undefined, gate: null, lost: 0, charged: false, seat: null,
      stars0: stars0, petty: petty,
      // what was IN YOUR HAND when the collar landed (the hands phase holsters
      // you, so this has to be read now, not at the desk)
      gunId: (CBZ.cityHasGun && CBZ.cityHasGun()) ? CBZ.currentWeaponId : null,
      gunName: (CBZ.cityHasGun && CBZ.cityHasGun() && CBZ.cityCurrentWeaponName) ? CBZ.cityCurrentWeaponName() : null,
      // WHAT YOU HAD ON YOU when the collar landed: a release hands back
      // exactly this (less what was confiscated), never whatever the arc,
      // the ride or the room you were released into put in your hands
      kit0: { inv: (CBZ.weaponInventory || []).slice(), cur: CBZ.currentWeaponId || null, melee: g.cityMeleeWeapon || g.cityMeleeStowed || null } };
    if (arrestScene.phase === "hands" || arrestScene.phase === "cuffed") TALLY.arcs++;   // tackles are counted where they happen (police.js)
  }

  // ============================================================
  //  THE ARREST IS A SCENE, NOT A CALL   (CBZ.CONFIG.ARREST_ARC)
  //
  //  OWNER: "when you get arrested in game, you dont actually get handcuffed
  //  by the cop or tackled or anything real, you just spawn into this
  //  completely fake jail."
  //
  //  Every beat below rides a seam that already existed and had never been
  //  pointed at the player:
  //    hands  — entities/character.js's handsUp layer (was already used)
  //    cuff   — city/restrain.js's REAL zip-tie meshes + the two-bone
  //             wrists-behind-the-back IK. NPC-only for its whole life;
  //             `cuffPlayer` is the entire adoption.
  //    walk   — restrain.js's ESCORT grammar (marched one pace ahead), the
  //             perp walk that was built and never used ON the player.
  //    ride   — a REAL marked cruiser (CBZ.cityMarkCruiser) driven to the
  //             jail, camera on city/cinematics.js's director. The mode/place
  //             handoff happens INSIDE the sealed car — the elevator law —
  //             never as a visible teleport.
  //    book   — at the County Jail's sally port (games/jail.js cityJailGate):
  //             a black cut, and you are in your cell in the prison game
  //             (mode "escape"). See bookIn / cutToPrison.
  //
  //  Flag OFF (or no cruiser / no jail venue / a scripted arrest that asks for
  //  it) = the legacy 2.2-3.0 s pose + cityBustOverlay + straight to the
  //  prison, byte for byte. Every phase can fall through to that.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.ARREST_ARC == null) CBZ.CONFIG.ARREST_ARC = true;
  function arcOn() { return !!(CBZ.CONFIG && CBZ.CONFIG.ARREST_ARC); }

  // ratchet counters (CBZ.arrestAudit) — every one is a REAL event, never a flag
  const TALLY = { arcs: 0, tackles: 0, bookings: 0, sentences: 0, releases: 0, escapes: 0, legacyTeleports: 0 };
  CBZ.arrestCount = function (k, n) { if (k in TALLY) TALLY[k] += (n == null ? 1 : n) | 0; };

  const HANDS_T = 0.9, CUFF_T = 0.8, DOOR_T = 1.15, LEG_T = 3.6, ARRIVE_T = 1.3;
  const WALK_SPD = 1.45, MARCH_MAX = 11, RIDE_SPD = 11.5, ARC_MAX = 200;
  // car-local rear-bench + driver offsets. The ONE copy lives in
  // city/cinematics.js (its RIDE scene's seatLocal); we ask for it and only
  // fall back to a literal if that file is absent.
  function seatOf(which) {
    const S = CBZ.cineSeats && CBZ.cineSeats();
    if (S && S[which]) return S[which];
    return which === "driver" ? { x: 0.42, z: 0.42 } : { x: -0.42, z: -0.78 };
  }
  function seatAt(car, seat) {
    const h = car.heading, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    return { x: car.pos.x + rx * seat.x + fx * seat.z, z: car.pos.z + rz * seat.x + fz * seat.z };
  }
  // a body pinned into a seat: sunk, facing the way the car is going.
  function sitRig(ped, car, seat) {
    if (!ped || !ped.group) return;
    const w = seatAt(car, seat);
    ped.pos.set(w.x, -0.62, w.z);
    ped.group.position.set(w.x, -0.62, w.z);
    ped.group.rotation.y = car.heading;
    ped.speed = 0; ped.state = "walk"; ped.pause = Math.max(ped.pause || 0, 0.5);
    if (ped.target) ped.target.set(w.x, 0, w.z);
    if (CBZ.animChar && ped.char) CBZ.animChar(ped.char, 0, 0.016);
  }
  // where the jail takes you in. The gate is games/jail.js's compound door;
  // with no jail package mounted the precinct desk stands in.
  function stationGate() {
    // the islands: the island's own station (world/island_police.js) — its
    // kerb, its door, its counter
    if (onIsles()) return CBZ.islandPolice && CBZ.islandPolice.gate ? CBZ.islandPolice.gate(false) : null;
    const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
    if (!st) return null;
    // THE PRECINCT (games/police.js): the unit stops at its kerb, you are
    // walked through the door to the front desk
    if (st.precinct && st.kerb && st.path) {
      return { x: st.kerb.x, z: st.kerb.z, nx: 0, nz: 1, gate: st.step, desk: st.desk,
        path: st.path.slice(), out: st.out, precinct: true };
    }
    const d = st.lot && st.lot.building && st.lot.building.door;
    // a published lot's door carries the INWARD normal: out is the other way
    let nx = d && d.nx != null ? -d.nx : 0, nz = d && d.nz != null ? -d.nz : 1;
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    return { x: st.x, z: st.z, nx: nx, nz: nz, desk: { x: st.x, z: st.z }, out: { x: st.x + nx * 3.2, z: st.z + nz * 3.2, nx: nx, nz: nz } };
  }
  /* A TICKET IS WRITTEN IN THE TOWN HE WAS CAUGHT IN. In Frontier every town has its own
     office of the law (src/frontier/law.js); a petty collar used to be driven to the one
     precinct, in Juniper, and let go on its step: in the evening, on foot, 1,650 metres from
     the bed he had been told to look for. The car stops in the road before the office, he is
     walked to its door, and that is where he stands afterwards. (Bail and the prison stay
     with the precinct and County.) */
  function townGate() {
    const F = CBZ.frontier, P = CBZ.player, L = F && F.lawAt && P && P.pos ? F.lawAt(P.pos.x, P.pos.z) : null, d = L && L.lot && L.lot.door;
    if (!d) return null;
    // (laneTarget: the edge of the road before the door. The unit at the kerb beyond it, he on the pavement short of it)
    const k = L.lot.laneTarget || { x: L.x + d.nx * 8, z: L.z + d.nz * 8 };
    const gap = Math.max(1.6, (k.x - L.x) * d.nx + (k.z - L.z) * d.nz), o = Math.max(1.4, Math.min(3.2, gap - 0.7));
    return { x: k.x + d.nx * 1.3, z: k.z + d.nz * 1.3, nx: d.nx, nz: d.nz, town: F.places[L.town][0], desk: { x: L.x + d.nx * 1.2, z: L.z + d.nz * 1.2 },
      out: { x: L.x + d.nx * o, z: L.z + d.nz * o, nx: d.nx, nz: d.nz } };
  }
  function countyGate() {
    // the islands have no County: a heavy collar goes into the island
    // station's lock-up first, and the prison transfer comes from there
    if (onIsles()) return (CBZ.islandPolice && CBZ.islandPolice.gate ? CBZ.islandPolice.gate(true) : null);
    return (CBZ.cityJailGate && CBZ.cityJailGate()) || null;
  }
  function jailGate() { return countyGate() || stationGate(); }
  // a petty collar rides to the station desk (fine + release). A heavy one is
  // booked at the station when the precinct is nearer than the County Jail
  // (the desk names the bail; the transfer to County and the prison is the
  // cut), else straight to County booking.
  function gateFor(sc) {
    if (sc && sc.petty) return townGate() || stationGate() || jailGate();
    const cg = countyGate();
    if (onIsles()) return cg || stationGate();
    const st = stationGate();
    const P = CBZ.player;
    if (st && st.precinct && P && P.pos) {
      const dS = Math.hypot(st.x - P.pos.x, st.z - P.pos.z);
      const dC = cg ? Math.hypot(cg.x - P.pos.x, cg.z - P.pos.z) : Infinity;
      if (dS < dC) { if (sc) sc.atStation = true; return st; }
    }
    if (sc) sc.atStation = false;
    return cg || st;
  }

  // THE RIDE NEEDS A CAR. Prefer the arresting officer's own cruiser (parked
  // ten metres away, which is where a beat cop's unit actually is); otherwise
  // put one at the kerb through the sanctioned road placement, marked with
  // CBZ.cityMarkCruiser so nobody ever writes a second light bar.
  function findCruiser(P, cop) {
    const cars = CBZ.cityCars || [];
    let best = null, bd = 34 * 34;
    for (const c of cars) {
      if (!c || c.dead || c.player || !c.group) continue;
      if (!c._rbBar && !c._patrolCar && !c._cruiser) continue;   // marked units only
      if (seats() && !arrestSeatId(c, null)) continue;            // no free back seat
      const dd = (c.pos.x - P.pos.x) * (c.pos.x - P.pos.x) + (c.pos.z - P.pos.z) * (c.pos.z - P.pos.z);
      if (dd < bd) { bd = dd; best = c; }
    }
    if (best) return { car: best, ours: false };
    if (!CBZ.cityMakeCar) return null;
    // NOBODY WATCHES A CRUISER APPEAR. roadPick is the only sanctioned way to
    // put a vehicle on a road here, and `unseen` is its view-cone test — a unit
    // rolls up from off-screen, it does not materialise at your elbow.
    // ...and when no lane that close is out of view (a tasered man lying in
    // an open square), the unit comes from further down the road: a car
    // rolling up from 100 m beats a perp walk across half the city.
    let spot = null;
    if (CBZ.roadPick) {
      spot = CBZ.roadPick({ near: { x: P.pos.x, z: P.pos.z }, minDist: 14, maxDist: 46, cls: "emergency", unseen: true, tries: 20 })
        || CBZ.roadPick({ near: { x: P.pos.x, z: P.pos.z }, minDist: 20, maxDist: 110, cls: "emergency", unseen: true, tries: 30 })
        || CBZ.roadPick({ near: { x: P.pos.x, z: P.pos.z }, minDist: 30, maxDist: 110, tries: 30 });
    }
    if (!spot) return null;
    const x = spot.x, z = spot.z, heading = spot.heading, vertical = !!spot.vertical;
    let car = null;
    try { car = CBZ.cityMakeCar(x, z, heading, vertical, CBZ.cityCruiserModel ? CBZ.cityCruiserModel() : null, 0); } catch (e) { car = null; }
    if (!car) return null;
    if (CBZ.cityMarkCruiser) { try { CBZ.cityMarkCruiser(car); } catch (e) {} }
    car._cruiser = true;
    return { car, ours: true };
  }

  // hand the whole scene back: cuffs off, officer released, input returned.
  // the officer's hands on you (CBZ.verbs: the cuff, the march) end with the arc
  function dropHolds(sc) {
    if (!sc) return;
    if (sc.cuffS && !sc.cuffS.done) sc.cuffS.cancel();
    if (sc.escS && !sc.escS.done) sc.escS.cancel();
    sc.cuffS = sc.escS = null;
  }
  function clearArc(sc, keepCuffs) {
    dropHolds(sc);
    endCarJob(sc);
    if (sc && sc.take && !sc.take.done) { try { sc.take.cancel(); } catch (e) {} }
    if (sc) sc.take = null;
    if (sc && sc.cop) sc.cop._arrestingPlayer = false;
    if (sc && sc.car) { sc.car._arrestRide = false; sc.car.ai = !!sc.car.road; }
    if (sc && sc.cine && CBZ.cineBusy && CBZ.cineBusy() && CBZ.cineAbort) { try { CBZ.cineAbort(); } catch (e) {} }
    if (sc) sc.cine = false;
    if (!keepCuffs && CBZ.cityRestrain && CBZ.cityRestrain.cuffPlayer) { try { CBZ.cityRestrain.cuffPlayer(false); } catch (e) {} }
    if (CBZ.player) CBZ.player._cityArrested = false;
    if (CBZ.playerChar) { CBZ.playerChar.handsUp = false; if (!keepCuffs) CBZ.playerChar.cuffed = false; }
  }
  // the arc dies mid-beat (you were shot, the world changed under it): give
  // everything back. It NEVER re-arms itself — an abort that re-installed the
  // scene would spin forever against the very condition (mode left city) that
  // aborted it.
  function abortArc(reason) {
    const sc = arrestScene;
    if (!sc) return;
    // BROKE LOOSE: out of his hands, still in the cuffs (arrest.js frees them
    // once no officer is near for a while); the collar is off, not the charge
    clearArc(sc, reason === "broke");
    arrestScene = null; busting = false;
    // the collar is over, whatever ended it: a latch left set (a cancel, a
    // mode change) stood every unit down and refused every later arrest
    g.busted = false;
    if (reason === "dead") return;                   // death.js owns the slate
  }
  CBZ.cityArrestAbort = function () { abortArc("cancel"); };
  // core/mission.js's sweeper is THE one place modal state is torn down — the
  // arc holds the body, the camera and the input, so it registers here rather
  // than growing a second death/mode watcher of its own.
  if (CBZ.mission && CBZ.mission.onInterrupt) {
    CBZ.mission.onInterrupt(function (reason) {
      if (reason === "death") abortArc("dead");
      else if (reason === "mode" && !econ()) abortArc("mode");
    });
  }
  CBZ.cityArrestActive = function () { return !!(arrestScene && !arrestScene.finished && arrestScene.phase !== "legacy"); };
  CBZ.cityArrestPhase = function () { return arrestScene ? arrestScene.phase : null; };

  // THE FORFEIT — cooperating (hands up) costs you a quarter, being dragged in
  // costs you half. Charged EXACTLY ONCE per arrest, at the booking desk, by
  // whichever path gets there.
  function forfeit(sc) {
    if (!sc || sc.charged) return sc ? sc.lost : 0;
    sc.charged = true;
    const opts = sc.opts || {};
    const frac = opts.peaceful ? 0.25 : 0.5;
    const lost = Math.round((g.cash || 0) * frac);
    if (lost > 0) g.cash -= lost;
    if (CBZ.cityEvent) CBZ.cityEvent("arrest", { lost, peaceful: !!opts.peaceful, debt: opts.peaceful ? 0 : 25 }, { noWanted: true });
    sc.lost = lost;
    return lost;
  }

  // ============================================================
  //  THE EVIDENCE LOCKER — your guns go IN a bag, not into thin air.
  //  Same snapshot shape police.js's gun-stop already uses (g._copStow), a
  //  different key, and one rule: nothing else may open it. Escaping does not
  //  return it (your piece is still in the property room); serving your time
  //  or making bail does.
  // ============================================================
  function evidenceSeize() {
    // fold a live police-stop stow back in first, or the bag records an empty
    // inventory and the real loadout is lost with the snapshot.
    if (CBZ.cityRedrawWeapon && (g._copStow || g.cityStowedWeapon)) { try { CBZ.cityRedrawWeapon(); } catch (e) {} }
    // A SECOND ARREST DOES NOT EMPTY THE FIRST BAG. Escape with your guns still
    // in the property room, arm yourself again, get taken again — the new
    // hardware is ADDED to what is already in there. An early-out on "a bag
    // exists" would have quietly let the second loadout survive the arrest.
    const prev = g.cityEvidence;
    const bagged = {
      inv: (prev ? prev.inv.slice() : []),
      cur: (prev && prev.cur) || CBZ.currentWeaponId || null,
      melee: (prev && prev.melee) || g.cityMeleeWeapon || g.cityMeleeStowed || null,
    };
    for (const id of (CBZ.weaponInventory || [])) if (bagged.inv.indexOf(id) < 0) bagged.inv.push(id);
    if (CBZ.weaponInventory) CBZ.weaponInventory.length = 0;
    CBZ.currentWeaponId = null;
    g.cityMeleeWeapon = null; g.cityMeleeStowed = null;
    g.cityHolstered = false;
    if (CBZ.fpsResetWeapons) { try { CBZ.fpsResetWeapons(); } catch (e) {} }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    g.cityEvidence = bagged;
    return bagged;
  }
  function evidenceReturn() {
    const bagged = g.cityEvidence;
    if (!bagged) return 0;
    g.cityEvidence = null;
    if (CBZ.weaponInventory) { CBZ.weaponInventory.length = 0; for (const id of bagged.inv || []) CBZ.weaponInventory.push(id); }
    CBZ.currentWeaponId = bagged.cur || CBZ.currentWeaponId;
    g.cityMeleeWeapon = bagged.melee || null; g.cityMeleeStowed = null;
    if (CBZ.onWeaponInventoryChanged && CBZ.currentWeaponId) { try { CBZ.onWeaponInventoryChanged(CBZ.currentWeaponId, false); } catch (e) {} }
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }   // the ledger must agree
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return (bagged.inv || []).length + (bagged.melee ? 1 : 0);
  }
  CBZ.cityEvidenceSeize = evidenceSeize;
  CBZ.cityEvidenceReturn = evidenceReturn;
  CBZ.cityEvidenceHeld = function () {
    const b = g.cityEvidence;
    return b ? { guns: (b.inv || []).length, melee: b.melee || null } : null;
  };

  // the charge sheet — the world already knows what you did; never invent one.
  CBZ.cityArrestCharges = function (stars, label) {
    const w = Math.max(1, Math.min(5, stars | 0));
    const out = [];
    if (label) out.push(String(label));
    const source = CBZ.jurisdiction?.source();
    if (source) {
      const notice = "Extradition to " + (CBZ.landName?.(source) || source);
      if (!out.includes(notice)) out.push(notice);
    }
    if ((g.cityCopKills | 0) > 0) out.push("Killing a police officer");
    if ((g.cityMurders | 0) > 0 && out.indexOf("Murder") < 0) out.push("Murder");
    if (w >= 4 && !out.length) out.push("Armed rampage");
    if (!out.length) out.push(w >= 2 ? "Aggravated assault" : "Disorderly conduct");
    if (g.escapedConvict) out.unshift("Escape from custody");
    if (g.cityOpenCharge) out.push("Open charge: " + g.cityOpenCharge.label + " (out on bail)");
    return out;
  };

  function finishBustScene(sc) {
    if (!sc || sc.finished) return;
    sc.finished = true;
    const opts = sc.opts || {};
    // no "BUSTED" card: the cuffs on your wrists said it. A scripted beat that
    // authored its own line still gets it.
    if (opts.bigLabel && CBZ.city && CBZ.city.big) CBZ.city.big(opts.bigLabel);
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
    const lost = forfeit(sc);
    if (CBZ.cityBustOverlay) CBZ.cityBustOverlay(lost, toJail, { note: opts.note });
    else toJail();
  }

  // BOOKING. A petty collar is fined and walked out of the precinct; the
  // islands lock you in their own station first. Everything else is booked at
  // the door the cruiser brought you to and goes to PRISON: the prison game
  // (mode "escape"), in your own cell, with the stretch the one sentence
  // formula gives (games/jail.js CBZ.cityJailSentence) and your guns in the
  // evidence locker. The switch happens behind a black cut, never on screen.
  // (This used to hand you to games/jail.js's County holding cell, a second
  // escape game inside the city, and a van timer before the real prison.)
  function bookIn(sc) {
    if (!sc || sc.finished) return;
    if (sc.petty) { pettyRelease(sc); return; }
    if (onIsles() && islandHold(sc)) return;
    const stars = Math.max(1, Math.min(5, sc.stars0 || (g.wanted | 0) || 1));
    const S = CBZ.cityJailSentence ? CBZ.cityJailSentence(stars) : { prison: 84 + 36 * stars, bail: 500 + 850 * stars };
    const open = g.cityOpenCharge || null;
    // an open charge rides on the new one: its time is added, and a man
    // already out on bail gets none this time
    sc.sentence = (S.prison | 0) + (open ? Math.round((open.prison | 0) * 0.5) : 0);
    sc.bail = open ? 0 : (S.bail | 0);
    sc.stars1 = stars;
    // THE BOOKING DESK: a scripted collar keeps its straight transfer; one the
    // world made is booked by a man who names the bail, and it can be posted
    // here (CBZ.cityBail below) before the cut
    if (sc.bail > 0 && !(sc.opts && (sc.opts.arc === false || sc.opts.note)) && sc.phase !== "booking") {
      if (sc.take && !sc.take.done) { try { sc.take.finish(); } catch (e) {} }
      sc.take = null;
      dropHolds(sc);
      sc.phase = "booking"; sc.t = 0; sc._bookSaid = 0;
      return;
    }
    toPrisonFromBooking(sc);
  }
  function toPrisonFromBooking(sc) {
    if (!sc || sc.finished) return;
    sc.finished = true;
    if (sc.cell && CBZ.islandPolice && CBZ.islandPolice.unlock) { try { CBZ.islandPolice.unlock(sc.cell.i); } catch (e) {} }
    const lost = forfeit(sc);
    evidenceSeize();
    const stars = sc.stars1 || Math.max(1, Math.min(5, sc.stars0 || (g.wanted | 0) || 1));
    if (sc.sentence == null) {
      const S = CBZ.cityJailSentence ? CBZ.cityJailSentence(stars) : { prison: 84 + 36 * stars, bail: 500 + 850 * stars };
      sc.sentence = S.prison | 0; sc.bail = S.bail | 0;
    }
    g._jailSentenceIn = sc.sentence | 0;
    g._jailBailIn = sc.bail | 0;
    g._jailStars = stars; g._crewAtBooking = crewCount();   // what the yard phones can do
    TALLY.bookings++;
    const charges = CBZ.cityArrestCharges(stars, g.cityCrimeLabel);
    g._jailCharge = charges[0] || null;           // what the yard phone's bail is for
    const opts = sc.opts || {};
    const mins = Math.max(1, Math.round(sc.sentence / 60));
    const line = opts.note || ((sc.atStation ? "Booked at the precinct, transferred to County. " : "") +
      charges.slice(0, 2).join(", ") + ". " + mins + (mins === 1 ? " minute" : " minutes") + " inside." + (lost > 0 ? " $" + lost + " gone." : ""));
    cutToPrison(line);
  }

  /* ============================================================
     BAIL — money in the world, not a sheet. At the booking desk the officer
     names the bail; it can be posted three ways, each a thing you ASK for
     (E / the wheel, on the desk, with your hands cuffed):
       • your own cash, the full amount;
       • Lou's Bonds (the bondsman out front of the precinct, games/police.js)
         puts it up for his premium, 10%, cash, non-refundable;
       • your crew (a gang of your own with two or more on the street) puts it
         up, and the street hears they had to (respect).
     From inside the prison the same three are on the inmate phones in the
     yard (CBZ.cityBail is the one door both use). Posting it puts you back on
     the street with the CHARGE STILL OPEN (g.cityOpenCharge): your property
     comes back, the manhunt is off, and the next collar carries it (its
     time is added and there is no bail the second time). Serving a sentence
     closes it.
     ============================================================ */
  const BOOK_T = 14;                   // s at the desk before the transfer goes ahead
  const BOND_PREMIUM = 0.10;
  function crewCount() {
    try { const L = CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : []; return (L || []).filter(function (m) { return m && !m.dead; }).length; } catch (e) { return 0; }
  }
  function money(n) { return "$" + Math.round(n || 0).toLocaleString(); }
  // what each way costs YOU, right now. cash: the wallet the payer is held to
  // (the city's g.cash, or the ledger's from inside the prison)
  function bailTerms(amount, cash, crewN) {
    return {
      amount: amount | 0,
      self: cash >= amount,
      bondFee: Math.ceil(amount * BOND_PREMIUM),
      bond: cash >= Math.ceil(amount * BOND_PREMIUM),
      crew: crewN >= 2,
    };
  }
  CBZ.cityBailTerms = function () {
    const sc = arrestScene;
    if (sc && sc.phase === "booking") return bailTerms(sc.bail, g.cash || 0, crewCount());
    if (g.mode === "escape" && (g.jailBail | 0) > 0 && g.cityWorld) return bailTerms(g.jailBail | 0, (g.cityWorld.cash | 0), (g._crewAtBooking | 0));
    return null;
  };
  function openCharge(stars, amount, how) {
    const S = CBZ.cityJailSentence ? CBZ.cityJailSentence(stars) : { prison: 84 + 36 * stars };
    g.cityOpenCharge = { label: g.cityCrimeLabel || g._jailCharge || "Charges pending", stars: stars | 0, bail: amount | 0, prison: S.prison | 0, by: how, t: Date.now() };
    if (g.cityWorld && typeof g.cityWorld === "object") g.cityWorld.cityOpenCharge = Object.assign({}, g.cityOpenCharge);   // on the ledger at once (see below)
  }
  // post it. how: "self" | "bond" | "crew". Returns true if you walk.
  CBZ.cityBail = function (how) {
    const sc = arrestScene;
    // ---- at the booking desk, in the city ----
    if (sc && sc.phase === "booking" && !sc.finished) {
      const T = bailTerms(sc.bail, g.cash || 0, crewCount());
      if (!T.amount) return false;
      const cop = sc.cop;
      const tell = function (line) { if (cop && CBZ.citySay) { try { CBZ.citySay(cop, line, "#9fc3ff", { secs: 2.8, force: true }); } catch (e) {} } };
      if (how === "self") { if (!T.self) { tell("That's " + money(T.amount) + ". You don't have it."); return false; } g.cash -= T.amount; }
      else if (how === "bond") { if (!T.bond) { tell("Lou wants " + money(T.bondFee) + " up front. You don't have it."); return false; } g.cash -= T.bondFee; }
      else if (how === "crew") { if (!T.crew) return false; if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(-4); }
      else return false;
      const stars = sc.stars1 || sc.stars0 || 1;
      openCharge(stars, T.amount, how);
      tell(how === "self" ? "Bail's posted. You're out till court." : how === "bond" ? "Lou's Bonds posted it. Don't skip town." : "Your people paid it. Go on.");
      bailRelease(sc);
      return true;
    }
    // ---- from inside the prison: the yard phones ----
    if (g.mode === "escape" && (g.jailBail | 0) > 0 && g.cityWorld) {
      const amount = g.jailBail | 0, cash = g.cityWorld.cash | 0;
      const T = bailTerms(amount, cash, g._crewAtBooking | 0);
      let cost = 0;
      if (how === "self") { if (!T.self) return false; cost = amount; }
      else if (how === "bond") { if (!T.bond) return false; cost = T.bondFee; }
      else if (how === "crew") { if (!T.crew) return false; }
      else return false;
      const stars = Math.max(1, Math.min(5, (g._jailStars | 0) || 3));
      openCharge(stars, amount, how);
      g._bailCost = cost; g._bailCrew = how === "crew";
      if (CBZ.cityJailRelease) return !!CBZ.cityJailRelease("bail");
      return false;
    }
    return false;
  };
  // the open charge, read by the charge sheet and the HUD-less world
  CBZ.cityOpenCharge = function () { return g.cityOpenCharge || null; };
  /* OUT ON BAIL IS SAVED. The open charge (what you were booked for, the bail
     that was posted and by whom, the time that rides on the next collar)
     lives on the character's ledger (city/worldstate.js g.cityWorld, which
     the autosave writes whole), so a reload does not wipe it. A ledger seen
     for the first time (a load, a character switch, New Life) is read; after
     that the game's copy is written back to it, null included (served). */
  let _chargeLedger = null;
  function _sameCharge(a, b) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    let na = 0, nb = 0;
    for (const k in a) { if (Object.prototype.hasOwnProperty.call(a, k)) { na++; if (a[k] !== b[k]) return false; } }
    for (const k in b) { if (Object.prototype.hasOwnProperty.call(b, k)) nb++; }
    return na === nb;
  }
  CBZ.onAlways(33.2, function () {
    const w = g.cityWorld;
    if (!w || typeof w !== "object") return;
    if (w !== _chargeLedger) {
      _chargeLedger = w;
      g.cityOpenCharge = w.cityOpenCharge ? Object.assign({}, w.cityOpenCharge) : null;
      return;
    }
    const c = g.cityOpenCharge || null, s = w.cityOpenCharge || null;
    if (!_sameCharge(c, s)) w.cityOpenCharge = c ? Object.assign({}, c) : null;
  });
  // out of the booking desk on bail: uncuffed, property kept (nothing was
  // bagged yet), the manhunt off, stood outside the door facing the street
  function bailRelease(sc) {
    sc.finished = true;
    if (sc.cell && CBZ.islandPolice && CBZ.islandPolice.unlock) { try { CBZ.islandPolice.unlock(sc.cell.i); } catch (e) {} }
    // what was bagged at the island cell comes back with him
    if (sc.inCell) evidenceReturn(); else restoreKit(sc, null);
    const gate = sc.gate;
    clearArc(sc);
    arrestScene = null; busting = false;
    if (CBZ.cityWantedReset) CBZ.cityWantedReset();
    const P = CBZ.player;
    const O = gate ? (gate.out || (gate.gate ? { x: gate.gate.x + (gate.nx || 0) * 2.5, z: gate.gate.z + (gate.nz || 0) * 2.5, nx: gate.nx || 0, nz: gate.nz || 1 } : null)) : null;
    if (P && P.pos && O) {
      P.pos.set(O.x, P.pos.y || 0, O.z); P.vy = 0; P.speed = 0;
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
      if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (e) {} }
      if (typeof CBZ.cityFaceOpen === "function") { try { CBZ.cityFaceOpen(P); } catch (e) {} }
    }
    g.cityHolstered = true;
    if (CBZ.cityPoliceGrace) CBZ.cityPoliceGrace(30);
    TALLY.releases++;
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // the desk: the officer names it, the asks are on the desk, and the clock
  // runs out into the transfer
  function bookingTick(sc, dt) {
    const P = CBZ.player, ch = CBZ.playerChar, cop = sc.cop;
    // (an island prisoner is booked through the bars of his cell: the door
    // holds him, not the cuffs)
    if (!sc.inCell) {
      if (P) { P._cityArrested = true; P.speed = 0; }
      if (ch) { ch.cuffed = true; if (CBZ.animChar) CBZ.animChar(ch, 0, dt); }
    }
    if (cop && !cop.dead && P) { cop.speed = 0; if (cop.group) turnTo(cop, P.pos.x - cop.pos.x, P.pos.z - cop.pos.z, dt); if (CBZ.animChar && cop.char) CBZ.animChar(cop.char, 0, dt); }
    const T = bailTerms(sc.bail, g.cash || 0, crewCount());
    const say = function (line, secs) { if (cop && !cop.dead && CBZ.citySay) { try { CBZ.citySay(cop, line, "#9fc3ff", { secs: secs || 3.2, force: true }); } catch (e) {} } };
    if (sc._bookSaid === 0 && sc.t > 0.4) {
      sc._bookSaid = 1;
      say("Booking. Bail's set at " + money(T.amount) + ". Post it or you're going inside.", 3.6);
    } else if (sc._bookSaid === 1 && sc.t > 4.4) {
      sc._bookSaid = 2;
      if (!T.self) say(T.bond ? "Can't cover it? Lou's Bonds takes " + money(T.bondFee) + "." : (T.crew ? "Got people who'd pay it?" : "Nobody's coming for you, huh."), 3.0);
    } else if (sc._bookSaid === 2 && sc.t > BOOK_T - 2.5) {
      sc._bookSaid = 3;
      say("That's it. Transfer.", 2.0);
    }
    if (sc.t >= BOOK_T) toPrisonFromBooking(sc);
  }
  /* THE SAME THREE ASKS UNDER A THUMB. On a phone the desk said "post it or
     you're going inside", counted fourteen seconds and sent him to prison: the
     ways to pay hung on a tap on his own body, and the row of verbs steps back
     from whoever has his hands tied. (city/interactions.js puts these there.) */
  CBZ.cityBailWords = function () {
    const sc = arrestScene; if (!sc || sc.phase !== "booking" || sc.finished) return null;
    const T = bailTerms(sc.bail, g.cash || 0, crewCount()), L = [];
    if (T.self) L.push({ id: "bail-self", label: "Pay bail " + money(T.amount), fn: function () { CBZ.cityBail("self"); } });
    else if (T.bond) L.push({ id: "bail-bond", label: "Call bondsman " + money(T.bondFee), fn: function () { CBZ.cityBail("bond"); } });
    if (T.crew) L.push({ id: "bail-crew", label: "Call crew", fn: function () { CBZ.cityBail("crew"); } });
    return L.length ? { name: "Bail", set: L } : null;
  };
  // the asks, on the desk (a zone that exists only while you stand at one)
  (function bookingVerbs() {
    const I = CBZ.interactions;
    if (!I || !I.registerZone) { setTimeout(bookingVerbs, 500); return; }
    const live = function () { const sc = arrestScene; return sc && sc.phase === "booking" && !sc.finished ? sc : null; };
    const terms = function () { const sc = live(); return sc ? bailTerms(sc.bail, g.cash || 0, crewCount()) : null; };
    I.registerZone({
      id: "arrest-booking-bail", kind: "booking", radius: 6, prio: 50,
      find: function () { const sc = live(); const P = CBZ.player; return sc && P ? { x: P.pos.x, z: P.pos.z, pos: P.pos } : null; },
      options: [
        { id: "bail-self", cuffOk: true, campaignSafe: true, label: function () { const t = terms(); return "Pay bail " + money(t ? t.amount : 0); },
          canShow: function () { const t = terms(); return !!(t && t.self); }, onSelect: function () { CBZ.cityBail("self"); } },
        { id: "bail-bond", cuffOk: true, campaignSafe: true, label: function () { const t = terms(); return "Call bondsman " + money(t ? t.bondFee : 0); },
          canShow: function () { const t = terms(); return !!(t && !t.self && t.bond); }, onSelect: function () { CBZ.cityBail("bond"); } },
        { id: "bail-crew", cuffOk: true, campaignSafe: true, label: function () { return "Call crew"; },
          canShow: function () { const t = terms(); return !!(t && t.crew); }, onSelect: function () { CBZ.cityBail("crew"); } },
      ],
    });
  })();

  /* THE CUT. The screen goes black over the booking door, one line (what you
     are in for, how long), and the world behind it changes: the city is put
     away and the prison is stood up with you in your cell. Then the black
     lifts on the cell. Wall-clock timers, so a frozen frame loop (a tab in
     the background, a probe) can never strand the black over a live game. */
  let cutEl = null, cutLine = null, cutWait = null;
  function cutCard() {
    if (cutEl) return cutEl;
    cutEl = document.createElement("div");
    cutEl.id = "arrestCut";
    cutEl.style.cssText = "position:fixed;inset:0;z-index:60;background:#000;opacity:0;pointer-events:none;display:none;flex-direction:column;align-items:center;justify-content:center;transition:opacity .7s ease;font-family:Fredoka,system-ui,sans-serif;color:#d9dde6;font-size:clamp(16px,2.4vw,24px);letter-spacing:.5px;text-align:center;padding:0 24px";
    cutLine = cutEl.appendChild(document.createElement("div"));
    /* A BLACK THAT LASTS BREATHES. On a slow phone the next place takes seconds to be ready, and a black with nothing
       moving in it is a crash to whoever looks at it (owner: the gate of the mansion "turns screen black in crash").
       Three dots, only once the cut has outstayed itself; opacity alone, so they go on while the page is busy. */
    cutWait = cutEl.appendChild(document.createElement("div"));
    cutWait.style.cssText = "display:flex;gap:9px;height:8px;margin-top:22px";
    for (let i = 0; i < 3; i++) { const d = cutWait.appendChild(document.createElement("i")); d.style.cssText = "width:8px;height:8px;border-radius:50%;background:#d9dde6;opacity:0;will-change:opacity"; }
    document.body.appendChild(cutEl);
    return cutEl;
  }
  /* CBZ.blackCut(line, work, wait): black, the line on it, and behind it the work: a function, or one that gives
     its steps (function*: a turn of the page between them, and the game's own loop stands still till they are done). */
  function cutBreath(on) {
    for (const d of cutWait.children) { if (d._a) { d._a.cancel(); d._a = null; } }
    if (on) for (let i = 0; i < 3; i++) { const d = cutWait.children[i]; if (d.animate) d._a = d.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.35 }, { opacity: 0 }], { duration: 1500, delay: on + i * 180, iterations: Infinity, easing: "ease-in-out" }); }
  }
  function blackCut(line, work, wait) {
    const el = cutCard();
    cutLine.textContent = ""; cutBreath((wait || 2600) + 900);
    el.style.display = "flex";
    void el.offsetWidth;
    el.style.opacity = "1";
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
    setTimeout(function () { cutLine.textContent = line || ""; }, 700);
    setTimeout(function () {
      /* THE FIRST PICTURE IS MADE BEHIND THE BLACK, in turns, as behind the loading card (core/loop.js CBZ.cardUp),
         and the black stays until nothing in it is still with the driver: twelve seconds at the most. */
      const over = function () {
        if (!CBZ.programsReady || CBZ.CONFIG.RENDER_FRAMES === false || CBZ.cardUp) { lift(); return; }
        const t0 = performance.now(); let whole = 0; CBZ.cardUp = 1;
        (function look() {
          const t = performance.now(); if (!whole && CBZ.cardUp === 2) whole = t;
          if (whole && t - whole > 200 && CBZ.programsReady(25001 + t - whole) || t - t0 > 12000 || CBZ.game.state !== "playing") { CBZ.cardUp = 0; lift(); } else setTimeout(look, 50);
        })();
      };
      const lift = function () {
        setTimeout(function () {
          cutLine.textContent = ""; cutBreath(0);
          el.style.opacity = "0";
          setTimeout(function () { if (el.style.opacity === "0") el.style.display = "none"; }, 800);
        }, 900);
      };
      let it = null;
      try { it = work(); } catch (e) { console.error("[black cut]", e); }
      if (!it || !it.next) { over(); return; }
      CBZ.loopHold = true;
      (function turn() {
        const t0 = performance.now(); let done = false;
        try { while (!(done = !!it.next().done) && performance.now() - t0 < 40); } catch (e) { console.error("[black cut]", e); done = true; }
        if (done) { CBZ.loopHold = false; over(); } else setTimeout(turn, 0);
      })();
    }, wait || 2600);
  }
  CBZ.blackCut = blackCut;
  function cutToPrison(line) {
    blackCut(line, function () {
      // the collar ends the manhunt (escaped-convict floor included): you are
      // in custody, and serving the stretch walks you out clean
      if (CBZ.cityWantedReset) { try { CBZ.cityWantedReset(); } catch (e) {} }
      if (CBZ.cityClearConvict) { try { CBZ.cityClearConvict(); } catch (e) {} }
      return jailSteps();
    });
  }
  // THE JAIL STANDS IN THIS COUNTRY (frontier/jail.js): he is brought there, and the country stays
  function hostTakes() { return !!(CBZ.jailHost && CBZ.jailHost.takes()); }
  function hostSteps() {
    if (arrestScene) clearArc(arrestScene);
    arrestScene = null; busting = false; TALLY.sentences++;
    return CBZ.jailHost.enter();
  }
  CBZ.cityArrestCut = cutToPrison;
  /* ============================================================
     THE ISLAND LOCK-UP. A heavy collar on the islands is walked into a cell
     of the island's own station (world/island_police.js). He is turned loose
     of the cuffs inside, the officer steps back out through the door, the
     door is shut and locked behind him, and he waits there; only then does
     the prison transfer come (the legacy overlay + toJail: the island has no
     County to book him at). Returns false if there is no cell to put him in
     (no station, or the walk never reached one): the transfer comes at once.
     ============================================================ */
  const CELL_HOLD = 16;          // s behind the bars before the van
  function islandHold(sc) {
    const IP = CBZ.islandPolice, P = CBZ.player;
    if (!IP || !IP.cellAt || !P || !sc.atDesk) return false;
    const cell = IP.cellAt(P.pos.x, P.pos.z);
    if (!cell || cell.locked) return false;
    if (sc.take && !sc.take.done) { try { sc.take.finish(); } catch (e) {} }
    sc.take = null;
    dropHolds(sc);
    forfeit(sc);
    evidenceSeize();                                   // the property bag, at the cell
    sc.phase = "cell"; sc.t = 0; sc.cell = cell; sc._shut = false;
    return true;
  }
  function islandCellTick(sc, dt) {
    const P = CBZ.player, ch = CBZ.playerChar, cop = sc.cop, cell = sc.cell;
    const IP = CBZ.islandPolice;
    if (!sc._shut) {
      // the officer goes back out through the door before it shuts
      if (P) { P._cityArrested = true; P.speed = 0; }
      if (ch) { ch.cuffed = true; if (CBZ.animChar) CBZ.animChar(ch, 0, dt); }
      let clear = true;
      if (cop && !cop.dead && IP && IP.cellAt(cop.pos.x, cop.pos.z) === cell) {
        clear = false;
        const f = cell.front;
        if (CBZ.moves && cop.group) {
          const m = CBZ.moves.motor(cop);
          _copHands.face = Math.atan2(f.x - cop.pos.x, f.z - cop.pos.z);
          CBZ.moves.step(m, cop.pos, cop.group.rotation.y, f.x, f.z, _copHands, dt);
          cop.group.rotation.y = m.yaw;
          if (CBZ.moves.feet) CBZ.moves.feet(cop, cop.pos, dt);   // on the floor he walks on
          cop.group.position.set(cop.pos.x, cop.pos.y || 0, cop.pos.z);
          if (CBZ.animChar && cop.char) CBZ.animChar(cop.char, m.gs, dt);
        }
      }
      if (clear || sc.t > 5 && (!CBZ.unseen || CBZ.unseen(cop.pos)) || sc.t > 30) {
        if (!clear && cop && !cop.dead) {                // still in the doorway: out he steps
          cop.pos.x = cell.front.x; cop.pos.z = cell.front.z;
          if (cop.group) cop.group.position.set(cop.pos.x, cop.pos.y || 0, cop.pos.z);
          if (CBZ.bodyTeleported) CBZ.bodyTeleported(cop);
        }
        if (IP && IP.lockUp) IP.lockUp(cell.i, P);
        // the ties come off through the bars; the cell holds him now
        if (CBZ.cityRestrain && CBZ.cityRestrain.cuffPlayer) { try { CBZ.cityRestrain.cuffPlayer(false); } catch (e) {} }
        if (ch) { ch.cuffed = false; ch.handsUp = false; }
        if (P) P._cityArrested = false;
        if (cop) cop._arrestingPlayer = false;
        sc._shut = true; sc.t = 0;
      }
      return;
    }
    if (P) P._cityArrested = false;
    if (sc.t < CELL_HOLD) return;
    // THE DESK COMES TO THE BARS: the bail is named through them (and can
    // be posted, CBZ.cityBail), and if nobody posts it the van comes. This
    // used to put the island's prisoners straight into the prison with no
    // stretch and no bail at all (toJail without the booking's sentence).
    const stars = Math.max(1, Math.min(5, sc.stars0 || (g.wanted | 0) || 1));
    const S = CBZ.cityJailSentence ? CBZ.cityJailSentence(stars) : { prison: 84 + 36 * stars, bail: 500 + 850 * stars };
    const open = g.cityOpenCharge || null;
    sc.sentence = (S.prison | 0) + (open ? Math.round((open.prison | 0) * 0.5) : 0);
    sc.bail = open ? 0 : (S.bail | 0);
    sc.stars1 = stars;
    sc.inCell = true;
    if (sc.bail > 0) { sc.phase = "booking"; sc.t = 0; sc._bookSaid = 0; return; }
    if (IP && IP.unlock) IP.unlock(cell.i);
    toPrisonFromBooking(sc);
  }

  // ============================================================
  //  PETTY RELEASE — the 1-2 star ending. Charged once, at the desk (or on the
  //  kerb when no unit could ride you in): a fine scaled by stars (cooperating
  //  is cheaper; it can take you to $0, never below), the gun that was in your
  //  hand goes to evidence for good, and you are walked out onto the precinct
  //  step facing the street with a short police grace window. The run, the
  //  crew, the rest of your gear: untouched.
  // ============================================================
  const PETTY_FINE = [0, 200, 600];
  const PETTY_WINDOW = 10 * 60 * 1000;             // ms: three petty collars inside this = County
  function pettyBustsRecent() {
    const since = (CBZ.now || 0) - (g._pettyBustT || -1e15);
    if (since < 0 || since > PETTY_WINDOW) return 0;          // < 0: a reloaded page's clock
    return g._pettyBustN | 0;
  }
  function pettyRelease(sc) {
    if (!sc || sc.finished) return;
    sc.finished = true;
    const opts = sc.opts || {};
    const st = Math.max(1, Math.min(2, sc.stars0 | 0));
    const fine = Math.min(Math.max(0, Math.round(g.cash || 0)), Math.round(PETTY_FINE[st] * (opts.peaceful ? 0.6 : 1)));
    if (fine > 0) g.cash -= fine;
    sc.lost = fine; sc.charged = true;
    let took = null;
    if (sc.gunId && CBZ.lockWeapon && CBZ.lockWeapon(sc.gunId)) took = sc.gunName || "Your gun";
    restoreKit(sc, sc.gunId);
    const n = pettyBustsRecent() + 1;
    g._pettyBustN = n; g._pettyBustT = CBZ.now || 0;
    TALLY.releases++;
    if (CBZ.cityEvent) CBZ.cityEvent("arrest", { lost: fine, peaceful: !!opts.peaceful, debt: 0 }, { noWanted: true });
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    const note = "Fined $" + fine + "." + (took ? " " + took + " confiscated." : "") +
      (n >= 2 ? " Next arrest means County." : (sc.gate && sc.gate.town) || townGate() ? " You are free to go." : " Released at the precinct.");
    const done = function () { releaseAtPrecinct(sc); };
    if (CBZ.cityBustOverlay) CBZ.cityBustOverlay(fine, done, { title: "RELEASED", note: note });
    else done();
  }
  // put the loadout back to what the collar found (minus what was taken)
  function restoreKit(sc, minus) {
    const k = sc && sc.kit0;
    if (!k || !CBZ.weaponInventory) return;
    const inv = k.inv.filter(function (id) { return id !== minus; });
    CBZ.weaponInventory.length = 0;
    for (let i = 0; i < inv.length; i++) CBZ.weaponInventory.push(inv[i]);
    CBZ.currentWeaponId = inv.indexOf(k.cur) >= 0 ? k.cur : (inv[0] || null);
    g.cityMeleeWeapon = k.melee; g.cityMeleeStowed = null;
    if (CBZ.prisonWeaponLoadout) { try { CBZ.prisonWeaponLoadout(); } catch (e) {} }
    if (CBZ.onWeaponInventoryChanged && CBZ.currentWeaponId) { try { CBZ.onWeaponInventoryChanged(CBZ.currentWeaponId, false); } catch (e) {} }
  }
  function releaseAtPrecinct(sc) {
    restoreKit(sc, sc && sc.gunId);
    clearArc(sc);
    arrestScene = null; busting = false;
    if (CBZ.cityWantedReset) CBZ.cityWantedReset();          // heat, stars, g.busted
    const P = CBZ.player, gate = (sc && sc.gate && sc.gate.town ? sc.gate : null) || townGate() || stationGate();
    if (P && P.pos && gate && econ()) {
      // the door step, facing the street (an island station names it; the
      // city's desk gate is the door and its outward normal)
      const O = gate.out || { x: gate.x + gate.nx * 3.2, z: gate.z + gate.nz * 3.2, nx: gate.nx, nz: gate.nz };
      const x = O.x, z = O.z;
      const y = (g.mode !== "city" && CBZ.floorAt) ? CBZ.floorAt(x, z, 50) : 0;
      P.pos.set(x, isFinite(y) ? y : 0, z); P.vy = 0; P.grounded = true; P.speed = 0;
      const yaw = Math.atan2(O.nx, O.nz);                // out the door, at the street
      if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, yaw, 0); }
      if (CBZ.cam) { CBZ.cam.yaw = yaw + Math.PI; if (CBZ.CITY_TP) CBZ.cam.pitch = CBZ.CITY_TP.PITCH; }
      if (typeof CBZ.cityFaceOpen === "function") { try { CBZ.cityFaceOpen(P); } catch (e) {} }   // mode.js: the open view
    }
    g.cityHolstered = true;                                    // you walk out with it put away
    if (CBZ.cityPoliceGrace) CBZ.cityPoliceGrace(30);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // games/jail.js calls this when processing is done and you can move again.
  CBZ.cityArrestUncuff = function () {
    if (CBZ.cityRestrain && CBZ.cityRestrain.cuffPlayer) { try { CBZ.cityRestrain.cuffPlayer(false); } catch (e) {} }
    if (CBZ.player) CBZ.player._cityArrested = false;
    if (CBZ.playerChar) { CBZ.playerChar.handsUp = false; CBZ.playerChar.cuffed = false; }
    busting = false; g.busted = false;
  };

  // an officer squares up on you by TURNING, not by snapping 180 degrees in a
  // frame: CBZ.moves' bounded turn (the one place a standing body faces a point)
  function turnTo(a, dx, dz, dt) {
    const grp = a && a.group;
    if (!grp) return;
    const want = Math.atan2(dx, dz);
    grp.rotation.y = CBZ.moves ? CBZ.moves.face(CBZ.moves.motor(a), grp.rotation.y, want, dt) : want;
  }
  CBZ.onUpdate(32.8, function (dt) {
    const sc = arrestScene;
    // NO COLLAR, NO LATCH: busted with no scene and nothing booking you in
    // (busting is held through the booking) is a latch nobody cleared
    if (!sc && !busting && g.busted && econ()) g.busted = false;
    if (!sc || sc.finished) return;
    if (!econ()) { abortArc("mode"); return; }
    if (!(dt > 0) || dt > 0.4) dt = 0.05;
    const P = CBZ.player, ch = CBZ.playerChar, c = sc.cop;
    if (P && P.dead) { abortArc("dead"); return; }
    sc.t += dt; sc.total += dt;
    // YOUR CONTROLS ARE YOURS while an officer's hands are the only thing
    // walking you (the take: your input is the struggle); they are the
    // scene's only once you are shut in the car or at the desk
    const locked = !(sc.take && !sc.take.done) && sc.phase !== "cuffed";
    if (P) { P._cityArrested = locked; if (locked) P.speed = 0; }
    if (sc.stars0 == null) sc.stars0 = Math.max(1, g.wanted | 0);

    // ---- THE ISLAND LOCK-UP (islandHold): behind the bars, then the van ----
    if (sc.phase === "cell") { islandCellTick(sc, dt); return; }
    // ---- THE BOOKING DESK: bail named, and askable, before the transfer ----
    if (sc.phase === "booking") { bookingTick(sc, dt); return; }

    // ---- LEGACY (flag off, or an arc that gave up): the original pose. ----
    if (sc.phase === "legacy") {
      if (ch) {
        ch.handsUp = sc.t < 0.75;
        ch.cuffed = sc.t >= 0.62;
        if (CBZ.animChar) CBZ.animChar(ch, 0, dt);
      }
      if (c && !c.dead && P) {
        c._arrestingPlayer = true; c.curTarget = null; c.npcTarget = null; c.speed = 0;
        if (c.group) turnTo(c, P.pos.x - c.pos.x, P.pos.z - c.pos.z, dt);
      }
      if (sc.t >= sc.dur) finishBustScene(sc);
      return;
    }

    // a scene that has run away with itself still concludes the arrest
    if (sc.total > ARC_MAX) { bookIn(sc); return; }
    // the arresting officer can be shot out from under the arc — the nearest
    // other unit takes over rather than the scene stalling on a corpse.
    if (!c || c.dead || c.ko > 0) {
      let alt = null, bd = 26;
      for (const o of CBZ.cityCops || []) {
        if (!o || o.dead || o.ko > 0 || !P) continue;
        const d = Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z);
        if (d < bd) { bd = d; alt = o; }
      }
      if (alt) sc.cop = alt;
      else if (sc.phase !== "ride") { bookIn(sc); return; }
    }
    const cop = sc.cop;
    if (cop && !cop.dead) { cop._arrestingPlayer = true; cop.curTarget = null; cop.npcTarget = null; cop.rage = null; }

    // ---------- 0. CUFFED BY THE TAKE: he tells you, and the walk starts ----------
    if (sc.phase === "cuffed") {
      if (!sc._told) {
        sc._told = true; sc._tied = true;
        g.cityHolstered = true;
        const line = arrestLine(sc);
        if (cop && CBZ.citySay) CBZ.citySay(cop, line, "#9fc3ff", { secs: 3.0, force: true });
      }
      const found = P ? findCruiser(P, cop) : null;
      if (!found && sc.petty) { if (sc.take) sc.take.finish(); bookIn(sc); return; }       // processed on the kerb
      if (!found) { sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) { if (sc.take) sc.take.finish(); bookIn(sc); } return; }
      sc.car = found.car; sc.ourCar = found.ours; sc.car.ai = false; sc.car._arrestRide = true; sc.car.v = 0; sc.phase = "walk"; sc.t = 0;
      return;
    }

    // ---------- 1. HANDS UP: the last metre, and a squared-up officer ----------
    if (sc.phase === "hands") {
      g.cityHolstered = true;
      if (ch) { ch.handsUp = true; ch.cuffed = false; if (CBZ.animChar) CBZ.animChar(ch, 0, dt); }
      if (cop && !cop.dead && P && cop.group && CBZ.moves) {
        // the last metre through the motor: he brakes onto 1.4 m and squares
        // up at a bounded turn, never a slide with a snapped heading
        const dx = P.pos.x - cop.pos.x, dz = P.pos.z - cop.pos.z;
        const m = CBZ.moves.motor(cop);
        _copHands.face = Math.atan2(dx, dz);
        CBZ.moves.step(m, cop.pos, cop.group.rotation.y, P.pos.x, P.pos.z, _copHands, dt);
        cop.group.rotation.y = m.yaw;
        if (CBZ.moves.feet) CBZ.moves.feet(cop, cop.pos, dt);
        cop.group.position.set(cop.pos.x, cop.pos.y || 0, cop.pos.z);
        if (CBZ.animChar && cop.char) CBZ.animChar(cop.char, m.gs, dt);
        cop.speed = 0;
      }
      if (sc.t >= HANDS_T) { sc.phase = "cuff"; sc.t = 0; }
      return;
    }

    // ---------- 2. THE CUFFS GO ON: HIS hands, your wrists (CBZ.verbs.cuff:
    // he turns you round, both wrists behind your back, the ratchet) ----------
    if (sc.phase === "cuff") {
      const V = CBZ.verbs;
      if (!sc._cuffTried) {
        sc._cuffTried = true;
        if (V && V.cuff && cop && !cop.dead) sc.cuffS = V.cuff(cop, V.playerActor(), { far: true, lift: true, onOutcome: function (S, k) { if (k === "cuffed") sc._tiedNow = true; } });
      }
      // TORE LOOSE before the cuffs closed (verbs.js struggle): the arrest is
      // off and you are resisting, which the street already has a report for
      if (sc.cuffS && sc.cuffS.done && !sc._tied && sc.cuffS.result && sc.cuffS.result.outcome === "escaped") {
        const x = P ? P.pos.x : 0, z = P ? P.pos.z : 0;
        abortArc("escaped");
        if (CBZ.cityCrime) { try { CBZ.cityCrime(60, { instant: true, x: x, z: z, type: "resisting" }); } catch (e) {} }
        return;
      }
      const cuffing = sc.cuffS && !sc.cuffS.done;
      // NO HANDS ON YOU, NO CUFFS ON YOU: his cuff verb could not start, or
      // it ended without closing them. It used to close them anyway on a
      // clock (0.16 s with nobody touching you, or 3 s into a struggle).
      if (!sc._tied && (!sc.cuffS || (sc.cuffS.done && !sc._tiedNow))) {
        abortArc("escaped");
        return;
      }
      if (ch && CBZ.animChar) CBZ.animChar(ch, 0, dt);
      if (!sc._tied && sc._tiedNow) {
        sc._tied = true;
        if (CBZ.cityRestrain && CBZ.cityRestrain.cuffPlayer) { try { CBZ.cityRestrain.cuffPlayer(true); } catch (e) {} }
        if (!sc.cuffS && CBZ.sfx) { try { CBZ.sfx("reload"); } catch (e) {} }       // the ratchet click (the verb has its own)
        // no "CUFFED" card: the cuffs on your wrists say it
        if ((sc.opts || {}).bigLabel && CBZ.city && CBZ.city.big) CBZ.city.big(sc.opts.bigLabel);
        // the officer tells you where this ride ends, on screen, over him
        const line = arrestLine(sc);
        if (cop && CBZ.citySay) CBZ.citySay(cop, line, "#9fc3ff", { secs: 3.0, force: true });
      }
      if (cop && !cop.dead && P) {
        cop.speed = 0;
        if (cop.group && !cuffing) turnTo(cop, P.pos.x - cop.pos.x, P.pos.z - cop.pos.z, dt);
        if (CBZ.animChar && cop.char) CBZ.animChar(cop.char, 0, dt);
      }
      if (sc.t >= CUFF_T && !cuffing) {
        const found = P ? findCruiser(P, cop) : null;
        if (!found && sc.petty) { bookIn(sc); return; }       // no unit to ride in: processed on the kerb
        if (!found) { sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) { bookIn(sc); return; } }
        else { sc.car = found.car; sc.ourCar = found.ours; sc.car.ai = false; sc.car._arrestRide = true; sc.car.v = 0; sc.phase = "walk"; sc.t = 0; }
      }
      return;
    }

    // ---------- 3. THE PERP WALK: marched to the car, one pace ahead ----------
    if (sc.phase === "walk") {
      const car = sc.car;
      if (!car || car.dead) { sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) { if (sc.take) sc.take.finish(); bookIn(sc); } return; }
      // THE DOOR OF A REAL BACK SEAT: the kerb side first (the car's right),
      // where you stand to be put through it (city/boarding.js seatFor)
      if (!sc._seatId) sc._seatId = arrestSeatId(car, null);
      const door = (sc._seatId && seatStand(car, sc._seatId)) || seatAt(car, { x: seatOf("rear").x - 1.35, z: seatOf("rear").z });
      const dd = P ? Math.hypot(door.x - P.pos.x, door.z - P.pos.z) : 0;
      if (sc.take) {
        // THE TAKE WALKS YOU (arrest.js): his hand on your arm, the other on
        // the cuffs, round the walls on the nav grid. Dead weight slows him;
        // pulling away is a fight; a crowd in the way is told to move and a
        // walled-off door is given up for the far one (stalled, below).
        sc._goal = door;
        // the walk gets as long as the walk is (a unit parked 40 m off is a
        // half-minute perp walk at his pace)
        if (sc._cap == null && P) sc._cap = Math.max(MARCH_MAX * 2.2, dd / WALK_SPD * 1.8 + 6);
        // at the door, or near enough that the last steps are your own walk
        // to the handle (CBZ.moves.board's walk): never a cut into the seat
        if (sc.take.phase === "arrived" || (sc.t >= sc._cap && dd < 12)) {
          sc.take.finish(); sc.take = null; sc._goal = null;
          sc.phase = "door"; sc.t = 0;
        } else if (sc.t >= sc._cap) {
          if (!sc._farTry) {
            // the whole walk and still nowhere near it: the far door, a fresh clock
            sc._farTry = true;
            const alt = arrestSeatId(car, sc._seatId === "rearR" ? "rearL" : "rearR");
            if (alt) sc._seatId = alt;
            sc._cap = sc.t + Math.max(MARCH_MAX * 2.2, dd / WALK_SPD * 1.8 + 6);
            sc.take.path = null;
          } else {
            // no way to that car on foot: he walks you in instead
            car._arrestRide = false; car.ai = !!car.road;
            sc.car = null;
            sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc);
            if (!sc.gate) { sc.take.finish(); sc.take = null; bookIn(sc); }
          }
        }
        return;
      }
      const moved = marchTo(P, ch, cop, door.x, door.z, dt);
      if (moved <= 0.0001 || (sc.t >= MARCH_MAX && moved < 12)) { sc.phase = "door"; sc.t = 0; }
      else if (sc.t >= MARCH_MAX * 3) { sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) bookIn(sc); }
      return;
    }


    // ---------- 4. THE DOOR: he opens it, you go in, he shuts it ----------
    /* A REAL BACK SEAT THROUGH A REAL DOOR. The officer stands at the door
       he has opened; you go through it on the one posture layer every car
       door uses (CBZ.moves.board: the step to the sill, the duck, the hips
       down onto the cushion) and the seat holds you there for the ride
       (vehicles.js's seat solve, CBZ.carSeatPlayer). His hands put you
       through it: yours are behind your back, so the beat touches nothing.
       This used to set your position onto the bench half a second in. */
    if (sc.phase === "door") {
      dropHolds(sc);                                 // he lets go of your arm at the door
      if (ch) ch.cuffed = true;
      const car = sc.car;
      if (!car || car.dead) { sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) bookIn(sc); return; }
      if (cop && !cop.dead) cop._pulling = true;     // police.js: his beat stands down while he works the car
      if (sc._board == null) sc._board = (sc._seatId && startBoard(sc)) || false;
      if (sc._board) {
        // the officer by the open door, watching you in
        const hs = CBZ.boarding && CBZ.boarding.helpSpot ? CBZ.boarding.helpSpot(P) : null, spot = hs || doorSpot(car, sc._seatId);
        if (cop && !cop.dead && spot && P) copWalkTo(cop, spot.x, spot.z, dt, hs ? hs.fx : P.pos.x, hs ? hs.fz : P.pos.z);
        if (sc._board.done) {
          sc.seated = sc._seatId; sc._inSeat = true;
          seatHold(sc, dt);
          sc.phase = "load"; sc.t = 0;
          return;
        }
        if (!sc._board.fail && sc.t < 16) return;
        sc._board = false; sc.t = 0;                 // the beat broke off: the bench pin below
      }
      if (ch && CBZ.animChar) CBZ.animChar(ch, 0, dt);
      // NO SEAT MODEL OR NO DOOR BEAT (a body with no cabin): the bench pin
      if (car && !car.dead && sc.t >= DOOR_T * 0.5 && P) {
        const w = seatAt(car, seatOf("rear"));
        P.pos.x = w.x; P.pos.z = w.z; P.vy = 0;
        if (ch && ch.group) { ch.group.position.set(w.x, -0.62, w.z); ch.group.rotation.y = car.heading; }
      }
      if (cop && !cop.dead && car) sitRig(cop, car, seatOf("driver"));
      if (sc.t >= DOOR_T) {
        sc.phase = "ride"; sc.t = 0; sc.route = undefined;
        sc.gate = gateFor(sc);
        startRideCamera(sc);
      }
      return;
    }

    // ---------- 4b. HE SHUTS YOU IN, WALKS ROUND AND GETS IN HIMSELF ----------
    if (sc.phase === "load") {
      const car = sc.car;
      if (!car || car.dead) { endCarJob(sc); sc.phase = "walkin"; sc.t = 0; sc.gate = gateFor(sc); if (!sc.gate) bookIn(sc); return; }
      seatHold(sc, dt);
      if (sc.t < 0.6) { const B = CBZ.boarding; if (B && B.door) B.door(car, sc.seated, Math.min(1, 1.15 - sc.t / 0.6 * 1.15)); if (B && B.shutBy && cop && !cop.dead) B.shutBy(cop, car, sc.seated); }
      else if (!sc._slam) { sc._slam = true; if (CBZ.sfxAt && car.pos) { try { CBZ.sfxAt("door_close", car.pos.x, car.pos.z, {}); } catch (e) {} } }
      const r = sc.t < 0.75 ? "busy" : copBoardTick(sc, dt);
      if (r === "busy") return;
      if (r === "fallback" && cop && !cop.dead) sitRig(cop, car, seatOf("driver"));
      sc.phase = "ride"; sc.t = 0; sc.route = undefined;
      sc.gate = gateFor(sc);
      startRideCamera(sc);
      return;
    }

    // ---------- 5. THE RIDE ----------
    if (sc.phase === "ride") { ride(sc, P, ch, cop, dt); return; }

    // ---------- 6. ARRIVAL: out of the car at the jail gate ----------
    // out through the door you went in by (CBZ.moves.alight), and the officer
    // out of his (city/boarding.js's door arc)
    if (sc.phase === "arrive") {
      const car = sc.car;
      if (sc._inSeat && !sc._out) seatHold(sc, dt);
      if (sc.t >= ARRIVE_T * 0.45 && car && P && !sc._out) {
        sc._out = true;
        sc._alighting = !!(sc.seated && startAlight(sc));
        if (!sc._alighting) {
          releaseSeat(sc);
          const w = seatAt(car, { x: seatOf("rear").x - 1.5, z: seatOf("rear").z });
          P.pos.x = w.x; P.pos.z = w.z; P.vy = 0; P.grounded = true;
          if (ch && ch.group) ch.group.position.set(w.x, 0, w.z);
        }
        if (cop && !cop.dead) {
          if (cop._cbzSeat && cop._cbzSeat.veh === car && CBZ.boarding && CBZ.boarding.alight) CBZ.boarding.alight(cop);
          else if (cop.group) {
            const cw = seatAt(car, { x: seatOf("driver").x + 1.5, z: seatOf("driver").z });
            cop.pos.set(cw.x, 0, cw.z); cop.group.position.set(cw.x, 0, cw.z);
          }
        }
      }
      if (ch) { ch.cuffed = true; if (!sc._alighting && CBZ.animChar) CBZ.animChar(ch, 0, dt); }
      const youBusy = sc._alighting && CBZ.moves && CBZ.moves.carBeat && CBZ.moves.carBeat(P);
      const copBusy = cop && !cop.dead && (cop._cbzArc || (cop._cbzSeat && cop._cbzSeat.veh === car));
      if (sc.t >= ARRIVE_T && !youBusy && (!copBusy || sc.t >= ARRIVE_T + 5)) {
        if (sc.cine && CBZ.cineAbort) { try { CBZ.cineAbort(); } catch (e) {} }
        sc.cine = false;
        // the unit stays PARKED at the jail (ai stays off) rather than rejoining
        // traffic from a place it was never routed to.
        if (sc.car) { sc.car._arrestRide = false; sc.car.ai = false; sc.car.v = 0; }
        endCarJob(sc);
        sc.phase = "walkin"; sc.t = 0;
        sc._escTried = false;                        // his hand goes back on your arm for the walk-in
      }
      return;
    }

    // ---------- 7. THROUGH THE GATE TO THE DESK ----------
    if (sc.phase === "walkin") {
      if (cop) cop._pulling = false;
      const gate = sc.gate || (sc.gate = gateFor(sc));
      if (!gate) { if (sc.take) sc.take.finish(); bookIn(sc); return; }
      // A GATE WITH A WAY IN (an island station: the step, inside the door,
      // the hall, the cell door, the cell): walked point by point, the last
      // one being the desk
      if (gate.path && gate.path.length) {
        // ROUND THE CAR, NOT INTO IT. The unit can be parked between you and
        // the door (on the islands it is often the station's own bay car,
        // nose-in on the forecourt, and you get out on its far side). With
        // no nav grid under the islands the escort used to walk you straight
        // into the bodywork until the walk timed out and the island's lock-up
        // was skipped. The way round the near end goes in front of the path.
        if (sc._wp == null) { sc._wp = 0; if (P && sc.car) { const dt0 = carDetour(sc.car, P.pos.x, P.pos.z, gate.path[0].x, gate.path[0].z); if (dt0) gate.path = dt0.concat(gate.path); } }
        const last = sc._wp >= gate.path.length - 1;
        const wp = gate.path[Math.min(sc._wp, gate.path.length - 1)];
        const AR0 = CBZ.arrest;
        if (!sc.take && !sc._walkTake && AR0 && AR0.take && cop && !cop.dead) {
          sc._walkTake = true;
          sc.take = CBZ.cityArrestTake(cop, { arc: sc.opts && sc.opts.arc, arcWalk: true }) || null;
          if (sc.take === true) sc.take = null;
        }
        if (sc.take) {
          sc._goal = wp;
          if (sc.take.phase === "arrived") {
            // the next point is his goal at once: the take ticks before this
            // file, and a goal left on the point just reached arrived again
            // on the next frame and skipped every other point (the cell)
            if (!last) { sc._wp++; sc.t = 0; sc._goal = gate.path[Math.min(sc._wp, gate.path.length - 1)]; if (sc.take.resume) sc.take.resume(); return; }
            sc.take.finish(); sc.take = null;
            sc.atDesk = true;
            bookIn(sc); return;
          }
          if (sc.t >= MARCH_MAX * 2.2) { sc.take.finish(); sc.take = null; bookIn(sc); }
          return;
        }
        const movedW = marchTo(P, ch, cop, wp.x, wp.z, dt);
        if (movedW <= 0.0001) {
          if (!last) { sc._wp++; sc.t = 0; return; }
          sc.atDesk = true;
          bookIn(sc); return;
        }
        if (sc.t >= MARCH_MAX) { bookIn(sc); return; }
        return;
      }
      let target = (!sc._atGate && gate.gate) ? gate.gate : (gate.desk || gate);
      // round the parked unit first, if a stall put a way round it in front
      if (sc._det && sc._det.length && P) {
        if (Math.hypot(sc._det[0].x - P.pos.x, sc._det[0].z - P.pos.z) < 0.9) sc._det.shift();
        if (sc._det.length) target = sc._det[0];
      }
      // NOBODY WALKS A PRISONER ACROSS TOWN. Far from the door with no unit:
      // keep calling one, and the moment it is there, the walk is to its door.
      if (!sc.car && P && Math.hypot(target.x - P.pos.x, target.z - P.pos.z) > 45) {
        sc._unitT = (sc._unitT || 0) - dt;
        if (sc._unitT <= 0) {
          sc._unitT = 2;
          const found = findCruiser(P, cop);
          if (found) {
            if (sc.take && !sc.take.done) { sc.take.path = null; }
            sc.car = found.car; sc.ourCar = found.ours; sc.car.ai = false; sc.car._arrestRide = true; sc.car.v = 0;
            sc.phase = "walk"; sc.t = 0; sc._cap = null; sc._seatId = null; sc._inCap = null; sc._walkTake = false; sc._unitT = 0;
            return;
          }
        }
      }
      // cuffed and walked in by the take (a fresh one after the ride)
      const AR = CBZ.arrest;
      if (!sc.take && !sc._walkTake && AR && AR.take && cop && !cop.dead) {
        sc._walkTake = true;
        sc.take = CBZ.cityArrestTake(cop, { arc: sc.opts && sc.opts.arc, arcWalk: true }) || null;
        if (sc.take === true) sc.take = null;
      }
      if (sc.take) {
        sc._goal = target;
        if (sc.take.phase === "arrived") {
          // at the sally port: a prison collar is booked here (the cut);
          // only a petty one is walked on in to the precinct desk
          if (!sc._atGate && gate.gate && sc.petty) { sc._atGate = true; sc.t = 0; if (sc.take.resume) sc.take.resume(); return; }
          sc.take.finish(); sc.take = null;
          sc.atDesk = true;                 // you WALKED in — no teleport happened
          bookIn(sc); return;
        }
        // the walk gets as long as the walk is (the kerb can be 40 m from the
        // sally port): his pace, with slack, never less than the old cap
        if (sc._inCap == null && P) sc._inCap = Math.max(MARCH_MAX * 2.2, Math.hypot(target.x - P.pos.x, target.z - P.pos.z) / WALK_SPD * 1.6 + 6);
        if (sc.t >= (sc._inCap || MARCH_MAX * 2.2)) { sc.take.finish(); sc.take = null; bookIn(sc); }
        return;
      }
      const moved = marchTo(P, ch, cop, target.x, target.z, dt);
      if (moved <= 0.0001) {
        if (!sc._atGate && gate.gate && sc.petty) { sc._atGate = true; sc.t = 0; return; }
        sc.atDesk = true;                 // you WALKED in — no teleport happened
        bookIn(sc); return;
      }
      if (sc.t >= MARCH_MAX) { bookIn(sc); return; }
      return;
    }

    bookIn(sc);
  });

  // ONE march step, shared by both perp walks: the player is walked to (tx,tz)
  // and the officer holds ESCORT_D behind, which is city/restrain.js's own
  // escort offset rather than a second opinion about how far back that is.
  // Returns the distance still to run (0 = arrived).
  const _copHands = { speed: 2.4, stop: 1.4, face: null, lod: 1 };
  const _copEscort = { speed: 2.6, stop: 0.12, face: null, strafe: true, vffX: 0, vffZ: 0, lod: 1 };
  // THE MARCH IS A HOLD (CBZ.verbs.escort): his hand on your arm, the other on
  // the cuffs, you a pace in front. He walks (through CBZ.moves, V.walk) and
  // you go where his hands send you.
  function marchHold(cop) {
    const sc = arrestScene, V = CBZ.verbs;
    if (!sc || !V || !V.escort || !cop || cop.dead) return null;
    if (sc.escS && !sc.escS.done) return sc.escS.a === cop ? sc.escS : null;
    if (sc._escTried) return null;
    sc._escTried = true;
    sc.escS = V.escort(cop, V.playerActor(), { far: true });
    return sc.escS;
  }
  function marchTo(P, ch, cop, tx, tz, dt) {
    if (!P) return 0;
    const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz);
    const S = marchHold(cop);
    if (S) {
      if (d <= 0.55) {
        if (ch && CBZ.animChar) CBZ.animChar(ch, 0, dt);
        return 0;
      }
      const ux = dx / d, uz = dz / d;
      const sc = arrestScene, lp = sc._lp || (sc._lp = { x: P.pos.x, z: P.pos.z });
      const v = Math.hypot(P.pos.x - lp.x, P.pos.z - lp.z) / Math.max(dt, 1e-4);
      lp.x = P.pos.x; lp.z = P.pos.z;
      if (S.phase !== "approach") CBZ.verbs.walk(S, S, tx - ux * S.work, tz - uz * S.work, WALK_SPD, dt, Math.atan2(ux, uz));
      if (ch && CBZ.animChar) CBZ.animChar(ch, v, dt);
      if (CBZ.cam) {
        const want = Math.atan2(ux, uz) + Math.PI;
        CBZ.cam.yaw = CBZ.lerpAngle ? CBZ.lerpAngle(CBZ.cam.yaw, want, 1 - Math.pow(0.55, dt)) : want;
      }
      if (cop.target) cop.target.set(cop.pos.x, 0, cop.pos.z);
      cop.speed = 0;
      return d;
    }
    /* NO HANDS ON YOU, NO MARCH. This branch used to walk the player himself
       toward the goal (bodyMove with nobody holding him) with the officer
       trailing behind: a man in cuffs gliding down the street on his own.
       Now the officer comes to you and takes your arm — the hold above is
       tried again every half second — and until he has it you stand. */
    if (ch && CBZ.animChar) CBZ.animChar(ch, 0, dt);
    if (d <= 0.55) {
      if (cop && !cop.dead && CBZ.animChar && cop.char) CBZ.animChar(cop.char, 0, dt);
      return 0;
    }
    const sc0 = arrestScene;
    if (sc0) {
      sc0._escRetry = (sc0._escRetry || 0) - dt;
      if (sc0._escRetry <= 0) { sc0._escRetry = 0.5; if (!(sc0.escS && !sc0.escS.done)) sc0._escTried = false; }
    }
    if (cop && !cop.dead && cop.group && CBZ.moves) {
      const ux = d > 0.01 ? dx / d : 0, uz = d > 0.01 ? dz / d : 1;
      copWalkTo(cop, P.pos.x - ux * 0.75, P.pos.z - uz * 0.75, dt, P.pos.x, P.pos.z);
    }
    return Math.max(d, 0.0002);
  }

  /* ============================================================
     THE UNIT'S BACK SEAT — the door, the seat, the officer at the car
     ============================================================ */
  const seats = () => CBZ.carSeats || null;
  // car-local (x, z) -> world, in the car's own heading (carseats.js's frame)
  function carPt(car, lx, lz) {
    const h = car.heading || 0;
    return { x: car.pos.x + lx * Math.cos(h) + lz * Math.sin(h), z: car.pos.z - lx * Math.sin(h) + lz * Math.cos(h) };
  }
  function carLocal(car, wx, wz) {
    const h = car.heading || 0, dx = wx - car.pos.x, dz = wz - car.pos.z;
    return { x: dx * Math.cos(h) - dz * Math.sin(h), z: dx * Math.sin(h) + dz * Math.cos(h) };
  }
  // waypoints round a parked car when the straight line from (ax,az) to
  // (bx,bz) runs through it (its box padded by half a body), else null
  function carDetour(car, ax, az, bx, bz) {
    if (!car || !car.pos || car.dead) return null;
    const dims = car.group && car.group.userData && car.group.userData.vehicleDims;
    const hw = (((dims && dims.width) || 1.9) / 2) + 0.55, hl = (((dims && dims.length) || 4.7) / 2) + 0.55;
    const through = function (p, q) {
      for (let i = 1; i < 24; i++) {
        const t = i / 24, x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t;
        if (Math.abs(x) < hw && Math.abs(z) < hl) return true;
      }
      return false;
    };
    const B = carLocal(car, bx, bz);
    let cur = carLocal(car, ax, az);
    if (!through(cur, B)) return null;
    // a small visibility graph round the box: the clear corner that makes
    // the shortest way on, until the last leg is clear of the car
    const corners = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const l = { x: sx * (hw + 0.4), z: sz * (hl + 0.7) };
      const w = carPt(car, l.x, l.z);
      if (spotClear(w.x, w.z, car)) corners.push(l);
    }
    const out = [], used = [];
    for (let k = 0; k < 3 && through(cur, B); k++) {
      let best = null, bd = Infinity;
      for (let i = 0; i < corners.length; i++) {
        const c = corners[i];
        if (used.indexOf(c) >= 0 || through(cur, c)) continue;
        const d = Math.hypot(c.x - cur.x, c.z - cur.z) + Math.hypot(B.x - c.x, B.z - c.z);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) break;
      used.push(best); out.push(carPt(car, best.x, best.z)); cur = best;
    }
    return out.length ? out : null;
  }
  function spotClear(x, z, except) {
    if (!CBZ.queryCollidersNear) return true;
    const L = CBZ.queryCollidersNear(x, z, 2.5, []) || [];
    const P = CBZ.player, py = P && P.pos ? (P.pos.y || 0) : 0;
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c || (except && except.group && c.ref === except.group)) continue;
      if (c.y1 != null && c.y1 < py + 0.3) continue;
      const nx = Math.max(c.minX, Math.min(x, c.maxX)), nz = Math.max(c.minZ, Math.min(z, c.maxZ));
      if (Math.hypot(nx - x, nz - z) < 0.45) return false;
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const o = cars[i];
      if (!o || o === except || o.dead || !o.pos) continue;
      if (Math.hypot(o.pos.x - x, o.pos.z - z) < 2.6) return false;
    }
    return true;
  }
  // the kerb-side back seat (the car's right), else the other back seat, else up front
  function arrestSeatId(car, prefer) {
    const S = seats(); if (!S || !car) return null;
    // a prisoner rides in the BACK, behind the cage: never up front beside
    // the officer (a unit with both rear seats taken is not his ride)
    const order = prefer === "rearL" ? ["rearL", "rearR"] : ["rearR", "rearL"];
    for (let i = 0; i < order.length; i++) {
      if (S.seat(car, order[i]) && !S.occupant(car, order[i])) return order[i];
    }
    return null;
  }
  // where you stand to be put through that seat's door
  function seatStand(car, id) {
    const B = CBZ.boarding;
    const f = id && B && B.seatFor ? B.seatFor(car, id) : null;
    return f ? { x: f.x, z: f.z } : null;
  }
  // beside the open door's back edge, out of its swing: where he holds it
  function doorSpot(car, id) {
    const S = seats(); const st = S && S.seat(car, id);
    const d = st && st.doorId ? S.door(car, st.doorId) : null;
    if (!d) return null;
    return carPt(car, d.side * (Math.abs(d.x) + 0.6), d.z0 - 0.45);
  }
  // a crowd between you and the car is told to move, and moves
  let wayT = -1e9;
  function clearWay(cop) {
    const P = CBZ.player; if (!P) return;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p.restraint || p.inCar || p._npcAttached || p._cbzArc || p.culled || !p.pos || !p.target || !p.target.set) continue;
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.8 || d < 0.01) continue;
      p.state = "walk"; p.path = null; p.pause = 0;
      p.target.set(p.pos.x + dx / d * 3.2, 0, p.pos.z + dz / d * 3.2);
      p.fear = Math.max(p.fear || 0, 2);
    }
    if (cop && !cop.dead && CBZ.citySay && (CBZ.now || 0) - wayT > 5000) {
      wayT = CBZ.now || 0;
      try { CBZ.citySay(cop, "Move!", "#9fc3ff", { secs: 1.4, force: true }); } catch (e) {}
    }
  }
  // the take has not moved you for a while (arrest.js onStall)
  function stalled(hh) {
    const sc = arrestScene;
    if (!sc || sc.take !== hh) return;
    sc._stalls = (sc._stalls | 0) + 1;
    clearWay(hh.officer);
    hh.path = null; hh.pathT = 0;                  // a fresh plan from where you are
    // stuck on the walk in with a car in the way: round it, from here
    if (sc.phase === "walkin" && sc.car && sc.gate && !sc.gate.path && !(sc._det && sc._det.length) && (sc._detourN | 0) < 3) {
      const P = CBZ.player, gt = (!sc._atGate && sc.gate.gate) ? sc.gate.gate : (sc.gate.desk || sc.gate);
      const dt0 = P ? carDetour(sc.car, P.pos.x, P.pos.z, gt.x, gt.z) : null;
      if (dt0) { sc._det = dt0; sc._detourN = (sc._detourN | 0) + 1; }
    }
    if (sc.phase === "walkin" && sc.car && sc.gate && sc.gate.path && sc._wp != null && (sc._detourN | 0) < 3) {
      const P = CBZ.player, wp = sc.gate.path[Math.min(sc._wp, sc.gate.path.length - 1)];
      const dt0 = P && wp ? carDetour(sc.car, P.pos.x, P.pos.z, wp.x, wp.z) : null;
      if (dt0) { sc.gate.path.splice(sc._wp, 0, ...dt0); sc.t = 0; sc._detourN = (sc._detourN | 0) + 1; }
    }
    // twice stuck on the way to one door: the other side of the car
    if (sc.phase === "walk" && sc.car && sc._stalls % 2 === 0) {
      const alt = arrestSeatId(sc.car, sc._seatId === "rearR" ? "rearL" : "rearR");
      if (alt) sc._seatId = alt;
    }
  }
  // an officer walking to a point through the one motor (CBZ.moves)
  const _copWalk = { speed: 1.6, stop: 0.2, face: null, lod: 1 };
  function copWalkTo(cop, x, z, dt, faceX, faceZ) {
    if (!cop || cop.dead || !cop.group || !CBZ.moves) return 0;
    const d = Math.hypot(x - cop.pos.x, z - cop.pos.z);
    const m = CBZ.moves.motor(cop);
    const want = faceX != null ? Math.atan2(faceX - cop.pos.x, faceZ - cop.pos.z) : null;
    if (d > 0.25) {
      _copWalk.face = d < 1.2 ? want : null;
      CBZ.moves.step(m, cop.pos, cop.group.rotation.y, x, z, _copWalk, dt);
      cop.group.rotation.y = m.yaw;
    } else if (want != null) cop.group.rotation.y = CBZ.moves.face(m, cop.group.rotation.y, want, dt);
    if (CBZ.moves.feet) CBZ.moves.feet(cop, cop.pos, dt);
    cop.group.position.set(cop.pos.x, cop.pos.y || 0, cop.pos.z);
    if (cop.target && cop.target.set) cop.target.set(cop.pos.x, 0, cop.pos.z);
    cop.speed = 0;
    if (CBZ.animChar && cop.char) CBZ.animChar(cop.char, d > 0.25 ? (m.gs || 0) : 0, dt);
    return d;
  }
  // the door leaf through a beat, with no hand of yours on it (yours are tied)
  function leafBeat(car, id) {
    const B = CBZ.boarding;
    return function (name, u) {
      let t = 0;
      if (name === "pull") t = 0.55 * u;
      else if (name === "swing") t = 0.55 + 0.45 * u;
      else if (name === "open") t = u;
      else if (name === "wait" || name === "in" || name === "out" || name === "step") t = 1;
      else if (name === "shut") t = 1 - u;
      if (B && B.door) B.door(car, id, t);
    };
  }
  function startBoard(sc) {
    const P = CBZ.player, car = sc.car, B = CBZ.boarding, MV = CBZ.moves, id = sc._seatId;
    if (!P || !car || !id || !B || !B.pullSpec || !MV || !MV.board) return null;
    if (B.helpWith) B.helpWith(P, sc.cop || null);
    const V = B.pullSpec(car, id, P, {});
    if (!V) return null;
    if (!V.helper) V.beat = leafBeat(car, id);          // (with an officer there it is his hands on the door, and one on your head: boarding.js)
    const job = { done: false, fail: false };
    const ok = MV.board(P, V, {
      onDone: function () { job.done = true; },
      onAbort: function () { job.fail = true; },
    });
    return ok ? job : null;
  }
  // you, in that seat, for as long as the scene holds you (the seat solve
  // vehicles.js runs for any seat: city/carseats.js's `scene` claim)
  function seatHold(sc, dt) {
    const P = CBZ.player, car = sc.car, S = seats();
    if (!P || !car || !sc.seated || !S) return false;
    if (!S.occupant(car, sc.seated)) S.claim(car, sc.seated, { kind: "player", ref: P, scene: true });
    const st = S.seat(car, sc.seated);
    if (st) { const w = carPt(car, st.x, st.z); P.pos.x = w.x; P.pos.z = w.z; }
    P.vy = 0; P.grounded = true; P.speed = 0;
    if (CBZ.playerChar) CBZ.playerChar.cuffed = true;
    return !!(CBZ.carSeatPlayer && CBZ.carSeatPlayer(car, dt));
  }
  function releaseSeat(sc) {
    const S = seats(), car = sc && sc.car, P = CBZ.player;
    if (sc) sc._inSeat = false;
    if (S && car && sc.seated) { const o = S.occupant(car, sc.seated); if (o && o.ref === P) S.release(car, sc.seated); }
    if (CBZ.carDriverRelease) { try { CBZ.carDriverRelease(); } catch (e) {} }
  }
  // view.js asks before standing a seated rig up (nobody driving = no seat)
  CBZ.cityArrestSeated = function () { const sc = arrestScene; return !!(sc && !sc.finished && sc.seated && sc._inSeat); };
  function startAlight(sc) {
    const P = CBZ.player, car = sc.car, B = CBZ.boarding, MV = CBZ.moves, id = sc.seated;
    releaseSeat(sc);
    if (!P || !car || !B || !B.pullSpec || !MV || !MV.alight) return false;
    const V = B.pullSpec(car, id, P, { alight: true });
    if (!V) return false;
    V.beat = leafBeat(car, id);
    return !!MV.alight(P, V, {});
  }
  /* HE GETS IN HIMSELF: round the car to his own door (the tail or the nose,
     whichever is nearer), the same door beats as anybody (CBZ.moves.board),
     and the seat holds him (city/boarding.js load: npclife). Returns
     "busy" | "done" | "fallback". */
  function copBoardTick(sc, dt) {
    const cop = sc.cop, car = sc.car, S = seats(), B = CBZ.boarding, MV = CBZ.moves;
    if (!cop || cop.dead) return "done";
    if (cop._cbzSeat && cop._cbzSeat.veh === car) return "done";
    const J = sc._cb || (sc._cb = { phase: "go", t: 0, wp: null, wi: 0, mv: 0, seat: null });
    J.t += dt;
    if (J.t > 14 || !S || !B || !B.pullSpec || !B.load || !MV || !MV.board) return "fallback";
    if (!J.seat) {
      const busyDrv = car.npcDriver && !car.npcDriver.dead;
      J.seat = (!busyDrv && S.seat(car, "driver") && !S.occupant(car, "driver")) ? "driver"
        : (S.seat(car, "shotgun") && !S.occupant(car, "shotgun") ? "shotgun" : null);
      if (!J.seat) return "fallback";
    }
    if (J.phase === "go") {
      if (!J.wp) {
        const st = S.seat(car, J.seat), m = S.of(car);
        const side = (st && st.side) || 1;
        const here = carLocal(car, cop.pos.x, cop.pos.z);
        J.wp = [];
        if (here.x * side < 0.4) {
          // the far flank: round the end of the car he is nearer
          const half = ((m && m.ci && m.ci.w) || 1.8) / 2 + 0.9;
          const dims = car.group && car.group.userData && car.group.userData.vehicleDims;
          const end = (((dims && dims.length) || 4.6) / 2 + 0.9) * (here.z < 0 ? -1 : 1);
          J.wp.push(carPt(car, -side * half, end), carPt(car, side * half, end));
        }
      }
      const w = J.wp[J.wi];
      if (w) {
        if (copWalkTo(cop, w.x, w.z, dt) < 0.6) J.wi++;
        return "busy";
      }
      const V = B.pullSpec(car, J.seat, cop, {});
      if (!V || !MV.board(cop, V, { onDone: function () { J.mv = 1; }, onAbort: function () { J.mv = -1; } })) return "fallback";
      J.phase = "board";
      return "busy";
    }
    if (J.mv === 1) return B.load(cop, car, J.seat) ? "done" : "fallback";
    if (J.mv === -1) return "fallback";
    return "busy";
  }
  // the car job is over (the ride ended, or the arc did): you out of the
  // seat's hold, him back on his beat
  function endCarJob(sc) {
    if (!sc) return;
    if (sc._inSeat) releaseSeat(sc);
    const cop = sc.cop;
    if (cop) {
      cop._pulling = false;
      if (cop._cbzSeat && sc.car && cop._cbzSeat.veh === sc.car && CBZ.boarding && CBZ.boarding.alight) {
        try { CBZ.boarding.alight(cop); } catch (e) {}
      }
    }
  }

  // THE RIDE'S CAMERA — three shots on city/cinematics.js's director. It also
  // buys the input lock and the holster for free; we keep ownership of the car
  // and both bodies so nothing lags a frame behind the bonnet.
  function startRideCamera(sc) {
    if (!CBZ.cinePlay || (CBZ.cineBusy && CBZ.cineBusy())) return;
    const carOf = () => sc.car;
    if (sc.car) fitCage(sc.car);
    const shot = (ox, oy, oz, lx, ly, lz) => function () {
      const car = carOf(); if (!car) return null;
      const h = car.heading, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
      return {
        pos: { x: car.pos.x + rx * ox + fx * oz, y: (car.pos.y || 0) + oy, z: car.pos.z + rz * ox + fz * oz },
        look: { x: car.pos.x + rx * lx + fx * lz, y: (car.pos.y || 0) + ly, z: car.pos.z + rz * lx + fz * lz },
      };
    };
    // THE BACK SEAT, FROM THE FRONT. The lens sits between the front seats at
    // eye height and looks back through the cage at you on the bench, the
    // side window behind you and the street going past it. Read off the real
    // seat model, so it is right in any cruiser body.
    const backSeat = function () {
      const car = carOf(), S = seats();
      const me = car && S && sc.seated ? S.seat(car, sc.seated) : null;
      const dr = car && S ? S.seat(car, "driver") : null;
      if (!me || !dr) return shot(0, 1.3, 0.2, -0.42, 1.0, -0.78)();
      const eyeY = (me.eye && me.eye.y) || (me.cushionY || 0.5) + 0.62;
      return shot(-me.x * 0.35, eyeY + 0.1, dr.z - 0.05, me.x * 1.15, eyeY - 0.18, me.z)();
    };
    const steps = [
      // pulling away, held from the kerb, the street watching you go
      { dur: LEG_T * 0.55, track: true, cam: shot(4.6, 2.4, -7.0, 0, 1.0, 0) },
      // CUT inside: you in the back, behind the cage, the city in the window
      { dur: 9, cut: true, track: true, rigid: true, hideRig: false, cam: backSeat },
      // the car in the street, from behind
      { dur: 10, cut: true, track: true, cam: shot(-1.9, 1.5, -3.2, 0, 1.0, 5.0) },
      // and back inside for the rest of the drive. Deliberately longer than
      // the drive: the arc aborts the scene the moment you are out of the car.
      { dur: RIDE_MAX + 10, cut: true, track: true, rigid: true, hideRig: false, cam: backSeat },
    ];
    sc.cine = CBZ.cinePlay(steps, { ride: sc }, function () { sc.cine = false; }, { noHolster: false });
  }

  /* THE CAGE. A unit that carries a prisoner has the partition between the
     front seats and the back bench: a frame and bars, fitted to the seat
     model of that body the first time it carries somebody. */
  let cageMat = null;
  function fitCage(car) {
    if (!car || !car.group || car._cage || !window.THREE) return;
    const S = seats();
    const dr = S && S.seat(car, "driver"), rr = S && (S.seat(car, "rearR") || S.seat(car, "rearL"));
    if (!dr || !rr) return;
    const T = window.THREE;
    if (!cageMat) cageMat = new T.MeshStandardMaterial({ color: 0x1c1f24, metalness: 0.6, roughness: 0.45 });
    const z = (dr.z + rr.z) * 0.5 + 0.08;
    const half = Math.max(Math.abs(dr.x), Math.abs(rr.x)) + 0.28;
    const y0 = Math.max(0.35, (rr.cushionY || 0.5) + 0.05);
    const y1 = Math.max(y0 + 0.5, (rr.roofY || dr.roofY || 1.4) - 0.06);
    const g = new T.Group(); g.name = "prisoner_cage";
    const box = (w, h, d, x, y) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), cageMat); m.position.set(x, y, z); g.add(m); };
    box(half * 2, 0.05, 0.05, 0, y1);              // the frame
    box(half * 2, 0.05, 0.05, 0, y0);
    box(half * 2, 0.04, 0.04, 0, (y0 + y1) * 0.5);
    const n = 13;
    for (let i = 0; i <= n; i++) box(0.022, y1 - y0, 0.022, -half + (2 * half) * i / n, (y0 + y1) * 0.5);
    car.group.add(g);
    car._cage = g;
  }

  /* THE RIDE DRIVES THE STREETS (owner, 2026-10-22: "when a cop car is taking
     you to the station they drive straight through buildings"). It used to
     steer on the BEARING of the station for 3.6 s and then roll a straight
     line at the door: through every house in between, on the islands most of
     all. Now the unit asks the one road router (systems/roadgraph.js plan,
     the same one the motorcade and the convoys drive) for the way from where
     it is parked to the station kerb, junction to junction in the right-hand
     lane, and follows that path: the bends cap its speed, it brakes for a car
     or a body in the lane ahead like traffic does, and it stops at the kerb.
     The sealed cut (you are on the back bench, the camera inside the car)
     still shortens a long drive, but only ALONG the route: the car is moved
     to the last stretch of the same road path, never off it. */
  // the drive is DRIVEN: only a ride longer than RIDE_LONG is shortened, and
  // then to its last RIDE_TAIL metres (owner: "the car actually drives you to
  // the station")
  const RIDE_LAT = 3.2, RIDE_BRAKE = 2.6, RIDE_ACC = 4.5, RIDE_TAIL = 260, RIDE_LONG = 520, RIDE_MAX = 75, PASS_LAT = 3.4;
  function rideWorld() {
    const RG = CBZ.roadGraph;
    if (!RG || !RG.plan) return null;
    const E = CBZ.econArena ? CBZ.econArena() : null;
    const roads = (E && E.roads) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.roads) || null;
    // the islands' gate is already the kerb in front of the door; the city's
    // station point is the building, made drivable through its way in
    const entryAt = !onIsles() && CBZ.cityNav && CBZ.cityNav.driveEntry ? CBZ.cityNav.driveEntry : null;
    return roads && roads.length ? { roads: roads, entryAt: entryAt } : null;
  }
  function ridePlan(sc, car) {
    const RG = CBZ.roadGraph, gate = sc.gate;
    if (!gate || !RG) return null;
    const W = rideWorld();
    if (!W) return null;
    let pl = null;
    try { pl = RG.plan(W, { x: car.pos.x, z: car.pos.z }, { x: gate.x, z: gate.z }, { r: 1.8, offRoad: 80 }); } catch (e) { pl = null; }
    if (!pl || !pl.ok || pl.kind !== "road" || !pl.pts || pl.pts.length < 2) return null;
    const P = RG.path(pl.pts, pl.radii, null);
    P.capC = P.caps(RIDE_SPD, RIDE_LAT, RIDE_BRAKE, 1);
    return P;
  }
  // the nearest thing in the lane ahead (a car, a person): metres to it, or 1e9.
  // A car that will not move (parked, abandoned, a wreck, nobody driving it)
  // is not traffic to queue behind: it is reported in _laneStatic instead and
  // the ride pulls out round it (ride() below). It used to hold the unit
  // until the ride's 75 s budget ran out, and "arrive" was 70-150 m short of
  // the jail with the walk-in timing out.
  const _laneStatic = { d: 1e9 };
  function stuckCar(o) {
    return !!(o._husk || o.abandoned || o._propParked || o.parked || o._playerLeft || o.wreckT > 0 || (!o.ai && !o.player && !o._arrestRide && Math.abs(o.v || 0) < 0.3));
  }
  function laneAhead(car, cop, lat) {
    const h = car.heading, fx = Math.sin(h), fz = Math.cos(h);
    let best = 1e9;
    _laneStatic.d = 1e9;
    const off = lat || 0;
    function look(o, half, isCar) {
      if (!o || o === car || (o.dead && !o._husk) || !o.pos) return;
      const dx = o.pos.x - car.pos.x, dz = o.pos.z - car.pos.z;
      const a = dx * fx + dz * fz;
      if (a <= 0 || a > 22) return;
      if (Math.abs(dx * fz - dz * fx - off) > 1.3 + half) return;
      const d = a - 2.4 - half;
      if (isCar && stuckCar(o)) { if (d < _laneStatic.d) _laneStatic.d = d; return; }
      if (d < best) best = d;
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) look(cars[i], 1.0, true);
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (p === cop || (p && p._cbzSeat && p._cbzSeat.veh === car)) continue;
      look(p, 0.3);
    }
    return best;
  }
  // lat: metres to the left of the path (the pass round a stopped car)
  function placeOnPath(car, R, s, dt, lat) {
    const q = CBZ.roadGraph.pathAt(R, s);
    const L = lat || 0, x = q.x + Math.cos(q.h) * L, z = q.z - Math.sin(q.h) * L;
    car.pos.x = x; car.pos.z = z;
    car.heading = dt > 0 && CBZ.lerpAngle ? CBZ.lerpAngle(car.heading, q.h, 1 - Math.pow(0.0005, dt)) : q.h;
    if (car.group) { car.group.position.set(x, car.group.position.y || 0, z); car.group.rotation.y = car.heading; }
  }

  function ride(sc, P, ch, cop, dt) {
    const car = sc.car;
    if (!car || car.dead) { sc.phase = "walkin"; sc.t = 0; sc.gate = sc.gate || gateFor(sc); if (!sc.gate) bookIn(sc); return; }
    car._arrestRide = true; car.ai = false;
    const gate = sc.gate || (sc.gate = gateFor(sc));
    if (!gate) { sc.phase = "arrive"; sc.t = 0; return; }
    if (sc.route === undefined) {
      sc.route = ridePlan(sc, car);
      sc.rs = 0; sc.rv = 0; sc.cut = false; sc.rideT = 0;
      if (sc.route) sc.rs = CBZ.roadGraph.projectS(sc.route, car.pos.x, car.pos.z, 0, 40);
    }
    sc.rideT += dt;
    // ALREADY THERE: the unit was the station's own, parked on its forecourt.
    // Nothing to drive (nosing it out of a bay into the car beside it is how
    // the island ride used to sit out its whole 75 s budget at the door).
    if (sc.rideT < 0.1 && Math.hypot(gate.x - car.pos.x, gate.z - car.pos.z) < 18) { car.v = 0; sc.phase = "arrive"; sc.t = 0; return; }
    const R = sc.route;
    if (R) {
      // ---- THE SEALED CUT, along the route: a long drive skips to its last
      // stretch while the camera is on the back bench (the elevator law) ----
      if (!sc.cut && sc.rideT >= LEG_T) {
        sc.cut = true;
        if (R.len - sc.rs > RIDE_LONG) {
          sc.rs = R.len - RIDE_TAIL;
          sc.rv = Math.min(sc.rv, CBZ.roadGraph.capAt(R, sc.rs, R.capC));
          placeOnPath(car, R, sc.rs, 0);
          car._parkX = car._parkZ = car._parkH = null;     // vehicles.js re-seats it on the new ground
        }
      }
      let want = Math.min(CBZ.roadGraph.capAt(R, sc.rs, R.capC), Math.sqrt(2 * RIDE_BRAKE * Math.max(0, R.len - 0.5 - sc.rs)));
      // ROUND A CAR THAT IS NOT GOING ANYWHERE: the unit pulls out a lane to
      // its left (lights on, the oncoming side) at a crawl, passes it and
      // pulls back in. Traffic and people in the lane are still queued behind.
      const lane0 = laneAhead(car, cop, 0), stat0 = _laneStatic.d;
      // (anything that keeps the unit standing in its lane past a few seconds,
      // a man dawdling down the middle of the road included, is gone round too)
      sc.blockT = (lane0 < 6 && sc.rv < 0.6) ? (sc.blockT || 0) + dt : 0;
      const sideClear = sc.blockT > 4 && sc.passT <= 0 ? laneAhead(car, cop, PASS_LAT) > 18 : true;   // (never out into an oncoming car)
      if ((stat0 < 14 || (sc.blockT > 4 && sideClear)) && R.len - sc.rs > 12) sc.passT = 1.6;
      else sc.passT = Math.max(0, (sc.passT || 0) - dt);
      const latWant = sc.passT > 0 ? PASS_LAT : 0;
      sc.lat = (sc.lat || 0) + Math.max(-2.2 * dt, Math.min(2.2 * dt, latWant - (sc.lat || 0)));
      const ahead = sc.lat > 0.5 ? laneAhead(car, cop, sc.lat) : lane0;
      if (ahead < 1e8) want = Math.min(want, Math.max(0, ahead - 1.5) * 1.2);
      if (sc.lat > 0.5 && _laneStatic.d < 1e8) want = Math.min(want, Math.max(0, _laneStatic.d - 1.5) * 1.2);   // (still in the way out there too)
      if (sc.passT > 0 || sc.lat > 0.3) want = Math.min(want, sc.lat > PASS_LAT - 0.6 ? 6 : 2.5);          // pulling out, a crawl
      sc.rv = want > sc.rv ? Math.min(want, sc.rv + RIDE_ACC * dt) : Math.max(want, sc.rv - RIDE_BRAKE * 3 * dt);
      sc.rs = Math.min(R.len, sc.rs + sc.rv * dt);
      car.v = sc.rv;
      placeOnPath(car, R, sc.rs, dt, sc.lat);
      if ((R.len - sc.rs < 1.2 && sc.rv < 0.8) || sc.rideT >= RIDE_MAX) { car.v = 0; sc.phase = "arrive"; sc.t = 0; return; }
    } else {
      // no road under either end (a map with no streets): straight in, slowly
      const dx = gate.x - car.pos.x, dz = gate.z - car.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      car.heading = CBZ.lerpAngle ? CBZ.lerpAngle(car.heading, want, 1 - Math.pow(0.05, dt)) : want;
      const ahead = laneAhead(car, cop);
      let spd = Math.max(0, Math.min(RIDE_SPD * 0.6, (d - 6) * 1.2));
      if (ahead < 1e8) spd = Math.min(spd, Math.max(0, ahead - 1.5) * 1.2);
      car.v = spd;
      car.pos.x += Math.sin(car.heading) * spd * dt; car.pos.z += Math.cos(car.heading) * spd * dt;
      if (car.group) { car.group.position.set(car.pos.x, car.group.position.y || 0, car.pos.z); car.group.rotation.y = car.heading; }
      if (d < 7.5 || sc.rideT >= RIDE_MAX) { car.v = 0; sc.phase = "arrive"; sc.t = 0; return; }
    }
    // both bodies ride WITH the car, written after it moves so neither trails it
    if (P) {
      if (!(sc.seated && sc._inSeat && seatHold(sc, dt))) {
        // (no seat model: the old pin on the back bench)
        const w = seatAt(car, seatOf("rear"));
        P.pos.x = w.x; P.pos.z = w.z; P.vy = 0; P.grounded = true; P.speed = 0;
        if (ch) {
          ch.cuffed = true;
          if (ch.group) { ch.group.position.set(w.x, -0.62, w.z); ch.group.rotation.y = car.heading; }
          if (CBZ.animChar) CBZ.animChar(ch, 0, dt);
        }
      }
    }
    // the officer sat himself at the wheel (npclife holds him there)
    if (cop && !cop.dead && !(cop._cbzSeat && cop._cbzSeat.veh === car)) sitRig(cop, car, seatOf("driver"));
  }
  // (vehicles.js's parkSeat() re-seats any non-AI car onto the terrain each
  // frame at order 37, AFTER us: the ride writes x/z and heading only.)

  // the prison is a whole other place to stand up, seconds of work: always behind the black, a turn at a time
  function toJail() { blackCut("", jailSteps, 900); }
  function* jailSteps() {
    CBZ.jurisdiction?.booked();
    if (hostTakes()) { const it = hostSteps(); if (it && it.next) yield* it; return; }
    if (arrestScene) clearArc(arrestScene);
    arrestScene = null;
    busting = false;
    TALLY.sentences++;
    // an escape lands back in the world that sent him, Gang City or the
    // islands (state.js winGame -> city/prison_bridge.js cityJailBreakout), never the
    // prison game's end card
    g._cityArrestRun = g.mode === "city" || g.mode === "archipelago";
    g._arrestFrom = g.mode;                       // where a release or a breakout puts him back (city/prison_bridge.js)
    g._arrestIntake = true;                       // systems/state.js: no aerial opening
    yield* CBZ.stepped(CBZ.setMode, null, ["escape"]);
    if (CBZ.setRole) CBZ.setRole("inmate");
    yield* CBZ.stepped(CBZ.startRun, null);
  }
  CBZ.cityArrestToPrison = toJail;

  // ---- THE RATCHET (CLAUDE.md block law, step 5) --------------------------
  // Every number here is an EVENT COUNT, never a flag: `legacyTeleports` is the
  // one that must stay 0 — it counts arrests that reached a cell by moving the
  // player's coordinates instead of by walking, riding and being booked in.
  CBZ.arrestAudit = function () {
    return { arcs: TALLY.arcs, tackles: TALLY.tackles, bookings: TALLY.bookings,
      sentences: TALLY.sentences, releases: TALLY.releases, escapes: TALLY.escapes,
      legacyTeleports: TALLY.legacyTeleports,
      arcOn: arcOn(), evidence: CBZ.cityEvidenceHeld(),
      phase: arrestScene ? arrestScene.phase : null };
  };

  // ---- per-frame: EVADING. Heat only bleeds once NO officer (or the chopper
  // beam) has had eyes on you for a stars-scaled stretch. The old rule was
  // "no cop sees you THIS FRAME and your last crime was 3 s ago", so the heat
  // bled every frame a sightline flickered mid-chase and a two-star pursuit
  // could be shaken by stepping behind a van. Now: break contact, stay broken
  // for EVADE_HOLD[stars] seconds (twice as fast once you are well clear of
  // the last place you were seen), and only then do the stars start to fall.
  // Any sighting resets the clock. The HUD's existing star flash is the
  // readout: FLASHING = they have eyes on you, STEADY = they are searching.
  const EVADE_HOLD = [0, 6, 9, 13, 18, 24];          // s unseen before heat bleeds
  const EVADE_RATE = [1, 2.2, 1.8, 1.3, 0.85, 0.7];  // bleed multiplier once it does
  const SEARCH_R = [0, 45, 60, 80, 110, 150];        // m: "well clear" of the last sighting
  let unseenT = 0, evadeState = 0;                   // 0 seen, 1 searching, 2 bleeding
  // Discard local sightings and the air-theft time window on a border
  // crossing. Keep disguises, open contracts, outstanding cases and cuffs.
  CBZ.cityLawCrossing = function () {
    lastReport.t = _milTheftT = -1e9;
    lastCrimeT = CBZ.now; unseenT = evadeState = 0;
  };
  CBZ.cityEvadeState = function () {
    const st = g.wanted | 0;
    return { stars: st, unseen: unseenT, hold: EVADE_HOLD[Math.min(5, st)], state: evadeState };
  };
  // EYES THAT ARE NOT A POLICEMAN'S (city/armyhunt.js: soldiers, the gunship):
  // fn() -> somebody of theirs has you in sight now
  const EYES = [];
  CBZ.cityWantedEyes = function (fn) { if (typeof fn === "function" && EYES.indexOf(fn) < 0) EYES.push(fn); return fn; };
  function playerSeen() {
    for (let i = 0; i < EYES.length; i++) { try { if (EYES[i]()) return true; } catch (e) {} }
    const pa = CBZ.city && CBZ.city.playerActor;
    const cops = CBZ.cityCops;
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i];
      // a cop who SEES an NPC offender is not a sighting of you
      if (!c.dead && c.sees && (c.curTarget === pa || c._post)) return true;
    }
    // (its light on somebody they do not know is a light on somebody)
    return !!(CBZ.cityChopperPaints && CBZ.cityChopperPaints()) && !(CBZ.wayOut && CBZ.wayOut.k("air") < 0.5);
  }
  CBZ.onUpdate(33, function (dt) {
    if (!econ()) return;
    // Sitting President inside their own country never carries street wanted stars
    if (sittingPresident() && ((g.wanted | 0) > 0 || (g.heat || 0) > 0)) {
      g.heat = 0; g.wanted = 0; g.cityCopTarget = 0; g.cityCrimeLabel = null;
      unseenT = 0; evadeState = 0;
    }
    const sinceCrime = CBZ.now - lastCrimeT;
    const stars = g.wanted | 0;
    if (stars <= 0 || g.busted || (CBZ.player && CBZ.player.dead)) { unseenT = 0; evadeState = 0; }
    else if (playerSeen() || sinceCrime < 1500) {
      if (evadeState === 2 && CBZ.city && CBZ.city.note) CBZ.city.note("They've spotted you again.", 1.6);
      unseenT = 0; evadeState = 0;
    } else {
      const lk = g.cityLastKnown, P = CBZ.player;
      const clear = !lk || !P || Math.hypot(P.pos.x - lk.x, P.pos.z - lk.z) > SEARCH_R[Math.min(5, stars)];
      // (somebody who does not look like the description is given up sooner: city/wayout.js)
      unseenT += dt * (clear ? 2 : 1) * (CBZ.wayOut && CBZ.wayOut.changed() ? 1.7 : 1);
      if (evadeState === 0) evadeState = 1;
      if (unseenT >= EVADE_HOLD[Math.min(5, stars)] && (g.heat || 0) > 0) {
        if (evadeState !== 2) { evadeState = 2; if (CBZ.city && CBZ.city.note) CBZ.city.note("You've lost them. Stay out of sight.", 2.2); }
        // bleed scales with the heat carried (flat base + a small fraction), so
        // the huge top tiers still clear in minutes, not hours
        const rate = (CBZ.CITY.heatDecay + (g.heat || 0) * 0.011) * EVADE_RATE[Math.min(5, stars)];
        g.heat = Math.max(0, g.heat - rate * dt);
        g.wanted = starsFromHeat(g.heat);
        // Only the disappearance of the last star through evasion counts.
        // Resets, crossing borders, death and surrender aren't escapes.
        if (stars > 0 && !g.wanted && !g.escapedConvict) CBZ.news?.evaded?.();
        if (g.heat <= 0) {
          g.cityMurders = 0; g.cityCopKills = 0; g.cityCrimeLabel = null;   // cleared, fresh slate
          if (!g.escapedConvict && CBZ.city && CBZ.city.note) CBZ.city.note("The heat is off. The police have given up the search.", 2.6);
        }
      }
    }
    // the HUD flashes the stars while (g.heat>0 && wanted >= g._wantedPeak);
    // hud.js only ever RAISES the peak, so holding it one above the live stars
    // while nobody can see you turns the flash into the "search" read.
    if ((g.wanted | 0) > 0) g._wantedPeak = evadeState === 0 ? (g.wanted | 0) : (g.wanted | 0) + 1;
    // an active manhunt for an escaped convict never falls below 3★ on its own
    // (only CBZ.cityClearConvict lifts it). Re-assert AFTER any decay this frame.
    convictFloor();
    // the body class css/campaign.css keys on to exempt the star meter from
    // the campaign declutter (flag off → class off → legacy hidden-HUD).
    if (_v2Body !== v2()) { _v2Body = v2(); try { document.body.classList.toggle("wanted-stars-v2", _v2Body); } catch (e) {} }
    g.cityCopTarget = COP_TARGET[Math.min(5, g.wanted | 0)];
    // THE ARMY IS THERE (city/armyhunt.js): the police step back and keep the corners
    if ((g.wanted | 0) >= 5 && CBZ.armyHunt && CBZ.armyHunt.near() > 0) g.cityCopTarget = Math.min(g.cityCopTarget, COP_TARGET[3]);
    // BOUNTIES_V2 contract brain rides this same tick (no new update order)
    try { bountyTick(dt); } catch (e) {}
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  });

  CBZ.cityCrime = crime;
  CBZ.cityBust = bust;
  CBZ.cityWantedReset = function () { g.heat = 0; g.wanted = 0; g.busted = false; busting = false; if (arrestScene) clearArc(arrestScene); arrestScene = null; if (CBZ.player) CBZ.player._cityArrested = false; if (CBZ.playerChar) { CBZ.playerChar.handsUp = false; CBZ.playerChar.cuffed = false; } lastCrimeT = 0; g.cityLastKnown = null; g.cityCopTarget = 0; g.cityMurders = 0; g.cityCopKills = 0; g.cityMasked = false; g.cityCrimeLabel = null; g.cityBounty = 0; g._copsFiredUponT = 0; g._copWoundT = 0; LAW.reset(); unseenT = 0; evadeState = 0; if (CBZ.cityBaseWatchReset) CBZ.cityBaseWatchReset(); _milTheftT = -1e9; _theftCtx = null; _theftCoolT = {}; if (contract) { clearOurBounty(contract); contract = null; } bountyBoard = []; bountyCooldown = 0; boardT = 0; };   // fired-upon stamps (police.js arrest-first) + V2 military lock/theft stamps + hitman contracts die with the run

  // ---- DEATH CONSEQUENCES (wanted side). Called by death.js's cityKillPlayer
  // at the moment you go down. Death closes the manhunt (heat, stars, bounty,
  // the escaped-convict floor, the military lock) and costs you a DENT of
  // street respect. It used to also zero your kills, ALL your respect, your
  // crew and your gang membership, and kill any open contract: one bad
  // firefight erased an hour of progress. Progress now survives the hospital.
  function deathPenalty() {
    if (!econ()) return;
    g.heat = 0; g.wanted = 0; g.cityCopTarget = 0;
    if (CBZ.CONFIG.CITY_WANTED_CLEARS_ON_DEATH !== false && g.escapedConvict) {
      if (CBZ.cityClearConvict) CBZ.cityClearConvict(); else g.escapedConvict = false;
    }
    _milTheftT = -1e9;
    if (CBZ.cityBaseWatchReset) CBZ.cityBaseWatchReset();   // respawn is outside the wire
    g.cityMurders = 0; g.cityCopKills = 0; g.cityCrimeLabel = null;
    g.cityBounty = 0;                                  // the price on your head dies with you
    const r = g.respect || 0;
    if (r > 0) g.respect = Math.max(0, r - Math.max(2, Math.round(r * 0.1)));
    g.cityHolstered = false;
    unseenT = 0; evadeState = 0;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  CBZ.cityDeathPenalty = deathPenalty;
  function augment() { if (CBZ.city) { CBZ.city.crime = crime; CBZ.city.report = report; CBZ.city.addHeat = addHeat; CBZ.city.clearWanted = clearWanted; CBZ.city.stars = function () { return g.wanted | 0; }; } }
  if (CBZ.city) augment(); else { const iv = setInterval(function () { if (CBZ.city) { augment(); clearInterval(iv); } }, 0); }
})();
