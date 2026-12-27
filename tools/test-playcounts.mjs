#!/usr/bin/env node
/* tools/test-playcounts.mjs: the arithmetic of core/playcounts.js, with a
   counter service and a clock of its own (no browser, no network, ~1 s).

     node tools/test-playcounts.mjs

   The clock is virtual: `later` and every answer land in one queue ordered by
   time, so a day passes in a few milliseconds and every run is the same. */
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { make, SERVICE, BUCKET, SPAN } = createRequire(import.meta.url)("../src/core/playcounts.js");

const START = 1798349600000;                      // the server's time at 0
const GAMES = Object.keys(SERVICE.now);

function world(o = {}) {
  let now = 0, seq = 0; const q = [];
  const at = (ms, f) => { q.push([now + Math.max(0, ms), seq++, f]); };
  const W = {
    get now() { return now; }, server: () => START + now, log: [], down: null, limit: null,
    counters: new Map(),
    async run(ms) {
      const end = now + ms;
      for (;;) {
        for (let i = 0; i < 12; i++) await null;                      // let every promise settle first
        q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        if (!q.length || q[0][0] > end) break;
        const e = q.shift(); now = e[0]; e[2]();
      }
      now = end;
    },
  };
  const cfg = { base: "https://fake", ns: "t", now: Object.fromEntries(GAMES.map((g) => [g, [0, 1, 2, 3].map((i) => "key-" + g + "-" + i)])) };
  const keyOf = (name) => { const m = /^now-(.+)-(\d)$/.exec(name); return m && cfg.now[m[1]][+m[2]]; };
  for (const g of GAMES) for (let i = 0; i < 4; i++) W.counters.set("now-" + g + "-" + i, 0);
  function serve(url, opt) {                                          // the service's own rules (measured against the real one)
    const u = new URL(url), [, verb, ns, name] = u.pathname.split("/"), n = Number(u.searchParams.get("value"));
    assert.equal(ns, "t");
    if (W.limit) { const recent = W.log.filter((e) => e.t > now - 10000 && e.ok).length; if (recent >= W.limit) return [429, { error: "too many" }]; }
    if (W.down) return [W.down, { error: "down" }];
    if (verb === "hit") { W.counters.set(name, (W.counters.get(name) || 0) + 1); return [200, { value: W.counters.get(name) }]; }
    if (verb === "get") return W.counters.has(name) ? [200, { value: W.counters.get(name) }] : [404, { error: "Key not found" }];
    assert.equal(opt.method, "POST");
    if (!W.counters.has(name)) return [400, { error: "genuine" }];
    if (opt.headers.Authorization !== "Bearer " + keyOf(name)) return [401, { error: "token is invalid" }];
    if (verb === "update") W.counters.set(name, W.counters.get(name) + n); else if (verb === "set") W.counters.set(name, n); else throw new Error(verb);
    return [200, { value: W.counters.get(name) }];
  }
  let rnd = 7; W.random = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const bag = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), m }; };
  W.bag = bag;
  W.tab = (t = {}) => {
    const T = { local: t.local || bag(), tab: t.tab || bag(), open: true, sent: [] };
    T.c = make(cfg, {
      fetch: (url, opt) => new Promise((ok, no) => {
        const lag = () => 40 + W.random() * (t.lag || 200), up = lag(), back = lag();
        at(up, () => {
          if (W.down === "net") { W.log.push({ t: now, url, ok: false }); at(back, () => no(new Error("net"))); return; }
          const [status, body] = serve(url, opt); W.log.push({ t: now, url, ok: status !== 429, status }); T.sent.push(url);
          at(back, () => ok({ status, json: async () => body }));
        });
      }),
      ms: () => START + now + (t.off || 0), run: () => now,
      server: () => new Promise((ok) => at(60, () => ok(o.noClock ? null : START + now + (t.skew || 0)))),
      later: (f, ms) => at(ms, () => { if (T.open) f(); }),
      local: T.local, tab: T.tab, quiet: !!t.quiet,
    });
    T.play = (g) => { T.on = g; T.c.play(g); }; T.stop = () => { T.on = null; };
    T.close = () => { T.open = false; T.on = null; T.menu = false; };
    const tick = () => { if (!T.open) return; if (T.on) T.c.beat(T.on); if (T.menu) T.c.menu(T.menu); at(1000, tick); };
    at(Math.floor(W.random() * 1000), tick);
    return T;
  };
  W.toBucket = (into) => { const t = W.server() / 1000, left = BUCKET - (t % BUCKET); return W.run((left + into) * 1000); };
  return W;
}
const sent = (W, re) => W.log.filter((e) => re.test(e.url)).length;
let n = 0; const ok = (name) => { n++; console.log("  ok  " + name); };

{ // ---- once per visit, once per start
  const W = world(), t = W.tab();
  t.c.view("race"); t.c.view("race"); await W.run(5000); t.c.view("race"); await W.run(5000);
  assert.equal(W.counters.get("view-race"), 1);
  const again = W.tab({ tab: t.tab, local: t.local });                 // the same tab on the game's own page, or reloaded
  again.c.view("race"); again.c.play("race"); await W.run(5000); again.c.play("race"); await W.run(5000);
  assert.equal(W.counters.get("view-race"), 1); assert.equal(W.counters.get("play-race"), 2);
  const other = W.tab(); other.c.play("race"); await W.run(5000);      // straight into the game: that is a view as well
  assert.equal(W.counters.get("view-race"), 2); assert.equal(W.counters.get("play-race"), 3);
  assert.deepEqual(other.c.read("race"), { views: 2, plays: 3 });
  t.c.view("nonsense"); t.c.play("nonsense"); await W.run(5000);
  assert.equal(sent(W, /nonsense/), 0);
  ok("a view is counted once per visit, a play once per start, an unknown game never");
}
{ // ---- Do Not Track
  const W = world(), t = W.tab({ quiet: true });
  W.counters.set("play-city", 7); t.play("city"); t.c.view("city"); t.menu = ["city"]; await W.run(400000);
  assert.equal(sent(W, /hit|update|set/), 0); assert.equal(t.c.read("city").plays, 7);
  ok("with Do Not Track nothing is counted, the numbers can still be read");
}
{ // ---- the ring
  const W = world(), a = W.tab(), b = W.tab(), m = W.tab({ quiet: true });
  await W.toBucket(10); a.play("city"); b.play("city"); await W.run(20000);
  m.menu = ["city", "race"]; await W.run(10000);
  assert.equal(m.c.read("city").now, 2, "both seen while the first bucket is still filling");
  await W.toBucket(100); assert.equal(m.c.read("city").now, 2); await W.run(600000); assert.equal(m.c.read("city").now, 2, "ten minutes on: still two, not ten");
  b.stop(); await W.toBucket(0); await W.toBucket(100); assert.equal(m.c.read("city").now, 1);
  a.stop(); await W.toBucket(0); await W.toBucket(100); assert.equal(m.c.read("city").now, undefined);
  assert.equal(m.c.read("race").now, undefined);
  ok("two tabs are two, one leaves: one, both leave: nothing");

  // ---- the ghosts
  const raw = [0, 1, 2, 3].map((i) => W.counters.get("now-city-" + i) % SPAN);
  assert.ok(Math.max(...raw) > 0, "the service still holds the last players' numbers");
  for (const wait of [480000, 960000, 864e5 + 480000]) { await W.run(wait); for (let i = 0; i < 4; i++) { await W.toBucket(30); assert.equal(m.c.read("city").now, undefined); } }
  ok("nobody plays for a day: the old numbers are in the ring and are never shown (" + raw.join(", ") + " left in it)");
  const c = W.tab(); await W.toBucket(40); c.play("city"); await W.run(30000); assert.equal((W.counters.get("now-city-" + (c.c._bucket() % 4))) % SPAN, 1, "the first one back stamps the bucket he is in");
  await W.toBucket(100); assert.equal(m.c.read("city").now, 1);
  ok("the first player after a silence is one, not one on top of the old number");
}
{ // ---- one tab, one count
  const W = world(), a = W.tab(); await W.toBucket(10); a.play("race"); await W.run(10000); a.close();
  const a2 = W.tab({ tab: a.tab, local: a.local }); a2.play("race"); await W.run(20000);
  assert.equal(W.counters.get("now-race-" + (a2.c._bucket() % 4)) % SPAN, 1);
  ok("a reload inside the same two minutes is not a second player");
}
{ // ---- a tablet that is a day ahead, a server without a clock
  const W = world(), a = W.tab({ off: 864e5 }), m = W.tab({ quiet: true, off: -5e6 }); await W.toBucket(10); a.play("city"); await W.run(5000); m.menu = ["city"]; await W.run(40000);
  assert.equal(m.c.read("city").now, 1); ok("the device's own clock does not matter");
  const X = world({ noClock: true }), b = X.tab(); b.play("city"); b.menu = ["city"]; await X.run(400000);
  assert.equal(sent(X, /now-/), 0); assert.equal(b.c.read("city").now, undefined); assert.equal(X.counters.get("play-city"), 1);
  ok("no server clock: totals count, the ring is left alone");
}
{ // ---- a crowd that comes and goes: never more than were there
  const W = world(), tabs = [], m = W.tab({ quiet: true }); m.menu = ["city"];
  const was = new Map(); let checks = 0, exact = 0, under = 0;
  for (let i = 0; i < 14; i++) tabs.push(W.tab({ skew: (W.random() - 0.5) * 2000, lag: 700 }));
  for (let s = 0; s < 3600 * 3; s++) {
    if (s % 5 === 0) for (const t of tabs) { const r = W.random(); if (t.on && r < (s % 3600 > 2400 ? 0.2 : 0.012)) t.stop(); else if (!t.on && s % 3600 < 2100 && r < 0.02) t.play("city"); }
    const b = Math.floor(W.server() / 1000 / BUCKET); let S = was.get(b); if (!S) was.set(b, S = new Set());
    tabs.forEach((t, i) => { if (t.on) S.add(i); });
    await W.run(1000);
    if (s % 10 === 9) {
      const v = m.c.read("city").now || 0, most = Math.max(...[0, 1, 2, 3].map((k) => (was.get(b - k) || new Set()).size));
      assert.ok(v <= most, "shown " + v + ", there were " + most + " at second " + s); checks++;
    }
    if (s % 120 === 115) {                                           // the last whole bucket, as the service holds it
      const k = b - 1, raw = W.counters.get("now-city-" + (k % 4)), held = Math.floor(raw / SPAN) === k ? raw % SPAN : 0, there = (was.get(k) || new Set()).size;
      assert.ok(held <= there, "bucket " + k + " holds " + held + ", there were " + there);
      if (held === there) exact++; else under++;
    }
  }
  assert.ok(exact > under * 2, exact + " exact, " + under + " under");
  ok("fourteen tabs for three hours, clocks a second apart, answers up to 1.4 s late: " + checks + " readings never too high; " + exact + " buckets exact, " + under + " short (tabs that came or went at an edge)");
}
{ // ---- the limit
  const W = world(); for (const g of GAMES) { W.counters.set("play-" + g, 5000 + g.length); W.counters.set("view-" + g, 9000); }
  const t = W.tab(); t.menu = GAMES; t.c.view("city"); let worst = 0;
  await W.run(60000); assert.ok(GAMES.every((g) => t.c.read(g).plays && t.c.read(g).views), "all known in a minute");
  const first = W.log.slice(0, 4).map((e) => e.url).join(" "); assert.match(first, /play-city/);
  for (const e of W.log) worst = Math.max(worst, W.log.filter((x) => x.t > e.t - 10000 && x.t <= e.t).length);
  assert.ok(worst <= 20, "worst ten seconds: " + worst);
  const before = W.log.length; await W.run(540000); const per = (W.log.length - before) / 9;
  assert.ok(per < 20, per + " a minute"); assert.ok(sent(W, /get\/t\/play-race/) === 1, "a total is not asked twice in ten minutes");
  ok("the first menu: " + before + " requests, never more than " + worst + " in ten seconds; after that " + per.toFixed(1) + " a minute");
  const back = W.tab({ local: t.local }); assert.equal(back.c.read("race").plays, 5004); assert.equal(back.c.read("race").now, undefined);
  t.close(); back.close(); await W.run(864e5 + 6e5); assert.deepEqual(W.tab({ local: t.local }).c.read("race"), {}, "and dropped after a day");
  ok("known totals are there at once on the next visit, and gone after a day");
}
{ // ---- turned away, down
  const W = world(); W.limit = 3; const t = W.tab(); t.menu = GAMES; await W.run(3000); t.c.play("race"); await W.run(1000); W.limit = 30; await W.run(120000);
  assert.equal(W.counters.get("play-race"), 1); ok("a +1 that was turned away as too many goes again, once");
  for (const down of [500, "net"]) {
    const D = world(); D.down = down; const d = D.tab(); d.menu = GAMES; d.c.play("city"); d.on = "city"; await D.run(3600000);
    assert.ok(D.log.length < 25, D.log.length + " in an hour"); assert.deepEqual(d.c.read("city"), {}); assert.equal(D.counters.get("play-city"), undefined);
    ok("service " + (down === 500 ? "broken" : "unreachable") + ": " + D.log.length + " tries in an hour, nothing shown");
  }
}
{ // ---- a counter nobody has made, or that has run out
  const W = world(), t = W.tab(); t.menu = ["city"]; await W.run(30000); assert.deepEqual(t.c.read("city"), {});
  assert.equal(sent(W, /now-city/), 0, "never played by anybody: not asked who is in it");
  for (let i = 0; i < 4; i++) W.counters.delete("now-city-" + i); t.play("city"); await W.run(300000);
  assert.equal(t.c.read("city").now, undefined); assert.equal(t.c.read("city").plays, 1); assert.ok(W.log.length < 40);
  ok("a missing counter shows nothing and stops nothing else");
}
console.log("PLAYCOUNTS: ok (" + n + ")");
