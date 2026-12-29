/* ============================================================
   city/peoplewords.js — WHAT ONE SAYS TO A PERSON, IN WHICH ORDER.

   OWNER (2026-12-23): "I hate how there's just these More buttons. Interaction
   options should be based on the situation. You can grab someone, and then it
   adds more interaction options. One option leads to another."

   Forty files hang words on people (Mug, Recruit, Detain, Guard the door,
   Loot, Ransom ...), each for its own reason, and nobody saw the whole: a man
   of one's own crew had sixteen at once. This file is the one that sees them.
   city/interactions.js gatedPool() gives it whatever is possible with this
   person right now; it gives back THREE AT THE MOST, and what has no place
   among the three stands behind the word that leads to it ("Orders" ->
   "Job" -> "Sell here"), through the one mechanism there is for that
   (interactions.js "ONE WORD LEADS TO THE NEXT").

   HOW. A plan is a flat row of what can be there, and a list of GROUPS. As
   long as the row is longer than three, the next group of the list is made:
   those of its members that are there step back behind its word. So a man with
   two orders shows the two orders, and one with nine shows "Orders". An option
   that no plan knows is the person's OWN (his trade, his offer, a quest): it
   comes first, as it is. Nothing is dropped in silence: DROPPED below says of
   each word that a person no longer has where it is found instead.

   The registrations stay where they are, with their conditions. Here are only
   ids. A new word for people needs a line here when it is no person's own.

   CBZ.peopleWords.fold(cand, pass, api) -> options for gatedPool
       api  { alive(o): is it still possible, fire(o), label(o) }
   CBZ.peopleWords.DROPPED, .over (who had more own words than three)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const MAX = 3;
  const her = (t) => !!t && (t.gender === "f" || !!t.female);
  const him = (w) => (t) => w + (her(t) ? " her" : " him");
  // (city/verbword.js cuts a label to its verb: what is said behind a word stands there whole)
  function keep(s) { const V = CBZ.cityVerbWord; if (V && V.keep && s && !/\d/.test(s)) V.keep(s); return s; }

  function presiding() {
    try { return !!CBZ.presidency?.seat?.(); } catch (e) { return false; }
  }
  // Never label a personal threat or robbery as a command to the detail.
  const ROUGH = "Get rough";
  const SECURITY = { id: "security", word: "Security" };
  // one option of several that are never there together, or that come one after another: the first that is there
  const any = function () { return { any: [].slice.call(arguments) }; };
  // (behind its group's word it may be said shorter: "Everyone" -> "Come")
  const as = (id, word) => ({ any: [id], as: word });
  const G = (id, word, of, groups) => ({ id: id, word: word, of: of, groups: groups || [] });

  /* WHERE A WORD WENT that is no longer among a person's. */
  const DROPPED = {
    "ped-swing": "the red button", "cop-punch": "the red button",
    "gp-ransom": "Grab, Ransom", "gp-execute": "Grab, Execute (or the trigger)",
    "rs-dead-drag": "Pick up, Drag",
  };

  // ---- ONE'S OWN PEOPLE -------------------------------------------------------
  // the row is flat; the groups are made in this order, as long as it is too long
  // (a man of your gang has "Order" of its own, city/crewjobs.js: what else he can do for you stands behind "Ask")
  let crewman = false; const COVERED = ["pg-come", "order-come", "pg-hold", "order-hold", "pg-guard", "pg-home", "pg-sell", "ped-promote", "pg-colours", "order-dismiss", "order-stand-down", "order-detain", "order-escort", "order-beat", "order-kill", "order-tail", "ped-mug", "ped-pickpocket", "ped-shakedown", "threaten", "pg-all-come", "pg-all-hold", "pg-all-home"];
  const ORDERS = G("orders", () => crewman ? "Ask" : "Orders", [
    any("pg-come", "order-come", "pg-hold", "order-hold"), any("pg-guard", "pv-clear-room"), "pg-sell",
    any("fol-out", "fol-in"), any("stick-wheel", "pg-cc-drive"), "order-stand-down",
    any("fol-bags", "stick-bagdrop"), any("pg-gun", "loyal-hand-gun"), "loyal-slip-cash", "ped-promote", "pg-colours",
    "capt-castlines", "capt-takehelm", "capt-armup", "pg-home", any("pg-cc-back", "pg-cc-post"), "order-dismiss",
  ], [
    G("off", "Send off", ["pg-home", "pg-cc-back", "order-dismiss"]),
    G("rank", "Rank", ["ped-promote", "pg-colours"]),
    G("give", "Give", ["pg-gun", "loyal-slip-cash", "rank", "ped-promote", "pg-colours"], [G("rank", "Rank", ["ped-promote", "pg-colours"])]),
    G("ship", "Ship", ["capt-castlines", "capt-takehelm", "capt-armup"]),
    G("move", "Move", ["pg-come", "fol-out", "stick-wheel"]),
    G("post", "Post", ["pg-guard", "order-stand-down", "off", "pg-home", "pg-cc-back", "order-dismiss"], [G("off", "Send off", ["pg-home", "pg-cc-back", "order-dismiss"])]),
    G("job", "Job", ["pg-sell", "ship", "capt-castlines", "capt-takehelm", "capt-armup", "fol-bags", "give", "rank", "pg-gun", "loyal-slip-cash", "ped-promote", "pg-colours"], [
      G("give", "Give", ["pg-gun", "loyal-slip-cash", "rank", "ped-promote", "pg-colours"], [G("rank", "Rank", ["ped-promote", "pg-colours"])]),
      G("work", "Work", ["pg-sell", "ship", "capt-castlines", "capt-takehelm", "capt-armup"])]),
  ]);
  const EVERYONE = G("all", "Everyone", [as("pg-all-come", "Come"), as("pg-all-hold", "Hold"), as("pg-all-home", "Go home")]);

  // ---- ABOUT SOMEBODY ELSE: what one's people are to do with him ----------------
  const ONHIM = G("onhim", "Orders", ["order-detain", "order-escort", "order-beat", "order-kill", "order-tail"], [
    G("take", him("Take"), ["order-detain", "order-escort"]),
    G("hurt", him("Hurt"), ["order-beat", "order-kill"]),
  ]);

  // ---- GANGS ------------------------------------------------------------------
  const JOIN = G("join", "Join", ["ped-prospect", "ped-put-in-jump", "ped-put-in-hit"]);
  const MATE = G("mate", "Gang", ["ped-crew-favor", "ped-leave-crew"]);
  const DEAL = G("deal", "Deal", ["pg-truce", "pg-block"]);
  const BRING = G("bring", him("Win over"), ["ped-recruit", "pg-favour"]);
  const ROB = G("rob", "Rob", ["ped-mug", "ped-pickpocket", "ped-shakedown", "guard-card"], [G("pockets", "Pockets", ["ped-pickpocket", "guard-card"])]);
  // (what passes from hand to hand between him and his man: one after the other)
  const MONEY = any("thief-mate", "pg-collect", "stick-pay");
  const BRIBE = any("guard-bribe", "gate-bribe", "official-grease", "vip-bench-pay");

  /* WHOEVER STANDS IN THE STREET: a stranger, a dealer, a guard, a policeman, a boss, one of one's own. His own words come
     first; then what he and you are to each other; then what your people do with him; what is done against him last. */
  const STREET = {
    of: ["order-call-off", MONEY, "ped-put-in-work", ORDERS, EVERYONE, JOIN, MATE, DEAL, BRING, BRIBE, ONHIM, ROB, "threaten", "rs-hand-grab"],
    groups: [
      // A folded street row must keep the grab beside Rob and Threaten.
      // Holding E still works, even with the submenu closed.
      G("rough", ROUGH, ["rob", "threaten", "rs-hand-grab"]),
      G("lean", him("Deal with"), ["rough", "rob", "threaten", "onhim", "rs-hand-grab"]),
      // the General (city/presidency.js), the captain at the gate (city/president_public.js), the broker (city/boatyard.js),
      // the council (games/government.js), Mona on the quay (games/ocean.js): people with a whole trade of their own
      G("buy-jets", "Buy", ["pres-buy-jet", "pres-buy-heavy", "pres-buy-b2", "pres-buy-warhead", "pres-buy-mop"], [G("bombers", "Bombers", ["pres-buy-heavy", "pres-buy-b2"]), G("bombs", "Bombs", ["pres-buy-warhead", "pres-buy-mop"])]),
      G("cap-line", "Hold line", ["pv-cap-shield", "pv-cap-more", "pv-cap-standdown", "orders"]),
      G("cap-clear", "Disperse", ["pv-cap-gas", "pv-cap-gas-wheel", "pv-cap-push", "pv-cap-fire"]),
      G("cap-crowd", "Calm them", ["pv-cap-leader", "pv-cap-between"]),
      G("bk-buy", "Buy", ["broker-buy", "broker-finance"]),
      G("bk-other", "Other boat", ["broker-next", "broker-prev"]),
      G("bk-mine", "My boats", ["broker-mine", "broker-dues", "broker-out0", "broker-out1", "broker-out2", "broker-out3", "broker-sell0", "broker-sell1", "broker-sell2", "broker-sell3"], [
        G("bk-paper", "Papers", ["broker-mine", "broker-dues"]),
        G("bk-find", "Find", ["broker-out0", "broker-out1", "broker-out2", "broker-out3"], [G("bk-find2", "Another boat", ["broker-out2", "broker-out3"])]),
        G("bk-sell", "Sell", ["broker-sell0", "broker-sell1", "broker-sell2", "broker-sell3"], [G("bk-sell2", "Another boat", ["broker-sell2", "broker-sell3"])])]),
      G("seat-offer", "Offer", ["gov-seat-give", "gov-seat-bribe"]),
      G("clerk-ask", "Ask", ["gov-clerk-ask", "gov-clerk-next", "gov-clerk-mine"]),
      G("clerk-rule", "Proclaim", ["gov-clerk-doct-fascism", "gov-clerk-doct-communism", "gov-clerk-doct-dictatorship"]),
      G("marla-pay", "Pay", ["airport-marla-pay500", "airport-marla-payoff"]),
      G("marla-ask", "Ask", ["airport-marla-ask", "airport-marla-note", "npc-talk"]),
      G("mona-play", "Play", ["ocean-mona-shark", "ocean-mona-salvage"]),
      G("mona-buy", "Buy", ["ocean-mona-o2", "ocean-mona-bolts", "ocean-mona-chum"]),
      G("mona-ask", "Ask", ["npc-talk", "mona-play"]),
      G("deal", "Deal", ["deal", "pg-truce", "pg-block", "bring", "ped-recruit", "pg-favour"], [G("bring", him("Win over"), ["ped-recruit", "pg-favour"])]),
      G("ask", "Ask", ["join", "ped-prospect", "ped-put-in-jump", "ped-put-in-hit", "deal", "pg-truce", "pg-block", "bring", "ped-recruit", "pg-favour", "ped-put-in-work", "mate", "ped-crew-favor", "ped-leave-crew"], [
        G("join", "Join", ["ped-prospect", "ped-put-in-jump", "ped-put-in-hit"]), G("mate", "Gang", ["ped-crew-favor", "ped-leave-crew", "ped-put-in-work"])]),
      G("lean", him("Lean on"), ["guard-bribe", "gov-seat-file", "rough", "rob", "threaten", "onhim", "rs-hand-grab"]),
      G("lean", him("Deal with"), ["pres-dismiss", "lean", "rough", "rob", "threaten", "onhim", "rs-hand-grab"]),
      G("onhim", "Orders", ["order-call-off", "rough", "rob", "threaten", "onhim", "rs-hand-grab"]),
    ],
  };

  // ---- A GUN IS HELD ON HIM -----------------------------------------------------
  // (what only this man can be made to do comes first: the vault, the drawer, his vote)
  const AIM = { of: ["rs-cuff-gp", "gp-rob", "gp-hostage"], groups: [
    G("take", him("Take"), ["rs-cuff-gp", "gp-hostage"]),
    G("demand", "Demand", ["gp-rob", "keep-vault", "keep-drawer", "milli-shakedown", "official-lean", "vip-bench-lean"])] };

  // ---- HE IS TIED: brought along, brought in, let go, and what is still on him ----
  const TIED = {
    of: [any("rs-march", "rs-stand"), any("rs-stuff", "fol-in", "fol-out", "cu-jail", "rs-call-unit"),
      any("cu-search", "ped-ko-loot", "ped-mug", "ped-pickpocket", "guard-card", "ped-ko-armor", "ped-ko-strip"),
      "loyal-prisoner-join", "loyal-prisoner-ransom", "pir-worth", any("cu-execute", "order-kill"),
      any("rs-cut-loose", "cu-let-go", "pir-cut-loose")],
    groups: [
      G("deal", him("Deal with"), ["cu-search", "loyal-prisoner-join", "loyal-prisoner-ransom", "pir-worth", "cu-execute"], [
        G("bargain", "Bargain", ["loyal-prisoner-join", "loyal-prisoner-ransom", "pir-worth"])]),
      G("take", him("Take"), ["rs-march", "rs-stuff"]),
    ],
  };
  const TIED_BY = ["rs-march", "rs-stand", "rs-cut-loose", "cu-jail", "cu-let-go", "pir-cut-loose"];

  /* A BODY, dead or out cold. What is in his pockets, then what is left on him: nobody strips a man under his armour. */
  const POCKETS = any("order-call-off", "thief-take", "ped-ko-loot", "corpse-loot", "corpse-keys", "guard-card", "ped-ko-armor", "corpse-armor", "ped-ko-strip", "corpse-clothes");
  const BODY = {
    of: [POCKETS, any("rs-cuff", "rs-cuff-gp"), any("rs-dead-carry", "rs-hand-grab"), "order-detain", "order-kill"],
    groups: [G("deal", him("Deal with"), ["rs-cuff", "order-detain", "order-kill"])],
  };

  // Punch with the trigger. Throw stays reachable even by a car or a desk.
  const HAND = {
    of: ["rs-hand-throw", "rs-hand-shield", "rs-hand-rob", "rs-hand-ransom", any("rs-hand-stow", "rs-hand-carry"), "rs-hand-cuff", "rs-hand-up", "rs-hand-drag", "rs-hand-execute", "rs-hand-drop"],
    groups: [
      G("demand", "Demand", ["rs-hand-rob", "rs-hand-ransom"]),
      G("take", him("Take"), ["rs-hand-stow", "rs-hand-cuff"]),
      G("take", him("Take"), ["take", "rs-hand-stow", "rs-hand-cuff", "rs-hand-rob"]),
      G("end", "End it", ["rs-hand-execute", "rs-hand-drop"]),
    ],
  };

  // ---- the folding ----------------------------------------------------------------
  /* node: { k: key, o: option, as } or { k: key, g: group, kids: [node], loose: made because the row was too long } */
  const norm = (id) => String(id || "").replace(/^gov-seat\d+-/, "gov-seat-").replace(/^pres-dismiss-.*/, "pres-dismiss").replace(/^.*:npc-talk:.*/, "npc-talk");
  function pick(item, have, out) {
    if (typeof item === "string") { const o = have.get(item); if (o) { have.delete(item); out.push({ k: item, o: o }); } return; }
    if (item.any) {
      // (the first of them that is there; the others are the same deed, or their turn comes after it)
      let done = false; for (let i = 0; i < item.any.length; i++) { const o = have.get(item.any[i]); if (!o) continue; have.delete(item.any[i]); if (!done) { done = true; out.push({ k: item.any[0], o: o, as: item.as }); } }
      return;
    }
    const kids = []; for (let i = 0; i < item.of.length; i++) pick(item.of[i], have, kids);
    if (kids.length === 1) { const c = kids[0]; out.push(c.kids ? { k: item.id, g: item, kids: c.kids } : Object.assign(c, { was: item.id, as: undefined })); }
    else if (kids.length) out.push({ k: item.id, g: item, kids: fit(kids, item.groups, MAX) });
  }
  // the members of a group that are there step back behind its word (never one alone)
  function gather(row, g) {
    const L = []; for (let i = 0; i < row.length; i++) if (g.of.indexOf(row[i].k) >= 0 || row[i].was && g.of.indexOf(row[i].was) >= 0) L.push(row[i]);
    if (L.length < 2) return row;
    const open = (x) => !!x.kids && (x.loose || x.k === g.id);                     // (a group made for want of room is taken apart again where there is room behind the new word)
    let n = 0; for (let i = 0; i < L.length; i++) n += open(L[i]) ? L[i].kids.length : 1;
    let kids = []; for (let i = 0; i < L.length; i++) if (open(L[i]) && n <= MAX) kids = kids.concat(L[i].kids); else kids.push(L[i]);
    const at = row.indexOf(L[0]), out = row.filter((x) => L.indexOf(x) < 0); out.splice(at, 0, { k: g.id, g: g, kids: fit(kids, g.groups, MAX), loose: true }); return out;
  }
  function fit(row, groups, n) { for (let i = 0; i < groups.length && row.length > n; i++) row = gather(row, groups[i]); return row; }

  // Overflow is a menu, never a label listing the actions it contains.
  // Related force actions can share a single heading.
  const securityAction = /^(?:order-|rs-|cu-|gp-|pv-cap-|guard-|ped-(?:mug|pickpocket|shakedown)|threaten|rough|onhim|rob|hurt|hands|orders|take|lean)/;
  function named(L, api) {
    const security = L.every(n => each(n, o => securityAction.test(norm(o.id)) || o.bad));
    const kids = [];
    for (const n of L) {
      // Flatten a previous grouping instead of repeating its heading.
      if (security && (n.k === "rough" || n.k === "ask") && n.kids) kids.push(...n.kids);
      else kids.push(n);
    }
    const words = kids.map(n => n.o && (n.as || api.label(n.o) || "").split(/\s+/)[0]);
    const shared = words[0] && words.every(w => w === words[0]) && /^(Buy|Sell|Take|Give|Pay|Hire|Call|Ask|Send|Open|Visit|Equip|Wear|Order|Join|Choose)$/i.test(words[0]);
    const word = security ? ROUGH : shared ? words[0] : "More";
    return { k: "pack", g: { id: "pack", word }, kids: packed(kids, api) };
  }
  function packed(L, api) {
    if (L.length <= MAX) return L;
    // Each page exposes two real choices, so identical category names never
    // compete for a button. Stale actions are still checked by behind().
    return [L[0], L[1], { k: "next", g: { id: "next", word: "More" }, kids: L.slice(2) }];
  }
  const pack = (row, api) => row.length > MAX ? [row[0], row[1], named(row.slice(2), api)] : row;
  /* A THING, A CAR, AN ANIMAL: the same rule and the same three. What is honest first, as it was registered; what is a crime
     behind "By force" while there is something honest to do; a long list of goods behind their names. */
  function things(cand, pass, api) {
    const out = [], good = [], back = [], bad = [];
    for (const o of pass) { if (o.speak) { out.push(o); continue; } (o.bad && !o.thumb ? bad : o.wheel ? back : good).push({ k: o.id, o: o }); }
    let row = good.concat(back); if (row.length && bad.length > 1) row = row.concat({ k: "force", g: { id: "force", word: "By force" }, kids: packed(bad, api) }); else row = row.concat(bad);
    for (const n of pack(row, api)) out.push(top(n, cand, api, null)); return out;
  }

  const over = {};
  const wordOf = (g, t) => keep(typeof g.word === "function" ? g.word(t) : g.word);
  const leaves = (n, f) => n.o ? f(n.o) : n.kids.some((k) => leaves(k, f));
  const each = (n, f) => n.o ? f(n.o) : n.kids.every((k) => each(k, f));

  function fold(cand, pass, api) {
    const t = cand.t, ls = cand.layers || [], held = ls.indexOf("pedheld") >= 0, body = ls.indexOf("corpse") >= 0;
    const have = new Map(), out = [], own = [], ids = {}; let ko = false;
    for (let i = 0; i < pass.length; i++) { const o = pass[i], id = norm(o.id); if (o.speak) out.push(o); else if (DROPPED[id] || held && o.offer) continue;      // (what he wanted of one is not asked by the collar)
      else if (have.has(id)) own.push({ k: id + "#" + i, o: o }); else have.set(id, o); ids[id] = 1; }
    crewman = !!ids["crew-order"]; if (crewman) for (const k of COVERED) have.delete(k);
    ko = !body && !held && !!(CBZ.cityIsKnockedOut && t && CBZ.cityIsKnockedOut(t));
    // whoever gave him all he had is not asked again while he lies tied
    const tied = !held && !body && TIED_BY.some((k) => ids[k]); if (tied && t && t.robbed) { have.delete("ped-mug"); have.delete("ped-pickpocket"); }
    let P = held ? HAND : body || ko && !tied ? BODY : tied ? TIED : cand.gunpoint ? AIM : STREET;
    // Keep the actual target and eligibility checks on the original orders.
    // Held, gunpoint and custody scenes have their own actions.
    const direct = [];
    if (P === STREET || P === BODY && ko || P === TIED) {
      pick("order-shoot", have, direct);
      pick("order-detain", have, direct);
      if (!have.has("cu-execute")) pick("order-kill", have, direct);
    }
    // Commanding a guard and directing the rest of the detail at that
    // person are distinct. Keep Order available on the guard's own card.
    const security = direct.length && (presiding() || CBZ.cityOrders2?.hasSecurity?.() || ids["order-shoot"]);
    const front = [];
    if (security && P === STREET) {
      for (const id of ["order-call-off", "order-escort", "order-tail"]) pick(id, have, direct);
      // A seller, live offer or surrender prompt must still own its card.
      const service = ls.includes("ped:vendor") || ids["cop-surrender"] || pass.some(o => o.offer || o.counter || o._reply);      // (_reply: he asked, and waits for the answer: campaign_ui.js. A senator before the desk had Grab, Threaten, Security and no way to speak to him)
      if (!service) {
        pick("order-security", have, front);
        pick("rs-hand-grab", have, front);
        if (front.length < MAX - 1) pick("threaten", have, front);
      }
    }
    const have0 = have.get("rs-hand-grab") || null, quiet = [], hush = function (id) { const o = have.get(id); if (o) { have.delete(id); quiet.push(o); } }; if (crewman && !held) hush("rs-hand-grab");
    let hands = null; if (P === TIED) { hands = have.get("rs-hand-grab") || null; if (hands) have.delete("rs-hand-grab"); }
    if (held) {
      const host = !!ids["rs-hand-ransom"];
      if (host) hush("rs-hand-throw");
      if (!host) hush("rs-hand-execute");                                           // (first he is held before the gun: "Hostage", then "Execute")
      if (ids["rs-hand-drag"] || ids["rs-hand-up"]) hush("rs-hand-rob");            // (whoever hangs over a shoulder is searched on the ground: "Drop", "Loot")
      if (have.has("rs-hand-shield") && have.has("rs-hand-rob") && !have.has("rs-hand-stow") && !have.has("rs-hand-cuff")) { hush("rs-hand-carry"); hush("rs-hand-throw"); }     // (Hostage, Rob, Drop; what else once he is robbed, or the gun is away)
    }
    let row = []; for (let i = 0; i < P.of.length; i++) pick(P.of[i], have, row);
    // what no plan knows is his own, and comes first
    const mine = []; for (const e of have) mine.push({ k: e[0], o: e[1] }); for (const e of own) mine.push(e);
    mine.sort((a, b) => pass.indexOf(a.o) - pass.indexOf(b.o));
    row = mine.concat(row); const shop = ls.indexOf("ped:vendor") >= 0 || mine.some((n) => n.o.counter);
    // (one's man has money for one, or waits for his: "Everyone" is said to another, or a moment later)
    const is = (n, k) => n.k === k || n.was === k;
    if (P === STREET && row.length > MAX && row.some((n) => is(n, "orders"))) row = row.filter((n) => !is(n, "all"));
    /* THE POLICE WANT HIM: he gives himself up, he talks, he pays. What he threatens them with comes after he has talked. */
    let after = null; if (P === STREET && ids["cop-alibi"] && ids["cop-surrender"] && row.length > MAX) { const F = row.filter((n) => is(n, "threaten") || is(n, "onhim") || n.k === "rs-hand-grab"); if (F.length) { row = row.filter((n) => F.indexOf(n) < 0); after = F; if (row.length > MAX) { const b = row.findIndex((n) => is(n, "guard-bribe")); if (b >= 0) after = [{ k: "lean", g: { id: "lean", word: him("Lean on") }, kids: F.length < 3 ? row.splice(b, 1).concat(F) : row.splice(b, 1).concat({ k: "rough", g: { id: "rough", word: ROUGH }, kids: F }) }]; } } }
    row = fit(row, P.groups, shop ? Math.max(MAX, mine.length + 1) : MAX);
    if (!shop && row.length > MAX) {
      // more words of his own than there is room for: the first, and what one can ask him
      const L = row.filter((x) => mine.indexOf(x) >= 0 || /^(join|mate|deal|bring|ask|ped-put-in-work)$/.test(x.was || x.k)); if (L.length > 2) { const g = { id: "ask", word: "Ask" }, at = row.indexOf(L[1]), rest = L.slice(1); row = row.filter((x) => rest.indexOf(x) < 0); row.splice(at, 0, { k: "ask", g: g, kids: rest, loose: true }); }
    }
    // (at a counter his till and his threats are one word, not two of three: "Business to Get rough" stood on a button)
    if (shop && row.length > MAX) { const bad = row.filter((n) => n.k === "rough" || n.o && n.o.bad && mine.indexOf(n) >= 0); if (bad.length > 1) { const kids = []; for (const n of bad) if (n.loose && n.kids) kids.push(...n.kids); else kids.push(n); row = row.filter((n) => bad.indexOf(n) < 0).concat({ k: "rough", g: { id: "rough", word: ROUGH }, kids: packed(kids, api), loose: true }); } }
    row = pack(row, api);
    const at = after ? row.findIndex((n) => n.k === "cop-alibi") : -1; if (after && at < 0) row = row.concat(after);
    if (at >= 0) { const o = row[at].o, wanted = () => ((CBZ.game && CBZ.game.wanted) | 0) > 0;
      const rest = row.filter((n, i) => i !== at).concat(after.length > 1 ? { k: "rough", g: { id: "rough", word: ROUGH }, kids: after } : after);
      row[at] = { k: "cop-alibi", o: like(o, { next: () => wanted() ? rest.map((k) => behind(k, t, api, wanted)) : [] }) }; }
    if (security) {
      // Keep the two personal actions visible. With a downed person or a
      // counter, use those slots for the ordinary context-specific choices.
      // Never nest a second Security heading inside this one.
      for (const n of row) {
        if (n.kids && n.g.word === ROUGH) direct.push(...n.kids);
        else if (front.length < MAX - 1) front.push(n);
        else direct.push(n);
      }
      row = front.concat({ k: SECURITY.id, g: SECURITY, kids: direct });
    } else if (direct.length) {
      // Keep the other choices reachable under their names. The harmful
      // options come last and keep their own keys, never the tap-E alias.
      const room = MAX - direct.length;
      if (row.length > room) row = row.slice(0, room - 1).concat(named(row.slice(room - 1), api));
      row.push(...direct);
    }
    for (let i = 0; i < row.length; i++) out.push(top(row[i], cand, api, P));
    if (hands) { if (row.length < MAX) out.push(hands); else quiet.push(hands); }
    if (P === STREET && have0 && !row.some((n) => n.o === have0)) quiet.push(have0);        // (hold E takes him wherever his word stands)
    for (let i = 0; i < quiet.length; i++) out.push(still(quiet[i]));             // (a key of its own reaches it: hold E, F. It has no word)
    return out;
  }
  // (the same option, with something else about it: whoever compares ids or runs onSelect finds what he knows)
  const like = (o, more) => Object.assign(Object.create(o), more);
  const still = (o) => like(o, { silent: true, wheel: false });
  function top(n, cand, api, P) {
    const thumb = P === TIED;                                                       // (whom one has tied stands by the thumb as whom one holds)
    if (n.o) return n.o.wheel || thumb && !n.o.thumb ? like(n.o, { wheel: false, thumb: thumb || n.o.thumb }) : n.o;
    const t = cand.t;
    const security = n.g === SECURITY;
    return { id: "to-" + n.g.id, label: wordOf(n.g, t), head: true, bad: each(n, (o) => !!o.bad), anyone: leaves(n, (o) => !!o.anyone), thumb: thumb || leaves(n, (o) => !!o.thumb && o.thumb !== "seat"),
      layer: "people", forceYes: true, campaignSafe: true, koOk: true, prio: 0, kids: n.kids, nextName: t && t.nameKnown && t.name || "", nextArmed: security || P === AIM || P === HAND,
      next: () => {
        const kids = n.kids.filter((k) => leaves(k, api.alive));
        // Keep all three orders on one page. If the person has other
        // business, the fourth key leads there without hiding Kill.
        if (security && kids.length > MAX && kids[0].k === "order-shoot" && kids[2].k === "order-kill") {
          const rest = kids.splice(MAX);
          kids.push(rest.length === 1 ? rest[0] : { k: "next", g: { id: "next", word: "More" }, kids: rest });
          return kids.map((k) => behind(k, t, api));
        }
        return packed(kids, api).map((k) => behind(k, t, api));
      } };
  }
  function behind(n, t, api, only) {
    if (n.o) { const o = n.o; if (typeof o.label === "string") keep(o.label);
      return { id: o.id, label: n.as || (() => api.label(o)), bad: !!o.bad, harm: !!o.harm, say: o.say, head: true, canShow: () => (!only || only()) && api.alive(o), fn: () => api.fire(o) }; }
    return { id: "to-" + n.g.id, label: wordOf(n.g, t), bad: each(n, (o) => !!o.bad), head: true, canShow: () => (!only || only()) && leaves(n, api.alive), next: () => packed(n.kids.filter((k) => leaves(k, api.alive)), api).map((k) => behind(k, t, api)) };
  }

  CBZ.peopleWords = { fold: fold, things: things, DROPPED: DROPPED, over: () => Object.keys(over), MAX: MAX, plans: { STREET: STREET, AIM: AIM, TIED: TIED, BODY: BODY, HAND: HAND, ORDERS: ORDERS, EVERYONE: EVERYONE, ONHIM: ONHIM } };
})();
