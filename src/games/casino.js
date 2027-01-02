/* ============================================================
   games/casino.js — THE GOLDEN ACE, as a GAME PACKAGE.

   The reference package for core/packages.js: proves a whole venue
   game can live on the engine with zero engine forks. The standalone
   design draft (games/casino.html) was deleted 2026-09-27; its rules
   and math live on here, and THIS file is what ships in the city. Rules are identical:
     blackjack  6-deck shoe, dealer stands all 17s, BJ pays 3:2,
                double any two, split once (aces get one card)
     roulette   European single zero, true wheel order, straight 35:1,
                even-money 1:1, dozens/columns 2:1, zero kills outside
     slots      3 reels x 22 stops, exact 90.8% RTP by enumeration
   Economy: chips are PACKAGE state (persisted); cash is REAL city
   money — the cage converts (#6b faucet/sink). The shark fronts
   chips against a marker; the cage pays him first. Comps at 3 wins.
   WHY per object: cage=only chips play · tables/wheel/slots=the games
   · booth=bust recovery · pit boss=the house watches · bar comp=hot
   streak. Decor with no job: none.
   Interiors: order-88 claim marks the flagship casino lot; the
   city/casino.js dresser keeps the exterior and skips the interior.
   NO PANEL. You play standing at the thing: a table or a machine is a
   STATION with its verbs on it (deal, hit, stand, a bet on red, pull), the
   dealer is a person who says the count, your bet is chips on the felt and
   your stack sits by your hand. Every town casino's tables and machines
   (city/casino.js) are stations of this same game. The cage and the Shark
   are people you ask.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;

  /* ---------------- pure rules (identical to games/casino.html) ---------- */
  const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const RED_SET = {}; [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].forEach((n) => { RED_SET[n] = 1; });
  const SLOT_STRIP = ["CHR", "LEM", "BAR", "ORN", "CHR", "BELL", "LEM", "CHR", "ORN", "SEV", "LEM", "CHR", "BELL", "ORN", "LEM", "BAR", "CHR", "BELL", "ORN", "LEM", "DIA", "CHR"];
  const LIMITS = { BJ_MIN: 25, BJ_MAX: 1000, RL_MAX: 500, SLOT_BETS: [5, 10, 25], LOAN_GIVE: 300, LOAN_OWE: 450, COMP_STREAK: 3 };

  function handValue(cards) {
    let s = 0, ace = 0;
    for (const c of cards) {
      if (c.r === "A") { s += 1; ace = 1; }
      else if (c.r === "J" || c.r === "Q" || c.r === "K") s += 10;
      else s += parseInt(c.r, 10);
    }
    let soft = false;
    if (ace && s + 10 <= 21) { s += 10; soft = true; }
    return { v: s, soft };
  }
  function isNatural(cards) { return cards.length === 2 && handValue(cards).v === 21; }
  function settleBJ(hand, dealer, bet, naturalEligible) {
    const pv = handValue(hand).v, dv = handValue(dealer).v;
    if (pv > 21) return 0;
    if (naturalEligible && isNatural(hand)) return isNatural(dealer) ? bet : bet + bet * 1.5;
    if (isNatural(dealer)) return 0;
    if (dv > 21 || pv > dv) return bet * 2;
    if (pv === dv) return bet;
    return 0;
  }
  function rlPayout(bets, n) {
    let ret = 0; const red = !!RED_SET[n];
    for (const k in bets) {
      const amt = bets[k]; if (!amt) continue;
      if (k[0] === "n") { if (parseInt(k.slice(1), 10) === n) ret += amt * 36; continue; }
      if (n === 0) continue;
      if (k === "red" && red) ret += amt * 2;
      else if (k === "black" && !red) ret += amt * 2;
      else if (k === "even" && n % 2 === 0) ret += amt * 2;
      else if (k === "odd" && n % 2 === 1) ret += amt * 2;
      else if (k === "low" && n <= 18) ret += amt * 2;
      else if (k === "high" && n >= 19) ret += amt * 2;
      else if (k === "dz1" && n <= 12) ret += amt * 3;
      else if (k === "dz2" && n >= 13 && n <= 24) ret += amt * 3;
      else if (k === "dz3" && n >= 25) ret += amt * 3;
      else if (k === "col1" && n % 3 === 1) ret += amt * 3;
      else if (k === "col2" && n % 3 === 2) ret += amt * 3;
      else if (k === "col3" && n % 3 === 0) ret += amt * 3;
    }
    return ret;
  }
  function slotPay(a, b, c) {
    const ch = [a, b, c].filter((s) => s === "CHR").length;
    if (a === b && b === c) return { DIA: 500, SEV: 250, BAR: 40, BELL: 20, ORN: 12, LEM: 8, CHR: 6 }[a] || 0;
    if (ch === 2) return 2;
    if (ch === 1 && a === "CHR") return 1;
    return 0;
  }
  function slotRTP() {
    const N = SLOT_STRIP.length; let total = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++)
      total += slotPay(SLOT_STRIP[i], SLOT_STRIP[j], SLOT_STRIP[k]);
    return total / (N * N * N);
  }

  /* ---------------- session state ---------------------------------------- */
  let C = null;          // ctx: the flagship's once it is built, a venue-less one before that
  let V = null;          // flagship venue 3D refs {bj:[], rl, slots:[], npcs, cast}
  let S = null;          // persisted bag: {chips, debt, streak, stats}
  const THREE = window.THREE;
  function ctx() { return C || (C = CBZ.games.hubCtx("casino")); }
  function bag() {
    if (S) return S;
    S = ctx().state(() => ({ chips: 0, debt: 0, streak: 0, stats: { hands: 0, spins: 0, pulls: 0, biggestWin: 0, drinks: 0 } }));
    return S;
  }
  function save() { ctx().saveState(); }
  function fmt(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function cash() { return (CBZ.game && CBZ.game.cash) || 0; }
  function winStreak(profit) {
    const s = bag();
    if (profit > 0) { s.streak++; if (profit > s.stats.biggestWin) s.stats.biggestWin = profit; if (s.streak === LIMITS.COMP_STREAK) pitBossBark("hot"); }
    else if (profit < 0) s.streak = 0;
    save();
  }
  function bustWatch() {
    const s = bag();
    if (s.chips >= 5 || cash() >= 15) return;
    pitBossBark("cold");
  }
  // a label that prints as written (city/verbword.js would cut it to its verb)
  function asIs(s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; }

  /* ======================= STATIONS =======================================
     OWNER: "No dashboards are needed. Everything can be existing."

     This game used to be played in an HTML panel at the bottom of the screen
     (a "floor" hub of buttons, a blackjack panel of +$5 / DEAL / HIT pills, a
     37-cell roulette grid of spans, a slots panel, a cage panel, a loan
     panel). The cards, chips, wheel and reels were already real; only the
     player's hands were on a panel. Now a STATION is a thing on a casino
     floor you stand at: a blackjack table, a roulette table, a slot machine.
     What you can do there is on the thing itself (city/interactions.js: E,
     I J K L, the wheel, a tap), the dealer says the count out loud, your
     bet is chips on the felt, and what you have left is the stack in front
     of you.

     A station: { kind "bj"|"rl"|"sl", x, y (floor), z, yaw, lot?, cast?,
     wheel?, reels? }. yaw's local +Z is the players' side (the fixture frame
     city/casino.js builds every table in), so one set of felt coordinates
     serves the Golden Ace and every town casino. */
  const STATIONS = [];                    // the flagship's (town ones live on city/casino.js's records)
  const NAME = { bj: "Blackjack", rl: "Roulette", sl: "Lucky 7s" };
  const STAND = { bj: 1.3, rl: 1.5, sl: 0.8 };    // how far out on the players' side you stand
  const REACH = { bj: 1.6, rl: 1.8, sl: 0.7 };
  function w2(st, lx, lz) { const c = Math.cos(st.yaw), s = Math.sin(st.yaw); return { x: st.x + lx * c + lz * s, z: st.z - lx * s + lz * c }; }
  function prep(st) {
    if (st._prep) return st;
    st._prep = true;
    const p = w2(st, 0, STAND[st.kind]);
    st.sx = p.x; st.sz = p.z;
    st.pos = { x: st.x, y: st.y + (st.kind === "sl" ? 1.3 : 1.0), z: st.z };   // where its card hangs
    return st;
  }
  function stationAt(px, pz, py) {
    let best = null, bd = 1e9;
    const scan = function (list) {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const st = prep(list[i]);
        if (Math.abs(st.y - py) > 2.2) continue;
        const r = REACH[st.kind], dx = st.sx - px, dz = st.sz - pz, d = dx * dx + dz * dz;
        if (d < r * r && d < bd) { bd = d; best = st; }
      }
    };
    scan(STATIONS); scan(CBZ._casinoTables); scan(CBZ._casinoSlots);
    return best;
  }
  // the thing a round's cards and chips are laid on: a group in the table's own frame
  function stGroup(st) {
    const root = CBZ.scene;
    if (st.grp && st.grp.parent === root) return st.grp;
    if (st.left) { st.left.job.off(); stGone(st.left); st.left = null; }      // (back at a table he had left: what is laid now lies where that lay)
    st.grp = new THREE.Group(); st.grp.name = "casino-play";
    st.grp.position.set(st.x, st.y, st.z); st.grp.rotation.y = st.yaw;
    st.cards = new THREE.Group(); st.chips = new THREE.Group(); st.rack = new THREE.Group();
    st.grp.add(st.cards); st.grp.add(st.chips); st.grp.add(st.rack);
    st.dolly = null; st.face = null;
    root.add(st.grp);
    return st.grp;
  }
  function empty(grp) {
    if (!grp) return;
    while (grp.children.length) { const m = grp.children[0]; grp.remove(m); if (m.material && m.material._own) m.material.dispose(); }
  }
  function stGone(q) { empty(q.cards); empty(q.chips); empty(q.rack); if (q.grp.parent) q.grp.parent.remove(q.grp); }
  // he has left the table: his chips and the cards lie there until nobody sees them go
  function stLeave(st) {
    if (!st.grp || st.kind === "sl" || !CBZ.unseen) { stDrop(st); return; }
    const q = { grp: st.grp, cards: st.cards, chips: st.chips, rack: st.rack, job: null };
    st.grp = st.cards = st.chips = st.rack = st.dolly = st.face = null;
    q.job = CBZ.unseen({ x: st.x, z: st.z, y: st.y + 0.8, r: 1.3, h: 0.3 }, function () { stGone(q); if (st.left === q) st.left = null; });
    if (!q.job.done) st.left = q;
  }
  function stDrop(st) {
    if (st.left) { st.left.job.off(); stGone(st.left); st.left = null; }
    if (!st.grp) return;
    empty(st.cards); empty(st.chips); empty(st.rack);
    if (st.face) { st.face.tex.dispose(); st.face.m.material.dispose(); st.face.m.geometry.dispose(); }
    if (st.grp.parent) st.grp.parent.remove(st.grp);
    st.grp = st.cards = st.chips = st.rack = st.dolly = st.face = null;
  }

  /* ---- who is working the table ---- */
  function staffPed(x, z, re, r) {
    const peds = CBZ.cityPeds || [];
    let best = null, bd = r * r;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || (p.ko || 0) > 0 || !p.pos || !re.test(String(p.job || ""))) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function scared(p) { return !!(p && (p.dead || p.surrender || p.poseHandsUp || p.rage || p._keepFree || p.state === "flee")); }
  // the person dealing at this table right now (null: nobody, so no game). A
  // town table's croupier is a posted body found by where he stands; looked
  // up at most twice a second.
  function dealerOf(st) {
    if (st.kind === "sl") return null;
    if (st.cast) {
      const h = V && V.cast && V.cast[st.cast];
      return h && !scared(h.ped) ? h : null;
    }
    const t = (CBZ.now || 0);
    if (st._dealAt != null && t - st._dealAt < 500) return st._deal;
    const d = w2(st, 0, st.kind === "rl" ? -0.95 : -0.85);
    const p = staffPed(d.x, d.z, /croupier|dealer/i, 2.2);
    st._dealAt = t; st._deal = p && !scared(p) ? p : null;
    return st._deal;
  }
  function sayOf(who, line, secs) {
    if (!who || !line) return;
    if (typeof who.say === "function") { who.say(line, secs || 2.8); return; }
    if (CBZ.citySay) { try { CBZ.citySay(who, line, null, { secs: secs || 2.8, force: true }); } catch (e) {} }
  }
  function tell(st, line, secs) { if (st) sayOf(dealerOf(st), line, secs); }
  function staffSay(tag, line) { sayOf(V && V.cast && V.cast[tag], line, 2.8); }

  /* ======================= BLACKJACK ====================================== */
  const SUITS = ["♠", "♥", "♦", "♣"];
  const CARD_WORD = { A: "an ace", 2: "a two", 3: "a three", 4: "a four", 5: "a five", 6: "a six", 7: "a seven", 8: "an eight", 9: "a nine", 10: "a ten", J: "a jack", Q: "a queen", K: "a king" };
  const STAKES = [25, 50, 100, 250, 500, 1000];
  let SHOE = [];
  function buildShoe() {
    SHOE = [];
    const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
    for (let d = 0; d < 6; d++) for (let s = 0; s < 4; s++) for (let r = 0; r < 13; r++) SHOE.push({ r: ranks[r], s });
    for (let i = SHOE.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = SHOE[i]; SHOE[i] = SHOE[j]; SHOE[j] = t; }
  }
  function draw() { if (SHOE.length < 78) { buildShoe(); tell(BJ.st, "Fresh shoe."); } return SHOE.pop(); }
  // phase: bet (nothing dealt) | deal (cards in the air) | player | dealer | done
  const BJ = { phase: "bet", st: null, hands: [], act: 0, dealer: [], dealerMeshes: [], stake: LIMITS.BJ_MIN, splitDone: false };
  function bjIdle() { return BJ.phase === "bet" || BJ.phase === "done"; }
  function bjTurn(st) { return BJ.st === st && BJ.phase === "player"; }
  function bjHand() { return BJ.hands[BJ.act]; }
  function handWord(cards) { const hv = handValue(cards); return (hv.soft && hv.v < 21 ? "soft " : "") + hv.v; }
  function stakeStep(dir) {
    const i = STAKES.indexOf(BJ.stake), cap = Math.min(LIMITS.BJ_MAX, bag().chips);
    if (dir > 0) { for (let k = Math.max(0, i + 1); k < STAKES.length; k++) if (STAKES[k] > BJ.stake) return STAKES[k] <= cap ? STAKES[k] : BJ.stake; return BJ.stake; }
    for (let k = STAKES.length - 1; k >= 0; k--) if (STAKES[k] < BJ.stake) return STAKES[k];
    return BJ.stake;
  }
  function bjDeal(st) {
    const s = bag();
    if (!bjIdle()) return;
    if (BJ.st && BJ.st !== st) clearRound(BJ.st);
    BJ.st = st;
    if (s.chips < BJ.stake) {
      if (s.chips >= LIMITS.BJ_MIN) { BJ.stake = stakeStep(-1); tell(st, "You haven't the chips for that. " + fmt(BJ.stake) + "?"); }
      else tell(st, "Chips play here. The cage sells them.");
      return;
    }
    s.chips -= BJ.stake; save();
    BJ.phase = "deal"; BJ.act = 0; BJ.splitDone = false;
    BJ.hands = [{ cards: [], bet: BJ.stake, done: false, meshes: [] }];
    BJ.dealer = []; BJ.dealerMeshes = [];
    clearRound(st);
    BJ.hands[0].cards.push(draw()); putCard(st, 0, BJ.hands[0].cards[0], true, 60);
    BJ.dealer.push(draw()); putCard(st, "D", BJ.dealer[0], true, 340);
    BJ.hands[0].cards.push(draw()); putCard(st, 0, BJ.hands[0].cards[1], true, 620);
    BJ.dealer.push(draw()); putCard(st, "D", BJ.dealer[1], false, 900);
    betChips(st, BJ.stake); rack(st);
    s.stats.hands++;
    setTimeout(() => {
      if (BJ.st !== st || BJ.phase !== "deal") return;
      const up = BJ.dealer[0], upTen = handValue([up]).v === 10 || up.r === "A";
      if (upTen && isNatural(BJ.dealer)) { bjFinish(true, false, true); return; }
      if (isNatural(BJ.hands[0].cards)) { bjFinish(false, false, true); return; }
      BJ.phase = "player";
      tell(st, "You have " + handWord(BJ.hands[0].cards) + ". I'm showing " + CARD_WORD[up.r] + ".");
    }, 1150);
  }
  function bjHit() {
    const st = BJ.st, h = bjHand(); if (!h || BJ.phase !== "player") return;
    h.cards.push(draw()); putCard(st, BJ.act, h.cards[h.cards.length - 1], true, 0);
    const v = handValue(h.cards).v;
    if (v > 21) { tell(st, v + ". Too many."); h.done = true; bjNext(); }
    else tell(st, handWord(h.cards) + ".");
  }
  function bjStand() { if (BJ.phase !== "player") return; bjHand().done = true; bjNext(); }
  function canDouble() { const h = bjHand(); return !!h && h.cards.length === 2 && bag().chips >= h.bet; }
  function bjDouble() {
    const s = bag(), h = bjHand();
    if (BJ.phase !== "player" || !canDouble()) return;
    s.chips -= h.bet; h.bet *= 2; save();
    betChips(BJ.st, BJ.hands.reduce((a, x) => a + x.bet, 0)); rack(BJ.st);
    h.cards.push(draw()); putCard(BJ.st, BJ.act, h.cards[h.cards.length - 1], true, 0);
    tell(BJ.st, "Doubled. " + handValue(h.cards).v + ".");
    h.done = true; BJ.phase = "deal"; setTimeout(function () { BJ.phase = "player"; bjNext(); }, 400);
  }
  function canSplit() {
    const h = BJ.hands[0];
    return !!h && !BJ.splitDone && BJ.hands.length === 1 && h.cards.length === 2 &&
      handValue([h.cards[0]]).v === handValue([h.cards[1]]).v && bag().chips >= h.bet;
  }
  function bjSplit() {
    const s = bag(), h = BJ.hands[0], st = BJ.st;
    if (BJ.phase !== "player" || !canSplit()) return;
    s.chips -= h.bet; save(); BJ.splitDone = true;
    const moved = h.cards.pop();
    BJ.hands.push({ cards: [moved], bet: h.bet, done: false, meshes: [] });
    splitCard(st);
    betChips(st, h.bet * 2); rack(st);
    const aces = h.cards[0].r === "A";
    BJ.phase = "deal";
    [0, 1].forEach((hi) => {
      setTimeout(() => { const hh = BJ.hands[hi]; hh.cards.push(draw()); putCard(st, hi, hh.cards[1], true, 0); if (aces) hh.done = true; }, 350 + hi * 350);
    });
    setTimeout(() => {
      BJ.phase = "player";
      if (aces) bjNext(); else { BJ.act = 0; tell(st, "Two hands. First one, " + handWord(BJ.hands[0].cards) + "."); }
    }, 1100);
  }
  function bjNext() {
    if (BJ.act < BJ.hands.length - 1 && !BJ.hands[BJ.act + 1].done) {
      BJ.act++;
      tell(BJ.st, "Second hand, " + handWord(bjHand().cards) + ".");
      return;
    }
    const anyLive = BJ.hands.some((h) => handValue(h.cards).v <= 21);
    bjFinish(false, !anyLive, false);
  }
  function bjFinish(dealerNatural, allBusted, skipDraw) {
    const st = BJ.st;
    BJ.phase = "dealer";
    turnHole();
    let delay = 700;
    if (!dealerNatural && !allBusted && !skipDraw) {
      (function loop() {
        if (handValue(BJ.dealer).v < 17) {
          setTimeout(() => { BJ.dealer.push(draw()); putCard(st, "D", BJ.dealer[BJ.dealer.length - 1], true, 0); loop(); }, delay);
          delay = 560; return;
        }
        setTimeout(bjSettle, delay + 260);
      })();
    } else setTimeout(bjSettle, 820);
  }
  function bjSettle() {
    const st = BJ.st;
    BJ.phase = "done";
    const s = bag(), naturalOK = BJ.hands.length === 1 && !BJ.splitDone;
    let totalBet = 0, totalRet = 0; const lines = [];
    BJ.hands.forEach((h, i) => {
      totalBet += h.bet;
      const ret = settleBJ(h.cards, BJ.dealer, h.bet, naturalOK);
      totalRet += ret;
      const pv = handValue(h.cards).v, dv = handValue(BJ.dealer).v;
      let tag;
      if (pv > 21) tag = "bust";
      else if (naturalOK && isNatural(h.cards) && !isNatural(BJ.dealer)) tag = "Blackjack, pays three to two";
      else if (isNatural(BJ.dealer) && !isNatural(h.cards)) tag = "dealer has blackjack";
      else if (dv > 21) tag = "dealer busts on " + dv;
      else tag = pv > dv ? pv + " beats " + dv : (pv === dv ? "push on " + pv : dv + " beats " + pv);
      lines.push((BJ.hands.length > 1 ? (i ? "Second hand, " : "First hand, ") : "") + tag);
    });
    s.chips += totalRet;
    const profit = totalRet - totalBet;
    winStreak(profit); save();
    let line = lines.join(". ") + ".";
    line = line.charAt(0).toUpperCase() + line.slice(1);
    if (totalRet > 0 && profit !== 0) line += " " + fmt(totalRet) + " to you.";
    tell(st, line, 3.4);
    // the bet leaves the spot: paid into your stack, or raked
    if (st && st.chips) empty(st.chips);
    rack(st);
    if (CBZ.sfx && profit > 0) CBZ.sfx("coin");
    bustWatch();
  }

  /* ======================= ROULETTE ======================================= */
  const RL = { st: null, bets: {}, unit: 25, num: 17, spinning: false, hist: [] };
  const UNITS = [5, 25, 100];
  function rlStake() { let s = 0; for (const k in RL.bets) s += RL.bets[k]; return s; }
  function rlPlace(st, key) {
    if (RL.spinning) return;
    if (RL.st !== st) {
      if (RL.st && rlStake()) { tell(st, "You've money down at another wheel."); return; }
      RL.st = st;
    }
    const s = bag(), amt = Math.min(RL.unit, s.chips);
    if (amt <= 0) { tell(st, "No chips, no bet. The cage sells them."); return; }
    if (rlStake() + amt > LIMITS.RL_MAX) { tell(st, "Table limit is $" + LIMITS.RL_MAX + "."); return; }
    s.chips -= amt; RL.bets[key] = (RL.bets[key] || 0) + amt; save();
    layoutChips(st); rack(st);
    if (CBZ.sfx) CBZ.sfx("coin");
  }
  function rlClear(st) {
    if (RL.spinning || RL.st !== st || !rlStake()) return;
    bag().chips += rlStake(); RL.bets = {}; save();
    layoutChips(st); rack(st);
  }
  function rlSpin(st) {
    if (RL.spinning || RL.st !== st) return;
    if (!rlStake()) { tell(st, "Place your bets."); return; }
    RL.spinning = true; bag().stats.spins++; save();
    tell(st, "No more bets.");
    if (st.dolly) st.dolly.visible = false;
    const outcome = Math.floor(Math.random() * 37);
    spinWheel(st, outcome, () => rlSettle(st, outcome));
  }
  function rlSettle(st, n) {
    const s = bag(), stake = rlStake(), ret = rlPayout(RL.bets, n);
    s.chips += ret; RL.bets = {};
    const profit = ret - stake;
    RL.hist.unshift(n); if (RL.hist.length > 9) RL.hist.pop();
    winStreak(profit); save();
    tell(st, n + (n === 0 ? ", green" : (RED_SET[n] ? ", red" : ", black")) + "." + (ret > 0 ? " Paying " + fmt(ret) + "." : ""), 3.2);
    RL.spinning = false;
    layoutChips(st); placeDolly(st, n); rack(st);
    if (CBZ.sfx && ret > 0) CBZ.sfx("coin");
    bustWatch();
  }

  /* ======================= SLOTS ========================================== */
  const SL = { st: null, bet: 5, spinning: false, last: null };
  function slPull(st) {
    if (SL.spinning) return;
    const s = bag();
    SL.st = st;
    if (s.chips < SL.bet) { SL.last = null; slotFace(st, "NO CREDIT"); if (CBZ.sfx) CBZ.sfx("empty"); return; }
    s.chips -= SL.bet; s.stats.pulls++; save();
    SL.spinning = true; SL.last = null; slotFace(st);
    const stops = [Math.floor(Math.random() * 22), Math.floor(Math.random() * 22), Math.floor(Math.random() * 22)];
    spinReels(st, stops, () => slSettle(st, stops));
  }
  function slSettle(st, stops) {
    const s = bag(), syms = stops.map((k) => SLOT_STRIP[k]);
    const mult = slotPay(syms[0], syms[1], syms[2]), win = mult * SL.bet;
    SL.last = { syms, win };
    if (win > 0) { s.chips += win; if (CBZ.sfx) CBZ.sfx("coin"); }
    winStreak(win - SL.bet); save();
    SL.spinning = false;
    slotFace(st);
    bustWatch();
  }

  /* ======================= THE CAGE, THE SHARK ============================
     The cashier is a person behind bars and glass; the Shark is a man in a
     booth. What they do for you is asked of them. */
  function handed(who, then) {
    const p = who && who.ped ? who.ped : (who && who.pos && who.char ? who : null), Vb = CBZ.verbs;
    let S0 = null, done = false;
    const fin = function () { if (done) return; done = true; then(); };
    if (p && Vb && Vb.takeFrom) { try { S0 = Vb.takeFrom(CBZ.player, p, { at: "wristR", kind: "cash", pose: "card", dur: 0.55, onTaken: fin }); } catch (e) { S0 = null; } }
    if (!S0) fin();
  }
  function cageBuy(who, n) {
    if (!ctx().wallet.spend(n)) { sayOf(who, "That's " + fmt(n) + ". You're short."); return false; }
    sayOf(who, fmt(n) + " in chips. Good luck.");
    handed(who, function () { bag().chips += n; save(); if (CBZ.sfx) CBZ.sfx("coin"); });
    return true;
  }
  function cageOut(who) {
    const s = bag(); let amt = s.chips;
    if (amt <= 0) { sayOf(who, "You've nothing to cash."); return false; }
    s.chips = 0;
    const toShark = Math.min(amt, s.debt);
    if (toShark > 0) { s.debt -= toShark; amt -= toShark; }
    save();
    sayOf(who, toShark > 0 ? fmt(toShark) + " goes to the Shark's marker first." + (amt > 0 ? " " + fmt(amt) + " is yours." : "") : fmt(amt) + ". Count it in front of me.", 3.2);
    if (amt > 0) handed(who, function () { ctx().wallet.give(amt); if (CBZ.sfx) CBZ.sfx("coin"); });
    return true;
  }
  const CAGE_BUYS = [100, 500, 2500];
  // (id, label(), show(), run(who)) for whoever is behind a cage: the flagship's
  // cashier (a zone on her window) and a town casino's clerk (his counter rows)
  const CAGE_ASKS = CAGE_BUYS.map(function (n) {
    return { id: "buy" + n, label: function () { return "Buy " + fmt(n) + " in chips"; }, show: function () { return cash() >= n; }, run: function (who) { cageBuy(who, n); } };
  }).concat([
    { id: "cashout", label: function () { return "Cash out " + fmt(bag().chips); }, show: function () { return bag().chips > 0; }, run: function (who) { cageOut(who); } },
  ]);
  const SHARK = { askedAt: -1e9 };
  function sharkAsk() {
    const s = bag();
    if (s.debt > 0) { sharkSay("You still owe me " + fmt(s.debt) + ". Pay me, then we talk."); return; }
    SHARK.askedAt = CBZ.now || 0;
    sharkSay("I'll front you " + LIMITS.LOAN_GIVE + " in chips. You owe me " + fmt(LIMITS.LOAN_OWE) + ".");
  }
  // chips handed back to him against the marker (the cage still takes his share first when you cash out)
  function sharkPay() {
    const s = bag(), amt = Math.min(s.chips, s.debt);
    if (amt <= 0) { sharkSay(s.debt > 0 ? "No chips, no payment." : "You owe me nothing."); return; }
    s.chips -= amt; s.debt -= amt; save();
    sharkSay(s.debt > 0 ? fmt(amt) + " off. " + fmt(s.debt) + " still to go." : "That clears it. Don't make me wait next time.");
    if (CBZ.sfx) CBZ.sfx("coin");
  }
  function sharkOffered() { return bag().debt <= 0 && (CBZ.now || 0) - SHARK.askedAt < 25000; }
  function sharkTake() {
    const s = bag();
    if (!sharkOffered()) return;
    SHARK.askedAt = -1e9;
    sharkSay("Don't make me come find you.");
    handed(V && V.shark, function () { s.chips += LIMITS.LOAN_GIVE; s.debt += LIMITS.LOAN_OWE; save(); });
  }

  /* ======================= THE WORDS ON A STATION ==========================
     ONE WORD LEADS TO THE NEXT (city/interactions.js `next`; three words at the most, always). The table's words are the
     dealer's when a person stands at it, and the felt's only when nobody does (a machine, or a table with nobody behind it).
       blackjack  Bet -> Add / Cut / Deal      then Hit / Stand / Double (Split instead of Double when it can be)
       roulette   Bet -> Colour / Number / Group ; Colour -> Red / Black ; Number -> the number / Another ; Group -> Odd or even /
                  Low or high / Dozen ; first words Bet / Spin (and Clear while chips lie there, Chips $ while none do)
       slots      Pull / Bet
     A set that places a chip is hung again after it, so Red and Black stay one press each. */
  function chipsNote() {
    const s = bag();
    return (s.chips > 0 ? fmt(s.chips) + " in chips" : "no chips") + (s.debt > 0 ? ", " + fmt(s.debt) + " owed" : "");
  }
  const word = function (id, label, fn, nx) { return { id: id, label: function () { return asIs(typeof label === "function" ? label() : label); }, fn: fn, next: nx, say: true }; };
  const rlOpen = function (st) { return !RL.spinning && !!dealerOf(st); };
  const down = function (st) { return RL.st === st && rlStake() > 0; };
  const nextUnit = function () { return UNITS[(UNITS.indexOf(RL.unit) + 1) % UNITS.length]; };
  // the third word of a betting set: Spin when chips lie there, the size of a chip when none do
  const spinOrChips = function (st, again) {
    return down(st) ? word("spin", "Spin", function () { rlSpin(st); }) : word("unit", function () { return "Chips " + fmt(nextUnit()); }, function () { RL.unit = nextUnit(); }, again);
  };
  const chip = function (st, id, key, label, again) { return word(id, label, function () { rlPlace(st, key); }, again); };
  function bjBetSet(st) {
    const L = [], up1 = stakeStep(1), dn = stakeStep(-1);
    if (up1 > BJ.stake) L.push(word("more", "Add " + fmt(up1 - BJ.stake), function () { BJ.stake = up1; }, function () { return bjBetSet(st); }));
    if (dn < BJ.stake) L.push(word("less", "Cut " + fmt(BJ.stake - dn), function () { BJ.stake = dn; }, function () { return bjBetSet(st); }));
    L.push(word("deal", function () { return "Deal " + fmt(BJ.stake); }, function () { bjDeal(st); }));
    return L;
  }
  function rlBetSet(st) {
    return [word("colour", "Colour", null, function () { return rlColourSet(st); }), word("number", "Number", null, function () { return rlNumberSet(st); }), word("group", "Group", null, function () { return rlGroupSet(st); })];
  }
  function rlColourSet(st) { const again = function () { return rlColourSet(st); }; return [chip(st, "red", "red", "Red", again), chip(st, "black", "black", "Black", again), spinOrChips(st, again)]; }
  function rlNumberSet(st) {
    const again = function () { return rlNumberSet(st); };
    return [word("num", function () { return "On " + RL.num; }, function () { rlPlace(st, "n" + RL.num); }, again),
            word("other", "Another number", function () { RL.num = (RL.num + 1 + Math.floor(Math.random() * 35)) % 37; }, again), spinOrChips(st, again)];
  }
  function rlGroupSet(st) {
    return [word("oddeven", "Odd or even", null, function () { return rlPairSet(st, "odd", "Odd", "even", "Even"); }),
            word("lowhigh", "Low or high", null, function () { return rlPairSet(st, "low", "Low", "high", "High"); }),
            word("dozen", "Dozen", null, function () { return [chip(st, "dz1", "dz1", "1st dozen"), chip(st, "dz2", "dz2", "2nd dozen"), chip(st, "dz3", "dz3", "3rd dozen")]; })];
  }
  function rlPairSet(st, k1, l1, k2, l2) { const again = function () { return rlPairSet(st, k1, l1, k2, l2); }; return [chip(st, k1, k1, l1, again), chip(st, k2, k2, l2, again), spinOrChips(st, again)]; }
  // what each kind of table says first: { id, label, show(st), run(st), next(st) }
  const WORDS = [];
  (function () {
    const add = function (kind, id, label, show, run, nx) { WORDS.push({ kind: kind, id: id, label: label, show: show, run: run || function () {}, next: nx }); };
    const open = function (st) { return !!dealerOf(st); };
    add("bj", "bet", "Bet", function (st) { return bjIdle() && open(st); }, null, bjBetSet);
    add("bj", "hit", "Hit", bjTurn, bjHit);
    add("bj", "stand", "Stand", bjTurn, bjStand);
    add("bj", "double", function () { const h = bjHand(); return "Double " + fmt(h ? h.bet : 0); }, function (st) { return bjTurn(st) && canDouble() && !canSplit(); }, bjDouble);
    add("bj", "split", "Split", function (st) { return bjTurn(st) && canSplit(); }, bjSplit);
    add("rl", "bet", "Bet", rlOpen, null, rlBetSet);
    add("rl", "spin", "Spin", function (st) { return rlOpen(st) && down(st); }, rlSpin);
    add("rl", "clear", "Clear", function (st) { return rlOpen(st) && down(st); }, rlClear);
    add("rl", "unit", function () { return "Chips " + fmt(nextUnit()); }, function (st) { return rlOpen(st) && !down(st); }, function () { RL.unit = nextUnit(); });
    add("sl", "pull", function () { return "Pull " + fmt(SL.bet); }, function () { return !SL.spinning; }, slPull);
    add("sl", "bet", function () { const b = LIMITS.SLOT_BETS; return "Bet " + fmt(b[(b.indexOf(SL.bet) + 1) % b.length]); },
      function () { return !SL.spinning; }, function (st) { const b = LIMITS.SLOT_BETS; SL.bet = b[(b.indexOf(SL.bet) + 1) % b.length]; SL.st = st; slotFace(st); });
  })();
  function optOf(v, id, prio, stOf) {
    const o = { id: id, prio: prio, forceYes: true, campaignSafe: true, say: true,
      label: function (t) { const st = stOf(t); return asIs(typeof v.label === "function" ? v.label(st) : v.label); },
      canShow: function (t) { const st = stOf(t); return !!st && st.kind === v.kind && v.show(st) && (!stOf.own || stOf.own(st)); },
      onSelect: function (t) { const st = stOf(t); if (st) v.run(st); } };
    if (v.next) o.next = function (t) { const st = stOf(t); return st ? v.next(st) : []; };
    return o;
  }
  let wired = false;
  function wire() {
    const I = CBZ.interactions;
    if (wired || !I || !I.registerZone) return;
    wired = true;
    // (the felt keeps the words only where nobody deals: the dealer has them otherwise)
    const own = function (st) { return st.kind === "sl" || !dealerBody(st); };
    const here = function (st) { return st; }; here.own = own;
    const first = {};
    I.registerZone({
      id: "casino-play", thumb: true, kind: "casinoplay", prio: 9, driving: false,
      find: function (px, pz, c) {
        const py = c && c.pos ? c.pos.y : ((CBZ.player && CBZ.player.pos.y) || 0);
        return stationAt(px, pz, py);
      },
      options: WORDS.map(function (v, i) {
        const o = optOf(v, "casino-" + v.kind + "-" + v.id, 30 - i * 0.1, here);
        if (!first[v.kind]) { first[v.kind] = 1; o.slot = "e"; }
        return o;
      }),
    });
    if (I.describe) I.describe("casinoplay", function (st) { return { label: NAME[st.kind] || "Table", note: chipsNote() }; });
  }
  // THE DEALER TAKES THE SAME WORDS. A person's options are I J K L on him, so
  // looking at the dealer you say Bet / Hit / Stand to HIM. Hung on the man
  // himself (registerFor) the first time you sit at his table.
  function dealerBody(st) { const d = st ? dealerOf(st) : null; return d ? (d.ped || (d.pos && d.char ? d : null)) : null; }
  function giveDealerVerbs(st) {
    const I = CBZ.interactions, p = dealerBody(st);
    if (!p || p._casinoVerbs || !I || !I.registerFor) return;
    p._casinoVerbs = true;
    let n = 0;
    WORDS.forEach(function (v) {
      if (v.kind !== st.kind) return;
      const stOf = function () { return liveSt && liveSt.kind === v.kind && dealerBody(liveSt) === p ? liveSt : null; };
      I.registerFor(p, optOf(v, "casino-dealer-" + v.kind + "-" + v.id, 90 - (n++), stOf));
    });
  }
  // THE CASHIER AND THE SHARK ARE PEOPLE: what you ask of them is on them (a
  // person in front of you is the card's target before any spot on the floor
  // is). The window and the booth keep the same words only while nobody sits there.
  const cashier = function () { return V && V.cast && V.cast.cashier; };
  function cageSet(who) { return CAGE_BUYS.filter(function (n) { return cash() >= n; }).map(function (n) { return word("buy" + n, fmt(n), function () { cageBuy(who, n); }); }); }
  const CAGE_WORDS = [
    { id: "buy", label: "Buy chips", show: function () { return cash() >= CAGE_BUYS[0]; }, run: function () {}, next: function (who) { return cageSet(who); } },
    { id: "cashout", label: function () { return "Cash out " + fmt(bag().chips); }, show: function () { return bag().chips > 0; }, run: function (who) { cageOut(who); } },
  ];
  const SHARK_WORDS = [
    { id: "ask", label: "Borrow", show: function () { return !sharkOffered(); }, run: sharkAsk, next: function () { return sharkOffered() ? sharkOffer() : []; } },
    { id: "take", label: "Accept", show: sharkOffered, run: sharkTake },
    { id: "no", label: "Reject", show: sharkOffered, run: function () { SHARK.askedAt = -1e9; sharkSay("Another time."); } },
    { id: "pay", label: "Pay", show: function () { return bag().debt > 0 && bag().chips > 0; }, run: sharkPay },
  ];
  function sharkOffer() { return [word("take", "Accept", sharkTake), word("no", "Reject", function () { SHARK.askedAt = -1e9; sharkSay("Another time."); })]; }
  function giveCastVerbs() {
    const I = CBZ.interactions;
    if (!V || !I || !I.registerFor) return;
    const cp = cashier() && cashier().ped;
    if (cp && !cp._casinoVerbs) {
      cp._casinoVerbs = true;
      CAGE_WORDS.forEach(function (a, i) {
        const o = { id: "casino-cashier-" + a.id, prio: 90 - i, forceYes: true, campaignSafe: true, say: true,
          label: function () { return asIs(typeof a.label === "function" ? a.label() : a.label); }, canShow: function () { return !scared(cp) && a.show(); },
          onSelect: function () { a.run(cashier()); } };
        if (a.next) o.next = function () { return a.next(cashier()); };
        I.registerFor(cp, o);
      });
    }
    const shark = V.shark && V.shark.ped;
    if (shark && !shark._casinoVerbs) {
      shark._casinoVerbs = true;
      SHARK_WORDS.forEach(function (a, i) {
        const o = { id: "casino-shark-" + a.id, prio: 91 - i, forceYes: true, campaignSafe: true, say: true,
          label: function () { return asIs(a.label); }, canShow: a.show, onSelect: function () { a.run(); } };
        if (a.next) o.next = a.next;
        I.registerFor(shark, o);
      });
    }
  }
  // a town casino's cashier is the clerk behind its counter (city/shops.js rows): the same two words, hung on him
  (CBZ._counterAsks || (CBZ._counterAsks = [])).push(function (v, lot, kind, add) {
    if (kind !== "casino") return;
    for (let i = 0; i < CAGE_WORDS.length; i++) {
      const a = CAGE_WORDS[i];
      if (a.show()) add("cage-" + a.id, typeof a.label === "function" ? a.label() : a.label, function (vv) {
        a.run(vv);
        const I = CBZ.interactions;
        if (a.next && I && I.then) I.then(vv, a.next(vv), {});
      });
    }
  });
  // your stack is on the felt while you are at a table; a floor you have
  // walked away from keeps nothing of yours on it
  let liveSt = null, tickT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(41.3, function (dt) {
    const g = CBZ.game, P = CBZ.player;
    if (!g || g.mode !== "city" || !P || !P.pos) { if (liveSt) { stDrop(liveSt); liveSt = null; } return; }
    wire();
    if (SLIDES.length) slides(dt);
    tickT -= dt; if (tickT > 0) return;
    tickT = 0.3;
    giveCastVerbs();
    const at = P.driving ? null : stationAt(P.pos.x, P.pos.z, P.pos.y);
    if (at && at !== liveSt) {
      const busy = liveSt && ((BJ.st === liveSt && !bjIdle()) || (RL.st === liveSt && (RL.spinning || rlStake() > 0)) || (SL.st === liveSt && SL.spinning));
      if (liveSt && !busy) { if (BJ.st === liveSt) { BJ.phase = "bet"; BJ.st = null; } stLeave(liveSt); liveSt = null; }
      if (!liveSt) { const back = !!at.left; liveSt = at; stGroup(at); if (at.kind === "sl") slotFace(at); else { rack(at); if (!back) rackDown(at, P.pos); giveDealerVerbs(at); } }
    } else if (at && at === liveSt && at.kind !== "sl") {
      giveDealerVerbs(at);
    } else if (!at && liveSt) {
      const far = Math.hypot(P.pos.x - liveSt.x, P.pos.z - liveSt.z) > 7;
      const busy = (BJ.st === liveSt && !bjIdle()) || (RL.st === liveSt && RL.spinning) || (SL.st === liveSt && SL.spinning);
      if (far && !busy) {
        // bets left on a wheel you walked away from come back to your stack
        if (RL.st === liveSt && rlStake() > 0) { bag().chips += rlStake(); RL.bets = {}; save(); }
        if (BJ.st === liveSt) { BJ.phase = "bet"; BJ.st = null; }
        stLeave(liveSt); liveSt = null;
      }
    }
  });

  /* ======================= THE CAST (real city peds) ===================== */
  /* Every dealer/croupier/cashier/guard/pit boss/shark/patron is a REAL city
     ped (the ones that put their hands up at gunpoint) requested via ctx.npc —
     role, role-relevant outfit, and in-world dialogue. If the engine facade
     hasn't landed yet, each call falls back to today's package-local rig at the
     SAME spot/pose so the venue still boots clean (Rule 1: backward-tolerant).
     Handles are parked on V.npcs so refs don't leak; teardown is engine-side.

     SPAWN TIMING: real peds need the LIVE arena (brain, gunpoint, death funnel),
     but a package builds at order 88 — during world-geometry assembly, BEFORE
     the arena root is published — so a build-time ctx.npc would fall back to a
     brainless dummy. So we QUEUE the cast at build and DRAIN it once the sim is
     live: on the first update() tick, or right away if the arena is already up
     (a world rebuild) or there's no facade at all (a bare harness → rig dummy). */
  function castNPC(ctx, spec, fallback) {
    const h = ctx.npc ? ctx.npc(spec) : (fallback ? fallback() : null);
    if (h && V && V.npcs) V.npcs.push(h);
    return h;
  }
  function arenaLive() { return !!(CBZ.city && CBZ.city.arena && CBZ.city.arena.root); }
  function queueCast(spec, fallback, tag) { if (V && V.pendingCast) V.pendingCast.push({ spec: spec, fallback: fallback, tag: tag }); }
  function drainCast(ctx) {
    if (!V || !V.pendingCast) return;
    const pend = V.pendingCast; V.pendingCast = null;   // null first → idempotent, never double-spawns
    for (let i = 0; i < pend.length; i++) {
      const h = castNPC(ctx, pend[i].spec, pend[i].fallback);
      if (pend[i].tag === "pitboss") V.pitBoss = h;
      else if (pend[i].tag === "shark") V.shark = h;
      else if (pend[i].tag) (V.cast || (V.cast = {}))[pend[i].tag] = h;
    }
  }
  function tryDrainCast(ctx) {
    if (!V || !V.pendingCast || !V.pendingCast.length) return;
    if (ctx.npc && !arenaLive()) return;                // real peds need the live arena — wait for a tick
    drainCast(ctx);
  }
  // Dialogue: [E] Talk cycles these lines via the engine's interaction system.
  // Short and real: dealers who have stood here too long, not a rules card.
  const DEALER_LINES = [[
    "Dealer stands on all seventeens.",
    "Insurance pays for the chandeliers.",
    "Eleven hours on my feet. Cards, sir?",
    "My feet hurt. Your call.",
  ], [
    "Cards don't run hot, friend. They run house.",
    "Nice hand. Now win it eight more times.",
    "Nine years dealing. Never played once.",
    "Tips are appreciated. Rent is due.",
  ]];
  const CROUPIER_LINES = [
    "Place your bets.",
    "The wheel doesn't take requests.",
    "Every system dies in that green slot.",
    "A man lost his car on this wheel last week.",
    "No hands on the table while it spins.",
  ];
  const CASHIER_LINES = [
    "Chips play. Cash doesn't.",
    "Count it in front of me, please.",
    "Big win or bad beat, it ends at this window.",
    "Nobody tips the cashier.",
  ];
  const GUARD_LINES = [
    "Hands where the cameras can see them.",
    "I watch the floor. The floor watches you.",
    "No trouble tonight.",
    "Keep walking, sir.",
  ];
  const PITBOSS_LINES = [
    "Table three's running warm. We notice warm.",
    "Win or lose, you're on camera. Do smile.",
    "The floor is extremely patient.",
    "You're up? Stay a while.",
  ];
  // The pit boss also BARKS live lines keyed to the player's night (read straight
  // off bag()): pointed when you're hot, cold when you're down. Deterministic pick
  // off the play counters (runtime flavor, no rng churn).
  const PITBOSS_HOT = [
    "Table's running warm. We notice warm.",
    "Enjoy it. The wheel has a long memory.",
    "A heater like that draws eyes. Mostly ours.",
  ];
  const PITBOSS_COLD = [
    "Rough shoe.",
    "Cold runs happen. To you, tonight.",
    "Go home, pal. Come back Friday.",
  ];
  function pickLine(pool, salt) { const s = bag().stats; return pool[(s.hands + s.spins + s.pulls + (salt || 0)) % pool.length]; }
  function pitBossBark(mood) { const h = V && V.pitBoss; if (h && h.say) h.say(pickLine(mood === "hot" ? PITBOSS_HOT : PITBOSS_COLD, mood === "hot" ? 0 : 1)); }
  function sharkSay(line) { const h = V && V.shark; if (h && h.say) h.say(line, 3.2); }

  /* ======================= WHAT IS ON THE FELT ============================
     Cards, bet chips, your own stack, the roulette dolly, a machine's face:
     real meshes in the station's own frame (stGroup), so the same code lays
     a hand at the Golden Ace and at a town casino. Table tops are 0.773 m. */
  const PAL_BRASS = 0xc9a227;
  const CHIP_COLS = { 5: 0xc22323, 25: 0x1c8a4e, 100: 0x26262c, 500: 0x6a3aa0, 1000: 0xc9a227 };
  const FELT_Y = 0.777, LAYOUT_Y = 0.762;
  let cardGeo = null, chipGeo = null; const cardTexCache = {}, chipMats = {};
  function cardTexture(c) {
    const key = c.r + c.s;
    if (cardTexCache[key]) return cardTexCache[key];
    const red = c.s === 1 || c.s === 2;
    cardTexCache[key] = ctx().canvasTex(128, 180, (g) => {
      g.fillStyle = "#f8f4ea"; g.fillRect(0, 0, 128, 180);
      g.strokeStyle = "#c9bfa4"; g.lineWidth = 4; g.strokeRect(2, 2, 124, 176);
      g.fillStyle = red ? "#b0242e" : "#1c1c22";
      g.font = "800 34px 'Trebuchet MS'"; g.textAlign = "left"; g.textBaseline = "top";
      g.fillText(c.r, 9, 6); g.font = "800 30px 'Trebuchet MS'"; g.fillText(SUITS[c.s], 9, 40);
      g.font = "800 64px 'Trebuchet MS'"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(SUITS[c.s], 64, 100);
    });
    return cardTexCache[key];
  }
  let backTex = null;
  function cardBack() {
    backTex = backTex || ctx().canvasTex(128, 180, (g) => {
      g.fillStyle = "#6e1524"; g.fillRect(0, 0, 128, 180);
      g.strokeStyle = "#c9a227"; g.lineWidth = 3; g.strokeRect(7, 7, 114, 166);
      for (let y = 20; y < 170; y += 24) for (let x = 18; x < 118; x += 24) { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 9, y); g.lineTo(x, y + 9); g.lineTo(x - 9, y); g.closePath(); g.stroke(); }
    });
    return backTex;
  }
  function chipMat(d) { return chipMats[d] || (chipMats[d] = new THREE.MeshLambertMaterial({ color: CHIP_COLS[d] })); }
  function clearRound(st) { if (!st) return; empty(st.cards); empty(st.chips); if (st.dolly) st.dolly.visible = false; }
  // hi: 0 | 1 = your hand, "D" = the dealer's
  function putCard(st, hi, card, faceUp, delayMs) {
    stGroup(st);
    cardGeo = cardGeo || new THREE.PlaneGeometry(0.088, 0.123);   // 1.4x a poker card: reads from the rail
    const mat = new THREE.MeshLambertMaterial({ map: faceUp ? cardTexture(card) : cardBack(), side: THREE.DoubleSide });
    mat._own = true;
    const m = new THREE.Mesh(cardGeo, mat);
    m.rotation.x = -Math.PI / 2; m.userData.card = card; m.userData.hole = !faceUp;
    const idx = hi === "D" ? BJ.dealer.length - 1 : BJ.hands[hi].cards.length - 1;
    m.position.set((hi === 1 ? 0.36 : 0) + 0.1 - idx * 0.05, FELT_Y + idx * 0.0008, hi === "D" ? -0.2 : 0.2 + idx * 0.018);
    m.visible = false;
    const at = m.position.clone();
    setTimeout(() => { m.visible = true; slide(m, MOUTH, at, 0.24, 0.03); if (CBZ.sfx) { try { CBZ.sfx("pickup"); } catch (e) {} } }, delayMs || 0);
    if (hi === "D") BJ.dealerMeshes.push(m); else BJ.hands[hi].meshes.push(m);
    st.cards.add(m);
  }
  function turnHole() {
    const hole = BJ.dealerMeshes && BJ.dealerMeshes[1];
    if (hole && hole.userData.hole) { hole.material.map = cardTexture(hole.userData.card); hole.material.needsUpdate = true; hole.userData.hole = false; }
  }
  function splitCard(st) {
    const m = BJ.hands[0].meshes.pop();
    if (m) { BJ.hands[1].meshes.push(m); m.position.set(0.36 + 0.1, FELT_Y, 0.2); }
  }
  // a card out of the shoe, a stack out of his hand: from a to b in t seconds, over the felt by so much on the way
  const SLIDES = [], MOUTH = new THREE.Vector3(0.42, 0.8, -0.17);
  function slide(m, a, b, t, over) { m.position.copy(a); SLIDES.push({ m: m, a: a.clone(), b: b.clone(), t: 0, d: t, over: over }); }
  function slides(dt) {
    for (let i = SLIDES.length - 1; i >= 0; i--) {
      const q = SLIDES[i]; q.t += Math.min(dt, 0.05);
      const u = Math.min(1, q.t / q.d), e = u * (2 - u);
      q.m.position.lerpVectors(q.a, q.b, e); q.m.position.y += Math.sin(Math.PI * u) * q.over;
      if (u >= 1) { q.m.position.copy(q.b); SLIDES.splice(i, 1); }
    }
  }
  // his stack, put down from where his hands are
  function rackDown(st, p) {
    const c = Math.cos(st.yaw), s = Math.sin(st.yaw), dx = p.x - st.x, dz = p.z - st.z, at = st.rack.children[0]; if (!at) return;
    slide(st.rack, new THREE.Vector3(dx * c - dz * s - at.position.x, 1.02 - at.position.y, dx * s + dz * c - at.position.z), new THREE.Vector3(), 0.5, 0.06);
  }
  // stacks of chips by denomination, a column apiece, starting at (x, z)
  function stack(grp, amount, x, y, z, dx, maxEach) {
    chipGeo = chipGeo || new THREE.CylinderGeometry(0.0195, 0.0195, 0.0034, 16);   // a real 39 mm chip
    const denoms = [1000, 500, 100, 25, 5]; let col = 0;
    amount = Math.max(0, Math.floor(amount));
    for (const d of denoms) {
      let n = Math.floor(amount / d); amount -= n * d;
      n = Math.min(n, maxEach);
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(chipGeo, chipMat(d));
        m.position.set(x + col * dx, y + 0.0017 + i * 0.0035, z);
        grp.add(m);
      }
      if (n) col++;
    }
  }
  // your bet on the blackjack spot
  function betChips(st, amount) { stGroup(st); empty(st.chips); stack(st.chips, amount, -0.14, FELT_Y - 0.004, 0.13, -0.042, 8); }
  // what you have left, stacked on the felt at your right hand
  function rack(st) {
    if (!st || st.kind === "sl") return;
    stGroup(st); empty(st.rack);
    if (st.kind === "bj") stack(st.rack, bag().chips, 0.26, FELT_Y - 0.004, 0.3, 0.042, 14);
    else stack(st.rack, bag().chips, 0.92, LAYOUT_Y, 0.46, 0.042, 14);
  }
  /* THE ROULETTE LAYOUT, in the table's own frame (city/casino.js roulette():
     a 3 x 12 grid from x -0.2, cells 0.1167 x 0.22, the zero at the wheel
     end). A bet is chips on its square; the outside bets sit on the felt
     strip along the players' side, the dozens on the far one. */
  const GX0 = -0.2, CW = (2 * 1.25 - 1.1) / 12, CH = 0.22;
  function rlSpot(key) {
    if (key[0] === "n") {
      const n = parseInt(key.slice(1), 10);
      if (n === 0) return [GX0 - 0.07, 0];
      const c = Math.floor((n - 1) / 3), r = 3 - (n - c * 3);
      return [GX0 + (c + 0.5) * CW, (r - 1) * CH];
    }
    const near = { low: 1, even: 3, red: 5, black: 7, odd: 9, high: 11 };
    if (near[key] != null) return [GX0 + near[key] * CW, 0.43];
    const far = { dz1: 2, dz2: 6, dz3: 10 };
    if (far[key] != null) return [GX0 + far[key] * CW, -0.43];
    return [GX0 + 6 * CW, 0.43];
  }
  function layoutChips(st) {
    stGroup(st); empty(st.chips);
    if (RL.st !== st) return;
    for (const k in RL.bets) {
      if (!RL.bets[k]) continue;
      const p = rlSpot(k);
      stack(st.chips, RL.bets[k], p[0] - 0.02, LAYOUT_Y, p[1], 0.04, 8);
    }
  }
  // the croupier's marker on the number that came up
  function placeDolly(st, n) {
    stGroup(st);
    if (!st.dolly) {
      st.dolly = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.05, 12), new THREE.MeshPhongMaterial({ color: 0xf2efe6, shininess: 80 }));
      st.grp.add(st.dolly);
    }
    const p = rlSpot("n" + n);
    st.dolly.position.set(p[0] + 0.02, LAYOUT_Y + 0.025, p[1]);
    st.dolly.visible = true;
  }
  function pocketAngle(i) { return Math.PI / 2 - ((i + 0.5) / 37) * Math.PI * 2; }
  // the Golden Ace's rotor, turret and ball are live meshes; a town wheel is
  // part of its table's casting, so there the croupier's call is the result
  function spinWheel(st, outcome, done) {
    const W = st.wheel;
    if (!W) { setTimeout(done, 3200); return; }
    const idx = WHEEL_ORDER.indexOf(outcome);
    let t = 0, ballA = 0, R = W.rTrack || 0.372; const DUR = 5.2;
    const R0 = W.rTrack || 0.372, R1 = W.rPocket || 0.27;
    ctx().anim((dt) => {
      t += dt;
      const w = 2.6 * Math.max(0.22, 1 - (t / DUR) * 0.85);
      W.theta += w * dt; W.disc.rotation.z = W.theta; W.turret.rotation.y = W.theta;
      const target = pocketAngle(idx) + W.theta;
      if (t < 3.0) ballA -= (6.5 - t * 1.5) * dt;
      else if (t < DUR) {
        const k = (t - 3.0) / (DUR - 3.0); R = R0 - (R0 - R1) * k;
        const diff = ((target - ballA) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
        ballA += diff * Math.min(1, dt * (1.5 + k * 6)) + w * dt * k;
      } else { ballA = target; R = R1; }
      W.ball.position.set(W.cx + Math.cos(ballA) * R, W.by, W.cz - Math.sin(ballA) * R);
      if (t >= DUR + 0.6) { done(); return false; }
    });
  }
  function slotStopAngle(k) { return ((k + 0.5) / 22) * Math.PI * 2; }
  function spinReels(st, stops, done) {
    const reels = st.reels;
    if (!reels) { setTimeout(done, 1500); return; }
    let t = 0; const stopT = [1.1, 1.6, 2.1], stopped = [false, false, false];
    ctx().anim((dt) => {
      t += dt; let all = true;
      for (let r = 0; r < 3; r++) {
        if (stopped[r]) continue;
        if (t < stopT[r]) { reels[r].rotation.x -= dt * 13; all = false; }
        else { const cur = reels[r].rotation.x, target = slotStopAngle(stops[r]); reels[r].rotation.x = target - Math.PI * 2 * Math.ceil((target - cur) / (Math.PI * 2)); stopped[r] = true; all = false; }
      }
      if (all && t > stopT[2] + 0.1) { done(); return false; }
    });
  }
  const SYM_COL = { CHR: "#c22", LEM: "#e8c62c", ORN: "#e8862c", BELL: "#d9a712", BAR: "#222", SEV: "#c22", DIA: "#3ec6d9" };
  function drawSym(gg, sy, cx, cy, s) {
    gg.fillStyle = SYM_COL[sy] || "#888";
    if (sy === "BAR" || sy === "SEV") { gg.font = "800 " + Math.round((sy === "BAR" ? 15 : 40) * s) + "px Verdana"; gg.textAlign = "center"; gg.textBaseline = "middle"; gg.fillText(sy === "BAR" ? "BAR" : "7", cx, cy); }
    else if (sy === "DIA") { gg.beginPath(); gg.moveTo(cx, cy - 15 * s); gg.lineTo(cx + 12 * s, cy); gg.lineTo(cx, cy + 15 * s); gg.lineTo(cx - 12 * s, cy); gg.closePath(); gg.fill(); }
    else { gg.beginPath(); gg.arc(cx, cy, 12 * s, 0, 7); gg.fill(); }
  }
  /* A MACHINE'S FACE. A reel machine (the Golden Ace) shows its symbols on
     its reels, so its face is the credit meter under the window. A video
     machine (every town casino) shows the three symbols on its screen. Both
     show the bet, what the last pull paid, and the chips you have in it. */
  function slotFace(st, msg) {
    stGroup(st);
    const video = !st.reels;
    if (!st.face) {
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = video ? 160 : 44;
      const tex = new THREE.CanvasTexture(cv);
      const R = CBZ.renderer;
      if (R && THREE.SRGBColorSpace && R.outputColorSpace === THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex }));
      if (video) { m.scale.set(0.5, 0.31, 1); m.position.set(0, 1.34, 0.122); }
      else { m.scale.set(0.26, 0.045, 1); m.position.set(0, 1.215, 0.108); }
      st.grp.add(m);
      st.face = { cv: cv, tex: tex, m: m };
    }
    const cv = st.face.cv, gg = cv.getContext("2d"), mine = SL.st === st;
    gg.fillStyle = "#07090c"; gg.fillRect(0, 0, cv.width, cv.height);
    const last = mine ? SL.last : null;
    const meter = msg || (mine && SL.spinning ? "GOOD LUCK" : (last ? (last.win ? "WIN " + last.win : "NO WIN") : "BET " + SL.bet));
    if (video) {
      for (let i = 0; i < 3; i++) {
        gg.fillStyle = "#f4ead2"; gg.fillRect(14 + i * 78, 12, 72, 86);
        if (last) drawSym(gg, last.syms[i], 50 + i * 78, 55, 1.5);
        else if (!(mine && SL.spinning)) drawSym(gg, ["SEV", "BAR", "DIA"][i], 50 + i * 78, 55, 1.5);
      }
      gg.fillStyle = last && last.win ? "#ffd451" : "#ff6a4a";
      gg.font = "800 22px Verdana"; gg.textAlign = "left"; gg.textBaseline = "middle";
      gg.fillText(meter, 14, 122);
      gg.textAlign = "right"; gg.fillStyle = "#9fe0ff";
      gg.fillText("BET " + SL.bet, 242, 122);
      gg.fillStyle = "#cfd6dd"; gg.font = "700 16px Verdana"; gg.textAlign = "left";
      gg.fillText("CHIPS " + bag().chips.toLocaleString("en-US"), 14, 146);
    } else {
      gg.fillStyle = last && last.win ? "#ffd451" : "#ff6a4a";
      gg.font = "800 24px Verdana"; gg.textAlign = "center"; gg.textBaseline = "middle";
      gg.fillText(meter + "   " + bag().chips.toLocaleString("en-US"), 128, 23);
    }
    st.face.tex.needsUpdate = true;
  }

  /* THE FLOOR (2026-10-31 rebuild). The Golden Ace is drawn with the SAME
     furniture as every other casino in the world (city/casino.js's
     CBZ.casinoFixtures on gunstore.js's merged fixture kit): kidney blackjack
     felts with a padded rail, shoe and chip tray; a roulette table whose
     rotor, turret and ball are live meshes in the fixture's bowl; mechanical
     reel slots with real 22-stop reels behind the pay line; the brass cage on
     a panelled counter; the shark's tufted booth. Real metres throughout
     (table tops 0.77 m, cards 1.4x poker size so they read from the rail).
     The whole static floor is a handful of merged draw calls. */
  function carpetTex(ctx) {
    return ctx.canvasTex(256, 256, (gg) => {
      gg.fillStyle = "#2a0910"; gg.fillRect(0, 0, 256, 256);
      gg.strokeStyle = "rgba(170,132,40,.4)"; gg.lineWidth = 3;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const x = 64 + i * 128, y = 64 + j * 128;
        gg.beginPath(); gg.moveTo(x, y - 44); gg.lineTo(x + 44, y); gg.lineTo(x, y + 44); gg.lineTo(x - 44, y); gg.closePath(); gg.stroke();
        gg.fillStyle = "rgba(20,70,66,.8)"; gg.beginPath(); gg.arc(x, y, 14, 0, 7); gg.fill();
        gg.fillStyle = "rgba(201,162,39,.7)"; gg.beginPath(); gg.arc(x, y, 5, 0, 7); gg.fill();
      }
      gg.strokeStyle = "rgba(90,20,30,.9)"; gg.lineWidth = 2;
      for (let q = 0; q <= 256; q += 128) { gg.beginPath(); gg.moveTo(q, 0); gg.lineTo(q, 256); gg.stroke(); gg.beginPath(); gg.moveTo(0, q); gg.lineTo(256, q); gg.stroke(); }
    }, (hxCarpet * 2 + 2) / 1.6, (hzCarpet * 2 + 2) / 1.6);
  }
  let hxCarpet = 8, hzCarpet = 6;
  function feltPrint(ctx) {
    // the printed legend on a blackjack felt: transparent, laid over the cloth
    return ctx.canvasTex(512, 200, (gg) => {
      gg.clearRect(0, 0, 512, 200);
      gg.strokeStyle = "rgba(240,226,180,.8)"; gg.lineWidth = 3;
      gg.beginPath(); gg.arc(256, -330, 470, 1.2, Math.PI - 1.2); gg.stroke();
      gg.fillStyle = "rgba(240,226,180,.9)"; gg.textAlign = "center"; gg.textBaseline = "middle";
      gg.font = "800 34px 'Trebuchet MS', sans-serif"; gg.fillText("BLACKJACK PAYS 3 TO 2", 256, 92);
      gg.font = "700 22px 'Trebuchet MS', sans-serif"; gg.fillStyle = "rgba(240,226,180,.7)";
      gg.fillText("DEALER MUST STAND ON ALL 17s", 256, 132);
      gg.font = "700 18px 'Trebuchet MS', sans-serif"; gg.fillText("INSURANCE PAYS 2 TO 1", 256, 166);
    });
  }
  function wheelTexture(ctx) {
    return ctx.canvasTex(512, 512, (gg) => {
      const Cc = 256, TAU = Math.PI * 2;
      gg.fillStyle = "#3a2210"; gg.beginPath(); gg.arc(Cc, Cc, 255, 0, TAU); gg.fill();
      for (let i = 0; i < 37; i++) {
        const n = WHEEL_ORDER[i], a0 = (i / 37) * TAU - Math.PI / 2, a1 = ((i + 1) / 37) * TAU - Math.PI / 2;
        gg.fillStyle = n === 0 ? "#0f7a44" : (RED_SET[n] ? "#a41f2f" : "#15181d");
        gg.beginPath(); gg.arc(Cc, Cc, 248, a0, a1); gg.arc(Cc, Cc, 150, a1, a0, true); gg.closePath(); gg.fill();
        // the pocket frets (brass separators)
        gg.strokeStyle = "#d8b552"; gg.lineWidth = 3;
        gg.beginPath(); gg.moveTo(Cc + Math.cos(a0) * 150, Cc + Math.sin(a0) * 150); gg.lineTo(Cc + Math.cos(a0) * 200, Cc + Math.sin(a0) * 200); gg.stroke();
        const am = (a0 + a1) / 2;
        gg.save(); gg.translate(Cc + Math.cos(am) * 226, Cc + Math.sin(am) * 226); gg.rotate(am + Math.PI / 2);
        gg.fillStyle = "#fff6e2"; gg.font = "800 22px 'Trebuchet MS'"; gg.textAlign = "center"; gg.textBaseline = "middle";
        gg.fillText(String(n), 0, 0); gg.restore();
      }
      gg.strokeStyle = "#d8b552"; gg.lineWidth = 3;
      gg.beginPath(); gg.arc(Cc, Cc, 200, 0, TAU); gg.stroke();
      // the cone: polished wood with four brass spokes
      const grd = gg.createRadialGradient(Cc, Cc, 20, Cc, Cc, 150);
      grd.addColorStop(0, "#7a4a22"); grd.addColorStop(1, "#2a1608");
      gg.fillStyle = grd; gg.beginPath(); gg.arc(Cc, Cc, 150, 0, TAU); gg.fill();
      gg.strokeStyle = "#c9a227"; gg.lineWidth = 6;
      for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + Math.PI / 4; gg.beginPath(); gg.moveTo(Cc + Math.cos(a) * 30, Cc + Math.sin(a) * 30); gg.lineTo(Cc + Math.cos(a) * 140, Cc + Math.sin(a) * 140); gg.stroke(); }
    });
  }

  function buildVenue(ctx, venue) { const it = venueSteps(ctx, venue); while (!it.next().done) {} }
  // (a part of the floor at a time when you come by in play: core/packages.js)
  function* venueSteps(ctx, venue) {
    const THREE = ctx.THREE, g = venue.group;
    const FX = CBZ.casinoFixtures, KIT = CBZ.storeFixtureKit;
    if (V && V._cageDoor && CBZ.cityUnitDoors && CBZ.cityUnitDoors.remove) CBZ.cityUnitDoors.remove(V._cageDoor);
    V = { rl: null, npcs: [], pitBoss: null, shark: null, pendingCast: [], _venue: venue, _cageDoor: null };
    // this floor's tables and machines, as stations (world coordinates)
    const O = venue.origin || { x: 0, z: 0 };
    for (let i = STATIONS.length - 1; i >= 0; i--) { stDrop(STATIONS[i]); STATIONS.splice(i, 1); }
    liveSt = null; BJ.phase = "bet"; BJ.st = null; RL.st = null; RL.bets = {}; RL.spinning = false; SL.st = null; SL.spinning = false;
    const lot = venue.lot, bld = lot && lot.building;
    /* THE WHOLE ROOM IS THE CASINO (2026-12-05). The floor used to be clamped
       to a 16 x 12 m rug in the middle of a 26 m hall: three tables, four
       slot machines and a counter huddled in the centre with a ring of empty
       carpet round them, and the cashier cage a bare counter standing in the
       open five steps from the front door, with the house's money behind
       nobody. Now the floor is laid out to the walls in the door's own frame
       (dep = metres from the centre toward the back wall, lat = across):
       the pit in the middle (the live tables plus one more of each, dealt by
       posted croupiers like every town casino), slot banks on the side wall
       and an island, the bar on the other wall, the Shark in his corner by
       the windows, and at the BACK the cage: the shop counter dressed as a
       barred window, walled in to the ceiling, with the count room behind it
       that only the cage opens into. */
    const ROOMX = bld && bld.w ? bld.w / 2 - (bld.wt != null ? bld.wt : 0.3) : 9.6;
    const ROOMZ = bld && bld.d ? bld.d / 2 - (bld.wt != null ? bld.wt : 0.3) : 7.6;
    // which way is in: door point toward the centre (builders disagree on door.nx)
    let ix = 1, iz = 0;
    if (bld && bld.door) {
      const dr = bld.door, ax = Math.abs(dr.nx || 0) > Math.abs(dr.nz || 0);
      const d = dr.x != null ? (ax ? (O.x - dr.x) : (O.z - dr.z)) : 0;
      const sg = Math.abs(d) > 0.05 ? Math.sign(d) : -Math.sign(ax ? dr.nx : (dr.nz || 1));
      ix = ax ? sg : 0; iz = ax ? 0 : sg;
    }
    const tx = -iz, tz = ix;
    const HD = Math.abs(ix) ? ROOMX : ROOMZ, HL = Math.abs(ix) ? ROOMZ : ROOMX;   // half depth, half across
    const L = function (dep, lat) { return { x: ix * dep + tx * lat, z: iz * dep + tz * lat }; };
    const yawTo = function (dDep, dLat) { return Math.atan2(ix * dDep + tx * dLat, iz * dDep + tz * dLat); };
    const YAW_T = yawTo(-1, 0);                 // a table: players on the door side, dealer toward the back
    // HARNESS TRAP: the shell's obstacles (stair core, a lift already built)
    // are only known through bld.clearFloorPoint; a shell without it gets this
    // layout unchecked, and the pit and the island assume a hall at least ~21 m
    // across. The lift goes up after this floor is laid, so its picked place is
    // asked for by name (a slot machine stood in the car at every storey).
    const liftR = bld && CBZ.cityLiftRect ? CBZ.cityLiftRect(bld) : null;
    const clear = function (dep, lat, r) {      // the shell's own obstacles (stair core, lift)
      const p = L(dep, lat);
      if (liftR) {
        const lx = p.x + O.x - (bld.ox != null ? bld.ox : O.x), lz = p.z + O.z - (bld.oz != null ? bld.oz : O.z), m = 0.4;
        if (lx > liftR.x0 - m && lx < liftR.x1 + m && lz > liftR.z0 - m && lz < liftR.z1 + m) return false;
      }
      if (!bld || typeof bld.clearFloorPoint !== "function") return true;
      try { return !!bld.clearFloorPoint(p.x + O.x - (bld.ox != null ? bld.ox : O.x), p.z + O.z - (bld.oz != null ? bld.oz : O.z), r || 0.05); } catch (e) { return true; }
    };
    const rectClear = function (d0, d1, l0, l1) {
      for (let a = 0; a <= 2; a++) for (let c = 0; c <= 2; c++) if (!clear(d0 + (d1 - d0) * a / 2, l0 + (l1 - l0) * c / 2, 0.05)) return false;
      return true;
    };
    const solidDL = function (d0, d1, l0, l1, y0, y1) {
      const a = L(d0, l0), b2 = L(d1, l1);
      return ctx.solid(a.x, a.z, b2.x, b2.z, y0, y1);
    };
    // the side the shell leaves free at the back (the stair core takes one corner)
    const backSide = rectClear(HD - 4.6, HD - 0.3, 2.6, 8.0) ? 1 : -1;
    // the side wall that is clear for the bar (front half) and the reel bank
    const barSide = rectClear(-HD + 1.5, -2.5, -HL + 0.3, -HL + 2.6) ? -1 : 1;
    // the floor and ceiling this room really has (the shell's slab, the
    // fit-out ceiling plane) so feet, felts and lamp drops all land
    const tops = bld && bld.floorTops;
    const ff = tops && tops[0] != null ? tops[0] + 0.012 : 0.012;
    const ceil = tops && tops[1] != null ? tops[1] - 0.212 : ff + 3.4;
    V.ff = ff;
    {
      hxCarpet = ROOMX; hzCarpet = ROOMZ;
      const carpet = new THREE.Mesh(new THREE.PlaneGeometry(ROOMX * 2, ROOMZ * 2), new THREE.MeshLambertMaterial({ map: carpetTex(ctx), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
      carpet.rotation.x = -Math.PI / 2; carpet.position.y = ff - 0.005; carpet.receiveShadow = true; g.add(carpet);
    }
    if (venue.kind === "dev") ctx.light(0, 4.5, 0, 0xffca72, 1.1, 18);
    const k = KIT ? KIT.create({ seen: true }) : null;       // (the colours are the ones meant, as on the city's other casino floors)
    const seen = function (hex) { const c = new THREE.Color(hex); return c.convertSRGBToLinear(); };
    const printMat = new THREE.MeshLambertMaterial({ map: feltPrint(ctx), transparent: true, depthWrite: false });
    const printGeo = new THREE.PlaneGeometry(1.25, 0.49);
    const key = lot ? Math.round(lot.cx) + "_" + Math.round(lot.cz) : "dev";
    const post = function (id, job, p, face, pose, wealth, outfit) {
      if (!CBZ.cityStaffPost || venue.kind === "dev") return;
      CBZ.cityStaffPost({ venue: "casino", id: "ace:" + key + ":" + id, job: job, archetype: job === "pit boss" ? "professional" : "merchant",
        x: O.x + p.x, z: O.z + p.z, face: face, pose: pose, opts: { wealth: wealth, outfit: outfit, aggr: 0.1 } });
    };
    // a table's footprint as a collider, in its own frame
    const tableSolid = function (T, hw, hd0, hd1) {
      const c = Math.cos(T.yaw), s = Math.sin(T.yaw);
      const xs = [], zs = [];
      [[-hw, -hd0], [hw, -hd0], [-hw, hd1], [hw, hd1]].forEach(function (q) { xs.push(T.x + q[0] * c + q[1] * s); zs.push(T.z - q[0] * s + q[1] * c); });
      ctx.solid(Math.min.apply(null, xs), Math.min.apply(null, zs), Math.max.apply(null, xs), Math.max.apply(null, zs));
    };
    const bjStools = function (T) {
      for (let j = 0; j < 5; j++) {
        const a = Math.PI * (0.15 + 0.7 * j / 4);
        const p = w2(T, -Math.cos(a) * 1.3, -0.45 + Math.sin(a) * 1.22);
        FX.stool(k, p.x, p.z, 0.68, Math.atan2(T.x - p.x, T.z - p.z), ff);
      }
    };

    yield;
    // --- THE PIT: blackjack and roulette in two rows across the middle ---
    const castBJ = [];
    // (a pause after every table, wheel and few machines: the pit alone was over 100 ms in one step)
    for (const [which, q] of [[-3.2, -4.2, true], [-3.2, 4.2, true], [-3.2, 0, false]].entries()) {
      const p = L(q[0], q[1]);
      const T = { x: p.x, z: p.z, yaw: YAW_T };
      if (k && FX) { FX.blackjack(k, T, ff); bjStools(T); FX.lamp(k, { x: p.x, z: p.z, yaw: YAW_T, len: 1.8 }, ff, ceil); }
      const pr = w2(T, 0, -0.12);
      const print = new THREE.Mesh(printGeo, printMat);
      print.rotation.order = "YXZ"; print.rotation.y = YAW_T + Math.PI; print.rotation.x = -Math.PI / 2;
      print.position.set(pr.x, ff + 0.7735, pr.z); print.renderOrder = 2; g.add(print);
      tableSolid(T, 1.02, 0.5, 0.52);
      const dl = w2(T, 0, -0.85);
      if (q[2]) {
        const n = castBJ.length; castBJ.push(T);
        STATIONS.push({ kind: "bj", x: O.x + p.x, y: ff, z: O.z + p.z, yaw: YAW_T, cast: "dealer" + n });
        queueCast({
          // role "dealer" → the facade dresses house waiter-blacks (the vest-and-collar
          // dealer read) and pins them behind the felt, hands over the table.
          role: "dealer", name: n ? "Dealer Vega" : "Dealer Marchetti",
          at: [dl.x, dl.z], face: YAW_T, post: "pinned", pose: "deal",
          dialogue: DEALER_LINES[n],
        }, function () {
          const dealer = ctx.rig({ shirt: 0xe8dcc0, pants: 0x14100c, skin: n ? 0x865d46 : 0xdfb7a3, vest: 0x1c6e46 }).at(dl.x, dl.z, YAW_T).deal();
          g.add(dealer.g); ctx.idle(dealer, n * 1.7); return dealer;
        }, "dealer" + n);
        ctx.light(p.x, ff + 2.6, p.z, 0xffd9a0, 0.8, 7);
      } else {
        // dealt like a town casino's table: a posted croupier behind the felt
        STATIONS.push({ kind: "bj", x: O.x + p.x, y: ff, z: O.z + p.z, yaw: YAW_T });
        post("deal:bj" + which, "croupier", dl, YAW_T, "deal", 0.42, 0x2a2620);
      }
      yield;
    }

    // roulette: the live wheel, and a second table dealt by a posted croupier
    {
      const p = L(3.0, -3.6);
      const T = { x: p.x, z: p.z, yaw: YAW_T };
      if (k && FX) {
        FX.roulette(k, T, ff, { noWheel: true });
        for (let j = 0; j < 4; j++) { const s = w2(T, 0.95 - j * 0.6, 1.0); FX.stool(k, s.x, s.z, 0.68, YAW_T + Math.PI, ff); }
        FX.lamp(k, { x: p.x, z: p.z, yaw: YAW_T, len: 2.2 }, ff, ceil);
      }
      // the fixture's wheel end is local x = wheelX()
      const wl = w2(T, FX ? FX.wheelX() : -0.77, 0), wy = ff + 0.856;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.345, 48), new THREE.MeshPhongMaterial({ map: wheelTexture(ctx), specular: 0x332211, shininess: 30 }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(wl.x, wy, wl.z); g.add(disc);
      const turret = new THREE.Group(); turret.position.set(wl.x, wy, wl.z); g.add(turret);
      const brass = ctx.pmat(PAL_BRASS, 70);
      ctx.cyl(turret, 0, 0.02, 0, 0.05, 0.075, 0.04, brass, 16);           // the turret boss
      ctx.cyl(turret, 0, 0.065, 0, 0.012, 0.02, 0.07, brass, 8);           // spindle
      ctx.cyl(turret, 0, 0.105, 0, 0.02, 0.02, 0.012, brass, 10);          // finial
      for (let hh = 0; hh < 4; hh++) {
        const ha = hh * Math.PI / 2;
        ctx.box(turret, Math.cos(ha) * 0.06, 0.085, Math.sin(ha) * 0.06, 0.1, 0.01, 0.01, brass, -ha);
        ctx.cyl(turret, Math.cos(ha) * 0.11, 0.085, Math.sin(ha) * 0.11, 0.012, 0.012, 0.016, brass, 8);
      }
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), ctx.pmat(0xf4f4f0, 90));
      ball.position.set(wl.x + 0.37, wy + 0.012, wl.z); g.add(ball);
      tableSolid(T, 1.3, 0.64, 0.64);
      V.rl = { disc, turret, ball, theta: 0, cx: wl.x, cz: wl.z, by: wy + 0.012, rTrack: 0.372, rPocket: 0.27 };
      const cr = w2(T, -0.4, -1.0);
      queueCast({
        // role "croupier" → house waiter-blacks at the wheel (seeded appearance
        // keeps him a distinct person from the blackjack dealers across the room).
        role: "croupier", name: "Croupier Dubois",
        at: [cr.x, cr.z], face: YAW_T, post: "pinned", pose: "deal",
        dialogue: CROUPIER_LINES,
      }, function () {
        const croup = ctx.rig({ shirt: 0xe8dcc0, pants: 0x14100c, skin: 0xcfa288, vest: 0x6e1524 }).at(cr.x, cr.z, YAW_T).deal();
        g.add(croup.g); ctx.idle(croup, 2.4); return croup;
      }, "croupier");
      const pb = L(0.2, 0);
      queueCast({
        // role "pitboss" → charcoal exec suit (the facade's archetype path); folds
        // his arms over the pit and barks state-keyed lines (pitBossBark, below).
        role: "pitboss", name: "Mr. Calloway", post: "pinned", pose: "foldarms",
        at: [pb.x, pb.z], face: yawTo(-1, 0),
        dialogue: PITBOSS_LINES,
      }, function () {
        const boss = ctx.rig({ shirt: 0x14100c, pants: 0x14100c, skin: 0xcfa288, vest: 0x211a12, hair: 0x777c82 }).at(pb.x, pb.z, yawTo(-1, 0)).fold();
        g.add(boss.g); ctx.idle(boss, 4.1); return boss;
      }, "pitboss");
      STATIONS.push({ kind: "rl", x: O.x + p.x, y: ff, z: O.z + p.z, yaw: YAW_T, cast: "croupier", wheel: V.rl });
      ctx.light(p.x, ff + 2.6, p.z, 0xffd9a0, 0.85, 8);
      yield;
      // the second wheel
      const p2 = L(3.0, 3.6), T2 = { x: p2.x, z: p2.z, yaw: YAW_T };
      if (k && FX) {
        FX.roulette(k, T2, ff);
        for (let j = 0; j < 4; j++) { const s = w2(T2, 0.95 - j * 0.6, 1.0); FX.stool(k, s.x, s.z, 0.68, YAW_T + Math.PI, ff); }
        FX.lamp(k, { x: p2.x, z: p2.z, yaw: YAW_T, len: 2.2 }, ff, ceil);
      }
      tableSolid(T2, 1.3, 0.64, 0.64);
      STATIONS.push({ kind: "rl", x: O.x + p2.x, y: ff, z: O.z + p2.z, yaw: YAW_T });
      post("deal:rl1", "croupier", w2(T2, 0, -0.95), YAW_T, "deal", 0.42, 0x2a2620);
    }

    yield;
    // --- THE REEL BANK: the four live reel machines against the bar-side
    //     wall, behind the bar; their reels are the ones that spin ---
    const stripTex = ctx.canvasTex(48 * 22, 96, (gg) => {
      gg.fillStyle = "#f4ead2"; gg.fillRect(0, 0, 48 * 22, 96);
      for (let i = 0; i < 22; i++) {
        const x0 = i * 48, cx2 = x0 + 24, cy = 48, sy = SLOT_STRIP[i];
        gg.strokeStyle = "#d8c9a4"; gg.strokeRect(x0 + 1, 8, 46, 80);
        gg.fillStyle = { CHR: "#c22", LEM: "#e8c62c", ORN: "#e8862c", BELL: "#d9a712", BAR: "#222", SEV: "#c22", DIA: "#3ec6d9" }[sy];
        if (sy === "BAR" || sy === "SEV") { gg.font = "800 " + (sy === "BAR" ? 15 : 40) + "px Verdana"; gg.textAlign = "center"; gg.textBaseline = "middle"; gg.fillText(sy === "BAR" ? "BAR" : "7", cx2, cy); }
        else if (sy === "DIA") { gg.beginPath(); gg.moveTo(cx2, cy - 15); gg.lineTo(cx2 + 12, cy); gg.lineTo(cx2, cy + 15); gg.lineTo(cx2 - 12, cy); gg.closePath(); gg.fill(); }
        else { gg.beginPath(); gg.arc(cx2, cy, 12, 0, 7); gg.fill(); }
      }
    });
    const reelGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.13, 32, 1, true);
    const reelMat = new THREE.MeshLambertMaterial({ map: stripTex });
    const slotYawIn = function (side) { return yawTo(0, -side); };    // a wall machine faces away from its wall
    const wallLat = function (side) { return side * (HL - 0.45); };
    // (where it always stood, else the first run of that wall past the bar that is clear)
    let reelDep = 2.2;
    const reelFits = function (at) { return rectClear(at - 0.3, at + 2.4, barSide * (HL - 1.4), barSide * (HL - 0.1)); };
    if (!reelFits(2.2)) {
      reelDep = -3.9;
      for (let at = -HD + 2.4 + Math.min(7.0, HD - 3.5); at + 2.4 < HD - 4.6; at += 0.3) if (reelFits(at)) { reelDep = at; break; }
    }
    for (let i = 0; i < 4; i++) {
      const p = L(reelDep + i * 0.66, wallLat(barSide)), yaw = slotYawIn(barSide);
      if (k && FX) {
        FX.slot(k, { x: p.x, z: p.z, yaw: yaw, hue: i }, ff, { reels: true });
        const st = w2({ x: p.x, z: p.z, yaw: yaw }, 0, 0.68);
        FX.stool(k, st.x, st.z, 0.66, yaw + Math.PI, ff);
      }
      const grp = new THREE.Group(); grp.position.set(p.x, ff, p.z); grp.rotation.y = yaw; g.add(grp);
      const reels = [];
      for (let r = 0; r < 3; r++) {
        const reel = new THREE.Mesh(reelGeo, reelMat);
        reel.rotation.z = Math.PI / 2; reel.rotation.x = slotStopAngle((i * 7 + r * 5) % 22);
        reel.position.set(-0.144 + r * 0.144, 1.34, -0.03); grp.add(reel); reels.push(reel);
      }
      ctx.solid(p.x - 0.31, p.z - 0.31, p.x + 0.31, p.z + 0.31);
      STATIONS.push({ kind: "sl", x: O.x + p.x, y: ff, z: O.z + p.z, yaw: yaw, reels: reels });
      yield;
    }
    { const lp = L(reelDep + 1.0, wallLat(barSide) - barSide * 0.8); ctx.light(lp.x, ff + 2.4, lp.z, 0xff9adf, 0.5, 5); }

    yield;
    // --- THE VIDEO SLOTS: a row along the other wall and a back-to-back
    //     island in front of it (stations like every town casino's) ---
    const os = -barSide;
    let nSlot = 0;
    const videoSlot = function (dep, lat, side, wall) {
      // a wall machine stands against the wall's piers: test its own footprint only
      if (wall ? !clear(dep, lat, 0.05) || !clear(dep, lat - side * 0.4, 0.05) : !rectClear(dep - 0.4, dep + 0.4, lat - 0.4, lat + 0.4)) return;
      const p = L(dep, lat), yaw = slotYawIn(side);
      if (k && FX) {
        FX.slot(k, { x: p.x, z: p.z, yaw: yaw, hue: nSlot }, ff);
        const st = w2({ x: p.x, z: p.z, yaw: yaw }, 0, 0.72);
        FX.stool(k, st.x, st.z, 0.68, yaw + Math.PI, ff);
      }
      ctx.solid(p.x - 0.31, p.z - 0.31, p.x + 0.31, p.z + 0.31);
      STATIONS.push({ kind: "sl", x: O.x + p.x, y: ff, z: O.z + p.z, yaw: yaw });
      nSlot++;
    };
    for (let d = -HD + 3.4; d <= 5.6; d += 0.7) { videoSlot(d, wallLat(os), os, true); if (nSlot % 3 === 0) yield; }
    // (the island needs the room's width: on a narrow floor it would stand in the pit)
    if (HL >= 10.5) for (let d = -5.6; d <= 3.4; d += 0.7) { videoSlot(d, os * (HL - 3.9), -os); videoSlot(d, os * (HL - 4.66), os); yield; }

    yield;
    // --- THE BAR: the front half of the bar-side wall, a back bar of
    //     bottles against it, a panelled counter and a row of stools ---
    {
      const VF = CBZ.cityVenueFixtures, BL = Math.min(7.0, HD - 3.5);
      const bd = -HD + 2.0 + BL / 2, wl = barSide * HL, cl = barSide * (HL - 1.35);
      const yawB = yawTo(0, -barSide);
      if (k) {
        const bb = L(bd, wl);
        k.frame(bb.x, ff, bb.z, yawB);
        if (VF && VF.backBar) VF.backBar(k, BL, { seed: Math.round((lot ? lot.cx : 0) * 7 + (lot ? lot.cz : 0)), h: Math.min(2.5, ceil - ff - 0.3) });
        const ct = L(bd, cl);
        k.frame(ct.x, ff, ct.z, yawB);
        k.box(0, 0.52, 0, BL, 1.04, 0.56, 0x2a1c14, "gloss");
        k.box(0, 1.07, 0.05, BL + 0.1, 0.05, 0.7, 0x16181b, "gloss");
        k.cyl(0, 0.2, 0.36, 0.025, 0.025, BL, 0xc9a227, "metal", 0, 0, Math.PI / 2, 10);
        for (let i = 0; i < 6; i++) k.box(-BL / 2 + (i + 0.5) * BL / 6, 0.14, 0.33, 0.02, 0.12, 0.08, 0xc9a227, "metal");
        const n = Math.floor((BL - 0.4) / 0.7);
        for (let i = 0; i < n; i++) {
          const s = L(bd - BL / 2 + 0.4 + (i + 0.5) * ((BL - 0.8) / n), cl - barSide * 0.72);
          FX.stool(k, s.x, s.z, 0.78, yawB + Math.PI, ff);
        }
      }
      solidDL(bd - BL / 2, bd + BL / 2, barSide * (HL - 0.5), wl);
      solidDL(bd - BL / 2, bd + BL / 2, cl - 0.3, cl + 0.3, null, null);
      post("bar", "bartender", L(bd, barSide * (HL - 0.78)), yawB, "table", 0.36, 0x5a3a22);
    }

    yield;
    // --- THE CAGE AND THE COUNT ROOM, at the back ---
    const C0 = KIT && KIT.counterOf && lot ? KIT.counterOf(lot) : null;
    let cageP = L(HD - 2.4, 0), cashierP = L(HD - 1.2, 0.9);
    if (C0) {
      const cc = { x: C0.x - O.x, z: C0.z - O.z };
      const cd = cc.x * ix + cc.z * iz, cl = cc.x * tx + cc.z * tz;
      const along = Math.abs(C0.tx * tx + C0.tz * tz) > 0.5;
      const Lc = along ? Math.max(C0.w, C0.d) : Math.min(C0.w, C0.d), Dc = along ? Math.min(C0.w, C0.d) : Math.max(C0.w, C0.d);
      const front = cd - Dc / 2, top = ff + 1.02;
      if (k && FX && FX.cage) FX.cage(k, { C: { x: cc.x, z: cc.z, w: C0.w, d: C0.d, top: C0.top, tx: C0.tx, tz: C0.tz } }, ff);
      const H = ceil - ff;
      const WALL = 0x5a1a1e, TRIM = 0xc9a227, DK = 0x1c1814;
      const box = function (d0, d1, l0, l1, y0, y1, col, fin) {
        if (!k) return;
        const a = L(d0, l0), b2 = L(d1, l1);
        const cx = (a.x + b2.x) / 2, cz = (a.z + b2.z) / 2;
        k.frame(0, 0, 0, 0);
        k.box(cx, ff + y0 + (y1 - y0) / 2, cz, Math.abs(b2.x - a.x), y1 - y0, Math.abs(b2.z - a.z), col, fin || "solid");
      };
      const e0 = cl - Lc / 2 - 0.06, e1 = cl + Lc / 2 + 0.06;
      // the cage walls: both ends of the counter run back to the wall, full height
      // (the count-room side is drawn below, with its opening into that room)
      const roomSideLo = backSide > 0 ? [e1, e1 + 0.12] : [e0 - 0.12, e0], farSide = backSide > 0 ? [e0 - 0.12, e0] : [e1, e1 + 0.12];
      // the cage's staff door, on the side away from the count room: real
      // framed doorway in the partition + hinged interactive swinging leaf
      const sd = -backSide;
      const dd0 = Math.max(front + 0.12, HD - 2.0), dd1 = Math.min(HD - 0.12, dd0 + 0.9);
      const hasCageDoor = dd1 - dd0 >= 0.7;
      if (hasCageDoor) {
        box(front, dd0, farSide[0], farSide[1], 0, H, WALL); solidDL(front, dd0, farSide[0], farSide[1]);
        box(dd1, HD, farSide[0], farSide[1], 0, H, WALL); solidDL(dd1, HD, farSide[0], farSide[1]);
        box(dd0, dd1, farSide[0], farSide[1], 2.1, H, WALL);                                          // wall over the doorway
        box(dd0 - 0.04, dd0 + 0.02, farSide[0] - 0.02, farSide[1] + 0.02, 0, 2.14, DK, "gloss");     // jamb
        box(dd1 - 0.02, dd1 + 0.04, farSide[0] - 0.02, farSide[1] + 0.02, 0, 2.14, DK, "gloss");     // jamb
        box(dd0 - 0.04, dd1 + 0.04, farSide[0] - 0.02, farSide[1] + 0.02, 2.1, 2.16, DK, "gloss");   // head casing
        box(dd0, dd1, farSide[0] - 0.01, farSide[1] + 0.01, 0, 0.014, TRIM, "metal");                // brass threshold
        const dCol = solidDL(dd0, dd1, farSide[0], farSide[1], ff, ff + 2.1);
        if (dCol) dCol.door = true;
        const D = CBZ.cityUnitDoors;
        const dw = dd1 - dd0, latMid = (farSide[0] + farSide[1]) / 2;
        const dc = L((dd0 + dd1) / 2, latMid);
        const runX = Math.abs(ix) > 0.5;
        // swing INWARD into the cage (-sd along tangent), hinged on the back-wall jamb (dd1)
        const swingSide = (runX ? Math.sign(-sd * ix) : Math.sign(sd * iz)) || 1;
        const hinge = (runX ? Math.sign(ix) : Math.sign(iz)) || -1;
        if (D && D.add && dCol) {
          const doorRec = D.add({
            id: "casino-cage:" + Math.round((O.x + dc.x) * 10) + ":" + Math.round((O.z + dc.z) * 10),
            label: "Cage Staff Door",
            x: O.x + dc.x, z: O.z + dc.z, floorY: ff, col: dCol,
            runX: runX, w: dw, h: 2.1, hex: 0x2a1a12, hinge: hinge, side: swingSide,
            root: g, free: false,
            leaf: function (Lw, Hh, hf) {
              const grp = new THREE.Group();
              const G = D.leafGeometry ? D.leafGeometry(Lw, Hh, hf) : null;
              if (G) {
                const woodMat = new THREE.MeshPhongMaterial({ color: seen(0x3c2418), specular: 0x120c08, shininess: 28 });
                const goldMat = new THREE.MeshPhongMaterial({ color: seen(TRIM), specular: 0x7a6a40, shininess: 72 });
                const wm = new THREE.Mesh(G.wood, woodMat); wm.receiveShadow = true;
                const bm = new THREE.Mesh(G.brass, goldMat); bm.receiveShadow = true;
                grp.add(wm, bm);
              } else {
                const slab = new THREE.Mesh(new THREE.BoxGeometry(Lw, Hh, 0.045), new THREE.MeshLambertMaterial({ color: seen(DK) }));
                slab.position.set(Lw / 2, Hh / 2, 0);
                grp.add(slab);
              }
              return grp;
            },
          });
          V._cageDoor = doorRec;
          if (lot) lot._cageDoor = doorRec;
        }
      } else {
        box(front, HD, farSide[0], farSide[1], 0, H, WALL); solidDL(front, HD, farSide[0], farSide[1]);
      }
      let roomBuilt = false;
      box(front - 0.02, front + 0.12, e0 - 0.12, e1 + 0.12, (top - ff) + 1.12, H, WALL);              // the soffit over the bars
      box(front - 0.04, front, e0 - 0.12, e1 + 0.12, (top - ff) + 1.12, (top - ff) + 1.18, TRIM, "metal");
      // THE COUNT ROOM: off the cage's other end, walled to the ceiling, no
      // door to the floor; the cage opens into it at the back.
      const r0 = backSide > 0 ? e1 + 0.12 : e0 - 0.12, r1 = r0 + backSide * Math.min(5.2, HL - Math.abs(r0) - 0.4);
      const rd0 = Math.max(front - 0.6, HD - 4.4);
      if (Math.abs(r1 - r0) > 2.6 && rectClear(rd0, HD - 0.3, Math.min(r0, r1), Math.max(r0, r1))) {
        box(rd0, rd0 + 0.15, Math.min(r0, r1), Math.max(r0, r1) + 0.0, 0, H, WALL); solidDL(rd0, rd0 + 0.15, r0, r1);
        box(rd0, HD, r1 - backSide * 0.12, r1, 0, H, WALL); solidDL(rd0, HD, r1 - backSide * 0.12, r1);
        box(rd0, front, r0 - backSide * 0.12, r0, 0, H, WALL); solidDL(rd0, front, r0 - backSide * 0.12, r0);
        // the shared wall (cage | count room) has an opening at the back
        box(front, HD - 1.3, roomSideLo[0], roomSideLo[1], 0, H, WALL); solidDL(front, HD - 1.3, roomSideLo[0], roomSideLo[1]);
        box(HD - 1.3, HD, roomSideLo[0], roomSideLo[1], 2.15, H, WALL);
        roomBuilt = true;
        if (k) {
          const m = (r0 + r1) / 2;
          // two count tables with money on them and a counting machine
          [rd0 + 1.1, rd0 + 2.5].forEach(function (td) {
            const tc = L(td, m - backSide * 0.3);
            k.frame(tc.x, ff, tc.z, yawTo(-1, 0));
            k.box(0, 0.88, 0, 2.0, 0.04, 0.8, 0xb8bcc2, "metal");
            for (const ex of [-0.92, 0.92]) for (const ez of [-0.34, 0.34]) k.box(ex, 0.44, ez, 0.04, 0.88, 0.04, 0x6a6e74, "metal");
            k.box(0, 0.22, 0, 1.9, 0.02, 0.7, 0x6a6e74, "metal");
            for (let s = 0; s < 6; s++) k.box(-0.7 + (s % 3) * 0.24, 0.92 + Math.floor(s / 3) * 0.04, -0.15 + Math.floor(s / 3) * 0.02, 0.16, 0.04, 0.07, 0x5f7f4a);
            k.box(0.55, 0.98, 0.05, 0.34, 0.18, 0.3, 0x2a2c30, "gloss");                          // counting machine
            k.box(0.55, 1.08, -0.04, 0.24, 0.02, 0.1, 0x9fe0ff, "glow");
          });
          // the safe in the corner, dial and handle
          const sf = L(HD - 0.55, r1 - backSide * 0.65);
          k.frame(sf.x, ff, sf.z, yawTo(-1, 0));
          k.box(0, 0.75, 0, 0.95, 1.5, 0.8, 0x2a2c30, "metal");
          k.box(0, 0.75, 0.405, 0.8, 1.32, 0.02, 0x34373c, "metal");
          k.cyl(-0.15, 0.95, 0.43, 0.07, 0.07, 0.04, 0xb8bcc2, "metal", Math.PI / 2, 0, 0, 16);
          k.box(0.2, 0.75, 0.44, 0.04, 0.3, 0.04, 0xb8bcc2, "metal");
          for (const hy of [0.25, 1.25]) k.box(-0.42, hy, 0.42, 0.06, 0.16, 0.05, 0x6a6e74, "metal");
          // a cash cart
          const ca = L(rd0 + 1.8, r1 - backSide * 0.7);
          k.frame(ca.x, ff, ca.z, yawTo(1, 0));
          k.box(0, 0.62, 0, 0.6, 0.9, 0.8, 0x6a6e74, "metal");
          for (const ex of [-0.25, 0.25]) for (const ez of [-0.33, 0.33]) k.cyl(ex, 0.07, ez, 0.06, 0.06, 0.04, 0x111214, "solid", 0, 0, Math.PI / 2, 10);
        }
        solidDL(HD - 1.0, HD - 0.1, r1 - backSide * 1.15, r1 - backSide * 0.15);
        if (lot) lot._countRoom = { a: L(rd0, r0), b: L(HD, r1) };
      }
      if (!roomBuilt) { box(front, HD, roomSideLo[0], roomSideLo[1], 0, H, WALL); solidDL(front, HD, roomSideLo[0], roomSideLo[1]); }
      cageP = L(front - 1.1, cl);
      cashierP = L(cd + Dc / 2 + 0.7, cl + 0.9);
      if (lot) lot._cageSpot = { x: O.x + L(cd, cl).x, z: O.z + L(cd, cl).z, y: ff };
    }
    // the cashier behind the bars, a guard at the cage's end facing the floor
    queueCast({
      // "banker" job-hint → formal business fit (bizRecord) AND a sensible cage
      // occupation: the cage IS the house bank. Formal, distinct from floor staff.
      role: "cashier", name: "Cage. Okafor", outfit: "banker",
      at: [cashierP.x, cashierP.z], face: yawTo(-1, 0), post: "pinned", pose: "stand",
      dialogue: CASHIER_LINES,
    }, function () {
      const cashier = ctx.rig({ shirt: 0xe8dcc0, pants: 0x22262c, skin: 0x6b4937, vest: 0x6e1524 }).at(cashierP.x, cashierP.z, yawTo(-1, 0));
      g.add(cashier.g); ctx.idle(cashier, 1.1); return cashier;
    }, "cashier");
    {
      const gp = L(HD - 4.2, -backSide * 3.3);
      queueCast({
        // role "guard" → job "security guard" → Guard Blacks, which carry NO cop
        // flag (cityOutfitIsCop stays false), so he never reads as police. Watchful.
        role: "guard", name: "Security",
        at: [gp.x, gp.z], face: yawTo(-1, 0), post: "pinned", pose: "foldarms",
        dialogue: GUARD_LINES,
      }, function () {
        const guard = ctx.rig({ shirt: 0x2c3038, pants: 0x14100c, skin: 0x6f4c38, cap: 0x2c3038 }).at(gp.x, gp.z, yawTo(-1, 0)).fold();
        g.add(guard.g); ctx.idle(guard, 3.3); return guard;
      });
    }
    {
      const zp = cageP, za = L(HD - 2.4, 0);
      ctx.zone({
        id: "cage", name: "The Cage", note: chipsNote, pos: [zp.x, zp.z], at: [za.x, za.z], y: ff + 1.35, r: 1.6,
        verbs: CAGE_ASKS.map(function (a) {
          return { id: a.id, label: function () { return asIs(a.label()); },
            canShow: function () { const h = V && V.cast && V.cast.cashier; return !!h && !h.ped && a.show(); },     // (the person has these words when he is there)
            onSelect: function () { a.run(V && V.cast && V.cast.cashier); } };
        }),
      });
      ctx.light(za.x, ff + 2.6, za.z, 0xffd48a, 0.8, 8);
    }

    yield;
    // --- the shark's booth: a tufted oxblood banquette in the front corner
    //     by the windows, a marble pedestal table with his lamp, his drink and
    //     his ashtray ---
    {
      const sp = L(-HD + 1.6, os * (HL - 2.2)), syaw = yawTo(1, -os * 0.35);
      const cx = sp.x, cz = sp.z;
      if (k) {
        // local frame: the shark sits at the origin facing local +Z (into the room)
        k.frame(cx, ff, cz, syaw);
        const LEA = 0x5a1418, LEAd = 0x3a0c10, WOOD = 0x2a1a10, BR = 0xc9a24a;
        k.box(0, 0.19, -0.04, 2.3, 0.38, 0.56, WOOD, "gloss");                 // plinth
        k.box(0, 0.43, -0.02, 2.24, 0.12, 0.6, LEA, "gloss");                  // seat cushion
        k.box(0, 0.495, 0.27, 2.2, 0.02, 0.04, LEAd, "gloss");                 // cushion welt
        k.box(0, 0.86, -0.3, 2.24, 0.74, 0.16, LEA, "gloss", -0.12);           // back, raked
        for (let i = -5; i <= 5; i++) k.box(i * 0.2, 0.86, -0.215, 0.012, 0.66, 0.02, LEAd, "gloss", -0.12);  // channel tufting
        k.box(0, 1.25, -0.36, 2.36, 0.06, 0.24, WOOD, "gloss");                // capping rail
        for (const e of [-1, 1]) {
          k.box(e * 1.2, 0.36, 0.2, 0.16, 0.72, 1.0, WOOD, "gloss");           // end panels (the booth wings)
          k.box(e * 1.2, 0.73, 0.2, 0.2, 0.03, 1.04, BR, "metal");
        }
        // the table: cast base, column, marble top with a brass edge
        k.cyl(0, 0.02, 0.75, 0.26, 0.3, 0.04, 0x1a1612, "metal", 0, 0, 0, 20);
        k.cyl(0, 0.38, 0.75, 0.045, 0.06, 0.68, 0x1a1612, "metal", 0, 0, 0, 12);
        k.cyl(0, 0.735, 0.75, 0.46, 0.46, 0.03, 0xe6e0d4, "gloss", 0, 0, 0, 32);
        k.torus(0, 0.735, 0.75, 0.46, 0.012, BR, "metal", Math.PI / 2, 0, 0, null, 32);
        // his lamp, his drink, his ashtray, the cigar
        k.cyl(-0.25, 0.76, 0.6, 0.05, 0.06, 0.02, BR, "metal", 0, 0, 0, 12);
        k.cyl(-0.25, 0.9, 0.6, 0.008, 0.008, 0.26, BR, "metal", 0, 0, 0, 6);
        k.cyl(-0.25, 1.04, 0.6, 0.06, 0.1, 0.1, 0xffc27a, "glow", 0, 0, 0, 14);
        k.cyl(0.18, 0.79, 0.62, 0.036, 0.032, 0.09, 0, "glass", 0, 0, 0, 12);
        k.cyl(0.18, 0.768, 0.62, 0.031, 0.031, 0.04, 0x9a5a1a, "gloss", 0, 0, 0, 12);  // the whisky in it
        k.cyl(0.05, 0.756, 0.92, 0.07, 0.06, 0.03, 0x1c1c22, "gloss", 0, 0, 0, 14);
        k.cyl(0.08, 0.774, 0.92, 0.008, 0.008, 0.12, 0x4a2a14, "solid", 0, 0, Math.PI / 2, 6);
      }
      tableSolid({ x: cx, z: cz, yaw: syaw }, 1.3, 0.5, 1.25);
      // No `dialogue` on purpose: what he does for you is the zone below (ask
      // him for a marker, take it); his terms go over his head via sharkSay().
      // role "shark" → the facade's high-roller look, seated in the booth.
      queueCast({
        role: "shark", name: "The Shark", post: "pinned", pose: "sit",
        at: [cx, cz], face: syaw,
      }, function () {
        const shark = ctx.rig({ shirt: 0x39424e, pants: 0x14100c, skin: 0xae7f63, hair: 0x555a60, shades: true }).at(cx, cz, syaw).sit();
        shark.g.position.y -= 0.28; g.add(shark.g); ctx.idle(shark, 5.2); return shark;
      }, "shark");
      ctx.zone({
        id: "shark", name: "The Shark", note: chipsNote, pos: [w2({ x: cx, z: cz, yaw: syaw }, 0, 1.65).x, w2({ x: cx, z: cz, yaw: syaw }, 0, 1.65).z], at: [cx, cz], y: ff + 1.25, r: 1.6,
        verbs: [
          { id: "take", slot: "e", label: function () { return asIs("Take his marker, " + fmt(LIMITS.LOAN_GIVE) + " in chips"); }, canShow: function () { return !!(V && V.shark) && !V.shark.ped && sharkOffered(); }, onSelect: sharkTake },
          { id: "ask", slot: "e", label: function () { return asIs("Ask for credit"); }, canShow: function () { return !!(V && V.shark) && !V.shark.ped && !sharkOffered(); }, onSelect: sharkAsk },
        ],
      });
      { const lp = w2({ x: cx, z: cz, yaw: syaw }, -0.25, 0.6); ctx.light(lp.x, ff + 1.3, lp.z, 0xff9a4e, 0.6, 5.5); }
    }
    if (k) {
      const fix = new THREE.Group(); fix.name = "casino-fixtures";
      yield* k.buildSteps(fix); g.add(fix);
    }
    yield;
    // --- ambient patrons: real peds milling the slots/roulette so the floor
    //     breathes. Facade-only (no dialogue, no dummy fallback) — before ctx.npc
    //     lands the floor reads exactly as today. Spawn spots sit in open aisle,
    //     clear of the table/slot/cage colliders, and scale with the lot. ---
    if (ctx.npc) {
      // role "patron", post "ambient" → real peds that mill the floor with the
      // normal ped brain (the facade dresses them in the nightlife crowd's dress/
      // suit mix — the dressed-up casino crowd). Spawn spots sit in open aisle,
      // clear of the table/slot/cage colliders, and scale with the lot.
      [
        { at: L(-1.0, os * (HL - 2.3)), face: yawTo(0, os) },     // in the slot aisle
        { at: L(1.2, -3.6), face: yawTo(1, 0) },                  // fronting the wheel
        { at: L(-6.4, 2.0), face: yawTo(1, 0) },                  // coming in past the pit
      ].forEach((p) => queueCast({ role: "patron", at: [p.at.x, p.at.z], face: p.face, post: "ambient" }, null));
    }
    // Spawn the queued cast now if the sim is already live (rebuild) or there's no
    // facade (bare harness → rig dummies); otherwise the first update() tick drains
    // it once the arena is published (real peds — see the CAST section note).
    tryDrainCast(ctx);
  }

  /* ======================= REGISTER ======================================= */
  CBZ.games.register({
    id: "casino", title: "THE GOLDEN ACE",
    venue: { lotKind: "casino" },
    build(ctx, venue) { C = ctx; buildVenue(ctx, venue); buildShoe(); },
    *steps(ctx, venue) { C = ctx; yield* venueSteps(ctx, venue); yield; buildShoe(); },
    // Drain the queued cast into REAL peds on the first live tick (the arena root
    // is published by now, so ctx.npc requisitions real peds instead of dummies).
    update(ctx) { if (V && ctx && ctx.venue === V._venue) tryDrainCast(ctx); },
    api: {
      rules: { handValue, settleBJ, rlPayout, slotPay, slotRTP, wheel: WHEEL_ORDER, red: RED_SET, strip: SLOT_STRIP },
      state: () => (S ? JSON.parse(JSON.stringify(S)) : null),
      // roster of the flagship cast (real peds via ctx.npc, or rig fallbacks) —
      // exposed for tools/probes to assert the cast built.
      cast: () => (V && V.npcs ? V.npcs.length : 0),
      bj: BJ, rl: RL, sl: SL, bag: bag,
      // the stations of every floor, and the one you are standing at
      stations: () => STATIONS.concat(CBZ._casinoTables || [], CBZ._casinoSlots || []).map(prep),
      at: () => liveSt,
      cageDoor: () => (V && V._cageDoor) || null,
      asks: { cage: CAGE_ASKS, deal: bjDeal, hit: bjHit, stand: bjStand, double: bjDouble, split: bjSplit, place: rlPlace, spin: rlSpin, clear: rlClear, pull: slPull },
    },
  });

})();
