/* ============================================================
   city/bank.js — MERIDIAN TRUST: the walk-in branch + the LOAN ENGINE.

   WHY (the explicit financial loop the rest of the economy was missing):
   the city already had a bank POOL (g.cityBank: deposit it so death can't
   drop it, withdraw a roll), and Zillow already KNEW how to finance a house,
   but there was no place to BORROW, and no engine to service a loan. This
   module is both:

   • THE LOAN ENGINE (contract [E]) — CBZ.cityBankLoan = {offer,take,list,
     payExtra,tick}. It underwrites by NET WORTH + collateral, books loans
     into g.cityLoans (round-tripped through the world ledger — see the
     stampLoans/hydrateLoansFromLedger wraps at the foot of this IIFE, the
     outfits.js g.cityFit pattern), and a registered onUpdate tick AMORTIZES
     them: interest accrues on the balance, a level payment is auto-pulled
     from cash-then-bank every cycle (a real bill, like rent). Mortgages
     ~6%, personal ~12-18%, auto ~9%. Every number is NaN/negative/exploit
     guarded. zillow.js + realestate.js were ALREADY written to feature-
     detect this engine and route their mortgages through it (the {viaBank,
     loanId} shape they stamp); when we're absent they keep their legacy
     self-contained mortgage, so financing never breaks either way.
   • THE PAWN LOAN — CBZ.cityPawnLoan(item): a short-term loan ~40-60% of an
     item's fence value, the item held as COLLATERAL in g.cityPawnTickets.
     Repay principal+fee before it expires to redeem; let it lapse and the
     pawnbroker keeps the piece (pawnshop.js, a sibling module, consumes
     this). The WHY made physical: store the cash you got pawning the watch,
     borrow against the chain, finance the apartment with a real monthly note.

   • THE BRANCH — a real lobby you walk into: a teller line (counter + glass
     registered as shatterable city glass) with a teller at each window, an
     ATM by the door, the loan officer sitting at his desk, and the steel
     vault at the back. Nothing here is a panel. You pay in and draw out with
     a teller: the notes cross the counter in a hand, a withdrawal comes out
     of that teller's own drawer, and you are handed the slip, a sheet you
     hold up and read (CBZ.hmHold). You sit down with the loan officer and he
     turns the offer round to you on the bank's paper; what you can say to it
     (more, less, longer, shorter, sign, hand it back) are his options in the
     city's interaction card. Shared materials/geometry, the whole display
     visibility-gated by distance. Mode-gated + headless-guarded; the ENGINE
     itself mounts even headless so the financing chain resolves under the
     parse harness.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;                         // engine + fixtures both need the namespace
  const g = CBZ.game;

  // ---- money helpers (mirror mode.js + shops.js semantics exactly) ----------
  function fmt$(n) { n = Math.round(n || 0); return "$" + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function num(n, d) { n = +n; return isFinite(n) ? n : (d || 0); }
  function note(t, s, opts) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s, opts); }
  function big(t) { if (CBZ.city && CBZ.city.big) CBZ.city.big(t); }
  function econ() { return CBZ.cityEcon || null; }
  // money is real here (Gang City and the islands): the one gate
  function econOn() { return CBZ.economyMode ? CBZ.economyMode(g && g.mode) : !!(g && g.mode === "city"); }
  // net worth drives underwriting (the engine's "income proxy"); fall back to
  // liquid cash+bank if the econ module hasn't booted yet.
  function netWorth() {
    const e = econ();
    if (e && e.netWorth) { const nw = num(e.netWorth(), 0); if (isFinite(nw)) return nw; }
    return num(g.cash, 0) + num(g.cityBank, 0);
  }
  // pull `amt` from cash first, then bank. Returns the amount actually paid
  // (clamped to available) — never goes negative, never NaNs the wallet.
  function pull(amt) {
    amt = Math.max(0, Math.round(num(amt, 0)));
    if (amt <= 0) return 0;
    const have = num(g.cash, 0) + num(g.cityBank, 0);
    const paid = Math.min(amt, have);
    let owe = paid;
    const fromCash = Math.min(num(g.cash, 0), owe);
    g.cash = num(g.cash, 0) - fromCash; owe -= fromCash;
    if (owe > 0) g.cityBank = Math.max(0, num(g.cityBank, 0) - owe);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return paid;
  }

  // ============================================================
  //  THE LOAN ENGINE  (CBZ.cityBankLoan — contract [E])
  // ------------------------------------------------------------
  //  g.cityLoans = [ { id, kind, principal, balance, rate, payment, termTicks,
  //                    paidTicks, accrued, purpose, ref } ]  — persisted on g.
  //  A "tick" is one INCOME cycle (TICK_SECS of game time): we amortize on the
  //  same cadence rent/upkeep run on, so a loan payment FEELS like the other
  //  recurring bills (config bankRate is per-second; loans bill per-cycle).
  // ------------------------------------------------------------
  const TICK_SECS = 45;          // one billing cycle (matches zillow INCOME_TICK)
  // RATES are the HEADLINE annual rates we quote/store (mortgage~6%, personal
  // 12-18%, auto~9%). We accrue PER CYCLE at rate/CYCLES_PER_YR — the SAME
  // divisor (240) zillow's legacy self-contained mortgage used (m.rate/240),
  // so a bank-backed mortgage costs exactly what the old one did per cycle and
  // the whole world economy stays balanced. The level payment is computed on
  // the per-cycle rate too, so offer + tick are fully self-consistent.
  const CYCLES_PER_YR = 240;
  // M3 (sim/centralbank.js): RATES used to be a flat headline-APR table.
  // Compatibility-first design (the M1 lesson — see that file's header):
  // every headline rate is now POLICY RATE + a fixed spread, never edited
  // directly. NEUTRAL_POLICY_RATE (4%) is centralbank.js's own documented
  // seed for every bank's policyRate at world-boot — so on day one (and in
  // every pre-M3 harness that never loads sim/centralbank.js at all, since
  // this file loads BEFORE it in index.html) headlineRate() falls back to
  // this exact constant and reproduces the old flat numbers BYTE-IDENTICAL:
  // mortgage 0.04+0.02=0.06, personal 0.04+0.11=0.15, auto 0.04+0.05=0.09.
  // pawn keeps its own flat 0 — that product is owned entirely by
  // pawnshop.js (see the big comment below) and was never a policy-linked
  // bank rate to begin with.
  const NEUTRAL_POLICY_RATE = 0.04;
  const RATE_SPREAD = { mortgage: 0.02, personal: 0.11, auto: 0.05, pawn: 0.0 };
  // the republic's live policy rate — guarded read, resolved at CALL time
  // (never at parse time: sim/centralbank.js loads AFTER this file). Absent
  // centralbank.js entirely, or before it's ticked once, this is exactly
  // NEUTRAL_POLICY_RATE — the whole point of the accessor design.
  function policyRate() {
    if (CBZ.centralbank && typeof CBZ.centralbank.rate === "function") {
      const r = CBZ.centralbank.rate("republic");
      if (isFinite(r)) return r;
    }
    return NEUTRAL_POLICY_RATE;
  }
  // headline rate for a loan purpose, right now: policy rate + that
  // product's fixed spread (never below 0 — a policy rate near zero still
  // prices a real spread, it just can't go negative on the player-facing side).
  function headlineRate(purpose) {
    const spread = RATE_SPREAD[purpose] != null ? RATE_SPREAD[purpose] : RATE_SPREAD.personal;
    return Math.max(0, policyRate() + spread);
  }
  // amortization horizon in billing cycles. Kept GAME-SCALE (a session, not a
  // 30-yr slog): a mortgage clears in a couple hundred cycles, a personal note
  // far quicker. The level-payment floor below keeps a low per-cycle rate from
  // stretching payoff past the term.
  const TERMS = { mortgage: 120, personal: 24, auto: 36 };
  // payment FLOOR (fraction of original principal per cycle) so a bank mortgage
  // retires on roughly the legacy zillow pace (it forced orig·minPaymentFrac);
  // the level payment is the larger of the amortizing payment and this floor.
  function minPayFrac() { return (econ() && econ().FINANCE && num(econ().FINANCE.minPaymentFrac, 0.04)) || 0.04; }
  function perCycle(rate) { return Math.max(0, num(rate, 0)) / CYCLES_PER_YR; }
  // the per-cycle payment we actually bill: amortizing payment, floored so the
  // loan can't outlive its term when the per-cycle rate is tiny.
  function paymentFor(principal, rate, n) {
    return Math.max(levelPayment(principal, rate, n), Math.ceil(Math.max(0, num(principal, 0)) * minPayFrac()));
  }
  const MIN_PRINCIPAL = 100;
  const MAX_LOANS = 12;          // sanity cap so the ledger can't be spammed
  // how much UNSECURED personal credit your net worth supports (a real bank
  // lends against capacity to repay, not thin air): a fraction of net worth
  // plus a tiny floor so a broke player can still get a small starter loan.
  const PERSONAL_CAP_FRAC = 0.55;
  const PERSONAL_FLOOR = 1500;
  const PERSONAL_HARD_CAP = 250000;

  function loans() { return (g.cityLoans = g.cityLoans || []); }
  function liveLoans() { const L = loans(); const out = []; for (let i = 0; i < L.length; i++) { const x = L[i]; if (x && num(x.balance, 0) > 1) out.push(x); } return out; }
  function loanById(id) { const L = loans(); for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i]; return null; }
  function totalOwed() { let s = 0; const L = liveLoans(); for (let i = 0; i < L.length; i++) s += num(L[i].balance, 0); return Math.round(s); }
  // existing debt service eats into new-loan capacity (you can't borrow your
  // whole net worth twice over).
  function outstandingPersonal() { let s = 0; const L = liveLoans(); for (let i = 0; i < L.length; i++) if (L[i].kind === "personal") s += num(L[i].balance, 0); return s; }

  // level payment for a fully-amortizing loan over n cycles: P·i / (1 − (1+i)^−n),
  // where i is the PER-CYCLE rate (headline APR / CYCLES_PER_YR). `rate` in is the
  // headline annual rate; r=0 (pawn) or absurd inputs fall back to straight-line
  // so it never NaNs.
  function levelPayment(principal, rate, n) {
    principal = Math.max(0, num(principal, 0));
    n = Math.max(1, Math.round(num(n, 1)));
    const i = perCycle(rate);
    if (principal <= 0) return 0;
    if (i <= 0) return Math.ceil(principal / n);
    const f = Math.pow(1 + i, -n);
    const denom = 1 - f;
    if (!isFinite(denom) || denom <= 1e-9) return Math.ceil(principal / n);
    const pay = principal * i / denom;
    return isFinite(pay) && pay > 0 ? Math.ceil(pay) : Math.ceil(principal / n);
  }

  // capacity for an UNSECURED personal loan given current standing.
  function personalCapacity() {
    const nw = Math.max(0, netWorth());
    let cap = Math.max(PERSONAL_FLOOR, nw * PERSONAL_CAP_FRAC);
    cap -= outstandingPersonal();                 // already-borrowed credit is spoken for
    return Math.max(0, Math.min(PERSONAL_HARD_CAP, Math.round(cap)));
  }

  /* THE CREDIT CHECK. What makes a bank a bank and not the man in the back of
     the cheque casher's: it looks at you first. A wanted man, a man with
     nothing, and a man already behind on a street loan (city/islandmoney.js
     CBZ.loanShark) walk out with nothing; the shark lends to all three. */
  const BROKE = 1000;
  function creditRefusal() {
    if ((num(g.wanted, 0) | 0) > 0) return "not while the police want you";
    const LS = CBZ.loanShark;
    if (LS && typeof LS.inDefault === "function") { try { if (LS.inDefault()) return "you're behind on a street loan"; } catch (e) {} }
    if (netWorth() < BROKE) return "nothing to lend against";
    return null;
  }
  // OFFER — a side-effect-free quote. purpose ∈ mortgage|personal|auto.
  // ctx (mortgage): { value, down, propertyId, category, kind, quote }.
  // Returns { approved, principal, rate, termTicks, payment, reason, purpose }.
  // CRITICAL: we stamp `purpose` ON the returned offer so take(offer) classifies
  // the loan correctly even when the caller (zillow.financeBuy) passes the offer
  // straight to take() without re-tagging it — otherwise a mortgage would book
  // as a personal loan and DISBURSE cash (a double-pay / free-house exploit).
  function rawOffer(purpose, principal, ctx) {
    purpose = (purpose === "mortgage" || purpose === "auto") ? purpose : "personal";
    ctx = ctx || {};
    principal = Math.max(0, Math.round(num(principal, 0)));
    const rate = headlineRate(purpose);
    const termTicks = TERMS[purpose] || TERMS.personal;
    const base = { approved: false, principal: principal, rate: rate, termTicks: termTicks, payment: 0, reason: "", purpose: purpose };

    if (!(principal >= MIN_PRINCIPAL)) { base.reason = "amount too small"; return base; }
    if (liveLoans().length >= MAX_LOANS) { base.reason = "too many open loans"; return base; }

    if (purpose === "mortgage") {
      // SECURED by the property: cap to the financeable balance (value − down,
      // and never above maxLTV of value). The collateral is the house, so we
      // approve broadly — the down payment is the underwriting gate (zillow
      // already pulls 20% down before it calls take()).
      const value = Math.max(0, num(ctx.value, 0));
      const down = Math.max(0, num(ctx.down, 0));
      const maxLTV = (econ() && econ().FINANCE && num(econ().FINANCE.maxLTV, 0.8)) || 0.8;
      let cap = principal;
      if (value > 0) cap = Math.min(cap, Math.round(value * maxLTV), Math.max(0, Math.round(value - down)));
      cap = Math.max(0, cap);
      if (cap < MIN_PRINCIPAL) { base.reason = "loan-to-value too high"; return base; }
      base.principal = cap;
      base.approved = true;
      base.payment = paymentFor(cap, rate, termTicks);
      return base;
    }

    if (purpose === "auto") {
      const no = creditRefusal();
      if (no) { base.reason = no; return base; }
      // SECURED by the vehicle: lend up to the car's value (ctx.value), the
      // ride is the collateral. Modest gate on net worth so it isn't free.
      const value = Math.max(0, num(ctx.value, principal));
      let cap = Math.min(principal, value > 0 ? value : principal);
      cap = Math.min(cap, Math.max(PERSONAL_FLOOR, netWorth() + value));   // can't borrow beyond reach
      cap = Math.max(0, Math.round(cap));
      if (cap < MIN_PRINCIPAL) { base.reason = "vehicle value too low"; return base; }
      base.principal = cap;
      base.approved = true;
      base.payment = paymentFor(cap, rate, termTicks);
      return base;
    }

    // PERSONAL — UNSECURED: underwrite against capacity (net worth − existing
    // personal debt). Decline cleanly if they're asking past their means.
    const no = creditRefusal();
    if (no) { base.reason = no; return base; }
    const cap = personalCapacity();
    if (cap < MIN_PRINCIPAL) { base.reason = "insufficient net worth for unsecured credit"; return base; }
    if (principal > cap) {
      // offer the most they QUALIFY for rather than a flat no — the panel shows it.
      base.principal = cap;
      base.approved = true;
      base.reason = "approved up to " + fmt$(cap);
      // rate climbs a touch when you're maxing your capacity (riskier borrower)
      base.rate = Math.min(0.18, rate + 0.03);
      base.payment = paymentFor(cap, base.rate, termTicks);
      return base;
    }
    base.approved = true;
    base.payment = paymentFor(principal, rate, termTicks);
    return base;
  }

  // ============================================================
  //  M3: RESERVE-REQUIREMENT CREDIT CAP — a system-wide ceiling layered on
  //  top of rawOffer()'s own per-loan underwriting above.
  //  CBZ.centralbank.creditHeadroom("republic", totalOwed()) answers "how
  //  much MORE credit can this system issue right now", off the central
  //  bank's own reserveReq/deposits bookkeeping (sim/centralbank.js) — this
  //  file is the ONE real credit-issuance ledger in the game today (no NPC
  //  loan book exists anywhere else yet), so "republic" is the one
  //  jurisdiction this cap actually binds against; see that file's own
  //  header for the documented scope note (a future wave that adds NPC
  //  credit sums it into the same totalOwed()-shaped read, zero shape
  //  change here). GUARDED: centralbank.js loads AFTER this file in
  //  index.html, and every pre-M3 harness never loads it at all — absent it,
  //  headroom is Infinity and this whole gate is a silent no-op (day one,
  //  and every existing loan-flow test, unchanged).
  // ------------------------------------------------------------
  function creditHeadroom() {
    if (!CBZ.centralbank || typeof CBZ.centralbank.creditHeadroom !== "function") return Infinity;
    const h = CBZ.centralbank.creditHeadroom("republic", totalOwed());
    return isFinite(h) ? Math.max(0, h) : Infinity;
  }
  function offer(purpose, principal, ctx) {
    const o = rawOffer(purpose, principal, ctx);
    if (!o.approved) return o;
    const headroom = creditHeadroom();
    if (o.principal > headroom) {
      if (headroom < MIN_PRINCIPAL) {
        // the reserve requirement fully binds — same refusal shape (approved:
        // false + a human reason) every other offer() decline already uses.
        o.approved = false; o.principal = 0; o.payment = 0;
        o.reason = "credit ceiling reached, the central bank's reserve requirement is binding";
        return o;
      }
      // partial room left: offer what the system can actually still lend,
      // same "approved up to X" UX the personal-capacity gate above uses.
      o.principal = Math.floor(headroom);
      o.payment = paymentFor(o.principal, o.rate, o.termTicks);
      o.reason = "approved up to " + fmt$(o.principal) + ", the credit ceiling";
    }
    return o;
  }

  // TAKE — book an approved offer. Disburses to g.cash for personal/auto
  // (the money hits your pocket); MORTGAGE proceeds go to "escrow" (the seller
  // is paid by zillow's down+register flow — the engine only carries the debt,
  // exactly as zillow.financeBuy expects). Returns the loanId, or null.
  let _nextId = 1;
  function take(o) {
    if (!o || !o.approved) return null;
    const principal = Math.max(0, Math.round(num(o.principal, 0)));
    if (principal < MIN_PRINCIPAL) return null;
    if (liveLoans().length >= MAX_LOANS) return null;
    const kind = (o.purpose === "mortgage" || o.purpose === "auto") ? o.purpose
               : (o.kind === "mortgage" || o.kind === "auto" || o.kind === "personal") ? o.kind
               : "personal";
    const rate = Math.max(0, num(o.rate, headlineRate(kind)));
    const termTicks = Math.max(1, Math.round(num(o.termTicks, TERMS[kind] || TERMS.personal)));
    const payment = Math.max(1, Math.round(num(o.payment, paymentFor(principal, rate, termTicks))));
    const id = "loan" + (_nextId++) + "_" + (CBZ.now ? (CBZ.now | 0) : Date.now() % 1e7);
    const rec = { id: id, kind: kind, purpose: kind, principal: principal, balance: principal,
                  rate: rate, payment: payment, termTicks: termTicks, paidTicks: 0, accrued: 0,
                  ref: o.ref || (o.ctx && o.ctx.propertyId) || null };
    loans().push(rec);
    // DISBURSE: a mortgage's proceeds pay the seller through zillow's own flow,
    // so the engine must NOT also credit cash (that'd be a double-pay exploit).
    // Personal/auto cash lands in the player's pocket here.
    if (kind !== "mortgage") {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(principal); else g.cash = num(g.cash, 0) + principal;
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return id;
  }

  // PAY EXTRA — knock down principal out of cash-then-bank. Used by the player
  // (loan desk) and by zillow (mortgage pay-down / sale payoff routes here so
  // the engine stays the single source of the balance). Closes at <= $1.
  function payExtra(id, amt) {
    const rec = loanById(id); if (!rec) return 0;
    amt = Math.max(0, Math.round(num(amt, 0)));
    if (amt <= 0) return 0;
    const due = Math.ceil(num(rec.balance, 0));
    const target = Math.min(amt, due);
    const paid = pull(target);
    rec.balance = Math.max(0, num(rec.balance, 0) - paid);
    if (rec.balance <= 1) { rec.balance = 0; closeLoan(rec); }
    return paid;
  }

  function closeLoan(rec) {
    rec.balance = 0;
    // splice it out of the ledger so list()/totalOwed stop counting it; zillow
    // detects the missing id and flips the property back to OWNED.
    const L = loans(); const i = L.indexOf(rec); if (i >= 0) L.splice(i, 1);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
  }

  // LIST — a shallow snapshot for HUD/zillow readers (live loans only).
  function list() {
    return liveLoans().map(function (r) {
      return { id: r.id, kind: r.kind, purpose: r.purpose, principal: r.principal,
               balance: Math.round(num(r.balance, 0)), rate: r.rate, payment: r.payment,
               termTicks: r.termTicks, paidTicks: r.paidTicks, ref: r.ref };
    });
  }

  // TICK — accrue interest + auto-pay the level payment from cash-then-bank,
  // once per billing cycle. A MISSED payment (you're broke) just lets interest
  // compound — the balance grows, the debt follows you. No repo/seizure here
  // (that'd reach into other systems); the spiraling balance IS the penalty.
  let _acc = 0;
  function tick(dt) {
    dt = num(dt, 0); if (dt <= 0) return;
    const L = loans(); if (!L.length) return;
    _acc += dt;
    if (_acc < TICK_SECS) return;
    let cycles = Math.floor(_acc / TICK_SECS);
    _acc -= cycles * TICK_SECS;
    if (cycles > 4) cycles = 4;               // catch-up clamp (tab was backgrounded)
    for (let c = 0; c < cycles; c++) {
      for (let i = L.length - 1; i >= 0; i--) {
        const rec = L[i];
        if (!rec || num(rec.balance, 0) <= 1) { if (rec) closeLoan(rec); continue; }
        // accrue this cycle's interest on the outstanding balance (per-cycle
        // rate = headline APR / CYCLES_PER_YR, matching zillow's legacy /240)
        const interest = Math.max(0, Math.round(num(rec.balance, 0) * perCycle(rec.rate)));
        rec.balance = num(rec.balance, 0) + interest;
        // auto-pay the level payment (never more than the full balance)
        const want = Math.min(Math.ceil(num(rec.balance, 0)), Math.max(1, num(rec.payment, 0)));
        const paid = pull(want);
        rec.balance = Math.max(0, num(rec.balance, 0) - paid);
        rec.paidTicks = num(rec.paidTicks, 0) + 1;
        if (paid < want && CBZ.player && !CBZ.player.dead && CBZ.city) {
          // a missed/partial note — surfaced quietly, once per cycle per loan
          note("Short on your " + rec.kind + " payment, interest is compounding (" + fmt$(rec.balance) + " owed).", 2.2);
        }
        if (rec.balance <= 1) { closeLoan(rec); big("" + (rec.kind === "mortgage" ? "Mortgage" : rec.kind === "auto" ? "Auto loan" : "Loan") + " paid off."); }
      }
    }
  }

  // expose the engine IMMEDIATELY (before any THREE guard) so zillow.js /
  // realestate.js feature-detect + route mortgages through it even headless.
  CBZ.cityBankLoan = { offer: offer, take: take, list: list, payExtra: payExtra, tick: tick,
                       totalOwed: totalOwed, personalCapacity: personalCapacity };

  // ============================================================
  //  PERSIST the loan ledger via the EXISTING save hook (the outfits.js
  //  g.cityFit pattern, verbatim) — DEFINED ABOVE THE THREE GUARD so it runs
  //  headless + in MP, since worldstate.commit() (cash/bank/inventory/respect/
  //  weapons only) never wrote g.cityLoans: without this every active loan
  //  vanished on reload / MP join (free debt forgiveness) AND every bank-
  //  financed property went mortgage-free (zillow.js reads a missing loanId as
  //  "engine closed it → free & clear"). g.cityLoans now rides into the same
  //  world ledger worldstate.js saves to localStorage AND netpersist.js syncs
  //  to the server — one collector, no new store. Stamp onto the live ledger
  //  BEFORE the inner commit's save() runs; mirror back on a ledger object
  //  reference-change (fresh load / respawn / MP adopt). Wired into the engine
  //  onUpdate below (which fires even headless).
  function stampLoans() {
    const led = g.cityWorld;
    if (led && typeof led === "object") led.cityLoans = (g.cityLoans || []).map(function (r) { return Object.assign({}, r); });
  }
  let _ensureLoanSaveWraps_done = false;
  function ensureLoanSaveWraps() {
    // ONE-SHOT INSTALL (chain-growth fix): the old guard checked the
    // module flag on the CURRENT top-of-chain function, so once any
    // later module wrapped above us the flag vanished from the top and
    // we re-wrapped EVERY tick - ~20 such modules made the commit chain
    // grow unboundedly (stack overflow on save; found by the P5 full-
    // stack harness). A module-local boolean wraps exactly once, ever.
    if (_ensureLoanSaveWraps_done) return;
    _ensureLoanSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._loanWrap) {
      const w = function () { stampLoans(); return commit.apply(this, arguments); };
      w._loanWrap = true; CBZ.cityWorldCommit = w;
      // cityWorldCollect (the MP/persistence collector) points at the same inner
      // commit in worldstate.js — re-point it to the stamping wrap so the server
      // blob carries the loan ledger too.
      if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._loanWrap) {
        const col = CBZ.cityWorldCollect;
        const wc = function () { stampLoans(); return col.apply(this, arguments); };
        wc._loanWrap = true; CBZ.cityWorldCollect = wc;
      }
    }
  }
  // RESTORE side: worldstate.js's beginRun/adopt populate g.cityWorld BEFORE our
  // first city tick. Hydrate from the live ledger whenever its object REFERENCE
  // changes — covers fresh load, respawn, AND a multiplayer adopt (which swaps
  // the whole g.cityWorld object).
  let _hydratedLoanLedger = null;
  function hydrateLoansFromLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydratedLoanLedger) return;
    _hydratedLoanLedger = led;
    if (Array.isArray(led.cityLoans)) g.cityLoans = led.cityLoans.map(function (r) { return Object.assign({}, r); });
  }

  // ============================================================
  //  THE PAWN LOAN  (CBZ.cityPawnLoan — contract [E]; pawnshop.js consumes)
  // ------------------------------------------------------------
  //  A short-term collateral loan: hand over an item you OWN, get ~40-60% of
  //  its fence value in cash NOW, the ticket sits in g.cityPawnTickets. Repay
  //  principal + a flat fee before it expires to get the piece back; let it
  //  lapse and the broker keeps it (the spread + the forfeit risk is the cost
  //  of the quick cash vs. just SELLING it outright at the pawn haircut).
  // ------------------------------------------------------------
  const PAWN_FRAC = 0.5;         // loan = half the item's clean value (40-60% band)
  const PAWN_FEE_FRAC = 0.12;    // redeem fee on top of principal (the broker's cut)
  const PAWN_TERM_SECS = 600;    // ~10 minutes of game time to redeem before forfeit
  function pawnTickets() { return (g.cityPawnTickets = g.cityPawnTickets || []); }
  // value an item by its CLEAN catalog value (the loan is a fraction of it).
  function itemValue(name) {
    const e = econ(); if (!e || !e.ITEMS || !e.ITEMS[name]) return 0;
    return Math.max(0, num(e.ITEMS[name].value, 0));
  }
  // CBZ.cityPawnLoan(item) → { ok, ticketId, principal, redeem, reason }.
  // Pawnshop.js calls this once it's taken the item off the player's hands.
  function cityPawnLoan(name) {
    const e = econ();
    if (!e || !name) return { ok: false, reason: "no item" };
    if (!e.count || e.count(name) <= 0) return { ok: false, reason: "you don't have one to pawn" };
    const val = itemValue(name);
    if (val < 20) return { ok: false, reason: "not worth a loan" };
    const principal = Math.max(10, Math.round(val * PAWN_FRAC));
    const fee = Math.max(5, Math.round(principal * PAWN_FEE_FRAC));
    // take the item as collateral, hand over the cash
    if (e.take) e.take(name, 1);
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(principal); else g.cash = num(g.cash, 0) + principal;
    const id = "pawn" + (_nextId++);
    const ticket = { id: id, item: name, principal: principal, fee: fee, redeem: principal + fee,
                     expires: (CBZ.now || 0) + PAWN_TERM_SECS * 1000, t: PAWN_TERM_SECS };
    pawnTickets().push(ticket);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return { ok: true, ticketId: id, principal: principal, redeem: ticket.redeem, reason: "" };
  }
  // redeem a pawn ticket: pay principal+fee, get the item back. Returns bool.
  function cityPawnRedeem(id) {
    const T = pawnTickets(); let idx = -1;
    for (let i = 0; i < T.length; i++) if (T[i] && T[i].id === id) { idx = i; break; }
    if (idx < 0) return false;
    const t = T[idx];
    if ((num(g.cash, 0) + num(g.cityBank, 0)) < t.redeem) { note("Need " + fmt$(t.redeem) + " to redeem the " + t.item + ".", 2); return false; }
    pull(t.redeem);
    const e = econ(); if (e && e.add) e.add(t.item, 1);
    T.splice(idx, 1);
    if (CBZ.sfx) CBZ.sfx("coin");
    note("Redeemed your " + t.item + " for " + fmt$(t.redeem) + ".", 2);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function cityPawnList() { return pawnTickets().map(function (t) { return { id: t.id, item: t.item, principal: t.principal, redeem: t.redeem, t: t.t }; }); }
  // NOTE: the pawn-loan engine is owned SOLELY by pawnshop.js (the in-world pawn
  // desk + the sole writer/ticker of g.cityPawnTickets). bank.js previously also
  // exported these and ticked the same array with an INCOMPATIBLE ticket shape,
  // which corrupted pawned items ("the broker kept your undefined"). Removed.
  // bank.js owns ONLY the mortgage/personal/auto loan engine (CBZ.cityBankLoan
  // over g.cityLoans). The local cityPawn* helpers below are now inert/unused.

  // pawn-ticket expiry runs on the engine tick too (forfeit lapsed tickets).
  function tickPawn(dt) {
    const T = pawnTickets(); if (!T.length) return;
    for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i]; if (!t) { T.splice(i, 1); continue; }
      t.t = num(t.t, PAWN_TERM_SECS) - num(dt, 0);
      if (t.t <= 0) {
        T.splice(i, 1);
        note("Pawn ticket lapsed, the broker kept your " + t.item + ".", 2.4);
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      }
    }
  }

  // ============================================================
  //  THE BRANCH (in-world fixtures + prompts) — needs THREE.
  // ------------------------------------------------------------
  const THREE = window.THREE;
  // engine tick must run even when fixtures can't (no THREE / no onUpdate yet):
  // register it on its own so loans amortize regardless of the branch build.
  if (CBZ.onUpdate) {
    CBZ.onThird(45.9, function (dt) {
      if (!g) return;
      // persistence plumbing runs regardless of play-state (and headless): the
      // save wraps must be installed so any commit stamps loans, and a ledger
      // swap (fresh load / respawn / MP adopt) must rehydrate g.cityLoans —
      // both before the THREE guard skips the in-world branch entirely.
      ensureLoanSaveWraps();
      hydrateLoansFromLedger();
      // (a loan accrues wherever the money is real: Gang City and the islands)
      if (!(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city") || g.state !== "playing") return;
      tick(dt);
    });
  }
  if (!THREE || !CBZ.onUpdate) return;       // headless: engine is live, fixtures skipped

  const VIS_R = Math.max(55, ((CBZ.roomVeil && CBZ.roomVeil.far) || 0) + 16);         // the lobby fixtures draw only when you're near (before its windows show them)
  const REACH = 3.0;         // counter / ATM / desk are used at arm's length
  const LOOK_DOT = 0.5;      // you act on the station you're facing

  const S = { lot: null, bk: null, group: null, stations: [], built: false,
              arena: null, noLotArena: null, near: false,
              cx: 0, cz: 0, vault: null, at: null,
              officer: null, officerPost: null, clientSeat: null, deskSeat: null };
  // THE ISLANDS' BRANCHES (city/islandmoney.js): every bank building on an
  // island stands its own windows, ATM and loan desk and lists them here
  // ({ kind: "teller"|"atm"|"loan", x, y, z, reach, name, box? }). An array on
  // CBZ, so a fit-out's entries leave with its island by themselves.
  const ISTATIONS = CBZ.bankStations = CBZ.bankStations || [];
  // (S.at: the island window or machine you are at; in Gang City the branch's own name)
  function bankName() { return (S.at && !S.at.pos && S.at.name) || (S.bk && S.bk.name) || "Meridian Trust"; }

  // ---- shared materials (one each, _shared) ----------------------------------
  let M = null;
  function mats() {
    if (M) return M;
    M = {
      counter: CBZ.cmat(0x394250),                                  // teller counter stone
      brass: CBZ.cmat(0xcaa64a),                                    // brass trim / rails
      glass: CBZ.cmat(0xbfe9f7, { emissive: 0x3f8aa6, ei: 0.3 }),   // teller glass (fallback if no register)
      screen: CBZ.cmat(0x5b8bff, { emissive: 0x5b8bff, ei: 0.7 }),  // the trust's blue accent
      atm: CBZ.cmat(0x2c313a),                                      // ATM body
      atmFace: CBZ.cmat(0x141a22),                                  // ATM dark fascia
      desk: CBZ.cmat(0x3a2c20),                                     // loan-officer wood desk
      vault: CBZ.cmat(0x39414d),                                    // vault body
      vaultDoor: CBZ.cmat(0x6a7480),                                // vault door face
      green: CBZ.cmat(0x6ad08a, { emissive: 0x3a8a52, ei: 0.4 }),   // "approved" green
    };
    return M;
  }

  function box(w, h, d, mat) {
    const m = new THREE.Mesh(CBZ.boxGeom(w, h, d), mat);
    m.castShadow = false; m.receiveShadow = false;
    return m;
  }

  /* ---- THE BANKING-HALL FIXTURES (rebuild 2026-10-31, Opus 5.5) -----------
     They were a grey box with a brass slab on it for a counter, three blue
     rectangles for screens, a dark box with a blue square for an ATM and a
     brown box for the loan desk. Now each is the thing: drawn in a
     storeFixtureKit frame (+X along it, +Z to the customer, y off the floor)
     and merged per finish with the rest of the lobby. The teller glass stays
     real city glass (cityRegisterGlass), so a heist still shatters it.
     CBZ.bankFixture(kind) builds one alone, for the turntable. */
  // a run of teller counter: marble-panelled front on a black plinth, a brass
  // foot rail, a green-marble top; per window a brass glass frame, a deal
  // tray, a speak grille, a number plate and a card terminal; on the staff
  // side a work shelf, a monitor and a cash drawer per position.
  function tellerRun(k, L, D, windows) {
    const H = 1.1, MARBLE = 0xd9d3c7, VEIN = 0xbab2a3, DARK = 0x1c1d1f, BRASS = 0xc9a24a, TOP = 0x23392f;
    k.box(0, 0.06, 0.02, L, 0.12, D - 0.04, DARK, "gloss");                            // plinth
    k.box(0, 0.6, 0, L, 0.96, D - 0.1, MARBLE);                                          // carcass
    const panels = Math.max(1, Math.round(L / 0.75));
    for (let i = 0; i < panels; i++) {
      const x = -L / 2 + (i + 0.5) * (L / panels), pw = L / panels - 0.12;
      k.box(x, 0.6, D / 2 - 0.03, pw, 0.72, 0.03, MARBLE, "gloss");                      // fielded panel
      k.box(x, 0.6, D / 2 - 0.012, pw - 0.1, 0.62, 0.01, VEIN, "gloss");
      k.box(x - pw * 0.18, 0.66, D / 2 - 0.005, 0.006, 0.4, 0.004, 0x9d9484, "solid", 0, 0, 0.5);   // a vein
    }
    for (let i = 0; i <= panels; i++) k.box(-L / 2 + i * (L / panels), 0.6, D / 2 - 0.035, 0.05, 0.96, 0.05, DARK, "gloss"); // pilasters
    k.box(0, 1.1, D / 2 - 0.05, L + 0.02, 0.03, 0.04, BRASS, "metal");                   // brass bead under the top
    k.box(0, H + 0.03, 0.02, L + 0.04, 0.05, D + 0.12, TOP, "gloss");                    // marble top
    // brass foot rail on standoffs along the customer face
    k.cyl(0, 0.16, D / 2 + 0.16, 0.022, 0.022, L - 0.1, BRASS, "metal", 0, 0, Math.PI / 2, 10);
    const nStand = Math.max(2, Math.round((L - 0.4) / 0.9) + 1);
    for (let i = 0; i < nStand; i++) k.box(-L / 2 + 0.2 + i * (L - 0.4) / (nStand - 1), 0.16, D / 2 + 0.08, 0.02, 0.02, 0.16, BRASS, "metal");
    // the teller windows: brass glass frame (the pane itself is city glass)
    const ww = L / windows;
    for (let w = 0; w <= windows; w++) k.box(-L / 2 + w * ww, 1.75, 0, 0.05, 1.1, 0.06, BRASS, "metal");
    k.box(0, 2.31, 0, L + 0.02, 0.05, 0.08, BRASS, "metal");
    k.box(0, 2.42, -0.02, L + 0.06, 0.16, 0.12, 0x2b2b2d, "gloss");                       // header fascia
    for (let w = 0; w < windows; w++) {
      const x = -L / 2 + (w + 0.5) * ww;
      k.box(x, 1.155, 0.12, 0.34, 0.012, 0.3, 0x8c8f93, "metal");                        // deal tray
      k.box(x, 1.17, 0.12, 0.3, 0.02, 0.008, 0x8c8f93, "metal");
      k.torus(x, 1.45, 0.04, 0.055, 0.006, 0x8c8f93, "metal");                            // speak grille, open enough to see a face through
      for (let q = -1; q < 2; q++) k.box(x, 1.45 + q * 0.026, 0.04, q ? 0.085 : 0.105, 0.005, 0.006, 0x8c8f93, "metal");
      k.box(x, 2.42, 0.045, 0.16, 0.1, 0.004, 0xf2ecd8, "glow");                         // window number
      k.box(x, 2.42, 0.048, 0.04, 0.06, 0.002, 0x2a2a2a);
      // the card terminal on the customer edge
      k.box(x + ww * 0.3, 1.17, D / 2 - 0.04, 0.09, 0.02, 0.12, 0x1c1e22, "metal");
      k.box(x + ww * 0.3, 1.2, D / 2 - 0.04, 0.075, 0.03, 0.15, 0x24262a, "gloss", -0.35);
      k.box(x + ww * 0.3, 1.216, D / 2 - 0.06, 0.055, 0.003, 0.04, 0x3f7fa6, "glow", -0.35);
      // the staff side: a work shelf, a monitor facing the teller, a drawer
      // (the shelf ends 19 cm behind the counter: whoever serves stands 40 cm behind it, and it
      // was 31 cm deep there, through the thighs of every teller of every bank)
      const sw = (ww - 0.62) / 2;                                                           // (clear of the drawer's bay)
      if (sw > 0.08) for (const s of [-1, 1]) k.box(x + s * (0.25 + sw / 2), 0.86, -D / 2 - 0.08, sw, 0.03, 0.22, 0x5a4330);
      const mx = x - Math.min(0.44, ww * 0.3);                                             // (to one side: his face and his hands are in the window)
      k.box(mx, 1.165, -D / 2 + 0.12, 0.2, 0.02, 0.14, 0x1a1b1e, "metal");
      k.box(mx, 1.26, -D / 2 + 0.13, 0.03, 0.2, 0.03, 0x1a1b1e, "metal");
      k.box(mx, 1.42, -D / 2 + 0.12, 0.40, 0.26, 0.035, 0x1a1b1e, "gloss", 0.08, Math.PI, 0);
      k.box(mx, 1.42, -D / 2 + 0.1, 0.38, 0.242, 0.004, "till", "screen", 0.08, Math.PI, 0);
      k.box(x, 0.7, -D / 2 - 0.005, 0.44, 0.11, 0.02, 0x2a2c30);
      k.box(x, 0.7, -D / 2 - 0.02, 0.12, 0.012, 0.012, 0xb4b8bd, "metal");
    }
  }
  // a free-standing lobby ATM: plinth, body, hooded fascia with a tilted
  // screen, keypad, card slot, dispenser, receipt slot, lit brand header.
  function atmUnit(k) {
    const BODY = 0x2e3238, STEEL = 0xa9afb6, FACE = 0x15181c, BLUE = 0x2f6fd6;
    k.box(0, 0.05, 0, 0.72, 0.1, 0.5, 0x111214, "gloss");
    k.box(0, 0.8, -0.03, 0.68, 1.42, 0.44, BODY, "gloss");
    k.box(0, 0.98, 0.2, 0.6, 0.86, 0.04, STEEL, "metal");                                 // brushed fascia
    k.box(0, 1.62, 0.02, 0.7, 0.2, 0.48, BODY, "gloss");                                  // header
    k.box(0, 1.62, 0.262, 0.62, 0.14, 0.004, BLUE, "glow");                               // lit brand header
    k.box(0, 1.62, 0.265, 0.36, 0.04, 0.002, 0xeaf2ff, "glow");
    for (const sx of [-1, 1]) k.box(sx * 0.31, 1.27, 0.25, 0.04, 0.4, 0.14, BODY, "gloss");   // privacy hood cheeks
    k.box(0, 1.47, 0.29, 0.66, 0.04, 0.16, BODY, "gloss");                               // hood
    k.box(0, 1.26, 0.235, 0.4, 0.3, 0.03, FACE, "gloss", -0.2);                           // screen bezel
    k.box(0, 1.26, 0.252, 0.375, 0.235, 0.004, "atm", "screen", -0.2);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.box(sx * 0.235, 1.33 - i * 0.07, 0.24, 0.04, 0.03, 0.02, 0x8c9198, "metal", -0.2);  // soft keys
    k.box(0, 0.98, 0.28, 0.3, 0.03, 0.2, 0x3a3e44, "metal", 0.5);                         // keypad shelf
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++)
      k.box(-0.06 + c * 0.05, 1.0 + (r - 1.5) * 0.012, 0.3 - (r - 1.5) * 0.04, 0.036, 0.012, 0.03, r === 3 && c !== 1 ? (c ? 0x2e9a4a : 0xc23a2e) : 0xc9cdd2, "metal", 0.5);
    k.box(0.2, 1.06, 0.225, 0.1, 0.03, 0.02, 0x111214);                                   // card slot
    k.box(0.2, 1.06, 0.236, 0.07, 0.006, 0.004, 0x3adf6a, "glow");
    k.box(0, 0.82, 0.225, 0.28, 0.05, 0.03, 0x111214);                                    // cash dispenser
    k.box(0, 0.82, 0.24, 0.24, 0.012, 0.004, 0x55595e, "metal");
    k.box(-0.2, 1.06, 0.225, 0.08, 0.012, 0.02, 0x111214);                                // receipt slot
    k.box(0, 0.42, 0.205, 0.6, 0.5, 0.02, 0x3a3e44, "gloss");                             // service door
    k.box(0.24, 0.42, 0.218, 0.03, 0.06, 0.012, STEEL, "metal");
  }
  // the loan officer's desk: walnut pedestal desk with a modesty panel, a
  // leather swivel chair behind it (z -), a client chair in front (z +), a
  // monitor, a green-shaded banker's lamp, a nameplate, a pen set, a file.
  function loanDesk(k) {
    const WAL = 0x4a2e1c, WALD = 0x35200f, LEATH = 0x2a1a14, BRASS = 0xc9a24a;
    k.box(0, 0.755, 0, 1.5, 0.04, 0.88, WAL, "gloss");                                     // top
    k.box(0, 0.757, 0, 1.38, 0.042, 0.76, 0x1e3a2c);                                       // leather inlay
    for (const sx of [-1, 1]) {
      k.box(sx * 0.55, 0.37, 0, 0.4, 0.72, 0.8, WAL);                                      // pedestals
      for (let i = 0; i < 3; i++) {
        k.box(sx * 0.55, 0.14 + i * 0.22, -0.405, 0.36, 0.19, 0.012, WALD);
        k.box(sx * 0.55, 0.2 + i * 0.22, -0.415, 0.1, 0.015, 0.015, BRASS, "metal");
      }
    }
    k.box(0, 0.45, 0.36, 0.72, 0.56, 0.03, WALD);                                          // modesty panel
    k.box(0, 0.05, 0, 1.5, 0.1, 0.84, WALD);
    k.box(-0.3, 0.79, -0.15, 0.2, 0.02, 0.14, 0x1a1b1e, "metal");                          // monitor
    k.box(-0.3, 0.9, -0.16, 0.03, 0.2, 0.03, 0x1a1b1e, "metal");
    k.box(-0.3, 1.05, -0.14, 0.5, 0.3, 0.03, 0x1a1b1e, "gloss");
    k.box(-0.3, 1.05, -0.158, 0.46, 0.27, 0.004, "sheet", "screen");
    k.cyl(0.5, 0.785, -0.1, 0.07, 0.08, 0.025, BRASS, "metal", 0, 0, 0, 12);                // banker's lamp
    k.cyl(0.5, 0.9, -0.1, 0.01, 0.01, 0.22, BRASS, "metal", 0, 0, 0, 6);
    k.cyl(0.5, 1.02, -0.06, 0.05, 0.09, 0.08, 0x1f5a36, "gloss", 0.35, 0, 0, 14);
    k.box(0.5, 0.99, -0.05, 0.12, 0.004, 0.05, 0xfff1c8, "glow", 0.35);
    k.box(0, 0.8, 0.3, 0.3, 0.06, 0.04, WALD, "gloss", -0.4);                              // nameplate
    k.box(0, 0.805, 0.32, 0.24, 0.035, 0.004, BRASS, "metal", -0.4);
    k.box(0.25, 0.79, 0.05, 0.08, 0.03, 0.06, 0x111214, "gloss");                          // pen set
    k.cyl(0.25, 0.85, 0.05, 0.006, 0.006, 0.13, 0x111214, "metal", 0.3, 0, 0, 6);
    k.box(0.05, 0.782, 0.05, 0.24, 0.012, 0.32, 0xe8e2d0, "solid", 0, 0.2, 0);              // a loan file
    // the two chairs: the officer's swivel (z -0.85, back at -z), the
    // client's four-legged (z +0.85, back at +z)
    for (const side of [-1, 1]) {
      const z = side * 0.85, bz = z + side * 0.24;
      if (side < 0) {
        for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; k.box(Math.sin(a) * 0.14, 0.05, z + Math.cos(a) * 0.14, 0.04, 0.03, 0.28, 0x1a1b1e, "metal", 0, a, 0); }
        k.cyl(0, 0.25, z, 0.03, 0.03, 0.34, 0xb4b8bd, "metal", 0, 0, 0, 8);
      } else {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.22, 0.21, z + sz * 0.2, 0.04, 0.42, 0.04, WALD, "gloss");
      }
      k.box(0, 0.46, z, 0.52, 0.1, 0.5, LEATH, "gloss");                                   // seat
      const bh = side < 0 ? 0.7 : 0.42;
      k.box(0, 0.5 + bh / 2, bz, 0.5, bh, 0.08, LEATH, "gloss", side * 0.1);               // back, raked away
      for (const sx of [-1, 1]) k.box(sx * 0.27, 0.64, z, 0.05, 0.05, 0.42, side < 0 ? 0x1a1b1e : WALD, "gloss");   // arms
    }
  }
  CBZ.bankFixture = function (kind, o) {
    const KIT = CBZ.storeFixtureKit;
    if (!KIT || !THREE) return null;
    o = o || {};
    const k = KIT.create().frame(0, 0, 0, 0);
    if (kind === "atm") atmUnit(k);
    else if (kind === "loan") loanDesk(k);
    else tellerRun(k, o.len || 4.2, o.d || 0.7, o.windows || 3);
    const g = new THREE.Group();
    k.build(g);
    g.name = "bank-" + (kind || "teller");
    return g;
  };
  // a lit sign box with lettering on its face (a frame with depth, not a card
  // in the air): the plate faces local +Z
  function lightSign(text, w, h, bg, fg) {
    const grp = new THREE.Group();
    const frame = box(w + 0.07, h + 0.07, 0.08, mats().atmFace);
    grp.add(frame);
    const cw = 512, ch = Math.max(32, Math.round(512 * h / w));
    const paint = function (ctx, cv) {
      const W2 = (cv && cv.width) || cw, H2 = (cv && cv.height) || ch;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W2, H2);
      ctx.fillStyle = fg; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 " + Math.round(H2 * 0.54) + "px Helvetica, Arial, sans-serif";
      ctx.fillText(text, W2 / 2, H2 * 0.54);
    };
    let tex;
    if (CBZ.lazyCanvasTexture) tex = CBZ.lazyCanvasTexture(cw, ch, paint, { name: "bank-sign" });
    else { const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; paint(cv.getContext("2d"), cv); tex = new THREE.CanvasTexture(cv); }
    tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
    face.position.z = 0.046;                  // (6 mm before its box: at 2 the two flickered from across the hall)
    grp.add(face);
    return grp;
  }

  /* THE FLAGSHIP'S FIXTURES ON THE FULL PLAN (CBZ.bankPlan). The dress pass
     already drew the walls and hung the doors; this stands what is in the
     rooms: the teller counter and its glass under the long opening, the
     exchange window with its rate board, the queue, the writing stand, the
     officers' desks, the waiting seats and the cash machines in the hall; the
     work desks and cabinets on the staff side; the manager's desk; the
     counting table and a cart in the cash room. One merged kit. */
  function buildPlannedHall(group, lot, WP) {
    const KIT = CBZ.storeFixtureKit, BK = CBZ.bankKit || {};
    const k = KIT.create();
    const inx = WP.inx, inz = WP.inz, tx = WP.tx, tz = WP.tz, s = WP.s;
    const FY = (Array.isArray(lot.building.floorTops) && lot.building.floorTops[0] != null ? lot.building.floorTops[0] : 0.14) + floorFinish();
    const yawFront = KIT.yawOf(tx, tz);                       // local +Z to the street door
    const yawTo = function (fx, fz) { return Math.atan2(fx, fz); };
    const yawIn = yawTo(-s * tx, -s * tz);                    // facing away from the stair-side wall (toward -u)
    const yawOut = yawTo(s * tx, s * tz);                     // facing +u
    const W = WP.W;
    const lfRect = liftRectOf(lot.building);
    const hitsLift = function (p, hd, hu) {
      if (!lfRect) return false;
      const hx = WP.alongX ? hd : hu, hz = WP.alongX ? hu : hd;
      const lx = p.x - WP.ox, lz = p.z - WP.oz;
      return lx + hx > lfRect.x0 - 0.25 && lx - hx < lfRect.x1 + 0.25 &&
             lz + hz > lfRect.z0 - 0.25 && lz - hz < lfRect.z1 + 0.25;
    };
    // a collider from a frame-aligned footprint (half sizes along depth / across)
    const solid = function (p, hd, hu, y1) {
      if (!CBZ.colliders) return;
      const hx = WP.alongX ? hd : hu, hz = WP.alongX ? hu : hd;
      CBZ.colliders.push({ minX: p.x - hx, maxX: p.x + hx, minZ: p.z - hz, maxZ: p.z + hz, y0: 0, y1: FY + y1 });
    };
    const glassAt = function (p, len, yC, hgt) {
      const pw = WP.alongX ? 0.03 : len, pd = WP.alongX ? len : 0.03;
      // (clear view glass: you look a teller in the face through it)
      // SOLID: OWNER "you can jump thru the glass thats supposed to protect
      // tellers". It was a picture over the counter; now a pane you can
      // shoot out, and until you do, a wall (the slot under it still passes
      // a hand: physics.js wallBetween lets counter glass above the waist by)
      if (CBZ.cityRegisterGlass) CBZ.cityRegisterGlass(group, p.x, yC, p.z, pw, hgt, pd, 0, 0, { view: true, solid: true, laminated: true });
      else { const gl = box(pw, hgt, pd, mats().glass); gl.position.set(p.x, yC, p.z); group.add(gl); }
    };

    // ---- THE TELLER COUNTER under the long opening, a pane per window --------
    const CY = FY - 0.1;                                      // the counter's plinth stands in the floor finish
    const lineLen = WP.lineU1 - WP.lineU0, nWin = WP.wins.length;
    const pc = W(WP.cD, (WP.lineU0 + WP.lineU1) / 2);
    k.frame(pc.x, CY, pc.z, yawFront);
    tellerRun(k, lineLen, 0.7, nWin);
    solid(pc, 0.4, lineLen / 2, 1.1);
    for (let i = 0; i < nWin; i++) glassAt(W(WP.cD, WP.wins[i].u), WP.WIN - 0.08, CY + 1.79, 0.98);
    // the fourth window is shut: a brass easel plate on the counter says so
    if (WP.full && WP.fx && nWin > 3) {
      const p4 = W(WP.cD - 0.12, WP.wins[nWin - 1].u);
      k.frame(p4.x, CY, p4.z, yawFront);
      k.box(0, 1.25, 0, 0.3, 0.16, 0.012, 0xc9a24a, "metal", -0.25);
      k.box(0, 1.25, 0.008, 0.24, 0.1, 0.004, 0x23262b, "solid", -0.25);
      k.box(0, 1.2, -0.05, 0.04, 0.12, 0.01, 0xc9a24a, "metal", 0.5);
    }
    // ---- THE EXCHANGE WINDOW: one position, its own glass, the rates beside it
    S.fx = null;
    if (WP.fx) {
      const fl = WP.fx.u1 - WP.fx.u0, pf = W(WP.cD, WP.fx.u);
      k.frame(pf.x, CY, pf.z, yawFront);
      tellerRun(k, fl, 0.7, 1);
      solid(pf, 0.4, fl / 2, 1.1);
      glassAt(pf, fl - 0.08, CY + 1.79, 0.98);
      // the rate board on the wall between the window and the side wall
      const wallU0 = WP.fx.u1, wallU1 = WP.hT;
      if (BK.rateBoard && wallU1 - wallU0 > 2.2) {
        const pb = W(WP.cD - PLAN_WT / 2, (wallU0 + Math.min(wallU1, wallU0 + 2.6)) / 2 + 0.1);
        k.frame(pb.x, FY, pb.z, yawFront);
        BK.rateBoard(k, 1.9, 1.15, 1.72);
      }
      // the sign over the window, on the bulkhead
      const sg = lightSign("FOREIGN EXCHANGE", fl - 0.3, 0.3, "#14306a", "#f2f5fb");
      const ps = W(WP.cD - (PLAN_WT + 0.1) / 2 - 0.045, WP.fx.u);
      sg.position.set(ps.x, FY + 2.66, ps.z);
      sg.rotation.y = yawTo(-inx, -inz);
      group.add(sg);
      const st = W(WP.hall1 - 0.55, WP.fx.u);
      S.fx = { x: st.x, z: st.z };
    }
    // ---- on the wall beside the windows: the clock, two leaflet racks -------
    {
      const wallMid = WP.mid ? (-WP.hT + WP.lineU0) / 2 : (WP.staffDoorU + PLAN_DOOR / 2 + WP.lineU0) / 2;
      const pk = W(WP.cD - PLAN_WT / 2, wallMid);
      k.frame(pk.x, FY, pk.z, yawFront);
      if (BK.wallClock) BK.wallClock(k, 2.3, 0.3);
      if (BK.leafletRack) for (const du of [-1.2, 1.2]) {
        const pr = W(WP.hall1 + 0.02, wallMid + du);
        k.frame(pr.x, FY, pr.z, yawFront);
        BK.leafletRack(k);
        solid(pr, 0.25, 0.32, 1.5);
      }
    }

    // ---- THE QUEUE: two belted rows make the lane to the windows ------------
    if (BK.stanchion) {
      const rows = [WP.hall1 - 1.55, WP.hall1 - 2.75], n = 5;
      const u0 = WP.lineU0 + 0.2, pitch = (lineLen - 0.4) / (n - 1);
      k.frame(WP.ox, FY, WP.oz, 0);                            // world axes: the belts run post to post
      for (let r = 0; r < rows.length; r++) {
        let prev = null;
        for (let i = 0; i < n; i++) {
          const p = WP.at(rows[r], WP.L(u0 + i * pitch));
          BK.stanchion(k, p.x, p.z);
          // the far row is open between its first two posts: the way into the lane
          if (prev && !(r === 1 && i === 1)) BK.belt(k, prev.x, prev.z, p.x, p.z);
          if (CBZ.colliders) CBZ.colliders.push({ minX: WP.ox + p.x - 0.14, maxX: WP.ox + p.x + 0.14, minZ: WP.oz + p.z - 0.14, maxZ: WP.oz + p.z + 0.14, y0: 0, y1: FY + 1.0 });
          prev = p;
        }
      }
      // the lane's closed end, and the notice at its mouth
      const a = WP.at(rows[0], WP.L(u0 + (n - 1) * pitch)), c = WP.at(rows[1], WP.L(u0 + (n - 1) * pitch));
      BK.belt(k, a.x, a.z, c.x, c.z);
      const sp = WP.at(rows[1] - 0.5, WP.L(u0 + pitch * 0.5));
      BK.signPost(k, sp.x, sp.z, yawTo(-inx, -inz));
    }
    // ---- THE WRITING STAND, between the door aisle and the officers ---------
    if (BK.checkStand && WP.hall1 - WP.wt > 7.2) {
      const p = W(WP.wt + 4.2, -4.3);
      k.frame(p.x, FY, p.z, yawFront + Math.PI / 2);
      BK.checkStand(k);
      solid(p, 0.78, 0.36, 1.1);
    }
    // ---- THE CASH MACHINES: two in a row on the stair-side wall by the door --
    {
      const au = WP.hT - 0.3;
      const pp = W(WP.wt + 2.3, WP.hT - 0.03);
      if (!hitsLift(pp, 1.35, 0.55)) {
      k.frame(pp.x, FY, pp.z, yawIn);
      k.box(0, 1.15, 0.03, 2.5, 2.3, 0.06, 0x23262b, "gloss");                         // the surround panel
      k.box(0, 2.18, 0.07, 2.3, 0.2, 0.03, 0x2f6fd6, "glow");
      k.box(0, 1.0, 0.3, 0.04, 1.9, 0.5, 0x23262b, "gloss");                           // the privacy fin between them
      for (const dd of [1.7, 2.9]) {
        const ap = W(WP.wt + dd, au);
        k.frame(ap.x, FY, ap.z, yawIn);
        atmUnit(k);
        solid(ap, 0.4, 0.3, 1.75);
        const sp = W(WP.wt + dd, au - 0.75);
        S.stations.push({ kind: "atm", x: sp.x, z: sp.z, reach: REACH });
      }
      const sg = lightSign("CASH", 0.9, 0.24, "#2f6fd6", "#f2f5fb");
      const ps = W(WP.wt + 2.3, WP.hT - 0.11);
      sg.position.set(ps.x, FY + 2.18, ps.z);
      sg.rotation.y = yawIn;
      group.add(sg);
      }
    }
    // ---- THE WAITING SEATS, past the machines: a row on the wall, a row facing it
    if (BK.beamSeat && WP.hall1 - WP.wt > 7.6) {
      const fyS = FY;
      const seat = function (p, yaw, n) {
        k.frame(p.x, FY, p.z, yaw);
        const xs = BK.beamSeat(k, n);
        if (CBZ.propRegisterSeat) for (const x of xs) {
          const wq = k.world(x, 0.03);
          CBZ.propRegisterSeat(wq.x, fyS, wq.z, yaw, "chair", lot, { cushion: 0.46 });
        }
      };
      const dC = WP.wt + 5.9;
      const pa = W(dC, WP.hT - 0.42);
      if (!hitsLift(pa, 1.3, 0.5)) { seat(pa, yawIn, 4); solid(pa, 1.2, 0.3, 0.5); }
      const pb = W(dC, WP.hT - 3.1);
      if (!hitsLift(pb, 1.0, 0.5)) { seat(pb, yawOut, 3); solid(pb, 0.9, 0.3, 0.5); }
      const pt = W(dC, WP.hT - 1.75);
      if (!hitsLift(pt, 0.6, 0.4)) {
        k.frame(pt.x, FY, pt.z, yawFront + Math.PI / 2);
        if (BK.lowTable) { BK.lowTable(k); solid(pt, 0.5, 0.3, 0.45); }
      }
      if (BK.planter) for (const dd of [dC - 1.75, dC + 1.75]) {
        const pl = W(dd, WP.hT - 0.42);
        if (hitsLift(pl, 0.35, 0.35)) continue;
        k.frame(pl.x, FY, pl.z, 0);
        BK.planter(k);
        solid(pl, 0.27, 0.27, 0.9);
      }
    }
    // ---- THE OFFICERS' DESKS down the far wall, a screen between them -------
    // The first is the loan officer's (his post, his client's chair); the
    // second is a colleague's.
    const cf = yawOut;                                       // the customer side of a desk
    const deskU = -(WP.hT - 2.5);
    const deskAt = [];
    const candDesks = [W(WP.wt + 3.3, deskU)];
    if (WP.hall1 - WP.wt > 7.4) candDesks.push(W(WP.wt + 6.3, deskU));
    for (const dp of candDesks) if (!hitsLift(dp, 1.0, 1.1)) deskAt.push(dp);
    if (!deskAt.length) deskAt.push(W(WP.wt + 3.3, -(WP.hT - 4.2)));
    for (const dp of deskAt) {
      k.frame(dp.x, FY, dp.z, cf);
      loanDesk(k);
      solid(dp, 0.76, 0.5, 0.78);
    }
    if (BK.deskScreen) for (const dd of [1.8, 4.8, 7.8]) {
      if (WP.wt + dd > WP.hall1 - 0.6) continue;
      const ps = W(WP.wt + dd, -(WP.hT - 1.5));
      if (hitsLift(ps, 0.25, 1.45)) continue;
      k.frame(ps.x, FY, ps.z, yawFront);
      BK.deskScreen(k, 2.7);
      solid(ps, 0.06, 1.35, 1.75);
    }
    {
      const deskPos = deskAt[0];
      const offX = deskPos.x - Math.sin(cf) * 0.85, offZ = deskPos.z - Math.cos(cf) * 0.85;
      const cliX = deskPos.x + Math.sin(cf) * 0.85, cliZ = deskPos.z + Math.cos(cf) * 0.85;
      if (CBZ.propRegisterSeat) {
        S.deskSeat = CBZ.propRegisterSeat(offX, FY, offZ, cf, "office", lot, { cushion: 0.51 });
        S.clientSeat = CBZ.propRegisterSeat(cliX, FY, cliZ, cf + Math.PI, "chair", lot, { cushion: 0.51 });
        const d2 = deskAt[1];
        if (d2) CBZ.propRegisterSeat(d2.x + Math.sin(cf) * 0.85, FY, d2.z + Math.cos(cf) * 0.85, cf + Math.PI, "chair", lot, { cushion: 0.51 });
      }
      if (CBZ.cityStaffPost) {
        S.officerPost = CBZ.cityStaffPost({
          venue: "bank", id: "bank:loans:" + Math.round(deskPos.x) + "," + Math.round(deskPos.z), job: "loan officer",
          archetype: "professional", x: offX, z: offZ, face: cf, seat: S.deskSeat || null, pose: S.deskSeat ? null : "table",
          opts: { wealth: 0.66, outfit: 0x1c2028, aggr: 0.1 },
          after: function (ped) { if (lot._vaultRoom) ped._vaultStaff = lot._vaultRoom.id; },
        });
      }
      // a brass plate on the desk says what he does
      k.frame(deskPos.x, FY, deskPos.z, cf);
      k.box(0.42, 0.8, 0.3, 0.3, 0.07, 0.012, 0xc9a24a, "metal", -0.35);
    }

    // (the rooms behind the line that only the full plan has)
    if (WP.w2 == null) { k.build(group); return; }
    // ---- THE STAFF SIDE: two work desks, cabinets on the secure wall, a cart --
    if (BK.workDesk) {
      for (const u of [-(WP.hT - 2.4), -(WP.hT - 5.0)]) {
        const p = W(WP.cB + 2.1, u);
        if (hitsLift(p, 0.65, 0.9)) continue;
        k.frame(p.x, FY, p.z, yawFront + Math.PI);
        BK.workDesk(k);
        solid(p, 0.4, 0.76, 0.76);
      }
    }
    if (BK.fileCabinet) {
      const dF = WP.w2 - PLAN_WT / 2 - 0.25;
      // three banks of three along the wall, the last drawer stack a low one
      const u1 = Math.min(WP.u3 - 1.6, 4.6);
      for (let g2 = 0; g2 < 3; g2++) for (let i = 0; i < 3; i++) {
        const u = WP.mgrDoorU + 1.9 + g2 * 3.9 + i * 0.92;
        if (u + 0.46 > u1) continue;
        const p = W(dF, u);
        if (hitsLift(p, 0.4, 0.55)) continue;
        k.frame(p.x, FY, p.z, yawFront);
        BK.fileCabinet(k, 0.9, i === 2 ? 3 : 4);
        solid(p, 0.25, 0.46, 1.3);
      }
    }
    if (BK.cashCart) {
      const p = W(WP.cB + 1.25, WP.lineU1 + 0.5);
      k.frame(p.x, FY, p.z, yawFront + Math.PI / 2);
      BK.cashCart(k, 0.9, 0.6);
      solid(p, 0.5, 0.33, 1.2);
    }
    // ---- THE MANAGER'S OFFICE: his desk facing his door, cabinets, a plant --
    {
      const um = (WP.u4 - WP.hT) / 2, back = WP.D - WP.wt;
      const p = W(back - 2.3, um);
      k.frame(p.x, FY, p.z, yawFront);
      loanDesk(k);
      solid(p, 0.5, 0.76, 0.78);
      if (BK.fileCabinet) for (const dd of [1.2, 2.15]) {
        const pf = W(WP.lobby0 + dd, -(WP.hT - 0.27));
        k.frame(pf.x, FY, pf.z, yawOut);
        BK.fileCabinet(k, 0.9, 3);
        solid(pf, 0.46, 0.25, 1.0);
      }
      if (BK.planter) { const pl = W(back - 0.5, WP.u4 - 0.55); k.frame(pl.x, FY, pl.z, 0); BK.planter(k); solid(pl, 0.27, 0.27, 0.9); }
    }
    // ---- THE CASH ROOM: the counting table in the alcove, a cart by it ------
    {
      const a0 = WP.vU1 + 0.15, a1 = WP.u3 - PLAN_WT / 2, back = WP.D - WP.wt - 0.2;
      if (BK.countTable && a1 - a0 > 2.6) {
        const L = Math.min(2.2, a1 - a0 - 1.2);
        const p = W(back - 1.5, (a0 + a1) / 2);
        k.frame(p.x, FY, p.z, yawFront);
        BK.countTable(k, L, { packing: true });
        solid(p, 0.42, L / 2, 0.9);
      }
      if (BK.cashCart && a1 - a0 > 2.6) {
        const p = W(WP.pD + 0.9, a1 - 0.6);
        k.frame(p.x, FY, p.z, yawFront + Math.PI / 2);
        BK.cashCart(k, 0.9, 0.6);
        solid(p, 0.5, 0.33, 1.2);
      }
      if (BK.fileCabinet && a1 - a0 > 2.6) {
        const p = W(back - 0.25, a0 + 0.6);
        k.frame(p.x, FY, p.z, yawFront);
        BK.fileCabinet(k, 0.9, 5);
        solid(p, 0.25, 0.46, 1.6);
      }
    }
    k.build(group);
  }

  // ---- build the lobby fixtures once per city --------------------------------
  // world-frame from the lot itself (no buildings.js anchor for "bank"): door
  // gives the inward normal; we lay the teller counter across the back wall, the
  // ATM by the entry, the loan desk on the open side, the vault in a back corner.
  function buildDisplays() {
    const m = mats(), bk = S.bk, lot = S.lot;
    S.cols = S.cols || [];
    const group = new THREE.Group();
    S.group = group;
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    root.add(group);

    // inward unit (one axis 0), measured the same way the strongroom is, so
    // the teller line and the vault behind it can never disagree about which
    // wall is the back one
    const IN = CBZ.cityInwardOf(lot);
    const inx = IN.inx, inz = IN.inz;
    const tx = -inz, tz = inx;                            // wall tangent
    const w = num(lot.building.w, 10), d = num(lot.building.d, 10);
    const WT = 0.4;
    const halfIn = (Math.abs(inx) > Math.abs(inz) ? w : d) / 2;   // door wall → centre
    const halfTan = (Math.abs(inx) > Math.abs(inz) ? d : w) / 2;
    const cx = lot.cx, cz = lot.cz;
    S.cx = cx; S.cz = cz;

    // A BANK ON THE FULL PLAN (CBZ.bankPlan): hall, teller line, staff side,
    // cash room. Its fixtures are buildPlannedHall's; what follows below is the
    // short plan's (a shell too small for the rooms).
    if (lot._bankPlan && (lot._bankPlan.full || lot._bankPlan.mid) && CBZ.storeFixtureKit) {
      buildPlannedHall(group, lot, lot._bankPlan);
      if (lot._vaultRoom) {
        const RV = lot._vaultRoom;
        S.vault = { x: RV.x, z: RV.z, door: RV.leaf, doorMat: RV.doorMat, hub: RV.wheel, room: RV };
      }
      if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("bank-lobby", lot.building, group);
      return;
    }

    // clamp a door-relative (depth into room, lateral along wall) point to floor
    function at(depth, lat) {
      let lx = inx * (depth - halfIn) + tx * lat;
      let lz = inz * (depth - halfIn) + tz * lat;
      lx = Math.min(w / 2 - WT - 0.7, Math.max(-w / 2 + WT + 0.7, lx));
      lz = Math.min(d / 2 - WT - 0.7, Math.max(-d / 2 + WT + 0.7, lz));
      return { x: cx + lx, z: cz + lz };
    }

    // ---- THE TELLER LINE: a long counter, with glass + screens.
    // WHERE IT GOES CHANGED WITH THE VAULT. The counter used to sit 1.4 m off
    // the BACK WALL, because behind it was nothing. Behind it is now a
    // strongroom (BANK_VAULT_V1 cuts a partition rd metres in from that wall),
    // so a counter at the old depth would stand INSIDE the vault. It now seats
    // itself 1.9 m in front of the partition — which is also what puts the
    // teller posts the vault pass declared (1.15 m in front of the partition)
    // BEHIND their own counter, where a teller stands.
    const RVv = lot._vaultRoom;
    let counterDepth = 2 * halfIn - WT - 1.4;
    if (RVv) {
      // the partition's depth measured in the same door-relative frame `at()`
      // uses: project the vault's building-local plane onto the inward axis.
      const bOx = (lot.building.ox != null) ? lot.building.ox : cx;
      const bOz = (lot.building.oz != null) ? lot.building.oz : cz;
      const pWx = bOx + RVv.plx, pWz = bOz + RVv.plz;
      const partDepth = (pWx - cx) * inx + (pWz - cz) * inz + halfIn;
      counterDepth = Math.max(2.6, Math.min(counterDepth, partDepth - 1.9));
    }
    const cLen = Math.min(5.5, Math.max(2.6, 2 * halfTan - 3));
    const cwid = 0.7;
    const cc = at(counterDepth, 0);
    /* THE STAFF GAP. A 1.1 m counter is a solid collider and the strongroom is
       behind it, so an unbroken teller line is a wall between the player and
       the only door in this building worth opening. A real banking hall has a
       break at the end of the run that staff walk through, and putting ours in
       line with the vault door is what turns "the vault is unreachable" into
       "the vault is behind the counter" — which is the whole point of it being
       back there. Drawn as TWO runs so the gap is a real hole with no collider,
       never a decorative notch. */
    const GAPW = 1.7;
    const gapLat = RVv ? Math.max(-cLen / 2 + GAPW / 2, Math.min(cLen / 2 - GAPW / 2, RVv.lat || 0)) : null;
    const runs = (gapLat == null)
      ? [{ lat: 0, len: cLen }]
      : [{ lat: (-cLen / 2 + (gapLat - GAPW / 2)) / 2, len: Math.max(0, (gapLat - GAPW / 2) - (-cLen / 2)) },
         { lat: ((gapLat + GAPW / 2) + cLen / 2) / 2, len: Math.max(0, cLen / 2 - (gapLat + GAPW / 2)) }];
    const KIT = CBZ.storeFixtureKit;
    const k = KIT ? KIT.create() : null;
    const yawT = KIT ? KIT.yawOf(tx, tz) : 0;            // local +X along the counter, +Z to the customer
    for (const run of runs) {
      if (run.len < 0.35) continue;
      const rgw = Math.abs(tx) * run.len + Math.abs(tz) * cwid;
      const rgd = Math.abs(tz) * run.len + Math.abs(tx) * cwid;
      const rc = at(counterDepth, run.lat);
      if (k) { k.frame(rc.x, 0, rc.z, yawT); tellerRun(k, run.len, cwid, Math.max(1, Math.round(run.len / 1.55))); }
      else {
        const counter = box(rgw, 1.1, rgd, m.counter);
        counter.position.set(rc.x, 0.55, rc.z);
        group.add(counter);
      }
      // keep the counter solid so you walk UP to it, never through (height-gated)
      if (CBZ.colliders) {
        const ccCol = { minX: rc.x - rgw / 2, maxX: rc.x + rgw / 2, minZ: rc.z - rgd / 2, maxZ: rc.z + rgd / 2, y0: 0, y1: 1.15 };
        CBZ.colliders.push(ccCol);
        S.cols.push(ccCol);
      }
      // the GLASS partition above the counter — registered as real city glass so
      // a heist round shatters it like any window (the bank's a target, after all).
      if (CBZ.cityRegisterGlass) {
        CBZ.cityRegisterGlass(group, rc.x + inx * 0.02, 1.80, rc.z + inz * 0.02, rgw - 0.1, 1.0, rgd - 0.1, 0, 0, { solid: true, laminated: true });   // (its foot is over the deal trays: money and hands go under it)
      } else {
        const gl = box(rgw - 0.1, 1.0, rgd - 0.1, m.glass);
        gl.position.set(rc.x, 1.80, rc.z); group.add(gl);
      }
    }
    // (no "teller" point in the air: the tellers are people, posted at their windows below)

    // ---- THE ATM by the entrance (quick withdraw — a roll for the street).
    // It stands with its back to the near side wall, its face to the room.
    const atmLat = Math.min(halfTan - 1.0, 2.0);
    const atmPos = at(1.8, atmLat);
    if (k) { const sg = atmLat >= 0 ? -1 : 1; k.frame(atmPos.x, 0, atmPos.z, Math.atan2(tx * sg, tz * sg)); atmUnit(k); }
    else {
      const atm = box(0.7, 1.6, 0.45, m.atm);
      atm.position.set(atmPos.x, 0.8, atmPos.z);
      group.add(atm);
    }
    if (CBZ.colliders) {
      const atmCol = { minX: atmPos.x - 0.45, maxX: atmPos.x + 0.45, minZ: atmPos.z - 0.45, maxZ: atmPos.z + 0.45, y0: 0, y1: 1.6 };
      CBZ.colliders.push(atmCol);
      S.cols.push(atmCol);
    }
    S.stations.push({ kind: "atm", x: atmPos.x, z: atmPos.z, reach: REACH });

    // ---- THE LOAN-OFFICER DESK on the open side (the apply-for-a-loan pod).
    // The officer sits on the counter side; the client's chair faces him.
    const deskPos = at(Math.max(3.2, counterDepth - 2.6), -Math.min(halfTan - 1.2, 2.4));
    if (k) { k.frame(deskPos.x, 0, deskPos.z, Math.atan2(-inx, -inz)); loanDesk(k); }
    else {
      const desk = box(1.5, 0.78, 0.9, m.desk);
      desk.position.set(deskPos.x, 0.39, deskPos.z);
      group.add(desk);
    }
    if (k) k.build(group);
    if (CBZ.colliders) {
      const dkCol = { minX: deskPos.x - 0.78, maxX: deskPos.x + 0.78, minZ: deskPos.z - 0.5, maxZ: deskPos.z + 0.5, y0: 0, y1: 0.82 };
      CBZ.colliders.push(dkCol);
      S.cols.push(dkCol);
    }
    // THE LOAN OFFICER AND HIS CLIENT. The desk's two chairs are seats (the
    // officer's swivel on the counter side, the client's facing him), and the
    // officer is a posted member of staff who sits in his: a whole person on
    // the roster, with the vault staff's brain (city/keepers.js) under a gun.
    {
      const fy = (Array.isArray(lot.building.floorTops) && lot.building.floorTops[0] != null ? lot.building.floorTops[0] : 0.14);
      const cf = Math.atan2(-inx, -inz);                              // the desk's customer side
      const offX = deskPos.x - Math.sin(cf) * 0.85, offZ = deskPos.z - Math.cos(cf) * 0.85;
      const cliX = deskPos.x + Math.sin(cf) * 0.85, cliZ = deskPos.z + Math.cos(cf) * 0.85;
      if (CBZ.propRegisterSeat) {
        S.deskSeat = CBZ.propRegisterSeat(offX, fy, offZ, cf, "office", lot, { cushion: 0.51 });
        S.clientSeat = CBZ.propRegisterSeat(cliX, fy, cliZ, cf + Math.PI, "chair", lot, { cushion: 0.51 });
      }
      if (CBZ.cityStaffPost) {
        S.officerPost = CBZ.cityStaffPost({
          venue: "bank", id: "bank:loans:" + Math.round(deskPos.x) + "," + Math.round(deskPos.z), job: "loan officer",
          archetype: "professional", x: offX, z: offZ, face: cf, seat: S.deskSeat || null, pose: S.deskSeat ? null : "table",
          opts: { wealth: 0.66, outfit: 0x1c2028, aggr: 0.1 },
          after: function (ped) { if (lot._vaultRoom) ped._vaultStaff = lot._vaultRoom.id; },
        });
      }
      // a brass plate on the desk says what he does (the floating label is gone)
      const kp = KIT ? KIT.create().frame(deskPos.x, 0, deskPos.z, cf) : null;
      if (kp) { kp.box(0.42, 0.8, 0.3, 0.3, 0.07, 0.012, 0xc9a24a, "metal", -0.35); kp.build(group); }
    }

    // ---- THE VAULT.
    // This used to be SET DRESSING and the file said so: a 2 m slab, a 1.5 m
    // "door" that never moved, a brass hub, and a comment admitting the branch
    // owned a prop while heists.js owned an abstract drill meter. The owner's
    // ask deleted that arrangement — "real vaults in the back with massive
    // amounts that you can bomb your way into, that OPEN AS ROOMS just like
    // elevators and planes". So the vault is now a real strongroom built by the
    // BANK_VAULT_V1 pass below (a partition, an opening, a door that swings,
    // shelves, and money you carry out in your hands), and this lobby build
    // only has to point S.vault at it.
    if (lot._vaultRoom) {
      const RV = lot._vaultRoom;
      S.vault = { x: RV.x, z: RV.z, door: RV.leaf, doorMat: RV.doorMat, hub: RV.wheel, room: RV };
    } else if (CBZ.CONFIG.BANK_VAULT_V1 === false) {
      // FLAG OFF: the shipped set-dressing vault, byte-for-byte.
      const vlat = (deskPos.x - cx) * tx + (deskPos.z - cz) * tz;   // OPPOSITE the desk side
      const vaultPos = at(2 * halfIn - 1.0, vlat <= 0 ? Math.min(halfTan - 1.4, 2.2) : Math.max(-(halfTan - 1.4), -2.2));
      const vbody = box(2.0, 2.4, 0.5, m.vault);
      vbody.position.set(vaultPos.x, 1.2, vaultPos.z);
      vbody.rotation.y = Math.atan2(-inx, -inz);
      group.add(vbody);
      const vdoorMat = (CBZ.mat ? CBZ.mat(0x6a7480) : m.vaultDoor);
      const vdoor = box(1.5, 1.8, 0.14, vdoorMat);
      vdoor.position.set(vaultPos.x + inx * 0.22, 1.1, vaultPos.z + inz * 0.22);
      vdoor.rotation.y = vbody.rotation.y;
      group.add(vdoor);
      const hub = box(0.3, 0.3, 0.14, m.brass);
      hub.position.set(vaultPos.x + inx * 0.28, 1.1, vaultPos.z + inz * 0.28);
      hub.rotation.y = vbody.rotation.y;
      group.add(hub);
      S.vault = { x: vaultPos.x, z: vaultPos.z, door: vdoor, doorMat: vdoorMat, hub: hub };
    }
    if (CBZ.interiorTrackFixture) CBZ.interiorTrackFixture("bank-lobby", lot.building, group);
  }

  /* ============================================================
     THE COUNTER AND THE DESK ARE PEOPLE AND PAPER.

     The teller window used to be a point in the air you pressed E at, and the
     loan desk an HTML panel of plus and minus buttons. Now:

     A TELLER (a posted teller, a branch's own clerk, an island's window) takes
     your deposit and pays your withdrawal: the notes go across the counter in
     a hand (CBZ.verbs.takeFrom), a withdrawal comes out of that teller's own
     drawer (a real balance: a drawer that is empty sends you to the next
     window), and you are handed the slip, a sheet of paper you hold up and
     read (CBZ.hmHold), stamped with what moved and what the account holds.

     THE LOAN OFFICER sits at his desk. You sit down opposite him and ask. He
     turns the offer round to you: the same underwriting the engine above
     does, written on the bank's paper. What you can say to it is what you
     can say to a banker: more, less, longer, shorter, sign, or hand it back.
     Signing puts your signature on the sheet and the money in your hand. He
     also keeps your statement (what you owe, and paying it down).

     The ATM is a machine and stays one.
     ============================================================ */
  function cashNow() { return num(g.cash, 0); }
  function balNow() { return num(g.cityBank, 0); }
  // who you are dealing with: the person himself, or the body behind an island window
  function bodyOf(at) {
    if (!at) return null;
    if (at.pos && at.char) return at;
    const rec = at.teller || at.manager;
    try { return rec && rec.body ? rec.body() : null; } catch (e) { return null; }
  }
  function says(at, text, secs) {
    const b = bodyOf(at);
    if (b && !b.dead && CBZ.citySay) { try { CBZ.citySay(b, text, null, { secs: secs || 2.6, force: true }); return; } catch (e) {} }
    if (b && CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(b, text, { force: true }); return; } catch (e) {} }
    note(text, 2.2, { from: bankName(), app: "bank" });
  }
  // notes across the counter: out of his hand into yours
  function across(at, then) {
    const b = bodyOf(at), V = CBZ.verbs;
    let S0 = null, done = false;
    const fin = function () { if (done) return; done = true; then(); };
    if (b && V && V.takeFrom) { try { S0 = V.takeFrom(CBZ.player, b, { at: "wristR", kind: "cash", pose: "card", dur: 0.55, onTaken: fin }); } catch (e) { S0 = null; } }
    if (!S0) fin();
  }

  /* ---- THE BANK'S PAPER -----------------------------------------------------
     The bank's sheets are city/paper.js's (CBZ.cityPaper): one sheet you hold,
     standing on the right of the view so the person you are dealing with
     stays in it. This file only says what is written on each. (It used to
     draw them on a private canvas with its own hold / update plumbing.)
     The offer and the statement are STICKY: a tap on the screen does not
     lower them, so on a phone you tap the officer for his verbs, or tap the
     sheet itself: its pencil boxes, a loan's line, the signature line. */
  const PAPER = { kind: null };
  function inWords(n) { return fmt$(n).replace("$", "") + " dollars"; }
  function stampDay() { const d = CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; return "DAY " + (d + 1); }
  function acctNo() { const s = String(Math.abs(Math.round((S.cx || 7) * 131 + (S.cz || 3) * 17)) % 100000); return "0041-" + ("00000" + s).slice(-5); }
  function hold(kind, spec) {
    const K = CBZ.cityPaper;
    if (!K || !K.show) return false;
    spec.key = "bank-" + kind;
    spec.org = bankName();
    spec.onClose = function () { if (PAPER.kind === kind) PAPER.kind = null; };
    const ok = K.show(spec);
    PAPER.kind = ok ? kind : null;      // (opening over an older sheet runs that sheet's onClose first)
    return ok;
  }
  function paperUp(kind) { const K = CBZ.cityPaper; return !!(K && PAPER.kind && K.isUp("bank-" + PAPER.kind) && (!kind || PAPER.kind === kind)); }
  function paperDown() { const K = CBZ.cityPaper; if (paperUp() && K) K.down(); PAPER.kind = null; }
  // a deposit or withdrawal slip, the teller's stamp on it
  function drawSlip(what, amount, balance) {
    const dep = what === "deposit";
    hold("slip", {
      title: dep ? "DEPOSIT" : "WITHDRAWAL", tone: dep ? "#f7f3e8" : "#f3f0f7",
      lines: [
        { k: "ACCOUNT", v: acctNo() },
        { k: "DATE", v: stampDay() },
        { k: dep ? "CASH RECEIVED" : "CASH PAID", v: fmt$(amount), big: true, sub: inWords(amount) },
        { k: "BALANCE", v: fmt$(balance) },
      ],
      stamp: dep ? "RECEIVED" : "PAID",
    });
  }

  // ---- THE TELLER -------------------------------------------------------------
  // the drawer a withdrawal is paid out of: this teller's own window
  function drawerFor(at) {
    const b = bodyOf(at);
    if (!b || !CBZ.cityBankDrawerAt) return null;
    return CBZ.cityBankDrawerAt(b.pos.x, b.pos.z, 1.7, b.pos.y);
  }
  function depositBag(at) {
    const CB = CBZ.cashBags;
    const bag = CB && CB.onYou ? CB.onYou() : null;            // (in his hand, or on his back)
    if (!bag) { says(at, "You aren't carrying a bag."); return false; }
    if (bag.dyed) {
      says(at, "Those bills are dye-stained — we can't take them. Wash them at your safe or Freeport.", 3.2);
      if (CBZ.sfx) CBZ.sfx("empty");
      return false;
    }
    const amt = CB.take(bag) | 0;
    if (amt <= 0) return false;
    g.cityBank = balNow() + amt;
    if (CBZ.sfx) CBZ.sfx("coin");
    const b = bodyOf(at);
    if (b) b._faceT = Math.max(b._faceT || 0, 1.6);
    says(at, "Counted " + fmt$(amt) + " from the bag. Deposited into your account.", 2.8);
    drawSlip("deposit", amt, g.cityBank);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return true;
  }
  function deposit(at) {
    const c = cashNow();
    if (c <= 0) { says(at, "Nothing to pay in today?"); return false; }
    g.cityBank = balNow() + c; g.cash = 0;
    if (CBZ.sfx) CBZ.sfx("coin");
    const b = bodyOf(at);
    if (b) b._faceT = Math.max(b._faceT || 0, 1.6);
    says(at, "That's " + fmt$(c) + " in. Your slip.");
    drawSlip("deposit", c, g.cityBank);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return true;
  }
  // THE MACHINE HAS TO HAVE THE NOTES. A TAKE IS A TRANSFER (city/shops.js's
  // CBZ.cityTill), and that cuts both ways: an ATM dispensing your OWN money
  // is still a physical box with a cash cassette in it, and cassettes run
  // out. The cassette is a declared cash point on the ledger, so it is one
  // balance: the machine can be emptied by ordinary withdrawals, it refills
  // on the branch's own service run, and anything that wants to TAKE it asks
  // the same ledger every other score in the game asks.
  function atmCassette() {
    if (!S.lot) return null;
    if (S._atmBox) return S._atmBox;
    const TL = CBZ.cityTill;
    if (!TL || !TL.declare || !TL.districtCash) return null;
    // a branch's ATM is stocked out of the same district cash the branch's own
    // vault is derived from: one service run's worth (a day) of what this part
    // of town physically banks, split across the branches serving it.
    const box = { _atmOf: 0 };
    TL.declare(box, {
      name: "Meridian Trust ATM", kind: "atm", point: "vault",
      amount: function () { return box._atmBal; },
      drain: function (n) { box._atmBal = Math.max(0, box._atmBal - n); },
    });
    const dk = TL.districtOf(S.lot), dc = TL.districtCash(dk);
    box._atmOf = Math.max(2000, Math.round(dc.cash * 24 / Math.max(1, dc.branches)));
    box._atmBal = box._atmOf;
    box._atmSvc = 0;
    S._atmBox = box;
    return box;
  }
  // the service run: a machine is restocked on the same daily cadence the
  // rest of the ledger banks on. No timer of its own: it reads the clock.
  function atmService(box) {
    const day = (CBZ.paceDay ? CBZ.paceDay() : 0) | 0;
    if (box._atmSvc !== day) { box._atmSvc = day; box._atmBal = box._atmOf; }
  }
  // out of the machine (its cassette) or out of a teller's drawer, into your hand
  function withdraw(amount, at) {
    let amt = Math.min(amount || 500, balNow());
    if (amt <= 0) { if (at && at.kind === "atm") note("Insufficient funds.", 1.8, { from: bankName(), app: "bank" }); else says(at, "There's nothing in the account."); return false; }
    const TL = CBZ.cityTill, machine = !!(at && at.kind === "atm");
    const box = !(TL && TL.take) ? null : machine ? (at.box || atmCassette()) : drawerFor(at);
    if (box) {
      if (machine) atmService(box);
      const got = TL.take(box, { max: amt, by: "player" });
      if (!(got.taken > 0)) { if (machine) note("Out of cash.", 2.2, { from: bankName(), app: "bank" }); else says(at, "My drawer's empty. Try the next window."); return false; }
      if (got.taken < amt) { if (machine) note("Machine could only dispense " + fmt$(got.taken) + ".", 2, { from: bankName(), app: "bank" }); else says(at, "I can do " + fmt$(got.taken) + " out of this drawer."); }
      amt = got.taken;
    }
    g.cityBank = balNow() - amt;
    const pay = function () {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(amt); else g.cash = cashNow() + amt;
      if (CBZ.sfx) CBZ.sfx("coin");
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    };
    if (machine) pay();
    else { says(at, fmt$(amt) + ". Count it if you like."); across(at, function () { pay(); drawSlip("withdrawal", amt, g.cityBank); }); }
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    return true;
  }

  // ---- THE LOAN OFFICER ---------------------------------------------------------
  const LOAN = { amt: 0, term: TERMS.personal, at: null, signed: false };
  function clampPersonalAmt(v) {
    const cap = Math.max(0, personalCapacity());
    v = Math.max(MIN_PRINCIPAL, Math.round(num(v, MIN_PRINCIPAL)));
    return Math.min(v, Math.max(MIN_PRINCIPAL, cap));
  }
  function loanStep() { const cap = Math.max(1000, personalCapacity()); return cap > 60000 ? 10000 : cap > 12000 ? 2500 : 1000; }
  function drawOffer(signed) {
    const amt = LOAN.amt = clampPersonalAmt(LOAN.amt), term = LOAN.term;
    const o = offer("personal", amt, {});
    const pay = o.approved ? paymentFor(o.principal, o.rate, term) : 0;
    const lines = [{ text: "Offered to the bearer on the terms below.", italic: true, dim: true }];
    if (!o.approved) {
      lines.push({ text: "DECLINED", big: true, ink: "#a3261f" });
      lines.push({ text: o.reason || "The bank cannot lend on this application." });
    } else {
      // the pencil boxes beside a figure: more / less, longer / shorter
      const can = !signed;
      lines.push({ k: "PRINCIPAL", v: fmt$(o.principal), big: true,
        minus: can && LOAN.amt > MIN_PRINCIPAL ? function () { loanChange(-1, 0); } : null,
        plus: can && LOAN.amt < personalCapacity() ? function () { loanChange(1, 0); } : null });
      lines.push({ k: "RATE", v: (o.rate * 100).toFixed(1).replace(/\.0$/, "") + "% A YEAR" });
      lines.push({ k: "TERM", v: term + " CYCLES",
        minus: can && term > 12 ? function () { loanChange(0, -12); } : null,
        plus: can && term < 120 ? function () { loanChange(0, 12); } : null });
      lines.push({ k: "PAYMENT", v: fmt$(pay) + " A CYCLE", big: true });
      lines.push({ k: "TOTAL REPAID", v: fmt$(pay * term) });
    }
    hold("offer", {
      title: "PERSONAL LOAN", lines: lines, sticky: true,
      foot: o.approved ? "Paid each cycle out of cash, then the account. Net worth on file " + fmt$(netWorth()) + "; the bank will lend up to " + fmt$(Math.max(0, personalCapacity())) + " unsecured." : "",
      // the signature line: signing it is tapping it (or "Sign it" on the officer)
      sign: { label: "BORROWER", date: stampDay(), scribble: !!signed, tap: !signed && o.approved ? loanSign : null },
      stamp: signed ? "FUNDED" : "", stampInk: "#2e7d4f",
    });
    return o;
  }
  function loanName(r) { return r.kind === "mortgage" ? "MORTGAGE" : r.kind === "auto" ? "AUTO NOTE" : "PERSONAL LOAN"; }
  function drawStatement() {
    const open = liveLoans();
    const lines = [{ k: "ACCOUNT " + acctNo(), v: fmt$(balNow()) }];
    if (!open.length) lines.push({ text: "Nothing owing." });
    for (let i = 0; i < Math.min(5, open.length); i++) {
      const r = open[i], n = i;
      // (a tap on a loan's line pays $500 off it)
      lines.push({ k: loanName(r) + "  " + (Math.max(0, (r.termTicks | 0) - (r.paidTicks | 0))) + " CYCLES LEFT", v: fmt$(Math.round(r.balance)), big: true,
        sub: fmt$(r.payment) + " a cycle at " + Math.round(num(r.rate, 0) * 100) + "%", tap: function () { payDown(n, false); } });
    }
    lines.push({ k: "TOTAL OWING", v: fmt$(totalOwed()), big: true });
    hold("statement", { title: "STATEMENT", lines: lines, sticky: true });
  }
  // sit the player down opposite him (the client's chair at the desk), when there is one
  function sitDown() {
    const P = CBZ.player, seat = S.clientSeat;
    if (!P || !seat || P._propSeat === seat || !CBZ.propSit) return;
    if (Math.hypot(P.pos.x - seat.x, P.pos.z - seat.z) < 3.2) { try { CBZ.propSit(P, seat, null); } catch (e) {} }
  }
  function askLoan(at) {
    LOAN.at = at; LOAN.signed = false;
    if (bodyOf(at) === S.officer) sitDown();
    const refuse = creditRefusal();
    if (refuse) { says(at, "I can't write you anything today. " + refuse + "."); return; }
    LOAN.amt = clampPersonalAmt(Math.max(PERSONAL_FLOOR, Math.round(personalCapacity() * 0.5)));
    LOAN.term = TERMS.personal;
    const o = drawOffer(false);
    says(at, o.approved ? "Here's what I can do. Read it over." : "I'm sorry. Not today.");
  }
  function loanChange(dAmt, dTerm) {
    if (LOAN.signed) return;
    if (dAmt) LOAN.amt = clampPersonalAmt(LOAN.amt + dAmt * loanStep());
    if (dTerm) LOAN.term = Math.max(12, Math.min(120, LOAN.term + dTerm));
    const cap = Math.max(MIN_PRINCIPAL, personalCapacity());
    if (dAmt > 0 && LOAN.amt >= cap) says(LOAN.at, "That's as far as I can go.");
    drawOffer(false);
  }
  function loanSign() {
    if (LOAN.signed) return;
    const amt = clampPersonalAmt(LOAN.amt);
    const o = offer("personal", amt, {});
    if (!o.approved || o.principal < MIN_PRINCIPAL) { says(LOAN.at, "I can't fund that. " + (o.reason || "It was declined") + "."); return; }
    o.purpose = "personal"; o.termTicks = LOAN.term; o.payment = paymentFor(o.principal, o.rate, LOAN.term);
    // (the engine pays the principal out as it books the note)
    const id = take(o);
    if (!id) { says(LOAN.at, "It didn't go through."); return; }
    LOAN.signed = true;
    drawOffer(true);
    if (CBZ.sfx) CBZ.sfx("coin");
    says(LOAN.at, "Funded. " + fmt$(o.payment) + " a cycle, starting next cycle.");
  }
  function payDown(i, all) {
    const open = liveLoans(), r = open[i];
    if (!r) return;
    const want = all ? Math.ceil(r.balance) : 500;
    const paid = payExtra(r.id, want);
    if (!(paid > 0)) says(LOAN.at, "You haven't got it on you, or in the account.");
    else { if (CBZ.sfx) CBZ.sfx("coin"); says(LOAN.at, fmt$(paid) + " off the " + loanName(r).toLowerCase() + "."); }
    drawStatement();
  }

  /* ---- WHO TAKES WHICH ASK. The same asks, on a person (a posted teller or
     loan officer, a branch's own clerk) and on an island branch's window
     (CBZ.bankStations, staffed by city/islandmoney.js). */
  function isTellerPed(p) { return !!(p && !p.dead && p._venueStaff === "bank" && /teller/i.test(p.job || "")); }
  function isBankClerk(v) { return !!(v && !v.dead && v.vendor && v.vendor.kind === "bank"); }
  function isOfficerPed(p) { return !!(p && !p.dead && p._venueStaff === "bank" && /loan officer/i.test(p.job || "")); }
  function calm(p) { return !(p.surrender || p.poseHandsUp || p.rage || p._keepFree || p.state === "flee"); }
  function staffed(st) { if (!st || typeof st.ok !== "function") return true; try { return !!st.ok(); } catch (e) { return true; } }
  /* ONE WORD LEADS TO THE NEXT (city/interactions.js `next`). A person at a window has two or three words, and what a
     word needs comes after it: the sum after "Withdraw", the terms once the paper is in his hand. Every ask is
     { id, prio, label, show(), run(at), next(at) -> [ { id, label, fn, next } ] }; the same list is hung on the teller, the
     branch clerk and the loan officer, and on an island window only while nobody stands behind it. */
  const kept = function (raw) {
    return function (t, ctx) { const s = typeof raw === "function" ? raw(t, ctx) : raw; const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; };
  };
  const word = function (id, label, fn, nx) { return { id: id, label: kept(label), fn: fn, next: nx, say: true }; };
  const heldBag = function () { return CBZ.cashBags && CBZ.cashBags.onYou ? CBZ.cashBags.onYou() : null; };
  const TELLER_ASKS = [
    // Deposit: one word when there is one thing to put in; the bag or the cash when there are both
    { id: "deposit", prio: 90, label: "Deposit", show: function () { return !!heldBag() || cashNow() > 0; },
      run: function (at) { if (heldBag() && cashNow() > 0) return; if (heldBag()) depositBag(at); else deposit(at); },
      next: function (at) {
        const b = heldBag();
        return b && cashNow() > 0 ? [word("depositbag", "Bag " + fmt$(b.amount), function () { depositBag(at); }), word("depositcash", "Cash " + fmt$(cashNow()), function () { deposit(at); })] : [];
      } },
    // Withdraw: the sum after it
    { id: "withdraw", prio: 84, label: function () { return balNow() > 500 ? "Withdraw" : "Withdraw " + fmt$(balNow()); }, show: function () { return balNow() > 0; },
      run: function (at) { if (balNow() <= 500) withdraw(500, at); },
      next: function (at) {
        const bal = balNow(); if (bal <= 500) return [];
        const L = [word("draw500", fmt$(500), function () { withdraw(500, at); })];
        L.push(word("draw5000", bal > 5000 ? fmt$(5000) : "All " + fmt$(bal), function () { withdraw(5000, at); }));
        if (bal > 5000) L.push(word("drawall", "All", function () { withdraw(balNow(), at); }));
        return L;
      } },
  ];
  const up = paperUp;
  const loanBits = function (r) { return loanName(r).toLowerCase().replace(/ loan$/, ""); };
  // what is said over the paper that is in his hand
  function paperSet(at) {
    const L = [];
    if (up("offer") && !LOAN.signed) { L.push(word("sign", "Sign", loanSign)); L.push(word("change", "Change", null, function () { return changeSet(at); })); }
    if (up("statement") && liveLoans().length > 0) L.push(word("pay", "Pay", null, function () { return paySet(at); }));
    if (up()) L.push(word("back", "Hand back", paperDown));
    return L;
  }
  function changeSet() { return [word("amount", "Amount", null, function () { return amountSet(); }), word("term", "Term", null, function () { return termSet(); })]; }
  // (the set is hung again after each press: it stays until he says Sign or walks off)
  function amountSet() {
    if (!up("offer") || LOAN.signed) return [];
    const L = [];
    if (LOAN.amt < personalCapacity()) L.push(word("more", "Add " + fmt$(loanStep()), function () { loanChange(1, 0); }, amountSet));
    if (LOAN.amt > MIN_PRINCIPAL) L.push(word("less", "Cut " + fmt$(loanStep()), function () { loanChange(-1, 0); }, amountSet));
    L.push(word("sign", "Sign", loanSign));
    return L;
  }
  function termSet() {
    if (!up("offer") || LOAN.signed) return [];
    const L = [];
    if (LOAN.term < 120) L.push(word("longer", "Longer", function () { loanChange(0, 12); }, termSet));
    if (LOAN.term > 12) L.push(word("shorter", "Shorter", function () { loanChange(0, -12); }, termSet));
    L.push(word("sign", "Sign", loanSign));
    return L;
  }
  // which loan, then how much
  function paySet(at) {
    const open = liveLoans();
    if (!open.length) return [];
    if (open.length === 1) return payHow(0);
    return open.slice(0, 3).map(function (r, i) { return word("loan" + i, loanBits(r) + " " + fmt$(Math.round(r.balance)), null, function () { return payHow(i); }); });
  }
  function payHow(i) {
    const r = liveLoans()[i]; if (!r) return [];
    const L = [word("pay" + i, fmt$(500), function () { payDown(i, false); }, function () { return payHow(i); })];
    if (cashNow() + balNow() >= r.balance) L.push(word("clear" + i, "Pay off " + fmt$(Math.ceil(r.balance)), function () { payDown(i, true); }, function () { return paySet(); }));
    return L;
  }
  const LOAN_ASKS = [
    // nothing in your hands yet
    { id: "ask", prio: 85, label: "Loan", show: function () { return !up(); }, run: function (at) { askLoan(at); }, next: function (at) { return up("offer") ? paperSet(at) : []; } },
    { id: "owe", prio: 84, label: "Statement", show: function () { return !up() && liveLoans().length > 0; },
      run: function (at) { LOAN.at = at; if (bodyOf(at) === S.officer) sitDown(); drawStatement(); says(at, "Your statement."); }, next: function (at) { return paperSet(at); } },
    // the offer or the statement in your hands
    { id: "sign", prio: 85, label: "Sign", show: function () { return up("offer") && !LOAN.signed; }, run: loanSign },
    { id: "change", prio: 84, label: "Change", show: function () { return up("offer") && !LOAN.signed; }, run: function () {}, next: changeSet },
    { id: "pay", prio: 85, label: "Pay", show: function () { return up("statement") && liveLoans().length > 0; }, run: function () {}, next: paySet },
    { id: "back", prio: 83, label: "Hand back", show: function () { return up(); }, run: paperDown },
  ];

  /* WHO TAKES WHICH ASK, once more: a window is the person behind it. When he stands there the words are his; the window
     keeps them only while nobody does (and for a manager, who has no loan words of his own away from his desk). */
  function staffAt(st) { try { const r = st && (st.teller || st.manager); return r && r.body ? r.body() : null; } catch (e) { return null; } }
  function personCovers(st) { const b = staffAt(st); return !!(b && !b.dead && (st.kind === "teller" ? isTellerPed(b) : isOfficerPed(b))); }
  // the options the registry takes: first words, and what hangs on them
  function optOf(a, extra) {
    const o = { id: extra.id, prio: a.prio, label: kept(a.label), say: true, canShow: extra.canShow, onSelect: extra.onSelect };
    if (a.next) o.next = function (t) { return a.next(t); };
    return o;
  }

  // ---- THE ATM IS A FIXTURE; an island's windows and desk are too ---------------
  function inBank(px, pz) {
    const B = S.bk && S.bk.bounds;
    return !!B && px >= B.minX - 1.5 && px <= B.maxX + 1.5 && pz >= B.minZ - 1.5 && pz <= B.maxZ + 1.5;
  }
  let fixturesWired = false;
  const _stOut = [];
  function stationsAt(ctx, px, pz) {
    _stOut.length = 0;
    if (g.mode === "city") {
      if (S.built && S.near && inBank(px, pz)) for (let i = 0; i < S.stations.length; i++) _stOut.push(S.stations[i]);
    } else if (ISTATIONS.length) {
      const py = ctx && ctx.pos ? ctx.pos.y : (CBZ.player ? CBZ.player.pos.y : 0);
      for (let i = 0; i < ISTATIONS.length; i++) {
        const st = ISTATIONS[i];
        if (st.y != null && Math.abs(st.y - py) > 2.2) continue;
        if (Math.abs(st.x - px) > 8 || Math.abs(st.z - pz) > 8) continue;
        _stOut.push(st);
      }
    }
    return _stOut.length ? _stOut : null;
  }
  function wireFixtures() {
    const I = CBZ.interactions;
    if (fixturesWired || !I || !I.registerFixtures || !I.register) return;
    fixturesWired = true;
    const verbs = [
      { id: "bank-atm-500", slot: "e", prio: 6, label: function () { return "Withdraw " + fmt$(Math.min(500, balNow())); },
        canShow: function (st) { return st.kind === "atm" && balNow() > 0; }, onSelect: function (st) { S.at = st; withdraw(500, st); } },
      { id: "bank-atm-100", prio: 4, label: function () { return "Withdraw " + fmt$(Math.min(100, balNow())); },
        canShow: function (st) { return st.kind === "atm" && balNow() > 100; }, onSelect: function (st) { S.at = st; withdraw(100, st); } },
    ];
    // an island window and an island desk: the same asks, only while nobody stands behind it (then they are his)
    TELLER_ASKS.forEach(function (a, i) {
      const o = optOf(a, { id: "bank-window-" + a.id, canShow: function (st) { return st.kind === "teller" && staffed(st) && !personCovers(st) && a.show(); }, onSelect: function (st) { S.at = st; a.run(st); } });
      o.prio = a.prio - 76; if (i === 0) o.slot = "e"; verbs.push(o);
    });
    LOAN_ASKS.forEach(function (a, i) {
      const o = optOf(a, { id: "bank-desk-" + a.id, canShow: function (st) { return st.kind === "loan" && staffed(st) && !personCovers(st) && a.show(); }, onSelect: function (st) { S.at = st; LOAN.at = st; a.run(st); } });
      o.prio = a.prio - 76; if (i === 0) o.slot = "e"; verbs.push(o);
    });
    I.registerFixtures({
      id: "bank-station", kind: "bank-station", prio: 9, islands: true, thumb: true,
      list: stationsAt,
      name: function (st) { return st.name || bankName(); },
      reach: function (st) { return st.reach || REACH; },
      dot: function () { return LOOK_DOT; },
      verbs: verbs,
    });
    // a person: a posted teller, a branch's own clerk, the loan officer
    TELLER_ASKS.forEach(function (a) {
      const o1 = optOf(a, { id: "teller-" + a.id, canShow: function (p) { return isTellerPed(p) && calm(p) && a.show(); }, onSelect: function (p) { a.run(p); } });
      o1.counter = true; I.register("ped:civ", o1);
      I.register("ped:vendor", optOf(a, { id: "bankclerk-" + a.id, canShow: function (v) { return isBankClerk(v) && !isTellerPed(v) && calm(v) && a.show(); }, onSelect: function (v) { a.run(v); } }));
    });
    LOAN_ASKS.forEach(function (a) {
      const o = optOf(a, { id: "banker-" + a.id, canShow: function (p) { return isOfficerPed(p) && calm(p) && a.show(); }, onSelect: function (p) { LOAN.at = p; a.run(p); } });
      o.counter = true; I.register("ped:civ", o);
    });
  }

  function isBankHostDown(lot, b, grp) {
    const bb = b || (lot && lot.building) || null;
    const g0 = (bb && bb.group) || grp || null;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, bb)) return true;
      if (rb && rb !== bb && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (bb && (bb._tornDown || bb.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  function matchLotHost(tgtLot, lot, b, realB) {
    if (!tgtLot) return false;
    if (lot && tgtLot === lot) return true;
    const tb = tgtLot.building;
    const same = function (b1, b2) {
      if (!b1 || !b2) return false;
      if (b1 === b2) return true;
      return Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05;
    };
    if (tb && ((b && same(tb, b)) || (realB && same(tb, realB)))) return true;
    const refB = realB || b || (lot && lot.building);
    if (refB && tgtLot.cx != null && tgtLot.cz != null) {
      const ox = refB.ox != null ? refB.ox : (lot ? lot.cx : null);
      const oz = refB.oz != null ? refB.oz : (lot ? lot.cz : null);
      if (ox != null && oz != null && Math.abs(tgtLot.cx - ox) <= (refB.w || 16) * 0.5 + 2 && Math.abs(tgtLot.cz - oz) <= (refB.d || 16) * 0.5 + 2) return true;
    }
    return false;
  }
  function dropBankLobby() {
    if (S.group) {
      if (S.group.parent) S.group.parent.remove(S.group);
      S.group.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) { try { o.geometry.dispose(); } catch (e) {} } });
    }
    if (S.cols && S.cols.length && CBZ.colliders) {
      const set = new Set(S.cols);
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(set);
      else {
        const C = CBZ.colliders; let w = 0;
        for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
        C.length = w;
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
      S.cols.length = 0;
    }
    S.built = false; S.group = null; S.stations = []; S.near = false; S.lot = null; S.bk = null;
    S.officer = null; S.officerPost = null; S.clientSeat = null; S.deskSeat = null; S._atmBox = null;
  }

  // ---- find the bank lot + build once (self-healing, gunstore pattern) -------
  function ensure() {
    const arena = CBZ.city && CBZ.city.arena;
    if (S.built) {
      if (S.arena === arena && !isBankHostDown(S.lot, S.lot && S.lot.building, S.group)) return true;
      // arena rebuilt (new run) or building down — the old group died with the old root
      dropBankLobby();
      if (S.arena === arena) return false;
    }
    if (!arena) return false;
    if (S.noLotArena === arena) return false;
    let lot = arena.bankLot || null;
    if (!(lot && lot.building && (lot.building.shop && lot.building.shop.kind === "bank"))) {
      lot = null;
      const lots = arena.lots || [];
      for (let i = 0; i < lots.length; i++) {
        const L = lots[i];
        if (L && L.building && L.building.shop && L.building.shop.kind === "bank") { lot = L; break; }
      }
      if (!lot && lots.length) { S.noLotArena = arena; return false; }
    }
    if (!lot || isBankHostDown(lot, lot.building)) return false;
    // derive the walkable bounds the prompts gate on (no buildings.js anchor).
    const w = num(lot.building.w, 10), d = num(lot.building.d, 10), WT = 0.4;
    S.lot = lot;
    S.bk = { name: lot.building.name || "Meridian Trust",
             bounds: { minX: lot.cx - w / 2 + WT, maxX: lot.cx + w / 2 - WT, minZ: lot.cz - d / 2 + WT, maxZ: lot.cz + d / 2 - WT } };
    S.arena = arena;
    buildDisplays();
    S.built = true;
    return true;
  }

  // ---- per-frame: vis-gate the fixtures, keep the paper honest ------------------
  CBZ.onThird(38.4, function (dt) {
    if (!g || !econOn()) { if (S.group && S.group.visible) S.group.visible = false; S.near = false; if (paperUp()) paperDown(); return; }
    wireFixtures();
    const P = CBZ.player;
    // the bank's paper goes back across the desk when you walk off with the deal undone
    if (paperUp() && P) {
      const at = LOAN.at || S.at, b = bodyOf(at);
      const ax = b ? b.pos.x : at ? at.x : null, az = b ? b.pos.z : at ? at.z : null;
      if (PAPER.kind !== "slip" && (ax == null || Math.hypot(P.pos.x - ax, P.pos.z - az) > 5 || P.dead || P.driving || (b && !calm(b)))) paperDown();
    }
    // (the islands' branches are city/islandmoney.js's: CBZ.bankStations)
    if (!(CBZ.cityArenaLive ? CBZ.cityArenaLive() : (g.mode === "city"))) {
      if (S.group && S.group.visible) S.group.visible = false; S.near = false;
      return;
    }
    if (!ensure()) return;
    if (isBankHostDown(S.lot, S.lot && S.lot.building)) { dropBankLobby(); if (paperUp()) paperDown(); return; }
    const dx = P.pos.x - S.cx, dz = P.pos.z - S.cz;
    const near = (dx * dx + dz * dz) < VIS_R * VIS_R;
    if (S.group && S.group.visible !== near) S.group.visible = near;
    S.near = near;
    S.officer = S.officerPost && S.officerPost.ped && !S.officerPost.ped.dead ? S.officerPost.ped : null;
  });

  /* ==========================================================================
     BANK_VAULT_V1 — THE VAULT IS A ROOM.   [CBZ.cityVaultRoom]

     OWNER (2026-08-02, verbatim): "banks need an overhaul so they have real
     tellers with some amount and then real vaults in the back with massive
     amounts that you can bomb your way into, THAT OPEN AS ROOMS just like
     elevators and planes — all these small rooms coded. these real full vaults
     should be in casinos too… ONLY NPCS OR PHYSICAL BOMBS CAN OPEN THEM… this
     is interaction/animation options and physical assets, not choreographed
     mini-missions. gta is fake, you do the mini missions that are
     choreographed — this is real."

     WHAT WAS THERE. Three boxes and a comment that called itself set dressing,
     plus heists.js's `drillTime: 9` — a progress bar you stood next to. Nine
     seconds of holding still, a number goes up, cash appears in your wallet.
     That is precisely the choreography the owner is describing.

     WHAT IT IS NOW, and every clause is a physical thing:
       • A REAL ROOM. A partition wall is cut across the back of the banking
         hall with ONE opening, the way city/interior_programs.js's divider()
         already cuts a floorplate, and the space behind it is a strongroom you
         can stand inside — shelving up the walls, banded bricks on the boards,
         a caged trolley, a strip light. You walk into it.
       • A DOOR THAT MOVES. A 0.42 m steel leaf on a hinge column, a boss, a
         spoked handwheel, six radial bolt lugs that withdraw as it swings. It
         has a COLLIDER while it is shut, and losing that collider is what
         "open" physically means. The swing is the elevators.js/aircraft_doors
         grammar the owner named: a phased arc, not a visibility toggle.
       • TWO WAYS IN, AND THEY ARE THE OWNER'S TWO. (1) PHYSICAL BOMBS: the
         door carries an armour pool and city/armored.js's crack pattern is
         copied exactly — we wrap CBZ.cityExplosion and feed real blast energy
         from an RPG, a grenade or a stack of C4 into it. Small arms do
         nothing; there is no lockpick, no minigame, no hold-to-drill.
         (2) AN NPC: a bank officer with his hands up at the door opens it,
         because that is how a vault is actually opened in a robbery. The
         PLAYER'S own claim goes through the ONE lock (CBZ.cityLock) and its
         `verb: "vault"` — which loyalty.js's apex rung has GRANTED since it
         shipped and which, until this line, nothing in the game consumed. A
         granted verb with no door was a stat fiction; this is its door.
       • MONEY YOU CARRY. Breaching does not pay you. It moves the branch's
         real CBZ.cityTill balance out of the ledger and onto the floor of the
         room as DUFFELS (city/inventory.js's CBZ.cashBags). You pick them up
         one at a time, you cannot sprint or aim while you hold one, and you
         walk them out yourself. Nothing auto-banks.

     THREE GRADES OF ROOM, and the grade comes from the MONEY, not from taste:
     shops.js's `cityTill.vaultTier(lot)` answers "branch | reserve | count"
     and this file reads it for the room size, the door's armour and the number
     of bags — so the city's cash centre is visibly the hardest door in the
     world BECAUSE it is the one holding tens of millions. Asymmetric polish,
     spent where doctrine LAW 1 says to spend it.

     DETERMINISM: every dimension and every shelf comes from the lot's own
     geometry and CBZ.hash01. No Math.random in this build path.
     ========================================================================= */
  if (CBZ.CONFIG.BANK_VAULT_V1 == null) CBZ.CONFIG.BANK_VAULT_V1 = true;
  if (CBZ.CONFIG.BANK_TELLERS_V1 == null) CBZ.CONFIG.BANK_TELLERS_V1 = true;

  const VAULTS = [];
  const VTALLY = { built: 0, breached: 0, blasted: 0, insider: 0, keyed: 0, bags: 0, bagged: 0, refused: 0 };
  // armour pools, in the same units city/armored.js feeds its hull: one C4
  // charge (power 1.4) couples ~308, an RPG ~1.4, a grenade ~1.0. So a branch
  // strongroom is three charges, a casino count room four, and the city's cash
  // centre is a six-charge siege you cannot carry in one trip (explosives.js
  // tracks five planted at a time). The number IS the difficulty.
  const VHP = { branch: 820, count: 1120, reserve: 1900 };
  const VBLAST_TO_DOOR = 220;      // per unit of blast power, armored.js's rate
  const VBLAST_RANGE = 7.5;        // a charge further than this is not on the door

  let VM = null;
  function vmats() {
    if (VM) return VM;
    VM = {
      steel: CBZ.cmat(0x5d6672),        // door leaf / frame
      steelD: CBZ.cmat(0x3c434d),       // shadowed steel
      steelL: CBZ.cmat(0x8b97a6),       // machined highlight
      brass: CBZ.cmat(0xcaa64a),        // wheel, plate
      wall: CBZ.cmat(0x4a5058),         // strongroom concrete
      shelf: CBZ.cmat(0x6d7681),        // steel shelving
      lite: CBZ.cmat(0xdfe9ff, { emissive: 0xbcd0ff, ei: 0.85 }),
    };
    return VM;
  }
  function vbox(parent, w, h, d, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(CBZ.boxGeom(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false; m.receiveShadow = false;
    parent.add(m);
    return m;
  }
  function vcyl(parent, rt, rb, h, seg, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 16), mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m);
    return m;
  }
  /* THE DOOR ASSEMBLY, in a local frame where +Z is OUT of the vault (toward
     the room you stand in) and +X runs across the opening. It is built once
     into a pivot group whose origin is the HINGE EDGE, so opening is one
     rotation.y and the leaf sweeps out into the hall exactly like a real one.

     WHY A SLAB AND NOT A DISC. A circular leaf is the icon, but a circular
     leaf needs a circular hole cut in a rectangular partition, and this repo
     draws with boxes — the corners would show daylight into the strongroom. So
     the leaf FILLS the rectangular opening (which is what actually keeps the
     room dark and the collider honest) and carries the round boss, the
     handwheel and the radial boltwork on its face. Every cue that says VAULT
     is on the part you look at; the part that has to seal, seals. */
  function buildDoor(v) {
    const M2 = vmats();
    const pivot = new THREE.Group();
    const DW = v.dw, DH = v.dh, T = v.tier === "reserve" ? 0.52 : 0.40;
    // WHICH EDGE IT HANGS FROM is a per-lot fact, and it is authored by MOVING
    // THE LEAF, never by a negative scale: `scale.x = -1` mirrors the group,
    // which flips every child's face winding and lights the door inside-out
    // under r128's default single-sided materials.
    const S2 = v.hingeSign;                    // +1 hangs left, -1 hangs right
    const leaf = new THREE.Group();
    leaf.position.set(S2 * DW / 2, 0, 0);
    pivot.add(leaf);
    /* A NARROW VAULT'S DOOR: a dark steel leaf (its own mesh, it glows when it
       is cut) stepped on all four edges like a bank door, a bright frame of
       countersunk screws round a recessed panel, two dials, a pressure handle,
       a spoked wheel and a pull; its bolts stand out of the closing edges and
       the wheel draws them back (city/boltwork.js), and inside is the boltwork
       behind its plate. */
    const doorMat = (CBZ.mat ? CBZ.mat(0x323a45) : M2.steelD), KIT = CBZ.storeFixtureKit;
    const LITE = 0x9aa5b3, MID = 0x5d6672, DRK = 0x30363f, BRASS = 0xcaa64a, CY = DH * 0.52, Zf = T / 2;
    vbox(leaf, DW - 0.04, DH - 0.04, T - 0.12, doorMat, 0, DH / 2, 0.02);
    const k = KIT.create().frame(0, 0, 0, 0);
    k.pill(0, DH / 2, Zf - 0.02, DW + 0.03, DH + 0.02, 0.07, MID, "metal", 0, 3, 0.04, 0, 0, 0.012);
    k.pill(0, DH / 2, -Zf + 0.05, DW - 0.12, DH - 0.14, 0.05, LITE, "metal", 0, 3, 0.03);
    k.pill(0, DH / 2, -Zf + 0.02, DW - 0.24, DH - 0.26, 0.05, MID, "metal", 0, 3, 0.03);
    k.pill(0, DH / 2, Zf + 0.018, DW - 0.26, DH - 0.28, 0.012, DRK, "gloss", 0, 3, 0.06);
    for (const e of [-1, 1]) {
      k.box(e * (DW / 2 - 0.12), DH / 2, Zf + 0.022, 0.03, DH - 0.24, 0.016, LITE, "metal"); k.box(0, DH / 2 + e * (DH / 2 - 0.13), Zf + 0.022, DW - 0.24, 0.03, 0.016, LITE, "metal");
      for (let i = 0; i < 7; i++) { const y = 0.16 + i * (DH - 0.32) / 6; k.cyl(e * (DW / 2 - 0.05), y, Zf + 0.02, 0.022, 0.022, 0.014, LITE, "metal", Math.PI / 2, 0, 0, 12); k.box(e * (DW / 2 - 0.05), y, Zf + 0.0275, 0.026, 0.005, 0.002, DRK, "solid", 0, 0, i * 0.7); }
      const dx = e * DW * 0.2, dy = CY + DH * 0.2;                                          // two dials: this one, and on the free side the one that is worked
      if (e === S2) continue;
      k.lathe(dx, dy, Zf + 0.02, [[0.1, 0], [0.1, 0.014], [0.088, 0.024], [0.076, 0.026], [0.07, 0.055], [0.05, 0.062], [0, 0.062]], DRK, "gloss", 28, Math.PI / 2); k.torus(dx, dy, Zf + 0.043, 0.094, 0.004, LITE, "metal", 0, 0, 0, null, 28);
      for (let i = 0; i < 20; i++) { const a = i * Math.PI / 10; k.box(dx + Math.sin(a) * 0.082, dy + Math.cos(a) * 0.082, Zf + 0.0455, 0.003, i % 5 ? 0.008 : 0.014, 0.002, 0xe9edf2, "solid", 0, 0, -a); }
      k.box(dx, dy + 0.108, Zf + 0.03, 0.008, 0.02, 0.012, 0xc22f24, "gloss"); k.cyl(dx, dy, Zf + 0.09, 0.024, 0.026, 0.02, LITE, "metal", Math.PI / 2, 0, 0, 16);
    }
    k.lathe(0, CY, Zf + 0.015, [[0.23, 0], [0.23, 0.02], [0.2, 0.035], [0.13, 0.04], [0.11, 0.09], [0.06, 0.1], [0.045, 0.2], [0, 0.2]], MID, "metal", 32, Math.PI / 2);
    k.box(0, CY - DH * 0.2, Zf + 0.03, 0.34, 0.08, 0.03, MID, "metal"); for (const e of [-1, 1]) k.box(e * 0.13, CY - DH * 0.2, Zf + 0.065, 0.03, 0.045, 0.07, LITE, "metal"); k.cyl(0, CY - DH * 0.2, Zf + 0.1, 0.017, 0.017, 0.36, BRASS, "metal", 0, 0, Math.PI / 2, 12);
    k.pill(0, DH * 0.17, Zf + 0.026, 0.3, 0.09, 0.008, BRASS, "metal", 0, 2, 0.012); k.box(0, DH * 0.17 + 0.012, Zf + 0.031, 0.2, 0.012, 0.002, DRK); k.box(0, DH * 0.17 - 0.014, Zf + 0.031, 0.14, 0.008, 0.002, DRK);
    // the inside: the boltwork's cage, its throw bars and the release
    k.pill(0, CY, -Zf - 0.012, DW * 0.42, DH * 0.42, 0.03, LITE, "metal", 0, 3, 0.03); for (const e of [-1, 1]) for (const q of [-1, 0, 1]) k.cyl(e * DW * 0.3, CY + q * DH * 0.15, -Zf - 0.02, 0.02, 0.02, DW * 0.24, BRASS, "metal", 0, 0, Math.PI / 2, 10);
    k.torus(0, CY, -Zf - 0.09, 0.12, 0.013, BRASS, "metal", 0, 0, 0, null, 24); k.cyl(0, CY, -Zf - 0.05, 0.02, 0.026, 0.09, LITE, "metal", Math.PI / 2, 0, 0, 12); k.cyl(0, CY, -Zf - 0.09, 0.009, 0.009, 0.24, BRASS, "metal", 0, 0, 0, 8); k.cyl(0, CY, -Zf - 0.09, 0.009, 0.009, 0.24, BRASS, "metal", 0, 0, Math.PI / 2, 8);
    v.leaf = leaf; v.pivot = pivot; v.doorMat = doorMat;
    const lugs = [], wr = 0.21;
    for (let i = 0; i < 6; i++) { const e = i % 2 ? 1 : -1; lugs.push({ x: e * (DW / 2 - 0.05), y: DH * (0.2 + 0.3 * (i >> 1)), z: -0.03, a: e > 0 ? 0 : Math.PI, len: 0.24, rad: 0.045, go: 0.14 }); }
    CBZ.boltwork.fit(v, leaf, k, { cx: 0, cy: CY, face: Zf + 0.024, wheel: { z: Zf + 0.23, r: wr }, lugs: lugs, rods: [0, Math.PI].map(function (a) { return { a: a, r0: 0.24, r1: DW / 2 - 0.15 }; }),
      dial: { x: S2 * DW * 0.2, y: CY + DH * 0.2, z: Zf + 0.045, r: 0.075 }, bar: { x: S2 * (DW / 2 - 0.13), y: CY, z: Zf + 0.17, h: 0.44 } });
    k.build(leaf);
    const wheel = new THREE.Group(), kw = KIT.create().frame(0, 0, 0, 0);
    wheel.position.set(0, CY, Zf + 0.23);
    kw.torus(0, 0, 0, wr, 0.017, BRASS, "metal", 0, 0, 0, null, 36); kw.lathe(0, 0, -0.035, [[0.05, 0], [0.056, 0.02], [0.05, 0.055], [0.03, 0.07], [0, 0.072]], BRASS, "metal", 20, Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; kw.cyl(Math.cos(a) * wr * 0.55, Math.sin(a) * wr * 0.55, 0, 0.011, 0.014, wr * 0.95, BRASS, "metal", 0, 0, a - Math.PI / 2, 10); kw.cyl(Math.cos(a) * (wr + 0.05), Math.sin(a) * (wr + 0.05), 0, 0.017, 0.012, 0.08, BRASS, "metal", 0, 0, a - Math.PI / 2, 10); }
    kw.build(wheel); leaf.add(wheel);
    // the hinge: three knuckles on a pin, a strap from each onto the leaf
    const kh = KIT.create().frame(0, 0, 0, 0);
    kh.cyl(0, DH / 2, 0.06, 0.05, 0.05, DH * 0.92, DRK, "metal", 0, 0, 0, 14);
    for (let i = 0; i < 3; i++) { const y = DH * (0.16 + i * 0.34); kh.cyl(0, y, 0.06, 0.1, 0.1, 0.3, MID, "metal", 0, 0, 0, 20); for (const q of [-1, 1]) kh.cyl(0, y + q * 0.16, 0.06, 0.085, 0.1, 0.03, LITE, "metal", 0, 0, 0, 20); kh.box(S2 * 0.17, y, Zf + 0.02, 0.3, 0.16, 0.04, MID, "metal"); for (const q of [0.1, 0.25]) kh.cyl(S2 * q, y, Zf + 0.045, 0.02, 0.02, 0.014, LITE, "metal", Math.PI / 2, 0, 0, 6); }
    kh.build(pivot);
    v.wheel = wheel;
    return pivot;
  }

  /* THE ROUND DOOR (layout sweep, 2026-12). The slab above was a rectangle
     with a ring and a wheel on it: a picture of a vault door on a steel
     plank. A door wide enough (2 m and up) is now the real assembly:

       a steel surround plate with a ROUND opening cut through it (an
         extruded shape, so the hole is a hole), which is static;
       a round leaf that shuts against its face, with a stepped plug that
         enters the opening, radial bolts round the plug that draw back as it
         swings, a rim ring, a recessed centre, the boss, a spoked wheel, two
         combination dials and a pressure handle;
       a crane hinge: the barrel column and two arms out to the leaf;
       a bridge plate over the sill.

     The leaf still seals a rectangular hole in the partition (the surround
     plate does that now), the shut collider is the same box, and the fields
     the swing, the heat glow and the heist read (leaf, wheel, lugs, pivot,
     doorMat) are the same. A narrow door keeps the slab. */
  function roundDoorR(v) { return v.dw >= 2.0 ? Math.min(v.dw, v.dh) / 2 - 0.1 : 0; }
  function* buildRoundDoor(v) {
    const M2 = vmats(), KIT = CBZ.storeFixtureKit;
    const DW = v.dw, R = roundDoorR(v), CY = R + 0.08, S2 = v.hingeSign;
    const pivot = new THREE.Group();
    const leaf = new THREE.Group();
    leaf.position.set(S2 * DW / 2, 0, 0);
    pivot.add(leaf);
    const doorMat = (CBZ.mat ? CBZ.mat(0x323a45) : M2.steelD);
    // the leaf: a disc 22 cm thick shut against the plate's face
    vcyl(leaf, R + 0.07, R + 0.07, 0.22, 40, doorMat, 0, CY, 0.25, Math.PI / 2, 0, 0);
    const k = KIT.create().frame(0, 0, 0, 0);
    const LITE = 0x9aa5b3, MID = 0x5d6672, DRK = 0x30363f, BRASS = 0xcaa64a;
    // the plug that enters the opening, in two steps
    k.cyl(0, CY, 0.08, R - 0.015, R - 0.015, 0.12, LITE, "metal", Math.PI / 2, 0, 0, 40);
    k.cyl(0, CY, -0.04, R - 0.07, R - 0.07, 0.12, MID, "metal", Math.PI / 2, 0, 0, 40);
    k.cyl(0, CY, -0.105, R - 0.16, R - 0.16, 0.012, DRK, "solid", Math.PI / 2, 0, 0, 32);
    // the inside face: the boltwork's cover plate, the throw bars out to the
    // rim, the inner release wheel
    k.cyl(0, CY, -0.118, R * 0.5, R * 0.5, 0.016, MID, "metal", Math.PI / 2, 0, 0, 28);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + Math.PI / 6, rr = R * 0.67;
      k.box(Math.cos(a) * rr, CY + Math.sin(a) * rr, -0.118, R * 0.36, 0.05, 0.016, LITE, "metal", 0, 0, a);
    }
    k.torus(0, CY, -0.19, 0.17, 0.018, BRASS, "metal", 0, 0, 0, null, 20);
    for (let i = 0; i < 2; i++) k.cyl(0, CY, -0.19, 0.012, 0.012, 0.34, BRASS, "metal", 0, 0, i * Math.PI / 2, 6);
    k.cyl(0, CY, -0.155, 0.035, 0.035, 0.07, LITE, "metal", Math.PI / 2, 0, 0, 10);
    // the face: a bright rim, a recessed centre, the boss in three steps
    k.torus(0, CY, 0.36, R + 0.015, 0.05, LITE, "metal", 0, 0, 0, null, 44);
    k.cyl(0, CY, 0.37, R * 0.84, R * 0.84, 0.02, MID, "metal", Math.PI / 2, 0, 0, 40);
    k.torus(0, CY, 0.38, R * 0.84, 0.022, LITE, "metal", 0, 0, 0, null, 40);
    const bossR = R * 0.4;
    k.cyl(0, CY, 0.42, bossR, bossR * 1.08, 0.1, LITE, "metal", Math.PI / 2, 0, 0, 28);
    k.cyl(0, CY, 0.49, bossR * 0.74, bossR * 0.8, 0.06, MID, "metal", Math.PI / 2, 0, 0, 28);
    k.cyl(0, CY, 0.54, bossR * 0.3, bossR * 0.3, 0.14, DRK, "metal", Math.PI / 2, 0, 0, 14);   // the spindle
    // rivets round the recess
    for (let i = 0; i < 16; i++) {
      const a = (i + 0.5) * Math.PI / 8;
      k.cyl(Math.cos(a) * R * 0.93, CY + Math.sin(a) * R * 0.93, 0.375, 0.03, 0.03, 0.03, LITE, "metal", Math.PI / 2, 0, 0, 8);
    }
    // a combination dial above the wheel (a second lock on the hinge side), a pressure handle below it
    {
      const dx = -S2 * R * 0.42, dy = CY + R * 0.5;
      k.cyl(dx, dy, 0.395, 0.1, 0.1, 0.03, DRK, "metal", Math.PI / 2, 0, 0, 20);
      k.cyl(dx, dy, 0.42, 0.075, 0.085, 0.03, LITE, "metal", Math.PI / 2, 0, 0, 20);
      k.box(dx, dy, 0.437, 0.012, 0.036, 0.004, 0x101216, "solid");
    }
    k.box(0, CY - R * 0.58, 0.4, 0.42, 0.07, 0.04, DRK, "metal");
    for (const sx of [-1, 1]) k.box(sx * 0.17, CY - R * 0.58, 0.44, 0.04, 0.05, 0.08, LITE, "metal");
    k.cyl(0, CY - R * 0.58, 0.49, 0.022, 0.022, 0.44, BRASS, "metal", 0, 0, Math.PI / 2, 10);
    k.box(0, CY - R * 0.8, 0.385, 0.3, 0.07, 0.012, BRASS, "metal");                    // the maker's plate
    // the bolts round the plug and the rods that draw them across the face, the
    // dial that is worked, and the pull on the free side (city/boltwork.js)
    const lugs = [], rods = [], wr = bossR * 1.05;
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) * Math.PI / 6; lugs.push({ x: Math.cos(a) * (R - 0.03), y: CY + Math.sin(a) * (R - 0.03), z: 0.07, a: a }); }
    for (const deg of [0, 27, -27, 90, 180, -62, -118]) { const a = deg * Math.PI / 180, q = S2 > 0 ? a : Math.PI - a; rods.push({ a: q, r0: bossR * 0.95, r1: R * 0.9 }); }
    v.leaf = leaf; v.pivot = pivot; v.doorMat = doorMat;
    CBZ.boltwork.fit(v, leaf, k, { cx: 0, cy: CY, face: 0.38, wheel: { z: 0.62, r: wr }, lugs: lugs, rods: rods,
      dial: { x: S2 * R * 0.42, y: CY + R * 0.5, z: 0.41, r: 0.085 }, bar: { x: S2 * R * 0.70, y: CY - 0.03, z: 0.50, h: 0.50 } });
    yield* k.buildSteps(leaf);
    // THE WHEEL: a rim, six spokes with grips, a hub. It turns as the door opens.
    const wheel = new THREE.Group();
    wheel.position.set(0, CY, 0.62);
    const kw = KIT.create().frame(0, 0, 0, 0);
    kw.torus(0, 0, 0, wr, 0.03, BRASS, "metal", 0, 0, 0, null, 30);
    for (let i = 0; i < 3; i++) kw.cyl(0, 0, 0, 0.02, 0.02, wr * 2, BRASS, "metal", 0, 0, i * Math.PI / 3, 8);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 2; kw.cyl(Math.cos(a) * (wr + 0.07), Math.sin(a) * (wr + 0.07), 0, 0.026, 0.02, 0.1, BRASS, "metal", 0, 0, a - Math.PI / 2, 8); }
    kw.cyl(0, 0, 0, 0.075, 0.085, 0.07, BRASS, "metal", Math.PI / 2, 0, 0, 14);
    kw.cyl(0, 0, 0.045, 0.04, 0.04, 0.03, LITE, "metal", Math.PI / 2, 0, 0, 10);
    yield* kw.buildSteps(wheel);
    leaf.add(wheel);
    // THE CRANE HINGE: the barrel column on the jamb, two arms to the leaf
    const kh = KIT.create().frame(0, 0, 0, 0);
    kh.box(0, CY, 0.34, 0.22, 2 * R * 0.78, 0.22, DRK, "metal");
    for (let i = 0; i < 3; i++) kh.cyl(0, CY + (i - 1) * R * 0.6, 0.34, 0.15, 0.15, 0.3, MID, "metal", 0, 0, 0, 14);
    for (const sy of [-1, 1]) {
      const len = DW / 2 - R * 0.35;
      kh.box(S2 * len / 2, CY + sy * R * 0.34, 0.42, len, 0.16, 0.1, MID, "metal");
      kh.box(S2 * (len - 0.07), CY + sy * R * 0.34, 0.42, 0.2, 0.24, 0.13, LITE, "metal");
      for (const q of [-1, 1]) kh.cyl(S2 * (len - 0.07), CY + sy * R * 0.34 + q * 0.07, 0.49, 0.022, 0.022, 0.02, DRK, "metal", Math.PI / 2, 0, 0, 8);
    }
    yield* kh.buildSteps(pivot);
    v.wheel = wheel;
    return pivot;
  }
  // the surround plate with the round hole, its rim, and the bridge over the sill
  function buildRoundPlate(v, grp) {
    const M2 = vmats();
    const DW = v.dw, HH = v.dh + 0.34, R = roundDoorR(v), CY = R + 0.08;
    const sh = new THREE.Shape();
    sh.moveTo(-DW / 2 - 0.06, 0); sh.lineTo(DW / 2 + 0.06, 0); sh.lineTo(DW / 2 + 0.06, HH); sh.lineTo(-DW / 2 - 0.06, HH); sh.lineTo(-DW / 2 - 0.06, 0);
    const hole = new THREE.Path();
    hole.absarc(0, CY, R, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: false, curveSegments: 22 });
    geo.translate(0, 0, -0.13);
    const plate = new THREE.Mesh(geo, M2.steel);
    plate.castShadow = false; plate.receiveShadow = false;
    grp.add(plate);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.03, 0.045, 6, 44), M2.steelL);
    rim.position.set(0, CY, 0.13);
    grp.add(rim);
    vbox(grp, Math.min(1.3, R * 1.25), 0.05, 0.9, M2.steelL, 0, 0.085, 0.05);            // the bridge plate
    vbox(grp, Math.min(1.3, R * 1.25) - 0.1, 0.012, 0.8, M2.steelD, 0, 0.116, 0.05);
  }

  /* THE ARCHITRAVE — the static steel surround the leaf shuts against. Drawn
     in the same world group as the pivot so the whole doorway is one object to
     show/hide, and it is what makes the opening read as engineered rather than
     as a hole somebody left in a wall. */
  function buildFrame(v, grp) {
    const M2 = vmats();
    const DW = v.dw, DH = v.dh;
    const f = new THREE.Group();
    // A MASSIVE DOOR NEEDS A MASSIVE JAMB. 0.22 m of steel read as a white
    // stick beside a 2.4 m leaf; the surround is now a 0.40 m stepped pier
    // either side, which is what actually carries a tonne of hinged steel and
    // what makes the doorway read as engineered rather than cut.
    // The bright reveal is a CHAMFER ON the pier, not a rail in front of it:
    // at z = 0.36 against a 0.58-deep pier it stood 0.17 m proud and the whole
    // surround photographed as scaffolding round the door.
    for (const s of [-1, 1]) {
      vbox(f, 0.40, DH + 0.42, 0.58, M2.steel, s * (DW / 2 + 0.20), (DH + 0.42) / 2, 0);
      vbox(f, 0.16, DH + 0.414, 0.16, M2.steelL, s * (DW / 2 + 0.20), (DH + 0.414) / 2, 0.266);
      vbox(f, 0.44, 0.10, 0.62, M2.steelD, s * (DW / 2 + 0.20), DH + 0.36, 0);   // pier cap
    }
    vbox(f, DW + 0.99, 0.34, 0.572, M2.steel, 0, DH + 0.25, 0);           // (each lies back of what it passes behind: no two in one plane)
    vbox(f, DW + 0.98, 0.14, 0.16, M2.steelL, 0, DH + 0.25, 0.273);
    vbox(f, DW + 1.00, 0.08, 0.59, M2.steelL, 0, 0.04, 0);          // sill plate
    grp.add(f);
    return f;
  }

  /* THE ROOM — partition + strongroom fit-out, drawn through the building's own
     b.lbox so it batches with the shell and gets real colliders, exactly the
     way city/casino.js dresses a gaming floor. Local coordinates; world is
     (b.ox + lx, ly, b.oz + lz). */
  function buildRoom(v, b, floorY) {
    const M2 = vmats();
    const hsh = function (i, salt) { return CBZ.hash01 ? CBZ.hash01(v.lot.cx + i * 0.31, v.lot.cz - i * 0.17, salt) : ((i * 0.137) % 1); };
    const nx = v.inx, nz = v.inz;              // unit INTO the room (away from the hall)
    const tx = -nz, tz = nx;                   // across the opening
    // (the walls go to the storey's own ceiling: under a tall storey a 3 m
    // strongroom was a box you could see over)
    const WH = Math.max(3.0, (b.FH > 2.4 ? b.FH : 3.2) - 0.06 - floorY), WT2 = 0.30;   // partition height / thickness
    const half = v.rw / 2;
    // the things in the room that are built as things (fitRoom, below)
    const kitFit = !!(CBZ.bankKit && CBZ.storeFixtureKit);
    v.boxed = kitFit && v.kind === "bank";     // a bank's flanks are safe deposit boxes
    if (v.boxed && CBZ.cashBags && CBZ.CONFIG.CASH_BAGS_V1 !== false) v.trays = [];
    v.wallH = WH;
    const dw2 = v.dw / 2;
    // helper: local coords from (deep along +n from the partition plane, lateral)
    const P = function (deep, lat) {
      return { x: v.plx + nx * deep + tx * lat, z: v.plz + nz * deep + tz * lat };
    };
    const along = Math.abs(nx) > 0.5;          // partition spans Z when we face ±X
    const sizeAcross = function (across, thick) {
      return along ? { w: thick, d: across } : { w: across, d: thick };
    };
    // ---- THE PARTITION: two piers and a header, leaving ONE opening ---------
    // (2 cm back from the opening: the door's steel jamb is its reveal, and ending in
    // one plane with it the concrete and the steel fought for that face)
    const JAMB = 0.02, pier = half - dw2 - JAMB;
    if (pier > 0.25) {
      for (const s of [-1, 1]) {
        const p = P(0, s * (dw2 + JAMB + pier / 2));
        const sz = sizeAcross(pier, WT2);
        b.lbox(p.x, floorY + WH / 2, p.z, sz.w, WH, sz.d, 0x4a5058, { solid: true, los: true });
      }
    }
    // the header over the doorway (so the opening is a hole, not a gap to the roof)
    if (WH - v.dh - 0.34 > 0.2) {
      const p = P(0, 0);
      const sz = sizeAcross(v.dw + 0.7, WT2);
      b.lbox(p.x, floorY + (v.dh + 0.34 + WH) / 2, p.z, sz.w, WH - v.dh - 0.34, sz.d, 0x4a5058, { solid: true, los: true });
    }
    // ---- THE SIDE WALLS: from the partition back to the building's own wall --
    for (const s of [-1, 1]) {
      const p = P(v.rd / 2, s * half);
      const sz = sizeAcross(WT2, v.rd - 0.03);      // (its end behind the front wall's)
      b.lbox(p.x, floorY + WH / 2, p.z, sz.w, WH, sz.d, 0x4a5058, { solid: true, los: true });
    }
    /* ---- THE BACK WALL IS THE ROOM'S OWN. The strongroom used to borrow the
       building's outside wall for its back, windows and all: you could stand
       on the pavement behind the bank and look in at the shelves. A liner
       stands inside that wall now, full height, so the room has four walls of
       its own and no window. */
    {
      // (its back 2 cm off the outside wall: level with the floor slab's edge there,
      // the two showed through each other in the window over it)
      const p = P(v.rd - 0.11, 0);
      const sz = sizeAcross(v.rw + WT2, 0.18);
      b.lbox(p.x, floorY + WH / 2, p.z, sz.w, WH, sz.d, 0x4a5058, { solid: true, los: true });
    }
    /* ---- FIT-OUT: shelving up the back and both flanks, loaded with bricks --
       A strongroom that is empty when you finally get the door off is a
       punchline, so the racks carry visible money BEFORE you touch anything —
       that is what makes the door worth blowing rather than a marker worth
       walking to.

       THE UPRIGHTS ARE THE DIFFERENCE BETWEEN A RACK AND FOUR FLOATING PLANKS.
       The first pass drew one post per side for the whole unit and the boards
       read as levitating; real shelving stands on a post at every bay end, so
       the posts are drawn per BAY and the boards land on them. */
    const SHELF_Y = [0.44, 1.06, 1.68, 2.30];
    // THE MONEY ON THE BOARDS IS MONEY: city/itemassets.js's `cashbrick`
    // (27 strapped $10,000 stacks, each its own printed note on top, sheet
    // edges down its sides and a "$10,000" band; one shared note atlas)
    // seated ON the board, long
    // side into the shelf. It was a 22 x 12 x 26 cm solid green box with a
    // beige slab through it, sunk 7 mm into the board. The lbox call is kept
    // as the placement (it knows this room's frame and parent) and swapped for
    // the baked brick; with no registry the old green box stays as the degrade.
    const BRICK_H = 0.1134, SHELF_TOP = 0.0225;
    const cashBrick = function (x, yBase, z, ry, w, d) {
      const m = b.lbox(x, yBase + BRICK_H / 2, z, w, BRICK_H, d, 0x5f9c52, { cast: false });
      let real = null;
      if (m && m.parent && CBZ.itemAssetBaked) {
        try { real = CBZ.itemAssetBaked(null, null, null, { kind: "cashbrick" }); } catch (e) { real = null; }
      }
      if (!real) return;
      real.position.set(m.position.x, m.position.y - BRICK_H / 2, m.position.z);
      real.rotation.y = ry + (hsh(Math.round(x * 97 + z * 131), "vbrick") - 0.5) * 0.12;
      real.castShadow = false;
      // Pure static shelf decoration inside the bank vault: clear descriptive
      // userData so localinst/batch-interiors collapse all ~118 vault cashbricks
      // into 0 street draw calls and 1 indoor batched call.
      real.userData = {};
      m.parent.add(real); m.parent.remove(m);
    };
    const RY_BACK = Math.atan2(nx, nz), RY_FLANK = Math.atan2(tx, tz);
    const backD = v.rd - 0.55;
    const BAY = 1.15;                                 // one shelving bay
    let bricks = 0;
    const nBays = Math.max(2, Math.round((v.rw - 0.7) / BAY));
    // the back rack's posts, floor to top board
    for (let i = 0; i <= nBays; i++) {
      const lat = (i / nBays - 0.5) * (v.rw - 0.7);
      const up = P(backD, lat);
      const us = sizeAcross(0.075, 0.42);
      b.lbox(up.x, floorY + (SHELF_Y[SHELF_Y.length - 1] + 0.1) / 2, up.z, us.w, SHELF_Y[SHELF_Y.length - 1] + 0.1, us.d, 0x828c99, { cast: false });
    }
    // ...and the flank racks' posts
    if (!v.boxed) for (const s of [-1, 1]) {
      const nF = Math.max(1, Math.round((v.rd - 1.2) / BAY));
      for (let i = 0; i <= nF; i++) {
        const dd = v.rd / 2 + 0.1 + (i / nF - 0.5) * (v.rd - 1.3);
        const up = P(dd, s * (half - 0.32));
        const us = sizeAcross(0.40, 0.075);
        b.lbox(up.x, floorY + (SHELF_Y[SHELF_Y.length - 1] + 0.1) / 2, up.z, us.w, SHELF_Y[SHELF_Y.length - 1] + 0.1, us.d, 0x828c99, { cast: false });
      }
    }
    for (let si = 0; si < SHELF_Y.length; si++) {
      const sy = SHELF_Y[si];
      if (sy > WH - 0.4) break;
      // the back run
      const bp = P(backD, 0);
      const bsz = sizeAcross(v.rw - 0.7, 0.456);      // (the shelf's edge before its uprights)
      b.lbox(bp.x, floorY + sy, bp.z, bsz.w, 0.045, bsz.d, 0x6d7681, { cast: false });
      // bricks are BUNDLES, so they are small and there are lots of them —
      // three across a bay reads as money, one big block reads as a crate.
      const per = Math.max(3, Math.min(14, Math.round((v.rw - 0.9) / 0.30)));
      if (!v.trays) for (let i = 0; i < per; i++) {
        if (hsh(si * 11 + i, "vshelf") < 0.16) continue;       // a gap here and there
        const lat = (i / Math.max(1, per - 1) - 0.5) * (v.rw - 1.0);
        const q = P(backD, lat);
        const qs = sizeAcross(0.22, 0.26);
        const stack = hsh(si * 31 + i, "vstack") < 0.42 ? 2 : 1;
        for (let k = 0; k < stack; k++) {
          cashBrick(q.x, floorY + sy + SHELF_TOP + k * BRICK_H, q.z, RY_BACK, qs.w, qs.d);
          bricks++;
        }
      }
      // the flank runs
      if (!v.boxed) for (const s of [-1, 1]) {
        const fp = P(v.rd / 2 + 0.1, s * (half - 0.32));
        const fsz = sizeAcross(0.416, v.rd - 1.3);
        b.lbox(fp.x, floorY + sy, fp.z, fsz.w, 0.045, fsz.d, 0x6d7681, { cast: false });
        const fper = Math.max(2, Math.min(9, Math.round((v.rd - 1.4) / 0.32)));
        for (let i = 0; i < fper; i++) {
          if (hsh(si * 23 + i * 3 + (s > 0 ? 1 : 0), "vflank") < 0.24) continue;
          const dd = v.rd / 2 + 0.1 + (i / Math.max(1, fper - 1) - 0.5) * (v.rd - 1.5);
          const q = P(dd, s * (half - 0.32));
          const qs = sizeAcross(0.26, 0.22);
          cashBrick(q.x, floorY + sy + SHELF_TOP, q.z, RY_FLANK, qs.w, qs.d);
          bricks++;
        }
      }
    }
    v.bricks = bricks;
    // a caged trolley parked mid-floor (the thing the notes actually move on)
    const tLat = (hsh(3, "vtroll") - 0.5) * Math.max(0, v.rw - 2.4), tDeep = v.rd * 0.45;
    const tp = P(tDeep, tLat);
    v.cart = { deep: tDeep, lat: tLat };
    if (v.trays) {
      v.bays = nBays;
    } else if (kitFit) {
      // the cart itself is city/bank_fitout.js's (fitRoom draws it): a deck and
      // a shelf, both loaded here, long side across the room
      const DECK = 0.1875, SHELF = 0.6825;
      for (const lv of [DECK, SHELF]) for (let ly = 0; ly < (lv === DECK ? 3 : 2); ly++) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
        if (ly === (lv === DECK ? 2 : 1) && (i + j) % 3 === 0) continue;       // a part-loaded top layer
        const q = P(tDeep + (j - 0.5) * 0.25, tLat + (i - 1.5) * 0.21);
        cashBrick(q.x, floorY + lv + ly * BRICK_H, q.z, RY_BACK, 0.19, 0.15);
      }
    } else {
    const ts = sizeAcross(0.86, 0.60);
    b.lbox(tp.x, floorY + 0.36, tp.z, ts.w, 0.06, ts.d, 0x6d7681, { cast: false });
    // loaded with bricks, three layers, instead of one 62 cm green block; a
    // mesh cage round it (corner posts + top rails) so it reads as a trolley
    for (let ly = 0; ly < 3; ly++) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      if (ly === 2 && (i + j) % 3 === 0) continue;                 // a part-loaded top layer
      const q = P(tDeep + (j - 1) * 0.16, tLat + (i - 1.5) * 0.21);
      cashBrick(q.x, floorY + 0.39 + ly * BRICK_H, q.z, RY_BACK, 0.19, 0.15);
    }
    for (const cs of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const q = P(tDeep + cs[1] * 0.28, tLat + cs[0] * 0.41);
      b.lbox(q.x, floorY + 0.39 + 0.36, q.z, 0.025, 0.72, 0.025, 0x828c99, { cast: false });
    }
    for (const sd of [-1, 1]) {
      const q1 = P(tDeep + sd * 0.28, tLat), q2 = P(tDeep, tLat + sd * 0.41);
      const r1 = sizeAcross(0.84, 0.02), r2 = sizeAcross(0.02, 0.58);
      b.lbox(q1.x, floorY + 1.10, q1.z, r1.w, 0.025, r1.d, 0x828c99, { cast: false });
      b.lbox(q2.x, floorY + 1.10, q2.z, r2.w, 0.025, r2.d, 0x828c99, { cast: false });
    }
    // four castors under it — drawn in the WORLD axes the trolley's own top
    // was drawn in, so they cannot walk off it when the room faces ±X.
    for (let i = 0; i < 4; i++) {
      b.lbox(tp.x + (i % 2 ? 0.30 : -0.30), floorY + 0.18, tp.z + (i < 2 ? -0.20 : 0.20),
        0.06, 0.36, 0.06, 0x3c434d, { cast: false });
    }
    }
    // the strip light: the reason the room is not a black hole when you open
    // it. A HOUSING and a tube, not one glowing slab — a bare emissive plank on
    // a ceiling reads as a hole in the roof.
    const lp = P(v.rd * 0.55, 0);
    const lw = Math.min(1.5, Math.max(0.7, v.rw - 1.4));
    const lh = sizeAcross(lw, 0.20);
    const lt2 = sizeAcross(lw - 0.14, 0.10);
    b.lbox(lp.x, floorY + WH - 0.115, lp.z, lh.w, 0.10, lh.d, 0x9aa3ae, { cast: false });
    b.lbox(lp.x, floorY + WH - 0.19, lp.z, lt2.w, 0.05, lt2.d, 0xdfe9ff, { emissive: 0xbcd0ff, ei: 0.95, cast: false });
    v.roomTag = P(v.rd * 0.5, 0);
  }

  /* THE ROOM'S FIXTURES (city/bank_fitout.js's kit), drawn in the doorway
     group's own frame: +X across the opening, -Z into the room, y up from
     the room's floor. One merged set per finish. */
  function* fitRoom(v, grp) {
    const BK = CBZ.bankKit, KIT = CBZ.storeFixtureKit;
    if (!BK || !KIT || !v.cart) return;
    const k = KIT.create();
    // the cash cart, long side across the room
    k.frame(v.cart.lat, 0, -v.cart.deep, 0);
    BK.cashCart(k, 0.9, 0.6);
    if (v.trays) {
      const b = v.lot.building, span = (v.rw - 0.7) / v.bays;
      k.frame(0, 0, 0, 0);
      function tray(lat, deep, y, width, cart) {
        const lx = v.plx + v.inx * deep - v.inz * lat, lz = v.plz + v.inz * deep + v.inx * lat;
        const pos = b.frame ? b.frame.toWorld(lx, lz) : { x: v.x + lx - v.plx, z: v.z + lz - v.plz };
        const id = v.trays.length;
        v.trays.push({ v, id, lat, deep, y, x: pos.x, z: pos.z, ay: v.y + y + 0.06,
          ar: width / 2, cart, cols: Math.floor((width - 0.045) / 0.073) });
        BK.cashTray(k, lat, y, -deep, width, cart ? 0xc79238 : id % 2 ? 0x40768a : 0x952f32);
      }
      for (const row of (v.tier === "reserve" ? [1, 0, 2] : [1, 0])) {
        if (row !== 2) tray(v.cart.lat, v.cart.deep, row ? 0.6825 : 0.1875, 0.78, true);
        for (let i = 0; i < v.bays; i++) {
          tray((i + 0.5 - v.bays / 2) * span, v.rd - 0.55, 0.4625 + row * 0.62, Math.min(0.78, span - 0.16), false);
        }
      }
    }
    if (v.boxed) {
      // safe deposit boxes up both flanks, doors to the room
      const len = v.rd - 1.55, mid = (v.rd - 0.15) / 2, half = v.rw / 2 - 0.15;
      if (len > 1.2) for (const sd of [-1, 1]) {
        k.frame(sd * half, 0, -mid, sd > 0 ? -Math.PI / 2 : Math.PI / 2);
        const maxH = Math.min(2.3, (v.wallH || 3) - 0.5);
        BK.depositWall(k, len, maxH);
        // what is forced of it stands open in front of it (city/boxwork.js)
        const W = CBZ.boxWork && CBZ.boxWork.wall({ parent: grp, x: sd * half, z: -mid, yaw: sd > 0 ? -Math.PI / 2 : Math.PI / 2, len: len, maxH: maxH, id: v.id + sd, book: function () { const S = v.stock, B = S && (S.boxes || (S.boxes = {})); return B ? B[sd] || (B[sd] = {}) : {}; } });
        if (W) { W.vault = v; (v.walls = v.walls || []).push(W); }
      }
    }
    const g2 = new THREE.Group();
    g2.name = "vault-fit";
    yield* k.buildSteps(g2);
    if (CBZ.mergeStaticSubtree) CBZ.mergeStaticSubtree(g2, "vault-fit-merged");
    yield;
    grp.add(g2);
  }

  /* CBZ.cityVaultRoom(lot, spec) — THE ONE CALL. city/bank.js's own pass uses
     it for every branch and for the reserve; city/casino.js uses it for the
     count room behind the cage. A third caller (a jeweller's back room, an
     evidence locker) costs a spec object and nothing else.
       spec: { tier, kind, till:{src,point}, name, lat, guard } */
  /* WHICH WAY IS IN, for any lot with a building: the axis the door faces
     along, signed from the door point toward the building's centre. Falls back
     to the door normal read as INWARD (the city's doorPt convention, which
     buildDisplays below has always used) when the door sits on the centre. */
  CBZ.cityInwardOf = function (lot) {
    const b = lot.building;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    const door = b.door || { nx: 0, nz: 1 };
    const axisX = Math.abs(door.nx || 0) > Math.abs(door.nz || 0);
    let sgn = axisX ? Math.sign(door.nx || 1) : Math.sign(door.nz || 1);
    if (door.x != null && door.z != null) {
      const dd = axisX ? (ox - door.x) : (oz - door.z);
      if (Math.abs(dd) > 0.05) sgn = Math.sign(dd);
    }
    return { inx: axisX ? sgn : 0, inz: axisX ? 0 : sgn };
  };

  /* CAN THIS SHELL HOLD A STRONGROOM? The same numbers cityVaultRoom refuses
     on (a Gang City shell, door on a `w` or `d` face), so a town decides
     where its bank goes before it builds one that has no vault. */
  CBZ.cityVaultFits = function (w, d, wt, doorOnW, tier) {
    wt = wt != null ? wt : 0.4;
    const hx = w / 2 - wt, hz = d / 2 - wt;
    const ok = function (hDeep, hTan) {
      const rd = Math.min(tier === "reserve" ? 6.2 : 4.6, Math.max(2.9, hDeep * 0.55));
      const rw = Math.min(tier === "reserve" ? 8.4 : 6.4, Math.max(3.4, hTan * 0.86));
      return !(hDeep < rd + 2.6 || hTan < rw + 0.4);
    };
    if (doorOnW === true) return ok(hz, hx);
    if (doorOnW === false) return ok(hx, hz);
    return ok(hz, hx) || ok(hx, hz);
  };
  /* ==========================================================================
     THE BRANCH PLAN  [CBZ.bankPlan]   (layout sweep, 2026-12)

     WHAT WAS THERE. One hall the size of the building. The strongroom stood
     in the middle of the back wall with its door facing the street door and
     the shop glass, behind nothing but a waist-high counter; the tellers
     stood in the metre between the counter and the vault door; a second
     counter with a till and a clerk stood INSIDE the strongroom (the generic
     shop counter, 2.8 m off the back wall); and the strongroom's back wall
     was the building's own, windows included.

     WHAT IT IS NOW, front to back, in the door frame (d = metres in from the
     front wall's outside face, lat = metres across from the middle, u = lat
     turned so +u is the stair's side):

       the banking hall      the public's: queue, desks, seats, the machines
       the teller line       a wall across the building with one long glazed
                             opening over the counter (and the exchange
                             window); the staff door is at its far end
       the staff side        the tellers' strip and the back office, where
                             the lift and the way upstairs are
       the secure wall       solid, no window, no door facing the hall
       the vault lobby       the cash room: the strongroom's door opens into
                             it, and its own door is round the corner, on the
                             wall that faces the stair
       the strongroom        behind all of it, off the outside side walls
       the manager's office  the back corner beside the strongroom

     So from the street door, the shop glass and every window you see a wall,
     and a robbery has to go through the line, the staff side and the cash
     room door before it is looking at the vault.

     ONE FUNCTION SAYS WHERE EVERYTHING IS. buildings.js asks it where the
     counter and the clerk go, cityVaultRoom is handed its room, the dress
     pass draws its walls and posts its people, the lobby build stands its
     fixtures, city/cctv.js mounts its cameras and city/keepers.js walks its
     route, all from this record. It needs a shell deep and wide enough
     (about 18 x 19 m); a smaller bank keeps the short plan (counter in front
     of the strongroom) and returns null here.
     ========================================================================= */
  if (CBZ.CONFIG.BANK_PLAN_V2 == null) CBZ.CONFIG.BANK_PLAN_V2 = true;
  // the walk-in floor's top over the slab (city/fitout.js lays it 4 mm over the
  // eager covering): what a piece of furniture stands on. 6 cm, the shop
  // dresser's old figure, stood everything a finger's length in the air.
  function floorFinish() { return (CBZ.INTERIOR_FINISH != null ? CBZ.INTERIOR_FINISH : 0.008) + 0.004; }
  const PLAN_WT = 0.2;                       // a partition's thickness
  const PLAN_DOOR = 1.0;                     // a staff doorway's clear width
  function inwardOfShell(b) {
    const ld = b.localDoor;
    if (ld && ld.x != null && (Math.abs(ld.x) > 0.05 || Math.abs(ld.z) > 0.05)) {
      return Math.abs(ld.x) > Math.abs(ld.z) ? { inx: -Math.sign(ld.x), inz: 0 } : { inx: 0, inz: -Math.sign(ld.z) };
    }
    return CBZ.cityInwardOf({ building: b, cx: b.ox || 0, cz: b.oz || 0 });
  }
  // ---- shared building-local geometry helpers (lift / stair / keepClear) ----
  function pushKeepClear(b, r) {
    if (!b || !r) return;
    const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1);
    const z0 = Math.min(r.z0, r.z1), z1 = Math.max(r.z0, r.z1);
    if (!(x1 - x0 > 0.01 && z1 - z0 > 0.01)) return;
    const list = b.keepClear || (b.keepClear = []);
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (q && q.x0 != null && Math.abs(q.x0 - x0) < 0.02 && Math.abs(q.x1 - x1) < 0.02 &&
          Math.abs(q.z0 - z0) < 0.02 && Math.abs(q.z1 - z1) < 0.02) return;
    }
    list.push({ x0: x0, x1: x1, z0: z0, z1: z1, local: true });
  }
  function rectsOverlap(a, b, pad) {
    pad = pad || 0;
    return a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
  }
  function liftRectOf(b) {
    if (!b || b.frame) return null;
    const pk = (CBZ.cityLiftPeek && CBZ.cityLiftPeek(b)) || null;
    if (pk && pk.f) {
      const wt = b.wt != null ? b.wt : 0.4;
      const f = pk.f, V = pk.V || { half: 1.45, dep: 2.2 };
      const hl = (V.half || 1.45) + 0.15, dep = (V.dep || 2.2) + 0.85;
      const ax = f.px - f.nx * wt + f.tx * (pk.lat - hl), az = f.pz - f.nz * wt + f.tz * (pk.lat - hl);
      const cx = f.px - f.nx * (wt + dep) + f.tx * (pk.lat + hl), cz = f.pz - f.nz * (wt + dep) + f.tz * (pk.lat + hl);
      return { x0: Math.min(ax, cx), x1: Math.max(ax, cx), z0: Math.min(az, cz), z1: Math.max(az, cz) };
    }
    const sr = b.shaftRects || [];
    const spR = b.stairPlan && b.stairPlan.rect;
    for (let i = 0; i < sr.length; i++) if (sr[i] && sr[i] !== spR) return sr[i];
    return null;
  }
  function reservedRectsOf(b) {
    const out = [];
    if (!b || b.frame) return out;
    const sr = b.shaftRects || [];
    for (let i = 0; i < sr.length; i++) if (sr[i]) out.push(sr[i]);
    if (b.stairPlan) {
      if (b.stairPlan.rect && out.indexOf(b.stairPlan.rect) < 0) out.push(b.stairPlan.rect);
      if (b.stairPlan.mouth) out.push(b.stairPlan.mouth);
    }
    const lr = liftRectOf(b);
    if (lr && out.indexOf(lr) < 0) out.push(lr);
    return out;
  }
  function vaultHitsReserved(b, plx, plz, inx, inz, rd, rw, dw) {
    const res = reservedRectsOf(b);
    if (!res.length) return false;
    const tx = -inz, tz = inx;
    const mk = function (d0, d1, l0, l1) {
      const ax = plx + inx * d0 + tx * l0, az = plz + inz * d0 + tz * l0;
      const cx = plx + inx * d1 + tx * l1, cz = plz + inz * d1 + tz * l1;
      return { x0: Math.min(ax, cx), x1: Math.max(ax, cx), z0: Math.min(az, cz), z1: Math.max(az, cz) };
    };
    const room = mk(-0.18, rd + 0.1, -(rw / 2 + 0.18), rw / 2 + 0.18);
    const apron = mk(-1.15, 0.05, -((dw || 2.0) / 2 + 0.2), (dw || 2.0) / 2 + 0.2);
    for (let i = 0; i < res.length; i++) {
      if (rectsOverlap(room, res[i], 0.12) || rectsOverlap(apron, res[i], 0.08)) return true;
    }
    return false;
  }
  function clipIntervals(runs, cuts) {
    if (!cuts || !cuts.length) return runs;
    let out = runs.slice();
    for (let ci = 0; ci < cuts.length; ci++) {
      const c0 = cuts[ci][0], c1 = cuts[ci][1], next = [];
      for (let ri = 0; ri < out.length; ri++) {
        const a = out[ri][0], b2 = out[ri][1];
        if (c1 <= a || c0 >= b2) { next.push([a, b2]); continue; }
        if (c0 > a) next.push([a, c0]);
        if (c1 < b2) next.push([c1, b2]);
      }
      out = next;
    }
    return out;
  }

  CBZ.bankPlan = function (b) {
    if (!b || b.frame || CBZ.CONFIG.BANK_VAULT_V1 === false || CBZ.CONFIG.BANK_PLAN_V2 === false) return null;
    const w = +b.w, d = +b.d;
    if (!(w > 8) || !(d > 8)) return null;
    const wt = b.wt != null ? b.wt : 0.4;
    const IN = inwardOfShell(b), inx = IN.inx, inz = IN.inz, tx = -inz, tz = inx;
    const alongX = Math.abs(inx) > 0.5;
    const halfIn = (alongX ? w : d) / 2, halfTan = (alongX ? d : w) / 2;
    const D = 2 * halfIn, hT = halfTan - wt, hDeep = halfIn - wt;
    // the strongroom, by cityVaultRoom's own numbers
    const rd = Math.min(4.6, Math.max(2.9, hDeep * 0.55));
    const rw = Math.min(6.4, Math.max(3.4, hT * 0.86));
    if (hDeep < rd + 2.6 || hT < rw + 0.4) return null;
    const pD = D - wt - rd, avail = pD - wt;         // partition depth; front wall to partition
    const at = function (dd, lat) { return { x: inx * (dd - halfIn) + tx * lat, z: inz * (dd - halfIn) + tz * lat }; };
    const rect = function (d0, d1, l0, l1) {
      const p = at(d0, l0), q = at(d1, l1);
      return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z) };
    };
    const toFrame = function (r) {
      const p = [r.x0 * inx + r.z0 * inz + halfIn, r.x1 * inx + r.z1 * inz + halfIn];
      const q = [r.x0 * tx + r.z0 * tz, r.x1 * tx + r.z1 * tz];
      return { d0: Math.min(p[0], p[1]), d1: Math.max(p[0], p[1]), l0: Math.min(q[0], q[1]), l1: Math.max(q[0], q[1]) };
    };
    const stampKeeps = function (P, keeps) {
      P._keeps = keeps;
      for (let i = 0; i < keeps.length; i++) pushKeepClear(b, keeps[i]);
      return P;
    };
    const face = Math.atan2(-inx, -inz);
    // THE SHORT PLAN, for a shell too small for the rooms: the counter 1.9 m in
    // front of the strongroom and the clerk at the end of it. What it still
    // fixes: no shop counter and no clerk inside the strongroom.
    const short = function (sSide) {
      const latRoom = Math.max(0, hT - rw / 2 - 0.3);
      const vLat = Math.max(-latRoom, Math.min(latRoom, -sSide * 2.2));
      const cLen = Math.max(2.6, 2 * hT - 1.4);
      // stand the clerk on the strongroom's far side away from the stair core
      const vl = Math.max(-(hT - 0.7), Math.min(hT - 0.7, vLat - sSide * (rw / 2 + 1.1)));
      const vp = at(pD - 1.15, vl), cc = at(pD - 1.9, 0);
      const SPlan = { full: false, inx: inx, inz: inz, tx: tx, tz: tz, s: sSide, rd: rd, rw: rw, dw: 0, vLat: vLat, pD: pD, at: at, rect: rect, toFrame: toFrame,
        vendor: { x: vp.x, z: vp.z, face: face },
        counterBox: { ccx: cc.x, ccz: cc.z, cw: alongX ? 0.7 : cLen, cd: alongX ? cLen : 0.7 } };
      return stampKeeps(SPlan, [
        rect(pD - 0.4, D - wt, vLat - rw / 2 - 0.35, vLat + rw / 2 + 0.35), // strongroom + door swing
        rect(pD - 2.45, pD, -hT, hT),                                        // teller counter + 1.2 m staff band
      ]);
    };
    // depths: the lobby takes what the strongroom door needs to swing, the
    // staff side half of what is left over, the hall the rest
    const LOBBY = 3.3;
    const extra = avail - 8.8 - (LOBBY - 1.9);
    const staff = 1.4 + Math.min(3.8, extra * 0.5);
    const hall = avail - 0.7 - staff - PLAN_WT - LOBBY;
    const hall1 = wt + hall, cD = hall1 + 0.35, cB = hall1 + 0.7, w2 = cB + staff + PLAN_WT / 2;
    // across: the stair core is in one back corner; the strongroom keeps off it
    const sp = (b.stairPlan && b.stairPlan.rect) ? toFrame(b.stairPlan.rect) : null;
    const s = sp ? ((sp.l0 + sp.l1) / 2 >= 0 ? 1 : -1)
      : ((CBZ.hash01 ? CBZ.hash01(b.ox || 0, b.oz || 0, "vside") : 0.5) < 0.5 ? 1 : -1);
    // THE MIDDLE PLAN, for a shell with the width but not the depth for a
    // secure wall of its own (a town's main street bank): the strongroom in
    // the back corner away from the stair, the teller line a wall across the
    // building as on the full plan, and the strip behind it in two parts: the
    // tellers' side, and the cash room in front of the strongroom door, shut
    // off by a wall with the cash room's door in it. The line is solid in
    // front of the cash room, so nothing behind it faces the hall.
    const mid = function (sSide) {
      if (avail < 8.4 || hT < 8.0) return null;
      let cB = wt + (avail - 3.3);                   // the line's back face: 3.3 m of strip behind it
      if (sp) cB = Math.min(cB, sp.d0 - 1.4);        // and room to walk past the stair core
      const hall = cB - 0.7 - wt;
      if (hall < 4.4 || pD - cB < 3.2) return null;
      const mHall1 = wt + hall, mcD = mHall1 + 0.35;
      const m0 = -(hT - 0.3), m1 = m0 + rw;          // the strongroom, in u
      const mse = sp ? Math.min(Math.abs(sp.l0), Math.abs(sp.l1)) : hT;
      const sdU = hT - 0.6 - PLAN_DOOR / 2;          // the staff door: the stair-side end of the line
      const WIN = 1.9, uW0 = m1 + 1.6, uEnd = Math.min(sdU - PLAN_DOOR / 2 - 0.3, sp ? mse + 0.6 : 1e9);
      const n = Math.min(4, Math.floor((uEnd - uW0) / WIN));
      if (n < 2) return null;
      const wins = [];
      for (let i = 0; i < n; i++) wins.push({ u: uW0 + (i + 0.5) * WIN, kind: "teller" });
      const Ls = function (u) { return sSide * u; };
      const M = {
        full: false, mid: true, inx: inx, inz: inz, tx: tx, tz: tz, alongX: alongX, halfIn: halfIn, halfTan: halfTan, wt: wt, D: D, hT: hT, s: sSide,
        rd: rd, rw: rw, dw: Math.min(2.4, rw - 1.0), vLat: sSide * (m0 + rw / 2), pD: pD,
        hall1: mHall1, cD: mcD, cB: cB, w2: null, lobby0: mcD + PLAN_WT / 2, staffAisle: cB + 1.5,
        u3: null, u4: null, uL: m1, vU0: m0, vU1: m1, stair: sp, lobbyDoor: { on: "mid", d: cB + 1.5, u: m1 },
        lineU0: uW0, lineU1: uW0 + n * WIN, wins: wins, fx: null, WIN: WIN,
        staffDoorU: sdU, mgrDoorU: null,
        doorLat: b.localDoor ? (b.localDoor.x * tx + b.localDoor.z * tz) : 0,
        at: at, rect: rect, toFrame: toFrame,
        L: Ls,
      };
      const vw = at(cB + 0.4, sSide * wins[1].u), cc = at(mcD, sSide * (uW0 + n * WIN / 2));
      M.vendor = { x: vw.x, z: vw.z, face: face };
      M.counterBox = { ccx: cc.x, ccz: cc.z, cw: alongX ? 0.7 : n * WIN, cd: alongX ? n * WIN : 0.7 };
      return stampKeeps(M, [
        rect(mcD - 0.4, cB + 0.1, Ls(-hT), Ls(hT)),                 // full-width teller line wall
        rect(mcD - 0.4, cB + 1.2, Ls(-hT), Ls(uW0 + n * WIN + 0.4)), // teller 1.2 m staff band
        rect(mcD - 0.2, D - wt, Ls(-hT), Ls(m1 + 0.25)),            // cash room + strongroom
      ]);
    };
    // Full plan needs avail >= 13.0 (D >= ~18.4 m) so a lift vestibule beside
    // the stair core never pinches between the teller wall and the stair mouth.
    if (avail < 13.0 || hT < 9.0) return mid(s) || short(s);
    const se = sp ? Math.min(Math.abs(sp.l0), Math.abs(sp.l1)) : hT - 3.0;   // the core's inner edge
    const u3 = se - PLAN_WT / 2 - 0.02;              // the wall beside the stair (the cash room's door is in it)
    const vU = -2.2, vU0 = vU - rw / 2, vU1 = vU + rw / 2;      // the strongroom, in u
    if (u3 - vU1 < 1.6 || hT + vU0 < 3.4) return mid(s) || short(s);
    const u4 = vU0;                                   // the wall that continues the strongroom's far flank forward
    // the cash room's door: in the stair-side wall, between the secure wall and the core
    const lobby0 = w2 + PLAN_WT / 2, corr1 = sp ? sp.d0 - 0.2 : pD - 0.3;
    let lobbyDoor;
    if (corr1 - lobby0 >= PLAN_DOOR + 0.6) lobbyDoor = { on: "side", d: (lobby0 + corr1) / 2, u: u3 };
    else lobbyDoor = { on: "front", d: w2, u: u3 - 1.1 };
    // the teller line: four windows about the middle, the exchange window toward the stair side
    const WIN = 1.9, NWIN = 4, lineU0 = -NWIN * WIN / 2, lineU1 = NWIN * WIN / 2;
    const fxU0 = lineU1 + 1.0, fxU1 = Math.min(fxU0 + 2.2, hT - 2.2);
    const wins = [];
    for (let i = 0; i < NWIN; i++) wins.push({ u: lineU0 + (i + 0.5) * WIN, kind: "teller" });
    const fx = (fxU1 - fxU0 >= 1.6) ? { u0: fxU0, u1: fxU1, u: (fxU0 + fxU1) / 2 } : null;
    const staffDoorU = -(hT - 0.6 - PLAN_DOOR / 2);
    const mgrDoorU = (u4 - hT) / 2;
    const L = function (u) { return s * u; };
    const P = {
      full: true, inx: inx, inz: inz, tx: tx, tz: tz, alongX: alongX, halfIn: halfIn, halfTan: halfTan, wt: wt, D: D, hT: hT, s: s,
      rd: rd, rw: rw, dw: 2.4, vLat: s * vU, pD: pD,
      hall1: hall1, cD: cD, cB: cB, w2: w2, lobby0: lobby0, staffAisle: w2 - PLAN_WT / 2 - 1.15,
      u3: u3, u4: u4, vU0: vU0, vU1: vU1, stair: sp, lobbyDoor: lobbyDoor,
      lineU0: lineU0, lineU1: lineU1, wins: wins, fx: fx, WIN: WIN,
      staffDoorU: staffDoorU, mgrDoorU: mgrDoorU,
      doorLat: b.localDoor ? (b.localDoor.x * tx + b.localDoor.z * tz) : 0,
      at: at, rect: rect, toFrame: toFrame,
      // u (stair-side positive) to lat
      L: L,
    };
    // where buildings.js stands the clerk: the second window, behind the counter
    const vw = P.at(cB + 0.4, s * wins[1].u), cc = P.at(cD, 0);
    P.vendor = { x: vw.x, z: vw.z, face: face };
    P.counterBox = { ccx: cc.x, ccz: cc.z, cw: alongX ? 0.7 : NWIN * WIN, cd: alongX ? NWIN * WIN : 0.7 };
    return stampKeeps(P, [
      rect(cD - 0.4, cB + 0.1, L(-hT), L(hT)),        // full-width teller line wall
      rect(cD - 0.4, cB + 1.2, L(-hT), L(u3)),        // teller 1.2 m staff band (leaves stair-side lift vestibule clear)
      rect(w2 - 0.25, D - wt, L(-hT), L(u3 + 0.25)),  // secure wall + manager office + cash room + strongroom
    ]);
  };
  // the plan of a bank lot, in world terms: where the exchange window and the
  // rooms are (sim/forex.js, city/cctv.js, city/keepers.js)
  CBZ.bankPlanOf = function (lot) {
    return (lot && lot._bankPlan) || null;
  };

  /* THE FLOOR OVER THE BANKING HALL  [CBZ.bankUpperFloor]
     It was one room the size of the building with the security console
     against the far wall and nothing else on 480 square metres of carpet:
     the "securityroom" program handed the whole plate. A bank's first floor
     is its back office, so: the open office in front (the desk floor), and
     across the back three real rooms with doors, the security room beside
     the stair, a meeting room, the staff room. The programs are
     city/interior_programs.js's own, each given its room instead of the
     plate; only the walls and doors are drawn here. buildings.js asks before
     it dresses a bank's upper storey; false = it keeps its own dresser. */
  CBZ.bankUpperFloor = CBZ.steps(function* (b, k, n) {
    if (k !== 1 || !b || !CBZ.interiorProgram || typeof b.lbox !== "function") return false;
    let P = null;
    try { P = CBZ.bankPlan(b); } catch (e) { P = null; }
    if (!P || !P.full || !P.stair) return false;
    const FHl = b.FH > 2.4 ? b.FH : 3.2;
    const y = (b.floorTops && b.floorTops[k] != null) ? b.floorTops[k] : k * FHl;
    const WH = FHl - 0.12, DOORH = 2.15, T = PLAN_WT, hw = PLAN_DOOR / 2;
    const back = P.D - P.wt, dW = back - 7.1;                // the back rooms' front wall
    const uS1 = P.u3 - 0.1, uS0 = uS1 - 7.2;                 // the security room, beside the stair
    const uM1 = uS0 - T, uM0 = uM1 - 5.4;                    // the meeting room
    const uB1 = uM0 - T, uB0 = -P.hT;                        // the staff room, to the far wall
    // the records room: the front corner on the stair's side, short of the lift
    let dR = Math.min(P.D / 2 - 2.6, 8.4), uR0 = 3.2;
    let hasRec = dR - P.wt >= 4;
    const lfRect = liftRectOf(b);
    if (lfRect) {
      const lf = P.toFrame(lfRect);
      const lu0 = Math.min(lf.l0 * P.s, lf.l1 * P.s), lu1 = Math.max(lf.l0 * P.s, lf.l1 * P.s);
      // if the lift occupies the stair-side front corner, pull dR clear of it or drop the records room
      if (lu1 > uR0 - 0.3 && lf.d0 < dR + 0.35) {
        dR = Math.min(dR, lf.d0 - 0.35);
        if (dR - P.wt < 3.4) hasRec = false;
      }
      // if the lift overlaps the back rooms' front wall dW on the far side, abort upper split
      if (lu0 < P.u3 + 0.3 && lf.d1 > dW - 0.3 && lf.d0 < dW + 0.4) return false;
    }
    if (uB1 - uB0 < 2.6 || dW - P.wt < 7) return false;
    const WALL = 0xcfd2d6, SOLID = { solid: true, los: true, cast: false };
    const across = function (dC, u0, u1, y0, y1) {
      if (u1 - u0 < 0.06 || y1 - y0 < 0.06) return;
      const p = P.at(dC, P.L((u0 + u1) / 2));
      b.lbox(p.x, y + (y0 + y1) / 2, p.z, P.alongX ? T : u1 - u0, y1 - y0, P.alongX ? u1 - u0 : T, WALL, SOLID);
    };
    const deep = function (u, d0, d1) {
      if (d1 - d0 < 0.06) return;
      const p = P.at((d0 + d1) / 2, P.L(u));
      b.lbox(p.x, y + WH / 2, p.z, P.alongX ? d1 - d0 : T, WH, P.alongX ? T : d1 - d0, WALL, SOLID);
    };
    const doorsU = [(uB0 + uB1) / 2, (uM0 + uM1) / 2, uS0 + 1.3];
    const labels = ["the staff room door", "the meeting room door", "the security room door"];
    const recU = uR0 + 1.3;                                  // the records room's door, in its back wall
    const draw = function () {
      // the back rooms' front wall, a doorway to each
      let u = uB0;
      for (const du of doorsU) { across(dW, u, du - hw, 0, WH); across(dW, du - hw, du + hw, DOORH, WH); u = du + hw; }
      across(dW, u, P.u3 + T, 0, WH);
      deep(uM0 - T / 2, dW, back);
      deep(uS0 - T / 2, dW, back);
      deep(P.u3, dW, P.stair.d0 + 0.05);                     // the security room's corner, up to the stair core
      // the records room (omitted when the lift sits in that front corner)
      if (hasRec) {
        across(dR, uR0, recU - hw, 0, WH); across(dR, recU - hw, recU + hw, DOORH, WH); across(dR, recU + hw, P.hT, 0, WH);
        deep(uR0, P.wt, dR + T / 2);
      }
      const UD = CBZ.cityUnitDoors;
      if (UD && UD.freeDoor) {
        for (let i = 0; i < doorsU.length; i++) {
          const p = P.at(dW, P.L(doorsU[i]));
          try { UD.freeDoor(b, y, p.x, p.z, !P.alongX, PLAN_DOOR - 0.04, DOORH, i === 2 ? 0x59616b : 0x6b5238, -1, 1, labels[i], "bank" + k); } catch (e) {}
        }
        if (hasRec) {
          const pr = P.at(dR, P.L(recU));
          try { UD.freeDoor(b, y, pr.x, pr.z, !P.alongX, PLAN_DOOR - 0.04, DOORH, 0x6b5238, -1, 1, "the records room door", "bank" + k); } catch (e) {}
        }
      }
      return 1;
    };
    try { if (CBZ.interiorBounded) CBZ.interiorBounded(b, draw, "bank-upper"); else draw(); } catch (e) { return false; }
    const room = function (d0, d1, u0, u1) { const r = P.rect(d0, d1, P.L(u0), P.L(u1)); r.y = y; return r; };
    const doorOf = function (dd, du, out) { const p = P.at(dd, P.L(du)); return { x: p.x, z: p.z, nx: out ? -P.inx : P.inx, nz: out ? -P.inz : P.inz }; };
    // (a room at a time where the floor is dressed while one plays: 60 ms in one step)
    const run = function* (name, r, door) {
      yield; try { return yield* CBZ.interiorProgramSteps(name, r, { b: b, opts: { door: door } }); } catch (e) { return null; }
    };
    // the open office: the far side of the floor, front to the back rooms
    yield* run("deskfarm", room(P.wt, dW - T / 2, -P.hT, uR0 - T / 2), b.localDoor || null);
    // the landing between the lift, the stair and the records room: the same floor, nothing on it
    if (CBZ.interiorShell) { try { CBZ.interiorShell(room(hasRec ? dR + T / 2 : P.wt, dW - T / 2, uR0 - T / 2, P.hT), { b: b }, false); } catch (e) {} }
    if (hasRec) yield* run("storage", room(P.wt, dR - T / 2, uR0 + T / 2, P.hT), doorOf(dR, recU, true));
    yield* run("breakroom", room(dW + T / 2, back, uB0, uB1), doorOf(dW, doorsU[0]));
    yield* run("meeting", room(dW + T / 2, back, uM0, uM1), doorOf(dW, doorsU[1]));
    yield* run("securityroom", room(dW + T / 2, back, uS0, uS1), doorOf(dW, doorsU[2]));
    // the storey's finish (city/downtown_rooms.js "bankupper": the ceiling,
    // the carpet, the lights). Declared last, so it is what the fit-out
    // builds: the floor used to end up named after its last room, which no
    // fit-out is written for, and stood under the bare slab.
    if (CBZ.fitoutDeclare) { try { CBZ.fitoutDeclare(b, y, "bankupper", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null, { floor: k }); } catch (e) {} }
    return true;
  });

  // (vaultSteps: the same with pauses, for a town bank that is dressed while one plays: an eighth of a second in one step)
  const wholly = (it) => { let r; while (!(r = it.next()).done); return r.value; };
  CBZ.cityVaultRoom = function (lot, spec) { return wholly(vaultSteps(lot, spec)); };
  function* vaultSteps(lot, spec) {
    if (CBZ.CONFIG.BANK_VAULT_V1 === false) return null;
    spec = spec || {};
    const b = lot && lot.building;
    if (!b || typeof b.lbox !== "function" || lot._vaultRoom) { if (b) VTALLY.refused++; return null; }
    const w = b.w, d = b.d, wt = b.wt != null ? b.wt : 0.3;
    const floorY = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    // INTO the building from the street door, i.e. toward the back wall.
    // MEASURED, not read off door.nx: builders disagree on whether that normal
    // points in or out (Gang City's doorPt carries the INWARD one), and reading
    // it as outward put every strongroom against the FRONT wall, beside the
    // entrance, with the teller line facing it. Door point to building centre
    // is the one answer that cannot be wrong.
    const IN = CBZ.cityInwardOf(lot);
    const bInx = IN.inx, bInz = IN.inz;
    const bTx = -bInz, bTz = bInx;
    const hx = w / 2 - wt, hz = d / 2 - wt;
    const hDeep = Math.abs(bInx) * hx + Math.abs(bInz) * hz;    // door wall → back wall
    const hTan = Math.abs(bInx) * hz + Math.abs(bInz) * hx;     // across
    const tier = spec.tier || "branch";
    const dh = tier === "reserve" ? 2.5 : 2.3;
    let inx = bInx, inz = bInz, tx = bTx, tz = bTz;
    let rd = 0, rw = 0, dw = 0, lat = 0, plx = 0, plz = 0;

    if (spec.face === "side") {
      // BACK-OF-HOUSE SIDE-FACING ROOM (casinos / screened back corners):
      // backs onto one side wall AND the building's rear wall, with its steel
      // door facing ACROSS the BOH corridor perpendicular to the street door.
      const maxRd = Math.min(4.6, Math.max(2.6, hTan * 0.55));
      const maxRw = Math.min(4.8, Math.max(2.9, spec.bohD ? (spec.bohD - 0.25) : hDeep * 0.52));
      rd = spec.rd > 2 ? Math.min(spec.rd, maxRd) : Math.min(4.2, maxRd);
      rw = spec.rw > 2 ? Math.min(spec.rw, maxRw) : Math.min(4.0, maxRw);
      if (rd < 2.6 || rw < 2.9 || 2 * hTan - rd < 2.0 || 2 * hDeep - rw < 3.6) { VTALLY.refused++; return null; }
      dw = Math.min(2.2, rw - 0.85, spec.dw > 0.9 ? spec.dw : 9);
      const wantSide = (spec.side === -1 || spec.side === 1) ? spec.side : ((spec.lat || 0) < 0 ? -1 : 1);
      const depC = spec.depCenter != null
        ? Math.max(-hDeep + rw / 2 + 0.2, Math.min(hDeep - rw / 2 - 0.18, spec.depCenter))
        : (hDeep - rw / 2 - 0.18);      // (its outer face 3 cm in from the building's wall, behind the casino's liner)
      let chosen = 0;
      for (const sd of [wantSide, -wantSide]) {
        const vx = sd * bTx, vz = sd * bTz;
        const ppx = bInx * depC + bTx * (sd * (hTan - rd));
        const ppz = bInz * depC + bTz * (sd * (hTan - rd));
        if (!vaultHitsReserved(b, ppx, ppz, vx, vz, rd, rw, dw)) {
          chosen = sd; inx = vx; inz = vz; tx = -inz; tz = inx;
          plx = ppx; plz = ppz; lat = sd * (hTan - rd);
          break;
        }
      }
      if (!chosen) { VTALLY.refused++; return null; }
    } else {
      // A ROOM YOU CAN STAND IN, OR NO ROOM AT ALL. A 2 m strongroom you clip
      // through is worse than the set dressing it replaces, so a building that
      // cannot hold one is REFUSED and counted (the audit's `refused`).
      rd = Math.min(tier === "reserve" ? 6.2 : 4.6, Math.max(2.9, hDeep * 0.55));
      rw = Math.min(tier === "reserve" ? 8.4 : 6.4, Math.max(3.4, hTan * 0.86));
      if (b.frame) {
        /* AN ISLAND BANK MEASURES ITS HALL, NOT ITS HALF. The Gang City test
           below wants the partition 2.6 m past the building's middle, which
           refused Port Royal's 16 x 12 m bank by 4 cm while it had an 8 m deep
           hall in front of the room. What the hall must hold is the door band
           (2.4), a queue (1.5), the counter and the staff aisle behind it (2.5):
           6.4 m from the door wall. The room gives up depth, then width, to
           keep that — and is refused only when even a 2.6 x 3.0 m room can't. */
        const hall = 6.4;
        rd = Math.min(rd, 2 * hDeep - hall);
        rw = Math.min(rw, hTan - 0.4);
        if (rd < 2.6 || rw < 3.0) { VTALLY.refused++; return null; }
      } else if (hDeep < rd + 2.6 || hTan < rw + 0.4) { VTALLY.refused++; return null; }
      // a caller with a plan of its own (CBZ.bankPlan) states the room it planned round
      if (spec.rd > 2 && spec.rd <= rd) rd = spec.rd;
      if (spec.rw > 2 && spec.rw <= rw) rw = spec.rw;
      dw = Math.min(2.4, rw - 1.0, spec.dw > 0.9 ? spec.dw : 9);
      // the partition plane, in building-local coords: rd back from the far wall.
      // The lateral offset is CLAMPED to keep the whole room on the plate and
      // clear of any reserved stair core / stair mouth / elevator shaft.
      const latRoom = Math.max(0, hTan - rw / 2 - 0.3);
      const clampL = function (v2) { return Math.max(-latRoom, Math.min(latRoom, v2)); };
      const reqLat = clampL(spec.lat || 0);
      const plDeep = hDeep - rd;
      const cands = [reqLat, clampL(-reqLat), -latRoom, latRoom, 0, clampL(-latRoom * 0.5), clampL(latRoom * 0.5)];
      let picked = null;
      for (let ci = 0; ci < cands.length; ci++) {
        const cl = cands[ci];
        const ppx = inx * plDeep + tx * cl, ppz = inz * plDeep + tz * cl;
        if (!vaultHitsReserved(b, ppx, ppz, inx, inz, rd, rw, dw)) { picked = cl; break; }
      }
      if (picked == null && !b.frame && reservedRectsOf(b).length) { VTALLY.refused++; return null; }
      lat = picked != null ? picked : reqLat;
      plx = inx * plDeep + tx * lat;
      plz = inz * plDeep + tz * lat;
    }
    const v = {
      id: "vault:" + Math.round(lot.cx) + "," + Math.round(lot.cz),
      lot: lot, tier: tier, kind: spec.kind || "bank",
      name: spec.name || (b.name || "the vault"),
      inx: inx, inz: inz, rw: rw, rd: rd, dw: dw, dh: dh, lat: lat,
      plx: plx, plz: plz,
      till: spec.till || { src: lot, point: "vault" },
      hp0: VHP[tier] || VHP.branch, hp: VHP[tier] || VHP.branch,
      open: false, swing: 0, opening: 0, breached: false, bagsOut: false,
      bags: [], y: floorY, glow: 0,
    };
    {
      // Record the room's local footprint and keep elevators clear of both
      // the strongroom shell and its door swing apron.
      const ax = plx - inx * 0.2 - tx * (rw / 2 + 0.2), az = plz - inz * 0.2 - tz * (rw / 2 + 0.2);
      const cx = plx + inx * (rd + 0.1) + tx * (rw / 2 + 0.2), cz = plz + inz * (rd + 0.1) + tz * (rw / 2 + 0.2);
      v.localRect = { x0: Math.min(ax, cx), x1: Math.max(ax, cx), z0: Math.min(az, cz), z1: Math.max(az, cz) };
      if (!b.frame) {
        const kx0 = plx - inx * 1.4 - tx * (rw / 2 + 0.25), kz0 = plz - inz * 1.4 - tz * (rw / 2 + 0.25);
        const kx1 = plx + inx * (rd + 0.1) + tx * (rw / 2 + 0.25), kz1 = plz + inz * (rd + 0.1) + tz * (rw / 2 + 0.25);
        pushKeepClear(b, { x0: kx0, x1: kx1, z0: kz0, z1: kz1 });
      }
    }
    /* AN ISLAND BUILDING HAS ITS OWN FRAME. A Gang City building is axis-
       aligned at (ox, oz); an island one is rotated a quarter turn and its
       furniture lives under its own group (world/island_venue.js). Such a
       lot hands its building as { ox: 0, oz: 0, frame: { toWorld }, gy,
       group }: the room is laid out in the building's own coordinates (door
       on local -z) and only the points other systems read (the door, the
       room's middle, the collider) are carried into the world. */
    const F = b.frame || null;
    const W = function (lx, lz) { return F ? F.toWorld(lx, lz) : { x: ox + lx, z: oz + lz }; };
    const gy0 = F ? (b.gy || 0) : 0;
    const wd = W(v.plx, v.plz);
    v.x = wd.x; v.z = wd.z; v.y = gy0 + floorY; v.framed = !!F;
    // the strongroom's own centre, for spawning bags and aiming a camera
    const wr = W(v.plx + inx * (rd * 0.55), v.plz + inz * (rd * 0.55));
    v.rx = wr.x; v.rz = wr.z;

    // room shell + fit-out, clamped to the building's inner faces by the same
    // planner every interior program runs through.
    try {
      if (CBZ.interiorBounded) CBZ.interiorBounded(b, function () { buildRoom(v, b, floorY); return 1; }, "bank-vault");
      else buildRoom(v, b, floorY);
    } catch (e) { /* a half-drawn strongroom still has a door */ }

    // ---- the doorway: pivot + architrave, so the leaf swings ----------------
    const grp = new THREE.Group();
    grp.position.set(F ? v.plx : v.x, floorY, F ? v.plz : v.z);
    // local +Z must point OUT of the vault (back toward the hall) = -inward
    grp.rotation.y = Math.atan2(-inx, -inz);
    // the hash picks which edge hangs, so a city has left- and right-hung
    // vaults instead of one repeated prop.
    const hingeLeft = (CBZ.hash01 ? CBZ.hash01(lot.cx, lot.cz, "vhinge") : 0.5) < 0.5;
    v.hingeSign = hingeLeft ? 1 : -1;
    const round = roundDoorR(v) > 0 && !!CBZ.storeFixtureKit;
    yield;
    const pivot = round ? yield* buildRoundDoor(v) : buildDoor(v);
    pivot.position.set(-v.hingeSign * dw / 2, 0, 0.02);
    grp.add(pivot);
    buildFrame(v, grp);
    if (round) buildRoundPlate(v, grp);
    v.round = round;
    // the room's fixtures that are things, not boxes (the cash cart, the
    // deposit boxes): one merged set under the doorway's own group
    yield;
    try { yield* fitRoom(v, grp); } catch (e) { /* the room still has its racks */ }
    const root = F ? b.group : ((CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene);
    if (root) root.add(grp);
    v.group = grp;
    if (!F && CBZ.interiorTrackFixture) { try { CBZ.interiorTrackFixture("bank-vault", b, grp); } catch (e) {} }

    // THE COLLIDER IS WHAT "SHUT" MEANS. Removing it is the whole mechanical
    // difference between a locked vault and an open one — no flag anywhere else
    // has to be told.
    const ca = W(v.plx - Math.abs(tx) * dw / 2 - Math.abs(inx) * 0.3, v.plz - Math.abs(tz) * dw / 2 - Math.abs(inz) * 0.3);
    const cb = W(v.plx + Math.abs(tx) * dw / 2 + Math.abs(inx) * 0.3, v.plz + Math.abs(tz) * dw / 2 + Math.abs(inz) * 0.3);
    v.col = { minX: Math.min(ca.x, cb.x), maxX: Math.max(ca.x, cb.x),
              minZ: Math.min(ca.z, cb.z), maxZ: Math.max(ca.z, cb.z),
              y0: v.y, y1: v.y + dh };
    if (CBZ.colliders) CBZ.colliders.push(v.col);
    // a round opening is narrower at the floor than the hole in the wall: the
    // plate either side of it stays solid when the leaf is open
    if (round && CBZ.colliders) {
      const half = 0.62;
      for (const sd of [-1, 1]) {
        const a = W(v.plx + tx * sd * half - Math.abs(inx) * 0.14, v.plz + tz * sd * half - Math.abs(inz) * 0.14);
        const c = W(v.plx + tx * sd * dw / 2 + Math.abs(inx) * 0.14, v.plz + tz * sd * dw / 2 + Math.abs(inz) * 0.14);
        const jc = { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z), y0: v.y, y1: v.y + dh };
        CBZ.colliders.push(jc);
        (v.jambCols || (v.jambCols = [])).push(jc);
      }
    }

    // what stands in the room is solid: the rack across the back, the cart, and
    // the deposit boxes up both sides (lat, deep: the room's own axes)
    if (v.trays && CBZ.colliders) {
      const solid = function (l0, l1, d0, d1, top) {
        const r = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, y0: v.y, y1: v.y + top };
        for (const l of [l0, l1]) for (const d of [d0, d1]) { const w = W(v.plx + inx * d - inz * l, v.plz + inz * d + inx * l); r.minX = Math.min(r.minX, w.x); r.maxX = Math.max(r.maxX, w.x); r.minZ = Math.min(r.minZ, w.z); r.maxZ = Math.max(r.maxZ, w.z); }
        CBZ.colliders.push(r); (v.jambCols || (v.jambCols = [])).push(r);
      };
      const half = v.rw / 2 - 0.15, len = v.rd - 1.55, mid = (v.rd - 0.15) / 2;
      solid(-(v.rw - 0.7) / 2, (v.rw - 0.7) / 2, v.rd - 0.77, v.rd - 0.2, 2.3);
      solid(v.cart.lat - 0.45, v.cart.lat + 0.45, v.cart.deep - 0.3, v.cart.deep + 0.3, 1.25);
      if (len > 1.2) for (const sd of [-1, 1]) solid(Math.min(sd * half, sd * (half - 0.5)), Math.max(sd * half, sd * (half - 0.5)), mid - len / 2, mid + len / 2, 2.0);
    }

    lot._vaultRoom = v;
    VAULTS.push(v);
    if (v.trays && v.trays.length) {
      wireSafeFixtures();
      const old = vaultRecords(v)[v.id];
      if (old && old.cash.length === v.trays.length && !pastClear(old)) {
        v.stock = old;
        v.open = true; v.breached = old.breached; v.hp = 0;
        CBZ.boltwork.stand(v);
        releaseVaultDoor(v);
        renderCash(v);
        if (v.walls) v.walls.forEach(CBZ.boxWork.redraw);
      }
    } else v.trays = null;
    VTALLY.built++;

    /* ---- THE DOOR STATES ITS PRICE IN POUNDS (systems/breach.js) ----------
       The vault already took blast damage from ANY explosion within 7.5 m
       (installVaultBlastWrap, below) — which is right for a rocket that
       happens to land nearby, and wrong as the whole story, because real
       doctrine is unambiguous that what opens a door is a charge IN CONTACT
       with it. So the standoff path is untouched (a hit still chips the hp,
       still says "the door held (x%)"), and a CONTACT charge now gets a
       second, decisive answer priced in the SAME UNIT the prison's yard door
       uses: pounds of C4.

       The tiers fall out of the hp the vaults already carry — a branch door
       (820) is the one-man row, the count room (1120) wants two abreast, and
       the reserve (1900) wants the wide breach. With one 5 lb brick per
       charge that means the reserve needs TWO stuck side by side, which the
       det-cord clustering in city/explosives.js makes a real decision rather
       than a lookup. Nothing here knows what C4 is. */
    if (CBZ.registerBreachTarget) {
      const lb = v.tier === "reserve" ? 10 : (v.tier === "count" ? 7 : 5);
      v._breachReg = CBZ.registerBreachTarget({
        id: "bank-vault-" + v.tier,
        lb: lb,
        reach: 3.2,
        at: function () { return { x: v.x, y: (v.y || 0) + 1.2, z: v.z }; },
        done: function () { return !!v.open; },
        defeat: function () { vaultBreach(v, "blast", CBZ.player); },
      });
    }
    return v;
  }

  // the people who can work a door: Gang City's peds, which on the islands
  // are the island's people too (world/island_people.js)
  const _none = [];
  function staffBodies() { return CBZ.cityPeds || _none; }
  /* WHO OPENS IT FROM THE INSIDE. This used to be "any member of this bank's
     staff with their hands up within 9 m of the door": hold a teller up
     across the hall and the strongroom opened on a button press at the door.
     A teller has no key. The man who opens it now is a real person with
     access (city/keys.js: the manager, the vault guard) who was made to walk
     to the door and work it (city/keepers.js), and he calls this himself
     when the lock is worked. */
  CBZ.cityVaultOpenBy = function (v, ped) {
    if (!v || v.open || !ped || ped.dead) return false;
    if (!(CBZ.cityKeys && CBZ.cityKeys.pedHas && CBZ.cityKeys.pedHas(ped, v.id))) return false;
    if (Math.hypot(ped.pos.x - v.x, ped.pos.z - v.z) > 2.6) return false;
    // the man who opened it under a gun is a witness, and the room knows
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(v.x, v.z, 0.9);
    return vaultBreach(v, "insider", CBZ.player);
  };

  /* THE LOCK — ONE adoption of city/loyalty.js's CBZ.cityLock, and the first
     consumer its `vault` grant has ever had. `have` is this door's own key
     test (a bank officer under duress) and always wins, exactly as that
     function's contract states; route 4 is the apex rung — at that point in
     the game the manager opens the door because of who you are.
     `wasOpen: false` is deliberate and is the documented trap: this door was
     never open before this wave, so flipping LOYALTY_LOCKS off must leave it
     SHUT (and therefore still bomb-able), not hand out the reserve. */
  /* THE SECOND WAY IN, AND IT IS THE ONE THE OWNER ASKED FOR FIRST: a physical
     key, on a physical person. city/keys.js owns how it changes hands (dip,
     corpse, gunpoint, hostage); this door only ever asks two questions — do I
     have it, and if not, who does. `keyed` always beats the insider, because a
     man with the key in his pocket does not need anybody's hands up. */
  function keyHeld(v) { return !!(CBZ.cityKeys && CBZ.cityKeys.has && CBZ.cityKeys.has(v.id)); }
  function keyKeeper(v) { return (CBZ.cityKeys && CBZ.cityKeys.holderOf) ? CBZ.cityKeys.holderOf(v.id) : null; }
  function vaultLock(v) {
    const dur = null;               // the inside man opens it himself (CBZ.cityVaultOpenBy)
    const key = keyHeld(v);
    if (CBZ.cityLock) {
      const L = CBZ.cityLock({ id: v.id, label: v.tier === "reserve" ? "The cash centre" : "The vault",
                               verb: "vault", have: !!dur || key, wasOpen: false });
      L.insider = dur; L.keyed = key;
      if (key) L.route = "key";
      return L;
    }
    return { open: !!dur || key, line: (dur || key) ? "" : "The vault is locked.",
             route: (dur || key) ? "key" : null, insider: dur, keyed: key };
  }

  // WHAT IS IN THERE right now, straight off the ONE ledger — never a number
  // typed here.
  function vaultHolds(v) {
    const TL = CBZ.cityTill;
    if (!TL || !TL.holds || !v.till || !v.till.src) return { amount: 0, of: 0 };
    try { return TL.holds(v.till.src, { point: v.till.point || "vault" }); }
    catch (e) { return { amount: 0, of: 0 }; }
  }

  // Streamed buildings can be torn down and dressed again in the same arena.
  // Preserve the seal and slot balances without retaining their old meshes.
  const vaultBooks = new WeakMap();
  function vaultRecords(v) {
    const world = CBZ.city?.arena || v.lot;
    let book = vaultBooks.get(world);
    if (!book) vaultBooks.set(world, book = Object.create(null));
    return book;
  }
  function pastClear(stock) {
    return stock.until > 0 && CBZ.cityTill.now() >= stock.until;
  }
  function releaseVaultDoor(v) {
    if (!v.col || !CBZ.colliders) return;
    if (CBZ.colliderRemove) CBZ.colliderRemove(v.col);
    else {
      const i = CBZ.colliders.indexOf(v.col);
      if (i >= 0) CBZ.colliders.splice(i, 1);
      CBZ.markCollidersDirty?.();
    }
  }
  function sealTrays(v) {
    const TL = CBZ.cityTill; TL.lay?.(v.till.src); const amount = vaultHolds(v).amount;
    const cycle = TL.nextClear?.(v.till.src, "vault");
    const n = Math.min(v.trays.length, Math.max(1, Math.min(v.bays + 1, Math.ceil(amount / 80000)),
      Math.ceil(amount / CBZ.cashBags.BAG_FILL)));
    const cash = v.trays.map((t, i) => i < n ? Math.floor(amount / n) + (i < amount % n ? 1 : 0) : 0);
    v.stock = vaultRecords(v)[v.id] = { cash, of: cash.slice(), breached: v.breached, until: cycle ? TL.now() + cycle : 0 };
    renderCash(v);
  }
  /* A TRAY OF STRAPS. The biggest note that still fills the tray, in columns
     as high as the day's money makes them, front and back; taken from one end,
     column by column, so what is left stands where it stood. */
  function strapOf(of) { return of >= 400000 ? 10000 : of >= 200000 ? 5000 : 2000; }
  const STRAP_NOTE = { 10000: 0, 2000: 1, 5000: 2 };
  function trayPlan(t) {
    const v = t.v, of = (v.stock.of && v.stock.of[t.id]) || v.stock.cash[t.id] || 0;
    if (t._of !== of) {
      t._of = of; t.unit = strapOf(of);
      const all = Math.ceil(of / t.unit);
      t.high = Math.max(1, Math.ceil(all / (2 * t.cols)));
      t.wide = Math.ceil(all / (2 * t.high));
    }
    return t;
  }
  function trayLeft(t) { return Math.ceil((t.v.stock ? t.v.stock.cash[t.id] : 0) / trayPlan(t).unit); }
  const _tq = new THREE.Quaternion(), _te = new THREE.Euler(), _tp = new THREE.Vector3(), _ts = new THREE.Vector3(1, 1, 1);
  function traySlot(t, j, out) {                    // in the doorway group's frame
    const c = Math.floor(j / t.high), col = c >> 1, k = t.id * 57 + j, h = CBZ.hash01 ? CBZ.hash01(k * 0.37, t.id, "strap") : 0.5;
    _tp.set(t.lat + (col - (t.wide - 1) / 2) * 0.073 + (h - 0.5) * 0.004, t.y + 0.018 + (j % t.high) * 0.0126, -t.deep + (c & 1 ? -0.086 : 0.086) + ((h * 7.3) % 1 - 0.5) * 0.010);
    return out.compose(_tp, _tq.setFromEuler(_te.set(0, ((h * 13.7) % 1 - 0.5) * 0.09, 0)), _ts);
  }
  const _tm = new THREE.Matrix4();
  function renderCash(v) {
    // One draw for all of it, even at the reserve (city/itemassets.js's bundles).
    if (!v.cashMesh) {
      let cap = 0;
      for (const t of v.trays) cap += Math.max(100, 2 * t.cols * 13);
      const mesh = v.cashMesh = CBZ.moneyBundles(cap);
      mesh.name = "vault-currency";
      mesh.receiveShadow = true;
      v.group.add(mesh);
    }
    const mesh = v.cashMesh;
    let n = 0;
    for (const t of v.trays) {
      const left = trayLeft(t), note = STRAP_NOTE[t.unit];
      for (let j = 0; j < left && n < mesh.instanceMatrix.count; j++) { mesh.setMatrixAt(n, traySlot(t, j, _tm)); mesh.setNote(n++, note); }
    }
    v.bricks = mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
  }
  /* The same tray to a pair of hands (city/moneywork.js). `from` is where the
     man stands: a cart can be worked from either side of it. */
  function trayStore(t, from) {
    const v = t.v, G = v.group;
    trayPlan(t);
    G.updateWorldMatrix(true, false);
    const e = G.matrixWorld.elements;                // its +Z looks out of the room
    let s = -1;                                      // a rack is worked facing in
    if (t.cart && from && (from.x - t.x) * e[8] + (from.z - t.z) * e[10] < 0) s = 1;
    return {
      tray: t, x: t.x, y: t.ay - 0.04, z: t.z, fx: e[8] * s, fz: e[10] * s, edge: t.cart ? 0.30 : 0.22, low: 0,
      name: v.name, src: v.id, flash: 0x5b8bff,
      n: function () { return trayLeft(t); }, unit: function () { return t.unit; }, note: function () { return STRAP_NOTE[t.unit]; },
      slot: function (j, out) { return traySlot(t, j, out).premultiply(G.matrixWorld); },
      // whole columns come away together
      block: function (left, want) { const h = 2 * t.high, r = left % h || h; return r + h * Math.max(0, Math.round((want - r) / h)); },
      take: function (k) { return trayTake(t, Math.max(0, v.stock.cash[t.id] - (trayLeft(t) - k) * t.unit)); },
      onBag: function (bag) { vaultBag(v, bag); },
      landed: function (n) { VTALLY.bagged += n; },
      mark: function (bag, n) { CBZ.cityStickup?.bagged(bag, n, true); },
      ok: function () { return !!v.stock && v.trays && v.trays[t.id] === t && v.lot._vaultRoom === v; },
    };
  }
  // dollars off a tray, off the one ledger
  function trayTake(t, want) {
    const v = t.v, src = v.till.src, point = v.till.point || "vault";
    // rob:true would clear the whole ledger even for a partial withdrawal.
    const amount = CBZ.cityTill.take(src, { max: Math.min(want, v.stock.cash[t.id]), point, by: "player" }).taken;
    if (!amount) { t.dry = true; return 0; }
    v.stock.cash[t.id] -= amount;
    renderCash(v);
    CBZ.cityStickup?.took(src, amount, point);
    if (!(CBZ.now - v._crimeT < 9000)) { v._crimeT = CBZ.now || 0; CBZ.cityCrime?.(180, { type: "armed-robbery", x: t.x, z: t.z }); }
    return amount;
  }
  function vaultBag(v, bag) {
    bag._vaultCash = true;
    v.bags.push(bag); v.bagsOut = true;
    VTALLY.bags++;
  }
  function inVault(v) {
    const P = CBZ.player;
    if (!P || P.dead || P.driving || !v.open || v.swing < 1 || v.lot._vaultRoom !== v ||
        v.lot.demolished || Math.abs(P.pos.y - v.y) > 1.1) return false;
    const b = v.lot.building;
    const f = b.frame && b.frame.toWorld(v.plx + v.inx, v.plz + v.inz);
    const nx = f ? f.x - v.x : v.inx, nz = f ? f.z - v.z : v.inz;
    const x = P.pos.x - v.x, z = P.pos.z - v.z, deep = nx * x + nz * z;
    return deep > 0.2 && deep < v.rd - 0.1 && Math.abs(nz * x - nx * z) < v.rw / 2 - 0.1;
  }
  function available(t) {
    const v = t.v;
    if (!v.stock || !v.stock.cash[t.id] || t.dry || v.trays[t.id] !== t) return false;
    // Stacked trays share a footprint. Only offer the next one there.
    return !v.trays.some(p => p.id < t.id && p.lat === t.lat && p.deep === t.deep && v.stock.cash[p.id]);
  }
  /* "Bag $128,000": he goes to work on that tray (city/moneywork.js). With no
     body to do it, the arithmetic alone: the tray is in a bag, in his hand. */
  CBZ.cityVaultPack = function (t) {
    const B = CBZ.cashBags, P = CBZ.player;
    if (!t || !available(t) || !inVault(t.v) || B.full() && !B.spare() || !B.canSpawn() ||
        Math.hypot(P.pos.x - t.x, P.pos.z - t.z) > 1.65) return false;
    if (packTray(P, t)) return true;
    const v = t.v, amount = trayTake(t, v.stock.cash[t.id]);
    if (!amount) return false;
    const bag = B.spawn(t.x, t.ay, t.z, amount, { src: v.id, srcName: v.name, flash: 0x5b8bff });
    vaultBag(v, bag); VTALLY.bagged += amount;
    B.pickup(bag);
    return true;
  };
  // the next tray for somebody at (x, z): the nearest that nobody else is at
  function nextTray(v, x, z, reach, who, not) {
    let best = null, bd = reach;
    if (v.stock) for (const t of v.trays) {
      if (!available(t) || t.by && t.by !== who && !t.by.dead || not && not(t)) continue;
      let d = Math.hypot(t.x - x, t.z - z);
      if (v.trays.some(function (o) { return o !== t && o.by && o.by !== who && Math.hypot(o.x - t.x, o.z - t.z) < 0.95; })) d += 3;       // not shoulder to shoulder with him
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  /* One man, one tray after another, into one bag, until the bag is full, the
     room is bare, or something stops him. */
  function packTray(actor, t, bag, then) {
    const MW = CBZ.moneyWork, v = t.v, pl = actor === CBZ.player;
    if (!MW || !MW.load) return null;
    const J = MW.load(actor, trayStore(t, actor.pos), {
      bag: bag, floorY: v.y + (v.framed ? 0 : floorFinish()),
      done: function (b, cut, M) {
        if (t.by === actor) t.by = null;
        if (cut || !b || b.dead) { if (then) then(b, cut); return; }
        const full = CBZ.cashBags.fill(b) >= 1, nx = full ? null : nextTray(v, M.sx, M.sz, pl ? 0.8 : 9, actor);
        if (nx && (pl || Math.hypot(nx.x - M.sx, nx.z - M.sz) < 2.4)) { if (packTray(actor, nx, b, then)) return; }
        if (then) then(b, null);
        else if (full || !v.stock.cash.some(Boolean)) MW.haul(actor, b);
      },
    });
    if (J) t.by = actor;
    return J;
  }
  CBZ.cityVaultTray = function (v, x, z, reach, who, not) { return v && v.open && v.swing > 1 ? nextTray(v, x, z, reach == null ? 99 : reach, who, not) : null; };
  // where somebody coming from there stands to work on it
  CBZ.cityVaultStand = function (t, from) { const S = trayStore(t, from); return { x: S.x - S.fx * (S.edge + 0.62), z: S.z - S.fz * (S.edge + 0.62) }; };
  CBZ.cityVaultPackBy = packTray;

  /* THE MOMENT THE DOOR COMES OFF. Every consequence in here is a call to a
     system that already exists — the alarm, the panic field, the crime report,
     the building's own occupancy alarm — because a vault breach is not a new
     kind of event, it is the loudest instance of one the game already models. */
  function vaultBreach(v, how, by) {
    if (!v || v.open) return false;
    // A KEY IS NOT A BREACH. Opening your own door, or a door whose keeper
    // you robbed, leaves the steel intact — `breached` is what the police, the
    // insurer and the audit read, and a quiet key turn is none of their
    // business until somebody notices the money is gone.
    v.open = true; v.opening = 1; v.breached = (how !== "insider" && how !== "key");
    v.hp = 0;
    VTALLY.breached++;
    if (how === "key") { VTALLY.keyed++; VTALLY.insider++; }
    else if (how === "insider") VTALLY.insider++;
    else VTALLY.blasted++;
    // the leaf is free — drop the collider on the very frame it starts to move,
    // so the swing can never trap the player inside its own arc.
    releaseVaultDoor(v);
    // A bank's ledger leaves the building one pan at a time. Other vault
    // types retain their existing property and casino payout rules.
    if (v.trays) sealTrays(v);
    const TL = CBZ.cityTill;
    const justOpening = !!v.trays || (v.kind === "player" && how === "key");
    let moved = 0;
    if (justOpening) {
      /* your own door swinging open is its own announcement */
    } else if (TL && TL.take && v.till && v.till.src) {
      try { moved = TL.take(v.till.src, { point: v.till.point || "vault", by: "player", rob: true }).taken || 0; }
      catch (e) { moved = 0; }
    }
    if (justOpening) { /* the shelves keep what is on them */ }
    else if (moved > 0 && CBZ.cashBags && CBZ.cashBags.payout) {
      // SAFE WALKABLE FLOOR SPOTS inside the strongroom: seated flush on the
      // visible slab finish (never terrain y=0) and clear of the back shelves,
      // side safe-deposit walls, doorway threshold and rolling cash trolley.
      const bV = v.lot && v.lot.building;
      const Fv = v.framed && bV && bV.frame ? bV.frame : null;
      const oxV = (bV && bV.ox != null) ? bV.ox : (v.lot ? v.lot.cx : 0);
      const ozV = (bV && bV.oz != null) ? bV.oz : (v.lot ? v.lot.cz : 0);
      const txV = -v.inz, tzV = v.inx;
      const toW = function (deep, lat) {
        const lx = v.plx + v.inx * deep + txV * lat;
        const lz = v.plz + v.inz * deep + tzV * lat;
        return Fv ? Fv.toWorld(lx, lz) : { x: oxV + lx, z: ozV + lz };
      };
      const bagY = v.y + (v.framed ? 0 : floorFinish());
      const dMin = 0.78, dMax = Math.max(dMin + 0.45, v.rd - 1.05);
      const lMax = Math.max(0.32, v.rw / 2 - 0.82);
      const nRows = Math.max(2, Math.min(5, Math.round((dMax - dMin) / 0.72) + 1));
      const nCols = Math.max(2, Math.min(6, Math.round((2 * lMax) / 0.74) + 1));
      const spots = [];
      for (let rI = 0; rI < nRows; rI++) {
        const tf = nRows > 1 ? rI / (nRows - 1) : 0.5;
        const baseD = dMin + tf * (dMax - dMin);
        for (let cI = 0; cI < nCols; cI++) {
          const lf = nCols > 1 ? (cI / (nCols - 1) * 2 - 1) : 0;
          const baseL = lf * lMax;
          const h1 = CBZ.hash01 ? CBZ.hash01(v.x + rI * 1.37, v.z + cI * 2.11, "vbag1") : ((rI * 0.29 + cI * 0.17) % 1);
          const h2 = CBZ.hash01 ? CBZ.hash01(v.x - rI * 2.03, v.z + cI * 1.51, "vbag2") : ((rI * 0.41 + cI * 0.31) % 1);
          const dp = Math.max(dMin, Math.min(dMax, baseD + (h1 - 0.5) * 0.24));
          const lt = Math.max(-lMax, Math.min(lMax, baseL + (h2 - 0.5) * 0.24));
          if (v.cart && Math.abs(dp - v.cart.deep) < 0.72 && Math.abs(lt - v.cart.lat) < 0.88) continue;
          const wp = toW(dp, lt);
          const yaw = Math.atan2(v.inx, v.inz) + (h1 - 0.5) * 2.2;
          spots.push({ x: wp.x, y: bagY, z: wp.z, rot: yaw, _pri: dp + Math.abs(lt) * 0.35 + h2 * 0.5 });
        }
      }
      spots.sort(function (a, b) { return a._pri - b._pri; });
      if (!spots.length) {
        const wp = toW(Math.min(dMax, Math.max(dMin, v.rd * 0.5)), 0);
        spots.push({ x: wp.x, y: bagY, z: wp.z, rot: Math.atan2(v.inx, v.inz) });
      }
      const r = CBZ.cashBags.payout(v.rx, bagY, v.rz, moved, {
        src: v.id, srcName: v.name, spread: Math.min(1.6, v.rw * 0.24),
        cap: v.tier === "reserve" ? 18 : 10,
        min: 1,
        flash: v.kind === "casino" ? 0xc9a227 : 0x5b8bff,
        onFloor: false,
        spots: spots,
      });
      v.bags = r.bags; v.bagsOut = true;
      VTALLY.bags += r.bags.length; VTALLY.bagged += moved;
      // no banner: the duffels on the strongroom floor ARE the result
    } else if (moved > 0) {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(moved);
    } else {
      /* bare shelves under the lights say it: nothing to narrate */
    }
    /* CONSEQUENCE. A blown vault door is the loudest thing that happens in a
       bank; an insider-opened one is quieter but still a robbery in progress.

       EXCEPT IN YOUR OWN. city/propertyvault.js builds this same room into a
       property the player bought, and every line below assumes the door being
       opened belongs to somebody else — so walking into a strongroom you paid
       $320,000 for used to raise the alarm, panic the street, file an armed
       robbery and hand you THREE STARS. Opening a door you own is not a crime,
       and neither is somebody else blowing it: `cityCrime` and `cityAlarm`'s
       playerActor both mean "the player did this to the world", which is the
       wrong sentence in both directions here. The steel, the ledger transfer
       and the duffels on the floor are identical; only the police are not. */
    const mine = v.kind === "player";
    const loud = how !== "insider" && how !== "key";
    if (!mine && (!v.trays || loud) && (how !== "blast" || by)) {
      // A forced door trips the sensor. A valid key does not. Tellers
      // who get a free moment can still hit their button (keepers.js).
      if (loud) {
        CBZ.cityAlarm?.(v.x,v.z,55,2.2,CBZ.city.playerActor);
        // An identified robbery dispatches through wanted.report. The
        // sensor can still call for a masked suspect with no identity.
        if (g.cityMasked || !CBZ.cityCrime) CBZ.cityPoliceDispatch?.(v.x,v.z,{alarm:true,lot:v.lot});
      }
      if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(v.x, v.z, loud ? 1.8 : 1.0);
      if (CBZ.cityPanic && CBZ.city) CBZ.cityPanic(v.x, v.z, loud ? 2.2 : 1.2, CBZ.city.playerActor);
      if (CBZ.cityCrime) {
        try { CBZ.cityCrime(loud ? 260 : 180, { instant: loud, x: v.x, z: v.z, type: "armed-robbery" }); } catch (e) {}
      }
      if (loud && !g.cityMasked && CBZ.cityForceStars) { try { CBZ.cityForceStars(v.tier === "reserve" ? 4 : 3); } catch (e) {} }
      if (loud && CBZ.cityOccupyAlarm && v.lot && v.lot._occupancy) { try { CBZ.cityOccupyAlarm(v.lot, by || CBZ.player, 0); } catch (e) {} }
    }
    if (loud) { CBZ.boltwork.blow(v); if (CBZ.sfx) CBZ.sfx("explosion"); if (CBZ.shake) CBZ.shake(0.55); }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }

  // BLAST COUPLING — city/armored.js's crackTruck pattern, applied to steel
  // that does not drive. Bullets never arrive here; only cityExplosion does.
  function vaultBlast(v, dmg, byPlayer) {
    if (!v || v.open) return;
    v.hp -= dmg;
    v.glow = Math.max(v.glow, Math.min(1, 1 - v.hp / v.hp0));
    if (v.hp <= 0) { vaultBreach(v, "blast", byPlayer ? CBZ.player : null); return; }
    // no "the door held (N%)" line: the scorch glow and the crack pattern on
    // the steel are how a charge that was not enough reads
    if (byPlayer && CBZ.cityCrime) { try { CBZ.cityCrime(120, { x: v.x, z: v.z, type: "bombing" }); } catch (e) {} }
  }

  function installVaultBlastWrap() {
    const orig = CBZ.cityExplosion;
    if (typeof orig !== "function" || orig._vaultWrapped) return;
    const wrapped = function (x, z, opts) {
      const r = orig.apply(this, arguments);
      try {
        const damages = !opts || !opts.noDamage;
        if (damages && (VAULTS.length || SAFES.length) && econOn()) {
          const power = (opts && opts.power) || 1;
          const arm = VBLAST_RANGE * Math.max(1, power * 0.85);
          for (let i = 0; i < VAULTS.length; i++) {
            const v = VAULTS[i];
            if (v.open) continue;
            const dx = v.x - x, dz = v.z - z, dd = Math.hypot(dx, dz);
            if (dd > arm) continue;
            const falloff = 1 - dd / (arm + 0.01);
            vaultBlast(v, VBLAST_TO_DOOR * power * Math.max(0.25, falloff), !!(opts && opts.byPlayer));
          }
          // a safe is a smaller door on the same physics: the charge has to be
          // close (a safe is a box, not a room), and the same energy is spent
          const sArm = SBLAST_RANGE * Math.max(1, power * 0.85);
          for (let i = SAFES.length - 1; i >= 0; i--) {
            const sf = SAFES[i];
            if (sf.open || !(sf.hp0 > 0)) continue;
            const dx = sf.x - x, dz = sf.z - z, dd = Math.hypot(dx, dz);
            if (dd > sArm) continue;
            if (opts && opts.y != null && Math.abs(opts.y - sf.y) > 3.5) continue;
            sf.hp -= VBLAST_TO_DOOR * power * Math.max(0.25, 1 - dd / (sArm + 0.01));
            if (sf.hp <= 0) safeOpen(sf, "blast");
          }
        }
      } catch (e) { /* a coupling failure must never break the shared blast chain */ }
      return r;
    };
    // THE EXPLOSION-WRAPPER LAW (CLAUDE.md): copy EVERY *Wrapped marker
    // forward, or the next sibling's idempotence guard fails and it re-wraps an
    // already-wrapped chain.
    for (const k in orig) if (/Wrapped$/.test(k)) wrapped[k] = orig[k];
    wrapped._vaultWrapped = true;
    wrapped._origVault = orig;
    CBZ.cityExplosion = wrapped;
  }

  // ---- the public verbs (city/interact.js registers the card) -----------------
  CBZ.cityVaultAt = function (px, pz, reach, py) {
    if (!VAULTS.length) return null;
    const r = reach || 3.4, r2 = r * r;
    let best = null, bd = r2;
    for (let i = 0; i < VAULTS.length; i++) {
      const v = VAULTS[i];
      if (v.open) continue;
      if (py != null && Math.abs(v.y - py) > 2.6) continue;
      const dx = v.x - px, dz = v.z - pz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = v; }
    }
    return best;
  };
  /* THE BUTTON IS A VERB, NEVER THE LOCK'S SENTENCE (owner, 2026-08-18, on a
     card reading "The vault needs more than any one..." beside a THE VAULT
     NEEDS button: "there should be almost no words next to a button"). The
     card carries two words; what the door WANTS, and what is behind it, is
     said once, out loud, WHEN YOU PRESS IT — a toast that comes and goes,
     never a standing wall of text on the HUD. */
  CBZ.cityVaultLabel = function (v) {
    if (!v) return "";
    const L = vaultLock(v);
    if (L.open) return L.keyed ? "Unlock" : L.insider ? "Lean on" : "Open";
    return "Try";
  };
  // what the door is waiting for, plus the reason to want it. Spoken on the
  // press (see cityVaultTry), which is the only place it is ever printed.
  CBZ.cityVaultWants = function (v) {
    if (!v) return "";
    const L = vaultLock(v);
    const holds = vaultHolds(v);
    const behind = holds && holds.amount > 0 ? " $" + Math.round(holds.amount).toLocaleString() + " is behind it." : "";
    // THE DOOR TELLS THE TRUTH ABOUT ITS KEY. Naming the man who carries it is
    // the gradient (doctrine LAW 1): it turns a wall into a person you can
    // follow, dip, hold up or shoot. When nobody is carrying it any more, say
    // THAT — the honest answer is "bring explosives", not silence.
    if (L.keyed) return "You have the key." + behind;
    if (L.open) return "";
    const keeper = keyKeeper(v);
    if (keeper) return "The " + (keeper.job || "manager") + " has the key." + behind;
    // No live keeper and no key in your pocket: it is on a body somewhere, or
    // it was never minted in this world. Either way the door has nothing
    // truthful to add, so it falls back to what it always said.
    return (L.line || "The vault is locked.") + behind;
  };
  // (opened: called when the bolts are out, for whoever wants to know that)
  CBZ.cityVaultTry = function (v, opened) {
    if (!v || v.open) return false;
    const L = vaultLock(v);
    if (!L.open) { note(CBZ.cityVaultWants(v) || "The vault is locked.", 3); return false; }
    /* THE QUIET SWING. A key turn raises nobody: no panic field, no "he works
       the timelock", no `breached` flag. It is the same physical open the
       insider route performs — one door, one animation, one set of duffels on
       the floor — and the only difference is that nobody in the hall knows yet. */
    const how = L.keyed ? "key" : "insider", open = function () { const ok = vaultBreach(v, how, CBZ.player); if (ok && opened) opened(v); return ok; };
    return CBZ.boltwork.vault(CBZ.player, v, { how: how === "key" ? "key" : "dial", open: open }) ? true : open();
  };
  CBZ.cityVaultState = function (lot) {
    const v = lot && lot._vaultRoom;
    if (!v) return null;
    const h = vaultHolds(v);
    return { id: v.id, tier: v.tier, open: !!v.open, breached: !!v.breached,
             hp: Math.max(0, Math.round(v.hp)), hp0: v.hp0,
             holds: h.amount || 0, x: v.x, z: v.z, rx: v.rx, rz: v.rz,
             bags: v.bags.length, bagged: CBZ.cashBags ? CBZ.cashBags.heldFrom(v.id) : 0 };
  };
  CBZ.cityVaults = function () { return VAULTS.slice(); };
  // TAKE A STRONGROOM DOWN with the building it stood in (an island leaving):
  // the door's collider, its breach registration and its slot in the list.
  // The room's own boxes went with the building's group.
  CBZ.cityVaultDrop = function (v) {
    if (!v) return false;
    const i = VAULTS.indexOf(v);
    if (i >= 0) VAULTS.splice(i, 1);
    if (v._breachReg && CBZ.unregisterBreachTarget) { try { CBZ.unregisterBreachTarget(v._breachReg); } catch (e) {} }
    v._breachReg = null;
    if (v.col && CBZ.colliders) {
      if (CBZ.colliderRemove) CBZ.colliderRemove(v.col);
      else { const k = CBZ.colliders.indexOf(v.col); if (k >= 0) { CBZ.colliders.splice(k, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    }
    if (v.job && !v.job.done) v.job.stop("stopped");
    if (v.leafCol) (v.jambCols || (v.jambCols = [])).push(v.leafCol);
    if (v.jambCols && CBZ.colliders) {
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(v.jambCols);
      else {
        for (const jc of v.jambCols) { const k = CBZ.colliders.indexOf(jc); if (k >= 0) CBZ.colliders.splice(k, 1); }
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
    if (v.cashMesh) v.cashMesh.dispose?.();
    if (v.walls) v.walls.forEach(CBZ.boxWork.drop);
    if (v.group && v.group.parent) v.group.parent.remove(v.group);
    if (v.lot && v.lot._vaultRoom === v) v.lot._vaultRoom = null;
    return true;
  };

  /* ==========================================================================
     THE SAFE — a vault you can carry in a van. [CBZ.citySafe]

     OWNER (2026-10-22): "There's vaults everywhere. Every place should have
     some sort of vault, but banks have the big vaults with tons of money in
     them." So the strongroom above has a little brother in every building
     the islands give a use to: a cash box under a bed, a wall safe behind an
     office desk, a floor safe in a shop's back room, a strongbox in a loan
     shark's office.

     A strongroom has two ways in, a bomb or a man who can open it. A safe has
     those and, being small enough to get your arms round, three more: an ear
     at the dial, a crowbar in the seam, a drill (city/boltwork.js is the body
     that does each). A cash box has no lock at all. What is inside is a
     declared balance on the ONE ledger (CBZ.cityTill), which refills at the
     rate the place earns; it lies on the shelves when the door comes open and
     leaves by hand (city/moneywork.js), into a jacket or into a bag.

       CBZ.citySafe(spec) -> safe
         spec: { parent (Object3D the safe stands in), lx, ly, lz (its base,
                 parent-local), yaw (its front faces local (sin, cos)),
                 toWorld(lx, lz) -> {x, z}, gy (world y of the parent),
                 grade "box"|"wall"|"floor"|"office"|"strong",
                 of ($ when full), refillDays (pace days to refill),
                 name, venue (whose staff can open it), id }
       CBZ.citySafeDrop(safe)   CBZ.citySafes()   CBZ.citySafeAt(x, z, r, y)
     ========================================================================= */
  const SAFES = [];
  const SBLAST_RANGE = 4.5;
  const SAFE_GRADE = {
    box:    { w: 0.36, h: 0.16, d: 0.28, hp: 0,   lb: 0, solid: false, sev: 60 },
    wall:   { w: 0.48, h: 0.48, d: 0.34, hp: 120, lb: 1, solid: false, sev: 120 },
    floor:  { w: 0.62, h: 0.80, d: 0.62, hp: 200, lb: 2, solid: true,  sev: 150 },
    office: { w: 0.84, h: 1.30, d: 0.74, hp: 300, lb: 3, solid: true,  sev: 180 },
    strong: { w: 1.30, h: 1.95, d: 1.00, hp: 560, lb: 5, solid: true,  sev: 240 },
  };
  function paceNow() { return CBZ.paceTime ? CBZ.paceTime() : ((CBZ.now || 0) / 150); }
  function safeHolds(sf) {
    const TL = CBZ.cityTill;
    if (TL && TL.holds) { try { return TL.holds(sf, {}).amount || 0; } catch (e) { return 0; } }
    return sf._bal || 0;
  }
  function safeBalance(sf) {
    // it fills back up at the rate the place earns: a full safe in refillDays
    const t = paceNow();
    if (sf._t == null) sf._t = t;
    const dt = Math.max(0, t - sf._t);
    if (dt > 0) {
      sf._bal = Math.min(sf.of, sf._bal + sf.of * dt / Math.max(0.25, sf.refillDays));
      sf._t = t;
    }
    return Math.floor(sf._bal);
  }
  CBZ.citySafe = function (spec) {
    if (!spec || !spec.parent || !CBZ.boltwork) return null;
    const G = SAFE_GRADE[spec.grade] || SAFE_GRADE.floor;
    const yaw = spec.yaw || 0;
    const toW = spec.toWorld || function (x, z) { return { x: x, z: z }; };
    const w = G.w, h = G.h, d = G.d;
    // What a hand works comes off the leaf when a hand is on it, and what is
    // inside is put there when the door comes open (city/boltwork.js).
    const B = CBZ.boltwork.box(spec.parent, { x: spec.lx, y: spec.ly, z: spec.lz, yaw: yaw, w: w, h: h, d: d, grade: spec.grade || "floor" });
    if (!B) return null;
    // where it is in the world
    const c = toW(spec.lx, spec.lz);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const fr = toW(spec.lx + fx * (d / 2 + 0.55), spec.lz + fz * (d / 2 + 0.55));
    const sf = {
      id: spec.id || ("safe:" + Math.round(c.x * 10) + "," + Math.round(c.z * 10)),
      grade: spec.grade || "floor", name: spec.name || "safe", venue: spec.venue || null,
      x: c.x, z: c.z, y: (spec.gy || 0) + spec.ly, h: h, fx: fr.x, fz: fr.z,
      floorY: spec.floorY != null ? spec.floorY : (spec.gy || 0) + spec.ly,
      of: Math.max(0, Math.round(spec.of || 0)), refillDays: spec.refillDays || 3,
      _bal: Math.max(0, Math.round(spec.of || 0)), _t: null,
      hp0: G.hp, hp: G.hp, sev: G.sev, own: spec.keeps || null,
      open: false, opening: 0, swing: 0, openT: 0,
      group: B.group, pivot: B.pivot, leaf: B.leaf, dims: B.dims, col: null, _breachReg: null,
      stones: spec.stones | 0,
    };
    if (G.solid) {
      // its footprint in the world (a quarter-turn building, so a box stays a box)
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const lx = spec.lx + (sx * w / 2) * Math.cos(yaw) + (sz * d / 2) * Math.sin(yaw);
        const lz = spec.lz - (sx * w / 2) * Math.sin(yaw) + (sz * d / 2) * Math.cos(yaw);
        const q = toW(lx, lz);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z);
      }
      sf.col = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: sf.y, y1: sf.y + h };
      if (CBZ.colliderAddMany) CBZ.colliderAddMany([sf.col]); else if (CBZ.colliders) CBZ.colliders.push(sf.col);
    }
    const TL = CBZ.cityTill;
    if (TL && TL.declare) {
      TL.declare(sf, {
        name: sf.name, kind: "safe", point: "safe",
        amount: function () { return safeBalance(sf); },
        drain: function (n) { safeBalance(sf); sf._bal = Math.max(0, sf._bal - n); },
      });
    }
    if (G.hp > 0 && CBZ.registerBreachTarget) {
      sf._breachReg = CBZ.registerBreachTarget({
        id: "safe-" + sf.grade, lb: G.lb, reach: 2.2,
        at: function () { return { x: sf.x, y: sf.y + h * 0.5, z: sf.z }; },
        done: function () { return !!sf.open; },
        defeat: function () { safeOpen(sf, "blast"); },
      });
    }
    SAFES.push(sf);
    wireSafeFixtures();
    // (as it was left: what was still in it, and its door, if the owner has not been by)
    const was = spec.was;
    if (was) {
      sf._bal = Math.min(sf.of, was.bal || 0); sf._t = was.t;
      if (was.openT != null && paceNow() - was.openT < 1) { sf.open = true; sf.openT = was.openT; sf.hp = 0; sf.how = "hand"; sf.keeps = safeKeeps(sf); CBZ.boltwork.stand(sf); CBZ.boltwork.fill(sf, safeHolds(sf)); }
    }
    return sf;
  };
  CBZ.citySafeState = function (sf) { const n = safeHolds(sf); return { bal: n, t: sf._t == null ? paceNow() : sf._t, openT: sf.open ? sf.openT : null }; };
  CBZ.citySafeDrop = function (sf) {
    if (!sf) return false;
    const i = SAFES.indexOf(sf);
    if (i >= 0) SAFES.splice(i, 1);
    if (sf._breachReg && CBZ.unregisterBreachTarget) { try { CBZ.unregisterBreachTarget(sf._breachReg); } catch (e) {} }
    sf._breachReg = null;
    if (sf.job && !sf.job.done) sf.job.stop("stopped");
    if (CBZ.boltwork) CBZ.boltwork.empty(sf);
    if (sf.col && CBZ.colliders) {
      if (CBZ.colliderRemove) CBZ.colliderRemove(sf.col);
      else { const k = CBZ.colliders.indexOf(sf.col); if (k >= 0) { CBZ.colliders.splice(k, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    }
    if (sf.group && sf.group.parent) sf.group.parent.remove(sf.group);
    return true;
  };
  CBZ.citySafes = function () { return SAFES.slice(); };
  CBZ.citySafeAt = function (px, pz, reach, py) {
    const r2 = (reach || 2.4) * (reach || 2.4);
    let best = null, bd = r2;
    for (let i = 0; i < SAFES.length; i++) {
      const sf = SAFES[i];
      if (py != null && Math.abs(sf.y - py) > 2.2) continue;
      const dx = sf.x - px, dz = sf.z - pz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = sf; }
    }
    return best;
  };
  /* LOOSE STONES (city/jewelry.js stonesOf): folded papers on a velvet tray, some of them open: the thing of worth a jeweller's
     safe keeps (safeKeeps), lifted out by hand like any other. They are goods, not money, so they are no part of the till's
     balance: a count by the safe's id, which outlives the model, and the trade brings new ones in over a week. */
  const STONES = new Map(), STONE_ITEM = "Loose Diamonds";
  function stonesIn(sf) {
    if (!(sf && sf.stones > 0)) return 0;
    const t = paceNow(), q = STONES.get(sf.id) || { n: sf.stones, t: t };
    STONES.set(sf.id, q);
    const more = Math.floor((t - q.t) * sf.stones / 7);
    if (more > 0) { q.n = Math.min(sf.stones, q.n + more); q.t = t; }
    return q.n;
  }
  function stoneTray(sf, W, D) {
    const k = CBZ.storeFixtureKit.create().frame(0, 0, 0, 0), G = new THREE.Group(), VEL = 0x15151c, h = (a, b) => CBZ.hash01 ? CBZ.hash01(a + sf.x, b + sf.z, 0xd1b) : 0.5;
    k.box(0, 0.010, 0, W, 0.020, D, VEL, "solid", 0, 0, 0);
    for (const s of [-1, 1]) { k.box(0, 0.026, s * (D / 2 - 0.005), W, 0.014, 0.010, VEL, "solid", 0, 0, 0); k.box(s * (W / 2 - 0.005), 0.026, 0, 0.010, 0.014, D, VEL, "solid", 0, 0, 0); }
    for (let i = 0; i < 10; i++) {
      const x = ((i % 5) - 2) * W * 0.185, z = (i < 5 ? -1 : 1) * D * 0.23, open = i % 3 === 0, a = (h(i, 1) - 0.5) * 0.3, w = W * (open ? 0.17 : 0.15);
      k.box(x, 0.0215, z, w, 0.003, open ? D * 0.36 : D * 0.19, 0xe9e6da, "solid", 0, a, 0);
      // a brilliant is a square turned on its point, lying on its back: every one another way round
      if (open) for (let n = 0; n < 7; n++) { const r = 0.0050 + h(i, n) * 0.0030; k.box(x + (h(i + n, 3) - 0.5) * w * 0.7, 0.0235 + r * 0.45, z + (h(i, n + 9) - 0.5) * D * 0.26, r, r, r, n % 3 ? 0xe8f4fb : 0xffffff, "solid", 0.785, h(n, i) * 3, 0.615); }
    }
    k.build(G); G.name = "safe-stones"; return G;
  }
  function takeStones(sf) {
    const n = stonesIn(sf), E = CBZ.cityEcon; if (!(n > 0) || !E || !E.add) return false;
    STONES.get(sf.id).n = 0; STONES.get(sf.id).t = paceNow(); E.add(STONE_ITEM, n);
    if (sf.how !== "owner" && CBZ.cityCrime) { try { CBZ.cityCrime(sf.sev + 40, { x: sf.x, z: sf.z, type: "burglary" }); } catch (e) {} }
    if (CBZ.city && CBZ.city.note) CBZ.city.note(n + " papers of diamonds", 2.4);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  // the man who knows the combination, with his hands up beside it
  function safeInsider(sf) {
    // a store's safe: its own keeper, hands up beside it (city/keepers.js
    // walks him there when you tell him to open it)
    if (sf.keeper) {
      const p = sf.keeper();
      // (only once he has been walked to it: hands up at his post beside it
      // is not "open the safe", that is the keeper's own step)
      if (p && !p.dead && p.pos && p._keepBusy) {
        const dx = p.pos.x - sf.x, dz = p.pos.z - sf.z;
        if (dx * dx + dz * dz < 2.6 * 2.6 && Math.abs(p.pos.y - sf.y) < 2.6) return p;
      }
    }
    if (!sf.venue) return null;
    const L = staffBodies();
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!p || p.dead || !p.pos || p._venueStaff !== sf.venue) continue;
      if (!(p.surrender || p.gunpoint || p.poseHandsUp || (p.char && p.char.handsUp))) continue;
      const dx = p.pos.x - sf.x, dz = p.pos.z - sf.z;
      if (dx * dx + dz * dz > 6 * 6 || Math.abs(p.pos.y - sf.y) > 2.6) continue;
      return p;
    }
    return null;
  }
  function safeRoute(sf) {
    if (sf.open) return "open";
    if (!(sf.hp0 > 0)) return "hand";
    if (CBZ.cityKeys && CBZ.cityKeys.has && CBZ.cityKeys.has(sf.id)) return "key";
    if (sf.told || safeInsider(sf)) return "insider";      // (told: somebody gave him the numbers)
    return null;
  }
  // beside the money in one of three lies something of worth; once it is taken, not before the safe has filled up again
  const KEEPS = ["Rolex", "Gold Chain", "Diamond Ring", "Gold Bar"], keptGone = new Map();
  function safeKeeps(sf) {
    if (sf.stones > 0) { sf.keepsModel = stoneTray; return stonesIn(sf) > 0 ? STONE_ITEM : null; }
    const t = keptGone.get(sf.id), h = CBZ.hash01 ? CBZ.hash01(sf.x, sf.z, 331) : 1;
    if (t != null && paceNow() - t < sf.refillDays) return null;
    return sf.own || (h < 0.34 ? KEEPS[Math.floor(h / 0.34 * KEEPS.length)] : null);
  }
  function safeThing(sf) {
    const m = sf.stock && sf.stock.thing, MW = CBZ.moneyWork; if (!m || busyAt(sf)) return;
    const st = sf.stock, K = CBZ.boltwork.lies(sf, m.position, m.quaternion);
    MW.root().attach(m);
    const J = MW.thing(m, K, true, { took: function () {
      st.thing = null; sf.keeps = null;
      if (sf.stones > 0) { takeStones(sf); return; }
      keptGone.set(sf.id, paceNow());
      CBZ.cityEcon.add(m.userData.item, 1); if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      if (sf.how !== "owner" && CBZ.cityCrime) { try { CBZ.cityCrime(45, { x: sf.x, z: sf.z, type: "burglary" }); } catch (e) {} }
    }, done: function () { if (st.thing) { if (sf.stock === st) sf.group.attach(m); else if (m.parent) m.parent.remove(m); } } });
    if (J) sf.job = J; else sf.group.attach(m);
  }
  /* IT IS OPEN, and what was in it is still in it: on its shelves, as much as
     the books say, until somebody takes it out by hand (safeEmpty). */
  function safeOpen(sf, how) {
    if (!sf || sf.open) return false;
    const loud = how === "blast", forced = loud || how === "pry" || how === "drill", amount = safeHolds(sf);
    sf.open = true; sf.opening = 1; sf.hit = 0; sf.openT = paceNow(); sf.hp = 0; sf.how = how; sf.breached = loud; sf._crimeT = null;
    sf.keeps = safeKeeps(sf); CBZ.boltwork.fill(sf, amount);
    if (loud) {
      CBZ.boltwork.blow(sf);
      if (CBZ.cityAlarm && CBZ.city) { try { CBZ.cityAlarm(sf.x, sf.z, 30, 1.4, CBZ.city.playerActor); } catch (e) {} }
    }
    if (forced && CBZ.cityCrime) { try { CBZ.cityCrime(sf.sev + (loud ? 60 : 0), { instant: loud, x: sf.x, z: sf.z, type: "burglary" }); } catch (e) {} }
    if (CBZ.cityPanicRaise && how !== "owner" && how !== "key") CBZ.cityPanicRaise(sf.x, sf.z, loud ? 1.2 : 0.6);
    if (CBZ.shake && loud) CBZ.shake(0.3);
    return true;
  }
  // dollars off its shelves, off the one ledger
  function safeTake(sf, want) {
    const TL = CBZ.cityTill;
    let got = 0;
    if (TL && TL.take) { try { got = TL.take(sf, { max: want, by: "player", rob: true }).taken || 0; } catch (e) { got = 0; } }
    if (!(got > 0)) return 0;
    // (a quiet take is a crime somebody has to see)
    if (sf.how !== "owner" && CBZ.cityCrime && (sf._crimeT == null || (CBZ.now || 0) - sf._crimeT > 9000)) {
      sf._crimeT = CBZ.now || 0;
      try { CBZ.cityCrime(sf.sev, { x: sf.x, z: sf.z, type: sf.how === "insider" ? "armed-robbery" : "burglary" }); } catch (e) {}
    }
    if (CBZ.onSafeOpened) { try { CBZ.onSafeOpened(sf, sf.how, got); } catch (e) {} }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return got;
  }
  function safeLeft(sf) { return sf.open && sf.stock ? sf.stock.left : safeHolds(sf); }
  /* Somebody empties it: into the bag open beside him, a new one if it is worth
     one, or his jacket. With nobody to do it by hand, the arithmetic. */
  function safeEmpty(sf, actor) {
    if (!sf || !sf.open) return false;
    const MW = CBZ.moneyWork, who = actor || CBZ.player;
    if (sf.stock && sf.stock.left > 0 && MW && MW.empty) {
      const S2 = CBZ.boltwork.store(sf, function (want) { return safeTake(sf, want); }, function (bag, n) { CBZ.cityStickup?.bagged(bag, n, false); });
      if (S2 && MW.empty(who, S2)) return true;
    }
    const got = safeTake(sf, safeLeft(sf));
    if (got > 0) {
      if (sf.stock) { sf.stock.left = Math.max(0, sf.stock.left - got); if (sf.stock.mesh) sf.stock.mesh.count = CBZ.boltwork.left(sf); }
      if (CBZ.cashBags && CBZ.cashBags.payout) CBZ.cashBags.payout(sf.fx, sf.floorY, sf.fz, got, { src: sf.id, srcName: sf.name, spread: 0.5, cap: 4, onFloor: false });
      else if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(got);
    }
    return got > 0;
  }
  /* Somebody opens it. how: "insider" (he knows the numbers), "key", "hand",
     "ear", "pry", "drill". With no body to do it, it opens. */
  function safeWork(actor, sf, how, then, broken) {
    if (!sf || sf.open) { if (then) then(null); return false; }
    let noisy = -1e9;
    const J = CBZ.boltwork.safe(actor || CBZ.player, sf, {
      how: how === "insider" ? "dial" : how, broken: broken,
      open: function () { safeOpen(sf, how); },
      noise: function (k) {
        const t = CBZ.now || 0; if (t - noisy < 5000) return; noisy = t;
        if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(sf.x, sf.z, 0.35);
        if (CBZ.cityCrime) { try { CBZ.cityCrime(45, { x: sf.x, z: sf.z, type: "burglary" }); } catch (e) {} }
      },
      done: function (cut) { if (then) then(cut); },
    });
    if (J) return true;
    if (sf.job && !sf.job.done) return false;               // somebody else has his hands on it
    safeOpen(sf, how); if (then) then(null);
    return true;
  }
  CBZ.citySafeWork = safeWork;
  // what holds money and can be emptied by hand, for whoever goes round for it (city/crewbags.js): a safe that stands
  // open, and one that is shut (work: he opens it, the way he can)
  (CBZ.moneyHolds || (CBZ.moneyHolds = [])).push(function (each) {
    for (const sf of SAFES) {
      if (sf.how === "owner" || sf.job && !sf.job.done) continue;
      const shut = !sf.open, n = shut ? safeHolds(sf) : sf.stock ? sf.stock.left : 0;
      if (!(n > 0)) continue;
      const how = !shut ? null : sf.hp0 > 0 ? (sf.told || safeInsider(sf) ? "insider" : CBZ.boltwork.can(sf, "ear") ? "ear" : null) : "hand";
      if (shut && !how) continue;
      each({ ref: sf, lot: sf.lot || null, x: sf.fx, z: sf.fz, y: sf.floorY, n: n, shut: shut,
        open: shut ? function (p, then) { return safeWork(p, sf, how, then); } : null,
        store: shut ? null : function () { return CBZ.boltwork.store(sf, function (want) { return safeTake(sf, want); }, function (bag, k) { CBZ.cityStickup?.bagged(bag, k, false); }); } });
    }
  });
  CBZ.citySafeEmpty = safeEmpty;
  CBZ.citySafeOpen = function (sf, how, actor) { return actor ? safeWork(actor, sf, how || "hand") : safeOpen(sf, how || "hand"); };
  // a safe somebody opened stays open while you are near; past a pace day,
  // with nobody looking, the owner shuts and spins it again
  function safeRelock(px, pz) {
    const t = paceNow();
    for (let i = 0; i < SAFES.length; i++) {
      const sf = SAFES[i];
      const far = Math.abs(sf.x - px) > 60 || Math.abs(sf.z - pz) > 60;
      const unseen = function () { return !CBZ.unseen || CBZ.unseen({ x: sf.fx, y: sf.floorY, z: sf.fz, r: 0.8, h: 1.6 }); };
      if (!sf.open) { if (far && sf.works && !(sf.job && !sf.job.done) && unseen()) CBZ.boltwork.shut(sf); continue; }
      if (sf.opening > 0 || t - sf.openT < 1 || !far || !unseen()) continue;
      sf.open = sf.breached = false; sf.hp = sf.hp0;
      CBZ.boltwork.shut(sf);
    }
  }
  function busyAt(sf) { return !!(sf.job && !sf.job.done); }
  function carries(n) { const E = CBZ.cityEcon; try { return !!(E && E.count && E.count(n) > 0); } catch (e) { return false; } }
  let safeWired = false;
  const _safeOut = [];
  function wireSafeFixtures() {
    if (safeWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    safeWired = true;
    // the deposit boxes up both sides of it, with a bar (city/boxwork.js): the next one in reach on each side
    CBZ.interactions.registerFixtures({
      id: "deposit-box", kind: "deposit-box", prio: 9, islands: true, thumb: true,
      list: function () {
        for (const v of VAULTS) if (v.walls && inVault(v)) return v.walls.filter(function (W) {
          const BX = CBZ.boxWork, i = W.job && !W.job.done ? -1 : BX.next(W, CBZ.player.pos); if (i < 0) return false;
          BX.at(W, i, W); W.ay = W.y; W.ar = 0.2; return true;
        });
        return null;
      },
      reach: function () { return 2.0; }, dot: function () { return 0.55; }, name: function () { return "Deposit boxes"; },
      verbs: [{ id: "box-force", slot: "e", prio: 5, bad: true, label: "Force a box", canShow: function () { return carries("Crowbar"); },
        onSelect: function (W) { CBZ.boxWork.force(null, W, { took: function (n) { CBZ.cityEcon.add(n, 1); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); } }); } }],
    });
    CBZ.interactions.registerFixtures({
      id: "vault-cash", kind: "vault-cash", prio: 12, islands: true, thumb: true,
      list: function () {
        if (!CBZ.cashBags || CBZ.cashBags.full()) return null;
        for (const v of VAULTS) if (v.stock && inVault(v)) return v.trays.filter(available);
        return null;
      },
      reach: () => 1.65, dot: () => 0.32,
      name: t => t.cart ? "Cash cart" : "Currency tray",
      verbs: [{ id: "vault-pack", slot: "e", prio: 12, bad: true,
        label: t => "Bag " + fmt$(t.v.stock.cash[t.id]),
        canShow: available, onSelect: t => CBZ.cityVaultPack(t) }],
    });
    CBZ.interactions.registerFixtures({
      id: "safe", kind: "safe", prio: 8, islands: true, thumb: true,
      list: function (ctx, px, pz) {
        if (!SAFES.length) return null;
        const py = ctx && ctx.pos ? ctx.pos.y : (CBZ.player ? CBZ.player.pos.y : 0);
        _safeOut.length = 0;
        for (let i = 0; i < SAFES.length; i++) {
          const sf = SAFES[i];
          if (Math.abs(sf.y - py) > 2.2) continue;
          if (Math.abs(sf.x - px) > 4 || Math.abs(sf.z - pz) > 4) continue;
          _safeOut.push(sf);
        }
        return _safeOut.length ? _safeOut : null;
      },
      reach: function () { return 2.6; },
      dot: function () { return 0.45; },
      name: function (sf) { return sf.grade === "box" ? "Cash box" : "Safe"; },
      verbs: [
        { id: "safe-take", slot: "e", prio: 7, bad: true,
          label: function (sf) { return "Take $" + safeLeft(sf).toLocaleString("en-US"); },
          canShow: function (sf) { const r = safeRoute(sf); return (r === "open" || r === "hand") && safeLeft(sf) > 0 && !busyAt(sf); },
          onSelect: function (sf) { if (sf.open) safeEmpty(sf); else safeWork(null, sf, "hand", function (cut) { if (!cut) safeEmpty(sf); }); } },
        { id: "safe-thing", slot: "e", prio: 6, bad: true, label: function (sf) { return sf.stones > 0 ? "Take diamonds" : "Take the " + (sf.keeps === "Rolex" ? "watch" : sf.keeps.toLowerCase()); },
          canShow: function (sf) { return !!(sf.open && sf.stock && sf.stock.thing && CBZ.cityEcon) && !busyAt(sf); }, onSelect: safeThing },
        { id: "safe-key", slot: "e", prio: 7, bad: true, label: "Unlock",
          canShow: function (sf) { return safeRoute(sf) === "key" && !busyAt(sf); },
          onSelect: function (sf) { safeWork(null, sf, "key"); } },
        { id: "safe-insider", slot: "e", prio: 8, bad: true,
          label: "Open it",
          canShow: function (sf) { return !sf.open && safeRoute(sf) === "insider" && !busyAt(sf); },
          onSelect: function (sf) {
            const p = safeInsider(sf);
            if (p && CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(p, "Okay. Okay.", { force: true }); } catch (e) {} }
            // his own hands if he is standing at it, yours with the numbers he gives you if he is not
            const there = p && staffBodies().indexOf(p) >= 0 && Math.hypot(p.pos.x - sf.x, p.pos.z - sf.z) < 3;
            safeWork(there ? p : null, sf, "insider");
          } },
        // nobody to open it for you: your ear, or your back, or a drill
        { id: "safe-ear", slot: "e", prio: 5, bad: true, label: "Crack it",
          canShow: function (sf) { return !safeRoute(sf) && !busyAt(sf) && CBZ.boltwork.can(sf, "ear"); },
          onSelect: function (sf) { safeWork(null, sf, "ear"); } },
        { id: "safe-pry", slot: "i", prio: 5, bad: true, label: "Pry open",
          canShow: function (sf) { return !safeRoute(sf) && !busyAt(sf) && carries("Crowbar") && CBZ.boltwork.can(sf, "pry"); },
          onSelect: function (sf) { safeWork(null, sf, "pry"); } },
        { id: "safe-drill", slot: "j", prio: 5, bad: true, label: "Drill it",
          canShow: function (sf) { return !safeRoute(sf) && !busyAt(sf) && carries("Power Drill") && CBZ.boltwork.can(sf, "drill"); },
          onSelect: function (sf) { safeWork(null, sf, "drill"); } },
      ],
    });
  }
  wireSafeFixtures();

  /* ---- THE STORE'S SAFE ------------------------------------------------------
     Owner (2026-12-03): "adding cash registers, and small safes to some of
     them ... getting them to open safe is another step, or ... c4 or
     explosives working on safes". A corner store's drop safe was a number on
     the ledger and a "Crack $N" row at an unwatched counter: no safe stood
     anywhere. Now the stores that keep one (city/buildings.js: behind the
     counter against the back wall; world/fuel_station.js: in the clerk's
     corner) stand a real floor safe there, THE safe above: a charge opens it
     (the breach target and the blast coupling), or the keeper does it for you
     with a gun on him (city/keepers.js "Open the safe"), and what is in it is
     the store's own drop-safe balance on the one ledger (CBZ.cityTill point
     "safe"), paid out as cash on the floor.
     A city has dozens of these, so a safe is BUILT only while you are near
     its store (a site is plain data until then) and taken down when you
     leave; an open door is remembered for the pace day the owner takes to
     shut it again.
       CBZ.cityStoreSafeSite(lot, { parent, lx, ly, lz, yaw, grade? }) -> site
     ========================================================================= */
  const STORE_SITES = [];
  const SITE_IN = 55, SITE_OUT = 95;
  CBZ.cityStoreSafeSite = function (lot, site) {
    if (!lot || !site || !site.parent) return null;
    if (lot._safeSite && lot._safeSite.parent === site.parent) return lot._safeSite;
    site.lot = lot; site.sf = null; site.wasOpen = false; site.openT = 0; site.wx = null; site.wz = null;
    lot._safeSite = site;
    STORE_SITES.push(site);
    return site;
  };
  CBZ.cityStoreSafeSites = function () { return STORE_SITES.slice(); };
  function attached(o) { while (o) { if (o === CBZ.scene) return true; o = o.parent; } return false; }
  function buildStoreSafe(st) {
    const P = st.parent, lot = st.lot, TL = CBZ.cityTill;
    P.updateWorldMatrix(true, false);
    const V = new THREE.Vector3();
    const toW = function (lx, lz) { V.set(lx, st.ly, lz).applyMatrix4(P.matrixWorld); return { x: V.x, z: V.z }; };
    V.set(st.lx, st.ly, st.lz).applyMatrix4(P.matrixWorld);
    const wy = V.y;
    const nm = ((lot.building && lot.building.name) || "Store") + " safe";
    let sf = null;
    try {
      sf = CBZ.citySafe({ parent: P, lx: st.lx, ly: st.ly, lz: st.lz, yaw: st.yaw || 0, toWorld: toW, gy: wy - st.ly, floorY: wy,
        grade: st.grade || "floor", of: 0, refillDays: 3, name: nm, venue: null, stones: lot.kind === "jewelry" && CBZ.cityJewelStones ? CBZ.cityJewelStones(lot) : 0,
        id: "storesafe:" + Math.round(lot.cx || 0) + "," + Math.round(lot.cz || 0) });
    } catch (e) { console.error("[store safe]", e); sf = null; }
    if (!sf) return null;
    sf.lot = lot;
    sf.keeper = function () { return (lot.building && lot.building.vendor) || null; };
    // the safe IS the store's drop-safe balance (the gun shop's rule)
    if (TL && TL.declare && TL.holds && TL.take && TL.points && TL.points(lot).indexOf("safe") >= 0) {
      TL.declare(sf, { name: nm, kind: "safe", point: "safe",
        amount: function () { return TL.holds(lot, { point: "safe" }).amount || 0; },
        drain: function (n) { TL.take(lot, { point: "safe", max: n, by: "player", hit: sf.how !== "owner" && sf._crimeT == null }); } });      // (the first handful is the robbery the shop remembers)
    }
    if (st.wasOpen && paceNow() - st.openT < 1) {
      sf.open = true; sf.openT = st.openT; sf.hp = 0; sf.how = "hand"; sf.breached = !!st.breached;
      sf.keeps = safeKeeps(sf); CBZ.boltwork.stand(sf); CBZ.boltwork.fill(sf, safeHolds(sf));
    }
    lot._realSafe = sf;
    return sf;
  }
  let _siteNext = -1;
  if (CBZ.onUpdate) CBZ.onThird(47.61, function () {
    if (!STORE_SITES.length || !g || g.mode !== "city") return;
    const Pl = CBZ.player;
    if (!Pl || !Pl.pos) return;
    // twice a second, on the wall clock (no dt bookkeeping to stall)
    const tn = (typeof performance !== "undefined" ? performance.now() : Date.now());
    if (tn < _siteNext) return;
    _siteNext = tn + 500;
    for (let i = STORE_SITES.length - 1; i >= 0; i--) {
      const st = STORE_SITES[i];
      if (!attached(st.parent) || isBankHostDown(st.lot, st.lot && st.lot.building, st.parent)) {
        if (st.sf) CBZ.citySafeDrop(st.sf);
        if (st.lot && st.lot._realSafe === st.sf) st.lot._realSafe = null;
        if (st.lot && st.lot._safeSite === st) st.lot._safeSite = null;
        st.sf = null; STORE_SITES.splice(i, 1);
        continue;
      }
      if (st.wx == null) {
        st.parent.updateWorldMatrix(true, false);
        const V = new THREE.Vector3(st.lx, st.ly, st.lz).applyMatrix4(st.parent.matrixWorld);
        st.wx = V.x; st.wz = V.z;
      }
      const dx = st.wx - Pl.pos.x, dz = st.wz - Pl.pos.z, dd = dx * dx + dz * dz;
      if (!st.sf && dd < SITE_IN * SITE_IN) st.sf = buildStoreSafe(st);
      else if (st.sf && dd > SITE_OUT * SITE_OUT) {
        st.wasOpen = !!st.sf.open; st.openT = st.sf.openT || 0; st.breached = !!st.sf.breached;
        CBZ.citySafeDrop(st.sf);
        if (st.lot._realSafe === st.sf) st.lot._realSafe = null;
        st.sf = null;
      }
    }
  });

  /* ---- THE DRESS PASS --------------------------------------------------------
     Order 90, the same landmass slot city/casino.js dresses its floors in, so
     it sees every bank the mainland grid, the towns and the settlements built —
     not just the one branch this file's lobby machinery attaches to. It also
     runs BEFORE core/batch.js merges, which is the only reason the strongroom's
     shelving costs no draw calls. */
  function primaryBankLot(A) {
    if (!A) return null;
    let lot = A.bankLot || null;
    if (lot && lot.building && lot.building.shop && lot.building.shop.kind === "bank") return lot;
    const lots = A.lots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (L && L.building && L.building.shop && L.building.shop.kind === "bank") return L;
    }
    return null;
  }
  // WHAT A TELLER'S DRAWER HOLDS. Derived, never typed: a teller works one
  // hour of this branch's own share of the district's cash intake, floored at a
  // real opening float and capped where a real drawer is emptied into the safe.
  // The ATM cassette above is the same derivation over a day; this is over an
  // hour, which is exactly the difference between a machine and a person.
  function tellerFloat(lot) {
    const TL = CBZ.cityTill;
    if (!TL || !TL.districtCash || !TL.districtOf) return 2400;
    try {
      const dc = TL.districtCash(TL.districtOf(lot));
      const share = dc.cash / Math.max(1, dc.branches);
      return Math.max(1200, Math.min(25000, Math.round(share)));
    } catch (e) { return 2400; }
  }
  // one declared cash point per teller window, so "some amount in the drawer"
  // is a real balance on the ONE ledger and not a per-teller constant.
  function declareDrawer(lot, i, x, z, float) {
    const TL = CBZ.cityTill;
    if (!TL || !TL.declare) return null;
    const box2 = { _drawX: x, _drawZ: z };
    const of = float > 0 ? Math.round(float) : tellerFloat(lot);
    box2._drawOf = of; box2._drawBal = of; box2._drawDay = -1;
    TL.declare(box2, {
      name: "teller drawer", kind: "bank", point: "register",
      amount: function () {
        // a drawer is counted out fresh each trading day — it reads the same
        // clock the rest of the ledger banks on, never a timer of its own.
        const day = (CBZ.paceDay ? CBZ.paceDay() : 0) | 0;
        if (box2._drawDay !== day) { box2._drawDay = day; box2._drawBal = box2._drawOf; }
        return box2._drawBal;
      },
      drain: function (n) { box2._drawBal = Math.max(0, box2._drawBal - n); },
    });
    return box2;
  }

  // the tray under the glass of a tellerRun window, from the drawer on its other side
  function dealTray(q) { return { x: q.x - q.outX * 0.47, y: q.y + 0.463, z: q.z - q.outZ * 0.47 }; }
  const DRAWERS = [];
  CBZ.cityBankDrawers = function () { return DRAWERS.slice(); };
  // a teller's drawer anywhere (an island branch's window): a real balance on
  // the ledger, counted out fresh each day, robbed through cityBankDrawerTake
  CBZ.cityBankDrawerDeclare = function (lot, i, x, z, float) { return declareDrawer(lot, i, x, z, float); };
  // THE DRAWER IS A REAL BALANCE OR IT IS A STAT FICTION. "Real tellers with
  // some amount" only means anything if the amount can leave, so this is the
  // verb (city/interact.js registers the card). It runs the SAME consequence
  // grammar interior_programs.js's loot and shops.js's stick-up already run —
  // cityScare on the person behind the glass, the contagious panic field, and
  // a crime through cityCrime. Nothing new is invented for a bank.
  CBZ.cityBankDrawerLabel = function (dr) {
    const TL = CBZ.cityTill;
    const h = (TL && dr) ? TL.holds(dr, {}) : null;
    return (h && h.amount > 0) ? ("Empty drawer $" + Math.round(h.amount).toLocaleString())
                               : "The drawer's been counted out";
  };
  // a window being robbed, for everybody who can see it: the staff each answer
  // for themselves (city/keepers.js), the room hears it, and it is a crime
  CBZ.cityBankDrawerAlarm = function (dr) {
    const t = (CBZ.now || 0) / 1000;
    if (!dr || t - (dr._heardAt || -99) < 12) return;
    dr._heardAt = t;
    const list = CBZ.cityPeds || [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || p.dead || p.isPlayer || !p.pos || p._venueStaff !== "bank" || p._keepBusy) continue;
      const dx = p.pos.x - dr._drawX, dz = p.pos.z - dr._drawZ;
      if (dx * dx + dz * dz > 12 * 12) continue;
      if (p.job === "vault guard" && CBZ.cityKeeper && CBZ.cityKeeper.heard) CBZ.cityKeeper.heard(p);
      else if (CBZ.cityScare) { try { CBZ.cityScare(p, CBZ.player, { bias: 0.3 }); } catch (e) {} }
    }
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(dr._drawX, dr._drawZ, 1.1);
    if (CBZ.cityCrime) { try { CBZ.cityCrime(190, { x: dr._drawX, z: dr._drawZ, type: "armed-robbery" }); } catch (e) {} }
  };
  // whoever stands at this window
  function tellerAt(dr) {
    if (dr.body) { const b = dr.body(); return b && !b.dead && !(b.ko > 0) ? b : null; }
    const list = CBZ.cityPeds || [];
    let best = null, bd = 1.7 * 1.7;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || p.dead || p.ko > 0 || !p.pos || !(p._venueStaff === "bank" || p.vendor && p.vendor.kind === "bank")) continue;
      const dx = p.pos.x - dr._drawX, dz = p.pos.z - dr._drawZ, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // how far on the staff's side of a window somebody is (the glass is on the other)
  function behind(dr, x, z) { const q = dr.drawerPos; return q ? (x - q.x) * q.outX + (z - q.z) * q.outZ : 1; }
  /* YOURS, OR HIS. Round behind the counter it is your own hands in the drawer;
     from the hall, with the glass between, it is the teller's, at your gun. */
  CBZ.cityBankDrawerTake = function (dr) {
    const TL = CBZ.cityTill, R = CBZ.cityRegisters, P = CBZ.player && CBZ.player.pos;
    if (!dr || !TL || !TL.take || !P) return false;
    if (!(TL.holds(dr, {}).amount > 0)) { note("Empty. They already counted it out.", 1.7); return false; }
    if (behind(dr, P.x, P.z) < -0.15) { const t = tellerAt(dr); return !!(t && CBZ.cityKeeper && CBZ.cityKeeper.emptyDrawer(t, dr)); }
    const rec = R && R.forBankDrawer ? R.forBankDrawer(dr) : null;
    if (rec && R.grab) return R.grab(rec);
    const r = TL.take(dr, { by: "player", rob: true });
    if (CBZ.cashBags && CBZ.cashBags.payout) CBZ.cashBags.payout(dr._drawX, dr.y || 0, dr._drawZ, r.taken, { onFloor: false });
    else if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(r.taken);
    CBZ.cityBankDrawerAlarm(dr);
    return true;
  };
  // the window somebody can do something about from where he stands
  CBZ.cityBankDrawerReach = function (px, pz, reach, py) {
    const dr = CBZ.cityBankDrawerAt(px, pz, reach, py);
    if (!dr || dr._regSite && dr._regSite.job) return null;
    return behind(dr, px, pz) >= -0.15 || CBZ.cityHasGun && CBZ.cityHasGun() && tellerAt(dr) ? dr : null;
  };
  CBZ.cityBankDrawerAt = function (px, pz, reach, py) {
    const r = reach || 3.0, r2 = r * r;
    let best = null, bd = r2;
    for (let i = 0; i < DRAWERS.length; i++) {
      const dr = DRAWERS[i];
      if (py != null && Math.abs((dr.y || 0) - py) > 2.4) continue;
      const dx = dr._drawX - px, dz = dr._drawZ - pz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = dr; }
    }
    return best;
  };

  let BANK_STATIONS = 0;
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    if (CBZ.CONFIG.BANK_VAULT_V1 === false) return;
    const A = city || CBZ._settlementArena || (CBZ.city && CBZ.city.arena) || null;
    if (!A) return;
    // drop the old generation's breach registrations before the list is
    // wiped, or systems/breach.js keeps aiming charges at vaults that no
    // longer exist (and breachAudit().targets climbs every rebuild).
    if (CBZ.unregisterBreachTarget) for (let i = 0; i < VAULTS.length; i++) {
      if (VAULTS[i]._breachReg) CBZ.unregisterBreachTarget(VAULTS[i]._breachReg);
    }
    VAULTS.length = 0; DRAWERS.length = 0;
    VTALLY.built = VTALLY.breached = VTALLY.blasted = VTALLY.insider = VTALLY.keyed = 0;
    VTALLY.bags = VTALLY.bagged = VTALLY.refused = 0;
    if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("bank", { stations: 0, note: "a teller per window, a manager, a vault guard" });
    const TL = CBZ.cityTill;
    // (the flagship's fixtures are the lobby build's: the dress pass must know
    // which lot that is from the arena it is HANDED, because CBZ.city.arena is
    // not set yet while the world builds. Asking the live arena said "none",
    // and the flagship got the plain town counter drawn through its own.)
    PRIMARY_LOT = primaryBankLot(A);
    const seen = new Set();
    let stations = 0;
    const scan = function (arr) {
      if (!arr) return;
      for (const lot of arr) {
        if (!lot || lot.kind !== "bank" || !lot.building || lot.demolished) continue;
        const key = Math.round(lot.cx) + "," + Math.round(lot.cz);
        if (seen.has(key)) continue; seen.add(key);
        stations += wholly(dressBankLot(lot));
      }
    };
    scan(A.shopLots); scan(A.lots);
    BANK_STATIONS = stations;
    if (CBZ.cityStaffStations) CBZ.cityStaffStations("bank", stations);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }, 90);

  /* A BRANCH THAT IS NOT THE FLAGSHIP (a town's bank) gets the same counter
     and a hall's worth of furniture from the same kit: the marble teller run
     under the opening, the queue, a row of seats, leaflet racks and the
     clock. One merged set, in the shell's own group so it leaves with the
     shell when the town is streamed out. Building-local coordinates.
     Returns true when it drew the counter. */
  function branchFixtures(lot, P, FY) {
    const KIT = CBZ.storeFixtureKit, BK = CBZ.bankKit, b = lot.building;
    if (!KIT || !BK || !b.group || !b.group.isObject3D) return false;
    try {
      const k = KIT.create();
      const yawFront = KIT.yawOf(P.tx, P.tz), s = P.s;
      const yawOut = Math.atan2(s * P.tx, s * P.tz), yawDoor = Math.atan2(-P.inx, -P.inz);
      const at = function (dd, u) { return P.at(dd, P.L(u)); };
      const runs = [[P.lineU0, P.lineU1, P.wins.length]];
      if (P.fx) runs.push([P.fx.u0, P.fx.u1, 1]);
      for (const r of runs) {
        const pc = at(P.cD, (r[0] + r[1]) / 2);
        k.frame(pc.x, FY - 0.1, pc.z, yawFront);
        tellerRun(k, r[1] - r[0], 0.7, r[2]);
        /* THE GLASS IN THE FRAMES. tellerRun draws the brass frame of every
           window and says "the pane itself is city glass", and a branch never
           put one in: an empty frame over the counter you could climb
           straight through to the tellers. A solid pane per window, as the
           flagship hall has, that a shot or a hammer takes out. */
        if (CBZ.cityRegisterGlass) {
          const n = Math.max(1, r[2]), ww = (r[1] - r[0]) / n, gy = (b.group.position && b.group.position.y) || 0;
          const bx = b.group.position ? b.group.position.x : 0, bz = b.group.position ? b.group.position.z : 0;
          for (let w = 0; w < n; w++) {
            const pw0 = at(P.cD, r[0] + (w + 0.5) * ww), len = ww - 0.06;
            try {
              CBZ.cityRegisterGlass(b.group, pw0.x + (b.ox != null ? b.ox : lot.cx) - bx, FY - 0.1 + 1.79 - gy, pw0.z + (b.oz != null ? b.oz : lot.cz) - bz,
                P.alongX ? 0.03 : len, 0.98, P.alongX ? len : 0.03, bx, bz, { view: true, solid: true, oy: gy });
            } catch (e) {}
          }
        }
      }
      // the queue: two belted rows in front of the windows
      const rows = [P.hall1 - 1.5, P.hall1 - 2.6], n = Math.max(3, Math.round((P.lineU1 - P.lineU0) / 1.9) + 1);
      const u0 = P.lineU0 + 0.2, pitch = (P.lineU1 - P.lineU0 - 0.4) / (n - 1);
      k.frame(0, FY, 0, 0);
      for (let r = 0; r < rows.length; r++) {
        let prev = null;
        for (let i = 0; i < n; i++) {
          const p = at(rows[r], u0 + i * pitch);
          BK.stanchion(k, p.x, p.z);
          if (prev && !(r === 1 && i === 1)) BK.belt(k, prev.x, prev.z, p.x, p.z);
          prev = p;
        }
      }
      { const a = at(rows[0], u0 + (n - 1) * pitch), c = at(rows[1], u0 + (n - 1) * pitch); BK.belt(k, a.x, a.z, c.x, c.z);
        const sp = at(rows[1] - 0.45, u0 + pitch * 0.5); BK.signPost(k, sp.x, sp.z, yawDoor); }
      // on the wall beside the windows: the clock and a leaflet rack
      const wallU = P.mid ? (-P.hT + P.lineU0) / 2 : (P.staffDoorU + PLAN_DOOR / 2 + P.lineU0) / 2;
      { const pk = at(P.cD - PLAN_WT / 2, wallU); k.frame(pk.x, FY, pk.z, yawFront); BK.wallClock(k, 2.3, 0.3);
        const pr = at(P.hall1 + 0.02, wallU + 1.1); k.frame(pr.x, FY, pr.z, yawFront); BK.leafletRack(k); }
      const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
      // a collider from a frame-aligned footprint (half sizes along depth / across)
      const solid = function (p, hd, hu, y1) {
        if (!CBZ.colliders) return;
        const hx = P.alongX ? hd : hu, hz = P.alongX ? hu : hd;
        const sc = { minX: ox + p.x - hx, maxX: ox + p.x + hx, minZ: oz + p.z - hz, maxZ: oz + p.z + hz, y0: 0, y1: FY + y1 };
        CBZ.colliders.push(sc);
        (S.cols = S.cols || []).push(sc);
      };
      const lfRect = liftRectOf(b);
      const hitsLift = function (p, hd, hu) {
        if (!lfRect) return false;
        const hx = P.alongX ? hd : hu, hz = P.alongX ? hu : hd;
        return p.x + hx > lfRect.x0 - 0.25 && p.x - hx < lfRect.x1 + 0.25 &&
               p.z + hz > lfRect.z0 - 0.25 && p.z - hz < lfRect.z1 + 0.25;
      };
      // a row of seats on the wall away from the stair
      if (P.hall1 - P.wt > 4.2) {
        const ps = at(P.wt + Math.min(3.0, (P.hall1 - P.wt) / 2), -(P.hT - 0.42));
        if (!hitsLift(ps, 1.0, 0.45)) {
          k.frame(ps.x, FY, ps.z, yawOut);
          const xs = BK.beamSeat(k, 3);
          solid(ps, 0.9, 0.3, 0.5);
          if (CBZ.propRegisterSeat) for (const x of xs) { const wq = k.world(x, 0.03); CBZ.propRegisterSeat(ox + wq.x, FY, oz + wq.z, yawOut, "chair", lot, { cushion: 0.46 }); }
        }
      }
      // the tellers' side of the middle plan: cabinets on the back wall beside
      // the strongroom, and a work desk
      if (P.mid) {
        const back = P.D - P.wt, se = P.stair ? Math.min(Math.abs(P.stair.l0), Math.abs(P.stair.l1)) : P.hT;
        for (let i = 0; i < 3; i++) {
          const u = P.uL + 0.9 + i * 0.95;
          if (u + 0.5 > se - 0.4) break;
          const pc = at(back - 0.25, u);
          if (hitsLift(pc, 0.35, 0.55)) continue;
          k.frame(pc.x, FY, pc.z, yawFront);
          BK.fileCabinet(k, 0.9, i === 2 ? 3 : 4);
          solid(pc, 0.25, 0.46, 1.3);
        }
        const du = Math.min(P.uL + 2.7, se - 1.7);
        if (du > P.uL + 1.2 && back - P.pD > 3.2) {
          const pd = at(P.pD + 1.6, du);
          if (!hitsLift(pd, 0.55, 0.85)) {
            k.frame(pd.x, FY, pd.z, yawFront + Math.PI);
            BK.workDesk(k);
            solid(pd, 0.4, 0.76, 0.76);
          }
        }
      }
      const g2 = new THREE.Group();
      g2.name = "bank-branch-fit";
      k.build(g2);
      b.group.add(g2);
      return true;
    } catch (e) { return false; }
  }

  /* THE BRANCH'S WALLS AND DOORS, for a bank on the full plan (CBZ.bankPlan).
     Drawn through the building's own lbox: solid, sight-blocking, batched with
     the shell. The doors are city/interior_programs.js's hinged leaves, the
     ones a body walking a route opens and that shut behind it. */
  function buildBranch(lot, v, P) {
    const b = lot.building;
    const fy = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const WH = (b.FH > 2.4 ? b.FH : 3.2) - 0.05;
    const BACKW = 0xc6c8c6, STRONG = 0x4a5058;
    const DOORH = 2.15, SOLID = { solid: true, los: true, cast: false };
    // the teller line's wall wears the hall's own wall colour (the shell's
    // graded paint, which lbox must not grade a second time)
    const HALLW = b.wallColor != null ? b.wallColor : 0xd6cfbf;
    const HSOLID = b.wallColor != null ? { solid: true, los: true, cast: false, raw: true } : SOLID;
    const HPLAIN = b.wallColor != null ? { cast: false, raw: true } : { cast: false };
    const L = P.L;
    // a box in the door frame: centre depth dC, across from u0 to u1, y0..y1
    const across = function (dC, thick, u0, u1, y0, y1, hex, o) {
      if (u1 - u0 < 0.06 || y1 - y0 < 0.06) return null;
      const p = P.at(dC, L((u0 + u1) / 2));
      return b.lbox(p.x, (y0 + y1) / 2, p.z, P.alongX ? thick : u1 - u0, y1 - y0, P.alongX ? u1 - u0 : thick, hex, o);
    };
    // ...and one running front to back at a fixed u, from depth d0 to d1
    const deep = function (u, thick, d0, d1, y0, y1, hex, o) {
      if (d1 - d0 < 0.06 || y1 - y0 < 0.06) return null;
      const p = P.at((d0 + d1) / 2, L(u));
      return b.lbox(p.x, (y0 + y1) / 2, p.z, P.alongX ? d1 - d0 : thick, y1 - y0, P.alongX ? thick : d1 - d0, hex, o);
    };
    const hw = PLAN_DOOR / 2, T = PLAN_WT;
    const doors = [];
    const hang = function (dC, u, runAcross, hex, label, swing) {
      const UD = CBZ.cityUnitDoors;
      if (!UD || !UD.freeDoor) return;
      const p = P.at(dC, L(u));
      // (runX: the wall runs along local x. A wall across the building does when the door faces +-z.)
      // HARNESS TRAP: which side `swing` +1 opens to was not checked against the
      // door kit, and these are doors anybody may open (free): staff walk their
      // routes through them and so does the player. A locked staff door wants
      // the kit's secured-door rule taught about bank staff first.
      const runX = runAcross ? !P.alongX : P.alongX;
      try {
        const dr = UD.freeDoor(b, fy, p.x, p.z, runX, PLAN_DOOR - 0.04, DOORH, hex, -1, swing || 1, label, "bank");
        if (dr) doors.push(dr);
      } catch (e) { /* the doorway stays an opening */ }
    };

    // ---- THE TELLER LINE: a wall across the hall with the long opening ------
    const sd = P.staffDoorU, fx = P.fx;
    {
      const openings = [{ u0: sd - hw, u1: sd + hw, door: true }, { u0: P.lineU0, u1: P.lineU1 }];
      if (fx) openings.push({ u0: fx.u0, u1: fx.u1 });
      openings.sort(function (p, q) { return p.u0 - q.u0; });
      let u = -P.hT;
      for (const o of openings) {
        across(P.cD, T, u, o.u0, 0, WH, HALLW, HSOLID);
        if (o.door) across(P.cD, T, o.u0, o.u1, fy + DOORH, WH, HALLW, HSOLID);       // over the staff door
        else across(P.cD, T + 0.1, o.u0, o.u1, 2.51, WH, HALLW, HPLAIN);             // the bulkhead over the windows
        u = o.u1;
      }
      across(P.cD, T, u, P.hT, 0, WH, HALLW, HSOLID);
    }
    hang(P.cD, sd, true, 0x4a3524, "the staff door", 1);
    // a bank without the flagship's lobby build still has its counter under
    // the opening and the hall's furniture (branchFixtures, below)
    if (lot !== PRIMARY_LOT) {
      const runs = [[P.lineU0, P.lineU1]];
      if (fx) runs.push([fx.u0, fx.u1]);
      const kitted = branchFixtures(lot, P, fy + floorFinish());
      for (const r of runs) {
        if (kitted) { across(P.cD, 0.5, r[0] + 0.06, r[1] - 0.06, 0, 0.95, 0x5a4636, { solid: true }); continue; }   // the collider, inside the kit's counter
        across(P.cD, 0.7, r[0], r[1], 0, 1.1, 0x5a4636, { solid: true });
        across(P.cD, 0.78, r[0] - 0.03, r[1] + 0.03, 1.1, 1.15, 0x23392f, { cast: false });
      }
    }
    // ---- THE MIDDLE PLAN'S CASH ROOM: the strip in front of the strongroom,
    //      walled off from the tellers' side, its door in that wall ------------
    if (P.mid) {
      const ldm = P.lobbyDoor;
      deep(P.uL, T, P.cD + T / 2, ldm.d - hw, 0, WH, BACKW, SOLID);
      deep(P.uL, T, ldm.d - hw, ldm.d + hw, fy + DOORH, WH, BACKW, SOLID);
      deep(P.uL, T, ldm.d + hw, P.pD, 0, WH, BACKW, SOLID);
      hang(ldm.d, P.uL, false, 0x59616b, "the cash room door", 1);
      // a liner over the outside wall's windows, the cash room's length
      deep(-(P.hT - 0.1), 0.2, P.cD + T / 2, P.pD, 0, WH, STRONG, SOLID);
      lot._bankDoors = doors;
      return;
    }

    // ---- THE SECURE WALL: no window in it and no door that faces the hall ---
    const ld = P.lobbyDoor, md = P.mgrDoorU;
    const w2end = P.u3 + T / 2;
    across(P.w2, T, -P.hT, md - hw, 0, WH, BACKW, SOLID);
    across(P.w2, T, md - hw, md + hw, fy + DOORH, WH, BACKW, SOLID);                 // over the manager's door
    if (ld.on === "front") {
      across(P.w2, T, md + hw, ld.u - hw, 0, WH, BACKW, SOLID);
      across(P.w2, T, ld.u - hw, ld.u + hw, fy + DOORH, WH, BACKW, SOLID);
      across(P.w2, T, ld.u + hw, w2end, 0, WH, BACKW, SOLID);
    } else across(P.w2, T, md + hw, w2end, 0, WH, BACKW, SOLID);
    hang(P.w2, md, true, 0x4a3524, "the manager's door", 1);
    // ---- the wall beside the stair, with the cash room's door ---------------
    const back = P.D - P.wt;
    if (ld.on === "side") {
      deep(P.u3, T, P.w2 - T / 2, ld.d - hw, 0, WH, BACKW, SOLID);
      deep(P.u3, T, ld.d - hw, ld.d + hw, fy + DOORH, WH, BACKW, SOLID);
      deep(P.u3, T, ld.d + hw, back, 0, WH, BACKW, SOLID);
      hang(ld.d, P.u3, false, 0x59616b, "the cash room door", 1);
    } else {
      deep(P.u3, T, P.w2 - T / 2, back, 0, WH, BACKW, SOLID);
      hang(P.w2, ld.u, true, 0x59616b, "the cash room door", 1);
    }
    // ---- the wall that carries the strongroom's far flank forward: the
    //      manager's office is its own room and has no view of the door --------
    deep(P.u4, T, P.lobby0, P.pD, 0, WH, BACKW, SOLID);
    // ---- the cash room's back wall: a liner over the outside wall's windows -
    across(back - 0.11, 0.18, P.vU1 + 0.15, P.u3 - T / 2, 0, WH, STRONG, SOLID);
    lot._bankDoors = doors;
  }

  /* THE WAY TO THE STRONGROOM DOOR from wherever a member of staff stands, as
     the plan's rooms and doorways (city/keepers.js walks it leg by leg, and a
     body walking a route opens the doors it comes to). World points. */
  function vaultRoute(lot, v, P) {
    const b = lot.building;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    const W = function (dd, u) { const p = P.at(dd, P.L(u)); return { x: ox + p.x, z: oz + p.z }; };
    const ld = P.lobbyDoor, aisle = P.staffAisle;
    return function (px, pz) {
      const lx = px - ox, lz = pz - oz;
      const dp = lx * P.inx + lz * P.inz + P.halfIn, up = (lx * P.tx + lz * P.tz) * P.s;
      const way = [];
      const front = { x: v.x - v.inx * 0.85, z: v.z - v.inz * 0.85 };
      if (P.mid) {
        // the middle plan: the staff door, the strip behind the line, the cash room's door
        if (dp > P.cD && dp < P.pD && up < P.uL) { way.push(front); return way; }
        if (dp < P.cD) {
          if (dp < P.hall1 - 1.3) way.push(W(P.hall1 - 0.85, Math.max(-(P.hT - 0.8), Math.min(P.hT - 0.8, up))));
          way.push(W(P.hall1 - 0.85, P.staffDoorU)); way.push(W(P.cB + 0.7, P.staffDoorU));
        } else if (dp > P.pD - 0.3) way.push(W(P.pD - 0.9, Math.max(up, P.uL + 0.95)));   // from beside the strongroom
        way.push(W(ld.d, P.uL + 0.95)); way.push(W(ld.d, P.uL - 0.95));
        way.push(front);
        return way;
      }
      const inLobby = dp > P.w2 && up > P.u4 && up < P.u3;
      if (inLobby) { way.push(front); return way; }
      let d = dp, u = up;
      if (dp < P.cD) {                                   // the hall: along the front of the line, in through the staff door
        if (dp < P.hall1 - 1.3) way.push(W(P.hall1 - 0.85, Math.max(-(P.hT - 0.8), Math.min(P.hT - 0.8, up))));
        way.push(W(P.hall1 - 0.85, P.staffDoorU)); way.push(W(P.cB + 0.7, P.staffDoorU));
        d = P.cB + 0.7; u = P.staffDoorU;
      } else if (dp > P.w2 && up <= P.u4) {              // the manager's office: out through his door
        // (from behind his desk: round the end of it first)
        const deskD = P.D - P.wt - 2.3;
        if (dp > deskD - 0.2) { way.push(W(dp, P.mgrDoorU + 1.45)); way.push(W(deskD - 1.5, P.mgrDoorU + 1.45)); }
        way.push(W(P.w2 + 0.9, P.mgrDoorU)); way.push(W(P.w2 - 0.9, P.mgrDoorU));
        d = P.w2 - 0.9; u = P.mgrDoorU;
      }
      if (ld.on === "side") {
        if (d < P.w2) {                                  // the staff side: back to the aisle, along it
          if (Math.abs(d - aisle) > 0.4) way.push(W(aisle, u));
          way.push(W(aisle, P.u3 + 0.95));
        }
        way.push(W(ld.d, P.u3 + 0.95)); way.push(W(ld.d, P.u3 - 0.95));
      } else {
        if (Math.abs(d - aisle) > 0.4) way.push(W(aisle, u));
        way.push(W(aisle, ld.u)); way.push(W(P.w2 + 0.95, ld.u));
      }
      way.push(front);
      return way;
    };
  }

  /* ONE BANK: its strongroom and its people (a teller per window, the
     manager, the vault guard). The order-90 pass above runs it over every
     bank the world built; a town bank whose shell is streamed in later
     (city/towngen.js) runs it when its shell stands (CBZ.cityBankDress).
     Returns the stations it posted. */
  let PRIMARY_LOT = null;        // the branch the lobby machinery stands its fixtures in
  function* dressBankLot(lot) {
    const TL = CBZ.cityTill;
    const bL = lot.building;
    let stations = 0;
    const tier = (TL && TL.vaultTier) ? (TL.vaultTier(lot) || "branch") : "branch";
    // THE PLAN FIRST: it says which side of the back wall the strongroom takes
    // (away from the stair core) and how big a door its lobby can swing.
    let plan = null;
    try { plan = CBZ.bankPlan ? CBZ.bankPlan(bL) : null; } catch (e) { plan = null; }
    if (plan) { const IN = CBZ.cityInwardOf(lot); if (IN.inx !== plan.inx || IN.inz !== plan.inz) plan = null; }
    let v = null;
    try {
      // (no plan: the old rule, a hash picks the side. Either way the door is
      // OFF the centreline, so the way to it does not run through the middle
      // of the teller line.)
      const side = (CBZ.hash01 ? CBZ.hash01(lot.cx, lot.cz, "vside") : 0.5) < 0.5 ? -1 : 1;
      v = yield* vaultSteps(lot, { tier: tier, kind: "bank",
                                   name: bL.name || "Meridian Trust",
                                   lat: plan ? plan.vLat : side * 2.2,
                                   rd: plan ? plan.rd : 0, rw: plan ? plan.rw : 0, dw: plan ? plan.dw : 0,
                                   till: { src: lot, point: "vault" } });
    } catch (e) { v = null; }
    if (!v) return 0;
    const fits = !!(plan && typeof bL.lbox === "function"
      && Math.abs(v.rd - plan.rd) < 0.02 && Math.abs(v.lat - plan.vLat) < 0.02 && Math.abs(v.dw - plan.dw) < 0.02);
    const full = fits && !!plan.full, mid = fits && !!plan.mid, planned = full || mid;
    lot._bankPlan = null; yield;
    if (planned) {
      const ox0 = bL.ox != null ? bL.ox : lot.cx, oz0 = bL.oz != null ? bL.oz : lot.cz;
      const draw = function () { buildBranch(lot, v, plan); return 1; };
      try { if (CBZ.interiorBounded) CBZ.interiorBounded(bL, draw, "bank-plan"); else draw(); }
      catch (e) { console.error("[bank plan]", e); }
      // the plan in world terms, for the lobby build, the cameras and the exchange window
      const WP = Object.assign({}, plan, { ox: ox0, oz: oz0, v: v });
      WP.W = function (dd, u) { const p = plan.at(dd, plan.L(u)); return { x: ox0 + p.x, z: oz0 + p.z }; };
      lot._bankPlan = WP;
      v.route = vaultRoute(lot, v, plan);
    }
    // A BANK ON THE SHORT PLAN (a town's, a small shell) has its teller line
    // 1.9 m in front of the strongroom, with the staff gap in line with its
    // door (the flagship's is buildDisplays'). Clipped clear of any reserved
    // stair core / stair mouth / elevator alcove so the counter never seals
    // them off or slices into a side-wall shaft.
    if (!planned && !v.framed && typeof bL.lbox === "function" && lot !== PRIMARY_LOT) {
      const hTanL = Math.abs(v.inx) * ((bL.d / 2) - (bL.wt != null ? bL.wt : 0.4)) + Math.abs(v.inz) * ((bL.w / 2) - (bL.wt != null ? bL.wt : 0.4));
      const ttx = -v.inz, ttz = v.inx;
      const dep = (v.plx * v.inx + v.plz * v.inz) - 1.9;
      const cLen = Math.max(2.6, 2 * hTanL - 1.4), GAPW = 1.7, gl = Math.max(-cLen / 2 + GAPW / 2, Math.min(cLen / 2 - GAPW / 2, v.lat || 0));
      const cuts = [];
      const res = reservedRectsOf(bL);
      for (let ri = 0; ri < res.length; ri++) {
        const q = res[ri];
        const dA = q.x0 * v.inx + q.z0 * v.inz, dB = q.x1 * v.inx + q.z1 * v.inz;
        const d0 = Math.min(dA, dB), d1 = Math.max(dA, dB);
        if (d1 < dep - 0.65 || d0 > dep + 0.65) continue;
        const lA = q.x0 * ttx + q.z0 * ttz, lB = q.x1 * ttx + q.z1 * ttz;
        cuts.push([Math.min(lA, lB) - 0.35, Math.max(lA, lB) + 0.35]);
      }
      const segs = clipIntervals([[-cLen / 2, gl - GAPW / 2], [gl + GAPW / 2, cLen / 2]], cuts);
      for (let si = 0; si < segs.length; si++) {
        const r = segs[si];
        const len = r[1] - r[0];
        if (len < 0.35) continue;
        const lm = (r[0] + r[1]) / 2, cx = v.inx * dep + ttx * lm, cz = v.inz * dep + ttz * lm;
        const cw = Math.abs(ttx) * len + Math.abs(ttz) * 0.7, cd = Math.abs(ttz) * len + Math.abs(ttx) * 0.7;
        const draw = function () { bL.lbox(cx, 0.55, cz, cw, 1.1, cd, 0x5a4636, { solid: true }); return bL.lbox(cx, 1.12, cz, cw + 0.06, 0.05, cd + 0.06, 0xd8d2c4); };
        if (CBZ.interiorBounded) CBZ.interiorBounded(bL, draw, "bank-teller-counter"); else draw();
      }
      // Keep elevators out of the short-plan teller line + 1.2 m staff strip
      const cAx = v.inx * (dep - 0.55) - ttx * hTanL, cAz = v.inz * (dep - 0.55) - ttz * hTanL;
      const cBx = v.inx * (dep + 1.85) + ttx * hTanL, cBz = v.inz * (dep + 1.85) + ttz * hTanL;
      pushKeepClear(bL, { x0: cAx, x1: cBx, z0: cAz, z1: cBz });
    }
    // Re-stamp plan keepClear on bL (if bL was cloned after bankPlan) and
    // invalidate any unbuilt cached liftPick that clashes with bank walls.
    if (plan && plan._keeps) for (let ki = 0; ki < plan._keeps.length; ki++) pushKeepClear(bL, plan._keeps[ki]);
    if (!bL.lift && bL.group && bL.group.userData && bL.group.userData.liftPick && bL.keepClear && bL.keepClear.length) {
      const lr = liftRectOf(bL);
      if (lr && bL.keepClear.some(function (q) { return q && q.x0 != null && rectsOverlap(lr, q, 0.1); })) {
        delete bL.group.userData.liftPick;
      }
    }
    const ox = bL.ox != null ? bL.ox : lot.cx, oz = bL.oz != null ? bL.oz : lot.cz;
    const tx = -v.inz, tz = v.inx;
    const faceHall = Math.atan2(-v.inx, -v.inz);
    // A BANK WHOSE BUILDER DECLARED NO FIT-OUT (a town's: its shop pass skips
    // the bank) stood on a bare slab under a bare slab. The walk-in floor,
    // ceiling and lights are the shop planner's (city/fitout_work.js), the
    // same record buildings.js files for the downtown branch.
    if (CBZ.fitoutDeclare && CBZ.fitoutSiteOf && typeof bL.lbox === "function") {
      const site = CBZ.fitoutSiteOf(bL);
      if (!(site && site.floors && site.floors[0])) {
        const cb = plan && plan.counterBox;
        try {
          CBZ.fitoutDeclare(bL, 0, "shop", CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(bL, 0) : null,
            { kind: "bank", name: bL.name || "Bank", counter: cb ? { x: cb.ccx, z: cb.ccz, w: cb.cw, d: cb.cd } : null,
              door: bL.localDoor || null, flags: {} });
        } catch (e) {}
      }
    }
    // a town bank's clerk (its shell came with a guessed spot) stands at the
    // end of the teller line, never in the middle of the floor
    if (plan && (planned || !plan.full && !plan.mid) && plan.vendor && bL.vendorSpot) {
      const nv = { x: ox + plan.vendor.x, z: oz + plan.vendor.z, face: plan.vendor.face };
      const moved = Math.abs(bL.vendorSpot.x - nv.x) + Math.abs(bL.vendorSpot.z - nv.z) > 0.2;
      bL.vendorSpot = nv;
      // (a clerk the town had already stood on the bare floor walks nowhere:
      // his post is this spot, and the wall that was just built is in his way)
      const cp = bL.vendor;
      if (moved && cp && !cp.dead && cp.pos) {
        cp.pos.x = nv.x; cp.pos.z = nv.z;
        if (cp.group && cp.group.position) { cp.group.position.x = nv.x; cp.group.position.z = nv.z; cp.group.rotation.y = nv.face; }
      }
    }
    // ---- THE PEOPLE. A hall with a counter, a vault and nobody in it is
    // the "stage set" citystaff.js was written to end. These are POSTS —
    // pure data until you are 170 m away — which is the only reason a real
    // rig per teller window is affordable across every bank in the world.
    if (CBZ.CONFIG.BANK_TELLERS_V1 !== false && CBZ.cityStaffPost) {
      // WHERE THE TELLERS STAND. On the full plan: behind the counter at the
      // first and third windows and at the exchange window (the second window
      // is the branch's own clerk's, buildings.js stands him there). On the
      // short plan: a metre in front of the strongroom, behind their counter.
      const spots = [];
      if (planned) {
        // (the full plan keeps its fourth window shut and staffs the exchange)
        const us = [];
        for (let i = 0; i < plan.wins.length; i++) if (i !== 1 && !(full && plan.fx && i === 3)) us.push(plan.wins[i].u);
        if (plan.fx) us.push(plan.fx.u);
        for (const u of us) spots.push(lot._bankPlan.W(plan.cB + 0.4, u));
        // the clerk's own window has a drawer too
        const cw = lot._bankPlan.W(plan.cB + 0.4, plan.wins[1].u);
        const cdr = declareDrawer(lot, 9, cw.x, cw.z);
        if (cdr) {
          const cf = lot._bankPlan.W(plan.cB, plan.wins[1].u);
          cdr.y = v.y;
          cdr.drawerPos = { x: cf.x, y: v.y + floorFinish() + 0.60, z: cf.z, outX: plan.inx, outZ: plan.inz };
          cdr.lot = lot; cdr.spotAt = dealTray(cdr.drawerPos);
          DRAWERS.push(cdr);
        }
      } else {
        const nT = Math.max(2, Math.min(3, Math.round(v.rw / 2.6)));
        for (let i = 0; i < nT; i++) {
          const latT = (nT > 1 ? (i / (nT - 1) - 0.5) : 0) * Math.min(4.2, v.rw - 1.2);
          spots.push({ x: ox + v.plx - v.inx * 1.15 + tx * latT, z: oz + v.plz - v.inz * 1.15 + tz * latT });
        }
      }
      for (let i = 0; i < spots.length; i++) {
        const px = spots[i].x, pz = spots[i].z;
        CBZ.cityStaffPost({
          venue: "bank", id: v.id + ":teller" + i, job: "bank teller",
          archetype: "merchant", x: px, z: pz,
          face: faceHall, pose: "table",
          opts: { wealth: 0.46, outfit: 0x2b3140, aggr: 0.08 },
          after: function (ped) { ped._vaultStaff = v.id; },
        });
        const dr = declareDrawer(lot, i, px, pz);
        if (dr) {
          dr.y = v.y;
          dr.drawerPos = { x: px - v.inx * 0.40, y: planned ? v.y + floorFinish() + 0.60 : 0.70, z: pz - v.inz * 0.40, outX: v.inx, outZ: v.inz };
          dr.lot = lot; if (planned) dr.spotAt = dealTray(dr.drawerPos);
          DRAWERS.push(dr);
        }
        stations++;
      }
      // the officer who can legally open the door: at the desk in his own
      // office on the full plan, at the end of the teller line on the short one
      let mx = ox + v.plx - v.inx * 1.15 + tx * (v.rw * 0.5 + 1.1);
      let mz = oz + v.plz - v.inz * 1.15 + tz * (v.rw * 0.5 + 1.1);
      if (!full && !mid && !v.framed) {
        const hTanM = Math.abs(v.inx) * ((bL.d / 2) - (bL.wt != null ? bL.wt : 0.4)) + Math.abs(v.inz) * ((bL.w / 2) - (bL.wt != null ? bL.wt : 0.4));
        const resM = reservedRectsOf(bL);
        const sideTry = [v.lat <= 0 ? 1 : -1, v.lat <= 0 ? -1 : 1];
        for (let si = 0; si < sideTry.length; si++) {
          const ml = Math.max(-(hTanM - 0.7), Math.min(hTanM - 0.7, (v.lat || 0) + sideTry[si] * (v.rw * 0.5 + 1.1)));
          const lx = v.plx - tx * (v.lat || 0) - v.inx * 1.15 + tx * ml;
          const lz = v.plz - tz * (v.lat || 0) - v.inz * 1.15 + tz * ml;
          const hit = resM.some(function (r) { return lx > r.x0 - 0.35 && lx < r.x1 + 0.35 && lz > r.z0 - 0.35 && lz < r.z1 + 0.35; });
          if (!hit) { mx = ox + lx; mz = oz + lz; break; }
        }
      }
      let mSeat = null;
      if (full) {
        // (his swivel chair behind the desk buildPlannedHall draws: he sits in it)
        const mp = lot._bankPlan.W(plan.D - plan.wt - 1.45, (plan.u4 - plan.hT) / 2); mx = mp.x; mz = mp.z;
        if (lot === PRIMARY_LOT && CBZ.propRegisterSeat) mSeat = CBZ.propRegisterSeat(mx, v.y + floorFinish(), mz, faceHall, "office", lot, { cushion: 0.51 });
      } else if (mid) {
        // behind the line, between the last window and the staff door
        const mp = lot._bankPlan.W(plan.cB + 0.9, Math.min(plan.lineU1 + 1.3, plan.staffDoorU - 1.2)); mx = mp.x; mz = mp.z;
      }
      CBZ.cityStaffPost({
        venue: "bank", id: v.id + ":manager", job: "bank manager",
        archetype: "professional", x: mx, z: mz,
        face: faceHall, seat: mSeat || null, pose: mSeat ? null : "table",
        opts: { wealth: 0.72, outfit: 0x1c2028, aggr: 0.14 },
        /* HE IS THE KEY. Not a quest flag, not a dialogue branch — a real
           inventory row on a real man standing at a real desk, which is
           why every existing way to take something off a person (the dip,
           the corpse, the gun in his back, the hostage grab) opens that
           door without this file knowing any of them exist. */
        after: (function (id, nm) {
          return function (ped) {
            ped._vaultStaff = id;
            if (CBZ.cityKeys && CBZ.cityKeys.givePed) CBZ.cityKeys.givePed(ped, id, "Vault Key, " + nm);
          };
        })(v.id, bL.name || "Meridian Trust"),
      });
      stations++;
      // and the man standing at the door itself. The reserve gets two.
      const nG = tier === "reserve" ? 2 : 1;
      for (let q = 0; q < nG; q++) {
        // beside the door, on the side the leaf does not swing across
        const sdG = (q ? -1 : 1) * (v.hingeSign || 1);
        const gx = ox + v.plx - v.inx * 0.75 + tx * sdG * (v.dw / 2 + 0.75);
        const gz = oz + v.plz - v.inz * 0.75 + tz * sdG * (v.dw / 2 + 0.75);
        CBZ.cityStaffPost({
          venue: "bank", id: v.id + ":guard" + q, job: "vault guard",
          archetype: "security", x: gx, z: gz,
          face: faceHall, pose: "foldarms",
          opts: { wealth: 0.4, outfit: 0x23262c, aggr: 0.55, armed: true, weapon: "Pistol", hp: 150 },
          // THE GUARD ON THE VAULT CARRIES ITS CARD (owner 2026-10-09: guards
          // "guard something... you take their keycard"). The same key row
          // as the manager's, so taking it off his belt (city/roles.js
          // Take card), his body or a gun in his back opens the same door.
          after: function (ped) {
            ped._vaultStaff = v.id;
            if (CBZ.cityKeys && CBZ.cityKeys.givePed) CBZ.cityKeys.givePed(ped, v.id, "Vault Key, " + (bL.name || "Meridian Trust"));
          },
        });
        stations++;
      }
    }
    return stations;
  }
  // a town bank's shell that stood after the order-90 pass (city/towngen.js)
  CBZ.cityBankDress = function (lot) { return wholly(bankDressSteps(lot)); };
  CBZ.cityBankDress.steps = bankDressSteps;
  function* bankDressSteps(lot) {
    if (CBZ.CONFIG.BANK_VAULT_V1 === false || !lot || lot.kind !== "bank" || !lot.building) return 0;
    // a strongroom whose doorway left the scene with a streamed-out shell is
    // not this shell's: let go of it and build the room again
    // HARNESS TRAP: written from core/citystream.js's comments, never watched
    // happen (leave a town until its bank is freed, come back).
    const old = lot._vaultRoom;
    if (old && old.group && !attached(old.group)) { try { CBZ.cityVaultDrop(old); } catch (e) {} }
    if (lot._vaultRoom || performance.now() - lot._dressing < 2e4) return 0;          // (begun and not done yet; a street that was dropped half made begins again)
    let n = 0; lot._dressing = performance.now();
    try { n = yield* dressBankLot(lot); } catch (e) { console.error("[bank late]", e); } finally { lot._dressing = 0; }
    if (n && CBZ.cityStaffStations) CBZ.cityStaffStations("bank", (BANK_STATIONS += n));
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return n;
  }

  /* ---- the vault tick: the swing, the heat glow, and nothing else ------------
     It early-outs on an empty registry, and the visibility gate keeps a city's
     worth of doorways off the draw list until you are near one. */
  /* A TOWN BANK NOBODY DRESSED. city/towngen.js dresses a bank whose shell is
     built LATE (the player came within sight of the parcel), and the order-90
     pass dresses the ones that stood at world build. A town generated with the
     player already standing in it (a spawn, a fast travel) builds its shells
     at once, which is neither: the bank stood as an empty room with a clerk on
     the floor. So every two seconds: a bank lot near the player whose shell
     stands and that has no strongroom is dressed, once. */
  let healT = 0;
  function healBanks(dt) {
    healT -= dt;
    if (healT > 0) return;
    healT = 2.0;
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (!A || !P || !g || g.mode !== "city") return;
    for (const arr of [A.shopLots, A.lots]) {
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const lot = arr[i];
        if (!lot || lot.kind !== "bank" || isBankHostDown(lot, lot.building)) continue;
        const b = lot.building;
        if (!b || typeof b.lbox !== "function" || !b.group || lot._bankTried === b.group) continue;
        if (lot._vaultRoom && (!lot._vaultRoom.group || attached(lot._vaultRoom.group))) continue;
        if (Math.abs(lot.cx - P.pos.x) > 260 || Math.abs(lot.cz - P.pos.z) > 260) continue;
        lot._bankTried = b.group;                      // once per shell
        // as a streamed job over the parcel where the engine streams: what the
        // dress registers (walls, colliders, doors) then leaves with the place
        const hw = (b.w || 20) / 2 + 6, hd = (b.d || 20) / 2 + 6;
        const run = function () { CBZ.cityBankDress(lot); };
        if (CBZ.sliceAt) CBZ.sliceAt({ minX: lot.cx - hw, maxX: lot.cx + hw, minZ: lot.cz - hd, maxZ: lot.cz + hd }, run, { name: "bank dress" });
        else run();
      }
    }
  }
  CBZ.onUpdate(38.45, function (dt) {
    installVaultBlastWrap();       // cheap idempotent re-check (load order + hot reload)
    healBanks(dt);
    if (!VAULTS.length && !SAFES.length) return;
    if (!g || !econOn()) return;
    const P = CBZ.player;
    const px = P ? P.pos.x : 0, pz = P ? P.pos.z : 0;
    for (let i = VAULTS.length - 1; i >= 0; i--) {
      const v = VAULTS[i];
      if (isBankHostDown(v.lot, v.lot && v.lot.building, v.group)) {
        CBZ.cityVaultDrop(v);
        continue;
      }
      // (and as long as it can be seen from further off: through the hole in the wall, from the roof across the road)
      const near = Math.abs(v.x - px) < 70 && Math.abs(v.z - pz) < 70 || !!(v.group && v.group.visible && CBZ.unseen && !CBZ.unseen({ x: v.x, y: v.y, z: v.z, r: 3, h: 3 }));
      if (v.group && v.group.visible !== near) v.group.visible = near;
      if (!near) {
        if (v.stock && pastClear(v.stock)) {
          delete vaultRecords(v)[v.id];
          v.stock = null; v.open = v.breached = v.bagsOut = false;
          v.hp = v.hp0;
          v.bags.length = 0;
          v.cashMesh.visible = false;
          if (v.walls) v.walls.forEach(CBZ.boxWork.redraw);
          CBZ.boltwork.shut(v);
          if (CBZ.colliders && !CBZ.colliders.includes(v.col)) {
            CBZ.colliders.push(v.col);
            CBZ.markCollidersDirty?.();
          }
        }
        continue;
      }
      if (v.opening > 0) CBZ.boltwork.tick(v, dt);
      // the door heats where the charges went off — the same read the old
      // drill glow gave, now driven by real damage instead of a timer.
      if (v.glow > 0 && v.doorMat && v.doorMat.emissive) {
        if (v.open) v.glow = Math.max(0, v.glow - dt * 0.35);
        const a = v.glow;
        try { v.doorMat.emissive.setRGB(0.42 * a, 0.13 * a, 0); } catch (e) {}
      }
    }
    // a safe door's swing: the same eased arc, a lighter door
    for (let i = 0; i < SAFES.length; i++) {
      const sf = SAFES[i];
      if (sf.opening > 0 && sf.pivot) CBZ.boltwork.tick(sf, dt);
    }
    if (SAFES.length) safeRelock(px, pz);
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    if (S.built && (matchLotHost(S.lot, lot, b, realB) || isBankHostDown(S.lot, S.lot && S.lot.building, S.group))) {
      dropBankLobby();
      if (paperUp()) paperDown();
    }
    for (let i = VAULTS.length - 1; i >= 0; i--) {
      const v = VAULTS[i];
      if (matchLotHost(v.lot, lot, b, realB) || isBankHostDown(v.lot, v.lot && v.lot.building, v.group)) {
        CBZ.cityVaultDrop(v);
      }
    }
    for (let i = SAFES.length - 1; i >= 0; i--) {
      const sf = SAFES[i];
      if (matchLotHost(sf.lot, lot, b, realB) || isBankHostDown(sf.lot, sf.lot && sf.lot.building, sf.group)) {
        CBZ.citySafeDrop(sf);
      }
    }
    for (let i = STORE_SITES.length - 1; i >= 0; i--) {
      const st = STORE_SITES[i];
      if (matchLotHost(st.lot, lot, b, realB) || isBankHostDown(st.lot, st.lot && st.lot.building, st.parent)) {
        if (st.sf) CBZ.citySafeDrop(st.sf);
        if (st.lot && st.lot._realSafe === st.sf) st.lot._realSafe = null;
        if (st.lot && st.lot._safeSite === st) st.lot._safeSite = null;
        st.sf = null; STORE_SITES.splice(i, 1);
      }
    }
  });

  /* THE RATCHET (CLAUDE.md BLOCK LAW #5). `refused` is the honest failure of a
     room-in-a-building system — a bank whose floorplate cannot hold a
     strongroom you can stand in — and it may only ever go DOWN. `rooms` and
     `bagged` print beside it so a "fix" that simply stops building vaults
     cannot pass, and `holds`/`reserveHolds` are what make the owner's
     "10s or 100s of millions" a measurement rather than a claim. */
  CBZ.vaultAudit = function () {
    let open = 0, shut = 0, holds = 0, bricks = 0, reserveHolds = 0, hi = 0;
    const byTier = {};
    for (let i = 0; i < VAULTS.length; i++) {
      const v = VAULTS[i];
      byTier[v.tier] = (byTier[v.tier] | 0) + 1;
      bricks += v.bricks || 0;
      if (v.open) open++; else shut++;
      const h = vaultHolds(v).amount || 0;
      holds += h;
      if (h > hi) hi = h;
      if (v.tier === "reserve") reserveHolds = h;
    }
    const CB = CBZ.cashBags;
    return {
      rooms: VAULTS.length, byTier: byTier, open: open, shut: shut,
      refused: VTALLY.refused, built: VTALLY.built,
      breached: VTALLY.breached, blasted: VTALLY.blasted, insider: VTALLY.insider,
      openedByKey: VTALLY.keyed,
      bagsSpawned: VTALLY.bags, valueBagged: VTALLY.bagged,
      bagsLive: CB ? CB.count() : 0,
      holds: Math.round(holds), biggest: Math.round(hi), reserveHolds: Math.round(reserveHolds),
      shelfBricks: bricks, drawers: DRAWERS.length,
      hpBranch: VHP.branch, hpReserve: VHP.reserve,
    };
  };

  // ---- public storefront hook (contract [F]) + harness handles ----------------
  // is the bank live for this lot? interact.js feature-detects this to suppress
  // the dumb generic "Shop here" vendor verb when the branch self-prompts.
  CBZ.cityBankLive = function (lot) { return !!(S.built && S.lot && (!lot || lot === S.lot)); };
  CBZ.cityBankLot = function () { return (S.built && S.lot) || null; };
  // what is in the lobby machine right now (and what it holds when full) —
  // one read for a UI, a marker, or anybody who wants to crack it open.
  CBZ.cityBankATM = function () {
    const box = (S.built && S.lot) ? atmCassette() : null;
    if (!box) return null;
    atmService(box);
    const h = CBZ.cityTill.holds(box, {});
    return { holds: h.amount, of: box._atmOf, name: h.name };
  };
  // headless/harness handles for the in-world actions
  CBZ.cityBankDeposit = function () { return deposit(null); };
  CBZ.cityBankWithdraw = function (amt) { return withdraw(amt || 500, null); };
  // the loan officer's desk (tools): his post, the seats, the sheet in your hand
  CBZ.cityBankDesk = function () { return { officer: S.officer, client: S.clientSeat, paper: PAPER.kind, amt: LOAN.amt, term: LOAN.term, signed: LOAN.signed }; };
  CBZ.cityBankApply = function (amt, term, purpose) {
    purpose = purpose || "personal";
    const o = offer(purpose, amt, {});
    if (!o.approved) return null;
    o.purpose = purpose; if (term) { o.termTicks = term; o.payment = paymentFor(o.principal, o.rate, term); }
    return take(o);
  };
})();
