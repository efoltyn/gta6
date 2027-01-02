/* ============================================================
   core/programbook.js — THE PROGRAMS OF LAST TIME, LINKED BEFORE THEY ARE ASKED FOR.

   A program of the card can only be linked when its text is known, and three writes
   that text when a thing first needs it: the first darkness, the first jewel, the
   first car of a kind. Ninety-odd of them came in the first two minutes of play in
   either world, some with a frame of 200 to 750 ms (looks/tour/links.txt, 24 Dec
   2026). core/fxwarm.js asks ahead for what somebody DECLARED; what nobody thought
   of, or declared a hair differently, still came late.

   So the texts themselves are kept. Every program this renderer has to link in a
   world is written down (in IndexedDB, packed, about 10 KB each), and the next time
   that world is entered they are given to the driver, in the order they were needed.
   When three then asks for one, tools/three/build.mjs hands it the finished one, or
   the one the driver has in hand: the same text, the same program. A text that no
   longer exists (the code has changed) is never asked for, and after some visits it
   is struck out.

   IT HAS TO BE BEFORE THE WORLD. The first try had ten of 260 done when play began:
   the book was fetched when the renderer stood, opened after a shelf had answered,
   and then given out one row a timer, and a page that builds a world has no timers
   for seconds on end. The world asked for its three hundred itself, meanwhile. So the
   fetch begins here, right behind config.js; the rows go out as many as the driver
   may hold (FLIGHT) as soon as there is a renderer; and whenever three asks for a
   program, which it does all through the build, the next few go with it (feed).
   Nobody has to see one finished before the next is given.

   THE FIRST VISIT has no book of its own. One is shipped:
     1. play the world once (a tour), then in the console:
          copy(await CBZ.programBook.dump())          or save the string to a file
     2. node tools/program-book.mjs <file>             writes assets/programs/<world>.json
                                                       and lists it in SHIPPED below
   It is one text of every different line, a sixth of the whole. A world is called by
   what is played and on what (city_frontier_phone), not by its page: index.html?mode=
   city&frontier=1 and the published frontier.html are one. A release that changes
   shaders wants a new one; an old one costs links nobody asks for.

   NOTHING IS WAITED FOR, but for two seconds: the loading card stays that much longer
   at most for what the first minute needs (core/fxwarm.js programsReady). In play two
   at a time, in quiet frames, soonest needed first. What nobody asked for in five
   minutes is let go again. Without KHR_parallel_shader_compile there is no book.

   A BOOK OF ANOTHER EDITION costs more than none. A line of cloth changed in the
   shaders on 28 Dec 2026 and the shipped books were not played again: of 278 rows 41
   were still asked for, and a phone linked the other 237 all the same, 106 KB of text
   each and whatever its driver makes of it, and held them for five minutes beside the
   270 it needed. So a book has to prove itself. What is linked ahead and not yet asked
   for may be sixteen, and two more for every one that was; and when of what the world
   asks for less than half stands in the book, the rest of it is dropped, what was
   linked from it is let go there and then, and it is not opened again on this device
   (its own shelf is written meanwhile, and that one is right).

   ONE TEXT, ONE PROGRAM. Two materials whose keys differ and whose text is the same
   (three keys on the words of a hook) used to be two programs; take() gives the second
   the first one's.

     ?cfg_PROGRAM_BOOK=0   off
     CBZ.programBook.stats()   atPlay: how many were linked when play began
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || (CBZ.CONFIG && (CBZ.CONFIG.PROGRAM_BOOK === false || CBZ.CONFIG.PROGRAM_BOOK === "0"))) return;
  if (typeof location !== "undefined" && /[?&]cfg_PROGRAM_BOOK=(0|false)\b/.test(location.search || "")) return;
  const SHIPPED = ["city_frontier_phone", "city_-_phone", "city_frontier_desktop", "city_-_desktop", /*shipped*/];                                    // (written by tools/program-book.mjs)
  let r = null, gl = null, KHR = null;
  const DONE = 0x91B1, MOST = 480, STRIKES = 6, SOON = 60, PHONE = !!CBZ.isMobileDevice, EDITION = "202701020946", LET_MS = PHONE ? 150000 : 300000;
  const now = function () { return performance.now(); };

  /* ---- which world: what is played, not what the page is called ---- */
  const WORLD = [CBZ.game && CBZ.game.mode || CBZ.START_MODE || "-", CBZ.FRONTIER ? "frontier" : CBZ.STICK_LOOK ? "stick" : "-", CBZ.deviceClass || "-"].join("_").replace(/[^\w-]/g, "");

  /* ---- a text's number: its name line does not count (the first material of a kind gives it) ---- */
  const NAME = /^#define SHADER_NAME .*$/m;
  function numberOf(v, f, first) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let k = 0; k < 2; k++) {
      const s = k ? f : v, m = NAME.exec(s), cut = m ? m.index : -1, on = m ? cut + m[0].length : 0;
      for (let i = 0, n = s.length; i < n; i++) {
        if (i === cut) { i = on; if (i >= n) break; }
        const c = s.charCodeAt(i);
        a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
      }
      a = Math.imul(a ^ (a >>> 15), 2246822507) ^ b; b = Math.imul(b ^ (b >>> 13), 3266489909) ^ a;
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + "." + (v.length + f.length - (nameLen(v) + nameLen(f))).toString(36) + (first ? "." + first : "");
  }
  function nameLen(s) { const m = NAME.exec(s); return m ? m[0].length : 0; }

  /* ---- the programs that exist: number -> { program, vs, fs, users, ahead, uniforms, attributes } ---- */
  const HAVE = new Map();
  const S = { world: WORLD, ahead: 0, atPlay: 0, detached: 0, detachedChars: 0, taken: 0, inHand: 0, shared: 0, linked: 0, inPlay: 0, kept: 0, let: 0, book: 0, ready: false, from: "", hits: 0, asks: 0, stale: false };
  let begun = 0;                                                      // when play began (performance.now)
  const asked = new Map();                                            // number -> [its place in the order of asking, seconds of play (-1: before)]
  let last = "";
  function take(v, f, first) {
    const n = numberOf(v, f, first), q = HAVE.get(n);
    if (!asked.has(n)) { asked.set(n, [asked.size, begun ? Math.round((now() - begun) / 1000) : -1]); if (written) judge(n); }
    if (!q) { last = n; return null; }
    if (q.users === 0) { S.taken++; if (OUT.some(function (o) { return o.p === q.program; })) S.inHand++; } else S.shared++;
    q.users++;
    if (!begun) feed(3);
    return q;
  }
  function born(v, f, first, program, vs, fs) {
    const n = last || numberOf(v, f, first), q = { n: n, program: program, vs: vs, fs: fs, users: 1, uniforms: undefined, attributes: undefined };
    last = "";
    HAVE.set(n, q); S.linked++;
    if (begun) S.inPlay++;
    if (KHR && !shut && !known.has(n)) { known.add(n); NEW.push({ n: n, v: v, f: f, first: first, at: ++order, s: (asked.get(n) || [0, -1])[1] }); }
    if (!begun) feed(3);                                              // (the world is being built: the next ones go with it)
    return q;
  }
  // true: nobody wears it any more, it may be deleted
  function drop(q) { if (--q.users > 0) return false; if (HAVE.get(q.n) === q) HAVE.delete(q.n); return true; }
  /* ---- is it the book of these shaders? (see A BOOK OF ANOTHER EDITION) ---- */
  let written = null;                                                 // the numbers of every row that was given
  function judge(n) {
    S.asks++; if (written.has(n)) S.hits++;
    if (S.stale || S.asks < 12 || S.asks > 90 || S.hits * 2 >= S.asks) return;
    S.stale = true; rows = []; at = 0; soon = 0; OUT.length = 0; inputs.length = 0; letUnasked();
    try { localStorage.setItem("cbz.book.stale." + WORLD, EDITION); } catch (e) {}
    strike(true);
  }
  function idle() { return S.ahead - S.taken - S.let; }
  function letUnasked() {
    for (const [n, q] of HAVE) if (!q.users) { gl.deleteProgram(q.program); if (q.vs) gl.deleteShader(q.vs); if (q.fs) gl.deleteShader(q.fs); HAVE.delete(n); S.let++; }
  }
  // core/renderer.js: here is the renderer
  function attach(q) {
    if (r || !q || !q.isWebGLRenderer) return;
    r = q; gl = r.getContext();
    try { KHR = gl.getExtension("KHR_parallel_shader_compile"); } catch (e) { KHR = null; }
    r.cbzBook = { take: take, born: born, drop: drop };
    // (a context that was taken away took them all)
    if (r.domElement && r.domElement.addEventListener) r.domElement.addEventListener("webglcontextlost", function () { HAVE.clear(); OUT.length = 0; inputs.length = 0; rows = []; });
    if (CBZ.onAlways) CBZ.onAlways(1.18, inPlay);
    tick();
  }

  /* ---- the shelf: IndexedDB, one row a program ---- */
  const NEW = [], known = new Set();
  let order = 0, db = null, shut = false;
  // Keep sources while the database is opening. Once storage is unavailable,
  // only the linked programs and the shipped book are useful for this visit.
  function stopSaving() {
    shut = true;
    NEW.length = 0;
    if (db) db.close();
    db = null;
  }
  const later = function (q) { return new Promise(function (ok, no) { q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); };
  function open() {
    return new Promise(function (ok, no) {
      const q = indexedDB.open("cbz-programs", 4);
      // (4: R12 cut-surface CBZ_MASK_ACTIVE + climate/landTwo/jump-cloth/crowds shaders replace stale cached hashes)
      q.onupgradeneeded = function () { const d = q.result; if (d.objectStoreNames && d.objectStoreNames.contains("rows")) d.deleteObjectStore("rows"); d.createObjectStore("rows", { keyPath: "id" }); };
      // A blocked open can succeed later, after the request was abandoned.
      q.onsuccess = function () { if (shut) q.result.close(); else ok(q.result); };
      q.onerror = function () { no(q.error); };
      q.onblocked = function () { no(new Error("blocked")); };
    });
  }
  const shelf = function (how) { return db.transaction("rows", how).objectStore("rows"); };
  const mine = function () { return IDBKeyRange.bound(WORLD + "|", WORLD + "|\uffff"); };
  const canPack = typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined" && typeof Response !== "undefined";
  function through(data, how) { return new Response(new Blob([data]).stream().pipeThrough(how)); }
  async function pack(v, f) { const t = v + "\u0001" + f; return canPack ? new Uint8Array(await through(t, new CompressionStream("gzip")).arrayBuffer()) : t; }
  async function unpack(d) { const t = typeof d === "string" ? d : await through(d, new DecompressionStream("gzip")).text(), i = t.indexOf("\u0001"); return i < 0 ? null : [t.slice(0, i), t.slice(i + 1)]; }

  /* ---- ahead: the rows in their order, as many with the driver as it may hold ---- */
  let rows = [], at = 0, soon = 0, opening = 0, polled = 0; const OUT = [];                                       // OUT: { p, i, t } with the driver
  // The cities ship more than 350 desktop programs each. A cold driver with 96 links in
  // flight can stall unrelated world-building work for seconds. Limit that
  // queue for new desktop lives. Returning players can use the warm path.
  function flight() {
    if (begun) return 2;
    if (PHONE) return WORLD === "city_frontier_phone" && !CBZ.game?.cityWorld?.originPlayed ? 16 : 32;
    if (!CBZ.game?.cityWorld?.originPlayed) {
      if (WORLD === "city_frontier_desktop") return 16;
      if (WORLD === "city_-_desktop") return 28;
    }
    return 96;
  }
  function linkAhead(n, v, f, first, i) {
    const p = gl.createProgram(), vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!p || !vs || !fs) { rows = []; return; }                    // (the context is gone)
    gl.shaderSource(vs, v); gl.compileShader(vs); gl.shaderSource(fs, f); gl.compileShader(fs);
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    if (first) gl.bindAttribLocation(p, 0, first);
    gl.linkProgram(p);
    HAVE.set(n, { n: n, program: p, vs: vs, fs: fs, users: 0, uniforms: undefined, attributes: undefined });
    const work = { p: p, i: i, t: now(), n, chars: v.length + f.length, done: false };
    S.ahead++; OUT.push(work);
    // Bookkeeping for shader ownership must survive the loading card's
    // three-second timeout. Its queue controls scheduling, not lifetime.
    if (PHONE && r.debug?.checkShaderErrors === false) inputs.push(work);
  }
  // the oldest are asked, seldom: a question is a round trip. (Behind the title one the driver has had for three seconds is not counted.)
  function poll() {
    const t = now(); if (t - polled < 15 || !OUT.length) return;
    polled = t;
    for (let i = 0, n = 0; i < OUT.length && i < 4 && n < 40; n++) {
      const w = OUT[i];
      if (!begun && t - w.t > 3000) { OUT.splice(i, 1); continue; }
      if (!w.done && gl.getProgramParameter(w.p, DONE) !== true) { i++; continue; }
      w.done = true;
      OUT.splice(i, 1);
    }
  }
  // Linked programs stay ready to draw. Their two compiler inputs were
  // kept until first use, sometimes for the whole visit. Retire one pair
  // at a time, only after a real completion signal and a successful link.
  // Three's first-use diagnostics and in-use wrappers retain ownership.
  const inputs = [];
  let retryAfter = 0;
  function releaseLinkedInputs() {
    if (!inputs.length || r.debug?.checkShaderErrors !== false) return;
    while (inputs.length) {
      const w = inputs.shift(), q = HAVE.get(w.n);
      if (!q || q.users || q.program !== w.p || w.p.cbzLet || !q.vs || !q.fs) continue;
      if (gl.isContextLost?.()) return;
      // Slow play can go minutes without twelve quiet frames to poll OUT.
      // Verify one pending link without waiting on LINK_STATUS. Rotate a
      // slow driver to the back so it cannot hold every finished pair.
      if (!w.done) {
        const t = now();
        inputs.push(w);
        if (t >= retryAfter && t - polled >= 15) {
          w.done = gl.getProgramParameter(w.p, DONE) === true;
          if (!w.done) retryAfter = t + 120;
        }
        return;
      }
      if (gl.getProgramParameter(w.p, gl.LINK_STATUS) !== true) return;
      gl.detachShader(w.p, q.vs); gl.detachShader(w.p, q.fs);
      gl.deleteShader(q.vs); gl.deleteShader(q.fs);
      q.vs = q.fs = null;
      // Same flag as onFirstUse in the checked-in Three renderer.
      w.p.cbzLet = true;
      S.detached++; S.detachedChars += w.chars;
      return;
    }
  }
  // a packed row is opened before its turn
  function openAhead() {
    for (let i = at; i < rows.length && i < at + 24 && opening < 6; i++) {
      const w = rows[i]; if (!w || w.text || w.t || w.busy || HAVE.has(w.n)) continue;
      w.busy = true; opening++;
      unpack(w.d).then(function (t) { w.t = t || ["", ""]; w.d = null; opening--; }, function () { w.t = ["", ""]; w.d = null; opening--; });
    }
  }
  function feed(ms) {
    if (!gl || !KHR || at >= rows.length || (gl.isContextLost && gl.isContextLost())) return;
    // Let the scripts that enable Join finish before desktop pre-linking
    // competes with them. The fetch and the local cache can start earlier.
    if (!PHONE && !CBZ.bootComplete && (WORLD === "city_-_desktop" || WORLD === "city_frontier_desktop")) return;
    const t0 = now(); let any = false;
    if (OUT.length >= flight()) poll();
    while (at < rows.length && OUT.length < flight() && idle() < 16 + 2 * S.hits && now() - t0 < ms) {
      const w = rows[at];
      if (!HAVE.has(w.n)) {                                          // (else the world was first)
        const t = w.text ? w.text() : w.t; if (!t) break;
        if (t[0]) { linkAhead(w.n, t[0], t[1], w.first, at); any = true; }
        if (begun) { rows[at++] = null; break; }
      }
      rows[at++] = null;                                             // (its text is not kept)
    }
    openAhead();
    if (any) gl.flush();
  }
  // is what the first minute needs still with the driver, or not even there? (the loading card asks)
  function busy() { if (!gl || !KHR) return false; if (!S.ready) return SHIPPED.indexOf(WORLD) >= 0; poll(); return at < soon || (OUT.length > 0 && OUT[0].i < soon); }

  /* ---- the clock: a timer (the title and the build have no frames of ours) and, in play, the loop ---- */
  let quiet = 0;
  function tick() { if (begun || !gl) return; feed(8); poll(); if (NEW.length && db && !saving && S.ready) save(); if ((NEW.length && db) || !S.ready || at < rows.length || OUT.length) setTimeout(tick, 4); }
  function inPlay(dt) {
    const g = CBZ.game, on = !!(g && g.state === "playing") && !CBZ.cardUp;
    if (on && !begun) { begun = now(); poll(); S.atPlay = S.ahead - OUT.length; }
    if (!begun) return;
    if (on) releaseLinkedInputs();
    quiet = dt < 0.034 ? quiet + 1 : 0;
    if (quiet >= 12) { poll(); if (OUT.length < 2) { feed(2); quiet = 6; } }
    if (!cleared && now() - begun > LET_MS) letGo();
    // (a phone that has no quiet frame kept the text of every one of them for good)
    if (NEW.length && db && !saving && (quiet >= 5 || NEW.length > 12)) save();
  }
  let cleared = false;
  function letGo() {
    cleared = true; rows = []; OUT.length = 0; inputs.length = 0;
    letUnasked();
    strike(S.stale);
  }

  /* ---- writing down ---- */
  let saving = false;
  async function save() {
    if (saving || !NEW.length || !db) return;
    saving = true;
    const w = NEW.shift();
    try {
      if (S.book < MOST) { const d = await pack(w.v, w.f); await later(shelf("readwrite").put({ id: WORLD + "|" + w.n, n: w.n, first: w.first, at: w.at, s: w.s, d: d, off: 0 })); S.book++; S.kept++; }
    } catch (e) { S.err = String(e && e.message || e); if (e && e.name === "QuotaExceededError") stopSaving(); }
    saving = false;
  }
  // who was not asked for on this visit, a long one, has a stroke more; six and he is out (of a book that is not of these shaders: at once)
  async function strike(all_) {
    if (!db) return;
    try {
      const st = shelf("readwrite"), all = await later(st.getAll(mine()));
      for (const w of all) { if (asked.has(w.n)) { if (w.off) { w.off = 0; st.put(w); } } else if (++w.off >= STRIKES || all_) st.delete(w.id); else st.put(w); }
    } catch (e) { S.err = String(e && e.message || e); }
  }

  const textOf = function (join, i) { return function () { return [join(i * 2), join(i * 2 + 1)]; }; };      // (made out here: it holds nothing of the file)
  /* ---- a shipped book: { world, lines: [..], rows: [[number, first, runs of v, runs of f, seconds of play it was first asked at (-1: before)], ..] }; runs: first line, how many, first line, how many .. ---- */
  async function shipped(forDump) {
    if (SHIPPED.indexOf(WORLD) < 0 || typeof fetch === "undefined") return [];
    try { if (!forDump && localStorage.getItem("cbz.book.stale." + WORLD) === EDITION) return []; } catch (e) {}
    try {
      const J = await (await fetch("assets/programs/" + WORLD + ".json?v=" + EDITION)).json(), L = J.lines, R = J.rows;
      // (the runs of all rows in one row of numbers: as lists of their own, as the file has them, they were 11 MB while one entered a city)
      const ends = new Uint32Array(R.length * 2 + 1); let n = 0;
      for (let i = 0; i < R.length; i++) { ends[i * 2 + 1] = n += R[i][2].length; ends[i * 2 + 2] = n += R[i][3].length; }
      const runs = L.length < 65536 ? new Uint16Array(n) : new Uint32Array(n);
      for (let i = 0; i < R.length; i++) { runs.set(R[i][2], ends[i * 2]); runs.set(R[i][3], ends[i * 2 + 1]); }
      const join = function (k) { const o = []; for (let i = ends[k]; i < ends[k + 1]; i += 2) for (let q = 0; q < runs[i + 1]; q++) o.push(L[runs[i] + q]); return o.join("\n"); };
      return R.map(function (w, i) { return { n: w[0], first: w[1], at: i, s: w[4] == null ? -1 : w[4], text: textOf(join, i) }; });
    } catch (e) { S.err = String(e && e.message || e); return []; }
  }
  (async function begin() {
    const book = shipped();                                          // (both at once: the shelf of a first visit is slow to open)
    let own = [];
    try {
      if (typeof indexedDB === "undefined") stopSaving();
      else {
        db = await open();
        own = await later(shelf("readonly").getAll(mine()));
      }
    } catch (e) {
      S.err = String(e && e.message || e);
      stopSaving();
    }
    const given = await book;
    const has = new Set(given.map(function (w) { return w.n; }));
    for (const w of own) known.add(w.n); for (const n of has) known.add(n);
    for (let i = NEW.length - 1; i >= 0; i--) if (has.has(NEW[i].n) || own.some(function (w) { return w.n === NEW[i].n; })) NEW.splice(i, 1);      // (linked before the shelf was open)
    S.book = own.length; order = own.reduce(function (m, w) { return Math.max(m, w.at); }, given.length);
    own.sort(function (a, b) { return a.off - b.off || a.at - b.at; });
    // soonest needed first: what the world is built with, then by the second of play
    rows = given.concat(own.filter(function (w) { return !has.has(w.n); })).slice(0, MOST);
    rows.sort(function (a, b) { return (a.s == null ? -1 : a.s) - (b.s == null ? -1 : b.s); });
    soon = rows.filter(function (w) { return !(w.s > SOON); }).length;
    written = new Set(rows.map(function (w) { return w.n; })); if (!rows.length) S.asks = 99;
    for (const n of asked.keys()) judge(n);
    S.from = (given.length ? "shipped " + given.length + " " : "") + "own " + own.length; S.ready = true; S.readyMs = Math.round(now());
    feed(20);
  })();

  CBZ.programBook = {
    attach: attach, busy: busy,
    stats: function () { return Object.assign({ asked: at, of: rows.length, waiting: OUT.length, unsaved: NEW.length }, S); },
    // the whole book of this world as one text, for tools/program-book.mjs
    dump: async function () {
      while (NEW.length && db) { if (saving) await new Promise(function (r) { setTimeout(r, 10); }); else await save(); }
      const all = db ? await later(shelf("readonly").getAll(mine())) : [], lines = [], num = new Map(), out = [];
      const put = function (t) { const o = []; for (const l of t.split("\n")) { let i = num.get(l); if (i == null) { num.set(l, i = lines.length); lines.push(l); } const e = o.length; if (e && o[e - 2] + o[e - 1] === i) o[e - 1]++; else o.push(i, 1); } return o; };
      const seen = new Set();
      // (a shipped book in use is part of it; in the order they were asked for on this visit)
      const L = (await shipped(true)).concat(all).filter(function (w) { return asked.has(w.n); });
      L.sort(function (a, b) { return asked.get(a.n)[0] - asked.get(b.n)[0]; });
      for (const w of L) { if (seen.has(w.n)) continue; seen.add(w.n); const t = w.text ? w.text() : await unpack(w.d); if (t) out.push([w.n, w.first, put(t[0]), put(t[1]), asked.get(w.n)[1]]); }
      return JSON.stringify({ world: WORLD, lines: lines, rows: out });
    },
    forget: async function () { if (db) await later(shelf("readwrite").delete(mine())); known.clear(); S.book = 0; },
  };
})();
