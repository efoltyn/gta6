/* ============================================================
   city/newsroom.js — WHAT HAPPENED. The one store of news.

   OWNER: "THE TV SHOWING NEWS SHOULD SHOW REAL NEWS". Every television
   (city/television.js and its channels), the phone and the papers read this
   store and no other, and everything in it is something that happened.

   SOMETHING HAPPENED, TELL THE WORLD: one call, from any file.
     CBZ.news.push(headline, opts)       a headline in your own words
         sub      a second sentence            cat    "CRIME", "WAR", "POLITICS" ...
         kind     "breaking" | "story"         look   nuke strike war fire collapse tsunami
                                                      quake police weather turf market politics
         at       {x, z}: where. The helicopter, the reporter and the map go
                  there. Without it: the town the words name, if they name one
         who      a ped, a name, or a look for CBZ.cityMugshotCanvas ({outfit,
                  skin, hair, build ...}): his face is shown
         photo    a canvas or an image of it, if there is one
         flag     a country's id: its flag
         key/hold the same thing is not told twice within `hold` seconds
         tag      a running story: the new word on it replaces the old one
         phone    it may ring the phone as well
     CBZ.news.event(type, data)          a NAMED event; the type is read
         generically (nuke, airstrike, war, declare, tsunami, quake, collapse,
         heist, arrest, escape, assassination ...), so a new system only has to
         name what it did, with {x, z} or a place in data
     CBZ.cityEvent(type, data)           (worldstate.js) the city's ledger,
         read here as well; the presidency's bus, "*"; the City Desk's messages;
         CBZ.onOfficialDeath
     and what nobody announces, looked at every 2 s: wars between countries
         (CBZ.polwar), gang wars, the wanted level (a chase, a manhunt, a suspect
         who got away), the death ledger (CBZ.cityRecentDeaths: "Airstrike
         leaves 6 dead", never his name before it is known).
   When nothing has happened the bulletin reads the world as it is (around()):
   the weather overhead, the real mayor and president by name and approval,
   murders this week, which crew holds the most districts, wars running, the
   market, the roads round you. Nothing is invented.

   A MASS CASUALTY (entities/crowdstore.js) arrives through the death ledger as
   ONE entry carrying the count; massStory() phrases it.

   PUBLIC: CBZ.news = { push, on(fn(story)), event, wire, massHeadline, turn, current, breaking,
     age, stories, ambient, around, world, text, audit }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game || (CBZ.game = {});

  // ---------------------------------------------------------------- tuning
  const HOLD = 12;            // s a story stays on screen (four at the desk, the rest where it was)
  const BREAK_HOLD = 22;      // s a breaking story owns the screen
  const RECENT = 600;         // s a story stays in the rotation
  const POLL = 2;             // s between state polls

  let CLOCK = 0;

  // ---------------------------------------------------------------- text law
  // Signage law: no em dashes, no middle dots, plain words, short lines.
  /* A country is called what everybody calls it: Kesh, not the Kingdom of Kesh. (But a
     state of emergency is one, and the Bank of Veridia a bank.) */
  const FORMAL = /\b(?:[Tt]he )?(?:(?:People's|United|Free|Grand|Holy|Democratic|Federal|Sovereign|Oil) )*(?:Republic|Kingdom|Federation|Empire|State|Emirate|Sultanate|Commonwealth|Commons|Union|Duchy|Principality|Port|Valley|City|Protectorate|Confederation) of (?:the )?(?=[A-Z])(?!Emergency|Siege|War|Mourning)/g;
  const AFTER = /\b(?!The |A |This |Our |New |Old )([A-Z][a-z]+) (?:Federation|Republic|Kingdom|Empire)\b/g, OFTHE = /\b[Tt]he ([A-Z][a-z]+(?: [A-Z][a-z]+)?) (?:Territory|Compact|Command)\b/g;
  function clean(s) {
    return String(s == null ? "" : s).replace(FORMAL, "").replace(AFTER, "$1").replace(OFTHE, "$1")
      .replace(/\s*[·•—–]\s*/g, ", ")
      .replace(/…/g, "...")
      .replace(/\((s|es)\)/g, "s")
      .replace(/[▲▼]/g, "")
      .replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").trim();
  }
  function cap(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function short(s, n) {
    s = clean(s);
    if (s.length <= n) return s;
    let cut = s.slice(0, n);
    const sp = cut.lastIndexOf(" ");
    if (sp > n * 0.6) cut = cut.slice(0, sp);
    // (a sentence that is too long ends where one could end: after a clause, else not on a word that waits for the next)
    const cl = Math.max(cut.lastIndexOf(", "), cut.lastIndexOf(". ")); if (cl > n * 0.5) cut = cut.slice(0, cl);
    for (let k = 0; k < 4 && cut.indexOf(" ") > 0 && /[ ](?:in|at|on|of|the|a|an|to|for|and|or|as|by|with|from|is|are|was|has|his|her|their|its|than|that|who|over|into|after|before|governor|minister|head|president|mayor)$/i.test(cut); k++) cut = cut.slice(0, cut.lastIndexOf(" "));
    return cut.replace(/[,:;.]$/, "");
  }
  function money(n) {
    n = Math.round(+n || 0);
    if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(1).replace(/\.0$/, "") + " million";
    return "$" + n.toLocaleString("en-US");
  }
  function titleCase(s) { return String(s || "").toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); }

  // ---------------------------------------------------------------- world reads
  function hour() { try { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; } catch (e) { return 12; } }
  function day() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  function player() { return CBZ.player || null; }
  function polity(id) {
    if (!id || !CBZ.polity || !CBZ.polity.get) return null;
    try { return CBZ.polity.get(id) || null; } catch (e) { return null; }
  }
  function polName(id) {
    if (!id || id === "player" || /^you$/i.test(String(id))) return null;
    if (typeof id === "object") return id.name || polName(id.id);
    const r = polity(id);
    if (r && r.name) return r.name;
    return /^[a-z]+$/.test(id) ? titleCase(id) : String(id);
  }
  function identity(sid) {
    const O = CBZ.officials;
    if (!sid || !O || !O.identityOf) return null;
    try { const i = O.identityOf(sid); return i && i.name && i.name !== "Someone" ? i : null; } catch (e) { return null; }
  }
  function officeRec(sid) {
    const O = CBZ.officials;
    if (!sid || !O || !O.officeOf) return null;
    try { const o = O.officeOf(sid); return o && o.rec ? o.rec : null; } catch (e) { return null; }
  }
  // the mayor's city and the president's country, by the real ledger
  function homeCity() {
    const st = g.officials || {};
    const rec = officeRec(st.mayorSid) || polity("libertyville");
    const who = identity(st.mayorSid);
    return { id: rec ? rec.id : null, name: rec && rec.name ? rec.name : "the city", rec: rec, mayor: who ? who.name : null };
  }
  function nation() {
    const st = g.officials || {};
    const rec = officeRec(st.presidentSid) || polity("republic");
    const who = identity(st.presidentSid);
    return { id: rec ? rec.id : null, name: rec && rec.name ? rec.name : null, rec: rec, president: who ? who.name : null };
  }
  function districtAt(x, z) {
    if (x == null || z == null || !isFinite(x) || !isFinite(z)) return null;
    if (CBZ.aerial) return CBZ.aerial.name(x, z);              // (Frontier's towns as well as the city's districts)
    if (!CBZ.cityZoneAt) return null;
    try { const zn = CBZ.cityZoneAt(x, z); return zn && zn.name ? titleCase(zn.name) : null; } catch (e) { return null; }
  }
  function here() {
    const P = player();
    return P && P.pos ? districtAt(P.pos.x, P.pos.z) : null;
  }
  function placeOf(d) {
    d = d || {};
    const s = d.place && d.place.name ? d.place.name : (typeof d.place === "string" ? d.place : null)
      || d.where || d.at || d.district || d.city || d.target && typeof d.target === "string" && polName(d.target) || null;
    if (s) return clean(s);
    const p = d.pos || d.p || null;
    const x = d.x != null ? d.x : (p ? p.x : null), z = d.z != null ? d.z : (p ? p.z : null);
    return districtAt(x, z);
  }
  function inLoc(d, fallback) { const p = placeOf(d); return p ? " in " + p : (fallback || ""); }
  function gangName(id) {
    const L = CBZ.cityGangs || [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i].name || null;
    return null;
  }
  function the(name) { return /^(the |los |la |el )/i.test(name) ? name : "the " + name; }
  function presStatus() {
    const p = CBZ.presidency;
    if (!p || typeof p.status !== "function") return null;
    try { return p.status() || null; } catch (e) { return null; }
  }

  /* ========================================================================
     1. THE STORIES
     ======================================================================== */
  const N = {
    stories: [], cur: null, curAt: -1e9, breakingUntil: 0, keys: Object.create(null),
    amb: [], ambAt: -1e9, ambI: 0, rot: 0, lastPhone: -1e9,
    pushed: 0, events: 0,
  };
  function seenKey(key, secs) {
    if (!key) return false;
    const t = N.keys[key];
    return t != null && CLOCK - t < secs;
  }
  const HEAR = [];                          // whoever wants to know at once (city/holler.js)
  let FROM = null;                          // {x, z} of the event that is being told just now
  function point(d) {
    const p = d && (d.at && typeof d.at === "object" ? d.at : d.pos || d.p || (d.x != null ? d : null));
    return p && isFinite(p.x) && isFinite(p.z) ? { x: +p.x, z: +p.z } : null;
  }
  // where a story is: told so, or the town its words name, or nowhere
  function whereOf(opts, h) {
    const p = point(opts) || FROM; if (p) return p;
    const A = CBZ.aerial, q = A && A.within ? A.within((opts.place || "") + " " + h + " " + (opts.sub || "")) : null;
    return q ? { x: q.x, z: q.z, about: true } : null;             // (the town as a whole, not a spot in it)
  }
  function push(headline, opts) {
    opts = opts || {};
    const h = short(headline, 76).replace(/([^.])\.$/, "$1");
    if (!h || h.length < 4) return false;
    if (opts.key && seenKey(opts.key, opts.hold != null ? opts.hold : 60)) return false;
    const up = h.toUpperCase();
    for (let i = N.stories.length - 1; i >= 0 && i >= N.stories.length - 8; i--) {
      if (N.stories[i].h.toUpperCase() === up && CLOCK - N.stories[i].t < 45) return false;
    }
    if (opts.key) N.keys[opts.key] = CLOCK;
    const s = {
      h: h, sub: short(opts.sub || "", 80), cat: clean(opts.cat || "").toUpperCase().slice(0, 12),
      kind: opts.kind === "breaking" ? "breaking" : "story", look: opts.look || null, t: CLOCK, day: day(), tag: opts.tag || null,
      place: opts.place ? short(opts.place, 22) : null, hour: hour(),
      at: whereOf(opts, h), who: opts.who || null, photo: opts.photo || null, flag: opts.flag || null,
    };
    // the same running story with a new number: the old word on it goes
    if (s.tag) for (let i = N.stories.length - 1; i >= 0; i--) if (N.stories[i].tag === s.tag) N.stories.splice(i, 1);
    N.stories.push(s);
    if (N.stories.length > 16) N.stories.shift();
    N.pushed++;
    for (const f of HEAR) { try { f(s); } catch (e) {} }
    if (s.kind === "breaking") {
      N.cur = s; N.curAt = CLOCK; N.breakingUntil = CLOCK + BREAK_HOLD;
      if (opts.phone && CLOCK - N.lastPhone > 60 && CBZ.phoneNotify) {
        N.lastPhone = CLOCK;
        try { CBZ.phoneNotify({ app: "news", from: "News One", text: h, priority: 1, tv: false }); } catch (e) {}
      }
    } else if (CLOCK >= N.breakingUntil) { N.cur = s; N.curAt = CLOCK; }
    return true;
  }

  // the rotation: what happened recently, with the state of the world
  // between stories (and alone, when nothing has happened)
  function rotate() {
    if (CLOCK < N.breakingUntil) return;
    if (N.cur && CLOCK - N.curAt < HOLD) return;
    const recent = [];
    for (let i = N.stories.length - 1; i >= 0 && recent.length < 6; i--) {
      if (CLOCK - N.stories[i].t < RECENT) recent.push(N.stories[i]);
    }
    N.rot++;
    let next = null;
    if (recent.length && (N.rot % 3) !== 0) {
      const i = N.cur ? recent.indexOf(N.cur) : -1;
      next = recent[(i + 1) % recent.length];
      if (next.kind === "breaking") next = Object.assign({}, next, { kind: "story" });
    } else {
      const A = ambientList();
      if (A.length) { N.ambI = (N.ambI + 1) % A.length; next = A[N.ambI]; }
      else if (recent.length) next = recent[0];
    }
    N.cur = next || fallback();
    N.curAt = CLOCK;
  }
  function fallback() {
    const hr = hour(), hh = Math.floor(hr);
    const part = hh < 5 ? "Overnight" : hh < 12 ? "Morning" : hh < 17 ? "Afternoon" : hh < 21 ? "Evening" : "Late";
    return { h: part + " news", sub: "", cat: "", kind: "story", ambient: true };
  }

  /* ---- the world as it is: never invented ------------------------------- */
  function ambientList() {
    if (CLOCK - N.ambAt < 20 && N.amb.length) return N.amb;
    N.ambAt = CLOCK;
    const out = [];
    const C = homeCity(), Na = nation();
    const hr = hour();
    const when = hr < 5 || hr >= 21 ? "tonight" : hr < 12 ? "this morning" : hr < 17 ? "this afternoon" : "this evening";
    const add = function (h, sub, cat, look) { if (h) out.push({ h: short(h, 64), sub: short(sub || "", 80), cat: cat, kind: "story", look: look || cat, ambient: true }); };

    // the weather overhead
    const Wt = CBZ.weather;
    if (Wt) {
      let h, sub = "";
      const rain = !!Wt.raining, snow = (Wt.snow || 0) > 0.4, over = Wt.overcast || 0, inten = Wt.intensity || 0;
      if (rain && snow) h = "Snow over " + C.name + " " + when;
      else if (rain && inten > 0.6) h = "Heavy rain over " + C.name + " " + when;
      else if (rain) h = "Rain over " + C.name + " " + when;
      else if (over > 0.6) h = "Grey skies over " + C.name + " " + when;
      else h = "Clear skies over " + C.name + " " + when;
      if ((Wt.wind || 0) > 0.6) sub = "Strong wind across the city";
      else if ((Wt.groundWater || 0) > 0.4) sub = "Standing water on the roads";
      else if ((Wt.snowCover || 0) > 0.4) sub = "Snow lying on the streets";
      add(h, sub, "WEATHER", "weather");
    }
    // the people in charge, by name, with the number they are judged on
    if (C.mayor) {
      const ap = C.rec && isFinite(C.rec.approval) ? Math.round(C.rec.approval) : null;
      add(ap != null ? "Mayor " + C.mayor + " at " + ap + "% approval" : C.mayor + " is Mayor of " + C.name, C.name + " City Hall", "CITY HALL", "politics");
    } else if (C.rec && C.rec.vacuum != null) add(C.name + " has no mayor", "The office is vacant", "CITY HALL", "politics");
    const ps = presStatus();
    if (ps && ps.seat) {
      add("President's approval at " + Math.round(ps.approval || 0) + "%", "Treasury at " + money(ps.treasury), "NATION", "poll");
    } else if (Na.president) {
      const ap = Na.rec && isFinite(Na.rec.approval) ? Math.round(Na.rec.approval) : null;
      add(ap != null ? "President " + Na.president + " at " + ap + "%" : Na.president + " leads " + (Na.name || "the country"), Na.name || "", "NATION", "politics");
    }
    // crime this week, from approval.js's own murder ring
    const AS = CBZ.approvalState;
    if (AS && AS.murders7d && C.id) {
      let m = 0; try { m = AS.murders7d(C.id) | 0; } catch (e) { m = 0; }
      if (m > 0) add(m === 1 ? "One murder in " + C.name + " this week" : m + " murders in " + C.name + " this week", "", "CRIME", "police");
    }
    // the streets: who holds the most districts, and who is fighting whom
    if (CBZ.cityTakeoverLeader) {
      let L = null; try { L = CBZ.cityTakeoverLeader(); } catch (e) { L = null; }
      if (L && L.name && L.zones > 0) add(cap(the(L.name)) + " hold " + L.zones + " of " + L.total + " districts", "", "STREETS", "turf");
    }
    const gw = gangWars();
    if (gw.length) add(cap(the(gw[0][0])) + " at war with " + the(gw[0][1]), gw.length > 1 ? (gw.length - 1) + " more gang wars running" : "", "STREETS", "turf");
    // wars between countries
    const wars = liveWars();
    for (let i = 0; i < wars.length && i < 2; i++) {
      const w = wars[i];
      const d = Math.max(1, day() - (w.startedDay | 0) + 1);
      add(polName(w.sides[0]) + " and " + polName(w.sides[1]) + " at war", "Day " + d + " of the fighting", "WAR", "war");
    }
    // the market
    const iq = indexQuote();
    if (iq) add("LBX index at " + iq.value.toFixed(1), iq.trend === "up" ? "Stocks rising" : iq.trend === "down" ? "Stocks falling" : "Stocks flat", "MARKETS", "market");
    // the roads round you
    const tr = traffic();
    if (tr) add(tr, "", "TRAFFIC", "traffic");
    if ((g.wanted | 0) > 0) { const d = here(); add("Police search " + (d || C.name) + " for a suspect", "", "CRIME", "police"); }
    N.amb = out;
    if (N.ambI >= out.length) N.ambI = 0;
    return out;
  }
  function gangWars() {
    const L = CBZ.cityGangs || [], out = [], seen = {};
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (!a || !a.warWith || a.absorbed) continue;
      const k = a.id < a.warWith ? a.id + "|" + a.warWith : a.warWith + "|" + a.id;
      if (seen[k]) continue;
      seen[k] = 1;
      const bn = gangName(a.warWith);
      if (a.name && bn) out.push([a.name, bn, k]);
    }
    return out;
  }
  function liveWars() {
    const PW = CBZ.polwar;
    if (!PW || !PW.allWars) return [];
    try { return PW.allWars() || []; } catch (e) { return []; }
  }
  function indexQuote() {
    const S = CBZ.stocks;
    if (!S || !S.indexQuote) return null;
    try { const q = S.indexQuote(); return q && isFinite(q.value) ? q : null; } catch (e) { return null; }
  }
  function traffic() {
    const P = player(), cars = CBZ.cityCars;
    if (!P || !P.pos || !cars || !cars.length || g.mode !== "city") return null;
    let moving = 0, all = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || !c.group) continue;
      const p = c.group.position;
      if (Math.abs(p.x - P.pos.x) > 160 || Math.abs(p.z - P.pos.z) > 160) continue;
      all++;
      if (Math.abs(c.v || 0) > 2) moving++;
    }
    if (!all) return null;
    const d = here() || homeCity().name;
    if (moving >= 24) return "Heavy traffic in " + d;
    if (moving >= 8) return "Traffic moving in " + d;
    if (all - moving > moving * 2 && all > 10) return "Traffic at a standstill in " + d;
    return "Quiet roads in " + d;
  }

  /* ========================================================================
     2. NAMED EVENTS. A type is read by what it says, so a new system only
        has to name the thing it did.
     ======================================================================== */
  const IGNORE = /^(bullet-impact|bet|casino|transport|transport-delay|activity-payout|race-finish|hitman-contract|fight-result|motorcade|attack-armed)$/;
  const AGG = Object.create(null);         // per-kind counters for noisy events
  function aggregate(kind, d, secs, make) {
    let a = AGG[kind];
    if (!a || CLOCK - a.t0 > secs) {
      a = AGG[kind] = { t0: CLOCK, n: 0, place: null, reported: false };
    }
    a.n++;
    const p = placeOf(d), q = point(d) || FROM;
    if (p) a.place = p;
    if (q) a.at = q;
    if (!a.reported) { a.reported = true; make(a, true); return; }
    // the count grew: the same story, updated, at most every 8 s
    if (a.n === 3 || a.n === 6 || a.n === 12) make(a, false);
  }
  function sidesOf(d) {
    let a = d.a || d.attacker || d.aggressor || d.from || d.side || null;
    let b = d.b || d.defender || d.target || d.enemy || d.to || d.vs || d.against || null;
    if ((!a || !b) && Array.isArray(d.sides) && d.sides.length >= 2) { a = d.sides[0]; b = d.sides[1]; }
    return { a: a, b: b, an: a ? polName(a) || gangName(a) : null, bn: b ? polName(b) || gangName(b) : null };
  }
  function event(type, data) {
    const was = FROM;
    FROM = point(data) || was;
    try { return told(type, data); } finally { FROM = was; }
  }
  function told(type, data) {
    const t = String(type || "").toLowerCase().replace(/[_\s:]+/g, "-");
    const d = data || {};
    if (!t || IGNORE.test(t)) return false;
    N.events++;
    const loc = inLoc(d);
    // ---- THE ACT RECORD (city/politics.js): one rich event per political
    // act, phrased here off its fields (verb, title, name, agent, place, count)
    if (t === "act") return actStory(d);
    // ---- the war room's own words (city/warroom.js): purchases, deliveries,
    // bunkers and a leader's death carry an exact `text`. Read BEFORE the
    // nuke rule, or "warhead-bought" would air as a nuclear blast.
    if (/-bought$|-delivered$|^sanctions$|^bunker-built$|^bunker-strike(-ordered)?$|^leader-killed$/.test(t) && d.text) {
      const big = /^leader-killed$|^warhead-bought$|^bunker-strike$/.test(t) && (t !== "bunker-strike" || d.verdict === "breach");
      return push(clean(d.text), {
        kind: big ? "breaking" : "story", cat: /bunker|leader/.test(t) ? "WAR" : "DEFENSE", look: /leader|bunker-strike$/.test(t) ? "strike" : "politics",
        key: "wr:" + t + ":" + d.text, hold: big ? 300 : 120,
      });
    }
    // an ordered strike is news when it LANDS ("airstrike"), not twice
    if (/^airstrike-ordered$/.test(t)) return false;
    // ---- the biggest things first
    if (/nuke|nuclear|warhead/.test(t) || d.ordnance === "nuke" || d.nuke) {
      const s = sidesOf(d);
      const h = s.an && s.bn ? s.an + " fires a nuclear weapon at " + s.bn : "Nuclear blast" + (loc || " over " + homeCity().name);
      return push(h, { kind: "breaking", cat: "WAR", look: "nuke", key: "nuke:" + (placeOf(d) || ""), hold: 120, sub: "Radiation warning for the area", phone: false });
    }
    if (/cease-?fire|armistice|peace|war-?end|surrender/.test(t)) {
      const s = sidesOf(d);
      if (d.winner || d.loser) return push(polName(d.winner) + " wins the war with " + polName(d.loser), { kind: "breaking", cat: "WAR", look: "war", key: "warend:" + (d.id || d.winner + d.loser), hold: 600 });
      return push(s.an && s.bn ? s.an + " and " + s.bn + " stop fighting" : "Ceasefire declared", { kind: "breaking", cat: "WAR", look: "war", key: "peace:" + (s.an || "") + (s.bn || ""), hold: 300 });
    }
    if (/air-?strike|air-?raid|bomb|missile|sortie/.test(t) || d.airstrike) {
      return aggregate("airstrike", d, 40, function (a, first) {
        const where = a.place ? " on " + a.place : "";
        const h = first ? (/missile/.test(t) ? "Missile strike" + where : "Airstrike" + where) : a.n + " airstrikes" + where;
        const s = sidesOf(d);
        push(h, { kind: first ? "breaking" : "story", cat: "WAR", look: "strike", sub: s.an ? "Ordered by " + s.an : "", key: "air:" + a.t0 + ":" + a.n, hold: 5 });
      });
    }
    // THE FRONT (city/frontline.js): a day's ground battle, in its own words
    if (/^battle-/.test(t) && d.text) {
      const ended = /ended/.test(t);
      return push(clean(d.text), { kind: ended ? "breaking" : "story", cat: "WAR", look: ended ? "war" : "strike",
        key: "battle:" + (d.warId || "") + ":" + (d.day != null ? d.day : "") + ":" + (ended ? "e" : "s"), hold: ended ? 240 : 60 });
    }
    if (/declare|war/.test(t)) {
      const s = sidesOf(d);
      if (s.an && s.bn) return push(s.an + " declares war on " + s.bn, { kind: "breaking", cat: "WAR", look: "war", key: "war:" + [s.an, s.bn].sort().join("|"), hold: 900 });
      if (d.label || d.headline) return push(d.headline || d.label, { kind: "story", cat: "WAR", look: "war" });
      return push("Fighting" + (loc || " in " + homeCity().name), { cat: "WAR", look: "strike", key: "fight:" + loc, hold: 60 });
    }
    if (/tsunami/.test(t)) {
      const pk = +d.peak;
      return push("Tsunami hits the coast", { kind: "breaking", cat: "DISASTER", look: "tsunami", sub: pk > 0 ? "Waves up to " + Math.max(1, Math.round(pk)) + " metres" : "Move to high ground", key: "tsunami", hold: 120 });
    }
    if (/quake/.test(t)) {
      return push("Earthquake shakes " + (placeOf(d) || homeCity().name), { kind: "breaking", cat: "DISASTER", look: "quake", sub: d.magnitude > 0 ? "Magnitude " + (+d.magnitude).toFixed(1) : "", key: "quake", hold: 90 });
    }
    if (/volcan|erupt/.test(t)) return push("Volcano erupts", { kind: "breaking", cat: "DISASTER", look: "fire", sub: placeOf(d) || "", key: "volcano", hold: 120 });
    if (/tornado/.test(t)) return push("Tornado touches down" + loc, { kind: "breaking", cat: "DISASTER", look: "weather", key: "tornado", hold: 90 });
    if (/wildfire|fire/.test(t)) return push("Fire" + (loc || " in " + homeCity().name), { cat: "DISASTER", look: "fire", key: "fire:" + loc, hold: 60 });
    if (/collapse/.test(t) || d.collapse) {
      return aggregate("collapse", d, 60, function (a, first) {
        const where = a.place ? " in " + a.place : "";
        push(first ? "Building collapses" + where : a.n + " buildings down" + where, { kind: "breaking", cat: "DISASTER", look: "collapse", sub: d.storeys ? d.storeys + " storeys came down" : "", key: "col:" + a.t0 + ":" + a.n, hold: 5 });
      });
    }
    if (/explosion|blast/.test(t)) {
      return aggregate("explosion", d, 45, function (a, first) {
        const where = a.place ? " in " + a.place : "";
        push(first ? "Explosion" + where : a.n + " explosions" + where, { cat: "CITY", look: "fire", key: "exp:" + a.t0 + ":" + a.n, hold: 5 });
      });
    }
    if (/disaster/.test(t)) {
      const lb = clean(d.label || "");
      if (/air raid|bomb|strike/i.test(lb)) return event("airstrike", d);
      if (lb && lb.length < 40 && !/deploy|logged|response/i.test(lb)) return push(lb + loc, { cat: "DISASTER", look: "fire" });
      return false;
    }
    // ---- people
    if (/assassinat/.test(t)) {
      const lb = clean(d.label || "");
      if (lb && /assassinated|dead/i.test(lb)) return push(lb, { kind: "breaking", cat: "NATION", look: "politics", key: "dead:" + lb.toLowerCase(), hold: 300 });
      if (lb && lb !== "Contract completed") return push(lb + " is dead", { kind: "breaking", cat: "NATION", look: "politics", key: "dead:" + lb.toLowerCase(), hold: 300 });
      return push("Assassination" + (loc || " in " + homeCity().name), { kind: "breaking", cat: "CRIME", look: "police", key: "assn", hold: 60 });
    }
    if (/hitman-complete|contract-kill/.test(t)) return push("Police suspect a contract killing" + loc, { cat: "CRIME", look: "police", key: "hit", hold: 120 });
    if (/heist/.test(t)) {
      const NAMES = { store: "Corner store held up", liquor: "Pawn shop smash and grab", jewelry: "Jewelry store robbed", armored: "Armored truck cracked open", bank: "Bank robbed" };
      const h = NAMES[d.tier] || "Armed robbery";
      return push(h + loc, { kind: d.tier === "bank" || d.tier === "armored" ? "breaking" : "story", cat: "CRIME", look: "police", sub: d.take > 0 ? "Thieves escape with " + money(d.take) : "", key: "heist:" + d.tier, hold: 60 });
    }
    if (/jail-escape|escape|breakout/.test(t)) return push("Inmate breaks out of jail", { kind: "breaking", cat: "CRIME", look: "police", sub: "Police are searching the area", key: "escape", hold: 120 });
    if (/^arrest$/.test(t)) SEEN.arrestAt = CLOCK;
    if (/^arrest$/.test(t) && !d.title) return push("Suspect arrested" + (here() ? " in " + here() : ""), { cat: "CRIME", look: "police", key: "arrest", hold: 60 });
    if (/crime-reported|^crime$/.test(t)) {
      const lb = clean(d.crime || d.label || "");
      if (!lb || /trespass|loiter|jaywalk|noise|speeding/i.test(lb)) return false;
      return aggregate("crime:" + lb.toLowerCase(), d, 90, function (a, first) {
        if (!first) return;
        push(cap(lb.toLowerCase()) + " reported" + (a.place ? " in " + a.place : ""), { cat: "CRIME", look: "police", key: "crime:" + lb + a.t0, hold: 5 });
      });
    }
    if (/terror-threat/.test(t)) return push("Terror alert raised in " + homeCity().name, { cat: "SECURITY", look: "police", key: "terror", hold: 180 });
    if (/counterterror/.test(t)) return push("Police move on a terror cell", { cat: "SECURITY", look: "police", key: "ct", hold: 120 });
    if (/emergency/.test(t)) return push("State of emergency declared", { kind: "breaking", cat: "NATION", look: "politics", key: "emerg", hold: 300 });
    if (/^story$/.test(t) && d.label && /took the city/i.test(d.label)) return push("One crew now runs " + homeCity().name, { kind: "breaking", cat: "STREETS", look: "turf", key: "takeover", hold: 600 });
    if (/race-title/.test(t)) return push(clean(d.title || "Racing title") + " decided", { cat: "SPORT", look: "sport", key: "race:" + d.title, hold: 300 });
    if (/crash/.test(t)) {
      if (!(d.damage >= 6)) return false;
      return push("Serious crash" + loc, { cat: "TRAFFIC", look: "traffic", key: "crash", hold: 90 });
    }
    // ---- anything else that carries its own words
    const own = d.headline || d.title || d.label || null;
    if (own && typeof own === "string" && own.length > 6 && !/logged|contract|accepted|completed|\+\$/i.test(own)) {
      return push(own, { kind: d.breaking ? "breaking" : "story", cat: d.cat || "", key: "ev:" + t + ":" + own, hold: 60 });
    }
    return false;
  }

  /* THE ACT RECORD -> a headline. politics.js sends what happened, not
     words: the verb, who it was done to (title, name, ideology, institution,
     gang, party), who did it, where, how many times this week. */
  function ordinalWord(n) { return ["", "First", "Second", "Third", "Fourth", "Fifth"][n] || null; }
  function actStory(d) {
    if (!d || d.news === false) return false;
    const T = d.target || {};
    const opts = function (look, cat) { return { kind: d.breaking ? "breaking" : "story", cat: d.cat || cat || "POLITICS", look: look || "politics", key: "act:" + (d.verb || "") + ":" + (T.name || d.headline || "") + ":" + (d.count || 1) + ":" + (d.day || ""), hold: 120 }; };
    if (d.headline) return push(d.headline, Object.assign(opts(/leak|investig|exposed/.test(d.verb || "") ? "politics" : /riot|militia|walkout|defy/.test(d.verb || "") ? "police" : "politics", d.cat), { sub: d.sub || "" }));
    const who = [T.title, T.name].filter(Boolean).join(" ").trim();
    const adj = T.adj && !T.mainstream ? T.adj + " " : "";
    const at = d.place ? " in " + d.place : "";
    const plural = T.plural || T.name || "";
    const byWhom = d.agent === "the President" ? "The President did it himself"
      : d.agent === "on the President's order" ? "On the President's order"
      : d.agent && d.by !== "unknown" && d.by !== "congress" ? "By " + d.agent + ", on the President's order" : "";
    let h = null, sub = "", look = "politics", cat = "POLITICS";
    const small = !T.title && (T.notable == null || T.notable < 0.3);
    switch (d.verb) {
      case "kill":
        look = "police"; cat = small ? "CRIME" : "NATION";
        if (small && (d.count || 1) > 1) h = (ordinalWord(d.count) ? ordinalWord(d.count) + " killing" : d.count + " killings") + (at || " in the city") + " this week";
        else h = (who || cap(T.noun || "man")) + " killed" + (small ? at : "");
        sub = byWhom ? byWhom + (small ? "" : at) : (at ? "Killed" + at : "");
        break;
      case "arrest": case "detain":
        look = "police"; cat = small ? "CRIME" : "POLITICS";
        h = (who || cap(T.noun || "man")) + (d.verb === "arrest" ? " arrested" : " detained") + (small ? at : "");
        sub = byWhom; break;
      case "fire": h = (who || T.name || "Official") + (d.how === "resigns" ? " resigns" : " fired"); break;
      case "appoint": h = "President appoints " + adj + (T.name || "a newcomer") + (T.title ? " as " + T.title : ""); break;
      case "pardon": h = "President pardons " + (T.title ? T.title.toLowerCase() + " " : "") + (T.name || "a prisoner"); cat = "JUSTICE"; break;
      case "ban": h = "President bans the " + plural; break;
      case "deploy": h = "Army deployed against the " + plural; look = "war"; cat = "NATION"; break;
      case "raisepay": h = T.instName || T.kind === "institution" ? cap(T.instName || T.name) + " gets a pay rise" : T.kind === "person" ? (who || "Official") + " gets a raise" : "President sends money to " + (T.name || "allies"); break;
      case "cutpay": h = T.instName || T.kind === "institution" ? cap(T.instName || T.name) + " pay cut" : T.kind === "person" ? (who || "Official") + " has pay cut" : "President cuts off " + (T.name || "allies"); break;
      case "praise": h = "President praises " + (who || plural); break;
      case "insult": h = "President attacks " + (who || plural); break;
      case "threaten": h = "President threatens " + (who || plural); break;
      case "sign": h = "President signs the " + (T.name || "bill"); break;
      case "veto": h = "President vetoes the " + (T.name || "bill"); break;
      case "override": h = "Congress overrides the veto on the " + (T.name || "bill"); sub = d.yes != null ? d.yes + " to " + d.no : ""; break;
      default:
        if (!who || !d.past) return false;
        h = who + " " + d.past;
    }
    if (!h || /undefined|null/.test(h)) return false;
    return push(h, Object.assign(opts(look, cat), { sub: sub }));
  }

  /* phone news (the City Desk) -> a headline: the first sentence, the rest
     as the strap under it */
  function wire(text, from) {
    const s = clean(text);
    if (!s || s.length < 8) return false;
    if (/ was reported dead\. Cause:/i.test(s)) return false;     // the kill feed: counted by the death ledger instead
    const m = s.match(/^(.+?[.!?])\s+(.+)$/);
    let h = m ? m[1] : s, sub = m ? m[2] : "";
    h = h.replace(/[.]$/, "");
    if (h.length > 44 && h.indexOf(":") > 8) { sub = h.slice(h.indexOf(":") + 1).trim(); h = h.slice(0, h.indexOf(":")); }
    if (h.length > 54 && h.indexOf(",") > 8) { sub = h.slice(h.indexOf(",") + 1).trim(); h = h.slice(0, h.indexOf(",")); }
    const lc = s.toLowerCase();
    const look = /war|strike|bomb|army|troops|soldier/.test(lc) ? "war" : /police|arrest|raid|murder|shot|robbed|cell/.test(lc) ? "police"
      : /falls to|district|turf|crew|gang/.test(lc) ? "turf" : /president|mayor|election|vote|senate|court/.test(lc) ? "politics" : null;
    return push(h, { sub: sub, cat: look === "war" ? "WAR" : look === "police" ? "CRIME" : look === "turf" ? "STREETS" : look === "politics" ? "POLITICS" : "", look: look });
  }

  /* ========================================================================
     3. POLLED STATE: the things that change without anybody announcing it
     ======================================================================== */
  const SEEN = { wars: Object.create(null), gangWars: Object.create(null), wanted: 0, wantedPeak: 0, arrestAt: -1e9, deathT: 0, hooked: {} };
  function hook() {
    const H = SEEN.hooked;
    if (!H.city && typeof CBZ.onCityEvent === "function") {
      H.city = true;
      CBZ.onCityEvent(function (type, data) { try { event(type, data); } catch (e) {} });
    }
    if (!H.officials && typeof CBZ.onOfficialDeath === "function") {
      H.officials = true;
      CBZ.onOfficialDeath(function (rec, sid) {
        const who = identity(sid);
        const O = CBZ.officials;
        let title = "Official";
        try { title = O && O.titleFor ? O.titleFor(rec) : title; } catch (e) {}
        if (!who) return;
        push(title + " " + who.name + " is dead", { kind: "breaking", cat: "NATION", look: "politics", sub: rec && rec.name ? rec.name + " in mourning" : "", key: "dead:" + who.name.toLowerCase(), hold: 300 });
      });
    }
    const p = CBZ.presidency;
    if (!H.pres && p && typeof p.on === "function") {
      H.pres = true;
      // president_office.js reports its own moments in its own words; the
      // rest of the bus (new orders: airstrikes, wars, nukes) is read here
      const OFFICE = /^(sworn|order|decision|attack|attack-armed|raid|impeach|campaign|reelected|defeated|arrest|speech|protest|security|assassinated|lockdown|succession|cabinet-death|appearance|motorcade)$/;
      try { p.on("*", function (payload, evt) { if (!OFFICE.test(String(evt || ""))) event(evt, payload); }); } catch (e) {}
    }
  }
  // (what is polled happened round the player: the chase, the bodies of this street)
  function poll() {
    hook();
    try { look(); } finally { FROM = null; }
  }
  function look() {
    const P = player();
    // ---- wars between countries
    const wars = liveWars();
    const PW = CBZ.polwar;
    let all = wars;
    if (PW && PW.allWars) { try { all = PW.allWars({ all: true }) || wars; } catch (e) {} }
    for (let i = 0; i < all.length; i++) {
      const w = all[i];
      if (!w || !w.id || !w.sides) continue;
      const st = SEEN.wars[w.id];
      if (!st) {
        SEEN.wars[w.id] = { ended: !!w.ended };
        // a war already over or already old when we first look is history, not news
        if (!w.ended && day() - (w.startedDay | 0) <= 1) {
          const a = polName(w.aggressor || w.sides[0]), b = polName(w.aggressor === w.sides[1] ? w.sides[0] : w.sides[1]);
          push(a + " declares war on " + b, { kind: "breaking", cat: "WAR", look: "war", key: "war:" + [a, b].sort().join("|"), hold: 900 });
        }
      } else if (!st.ended && w.ended) {
        st.ended = true;
        if (w.winner && w.loser) push(polName(w.winner) + " wins the war with " + polName(w.loser), { kind: "breaking", cat: "WAR", look: "war", key: "warend:" + w.id, hold: 900 });
        else push("The war between " + polName(w.sides[0]) + " and " + polName(w.sides[1]) + " is over", { kind: "breaking", cat: "WAR", look: "war", key: "warend:" + w.id, hold: 900 });
      }
    }
    // ---- gang wars
    const gw = gangWars(), now = Object.create(null);
    for (let i = 0; i < gw.length; i++) {
      now[gw[i][2]] = 1;
      if (!SEEN.gangWars[gw[i][2]] && SEEN.gangPolled) push(cap(the(gw[i][0])) + " go to war with " + the(gw[i][1]), { cat: "STREETS", look: "turf", key: "gw:" + gw[i][2], hold: 300 });
    }
    SEEN.gangWars = now; SEEN.gangPolled = true;
    // ---- the wanted level: a chase, a manhunt, a suspect who got away
    FROM = P && P.pos ? point(P.pos) : null;
    const wv = g.mode === "city" ? (g.wanted | 0) : 0;
    if (wv !== SEEN.wanted) {
      const d = here(), where = d ? " in " + d : "";
      if (wv > SEEN.wanted) {
        if (wv >= 5) push("Army joins the manhunt" + where, { kind: "breaking", cat: "CRIME", look: "police", key: "w5", hold: 120 });
        else if (wv >= 4) push("Manhunt" + where, { kind: "breaking", cat: "CRIME", look: "police", sub: "Police helicopters overhead", key: "w4", hold: 120 });
        else if (wv >= 2 && SEEN.wanted < 2) push("Police chase" + where, { cat: "CRIME", look: "police", key: "w2", hold: 90 });
        SEEN.wantedPeak = Math.max(SEEN.wantedPeak, wv);
      } else if (wv === 0) {
        if (SEEN.wantedPeak >= 2 && CLOCK - (SEEN.arrestAt || -1e9) > 8 && !(P && P.dead) && !g.dead) {
          push("Suspect gets away from police" + where, { cat: "CRIME", look: "police", key: "w0", hold: 120 });
        }
        SEEN.wantedPeak = 0;
      }
      SEEN.wanted = wv;
    }
    // ---- the death ledger: how many, and what of
    const D = CBZ.cityRecentDeaths;
    if (!SEEN.deathInit) {                     // history before we looked is not news
      SEEN.deathInit = true;
      SEEN.deathT = CBZ.now || 0;
      if (D) for (let i = 0; i < D.length; i++) if (D[i] && D[i].t > SEEN.deathT) SEEN.deathT = D[i].t;
    } else if (D && D.length) {
      const by = Object.create(null);
      let newest = SEEN.deathT;
      for (let i = 0; i < D.length; i++) {
        const e = D[i];
        if (!e || e.you || !(e.t > SEEN.deathT)) continue;
        if (e.t > newest) newest = e.t;
        if (e.mass) { massStory(e.mass); continue; }
        const c = e.cause || "unknown";
        // a few rigs dying in the same blast as a crowd are already in its count
        if (CLOCK - (MASS_AT[c] || -1e9) < 90) continue;
        (by[c] = by[c] || []).push(e);
      }
      for (const c in by) deathStory(c, by[c]);
      SEEN.deathT = newest;
    }
  }
  /* A MASS CASUALTY (entities/crowdstore.js): one event, its running count,
     its crowd and its place, by whom. Each new count replaces the last word
     on the same event (tag), so the bulletin says the latest number once.
       "Bombing at Liberty Square rally kills 412, 1,130 injured"
       "Police open fire on protesters at the Mansion: 57 dead"
       "Nuclear strike on Keshtown: 48,000 dead"                            */
  const MASS_AT = Object.create(null);
  function num(n) { n = Math.round(+n || 0); return n.toLocaleString ? n.toLocaleString("en-US") : String(n); }
  const CROWD_WORD = { rally: "rally", march: "march", protest: "protest", riot: "riot", stadium: "fight night", race: "race" };
  function massHeadline(M) {
    const dead = M.dead | 0, hurt = M.hurt | 0;
    const where = M.place || null;
    const crowdW = CROWD_WORD[M.crowd] || null;
    // "Liberty Square rally" / "the Mansion protest" / "a rally"
    const target = where && crowdW ? where + " " + crowdW : where ? where : crowdW ? "a " + crowdW : "a crowd";
    const tally = hurt > 0 ? (dead > 0 ? num(dead) + " dead, " + num(hurt) + " injured" : num(hurt) + " injured") : num(dead) + " dead";
    const kills = dead > 0 ? " kills " + num(dead) + (hurt > 0 ? ", " + num(hurt) + " injured" : "") : ", " + num(hurt) + " injured";
    const who = M.who || (M.crowd === "rally" ? "supporters" : "protesters");
    switch (M.family) {
      case "nuke":
        return "Nuclear strike on " + (M.city || where || homeCity().name) + ": " + num(dead) + " dead";
      case "blast":
        if (/air|missile|rocket/.test(M.cause || "")) return "Airstrike on " + target + kills;
        return "Bombing at " + target + kills;
      case "shooting":
        if (M.by === "police") return "Police open fire on " + who + (where ? " at " + where : "") + ": " + tally;
        if (M.by === "army") return (M.crowd === "rally" || M.crowd === "protest" || M.crowd === "march" || M.crowd === "riot" ? "Soldiers" : "Troops") + " open fire on " + who + (where ? " at " + where : "") + ": " + tally;
        if (M.byPlayer) return "Gunman opens fire on " + target + ": " + tally;
        return "Shooting at " + target + ": " + tally;
      case "car":
        return "Car ploughs into " + (where ? "crowd at " + where : "a crowd") + ": " + tally;
      case "stampede":
        return "Stampede at " + target + ": " + tally;
      default:
        return (where ? "Violence at " + where : "Violence in the streets") + ": " + tally;
    }
  }
  function massSub(M) {
    if (M.family === "nuke" && M.rings) {
      const r = M.rings, close = (r[0] | 0) + (r[1] | 0) + (r[2] | 0);
      return (M.hurt > 0 ? num(M.hurt) + " injured. " : "") + (close ? num(close) + " in the fireball's reach" : "Radiation warning for the area");
    }
    if (M.trampled > 0 && M.family !== "stampede") return num(M.trampled) + " hurt in the crush to get away";
    return M.byPlayer ? "Police are looking for the attacker" : "";
  }
  function massStory(M) {
    if (!M || !((M.dead | 0) + (M.hurt | 0) > 0)) return false;
    const cause = M.family === "nuke" ? "nuclear blast" : M.family === "blast" ? (/air|missile|rocket/.test(M.cause || "") ? "airstrike" : "explosion") : M.family === "shooting" ? "gunfire" : M.family === "car" ? "car crash" : M.family;
    MASS_AT[cause] = CLOCK; if (cause === "gunfire") MASS_AT.murder = MASS_AT.police = CLOCK; if (cause === "explosion") MASS_AT["terrorist attack"] = MASS_AT.airstrike = CLOCK;
    const big = M.dead >= 5 || M.hurt >= 20 || M.family === "nuke";
    return push(massHeadline(M), {
      kind: big ? "breaking" : "story", cat: M.family === "nuke" || M.family === "blast" ? "WAR" : M.family === "car" ? "CRIME" : "NATION",
      look: M.family === "nuke" ? "nuke" : M.family === "blast" ? "strike" : "police", sub: massSub(M),
      key: "mass:" + M.id + ":" + M.dead + ":" + M.hurt, hold: 5, tag: "mass:" + M.id, phone: M.dead >= 50,
    });
  }
  const DEATHS = Object.create(null);
  function deathStory(cause, list) {
    let a = DEATHS[cause];
    if (!a || CLOCK - a.t0 > 60) a = DEATHS[cause] = { t0: CLOCK, n: 0, byYou: 0, said: 0 };
    a.n += list.length;
    for (let i = 0; i < list.length; i++) if (list[i].by === "You") a.byYou++;
    if (a.n < 2 || a.n < a.said * 2) return;
    a.said = a.n;
    // where: the strike's own district when it is fresh, else round you
    const ag = AGG[cause === "airstrike" ? "airstrike" : cause === "explosion" ? "explosion" : ""];
    const d = (ag && CLOCK - ag.t0 < 90 && ag.place) || here(), where = d ? " in " + d : "";
    if (ag && CLOCK - ag.t0 < 90 && ag.at) FROM = ag.at;
    const n = a.n;
    let h;
    if (cause === "murder" || (cause === "gunfire" && a.byYou >= n / 2)) h = "Shooting spree" + where + ", " + n + " dead";
    else if (cause === "gunfire") h = "Gunfight" + where + " leaves " + n + " dead";
    else if (cause === "airstrike") h = "Airstrike" + where + " kills " + n;
    else if (cause === "nuclear blast") h = "Nuclear blast kills " + n;
    else if (cause === "explosion") h = "Blast" + where + " kills " + n;
    else if (cause === "terrorist attack") h = "Terror attack" + where + ", " + n + " dead";
    else if (cause === "plane crash") h = "Plane crash" + where + ", " + n + " dead";
    else if (cause === "beaten") h = n + " beaten to death" + where;
    else if (cause === "car crash") h = n + " killed on the roads" + where;
    else if (cause === "police") h = "Police kill " + n + where;
    else if (cause === "fire") h = n + " dead in a fire" + where;
    else h = n + " dead" + where;
    const war = /air|nuclear|terror/.test(cause);
    push(h, { kind: n >= 5 ? "breaking" : "story", cat: cause === "car crash" ? "TRAFFIC" : war ? (cause === "terrorist attack" ? "SECURITY" : "WAR") : "CRIME", look: /air|nuclear|explosion|terror|plane/.test(cause) ? "strike" : "police", key: "deaths:" + cause + ":" + a.t0 + ":" + n, hold: 5 });
  }

  /* ========================================================================
     4. THE CLOCK: what changed, looked at every two seconds. Which story is on
        is asked for by whoever shows one (city/television.js): a bulletin
        nobody watches does not turn.
     ======================================================================== */
  let pollAcc = 0;
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    pollAcc += dt;
    if (pollAcc >= POLL) { pollAcc = 0; try { poll(); } catch (e) {} }
  }
  if (typeof CBZ.onUpdate === "function") CBZ.onThird(48.5, tick);

  CBZ.news = {
    push: push, on: function (f) { if (typeof f === "function") HEAR.push(f); },
    event: event,
    massHeadline: massHeadline,     // the words for a crowdstore.js casualty event
    wire: wire,
    turn: function () { rotate(); return N.cur || fallback(); },          // the bulletin goes on when its time is over
    current: function () { return N.cur || fallback(); },
    breaking: function () { return !!(N.cur && N.cur.kind === "breaking" && CLOCK < N.breakingUntil); },
    age: function (s) { return s && s.t != null ? CLOCK - s.t : 0; },
    stories: function () { return N.stories.slice(); },
    ambient: function () { N.ambAt = -1e9; return ambientList().slice(); },
    around: ambientList,                                                  // (the same, no older than twenty seconds)
    // what the channels need to know of the world, read in one place
    world: { hour: hour, home: homeCity, nation: nation, president: presStatus, index: indexQuote, gangWars: gangWars, wars: liveWars, traffic: traffic, here: here, district: districtAt },
    text: { clean: clean, short: short, cap: cap, money: money, title: titleCase, num: num },
    audit: function () {
      return { stories: N.stories.length, current: N.cur ? N.cur.h : null, pushed: N.pushed, events: N.events, hooked: Object.assign({}, SEEN.hooked) };
    },
    _poll: poll, _tick: tick,
  };
})();
