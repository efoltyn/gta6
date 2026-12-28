/* ============================================================
   city/holler.js — HOLLER: who says what about what happened, and what comes of
   what HE says. (Gang City, Frontier.) No DOM, no THREE: city/holler_screen.js
   draws it on the phone.

   OWNER: "make the tvs and social media in the game realer rn its dumb very few
   options and shitty looking."

   WHAT WAS HERE (city/phone_apps.js). Forty lines at most, a letter in a circle
   for a face, twelve citizens made up out of two lists of names who lived
   nowhere, and one to three finished sentences he could press.

   WHO IS ON IT. People of this world. When something happens the one who tells
   it is somebody who was standing there (a real ped, his face, his clothes);
   the shop across the street speaks as the shop; the crews, the police of the
   town, News One, whoever rules a country. Where nobody stands, in a town four
   kilometres off, a few people live who are always the same (resident). Nobody
   posts about nothing: a post has a story (city/newsroom.js CBZ.news.on) or
   something HE posted.

   WHAT HE DID is on it within half a minute (deed): a killing, a robbery, a car
   with somebody in it, a crash, a bomb, a war he signed. It is told by those who
   stood there and could see him, awake and with no wall between; by what he had
   on, mask or no mask, and by his name only when one of them knows him and he
   showed his face. Whoever does it where nobody stands reads nothing about it.

   LIKES GROW by the clock, not by a counter: a post has a pull and a pace
   (pull * (1 - e^(-age/pace))), read when it is drawn.

   WHAT HE DOES, AND THE WORLD ANSWERS
     Photo      his place is on it. If they look for him, the police read it, and
                a crew that hates him as well. Deleted in time, they have not
     Threaten   a crew: they are provoked, they answer; they come if they know where
     Advertise  what is in his pocket, or his hands: buyers walk up to him, real
                ones off the street; sometimes one of them rings the police
     Invite     people come to where he stands. So does everybody else who read it
     Deny       believed if he wore a mask. If not, somebody was there
     Go live    the more happens the more watch; whoever watches knows where he is
     and whoever rules a country has its business there: war, peace, pacts
   Like, Reply, Follow, Block, Message, Delete on other people's. Messages are
   answered by who it is and what he thinks of him, or not.

   FOLLOWERS are how many come, how many buy, how loud a threat is.

   Kept with the life: cityWorld.holler.
   PUBLIC: CBZ.holler = { feed, thread, account, by, you, like, reply, REPLIES,
     suspect, follow, block, remove, compose, kinds, choose, aim, rewrite, picture, send,
     live, dms, talk, WORDS, write, notices, unread, seen, add, dm, kind, face, audit }
   LOAD: after newsroom.js, aerial.js and phone_apps.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.holler) return;
  const g = CBZ.game || (CBZ.game = {}), hyp = Math.hypot;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const N = function () { return CBZ.news; }, Air = function () { return CBZ.aerial; }, L = function () { return CBZ.phoneApps && CBZ.phoneApps.land; }, P = function () { return CBZ.player; }, F = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : CBZ.presLand || null; };
  const clean = function (s) { return String(s == null ? "" : s).replace(/\s*[·•—–]\s*/g, ", ").replace(/…/g, "...").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").trim(); };
  const h32 = function (s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }, h01 = function (s) { return (h32(s) % 9973) / 9973; };
  const hour = function () { return safe(function () { return +CBZ.citySunHour(); }, 12); }, day = function () { return safe(function () { return CBZ.worldDay() | 0; }, 0); };
  const cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  let CLOCK = 0, SEQ = 0;
  const pick = function (a, s) { return a[Math.floor(h01(s + "|" + SEQ) * a.length) % a.length]; };
  const said = [];                                                  // the last lines used: nobody repeats the one before him
  function line(a, s) { let q = a; if (a.length > 1) { q = a.filter(function (x) { return said.indexOf(x) < 0; }); if (!q.length) { const near = said.slice(-Math.floor(a.length * 2.5)), last = a.map(function (x) { return near.lastIndexOf(x); }), m = Math.min.apply(null, last); q = a.filter(function (x, i) { return last[i] === m; }); } } const x = pick(q, s); said.push(x); if (said.length > 40) said.shift(); return x; }

  /* ========================================================================
     1. WHO THEY ARE. An account is made from its id alone, so a saved post finds
        its author again:
          you | news | police:<town> | p:<name> | r:<town>:<n> | g:<crew> |
          s:<shop>|<x>|<z> | c:<country>
     ======================================================================== */
  const ACC = new Map();
  function ped(name) { for (const p of CBZ.cityPeds || []) if (p && p.name === name && !p.dead) return p; return null; }
  function handle(n, seed) {
    const w = String(n).toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean), a = w[0] || "x", b = w[w.length - 1] || a, k = h32("h" + seed), y = 60 + k % 45;
    return "@" + [a + b, a + "." + b, a + "_" + b.charAt(0), b + a.charAt(0) + (y % 100), "the" + a, a + (y % 100), "real" + a + b.charAt(0), a + b.slice(0, 3)][k % 8];
  }
  const LOOKS = ["denim_jacket", "tracksuit", "suit", "bartender", "wifebeater"];
  const JOBS = ["drives a lorry", "fixes engines", "teaches school", "pours coffee", "works nights", "grows apples", "sells shoes", "is a nurse", "runs a kitchen", "lays bricks", "sings on Fridays", "between jobs"];
  function make(id) {
    const i = id.indexOf(":"), k = i < 0 ? id : id.slice(0, i), v = i < 0 ? "" : id.slice(i + 1);
    if (k === "you") return { id: id, kind: "you", get name() { return yourName(); }, get handle() { return yourHandle(); }, col: "#ff5a36" };
    if (k === "news") return { id: id, kind: "press", name: "News One", handle: "@newsone", col: "#cf1420", mark: "N1", f: 412000, bio: "What happened, where, and who." };
    if (k === "police") return { id: id, kind: "police", name: v + " Police", handle: "@" + v.toLowerCase().replace(/[^a-z]/g, "") + "police", col: "#1f4f9c", mark: "P", town: v, f: 9000 + h32(v) % 30000, bio: "Emergencies: ring us. Do not write to us." };
    if (k === "g") { const G = (CBZ.cityGangs || []).find(function (q) { return q && String(q.id) === v; }); const n = G && G.name || v; return { id: id, kind: "crew", gid: G ? G.id : v, name: n, handle: "@" + n.toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]/g, ""), col: G && G.color != null ? "#" + ("000000" + (+G.color).toString(16)).slice(-6) : "#8a2f2f", mark: n.replace(/^the /i, "").charAt(0), f: 1500 + h32(v) % 9000, bio: G && G.bossName ? G.bossName + " runs it." : "" }; }
    if (F() && F().account) { const q = F().account(id); if (q) return q; }                                  // (the real world's own people: president/phone.js)
    if (k === "c" && F() && F().realm && F().realm.index(v) >= 0) { const R = F().realm, i2 = R.index(v), q = safe(function () { return R.ruler(i2); }, null) || {}, sh = R.short(i2); return { id: id, kind: "ruler", cid: v, name: q.name || sh, handle: "@" + sh.toLowerCase().replace(/[^a-z]/g, ""), col: "#7a5cff", mark: sh.charAt(0), flag: v, town: Air() && Air().find(sh) ? sh : "", f: 4000 + h32(v) % 90000, bio: "Rules " + safe(function () { return R.name(i2); }, sh) + "." }; }
    if (k === "c") { const W = L(), q = W && safe(function () { return W.leaderOf(v); }, null), sh = W ? safe(function () { return W.shortName(v); }, v) : v; return { id: id, kind: "ruler", cid: v, name: q ? q.display : sh, handle: "@" + String(sh).toLowerCase().replace(/[^a-z]/g, "") + "gov", col: "#7a5cff", mark: String(sh).charAt(0), flag: v, f: 80000 + h32(v) % 900000, bio: q ? "Speaks for " + sh + "." : "" }; }
    if (k === "s") { const q = v.split("|"), lot = lotAt(+q[1], +q[2]), b = lot && lot.building; return { id: id, kind: "shop", name: q[0], handle: "@" + q[0].toLowerCase().replace(/^the /, "").replace(/[^a-z0-9]/g, "").slice(0, 16), col: b && typeof b.sign === "number" ? "#" + ("000000" + b.sign.toString(16)).slice(-6) : "#3f7a5a", mark: q[0].replace(/^the /i, "").charAt(0).toUpperCase(), at: { x: +q[1], z: +q[2] }, town: Air() ? Air().name(+q[1], +q[2]) : "", f: 90 + h32(v) % 2600, bio: "Open every day." }; }
    if (k === "r") {
      const q = v.split(":"), s = h32("res" + v), fem = !!(s & 1); let x = s; const rng = function () { x = Math.imul(x ^ (x >>> 15), 2246822507) + 0x6d2b79f5 | 0; return ((x ^ (x >>> 13)) >>> 0) / 4294967296; };
      const n = safe(function () { return CBZ.cityMintName(rng, fem ? "f" : "m"); }, null) || ["Rosa", "Milo", "Jana", "Ben", "Edith", "Karl"][s % 6] + " " + ["Lind", "Haas", "Okafor", "Reyes", "Brandt", "Moss"][(s >>> 4) % 6], H = CBZ.somebody ? safe(function () { return CBZ.somebody("holler|" + v, { name: n, fem: fem, age: [22, 61] }); }, null) : null, cat = CBZ.cityOutfitCatalog ? safe(CBZ.cityOutfitCatalog, null) : null;
      return { id: id, kind: "person", name: n, handle: handle(n, v), town: q[0], f: 40 + s % 700, bio: cap(JOBS[(s >>> 7) % JOBS.length]) + ".", col: hue(v), look: { build: fem ? "f" : "m", skin: H ? H.skin : undefined, hair: H ? H.hair : undefined, hairStyle: H ? H.hairStyle : undefined, own: H, outfit: cat ? cat[LOOKS[(s >>> 3) % LOOKS.length]] || null : null, age: H ? H.age : 22 + (s >>> 5) % 40 } };
    }
    if (k === "p") { const p = ped(v), s = h32("p" + v), J = p && p.job && !/^resident$/i.test(p.job) ? String(p.job) : ""; return { id: id, kind: "person", name: v, handle: handle(v, v), f: 30 + s % 900 + (p && p.wealth > 0.7 ? 4000 : 0), bio: J ? cap(J) + "." : cap(JOBS[(s >>> 7) % JOBS.length]) + ".", town: p && p.pos && Air() ? Air().name(p.pos.x, p.pos.z) : "", col: hue(v), look: p ? lookOf(p) : null }; }
    return { id: id, kind: "person", name: v || id, handle: "@" + id.replace(/[^a-z]/gi, "").toLowerCase(), f: 10, bio: "", col: "#555" };
  }
  const hue = function (s) { return ["#3d6f9e", "#8a5a9e", "#3f8a6a", "#a0603a", "#9e3d5a", "#5a6a9e", "#7a7a3a"][h32(s) % 7]; };
  // his look as he stood there, kept: a minute later he is round the corner and gone
  function lookOf(p) { const c = p.char || {}, s = c.skinSlots, h = s && s.hair && s.hair[0]; return { build: p.gender === "f" ? "f" : "m", skin: c.skinTone, hair: h && h.material && h.material.color && h.material.color.getHex ? h.material.color.getHex() : undefined, hairStyle: h && h.userData ? h.userData.hairStyle : undefined, outfit: CBZ.cityOutfitOf ? safe(function () { return CBZ.cityOutfitOf(p); }, null) : null, age: p.ageYears, own: c.look ? Object.assign({}, c.look, c.faceRest ? { faceId: c.faceRest.id } : null) : undefined }; }
  function by(id) { let a = ACC.get(id); if (!a) { a = make(id); ACC.set(id, a); if (ACC.size > 160) for (const k of ACC.keys()) { if (k !== id && !B().fo[k] && !B().posts.some(function (p) { return p.a === k; })) { ACC.delete(k); break; } } } return a; }
  // what the photo booth needs of him, or null: he has a mark
  function face(a) { if (a.kind === "you") { const y = CBZ.city && CBZ.city.playerActor || P(); return y ? { id: "you" + (g.cityMasked ? "m" : ""), spec: { ped: y, rig: CBZ.playerChar } } : null; } if (a.kind !== "person") return null; if (!a.look) { const p = a.id.indexOf("p:") === 0 && ped(a.name), s = h32(a.id), fem = CBZ.nameIsHers ? CBZ.nameIsHers(a.name) : !!(s & 1), H = !p && CBZ.somebody ? safe(function () { return CBZ.somebody(a.id, { name: a.name, fem: fem, age: [24, 60] }); }, null) : null; a.look = p ? lookOf(p) : { build: fem ? "f" : "m", skin: H ? H.skin : undefined, hair: H ? H.hair : undefined, hairStyle: H ? H.hairStyle : undefined, own: H, age: H ? H.age : 24 + s % 36, outfit: null }; } return { id: a.id, spec: a.look }; }

  function lotAt(x, z) { const A = CBZ.city && CBZ.city.arena; for (const l of A && A.shopLots || []) if (l && Math.abs(l.cx - x) < 2 && Math.abs(l.cz - z) < 2) return l; return null; }
  function yourName() { const n = L() ? L().playerName() : "You"; return n && n !== "You" ? (ruler() ? "President " + n.split(" ").pop() : n) : g.playerName || "You"; }
  function yourHandle() { return ruler() && !F() ? "@president" : "@" + (yourName().toLowerCase().replace(/[^a-z0-9]/g, "") || "you"); }
  function ruler() { const f = F(); if (f && f.moves && f.moves.mine) return safe(function () { return f.moves.mine() >= 0; }, false); return !!(L() && L().isPresident()); }

  // ---- somebody who was there -------------------------------------------------------
  function sees(p) { return p && p.pos && p.name && p.name.indexOf(" ") > 0 && !p.dead && !(p.ko > 0) && !p.child && (p.band == null || p.band === "adult") && !p.companion && !p.recruited && !p._protUnit && p.kind === "civilian" && !p.vendor && !p.gang && !p._dormant && !p.asleep && !(CBZ.isProtectedActor && CBZ.isProtectedActor(p)); }
  function witness(at, r, not) { let b = null, bd = r || 65; if (!at) return null; for (const p of CBZ.cityPeds || []) { if (!sees(p) || not && not.indexOf("p:" + p.name) >= 0 || B().bl["p:" + p.name]) continue; const d = hyp(p.pos.x - at.x, p.pos.z - at.z); if (d < bd) { bd = d; b = p; } } return b ? "p:" + b.name : null; }
  function shopBy(at) { const A = CBZ.city && CBZ.city.arena; let b = null, bd = 90; if (at) for (const l of A && A.shopLots || []) { const q = l && l.building, v = q && q.vendor; if (!q || !q.name || l.demolished || q.collapsed || v && v.dead) continue; const d = hyp(l.cx - at.x, l.cz - at.z); if (d < bd) { bd = d; b = l; } } return b ? "s:" + title(b.building.name) + "|" + Math.round(b.cx) + "|" + Math.round(b.cz) : null; }
  function title(s) { s = clean(s); return s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)[a-z]/g, function (q) { return q.toUpperCase(); }) : s; }
  function resident(town, not) { town = town || "Juniper"; const s0 = h32(town + SEQ + "|" + Math.floor(CLOCK * 4)); for (let k = 0; k < 13; k++) { const id = "r:" + town + ":" + ((s0 + k * 5) % 12); if (!(not && not.indexOf(id) >= 0) && !B().bl[id]) return id; } return "r:" + town + ":0"; }
  function crewNear(x, z, r) { let b = null, bd = r || 1e9; for (const q of L() ? L().gangs() : []) { let d = 1e9; for (const t of q.turf || []) d = Math.min(d, hyp((t.cx != null ? t.cx : t.x) - x, (t.cz != null ? t.cz : t.z) - z)); if (q.center) d = Math.min(d, hyp(q.center.x - x, q.center.z - z)); if (d < bd) { bd = d; b = q; } } return b; }

  /* ========================================================================
     2. THE BOOK: posts, likes, who follows whom. Saved with the life.
     ======================================================================== */
  let BOOK = null, W0 = null;
  const LATER = [];
  function B() {
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null;
    if (BOOK && w === W0) return BOOK;
    W0 = w; LATER.length = 0; LIVE.on = false; CMP = null; ACC.clear(); VIS.length = 0;
    const o = w && w.holler || {};
    BOOK = { f: o.f != null ? o.f : 23, fo: Object.assign({}, o.fo), bl: Object.assign({}, o.bl), dm: Object.assign({}, o.dm), notes: [], posts: [] };
    for (const p of o.posts || []) BOOK.posts.push({ id: "h" + (++SEQ), a: p.a, x: p.x, t: CLOCK - 7200 - (p.g || 0), day: p.d, pull: p.l || 0, pace: 60, rep: (p.r || []).map(function (q) { return { a: q[0], x: q[1], t: CLOCK - 7000 }; }), pic: p.p || null, like: !!p.k, at: null, old: true });
    if (o.f == null && ruler()) BOOK.f = 1240000;
    return BOOK;
  }
  let dirtyAt = 0;
  function keep() { const w = W0; if (!w) return; const b = BOOK; w.holler = { v: 1, f: Math.round(b.f), fo: b.fo, bl: b.bl, dm: b.dm, posts: b.posts.slice(-26).map(function (p, i, a) { return { a: p.a, x: p.x, d: p.day, g: (a.length - i) * 60, l: likes(p), r: p.rep.slice(0, 3).map(function (q) { return [q.a, q.x]; }), p: p.pic && p.pic.k === "air" ? p.pic : null, k: p.like ? 1 : 0 }; }) }; if (CBZ.cityWorldMarkDirty && CLOCK - dirtyAt > 4) { dirtyAt = CLOCK; safe(function () { CBZ.cityWorldMarkDirty(); }, 0); } CHANGED++; }
  let CHANGED = 0;
  function likes(p) { return Math.floor(p.pull * (1 - Math.exp(-(CLOCK - p.t) / (p.pace || 80)))) + (p.like ? 1 : 0); }
  const shares = function (p) { return Math.floor(likes(p) * 0.14); }, answers = function (p) { return p.rep.length + Math.floor(likes(p) * 0.05); };
  function add(a, x, o) {
    o = o || {}; x = clean(x); const b = B(); if (!x || b.bl[a]) return null;
    for (let i = b.posts.length - 1; i >= 0 && i >= b.posts.length - 9; i--) if (b.posts[i].x === x && CLOCK - b.posts[i].t < 60) return null;
    const acc = by(a), p = { id: "h" + (++SEQ), a: a, x: x, t: CLOCK, day: day(), pull: o.pull != null ? o.pull : Math.round((acc.f || 50) * (0.03 + 0.09 * h01("pull" + SEQ)) + 2), pace: o.pace || 50 + 80 * h01("pace" + SEQ), rep: [], pic: o.pic || null, at: o.at || null, key: o.key || null, kind: o.kind || null, like: false };
    b.posts.push(p); while (b.posts.length > 60) { const i = b.posts.findIndex(function (q) { return q.a !== "you"; }); b.posts.splice(i < 0 ? 0 : i, 1); }
    if (a !== "you") UN.feed++; keep(); return p;
  }
  function answer(p, a, x, o) { x = clean(x); if (!p || !x || B().bl[a] || p.rep.some(function (q) { return q.x === x && q.a === a; })) return null; const r = { a: a, x: x, t: CLOCK }; p.rep.push(r); if (p.rep.length > 14) p.rep.shift(); if (p.a === "you" && a !== "you") note(a, "answered you", p.id, x); keep(); return r; }
  function later(s, f, tag) { LATER.push({ at: CLOCK + s, f: f, tag: tag || null }); }
  function post(id) { return B().posts.find(function (p) { return p.id === id; }) || null; }
  const UN = { feed: 0, notes: 0, dm: 0 };
  function note(a, what, pid, x) { const L0 = B().notes, q = L0[L0.length - 1]; if (q && q.what === what && q.pid === pid && CLOCK - q.t < 40 && a) { q.n++; q.t = CLOCK; return; } L0.push({ a: a, what: what, pid: pid || null, x: x || "", t: CLOCK, n: 0 }); if (L0.length > 30) L0.shift(); UN.notes++; }
  function gain(n) { const b = B(); n = Math.round(n); if (!n) return; b.f = Math.max(0, b.f + n); if (n > 0) { const w = resident(Air() && P() && P().pos ? Air().name(P().pos.x, P().pos.z) : null); note(w, "follows you", null); const q = b.notes[b.notes.length - 1]; q.n = Math.max(q.n, n - 1); } keep(); }

  /* ========================================================================
     3. WHAT IS SAID ABOUT WHAT HAPPENED
        A story comes from the news desk. The first to tell it was there; the next
        have heard of it. {p} the place, {w} how he looked, {c} the car, {n} dead,
        {a}/{b} who against whom. A line with a slot nobody can fill is not used.
     ======================================================================== */
  const SAY = {
    robbery: { there: ["They are robbing the shop across the street. Right now.", "Somebody ran out of the shop {w}. The keeper is still shouting.", "I stood in the queue. He pointed it at her and said please.", "He came out {w} and walked off. He walked!", "All I wanted was cigarettes. Now I am a witness."], heard: ["Another one in {p}. That is why I keep nothing in the till.", "They robbed the one shop that never has change.", "Does anybody know if she is all right in there?", "And when I want to pay on Friday they call it robbery too.", "Locked my door. First time this year."], shop: ["We are all alive. We open again tomorrow.", "They took the till. They left the good stuff, idiots."] },
    shots: { there: ["Shots in {p}. I am on the floor.", "That was no exhaust.", "Somebody lies in the road and nobody goes to him.", "He went past my window {w}. He was not even running.", "I counted six. Then I stopped counting."], heard: ["{n} dead, they say. I was there this morning.", "My sister lives in {p}. She does not pick up.", "Keep your kids in.", "Who was it? Does anybody know who it was?", "And tomorrow they hose it off and open the shops."], shop: ["We are closed. Do not come. You can see why.", "There is a hole in my window and I know what a window costs."] },
    chase: { there: ["Three police cars through my street. My washing is on the ground.", "They are after a {c} car. It just took the corner on two wheels.", "He drives better than all of them.", "They lost him. I saw which way he went and I am not saying."], heard: ["What is going on in {p}? Sirens for ten minutes now.", "My money is on the one in front.", "Somebody will get run over over this. Again."], shop: ["If you are the one they are chasing: we have a back door. That was a joke. We do not."] },
    away: { there: ["He is gone. They are standing there scratching their heads."], heard: ["They lost him. With a helicopter. I pay taxes for that.", "Good for him, or bad for us? I cannot decide.", "So he is still out there. Sleep well, {p}."] },
    arrest: { there: ["They have somebody on the ground in {p}. Hands on his back.", "He asked for a lawyer before they asked his name."], heard: ["They got one. One.", "Out again by Friday, you will see.", "And who gets my bicycle back?"] },
    escape: { heard: ["Somebody walked out of prison. What do they do in there all day?", "If he is hungry: there is soup on my step. Please just take the soup.", "Lock the shed."] },
    fire: { there: ["It is burning in {p}. You can feel it from across the street.", "Everybody out on the road in slippers.", "The smoke goes straight into my kitchen."], heard: ["You can see it from here.", "Is everybody out? Does somebody know?", "Bring water. And blankets."], shop: ["We have water and coffee for whoever stands outside. No charge."] },
    blast: { there: ["That was a bomb. My ears are ringing.", "The windows are gone on this whole side of the street."], heard: ["Did you hear that? My cups fell off the shelf.", "What was that in {p}?", "{n} dead. I turned it off."] },
    strike: { there: ["They came over so low I could read the numbers.", "There is a hole where the yard was."], heard: ["Bombs on {p}. Who gives an order like that before breakfast?", "Everybody down into the cellar tonight.", "I know people there. I KNOW people there."] },
    nuke: { heard: ["The sky is the wrong colour.", "Is this it?", "I rang everybody I know. Six picked up."] },
    war: { heard: ["{a} against {b}. And who asked us?", "My brother has to go on Monday.", "They did it over a road. A road!", "Fill the tank today. Tomorrow it costs double.", "About time somebody showed {b}."] },
    peace: { heard: ["It is over. He is coming home.", "So what was it for?", "Tonight we drink. Tomorrow we count."] },
    pact: { heard: ["{a} and {b}, best of friends. Until the bill comes.", "Now their lorries block our road.", "Good. Fewer soldiers, more bread."] },
    cold: { heard: ["So {a} does not talk to {b} any more. Like my cousins.", "And who pays for it? We do. At the counter.", "They were friends on Monday."] },
    threat: { heard: ["{a} wants money from {b}. We had one like that at school.", "Pay them once and they come every month.", "Two old men shouting over a fence, and the fence is us."] },
    turf: { there: ["New faces on the corner in {p}. Nobody says hello."], heard: ["{p} belongs to somebody else since last night.", "My uncle pays the same money, only to a different man.", "They paint over each other's signs. I like the red better."], shop: ["Same prices. Different man comes to collect."] },
    politics: { heard: ["Did anybody vote for that?", "I would like to see him live on my wages for a week.", "At least he says it to your face.", "They all promise water.", "Same coat, different man."] },
    quake: { there: ["The whole house walked."], heard: ["Did everybody feel that?", "The dog knew it an hour before."] },
    wave: { there: ["The sea went out. RUN."], heard: ["Get to high ground. Do not take pictures.", "There is a boat in the bakery."] },
    cars: { heard: ["I walk. Nobody can pull me out of my shoes.", "Lock the doors at the light. I keep saying it.", "And the insurance will say it was my own fault.", "It was not even a good car."] },
    crash: { there: ["Two cars in one now. In {p}, at the corner.", "Nobody looks at that crossing. I have been saying it for years."], heard: ["That crossing again.", "And whose fault was it? The tree's?"] },
    sport: { heard: ["I had money on the other one.", "Best thing I have seen all year.", "Paid. He was paid. Look at his face."] },
    death: { heard: ["He is dead? He was on the news yesterday.", "He owed my father money.", "Whoever comes next, please let him be boring."] },
  };
  // whoever rules says his piece: who began it, and who has it done to him
  const RULER = { war: [["They had every chance. {b} did not take one of them.", "It will be short."], ["{a} has made the worst mistake of its life.", "We did not ask for this. We will finish it."]], peace: [["Go home, all of you. It is enough."], ["We have signed. Bury them, and then sleep."]], pact: [["{b} keeps its word. So do we."], ["{a} is a friend from today."]], cold: [["{b} knows why."], ["We will manage without {a}."]], threat: [["{b} knows what it has to do."], ["We hear {a}. We are not deaf."]] };
  const KNOWS = ["That was {y}. I would know that walk anywhere.", "{y} again.", "Say what you want about {y}, he does not hide.", "I follow {y} and I am not proud of it.", "Somebody put {y} away, please."];
  const POLICE = ["If you were in {p} and saw it, tell an officer.", "Officers are on the spot. Stay away from {p}.", "We are looking for one man{v}. Do not go near him."];
  function kindOf(s) {
    const t = (s.h + " " + (s.sub || "")).toLowerCase(), k = s.look;
    if (/nuclear|nuke/.test(t)) return "nuke"; if (/airstrike|missile|bombs|air raid/.test(t)) return "strike"; if (/declares war|at war with|go to war with|goes to war/.test(t)) return /salt|crew|district|gang/.test(t) && k === "turf" || k === "turf" ? "turf" : "war";
    if (/ceasefire|wins the war|stop fighting|war .* is over|make peace/.test(t)) return "peace"; if (/ends its pact|stops its trade/.test(t)) return "cold"; if (/ threatens |to be left alone/.test(t)) return "threat"; if (/pact|allies|allied|trade with|trades with|trade from today/.test(t)) return "pact";
    if (/gets away|lost him/.test(t)) return "away"; if (/chase|manhunt|looking for|on the run/.test(t)) return "chase"; if (/robbed|held up|smash and grab|cracked open|robbery/.test(t)) return "robbery"; if (/breaks out|broken out|escape/.test(t)) return "escape"; if (/arrested|convicted/.test(t)) return "arrest";
    if (/explosion|blast|bombing/.test(t)) return "blast"; if (/^fire| fire |burning/.test(t) || k === "fire") return "fire"; if (/collapse|buildings down/.test(t)) return "blast"; if (/quake/.test(t)) return "quake"; if (/tsunami/.test(t)) return "wave";
    if (/crash|killed on the roads/.test(t)) return "crash"; if (/shooting|gunfight|shots|killing|murder|\d+ dead|\b(?:one|two|three|four|five|six|seven|eight|nine|ten) dead|shot dead|beaten to death|open fire|opens fire/.test(t)) return "shots"; if (/ is dead$/.test(s.h.toLowerCase())) return "death"; if (/falls to|hold \d+ of/.test(t) || k === "turf") return "turf"; if (s.cat === "SPORT") return "sport";
    return /politic|nation|election|city hall|border|justice/i.test(s.cat || "") || k === "politics" ? "politics" : null;
  }
  /* ---- HIS OWN DEEDS, SEEN ---- {H} He, {h} he, {m} him, {i} his; {w} what he had on, {W} the same as a sentence; {g} shot or killed; {d} which way he went */
  const SAW = {
    kill: ["{H} {g} somebody in the street in {p}. {H} was {w}.", "Somebody lies dead in {p}. The one who did it was {w}.", "I saw {m} do it. {W}. {H} did not even run.", "{H} {g} somebody and went on as if {h} had posted a letter. {W}."],
    robbery: ["{H} robbed them while I stood in the queue. {H} was {w}.", "That was a robbery and I was buying bread. {W}.", "{H} took the money and said goodbye. {W}, if anybody asks.", "Hands up, all of us. {H} was {w} and very calm."],
    carjack: ["{H} pulled somebody out of a car in {p}. {W}.", "That car has a new driver. {H} is {w}.", "In {p} they take the car with you still in it. {W}."],
    runover: ["A car ran somebody over in {p}. The driver was {w}.", "{H} did not brake. {W}, I saw {m} through the glass."],
    crash: ["{H} drove into everything there was. {W}, and not a scratch on {m}.", "That was a {c} car. It was. The driver is {w}.", "I heard it, then I saw it. The driver was {w}."],
    blast: ["I saw {m} go, and then it went off. {W}.", "The windows are gone. The one who did it was {w}."],
    fire: ["{H} set it alight and watched. {W}.", "That did not burn by itself. {H} was {w}."],
    cruiser: ["{H} took a police car. With the lights on. {W}.", "The police are on foot in {p} now. {H} was {w}."],
  };
  const ALSO = ["{H} went {d}.", "{H} went {d}. I stayed where I was.", "Now {h} is in a {c} car.", "I looked {m} in the eye and I looked away again.", "I have the same clothes. Wonderful.", "For a minute nobody rang anybody. Then everybody did.", "I was standing right beside {m} before. Right beside {m}."];
  const KNOWN = ["That was {y}. I have met {m}.", "I know {m}. That was {y}.", "{y}. I said hello to {m} last week.", "I know that face. That was {y}."];
  const HISWAR = ["{y} signed it at a desk. My son packs his bag.", "Did {y} ask anybody?", "About time. I am with {y}.", "And who goes? Not {y}.", "{y} starts a war and I have washing outside."];
  const AS = { kill: "shots", robbery: "robbery", carjack: "cars", runover: "crash", crash: "crash", blast: "blast", fire: "fire", cruiser: "chase" }, WORSE = { kill: 6, blast: 7, robbery: 5, fire: 4, cruiser: 3, carjack: 3, runover: 5, crash: 1 };
  const DEEDS = [];
  // does this one know who he is? He told him his name, or has had to do with him; and everybody has seen the President
  function knows(p) { const r = p.relPlayer; return ruler() || !!p.nameKnown || !!r && ((r.loyalty || 0) > 6 || (r.affection || 0) > 6 || (r.grudge || 0) > 6 || (r.respect || 0) > 18); }
  function saw(at) {
    const p = P().pos, out = []; for (const q of CBZ.cityPeds || []) { if (!sees(q) || B().bl["p:" + q.name]) continue; const d = Math.min(hyp(q.pos.x - p.x, q.pos.z - p.z), hyp(q.pos.x - at.x, q.pos.z - at.z) + 8); if (d > 48 || hyp(q.pos.x - p.x, q.pos.z - p.z) > 60) continue; out.push([d, q]); }
    out.sort(function (a, b) { return a[0] - b[0]; }); const L0 = []; for (const o of out) { if (L0.length > 3) break; const q = o[1], w = CBZ.wallBetween ? safe(function () { return CBZ.wallBetween(q.pos.x, q.pos.z, p.x, p.z, (p.y || 0) + 1.5); }, null) : null; if (!w || w.isGlass) L0.push(q); } return L0;
  }
  const wears = function () { const p = P(), w = CBZ.cityMugshotWearing ? safe(function () { return CBZ.cityMugshotWearing({ ped: CBZ.city && CBZ.city.playerActor || p, rig: CBZ.playerChar }); }, "") : ""; return w ? "in " + (/s$/i.test(w) ? "" : /^[aeiou]/i.test(w) ? "an " : "a ") + w.toLowerCase() : ""; };
  const inCar = function () { const p = P(); return p && p.driving && p._vehicle && typeof p._vehicle.color === "number" ? colour(p._vehicle.color) : ""; };
  function deed(k, at, o) {
    const p = P(); if (g.mode !== "city" || !SAW[k] || !p || !p.pos) return null; o = o || {}; at = { x: at && isFinite(at.x) ? at.x : p.pos.x, z: at && isFinite(at.z) ? at.z : p.pos.z };
    // a robbery with a shot in it is one story, and the worst of it is what is told
    const old = DEEDS.find(function (q) { return CLOCK - q.t < 45 && hyp(q.x - at.x, q.z - at.z) < 70; }); if (old) { if (k === "kill" || k === "runover") old.n++; if (WORSE[k] > WORSE[old.k]) { old.k = k; old.g = o.g || old.g; } return old; }
    const S = saw(at), m = !!g.cityMasked, w = wears(), key = "d" + (++SEQ), fem = p.gender === "f" || g.playerGender === "f", who = !m && S.find(knows) || null, nm = L() ? L().playerName() : "";
    const D = { key: key, p: Air() && Air().name(at.x, at.z) || "", w: (w || (m ? "" : "in dark clothes")) + (m ? (w ? ", " : "") + "with a mask on" : ""), H: fem ? "She" : "He", h: fem ? "she" : "he", m: fem ? "her" : "him", i: fem ? "her" : "his", c: inCar(), y: who ? (nm && nm !== "You" ? yourName() : yourHandle()) : "" }; D.W = cap(D.w);
    const d = { k: k, t: CLOCK, x: at.x, z: at.z, town: D.p || null, mask: m, D: D, n: k === "kill" || k === "runover" ? 1 : 0, g: o.g || "killed", saw: S.map(function (q) { return "p:" + q.name; }), y: D.y, post: null };
    DEEDS.push(d); if (DEEDS.length > 8) DEEDS.shift(); if (!S.length) return d;                        // (nobody saw it: nobody writes)
    d.saw.forEach(by); RECENT.push({ t: CLOCK, k: AS[k], mask: m, town: d.town, h: k }); if (RECENT.length > 6) RECENT.shift(); if (d.y) gain(8 + B().f * 0.012 * (1 + (g.wanted | 0)));
    const now = function () { const q = P(), c = q && q.pos ? hyp(q.pos.x - d.x, q.pos.z - d.z) : 0; return Object.assign({}, D, { g: d.g, c: inCar() || D.c, n: d.n > 1 ? String(d.n) : "", d: c > 18 && c < 220 ? ["north", "east", "south", "west"][((Math.round(Math.atan2(q.pos.x - d.x, d.z - q.pos.z) / 1.5708) % 4) + 4) % 4] : "" }); };
    const a = 3 + 5 * h01("a" + key), b = a + 5 + 5 * h01("b" + key), used = d.saw.slice();
    later(a, function () { const x = fill(SAW[d.k], now()); d.post = add(d.saw[0], x, { at: at, key: key, pic: h01("pic" + key) < 0.8 ? shotOf(at, 1, AS[d.k]) : null, pull: Math.round(60 + 500 * h01("v" + key)) }); });
    later(b, function () { const x = who ? fill(KNOWN, now()) : fill(ALSO, now()), a1 = who ? "p:" + who.name : d.saw[1] || null; if (!x) return; if (a1 && a1 !== d.saw[0]) add(a1, x, { at: at, key: key }); else if (d.post) answer(d.post, who ? a1 : resident(d.town, used), x); });
    later(b + 5 + 4 * h01("e" + key), function () { const r = resident(d.town, used), x = fill(SAY[AS[d.k]].heard, now()); if (!x) return; if (d.post && h01("f" + key) < 0.55) { answer(d.post, r, x); d.post.pull += 20; } else add(r, x, { at: at, key: key }); });
    return d;
  }
  // the story of the news desk about something he did
  const deedOf = function (at) { return at ? DEEDS.find(function (q) { return CLOCK - q.t < 60 && hyp(q.x - at.x, q.z - at.z) < 150; }) || null : null; };
  let deadAt = -1;
  function counted() { const D = CBZ.cityRecentDeaths; if (!D) return; const t0 = deadAt; if (t0 < 0) { deadAt = CBZ.now || 0; return; } for (const e of D) if (e && e.t > deadAt) deadAt = e.t; for (let i = Math.max(0, D.length - 30); i < D.length; i++) { const e = D[i]; if (!e || !(e.t > t0) || e.you || e.by !== "You" || e.mass) continue; const q = ped(e.name), c = String(e.cause || ""); deed(/car|ran over|vehicle/i.test(c) ? "runover" : /blast|explo/i.test(c) ? "blast" : "kill", q && q.pos || null, { g: /gun|shot|shoot|murder/i.test(c) ? "shot" : "killed" }); } }
  function onCity(type, d) { if (!d) return; if (type === "crime" && d.you) { const t = d.type || "", k = /robbery|mugging|smash/.test(t) ? "robbery" : /carjack/.test(t) ? "carjack" : /bombing/.test(t) ? "blast" : /arson/.test(t) ? "fire" : /grand-theft-police/.test(t) ? "cruiser" : /homicide|hit-and-run/.test(t) ? "runover" : null; if (k) deed(k, d); } else if (type === "crash" && d.damage >= 6) { const p = P(); if (p && p.pos && p.driving && hyp(p.pos.x - d.x, p.pos.z - d.z) < 14) deed("crash", d); } }

  /* WHAT IS KNOWN OF THE MAN, for the news desk (city/newsroom.js): null while nobody has seen
     him; else how he looked and drove, and his name only when one who saw him knows it (the
     rule of deed(), not a second one) */
  function suspect(at) {
    const p = P(); if (!p || !p.pos || g.mode !== "city") return null;
    const q = DEEDS.length ? DEEDS[DEEDS.length - 1] : null, fresh = q && CLOCK - q.t < 300 && (!at || hyp(q.x - at.x, q.z - at.z) < 220);
    if (!(fresh && q.saw.length) && !((g.wanted | 0) > 0)) return null;
    const m = !!g.cityMasked, w = wears(), fem = p.gender === "f" || g.playerGender === "f";
    return { w: (w || (m ? "" : "in dark clothes")) + (m ? (w ? ", " : "") + "with a mask on" : ""), c: inCar(), y: fresh && q.y && !m ? q.y : "", mask: m, fem: fem };
  }
  // the police are after HIM: what did they see of him
  function his(s) { const p = P(); if (!p || !p.pos || !s.at || s.at.about || g.mode !== "city") return null; if (hyp(p.pos.x - s.at.x, p.pos.z - s.at.z) > 110 || !((g.wanted | 0) > 0) || !/chase|away/.test(kindOf(s) || "")) return null; const m = !!g.cityMasked, w = wears(), q = DEEDS.length ? DEEDS[DEEDS.length - 1] : null; return { mask: m, w: (w || "") + (m ? (w ? ", " : "") + "with a mask on" : ""), c: inCar(), y: q && q.y && CLOCK - q.t < 300 ? q.y : "" }; }
  function colour(h) { const L0 = [[0xb02a24, "red"], [0x2f4a9c, "blue"], [0xe8e8e8, "white"], [0x16181c, "black"], [0x8a9098, "grey"], [0xc9a03a, "yellow"], [0x3f7a48, "green"], [0x7a4a2a, "brown"], [0xd8772a, "orange"]]; let b = "", d = 1e9; for (const q of L0) { const k = hyp((h >> 16 & 255) - (q[0] >> 16 & 255), (h >> 8 & 255) - (q[0] >> 8 & 255), (h & 255) - (q[0] & 255)); if (k < d) { d = k; b = q[1]; } } return b; }
  function fill(a, D) { const L0 = a.filter(function (x) { return !(/\{(\w)\}/g.test(x)) || (x.match(/\{\w\}/g) || []).every(function (q) { return D[q[1]]; }); }); return L0.length ? cap(line(L0, D.key).replace(/\{(\w)\}/g, function (m, k) { return D[k]; })) : null; }
  const RECENT = [];                                                 // what he did, for Deny
  let lastTold = -9;
  function told(s) {
    if (g.mode !== "city" || !s || s.ambient) return; const k = kindOf(s); if (!k || !SAY[k]) return;
    const at = s.at && !s.at.about ? { x: s.at.x, z: s.at.z } : null, town = s.at && Air() ? Air().name(s.at.x, s.at.z) : null, DE = /robbery|shots|blast|fire|crash/.test(k) ? deedOf(at) : null, me = DE ? { mask: DE.mask, w: DE.D.w, c: DE.D.c, y: DE.y } : his(s), key = "s" + (++SEQ);
    const ab = /^(.+?) (?:declares war on|goes? to war with|and|at war with|wins the war with|ends its pact with|stops its trade with|threatens|pays) (.+?)(?: (?:at war|stop fighting|sign|have signed|make|trade|\$|does not).*)?$/.exec(s.h) || [], n0 = ab.length && / pays /.test(s.h) ? ab.splice(1, 2, ab[2], ab[1]) : 0, n = /(\d+) dead|kills (\d+)|leaves (\d+)/.exec(s.h) || [], nw = /\b(one|two|three|four|five|six|seven|eight|nine|ten) dead/.exec(s.h), D = { key: key, p: town, w: me && me.w || "", c: me && me.c || "", v: me && me.w ? " " + me.w : "", y: me && me.y || "", n: n[1] || n[2] || n[3] || (nw ? String(["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(nw[1])) : ""), a: ab[1] || "", b: ab[2] || "" };
    if (me && !DE) { RECENT.push({ t: CLOCK, k: k, mask: me.mask, town: town, h: s.h }); if (RECENT.length > 6) RECENT.shift(); }
    // a war he has signed himself: they know whose it is
    if (k === "war" && ab[1] && ruler() && !landOf(ab[1])) { const D2 = { key: "hw" + key, y: yourName() === "You" ? yourHandle() : yourName() }, u2 = []; [3, 9, 16].forEach(function (q, i) { const r = resident((N() && N().world.here()) || null, u2), x = fill(HISWAR, Object.assign({}, D2, { key: "hw" + key + i })); u2.push(r); if (x) later(q + 3 * h01("hw" + i + key), function () { add(r, x, { key: key }); }); }); }
    const used = [], S = SAY[k], brk = s.kind === "breaking", gap = Math.max(0, 5 - (CLOCK - lastTold)); lastTold = CLOCK + gap; let when = gap;
    if (brk || h01("n" + key) < 0.35) later(when + 1, function () { add("news", s.h + "." + (s.sub ? " " + s.sub + "." : ""), { at: s.at, key: key, pic: s.at && !s.at.about ? shotOf(s.at, 0, k) : null }); });
    // the one who stood there, now, while he still stands there; what he took a picture of is there to see
    // (what he did himself has been told already, by those who saw it: deed)
    const w = at && S.there && !DE ? witness(at, 70, used) : null; let P1 = null;
    if (w) { by(w); used.push(w); const x = fill(S.there, D), pic = h01("pic" + key) < 0.75 ? shotOf(at, 1, k) : null; if (x) { when += 3 + 5 * h01("w" + key); later(when, function () { P1 = add(w, x, { at: at, key: key, pic: pic, pull: Math.round(40 + 500 * h01("v" + key) * (brk ? 3 : 1)) }); }); } }
    const M = DE && DE.saw.length ? 1 : brk ? 3 : 2; for (let i = 0; i < M; i++) { const who = i === 1 && D.y && h01("y" + key) < 0.8 ? resident(town, used) : i === 1 && S.shop && at && h01("sh" + key) < 0.55 && shopBy(at) || resident(town || (N() && N().world.here()) || null, used); used.push(who); when += 7 + 14 * h01("h" + i + key); const x = who.charAt(0) === "s" ? fill(S.shop, D) : i === 1 && D.y ? fill(KNOWS, D) : fill(S.heard, D); if (!x) continue; const under = i === 0 && w && h01("u" + key) < 0.6; later(when, function () { const p0 = P1; if (under && p0) { answer(p0, who, x); p0.pull += 20; } else add(who, x, { at: at, key: key }); }); }
    if (town && /robbery|shots|chase|away|blast|escape/.test(k) && h01("po" + key) < 0.6) { const x = fill(POLICE, D); if (x) later(when + 9, function () { add("police:" + town, x, { at: at, key: key }); }); }
    if (RULER[k]) [ab[1], ab[2]].forEach(function (n, i) { const c = n && landOf(n); if (!c || i && h01("rl" + key) < 0.35) return; const x = fill(RULER[k][i], D); if (x) later(when + 6 + i * 11, function () { add(c, x, { key: key }); }); });
    const G = k === "turf" ? (CBZ.cityGangs || []).find(function (q) { return q && q.name && s.h.indexOf(q.name) >= 0 && !q.isPlayer; }) : null; if (G) later(when + 5, function () { add("g:" + G.id, line(["You read it. It is ours now.", "Ask on our corner, if you want to know more.", "They had their time."], key), { key: key }); });
  }
  // the account of whoever rules the country of that name; null: nobody, or he himself
  function landOf(n) { const f = F(); n = String(n).replace(/^the /i, "").toLowerCase(); if (f) { let i = f.places.findIndex(function (q) { return String(q[0]).toLowerCase() === n; }); if (i < 0) i = f.places.findIndex(function (q, k) { return n.indexOf(String(q[0]).toLowerCase()) >= 0 || f.realm && String(f.realm.short(k)).toLowerCase() === n; }); if (i < 0 || f.realm && safe(function () { return f.realm.ruler(i).you; }, false)) return null; return "c:" + (f.realm ? f.realm.id(i) : f.townId ? f.townId(i) : "frontier" + i); } const W = L(), c = W && W.foreignCountries().find(function (q) { return W.shortName(q.id).toLowerCase() === n || String(q.name || "").toLowerCase() === n; }); return c ? "c:" + c.id : null; }
  // the picture somebody took: the place from a window, not from the sky
  function shotOf(at, near, k) { return { k: "air", x: Math.round(at.x), z: Math.round(at.z), r: near ? 34 : 105, h: near ? 13 : 92, d: near ? 50 : 0, a: +(h01("az" + SEQ) * 6.28).toFixed(2), n: CBZ.nightAmount == null ? 0 : +(+CBZ.nightAmount).toFixed(2), f: /fire|blast|strike|nuke/.test(k || "") ? 1.4 : 0 }; }

  // the moments that bring their own words (the presidency's bus: holler: [...])
  function onBus(evt, d) {
    d = d || {}; if (g.mode !== "city") return; const W = L(); if (!W) return; const used = [];
    const who = function (q) { return q.kind === "press" ? "news" : q.kind === "leader" && q.cid ? "c:" + q.cid : q.name ? "p:" + q.name : used[used.push(resident(null, used)) - 1]; };
    if (Array.isArray(d.holler)) d.holler.slice(0, 5).forEach(function (q, i) { if (q && q.text) { const a = who(q); later(i * 2.6, function () { add(a, q.text, { key: "bus" + evt }); }); } });
    if (evt === "act") (d.reactions || []).slice(0, 4).forEach(function (x, i) { if (x && x.text && x.name) later(1 + i * 3, function () { add("p:" + x.name, x.text, { key: "act" }); }); });
    if (evt === "former" && d.name && d.text) add("p:" + d.name, d.text, { key: "former" });
    if (evt === "dissent" && d.name === "movement" && d.leader) add("p:" + d.leader, "We march tomorrow. Bring your neighbours.", { key: "march" });
    if (evt === "speech" && Math.abs(+d.approvalDelta || 0) > 0.5) add(resident(null), +d.approvalDelta > 0 ? "Good speech. I did not expect that." : "I turned it off after the first sentence.", { key: "speech" });
  }

  /* ========================================================================
     4. WHAT HE POSTS
     ======================================================================== */
  let CMP = null;
  const place = function () { const p = P(); return p && p.pos && Air() ? Air().name(p.pos.x, p.pos.z) : null; };
  const goods = function () { const e = CBZ.cityEcon, v = g.cityInv || {}; if (!e || !e.ITEMS) return null; for (const k in v) if (v[k] > 0 && e.ITEMS[k] && e.ITEMS[k].tag === "drug") return k; return null; };
  const accused = function () { return RECENT.length && CLOCK - RECENT[RECENT.length - 1].t < 900 ? RECENT[RECENT.length - 1] : null; };
  const clockWord = function () { const h = hour(); return h < 5 ? "in the middle of the night" : h < 11 ? "this morning" : h < 17 ? "today" : h < 21 ? "this evening" : "tonight"; };
  const crews = function () { const p = P() && P().pos; return (L() ? L().gangs() : []).filter(function (q) { return !q.playerFriendly; }).map(function (q) { let d = 1e9; for (const t of q.turf || []) d = Math.min(d, hyp((t.cx != null ? t.cx : t.x) - (p ? p.x : 0), (t.cz != null ? t.cz : t.z) - (p ? p.z : 0))); return { id: "g:" + q.id, gid: q.id, name: q.name, d: d }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 6); };
  const lands = function () { const f = F(); if (f && f.moves && f.moves.mine) { const me = f.moves.mine(); if (f.moves.list) return f.moves.list(); return f.places.map(function (q, i) { return { id: "c:" + (f.townId ? f.townId(i) : "frontier" + i), i: i, name: f.realm ? f.realm.short(i) : q[0] }; }).filter(function (q) { return q.i !== me; }); } const W = L(); return W ? W.foreignCountries().map(function (c) { return { id: "c:" + c.id, cid: c.id, name: W.shortName(c.id) }; }) : []; };
  const the = function (n) { return /^the /i.test(n) ? n : "the " + n; };
  const KIND = {
    photo: { label: "Photo", pic: 1, text: function () { const p = place(), v = P() && P().driving && P()._vehicle, w = g.wanted | 0, o = []; if (w >= 2) o.push("They look for me in the wrong street.", "No comment."); if (v) o.push((p ? p + ", " : "") + "windows down.", "This one is faster than it looks."); if (g.cash > 20000) o.push("Good week."); o.push(p ? "Me, " + p + ", " + clockWord() + "." : "Nobody out here but me.", p ? "You could be in " + p + " " + clockWord() + "." : "This is what quiet looks like.", hour() > 21 || hour() < 5 ? "Still up." : "Look at that light."); return o; } },
    threaten: { label: "Threaten", to: crews, can: function () { return crews().length > 0; }, text: function (t) { const n = cap(the(t.name)); return [n + ": stay off my street.", n + ", I know where you sleep.", "Last warning to " + the(t.name) + ". There is no second one."]; } },
    sell: { label: "Advertise", text: function () { const d = goods(), p = place() || "town", o = []; if (d) o.push("I have " + d.toLowerCase() + ". I am in " + p + ". Be quick.", "Good " + d.toLowerCase() + ", fair price, " + p + "."); o.push("I solve problems. No questions. Write to me.", "Somebody bothers you? I am in " + p + " and I am not expensive."); return o; } },
    invite: { label: "Invite", text: function () { const p = place(); return [p ? "I am in " + p + ". Come by, all of you." : "Come out here. All of you.", "Drinks on me " + clockWord() + (p ? ", " + p : "") + ".", "Party" + (p ? " in " + p : "") + ". Now. Bring somebody."]; } },
    deny: { label: "Deny", can: function () { return !!accused(); }, text: function () { const a = accused() || {}; return ["That was not me" + (a.town ? " in " + a.town : "") + ".", "I was at home. Ask anybody.", "Wrong man. Again."]; } },
    trade: { label: "Trade", rule: 1, k: "trade", text: function (t) { return ["We buy from " + t.name + ", and " + t.name + " buys from us. Agreed?"]; } },
    ally: { label: "Ally", rule: 1, k: "ally", text: function (t) { return ["Whoever touches " + t.name + " touches us. What do you say?"]; } },
    warn: { label: "Threaten", rule: 1, k: "threaten", text: function (t) { return [t.name + ": pay, or we come and get it.", "One more step, " + t.name + "."]; } },
    war: { label: "Declare war", rule: 1, k: "war", text: function (t) { return ["As of today we are at war with " + t.name + ".", t.name + " had every chance. This is war."]; } },
    peace: { label: "Make peace", rule: 1, k: "peace", text: function (t) { return ["Enough. We stop shooting if " + t.name + " does."]; } },
    speak: { label: "Address crowd", can: function () { return !F() && L() && L().dissentStage() >= 1; }, rule: 2, text: function () { return ["I hear you. Tonight I speak to the nation."]; } },
  };
  // can a ruler do that to t today
  function may(k, t) { const f = F(); if (f && f.moves && f.moves.may) return !safe(function () { return f.moves.may(k, f.moves.mine(), t.i); }, "no"); const W = L(), foe = W && W.enemy(); if (k === "peace") return !!foe && foe === t.cid; if (k === "war") { const c = W && W.canWar(); return !!(c && c.ok && c.foe === t.cid); } return k === "threaten" && foe !== t.cid; }
  function targets(k) { const q = KIND[k]; if (!q) return []; if (q.rule === 1) return lands().filter(function (t) { return may(q.k, t); }); return q.to ? q.to() : []; }
  function kinds() { const r = ruler(), out = []; for (const k in KIND) { const q = KIND[k]; if (q.rule ? !r || q.rule === 1 && !targets(k).length || q.can && !q.can() : r && /threaten|sell|deny/.test(k) || q.can && !q.can()) continue; out.push({ id: k, label: q.label }); } return out; }
  function compose() { if (!CMP) choose("photo"); const q = KIND[CMP.k], T = CMP.T; return { kind: CMP.k, text: CMP.L[CMP.v % CMP.L.length], more: CMP.L.length > 1, to: T.length ? T[CMP.i % T.length] : null, targets: T.length, pic: CMP.pic, place: place(), rule: !!q.rule }; }
  function choose(k, t) { const T = targets(k); let i = 0; if (t) i = Math.max(0, T.findIndex(function (q) { return q.id === t; })); CMP = { k: k, v: 0, i: i, T: T, pic: CMP ? CMP.pic : null, L: [] }; words(); return compose(); }
  function words() { const q = KIND[CMP.k], t = CMP.T[CMP.i % Math.max(1, CMP.T.length)]; CMP.L = q.text(t || { name: "" }); if (!CMP.L.length) CMP.L = [""]; }
  function aim(d) { if (!CMP || !CMP.T.length) return; CMP.i = (CMP.i + (d || 1) + CMP.T.length) % CMP.T.length; words(); }
  function rewrite() { if (CMP) CMP.v++; }
  function picture(cv) { if (!CMP) choose("photo"); CMP.pic = cv || null; }
  function reach(k) { const w = g.wanted | 0, hot = accused() ? 2.4 : 1, b = B().f; return Math.round((4 + b * (0.05 + 0.07 * h01("r" + SEQ))) * (1 + w * 0.8) * hot * ({ photo: 1, threaten: 1.6, invite: 0.9, sell: 0.5, deny: 1.3, war: 9, peace: 7, warn: 4 }[k] || 1)); }
  function send() {
    let q = compose(); const k = CMP.k, K = KIND[k], p0 = P() && P().pos;
    // (the same words twice in a minute: the next ones he has for it)
    for (let i = 0; i < CMP.L.length && B().posts.some(function (z) { return z.a === "you" && z.x === clean(q.text) && CLOCK - z.t < 60; }); i++) { CMP.v++; q = compose(); }
    if (!q.text) return { ok: false, why: "Nothing to say." };
    let said1 = null; if (K.rule) { const r = decree(k, q.to); if (!r.ok) return r; said1 = r.answer; }
    const p = add("you", q.text, { pic: CMP.pic ? { k: "own", cv: CMP.pic } : null, at: p0 && (CMP.pic || /invite|sell/.test(k)) ? { x: p0.x, z: p0.z } : null, kind: k, pull: reach(k), pace: 90 });
    CMP = null; if (!p) return { ok: false, why: "You said that already." };
    const f = p.pull; later(18, function () { gain(f * 0.05); note(resident(place()), "likes it", p.id); }, p.id); later(55, function () { gain(f * 0.07); }, p.id); later(150, function () { gain(f * 0.06); }, p.id);
    if (said1 && q.to) later(5, function () { answer(p, q.to.id, said1()); });
    react(p, k, q.to); keep(); return { ok: true, post: p };
  }
  // ---- a ruler's post is the act itself
  function decree(k, t) {
    const f = F(), K = KIND[k];
    if (k === "speak") { const r = CBZ.dissent ? safe(function () { return CBZ.dissent.concede(); }, null) : null; return r && r.ok ? { ok: true } : { ok: false, why: clean(r && r.why || "Not now.") }; }
    if (K.act) { const r = safe(function () { return K.act(t); }, null); return r && r.ok ? { ok: true, answer: r.line ? function () { return r.line; } : null } : { ok: false, why: clean(r && r.why || "It did not go out.") }; }
    if (!t) return { ok: false, why: "Nobody to say it to." };
    if (f && f.moves && f.moves.act) { const r = safe(function () { return f.moves.act(K.k, f.moves.mine(), t.i); }, null); if (!r) return { ok: false, why: "It did not go out." }; return { ok: true, answer: function () { return r.line || (r.ok ? "Agreed." : "No."); } }; }
    const W = L(); if (!W) return { ok: false, why: "It did not go out." }; const r = W.decree(K.k, t.cid); if (!r || !r.ok) return { ok: false, why: clean(r && r.why || "It did not go out.") }; return { ok: true, answer: r.answer };
  }

  /* ---- AND WHAT COMES OF IT. Each of these hangs on the post: deleted before its
     time, it does not happen. */
  const CHEER = ["Finally somebody says it.", "Ha!", "Where is that? It looks nice.", "You again.", "I showed this to my mother.", "Take me with you.", "Nice."], JEER = ["Who is this?", "Nobody asked.", "Get a job.", "You look tired.", "My phone shows me this. Why?"];
  function react(p, k, t) {
    const at = p.at, town = at && Air() ? Air().name(at.x, at.z) : null, w = g.wanted | 0, u = [];
    const say1 = function (s, a, x) { later(s, function () { answer(p, a, x); }, p.id); }, res = function () { const r = at && u.length === 0 && witness(at, 90, u) || resident(town || place(), u); u.push(r); return r; };
    if (!KIND[k].rule) { say1(6 + 6 * h01("a" + p.id), res(), line(h01("c" + p.id) < 0.65 ? CHEER : JEER, p.id)); if (B().f > 200) say1(20 + 20 * h01("b" + p.id), res(), line(CHEER.concat(JEER), p.id + "b")); }
    // he is on the run and shows where he is
    if (at && w > 0) later(16 + 12 * h01("pol" + p.id), function () { if (!((g.wanted | 0) > 0)) return; g.cityLastKnown = { x: at.x, z: at.z, t: CBZ.now }; answer(p, "police:" + (town || place() || "Juniper"), line(["Thank you for the picture. We know that corner.", "Stay there.", "Nice place. We are on our way."], p.id)); }, p.id);
    // a crew that has a bill open with him reads it too
    if (at) { const c = crewNear(at.x, at.z, 1400); if (c && !c.playerFriendly && !B().bl["g:" + c.id] && ((c.provoke || 0) > 0.3 || (CBZ.cityGangStanding ? CBZ.cityGangStanding(c.id) || 0 : 0) < -20)) later(26 + 20 * h01("cr" + p.id), function () { answer(p, "g:" + c.id, line(["We see you.", "Nice view. Stay there.", "Two of ours are round the corner. Say hello."], p.id)); if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.4); }, p.id); }
    if (k === "threaten" && t) { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(t.gid, 0.6); if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(t.gid, -10); if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(B().f > 1000 ? 3 : 1); say1(5 + 4 * h01("t" + p.id), t.id, line(["Come and find out.", "Write that again when you stand in front of us.", "You have a big mouth for somebody who lives alone."], p.id)); if (at) later(35, function () { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(t.gid, 0.5); answer(p, t.id, "We know where that is."); }, p.id); }
    if (k === "sell") sell(p, at, town);
    if (k === "invite") { const n = Math.min(CBZ.deviceClass === "phone" ? 6 : 12, 2 + Math.floor(Math.log2(1 + B().f) / 1.7)); call(p, at, n, "guest", 6); later(60, function () { const f = F(), i = f && f.townHere ? f.townHere(at.x, at.z) : -1, c = VIS.filter(function (v) { return v.k === "guest" && v.ph === "here"; }).length; if (i >= 0 && f.favor && c >= 2) f.favor(i, 5, "He asked us all to come, and he was there.", "holler-party"); }, p.id); }
    if (k === "deny") { const a = accused(); if (a) { RECENT.length = 0; if (a.mask) { later(10, function () { answer(p, resident(a.town, u), line(["I believe him.", "They always say it was him.", "Leave the man alone."], p.id)); if ((g.wanted | 0) > 0 && CBZ.city && CBZ.city.addHeat) CBZ.city.addHeat(-25); gain(4 + B().f * 0.01); }, p.id); } else { later(9, function () { const at2 = P() && P().pos; answer(p, witness(at2, 200, u) || resident(a.town, u), line(["I was standing there. It was you.", "You had no mask on, genius.", "There is a picture of you doing it."], p.id)); gain(-B().f * 0.04); const f = F(), i2 = f && a.town ? f.places.findIndex(function (q) { return q[0] === a.town; }) : -1; if (i2 >= 0 && f.favor) f.favor(i2, -6, "He lies, and he writes it down for everybody.", "holler-lie"); }, p.id); } } }
  }
  function sell(p, at, town) {
    const d = goods(), withGoods = !!d && p.x.toLowerCase().indexOf(d.toLowerCase()) >= 0;
    if (withGoods) { const n = 1 + Math.min(4, Math.floor(Math.log10(10 + B().f))); call(p, at, n, "buyer", 10); if (h01("snitch" + p.id) < 0.22 + 0.05 * (g.wanted | 0)) later(48, function () { if (CBZ.cityCrime && at) CBZ.cityCrime(24, { x: at.x, z: at.z, type: "dealing", instant: true }); answer(p, "police:" + (town || "Juniper"), "You know that we can read?"); }, p.id); return; }
    // his hands: whoever wants something done (city/wants.js); nobody there today: somebody asks what he costs
    later(24 + 20 * h01("job" + p.id), function () { const W = CBZ.wants; if (W && W.force && !(W.state && W.state()) && safe(function () { return W.force(); }, null)) { const s = W.state && W.state(), a = s && s.who && s.who.name ? "p:" + s.who.name : resident(town); dmIn(a, "I read that. Stay where you are, I am coming to you."); return; } answer(p, resident(town), line(["What do you charge?", "Do you do plumbing?", "My brother-in-law bothers me. How much?"], p.id)); }, p.id);
  }

  // ---- people who come: real ones, off the street, on their own feet (city/errand.js)
  const VIS = [];
  function call(p, at, n, k, first) {
    const E = CBZ.cityErrand, me = P(); if (!E || !me || !at) return 0;
    const L0 = (CBZ.cityPeds || []).filter(function (q) { return E.fit(q) && sees(q) && Math.abs((q.pos.y || 0) - (me.pos.y || 0)) < 3 && hyp(q.pos.x - at.x, q.pos.z - at.z) > 9 && hyp(q.pos.x - at.x, q.pos.z - at.z) < 130; }).sort(function (a, b) { return hyp(a.pos.x - at.x, a.pos.z - at.z) - hyp(b.pos.x - at.x, b.pos.z - at.z); }).slice(0, n);
    L0.forEach(function (q, i) { later(first + i * (3 + 5 * h01(q.name)), function () { if (!E.fit(q)) return; VIS.push({ p: q, k: k, ph: "way", t: 0, at: { x: at.x, z: at.z }, a: i * 2.4 + 0.6, r: k === "buyer" ? 1.6 : 2.6 + (i % 3) * 0.9, pid: p.id }); if (h01("rsvp" + q.name) < 0.5) answer(p, "p:" + q.name, line(k === "buyer" ? ["Two minutes.", "Is it still there?", "On my way."] : ["On my way.", "Coming.", "Who else is there?", "I have to close first. Ten minutes."], q.name)); }, p.id); });
    if (!L0.length) later(20, function () { answer(p, resident(place()), "Too far for me."); }, p.id); return L0.length;
  }
  function tendVisitors(dt) {
    const E = CBZ.cityErrand, me = P(); for (let i = VIS.length - 1; i >= 0; i--) {
      const v = VIS[i], p = v.p; v.t += dt; const off = function () { if (E && p && !p.dead) E.free(p); VIS.splice(i, 1); };
      if (!me || me.dead || !p || p.dead || p.ko > 0 || p.rage || p.surrender || p.alarmed > 0 || p.state === "flee" && v.ph !== "way" || v.t > 150 || (v.ph === "way" && hyp(me.pos.x - v.at.x, me.pos.z - v.at.z) > 60)) { off(); continue; }
      const x = me.pos.x + Math.sin(v.a) * v.r, z = me.pos.z + Math.cos(v.a) * v.r, d = hyp(p.pos.x - x, p.pos.z - z), D = hyp(p.pos.x - me.pos.x, p.pos.z - me.pos.z);
      if (v.ph === "way") { if (d < 0.9 || v.k === "buyer" && D < 2) { v.ph = "here"; v.t = 0; E.stand(p); const s = v.k === "buyer" ? ["You wrote that you have something.", "You the one from Holler?"] : ["So this is the party?", "You are taller than in the picture.", "Here I am."]; if ((v.k === "buyer" || VIS.filter(function (q) { return q.said; }).length < 3) && CBZ.citySay) { v.said = true; safe(function () { CBZ.citySay(p, line(s, p.name), null, 2.8); }, 0); } if (v.k === "buyer") p.drugUser = true; } else E.go(p, x, z, d > 40); }
      else { if (p.group) p.group.rotation.y = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); if (v.k === "buyer" ? v.t > 34 || p.boughtT && CBZ.now - p.boughtT < 9000 : v.t > 70 + (i % 5) * 8 || D > 26) off(); else if (v.k === "guest" && d > 5) { v.ph = "way"; v.at = { x: me.pos.x, z: me.pos.z }; } }
    }
  }

  /* ========================================================================
     5. LIVE. The phone may go back in the pocket: it runs on.
     ======================================================================== */
  const LIVE = { on: false, t: 0, v: 0, top: 0, hot: 0, says: [], next: 0, wanted: 0, kills: 0 };
  const WATCH = { drive: ["How fast is that?", "Mind the child!", "My mother drives like that.", "Is that your car?"], wanted: ["They are BEHIND you", "He is live while the police look for him. Live.", "Left! Go left!", "This is the best thing on tonight."], shot: ["Did he just", "Turn it off, turn it off", "I am calling somebody.", "Again!"], calm: ["Say something.", "Where are you?", "What is he doing?", "First!", "Show your face.", "Hello from {t}", "Boring."] };
  function goLive() { const p = P(); if (LIVE.on || !p || p.dead) return false; Object.assign(LIVE, { on: true, t: 0, v: 1, top: 1, hot: 0, says: [], next: 1.2, kills: g.cityKills | 0, wanted: g.wanted | 0 }); note(null, "You are live", null); keep(); return true; }
  function stopLive() { if (!LIVE.on) return null; LIVE.on = false; const b = B(), n = LIVE.top; if (LIVE.t > 8) { add("you", "I was live. " + n.toLocaleString("en-US") + (n === 1 ? " person" : " people") + " watched.", { kind: "live", pull: Math.round(n * 0.4) }); gain(n * 0.12); } keep(); return n; }
  function tendLive(dt) {
    if (!LIVE.on) return; const p = P(); LIVE.t += dt; if (!p || p.dead || g.busted) { stopLive(); return; }
    const v = p.driving && p._vehicle ? Math.abs(p._vehicle.v || 0) : 0, w = g.wanted | 0, k = g.cityKills | 0; if (k > LIVE.kills) { LIVE.hot += 6 * (k - LIVE.kills); LIVE.kills = k; LIVE.shot = LIVE.t; } LIVE.hot = Math.max(0, LIVE.hot + ((w * 0.5 + Math.max(0, v - 12) * 0.09) - LIVE.hot * 0.06) * dt);
    const want = 1 + B().f * Math.min(0.6, 0.02 + LIVE.t * 0.0006) * (1 + LIVE.hot * 0.35) + LIVE.hot * 3; LIVE.v += (want - LIVE.v) * Math.min(1, dt * 0.12); LIVE.top = Math.max(LIVE.top, Math.round(LIVE.v));
    if ((LIVE.next -= dt) <= 0) { LIVE.next = Math.max(0.9, 5 - Math.log2(1 + LIVE.v) * 0.5) * (0.6 + h01("lv" + SEQ)); SEQ++; const c = LIVE.shot && LIVE.t - LIVE.shot < 9 ? WATCH.shot : w >= 2 ? WATCH.wanted : v > 14 ? WATCH.drive : WATCH.calm, a = resident(Air() ? (Air().places()[SEQ % Math.max(1, Air().places().length)] || {}).name : null), q = by(a); LIVE.says.push({ a: a, x: line(c, "l" + SEQ).replace("{t}", q.town || "here"), t: CLOCK }); if (LIVE.says.length > 7) LIVE.says.shift(); CHANGED++; }
    // everybody sees where he is
    if (w > 0 && (LIVE.pol = (LIVE.pol || 0) - dt) <= 0) { LIVE.pol = 6; if (LIVE.t > 14) g.cityLastKnown = { x: p.pos.x, z: p.pos.z, t: CBZ.now }; }
    if (LIVE.t > 25 && !LIVE.crew) { LIVE.crew = true; const c = crewNear(p.pos.x, p.pos.z, 1200); if (c && !c.playerFriendly && (c.provoke || 0) > 0.3 && CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.4); }
    if (LIVE.t > 420) stopLive();
  }

  /* ========================================================================
     6. OTHER PEOPLE: like, reply, follow, block, message
     ======================================================================== */
  function like(id) { const p = post(id); if (!p) return false; p.like = !p.like; if (p.like && p.a.indexOf("p:") === 0) { const q = ped(p.a.slice(2)); if (q && CBZ.cityRelShift) safe(function () { CBZ.cityRelShift(q, "greeted", 0.5); }, 0); if (h01("fb" + p.a) < 0.3 && !p.fb) { p.fb = true; later(12, function () { note(p.a, "follows you", null); B().f++; }); } } keep(); return p.like; }
  const REPLIES = [{ id: "agree", label: "Agree" }, { id: "joke", label: "Joke" }, { id: "ask", label: "Ask" }, { id: "threaten", label: "Threaten" }, { id: "deny", label: "Deny" }];
  function replies(id) { const p = post(id); return p ? REPLIES.filter(function (r) { return r.id !== "deny" || accused() && p.key; }) : []; }
  function reply(id, k) {
    const p = post(id); if (!p) return null; const a = by(p.a), T = { agree: ["That is how it is.", "I say the same.", "Right."], joke: ["And I thought my day was bad.", "Somebody tell my mother I am famous.", "Is there a discount?"], ask: ["Where exactly?", "Who was it?", "Is it still going on?"], threaten: ["Say that again when I am there.", "I know your street.", "Careful."], deny: ["It was not me.", "That could have been anybody."] }[k] || [""];
    const r = answer(p, "you", line(T, "re" + id + k)); if (!r) return null; r.mine = true; p.pull += Math.round(B().f * 0.01); const q = p.a.indexOf("p:") === 0 ? ped(p.a.slice(2)) : null, sf = function (s, x) { later(s, function () { answer(p, p.a, x); note(p.a, "answered you", p.id, x); }); };
    if (k === "threaten") { if (a.kind === "crew") { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(a.gid, 0.5); if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(a.gid, -6); sf(6, "We will."); } else if (a.kind === "police") { sf(7, "We have saved that."); if (CBZ.cityCrime && P() && P().pos) later(20, function () { CBZ.cityCrime(12, { x: P().pos.x, z: P().pos.z, type: "extortion", instant: true }); }); } else { if (q && CBZ.cityRelShift) safe(function () { CBZ.cityRelShift(q, "threatened", 1); }, 0); sf(8, q && (q.aggr || 0.3) > 0.6 ? "Come on then." : "I have screenshots of this."); gain(-B().f * 0.01 - 1); } }
    else if (k === "ask") sf(9, p.at && Air() ? cap(near1(p.at)) + "." : a.kind === "press" ? "More at the full hour." : "No idea. Somebody told me."); else if (a.kind === "person" && h01("rr" + id) < 0.5) sf(8, k === "joke" ? "Ha." : "Exactly."); if (q && k === "agree" && CBZ.cityRelShift) safe(function () { CBZ.cityRelShift(q, "greeted", 1); }, 0);
    keep(); return r;
  }
  function near1(at) { const s = shopBy(at), n = Air().name(at.x, at.z); return s ? "by " + by(s).name + (n ? ", " + n : "") : n ? "in " + n : "out of town"; }
  function follow(a) { const b = B(); if (b.fo[a]) { delete b.fo[a]; keep(); return false; } delete b.bl[a]; b.fo[a] = 1; const q = a.indexOf("p:") === 0 && ped(a.slice(2)); if (/^[pr]/.test(a) && h01("back" + a) < (q && CBZ.cityBond && CBZ.cityBond(q) < -0.2 ? 0.05 : 0.6)) later(9 + 12 * h01(a), function () { if (!b.fo[a]) return; note(a, "follows you", null); b.f++; keep(); }); keep(); return true; }
  function block(a) { const b = B(); if (b.bl[a]) { delete b.bl[a]; keep(); return false; } b.bl[a] = 1; delete b.fo[a]; for (let i = b.posts.length - 1; i >= 0; i--) if (b.posts[i].a === a) b.posts.splice(i, 1); for (const p of b.posts) p.rep = p.rep.filter(function (r) { return r.a !== a; }); keep(); return true; }
  // out of the world, unless somebody was faster
  function remove(id) { const b = B(), i = b.posts.findIndex(function (p) { return p.id === id && p.a === "you"; }); if (i < 0) return false; const p = b.posts[i], n = likes(p); b.posts.splice(i, 1); for (let k = LATER.length - 1; k >= 0; k--) if (LATER[k].tag === id) LATER.splice(k, 1); if (n > 150 || CLOCK - p.t > 60 && n > 25) later(14, function () { const q = add(resident(place()), "He has deleted it. I have not: \"" + p.x + "\"", { pull: Math.round(n * 0.7) }); if (q) note(q.a, "kept what you deleted", q.id); }); keep(); return true; }

  // ---- messages ----------------------------------------------------------------------
  const WORDS = { person: [["meet", "Meet"], ["pay", "Pay $50"], ["thank", "Thank"], ["threaten", "Threaten"]], crew: [["truce", "Offer truce"], ["threaten", "Threaten"]], shop: [["open", "Ask"], ["threaten", "Threaten"]], police: [["tip", "Give tip"], ["surrender", "Surrender"]], press: [["tip", "Give tip"]], ruler: [["threaten", "Threaten"]] };
  function talk(a) { const b = B(), t = b.dm[a] || (b.dm[a] = { l: [], n: 0 }); if (t.n) { t.n = 0; UN.dm = Object.keys(b.dm).reduce(function (s, k) { return s + (b.dm[k].n || 0); }, 0); } const A = by(a); return { a: A, l: t.l, words: (A.words || WORDS[A.kind] || []).filter(function (w) { return w[0] !== "surrender" || (g.wanted | 0) > 0; }).map(function (w) { return { id: w[0], label: w[1] }; }), blocked: !!b.bl[a] }; }
  function dms() { const b = B(); return Object.keys(b.dm).filter(function (k) { return b.dm[k].l.length && !b.bl[k]; }).map(function (k) { const l = b.dm[k].l, q = l[l.length - 1]; return { id: k, a: by(k), x: q.x, me: !!q.m, n: b.dm[k].n || 0, t: q.t || 0 }; }).sort(function (x, y) { return y.t - x.t; }); }
  function dmPut(a, x, m) { const b = B(), t = b.dm[a] || (b.dm[a] = { l: [], n: 0 }); t.l.push({ x: clean(x), m: m ? 1 : 0, t: CLOCK }); if (t.l.length > 12) t.l.shift(); if (!m) { t.n = (t.n || 0) + 1; UN.dm++; } const K = Object.keys(b.dm); if (K.length > 14) { const o = K.filter(function (k) { return k !== a; }).sort(function (p, q) { return ((b.dm[p].l[0] || {}).t || 0) - ((b.dm[q].l[0] || {}).t || 0); })[0]; delete b.dm[o]; } keep(); }
  function dmIn(a, x) { if (!B().bl[a]) dmPut(a, x, false); }
  function write(a, k) {
    const A = by(a), q = a.indexOf("p:") === 0 ? ped(A.name) : null, p = P(), bond = q && CBZ.cityBond ? safe(function () { return CBZ.cityBond(q); }, 0) : 0, back = function (s, x) { later(s, function () { dmIn(a, x); }); }, h = h01(a + CLOCK.toFixed(0)), shift = function (w, n) { if (q && CBZ.cityRelShift) safe(function () { CBZ.cityRelShift(q, w, n); }, 0); };
    if (A.write) { const r = A.write(k); if (!r) return false; dmPut(a, r.x, true); if (r.back) back(6, r.back); keep(); return { ok: true }; }
    const X = { meet: "Can we meet? I am in " + (place() || "the middle of nowhere") + ".", pay: "Here is fifty. For you.", thank: "Thank you.", threaten: "I know who you are.", truce: "Let us stop this. Both of us.", open: "Are you open?", tip: "I saw something.", surrender: "I give up. I am in " + (place() || "the open") + "." }[k]; if (!X) return false;
    if (k === "pay") { if ((g.cash || 0) < 50) return { ok: false, why: "You have not got fifty." }; if (CBZ.city && CBZ.city.spend) CBZ.city.spend(50); else g.cash -= 50; if (q) q.cash = (q.cash || 0) + 50; }
    dmPut(a, X, true);
    if (A.kind === "person") {
      if (k === "meet") { const d = q && p && p.pos ? hyp(q.pos.x - p.pos.x, q.pos.z - p.pos.z) : 1e9; if (q && d < 160 && bond > -0.25 && CBZ.cityErrand && CBZ.cityErrand.fit(q) && (bond > 0.15 || h < 0.6)) { back(5, bond > 0.3 ? "For you, always. Two minutes." : "All right. But only for a minute."); later(8, function () { if (CBZ.cityErrand.fit(q)) VIS.push({ p: q, k: "guest", ph: "way", t: 0, at: { x: p.pos.x, z: p.pos.z }, a: 1, r: 1.8, pid: null }); }); } else if (h < 0.55) back(9, bond < -0.2 ? "With you? No." : line(["Who is this?", "I do not know you.", "Not today."], a)); }
      else if (k === "pay") { shift("paid", 0.6); back(6, bond < -0.4 ? "Your money does not make it good." : line(["What is that for? But thank you.", "Do I have to do something for it?", "You have made my day."], a)); }
      else if (k === "thank") { shift("greeted", 1); if (h < 0.7) back(7, "Do not mention it."); }
      else { shift("threatened", 1); if (q && (q.aggr || 0.3) > 0.6) back(6, "Come and say it to my face."); else { back(8, "Please leave me alone."); if (h < 0.4) later(30, function () { const at = P() && P().pos; if (at && CBZ.cityCrime) CBZ.cityCrime(12, { x: at.x, z: at.z, type: "extortion", instant: true }); dmIn(a, "I have shown this to the police."); }); } }
    } else if (A.kind === "crew") {
      if (k === "truce") { const st = CBZ.cityGangStanding ? CBZ.cityGangStanding(A.gid) || 0 : 0; if (st > -35) { if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(A.gid, 8); const G = (CBZ.cityGangs || []).find(function (z) { return z && z.id === A.gid; }); if (G) G.provoke = Math.max(0, (G.provoke || 0) - 0.4); back(7, "For now. Keep to your side."); } else back(7, "Too late for that."); }
      else { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(A.gid, 0.5); if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(A.gid, -8); back(6, "Good. Then we know where we stand."); }
    } else if (A.kind === "shop") { if (k === "open") { const h2 = hour(); back(5, h2 >= 8 && h2 < 21 ? "Till nine. Come in." : "We open at eight."); } else { back(9, "We have a camera. And a brother."); gain(-2); } }
    else if (A.kind === "police") { if (k === "surrender") { const at = p && p.pos; if (at) g.cityLastKnown = { x: at.x, z: at.z, t: CBZ.now }; back(5, "Stay there. Hands where we can see them."); } else { const c = p && p.pos && crewNear(p.pos.x, p.pos.z, 1500); back(6, c ? "About the " + c.name.replace(/^the /i, "") + "? We will send somebody." : "We will look into it."); if (c) { if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(c.id, -5); if (h < 0.35) later(40, function () { add("g:" + c.id, "Somebody talks to the police. We will find out who."); if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.35); }); } } }
    else if (A.kind === "press") { back(6, "Go on. We are listening."); }
    else if (A.kind === "ruler") { back(9, "Who gave you this number?"); }
    keep(); return { ok: true };
  }

  /* ========================================================================
     7. WHAT THE SCREEN READS, AND THE CLOCK
     ======================================================================== */
  function view(p) { return { id: p.id, a: by(p.a), x: p.x, age: CLOCK - p.t, old: !!p.old, day: p.day, likes: likes(p), like: p.like, answers: answers(p), shares: shares(p), pic: p.pic, rep: p.rep.map(function (r) { return { a: by(r.a), x: r.x, age: CLOCK - r.t }; }), more: answers(p) - p.rep.length, mine: p.a === "you", kind: p.kind }; }
  function feed(tab) { const b = B(); let l = b.posts.slice().reverse(); if (tab === "following") l = l.filter(function (p) { return b.fo[p.a] || p.a === "you"; }); return l.slice(0, 30).map(view); }
  function account(id) { const a = by(id), b = B(); return { a: a, followers: id === "you" ? Math.round(b.f) : (a.f || 0) + (b.fo[id] ? 1 : 0), following: id === "you" ? Object.keys(b.fo).length : 12 + h32(id) % 300, follows: !!b.fo[id], blocked: !!b.bl[id], posts: b.posts.filter(function (p) { return p.a === id; }).slice().reverse().map(view) }; }
  let hooked = false, heard = false, cityOn = false, acc = 0;
  function hook() { if (!heard && N() && N().on) { heard = true; N().on(told); } if (!cityOn && CBZ.onCityEvent) { cityOn = true; CBZ.onCityEvent(function (t, d) { safe(function () { onCity(String(t || ""), d); }, 0); }); } const p = CBZ.presidency; if (!hooked && p && p.on) { hooked = true; safe(function () { p.on("*", function (d, evt) { safe(function () { onBus(String(evt || ""), d); }, 0); }); }, 0); } }
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0)); CLOCK += dt; acc += dt; if (acc < 0.25) return; const d = acc; acc = 0; hook();
    if (g.mode !== "city" || g.state !== "playing") return; B(); safe(counted, 0);
    for (let i = 0; i < LATER.length; i++) if (CLOCK >= LATER[i].at) { const f = LATER[i].f; LATER.splice(i--, 1); safe(f, 0); }
    if (VIS.length) tendVisitors(d); tendLive(d);
  }
  if (CBZ.onAlways) CBZ.onAlways(50.5, tick);

  CBZ.holler = {
    feed: feed, thread: function (id) { const p = post(id); return p ? view(p) : null; }, account: account, by: by, face: face, you: function () { const b = B(); return { a: by("you"), followers: Math.round(b.f), following: Object.keys(b.fo).length, ruler: ruler() }; },
    like: like, reply: reply, replies: replies, follow: follow, block: block, remove: remove, compose: compose, kinds: kinds, choose: choose, aim: aim, rewrite: rewrite, picture: picture, send: send,
    live: function () { return { on: LIVE.on, t: LIVE.t, v: Math.max(1, Math.round(LIVE.v)), says: LIVE.says.map(function (q) { return { a: by(q.a), x: q.x }; }) }; }, goLive: goLive, stopLive: stopLive,
    dms: dms, talk: talk, write: write, notices: function () { return B().notes.slice().reverse().map(function (n) { return { a: n.a ? by(n.a) : null, what: n.what, pid: n.pid, x: n.x, n: n.n, age: CLOCK - n.t }; }); },
    unread: function () { return { feed: UN.feed, notes: UN.notes, dm: UN.dm, total: UN.notes + UN.dm }; }, seen: function (k) { if (k in UN && k !== "dm") UN[k] = 0; }, add: add, dm: dmIn, kind: function (id, def) { KIND[id] = def; }, changed: function () { return CHANGED; }, age: function (t) { const a = CLOCK - (t || 0); return a < 0 ? 1e6 : a; },
    audit: function () { const b = B(); return { posts: b.posts.length, followers: Math.round(b.f), later: LATER.length, visitors: VIS.map(function (v) { return v.k + ":" + v.ph; }), live: LIVE.on, notes: b.notes.length, dm: Object.keys(b.dm).length, hooked: hooked, heard: heard, deeds: DEEDS.map(function (d) { return { k: d.k, town: d.town, saw: d.saw.length, named: !!d.y, wore: d.D.w, told: d.post ? d.post.x : null }; }) }; }, deed: deed, suspect: suspect,
    _tick: tick, _told: told, _kindOf: kindOf,
  };
})();
