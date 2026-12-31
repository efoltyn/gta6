/* ============================================================
   president/holler.js — WHAT PEOPLE SAY, READ OFF WHAT HAPPENED.

   Gang City's Holler (city/phone_apps.js) was the right idea in the wrong
   place: a feed that wrote posts about the city's bus and moved nothing.
   Here the feed is the voice of the one world model: every post is read
   off a real event in S.log or a real number in the state (the price at the
   pump, the yield, the war, the crackdown), and the HEAT that decides how
   loud each topic is lives in the model itself (home.js hollerDay), where
   it moves approval, the street and what other governments think of you.

   Every event the model can log has one headline (HEAD), and some have what
   a citizen says (STREET) and what somebody texts you (TEXT). Every matter
   that can reach the desk has what the person bringing it says (line()). A
   term of a deal has one wording (does()), used by the caller, the page and
   the paper alike.

   Posting is a decision: options() hands back the posts a president can make
   right now, and each one is a world action ({type:"post", v}) with real
   effects. Lines are a few words a real person would say, from the real
   situation. No narration, no tutorials, no mechanics explained.

   Pure: no THREE, no DOM. Deterministic (hashes, never Math.random), so
   every player in a room reads the same feed.

   PUBLIC  CBZ.presHoller = { feed(S, me, n), headlines(S, me, n, days),
     headline(S, me, e), options(S, me), line(S, me, m), standing(S, me, role),
     messages(S, me, n), said(S, me, ev), does(S, term, toWhom, who),
     say(S, terms, speaker, listener), page(S, term, me), cname, the, leader,
     surname, pname, goodName, roleWord, money, people, when, boss, localMan }
============================================================ */
(function (root) {
  "use strict";
  const G = (typeof window !== "undefined" && window) || root;
  const CBZ = G.CBZ = G.CBZ || {};
  const W = function () { return CBZ.presWorld; };

  function h(a, b) {
    let x = (a * 2654435761 ^ b * 40503) >>> 0;
    x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
    return (x ^ (x >>> 13)) >>> 0;
  }
  function pick(arr, seed) { return arr[seed % arr.length]; }
  function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function cname(S, id) { const c = S.c[id]; return c ? c.name : "?"; }
  // in a sentence somebody says out loud
  function the(S, id) { const n = cname(S, id); return /^(United|Netherlands|Philippines|Gambia|Bahamas|Maldives|Comoros|Seychelles|Solomon|Marshall|Central African|Dominican Rep|DR Congo|Republic)/.test(n) ? "the " + n : n; }
  function s_(n) { return n + (/s$/.test(n) ? "'" : "'s"); }
  function surname(n) { const a = String(n || "").split(" "); return a[a.length - 1]; }
  function leader(S, id) { const c = S.c[id]; return c ? c.leader.name : "?"; }
  // the office, not the man: "the President", "the Prime Minister"
  function boss(S, id) { const c = S.c[id]; return "the " + ((c && c.leader.title) || "President"); }
  function pname(S, pid) { const p = S.p[pid]; return p ? p.name : "?"; }
  function goodName(id) { const w = W(), g = w && w.GOODS[w.GI[id]]; return g ? g.name.toLowerCase() : id === "all" ? "goods" : id || ""; }
  function money(bn) { bn = +bn || 0; return bn < 1 ? "$" + Math.max(1, Math.round(bn * 1000)) + " million" : bn >= 1000 ? "$" + (bn / 1000).toFixed(1) + " trillion" : "$" + (bn >= 10 ? Math.round(bn) : +bn.toFixed(1)) + " billion"; }
  // how many people, the way anybody says it
  function people(n) {
    n = Math.round(n || 0);
    if (n < 1) return "nobody"; if (n < 10) return ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][n - 1];
    if (n < 100) return String(n); if (n < 1000) return String(Math.round(n / 10) * 10);
    if (n < 1e6) return (n >= 20000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100).toLocaleString("en-US");
    return (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + " million";
  }
  const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function when(S, d) { const a = W().date(d), b = W().date(S.day); return MONTH[a.m] + (a.y !== b.y ? " " + a.y : ""); }
  function laneName(l) { const L = (W().LANES || []).find(function (x) { return x.id === l; }); return L ? L.name : "the strait"; }
  function storm(S, pid) {                               // the same wind has a name per ocean
    const g = W().geo(S).provs[pid], E = CBZ.presEarth || (typeof require === "function" ? require("./earth.js") : null); if (!g || !E) return "storm";
    const lat = E.latN - (g.ly + 0.5) * E.step, lon = E.lonW + (g.lx + 0.5) * E.step;
    return lon < -30 ? "hurricane" : lon > 100 && lat > 0 ? "typhoon" : "cyclone";
  }
  const CALAMITY = { storm: "storm", quake: "earthquake", flood: "flood", fire: "fire" };
  function houseOf(S, id) { const w = W(), c = S.c[id]; return w.house ? w.house(S, c) : "Congress"; }
  // the mayor of a town in the fifty states, the governor of a region everywhere else
  const FIRST = ["Dana", "Marco", "Keisha", "Tomas", "Priya", "Jakob", "Lucia", "Andre", "Mei", "Sami", "Rosa", "Ilya", "Noor", "Femi", "Ana", "Bo"];
  const LAST = ["Reyes", "Novak", "Grant", "Okafor", "Lind", "Haas", "Moreno", "Clarke", "Duarte", "Sato", "Kale", "Brooks", "Varga", "Osei"];
  function localMan(S, pid) { const w = W(), s = h(pid + 3, 77), who = FIRST[s % FIRST.length] + " " + LAST[(s >>> 6) % LAST.length]; return who + ", " + (w.scen(S).kind === "states" ? "mayor of " : "governor, ") + pname(S, pid); }
  function citizen(seed) {
    const f = FIRST[seed % FIRST.length], l = LAST[(seed >>> 5) % LAST.length];
    return { who: f + " " + l, handle: "@" + (f + l.slice(0, 3)).toLowerCase() + (seed % 97), kind: "citizen" };
  }
  function flat(n) { return n.toLowerCase().replace(/[^a-z]/g, ""); }
  function press(S, cid) { return { who: (cid != null && cid >= 0 ? cname(S, cid) : "World") + " News", handle: "@" + (cid != null && cid >= 0 ? flat(cname(S, cid)) : "world") + "news", kind: "press" }; }
  function gov(S, cid) { return { who: leader(S, cid), handle: "@" + flat(cname(S, cid)) + "gov", kind: "leader", cid: cid }; }
  function roleWord(r) { return { general: "General", treasury: "Treasury Secretary", bank: "central bank governor", trade: "trade representative", security: "security chief" }[r] || r; }

  // ============================================================ A TERM, IN WORDS
  /* does(): what one side does, as it follows a name or "you" / "we" / "to":
     P = { me: whom it is done for, mine: the doer's, theirs: the other's }. */
  function does(S, t, P, long) {
    const g = t.g ? goodName(t.g) : "", yrs = long === false ? "" : " for two years";
    switch (t.k) {
      case "tariff0": return "drop " + P.mine + " tariffs";
      case "lift": return "lift " + P.mine + " sanctions";
      case "supply": return "sell " + P.me + " " + P.mine + " " + g + yrs;
      case "loan": return "lend " + P.me + " " + money(t.amt);
      case "cash": return "pay " + P.me + " " + money(t.amt);
      case "arms": return "send " + P.me + " " + money(t.amt) + " in weapons";
      case "base": return "host " + P.theirs + " troops";
      case "freeze": return "stop " + P.mine + " bomb program";
      case "cede": { const p = S.p[t.p | 0]; return p ? (p.owner === t.by ? "hand over " : "give back ") + p.name : "give up land"; }
      case "gate": return "hold people at " + P.mine + " side of the border";
      case "stopArms": return "stop arming " + the(S, t.u);
      case "quit": return "leave " + P.mine + " pact with " + the(S, t.u);
      case "pump": return "pump more oil";
    }
    return "";
  }
  const BOTH = { deal: 1, pact: 1, nonagg: 1, border: 1 };
  const SAID = { deal: "We drop the tariffs on each other", pact: "If one of us gets attacked, the other one helps", nonagg: "We agree not to attack each other", border: "The border stays where it is" };
  const WROTE = { deal: "Free trade between us", pact: "A defense pact", nonagg: "We agree not to attack each other", border: "The border stays as it is" };
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  // out loud, by the one to the other
  function say(S, terms, sp, li) {
    const you = [], we = [], both = [];
    for (const t of terms || []) {
      if (BOTH[t.k]) both.push(SAID[t.k]);
      else if (t.by === li) you.push(does(S, t, { me: "us", mine: "your", theirs: "our" }));
      else we.push(does(S, t, { me: "you", mine: "our", theirs: "your" }));
    }
    const out = [];
    if (you.length) out.push("You " + list(you));
    if (you.length && !we.length && !both.length && you.length === terms.length) both.push("I won't forget it");
    if (we.length) out.push("We " + list(we));
    return out.concat(both).map(function (x) { return x + "."; }).join(" ");
  }
  // on the page of the one it is for
  function page(S, t, me) {
    if (BOTH[t.k]) return WROTE[t.k];
    return t.by === me ? "We " + does(S, t, { me: "them", mine: "our", theirs: "their" }) : "They " + does(S, t, { me: "us", mine: "their", theirs: "our" });
  }
  // in the paper: "Qatar to sell Germany its gas for two years"
  function printed(S, t, a, b) { const by = t.by, to = by === a ? b : a; return the(S, by) + " to " + does(S, t, { me: the(S, to), mine: "its", theirs: s_(the(S, to)) }, false); }
  const PACT = { supply: function (S, e) { return "its " + goodName(e.g) + " contract with "; }, nonagg: function () { return "its promise not to attack "; }, freeze: function () { return "its nuclear promise to "; }, gate: function () { return "its border deal with "; },
    stopArms: function () { return "its arms promise to "; }, border: function () { return "its border treaty with "; }, pump: function () { return "its oil promise to "; } };
  const LINEITEM = { military: "the army budget", security: "the police budget", infra: "roads and power", industry: "money for industry", welfare: "pensions and health", research: "research money", missile: "the missile shield", tax: "taxes" };
  const GOESTO = { military: "the army", security: "the police", infra: "roads and power", industry: "industry", welfare: "pensions and health", research: "research", missile: "the missile shield" };
  const TOPIC = { oil: "the price of oil", food: "food", debt: "the debt", war: "the war", disease: "the epidemic", trade: "trade" };
  const PLANK = { jobs: "jobs", prices: "prices", war: "the war", press: "the press", order: "crime", scandal: "the scandals", tax: "taxes", care: "pensions", debt: "the debt" };
  const OATH = { prices: "prices would come down", jobs: "people would get their jobs back", taxes: "taxes would not go up", peace: "there would be no war", care: "nobody would touch pensions" };
  const CASE = { postpone: "the postponed election", cancel: "the end of elections", martial: "martial law", bankFired: "the firing of the bank governor", crackdown: "the arrests", shut: "the lockdown", gate: "the closed border" };
  const TERMSWORD = { white: "Both sides go back to the old border.", status: "Both sides keep what they hold.", truce: "The fighting stops and the armies stay where they are." };

  // ============================================================ ONE HEADLINE FOR EVERY EVENT
  // (S, e, me) -> the line in the paper; e.c did it
  const N = function (S, e) { return cap1(the(S, e.c)); }, Tn = function (S, e) { return the(S, e.t); };
  const HEAD = {
    war: function (S, e) { return N(S, e) + (e.why === "truce" ? " breaks the truce and attacks " + Tn(S, e) + "." : " declares war on " + Tn(S, e) + "."); },
    strike: function (S, e) { return "Air strike on " + pname(S, e.p) + (e.lost ? ". " + e.lost + " of " + e.wing + " attackers shot down." : "."); },
    nuke: function (S, e) { return e.stopped ? "A nuclear missile aimed at " + pname(S, e.p) + " didn't go off." : "Nuclear detonation over " + pname(S, e.p) + "."; },
    took: function (S, e) { return N(S, e) + (e.back ? " takes back " : " forces take ") + pname(S, e.p) + "."; },
    peace: function (S, e) {
      const by = e.m >= 0 ? " in talks held by " + the(S, e.m) : "";
      return e.terms === "truce" ? "Truce between " + the(S, e.c) + " and " + the(S, e.t) + by + ". No treaty." : N(S, e) + " and " + Tn(S, e) + " make peace" + by + ". " + (TERMSWORD[e.terms] || "");
    },
    capitulated: function (S, e) { return N(S, e) + " surrenders to " + the(S, e.to) + "."; },
    annexed: function (S, e) { return N(S, e) + " annexes " + Tn(S, e) + "."; },
    puppet: function (S, e) { return Tn(S, e) + " now takes its orders from " + N(S, e) + "."; },
    free: function (S, e) { return N(S, e) + " is its own country again."; },
    tariff: function (S, e) { return e.v > 0 ? N(S, e) + " puts " + Math.round(e.v * 100) + "% on " + s_(Tn(S, e)) + " " + goodName(e.good) + "." : N(S, e) + " lifts its " + goodName(e.good) + " tariff on " + Tn(S, e) + "."; },
    sanction: function (S, e) { return N(S, e) + " sanctions " + Tn(S, e) + "."; },
    unsanction: function (S, e) { return N(S, e) + " lifts sanctions on " + Tn(S, e) + "."; },
    embargo: function (S, e) { return N(S, e) + " stops " + goodName(e.good) + " shipments to " + Tn(S, e) + "."; },
    deal: function (S, e) { return N(S, e) + " and " + Tn(S, e) + " sign a trade deal."; },
    allied: function (S, e) { return N(S, e) + " and " + Tn(S, e) + " sign a defense pact."; },
    abandon: function (S, e) { return N(S, e) + " pulls out of its defense pact with " + Tn(S, e) + "."; },
    accord: function (S, e) {
      const one = e.terms.filter(function (t) { return !BOTH[t.k]; }), a = one[0], b = a && one.find(function (t) { return t.by !== a.by; });
      if (!a) return e.terms.some(function (t) { return t.k === "nonagg"; }) ? N(S, e) + " and " + Tn(S, e) + " promise not to attack each other." : "";
      return cap1(printed(S, a, e.c, e.t)) + (b ? ", " + printed(S, b, e.c, e.t) : "") + ".";
    },
    breach: function (S, e) { return N(S, e) + " breaks " + (PACT[e.what] ? PACT[e.what](S, e) : "its word to ") + the(S, e.t) + "."; },
    elsewhere: function (S, e, me) { return e.u === me ? "Turned down here, " + the(S, e.c) + " signs with " + the(S, e.t) + "." : ""; },        // (to everybody else it is the accord itself)
    base: function (S, e) { return cap1(s_(Tn(S, e))) + " troops to be based in " + the(S, e.c) + "."; },
    freeze: function (S, e) { return N(S, e) + " agrees to stop its nuclear program."; },
    ceded: function (S, e) { return N(S, e) + " hands " + pname(S, e.p) + " to " + Tn(S, e) + "."; },
    border: function (S, e) { return N(S, e) + " and " + Tn(S, e) + " settle their border."; },
    bailout: function (S, e) { return N(S, e) + " lends " + Tn(S, e) + " " + money(e.amt) + (e.strings === "bases" ? ", in return for bases." : e.strings === "alliance" ? ", in return for a pact." : e.strings === "trade" ? ", in return for open markets." : "."); },
    betrayed: function (S, e) { return N(S, e) + " walks away from " + money(e.amt) + " it owes " + Tn(S, e) + "."; },
    crisis: function (S, e) { return "Bond auction fails. " + N(S, e) + " ten-year at " + e.y + "%."; },
    crisisOver: function (S, e) { return "Lenders come back to " + the(S, e.c) + "."; },
    "default": function (S, e) { return N(S, e) + " defaults on its debt."; },
    bankFired: function (S, e) { return "Central bank governor fired in " + the(S, e.c) + ". Markets fall."; },
    fall: function (S, e) {
      const who = e.orig ? cap1(boss(S, e.c)) : e.name, at = " in " + the(S, e.c) + ".";
      const why = { election: "loses the election", coup: "is overthrown by the army", ousted: "is removed by his own guards", assassinated: "is assassinated", revolution: "is driven out by the street", capitulated: "falls with the surrender", resigned: "resigns",
        annexed: "loses the country", confidence: "loses a vote of confidence", impeached: "is removed from office" }[e.why] || "is out";
      return who + " " + why + at;
    },
    reelected: function (S, e) { return leader(S, e.c) + " wins another term in " + the(S, e.c) + " with " + e.share + "%" + (e.split ? ", and fewer votes than the other side." : "."); },
    "voted out": function (S, e) { return e.split ? "More votes but fewer regions, and the government falls in " + the(S, e.c) + "." : ""; },
    midterm: function (S, e) { return e.d < -2 ? "Heavy losses for " + boss(S, e.c) + " in " + houseOf(S, e.c) + ": " + -e.d + " seats in a hundred." : e.d > 2 ? "Gains for " + boss(S, e.c) + " in " + houseOf(S, e.c) + "." : "Midterm results don't change much."; },
    rival: function (S, e) { return e.name + " will run against " + boss(S, e.c) + ", on " + (PLANK[e.say] || "jobs") + "."; },
    snap: function (S, e) { return "Early election called in " + the(S, e.c) + "."; },
    stump: function (S, e) { return cap1(boss(S, e.c)) + " speaks in " + pname(S, e.p) + "."; },
    debate: function (S, e) { return e.won < 0 ? cap1(boss(S, e.c)) + " skips the debate. " + e.name + " debates an empty chair." : e.won ? cap1(boss(S, e.c)) + " beats " + e.name + " on the stage." : e.name + " wins the debate."; },
    pledged: function (S, e) { return cap1(boss(S, e.c)) + " promises that " + (OATH[e.what] || "").replace("would", "will") + "."; },
    count: function (S, e) { return e.in + "% of the vote counted. " + cap1(boss(S, e.c)) + " " + (e.share >= 50.05 ? "leads with " : "trails with ") + e.share + "%."; },
    recount: function (S, e) { return "Too close to call: " + e.share + "%. They are counting again."; },
    tabled: function (S, e) { return cap1(houseOf(S, e.c)) + " will vote on " + (LINEITEM[e.what] || "the budget") + "."; },
    voted: function (S, e) { return cap1(houseOf(S, e.c)) + (e.ok ? " passes " : " throws out ") + (e.what === "tax" ? (e.up ? "higher" : "lower") + " taxes, " : (e.up ? "more for " : "less for ") + (GOESTO[e.what] || "the budget") + ", ") + e.yes + " to " + (100 - e.yes) + "."; },
    signed: function (S, e) { return cap1(boss(S, e.c)) + " signs the " + e.name + "."; },
    vetoed: function (S, e) { return cap1(boss(S, e.c)) + " vetoes the " + e.name + "."; },
    overridden: function (S, e) { return cap1(houseOf(S, e.c)) + " overrides the veto. The " + e.name + " is law."; },
    billDied: function (S, e) { return "The " + e.name + " dies unsigned."; },
    survivedVote: function (S, e) { return cap1(boss(S, e.c)) + " survives the vote, " + e.yes + " to " + (100 - e.yes) + "."; },
    acquitted: function (S, e) { return cap1(boss(S, e.c)) + " is acquitted."; },
    ruling: function (S, e) { return "The high court " + (e.ok ? "allows " : "strikes down ") + (CASE[e.what] || "the order") + "."; },
    defiedCourt: function (S, e) { return cap1(boss(S, e.c)) + " says it won't obey the court."; },
    obeyedCourt: function (S, e) { return e.what === "postpone" || e.what === "cancel" ? "There's going to be a vote after all." : ""; },
    walkout: function (S, e) { return cap1(workers(e.g)) + " walk out in " + the(S, e.c) + ", asking for " + e.pc + "%."; },
    strikeOver: function (S, e) { return e.who === "farm" ? "The tractor blockade ends in " + the(S, e.c) + "." : e.who ? "The port's open again in " + the(S, e.c) + "." : e.won ? "The strike in " + the(S, e.c) + " ends after unions win a raise." : "The strike in " + the(S, e.c) + " breaks."; },
    // ---- the door and the works (doors.js)
    pet: function (S, e) {
      const P = e.p != null ? pname(S, e.p) : "", who = cap1(boss(S, e.c)), g = e.g ? goodName(e.g) : "";
      return { wage: ["Minimum wage goes up in " + the(S, e.c) + ".", "No raise this year, unions are told."], plant: ["Government bailout saves the " + g + " works in " + P + " open.", "The " + g + " works in " + P + " closes. " + cap1(people(e.n || 0)) + " out of a job."],
        office: ["Corporate tax drops by a point.", e.left ? "Big employers move their head offices out of " + the(S, e.c) + "." : "Government rejects corporate tax cut."], dig: ["New " + g + " permits around " + P + ".", "No digging around " + P + "."],
        cheap: [who + " taxes grain from " + (e.t != null ? the(S, e.t) : "abroad") + ".", "Government tells farmers bread prices are staying low."], dry: ["Seed money for the farms around " + P + ".", "Family farms are being auctioned off around " + P + "."], diesel: ["Government will help farmers pay for diesel.", "No diesel help for farmers."],
        nurses: ["Hospitals are getting more nurses.", "Nurses walk out of talks with nothing."], reporter: [e.name + ", the reporter, walks free.", e.name + ", the reporter, stays in prison."], pension: ["Pensions are going up.", "Pensions won't go up this year."], arrested: [cap1(people(e.n || 0)) + " protesters released.", "Protesters will face trial."],
        homes: [P + " gets new apartment blocks.", "No new housing for " + P + "."], vets: ["Veterans are getting their back pay.", "Veterans told they'll have to wait."], parade: ["Tanks roll down the avenue in " + pname(S, S.c[e.c].cap) + ".", ""], bread: ["Government caps the price of bread.", "Government won't cap the price of bread."], evict: ["Evictions stop in " + the(S, e.c) + ".", ""] }[e.what][e.ok ? 0 : 1];
    },
    blockade: function (S, e) { return "Tractors block the main roads in " + the(S, e.c) + "."; },
    begun: function (S, e) { return "Work begins on " + workName(S, e) + ". " + cap1(money(e.amt)) + "."; },
    built: function (S, e) { return cap1(workName(S, e)) + (e.w === "games" ? " open." : " opens.") + (e.by ? " " + e.by + " began it in " + when(S, e.from) + "." : ""); },
    late: function (S, e) { return cap1(workName(S, e)) + " will cost " + money(e.amt) + " more, and be late."; },
    halted: function (S, e) { return "Work stops on " + workName(S, e) + ", with " + money(e.amt) + " in the ground."; },
    siteLost: function (S, e) { return cap1(workName(S, e)) + " is behind enemy lines."; },
    sold: function (S, e) { return N(S, e) + " sells the port at " + pname(S, e.p) + " to a company from " + the(S, e.t) + "."; },
    seized: function (S, e) { return N(S, e) + " takes back the port at " + pname(S, e.p) + "."; },
    expelled: function (S, e) { return N(S, e) + " sends home a diplomat from " + the(S, e.t) + "."; },
    spyLost: function (S, e) { return Tn(S, e) + " says " + the(S, e.c) + " tried to buy its diplomat."; },
    swap: function (S, e) { return "Two prisoners swapped on a bridge: " + the(S, e.c) + " and " + the(S, e.t) + " trade prisoners."; },
    denied: function (S, e) { return "A man on trial in " + the(S, e.t) + " says he works for " + the(S, e.c) + "."; },
    expose: function (S, e) {
      const d = when(S, e.from), who = cap1(boss(S, e.c));
      return { warned: who + " knew in " + d + " that the storm was coming to " + pname(S, e.p) + ", but didn't evacuate anyone.", quietArms: who + " has been arming " + (e.t != null ? the(S, e.t) : "a war") + " in secret since " + d + ".",
        donor: who + " took " + (e.name || "a donor") + "'s money in " + d + " and kept it quiet.", cover: who + " had a story killed in " + d + "." }[e.what] || who + " kept something from the country in " + d + ".";
    },
    crackdown: function (S, e) { return "Police clear the streets in " + the(S, e.c) + "."; },
    martial: function (S, e) { return e.on ? "Martial law in " + the(S, e.c) + "." : "Martial law lifted in " + the(S, e.c) + "."; },
    postponed: function (S, e) { return N(S, e) + " postpones its election."; },
    cancelled: function (S, e) { return N(S, e) + " cancels elections."; },
    restored: function (S, e) { return N(S, e) + " will hold elections again."; },
    freePress: function (S, e, me) { return e.c === me ? "The government repeals its press law." : ""; },
    leak: function (S, e, me) { return e.c === me ? "Leaked from a cabinet meeting: the " + roleWord(e.role) + " says " + boss(S, me) + " ignores him." : ""; },
    resigned: function (S, e, me) { return e.c === me ? "The " + roleWord(e.role) + ", " + e.name + ", resigns." : ""; },
    fired: function (S, e, me) { return e.c === me ? cap1(boss(S, me)) + " fires the " + roleWord(e.role) + ", " + e.name + "." : ""; },
    refused: function (S, e, me) { return e.c === me && (e.role === "general" || e.role === "security") ? "Reports the " + roleWord(e.role) + " refused an order." : ""; },
    killed: function (S, e) { return e.name + " of " + Tn(S, e) + " killed." + (e.caught ? " " + N(S, e) + " is blamed." : ""); },
    plotFailed: function (S, e) { return "Attempt on " + (S.c[e.t] && S.c[e.t].leader.original ? boss(S, e.t) + " of " + the(S, e.t) : e.name + "'s life") + " fails." + (e.caught ? " The trail leads to " + the(S, e.c) + "." : ""); },
    coalition: function (S, e) { return "Governments line up against " + the(S, e.c) + "."; },
    coupFailed: function (S, e) { return "Coup attempt fails in " + the(S, e.c) + "."; },
    plotFoiled: function (S, e, me) { return e.c === me ? "Security chief " + e.name + " arrested." : ""; },
    program: function (S, e) { return N(S, e) + " restarts its nuclear program."; },
    bomb: function (S, e) { return N(S, e) + " has the bomb."; },
    incident: function (S, e) { return N(S, e) + " and " + Tn(S, e) + " trade blame over " + ((e.near ? ["a border shooting", "a spy ring", "a seized ship", "a shot-down drone"] : ["a hacked ministry", "a spy ring", "a seized ship", "expelled diplomats"])[e.kind | 0]) + "."; },
    broken: function (S, e) { return "In " + when(S, e.from) + " " + boss(S, e.c) + " said " + (OATH[e.what] || "it would be done") + "."; },
    kept: function (S, e) { return "In " + when(S, e.from) + " " + boss(S, e.c) + " said " + (OATH[e.what] || "it would be done") + ". It happened."; },
    backedDown: function (S, e) { return N(S, e) + " backs down to " + Tn(S, e) + "."; },
    // ---- the border, the talks, the fronts
    mob: function (S, e) { return N(S, e) + " moves its army to " + s_(Tn(S, e)) + " border."; },
    stoodDown: function (S, e) { return N(S, e) + (e.got ? " gets what it asked for and pulls its army back from " : " pulls its army back from ") + the(S, e.t) + "."; },
    defiant: function (S, e) { return N(S, e) + " will not give in to " + the(S, e.t) + "."; },
    redline: function (S, e) { return N(S, e) + " warns " + the(S, e.t) + (e.what === "base" ? " over " + s_(the(S, e.u)) + " troops." : " over its pact with " + the(S, e.u) + "."); },
    alert: function (S, e, me) { return e.c === me ? "The army cancels all leave." : ""; },
    armed: function (S, e) { return N(S, e) + " sends " + (e.amt ? money(e.amt) + " in weapons" : "weapons") + " to " + the(S, e.t) + "."; },
    talks: function (S, e) { return cap1(the(S, e.t)) + " and " + the(S, e.u) + " sit down in " + pname(S, e.p) + "."; },
    talksFail: function (S, e) { return "Talks between " + the(S, e.t) + " and " + the(S, e.u) + " fail."; },
    truceHeld: function (S, e) { return "The truce between " + the(S, e.c) + " and " + the(S, e.t) + " holds, a year and more."; },
    swallowed: function (S, e) { return N(S, e) + " does not answer the strike."; },
    push: function (S, e, me) { return e.c === me || e.t === me ? N(S, e) + " attacks toward " + pname(S, e.p) + "." : ""; },
    pushFail: function (S, e) { return "The attack on " + pname(S, e.p) + " fails."; },
    draft: function (S, e) { return e.up ? N(S, e) + " calls up more men." : N(S, e) + " sends conscripts home."; },
    appeal: function (S, e) { return N(S, e) + " asks the world to act against " + the(S, e.t) + "."; },
    summit: function (S, e) { return e.ok ? "Leaders agree on " + (TOPIC[e.topic] || "a paper") + " in " + pname(S, S.c[e.c].cap) + "." : "Leaders leave " + pname(S, S.c[e.c].cap) + " with nothing on " + (TOPIC[e.topic] || "paper") + "."; },
    // ---- the sea, the weather, the sickness
    laneWarn: function (S, e) { return { mines: "Mines reported in ", boats: "Armed boats seen in ", drought: "Water falling in " }[e.why] ? { mines: "Mines reported in ", boats: "Armed boats seen in ", drought: "Water falling in " }[e.why] + laneName(e.l) + ". Insurers are raising their rates." : "Shippers worry about " + laneName(e.l) + "."; },
    lane: function (S, e) {
      const L = laneName(e.l), who = e.c >= 0 ? N(S, e) : "";
      return { war: (who || "War") + " shuts " + L + ".", mines: "Tankers stop at " + L + ". Mines in the water.", boats: "Ships hit in " + L + ". The big shipping companies are going around.", aground: "A container ship is stuck and blocking " + L + ".", drought: "Low water: half of all ships are being turned away at " + L + "." }[e.why] || cap1(L) + " is closing.";
    },
    laneOpen: function (S, e) { return cap1(laneName(e.l)) + " is open again."; },
    escort: function (S, e) { return N(S, e) + " sends its navy to " + laneName(e.l) + "."; },
    convoy: function (S, e) { return "A " + N(S, e) + " warship is hit in " + laneName(e.l) + ". " + cap1(people(e.dead)) + " dead."; },
    cartel: function (S, e) { return e.up ? "Oil producers cut production. " + cap1(the(S, e.c)) + " leads." : "Oil producers increase production."; },
    cheat: function (S, e) { return N(S, e) + " pumps past its quota."; },
    reserve: function (S, e) { return N(S, e) + " opens its oil reserve."; },
    enso: function (S, e) { return e.up ? "A strong El Niño is forming. Farmers from India to Brazil are worried." : "La Niña is back in the Pacific."; },
    harvest: function (S, e) { return e.est < 100 ? "Poor harvest in " + the(S, e.c) + ": about " + (100 - e.est) + "% down." : "Record harvest in " + the(S, e.c) + "."; },
    ban: function (S, e) { return e.on ? N(S, e) + " stops selling grain abroad." : N(S, e) + " sells grain abroad again."; },
    disaster: function (S, e) { return cap1(e.kind === "storm" ? storm(S, e.p) : CALAMITY[e.kind] || "disaster") + " in " + pname(S, e.p) + (e.dead > 0 ? ". " + cap1(people(e.dead)) + " dead." : "."); },
    storm: function (S, e) { return "A " + storm(S, e.p) + " is " + e.days + " days from " + pname(S, e.p) + "."; },
    stormMiss: function (S, e) { return "The " + storm(S, e.p) + " turns away from " + pname(S, e.p) + "." + (e.clear ? " The city had already been evacuated." : ""); },
    evacuate: function (S, e) { return pname(S, e.p) + " is told to leave."; },
    relief: function (S, e) { return "The army helps dig people out in " + pname(S, e.p) + "."; },
    noRelief: function (S, e) { return pname(S, e.p) + " is still waiting for help."; },
    sentAid: function (S, e) { return N(S, e) + " sends rescue crews to " + pname(S, e.p) + "."; },
    flu: function (S, e) { return "There's a new lung disease spreading in " + the(S, e.c) + "."; },
    vaccine: function () { return "A vaccine works, and the first doses ship next month."; },
    fluOver: function (S, e) { return "The epidemic's over. " + (e.dead >= 1000 ? (e.dead / 1000).toFixed(1) + " million" : people(e.dead * 1000)) + " dead."; },
    shut: function (S, e) { return e.on ? N(S, e) + " shuts its schools, bars and offices." : N(S, e) + " opens up again."; },
    door: function (S, e) { return e.on ? N(S, e) + " closes its airports." : N(S, e) + " opens its airports."; },
    gate: function (S, e) { return e.on ? N(S, e) + " closes its border to refugees." : N(S, e) + " opens its border to refugees."; },
    // ---- what a decision comes back as, with its date on it
    echo: function (S, e) {
      const d = when(S, e.from), who = boss(S, e.c), P = e.p != null ? pname(S, e.p) : "", t = e.t != null ? the(S, e.t) : "";
      return { bridge: "A bridge falls in " + P + ". " + cap1(people(e.dead || 0)) + " dead. " + cap1(who) + " cut the repair money in " + d + ".", opened: "The new line to " + P + " opens, two years early. It was paid for in " + d + ".",
        ward: "Hospitals turn patients away. The money went in " + d + ".", lab: "A laboratory " + who + " paid for in " + d + " has something the world wants.", inquiry: "The report on " + P + ": help took a week to arrive. " + cap1(who) + " was warned.",
        rebuilt: P + " a year later: most of it's been rebuilt.", arms: "Rifles sent to " + (e.u != null ? the(S, e.u) : "a war") + " in " + d + " turn up in " + t + ".", vets: "War veterans are sleeping in their cars. " + cap1(people(e.dead || 0)) + " didn't make it back.",
        vetsOk: "Veterans injured in the war get their own hospital.", plant: "A " + goodName(e.g) + " plant opens in " + P + " behind the tariff of " + d + ".", moved: "A plant in " + P + " shuts and moves to " + t + ". The deal was signed in " + d + ".",
        base: "Marches outside " + (e.t != null ? s_(the(S, e.t)) : "the foreign") + " base in " + the(S, e.c) + ". The soldiers came in " + d + ".", court: "A court hears evidence of police brutality in " + d + ".", nothing: "Inspectors at " + P + " say the site we bombed in " + d + " was a fertilizer plant.",
        hiring: "The " + goodName(e.g) + " works in " + P + " is hiring. The state kept it open in " + d + ".", propped: "The " + goodName(e.g) + " works in " + P + " closes anyway, after getting government money in " + d + ".", spill: cap1(goodName(e.g)) + " waste is leaking into the river at " + P + ". The permit was signed in " + d + ".",
        ruin: "Concrete and wire: " + workName(S, e) + ", a year on. " + cap1(money(e.amt)) + " went into it.", stands: "The Games left " + P + " a stadium that nobody uses.", cell: cap1(the(S, e.t)) + " lets " + (e.name || "a prisoner") + " go. The interviews are about who sent whom, and who had never heard the name.",
        landlord: "The port at " + P + " shuts for repairs. Its owners are from " + t + ".", landlordOk: "New cranes at " + P + ", paid for by its owners." }[e.e] || "";
    },
  };
  // the thing being built, by the place it stands in
  const PLANTS = { fuel: "refinery", steel: "steel mill", chips: "chip plant", food: "food plant", arms: "arms plant" };
  function workName(S, e) {
    const P = pname(S, e.p), k = e.w || e.k;
    return k === "fields" ? "the canals at " + P : k === "wells" ? "the " + (e.g === "gas" ? "gas" : "oil") + " field at " + P : k === "mine" ? "the " + (e.g === "rare" ? "rare earth" : e.g) + " mine at " + P : k === "plant" ? "the " + (PLANTS[e.g] || "plant") + " in " + P : k === "line" ? "the rail line to " + P : k === "games" ? "the Games in " + P : "the power station at " + P;
  }
  // why nothing moves, in a sentence
  function strikeLine(c) {
    const K = c.strike; if (!K) return "";
    return K.who === "farm" ? "Tractors are blocking the main roads." : K.who === "owner" ? "The owners shut down the port." : cap1(K.port ? "dockworkers" : workers(Object.keys(K.cut)[0])) + " are on strike. They want " + K.pc + "%.";
  }
  function workers(g) { return { port: "dockworkers", steel: "steelworkers", chips: "chip workers", food: "food workers", fuel: "refinery workers", arms: "arms workers" }[g] || "workers"; }
  // (e.in: one term of an accord that is its own headline the same day)
  function headline(S, me, e) { const f = HEAD[e.k]; return f && !e.in ? f(S, e, me) || "" : ""; }
  // whose paper it is in: the place it happened to, or the world's
  const LOCAL = { strike: "t", nuke: "", war: "", peace: "", capitulated: "", annexed: "", puppet: "", free: "", bailout: "", betrayed: "", fall: "", killed: "", plotFailed: "", coalition: "", program: "", bomb: "", incident: "", mob: "", stoodDown: "", talks: "", talksFail: "", summit: "", lane: "", laneWarn: "", laneOpen: "", cartel: "", enso: "", flu: "", vaccine: "", fluOver: "", accord: "", breach: "" };

  // ============================================================ WHAT A CITIZEN SAYS ABOUT IT
  // [mine] things my government did; [on] things done to us
  const STREET = {
    mine: {
      war: ["Not in my name.", "About time.", "My brother ships out Monday. I'm scared.", "Here we go."], annexed: ["So they're part of our country now. Just like that.", "How many more?", "My cousin lives there. I guess he's one of us now."], peace: ["Thank God.", "So what was that whole war for?"],
      crisis: ["My whole pension's in those bonds."], "default": ["The bank won't let me withdraw.", "There's a line at every ATM."], crackdown: ["They tear-gassed our street. There were kids inside.", "I watched the cops beat a man in front of the bakery.", "Good. Order."], troops: ["There are soldiers on my corner. Not police. Soldiers."],
      postponed: ["They're scared of us. That's what this is.", "So voting doesn't matter anymore?"], cancelled: ["So that's it? We're just a dictatorship now?"], leak: ["Even his own people are turning on him.", "I want to know who leaked it."],
      draft: ["My son got his draft notice today.", "He's nineteen."], pushWon: ["They actually did it.", "How much did this cost us?"], pushFail: ["Six days of fighting for one road.", "Who came up with this plan?"], mob: ["Wait, are we really doing this?", "Trains full of tanks have been going by all night."], stoodDown: ["We went through all that for nothing?", "Good. Bring them home."], backedDown: ["We just gave in? Seriously?", "It's better than a war."], defiant: ["Finally somebody told them no."],
      walkout: ["My shift walked out too.", "Everybody's bills went up. Ours did too."], blockade: ["I was stuck behind a tractor for three hours. The guy gave me an apple.", "There's no milk at the store today."], halted: ["They took the crane down last night."], sold: ["So who owns our port now?"], flu: ["Everybody on our floor is coughing."], shut: ["It's week three and the kids are losing it.", "I own a bar. I'm going to lose it."], gate: ["Where are these people supposed to go?", "Finally."],
      expose: ["He knew.", "Vote them all out.", "Say it to our faces!"], broken: ["He said it. I was standing right there.", "Look at this receipt!"], kept: ["Okay, fine. That was a good call.", "I did not see that coming."], defiedCourt: ["Then what's the point of having a court?"], voted: ["They voted on it at midnight, when nobody was watching."], reserve: ["Gas is down four cents. Wow."], pledged: ["I've heard that before.", "I'll believe it when I see it."],
      evacuate: ["Nine hours on the highway and we've barely moved.", "I'm not leaving my dog."], noRelief: ["It's day four and we still don't have water.", "Nobody's come to help us."], relief: ["A soldier carried my mom out. Thank you, whoever you are."], base: ["Did anybody ask us?"], ceded: ["My grandfather's buried there."], convoy: ["Bring the ships home."], rival: ["Well, at least it's somebody new.", "I've never even heard of this guy."], count: ["I'm not sleeping tonight.", "I had to turn the news off."],
    },
    on: {
      war: ["They attacked us! Stay inside tonight.", "The sirens haven't stopped all night.", "Where is the army?"], tariff: ["There go all the jobs at the plant.", "So now we pay more. Great."], peace: ["Thank God.", "So what was that whole war for?"], mob: ["There are tanks on the other side of the river.", "I just bought water and candles."], sanction: ["My card got declined at the airport."], breach: ["Never trust them."], sentAid: ["A rescue crew from another country pulled my neighbor out."],
    },
  };
  // what a government's post says, word for word
  function voice(S, v, t) {
    const T = t != null ? the(S, t) : "somebody";
    return { calm: "Stay calm. We have this.", blame: "Prices are " + s_(T) + " doing.", threaten: cap1(T) + " is going to regret this.", promise: "Prices are going to come down by summer!", deny: "That story is totally false.", enemies: "The press is lying to you.", victory: "We're winning, big!" }[v] || "";
  }
  function postsFor(S, me, e, i) {
    const out = [], mine = e.c === me, on = e.t === me, s = h((e.n || i) + 1, e.d + 7);
    const P = function (a, text) { if (text) out.push({ who: a.who, handle: a.handle, kind: a.kind, cid: a.cid, text: text, d: e.d }); };
    if (e.k === "post") {
      const t = e.t != null ? cname(S, e.t) : "";
      P(gov(S, e.c), voice(S, e.v, e.t));
      return out;
    }
    const L = LOCAL[e.k];
    P(press(S, L === "" ? null : L === "t" ? e.t : e.c), headline(S, me, e));
    const w = on && STREET.on[e.k] ? STREET.on[e.k] : mine ? STREET.mine[e.k] : null;
    if (w && !(e.k === "tariff" && !(e.v > 0)) && !(e.on === 0)) P(citizen(s), pick(w, s >>> 3));
    // the ones that name a place
    if (e.k === "strike" && on) P(citizen(s), pick(["I just heard jets over " + pname(S, e.p) + ". Windows shook.", "Smoke over " + pname(S, e.p) + ". Is everybody okay?", "No power in " + pname(S, e.p) + " since the bombing."], s));
    if (e.k === "strike" && mine && e.lost) P(citizen(s), pick(["We lost " + e.lost + " planes. What for?", "The pilots' families deserve some answers."], s));
    if (e.k === "took" && e.from === me) P(citizen(s), pick(["They're in " + pname(S, e.p) + ".", "My family's in " + pname(S, e.p) + "."], s));
    if (e.k === "nuke") P(citizen(s), e.stopped ? "We were seconds away from dying." : pick(["I can see the smoke from here.", "Pray for " + pname(S, e.p) + ".", "I can't believe this is happening."], s));
    if (e.k === "tariff" && mine && e.v > 0) P(citizen(s), pick(["Good. Make them pay.", "You know we're the ones who pay for tariffs, right?"], s));
    if (e.k === "fall" && mine && e.why === "election") P(citizen(s), "Finally.");
    if (e.k === "martial" && mine && e.on) P(citizen(s), "There's a curfew at eight, and there are tanks on the bridge.");
    if (e.k === "print" && mine && e.v > 0) P(citizen(s), pick(["Bread's gone up again.", "My savings are worth less every week."], s));
    if (e.k === "disaster" && mine && e.dead > 20) P(citizen(s), pick(["Can anyone reach " + pname(S, e.p) + "?", "Our whole street's under water.", "People are digging with their bare hands in " + pname(S, e.p) + "."], e.kind === "quake" ? 2 : e.kind === "fire" ? 0 : s));
    if (e.k === "pet" && mine) P(citizen(s), ({ plant: ["My dad worked there for thirty years. I still do.", "Thirty years, and they gave us a cardboard box."], reporter: ["She's home. She's lost so much weight.", "Print it anyway."], bread: ["The store had flour again this morning.", "We had rice for dinner again."], homes: ["There are four of us in one room. Please hurry.", "I guess I'm living with my parents forever."],
      arrested: ["She's home. She's asleep right now.", "He's nineteen. All he did was hold a sign."], vets: ["They finally paid us!", "I've still got shrapnel in my leg, and I never even got a letter."], dry: ["We can finally plant.", "I sold the whole herd today."], cheap: ["We're finally getting a fair price.", "I'm dumping milk on the road."], pension: ["I can pay for heat and food this month!", "I can pay for heat or food this month. Not both."], parade: ["There were tanks going past my window at six this morning."] }[e.what] || [])[e.ok ? 0 : 1]);
    if (e.k === "built" && mine) P(citizen(s), e.w === "games" ? "I cried during the anthem, and I never cry." : e.w === "line" ? "I was on the first train. My mom waved the whole time." : "I got the job! I start Monday.");
    if (e.k === "echo" && mine) P(citizen(s), { hiring: "They kept the plant open! I'm training the new hires.", spill: "There are dead fish everywhere.", stands: "There are goats on the running track now.", bridge: "I drove over that bridge every day.", ward: "I spent eleven hours in a hospital hallway with my dad.", vets: "He was nineteen. Look at him now.", inquiry: "They were warned. It's on page forty.", opened: "My commute's forty minutes now. It used to be two hours.", moved: "I worked there for twenty-six years.", plant: "Got the job. Start Monday.", nothing: "We bombed a fertilizer plant.", lab: "Proud of those people.", base: "We didn't vote for that fence." }[e.e]);
    return out;
  }

  // ============================================================ WHAT IS NEWS HERE
  // 0 is noise; the rest is how far up the page it goes
  const LOUD = { war: 9, nuke: 10, capitulated: 8, annexed: 7, peace: 7, bomb: 8, fall: 5, flu: 7, lane: 6, "default": 5, killed: 6, coalition: 5, vaccine: 7, fluOver: 6, mob: 5, breach: 3, took: 3, cartel: 4, disaster: 3, summit: 3, laneWarn: 3, laneOpen: 3, talks: 3, plotFailed: 4, crisis: 3, program: 4, freeze: 4, ceded: 5, enso: 3, base: 3, redline: 3, draft: 2, strike: 2, sanction: 2, ban: 3, harvest: 2, puppet: 5, free: 5, border: 3, truceHeld: 3, storm: 1, stoodDown: 3, defiant: 2, elsewhere: 1, accord: 1, armed: 1, cancelled: 4, postponed: 2, martial: 3, coupFailed: 4, reelected: 2, deal: 1, allied: 2, abandon: 2, bailout: 2, incident: 1, tariff: 1, unsanction: 1, crackdown: 1, stormMiss: 1 };
  const ATHOME = { pet: 3, blockade: 5, begun: 3, built: 7, late: 4, halted: 5, siteLost: 5, sold: 5, seized: 5, expelled: 4, spyLost: 5, swap: 4, denied: 5, expose: 9, broken: 6, echo: 8, ruling: 6, voted: 5, count: 8, recount: 8, rival: 6, debate: 6, midterm: 7, walkout: 5, strikeOver: 3, survivedVote: 7, acquitted: 7, overridden: 5, signed: 2, vetoed: 3, tabled: 1, leak: 5, resigned: 4, fired: 4, refused: 3, convoy: 6, defiedCourt: 6, snap: 7, noRelief: 4, evacuate: 4, kept: 4, pledged: 3, stump: 2, disaster: 6, storm: 4, shut: 5, gate: 4, reserve: 3, escort: 3, relief: 3 };
  let TOPD = -1, TOPV = 1;
  function biggest(S) { if (TOPD !== S.day) { TOPD = S.day; TOPV = 1; for (const o of S.c) if (o.gdp > TOPV) TOPV = o.gdp; } return TOPV; }
  function weigh(S, me, e) {
    const c = S.c[me]; if (!c) return 1;
    if (e.k === "post") return e.c === me || e.t === me ? 1 : 0;
    const about = e.c === me || e.t === me || e.from === me || e.to === me || e.u === me;
    let base = LOUD[e.k] || 0;
    if (e.in) return 0;
    if (e.k === "accord") for (const t of e.terms) base = Math.max(base, { cede: 5, freeze: 4, base: 3, quit: 2.5, lift: 2 }[t.k] || 1);
    if (e.c === me && ATHOME[e.k]) return ATHOME[e.k];
    if (about) return base + 3;
    if (!base) return 0;
    const a = e.c >= 0 ? S.c[e.c] : null, b = e.t != null && e.t >= 0 ? S.c[e.t] : null, big = Math.max(a ? a.gdp : 0, b ? b.gdp : 0), big2 = a && b ? Math.min(a.gdp, b.gdp) : big;
    const mineToo = (a && (c.war.indexOf(a.id) >= 0 || c.allies.indexOf(a.id) >= 0)) || (b && (c.war.indexOf(b.id) >= 0 || c.allies.indexOf(b.id) >= 0 && base > 1));
    if (e.k === "disaster") return e.dead > 300 || e.sev > 0.8 ? base : 0;
    if (e.k === "harvest") return a && a.gdp > 800 ? base : e.est < 80 ? 1 : 0;
    const share = big / biggest(S);
    return base + (mineToo ? 1.5 : 0) + (share > 0.1 ? 1 : share < 0.0005 ? -3.5 : share < 0.01 && base < 7 ? -1.5 : 0) + (big2 > 800 ? 0.5 : 0) - (base <= 1 && !mineToo && share < 0.08 ? 2 : 0);
  }
  // what the street is saying about the numbers right now
  function moodPosts(S, me) {
    const c = S.c[me]; if (!c) return [];
    const out = [], w = W(), H = c.heat, d = S.day, s = h(d >> 3, me + 3), us = c.key === "usa" || w.scen(S).kind === "states";
    const P = function (text) { const a = citizen(h(s, out.length + 11)); out.push({ who: a.who, handle: a.handle, kind: "citizen", text: text, d: d }); };
    if (H.prices > 4) P(pick([us ? "$" + (c.pl[w.GI.fuel] / 42).toFixed(2) + " a gallon. I'm walking." : "$" + (c.pl[w.GI.fuel] / 159).toFixed(2) + " a liter. I'm walking.", "Groceries were " + Math.max(1, Math.round(c.infl)) + "% more than last year.", "Rent, food, gas. Pick two."], s));
    if (c.fill[w.GI.food] < 0.95) P(pick(["No flour. No rice. Third shop.", "Waited two hours for bread."], s));
    if (c.fill[w.GI.fuel] < 0.94) P(pick(["Every pump on this road is dry.", "Odd plates today, even plates tomorrow."], s));
    if (c.u > Math.max(9, (c.uHab || 0) + 1.5)) P(pick(["Plant closed. 400 of us.", Math.round(c.u) + "% out of work and they talk about the stock market."], s));
    if (c.sick > 0.004) P(pick(["Whole ward is this thing now.", "Can't smell the coffee. Great."], s));
    if (H.war > 4) P(pick(["How many more?", "Bring them home."], s));
    if (H.crackdown > 8) P(pick(["Said one word at the protest. Lost my job.", "We're not afraid of you."], s));
    if (H.scandal > 8) P(pick(["Every week a new leak.", "Resign."], s));
    if (H.pride > 6) P(pick(["Proud of this country today.", "Flags on every house on my street."], s));
    if (c.fx < 0.7) P(pick(["Our money buys half what it did.", "Shops want cash up front now."], s));
    // the place that is angriest says why
    const R = w.regions ? w.regions(S, c)[0] : null, p = R && R.v < -16 ? S.p[R.p] : null;
    if (p) P(p.neg > 6 ? pick(["Nobody in the capital could find " + p.name + " on a map.", p.name + " is still waiting."], s) : p.dmg.power > 0.2 ? "Still no power in " + p.name + "." : "Half of " + p.name + " is looking for work.");
    if (!out.length && c.approval > 55) P(pick(["Quiet week. Good.", "Say what you want, the trains run."], s));
    return out.slice(0, 5);
  }
  function feed(S, me, n) {
    n = n || 14;
    const out = [], log = S.log;
    for (let i = log.length - 1; i >= 0 && out.length < n * 2; i--) {
      const e = log[i];
      if (S.day - e.d > 200) break;
      if (e.k !== "post" && weigh(S, me, e) < 2 || e.k === "post" && !weigh(S, me, e)) continue;
      const ps = postsFor(S, me, e, i);
      for (let k = ps.length - 1; k >= 0; k--) out.push(ps[k]);
    }
    // the street's voice sits near the top: it is about today
    return out.slice(0, 2).concat(moodPosts(S, me)).concat(out.slice(2)).slice(0, n);
  }
  /* THE FRONT PAGE: the last `days` of news, the biggest first; the same story
     is not told twice. [{ text, d, w, k }] */
  function headlines(S, me, n, days) {
    const out = [], seen = {}, log = S.log;
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i], age = S.day - e.d; if (age > (days || 10)) break;
      const w = weigh(S, me, e); if (w < 1.5) continue;
      const text = headline(S, me, e); if (!text || seen[text]) continue;
      seen[text] = 1; out.push({ text: text, d: e.d, w: w - age * 0.25, k: e.k, n: e.n, home: e.c === me || e.t === me });
    }
    return out.sort(function (a, b) { return b.w - a.w || b.n - a.n; }).slice(0, n || 6);
  }

  /* ---- posting: the decisions on offer now ---- */
  function enemyOf(S, me) {
    const c = S.c[me];
    if (c.war.length) return c.war[0];
    for (const o of S.c) if (o.alive && o.mob && o.mob.t === me) return o.id;
    let worst = -1, wv = 1e9;
    for (const o of S.c) if (o.alive && o.id !== me && S.rel[me][o.id] < wv) { wv = S.rel[me][o.id]; worst = o.id; }
    return worst;
  }
  function blameOf(S, me) {
    for (const o of S.c) if (o.alive && o.id !== me && o.tariffs[me]) return o.id;
    return enemyOf(S, me);
  }
  function options(S, me) {
    const c = S.c[me]; if (!c) return [];
    const e = enemyOf(S, me), b = blameOf(S, me), H = c.heat, out = [];
    out.push({ label: "Call for calm", act: { type: "post", v: "calm" } });
    if (b >= 0) out.push({ label: "Blame " + cname(S, b), act: { type: "post", v: "blame", t: b } });
    if (H.scandal > 3 || H.plot > 3 || c.scandal > 3) out.push({ label: "Deny the story", act: { type: "post", v: "deny" } });
    if (!(c.oaths || []).some(function (o) { return o.k === "prices"; })) out.push({ label: "Promise lower prices", act: { type: "post", v: "promise" } });
    if (c.war.length) out.push({ label: "Claim victory", act: { type: "post", v: "victory" } });
    if (e >= 0) out.push({ label: "Threaten " + cname(S, e), act: { type: "post", v: "threaten", t: e } });
    out.push({ label: "Attack the press", act: { type: "post", v: "enemies" } });
    return out;
  }

  // ============================================================ THE PERSON WHO BRINGS A MATTER
  const TEN = ["No chance", "One in ten", "Two in ten", "Three in ten", "Four in ten", "Even odds", "Six in ten", "Seven in ten", "Eight in ten", "Nine in ten", "It's ours"];
  function sure(conf) { return conf > 0.8 ? " I'd put my job on it." : conf > 0.62 ? " I'm fairly sure." : " Don't hold me to it."; }
  function why(S, d, me) {                                  // why a leader is on the phone, in his own words
    const T = S.c[d.t], w = W(), a = w.aims ? w.aims(S, T).find(function (x) { return x.k === d.why; }) : null;
    switch (d.why) {
      case "energy": return a && a.g ? "We're running short of " + goodName(a.g) + "." : "We're running short of fuel.";
      case "bread": return T.har != null && T.har < 0.93 ? "The harvest won't feed us." : w.worldPrice(S, "grain") > w.GOODS[w.GI.grain].P0 * 1.12 ? "Bread has doubled in our villages." : "We buy most of our bread abroad. I don't sleep well.";
      case "relief": return "Your sanctions are hurting people who never did anything to you.";
      case "market": return a && a.t === me ? "Your tariffs are closing our plants." : "We should be selling to each other.";
      case "money": return "Nobody will lend to us this month.";
      case "safety": return a && a.t >= 0 && a.t !== me ? "You know what " + the(S, a.t) + " has on my border." : a && a.t === me ? "Your army makes my people nervous." : "I need friends this year.";
      case "land": return "There is only one thing I want to talk about.";
      case "people": return "They're coming over the border every night.";
      case "bomb": return "Your program frightens this whole region.";
      case "pride": return "I need something to bring home.";
      case "fear": return "Nobody needs this. Take your army home.";
      default: return "I have an offer.";
    }
  }
  function line(S, me, m) {
    const d = m.data || {}, c = S.c[me], t = d.t != null && d.t >= 0 ? the(S, d.t) : "", T = cap1(t), P = d.p != null && d.p >= 0 ? pname(S, d.p) : "";
    switch (m.kind) {
      case "yields": return d.crisis ? "Nobody bought our bonds today. Not one bank." : "The ten-year is at " + d.y + ". They want to see cuts.";
      case "rates": return d.up ? "Inflation is " + d.infl + ". I'm raising rates." : "The economy is stalling. I want to cut.";
      case "tariffed": return T + " just put " + Math.round(d.rate * 100) + "% on our " + goodName(d.good) + ".";
      case "opening": return T + " has " + (S.c[d.t].div < 1.5 ? "one division" : Math.round(S.c[d.t].div) + " divisions") + ". We have " + Math.round(c.div) + ". We can take them.";
      case "target": return P + (d.what === "oil" ? " pumps their oil." : " is their industry.") + " Give me the word.";
      case "unrest": return "There are crowds in " + d.city + ". They're not going home.";
      case "polls": return "We're at " + d.share + ". The vote is in " + d.days + " days.";
      case "warning": return d.name + " has been meeting colonels at night.";
      case "callToArms": return cap1(the(S, d.enemy)) + " attacked " + the(S, d.friend) + ". We signed a treaty.";
      case "offer": return d.kind === "deal" ? "Let's take the tariffs off each other." : d.kind === "alliance" ? "We should stand together." : "Enough. Let's end this. " + (TERMSWORD[d.terms] || "");
      case "bailoutOffer": return "We can cover " + money(d.amt) + "." + (d.strings === "bases" ? " You host our bases." : d.strings === "alliance" ? " You stand with us." : d.strings === "trade" ? " Your markets open to us." : "");
      case "bailoutAsk": return "The markets have shut us out. We need " + money(d.amt) + ".";
      case "surrender": return "We surrender. The country is yours.";
      case "demand": return "It is over. Surrender.";
      case "coup": return "It's over, sir. Sign it and you walk out of here.";
      case "traitor": return "Sign the resignation, sir. Now.";
      case "bill": return d.name + ". It passed " + d.yes + " to " + d.no + ".";
      // ---- abroad
      case "package": return (d.n > 1 ? "I've thought about it again. " : why(S, d, me) + " ") + say(S, d.terms, d.t, me);
      case "counter": { const more = d.terms.slice(d.n), L = say(S, more.length ? more : d.terms, d.t, me); return "Not for that. " + L + " Then I sign."; }
      case "ultimatum": return "My army is on your border. " + say(S, d.terms, d.t, me) + " You have " + d.days + " days.";
      case "redline": return d.x === me ? (d.what === "base" ? cap1(s_(the(S, d.y))) + " soldiers, a day's drive from my border. No." : "You signed with " + the(S, d.y) + ". You knew what I'd say.") : (d.what === "base" ? "You put soldiers in " + the(S, d.x) + ". That is my border." : "You have no business in " + the(S, d.x) + ".");
      case "intel_mob": return T + " is moving its army to " + (d.u === me ? "our" : s_(the(S, d.u))) + " border. " + (d.says ? "I think they mean it." : "I think it's for show.") + sure(d.conf);
      case "intel_weapons": return "There's a site near " + P + ". We think they're building the bomb there." + sure(d.conf);
      case "intel_cluster": return "Nurses in " + (P || t) + " are getting sick. It's something new." + sure(d.conf);
      case "summit": return "We're all meeting in " + pname(S, S.c[d.t].cap) + ", on " + (d.topic === "war" && d.a != null ? "the war between " + the(S, d.a) + " and " + the(S, d.b) : d.topic === "debt" && d.a != null ? "who pays for " + the(S, d.a) : TOPIC[d.topic] || "trade") + ". Come yourself.";
      case "host": return "I would sit down with " + the(S, d.u) + ". Not there, and not here. At your table.";
      case "truce": return cap1(the(S, d.t)) + " will sign tonight. " + (TERMSWORD[d.terms] || "");
      case "struck": return T + " just hit " + P + ". No declaration. Nothing.";
      case "aid": return "You've seen " + P + ". " + (d.dead > 50 ? cap1(people(d.dead)) + " dead so far. " : "") + "We don't have enough helicopters.";
      // ---- the war
      case "offensive": return d.back ? "We can take " + P + " back. " + TEN[Math.max(0, Math.min(10, d.est))] + "." : P + " is thin. " + TEN[Math.max(0, Math.min(10, d.est))] + ", if we go now.";
      case "draft": return "I'm short of men. I need " + people(d.n * 1000) + ".";
      case "shells": return "We fire more than we make. I have " + d.a + "% of what I need.";
      // ---- the sea, the weather, the sickness
      case "cartel": return d.up ? "The producers are cutting. Our share is " + d.q + "%." : "The producers are easing. Our cut is " + d.q + "% now.";
      case "lane": return ({ war: (T || "Somebody") + " has shut " + laneName(d.l) + ".", mines: "There are mines in " + laneName(d.l) + ".", boats: "They're firing on ships in " + laneName(d.l) + ".", aground: "There's a ship stuck across " + laneName(d.l) + ".", drought: laneName(d.l) + " is too low for the big ships." }[d.why] || cap1(laneName(d.l)) + " is closed.").replace(/^t/, "T") + " Our tankers are waiting.";
      case "reserve": return "Oil is at $" + d.P + ". We have " + d.d + " days of it underground.";
      case "storm": return "There's a " + storm(S, d.p) + " off " + P + ". " + d.days + " days out. It could still turn.";
      case "relief": return d.kind === "quake" ? P + " is on the ground. " + cap1(people(d.dead)) + " dead that we've found." : d.kind === "fire" ? "It took the whole valley. " + cap1(people(d.dead)) + " dead in " + P + "." : "The water is up to the roofs in " + P + ". " + cap1(people(d.dead)) + " dead.";
      case "flu": return d.up ? "It doubles every week. " + cap1(people(d.dead)) + " dead, and the wards are full." : "It's falling. We could open the schools.";
      case "border": return people(d.n * 1e6).replace(/^./, function (x) { return x.toUpperCase(); }) + " people have come across. The camps are full.";
      // ---- at home
      case "budgetVote": return "The vote on " + (LINEITEM[d.what] || "the budget") + " is in " + d.days + " days. We have " + d.yes + " in a hundred.";
      case "strike": return cap1(workers(d.g)) + " walked out this morning. They want " + d.pc + "%.";
      case "confidence": return "They've called a vote of confidence. I count " + d.yes + " in a hundred for you.";
      case "impeach": return cap1(d.house || "Congress") + " is going to try you. They have the votes to start.";
      case "ruling": return "The court ruled against us. " + ({ postpone: "The vote goes back to its old date.", cancel: "There has to be an election.", martial: "The army goes back to barracks.", bankFired: (d.name || "The bank governor") + " gets his chair back.", crackdown: "Everybody we arrested goes home.", shut: "We have to open.", gate: "The gate opens." }[d.what] || "");
      case "story": return "A reporter has it. " + ({ warned: "That we knew about " + (P || "the storm") + " and waited.", quietArms: "The weapons for " + (t || "the war") + ".", donor: "The money from " + (d.name || "the donor") + ".", cover: "The story we had killed." }[d.what] || "All of it.") + " It runs tomorrow.";
      case "donor": return d.name + ". " + cap1(d.of) + " money. He'll pay for all of it. He didn't say what he wants.";
      case "favor": return d.name + " is outside. He says you'll remember the campaign. He wants the " + d.of + " contract.";
      case "stump": return "They can't stand us in " + P + ". Go yourself.";
      case "pledge": return "Give them one promise. " + ({ prices: "Say prices come down.", jobs: "Say the jobs come back.", taxes: "Say taxes won't go up.", peace: "Say there won't be a war.", care: "Say nobody touches their pension." }[d.what] || "");
      case "debate": return d.name + " wants you on a stage. It'll be all about " + (PLANK[d.say] || "jobs") + ".";
      // ---- the door and the works
      case "petition": return ({
        wage: "The unions are downstairs. Prices went up and pay didn't.", plant: "They're closing the " + goodName(d.good) + " works in " + P + ". " + cap1(people(d.n)) + " jobs. The mayor is outside.", office: "The big companies sent one man for all of them. They want lower taxes, or they move.",
        dig: "There's more " + goodName(d.good) + " under " + P + ". The company wants the permit.", cheap: "The farmers are here. " + T + " sells its grain for less than ours costs to grow.", dry: "Nothing grew around " + P + " this year. The farmers need seed for the next one.",
        diesel: "Farmers. They can't fill the tractors at this price.", nurses: "Two nurses, straight off a night shift. They're short a third of the beds.", reporter: "There's an editor here about " + d.name + ". In a cell since that story ran.",
        pension: "The pensioners' union. They brought their grocery bills.", arrested: "Parents. We're holding " + people(d.n) + " of their sons and daughters since the protest.", homes: "Students from " + P + ". Four to a room, and the rent went up again.",
        vets: "Men from the war, sir. In uniform. They haven't been paid.", parade: "The veterans want a parade. With the tanks.", bread: "A baker from the market, and forty women behind him. They can't buy flour.", evict: "Families from the east side. The bank wants them out by Friday." })[d.k] || "";
      case "works": return (d.w === "games" ? "They'd give us the Games. Everybody would come to " + P + "." : d.w === "line" ? P + " has no fast way out. We could lay a rail line." : d.w === "reactor" ? "We heat our homes with other people's gas. We could build a power station at " + P + "."
        : (d.part > 0 ? "We buy " + TENTHS[Math.max(1, Math.min(9, Math.round(d.part / 10)))] + " of our " + goodName(d.g) + ". " : "") + "We could " + (d.w === "fields" ? "dig " : d.w === "plant" ? "build " : "open ") + workName(S, d).replace(/^the /, d.w === "fields" ? "" : /^the (oil|arms|iron)/.test(workName(S, d)) ? "an " : "a ") + ".") + " " + cap1(money(d.amt)) + ".";
      case "overrun": return cap1(workName(S, d)) + (d.w === "games" ? " need " : " needs ") + money(d.amt) + " more. We've put in " + money(d.paid) + ".";
      case "buyer": return "A company from " + t + " wants the port at " + P + ". " + cap1(money(d.amt)) + ", this month.";
      case "seize": return "The owners shut the port at " + P + ". Repairs, they say. Nobody's repairing anything.";
      case "spy": return "We have a man from " + s_(t) + " embassy. He was photographing the docks at " + P + ".";
      case "caught": return "They have " + d.name + " in " + pname(S, S.c[d.t].cap) + ". One of mine. They'll trade.";
      case "feud": return d.name + { money: " cut my shells and told the papers it was my idea.", presses: " wants the presses running again. Then what am I here for?", war: " starts a war every time I close a deal.", door: " lets anybody buy anything. I can't guard a country that's for sale.", budget: " spends whatever it takes and calls it secret." }[d.over] + " One of us goes.";
      default: return "";
    }
  }
  const TENTHS = ["none", "a tenth", "a fifth", "a third", "four tenths", "half", "six tenths", "most", "most", "nearly all"];
  // what a cabinet member says if you just look at him: his own read of things
  function standing(S, me, role) {
    const c = S.c[me], m = c.cab[role], w = W();
    if (!m) return "";
    if (m.loyalty < 20) return pick(["Sir.", "Is there something you need?", "I have work to do."], h(S.day >> 4, role.length));
    switch (role) {
      case "general":
        if (c.war.length) return c.ammo != null && c.ammo < 0.25 ? "The guns are quiet because they're empty." : c.will != null && c.will < 25 ? "The men want to know what for." : c.push ? "We go at " + pname(S, c.push.p) + ". Give it time." : c.gained >= c.lost ? "We're moving. Keep the fuel coming." : "We're losing ground. I need more.";
        if (c.mob) return "We're in position. Say when, or say stop.";
        for (const o of S.c) if (o.alive && o.mob && o.mob.t === me) return cap1(the(S, o.id)) + " is still on our border.";
        return c.armyPower > 60 ? "The men are restless, sir." : "The army is ready when you are.";
      case "treasury": return c.yld > Math.max(6, c.yldHab) + 1 ? "The ten-year is " + c.yld.toFixed(1) + ". This can't go on." : c.strike ? "Every day of this strike costs us." : -c.deficit / c.gdp * 100 > 5 ? "We're borrowing " + (-c.deficit / c.gdp * 100).toFixed(1) + "% of GDP." : (c.votes || []).length ? "They vote on it soon. I'm counting." : "The books are fine. For now.";
      case "bank": return c.print > 0 ? "Stop printing. I mean it." : c.infl > 5 ? "Inflation is " + c.infl.toFixed(1) + ". I'll do what I have to." : "Prices are steady.";
      case "trade": {
        for (const l of S.lanes || []) if (l.open < 0.6) return "Nothing big is getting through " + laneName(l.id) + ".";
        for (const o of S.c) if (o.alive && o.tariffs[me]) return cap1(the(S, o.id)) + " is squeezing our exports.";
        const p = (S.pacts || []).find(function (q) { return q.k === "supply" && q.to === me; });
        return p ? "The " + goodName(p.g) + " from " + the(S, p.from) + " is coming in on time." : c.sanctions.length ? "Every sanction costs us too." : "Trade is moving.";
      }
      case "security": {
        const r = (c.intel || [])[(c.intel || []).length - 1];
        return c.unrest > 50 ? "The street is angry." : c.heat.plot > 10 ? "Everyone knows. We need to get ahead of it." : (c.sec || []).length > 1 ? "There are things in that safe I'd rather burn." : r && S.day - r.day < 40 && r.k === "mob" ? cap1(the(S, r.t)) + (r.says ? " means it, I think." : " is showing off, I think.") : "Nothing I can't handle.";
      }
    }
    return "";
  }
  // what is said back when an order runs into a person
  function said(S, me, ev) {
    if (ev.k === "refused") return { general: S.c[me].war.length ? "No. I won't send them into that." : "No. Not this war.", security: "I won't do that.", bank: "The bank is independent, sir." }[ev.role] || "No.";
    if (ev.k === "strike" && ev.c === me) return ev.lost ? "We lost " + ev.lost + ". The rest got through." : "Target hit.";
    return "";
  }

  /* ---- texts: the people who write rather than walk in ---- */
  // (S, e, c, other) -> [who, what]; c is you; mine: you did it
  const TEXT = {
    strike: function (S, e, c, mine) { return ["general", mine ? (e.hit > 0 ? "Hit " + pname(S, e.p) + "." : "Missed " + pname(S, e.p) + ".") + (e.lost ? " Lost " + e.lost + "." : "") : pname(S, e.p) + " was hit. Damage is bad."]; },
    took: function (S, e, c, mine) { return ["general", mine ? "We hold " + pname(S, e.p) + "." : "We lost " + pname(S, e.p) + "."]; },
    pushFail: function (S, e, c, mine) { return mine ? ["general", "We didn't get " + pname(S, e.p) + ". I'm pulling them back."] : null; },
    crisis: function (S, e, c, mine) { return mine ? ["treasury", "Auction failed. " + e.y + "%."] : null; },
    crisisOver: function (S, e, c, mine) { return mine ? ["treasury", "They're buying our bonds again."] : null; },
    refusedOffer: function (S, e, c, mine) { return mine ? null : ["@" + e.c, e.kind === "host" ? "Not at your table." : "No."]; },
    deal: function (S, e, c, mine) { return ["trade", "Deal signed with " + the(S, mine ? e.t : e.c) + "."]; },
    accord: function (S, e, c, mine) { return ["trade", "Signed with " + the(S, mine ? e.t : e.c) + "."]; },
    allied: function (S, e, c, mine) { return ["@" + (mine ? e.t : e.c), "We stand with you."]; },
    abandon: function (S, e, c, mine) { return mine ? null : ["@" + e.c, "I'm sorry. We can't be part of this."]; },
    breach: function (S, e, c, mine) { return mine ? ["@" + e.t, "We had your word."] : ["trade", cap1(the(S, e.c)) + " broke the contract."]; },
    pactOver: function (S, e, c, mine) { return ["trade", "The " + (e.what === "supply" ? goodName(e.g) + " contract" : "agreement") + " with " + the(S, mine ? e.t : e.c) + " ran out today."]; },
    elsewhere: function (S, e, c) { return e.u === c.id ? ["@" + e.c, "We signed with " + the(S, e.t) + ". You had your chance."] : null; },
    incident: function (S, e, c, mine) { return ["security", "Trouble with " + the(S, mine ? e.t : e.c) + ". It's in the papers tomorrow."]; },
    war: function (S, e, c, mine) { return mine ? null : ["general", cap1(the(S, e.c)) + " is coming across."]; },
    stoodDown: function (S, e, c, mine) { return mine ? ["general", "They're on the trains home."] : ["security", cap1(the(S, e.c)) + " is pulling back. " + (e.got ? "They got what they came for." : "It was a bluff.")]; },
    armed: function (S, e, c, mine) { return mine ? null : e.t === c.id ? ["general", "The weapons from " + the(S, e.c) + " are here."] : e.u === c.id ? ["security", cap1(the(S, e.c)) + " is arming " + the(S, e.t) + "."] : null; },
    talksFail: function (S, e, c, mine) { return ["@" + (mine ? e.t : e.c), "It was a waste of a night."]; },
    plotFailed: function (S, e, c, mine) { return mine ? ["security", e.caught ? "It failed. They know it was us." : "It failed. They don't know."] : null; },
    killed: function (S, e, c, mine) { return mine ? ["security", "Done." + (e.caught ? " They know it was us." : "")] : null; },
    leak: function (S, e, c, mine) { return mine ? ["security", "The leak came from the " + roleWord(e.role) + "'s office."] : null; },
    betrayed: function (S, e, c, mine) { return mine ? null : ["treasury", cap1(the(S, e.c)) + " stopped paying us."]; },
    sentAid: function (S, e, c, mine) { return mine ? ["@" + e.t, "Your people are in " + pname(S, e.p) + ". We won't forget it."] : ["@" + e.c, "Our crews land tonight."]; },
    voted: function (S, e, c, mine) { return mine ? ["treasury", (e.ok ? "It passed, " : "We lost it, ") + e.yes + " to " + (100 - e.yes) + "."] : null; },
    convoy: function (S, e, c, mine) { return mine ? ["general", "One of ours was hit. " + cap1(people(e.dead)) + " dead."] : null; },
    walkout: function (S, e, c, mine) { return mine ? ["treasury", cap1(workers(e.g)) + " are out. " + e.pc + "%."] : null; },
    laneOpen: function (S, e) { return ["trade", "Ships are going through " + laneName(e.l) + " again."]; },
    stormMiss: function (S, e, c, mine) { return mine ? ["security", "It turned. " + pname(S, e.p) + " is fine."] : null; },
    redline: function (S, e, c, mine) { return mine ? null : ["security", cap1(the(S, e.c)) + " took that badly."]; },
    sanction: function (S, e, c, mine) { return mine ? null : ["trade", cap1(the(S, e.c)) + " put sanctions on us."]; },
    built: function (S, e, c, mine) { return mine ? ["trade", cap1(workName(S, e)) + (e.w === "games" ? " are on. You should be in the front row." : " is running.")] : null; },
    siteLost: function (S, e, c, mine) { return mine ? ["general", "They're camped in " + workName(S, e) + "."] : null; },
    blockade: function (S, e, c, mine) { return mine ? ["security", "Tractors on every road out of the capital. They brought food for a week."] : null; },
    sold: function (S, e, c, mine) { return mine ? ["@" + e.t, "A good day for both of us."] : null; },
    seized: function (S, e, c, mine) { return mine ? ["@" + e.t, "That was ours. You'll hear about it."] : null; },
    turned: function (S, e, c, mine) { return mine ? ["security", "He took the envelope. He's ours now."] : null; },
    spyLost: function (S, e, c, mine) { return mine ? ["security", "He went straight to his ambassador. I'm sorry."] : ["security", cap1(the(S, e.c)) + " tried to buy one of our people."]; },
    expelled: function (S, e, c, mine) { return mine ? null : ["security", cap1(the(S, e.c)) + " is sending one of ours home."]; },
    swap: function (S, e, c, mine) { return mine ? ["security", "Over the bridge, and on the plane."] : null; },
  };
  function messages(S, me, n) {
    n = n || 12;
    const out = [], c = S.c[me];
    for (let i = S.log.length - 1; i >= 0 && out.length < n; i--) {
      const e = S.log[i];
      if (S.day - e.d > 240) break;
      if (!(e.c === me || e.t === me || e.from === me || e.u === me || e.k === "laneOpen")) continue;
      const f = TEXT[e.k], r = f ? f(S, e, c, e.c === me) : null;
      if (!r) continue;
      const from = r[0].charAt(0) === "@" ? leader(S, +r[0].slice(1)) : c.cab[r[0]] ? c.cab[r[0]].name : null;
      if (from) out.push({ from: from, text: r[1], d: e.d });
    }
    return out;
  }

  const API = { feed: feed, headlines: headlines, headline: headline, options: options, line: line, standing: standing, said: said, voice: voice, workName: workName, strikeLine: strikeLine, want: function (S, t, k, me) { return why(S, { t: t, why: k }, me) || ""; }, messages: messages, does: does, say: say, page: page, BOTH: BOTH, LINEITEM: LINEITEM, PLANK: PLANK, OATH: OATH, TOPIC: TOPIC, workers: workers, laneName: laneName,
    cname: cname, the: the, leader: leader, surname: surname, pname: pname, goodName: goodName, roleWord: roleWord, money: money, people: people, when: when, boss: boss, localMan: localMan, storm: storm, cap1: cap1 };
  CBZ.presHoller = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
