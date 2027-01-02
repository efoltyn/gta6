/* ============================================================
   city/folks.js: WHO THAT IS. One answer for the telephone, the feed and a talk in the street. (Gang City, Frontier)

   OWNER (2026-12-29): "Make the phone messaging, x type twitter app and phone ACTUALLY work for multiplayer and for single player
   not be bullshit fake."

   The world has its people already: whoever lives behind a door (city/residents.js: name, job, hours, home, whose wife), whoever
   stands behind a counter, the crews, the shops, whoever rules. The feed had twelve others per town who lived nowhere. Now an account
   IS one of them, and so is a number you write to: drive there and he opens the door.

     an id     "you" | "u:<player>" | "r:<home>|<n>" one of the town | "p:<name>" somebody with a body and no door of his own |
               "g:<crew>" | "s:<shop>|<x>|<z>" | "c:<country>" whoever rules it | "police:<town>" | "news"

     CBZ.folks
       of(id)            { id, kind, name, first, gender, handle, town, job, work, home, ... }
       id(ped)           the account of a body          ped(id)  his body, if he has one just now
       now(id)           { what: work home lunch out way bed dead jail, place, till }     awake(id)   alive(id)
       land(id)          the country he lives in        likes(id, cid)  -1..1: what he thinks of whoever rules there
       feels(id)         -1..1: what he thinks of YOU   shift(id, n, kind)  after what you wrote him
       list()            everybody who has an account   follows(a, b)   does he follow him (of old)      fans(b)  all who do
       mate(id) kids(id) find(text, town)  by name      face(a)  for the photo booth      line(id)  the number one rings him on
   LOAD: after residents.js, heritage.js. No DOM, no THREE.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.folks) return;
  const g = CBZ.game || (CBZ.game = {}), hyp = Math.hypot, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const RS = function () { return CBZ.residents || null; }, FR = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : null; }, Land = function () { return FR() || CBZ.presLand || null; }, Air = function () { return CBZ.aerial; };
  const h32 = function (s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  // two numbers to one, evenly: asked ten thousand times in one go
  const mix = function (a, b) { let x = Math.imul(a ^ (b + 0x9e3779b9 + (a << 6)), 2246822507); x = Math.imul(x ^ (x >>> 13), 3266489909); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }, slug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); };
  const title = function (s) { s = String(s || "").replace(/\s+/g, " ").trim(); return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)[a-z]/g, function (q) { return q.toUpperCase(); }) : s; };
  const hour = function () { return safe(function () { return +CBZ.citySunHour(); }, 12); };
  const placeAt = function (x, z) { return Air() && Air().name ? safe(function () { return Air().name(x, z); }, "") || "" : ""; };
  const ink = function (s) { return ["#3d6f9e", "#8a5a9e", "#3f8a6a", "#a0603a", "#9e3d5a", "#5a6a9e", "#7a7a3a"][h32(s) % 7]; }, hex = function (n) { return "#" + ("000000" + (+n).toString(16)).slice(-6); };

  // ================================================================ the account, out of its id alone
  const ACC = new Map(); let accOf = null;
  function handle(n, seed) {
    const w = String(n).toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean), a = w[0] || "x", b = w[w.length - 1] || a, k = h32("h" + seed), y = 60 + k % 45;
    return "@" + [a + b, a + "." + b, a + "_" + b.charAt(0), b + a.charAt(0) + (y % 100), "the" + a, a + (y % 100), "real" + a + b.charAt(0), a + b.slice(0, 3)][k % 8];
  }
  function bodyNamed(name) { for (const p of CBZ.cityPeds || []) if (p && p.name === name && !p.dead && !p._parked) return p; return null; }
  const player = function () { const N = CBZ.net; return N && N.active && N.name ? N.name : CBZ.cityPlayerName ? safe(CBZ.cityPlayerName, "") || "You" : g.playerName || "You"; };
  const rules = function () { const f = Land(); if (f && f.moves && f.moves.mine) return safe(function () { return f.moves.mine() >= 0; }, false); const A = CBZ.phoneApps; return !!(A && A.land && A.land.isPresident()); };
  const townName = function (t) { const f = FR(), i = t && f ? f.places.findIndex(function (p) { return p[0] === t; }) : -1, q = i >= 0 && f.towns && f.towns[i]; return q && q.name || t || ""; };
  function lotAt(x, z) { const A = CBZ.city && CBZ.city.arena; for (const l of A && A.shopLots || []) if (l && Math.abs(l.cx - x) < 2 && Math.abs(l.cz - z) < 2) return l; return null; }
  function make(id) {
    const i = id.indexOf(":"), k = i < 0 ? id : id.slice(0, i), v = i < 0 ? "" : id.slice(i + 1), s = h32(id);
    if (k === "you") return { id: id, kind: "you", get name() { const n = player(); return rules() && !FR() && n !== "You" ? "President " + n.split(" ").pop() : n; }, get handle() { return rules() && !Land() ? "@president" : "@" + (slug(player()) || "you"); }, get rules() { return rules(); }, col: "#ff5a36", s: s };
    if (k === "u") return { id: id, kind: "you", net: v, name: v, handle: "@" + (slug(v) || "player"), col: "#2d6cdf", s: s, get rules() { const N = CBZ.netNation, n = N && N.idOf(v); return !!(n != null && N.countryOf(n)); } };
    if (k === "news") return { id: id, kind: "press", name: "News One", handle: "@newsone", col: "#cf1420", mark: "N1", bio: "What happened, where, and who.", s: s };
    if (k === "police") return { id: id, kind: "police", name: v + " Police", handle: "@" + slug(v) + "police", col: "#1f4f9c", mark: "P", town: v, bio: "In an emergency ring us.", s: s };
    if (k === "g") { const G = (CBZ.cityGangs || []).find(function (q) { return q && String(q.id) === v; }), n = G && G.name || v; return { id: id, kind: "crew", gid: G ? G.id : v, name: n, handle: "@" + slug(n.replace(/^the /i, "")), col: G && G.color != null ? hex(G.color) : "#8a2f2f", mark: n.replace(/^the /i, "").charAt(0), bio: G && G.bossName ? G.bossName + " runs it." : "", s: s }; }
    if (Land() && Land().account) { const q = Land().account(id); if (q) { if (q.s == null) q.s = s; return q; } }          // (the real world's own people: president/phone.js)
    if (k === "c") {
      const L = Land(), R = L && L.realm, j = R ? R.index(v) : -1;
      if (R && j >= 0) { const sh = R.short(j), who = function () { return safe(function () { return R.ruler(j); }, null) || {}; }; return { id: id, kind: "ruler", cid: v, get name() { const q = who(); return q.you ? player() : q.name || sh; }, handle: "@" + slug(sh), col: "#7a5cff", mark: sh.charAt(0), flag: v, town: Air() && Air().find && Air().find(sh) ? sh : "", get bio() { return "Rules " + safe(function () { return R.name(j); }, sh) + "."; }, s: s }; }
      const W = CBZ.phoneApps && CBZ.phoneApps.land, q = W && safe(function () { return W.leaderOf(v); }, null), sh = W ? safe(function () { return W.shortName(v); }, v) : v; return { id: id, kind: "ruler", cid: v, name: q ? q.display : sh, handle: "@" + slug(sh) + "gov", col: "#7a5cff", mark: String(sh).charAt(0), flag: v, bio: q ? "Speaks for " + sh + "." : "", s: s };
    }
    if (k === "s") { const q = v.split("|"), lot = lotAt(+q[1], +q[2]), b = lot && lot.building, x = +q[1], z = +q[2]; return { id: id, kind: "shop", name: q[0], shop: lot ? lot.kind || b && b.shop && b.shop.kind || "" : "", handle: "@" + slug(q[0].replace(/^the /i, "")).slice(0, 16), col: b && typeof b.sign === "number" ? hex(b.sign) : "#3f7a5a", mark: q[0].replace(/^the /i, "").charAt(0).toUpperCase(), at: { x: x, z: z }, town: placeAt(x, z), get bio() { const o = hoursOf(this); return o === null ? "Open day and night." : o ? "Open " + clock(o[0]) + " to " + clock(o[1]) + "." : ""; }, s: s }; }
    if (k === "r") return resident(id, v, h32(v));
    if (k === "p") return somebody(id, v, s);
    return { id: id, kind: "person", name: v || id, first: v || id, handle: "@" + slug(id), bio: "", col: "#555", s: s, ghost: true };
  }
  const clock = function (h) { h = ((h % 24) + 24) % 24; const n = Math.floor(h + 0.25), w = n % 12 || 12; return n === 0 || n === 24 ? "midnight" : n === 12 ? "noon" : w + (n % 24 < 12 ? " am" : " pm"); };
  const hoursOf = function (a) { return CBZ.shopHours && a.shop ? safe(function () { const v = CBZ.shopHours(a.shop, a.name); return v === null ? { all: 1 } : v; }, null) : false; };
  function openNow(a) { const o = hoursOf(a); if (!o) return true; if (o.all) return true; const h = hour(); return o[1] > o[0] ? h >= o[0] && h < o[1] : h >= o[0] || h < o[1]; }
  // ---- one who lives behind a door
  function resident(id, key, s) {
    const R = RS(), q = R && R.parse(key); if (!q) return { id: id, kind: "person", name: "Somebody", first: "Somebody", handle: "@gone", bio: "", col: "#555", s: s, ghost: true };
    const w = R.who(q.h, q.i), H = R.hours(q.h, q.i), W = H.work || null, n = w.name || "Somebody", kid = q.i >= 10;
    const a = { id: id, kind: "person", key: key, h: q.h, i: q.i, name: n, first: n.split(" ")[0], gender: w.gender, kid: kid, handle: handle(n, key), tn: q.h.town || null, get town() { return this.tn ? townName(this.tn) : placeAt(q.h.x, q.h.z); }, job: H.job || null, hours: H, home: { x: q.h.x, z: q.h.z, kind: q.h.kind, floor: q.h.floor | 0 }, col: ink(key), s: s,
      work: W && W.name ? { name: title(W.name), kind: W.kind, x: W.x, z: W.z } : null };
    a.bio = H.job === "retired" ? "Retired." : !H.job ? "Between jobs." : a.work ? cap(H.job) + ", " + a.work.name + "." : cap(H.job) + "."; return a;
  }
  // ---- one with a body and no door
  function somebody(id, name, s) {
    const p = bodyNamed(name), J = p && p.job && !/^(resident|none|unemployed)$/i.test(p.job) ? String(p.job).toLowerCase() : null;
    return { id: id, kind: "person", name: name, first: name.split(" ")[0], gender: p ? p.gender : CBZ.nameIsHers && CBZ.nameIsHers(name) ? "f" : "m", handle: handle(name, name), town: p && p.pos ? placeAt(p.pos.x, p.pos.z) : "", job: J, crew: p && p.gang ? p.gang : null, bio: J ? cap(J) + "." : "", col: ink(name), look: p ? lookOf(p) : null, s: s, home: null, work: null };
  }
  function of(id) {
    const w = g.cityWorld; if (accOf !== w) { accOf = w; ACC.clear(); FANS.clear(); } id = String(id);
    let a = ACC.get(id); if (!a) { a = make(id); if (a.ghost && a.key == null && /^r:/.test(id)) return a; ACC.set(id, a); if (ACC.size > 900) { let n = 0; for (const k of ACC.keys()) { if (k !== id) ACC.delete(k); if (++n > 200) break; } } } return a;
  }

  // ================================================================ his body, and where he is
  function ped(id) { const a = of(id); if (a.kind !== "person") return a.kind === "crew" ? (function () { const G = (CBZ.cityGangs || []).find(function (q) { return q && q.id === a.gid; }); return G && G.boss && !G.boss.dead ? G.boss : null; })() : null; if (a.key) { const b = RS() && RS().body(a.key); return b && typeof b === "object" && b.pos && !b._parked ? b : null; } return bodyNamed(a.name); }
  function idOf(p) { if (!p) return null; if (p._res) return "r:" + p._res; if (p._leased && RS() && RS().byId(p._leased)) return "r:" + p._leased + "|0"; return p.name ? "p:" + p.name : null; }
  function alive(id) { const a = of(id); if (a.kind !== "person") return true; if (a.key) return !!(RS() && a.h && (a.kid || RS().alive(a.h, a.i))); if (a.ghost) return true; const D = dead(); return !D[a.name] && !(CBZ.cityPeds || []).some(function (p) { return p && p.dead && p.name === a.name; }); }
  const dead = function () { const w = g.cityWorld; return w && w.phone && w.phone.dead || {}; };
  /* what he is doing, by his clock and his body. `till`: the hour it ends */
  function now(id) {
    const a = of(id), p = ped(id); if (!alive(id)) return { what: "dead", place: "" };
    if (p && (p.arrested || p.detained || p._custody || CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(p); }, false))) return { what: "jail", place: "" };
    if (a.key && CBZ.custody && CBZ.custody.reserved && safe(function () { return CBZ.custody.reserved(a.key); }, false)) return { what: "jail", place: "" };
    if (a.key) { const R = RS(), q = R.at(a.h, a.i), H = a.hours, h = hour(); if (p && !q.in) { const at = placeAt(p.pos.x, p.pos.z); return { what: q.what, place: q.what === "work" && a.work ? a.work.name : at, till: q.what === "work" ? H.b : null, near: p }; } return { what: q.bed ? "bed" : q.in ? "home" : q.what, eat: q.eat, place: q.in ? "" : q.what === "work" && a.work ? a.work.name : a.town, till: q.bed ? (H.night ? 14.8 : H.wake) : q.what === "work" ? H.b : q.what === "lunch" ? h + 0.6 : null }; }
    if (p) return { what: p.asleep ? "bed" : p.vendor || p.staffPost ? "work" : "out", place: placeAt(p.pos.x, p.pos.z), near: p };
    const h = hour(); return { what: a.kind === "person" && (h < 6 || h > 23.5) ? "bed" : "out", place: "", till: 7 };
  }
  const awake = function (id) { const n = now(id); return n.what !== "bed" && n.what !== "dead" && n.what !== "jail"; };
  const mate = function (id) { const a = of(id); if (!a.key || a.kid || a.h.n < 2 || a.h.kind === "metro") return null; const o = "r:" + RS().key(a.h, a.i ^ 1); return alive(o) ? o : null; }, late = function (id) { const a = of(id); if (!a.key || a.kid || a.h.n < 2 || a.h.kind === "metro") return null; const o = "r:" + RS().key(a.h, a.i ^ 1); return alive(o) ? null : o; };
  const kids = function (id) { const a = of(id), o = []; if (a.key && a.i < 2) for (let k = 0; k < RS().kids(a.h); k++) { const w = RS().who(a.h, 10 + k); o.push({ name: String(w.name || "").split(" ")[0], age: w.age }); } return o; };

  // ================================================================ his country, and what he thinks of whoever has it
  function land(id) {
    const a = of(id), f = FR(); if (a.kind === "ruler") return a.cid; if (!f || !f.realm) { const P = CBZ.polity; return P && P.get && P.get("republic") ? "republic" : null; }
    let i = a.tn ? f.places.findIndex(function (p) { return p[0] === a.tn; }) : -1; if (i < 0 && a.town) i = f.places.findIndex(function (p) { return p[0] === a.town; }); if (i < 0) return null; return f.realm.id(f.realm.head ? f.realm.head(i) : i);
  }
  const approval = function (cid) { const N = CBZ.presLand && cid === "republic" ? CBZ.presLand.facts() : null; if (N) return N.like; const P = CBZ.polity, r = P && P.get ? P.get(cid) : null; return r && isFinite(r.approval) ? +r.approval : 50; };
  // as many of a hundred are for him as his approval says, always the same ones first
  const LEAN = {}, lean = function (s, cid) { const k = LEAN[cid] || (LEAN[cid] = h32("lean" + cid) | 0), d = approval(cid) - mix(s | 0, k) * 100; return Math.max(-1, Math.min(1, d / 45)); };
  const likes = function (id, cid) { return lean(of(id).s, cid); };
  const book = function () { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : g.cityWorld; if (!w) return { re: {}, dead: {} }; const b = w.phone || (w.phone = {}); if (!b.re) b.re = {}; if (!b.dead) b.dead = {}; return b; };
  function feels(id) {
    const a = of(id), p = ped(id), f = FR(); let v = (book().re[id] || 0) + (mix(a.s | 0, 77) - 0.5) * 0.24; if (p && CBZ.cityBond) v += safe(function () { return CBZ.cityBond(p); }, 0) * 0.9;
    if (f && f.regard && a.tn) { const i = f.places.findIndex(function (q) { return q[0] === a.tn; }); if (i >= 0) v += safe(function () { return f.regard(i).points; }, 0) / 160; }
    const mine = CBZ.terms && CBZ.terms.land ? safe(function () { return CBZ.terms.land.mine(); }, null) : null; if (mine && mine === land(id)) v += likes(id, mine) * 0.5;
    return Math.max(-1, Math.min(1, v));
  }
  function shift(id, n, kind) { const b = book(); b.re[id] = Math.max(-1, Math.min(1, (b.re[id] || 0) + n)); const K = Object.keys(b.re); if (K.length > 160) delete b.re[K[0]]; const p = ped(id); if (p && CBZ.cityRelShift && kind) safe(function () { CBZ.cityRelShift(p, kind, 1); }, 0); if (CBZ.cityWorldMarkDirty) safe(CBZ.cityWorldMarkDirty, 0); return b.re[id]; }

  // ================================================================ everybody who has an account, and who follows whom
  /* Thirty thousand people, kept as numbers: whose home (its place in R.homes()), which of it, and his own number. A row is made
     when somebody asks for one: { h, i: his home, s: his number, n: the same in 24 bits (what a list of followers is kept as),
     k: his account, t: his town } */
  class Row { constructor(h, i, s) { this.h = h; this.i = i; this.s = s; } get n() { return this.s & 0xffffff; } get k() { return "r:" + this.h.id + "|" + this.i; } get t() { return this.h.town || ""; } }
  const REG = { length: 0, homes: null, home: null, which: null, num: null, at: function (k) { return this.put(k, new Row(null, 0, 0)); }, put: function (k, x) { x.h = this.homes[this.home[k]]; x.i = this.which[k]; x.s = this.num[k]; return x; } };
  let regN = -1, regG = 0, POP = new Map(), NUM = null;        // (NUM: the rows' places, in the order of their n; made when somebody is first asked for by number)
  /* A HOUSE THAT IS FURNISHED PUTS ITS REAL FLATS IN THE PLACE OF THE GUESSED ONE, one home in thirteen thousand: the rows and the
     names of all the others are copied as they stand (a home knows where its own begin: _ra, how many: _rc, of which list: _rg). */
  function list() {
    const R = RS(), H = R ? R.homes() : NOBODY; if (H === REG.homes && H.length === regN) return REG; regN = H.length; POP = new Map(); FANS.clear(); NUM = null;
    const many = function (h) { return h.kind === "room" ? 0 : h.kind === "metro" ? Math.min(h.n, 6) : h.n; }; let most = 0, n = 0; for (const h of H) most += many(h);
    const home = new Uint32Array(most), which = new Uint16Array(most), num = new Uint32Array(most), F = new Uint16Array(most), L = new Uint16Array(most), W0 = REG.which, S0 = REG.num, F0 = NAMES.F, L0 = NAMES.L, was = regG++;
    for (let j = 0; j < H.length; j++) {
      const h = H[j], m = many(h), t = h.town || "", from = n;
      if (h._rg === was && h._rm === m) for (let o = h._ra, e = o + h._rc; o < e; o++) { home[n] = j; which[n] = W0[o]; num[n] = S0[o]; F[n] = F0[o]; L[n++] = L0[o]; }
      else for (let i = 0; i < m; i++) { const s = h32(h.id + "|" + i); if (s % 100 < 9) continue; home[n] = j; which[n] = i; num[n++] = s; }
      h._rg = regG; h._rm = m; h._ra = from; h._rc = n - from; if (n > from) POP.set(t, (POP.get(t) || 0) + n - from);
    }
    NAMES.F = F.slice(0, n); NAMES.L = L.slice(0, n); NAMES.n = 0; NAMES.H = null;
    REG.homes = H; REG.home = home.slice(0, n); REG.which = which.slice(0, n); REG.num = num.slice(0, n); REG.length = n; return REG;
  }
  const NOBODY = [], SCR = new Row(null, 0, 0);      // (SCR: the one row a walk through all of them uses again and again)
  const rowAwake = function (x) { return RS().alive(x.h, x.i) && !RS().at(x.h, x.i).bed; }, num = function (id) { return /^r:/.test(id) ? h32(id.slice(2)) & 0xffffff : null; }, byNum = function (n) {
    const R = list(), S = R.num; if (!NUM) { const A = new Float64Array(S.length); for (let i = 0; i < A.length; i++) A[i] = (S[i] & 0xffffff) * 1048576 + i; A.sort(); NUM = Uint32Array.from(A, function (v) { return v % 1048576; }); }
    let lo = 0, hi = NUM.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((S[NUM[m]] & 0xffffff) <= n) lo = m + 1; else hi = m; }
    return lo && (S[NUM[lo - 1]] & 0xffffff) === n ? R.at(NUM[lo - 1]) : null;      // (two of one number: the later)
  };
  const ROW = new WeakMap(), rowOf = function (id) { const a = of(id); let r = ROW.get(a); if (!r || r.k !== id) ROW.set(a, r = { k: id, s: a.s, n: a.s & 0xffffff, t: "", h: null, i: 0, a: a }); r.t = a.tn || a.town || ""; r.h = a.h || null; r.i = a.i; r.s = a.s; return r; };
  // how many know somebody: a few in every town are the ones everybody follows
  const fame = function (s) { const u = (s >>> 7) % 1000 / 1000; return u > 0.985 ? 9 : u > 0.93 ? 3 : 0.5 + u; };
  function chance(x, b, bt) {
    const k = b.a.kind; if (k === "press") return 0.42; if (k === "you") return 0;
    const home = x.t && x.t === bt; if (k === "police") return home ? 0.22 : 0.002; if (k === "ruler") { if (home) return 0.38; const c = b.cid || (b.cid = b.a.cid); return b.of.get(x.t) === c ? 0.38 : 0.03; } if (k === "crew") return 0.02;
    if (k === "shop") return home ? Math.min(0.5, 40 / (POP.get(bt) || 40)) * 0.5 : 0.0005; if (x.h && b.h && x.h === b.h) return 0.94; if (b.a.home && x.h && hyp(x.h.x - b.a.home.x, x.h.z - b.a.home.z) < 45) return 0.3; return home ? Math.min(0.45, 16 / (POP.get(bt) || 60)) * fame(b.s) : 0.0004 * fame(b.s);
  }
  // (a ruler's towns, and who has them: looked up again every few seconds, as landT is)
  function towns(b) { if (b.a.kind !== "ruler") return b; const c = Math.floor((CBZ.now || 0) / 4000); if (b.of && b.at === c) return b; const m = new Map(), f = FR(); if (f && f.realm) f.places.forEach(function (p, i) { m.set(p[0], f.realm.id(f.realm.head ? f.realm.head(i) : i)); }); b.of = m; b.at = c; return b; }
  // (of old: what somebody has done since is in the feed's own book, city/holler.js)
  function follows(x, id) { list(); const b = towns(rowOf(id)), q = typeof x === "string" ? rowOf(x) : x; if (q.k === id) return false; return mix(q.s, b.s | 0) < chance(q, b, b.t); }
  const FANS = new Map();                            // (account -> the places of those who do, in the list)
  // (up to thirty thousand rows are gone through: for whoever can wait a thousand at a time, twenty to forty milliseconds in one go)
  function* fansSteps(id) {
    list(); let b = towns(rowOf(id)), of = REG.num, A = [];
    for (let k = 0; k < REG.length; k++) {
      const x = REG.put(k, SCR); if (mix(x.s, b.s | 0) < chance(x, b, b.t) && !(x.s === b.s && x.k === id)) A.push(k);
      if (k % 1000 === 999) { yield; list(); if (REG.num !== of) { b = towns(rowOf(id)); of = REG.num; A = []; k = -1; } }
    }
    const L = Uint32Array.from(A); FANS.set(id, L); if (FANS.size > 60) FANS.delete(FANS.keys().next().value); return L;
  }
  function fansAt(id) { list(); const L = FANS.get(id); if (L) return L; const it = fansSteps(id); let r; while (!(r = it.next()).done); return r.value; }
  const fanCount = function (id) { return fansAt(id).length; };
  function names(L, most) { const o = []; for (let j = 0; j < L.length && j < most; j++) o.push(REG.put(L[j], SCR).k); return o; }
  function fans(id, most) { return names(fansAt(id), most); }
  const ASKED = new Map();                           // account -> who waits for his followers
  function fansSoon(id, most, fn) {
    list(); const L = FANS.get(id); if (L || !CBZ.inPieces) return fn(names(L || fansAt(id), most));
    const w = ASKED.get(id); if (w) { w.push([fn, most]); return; } const W = [[fn, most]]; ASKED.set(id, W);
    CBZ.inPieces((function* () { let got = []; try { got = yield* fansSteps(id); } finally { ASKED.delete(id); } for (const f of W) f[0](names(got, f[1])); })(), { name: "who follows him" });
  }
  // whom he follows: his own people, his street, his shops and whoever rules him
  function idols(id) { list(); const x = rowOf(id), o = []; if (!x.h) return o; const T = [["news", 1]]; const c = land(id); if (c) T.push(["c:" + c, 1]); if (x.t) T.push(["police:" + x.t, 1]); for (const q of T) if (follows(x, q[0])) o.push(q[0]); const him = { a: PERSON, h: null, s: 0 }; for (let k = 0; k < REG.length; k++) { const q = REG.put(k, SCR); him.h = q.h; him.s = q.s; if (q.t === x.t && mix(x.s, q.s | 0) < chance(x, him, q.t) && !(q.s === x.s && q.k === id)) o.push(q.k); } return o; }
  const PERSON = { kind: "person", home: null };
  // the country of a town, asked ten thousand times: kept for a few seconds
  const LANDS = new Map(); let landsAt = -1; function landT(t) { const c = Math.floor((CBZ.now || 0) / 4000); if (c !== landsAt) { landsAt = c; LANDS.clear(); } let v = LANDS.get(t); if (v === undefined) { const f = FR(); if (f && f.realm) { const i = f.places.findIndex(function (p) { return p[0] === t; }); v = i >= 0 ? f.realm.id(f.realm.head ? f.realm.head(i) : i) : null; } else v = CBZ.polity && CBZ.polity.get && CBZ.polity.get("republic") ? "republic" : null; LANDS.set(t, v); } return v; }
  const pop = function (t) { list(); if (t != null) return POP.get(t) || 0; return REG.length; }, popLand = function (cid) { list(); let n = 0; for (const [t, k] of POP) if (landT(t) === cid) n += k; return n; };
  // somebody of that town who is up, near a spot if one is given
  function someone(town, at, not) { const L = list(); if (!L.length) return null; let b = null, bd = 1e18; for (let k = 0; k < 90; k++) { const x = L.at(Math.random() * L.length | 0); if (town != null && x.t !== town || not && not.indexOf(x.k) >= 0) continue; const d = at ? hyp(x.h.x - at.x, x.h.z - at.z) : 0; if (d >= bd || !rowAwake(x)) continue; b = x; bd = d; if (!at) break; } if (!b && town != null) for (let k = 0, o = Math.random() * L.length | 0; k < L.length; k++) { const x = L.put((o + k) % L.length, SCR); if (x.t === town && !(not && not.indexOf(x.k) >= 0) && rowAwake(x)) { b = x; break; } } return b ? b.k : null; }

  // ================================================================ found by name
  /* Every row's name in small letters, in the order of the rows: F its first word, L the rest of it, as places in the book of words (thirty
     thousand names of a thousand words: as thirty thousand strings they were 5 MB). 0: not asked yet; 1 and 1: he has none. n: asked up to there */
  const NAMES = { F: new Uint16Array(0), L: new Uint16Array(0), n: 0, H: null }, WORDS = [null, ""], WORD = new Map([["", 1]]);
  const word = function (s) { let k = WORD.get(s); if (!k) { k = WORDS.length; WORDS.push(s); WORD.set(s, k); } return k; };
  const nameAt = function (k) { const l = NAMES.L[k]; return l > 1 ? WORDS[NAMES.F[k]] + " " + WORDS[l] : WORDS[NAMES.F[k]] || ""; };
  function index(ms) {
    const R = list(), t0 = performance.now(); let k = 0;
    while (NAMES.n < R.length) { const i = NAMES.n++; if (NAMES.F[i]) continue; const x = R.put(i, SCR), w = RS().who(x.h, x.i, true), s = w.name ? w.name.toLowerCase() : "", j = s.indexOf(" "); NAMES.F[i] = word(j < 0 ? s : s.slice(0, j)); NAMES.L[i] = j < 0 ? 1 : word(s.slice(j + 1)); if (ms && ++k % 24 === 0 && performance.now() - t0 > ms) return false; }
    return true;
  }
  function find(text, town, most) {
    const t = " " + String(text || "").toLowerCase().replace(/[^a-z' @]/g, " ").replace(/\s+/g, " ").trim() + " ", o = [], put = function (id) { if (id && o.indexOf(id) < 0) o.push(id); }; if (t.length < 4) return o; const q = t.trim();
    for (const G of CBZ.cityGangs || []) if (G && G.name && !G.isPlayer) { const n = G.name.toLowerCase().replace(/^the /, ""); if (n.indexOf(q) === 0 || t.indexOf(" " + n + " ") >= 0) put("g:" + G.id); }
    const f = Land(); if (f && f.realm) f.places.forEach(function (p, i) { const r = safe(function () { return f.realm.ruler(i); }, null), s = String(f.realm.short(i)).toLowerCase(); if (r && !r.you && r.name && (r.name.toLowerCase().indexOf(q) >= 0 || t.indexOf(" " + r.name.toLowerCase() + " ") >= 0 || q === s)) put("c:" + f.realm.id(i)); });
    for (const p of CBZ.cityPeds || []) if (p && p.name && !p.dead && !p._parked && / /.test(p.name)) { const n = p.name.toLowerCase(); if (n.indexOf(q) === 0 || t.indexOf(" " + n + " ") >= 0) put(idOf(p)); if (o.length > 30) break; }
    if (/@/.test(text)) { index(0); if (!NAMES.H) { NAMES.H = new Map(); for (let k = 0; k < REG.length; k++) { const n = nameAt(k); if (n) { const id = REG.put(k, SCR).k; NAMES.H.set(handle(n, id.slice(2)), id); } } } for (const w of String(text).toLowerCase().match(/@[a-z0-9._]+/g) || []) { const v = NAMES.H.get(w.replace(/\.+$/, "")); if (v) put(v); } if (/^\s*@\S+\s*$/.test(text)) return o; }
    index(0); const A = []; for (let k = 0; k < REG.length; k++) { const n = " " + nameAt(k); if (n.length > 1 && (n.indexOf(" " + q) >= 0 || t.indexOf(n + " ") >= 0)) A.push(REG.at(k)); }
    A.sort(function (a, b) { return (b.t === town) - (a.t === town); }); for (const x of A.slice(0, most || 24)) put(x.k);
    const S = CBZ.city && CBZ.city.arena && CBZ.city.arena.shopLots || []; for (const l of S) { const b = l && l.building; if (b && b.name && b.name.toLowerCase().indexOf(q) >= 0) put(shopId(l)); if (o.length > 40) break; }
    return o.slice(0, most || 24);
  }
  const shopId = function (l) { return "s:" + title(l.building.name) + "|" + Math.round(l.cx) + "|" + Math.round(l.cz); };

  // ================================================================ his face, for the photo booth
  function lookOf(p) { const c = p.char || {}, s = c.skinSlots, h = s && s.hair && s.hair[0]; return { build: p.gender === "f" ? "f" : "m", skin: c.skinTone, hair: h && h.material && h.material.color && h.material.color.getHex ? h.material.color.getHex() : undefined, hairStyle: h && h.userData ? h.userData.hairStyle : undefined, outfit: CBZ.cityOutfitOf ? safe(function () { return CBZ.cityOutfitOf(p); }, null) : null, age: p.ageYears, own: c.look ? Object.assign({}, c.look, c.faceRest ? { faceId: c.faceRest.id } : null) : undefined }; }
  // as he walks past in the street (city/streetlife.js paintRig): the same skin, hair, face and shirt
  function lookOfRes(a) {
    const SL = CBZ.streetLife, C = CBZ.crowdGPU, n = SL && SL.lookOf ? safe(function () { return SL.lookOf(a.key); }, 0) : 0, L = n && C && C.lookOf ? safe(function () { return C.lookOf(n); }, null) : null; if (!L) return null;
    const seed = h32(a.key) | 0, own = { skin: L.skin, hair: L.hair, heritage: L.heritage || (CBZ.heritageLike ? CBZ.heritageLike(L.skin, L.hair, seed) : undefined), years: C.greyed ? { elder: 1, old: 2 }[C.greyed(L.hair)] | 0 : 0, bodySeed: seed };
    return { build: a.gender === "f" ? "f" : "m", skin: L.skin, hair: L.hair, hairStyle: L.hairStyle, own: own, outfit: { id: "street" + [L.shirt, L.pants, L.sleeve].join("-"), colors: { legs: L.pants, torso: L.shirt, collar: L.shirt, arms: L.sleeve, shoes: L.shoes } } };
  }
  function face(a) {
    if (a.kind === "you") { if (a.net) { const N = CBZ.netNation, n = N && N.idOf(a.net), r = n != null && CBZ.netRemoteActor ? CBZ.netRemoteActor(n) : null; return r && r.char ? { id: a.id + (r._dressN || ""), spec: { ped: r, rig: r.char } } : null; } const y = CBZ.city && CBZ.city.playerActor || CBZ.player; return y ? { id: "you" + (g.cityMasked ? "m" : ""), spec: { ped: y, rig: CBZ.playerChar } } : null; }
    if (a.kind !== "person" || a.ghost) return null; if (!a.look) { const p = ped(a.id); a.look = p && p.char ? lookOf(p) : a.key ? lookOfRes(a) : null; if (!a.look) { const H = CBZ.somebody ? safe(function () { return CBZ.somebody(a.id, { name: a.name, fem: a.gender === "f", age: [24, 60] }); }, null) : null; a.look = { build: a.gender === "f" ? "f" : "m", skin: H ? H.skin : undefined, hair: H ? H.hair : undefined, hairStyle: H ? H.hairStyle : undefined, own: H, age: H ? H.age : 34, outfit: null }; } } return { id: a.id, spec: a.look };
  }

  // the number one rings him on (city/phone_apps.js): whoever rules and whoever runs a crew have one already
  function line(id) { const a = of(id), f = FR(); if (a.kind === "crew") return "gang:" + a.gid; if (a.kind === "ruler") return f && f.realm ? "land:" + f.realm.index(a.cid) : CBZ.presLand ? id : "leader:" + a.cid; if (a.kind === "police") return "police-dispatch"; return id; }
  // ... and back
  function ofLine(n) { n = String(n || ""); const f = FR(), m = /^(gang|land|leader):(.+)$/.exec(n); if (m) return m[1] === "gang" ? "g:" + m[2] : m[1] === "leader" ? "c:" + m[2] : f && f.realm ? "c:" + f.realm.id(+m[2]) : null; return /^(?:r|p|s|g|c|u|m):/.test(n) ? n : null; }

  CBZ.folks = { of: of, id: idOf, ped: ped, now: now, awake: awake, alive: alive, mate: mate, late: late, kids: kids, land: land, approval: approval, likes: likes, lean: lean, num: num, byNum: byNum, rowAwake: rowAwake, landT: landT, pop: pop, popLand: popLand, someone: someone, feels: feels, shift: shift, book: book, list: list, row: rowOf, follows: follows, fans: fans, fansSoon: fansSoon, fanCount: fanCount, idols: idols, find: find, index: index, face: face, line: line, ofLine: ofLine, shop: shopId, open: openNow, rules: rules, place: placeAt, town: townName, title: title, clock: clock, h32: h32, mix: mix, handle: handle };
})();
