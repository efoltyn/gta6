/* ============================================================
   net/netnation.js — ONE SET OF COUNTRIES FOR EVERYBODY WHO IS HERE.

   Owner (2026-12-29): "one player runs for president and another player and his gang stages a coup, or one player becomes
   rich and then runs for president in a country and then declares war on the other player's country or becomes allies
   with the other player".

   IT WAS NOT SO: each machine had presidents, wars and treasuries of its own. Two friends in one room could both be
   President of the same Republic, and a war the one declared was peace at the other's.

   NOW the host's world is the one that counts.
   THE HOST sends what the countries are (who sits where, treasuries, wars, pacts, tariffs, walls, armies) whenever it
   has changed: only the part that has, no more than every other second.
   A GUEST walks about with the host's countries in his ledger. HIS OWN are laid aside and are what is saved, always:
   a visit never writes a word into anybody's own world (toJSON, below). When he leaves they are back.
   WHAT A GUEST DOES to a country goes to the host as what it is, a call of the same function: he pays into a treasury,
   he signs a tariff, he sends his army. He sees it at once; the host's next word is the last.
   A SEAT can be held by anybody here. On the host's paper it says "net:<name>"; on the paper of the one who holds it,
   it says "player", as it always did, so every desk, palace and salute in the game works for him.

   API  CBZ.netNation { visiting(), countryOf(netId), tag(netId), idOf(tag), push(now), size() }
        CBZ.worldIsMine()   false for a guest: nobody's politics but the host's have a clock
   LOAD: after net.js, polity.js, polwar.js, laws.js and all of src/frontier (index.html, beside netcrowd.js)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net; if (!net || CBZ.netNation) return;
  const g = CBZ.game, KEYS = ["realm", "faces", "townArms", "townFall", "laws", "generals", "exile"], OWNREALM = { eyes: 1, gold: 1 }, PART = 11000, FIELDS = ["taxRate", "govType"];
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, F = function () { return CBZ.frontier && CBZ.frontier.realm ? CBZ.frontier : null; };
  const guest = function () { return !!(net.guest && net.guest()); }, wire = function (t) { if (CBZ.phoneNotify) safe(function () { CBZ.phoneNotify({ app: "news", from: "City Desk", text: t }); }); };
  CBZ.worldIsMine = function () { return !guest(); };

  // ---------------------------------------------------------------- who is who: by name, so that a seat is still somebody's when he comes back
  // (net.players is the others: you are not in it)
  const here = function () { const L = []; for (const [k, q] of net.players) L.push([k, String(q.name || "")]); if (net.id != null) L.push([net.id, net.cleanName ? net.cleanName(net.name) : String(net.name || "")]); return L; };
  function tag(id) { const L = here(), me = L.find(function (e) { return e[0] === id; }), n = me && me[1] || "Stranger"; return L.some(function (e) { return e[0] < id && (e[1] || "Stranger") === n; }) ? n + " " + id : n; }
  const idOf = function (t) { for (const e of here()) if (tag(e[0]) === t) return e[0]; return null; }, NET = /^net:/;
  const out = function (h) { return h === "player" ? "net:" + tag(net.id) : h; }, into = function (h) { return h === "net:" + tag(net.id) ? "player" : h; };
  const seats = function (P, f) { if (!P || !P.rec) return P; const o = Object.assign({}, P, { rec: Object.assign({}, P.rec) }); for (const id in o.rec) { const r = o.rec[id]; if (r && r.office) o.rec[id] = Object.assign({}, r, { office: Object.assign({}, r.office, { holder: f(r.office.holder), deputy: f(r.office.deputy) }) }); } return o; };
  const all = function () { const P = CBZ.polity; return P ? [].concat(P.list("country"), P.list("state"), P.list("city")) : []; };
  function countryOf(id) { const P = CBZ.polity, h = id === net.id ? "player" : "net:" + tag(id); if (!P) return null; let c = null; for (const r of all()) if (r && r.office && r.office.holder === h && (r.kind === "country" || /^frontier\d/.test(r.id))) { if (r.id === "republic") return r.id; c = c || r.id; } return c; }

  // ================================================================ the host
  const SENT = new Map(); let acc = 0, bytes = 0;
  function parts() {
    const M = new Map(), w = g.cityWorld; if (!w || !CBZ.polity) return M; const add = function (k, v) { if (v !== undefined) M.set(k, JSON.stringify(v)); };
    const P = seats(safe(function () { return CBZ.polity.serialize(); }, null), out); if (P) { const rec = P.rec || {}; add("P", Object.assign({}, P, { rec: null })); for (const id in rec) add("P." + id, rec[id]); }
    if (CBZ.polwar) add("W", safe(function () { return CBZ.polwar.serialize(); }));
    for (const k of KEYS) { const v = w[k]; if (k === "realm" && v) { for (const q in v) if (!OWNREALM[q]) add("realm." + q, v[q]); } else add(k, v === undefined ? null : v); }
    return M;
  }
  function tell(k, j, to) { const n = Math.ceil(j.length / PART) || 1; for (let i = 0; i < n; i++) { const m = { e: "nation", op: "is", k: k, j: j.slice(i * PART, (i + 1) * PART), i: i, n: n }; bytes += m.j.length; if (to != null) { if (net.sendTo(to, Object.assign({ t: "ev" }, m))) continue; m.to = to; } net.sendEv(m); } }
  function push(all, to) { if (!net.isHost() || !net.players.size || g.mode !== "city") return; const M = parts(); for (const [k, j] of M) if (all || SENT.get(k) !== j) { if (to == null) SENT.set(k, j); tell(k, j, to); } net.sendEv({ e: "nation", op: "now", to: to }); }
  // the paper of the world is read by everybody in it
  function news() { const f = CBZ.phoneNotify; if (typeof f !== "function" || f._nation) return; const w = function (o) { if (o && o.app === "news" && o.text && !o._nation && net.isHost() && net.players.size && !/\b(?:you|your)\b/i.test(o.text)) { o._nation = true; net.sendEv({ e: "nation", op: "wire", s: String(o.text).slice(0, 240), from: String(o.from || "City Desk").slice(0, 40) }); } return f.apply(this, arguments); }; w._nation = true; CBZ.phoneNotify = w; }

  // ================================================================ the guest
  const IS = {}, HALF = {}; let OWN = null, V = null, dirty = false, SEAT = {}, WAITS = {}, SAID = {};
  function hear(m) { let j = m.j; if (m.n > 1) { const h = HALF[m.k] && HALF[m.k].n === m.n ? HALF[m.k] : (HALF[m.k] = { n: m.n, p: [] }); h.p[m.i] = m.j; for (let i = 0; i < m.n; i++) if (h.p[i] == null) return; j = h.p.join(""); delete HALF[m.k]; } const v = safe(function () { return JSON.parse(j); }, undefined); if (v === undefined) return; IS[m.k] = v; dirty = true; }
  function put(w) {
    const P = Object.assign({}, IS.P, { rec: {} }), R = {}; for (const k in IS) if (k.slice(0, 2) === "P.") P.rec[k.slice(2)] = IS[k]; else if (k.slice(0, 6) === "realm.") R[k.slice(6)] = IS[k]; w.polity = seats(P, into); w.war = IS.W || undefined;
    for (const k in OWNREALM) { const q = OWN && OWN.realm && OWN.realm[k] || w.realm && w.realm !== OWN.realm && w.realm[k]; if (q) R[k] = q; }      // (what has begun on the visit goes on: his Treasury wrote to him afresh after every word of the host's)
    if (R.v) w.realm = R; for (const k of KEYS) if (k !== "realm" && k in IS) { if (IS[k] == null) delete w[k]; else w[k] = IS[k]; }
    // what he has said and the host has not heard yet stays as he left it
    const now = performance.now(); for (const id in WAITS) { const q = WAITS[id], r = w.polity.rec[id]; if (now > q.t || !r) { delete WAITS[id]; continue; } if (r.office && q.holder !== undefined) r.office.holder = q.holder; for (const f of FIELDS) if (q[f] !== undefined) r[f] = q[f]; }
    SEAT = {}; SAID = {}; for (const id in w.polity.rec) { const r = w.polity.rec[id]; SEAT[id] = !!(r.office && r.office.holder === "player"); SAID[id] = { taxRate: r.taxRate, govType: r.govType }; }
  }
  const map = function () { return JSON.stringify([IS["realm.r"] && Object.keys(IS["realm.r"]).map(function (i) { const q = IS["realm.r"][i]; return [q.over, q.gov, q.st]; }), Object.keys(IS).filter(function (k) { return k.slice(0, 2) === "P."; }).map(function (k) { return IS[k].office && IS[k].office.holder; })]); }; let MAP = "";
  /* (Not before he is in the town, and every file has read in what is his: the line is there while the town is still
     being built. Written down then, he had nothing: whoever joined from the menu lost his money.) */
  let there = 0;
  function visit() {
    if (!guest() || there < 5 || g.mode !== "city" || !g.cityWorld || !IS.P || !IS["realm.v"] && F()) return; dirty = false; const m = map();
    if (V && g.cityWorld === V && m === MAP) { put(V); safe(function () { CBZ.polity.apply(V.polity); }); if (CBZ.polwar && V.war) safe(function () { CBZ.polwar.apply(V.war); }); return; }
    // (a new sheet of paper: polity, polwar and every file of src/frontier look at it afresh when the ledger is another one)
    MAP = m; if (!V || g.cityWorld !== V) { OWN = g.cityWorld; if (OWN.toJSON) return; }
    // (every file that keeps something in the ledger reads it anew from the new sheet, sim/currency.js his very money: so it is written down first, each time)
    if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit);
    const was = V && g.cityWorld === V ? V : OWN, w = Object.assign({}, was); put(w); if (was === OWN) delete w.chair;
    Object.defineProperty(w, "toJSON", { enumerable: false, configurable: true, value: function () { const o = Object.assign({}, this); for (const k of KEYS.concat(["polity", "war", "chair"])) { if (OWN[k] === undefined) delete o[k]; else o[k] = OWN[k]; } return o; } }); V = w; g.cityWorld = w; if (CBZ.cityContinueOn) CBZ.cityContinueOn(was, w);
  }
  function home() { if (!V) { clear(); return; } const v = V, o = OWN; if (g.cityWorld === v && o) { const w = JSON.parse(JSON.stringify(v)); V = OWN = null; g.cityWorld = w; if (CBZ.cityContinueOn) CBZ.cityContinueOn(v, w); } V = OWN = null; clear(); }
  function clear() { for (const k in IS) delete IS[k]; for (const k in HALF) delete HALF[k]; SEAT = {}; SAID = {}; WAITS = {}; MAP = ""; SENT.clear(); dirty = false; }
  // what he has become, and what he has written: seen by looking, whoever's file it was that did it
  function mine() {
    if (!V || g.cityWorld !== V ) return; const now = performance.now();
    for (const r of all()) {
      if (!r || !r.office) continue; const id = r.id, me = r.office.holder === "player"; if (!(id in SEAT)) continue;
      if (me !== SEAT[id]) { SEAT[id] = me; WAITS[id] = Object.assign(WAITS[id] || {}, { t: now + 7000, holder: r.office.holder }); ask("seat", { c: id, on: me ? 1 : 0 }); }
      if (!me && SAID[id] && !WAITS[id]) for (const f of FIELDS) if (r[f] !== SAID[id][f]) r[f] = SAID[id][f];      // (not his to write)
      if (me) for (const f of FIELDS) if (SAID[id] && r[f] !== SAID[id][f]) { SAID[id][f] = r[f]; WAITS[id] = Object.assign(WAITS[id] || {}, { t: now + 7000 }); WAITS[id][f] = r[f]; ask("set", { c: id, f: f, v: r[f] }); }
    }
  }
  const ask = function (op, o) { net.sendEv(Object.assign({ e: "nation", to: net.hostId, op: op }, o)); };

  // ================================================================ what a guest does to a country, done by the host
  /* [whose, what] and which of the arguments is the country he does it in the name of (null: anybody may, a shop pays its duty) */
  const DO = { "realm.pay": 0, "realm.earn": null, "realm.put": 0, "realm.ally": 0, "realm.free": 0, "moves.act": 1, "arms.give": null, "laws.tariff": null, "laws.exempt": null, "laws.contract": null, "laws.blind": null, "polwar.declareWar": 0, "polwar.makePeace": null, "polwar.endWar": null, "takeover.claim": null, "watch.set": 0, "watch.wall": 0, "outcry.order": 0, "generals.win": null, "generals.gift": null, "generals.paid": 0, "generals.rise": null, "generals.refused": null, "exile.put": null, "exile.back": 0, "exile.answer": 0, "exile.order": null, "exile.hand": null, "exile.drop": null };
  const whose = function (k) { const a = k.split("."), f = F(); return /^(?:realm|moves|arms|watch|outcry)$/.test(a[0]) ? f && f[a[0]] : CBZ[a[0]]; };
  let running = false;
  function wrap() { for (const k in DO) { const o = whose(k), n = k.split(".")[1], f = o && o[n]; if (typeof f !== "function" || f._nation) continue; const w = function () { const v = f.apply(this, arguments); if (V && guest() && !running && v !== false) { const a = [].slice.call(arguments, 0, 6); let s = null; try { s = JSON.stringify(a); } catch (e) {} if (s && s.length < 900) ask("do", { f: k, a: s }); } return v; }; for (const q in f) w[q] = f[q]; w._nation = true; o[n] = w; } }
  const same = function (c, a) { const f = F(); return a === c || f && f.realm.id(a) === c || f && f.realm.index(c) === a; };
  function done(m) {
    if (!(m.f in DO)) return; const o = whose(m.f), f = o && o[m.f.split(".")[1]], a = safe(function () { return JSON.parse(m.a); }, null), c = countryOf(m.id), at = DO[m.f]; if (typeof f !== "function" || !Array.isArray(a) || a.some(function (v) { return typeof v === "number" && !isFinite(v); })) return;
    if (at != null && !holds(m.id, a[at]) && !same(c, a[at]) && m.f !== "realm.pay") return; if (m.f === "realm.earn" && !(a[1] < 5e6)) return; if (/^(?:takeover|generals|exile)\./.test(m.f)) for (let i = 0; i < a.length; i++) { if (a[i] === "player") a[i] = "net:" + tag(m.id); else if (a[i] && a[i].you === "player") a[i].you = "net:" + tag(m.id); }      /* ("player" is him, not the one whose machine this is: sitting down in a guest's hand put the HOST at that desk) */ running = true; try { f.apply(o, a); } catch (e) { console.error("[nation]", m.f, e); } running = false; push();
  }
  const holds = function (id, a) { const P = CBZ.polity, f = F(), r = P && P.get(typeof a === "number" && f ? f.realm.id(a) : a); return !!(r && r.office && r.office.holder === "net:" + tag(id)); };
  const called = function (r) { return r.id === "republic" ? "President" : r.kind === "country" ? "Leader of " + r.name : r.kind === "city" ? "Mayor of " + r.name : "Governor of " + r.name; };
  function seat(m) {
    const r = CBZ.polity.get(m.c), h = "net:" + tag(m.id); if (!r || !r.office) return; const was = r.office.holder;
    if (m.on) { if (was === h) return; r.office.holder = h; r.office.deputy = null; r.vacuum = null; wire(tag(m.id) + " is " + called(r) + "."); if (was === "player") { const f = F(), i = f ? f.realm.index(r.id) : -1, B = g.cityWorld && g.cityWorld.chair; if (B && B.t && B.t[i]) B.t[i].s = "lost"; if (CBZ.city && CBZ.city.note) CBZ.city.note(tag(m.id) + " has your chair now.", 5); } }
    else if (was === h) { r.office.holder = null; if (CBZ.officials && CBZ.officials.reseat) safe(function () { CBZ.officials.reseat(r.id); }); wire(tag(m.id) + " is not " + called(r) + " any more."); }
    if (CBZ.cityWorldCommit) safe(CBZ.cityWorldCommit); push();
  }

  // what a guest has agreed on is news for everybody: the host prints it (city/terms.js)
  const TOLD = {}, say = function (t) { if (!guest()) return false; ask("say", { s: String(t).slice(0, 240) }); return true; };
  net.onEv("nation", function (m) {
    if (m.to != null && m.to !== net.id) return;
    if (m.op === "say") { if (!net.isHost() || typeof m.s !== "string") return; const n = Date.now(); if (n - (TOLD[m.id] || 0) < 1500) return; TOLD[m.id] = n; wire(m.s.slice(0, 240)); return; }
    if (m.op === "is" || m.op === "now" || m.op === "wire") { if (m.id !== net.hostId || net.isHost()) return; if (m.op === "is" && typeof m.k === "string" && typeof m.j === "string" && m.n > 0 && m.n < 200) hear(m); else if (m.op === "wire") { if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "news", from: m.from, text: String(m.s) }); } else if (dirty) visit(); return; }
    if (!net.isHost() || !net.players.has(m.id) || g.mode !== "city" || !CBZ.polity) return;
    if (m.op === "hello") push(true, m.id); else if (m.op === "seat") seat(m); else if (m.op === "do") done(m);
    else if (m.op === "set" && FIELDS.indexOf(m.f) >= 0 && holds(m.id, m.c)) { const r = CBZ.polity.get(m.c); if (m.f === "taxRate" && isFinite(m.v)) r.taxRate = Math.max(0, Math.min(0.6, +m.v)); else if (m.f === "govType" && /^[a-z]{3,20}$/.test(m.v)) r.govType = m.v; push(); }
  });
  net.on("join", function (m) { if (net.isHost() && g.mode === "city") setTimeout(function () { push(true, m.id); }, 1500); });
  net.on("welcome", function () { if (!V) clear(); }); net.on("host", function () { SENT.clear(); if (net.isHost()) push(true); }); net.on("_offline", home);
  if (CBZ.onAlways) CBZ.onAlways(48.9, function (dt) { if (g.state === "playing") there += dt; else if (g.state !== "paused") there = 0; if (!net.active) { if (V) home(); return; } if ((acc += dt) < 2) return; acc = 0; if (g.mode !== "city" || g.state !== "playing" && !net.isHost()) return; wrap(); news(); if (net.isHost()) push(); else { if (!IS.P) { ask("hello", {}); return; } if (dirty || g.cityWorld !== V) visit(); mine(); } });
  CBZ.netNation = { say: say, visiting: function () { return !!V && g.cityWorld === V; }, countryOf: countryOf, tag: tag, idOf: idOf, push: push, isNet: function (h) { return NET.test(h || ""); }, size: function () { return { bytes: bytes, keys: SENT.size || Object.keys(IS).length }; } };
})();
