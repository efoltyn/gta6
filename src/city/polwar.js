/* ============================================================
   city/polwar.js — Stage P, step P8: STATE/COUNTRY WARS — generalizing the
   gang-war machinery (city/gangs.js) to whole polities, with COUNTED
   matériel, causeway fronts, and honest procurement-driven stock booms.

   MASTER-PLAN V.5/V.6 (verbatim, the paragraphs this file ships):
   "Generalize the working gang-war machine (declare/upkeep/decay; treasury-
   funded raids; bodies-on-the-lot capture) to polities in polwar.js, with
   days for seconds and jurisdiction treasuries for gang treasuries...
   Fronts at the causeway chokepoints... War economy: prices up, rationing,
   conscription — 15% of worker NPCs leave the streets via the finite-
   headcount system." / "Matériel is counted, never abstract... each
   country's arsenal is inventory rows — planes, missiles... War consumes:
   every front battle expends ammo and missiles... losses are gone until
   produced." / "Procurement closes the war→stocks loop with fundamentals,
   not sentiment. At war, the treasury places real orders... book government
   contracts as actual revenue → defense stocks inflate in wartime through
   earnings." / "Conscription is demographic math... selective draft pulls
   a percentage of the working-age registry from their jobs: employment
   down... The guns-vs-butter tradeoff is real arithmetic." / "The
   desperate-measures ladder... nationalization of listed companies...
   atrocity-tier acts such as child conscription, which the simulation
   treats strictly as war crimes, not strategies."

   X6b's OWN header (city/relations.js, verbatim): "Builds on P8's war
   machinery" — a partially-failed coup "fractures the country into two
   warring polity records (loyalist vs junta), each with treasuries, armies
   drawn from the real soldier registry, and fronts." THE ONE CONTRACT THIS
   FILE MUST HONOR: a war's two `sides` are just polity ids — anything
   CBZ.polity.get() resolves (two countries today; a country vs a rebel
   fragment tomorrow). Nothing below branches on "kind === country" except
   the DAILY AI OUTBREAK SCAN (this wave's own escalation driver, scoped to
   country-vs-country per V.5) — declareWar() itself, the public API, is
   kind-agnostic and is exercised against a synthetic non-country-table
   polity id in p8harness (the X6b contract test).

   THE TEMPLATE BEING GENERALIZED (city/gangs.js, read not forked):
   launchWar()'s cadence/treasury-gating -> tickUpkeepAll/doProcurement's
   treasury gating; warWith/warRemain/warIntensity -> war.sides/fatigue/
   intensity (V.1's own polity record already reserves these EXACT field
   names, deliberately, per polity.js's header); press()'s escalation score
   -> scanOutbreaks()'s pressure×govType×readiness score; turf capture ->
   front.position reaching 0/1.

   ADAPTATIONS FROM THE WAVE PROMPT (recorded here, not silently):
     - THE FRONT is a point on the road between the two sides (city/
       frontline.js frontAt: gate to gate on the city's own road graph,
       always on land), at `position` along it: 0 = sides[0] has lost, 1 =
       sides[1] has. pushFront moves both. With no road between them it is
       the nearest land on the line between their anchors.
       anchorForPolity() resolves ANY polity id (rect-bearing state/
       city/federal records directly; a country via its COUNTRIES-table
       capital settlement, "republic" via its libertyville city record, and
       a generic fallback — the centroid of member cities via the parent
       chain — for a FUTURE country-kind id with no COUNTRIES-table entry
       at all, e.g. an X6b rebel fragment).
     - SINGLE WAR PER POLITY (this wave's own scope bound, matching gangs.js's
       own single warWith field precedent exactly): declareWar() refuses if
       either side is already an active belligerent elsewhere. A country
       fighting two wars at once, or a war with >1 front, are real future
       depth (X6b's own multi-front civil-war geography will need the
       latter) — the `fronts` array is already a list for exactly that
       reason, this wave just only ever populates it with one entry.
     - CONSTANT INTENSITY: `war.intensity` is fixed at declaration (from the
       aggressor's govType multiplier) and held for the war's duration —
       matériel consumption and procurement both scale off it, but nothing
       makes it drift day to day this wave. A future wave could let front
       momentum/desperate measures modulate it further; not built here so
       every "assert an exact decrement" harness check stays a one-line
       arithmetic fact instead of a moving target.
     - CASUALTY RECONCILIATION WITH THE POPULATION BOOKS: city/peds.js's
       finite, non-regenerating headcount (`_popTotal`/`_popDead`, read via
       CBZ.cityPopulation(), written via CBZ.cityPopulationDie()) is the
       ONLY real per-body population registry that exists this wave, and it
       is mainland-only (X3/X4's own scoping note — cohorts/registry for the
       4 new countries don't exist yet). So: whenever "republic" is a
       belligerent, its own daily soldier casualties call
       CBZ.cityPopulationDie(n) — the exact same seam every other death in
       the game already uses, so a war's dead show up in the SAME finite
       headcount the HUD counts down from and sim/econstate.js's own
       employment term already reads. For veridia/kesh/solara/mbeya (no
       registry to hook), casualties are tracked as a cohort-level running
       counter on that country's own military record (`mil.warDead`) — the
       task's own documented fallback for exactly this gap.
     - CONSCRIPTION, GENERALIZED PER COUNTRY: every country's CAPITAL gets a
       sim/econstate.js jurisdiction (countries.js's own 46.2 seeding tick —
       {activity,employment,priceIndex,taxRate,treasury} per capital id),
       so `est.employment` is the one lever EVERY country actually has —
       conscription always dents it there. sim/npcecon.js's 20 cohort rows
       are mainland-only (that file's own header), so the DEEPER cohort-
       level hit (employedFrac, the exact field the task names) only
       applies when the conscripting country is "republic" — a new, tiny,
       guarded export this file adds to npcecon.js (`adjustEmployedFrac`,
       ~6 lines, the same "add a guarded hook" convention regimes.js's
       header documents repeatedly for market.js/police.js/stocks.js) makes
       that possible without forking the cohort rows in here. Both levers
       release back over CONSCRIPT_RELEASE_DAYS days on peace (a daily
       drip, the same shape reparations use below), never instantly.
     - WAR-CRIME PERSISTENCE: CBZ.polity's own serialize() only whitelists
       {govType,treasury,taxRate,approval,office} (its own header says so
       explicitly) — a bare `rec.warCrime` flag stamped on the LIVE record
       would evaporate on reload. The canonical flag lives on THIS file's
       own `mil` record (persisted in blob.war below); apply() re-stamps
       `rec.warCrime = true` on the live polity record as a convenience
       mirror once mil state is restored, so any reader of the polity
       record sees it too, but the source of truth is this file's blob.
     - THE ARSENAL (2026-09-30, city/arsenal_data.js + city/warroom.js):
       each nation's air fleet (mil.planes = strike jets, mil.heavy = B-52s,
       mil.b2 = B-2s) and stores (mil.warheads, mil.mops) are seeded from
       CBZ.ARSENAL.start and persisted here; their upkeep comes off the same
       table. Country treasuries now also EARN their taxes daily (revenueOf)
       — before, they only ever drained. `arsenal` on this file's state is
       warroom.js's world (deliveries, bunkers, alerts, sanctions), saved
       with this file's blob. strikeOn()/nuclearStrike() below are the
       war-side consequence of a strike that actually landed in the world
       (warroom.js calls them from the impact, never from the order).
     - EVENTS: declareWar/endWar emit "war-declared"/"war-ended" on the
       presidency bus (CBZ.presidency.emit) for EVERY war, AI or player, so
       the TV news hears them the same way it hears everything else.
     - jurisdictionCard/POLITICS-tab UI wiring (V.5's "player-visible... per
       jurisdictionCard seam if clean") is NOT done this wave — this file
       ships the full simulation + a public read API (warsOf/frontsOf/
       militaryOf) a future presentation pass can read arm's-length, the
       same "data module owns the query, panel owns the render" precedent
       relations.js's own header names; adding it blind, unable to visually
       verify a DOM change, risked exactly the kind of un-verifiable UI
       edit the owner's standing rule warns against.

   REGIME ESCALATION (V.4's govType table, this file's own multiplier):
   dictatorship ×1.5, fascism ×1.4, communism ×1.0, emergencyRule ×1.0
   (a democracy already mid-crisis, between the two), monarchy ×0.9,
   democracy ×0.6, anarchism ×0 ("can't declare" — no state apparatus left
   to command an army; regimes.js's own collapse machinery already owns
   anarchist chaos internally). escalation = warPressure(a,b) × the more
   aggressive side's multiplier × that side's readiness; past
   ESCALATION_T, a seeded daily roll (not a same-day guarantee) fires the
   war — see scanOutbreaks().

   PERSISTENCE: blob.war rides beside blob.mil (military records, active +
   archived wars with their fronts, reparations drips) — serialize()/apply()
   + the same one-shot save-wrap guard every P-wave file uses.
   LOAD ORDER: after militia.js (last in the P-wave block) — reads
   CBZ.polity/CBZ.relations/CBZ.regimes(govType only, no import)/
   CBZ.hunger.miseryIndex/CBZ.econState/CBZ.npcEcon/CBZ.corps/CBZ.COUNTRIES,
   every one of those already live above it in index.html.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  function clampNum(lo, hi, v) { return Math.max(lo, Math.min(hi, v)); }
  function clamp01(v) { return clampNum(0, 1, v); }

  // own seeded LCG (never Math.random — repo convention for world state) for
  // the daily outbreak roll. Per-country military seeding uses its OWN
  // hash-seeded stream (mkRng below) so seed order across countries never
  // matters — a deterministic function of the id string alone.
  let _seed = 402917531 & 0x7fffffff;
  function rng() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
  function hashStr(s) {
    let h = 2166136261;
    s = String(s);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  }
  function mkRng(id) {
    let seed = (hashStr(id) || 1) & 0x7fffffff;
    return function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  }

  // ============================================================
  //  TUNING — every constant in one place (exported as TUNING for the
  //  harness so assertions compute expected values off the SAME numbers,
  //  never a duplicated magic-number copy).
  // ============================================================
  // insurgency/juntaRebel: X6b's own civil-war fragment govTypes (a rebel
  // record fracture() mints — see city/civilwar.js's header) — a motivated
  // breakaway faction escalates readily; anything else unlisted here still
  // falls back to the neutral ×1 default a few lines below, so this table
  // stays additive, never a required edit for that file's own contract.
  const GOV_MUL = { dictatorship: 1.5, fascism: 1.4, communism: 1.0, emergencyRule: 1.0, monarchy: 0.9, democracy: 0.6, anarchism: 0, insurgency: 1.1, juntaRebel: 1.3 };
  const BASE_SOLDIERS = 260, BASE_PLANES = 7, BASE_MISSILES = 35;
  const READINESS_DECAY = 0.05;
  const UPKEEP_SOLDIER = 0.5, UPKEEP_PLANE = 15, UPKEEP_MISSILE = 3;
  const ESCALATION_T = 0.6, WAR_ROLL_CHANCE = 0.35;
  const ALLY_T = 40, ALLY_INSULT_MAG = 10;
  const MISSILE_RATE = 2, PLANE_RATE = 1;   // matériel spent/day per side, × war.intensity (soldiers die in battles: city/frontline.js)
  const FATIGUE_T = 100, FATIGUE_BASE = 3, DEM_FATIGUE_MUL = 1.6, MON_FATIGUE_MUL = 1.1, DEFAULT_MISERY = 0.3;
  const CONSCRIPT_FLOOR_FRAC = 0.45, CONSCRIPT_BATCH_FRAC = 0.12, CONSCRIPT_COOLDOWN_DAYS = 3;
  const CONSCRIPT_ECON_HIT = 0.06, CONSCRIPT_COHORT_HIT = 0.04, CONSCRIPT_RELEASE_DAYS = 6;
  const CONSCRIPT_APPROVAL = { democracy: -8, dictatorship: -3, fascism: -3, monarchy: -5, communism: -5, emergencyRule: -6 };
  const LOSING_RATIO = 0.65, DESPERATE_DAYS_T = 2, NATIONALIZE_FRAC = 0.5, CHILD_SOLDIER_FRAC = 0.15;
  const CHILD_SOLDIER_RELATIONS_MAG = 20, CHILD_SOLDIER_APPROVAL = -10;
  const PROC_BASE = 2500, COST_PER_PLANE = 3000, COST_PER_MISSILE = 600, GRANITE_DAILY = 60;
  const REPARATIONS_FRAC = 0.15, REPARATIONS_DAYS = 10;
  const WINNER_APPROVAL = 10, LOSER_APPROVAL = -15;

  // ============================================================
  //  STATE — g.polwarWorld: {mil, wars, reparations, nextWarId, nextFrontId}
  // ============================================================
  // THE NEWS BUS. presidency.js owns the one synchronous world-event bus the
  // TV and the office listen to; polwar loads before it, so it is read live.
  function emitBus(evt, payload) {
    const P = CBZ.presidency;
    if (P && typeof P.emit === "function") { try { P.emit(evt, payload); } catch (e) {} }
  }
  // A headline with no event of its own goes to the television in the
  // President's Office (never a screen-wide banner). Wars do NOT use this:
  // they emit "war-declared"/"war-ended" and the TV reports off the bus.
  function headline(text) {
    const O = CBZ.presidentOffice;
    if (O && typeof O.news === "function") { try { O.news(String(text), { kind: "breaking" }); } catch (e) {} }
  }

  // ...and one everybody reads: from the city desk, by name (without a sender mode.js phoneWorthy drops it: whoever did
  // not sit in the office never heard that there was a war)
  function wire(text, color) { if (CBZ.cityFeed) CBZ.cityFeed(text, color, { app: "news", from: "City Desk" }); }

  // `arsenal` is city/warroom.js's world (deliveries, built bunkers, alerts,
  // sanctions) — kept HERE so it rides this file's one save path.
  function freshState() { return { mil: Object.create(null), wars: Object.create(null), reparations: [], nextWarId: 1, nextFrontId: 1, arsenal: {} }; }
  function reset() { g.polwarWorld = freshState(); }
  function state() { if (!g.polwarWorld) reset(); return g.polwarWorld; }

  // ============================================================
  //  MILITARY RECORD — seeded off wealthLevel, deterministic per id.
  // ============================================================
  function wealthOf(id) {
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    if (rec && rec.wealthLevel != null) return clamp01(rec.wealthLevel);
    return id === "republic" ? 1.0 : 0.5;
  }
  // THE ARSENAL IS DATA (city/arsenal_data.js CBZ.ARSENAL.start): what each
  // nation owns on day one. An id the table does not list (a rebel fragment)
  // gets no bombers, no warheads, no bunker busters — those stay with the
  // state that bought them.
  function startOf(id, key) {
    const A = CBZ.ARSENAL, row = A && A.start ? A.start[id] : null;
    return row && isFinite(row[key]) ? Math.max(0, row[key] | 0) : null;
  }
  function warheadsOf(id) { return startOf(id, "warhead") || 0; }
  // the daily fiscal line of every country: taxes in, upkeep out
  function upkeepOf(mil) {
    const A = CBZ.ARSENAL;
    let u = mil.soldiers * UPKEEP_SOLDIER + mil.planes * UPKEEP_PLANE + mil.missiles * UPKEEP_MISSILE;
    if (A) {
      if (A.aircraft.heavy) u += (mil.heavy | 0) * A.aircraft.heavy.upkeep;
      if (A.aircraft.b2) u += (mil.b2 | 0) * A.aircraft.b2.upkeep;
      if (A.stores.warhead) u += (mil.warheads | 0) * A.stores.warhead.upkeep;
    }
    return u;
  }
  function revenueOf(rec) {
    const A = CBZ.ARSENAL;
    const base = A && A.revenue ? A.revenue : 60000;
    const tax = isFinite(rec.taxRate) ? clampNum(0, 0.6, rec.taxRate) : 0.1;
    return Math.round(tax * base * (0.4 + 1.2 * wealthOf(rec.id)));
  }
  function seedMilitary(id) {
    const own = CBZ.ARSENAL && CBZ.ARSENAL.small && CBZ.ARSENAL.small[id]; if (own) return seedSmall(own);
    const wealth = wealthOf(id), r = mkRng(id);
    const scale = 0.4 + 1.6 * wealth;
    const soldiers = Math.max(40, Math.round(BASE_SOLDIERS * scale * (0.9 + 0.2 * r())));
    const rolled = Math.max(1, Math.round(BASE_PLANES * scale * (0.9 + 0.2 * r())));
    const planes = startOf(id, "jet") != null ? startOf(id, "jet") : rolled;
    const missiles = Math.max(4, Math.round(BASE_MISSILES * scale * (0.9 + 0.2 * r())));
    const readiness = clampNum(0.15, 1, 0.35 + 0.35 * wealth + (r() - 0.5) * 0.1);
    const budgetShare = clampNum(0.05, 0.3, 0.10 + 0.08 * wealth);
    return {
      soldiers: soldiers, planes: planes, missiles: missiles, readiness: readiness, budgetShare: budgetShare,
      // the air fleet beyond strike jets (`planes`), and the stores
      heavy: startOf(id, "heavy") || 0, b2: startOf(id, "b2") || 0,
      warheads: warheadsOf(id), mops: startOf(id, "mop") || 0,
      seedSoldiers: soldiers, warDead: 0, warCrime: false, warCrimeDay: null,
      pendingKaido: 0, pendingVolante: 0, lastConscriptDay: -999, desperateDays: 0,
      conscriptedEcon: 0, conscriptedCohort: 0, releaseDaysLeft: 0, releasePerDayEcon: 0, releasePerDayCohort: 0,
    };
  }
  // one of Frontier's fifteen (city/arsenal_data.js small): its own numbers, not a fifth of a big country's
  function seedSmall(q) {
    return { soldiers: q.soldiers | 0, planes: q.jet | 0, missiles: q.missiles | 0, readiness: q.readiness || 0.5, budgetShare: 0.14, heavy: q.heavy | 0, b2: q.b2 | 0, warheads: q.warhead | 0, mops: 0,
      seedSoldiers: q.soldiers | 0, warDead: 0, warCrime: false, warCrimeDay: null, pendingKaido: 0, pendingVolante: 0, lastConscriptDay: -999, desperateDays: 0,
      conscriptedEcon: 0, conscriptedCohort: 0, releaseDaysLeft: 0, releasePerDayEcon: 0, releasePerDayCohort: 0 };
  }
  function ensureMilitary(id) {
    const S = state();
    if (!S.mil[id]) S.mil[id] = seedMilitary(id);
    return S.mil[id];
  }
  function ensureAllSeeded() {
    const countries = CBZ.polity ? CBZ.polity.list("country") : [];
    for (let i = 0; i < countries.length; i++) ensureMilitary(countries[i].id);
  }
  function combatPower(mil) {
    if (!mil) return 0;
    const raw = mil.soldiers + mil.planes * 15 + mil.missiles * 8;
    return raw * (0.6 + 0.4 * mil.readiness);
  }

  // ============================================================
  //  GEOGRAPHY — capital anchors + the front's place.
  // ============================================================
  function capitalOf(countryId) {
    if (countryId === "republic") {
      const lib = CBZ.polity && CBZ.polity.get ? CBZ.polity.get("libertyville") : null;
      return lib && lib.rect ? { id: "libertyville", cx: lib.rect.cx, cz: lib.rect.cz } : null;
    }
    const cd = (CBZ.COUNTRIES || []).find(function (c) { return c.id === countryId; });
    if (!cd) return null;
    const cap = (cd.settlements || []).find(function (s) { return s.capital; });
    return cap ? { id: cap.id, cx: cap.cx, cz: cap.cz } : null;
  }
  function anchorForPolity(id) {
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    if (!rec) return { x: 0, z: 0 };
    if (rec.rect) return { x: rec.rect.cx, z: rec.rect.cz };
    if (rec.kind === "country") {
      const cap = capitalOf(id);
      if (cap) return { x: cap.cx, z: cap.cz };
      // generic fallback for a country-kind id with NO COUNTRIES-table entry
      // (an X6b rebel fragment) — centroid of member cities via the parent chain.
      const cities = (CBZ.polity.list ? CBZ.polity.list("city") : []).filter(function (c) {
        const co = CBZ.polity.countryOf ? CBZ.polity.countryOf(c.id) : null;
        return co && co.id === id;
      });
      if (cities.length) {
        let sx = 0, sz = 0;
        for (let i = 0; i < cities.length; i++) { sx += cities[i].rect.cx; sz += cities[i].rect.cz; }
        return { x: sx / cities.length, z: sz / cities.length };
      }
    }
    return { x: 0, z: 0 };
  }
  // the front: on the road between the two (city/frontline.js frontAt), on land
  function placeFront(aId, bId, position) {
    const F = CBZ.frontline, q = F && F.frontAt ? F.frontAt(aId, bId, position == null ? 0.5 : position) : null;
    if (q) return { x: q.x, z: q.z, real: !!q.road };
    const a = anchorForPolity(aId), b = anchorForPolity(bId);
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, real: false };
  }

  // ============================================================
  //  RELATIONS HELPERS
  // ============================================================
  function nameOf(id) {
    const r = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    return (r && r.name) || id;
  }
  function rippleAllies(aId, bId) {
    if (!CBZ.relations || !CBZ.relations.get || !CBZ.relations.event || !CBZ.polity) return;
    const countries = CBZ.polity.list("country");
    for (let i = 0; i < countries.length; i++) {
      const c = countries[i].id;
      if (c === aId || c === bId) continue;
      if (CBZ.relations.get(c, aId) > ALLY_T) CBZ.relations.event(c, bId, "insult", ALLY_INSULT_MAG);
      if (CBZ.relations.get(c, bId) > ALLY_T) CBZ.relations.event(c, aId, "insult", ALLY_INSULT_MAG);
    }
  }
  // un-hold + set an exact armistice value — relations.js's own warHeld only
  // ever clears via a POSITIVE nudge past its own -60 floor (event()'s own
  // logic); this two-step reaches EXACTLY -40 (armistice, not friendship)
  // afterward without leaving the pair permanently frozen under the hold.
  function armistice(a, b) {
    if (!CBZ.relations || !CBZ.relations.event || !CBZ.relations.set) return;
    CBZ.relations.event(a, b, "trade", 60);
    CBZ.relations.set(a, b, -40);
  }

  // ============================================================
  //  WAR RECORDS
  // ============================================================
  function activeWarFor(id) {
    const S = state();
    for (const wid in S.wars) {
      const w = S.wars[wid];
      if (!w.ended && w.sides.indexOf(id) >= 0) return w;
    }
    return null;
  }
  function warOf(warId) { return state().wars[warId] || null; }

  function declareWar(aId, bId, opts) {
    opts = opts || {};
    if (!aId || !bId || aId === bId) return null;
    const recA = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(aId) : null;
    const recB = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(bId) : null;
    if (!recA || !recB) return null;
    if (activeWarFor(aId) || activeWarFor(bId)) return null;   // single-war-per-polity this wave — see header
    const S = state();
    ensureMilitary(aId); ensureMilitary(bId);
    const milA = S.mil[aId], milB = S.mil[bId];
    const mulA = GOV_MUL[recA.govType] != null ? GOV_MUL[recA.govType] : 1;
    const mulB = GOV_MUL[recB.govType] != null ? GOV_MUL[recB.govType] : 1;
    const aggressor = (mulA * milA.readiness >= mulB * milB.readiness) ? aId : bId;
    const intensity = isFinite(opts.intensity) ? clampNum(0.4, 3, opts.intensity)
      : clampNum(0.5, 3, 1 + (Math.max(mulA, mulB) - 1) * 0.6);
    const fg = placeFront(aId, bId, 0.5);
    const front = { id: "front" + (S.nextFrontId++), x: fg.x, z: fg.z, real: fg.real, position: 0.5, collapsedSide: null };
    const day = CBZ.worldDay ? CBZ.worldDay() : 0;
    const war = {
      id: "war" + (S.nextWarId++), sides: [aId, bId], aggressor: aggressor,
      startedDay: day, intensity: intensity, fronts: [front],
      fatigue: {}, ended: false, endedDay: null, loser: null, winner: null, endReason: null, log: [],
    };
    war.fatigue[aId] = 0; war.fatigue[bId] = 0;
    war.byPlayer = !!opts.byPlayer;
    S.wars[war.id] = war;

    if (CBZ.relations) {
      if (CBZ.relations.event) CBZ.relations.event(aId, bId, "war", 30);
      if (CBZ.relations.set) CBZ.relations.set(aId, bId, -90);   // task: "Relations floor at -90"
      rippleAllies(aId, bId);
    }
    const label = nameOf(aId) + " declares war on " + nameOf(bId);
    // no banner: the TV reports it off the "war-declared" event below
    wire(label + ", and both armies are on the road.", "#ff6a5e");
    war.log.push({ day: day, kind: "declared", text: label });
    emitBus("war-declared", {
      warId: war.id, attacker: aId, attackerName: nameOf(aId), defender: bId, defenderName: nameOf(bId), target: bId,
      byPlayer: !!opts.byPlayer, day: day, front: { x: front.x, z: front.z }, text: label,
    });
    return war;
  }

  // ============================================================
  //  UPKEEP — every seeded country, every day, regardless of war.
  // ============================================================
  function tickUpkeepAll() {
    const countries = CBZ.polity ? CBZ.polity.list("country") : [];
    for (let i = 0; i < countries.length; i++) {
      const rec = countries[i];
      const mil = ensureMilitary(rec.id);
      // TAXES COME IN. Country treasuries used to only ever drain (upkeep out,
      // nothing in), so a small country could never save for anything.
      rec.treasury = (rec.treasury || 0) + revenueOf(rec);
      const upkeep = upkeepOf(mil);
      const treasury = rec.treasury || 0;
      const paid = Math.min(treasury, upkeep);
      rec.treasury = treasury - paid;
      if (paid < upkeep - 1e-6) mil.readiness = Math.max(0.1, mil.readiness - READINESS_DECAY);
    }
  }

  // ============================================================
  //  CASUALTIES — counted matériel, deterministic per war.intensity.
  // ============================================================
  function applyCasualties(id, mil, sLoss, mLoss, pLoss) {
    mil.soldiers = Math.max(0, mil.soldiers - sLoss);
    mil.missiles = Math.max(0, mil.missiles - mLoss);
    mil.planes = Math.max(0, mil.planes - pLoss);
    mil.warDead = (mil.warDead || 0) + sLoss;
    if (id === "republic" && CBZ.cityPopulationDie) CBZ.cityPopulationDie(sLoss);
  }

  // ============================================================
  //  FATIGUE — grows daily, faster for democracies + the miserable side.
  // ============================================================
  function tickFatigue(war, id) {
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    if (!rec) return;
    const gov = rec.govType;
    const misery = (id === "republic" && CBZ.hunger && CBZ.hunger.miseryIndex) ? CBZ.hunger.miseryIndex() : DEFAULT_MISERY;
    const mul = gov === "democracy" ? DEM_FATIGUE_MUL : (gov === "monarchy" ? MON_FATIGUE_MUL : 1);
    const gain = FATIGUE_BASE * mul * (1 + misery * 0.5) * war.intensity;
    war.fatigue[id] = (war.fatigue[id] || 0) + gain;
  }

  // ============================================================
  //  CONSCRIPTION — floor-triggered, per-country generalized lever.
  // ============================================================
  function conscriptApprovalHit(gov) { return CONSCRIPT_APPROVAL[gov] != null ? CONSCRIPT_APPROVAL[gov] : -5; }
  function checkConscription(id, day) {
    const S = state(), mil = S.mil[id];
    if (!mil) return;
    if ((day - (mil.lastConscriptDay != null ? mil.lastConscriptDay : -999)) < CONSCRIPT_COOLDOWN_DAYS) return;
    const floor = mil.seedSoldiers * CONSCRIPT_FLOOR_FRAC;
    if (mil.soldiers >= floor) return;
    const batch = Math.max(1, Math.round(mil.seedSoldiers * CONSCRIPT_BATCH_FRAC));
    mil.soldiers += batch;
    mil.lastConscriptDay = day;
    const capId = capitalOf(id);
    if (capId && CBZ.econState && CBZ.econState.get) {
      const est = CBZ.econState.get(capId.id);
      if (est) {
        const before = est.employment;
        est.employment = clampNum(0.05, 0.98, est.employment - CONSCRIPT_ECON_HIT);
        mil.conscriptedEcon += (before - est.employment);
      }
    }
    if (id === "republic" && CBZ.npcEcon && CBZ.npcEcon.adjustEmployedFrac) {
      const applied = CBZ.npcEcon.adjustEmployedFrac(-CONSCRIPT_COHORT_HIT);
      mil.conscriptedCohort += Math.abs(applied);
    }
    const rec = CBZ.polity.get(id);
    const hit = conscriptApprovalHit(rec && rec.govType);
    if (CBZ.approvalShock) CBZ.approvalShock(id, hit);
    if (CBZ.cityFeed) CBZ.cityFeed("" + nameOf(id) + " conscripts " + batch + " more into the ranks, the streets thin.", "#ffb27a");
  }
  function startConscriptRelease(id) {
    const S = state(), mil = S.mil[id];
    if (!mil) return;
    if ((mil.conscriptedEcon || 0) <= 0 && (mil.conscriptedCohort || 0) <= 0) return;
    mil.releaseDaysLeft = CONSCRIPT_RELEASE_DAYS;
    mil.releasePerDayEcon = (mil.conscriptedEcon || 0) / CONSCRIPT_RELEASE_DAYS;
    mil.releasePerDayCohort = (mil.conscriptedCohort || 0) / CONSCRIPT_RELEASE_DAYS;
  }

  // ============================================================
  //  DESPERATE MEASURES — losing authoritarians only.
  // ============================================================
  function fireDesperateMeasure(id, rec, mil, day, forceKind) {
    const kind = forceKind || ((rec.treasury || 0) <= 0 ? "nationalize" : "childsoldiers");
    if (kind === "nationalize") {
      const corps = (CBZ.corps && CBZ.corps.list) ? CBZ.corps.list().filter(function (c) { return c.active && !c.bankrupt; }) : [];
      corps.sort(function (a, b) { return b.cash - a.cash; });
      const target = corps[0];
      if (target && CBZ.corps.debitCash) {
        const amt = Math.round(target.cash * NATIONALIZE_FRAC);
        if (amt > 0) {
          CBZ.corps.debitCash(target.id, amt);
          rec.treasury = (rec.treasury || 0) + amt;
          if (CBZ.cityFeed) CBZ.cityFeed("" + rec.name + " nationalizes " + target.name + "'s cash reserves, a desperate treasury grab.", "#ff6a5e");
        }
      }
    } else {
      const boost = Math.max(1, Math.round((mil.seedSoldiers || mil.soldiers) * CHILD_SOLDIER_FRAC));
      mil.soldiers += boost;
      mil.warCrime = true; mil.warCrimeDay = day;
      rec.warCrime = true;   // live-record mirror — see header (canonical flag is mil.warCrime, persisted below)
      const leaderSid = rec.office && rec.office.holder;
      if (leaderSid && CBZ.cityLedgerEntry) { const e = CBZ.cityLedgerEntry(leaderSid); if (e) e.warCrime = true; }
      const countries = CBZ.polity ? CBZ.polity.list("country") : [];
      for (let i = 0; i < countries.length; i++) {
        if (countries[i].id === id || !CBZ.relations || !CBZ.relations.event) continue;
        CBZ.relations.event(id, countries[i].id, "insult", CHILD_SOLDIER_RELATIONS_MAG);
      }
      if (CBZ.approvalShock) CBZ.approvalShock(id, CHILD_SOLDIER_APPROVAL);
      headline(rec.name + " conscripts children");
      if (CBZ.cityFeed) CBZ.cityFeed("" + rec.name + " turns to child conscription, a war crime the world will not forget.", "#ff3b3b");
    }
  }
  function checkDesperate(id, war, day) {
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    if (!rec || !(rec.govType === "dictatorship" || rec.govType === "fascism")) return;
    const S = state(), mil = S.mil[id];
    const oppId = war.sides[0] === id ? war.sides[1] : war.sides[0];
    const oppMil = S.mil[oppId];
    if (!mil || !oppMil) return;
    const losing = combatPower(mil) < combatPower(oppMil) * LOSING_RATIO;
    if (!losing) { mil.desperateDays = 0; return; }
    mil.desperateDays = (mil.desperateDays || 0) + 1;
    if (mil.desperateDays < DESPERATE_DAYS_T) return;
    mil.desperateDays = 0;
    fireDesperateMeasure(id, rec, mil, day);
  }

  // ============================================================
  //  PROCUREMENT — real treasury dollars into KAI/VLT (+ Granite fortifying).
  // ============================================================
  function doProcurement(id, war) {
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    if (!rec) return;
    const mil = ensureMilitary(id);
    const budget = Math.min(Math.max(0, rec.treasury || 0), mil.budgetShare * PROC_BASE * war.intensity);
    if (budget > 0 && CBZ.corps && CBZ.corps.creditRevenue) {
      rec.treasury -= budget;
      const half = budget / 2;
      CBZ.corps.creditRevenue("kaido", half);
      CBZ.corps.creditRevenue("volante", half);
      mil.pendingKaido = (mil.pendingKaido || 0) + half;
      mil.pendingVolante = (mil.pendingVolante || 0) + half;
      while (mil.pendingKaido >= COST_PER_PLANE) { mil.pendingKaido -= COST_PER_PLANE; mil.planes++; }
      while (mil.pendingVolante >= COST_PER_MISSILE) { mil.pendingVolante -= COST_PER_MISSILE; mil.missiles++; }
    }
    const graniteSpend = Math.min(Math.max(0, rec.treasury || 0), GRANITE_DAILY * war.intensity);
    if (graniteSpend > 0 && CBZ.corps && CBZ.corps.creditRevenue) {
      rec.treasury -= graniteSpend;
      CBZ.corps.creditRevenue("granite", graniteSpend);
    }
  }

  // ============================================================
  //  WAR ENDINGS — front collapse or fatigue; reparations + armistice.
  // ============================================================
  function endWar(warId, loserId, reason) {
    const S = state(), w = S.wars[warId];
    if (!w || w.ended) return;
    const winnerId = w.sides[0] === loserId ? w.sides[1] : w.sides[0];
    const day = CBZ.worldDay ? CBZ.worldDay() : 0;
    w.ended = true; w.endedDay = day; w.loser = loserId; w.winner = winnerId; w.endReason = reason;

    const loserRec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(loserId) : null;
    const winnerRec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(winnerId) : null;
    if (loserRec && winnerRec) {
      const total = Math.round((loserRec.treasury || 0) * REPARATIONS_FRAC);
      if (total > 0) {
        S.reparations.push({ payer: loserId, payee: winnerId, remaining: total, perDay: Math.max(1, Math.round(total / REPARATIONS_DAYS)) });
      }
    }
    armistice(loserId, winnerId);
    if (CBZ.approvalShock) { CBZ.approvalShock(winnerId, WINNER_APPROVAL); CBZ.approvalShock(loserId, LOSER_APPROVAL); }
    startConscriptRelease(loserId); startConscriptRelease(winnerId);

    const wName = winnerRec ? winnerRec.name : winnerId, lName = loserRec ? loserRec.name : loserId;
    wire(reason.charAt(0).toUpperCase() + reason.slice(1) + ": " + lName + " surrenders to " + wName + ".", "#8fe08a");
    w.log.push({ day: day, kind: "ended", text: reason, loser: loserId, winner: winnerId });
    emitBus("war-ended", {
      warId: w.id, winner: winnerId, winnerName: wName, loser: loserId, loserName: lName,
      reason: reason, day: day, text: lName + " surrenders to " + wName,
    });
    // regimes.js's own daily tick reacts on its own from here (a losing
    // democracy's approval hit can spiral into emergencyRule) — free, per plan.
  }

  // ============================================================
  //  DAILY DRIPS — reparations + conscript release, both stream over days.
  // ============================================================
  function tickDrips() {
    const S = state();
    for (let i = S.reparations.length - 1; i >= 0; i--) {
      const d = S.reparations[i];
      const payerRec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(d.payer) : null;
      const payeeRec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(d.payee) : null;
      if (!payerRec || !payeeRec) { S.reparations.splice(i, 1); continue; }
      const amt = Math.min(d.remaining, d.perDay, Math.max(0, payerRec.treasury || 0));
      payerRec.treasury = (payerRec.treasury || 0) - amt;
      payeeRec.treasury = (payeeRec.treasury || 0) + amt;
      d.remaining -= amt;
      if (d.remaining <= 0.01) S.reparations.splice(i, 1);
    }
    for (const id in S.mil) {
      const m = S.mil[id];
      if (!(m.releaseDaysLeft > 0)) continue;
      const capId = capitalOf(id);
      if (capId && CBZ.econState && CBZ.econState.get) {
        const est = CBZ.econState.get(capId.id);
        if (est) est.employment = clampNum(0.05, 0.98, est.employment + m.releasePerDayEcon);
      }
      if (id === "republic" && CBZ.npcEcon && CBZ.npcEcon.adjustEmployedFrac && m.releasePerDayCohort > 0) {
        CBZ.npcEcon.adjustEmployedFrac(m.releasePerDayCohort);
      }
      m.conscriptedEcon = Math.max(0, (m.conscriptedEcon || 0) - m.releasePerDayEcon);
      m.conscriptedCohort = Math.max(0, (m.conscriptedCohort || 0) - m.releasePerDayCohort);
      m.releaseDaysLeft--;
    }
  }

  // ============================================================
  //  PER-WAR DAILY TICK
  // ============================================================
  /* A COUNTRY THAT CAN STAND NO MORE GIVES UP: asked after every battle
     (frontline.js apply) and every day. If both are past it, the wearier. */
  function exhausted(war) {
    if (!war || war.ended) return false;
    const a = war.sides[0], b = war.sides[1], fa = war.fatigue[a] || 0, fb = war.fatigue[b] || 0;
    if (Math.max(fa, fb) < FATIGUE_T) return false;
    endWar(war.id, fa >= fb ? a : b, "war exhaustion");
    return true;
  }
  function tickWar(war, day) {
    if (war.ended) return;
    const aId = war.sides[0], bId = war.sides[1];
    const milA = ensureMilitary(aId), milB = ensureMilitary(bId);

    // THE GROUND WAR IS A BATTLE (city/frontline.js): the day's fight on the
    // front is fought in the world by the battle core (city/army.js), and the
    // bodies on the ground are the soldiers lost; the ground moves by how it
    // went (frontline apply -> pushFront). Nothing about the ground war is
    // rolled here any more. The day's missiles and sorties are spent at the
    // war's intensity.
    if (CBZ.frontline && CBZ.frontline.dayOfBattle) CBZ.frontline.dayOfBattle(war, day);
    if (war.ended) return;
    // two of Frontier's towns: three aeroplanes and forty men are not spent by the day's rate of a big country
    const RM = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier.realm : null;
    if (RM && RM.index && (RM.index(aId) > 0 || RM.index(bId) > 0)) { const f = war.fronts[0]; if (f && f.collapsedSide) endWar(war.id, f.collapsedSide, "front collapse"); else exhausted(war); return; }
    const mLoss = Math.round(MISSILE_RATE * war.intensity);
    const pLoss = Math.round(PLANE_RATE * war.intensity);
    applyCasualties(aId, milA, 0, mLoss, pLoss);
    applyCasualties(bId, milB, 0, mLoss, pLoss);

    for (let i = 0; i < war.fronts.length; i++) {
      const f = war.fronts[i];
      if (f.collapsedSide) { endWar(war.id, f.collapsedSide, "front collapse"); return; }
    }

    tickFatigue(war, aId); tickFatigue(war, bId);
    if (exhausted(war)) return;

    checkConscription(aId, day); checkConscription(bId, day);
    checkDesperate(aId, war, day); checkDesperate(bId, war, day);
    doProcurement(aId, war); doProcurement(bId, war);
  }

  // ============================================================
  //  OUTBREAK SCAN — country-vs-country only, this wave's own AI driver.
  // ============================================================
  function scanOutbreaks() {
    const countries = CBZ.polity ? CBZ.polity.list("country") : [];
    for (let i = 0; i < countries.length; i++) {
      for (let j = i + 1; j < countries.length; j++) {
        const a = countries[i], b = countries[j];
        if (activeWarFor(a.id) || activeWarFor(b.id)) continue;
        if (a.govType === "anarchism" || b.govType === "anarchism") continue;   // "can't declare" — see header
        const pressure = CBZ.relations && CBZ.relations.warPressure ? CBZ.relations.warPressure(a.id, b.id) : 0;
        if (!(pressure > 0)) continue;
        const milA = ensureMilitary(a.id), milB = ensureMilitary(b.id);
        const mulA = GOV_MUL[a.govType] != null ? GOV_MUL[a.govType] : 1;
        const mulB = GOV_MUL[b.govType] != null ? GOV_MUL[b.govType] : 1;
        const escalation = pressure * Math.max(mulA, mulB) * ((milA.readiness + milB.readiness) / 2);
        if (escalation <= ESCALATION_T) continue;
        if (rng() < WAR_ROLL_CHANCE) declareWar(a.id, b.id, {});
      }
    }
  }

  // ============================================================
  //  A QUARREL: a war does not wait for a President.
  // ============================================================
  /* What two countries feel for each other drifts back to nothing by a point a day, and everything that sours it is
     something a President does: in 400 days of an ordinary life (17 hours) nobody declared war on anybody. So a
     neighbour whose road comes to ours falls out with us: three pieces of news, two days apart (five minutes), each
     of them a step down; then his army is on that road. The first after an hour or more, the next ones later. Who holds
     the country settles his own quarrels (city/statetalk.js): then nothing is brewing here. */
  const QUARREL_FIRST = [24, 36], QUARREL_AGAIN = [40, 64], QUARREL_STEP = 2;      // world days (150 s of play)
  const QUARREL = [
    [25, function (f) { return f + " turns our lorries back at the border."; }],
    [25, function (f) { return "Two of our soldiers are dead on the border. " + f + " says they were on its side."; }],
    [20, function (f) { return f + " calls up its reserve. Its army has left the barracks."; }],
  ];
  function short(id) { return nameOf(id).replace(/^(?:the )?(?:(?:people's |united )?(?:republic|kingdom|federation|state|emirate|sultanate|commonwealth|union) of )/i, ""); }
  function between(r, q) { return q[0] + Math.round(r * (q[1] - q[0])); }
  // whom we could fight: a country with a road to us, the least liked first
  function neighbour(r) {
    const F = CBZ.frontline, L = (CBZ.polity ? CBZ.polity.list("country") : []).filter(function (c) { return c.id !== "republic" && c.govType !== "anarchism" && !activeWarFor(c.id); });
    if (!F || !F.warRoad || !CBZ.relations) return null;
    const w = L.map(function (c) { return [CBZ.relations.get("republic", c.id) + r() * 45, c]; }).sort(function (a, b) { return a[0] - b[0]; });
    for (let i = 0; i < w.length; i++) if (F.warRoad("republic", w[i][1].id)) return w[i][1].id;
    return null;
  }
  function tickQuarrel(day) {
    const S = state(), ours = CBZ.warroom && CBZ.warroom.nation ? CBZ.warroom.nation() : null; let Q = S.quarrel;
    if (!Q) Q = S.quarrel = { n: 0, foe: null, step: 0, at: null };
    const r = mkRng("quarrel:" + (CBZ.WORLD_SEED || 0) + ":" + Q.n); r();
    if (CBZ.smallWar && CBZ.smallWar.quarrel && CBZ.frontier && CBZ.frontier.realm) return CBZ.smallWar.quarrel(day, Q, r);      // (sixteen countries: any two of them, src/frontier/town_wars.js)
    if (ours || activeWarFor("republic")) { Q.foe = null; Q.step = 0; Q.at = null; return; }
    if (Q.at == null) { Q.at = day + between(r(), Q.n ? QUARREL_AGAIN : QUARREL_FIRST); return; }
    if (day < Q.at) return;
    if (!Q.foe) { Q.foe = neighbour(r); Q.step = 0; if (!Q.foe) { Q.at = day + 5; return; } }
    if (activeWarFor(Q.foe)) { Q.foe = null; Q.at = null; Q.n++; return; }                  // (he has another war now)
    const q = QUARREL[Q.step];
    if (!q) { const foe = Q.foe; Q.foe = null; Q.at = null; Q.n++; declareWar(foe, "republic", {}); return; }
    CBZ.relations.event(Q.foe, "republic", "border", q[0]); wire(q[1](short(Q.foe)), "#ff9a5e"); Q.step++; Q.at = day + QUARREL_STEP;
  }

  // ============================================================
  //  DAILY TICK — CBZ.onNewDay, after every other P-wave module's own daily
  //  tick (this file loads last in the P-wave block — see header).
  // ============================================================
  function dailyTick(day) {
    if (CBZ.worldIsMine && !CBZ.worldIsMine()) return;      // (net/netnation.js: the host's world has the clock)
    ensureAllSeeded();
    tickUpkeepAll();
    const S = state();
    for (const wid in S.wars) {
      const w = S.wars[wid];
      if (w.ended) continue;
      try { tickWar(w, day); } catch (e) { try { console.error("[polwar] tickWar failed", wid, e); } catch (e2) {} }
    }
    tickDrips();
    scanOutbreaks();
    tickQuarrel(day);
  }
  if (CBZ.onNewDay) CBZ.onNewDay(dailyTick);

  // ============================================================
  //  STRIKES THAT LANDED — the war-side consequence of ordnance that really
  //  hit a country's ground (city/warroom.js calls these from the IMPACT, so
  //  a strike that never arrived costs the target nothing). `power` 1 = one
  //  strike package (two jets, six Mk-84s).
  // ============================================================
  function pushFront(w, attackerId, shift) {
    const f = w.fronts[0];
    if (!f || f.collapsedSide) return;
    // position -> 1 means sides[0] is winning
    f.position = clampNum(0, 1, f.position + (w.sides[0] === attackerId ? shift : -shift));
    if (f.position <= 0) f.collapsedSide = w.sides[0];
    else if (f.position >= 1) f.collapsedSide = w.sides[1];
    else { const q = placeFront(w.sides[0], w.sides[1], f.position); f.x = q.x; f.z = q.z; f.real = q.real; }
    if (f.collapsedSide && !(CBZ.landing && CBZ.landing.thrown(w, f.collapsedSide))) endWar(w.id, f.collapsedSide, "front collapse");
  }
  function strikeOn(targetId, attackerId, power) {
    if (!targetId) return null;
    power = clampNum(0.1, 10, isFinite(power) ? +power : 1);
    const mil = ensureMilitary(targetId);
    const sLoss = Math.min(mil.soldiers, Math.round(9 * power));
    const pLoss = Math.min(mil.planes, Math.floor(0.4 * power + 0.3));
    applyCasualties(targetId, mil, sLoss, 0, pLoss);
    mil.readiness = clampNum(0.05, 1, mil.readiness - 0.025 * power);
    const w = activeWarFor(targetId);
    if (w && attackerId && w.sides.indexOf(attackerId) >= 0 && !w.ended) {
      w.fatigue[targetId] = (w.fatigue[targetId] || 0) + 3 * power;
      w.log.push({ day: CBZ.worldDay ? CBZ.worldDay() : 0, kind: "strike", text: nameOf(attackerId) + " strikes " + nameOf(targetId) });
      pushFront(w, attackerId, 0.035 * power);
    }
    return { soldiers: sLoss, planes: pLoss };
  }
  function useWarhead(id) {
    const mil = ensureMilitary(id);
    if (!(mil.warheads > 0)) return false;
    mil.warheads--;
    return true;
  }
  // A NUCLEAR DETONATION ON A COUNTRY'S GROUND. Half its army is gone, what is
  // left is barely standing, and a country with nothing to answer with gives
  // up. First use is a war crime the whole world reacts to.
  function nuclearStrike(targetId, attackerId) {
    if (!targetId) return null;
    const mil = ensureMilitary(targetId);
    const sLoss = Math.round(mil.soldiers * 0.5);
    applyCasualties(targetId, mil, sLoss, 0, Math.round(mil.planes * 0.4));
    mil.readiness = clampNum(0.05, 1, mil.readiness * 0.4);
    if (attackerId && attackerId !== targetId && CBZ.polity) {
      if (CBZ.relations && CBZ.relations.event) {
        const countries = CBZ.polity.list("country");
        for (let i = 0; i < countries.length; i++) {
          const c = countries[i].id;
          if (c !== attackerId && c !== targetId) CBZ.relations.event(c, attackerId, "insult", 25);
        }
      }
      const am = ensureMilitary(attackerId);
      am.warCrime = true; am.warCrimeDay = CBZ.worldDay ? CBZ.worldDay() : 0;
      const ar = CBZ.polity.get(attackerId); if (ar) ar.warCrime = true;
    }
    let surrendered = false;
    const w = activeWarFor(targetId);
    if (w && attackerId && w.sides.indexOf(attackerId) >= 0 && !w.ended) {
      w.fatigue[targetId] = (w.fatigue[targetId] || 0) + 60;
      w.log.push({ day: CBZ.worldDay ? CBZ.worldDay() : 0, kind: "nuke", text: nameOf(attackerId) + " uses a nuclear weapon on " + nameOf(targetId) });
      if (!(mil.warheads > 0)) { endWar(w.id, targetId, "nuclear surrender"); surrendered = true; }
      else pushFront(w, attackerId, 0.3);
    }
    return { soldiers: sLoss, surrendered: surrendered, canAnswer: mil.warheads > 0 };
  }
  // A NEGOTIATED END. Whoever the front favours sets the terms: the side the
  // line has been pushed back on is the one that concedes.
  function makePeace(id) {
    const w = activeWarFor(id);
    if (!w || w.ended) return null;
    const f = w.fronts[0];
    const pos = f ? f.position : 0.5;
    const loser = pos >= 0.5 ? w.sides[1] : w.sides[0];
    endWar(w.id, loser, "negotiated peace");
    return { loser: loser, winner: w.winner };
  }

  // ============================================================
  //  PUBLIC API — X6b's contract: works for ANY two polity ids.
  // ============================================================
  function warsOf(id, opts) {
    opts = opts || {};
    const S = state(), out = [];
    for (const wid in S.wars) {
      const w = S.wars[wid];
      if (w.sides.indexOf(id) < 0) continue;
      if (!opts.all && w.ended) continue;
      out.push(w);
    }
    return out;
  }
  function frontsOf(warId) {
    const w = warOf(warId);
    return w ? w.fronts.slice() : [];
  }
  function militaryOf(id) { return ensureMilitary(id); }
  function allWars(opts) {
    opts = opts || {};
    const S = state(), out = [];
    for (const wid in S.wars) { const w = S.wars[wid]; if (opts.all || !w.ended) out.push(w); }
    return out;
  }

  CBZ.polwar = {
    declareWar: declareWar,
    endWar: endWar,
    warsOf: warsOf,
    frontsOf: frontsOf, warOf: warOf, exhausted: exhausted,
    militaryOf: militaryOf,
    activeWarFor: activeWarFor,
    allWars: allWars,
    // the war room's seam (city/warroom.js): the arsenal, the anchor a strike
    // flies from/at, and the consequences of a strike that landed
    warheadsOf: function (id) { return ensureMilitary(id).warheads | 0; },
    arsenalState: function () { const S = state(); if (!S.arsenal) S.arsenal = {}; return S.arsenal; },
    revenueOf: function (id) { const r = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; return r ? revenueOf(r) : 0; },
    useWarhead: useWarhead,
    anchorOf: anchorForPolity,
    capitalOf: capitalOf,
    strikeOn: strikeOn,
    nuclearStrike: nuclearStrike,
    makePeace: makePeace,
    // the front's battles (city/frontline.js): counted dead, and ground won
    casualties: function (id, n) { applyCasualties(id, ensureMilitary(id), Math.max(0, n | 0), 0, 0); },
    pushFront: function (warId, winnerId, shift) { const w = warOf(warId); if (w && !w.ended) pushFront(w, winnerId, shift); },
    reset: reset,
    TUNING: {
      GOV_MUL: Object.assign({}, GOV_MUL), MISSILE_RATE: MISSILE_RATE, PLANE_RATE: PLANE_RATE,
      UPKEEP_SOLDIER: UPKEEP_SOLDIER, UPKEEP_PLANE: UPKEEP_PLANE, UPKEEP_MISSILE: UPKEEP_MISSILE,
      FATIGUE_T: FATIGUE_T, FATIGUE_BASE: FATIGUE_BASE, DEM_FATIGUE_MUL: DEM_FATIGUE_MUL, MON_FATIGUE_MUL: MON_FATIGUE_MUL,
      CONSCRIPT_FLOOR_FRAC: CONSCRIPT_FLOOR_FRAC, CONSCRIPT_BATCH_FRAC: CONSCRIPT_BATCH_FRAC, CONSCRIPT_APPROVAL: Object.assign({}, CONSCRIPT_APPROVAL),
      LOSING_RATIO: LOSING_RATIO, DESPERATE_DAYS_T: DESPERATE_DAYS_T, NATIONALIZE_FRAC: NATIONALIZE_FRAC, CHILD_SOLDIER_FRAC: CHILD_SOLDIER_FRAC,
      COST_PER_PLANE: COST_PER_PLANE, COST_PER_MISSILE: COST_PER_MISSILE, PROC_BASE: PROC_BASE,
      REPARATIONS_FRAC: REPARATIONS_FRAC, REPARATIONS_DAYS: REPARATIONS_DAYS, CONSCRIPT_RELEASE_DAYS: CONSCRIPT_RELEASE_DAYS,
      ESCALATION_T: ESCALATION_T,
    },
    // harness/test-only hooks — not part of the public contract (mirrors
    // regimes.js's own _forceGov / militia.js's own _forceCrackdown precedent).
    _state: state, _combatPower: combatPower, _anchorForPolity: anchorForPolity,
    _capitalOf: capitalOf,
    _forceDesperate: function (id, kind) {
      const rec = CBZ.polity.get(id), mil = ensureMilitary(id);
      const w = activeWarFor(id);
      if (rec && mil && w) fireDesperateMeasure(id, rec, mil, CBZ.worldDay ? CBZ.worldDay() : 0, kind);
    },
    _tick: dailyTick,
  };
  CBZ.polwarReset = reset;

  // ============================================================
  //  PERSISTENCE
  // ============================================================
  function serializeMil(m) {
    return {
      soldiers: m.soldiers, planes: m.planes, missiles: m.missiles, readiness: m.readiness, budgetShare: m.budgetShare,
      warheads: m.warheads | 0, heavy: m.heavy | 0, b2: m.b2 | 0, mops: m.mops | 0,
      seedSoldiers: m.seedSoldiers, warDead: m.warDead || 0, warCrime: !!m.warCrime, warCrimeDay: m.warCrimeDay,
      pendingKaido: m.pendingKaido || 0, pendingVolante: m.pendingVolante || 0,
      lastConscriptDay: m.lastConscriptDay != null ? m.lastConscriptDay : -999, desperateDays: m.desperateDays || 0,
      conscriptedEcon: m.conscriptedEcon || 0, conscriptedCohort: m.conscriptedCohort || 0,
      releaseDaysLeft: m.releaseDaysLeft || 0, releasePerDayEcon: m.releasePerDayEcon || 0, releasePerDayCohort: m.releasePerDayCohort || 0,
    };
  }
  function serializeWar(w) {
    return {
      id: w.id, sides: w.sides.slice(), aggressor: w.aggressor, startedDay: w.startedDay, intensity: w.intensity, byPlayer: !!w.byPlayer,
      fronts: w.fronts.map(function (f) { return { id: f.id, x: f.x, z: f.z, real: !!f.real, position: f.position, collapsedSide: f.collapsedSide }; }),
      fatigue: Object.assign({}, w.fatigue), ended: !!w.ended, endedDay: w.endedDay, loser: w.loser, winner: w.winner, endReason: w.endReason,
      log: w.log.slice(-20),
      // where its armies stand and what is left of them (city/frontline.js pack)
      camp: (!w.ended && CBZ.frontline && CBZ.frontline.pack ? CBZ.frontline.pack(w) : null) || undefined,
    };
  }
  function serialize() {
    const S = state();
    const mil = {}; for (const id in S.mil) mil[id] = serializeMil(S.mil[id]);
    const wars = {}; for (const wid in S.wars) wars[wid] = serializeWar(S.wars[wid]);
    return {
      v: 1, nextWarId: S.nextWarId, nextFrontId: S.nextFrontId, mil: mil, wars: wars,
      arsenal: JSON.parse(JSON.stringify(S.arsenal || {})), quarrel: S.quarrel ? Object.assign({}, S.quarrel) : undefined,
      reparations: S.reparations.map(function (d) { return { payer: d.payer, payee: d.payee, remaining: d.remaining, perDay: d.perDay }; }),
    };
  }
  function apply(obj) {
    reset();
    if (!obj || obj.v !== 1) return;
    const S = state();
    S.nextWarId = obj.nextWarId || 1; S.nextFrontId = obj.nextFrontId || 1;
    S.arsenal = (obj.arsenal && typeof obj.arsenal === "object") ? JSON.parse(JSON.stringify(obj.arsenal)) : {};
    S.quarrel = obj.quarrel && typeof obj.quarrel === "object" ? { n: obj.quarrel.n | 0, foe: obj.quarrel.foe || null, step: obj.quarrel.step | 0, at: isFinite(obj.quarrel.at) && obj.quarrel.at != null ? +obj.quarrel.at : null } : null;
    if (obj.mil) for (const id in obj.mil) {
      const src = obj.mil[id]; if (!src) continue;
      S.mil[id] = {
        soldiers: Math.max(0, +src.soldiers || 0), planes: Math.max(0, +src.planes || 0), missiles: Math.max(0, +src.missiles || 0),
        readiness: clampNum(0, 1, isFinite(src.readiness) ? +src.readiness : 0.5),
        budgetShare: clampNum(0.05, 0.3, isFinite(src.budgetShare) ? +src.budgetShare : 0.12),
        // a save from before the arsenal existed gets the country's data row
        warheads: isFinite(src.warheads) ? Math.max(0, src.warheads | 0) : warheadsOf(id),
        heavy: isFinite(src.heavy) ? Math.max(0, src.heavy | 0) : (startOf(id, "heavy") || 0),
        b2: isFinite(src.b2) ? Math.max(0, src.b2 | 0) : (startOf(id, "b2") || 0),
        mops: isFinite(src.mops) ? Math.max(0, src.mops | 0) : (startOf(id, "mop") || 0),
        seedSoldiers: isFinite(src.seedSoldiers) ? +src.seedSoldiers : Math.max(0, +src.soldiers || 0),
        warDead: +src.warDead || 0, warCrime: !!src.warCrime, warCrimeDay: src.warCrimeDay != null ? src.warCrimeDay : null,
        pendingKaido: +src.pendingKaido || 0, pendingVolante: +src.pendingVolante || 0,
        lastConscriptDay: src.lastConscriptDay != null ? src.lastConscriptDay : -999, desperateDays: +src.desperateDays || 0,
        conscriptedEcon: +src.conscriptedEcon || 0, conscriptedCohort: +src.conscriptedCohort || 0,
        releaseDaysLeft: +src.releaseDaysLeft || 0, releasePerDayEcon: +src.releasePerDayEcon || 0, releasePerDayCohort: +src.releasePerDayCohort || 0,
      };
      if (S.mil[id].warCrime) { const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; if (rec) rec.warCrime = true; }
    }
    if (obj.wars) for (const wid in obj.wars) {
      const src = obj.wars[wid]; if (!src || !Array.isArray(src.sides) || src.sides.length !== 2) continue;
      S.wars[wid] = {
        id: src.id || wid, sides: src.sides.slice(), aggressor: src.aggressor || src.sides[0], startedDay: src.startedDay || 0,
        byPlayer: !!src.byPlayer,
        intensity: isFinite(src.intensity) ? +src.intensity : 1,
        fronts: Array.isArray(src.fronts) ? src.fronts.map(function (f) {
          return { id: f.id, x: +f.x || 0, z: +f.z || 0, real: !!f.real, position: clampNum(0, 1, isFinite(f.position) ? +f.position : 0.5), collapsedSide: f.collapsedSide || null };
        }) : [],
        fatigue: Object.assign({}, src.fatigue), ended: !!src.ended, endedDay: src.endedDay != null ? src.endedDay : null,
        loser: src.loser || null, winner: src.winner || null, endReason: src.endReason || null,
        log: Array.isArray(src.log) ? src.log.slice(-20) : [],
        camp: src.camp && typeof src.camp === "object" ? src.camp : null,
      };
    }
    if (Array.isArray(obj.reparations)) for (const d of obj.reparations) {
      if (!d || !d.payer || !d.payee) continue;
      S.reparations.push({ payer: d.payer, payee: d.payee, remaining: +d.remaining || 0, perDay: +d.perDay || 1 });
    }
  }
  CBZ.polwar.serialize = serialize;
  CBZ.polwar.apply = apply;

  // ============================================================
  //  SINGLE-PLAYER PERSIST — militia.js's own g.cityWorld pattern, verbatim:
  //  stamp before the existing commit/collect save hooks run, hydrate back
  //  out whenever that ledger object's REFERENCE changes. One-shot install
  //  guard (module-local boolean, checked BEFORE ever wrapping — the P5
  //  chain-growth fix's own convention).
  // ------------------------------------------------------------
  function stampPolwar() {
    const led = g.cityWorld;
    if (led && typeof led === "object") led.war = serialize();
  }
  let _ensurePolwarSaveWraps_done = false;
  function ensurePolwarSaveWraps() {
    if (_ensurePolwarSaveWraps_done) return;
    _ensurePolwarSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._polwarWrap) {
      const w = function () { stampPolwar(); return commit.apply(this, arguments); };
      w._polwarWrap = true; CBZ.cityWorldCommit = w;
    }
    if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._polwarWrap) {
      const col = CBZ.cityWorldCollect;
      const wc = function () { stampPolwar(); return col.apply(this, arguments); };
      wc._polwarWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  let _hydratedLedger = null;
  function hydrateFromLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydratedLedger) return;
    _hydratedLedger = led;
    if (led.war) apply(led.war);
  }
  if (CBZ.onUpdate) {
    // 46.18 — next free slot after militia.js's own 46.17 install-tick.
    CBZ.onUpdate(46.18, function () {
      if (!g) return;
      ensurePolwarSaveWraps();
      hydrateFromLedger();
    });
  }
})();
