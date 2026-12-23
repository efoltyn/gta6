/* ============================================================
   sim/forex.js — Stage M, step M2: THE FOREX MARKET.

   ============================================================
   SCOPE ADAPTATION (orchestrator decision, recorded here per the repo's own
   "adapt, don't silently narrow" convention — see city/polwar.js's header
   for the precedent this follows):

   BUILD-PLAN M2 as originally drafted read "Countries CRE/WMK registered;
   sim/forex.js rates...". That line dates from a MASTER-PLAN draft where
   Costa del Este/Westmark (CRE/WMK) were the ONLY other polities in the
   game. X3 shipped FIVE real top-level countries instead (city/countries.js:
   veridia/kesh/solara/mbeya + the republic), and M1 (sim/currency.js) already
   registered five currencies for exactly that roster (LBD/VDM/KSD/SOL/MBS) —
   see that file's own header for the identical reasoning. Costa del Este and
   Westmark remain, today, republic STATES (city/polity.js's buildRecords()),
   not countries; promoting them into CBZ.polity country records and minting
   CRE/WMK would (a) contradict X3's own registry, (b) double up on the
   republic's own LBD (Costa/Westmark territory already transacts in LBD),
   and (c) isn't what M1 built currencies FOR. So: M2 here is "sim/forex.js
   over the five currencies M1 already registered, plus the player-facing
   exchange" — CRE/WMK are NOT created. If a future wave ever does split
   Costa/Westmark into real countries (polity.js's own header already flags
   this as a possible M-stage move via re-parenting `parent` ids), that wave
   registers CRE/WMK in currency.js and this file's FOREIGN_CCYS/CCY_META
   tables grow by two rows — nothing here has to change shape.

   ============================================================
   THE RATE CONVENTION — every quote is "how many LBD is 1 unit of this
   currency worth" (a real-world-style FX quote, LBD the domestic numeraire,
   LBD's own "rate" is always exactly 1.0 — no float drift possible for the
   number the player's own currency reads as). This direction was picked
   (over "how many foreign units per LBD") because it makes BOTH the wealth
   scaling AND the anarchism floor read exactly as worded in the design
   brief without any inversion math at the call sites:
     - "poorer -> weaker unit" = a low-wealth country's rate is a SMALL LBD
       value (mbeya's MBS: ~$0.006 → invert for flavor and it prices out at
       ~178 MBS per dollar, "hundreds per dollar" exactly as asked).
     - "anarchism floors at 0.05x the wealth-implied rate" is a literal
       `rate = wealthImplied * 0.05` — no reciprocal needed.
   CBZ.forex.rate(from, to) still answers the more useful cross-rate
   question ("how many `to` do I get for 1 `from`") for conversion math.

   ============================================================
   THE MODEL — one seeded LCG stream, own tick, DAILY cadence (CBZ.onNewDay,
   polity.js's day-wrap subscriber) — NOT the hourly econstate/market/stocks
   cadence. Chosen and documented here because (a) the design brief's own
   ±8%/day clamp then falls out for free as "this tick's move", no day-open-
   rate bookkeeping needed to convert an hourly clamp into a daily one, and
   (b) a ~30-sample rolling history reads as roughly a month of daily closes
   on a phone sparkline — far more legible for a currency than 30 HOURS would
   be. (M3/M4/M5/M6 are all free to add a finer hourly nudge later without
   reshaping this file — the daily step is the anchor tick, not a hard
   architectural wall.)

   Per foreign currency, per day:
     base0(wealth)   = 10^(5*wealth - 3.5)   — the wealth-implied par rate
                       (documented worked examples in the header above;
                       spans ~178 MBS/$ at mbeya's .25 wealth down to a firm
                       $5.62/VDM at veridia's .85 — see WEALTH SCALING below).
     pppTerm         = repPriceIndex / countryPriceIndex (clamped .2-5): a
                       country inflating faster than the republic (its
                       EconState priceIndex — the per-country capital
                       jurisdictions X3/countries.js seeds — rising relative
                       to libertyville's) sees its currency's LBD value fall.
     carryTerm       = 1 + 1.5*(countryPolicyRate - repPolicyRate): reads
                       CBZ.centralbank && CBZ.centralbank.rate(id) with a
                       NEUTRAL_POLICY_RATE (5%) fallback on BOTH sides — M3
                       isn't built yet, so this is exactly 1.0 (no effect,
                       no distortion) until centralbank.js ships real policy
                       rates; zero forex-side edits needed that day.
     confidenceTerm  = CONF_FLOOR + (1-CONF_FLOOR)*confidence, confidence
                       (0..1, 1=calm) docked for: active war (CBZ.polwar.
                       warsOf), active civil-war fracture (CBZ.civilwar.
                       fractureOf), continuous unrest (CBZ.civilwar.unrest),
                       emergencyRule govType, approval<30 (CBZ.polity
                       record), and an active refugee outflow wave
                       (CBZ.migration.wavesOf() — "heavy emigration" reads
                       as a live war/famine-driven wave, not routine
                       day-to-day emigration under an open-border policy).
     target          = base0 * pppTerm * carryTerm * confidenceTerm (or, for
                       a country IN anarchism right now, `base0 * 0.05` flat
                       — anarchism dominates every other term while it holds).
     rate            ← rate*(1 + REVERT*(target/rate - 1) + momentum), then
                       CLAMPED to ±8% of yesterday's close (MAX_DAILY_MOVE) —
                       "readable, not chaotic".
     momentum        ← momentum*0.6 + seededNoise (trend-followers riding
                       the last few days' direction; same shape as sim/
                       stocks.js's momentum term, different cadence).

   VOLATILITY EVENTS — detected as STATE-TRANSITION EDGES (this-day's flag
   vs. yesterday's stored flag), not by hooking polwar.js/civilwar.js/
   regimes.js internals (zero edits to any of those three files):
     - war declared (wasn't at war yesterday, is today)   → shock -10%..-25%
     - war ends                                            → shock +3%..+8%
       (partial recovery — mean-reversion carries the rest over subsequent
       days as confidence/PPP normalize, never a full instant bounce-back)
     - civil-war fracture begins / ends                    → same two shocks
     - ANARCHISM ONSET → an instant SNAP to `base0*0.05` (not a graduated
       shock — "order itself has broken down", no smooth landing) held
       there (small damped noise only) until govType leaves "anarchism"
     - anarchism ENDS → a relief-bounce shock (+5%..+10%), then ordinary
       mean-reversion pulls the rest of the way back over subsequent days.
   A "shock" (CBZ.forex.shock(id, frac), also the internal primitive above)
   multiplies the rate DIRECTLY and BYPASSES the ±8%/day clamp — a real
   devaluation event isn't a smooth process, only day-to-day fundamentals
   drift is capped. This is also the public hook M5 (bond-market panics) /
   M6 (counterfeiting collapse, Soros-style speculative runs) wire into with
   zero further forex.js edits.

   ============================================================
   CONVERSION — CBZ.forex.convert(from, to, amount, venue): debits `from`
   via CBZ.currency.walletTake (refuses if short — never overdraws), credits
   `to` via CBZ.currency.walletAdd, and NEVER MINTS VALUE: the traded
   amount's LBD-equivalent value is computed once (`amount * rate(from)`),
   a real spread fee is skimmed off THAT LBD value (not re-derived on the
   `to` side, which would double-count), and the remainder is what gets
   converted at the live cross-rate. valueLBD == netLBD (credited) +
   feeLBD (booked) — always, exactly, checked by the harness.
     SPREAD: 3% at airport counters, 1.5% at the exchange desk (tighter —
     it's the "professional" venue).
   FEE BOOKING — "the spread is a real fee that goes SOMEWHERE" (repo's
   honest-money rule): the design brief says book it to "the republic's
   exchange corporation if one exists from E-wave, else the country
   treasury". Checked sim/stocks.js's E6/E7 roster (sim/corporations.js's
   COMPANIES table) for an exchange-operator company — there isn't one:
   Goldspire Trust (GLD) is a property REIT, unrelated to currency dealing,
   and MASTER-PLAN VI.6's own plan to retag it `shopKind:"exchange"` was
   never implemented (city/citytemplates.js still tags it plain "bank";
   grep confirms no `shopKind==="exchange"` read anywhere in src/). So: the
   fee is booked to CBZ.polity.get("republic").treasury (already
   LBD-denominated per M1's own documented convention) — both venues this
   wave physically sit on republic soil (the airport, the mainland bank
   lot), so the republic IS the real-world operator collecting the spread.

   ============================================================
   PLAYER VENUES — two stations, one shared panel (SPREAD is the only thing
   that differs between them):
     - AIRPORT FX COUNTER: a small kiosk just past the four check-in desks in
       city/island_airport.js's terminal. Its position derives from the live
       terminal shell published on the arena; there is no copied footprint.
     - EXCHANGE DESK: MASTER-PLAN VI.6 wanted this inside "the existing
       GOLDSPIRE TRUST bank prefab retagged shopKind:exchange" — since that
       retag never shipped (see FEE BOOKING above), there is no distinct
       "exchange" building to anchor to yet. Adaptation: the desk piggybacks
       on the ONE real, physically-built bank branch that exists today —
       city/bank.js's Meridian Trust lobby (queried via the public
       CBZ.cityBankLot() getter that file exports for external anchors). The
       desk is laid out in the bank's door-relative frame and stays inside the
       live wall shell. When a later wave ships a per-country exchange
       building, this desk remains a small relocation rather than a redesign.
   Both stations are fixtures in the one interaction registry
   (CBZ.interactions.registerFixtures: a `stations` array of {x,z,reach};
   E, Q and a tap all reach them), with no facing requirement (these are
   single free-standing props, not room corners you could be facing away
   from at arm's reach) and no per-frame visibility
   distance-gating on the geometry itself (a kiosk + a desk is a handful of
   boxes — cheap enough to just always be there, unlike the bank's full
   3-fixture lobby). The panel itself is a plain document.body-appended div
   (bank.js's loan-panel pattern) listing the 4 foreign currencies with
   buy/sell buttons at the venue's live spread and the player's own wallet
   balance per currency (CBZ.currency.walletGet).

   PHONE — city/phone.js's MARKETS app already has the clean "read-only rows
   + tiny inline sparkline" seam (E3's rows()/summary() split, E6/E7's
   stock-detail sparkline). Added a sibling "💱 CURRENCY EXCHANGE" card,
   read-only (no buy/sell in the phone — trading is a real-venue verb, per
   the design brief), reusing the exact row/sparkline/card idiom.

   ============================================================
   SIM COUPLINGS — CHEAP WHERE CLEAN, DEFERRED WHERE NOT (recorded, not
   silently dropped):
     - migration.js's wage-gap term (computePropensity's `wageGap =
       activityOf(to) - activityOf(from)`) is NOT wired through forex this
       wave: `activity` is a dimensionless EconState index (~1.0 =
       equilibrium), not a wage figure denominated in any currency — there
       is no real "wage in LBD/VDM/KSD/..." number anywhere in the codebase
       yet for forex to multiply against. Multiplying a unitless index by an
       FX rate has no dimensional meaning; inventing a real per-country wage
       figure just to wire this is out of scope for a forex-rates wave.
       Deferred to whichever future wave gives EconState a real local-
       currency wage/price level (M4's inflation work is the natural home).
     - polwar.js's reparations disbursement (tickDrips(): `payerRec.treasury
       -= amt; payeeRec.treasury += amt;`) treats both treasuries as the
       same unit today — technically wrong once two different countries'
       treasuries are truly different currencies, but NOT touched this
       wave: converting it is a real edit to polwar.js's war-economy core
       (not a forex.js change), and the task's own instruction is explicit
       that the goal is "no invasive rewrite this wave" — p8harness already
       asserts exact reparations-flow behavior against the CURRENT
       same-unit-transfer code, and risking that 70-assertion suite for a
       2-line conversion outside this file's declared scope is the wrong
       trade. Documented here as the exact spot (polwar.js's tickDrips, the
       `S.reparations` drip loop) a future wave wires
       `CBZ.forex.rate(payerCcy, payeeCcy)` into.

   ============================================================
   PERSISTENCE — WORLD state (shared economy, not per-player), so it rides
   BOTH riders every other sim/P-wave module does:
     - MULTIPLAYER: src/net/netpersist.js worldBlob()/applyWorld() carry
       serialize()/apply() as blob.fx (edited there, right beside blob.mig/
       blob.cwar).
     - SINGLE-PLAYER: wraps CBZ.cityWorldCommit/cityWorldCollect (own guard
       flag _fxWrap, the exact one-shot-install pattern every P/E-wave file
       already uses) so g.cityWorld.fx rides the localStorage ledger.
   Fresh-run reset: city/peds.js's spawnCityPeds() resets CBZ.forex right
   beside CBZ.stocks.reset() (both are "fresh city -> re-seed" sim/* resets).

   LOAD ORDER: index.html loads this immediately after sim/currency.js (the
   BUILD-PLAN's own instruction — "?v=cur1", same version bucket as
   currency.js) — BEFORE city/countries.js/polity.js/polwar.js/civilwar.js/
   migration.js even exist yet. That's fine: this file only DEFINES
   functions and registers one CBZ.onNewDay callback at parse time; every
   cross-module read inside that callback (CBZ.polwar.warsOf, CBZ.civilwar.
   fractureOf, CBZ.migration.wavesOf, CBZ.polity.get, CBZ.econState.get) is
   guarded (`typeof X === "function"`) and only actually CALLED once real
   gameplay ticks fire, long after every script on the page has loaded —
   the same "guarded optional read, resolved at call time not parse time"
   convention city/countries.js's own econstate-seeding tick already uses.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  if (!g) return;

  function num(n, d) { n = +n; return isFinite(n) ? n : (d || 0); }
  function clampNum(lo, hi, v) { return Math.max(lo, Math.min(hi, v)); }
  function clamp01(v) { return clampNum(0, 1, v); }

  // ============================================================
  //  THE ROSTER — the 4 foreign currencies M1 registered (LBD is the
  //  numeraire and needs no rate record of its own).
  // ============================================================
  const CCY_META = {
    VDM: { countryId: "veridia" },
    KSD: { countryId: "kesh" },
    SOL: { countryId: "solara" },
    MBS: { countryId: "mbeya" },
  };
  const FOREIGN_CCYS = ["VDM", "KSD", "SOL", "MBS"];
  // wealthOf() fallback — used only if CBZ.polity hasn't registered the
  // country yet (very early boot / a trimmed harness); mirrors city/
  // countries.js's own wealthLevel numbers verbatim so the initial-rate
  // spread is identical either way.
  const FALLBACK_WEALTH = { veridia: 0.85, kesh: 0.35, solara: 0.6, mbeya: 0.25 };

  // ============================================================
  //  TUNING (all constants in one place, per repo convention)
  // ============================================================
  const RATE_FLOOR = 0.00005;          // never let a rate hit exactly 0 (division safety)
  const INITIAL_WEALTH_COEF = 5, INITIAL_WEALTH_OFFSET = -3.5;  // rate0(wealth) = 10^(coef*wealth+offset) — see header worked examples
  const PPP_CLAMP_LO = 0.2, PPP_CLAMP_HI = 5;
  const CARRY_COEF = 1.5;
  const NEUTRAL_POLICY_RATE = 0.05;    // M3 fallback on both sides -> carryTerm stays exactly 1.0 this wave
  const CONF_FLOOR = 0.25;             // worst-case (non-anarchic) confidence still leaves 25% of baseline value
  const CONF_WAR = 0.30, CONF_FRACTURE = 0.35, CONF_UNREST_COEF = 0.25;
  const CONF_EMERGENCY = 0.15, CONF_APPROVAL_T = 30, CONF_APPROVAL_COEF = 0.20, CONF_WAVE = 0.15;
  const REVERT = 0.12;                 // /day mean-reversion toward target
  const MOM_DECAY = 0.6;
  const NOISE_AMPL = 0.01;             // seeded daily noise amplitude
  const MAX_DAILY_MOVE = 0.08;         // "readable, not chaotic" — ±8%/day clamp on the CONTINUOUS term only
  const WAR_SHOCK_MIN = 0.10, WAR_SHOCK_RANGE = 0.15;      // -10%..-25%
  const RECOVERY_MIN = 0.03, RECOVERY_RANGE = 0.05;        // +3%..+8% (partial — never a full instant bounce)
  const ANARCHY_FLOOR_MULT = 0.05;
  const ANARCHY_RECOVERY_MIN = 0.05, ANARCHY_RECOVERY_RANGE = 0.05;  // +5%..+10% relief bounce on exit
  const HIST_CAP = 30;                 // ~a month of daily closes
  const MOM_TREND_EPS = 0.0015;        // stocks.js's own trend-arrow threshold, reused
  const SPREAD = { airport: 0.03, desk: 0.015 };

  // own seeded LCG (never Math.random — repo convention for world state), a
  // distinct seed from every other sim/* stream so none of them correlate.
  const INITIAL_SEED = 482163897 & 0x7fffffff;
  let _seed = INITIAL_SEED;
  function rng() { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; }

  // ============================================================
  //  CROSS-MODULE READS — every one guarded, resolved at CALL time (see
  //  header's LOAD ORDER note).
  // ============================================================
  function wealthOf(countryId) {
    const rec = (CBZ.polity && CBZ.polity.get) ? CBZ.polity.get(countryId) : null;
    if (rec && isFinite(rec.wealthLevel)) return clamp01(rec.wealthLevel);
    return FALLBACK_WEALTH[countryId] != null ? FALLBACK_WEALTH[countryId] : 0.5;
  }
  // capIdFor(countryId) -> the EconState jurisdiction id for that country's
  // capital settlement (mirrors city/relations.js's own private
  // capitalEconIdFor() — not exported there, so reimplemented here; small,
  // self-contained, same read pattern).
  function capIdFor(countryId) {
    if (countryId === "republic") return (CBZ.econState && CBZ.econState.DEFAULT_ID) || "libertyville";
    const cd = (CBZ.COUNTRIES || []).find(function (c) { return c.id === countryId; });
    if (!cd) return null;
    const cap = (cd.settlements || []).find(function (s) { return s.capital; });
    return cap ? cap.id : null;
  }
  function econPI(id) {
    if (!id || !CBZ.econState || typeof CBZ.econState.get !== "function") return 1.0;
    const st = CBZ.econState.get(id);
    return (st && isFinite(st.priceIndex)) ? st.priceIndex : 1.0;
  }
  // M3 seam: CBZ.centralbank.rate(id) doesn't exist yet — neutral fallback
  // on both sides means carryTerm is exactly 1.0 until it does.
  function policyRateOf(id) {
    if (CBZ.centralbank && typeof CBZ.centralbank.rate === "function") {
      const r = CBZ.centralbank.rate(id);
      if (isFinite(r)) return r;
    }
    return NEUTRAL_POLICY_RATE;
  }

  // ============================================================
  //  INITIAL RATE — wealth-implied par value (LBD terms). See header for
  //  the worked examples (mbeya ~$0.0056 -> ~178 MBS/$; veridia ~$5.62/VDM).
  // ============================================================
  function rate0(wealth) {
    wealth = clamp01(isFinite(wealth) ? wealth : 0.5);
    return Math.pow(10, INITIAL_WEALTH_COEF * wealth + INITIAL_WEALTH_OFFSET);
  }

  // ============================================================
  //  STATE — g.forexState.rates[ccy] = {rate, momentum, history[], prevWar,
  //  prevFracture, prevAnarchic}
  // ============================================================
  function freshRow(ccyId) {
    const wealth = wealthOf(CCY_META[ccyId].countryId);
    const r0 = rate0(wealth);
    // M6 (sim/hyperinflation.js): `delisted` — dollarization's "currency
    // delists from forex (rate frozen/removed from active set — keep
    // history)". A frozen row is simply skipped by dayTick/list() below;
    // quote()/history() still resolve it on purpose (keep history readable).
    return { rate: r0, momentum: 0, history: [r0], prevWar: false, prevFracture: false, prevAnarchic: false, delisted: false };
  }
  function reset() {
    _seed = INITIAL_SEED;
    const rates = {};
    for (let i = 0; i < FOREIGN_CCYS.length; i++) rates[FOREIGN_CCYS[i]] = freshRow(FOREIGN_CCYS[i]);
    g.forexState = { rates: rates };
  }
  function ensureInit() {
    if (!g.forexState || !g.forexState.rates || typeof g.forexState.rates !== "object") { reset(); return; }
    // idempotent partial-heal (mirrors sim/stocks.js's lazy-listing precedent):
    // a currency somehow missing (future roster growth, a stale save) gets
    // seeded fresh rather than throwing.
    for (let i = 0; i < FOREIGN_CCYS.length; i++) {
      const id = FOREIGN_CCYS[i];
      if (!g.forexState.rates[id]) g.forexState.rates[id] = freshRow(id);
    }
  }
  function pushHist(st, v) {
    st.history.push(v);
    if (st.history.length > HIST_CAP) st.history.shift();
  }
  // applyShockOn: the internal primitive — direct multiply, BYPASSES the
  // daily clamp (a real devaluation/relief event isn't a smooth process; see
  // header). Feeds a decaying echo into momentum so the trend continues for
  // a few days after the jolt, same "shock nudges momentum" idea sim/
  // stocks.js's own shock() uses, just applied to rate directly here too
  // (a currency event needs to be felt NOW, not two ticks from now).
  function applyShockOn(st, frac) {
    st.rate = Math.max(RATE_FLOOR, st.rate * (1 + frac));
    st.momentum += frac * 0.3;
  }

  // ============================================================
  //  THE DAILY STEP — one currency.
  // ============================================================
  function stepCurrency(ccyId, repPI, repPolicyRate) {
    const meta = CCY_META[ccyId];
    const st = g.forexState.rates[ccyId];
    const countryId = meta.countryId;
    const wealth = wealthOf(countryId);
    const rec = (CBZ.polity && CBZ.polity.get) ? CBZ.polity.get(countryId) : null;
    const govType = rec ? rec.govType : "democracy";
    const approval = (rec && isFinite(rec.approval)) ? rec.approval : 55;
    const capId = capIdFor(countryId);
    const countryPI = econPI(capId);

    const warActive = !!(CBZ.polwar && typeof CBZ.polwar.warsOf === "function" && CBZ.polwar.warsOf(countryId).length);
    const fractureActive = !!(CBZ.civilwar && typeof CBZ.civilwar.fractureOf === "function" && CBZ.civilwar.fractureOf(countryId));
    const unrest = (CBZ.civilwar && typeof CBZ.civilwar.unrest === "function") ? clamp01(CBZ.civilwar.unrest(countryId)) : 0;
    const waveActive = !!(CBZ.migration && typeof CBZ.migration.wavesOf === "function" && CBZ.migration.wavesOf()[countryId]);
    const anarchic = govType === "anarchism";

    const base0 = rate0(wealth);

    // ---- EDGE-TRIGGERED VOLATILITY EVENTS (transitions since yesterday) ----
    if (anarchic && !st.prevAnarchic) {
      st.rate = Math.max(RATE_FLOOR, base0 * ANARCHY_FLOOR_MULT);  // instant collapse — no smooth landing
      st.momentum = -0.05;
    }
    if (!anarchic && st.prevAnarchic) applyShockOn(st, ANARCHY_RECOVERY_MIN + rng() * ANARCHY_RECOVERY_RANGE);
    if (warActive && !st.prevWar) applyShockOn(st, -(WAR_SHOCK_MIN + rng() * WAR_SHOCK_RANGE));
    if (!warActive && st.prevWar) applyShockOn(st, RECOVERY_MIN + rng() * RECOVERY_RANGE);
    if (fractureActive && !st.prevFracture) applyShockOn(st, -(WAR_SHOCK_MIN + rng() * WAR_SHOCK_RANGE));
    if (!fractureActive && st.prevFracture) applyShockOn(st, RECOVERY_MIN + rng() * RECOVERY_RANGE);
    st.prevWar = warActive; st.prevFracture = fractureActive; st.prevAnarchic = anarchic;

    // ---- CONTINUOUS TARGET: PPP x carry x confidence ----
    const pppRatio = clampNum(PPP_CLAMP_LO, PPP_CLAMP_HI, (countryPI > 0 && repPI > 0) ? repPI / countryPI : 1);
    const countryPolicyRate = policyRateOf(countryId);
    const carryTerm = 1 + CARRY_COEF * (countryPolicyRate - repPolicyRate);

    let conf = 1.0;
    if (warActive) conf -= CONF_WAR;
    if (fractureActive) conf -= CONF_FRACTURE;
    conf -= CONF_UNREST_COEF * unrest;
    if (govType === "emergencyRule") conf -= CONF_EMERGENCY;
    if (approval < CONF_APPROVAL_T) conf -= CONF_APPROVAL_COEF * clamp01((CONF_APPROVAL_T - approval) / CONF_APPROVAL_T);
    if (waveActive) conf -= CONF_WAVE;
    conf = clamp01(conf);
    const confMult = CONF_FLOOR + (1 - CONF_FLOOR) * conf;

    const target = anarchic
      ? Math.max(RATE_FLOOR, base0 * ANARCHY_FLOOR_MULT)
      : Math.max(RATE_FLOOR, base0 * pppRatio * carryTerm * confMult);

    // ---- mean-reversion + momentum + noise, clamped ±8%/day ----
    st.momentum = st.momentum * MOM_DECAY + (rng() - 0.5) * NOISE_AMPL * (anarchic ? 0.4 : 1);
    const prev = st.rate;
    let raw = prev * (1 + REVERT * (target / prev - 1) + st.momentum);
    raw = Math.max(RATE_FLOOR, raw);
    const lo = prev * (1 - MAX_DAILY_MOVE), hi = prev * (1 + MAX_DAILY_MOVE);
    raw = Math.max(lo, Math.min(hi, raw));
    st.rate = raw;

    pushHist(st, st.rate);
  }

  function dayTick() {
    ensureInit();
    const repPI = econPI((CBZ.econState && CBZ.econState.DEFAULT_ID) || "libertyville");
    const repPolicyRate = policyRateOf("republic");
    for (let i = 0; i < FOREIGN_CCYS.length; i++) {
      const id = FOREIGN_CCYS[i];
      if (g.forexState.rates[id] && g.forexState.rates[id].delisted) continue;   // M6: frozen, see delist()
      try { stepCurrency(id, repPI, repPolicyRate); }
      catch (e) { try { console.error("[forex] dayTick failed for " + id, e); } catch (e2) {} }
    }
  }
  // CBZ.onNewDay is city/polity.js's own function — polity.js loads LATER
  // than this file (see header's LOAD ORDER note), so it does NOT exist yet
  // at this parse-time call. Deferred: the persistence install tick below
  // (which DOES run after every script has loaded, since it only fires once
  // real gameplay ticks start) registers this subscriber once, the same
  // "resolved at call time, not parse time" idiom the rest of this file uses.
  let _dayTickRegistered = false;
  function ensureDayTickRegistered() {
    if (_dayTickRegistered) return;
    if (CBZ.onNewDay) { CBZ.onNewDay(dayTick); _dayTickRegistered = true; }
  }

  // ============================================================
  //  READS
  // ============================================================
  function rateLBD(id) {
    if (!id || id === "LBD") return 1.0;
    ensureInit();
    const st = g.forexState.rates[id];
    return st ? st.rate : 1.0;
  }
  // rate(from, to) -> how many `to` you get for 1 `from` (spread-free quote
  // math — rate(a,b)*rate(b,a) === 1 exactly, by construction).
  function rate(from, to) {
    from = from || "LBD"; to = to || "LBD";
    if (from === to) return 1.0;
    const a = rateLBD(from), b = rateLBD(to);
    return b > 0 ? a / b : 0;
  }
  function trendOf(momentum) {
    return momentum > MOM_TREND_EPS ? "up" : (momentum < -MOM_TREND_EPS ? "down" : "flat");
  }
  function quote(ccyId) {
    ensureInit();
    if (ccyId === "LBD") return { id: "LBD", rate: 1, momentum: 0, trend: "flat", history: [1, 1] };
    const st = g.forexState.rates[ccyId];
    if (!st) return null;
    return { id: ccyId, rate: st.rate, momentum: st.momentum, trend: trendOf(st.momentum), history: st.history.slice() };
  }
  function list() {
    ensureInit();
    const out = [];
    for (let i = 0; i < FOREIGN_CCYS.length; i++) {
      const id = FOREIGN_CCYS[i];
      if (g.forexState.rates[id] && g.forexState.rates[id].delisted) continue;   // M6: removed from the active set, see delist()
      const q = quote(id); if (q) out.push(q);
    }
    return out;
  }
  function history(ccyId) {
    const q = quote(ccyId);
    return q ? q.history : [];
  }

  // ============================================================
  //  CONVERSION — see header for the fee-booking rationale (republic
  //  treasury; no exchange-operator company exists to own it instead).
  // ============================================================
  function bookFee(feeLBD) {
    if (!(feeLBD > 0)) return;
    const rep = (CBZ.polity && CBZ.polity.get) ? CBZ.polity.get("republic") : null;
    if (rep) rep.treasury = (rep.treasury || 0) + feeLBD;
  }
  function convert(from, to, amount, venue) {
    ensureInit();
    from = from || "LBD"; to = to || "LBD";
    amount = +amount;
    if (!(amount > 0)) return { ok: false, reason: "amount" };
    if (!CBZ.currency || typeof CBZ.currency.walletGet !== "function") return { ok: false, reason: "no-currency" };
    if (from === to) return { ok: false, reason: "same-currency" };
    const have = CBZ.currency.walletGet(from);
    if (have < amount) return { ok: false, reason: "insufficient", have: have };

    const spread = SPREAD[venue] != null ? SPREAD[venue] : SPREAD.airport;
    const rFrom = rateLBD(from), rTo = rateLBD(to);
    const valueLBD = amount * rFrom;
    const feeLBD = valueLBD * spread;
    const netLBD = valueLBD - feeLBD;
    const got = rTo > 0 ? netLBD / rTo : 0;

    if (!CBZ.currency.walletTake(from, amount)) return { ok: false, reason: "insufficient" };
    CBZ.currency.walletAdd(to, got);
    bookFee(feeLBD);

    return { ok: true, got: got, fee: feeLBD, feeCurrency: "LBD", rate: rTo > 0 ? rFrom / rTo : 0, venue: venue || "airport", spread: spread };
  }
  // public shock hook — the internal primitive above, exposed for external
  // callers (M5 bond-panic contagion, M6 Soros-run/counterfeit-collapse
  // events) with zero further forex.js edits.
  function shock(ccyId, frac) {
    ensureInit();
    const st = g.forexState.rates[ccyId];
    if (!st || !isFinite(frac)) return false;
    applyShockOn(st, frac);
    pushHist(st, st.rate);
    return true;
  }
  // ============================================================
  //  M6 (sim/hyperinflation.js) PUBLIC HOOKS
  // ============================================================
  // delist(ccyId, flag=true) — dollarization: the currency stops moving
  // (dayTick/list() above both skip it) but quote()/history() keep resolving
  // it so a save/UI can still show "this used to be VDM" after the fact.
  // Idempotent, reversible (flag=false re-lists it) though M6 never actually
  // calls it that way — documented as the seam a future re-issue wave would
  // use (see sim/hyperinflation.js's own dollarization header for why
  // reversal is out of scope this wave).
  function delist(ccyId, flag) {
    ensureInit();
    const st = g.forexState.rates[ccyId];
    if (!st) return false;
    st.delisted = flag !== false;
    return true;
  }
  function isDelisted(ccyId) {
    ensureInit();
    const st = g.forexState.rates[ccyId];
    return !!(st && st.delisted);
  }
  // rescale(ccyId, factor) — redenomination's "forex rate ×= 10^k (real rate
  // unchanged)": a straight multiply of the live rate AND every history
  // sample (so a phone sparkline doesn't show a fake cliff the instant the
  // zeros come off) — never routed through applyShockOn (that's a REAL
  // devaluation/relief event; this is pure unit relabeling, no economic
  // content, so momentum is deliberately left untouched).
  function rescale(ccyId, factor) {
    ensureInit();
    const st = g.forexState.rates[ccyId];
    if (!st || !(factor > 0) || !isFinite(factor)) return false;
    st.rate = Math.max(RATE_FLOOR, st.rate * factor);
    for (let i = 0; i < st.history.length; i++) st.history[i] = Math.max(RATE_FLOOR, st.history[i] * factor);
    return true;
  }

  // ============================================================
  //  PERSISTENCE
  // ============================================================
  function serialize() {
    ensureInit();
    const out = { v: 1, rates: {} };
    for (let i = 0; i < FOREIGN_CCYS.length; i++) {
      const id = FOREIGN_CCYS[i], st = g.forexState.rates[id];
      out.rates[id] = {
        rate: st.rate, momentum: st.momentum, history: st.history.slice(),
        prevWar: !!st.prevWar, prevFracture: !!st.prevFracture, prevAnarchic: !!st.prevAnarchic,
        delisted: !!st.delisted,
      };
    }
    return out;
  }
  function apply(obj) {
    if (!obj || obj.v !== 1) return;
    reset();
    if (obj.rates) for (let i = 0; i < FOREIGN_CCYS.length; i++) {
      const id = FOREIGN_CCYS[i], src = obj.rates[id];
      if (!src || !isFinite(src.rate)) continue;
      const st = g.forexState.rates[id];
      st.rate = Math.max(RATE_FLOOR, +src.rate);
      st.momentum = isFinite(src.momentum) ? +src.momentum : 0;
      st.history = Array.isArray(src.history) ? src.history.slice(-HIST_CAP) : [st.rate];
      st.prevWar = !!src.prevWar; st.prevFracture = !!src.prevFracture; st.prevAnarchic = !!src.prevAnarchic;
      st.delisted = !!src.delisted;
    }
  }

  CBZ.forex = {
    FOREIGN_CCYS: FOREIGN_CCYS.slice(),
    SPREAD: SPREAD,
    rate: rate,
    quote: quote,
    list: list,
    history: history,
    convert: convert,
    shock: shock,
    delist: delist,
    isDelisted: isDelisted,
    rescale: rescale,
    serialize: serialize,
    apply: apply,
    reset: reset,
    // harness/test-only hooks — not part of the public contract (mirrors
    // regimes.js's own _forceGov / polwar.js's own _forceDesperate precedent).
    _dayTick: dayTick, _state: function () { ensureInit(); return g.forexState; }, _rate0: rate0,
  };

  // ============================================================
  //  SINGLE-PLAYER PERSIST — sim/stocks.js's g.cityWorld pattern, verbatim:
  //  stamp before the existing commit/collect save hooks run, hydrate back
  //  out whenever that ledger object's REFERENCE changes. Own guard flag
  //  (_fxWrap), the P5 chain-growth one-shot install fix every P/E-wave file
  //  already uses.
  // ------------------------------------------------------------
  function stampFx() {
    const led = g.cityWorld;
    if (led && typeof led === "object") led.fx = serialize();
  }
  let _ensureFxSaveWraps_done = false;
  function ensureFxSaveWraps() {
    if (_ensureFxSaveWraps_done) return;
    _ensureFxSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._fxWrap) {
      const w = function () { stampFx(); return commit.apply(this, arguments); };
      w._fxWrap = true; CBZ.cityWorldCommit = w;
    }
    if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._fxWrap) {
      const col = CBZ.cityWorldCollect;
      const wc = function () { stampFx(); return col.apply(this, arguments); };
      wc._fxWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  let _hydratedFxLedger = null;
  function hydrateFxFromLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydratedFxLedger) return;
    _hydratedFxLedger = led;
    if (led.fx) apply(led.fx);
  }
  if (CBZ.onUpdate) {
    // next free slot after city/civilwar.js's own 46.21 install tick — same
    // install-tick family, and by the time this frame's tick runs, civilwar's
    // own rehydrate has already settled for the same ledger swap.
    CBZ.onUpdate(46.22, function () {
      if (!g) return;
      ensureDayTickRegistered();
      ensureFxSaveWraps();
      hydrateFxFromLedger();
    });
  }

  // ============================================================
  //  PLAYER VENUES — airport FX counter + exchange desk. Headless-safe: the
  //  ENGINE above is fully live without THREE; everything past this guard is
  //  fixtures + interact-prompt UI only (mirrors city/bank.js's own
  //  engine/fixtures split).
  // ============================================================
  if (!window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;

  const REACH = 3.2;
  const V = {
    arena: null, group: null, built: false, deskBuilt: false, stations: [],
  };

  let VM = null;
  function vmats() {
    if (VM) return VM;
    VM = {
      kiosk: CBZ.cmat(0x2c4a3a),
      kioskFace: CBZ.cmat(0x16241c),
      screen: CBZ.cmat(0x5bffb0, { emissive: 0x2a8a5e, ei: 0.6 }),
      desk: CBZ.cmat(0x3a2c20),
      deskTop: CBZ.cmat(0xcaa64a),
    };
    return VM;
  }
  function vtag(text, color, sx, sy) {
    if (!CBZ.makeLabelSprite) return null;
    const s = CBZ.makeLabelSprite(text, { color: color || "#bcffe0" });
    s.scale.set(sx || 1.8, sy || 0.44, 1);
    return s;
  }
  function vbox(w, h, d, mat) {
    const m = new THREE.Mesh(CBZ.boxGeom(w, h, d), mat);
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }

  // The airport publishes the cityMakeBuilding terminal shell. Derive the
  // fifth check-in position from that live host so world-layout changes move
  // shell and kiosk as one object.
  /* THE BUREAU DE CHANGE. It was three boxes: a green block, a dark slab on
     its face and a glowing chip. A real one is a small secure room you talk
     into through glass: a counter wall with a shelf, a glazed screen above
     it with a speaking grille and a cash tray, solid sides and back with
     the clerk's door, a roof with the name on its fascia, the rates on a
     lit board, and inside it a desk, a screen, a note counter and the safe
     under the counter where nobody outside can see it. Built from
     city/airport_fitout.js's pen when the airport kit is loaded. The
     customers' side faces into the hall (-z), as it did. */
  function buildAirportKiosk(root, terminal) {
    const m = vmats();
    const p = {
      x: (+terminal.ox || 0) + (+terminal.w || 20) / 2 - 10,
      z: (+terminal.oz || 0) + (+terminal.d || 10) / 2 - 3,
    };
    const group = new THREE.Group();
    root.add(group);
    const K = CBZ.airfieldParts, F = K && K.fit;
    const BW = 3.4, BD = 2.4, BH = 2.3;
    if (F && F.Pen) {
      const B = {}, pen = F.Pen(B);
      pen.push(p.x, 0.08, p.z, Math.PI);                 // the booth's +z is the customers' side
      pen.box("frame", BW + 0.1, 0.1, BD + 0.1, 0, 0.05, 0);
      // the counter wall and its shelf; the glazed screen over it in a steel frame
      pen.box("lam", BW, 0.98, 0.1, 0, 0.59, BD / 2 - 0.05);
      pen.box("stone", BW + 0.1, 0.04, 0.42, 0, 1.1, BD / 2 + 0.06);
      pen.box("glass", BW - 0.16, BH - 1.2, 0.03, 0, 1.12 + (BH - 1.2) / 2, BD / 2 - 0.05);
      for (const x of [-BW / 2 + 0.04, -0.57, 0.57, BW / 2 - 0.04]) pen.box("steel", 0.06, BH - 1.1, 0.1, x, 1.1 + (BH - 1.1) / 2, BD / 2 - 0.05);
      pen.box("steel", BW, 0.08, 0.1, 0, BH + 0.04, BD / 2 - 0.05);
      pen.cyl("steel", 0.09, 0.09, 0.04, 0, 1.55, BD / 2 - 0.05, 12, Math.PI / 2);         // the speaking grille
      pen.box("steel", 0.42, 0.03, 0.34, 0, 1.135, BD / 2 - 0.05);                         // the cash tray under the glass
      for (const sx of [-1, 1]) pen.box("steel", 0.02, 0.05, 0.34, sx * 0.21, 1.15, BD / 2 - 0.05);
      // sides and back, the clerk's door in the back
      for (const sx of [-1, 1]) pen.box("lam", 0.1, BH, BD, sx * (BW / 2 - 0.05), 0.1 + BH / 2, 0);
      pen.box("lam", BW - 1.2, BH, 0.1, -0.6, 0.1 + BH / 2, -BD / 2 + 0.05);
      pen.box("lam", 1.2, BH - 2.08, 0.1, BW / 2 - 0.6, 2.18 + (BH - 2.08) / 2, -BD / 2 + 0.05);
      pen.box("door", 0.92, 2.04, 0.05, BW / 2 - 0.6, 1.12, -BD / 2 + 0.05);
      for (const dx of [-0.5, 0.5]) pen.box("frame", 0.06, 2.1, 0.14, BW / 2 - 0.6 + dx, 1.15, -BD / 2 + 0.05);
      pen.box("frame", 1.06, 0.06, 0.14, BW / 2 - 0.6, 2.2, -BD / 2 + 0.05);
      pen.box("steel", 0.05, 0.16, 0.02, BW / 2 - 0.95, 1.1, -BD / 2 - 0.01);
      // the roof, and the fascia that carries the name
      pen.box("frame", BW + 0.5, 0.12, BD + 0.5, 0, BH + 0.2, 0);
      pen.box("frame", BW + 0.5, 0.46, 0.1, 0, BH + 0.49, BD / 2 + 0.2);
      // the rates, on a lit board inside the glass and another on the side toward the doors
      pen.box("frame", 0.86, 0.66, 0.05, -1.08, 1.75, BD / 2 - 0.2);
      pen.box("rate", 0.78, 0.58, 0.012, -1.08, 1.75, BD / 2 - 0.172);
      pen.box("frame", 0.05, 0.8, 1.0, BW / 2 + 0.03, 1.6, 0.2);
      pen.box("rate", 0.012, 0.72, 0.92, BW / 2 + 0.06, 1.6, 0.2);
      // inside: the clerk's desk under the counter, screen, note counter, stool, the safe out of sight
      pen.box("wood", BW - 0.3, 0.04, 0.6, 0, 0.84, BD / 2 - 0.42);
      F.monitor(pen, 0.9, 0.86, BD / 2 - 0.5, Math.PI, 0.42);
      pen.box("pale", 0.3, 0.24, 0.26, 0.2, 0.98, BD / 2 - 0.45);
      pen.box("frame", 0.22, 0.02, 0.1, 0.2, 1.1, BD / 2 - 0.42);
      pen.box("frame", 0.5, 0.56, 0.5, -1.1, 0.38, BD / 2 - 0.45);
      pen.cyl("steel", 0.05, 0.05, 0.03, -1.1, 0.4, BD / 2 - 0.71, 8, Math.PI / 2);
      F.stool(pen, 0.3, -0.1, 0.62);
      pen.box("lit", BW - 0.6, 0.03, 0.14, 0, BH + 0.12, 0.3);
      pen.pop();
      const M = {
        // (neutral dark panels with steel trim: the green block it replaced read as a toy)
        frame: CBZ.cmat(0x2b3037), lam: CBZ.cmat(0x1c1f22), stone: CBZ.cmat(0x24272b), steel: K.steelMat(0x8c9298), glass: K.glassMat(0.36),
        door: CBZ.cmat(0x4f6274), wood: K.woodMat(0xa68461), pale: CBZ.cmat(0x8e9498), rubber: CBZ.cmat(0x17191c),
        // the rate boards carry rows of figures (the terminal's own board texture), not a blank glow
        rate: K.fidsTex ? new THREE.MeshLambertMaterial({ map: K.fidsTex(), emissive: 0xffffff, emissiveMap: K.fidsTex(), emissiveIntensity: 0.9 }) : m.screen,
        screen: m.screen, lit: CBZ.cmat(0xfff4dc, { emissive: 0xfff4dc, ei: 0.5 }),
      };
      for (const k of Object.keys(B)) K.addMerged(group, B[k], M[k] || M.frame, { cast: k !== "glass", receive: k !== "glass" });
    } else {
      // (no airport kit in this build: the counter alone, so the verb still has a thing to stand at)
      const body = vbox(BW, 1.1, 0.9, m.kiosk);
      body.position.set(p.x, 0.55, p.z);
      group.add(body);
    }
    if (CBZ.colliders) CBZ.colliders.push({ minX: p.x - BW / 2, maxX: p.x + BW / 2, minZ: p.z - BD / 2, maxZ: p.z + BD / 2, y0: 0, y1: BH + 0.3 });
    const lab = vtag("CURRENCY EXCHANGE", "#9fffce", 2.8, 0.44);
    if (lab) { lab.position.set(p.x, BH + 0.57, p.z - BD / 2 - 0.27); lab.rotation.y = Math.PI; group.add(lab); }
    if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("forex-airport", terminal, group);
    // (the place you stand to deal is the counter's front, not the middle of the room)
    return { x: p.x, z: p.z - BD / 2 + 0.2, group: group };
  }
  // Exchange desk: piggybacks on the mainland bank lot's public position
  // getter, but uses the building's inward/tangent frame. Depth is measured
  // from the door wall, exactly as the bank's own teller/ATM layout measures
  // it, so no facade orientation can put this fixture on the pavement.
  function buildExchangeDesk(root, lot) {
    // A BANK WITH A TELLER LINE HAS AN EXCHANGE WINDOW IN IT (city/bank.js
    // CBZ.bankPlan: its own position on the counter, glass, a rate board and a
    // lit sign). The counter is where you stand in front of that window. What
    // stood here was a beige box in the middle of the hall with a card
    // floating over it; it is kept only for a bank too small for the line.
    const WP = lot._bankPlan;
    if (WP && WP.full && WP.fx && typeof WP.W === "function") {
      const p = WP.W(WP.hall1 - 0.55, WP.fx.u);
      return { x: p.x, z: p.z, group: null };
    }
    const m = vmats();
    const b = lot.building;
    const door = b.door || b.localDoor || { nx: 0, nz: 1 };
    const inx = +door.nx || 0, inz = +door.nz || 0;
    const tx = -inz, tz = inx;
    const w = +b.w || 10, d = +b.d || 10;
    const wt = b.wt != null ? +b.wt : 0.4;
    const halfIn = (Math.abs(inx) > Math.abs(inz) ? w : d) / 2;
    const halfTan = (Math.abs(inx) > Math.abs(inz) ? d : w) / 2;
    const depth = Math.min(2 * halfIn - wt - 0.6, Math.max(2.6, halfIn * 0.45));
    const lat = Math.min(4.0, Math.max(0, halfTan - wt - 1.2));
    const cx = b.ox != null ? +b.ox : +lot.cx;
    const cz = b.oz != null ? +b.oz : +lot.cz;
    const x = cx + inx * (depth - halfIn) + tx * lat;
    const z = cz + inz * (depth - halfIn) + tz * lat;
    const group = new THREE.Group();
    root.add(group);
    const deskW = Math.abs(tx) * 1.6 + Math.abs(inx) * 0.9;
    const deskD = Math.abs(tz) * 1.6 + Math.abs(inz) * 0.9;
    const desk = vbox(deskW, 0.78, deskD, m.desk);
    desk.position.set(x, 0.39, z);
    group.add(desk);
    const topW = Math.abs(tx) * 1.68 + Math.abs(inx) * 0.98;
    const topD = Math.abs(tz) * 1.68 + Math.abs(inz) * 0.98;
    const top = vbox(topW, 0.06, topD, m.deskTop);
    top.position.set(x, 0.79, z);
    group.add(top);
    const scrW = Math.abs(tx) * 0.4 + Math.abs(inx) * 0.05;
    const scrD = Math.abs(tz) * 0.4 + Math.abs(inz) * 0.05;
    const scr = vbox(scrW, 0.3, scrD, m.screen);
    scr.position.set(x, 0.98, z);
    group.add(scr);
    if (CBZ.colliders) CBZ.colliders.push({
      minX: x - topW / 2, maxX: x + topW / 2,
      minZ: z - topD / 2, maxZ: z + topD / 2, y0: 0, y1: 0.85,
    });
    const lab = vtag("EXCHANGE DESK", "#bcd0ff", 1.8, 0.36);
    if (lab) { lab.position.set(x - inx * 0.46, 1.06, z - inz * 0.46); lab.rotation.y = Math.atan2(-inx, -inz); group.add(lab); }
    if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("forex-bank", b, group);
    return { x: x, z: z, group: group };
  }

  // self-healing ensure() (gunstore/bank.js precedent): airport kiosk is
  // static-coordinate and builds as soon as an arena exists; the desk polls
  // each frame until city/bank.js's own lazy lobby build has landed (bank.js
  // builds ITS lot lazily too — see that file's own ensure()).
  function ensure() {
    const arena = CBZ.city && CBZ.city.arena;
    if (!arena) return false;
    if (V.arena !== arena) {
      V.arena = arena; V.built = false; V.deskBuilt = false; V.group = null; V.stations = [];
    }
    const root = arena.root || CBZ.scene;
    if (!V.group) { V.group = new THREE.Group(); root.add(V.group); }
    if (!V.built) {
      const terminal = arena.airportTerminal;
      if (terminal) {
        const kp = buildAirportKiosk(V.group, terminal);
        V.stations.push({ kind: "airport", venue: "airport", x: kp.x, z: kp.z, reach: REACH, label: "Airport FX Counter" });
        V.built = true;
      }
    }
    if (!V.deskBuilt) {
      const bankLot = CBZ.cityBankLot ? CBZ.cityBankLot() : null;
      if (bankLot) {
        const dp = buildExchangeDesk(V.group, bankLot);
        V.stations.push({ kind: "desk", venue: "desk", x: dp.x, z: dp.z, reach: REACH, label: "Exchange Desk" });
        V.deskBuilt = true;
      }
    }
    return true;
  }

  function fmtRate(r) { return r >= 1 ? r.toFixed(2) : r.toFixed(4); }
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  /* THE COUNTERS ARE THINGS YOU STAND AT (city/interactions.js
     registerFixtures). E has the clerk's rate card pushed across to you: a
     sheet you hold (city/paper.js) with each currency, what one of it costs
     and what you are holding. Buying and selling are verbs on the counter
     (round the wheel, or a tap): "$100 into VDM", "Sell 100 VDM".
     (This was an HTML card of Buy / Sell buttons per currency.) */
  let fixturesWired = false;
  function asIs(s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; }
  function held(id) { return CBZ.currency ? CBZ.currency.walletGet(id) : 0; }
  function sellable(id) { return Math.max(0, Math.min(100, Math.floor(held(id)))); }
  function rateCard(st) {
    const K = CBZ.cityPaper; if (!K) return;
    const spread = SPREAD[st.venue] != null ? SPREAD[st.venue] : SPREAD.airport;
    const lines = [{ cols: ["", "ONE COSTS", "YOU HOLD"], head: true }];
    list().forEach(function (r) { lines.push({ cols: [r.id, "$" + fmtRate(r.rate), held(r.id).toFixed(2)] }); });
    lines.push({ gap: 12 });
    lines.push({ k: "YOUR DOLLARS", v: fmt$(held("LBD")) });
    K.show({ key: "fxrates", org: st.label, title: "RATES TODAY", ink: "#1f4a38", colw: [0.3, 0.36, 0.34], lines: lines,
      foot: "The house keeps " + Math.round(spread * 100) + " cents on the dollar, each way." });
  }
  function trade(st, from, to, amt) {
    const res = amt > 0.005 ? convert(from, to, amt, st.venue) : { ok: false, reason: "insufficient" };
    if (res && !res.ok) { if (CBZ.city && CBZ.city.note) CBZ.city.note(res.reason === "insufficient" ? "You haven't got that much." : "The counter won't take that.", 1.8); }
    else if (CBZ.sfx) { try { CBZ.sfx("coin"); } catch (e) {} }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityPaper && CBZ.cityPaper.isUp("fxrates")) rateCard(st);     // the figures on the card in your hand move
  }
  function wireFixtures() {
    if (fixturesWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    fixturesWired = true;
    const verbs = [{ id: "fx-rates", slot: "e", prio: 5, label: function () { return asIs("The rates"); }, onSelect: rateCard }];
    for (let n = 0; n < 6; n++) {
      verbs.push({ id: "fx-buy-" + n, wheel: true, prio: 4,
        canShow: function () { return !!list()[n]; },
        label: function () { const r = list()[n]; return r ? asIs("$100 into " + r.id) : ""; },
        onSelect: function (st) { const r = list()[n]; if (r) trade(st, "LBD", r.id, 100); } });
      verbs.push({ id: "fx-sell-" + n, wheel: true, prio: 3,
        canShow: function () { const r = list()[n]; return !!r && sellable(r.id) > 0; },
        label: function () { const r = list()[n]; return r ? asIs("Sell " + sellable(r.id) + " " + r.id) : ""; },
        onSelect: function (st) { const r = list()[n]; if (r) trade(st, r.id, "LBD", Math.min(100, held(r.id))); } });
    }
    CBZ.interactions.registerFixtures({
      id: "fx-counter", thumb: true, kind: "fx-counter", prio: 8,
      list: function () { return V.stations; },
      reach: function (st) { return st.reach || REACH; },
      dot: function () { return -2; },            // free-standing props: plain distance
      name: function (st) { return st.label; },
      verbs: verbs,
    });
  }

  // where the counters stand (a probe's way to walk up to one)
  CBZ.forex.counters = function () { return V.stations.slice(); };
  CBZ.forex.rateCard = rateCard;

  // ---- per-frame: build the counters
  CBZ.onUpdate(38.45, function () {
    if (!g || g.mode !== "city") return;
    if (!ensure()) return;
    wireFixtures();
  });
})();
