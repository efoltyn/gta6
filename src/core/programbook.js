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
   that world is entered they are given to the driver while the title is read and the
   world is built, in the order they were needed, a few at a time. When three then
   asks for one, tools/three/build.mjs hands it the finished one: the same text, the
   same program. A text that no longer exists (the code has changed) is never asked
   for, and after some visits it is struck out.

   THE FIRST VISIT has no book of its own. One can be shipped:
     1. play the world once (a tour), then in the console:
          copy(await CBZ.programBook.dump())          or save the string to a file
     2. node tools/program-book.mjs <file>             writes assets/programs/<world>.json
                                                       and lists it in SHIPPED below
   It is one text of every different line, a sixth of the whole.

   NOTHING IS WAITED FOR. No status is asked before the driver says it is done
   (KHR_parallel_shader_compile; without it there is no book). In play one at a time,
   only in quiet frames. What nobody asked for in five minutes is let go again.

   ONE TEXT, ONE PROGRAM. Two materials whose keys differ and whose text is the same
   (three keys on the words of a hook) used to be two programs; take() gives the second
   the first one's.

     ?cfg_PROGRAM_BOOK=0   off
     CBZ.programBook.stats()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, r = CBZ && CBZ.renderer;
  if (!r || !r.isWebGLRenderer || (CBZ.CONFIG && (CBZ.CONFIG.PROGRAM_BOOK === false || CBZ.CONFIG.PROGRAM_BOOK === "0"))) return;
  const SHIPPED = ["index_city_frontier_phone", "index_city_-_phone", /*shipped*/];                                    // (written by tools/program-book.mjs)
  const gl = r.getContext();
  let KHR = null;
  try { KHR = gl.getExtension("KHR_parallel_shader_compile"); } catch (e) { KHR = null; }
  const DONE = 0x91B1, MOST = 260, STRIKES = 6;

  /* ---- which world ---- */
  const WORLD = (function () {
    let q = null; try { q = new URLSearchParams(location.search); } catch (e) {}
    const page = (typeof location !== "undefined" && (location.pathname || "").split("/").pop() || "index").replace(/\.html$/, "") || "index";
    return [page, q && q.get("mode") || "-", q && q.get("frontier") ? "frontier" : "-", CBZ.deviceClass || "-"].join("_").replace(/[^\w-]/g, "");
  })();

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
  const S = { world: WORLD, ahead: 0, taken: 0, shared: 0, linked: 0, inPlay: 0, kept: 0, let: 0, book: 0, ready: false, from: "" };
  let begun = 0;                                                      // when play began (performance.now)
  function take(v, f, first) {
    const n = numberOf(v, f, first), q = HAVE.get(n);
    used.add(n);
    if (!q) { last = n; return null; }
    if (q.users === 0) S.taken++; else S.shared++;
    q.users++;
    return q;
  }
  let last = "";
  const used = new Set();
  function born(v, f, first, program, vs, fs) {
    const n = last || numberOf(v, f, first), q = { n: n, program: program, vs: vs, fs: fs, users: 1, ahead: false, uniforms: undefined, attributes: undefined };
    last = "";
    HAVE.set(n, q); S.linked++;
    if (begun) S.inPlay++;
    if (KHR && !known.has(n)) { known.add(n); NEW.push({ n: n, v: v, f: f, first: first, at: ++order }); }
    return q;
  }
  // true: nobody wears it any more, it may be deleted
  function drop(q) { if (--q.users > 0) return false; if (HAVE.get(q.n) === q) HAVE.delete(q.n); return true; }
  r.cbzBook = { take: take, born: born, drop: drop };
  // (a context that was taken away took them all)
  if (r.domElement && r.domElement.addEventListener) r.domElement.addEventListener("webglcontextlost", function () { HAVE.clear(); OUT.length = 0; rows = []; });

  /* ---- the shelf: IndexedDB, one row a program ---- */
  const NEW = [], known = new Set();
  let order = 0, db = null, shut = !KHR || typeof indexedDB === "undefined";
  const later = function (q) { return new Promise(function (ok, no) { q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); };
  function open() {
    return new Promise(function (ok, no) {
      const q = indexedDB.open("cbz-programs", 1);
      q.onupgradeneeded = function () { q.result.createObjectStore("rows", { keyPath: "id" }); };
      q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; q.onblocked = function () { no(new Error("blocked")); };
    });
  }
  const shelf = function (how) { return db.transaction("rows", how).objectStore("rows"); };
  const mine = function () { return IDBKeyRange.bound(WORLD + "|", WORLD + "|\uffff"); };
  const canPack = typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined" && typeof Response !== "undefined";
  function through(data, how) { return new Response(new Blob([data]).stream().pipeThrough(how)); }
  async function pack(v, f) { const t = v + "\u0001" + f; return canPack ? new Uint8Array(await through(t, new CompressionStream("gzip")).arrayBuffer()) : t; }
  async function unpack(d) { const t = typeof d === "string" ? d : await through(d, new DecompressionStream("gzip")).text(), i = t.indexOf("\u0001"); return i < 0 ? null : [t.slice(0, i), t.slice(i + 1)]; }

  /* ---- ahead: the rows in their order, a few with the driver at a time ---- */
  let rows = [], at = 0, busy = false; const OUT = [];
  function flight() { return begun ? 1 : CBZ.isMobileDevice ? 4 : 8; }
  function linkAhead(n, v, f, first) {
    if (HAVE.has(n)) return;                                       // (asked for meanwhile)
    const p = gl.createProgram(), vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!p || !vs || !fs) { rows = []; return; }                    // (the context is gone)
    gl.shaderSource(vs, v); gl.compileShader(vs); gl.shaderSource(fs, f); gl.compileShader(fs);
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    if (first) gl.bindAttribLocation(p, 0, first);
    gl.linkProgram(p); gl.flush();
    HAVE.set(n, { n: n, program: p, vs: vs, fs: fs, users: 0, ahead: true, uniforms: undefined, attributes: undefined });
    S.ahead++; OUT.push(p);
  }
  let quiet = 0;
  async function step() {
    if (busy) return;
    if (gl.isContextLost && gl.isContextLost()) return;
    if (OUT.length && gl.getProgramParameter(OUT[0], DONE) === true) OUT.shift();
    if (at >= rows.length || OUT.length >= flight() || (begun && quiet < 40)) return;
    busy = true;
    try {
      const w = rows[at]; rows[at++] = null;                       // (its text is not kept)
      const t = !HAVE.has(w.n) && (w.text ? w.text() : await unpack(w.d));
      w.d = null;
      if (t) linkAhead(w.n, t[0], t[1], w.first);
    } catch (e) { S.err = String(e && e.message || e); }
    busy = false;
    if (begun) quiet = 0;
  }

  /* ---- the clock: a timer (the title and the build have no frames of ours) and, in play, the loop ---- */
  let timer = 0;
  function tick() { step(); timer = begun || at >= rows.length && !OUT.length && S.ready ? 0 : setTimeout(tick, 12); }
  if (CBZ.onAlways) CBZ.onAlways(1.18, function (dt) {
    const g = CBZ.game, on = !!(g && g.state === "playing") && !CBZ.cardUp;
    if (on && !begun) begun = performance.now();
    if (!begun) return;
    quiet = dt < 0.034 ? quiet + 1 : 0;
    if (quiet >= 40) step();
    const s = (performance.now() - begun) / 1000;
    if (s > 300 && !cleared) letGo();
    if (NEW.length && db && !saving && quiet >= 20) save();
  });
  let cleared = false;
  function letGo() {
    cleared = true; rows = [];
    for (const [n, q] of HAVE) if (!q.users) { gl.deleteProgram(q.program); gl.deleteShader(q.vs); gl.deleteShader(q.fs); HAVE.delete(n); S.let++; }
    strike();
  }

  /* ---- writing down ---- */
  let saving = false;
  async function save() {
    if (saving || !NEW.length || !db) return;
    saving = true;
    const w = NEW.shift();
    try {
      if (S.book < MOST) { const d = await pack(w.v, w.f); await later(shelf("readwrite").put({ id: WORLD + "|" + w.n, n: w.n, first: w.first, at: w.at, d: d, off: 0 })); S.book++; S.kept++; }
    } catch (e) { S.err = String(e && e.message || e); if (e && e.name === "QuotaExceededError") { NEW.length = 0; db = null; } }
    saving = false;
  }
  // who was not asked for on this visit, a long one, has a stroke more; six and he is out
  async function strike() {
    if (!db) return;
    try {
      const st = shelf("readwrite"), all = await later(st.getAll(mine()));
      for (const w of all) { if (used.has(w.n)) { if (w.off) { w.off = 0; st.put(w); } } else if (++w.off >= STRIKES) st.delete(w.id); else st.put(w); }
    } catch (e) { S.err = String(e && e.message || e); }
  }

  /* ---- a shipped book: { world, lines: [..], rows: [[number, first, runs of v, runs of f], ..] }; runs: first line, how many, first line, how many .. ---- */
  async function shipped() {
    if (SHIPPED.indexOf(WORLD) < 0 || typeof fetch === "undefined") return [];
    try {
      const J = await (await fetch("assets/programs/" + WORLD + ".json")).json(), L = J.lines, join = function (a) { const o = []; for (let i = 0; i < a.length; i += 2) for (let k = 0; k < a[i + 1]; k++) o.push(L[a[i] + k]); return o.join("\n"); };
      return J.rows.map(function (w, i) { return { n: w[0], first: w[1], at: i, text: function () { return [join(w[2]), join(w[3])]; } }; });
    } catch (e) { S.err = String(e && e.message || e); return []; }
  }
  (async function begin() {
    if (!KHR) { S.ready = true; return; }
    tick();
    let own = [], given = [];
    try { if (!shut) { db = await open(); own = await later(shelf("readonly").getAll(mine())); } } catch (e) { S.err = String(e && e.message || e); db = null; }
    given = await shipped();
    for (const w of own) known.add(w.n);
    for (let i = NEW.length - 1; i >= 0; i--) if (own.some(function (w) { return w.n === NEW[i].n; })) NEW.splice(i, 1);      // (linked before the shelf was open)
    const has = new Set(given.map(function (w) { return w.n; }));
    S.book = own.length; order = own.reduce(function (m, w) { return Math.max(m, w.at); }, given.length);
    own.sort(function (a, b) { return a.off - b.off || a.at - b.at; });
    rows = given.concat(own.filter(function (w) { return !has.has(w.n); })).slice(0, MOST);
    for (const n of has) known.add(n);
    S.from = (given.length ? "shipped " + given.length + " " : "") + "own " + own.length; S.ready = true;
    if (!timer && !begun) tick();
  })();

  CBZ.programBook = {
    stats: function () { return Object.assign({ asked: at, of: rows.length, waiting: OUT.length, unsaved: NEW.length }, S); },
    // the whole book of this world as one text, for tools/program-book.mjs
    dump: async function () {
      while (NEW.length && db) await save();
      const all = db ? await later(shelf("readonly").getAll(mine())) : [], lines = [], num = new Map(), out = [];
      const put = function (t) { const o = []; for (const l of t.split("\n")) { let i = num.get(l); if (i == null) { num.set(l, i = lines.length); lines.push(l); } const e = o.length; if (e && o[e - 2] + o[e - 1] === i) o[e - 1]++; else o.push(i, 1); } return o; };
      const seen = new Set();
      all.sort(function (a, b) { return a.at - b.at; });
      // (a shipped book in use is part of it)
      const old = await shipped();
      for (const w of old.concat(all)) { if (seen.has(w.n) || !used.has(w.n)) continue; seen.add(w.n); const t = w.text ? w.text() : await unpack(w.d); if (t) out.push([w.n, w.first, put(t[0]), put(t[1])]); }
      return JSON.stringify({ world: WORLD, lines: lines, rows: out });
    },
    forget: async function () { if (db) await later(shelf("readwrite").delete(mine())); known.clear(); S.book = 0; },
  };
})();
