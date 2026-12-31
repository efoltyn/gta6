/* ============================================================
   net/netphone.js: THE TELEPHONE BETWEEN PLAYERS.

   OWNER (2026-12-29): "Make the phone messaging, x type twitter app and phone ACTUALLY work for multiplayer."

   MESSAGES   what you write to a friend is on his telephone, wherever in the world he is, and nobody else reads it. You see that he has
              it, that he has read it, that he is writing. Is he not in the room, it waits and is there when he comes back. ("all": a
              group of everybody who is here.) A deal in it he can accept (net/netterms.js), a place in it is a pin on his map.
   CALLS      it rings on his telephone. He takes it, and you talk, into the microphone, however far apart: the voice of
              net/netvoice.js, sent to him alone. Who has no microphone writes.
   HOLLER     one feed for the room. The host has the book and his townspeople read all of you: what a guest does goes there (op), what
              comes of it goes to everybody, a new post at once, the counts every other second. A photograph goes along as a small JPEG.
              Your own followers are your own people: you bring them, and take home whom you have won.
   LIVE       who is live can be watched: you see what he films, where he stands, and what is written under it.

   ON THE WIRE an account is "u:<name>" for a player, whoever's machine it is; on his own it is "you" (out, into).
     CBZ.netPhone = { on(), contacts(), text(tag, x, m), seen(tag), writes(tag), call(tag), hang(), talking(), lives(), liveSay(tag, x),
                      op(o), write(x, o), post(p), gone(id), dirty(p), fan(a, who, on), note(...), live(on), who(what, id) }
   LOAD: after net.js, netnation.js, netvoice.js, phone_apps.js, messages.js, holler.js, holler_told.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net; if (!net || CBZ.netPhone || !CBZ.netNation) return;
  const g = CBZ.game, N = CBZ.netNation, PART = 11000, safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[netphone]", e); return d; } };
  const M = function () { return CBZ.messages; }, H = function () { return CBZ.holler; }, I = function () { return CBZ.holler && CBZ.holler._; }, A = function () { return CBZ.phoneApps; }, V = function () { return CBZ.netVoice; };
  const on = function () { return !!net.active && net.id != null && net.players.size > 0; }, play = function () { return g.mode === "city" && !!g.cityWorld; }, tag = function (id) { return N.tag(id); }, me = function () { return "u:" + tag(net.id); }, rid = function () { return Math.random().toString(36).slice(2, 9); };
  const out = function (a) { return a === "you" ? me() : a; }, into = function (a) { return a === me() ? "you" : a; }, txt = function (s, n) { return String(s == null ? "" : s).slice(0, n || 300); };
  // to one of them. (a relay that cannot: everybody gets it, and only he reads it)
  const send = function (id, e, o) { const m = Object.assign({ e: e }, o); if (net.sendTo(id, Object.assign({ t: "ev" }, m))) return; m.to = id; net.sendEv(m); }, all = function (e, o) { net.sendEv(Object.assign({ e: e }, o)); }, here = function (id) { const p = net.players.get(id); return !!p && !p.bot; };

  // ================================================================ MESSAGES
  const WAIT = [], HAD = new Set(), READ = new Set(); let wrote = -9e9;
  function text(t, x, m) {
    m.i = m.i || rid(); const o = { k: "m", i: m.i, x: x }; if (m.at) o.at = m.at; if (t == null) { let n = 0; for (const id of net.players.keys()) if (here(id)) { send(id, "sms", Object.assign({ g: 1 }, o)); n++; } m.s = n ? 1 : -1; if (!n) m.w = "Nobody is here"; return; }
    const id = N.idOf(t); if (id != null && here(id)) send(id, "sms", o); else { m.s = 0; m.w = ""; }
  }
  // he is back: what was written meanwhile
  function owed(id) { const ms = M(), t = ms && play() ? ms.thread("u:" + tag(id)) : null; if (t) for (const m of t.l) if (m.m === 1 && m.s === 0) text(tag(id), m.x, m); }
  function got(m) { const ms = M(); if (m.g !== 1 && HAD.has(m.i)) return send(m.id, "sms", { k: "d", i: m.i }); if (HAD.has(m.i)) return; HAD.add(m.i); if (HAD.size > 400) HAD.delete(HAD.values().next().value); const at = m.at && isFinite(m.at.x) && isFinite(m.at.z) ? m.at : null, name = net.players.get(m.id).name; ms.in(m.g === 1 ? { id: "all", text: m.x, by: name, at: at } : { id: "u:" + tag(m.id), text: m.x, at: at, keep: true, choices: at && m.g !== 1 && /^Meet me here/.test(m.x) ? [{ id: "yes", label: "On my way", run: function () { const A = CBZ.phoneApps; if (A && A.gps) A.gps(at.x, at.z, name); return { ok: true, line: "" }; } }, { id: "no", label: "Not now", run: function () { return { ok: true, line: "" }; } }] : null }); if (m.g !== 1) { READ.add(tag(m.id)); send(m.id, "sms", { k: "d", i: m.i }); } }
  net.onEv("sms", function (m) {
    if (m.to != null && m.to !== net.id || !here(m.id) || !M()) return; if (m.k === "m") { if (typeof m.x !== "string" || typeof m.i !== "string") return; m.x = txt(m.x); if (!play()) { if (WAIT.length < 40) WAIT.push(m); } else got(m); return; } if (!play()) return;
    const t = M().thread("u:" + tag(m.id)); if (m.k === "w") return M().typing(t.id); if (m.k === "d") { const q = t.l.find(function (z) { return z.i === m.i; }); if (q && q.s < 1) { q.s = 1; delete q.w; } } else if (m.k === "r") for (const q of t.l) if (q.m === 1 && q.s === 1) q.s = 2; M().mark();
  });
  function seen(t) { if (!READ.has(t)) return; const id = N.idOf(t); READ.delete(t); if (id != null) send(id, "sms", { k: "r" }); }
  function writes(t) { const id = N.idOf(t), n = performance.now(); if (id == null || n - wrote < 2500) return; wrote = n; send(id, "sms", { k: "w" }); }

  // ================================================================ CALLS. CALL: { id, tag, st: "out" | "in" | "on", t }
  let CALL = null; const key = function () { return "live:" + (CALL ? CALL.tag : ""); };
  function call(t) { const id = N.idOf(t); if (CALL || id == null || !here(id)) return false; CALL = { id: id, tag: t, st: "out", t: performance.now() }; if (V() && V().open) V().open(); send(id, "call", { k: "ring" }); return true; }
  function up() { if (!CALL) return; CALL.st = "on"; CALL.t = performance.now(); if (V() && V().phone) V().phone(CALL.id); }
  // the line is gone, whoever put it down. why: what is on the glass for a moment
  function down(why, tell) { const c = CALL; if (!c) return; CALL = null; if (tell) send(c.id, "call", { k: tell }); if (V() && V().phone) V().phone(null); const a = A(); if (a && a.cut) a.cut("u:" + c.tag, why); }
  const hang = function () { down("", CALL && CALL.st === "in" ? "no" : "end"); };
  net.onEv("call", function (m) {
    if (m.to != null && m.to !== net.id || !here(m.id)) return; const a = A(), t = tag(m.id), mine = CALL && CALL.id === m.id;
    if (m.k === "ring") {
      // (both rang each other: they have each other)
      if (mine && CALL.st === "out") { send(m.id, "call", { k: "yes" }); up(); if (a && a.connect) a.connect("u:" + t); return; }
      if (CALL || !play() || g.state !== "playing" || !a || !a.ring || CBZ.player && CBZ.player.dead || a.ringing() || a.conv() && a.conv().state === "talk") return send(m.id, "call", { k: "busy" });
      CALL = { id: m.id, tag: t, st: "in", t: performance.now() }; a.ring({ key: key(), id: "u:" + t, name: net.players.get(m.id).name, line: "", live: true, onAnswer: function () { if (!CALL || CALL.id !== m.id) return false; if (V() && V().open) V().open(); send(m.id, "call", { k: "yes" }); up(); return true; }, onMissed: function () { if (CALL && CALL.id === m.id) down("", "no"); }, onDrop: hang }); return;
    }
    if (!mine) return; if (m.k === "yes" && CALL.st === "out") { up(); if (a && a.connect) a.connect("u:" + t); } else if (m.k === "busy") down("The line is busy."); else if (m.k === "no") down("No answer."); else if (m.k === "end") down(CALL.st === "on" ? "" : "No answer.");
  });
  net.onEv("vox", function (m) { if (m.to != null && m.to !== net.id || !CALL || CALL.id !== m.id || CALL.st !== "on" || typeof m.b !== "string") return; if (V() && V().hear) V().hear(m.id, m.k, m.b, true); });

  // ================================================================ HOLLER: what goes out of the book
  const HALF = new Map(), COUNT = new Map(), FANS = new Map(), NOTES = new Map(); let HELLO = -9e9, slow = 0;
  const big = function (to, op, o, j) { const n = Math.ceil(j.length / PART) || 1, q = rid(); for (let i = 0; i < n; i++) { const m = Object.assign({ op: op, q: q, j: j.slice(i * PART, (i + 1) * PART), i: i, n: n }, o); if (to == null) all("feed", m); else send(to, "feed", m); } };
  const whole = function (m) { if (typeof m.j !== "string" || !(m.n > 0 && m.n < 60)) return null; if (m.n === 1) return m.j; const k = m.id + ":" + m.q, h = HALF.get(k) || { n: m.n, p: [] }; HALF.set(k, h); if (HALF.size > 30) HALF.delete(HALF.keys().next().value); h.p[m.i] = m.j; for (let i = 0; i < h.n; i++) if (h.p[i] == null) return null; HALF.delete(k); return h.p.join(""); };
  function wire(p) { const o = { i: p.id, a: out(p.a), x: p.x, d: p.d, h: p.h, g: Math.round(I().clock() - p.t), l: p.lk.size, r: p.rp.size, v: p.vw, n: p.nr }; if (p.re) o.e = p.re; if (p.at) o.at = p.at; if (p.town) o.w = p.town; if (p.key) o.k = p.key; if (p.kind) o.z = p.kind; if (p.pic) o.p = p.pic.k === "own" ? { k: "own" } : p.pic; return o; }
  // his picture: small enough to send
  function photo(p, to) { const cv = p.pic && p.pic.k === "own" && p.pic.cv; if (!cv) return; const j = cv._jpg || (cv._jpg = safe(function () { const q = document.createElement("canvas"); q.width = 384; q.height = 288; q.getContext("2d").drawImage(cv, 0, 0, 384, 288); let s = q.toDataURL("image/jpeg", 0.62); if (s.length > 44000) s = q.toDataURL("image/jpeg", 0.4); return s; }, "")); if (j && j.length < 90000) big(to, "pic", { r: p.rid || p.id }, j); }
  function shown(p, j) { if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(j) || j.length > 90000) return; const im = new Image(); im.onload = function () { im._jpg = j; p.pic = { k: "own", cv: im }; I().bump(); }; im.src = j; }
  function post(p) { if (!net.isHost() || !on()) return; all("feed", { op: "p", p: wire(p) }); photo(p, null); COUNT.set(p.id, sig(p)); }
  const sig = function (p) { return p.lk.size + "," + p.rp.size + "," + p.nr + "," + Math.round(Math.log2(1 + p.vw) * 5); };
  function counts() { const L = []; for (const p of I().B().posts) { const s = sig(p); if (COUNT.get(p.id) !== s) { COUNT.set(p.id, s); L.push([p.id, p.lk.size, p.rp.size, p.vw, p.nr]); } } for (let i = 0; i < L.length; i += 120) all("feed", { op: "c", c: L.slice(i, i + 120) }); if (COUNT.size > 600) COUNT.clear(); }
  function state(id) { const L = I().B().posts.slice(-130).map(wire); big(id, "all", {}, JSON.stringify(L)); for (const p of I().B().posts.slice(-40)) photo(p, id); }
  function fan(a, who, yes) { let q = FANS.get(a); if (!q) FANS.set(a, q = { y: new Set(), n: new Set() }); const w = out(who); (yes ? q.y : q.n).add(w); (yes ? q.n : q.y).delete(w); }
  function note(to, a, what, pid, x) { let q = NOTES.get(to); if (!q) NOTES.set(to, q = new Map()); const k = what + (pid || "") + (x || ""), z = q.get(k); if (z) { z.n++; z.a = out(a); } else q.set(k, { a: out(a), w: what, i: pid || null, x: x || "", n: 0 }); }
  function flush() {
    for (const [a, q] of FANS) { const id = N.idOf(a.slice(2)); if (id == null || !here(id)) continue; const f = CBZ.folks, sp = function (S) { const n = [], x = []; for (const k of S) { const v = f.num(k); if (v != null) n.push(v); else x.push(k); } return { n: I().pack(n.slice(0, 2600)), x: x.slice(0, 40) }; }; send(id, "feed", { op: "f", y: sp(q.y), o: sp(q.n) }); } FANS.clear();
    for (const [a, q] of NOTES) { const id = N.idOf(a.slice(2)); if (id != null && here(id)) send(id, "feed", { op: "n", l: Array.from(q.values()).slice(-14) }); } NOTES.clear();
  }

  // ---- what a guest does, done by the host
  const op = function (o) { if (net.hostId != null && !net.isHost()) send(net.hostId, "feed", { op: "o", o: o }); }, MINE = new Map();
  function write(x, o) { const r = rid(); op({ k: "post", x: x, e: o.re, at: o.at, p: o.pic ? 1 : 0, r: r }); if (o.pic) { MINE.set(r, o.pic); photo({ pic: { k: "own", cv: o.pic }, rid: r }, net.hostId); } }
  const LAST = new Map(), PENDING = new Map();
  function done(id, o) {
    const h = H(), i = I(), who = "u:" + tag(id), n = performance.now(); if (!o || typeof o !== "object") return; const L = LAST.get(id) || { t: 0, p: null }; LAST.set(id, L); const p = o.i != null ? i.post(String(o.i)) : null, at = o.at && isFinite(o.at.x) && isFinite(o.at.z) && Math.abs(o.at.x) < 1e5 && Math.abs(o.at.z) < 1e5 ? { x: +o.at.x, z: +o.at.z } : null;
    if (o.k === "me") { const c = new i.Crowd({ n: typeof o.n === "string" ? o.n : "", m: Math.max(0, Math.min(1e6, o.m | 0)) }); i.B().fans.set(who, c); return; }
    if (o.k === "post") { L.k = Math.min(5, (L.k == null ? 5 : L.k) + (n - L.t) / 3000); L.t = n; if (L.k < 1 || typeof o.x !== "string") return; L.k--; const q = h.add(who, o.x, { re: o.e ? String(o.e) : null, at: at, pic: o.p ? { k: "own", cv: null } : null, kind: null }); if (!q) return; q.rid = String(o.r || ""); L.p = q; const j = PENDING.get(q.rid); if (j) { PENDING.delete(q.rid); shown(q, j); big(null, "pic", { r: q.id }, j); } i.comes(q, who); return; }
    if (o.k === "like" && p) i.likeBy(p, who, !!o.on); else if (o.k === "rep" && p) { if (o.on) i.repostBy(p, who); else p.rp.del(who); } else if (o.k === "fo" && typeof o.a === "string") i.followBy(into(o.a), who, !!o.on); else if (o.k === "del" && p) i.removeBy(p, who);
    else if (o.k === "say" && /^c:/.test(o.a || "") && L.p && n - L.t < 2e4) h.add(o.a, txt(o.x, 200), { re: L.p.id });
    else if (o.k === "deed" && CBZ.hollerTold) { const R = CBZ.netRemoteActor && CBZ.netRemoteActor(id); if (R && R.pos) CBZ.hollerTold.deed(o.d, { x: +o.x, z: +o.z }, { g: o.g === "shot" ? "shot" : "killed", by: { id: who, pos: R.pos, w: txt(o.w, 60).replace(/[<>]/g, ""), c: txt(o.c, 16), m: !!o.m, fem: !!o.f } }); }
    else if (o.k === "who" && /^(?:likes|reposts|fans|following)$/.test(o.w)) send(id, "feed", { op: "w", w: o.w, r: o.i, l: h.people(o.w, o.w === "fans" || o.w === "following" ? into(String(o.i)) : String(o.i)).map(function (q) { return out(q.a.id); }) });
  }
  const WHO = new Map(); function who(what, id) { const k = what + "|" + id, q = WHO.get(k); if (!q || performance.now() - q.t > 9000) { WHO.set(k, { t: performance.now(), l: q ? q.l : null }); if (WHO.size > 30) WHO.delete(WHO.keys().next().value); op({ k: "who", w: what, i: out(id) }); } return WHO.get(k).l; }

  // ---- what a guest is told
  function take(w, soft) {
    const i = I(); if (!w || typeof w.x !== "string" || typeof w.a !== "string" || i.post(w.i)) return null; const a = into(w.a), p = i.row(a, i.clean(w.x), { id: String(w.i), re: w.e || null, d: w.d | 0, h: +w.h || 0, at: w.at || null, key: w.k || null, kind: w.z || null, pic: w.p || null }); p.t = i.clock() - (w.g | 0); i.means(p, null); p.town = w.w || p.town; set(p, w.l, w.r, w.v, w.n);
    if (a === "you" && !soft) { for (const [r, cv] of MINE) { if (p.pic && p.pic.k === "own") { p.pic = { k: "own", cv: cv }; MINE.delete(r); } break; } i.put(p); i.own(p); } else i.put(p); return p;
  }
  const set = function (p, l, r, v, n) { const f = function (c, k) { c.more = Math.max(0, (k | 0) - c.S.size - c.x.size); }; f(p.lk, l); f(p.rp, r); p.vw = v | 0; p.nr = n | 0; };
  net.onEv("feed", function (m) {
    if (m.to != null && m.to !== net.id || !here(m.id) || !H() || !CBZ.folks) return; const i = I();
    if (m.op === "live") return watch(m); if (m.op === "lsay") { if (H().liveSaid && typeof m.x === "string") H().liveSaid("u:" + tag(m.id), i.clean(m.x)); return; }
    if (net.isHost()) { if (!play()) return; if (m.op === "hi") return state(m.id); if (m.op === "o") return done(m.id, m.o); if (m.op === "pic") { const j = whole(m); if (!j) return; const q = i.B().posts.find(function (p) { return p.rid && p.rid === m.r && p.a === "u:" + tag(m.id); }); if (q) { shown(q, j); big(null, "pic", { r: q.id }, j); } else { PENDING.set(String(m.r), j); if (PENDING.size > 8) PENDING.delete(PENDING.keys().next().value); } } return; }
    if (m.id !== net.hostId || !play()) return;
    if (m.op === "all") { const j = whole(m), L = j && safe(function () { return JSON.parse(j); }, null); if (!Array.isArray(L)) return; i.visit(true); for (const w of L) take(w, true); i.bump(); return; }
    if (!i.visiting()) return;
    if (m.op === "p") { const p = take(m.p); if (p) { const up = p.re && i.post(p.re); if (up) up.nr++; if (!p.re && p.a !== "you") i.UN.feed++; i.bump(); } }
    else if (m.op === "c" && Array.isArray(m.c)) { for (const c of m.c) { const p = i.post(c[0]); if (p) set(p, c[1], c[2], c[3], c[4]); } i.bump(); }
    else if (m.op === "g") { const b = i.B(), k = b.posts.findIndex(function (p) { return p.id === m.i; }); if (k >= 0) { b.at.delete(m.i); b.posts.splice(k, 1); i.bump(); } }
    else if (m.op === "pic") { const j = whole(m), p = j && i.post(m.r); if (p && p.a !== "you") shown(p, j); }
    else if (m.op === "f") { const c = i.fansOf("you"), S = i.unpack(m.y && m.y.n || "", new Set()), O = i.unpack(m.o && m.o.n || "", new Set()); for (const k of S) c.S.add(k); for (const k of O) c.S.delete(k); for (const k of m.y && m.y.x || []) c.x.add(into(k)); for (const k of m.o && m.o.x || []) c.x.delete(into(k)); i.keep(); }
    else if (m.op === "n" && Array.isArray(m.l)) for (const q of m.l) { if (q && typeof q.a === "string") i.note("you", into(q.a), txt(q.w, 40), q.i || null, i.clean(q.x || ""), q.n | 0); }
    else if (m.op === "w" && Array.isArray(m.l)) { const k = m.w + "|" + into(m.r); WHO.set(k, { t: performance.now(), l: m.l.slice(0, 80).map(function (a) { return into(String(a)); }) }); i.bump(); }
  });

  // ================================================================ LIVE: whom one can watch
  const LIVES = new Map(); let liveOn = false, liveT = 0;
  function watch(m) { const t = tag(m.id); if (!m.on) LIVES.delete(t); else { const was = LIVES.has(t); LIVES.set(t, { id: m.id, tag: t, name: net.players.get(m.id).name, v: m.v | 0, t: m.s | 0, says: Array.isArray(m.l) ? m.l.slice(-7).map(function (q) { return { a: into(String(q[0])), x: I().clean(q[1]) }; }) : [] }); if (!was) I().note("you", "u:" + t, "is live", null); } I().bump(); }
  const live = function (yes) { liveOn = !!yes; liveT = 0; if (!yes) all("feed", { op: "live", on: 0 }); };
  function tellLive() { const L = H().live(); if (!L.on) { live(false); return; } all("feed", { op: "live", on: 1, v: L.v, s: Math.round(L.t), l: L.says.map(function (q) { return [out(q.a.id), q.x]; }) }); }

  // ================================================================ the clock, and who comes and goes
  function hello() { const c = I().fansOf("you"); I().visit(true); op({ k: "me", n: I().pack(Array.from(c.S).slice(-12000)), m: c.more + c.x.size }); send(net.hostId, "feed", { op: "hi" }); }
  net.on("join", function (m) { setTimeout(function () { if (net.players.has(m.id)) owed(m.id); }, 2500); });
  net.on("leave", function (m) { if (CALL && CALL.id === m.id) down("The line went dead."); for (const [t, q] of LIVES) if (q.id === m.id) LIVES.delete(t); LAST.delete(m.id); });
  net.on("welcome", function () { HELLO = -9e9; HAD.clear(); }); net.on("host", function () { HELLO = -9e9; COUNT.clear(); });
  net.on("_offline", function () { if (CALL) down("The line went dead."); LIVES.clear(); FANS.clear(); NOTES.clear(); COUNT.clear(); WAIT.length = 0; liveOn = false; if (I() && I().visiting()) I().visit(false); });
  if (CBZ.onAlways) CBZ.onAlways(50.55, function (dt) {
    if (!on() || !play()) return; if (CALL && CALL.st !== "on" && performance.now() - CALL.t > 32000) down("No answer.", CALL.st === "in" ? "no" : "end"); if (CALL && CBZ.player && CBZ.player.dead) down("", "end");
    if (WAIT.length) { const L = WAIT.splice(0); for (const m of L) if (here(m.id)) got(m); } if (!H()) return;
    if (!net.isHost() && g.state === "playing" && performance.now() - HELLO > (I().visiting() ? 1e12 : 6000)) { HELLO = performance.now(); hello(); for (const id of net.players.keys()) owed(id); }
    if (liveOn && (liveT -= dt) <= 0) { liveT = 1.6; tellLive(); } if ((slow += dt) < 2) return; slow = 0; if (net.isHost()) { counts(); flush(); }
  });

  CBZ.netPhone = {
    on: on, contacts: function () { const L = []; if (on()) for (const [id, p] of net.players) if (here(id)) L.push({ id: "u:" + tag(id), kind: "player", name: p.name }); return L; },
    text: text, seen: seen, writes: writes, call: call, hang: hang, talking: function () { return CALL ? { tag: CALL.tag, st: CALL.st } : null; }, lives: function () { return Array.from(LIVES.values()); }, liveSay: function (t, x) { const q = LIVES.get(t); if (q) send(q.id, "feed", { op: "lsay", x: txt(x, 120) }); },
    op: op, write: write, post: post, gone: function (id) { if (net.isHost()) all("feed", { op: "g", i: id }); }, dirty: function () { slow = Math.max(slow, 1.5); }, fan: fan, note: note, live: live, who: who, _up: up,
  };
})();
