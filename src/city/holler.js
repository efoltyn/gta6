/* ============================================================
   city/holler.js: HOLLER, what everybody writes for everybody. (Gang City, Frontier, alone and with friends.) No DOM, no THREE:
   city/holler_screen.js draws it on the telephone; what is written about what has happened is city/holler_told.js.

   OWNER (2026-12-29): "Make the phone messaging, x type twitter app and phone ACTUALLY work for multiplayer and for single
   player not be bullshit fake."

   What stood here counted likes by a formula of the clock, gave everybody a number for followers, wrote replies out of two lists and
   let you press finished sentences. Now nothing on it is a number that is not somebody:

     WHO       the people of the towns (city/folks.js): nine thousand of them in Frontier, each with a door, a job and hours
     READING   whoever is awake looks at it now and then, and sees what the ones he follows wrote, what is from his town, and what
               many like (session, read). A view is one of them who has read it. A like is one of them, by name: open the list.
               Whether he likes it is what he thinks: of whoever rules him, of you, of the noise in front of his house
     GOING ROUND  who repeats it puts it before those who follow HIM. So it runs, or it does not
     FOLLOWERS   people. They read what you write first; write rubbish and they go
     WRITING   in your own words, or under what somebody wrote; he answers. A name in it, and that one reads it

   AND WHAT YOU WRITE DOES WHAT IT SAYS (means, below)
     "the Vipers are finished"     they are provoked, and answer         "20% tariff on Kotori"   from a ruler it is the order
     "I'm running for president"   you are on the ballot (city/running.js)
     "march with me on Friday"     whoever agrees comes, and that many   "vote for me"            counts where they vote
     "drinks on me, come by"       people come to where you stand        "good pills, Rivergate"  so do buyers, and sometimes the police
     "I need people, good pay"     who has no work writes to you         "that was not me"        believed if you wore a mask
     a picture, or the place       the police know where you are, and a crew that hates you

   WITH FRIENDS there is one feed: the host's book, his townspeople read all of you (net/netphone.js carries it).

   Kept with the life: cityWorld.holler.
     CBZ.holler = { feed(tab), thread(id), account(id), people(what, id), write(text, { re, pic }), preview(text), like, repost, follow, block,
       remove, picture, find, notices, unread, seen, by, face, you, goLive, stopLive, live, add, dm, kind, last, changed, _: for holler_told.js }
   LOAD: after folks.js, talk.js, phone_apps.js, messages.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.holler || !CBZ.folks) return;
  const g = CBZ.game || (CBZ.game = {}), hyp = Math.hypot, F = CBZ.folks, by = F.of, TK = function () { return CBZ.talk; };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, L = function () { return CBZ.phoneApps && CBZ.phoneApps.land; }, P = function () { return CBZ.player; }, FR = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : CBZ.presLand || null; }, NP = function () { const n = CBZ.netPhone; return n && n.on() ? n : null; };
  const clean = function (s) { return String(s == null ? "" : s).replace(/[<>\u0000-\u001f]/g, " ").replace(/\s*[·•—–]\s*/g, ", ").replace(/…/g, "...").replace(/\s+,/g, ",").replace(/\s{2,}/g, " ").trim().slice(0, 280); }, h01 = function (s) { return (F.h32(s) % 9973) / 9973; }, cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; };
  const day = function () { return safe(function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay() | 0; }, 0); }, hour = function () { return safe(function () { return +CBZ.citySunHour(); }, 12); }, SECS = function () { return CBZ.hourSeconds ? safe(CBZ.hourSeconds, 120) : 120; };
  const line = function (a, s) { return TK() ? TK().line(a, {}, String(s || "")) : a[0]; }, ruler = function () { return F.rules(); }, place = function () { const p = P(); return p && p.pos ? F.place(p.pos.x, p.pos.z) || null : null; };
  // (the world is one machine's: the others see what it says)
  const mine = function () { return CBZ.worldIsMine ? CBZ.worldIsMine() !== false : true; };
  let CLOCK = 0, SEQ = 0, CHANGED = 0;

  // ================================================================ A LOT OF PEOPLE: who likes it, who follows him. The town's by number, the others by account
  function Crowd(o) { this.S = new Set(); this.x = new Set(); this.more = 0; if (o) { if (o.n) unpack(o.n, this.S); for (const k of o.x || []) this.x.add(k); this.more = o.m | 0; } }
  Crowd.prototype = {
    get size() { return this.S.size + this.x.size + this.more; }, has: function (id) { const n = F.num(id); return n != null ? this.S.has(n) : this.x.has(id); }, hasRow: function (x) { return this.S.has(x.n); },
    add: function (id) { const n = F.num(id); if (n != null) this.S.add(n); else this.x.add(id); }, del: function (id) { const n = F.num(id); return n != null ? this.S.delete(n) : this.x.delete(id); },
    // the last ones first
    list: function (m) { const o = Array.from(this.x).reverse(); for (const n of Array.from(this.S).reverse()) { if (o.length >= (m || 60)) break; const r = F.byNum(n); if (r) o.push(r.k); } return o; },
    save: function (most) { const A = Array.from(this.S), cut = most != null && A.length > most, o = {}; if (A.length) o.n = pack(cut ? A.slice(-most) : A); if (this.x.size) o.x = Array.from(this.x).slice(-40); const m = this.more + (cut ? A.length - most : 0); if (m) o.m = m; return o; },
  };
  const b64 = function (s) { return btoa(s); }, un64 = function (s) { return atob(s); };
  function pack(A) { let s = ""; for (const n of A) s += String.fromCharCode(n >> 16 & 255, n >> 8 & 255, n & 255); return b64(s); }
  function unpack(t, S) { const s = safe(function () { return un64(t); }, ""); for (let i = 0; i + 2 < s.length; i += 3) S.add(s.charCodeAt(i) << 16 | s.charCodeAt(i + 1) << 8 | s.charCodeAt(i + 2)); return S; }

  // ================================================================ THE BOOK
  // OWN: on a visit to a friend's world his own book, laid aside; what is on the glass then is the host's
  let BOOK = null, OWN = null, W0 = null, dirtyAt = 0, SAVED = 0; const LATER = [], PUSH = [];
  function B() {
    const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : g.cityWorld || null; if (BOOK && w === W0) return BOOK;
    const o = w && w.holler || {}, v2 = o.v === 2; if (BOOK && o.id && o.id === (OWN || BOOK).id && (o.seq | 0) === SAVED) { W0 = w; return BOOK; }      // (another sheet of the same life: net/netnation.js)
    W0 = w; OWN = null; LATER.length = PUSH.length = VIS.length = 0; LIVE.on = false; PIC = null; SEQ = SAVED = o.seq | 0;
    BOOK = { id: o.id || Math.random().toString(36).slice(2, 9), fo: {}, bl: Object.assign({}, v2 ? o.bl : null), fans: new Map(), notes: [], posts: [], at: new Map(), more: {} };
    if (v2) { for (const k in o.fo || {}) BOOK.fo[k] = 1; for (const k in o.fans || {}) BOOK.fans.set(k, new Crowd(o.fans[k])); for (const q of o.posts || []) { const p = row(q.a, q.x, { id: q.i, re: q.re, d: q.d, h: q.h, at: q.at, key: q.k, kind: q.z, pic: q.p }); p.lk = new Crowd(q.l); p.rp = new Crowd(q.r); p.vw = q.v | 0; p.nr = q.n | 0; p.old = true; p.t = CLOCK - ((day() - q.d) * 24 + hour() - q.h) * SECS(); put(p); } }
    // (a life begun before followers were people: as many of them as it had, as far as there are people)
    else { for (const k in o.fo || {}) if (!/^r:/.test(k)) BOOK.fo[k] = 1; const R = F.list(), n = Math.min(+o.f || 0, R.length * 0.55); if (n > 23) { const c = fansOf("you"); for (let i = 0; c.size < n && i < n * 6; i++) c.add(R.at(Math.random() * R.length | 0).k); } for (const q of o.posts || []) if (q.a === "you") { const p = row("you", q.x, { d: q.d, h: 12 }); p.old = true; p.t = CLOCK - 9e4; put(p); } }
    if (!o.id && w) safe(save, 0); return BOOK;
  }
  /* A VISIT: the host's book is read, whom he follows and who follows him is his own. What he wrote there he takes home */
  function visit(on) {
    B(); if (on) { if (!OWN) { OWN = BOOK; BOOK = { id: OWN.id, fo: OWN.fo, bl: OWN.bl, notes: OWN.notes, fans: new Map([["you", fansOf("you")]]), posts: [], at: new Map() }; PUSH.length = VIS.length = 0; } else { BOOK.posts.length = 0; BOOK.at.clear(); } }
    else if (OWN) { const L0 = BOOK.posts.filter(function (p) { return p.a === "you"; }); BOOK = OWN; OWN = null; for (const p of L0) { p.id = "h" + (++SEQ); p.re = null; put(p); } keep(); } CHANGED++;
  }
  /* WHO HAS SEEN IT: only ever asked and added to. A Set stood at 12 to 50 KB a post for a few hundred numbers (a
     number here is a person's, under 2^24): the same in a table of four bytes a place, doubled when three quarters full */
  function Seen() { this.T = new Int32Array(16); this.n = 0; }
  Seen.prototype = {
    slot: function (k) { const T = this.T, m = T.length - 1; let i = (Math.imul(k, 0x9E3779B1) >>> 12) & m; while (T[i] && T[i] !== k + 1) i = (i + 1) & m; return i; },
    has: function (k) { return this.T[this.slot(k)] !== 0; },
    add: function (k) {
      let i = this.slot(k); if (this.T[i]) return;
      this.T[i] = k + 1; if (++this.n * 4 < this.T.length * 3) return;
      const old = this.T; this.T = new Int32Array(old.length * 2); for (const v of old) if (v) this.T[this.slot(v - 1)] = v;
    },
  };
  function row(a, x, o) { return { id: o.id || "h" + (++SEQ), a: a, x: x, re: o.re || null, t: CLOCK, d: o.d != null ? o.d : day(), h: o.h != null ? o.h : Math.round(hour() * 100) / 100, lk: new Crowd(), rp: new Crowd(), vw: 0, nr: 0, sn: null, n: F.h32(a + "|" + x) & 0xffff, pic: o.pic || null, at: o.at || null, key: o.key || null, kind: o.kind || null }; }
  function put(p) { const b = BOOK; b.posts.push(p); b.at.set(p.id, p); if (b.posts.length > 260) drop(); }
  // the oldest nobody of the players has to do with goes first
  function drop() { const b = BOOK; let i = b.posts.findIndex(function (q) { return !isMan(q.a) && !(q.re && isMan((b.at.get(q.re) || {}).a || "")); }); if (i < 0) i = 0; b.at.delete(b.posts[i].id); b.posts.splice(i, 1); }
  const isMan = function (a) { return a === "you" || /^u:/.test(a); }, post = function (id) { return B().at.get(id) || null; };
  function keep(soft) { CHANGED++; if (soft) { dirtyAt = Math.max(dirtyAt, 1); return; } dirtyAt = 1; if (CBZ.cityWorldMarkDirty) safe(CBZ.cityWorldMarkDirty, 0); }
  function save() {
    const w = W0, b = OWN || BOOK; if (!w || !b) return; dirtyAt = 0; SAVED = SEQ; const N = b.posts.length, own = b.posts.filter(function (p, i) { return i > N - 70 || isMan(p.a); }).slice(-110), fans = {}; for (const [k, c] of b.fans) if (c.size && (k === "you" || !isMan(k))) fans[k] = c.save(k === "you" ? 12000 : 400);
    w.holler = { v: 2, id: b.id, seq: SEQ, fo: b.fo, bl: b.bl, fans: fans, posts: own.map(function (p) { const o = { i: p.id, a: p.a, x: p.x, d: p.d, h: p.h, v: p.vw }; if (p.re) o.re = p.re; if (p.nr) o.n = p.nr; if (p.lk.size) o.l = p.lk.save(40); if (p.rp.size) o.r = p.rp.save(20); if (p.at) o.at = { x: Math.round(p.at.x), z: Math.round(p.at.z) }; if (p.pic && p.pic.k === "air") o.p = p.pic; if (p.kind) o.z = p.kind; return o; }) };
  }

  // ================================================================ WHO FOLLOWS WHOM: of old (city/folks.js), and since
  function fansOf(a) { const m = B().fans; let c = m.get(a); if (!c) m.set(a, c = new Crowd()); return c; }
  const fanRow = function (x, a) { const c = B().fans.get(a); return !!(c && c.S.has(x.n)) || !isMan(a) && F.follows(x, a); }, follows = function (who, a) { if (who === "you") return !!B().fo[a]; const c = B().fans.get(a); return !!(c && c.has(who)) || !isMan(a) && F.follows(who, a); };
  // how many: people, counted. (the real world's own governments have a country's: president/phone.js)
  function count(a) { const A = by(a), c = B().fans.get(a); if (A.f != null) return A.f + (B().fo[a] ? 1 : 0); return (c ? c.size : 0) + (isMan(a) ? 0 : F.fanCount(a)); }
  function following(a) { if (a === "you") return Object.keys(B().fo); const o = isMan(a) ? [] : F.idols(a); for (const [k, c] of B().fans) if (c.has(a) && o.indexOf(k) < 0) o.push(k); return o; }
  function gain(a, who) { const c = fansOf(a); if (c.has(who)) return; c.add(who); if (isMan(a)) note(a, who, "follows you", null); const n = NP(); if (n && /^u:/.test(a)) n.fan(a, who, 1); keep(true); }
  function lose(a, who) { const c = B().fans.get(a); if (!c || !c.del(who)) return; const n = NP(); if (n && /^u:/.test(a)) n.fan(a, who, 0); keep(true); }

  // ================================================================ A POST
  /* add(a, text, { re, at, pic, key, kind }): somebody writes. Everything on Holler comes in here, on the machine whose world it is */
  function add(a, x, o) {
    o = o || {}; x = clean(x); const b = B(); if (!x && !o.pic || b.bl[a]) return null; if (o.re && !b.at.has(o.re)) return null;
    for (let i = b.posts.length - 1; i >= 0 && i >= b.posts.length - 40; i--) if (b.posts[i].x === x && b.posts[i].re === (o.re || null) && CLOCK - b.posts[i].t < (isMan(a) ? 4 : 400)) return null;
    const p = row(a, x, o); if (!p.at && !p.re && isMan(a)) p.at = null; means(p, o); put(p); const up = p.re && b.at.get(p.re); if (up) { up.nr++; if (isMan(up.a) && up.a !== a) note(up.a, a, "answered you", p.id, x); }
    go(p); if (!isMan(a) && !p.re) UN.feed++; const n = NP(); if (n) n.post(p); keep(); return p;
  }
  // before those who follow him, one after another as they look at it
  function go(p, who) { if (!mine()) return; const a = who || p.a; if (isMan(a)) reach(p, a, []); else F.fansSoon(a, 1500, function (L) { reach(p, a, L); }); }
  function reach(p, a, L0) { const c = B().fans.get(a); if (c) for (const n of c.S) { const r = F.byNum(n); if (r) L0.push(r.k); } if (!L0.length) return; for (let i = L0.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0, t = L0[i]; L0[i] = L0[j]; L0[j] = t; } PUSH.push({ id: p.id, L: L0, i: 0, r: Math.min(isMan(a) ? 45 : 18, 0.4 + L0.length / (isMan(a) ? 80 : 200)), acc: 0 }); if (PUSH.length > 40) PUSH.shift(); }

  /* WHAT IT SAYS: whom or what it is about and whether it is for or against (what every reader measures it by), and what it asks for */
  const BAD = /\b(?:bad|worst|worse|hate|down with|resign|step down|thie(?:f|ves)|liars?|lies|corrupt|enough|shame|stupid|idiots?|terrible|steals?|stealing|against|fired?|disaster|fuck|no more|must go|has to go|out with|too much|too high|useless|coward|wrong|awful|stop|ends?|never|sick of|tired of|robs?|clown|traitor|murderer|joke|finished|dead)\b/g, GOOD = /\b(?:good|great|best|love|thanks?|support|hero|proud|well done|long live|finally|fair|right|strong|brave|vote for|with (?:him|her)|behind (?:him|her)|respect|thank god|nice|works|better|safe|honest)\b/g;
  const RXM = { march: /\b(?:march|protest|demonstrat\w+|rise up|revolution|overthrow|to the streets|(?:come|go|stand) (?:to|before|in front of) the (?:palace|gate|house|white house)|general strike)\b/, vote: /\bvote (?:for )?me\b|\b(?:your|need your) votes?\b|\bi am running\b|\bi'?m running\b|\brunning for (?:president|mayor|governor|senate)\b/, sell: /\b(?:selling|for sale|i (?:have|got|sell)|good price|fair price|get it (?:here|now)|come and buy|who wants|dm me|write (?:to )?me)\b/, invite: /\b(?:party|come by|come over|come out|come here|everybody come|come and|join me|drinks|free (?:beer|food|drinks|money)|meet me|who is (?:coming|in)|on me)\b/, join: /\b(?:need (?:people|men|guys|drivers|muscle|hands|soldiers|a driver)|join (?:me|us|my)|work for me|(?:i am|i'?m|we are|we'?re) hiring|looking for (?:people|men|guys|drivers|a driver|muscle)|good pay)\b/, deny: /\b(?:wasn'?t me|was not me|not me|it wasn'?t|i didn'?t|i did not|innocent|wrong (?:man|guy|person)|never touched|i was (?:at )?home|had nothing to do with)\b/, threat: /\b(?:finished|dead|regret|last warning|stay (?:off|away|out)|coming for|watch (?:your|their) back|kill|burn|end you|bury|smoke|run while|or else|i know where|get out of|hunt|destroy|wipe)\b/ };
  function means(p, o) {
    const t = TK() ? TK().norm(p.x) : " " + p.x.toLowerCase() + " ", T = TK() ? safe(function () { return TK().about(p.x, isMan(p.a) ? null : p.a); }, null) : null, up = p.re && B().at.get(p.re); if (o && o.about) p.ab = o.about; p.T = T && T.k !== "thing" ? T : null; if (!p.T && up && up.T && t.length < 60) p.T = up.T;
    let s = (t.match(GOOD) || []).length - (t.match(BAD) || []).length; if (/\b(?:not|no|isn'?t|never) (?:good|great|fair|right|safe|proud|better|a hero)\b/.test(t)) s -= 2; if (/\b(?:lower|cut|less|drop the|no) tax/.test(t)) s = -1; if (o && o.st != null) s = o.st; p.st = s > 0 ? 1 : s < 0 ? -1 : 0; p.ask = /\?/.test(p.x); p.rude = TK() ? TK().RX.insult.test(t) : false; p.q = h01("q" + p.n) * 0.7 + (p.pic ? 0.3 : 0); const h = p.at && F.place(p.at.x, p.at.z); p.town = h || (isMan(p.a) ? place() : by(p.a).town) || null;
    if (!isMan(p.a)) return; const m = p.m = {}; for (const k in RXM) if (RXM[k].test(t)) m[k] = 1; if (p.T && p.T.k === "gang" && (m.threat || p.rude)) m.gang = p.T.g.id; else delete m.threat;
    if (m.march && !(p.st <= 0)) p.st = -1; if (m.sell && !goodsIn(t) && !/\b(?:selling|for sale|price|sell)\b/.test(t)) delete m.sell; if (m.sell) delete m.invite; if (p.re) { delete m.invite; delete m.join; delete m.sell; } if (m.invite && p.ask && !/\b(?:party|drinks|coming)\b/.test(t)) delete m.invite;
  }

  // ================================================================ SOMEBODY READS IT
  let REPLY = 4;                                                       // how many may still write something back just now: it fills up with the seconds
  const hot = function (p) { return (p.lk.size + 2 * p.rp.size + 3 * p.nr) / (p.vw + 14); };
  function agree(x, p) {
    const T = p.T, st = p.st; if (!st) return 0; if (!T) return st * 0.08; const c = F.landT(x.t), a = Math.abs(x.s % 7) / 40;
    if (T.k === "ruler") return T.cid ? F.lean(x.s, T.cid) * st : 0; if (T.k === "war") return c ? F.lean(x.s, c) * st : 0; if (T.k === "tax") { const r = CBZ.polity && c ? CBZ.polity.get(c) : null, n = r && r.taxRate != null ? r.taxRate * 100 : 8; return st < 0 ? Math.max(-0.2, Math.min(0.9, (n - 5) / 12)) : -0.2; } if (T.k === "gang" || T.k === "crime") return st < 0 ? 0.35 : -0.35; if (T.k === "police") return (F.mix(x.s, 31) - 0.5) * st; if (T.k === "border") return c ? F.lean(x.s, c) * (-st) * 0.7 : 0; if (T.k === "town") return T.name === x.t ? 0.6 * st : a * st; return st * 0.1;
  }
  function read(x, p, fan) {
    const S = p.sn || (p.sn = new Seen()); if (S.has(x.n)) return; S.add(x.n); p.vw++; if (x.k === p.a) return;
    const A = by(p.a), me = isMan(p.a), u = F.mix(x.s, p.n * 7 + 1), u2 = F.mix(x.s, p.n * 7 + 2), u3 = F.mix(x.s, p.n * 7 + 3), ag = agree(x, p), near = p.at && hyp(x.h.x - p.at.x, x.h.z - p.at.z) < 130, home = !!p.town && p.town === x.t, kin = !!A.h && A.h === x.h;
    const v = 0.03 + p.q * 0.07 + (fan ? 0.09 : 0) + (home ? 0.04 : 0) + (near ? 0.16 : 0) + (kin ? 0.6 : 0) + ag * (ag > 0 ? 0.42 : 0.3) - (p.rude && ag <= 0 ? 0.06 : 0), like = u < v;
    if (like) { p.lk.add(x.k); if (me) note(p.a, x.k, "likes it", p.id); if (u2 < 0.05 + 0.08 * Math.abs(ag) + (A.kind === "press" ? 0.03 : 0)) repostBy(p, x.k); }
    if (REPLY >= 1 && p.nr < 40) { const w = 0.008 + (near ? 0.1 : 0) + (p.ask ? home && me ? 0.16 : 0.05 : 0) + Math.abs(ag) * 0.045 + (kin ? 0.3 : 0) + (p.rude ? 0.02 : 0); if (u3 < w * (me && p.vw < 60 ? 2.4 : 1) * (p.re ? 0.25 : 1)) { REPLY--; comment(p, x.k, 3 + 9 * Math.random()); } }
    if (me && !fan && like && F.mix(x.s, F.h32(p.a)) < 0.1 + (home ? 0.1 : 0) + Math.max(0, ag) * 0.3 + (p.pic ? 0.03 : 0)) gain(p.a, x.k); if (me && fan && ag < -0.3 && F.mix(x.s, p.n) < 0.12) lose(p.a, x.k); if (me) moved(p, x, like, ag); if (p.ab && F.mix(x.s, p.n + 3) < 0.05) gain(p.ab, x.k); return like;
  }
  function comment(p, id, s) { later(s, function () { const q = post(p.id), t = TK(); if (!q || B().bl[id] || !F.awake(id)) return; const x = safe(function () { return t.reply(id, { x: q.x, a: q.a, at: q.at, n: q.n, st: q.st, pic: !!q.pic }); }, null); if (x) add(id, x, { re: q.id }); }, p.id); }
  function repostBy(p, a) { if (p.rp.has(a)) return false; p.rp.add(a); if (isMan(p.a) && p.a !== a) note(p.a, a, "repeats it", p.id); go(p, a); return true; }

  /* IT MOVES SOMETHING, by as many as it has reached: one more who is for it, one who will come, one vote */
  function moved(p, x, like, ag) {
    const m = p.m || {}, c = F.landT(x.t), T = p.T, f = FR(), tm = CBZ.terms && CBZ.terms.land;
    if (m.march && c && F.lean(x.s, c) < -0.1 && F.mix(x.s, p.n + 9) < 0.45) { p.mar = (p.mar || 0) + 1; p.ma = (p.ma || 0) + 70 / Math.max(60, F.popLand(c)); if (p.ma >= 1.2) { const i = f && f.realm ? f.realm.index(c) : -1, n = p.ma; p.ma = 0; if (f && f.outcry && i >= 0) safe(function () { f.outcry.stir(i, n, "called", signOf(p), T && (T.k === "tax" ? "the taxes" : T.k === "war" ? "the war" : "") || "what was decided"); }); } if (p.mar === 12 || p.mar === 100 || p.mar === 500) note(p.a, x.k, "and " + (p.mar - 1) + " more people say they're coming", p.id); }
    if (T && T.k === "ruler" && T.cid === c && like && p.st && tm) { p.ap = (p.ap || 0) + p.st * 3.5 / Math.max(50, F.popLand(c)); if (Math.abs(p.ap) >= 0.5) { tm.approve(c, p.ap); p.ap = 0; } }
    if (m.vote && like && p.a === "you" && (p.vo || 0) < 8) { const R = CBZ.running, r = R && R.now && safe(R.now, null); if (r && (r.kind !== "town" || !f || !f.places[r.i] || f.places[r.i][0] === x.t)) { p.va = (p.va || 0) + 24 / Math.max(40, r.kind === "town" ? F.pop(x.t) : F.pop()); if (p.va >= 1) { p.vo = (p.vo || 0) + p.va; R.boost(p.va, "I love everything he posts.", "holler:" + p.id); p.va = 0; } } }
    if (m.join && !p.re && like && (p.jo || 0) < 3 && p.a === "you") { const a = by(x.k); if (!a.job && !a.kid) { p.jo = (p.jo || 0) + 1; later(6 + 20 * Math.random(), function () { dm(x.k, line(["Saw your post about needing people. I'm looking for work. What does it pay?", "Hey, I saw you're looking for somebody. I can start today.", "Is this job for real? I'm free anytime."], x.k)); }, p.id); } }
  }
  const signOf = function (p) { const w = p.x.replace(/[^A-Za-z' ]/g, " ").trim().split(/\s+/); return w.length <= 4 ? w.join(" ") : p.T && p.T.k === "tax" ? "LOWER TAXES" : p.T && p.T.k === "war" ? "STOP THE WAR" : p.T && p.T.k === "ruler" ? "OUT WITH " + String(by("c:" + p.T.cid).name).split(" ").pop() : "ENOUGH"; };

  /* ---- the town looks at its telephone: `n` of them, wherever they are, if they are awake */
  let LATEST = [], latAt = -9; const latest = function () { if (CLOCK - latAt > 1) { latAt = CLOCK; LATEST = B().posts.slice(-90).filter(function (p) { return CLOCK - p.t < 1500; }).reverse(); } return LATEST; };
  function session(x) {
    let n = 0; for (const p of latest()) { if (p.sn && p.sn.has(x.n) || p.a === x.k) continue; const fan = fanRow(x, p.a), h = Math.min(1, hot(p) * 1.6), near = p.at && hyp(x.h.x - p.at.x, x.h.z - p.at.z) < 130; if (Math.random() < (fan ? 0.55 : near ? 0.35 : p.town && p.town === x.t ? (isMan(p.a) ? Math.max(0.01, Math.min(0.22, 40 / (F.pop(x.t) || 40))) : 0.035) + h * 0.5 : p.vw > 40 ? h * 0.22 : isMan(p.a) ? 0.004 : 0.002) * (p.re ? 0.35 : 1)) { read(x, p, fan); if (++n > 5) break; } }
    // (whoever rules him he follows, or not: also when that is you)
    const c = F.landT(x.t); if (c) { const a = rulerOf(c); if (a && !fansOf(a).S.has(x.n) && F.mix(x.s, F.h32("c:" + c) | 0) < 0.38) gain(a, x.k); }
  }
  let RULES = {}, rulesAt = -99; function rulerOf(c) { if (CLOCK - rulesAt > 5) { rulesAt = CLOCK; RULES = {}; } if (RULES[c] !== undefined) return RULES[c]; let a = null; const m = CBZ.terms && CBZ.terms.land ? safe(function () { return CBZ.terms.land.mine(); }, null) : null; if (m === c) a = "you"; else { const N = CBZ.net, NN = CBZ.netNation; if (N && N.active && NN) for (const id of N.players.keys()) if (NN.countryOf(id) === c) a = "u:" + NN.tag(id); } return RULES[c] = a; }
  let carry = 0; function crowd(dt) {
    const R = F.list(); if (!R.length) return; REPLY = Math.min(4, REPLY + dt * 0.3); carry += dt * Math.min(40, 6 + R.length / 220); let n = Math.min(24, carry | 0); carry -= n; while (n-- > 0) { const x = R.at(Math.random() * R.length | 0); if (F.rowAwake(x)) session(x); }
    for (let i = PUSH.length - 1; i >= 0; i--) { const q = PUSH[i], p = post(q.id); if (!p) { PUSH.splice(i, 1); continue; } q.acc += q.r * dt; let k = Math.min(30, q.acc | 0); q.acc -= k; while (k-- > 0 && q.i < q.L.length) { const x = F.byNum(F.num(q.L[q.i++])); if (x && F.rowAwake(x)) read(x, p, true); } if (q.i >= q.L.length) PUSH.splice(i, 1); }
  }

  /* ---- AND THEY WRITE THEMSELVES, about the day they have. Most of them from where you are */
  let lifeAt = 3; function lives(dt) {
    if ((lifeAt -= dt) > 0) return; const t = place(), n = F.pop(), b = B(), t0 = b.posts.length < 30; lifeAt = t0 ? 0.35 : 9 + 9 * Math.random(); if (!n || !TK()) return; const u = Math.random(), fo = Object.keys(b.fo).filter(function (k) { return /^r:/.test(k); });
    let id = u < 0.22 && fo.length ? fo[Math.random() * fo.length | 0] : u < 0.72 && t && F.pop(t) ? F.someone(t) : F.someone(null); if (!id || !F.awake(id) || b.bl[id]) return; if (Math.random() < 0.1) { const A = CBZ.city && CBZ.city.arena, S = A && A.shopLots || [], l = S[Math.random() * S.length | 0]; if (l && l.building && l.building.name && l.kind && !l.demolished && !/^(?:home|house|residential|condo|mansion|tower)$/.test(l.kind)) { const s = F.shop(l), x = safe(function () { return TK().shopLife(s); }, null); if (x) { const p = add(s, x, {}); if (p && t0) older(p); } return; } }
    const x = safe(function () { return TK().life(id); }, null); if (!x) return; const T = TK().about(x, id), k = T && (T.k === "ruler" || T.k === "war" || T.k === "tax") ? F.land(id) : null, p = add(id, x, { st: k ? (T.k === "tax" ? -1 : Math.sign(F.likes(id, k)) || 0) : 0 }); if (p && t0) older(p);
  }
  // (what was written before he looked: over the last hours, so that "today" is still today)
  function older(p) { const b = B(); p.old = true; p.t = CLOCK - (36 - Math.min(35, b.posts.length)) * 6 * (0.6 + Math.random()); const h = hour() - (CLOCK - p.t) / SECS(); p.h = Math.round(((h % 24) + 24) % 24 * 100) / 100; p.d = day() - (h < 0 ? 1 : 0); b.posts.sort(function (a, c) { return a.t - c.t; }); }

  // ================================================================ WHAT YOU DO
  let PIC = null; const goodsIn = function (t) { const e = CBZ.cityEcon, v = g.cityInv || {}; if (!e || !e.ITEMS) return null; let any = null; for (const k in v) if (v[k] > 0 && e.ITEMS[k] && e.ITEMS[k].tag === "drug") { any = k; if (t.indexOf(k.toLowerCase()) >= 0) return k; } return any && /\b(?:pills|weed|stuff|goods|product|powder|coke|smoke|something)\b/.test(t) ? any : null; };
  /* WRITE. A guest's goes to the host, who has the book */
  function write(text, o) {
    o = o || {}; const x = clean(text), pic = o.pic !== undefined ? o.pic : PIC, p0 = P() && P().pos; if (!x && !pic) return { ok: false, why: "" }; if (o.re && !post(o.re)) return { ok: false, why: "That post isn't there anymore." };
    const RU = CBZ.running, runs = RU && RU.announce ? RU.announce(x, true) : null; if (runs && !runs.ok) return runs;
    let said = null; if (!runs && !o.re && ruler()) { const r = order(x, true); if (r && !r.ok) return r; said = r && r.answer; }
    const t = TK() ? TK().norm(x) : x.toLowerCase(), pl = place(), gives = p0 && (pic || !o.re && (RXM.invite.test(t) || RXM.sell.test(t) || pl && t.indexOf(" " + pl.toLowerCase() + " ") >= 0 && /\b(?:i am|i'?m|here|come)\b/.test(t))), at = gives ? { x: Math.round(p0.x), z: Math.round(p0.z) } : null; PIC = null;
    const n = NP(); if (n && !mine()) { n.write(x, { re: o.re || null, at: at, pic: pic }); if (said) { const T = said; later(6, function () { const w = T.answer(); if (w) n.op({ k: "say", a: T.id, x: w }); }); } return { ok: true, wait: true }; }
    const p = add("you", x, { re: o.re || null, pic: pic ? { k: "own", cv: pic } : null, at: at }); if (!p) return { ok: false, why: "You just posted that." }; comes(p, "you"); own(p); if (said) { const T = said; later(5, function () { const w = T.answer(); if (w) add(T.id, w, { re: p.id }); }); } keep(); return { ok: true, post: p };
  }
  /* AN ORDER of whoever rules, in his own words. go: do it; else only say what it would be */
  const KIND = {}, WANT = [["war", /\b(?:at war|war on|war with|go to war|attack|invade)\b/, "war"], ["peace", /\b(?:peace|ceasefire|cease fire|stop shooting|end (?:the|this) war)\b/, "peace"], ["trade", /\b(?:trade|buys? from us|open the market)\b/, "trade"], ["ally", /\b(?:ally|allies|alliance|pact|touches us|stand with)\b/, "ally"], ["warn", /\b(?:pay|or else|threat\w*|warn\w*|last chance|regret|one more step|come and get it)\b/, "threaten"]];
  const lands = function () { const f = FR(); if (f && f.moves && f.moves.mine) { const me = f.moves.mine(); if (f.moves.list) return f.moves.list(); return f.places.map(function (q, i) { return { id: "c:" + (f.realm ? f.realm.id(i) : "frontier" + i), i: i, name: f.realm ? f.realm.short(i) : q[0] }; }).filter(function (q) { return q.i !== me; }); } const W = L(); return W ? W.foreignCountries().map(function (c) { return { id: "c:" + c.id, cid: c.id, name: W.shortName(c.id) }; }) : []; };
  const LABEL = { war: "War on ", peace: "Peace with ", trade: "Trade with ", ally: "A pact with ", threaten: "A threat to " };
  function order(x, go) {
    const t = TK() ? TK().norm(x) : " " + x.toLowerCase() + " ", low = function (s) { return String(s).toLowerCase().replace(/^the /, ""); }, f = FR(), W = L(); if (/\?/.test(x)) return null;
    for (const k in KIND) { const q = KIND[k]; if (q.can && !q.can()) continue; const w = WANT.find(function (z) { return k.indexOf(z[0]) >= 0 || z[1].test(String(q.label || "").toLowerCase()); }), T0 = q.to ? q.to() : []; if (!(w ? w[1].test(t) : t.indexOf(" " + low(q.label) + " ") >= 0)) continue; const to = T0.find(function (z) { return t.indexOf(" " + low(z.name) + " ") >= 0; }); if (T0.length && !to) continue; if (!go) return { say: q.label + (to ? " " + to.name : "") }; const r = safe(function () { return q.act(to); }, null); return r && r.ok ? { ok: true, answer: to && r.line ? { id: to.id, answer: function () { return r.line; } } : null } : { ok: false, why: clean(r && r.why || "It didn't post.") }; }
    if (/\bspeak to the nation|i hear you\b/.test(t) && !f && W && W.dissentStage() >= 1) { if (!go) return { say: "You address the crowd" }; const r = CBZ.dissent ? safe(function () { return CBZ.dissent.concede(); }, null) : null; return r && r.ok ? { ok: true } : { ok: false, why: clean(r && r.why || "Not now.") }; }
    for (const w of WANT) { if (!w[1].test(t)) continue; const to = lands().find(function (z) { return t.indexOf(" " + low(z.name) + " ") >= 0; }); if (!to) continue; if (w[2] !== "war" && w[2] !== "peace" && f && !(f.moves && f.moves.act)) continue; if (!go) return { say: LABEL[w[2]] + to.name };
      if (f && f.moves && f.moves.act) { const no = f.moves.may ? safe(function () { return f.moves.may(w[2], f.moves.mine(), to.i); }, null) : null; if (no) return { ok: false, why: clean(no) }; const r = safe(function () { return f.moves.act(w[2], f.moves.mine(), to.i); }, null); if (!r) return { ok: false, why: "It didn't post." }; return { ok: true, answer: { id: to.id, answer: function () { return r.line || (r.ok ? "Agreed." : "No."); } } }; }
      if (!W) continue; const r = W.decree(w[2], to.cid); if (!r || !r.ok) return { ok: false, why: clean(r && r.why || "It didn't post.") }; return { ok: true, answer: r.answer ? { id: to.id, answer: r.answer } : null }; }
    const T = CBZ.terms, A = T && T.you(); if (!T || !A.country) return null; const r = safe(function () { return T.read(x, A, A); }, { c: [] }); if (!r.c.length || !r.c.some(function (q) { return T.things[q.k] && T.things[q.k].law; })) return null; if (!go) { const w = safe(function () { return T.words(r.c.map(function (q) { return Object.assign({}, q, { by: "a" }); }), A, A); }, null); return w ? { say: w.gives.concat(w.both).join(", ") } : null; } const d = safe(function () { return T.decree(r.c, A); }, null); return d && d.ok ? { ok: true } : { ok: false, why: clean(d && d.line || "It didn't post.") };
  }
  // what it will do besides being read, in a line
  const preview = function (x) { x = clean(x); if (!x) return ""; const RU = CBZ.running, a = RU && RU.announce ? safe(function () { return RU.announce(x, false); }, null) : null; if (a) return a.say; return ruler() ? safe(function () { const r = order(x, false); return r && r.say ? "Order: " + r.say : ""; }, "") : ""; };
  // paid for: his last post about the election, before `n` people who do not follow him
  function promote(n) {
    const L = B().posts, R = F.list(); let p = null; if (!mine() || !R.length) return; for (let i = L.length - 1; i >= 0 && !p; i--) if (L[i].a === "you" && !L[i].re && L[i].m && L[i].m.vote) p = L[i]; if (!p) return;
    const ids = []; for (let i = Math.min(n, 400); i > 0; i--) { const x = R.at(Math.random() * R.length | 0); if (x) ids.push(x.k); } reach(p, "you", ids);
  }

  /* ---- WHAT COMES OF IT, where the world is: `who` wrote it, you or a friend. Each hangs on the post: deleted before its time, it does not happen */
  const bodyOf = function (who) { if (who === "you") return P(); const N = CBZ.netNation, n = N && N.idOf(who.slice(2)); return n != null && CBZ.netRemoteActor ? CBZ.netRemoteActor(n) : null; };
  function comes(p, who) {
    const m = p.m || {}, me = who === "you", up = p.re && post(p.re); if (up && !isMan(up.a)) back(up, p, who);
    for (const id of named(p)) { const a = by(id); if (up && up.a === id) continue; if (a.kind === "person") later(5 + 10 * Math.random(), function () { const q = post(p.id); if (!q || !F.alive(id)) return; if (!F.awake(id)) return; const x = F.byNum(F.num(id) || -1); if (x) { (q.sn || (q.sn = new Seen())).add(x.n); q.vw++; } const r = safe(function () { return TK().answer(id, q.x.replace(/@\S+/g, " "), { via: "post", me: who, mem: {} }); }, null); if (r && r.act) TK().act(id, r.act, { via: "post", me: who }); if (r && r.x) add(id, r.x, { re: q.id }); }, p.id); }
    if (m.gang) { const id = "g:" + m.gang; if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(m.gang, m.threat ? 0.6 : 0.25); if (me && CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(m.gang, m.threat ? -10 : -5); if (me && CBZ.city && CBZ.city.addRespect && m.threat) CBZ.city.addRespect(count("you") > 1000 ? 3 : 1); later(5 + 5 * Math.random(), function () { add(id, line(["Come find out.", "Say that again when we're standing in front of you.", "You talk pretty big for somebody with no backup.", "Noted."], id), { re: p.id }); }, p.id); if (p.at) later(35, function () { if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(m.gang, 0.5); add(id, "We know where that is.", { re: p.id }); }, p.id); }
    if (p.at && m.invite) { const n = Math.min(CBZ.deviceClass === "phone" ? 6 : 12, 2 + Math.floor(Math.log2(1 + count(p.a)) / 1.4)); call(p, who, p.at, n, "guest", 6); later(60, function () { const f = FR(), i = f && f.townHere ? f.townHere(p.at.x, p.at.z) : -1, c = VIS.filter(function (v) { return v.k === "guest" && v.pid === p.id && v.ph === "here"; }).length; if (me && i >= 0 && f.favor && c >= 2) f.favor(i, 5, "He asked everybody to come out, and he actually showed up.", "holler-party"); }, p.id); }
    if (p.at && m.sell) { const d = me ? goodsIn(TK().norm(p.x)) : null; if (d) { call(p, who, p.at, 1 + Math.min(4, Math.floor(Math.log10(10 + count(p.a)))), "buyer", 10); if (h01("snitch" + p.id) < 0.22 + 0.05 * (g.wanted | 0)) later(48, function () { if (CBZ.cityCrime) CBZ.cityCrime(24, { x: p.at.x, z: p.at.z, type: "dealing", instant: true }); add("police:" + (p.town || "Juniper"), "You know we can see this, right?", { re: p.id }); }, p.id); } else if (me) later(24 + 20 * Math.random(), function () { const W = CBZ.wants; if (W && W.force && !(W.state && W.state()) && safe(function () { return W.force(); }, null)) { const s = W.state && W.state(), a = s && s.who ? F.id(s.who) : null; if (a) dm(a, "I saw that. Stay right there, I'm coming to you."); } }, p.id); }
    // a crew that has a bill open with him reads it too
    if (p.at && !m.gang) { const c = crewNear(p.at.x, p.at.z, 1400); if (c && !c.playerFriendly && !B().bl["g:" + c.id] && ((c.provoke || 0) > 0.3 || (CBZ.cityGangStanding ? CBZ.cityGangStanding(c.id) || 0 : 0) < -20)) later(26 + 20 * Math.random(), function () { add("g:" + c.id, line(["We see you.", "Nice view. Stay right there.", "Two of our guys are right around the corner. Say hi."], p.id), { re: p.id }); if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.4); }, p.id); }
  }
  // ---- and what is only his own: the police who look for him, and whether he is believed
  function own(p) {
    const m = p.m || {}, at = p.at; if (at && (g.wanted | 0) > 0) later(16 + 12 * Math.random(), function () { if (!((g.wanted | 0) > 0)) return; g.cityLastKnown = { x: at.x, z: at.z, t: CBZ.now }; if (mine()) add("police:" + (F.place(at.x, at.z) || "Juniper"), line(["Thanks for the picture. We know exactly where that is.", "Stay there.", "Nice place. We're on our way."], p.id), { re: p.id }); }, p.id);
    if (m.deny && Told && Told.accused()) { const a = Told.accused(); Told.answered(); later(9, function () { const w = a.saw && a.saw.length ? a.saw[0] : F.someone(a.town || place()); if (a.mask) { if (w && mine()) add(w, line(["I believe him.", "It could've been anybody. He was wearing a mask.", "Leave him alone."], p.id), { re: p.id }); if ((g.wanted | 0) > 0 && CBZ.city && CBZ.city.addHeat) CBZ.city.addHeat(-25); } else { if (w && mine()) add(w, line(a.saw && a.saw.length ? ["I was standing right there. It was you.", "You weren't even wearing a mask, genius.", "I saw your face. It was you."] : ["Everybody saw your face, man."], p.id), { re: p.id }); const f = FR(), i = f && a.town ? f.places.findIndex(function (q) { return q[0] === a.town; }) : -1; if (i >= 0 && f.favor) f.favor(i, -6, "He's lying, and he's dumb enough to post about it.", "holler-lie"); for (const k of fansOf("you").list(4000)) if (Math.random() < 0.05) lose("you", k); } }, p.id); }
  }
  // who is written about: "@handle", or first and last name
  function named(p) { const o = []; if (/@/.test(p.x)) for (const id of F.find(p.x, null, 4)) o.push(id); else for (const q of p.x.match(/\b[A-Z][a-z'-]+ [A-Z][a-z'-]+\b/g) || []) { const id = F.find(q, p.town, 1)[0]; if (id && by(id).name === q) o.push(id); } return o.filter(function (id) { return !isMan(id) && !/^(?:s|g|news)/.test(id); }).slice(0, 3); }
  /* HE ANSWERS what you wrote under his. As often as anybody would */
  const TALKS = new Map(); function back(up, p, who) {
    const a = up.a, A = by(a), key = a + "|" + who, M = TALKS.get(key) || { n: 0, last: up.x }; TALKS.set(key, M); if (TALKS.size > 60) TALKS.delete(TALKS.keys().next().value); if (A.kind === "press" || A.write && !TK()) return; M.n++; if (Math.random() > (M.n < 4 ? 0.92 : 0.45)) return;
    later(4 + 9 * Math.random(), function () { const q = post(p.id); if (!q || !F.awake(a)) return; const T = TK(), same = T.RX.why.test(T.norm(q.x)) || T.RX.what.test(T.norm(q.x)); if (A.kind === "ruler") { const n = T.norm(q.x); add(a, line(T.RX.insult.test(n) || T.RX.threat.test(n) ? ["I've been running this country since before you could read.", "Somebody take his phone away."] : T.RX.nice.test(n) || T.RX.thanks.test(n) ? ["Thank you. Tell your friends."] : ["Please contact my office.", "We're looking into it."], a), { re: q.id }); if (T.RX.threat.test(n) && CBZ.phoneApps && CBZ.phoneApps.threat && who === "you") safe(function () { CBZ.phoneApps.threat(F.line(a)); }); return; } const mem = Object.assign(M, { last: M.last }), r = safe(function () { return T.answer(a, q.x, { via: "post", me: who, mem: same ? Object.assign(mem, { top: mem.top || up.T || null }) : mem }); }, null); if (!r || !r.x) return; M.last = r.x; const z = r.act ? T.act(a, r.act, { via: "post", me: who }) : null; add(a, z && z.x || typeof z === "string" && z || r.x, { re: q.id }); }, p.id);
  }

  // ---- people who come: real ones, off the street, on their own feet (city/errand.js)
  const VIS = [], fit = function (q) { return q && q.pos && q.name && !q.dead && !(q.ko > 0) && !q.child && !q.companion && !q.recruited && q.kind === "civilian" && !q.vendor && !q.gang && !q._dormant && !q.asleep; };
  function call(p, who, at, n, k, first) {
    const E = CBZ.cityErrand, me = bodyOf(who); if (!E || !me || !me.pos || !at) return 0;
    const L0 = (CBZ.cityPeds || []).filter(function (q) { return fit(q) && E.fit(q) && Math.abs((q.pos.y || 0) - (me.pos.y || 0)) < 3 && hyp(q.pos.x - at.x, q.pos.z - at.z) > 9 && hyp(q.pos.x - at.x, q.pos.z - at.z) < 130; }).sort(function (a, b) { return hyp(a.pos.x - at.x, a.pos.z - at.z) - hyp(b.pos.x - at.x, b.pos.z - at.z); }).slice(0, n);
    L0.forEach(function (q, i) { later(first + i * (3 + 5 * Math.random()), function () { if (!E.fit(q)) return; VIS.push({ p: q, who: who, k: k, ph: "way", t: 0, at: { x: at.x, z: at.z }, a: i * 2.4 + 0.6, r: k === "buyer" ? 1.6 : 2.6 + (i % 3) * 0.9, pid: p.id }); if (i % 2 === 0) add(F.id(q), line(k === "buyer" ? ["Two minutes.", "Is this still available?", "I'm on my way."] : ["I'm on my way.", "Coming.", "I can see it from here. Coming now."], q.name), { re: p.id }); }, p.id); });
    return L0.length;
  }
  function tendVisitors(dt) {
    const E = CBZ.cityErrand; for (let i = VIS.length - 1; i >= 0; i--) {
      const v = VIS[i], p = v.p, me = bodyOf(v.who); v.t += dt; const off = function () { if (E && p && !p.dead) E.free(p); VIS.splice(i, 1); };
      if (!me || !me.pos || me.dead || !p || p.dead || p.ko > 0 || p.rage || p.surrender || p.alarmed > 0 || p.state === "flee" && v.ph !== "way" || v.t > 150 || v.ph === "way" && hyp(me.pos.x - v.at.x, me.pos.z - v.at.z) > 60) { off(); continue; }
      const x = me.pos.x + Math.sin(v.a) * v.r, z = me.pos.z + Math.cos(v.a) * v.r, d = hyp(p.pos.x - x, p.pos.z - z), D = hyp(p.pos.x - me.pos.x, p.pos.z - me.pos.z);
      if (v.ph === "way") { if (d < 0.9 || v.k === "buyer" && D < 2) { v.ph = "here"; v.t = 0; E.stand(p); const s = v.k === "buyer" ? ["Hey, you posted that you've got something?", "Are you the guy from Holler?"] : ["Is this the party?", "Hey, I saw your post, so I came.", "Hey, I'm here."]; if ((v.k === "buyer" || VIS.filter(function (q) { return q.said; }).length < 3) && CBZ.citySay) { v.said = true; safe(function () { CBZ.citySay(p, line(s, p.name), null, 2.8); }, 0); } if (v.k === "buyer") p.drugUser = true; } else E.go(p, x, z, d > 40); }
      else { if (p.group) p.group.rotation.y = Math.atan2(me.pos.x - p.pos.x, me.pos.z - p.pos.z); if (v.k === "buyer" ? v.t > 34 || p.boughtT && CBZ.now - p.boughtT < 9000 : v.t > 70 + (i % 5) * 8 || D > 26) off(); else if (v.k === "guest" && d > 5) { v.ph = "way"; v.at = { x: me.pos.x, z: me.pos.z }; } }
    }
  }
  function crewNear(x, z, r) { let b = null, bd = r || 1e9; for (const q of L() ? L().gangs() : []) { let d = 1e9; for (const t of q.turf || []) d = Math.min(d, hyp((t.cx != null ? t.cx : t.x) - x, (t.cz != null ? t.cz : t.z) - z)); if (q.center) d = Math.min(d, hyp(q.center.x - x, q.center.z - z)); if (d < bd) { bd = d; b = q; } } return b; }

  // ================================================================ LIVE. Whoever watches is one of them, and goes when nothing happens. The phone may go back in the pocket
  const LIVE = { on: false, t: 0, top: 0, hot: 0, says: [], next: 0, wanted: 0, kills: 0, who: new Set(), acc: 0 };
  const WATCH = { drive: ["How fast is he GOING?", "Slow down.", "Whose car is that lol", "You're on the wrong side of the road!!"], wanted: ["They're right BEHIND you!", "He's livestreaming a police chase. I can't.", "LEFT! Go LEFT!", "This is better than anything on TV."], shot: ["Did he just...", "Turn it off, turn it off!!", "I'm calling 911.", "Again!"], calm: ["Say something.", "Where are you?", "What's happening over there?", "Show your face.", "Hi from {t}!", "I'm supposed to be working and I'm watching this."] };
  function goLive() { const p = P(); if (LIVE.on || !p || p.dead) return false; LIVE.who.clear(); Object.assign(LIVE, { on: true, t: 0, top: 0, hot: 0, says: [], next: 2, acc: 0, pol: 0, crew: false, shot: 0, seen: 0, kills: g.cityKills | 0, wanted: g.wanted | 0 }); const n = NP(); if (n && n.live) n.live(true); keep(); return true; }
  function stopLive() { if (!LIVE.on) return null; LIVE.on = false; const n = LIVE.seen; if (LIVE.t > 8 && n) write("I just went live. " + n.toLocaleString("en-US") + (n === 1 ? " person" : " people") + " watched.", { pic: null }); const q = NP(); if (q && q.live) q.live(false); LIVE.who.clear(); keep(); return n; }
  function tendLive(dt) {
    if (!LIVE.on) return; const p = P(); LIVE.t += dt; if (!p || p.dead || g.busted) { stopLive(); return; }
    const v = p.driving && p._vehicle ? Math.abs(p._vehicle.v || 0) : 0, w = g.wanted | 0, k = g.cityKills | 0, R = F.list(), W = LIVE.who, t = place(); if (k > LIVE.kills) { LIVE.hot += 6 * (k - LIVE.kills); LIVE.kills = k; LIVE.shot = LIVE.t; } LIVE.hot = Math.max(0, LIVE.hot + ((w * 0.5 + Math.max(0, v - 12) * 0.09) - LIVE.hot * 0.06) * dt);
    // the ones who follow him are told he is on; the town hears of it, and more the wilder it gets
    const f = fansOf("you"); LIVE.acc += dt * Math.min(80, 8 + f.S.size / 40 + LIVE.hot * 3); let n = Math.min(40, LIVE.acc | 0); LIVE.acc -= n; const A = f.S.size ? LIVE.fan && LIVE.fanN === f.S.size ? LIVE.fan : (LIVE.fanN = f.S.size, LIVE.fan = Array.from(f.S)) : []; while (n-- > 0 && R.length) { const x = A.length && Math.random() < 0.6 ? F.byNum(A[Math.random() * A.length | 0]) : R.at(Math.random() * R.length | 0); if (!x || W.has(x.k) || !F.rowAwake(x)) continue; const fan = f.S.has(x.n); if (Math.random() < (fan ? 0.3 : x.t && x.t === t ? 0.03 : 0.002) * (1 + LIVE.hot * 0.4)) { W.add(x.k); LIVE.seen++; if (!fan && Math.random() < 0.06 + LIVE.hot * 0.01) gain("you", x.k); } }
    const go1 = dt * 0.012 / (1 + LIVE.hot * 0.4); for (const x of W) if (Math.random() < go1) W.delete(x); LIVE.top = Math.max(LIVE.top, W.size);
    if ((LIVE.next -= dt) <= 0 && W.size) { LIVE.next = Math.max(0.9, 6 - Math.log2(1 + W.size) * 0.6) * (0.6 + Math.random()); const c = LIVE.shot && LIVE.t - LIVE.shot < 9 ? WATCH.shot : w >= 2 ? WATCH.wanted : v > 14 ? WATCH.drive : WATCH.calm, L0 = Array.from(W).filter(function (k) { return !isMan(k); }), a = L0[Math.random() * L0.length | 0]; if (a) LIVE.says.push({ a: a, x: line(c, "l" + a).replace("{t}", by(a).town || "here"), t: CLOCK }); if (LIVE.says.length > 7) LIVE.says.shift(); CHANGED++; }
    if (w > 0 && W.size && (LIVE.pol = (LIVE.pol || 0) - dt) <= 0) { LIVE.pol = 6; if (LIVE.t > 14) g.cityLastKnown = { x: p.pos.x, z: p.pos.z, t: CBZ.now }; }
    if (LIVE.t > 25 && !LIVE.crew && W.size) { LIVE.crew = true; const c = crewNear(p.pos.x, p.pos.z, 1200); if (c && !c.playerFriendly && (c.provoke || 0) > 0.3 && CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.id, 0.4); } if (LIVE.t > 420) stopLive();
  }

  // ================================================================ OTHER PEOPLE'S
  /* who: "you" or a friend (net/netphone.js, on the host) */
  function likeBy(p, who, on) { const had = p.lk.has(who); if (on == null) on = !had; if (on === had) return on; if (on) { p.lk.add(who); if (isMan(p.a) && p.a !== who) note(p.a, who, "likes it", p.id); else if (/^(?:r|p):/.test(p.a)) { if (who === "you") F.shift(p.a, 0.02); if (Math.random() < 0.22 && !p["fb" + who]) { p["fb" + who] = 1; later(8 + 20 * Math.random(), function () { if (F.awake(p.a)) gain(who, p.a); }); } } } else p.lk.del(who); if (NP()) NP().dirty(p); keep(); return on; }
  function like(id) { const p = post(id); if (!p) return false; if (!mine() && NP()) { const on = !p.lk.has("you"); if (on) p.lk.add("you"); else p.lk.del("you"); NP().op({ k: "like", i: id, on: on ? 1 : 0 }); CHANGED++; return on; } return likeBy(p, "you"); }
  function repost(id) { const p = post(id); if (!p) return false; const on = !p.rp.has("you"); if (!mine() && NP()) { if (on) p.rp.add("you"); else p.rp.del("you"); NP().op({ k: "rep", i: id, on: on ? 1 : 0 }); CHANGED++; return on; } if (on) repostBy(p, "you"); else p.rp.del("you"); if (NP()) NP().dirty(p); keep(); return on; }
  function followBy(a, who, on) { const c = fansOf(a), n = NP(); if (n && /^u:/.test(a) && c.has(who) !== !!on) n.fan(a, who, on); if (on) { if (c.has(who)) return; c.add(who); if (isMan(a)) note(a, who, "follows you", null); if (/^(?:r|p):/.test(a)) { const k = who === "you" ? F.feels(a) : 0; if (Math.random() < (k < -0.2 ? 0.05 : 0.5 + k * 0.4)) later(9 + 12 * Math.random(), function () { if (c.has(who) && F.alive(a) && F.awake(a)) gain(who, a); }); } } else c.del(who); keep(); }
  function follow(a) { const b = B(), on = !b.fo[a]; if (on) { delete b.bl[a]; b.fo[a] = 1; } else delete b.fo[a]; if (!mine() && NP()) NP().op({ k: "fo", a: a, on: on ? 1 : 0 }); else followBy(a, "you", on); keep(); return on; }
  function block(a) { const b = B(); if (b.bl[a]) { delete b.bl[a]; keep(); return false; } b.bl[a] = 1; delete b.fo[a]; if (mine()) { lose("you", a); followBy(a, "you", false); } keep(); return true; }
  // out of the world, unless somebody was faster
  function removeBy(p, who) { if (!p || p.a !== who) return false; const b = B(), i = b.posts.indexOf(p), n = p.lk.size + p.rp.size; if (i < 0) return false; b.posts.splice(i, 1); b.at.delete(p.id); const up = p.re && b.at.get(p.re); if (up) up.nr = Math.max(0, up.nr - 1); for (let k = LATER.length - 1; k >= 0; k--) if (LATER[k].tag === p.id) LATER.splice(k, 1); const k0 = p.lk.list(30).find(function (k) { return /^r:/.test(k); }); if (k0 && !p.re && (n > 60 || CLOCK - p.t > 60 && n > 14)) later(14, function () { if (add(k0, "He deleted it, but I got a screenshot: \"" + p.x + "\"", { at: p.at })) note(who, k0, "kept what you deleted", null); }); if (NP()) NP().gone(p.id); keep(); return true; }
  function remove(id) { const p = post(id); if (!p || p.a !== "you") return false; if (!mine() && NP()) { NP().op({ k: "del", i: id }); return true; } return removeBy(p, "you"); }

  const UN = { feed: 0, notes: 0 };
  // `to`: you, or a friend on whose telephone it belongs
  function note(to, a, what, pid, x, k) { if (to !== "you") { const n = NP(); if (n && /^u:/.test(to)) n.note(to, a, what, pid, x); return; } const L0 = B().notes; for (let i = L0.length - 1; i >= 0 && i > L0.length - 7; i--) { const q = L0[i]; if (q.what === what && q.pid === pid && what !== "answered you" && CLOCK - q.t < 240) { if (q.a !== a) { q.n += 1 + (k | 0); q.a = a; } q.t = CLOCK; if (!q.u) { q.u = 1; UN.notes++; } L0.splice(i, 1); L0.push(q); CHANGED++; return; } } L0.push({ a: a, what: what, pid: pid || null, x: x || "", t: CLOCK, n: k | 0, u: 1 }); if (L0.length > 40) L0.shift(); UN.notes++; if (what === "answered you" && isMan(a) && CBZ.phoneBuzz) CBZ.phoneBuzz(); CHANGED++; }
  // one of them writes to you alone: it is a message like any other (city/messages.js)
  function dm(a, x, choices) { if (B().bl[a]) return; if (CBZ.messages) CBZ.messages.in({ id: a, name: by(a).name, text: x, choices: choices }); else if (CBZ.cityPhoneNotify) CBZ.cityPhoneNotify({ app: "messages", from: by(a).name, text: x }); }
  function later(s, f, tag) { LATER.push({ at: CLOCK + s, f: f, tag: tag || null }); }

  // ================================================================ WHAT THE SCREEN READS, AND THE CLOCK
  function when(p) { const m = Math.max(0, (CLOCK - p.t) / SECS() * 60); return m < 2 ? "now" : m < 60 ? Math.round(m) + "m" : m < 1440 ? Math.round(m / 60) + "h" : "Day " + (p.d + 1); }
  // (the real world has a country's worth of readers: by the size of who writes, president/phone.js)
  const far = function (p) { const A = by(p.a); return A.f != null && !F.pop() ? Math.floor(A.f * (0.004 + 0.012 * h01("pull" + p.n)) * (1 - Math.exp(-(CLOCK - p.t) / 90))) : 0; };
  function view(p) { const z = far(p), up = p.re && post(p.re); return { id: p.id, a: by(p.a), x: p.x, when: when(p), likes: p.lk.size + z, like: p.lk.has("you"), reps: p.rp.size + Math.floor(z * 0.14), rep: p.rp.has("you"), views: p.vw + z * 14, answers: p.nr, pic: p.pic, re: p.re, to: up ? by(up.a) : null, mine: p.a === "you", kind: p.kind }; }
  function feed(tab) {
    const b = B(), t = place(), o = [], via = {}; for (let i = b.posts.length - 1; i >= 0; i--) { const p = b.posts[i]; if (b.bl[p.a]) continue; if (tab === "following") { let r = null; if (!(b.fo[p.a] || p.a === "you")) { for (const k in b.fo) if (p.rp.has(k)) { r = k; break; } if (!r) continue; via[p.id] = r; } if (p.re && !b.fo[p.a]) continue; o.push(p); } else if (!p.re) o.push(p); }
    if (tab !== "following") { const s = new Map(); for (const p of o) s.set(p, p.t + (p.a === "you" ? 90 : 0) + (isMan(p.a) ? 120 : 0) + (b.fo[p.a] ? 150 : 0) + (t && p.town === t ? 60 : 0) + Math.min(240, Math.log2(1 + p.lk.size + 2 * p.rp.size) * 26)); o.sort(function (x, y) { return s.get(y) - s.get(x); }); }
    return o.slice(0, 40).map(function (p) { const v = view(p); if (via[p.id]) v.via = by(via[p.id]); return v; });
  }
  // the post, what it answers, and what is under it: whom you know first, then what most like
  function thread(id) { const p = post(id); if (!p) return null; const b = B(), v = view(p), up = []; let q = p; while (q.re && (q = b.at.get(q.re)) && up.length < 6) up.unshift(view(q)); v.up = up; v.under = b.posts.filter(function (z) { return z.re === id && !b.bl[z.a]; }).sort(function (x, y) { return (isMan(y.a) - isMan(x.a)) * 1e6 + (y.lk.size - x.lk.size) * 8 + (x.t - y.t) * 0.02; }).slice(0, 40).map(function (z) { const w = view(z), n = b.posts.find(function (k) { return k.re === z.id && (k.a === p.a || k.a === "you"); }); if (n) w.next = view(n); return w; }); return v; }
  function account(id) { const a = by(id), b = B(), me = id === "you"; return { a: a, bio: a.bio || "", town: a.town || "", followers: count(id), following: following(id).length, follows: !!b.fo[id], back: !me && fansOf("you").has(id), blocked: !!b.bl[id], alive: F.alive(id), posts: b.posts.filter(function (p) { return p.a === id; }).slice().reverse().map(view) }; }
  // the names behind a number
  function people(what, id) { let L0 = []; const hs = OWN && NP() && (what === "likes" || what === "reposts" || isMan(id) && id !== "you") ? NP().who(what, id) || [] : null; if (hs) L0 = hs; else if (what === "likes" || what === "reposts") { const p = post(id); if (p) L0 = (what === "likes" ? p.lk : p.rp).list(80); } else if (what === "fans") { const c = B().fans.get(id); L0 = (c ? c.list(80) : []).concat(isMan(id) ? [] : F.fans(id, 80)).slice(0, 80); } else if (what === "following") L0 = following(id).slice(0, 80); const b = B(); return L0.map(function (k) { return { a: by(k), follows: !!b.fo[k], back: fansOf("you").has(k) }; }); }
  const find = function (t) { const b = B(); return F.find(t, place(), 24).concat(friends().filter(function (k) { return by(k).name.toLowerCase().indexOf(String(t).toLowerCase()) >= 0; })).map(function (k) { return { a: by(k), follows: !!b.fo[k], back: fansOf("you").has(k) }; }); }, friends = function () { const N = CBZ.net, T = CBZ.netNation; return N && N.active && T ? Array.from(N.players.keys()).filter(function (k) { const q = N.players.get(k); return q && !q.bot; }).map(function (k) { return "u:" + T.tag(k); }) : []; };
  const last = function (a) { const L0 = B().posts; for (let i = L0.length - 1; i >= 0; i--) if (L0[i].a === a && !L0[i].re) return L0[i].x; return null; };

  let acc = 0, Told = null, sv = 0;
  function tick(dt) {
    dt = Math.min(0.25, Math.max(0, dt || 0)); CLOCK += dt; acc += dt; if (acc < 0.25) return; const d = acc; acc = 0; if (Told) Told.hook(); if (g.mode !== "city" || g.state !== "playing") return; B(); if (Told) safe(Told.tick, 0);
    for (let i = 0; i < LATER.length; i++) if (CLOCK >= LATER[i].at) { const f = LATER[i].f; LATER.splice(i--, 1); safe(f, 0); }
    if (mine()) { crowd(d); lives(d); F.index(0.4); if (VIS.length) tendVisitors(d); } tendLive(d); if (dirtyAt && (sv += d) > 5) { sv = 0; save(); }
  }
  if (CBZ.onAlways) CBZ.onAlways(50.5, tick);
  // (whoever saves the world has the book as it is this second)
  function wrap() { const w0 = CBZ.cityWorldCommit; if (typeof w0 !== "function" || w0._holler) return; const w = function () { if (BOOK && W0 === g.cityWorld && dirtyAt) safe(save, 0); return w0.apply(this, arguments); }; for (const k in w0) w[k] = w0[k]; w._holler = true; CBZ.cityWorldCommit = w; } wrap();

  CBZ.holler = {
    feed: feed, thread: thread, account: account, people: people, find: find, friends: friends, by: by, face: F.face, you: function () { return { a: by("you"), followers: count("you"), following: Object.keys(B().fo).length, ruler: ruler() }; },
    write: write, preview: preview, promote: promote, picture: function (cv) { PIC = cv || null; CHANGED++; }, pic: function () { return PIC; }, like: like, repost: repost, follow: follow, block: block, remove: remove, last: last,
    live: function () { return { on: LIVE.on, t: LIVE.t, v: LIVE.who.size, says: LIVE.says.map(function (q) { return { a: by(q.a), x: q.x }; }) }; }, goLive: goLive, stopLive: stopLive, liveSaid: function (a, x) { if (!LIVE.on || !x) return; if (!LIVE.who.has(a)) { LIVE.who.add(a); LIVE.seen++; } LIVE.says.push({ a: a, x: x, t: CLOCK }); if (LIVE.says.length > 7) LIVE.says.shift(); CHANGED++; },
    notices: function () { return B().notes.slice().reverse().map(function (n) { return { a: n.a ? by(n.a) : null, what: n.what, pid: n.pid, x: n.x, n: n.n, when: when(Object.assign({ d: day() }, n)) }; }); },
    unread: function () { return { feed: UN.feed, notes: UN.notes, total: UN.notes }; }, seen: function (k) { if (k in UN) UN[k] = 0; if (k === "notes") for (const n of B().notes) n.u = 0; }, add: add, dm: dm, kind: function (id, def) { KIND[id] = def; }, changed: function () { return CHANGED; },
    audit: function () { const b = B(); return { posts: b.posts.length, followers: count("you"), later: LATER.length, push: PUSH.length, visitors: VIS.map(function (v) { return v.k + ":" + v.ph; }), live: LIVE.on, notes: b.notes.length, reads: b.posts.reduce(function (s, p) { return s + p.vw; }, 0), likes: b.posts.reduce(function (s, p) { return s + p.lk.size; }, 0) }; },
    deed: function (k, at, o) { return Told ? Told.deed(k, at, o) : null; }, suspect: function (at) { return Told ? Told.suspect(at) : null; }, _tick: tick, _order: order, _want: function (x) { const t = TK() ? TK().norm(x) : " " + String(x).toLowerCase() + " ", w = /\?$/.test(x) && !/\b(?:will|would|can|could|shall|let)\b/.test(t) ? null : WANT.find(function (q) { return q[1].test(t); }); return w ? w[2] : null; },
    // for holler_told.js and net/netphone.js
    _: { B: B, visit: visit, visiting: function () { return !!OWN; }, pack: pack, unpack: unpack, post: post, put: put, row: row, means: means, Crowd: Crowd, later: later, note: note, count: count, fansOf: fansOf, gain: gain, lose: lose, comes: comes, own: own, likeBy: likeBy, repostBy: repostBy, followBy: followBy, removeBy: removeBy, crewNear: crewNear, fit: fit, isMan: isMan, clock: function () { return CLOCK; }, told: function (t) { Told = t; }, bump: function () { CHANGED++; }, keep: keep, save: save, day: day, hour: hour, secs: SECS, clean: clean, UN: UN },
  };
})();
