/* ============================================================
   city/peoplewords.js — WHAT ONE SAYS TO A PERSON, AND WHAT ONE DOES WITH HIM.

   OWNER (2026-12-23): "I hate how there's just these More buttons. Interaction options should be based on the situation.
   You can grab someone, and then it adds more interaction options. One option leads to another."
   OWNER (2026-12-29): "really focus in on the interaction option map and how it gets dumb and repetitive ... when I press
   the order button which should be kill, detain, fire, it's kill, detain, shoot. Why have a shoot and kill option both."

   Forty files hang words on people (Rob, Recruit, Detain, Loot, Ransom ...), each for its own reason. This is the one that
   sees them all: city/interactions.js gatedPool() gives it whatever is possible with this person right now, and it gives
   back what stands on his card.

   THE GRAMMAR, the same for everybody:
     1. what he is FOR: his trade, his offer, his answer, what you two have open. A trade with many goods leads on by its
        own name (Buy, Sell, Pay). A word that only means "the rest" does not exist: no More, no Security, no Get rough.
     2. what lies between you: Recruit, Truce, Bribe, Hold / Follow.
     3. what is done to him: Rob (behind his back it is Pickpocket: one of the two, never both), Threaten. Gone once he has
        nothing left, and while it is being done.
     4. ORDER: what your people do with him. Kill, Detain, Fire (he works for you) or Escort out (he does not).
     5. your hands: hold E, Grab. Then he is in your hands, and everything one does with a man in one's hands is there:
        Throw, Rob, Carry, Cuff, Hostage, Let go. For everybody, one's own people too.
   Three words and the hands. When there are more, the one goes that has another way already (BESIDE below): to rob him one
   grabs him or shows a gun; to threaten him one shows a gun, or says it (city/sayline.js finds every word that is possible,
   on the card or not). Nothing is put behind a word that does not say what it leads to.

   The registrations stay where they are, with their conditions. Here are only ids. An id no plan knows is the person's OWN
   and comes first; a new word that belongs to 2, 3 or 4 needs a line here.

   CBZ.peopleWords.fold(cand, pass, api) -> options for gatedPool
       api  { alive(o): is it still possible, fire(o), label(o) }
   CBZ.peopleWords.DROPPED, .over() (who had more words than there is room for: tools/word-map-check.mjs wants none)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const MAX = 3, LETTERS = 4;              // three words beside the hands; four where the letters I J K L are all there is
  // (city/verbword.js cuts a label to its verb: what is said behind a word stands there whole)
  function keep(s) { const V = CBZ.cityVerbWord; if (V && V.keep && s && !/\d/.test(s)) V.keep(s); return s; }
  function presiding() { try { return !!CBZ.presidency?.seat?.(); } catch (e) { return false; } }
  function gunOut() { try { return !!CBZ.cityHasGun?.(); } catch (e) { return false; } }
  // one stands behind his back: his pockets are there and his eyes are not. (Well behind him before it counts, and well round
  // again before it stops: at his side the word flickered between Rob and Pickpocket under the thumb)
  function behindHim(t) {
    const P = CBZ.player && CBZ.player.pos, y = t && t.group && t.group.rotation ? t.group.rotation.y : null; if (!P || y == null || !t.pos) return false;
    const dx = P.x - t.pos.x, dz = P.z - t.pos.z, d = Math.hypot(dx, dz) || 1; return t._atBack = (dx * Math.sin(y) + dz * Math.cos(y)) / d < (t._atBack ? -0.05 : -0.35);
  }

  /* WHERE A WORD WENT that is no longer on anybody's card. */
  const DROPPED = {
    "ped-swing": "the red button", "cop-punch": "the red button",
    "gp-ransom": "Hostage, Ransom", "gp-execute": "Hostage, Execute (or the trigger)",
    "rs-dead-drag": "Pick up, Drag", "ped-promote": "Order, Status, Promote",
  };

  // ---- a man of your gang: what one tells him stands behind his own Order (city/crewjobs.js) --------------------------
  const COVERED = ["pg-come", "order-come", "pg-hold", "order-hold", "pg-guard", "pg-home", "pg-sell", "pg-colours", "order-dismiss", "order-stand-down", "order-detain", "order-escort", "order-beat", "order-kill", "order-tail", "ped-mug", "ped-pickpocket", "ped-shakedown", "threaten"];

  // ---- the words that are one word: the first of them that is there ---------------------------------------------------
  const SLOTS = {
    // what he does for you right now
    post: ["order-come", "order-hold"], ride: ["fol-out", "fol-in", "pg-cc-back"], wheel: ["stick-wheel", "pg-cc-drive"], bags: ["fol-bags", "stick-bagdrop"],
    gun: ["pg-gun", "loyal-hand-gun"], cash: ["loyal-slip-cash"], money: ["thief-mate", "pg-collect", "stick-pay"],
    // what lies between you
    join: ["ped-put-in-jump", "ped-prospect", "ped-put-in-work", "ped-crew-favor"], bribe: ["guard-bribe", "gate-bribe", "official-grease", "vip-bench-pay"],
    // what is on him, one after the other: nobody strips a man under his armour
    pockets: ["thief-take", "cu-search", "ped-ko-loot", "corpse-loot", "corpse-keys", "guard-card", "ped-ko-armor", "corpse-armor", "ped-ko-strip", "corpse-clothes"],
    walk: ["rs-march", "rs-stand"], away: ["rs-stuff", "fol-in", "fol-out", "cu-jail", "rs-call-unit"], loose: ["rs-cut-loose", "cu-let-go", "pir-cut-loose"], bind: ["rs-cuff", "rs-cuff-gp"],
  };
  const ORDERS = ["order-kill", "order-detain", "fire", "order-escort", "order-beat", "order-tail"];
  const TIED_BY = ["rs-march", "rs-stand", "rs-cut-loose", "cu-jail", "cu-let-go", "pir-cut-loose"];

  /* A TRADE WITH MANY GOODS, each behind the word that names them: the captain at the gate (city/president_public.js), the
     council and its clerk (games/government.js), Marla at the airfield (games/airport.js), Mona on the quay (games/ocean.js),
     the broker (city/boatyard.js). Made only while his own words are more than there is room for. */
  const T = (id, word, of) => ({ id: id, word: word, of: of });
  const TRADES = [
    T("cap-line", "Hold line", ["pv-cap-shield", "pv-cap-more", "pv-cap-standdown"]),
    T("cap-clear", "Disperse", ["pv-cap-gas", "pv-cap-gas-wheel", "pv-cap-push", "pv-cap-fire"]),
    T("cap-crowd", "Calm them", ["pv-cap-leader", "pv-cap-between"]),
    T("bk-buy", "Buy", ["broker-buy", "broker-finance"]),
    T("bk-other", "Other boat", ["broker-next", "broker-prev"]),
    T("bk-find", "Find boat", ["broker-out0", "broker-out1", "broker-out2", "broker-out3"]),
    T("bk-sell", "Sell boat", ["broker-sell0", "broker-sell1", "broker-sell2", "broker-sell3"]),
    T("bk-paper", "Papers", ["broker-mine", "broker-dues"]),
    T("seat-offer", "Offer", ["gov-seat-give", "gov-seat-bribe"]),
    T("clerk-ask", "Ask", ["gov-clerk-ask", "gov-clerk-next", "gov-clerk-mine"]),
    T("clerk-rule", "Proclaim", ["gov-clerk-doct-fascism", "gov-clerk-doct-communism", "gov-clerk-doct-dictatorship"]),
    T("marla-pay", "Pay", ["airport-marla-pay500", "airport-marla-payoff"]),
    T("marla-ask", "Ask", ["airport-marla-ask", "airport-marla-note", "npc-talk"]),
    T("mona-play", "Play", ["ocean-mona-shark", "ocean-mona-salvage"]),
    T("mona-buy", "Buy", ["ocean-mona-o2", "ocean-mona-bolts", "ocean-mona-chum"]),
  ];

  const norm = (id) => String(id || "").replace(/^gov-seat\d+-/, "gov-seat-").replace(/^(?:pres|wing)-dismiss-.*/, "fire").replace(/^order-(?:dismiss|fire)$/, "fire").replace(/^.*:npc-talk:.*/, "npc-talk");
  const over = {};
  const leaves = (n, f) => n.o ? f(n.o) : n.kids.some((k) => leaves(k, f));
  const each = (n, f) => n.o ? f(n.o) : n.kids.every((k) => each(k, f));
  const word = (id, w, kids) => ({ k: id, word: w, kids: kids });

  // members of a trade that are there step back behind its word (never one alone)
  function gather(row, g) {
    const L = row.filter((n) => g.of.indexOf(n.k) >= 0); if (L.length < 2) return row;
    const at = row.indexOf(L[0]), out = row.filter((n) => L.indexOf(n) < 0); out.splice(at, 0, word(g.id, g.word, L)); return out;
  }
  // goods that begin with the same verb are one verb: "Buy a rod", "Buy bait" -> Buy
  function alike(row, api, n) {
    const by = {}; for (const x of row) if (x.o) { const w = String(api.label(x.o) || "").replace(/<[^>]*>/g, "").trim().split(/\s+/)[0]; if (/^(Buy|Sell|Take|Give|Pay|Hire|Call|Ask|Send|Open|Visit|Wear|Order|Choose|Rent|Play|Bet)$/i.test(w)) (by[w] = by[w] || []).push(x); }
    for (const w of Object.keys(by).sort((a, b) => by[b].length - by[a].length)) { if (row.length <= n) break; if (by[w].length > 1 && by[w].length < row.length) row = gather(row, { id: "all-" + w.toLowerCase(), word: w, of: by[w].map((x) => x.k) }); }
    return row;
  }

  // ================================================================ the card
  function fold(cand, pass, api) {
    const t = cand.t, ls = cand.layers || [], held = ls.indexOf("pedheld") >= 0, body = ls.indexOf("corpse") >= 0;
    const have = new Map(), out = [], twice = [], ids = {};
    for (let i = 0; i < pass.length; i++) {
      const o = pass[i], id = norm(o.id); ids[id] = 1;
      if (o.speak) out.push(o); else if (DROPPED[id] || held && o.offer) continue;                  // (what he wanted of one is not asked by the collar)
      else if (have.has(id)) twice.push({ k: id + "#" + i, o: o }); else have.set(id, o);
    }
    const crewman = !!ids["crew-order"]; if (crewman) for (const k of COVERED) have.delete(k);
    const ko = !body && !held && !!(CBZ.cityIsKnockedOut && t && CBZ.cityIsKnockedOut(t));
    const tied = !held && !body && TIED_BY.some((k) => ids[k]); if (tied && t && t.robbed) { have.delete("ped-mug"); have.delete("ped-pickpocket"); }
    const take = function (id) { const o = have.get(id); if (!o) return null; have.delete(id); return { k: id, o: o }; };
    const one = function (key) { let r = null; for (const id of SLOTS[key]) { const n = take(id); if (n && !r) r = Object.assign(n, { slot: key }); } return r; };      // (the others are the same deed, or their turn comes after it)
    const row = [], put = function () { for (const n of arguments) if (n) row.push(n); };
    const hands = take("rs-hand-grab");
    let room = MAX;

    // what your people do with him, behind the one word for it
    const orders = function () {
      const L = []; for (const id of ORDERS) { const n = take(id); if (n) L.push(n); }
      if (!L.length) return null; if (L.length === 1 && L[0].k === "fire") return L[0];
      return word("order", "Order", L);
    };
    // to take what he has: from behind his pockets, to his face all of it
    const rob = function () {
      const back = behindHim(t), a = take("ped-pickpocket"), b = take("ped-shakedown") || take("ped-mug"); take("ped-mug"); const c = take("guard-card"); return c && back ? c : back && a ? a : b || a || c;
    };

    if (held) {
      // THE MAN IN YOUR HANDS. All of it at once: here nothing leads to anything
      const host = !!ids["rs-hand-ransom"]; if (host) { take("rs-hand-throw"); take("rs-hand-carry"); } else take("rs-hand-execute");         // (first he is held before the gun: Hostage, then Execute)
      if (ids["rs-hand-drag"] || ids["rs-hand-up"]) take("rs-hand-rob");                              // (whoever hangs over a shoulder is searched on the ground: Drop, Loot)
      const stow = take("rs-hand-stow"); if (stow || gunOut() && !host) take("rs-hand-carry");
      put(take("rs-hand-throw"), take("rs-hand-shield"), take("rs-hand-execute"), take("rs-hand-ransom"), take("rs-hand-rob"), stow || take("rs-hand-carry") || take("rs-hand-up"), take("rs-hand-drag"), take("rs-hand-cuff"), take("rs-hand-drop"));
      room = LETTERS + 3;                                                                              // (letting go, tying and the car have keys of their own: E, hold E, F)
      for (const e of have) if (/^(?:rs-hand|milli-)/.test(e[0])) put({ k: e[0], o: e[1] }); have.clear();
    } else if (body || ko && !tied) {
      put(take("order-call-off"), one("pockets"), one("bind"), take("rs-dead-carry"), orders()); for (const id of ["ped-mug", "ped-pickpocket", "threaten"]) have.delete(id); room = LETTERS;
    } else if (tied) {
      put(one("walk"), one("away"), one("pockets") || rob(), take("loyal-prisoner-join"), take("loyal-prisoner-ransom") || take("pir-worth"), take("cu-execute"), orders(), one("loose")); have.delete("threaten"); room = LETTERS;
    } else if (cand.gunpoint) {
      put(take("gp-rob"), one("bind"), take("gp-hostage"), orders()); have.delete("threaten");
    } else {
      put(take("order-call-off"), take("order-stand-down"), one("post"), one("money"), take("cop-surrender"), take("cop-alibi"), crewman ? take("crew-order") : null);
      const mid = [one("ride"), one("wheel"), one("bags"), one("gun"), one("cash"), one("join"), take("ped-put-in-hit"), take("ped-leave-crew"), take("pg-truce"), take("pg-block"), take("ped-recruit"), take("pg-favour"), one("bribe"), rob(), take("pv-clear-room"), take("threaten"), orders()];
      // (HIS OWN, whatever no plan knows, comes before what lies between you)
      for (const e of have) put({ k: e[0], o: e[1], own: true }); have.clear(); for (const e of twice.splice(0)) put(Object.assign(e, { own: true }));
      put.apply(null, mid);
    }
    let L = row; for (const e of have) L.push({ k: e[0], o: e[1], own: true }); if (!held) for (const e of twice) L.push(Object.assign(e, { own: true }));
    if (body || ko || tied || cand.gunpoint) L = L.filter((n) => n.own).concat(L.filter((n) => !n.own));
    const own = L.filter((n) => n.own).sort((a, b) => pass.indexOf(a.o) - pass.indexOf(b.o)); { let i = 0; L = L.map((n) => n.own ? own[i++] : n); }

    // (whoever is only just coming round still lies there: nobody asks that one for work)
    if (!held && !body && !ko && !tied && t && t.state === "ko") L = [];
    // to his back one says nothing, and nothing to somebody who is running for it, or swinging at one: there it is his pocket, and your hands
    if (!held && !tied && !ko && !body && !crewman && t && (t.state === "flee" || t.state === "fight" && t.rage || L.some((n) => n.k === "ped-pickpocket"))) L = L.filter((n) => !BESIDE.toHisFace[n.k]);
    // ---- three words, and the hands. Which goes: the one that has another way
    const shop = ls.indexOf("ped:vendor") >= 0 || own.some((n) => n.o.counter);
    const pres = presiding(), full = () => L.length > room;
    if (pres && !held && !tied && !ko && !body) L = L.filter((n) => !BESIDE.robbing[n.k]);              // (a president who wants somebody's wallet has hands, or a tax)
    for (const g of TRADES) if (L.filter((n) => n.own).length > room - 1 && full()) L = gather(L, g);
    for (const id of BESIDE.order) if (full()) L = L.filter((n) => (n.slot || n.k) !== id);
    if (full()) { const mine = alike(L.filter((n) => n.own), api, Math.max(1, room - (L.length - own.length))); L = L.filter((n) => !n.own); L = mine.concat(L); }
    if (L.length > (shop ? LETTERS : room)) over[(t && (t.job || t.kind) || "?") + ": " + L.map((n) => n.word || api.label(n.o)).join(", ")] = 1;

    for (let i = 0; i < L.length; i++) out.push(top(L[i], cand, api, held || tied));
    if (hands) out.push(L.length > MAX ? still(hands) : hands.o);                                       // (hold E takes him, whether the word stands there or not)
    return out;
  }
  /* WHAT GOES FIRST WHEN THERE IS NO ROOM, because it has another way: the hands and the gun (rob), the gun and the voice
     (threaten), the telephone and the voice (the rest: city/sayline.js finds them by name). To take what he has goes LAST:
     it went first, and whoever had a job to give, or could be recruited, could not be robbed at all. */
  const BESIDE = {
    robbing: { "ped-mug": 1, "ped-pickpocket": 1, "ped-shakedown": 1 },
    toHisFace: { "threaten": 1, "ped-recruit": 1, "pg-favour": 1, "bribe": 1, "join": 1, "ped-leave-crew": 1, "guard-bribe": 1 },
    order: ["cash", "pg-favour", "threaten", "bags", "guard-card", "ped-leave-crew", "ped-recruit", "loyal-prisoner-join", "gun", "bribe", "ride", "join", "post", "pv-clear-room", "cu-execute", "ped-shakedown", "ped-pickpocket", "ped-mug"],
  };
  /* A THING, A CAR, AN ANIMAL: what is honest first, as it was registered, then what is a crime. A long list of goods stands
     behind the verb they share. */
  function things(cand, pass, api) {
    const out = [], good = [], back = [], bad = [];
    for (const o of pass) { if (o.speak) { out.push(o); continue; } (o.bad && !o.thumb ? bad : o.wheel ? back : good).push({ k: o.id, o: o }); }
    let L = good.concat(back, bad); if (L.length > LETTERS) L = alike(L, api, LETTERS);
    if (L.length > LETTERS + 1) over[(cand.kind || "?") + ": " + L.map((n) => n.word || api.label(n.o)).join(", ")] = 1;
    for (const n of L) out.push(top(n, cand, api, false)); return out;
  }

  // (the same option, with something else about it: whoever compares ids or runs onSelect finds what he knows)
  const like = (o, more) => Object.assign(Object.create(o), more);
  const still = (n) => like(n.o, { silent: true, wheel: false });
  function top(n, cand, api, thumb) {                                                                  // (thumb: whom one holds or has tied stands by the thumb)
    if (n.o) return n.o.wheel || thumb && !n.o.thumb ? like(n.o, { wheel: false, thumb: thumb || n.o.thumb }) : n.o;
    const t = cand.t;
    return { id: "to-" + n.k, label: keep(n.word), head: true, bad: each(n, (o) => !!o.bad), harm: leaves(n, (o) => !!o.harm), anyone: leaves(n, (o) => !!o.anyone), thumb: thumb || leaves(n, (o) => !!o.thumb && o.thumb !== "seat"),
      layer: "people", forceYes: true, campaignSafe: true, koOk: true, prio: 0, kids: n.kids, nextName: t && t.nameKnown && t.name || "", nextArmed: n.k === "order",
      next: () => n.kids.filter((k) => leaves(k, api.alive)).map((k) => behind(k, api)) };
  }
  function behind(n, api) {
    if (n.o) { const o = n.o; if (typeof o.label === "string") keep(o.label);
      return { id: o.id, label: () => api.label(o), bad: !!o.bad, harm: !!o.harm, say: o.say, head: true, canShow: () => api.alive(o), fn: () => api.fire(o) }; }
    return { id: "to-" + n.k, label: keep(n.word), bad: each(n, (o) => !!o.bad), head: true, canShow: () => leaves(n, api.alive), next: () => n.kids.filter((k) => leaves(k, api.alive)).map((k) => behind(k, api)) };
  }

  CBZ.peopleWords = { behindHim: behindHim, fold: fold, things: things, DROPPED: DROPPED, over: () => Object.keys(over), MAX: MAX, LETTERS: LETTERS, ORDERS: ORDERS, SLOTS: SLOTS };
})();
