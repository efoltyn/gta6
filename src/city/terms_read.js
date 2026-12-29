/* ============================================================
   city/terms_read.js — WHAT SOMEBODY SAYS, AS THINGS THAT CAN BE DONE.

   Owner (2026-12-29): "we dont need a give jets button we need a lend lease ability ... freedom not set
   buttons ... freedom of logic affecting actions". So there is no list of deals. There is language, and a
   small set of things that can really change hands or really be done (KINDS). Whoever says

        "I'll give you 3 jets and 50k if you end the war and drop the tariff on Bison"

   has said four of them: two he does, one both do, one the other does. This file finds that out and nothing
   else: no DOM, no THREE, no game. city/terms.js weighs it, asks the other side and carries it out.

     CBZ.termsRead(text, { names }) -> { c: [clause, ...], threat: { k, text } | null, rest: "what it did not follow" }
       clause  { k: kind, by: "a" (who speaks) | "b" (who is spoken to) | "ab",
                 n: how much, pct: a share, x: about whom or what, xt: what kind of thing x is, w: words (a title),
                 every: paid every so many days, days: for so long, lend: it comes back, off: it is taken away, not given }
       names   [{ id, t: "land"|"country"|"company"|"person"|"gang"|"brand", n: "Rivergate", also: ["..."] }]

   HOW IT IS READ. A sentence is cut where people cut it (and, if, for, in return, or), every piece has somebody
   who does it, and that goes by who is its subject ("you drop ..."), by whom it is done for ("give me ..."),
   and else by the hinge: after "if" and after "for" it is the other one's turn.
============================================================ */
(function (root) {
  "use strict";
  const CBZ = (typeof window !== "undefined" && window.CBZ) || root.CBZ || (root.CBZ = {});
  if (CBZ.termsRead) return;

  // ---------------------------------------------------------------- numbers, the way they are said
  const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const NUM = Object.keys(ONES).concat(Object.keys(TENS)).join("|");
  function numbers(s) {
    s = s.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/\bhalf a million\b/g, "500000").replace(/\ba couple(?: of)?\b/g, "2").replace(/\ba dozen\b/g, "12").replace(/\bdozens of\b/g, "24").replace(/\ba few\b/g, "3").replace(/\ba hundred\b/g, "100").replace(/\ba thousand\b/g, "1000").replace(/\ba million\b/g, "1000000").replace(/\ba grand\b/g, "$1000");
    s = s.replace(new RegExp("\\b(" + Object.keys(TENS).join("|") + ")[ -](" + Object.keys(ONES).slice(1, 10).join("|") + ")\\b", "g"), function (m, a, b) { return TENS[a] + ONES[b]; });
    s = s.replace(new RegExp("\\b(" + NUM + ")\\b(?! of (?:you|us|them|my|your|our|his|the)\\b)", "g"), function (m) { return m in ONES ? ONES[m] : TENS[m]; });
    s = s.replace(/(\d)\s*(?:and a half|\.5) (?=million|thousand|grand|k\b|m\b)/g, "$1.5 ");
    s = s.replace(/(\d+(?:\.\d+)?)\s*(hundred)\b(?:\s+(?:and\s+)?(?=thousand|grand|million))?/g, function (m, n) { return n * 100 + (/\s$/.test(m) ? " " : ""); });
    s = s.replace(/(\d+(?:\.\d+)?)\s*(?:grand|gs)\b/g, function (m, n) { return "$" + Math.round(n * 1000); });
    s = s.replace(/(\d+(?:\.\d+)?)\s*(?:thousand|k)\b/g, function (m, n) { return Math.round(n * 1000); }).replace(/(\d+(?:\.\d+)?)\s*(?:million|mil|mio|m)\b/g, function (m, n) { return Math.round(n * 1e6); });
    return s.replace(/(^|[^$\d])(\d{3,}) in it for\b/g, "$1$$$2 in it for").replace(/\$\s*\$?\s*(\d+(?:\.\d+)?)/g, "$$$1").replace(/(?:^|[^$\d])(\d+(?:\.\d+)?)\s*(?:dollars?|bucks|usd|in cash|cash)\b/g, function (m, n) { return m[0] === n[0] ? "$" + n : m[0] + "$" + n; }).replace(/\$(\d+)(?:\.\d+)?(?:\s*(?:dollars?|bucks|usd|in cash|cash)\b)?/g, "$$$1").replace(/\s*per ?cent\b/g, "%").replace(/(\d)\s+%/g, "$1%");
  }
  function tidy(t) { return numbers(String(t || "").toLowerCase().replace(/[‘’´`]/g, "'").replace(/[“”"]/g, " ").replace(/[–—]/g, " , ").replace(/\bgonna\b/g, "going to").replace(/\bwanna\b/g, "want to").replace(/\bgimme\b/g, "give me").replace(/\blemme\b/g, "let me").replace(/\s+/g, " ").trim()); }

  // ---------------------------------------------------------------- the things
  /* `re` finds it in a piece, `get(m, p, R)` says what of it (null: not that after all). `by`: who does it when nobody
     has said. `takes`: the names it may be about. Order: what is more particular first. */
  const N = "(\\d+|an?|some|all(?: of)?(?: my| your| our| the)?|half(?: of)?(?: my| your| our| the)?)";
  const many = function (s, some) { s = String(s || ""); return /^\d+$/.test(s) ? { n: +s } : /^all/.test(s) ? { frac: 1 } : /^half/.test(s) ? { frac: 0.5 } : { n: /^some/.test(s) ? some : 1 }; };
  const DEN = /\b(don'?t|do not|never|stop|no more|quit|cease|drop|lift|remove|end|cancel|scrap|take off|get rid of|abolish|without|no)\b/;
  const NOTITLE = /^(?:later|back|tomorrow|tonight|today|when|if|a? ?cab|a? ?taxi|an offer|offer|rich|happy|laugh|sick|a drink|a sandwich|coffee|on|at|in|sir|proud|wait|look|go|do|pay|give|stop|leave|kill|a deal|deal|understand|think|believe|feel|the money|money|\$?\d.*)\b/i;
  // what a country is: "this is a kingdom now", "we are communists from today", "you become a republic", "I am your king"
  const STATE = [["crown", /\b(?:a |the )?(?:kingdom|monarchy|empire)\b|\bi(?:'m| am| will be) (?:your |the |their |now )*(?:king|queen|emperor|empress)\b|\bcrown me\b|\btake the crown\b/], ["commune", /\bcommunis[tm]s?\b|\bsocialis[tm]s?\b|\ba (?:people'?s )?commune\b|\bbelongs? to (?:the people|everybody|everyone|the workers)\b/],
    ["order", /\bfascis[tm]s?\b|\b(?:one|1)[- ]party\b|\bonly (?:one|1) party\b|\bpolice state\b/], ["junta", /\bjunta\b|\bdictatorship\b|\bmartial law\b|\bmilitary (?:rule|government|state)\b|\bthe army (?:rules|governs|runs)\b/], ["company", /\bcorporate state\b|\b(?:country|town|land|nation|place|state) (?:is|becomes|will be) (?:now )?a (?:company|corporation|business)\b/],
    ["republic", /\ba (?:\w+ )?(?:republic|democracy)\b|\bdemocracy\b|\bdemocratic\b|\b(?:the vote|elections?) back\b|\bfree elections\b/]];
  const BECOMES = /\b(?:is|are|am|be|becomes?|becoming|now|today|proclaim\w*|declare\w*|make|turn|into|live|restore|bring|give|crown|take|rules|governs|runs|belongs?|want)\b|'(?:re|s|m)\b/;
  const KINDS = [
    { k: "regime", by: "a", takes: ["land", "country"], re: new RegExp(STATE.map(function (q) { return q[1].source; }).join("|")), get: function (m, p, R) { if (!BECOMES.test(p.s) || /\b(?:not|never|no longer|hate|against|kill|bomb|enemies)\b/.test(p.s)) return null; const f = STATE.find(function (q) { return q[1].test(p.s); }), o = R.name(p, ["land", "country"]), c = { f: f[0] }; if (o && !/\bthe republic\b/.test(p.s)) { c.x = o.id; c.xt = o.t; } return c; } },
    /* PUT HIM BACK, PUT ME BACK. "Put me back in the house", "bring back President Hale", "help me take back Red Bluff": who sat there sits there
       again. x: whom (me, him, a name), l: where. It has the piece to itself: the house in it is not a house for sale */
    { k: "restore", by: "b", re: /\b(?:restore|reinstate|re-?instal\w*)\b|\b(?:put|bring)\b[^,.]*\bback\b|\bmake (?:me|him|her) \w+ again\b|\bhelp (?:me|us|him|her|you) (?:to )?(?:get|take|win)\b[^,.]*\bback\b|\b(?:give|hand)\b[^,.]*\b(?:house|country|chair|desk|power|office)\b[^,.]*\bback\b|\b(?:give|hand) back (?:the|his|her) (?:house|country|chair|desk|power|office)\b/,
      get: function (m, p, R) {
        const s = p.s; if (DEN.test(s) && !/\bend\b/.test(s) || /\b(?:men|troops|soldiers|army|money|cash|car|truck|gun|jets?|tanks?|walls?|guards?|vote|elections?|deal|prisoners?)\b[^,.]*\bback\b|\bback (?:the |my |your )?(?:men|troops|soldiers|army|money|car|gun|wall|vote|elections?)\b/.test(s)) return null;
        const o = R.name(p, ["person"]), l = R.name(p, ["land", "country"]), help = /\bhelp (?:me|us)\b/.test(s), you = /\b(?:put|bring|restore|reinstate|help|re-?instal\w*) (?:back )?you\b/.test(s), w = you && !o ? "other" : /\b(?:put|bring|restore|reinstate|make|re-?instal\w*) (?:back )?(me|us)\b/.test(s) || help && !o ? "self" : (/\b(him|her|the (?:old |last |real )?(?:president|ruler|king|queen))\b/.exec(s) || [])[1]; if (!o && !w) return null; const give = /\b(?:give|hand)\b/.test(s); if (give && !o && w === "self") return null;
        const c = { all: 1, x: o ? o.id : w, xt: o ? "person" : "who" }; if (l) c.l = l.id; return c;
      } },
    /* A COUP IS ASKED FOR. "Overthrow Hale", "throw him out", "seize power in Red Bluff", "take the house" (to a general; to anybody else that is a house) */
    { k: "coup", by: "b", takes: ["land", "country", "person"], re: /\b(?:overthrow\w*|topple|depose|oust|dethrone|unseat)\b|\bcoup\b|\b(?:throw|kick|drive|drag|march) (?:him|her|them|the (?:president|ruler|king|queen|government|general))\b[^,.]*\bout\b|\b(?:throw|kick) out (?:the |your |their )?(?:president|ruler|king|queen|government)\b|\bseize (?:power|control|the (?:house|palace|capital|country|white house|government))\b|\b(?:storm|take|attack|march on) (?:over )?(?:the |his |her )?(?:white house|palace|executive mansion|presidential \w+)\b|\btake (?:over )?(?:the (?:house|country|capital|government)|power)\b/,
      get: function (m, p, R) { const s = p.s; if (DEN.test(s) || /\bout of (?:here|jail|prison|my|the car)\b/.test(s)) return null; const o = R.name(p, ["land", "country", "person"]), soft = !o && /^take/.test(m[0]) && !/white house|palace|executive|power|government/.test(m[0]), c = { all: 1 }; if (soft) c.soft = 1; if (!o) { c.x = "him"; c.xt = "who"; } return c; } },
    /* WHO MAY COME IN, AND WHAT HAPPENS TO WHOEVER COMES ANYWAY. "Shoot whoever crosses", "let the refugees in", "close the border with
       Dust Creek", "more guards at the wall". lvl: what the guards do (wave, back, hold, shoot), entry: the rule at the post, step: harder or
       softer than it is, men: more or fewer of them. It has the whole piece to itself: the soldiers in it are nobody's gift */
    { k: "border", by: "b", takes: ["land", "country"], re: /\b(?:borders?|refugees?|migrants?|immigrants?|immigration|asylum|visas?|passports?|residents only|smugglers?|border guards?)\b|\bcross(?:es|ing|ed)?\b|\b(?:at|along|over|near) (?:the|our|your|my|that) (?:wall|fence)\b|\benforcement\b/,
      get: function (m, p) {
        const s = p.s, c = { all: 1 }, not = /\b(?:don'?t|do not|never|stop|no more|nobody|quit|without)\b/.test(s), wall = /\bwall|fence\b/.test(s);
        if (/\b(?:shoot|shot|shooting|kill|killed|killing|gun down|open fire|fire (?:on|at)|lethal)\b/.test(s)) c.lvl = not ? "hold" : "shoot";
        else if (/\b(?:detain|detained|arrest|arrested|jail|jailed|lock up|locked up|catch|cuff|capture|hold them|prison)\b/.test(s)) c.lvl = not ? "back" : "hold";
        else if (/\b(?:turn|turned|send|sent|push|pushed|throw|thrown|walk)\b[^,.]*\b(?:back|away|round|around|home)\b|\bdeport\w*\b/.test(s)) c.lvl = not ? "wave" : "back";
        else if (/\b(?:let|wave|allow|welcome|take)\b[^,.]*\b(?:in|through|pass|cross|stay|come|refugees|migrants|immigrants|everyone|everybody)\b|\bwelcome\b|\basylum\b/.test(s)) { if (not) { c.lvl = "back"; } else { c.lvl = "wave"; c.entry = "open"; } }
        if (/\b(?:close|closed|shut|seal|sealed|lock down)\b|\bresidents only\b|\bnobody (?:comes|gets|crosses|goes) ?(?:in|over|through|the)?\b|\bno (?:more )?(?:immigration|immigrants|migrants|refugees)\b/.test(s)) { c.entry = not && !/\bnobody\b|\bno more\b/.test(s) ? "standard" : "closed"; if (!c.lvl && /\b(?:immigrants|migrants|refugees)\b/.test(s)) c.lvl = "back"; }
        else if (/\bopen(?: up)?\b/.test(s) && !/\bopen fire\b/.test(s)) c.entry = not ? "closed" : "open";
        else if (/\bvisas?\b/.test(s)) c.entry = not || /\b(?:no|drop|lift|end|cancel|scrap|abolish|free)\b/.test(s) ? "standard" : "permit";
        else if (/\b(?:toll|fee|charge)\b/.test(s)) c.entry = not || /\b(?:no|drop|end|cancel)\b/.test(s) ? "standard" : "fee";
        else if (/\b(?:check|need|require|only|show|with|without)\b[^,.]*\bpassports?\b|\bpassports? (?:only|checks?|control)\b/.test(s)) c.entry = "standard";
        if (/\b(?:more|double|extra|reinforce|another|\d+)\b[^,.]*\b(?:men|guards?|soldiers|troops|patrols?|police)\b|\breinforce\b|\b(?:send|put|post)\b[^,.]*\b(?:men|guards?|soldiers|troops|army|patrols?)\b/.test(s)) c.men = 1;
        else if (/\b(?:fewer|less|half the|no|pull|withdraw|take)\b[^,.]*\b(?:men|guards?|soldiers|troops|patrols?)\b/.test(s)) c.men = -1;
        if (!c.lvl && !c.entry) { if (/\b(?:strict\w*|hard\w*|tough\w*|tight\w*|crack down|crackdown|no mercy|enforce)\b/.test(s)) c.step = not ? -1 : 1; else if (/\b(?:soft\w*|eas(?:y|ier|e)|relax|loosen|gentl\w+|mercy|kinder)\b/.test(s)) c.step = -1; }
        if (/\b(?:to|for) (?:us|me|my people|our people)\b/.test(s)) c.us = 1; if (wall && c.entry === "open" && !/\bborder\b/.test(s)) delete c.entry;
        return c.lvl || c.entry || c.step || c.men ? c : null;
      } },
    // the crowd before the house: what is done about them
    { k: "crowd", by: "b", re: /\b(?:protest(?:s|ers?|ors?)?|demonstrat\w+|rioters?|riot|crowd|the mob|the square|people (?:outside|at the gate|on the square))\b/,
      get: function (m, p) { const s = p.s, not = /\b(?:don'?t|do not|never|nobody)\b/.test(s); const how = /\b(?:shoot|fire|kill|gun)\b/.test(s) ? "shoot" : /\b(?:tear ?gas|gas)\b/.test(s) ? "gas" : /\b(?:break|clear|disperse|push|move|remove|send|arrest|get rid|end|stop|chase|crush)\b/.test(s) ? "clear" : /\b(?:hear|listen|talk|meet|give|let)\b/.test(s) ? "hear" : null; return how ? { how: not && how !== "hear" ? "hear" : how, all: 1 } : null; } },
    { k: "wall", by: "b", takes: ["land", "country"], re: /\b(?:walls?|fence)\b/,
      get: function (m, p) {
        const s = p.s, c = { all: 1 }; if (/\b(?:off|against) the wall\b|\bto the wall\b/.test(s)) return null;
        if (/\b(?:tear|knock|take|pull|bring|rip|comes?|goes|break|blow)\b[^,.]*\b(?:down|up)\b|\b(?:demolish\w*|remove|raze|destroy|get rid of|dismantle|bulldoze|smash|no (?:more )?walls?|without)\b/.test(s) && !/\b(?:put|build)\b/.test(s)) { c.off = 1; return c; }
        if (/\b(?:stop|halt|pause|quit)\b/.test(s)) { c.stop = 1; return c; }
        return /\b(?:build|building|put up|raise|erect|finish|start|continue|make|want|need)\b|^(?:a|the) (?:big |great |huge )?(?:wall|fence)\b|\bwall off\b/.test(s) ? c : null;
      } },
    { k: "tariff", by: "b", takes: ["country", "land", "company", "brand"], re: /\b(?:(\d+)% )?(?:import |customs )?(?:tariffs?|duties|duty|import tax(?:es)?|customs|embargo|sanctions?)\b(?: of (\d+)%)?|\btax(?:es)? on (?=imports|foreign|imported|\w+ (?:cars|goods|imports))/,
      get: function (m, p, R) { const r = m[1] || m[2] || (/(\d+)%/.exec(p.s) || [])[1], off = DEN.test(p.s) && !/\bno less\b/.test(p.s), c = off ? { off: 1 } : { pct: /embargo|sanction/.test(m[0]) ? 100 : r ? +r : 25 }; if (/\b(foreign|imports?|imported|everybody|everyone|all)\b/.test(p.s.replace(/import (?:tax|dut)/g, ""))) { c.x = "foreign"; c.xt = "all"; } return c; } },
    { k: "exempt", by: "b", takes: ["company", "person", "gang", "brand", "land"], re: /\btax (?:break|holiday|exemption|cut) for\b|\b(?:tax|special) exemptions?\b|\btax breaks?\b|\bexempt(?:ion|ions)?\b|\bno (?:more )?tax(?:es)? (?:for|on)\b|\btax[- ]free\b/, get: function (m, p) { const c = {}; if (/\b(?:my|our) (?:company|companies|firm|business(?:es)?|shops?|stores?|casino)\b|\bfor (?:me|us)\b|\bexempt (?:me|us)\b/.test(p.s)) { c.x = p.own; c.xt = "self"; } return c; } },
    { k: "tax", by: "b", re: /\b(lower|cut|reduce|drop|slash|less|raise|increase|higher|more|up|set|put)\b[^,.]*?\btax(?:es)?\b(?: (to|at|by) (\d+)%)?|\btax(?:es)? (?:go |are |be )?(down|up|at|to)\b(?: (?:to |at |by )?(\d+)%)?|\btax(?:es)? (?:cuts?)\b/,
      get: function (m, p) { const how = m[2] || "", v = m[3] || m[5] || (/(\d+)%/.exec(p.s) || [])[1], up = /raise|increase|higher|more|\bup\b/.test(m[1] || m[4] || ""), down = !up; return v && how !== "by" && !/ by \d+%/.test(p.s) ? { pct: +v, to: 1 } : { pct: v ? +v : 3, off: down ? 1 : 0 }; } },
    { k: "peace", by: "ab", takes: ["land", "country", "gang"], re: /\b(?:make |sign |want |have |for |in )?(?:a )?(?:peace(?: treaty| deal| agreement)?|cease-?fire|truce|armistice)\b|\b(?:stop|end|call off|finish|quit)(?: with)?(?: (?:the|this|that|your|our|all))?(?: \w+)?(?: (?:war|fighting|attacks?|attacking|invasion|shooting|raids?))\b|\b(?:war|fighting) (?:is over|ends|stops|has to stop)\b|\bpull (?:back|out)(?: your| my| the)?(?: (?:men|troops|soldiers|army))?\b|\bwithdraw\b/, get: function () { return {}; } },
    { k: "joinwar", by: "b", takes: ["land", "country", "gang"], re: /\b(?:join|help(?: me| us)?(?: with| in)?|fight(?: with| beside| for)?|come into|enter)\b(?: (?:me|us|my|our|the|this|in))*(?: (?:war|fight))\b|\bsupport (?:me |us )?(?:in )?(?:my|our|the|this) war\b|\bfight (?:beside|with|for|alongside) (?:me|us|you)\b/, get: function () { return {}; } },
    { k: "war", by: "b", takes: ["land", "country", "gang"], re: /\b(?:declare war|go to war|war)(?: (?:on|with|against))\b|\b(?:attack|invade|march on|bomb)\b/, get: function (m, p, R) { return R.name(p, ["land", "country", "gang"]) ? {} : /\bwar (?:on|with|against) (?:you|your)\b|\b(?:attack|invade|march on|bomb) you\b/.test(p.s) && !DEN.test(p.s) ? { by: "a", x: "you", xt: "you" } : null; } },
    { k: "ally", by: "ab", takes: ["land", "country", "gang"], re: /\b(?:alliance|allies|ally|a pact|pact|defen[cs]e pact|stand together)\b/, get: function (m, p) { return DEN.test(p.s) && /\b(?:end|break|cancel|drop|leave)\b/.test(p.s) ? { off: 1 } : {}; } },
    { k: "trade", by: "ab", takes: ["land", "country"], re: /\btrade (?:deal|agreement|pact|treaty)\b|\bopen trade\b|\btrade between us\b|\b(?:free )?trade(?: with (?:me|us|you|each other))\b|\bopen (?:your |the |our )?(?:border|markets?|roads?)\b|\blet's trade\b|\bfree trade\b/, get: function (m, p) { return DEN.test(p.s) && /\b(?:end|stop|cancel)\b/.test(p.s) ? { off: 1 } : {}; } },
    { k: "stake", by: "b", takes: ["company", "brand"], re: /\b(\d+)% (?:of|in|stake in|share in|shares? of)\b|\bshares?\b|\bstake\b|\binvest\b/, get: function (m, p, R) { const o = R.name(p, ["company", "brand"]), own = /\b(?:my|your|our) (?:company|firm|business)\b/.exec(p.s); if (!o && !own) return null; const r = (/(\d+)%/.exec(p.s) || [])[1], c = r ? { pct: +r } : {}, d = /\$(\d+)/.exec(p.s), n = /(\d+) shares?/.exec(p.s); if (d) { c.n = +d[1]; c.buy = 1; } else if (n) c.n = +n[1]; if (own && !o) { c.x = own[0].split(" ")[0] === "your" ? "other" : "self"; c.xt = "self"; } return c; } },
    { k: "cut", by: "b", re: /\b(\d+)%(?: of| cut| share| on| from)?|\ba (?:bigger |bigger |fair )?cut of\b|\bhalf of (?:what|everything|the take|the money|your take|your earnings)\b/, get: function (m, p) { const n = m[1] ? +m[1] : /half/.test(m[0]) ? 50 : 20; return n > 0 && n <= 100 ? { pct: n } : null; } },
    { k: "arms", by: "a", re: new RegExp("\\b" + N + " (?:more |new |good |assault |hunting |crates? (?:of|with) |cases? (?:of|with) |boxes (?:of|with) )*(rifles?|guns?|weapons?|pistols?|ammo|ammunition|rounds|rockets?|rocket launchers?|rpgs?|grenades?)\\b"), get: function (m) { const q = many(m[1], 10), x = /ammo|ammun|round/.test(m[2]) ? "ammo" : /rocket|rpg|grenade/.test(m[2]) ? "rockets" : "rifles"; return Object.assign(q, { x: x, xt: "arm" }); } },
    { k: "planes", by: "a", re: new RegExp("\\b" + N + " (?:more |new |fighter |fighting |war |military |of (?:my|your|our) )*(jets?|planes?|fighters|aircraft|aeroplanes|airplanes?|bombers?|warplanes?)\\b"), get: function (m, p) { return /\bmy jet|your jet\b/.test(p.s) && !/\d/.test(m[1]) ? null : many(m[1], 3); } },
    { k: "missiles", by: "a", re: new RegExp("\\b" + N + " (?:more |new )*(missiles?|nukes?|warheads?|nuclear (?:bombs?|weapons?|warheads?))\\b"), get: function (m) { return Object.assign(many(m[1], 2), { x: /nuke|warhead|nuclear/.test(m[2]) ? "warheads" : "missiles", xt: "arm" }); } },
    { k: "tanks", by: "a", re: new RegExp("\\b" + N + " (?:more |new |battle )*(tanks?|armou?red (?:cars?|vehicles?))\\b"), get: function (m) { return many(m[1], 5); } },
    { k: "troops", by: "a", takes: ["land", "country"], re: new RegExp("\\b" + N + " (?:more |of (?:my|your|our) |good |armed )*(men|soldiers|troops|fighters|guards|people)\\b"), get: function (m) { return many(m[1], 20); } },
    { k: "title", by: "b", raw: /\b(?:make|name|call|appoint|title|crown|declare)\s+(me|us|you|him|her|them|my friend|yourself|myself)\s+(?:as\s+|to be\s+|your\s+|the\s+new\s+|the\s+|an?\s+)?([^,.;!?]+?)(?=\s*(?:$|[,.;!?]|\s+(?:and|for|if|in return|in exchange|or)\s))/i,
      get: function (m, p) { const w = m[2].trim(); if (!w || w.length > 40 || NOTITLE.test(w)) return null; const at = p.raw.toLowerCase().indexOf(w); return { w: (at < 0 ? w : p.raw.slice(at, at + w.length)).replace(/[<>&]/g, ""), x: /^(?:me|us|myself)$/i.test(m[1]) ? "self" : /^(?:you|yourself)$/i.test(m[1]) ? "other" : m[1].toLowerCase(), xt: "who" }; } },
    { k: "pardon", by: "b", takes: ["person"], re: /\b(?:drop|clear|forget|lose|tear up|wipe|erase|get rid of|remove|cancel|lift)(?: all)?(?: (?:the|my|our|his|her|those|these))? (?:charges?|warrants?|wanted level|stars?|records?|files?|case|bounty|price|ticket|fine)\b|\bpardon\b|\b(?:look the other way|look away|you saw nothing|(?:you )?(?:never|did not|didn'?t) (?:saw|see) (?:me|us|this|anything|a thing)|(?:you )?(?:keep|kept) (?:quiet|your mouth shut)|say nothing|you didn'?t see (?:anything|me|us)|forget (?:about )?(?:this|it|me|you saw me)|let (?:me|us) (?:go|walk|pass|through))\b/, get: function (m, p, R) { const o = R.name(p, ["person"]), w = /\b(him|her|them|his)\b/.exec(p.s); return o ? {} : { x: w ? w[1] : "self", xt: "who" }; } },
    { k: "release", by: "b", takes: ["person"], re: /\bextradite\b|\bsend (?:him|her|[a-z]+(?: [a-z]+)?) (?:back|home)\b|\bgive (?:me|us) (?=him|her|[a-z])|\bhand(?:ing)? over (?=him|her|them|the (?:prisoner|hostage)|[a-z]+)|\bgoes? free\b|\b(?:release|let go of|set free|free|let)\b(?: (?:my|your|our|the|all|every))?(?: (?:him|her|them|prisoners?|men|man|friend|hostages?|people|wife|brother|boss|\w+(?: \w+)?))?(?: go| free)?\b/, get: function (m, p, R) { const o = R.name(p, ["person"]), w = /\b(him|her|them|prisoners?|friend|hostages?|wife|brother|boss|men|man|people)\b/.exec(p.s); if (/^(?:send|give|extradite)/.test(m[0]) && !o && !(/^(?:send|extradite) (?:him|her)\b/.test(m[0]) || /^extradite/.test(m[0]) && w || /^give (?:me|us) (?:him|her)\b/.test(p.s.slice(m.index)))) return null; if (/^hand/.test(m[0]) && (!o && !/him|her|them|prisoner|hostage/.test(p.s) || /\$|\d/.test(p.s))) return null; if (/^(?:let)\b/.test(m[0]) && !/\b(?:go|free)\b/.test(m[0] + p.s) || !o && !w) return null; return o ? {} : { x: w[1], xt: "who" }; } },
    { k: "arrest", by: "b", takes: ["person", "gang"], re: /\b(?:arrest|detain|lock up|jail|bring in|cuff|imprison|capture)\b/, get: function (m, p, R) { return who(p, R); } },
    { k: "kill", by: "b", takes: ["person", "gang"], re: /\b(?:kill|shoot|whack|assassinate|murder|get rid of|take care of|take out|eliminate|bury)\b/, get: function (m, p, R) { return who(p, R); } },
    { k: "spare", by: "b", takes: ["person", "gang", "land", "country", "company"], re: /\b(?:leave)\b[^,.]*\b(?:alone|in peace|be)\b|\bhands off\b|\b(?:don'?t|do not|never|stop) (?:touch|hurt|harm|rob|bother|harass|robbing|bothering|hurting|chasing|follow|following)\b|\bstay (?:away from|off|out of)\b|\bkeep (?:the )?(?:cops|police|your (?:men|cops|people|boys))(?: away)? (?:off|away|out|from)\b|\bcall off\b/, get: function (m, p, R) { return R.name(p, ["person", "gang", "land", "country", "company"]) ? {} : { x: /\b(?:him|her|them)\b/.test(p.s) && !/\b(?:me|my|us|our)\b/.test(p.s) ? (/\b(him|her|them)\b/.exec(p.s))[1] : "self", xt: "who" }; } },
    { k: "contract", by: "b", takes: ["company"], re: /\b(?:contract|contracts)\b|\bhire (?:my|our) (?:company|firm)\b|\blet (?:me|us|my company) build\b/, get: function (m, p) { return /\b(?:my|our|me|us)\b/.test(p.s) ? { x: p.own, xt: "self" } : {}; } },
    { k: "support", by: "b", takes: ["person"], re: /\b(?:support|endorse|vote for|back (?=me|us|my|you|him|her)|campaign for|speak for|stand (?:with|by|behind))\b(?! off| down| out)|\b(?:be|stay|are you|you'?re|you are) (?:with|loyal to|behind) (?:me|us)\b|\bi'?m with you\b|\b(?:swear|pledge)\b[^,.]*\b(?:loyalty|allegiance|oath|me|us)\b|\b(?:your|my) (?:vote|support|endorsement|backing)\b/, get: function (m, p) { return { x: /\bwith you\b/.test(m[0]) ? "other" : /\b(?:me|us|my campaign)\b/.test(p.s) ? "self" : /\b(?:you|your campaign)\b/.test(p.s) && !/\byour (?:vote|support|endorse|backing)/.test(p.s) ? "other" : "self", xt: "who" }; } },
    { k: "resign", by: "b", re: /\b(?:drop out|step down|resign|quit the race|pull out of the race|give up (?:the |your )?(?:chair|office|power|race|country|throne|crown|claim|seat|presidency)|give up (?:being|on being) \w+|give it up|never (?:go|come) back|renounce \w+|abdicate|hand over (?:power|the chair|the country))\b/, get: function () { return {}; } },
    { k: "join", by: "b", re: /\b(?:join (?:me|us|my (?:gang|crew|team|side|men))|work for (?:me|us)|be my (?:guard|bodyguard|driver|man|guy)|protect me|come with me|be on my side|protects? (?:my|our) \w+|(?:guard|watch) (?:me|us|my|our)(?: \w+)?)\b/, get: function () { return {}; } },
    { k: "leave", by: "b", takes: ["land"], re: /\b(?:leave (?:town|the (?:town|country|city)|here|my (?:town|land|country))|get (?:out|lost)(?: of (?:here|town|my \w+))?|go (?:home|away)|beat it)\b/, get: function () { return {}; } },
    { k: "car", by: "a", re: /\b(my|this|that|your|the|a|an) (?:(?!house|gang|man|war|treasury)\w+ ){0,2}?(car|truck|pickup|bike|motorbike|motorcycle|van|suv|boat|helicopter|heli|chopper|jet|plane|yacht)\b|\b(my|your|the) keys\b/, get: function (m) { const w = m[1] || m[3] || "my"; return { x: /my/.test(w) ? "mine" : /your/.test(w) ? "yours" : "this", xt: "own", w: m[2] || "car" }; } },
    { k: "gun", by: "a", re: /\b(my|your|this|that|the|a) (?:\w+ )?(gun|pistol|rifle|shotgun|smg|weapon|knife|revolver)\b/, get: function (m) { return { x: /my/.test(m[1]) ? "mine" : /your/.test(m[1]) ? "yours" : "this", xt: "own", w: m[2] }; } },
    { k: "house", by: "a", re: /\b(my|your|this|the) (?:\w+ )?(house|home|mansion|apartment|flat|shop|store|business|block|turf|territory)\b/, get: function (m) { return { x: /my/.test(m[1]) ? "mine" : /your/.test(m[1]) ? "yours" : "this", xt: "own", w: m[2] }; } },
    { k: "money", by: "a", re: /\$(\d+)|\b(all|half)(?: of)? (?:my|your|our|the) (?:money|cash|treasury)\b|\b(?:pay|give|offer|owe|wire|send|cost|want|for|ransom|tribute|reparations)\b[^$\d]*?\b(\d{3,})\b(?!%| (?:day|week|month|men|soldier|troop|people|share))|^(\d{3,})(?= (?:a|per|each|every) (?:day|week|month)|$)|\b(tribute|reparations|a bribe|bribe|the ransom|a ransom)\b/, get: function (m, p) { const c = m[1] ? { n: +m[1] } : m[2] ? { frac: m[2] === "all" ? 1 : 0.5 } : m[3] || m[4] ? { n: +(m[3] || m[4]) } : { ask: 1 }; if (/treasury|\b(?:we|our|the country|the state)\b/.test(p.s)) c.x = "treasury"; return c; } },
    { k: "land", by: "a", takes: ["land", "country"], re: /\b(?:give(?: back)?|hand(?: over| back)?|cede|surrender|take|keep|have|get|want|return|for|free|liberate|leave|let|independence|belongs|sell|buy)\b/, get: function (m, p, R) { const o = R.name(p, ["land", "country"]); if (!o) return null; return /\b(?:free|liberate|independen\w+|let go)\b/.test(p.s) || /\blet\b.*\bgo\b/.test(p.s) ? { off: 1 } : {}; } },
  ];
  function who(p, R) { if (R.name(p, ["person", "gang"])) return {}; const w = /\b(him|her|them|that (?:man|guy|woman)|this (?:man|guy|woman)|the (?:president|mayor|governor|general|senator|king|boss)|you|my wife|your boss|the opposition|my (?:rival|opponent))\b/.exec(p.s); return w ? { x: w[1] === "you" ? "other" : w[1], xt: "who" } : null; }
  const BY = {}; KINDS.forEach(function (d) { BY[d.k] = d; });

  // ---------------------------------------------------------------- who does it
  const HINGE = /\s*(?:([.;!?\n]+)|(?:,\s*)?\b(but only if|only if|as long as|provided(?: that)?|on condition that|if|once|when|unless|in return for|in exchange for|in return|in exchange|or else|otherwise|or|and then|and also|and|then|but|plus|as well as|also|while)\b|(,)|\b(for)\b)\s*/g;
  const WANT = /^(?:and |then |but |so |ok |okay |please |look |listen |hey )*(?:i|we)(?:'d| would| really| just| do| also| still)*\s*(?:want|need|like|ask|demand|expect|require|am asking|must have|would like|will take|'ll take|take|get|keep)\b(?! to (?:give|pay|send|lend|offer|help|support|join))|^(?:can|could|may) (?:i|we) (?:have|get|borrow)\b|^let (?:me|us) (?:have|keep|borrow|go|walk|pass|through)\b/;
  function subject(p) {
    const s = p.s.replace(/^(?:and|then|but|so|ok|okay|well|(?:look|listen)(?=,| (?:i|we|you)\b)|hey|please|now|yes|no|that|maybe|also|deal|fine|alright|sir|man|mister|just|we can|we could)\b[ ,]*/g, "").replace(/^(?:that|and|so|please)\s+/, "");
    if (/\b(?:let's|lets|we both|both of us|each other|between us|we all)\b/.test(s)) return "ab";
    if (/^(?:you|you'll|u)(?: will| can| would)? (?:get|receive|have|keep|earn|are paid)\b(?! (?:out|lost|me|us|rid|to|off|your mouth|quiet|silent))/.test(s)) return "a";
    if (/\bin it for (?:you|ya)\b/.test(s)) return "a"; if (/\bin it for (?:me|us)\b/.test(s)) return "b";
    if (/\bcosts? you\b/.test(s)) return "b"; if (/\bcosts? (?:me|us)\b/.test(s)) return "a";
    if (WANT.test(s)) return "b";
    if (/^(?:(?:will|can|could|would|do) )?(?:you|you'll|you'd|you're|u|your|ya)\b/.test(s)) return "b";
    if (/^(?:i|i'll|i'd|i'm|we|we'll|we'd|we're|my|our|here's|here is|here are|take|have)\b/.test(s)) return "a";
    if (/\b(?:give|send|pay|lend|loan|hand|bring|sell|wire|grant|get|owe)(?:ing)? (?:it |them |back )?(?:me|us)\b|\b(?:from you|to me|to us)\b/.test(s)) return "b";
    if (/\b(?:give|send|pay|lend|loan|hand|bring|sell|wire|grant|get|owe)(?:ing)? (?:it |them |back )?you\b|\b(?:from me|from us|to you)\b/.test(s)) return "a";
    if (/^(?:stop|end|drop|lift|lower|raise|cut|put|set|release|free|leave|let|make|name|call|appoint|vote|support|endorse|join|work|arrest|kill|declare|attack|step|resign|sign|open|close|shut|seal|build|tear|demolish|knock|detain|shoot|turn|deport|double|reinforce|withdraw|pull|look|forget|clear|pardon|hand|give|send|pay|lend|invest|exempt|keep|get|stay|don'?t|do not|never|hire|bring|sell|protect|come|go|quit|tell|remove|cancel|help)\b/.test(s)) return "b";
    return null;
  }
  // "you're my right hand now", "from now on you are the Duke of Dust", "let me be your general": a title is given as often without
  // a verb as with one, so it is put into the words that are read below (title). "You're my friend" gives nobody anything:
  // either it is said that it is so from now on, or it is an office
  const RANK = "(?:(?:prime |vice |deputy |under|chief |first |general )?(?:minister|president|secretary|boss|captain|general|lieutenant|sergeant|colonel|commander|marshal|admiral|chief|governor|ambassador|adviser|advisor|consigliere|capo|enforcer|treasurer|sheriff|deputy|duke|duchess|king|queen|prince|princess|baron|baroness|count|countess|lord|lady|knight)|right hand(?: man| woman)?|second in command|number two|head of|running mate)\\b", END = "(?=\\s*(?:$|[,.;!?]|(?:and|for|if|in return|in exchange|or|but)\\b))", BODY = "([^,.;!?]+?)", NOW = "(?: (?:now|from now on|from today|as of today|from here on))";
  const TITLED = [
    [new RegExp("\\b(?:from now on|from today|as of today),? you(?: are|'re|'ll be| will be) (?:my |our |the |an? )?" + BODY + END, "ig"), "I name you $1"],
    [new RegExp("\\byou(?: are|'re|'ll be| will be) (?:now )?(?:my |our |the )(?:new )?" + BODY + NOW + END, "ig"), "I name you $1"],
    [new RegExp("\\byou(?: are|'re|'ll be| will be|(?: can| could|'d| would)(?: make)? be) (?:now )?(?:my |our |the )(?:new )?(" + RANK + "[^,.;!?]*?)" + END, "ig"), "I name you $1"],
    [new RegExp("\\b(?:i want you (?:as|to be)|i need you as|be) (?:my|our|the) (?:new )?(" + RANK + "[^,.;!?]*?)" + END, "ig"), "I name you $1"],
    [new RegExp("\\b(?:let me be|i(?: want|'d like| would like) to be|i(?:'ll be| will be)) (?:your|the) (?:new )?(" + RANK + "[^,.;!?]*?)" + NOW + "?" + END, "ig"), "make me $1"],
  ];
  function plainTitle(s) { s = s.replace(/[\u2019\u2018]/g, "'").replace(/\b(you)re\b/ig, "$1're"); for (const t of TITLED) s = s.replace(t[0], t[1]); return s; }
  const GOODS = /^(?:money|arms|planes|missiles|troops|car|gun|house|land|cut|stake|peace|ally|trade)$/;
  const other = function (x) { return x === "a" ? "b" : x === "b" ? "a" : "a"; };
  const FLIP = /^(?:but only if|only if|as long as|provided|on condition|if|once|when|unless|in return|in exchange|for)/;
  const HARM = /\b(?:kill|shoot|dead|die|war|attack|burn|hurt|arrest|jail|bomb|invade|regret|tell|police|press|break|take it|come for you|bury|destroy|nuke)\b/;

  function read(text, opt) {
    const raw = plainTitle(String(text || "")), names = (opt && opt.names) || [], out = [], rest = []; let threat = null;
    const all = []; names.forEach(function (o) { [o.n].concat(o.also || []).forEach(function (w) { w = String(w || "").toLowerCase().trim(); if (w.length > (String(o.id).slice(0, 2) === "p:" ? 1 : 2)) all.push([w, o]); }); }); all.sort(function (a, b) { return b[0].length - a[0].length; });
    const R = {
      // what he names in this piece, of these sorts. Longest name first: "Port Kesh" is not "Kesh"
      name: function (p, sorts) { for (const e of all) if (sorts.indexOf(e[1].t) >= 0) { const i = p.s.indexOf(e[0]); if (i >= 0 && !/[a-z0-9]/.test(p.s[i - 1] || " ") && !/[a-z0-9]/.test(p.s[i + e[0].length] || " ")) return e[1]; } return null; },
      names: function (p, sorts) { const L = []; let s = p.s; for (const e of all) if (sorts.indexOf(e[1].t) >= 0) { const i = s.indexOf(e[0]); if (i >= 0 && !/[a-z0-9]/.test(s[i - 1] || " ") && !/[a-z0-9]/.test(s[i + e[0].length] || " ")) { L.push([i, e[1]]); s = s.slice(0, i) + " ".repeat(e[0].length) + s.slice(i + e[0].length); } } return L.sort(function (a, b) { return a[0] - b[0]; }).map(function (q) { return q[1]; }); },
    };
    // ---- cut
    const s = tidy(raw), pieces = []; let m, at = 0, sep = "."; HINGE.lastIndex = 0;
    const put = function (a, b, next) { const t = s.slice(a, b).trim(); if (t) pieces.push({ s: t, sep: sep }); if (t || next !== ",") sep = t || !/^(?:if|for|or|in )/.test(sep) || /[.;!?]/.test(next) ? next : sep; };
    while ((m = HINGE.exec(s))) {
      if (!m[0]) { HINGE.lastIndex++; continue; }
      const word = m[1] ? "." : m[2] || (m[3] ? "," : "for");
      if (word === "for") {
        // "for ten days", "for me", "vote for", "a tax break for Bison": no hinge. "for your support", "for $5,000": one
        const tail = s.slice(m.index + m[0].length).split(/[,.;!?]| and | if | or | in return| in exchange/)[0], before = s.slice(at, m.index);
        if (/^(?:\d+ (?:days?|weeks?|months?|years?)|me|us|you|him|her|them|now|good|ever|free|nothing|real|sure|it|that|this|a while|a (?:day|week|month)|the rest)\b(?! (?:jet|war))/.test(tail) && !/^(?:it|that|this) /.test(tail) || /\b(?:vote|run|work|speak|campaign|care|come|ask|look|wait|pay|fight|exit|thanks?|exemptions?|exempt|break|breaks|holiday|cut|tax(?:es)?|tariffs?|contracts?|warrants?)$/.test(before.trim()) && !/^(?:\$|\d+ )/.test(tail) || !things({ s: tail }, R, true).length) continue;
      }
      if (word === "and" && /\b(?:between|both)$/.test(s.slice(at, m.index).trim())) continue;
      if ((word === "when" || word === "once") && !things({ s: s.slice(m.index + m[0].length).split(/[,.;!?]/)[0] }, R, true).length) continue;
      put(at, m.index, word); at = m.index + m[0].length;
    }
    put(at, s.length, ".");
    // ---- read each
    let side = null, last = null, lent = null, asked = "";
    pieces.forEach(function (p) {
      if (/^(?:how|what|why|who|where|when|is|are|did|does|which)\b/.test(p.s) && !/\b(?:how|what) about\b/.test(p.s)) { side = null; asked = p.sep; return; }                 // (he asks something: "how much for the jet?")
      if (asked && p.sep === "for") return; asked = "";
      const own = subject(p), flip = FLIP.test(p.sep);
      if (/^(?:or|or else|otherwise)$/.test(p.sep) && (own !== "b" || HARM.test(p.s)) && HARM.test(p.s)) { threat = { k: /\b(?:war|attack|invade|bomb|nuke)\b/.test(p.s) ? "war" : /\b(?:arrest|jail|police)\b/.test(p.s) ? "arrest" : /\b(?:tell|press)\b/.test(p.s) ? "tell" : "kill", text: p.s }; return; }
      p.own = own === "b" && !/\b(?:my|our|me|us)\b/.test(p.s) ? "other" : "self";
      // "shut the border, and turn them back": still the border, and one order
      const bo = out[out.length - 1]; if (bo && bo.k === "border" && /\b(?:them|nobody|no one|everybody|everyone|whoever)\b/.test(p.s)) { const more = things({ s: p.s + " at the border", own: "other" }, R)[0]; if (more && more.k === "border") { Object.assign(bo, more, { x: bo.x || more.x, xt: bo.xt || more.xt }); if (bo.x == null) { delete bo.x; delete bo.xt; } return; } }
      p.raw = raw; const L = things(p, R);
      if (!L.length) {
        // "... on Kotori and Falcone": the same again, about somebody else
        const d = last && BY[last.k], o = d && d.takes ? R.names(p, d.takes) : [];
        if (o.length && last.x && last.xt !== "who" && /^(?:and|,|as well as|also|plus)$/.test(p.sep)) o.forEach(function (q) { const c = Object.assign({}, last, { x: q.id, xt: q.t }); out.push(c); last = c; }); else if (p.s.replace(/\b(?:and|so|ok|okay|yes|no|hey|please|deal|look|listen|sir|well|then|i|you|we|it|is|the|a|to|do|will|can|that)\b/g, "").trim().length > 2) rest.push(p.s);
        if (own && own !== "ab") side = own; return;
      }
      let by = own || (flip ? side && side !== "ab" ? other(side) : null : /^(?:and|,|then|plus|also|and then|and also|as well as|but|while)$/.test(p.sep) ? side : null);
      // (a price named after what it is for: "work for me, 300 a day")
      if (!own && /^[,.]$/.test(p.sep) && last && L.length === 1 && L[0].k === "money" && !GOODS.test(last.k)) by = other(last.by);
      const ev = /\b(?:every|each|a|per)\s*day\b|\bdaily\b/.test(p.s) ? 1 : /\b(?:every|each|a|per)\s*week\b|\bweekly\b/.test(p.s) ? 7 : /\b(?:every|each|a|per)\s*month\b|\bmonthly\b/.test(p.s) ? 30 : 0, len = /\bfor (?:the next )?(\d+) (day|week|month|year)s?\b/.exec(p.s), lend = /\b(?:lend|loan|borrow|lease)\b/.test(p.s) || (lent === side && /^(?:and|,|plus)$/.test(p.sep) && !own);
      lent = lend ? by || "a" : null;
      L.forEach(function (c) {
        const d = BY[c.k]; c.by = d.by === "ab" && by !== "a" && by !== "b" ? "ab" : d.by === "ab" ? "ab" : by === "ab" ? d.by : by || (flip && c.k === "money" ? "b" : d.by);
        // (whose it is outranks who is speaking of it: "your car", "my gun")
        if (c.xt === "own" && c.x === "yours" && c.by === "a" || c.xt === "own" && c.x === "mine" && c.by === "b" && !/\bback\b/.test(p.s)) c.by = c.x === "yours" ? "b" : "a";
        if (c.k === "coup" && c.by === "a" && !/^(?:(?:and|then|but|so) )?(?:i|we|my|our)\b/.test(p.s)) c.by = "b";                  // ("take the house" is an order; "take $500" is a gift)
        if (ev && /^(?:money|arms|cut)$/.test(c.k)) c.every = ev; if (len) c.days = +len[1] * ({ day: 1, week: 7, month: 30, year: 365 })[len[2]]; if (lend && /^(?:money|arms|planes|missiles|troops|car|gun|house)$/.test(c.k)) c.lend = 1;
        // ("5 jets and 200 men for ten days": the jets as well)
        if (len && lend) for (let i = out.length - 1; i >= 0 && out[i].by === c.by && out[i].lend && out[i].days == null; i--) out[i].days = c.days;
        Object.keys(c).forEach(function (q) { if (c[q] === undefined) delete c[q]; }); out.push(c); last = c;
      });
      side = by === "ab" ? side || "a" : by || out[out.length - 1].by; if (side === "ab") side = "a";
    });
    return { c: once(out), threat: threat, rest: rest.join(", ") };
  }
  // the same thing said twice is said once
  function once(L) { const seen = {}; return L.filter(function (c) { const k = c.k === "peace" || c.k === "ally" || c.k === "trade" ? c.k + (c.off || "") + (c.x || "") : JSON.stringify(c); if (seen[k]) return false; seen[k] = 1; return true; }); }
  // everything one piece speaks of. What was read is taken out, so a tariff of 20% is no share of 20%
  function things(p, R, quick) {
    const L = []; let s = p.s; const q = { s: s, own: p.own || "self" };
    for (const d of KINDS) {
      let m = null; if (d.raw) { m = d.raw.exec(s); } else m = d.re.exec(s); if (!m) continue;
      const c = d.get(m, { s: d.k === "money" ? p.s : s, own: q.own, raw: p.raw || s }, R); if (!c) continue; c.k = d.k;
      if (d.takes && c.x == null) { const o = R.names({ s: s }, d.takes); if (o.length) { c.x = o[0].id; c.xt = o[0].t; o.slice(1).forEach(function (z) { L.push(Object.assign({}, c, { x: z.id, xt: z.t })); }); } }
      const all = c.all; delete c.all; L.push(c); if (quick) return L; if (all) return L;
      s = s.slice(0, m.index) + " ".repeat(m[0].length) + s.slice(m.index + m[0].length);
      // (what it was about is spoken for as well: "attack Rivergate" gives nobody Rivergate)
      if (c.x != null && c.xt !== "own" && c.xt !== "who" || /^(?:title|kill|arrest|war|release)$/.test(c.k)) for (const o of R.names({ s: s }, ["land", "country", "company", "brand", "person", "gang"])) for (const w of [o.n].concat(o.also || [])) s = s.split(String(w).toLowerCase()).join(" ");
      if (d.k === "tariff" || d.k === "tax" || d.k === "stake" || d.k === "cut") s = s.replace(/\d+%/g, " "); if (d.k === "stake") s = s.replace(/\$\d+/g, " "); if (d.k === "spare" || d.k === "join") s = s.replace(/\b(?:my|our) \w+/g, " ");
    }
    return L;
  }
  CBZ.termsRead = read; read.tidy = tidy; read.KINDS = KINDS.map(function (d) { return d.k; });
})(typeof globalThis !== "undefined" ? globalThis : this);
