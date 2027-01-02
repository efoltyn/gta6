/* ============================================================
   city/address.js — THE NATIONAL ADDRESS. The President takes over every
   television in the country and says what he says.

   OWNER: "You can do the thing presidents can do where you take over all TVs
   for a national address, and then you get to choose many options for what
   to say, like 'the other party is illegal'."

   WHAT EXISTED. presidency.js had an "address" order: it paid for airtime,
   moved approval a few points and wrote one line on the phone. The press
   secretary already walked in on a bad news day ("The networks will give you
   ten minutes tonight"), the whip rang before a vote, the phone's "Address
   the protests" called it. Nothing was said and no screen changed. Now the
   same order (every one of those callers) puts the President on the air:

   1. ON AIR. The press secretary (or the Chief) is beside you: "Cameras are
      ready, sir." You are at the Press Briefing Room lectern or behind the
      Resolute desk (walk to either and the verb is on it), or wherever the
      order found you. NEWS ONE cuts to the live feed on its one canvas, which
      is every TV in the world: you, the flag behind you, the lower third
      ADDRESS TO THE NATION and the line you just said.
   2. WHAT YOU SAY is a short run of statements (3 to 5). Four come up at a
      time as reply buttons (the conversation surface every president
      exchange uses; keys 1-4 or a tap). They are not a script: each is a
      VERB over a TARGET the world has right now —
        declare <party/group> illegal     blame <group/nation> for <event>
        praise <institution>              announce <policy order>
        threaten <nation>                 call supporters to <place>
        promise <thing>                   apologise for <your own act>
        declare martial law               declare the election stolen
        concede                           resign
      — the parties, groups and nations that exist, the stories NEWS ONE
      actually ran, the orders you actually gave.
   3. EVERY STATEMENT IS AN ACT. It goes through CBZ.politics.act(kind,
      {target, by, ideology, institution, ...}) — the one political model
      (city/politics.js) owns what it does to loyalty, Congress, the courts
      and the news. Until that file is loaded the act falls back to what the
      game already had: statecraft's force-used (tyranny feeds scandal feeds
      approval), presidency orders for the policy moves, the ban written on
      the world's politics record, and a court that answers by statecraft's
      legitimacy. No second approval or loyalty model lives here.
   4. THE COUNTRY WATCHES. People near a TV turn to it and cheer or boo by
      where they stand; a room with a crowd round its set erupts; a mob or the
      crowd at the Mansion answers (city/mob.js). "Call supporters to the
      Capitol" puts a real crowd on the street (mob.js), and in a refused
      election it is the crowd city/transfer.js marches.
   5. AFTER. NEWS ONE runs the reaction off the boldest thing said ("President
      declares Democrats illegal in national address") and Holler fills up.

   PUBLIC: CBZ.address = { begin(opts), choose(i), options(), end(), live(),
     statements(ctx), act(kind, o), model(), places(), audit() }.
   Bus (CBZ.presidency.emit): "address" {phase:"start"|"end", set, said[],
     headline, holler}, "address-statement" {verb, kind, target, line, result}.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.address) return;
  const g = CBZ.game || (CBZ.game = {});

  const MIN_SAID = 3, MAX_SAID = 5;
  const BEAT_GAP = 2.6;          // s between the line landing and the next options
  const WATCH_R = 11;            // m: who is watching a set
  const STAFF_R = 14;            // m: the staffer who says "Cameras are ready"

  // ---------------------------------------------------------------- small things
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function day() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  function h01(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : ((Math.sin(a * 12.9898 + b * 78.233 + s) * 43758.5453) % 1 + 1) % 1; }
  function hashStr(s) { s = String(s || ""); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function cap(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function surname(n) {
    const a = String(n || "").trim().split(/\s+/);
    const s = a[a.length - 1] || "";
    return /^(president|player|the|chief|sir)$/i.test(s) ? "" : s;
  }
  function Pz() { return CBZ.presidency || null; }
  function seat() { const p = Pz(); try { return p && p.seat ? p.seat() : null; } catch (e) { return null; } }
  function status() { const p = Pz(); try { return p && p.status ? p.status() || {} : {}; } catch (e) { return {}; } }
  function emit(evt, d) { const p = Pz(); if (p && p.emit) { try { p.emit(evt, d); } catch (e) {} } }
  function politicsRec() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; return (w && w.politics) || g.cityPolitics || null; }
  function player() { return CBZ.player || null; }
  function playerName() {
    const O = CBZ.officials;
    if (O && O.identityOf) { try { const i = O.identityOf("player"); if (i && i.name) return i.name; } catch (e) {} }
    return (g.playerName || (CBZ.player && CBZ.player.name)) || "the President";
  }
  function presTitle() { const sn = surname(playerName()); return sn ? "President " + sn : "The President"; }
  function news(h, o) { const N = CBZ.news; if (N && N.push) { try { return N.push(h, o || {}); } catch (e) {} } return false; }
  function approval() { const h = seat(); return h && h.rec && isFinite(h.rec.approval) ? h.rec.approval : 50; }

  // ============================================================
  //  §1  THE MODEL, READ. CBZ.politics owns parties, groups, institutions
  //  and their loyalty; until it is loaded the readers below fall back to
  //  names the game can stand behind and numbers other systems own.
  // ============================================================
  function Pol() { return CBZ.politics || null; }
  function listOf(v) {
    if (!v) return [];
    if (typeof v === "function") { try { v = v(); } catch (e) { return []; } }
    if (Array.isArray(v)) return v;
    if (typeof v === "object") return Object.keys(v).map(function (k) { return Object.assign({ id: k }, v[k]); });
    return [];
  }
  // the two parties of Congress (politics.js: R and D, the President's own
  // party is congress().presParty)
  const PARTIES = {
    R: { id: "R", name: "Republicans", short: "Republican", color: "red" },
    D: { id: "D", name: "Democrats", short: "Democratic", color: "blue" },
  };
  // how each ideology dresses on the street (city/mob.js)
  const IDEO_COLOR = { com: 0xb01e1e, soc: 0xd2506a, dem: 0x1f4fa8, lib: 0xd9a51e, rep: 0xb3262c, ana: 0x1a1a1a, nazi: 0x2b2b2b, nat: 0x23365e, fas: 0x151515, mon: 0x4a2466 };
  const IDEO_PARTY = { rep: "R", lib: "R", nat: "R", fas: "R", nazi: "R", mon: "R", dem: "D", soc: "D", com: "D", ana: "D" };
  function S() { return g.addressState || (g.addressState = { myParty: null, said: [], orders: [], acts: [], last: null, count: 0 }); }
  function congress() { const P = Pol(); try { return P && P.congress ? P.congress() : null; } catch (e) { return null; } }
  function parties() {
    const C = congress();
    let mine = C && C.presParty;
    if (!mine) {
      const st = S();
      if (!st.myParty) st.myParty = hashStr(String(CBZ.seed || g.seed || 1)) % 2 ? "R" : "D";
      mine = st.myParty;
    }
    const banned = {};
    if (C && Array.isArray(C.banned)) C.banned.forEach(function (k) { banned[k] = 1; });
    const pb = (politicsRec() && politicsRec().banned) || {};
    return ["R", "D"].map(function (k) {
      const P = PARTIES[k];
      return { id: k, name: P.name, short: P.short, color: P.color, mine: k === mine, banned: !!banned[k] || !!(pb[k] && !pb[k].blocked), seats: C ? C.seats[k] : null };
    });
  }
  function myParty() { const L = parties(); for (let i = 0; i < L.length; i++) if (L[i].mine) return L[i]; return L[0]; }
  function rivalParty() { const L = parties(); for (let i = 0; i < L.length; i++) if (!L[i].mine) return L[i]; return null; }
  // the people of the country, by what they believe: politics.js's eight
  // ideologies (share, loyalty to the President). Without the model, the
  // same nine with the President's approval as everyone's loyalty.
  const IDEO_FALLBACK = [["com", "Communists", 0.04], ["soc", "Socialists", 0.14], ["dem", "Democrats", 0.29], ["lib", "Libertarians", 0.06], ["rep", "Republicans", 0.23], ["ana", "Anarchists", 0.03], ["nazi", "Neo-Nazis", 0.02], ["nat", "Nationalists", 0.11], ["fas", "Fascists", 0.05], ["mon", "Monarchists", 0.03]];
  function groups() {
    const P = Pol();
    let L = [];
    if (P && P.groups) { try { L = P.groups() || []; } catch (e) { L = []; } }
    const mine = myParty().id;
    if (!L.length) {
      const a = approval();
      L = IDEO_FALLBACK.map(function (q) { return { id: q[0], name: q[1], share: q[2], loyalty: clamp(a + (IDEO_PARTY[q[0]] === mine ? 10 : -10), 0, 100) }; });
    }
    return L.map(function (q) {
      return { id: q.id, name: q.name || cap(q.id), share: isFinite(q.share) ? +q.share : 0.1, people: q.people || null,
        party: IDEO_PARTY[q.id] || null, loyalty: isFinite(q.loyalty) ? +q.loyalty : approval(), banned: !!q.banned, color: IDEO_COLOR[q.id] != null ? IDEO_COLOR[q.id] : null };
    });
  }
  // the services (politics.js: police, Army, Bureau, Agency, Secret Service)
  function institutions() {
    const P = Pol();
    let L = [];
    if (P && P.institutions) { try { L = P.institutions() || []; } catch (e) { L = []; } }
    if (L.length) return L.map(function (q) { return { id: q.id, name: q.name || cap(q.id), loyalty: isFinite(q.loyalty) ? +q.loyalty : 50 }; });
    const PS = CBZ.presidentStaff;
    const loy = function (role) { try { return PS && PS.loyalty ? PS.loyalty(role) : 60; } catch (e) { return 60; } };
    return [
      { id: "army", name: "The Army", loyalty: loy("general") },
      { id: "police", name: "The police", loyalty: loy("police") },
      { id: "fbi", name: "The Bureau", loyalty: loy("bureau") },
    ];
  }
  function nations() {
    const h = seat();
    const out = [];
    const L = CBZ.polity && CBZ.polity.list ? CBZ.polity.list("country") : [];
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || !c.name || (h && c.id === h.id)) continue; out.push({ id: c.id, name: c.name }); }
    return out;
  }
  // what happened lately, from what NEWS ONE actually ran
  function events() {
    const N = CBZ.news, out = [];
    let st = [];
    try { st = N && N.stories ? N.stories() : []; } catch (e) { st = []; }
    const seen = {};
    for (let i = st.length - 1; i >= 0 && out.length < 4; i--) {
      const s = st[i]; if (!s || !s.h) continue;
      const lc = s.h.toLowerCase();
      let label = null;
      if (/attack|bomb|terror|gunmen/.test(lc)) label = "the attack";
      else if (/airstrike|missile|war/.test(lc)) label = "the war";
      else if (/riot|break through|police line|force their way/.test(lc)) label = "the violence";
      else if (/murder|shooting|dead|killed/.test(lc)) label = "the killings";
      else if (/robbed|heist|crime|manhunt/.test(lc)) label = "the crime wave";
      else if (/tsunami|quake|volcano|fire|flood|tornado/.test(lc)) label = "the disaster";
      else if (/loses the election|election|vote|count/.test(lc)) label = "the election";
      else if (/protest|march|crowd/.test(lc)) label = "the unrest";
      else if (/index|stocks|prices|tax/.test(lc)) label = "the economy";
      if (label && !seen[label]) { seen[label] = 1; out.push({ label: label, from: s.h }); }
    }
    const T = CBZ.transfer && CBZ.transfer.state ? CBZ.transfer.state() : null;
    if (T && T.phase && T.phase !== "idle" && !seen["the election"]) out.unshift({ label: "the election", from: "the count" });
    if (!out.length) out.push({ label: "the state of this country", from: null });
    return out;
  }
  /* BEFORE CITY HALL: its gate where it has grounds of its own (govcomplex.js), else the pavement before its street door
     (a town whose hall is a house in the row: Juniper, src/frontier). { x, z, face: towards it } | null */
  CBZ.cityHallFront = function () {
    const c = complex("cityhall"); if (c && c.gate) return { x: c.gate.x, z: c.gate.z, face: Math.atan2(c.cx - c.gate.x, c.cz - c.gate.z), site: c };
    const A = CBZ.city && CBZ.city.arena, l = ((A && A.lots) || []).filter(function (q) { return q && q.kind === "cityhall" && !q.demolished && q.building && q.building.door; })[0]; if (!l) return null;
    const d = l.building.door, nx = d.nx || 0, nz = d.nz || 0, k = nx * (l.cx - d.x) + nz * (l.cz - d.z) < 0 ? 1 : -1;      // (away from the house)
    return { x: d.x + nx * k * 4, z: d.z + nz * k * 4, face: Math.atan2(l.cx - d.x, l.cz - d.z), lot: l };
  };
  // the places a President can send people to
  function complex(id) { const L = CBZ.govComplexes; if (Array.isArray(L)) for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i]; return null; }
  function places() {
    const out = [];
    const T = CBZ.transfer;
    const cp = T && T.capitolPlan ? T.capitolPlan() : null;
    if (cp) out.push({ id: "capitol", name: "the Capitol", at: cp.muster, face: cp.face, route: cp.route, plan: cp });
    const m = complex("execmansion");
    // the Mansion's crowd stands in the pen across from the gate, behind the
    // racks (city/perimeter.js), never on the grounds
    const pen = m && CBZ.perimeter ? CBZ.perimeter.pen("execmansion") : null;
    if (pen) out.push({ id: "mansion", name: "the White House", at: { x: pen.at.x, z: pen.at.z }, face: pen.face });
    else if (m && m.gate) {
      const n = Math.hypot(m.gate.x - m.cx, m.gate.z - m.cz) || 1, ux = (m.gate.x - m.cx) / n, uz = (m.gate.z - m.cz) / n;
      out.push({ id: "mansion", name: "the White House", at: { x: m.gate.x + ux * 22, z: m.gate.z + uz * 22 }, face: Math.atan2(-ux, -uz) });
    }
    const ch = CBZ.cityHallFront();
    if (ch) out.push({ id: "cityhall", name: "City Hall", at: { x: ch.x, z: ch.z }, face: ch.face });
    return out;
  }
  function model() {
    return { parties: parties(), groups: groups(), institutions: institutions(), nations: nations(), events: events(), places: places().map(function (p) { return { id: p.id, name: p.name }; }) };
  }

  // ============================================================
  //  §2  THE ACT. One door into the political model.
  // ============================================================
  // act(kind, o): kind is the statement's act ("ban", "blame", "praise",
  // "threaten", "rally", "promise", "apologise", "martial-law",
  // "election-stolen", "resign", "concede", "policy" ...). With the political
  // model loaded it becomes that model's grammar: a person verb (ban, insult,
  // praise, threaten), an order (through the presidency, which prices it
  // there), or a policy move. Without it, the fallback below.
  const PROMISE_VEC = { jobs: { welfare: 0.05 }, safety: { police: 0.04 }, taxes: { taxes: -0.05 }, peace: { war: -0.06 }, elections: { liberty: 0.05 } };
  const SORRY_VEC = { curfew: { police: -0.05, liberty: 0.05 }, martial: { police: -0.08, liberty: 0.08 }, taxup: { taxes: -0.05 }, crackdown: { police: -0.06, liberty: 0.06 },
    ban: { liberty: 0.06 }, strike: { war: -0.06 }, nuke: { war: -0.1 }, war: { war: -0.08 }, emergency: { liberty: 0.08 } };
  function tid(t) { return t && typeof t === "object" ? (t.id != null ? t.id : t.name) : t; }
  function politicsAct(P, kind, o) {
    const t = tid(o.target), hl = o.headline || null;
    const base = { by: "self", news: true, headline: hl };
    switch (kind) {
      case "ban": return P.act("ban", Object.assign(base, { target: t }));
      case "blame": return P.act("insult", Object.assign(base, { target: t, how: "blame" }));
      case "praise": return P.act("praise", Object.assign(base, { target: t, institution: o.institution || t }));
      case "threaten": return P.act("threaten", Object.assign(base, { target: t }));
      case "election-stolen": return P.act("insult", Object.assign(base, { target: tid(o.rival) || "D", how: "stolen", scale: 2 }));
      case "rally": return P.act("policy", Object.assign(base, { verbWord: "rally", vec: { nation: 0.04, liberty: -0.02 } }));
      case "promise": return P.act("policy", Object.assign(base, { verbWord: "promise", vec: PROMISE_VEC[t] || {} }));
      case "apologise": return P.act("policy", Object.assign(base, { verbWord: "apologise", vec: SORRY_VEC[t] || { liberty: 0.03 } }));
      // the count, answered: refusing it is an attack on the other party's win,
      // conceding it is a courtesy to them (transfer.js tells the news itself)
      case "refuse-concede": return P.act("insult", Object.assign(base, { target: (rivalParty() || {}).id || "D", how: "refuses to concede", news: false, headline: null }));
      case "concede": return P.act("praise", Object.assign(base, { target: (rivalParty() || {}).id || "D", how: "concedes", news: false, headline: null }));
      case "martial-law": { const r = press("martial"); return r && r.ok ? r : press("emergency"); }
      case "crisis": {
        const res = P.act("policy", Object.assign(base, { verbWord: o.verbWord || "crisis", vec: o.vec || {} }));
        if (o.scandal) {
          const pr = politicsRec();
          if (pr) pr.scandal = clamp((+pr.scandal || 0) + o.scandal, 0, 100);
        }
        if (o.shock && seat() && CBZ.approvalShock) { try { CBZ.approvalShock(seat().id, o.shock); } catch (e) {} }
        return res;
      }
      case "policy": return o.order ? press(o.order) : { ok: false, why: "No order." };
      case "resign": return fallbackAct("resign", o);
      default: return P.act(kind, Object.assign(base, o));
    }
  }
  function act(kind, o) {
    o = Object.assign({ by: "president", via: "address" }, o || {});
    const P = Pol();
    if (P && typeof P.act === "function" && seat()) {
      let r = null;
      try { r = politicsAct(P, kind, o); } catch (e) { r = { ok: false, why: String((e && e.message) || e) }; }
      r = r || { ok: true };
      // a kind the model has no word for (concede, refuse) is still the act it is
      if (r.ok === false && /unknown act|no seat/.test(String(r.why || ""))) r = fallbackAct(kind, o);
      if (r.ok !== false) recordAct(kind, o, "politics");
      return Object.assign({ via: "politics" }, r);
    }
    const r = fallbackAct(kind, o);
    if (r.ok !== false) recordAct(kind, o, "fallback");
    return Object.assign({ via: "fallback" }, r);
  }
  function recordAct(kind, o, via) {
    const s = S();
    s.acts.push({ kind: kind, target: o.target ? (o.target.id || o.target.name || o.target) : null, day: day(), via: via });
    if (s.acts.length > 24) s.acts.shift();
  }
  function forceUsed(n, why) { if (CBZ.gov && CBZ.gov.forceUsed) { try { CBZ.gov.forceUsed(n, why); } catch (e) {} } }
  function press(key) { const p = Pz(); if (!p || !p.press) return { ok: false, why: "No presidency." }; try { return p.press(key) || { ok: false }; } catch (e) { return { ok: false, why: "Refused." }; } }
  function legitimacy() { try { return CBZ.gov && CBZ.gov.legitimacy ? CBZ.gov.legitimacy() : 0.5; } catch (e) { return 0.5; } }
  const LATER = [];
  function later(secs, fn) { LATER.push({ t: CLOCK + secs, fn: fn }); }
  // WHAT THE GAME ALREADY HAD, used while politics.js is not loaded. Every
  // number moved here belongs to another system: tyranny (statecraft), the
  // orders (presidency), the seat (polity), the world's politics record.
  function fallbackAct(kind, o) {
    const pol = politicsRec();
    const t = o.target || {};
    switch (kind) {
      case "ban": {
        if (!t.id) return { ok: false, why: "Ban whom?" };
        if (pol) {
          pol.banned = pol.banned || {};
          pol.banned[t.id] = { day: day(), name: t.name || t.id, blocked: false };
        }
        forceUsed(14, "ban " + (t.name || t.id));
        // the courts answer by the legitimacy the country still grants you
        const L = legitimacy(), gov = (seat() && seat().rec && seat().rec.govType) || "democracy";
        if (gov === "democracy" || gov === "republic" || L < 0.55) {
          later(18, function () {
            const b = pol && pol.banned && pol.banned[t.id];
            if (!b || b.blocked) return;
            b.blocked = true;
            news("Supreme Court blocks the ban on the " + (t.name || t.id), { kind: "breaking", cat: "POLITICS", sub: "The justices say it's unconstitutional" });
            emit("court", { kind: "ban-blocked", target: t.id, headline: "Supreme Court blocks the ban on the " + (t.name || t.id), holler: [{ kind: "press", text: "The Supreme Court has blocked the ban." }] });
          });
        }
        return { ok: true, banned: t.id };
      }
      case "martial-law": {
        const r = press("martial");
        if (!r.ok) { const r2 = press("emergency"); return r2.ok ? { ok: true, order: "emergency" } : { ok: false, why: r.why || r2.why }; }
        return { ok: true, order: "martial" };
      }
      case "crisis": {
        const pol = Pol(), res = pol && pol.act("policy", { by: "self", news: true, headline: o.headline || null, verbWord: o.verbWord || "crisis", vec: o.vec || {} });
        if (o.scandal) {
          const pr = politicsRec();
          if (pr) pr.scandal = clamp((+pr.scandal || 0) + o.scandal, 0, 100);
        }
        if (o.shock && seat() && CBZ.approvalShock) { try { CBZ.approvalShock(seat().id, o.shock); } catch (e) {} }
        return res;
      }
      case "policy": return o.order ? press(o.order) : { ok: false, why: "No order." };
      case "resign": {
        const h = seat(); if (!h) return { ok: false, why: "You're not in office." };
        const rec = h.rec;
        rec.office.holder = rec.office.deputy || null;
        rec.office.deputy = null;
        if (!rec.office.holder) rec.vacuum = day();
        return { ok: true, resigned: true };
      }
      case "election-stolen": forceUsed(6, "stolen election claim"); return { ok: true };
      case "threaten": forceUsed(2, "threat"); return { ok: true };
      case "blame": return { ok: true };
      case "praise": return { ok: true };
      case "promise": return { ok: true };
      case "apologise": { if (pol && pol.scandal > 0) pol.scandal = clamp(pol.scandal - 4, 0, 100); return { ok: true }; }
      case "rally": return { ok: true };
      case "crisis": {
        if (pol && o.scandal) pol.scandal = clamp((+pol.scandal || 0) + o.scandal, 0, 100);
        if (o.shock && seat() && CBZ.approvalShock) { try { CBZ.approvalShock(seat().id, o.shock); } catch (e) {} }
        if (o.force) forceUsed(o.force, o.verbWord || "crisis");
        return { ok: true };
      }
      case "concede": return { ok: true };
      default: return { ok: true };
    }
  }

  // ============================================================
  //  §3  THE GRAMMAR. A statement is a verb over a target the world has.
  //  pleases: whose people cheer it ("mine", "theirs", "all", "none")
  //  heat: how big a story it is (the headline is the hottest thing said)
  // ============================================================
  function the(n) { return /^(the |a |an )/i.test(n) ? n : "the " + n; }
  function polName(n) { return String(n || "").replace(/^the /i, ""); }
  const PROMISES = [
    { id: "jobs", label: "Promise jobs", say: "Everybody who wants a job is going to get one, starting this month." },
    { id: "safety", label: "Promise safety", say: "Nobody should be afraid to walk home at night, and I'm going to make sure of that." },
    { id: "taxes", label: "Promise tax cuts", say: "I'm going to lower your taxes. That's a promise." },
    { id: "peace", label: "Promise peace", say: "I'm going to end this war and bring our troops home." },
    { id: "elections", label: "Promise a vote", say: "We're going to have an election, and every vote will count." },
  ];
  const POLICIES = [
    { order: "curfew", label: "Order curfew", say: "Starting tonight, there's a curfew. Please stay home after dark." },
    { order: "taxdown", label: "Cut taxes", say: "I'm cutting your taxes, starting tomorrow." },
    { order: "taxup", label: "Raise taxes", say: "I'm raising taxes. I know nobody wants to hear that, but we need the money." },
    { order: "police", label: "Fund police", say: "I'm putting more police on the streets, starting tonight." },
    { order: "amnesty", label: "Grant amnesty", say: "I'm granting an amnesty. You can come home, and you won't be arrested." },
    { order: "guard", label: "Call the Guard", say: "I've called in the National Guard to keep people safe." },
    { order: "wall", label: "Build the wall", say: "We're building the wall, all of it." },
  ];
  const APOLOGY = {
    curfew: "the curfew", martial: "the soldiers on our streets", taxup: "the tax rise", crackdown: "the crackdown",
    strike: "the airstrike", nuke: "what I did with that weapon", emergency: "the emergency powers", war: "the war",
    ban: "the ban",
  };
  // which orders the presidency would take right now (its own gates)
  function orderGates() {
    const p = Pz(), out = {};
    let L = null;
    try { L = p && p.buttons ? p.buttons() : null; } catch (e) { L = null; }
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].key) out[L[i].key] = !!L[i].ok;
    return out;
  }
  function statements(ctx) {
    ctx = ctx || {};
    const out = [];
    const gates = orderGates();
    const pressOk = function (key) { return gates ? !!gates[key] : true; };
    const me = myParty(), rv = rivalParty();
    const T = CBZ.transfer && CBZ.transfer.state ? CBZ.transfer.state() : null;
    const lost = !!(T && (T.phase === "lost" || T.phase === "refused" || T.phase === "session"));
    const st = status();
    const ev = events();
    const recentAttack = !!(st.threat && (st.threat.armed || st.threat.members > 0)) || ev.some(function (e) { return e.label === "the attack"; });
    const said = ctx.said || [];
    const usedVerb = {};
    for (let i = 0; i < said.length; i++) usedVerb[said[i].verb + ":" + (said[i].tid || "")] = 1;
    const push = function (s) { if (!usedVerb[s.verb + ":" + (s.tid || "")]) out.push(s); };
    // ---- the army has his house, and he is heard for the first time (city/presrun.js)
    if (CBZ.presRun && CBZ.presRun.words) { const W = CBZ.presRun.words(); for (let i = 0; i < W.length; i++) push(W[i]); }
    // ---- the live national controversy (president_public.js)
    const PP = CBZ.presidentPublic;
    const CR = PP && typeof PP.crisis === "function" ? (function () { try { return PP.crisis(); } catch (e) { return null; } })() : null;
    if (CR && Array.isArray(CR.addrStmts)) {
      for (let i = 0; i < CR.addrStmts.length; i++) {
        const cs = CR.addrStmts[i];
        push({
          verb: cs.verb || ("crisis" + i), kind: "crisis", tid: CR.id + ":" + cs.side,
          target: { kind: "crisis", id: CR.id, name: CR.title },
          crisisId: CR.id, crisisSide: cs.side, angerDelta: cs.anger || 0,
          vec: cs.vec || {}, scandal: cs.scandal || 0, shock: cs.shock || 0, force: cs.force || 0,
          verbWord: cs.verbWord || CR.id,
          label: cs.label, line: cs.line, pleases: cs.pleases || "mine", heat: cs.heat || 5, w: 7.2,
          headline: cs.headline,
        });
      }
    }
    // ---- declare <party / group> illegal
    if (rv && !rv.banned) push({ verb: "ban", kind: "ban", tid: rv.id, target: { kind: "party", id: rv.id, name: rv.name },
      label: rv.name + " illegal", line: "The " + rv.name + " are an illegal organization. As of tonight, they're banned.",
      pleases: "mine", heat: 5, w: lost ? 7 : 2.5, headline: "President declares " + rv.name + " illegal in national address" });
    // any ideology the country has: the colder it is to you, the likelier
    const GR = groups().filter(function (q) { return !q.banned && q.share <= 0.16; });
    GR.sort(function (a, b) { return a.loyalty - b.loyalty; });
    for (let i = 0; i < GR.length && i < 3; i++) {
      const q = GR[i];
      push({ verb: "ban", kind: "ban", tid: q.id, target: { kind: "group", id: q.id, name: q.name },
        label: q.name + " illegal", line: "The " + q.name + " are banned in this country. As of tonight.",
        pleases: q.party === me.id ? "theirs" : "mine", heat: 4, w: clamp((50 - q.loyalty) / 12, 0.3, 3),
        headline: "President bans the " + q.name + " in national address" });
    }
    // ---- blame <group / nation / party> for <event>
    const blameable = [];
    if (rv) blameable.push({ kind: "party", id: rv.id, name: "the " + rv.name });
    const N = nations();
    if (N.length) blameable.push({ kind: "nation", id: N[0].id, name: N[0].name });
    if (GR.length) blameable.push({ kind: "group", id: GR[0].id, name: "the " + GR[0].name });
    if (recentAttack) blameable.unshift({ kind: "group", id: "cell", name: "the cell" });
    for (let i = 0; i < ev.length && i < 2; i++) {
      for (let j = 0; j < blameable.length && j < 2; j++) {
        const b = blameable[(i + j) % blameable.length], e = ev[i];
        push({ verb: "blame", kind: "blame", tid: b.id + ":" + e.label, target: { kind: b.kind, id: b.id, name: b.name }, event: e.label,
          label: "Blame " + polName(b.name) + (e.from ? " for " + e.label : ""), line: e.from ? cap(e.label) + " is on " + b.name + ". They did this to you." : cap(b.name) + (b.kind === "nation" ? " has" : " have") + " been working against this country, and it stops tonight.",
          pleases: b.kind === "party" ? "mine" : "all", heat: b.kind === "nation" ? 3 : 2, w: (e.label === "the election" && b.kind === "party") ? 7 : (e.label === "the attack" ? 6 : 2.5),
          headline: "President blames " + polName(b.name) + (e.from ? " for " + e.label : "") });
      }
    }
    // ---- praise <institution>
    const I = institutions();
    for (let i = 0; i < I.length; i++) {
      const q = I[i];
      if (q.id === "press" || q.id === "courts") continue;
      push({ verb: "praise", kind: "praise", tid: q.id, target: { kind: "institution", id: q.id, name: q.name }, institution: q.id,
        label: "Praise " + polName(q.name), line: "I want to thank " + q.name + ". They've never let this country down.",
        pleases: "all", heat: 1, w: (recentAttack && (q.id === "army" || q.id === "police")) ? 4 : (lost && (q.id === "army" || q.id === "guard") ? 4 : 1.5),
        headline: "President praises " + polName(q.name) });
    }
    // ---- announce <policy order> — a real order, through the presidency
    for (let i = 0; i < POLICIES.length; i++) {
      const p = POLICIES[i];
      if (!pressOk(p.order)) continue;
      push({ verb: "announce", kind: "policy", tid: p.order, order: p.order, target: { kind: "policy", id: p.order, name: p.label },
        label: p.label, line: p.say, pleases: p.order === "taxup" || p.order === "curfew" ? "none" : p.order === "amnesty" ? "theirs" : "mine", heat: 2,
        w: (p.order === "curfew" || p.order === "guard") && recentAttack ? 4 : p.order === "taxdown" && approval() < 45 ? 3.5 : 1.4,
        headline: "President announces " + p.label.replace(/^(Announce|Fund|Call out) /, "").toLowerCase() });
    }
    // ---- threaten <nation>
    for (let i = 0; i < N.length && i < 2; i++) {
      push({ verb: "threaten", kind: "threaten", tid: N[i].id, target: { kind: "nation", id: N[i].id, name: N[i].name },
        label: "Threaten " + N[i].name, line: N[i].name + ", this is a warning. If you attack us, you'll regret it.",
        pleases: "mine", heat: 3, w: recentAttack ? 3.5 : 1.6, headline: "President threatens " + N[i].name });
    }
    // ---- call supporters to <place>
    const PL = places();
    for (let i = 0; i < PL.length; i++) {
      const p = PL[i];
      push({ verb: "rally", kind: "rally", tid: p.id, target: { kind: "place", id: p.id, name: p.name }, place: p.id,
        label: "Call supporters to " + p.name, line: "I'm asking all of you to come to " + p.name + ". Be there, and be loud!",
        pleases: "mine", heat: p.id === "capitol" && lost ? 5 : 2, w: p.id === "capitol" && lost ? 9 : (p.id === "mansion" ? 1.6 : 1.0),
        headline: "President calls supporters to " + p.name });
    }
    // ---- promise <thing>
    for (let i = 0; i < PROMISES.length; i++) {
      const p = PROMISES[i];
      push({ verb: "promise", kind: "promise", tid: p.id, target: { kind: "promise", id: p.id, name: p.label }, label: p.label, line: p.say,
        pleases: "all", heat: 1, w: approval() < 45 ? 2.4 : 1.6, headline: "President " + p.label.toLowerCase().replace("promise", "promises") });
    }
    // ---- apologise for <your own act>
    const acted = S().orders.concat(S().acts.map(function (a) { return a.kind === "ban" ? "ban" : null; })).filter(Boolean);
    for (let i = acted.length - 1, k = 0; i >= 0 && k < 2; i--) {
      const key = acted[i]; const what = APOLOGY[key];
      if (!what) continue;
      k++;
      push({ verb: "apologise", kind: "apologise", tid: key, target: { kind: "act", id: key, name: what },
        label: "Apologise for " + what.replace(/^the /, ""), line: "I was wrong about " + what + ", and I'm sorry.", pleases: "theirs", heat: 3,
        w: approval() < 40 ? 3.2 : 1.5, headline: "President apologises for " + what });
    }
    // ---- the big ones
    push({ verb: "martial", kind: "martial-law", tid: "", target: { kind: "nation", id: "home", name: "the country" },
      label: "Declare martial law", line: "As of midnight, this country is under martial law.", pleases: "none", heat: 6,
      w: lost ? 3 : recentAttack ? 2.2 : 0.4, headline: "President declares martial law" });
    if (lost || (st.election && st.election.voteDay != null)) {
      push({ verb: "stolen", kind: "election-stolen", tid: "", target: { kind: "election", id: "election", name: "the election" },
        rival: rv ? rv.id : null,
      label: "The election was stolen", line: "This election was stolen! We won it, and we're not going to let them take it from us!",
        pleases: "mine", heat: 6, w: lost ? 10 : 0.6, headline: "President says the election was stolen" });
    }
    if (lost) push({ verb: "concede", kind: "concede", tid: "", target: { kind: "election", id: "election", name: "the election" },
      label: "Concede", line: "The people have spoken. I've congratulated the winner, and I'll help make this a peaceful transition.",
      pleases: "theirs", heat: 5, w: 2.5, headline: "President concedes in national address" });
    push({ verb: "resign", kind: "resign", tid: "", target: { kind: "office", id: "presidency", name: "the presidency" },
      label: "Resign", line: "I'm resigning as President, effective at noon tomorrow.", pleases: "theirs", heat: 7,
      w: approval() < 25 ? 1.2 : 0.25, headline: "President resigns in national address" });
    return out;
  }
  // four at a time: the three likeliest (no verb twice), and after three
  // statements "Good night" is the fourth
  function pickOptions(said, beat) {
    const all = statements({ said: said });
    const scored = all.map(function (s, i) { return { s: s, v: s.w * (0.75 + 0.5 * h01(day() + beat * 7, i, hashStr(s.verb + s.tid) & 0xffff)) }; });
    scored.sort(function (a, b) { return b.v - a.v; });
    const out = [], verbs = {};
    for (let i = 0; i < scored.length && out.length < (said.length >= MIN_SAID ? 3 : 4); i++) {
      const s = scored[i].s;
      if (verbs[s.verb]) continue;
      verbs[s.verb] = 1; out.push(s);
    }
    if (said.length >= MIN_SAID) out.push({ verb: "end", label: "End speech", line: "Good night, and God bless this country." });
    return out;
  }

  // ============================================================
  //  §4  ON AIR — real broadcast crew (tripod cameras, studio softboxes,
  //  blinking ON-AIR tally LEDs, camera operator, press room reactions)
  // ============================================================
  let CLOCK = 0;
  const A = { live: false, set: null, said: [], opts: null, beat: 0, waitT: 0, phase: null, staff: null, token: 0, startedAt: 0, reactT: 0 };
  const CREW = { group: null, job: null, want: [], askT: 0, peds: [], tallies: [], flashes: [], flashT: 0 };
  function arenaRoot() { const ar = CBZ.city && CBZ.city.arena; return (ar && ar.root) || null; }
  function cmat(hex, o) {
    if (CBZ.cmat) { try { return CBZ.cmat(hex, o); } catch (e) {} }
    return new THREE.MeshLambertMaterial({ color: hex, emissive: (o && o.emissive) || 0, emissiveIntensity: (o && o.ei) || 1 });
  }
  function makeCameraRig(x, y, z, yaw) {
    const g0 = new THREE.Group();
    g0.position.set(x, y, z);
    g0.rotation.y = yaw;
    const black = cmat(0x1b1e24), metal = cmat(0x464c56), glass = cmat(0x112030, { emissive: 0x0b2540, ei: 0.5 });
    // tripod legs splayed to the floor
    const legG = new THREE.CylinderGeometry(0.016, 0.014, 1.38, 6);
    for (let k = 0; k < 3; k++) {
      const a = k * (Math.PI * 2 / 3) + 0.5;
      const leg = new THREE.Mesh(legG, metal);
      leg.position.set(Math.sin(a) * 0.24, 0.66, Math.cos(a) * 0.24);
      leg.rotation.z = -Math.sin(a) * 0.28;
      leg.rotation.x = Math.cos(a) * 0.28;
      g0.add(leg);
    }
    // tripod head + broadcast camera body
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.18), metal);
    head.position.set(0, 1.32, 0); g0.add(head);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.44), black);
    body.position.set(0, 1.48, 0); g0.add(body);
    // matte box & telephoto barrel pointed along +z (toward speaker)
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.062, 0.24, 10), metal);
    lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.47, 0.28); g0.add(lens);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 0.08), black);
    hood.position.set(0, 1.47, 0.41); g0.add(hood);
    const glassM = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.02, 10), glass);
    glassM.rotation.x = Math.PI / 2; glassM.position.set(0, 1.47, 0.40); g0.add(glassM);
    // viewfinder on rear + top boom handle
    const vf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.08), black);
    vf.position.set(-0.08, 1.56, -0.22); g0.add(vf);
    // bright red ON-AIR tally LED on top front
    const tallyMat = new THREE.MeshBasicMaterial({ color: 0xff2424 });
    const tally = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.045), tallyMat);
    tally.position.set(0, 1.62, 0.22); g0.add(tally);
    CREW.tallies.push(tallyMat);
    return g0;
  }
  function makeLightStand(x, y, z, yaw) {
    const g0 = new THREE.Group();
    g0.position.set(x, y, z);
    g0.rotation.y = yaw;
    const metal = cmat(0x3a3f47), black = cmat(0x1a1c20);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 2.05, 6), metal);
    pole.position.set(0, 1.02, 0); g0.add(pole);
    for (let k = 0; k < 3; k++) {
      const a = k * (Math.PI * 2 / 3);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.42), metal);
      foot.position.set(Math.sin(a) * 0.19, 0.08, Math.cos(a) * 0.19);
      foot.rotation.y = a; g0.add(foot);
    }
    // softbox housing + warm glowing diffuser facing +z
    const boxH = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.38, 0.18), black);
    boxH.position.set(0, 2.05, 0); boxH.rotation.x = 0.22; g0.add(boxH);
    const diffMat = new THREE.MeshBasicMaterial({ color: 0xfff3d4 });
    const diff = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.32), diffMat);
    diff.position.set(0, 2.03, 0.095); diff.rotation.x = 0.22; g0.add(diff);
    CREW.flashes.push(diffMat);
    return g0;
  }
  // the men at the rigs: each at his place once the rigs stand and nobody sees him come
  function wantCrewPed(x, y, z, face, job) { CREW.want.push({ x: x, y: y, z: z, face: face, job: job }); }
  function postWanted() {
    if (CREW.job && !CREW.job.done) return;
    for (let i = CREW.want.length - 1; i >= 0; i--) {
      const w = CREW.want[i];
      if (CBZ.leave && !CBZ.leave.unseen(w)) continue;
      CREW.want.splice(i, 1); postCrewPed(w.x, w.y, w.z, w.face, w.job);
    }
  }
  function postCrewPed(x, y, z, face, job) {
    if (!CBZ.cityPostNpc) return null;
    let ped = null;
    try {
      ped = CBZ.cityPostNpc(x, z, {
        job: job || "camera operator", archetype: "worker", armed: false, aggr: 0.01, wealth: 0.5,
        pin: true, floorY: y, face: face, outfit: 0x22262e, src: "address:crew",
      });
    } catch (e) { ped = null; }
    if (ped) {
      ped.organization = "state"; ped._stateStaff = true; ped._iOnly = true; ped._addrCrew = true;
      CREW.peds.push(ped);
    }
    return ped;
  }
  // the rigs go when nobody looks at them and the crew walks off (`now`: the world is going, at once)
  function dropCrew(now) {
    if (CREW.job) { CREW.job.off(); CREW.job = null; }
    CREW.want.length = 0;
    if (CREW.group) {
      const grp = CREW.group;
      const away = function () {
        grp.traverse(function (o) {
          if (!o.isMesh) return;
          if (o.geometry && !o.geometry._shared) { try { o.geometry.dispose(); } catch (e) {} }
          if (o.material && !o.material._shared) { try { o.material.dispose(); } catch (e) {} }
        });
        if (grp.parent) grp.parent.remove(grp);
      };
      if (now || !grp.parent || !CBZ.unseen) away(); else CBZ.unseen(grp, away);
      CREW.group = null;
    }
    CREW.tallies.length = 0; CREW.flashes.length = 0; CREW.flashT = 0;
    for (let i = 0; i < CREW.peds.length; i++) {
      const p = CREW.peds[i];
      if (!p || p.dead) continue;
      const O = CBZ.presidentOffice;               // (out of the Oval Office by its door)
      if (!now && (O && O.walkOut ? O.walkOut(p, "address:crew") : CBZ.leave && CBZ.leave.go(p, { tag: "address:crew", remove: unpostCrew }))) continue;
      unpostCrew(p);
    }
    CREW.peds.length = 0;
  }
  function unpostCrew(p) {
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); return; } catch (e) {} }
    try { if (p.group && p.group.parent) p.group.parent.remove(p.group); const L = CBZ.cityPeds; if (L) { const k = L.indexOf(p); if (k >= 0) L.splice(k, 1); } } catch (e) {}
  }
  function buildCrew(set) {
    dropCrew();
    const root = arenaRoot();
    if (!root || !window.THREE) return;
    const grp = new THREE.Group();
    grp.name = "address-broadcast-crew";
    CREW.group = grp;
    fillCrew(set, grp);
    // the rigs are stood up when nobody looks at the spot; the broadcast does not wait for them
    const stand = function () { root.add(grp); };
    if (!CBZ.unseen) stand(); else CREW.job = CBZ.unseen(grp, stand);
    CREW.askT = 0.5; postWanted();
  }
  function fillCrew(set, grp) {
    const R = rooms();
    if (set === "desk") {
      let rec = null;
      for (let i = 0; i < R.length; i++) if (R[i] && R[i].key === "ovaloffice" && R[i].approach && R[i].landmarks && R[i].landmarks.presidentialDesk) { rec = R[i]; break; }
      if (rec) {
        const d = rec.landmarks.presidentialDesk, Ap = rec.approach, y = rec.floorY;
        // camera vector: standing on the open carpet in front of the Resolute desk
        // (clear of sofas/coffee table), lenses pointed directly at the President
        const nx = Ap.nx, nz = Ap.nz, tx = Ap.tx, tz = Ap.tz;
        const yaw = Math.atan2(nx, nz);
        for (const s of [-0.92, 0.92]) {
          const cx = d.x - nx * 2.25 + tx * s, cz = d.z - nz * 2.25 + tz * s;
          grp.add(makeCameraRig(cx, y, cz, Math.atan2(d.x - cx, d.z - cz)));
        }
        for (const s of [-1.62, 1.62]) {
          const lx = d.x - nx * 1.95 + tx * s, lz = d.z - nz * 1.95 + tz * s;
          grp.add(makeLightStand(lx, y, lz, Math.atan2(d.x - lx, d.z - lz)));
        }
        wantCrewPed(d.x - nx * 2.85 + tx * 0.92, y, d.z - nz * 2.85 + tz * 0.92, yaw, "camera operator");
        wantCrewPed(d.x - nx * 2.75 - tx * 0.92, y, d.z - nz * 2.75 - tz * 0.92, yaw, "broadcast producer");
        return;
      }
    }
    if (set === "podium") {
      let rec = null;
      for (let i = 0; i < R.length; i++) if (R[i] && R[i].key === "pressroom" && R[i].landmarks && R[i].landmarks.podium) { rec = R[i]; break; }
      if (rec) {
        const pod = rec.landmarks.podium, pen = rec.landmarks.pressPen;
        const y = rec.floorY != null ? rec.floorY : ((pod.y || 0) - 0.36);
        let fx = 0, fz = 1;
        if (pen) {
          const dx = pen.x - pod.x, dz = pen.z - pod.z, L = Math.hypot(dx, dz) || 1;
          fx = dx / L; fz = dz / L;
        }
        const tx = fz, tz = -fx;
        for (const s of [-1.25, 1.25]) {
          const cx = pod.x + fx * 3.1 + tx * s, cz = pod.z + fz * 3.1 + tz * s;
          grp.add(makeCameraRig(cx, y, cz, Math.atan2(pod.x - cx, pod.z - cz)));
        }
        for (const s of [-2.05, 2.05]) {
          const lx = pod.x + fx * 2.3 + tx * s, lz = pod.z + fz * 2.3 + tz * s;
          grp.add(makeLightStand(lx, y, lz, Math.atan2(pod.x - lx, pod.z - lz)));
        }
        const ox = pod.x + fx * 3.7 + tx * 1.25, oz = pod.z + fz * 3.7 + tz * 1.25;
        wantCrewPed(ox, y, oz, Math.atan2(pod.x - ox, pod.z - oz), "camera operator");
        return;
      }
    }
    // fallback wherever the player started an address
    const P = player();
    if (P && P.pos) {
      const yaw = (CBZ.playerChar && CBZ.playerChar.group) ? CBZ.playerChar.group.rotation.y : 0;
      const fx = Math.sin(yaw), fz = Math.cos(yaw), tx = fz, tz = -fx, y = P.pos.y || 0;
      for (const s of [-0.9, 0.9]) {
        const cx = P.pos.x + fx * 2.6 + tx * s, cz = P.pos.z + fz * 2.6 + tz * s;
        grp.add(makeCameraRig(cx, y, cz, Math.atan2(P.pos.x - cx, P.pos.z - cz)));
      }
      const ox = P.pos.x + fx * 3.2 + tx * 0.9, oz = P.pos.z + fz * 3.2 + tz * 0.9;
      wantCrewPed(ox, y, oz, Math.atan2(P.pos.x - ox, P.pos.z - oz), "camera operator");
    }
  }
  function pulseCrew() {
    CREW.flashT = 0.28;
    for (let i = 0; i < CREW.flashes.length; i++) CREW.flashes[i].color.setHex(0xffffff);
  }
  function tickCrew(dt) {
    if (!CREW.group) return;
    if (CREW.want.length && (CREW.askT -= dt) <= 0) { CREW.askT = 0.5; postWanted(); }
    const blink = (Math.floor(CLOCK * 2.2) % 2) === 0;
    for (let i = 0; i < CREW.tallies.length; i++) CREW.tallies[i].color.setHex(blink ? 0xff1e1e : 0x6b0b0b);
    if (CREW.flashT > 0) {
      CREW.flashT -= dt;
      if (CREW.flashT <= 0) for (let i = 0; i < CREW.flashes.length; i++) CREW.flashes[i].color.setHex(0xfff3d4);
    }
  }
  function nearStaff() {
    const P = player(); if (!P || !P.pos) return null;
    const L = CBZ.cityPeds || [];
    let best = null, bd = STAFF_R * STAFF_R;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!p || p.dead || !p.pos || (p._presStaff !== "press" && p._presStaff !== "chief")) continue;
      const d = (p.pos.x - P.pos.x) * (p.pos.x - P.pos.x) + (p.pos.z - P.pos.z) * (p.pos.z - P.pos.z);
      if (d < bd || (d < STAFF_R * STAFF_R && p._presStaff === "press" && best && best._presStaff !== "press")) { bd = d; best = p; }
    }
    return best;
  }
  function rooms() { try { return CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; } catch (e) { return []; } }
  function roomPoint(key, lm) {
    const R = rooms();
    for (let i = 0; i < R.length; i++) if (R[i] && R[i].key === key && R[i].landmarks && R[i].landmarks[lm]) return R[i].landmarks[lm];
    return null;
  }
  function podium() { return roomPoint("pressroom", "podium"); }
  function deskPt() { const O = CBZ.presidentOffice; try { return O && O.deskPoint ? O.deskPoint() : null; } catch (e) { return null; } }
  function whereSet() {
    const P = player(); if (!P || !P.pos) return "podium";
    if (CBZ.presRun && CBZ.presRun.on()) return "street";
    const d = deskPt();
    if (d && Math.hypot(P.pos.x - d.x, P.pos.z - d.z) < 4 && Math.abs((P.pos.y || 0) - (d.y || 0)) < 2.5) return "desk";
    return "podium";
  }
  function speak(line) {
    if (!line) return;
    if (CBZ.speech && CBZ.speech.lines && CBZ.player) { try { CBZ.speech.lines([{ by: CBZ.player, line: line, aloud: true }]); return; } catch (e) {} }
    if (CBZ.sayLines && CBZ.player) { try { CBZ.sayLines([{ by: CBZ.player, line: line, aloud: true }], null); } catch (e) {} }
  }
  function staffSay(ped, line) {
    if (!ped || !line) return;
    if (CBZ.citySay) { try { CBZ.citySay(ped, line, "#e8e2cf", 2.6); } catch (e) {} }
  }
  // begin(opts): the order has been given (presidency.js's address pad pays
  // for the airtime; the caller of press("address") ends up here)
  function begin(opts) {
    opts = opts || {};
    if (A.live) return { ok: false, why: "You're already on the air." };
    if (!seat() && !opts.force) return { ok: false, why: "Only the President can address the nation." };
    // (the General has the networks: a camera is where he goes and stands, city/presrun.js)
    if (CBZ.presRun && CBZ.presRun.on() && !CBZ.presRun.near()) return { ok: false, why: "There's no camera near you. Go to the Capitol or City Hall." };
    A.live = true; A.said = []; A.beat = 0; A.opts = null; A.phase = "intro"; A.waitT = 2.2; A.token++;
    A.set = opts.set || whereSet();
    A.startedAt = CLOCK; A.reason = opts.reason || null; { const P = player(); A.from = P && P.pos ? { x: P.pos.x, z: P.pos.z } : null; } A.idle = 0;
    A.staff = nearStaff();
    buildCrew(A.set);
    staffSay(A.staff || CREW.peds[0], "We're live on every network, sir.");
    const F = CBZ.flags;
    const N = CBZ.tv;
    if (N) N.live({ kind: "address", who: presTitle(), set: A.set, flag: F && F.home ? F.home() : null, title: "Address to the nation", line: "" });
    S().count++;
    emit("address", { phase: "start", set: A.set, reason: A.reason });
    return { ok: true, set: A.set };
  }
  function showOptions() {
    A.opts = pickOptions(A.said, A.beat);
    A.phase = "choosing";
    const UI = CBZ.campaignUI;
    const tok = A.token, beat = A.beat;
    if (!UI || !UI.say) return;
    let pr = null;
    try { pr = UI.say(presTitle(), "", A.opts.map(function (s, i) { return { id: String(i), label: s.label }; }), { at: speakSpot() }); } catch (e) { pr = null; }
    if (pr && pr.then) pr.then(function (v) {
      if (!A.live || A.token !== tok || A.beat !== beat || A.phase !== "choosing") return;
      if (v == null) { finish(true); return; }
      choose(+v);
    });
  }
  // the answers ride on the spot you are speaking from (the lectern, the desk,
  // wherever the order found you): campaign_ui pins them to a reply zone there,
  // E / hold E / the wheel. Never on your own body (you can't look at yourself).
  function speakSpot() {
    const P = CBZ.player, p = P && (P.pos || (P.group && P.group.position));
    return p ? { x: p.x, y: p.y, z: p.z } : { x: 0, y: 0, z: 0 };
  }
  function choose(i) {
    if (!A.live || A.phase !== "choosing" || !A.opts) return null;
    const s = A.opts[i | 0];
    if (!s) return null;
    A.phase = "speaking"; A.idle = 0;
    // picked by key, tap or from code: the reply buttons go either way
    if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
    if (s.verb === "end") { speak(s.line); setLine(s.line); A.waitT = 2.2; A.phase = "closing"; return s; }
    speak(s.line);
    setLine(s.line);
    // THE ACT
    const o = { target: s.target, by: "president", via: "address", ideology: myParty().id, institution: s.institution || null, event: s.event || null,
      place: s.place || null, order: s.order || null, line: s.line, headline: s.headline || null, rival: s.rival || null,
      vec: s.vec || null, scandal: s.scandal || 0, shock: s.shock || 0, force: s.force || 0, verbWord: s.verbWord || null };
    const r = act(s.kind, o);
    const rec = { verb: s.verb, kind: s.kind, tid: s.tid, target: s.target, line: s.line, heat: s.heat, pleases: s.pleases, headline: s.headline, result: r, ok: r.ok !== false };
    A.said.push(rec);
    S().said.push({ verb: s.verb, tid: s.tid, day: day() });
    if (S().said.length > 30) S().said.shift();
    afterAct(s, r);
    pulseCrew();
    react(s, r);
    emit("address-statement", { verb: s.verb, kind: s.kind, target: s.target ? s.target.id : null, line: s.line, result: r, beat: A.beat });
    A.beat++;
    A.waitT = BEAT_GAP;
    if (A.said.length >= MAX_SAID || s.verb === "resign" || s.verb === "concede") { A.phase = "closing"; A.waitT = 2.6; }
    return rec;
  }
  function setLine(line) { const N = CBZ.tv; if (N) { try { N.live({ line: line }); } catch (e) {} } }
  // the acts that put bodies on the street or move the seat
  function afterAct(s, r) {
    if (r && r.ok === false) return;
    if (s.kind === "crisis" && CBZ.presidentPublic && typeof CBZ.presidentPublic.onCrisisAct === "function") {
      try { CBZ.presidentPublic.onCrisisAct(s.crisisId, s.crisisSide, s.angerDelta || 0); } catch (e) {}
    }
    if (s.verb === "rally") rally(s.place, { stolen: A.said.some(function (x) { return x.verb === "stolen"; }) });
    if (s.verb === "ban" && s.target && s.target.kind === "party") opposition("ban", s.target.name);
    if (s.verb === "martial") opposition("martial", null);
    if (s.verb === "concede" && CBZ.transfer && CBZ.transfer.concede) { try { CBZ.transfer.concede("address"); } catch (e) {} }
    if (s.verb === "stolen" && CBZ.transfer && CBZ.transfer.claimStolen) { try { CBZ.transfer.claimStolen(); } catch (e) {} }
  }
  // CALL SUPPORTERS TO <PLACE>: a real crowd, out of the groups loyal to you
  function loyalGroups() {
    const me = myParty();
    const G = groups().filter(function (q) { return (q.loyalty || 0) >= 55 || q.party === me.id; });
    return G.length ? G : groups().slice(0, 2);
  }
  function crowdSize(G, stolen) {
    // souls: every loyal group sends a share of itself, more of it the more loyal.
    // A capital's big day is tens of thousands; the store (entities/crowdstore.js)
    // draws as many of them as the device holds, the news counts them all.
    const POP = 60000;         // the capital's reach on a day like this
    let n = 0;
    for (let i = 0; i < G.length; i++) n += (+G[i].share || 0.1) * POP * clamp(((G[i].loyalty || 50) - 40) / 60, 0.05, 1);
    return Math.round(clamp(n * (stolen ? 1.6 : 1), 400, 120000));
  }
  function slogansFor(stolen, side) {
    // a name goes on a board only when it fits one (a plain surname, never "PRESIDENT")
    let sn = surname(playerName()).toUpperCase();
    if (!(sn.length <= 9 && /^[A-Z'-]+$/.test(sn))) sn = "";
    const PP = CBZ.presidentPublic;
    const CR = PP && typeof PP.crisis === "function" ? (function () { try { return PP.crisis(); } catch (e) { return null; } })() : null;
    if (side === "opposition") {
      const base = CR && CR.proSlogans ? CR.proSlogans.slice(0, 3) : [];
      return base.concat(["NO KINGS", "NO DICTATOR", sn ? sn + " OUT" : "IMPEACH NOW", "NOT MY PRESIDENT"]);
    }
    if (stolen) return ["STOP THE STEAL", sn ? sn + " WON" : "WE WON", "COUNT LEGAL VOTES", "WE THE PEOPLE", "TAKE IT BACK"];
    const sup = CR && CR.supSlogans ? CR.supSlogans.slice(0, 3) : [];
    return sup.concat(["FOUR MORE YEARS", sn ? "I STAND WITH " + sn : "LAW AND ORDER"]);
  }
  function colorOf(p) {
    const c = p && p.color;
    if (typeof c === "number") return c;
    if (c === "red") return 0xb3262c; if (c === "blue") return 0x1f4fa8;
    if (typeof c === "string" && /^#?[0-9a-f]{6}$/i.test(c)) return parseInt(c.replace("#", ""), 16);
    return 0xb3262c;
  }
  let _mansionPenUsers = 0;
  function openMansionPen() {
    _mansionPenUsers++;
    if (CBZ.perimeter && CBZ.perimeter.openPen) CBZ.perimeter.openPen("execmansion", "address");
  }
  function closeMansionPen() {
    if (_mansionPenUsers > 0) _mansionPenUsers--;
    if (_mansionPenUsers === 0 && CBZ.perimeter && CBZ.perimeter.closePen) CBZ.perimeter.closePen("execmansion", "address");
  }
  function rally(placeId, o) {
    o = o || {};
    if (!CBZ.mob || !CBZ.mob.form) return null;
    const P = places().filter(function (p) { return p.id === placeId; })[0];
    if (!P || !P.at) return null;
    const me = myParty();
    const G = loyalGroups().map(function (q) { return { id: q.id, name: q.name, share: q.share, color: q.color != null ? q.color : colorOf(me), cap: q.party === me.id ? 0.6 : 0.25, shirt: q.party === me.id ? 0.35 : 0.15 }; });
    const stolen = !!o.stolen || !!(CBZ.transfer && CBZ.transfer.state && /refused|session/.test(CBZ.transfer.state().phase || ""));
    // (to his own house, with the others standing before it, half as many again come: they have seen it on the news)
    const foes = P.id === "mansion" && CBZ.presidentPublic && CBZ.presidentPublic.protests && CBZ.presidentPublic.protests().length > 0;
    const size = Math.round(crowdSize(loyalGroups(), stolen) * (foes ? 1.5 : 1));
    // if protesters already hold the Mansion pen, post loyalists across the
    // avenue outside z >= gz + 10 facing -Z so two rival crowds clash cleanly
    // without spilling into the gate or facing into the east fence
    let at = { x: P.at.x, z: P.at.z }, face = P.face;
    if (P.id === "mansion") openMansionPen();
    // (a crowd that is against him is there already: his people come up the same
    // street and stand down it from them, in his colours, over a minute or two)
    const across = P.id === "mansion" && CBZ.presidentPublic && CBZ.presidentPublic.acrossFrom ? CBZ.presidentPublic.acrossFrom(size) : null;
    if (across) { at = { x: across.x, z: across.z }; face = across.face; for (let i = 0; i < G.length; i++) { G[i].color = colorOf(myParty()); G[i].shirt = 0.72; G[i].cap = 0.6; } }
    else if (P.id === "mansion" && CBZ.presidentPublic && CBZ.presidentPublic.protests && CBZ.presidentPublic.protests().length) {
      const pen = CBZ.perimeter ? CBZ.perimeter.pen("execmansion") : null;
      if (pen && pen.along && pen.out) {
        const gz = pen.gate ? pen.gate.z : (P.at.z - 8.2);
        at = {
          x: pen.at.x + pen.along.x * 20 + pen.out.x * 2,
          z: Math.max(gz + 10, pen.at.z + pen.along.z * 20 + pen.out.z * 2),
        };
        face = pen.out.z > 0 ? Math.PI : pen.face;
      }
    }
    const id = CBZ.mob.form({ at: at, face: face, size: size, side: "supporters", groups: G, slogans: slogansFor(stolen, "supporters"),
      flag: CBZ.flags && CBZ.flags.home ? CBZ.flags.home() : null, violent: stolen ? 0.55 : 0.18, anger: stolen ? 0.65 : 0.42,
      kind: stolen ? "march" : "rally", place: P.name, throng: !stolen && !P.route || !!across, arrive: across ? { secs: 95, first: 30 } : null,
      width: P.id === "capitol" ? 22 : 16 });
    if (!id) {
      if (P.id === "mansion") closeMansionPen();
      return null;
    }
    if (across) CBZ.presidentPublic.theirsAndHis(id, size, !o.own);
    S().lastRally = { id: id, place: P.id, day: day(), size: size };
    if (CBZ.transfer && CBZ.transfer.onRally) { try { CBZ.transfer.onRally(id, P.id, size); } catch (e) {} }
    else if (P.route) CBZ.mob.march(id, P.route, false);
    // a rally nobody marches is a few minutes of flags and chanting, then home
    // (with the others across the street from them they stay longer, and nobody goes home out of the middle of a fight)
    later(across ? 420 : 240, function home() {
      const T = CBZ.transfer && CBZ.transfer.state ? CBZ.transfer.state() : null;
      if (T && T.mob === id && !/done|idle/.test(T.phase)) return;
      const M0 = CBZ.mob && CBZ.mob.get ? CBZ.mob.get(id) : null; if (M0 && M0.fighting) { later(20, home); return; }
      if (CBZ.mob && CBZ.mob.stage(id) && CBZ.mob.stage(id) !== "breach" && CBZ.mob.stage(id) !== "inside") CBZ.mob.disperse(id, false);
      if (P.id === "mansion") closeMansionPen();
    });
    return id;
  }
  // a ban or martial law brings the other side out to the Mansion gate
  function opposition(why, partyName) {
    if (!CBZ.mob || !CBZ.mob.form) return null;
    const P = places().filter(function (p) { return p.id === "mansion"; })[0];
    if (!P) return null;
    const rv = rivalParty();
    const G = groups().filter(function (q) { return (q.loyalty || 50) < 45 || (rv && q.party === rv.id); }).map(function (q) { return { id: q.id, name: q.name, share: q.share, color: q.color != null ? q.color : colorOf(rv), cap: 0.2, shirt: 0.3 }; });
    const size = Math.round(clamp((100 - approval()) * 300, 600, 60000));
    const sl = slogansFor(false, "opposition");
    if (why === "ban" && partyName) sl.unshift(("UNBAN THE " + polName(partyName).toUpperCase()).slice(0, 22));
    openMansionPen();
    const id = CBZ.mob.form({ at: P.at, face: P.face, size: size, side: "opposition", groups: G.length ? G : [{ color: colorOf(rv), share: 1 }], slogans: sl,
      violent: 0.08, anger: 0.55, kind: "protest", place: "the White House", hold: true, throng: true });
    // a night of it, then home (a few minutes of play)
    if (id) later(220, function () {
      if (CBZ.mob && CBZ.mob.stage(id)) CBZ.mob.disperse(id, false);
      closeMansionPen();
    });
    else closeMansionPen();
    return id;
  }

  // ---- THE COUNTRY WATCHES: the people at the sets, the crowds outside
  function leanOf(p) {
    const P = Pol();
    if (P && typeof P.ideologyOf === "function") { try { const v = P.ideologyOf(p); if (isFinite(v)) return v; } catch (e) {} }
    if (P && typeof P.groupOf === "function") {
      try { const q = P.groupOf(p); if (q && isFinite(q.loyalty)) return (q.loyalty - 50) / 50; } catch (e) {}
    }
    // fallback: the country's split is the approval rating, person by person
    const id = p.id != null ? p.id : hashStr(p.name || "");
    return h01(id | 0, 77, 31) < approval() / 100 ? 0.6 : -0.6;
  }
  const CHEER = ["Yes!", "That's right!", "Finally!", "Tell them!", "About time."];
  const BOO = ["Boo!", "Liar!", "Unbelievable.", "Turn it off.", "Shame!"];
  const PRESS_REACT = ["Mr. President! Is that even legal?!", "Get that out right now!", "Wait, is he serious?!", "Sir! One more question!", "I can't believe he just said that on live TV!"];
  function react(s, r) {
    const scr = CBZ.tv ? CBZ.tv.screens() : [];
    const peds = CBZ.cityPeds || [];
    const B = CBZ.cityBrain;
    const props = CBZ.presidentPublic && CBZ.presidentPublic.props;
    let watchers = 0, cheered = 0, booed = 0;
    // live studio audience: press correspondents & broadcast crew right in the room
    const Pl = player();
    if (Pl && Pl.pos) {
      let pressSpoke = 0;
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (!p || p.dead || !p.pos) continue;
        if (p.job !== "press correspondent" && !p._addrCrew) continue;
        if (Math.abs((p.pos.y || 0) - (Pl.pos.y || 0)) > 2.5) continue;
        if (Math.hypot(p.pos.x - Pl.pos.x, p.pos.z - Pl.pos.z) > 14) continue;
        watchers++;
        if (p.group) p.group.rotation.y = Math.atan2(Pl.pos.x - p.pos.x, Pl.pos.z - p.pos.z);
        if (p.job === "press correspondent" && pressSpoke < 2) {
          pressSpoke++;
          const line = PRESS_REACT[(hashStr(p.name || String(i)) + A.beat) % PRESS_REACT.length];
          setTimeout(function () { if (CBZ.citySay && !p.dead) { try { CBZ.citySay(p, line, "#ffe4a8", 2.4); } catch (e) {} } }, 450 * pressSpoke);
        }
      }
    }
    for (let k = 0; k < scr.length; k++) {
      const sc = scr[k];
      let here = 0;
      for (let i = 0; i < peds.length && here < 8; i++) {
        const p = peds[i];
        if (!p || p.dead || !p.pos || p.controlled || p._mob || p._presStaff || p.state === "flee") continue;
        if (Math.abs((p.pos.y || 0) - sc.y) > 4) continue;
        const dx = p.pos.x - sc.x, dz = p.pos.z - sc.z;
        if (dx * dx + dz * dz > WATCH_R * WATCH_R) continue;
        here++; watchers++;
        const lean = leanOf(p);
        const pleased = s.pleases === "all" ? true : s.pleases === "none" ? false : s.pleases === "mine" ? lean > 0 : lean < 0;
        if (B && B.perform) { try { B.perform(p, "cheer", { x: sc.x, z: sc.z }); } catch (e) {} }
        if (pleased) { cheered++; if (props && props.pose && (s.heat >= 3 || here <= 2)) { try { props.pose(p, "pubCheer"); p._addrPoseT = CLOCK + 2.6; POSED.push(p); } catch (e) {} } }
        else booed++;
        if (here <= 2 || s.heat >= 4) {
          const line = pleased ? CHEER[(hashStr(p.name) + A.beat) % CHEER.length] : BOO[(hashStr(p.name) + A.beat) % BOO.length];
          setTimeout(function () { if (CBZ.citySay && !p.dead) { try { CBZ.citySay(p, line, pleased ? "#cfe3ff" : "#ffb4a8", 2.2); } catch (e) {} } }, 300 + (here * 350));
        }
      }
      // a room full of people round one set: it erupts
      if (here >= 4 && CBZ.crowdVoiceAt) {
        try { CBZ.crowdVoiceAt(sc.x, sc.z, { y: sc.y, cheer: cheered > booed ? 0.85 : 0.3, boo: booed >= cheered ? 0.85 : 0.2, size: here * 4, force: true }); } catch (e) {}
      }
    }
    // the crowds already out: the mobs and the Mansion's speech crowd
    if (CBZ.mob && CBZ.mob.react) { try { CBZ.mob.react(s.pleases === "theirs" ? "boo" : s.heat >= 4 ? "roar" : "cheer"); } catch (e) {} }
    if (CBZ.presidentPublic && CBZ.presidentPublic.react) { try { CBZ.presidentPublic.react(s.pleases === "theirs" || s.pleases === "none" ? "boo" : "cheer"); } catch (e) {} }
    A.watchers = (A.watchers | 0) + watchers;
    return watchers;
  }
  const POSED = [];
  function tickPoses() {
    const props = CBZ.presidentPublic && CBZ.presidentPublic.props;
    for (let i = POSED.length - 1; i >= 0; i--) {
      const p = POSED[i];
      if (p.dead || CLOCK >= (p._addrPoseT || 0)) { if (!p.dead && props && props.pose) { try { props.pose(p, null); } catch (e) {} } POSED.splice(i, 1); }
    }
  }
  function finish(cut) {
    if (!A.live) return null;
    A.live = false; A.phase = null; A.opts = null;
    dropCrew();
    const N = CBZ.tv;
    if (N) { try { N.live(null); } catch (e) {} }
    if (CBZ.campaignUI && CBZ.campaignUI.clearDialogue) { try { CBZ.campaignUI.clearDialogue(); } catch (e) {} }
    // the reaction: the hottest thing said is the story
    let top = null;
    for (let i = 0; i < A.said.length; i++) if (!top || (A.said[i].heat || 0) > (top.heat || 0)) top = A.said[i];
    const headline = cut && !A.said.length ? "The President walks out of his own address" : top ? top.headline : "The President addresses the nation";
    const breaking = !!(top && top.heat >= 4);
    news(headline, { kind: breaking ? "breaking" : "story", cat: "NATION", look: "politics", key: "addr:" + S().count, hold: 600, phone: breaking,
      sub: A.said.length > 1 ? A.said.length + " statements, live on every network" : "" });
    const holler = [{ kind: "press", text: headline + "." }];
    if (top) {
      const mine = top.pleases === "mine", theirs = top.pleases === "theirs";
      holler.push({ kind: "citizen", text: mine ? "Finally, a President who'll say it." : theirs ? "I never thought I'd hear him say that." : "Wait, did everybody just see that?" });
      holler.push({ kind: "citizen", text: mine ? "This is how democracies die. On live TV." : theirs ? "It's too little, too late." : "My whole bar just went silent." });
      if (top.verb === "threaten" && top.target && top.target.id) holler.push({ kind: "leader", cid: top.target.id, text: "We heard the President, and we're not scared of him." });
      if (top.verb === "ban") holler.push({ kind: "citizen", text: "I've voted " + (rivalParty() ? rivalParty().short : "the other way") + " my whole life. Am I a criminal now?" });
    }
    emit("address", { phase: "end", set: A.set, said: A.said.map(function (x) { return { verb: x.verb, kind: x.kind, target: x.target ? x.target.id : null, ok: x.ok }; }), headline: headline, breaking: breaking, holler: holler, cut: !!cut });
    A.last = { said: A.said.slice(), headline: headline, at: CLOCK };
    S().last = { headline: headline, day: day(), n: A.said.length };
    return A.last;
  }
  // remember the orders given, so an apology has something to be about
  let busWired = false;
  function wireBus() {
    if (busWired) return;
    const p = Pz(); if (!p || !p.on) return;
    busWired = true;
    try {
      p.on("order", function (e) {
        if (!e || !e.ok || !e.key || e.key === "address") return;
        const s = S(); s.orders.push(e.key); if (s.orders.length > 12) s.orders.shift();
      });
    } catch (e) {}
  }

  // ---- THE VERB ON THE LECTERN AND ON THE DESK
  let zonesWired = false;
  function wireZones() {
    if (zonesWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    zonesWired = true;
    const I = CBZ.interactions;
    const go = function () {
      const r = press("address");
      if (r && r.ok === false && r.why) {
        const ped = nearStaff();
        if (ped) staffSay(ped, r.why);
        else if (CBZ.campaignUI && CBZ.campaignUI.say) { try { CBZ.campaignUI.say("Press Secretary", r.why, [], { phone: true }); } catch (e) {} }
      }
    };
    I.registerZone({
      id: "address-podium", kind: "addresspodium", radius: 1.6, prio: 17, thumb: true,
      find: function (px, pz) {
        if (A.live || !seat()) return null;
        const q = podium(), P = player();
        if (!q || !P || !P.pos || Math.abs((P.pos.y || 0) - q.y) > 1.4) return null;
        return Math.hypot(q.x - px, q.z - pz) < 1.6 ? { x: q.x, y: q.y, z: q.z, kind: "addresspodium" } : null;
      },
      options: [{ id: "address-podium-go", slot: "e", label: "Address", onSelect: go }],
    });
    // NOTE: no raw `address-desk` [E] zone on the Oval Office chair anymore —
    // starting in the Oval Office should never prompt an empty-room speech on
    // top of your head. TV addresses happen at the Press Briefing Room podium,
    // or from the Oval Office when the Press Secretary / Whip / crisis folder
    // sets up a real broadcast crew in front of the Resolute desk.
  }

  // ---- THE FRAME
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0));
    CLOCK += dt;
    wireBus(); wireZones();
    for (let i = LATER.length - 1; i >= 0; i--) if (CLOCK >= LATER[i].t) { const f = LATER[i].fn; LATER.splice(i, 1); try { f(); } catch (e) {} }
    if (POSED.length) tickPoses();
    if (CREW.group && g.mode !== "city") dropCrew(true);
    if (!A.live) return;
    tickCrew(dt);
    // the seat went (resigned, removed): the feed cuts
    if (!seat() && A.phase !== "closing") { finish(true); return; }
    /* IN THE STREET NOBODY HOLDS A CAMERA ON HIM FOR EVER (city/presrun.js). He says one thing and walks off, or stands
       there: then that is what he has said, and the country has heard it. */
    if (A.phase === "choosing" && A.set === "street" && A.said.length) {
      const P = player(), at = A.from; A.idle = (A.idle || 0) + dt;
      if (A.idle > 40 || (P && P.pos && at && Math.hypot(P.pos.x - at.x, P.pos.z - at.z) > 18)) { finish(true); return; }
    }
    if (A.phase === "choosing") return;
    A.waitT -= dt;
    if (A.waitT > 0) return;
    if (A.phase === "closing") { finish(false); return; }
    if (A.phase === "intro") { speak("My fellow Americans."); setLine("My fellow Americans."); A.phase = "opening"; A.waitT = 2.0; return; }
    showOptions();
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.794, tick);

  CBZ.address = {
    begin: begin,
    choose: function (i) { return choose(i); },
    // (what stands there to be said NOW: while he speaks there is nothing. The old ones were still handed out, and whoever
    // answered them, a page script, was not heard: one sentence of four, and the address never came to its end)
    options: function () { return A.opts && A.phase === "choosing" ? A.opts.map(function (s) { return { verb: s.verb, label: s.label, line: s.line, target: s.target ? s.target.id : null, kind: s.kind || null }; }) : null; },
    // the harness and touch pick by verb+target when the order on screen is not known
    pick: function (verb, tid) {
      if (!A.opts) return null;
      for (let i = 0; i < A.opts.length; i++) {
        const s = A.opts[i];
        if (s.verb === verb && (tid == null || s.tid === tid || (s.target && s.target.id === tid))) return choose(i);
      }
      return null;
    },
    // force a statement into the running address (its verb need not be among the four on screen)
    say: function (verb, tid) {
      if (!A.live) return null;
      const all = statements({ said: A.said });
      for (let i = 0; i < all.length; i++) {
        const s = all[i];
        if (s.verb === verb && (tid == null || s.tid === tid || (s.target && s.target.id === tid))) { A.opts = [s]; A.phase = "choosing"; return choose(0); }
      }
      return null;
    },
    end: function () { return finish(true); },
    live: function () { return A.live ? { set: A.set, phase: A.phase, said: A.said.length, beat: A.beat } : null; },
    statements: statements,
    act: act,
    model: model,
    places: places,
    parties: parties,
    groups: groups,
    institutions: institutions,
    myParty: myParty,
    rivalParty: rivalParty,
    rally: rally,
    audit: function () {
      return { live: !!A.live, phase: A.phase, said: A.said.length, count: S().count, last: S().last, watchers: A.watchers | 0,
        politics: !!(Pol() && Pol().act), myParty: myParty().id, banned: Object.keys((politicsRec() && politicsRec().banned) || {}) };
    },
    _tick: tick, _state: function () { return A; },
  };
})();
