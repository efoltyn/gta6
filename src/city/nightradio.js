/* ============================================================
   city/nightradio.js — ONE VOICE AT NIGHT. (Gang City, Frontier)

   The city has kept books for a long time: who died, who lies in the
   hospital, who did not come home and what her mother says, how the war
   goes. Nobody read them out. The list of the dead forgot a name after 22
   seconds (city/killfeed.js), so at night nobody in the city could have said
   how many it had been.

   GHOST CITY RADIO is on the boards along the roads ("nobody's listening",
   city/props.js). From eight in the evening until six it tells THE DAY, and
   nothing else. Every line comes out of a book:
     the dead        CBZ.cityRecentDeaths, kept here for one day (w.radio)
     the war         CBZ.polwar, CBZ.warCalled
     the wanted      CBZ.cityMissed: what the police were told HE HAD ON
     the missing     CBZ.cityMissed, in the words she uses in the street
     the wounded     CBZ.cityHospital
     the gangs       CBZ.cityGangs[].warWith
     a robbery       whoever was robbed says so: CBZ.nightRadio.tell
   Nothing happened: it says that, once, and plays on. What it has told it
   does not tell again before the next full bulletin (eleven, two, five);
   what happens while it plays comes in a minute later.
   Somebody she still looks for is MISSING on the radio and not dead: the
   station knows no more than the city does.

   WHERE IT IS HEARD (the voice is one, it goes on from set to set):
     in a car        any car with a roof; the wheel turns it off
     in the motel    the set on the nightstand, beside the lamp
     from a window   three lit houses in ten, as you pass on foot

   WHAT IT CHANGES. You hear what they know about you before they see you. And
   a voice behind a motel door: the burglar goes on to the next one, and
   whoever comes for YOU no longer believes that nobody is in
   (city/motelcaller.js).

   One short line at a time, by CBZ.speech, never over a button (opts.radio).
   PUBLIC: CBZ.nightRadio = { on(room), news(), queue(), where(), turn(what), step(dt), _page() }
   LOAD: after city/hospital.js, city/motelcaller.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !THREE) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const LATE = 60, NAMES = 40, OLD = 3;                // s until a death is known; names kept for a day; nights a case is news
  const CAR_EAR = 6, ROOM_EAR = 7, WINDOW = 9, SHARE = 0.3;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, onAir = function () { const h = hour(); return h >= 20 || h < 6; };
  const hash = function (a, b, c) { const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return s - Math.floor(s); };
  let T = 0;                                           // (seconds of the game, not of the wall)

  /* ---- the page of the day. It lives in the city's own ledger */
  let W = null, D = null;
  let told = {}, line = [];                            // what has been said since the last full bulletin; what is still to be said
  const wait = [];                                     // what has happened and is not known yet
  function page() {
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null, n = night();
    if (w !== W || !D) { W = w; D = (w && w.radio) || null; wait.length = 0; told = {}; line = []; for (const e of CBZ.cityRecentDeaths || []) if (e) e._nr = 1; if (!D || !Array.isArray(D.who)) D = { d: n, n: 0, who: [], big: [], off: {} }; if (w) w.radio = D; }
    if (D.d !== n) { D.d = n; D.n = 0; D.who = []; D.big = []; D.ev = []; told = {}; line = []; }
    return D;
  }
  const HOW = { murder: "killed", gunfire: "shot", beaten: "beaten to death", "car crash": "killed on the road", police: "shot by the police", "terrorist attack": "killed by a bomb", explosion: "killed in an explosion", airstrike: "killed in an airstrike", "plane crash": "killed in a plane crash", "nuclear blast": "killed by the bomb", mauled: "killed by an animal", venom: "poisoned", drowned: "drowned", "bled out": "bled to death", radiation: "dead of radiation", exhaustion: "found dead of exhaustion", fall: "fell to death" };
  function listen() {
    const p = page(), L = CBZ.cityRecentDeaths || [];
    for (const e of L) {
      if (!e || e._nr) continue; e._nr = 1; if (e.you) continue;
      if (e.mass) wait.push({ at: T, k: e.n | 0, m: e.mass }); else wait.push({ at: T, k: 1, who: [String(e.name || ""), HOW[e.cause] || "dead"] });
    }
    while (wait.length && T - wait[0].at >= LATE) {
      const q = wait.shift(); p.n += q.k; if (q.ev) { const L2 = p.ev || (p.ev = []); if (L2.length < 5 && !L2.some(function (x) { return x.k === q.ev.k; })) L2.push(q.ev); continue; }
      if (q.who && p.who.length < NAMES) p.who.push(q.who);
      if (q.m && (q.m.dead | 0) >= 4) { const I = q.m.story, n = I ? I.dead : q.m.dead | 0, id = I ? "i" + I.key : String(q.m.id), b = p.big.filter(function (x) { return x.id === id; })[0]; if (b) b.n = n; else if (p.big.length < 6) p.big.push({ id: id, n: n, f: q.m.family === "nuke" ? "nuke" : q.m.family === "blast" ? (/air|missile|rocket/.test(q.m.cause || "") ? "air" : "bomb") : "guns", at: q.m.place || q.m.city || "", w: /^(\d|$)/.test(q.m.names || "") ? "" : q.m.names }); }
    }
  }

  /* ---- the words. Short: one line is one breath and one line on a phone */
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"], cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  const num = function (n) { return n <= 12 ? NUM[n] : n.toLocaleString ? n.toLocaleString("en-US") : String(n); };
  const people = function (n) { return n === 1 ? "one person" : num(n) + " people"; }, He = function (c) { return c.g === "f" ? "She" : "He"; }, him = function (c) { return c.g === "f" ? "her" : "him"; }, his = function (c) { return c.g === "f" ? "her" : "his"; };
  const real = function (n) { return /^[A-Z][\w'’.-]+ [A-Z]/.test(n) && !/^(The|An?|Officer|Agent|Soldier|Police|Secret|Riot|Swat) /i.test(n); };
  function place(x, z) { const E = CBZ.cityEcon, k = E && E.districtAt ? safe(function () { return E.districtAt(x, z); }, "") : "", d = k && E.DISTRICTS && E.DISTRICTS[k]; return (d && d.name) || (k && E.districtName ? safe(function () { return E.districtName(k); }, "") : ""); }
  const inn = function (s) { return !s ? "" : (/^the island$/i.test(s) ? " on " : /^the /i.test(s) ? " in " : /square|street|avenue|mansion|house|airport|bridge|pier|station/i.test(s) ? " at " : " in ") + s.replace(/^The /, "the "); };
  const land = function (id) { return safe(function () { const r = CBZ.polity.get(id); return r && r.name; }, "") || ""; };
  const cases = function () { const M = CBZ.cityMissed; return M && M._all ? safe(M._all, []) : []; };
  const missing = function (c) { return c.st === "open" && !c.found && !c.knows && !c.masked; };

  /* ---- THE NEWS: [{ k: key, v: what it says now, lines }], the heaviest first. An item is told again only when `v` changes */
  function news() {
    const p = page(), out = [], C = cases(), n = night();
    const add = function (k, v, lines) { if (lines.length) out.push({ k: k, v: String(v), lines: lines }); };

    for (const b of p.big) {
      const s = b.f === "nuke" ? "A nuclear bomb was dropped" + inn(b.at) + "." : b.f === "air" ? "There was an airstrike" + inn(b.at) + "." : b.f === "bomb" ? "A bomb went off" + inn(b.at) + "." : "Shots were fired into a crowd" + inn(b.at) + ".";
      add("big:" + b.id, b.n, told["big:" + b.id] == null ? [s, cap(people(b.n)) + " died there."].concat(b.w ? [b.w + "."] : []) : [cap(people(b.n)) + (b.n === 1 ? " is" : " are") + " dead now" + inn(b.at) + "."]);
    }

    // the war
    const PW = CBZ.polwar, me = (CBZ.warroom && CBZ.warroom.nation ? safe(CBZ.warroom.nation, null) : null) || "republic", w = PW && PW.activeWarFor ? safe(function () { return PW.activeWarFor(me); }, null) : null, wc = CBZ.warCalled && CBZ.warCalled.state ? safe(CBZ.warCalled.state, null) : null, today = CBZ.worldDay ? CBZ.worldDay() : 0;
    if (w && !w.ended) {
      const foe = land(w.sides[0] === me ? w.sides[1] : w.sides[0]), k = Math.max(1, today - (w.startedDay | 0) + 1), L = [];
      if (told.war == null) L.push(foe ? "We're at war with " + foe + "." : "The country's at war.", k === 1 ? "It started today." : "This is day " + num(k) + ".");
      const d = wc && wc.war === w.id ? wc.total | 0 : 0; if (d > 0) L.push(told.war == null ? cap(num(d)) + " of our soldiers " + (d === 1 ? "has" : "have") + " been killed." : cap(num(d)) + " of our soldiers " + (d === 1 ? "is" : "are") + " dead now.");
      if (d > 0 && told.war == null) for (const q of (wc.called || []).filter(function (x) { return x.state === "dead" && real(x.name || ""); }).slice(-2)) L.push(q.name + ", from " + q.shop + ".");
      add("war", w.id + ":" + (d < 10 ? d : Math.floor(d / 10)), L);
    } else if (wc && wc.over != null && wc.over === today) add("war", "over", ["The war's over.", (wc.total | 0) > 0 ? cap(people(wc.total | 0)) + " didn't come home." : "Everybody's coming home."]);

    // the dead. Whoever is still being looked for is not among them
    const lost = {}; for (const c of C) if (missing(c)) lost[c.n] = 1;
    const who = p.who.filter(function (q) { return !lost[q[0]]; }), dead = Math.max(0, p.n - (p.who.length - who.length)), was = told.dead == null ? null : +told.dead;
    if (dead > 0 && was !== dead) {
      const more = was == null ? dead : dead - was, names = who.filter(function (q) { return real(q[0]) && !told["name:" + q[0]]; }), said = names.slice(0, 3), L = [];
      if (more > 0) {
        L.push(was == null ? cap(people(dead)) + " died in the city today." : cap(more === 1 ? "one more is dead." : num(more) + " more are dead."));
        for (const q of said) L.push(q[0] + (q[1] === "dead" ? "." : /^(drowned|bled|fell|found)/.test(q[1]) ? " " + q[1] + "." : ", " + q[1] + "."));
        if (said.length && more > said.length) L.push("And " + num(more - said.length) + (more - said.length === 1 ? " other." : " others."));
      }
      add("dead", dead, L);
    } else if (dead > 0) add("dead", dead, ["-"]);

    for (const c of C) if (c.st === "police" && n - (c.tell | 0) < OLD && !c.cleared) {
      if (c.me) add("want:" + c.id, 1, ["The police are looking for somebody.", "It's about " + c.n + ", who was " + ({ "ran down": "run down", beat: "beaten" }[c.how] || c.how) + ".", c.wore ? "He was wearing " + c.wore + "." : "Nobody could say what he was wearing."]);
      else add("want:" + c.id, 1, ["The police have a suspect in the death of " + c.n + "."].concat(c.by && c.by !== "police" ? ["The " + c.by.replace(/^the /i, "") + "."] : []));
    }
    for (const c of C) if (c.st === "open" && (c.from == null || c.from > 1e8 || n >= c.from)) {
      const rel = (c.g === "f" ? "Her " : "His ") + c.rel.k, d = n - c.day, out2 = CBZ.cityMissed._comes && safe(function () { return CBZ.cityMissed._comes(c); }, false);
      if (missing(c)) add("miss:" + c.id, 1, [c.n + " didn't come home" + (d < 1 ? "." : d < 2 ? " last night." : "."), "This is what " + his(c) + " " + c.rel.k + " says.", "“" + He(c) + " went out " + (d < 1 ? "today" : d < 2 ? "last night" : num(d) + " days ago") + " and said " + He(c).toLowerCase() + "'d be back in ten minutes.”"].concat(place(c.x, c.z) ? [He(c) + " was last seen" + inn(place(c.x, c.z)) + "."] : [], out2 ? [rel + " is out there right now looking for " + him(c) + "."] : []));
      else if (c.found) add("miss:" + c.id, 2, ["Somebody killed " + c.n + ".", rel + " wants to know who did it."].concat(c.masked || c.mask && c.saw ? ["Whoever did it was wearing a mask."] : []));
    }

    const H = CBZ.cityHospital && CBZ.cityHospital.list ? safe(CBZ.cityHospital.list, []) : [];
    if (H.length) {
      const L = told.hosp == null ? [cap(people(H.length)) + (H.length === 1 ? " is" : " are") + " in the hospital tonight."] : [];
      let sig = H.length; const news2 = H.slice().sort(function (a, b) { return b.me - a.me; }).slice(0, 3);
      for (const c of news2) {
        const s = c.st === "in" ? c.n + " still hasn't woken up." : c.st === "awake" ? c.n + " is awake, and the police are waiting to talk to " + him(c) + "." : c.bought || c.scared ? c.n + " says " + He(c).toLowerCase() + " saw nobody." : c.gang && c.me ? c.n + " says " + He(c).toLowerCase() + " fell down some stairs." : c.mask ? c.n + " says the guy was wearing a mask." : c.n + " has talked to the police.";
        sig += "|" + c.n + c.st; if (told["hosp:" + c.id] !== c.st) L.push(s);
      }
      add("hosp", sig, L);
    }

    for (const e of p.ev || []) add("ev:" + e.k, 1, e.t);

    const G = CBZ.cityGangs || [], seen = {}, nm = function (x) { return String(x || "").replace(/^the /i, ""); };
    for (const a of G) { const b = a && a.warWith && (CBZ.cityGangById ? safe(function () { return CBZ.cityGangById(a.warWith.id || a.warWith); }, null) : null); if (!b || !a.name || !b.name || seen[b.id]) continue; seen[a.id] = 1; add("gang:" + a.id + ":" + b.id, 1, ["The " + nm(a.name) + " and the " + nm(b.name) + " are at war."]); }
    return out;
  }
  function sky() { const w = CBZ.weather; return !w ? "" : (w.snow || 0) > 0.4 && w.raining ? "It's snowing." : w.raining ? ((w.intensity || 0) > 0.6 ? "It's pouring out there. Stay home." : "It's raining.") : ""; }

  /* ---- the programme: what is told, and in what order */
  let full = -1, last = -1e9, src = null, look = 0, hush = 0, next = 0, block = -1;
  const V = new THREE.Vector3();
  function clock() { const h = Math.floor(hour()) % 24, k = NUM[h % 12 || 12]; return (hour() % 1 < 0.12 ? "It's " + k + " o'clock." : "It's after " + k + "."); }
  // the next lines, or none: nothing new, and it plays on
  function queue() {
    const h = hour(), b = night() * 4 + (h >= 23 || h < 2 ? 1 : h < 5 ? 2 : h < 6 ? 3 : 0); if (b !== block) { block = b; full = -1; told = {}; }
    const N = news(), fresh = N.filter(function (q) { return told[q.k] !== q.v && q.lines[0] !== "-"; }), out = [], put = function (s, q) { const P = CBZ.speech && CBZ.speech.pieces ? CBZ.speech.pieces(s, 56) : [s]; P.forEach(function (t, i) { out.push({ s: t, q: i === P.length - 1 ? q : null }); }); };
    if (full !== b) {
      put("This is Ghost City Radio."); put(clock());
      if (!N.length) { put("Nobody died in the city today."); put("Nobody's missing. It was a quiet day."); }
      else if (!N.some(function (q) { return /^(dead|big|miss)/.test(q.k); })) put("Nobody died in the city today.");
      for (const q of fresh) q.lines.forEach(function (s, i) { put(s, i === q.lines.length - 1 ? q : null); });
      if (sky()) put(sky()); put(N.length ? "That's the news. Now back to the music." : "We'll be playing music until six."); out[out.length - 1].end = b; return out;
    }
    if (!fresh.length) return out;
    put("This just came in."); for (const q of fresh) q.lines.forEach(function (s, i) { put(s, i === q.lines.length - 1 ? q : null); });
    return out;
  }
  function done(l) {
    if (l.end != null) full = l.end; if (!l.q) return; told[l.q.k] = l.q.v;
    if (l.q.k === "dead") for (const q of page().who) if (!cases().some(function (c) { return c.n === q[0] && missing(c); })) told["name:" + q[0]] = 1;
    if (l.q.k === "hosp") for (const c of safe(CBZ.cityHospital.list, [])) told["hosp:" + c.id] = c.st;
  }

  // something that happened, from whoever knows it: one key, its lines (city/nightgoods.js). On the air a minute later, like the dead
  function tell(k, lines) { page(); wait.push({ at: T, k: 0, ev: { k: k, t: lines } }); }
  /* ---- where a set stands near you: { k, id, o: how it is said } or null; V is the set */
  const ROOFLESS = /motorcycle|bicycle|moto|quad|helicopter|boat|jetski|plane|tank/;
  function carOf() { const P = CBZ.player, c = P && P.driving && P._vehicle; if (!c || c.dead || c.exploded || !(c.pos || c.group)) return null; const u = (c.group && c.group.userData) || {}; return ROOFLESS.test((u.carStyle || "") + " " + (u.bodyKind || "")) ? null : c; }
  const SPOT = [-1.77, 0.185];                         // the nightstand at the bathroom end, beside the lamp (city/motel.js STAND_A), in the room's own metres
  function roomOf() {
    const K = CBZ.cityMotelNight && CBZ.cityMotelNight.kit, P = CBZ.player; if (!K || !P || !P.pos || P.driving || !CBZ.cityMotels) return null;
    for (const m of safe(CBZ.cityMotels, [])) { if (!m.M || !m.lot || Math.hypot(m.lot.cx - P.pos.x, m.lot.cz - P.pos.z) > 70) continue; for (const r of m.M.lets || []) if (r.x != null && r.nx != null && K.inRoom(r, P.pos)) return r; }
    return null;
  }
  // a lit house as you walk by. The voice comes out of the wall that is nearest to you
  let homes = [], homesN = -1, homesA = null;
  function windowOf() {
    const P = CBZ.player, A = CBZ.city && CBZ.city.arena, HH = CBZ.household; if (!P || !P.pos || P.driving || !A || !HH || !HH.lit || (CBZ.nightAmount || 0) < 0.3) return null;
    const X = A.annex || {}, L = [A.lots, A.homeLots, X.lots, X.homeLots]; let n = 0; for (const a of L) if (Array.isArray(a)) n += a.length;
    if (A !== homesA || n !== homesN) { homesA = A; homesN = n; const S = new Set(); for (const a of L) if (Array.isArray(a)) for (const l of a) if (l && l.building) S.add(l); homes = Array.from(S); }
    let best = null, bd = WINDOW;
    for (const l of homes) {
      const b = l.building, x = Number.isFinite(b.ox) ? b.ox : l.cx, z = Number.isFinite(b.oz) ? b.oz : l.cz, a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), dx = P.pos.x - x, dz = P.pos.z - z; if (!(b.w > 0 && b.d > 0) || Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
      const lx = dx * c - dz * s, lz = dx * s + dz * c, qx = Math.max(-b.w / 2, Math.min(b.w / 2, lx)), qz = Math.max(-b.d / 2, Math.min(b.d / 2, lz)), d = Math.hypot(lx - qx, lz - qz);
      if (d < 0.2 || d >= bd || hash(Math.round(x), Math.round(z), 91 + night()) >= SHARE) continue; const top = HH.lit(l) === true ? 0 : HH.over && HH.over(l) === true ? b.FH || 3.4 : -1; if (top < 0) continue;                     // (0.2: you are in it)
      bd = d; best = { l: l, x: x + qx * c + qz * s, z: z - qx * s + qz * c, y: (Number.isFinite(b.oy) ? b.oy : 0) + top + 1.5 };      // (over a shop it is the keeper's own, upstairs)
    }
    return best;
  }
  function first(c) { const cam = CBZ.camera; return !!cam && !!c && Math.hypot(cam.position.x - CBZ.player.pos.x, cam.position.z - CBZ.player.pos.z) < 1; }
  // on the car itself, not over the road before it; in the driver's seat on the dash
  function seat(c) { const p = c.pos || c.group.position, h = +c.heading || 0, f = first(c) ? 1.05 : 0; V.set(p.x + Math.sin(h) * f, (p.y || 0) + (f ? 0.78 : 1.0), p.z + Math.cos(h) * f); }
  function where() {
    const p = page(), P = CBZ.player; if (!P || !P.pos || P.dead || g.mode !== "city" || CFG.NIGHT_RADIO === false || !onAir()) return null;
    const c = carOf(); if (c) { if (p.off.car) return null; seat(c); return { k: "car", id: c, o: { ear: CAR_EAR, headY: -0.3, important: true, radio: true } }; }
    if (P.driving) return null;
    const r = roomOf(); if (r) { if (p.off.room) return null; const q = CBZ.cityMotelNight.kit.at(r, SPOT); V.set(q.x, (r.gy || 0) + 0.7, q.z); return { k: "room", id: r, o: { ear: ROOM_EAR, headY: -0.05, important: true, radio: true } }; }
    const w = windowOf(); if (w) { V.set(w.x, w.y, w.z); return { k: "window", id: w.l, o: { ear: WINDOW + 2, headY: 0, radio: true, wall: true } }; }
    return null;
  }
  // somebody speaks to you, or waits for your answer: then you do not hear a radio
  function busy() {
    const U = CBZ.campaignUI, S = CBZ.speech, K = CBZ.cityMotelCaller; if (U && U.answersRect && safe(U.answersRect, null)) return true;
    if (K && K.live && safe(K.live, null)) return true; const L = S && S.speakers ? S.speakers() : []; for (const q of L) if (q !== V) return true; return false;
  }
  function on(room) { const p = page(); return onAir() && CFG.NIGHT_RADIO !== false && !!room && room.nx != null && !room.flat && !p.off.room; }
  function turn(what) { const p = page(); p.off[what] = p.off[what] ? 0 : 1; if (CBZ.sfx) safe(function () { CBZ.sfx("switch"); }, 0); if (!p.off[what]) { next = 0.8; look = 0; } else line = []; return !p.off[what]; }

  let acc = 0;
  function step(dt) {
    T += dt; if (g.mode !== "city") return;
    if ((acc += dt) >= 1) { acc = 0; listen(); }
    if (src && src.k === "car" && CBZ.player && CBZ.player._vehicle === src.id) seat(src.id);
    next -= dt; if ((look -= dt) > 0) return; look = 0.4;
    const s = where(); if (!s) { src = null; return; }
    if (!src) next = Math.max(next, 1.2); src = s;
    if (next > 0 || !CBZ.speech) return;
    if (busy() && hush < 9) { hush += 0.4; return; } hush = 0;
    if (line.length && T - last > 14) line = [];         // (it was cut off for a while: that item from its beginning)
    if (!line.length) { if (T - last < 6) return; line = queue(); if (!line.length) { next = 5; return; } }
    const l = line[0], secs = s.o.secs = Math.max(2.2, Math.min(4, 1.3 + l.s.length * 0.05));
    if (!CBZ.speech.say(V, l.s, s.o)) { next = 1; return; }
    line.shift(); done(l); last = T; next = secs + 0.35;
  }
  CBZ.onUpdate(39.46, function (dt) { step(Math.min(0.25, dt || 0)); });

  /* ---- the switch: the wheel in a car, a row at the set */
  let wired = false; const Z = { x: 0, y: 0, z: 0, r: null };
  CBZ.onUpdate(39.47, function () {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone || !I.register) return; wired = true;
    const word = function (k) { return page().off[k] ? "Turn on radio" : "Turn off radio"; };
    I.register("vehicle:inside", { id: "car-radio", wheel: true, prio: 12, canShow: function (c) { return onAir() && carOf() === c; }, label: function () { return word("car"); }, onSelect: function () { turn("car"); } });
    I.registerZone({ id: "zone-motel-radio", thumb: "last", kind: "motelradio", prio: 7, driving: false,
      find: function () { const r = onAir() ? roomOf() : null; if (!r) return null; const q = CBZ.cityMotelNight.kit.at(r, SPOT), P = CBZ.player.pos; if (Math.hypot(q.x - P.x, q.z - P.z) > 1.5) return null; Z.x = q.x; Z.z = q.z; Z.y = (r.gy || 0) + 0.65; Z.r = r; return Z; },
      options: [{ id: "motel-radio", slot: "k", label: function () { return word("room"); }, onSelect: function () { turn("room"); } }] });
    if (I.describe) I.describe("motelradio", function () { return { label: "Radio", note: page().off.room ? "" : "They'll hear it through the door and know you're in there." }; });
  });

  CBZ.nightRadio = { on: on, tell: tell, news: news, queue: queue, where: where, turn: turn, step: step, _page: page, _v: V,
    _again: function () { full = -1; told = {}; line = []; last = -1e9; } };        // (tools/radio-page.js: the bulletin from its beginning)
})();
