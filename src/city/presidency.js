/* ============================================================
   city/presidency.js — THE PRESIDENT MODE: one spine over organs that
   already exist.

   2026-09-27 REWORK (owner: "much more realistic, much less gimmicky
   button-pressing"). Read this before the older prose below, which still
   describes the organs correctly but not how the player reaches them:
     • The Situation Room has NO buttons now. Its seventeen labelled keys and
       the STANDING ORDERS console are deleted. The General, the Bureau
       Director and the Police Commissioner stand at the table (§3b) and
       propose orders off live state; you answer yes or no. BUTTONS below is
       still the one implementation of every order, called by people: these
       officers, the callers on the desk phone and the folders on the desk
       (president_office.js), the balcony speech (president_public.js).
     • 2026-09-30 WAR (city/warroom.js): on the table, the left red phone is
       War/Peace, the right red phone is the nuclear line (a verb only while
       the country has warheads), the map is Order airstrike (Mark when
       nothing is marked). BUTTONS war/peace/strike/nuke; the General
       proposes war on a country that has cut us off, and strikes once at war.
       At war the map also has F: Front (city/frontline.js): today's ground
       battle opens in NPC War over the city, with you in it.
     • No banners, no phone texts from rooms. big() routes to the TV in the
       President's Office; a refused order is returned to the person who
       asked, who says why in his own words.
     • The swearing-in announces nothing and hangs no waypoint.
     • §3a cabinet(): real, persistent people (the VP is the ledger deputy).
     • §10 THE SEAM for Hitman: current(), schedule(), onAssassinated(),
       lockdown(); an assassination (player or NPC, any cause) runs the
       succession officials.js already owns, then a national emergency, a
       capital lockdown, and a junta when nobody legal is left to sit.

   OWNER (verbatim): "make a new mode president where you are president and
   the sand city has terrorist orgs and you can build a wall etc make the
   president game cool it can turn into king or dictator or person in jail
   etc … don't make president game from scratch really build it off of the
   core engine code while dogfooding and improving the engine."

   WHAT THIS FILE IS, AND IS NOT. Every organ was already built by an
   earlier wave and this file authors NONE of them again:
     the seat        candidacy.js writes rec.office.holder (swearIn is that
                     file's own new export — the origin fast-forwards what
                     winning the election already does, so the presidency
                     stays reachable in ordinary play too)
     the powers      statecraft.js (CBZ.gov) — decrees, pardon, treasury,
                     tyranny, legitimacy, the refusable army
     the falls       regimes.js (emergency -> dictatorship), crown.js
                     (dictator self-coronation -> monarchy), games/jail.js +
                     wanted.js's toJail (the person-in-jail ending)
     the army        militia.js — the crackdown verb on the General's rung
     the enemy       factions.js declares the cell; occupy.js houses it;
                     aigoals' rampage brain drives an attacker; the panic /
                     killfeed / wanted buses carry the consequences
     the wall        construction.js's CBZ.stateWall (revived in that file —
                     it builds segments over days out of a real treasury)
     the map         govcomplex.js built the Executive Mansion and the
                     Bureau HQ on their own land; biome_desert.js built the
                     sand city (The Saltlands, and Dry Gulch on its highway)

   THE GUN-ROOM GRAMMAR, APPLIED (doctrine LAW 1). The Situation Room is a
   real LOCKED room inside the Executive Mansion: a steel door anyone can
   walk up to and see, that opens only for the sitting head of state. Inside
   is the best-dressed console in the building — a map table whose BUTTONS
   are real orders, and every button's lit/dark state is READ BACK from the
   system it commands (no stat fictions):
     ADDRESS THE NATION   CBZ.approvalShock + w.politics.scandal (approval.js
                          reads both; the effect sign reads murders7d/panic
                          off the world, statecraft's own discipline)
     STATE OF EMERGENCY   CBZ.gov.decree("emergency") — regimes.js's own
                          emergencyPowers ladder; 100 IS the dictatorship
     ORDER CRACKDOWN      CBZ.militia.orderCrackdown — the General's rung;
                          guarded by rankKnows, refused with the chair empty
     BUILD THE WALL       CBZ.stateWall.order — construction.js builds real
                          segments along the Saltlands frontier, treasury out
     DIRECT THE BUREAU    real Bureau agents at real cell members (below)
     SIGN A PARDON        CBZ.gov.pardon — statecraft's own ceiling rules
     ONE STATE / THE STATE TAKES THE MARKET
                          CBZ.regimeDeclareDoctrine("fascism"/"communism") —
                          the reachable PRODUCER for the two govTypes nine
                          gates branch on; gated on emergencyPowers >= 50
                          (a president needs emergency powers to get there)
     TAKE THE CROWN       CBZ.crown.selfCrown — visible ONLY while the
                          country reads "dictatorship". A category door.
     …AND THE REST OF THE DESK
                          statecraft.js always shipped seven decrees and three
                          deployments and this room exposed ONE of them. All
                          of them are pads now — fund the force, tax up, tax
                          down, curfew, amnesty, and deploy guard / surge /
                          martial — as THIN wrappers whose name, price,
                          cooldown, refusal and lit state all come back out
                          of CBZ.gov. Seventeen orders, grouped SECURITY /
                          THE CELL / THE PURSE / THE PEOPLE / THE REGIME
                          across two ranks of the table and one standing
                          console at the east wall. Skim is deliberately not
                          a pad: it is not an order given in front of ten
                          chairs.

   TERROR IN THE SAND CITY. One org, declared ONCE via CBZ.factions.declare
   (id "cell" — the id militia.js's hostileTo and worldstate's extremists
   standing were already written against). Its ROSTER is real ledger people
   (officials.js's mintIdentity shape via cityPedStash); its safehouses are
   real Dry Gulch lots occupied through occupy.js; its attacks need a living
   holder of the "attack" rung (kill every bomber and the attacks stop — the
   rank-is-a-verb law applied to the enemy); its supply arrives on runs that
   CROSS THE SALTLANDS FRONTIER, which is exactly what the wall throttles.
   An attack near the player is STAGED on real bodies through aigoals'
   rampage brain; a far one resolves as a world event (terror-threat through
   cityEvent, real approval, real emergencyPowers) — reported, never faked.

   THE THREAT COMES TO THE GATE. Once you have been sworn in the cell stops
   only bombing a market 4.7 km from your house: targets ALTERNATE (strictly,
   with the phase off a day hash) between the Dry Gulch market and the GATE OF
   THE EXECUTIVE MANSION. A gate attack counts you as present anywhere on your
   own compound, arrives in a REAL car (cityMakeCar, entered on the access
   road 60 m outside the leaf and driven up the drive by this file's own tick
   — ai:false + road:null, which is the only state in which the vehicle sim
   leaves a car alone), and puts 2-3 gunmen out of it at the gatehouse on the
   same rampage brain. The Mansion's own detail (power.js's principal ring,
   protection.js) answers it: there is no guard AI in this file. Twenty
   seconds before the bodies, "attack-armed" fires so the HUD can warn.

   THE PUBLIC FACE (other systems code against exactly this):
     CBZ.presidency.status()   one read of the whole presidency, every number
                               READ BACK from its owner (rec.treasury,
                               rec.approval, politics().emergencyPowers /
                               .scandal, gov.tyranny(), stateWall.status()).
                               paintBoard() consumes it too, so the board in
                               the room and any HUD are the same source.
     CBZ.presidency.site()     the execmansion entry of CBZ.govComplexes
     CBZ.presidency.on/.emit   a synchronous bus. The ten moments, with the
                               payload each one carries:
                                 sworn        {seat, country, govType, day}
                                 order        {key, ok, why}
                                 attack-armed {at:{x,z,name}, name, gate, eta}
                                   fired twice: once when the day schedules
                                   it (eta null), once when the fuse lights
                                   ~20 s before the bodies (eta 20)
                                 attack       {real, at:NAME, name, gate,
                                               where:{x,z}}
                                 raid         {phase|null, won?}
                                 impeach      {day, scandal, approval}
                                 campaign     {day, voteDay, polling, challenger,
                                               seat} — elections.js called the
                                               race at office.termDay-2
                                 reelected    {day, seat, terms, termDay}
                                 defeated     {day, seat, terms}
                                 arrest       {why, title, impeached}

   COUNTERTERROR IS PEOPLE AT PEOPLE (the owner's standing ask: "ways to
   order real npcs to interact with other npcs"): DIRECT THE BUREAU casts
   real agents at the Bureau gate (cityPostNpc — occupy's own atom, never a
   parallel spawner), parks a real black car beside them, and marches them
   at the safehouse on the ped brain's own guard field. Near the player the
   breach is a real firefight against the cell bodies occupy posted; far
   away it resolves against the same roster with the same reporting. Either
   way the outcome feeds approval and worldstate's counterterror event.

   FLAGS (all self-defaulted here; one-line reverts):
     PRESIDENCY_V1       master
     PRESIDENCY_SITROOM  the room, the door, the console
     PRESIDENCY_TERROR   the cell, its attacks, its supply
     PRESIDENCY_RAIDS    the Bureau order
     PRESIDENCY_FALLS    impeachment + the junta's knock (jail ending)

   HUD DOCTRINE: the killfeed is the only popup. Everything else is the
   phone (CBZ.phoneNotify), the feed, and CBZ.city.big spent only on a
   category change. The rich readout is the BOARD in the room, painted on
   events through the canvasTexLive shape (core/packages.js:110 — that
   helper is package-ctx-scoped, so the nine-line shape is copied here
   verbatim rather than importing a package mount).

   DETERMINISM: the room is fixed offsets off the govcomplex site rect; the
   roster is a named seedStream; every schedule roll is CBZ.hash01(day, salt).
   No Math.random anywhere in this file.

   AUDIT: CBZ.presidencyAudit() — see bottom. The orchestrator runs it.

   LOAD: index.html, after city/govcomplex.js (reads CBZ.govComplexes) —
   everything else is feature-detected and lazily retried.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  if (CFG.PRESIDENCY_V1 == null) CFG.PRESIDENCY_V1 = true;
  if (CFG.PRESIDENCY_SITROOM == null) CFG.PRESIDENCY_SITROOM = true;
  if (CFG.PRESIDENCY_TERROR == null) CFG.PRESIDENCY_TERROR = true;
  if (CFG.PRESIDENCY_RAIDS == null) CFG.PRESIDENCY_RAIDS = true;
  if (CFG.PRESIDENCY_FALLS == null) CFG.PRESIDENCY_FALLS = true;

  function on() { return CFG.PRESIDENCY_V1 !== false; }

  // ============================================================
  //  TUNING — every number is a price, a threshold or a term in somebody
  //  else's formula.
  // ============================================================
  const ADDRESS_COST = 2000, ADDRESS_COOLDOWN = 2;      // days
  const RAID_COST = 6000, RAID_AGENTS = 3;
  const RAID_MUSTER_SEC = 45, RAID_ABSTRACT_SEC = 90;   // go along, or it happens without you
  const CRACKDOWN_COST = 3000;
  const DOCTRINE_EMERGENCY_MIN = 50;                    // emergencyPowers needed to proclaim
  const CELL_ROSTER = 9;                                // 1 emir + 2 bombers + 3 runners + 3 sympathizers
  const CELL_SUPPLY_PER_ATTACK = 3;
  const CELL_MAX_SUPPLY = 9;
  const ATTACK_MIN_GAP_DAYS = 2;
  /* AN ATTACK ON THE PRESIDENT IS RARE AND HAS A REASON. A day here is 150 s
     of play. The gap above (two of them) and a 60% roll put gunmen at the gate
     about two minutes into a fresh term and every five minutes after, with
     nothing in the world behind them. While you hold the seat it is a PLOT
     now: none in the first days of a term, a cause you can name, a warning
     from your own intelligence people days ahead, and a long quiet after. */
  const inWords = function (n, bare) { return CBZ.paceWords ? CBZ.paceWords(n, bare) : "soon"; };   // (a world day is an hour and a quarter of his: city/polity.js)
  const PLOT_QUIET_DAYS = 6;                            // the first days of a term (15 min of play)
  const PLOT_GAP_DAYS = 16;                             // between one and the next (40 min)
  const PLOT_LEAD_DAYS = 2;                             // warned this long before it comes
  const PLOT_FOILED = 0.8;                              // and it is stopped this often if you told them to
  const ATTACK_NEAR = 150;                              // stage a real scene inside this range
  const ATTACK_APPROVAL = -5;                           // a bombing the state failed to stop
  // THE THREAT COMES TO THE GATE. A gate attack counts the player as present
  // anywhere on his own compound (the Mansion plot is 248x244 m, so 200 m off
  // the centre is "you are home"), and it arrives on the access road in a real
  // car instead of teleporting bodies onto the lawn.
  const GATE_NEAR = 200;                                // anywhere on the compound
  const GATE_APPROACH = 60;                             // where the car enters the drive
  const GATE_STOP = 6;                                  // where it stops, outside the leaf
  const GATE_ATTACKERS = 3;                             // 2-3, by day hash
  const ATTACK_WARN_SEC = 20;                           // radio warning before the bodies
  // the roll is PACED off the warning: the car enters the drive the moment the
  // radio call goes out and pulls up at the leaf ~4 s before the doors open,
  // so nothing pops into view and the last seconds are a standoff.
  const GATE_ROLL_SPEED = GATE_APPROACH / Math.max(4, ATTACK_WARN_SEC - 4);   // m/s
  const RAID_WIN_APPROVAL = 4, RAID_LOSS_APPROVAL = -3;
  // IMPEACHMENT IS REACHABLE (PRESIDENT-PLAN 2.6). The old bar (scandal 85,
  // or approval < 15 with scandal >= 50) could not be cleared in a session
  // because NOTHING the president did moved scandal — statecraft only ever
  // wrote it on a corruption DISCOVERY roll. Now the day tick drifts scandal
  // toward tyranny (below), so the tempting buttons carry their own risk, and
  // the bar sits where a 7-day term can actually reach it.
  const IMPEACH_SCANDAL = 70, IMPEACH_APPROVAL = 25, IMPEACH_SCANDAL_LO = 45;
  // SCANDAL = WHAT YOU DID, MINUS WHAT YOU EXPLAINED. One line, all three
  // terms read off systems that already own them:
  //   tyranny   statecraft's addTyranny (pardons 5-9, curfew 8, emergency 15,
  //             crackdown/surge 4-6, martial law 18) — scandal chases it at a
  //             quarter per day, so force shows up in two days and a clean
  //             week walks it back down as statecraft's own tyranny decays.
  //   attacks   a bombing on your watch is a scandal about YOU (+4 each).
  //   address   speaking to the country buys 6 points of it back — the same
  //             button approval.js already rewards, now with a second use.
  const SCANDAL_PULL = 0.25, SCANDAL_PER_ATTACK = 4, SCANDAL_ADDRESS_RELIEF = 6;
  // elections.js's own lead-in (openRaces() publishes it per race as
  // `campaignDays`; this is only the fallback when that read is unavailable).
  const CAMPAIGN_LEAD = 2;
  const ARREST_GRACE_SEC = 30;                          // marshals give you one warning

  // ============================================================
  //  SMALL HELPERS — statecraft.js's own shapes, reused by convention.
  // ============================================================
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function money(n) { return "$" + Math.round(n || 0).toLocaleString(); }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function feed(t, c) { if (CBZ.cityFeed) { try { CBZ.cityFeed(t, c || "#8fc1ff"); } catch (e) {} } }
  // NO BANNERS. The screen-wide headline (CBZ.city.big) was this file's way
  // of saying that something big happened, and it is exactly the fourth-wall
  // popup the owner banned. A big moment in a country is on the TELEVISION:
  // president_office.js runs the broadcast on the wall of your office.
  function big(t) {
    const O = CBZ.presidentOffice;
    if (O && typeof O.news === "function") { try { O.news(String(t || ""), { kind: "breaking" }); } catch (e) {} }
  }
  function news(text) {
    if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "news", from: "City Desk", text: text, priority: 1 }); return; } catch (e) {} }
    feed(text, "#ffd76a");
  }
  function orders(from, text, prio) {
    if (CBZ.phoneNotify) { try { CBZ.phoneNotify({ app: "system", from: from, text: text, priority: prio == null ? 1 : prio }); return; } catch (e) {} }
    if (CBZ.city && CBZ.city.note) CBZ.city.note(text, 3.0);
  }
  function politics() {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    if (w && w.politics) return w.politics;
    return g.cityPolitics || null;
  }
  // THE SEAT — statecraft owns "does the player hold office"; the presidency
  // is specifically the COUNTRY seat.
  function seat() {
    const h = (CBZ.gov && CBZ.gov.holds) ? CBZ.gov.holds() : null;
    return (h && h.kind === "country") ? h : null;
  }
  function seatRec() { const h = seat(); return h ? h.rec : null; }
  // every order pays out of the seat's REAL treasury — the same field polwar
  // drains for war upkeep and civilwar splits on a fracture. statecraft.js's
  // payFromTreasury discipline, verbatim: an empty purse REFUSES the order.
  function payTreasury(rec, amount) {
    const have = rec.treasury || 0;
    if (have < amount) return false;
    rec.treasury = have - amount;
    return true;
  }
  function shock(id, n) { if (CBZ.approvalShock && isFinite(n)) { try { CBZ.approvalShock(id, n); } catch (e) {} } }

  // ---- THE BUS. A five-line synchronous emitter, because the HUD, the
  // director and the motorcade all want to hear the same seven moments and none
  // of them should have to poll for them. Listeners never throw into a caller.
  const LISTEN = Object.create(null);
  function onEvent(evt, fn) {
    if (!evt || typeof fn !== "function") return function () {};
    const l = (LISTEN[evt] = LISTEN[evt] || []);
    l.push(fn);
    return function off() { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
  }
  function emitEvent(evt, payload) {
    // somebody you had killed is remembered by the people he had (attackCause)
    if (evt === "act" && payload && payload.verb === "kill" && payload.by && payload.by !== "unknown") noteKilling(payload);
    // "*" hears every moment (the news channel reads the bus by name)
    const l = (LISTEN[evt] || []).concat(evt !== "*" ? (LISTEN["*"] || []) : []);
    if (!l.length) return;
    for (let i = 0; i < l.length; i++) { try { l[i](payload, evt); } catch (e) {} }
  }

  // own seeded LCG for runtime casting order (repo convention; never
  // Math.random). Build-path choices below use hash01/seedStream instead.
  let _seed = 552800941 & 0x7fffffff;
  function rng() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }
  function h01(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, salt) : 0.5; }

  // ============================================================
  //  STATE — g.presWorld, dual-rider persisted (bottom).
  // ============================================================
  function fresh() {
    return {
      began: false,
      lastAddressDay: -999,
      // the cell — roster of real ledger sids (officials' mintIdentity shape)
      roster: [],            // [{sid, name, rank, dead}]
      rosterSeeded: false,
      supply: 2,
      lastAttackDay: -999,
      attacksDone: 0, runsBlocked: 0, runsThrough: 0,
      beganDay: -999,        // the day you were sworn in
      grudge: null,          // {day, name}: the last man you had killed
      plot: null,            // {made, due, gate, cause, who, guarded}
      intelKnown: false,     // the Bureau needs one thread to pull
      raidsOrdered: 0, raidsWon: 0, raidsLost: 0,
      // the falls
      impeachDay: null, impeached: false,
      arrestT: 0, arrestArmed: false, arrestWhy: null,
      wasPresident: false, lastSeatId: null,
      // the ballot — elections.js runs the race; these three fields are all
      // this file keeps about it: how many terms have been won, which vote
      // day is armed for settling, and which race has already been announced
      // (so the campaign order is posted once, not every day of the window).
      terms: 0, voteDay: null, campaignFor: null,
      // attacks counted at the last day tick — the difference is "attacks
      // since yesterday", which is what the scandal drift prices.
      attacksSeen: 0,
      // the war map's strike log (logStrike): [{x, z, side, nuke, hit, day}]
      strikes: [],
    };
  }
  function st() { if (!g.presWorld) g.presWorld = fresh(); return g.presWorld; }
  /* A RUN STARTS FROM THE CHARACTER'S OWN PRESIDENCY, synchronously.
     mode.js calls this on every run start (after polity has put the seats
     back), so the state below is the ledger's, never the last run's leftovers
     (a new life used to inherit a pending arrest or an impeachment) and never
     wiped until a later frame's hydrate happens to notice the ledger. */
  function reset() {
    _lastPresCrimeT = -1e9;
    g.presWorld = fresh(); teardownRoom();
    _hydrated = null;
    hydrate();
    ballotPending = false; _einfo = null; _einfoKey = "";
    RAID.phase = null; RAID.agents = []; RAID.car = null; RAID.target = null;
    ATT.armed = null; OCC.done = {}; OCC.arena = null; _safehouses = null;
    for (const k in OFF.peds) OFF.peds[k] = null;   // the arena that held them is gone
    CONV = null;
    SEAM.fired = {}; SEAM.lastSid = null; SEAM.lastPed = null;
    SEAM.lock.active = false; SEAM.lock.reason = null;
  }

  // ============================================================
  //  §1  THE ORIGIN VERB — sworn in this morning. The origin does not own a
  //  second holder field: candidacy.js's swearIn() is the same write path a
  //  won election runs, so statecraft/elections/officials all see a normal
  //  officeholder. Returns truthy so origins.js treats the verb as started.
  // ============================================================
  function countryRecAny() {
    if (!CBZ.polity || !CBZ.polity.list) return null;
    const l = CBZ.polity.list("country") || [];
    for (let i = 0; i < l.length; i++) {
      const r = l[i];
      if (r && r.office && r.govType !== "monarchy") return r;
    }
    return l[0] || null;
  }
  function bindDetail(h) {
    // THE DEFENSE — the loyalty+weapons atom. officials.js already raises a
    // treasury-funded detail "off_<recId>" for every officeholder; when the
    // holder is the PLAYER the principal ref must be the player or the ring
    // guards a ghost. statecraft.deployGuard does this on a paid order; the
    // swearing-in does the binding for free (no bodies added — power.js and
    // protection.js grow those on their own budgets).
    if (!h || !CBZ.protection || !CBZ.protection.get) return;
    const sid = (CBZ.officials && CBZ.officials.PLAYER_SID) || "player";
    let det = CBZ.protection.get("off_" + h.id);
    if (!det && CBZ.protection.create) {
      det = CBZ.protection.create({
        id: "off_" + h.id, principal: { kind: "sid", ref: sid },
        gearTier: 2, formation: "escort", fundingSource: "treasury",
        legalStatus: "state", memberCount: 0,
      });
    }
    if (det && det.principal) det.principal.ref = sid;
    // A NEW PRESIDENT GETS A FULL DETAIL. The Service's roster (protection.js
    // svc: books, dispatch timer, the opening muster) rides the save, so a
    // President sworn in "this morning" inherited the last presidency's
    // losses: a run that ended two agents down opened with four, one that
    // ended with the detail dead opened with NOBODY round him and a
    // replacement car two to four minutes out. The swearing-in is the
    // Service's first shift: books full, mustered at his side.
    if (det) det._svc = null;
  }
  // o.stay: somebody else took the house for him (city/takeover.js). He is where he is, and walks in when he likes
  function presidencyBegin(o) {
    if (!on()) return null;
    const rec = countryRecAny();
    if (!rec) return null;
    // the seat is already his (the world this life starts in has him in it):
    // that IS the swearing-in, not a refusal
    const held = seat();
    let ok = !!(held && held.id === rec.id);
    if (!ok && CBZ.cityRun && CBZ.cityRun.swearIn) {
      const r = CBZ.cityRun.swearIn(rec.id, { quiet: true });
      ok = !!(r && r.ok);
    }
    if (!ok) return null;                       // no parallel holder write, ever
    // sworn in THIS MORNING: a new presidency, not the last one's pending
    // arrest, impeachment day or lockdown
    g.presWorld = fresh();
    SEAM.lock.active = false; SEAM.lock.reason = null;
    const S = st();
    S.began = true;
    S.beganDay = day();
    S.wasPresident = true;
    S.lastSeatId = rec.id;
    S.terms = 1;                                // the term you are standing in
    bindDetail({ id: rec.id, rec: rec });
    try { seedRoster(); } catch (e) {}          // the threat board is not empty on the first morning
    emitEvent("sworn", { seat: rec.id, country: rec.name || null, govType: rec.govType || null, day: day(), stay: !!(o && o.stay) });
    // NOTHING IS ANNOUNCED. The old swearing-in shouted a banner across the
    // screen, pushed two phone texts explaining the Situation Room and the
    // ballot, and hung a waypoint on the steel door. The owner's law is that
    // the fourth wall stays up: president_office.js puts you behind your own
    // desk, the Chief of Staff walks in and tells you the day in his own
    // words, and the TV already has your face on it.
    return { ok: true, seat: rec.id };
  }
  CBZ.presidencyBegin = presidencyBegin;

  // ============================================================
  //  §2  THE SITUATION ROOM — a locked room inside the Executive Mansion.
  //  Fixed offsets off the govcomplex site (deterministic); rebuilt when the
  //  world (and with it CBZ.govComplexes) is rebuilt.
  // ============================================================
  function mansionSite() {
    const L = CBZ.govComplexes;
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion" && L[i].rect) return L[i];
    return null;
  }
  /* THE PRESIDENT'S PEOPLE — the ONE answer to "does this person work for
     the man in the chair". Every file that treats the President differently
     from a stranger asks this instead of keeping its own list of flags:
     city/orders.js (who takes his orders) and city/roleverbs.js (who never
     sells him anything) today.
       "security"  his detail, the Mansion's posts (gate, roof, wall walk),
                   the motorcade's agents, the curfew's uniforms
       "staff"     the office (Chief of Staff, press secretary, driver), the
                   Situation Room's officers and the Mansion's household
     null when the player holds no seat: then they are the state's, and the
     state does not work for him. */
  function serves(p) {
    if (!p || p.dead || p.player || p.isPlayer) return null;
    const h = seat();
    if (!h) return null;
    if (p._protUnit === "mansion" || p._protUnit === "off_" + h.id || p._occupySrc === "motorcade" || p._motorcade || p._presPublic) return "security";
    if (p._presStaff || p._presOfficer) return "staff";
    const site = mansionSite();
    if (site && p._govSite === site.id && p !== site.actor) return "staff";
    return null;
  }
  /* WHERE THE CELL IS, IN WORDS AND ON THE GROUND. Gang City has Dry Gulch on its desert highway; another map says what it
     has (src/frontier/nation.js cell: the market in Salt Flats, the camps in the Amber Desert). */
  const GULCH = { town: "Dry Gulch", market: "the Dry Gulch market", den: "a safehouse in Dry Gulch", land: "the Saltlands" };
  function cellPlace() { return (CBZ.frontier && CBZ.frontier.cell) || GULCH; }
  // the Bureau's own gate, or, where it has no house, the precinct: its people start from there
  function raidBase() {
    const a = agencySite(); if (a) return a;
    let s = null; try { s = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null; } catch (e) { s = null; }
    const k = s && (s.kerb && isFinite(s.kerb.x) ? s.kerb : s);
    return k && isFinite(k.x) ? { cx: k.x, cz: k.z, gate: { x: k.x, z: k.z } } : null;
  }
  function agencySite() {
    const L = CBZ.govComplexes;
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "agency" && L[i].rect) return L[i];
    return null;
  }

  const ROOM = {
    builtFor: null,     // the govComplexes array identity this room was built against
    group: null, cols: [], door: null, doorCol: null, doorOpen: 0, board: null,
    pads: [],           // [{key, x, z, mesh}]
    rect: null, doorPt: null, zonesWired: false, seats: 0, stateSymbols: 0,
  };
  // canvasTexLive — core/packages.js:110's exact shape; that helper is only
  // handed to mounted game packages via ctx, so the nine lines are copied
  // here (same board contract: paint() is the one needsUpdate writer, and it
  // is called on EVENTS, never per frame).
  function canvasTexLive(w, h) {
    // made when first painted or first drawn (core/texfree.js liveCanvas): the
    // 2048x512 wall is 4 MB of blank canvas in a room nobody has entered
    if (CBZ.liveCanvas) return CBZ.liveCanvas(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const tex = new THREE.CanvasTexture(canvas);
    const rec = { canvas: canvas, cc: canvas.getContext("2d"), tex: tex, w: w, h: h,
      paint: function () { tex.needsUpdate = true; return rec; } };
    return rec;
  }
  function cmat(hex) { return (CBZ.cmat || CBZ.mat) ? (CBZ.cmat || CBZ.mat)(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  function addBox(parent, x, y, z, w, h, d, hex) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cmat(hex));
    m.position.set(x, y, z); parent.add(m);
    return m;
  }
  function addCol(x, z, w, d, y0, y1) {
    const c = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: y0 || 0, y1: y1 == null ? 3 : y1 };
    CBZ.colliders.push(c); ROOM.cols.push(c);
    return c;
  }
  function teardownRoom() {
    if (CBZ.pushables && CBZ.pushables.removeOwner) { try { CBZ.pushables.removeOwner("sitroom"); } catch (e) {} }
    if (ROOM.group && ROOM.group.parent) ROOM.group.parent.remove(ROOM.group);
    for (let i = 0; i < ROOM.cols.length; i++) {
      const k = CBZ.colliders ? CBZ.colliders.indexOf(ROOM.cols[i]) : -1;
      if (k >= 0) CBZ.colliders.splice(k, 1);
    }
    // the pair of leaves: both records off the door kit, both colliders out
    const recs = ROOM.doorRecs || (ROOM.doorRec ? [ROOM.doorRec] : []);
    for (let i = 0; i < recs.length; i++) {
      if (CBZ.cityUnitDoors && CBZ.cityUnitDoors.remove) { try { CBZ.cityUnitDoors.remove(recs[i]); } catch (e) {} }
    }
    ROOM.doorRec = null; ROOM.doorRecs = null;
    const dcols = ROOM.doorCols || (ROOM.doorCol ? [ROOM.doorCol] : []);
    for (let i = 0; i < dcols.length && CBZ.colliders; i++) {
      const k = CBZ.colliders.indexOf(dcols[i]);
      if (k >= 0) CBZ.colliders.splice(k, 1);
    }
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    // the war map's picture and pins go with the room (its canvas is the room's)
    if (ROOM.warMap) {
      const M = ROOM.warMap;
      if (M.pins) for (let i = 0; i < M.pins.children.length; i++) { const c = M.pins.children[i]; if (c.geometry) c.geometry.dispose(); }
      if (M.face && M.face.geometry) M.face.geometry.dispose();
      if (M.mat) { M.mat.dispose(); }
      if (M.tex && M.tex.tex) M.tex.tex.dispose();
    }
    ROOM.warMap = null;
    ROOM.displays = null; ROOM.screenDoor = null; ROOM.screenHidden = false;
    ROOM.group = null; ROOM.cols = []; ROOM.door = null; ROOM.doorCol = null; ROOM.doorCols = null;
    ROOM.board = null; ROOM.pads = []; ROOM.rect = null; ROOM.doorPt = null; ROOM.builtFor = null;
    ROOM.seats = 0; ROOM.stateSymbols = 0;
    // the screen and the war table go with the room (their verbs read these)
    ROOM.redPhones = null; ROOM.mapPt = null; ROOM.table = null;
  }
  // is THIS person entitled through the door? The sitting head of state.
  function doorOpensFor() { return !!seat(); }

  /* ====================================================================
     THE SITUATION ROOM — built on the plate the state floor's plan left for
     it (interior_programs.js publishes b._sitRoom: the rect, the floor top,
     the ceiling, and the door in the wall that faces the Cross Hall), so
     the room and the rooms round it are one plan and never overlap.

     A real one: walnut-panelled walls to a navy acoustic band, a long table
     under three recessed lights, the country's live state on a video wall
     at its end with a screen either side, world clocks over them, the seal
     and the standards; along one long wall the watch floor (a console run of
     three positions), along the other a credenza under three screens.
     Everything stands on the floor top (the old carpet was 5 cm proud of
     it, and every piece stood on that), the carpet tops out 1.8 cm over it.
     ==================================================================== */
  function glow(m, hex, ei) { if (m && CBZ.cmat) m.material = CBZ.cmat(hex, { emissive: hex, ei: ei }); return m; }
  const PANEL = 0x4a3524, STILE = 0x3a2b1e, STEEL = 0x2b3038;
  const NAVY = 0x17283f, BRASS = 0xb99347, CARPET = 0x263c58;

  /* ---- THE ROOM'S FITTINGS, built from their parts ----------------------
     The video wall's frame and the screens beside it, the clocks, the
     watch-floor consoles, the credenza and its screens, the door's reader and
     the phones are drawn with city/gov_rooms.js's pen (a = across the piece,
     to the right of someone facing it; y = up from the floor; f = out of its
     front): boxes, turned profiles and rods into ONE vertex-coloured mesh for
     the whole room, with the civic rooms' cast seal (CBZ.govRooms.seal) in
     it. Console panels, phones and lamps share two pictures: what never
     changes, and what goes by the clock (LIVE). The broadcast screens use the
     same channels as the other TVs in town. */
  const STILL_W = 768, STILL_H = 200, LIVE_W = 480, LIVE_H = 412, MAP_BAR = 16;
  // [x, y, w, h] in pixels, `live` on the second picture. The map screen is
  // two pieces, its title bar with the hour on it and the map under it
  const SCR = {
    map: [4, 4, 336, 173], vtc: [344, 4, 336, 189], reader: [684, 4, 80, 56],
    ledG: [688, 68, 12, 12], ledR: [708, 68, 12, 12], ledA: [728, 68, 12, 12], ledB: [748, 68, 12, 12],
    mapBar: [4, 4, 336, MAP_BAR], data: [4, 24, 336, 189], log: [4, 218, 336, 189], phone: [348, 4, 120, 60],
  };
  for (const k of ["mapBar", "data", "log", "phone"]) SCR[k].live = true;
  function scrPen(cc) {
    cc.textAlign = "left"; cc.textBaseline = "alphabetic";
    return {
      fill: function (x, y, w, h, col) { cc.fillStyle = col; cc.fillRect(x, y, w, h); },
      text: function (t, x, y, px, col, bold) { cc.font = (bold ? "bold " : "") + px + "px monospace"; cc.fillStyle = col; cc.fillText(t, x, y); },
      line: function (x0, y0, x1, y1) { cc.beginPath(); cc.moveTo(x0, y0); cc.lineTo(x1, y1); cc.stroke(); },
    };
  }
  // WHAT GOES BY THE CLOCK, painted once a game minute while it is in view
  const LOG_WORDS = ["CABLE", "FLASH", "PRIORITY", "ROUTINE", "OPS", "SIGINT", "ACK", "RELAY", "EMBASSY", "PATROL", "CONTACT", "BRIEF", "RECALL", "NAVAL"];
  function paintLive(cc) {
    const K = scrPen(cc), fill = K.fill, text = K.text, time = CBZ.clock.text();
    fill(0, 0, LIVE_W, LIVE_H, "#05070a");
    // the map's title bar
    let r = SCR.mapBar, x = r[0], y = r[1], w = r[2], h = r[3];
    fill(x, y, w, h, "#0d2b4a"); text("GLOBAL SITUATION", x + 6, y + 12, 11, "#9cc9ff", true);
    cc.textAlign = "right"; text(time, x + w - 6, y + 12, 11, "#9cc9ff", true); cc.textAlign = "left";
    // THE READINESS BOARD: the republic's own forces and its war (city/polwar.js)
    r = SCR.data; x = r[0]; y = r[1]; w = r[2]; h = r[3];
    const PW = CBZ.polwar, mil = PW ? PW.militaryOf("republic") : null, war = PW ? PW.activeWarFor("republic") : null, foe = war ? war.sides[war.sides[0] === "republic" ? 1 : 0] : null;
    fill(x, y, w, h, "#0a1220"); text("READINESS", x + 8, y + 18, 13, "#8fc1ff", true);
    if (mil) {
      const pc = Math.round(100 * mil.readiness), col = pc >= 60 ? "#3fd0c0" : pc >= 35 ? "#ffcc33" : "#ff6a5a";
      text(pc + "%", x + 8, y + 62, 40, col, true);
      fill(x + 120, y + 34, w - 132, 26, "#16233a"); fill(x + 120, y + 34, (w - 132) * mil.readiness, 26, col);
      [["SOLDIERS", mil.soldiers], ["AIRCRAFT", mil.planes], ["MISSILES", mil.missiles], ["WARHEADS", mil.warheads]].forEach(function (q, i) {
        const yy = y + 88 + i * 18; text(q[0], x + 8, yy, 13, "#8fc1ff");
        cc.textAlign = "right"; text(String(Math.round(q[1] || 0)), x + 190, yy, 13, "#ffffff", true); cc.textAlign = "left";
      });
      fill(x, y + h - 26, w, 26, foe ? "#5a1512" : "#0f2a1a"); text(foe ? "AT WAR: " + polName(foe).toUpperCase() : "AT PEACE", x + 8, y + h - 8, 14, foe ? "#ff9a8a" : "#7dffa8", true);
    }
    // THE SIGNALS LOG: one signal in every seven minutes of the day, the latest at the foot
    r = SCR.log; x = r[0]; y = r[1]; w = r[2]; h = r[3];
    fill(x, y, w, h, "#030806"); fill(x, y, w, 14, "#0f2a1a"); text("SIGNALS LOG", x + 6, y + 11, 10, "#7dffa8", true);
    const now = (CBZ.dayCount ? CBZ.dayCount() : 0) * 1440 + 1440 + CBZ.clock.minute();
    for (let k = 0; k < 13; k++) {
      const slot = Math.floor(now / 7) - 12 + k; let sd = Math.imul(slot, 2654435761) >>> 0, s = CBZ.clock.textAt((slot * 7 % 1440) / 60).padStart(8) + "  ";
      const rnd = function () { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; return sd / 4294967296; };
      for (let q = 3 + (rnd() * 3 | 0); q > 0; q--) s += LOG_WORDS[rnd() * LOG_WORDS.length | 0] + " ";
      text(s, x + 6, y + 27 + k * 12, 10, s.indexOf("FLASH") > 0 ? "#ffd166" : "#7dffa8");
    }
    // a desk phone's display
    r = SCR.phone; x = r[0]; y = r[1]; w = r[2]; h = r[3];
    fill(x, y, w, h, "#a9c7a0"); text("LINE 1  SECURE", x + 4, y + 14, 10, "#1b2a1b", true); text(time, x + 4, y + 34, 16, "#1b2a1b", true);
    fill(x + 4, y + 41, w - 8, 1, "#1b2a1b"); text("DIR HOLD CONF", x + 4, y + 54, 9, "#1b2a1b");
  }
  // What never changes: the map, the call, the reader, the lamps.
  function paintScreens(cc) {
    let sd = 90731;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const K = scrPen(cc), fill = K.fill, text = K.text, line = K.line;
    const oval = function (x, y, rx, ry) { cc.beginPath(); cc.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); cc.fill(); };
    const dome = function (x, y, rx, ry) { cc.beginPath(); cc.ellipse(x, y, rx, ry, 0, Math.PI, 0); cc.fill(); };
    fill(0, 0, STILL_W, STILL_H, "#05070a");
    // THE MAP
    let r = SCR.map, x = r[0], y = r[1], w = r[2], h = r[3];
    fill(x, y, w, h, "#071a2c");
    cc.strokeStyle = "rgba(90,150,210,0.22)"; cc.lineWidth = 1;
    for (let i = 1; i < 12; i++) line(x + i * w / 12, y, x + i * w / 12, y + h);
    for (let j = 1; j < 6; j++) line(x, y + j * h / 6, x + w, y + j * h / 6);
    cc.fillStyle = "#2a5a44";
    for (const L of [[0.17, 0.36, 0.12], [0.26, 0.74, 0.08], [0.49, 0.32, 0.11], [0.55, 0.66, 0.09], [0.75, 0.38, 0.15], [0.86, 0.78, 0.06]]) {
      cc.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = k / 16 * Math.PI * 2, rr = L[2] * w * (0.7 + 0.5 * rnd());
        const px = x + L[0] * w + Math.cos(a) * rr, py = y + L[1] * h + Math.sin(a) * rr * 0.6;
        if (k) cc.lineTo(px, py); else cc.moveTo(px, py);
      }
      cc.closePath(); cc.fill();
    }
    cc.setLineDash([4, 3]); cc.strokeStyle = "#f2c14e"; cc.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const ax = x + w * (0.12 + rnd() * 0.3), ay = y + 12 + rnd() * (h - 34), bx = x + w * (0.55 + rnd() * 0.35), by = y + 12 + rnd() * (h - 34);
      cc.beginPath(); cc.moveTo(ax, ay); cc.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - 30, bx, by); cc.stroke();
    }
    cc.setLineDash([]); cc.lineWidth = 1;
    for (let k = 0; k < 9; k++) {
      const px = x + 12 + rnd() * (w - 24), py = y + 10 + rnd() * (h - 24);
      cc.fillStyle = cc.strokeStyle = k % 3 ? "#ff5a4e" : "#58a6ff";
      oval(px, py, 3, 3); cc.beginPath(); cc.arc(px, py, 7, 0, Math.PI * 2); cc.stroke();
    }
    // THE CALL: four principals, each in his own office
    r = SCR.vtc; x = r[0]; y = r[1]; w = r[2]; h = r[3];
    fill(x, y, w, h, "#0b0d10");
    const tiles = [["#3d4a5a", "#c89878", "DEFENCE"], ["#4b3d33", "#8a5f48", "STATE"], ["#2f4038", "#d6a98a", "INTELLIGENCE"], ["#3e3e50", "#b07e62", "TREASURY"]];
    for (let k = 0; k < 4; k++) {
      const tx = x + (k % 2) * w / 2 + 2, ty = y + (k >> 1) * h / 2 + 2, tw = w / 2 - 4, th = h / 2 - 4, T = tiles[k];
      cc.save(); cc.beginPath(); cc.rect(tx, ty, tw, th); cc.clip();
      fill(tx, ty, tw, th, T[0]);
      cc.fillStyle = "rgba(0,0,0,0.18)"; for (let s = 1; s < 4; s++) cc.fillRect(tx, ty + s * th / 4, tw, 2);
      cc.fillStyle = "#1c2230"; dome(tx + tw / 2, ty + th + 4, tw * 0.3, th * 0.42);
      cc.fillStyle = T[1]; oval(tx + tw / 2, ty + th * 0.46, tw * 0.075, th * 0.2);
      fill(tx, ty + th - 14, tw, 14, "rgba(0,0,0,0.55)"); text(T[2], tx + 4, ty + th - 4, 10, "#ffffff", true);
      cc.restore();
    }
    // the reader's display, the lamps
    r = SCR.reader; x = r[0]; y = r[1]; w = r[2]; h = r[3];
    fill(x, y, w, h, "#06120c"); text("PRESENT", x + 5, y + 15, 9, "#7dffa8", true); text("CARD", x + 5, y + 27, 9, "#7dffa8", true);
    cc.strokeStyle = "#7dffa8"; cc.lineWidth = 2; cc.strokeRect(x + 52, y + 8, 20, 28); text("PIN ----", x + 5, y + 48, 9, "#4fbf7a");
    for (const k of [["ledG", "#46ff8c"], ["ledR", "#ff3b30"], ["ledA", "#ffb020"], ["ledB", "#5aa8ff"]]) { r = SCR[k[0]]; fill(r[0], r[1], r[2], r[3], k[1]); }
  }
  // [the still picture's material, the live one's]: each painted when it is
  // first drawn (a room nobody has walked into holds no canvas)
  let SCREEN_MATS = null;
  function screenMats() {
    if (SCREEN_MATS) return SCREEN_MATS;
    const A = canvasTexLive(STILL_W, STILL_H);
    if (A.paintWith) A.paintWith(function () { paintScreens(A.cc); });
    else { paintScreens(A.cc); A.paint(); }
    return (SCREEN_MATS = [new THREE.MeshBasicMaterial({ map: A.tex }), CBZ.clock.screen(LIVE_W, LIVE_H, paintLive)]);
  }
  // the lit faces, as quads into one geometry. add(P, a, y, f, psi, tilt, w, h, key):
  // centred on pen P's (a, y, f), turned psi more than the pen, tilted back by
  // tilt (its top away from the viewer), w x h, showing panel `key`
  function srLitList() {
    const pos = [], uv = [], idx = [[], []];
    // (up: the piece's middle, this far up the face from its centre)
    const quad = function (P, a, y, f, psi, tilt, w, h, key, up) {
      const yaw = P.yaw + (psi || 0), t = tilt || 0;
      const ax = Math.cos(yaw), az = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
      const ux = -fx * Math.sin(t), uy = Math.cos(t), uz = -fz * Math.sin(t);
      const cx = P.wx(a, f), cy = P.y + y, cz = P.wz(a, f), hw = w / 2, hh = h / 2, n = pos.length / 3;
      for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = up + c[1] * hh; pos.push(cx + ax * c[0] * hw + ux * v, cy + uy * v, cz + az * c[0] * hw + uz * v); }
      const r = SCR[key], W = r.live ? LIVE_W : STILL_W, H = r.live ? LIVE_H : STILL_H;
      const u0 = (r[0] + 1) / W, u1 = (r[0] + r[2] - 1) / W, v0 = 1 - (r[1] + r[3] - 1) / H, v1 = 1 - (r[1] + 1) / H;
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
      idx[r.live ? 1 : 0].push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    return {
      add: function (P, a, y, f, psi, tilt, w, h, key) {
        if (key !== "map") return quad(P, a, y, f, psi, tilt, w, h, key, 0);
        const bar = h * MAP_BAR / (MAP_BAR + SCR.map[3]);
        quad(P, a, y, f, psi, tilt, w, bar, "mapBar", (h - bar) / 2); quad(P, a, y, f, psi, tilt, w, h - bar, "map", -bar / 2);
      },
      mesh: function () {
        if (!pos.length) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx[0].concat(idx[1]));
        geo.addGroup(0, idx[0].length, 0); geo.addGroup(idx[0].length, idx[1].length, 1);
        geo.computeBoundingSphere();
        const m = new THREE.Mesh(geo, screenMats());
        m.name = "situation-room-screens";
        m.matrixAutoUpdate = false; m.updateMatrix();
        return m;
      },
    };
  }
  // a sub-assembly turned psi in a pen's frame: where its own (da, df) lands
  function srTurn(a, f, psi, da, df) { const c = Math.cos(psi), s = Math.sin(psi); return [a + da * c + df * s, f - da * s + df * c]; }

  // A FLAT PANEL ON THE WALL: centre (a, yc), W x Hh, on a mount `off` off the
  // wall, `dep` deep, a bezel `bz` wide standing 4 mm proud of the glass and a
  // standby lamp on it. key: its picture (null: the caller hangs its own)
  function srDisplay(P, L, a, yc, W, Hh, off, dep, bz, key) {
    const y0 = yc - Hh / 2, fF = off + dep;
    for (const s of [-1, 1]) P.box(0x3a3f47, a + s * W * 0.24, yc - Hh * 0.3, off / 2, 0.05, Hh * 0.6, off);   // the mount's rails
    P.box(0x15171b, a, y0, off + dep / 2, W, Hh, dep);                                                       // the panel
    P.box(0x23262b, a, y0 + Hh - bz, fF + 0.003, W, bz, 0.006);                                              // the bezel
    P.box(0x23262b, a, y0, fF + 0.003, W, bz, 0.006);
    for (const s of [-1, 1]) P.box(0x23262b, a + s * (W - bz) / 2, y0 + bz, fF + 0.003, bz, Hh - 2 * bz, 0.006);
    if (key) L.add(P, a, yc, fF + 0.002, 0, 0, W - 2 * bz, Hh - 2 * bz, key);
    L.add(P, a + W / 2 - bz - 0.04, y0 + bz / 2, fF + 0.0065, 0, 0, 0.012, 0.006, "ledB");
  }
  // A 24-INCH MONITOR: a 16 mm panel with a 1 cm bezel and a deeper chin, the
  // electronics behind it, the VESA head; centre (a, yc, f), turned psi.
  // Returns where its arm takes hold.
  function srMonitor(P, L, a, yc, f, psi, key) {
    let p = srTurn(a, f, psi, 0, 0); P.box(0x15171b, p[0], yc - 0.165, p[1], 0.545, 0.33, 0.016, psi);
    p = srTurn(a, f, psi, 0, -0.023); P.box(0x1d2025, p[0], yc - 0.12, p[1], 0.36, 0.22, 0.03, psi);
    p = srTurn(a, f, psi, 0, -0.045); P.box(0x2a2e34, p[0], yc - 0.05, p[1], 0.1, 0.1, 0.016, psi);
    p = srTurn(a, f, psi, 0, 0.0095); L.add(P, p[0], yc + 0.005, p[1], psi, 0, 0.525, 0.296, key);
    p = srTurn(a, f, psi, 0.23, 0.0085); L.add(P, p[0], yc - 0.155, p[1], psi, 0, 0.008, 0.004, "ledB");
    return srTurn(a, f, psi, 0, -0.053);
  }
  // A DESK PHONE: the base, the key face sloped up toward the caller with its
  // display and twelve keys, the handset in its cradle on the left. (a, y, f)
  // its centre on the top it stands on, turned psi; col the body, hand the handset
  function srPhone(P, L, a, y, f, psi, col, hand) {
    const T = 0.36, ct = Math.cos(T), st = Math.sin(T);
    const at = function (da, df) { return srTurn(a, f, psi, da, df); };
    let p = at(0, 0); P.box(col, p[0], y, p[1], 0.24, 0.026, 0.19, psi);
    p = at(0.03, -0.065); P.box(col, p[0], y + 0.026, p[1], 0.15, 0.055, 0.05, psi);
    const sy = y + 0.058, sf = -0.005;
    p = at(0.03, sf); P.box(col, p[0], sy - 0.008, p[1], 0.15, 0.016, 0.17, psi, T);
    // a point on the face's top: u across, v up the slope, lift off it
    const on = function (u, v, lift) {
      const q = at(0.03 + u, sf + 0.008 * st - v * ct + lift * st);
      return [q[0], sy + 0.008 * ct + v * st + lift * ct, q[1]];
    };
    let q = on(0, 0.045, 0.001); L.add(P, q[0], q[1], q[2], psi, Math.PI / 2 - T, 0.09, 0.045, "phone");
    for (let r = 0; r < 4; r++) for (let c = -1; c <= 1; c++) { q = on(c * 0.026, -0.005 - r * 0.02, 0.003); P.box(0x8d949c, q[0], q[1] - 0.003, q[2], 0.018, 0.006, 0.013, psi, T); }
    const hc = hand != null ? hand : 0x16181b;
    p = at(-0.085, 0); P.box(hc, p[0], y + 0.026, p[1], 0.045, 0.03, 0.2, psi);
    for (const e of [-1, 1]) { p = at(-0.085, e * 0.075); P.box(hc, p[0], y + 0.026, p[1], 0.055, 0.045, 0.055, psi); }
  }
  // A WALL CLOCK, 43 cm: a turned black bezel, a white dial sunk in it with
  // twelve marks, the hour, minute and red second hands, the boss. f0: the
  // face of the wall it hangs on
  const SR_CLOCK = [[0.172, 0], [0.205, 0], [0.214, 0.012], [0.212, 0.03], [0.203, 0.042], [0.188, 0.047], [0.176, 0.041], [0.172, 0]];
  function srClock(P, a, yc, f0) {      // (the hands: core/clockface.js, the one clock of the world)
    const K = CBZ.govRooms._kit, R = Math.PI / 2;
    P.geo(0x1c1f24, K.gLathe("sitroom-clock", SR_CLOCK, 28), a, yc, f0, 1, 1, 1, 0, R);
    P.geo(0xf3f0e7, K.gCyl(28, 1), a, yc, f0 + 0.02, 0.174, 0.006, 0.174, 0, R);
    for (let k = 0; k < 12; k++) {
      const t = k * Math.PI / 6, big = k % 3 === 0, rr = big ? 0.142 : 0.148;
      P.geo(0x1c1f24, K.gBox(), a + Math.sin(t) * rr, yc + Math.cos(t) * rr, f0 + 0.0235, big ? 0.011 : 0.005, big ? 0.04 : 0.026, 0.002, 0, 0, -t);
    }
    P.geo(0x15171b, K.gCyl(12, 1), a, yc, f0 + 0.031, 0.009, 0.006, 0.009, 0, R);
  }
  // THE CLEARANCE READER: a brushed steel backplate, the reader with its
  // display and status lamp, a 3 x 4 keypad, the card pad. P on the wall's face
  function srReader(P, L) {
    const y0 = 1.06;
    P.box(0xa9afb6, 0, y0, 0.009, 0.13, 0.31, 0.01);
    P.box(0x1b1e23, 0, y0 + 0.025, 0.031, 0.1, 0.26, 0.034);
    L.add(P, 0, y0 + 0.232, 0.0485, 0, 0, 0.074, 0.05, "reader");
    L.add(P, 0, y0 + 0.27, 0.0485, 0, 0, 0.05, 0.007, "ledG");
    for (let r = 0; r < 4; r++) for (let c = -1; c <= 1; c++) P.box(0x8d949c, c * 0.027, y0 + 0.105 + r * 0.023, 0.05, 0.02, 0.016, 0.005);
    P.box(0x2b3036, 0, y0 + 0.04, 0.0495, 0.08, 0.05, 0.003);
    P.box(0xc9ced4, 0, y0 + 0.058, 0.0515, 0.014, 0.014, 0.002);
  }
  // THE WATCH FLOOR: one console run of n positions, PW wide each, its back
  // to the wall (P on the wall's face). A steel bay for the machines on a
  // black kick plate, louvred doors into the knee wells, walnut end panels and
  // dividers, a worktop with a rubber nose and a cable upstand; at each
  // position a pole arm with two monitors, a keyboard and mouse, a phone.
  // keys: the monitors' pictures, left to right
  function srWatchFloor(P, L, n, PW, keys) {
    const LEN = n * PW, B0 = 0.07, F1 = 0.9, TOP = 0.76, CW = 0.45;
    P.box(0x14171b, 0, 0, (B0 + CW - 0.03) / 2, LEN - 0.06, 0.1, CW - B0 - 0.03);
    P.box(STEEL, 0, 0.1, (B0 + CW) / 2, LEN - 0.04, TOP - 0.13, CW - B0);
    for (let i = 0; i <= n; i++) P.box(PANEL, -LEN / 2 + i * PW + (i === 0 ? 0.0125 : i === n ? -0.0125 : 0), 0, (B0 + F1) / 2, 0.025, TOP - 0.03, F1 - B0);
    P.box(0x3b3f46, 0, TOP - 0.03, (B0 + F1) / 2, LEN + 0.02, 0.03, F1 - B0);
    P.rod(0x15171a, -LEN / 2 - 0.01, TOP - 0.015, F1, LEN / 2 + 0.01, TOP - 0.015, F1, 0.015, 10);
    P.box(STEEL, 0, TOP, B0 + 0.015, LEN + 0.02, 0.09, 0.03);
    for (let i = 0; i < n; i++) {
      const c = (i - (n - 1) / 2) * PW;
      for (const s of [-1, 1]) {
        const dc = c + s * PW / 4;
        P.box(0x353a42, dc, 0.13, CW + 0.006, PW / 2 - 0.06, TOP - 0.19, 0.012);
        for (let k = 0; k < 6; k++) P.box(0x17191d, dc, 0.42 + k * 0.03, CW + 0.0125, PW / 2 - 0.22, 0.01, 0.003);
      }
      // the pole on its flange at the back, a collar, an arm out to each monitor
      P.cyl(0x2a2e34, c, TOP, 0.155, 0.05, 0.05, 0.012, 16);
      P.cyl(0x2a2e34, c, TOP, 0.155, 0.017, 0.017, 0.56, 12);
      P.cyl(0x2a2e34, c, TOP + 0.56, 0.155, 0.021, 0.021, 0.02, 12);
      P.cyl(0x2a2e34, c, TOP + 0.37, 0.155, 0.026, 0.026, 0.05, 12);
      for (const s of [-1, 1]) {
        const m = srMonitor(P, L, c + s * 0.29, TOP + 0.41, 0.29, -s * 0.2, keys[(i * 2 + (s > 0 ? 1 : 0)) % keys.length]);
        P.rod(0x2a2e34, c, TOP + 0.395, 0.155, m[0], TOP + 0.395, m[1], 0.013, 8);
        P.cyl(0x2a2e34, m[0], TOP + 0.37, m[1], 0.018, 0.018, 0.05, 10);
      }
      // the keyboard (its case, five rows of keys), the mouse on its mat, the phone
      P.box(0x23262b, c, TOP, 0.64, 0.44, 0.018, 0.145);
      for (let r = 0; r < 5; r++) P.box(0x40444b, c - 0.012, TOP + 0.018, 0.585 + r * 0.026, 0.39, 0.008, 0.02);
      P.box(0x1b1e22, c + 0.36, TOP, 0.63, 0.24, 0.003, 0.2);
      P.ball(0x2c2f35, c + 0.36, TOP + 0.012, 0.64, 0.031, 0.017, 0.055, 10);
      srPhone(P, L, c - 0.58, TOP, 0.5, 0.5, 0x2b2e33, null);
    }
  }
  // THE CREDENZA: a black plinth set back, a dark carcass that shows only in
  // the reveals, walnut end panels, twelve walnut doors in pairs with brass
  // bar pulls, a granite top with a rounded nose; on it the secure phone, a
  // letter tray, binders between bookends and the conference codec. P on the
  // wall's face, the run `len` long
  function srCredenza(P, L, len) {
    const B0 = 0.065, D = 0.5, HC = 0.74, F0 = B0 + D;
    P.box(0x14171b, 0, 0, B0 + (D - 0.05) / 2, len - 0.08, 0.08, D - 0.05);
    P.box(0x22180f, 0, 0.08, B0 + (D - 0.02) / 2, len - 0.04, HC - 0.11, D - 0.02);
    for (const s of [-1, 1]) P.box(PANEL, s * (len / 2 - 0.0125), 0, B0 + D / 2, 0.025, HC - 0.03, D);
    const nd = 12, dw = (len - 0.05) / nd;
    for (let i = 0; i < nd; i++) {
      const a = -(len - 0.05) / 2 + dw * (i + 0.5), e = a + (i % 2 ? -1 : 1) * (dw / 2 - 0.05);
      P.box(0x5b3d28, a, 0.095, F0 - 0.009, dw - 0.004, HC - 0.15, 0.018);
      P.rod(0xc9a45a, e, 0.42, F0 + 0.028, e, 0.62, F0 + 0.028, 0.007, 8);
      for (const yy of [0.44, 0.6]) P.rod(0xc9a45a, e, yy, F0, e, yy, F0 + 0.028, 0.005, 6);
    }
    P.box(0x2a2b2e, 0, HC - 0.03, B0 + D / 2, len + 0.03, 0.03, D + 0.02);
    P.rod(0x2a2b2e, -len / 2 - 0.015, HC - 0.015, F0 + 0.01, len / 2 + 0.015, HC - 0.015, F0 + 0.01, 0.015, 10);
    srPhone(P, L, -2.45, HC, 0.34, 0, 0xcfc8b8, 0x2a2b2e);
    P.box(0x2e3238, -1.45, HC, 0.33, 0.34, 0.006, 0.26);
    for (const s of [-1, 1]) { P.box(0x2e3238, -1.45 + s * 0.167, HC, 0.33, 0.006, 0.055, 0.26); P.box(0x2e3238, -1.45, HC, 0.33 + s * 0.127, 0.34, 0.055, 0.006); }
    P.box(0xeeeae0, -1.45, HC + 0.006, 0.33, 0.3, 0.028, 0.22);
    const BIND = [0x1f3a66, 0x6e1a2c, 0x1b1e23, 0x1f3a66, 0x2f4a3a];
    for (let k = 0; k < 5; k++) { const ba = 1.25 + k * 0.064; P.box(BIND[k], ba, HC, 0.3, 0.056, 0.31, 0.27); P.box(0xeeeae0, ba, HC + 0.19, 0.4355, 0.034, 0.07, 0.002); }
    for (const s of [-1, 1]) P.box(0x2e3238, 1.378 + s * 0.183, HC, 0.3, 0.004, 0.17, 0.16);
    P.box(0x111316, 0, HC, 0.33, 0.44, 0.045, 0.22);
    L.add(P, 0.17, HC + 0.0225, 0.4405, 0, 0, 0.008, 0.005, "ledG");
  }

  /* ---- THE DOORS: a pair of steel security doors in a pressed-steel frame.
     The opening is 2.2 m, so it takes two leaves (the door kit hangs a pair
     on anything over 1.6 m: one wide leaf is a barn door). They swing OUT,
     into the corridor: the room side carries the push bars anyone inside
     leaves by, so the room side is the push side. Sizes in metres, along the
     wall from the door's centre (e) and out of the wall's corridor face (f). */
  const SRD = {
    E0: 1.1, DH: 2.6,                 // the opening in the wall: half its width, its head
    PIN: 0.009,                       // the hinge pin, in from the opening's edge, on the corridor face
    REB: -0.058, STOP: -0.108,        // the rebate the leaf shuts into, then the stop
    OUT: -0.006, IN: -0.056,          // the leaf's two faces (50 mm of steel and core)
    X0: 0.0025, Y0: 0.012,            // its hinge edge off the pin; its bottom over the floor
    SHOE: 0.57,                       // the closer arm's shoe on the head stop, along the leaf from the pin
    FRAME: 0x4a525d, CASE: 0x56606c, STEEL: 0x2b3038, EDGE: 0x22262c, BEAD: 0x343a43,
    CHROME: 0xc3c9cf, SATIN: 0xa4abb2, HINGE: 0x8e959d, KICK: 0xa7aeb5, CLOSER: 0x9aa1a8,
  };
  // four butt hinges a leaf this heavy hangs on (height of each centre)
  function srHinges() { const k = (SRD.DH - 0.53) / 3; return [0.28, 0.28 + k, 0.28 + 2 * k, SRD.DH - 0.25]; }
  // a box by its extents in a pen's frame
  function srBx(P, hex, a0, a1, y0, y1, f0, f1) { P.box(hex, (a0 + a1) / 2, Math.min(y0, y1), (f0 + f1) / 2, Math.abs(a1 - a0), Math.abs(y1 - y0), Math.abs(f1 - f0)); }
  // THE FRAME: pressed steel round the wall's end on both jambs and the head:
  // its corridor face, the rebate the leaves shut into with the hinge leaves
  // let into it, the stop, the soffit through the wall to the room, an
  // architrave over the panelling's end on the room side; a casing with a
  // back band and plinth blocks round it on the corridor face; the closers'
  // arm shoes under the head stop; a threshold across the floor.
  // P: a pen on the wall's corridor face at the door's centre, f out into the
  // corridor; TW the wall's thickness
  function srDoorFrame(P, TW) {
    const E0 = SRD.E0, DH = SRD.DH, FR = SRD.FRAME, CS = SRD.CASE, K = CBZ.govRooms._kit;
    for (const s of [-1, 1]) {
      const A = function (e0, e1) { return s < 0 ? [-e1, -e0] : [e0, e1]; };
      let a = A(E0 - 0.003, E0 + 0.05); srBx(P, FR, a[0], a[1], 0, DH + 0.047, 0, 0.014);        // corridor face
      a = A(E0 - 0.003, E0 + 0.001); srBx(P, FR, a[0], a[1], 0, DH - 0.003, SRD.REB, 0);          // rebate soffit
      a = A(E0 - 0.019, E0 - 0.003); srBx(P, FR, a[0], a[1], 0, DH - 0.019, SRD.STOP, SRD.REB);  // stop
      a = A(E0 - 0.003, E0 + 0.001); srBx(P, FR, a[0], a[1], 0, DH - 0.003, -TW, SRD.STOP);       // soffit to the room
      a = A(E0 - 0.003, E0 + 0.07); srBx(P, FR, a[0], a[1], 0, DH + 0.067, -TW - 0.078, -TW);      // room-side architrave
      a = A(E0 + 0.05, E0 + 0.17); srBx(P, CS, a[0], a[1], 0, DH + 0.167, 0, 0.018);              // casing
      a = A(E0 + 0.148, E0 + 0.17); srBx(P, CS, a[0], a[1], 0, DH + 0.167, 0.018, 0.026);         // its back band
      a = A(E0 + 0.045, E0 + 0.175); srBx(P, CS, a[0], a[1], 0, 0.17, 0, 0.032);                  // plinth block
      // the frame halves of the hinges, let into the rebate soffit
      for (const hy of srHinges()) { a = A(E0 - 0.0045, E0 - 0.003); srBx(P, SRD.HINGE, a[0], a[1], hy - 0.057, hy + 0.057, -0.034, -0.002); }
      // the closer's arm shoe under the head stop
      const sx = s * (E0 - SRD.PIN - SRD.SHOE);
      srBx(P, SRD.CLOSER, sx - 0.035, sx + 0.035, DH - 0.037, DH - 0.019, -0.1, -0.068);
    }
    // the head: the same pressing across the top, the casing over the jambs'
    srBx(P, FR, -(E0 + 0.05), E0 + 0.05, DH - 0.003, DH + 0.047, 0, 0.014);
    srBx(P, FR, -(E0 - 0.003), E0 - 0.003, DH - 0.003, DH + 0.001, SRD.REB, 0);
    srBx(P, FR, -(E0 - 0.003), E0 - 0.003, DH - 0.019, DH - 0.003, SRD.STOP, SRD.REB);
    srBx(P, FR, -(E0 - 0.003), E0 - 0.003, DH - 0.003, DH + 0.001, -TW, SRD.STOP);
    srBx(P, FR, -(E0 + 0.07), E0 + 0.07, DH - 0.003, DH + 0.067, -TW - 0.078, -TW);
    srBx(P, CS, -(E0 + 0.17), E0 + 0.17, DH + 0.047, DH + 0.167, 0, 0.018);
    srBx(P, CS, -(E0 + 0.17), E0 + 0.17, DH + 0.145, DH + 0.167, 0.018, 0.026);
    // the threshold: a bevelled aluminium saddle across the opening
    P.geo(0xb3ada0, K.gExtrude("srthresh", [[-0.5, 0], [0.5, 0], [0.4, 1], [-0.4, 1]], 1), -E0, 0, -TW / 2 + 0.02, TW + 0.1, 0.01, 2 * E0, Math.PI / 2);
  }
  // THE LEAF of a steel security door, in the door kit's frame (x from the
  // hinge pin toward the meeting edge, y up from the floor, s = z * hf toward
  // the corridor it swings into): hollow-metal faces and darker edges round a
  // wired-glass vision panel in beaded frames, the knuckles and leaves of four
  // butt hinges, on the corridor face a lever on its rose (the active leaf:
  // the key cylinder, and the astragal over the meeting edge), on the room
  // face the push bar anyone inside opens it with and the overhead closer's
  // body and arm, kick plates on both faces. o: { w (leaf width), active,
  // onMesh(mesh) }. Returns the door kit's leaf builder.
  let SR_GLASS = null;
  function srLeaf(o) {
    return function (L, H, hf) {
      const GR = CBZ.govRooms;
      if (!GR || !GR.pen || !GR.flush) return null;
      const grp = new THREE.Group();
      grp.name = "situation-room-leaf";
      const B = { group: grp }, P = GR.pen(B, 0, 0, 0, 0), K = GR._kit;
      const bx = function (hex, x0, x1, y0, y1, s0, s1) { srBx(P, hex, x0, x1, y0, y1, s0 * hf, s1 * hf); };
      const discZ = function (hex, x, y, s, r, t, seg) { P.geo(hex, K.gCyl(seg || 16, 1), x, y, s * hf, r, t, r, 0, Math.PI / 2); };
      const X0 = SRD.X0, X1 = SRD.X0 + o.w, Y0 = SRD.Y0, Y1 = SRD.DH - 0.0045, SO = SRD.OUT, SI = SRD.IN;
      const ST = SRD.STEEL, ED = SRD.EDGE;
      // the vision panel's opening, and the leaf round it (edges 2 mm darker)
      const VW = 0.24, VH = 0.66, vx0 = X0 + o.w / 2 - VW / 2, vx1 = vx0 + VW, vy0 = 1.3, vy1 = vy0 + VH;
      bx(ED, X0, X0 + 0.002, Y0, Y1, SI, SO);
      bx(ED, X1 - 0.002, X1, Y0, Y1, SI, SO);
      bx(ED, X0 + 0.002, X1 - 0.002, Y0, Y0 + 0.002, SI, SO);
      bx(ED, X0 + 0.002, X1 - 0.002, Y1 - 0.002, Y1, SI, SO);
      bx(ST, X0 + 0.002, vx0, Y0 + 0.002, Y1 - 0.002, SI, SO);
      bx(ST, vx1, X1 - 0.002, Y0 + 0.002, Y1 - 0.002, SI, SO);
      bx(ST, vx0, vx1, Y0 + 0.002, vy0, SI, SO);
      bx(ST, vx0, vx1, vy1, Y1 - 0.002, SI, SO);
      // the glazing beads, a stepped moulding round the glass on both faces
      for (const fs of [1, -1]) {
        const f0 = fs > 0 ? SO : SI, ff = function (d) { return f0 + fs * d; };
        for (const q of [[0.026, 0.006], [0.014, 0.012]]) {
          const w = q[0], t = q[1];
          bx(SRD.BEAD, vx0 - w, vx1 + w, vy0 - w, vy0, ff(0), ff(t));
          bx(SRD.BEAD, vx0 - w, vx1 + w, vy1, vy1 + w, ff(0), ff(t));
          bx(SRD.BEAD, vx0 - w, vx0, vy0, vy1, ff(0), ff(t));
          bx(SRD.BEAD, vx1, vx1 + w, vy0, vy1, ff(0), ff(t));
        }
      }
      // the wire in the glass: a 25 mm square mesh in its middle
      const sm = (SO + SI) / 2;
      for (let x = vx0 + 0.0125; x < vx1; x += 0.025) bx(0x3b3f43, x - 0.0004, x + 0.0004, vy0, vy1, sm - 0.0004, sm + 0.0004);
      for (let y = vy0 + 0.0125; y < vy1; y += 0.025) bx(0x3b3f43, vx0, vx1, y - 0.0004, y + 0.0004, sm - 0.0004, sm + 0.0004);
      // the hinges: the knuckle on the pin with its tips, the leaf's half let into its edge
      for (const hy of srHinges()) {
        P.cyl(SRD.HINGE, 0, hy - 0.057, 0, 0.0068, 0.0068, 0.114, 10);
        for (const e of [-1, 1]) P.cyl(SRD.HINGE, 0, e > 0 ? hy + 0.057 : hy - 0.063, 0, e > 0 ? 0.0035 : 0.0058, e > 0 ? 0.0058 : 0.0035, 0.006, 8);
        bx(SRD.HINGE, X0 - 0.0012, X0 + 0.0003, hy - 0.057, hy + 0.057, -0.034, -0.006);
      }
      // the corridor face: a lever on its rose (it returns to the door at its
      // end), the active leaf's key cylinder under it and its astragal
      const kx = X1 - 0.075, ky = 1.05;
      discZ(SRD.CHROME, kx, ky, SO + 0.005, 0.031, 0.01, 20);
      discZ(SRD.CHROME, kx, ky, SO + 0.024, 0.009, 0.028, 12);
      P.rod(SRD.CHROME, kx, ky, (SO + 0.04) * hf, kx - 0.125, ky, (SO + 0.04) * hf, 0.0085, 10);
      P.rod(SRD.CHROME, kx - 0.125, ky, (SO + 0.04) * hf, kx - 0.138, ky, (SO + 0.016) * hf, 0.0075, 8);
      if (o.active) {
        discZ(SRD.CHROME, kx, ky - 0.105, SO + 0.004, 0.017, 0.008, 16);
        bx(0x15171a, kx - 0.0015, kx + 0.0015, ky - 0.112, ky - 0.098, SO + 0.008, SO + 0.0085);
        bx(SRD.BEAD, X1 - 0.026, X1 + 0.021, Y0 + 0.01, Y1 - 0.004, SO, SO + 0.003);
      }
      // kick plates, brushed stainless, both faces
      bx(SRD.KICK, X0 + 0.03, X1 - 0.03, Y0 + 0.006, Y0 + 0.256, SI - 0.0012, SI);
      bx(SRD.KICK, X0 + 0.03, X1 - 0.03, Y0 + 0.006, Y0 + 0.206, SO, SO + 0.0012);
      // the room face: the push bar (end cap at the hinge, the channel, the
      // touch pad, the latch case at the meeting edge)
      const py = 1.0;
      bx(SRD.SATIN, 0.07, 0.135, py - 0.042, py + 0.042, SI - 0.068, SI);
      bx(0x6f767e, 0.135, X1 - 0.2, py - 0.034, py + 0.034, SI - 0.05, SI);
      bx(SRD.SATIN, 0.24, X1 - 0.24, py - 0.03, py + 0.03, SI - 0.074, SI - 0.05);
      bx(SRD.SATIN, X1 - 0.2, X1 - 0.025, py - 0.06, py + 0.06, SI - 0.072, SI);
      // the closer on the room face at the top, its main arm and forearm
      // folded along the leaf to the shoe under the head stop
      const cy0 = Y1 - 0.125, cy1 = Y1 - 0.06;
      bx(SRD.CLOSER, 0.12, 0.42, cy0, cy1, SI - 0.052, SI);
      for (const ex of [0.12, 0.42]) P.geo(SRD.CLOSER, K.gCyl(12, 1), ex, (cy0 + cy1) / 2, (SI - 0.026) * hf, 0.026, 0.006, 0.026, 0, 0, Math.PI / 2);
      P.cyl(0x5d646c, 0.39, cy1, (SI - 0.03) * hf, 0.009, 0.009, 0.014, 10);
      const ay = cy1 + 0.018, as = SI - 0.03;
      P.bar(0x5d646c, 0.39, ay, as * hf, 0.66, ay, as * hf, 0.016, 0.008);
      P.bar(0x5d646c, 0.66, ay, (as - 0.006) * hf, SRD.SHOE, SRD.DH - 0.04, (SRD.STOP + SRD.REB) / 2 * hf, 0.012, 0.007);
      GR.flush(null, { b: B });
      const mesh = grp.children[0] || null;
      if (mesh) { mesh.castShadow = true; mesh.name = "situation-room-leaf-steel"; }
      // the glass itself: one pane, faintly green, in the bead's rebate
      if (!SR_GLASS) SR_GLASS = new THREE.MeshLambertMaterial({ color: 0x9fb6bd, transparent: true, opacity: 0.3, depthWrite: false });
      const gl = new THREE.Mesh(new THREE.BoxGeometry(VW + 0.02, VH + 0.02, 0.0064), SR_GLASS);
      gl.position.set((vx0 + vx1) / 2, (vy0 + vy1) / 2, sm * hf);
      gl.name = "situation-room-leaf-glass";
      grp.add(gl);
      if (o.onMesh) o.onMesh(mesh, gl);
      return grp;
    };
  }

  /* ---- THE PAPERS. What a Situation Room table has at every place: a
     legal pad (a card back, the sheets as layers with their edges, the
     binding strip over the top), a pen (barrel, cap and clip), a microphone
     on a gooseneck; at some places a briefing folder (two covers, the sheets
     between, the fold, the tab, a red-banded cover sheet), at some a ring
     binder (boards, rounded spine, the page block, the label). Each piece is
     drawn in its own little frame turned psi in the pen's frame; (a, y, f)
     its centre on the top it lies on. */
  function srPiece(P, a, y, f, psi) {
    const c = Math.cos(psi), s = Math.sin(psi);
    // a box of the piece, by its extents along its own u (across) and v (along)
    return {
      box: function (hex, u0, u1, y0, y1, v0, v1) {
        const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
        P.box(hex, a + cu * c + cv * s, y + y0, f - cu * s + cv * c, Math.abs(u1 - u0), y1 - y0, Math.abs(v1 - v0), psi);
      },
      at: function (u, v) { return [a + u * c + v * s, f - u * s + v * c]; },
    };
  }
  // the sheets of a stack: n layers of `th` each, alternately paper and the
  // shadow line between sheets, each a hair in from the one under it
  function srSheets(Q, u0, u1, v0, v1, y0, n, th, tone) {
    const t2 = tone === 1 ? 0xf2e6a6 : 0xf1eee4, sh = tone === 1 ? 0xd8c98a : 0xd7d2c3;
    for (let i = 0; i < n; i++) {
      const d = (i % 3) * 0.0006;
      Q.box(i % 2 ? sh : t2, u0 + d, u1 - d * 0.5, y0 + i * th, y0 + (i + 1) * th, v0 + d * 0.7, v1 - d);
    }
    return y0 + n * th;
  }
  function srPad(P, a, y, f, psi, tone) {
    const Q = srPiece(P, a, y, f, psi), W = 0.216, Lg = 0.3;
    Q.box(0x8b8577, -W / 2 - 0.002, W / 2 + 0.002, 0, 0.0016, -Lg / 2 - 0.002, Lg / 2 + 0.002);      // the card back
    const top = srSheets(Q, -W / 2, W / 2, -Lg / 2, Lg / 2, 0.0016, 5, 0.00126, tone);
    // (the piece's +v is toward the writer: the binding is at the far end)
    Q.box(tone === 1 ? 0x7a1f24 : 0x1c2433, -W / 2 - 0.001, W / 2 + 0.001, 0.0006, top + 0.0012, -Lg / 2 - 0.003, -Lg / 2 + 0.026);   // the binding strip
    // the top sheet's ruled margin, a hair proud of it
    Q.box(tone === 1 ? 0xc9564f : 0x9db4cc, -W / 2 + 0.031, -W / 2 + 0.0322, top, top + 0.0002, -Lg / 2 + 0.03, Lg / 2 - 0.004);
    return top;
  }
  function srPen(P, a, y, f, psi, hex) {
    const Q = srPiece(P, a, y, f, psi), r = 0.0046;
    let p0 = Q.at(0, -0.07), p1 = Q.at(0, 0.05);
    P.rod(hex, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r, 8);                         // the barrel
    p0 = Q.at(0, 0.05); p1 = Q.at(0, 0.074);
    P.rod(0xb9a36a, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r * 0.86, 8);              // the metal end
    p0 = Q.at(0, -0.07); p1 = Q.at(0, -0.082);
    P.rod(0x8f949a, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r * 0.55, 6);              // the tip
    p0 = Q.at(0, -0.035); p1 = Q.at(0, 0.03);
    P.bar(0xc9ced4, p0[0], y + 2 * r + 0.0006, p0[1], p1[0], y + 2 * r + 0.0006, p1[1], 0.0026, 0.0012);   // the clip
  }
  function srFolder(P, a, y, f, psi, cover, banded) {
    const Q = srPiece(P, a, y, f, psi), W = 0.235, Lg = 0.305, t = 0.0006;
    Q.box(cover, -W / 2, W / 2, 0, t, -Lg / 2, Lg / 2);                                    // the back cover
    Q.box(cover, -0.06, 0.03, 0, t, -Lg / 2 - 0.012, -Lg / 2);                             // its tab, on the far edge
    const top = srSheets(Q, -W / 2 + 0.004, W / 2 - 0.005, -Lg / 2 + 0.004, Lg / 2 - 0.006, t, 6, 0.0008, 0);
    Q.box(cover, -W / 2 + 0.0015, W / 2, top, top + t, -Lg / 2, Lg / 2 - 0.003);          // the front cover
    // the fold down the left: the covers meet round the sheets
    const p0 = Q.at(-W / 2, -Lg / 2), p1 = Q.at(-W / 2, Lg / 2 - 0.003), r = (top + t) / 2;
    P.rod(cover, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r, 8);
    if (banded) {
      // a classified cover sheet: white, a red band top and bottom
      const ty = top + t;
      Q.box(0xf4f1e8, -W / 2 + 0.012, W / 2 - 0.012, ty, ty + 0.0003, -Lg / 2 + 0.014, Lg / 2 - 0.02);
      for (const e of [-1, 1]) Q.box(0xb3262b, -W / 2 + 0.012, W / 2 - 0.012, ty + 0.0003, ty + 0.0005, e < 0 ? -Lg / 2 + 0.014 : Lg / 2 - 0.042, e < 0 ? -Lg / 2 + 0.036 : Lg / 2 - 0.02);
    }
    return top + t;
  }
  function srBinder(P, a, y, f, psi, cover, th) {
    const Q = srPiece(P, a, y, f, psi), W = 0.29, Lg = 0.31, t = 0.003, r = th / 2;
    Q.box(cover, -W / 2 + r, W / 2, 0, t, -Lg / 2, Lg / 2);                                 // back board
    Q.box(cover, -W / 2 + r, W / 2, th - t, th, -Lg / 2, Lg / 2);                           // front board
    // the rounded spine along -u, the rings' backing plate inside it
    const p0 = Q.at(-W / 2 + r, -Lg / 2), p1 = Q.at(-W / 2 + r, Lg / 2);
    P.rod(cover, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r, 12);
    // the page block between the boards, set in from the open edges
    srSheets(Q, -W / 2 + r + 0.022, W / 2 - 0.006, -Lg / 2 + 0.006, Lg / 2 - 0.006, t, Math.max(2, Math.round((th - 2 * t) / 0.003)), (th - 2 * t) / Math.max(2, Math.round((th - 2 * t) / 0.003)), 0);
    // the label in its window on the spine
    Q.box(0xeeeae0, -W / 2 - 0.0008, -W / 2 + 0.001, r - th * 0.27, r + th * 0.27, -0.06, 0.06);
    return th;
  }
  // a conference microphone: a weighted base with its talk key and lamp, a
  // gooseneck rising and curving to the speaker, the head with its grille
  function srMic(P, L, a, y, f, psi) {
    const Q = srPiece(P, a, y, f, psi);
    Q.box(0x1b1e22, -0.045, 0.045, 0, 0.026, -0.065, 0.065);
    Q.box(0x2a2e34, -0.03, 0.03, 0.026, 0.03, 0.015, 0.05);
    let q = Q.at(0.037, 0.05); L.add(P, q[0], y + 0.0262, q[1], psi, Math.PI / 2, 0.007, 0.005, "ledR");   // its lamp
    let px = Q.at(0, -0.035), prev = [px[0], y + 0.026, px[1]];
    const pts = [[0, -0.038, 0.17], [0, -0.01, 0.3], [0, 0.07, 0.365]];
    for (const p of pts) { const w = Q.at(p[0], p[1]); const nxt = [w[0], y + p[2], w[1]]; P.rod(0x2a2e34, prev[0], prev[1], prev[2], nxt[0], nxt[1], nxt[2], 0.0055, 6); prev = nxt; }
    const w = Q.at(0, 0.15); P.rod(0x15171a, prev[0], prev[1], prev[2], w[0], y + 0.372, w[1], 0.012, 10);
    const w2 = Q.at(0, 0.158); P.rod(0x3a3f46, w[0], y + 0.372, w[1], w2[0], y + 0.373, w2[1], 0.0125, 10);
  }
  // THE PRESIDENT'S FOLDER: a navy leather padfolio with a tooled gilt line
  // round the cover and the seal on it (a gilt ring and field, thirteen
  // stars, the shield and its chief), the sheets showing at its open edges
  function srPresFolder(P, a, y, f, psi) {
    const Q = srPiece(P, a, y, f, psi), W = 0.25, Lg = 0.33, t = 0.0022, NV = 0x1d2a44, GI = 0xc9a45a, K = CBZ.govRooms._kit;
    Q.box(NV, -W / 2 + 0.006, W / 2, 0, t, -Lg / 2, Lg / 2);
    const top = srSheets(Q, -W / 2 + 0.008, W / 2 - 0.004, -Lg / 2 + 0.004, Lg / 2 - 0.004, t, 5, 0.0011, 0);
    Q.box(NV, -W / 2 + 0.006, W / 2, top, top + t, -Lg / 2, Lg / 2);
    const p0 = Q.at(-W / 2 + 0.006, -Lg / 2), p1 = Q.at(-W / 2 + 0.006, Lg / 2), r = (top + t) / 2;
    P.rod(NV, p0[0], y + r, p0[1], p1[0], y + r, p1[1], r, 10);
    const ty = top + t, gl = 0.0003;
    for (const e of [-1, 1]) {
      Q.box(GI, -W / 2 + 0.02, W / 2 - 0.014, ty, ty + gl, e * (Lg / 2 - 0.016) - 0.001, e * (Lg / 2 - 0.016) + 0.001);
      Q.box(GI, e < 0 ? -W / 2 + 0.02 : W / 2 - 0.016, e < 0 ? -W / 2 + 0.022 : W / 2 - 0.014, ty, ty + gl, -Lg / 2 + 0.015, Lg / 2 - 0.015);
    }
    // the seal, struck in gilt on the cover's centre (sy: over the table, ty is over the folder's own base)
    const c = Q.at(0.003, 0.0), sy = y + ty;
    P.cyl(GI, c[0], sy, c[1], 0.046, 0.046, 0.0006, 28);
    P.cyl(0x22325a, c[0], sy + 0.0006, c[1], 0.0415, 0.0415, 0.0004, 28);
    P.cyl(GI, c[0], sy + 0.001, c[1], 0.028, 0.028, 0.0003, 24);
    P.cyl(0x22325a, c[0], sy + 0.0013, c[1], 0.026, 0.026, 0.0003, 24);
    const star = K.gExtrude("star5", (function () { const o = []; for (let i = 0; i < 10; i++) { const an = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.4 : 1; o.push([Math.cos(an) * rr, Math.sin(an) * rr]); } return o; })(), 0.012);
    for (let i = 0; i < 13; i++) {
      const an = i * 2 * Math.PI / 13, sp = Q.at(0.003 + Math.cos(an) * 0.0345, Math.sin(an) * 0.0345);
      P.geo(GI, star, sp[0], sy + 0.0006, sp[1], 0.0034, 0.0034, 0.04, psi + an, -Math.PI / 2);
    }
    const sh = K.gExtrude("shield", [[-0.5, 0.5], [0.5, 0.5], [0.5, 0.0], [0.3, -0.42], [0, -0.62], [-0.3, -0.42], [-0.5, 0.0]], 0.02);
    // (its top away from the President, who reads it from the head)
    P.geo(0xe8e2d4, sh, c[0], sy + 0.0016, c[1], 0.03, 0.03, 0.03, psi, -Math.PI / 2);
    const ch = Q.at(0.003, -0.0125);
    P.box(0x2c3c63, ch[0], sy + 0.0022, ch[1], 0.03, 0.0003, 0.005, psi);
    for (let i = -2; i <= 2; i += 2) { const pl = Q.at(0.003 + i * 0.0045, 0.0045); P.box(0x8a2c2e, pl[0], sy + 0.0022, pl[1], 0.0034, 0.0003, 0.011, psi); }
    return ty;
  }
  // Every wall of this room is solid except the one double doorway. The
  // monitor meshes live outside the mansion's ordinary interior hierarchy.
  // Test the entire opening, including the glass, before the renderer asks
  // for the live maps. Keep the physical room and its simulation intact.
  function screenView() {
    const o = ROOM.displays, d = ROOM.screenDoor, p = CBZ.camera?.position;
    if (!o || !d || !p || !o.visible || CBZ.deviceClass !== "phone") return;
    const dx = p.x - d.x, dz = p.z - d.z, b = d.building;
    if (dx * dx + dz * dz < 35 * 35 || !b || b.demolished || b.collapsed || b._collapsed || b._holed) return;
    if (CBZ.cityBreaches) for (const hit of CBZ.cityBreaches) {
      if (hit && (hit.b === b || hit.building === b ||
          (Math.abs(hit.x - b.ox) < b.w * 0.5 + 2 && Math.abs(hit.z - b.oz) < b.d * 0.5 + 2))) return;
    }
    // A sightline must cross BOTH faces of the jamb. Even when the
    // camera is in front of the door, a grazing ray through the nearest
    // edge may run outside the far edge before it clears the plaster.
    const axial = (d.onX ? dx : dz) * d.side, lateral = Math.abs(d.onX ? dz : dx);
    const half = d.width * 0.5 + 0.05;
    if (axial >= -1 && (lateral - half) * d.depth <= 2 * half * Math.max(1, axial)) return;
    o.visible = false;
    ROOM.screenHidden = true;
  }
  if (CBZ.onAlways) {
    CBZ.onAlways(-99, function () {
      if (ROOM.screenHidden && ROOM.displays) ROOM.displays.visible = true;
      ROOM.screenHidden = false;
    });
    CBZ.onAlways(999.82, screenView);
    (CBZ.eyeHides || (CBZ.eyeHides = [])).push(function (list) {
      if (ROOM.screenHidden && ROOM.displays) list.push(ROOM.displays);
    });
  }
  function buildRoom() {
    if (!CFG.PRESIDENCY_SITROOM || !window.THREE) return false;
    const site = mansionSite();
    if (!site) return false;
    // a compound streamed but not built yet (govcomplex.js site.job): its rooms are not there to fit
    if (site.job && !site.built) return false;
    if (ROOM.builtFor === CBZ.govComplexes && ROOM.group) return true;
    teardownRoom();
    const A = CBZ.city && CBZ.city.arena;
    const root = (A && A.root) || CBZ.scene;
    if (!root || !CBZ.colliders) return false;
    const mb = site.lot && site.lot.building;
    const PL = mb && mb._sitRoom;
    const SR = site.layout && site.layout.sitRoom;
    const LY = site.layout || {};
    const x0 = PL ? PL.minX : SR ? SR.minX : site.cx + 12.5;
    const x1 = PL ? PL.maxX : SR ? SR.maxX : site.cx + 25.5;
    const z0 = PL ? PL.minZ : SR ? SR.minZ : site.cz - 47.5;
    const z1 = PL ? PL.maxZ : SR ? SR.maxZ : site.cz - 34.5;
    const Y = PL ? PL.y : (LY.floorTops ? LY.floorTops[0] : 0.14);
    const CEILW = PL ? PL.ceil : (LY.floorTops && LY.floorTops[1] != null ? LY.floorTops[1] - 0.2 : Y + 3.0);
    const H = CEILW;                                  // walls stand on the floor top and meet the ceiling
    ROOM.rect = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    ROOM.floorY = Y;
    const grp = new THREE.Group();
    grp.name = "situation-room";
    root.add(grp); ROOM.group = grp;
    const T = 0.24, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // the door: in the wall that faces out along (nx, nz); fallback the west wall
    const dn = (PL && PL.door) ? PL.door : { x: x0, z: cz, nx: -1, nz: 0 };
    const doorOnX = Math.abs(dn.nx) > 0.5;           // the door wall runs along z
    const dSide = doorOnX ? (dn.nx > 0 ? x1 : x0) : (dn.nz > 0 ? z1 : z0);
    const dC = doorOnX ? Math.max(z0 + 2, Math.min(z1 - 2, dn.z)) : Math.max(x0 + 2, Math.min(x1 - 2, dn.x));
    const outS = doorOnX ? Math.sign(dn.nx) : Math.sign(dn.nz);
    const GAP = 2 * SRD.E0, DH = SRD.DH;              // the opening the pair of doors hangs in (SRD)
    const displays = ROOM.displays = new THREE.Group();
    displays.name = "situation-room-displays";
    displays.userData.mover = true;
    grp.add(displays);
    ROOM.screenDoor = { x: doorOnX ? dSide : dC, z: doorOnX ? dC : dSide,
      width: GAP, depth: T, side: outS, onX: doorOnX, building: mb };
    // ---- walls (real colliders), each one a leaf of plaster to the ceiling
    const wallBox = function (onX, at, a, b, y0, y1) {
      if (b - a < 0.02) return;
      const inset = onX ? (at === x0 ? T / 2 : -T / 2) : (at === z0 ? T / 2 : -T / 2);
      if (onX) { addBox(grp, at + inset, (y0 + y1) / 2, (a + b) / 2, T, y1 - y0, b - a, 0x3a4250); addCol(at + inset, (a + b) / 2, T, b - a, y0, y1); }
      else { addBox(grp, (a + b) / 2, (y0 + y1) / 2, at + inset, b - a, y1 - y0, T, 0x3a4250); addCol((a + b) / 2, at + inset, b - a, T, y0, y1); }
    };
    for (const side of [["x", x0], ["x", x1], ["z", z0], ["z", z1]]) {
      const onX = side[0] === "x", at = side[1];
      const lo = onX ? z0 : x0, hi = onX ? z1 : x1;
      if (onX === doorOnX && at === dSide) {
        wallBox(onX, at, lo, dC - GAP / 2, Y, H);
        wallBox(onX, at, dC + GAP / 2, hi, Y, H);
        wallBox(onX, at, dC - GAP / 2, dC + GAP / 2, Y + DH, H);
      } else wallBox(onX, at, lo, hi, Y, H);
    }
    // inner faces
    const fx0 = x0 + T, fx1 = x1 - T, fz0 = z0 + T, fz1 = z1 - T;
    // THE FINISH (interior_programs.js THE FINISH OF A HOUSE OF STATE): the
    // walnut is veneer, the band is fabric, the carpet is carpet, the ceiling
    // is acoustic tile, laid by the Mansion's fit-out with the light baked in
    // when you come down the Cross Hall. The flat boxes stay as the room's
    // body (and what a not-yet-fitted floor shows).
    const FS = (CBZ.stateFinish && mb) ? CBZ.stateFinish(mb, "sitroom") : null;
    const fox = mb && mb.ox != null ? mb.ox : 0, foz = mb && mb.oz != null ? mb.oz : 0;
    const fin = function (kind, x, y, z, w, h, d, tint, mask) { if (FS) FS.box(kind, x - fox, y, z - foz, w, h, d, tint, mask); };
    const FINOF = {};
    FINOF[PANEL] = ["veneer", 0x7d5236]; FINOF[STILE] = ["veneer", 0x5e3c26]; FINOF[NAVY] = ["fabric", 0x3d5a80]; FINOF[BRASS] = ["flat", 0xc9a45a];
    // ---- floor and ceiling
    const cpt = addBox(grp, cx, Y + 0.0115, cz, fx1 - fx0, 0.013, fz1 - fz0, CARPET);            // carpet: 0.005..0.018 over the floor top
    const clg = addBox(grp, cx, H - 0.02, cz, fx1 - fx0, 0.04, fz1 - fz0, 0x2a2f37);              // acoustic ceiling, under the slab
    // the finish IS the carpet and the ceiling (the flat ones lay 1-2 mm behind them)
    if (FS) { cpt.visible = false; clg.visible = false; }
    fin("carpet", cx, Y + 0.01875, cz, fx1 - fx0, 0.0025, fz1 - fz0, 0x5d7aa8, 4);          // its face only
    fin("ceiling", cx, H - 0.0415, cz, fx1 - fx0, 0.003, fz1 - fz0, 0x8e949c, 8);
    // ---- walnut panelling to 2.8 m, a navy acoustic band over it, stiles on a
    // 1.2 m rhythm, a skirting and a cornice: on every inner face, round the door
    const faces = [
      { onX: true, at: fx0, s: 1, lo: fz0, hi: fz1 }, { onX: true, at: fx1, s: -1, lo: fz0, hi: fz1 },
      { onX: false, at: fz0, s: 1, lo: fx0, hi: fx1 }, { onX: false, at: fz1, s: -1, lo: fx0, hi: fx1 },
    ];
    // A RUN: the eager box is what an unfitted floor shows; where the finish
    // lays the real material it is the ONLY drawn copy (the finish used to be
    // a 3 mm-proud skin over the flat box: two faces a hair apart, fighting
    // for depth). A run in front of the panelling (skirting, rail, the brass
    // datum) stops `ret` short of each end, so its end grain never lies in the
    // panel's end face. The back, against the plaster, is never drawn.
    const run = function (f, a, b, y0, y1, proud, col, ret) {
      if (b - a < 0.05) return;
      // AT A CORNER the runs butt: a run on a z-facing wall stops at the face
      // of the same run on the x-facing wall across its end (they lapped in
      // the corner, two tops of one rail in one plane)
      if (!f.onX) { if (Math.abs(a - f.lo) < 1e-6) a += proud; if (Math.abs(b - f.hi) < 1e-6) b -= proud; }
      const r = ret || 0;
      a += r; b -= r;
      const n = f.at + f.s * proud / 2;
      const m = f.onX ? addBox(grp, n, (y0 + y1) / 2, (a + b) / 2, proud, y1 - y0, b - a, col)
        : addBox(grp, (a + b) / 2, (y0 + y1) / 2, n, b - a, y1 - y0, proud, col);
      const k = FINOF[col];
      if (!k || !FS) return;
      if (m) m.visible = false;
      const back = f.onX ? (f.s > 0 ? 2 : 1) : (f.s > 0 ? 32 : 16);
      const msk = 63 & ~back & (y0 <= Y + 0.03 ? ~8 : 63);       // nor its underside on the floor
      if (f.onX) fin(k[0], n, (y0 + y1) / 2, (a + b) / 2, proud, y1 - y0, b - a, k[1], msk);
      else fin(k[0], (a + b) / 2, (y0 + y1) / 2, n, b - a, y1 - y0, proud, k[1], msk);
    };
    // ROUND THE DOOR the panelling, its stiles, the skirting and the rail stop
    // under the frame's architrave either side; over the head the panel, the
    // navy band and the brass datum carry straight across the wall
    const AR = GAP / 2 + 0.07;                       // the architrave's outer edge
    for (const f of faces) {
      const isDoor = f.onX === doorOnX && Math.abs((f.onX ? (f.s > 0 ? x0 : x1) : (f.s > 0 ? z0 : z1)) - dSide) < 0.01;
      const spans = isDoor ? [[f.lo, dC - AR + 0.01], [dC + AR - 0.01, f.hi]] : [[f.lo, f.hi]];
      for (const sp of spans) {
        run(f, sp[0], sp[1], Y, Y + 2.8, 0.04, PANEL);
        run(f, sp[0], sp[1], Y, Y + 0.16, 0.06, STILE, 0.008);                       // skirting
        run(f, sp[0], sp[1], Y + 0.9, Y + 0.95, 0.06, STILE, 0.008);                 // rail
        for (let a = sp[0] + 0.6; a < sp[1] - 0.3; a += 1.2) run(f, a - 0.04, a + 0.04, Y + 0.95, Y + 2.76, 0.06, STILE);
      }
      if (isDoor) run(f, dC - AR + 0.01, dC + AR - 0.01, Y + DH + 0.06, Y + 2.8, 0.04, PANEL);   // over the head
      run(f, f.lo, f.hi, Y + 2.8, H - 0.04, 0.03, NAVY);                             // acoustic band
      run(f, f.lo, f.hi, Y + 2.76, Y + 2.86, 0.07, BRASS, 0.008);                    // brass datum
    }
    // ---- THE DOORS (SRD, srDoorFrame and srLeaf above; the frame is drawn
    // with the fittings below): a pair of steel leaves on the city's ONE
    // interior door system (interior_programs.js CBZ.cityUnitDoors), each
    // bringing its own leaf, so what you see shut is what swings. E opens them
    // for the sitting head of state, and from the INSIDE for anyone (the push
    // bars: losing the seat at the table never traps you); one E opens both,
    // they swing out into the corridor, their colliders leave while they
    // stand open, and nobody kicks them in.
    // dW(a, f): a along the wall from the door's centre, f out of its corridor face
    const dW = function (a, f) { return doorOnX ? { x: dSide + outS * f, z: dC + a } : { x: dC + a, z: dSide + outS * f }; };
    const doorFree = function () {
      const P = CBZ.player;
      return doorOpensFor() || !!(P && P.pos && inRoom(P.pos.x, P.pos.z));
    };
    ROOM.doorRecs = []; ROOM.doorCols = [];
    for (const hs of [-1, 1]) {
      // its half of the doorway, the wall's whole thickness, is its collider
      const p0 = dW(hs < 0 ? -SRD.E0 : 0, -T), p1 = dW(hs < 0 ? 0 : SRD.E0, 0.02);
      const col = { minX: Math.min(p0.x, p1.x), maxX: Math.max(p0.x, p1.x), minZ: Math.min(p0.z, p1.z), maxZ: Math.max(p0.z, p1.z),
        y0: Y, y1: Y + DH, ref: null, door: true };
      CBZ.colliders.push(col); ROOM.doorCols.push(col);
      // the record sits on its hinge line (the pin's half-width in from its jamb)
      const wPin = SRD.E0 - SRD.PIN, c = dW(hs * wPin / 2, 0);
      const rec = (CBZ.cityUnitDoors && CBZ.cityUnitDoors.add) ? CBZ.cityUnitDoors.add({
        id: hs < 0 ? "state:sitroom" : "state:sitroom:b", label: "the Situation Room",
        x: c.x, z: c.z, floorY: Y, top: H, col: col, root: grp,
        runX: !doorOnX, w: wPin, h: DH, hex: SRD.STEEL, hinge: hs, side: outS,   // swings out, into the corridor
        noForce: true, free: doorFree,
        leaf: srLeaf({ w: SRD.E0 - 0.013, active: hs > 0, onMesh: function (m) { col.ref = m || null; if (CBZ.colliderRefSay) CBZ.colliderRefSay(m); } }),
      }) : null;
      if (rec) ROOM.doorRecs.push(rec);
    }
    if (ROOM.doorRecs.length === 2) { ROOM.doorRecs[0].pair = ROOM.doorRecs[1]; ROOM.doorRecs[1].pair = ROOM.doorRecs[0]; }
    ROOM.doorRec = ROOM.doorRecs[0] || null;
    ROOM.doorCol = ROOM.doorCols[0];
    ROOM.door = (ROOM.doorRec && ROOM.doorRec.pivot) || grp;
    ROOM.doorPt = doorOnX ? { x: dSide + outS * 1.2, z: dC } : { x: dC, z: dSide + outS * 1.2 };
    // (the frame and the clearance reader are with the fittings below)
    ROOM.stateSymbols = 0;

    // ---- the table: its long axis away from the door, the video wall at the far end
    // (the "far" wall is the one opposite the door)
    const alongX = !doorOnX ? false : true;         // door on an x wall → the table runs along x
    const far = -outS;                               // from the door, into the room
    const len = Math.min(8.4, (alongX ? fx1 - fx0 : fz1 - fz0) - 5.2);
    const tcx = alongX ? cx + far * 0.2 : cx, tcz = alongX ? cz : cz + far * 0.2;
    ROOM.board = canvasTexLive(2048, 512);           // 4:1, exactly the screen's aspect
    ROOM.pads = [];
    let tableRec = null;
    // the kit's colliders ride its draw call ({solid, y0, y1, noStep}: a
    // chair is a seat and a back, both blockers, neither a stair); addCol ledgers them on ROOM.cols so
    // they leave with the room
    const kitBox = function (x, y, z, w, h, d, color, o) {
      if (o && o.solid) {
        const c = addCol(x, z, w, d, o.y0 != null ? o.y0 : y - h / 2, o.y1 != null ? o.y1 : y + h / 2);
        if (o.noStep) c.noStep = true;   // furniture: a blocker, never a stair
      }
      return addBox(grp, x, y, z, w, h, d, color);
    };
    // the room's chairs are LOOSE (furniture.js makeLoose): shoved, knocked
    // over, their colliders on ROOM.cols so they leave with the room
    const kitLoose = { parent: grp, ledger: ROOM.cols, owner: "sitroom", mode: "city" };
    if (CBZ.furnish && CBZ.furnish.table) {
      try {
        tableRec = CBZ.furnish.table(tcx, Y, tcz, alongX ? 0 : Math.PI / 2, {
          box: kitBox, ox: 0, oz: 0, oy: 0, len: len, deep: 1.7, seats: 14, tone: "exec", loose: kitLoose,
        });
      } catch (e) { tableRec = null; }
    }
    if (!tableRec) {
      addBox(grp, tcx, Y + 0.37, tcz, alongX ? len : 1.7, 0.74, alongX ? 1.7 : len, 0x243244);
      addCol(tcx, tcz, alongX ? len : 1.7, alongX ? 1.7 : len, Y, Y + 0.76);
    }
    ROOM.seats = tableRec && tableRec.seats ? tableRec.seats.length : 0;
    // the President's chair at the head, facing the door and the table
    const headX = alongX ? tcx + far * (len / 2 + 0.7) : tcx, headZ = alongX ? tcz : tcz + far * (len / 2 + 0.7);
    if (CBZ.furnish && CBZ.furnish.armchair) {
      try {
        const hr = CBZ.furnish.armchair(headX, Y, headZ, alongX ? Math.atan2(-far, 0) : Math.atan2(0, -far), { box: kitBox, ox: 0, oz: 0, oy: 0, tone: "exec" });
        ROOM.seats += hr && hr.seats ? hr.seats.length : 0;
      } catch (e) {}
    }
    // the table's papers, its phones and its war map are drawn with the
    // fittings below: a table people work at
    const along = function (a, b) { return alongX ? { x: tcx + a, z: tcz + b } : { x: tcx + b, z: tcz + a }; };
    // THE WAR IS ORDERED FROM THESE (city/warroom.js; wireZones below): the
    // red phone on the left is the line to the army (War / Peace), the one on
    // the right is the nuclear line (dead unless the country has warheads),
    // and the war map at the head of the table is where a strike is aimed: its
    // centre is 2 m in from the head's end, clear of the phones and the places
    ROOM.redPhones = [along(-len * 0.42, -0.5), along(len * 0.42, -0.5)];
    ROOM.mapPt = along(far * (len / 2 - 2.0), 0);
    // the table's frame, for anyone staging people round it (city/coup.js):
    // spot(a, b) = a metres along the table toward its head, b across it
    ROOM.table = { x: tcx, z: tcz, len: len, alongX: alongX, far: far,
      head: { x: headX, z: headZ },
      spot: function (a, b) { return along(far * a, b); } };

    // ---- THE VIDEO WALL at the far end: the country's live board (this face
    // is ROOM.board's picture; its frame is with the fittings)
    const wallF = alongX ? (far > 0 ? fx1 : fx0) : (far > 0 ? fz1 : fz0);
    const inw = -far;                                // from the far wall back into the room
    const span = alongX ? fz1 - fz0 : fx1 - fx0;
    const bw = Math.min(6.4, span - 5.0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw / 4), new THREE.MeshBasicMaterial({ map: ROOM.board.tex }));
    const fn = wallF + inw * 0.16;
    if (alongX) { face.position.set(fn, Y + 1.85, cz); face.rotation.y = inw > 0 ? Math.PI / 2 : -Math.PI / 2; }
    else { face.position.set(cx, Y + 1.85, fn); face.rotation.y = inw > 0 ? 0 : Math.PI; }
    displays.add(face);

    // ---- THE FITTINGS (THE ROOM'S FITTINGS, above buildRoom). Each face they
    // stand on gets a frame: at (x, z) on the face, looking into the room
    // along (nx, nz); a runs along the face, f out of it. What stands on the
    // floor is solid (solidRect: an a/f rectangle of a frame, floor to y1).
    const GR = CBZ.govRooms, KIT = { group: grp }, LIT = srLitList();
    const draw = !!(GR && GR.pen && GR.flush && GR.seal && GR._kit);
    const frameAt = function (x, z, nx, nz) {
      const yaw = Math.atan2(nx, nz), s = Math.sin(yaw), c = Math.cos(yaw);
      return { yaw: yaw, wx: function (a, f) { return x + a * c + f * s; }, wz: function (a, f) { return z - a * s + f * c; },
        pen: function () { return GR.pen(KIT, x, Y, z, yaw); } };
    };
    const solidRect = function (Fr, a0, a1, f0, f1, y1) {
      const xa = Fr.wx(a0, f0), xb = Fr.wx(a1, f1), za = Fr.wz(a0, f0), zb = Fr.wz(a1, f1);
      const c = addCol((xa + xb) / 2, (za + zb) / 2, Math.abs(xb - xa), Math.abs(zb - za), Y, Y + y1);
      c.noStep = true; c.noBreach = true;           // furniture: a blocker, never a stair or a wall to blow open
      return c;
    };
    // the far wall: the board's frame (a 15 cm bezel 4 mm proud of its face),
    // a screen either side, a pair of world clocks over each, the seal over the
    // board on the acoustic band (clear of the brass datum under it)
    const farF = alongX ? frameAt(wallF, cz, inw, 0) : frameAt(cx, wallF, 0, inw);
    if (draw) {
      const P = farF.pen();
      srDisplay(P, LIT, 0, 1.85, bw + 0.3, 1.9, 0.04, 0.118, 0.15, null);
      for (const e of [-1, 1]) {
        const lat = e * (bw / 2 + 1.25);
        srDisplay(P, LIT, lat, 1.85, 1.9, 1.15, 0.07, 0.045, 0.028, null);
        // Same tuned sets as the rest of the city. The TV scheduler shares
        // their pictures and sleeps both when nobody is in the room.
        const glass = CBZ.tv?.screen?.(1.844, 1.094, { ch:e < 0 ? "news" : "eagle" });
        if (glass) {
          glass.position.set(farF.wx(lat, 0.117), Y + 1.85, farF.wz(lat, 0.117));
          glass.rotation.y = farF.yaw;
          displays.add(glass);
        }
        for (const k of [-0.5, 0.5]) { srClock(P, lat + k, 3.12, 0.03); if (CBZ.clock && CBZ.clock.hang) CBZ.clock.hang({ x: farF.wx(lat + k, 0.03), y: Y + 3.12, z: farF.wz(lat + k, 0.03), yaw: farF.yaw, r: 0.174, d1: 0.026, d2: 0.029, lh: 0.085, lm: 0.135, wh: 0.011, wm: 0.007, th: 0.002 }); }
      }
      GR.seal(null, { p: function () { return { x: farF.wx(0, 0.03), z: farF.wz(0, 0.03) }; }, y: Y, h: { b: KIT } }, 0, 0, 3.35, 0.42, null, farF.yaw);
      ROOM.stateSymbols++;
    }
    // the nation's flag (on the left as you face the board) and the head of
    // state's standard, on their staffs in the two corners, falling toward it
    if (CBZ.flags && CBZ.flags.staff) {
      const nat = CBZ.flags.home ? CBZ.flags.home() : "republic";
      const ax = Math.cos(farF.yaw), az = -Math.sin(farF.yaw);
      for (const e of [-1, 1]) {
        const lat = e * (span / 2 - 0.55);
        try { CBZ.flags.staff(grp, { x: farF.wx(lat, 0.5), y: Y, z: farF.wz(lat, 0.5), flyX: -e * ax, flyZ: -e * az, id: e < 0 ? nat : "standard:" + nat }); } catch (err) {}
        solidRect(farF, lat - 0.19, lat + 0.19, 0.31, 0.69, 2.45);
        ROOM.stateSymbols++;
      }
    }

    // ---- THE WATCH FLOOR along one long wall: a console run of three
    // positions, each with its own task chair (loose, like the table's)
    const watchF = alongX ? frameAt(tcx, fz0, 0, 1) : frameAt(fx0, tcz, 1, 0);
    if (draw) srWatchFloor(watchF.pen(), LIT, 3, 1.8, ["map", "log", "map", "data", "vtc", "map"]);
    solidRect(watchF, -2.7, 2.7, 0.07, 0.915, 0.76);
    let stationSeats = 0;
    for (let i = 0; i < 3 && CBZ.furnish && CBZ.furnish.taskChair; i++) {
      const c = (i - 1) * 1.8;
      try {
        const cr = CBZ.furnish.taskChair(watchF.wx(c, 1.35), Y, watchF.wz(c, 1.35), watchF.yaw + Math.PI,
          { box: kitBox, ox: 0, oz: 0, oy: 0, tone: "exec", loose: kitLoose });
        stationSeats += cr && cr.seats ? cr.seats.length : 0;
      } catch (e) {}
    }
    ROOM.seats += stationSeats;
    // ---- THE OTHER LONG WALL: the credenza under three screens, a conference
    // camera on the middle one
    const credF = alongX ? frameAt(tcx, fz1, 0, -1) : frameAt(fx1, tcz, -1, 0);
    if (draw) {
      const P = credF.pen();
      srCredenza(P, LIT, 6.6);
      for (let i = 0; i < 3; i++) srDisplay(P, LIT, (i - 1) * 2.3, 1.95, 1.9, 1.1, 0.075, 0.05, 0.028, ["vtc", "map", "data"][i]);
      P.box(0x111316, 0, 2.5, 0.135, 0.28, 0.065, 0.09);
      P.rod(0x07080a, 0, 2.5325, 0.18, 0, 2.5325, 0.195, 0.024, 16);
    }
    solidRect(credF, -3.315, 3.315, 0.055, 0.59, 0.74);
    // ---- THE DOORS' FRAME AND THE CLEARANCE READER, in the corridor on the
    // latch side; the two red phones, each facing the seats on its side of the table
    const doorFrameF = doorOnX ? frameAt(dSide, dC, outS, 0) : frameAt(dC, dSide, 0, outS);
    const doorF = doorOnX ? frameAt(dSide, dC + GAP / 2 + 0.55, outS, 0) : frameAt(dC + GAP / 2 + 0.55, dSide, 0, outS);
    if (draw) {
      srDoorFrame(doorFrameF.pen(), T);
      srReader(doorF.pen(), LIT);
      for (const p of ROOM.redPhones) srPhone(GR.pen(KIT, p.x, Y, p.z, alongX ? Math.PI : -Math.PI / 2), LIT, 0, 0.74, 0, 0, 0x8f3434, 0x5c1d1d);
    }
    // ---- THE TABLE: at each of its places (furniture.js F.table: seven down
    // each side) a legal pad, a pen, a microphone and at most places a folder
    // or a binder, laid out for the man in that chair (a pen on the table's
    // edge in front of him, f toward him, a to his right); a stack of
    // binders down the table; the President's own place at its head; the
    // war map. A red phone in front of a chair moves that man's things aside.
    const TOP = 0.74;                                // the table's top (F.table)
    const tsp = function (a, b) { return along(far * a, b); };   // a toward the head, b across
    const o0 = tsp(0, 0), oA = tsp(1, 0), oB = tsp(0, 1);
    const yawHead = Math.atan2(oA.x - o0.x, oA.z - o0.z);
    const yawSide = function (s) { return Math.atan2(s * (oB.x - o0.x), s * (oB.z - o0.z)); };
    if (draw) {
      const nSide = 7, BIND = [0x1f3a66, 0x6e1a2c, 0x1b1e23], FOLD = [0xd3bb80, 0x2b4168, 0xd3bb80];
      for (let i = 0; i < nSide; i++) for (const sd of [-1, 1]) {
        const a = -len / 2 + len * (i + 0.5) / nSide, e = tsp(a, sd * 0.85), k = i * 2 + (sd > 0 ? 1 : 0);
        const P = GR.pen(KIT, e.x, Y, e.z, yawSide(sd));
        const jit = function (m) { return (((k * 37 + m * 11) % 11) - 5) * 0.012; };
        // a phone where his pad would be: his things go to the side clear of it
        let off = 0, phone = false;
        for (const ph of ROOM.redPhones) {
          const px = P.wx(-0.02, -0.22), pz = P.wz(-0.02, -0.22);
          if (Math.hypot(ph.x - px, ph.z - pz) > 0.34) continue;
          const ax = Math.cos(P.yaw), az = -Math.sin(P.yaw);
          off = ((ph.x - e.x) * ax + (ph.z - e.z) * az) > 0 ? -0.38 : 0.38;
          phone = true;
        }
        srPad(P, off - 0.02, TOP, -0.22, jit(1), k % 5 === 3 ? 1 : 0);
        srPen(P, off + 0.135, TOP, -0.21, jit(2) * 3, k % 4 === 1 ? 0x1b2a4a : 0x141518);
        if (phone) continue;
        srMic(P, LIT, 0.22, TOP, -0.34, 0);
        if (k % 3 === 0) srFolder(P, -0.31, TOP, -0.25, jit(3), FOLD[i % 3], i % 3 !== 1);
        else if (k % 3 === 1) srBinder(P, -0.31, TOP, -0.26, jit(4), BIND[i % 3], 0.036 + (k % 2) * 0.014);
      }
      // binders stacked down the table, toward its foot
      { const b = tsp(-len * 0.26, 0.04), P = GR.pen(KIT, b.x, Y, b.z, yawSide(1));
        let h = TOP;
        for (let j = 0; j < 3; j++) h += srBinder(P, 0, h, 0, (j - 1) * 0.07, BIND[j], 0.042 - j * 0.006); }
      // the President's place: his folder with the seal, his pad and pen, his microphone
      { const e = tsp(len / 2, 0), P = GR.pen(KIT, e.x, Y, e.z, yawHead);
        srPresFolder(P, -0.04, TOP, -0.215, 0.03);
        srPad(P, 0.25, TOP, -0.2, -0.06, 0);
        srPen(P, 0.405, TOP, -0.19, 0.12, 0x101114);
        srMic(P, LIT, -0.34, TOP, -0.36, 0.2); }
      // the war map's board and what lies on it (its printed face and pins are warMapBuild's)
      srWarMapBoard(GR.pen(KIT, ROOM.mapPt.x, Y, ROOM.mapPt.z, yawHead), TOP);
      GR.flush(null, { b: KIT });                    // the one mesh, into this room's group
      const lm = LIT.mesh();
      if (lm) displays.add(lm);
    }
    warMapBuild(displays, ROOM.mapPt, yawHead, Y + TOP + 0.005);
    // ---- light: three recessed panels over the table, under the acoustic ceiling
    for (const k of [-1, 0, 1]) {
      const p = along(k * len / 3, 0);
      glow(addBox(grp, p.x, H - 0.05, p.z, alongX ? 1.6 : 0.5, 0.02, alongX ? 0.5 : 1.6, 0xffe6b0), 0xffe6b0, 0.8);
    }

    // NO BUTTONS. The orders come out of PEOPLE: the General, the Bureau
    // Director and the Police Commissioner stand at the table (§3b), read the
    // same live state the video wall draws, and propose what they want to do.
    // standing behind the chairs (the ring reaches 1.5 m off the table's axis)
    const st1 = along(len / 2 - 0.9, 2.05), st2 = along(0, -2.05), st3 = along(-len / 2 + 0.9, 2.05);
    const faceT = function (p) { return Math.atan2(tcx - p.x, tcz - p.z); };
    ROOM.stations = [
      { role: "general", x: st1.x, z: st1.z, face: faceT(st1) },
      { role: "bureau", x: st2.x, z: st2.z, face: faceT(st2) },
      { role: "police", x: st3.x, z: st3.z, face: faceT(st3) },
    ];
    ROOM.builtFor = CBZ.govComplexes;
    // a floor already fitted out was laid without this room's finish: lay it again
    if (FS && FS.count() && CBZ.fitoutRebuild) { try { CBZ.fitoutRebuild(mb, 0); } catch (e) {} }
    wireZones();
    paintBoard();
    return true;
  }
  // plain names for an order, used only when statecraft cannot name its own
  const ORDER_NAMES = {
    emergency: "State of emergency", crackdown: "Crackdown", curfew: "Curfew", surge: "Police surge",
    martial: "Soldiers on the street", guard: "A bigger detail", bureau: "The Bureau raid", wall: "The wall",
    police: "Police funding", taxup: "A tax rise", taxdown: "A tax cut", address: "An address to the nation",
    amnesty: "An amnesty", pardon: "A pardon", fascism: "One state", communism: "The state takes the market", crown: "The crown",
    war: "War", peace: "Peace", strike: "An airstrike", nuke: "A nuclear strike", bunker: "A bunker strike",
  };
  function padName(key) { return ORDER_NAMES[key] || String(key); }
  function inRoom(x, z) {
    const r = ROOM.rect;
    return !!(r && x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
  }

  // ============================================================
  //  §3  THE BUTTONS — every one is a real order through an existing
  //  system, and live() READS BACK from that system. `moves` names the seam
  //  (statecraft's own audit discipline): a button that names none fails
  //  the audit.
  // ============================================================
  // ---- statecraft's own desk, ON THE CONSOLE -----------------------------
  // statecraft.js has always shipped seven decrees and three deployments, and
  // this room exposed exactly one of them. These two factories put the rest on
  // the table in the SAME shape as the hand-written buttons, and they are
  // THIN by design: the name, the price, the cooldown, the refusal text and
  // the lit/dark light all come back out of CBZ.gov, so not one number or
  // rule is retyped here. Change a price in statecraft and this room changes.
  //
  // NOT a pad, deliberately: skim. It is the one decree that is not an order
  // - nobody gives it in front of ten chairs - and it already has its own
  // desk. A console key for stealing from the treasury would be a lie about
  // what the Situation Room is.
  function decreeRow(key) {
    if (!CBZ.gov || !CBZ.gov.decrees) return null;
    let rows = [];
    try { rows = CBZ.gov.decrees() || []; } catch (e) { rows = []; }
    for (let i = 0; i < rows.length; i++) if (rows[i] && rows[i].key === key) return rows[i];
    return null;
  }
  function decreeButton(key, group, moves) {
    return {
      group: group,
      // statecraft names its own decree; the pad plate is the fallback for a
      // world where the desk never loaded at all.
      name: function () { const r = decreeRow(key); return (r && r.name) || padName(key); },
      note: function () { const r = decreeRow(key); return (r && r.note) || ""; },
      moves: moves,
      live: function () { const r = decreeRow(key); return !!(r && r.live); },
      gate: function () {
        if (!CBZ.gov || !CBZ.gov.decree) return { ok: false, why: "No statecraft loaded." };
        if (CFG.GOV_OFFICE === false) return { ok: false, why: "Office powers are switched off." };
        const r = decreeRow(key);
        if (!r) return { ok: false, why: "That decree is not on the desk." };
        return r.ok ? { ok: true } : { ok: false, why: r.why || "Refused." };
      },
      run: function () {
        const r = CBZ.gov.decree(key);
        return r && r.ok ? { ok: true, why: "" } : { ok: false, why: (r && r.why) || "Refused." };
      },
    };
  }
  function deploymentOf(kind) {
    if (!CBZ.gov || !CBZ.gov.deployments) return null;
    let list = [];
    try { list = CBZ.gov.deployments() || []; } catch (e) { list = []; }
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].kind === kind) return list[i];
    return null;
  }
  // the detail officials.js already raises for every officeholder - statecraft's
  // deployGuard grows THAT record, so this is where the guard pad reads back.
  function guardDetail(h) {
    if (!h || !CBZ.protection || !CBZ.protection.get) return null;
    try { return CBZ.protection.get("off_" + h.id) || null; } catch (e) { return null; }
  }
  // WHERE THE BODIES GO.
  //   guard            -> you.
  //   surge / martial  -> the threat. The gate the cell has armed if there is
  //                       one, else the Mansion's own gate: the point
  //                       govcomplex publishes, never a typed coordinate.
  // ONE WRINKLE, AND IT IS THE WORLD'S NOT THIS FILE'S. statecraft will only
  // move police or soldiers INSIDE the seat's jurisdiction, and polity's map
  // of a country is made of CITY rects - the Executive Mansion stands on its
  // own land, outside every one of them, so "surge, here" from the Situation
  // Room is a point no polity owns. So when the aim is off the political map,
  // the order lands on the nearest neighbourhood the seat actually governs,
  // which is what "surge officers into a neighbourhood" always meant. That
  // point is a polity record's own rect centre - still nothing typed here.
  function seatOwns(h, rec) {
    if (!h || !rec || !CBZ.polity || !CBZ.polity.countryOf) return false;
    let up = null;
    try { up = CBZ.polity.countryOf(rec.id); } catch (e) { up = null; }
    return !!(up && up.id === h.rec.id);
  }
  function nearestOwnPlace(h, pt) {
    if (!pt || !CBZ.polity || !CBZ.polity.list) return null;
    let cands = [];
    try { cands = (CBZ.polity.list("city") || []).concat(CBZ.polity.list("federal") || []); } catch (e) { cands = []; }
    let best = null, bd = Infinity;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (!c || !c.rect || !seatOwns(h, c)) continue;
      const d = Math.hypot(c.rect.cx - pt.x, c.rect.cz - pt.z);
      if (d < bd) { bd = d; best = { x: c.rect.cx, z: c.rect.cz }; }
    }
    return best;
  }
  function deployAim() {
    const A = ATT.armed;
    if (A && A.at && A.at.gate) return { x: A.at.x, z: A.at.z };
    const t = gateTarget();
    if (t) return { x: t.x, z: t.z };
    const s = mansionSite();
    if (s) { const gp = s.gate || { x: s.cx, z: s.rect ? s.rect.maxZ : s.cz }; return { x: gp.x, z: gp.z }; }
    const P = CBZ.player;
    return P && P.pos ? { x: P.pos.x, z: P.pos.z } : null;
  }
  function deployPoint(kind, h) {
    if (kind === "guard") { const P = CBZ.player; return P && P.pos ? { x: P.pos.x, z: P.pos.z } : null; }
    const aim = deployAim();
    if (!aim || !h || !CBZ.polity || !CBZ.polity.of) return aim;
    let loc = null;
    try { loc = CBZ.polity.of(aim.x, aim.z); } catch (e) { loc = null; }
    if (loc && seatOwns(h, loc)) return aim;             // the threat is already on your map
    return nearestOwnPlace(h, aim) || aim;               // the nearest ground you govern
  }
  function deployButton(kind, group, name, moves) {
    return {
      group: group, name: name, moves: moves,
      live: function () {
        if (kind === "guard") { const d = guardDetail(seat()); return !!(d && (d.memberCount | 0) > 0); }
        return !!deploymentOf(kind);
      },
      // THIN, AND REFUSABLE ON PURPOSE. The price, the legitimacy band and the
      // General's refusal live in statecraft.deploy(), and a refusal there has
      // TEETH (it decays readiness, which is civilwar.js's own coup
      // precondition) - so an order the army might refuse is NOT gated away
      // here to keep the pad tidy. This gate answers only what a pad can know
      // by itself: is the desk loaded, are they already out, and does the
      // world supply a reason to put soldiers on a street.
      gate: function (h) {
        if (!CBZ.gov || !CBZ.gov.deploy) return { ok: false, why: "No statecraft loaded." };
        if (CFG.GOV_MILITARY === false) return { ok: false, why: "Deployments are switched off." };
        if (kind === "guard") {
          if (!CBZ.protection || !CBZ.protection.create) return { ok: false, why: "No protection system loaded." };
          const d = guardDetail(h), cap = (CBZ.protection.HIRE_CAP || 8);
          if (d && (d.memberCount | 0) >= cap) return { ok: false, why: "Your detail is at full strength, " + d.memberCount + " bodies." };
          return { ok: true };
        }
        const out = deploymentOf(kind);
        if (out) return { ok: false, why: "Already out. They come home " + inWords(out.until - day()) + "." };
        if (kind === "martial" && CBZ.gov._martialReason) {
          // statecraft owns the test for whether the world can name a reason;
          // this only READS it, so the pad can say why it is dark instead of
          // pretending the order is available and swallowing the refusal.
          let reason = null;
          try { reason = CBZ.gov._martialReason(h); } catch (e) { reason = null; }
          if (!reason) return { ok: false, why: "Nothing in the country justifies soldiers on a street. The garrison stays inside the wire." };
        }
        return { ok: true };
      },
      run: function (h) {
        const at = deployPoint(kind, h);
        const r = CBZ.gov.deploy(kind, at);
        return r && r.ok ? { ok: true, why: "" } : { ok: false, why: (r && r.why) || "Refused." };
      },
    };
  }
  // a button's name may be a string or a read-back off the system it commands
  function bname(B) {
    if (!B) return "";
    try { return (typeof B.name === "function" ? B.name() : B.name) || ""; } catch (e) { return ""; }
  }

  const BUTTONS = {
    address: {
      group: "THE PEOPLE",
      name: "Address the nation",
      moves: ["approval.js approvalShock", "w.politics.scandal (approval reads events - scandal*0.1)", "rec.treasury"],
      live: function () { return day() - (st().lastAddressDay || -999) < ADDRESS_COOLDOWN; },
      gate: function (h) {
        const since = day() - (st().lastAddressDay || -999);
        if (since < ADDRESS_COOLDOWN) return { ok: false, why: "You spoke " + inWords(since, true) + " ago. The country is still digesting it." };
        if ((h.rec.treasury || 0) < ADDRESS_COST) return { ok: false, why: "Airtime costs " + money(ADDRESS_COST) + " and the treasury is short." };
        return { ok: true };
      },
      run: function (h) {
        const S = st();
        payTreasury(h.rec, ADDRESS_COST);
        S.lastAddressDay = day();
        // THE SIGN IS READ OFF THE WORLD (statecraft's police-decree rule):
        // a country in crisis listens; a calm one shrugs.
        const murders = (CBZ.approvalState && CBZ.approvalState.murders7d) ? CBZ.approvalState.murders7d(h.id) : 0;
        const p = politics();
        const crisis = murders >= 5 || (p && (p.scandal || 0) > 40) || (p && (p.emergencyPowers || 0) > 40);
        if (!CBZ.politics) shock(h.id, crisis ? 5 : 2);
        if (p && (p.scandal || 0) > 0) p.scandal = clamp((p.scandal || 0) - 6, 0, 100);
        // ON THE AIR (city/address.js): the airtime is bought, the cameras are
        // ready, and what is said is chosen statement by statement, each one a
        // real act. Without that file the order is the old one-line story.
        if (CBZ.address && CBZ.address.begin) {
          const r = CBZ.address.begin({ reason: "order" });
          if (r && r.ok) return { ok: true, why: "", live: true };
        }
        news(h.title + " addresses the nation" + (crisis ? " from the Situation Room. The country was listening." : ". The country mostly was not."));
        return { ok: true, why: "" };
      },
    },
    // the emergency pad was always statecraft's decree with a hand-written
    // gate that could not refuse anything; it is the same wrapper as the six
    // decrees below it now, so "you already have it all" reaches the plate.
    emergency: decreeButton("emergency", "SECURITY",
      ["statecraft decree('emergency') -> g.cityPolitics.emergencyPowers -> regimes.js ladder", "approvalShock", "tyranny"]),
    crackdown: {
      group: "SECURITY",
      name: "Order a crackdown",
      moves: ["militia.js crackdown (gang machinery: members released, turf freed)", "rec.treasury", "approvalShock via militia's own dip"],
      live: function () { return !!(CBZ.militia && CBZ.militia.list && CBZ.militia.list().length); },
      gate: function (h) {
        if (!CBZ.militia || !CBZ.militia.orderCrackdown) return { ok: false, why: "No militia machinery loaded." };
        const list = CBZ.militia.list ? CBZ.militia.list() : [];
        if (!list.length) return { ok: false, why: "No private army stands anywhere in the country." };
        // A CRACKDOWN NEEDS SOMEBODY WHO CAN CARRY IT OUT. The degrade-safe
        // guard is rankKnows, never a bare rankCan null-check: an undeclared
        // ladder stands the gate DOWN, an empty General's chair refuses.
        if (CBZ.rankKnows && CBZ.rankHolder && CBZ.rankKnows("army", "crackdown") && !CBZ.rankHolder("army", "crackdown")) {
          return { ok: false, why: "The General's chair is empty. An order needs somebody alive to carry it out." };
        }
        if ((h.rec.treasury || 0) < CRACKDOWN_COST) return { ok: false, why: "Mobilisation costs " + money(CRACKDOWN_COST) + "." };
        return { ok: true };
      },
      run: function (h) {
        const list = CBZ.militia.list();
        if (!list.length) return { ok: false, why: "Nothing left to break up." };
        payTreasury(h.rec, CRACKDOWN_COST);
        const r = CBZ.militia.orderCrackdown(list[0].gangId, { by: "president" });
        return r && r.ok ? { ok: true, why: "" } : { ok: false, why: (r && r.why) || "The order did not go through." };
      },
    },
    wall: {
      group: "THE CELL",
      name: "Build the wall",
      moves: ["construction.js stateWall: real segments + colliders", "rec.treasury per segment", "checkpoints via garrison _post", "cell supply runs (presidency tick reads stateWall.coverage)"],
      live: function () { const W = CBZ.stateWall; const s = W && W.status ? W.status() : null; return !!(s && s.ordered && !s.done); },
      gate: function () {
        if (!CBZ.stateWall || !CBZ.stateWall.order) return { ok: false, why: "No construction machinery loaded." };
        const s = CBZ.stateWall.status();
        if (s.done) return { ok: false, why: "The wall stands, " + s.built + " sections along the Saltlands line." };
        if (s.ordered) return { ok: false, why: "Under construction: " + s.built + "/" + s.total + " sections. Crews draw pay daily." };
        return { ok: true };
      },
      run: function (h) {
        const r = CBZ.stateWall.order(h.rec);
        if (!r.ok) return r;
        big("THE WALL, CONSTRUCTION BEGINS");
        news(h.title + " orders a border wall along the Saltlands frontier. " + r.total + " sections, paid daily out of the treasury.");
        return { ok: true, why: "" };
      },
    },
    bureau: {
      group: "THE CELL",
      name: "Direct the Bureau",
      moves: ["real agents (cityPostNpc) at real cell members", "rec.treasury", "cityEvent('counterterror') -> extremists/police standings + emergencyPowers", "approvalShock", "cell roster deaths/arrests"],
      live: function () { return !!RAID.phase; },
      gate: function (h) {
        if (!CFG.PRESIDENCY_RAIDS) return { ok: false, why: "The Bureau is dark." };
        if (RAID.phase) return { ok: false, why: "A raid is already running (" + RAID.phase + ")." };
        if (cabinetDead("bureau")) return { ok: false, why: "The Bureau has no director." };
        if (!raidBase()) return { ok: false, why: "The Bureau has nobody here." };
        const S = st();
        if (!S.intelKnown) return { ok: false, why: "No actionable intelligence yet. The cell has to surface once." };
        if (!livingCell().length) return { ok: false, why: "The Bureau's board is clear. The cell is broken." };
        if ((h.rec.treasury || 0) < RAID_COST) return { ok: false, why: "A raid costs " + money(RAID_COST) + "." };
        return { ok: true };
      },
      run: function (h) { return orderRaid(h); },
    },
    pardon: {
      group: "THE PEOPLE",
      name: "Sign a pardon",
      moves: ["statecraft pardon -> cityWantedReset/cityReduceWanted", "approvalShock", "tyranny"],
      live: function () { return (CBZ.cityStars ? CBZ.cityStars() : (g.wanted | 0)) > 0; },
      gate: function () {
        if (!CBZ.gov || !CBZ.gov.pardon) return { ok: false, why: "No statecraft loaded." };
        const stars = CBZ.cityStars ? CBZ.cityStars() : (g.wanted | 0);
        if (stars <= 0) return { ok: false, why: "There is nothing on you to pardon." };
        return { ok: true };
      },
      run: function () {
        const r = CBZ.gov.pardon();
        return r && r.ok ? { ok: true, why: "" } : { ok: false, why: (r && r.why) || "Refused." };
      },
    },
    fascism: {
      group: "THE REGIME",
      name: "Proclaim: one state",
      moves: ["regimes.js declareDoctrine('fascism') -> govType read by 9 gates (police x1.3, heat x1.4, curfew, polwar, centralbank)"],
      live: function () { const r = seatRec(); return !!(r && r.govType === "fascism"); },
      gate: doctrineGate("fascism"),
      run: function (h) { return runDoctrine(h, "fascism"); },
    },
    communism: {
      group: "THE REGIME",
      name: "Proclaim: the state takes the market",
      moves: ["regimes.js declareDoctrine('communism') -> govType read by market.setControls price ceiling, stocks dividends, taxRate"],
      live: function () { const r = seatRec(); return !!(r && r.govType === "communism"); },
      gate: doctrineGate("communism"),
      run: function (h) { return runDoctrine(h, "communism"); },
    },
    crown: {
      group: "THE REGIME",
      name: "Take the crown",
      moves: ["crown.js selfCrown -> govType 'monarchy', a royal house with YOUR bloodline, relations insults from every other crown"],
      // only VISIBLE as a dictator — the categorical door. see zone find().
      live: function () { const r = seatRec(); return !!(r && r.govType === "monarchy"); },
      gate: function (h) {
        if (!CBZ.crown || !CBZ.crown.selfCrown) return { ok: false, why: "No crown machinery loaded." };
        if (h.rec.govType !== "dictatorship") return { ok: false, why: "Only a dictator crowns himself. The republic still has a word for this." };
        return { ok: true };
      },
      run: function (h) {
        const r = CBZ.crown.selfCrown(h.rec.id);
        return r && r.ok ? { ok: true, why: "" } : { ok: false, why: (r && r.why) || "The coronation did not happen." };
      },
    },

    // ---- the rest of the state's own desk, finally in the room -----------
    // SECURITY. The curfew binds the president too; the surge and the
    // garrison go where the threat is, which after PRESIDENT-PLAN item 1 is
    // usually your own gate; the detail is the one the ledger already funds.
    curfew: decreeButton("curfew", "SECURITY",
      ["statecraft decree('curfew') -> g.heat on the player outdoors at night", "ped.npcHeat/npcWanted via cityNpcOffense", "rec.treasury", "approvalShock", "tyranny"]),
    surge: deployButton("surge", "SECURITY", "Surge the police",
      ["statecraft deploy('surge') -> police.js forcePool via cityPoliceForceAdd", "rec.treasury", "approvalShock", "tyranny", "statecraft standDown restores the force"]),
    martial: deployButton("martial", "SECURITY", "Put soldiers on the street",
      ["statecraft deploy('martial') -> real Fort Brandt troopers moved and posted", "polwar militaryOf().readiness/.soldiers debited", "rec.treasury", "approvalShock", "tyranny", "a refusal decays readiness -> civilwar coupEligible"]),
    guard: deployButton("guard", "SECURITY", "Add to your detail",
      ["statecraft deploy('guard') -> protection.js detail off_<seat>, real spawned bodies", "rec.treasury", "militia.js tryEscalate past MILITIA_HEADCOUNT", "tyranny"]),

    // THE PURSE. The two ends of the lever the treasury runs on, and the
    // badges that lever pays for.
    police: decreeButton("police", "THE PURSE",
      ["statecraft decree('police') -> police.js forcePool via cityPoliceForceAdd", "CBZ.CITY.policeForce", "rec.treasury", "approvalShock", "tyranny"]),
    taxup: decreeButton("taxUp", "THE PURSE",
      ["statecraft decree('taxUp') -> rec.taxRate -> approval.js services term", "rec.taxRate -> sim/econstate.js treasury flow"]),
    taxdown: decreeButton("taxDown", "THE PURSE",
      ["statecraft decree('taxDown') -> rec.taxRate -> approval.js services term", "rec.taxRate -> sim/econstate.js treasury flow"]),

    // THE PEOPLE. The mirror of the pardon: the pardon is for you, the
    // amnesty is for everybody else the law is hunting inside your border.
    amnesty: decreeButton("amnesty", "THE PEOPLE",
      ["statecraft decree('amnesty') -> ped.npcHeat/npcWanted/bounty across the jurisdiction", "g.respect via CBZ.city.addRespect", "approvalShock"]),

    // WAR (city/warroom.js). Thin wrappers: the gate, the target, the jets,
    // the arsenal and every refusal line come back out of the war room.
    war: warButton("war", "Go to war", "canWar",
      ["polwar.js declareWar (relations -90, front, fatigue, conscription)", "approvalShock (rally)", "warroom.js enemy raids on your soil"]),
    peace: warButton("peace", "Make peace", "canPeace",
      ["polwar.js makePeace -> endWar (reparations, armistice, approval)"]),
    strike: warButton("strike", "Order an airstrike", "canStrike",
      ["arsenal_data.js payloads.strike: strike jets (polwar mil.planes)", "playerair.js cityStrikeFlight: real jets from your air station", "strategic.js strategicRelease -> impactbus detonate -> structural.js", "polwar.js strikeOn (losses, front, fatigue)"]),
    bomber: warButton("bomb", "Order a bomber strike", "canBomb",
      ["A parked B-52 or B-2 takes off with conventional bombs."]),
    nuke: warButton("nuke", "Order a nuclear strike", "canNuke",
      ["arsenal_data.js payloads.nuke: a B-52 or a B-2 on its pad + mil.warheads", "strategic.js strategicSortie: the bomber takes off from its own pad", "nukefx.js + impactbus nuke row", "polwar.js nuclearStrike (surrender or retaliation)"]),
    bunker: warButton("bunkerStrike", "Strike a bunker", "canBunker",
      ["arsenal_data.js payloads.bunker: a B-2 + mil.mops", "strategic.js strategicSortie kind buster -> bunkers.js breach (wornCE)", "officials.js killOfficial / presidency cellKill (the leader inside)"]),
  };
  function warButton(fnName, name, gateFn, moves) {
    return {
      group: "WAR", name: name, moves: moves,
      live: function () { return !!(CBZ.warroom && CBZ.warroom.enemy()); },
      // o.target: a spot picked on the target board (CBZ.warroom.pick)
      gate: function (h, o) {
        const W = CBZ.warroom;
        return W && W[gateFn] ? W[gateFn](o && o.target ? { target: o.target } : undefined) : { ok: false, why: "The army is not answering." };
      },
      run: function (h, o) { return CBZ.warroom[fnName](o && o.target ? { target: o.target } : undefined); },
    };
  }
  function doctrineGate(gov) {
    return function (h) {
      if (!CBZ.regimeDeclareDoctrine) return { ok: false, why: "No regime machinery loaded." };
      if (h.rec.govType === gov) return { ok: false, why: "Already proclaimed." };
      const p = politics();
      // a president needs EMERGENCY POWERS to get there — the same ladder
      // regimes' democracy->emergencyRule transition reads.
      if (!p || (p.emergencyPowers || 0) < DOCTRINE_EMERGENCY_MIN) {
        return { ok: false, why: "Emergency powers stand at " + Math.round((p && p.emergencyPowers) || 0) + "%. Below " + DOCTRINE_EMERGENCY_MIN + " the republic will not sign this." };
      }
      if (CBZ.regimeCanDeclare && !CBZ.regimeCanDeclare()) return { ok: false, why: "Not enough loyal people behind you to make it stick." };
      return { ok: true };
    };
  }
  function runDoctrine(h, gov) {
    const r = CBZ.regimeDeclareDoctrine(gov, { rec: h.rec });
    if (!r || !r.ok) return { ok: false, why: (r && r.reason) || "Refused." };
    return { ok: true, why: "" };
  }

  function pressButton(key, opts) {
    if (!on()) return { ok: false, why: "Presidency is switched off." };
    const B = BUTTONS[key];
    if (!B) return { ok: false, why: "No such order." };
    const h = seat();
    if (!h) return { ok: false, why: "You do not hold the country." };
    const gt = B.gate(h, opts);
    // A REFUSAL IS RETURNED, NEVER ANNOUNCED. Every caller now is a person
    // (an officer at the table, a minister on the phone, an aide at the desk)
    // and that person says why in his own words. No phone text from a room.
    if (!gt.ok) {
      paintBoard();
      emitEvent("order", { key: key, ok: false, why: gt.why || "" });
      return gt;
    }
    // CONGRESS (city/politics.js): a war, a tax rise, a tax cut need the votes
    const Pol = CBZ.politics;
    const actKey = ACT_KEY[key] || key;
    if (Pol && Pol.gate) {
      const vg = Pol.gate(actKey);
      if (!vg.ok) { paintBoard(); emitEvent("order", { key: key, ok: false, why: vg.why || "" }); return vg; }
    }
    // THE ONE PRICE. Whatever the organ inside does to approval on its own
    // is absorbed; the act table (city/politics.js ORDERS) is what the
    // country feels. The war room's orders report themselves (warroom.js).
    let r;
    const runIt = function () { try { return B.run(h, opts); } catch (e) { return { ok: false, why: "The order did not go through." }; } };
    r = Pol && Pol.during && !WAR_KEYS[key] ? Pol.during(runIt) : runIt();
    paintBoard();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    const out = r || { ok: true, why: "" };
    if (out.ok && Pol && Pol.act && !WAR_KEYS[key]) { try { Pol.act(actKey, { by: "self" }); } catch (e) {} }
    emitEvent("order", { key: key, ok: !!out.ok, why: out.why || "" });
    return out;
  }
  const ACT_KEY = { bomber:"strike", taxup: "taxUp", taxdown: "taxDown" };
  const WAR_KEYS = { bomber:1, war: 1, peace: 1, strike: 1, nuke: 1, bunker: 1 };

  // ---- the room's verbs are its phones and its map ------------------------
  // The sitting head of state never sees a prompt at the door: the leaf slides
  // as he walks up (the tick below). The video wall has no verb any more: the
  // officer with something for you SAYS it when you come to the table
  // (tickOfficers: speakUp), and Talk on him asks.
  function onRoomFloor() {
    const P = CBZ.player;
    return !(P && P.pos && ROOM.floorY != null && Math.abs(P.pos.y - ROOM.floorY) > 1.6);
  }
  function wireZones() {
    if (ROOM.zonesWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    ROOM.zonesWired = true;
    // ---- THE WAR IS ORDERED FROM THE TABLE (city/warroom.js) -------------
    // The left red phone is the army: War, or Peace while there is a war.
    // The right red phone is the nuclear line: it has a verb only while the
    // country has warheads. The map table is the airstrike. Both strikes
    // open the TARGET BOARD (CBZ.warroom.pick -> CBZ.fullMap.pick): you tap
    // the spot, see what the weapon reaches, and Launch / Send. Nothing is
    // ever flown at a place nobody chose.
    // The answer comes back down the line, or from the General at the table.
    const thing = function (pt, r, px, pz, kind) {
      if (!pt || !on() || !CFG.PRESIDENCY_SITROOM || !seat() || CONV || !onRoomFloor() || !CBZ.warroom) return null;
      const dx = pt.x - px, dz = pt.z - pz;
      return dx * dx + dz * dz < r * r ? { x: pt.x, y: (ROOM.floorY || 0) + 0.95, z: pt.z, kind: kind } : null;
    };
    /* THE ARMY IS COMMANDED FROM THE MAP (city/frontline.js order): attack, hold,
       withdraw, each once there are men out there to obey it. The General at the
       table says what it means; the wall and the blocks show it. */
    const war = function () { const W = CBZ.warroom, PW = CBZ.polwar, us = W && W.enemy && W.enemy() ? W.nation() : null; return us && PW ? PW.activeWarFor(us) : null; };
    // a word: { id, label, show, fn } -> what the next set stands on
    const tell = function (what, label) {
      return {
        id: "pres-map-" + what, label: label,
        show: function () { const w = war(); if (!w || !CBZ.frontline || !CBZ.frontline.order) return false; const q = CBZ.frontline.status(); return !!q.phase && q.order !== what && !(q.order == null && what !== "withdraw" && q.phase !== "muster" && q.holds === (what === "hold")); },
        fn: function () { const w = war(); if (!w) return; warAnswer(CBZ.frontline.order(w.id, CBZ.warroom.nation(), what), "general"); warMapDirty = true; paintBoard(); },
      };
    };
    // The table and the General use the same boards as a phone call.
    const strikes = [
      { id:"pres-map-strike", label:"Airstrike", show:() => true,
        next:() => [
          { id:"pres-map-jets", label:"F-35", fn:() => pickStrike("strike","general") },
          { id:"pres-map-bomber", label:"Bomber", fn:() => pickStrike("bomber","general") },
        ] },
      { id:"pres-map-bunker", label:"Bunker strike", show:() => !!CBZ.warroom?.bunkerChoices().length, fn:() => pickStrike("bunker","general") },
      { id:"pres-map-person", label:"Assassinate", show:() => !!attemptDirector(), fn:() => attemptOrder(attemptDirector()) },
      { id:"pres-map-recall", label:"Call off", show:() => !!CBZ.presidentAttempt?.status(), fn:() => attemptOrder(CBZ.presidentAttempt?.status()?.role, true) },
    ];
    const orders = [tell("attack", "Attack"), tell("hold", "Hold"), tell("withdraw", "Withdraw")];
    const fly = { id: "pres-map-fly", label: "Fly there", show: function () { return !!(CBZ.frontVisit && CBZ.warroom && CBZ.warroom.enemy() && CBZ.frontVisit.state().phase == null); }, fn: function () { warAnswer(CBZ.frontVisit.call(), "general"); } };
    const setOf = function (L) { return L.filter(function (w) { return w.show(); }).map(function (w) { return { id:w.id, label:w.label, fn:w.fn, next:w.next }; }); };
    CBZ.interactions.registerZone({
      id: "pres-war-phone", kind: "preswarphone", radius: 1.6, prio: 14, thumb: true,
      find: function (px, pz) { return thing(ROOM.redPhones && ROOM.redPhones[0], 1.6, px, pz, "preswarphone"); },
      options: [{
        id: "pres-war", slot: "e", prio: 20, campaignSafe: true,
        label: function () { return CBZ.warroom && CBZ.warroom.enemy() ? "Peace" : "War"; },
        onSelect: function () { warAnswer(pressButton(CBZ.warroom.enemy() ? "peace" : "war"), null); },
      }],
    });
    CBZ.interactions.registerZone({
      id: "pres-nuke-phone", kind: "presnukephone", radius: 1.6, prio: 14, thumb: true,
      find: function (px, pz) { return thing(ROOM.redPhones && ROOM.redPhones[1], 1.6, px, pz, "presnukephone"); },
      options: [{
        id: "pres-nuke", slot: "e", prio: 20, campaignSafe: true, bad: true,
        label: "Nuke",
        // a verb only while the country has BOTH a bomber on its pad and a
        // warhead (city/arsenal_data.js payloads.nuke); what is missing is
        // the General's one line when you Talk to him
        canShow: function () { return !!(CBZ.warroom && CBZ.warroom.hasMeans("nuke")); },
        onSelect: function () { pickStrike("nuke", null); },
      }],
    });
    CBZ.interactions.registerZone({
      id: "pres-war-map", kind: "preswarmap", radius: 1.7, prio: 14, thumb: true, three: true,
      find: function (px, pz) { return thing(ROOM.mapPt, 1.7, px, pz, "preswarmap"); },
      options: [{
        id: "pres-map-strike-w", slot: "e", prio: 20, campaignSafe: true,
        label: "Strike", onSelect: function () {},
        next: function () {
          const rows = setOf(strikes);
          return rows.length === 1 ? rows[0].next() : rows;
        },
      }, {
        // THE FRONT (city/frontline.js): marked on your map, wherever it is today. Only while there is a war to go to.
        id: "pres-map-front", slot: "f", prio: 19, campaignSafe: true, label: "Front",
        canShow: function () { return !!(CBZ.frontline && CBZ.warroom && CBZ.warroom.enemy()); },
        onSelect: function () { warAnswer(CBZ.frontline.go(), "general"); },          // (where it is, and what they are doing there)
        next: function () { return setOf([fly]); },
      }, {
        id: "pres-map-orders", slot: "i", prio: 18, campaignSafe: true, label: "Orders",
        canShow: function () { return setOf(orders).length > 0; },
        onSelect: function () {}, next: function () { return setOf(orders); },
      }],
    });
    if (CBZ.interactions.describe) {
      try {
        CBZ.interactions.describe("preswarphone", function () { return { label: "", note: "" }; });
        CBZ.interactions.describe("presnukephone", function () { return { label: "", note: "" }; });
        CBZ.interactions.describe("preswarmap", function () { return { label: "", note: "" }; });
      } catch (e) {}
    }
  }
  function pickStrike(key, role, decided) {
    const r = CBZ.warroom?.pick(key, { onPick(tg) {
      const result = pressButton(key, { target:tg });
      warAnswer(result, role);
      decided?.(result);
    } });
    if (!r?.picking) warAnswer(r, role);
  }
  function attemptDirector() {
    const A = CBZ.presidentAttempt;
    if (!A || A.status()) return null;
    return A.available("cia") ? "cia" : A.available("bureau") ? "bureau" : null;
  }
  function attemptOrder(role, callOff) {
    const A = CBZ.presidentAttempt;
    if (!role || !A) return;
    const r = callOff ? A.cancel(role) : A.pick(role);
    if (!r?.picking) warAnswer(r, role);
  }
  // the answer to a war order: the officer at the table says it over his
  // head if he is standing there, otherwise the voice on the line does
  function warAnswer(r, role) {
    const line = r && r.ok ? (r.line || "Yes, sir.") : String((r && r.why) || "It can't be done.");
    const ped = role ? OFF.peds[role] : null;
    if (ped && !ped.dead) { sayPed(ped, line); return; }
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(line, { secs: 3 }); return; } catch (e) {} }
    feed(line);
  }

  // ============================================================
  //  §3a  THE CABINET — the people the orders come out of. Real ledger
  //  identities (cityPedStash, the same shape the cell roster uses), minted
  //  once per world off a named seed stream and persisted with the rest of
  //  this file's state. The Vice President is one more post here (his name,
  //  his loyalty, his politics live on the same record as the General's), and
  //  he is ALSO the polity ledger's deputy: syncDeputy() keeps the two the
  //  same man, so whoever the office called the Vice President is the one who
  //  is sworn in when you die. (Nobody ever minted a deputy for a country:
  //  officials.js mintHolder does it for cities only. So the vp read below
  //  was null in every real game, there was no Vice President, and a dead
  //  President was always followed by the General.)
  //  president_office.js reads cabinet() so the General on the desk phone is
  //  the same General standing in the Situation Room.
  // ============================================================
  const CABINET_ROLES = [
    { key: "chief", title: "Chief of Staff", prefix: "", job: "chief of staff", archetype: "professional" },
    { key: "general", title: "General", prefix: "General", job: "military general", archetype: "military" },
    { key: "bureau", title: "Bureau Director", prefix: "Director", job: "federal agent", archetype: "professional" },
    { key: "police", title: "Police Commissioner", prefix: "Commissioner", job: "police commissioner", archetype: "professional" },
    { key: "treasury", title: "Treasury Secretary", prefix: "Secretary", job: "treasury secretary", archetype: "professional" },
    // the heads of the other two services politics.js keeps loyalty for, and
    // the minister of the interior (city/politics.js ROLE_INST)
    { key: "cia", title: "CIA Director", prefix: "Director", job: "intelligence director", archetype: "professional" },
    { key: "ss", title: "Secret Service Director", prefix: "Director", job: "secret service director", archetype: "professional" },
    { key: "interior", title: "Interior Minister", prefix: "Minister", job: "interior minister", archetype: "professional" },
    // elected with you, so he is the one you cannot simply fire
    // (city/president_staff.js); the country's deputy
    { key: "vp", title: "Vice President", prefix: "Vice President", job: "vice president", archetype: "professional" },
  ];
  function mintPost(R, i, stream) {
    // somebody already stands as the country's deputy (a save, an election):
    // he is the Vice President, not a second person
    if (R.key === "vp") {
      const rec = seatRec() || countryRecAny(), sid = rec && rec.office ? rec.office.deputy : null;
      const nm = sid && sid !== PLAYER_SID_ ? nameOfSid(sid) : null;
      if (nm && nm !== "Someone") {
        let gd = "m"; try { gd = CBZ.officials.identityOf(sid).gender || "m"; } catch (e) {}
        return { name: nm, sid: sid, role: R.title, gender: gd, dead: false, refused: 0, loyalty: 60, trait: null };
      }
    }
    const gender = stream() < 0.68 ? "m" : "f";
    const name = CBZ.cityMintName ? CBZ.cityMintName(stream, gender) : (R.title + " " + (i + 1));
    const obj = { _parked: true, nameKnown: true, kind: "civilian", archetype: R.archetype, name: name, gender: gender, job: R.job, wealth: 0.7, aggr: 0.2, cash: 300 };
    if (CBZ.cityPedStash) { try { CBZ.cityPedStash(obj); } catch (e) {} }
    return { name: name, sid: obj._sid || ("cab_" + R.key), role: R.title, gender: gender, dead: false, refused: 0, loyalty: 60, trait: null };
  }
  /* ONE MAN, TWO LEDGERS. The living Vice President is the seat's deputy; a
     Vice President who has taken the seat, or whose chair is empty, is not. */
  function syncDeputy() {
    const S = st(), c = S.cabinet && S.cabinet.vp;
    const rec = seatRec() || presRec();
    if (!c || !rec || !rec.office || rec.kind === "city") return;
    if (!c.dead && rec.office.holder === c.sid) { c.dead = true; c.vacant = true; }      // he is President now
    if (c.dead) { if (rec.office.deputy === c.sid) rec.office.deputy = null; return; }
    // a junta or a crown that took the country did not keep the old one's deputy
    if (rec.office.holder !== PLAYER_SID_ && /dictator|fascis|junta|monarch/.test(String(rec.govType || ""))) return;
    if (rec.office.holder && rec.office.deputy !== c.sid) rec.office.deputy = c.sid;
  }
  function surname(n) { const p = String(n || "").trim().split(/\s+/); return p[p.length - 1] || n; }
  function cabinet() {
    const S = st();
    // a save from before a post existed gets that post filled (its own stream):
    // an old save's first look at the cabinet is what gives it a Vice President
    const fresh_ = !S.cabinet;
    if (fresh_) S.cabinet = {};
    let shared = null, minted = false;
    for (let i = 0; i < CABINET_ROLES.length; i++) {
      const R = CABINET_ROLES[i];
      if (S.cabinet[R.key]) continue;
      // (the eight first posts of a new cabinet share one stream, as they
      // always have: the same world keeps the same General)
      const own = !fresh_ || R.key === "vp";
      if (!own && !shared) shared = CBZ.seedStream ? CBZ.seedStream("presidency:cabinet") : rng;
      S.cabinet[R.key] = mintPost(R, i, own ? (CBZ.seedStream ? CBZ.seedStream("presidency:cabinet:" + R.key) : rng) : shared);
      minted = true;
    }
    if (minted) syncDeputy();
    const out = {};
    for (let i = 0; i < CABINET_ROLES.length; i++) {
      const R = CABINET_ROLES[i], c = S.cabinet[R.key];
      if (!c) continue;
      out[R.key] = { name: c.name, sid: c.sid, role: c.role, gender: c.gender, dead: !!c.dead, vacant: !!c.vacant,
        loyalty: isFinite(c.loyalty) ? +c.loyalty : 60, trait: c.trait || null, refused: c.refused | 0, ideology: c.ideology || null,
        display: R.prefix ? (R.prefix + " " + surname(c.name)) : c.name };
    }
    if (out.vp && out.vp.dead) out.vp = null;          // an empty chair: nobody to name
    return out;
  }

  // ============================================================
  //  §3b  THE SITUATION ROOM IS PEOPLE. Three officers stand at the table
  //  while you hold the seat. Walk up to one and he tells you what he wants
  //  to do, read off the same live state the wall screen draws; you give him
  //  one of two answers. Every yes is a real order through BUTTONS (the same
  //  gate, price and refusal statecraft always had). A dead officer stays
  //  dead and his desk goes quiet: shoot the General and there is nobody to
  //  put soldiers on the street.
  // ============================================================
  const OFF = { peds: {}, t: 0, clock: 0 };
  let CONV = null;
  function gateOk(key) {
    const h = seat(), B = BUTTONS[key];
    if (!h || !B) return false;
    try { return !!B.gate(h).ok; } catch (e) { return false; }
  }
  function lastAttackNear() { const S = st(); return day() - (S.lastAttackDay | 0) <= 1 && S.attacksDone > 0; }
  function militiaName() {
    try { const l = CBZ.militia && CBZ.militia.list ? CBZ.militia.list() : []; return l.length ? (l[0].name || "the hills") : null; } catch (e) { return null; }
  }
  // Every proposal is { line, key?, yes?, no?, ok?, nope? }. No key = a report.
  function proposal(role) {
    const T = status();
    const cold = T.approval < 30;             // a weak president gets less deference
    const sir = cold ? "" : ", sir";
    if (role === "general") {
      const rec = seatRec();
      if (cabinetDead("general")) return { line: "" };
      if (rec && rec.govType === "dictatorship" && gateOk("crown")) return {
        line: "The officers would kneel" + sir + ". A crown settles the question of who comes after you, for good.",
        key: "crown", yes: "Crown me", no: "Refuse", ok: "It will be done in the morning.", nope: "As you wish.",
      };
      if ((ATT.armed || lastAttackNear()) && gateOk("martial")) return {
        line: (ATT.armed ? "They are coming again, " + (ATT.armed.at && ATT.armed.at.gate ? "for this gate" : "for the market") : "They hit us once already") +
          ". Give me soldiers on the streets and I'll have checkpoints up before dark.",
        key: "martial", yes: "Deploy", no: "Refuse", ok: "Trucks are rolling.", nope: "Then we wait for the next one.",
      };
      // THE WAR (city/warroom.js): at war he wants to hit them; at peace with
      // a country that has stopped talking to us, he wants to go. (Not in the
      // President game: its foreign countries are the real ones in
      // president/world.js, and the General brings THOSE wars himself.)
      const WR = CBZ.presGame && CBZ.presGame.on ? null : CBZ.warroom;
      if (WR && WR.enemy()) {
        const t = WR.target();
        const bk = WR.bunkerTarget();
        if (bk && bk.owner === WR.enemy() && gateOk("bunker")) return {
          line: "We have a fix on their bunker" + sir + ". Shall I send the B-2?",
          key: "bunker", yes: "Strike", no: "Wait", ok: "The B-2 is rolling.", nope: "He'll stay down there.",
        };
        if (t && gateOk("strike")) return {
          line: "The jets are ready" + sir + ". Where do you want them?",
          key: "strike", yes: "Strike", no: "Wait", ok: "Wheels up.", nope: "Holding.",
        };
      } else if (WR && gateOk("war")) {
        const cw = WR.canWar();
        const rel = (cw.ok && CBZ.relations && CBZ.relations.get && seat()) ? (CBZ.relations.get(seat().id, cw.foe) || 0) : 0;
        if (cw.ok && rel <= -45) return {
          line: cw.name + " won't even take our calls" + sir + ". Say the word and we are at war.",
          key: "war", yes: "Declare war", no: "Wait", ok: "God help them.", nope: "They won't wait forever.",
        };
      }
      const mil = militiaName();
      if (mil && gateOk("crackdown")) return {
        line: "There's a private army out of " + mil + " answering to nobody. I can break it up this week.",
        key: "crackdown", yes: "Disband", no: "Leave", ok: "My men move tonight.", nope: "They'll only grow.",
      };
      if (T.threat.members > 0 && T.emergency < 50 && gateOk("emergency")) return {
        line: "Every order I get goes through three committees. Declare an emergency and I stop asking permission.",
        key: "emergency", yes: "Declare", no: "Refuse", ok: "Understood. The papers will scream.", nope: "Then the committees can fight the cell.",
      };
      if (T.emergency >= 50 && gateOk("fascism")) return {
        line: "The emergency has held. The men want one flag and no parties. Say it and it's done.",
        key: "fascism", yes: "One state", no: "Refuse", ok: "One state.", nope: "They'll be disappointed.",
      };
      // what the arsenal is missing is the first thing he tells you
      const miss = WR && WR.missingLine ? WR.missingLine("nuke") : "";
      if (miss) return { line: miss };
      return { line: T.wall && T.wall.ordered && !T.wall.done ? "The engineers are on the wall, " + T.wall.built + " of " + T.wall.total + " sections done. The garrison is at readiness." : "The garrison is at readiness. Nothing on the board I'd move men for today." };
    }
    if (role === "bureau") {
      if (RAID.phase) return { line: "My people are already moving. Pray it's clean." };
      if (gateOk("bureau")) return {
        line: "We have a thread on the Sons of the Dune. " + T.threat.members + " of them, " + cellPlace().den + ". Give me the word and my people go in.",
        key: "bureau", yes: "Raid", no: "Watch", ok: "Cars are leaving the gate now.", nope: "We keep watching. They keep planning.",
      };
      if (gateOk("wall") && T.threat.supply > 0) return {
        line: "Their supply walks across the Saltlands at night. A wall along that line starves them.",
        key: "wall", yes: "Build wall", no: "Refuse", ok: "I'll tell the engineers.", nope: "Then the runners keep running.",
      };
      if (!T.threat.intel && T.threat.members > 0) return { line: "Nothing actionable. The cell hasn't surfaced yet. When they move, we'll see them." };
      return { line: T.threat.members > 0 ? "We're watching " + T.threat.members + " of them. Nothing moves yet." : "The board is clear. For now." };
    }
    if (role === "police") {
      const murders = (CBZ.approvalState && CBZ.approvalState.murders7d && seat()) ? CBZ.approvalState.murders7d(seat().id) : 0;
      const pub = CBZ.presidentPublic;
      let protests = 0;
      if (pub && pub.protests) { try { protests = (pub.protests() || []).length; } catch (e) {} }
      if ((protests > 0 || murders >= 5) && gateOk("curfew")) return {
        line: protests > 0 ? "There are people at your gate and more coming. A curfew clears the streets after dark." : murders + " killings already. A curfew empties the streets after dark.",
        key: "curfew", yes: "Curfew", no: "Refuse", ok: "Sirens at sundown.", nope: "Then we take our chances at night.",
      };
      if ((ATT.armed || lastAttackNear() || T.approval < 35) && gateOk("surge")) return {
        line: "I can put a lot more cars where the trouble is. Today, if you want it.",
        key: "surge", yes: "Surge", no: "Refuse", ok: "You'll see them within the hour.", nope: "Normal it is.",
      };
      if (gateOk("police")) return {
        line: "I'm short on every shift. Fund six more officers and you'll see them on the corners.",
        key: "police", yes: "Fund", no: "Refuse", ok: "Thank you" + sir + ".", nope: "The corners stay empty, then.",
      };
      if (gateOk("amnesty") && T.approval < 45) return {
        line: "The cells are full of small cases. An amnesty clears them and buys some goodwill on the street.",
        key: "amnesty", yes: "Pardon all", no: "Refuse", ok: "The doors open at noon.", nope: "Understood.",
      };
      return { line: "The force is where it should be. Quiet day, as quiet as they get." };
    }
    return { line: "" };
  }
  function cabinetDead(role) { const S = st(); return !!(S.cabinet && S.cabinet[role] && S.cabinet[role].dead); }
  // A POST CHANGES HANDS (city/president_staff.js owns why and what it
  // costs). Dismissed: the chair is empty (an empty chair is a dead officer
  // to every read above: nobody proposes, nobody calls) until one of the
  // Chief's two names fills it. opts.keep hands the officer's body back to
  // the caller (he says his line and walks) instead of removing it.
  function vacateCabinet(role, opts) {
    cabinet();
    const S = st(), c = S.cabinet && S.cabinet[role];
    if (!c) return false;
    c.dead = true; c.vacant = true;
    if (role === "vp") syncDeputy();
    if (opts && opts.keep) {
      const p = OFF.peds[role];
      OFF.peds[role] = null;
      return p && !p.dead ? p : true;
    }
    releaseOfficer(role);
    return true;
  }
  function fillCabinet(role, who) {
    cabinet();
    const S = st(), R = CABINET_ROLES.find(function (r) { return r.key === role; });
    if (!R || !who || !who.name) return false;
    S.cabinet[role] = { name: who.name, sid: who.sid || ("cab_" + role + "_" + day()), role: R.title, gender: who.gender || "m", dead: false, refused: 0,
      loyalty: isFinite(who.loyalty) ? +who.loyalty : 60, trait: who.trait || null, ideology: who.ideology || null };
    if (role === "vp") syncDeputy();
    releaseOfficer(role);
    return true;
  }
  function officerAt(role) {
    const st_ = ROOM.stations || [];
    for (let i = 0; i < st_.length; i++) if (st_[i].role === role) return st_[i];
    return null;
  }
  function unpostOfficer(p) {
    if (!p) return;
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); return; } catch (e) {} }
    try {
      if (p.group && p.group.parent) p.group.parent.remove(p.group);
      const arr = CBZ.cityPeds; if (arr) { const i = arr.indexOf(p); if (i >= 0) arr.splice(i, 1); }
    } catch (e) {}
  }
  /* NOBODY BLINKS OUT OF THE CABINET ROOM (systems/leave.js). `far`: the
     President walked away; the officer stays at his place until nobody can
     see it, then he is gone. Otherwise his post ended (dismissed, replaced):
     he walks out, and the leave layer takes him off the world unseen. */
  function releaseOfficer(role, far) {
    const p = OFF.peds[role];
    if (!p || p.dead) { OFF.peds[role] = null; return; }
    if (far && CBZ.leave && !CBZ.leave.unseen(p.pos)) return;
    OFF.peds[role] = null;
    if (far || !CBZ.leave) { unpostOfficer(p); return; }
    p._presOfficer = null;
    if (p._brain) p._brain.job = null;
    CBZ.leave.go(p, { tag: "presidency:officer", remove: unpostOfficer });
  }
  /* HE IS ON HIS WAY UP TO THE PRESIDENT, OR STANDS BEFORE HIS DESK (city/president_office.js): then he is not at this table as well, and he does not begin
     with what he would have said at it. The General was sent for, walked in, and asked for a state of emergency over the head of his own visit: the two
     questions put each other out, he said "Think it over, sir" and went. (page, r71 guest) */
  // (or sits at the cabinet's table, city/president_cabinet.js)
  function visiting(role) { if (CBZ.presCabinet && CBZ.presCabinet.holds(role)) return true; const T = CBZ.presidentMeet; let v = null; try { v = T && T.expected ? T.expected(role) : null; } catch (e) { v = null; } return !!v && v.state !== "due"; }
  function postOfficer(role) {
    const at = officerAt(role);
    const c = cabinet()[role];
    if (!at || !c || c.dead || !CBZ.cityPostNpc || visiting(role)) return null;
    const R = CABINET_ROLES.filter(function (r) { return r.key === role; })[0];
    let p = null;
    try {
      p = CBZ.cityPostBeat("presidency:officer " + role, at.x, at.z, {
        job: R.job, archetype: R.archetype, gender: c.gender, pin: true, face: at.face,
        // NOBODY AT THE TABLE IS ARMED. OWNER: "the president game starts with
        // one of your ministers pointing a gun at you." The General was posted
        // armed (and every other staffer rolled the street's ~21% "packing"
        // default, city/peds.js makePed, because nobody said armed: false).
        // An armed body is governed by the street's gun rules: a levelled gun
        // in the camera's cone (peds.js gunpoint sweep), any armed threat in
        // the room (brain_city "hold" -> poseAimBack) squared him up at the
        // President across the table. A minister turns a gun on the President
        // only in a real, announced coup (dissent.js / civilwar), never here;
        // CBZ.gunDiscipline refuses a draw to any _stateStaff body as well.
        armed: false, aggr: 0.05, wealth: 0.7, src: "presidency:officer",
      });
    } catch (e) { p = null; }
    if (!p) return null;
    // his NAME is his name; his rank over his head is his post (CBZ.brain.job,
    // city/roles.js titleOf), which ends the moment he is dismissed
    p.name = c.name; p.nameKnown = true; p.organization = "state"; p._presOfficer = role; p._stateStaff = true;
    if (CBZ.brain && CBZ.brain.employ) CBZ.brain.employ(p, { by: "president", title: R.prefix || R.title, side: "state" });
    p._iOnly = true;          // his job's verbs (Talk, Dismiss, the General's buys), never the street's
    OFF.peds[role] = p;
    if (CBZ.interactions && CBZ.interactions.registerFor) {
      try {
        // HIS PROPOSAL PLAYS AS YOU COME UP (owner 2026-10-09: "You shouldn't
        // have to press Talk"): look at him or tap him and he says it; the
        // answers are the campaign card's replies pinned on him.
        CBZ.interactions.registerFor(p, {
          id: "pres-officer-" + role, speak: true, speakCD: 25, prio: 40, campaignSafe: true, forceYes: true,
          label: "Listen",
          canShow: function () { return on() && !!seat() && !CONV && !p.dead && OFF.peds[role] === p && !visiting(role); },
          onSelect: function () { talkTo(role); },
        });
        // the wheel's Dismiss (city/president_staff.js: two lines, he walks)
        if (CBZ.presidentStaff && CBZ.presidentStaff.wire) CBZ.presidentStaff.wire(p, role);
        const present = () => on() && !!seat() && !CONV && !p.dead && !p.ko && OFF.peds[role] === p && !visiting(role);
        if (role === "bureau" || role === "cia") {
          CBZ.interactions.registerFor(p, {
            id:"pres-attempt-" + role, prio:24, campaignSafe:true,
            label:() => CBZ.presidentAttempt?.status(role) ? "Call off" : "Assassinate",
            canShow:() => present() && !!(CBZ.presidentAttempt?.available(role) || CBZ.presidentAttempt?.status(role)),
            onSelect:() => attemptOrder(role, !!CBZ.presidentAttempt?.status(role)),
          });
        }
        if (role === "general") {
          CBZ.interactions.registerFor(p, {
            id:"pres-strike", prio:24, campaignSafe:true, label:"Strike",
            canShow:() => present() && !!CBZ.warroom?.pick,
            onSelect:() => {},
            next:() => {
              const options = [{ id:"pres-airstrike", label:"Airstrike", fn:() => pickStrike("strike",role) }];
              if (CBZ.warroom.hasMeans("bomber")) options.push({ id:"pres-bomber", label:"Bomber strike", fn:() => pickStrike("bomber",role) });
              if (CBZ.warroom.bunkerChoices().length) options.push({ id:"pres-bunker-strike", label:"Bunker strike", fn:() => pickStrike("bunker",role) });
              return options;
            },
          });
        }
        // PROCUREMENT IS THE GENERAL'S (city/warroom.js, prices and days in
        // city/arsenal_data.js): his wheel is one verb per thing you can buy,
        // and he answers in one line. Talk stays his E.
        if (role === "general" && CBZ.ARSENAL) {
          const T = CBZ.ARSENAL;
          /* ONE WORD LEADS TO THE NEXT: "Procure" -> the jets (one word), "Bombers" (B-52, B-2), "Munitions" (warhead, MOP). */
          const live = function () { return on() && !!seat() && !CONV && !p.dead && !!CBZ.warroom; };
          const buyWord = function (k) { const def = T.aircraft[k] || T.stores[k]; return { id: "pres-buy-" + k, label: def.label, fn: function () { sayPed(p, answerLine(CBZ.warroom.buy(k))); } }; };
          const kinds = Object.keys(T.aircraft), plain = kinds.filter(function (k) { return !T.aircraft[k].bomber; }), heavy = kinds.filter(function (k) { return T.aircraft[k].bomber; }), stores = Object.keys(T.stores);
          const grp = function (id, label, L) { return L.length > 1 ? { id: id, label: label, next: function () { return L.map(buyWord); } } : L.length ? buyWord(L[0]) : null; };
          CBZ.interactions.registerFor(p, {
            id: "pres-procure", prio: 20, campaignSafe: true, label: "Procure", canShow: live, onSelect: function () {},
            next: function () { return plain.map(buyWord).concat([grp("pres-bombers", "Bombers", heavy), grp("pres-munitions", "Munitions", stores)]).filter(Boolean).slice(0, 3); },
          });
          CBZ.interactions.registerFor(p, {
            id: "pres-build-bunker", prio: 8, campaignSafe: true, label: T.bunkers.build.label,
            canShow: function () { return on() && !!seat() && !CONV && !p.dead && !!CBZ.warroom && CBZ.warroom.canBuildBunker().why !== "You have a bunker, sir."; },
            onSelect: function () { sayPed(p, answerLine(CBZ.warroom.buildBunker())); },
          });
        }
      } catch (e) {}
    }
    return p;
  }
  function answerLine(r) { return r && r.ok ? (r.line || "Yes, sir.") : String((r && r.why) || "It can't be done."); }
  function sayPed(ped, line) { if (ped && line && CBZ.citySay) { try { CBZ.citySay(ped, line, "#dfe7ff", Math.min(6, 2 + line.length * 0.04)); } catch (e) {} } }
  function talkTo(role) {
    if (CONV || visiting(role)) return;
    const c = cabinet()[role];
    const ped = OFF.peds[role];
    if (!c || !ped || ped.dead) return;
    const pr = proposal(role);
    if (!pr.line) return;
    const ui = CBZ.campaignUI;
    CONV = { role: role, ped: ped, t: 0 };
    if (!ui || !ui.say) { sayPed(ped, pr.line); CONV = null; return; }
    if (!pr.key) {
      // nothing to decide: he just says it, over his own head
      if (CBZ.sayLines) CBZ.sayLines([{ by: ped, line: pr.line }], null); else sayPed(ped, pr.line);
      CONV.clearAt = 3.2 + pr.line.length * 0.05;
      return;
    }
    const conv = CONV;
    const ask = function (last) {
      if (CONV !== conv) return;               // you walked off mid-sentence
      let pending = null;
      try {
        // an order of state is put to the President as a cinematic decision
        // (campaign_ui.js). He asks as you come up to him, so silence is not
        // a refusal: it leaves the matter on the table, unsaid
        pending = ui.say(c.display, last, [{ id: "yes", dir: "left", label: pr.yes }, { id: "no", dir: "right", label: pr.no }],
          { actor: ped, cinematic: true, silent: status().approval < 30 ? "Think it over." : "Think it over, sir." });
      } catch (e) { pending = null; }
      if (!pending || !pending.then) { CONV = null; return; }
      pending.then(answered);
    };
    // he makes the case in breaths; the ask lands on the reply buttons
    if (CBZ.sayThen) CBZ.sayThen(ped, pr.line, ask); else ask(pr.line);
    function answered(choice) {
      const live = CONV && CONV.role === role;
      CONV = null;
      if (!live || (choice !== "yes" && choice !== "no")) return;
      if (choice === "yes" && (pr.key === "strike" || pr.key === "bunker" || pr.key === "nuke")) {
        pickStrike(pr.key, role, r => remember(choice, r));
        return;
      }
      let r = { ok: false, why: "" };
      if (choice === "yes") {
        r = pressButton(pr.key, { quiet: true }) || r;
        // a refusal is the officer's own sentence, never a system line
        sayPed(ped, r.ok ? (pr.ok || "Yes, sir.") : String(r.why || "It can't be done today."));
      } else {
        // the "no" is remembered: president_staff.js reads it off the
        // "decision" below and it costs this officer's loyalty
        sayPed(ped, pr.nope || "Understood.");
      }
      remember(choice, r);
    }
    function remember(choice, r) {
      const PM = CBZ.politics;
      if (PM && typeof PM.act === "function") {
        try { PM.act("decision", { target: ped, by: "president", ideology: null, institution: role === "general" ? "Army" : role === "police" ? "Police" : role === "bureau" ? "FBI" : null, topic: pr.key, choice: choice, order: choice === "yes" ? pr.key : null, who: role }); } catch (e) {}
      }
      emitEvent("decision", { source: "officer", who: c.display, topic: pr.key, choice: choice, order: choice === "yes" ? pr.key : null, ok: choice === "yes" ? !!r.ok : true });
    }
  }
  function tickOfficers(dt) {
    OFF.clock += dt || 0;
    OFF.t -= dt;
    if (CONV) {
      // he looks at you while he talks; walking off ends the conversation
      const P = CBZ.player, p = CONV.ped;
      CONV.t += dt;
      if (p && p.group && P && P.pos) {
        const dx = P.pos.x - p.pos.x, dz = P.pos.z - p.pos.z;
        p.group.rotation.y = Math.atan2(dx, dz);
        if (dx * dx + dz * dz > 7.5 * 7.5 || p.dead) { if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) CBZ.campaignUI.clearDialogue(); CONV = null; }
      }
      if (CONV && CONV.clearAt && CONV.t > CONV.clearAt) { if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) CBZ.campaignUI.clearDialogue(); CONV = null; }
    }
    if (OFF.t > 0) return;
    OFF.t = 1.0;
    const S = st();
    const P = CBZ.player;
    const r = ROOM.rect;
    // THE TABLE IS SAT BEFORE YOU CAN SEE IT. The officers were posted only
    // inside 42 m on the ground floor: walking up the colonnade they appeared
    // at the table, or, with the windows in view, stayed unseen until you
    // looked away. They take their chairs from past the drawn band (city/
    // peds.js CBZ.pedDrawBand), on any floor, and stand up 40 m further out.
    let near = false, far = true;
    if (P && P.pos && r && seat()) {
      const cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
      const B = CBZ.pedDrawBand ? CBZ.pedDrawBand() : null, R = B ? Math.max(42, B.post) : 42;
      const d = Math.hypot(P.pos.x - cx, P.pos.z - cz);
      near = d < R; far = d > R + 40;
    }
    const st_ = ROOM.stations || [];
    for (let i = 0; i < st_.length; i++) {
      const role = st_[i].role, p = OFF.peds[role];
      if (p && p.dead) {
        // A DEAD OFFICER STAYS DEAD. His place at the table is empty from now on.
        if (S.cabinet && S.cabinet[role] && !S.cabinet[role].dead) {
          S.cabinet[role].dead = true;
          emitEvent("cabinet-death", { role: role, name: p.name });
        }
        OFF.peds[role] = null;
        continue;
      }
      if (near && !p) postOfficer(role);
      else if (far && p) releaseOfficer(role, true);
    }
    speakUp();
  }
  // THE OFFICER WITH SOMETHING FOR YOU SAYS IT. Come to the table and the one
  // who has a decision waiting (his proposal, read off the world) turns and
  // makes the case; the two answers ride on him (campaign_ui.js). Once per
  // matter per day, one officer at a time, 20 s apart.
  function speakUp() {
    const P = CBZ.player;
    if (CONV || !seat() || !P || !P.pos || !onRoomFloor()) return;
    if (CBZ.presSitroom && CBZ.presSitroom.on()) return;       // (the watch has the floor)
    if (OFF.spokeAt != null && OFF.clock - OFF.spokeAt < 20) return;
    const UI = CBZ.campaignUI;
    if (UI && UI.replies && UI.replies()) return;            // somebody is already waiting on an answer
    OFF.raised = OFF.raised || {};
    let best = null, bd = 5.5;
    for (const role in OFF.peds) {
      const p = OFF.peds[role];
      if (!p || p.dead || !p.pos || visiting(role)) continue;
      const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
      if (d >= bd) continue;
      let pr = null; try { pr = proposal(role); } catch (e) { pr = null; }
      if (!pr || !pr.key || !pr.line) continue;
      if (OFF.raised[role] === pr.key + ":" + day()) continue;
      best = { role: role, key: pr.key }; bd = d;
    }
    if (!best) return;
    OFF.raised[best.role] = best.key + ":" + day();
    OFF.spokeAt = OFF.clock;
    talkTo(best.role);
  }

  // ---- THE STATUS — ONE READ OF THE WHOLE PRESIDENCY ---------------------
  // Every number here is READ BACK from the system that owns it, never
  // mirrored into this file's own state: the treasury and approval off the
  // polity record, emergency and scandal off w.politics, tyranny off
  // statecraft, the wall off construction.js. paintBoard() below consumes
  // this same object, so the board in the room and the HUD on the player can
  // never disagree — there is one source and this is it.
  function status() {
    const h = seat();
    const rec = h ? h.rec : null;
    const p = politics();
    const S = st();
    const W = (CBZ.stateWall && CBZ.stateWall.status) ? CBZ.stateWall.status() : null;
    const A = ATT.armed;
    const office = rec && rec.office ? rec.office : null;
    return {
      seat: !!h,
      title: h ? (h.title || null) : null,
      country: rec ? (rec.name || null) : null,
      govType: rec ? (rec.govType || null) : null,
      treasury: rec ? (rec.treasury || 0) : 0,
      approval: clamp(rec ? (rec.approval || 0) : 0, 0, 100),
      emergency: clamp((p && p.emergencyPowers) || 0, 0, 100),
      tyranny: (CBZ.gov && CBZ.gov.tyranny) ? CBZ.gov.tyranny() : 0,
      scandal: (p && p.scandal) || 0,
      day: day(),
      termDay: office && office.termDay != null ? office.termDay : null,
      // THE BALLOT, READ OFF ELECTIONS.JS — never a second race model. See
      // electionInfo() in §6b for exactly which public calls it reads.
      election: electionInfo(),
      impeachDay: S.impeachDay != null ? S.impeachDay : null,
      threat: {
        members: CFG.PRESIDENCY_TERROR ? livingCell().length : 0,
        supply: S.supply | 0,
        intel: !!S.intelKnown,
        armed: !!A,
        target: A && A.at ? (A.at.name || null) : null,
      },
      wall: W ? {
        ordered: !!W.ordered, built: W.built | 0, total: W.total | 0,
        manned: !!W.manned, done: !!W.done,
      } : null,
      raid: RAID.phase || null,
      began: !!S.began, beganDay: S.beganDay,
    };
  }

  // ---- THE MAP PANEL - the country, drawn out of the registries that own it
  // The board used to be six lines of text about places the player has never
  // seen. Half of it is a real top-down schematic now: every walkable region
  // the world registered, the two seats of power govcomplex published, the
  // frontier construction.js is building, the safehouses the Bureau has a
  // thread on, and live markers for the raid you ordered and the attack that
  // is coming. Not one rect is authored here - every one is read back out of
  // the registry that owns it, on the SAME event-driven repaint as the text.
  // THE WALKABLE REGIONS, WHEREVER THE WORLD PUT THEM. The landmass builders
  // are handed the ARENA as their `city`, so on a real world the 100-odd
  // registered regions land on CBZ.city.arena.regions and CBZ.city.regions is
  // an empty array. Read both. (This is worth knowing outside this panel:
  // saltlandsRegion() in section 4 and construction.js's own saltlands() both
  // read only CBZ.city.regions, which is why the wall plan, the safehouses
  // and the Dry Gulch target all come back empty on a booted world.)
  function cityRegions() {
    const A = CBZ.city && CBZ.city.arena;
    const a = (CBZ.city && CBZ.city.regions) || [];
    const b = (A && A.regions) || [];
    return a.length >= b.length ? a : b;
  }
  function mapRects() {
    const out = [];
    const regs = cityRegions();
    for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (!r || !isFinite(r.minX) || !isFinite(r.maxX) || !isFinite(r.minZ) || !isFinite(r.maxZ)) continue;
      if (r.maxX <= r.minX || r.maxZ <= r.minZ) continue;
      // the ground is drawn for every region; only PLACES are lettered (the
      // one rule fullmap.js owns: no road strips, no indexed builder keys)
      // A planned city files several rects under one name with mapLabel off
      // (the big map letters it its own way); here it is lettered once.
      const place = r.metro && !r.road ? Object.assign({}, r, { mapLabel: true }) : r;
      const nm = CBZ.mapPlaceName ? CBZ.mapPlaceName(place) : (r.road || place.mapLabel === false ? "" : String(r.name || ""));
      out.push({ name: nm, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ });
    }
    // one name, one word on the map: the largest rect carrying it keeps it
    const best = {};
    for (const q of out) {
      if (!q.name) continue;
      const area = (q.maxX - q.minX) * (q.maxZ - q.minZ);
      if (!best[q.name] || area > best[q.name].area) best[q.name] = { q: q, area: area };
    }
    for (const q of out) if (q.name && best[q.name].q !== q) q.name = "";
    return out;
  }
  // the frontier line construction.js is actually building on. Its plan is
  // derived from the Saltlands region; read the plan when it is reachable and
  // fall back to the region's own west edge, never to a typed coordinate.
  function wallLine() {
    if (CBZ.stateWall && CBZ.stateWall._plan) {
      try { const P = CBZ.stateWall._plan(); if (P && isFinite(P.x)) return { x: P.x, z0: P.z0, z1: P.z1 }; } catch (e) {}
    }
    const regs = cityRegions();
    for (let i = 0; i < regs.length; i++) {
      const R = regs[i];
      if (R && R.name === "The Saltlands" && isFinite(R.minX)) return { x: R.minX, z0: R.minZ, z1: R.maxZ };
    }
    return null;
  }
  // ---- THE MAP: one painter, two inks. The video wall's map is a screen and
  // the war map on the table is a printed sheet; both ink what mapScene()
  // reads (the ground, the seats of power, the threat, and the war), fitted
  // to their panel by mapFrame(). paintMap returns that frame, so whatever
  // stands ON the printed map (its pins and unit blocks) stands on its symbol.
  const MAPINK = {
    screen: {
      sea: "#070d14", edge: "#2c3a4e", title: "#8fc1ff", land: "rgba(38,60,88,0.55)", landLine: "#31506f", label: "#6f8bab",
      tagBg: "#070d14", wall: "#8b96a6", wallDash: "rgba(139,150,166,0.32)", legend: "#5f708a", north: "#3f5064",
      us: "#58a6ff", them: "#ff5a4e", cell: "#c2652a", seat: "#b99347", bureau: "#7ba2b8", threat: "#d9584e", raid: "#e0a63c",
      font: "monospace",
    },
    print: {
      sea: "#9cb8c5", edge: "#2d2a24", title: "#1d1b18", land: "rgba(80,66,44,0.16)", landLine: "rgba(70,58,40,0.58)", label: "#2e2a21",
      tagBg: "rgba(236,229,206,0.9)", wall: "#4a4f57", wallDash: "rgba(74,79,87,0.45)", legend: "#3a352a", north: "#23211d",
      us: "#1d4f91", them: "#a3302a", cell: "#94461b", seat: "#7c5c16", bureau: "#245770", threat: "#b8322a", raid: "#a86a10",
      font: "Georgia, 'Times New Roman', serif",
      home: "#b5ca8f", foe: "#e0a088", other: "#d4c7a2", border: "#5a5244", warBorder: "#a3302a", grid: "rgba(45,42,36,0.2)",
    },
  };
  function polName(id) {
    const r = id && CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null;
    return (r && r.name) || String(id || "");
  }
  // a nation's capital, as polwar.js keeps it (its anchor when it has no city)
  function capitalOf(id) {
    const PW = CBZ.polwar;
    const c = PW && PW.capitalOf ? PW.capitalOf(id) : null;
    if (c && isFinite(c.cx)) return { x: c.cx, z: c.cz, name: polName(c.id) || polName(id) };
    const a = PW && PW.anchorOf ? PW.anchorOf(id) : null;
    return a && isFinite(a.x) ? { x: a.x, z: a.z, name: polName(id) } : null;
  }
  // the front's line runs across the axis between the capitals, this long each side of its point
  function frontHalf(f) { return clamp(f.len * 0.12, 500, 1500); }
  /* THE WAR AS THE WAR ROOM KNOWS IT, every point read off the system that
     owns it (never a typed coordinate): CBZ.warroom (who we are, who we are
     fighting), polwar.js (the capitals, the war's front, the air stations
     and bunker sites it keeps for the war room), city/frontline.js (where
     the line is today, today's battle), the bunkers standing in the world
     (CBZ.strategicBunkers), and this file's strike log (WARLOG, off the bus).
     The enemy's things only while there is a war; the cell's dug-out only
     once the Bureau has the thread. */
  function warScene() {
    const WR = CBZ.warroom, PW = CBZ.polwar;
    const us = WR && WR.nation ? WR.nation() : null;
    if (!us) return null;
    const foe = WR.enemy ? WR.enemy() : null;
    const S = { us: us, foe: foe, usName: polName(us), foeName: foe ? polName(foe) : null, items: [], front: null, battle: null };
    const add = function (kind, side, x, z, tag, pin, done) {
      if (isFinite(x) && isFinite(z)) S.items.push({ kind: kind, side: side, x: x, z: z, tag: tag || "", pin: pin || null, done: !!done });
    };
    const sideOf = function (owner) { return owner === us ? "us" : owner === foe && foe ? "them" : owner === "cell" ? "cell" : null; };
    const capU = capitalOf(us), capF = foe ? capitalOf(foe) : null;
    if (capU) add("capital", "us", capU.x, capU.z, String(capU.name).toUpperCase(), "flag");
    if (capF) add("capital", "them", capF.x, capF.z, String(capF.name).toUpperCase(), "flag");
    let AS = null;
    try { AS = PW && PW.arsenalState ? PW.arsenalState() : null; } catch (e) { AS = null; }
    const stn = (AS && AS.stations) || {};
    if (stn[us]) add("station", "us", stn[us].x, stn[us].z, "AIR STATION", "pin");
    if (foe && stn[foe]) add("station", "them", stn[foe].x, stn[foe].z, "AIR STATION", "pin");
    const intel = !!st().intelKnown;
    const bunker = function (owner, x, z, breached) {
      const sd = sideOf(owner);
      if (!sd || (sd === "cell" && !intel)) return;
      for (let i = 0; i < S.items.length; i++) { const q = S.items[i]; if (q.kind === "bunker" && Math.abs(q.x - x) < 8 && Math.abs(q.z - z) < 8) return; }
      add("bunker", sd, x, z, breached ? "BUNKER, BREACHED" : "BUNKER", "pin", breached);
    };
    const SB = CBZ.strategicBunkers || [];
    for (let i = 0; i < SB.length; i++) { const b = SB[i]; if (b && b.owner && b.interior) bunker(b.owner, b.interior.cx, b.interior.cz, !!b.breached); }
    // a far bunker stands as its site until somebody comes near it
    const BS = (AS && AS.bunkers) || {};
    for (const k in BS) { const b = BS[k]; if (b && b.owner) bunker(b.owner, b.cx, b.cz, !!b.breached); }
    if (foe && PW && PW.activeWarFor) {
      const w = PW.activeWarFor(us);
      let fp = null;
      try { const sp = w && CBZ.frontline && CBZ.frontline.specFor ? CBZ.frontline.specFor(w, day()) : null; if (sp) fp = { x: sp.x, z: sp.z, where: sp.where || null }; } catch (e) { fp = null; }
      if (!fp && w && w.fronts && w.fronts[0]) fp = { x: w.fronts[0].x, z: w.fronts[0].z, where: null };
      // THE WAR'S ROAD (frontline.js warRoad): from our gate to theirs, in our direction
      const RD = w && CBZ.frontline && CBZ.frontline.warRoad ? CBZ.frontline.warRoad(w.sides[0], w.sides[1]) : null, RG = CBZ.roadGraph;
      if (RD && RG && RG.pathAt) {
        S.road = [];
        for (let q = RD.s0; q < RD.s1; q += 220) { const p = RG.pathAt(RD.P, q); S.road.push({ x: p.x, z: p.z }); }
        const e = RG.pathAt(RD.P, RD.s1); S.road.push({ x: e.x, z: e.z });
        if (w.sides[0] !== us) S.road.reverse();
      }
      if (fp && capU && capF) {
        let dx = capF.x - capU.x, dz = capF.z - capU.z;
        // (the line runs across the road the war is fought on, not across the map)
        if (S.road) { let k = 0, bd = Infinity; for (let i = 0; i < S.road.length; i++) { const d = Math.hypot(S.road[i].x - fp.x, S.road[i].z - fp.z); if (d < bd) { bd = d; k = i; } } const a = S.road[Math.max(0, k - 2)], b = S.road[Math.min(S.road.length - 1, k + 2)]; if (Math.hypot(b.x - a.x, b.z - a.z) > 40) { dx = b.x - a.x; dz = b.z - a.z; } S.frontK = k; }
        const L = Math.hypot(dx, dz) || 1;
        dx /= L; dz /= L;
        S.front = { x: fp.x, z: fp.z, dx: dx, dz: dz, len: L, where: fp.where };
      }
      let fs = null;
      try { fs = CBZ.frontline && CBZ.frontline.status ? CBZ.frontline.status() : null; } catch (e) { fs = null; }
      if (fs && fs.battle && isFinite(fs.battle.x)) S.battle = { x: fs.battle.x, z: fs.battle.z, called: !!fs.battle.called, fell: fs.battle.called ? null : fs.battle.fell };
      if (fs) { S.phase = fs.phase; S.battles = fs.battles; S.order = fs.order; S.units = (fs.columns || []).map(function (c) { return { side: c.mine ? "us" : "them", x: c.x, z: c.z, h: c.h || 0, men: c.men, vehicles: c.vehicles, dead: c.dead, moving: c.moving, contact: c.contact }; }); }
    }
    const LG = st().strikes || [];
    for (let i = 0; i < LG.length; i++) {
      const q = LG[i];
      add(q.nuke ? "nuke" : "strike", q.side === "us" ? "us" : "them", q.x, q.z, (q.nuke ? "NUCLEAR " : "STRIKE ") + (q.hit ? "HIT" : "ORDERED"), "pin", q.hit);
    }
    return S;
  }
  // WHAT IS ON THE MAP, in world metres
  function mapScene(T) {
    const rects = mapRects();
    const mans = mansionSite(), bur = agencySite();
    const marks = [];
    if (mans) marks.push({ x: mans.cx, z: mans.cz, ink: "seat", tag: "MANSION", shape: "seat", pin: "flag", side: "us" });
    if (bur) marks.push({ x: bur.cx, z: bur.cz, ink: "bureau", tag: "BUREAU", shape: "seat", pin: "pin", side: "us" });
    if (T.threat.intel) {
      let sh = [];
      try { sh = safehouses() || []; } catch (e) { sh = []; }
      for (let i = 0; i < sh.length; i++) marks.push({ x: sh[i].cx, z: sh[i].cz, ink: "cell", tag: i ? "" : "SAFEHOUSE", shape: "x" });
    }
    if (T.threat.armed && ATT.armed && ATT.armed.at) marks.push({ x: ATT.armed.at.x, z: ATT.armed.at.z, ink: "threat", tag: "ATTACK", shape: "ring", pin: "pin", side: "cell" });
    if (T.raid && RAID.target) marks.push({ x: RAID.target.x, z: RAID.target.z, ink: "raid", tag: "RAID", shape: "ring" });
    let war = null;
    try { war = warScene(); } catch (e) { war = null; }
    if (war) {
      for (let i = 0; i < war.items.length; i++) {
        const it = war.items[i];
        marks.push({ x: it.x, z: it.z, ink: it.side, tag: it.tag, shape: it.kind, pin: it.pin, side: it.side, done: it.done });
      }
      if (war.battle) marks.push({ x: war.battle.x, z: war.battle.z, ink: "them", tag: war.battle.called ? "THE LAST BATTLE" : "BATTLE", shape: "battle", pin: null, side: "them" });
      // the men, where they are this second: on the screen as the staff's own signs (the table has blocks for them)
      (war.units || []).forEach(function (q) { marks.push({ x: q.x, z: q.z, ink: q.side, tag: q.men + " MEN" + (q.vehicles ? ", " + q.vehicles + " VEH" : ""), shape: "unit", side: q.side, h: q.h, moving: q.moving, live: true }); });
    }
    return { rects: rects, marks: marks, line: (T.wall && T.wall.ordered) ? wallLine() : null, war: war };
  }
  // the panel's projection: everything on the map fits, north up
  function mapFrame(S, X, Y, W, H, print) {
    let b = null;
    const grow = function (x0, z0, x1, z1) {
      if (!isFinite(x0) || !isFinite(z0) || !isFinite(x1) || !isFinite(z1)) return;
      if (!b) b = { x0: x0, z0: z0, x1: x1, z1: z1 };
      else { b.x0 = Math.min(b.x0, x0); b.z0 = Math.min(b.z0, z0); b.x1 = Math.max(b.x1, x1); b.z1 = Math.max(b.z1, z1); }
    };
    for (let i = 0; i < S.rects.length; i++) grow(S.rects[i].minX, S.rects[i].minZ, S.rects[i].maxX, S.rects[i].maxZ);
    for (let i = 0; i < S.marks.length; i++) grow(S.marks[i].x, S.marks[i].z, S.marks[i].x, S.marks[i].z);
    if (S.line) grow(S.line.x, S.line.z0, S.line.x, S.line.z1);
    const f = S.war && S.war.front;
    if (f) { const h = frontHalf(f); grow(f.x - h, f.z - h, f.x + h, f.z + h); }
    if (!b || (b.x1 - b.x0) <= 0 || (b.z1 - b.z0) <= 0) return null;
    const TOP = print ? 12 : 40, BOT = print ? 12 : 26, PAD = print ? 14 : 18;
    const bw = Math.max(1, b.x1 - b.x0), bh = Math.max(1, b.z1 - b.z0);
    const sc = Math.min((W - PAD * 2) / bw, (H - TOP - BOT - PAD) / bh);
    const ox = X + (W - bw * sc) / 2 - b.x0 * sc;
    const oz = Y + TOP + (H - TOP - BOT - bh * sc) / 2 - b.z0 * sc;
    return { sc: sc, ox: ox, oz: oz, box: b, MX: function (x) { return ox + x * sc; }, MZ: function (z) { return oz + z * sc; } };
  }
  // the printed sheet's countries: borders.js's partition (the shapes it has
  // already built: nothing is computed for the map), each country in its
  // tint, the enemy's red; the borders, the war's in red; the names
  function paintCountries(cc, K, MX, MZ, S) {
    let CL = [], BL = [];
    try { CL = CBZ.countryList ? CBZ.countryList(true) || [] : []; BL = CBZ.countryBorders ? CBZ.countryBorders(true) || [] : []; } catch (e) { CL = []; BL = []; }
    const us = S.war ? S.war.us : null, foe = S.war ? S.war.foe : null;
    const path = function (pts, close) {
      cc.beginPath();
      for (let i = 0; i + 1 < pts.length; i += 2) { const px = MX(pts[i]), pz = MZ(pts[i + 1]); if (i) cc.lineTo(px, pz); else cc.moveTo(px, pz); }
      if (close) cc.closePath();
    };
    for (let c = 0; c < CL.length; c++) {
      const C = CL[c];
      cc.fillStyle = C.id === us ? K.home : (foe && C.id === foe) ? K.foe : K.other;
      for (let p = 0; p < (C.polygons || []).length; p++) { path(C.polygons[p], true); cc.fill(); }
    }
    for (let i = 0; i < BL.length; i++) {
      const B = BL[i], war = !!foe && ((B.a === us && B.b === foe) || (B.a === foe && B.b === us));
      cc.strokeStyle = war ? K.warBorder : K.border; cc.lineWidth = war ? 2.4 : 1.1;
      cc.setLineDash(war ? [] : [6, 3, 1.5, 3]);
      for (let l = 0; l < (B.lines || []).length; l++) { path(B.lines[l], false); cc.stroke(); }
    }
    cc.setLineDash([]);
    cc.textAlign = "center"; cc.font = "italic bold 13px " + K.font;
    for (let c = 0; c < CL.length; c++) {
      const C = CL[c]; if (!C.label) continue;
      cc.fillStyle = (foe && C.id === foe) ? "rgba(140,40,34,0.75)" : "rgba(40,38,32,0.62)";
      cc.fillText(String(C.name || C.id).toUpperCase(), MX(C.label.x), MZ(C.label.z) + 26);
    }
    return CL.length;
  }
  // a map symbol at (px, pz), in ink `col`
  function mapSymbol(cc, m, px, pz, col, K) {
    cc.strokeStyle = col; cc.fillStyle = col; cc.lineWidth = 2;
    const ring = function (r) { cc.beginPath(); cc.arc(px, pz, r, 0, Math.PI * 2); cc.stroke(); };
    const dot = function (r) { cc.beginPath(); cc.arc(px, pz, r, 0, Math.PI * 2); cc.fill(); };
    if (m.shape === "seat") { cc.fillRect(px - 5, pz - 5, 10, 10); cc.strokeStyle = K.sea; cc.lineWidth = 1; cc.strokeRect(px - 5, pz - 5, 10, 10); }
    else if (m.shape === "x") { cc.beginPath(); cc.moveTo(px - 5, pz - 5); cc.lineTo(px + 5, pz + 5); cc.moveTo(px + 5, pz - 5); cc.lineTo(px - 5, pz + 5); cc.stroke(); }
    else if (m.shape === "capital") {
      ring(8);
      cc.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.4 : 6; if (i) cc.lineTo(px + Math.cos(a) * r, pz + Math.sin(a) * r); else cc.moveTo(px + Math.cos(a) * r, pz + Math.sin(a) * r); }
      cc.closePath(); cc.fill();
    } else if (m.shape === "station") {
      cc.save(); cc.translate(px, pz); cc.rotate(-0.5);
      cc.fillRect(-10, -2.2, 20, 4.4); cc.fillRect(-2, -2.2, 4, 9);
      cc.restore();
    } else if (m.shape === "bunker") {
      cc.strokeRect(px - 6, pz - 6, 12, 12);
      cc.beginPath(); cc.moveTo(px - 6, pz - 6); cc.lineTo(px + 6, pz + 6); cc.moveTo(px + 6, pz - 6); cc.lineTo(px - 6, pz + 6); cc.stroke();
      if (m.done) { cc.globalAlpha = 0.45; cc.fillRect(px - 6, pz - 6, 12, 12); cc.globalAlpha = 1; }
    } else if (m.shape === "strike" || m.shape === "nuke") {
      const R = m.shape === "nuke" ? 13 : 8;
      if (m.done) {
        cc.beginPath();
        for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, r = i % 2 ? R * 0.45 : R; if (i) cc.lineTo(px + Math.cos(a) * r, pz + Math.sin(a) * r); else cc.moveTo(px + Math.cos(a) * r, pz + Math.sin(a) * r); }
        cc.closePath(); cc.fill();
      } else { cc.setLineDash([3, 3]); ring(R); cc.setLineDash([]); ring(2.5); }
      if (m.shape === "nuke") ring(R + 5);
    } else if (m.shape === "unit") {
      // the infantry's box and cross on a vehicle's wheels, an arrow when it is on the road
      cc.fillStyle = K.sea; cc.fillRect(px - 9, pz - 6, 18, 12); cc.strokeRect(px - 9, pz - 6, 18, 12);
      cc.lineWidth = 1.2; cc.beginPath(); cc.moveTo(px - 9, pz - 6); cc.lineTo(px + 9, pz + 6); cc.moveTo(px + 9, pz - 6); cc.lineTo(px - 9, pz + 6); cc.stroke();
      cc.fillStyle = col; for (const e of [-5, 0, 5]) { cc.beginPath(); cc.arc(px + e, pz + 8.5, 1.6, 0, Math.PI * 2); cc.fill(); }
      if (m.moving) { const ux = Math.sin(m.h || 0), uz = Math.cos(m.h || 0), x1 = px + ux * 24, z1 = pz + uz * 24; cc.lineWidth = 2.4; cc.beginPath(); cc.moveTo(px + ux * 12, pz + uz * 12); cc.lineTo(x1, z1); cc.stroke(); cc.beginPath(); cc.moveTo(x1 + ux * 5, z1 + uz * 5); cc.lineTo(x1 - uz * 4, z1 + ux * 4); cc.lineTo(x1 + uz * 4, z1 - ux * 4); cc.closePath(); cc.fill(); }
    } else if (m.shape === "battle") {
      cc.lineWidth = 2.6;
      cc.beginPath(); cc.moveTo(px - 7, pz - 7); cc.lineTo(px + 7, pz + 7); cc.moveTo(px + 7, pz - 7); cc.lineTo(px - 7, pz + 7); cc.stroke();
      cc.lineWidth = 2; cc.beginPath(); cc.moveTo(px - 9, pz - 3); cc.lineTo(px - 3, pz - 9); cc.moveTo(px + 9, pz - 3); cc.lineTo(px + 3, pz - 9); cc.stroke();
    } else { ring(7); dot(2.5); }
  }
  function paintMap(cc, X, Y, W, H, T, o) {
    o = o || {};
    const PR = !!o.print, K = PR ? MAPINK.print : MAPINK.screen, FONT = K.font;
    const S = o.scene || mapScene(T);
    const F = o.frame || mapFrame(S, X, Y, W, H, PR);
    cc.save();
    cc.beginPath(); cc.rect(X, Y, W, H); cc.clip();
    cc.fillStyle = K.sea; cc.fillRect(X, Y, W, H);
    if (!PR) {
      cc.strokeStyle = K.edge; cc.lineWidth = 2; cc.strokeRect(X + 1, Y + 1, W - 2, H - 2);
      cc.textAlign = "left"; cc.font = "bold 20px " + FONT; cc.fillStyle = K.title;
      cc.fillText("THE COUNTRY", X + 16, Y + 28);
    }
    if (!F) {
      cc.font = "20px " + FONT; cc.fillStyle = K.legend; cc.textAlign = "left";
      cc.fillText("no survey - the world has registered no ground yet", X + 16, Y + 64);
      cc.restore(); return null;
    }
    const MX = F.MX, MZ = F.MZ, sc = F.sc;
    if (PR) {
      S.countries = paintCountries(cc, K, MX, MZ, S);
      // the grid, every 2 km
      cc.strokeStyle = K.grid; cc.lineWidth = 1;
      const g0x = Math.ceil(F.box.x0 / 2000) * 2000, g0z = Math.ceil(F.box.z0 / 2000) * 2000;
      for (let gx = g0x - 4000; MX(gx) < X + W; gx += 2000) { cc.beginPath(); cc.moveTo(MX(gx), Y); cc.lineTo(MX(gx), Y + H); cc.stroke(); }
      for (let gz = g0z - 4000; MZ(gz) < Y + H; gz += 2000) { cc.beginPath(); cc.moveTo(X, MZ(gz)); cc.lineTo(X + W, MZ(gz)); cc.stroke(); }
    }
    // the ground, as the world filed it
    for (let i = 0; i < S.rects.length; i++) {
      const r = S.rects[i];
      const px = MX(r.minX), pz = MZ(r.minZ), pw = (r.maxX - r.minX) * sc, ph = (r.maxZ - r.minZ) * sc;
      cc.fillStyle = K.land; cc.fillRect(px, pz, pw, ph);
      cc.strokeStyle = K.landLine; cc.lineWidth = 1; cc.strokeRect(px + 0.5, pz + 0.5, Math.max(1, pw - 1), Math.max(1, ph - 1));
    }
    cc.textAlign = "center"; cc.font = (PR ? "12px " : "12px ") + FONT; cc.fillStyle = K.label;
    for (let i = 0; i < S.rects.length; i++) {
      const r = S.rects[i];
      const pw = (r.maxX - r.minX) * sc, ph = (r.maxZ - r.minZ) * sc;
      if (!r.name || pw < (PR ? 70 : 92) || ph < (PR ? 22 : 30)) continue;
      cc.fillText(r.name.toUpperCase(), MX((r.minX + r.maxX) / 2), MZ((r.minZ + r.maxZ) / 2) + 4);
    }
    // THE WALL - built sections solid, the rest of the ordered line dashed
    if (S.line) {
      const line = S.line, frac = (T.wall && T.wall.total ? clamp(T.wall.built / T.wall.total, 0, 1) : 0);
      const zA = MZ(line.z0), zB = MZ(line.z1), xw = MX(line.x);
      cc.lineWidth = 3; cc.strokeStyle = K.wall;
      cc.beginPath(); cc.moveTo(xw, zA); cc.lineTo(xw, zA + (zB - zA) * frac); cc.stroke();
      cc.strokeStyle = K.wallDash; cc.setLineDash([5, 6]);
      cc.beginPath(); cc.moveTo(xw, zA + (zB - zA) * frac); cc.lineTo(xw, zB); cc.stroke();
      cc.setLineDash([]);
    }
    // THE FRONT: our line and theirs a hair apart across the axis between the
    // capitals, our teeth toward them, the axis of advance from our capital
    const W0 = S.war;
    if (W0 && W0.front) {
      const f = W0.front, nx = -f.dz, nz = f.dx, hl = frontHalf(f), ux = f.dx, uz = f.dz;
      const at = function (t, off) { return [MX(f.x + nx * hl * t) - ux * off, MZ(f.z + nz * hl * t) - uz * off]; };
      const ln = function (off, col, w) {
        cc.strokeStyle = col; cc.lineWidth = w; cc.beginPath();
        for (let i = 0; i <= 12; i++) { const p = at(-1 + i / 6, off); if (i) cc.lineTo(p[0], p[1]); else cc.moveTo(p[0], p[1]); }
        cc.stroke();
      };
      ln(3, K.us, 3); ln(-3, K.them, 3);
      cc.fillStyle = K.us;
      for (let i = 0; i <= 8; i++) {
        const p = at(-0.9 + i * 0.225, 1);
        cc.beginPath(); cc.moveTo(p[0] - nx * 4, p[1] - nz * 4); cc.lineTo(p[0] + nx * 4, p[1] + nz * 4); cc.lineTo(p[0] + ux * 6, p[1] + uz * 6); cc.closePath(); cc.fill();
      }
      const cap = W0.items.find(function (q) { return q.kind === "capital" && q.side === "us"; });
      if (cap) {
        const x0 = MX(cap.x), z0 = MZ(cap.z), x1 = MX(f.x) - ux * 10, z1 = MZ(f.z) - uz * 10;
        cc.lineWidth = 2; cc.setLineDash([7, 5]);
        if (W0.road) {                                                     // our stretch of it in our ink, theirs in theirs
          const k = W0.frontK || 0;
          for (const half of [[0, k, K.us], [k, W0.road.length - 1, K.them]]) { cc.strokeStyle = half[2]; cc.beginPath(); for (let i = half[0]; i <= half[1]; i++) { const px = MX(W0.road[i].x), pz = MZ(W0.road[i].z); if (i > half[0]) cc.lineTo(px, pz); else cc.moveTo(px, pz); } cc.stroke(); }
        } else { cc.strokeStyle = K.us; cc.beginPath(); cc.moveTo(x0, z0); cc.lineTo(x1, z1); cc.stroke(); }
        cc.strokeStyle = K.us; cc.setLineDash([]);
        cc.beginPath(); cc.moveTo(x1 + ux * 2, z1 + uz * 2); cc.lineTo(x1 - ux * 9 + nx * 6, z1 - uz * 9 + nz * 6); cc.lineTo(x1 - ux * 9 - nx * 6, z1 - uz * 9 - nz * 6); cc.closePath(); cc.fill();
      }
    }
    // the marks and their tags. Two can land on the same 30 m of desert, so a
    // tag steps UP until it clears every tag already placed.
    cc.font = (PR ? "bold 13px " : "bold 12px ") + FONT; cc.textAlign = "center";
    const taken = [];
    const placeTag = function (px, pz, text, hex) {
      const tw = cc.measureText(text).width + 6, th = 14;
      let ty = pz - 22, tries = 0;
      for (; tries < 6; tries++) {
        let hit = false;
        for (let k = 0; k < taken.length; k++) {
          const q = taken[k];
          if (px + tw / 2 > q.x0 && px - tw / 2 < q.x1 && ty + th > q.y0 && ty < q.y1) { hit = true; break; }
        }
        if (!hit) break;
        ty -= th + 2;
      }
      if (tries >= 6) return;
      taken.push({ x0: px - tw / 2, x1: px + tw / 2, y0: ty, y1: ty + th });
      cc.fillStyle = K.tagBg; cc.fillRect(px - tw / 2, ty, tw, th);
      cc.fillStyle = hex; cc.fillText(text, px, ty + 11);
    };
    // every symbol first, then every tag over them (in a crowd of symbols a
    // later one printed over an earlier one's name). A sheet of paper does not
    // move: the men on it are the blocks (warMapUnits)
    for (let i = 0; i < S.marks.length; i++) {
      const m = S.marks[i]; if (PR && m.live) continue;
      m.px = MX(m.x); m.pz = MZ(m.z);
      mapSymbol(cc, m, m.px, m.pz, K[m.ink] || K.label, K);
    }
    if (W0 && W0.front) placeTag(MX(W0.front.x), MZ(W0.front.z) - 8, "FRONT" + (W0.front.where ? ", " + String(W0.front.where).toUpperCase() : ""), K.them);
    for (let i = 0; i < S.marks.length; i++) { const m = S.marks[i]; if (m.tag && !(PR && m.live)) placeTag(m.px, m.pz, m.tag, K[m.ink] || K.label); }
    if (!PR) {
      // the legend - what the colours on this map mean
      cc.textAlign = "left"; cc.font = "12px " + FONT;
      const key = [[K.seat, "seat of power"], [K.wall, "the wall"], [K.cell, "safehouse"], [K.threat, "live threat"]];
      if (W0 && W0.foe) key.push([K.them, "the enemy"]);
      let lx = X + 16;
      for (let i = 0; i < key.length; i++) {
        cc.fillStyle = key[i][0]; cc.fillRect(lx, Y + H - 18, 9, 9);
        cc.fillStyle = K.legend; cc.fillText(key[i][1], lx + 14, Y + H - 10);
        lx += 16 + cc.measureText(key[i][1]).width + 20;
      }
      cc.textAlign = "right"; cc.fillStyle = K.north; cc.font = "bold 13px " + FONT;
      cc.fillText("N ↑", X + W - 14, Y + 28);
    }
    cc.restore();
    return F;
  }

  // THE WAR IN ONE LINE: who is where, what is left of it, what it has cost, how much each country can still stand
  function warLine() {
    let W = null; try { W = warScene(); } catch (e) { W = null; }
    const PW = CBZ.polwar, w = W && W.foe && PW && PW.activeWarFor ? PW.activeWarFor(W.us) : null;
    if (!w) return "WAR        none";
    const of = function (side) { return (W.units || []).reduce(function (o, q) { if (q.side === side) { o.men += q.men; o.veh += q.vehicles; } return o; }, { men: 0, veh: 0 }); }, a = of("us"), b = of("them");
    const what = W.phase === "fight" ? "FIGHTING NOW" : W.phase === "march" ? (W.battles ? "moving up" : "both columns on the road") : W.phase === "rest" ? "quiet" : "the army is getting ready";
    const dead = function (id) { const m = PW.militaryOf(id); return (m && m.warDead) || 0; }, tired = function (id) { return Math.min(99, Math.round(w.fatigue[id] || 0)); }, now = W.battle && W.battle.fell;
    return "WAR        " + what + (W.order ? ", ordered to " + W.order : "") + ": " + a.men + " men and " + a.veh + " vehicles against " + b.men + " and " + b.veh + ", dead " + (dead(W.us) + (now ? now.red : 0)) + " to " + (dead(W.foe) + (now ? now.blue : 0)) + ", weary " + tired(W.us) + "% to " + tired(W.foe) + "%";
  }
  // ---- the board - painted on events, never per frame --------------------
  // the wall paints itself when it is next drawn (core/texfree.js paintWith):
  // a situation room nobody is in holds no 4 MB canvas
  function paintBoard() {
    const b = ROOM.board;
    if (!b) return;
    if (b.paintWith) b.paintWith(paintBoardNow);
    else paintBoardNow();
  }
  function paintBoardNow() {
    const b = ROOM.board;
    if (!b) return;
    // (the President game: the wall shows the world that game is played in; city/president_sitroom.js)
    if (CBZ.presSitroom && CBZ.presSitroom.paint(b)) return;
    const h = seat();
    const rec = h ? h.rec : countryRecAny();
    const T = status();
    const cc = b.cc;
    const COLW = 1440;   // the text column. The map is height-limited and
                         // square, so extra panel width would only be margin.
    function fit(text, maxW) {
      let t = String(text);
      if (cc.measureText(t).width <= maxW) return t;
      while (t.length > 1 && cc.measureText(t + "\u2026").width > maxW) t = t.slice(0, -1);
      return t + "\u2026";
    }
    cc.fillStyle = "#0b1018"; cc.fillRect(0, 0, b.w, b.h);
    cc.strokeStyle = "#2c3a4e"; cc.lineWidth = 3; cc.strokeRect(6, 6, b.w - 12, b.h - 12);
    cc.textAlign = "left";
    cc.fillStyle = "#8fc1ff"; cc.font = "bold 34px monospace";
    cc.fillText(fit(T.country ? String(T.country).toUpperCase() + "   " + String(T.govType || "").toUpperCase()
      : (rec ? String(rec.name).toUpperCase() + "   " + String(rec.govType || "").toUpperCase() : "NO COUNTRY"), COLW - 56), 28, 52);
    cc.font = "22px monospace"; cc.fillStyle = "#d8e2f2";
    const S = st();
    const W = CBZ.stateWall && CBZ.stateWall.status ? CBZ.stateWall.status() : null;
    const threat = CFG.PRESIDENCY_TERROR
      ? (T.threat.members + " known members, supply " + T.threat.supply + (T.threat.intel ? ", safehouse marked" : ", no intel")
         + (T.threat.armed ? ", ATTACK ARMED ON " + String(T.threat.target || "an unknown target").toUpperCase() : ""))
      : "quiet";
    const lines = [
      "TREASURY   " + money(T.treasury),
      "APPROVAL   " + Math.round(T.approval) + "% in the latest poll",
      "EMERGENCY  " + (T.emergency > 0 ? Math.round(T.emergency) + "% of emergency powers in force" : "none declared"),
      "THREAT     " + threat,
      "THE WALL   " + (T.wall ? (T.wall.ordered ? T.wall.built + "/" + T.wall.total + " sections, " + (T.wall.manned ? "gaps manned" : "gaps open") + (W && W.breaches ? ", " + W.breaches + " breached" : "") : "not ordered") : "no machinery"),
      warLine(),
      "BUREAU     " + (T.raid ? ("raid " + T.raid) : (S.raidsOrdered ? S.raidsWon + " won / " + S.raidsLost + " lost" : "standing by")),
    ];
    for (let i = 0; i < lines.length; i++) if (lines[i]) cc.fillText(fit(lines[i], COLW - 56), 28, 104 + i * 40);
    cc.fillStyle = "#5f708a"; cc.font = "20px monospace";
    cc.fillText(fit("DAY " + T.day + (T.seat
      ? " ,  TERM ENDS " + (T.termDay != null ? "DAY " + T.termDay : "none") + (T.impeachDay != null ? " ,  IMPEACHMENT VOTE DAY " + T.impeachDay : "")
      : " ,  YOU DO NOT HOLD THE SEAT"), COLW - 56), 28, b.h - 28);
    try { paintMap(cc, COLW + 12, 20, b.w - COLW - 32, b.h - 40, T); } catch (e) {}
    b.paint();
  }

  /* ---- THE WAR MAP (THE WAR ROOM). The war is ordered from the table: the
     red phones and the map at its head (wireZones). The map is a printed
     sheet of the real country and the real war, inked by the one painter
     above (paintMap, print ink: the countries, the enemy and his capital, the
     front, both air stations, the bunkers we know, the strikes on the log,
     the seats, the threat), mounted on a board, held at its corners by brass
     weights, a steel rule and dividers on it (srWarMapBoard, in the room's
     mesh). Its pins and unit blocks stand where their symbols are printed.
     Between those stand the blocks: the two armies themselves, twelve men to a
     block, where they are this minute (warMapUnits).
     It is painted and pinned again on the war's events (WARMAP_EVENTS on this
     file's bus), on a new day and when the room is built, never per frame;
     the canvas itself is painted when it is next drawn (core/texfree.js), so
     a war map nobody looks at holds no canvas. */
  const WMAP = { CW: 720, CH: 988, MW: 0.86, ML: 1.18, AREA: { X: 22, Y: 126, W: 676, H: 676 } };
  const WARMAP_EVENTS = {
    "war-declared": 1, "war-ended": 1, "airstrike-ordered": 1, "airstrike": 1, "nuke-launched": 1, "nuke": 1,
    "bunker-built": 1, "bunker-strike-ordered": 1, "bunker-strike": 1, "leader-killed": 1, "aircraft-delivered": 1,
    "battle-started": 1, "battle-ended": 1, "column-left": 1, "attack-armed": 1, "attack": 1, "raid": 1, "sworn": 1, "order": 1, "cell-death": 1,
  };
  let warMapDirty = false;
  // THE STRIKE LOG: every strike ordered by us or on us, and whether it has
  // landed (the last twelve, saved with the presidency)
  function logStrike(evt, p) {
    if (!p || !isFinite(p.x) || !isFinite(p.z)) return;
    const WR = CBZ.warroom, us = WR && WR.nation ? WR.nation() : null;
    if (!us || (p.attacker !== us && p.nation !== us)) return;
    const S = st(), L = S.strikes || (S.strikes = []);
    const nuke = evt === "nuke-launched" || evt === "nuke";
    const hit = evt === "airstrike" || evt === "nuke" || evt === "bunker-impact";
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i];
      if (q.hit || !!q.nuke !== nuke) continue;
      if (q.sortie ? q.sortie !== p.sortie : Math.abs(q.x - p.x) >= 6 || Math.abs(q.z - p.z) >= 6) continue;
      if (hit) { q.hit = true; q.x = Math.round(p.x); q.z = Math.round(p.z); }
      return;
    }
    L.push({ sortie:p.sortie, x: Math.round(p.x), z: Math.round(p.z), side: p.attacker === us ? "us" : "them", nuke: nuke, hit: hit, day: day() });
    while (L.length > 12) L.shift();
  }
  onEvent("*", function (p, evt) {
    if ((evt === "sortie-lost" || evt === "sortie-cancelled") && p?.sortie) {
      const S = st();
      if (S.strikes) S.strikes = S.strikes.filter(q => q.hit || q.sortie !== p.sortie);
      warMapDirty = true;
    }
    if (evt === "airstrike-ordered" || evt === "airstrike" || evt === "nuke-launched" || evt === "nuke" || evt === "bunker-strike-ordered" || evt === "bunker-impact") {
      try { logStrike(evt, p); } catch (e) {}
    }
    if (WARMAP_EVENTS[evt] || evt === "bunker-impact") warMapDirty = true;
  });
  // THE BOARD THE SHEET IS MOUNTED ON, and what lies on it. P: a pen at the
  // map's centre, f toward the head of the table (the President reads it
  // the right way up from his chair); top: the table's top
  function srWarMapBoard(P, top) {
    const MW = WMAP.MW, ML = WMAP.ML, y1 = top + 0.005;
    srBx(P, 0xe6e1d4, -MW / 2, MW / 2, top, y1, -ML / 2, ML / 2);                                   // 5 mm of card and foam
    srBx(P, 0xc9c2b0, -MW / 2 - 0.0006, MW / 2 + 0.0006, top + 0.0016, top + 0.0034, -ML / 2 - 0.0006, ML / 2 + 0.0006);   // the foam showing at its edges
    // brass weights on its corners, a knob on each
    const WT = [[0, 0], [0.026, 0], [0.027, 0.004], [0.026, 0.017], [0.02, 0.021], [0.008, 0.023], [0.0065, 0.03], [0.0095, 0.035], [0.008, 0.041], [0, 0.042]];
    for (const sa of [-1, 1]) for (const sf of [-1, 1]) P.lathe(0xb08a3c, "srmapweight", WT, sa * (MW / 2 - 0.038), y1, sf * (ML / 2 - 0.038), 12);
    // a 50 cm steel rule with its centimetres
    const R = srPiece(P, MW * 0.2, y1, ML * 0.3, 0.42);
    R.box(0xb7bcc2, -0.015, 0.015, 0, 0.0012, -0.25, 0.25);
    for (let i = 0; i <= 50; i++) {
      if (i % 5 && i % 2) continue;
      const v = -0.245 + i * 0.0098, L = i % 10 === 0 ? 0.012 : i % 5 === 0 ? 0.008 : 0.005;
      R.box(0x2a2c2f, 0.015 - L, 0.0148, 0.0012, 0.0015, v - 0.0004, v + 0.0004);
    }
    // the dividers, lying open: two steel legs from the hinge, its head, the handle
    const hA = -MW * 0.3, hF = ML * 0.34;
    for (const p of [[hA + 0.135, hF - 0.045], [hA + 0.125, hF + 0.035]]) P.rod(0xc3c9cf, hA, y1 + 0.004, hF, p[0], y1 + 0.0016, p[1], 0.0022, 8);
    P.cyl(0xc3c9cf, hA, y1 + 0.001, hF, 0.008, 0.008, 0.006, 16);
    P.rod(0x8d949c, hA, y1 + 0.006, hF, hA - 0.03, y1 + 0.006, hF - 0.003, 0.0032, 10);
  }
  // a map pin: the steel needle into the board, the head, and on a flag pin
  // a little flag with its white band; (a, f) on the sheet, y its face
  function srPin(P, a, y, f, col, flag) {
    P.rod(0xb9bfc5, a, y - 0.003, f, a, y + 0.04, f, 0.0009, 6);
    P.ball(col, a, y + 0.043, f, 0.0046, 0.0046, 0.0046, 8);
    if (flag) {
      P.box(col, a + 0.0135, y + 0.02, f, 0.026, 0.016, 0.0007);
      P.box(0xf2efe6, a + 0.0135, y + 0.0255, f, 0.026, 0.0035, 0.0009);
    }
  }
  // a unit block: a painted wooden block, its white label and the unit's cross
  function srBlock(P, a, y, f, psi, col) {
    const Q = srPiece(P, a, y, f, psi);
    Q.box(col, -0.013, 0.013, 0, 0.011, -0.008, 0.008);
    Q.box(0xf1ede2, -0.0095, 0.0095, 0.011, 0.0116, -0.0055, 0.0055);
    for (const e of [-1, 1]) P.box(col, a, y + 0.0116, f, 0.017, 0.0005, 0.0013, psi + e * 0.52);
  }
  function warMapBuild(grp, at, yaw, y) {
    const M = { CW: WMAP.CW, CH: WMAP.CH, MW: WMAP.MW, ML: WMAP.ML, x: at.x, z: at.z, yaw: yaw, y: y, area: WMAP.AREA,
      scene: null, frame: null, T: null, war: null, paints: 0, refreshes: 0, pinned: 0, countries: 0, face: null, pins: null };
    M.tex = canvasTexLive(M.CW, M.CH);
    M.tex.tex.anisotropy = 4;                  // read at a slant across the table: keep its print sharp
    // (the room's light runs about 15% over a lit colour: the sheet is printed to land as paper)
    // The sheet already clears the board. A slope bias can pull the paper
    // over the low unit markers when looking across it from a seat.
    M.mat = new THREE.MeshLambertMaterial({ color: 0xdedede, map: M.tex.tex, polygonOffset: true, polygonOffsetUnits: -2 });
    // the printed face: one quad on the board, the sheet's top away from the head
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const W = function (a, f) { return [at.x + a * c + f * s, y, at.z - a * s + f * c]; };
    const hw = M.MW / 2, hl = M.ML / 2;
    const P0 = W(-hw, -hl), P1 = W(hw, -hl), P2 = W(hw, hl), P3 = W(-hw, hl);
    const up = (P1[2] - P0[2]) * (P2[0] - P0[0]) - (P1[0] - P0[0]) * (P2[2] - P0[2]) > 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P0.concat(P1, P2, P3), 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    geo.setIndex(up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geo.computeBoundingSphere();
    M.face = new THREE.Mesh(geo, M.mat);
    M.face.name = "situation-room-war-map";
    M.face.userData.mover = true;              // a live picture: no static bake takes it
    M.face.matrixAutoUpdate = false; M.face.updateMatrix();
    grp.add(M.face);
    M.pins = new THREE.Group();
    M.pins.name = "situation-room-war-pins";
    M.pins.userData.mover = true;
    grp.add(M.pins);
    ROOM.warMap = M;
    warMapRefresh();
    return M;
  }
  // what the map shows now: read the scene once, pin it, and paint the sheet
  // from that same read when it is next drawn
  function warMapRefresh() {
    const M = ROOM.warMap;
    warMapDirty = false;
    if (!M) return;
    const T = status();
    M.T = T;
    M.scene = mapScene(T);
    M.frame = mapFrame(M.scene, M.area.X, M.area.Y, M.area.W, M.area.H, true);
    M.war = M.scene.war ? M.scene.war.foe || null : null;
    try { M.countries = CBZ.countryList ? (CBZ.countryList(true) || []).length : 0; } catch (e) { M.countries = 0; }
    M.refreshes++;
    warMapPins(M);
    M.unitSig = null; warMapUnits(M);
    if (M.tex.paintWith) M.tex.paintWith(function () { paintWarSheet(M); });
    else { paintWarSheet(M); M.tex.paint(); }
  }
  function warMapPins(M) {
    for (let i = M.pins.children.length - 1; i >= 0; i--) { const o = M.pins.children[i]; M.pins.remove(o); if (o.geometry) o.geometry.dispose(); }
    M.pinned = 0;
    const GR = CBZ.govRooms;
    if (!GR || !GR.pen || !GR.flush || !M.frame) return;
    const B = { group: M.pins }, Y0 = ROOM.floorY || 0, P = GR.pen(B, M.x, Y0, M.z, M.yaw), y = M.y - Y0, F = M.frame;
    // canvas pixels -> the sheet (a = across it, f = down it toward the head)
    const toMap = function (px, pz) { return [(px / M.CW - 0.5) * M.MW, (pz / M.CH - 0.5) * M.ML]; };
    const onSheet = function (q) { return Math.abs(q[0]) < M.MW / 2 - 0.025 && Math.abs(q[1]) < M.ML / 2 - 0.025; };
    const COL = { us: 0x2a5ea8, them: 0xb3352c, cell: 0x9a4b1c, seat: 0xc9a45a, bureau: 0x2c6a86, threat: 0xb3352c, raid: 0xc28a1c };
    // one pin to a place: where symbols crowd (a capital, its air station and
    // its bunker print within a centimetre or two) the first in this order
    // takes the pin and the rest stay printed
    const RANK = { capital: 0, seat: 1, station: 2, bunker: 3, nuke: 4, strike: 5 };
    const marks = M.scene.marks.filter(function (m) { return !!m.pin; })
      .sort(function (p, q) { return (RANK[p.shape] != null ? RANK[p.shape] : 6) - (RANK[q.shape] != null ? RANK[q.shape] : 6); });
    const placed = [];
    for (let i = 0; i < marks.length; i++) {
      const m = marks[i], px = F.MX(m.x), pz = F.MZ(m.z), q = toMap(px, pz);
      if (!onSheet(q)) continue;
      let near = false;
      for (let k = 0; k < placed.length; k++) if (Math.hypot(placed[k][0] - px, placed[k][1] - pz) < 16) { near = true; break; }
      if (near) continue;
      placed.push([px, pz]);
      srPin(P, q[0], y, q[1], COL[m.ink] || COL.us, m.pin === "flag");
      M.pinned++;
    }
    GR.flush(null, { b: B });
    for (let i = 0; i < M.pins.children.length; i++) M.pins.children[i].name = "situation-room-war-pins-mesh";
  }
  /* THE BLOCKS ARE THE ARMY: one to every twelve men, standing where those men
     are (city/frontline.js status), in file on the road, abreast in a fight.
     The staff shifts them every few seconds while the President is in the
     room; a side that is losing has fewer of them each time he looks. */
  function warMapUnits(M) {
    const GR = CBZ.govRooms, W0 = M.scene && M.scene.war; if (!GR || !GR.pen || !GR.flush || !M.frame || !M.pins) return;
    let U = []; try { const L = W0 && W0.foe ? warScene() : null; U = (L && L.units) || []; } catch (e) { U = []; }
    const F = M.frame, toMap = function (px, pz) { return [(px / M.CW - 0.5) * M.MW, (pz / M.CH - 0.5) * M.ML]; };
    const at = [], key = [];
    U.forEach(function (q) {
      if (!(q.men > 0) && !(q.vehicles > 0)) return;
      // on the road in file behind its lead; at the front abreast, ours on our side of it and theirs on theirs
      const f0 = W0.front, road = q.moving || !f0, n = clamp(Math.ceil(q.men / 12), 1, 6), p = toMap(F.MX(q.x), F.MZ(q.z)), ux = road ? Math.sin(q.h) : f0.dx, uz = road ? Math.cos(q.h) : f0.dz, off = road ? 0 : q.side === "us" ? -0.013 : 0.013;
      for (let k = 0; k < n; k++) {
        const b = road ? -k * 0.021 : off, a = road ? 0 : k - (n - 1) / 2, x = p[0] + ux * b - uz * a * 0.03, f = p[1] + uz * b + ux * a * 0.03;
        if (Math.abs(x) < M.MW / 2 - 0.02 && Math.abs(f) < M.ML / 2 - 0.02) { at.push([x, f, Math.atan2(-ux, uz), q.side]); key.push(Math.round(x * 250) + "," + Math.round(f * 250) + q.side); }
      }
    });
    const sig = key.join(" "); if (sig === M.unitSig) return; M.unitSig = sig;
    if (!M.units) { M.units = new THREE.Group(); M.units.name = "situation-room-war-units"; M.units.userData.mover = true; (M.pins.parent || ROOM.group).add(M.units); }
    for (let i = M.units.children.length - 1; i >= 0; i--) { const o = M.units.children[i]; M.units.remove(o); if (o.geometry) o.geometry.dispose(); }
    if (!at.length) return;
    const B = { group: M.units }, Y0 = ROOM.floorY || 0, P = GR.pen(B, M.x, Y0, M.z, M.yaw), y = M.y - Y0;
    for (let i = 0; i < at.length; i++) srBlock(P, at[i][0], y, at[i][1], at[i][2], at[i][3] === "us" ? 0x2a5ea8 : 0xb3352c);
    GR.flush(null, { b: B });
  }
  // THE SHEET: the paper, its classification, the title block, the map in
  // its ruled frame with the north point and the scale, the key under it
  function paintWarSheet(M) {
    M.paints++;
    const cc = M.tex.cc, W = M.CW, H = M.CH, K = MAPINK.print, FONT = K.font, A = M.area, T = M.T || status(), S = M.scene;
    cc.save();
    cc.fillStyle = "#ece4cc"; cc.fillRect(0, 0, W, H);
    let sd = 7121;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    cc.fillStyle = "rgba(120,100,60,0.06)";
    for (let i = 0; i < 900; i++) cc.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1);
    cc.textAlign = "center"; cc.fillStyle = "#b02a23"; cc.font = "bold 17px " + FONT;
    cc.fillText("TOP SECRET", W / 2, 24); cc.fillText("TOP SECRET", W / 2, H - 10);
    const war = S && S.war, foe = war && war.foe;
    cc.fillStyle = K.title; cc.font = "bold 26px " + FONT;
    cc.fillText(String((T && T.country) || (war && war.usName) || "The Country").toUpperCase(), W / 2, 60);
    cc.font = "16px " + FONT;
    cc.fillText("SITUATION MAP  ·  DAY " + (T && T.day != null ? T.day : day()), W / 2, 84);
    cc.font = "bold 17px " + FONT; cc.fillStyle = foe ? K.them : K.us;
    cc.fillText(foe ? "AT WAR WITH " + String(war.foeName).toUpperCase() : "AT PEACE", W / 2, 110);
    if (S) paintMap(cc, A.X, A.Y, A.W, A.H, T, { print: true, scene: S, frame: M.frame });
    cc.strokeStyle = K.edge; cc.lineWidth = 2.5; cc.strokeRect(A.X, A.Y, A.W, A.H);
    cc.lineWidth = 0.8; cc.strokeRect(A.X - 6, A.Y - 6, A.W + 12, A.H + 12);
    // the north point
    const nx = A.X + A.W - 34, ny = A.Y + 44;
    cc.fillStyle = K.north; cc.beginPath(); cc.moveTo(nx, ny - 22); cc.lineTo(nx + 8, ny + 6); cc.lineTo(nx, ny); cc.lineTo(nx - 8, ny + 6); cc.closePath(); cc.fill();
    cc.font = "bold 15px " + FONT; cc.textAlign = "center"; cc.fillText("N", nx, ny + 24);
    // the scale
    if (M.frame) {
      const km = M.frame.sc * 5000 > 220 ? 2 : 5, L = M.frame.sc * km * 1000, sx = A.X + 18, sy = A.Y + A.H - 22;
      cc.fillStyle = "rgba(236,228,204,0.85)"; cc.fillRect(sx - 8, sy - 20, L + 70, 32);
      for (let i = 0; i < 4; i++) { cc.fillStyle = i % 2 ? "#ece4cc" : K.edge; cc.fillRect(sx + i * L / 4, sy, L / 4, 6); }
      cc.strokeStyle = K.edge; cc.lineWidth = 1; cc.strokeRect(sx, sy, L, 6);
      cc.fillStyle = K.edge; cc.font = "12px " + FONT; cc.textAlign = "left";
      cc.fillText("0", sx - 3, sy - 4); cc.fillText(km + " km", sx + L - 8, sy - 4);
    }
    // the key
    const KEY = [
      ["capital", "us", "our capital"], ["capital", "them", "enemy capital"], ["seat", "seat", "seat of government"],
      ["station", "us", "air station"], ["bunker", "us", "bunker"], ["front", "them", "the front"],
      ["strike", "us", "strike ordered"], ["strike", "us", "strike landed", true],
    ];
    cc.font = "14px " + FONT; cc.textAlign = "left";
    const ky = A.Y + A.H + 34;
    for (let i = 0; i < KEY.length; i++) {
      const k = KEY[i], kx = A.X + 18 + (i % 2) * (A.W / 2), yy = ky + Math.floor(i / 2) * 30;
      if (k[0] === "front") {
        cc.fillStyle = K.us; cc.fillRect(kx - 10, yy - 5, 22, 3);
        cc.fillStyle = K.them; cc.fillRect(kx - 10, yy + 1, 22, 3);
      } else mapSymbol(cc, { shape: k[0], done: !!k[3] }, kx, yy, K[k[1]] || K.label, K);
      cc.fillStyle = K.legend; cc.fillText(k[2], kx + 22, yy + 5);
    }
    cc.restore();
  }

  // ============================================================
  //  §4  THE CELL — the sand city's terrorist org.
  // ============================================================
  const CELL_ID = "cell";
  let _cellDeclared = false;
  function declareCell() {
    if (_cellDeclared || !CFG.PRESIDENCY_TERROR) return _cellDeclared;
    if (!CBZ.factions || !CBZ.factions.declare) return false;
    if (CBZ.factions.exists && CBZ.factions.exists(CELL_ID)) { _cellDeclared = true; return true; }
    try {
      CBZ.factions.declare({
        id: CELL_ID, name: "Sons of the Dune", short: "SotD", kind: "cell",
        color: 0xc2652a, wage: 0, heat: 2.2,
        // militia.js's hostileTo:["cell"] and admission test were written
        // against this id before it existed — declaring it turns those
        // gates live. The army and the Bureau hate them back.
        hostileTo: ["police", "army", "agency"],
        // EVERY RUNG IS A VERB (the law, applied to the enemy): a Runner
        // moves supply across the frontier, a Bomber can be the one who
        // walks into the market, the Emir schedules — no living holder of
        // "attack" means no attacks (see tickCellDay), which is what makes
        // decapitation a strategy instead of a stat.
        ranks: [
          { key: "sympathizer", pip: "Sympathizer" },
          { key: "runner", pip: "Runner", grants: ["resupply"] },
          { key: "bomber", pip: "Bomber", grants: ["attack"] },
          { key: "emir", pip: "Emir", locked: true, grants: ["attack", "plan"] },
        ],
        // an embodied member's rank lives on the ped, never mirrored here
        rankField: "_cellRank",
        npcTag: { field: "organization", value: "cell" },
        admission: { test: function () { return "They do not take outsiders. Least of all you."; } },
        lore: "An insurgent cell out of the Saltlands. Their supply walks across the frontier at night.",
      });
      _cellDeclared = true;
    } catch (e) { _cellDeclared = false; }
    return _cellDeclared;
  }
  // ROSTER — real ledger identities (officials.js's mintIdentity shape via
  // cityPedStash: parked pages, nameKnown, real names off the seeded
  // stream). The roster is what the Bureau board counts, what a raid kills
  // or arrests, and what rank-liveness is asked of.
  const ROSTER_RANKS = ["emir", "bomber", "bomber", "runner", "runner", "runner", "sympathizer", "sympathizer", "sympathizer"];
  function seedRoster() {
    const S = st();
    if (S.rosterSeeded || !CFG.PRESIDENCY_TERROR || !CBZ.cityPedStash) return;
    const stream = CBZ.seedStream ? CBZ.seedStream("presidency:cell") : rng;
    for (let i = 0; i < CELL_ROSTER; i++) {
      const gender = stream() < 0.7 ? "m" : "f";
      const name = CBZ.cityMintName ? CBZ.cityMintName(stream, gender) : ("Cell Member " + (i + 1));
      const obj = {
        _parked: true, nameKnown: true, kind: "civilian", archetype: "thug",
        name: name, gender: gender, job: "quarry worker", wealth: 0.2, aggr: 0.85,
        cash: 40 + Math.round(stream() * 200),
      };
      try { CBZ.cityPedStash(obj); } catch (e) {}
      S.roster.push({ sid: obj._sid || ("cell_" + i), name: name, rank: ROSTER_RANKS[i] || "sympathizer", dead: false, held: false });
    }
    S.rosterSeeded = true;
  }
  function livingCell() {
    const S = st(); const out = [];
    for (let i = 0; i < S.roster.length; i++) { const m = S.roster[i]; if (m && !m.dead && !m.held) out.push(m); }
    return out;
  }
  function cellCanAttack() {
    const live = livingCell();
    for (let i = 0; i < live.length; i++) if (live[i].rank === "bomber" || live[i].rank === "emir") return true;
    return false;
  }
  function cellCanRun() {
    const live = livingCell();
    for (let i = 0; i < live.length; i++) if (live[i].rank === "runner" || live[i].rank === "emir") return true;
    return false;
  }

  // ---- the Saltlands + safehouses ---------------------------------------
  function saltlandsRegion() {
    // The landmass builders are handed the ARENA as their `city`, so every
    // registered region lives on CBZ.city.arena.regions and CBZ.city.regions
    // is empty on a booted world. Reading only the latter is why the wall
    // answered "the Saltlands never registered", safehouses() was empty and
    // the Dry Gulch target never fired. cityRegions() reads both ledgers.
    const regs = cityRegions();
    for (let i = 0; i < regs.length; i++) {
      const r = regs[i];
      if (r && r.name === "The Saltlands" && r.minX != null) return r;
    }
    return null;
  }
  let _safehouses = null;
  function safehouses() {
    if (_safehouses && _safehouses.length) return _safehouses;
    const R = saltlandsRegion();
    const A = CBZ.city && CBZ.city.arena;
    if (!R || !A) return [];
    const cands = [];
    const lots = (A.lots || []).concat(A.shopLots || []);
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      if (!l || l.cx == null || !l.building) continue;
      if (l.cx < R.minX || l.cx > R.maxX || l.cz < R.minZ || l.cz > R.maxZ) continue;
      cands.push(l);
    }
    // NO HOUSE OF THEIRS THERE, BUT A CAMP (city/militants.js; in Frontier all of them): that is where they sleep, and the
    // men in it are the cell's already. Asked anew each time: one that has been taken is none any more.
    if (!cands.length) return (CBZ.militants && CBZ.militants.camps || []).filter(function (c) { return c && !c.dead && isFinite(c.x); }).slice(0, 2).map(function (c) { return { cx: c.x, cz: c.z, camp: c }; });
    // deterministic pick — position hash, stable per seed
    cands.sort(function (a, b) { return h01(a.cx, a.cz, 0x7e11) - h01(b.cx, b.cz, 0x7e11); });
    _safehouses = cands.slice(0, Math.min(2, cands.length));
    return _safehouses;
  }
  // occupy the nearest safehouse with real bodies while the player is close
  // enough to meet them. occupy.js is the ONE NPC-in-building path (the
  // spawner ratchet stays where it was); the stamp pass below tags the cast
  // as cell members so factions.of()/reactionTo() answer for free.
  const OCC = { done: {}, arena: null };
  function embodySafehouses() {
    if (!CFG.PRESIDENCY_TERROR || !CBZ.cityOccupyBuilding) return;
    const P = CBZ.player; if (!P || !P.pos) return;
    // a rebuilt arena rebuilds its lots — drop every cached claim with it
    const A = CBZ.city && CBZ.city.arena;
    if (OCC.arena !== A) { OCC.arena = A; OCC.done = {}; _safehouses = null; }
    const list = safehouses();
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      if (l.camp) continue;                              // (peopled by city/militants.js)
      const key = Math.round(l.cx) + ":" + Math.round(l.cz);
      const d = Math.hypot(l.cx - P.pos.x, l.cz - P.pos.z);
      if (d > 220 || OCC.done[key]) continue;
      let rec = null;
      try {
        rec = CBZ.cityOccupyBuilding(l, {
          id: "pres:cell:" + key, faction: CELL_ID, access: "private", crime: "trespass",
          floors: [{ level: 0, role: "soldier", count: 2, program: "quarters", access: "private" }],
        });
      } catch (e) { rec = null; }
      if (rec) OCC.done[key] = rec;
    }
    // stamp pass: occupy casts incrementally, so tag whatever has landed
    for (const key in OCC.done) {
      const rec = OCC.done[key];
      if (!rec || !rec.peds) continue;
      for (let i = 0; i < rec.peds.length; i++) {
        const p = rec.peds[i];
        if (!p || p._cellRank) continue;
        p.organization = "cell";
        p._cellRank = i === 0 ? "bomber" : "runner";
        p.job = "quarry worker";
      }
    }
  }

  // ---- SUPPLY — runs that cross the frontier, and the wall's whole point.
  // MECHANISM (stated for the audit): each day the cell fields up to two
  // resupply runs if a Runner/Emir lives. Each run must cross the Saltlands
  // frontier; CBZ.stateWall.coverage() is the fraction of that line standing
  // AND manned, and a run is intercepted with exactly that probability
  // (hash01(day, run) — deterministic). Attacks cost CELL_SUPPLY_PER_ATTACK;
  // starve the runs and the cadence dies. Sabotage (blown segments) lowers
  // coverage, which is why the cell bombs the wall back.
  function tickCellDay(d) {
    if (!on() || !CFG.PRESIDENCY_TERROR) return;
    const S = st();
    seedRoster();
    if (!livingCell().length) return;                  // broken orgs stay broken
    const W = CBZ.stateWall;
    const coverage = (W && W.coverage) ? W.coverage() : 0;
    if (cellCanRun()) {
      for (let r = 0; r < 2; r++) {
        if (S.supply >= CELL_MAX_SUPPLY) break;
        const blocked = h01(d, r + 1, 0x5a17) < coverage;
        if (blocked) {
          S.runsBlocked++;
          if (r === 0) news("Border guards turn back a smuggling run at the Saltlands wall.");
        } else {
          S.runsThrough++;
          S.supply = clamp(S.supply + 1, 0, CELL_MAX_SUPPLY);
        }
      }
    }
    if (seat()) { tickPlot(d); return; }
    // nobody's President: the cell strikes as it always did.
    // schedule an attack: needs a living attacker, supply, and a gap
    if (cellCanAttack() && S.supply >= CELL_SUPPLY_PER_ATTACK && d - S.lastAttackDay >= ATTACK_MIN_GAP_DAYS) {
      if (h01(d, 77, 0x5a18) < 0.6) armAttack(d);
    }
  }

  // ---- THE PLOT -------------------------------------------------------------
  function noteKilling(p) {
    const t = p.target, n = t && typeof t === "object" ? t.name : t;
    st().grudge = { day: day(), name: n ? String(n) : null };
  }
  // what somebody would come to your gate for today, or null. `p` is the
  // chance a day that it is acted on.
  function attackCause(d) {
    const S = st();
    let foe = null;
    try { foe = CBZ.warroom && CBZ.warroom.enemy ? CBZ.warroom.enemy() : null; } catch (e) {}
    if (foe) { const r = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(foe) : null; return { id: "war", who: (r && r.name) || String(foe), p: 0.2 }; }
    if (S.grudge && d - S.grudge.day <= 5) return { id: "killing", who: S.grudge.name, p: 0.14 };
    const PM = CBZ.politics;
    let mv = 0, A = null;
    try { mv = PM && PM.movement ? +PM.movement() || 0 : 0; A = PM && PM.angriest ? PM.angriest() : null; } catch (e) {}
    if (A && mv >= 60) return { id: "anger", who: A.name, p: 0.18 };
    if (S.supply >= CELL_MAX_SUPPLY) return { id: "cell", who: null, p: 0.08 };
    return null;
  }
  function tickPlot(d) {
    const S = st(), P0 = S.plot;
    if (P0) {
      if (!cellCanAttack()) { S.plot = null; emitEvent("plot", { phase: "over", gate: P0.gate, cause: P0.cause, who: P0.who }); return; }
      // nobody has had his answer yet: they ring once more the day before
      if (d < P0.due) { if (d === P0.due - 1 && !P0.answer && !P0.again) { P0.again = true; emitEvent("plot", { phase: "warned", again: true, gate: P0.gate, cause: P0.cause, who: P0.who, due: P0.due }); } return; }
      S.plot = null;
      if (P0.guarded && h01(d, P0.made, 0x5a1f) < PLOT_FOILED) {
        S.lastAttackDay = d;
        S.supply = clamp(S.supply - CELL_SUPPLY_PER_ATTACK, 0, CELL_MAX_SUPPLY);
        const h = seat();
        if (h) shock(h.id, 2);
        news(P0.gate ? "Police stop a car on the road to the Executive Mansion. Three men and their rifles are in custody."
          : "Police stop a truck outside " + cellPlace().town + ". The men in it were on their way to the market.");
        emitEvent("plot", { phase: "stopped", gate: P0.gate, cause: P0.cause, who: P0.who });
        return;
      }
      armAttack(d, P0.gate ? gateTarget() : marketTarget());
      return;
    }
    if (d - S.beganDay < PLOT_QUIET_DAYS || d - S.lastAttackDay < PLOT_GAP_DAYS) return;
    if (!cellCanAttack() || S.supply < CELL_SUPPLY_PER_ATTACK) return;
    const c = attackCause(d);
    if (!c || h01(d, 77, 0x5a18) >= c.p) return;
    const t = attackTarget(d);
    if (!t) return;
    S.plot = { made: d, due: d + PLOT_LEAD_DAYS, gate: !!t.gate, cause: c.id, who: c.who || null, guarded: false, answer: null, again: false };
    S.intelKnown = true;                                // that is how they know: the Bureau has its thread, and can raid
    emitEvent("plot", { phase: "warned", gate: S.plot.gate, cause: c.id, who: S.plot.who, due: S.plot.due });
  }

  // ---- ATTACKS — staged on real bodies when you are there; a reported
  // world event when you are not. Either way the numbers moved are real.
  const ATT = { armed: null };
  function marketTarget() {
    const own = cellPlace().at;
    if (own) return { x: own.x, z: own.z, name: cellPlace().market };
    // the market: Dry Gulch's centre; the highway spine z is published
    const R = saltlandsRegion();
    if (!R) return null;
    const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const z = (CBZ.DESERT_HWY_Z != null) ? CBZ.DESERT_HWY_Z : cz - 40;
    return { x: cx + 30, z: z, name: "the Dry Gulch market" };
  }
  // WHICH WAY IS OUT of a compound? govcomplex publishes `gate` as a point ON
  // one edge of `rect`; the outward normal is whichever edge it sits on. Read
  // rather than hard-coded, so moving the Mansion's gateSide can never point
  // the access road at the lawn.
  function gateOut(site) {
    const R = site.rect, gp = site.gate || { x: site.cx, z: R.maxZ };
    const dl = Math.abs(gp.x - R.minX), dr = Math.abs(gp.x - R.maxX);
    const db = Math.abs(gp.z - R.minZ), dt = Math.abs(gp.z - R.maxZ);
    const m = Math.min(dl, dr, db, dt);
    if (m === dt) return { x: 0, z: 1 };
    if (m === db) return { x: 0, z: -1 };
    if (m === dr) return { x: 1, z: 0 };
    return { x: -1, z: 0 };
  }
  // THE SECOND TARGET: your own gate. The point is just INSIDE the leaf, in
  // front of the gatehouse (govcomplex row 2: gatehouse at cx, R.maxZ-6), so
  // the fight happens where the Mansion's own detail already stands.
  function gateTarget() {
    const s = mansionSite();
    if (!s || !s.rect) return null;
    const gp = s.gate || { x: s.cx, z: s.rect.maxZ };
    const o = gateOut(s);
    return {
      x: gp.x - o.x * 4, z: gp.z - o.z * 4,
      name: "the gate of the Executive Mansion", gate: true,
      site: s, out: o, gx: gp.x, gz: gp.z,
    };
  }
  // ALTERNATION. Before the swearing-in the cell only knows the market. After
  // it, targets strictly alternate market -> gate -> market, with the PHASE
  // picked by the day hash (so which one opens the term is deterministic per
  // world without every world opening the same way).
  function attackTarget(d) {
    const S = st();
    const market = marketTarget();
    if (!(S.began || seat())) return market;
    const gate = gateTarget();
    if (!gate) return market;
    const phase = h01(d, 9, 0x5a1c) < 0.5 ? 0 : 1;
    const wantGate = ((S.attacksDone | 0) + phase) % 2 === 1;
    return wantGate ? gate : (market || gate);
  }
  // the bus payload: a point and a name, never this file's live target record
  // (a listener must not be handed the site rect to hold on to).
  function armedPayload(t, eta) {
    return { at: { x: t.x, z: t.z, name: t.name || null }, name: t.name || null, gate: !!t.gate, eta: eta };
  }
  function armAttack(d, at) {
    const S = st();
    const t = at || attackTarget(d);
    if (!t) return;
    S.supply = clamp(S.supply - CELL_SUPPLY_PER_ATTACK, 0, CELL_MAX_SUPPLY);
    S.lastAttackDay = d;
    ATT.armed = { at: t, t: 0, lit: false, fuse: 0, car: null };
    emitEvent("attack-armed", armedPayload(t, null));
  }
  // ---- casting: the ONE sanctioned atom, the ONE existing brain ----------
  function armPed(ped, rank) {
    if (!ped) return null;
    ped.organization = "cell";
    ped._cellRank = rank || "bomber";
    ped.job = "terror attacker";
    ped.aggr = 0.98;
    ped.ammo = Math.max(ped.ammo || 0, 90);
    if (!ped.armed) { ped.armed = true; ped.weapon = "AK-47"; if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} } }
    let ok = false;
    if (CBZ.cityStartRampage) { try { ok = !!CBZ.cityStartRampage(ped); } catch (e) { ok = false; } }
    if (!ok) {
      ped.rampage = true;
      if (CBZ.cityNpcOffense) { try { CBZ.cityNpcOffense(ped, 90, "terror attack"); } catch (e) {} }
      if ((ped.npcWanted | 0) < 3) ped.npcWanted = 3;
    }
    return ped;
  }
  function castAttacker(x, z, rank) {
    if (!CBZ.cityPostNpc) return null;
    let ped = null;
    try {
      ped = CBZ.cityPostNpc(x, z, {
        job: "terror attacker", archetype: "thug", armed: true, weapon: "AK-47",
        ammo: 120, aggr: 0.98,
      });
    } catch (e) { ped = null; }
    return armPed(ped, rank);
  }
  function stageAttackReal(t) {
    // a REAL attacker: prefer a live embodied cell body; else cast ONE at the
    // safehouse door through the sanctioned atom. The brain is aigoals'
    // rampage — no AI written here.
    let ped = null;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (p && !p.dead && p.organization === "cell") { ped = p; break; }
    }
    if (ped) armPed(ped, ped._cellRank || "bomber");
    if (!ped) {
      const sh = safehouses()[0];
      const sx = sh ? sh.cx : t.x + 26, sz = sh ? sh.cz : t.z + 26;
      ped = castAttacker(sx, sz, "bomber");
    }
    if (!ped) return false;
    if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(t.x, t.z, 1.6); } catch (e) {} }
    return true;
  }
  // ---- THE CAR. A real record out of vehicles.js's own makeCar, entered on
  // the access road GATE_APPROACH metres outside the leaf and driven up the
  // drive by this file (ai:false + road:null = the vehicle sim leaves a car
  // alone, so the roll below is the only thing moving it). It is a normal
  // car afterwards: shootable, stealable, and it stays at your gate.
  function spawnGateCar(t) {
    if (!CBZ.cityMakeCar || !CBZ.city || !CBZ.city.arena || !CBZ.city.arena.root) return null;
    const o = t.out || { x: 0, z: 1 };
    const sx = t.gx + o.x * GATE_APPROACH, sz = t.gz + o.z * GATE_APPROACH;
    // heading faces back down the drive: forward is (sin h, cos h)
    const heading = Math.atan2(-o.x, -o.z);
    let car = null;
    try { car = CBZ.cityMakeCar(sx, sz, heading, false, null, 0); } catch (e) { car = null; }
    if (!car) return null;
    car.ai = false; car.road = null; car.parked = false; car.v = GATE_ROLL_SPEED;
    car._presGateCar = true;
    return car;
  }
  function rollGateCar(A, dt) {
    const c = A.car, t = A.at;
    if (!c || c.dead || !c.pos) return;
    const o = t.out || { x: 0, z: 1 };
    const tx = t.gx + o.x * GATE_STOP, tz = t.gz + o.z * GATE_STOP;
    const dx = tx - c.pos.x, dz = tz - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.4) { c.v = 0; return; }
    const step = Math.min(GATE_ROLL_SPEED * dt, d);
    c.heading = Math.atan2(dx / d, dz / d);
    c.pos.x += (dx / d) * step;
    c.pos.z += (dz / d) * step;
    c.v = step / Math.max(dt, 0.001);
    if (c.group) c.group.rotation.y = c.heading;
  }
  // 2-3 gunmen out of the car, at the gate, on the rampage brain. The
  // Mansion's own detail (power.js's principal ring / protection.js) answers
  // this for free — there is no guard AI in this file and never will be.
  function stageGateAttack(A) {
    const t = A.at;
    const c = A.car;
    const bx = (c && c.pos) ? c.pos.x : t.x, bz = (c && c.pos) ? c.pos.z : t.z;
    const n = 2 + (h01(day(), st().attacksDone | 0, 0x5a1d) < 0.5 ? 0 : 1);
    let cast = 0;
    for (let i = 0; i < Math.min(n, GATE_ATTACKERS); i++) {
      const ped = castAttacker(bx + (i - 1) * 1.9, bz + 1.7, i === 0 ? "bomber" : "runner");
      if (ped) cast++;
    }
    if (!cast) {
      // the atom refused (no ped machinery this world) — fall back to the
      // safehouse cast so the attack is still bodies somewhere, then report.
      return stageAttackReal(t);
    }
    if (c) { c.v = 0; c.abandoned = true; }
    if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(t.x, t.z, 2.0); } catch (e) {} }
    return true;
  }
  function resolveAttack(realStaged, t) {
    const S = st();
    const h = seat();
    const recId = h ? h.id : (countryRecAny() ? countryRecAny().id : null);
    const atGate = !!(t && t.gate);
    S.attacksDone++;
    S.intelKnown = true;                                // the cell surfaced; the Bureau has a thread
    if (CBZ.cityEvent) { try { CBZ.cityEvent("terror-threat", { panic: 8, emergency: 6, confidence: -3 }); } catch (e) {} }
    if (recId) shock(recId, ATTACK_APPROVAL);
    if (atGate) {
      big(realStaged ? "GUNMEN AT YOUR GATE" : "THEY HIT THE MANSION GATE");
      news(realStaged
        ? "Gunmen hit the gate of the Executive Mansion. The Sons of the Dune claim the attack."
        : "Gunmen hit the gate of the Executive Mansion while the " + (h ? h.title : "head of state") + " was away. The Sons of the Dune claim it.");
      feed(realStaged ? "Shooting at the Mansion gate." : "Shooting reported at the Mansion gate.", "#ff8b6a");
    } else {
      big("ATTACK IN THE SALTLANDS");
      news(realStaged
        ? "Gunfire at " + cellPlace().market + ", the Sons of the Dune claim the attack."
        : "A bomb tears through " + cellPlace().market + ". The Sons of the Dune claim it; the count is still coming in.");
    }
    // `at` is the PLACE AS A NAME here (the HUD prints it straight); the
    // coordinates ride along as `where` for anyone who wants a waypoint.
    emitEvent("attack", {
      real: !!realStaged,
      at: t ? (t.name || null) : null,
      name: t ? (t.name || null) : null,
      gate: atGate,
      where: t ? { x: t.x, z: t.z } : null,
    });
    paintBoard();
  }
  // is the player close enough for this attack to be BODIES? For the market,
  // the old 150 m. For the gate, anywhere on his own compound.
  function attackIsNear(t) {
    const P = CBZ.player;
    if (!P || !P.pos || !t) return false;
    if (t.gate) {
      const s = t.site || mansionSite();
      if (!s) return false;
      return Math.hypot(P.pos.x - s.cx, P.pos.z - s.cz) < GATE_NEAR;
    }
    return Math.hypot(P.pos.x - t.x, P.pos.z - t.z) < ATTACK_NEAR;
  }
  function tickAttack(dt) {
    const A = ATT.armed;
    if (!A) return;
    A.t += dt;
    if (!A.lit) {
      if (attackIsNear(A.at)) {
        // THE FUSE. Twenty seconds of warning, then bodies — long enough for
        // the HUD to say it and for the player to run to the gate.
        A.lit = true; A.fuse = 0;
        if (A.at.gate) {
          A.car = spawnGateCar(A.at);
          orders("Mansion Detail", "Vehicle running the access road, twenty seconds out. Get off the lawn or get behind the wall.", 2);
          feed("A car is coming up the drive to YOUR gate.", "#ff9a6a");
        } else {
          feed("Something is about to happen at " + cellPlace().market + ".", "#ff9a6a");
        }
        emitEvent("attack-armed", armedPayload(A.at, ATTACK_WARN_SEC));
        return;
      }
      if (A.t > 60) {                                   // far away: it happens without you
        const t = A.at;
        ATT.armed = null;
        resolveAttack(false, t);
      }
      return;
    }
    A.fuse += dt;
    if (A.at.gate) rollGateCar(A, dt);
    if (A.fuse >= ATTACK_WARN_SEC) {
      const t = A.at;
      const staged = t.gate ? stageGateAttack(A) : stageAttackReal(t);
      ATT.armed = null;
      resolveAttack(staged, t);
    }
  }

  // ============================================================
  //  §5  THE BUREAU RAID — order real NPCs at real NPCs.
  // ============================================================
  const RAID = { phase: null, t: 0, agents: [], car: null, target: null, engaged: false };
  function orderRaid(h) {
    const S = st();
    const site = raidBase();
    const sh = safehouses()[0];
    if (!site || !sh) return { ok: false, why: "No target on the board." };
    if (!payTreasury(h.rec, RAID_COST)) return { ok: false, why: "The treasury would not cover it." };
    S.raidsOrdered++;
    RAID.phase = "muster"; RAID.t = 0; RAID.agents = []; RAID.car = null; RAID.engaged = false;
    RAID.target = { x: sh.cx, z: sh.cz, lot: sh };
    // real agents at the Bureau's own gate, through occupy's atom. They are
    // real bodies: shootable, arrestable, stealable-car-and-all.
    const gx = site.gate ? site.gate.x : site.cx, gz = site.gate ? site.gate.z : site.cz;
    for (let i = 0; i < RAID_AGENTS; i++) {
      let a = null;
      if (CBZ.cityPostNpc) {
        a = CBZ.cityPostNpc(gx + (i - 1) * 1.6, gz + 2.2, {
          job: "bureau agent", archetype: "agent", armed: true, weapon: "SMG", ammo: 120, aggr: 0.8, hp: 130,
        });
      }
      if (a) { a.organization = "agency"; a._presRaid = true; RAID.agents.push(a); }
    }
    if (!RAID.agents.length) { RAID.phase = null; return { ok: false, why: "The Bureau could not field a team." }; }
    // their car — a real vehicle beside them (checkpoints.js's cruiser rule:
    // never a prop). Black, unmarked, stealable.
    if (CBZ.cityMakeCar) {
      try {
        RAID.car = CBZ.cityMakeCar(gx + 6, gz + 4, 0, false, null, 0);
        if (RAID.car) { RAID.car.ai = false; RAID.car.v = 0; RAID.car.parked = true; RAID.car.road = null; }
      } catch (e) { RAID.car = null; }
    }
    orders("Bureau Director", "Team of " + RAID.agents.length + " rolling on " + cellPlace().den + " in " + RAID_MUSTER_SEC + "s. Ride along or watch the wire.", 2);
    news("Bureau vehicles seen leaving headquarters at speed.");
    emitEvent("raid", { phase: RAID.phase, agents: RAID.agents.length });
    return { ok: true, why: "" };
  }
  function raidCasualties() {
    let dead = 0;
    for (let i = 0; i < RAID.agents.length; i++) if (!RAID.agents[i] || RAID.agents[i].dead) dead++;
    return dead;
  }
  function finishRaid(won, embodied) {
    const S = st();
    const h = seat();
    const recId = h ? h.id : (countryRecAny() ? countryRecAny().id : null);
    if (won) {
      S.raidsWon++;
      // the roster pays in people: bombers and runners first (the Bureau
      // goes in for the shooters), one in three taken alive.
      const live = livingCell();
      let hit = Math.min(live.length, 2 + ((h01(day(), S.raidsOrdered, 0x9b31) * 2) | 0));
      live.sort(function (a, b) { return (b.rank === "emir" ? 3 : b.rank === "bomber" ? 2 : b.rank === "runner" ? 1 : 0) - (a.rank === "emir" ? 3 : a.rank === "bomber" ? 2 : a.rank === "runner" ? 1 : 0); });
      let killed = 0, held = 0;
      for (let i = 0; i < hit; i++) {
        const m = live[i];
        if (h01(i, S.raidsOrdered, 0x9b32) < 0.34) { m.held = true; held++; }
        else {
          m.dead = true; killed++;
          if (CBZ.cityLogDeath) { try { CBZ.cityLogDeath(m.name, "shot", { by: "Bureau tactical" }); } catch (e) {} }
        }
      }
      if (CBZ.cityEvent) { try { CBZ.cityEvent("counterterror", {}); } catch (e) {} }
      if (recId) shock(recId, RAID_WIN_APPROVAL);
      big("SAFEHOUSE TAKEN");
      news("Bureau raid in " + cellPlace().land + ": " + killed + " cell member(s) dead, " + held + " in custody" + (raidCasualties() ? ", " + raidCasualties() + " agent(s) lost." : "."));
      if (!livingCell().length) { big("THE CELL IS BROKEN"); news("The Sons of the Dune are finished, the board is clear."); }
    } else {
      S.raidsLost++;
      if (recId) shock(recId, RAID_LOSS_APPROVAL);
      news("Bureau raid repelled in " + cellPlace().land + ", " + raidCasualties() + " agent(s) down. The cell is emboldened.");
      if (CBZ.cityEvent) { try { CBZ.cityEvent("terror-threat", { panic: 3 }); } catch (e) {} }
    }
    // walk survivors home (their post is done); the dead stay where they fell
    for (let i = 0; i < RAID.agents.length; i++) {
      const a = RAID.agents[i];
      if (a && !a.dead) { a.guard = null; a._presRaid = false; if (a.staffPost) a.staffPost = null; }
    }
    ballotPending = false; _einfo = null; _einfoKey = "";
    RAID.phase = null; RAID.agents = []; RAID.car = null; RAID.target = null;
    emitEvent("raid", { phase: null, won: !!won, embodied: !!embodied });
    paintBoard();
  }
  function tickRaid(dt) {
    if (!RAID.phase) return;
    RAID.t += dt;
    const P = CBZ.player;
    const near = P && P.pos && RAID.target && Math.hypot(P.pos.x - RAID.target.x, P.pos.z - RAID.target.z) < ATTACK_NEAR;
    if (RAID.phase === "muster") {
      if (RAID.t >= RAID_MUSTER_SEC) {
        RAID.phase = "breach"; RAID.t = 0;
        emitEvent("raid", { phase: RAID.phase });
        if (near) {
          // EMBODIED: the team appears on the approach (they drove — the
          // sealed-transit convention every transport in this repo uses),
          // then walks the last stretch on the ped brain's own guard field.
          embodySafehouses();
          for (let i = 0; i < RAID.agents.length; i++) {
            const a = RAID.agents[i];
            if (!a || a.dead || !a.pos) continue;
            const ang = (i / RAID.agents.length) * Math.PI * 2;
            a.pos.x = RAID.target.x + Math.cos(ang) * 26;
            a.pos.z = RAID.target.z + Math.sin(ang) * 26;
            if (a.group) a.group.position.set(a.pos.x, a.pos.y || 0, a.pos.z);
            a.staffPost = null; a.state = "walk"; a.speed = 0;
            a.guard = { x: RAID.target.x, z: RAID.target.z };
            if (a.target && a.target.set) a.target.set(RAID.target.x, 0, RAID.target.z);
          }
          feed("The Bureau team is on the ground.", "#8fc1ff");
        }
      }
      return;
    }
    if (RAID.phase === "breach") {
      if (near && !RAID.engaged) {
        RAID.engaged = true;
        // the breach: agents rage on the cell bodies, the cell's own brain
        // fights back — the exact guard/rage/state trio the alarm machinery
        // already writes. No new combat code.
        const peds = CBZ.cityPeds || [];
        for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (!p || p.dead || p.organization !== "cell" || !p.pos) continue;
          if (Math.hypot(p.pos.x - RAID.target.x, p.pos.z - RAID.target.z) > 40) continue;
          p.alarmed = true; p.state = "fight";
          const a = RAID.agents[i % RAID.agents.length];
          if (a && !a.dead) { p.rage = a; a.rage = p; a.state = "fight"; a.guard = null; }
        }
        const camp = RAID.target.lot && RAID.target.lot.camp, first = RAID.agents.filter(function (a) { return a && !a.dead; })[0];
        if (camp && first && CBZ.militants && CBZ.militants.raise) { try { CBZ.militants.raise(camp, first, "shot"); } catch (e) {} }      // (the whole camp gets up, its guns with it)
      }
      if (RAID.engaged) {
        // resolved when one side is done
        let cellLeft = 0;
        const peds = CBZ.cityPeds || [];
        for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (p && !p.dead && p.organization === "cell" && p.pos &&
              Math.hypot(p.pos.x - RAID.target.x, p.pos.z - RAID.target.z) < 46 && !p.surrender) cellLeft++;
        }
        const agentsLeft = RAID.agents.length - raidCasualties();
        if (RAID.t > 8 && (cellLeft === 0 || agentsLeft === 0)) finishRaid(cellLeft === 0 && agentsLeft > 0, true);
        else if (RAID.t > 180) finishRaid(agentsLeft > 0, true);
        return;
      }
      if (RAID.t >= RAID_ABSTRACT_SEC) {
        // you stayed away — it happens on the wire. The roll is against the
        // REAL sides: agents fielded vs living shooters.
        const shooters = livingCell().filter(function (m) { return m.rank !== "sympathizer"; }).length;
        const agentsLeft = RAID.agents.length - raidCasualties();
        // a good Director's team wins more of these; a loyal crony's fewer
        const lean = CBZ.presidentStaff && CBZ.presidentStaff.edge ? +CBZ.presidentStaff.edge("bureau") || 0 : 0;
        const p = clamp(0.5 + 0.14 * (agentsLeft - shooters) + lean, 0.15, 0.9);
        const won = h01(day(), st().raidsOrdered, 0x9b30) < p;
        if (!won) {
          // losses on the abstract branch are real bodies too
          for (let i = 0; i < RAID.agents.length && i < 2; i++) {
            const a = RAID.agents[i];
            if (a && !a.dead && CBZ.cityKillPed) { try { CBZ.cityKillPed(a, { fatal: true, byPlayer: false }, "shot"); } catch (e) {} }
          }
        }
        finishRaid(won, false);
      }
    }
  }

  // ============================================================
  //  §6  THE FALLS — the ballot (a term you can lose), impeachment
  //  (scandal/approval), and the junta's knock after a coup. The last two end
  //  in games/jail.js's own transport pipe.
  // ============================================================

  // ------------------------------------------------------------
  //  §6b  THE BALLOT. elections.js runs the whole race — tickOffice() calls
  //  it at office.termDay − CAMPAIGN_DAYS, campaignDay() polls it every day
  //  of the window, resolve() counts it on termDay and writes office.holder.
  //  THIS FILE NEVER WRITES A RACE OR A HOLDER. It reads four public calls
  //  and reacts to them:
  //    CBZ.elections.openRaces()   per-seat callDay / daysLeft / phase
  //    CBZ.elections.playerRace()  the live race the player stands in, and
  //                                `me` — the player's own side of lastPoll
  //    CBZ.elections.status(id)    non-null ONLY while the race is uncounted
  //                                (the settle-ordering probe, below)
  //    CBZ.gov.holds()             via seat() — who holds the seat NOW
  //  _pollFor is a test hook and is NOT read here; `polling` is playerRace()'s
  //  `me`, which is elections' own lastPoll snapshot.
  // ------------------------------------------------------------
  // status() is read by the HUD strip every frame, and openRaces() walks
  // every office in the world — so the answer is cached on exactly the inputs
  // that can change it: the day, who holds the seat, and the term's end.
  let _einfo = null, _einfoKey = "";
  function electionInfo() {
    const h = seat();
    const rec = h ? h.rec : null;
    const office = rec && rec.office ? rec.office : null;
    const d = day();
    const key = d + "|" + (h ? h.id : "-") + "|" + (office ? String(office.holder) : "-")
      + "|" + (office && office.termDay != null ? office.termDay : "-");
    if (_einfo && _einfoKey === key) {
      return { callDay: _einfo.callDay, voteDay: _einfo.voteDay, campaigning: _einfo.campaigning, polling: _einfo.polling };
    }
    const E = CBZ.elections;
    let voteDay = office && office.termDay != null ? office.termDay : null;
    let callDay = voteDay != null ? voteDay - CAMPAIGN_LEAD : null;
    let campaigning = false, polling = null;
    if (h && E && E.openRaces) {
      try {
        const rows = E.openRaces() || [];
        for (let i = 0; i < rows.length; i++) {
          if (!rows[i] || rows[i].id !== h.id) continue;
          const r = rows[i];
          campaigning = r.phase === "campaign";
          if (r.daysLeft != null) voteDay = d + r.daysLeft;
          callDay = r.callDay != null ? r.callDay
            : (voteDay != null ? voteDay - (r.campaignDays || CAMPAIGN_LEAD) : null);
          break;
        }
      } catch (e) {}
    }
    if (h && E && E.playerRace) {
      try {
        const pr = E.playerRace();
        if (pr && pr.id === h.id) {
          campaigning = true;
          if (pr.daysLeft != null) voteDay = d + pr.daysLeft;
          if (pr.me != null) polling = pr.me;
        }
      } catch (e) {}
    }
    _einfoKey = key;
    _einfo = { callDay: callDay, voteDay: voteDay, campaigning: campaigning, polling: polling };
    return { callDay: callDay, voteDay: voteDay, campaigning: campaigning, polling: polling };
  }
  // who is the president running against? elections' own candidate list.
  function challengerName(id) {
    const E = CBZ.elections;
    if (!E || !E.status) return null;
    let s = null;
    try { s = E.status(id); } catch (e) {}
    if (!s || !s.candidates) return null;
    for (let i = 0; i < s.candidates.length; i++) {
      const c = s.candidates[i];
      if (c && c.type !== "incumbent") return c.name || null;
    }
    return null;
  }
  // A NEW TERM BUYS THE CELL A NEW BOMBER — the roster shape seedRoster()
  // already mints (a parked ledger identity + a rank), never a second kind of
  // enemy. Deterministic off the term number, like everything else here.
  function recruitBomber() {
    const S = st();
    if (!CFG.PRESIDENCY_TERROR || !CBZ.cityPedStash) return null;
    const stream = CBZ.seedStream ? CBZ.seedStream("presidency:cell:term" + (S.terms | 0)) : rng;
    const gender = stream() < 0.7 ? "m" : "f";
    const name = CBZ.cityMintName ? CBZ.cityMintName(stream, gender) : ("Cell Member " + (S.roster.length + 1));
    const obj = {
      _parked: true, nameKnown: true, kind: "civilian", archetype: "thug",
      name: name, gender: gender, job: "quarry worker", wealth: 0.2, aggr: 0.85,
      cash: 40 + Math.round(stream() * 200),
    };
    try { CBZ.cityPedStash(obj); } catch (e) {}
    const m = { sid: obj._sid || ("cell_term" + (S.terms | 0)), name: name, rank: "bomber", dead: false, held: false };
    S.roster.push(m);
    return m;
  }
  function wonTerm(d, h) {
    const S = st();
    S.terms = (S.terms | 0) + 1;
    const termDay = h.rec.office && h.rec.office.termDay != null ? h.rec.office.termDay : null;
    emitEvent("reelected", { day: d, seat: h.id, terms: S.terms, termDay: termDay });
    big("RE-ELECTED FOR ANOTHER TERM");
    news("The count is in: " + (h.title || "the President") + " holds " + (h.rec.name || "the country") + " for a second term.");
    const m = recruitBomber();
    orders("Chief of Staff",
      "Term " + S.terms + "." + (termDay != null ? " The country votes again " + inWords(termDay - d) + "." : "")
      + (m ? " The Bureau says the cell swore in a new bomber the same night." : ""), 2);
  }
  function lostTerm(d) {
    const S = st();
    emitEvent("defeated", { day: d, seat: S.lastSeatId || null, terms: S.terms | 0 });
    big("DEFEATED AT THE BALLOT");
    news("The count is in. The Republic has a new president.");
    // NOT ONE WRITE TO office.holder — elections' resolve() already moved the
    // seat, statecraft's holds() already reads empty, power.js re-reads the
    // record, and doorOpensFor() seals the Situation Room because seat() is
    // null. The presidency does nothing here but say so.
    orders("Chief of Staff", "You are a private citizen. The detail stands down at midnight. The gate is no longer yours.", 2);
  }
  // THE SETTLE. Ordering: polity fires its onNewDay subscribers in
  // REGISTRATION order, and elections.js is parsed at index.html:1903 against
  // this file's :2105 — so on the vote day elections' resolve() has already
  // run by the time our day tick reads seat(). That is not a fact worth
  // betting a whole mode on, so this probes for it: while elections.status()
  // still returns a live race for the seat, the count is not in and the
  // settle is retried from the update tick on a later frame.
  let ballotPending = false;
  function settleBallot(d) {
    const S = st();
    const id = S.lastSeatId;
    S.voteDay = null;
    if (!id) return true;
    // A REFUSED COUNT (city/transfer.js): the vote is in but the seat has not
    // moved — certification is pending, or the President kept it by force.
    // Neither is a second term and neither is a defeat yet; transfer.js says
    // which, and reports it itself.
    if (CBZ.transfer && CBZ.transfer.ballot) {
      let b = null;
      try { b = CBZ.transfer.ballot(id); } catch (e) { b = null; }
      if (b === "hold") { S.voteDay = d; return false; }
      if (b === "seized") return true;
    }
    if (CBZ.elections && CBZ.elections.status) {
      let live = null;
      try { live = CBZ.elections.status(id); } catch (e) {}
      if (live) { S.voteDay = d; return false; }        // uncounted — try again
    }
    const h = seat();
    if (h && h.id === id) wonTerm(d, h); else lostTerm(d);
    return true;
  }
  // THE DAY TICK'S BALLOT HALF: announce the race when elections calls it,
  // and settle it on the day it is counted.
  function tickBallotDay(d) {
    const S = st();
    // a conviction is not a ballot — the Senate already took the seat, and
    // §6's own arrest path owns what happens next.
    if (S.impeached) { S.voteDay = null; S.campaignFor = null; return; }
    const h = seat();
    if (h) S.lastSeatId = h.id;
    const E = electionInfo();
    if (h && E.campaigning && E.voteDay != null && S.campaignFor !== E.voteDay) {
      S.campaignFor = E.voteDay;
      S.voteDay = E.voteDay;
      const who = challengerName(h.id);
      emitEvent("campaign", { day: d, voteDay: E.voteDay, polling: E.polling, challenger: who || null, seat: h.id });
      // no big() here: elections.js's callElection already spent one on "YOU
      // ARE ON THE BALLOT" this same tick. The orders line is the new thing.
      orders("Chief of Staff",
        "The race is called. " + (E.polling != null
          ? "You poll " + Math.round(E.polling) + " to " + Math.round(100 - E.polling) + " against " + (who || "the challenger") + "."
          : "You are on the ballot against " + (who || "a challenger") + ".")
        + " They vote " + inWords(E.voteDay - d) + ". Approval is the ballot: address the nation, break the cell, keep the wall standing, and do not let them hit us again.", 2);
    }
    if (S.voteDay != null && d >= S.voteDay) {
      if (!settleBallot(d)) ballotPending = true;
    }
  }
  /* A WARRANT IS A WARRANT (owner, 2026-12-25: "The game should not end when I am removed from office"). Ninety seconds after
     the vote the screen went dark and he sat in a cell of the prison game: no officer had come. He is a private citizen now,
     and the law comes for him as it comes for anybody: officers who drive up, hands on his wrists or a man who runs. */
  function arrestNow(why, title) {
    const S = st();
    S.arrestArmed = false;
    emitEvent("arrest", { why: why || null, title: "Police are looking for the former President", impeached: !!S.impeached });
    if (CBZ.cityAddStars) { try { CBZ.cityAddStars(3, why || "Crimes in office"); } catch (e) { console.error("[warrant]", e); } }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // he sat there once, and sits there no more: whatever it was that ended it
  function former() { return !!st().sat && !seat(); }
  // on the Mansion's ground, inside its fence
  function inHouse(x, z) { const s = mansionSite(), r = s && s.rect, G = s && s.security && s.security.gate; if (!r) return false; return x > r.minX && x < r.maxX && z > r.minZ && z < (G ? G.lineZ : r.maxZ); }
  function inCountry(rec, x, z) {
    const P = CBZ.player;
    const px = x != null ? x : (P && P.pos ? P.pos.x : null);
    const pz = z != null ? z : (P && P.pos ? P.pos.z : null);
    if (px == null || pz == null || !CBZ.countryAt) return true;
    const id = CBZ.countryAt(px, pz);
    return !!(id && rec && id === rec.id);
  }
  // True while the player is the sitting President inside their own country
  // (not impeached, not under a removal warrant, not an escaped convict).
  function isSitting(x, z) {
    if (!on() || !g || g.mode !== "city") return false;
    if (g.escapedConvict) return false;
    const h = seat();
    if (!h || !h.rec) return false;
    const S = st();
    if (S.impeached || S.arrestArmed) return false;
    return inCountry(h.rec, x, z);
  }
  let _lastPresCrimeT = -1e9;
  function reportWarrant(S, lead) {
    const reason = String(S.arrestWhy || "crimes in office").trim();
    const charge = reason.charAt(0).toLowerCase() + reason.slice(1);
    CBZ.news?.push?.(lead, { kind:"breaking", rank:3, cat:"POLITICS", look:"politics",
      sub:"Former president charged with " + charge, phone:true });
  }
  // Smart political & institutional consequences when the sitting President
  // commits a witnessed crime inside their own country — replacing GTA street
  // wanted stars with scandal, approval shock, Secret Service & police loyalty
  // collapse, real-time Articles of Impeachment, and Emergency Removal/25th
  // Amendment stand-down when crossing the institutional breaking point.
  function onPresidentialCrime(info) {
    info = info || {};
    const h = seat();
    if (!h || !h.rec) return false;
    const S = st();
    if (S.impeached || S.arrestArmed) return false;
    const type = String(info.type || "");
    const label = String(info.label || "Misconduct");
    const stars = info.stars | 0;
    const nowMs = CBZ.now || 0;
    const isKill = !!(info.kill || type === "murder" || type === "_copkill");
    const isCopKill = !!(info.copKill || type === "_copkill");
    const isCopHit = isCopKill || type === "assault-officer" || type === "grand-theft-police";
    const petty = type === "brandishing" || type === "armed-refusal" || type === "resisting" || type === "trespass";
    // The sitting President has executive authority to carry weapons & move freely:
    // street officers never charge petty carry/refusal/resisting offenses.
    if (petty) return true;
    const p = politics();
    const Pol = CBZ.politics;
    const auth = /dictator|fascis|junta|monarch|communis|anarch/.test(String(h.rec.govType || ""));
    const mul = info.sameEvent ? 0.25 : 1;
    // 1) Scandal + Approval + Institutional Loyalty
    let scAdd = 0, apHit = 0, polHit = 0, ssHit = 0, impAdd = 0;
    if (isCopKill) {
      scAdd = 22 * mul; apHit = -5 * mul; polHit = -22 * mul; ssHit = -14 * mul; impAdd = 24 * mul;
    } else if (isKill) {
      // politics.onDeath prices base victim approval + scandal; add presidential scandal & impeachment pressure
      scAdd = 12 * mul; apHit = -2.5 * mul; polHit = -8 * mul; ssHit = -6 * mul; impAdd = 14 * mul;
    } else if (isCopHit) {
      scAdd = 10 * mul; apHit = -2.5 * mul; polHit = -10 * mul; ssHit = -5 * mul; impAdd = 10 * mul;
    } else if (stars >= 3) {
      scAdd = 12 * mul; apHit = -3 * mul; polHit = -7 * mul; ssHit = -4 * mul; impAdd = 10 * mul;
    } else if (stars >= 2) {
      scAdd = 6 * mul; apHit = -1.8 * mul; polHit = -3 * mul; ssHit = -2 * mul; impAdd = 5 * mul;
    } else {
      scAdd = 2.5 * mul; apHit = -0.6 * mul; polHit = -1 * mul;
    }
    if (p && scAdd > 0) p.scandal = clamp((+p.scandal || 0) + scAdd, 0, 100);
    if (Pol) {
      if (apHit && Pol.shock) { try { Pol.shock(apHit); } catch (e) {} }
      if (polHit && Pol.instNudge) { try { Pol.instNudge("police", polHit); } catch (e) {} }
      if (ssHit && Pol.instNudge) { try { Pol.instNudge("ss", ssHit); } catch (e) {} }
      const ps = typeof Pol.congress === "function" ? st().politics : null;
      if (impAdd && ps && ps.congress) ps.congress.impeach = clamp((+ps.congress.impeach || 0) + impAdd, 0, 100);
    } else if (apHit && CBZ.approvalShock) {
      try { CBZ.approvalShock(h.id, apHit, label); } catch (e) {}
    }
    if (!info.sameEvent && (isKill || isCopHit || stars >= 2)) {
      S.presViolentCrimes = (+S.presViolentCrimes || 0) + (isCopKill ? 3 : isKill ? 1 : 0.5);
    }
    // 2) News / Press / Chief feedback (throttled so bursts read cleanly)
    const serious = isKill || isCopHit || stars >= 2;
    if (serious && nowMs - _lastPresCrimeT > 4500) {
      _lastPresCrimeT = nowMs;
      // Death records carry the actual weapon, place and count. Don't turn
      // every reported death into gunfire or publish the internal scandal score.
      const firing = type === "shots-fired";
      const lead = type === "grand-theft-police" ? "President steals police cruiser"
        : type === "assault-officer" ? "President accused of assaulting police officer"
        : type === "aircraft-hijacking" ? "President accused of hijacking aircraft"
        : type === "kidnapping" ? "President faces kidnapping allegations" : null;
      emitEvent("act", { verb:isKill ? "kill" : "scandal", by:"self", agent:"the President",
        count:1, news:!!lead, breaking:isCopHit, headline:lead, reactions:[] });
      if (firing && !CBZ.news?.stories?.().some(s => s.tag === "pres:shots" && s.casualties && CBZ.news.age(s) < 90)) {
        const r = mansionSite()?.rect;
        const at = r && info.x > r.minX - 35 && info.x < r.maxX + 35 && info.z > r.minZ - 35 && info.z < r.maxZ + 35;
        CBZ.news?.push?.("Witnesses report president opening fire" + (at ? " near the White House" : ""),
          { tag:"pres:shots", kind:"breaking", cat:"NATION", rank:2, look:"police", at:{x:info.x,z:info.z} });
      }
    }
    // 3) Real-time institutional escalation (impeachment & emergency removal)
    const sc = (p && +p.scandal) || 0;
    const ssL = Pol && Pol.instLoyalty ? Pol.instLoyalty("ss") : 85;
    const polL = Pol && Pol.instLoyalty ? Pol.instLoyalty("police") : 85;
    const congImp = (st().politics && st().politics.congress && st().politics.congress.impeach) || 0;
    const violent = +S.presViolentCrimes || 0;
    const d = day();
    if (!auth && S.impeachDay == null && (sc >= 55 || congImp >= 30 || ssL < 45 || polL < 45 || violent >= 2)) {
      S.impeachDay = d + 2;
      emitEvent("impeach", { day: S.impeachDay, scandal: sc, approval: h.rec.approval || 0, emergency:true });
      orders("Chief of Staff", "Congress just filed emergency articles after what happened, sir. The Secret Service and police are wavering.", 2);
    }
    // Breaking point: Emergency 25th Amendment / Cabinet & Marshals removal
    // strips office IMMEDIATELY — once stripped, the ex-President is no longer
    // immune and faces a real warrant / manhunt.
    const crisisBreak = sc >= 88 || ssL < 20 || polL < 20 || violent >= 6 || (isCopKill && violent >= 3);
    if (crisisBreak) {
      S.impeachDay = null; S.impeached = true; S.wasPresident = true; S.lastSeatId = h.id;
      const rec = h.rec;
      rec.office.holder = rec.office.deputy || null;
      rec.office.deputy = null;
      rec.vacuum = rec.office.holder ? null : d;      // the Vice President has it: no vacuum
      S.arrestArmed = true; S.arrestT = 0;
      S.arrestWhy = isCopKill ? "Murder of a police officer" : "High crimes in office";
      S.arrestTitle = auth ? "DEPOSED" : "REMOVED FROM OFFICE";
      reportWarrant(S, auth ? "Security forces depose leader" : "Cabinet removes president from office");
      orders("Marshals Service", "You are stripped of office. Surrender or flee — the warrant is live.", 2);
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  CBZ.isSittingPresident = isSitting;
  function tickFallsDay(d) {
    if (!on() || !CFG.PRESIDENCY_FALLS) return;
    const S = st();
    const h = seat();
    if (h) {
      S.wasPresident = true;
      S.lastSeatId = h.id;
      const p = politics();
      // ---- SCANDAL DRIFTS TOWARD TYRANNY. p.scandal is the field approval.js
      // already reads (events -= scandal*0.1) and statecraft already writes on
      // a corruption discovery; this is the SAME number, moved by the same
      // day, not a second meter. See the SCANDAL_* comment at the top for why
      // each term is there. Deterministic: every input is a system read.
      const tyr = (CBZ.gov && CBZ.gov.tyranny) ? CBZ.gov.tyranny() : 0;
      const attacksToday = Math.max(0, (S.attacksDone | 0) - (S.attacksSeen | 0));
      S.attacksSeen = S.attacksDone | 0;
      const addressed = S.lastAddressDay >= d - 1;      // spoke since yesterday's tick
      if (p) {
        p.scandal = clamp((p.scandal || 0) + (tyr - (p.scandal || 0)) * SCANDAL_PULL
          + attacksToday * SCANDAL_PER_ATTACK - (addressed ? SCANDAL_ADDRESS_RELIEF : 0), 0, 100);
      }
      const scandal = (p && p.scandal) || 0;
      const approval = h.rec.approval || 0;
      const Pol = CBZ.politics;
      const chamber = !!(Pol && Pol.congress && Pol.congress() && !/dictator|fascis|junta|monarch|communis|anarch/.test(String(h.rec.govType || "")));
      const bad = scandal >= IMPEACH_SCANDAL || (approval < IMPEACH_APPROVAL && scandal >= IMPEACH_SCANDAL_LO) || (chamber && Pol.wantsImpeachment());
      if (bad && S.impeachDay == null) {
        S.impeachDay = d + 2;
        emitEvent("impeach", { day: S.impeachDay, scandal: scandal, approval: approval });
        orders("Chief of Staff", "They've filed articles, sir. The Senate votes " + inWords(2) + ".", 2);
      } else if (S.impeachDay != null && !bad) {
        S.impeachDay = null;
        news("The impeachment collapses, the scandal went quiet before the vote.");
      } else if (S.impeachDay != null && d < S.impeachDay) {
        orders("Chief of Staff", "The impeachment vote is " + inWords(S.impeachDay - d) + ", sir. Talk to the country.", 2);
      } else if (S.impeachDay != null && d >= S.impeachDay && chamber && !Pol.vote("impeach").pass) {
        // THE SENATE ACQUITS: two thirds never came
        const v = Pol.vote("impeach");
        S.impeachDay = null;
        emitEvent("vote", { kind: "impeach", pass: false, yes: v.yes, no: v.no, headline: "The Senate acquits the President, " + v.yes + " to " + v.no, cat: "POLITICS" });
      } else if (S.impeachDay != null && d >= S.impeachDay) {
        // CONVICTED. The seat moves through the record's own fields (the
        // same holder/vacuum bookkeeping regimes' restoration writes), the
        // stand-down is statecraft's own holds()-went-null sweeper, and the
        // snap election is elections.js's own vacuum path.
        S.impeachDay = null; S.impeached = true;
        const rec = h.rec;
        rec.office.holder = rec.office.deputy || null;
        rec.office.deputy = null;
        rec.vacuum = rec.office.holder ? null : d;      // the Vice President has it: no vacuum
        S.arrestArmed = true; S.arrestT = 0; S.arrestWhy = "Corruption in office";
        reportWarrant(S, "Senate votes to convict and remove impeached president");
        orders("Marshals Service", "You have " + ARREST_GRACE_SEC + " seconds to surrender at the Mansion. Cross the border and you are a fugitive instead.", 2);
      }
    } else if (S.wasPresident && S.lastSeatId && CBZ.polity && CBZ.polity.get) {
      // THE JUNTA'S KNOCK — civilwar's coup stamped a "junta general" onto
      // the seat you held. Deposed presidents get arrested or get out.
      const rec = CBZ.polity.get(S.lastSeatId);
      const holderSid = rec && rec.office ? rec.office.holder : null;
      if (rec && holderSid && !S.arrestArmed && !S.impeached) {
        const e = CBZ.cityLedgerEntry ? CBZ.cityLedgerEntry(holderSid) : null;
        if (e && /junta|dictator/.test(String(e.job || ""))) {
          S.wasPresident = false;
          S.arrestArmed = true; S.arrestT = 0; S.arrestWhy = "Enemies of the junta";
          big("THE JUNTA COMES FOR YOU");
          orders("A voice you know", "They are already moving. Get out of the country or disappear into a cell.", 2);
        }
      }
    }
  }
  function tickArrest(dt) {
    const S = st();
    if (!S.arrestArmed) return;
    S.arrestT += dt;
    const rec = S.lastSeatId && CBZ.polity && CBZ.polity.get ? CBZ.polity.get(S.lastSeatId) : null;
    if (S.arrestT >= ARREST_GRACE_SEC) {
      if (inCountry(rec)) { arrestNow(S.arrestWhy || "Removed from office", S.arrestTitle || (S.impeached ? "IMPEACHED" : "TAKEN")); }
      else {
        // you ran — the manhunt is the price of freedom, through wanted.js
        S.arrestArmed = false;
        if (CBZ.cityAddStars) { try { CBZ.cityAddStars(4, "Fugitive head of state"); } catch (e) {} }
        news("The warrant stands. The ex-president is a fugitive.");
      }
    }
  }

  // ============================================================
  //  §7  THE TICKS — one update slot, throttled inside; one day tick.
  // ============================================================
  let doorT = 0, embodyT = 0, boardT = 0, unitT = 0;
  // 38.78 — free (38.7 is a shared band, 38.72 officialdom, 38.74 govcomplex,
  // 38.76 cashstore, 38.8 empire; measured by grep before claiming).
  if (CBZ.onUpdate) CBZ.onUpdate(38.78, function (dt) {
    if (!on() || !g || g.mode !== "city") return;
    // build lazily once the govcomplex site exists (worldgen order)
    if (CFG.PRESIDENCY_SITROOM && (!ROOM.group || ROOM.builtFor !== CBZ.govComplexes)) buildRoom();
    // interactions.js parses after this file in some entry paths. Retry the
    // two idempotent registrations even when the room itself is already built.
    wireZones();
    tickOfficers(dt);
    tickSeam(dt);
    declareCell();
    // the door is the shared door kit's (see buildRoom); this tick only
    // repaints the board while somebody is in the room (1s cadence)
    doorT -= dt;
    if (ROOM.door && doorT <= 0) {
      doorT = 0.12;
      const P = CBZ.player;
      const inside = P && P.pos && inRoom(P.pos.x, P.pos.z);
      // repaint the board while somebody is in the room (1s cadence)
      boardT -= 0.12;
      if (inside && boardT <= 0) { boardT = 1.0; paintBoard(); }
      // the war map: again after an event on the bus, or once the borders
      // it prints have been drawn up (borders.js builds them a slice a frame)
      const WM = ROOM.warMap;
      if (WM && (warMapDirty || (!WM.countries && CBZ.countryList && (CBZ.countryList(true) || []).length))) warMapRefresh();
      // the staff shifts the blocks while he is in the room
      unitT -= 0.12;
      if (WM && inside && unitT <= 0) { unitT = 3; warMapUnits(WM); }
    }
    embodyT -= dt;
    if (embodyT <= 0) { embodyT = 2.0; embodySafehouses(); }
    tickAttack(dt);
    tickRaid(dt);
    tickArrest(dt);
    // the one-shot the ballot settle asks for when the count was not in yet
    // (see settleBallot). Retried on a later frame; never polled otherwise.
    if (ballotPending && settleBallot(day())) ballotPending = false;
  });
  if (CBZ.onNewDay) CBZ.onNewDay(function (d) {
    if (!on()) return;
    try { tickCellDay(d); } catch (e) { try { console.error("[presidency] cell tick failed", e); } catch (e2) {} }
    // the ballot BEFORE the falls: on a vote day elections.js has already
    // written the seat, so settling first means tickFallsDay reads the world
    // the player actually woke up in (president, or private citizen).
    try { tickBallotDay(d); } catch (e) { try { console.error("[presidency] ballot tick failed", e); } catch (e2) {} }
    try { tickFallsDay(d); } catch (e) { try { console.error("[presidency] falls tick failed", e); } catch (e2) {} }
    try { paintBoard(); } catch (e) {}
    warMapDirty = true;          // a new day: the line has moved, the date on the sheet
  });

  // ============================================================
  //  §10  THE SEAM — who is President, where he will be today, and what the
  //  country does the moment somebody kills him. Hitman mode (agency.js)
  //  plans its finale against exactly these four reads, so their shapes are
  //  a contract:
  //    current()          { kind:"player"|"npc"|"vacant", ped, sid, name, title, seatId }
  //    schedule()         today's public appearances (president_public.js owns
  //                       the diary; this is the stable name other modes call)
  //    onAssassinated(cb) cb({ victim:{kind,name,sid}, cause, at:{x,z},
  //                       successor:{kind,name,sid,how}, day }) for ANY death
  //                       of the sitting head of state, player or NPC
  //    lockdown()         { active, since, until, reason }
  //  The succession itself is officials.js's (deputy sworn in, else vacuum).
  //  This file adds what a country does on top: a national emergency, a
  //  lockdown of the capital, and a junta when nobody legal is left to sit.
  // ============================================================
  const PLAYER_SID_ = (CBZ.officials && CBZ.officials.PLAYER_SID) || "player";
  const LOCKDOWN_DAYS = 1.4;          // PACE days: ~3.5 real minutes of roadblocks and closed gates
  const SEAM = { subs: [], fired: {}, lock: { active: false, since: 0, until: 0, reason: null }, pollT: 0, lastSid: null, lastPed: null, wrapped: false };
  function dayTime() { return CBZ.dayTime ? CBZ.dayTime() : day(); }
  function presRec() {
    const h = seat(); if (h) return h.rec;
    const S = st();
    if (S.lastSeatId && CBZ.polity && CBZ.polity.get) { try { const r = CBZ.polity.get(S.lastSeatId); if (r) return r; } catch (e) {} }
    return countryRecAny();
  }
  function nameOfSid(sid) {
    if (!sid) return null;
    if (CBZ.officials && CBZ.officials.identityOf) { try { const id = CBZ.officials.identityOf(sid); if (id && id.name && id.name !== "Someone") return id.name; } catch (e) {} }
    if (CBZ.cityLedgerEntry) { try { const e = CBZ.cityLedgerEntry(sid); if (e && e.name && e.name !== "Someone") return e.name; } catch (e) {} }
    return null;
  }
  function titleOfRec(rec) {
    if (CBZ.officials && CBZ.officials.titleFor) { try { return CBZ.officials.titleFor(rec); } catch (e) {} }
    return "President";
  }
  function current() {
    const h = seat();
    if (h) {
      const P = CBZ.player;
      let nm = null;
      if (CBZ.cityPlayerName) { try { nm = CBZ.cityPlayerName(); } catch (e) {} }
      return { kind: "player", ped: P || null, sid: PLAYER_SID_, name: nm || (P && P.name) || "The President", title: h.title || "President", seatId: h.id };
    }
    const rec = presRec();
    const sid = rec && rec.office ? rec.office.holder : null;
    if (!sid) return { kind: "vacant", ped: null, sid: null, name: null, title: null, seatId: rec ? rec.id : null };
    const site = mansionSite();
    const ped = site && site.actor && !site.actor.dead && site.actor._sid === sid ? site.actor : null;
    return { kind: "npc", ped: ped, sid: sid, name: nameOfSid(sid) || (ped && ped.name) || "The President", title: titleOfRec(rec), seatId: rec.id };
  }
  function schedule(d) {
    const pub = CBZ.presidentPublic;
    if (pub && typeof pub.schedule === "function") { try { return pub.schedule(d) || []; } catch (e) {} }
    return [];
  }
  function onAssassinated(cb) {
    if (typeof cb !== "function") return function () {};
    SEAM.subs.push(cb);
    return function off() { const i = SEAM.subs.indexOf(cb); if (i >= 0) SEAM.subs.splice(i, 1); };
  }
  function lockdownRead() {
    const L = SEAM.lock;
    return { active: !!L.active, since: L.since, until: L.until, reason: L.reason };
  }
  function setLockdown(active, reason) {
    const L = SEAM.lock;
    if (active) {
      // stamped on the SKY clock (president_public.js compares it to the
      // appearance timetable) but sized in PACE days of real play
      L.active = true; L.since = dayTime(); L.until = L.since + LOCKDOWN_DAYS * CBZ.PACE_DAY_SECONDS / CBZ.dayCycleSeconds(); L.reason = reason || "assassination";
    } else {
      if (!L.active) return;
      L.active = false; L.reason = null;
    }
    emitEvent("lockdown", { active: !!active, reason: reason || null, until: L.until });
  }
  // THE CAUSE. officials.js's wrap swallows cityKillPed's third argument, so
  // this file keeps its own thin wrap that only WRITES the cause onto the body
  // before the chain runs (the officials subscriber then reads it back).
  function wrapKillCause() {
    if (SEAM.wrapped) return;
    const orig = CBZ.cityKillPed;
    if (typeof orig !== "function") return;
    SEAM.wrapped = true;
    if (orig._presCauseWrap) return;
    const w = function (ped, imp, cause) {
      if (ped && !ped.dead) {
        let c = cause;
        if (!c && imp) c = imp.cause || imp.kind || imp.type || (imp.explosive ? "explosion" : null) || (imp.weapon ? "shot" : null);
        ped._presCause = c || "killed";
        const P = CBZ.player;
        ped._presByPlayer = !!(imp && (imp.byPlayer || imp.src === "player" || imp.attacker === P || imp.from === P));
      }
      const was = !ped || ped.dead;
      const ret = orig.apply(this, arguments);
      // THE ACT: a death the President caused (his hand or his order), or a
      // notable death anyone caused, is priced and told by city/politics.js
      if (!was && ped && ped.dead && CBZ.politics && CBZ.politics.onDeath) {
        try { CBZ.politics.onDeath(ped, { byPlayer: ped._presByPlayer, attacker: imp && imp.attacker, cause: ped._presCause }); } catch (e) {}
      }
      return ret;
    };
    for (const k in orig) { if (/Wrap(ped)?$/.test(k)) w[k] = orig[k]; }
    w._presCauseWrap = true;
    CBZ.cityKillPed = w;
  }
  // (a second "news" in this file hid the first: what City Desk had for the telephone went to the office wall)
  function onAir(headline, opts) {
    const O = CBZ.presidentOffice;
    if (O && typeof O.news === "function") { try { O.news(headline, opts || { kind: "breaking" }); return; } catch (e) {} }
  }
  // WHO SITS NOW. officials.js has already moved the ledger by the time the
  // death subscriber runs: the deputy holds the seat, or nobody does. A seat
  // with nobody in it during a national emergency does not stay empty. The
  // General takes it, the regime becomes a dictatorship, and the dressing on
  // the Mansion (president_regime.js) turns into a junta's. While there is a
  // living Vice President the seat is his: the army takes it from him only in
  // a coup, never because of a dice roll on how strong the emergency was.
  function coupLive() {
    const D = CBZ.dissent, Sm = CBZ.presStorm;
    if (CBZ.presRun && CBZ.presRun.on()) return true;                          // (they have his house and look for him: city/presrun.js)
    try { if (D && D.status) { const q = D.status(); if (q && q.coupDay != null) return true; } } catch (e) {}
    try { if (D && D.stage && (D.stage() | 0) >= 4) return true; } catch (e) {}
    try { if (Sm && Sm.active && Sm.active() && Sm.audit && Sm.audit().kind === "coup") return true; } catch (e) {}
    return false;
  }
  function resolveSuccession(rec) {
    const sid = rec && rec.office ? rec.office.holder : null;
    const cab = cabinet();
    const gen = cab.general && !cab.general.dead ? cab.general : null;
    syncDeputy();                 // the Vice President just sworn in has left his own chair
    if (gen && rec && rec.office && (!sid || coupLive())) {
      rec.office.holder = gen.sid;
      rec.office.deputy = null;
      if (CBZ.regimes && CBZ.regimes.transition) { try { CBZ.regimes.transition(rec, "dictatorship", day(), -4); } catch (e) {} }
      return { kind: "npc", name: gen.name, sid: gen.sid, how: "junta" };
    }
    if (sid) return { kind: sid === PLAYER_SID_ ? "player" : "npc", name: nameOfSid(sid) || "the Vice President", sid: sid, how: "deputy" };
    return { kind: "vacant", name: null, sid: null, how: "vacuum" };
  }
  function fireAssassinated(rec, sid, ped, death) {
    if (!sid || SEAM.fired[sid]) return;
    SEAM.fired[sid] = true;
    const wasPlayer = sid === PLAYER_SID_;
    const P = CBZ.player;
    const body = wasPlayer ? P : ped;
    const at = body && body.pos ? { x: body.pos.x, z: body.pos.z } : null;
    const cause = death?.cause || (wasPlayer ? P?._deathCause : ped?._presCause) || "killed";
    const reason = /nuclear|nuke/.test(cause) ? "nuclear blast" : /explosion|airstrike|blast|bomb|buster/.test(cause) ? "explosion" : "assassination";
    let pname = null;
    if (wasPlayer && CBZ.cityPlayerName) { try { pname = CBZ.cityPlayerName(); } catch (e) {} }
    const victim = { kind: wasPlayer ? "player" : "npc", name: wasPlayer ? (pname || (P && P.name) || "The President") : ((death?.name && death.name !== "Someone" && death.name) || nameOfSid(sid) || (ped && ped.name) || "The President"), sid: sid };
    const successor = resolveSuccession(rec);
    // A NATIONAL EMERGENCY, in the fields that already mean one:
    // emergencyPowers (regimes.js's ladder reads it), and a rally round the
    // new holder, who inherits a grieving country rather than an angry one.
    const pol = politics();
    if (pol) pol.emergencyPowers = clamp((pol.emergencyPowers || 0) + 25, 0, 100);
    if (rec && successor.sid) shock(rec.id, 6);
    setLockdown(true, reason);
    SEAM.lastSid = successor.sid;
    SEAM.lastPed = null;
    const payload = { victim, cause, reason, reported:!!death?.reported, at, successor, day: day(), byPlayer: !!(ped && ped._presByPlayer) };
    emitEvent("assassinated", payload);
    emitEvent("succession", { successor: successor, day: day() });
    emitEvent("emergency", { level: (pol && pol.emergencyPowers) || 0, reason });
    for (let i = 0; i < SEAM.subs.length; i++) { try { SEAM.subs[i](payload); } catch (e) {} }
    const who = victim.name, storm = !!(CBZ.presStorm && CBZ.presStorm.crowdOn && CBZ.presStorm.crowdOn()) && (CBZ.presStorm.army && CBZ.presStorm.army() ? "army" : "crowd") || (wasPlayer && CBZ.presRun && CBZ.presRun.on() ? "run" : false);
    // The official death notice or the office correspondent carries the story once.
    if (successor.how === "junta") onAir("The army has taken the capital. " + successor.name + " speaks for the nation.", { kind: "breaking" });
    // THE PLAYER'S OWN DEATH IN OFFICE is the end of the story he was in. It
    // gets the one full-screen beat the phone keeps for endings, dressed as
    // what it is in the world: tomorrow's front page. The world goes on
    // without him (officials.js already swore the next one in).
    if (wasPlayer && CBZ.campaignUI && CBZ.campaignUI.takeover) {
      setTimeout(function () {
        try {
          CBZ.campaignUI.takeover({
            eyebrow: "LATE EDITION",
            title: "THE PRESIDENT IS DEAD",
            sub: successor.how === "junta" ? "The army holds the capital" : (successor.name ? successor.name + " takes the oath" : "The capital in lockdown"),
            body: deathWords(cause, storm) + ", in the " + (st().terms > 1 ? "second" : "first") + " term. " + (storm === "run" ? "The soldiers who had his house had been looking for him ever since." : storm === "army" ? "Soldiers stand in the rooms he lived in, and their trucks are on the drive." : storm ? "The crowd is still in the rooms he lived in." : "The Mansion gates are closed and soldiers stand at every road in."),
          });
        } catch (e) {}
      }, 3200);
    }
  }
  // how the front page says it (death.js's own cause, in a sentence's first words)
  function deathWords(cause, storm) {
    const c = String(cause || "");
    const how = /beat|fist|stomp|kick/i.test(c) ? "Beaten to death" : /stab|knife|blade/i.test(c) ? "Stabbed" : /blast|bomb|explo|rocket|missile|grenade/i.test(c) ? "Killed by a bomb"
      : /crash|car|vehicle|run over|aircraft|plane|helicopter/i.test(c) ? "Killed in a crash" : /fall|fell/i.test(c) ? "Killed in a fall" : /drown/i.test(c) ? "Drowned" : /fire|burn/i.test(c) ? "Burned to death" : /shot|gun|sniper|street/i.test(c) ? "Shot" : "Killed";
    return how + (storm === "run" ? ", on the run from his own army" : storm === "army" ? " in his own house by soldiers of his own army" : storm ? " in his own house by the people who came through the gate" : "");
  }
  /* PUT OUT BY THE STREET (city/president_storm.js: they found him, and brought
     him out on the step). He is alive, and he is President no more: the seat goes
     the way the Senate's verdict sends it, to the Vice President, and where there
     is none to whoever the succession finds. Nobody arrests him for it: he walks
     away a private man. o: { how, why, line }. "ousted" is told after the seat has
     changed hands. */
  function oust(o) {
    o = o || {};
    const S = st(), h = seat(), rec = h ? h.rec : presRec();
    if (!rec || !rec.office || !rec.office.holder) return null;
    const sid = rec.office.holder, cur = current(), wasPlayer = sid === PLAYER_SID_;
    const victim = { kind: wasPlayer ? "player" : "npc", name: cur.name || nameOfSid(sid) || "The President", sid: sid };
    rec.office.holder = rec.office.deputy || null;
    rec.office.deputy = null;
    rec.vacuum = rec.office.holder ? null : day();
    if (wasPlayer) { S.lastSeatId = h ? h.id : S.lastSeatId; S.wasPresident = false; S.sat = true; S.outBy = o.how || "out"; }           // (what a junta does to the man before it is not about him any more)
    const successor = resolveSuccession(rec);
    SEAM.lastSid = successor.sid; SEAM.lastPed = null;
    if (successor.sid) rec.vacuum = null;
    setLockdown(false);
    const p = { victim: victim, how: o.how || null, why: o.why || null, successor: successor, day: day() };
    emitEvent("ousted", p);
    emitEvent("succession", { successor: successor, day: day() });
    onAir(victim.name + " is out of office", { kind: "breaking" });
    if (successor.how === "junta") onAir("The army has taken the capital. " + successor.name + " speaks for the nation.", { kind: "breaking" });      // (a Vice President's oath: president_office.js says it, on "succession")
    if (wasPlayer && CBZ.campaignUI && CBZ.campaignUI.takeover) {
      setTimeout(function () {
        try {
          CBZ.campaignUI.takeover({ eyebrow: "LATE EDITION", title: o.title || "THE PRESIDENT IS OUT",
            sub: successor.how === "junta" ? "The army holds the capital" : (successor.name ? successor.name + " takes the oath" : "Nobody holds the office"),
            body: o.line || "Dragged down the steps of the Executive Mansion by the people who came through its gate" + (o.why ? ", over " + o.why : "") + ". He was let go on the street, alive." });
        } catch (e) {}
      }, 5200);
    }
    return p;
  }
  if (CBZ.onOfficialDeath) CBZ.onOfficialDeath(function (rec, sid) {
    if (!rec || rec.kind !== "country" || !sid) return;
    // THE VICE PRESIDENT DIES: his chair is empty until you fill it
    const vp = st().cabinet && st().cabinet.vp;
    if (vp && !vp.dead && vp.sid === sid && sid !== SEAM.lastSid) {
      vp.dead = true; vp.vacant = true;
      emitEvent("cabinet-death", { role: "vp", name: vp.name });
      return;
    }
    // Only the man who SAT. officials.js also calls its subscribers when a
    // deputy dies; the last polled holder is the difference.
    if (sid !== SEAM.lastSid) return;
    const pr = presRec();
    if (pr && rec.id !== pr.id && rec.id !== st().lastSeatId) return;
    fireAssassinated(rec, sid, arguments[2] || null, arguments[3]);
  });
  function tickSeam(dt) {
    wrapKillCause();
    SEAM.pollT -= dt;
    if (SEAM.pollT > 0) return;
    SEAM.pollT = 0.5;
    // the country has a Vice President from the day it has a President, an
    // old save's included (cabinet() fills a post the save never had)
    { const S = st(), r0 = presRec(); if (r0 && r0.office && r0.office.holder) { if (!S.cabinet || !S.cabinet.vp) cabinet(); syncDeputy(); } }
    // THE DAY HE IS OUT, whichever way it came (the vote, the count, the Senate, the army): everybody who worked for the
    // office hears it once ("ousted"), not only when a crowd put him out. It was told for that one way only, and his orders,
    // his visitors and the men he had sent stayed his.
    { const S = st(), h = seat(); if (h) { S.sat = true; S.lastSeatId = h.id; S.outTold = false; } else if (S.sat && !S.outTold) { S.outTold = true; if (!S.outBy) emitEvent("ousted", { victim: { kind: "player", name: "The President", sid: PLAYER_SID_ }, how: S.impeached ? "removed by the Senate" : "out of office", why: null, successor: null, day: day() }); S.outBy = null; } }
    const cur = current();
    // FALLBACK for a body that died without passing cityKillPed (a sweep that
    // stamps .dead directly): the head of state we polled is dead and nobody
    // fired. Succession did not run through officials.js either, so this is
    // the one place that has to ask for it.
    if (SEAM.lastPed && SEAM.lastPed.dead && SEAM.lastSid && !SEAM.fired[SEAM.lastSid]) {
      const rec = presRec();
      if (rec && rec.office && rec.office.holder === SEAM.lastSid) {
        rec.office.holder = rec.office.deputy || null;
        rec.office.deputy = null;
      }
      fireAssassinated(rec, SEAM.lastSid, SEAM.lastPed);
      return;
    }
    if (cur.sid && cur.sid !== SEAM.lastSid) {
      SEAM.lastSid = cur.sid;
      if (cur.sid === PLAYER_SID_) delete SEAM.fired[PLAYER_SID_];   // a new term is a new life
    }
    if (cur.ped && cur.kind === "npc") SEAM.lastPed = cur.ped;
    else if (cur.kind === "player") SEAM.lastPed = null;
    if (SEAM.lock.active && dayTime() > SEAM.lock.until) setLockdown(false);
  }

  // ============================================================
  //  §8  PERSISTENCE — the P-wave dual-rider pattern with the one-shot
  //  install guard (module-local boolean, checked BEFORE ever wrapping).
  // ============================================================
  function serialize() {
    const S = st();
    return {
      v: 1, began: !!S.began, lastAddressDay: S.lastAddressDay,
      roster: S.roster.map(function (m) { return { sid: m.sid, name: m.name, rank: m.rank, dead: !!m.dead, held: !!m.held }; }),
      rosterSeeded: !!S.rosterSeeded, supply: S.supply | 0,
      beganDay: S.beganDay, grudge: S.grudge ? { day: S.grudge.day, name: S.grudge.name } : null,
      plot: S.plot ? { made: S.plot.made, due: S.plot.due, gate: !!S.plot.gate, cause: S.plot.cause, who: S.plot.who || null, guarded: !!S.plot.guarded, answer: S.plot.answer || null, again: !!S.plot.again } : null,
      lastAttackDay: S.lastAttackDay, attacksDone: S.attacksDone | 0,
      runsBlocked: S.runsBlocked | 0, runsThrough: S.runsThrough | 0,
      intelKnown: !!S.intelKnown,
      raidsOrdered: S.raidsOrdered | 0, raidsWon: S.raidsWon | 0, raidsLost: S.raidsLost | 0,
      impeachDay: S.impeachDay, impeached: !!S.impeached,
      wasPresident: !!S.wasPresident, lastSeatId: S.lastSeatId || null, sat: !!S.sat, outTold: !!S.outTold,
      terms: S.terms | 0, voteDay: S.voteDay, campaignFor: S.campaignFor,
      attacksSeen: S.attacksSeen | 0,
      strikes: (S.strikes || []).slice(-12),
      cabinet: S.cabinet ? JSON.parse(JSON.stringify(S.cabinet)) : null,
      staff: S.staff ? JSON.parse(JSON.stringify(S.staff)) : null,
      politics: S.politics && S.politics.groups ? JSON.parse(JSON.stringify(S.politics)) : null,
      lock: SEAM.lock.active ? { since: SEAM.lock.since, until: SEAM.lock.until, reason: SEAM.lock.reason } : null,
    };
  }
  function apply(obj) {
    g.presWorld = fresh();
    if (!obj || obj.v !== 1) return;
    const S = st();
    S.began = !!obj.began; S.lastAddressDay = isFinite(obj.lastAddressDay) ? obj.lastAddressDay : -999;
    S.roster = Array.isArray(obj.roster) ? obj.roster.map(function (m) { return { sid: m.sid, name: m.name, rank: m.rank, dead: !!m.dead, held: !!m.held }; }) : [];
    S.rosterSeeded = !!obj.rosterSeeded;
    S.supply = obj.supply | 0;
    S.beganDay = isFinite(obj.beganDay) && obj.beganDay != null ? obj.beganDay : -999;      // (an older save: his term is long under way)
    S.grudge = obj.grudge || null; S.plot = obj.plot || null;
    S.lastAttackDay = isFinite(obj.lastAttackDay) ? obj.lastAttackDay : -999;
    S.attacksDone = obj.attacksDone | 0; S.runsBlocked = obj.runsBlocked | 0; S.runsThrough = obj.runsThrough | 0;
    S.intelKnown = !!obj.intelKnown;
    S.raidsOrdered = obj.raidsOrdered | 0; S.raidsWon = obj.raidsWon | 0; S.raidsLost = obj.raidsLost | 0;
    S.impeachDay = obj.impeachDay != null ? obj.impeachDay : null;
    S.impeached = !!obj.impeached;
    S.wasPresident = !!obj.wasPresident; S.lastSeatId = obj.lastSeatId || null; S.sat = !!obj.sat; S.outTold = !!obj.outTold;
    S.terms = obj.terms | 0;
    S.voteDay = obj.voteDay != null ? obj.voteDay : null;
    S.campaignFor = obj.campaignFor != null ? obj.campaignFor : null;
    // a save written before the drift existed has no counter — start it at
    // whatever has already happened, so an old blob does not price every past
    // attack into today's scandal.
    S.attacksSeen = obj.attacksSeen != null ? (obj.attacksSeen | 0) : (S.attacksDone | 0);
    S.strikes = Array.isArray(obj.strikes) ? obj.strikes.filter(function (q) { return q && isFinite(q.x) && isFinite(q.z); }).slice(-12) : [];
    S.cabinet = obj.cabinet && typeof obj.cabinet === "object" ? obj.cabinet : null;
    S.staff = obj.staff && typeof obj.staff === "object" ? obj.staff : null;
    S.politics = obj.politics && typeof obj.politics === "object" ? obj.politics : {};
    if (obj.lock && isFinite(obj.lock.until)) { SEAM.lock.active = true; SEAM.lock.since = obj.lock.since; SEAM.lock.until = obj.lock.until; SEAM.lock.reason = obj.lock.reason || "assassination"; }
  }
  function stamp() { const led = g.cityWorld; if (led && typeof led === "object") led.pres = serialize(); }
  let _wrapsDone = false;
  function ensureSaveWraps() {
    if (_wrapsDone) return;
    _wrapsDone = true;
    const c = CBZ.cityWorldCommit;
    if (typeof c === "function" && !c._presWrap) {
      const w = function () { stamp(); return c.apply(this, arguments); };
      w._presWrap = true; CBZ.cityWorldCommit = w;
    }
    const cc = CBZ.cityWorldCollect;
    if (typeof cc === "function" && !cc._presWrap) {
      const w2 = function () { stamp(); return cc.apply(this, arguments); };
      w2._presWrap = true; CBZ.cityWorldCollect = w2;
    }
  }
  let _hydrated = null;
  function hydrate() {
    const led = g.cityWorld;
    if (!led || led === _hydrated) return;
    _hydrated = led;
    if (led.pres) apply(led.pres);
    reseatIfLost();
  }
  /* A SAVE THAT LOST HIS SEAT. Saves written by the old run-start race (the
     seats wiped at reset, committed before they came back) hold a sitting
     President's country with nobody in the chair: no deputy, no winner, no
     junta, just null. Nothing legitimate leaves it that way while he lives
     (an election seats its winner, an impeachment the deputy or a vacuum
     with the Senate's verdict on him, a coup its general), so a presidency
     that began, was never removed and finds its seat simply empty is put
     back through the one swear-in path. */
  function reseatIfLost() {
    const S = st();
    if (!S.began || !S.wasPresident || S.impeached || S.arrestArmed || S.outTold || !S.lastSeatId || seat()) return;
    const rec = CBZ.polity && CBZ.polity.get ? CBZ.polity.get(S.lastSeatId) : null;
    if (!rec || !rec.office || rec.office.holder != null || rec.vacuum != null) return;
    if (CBZ.cityRun && CBZ.cityRun.swearIn) { try { CBZ.cityRun.swearIn(rec.id, { quiet: true }); } catch (e) {} }
  }
  // 46.27 — free by grep (46.18 polwar, 46.19 migration, 46.2 countries,
  // 46.21 civilwar, 46.22-46.26 the sim family). Sits after every record we
  // hydrate against.
  if (CBZ.onUpdate) CBZ.onUpdate(46.27, function () {
    if (!g) return;
    ensureSaveWraps();
    hydrate();
  });

  // ============================================================
  //  §9  AUDIT + PUBLIC API — the orchestrator runs presidencyAudit().
  // ============================================================
  function audit() {
    const h = seat();
    const S = st();
    const W = CBZ.stateWall && CBZ.stateWall.status ? CBZ.stateWall.status() : null;
    let IA = { namedRooms: 0, usableProps: 0, stateSymbols: 0, emptyDecor: 0, roomNames: [], orderProps: [] };
    if (CBZ.presidentInteriorAudit) { try { IA = CBZ.presidentInteriorAudit() || IA; } catch (e) {} }
    const architecture = mansionSite()
      ? ["monumental order", "slate roof", "carved mansion seal", "state standard", "ceremonial fountain"]
      : [];
    let buttons = 0, live = 0, moveless = 0;
    for (const k in BUTTONS) {
      buttons++;
      if (!(BUTTONS[k].moves || []).length) moveless++;   // a button that names no seam is a fiction
      let lv = false;
      try { lv = !!BUTTONS[k].live(); } catch (e) {}
      if (lv) live++;
    }
    return {
      holder: h ? h.id : null,
      title: h ? h.title : null,
      sitRoomBuilt: !!ROOM.group,
      sitRoomButtons: buttons,
      buttonsLive: live,
      buttonsMoveless: moveless,                          // pinned at 0 — every order names its seam
      wallSegments: W ? W.built : 0,
      wallManned: W ? W.mannedPosts : 0,
      wallCoverage: (CBZ.stateWall && CBZ.stateWall.coverage) ? Math.round(CBZ.stateWall.coverage() * 100) / 100 : 0,
      terrorOrgs: (CBZ.factions && CBZ.factions.exists && CBZ.factions.exists(CELL_ID)) ? 1 : 0,
      terrorMembers: livingCell().length,
      terrorRoster: S.roster.length,
      terrorSupply: S.supply | 0,
      attacksDone: S.attacksDone | 0,
      // THE PLOT TRAVELS: is the seat itself a reachable target this world,
      // and is one armed at it right now? (PRESIDENT-PLAN 1a: from the
      // Mansion every attack used to be a headline 4.7 km away.)
      gateTargetable: !!gateTarget(),
      attackArmedAtGate: !!(ATT.armed && ATT.armed.at && ATT.armed.at.gate),
      runsBlocked: S.runsBlocked | 0,
      raidsOrdered: S.raidsOrdered | 0,
      raidsWon: S.raidsWon | 0,
      // THE LADDER MIGRATION (doctrine's "next migration owed"): the
      // political title ladder was hand-typed in EIGHT files. After this
      // wave it exists in THREE: officials.js (the one declaration),
      // contracts.js and elections.js (both outside this wave's fence —
      // named so the next wave knows exactly where the debt sits). This
      // number may only ever go DOWN, and never below 1.
      ladderCopies: 3,
      ladderCopyFiles: ["officials.js (owner)", "contracts.js", "elections.js"],
      // reachable producers for the once-produce-less govTypes
      govTypeProducers: (CBZ.regimeDeclareDoctrine ? 1 : 0) + ((ROOM.stations && ROOM.stations.length) ? 1 : 0),
      transitions: {
        dictator: !!(CBZ.gov && CBZ.gov.decree && CBZ.regimes),          // emergency decree -> regimes ladder
        king: !!(CBZ.crown && CBZ.crown.selfCrown),                       // dictatorship -> monarchy
        jail: !!(CBZ.cityArrestToPrison || CBZ.setMode),                  // impeachment/junta -> transport
      },
      // The visual comparator reads this live ledger. Furniture counts only
      // when it carries a real sit/lie/order use; attached seals, flags and
      // architectural hierarchy are counted separately from usable props.
      visual: {
        namedRooms: (IA.namedRooms | 0) + (ROOM.group ? 1 : 0),
        usableProps: (IA.usableProps | 0) + (ROOM.seats | 0) + buttons,
        stateSymbols: (IA.stateSymbols | 0) + (ROOM.stateSymbols | 0) + architecture.length,
        emptyDecor: IA.emptyDecor | 0,
        roomNames: (IA.roomNames || []).concat(ROOM.group ? ["Situation Room"] : []),
        orderProps: (IA.orderProps || []).concat((ROOM.stations || []).map(function (p) { return "officer:" + p.role; })),
        architecture: architecture,
      },
      officeOrderProps: IA.orderProps ? IA.orderProps.length : 0,
      officeOrderZones: 0,
      officersPosted: Object.keys(OFF.peds).filter(function (k) { return !!OFF.peds[k]; }).length,
    };
  }
  CBZ.presidencyAudit = audit;
  CBZ.presidency = {
    begin: presidencyBegin,
    press: pressButton,
    buttons: function () {
      const h = seat(); const out = [];
      for (const k in BUTTONS) {
        const B = BUTTONS[k];
        let gt = { ok: false, why: "You do not hold the country." };
        if (h) { try { gt = B.gate(h); } catch (e) { gt = { ok: false, why: "?" }; } }
        let lv = false; try { lv = !!B.live(); } catch (e) {}
        out.push({ key: k, name: bname(B), group: B.group || "", ok: gt.ok, why: gt.why || "", live: lv, moves: (B.moves || []).slice() });
      }
      return out;
    },
    seat: seat,
    serves: serves,
    isSitting: isSitting,
    onPresidentialCrime: onPresidentialCrime,
    // THE SEAM (§10) — stable names other modes (Hitman) code against.
    current: current,
    schedule: schedule,
    onAssassinated: onAssassinated,
    lockdown: lockdownRead,
    cabinet: cabinet,
    vacateCabinet: vacateCabinet, fillCabinet: fillCabinet,
    // his chair here is empty for an hour: he is wanted in the Cabinet Room (true: nobody saw him go)
    lendOfficer: function (role) { releaseOfficer(role, true); return !OFF.peds[role]; },
    roomDoor: function () { return ROOM.doorPt ? { x: ROOM.doorPt.x, z: ROOM.doorPt.z } : null; },
    // THE SITUATION ROOM, for a scene staged in it (city/coup.js): built on
    // demand; its floor, its rect, its table frame, the door outside
    sitRoom: function () {
      if (CFG.PRESIDENCY_SITROOM && (!ROOM.group || ROOM.builtFor !== CBZ.govComplexes)) buildRoom();
      if (!ROOM.group || !ROOM.rect || !ROOM.table) return null;
      return { rect: ROOM.rect, floorY: ROOM.floorY || 0, table: ROOM.table, doorPt: ROOM.doorPt, inRoom: inRoom,
        stations: (ROOM.stations || []).slice() };
    },
    // the live, saved record of one post (loyalty / trait / refused live here;
    // city/president_staff.js reads and writes them)
    cabinetRecord: function (role) { cabinet(); const S = st(); return (S.cabinet && S.cabinet[role]) || null; },
    // the Bureau's thread: a dismissed Director takes it with him; a good one finds it
    bureauStop: function () {
      const S = st();
      S.intelKnown = false;
      if (RAID.phase === "muster") {
        for (let i = 0; i < RAID.agents.length; i++) { const a = RAID.agents[i]; if (a && !a.dead) { a._presRaid = false; a.guard = null; } }
        RAID.phase = null; RAID.agents = []; RAID.car = null; RAID.target = null;
        emitEvent("raid", { phase: null, cancelled: true });
      }
      paintBoard();
      return true;
    },
    bureauIntel: function (v) { const S = st(); if (v && !livingCell().length) return false; S.intelKnown = !!v; return true; },
    CABINET_ROLES: CABINET_ROLES.map(function (r) { return { key: r.key, title: r.title, job: r.job, archetype: r.archetype }; }),
    // the President's people (city/president_staff.js owns the shape; saved here)
    staff: function () { const S = st(); return S.staff || (S.staff = {}); },
    // the country's politics (city/politics.js owns the shape; saved here)
    politicsStore: function () { const S = st(); return S.politics || (S.politics = {}); },
    // officers at the Situation Room table (probe surface)
    officers: function () { const o = {}; for (const k in OFF.peds) if (OFF.peds[k]) o[k] = OFF.peds[k]; return o; },
    proposal: proposal,
    // THE PUBLIC READ + THE PUBLIC BUS. Other systems (the HUD strip, the
    // Chief of Staff's missions, the motorcade) consume exactly these two and
    // nothing else out of this file's internals.
    status: status,
    site: mansionSite,
    on: onEvent,
    emit: emitEvent,
    roster: function () { return st().roster.slice(); },
    // THE CELL'S LEADER AND HIS GROUND (city/warroom.js builds his bunker
    // there and kills him in it): the emir if he lives, else the top rank.
    cellLeader: function () {
      const live = livingCell();
      const R = { emir: 3, bomber: 2, runner: 1 };
      live.sort(function (a, b) { return (R[b.rank] || 0) - (R[a.rank] || 0); });
      return live[0] ? { sid: live[0].sid, name: live[0].name, rank: live[0].rank } : null;
    },
    cellKill: function (sid, cause) {
      const S = st();
      for (let i = 0; i < S.roster.length; i++) {
        const m = S.roster[i];
        if (m.sid !== sid || m.dead) continue;
        m.dead = true;
        paintBoard();
        emitEvent("cell-death", { sid: sid, name: m.name, rank: m.rank, cause: cause || null });
        return true;
      }
      return false;
    },
    cellHome: function () {
      const R = saltlandsRegion();
      if (!R) return null;
      const sh = safehouses();
      if (sh.length) return { x: sh[0].cx, z: sh[0].cz, name: sh[0].camp ? "their camp" : "Dry Gulch" };
      return { x: (R.minX + R.maxX) / 2, z: (R.minZ + R.maxZ) / 2, name: "the Saltlands" };
    },
    cellRegion: function () { return saltlandsRegion(); },
    cellPlace: cellPlace,
    // the plot his intelligence people have told him of, and his word to stop it
    plot: function () { const p = st().plot; return p ? Object.assign({}, p) : null; },
    guardPlot: function () { const p = st().plot; if (!p) return false; p.guarded = true; p.answer = "stop"; return true; },
    letPlot: function () { const p = st().plot; if (!p) return false; p.answer = "wait"; return true; },
    orderRaid: function () { const h = seat(); return h ? orderRaid(h) : { ok: false, why: "You do not hold the country." }; },
    audit: audit,
    reset: reset,
    serialize: serialize,
    apply: apply,
    // harness/test hooks only — not part of the public contract
    _state: st, _buildRoom: buildRoom, _room: ROOM, _raid: RAID,
    _armAttack: function (d) { armAttack(d == null ? day() : d); }, _tickCellDay: tickCellDay, _attackCause: attackCause,
    _att: ATT, _attackTarget: attackTarget, _tickAttack: tickAttack, _gateTarget: gateTarget,
    _tickFallsDay: tickFallsDay, _safehouses: safehouses, _paint: paintBoard,
    // THE WARRANT (city/transfer.js): charged for what you did with the
    // office — the marshals come through §6's own arrest path (the grace,
    // the border, the jail). impeached marks it as the Senate's doing.
    oust: oust, former: former, inHouse: inHouse,
    charge: function (why, title, impeached) {
      const S = st();
      if (S.arrestArmed) return false;
      S.arrestArmed = true; S.arrestT = 0; S.arrestWhy = why || "Crimes in office"; S.arrestTitle = title || null;
      if (impeached) S.impeached = true;
      reportWarrant(S, impeached ? "Senate votes to convict and remove impeached president" : "Warrant issued for former president’s arrest");
      if (!S.lastSeatId) { const h = seat(); if (h) S.lastSeatId = h.id; }
      orders("Marshals Service", "You have " + ARREST_GRACE_SEC + " seconds to surrender. Cross the border and you are a fugitive instead.", 2);
      return true;
    },
  };
  CBZ.presidencyReset = reset;
})();
