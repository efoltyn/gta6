/* ============================================================
   city/running.js: RUNNING FOR OFFICE, in the street.

   You run by saying so. "I'm running for president", posted on Holler, is the whole of it: from anywhere, for nothing, and
   you are on the ballot that minute (announce(), which city/holler.js asks about every post). "I'm dropping out" ends it.
   Money buys one thing, ads, and as much of them as you care to pay for (advertise()).

     THE BOARD    posts, a little roof, papers behind them. One stands before every town hall, one at the Capitol and one at
                  the White House gate. A sheet for each office: who sits there, who is after it, the hour of the count.
                  It is read, and nothing is signed on it
     THE PEOPLE   anybody can be asked for his vote, and answers for reasons of his own (city/candidacy.js verdict)
     THE FACE     any billboard takes your picture for the time you are running (city/adboard.js); so does the other one's
     THE STEPS    a lectern before the hall and whoever comes to hear you (city/mob.js). Shots end it, as they would
     NORA QUILL   rings once, when your name is up. She finds the money, the crowd and the boards, and the dirt

   Two kinds of count, one campaign: a town of Frontier's puts up hands in the street (src/frontier/chair.js), every other
   seat is a ballot (city/elections.js). Both are pushed through boost(), in the same points.

     CBZ.running     { now() -> the race he is in, or null; announce(text, go), run(id), quit(), boost(n, line, key),
                       advertise(dollars), adPoints(dollars), on(ped), askVote(ped), face(), ad(), done(rec, won, why), boards }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !window.THREE) return;
  const THREE = window.THREE, g = CBZ.game, PI = Math.PI, abs = Math.abs, hyp = Math.hypot, round = Math.round, min = Math.min, max = Math.max;
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } }, H = (a, b, c) => CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5;
  const P = () => CBZ.player, F = () => CBZ.frontier && CBZ.frontier.chair ? CBZ.frontier : null, money = n => "$" + round(n).toLocaleString("en-US");
  const rec = id => CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null, city = () => g.mode === "city";
  const mine = r => !!(r && r.office && r.office.holder === ((CBZ.officials && CBZ.officials.PLAYER_SID) || "player"));
  const title = r => safe(() => CBZ.officials.titleFor(r), "Mayor"), nameOf = sid => safe(() => CBZ.officials.identityOf(sid).name, "") || "";
  /* HIS NAME. Every list, headline and ballot asked CBZ.cityPlayerName() and there was no such thing: he was "You" on his own
     poster. In a room he has one already; alone he writes it, the first time he runs for anything (askName). */
  const KEY = "CBZ_NET_NAME", ls = v => { try { if (v != null) localStorage.setItem(KEY, v); return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const named = () => String(g.playerName || CBZ.net && CBZ.net.active && CBZ.net.name || ls() || "").trim();
  CBZ.cityPlayerName = () => named() || null;
  const me = () => named() || "You";
  function askName() {
    if (named() || typeof window.prompt !== "function" || CBZ.net && CBZ.net.active) return true;
    const free = () => { if (CBZ.keys) for (const k in CBZ.keys) CBZ.keys[k] = false; }; if (document.exitPointerLock) safe(() => document.exitPointerLock()); free();
    let n = null; try { n = window.prompt("What's your name? It goes on the ballot.", ""); } catch (e) { return true; } free(); if (n == null) return false;
    n = n.replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 24); if (n) { g.playerName = n; ls(n); } return true;
  }
  const note = (t, s) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s || 2.6); };
  const townOf = r => { const f = F(); if (!f || !r || r.kind !== "city") return -1; for (let i = 0; i < f.places.length; i++) if (f.townId(i) === r.id) return i; return -1; };
  const WORD = { city: "mayor", state: "governor", federal: "governor", senate: "Senate", country: "president" };
  const HEAD = r => r.kind === "senate" ? "SENATOR FOR " + r.name : r.kind === "country" ? title(r) : title(r) + " OF " + r.name;

  // ============================================================ which race he is in, whatever kind it is
  function now() {
    const f = F(), t = f && f.chair.race();
    if (t && !t.mine) return { kind: "town", i: t.i, id: f.townId(t.i), rec: rec(f.townId(t.i)), pct: t.pct, when: t.when, hours: t.hours, rival: t.rival, rivalName: t.rival ? t.rival.name : "", spot: t.spot, counting: t.counting };
    const E = CBZ.elections, r = E && E.playerRace && E.playerRace(); if (!r || !r.rec) return null;
    const poll = E.pollOf(r.id) || [], my = poll.find(c => c.player), o = poll.filter(c => !c.player).sort((a, b) => b.pct - a.pct)[0];
    const secs = max(0, ((r.race.electionDay - (CBZ.worldDay ? CBZ.worldDay() : 0)) - (CBZ.paceTime ? CBZ.paceTime() % 1 : 0)) * 150);
    return { kind: "ballot", id: r.id, rec: r.rec, pct: my ? my.pct : 50, when: CBZ.clock && CBZ.clock.textIn ? cap(CBZ.clock.textIn(secs)) : "", hours: secs / (CBZ.hourSeconds ? CBZ.hourSeconds() : 120), rival: null, rivalSid: o && o.sid, rivalName: o ? o.name : "", sitting: mine(r.rec), spot: hallOf(r.id) };
  }
  const cap = s => String(s || "").replace(/^./, c => c.toUpperCase());
  const hallOf = id => { const b = BOARDS.find(q => q.ids.includes(id)); return b ? { x: b.x + b.nx * 6, z: b.z + b.nz * 6, face: Math.atan2(b.nx, b.nz) } : null; };

  // ============================================================ the camp: what he has done in this race, thrown away with it
  let C = null, CLOCK = 0;
  const KEPT = ["asks", "posters", "rallies", "spent", "attack", "dirt", "stand"];
  const camp = () => {
    const r = now(); if (!r) return null; if (C && C.id === r.id) return C; C = { id: r.id, asks: 0, posters: 0, rallies: 0, spent: 0, attack: 0, dirt: 0, stand: 0, boards: [], theirs: [], t: CLOCK };
    // (taken up again after Continue: what he had done and paid for, and his face back on as many boards)
    if (OLD && OLD.id === r.id) { for (const k of KEPT) C[k] = OLD[k] || 0; C.up = OLD.up || 0; } OLD = null; return C;
  };
  let OLD = null; const kept = CBZ.cityKeep ? CBZ.cityKeep("bid", () => C ? KEPT.reduce((o, k) => (o[k] = C[k], o), { id: C.id, up: C.boards.length || C.up || 0 }) : OLD) : () => undefined;
  // so many points of a hundred in the count, whoever counts
  function boost(n, line, key) {
    const r = now(); if (!r || !n) return false;
    if (r.kind === "town") F().favor(r.i, round(n * 1.6), line || "", "run:" + (key || line)); else CBZ.cityRun.momentumGain(n);
    dirty(); return true;
  }
  function canRun(id) {
    const r = rec(id); if (!r || !r.office) return { ok: false, why: "That office doesn't exist." };
    if (mine(r)) return { ok: false, why: "You already have that job." };
    const o = now(); if (o && !o.sitting) return { ok: false, why: o.id === id ? "You're already on the ballot." : "You're already running for " + WORD[o.rec.kind] + ". Drop out of that first." };
    return { ok: true };
  }
  function run(id) {
    const c = canRun(id); if (!c.ok) return c;
    const r = rec(id), i = townOf(r), out = i >= 0 ? F().chair.run(i) : CBZ.cityRun.file(id);
    if (!out.ok) return out;
    C = null; const q = camp(); if (q) { q.t = CLOCK; q.call = CLOCK + 7; }
    pen(); dirty(); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); say(r);
    return { ok: true };
  }
  /* HE SAYS SO. What a post means for an election: null (nothing), or { say: what it will do } and, with `go`, { ok, why }.
     Which seat: the office he names, of the place he names, or else of the place he is in. */
  const RUN = /(?:^ running for|\b(?:(?:i am|i'?m|i will|i'?ll|i) (?:\w+ )?(?:be )?(?:going to |gonna )?(?:running|run)(?: \w+)? (?:for|as)|(?:elect|vote)(?: for)? me(?: for| as| to be)?|my campaign for|me for|i want to be|i'?m your next|make me)) (?:\w+ ){0,3}?(president|presidency|white house|mayor|governor|senate|senator)\b/;
  const OUT = /\b(?:i am|i'?m) (?:dropping out|not (?:going to run|gonna run|running)|no longer running|out of the (?:race|election)|pulling out|withdrawing|ending my campaign)|\bi (?:quit|drop out|withdraw|give up) (?:\w+ ){0,3}(?:race|campaign|election)\b|\bi (?:drop out|withdraw) *$/;
  const KIND = { president: "country", presidency: "country", "white house": "country", mayor: "city", governor: "state", senate: "senate", senator: "senate" };
  function seat(t, kind) {
    const PO = CBZ.polity, L = PO.list(kind).filter(r => r.office), named = L.find(r => t.indexOf(" " + String(r.name).toLowerCase() + " ") >= 0); if (named) return named;
    if (kind === "country") return rec("republic"); const p = P() && P().pos; if (!p) return null; let at = PO.of(p.x, p.z), d = 1e9; if (at && at.kind !== "city") at = null;
    if (!at) for (const r of PO.list("city")) { const q = r.rect; if (!q) continue; const e = hyp(max(0, abs(q.cx - p.x) - q.hx), max(0, abs(q.cz - p.z) - q.hz)); if (e < d) { d = e; at = r; } }
    if (!at || kind === "city") return at; const s = PO.stateOf(at.id); return s && (kind === "senate" ? rec("senate:" + s.id) : s);
  }
  const forWhat = r => r.kind === "senate" ? "the Senate" : WORD[r.kind] + (r.kind === "country" ? "" : " of " + r.name);
  function announce(text, go) {
    const t = " " + String(text || "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9'?]+/g, " ").trim() + " "; if (!city() || t.indexOf("?") >= 0 || !CBZ.polity) return null; const n = now();
    if (OUT.test(t)) { if (!n || n.sitting) return null; if (!go) return { say: "You drop out of the race for " + forWhat(n.rec) }; const was = n.id; quit(); return now() && now().id === was ? { ok: false, why: "You can't drop out right now." } : { ok: true }; }
    const m = /\b(?:not|never|don't|won't)\b/.test(t) ? null : RUN.exec(t); if (!m) return null; const r = seat(t, KIND[m[1]]); if (!r || mine(r) || n && n.id === r.id) return null;
    const c = canRun(r.id); if (!go) return { say: c.ok ? "You run for " + forWhat(r) : c.why }; if (!c.ok) return c;
    return askName() ? run(r.id) : { ok: false, why: "" };
  }
  // the news has it before he is home, and the man whose chair it is has read it
  function say(r) {
    const n = now(); if (!n) return;
    const line = me() + " is running for " + (r.kind === "senate" ? "the Senate" : WORD[r.kind] + (r.kind === "country" ? "" : " of " + r.name)) + ". " + (n.kind === "town" ? "Show of hands: " + n.when + "." : "Ballots are counted " + n.when.replace(/^./, c => c.toLowerCase()) + ".");
    if (n.kind === "town" && CBZ.cityFeed) CBZ.cityFeed(line, "#8fc1ff");
    const m = n.rival; if (m && m.pos && P() && hyp(m.pos.x - P().pos.x, m.pos.z - P().pos.z) < 16 && CBZ.citySay) setTimeout(() => { if (!m.dead) { m._faceT = 3; CBZ.citySay(m, "My chair? " + (n.pct > 45 ? "Yeah, people have been talking about you." : "Who are you?") + " " + n.when + ", then.", "#dfe7ff", 4); } }, 1400);
  }
  function quit() {
    const r = now(); if (!r) return false;
    if (r.kind === "town") { if (!F().chair.quit(r.i)) return false; } else { const o = CBZ.cityRun.withdraw(); if (o && o.ok === false) { note(o.why); return false; } }
    end(); pen(); dirty(); return true;
  }

  // ============================================================ one person's vote
  const inTown = (i, p) => { const f = F(), q = f.places[i]; return hyp(p.pos.x - q[1], p.pos.z - q[2]) < 210; };
  function on(p) { const r = now(); if (!r || !p || !p.pos) return false; return r.kind === "town" ? inTown(r.i, p) : !r.sitting; }
  function askVote(p) {
    const r = now(), q = camp(); if (!r || !q) return;
    if (r.kind !== "town") { const o = CBZ.cityRun.sign(p); if (o && o.ok) q.asks++; dirty(); return; }
    // a townsman: what he has heard, what he is like, how he is today
    CBZ.cityRun.markAsked(p, 1); if (CBZ.cityMeet) safe(() => CBZ.cityMeet(p));
    const f = F(), rg = f.chair.regard(r.i), L = f.chair.reasons(r.i), h = H((p.pos.x * 7 | 0) + q.asks, String(p.name || "").length * 13, 0x70e), mood = max(-1, min(1, +p.mood || 0));
    const yes = 0.42 + rg / 130 + mood * 0.15 + (h - 0.5) * 0.5 > 0.4, why = L.filter(a => (yes ? a[0] > 0 : a[0] < 0) && a[1]).sort((a, b) => abs(b[0]) - abs(a[0]))[0];
    const T = yes ? ["Honestly, thanks for asking. Nobody ever does.", "Okay, fine. You've got my vote.", "You've got my vote.", "I'll be there, and I'm bringing my sister."] : ["Maybe. I'll see who else is going.", "I don't know you.", "Not today.", "My cousin works for the mayor. Sorry."];
    if (CBZ.citySay) CBZ.citySay(p, why && h > 0.3 ? why[1] + (yes ? " You've got my vote." : " No.") : T[(h * 4) | 0], "#dfe7ff", 3);
    if (!yes) return;
    q.asks++; if (q.asks <= 12) f.favor(r.i, min(20, round(q.asks * 1.7)), q.asks >= 4 ? "He came up and asked me for my vote himself." : "", "run:asked"); dirty();
  }

  // ============================================================ his face, and what it is printed on
  let FACE = null, faceAt = -99; const WAITS = new Map();      // (the booth takes its time: whoever is not back yet is asked for again, and the paper is printed once more)
  function face() {
    if (FACE && CLOCK - faceAt < 240) return FACE;
    const ch = CBZ.playerChar; if (!ch || !CBZ.cityMugshotSoon) return FACE;
    const c = safe(() => CBZ.cityMugshotSoon({ rig: ch }, { w: 256, h: 304, frame: "bust", clear: true }), false); if (c) { FACE = c; faceAt = CLOCK; WAITS.delete("me"); dirty(); } else if (c === null) WAITS.set("me", face); return c || FACE;
  }
  const PIC = new Map();
  function faceOf(sid, ped) {
    const key = ped && ped.pos ? "p" + (ped.name || "") : sid; if (!key) return null; if (PIC.has(key)) return PIC.get(key);
    const live = ped && ped.char ? ped : sid && CBZ.cityLedgerLive ? safe(() => CBZ.cityLedgerLive(sid), null) : null;
    let sp = live && live.char ? { ped: live } : null;
    if (!sp) { const id = safe(() => CBZ.officials.identityOf(sid), null) || {}, n = String(id.name || sid), h = k => H(n.length * 7 + n.charCodeAt(0), n.charCodeAt(n.length - 1), k); sp = { skin: [0xf0c8a8, 0xd9a47c, 0xb07a52, 0x7c5136, 0xe6b796][(h(1) * 5) | 0], hair: [0x2a1d14, 0x5a3a22, 0x8c8c8c, 0xb89a5e, 0x15110f][(h(2) * 5) | 0], build: id.gender === "f" ? "f" : "m", outfit: safe(() => CBZ.cityOutfitFor({ archetype: "exec", gender: id.gender || "m", seed: n.length * 31 + n.charCodeAt(0) }), undefined) }; }
    const c = safe(() => CBZ.cityMugshotSoon(sp, { w: 256, h: 304, frame: "bust", clear: true }), false); if (c) { PIC.set(key, c); if (WAITS.delete(key)) dirty(); } else if (c === null) WAITS.set(key, () => faceOf(sid, ped)); else WAITS.delete(key); return c || null;
  }
  const FONT = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const fit = (x, t, w, px, wt) => { do { x.font = (wt || 900) + " " + px + "px " + FONT; px -= 2; } while (px > 10 && x.measureText(t).width > w); return px + 2; };
  // a poster: the face, the name, the office. One hand draws his and his rival's; the colours are not the same
  function poster(who, office, pic, ink, seed) {
    const last = String(who).trim().split(/\s+/).pop().toUpperCase();
    return [last, office, 0x16294a, 0xffffff, { kind: "campaign", key: "run|" + who + "|" + office + "|" + ink + (pic ? "|f" + seed : ""), paint: (x, W, h, portrait) => {
      const G = x.createLinearGradient(0, 0, 0, h); G.addColorStop(0, ink[0]); G.addColorStop(1, ink[1]); x.fillStyle = G; x.fillRect(0, 0, W, h);
      const pw = portrait ? W * 0.86 : min(W * 0.4, h * 0.92), ph = pw * 304 / 256, px = portrait ? (W - pw) / 2 : W * 0.03, py = portrait ? h * 0.04 : h - ph + h * 0.02;
      x.fillStyle = ink[2]; if (portrait) x.fillRect(0, py + ph - 2, W, h * 0.02); else { x.beginPath(); x.moveTo(pw * 0.94 + px, 0); x.lineTo(pw * 0.94 + px + h * 0.05, 0); x.lineTo(pw * 0.8 + px + h * 0.05, h); x.lineTo(pw * 0.8 + px, h); x.fill(); }
      if (pic) x.drawImage(pic, pic.width * 0.13, pic.height * 0.05, pic.width * 0.74, pic.height * 0.74, px, py, pw, ph);      // (the head large: it is read from a car)
      x.textAlign = "center"; x.textBaseline = "middle"; const tw = portrait ? W * 0.9 : W - pw - px * 2 - h * 0.12, cx = portrait ? W / 2 : pw + px + h * 0.05 + tw / 2, t = portrait ? py + ph + h * 0.1 : h * 0.42;
      const n = fit(x, last, tw, portrait ? h * 0.15 : h * 0.46); x.fillStyle = "#ffffff"; x.fillText(last, cx, t); x.fillStyle = ink[2]; x.fillRect(cx - tw * 0.32, t + n * 0.52, tw * 0.64, max(3, h * 0.014));
      fit(x, "FOR " + office, tw, n * 0.5, 700); x.fillStyle = "#f3ead0"; x.fillText("FOR " + office, cx, t + n * 0.52 + n * 0.42);
    } }];
  }
  const INK = ["#1d3a6b", "#0d1c38", "#e2b23c"], RED = ["#7a1f22", "#3a0c0e", "#f0e4c8"];
  function ad() { const r = now(); if (!r) return null; return poster(me(), WORD[r.rec.kind].toUpperCase(), face(), INK, round(faceAt)); }
  function put(b, q, his) {
    const r = now(); if (!r || !b || b.lease || b.campaign) return false;
    const a = his ? poster(r.rivalName || "The Mayor", WORD[r.rec.kind].toUpperCase(), faceOf(r.rivalSid, r.rival), RED, 1) : ad();
    if (!a || !CBZ.cityAdPut(b, a)) return false; b.campaign = his ? "rival" : "me"; (his ? q.theirs : q.boards).push(b); return true;
  }
  const near = (n, x, z, reach) => (CBZ.cityAdBoards || []).filter(b => !b.lease && !b.campaign && b.kind !== "shelter" && hyp(b.x - x, b.z - z) < reach).sort((a, b) => hyp(a.x - x, a.z - z) - hyp(b.x - x, b.z - z)).slice(0, n);
  /* ADS: any sum, as often as he likes. Every dollar counts and the next one a little less; a whole country costs more to reach than
     a town. They are up where people see them: billboards near the count, and his last post in front of strangers. */
  const SCALE = { city: 1500, state: 4000, federal: 4000, senate: 4000, country: 20000 }, scale = r => (SCALE[r.kind] || 4000) * (F() ? 1 : 2);
  const adPoints = n => { const r = now(), q = camp(); return r && q && n > 0 ? 6 * Math.log2((scale(r.rec) + q.spent + n) / (scale(r.rec) + q.spent)) : 0; };
  function advertise(n) {
    n = round(+n || 0); const r = now(), q = camp(); if (!r || !q) return { ok: false, why: "You're not running for anything." }; if (n < 1) return { ok: false, why: "How much?" };
    if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return { ok: false, why: "You don't have " + money(n) + "." };
    const pts = adPoints(n); q.spent += n; const s = r.spot || P().pos, want = min(12, round(2 * Math.log2(1 + q.spent / scale(r.rec)) + 0.5)) - q.boards.length, up = want > 0 ? near(want, s.x, s.z, r.kind === "town" ? 1400 : 5000).filter(b => put(b, q)).length : 0; q.posters += up;
    if (r.kind === "town") F().favor(r.i, round(6 * Math.log2(1 + q.spent / scale(r.rec)) * 1.6), "I see his ads everywhere.", "run:ads"); else CBZ.cityRun.momentumGain(pts);
    if (CBZ.holler && CBZ.holler.promote) safe(() => CBZ.holler.promote(round(40 * pts))); dirty(); return { ok: true, pts, up, pct: (now() || r).pct };
  }
  function end() { if (!C) return; for (const b of C.boards.concat(C.theirs)) if (b.campaign) { b.campaign = null; if (!b.lease) safe(() => CBZ.cityAdTakeDown(b)); } if (CBZ.cityAdCampaignOver) CBZ.cityAdCampaignOver(); stopRally(true); C = null; dirty(); }

  // ============================================================ the steps: a lectern, a crowd, and he has to say it himself
  let R = null, LMAT = null;
  function lectern() {
    if (!CBZ.PROP_MODELS || !CBZ.propModel) return null;
    if (!CBZ.PROP_MODELS.runlectern) CBZ.PROP_MODELS.runlectern = b => { b.box(0.62, 0.06, 0.46, 0x4a2f1c, 0, 0.03, 0); b.box(0.5, 0.98, 0.3, 0x5b3a22, 0, 0.55, 0.02); b.box(0.42, 0.7, 0.02, 0x6c4729, 0, 0.58, 0.18); b.box(0.64, 0.05, 0.42, 0x4a2f1c, 0, 1.08, 0); b.box(0.64, 0.03, 0.03, 0x3a2414, 0, 1.12, -0.2); b.bar([0, 1.1, 0.12], [0, 1.36, 0.02], 0.012, 0.012, 0x15171a); b.box(0.035, 0.05, 0.05, 0x101214, 0, 1.38, 0); };
    const G = CBZ.propModel("runlectern"); return G ? new THREE.Mesh(G, CBZ.propMaterial()) : null;
  }
  // before the hall, where a crowd has room: least road under it, least of anything in its way, and no post at his elbow
  function ground(s) {
    const L = (CBZ.colliders || []).filter(q => q && q.minX != null && !((q.y0 || 0) > 2) && q.maxX > s.x - 34 && q.minX < s.x + 34 && q.maxZ > s.z - 34 && q.minZ < s.z + 34);
    const hit = (x, z, r) => { let n = 0; for (const q of L) if (q.maxX > x - r && q.minX < x + r && q.maxZ > z - r && q.minZ < z + r) n++; return n; };
    const road = (x, z) => CBZ.roadSegmentAt && safe(() => CBZ.roadSegmentAt(x, z, 0), null) ? 1 : 0; let best = null;
    for (let k = 0; k < 4; k++) for (const o of [3.5, 6, 9]) for (const side of [0, 3, -3, 6, -6]) {
      const yaw = (s.face || 0) + k * PI / 2, fx = Math.round(Math.sin(yaw)), fz = Math.round(Math.cos(yaw)), x = s.x + fx * o + fz * side, z = s.z + fz * o - fx * side;
      let c = (k ? 2 : 0) + abs(side) * 0.15 + o * 0.1 + hit(x, z, 0.9) * 8 + road(x, z) * 9; for (let a = 4; a <= 14; a += 5) for (let b = -5; b <= 5; b += 5) { const X = x + fx * a + fz * b, Z = z + fz * a - fx * b; c += min(2, hit(X, Z, 1.2)) * 0.8 + road(X, Z) * 1.1; }
      if (!best || c < best.c) best = { c, x, z, yaw };
    }
    return best;
  }
  function rally() {
    const r = now(), q = camp(); if (!r || !q) return { ok: false, line: "You're not running for anything." };
    if (R) return { ok: false, line: "People are already waiting for you." }; const s = r.spot; if (!s) return { ok: false, line: "There's nowhere to hold a rally here." };
    if (CLOCK < (q.nextRally || 0)) return { ok: false, line: "Give people a few minutes to get home first." };
    const { x, z, yaw } = ground(s), size = round(18 + max(0, r.pct - 20) * 0.8 + (r.rec.kind === "country" ? 60 : 0));
    const m = lectern(); if (m) { m.position.set(x, CBZ.floorAt ? CBZ.floorAt(x, z) || 0 : 0, z); m.rotation.y = yaw; }
    // (it is stood there when nobody is looking at the spot: the rally does not wait for it)
    const up = m && CBZ.unseen(m, () => (CBZ.city.arena && CBZ.city.arena.root || CBZ.scene).add(m));
    R = { x, z, yaw, mesh: m, up, t: 0, held: 0, q, size, mob: null, wait: 240 };
    pinAt(x, z, "Your rally"); return { ok: true, line: "You're all set. The podium's in front of city hall, and I'll have people there by the time you get there." };
  }
  const pinAt = (x, z, l) => { const M = CBZ.fullMap; if (M && M.setWaypoint) safe(() => M.setWaypoint(x, z, l)); };
  const TALK = ["Everybody in this town works hard. You deserve a leader who works as hard as you do!", "They make decisions behind closed doors. I'm out here talking to you!", "You've all seen how bad the roads are. I'm going to fix them!", "I'm not going to make big promises. But when you call me, I'll pick up the phone.", "Election day's coming. Go vote, and bring everybody you know!"];
  function stopRally(quiet) {
    if (!R) return; const q = R; R = null; if (q.mob && CBZ.mob) safe(() => CBZ.mob.disperse(q.mob, false)); const m = q.mesh; if (!m) return; q.up.off();
    const out = () => CBZ.unseen(m, () => { if (m.parent) m.parent.remove(m); }); if (quiet) out(); else setTimeout(out, 45000);     // (and it goes when nobody sees it go)
  }
  function tickRally(dt) {
    const p = P(); if (!p || !p.pos) return; const d = hyp(p.pos.x - R.x, p.pos.z - R.z);
    if (!R.mob && !R.none && d < 170 && CBZ.mob) {
      const at = { x: R.x + Math.sin(R.yaw) * 9, z: R.z + Math.cos(R.yaw) * 9 };
      R.mob = safe(() => CBZ.mob.form({ at, face: R.yaw + PI, size: R.size, side: "supporters", kind: "rally", place: "rally", slogans: [me().split(" ").pop().toUpperCase(), "LET THEM COUNT", "WE'RE HERE"], arrive: { secs: 30, first: max(6, R.size >> 1) }, anger: 0.05 }), null); if (R.mob && R.mob.id) R.mob = R.mob.id;
    }
    if (d < 170 && !R.mob) R.none = 1;
    R.wait -= dt; if (R.wait < 0 && R.held <= 0) { note("The crowd went home because nobody showed up to speak."); boost(-3, "I stood out there for an hour and he never showed up.", "noshow"); stopRally(); return; }
    if (p.dead || g.wanted > 1 || R.mob && (safe(() => CBZ.mob.stage(R.mob), "rally") || "disperse") === "disperse") { if (R.held > 0) { note("The crowd ran away."); R.q.nextRally = CLOCK + 90; stopRally(); } return; }
    if (d > 2.4 || p.driving) { if (R.held > 0 && (R.off = (R.off || 0) + dt) > 12) { stopRally(); R = null; } return; }
    R.off = 0; const was = R.held; R.held += dt; const LEN = 24, k = (R.held / 4.6) | 0;
    if (((was / 4.6) | 0) !== k || was === 0) { const t = TALK[(k + R.q.rallies * 2) % TALK.length]; if (CBZ.citySay) CBZ.citySay(p, t, "#ffffff", 4.2); if (R.mob && k > 0) safe(() => CBZ.mob.react("cheer", R.mob)); }
    if (R.held >= LEN) { const n = R.q.rallies++; boost(n ? 4 : 8, "I heard him speak today. He was actually pretty good.", "rally" + (n || "")); R.q.nextRally = CLOCK + 150; note(R.size + " people came to hear you speak.", 3); if (R.mob) safe(() => CBZ.mob.react("cheer", R.mob)); stopRally(); }
  }

  // ============================================================ Nora Quill
  const NORA = "camp:nora";
  const FEE = r => r && r.kind === "city" ? 1 : 3;
  // (what he can pay, from a little to everything he has)
  function adChoices() { const have = Math.floor(g.cash || 0), L = [500, 2500, 10000, 50000, 250000].filter(n => n < have).slice(-3); if (have > 0) L.push(have); return L.map(n => ({ label: money(n), run: () => { const o = advertise(n); return o.ok ? { ok: true, line: (o.up ? "Your face is on " + o.up + (o.up > 1 ? " more billboards" : " more billboard") + ", and the ads are running. " : "The ads are running. ") + "You're at " + o.pct + " percent.", choices: choices() } : { ok: false, line: o.why }; } })); }
  /* WHAT HE STANDS FOR is asked once, and it goes on everything: a ballot weighs it town by town (elections.js platformDot),
     and a town that counts hands has a mind of its own about it. */
  const STAND = [["Lower taxes", -0.5, 0, 1, "He says he'll cut our taxes."], ["More police", 0, 0.5, 2, "He says he'll put more police on the road at night."], ["Tax the rich", 0.5, 0, 3, "He says he's going to tax the rich."]];
  function stand_(k) {
    const r = now(), q = camp(), S = STAND[k]; if (!r || !q) return { ok: false, line: "Not now." }; q.stand = k + 1;
    if (r.kind !== "town") { CBZ.cityRun.pledge(S[1], S[2]); dirty(); return { ok: true, line: S[0] + ". That's short and clear. I like it." }; }
    const like = H(r.i + 11, S[3], 0x5a) + (S[3] === 1 ? 0.12 : 0); boost(like > 0.4 ? 5 : like > 0.2 ? 1 : -3, S[4], "stand"); return { ok: true, line: like > 0.4 ? S[0] + ". That'll go over well in " + r.rec.name + "." : like > 0.2 ? S[0] + ". That's safe. Nobody's going to hate that." : S[0] + ". That's not going to be popular here, but okay. The signs are already printed." };
  }
  function choices() {
    const r = now(), q = camp(); if (!r || !q) return [];
    if (!q.stand && !r.sitting) return STAND.map((S, k) => ({ label: S[0], run: () => { const o = stand_(k); o.choices = choices(); return o; } }));
    const k = FEE(r.rec), L = [];
    const buy = (n, f) => () => { if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(n))) return { ok: false, line: "That's " + money(n) + ", and you don't have enough." }; return f(); };
    if (!R && CLOCK >= (q.nextRally || 0) && r.spot) L.push({ label: "Hold rally", run: () => rally() });
    if ((g.cash || 0) >= 1) L.push({ label: "Buy ads", run: () => ({ ok: true, line: "How much do you want to spend?" + (q.spent ? " You've spent " + money(q.spent) + " so far." : ""), choices: adChoices() }) });
    if (!q.attack) L.push({ label: "Attack ad " + money(400 * k), run: buy(400 * k, () => { q.attack = 1; boost(5, (r.rivalName || "The other one") + "? I heard something about him on the radio.", "ad"); if (CBZ.cityFeed) CBZ.cityFeed("Paid for by friends of " + me() + ": what does " + (r.rivalName || "the mayor") + " even do all day?", "#ffd166"); return { ok: true, line: "It'll be on the air within the hour. It's pretty harsh." }; }) });
    if (!q.dirt) L.push({ label: "Dig up dirt " + money(900 * k), run: buy(900 * k, () => { q.dirt = 1; const hit = H(String(r.rivalName).length * 17, String(r.id).length, (CBZ.worldDay ? CBZ.worldDay() : 0) + 5) > 0.42;
      if (hit) { boost(8, "Did you see where the money for the bridge went?", "dirt"); if (CBZ.cityFeed) CBZ.cityFeed("" + (r.rivalName || "the mayor") + " was paid twice for the same bridge, documents show", "#ff9a5e"); return { ok: true, line: "I found something. He got paid twice for the same bridge. I've sent it to every reporter I know." }; }
      boost(-2, "He's paying people to dig through his opponent's trash.", "bins"); return { ok: true, line: "I didn't find anything. And now they know we were looking." }; }) });
    L.push({ label: "Drop out", dir: "down", run: () => { quit(); return { ok: true, line: "Okay, I'll take the signs down. For what it's worth, I think you'd have been good at it." }; } });
    return L;
  }
  const q_ = () => { const q = camp(); return q && q.stand; };
  function noraSays() {
    const r = now(); if (!r) return "You're not running for anything. Post that you are, and then call me.";
    if (!q_() && !r.sitting) return "What do you want the signs to say? Keep it short.";
    const p = r.pct, w = r.rec.kind === "city" ? r.rec.name : r.rec.kind === "country" ? "the country" : r.rec.name;
    return (p >= 58 ? "You're ahead in " + w + ". " + p + " percent. Just don't do anything crazy and you've got this." : p >= 47 ? "It's close. " + p + " percent, " + (r.rivalName ? "and " + r.rivalName + " has the rest" : "and that could change") + "." : "You're behind. " + p + " percent. You need to get out there and meet people.") + " Count: " + (r.when || "soon") + ".";
  }
  (CBZ.phoneBook || (CBZ.phoneBook = [])).push({
    contacts: () => now() || g.runMet ? [{ id: NORA, name: "Nora Quill", role: "Campaign manager", kind: "Work" }] : [],
    script: id => id === NORA ? { line: noraSays(), choices: choices() } : null,
  });
  function firstCall(q) {
    if (!CBZ.phoneApps || !CBZ.phoneApps.ring) return; g.runMet = 1;
    const r = now(); if (!r) return;
    CBZ.phoneApps.ring({ key: "nora:" + r.id, id: NORA, name: "Nora Quill", role: "Campaign manager", voicemail: "Hi, this is Nora Quill. I run political campaigns, and I saw you're running. Call me back.",
      line: "Hi, I'm Nora Quill. I run political campaigns, and I saw you're running. " + (r.pct >= 50 ? "You're ahead, " + r.pct + " percent." : "Today " + r.pct + " percent of people would vote for you right now.") + " Count's " + (r.when || "soon").replace(/^./, c => c.toLowerCase()) + ". What do you want the signs to say?", choices: choices() });
  }

  // ============================================================ how it came out
  function done(r, won, why) {
    const q = C, had = !!q; end(); if (!r) return; const kind = r.kind;
    if (won) {
      const line = kind === "city" ? "Congratulations! You're the mayor of " + r.name + "! Go home and get some sleep. Tomorrow everybody's going to want something from you." : kind === "country" ? "You did it!! There's a car on its way to pick you up." : "You're in. " + title(r) + " for " + r.name + "! I'm out of a job on Friday and I couldn't be happier.";
      if (had) later(6, () => text("Nora Quill", line));
      if (kind !== "city") { cheer(r); if (r.id === "republic" && CBZ.presidencyBegin) later(3, () => safe(() => CBZ.presidencyBegin())); }
    } else if (had && why !== "bought") later(6, () => text("Nora Quill", why === "away" ? "You weren't there. You have to show up for people to vote for you." : "I'm sorry. We lost. You ran a good campaign."));
    dirty();
  }
  const LATER = [], later = (t, f) => LATER.push({ at: CLOCK + t, f }), text = (from, t) => { if (CBZ.phoneNotify) safe(() => CBZ.phoneNotify({ app: "messages", from, text: t, priority: 2 })); };
  function cheer(r) { const s = hallOf(r.id), p = P(); if (!s || !p || hyp(s.x - p.pos.x, s.z - p.pos.z) > 160 || !CBZ.mob) return; const m = safe(() => CBZ.mob.form({ at: { x: s.x, z: s.z }, face: s.face + PI, size: 50, side: "supporters", kind: "rally", slogans: [me().split(" ").pop().toUpperCase()], arrive: { secs: 25, first: 10 } }), null); if (m) later(90, () => safe(() => CBZ.mob.disperse(m.id || m, false))); }

  // ============================================================ THE BOARD
  const BOARDS = [], W = 3.3, TOP = 2.34, BOT = 0.92, SHEETS = 3; let VER = 1, built = false;
  function model(b) {
    const oak = 0x5c4229, dark = 0x3b2a1a, cork = 0x8c6b45;
    for (const s of [-1, 1]) { b.box(0.13, 2.62, 0.13, oak, s * (W / 2 + 0.09), 1.31, 0); b.box(0.24, 0.12, 0.24, 0x77736b, s * (W / 2 + 0.09), 0.06, 0); }
    b.box(W + 0.06, TOP - BOT, 0.05, cork, 0, (TOP + BOT) / 2, 0); b.box(W + 0.1, 0.08, 0.11, dark, 0, BOT - 0.03, 0); b.box(W + 0.1, 0.08, 0.11, dark, 0, TOP + 0.03, 0);
    // a pitched roof of boards, with its overhang, and the pen on its string
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) b.bar([-(W / 2 + 0.28), 2.72 - k * 0.075, s * (0.06 + k * 0.125)], [W / 2 + 0.28, 2.72 - k * 0.075, s * (0.06 + k * 0.125)], 0.145, 0.03, k % 2 ? 0x4c3a2a : 0x574433);
    b.box(W + 0.5, 0.05, 0.06, dark, 0, 2.76, 0); b.box(0.02, 0.34, 0.01, 0xd8d2c4, W / 2 - 0.02, BOT + 0.2, 0.06); b.cyl(0.011, 0.011, 0.15, 6, 0x1c3f8a, W / 2 - 0.02, BOT + 0.0, 0.065);
  }
  const dirty = () => { VER++; };
  /* The papers of a board: one sheet an office. Read at two metres, so there is little on it, and that large. */
  function paper(x, r, X, Y, w, h, seed) {
    const n = now(), my = n && n.id === r.id ? n : null, race = my || rivalRace(r);
    x.save(); x.translate(X + w / 2, Y + h / 2); x.rotate((H(seed, 3, 9) - 0.5) * 0.02); x.translate(-w / 2, -h / 2);
    x.fillStyle = "rgba(0,0,0,.28)"; x.fillRect(5, 7, w, h); x.fillStyle = "#f2ecdc"; x.fillRect(0, 0, w, h); x.fillStyle = "#1d3a6b"; x.fillRect(0, 0, w, h * 0.17);
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff"; fit(x, HEAD(r).toUpperCase(), w * 0.92, h * 0.1); x.fillText(HEAD(r).toUpperCase(), w / 2, h * 0.09);
    const pic = (c, nm, cx, py, pw) => {
      const ph = pw * 304 / 256; x.fillStyle = "#cfd6df"; x.fillRect(cx - pw / 2, py, pw, ph); if (c) x.drawImage(c, c.width * 0.16, c.height * 0.05, c.width * 0.68, c.height * 0.68, cx - pw / 2, py, pw, ph);
      x.strokeStyle = "#3a3f47"; x.lineWidth = 2; x.strokeRect(cx - pw / 2, py, pw, ph);
      x.fillStyle = "#1b1d21"; fit(x, nm, pw * 1.12, h * 0.062, 700); x.fillText(nm, cx, py + ph + h * 0.05);
    };
    const pw = w * 0.4, L = [], sid = r.office && r.office.holder, i = townOf(r), f = F(), man = i >= 0 ? f.chair.mayor(i) : null;
    const holder = i >= 0 && !mine(r) ? { n: man ? man.name : f.mayors && f.mayors[i] && (f.mayors[i].name || f.mayors[i][0]) || nameOf(sid) || "Nobody", c: man ? faceOf(null, man) : null } : mine(r) ? { n: me(), c: face() } : sid ? { n: nameOf(sid), c: faceOf(sid) } : null;
    if (holder) L.push(holder); if (my && !mine(r)) L.push({ n: me(), c: face() });
    const none = CBZ.elections && CBZ.elections.suspended && CBZ.elections.suspended(r.govType) || r.govType === "monarchy";
    if (none) L.length = holder ? 1 : 0;
    L.slice(0, 2).forEach((o, k, a) => pic(o.c, o.n, a.length > 1 ? w * (k ? 0.74 : 0.26) : w / 2, h * 0.22, pw));
    x.fillStyle = "#1b1d21"; const foot = none ? "NO VOTES ARE HELD" : race ? "COUNT: " + String(race.when).toUpperCase() : holder ? "IN OFFICE" : "NOBODY IN OFFICE"; fit(x, foot, w * 0.92, h * 0.092); x.fillText(foot, w / 2, h * 0.89);
    x.fillStyle = "#b7302c"; x.beginPath(); x.arc(w / 2, 0, 7, 0, 7); x.fill(); x.restore();
  }
  const rivalRace = r => { const L = CBZ.elections && CBZ.elections.openRaces ? safe(() => CBZ.elections.openRaces(), []) : []; const q = L && L.find(o => o.id === r.id && o.phase === "campaign"); return q ? { when: q.daysLeft > 0 ? "in " + max(1, round(q.daysLeft * 1.25)) + " hours" : "today" } : null; };
  function paint(b) {
    return x => { const w = 1024, h = round(1024 * (TOP - BOT) / W); x.fillStyle = "#87663f"; x.fillRect(0, 0, w, h); for (let k = 0; k < 420; k++) { x.fillStyle = k % 2 ? "rgba(60,40,18,.16)" : "rgba(220,190,140,.13)"; x.fillRect(H(k, 1, 4) * w, H(k, 2, 4) * h, 3, 2); }
      const n = b.ids.length, sw = w / max(SHEETS, n) - 26; b.ids.forEach((id, k) => { const r = rec(id); if (r) paper(x, r, w * (k + 0.5) / n - sw / 2, 16, sw, h - 32, b.x * 3 + k); }); };
  }
  // a place beside the door where nothing stands, turned the way the door looks
  function clear(x, z, nx, nz) {
    const L = CBZ.colliders || [], c = W / 2 + 0.35, hx = abs(nz) * c + abs(nx) * 0.5, hz = abs(nx) * c + abs(nz) * 0.5, fx = x + nx * 1.6, fz = z + nz * 1.6;
    for (const q of L) { if (!q || q.minX == null || (q.y0 || 0) > 2.2 || q.off) continue; if (q.minX < x + hx && q.maxX > x - hx && q.minZ < z + hz && q.maxZ > z - hz) return false; if (q.minX < fx + 0.8 && q.maxX > fx - 0.8 && q.minZ < fz + 0.8 && q.maxZ > fz - 0.8) return false; }
    return !(CBZ.roadSegmentAt && safe(() => CBZ.roadSegmentAt(x, z, 1), null));
  }
  function place(ids, x, z, nx, nz, off) {
    ids = ids.filter(id => rec(id)); if (!ids.length) return null;
    const rx = nz, rz = -nx; let at = null;
    for (const [s, o] of [[off, 0], [-off, 0], [off + 2, 0], [-off - 2, 0], [off, 2], [-off, 2], [off + 2, 3], [-off - 2, 3], [off + 5, 1], [-off - 5, 1], [off, 6], [-off, 6], [off + 8, 0], [-off - 8, 0]]) { const X = x + rx * s + nx * o, Z = z + rz * s + nz * o; if (clear(X, Z, nx, nz)) { at = [X, Z]; break; } }
    if (!at) at = [x + rx * off, z + rz * off];
    const b = { ids, x: at[0], z: at[1], nx, nz, y: 0, ver: 0, mesh: null, tex: null };
    const c = W / 2 + 0.16, col = { minX: b.x - abs(nz) * c - abs(nx) * 0.07, maxX: b.x + abs(nz) * c + abs(nx) * 0.07, minZ: b.z - abs(nx) * c - abs(nz) * 0.07, maxZ: b.z + abs(nx) * c + abs(nz) * 0.07, y0: 0, y1: 2.7 };
    b.col = col; BOARDS.push(b); return b;
  }
  function stand(b) {
    if (b.mesh) return; b.y = CBZ.floorAt ? CBZ.floorAt(b.x, b.z) || 0 : 0;
    if (!CBZ.PROP_MODELS.elections) CBZ.PROP_MODELS.elections = model;
    const m = b.mesh = new THREE.Group(), G = CBZ.propModel("elections"); m.add(new THREE.Mesh(G, CBZ.propMaterial())); m.position.set(b.x, b.y, b.z); m.rotation.y = Math.atan2(b.nx, b.nz); m.name = "electionboard";
    b.tex = CBZ.lazyCanvasTexture ? CBZ.lazyCanvasTexture(1024, round(1024 * (TOP - BOT) / W), paint(b), { name: "electionboard", keepSize: true, cpu: true }) : null; if (b.tex) b.tex.anisotropy = 4;
    const f = new THREE.Mesh(new THREE.PlaneGeometry(W, TOP - BOT), new THREE.MeshLambertMaterial({ map: b.tex, emissive: 0xffffff, emissiveMap: b.tex, emissiveIntensity: 0.12 })); f.position.set(0, (TOP + BOT) / 2, 0.028); m.add(f); b.face = f;
    b.col.y0 = b.y; b.col.y1 = b.y + 2.7; (CBZ.colliders || (CBZ.colliders = [])).push(b.col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    (CBZ.city.arena && CBZ.city.arena.root || CBZ.scene).add(m); m.updateMatrixWorld(true); b.ver = VER;
  }
  function build() {
    const f = F(), A = CBZ.city && CBZ.city.arena; if (!A || !A.lots || !CBZ.polity || !CBZ.polity.get("republic") || !CBZ.propModel) return; built = true;
    const S = id => { const s = CBZ.polity.stateOf(id); return s ? [s.id, "senate:" + s.id] : []; };
    if (f) { if (!f.towns || !f.towns.length) { built = false; return; }
      f.places.forEach((p, i) => { const q = f.chair.spot(i), face = q.face != null ? q.face : 0; let nx = round(Math.sin(face)), nz = round(Math.cos(face)); if (!nx && !nz) nz = 1; place([f.townId(i), ...S(f.townId(i))], q.x, q.z, nx, nz, 4.2); });
    } else for (const l of A.lots) { const d = l && l.building && l.building.door; if (!d || (l.kind || "") !== "cityhall" && l.building.kind !== "cityhall" && l.building.shopKind !== "cityhall") continue; const at = CBZ.polity.of(l.cx, l.cz) || rec("libertyville"); if (at && !BOARDS.some(b => b.ids[0] === at.id)) { let nx = d.nx || 0, nz = d.nx ? 0 : d.nz || 1; if ((d.x - l.cx) * nx + (d.z - l.cz) * nz < 0) { nx = -nx; nz = -nz; } place([at.id, ...S(at.id)], d.x + nx * 5, d.z + nz * 5, nx, nz, 6.5); } }      // (a door's own normal looks into the house)
    const X = Object.values(CBZ.govComplexes || {});
    for (const k of ["capitol", "execmansion", "governor"]) { const c = X.find(q => q && q.id === k), G = c && c.gate; if (!G || G.x == null) continue; const dx = G.x - c.cx, dz = G.z - c.cz, nx = abs(dx) > abs(dz) ? Math.sign(dx) : 0, nz = nx ? 0 : Math.sign(dz) || 1, st = S(((CBZ.polity.of(c.cx, c.cz) || rec("libertyville")) || {}).id); place(k === "capitol" ? ["republic", st[1]] : k === "governor" ? [st[0]] : ["republic"], G.x + nx * 5, G.z + nz * 5, nx, nz, 9); }
  }
  function pen() { if (CBZ.sfx) CBZ.sfx("paper"); }

  // ============================================================ the tick
  let slow = 0;
  CBZ.onUpdate(38.64, dt => {
    if (!city()) return; CLOCK += dt; const was = kept(); if (was !== undefined) { end(); OLD = was; }
    for (let i = LATER.length - 1; i >= 0; i--) if (CLOCK >= LATER[i].at) { const f = LATER.splice(i, 1)[0].f; safe(f); }
    if (R) tickRally(dt);
    if ((slow -= dt) > 0) return; slow = 0.5;
    if (!built) build(); const p = P(); if (!p || !p.pos) return; if (WAITS.size) for (const f of [...WAITS.values()]) f();
    const see = min(CBZ.sightTo(3.6, 2), CBZ.sight().reach);      // (a board stands, and shows, from as far as it can be made out: no farther than the haze)
    for (const b of BOARDS) {
      const d = hyp(b.x - p.pos.x, b.z - p.pos.z); if (!b.mesh && d < max(420, see)) stand(b); if (!b.mesh) continue; b.mesh.visible = d < max(480, see + 60);
      if (d < 60 && b.ver !== VER) { b.ver = VER; if (b.tex) { if (b.tex._cbzRelease) b.tex._cbzRelease(); b.tex.needsUpdate = true; } }
    }
    const q = (C || OLD) && now() ? camp() : null; if (C && !q) { if (!now()) end(); return; } if (!q) return;
    if (q.up) { const s = now().spot || p.pos; near(q.up, s.x, s.z, 5000).forEach(b => put(b, q)); q.up = 0; }
    if (q.call && CLOCK > q.call) { q.call = 0; firstCall(q); }
    // the other one has boards too: one after a while, a second when it is close
    if (!q.theirs.length && CLOCK > q.t + 50 || q.theirs.length === 1 && CLOCK > q.t + 170) { const r = now(), s = r && r.spot || p.pos, b = near(6, s.x, s.z, 1600)[q.theirs.length ? 4 : 2]; if (b && hyp(b.x - p.pos.x, b.z - p.pos.z) > 60) put(b, q, true); else if (!b) q.theirs.push({}); }
  });
  CBZ.running = { now, announce, run, quit, canRun, boost, advertise, adPoints, spent: () => C ? C.spent : 0, on, askVote, face, ad, done, rally, boards: BOARDS, _nora: () => ({ line: noraSays(), choices: choices() }), _rally: () => R, faceOf, reset() { end(); for (const b of BOARDS) { if (b.mesh && b.mesh.parent) b.mesh.parent.remove(b.mesh); const L = CBZ.colliders, k = L ? L.indexOf(b.col) : -1; if (k >= 0) L.splice(k, 1); } BOARDS.length = 0; built = false; } };
})();
