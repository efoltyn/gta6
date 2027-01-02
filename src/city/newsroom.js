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
  // A single still from the rendered world. No second scene render and
  // no continuous recording. Off camera or behind a wall, use the map.
  function recordScene(s) {
    if (!THREE || !CBZ.renderer?.domElement || !CBZ.camera || typeof document === "undefined") return;
    const v = new THREE.Vector3(), at = s.at;
    let next = 0;
    CBZ.captureNewsFrame = function () {
      const age = CLOCK - s.t;
      if (g.mode !== "city" || age > 3 || age < 0 || !N.stories.includes(s)) { CBZ.captureNewsFrame = null; return; }
      if (age < next || age < (s.look === "nuke" ? 0.85 : 0.18)) return;
      next = age + 0.25;
      try {
        const cam = CBZ.camera, eye = cam.position, src = CBZ.renderer.domElement;
        if (!src.width || !src.height || CBZ.tv?.watching?.()) return;
        const range = Math.hypot(at.x - eye.x, at.z - eye.z);
        if (range > (s.look === "nuke" ? 1800 : 350)) return;
        const ground = CBZ.city?.arena?.groundHeightAt?.(at.x, at.z) || 0;
        const y = ground + (s.look === "nuke" ? Math.min(45, 3 + range * 0.10) : 2.2);
        v.set(at.x, y, at.z).project(cam);
        if (!(v.z > -1 && v.z < 1 && Math.abs(v.x) < 0.86 && Math.abs(v.y) < 0.75)) return;
        if (CBZ.wallBetween?.(eye.x, eye.z, at.x, at.z, Math.min(eye.y, y))) return;
        const c = document.createElement("canvas");
        c.width = CBZ.deviceClass === "phone" ? 384 : 640; c.height = c.width * 9 / 16;
        const w = Math.min(src.width, src.height * 16 / 9) * 0.85, h = w * 9 / 16;
        const x0 = Math.max(0, Math.min(src.width - w, (v.x + 1) * src.width / 2 - w * 0.5));
        const y0 = Math.max(0, Math.min(src.height - h, (1 - v.y) * src.height / 2 - h * 0.44));
        CBZ.renderer.showScreen?.();
        c.getContext("2d").drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height);
        s.photo = c; s.photoHour = hour();
      } catch (err) { /* map coverage remains available */ }
      CBZ.captureNewsFrame = null;
    };
  }
  // Dispatch and HUD notices use these labels. Keep them out of both the
  // ticker and the phone's notification history, including the star prefix.
  function statusLine(text) {
    return /^[\s★☆⭐*]*(?:wanted(?: level)?|crime reported|public crisis|misconduct)(?:$|[ ,:!+*★0-9-])/i.test(text) ||
      /^(?:bounty|alert|scandal|manhunt)(?:[ ,:!+*★0-9-]*)$/i.test(text);
  }
  function push(headline, opts) {
    opts = opts || {};
    // Keep the actual copy for the scrolling phone. TV has a fixed strap.
    const full = clean(headline).replace(/([^.])\.$/, "$1");
    if (statusLine(full)) return false;
    const h = short(full, 76);
    if (!h || h.length < 4) return false;
    if (opts.key && seenKey(opts.key, opts.hold != null ? opts.hold : 60)) return false;
    const up = h.toUpperCase();
    for (let i = N.stories.length - 1; i >= 0 && i >= N.stories.length - 8; i--) {
      // Distinct sorties can have the same countries in the headline.
      // Their impact sites and photos must remain independent.
      if (opts.tag && (opts.tag === N.stories[i].tag || /^sortie:/.test(opts.tag))) continue;
      if (N.stories[i].h.toUpperCase() === up && CLOCK - N.stories[i].t < 45) return false;
    }
    if (opts.key) N.keys[opts.key] = CLOCK;
    const s = {
      h: h, full, detail: clean(opts.sub), casualties:!!opts.casualties, dead: opts.dead | 0, inc: opts.inc || null, sub: short(opts.sub || "", 80), cat: clean(opts.cat || "").toUpperCase().slice(0, 12),
      kind: opts.kind === "breaking" ? "breaking" : "story", look: opts.look || null, t: CLOCK, day: day(), tag: opts.tag || null,
      place: opts.place ? short(opts.place, 56) : null, hour: hour(), say: opts.say ? clean(opts.say) : null, here: opts.here ? clean(opts.here) : null, rank: opts.rank != null ? opts.rank | 0 : (opts.kind === "breaking" ? 1 : 0),
      at: whereOf(opts, h), who: opts.who || null, photo: opts.photo || null, flag: opts.flag || null,
    };
    // the same running story with a new number: the old word on it goes
    let replacedCur = false;
    if (s.tag) for (let i = N.stories.length - 1; i >= 0; i--) if (N.stories[i].tag === s.tag) { if (N.stories[i] === N.cur) replacedCur = true; N.stories.splice(i, 1); }
    N.stories.push(s);
    const held = !replacedCur && CLOCK < N.breakingUntil && N.cur?.kind === "breaking" && N.cur.rank > s.rank;
    if (!held && s.kind === "breaking" && !s.photo && s.at && !s.at.about && /^(nuke|strike|fire|collapse|tsunami)$/.test(s.look)) recordScene(s);
    // A chain of secondary incidents must not evict the active bulletin
    // before its on-scene picture is taken.
    // (the oldest small one goes first: a hundred dead are not pushed out of the paper by sixteen stolen cars)
    if (N.stories.length > 16) { const out = function (q) { return q !== s && !(q === N.cur && CLOCK < N.breakingUntil); }, i = N.stories.findIndex(function (q) { return out(q) && (q.rank < 1 || CLOCK - q.t > 1200); }); N.stories.splice(i >= 0 ? i : N.stories.findIndex(out), 1); }
    N.pushed++;
    for (const f of HEAR) { try { f(s); } catch (e) {} }
    if (s.kind === "breaking") {
      // a small thing does not push a big one off the screen: it waits in the rotation
      if (!held) { N.cur = s; N.curAt = CLOCK; N.breakingUntil = CLOCK + BREAK_HOLD; }
      if (opts.phone && CLOCK - N.lastPhone > 60 && CBZ.phoneNotify) {
        N.lastPhone = CLOCK;
        try { CBZ.phoneNotify({ app: "news", from: "News One", text: h, priority: 1, tv: false }); } catch (e) {}
      }
    } else if (CLOCK >= N.breakingUntil || replacedCur) { N.cur = s; N.curAt = CLOCK; }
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
  function reportStrike(d, nuclear) {
    const sides = sidesOf(d);
    const a = sides.a?.id || sides.a, b = sides.b?.id || sides.b;
    const from = clean(d.attackerName || sides.an), to = clean(d.nationName || sides.bn);
    const domestic = !!a && a === b;
    const ownOrder = domestic && (!("intended" in d) || d.intended === a);
    const place = (d.place ? placeOf(d) : CBZ.aerial?.locate?.(d.x,d.z)) || placeOf(d) || to || "";
    const tag = d.sortie || (a && b ? "operation:" + a + ":" + b + ":" + nuclear + ":" + place : null);
    let h;
    if (ownOrder) {
      const chief = d.commander === "General" ? "General" : d.byPlayer || a === nation().id || !from ? "President" : from + "’s president";
      h = chief + (nuclear ? " orders nuclear strike on own people" : " orders airstrike on own people");
    } else if (domestic) {
      h = (nuclear ? "Nuclear strike" : "Airstrike") + " hits home territory";
    } else if (from && to && from !== to) {
      h = from + (nuclear ? " uses nuclear weapon against " : " bombs ") + to;
    } else {
      h = (nuclear ? "Nuclear blast" : "Airstrike") + (place ? (/^\d/.test(place) ? " " : " in ") + place : "");
    }
    const location = place && !h.endsWith(place) ? place : "";
    const sub = nuclear ? (location ? location + ". " : "") + "Radiation warning in effect" : location || "Impact confirmed";
    return push(h, { kind:"breaking", rank:nuclear || domestic ? 4 : 3, cat:"WAR", look:nuclear ? "nuke" : "strike",
      tag, place, sub, key:"impact:" + (tag || h), hold:8 });
  }
  function told(type, data) {
    const t = String(type || "").toLowerCase().replace(/[_\s:]+/g, "-");
    const d = data || {};
    if (!t || IGNORE.test(t)) return false;
    // Flight and command events belong on the operations board only.
    // Nothing on the public channels until impact, including the crawl.
    if (/(?:^|-)(?:ordered|launched|armed|dispatched|inbound|queued|requested|planned|scheduled|cancelled|aborted|targeted)$/.test(t) ||
        t === "sortie" || (t === "explosion" && d.nuke && d.managed)) return false;
    N.events++;
    const loc = inLoc(d);
    // ---- THE ACT RECORD (city/politics.js): one rich event per political
    // act, phrased here off its fields (verb, title, name, agent, place, count)
    if (t === "act") return actStory(d);
    // ---- the war room's own words (city/warroom.js): purchases, deliveries,
    // bunkers and a leader's death carry an exact `text`. Read BEFORE the
    // nuke rule, or "warhead-bought" would air as a nuclear blast.
    if (/-bought$|-delivered$|^sanctions$|^bunker-built$|^bunker-strike$|^leader-killed$/.test(t) && d.text) {
      const big = /^leader-killed$|^warhead-bought$|^bunker-strike$/.test(t) && (t !== "bunker-strike" || d.verdict === "breach");
      return push(clean(d.text), {
        kind: big ? "breaking" : "story", cat: /bunker|leader/.test(t) ? "WAR" : "DEFENSE", look: /leader|bunker-strike$/.test(t) ? "strike" : "politics",
        key: "wr:" + t + ":" + d.text, hold: big ? 300 : 120,
      });
    }
    if (t === "sortie-lost") return push(d.kind === "nuke" ? "Nuclear bomber down" : "Bomber down", { kind:"breaking", rank:2, tag:d.sortie, cat:"WAR", look:"politics" });
    if (/^(?:nuke|nuclear|nuclear-(?:blast|strike|detonation)|nuke-(?:impact|detonation)|warhead-detonated)$/.test(t) ||
        /impact|explosion|detonat|blast/.test(t) && (d.ordnance === "nuke" || d.nuke)) return reportStrike(d, true);
    if (/^(air-?strike|bombing)$/.test(t) && d.attacker && (d.target || d.sortie)) return reportStrike(d, false);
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
      if (s.an && s.bn) return push(s.an + " declares war on " + s.bn, { say: s.an + " has declared war on " + s.bn + ".", here: s.an + " has declared war on " + s.bn + ".", kind: "breaking", rank: 2, cat: "WAR", look: "war", key: "war:" + [s.an, s.bn].sort().join("|"), hold: 900 });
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
      // Secondary blasts around an impact belong to the same incident.
      const cur = N.cur, at = point(d);
      if (at && cur?.at && CLOCK-cur.t < 12 && (cur.look === "nuke" || cur.look === "strike") &&
          Math.hypot(cur.at.x-at.x, cur.at.z-at.z) < (cur.look === "nuke" ? 700 : 85)) return false;
      return aggregate("explosion", d, 45, function (a, first) {
        const where = a.place ? " in " + a.place : "";
        if (first && !d.airstrike && !d.nuke && !d.collapse) { const q = point(d) || FROM; if (q) { const I = openInc("blast", q.x, q.z, {}); I.blast = true; return; } }
        push(first ? "Explosion" + where : a.n + " explosions" + where, { cat: "CITY", look: "fire", tag: "explosions:" + a.t0, key: "exp:" + a.t0 + ":" + a.n, hold: 5 });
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
      if (lb && /assassinated|dead|killed/i.test(lb)) return push(lb, { kind: "breaking", rank: 2, cat: "NATION", look: "politics", key: "dead:" + lb.toLowerCase(), hold: 300 });
      if (lb && lb !== "Contract completed") return push(lb + " is dead", { kind: "breaking", rank: 2, cat: "NATION", look: "politics", key: "dead:" + lb.toLowerCase(), hold: 300 });
      return push("Assassination" + (loc || " in " + homeCity().name), { kind: "breaking", cat: "CRIME", look: "police", key: "assn", hold: 60 });
    }
    if (/hitman-complete|contract-kill/.test(t)) return push("Police suspect a contract killing" + loc, { cat: "CRIME", look: "police", key: "hit", hold: 120 });
    if (/heist/.test(t)) {
      const NAMES = { store: "Corner store held up", liquor: "Pawn shop smash and grab", jewelry: "Jewelry store robbed", armored: "Armored truck cracked open", bank: "Bank robbed" };
      const h = NAMES[d.tier] || "Armed robbery";
      return push(h + loc, { kind: d.tier === "bank" || d.tier === "armored" ? "breaking" : "story", cat: "CRIME", look: "police", sub: d.take > 0 ? "Thieves escape with " + money(d.take) : "", key: "heist:" + d.tier, hold: 60 });
    }
    if (/jail-escape|escape|breakout/.test(t)) return escaped(d);
    if (/^arrest$/.test(t)) SEEN.arrestAt = CLOCK;
    if (/^arrest$/.test(t) && !d.title) return caught(d);
    // Dispatch sends another record whenever a witness finishes calling.
    // Use the incident or death record. A charge alone has no new facts.
    if (t === "crime-reported" || t === "wanted") return false;
    if (t === "crime") return crimeTold(d);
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
    // A label is the name of a mechanic. Only accept deliberate copy
    // from an otherwise unrecognised event.
    const own = d.headline || null;
    if (own && typeof own === "string" && own.length > 6 && !/logged|contract|accepted|completed|\+\$/i.test(own)) {
      return push(own, { kind: d.breaking ? "breaking" : "story", cat: d.cat || "", sub: d.sub || "", key: "ev:" + t + ":" + own, hold: 60 });
    }
    return false;
  }

  /* THE ACT RECORD -> a headline. politics.js sends what happened, not
     words: the verb, who it was done to (title, name, ideology, institution,
     gang, party), who did it, where, how many times this week. */
  function ordinalWord(n) { return ["", "First", "Second", "Third", "Fourth", "Fifth"][n] || null; }
  function actStory(d) {
    if (!d || d.news === false || /^(?:strike|nuke)(?:-own)?$/.test(d.verb)) return false;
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
      case "appoint": return false;                       // (who gets which office is no news on television)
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
    if (/\b(?:nuclear|nuke|bomb(?:s|er|ing)?|sortie|airstrike|strike|missile|warhead|raid)\b/i.test(s) &&
        /\b(?:orders?|ordered|launch(?:es|ed)?|inbound|away|dispatched|airborne|armed|en route|planned|scheduled)\b/i.test(s)) return false;
    if (/\bappoints\b|\bnames .* (?:governor|minister|secretary)\b/i.test(s)) return false;   // appointments are no news on television
    if (/ was reported dead\. Cause:/i.test(s)) return false;     // the kill feed: counted by the death ledger instead
    const m = s.match(/^(.+?[.!?])\s+(.+)$/);
    let h = m ? m[1] : s, sub = m ? m[2] : "";
    h = h.replace(/[.]$/, "");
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
      CBZ.onOfficialDeath(function (rec, sid, ped, death) {
        if (death?.reported) return;
        const who = identity(sid);
        const O = CBZ.officials;
        let title = "Official";
        try { title = O && O.titleFor ? O.titleFor(rec) : title; } catch (e) {}
        if (!who) return;
        push(title + " " + who.name + " is dead", { kind: "breaking", rank: 2, cat: "NATION", look: "politics", sub: rec && rec.name ? rec.name + " in mourning" : "", key: "dead:" + who.name.toLowerCase(), hold: 300 });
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
          push(a + " declares war on " + b, { say: a + " has declared war on " + b + ".", here: a + " has declared war on " + b + ".", kind: "breaking", rank: 2, cat: "WAR", look: "war", key: "war:" + [a, b].sort().join("|"), hold: 900 });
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
      if (!SEEN.gangWars[gw[i][2]] && SEEN.gangPolled) push(cap(the(gw[i][0])) + " go to war with " + the(gw[i][1]), { kind: "breaking", rank: 0, cat: "STREETS", look: "turf", key: "gw:" + gw[i][2], hold: 300 });
    }
    for (const k in SEEN.gangWars) if (!now[k] && SEEN.gangPolled && SEEN.gangWarNames && SEEN.gangWarNames[k]) push("The war between " + SEEN.gangWarNames[k][0] + " and " + SEEN.gangWarNames[k][1] + " is over", { cat: "STREETS", look: "turf", key: "gwend:" + k, hold: 300 });
    SEEN.gangWarNames = SEEN.gangWarNames || Object.create(null); for (let i = 0; i < gw.length; i++) SEEN.gangWarNames[gw[i][2]] = [the(gw[i][0]), the(gw[i][1])];
    SEEN.gangWars = now; SEEN.gangPolled = true;
    // ---- the wanted level, as one running story (run)
    FROM = P && P.pos ? point(P.pos) : null;
    run(g.mode === "city" ? (g.wanted | 0) : 0, P);
    // ---- the death ledger: who, how many, where (incidents), or the war's own words
    const D = CBZ.cityRecentDeaths;
    if (!SEEN.deathInit) {                     // history before we looked is not news
      SEEN.deathInit = true;
      SEEN.deathT = CBZ.now || 0;
      if (D) for (const e of D) if (e) { e._nd = 1; SEEN.deathT = Math.max(e.t, SEEN.deathT); }
    } else if (D && D.length) {
      const by = Object.create(null);
      let newest = SEEN.deathT;
      for (let i = 0; i < D.length; i++) {
        const e = D[i];
        if (!e || e.you || e._nd || e.t < SEEN.deathT) continue;
        e._nd = 1;
        if (e.t > newest) newest = e.t;
        if (e.mass) { if (!intoIncident(e.mass)) massStory(e.mass); continue; }
        const c = e.cause || "unknown";
        // a few rigs dying in the same blast as a crowd are already in its count
        if (WARCAUSE.test(c) && CLOCK - (MASS_AT[c] || -1e9) < 90) continue;
        if (WARCAUSE.test(c)) (by[c] = by[c] || []).push(e); else dying(e);
      }
      for (const c in by) deathStory(c, by[c]);
      SEEN.deathT = newest;
    }
    incidents();
  }
  /* A MASS CASUALTY (entities/crowdstore.js): one event, its running count,
     its crowd and its place, by whom. Each new count replaces the last word
     on the same event (tag), so the bulletin says the latest number once.
       "Bombing at Liberty Square rally kills 412, 1,130 injured"
       "Police open fire on protesters at the Mansion: 57 dead"
       "Nuclear strike on Keshtown: 48,000 dead"                            */
  const MASS_AT = Object.create(null);
  function num(n) { return String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+$)/g, ","); }
  const CROWD_WORD = { rally: "rally", march: "march", protest: "protest", riot: "riot", stadium: "fight night", race: "race" };
  function whiteHouseSite() {
    const sites = CBZ.govComplexes;
    if (sites) for (const site of sites) if (site?.id === "execmansion" && site.rect) return site;
    return null;
  }
  function casualtyPlace(x, z, place) {
    const named = /^(?:the )?(?:executive )?(?:mansion|white house)$/i.test(place || "");
    const r = whiteHouseSite()?.rect;
    if (r && Number.isFinite(x) && Number.isFinite(z)) {
      if (x >= r.minX - 35 && x <= r.maxX + 35 && z >= r.minZ - 35 && z <= r.maxZ + 35) return "the White House";
      if (named) return districtAt(x, z); // the march may have left the gate
    }
    return named ? "the White House" : place || districtAt(x, z);
  }
  function casualtyAt(place, x, z, spoken) {
    if (!place) return "";
    if (place !== "the White House") return (/^(?:downtown|uptown)$/i.test(place) ? " " + place.toLowerCase() : " in " + place);
    const site = whiteHouseSite(), r = site?.rect, house = spoken ? "the White House" : "White House";
    if (!r || !Number.isFinite(x) || !Number.isFinite(z)) return " at " + house;
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) return " outside " + house;
    // The fence encloses the lawns too. The estate builder publishes the
    // main building in local coordinates, rotated with the gate.
    const layout = site.layout, h = layout?.house;
    if (h && layout.frameFn) {
      const c = layout.frameFn(h.u,h.v), swap = layout.frame?.side >= 2;
      if (Math.abs(x-c.x) < (swap ? h.d : h.w)/2 && Math.abs(z-c.z) < (swap ? h.w : h.d)/2) return " inside " + house;
    }
    return " on White House grounds";
  }
  function presidentialHead(kind, ordered, dead, hurt, protesters, place, cops, x, z) {
    const at = casualtyAt(place,x,z);
    const role = cops && dead === cops ? "officer" : protesters && dead === protesters ? "protester" : "person";
    const people = dead === 1 ? role === "person" ? "one person" : role === "officer" ? "an officer" : "a protester"
      : numw(dead) + (role === "person" ? " people" : " " + role + "s");
    const injured = hurt ? ", " + numw(hurt) + " injured" : "";
    if (ordered) {
      const force = ordered === "army" ? "Troops" : ordered === "security" ? "Guards" : "Police";
      return force + (dead ? " kill " + people : " open fire") + at + " on president's orders" + injured;
    }
    if (kind === "run") {
      if (dead === 1 && !hurt) return "President strikes and kills " + (role === "person" ? "a pedestrian" : people) + at;
      return "President drives into " + (cops && cops === dead ? "officers" : "crowd") + at +
        (dead ? ", killing " + numw(dead) + (hurt ? " and injuring " + numw(hurt) : "") : ", injuring " + numw(hurt));
    }
    if (kind === "shots") return "President " + (dead ? "shoots and kills " + people : "opens fire") + at + injured;
    return "President " + (dead ? "kills " + people + at + injured : "injures " + numw(hurt) + (hurt === 1 ? " person" : " people") + at);
  }
  function massHeadline(M) {
    const dead = M.dead | 0, hurt = M.hurt | 0;
    const where = casualtyPlace(M.x, M.z, M.place);
    if ((M.president || M.ordered) && /^(shooting|car)$/.test(M.family)) {
      return presidentialHead(M.family === "car" ? "run" : "shots", M.ordered && (M.by || "police"), dead, hurt, M.crowd === "protest" ? dead : 0, where, 0, M.x, M.z);
    }
    const at = casualtyAt(where,M.x,M.z);
    const crowd = CROWD_WORD[M.crowd];
    const scene = crowd ? " at " + crowd + at : at;
    const toll = dead ? " kills " + numw(dead) + (hurt ? ", injures " + numw(hurt) : "") : " injures " + numw(hurt);
    const who = M.who || (M.crowd === "rally" ? "supporters" : M.crowd === "protest" ? "protesters" : "crowd");
    switch (M.family) {
      case "nuke": return "Nuclear strike on " + (M.city || where || homeCity().name) + toll;
      case "blast": return (/air|missile|rocket/.test(M.cause || "") ? "Airstrike" : /bomb|terror|c4/.test(M.cause || "") ? "Bombing" : "Explosion") + scene + toll;
      case "down": return "Building collapse" + at + toll;
      case "crash": return "Plane crash" + at + toll;
      case "shooting":
        if (M.by === "police" || M.by === "army") {
          const force = M.by === "army" ? "Soldiers" : "Police";
          if (dead === 1 && !hurt) return force + " shoot and kill " + (M.crowd === "protest" ? "a protester" : "one person") + at;
          return force + " open fire on " + who + at + (dead ? ", killing " + numw(dead) + (hurt ? " and injuring " + numw(hurt) : "") : ", injuring " + numw(hurt));
        }
        return "Shooting" + scene + toll;
      case "car":
        if (dead === 1 && !hurt) return "Driver strikes and kills a pedestrian" + at;
        return "Driver hits " + (dead + hurt === 1 ? "pedestrian" : "crowd") + at +
        (dead ? ", killing " + numw(dead) + (hurt ? " and injuring " + numw(hurt) : "") : ", injuring " + numw(hurt));
      case "stampede": return "Stampede" + scene + toll;
      default: return "Violence" + (scene || " in the streets") + toll;
    }
  }
  function massSub(M) {
    if (M.names) return M.names + (M.family === "nuke" && M.hurt > 0 ? ". " + num(M.hurt) + " injured" : "");
    if (M.family === "nuke" && M.rings) {
      const r = M.rings, close = (r[0] | 0) + (r[1] | 0) + (r[2] | 0);
      return (M.hurt > 0 ? num(M.hurt) + " injured. " : "") + (close ? num(close) + " in the fireball's reach" : "Radiation warning for the area");
    }
    if (M.trampled > 0 && M.family !== "stampede") return num(M.trampled) + " hurt in the crush to get away";
    return "";
  }
  // what he did to a crowd, by whatever means, is the same killing as the men he shot one by one (3b); so is what a bomb that
  // is a story already brought down. Only an air raid, a nuclear bomb and what others did to a crowd are stories of their own
  const folds = function (M) { return !!M && M.x != null && (M.byPlayer || M.president || M.ordered) && /^(shooting|car|blast)$/.test(M.family) && !/air|missile|nuclear/.test(M.cause || ""); };
  function intoIncident(M) {
    const kind = M.family === "car" ? "run" : M.family === "shooting" ? "shots" : "blast";
    let I = null;
    if (folds(M)) I = openInc(kind, M.x, M.z, { you: M.byPlayer, president: M.president, ordered: M.ordered && (M.by || "police"), dead: M.dead });
    else if (M.family === "stampede") I = near(M.x, M.z);
    else if (/^(blast|down)$/.test(M.family) && !M.crowd && M.x != null) I = INC.find(function (q) { return /^(blast|bomb|fire)$/.test(q.kind) && CLOCK - q.t < 90 && Math.hypot(q.x - M.x, q.z - M.z) < 200; });
    if (!I) { if (M.family === "stampede") { const i = CRUSH.findIndex(function (q) { return q.M.id === M.id; }); if (i >= 0) CRUSH.splice(i, 1); CRUSH.push({ M: M, t: CLOCK }); } return false; }
    // (the crowd reports its running total: only what is new since its last word is added)
    const last = I.parts[M.id] || { dead: 0, hurt: 0, rows: 0 }, fresh = M.dead - last.dead, rows = M.rows != null ? M.rows : M.dead;
    I.parts[M.id] = { dead: M.dead, hurt: M.hurt || 0, rows: rows }; M.story = I;
    I.hurt = Math.max(0, I.hurt + (M.hurt || 0) - last.hurt);
    if (M.crowd === "protest") I.protesters += fresh;
    if (M.names && M.family !== "shooting" && M.family !== "car") I.names = M.names;
    fell(I, M.family === "stampede" ? "dead" : kind, fresh, M.x, M.z, M.place);
    if (kind === "blast") MASS_AT["terrorist attack"] = CLOCK;
    for (let i = N.stories.length - 1; i >= 0; i--) if (N.stories[i].tag === "mass:" + M.id) N.stories.splice(i, 1);
    // what the country knows of him, Congress knows (city/removal.js has the men he shot; the crowd it has from here)
    if (I.president && !I.ordered && rows > last.rows && CBZ.removal) CBZ.removal.deed({ kill: true, crowd: rows - last.rows, x: M.x, z: M.z });
    return true;
  }
  function massStory(M) {
    if (!M || !((M.dead | 0) + (M.hurt | 0) > 0)) return false;
    const cause = M.family === "nuke" ? "nuclear blast" : M.family === "blast" ? (/air|missile|rocket/.test(M.cause || "") ? "airstrike" : "explosion") : M.family === "shooting" ? "gunfire" : M.family === "car" ? "car crash" : M.family;
    MASS_AT[cause] = CLOCK; if (cause === "explosion") MASS_AT["terrorist attack"] = MASS_AT.airstrike = CLOCK;
    // Update the same bulletin as the toll comes in. Retain the order,
    // the location and the recorded frame even if the reporter knows names.
    if (M.x != null && (M.family === "nuke" || M.family === "blast")) {
      const nuclear = M.family === "nuke";
      for (let i = N.stories.length - 1; i >= 0; i--) {
        const s = N.stories[i];
        if (CLOCK - s.t > 75) break;
        if (!s.at || s.at.about || !s.tag || !/^(sortie|operation):/.test(s.tag) || s.look !== (nuclear ? "nuke" : "strike")) continue;
        if (Math.hypot(M.x - s.at.x, M.z - s.at.z) > (nuclear ? 450 : 85)) continue;
        s.detail = s.sub = short([s.place, M.dead && num(M.dead) + " dead", M.hurt && num(M.hurt) + " injured", nuclear && "Radiation warning"].filter(Boolean).join(" · "), 80);
        return true;
      }
    }
    const big = M.dead >= 5 || M.hurt >= 20 || M.family === "nuke";
    return push(massHeadline(M), {
      kind: big ? "breaking" : "story", rank: M.family === "nuke" || M.dead >= 50 ? 2 : big ? 1 : 0, cat: M.family === "nuke" || M.family === "blast" ? "WAR" : M.family === "car" ? "CRIME" : "NATION",
      look: M.family === "nuke" ? "nuke" : M.family === "blast" ? "strike" : "police", sub: massSub(M), at: M.x != null ? { x: M.x, z: M.z } : null, say: massHeadline(M) + "." + (M.names ? " The dead: " + M.names + "." : ""),
      key: "mass:" + M.id + ":" + M.dead + ":" + M.hurt, hold: 5, tag: "mass:" + M.id, phone: M.dead >= 50 && !M.names,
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
    const n = numw(a.n);
    let h;
    if (cause === "murder" || (cause === "gunfire" && a.byYou >= a.n / 2)) h = "Shooting spree" + where + ", " + n + " dead";
    else if (cause === "gunfire") h = "Gunfight" + where + " leaves " + n + " dead";
    else if (cause === "airstrike") h = "Airstrike" + where + " kills " + n;
    else if (cause === "nuclear blast") h = "Nuclear blast kills " + n;
    else if (cause === "explosion") h = "Blast" + where + " kills " + n;
    else if (cause === "terrorist attack") h = "Terror attack" + where + ", " + n + " dead";
    else if (cause === "plane crash") h = "Plane crash" + where + ", " + n + " dead";
    else if (cause === "beaten") h = cap(n) + " beaten to death" + where;
    else if (cause === "car crash") h = cap(n) + " killed on the roads" + where;
    else if (cause === "police") h = "Police kill " + n + where;
    else if (cause === "fire") h = cap(n) + " dead in a fire" + where;
    else h = cap(n) + " dead" + where;
    const war = /air|nuclear|terror/.test(cause);
    push(h, { kind: a.n >= 5 ? "breaking" : "story", cat: cause === "car crash" ? "TRAFFIC" : war ? (cause === "terrorist attack" ? "SECURITY" : "WAR") : "CRIME", look: /air|nuclear|explosion|terror|plane/.test(cause) ? "strike" : "police", key: "deaths:" + cause + ":" + a.t0 + ":" + n, hold: 5 });
  }

  /* ========================================================================
     3b. WHAT HE DID, AND THE MAN THEY WANT (incidents, the running story)
        One thing that happens is ONE story at its place: the first word is
        short and comes at once ("Shots fired in Dockyard"), and the same
        story gets the number ("Shots in Dockyard, two dead"), then the man
        ("Police are looking for a man in a white shirt, last seen in
        Dockyard"), then "still on the run", then "gets away" or "arrested".
        Each is the same tag, so the new word replaces the old one. His name
        only when city/holler.js says somebody who saw him knows it
        (CBZ.holler.suspect), else his clothes. Never invented: the count is
        the death ledger's, the place is the map's, the shop is a lot's.
     ======================================================================== */
  const WARCAUSE = /air|nuclear|terror|plane/;
  const NUMW = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  function numw(n) { return n >= 0 && n <= 10 ? NUMW[n] : num(n); }
  function pedNamed(n) { const L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) if (L[i] && L[i].name === n) return L[i]; return null; }
  function isCop(p) { return !!p && (p.kind === "cop" || p.kind === "police" || !!p.copRank || p.isCop === true || p.faction === "law" && /cop|police|swat/.test(String(p.kind || p.job || ""))); }
  // the name of the place itself: a shop or a building on the spot
  function venueAt(x, z) {
    const A = CBZ.city && CBZ.city.arena, T = CBZ.frontier && CBZ.frontier.towns; let best = null, bd = 26;
    const look = function (l) { const b = l && l.building; if (!b || !b.name || l.demolished || b.collapsed) return; const d = Math.hypot(l.cx - x, l.cz - z); if (d < bd) { bd = d; best = String(b.name); } };
    if (A && A.shopLots) for (let i = 0; i < A.shopLots.length; i++) look(A.shopLots[i]);
    if (T) for (let i = 0; i < T.length; i++) { const L = T[i] && T[i].shops; if (L) for (let j = 0; j < L.length; j++) look(L[j]); }
    return best;
  }
  // "a man in a white shirt, driving a red car": what is known of him, from holler.js
  function suspectNow(at) { const H = CBZ.holler; try { return H && H.suspect ? H.suspect(at) : null; } catch (e) { return null; } }
  function aOrAn(w) { return /^[aeiou]/i.test(w) ? "an " : "a "; }
  function manWord(S) {
    if (!S) return "a suspect";
    if (!S.mask && S.y && S.y.charAt(0) !== "@") return S.y;
    return (S.fem ? "a woman" : "a man") + (S.w ? " " + S.w : "") + (S.c ? ", driving " + aOrAn(S.c) + S.c + " car" : "");
  }
  const INC = [];
  const WORSE = { shots: 6, blast: 7, bomb: 8, rob: 3, car: 2, run: 4, crash: 4, fire: 5, beaten: 4, dead: 1 };
  // who ran from his shots and was trampled is dead of them, also when that was known before the first man he hit
  const CRUSH = [];
  const near = function (x, z) { return x == null ? null : INC.find(function (q) { return (q.you || q.president) && q.dead > 0 && CLOCK - q.t < 90 && Math.min(Math.hypot(q.x0 - x, q.z0 - z), Math.hypot(q.lx - x, q.lz - z)) < SPREE; }) || null; };
  const THING = /^(rob|car|bomb)$/;                    // (the story is the thing itself; the dead are part of it)
  const SPREE = 300;                                   // he goes after them as they run: it is still the same killing
  function openInc(kind, x, z, o) {
    o = o || {};
    const ordered = o.ordered || null, president = !!(o.president || ordered), his = president || !!o.you; let I = null;
    // (a shot or a blast that kills nobody, in the middle of a massacre, is no news beside it)
    if (o.dead == null && o.you !== false && /^(blast|shots)$/.test(kind) && (I = near(x, z))) return I;
    for (let i = INC.length - 1; i >= 0; i--) {
      const a = INC[i];
      if (CLOCK - a.t >= 90 || a.president !== president || a.ordered !== ordered) continue;
      if (!president && o.you != null && !!o.you !== a.you) continue;
      if ((a.kind === "run") !== (kind === "run") && (!his || THING.test(a.kind) || THING.test(kind))) continue;
      const R = his && o.dead && a.dead ? SPREE : 90;
      if (Math.min(Math.hypot(a.x0 - x, a.z0 - z), Math.hypot(a.lx - x, a.lz - z)) < R) { I = a; break; }
    }
    if (I) { if ((WORSE[kind] || 0) > (WORSE[I.kind] || 0)) { I.kind = kind; I.dirty = true; } if (o.you && !I.you) { I.you = true; I.dirty = true; } if (o.venue && !I.venue) I.venue = o.venue; I.t = CLOCK; return I; }
    const key = Date.now().toString(36) + INC.length;
    I = { key: key, kind: kind, x: x, z: z, x0: x, z0: z, lx: x, lz: z, t0: CLOCK, t: CLOCK, dead: 0, hurt: 0, protesters: 0, cops: 0, fem: 0, male: 0, kids: 0, you: !!o.you, president: president, ordered: ordered,
      how: Object.create(null), spots: Object.create(null), parts: Object.create(null), rung: 0, rungAt: -1e9,
      venue: o.venue || (kind === "rob" || kind === "bomb" ? venueAt(x, z) : null), place: casualtyPlace(x, z), said: -1e9, dirty: true, first: true, tag: president ? ordered ? "pres:order" : "pres:kill" : "inc:" + key };
    for (const q of INC) if (q.tag === I.tag) file(q);                   // (another of his somewhere else, still going on)
    INC.push(I);
    return I;
  }
  // n more are dead, this way, there. The story is told from where most of them fell
  function fell(I, kind, n, x, z, place) {
    I.dirty = true; I.t = CLOCK; I.lx = x; I.lz = z; if (!(n > 0)) return;
    I.dead += n; I.how[kind] = (I.how[kind] || 0) + n;
    const p = casualtyPlace(x, z, place), k = casualtyAt(p, x, z), q = I.spots[k] || (I.spots[k] = { n: 0, x: x, z: z, place: p });
    q.n += n; if (!I.spot || q.n > I.spot.n) { I.spot = q; I.x = q.x; I.z = q.z; I.place = q.place; }
  }
  // how they died: shot, run over, blown up; more than one of these is a killing
  function howOf(I) {
    if (THING.test(I.kind)) return I.kind;
    const L = Object.keys(I.how).filter(function (k) { return k !== "dead"; });
    return L.length > 1 ? "kill" : L[0] || (I.how.dead ? "dead" : I.kind);
  }
  /* WHAT THE PEOPLE ON TELEVISION SAY: sentences with verb and article, made of the same facts as the
     headline. say = the anchor; here = the reporter on the spot ({when} is filled in by the channel). */
  const cap1 = function (x) { return x.charAt(0).toUpperCase() + x.slice(1); };
  function lookFor(S) { return "Police are looking for " + manWord(S) + "."; }
  function incWords(I) {
    const n = I.dead, at = casualtyAt(I.place,I.x,I.z,true), v = I.venue, S = I.you ? suspectNow({ x: I.x, z: I.z }) : null;
    const who = I.cops ? "A police officer" : I.kids ? "A child" : I.fem && !I.male ? "A woman" : "One person", many = cap1(numw(n)) + " people";
    const tail = I.you && S ? " " + lookFor(S) : "";
    let say, here;
    switch (howOf(I)) {
      case "kill": say = many + " have been killed" + at + "." + (I.cops ? " One of them was a police officer." : ""); here = many + " are dead." + (I.cops ? " One of them was a police officer." : ""); break;
      case "shots":
        if (n === 0) { say = "Shots were fired" + at + "."; here = "Shots were fired here {when}."; }
        else if (n === 1) { say = who + " was shot dead" + at + "."; here = who + " was shot dead here {when}."; }
        else { say = many + " have been shot dead" + at + "." + (I.cops ? " One of them was a police officer." : ""); here = many + " are dead." + (I.cops ? " One of them was a police officer." : ""); }
        break;
      case "blast":
        say = n ? "An explosion" + at + " has killed " + numw(n) + (n === 1 ? " person." : " people.") : "There has been an explosion" + at + ".";
        here = n ? "There was an explosion here {when}. " + many.replace(/^One people/, "One person") + (n === 1 ? " is dead." : " are dead.") : "There was an explosion here {when}."; break;
      case "bomb": say = "A bomb has gone off" + (v ? " at " + v : at) + "." + (n ? " " + many + " are dead." : ""); here = "A bomb went off here {when}." + (n ? " " + many + " are dead." : ""); break;
      case "rob": say = (v ? v + " was" : "A shop was") + " robbed at gunpoint" + (v ? at : at) + "."; here = (v ? v : "The shop behind me") + " was robbed here {when}."; break;
      case "car": say = "A car was taken at gunpoint" + at + "."; here = "A driver was forced out of a car here {when}."; break;
      case "crash": say = n <= 1 ? "One person died in a crash" + at + "." : many + " died in a crash" + at + "."; here = n <= 1 ? "One person died in a crash here {when}." : many + " died in a crash here {when}."; break;
      case "run": say = (n > 1 ? many + " were" : who + " was") + " struck and killed" + at + "."; here = (n > 1 ? many + " were" : who + " was") + " struck and killed here {when}."; break;
      case "fire": say = n ? many + " died in a fire" + at + "." : "There is a fire" + at + "."; here = n ? many + " died in a fire here {when}." : "There is a fire here."; break;
      case "beaten": say = who + " was beaten to death" + at + "."; here = who + " was beaten to death here {when}."; break;
      default: say = (n <= 1 ? "One person is dead" : many + " are dead") + at + "."; here = n <= 1 ? "One person is dead here." : many + " are dead here.";
    }
    return { say: say + tail, here: here + tail.replace(/^ Police have no description of the man\.$/, " Police have no description.") };
  }
  function incHead(I) {
    const where = casualtyAt(I.place,I.x,I.z), n = I.dead, v = I.venue;
    let h, sub = "", brk = false, rank = 0;
    const one = I.cops ? "Police officer" : I.kids ? "Child" : I.fem && !I.male ? "Woman" : "One person";
    const how = howOf(I), seen = n > 1 && I.you && suspectNow({ x: I.x, z: I.z }), name = seen && seen.y && !seen.mask && !/^@|^you$/i.test(seen.y) ? seen.y : null;
    switch (how) {
      case "shots":
        h = n === 0 ? (I.hurt ? "Shooting" + where + " injures " + numw(I.hurt) : "Shots fired" + where) : n === 1 ? one + " shot dead" + where
          : name ? name + " shoots and kills " + numw(n) + " people" + where : "Shooting" + where + " kills " + numw(n);
        break;
      case "kill": h = name ? name + " kills " + numw(n) + " people" + where : numw(n) + " people killed" + where; break;
      case "blast": h = n === 0 ? "Explosion" + where : n === 1 ? "One dead after explosion" + where : "Explosion" + where + ", " + numw(n) + " dead"; brk = true; break;
      case "bomb": h = "Bomb" + (v ? " at " + v : where) + (n ? ", " + numw(n) + " dead" : ""); brk = true; sub = ""; break;
      case "rob": h = (I.you ? "Armed robbery" : "Robbery") + (v ? " at " + v : where) + (n ? ", " + numw(n) + " dead" : ""); sub = ""; break;
      case "car": h = "Car taken at gunpoint" + where + (n ? ", " + numw(n) + " dead" : ""); break;
      case "run": h = n <= 1 ? one + " struck and killed" + where : "Driver strikes and kills " + num(n) + " people" + where; break;
      case "crash": h = n <= 1 ? "One dead in crash" + where : "Crash" + where + ", " + numw(n) + " dead"; break;
      case "fire": h = n ? numw(n) + " dead in a fire" + where : "Fire" + where; break;
      case "beaten": h = n <= 1 ? one + " beaten to death" + where : numw(n) + " beaten to death" + where; break;
      default: h = (n <= 1 ? "One dead" : numw(n) + " dead") + where;
    }
    if (n >= 2 || I.cops) brk = true;
    if (n >= 5) rank = 1;
    if (I.names && n) sub = I.names;
    else if (I.cops && n >= 2) sub = "A police officer is among the dead";
    else if (I.cops) sub = "";
    if (I.you && !sub) { const S = suspectNow({ x: I.x, z: I.z }); sub = S ? "Police are looking for " + manWord(S) : ""; }
    if (!sub && v && I.place) sub = I.place;
    if (n && I.hurt) sub = cap1(numw(I.hurt)) + " injured" + (sub ? ". " + sub : "");
    h = h.charAt(0).toUpperCase() + h.slice(1);
    const W = incWords(I);
    return { h: h, sub: sub, brk: brk, rank: rank, say: W.say, here: W.here };
  }
  // others dead at the same place in the same minutes, by another hand (he shot some, his police shot the rest)
  function allDead(I) { let n = 0; for (const q of INC) if (q === I || CLOCK - q.t < 300 && Math.hypot(q.x - I.x, q.z - I.z) < SPREE) n += q.dead; return n > I.dead ? cap1(num(n)) + " people are dead there in all" : ""; }
  // every poll: say what changed, at most once in three seconds each (the first word at once)
  function incidents() {
    for (let i = INC.length - 1; i >= 0; i--) {
      const I = INC[i], idle = CLOCK - I.t;
      // it is over: the next one is another story, and this one stays in the paper with its number
      if (idle >= 90 && !I.over) { I.over = true; file(I); }
      if (idle > 600) { INC.splice(i, 1); continue; }
      if (I.dead && idle < 90 && (I.you || I.president)) for (let j = CRUSH.length - 1; j >= 0; j--) { if (CLOCK - CRUSH[j].t > 90) CRUSH.splice(j, 1); else if (near(CRUSH[j].M.x, CRUSH[j].M.z) === I) intoIncident(CRUSH.splice(j, 1)[0].M); }
      if (I.dirty && CLOCK - I.said >= (I.first ? 0 : 3)) bulletin(I);
      ring(I);
    }
  }
  function file(I) { const t = I.tag + ":" + I.key; for (const s of N.stories) if (s.inc === I.key) s.tag = t; I.tag = t; }
  function bulletin(I) {
    I.dirty = false; I.first = false; I.said = CLOCK;
    const at = { x: I.x, z: I.z }, all = { at: at, tag: I.tag, inc: I.key, casualties: I.dead + I.hurt > 0, dead: I.dead };
    if (I.president) {
      const h = presidentialHead(howOf(I), I.ordered, I.dead, I.hurt, I.protesters, I.place, I.cops, I.x, I.z); I.h = h;
      push(h, Object.assign(all, { kind: "breaking", cat: "NATION", rank: 2, look: "police", place: I.place, sub: allDead(I), say: h + "." }));
      return;
    }
    const w = incHead(I); I.h = w.h;
    push(w.h, Object.assign(all, { kind: w.brk ? "breaking" : "story", rank: w.rank, cat: I.kind === "blast" || I.kind === "bomb" ? "SECURITY" : I.kind === "run" ? "TRAFFIC" : "CRIME", look: I.kind === "blast" || I.kind === "bomb" || I.kind === "fire" ? "fire" : "police", sub: w.sub, say: w.say, here: w.here, place: I.venue || I.place || null }));
  }
  /* THE PHONE RINGS WHEN THE NUMBER MEANS SOMETHING: a few seconds after the last shot, or a quarter of a minute into it; again when
     twice as many are dead, and with the last count. (It rang at the first body and said "three" of a hundred and forty.) */
  function ring(I) {
    const n = I.dead, idle = CLOCK - I.t; if (I.dirty || !I.h || n <= I.rung || n < (I.president ? 1 : 3) || !CBZ.phoneNotify) return;
    if (!(I.rung ? n >= 2 * I.rung && CLOCK - I.rungAt > 20 || idle > 12 && n > 1.1 * I.rung : idle > 4 || CLOCK - I.t0 > 15)) return;
    I.rung = n; I.rungAt = N.lastPhone = CLOCK;
    try { CBZ.phoneNotify({ app: "news", from: "News One", text: I.h, priority: 1, tv: false }); } catch (e) {}
  }
  // somebody died (the ledger): it joins the incident at its place, or opens one
  function dying(e) {
    const c = String(e.cause || ""), p = e.president || e.ordered ? null : pedNamed(e.name), P = player();
    let at = point(e) || (p && p.pos && isFinite(p.pos.x) ? { x: p.pos.x, z: p.pos.z } : e.by === "You" && P && P.pos ? { x: P.pos.x, z: P.pos.z } : null);
    if (!at) { const last = INC[INC.length - 1]; if (last && CLOCK - last.t < 150) at = { x: last.x, z: last.z }; }
    if (!at) return;
    if (!e.ordered && e.by !== "You" && P && P.pos && Math.hypot(at.x - P.pos.x, at.z - P.pos.z) > 900 && !INC.some(function (q) { return CLOCK - q.t < 90 && Math.hypot(q.x - at.x, q.z - at.z) < 90; })) return;   // (a fight across the map is not this desk's evening)
    const kind = e.ran ? "run" : /gun|shot|murder|police/.test(c) ? "shots" : /explos|blast/.test(c) ? "blast" : /car crash/.test(c) ? "crash" : /run|vehicle/.test(c) ? "run" : /fire|burn/.test(c) ? "fire" : /beat|punch|stab|knife/.test(c) ? "beaten" : "dead";
    const I = openInc(kind, at.x, at.z, { you: e.by === "You" ? true : e.by ? false : undefined, president: e.president, ordered: e.ordered, dead: 1 });
    if (e.roll) I.parts[e.roll] = { dead: 1, hurt: 0, rows: 0 };                // (the first of a roll that may grow: killfeed.js)
    if (e.crowd === "protest") I.protesters++;
    fell(I, kind, 1, at.x, at.z, e.place);
    if (e.cop || isCop(p)) I.cops++; else if (p && (p.child || (p.band != null && p.band !== "adult"))) I.kids++; else if (p && p.gender === "f") I.fem++; else I.male++;
    if (e.by === "You") I.you = true;
  }
  // a crime of his (or anybody's, wanted.js crime event / aigoals.js): the first word at the place
  function crimeTold(d) {
    const ty = String(d.type || "").toLowerCase(), lb = String(d.crime || "").toLowerCase(), q = point(d) || FROM, you = !!d.you;
    if (!q) return false;
    const key = ty || lb;
    // A murder charge has no weapon information. The death ledger does.
    if (/murder|_copkill|attempted|assault-officer/.test(key)) return true;
    if (you && /shots-fired|shooting|vehicular|hit-and-run/.test(key) && CBZ.presidency?.seat?.()) return true;
    let kind = /shots-fired|shooting/.test(key) ? "shots" : /vehicular|hit-and-run/.test(key) ? "run" : /robbery|mugging|till grab|burglary|^robbery$/.test(key) ? "rob" : /carjack|boosting|^gta$|grand theft auto|grand-theft-police/.test(key) ? "car" : /bombing|planting-explosives|terror/.test(key) ? "bomb" : null;
    if (!kind) return false;
    if (kind === "run" && !d.dead) return false;                 // (the dead make it a story)
    const I = openInc(kind, q.x, q.z, { you: you });
    I.dirty = true; incidents();
    return true;
  }

  // One developing search. A HUD star alone has no witness, location,
  // charge, pursuit or outcome to report.
  const RUN = { on:false, stars:0, id:0, arrested:-1e9, escaped:-1e9, bounty:0, announced:0, army:false };
  function lastSeen(P) {
    const l = g.cityLastKnown, q = l && isFinite(l.x) && isFinite(l.z) ? l : P && P.pos ? P.pos : null;
    return q ? { x: q.x, z: q.z, name: districtAt(q.x, q.z) } : null;
  }
  function run(wv, P) {
    const cash = Math.floor(g.cityBounty || 0);
    if (cash < RUN.announced) RUN.announced = cash;
    if (wv <= 0 || !P || P.dead || g.dead || g.busted) { RUN.on = false; return; }
    if (!RUN.on) {
      RUN.on = true; RUN.id++; RUN.stars = 0; RUN.bounty = 0; RUN.army = false;
    }
    RUN.stars = Math.max(RUN.stars, wv);
    const soldiers = wv >= 5 && CBZ.armyHunt?.near?.() > 0;
    // A bounty persists between searches. Don't re-announce it for a
    // parking offence or claim reinforcements before they actually arrive.
    const reward = wv >= 3 && cash >= 10000 && cash > RUN.announced;
    if (!reward && !(soldiers && !RUN.army)) return;
    const L = lastSeen(P), at = L?.name ? " in " + L.name : "";
    const amount = "$" + cash.toLocaleString("en-US");
    const h = soldiers ? "Army joins police search" + at : amount + " reward offered for capture of suspect" + at;
    const sub = soldiers && cash ? "Reward for the suspect’s capture reaches " + amount : "";
    push(h, { sub, kind:"breaking", rank:1, cat:"CRIME", look:"police", at:L, tag:"run:" + RUN.id, phone:!RUN.bounty });
    RUN.bounty = cash; RUN.announced = cash; RUN.army = RUN.army || !!soldiers;
  }
  function evaded() {
    if (!RUN.on || RUN.stars < 2 || g.busted || g.escapedConvict || player()?.dead) return;
    RUN.on = false;
    const L = lastSeen(player()), id = suspectNow(L);
    const who = id ? id.fem ? "Woman" : "Man" : "Suspect";
    const at = L?.name ? " in " + L.name : "";
    const sub = RUN.bounty && g.cityBounty ? "The $" + Math.floor(g.cityBounty).toLocaleString("en-US") + " reward remains in effect" : "";
    push(who + " eludes police after search" + at, { sub, kind:"story", cat:"CRIME", look:"police", at:L, tag:"run:" + RUN.id });
  }
  function caught(d) {
    const P = player(), S = suspectNow(null), man = manWord(S), at = here(), jail = d && d.debt > 0;
    RUN.arrested = CLOCK; RUN.on = false; RUN.stars = 0;
    const L = P && P.pos ? { x: P.pos.x, z: P.pos.z } : null;
    if (!RUN.id) RUN.id++;
    RUN.wordAt = CLOCK;
    return push(cap(man) + " arrested" + (at ? " in " + at : ""), { kind: jail ? "breaking" : "story", rank: 0, cat: "CRIME", look: "police", sub: jail ? "Taken to County jail" : d && d.peaceful ? "He gave himself up. Fined and released" : "Fined and released", say: "Police have arrested " + man + (at ? " in " + at : "") + "." + (jail ? " He has been taken to County jail." : " He was fined and released."), here: (S && S.fem ? "She" : "He") + " is in custody. " + (jail ? "Police took " + (S && S.fem ? "her" : "him") + " to County jail." : (S && S.fem ? "She" : "He") + " was fined and released."), at: L, tag: "run:" + RUN.id, phone: false });
  }
  function escaped(d) {
    RUN.escaped = CLOCK;
    const P = player(), L = P && P.pos && g.mode === "city" ? { x: P.pos.x, z: P.pos.z } : null, S = suspectNow(null);
    return push("Prisoner breaks out of jail" + (here() ? " in " + here() : ""), { kind: "breaking", rank: 1, cat: "CRIME", look: "police", sub: S ? "Police are looking for " + manWord(S) : "Police are searching the area", say: "A prisoner has broken out of jail" + (here() ? " in " + here() : "") + "." + (S ? " Police are looking for " + manWord(S) + "." : " Police are searching the area."), here: "A prisoner broke out of jail near here. Police are searching the area.", at: L, key: "escape", hold: 120 });
  }

  /* ========================================================================
     4. THE CLOCK: what changed, looked at every two seconds. Which story is on
        is asked for by whoever shows one (city/television.js): a bulletin
        nobody watches does not turn.
     ======================================================================== */
  let pollAcc = 0;
  /* YESTERDAY'S PAPER IS STILL YESTERDAY'S PAPER: what has been on is kept with the life, with the age it had (a still from the
     scene is not: it would be most of the save) */
  let kept = null;                     // (the save is read in after this file)
  const slice = function () { return kept = CBZ.cityKeep("news", function () {
    return { v: 1, cur: N.stories.indexOf(N.cur), pushed: N.pushed, list: N.stories.map(function (s) { return Object.assign({}, s, { photo: typeof s.photo === "string" && s.photo.length < 200 ? s.photo : null, t: Math.round(s.t - CLOCK), who: typeof s.who === "string" ? s.who : null }); }) };
  }); };
  function paper() {
    const v = (kept || slice())(); if (v === undefined) return;
    N.stories = v && v.v === 1 ? v.list.map(function (s) { s.t += CLOCK; return s; }) : [];
    N.cur = v && N.stories[v.cur] || null; N.curAt = CLOCK; N.breakingUntil = 0; N.keys = Object.create(null); if (v) N.pushed = Math.max(N.pushed, v.pushed | 0);
  }
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    if (g.mode === "city" && CBZ.cityKeep) paper();
    pollAcc += dt;
    if (pollAcc >= POLL) { pollAcc = 0; try { poll(); } catch (e) {} }
  }
  if (typeof CBZ.onUpdate === "function") CBZ.onThird(48.5, tick);

  CBZ.news = {
    push: push, on: function (f) { if (typeof f === "function") HEAR.push(f); },
    event: event, connect: hook,
    where: districtAt, whereWords: function (x, z) { return casualtyAt(casualtyPlace(x, z), x, z, true); },      // (" in West End", " outside the White House")
    folds: folds,                   // he did it: the incident tells of it, and rings (killfeed.js)
    // how many he has killed round here so far, by the count the papers have
    toll: function (at) { let n = 0; for (const I of INC) if (I.you && CLOCK - I.t < 90 && Math.hypot(I.lx - at.x, I.lz - at.z) < SPREE) n = Math.max(n, I.dead); return n; },
    massHeadline: massHeadline,     // the words for a crowdstore.js casualty event
    wire: wire, statusLine: statusLine, evaded: evaded,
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
